"""VOTEX oturum kaydı ve çekim raporu.

DTA'nın VOTEX'ten aldığı CANLI 3D özetlerini (`votex_live_state` — panel
`ui/live/liveState.js`; eski `votex_live3d` vakası da kabul edilir) ve operatör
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
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Callable

from actions.relative_targets import (
    describe_snapshot,
    pose_from_snapshot,
    targets_from_snapshot,
)

BASE_DIR = Path(__file__).resolve().parent.parent
SESSION_DIR = BASE_DIR / "memory" / "votex_sessions"
REPORT_DIR = BASE_DIR / "reports"

# Kaydedilebilir tek şemalar: CANLI 3D panel durumu ve eski live3d vakası.
LIVE_STATE_SCHEMA = "votex_live_state"
LIVE3D_SCHEMA = "votex_live3d"
RECORDABLE_SCHEMAS = (LIVE_STATE_SCHEMA, LIVE3D_SCHEMA)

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


def _revision(snapshot: dict[str, Any]) -> int | None:
    value = snapshot.get("revision")
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return int(value)


def has_content(snapshot: dict[str, Any] | None) -> bool:
    """Özet gerçek bir tarama taşıyor mu? (boş panel rapora ölçüm yazmaz)"""
    if not isinstance(snapshot, dict) or snapshot.get("schema") not in RECORDABLE_SCHEMAS:
        return False
    scene = snapshot.get("scene") if isinstance(snapshot.get("scene"), dict) else {}
    analysis = snapshot.get("analysis") if isinstance(snapshot.get("analysis"), dict) else {}
    if analysis.get("ran") is True:
        return True
    for value in (analysis.get("rows"), analysis.get("detections"), scene.get("pointCount")):
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
            return True
    return bool(snapshot.get("detections"))


def _content_signature(snapshot: dict[str, Any]) -> tuple[Any, ...]:
    """Aynı ÖLÇÜMÜ tanımlar: panel turu (revision) değişse de sayılar aynıysa
    tekrar yazılmaz — geri sayım/otomatik analiz 5 s'de bir aynı özeti basıyor."""
    scene = snapshot.get("scene") if isinstance(snapshot.get("scene"), dict) else {}
    analysis = snapshot.get("analysis") if isinstance(snapshot.get("analysis"), dict) else {}
    pose = snapshot.get("pose") if isinstance(snapshot.get("pose"), dict) else {}
    return (
        scene.get("pointCount"),
        scene.get("cells"),
        scene.get("gridRes"),
        analysis.get("rows"),
        analysis.get("detections"),
        analysis.get("keptCount"),
        pose.get("xM"),
        pose.get("yM"),
    )


def _last_content_signature() -> tuple[Any, ...] | None:
    last = last_snapshot()
    if isinstance(last, dict) and last.get("schema") == LIVE_STATE_SCHEMA:
        return _content_signature(last)
    return None


def record_snapshot(snapshot: dict[str, Any] | None, profile: str | None = None) -> str | None:
    """CANLI 3D özetini kaydeder; yazıldıysa dosya yolunu döner."""
    if not isinstance(snapshot, dict) or snapshot.get("schema") not in RECORDABLE_SCHEMAS:
        return None
    if not has_content(snapshot):
        return None
    existing = records()
    stamp = str(snapshot.get("generatedAt") or "")
    revision = _revision(snapshot)
    signature = (stamp, str(profile or snapshot.get("deviceProfile") or ""), revision)
    for item in existing:
        if item.get("kind") != "snapshot":
            continue
        data = item.get("data") or {}
        if (
            str(data.get("generatedAt") or ""),
            str(item.get("profile") or ""),
            _revision(data),
        ) == signature and stamp:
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


def record_survey_event(event: str, **fields: Any) -> str | None:
    """Tarama olayını (başlangıç, köşe işareti) aynı günlüğe zaman damgasıyla yazar.

    Ham poz dosyasındaki üç tekrarı zamana göre ayırmak için kullanılır. Hata
    olursa sessizce None döner: günlük yazımı tarama işaretini bozmaz.
    """
    try:
        SESSION_DIR.mkdir(parents=True, exist_ok=True)
        path = _session_path()
        entry: dict[str, Any] = {"kind": "survey", "at": _now(), "event": str(event)}
        entry.update({k: v for k, v in fields.items() if v is not None})
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return str(path)
    except Exception:
        return None


def capture_live_state() -> str | None:
    """Köprüdeki GÜNCEL CANLI 3D durumunu kaydeder (yoksa/boşsa None).

    RAPOR düğmesi bunu çağırır: operatör tarama yapıp rapor istediğinde köprü
    son durumu taşıyorsa kayıt düşer. Veri UYDURULMAZ — köprü kapalıysa veya
    sahne/analiz boşsa `None` döner.
    """
    try:
        from actions.votex_chat import fetch_live_state

        state = fetch_live_state()
    except Exception:
        return None
    if not isinstance(state, dict) or state.get("schema") != LIVE_STATE_SCHEMA:
        return None
    if not has_content(state):
        return None
    if _content_signature(state) == _last_content_signature():
        return None
    return record_snapshot(state, state.get("deviceProfile"))


# Tarama sırasında arka plan kaydı: 10 s'de bir köprü okunur, ölçüm
# değişmediyse yazılmaz (aynı tur iki kez oturuma düşmez). Saatlik üst sınır
# ~360 tur — rapor okunur kalır; analiz 2,5 s'de bir koşsa da her koşu yazılmaz.
LIVE_RECORD_INTERVAL_S = 10.0


class LiveSessionRecorder:
    """CANLI 3D durumunu arka planda oturuma yazan daemon döngü.

    Veri UYDURULMAZ: köprü kapalıysa/boşsa `capture_live_state` `None` döner.
    """

    def __init__(
        self,
        interval_s: float = LIVE_RECORD_INTERVAL_S,
        capture: Callable[[], str | None] | None = None,
    ) -> None:
        self.interval_s = max(1.0, float(interval_s))
        self._capture = capture or capture_live_state
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def tick(self) -> str | None:
        try:
            return self._capture()
        except Exception:
            return None

    def _loop(self) -> None:
        while not self._stop.wait(self.interval_s):
            self.tick()

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, name="votex-session-recorder", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        thread = self._thread
        if thread is not None:
            thread.join(timeout=2.0)
        self._thread = None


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


def _number(value: Any) -> str:
    """Gereksiz sıfırları atarak Türkçe ondalık (``12`` · ``12,5``)."""
    try:
        return f"{float(value):g}".replace(".", ",")
    except (TypeError, ValueError):
        return _cell(value)


def _metre(value: float) -> str:
    """1 ondalıklı metre, Türkçe virgül (``1,2``)."""
    return f"{float(value):.1f}".replace(".", ",")


def _cell(value: Any, fallback: str = "—") -> str:
    text = " ".join(str(value).split()) if value is not None else ""
    return text or fallback


def _live_state_lines(index: int, item: dict[str, Any], data: dict[str, Any]) -> list[str]:
    """CANLI 3D panel özetini rapora yazar — yalnız panelin verdiği alanlar."""
    scene = data.get("scene") if isinstance(data.get("scene"), dict) else {}
    analysis = data.get("analysis") if isinstance(data.get("analysis"), dict) else {}
    voids = data.get("voids") if isinstance(data.get("voids"), dict) else {}
    pose = data.get("pose") if isinstance(data.get("pose"), dict) else {}
    frame = scene.get("frame") if isinstance(scene.get("frame"), dict) else {}

    lines = [
        "",
        f"### {index}. CANLI 3D · {item.get('at', '')} · panel turu {data.get('revision', 0)}",
    ]
    if frame.get("widthM") and frame.get("lengthM"):
        kind = "ölçülen çerçeve" if frame.get("measured") else "operatör/kayıt çerçevesi"
        lines.append(
            f"- Çerçeve: {_number(frame.get('widthM'))} × {_number(frame.get('lengthM'))} m ({kind})"
        )
    else:
        lines.append("- Çerçeve: çerçeve yok")
    lines.append(
        f"- Sahne: {scene.get('pointCount', 0)} nokta · {scene.get('cells', 0)} hücre · "
        f"ızgara {_cell(scene.get('gridRes'))} · mod {_cell(scene.get('mode'))}"
    )
    if analysis.get("ran") is True:
        kept = analysis.get("keptCount")
        lines.append(
            f"- Analiz: {analysis.get('rows', 0)} satır · {analysis.get('detections', 0)} tespit"
            + (f" · {kept} korunan" if kept else "")
        )
    else:
        lines.append("- Analiz: bu turda çalışmadı; tespit sayısı raporda yok")
    void_count = voids.get("count", 0)
    lines.append(
        f"- Boşluk işareti: {void_count}"
        + (f" · {_cell(voids.get('summary'), '')}" if void_count else "")
    )
    x_m, y_m = pose.get("xM"), pose.get("yM")
    if isinstance(x_m, (int, float)) and isinstance(y_m, (int, float)):
        position = f"ölçüldü ({_metre(x_m)} m, {_metre(y_m)} m)"
    else:
        position = "ölçülmedi"
    if pose.get("note"):
        position += f" · {_cell(pose.get('note'), '')}"
    lines.append(f"- Konum: {position}")
    return lines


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
        if data.get("schema") == LIVE_STATE_SCHEMA:
            lines += _live_state_lines(index, item, data)
            continue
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


def write_report(
    operator: str = "", note: str = "", *, capture_live: bool = False
) -> tuple[str | None, str]:
    """Raporu `reports/` altına yazar; (yol, kısa özet) döner.

    `capture_live=True` (RAPOR düğmesi): kayıt yoksa köprüdeki güncel CANLI 3D
    durumu bir kez yazılır. Veri uydurulmaz — köprü boşsa eski mesaj kalır.
    """
    if capture_live:
        capture_live_state()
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
