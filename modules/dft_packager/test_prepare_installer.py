from __future__ import annotations

import importlib.util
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


if __name__ == "__main__":
    unittest.main()
