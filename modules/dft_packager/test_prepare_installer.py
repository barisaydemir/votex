from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


MODULE_PATH = Path(__file__).with_name("prepare_installer.py")
SPEC = importlib.util.spec_from_file_location("prepare_installer_under_test", MODULE_PATH)
assert SPEC and SPEC.loader
prepare_installer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(prepare_installer)

PACKAGER_PATH = Path(__file__).with_name("build_single_setup.py")
PACKAGER_SPEC = importlib.util.spec_from_file_location("build_single_setup_under_test", PACKAGER_PATH)
assert PACKAGER_SPEC and PACKAGER_SPEC.loader
build_single_setup = importlib.util.module_from_spec(PACKAGER_SPEC)
PACKAGER_SPEC.loader.exec_module(build_single_setup)


class EmbeddedPythonPackagingTests(unittest.TestCase):
    def test_missing_embedded_python_fails_package_build(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(SystemExit, "gömülü Python bulunamadı"):
                prepare_installer.require_embedded_python(Path(tmp))

    def test_prebake_requires_runtime_instead_of_silently_skipping(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(SystemExit, "gömülü Python bulunamadı"):
                prepare_installer.prebake_embed_packages(Path(tmp))

    def test_setup_validation_rejects_missing_vpe(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            staging = Path(tmp)
            python_exe = staging / "DTA" / "runtime" / "python312-amd64" / "python.exe"
            python_exe.parent.mkdir(parents=True)
            python_exe.touch()
            with self.assertRaisesRegex(SystemExit, "VPE eksik"):
                build_single_setup.validate_staged_components(staging)

    def test_vpe_engine_is_staged_next_to_votex(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            release = root / "release"
            release.mkdir()
            engine = release / "VotexProb.exe"
            engine.write_bytes(b"vpe")
            dest = root / "staging" / "VOTEX"
            with patch.object(build_single_setup, "_resolve_release_dir", return_value=release):
                build_single_setup.stage_prob_engine(dest)
            self.assertEqual((dest / "VotexProb.exe").read_bytes(), b"vpe")

    def test_stage_dta_requires_runtime_source(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "DTA"
            source = Path(tmp) / "DTA_Source"
            source.mkdir()
            (source / "main.py").write_text("print('test')", encoding="utf-8")
            (source / "requirements.txt").write_text("Pillow\n", encoding="utf-8")
            with patch.object(prepare_installer, "DTA_SRC", source), patch.object(
                prepare_installer, "copy_portable_dta_files"
            ), patch.object(prepare_installer, "log"):
                with self.assertRaisesRegex(SystemExit, "gömülü Python runtime kaynağı yok"):
                    prepare_installer.stage_dta(dest)


class OfflineWheelhouseTests(unittest.TestCase):
    """Derleme internete düşmez: depo boşsa durur, kurulum yalnız --no-index."""

    def test_missing_wheelhouse_fails_before_any_pip_call(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            (dest / "requirements.txt").write_text("Pillow==13.0.0\n", encoding="utf-8")
            calls: list[list[str]] = []

            def fake_run(cmd, **_kwargs):
                calls.append(list(cmd))
                return type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})()

            with patch.object(
                prepare_installer, "require_embedded_python", return_value=Path(sys.executable)
            ), patch.object(prepare_installer.subprocess, "run", side_effect=fake_run):
                with self.assertRaisesRegex(SystemExit, "wheel deposu boş"):
                    prepare_installer.prebake_embed_packages(dest)
            self.assertEqual(calls, [], "wheel deposu yokken pip çağrısı yapılmamalı")

    def test_install_is_offline_and_has_no_index_retry(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            (dest / "requirements.txt").write_text("Pillow==13.0.0\n", encoding="utf-8")
            wheels = dest / "wheels"
            wheels.mkdir()
            (wheels / "dummy-1.0-py3-none-any.whl").touch()
            calls: list[list[str]] = []

            def fake_run(cmd, **_kwargs):
                calls.append(list(cmd))
                result = type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})()
                return result

            with patch.object(
                prepare_installer, "require_embedded_python", return_value=Path(sys.executable)
            ), patch.object(prepare_installer.subprocess, "run", side_effect=fake_run), patch.object(
                prepare_installer, "validate_embedded_runtime"
            ):
                prepare_installer.prebake_embed_packages(dest)

            installs = [c for c in calls if "install" in c]
            self.assertEqual(len(installs), 1, "internet yedeği ikinci install çağrısı yaratmamalı")
            self.assertIn("--no-index", installs[0])
            self.assertTrue(any(str(p).startswith("--find-links") for p in installs[0]))

    def test_stage_dta_refuses_without_wheelhouse(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "DTA_Source"
            source.mkdir()
            (source / "main.py").write_text("print('t')\n", encoding="utf-8")
            (source / "requirements.txt").write_text("Pillow==13.0.0\n", encoding="utf-8")
            runtime = source / "dist" / "Derin_Tarama_Asistan_Tablet" / "runtime" / "python312-amd64"
            runtime.mkdir(parents=True)
            (runtime / "python.exe").touch()
            with patch.object(prepare_installer, "DTA_SRC", source), patch.object(
                prepare_installer, "HERE", root
            ), patch.object(prepare_installer, "copy_portable_dta_files"), patch.object(
                prepare_installer, "inject_tkinter"
            ), patch.object(prepare_installer, "write_embed_pth"), patch.object(
                prepare_installer, "log"
            ):
                with self.assertRaisesRegex(SystemExit, "wheel deposu yok"):
                    prepare_installer.stage_dta(root / "staging" / "DTA")

            # Arayüz sürümü işareti: VOTEX'in güncelleme ekranı bunu okur
            # (kanal DTA-UI yükü de aynı dosyayı tazeler).
            marker = root / "staging" / "DTA" / "dta_ui_version.txt"
            self.assertTrue(marker.is_file(), "dta_ui_version.txt yazılmalı")
            self.assertEqual(
                marker.read_text(encoding="utf-8").strip(), prepare_installer.dta_ui_version()
            )


class PackagedRespanGatewayTests(unittest.TestCase):
    """`actions/respan_gateway.py` PAKETİN İÇİNDE olmalı.

    Birim testi (`Derin_Tarama_Asistan/tests/test_respan_gateway.py`) paket
    kurulu olmayan ortamda ATLANIR; atlanan test gerçek bir regresyonu
    gizlemesin diye paket sözleşmesi burada ayrıca ölçülür: staging'e modül,
    `requirements.txt` pini ve çevrimdışı wheel birlikte girmeli — biri düşerse
    sahada gateway sessizce devre dışı kalır (uygulama çökmez, özellik kaybolur).
    """

    WHEEL = "respan_gateway-0.3.0-cp310-abi3-win_amd64.whl"

    def _fake_dta_source(self, root: Path) -> Path:
        src = root / "DTA_Source"
        (src / "actions").mkdir(parents=True)
        (src / "actions" / "respan_gateway.py").write_text(
            "GATEWAY_CHAT_PATH = '/v1/chat/completions'\n", encoding="utf-8"
        )
        (src / "ui.py").write_text("print('ui')\n", encoding="utf-8")
        (src / "main.py").write_text("print('main')\n", encoding="utf-8")
        (src / "requirements.txt").write_text(
            "respan-gateway==0.3.0\ngoogle-genai==3.3.0\n", encoding="utf-8"
        )
        wheels = src / "wheels"
        wheels.mkdir()
        (wheels / self.WHEEL).touch()
        runtime = src / "dist" / "Derin_Tarama_Asistan_Tablet" / "runtime" / "python312-amd64"
        runtime.mkdir(parents=True)
        (runtime / "python.exe").touch()
        return src

    def test_staged_dta_carries_module_pin_and_offline_wheel(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = self._fake_dta_source(root)
            here = root / "packager"
            here.mkdir()
            dest = root / "staging" / "DTA"
            with patch.object(prepare_installer, "DTA_SRC", source), patch.object(
                prepare_installer, "HERE", here
            ), patch.object(prepare_installer, "copy_portable_dta_files"), patch.object(
                prepare_installer, "inject_tkinter"
            ), patch.object(prepare_installer, "write_embed_pth"), patch.object(
                prepare_installer, "prebake_embed_packages"
            ), patch.object(prepare_installer, "relocate_dta_user_data"), patch.object(
                prepare_installer, "dta_ui_version", return_value="0.4.565"
            ), patch.object(prepare_installer, "log"):
                prepare_installer.stage_dta(dest)

            module = dest / "actions" / "respan_gateway.py"
            self.assertTrue(
                module.is_file(), "paketlenen DTA'da actions/respan_gateway.py yok"
            )
            self.assertIn("GATEWAY_CHAT_PATH", module.read_text(encoding="utf-8"))

            self.assertTrue(
                list((dest / "wheels").glob("respan_gateway-*.whl")),
                "paketlenen DTA'da respan_gateway wheel'i yok",
            )
            self.assertIn(
                "respan-gateway==", (dest / "requirements.txt").read_text(encoding="utf-8")
            )

    def test_repo_source_keeps_module_pin_and_wheelhouse_entry(self) -> None:
        """Gerçek kaynak: modül + pin + (varsa) wheel deposundaki wheel."""
        dta = prepare_installer.DTA_SRC
        self.assertTrue(
            (dta / "actions" / "respan_gateway.py").is_file(),
            "repo kaynağında actions/respan_gateway.py yok",
        )
        self.assertIn(
            "respan-gateway==", (dta / "requirements.txt").read_text(encoding="utf-8")
        )
        wheelhouse = dta / "wheels"
        if wheelhouse.is_dir():  # wheel'ler git'te yok; dolu depoda içerik denetlenir
            self.assertTrue(
                list(wheelhouse.glob("respan_gateway-*.whl")),
                "wheel deposunda respan_gateway wheel'i yok — çevrimdışı kurulumda "
                "gateway sessizce devre dışı kalır",
            )


class SourceFingerprintTests(unittest.TestCase):
    """Paket meta'sı "hangi kod?" sorusunu mtime/hash tahminine bırakmamalı."""

    def _git(self, cwd: Path, *args: str) -> None:
        subprocess.run(
            ["git", "-c", "user.email=test@example.com", "-c", "user.name=Test", *args],
            cwd=str(cwd),
            check=True,
            capture_output=True,
            text=True,
        )

    def _repo(self, root: Path) -> Path:
        repo = root / "repo"
        repo.mkdir()
        self._git(repo, "init", "-q")
        (repo / "a.txt").write_text("a\n", encoding="utf-8")
        self._git(repo, "add", ".")
        self._git(repo, "commit", "-q", "-m", "ilk")
        return repo

    def test_reports_commit_and_lists_dirty_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = self._repo(Path(tmp))
            clean = prepare_installer.source_fingerprint(repo)
            self.assertRegex(clean["gitSha"], r"^[0-9a-f]{40}$")
            self.assertFalse(clean["dirty"])
            self.assertEqual(clean["dirtyFiles"], [])
            self.assertIn("temiz", prepare_installer.fingerprint_line(clean))

            (repo / "a.txt").write_text("degisti\n", encoding="utf-8")
            (repo / "yeni.txt").write_text("yeni\n", encoding="utf-8")
            dirty = prepare_installer.source_fingerprint(repo)
            self.assertEqual(dirty["gitSha"], clean["gitSha"])  # commit aynı, ağaç kirli
            self.assertTrue(dirty["dirty"])
            self.assertEqual(dirty["dirtyCount"], 2)
            self.assertIn("M a.txt", dirty["dirtyFiles"])
            self.assertIn("?? yeni.txt", dirty["dirtyFiles"])
            self.assertIn("KİRLİ · 2 dosya", prepare_installer.fingerprint_line(dirty))

    def test_non_repo_returns_none_instead_of_claiming_clean(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            fp = prepare_installer.source_fingerprint(Path(tmp))
            self.assertIsNone(fp)
            self.assertIn("bilinmiyor", prepare_installer.fingerprint_line(fp))

    def test_setup_staging_writes_build_meta_beside_the_binary(self) -> None:
        # "Kurulu kaynak" satırı bunu okur: setup'ın kurduğu ikilinin yanında
        # parmak izi olmalı (kanal güncellemesi aynı dosyayı tazeler).
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            repo = self._repo(root)
            dest = root / "VOTEX"
            dest.mkdir()
            path = build_single_setup.write_build_meta(dest, root=repo)
            meta = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(meta["source"], prepare_installer.source_fingerprint(repo))

            # Depo değilse parmak izi UYDURULMAZ (setup yine kurulur, ekran "—" der).
            empty = root / "bos"
            empty.mkdir()
            bos = json.loads(build_single_setup.write_build_meta(dest, root=empty).read_text(encoding="utf-8"))
            self.assertIsNone(bos["source"])

    def test_both_meta_files_carry_the_fingerprint(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            repo = self._repo(root)
            fingerprint = prepare_installer.source_fingerprint(repo)

            out = root / "setup.exe"
            out.write_bytes(b"setup")
            setup = build_single_setup.setup_meta(out, "deadbeef", root=repo)
            self.assertEqual(setup["source"], fingerprint)
            self.assertEqual((setup["sha256"], setup["size_bytes"]), ("deadbeef", 5))

            installer = prepare_installer.build_meta("DFT_Suite_Setup.exe", root=repo)
            self.assertEqual(installer["source"], fingerprint)
            self.assertEqual(installer["setup"], "DFT_Suite_Setup.exe")

if __name__ == "__main__":
    unittest.main()
