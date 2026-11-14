"""VOTEX oturum kaydı ve çekim raporu.

DTA'nın VOTEX'ten aldığı CANLI 3D özetlerini (`votex_live3d`) ve operatör
notlarını diske yazar; sonunda okunabilir bir Markdown rapor üretir.

Sözleşme:
- Kayıt TÜRETİLMEZ: yalnız VOTEX'ten gelen özet + operatör notu yazılır
  (ikinci bir ölçüm/çıkarım deposu yok).
- Aynı özet (`generatedAt` + `deviceProfile`) iki kez yazılmaz (yeniden bağlanma
  kaydı şişirmesin).
- Rapor ölçüm dilini korur: konum yoksa yön yazılmaz, derinlik proxy etiketli,
  hücre = tarama sırası uyarısı raporda durur.
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from actions.relative_targets import (
    describe_snapshot,
    pose_from_snapshot,
    targets_from_snapshot,
)

BASE_DIR = Path(__file__).resolve().parent.parent
SESSION_DIR = BASE_DIR / "memory" / "votex_sessions"
REPORT_DIR = BASE_DIR / "reports"

REPORT_DISCLAIMER = (
    "Sınırlar: hücre = TARAMA SIRASI (metre iddiası yok), tespitler ölçüm adayıdır "
    "(nesne/oda/metal kimliği değil), derinlik modelden gelen proxy'dir ve konum yalnız "
    "konum kapısı kabul ettiyse vardır. Bu rapordaki sayılar VOTEX oturum kayıtlarından "
    "okunmuştur; raporda olmayan ölçüm yapılmamıştır."
)


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _session_path(when: str | None = None) -> Path:
    stamp = (when or _now())[:10].replace("-", "")
    return SESSION_DIR / f"votex-{stamp}.jsonl"


def _read_lines(path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(item, dict):
                records.append(item)
    except FileNotFoundError:
        pass
    return records


def records(session_path: Path | None = None) -> list[dict[str, Any]]:
    """Bugünün (veya verilen dosyanın) kayıtları — kronolojik."""
    return _read_lines(session_path or _session_path())


def record_snapshot(snapshot: dict[str, Any] | None, profile: str | None = None) -> str | None:
    """`votex_live3d` özetini kaydeder; yazıldıysa dosya yolunu döner."""
    if not isinstance(snapshot, dict) or snapshot.get("schema") != "votex_live3d":
        return None
    existing = records()
    stamp = str(snapshot.get("generatedAt") or "")
    signature = (stamp, str(profile or snapshot.get("deviceProfile") or ""))
    for item in existing:
        if item.get("kind") != "snapshot":
            continue
        data = item.get("data") or {}
        if (str(data.get("generatedAt") or ""), str(item.get("profile") or "")) == signature and stamp:
            return None
    SESSION_DIR.mkdir(parents=True, exist_ok=True)
    path = _session_path(stamp or None)
    entry = {
        "kind": "snapshot",
        "at": _now(),
        "profile": str(profile or snapshot.get("deviceProfile") or ""),
        "data": snapshot,
    }
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, ensure_ascii=False) + "\n")
    return str(path)


def record_note(text: str) -> str:
    """Operatör notunu oturuma ekler."""
    clean = " ".join(str(text or "").split())
    if not clean:
        return "Not boş; kaydedilmedi."
    SESSION_DIR.mkdir(parents=True, exist_ok=True)
    path = _session_path()
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps({"kind": "note", "at": _now(), "text": clean}, ensure_ascii=False) + "\n")
    return f"Not kaydedildi ({len(clean)} karakter)."


def last_snapshot() -> dict[str, Any] | None:
    """En son kaydedilmiş VOTEX özeti (yoksa None)."""
    for item in reversed(records()):
        if item.get("kind") == "snapshot" and isinstance(item.get("data"), dict):
            return item["data"]
    return None


def status_text() -> str:
    """Sesli durum satırı: kaç özet, kaç not, son tespit sayısı."""
    items = records()
    snapshots = [item for item in items if item.get("kind") == "snapshot"]
    notes = [item for item in items if item.get("kind") == "note"]
    if not items:
        return "Bu oturumda henüz VOTEX kaydı yok."
    last = snapshots[-1]["data"] if snapshots else {}
    detections = (last.get("analysis") or {}).get("rows") if isinstance(last.get("analysis"), dict) else None
    return (
        f"Oturum kaydı: {len(snapshots)} VOTEX özeti, {len(notes)} operatör notu"
        + (f", son özette {detections} tespit satırı" if detections is not None else "")
        + "."
    )


def _cell(value: Any, fallback: str = "—") -> str:
    text = " ".join(str(value).split()) if value is not None else ""
    return text or fallback


def report_markdown(operator: str = "", extra_note: str = "") -> str:
    """Oturum kayıtlarından çekim raporu üretir (saf: diskten okur)."""
    items = records()
    snapshots = [item for item in items if item.get("kind") == "snapshot"]
    notes = [item for item in items if item.get("kind") == "note"]
    first_at = items[0]["at"] if items else _now()
    last_at = items[-1]["at"] if items else _now()

    lines = [
        "# VOTEX Çekim Raporu",
        "",
        f"- Tarih: {first_at} → {last_at}",
        f"- Operatör: {_cell(operator, 'belirtilmedi')}",
        f"- Oturum: {len(snapshots)} CANLI 3D özeti · {len(notes)} operatör notu",
        "",
        "## Ölçüm özeti",
    ]

    if not snapshots:
        lines.append("- Bu oturumda VOTEX özeti kaydedilmedi; rapor ölçüm içermiyor.")
    for index, item in enumerate(snapshots, start=1):
        data = item["data"]
        frame = data.get("frame") if isinstance(data.get("frame"), dict) else {}
        surface = data.get("surface") if isinstance(data.get("surface"), dict) else {}
        analysis = data.get("analysis") if isinstance(data.get("analysis"), dict) else {}
        pose = pose_from_snapshot(data)
        targets = targets_from_snapshot(data)
        frame_text = (
            f"{frame.get('widthM')} × {frame.get('lengthM')} m"
            if frame.get("widthM") and frame.get("lengthM")
            else "çerçeve yok"
        )
        measured = "ölçülen çerçeve" if frame.get("measured") else "operatör çerçevesi"
        if pose.ok:
            position_text = f"ölçüldü ({pose.x_m:.1f}, {pose.y_m:.1f} m)"
        else:
            position_text = "ölçülmedi"
        if pose.note:
            position_text += f" · {pose.note}"
        lines += [
            "",
            f"### {index}. özet · {item.get('at', '')}",
            f"- Çerçeve: {frame_text} ({measured})",
            f"- Yüzey: {surface.get('cells', 0)} hücre · ızgara {surface.get('gridRes', '—')} · "
            f"nT aralığı {surface.get('ntRange', '—')} · hassasiyet %{surface.get('sensitivityPct', '—')}",
            f"- Konum: {position_text}",
            f"- Analiz: {analysis.get('rows', 0)} satır · {analysis.get('detections', 0)} tespit"
            + (f" · {analysis.get('keptCount')} korunan" if analysis.get("keptCount") else ""),
        ]
        if targets:
            lines.append("")
            lines.append("| # | Aday | Yön | Uzaklık | Derinlik | Ölçü | Sapma (nT) | İçinde | Not |")
            lines.append("|---|---|---|---|---|---|---|---|---|")
            # Satırlar TEK üreticiden (`describe_snapshot`): ölçü/yön/derinlik ve
            # sapma (|B| − taban) orada hesaplanır, burada ikinci kez hesaplanmaz.
            _, rows = describe_snapshot(data, limit=50)
            for row in rows:
                note = "önceki turdan" if row["stale"] else ""
                distance = row["distance_m"]
                depth = row["depth_m"]
                anomaly_value = row.get("anomaly")
                anomaly = (
                    f"{anomaly_value:+.1f}".replace(".", ",")
                    if isinstance(anomaly_value, (int, float))
                    else "ölçülmedi"
                )
                lines.append(
                    f"| {row['index']} | {_cell(row['label'])} | {_cell(row['side'], 'yön yok')} | "
                    f"{distance if distance is not None else '—'} | "
                    f"{depth if depth is not None else 'ölçülmedi'} | "
                    f"{_cell(row['size'], '—')} | {anomaly} | "
                    f"{_cell(', '.join(row['inside']), '—')} | {note} |"
                )
    if notes:
        lines += ["", "## Operatör notları"]
        for note in notes:
            lines.append(f"- {note['at']}: {note['text']}")
    if extra_note.strip():
        lines += ["", "## Kapanış notu", f"- {' '.join(extra_note.split())}"]
    lines += ["", "## Sınırlar", REPORT_DISCLAIMER, ""]
    return "\n".join(lines)


def write_report(operator: str = "", note: str = "") -> tuple[str | None, str]:
    """Raporu `reports/` altına yazar; (yol, kısa özet) döner."""
    items = records()
    if not items:
        return None, "Rapor için kayıt yok: önce VOTEX'te CANLI 3D taraması yapılmalı."
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    path = REPORT_DIR / f"votex-cekim-{stamp}.md"
    path.write_text(report_markdown(operator, note), encoding="utf-8")
    snapshots = len([item for item in items if item.get("kind") == "snapshot"])
    notes = len([item for item in items if item.get("kind") == "note"])
    return str(path), f"Çekim raporu yazıldı: {path.name} · {snapshots} özet · {notes} not."
