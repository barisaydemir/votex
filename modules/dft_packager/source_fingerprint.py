"""Git kaynak parmak izi — "bu paket hangi kodu içeriyor?" sorusunun cevabı.

Setup meta'larına (`dist/setup_meta.json`, `dist/DFT_Installer/build_meta.json`)
ve kanal manifestine (`manifest.json → source`) yazılır; paket içeriği mtime/hash
tahminine bırakılmaz.

`gitSha` commit'i söyler; `dirty`/`dirtyFiles` commit DIŞINDA kalan değişiklikleri
söyler. Yani `dirty: False` ise paketin kodu tam olarak `gitSha`dadır.

Sözleşme JS ikiziyle (`scripts/sourceFingerprint.mjs`) AYNI alanları taşır.
Git okunamazsa `None` döner — "temiz" DENMEZ.
"""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

DIRTY_LIMIT = 20  # manifest/meta'ya yazılan dosya adı sayısı (sayı her zaman tam)


def _git(root: Path, *args: str) -> str | None:
    """`git …` çıktısı; git yoksa / depo değilse / komut düşerse None."""
    try:
        done = subprocess.run(
            ["git", "-c", "core.quotepath=false", *args],
            cwd=str(root),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 else None


def source_fingerprint(root: Path | str) -> dict[str, Any] | None:
    """Kaynak parmak izi (alan adları JS `sourceFingerprint` ile birebir)."""
    root = Path(root)
    sha = str(_git(root, "rev-parse", "HEAD") or "").strip()
    status = _git(root, "status", "--porcelain", "-uall")
    if not sha or status is None:
        return None
    lines = [line.strip() for line in status.splitlines() if line.strip()]
    return {
        "gitSha": sha,
        "branch": str(_git(root, "rev-parse", "--abbrev-ref", "HEAD") or "").strip(),
        "dirty": bool(lines),
        "dirtyCount": len(lines),
        "dirtyFiles": lines[:DIRTY_LIMIT],
    }


def fingerprint_line(fp: dict[str, Any] | None) -> str:
    """Tek satır özet: `kaynak: abc1234 (main) · KİRLİ · 12 dosya`."""
    if not fp:
        return "kaynak: bilinmiyor (git yok ya da depo değil)"
    state = f"KİRLİ · {fp['dirtyCount']} dosya" if fp["dirty"] else "temiz"
    return f"kaynak: {fp['gitSha'][:12]} ({fp['branch'] or '?'}) · {state}"
