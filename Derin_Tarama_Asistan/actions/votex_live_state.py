"""CANLI 3D panel durumunun DTA metnine çevrilmesi (saf).

VOTEX `ui/live/liveState.js` ile `votex_live_state` şemasını yayınlar; DTA
`get_live_state` aracı bu modülle okur. Amaç: akış, sahne, kayıt/oynatma,
analiz, boşluk işaretleri ve saha etiketleri hakkında panelin GERÇEK durumunu
söylemek — tahmin veya ikinci bir ölçüm kuralı üretmek değil.
"""

from __future__ import annotations

from typing import Any

LIVE_STATE_SECTIONS = (
    "all",
    "link",
    "scene",
    "channels",
    "acquisition",
    "analysis",
    "passes",
    "voids",
    "labels",
    "identity",
    "pose",
)


def _text(value: Any, fallback: str = "—", limit: int = 240) -> str:
    text = " ".join(str(value or "").split()).strip()
    if not text:
        return fallback
    return text[:limit]


def _num(value: Any) -> float | None:
    if value is None or value == "" or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _tr(value: float | None, digits: int = 1) -> str:
    if value is None:
        return "—"
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".")
    return text.replace(".", ",") or "0"


def _frame(state: dict[str, Any]) -> str:
    frame = state.get("scene", {}).get("frame") or {}
    width = _num(frame.get("widthM"))
    length = _num(frame.get("lengthM"))
    if width is None or length is None:
        return "çerçeve yok"
    kind = "ölçülen" if frame.get("measured") else "operatör/kayıt"
    return f"{_tr(width, 2)} × {_tr(length, 2)} m ({kind})"


def _link(state: dict[str, Any]) -> str:
    link = state.get("link") or {}
    return "\n".join(
        [
            f"Bağlantı: {_text(link.get('text'))}",
            f"Akış: {_text(link.get('stream'))}",
            f"Sinyal: {_text(link.get('signal'))}",
            f"Mod: {_text(link.get('mode'))}",
        ]
    )


def _scene(state: dict[str, Any]) -> str:
    scene = state.get("scene") or {}
    auto = "açık" if scene.get("autoRefit") is True else "kapalı"
    content = "var" if scene.get("hasContent") is True else "yok"
    grid = _num(scene.get("gridRes"))
    return "\n".join(
        [
            f"Sahne: mod {_text(scene.get('mode'))} · açı {_text(scene.get('angle'))} · otomatik kadraj {auto}",
            f"Çerçeve: {_frame(state)} · hücre {int(_num(scene.get('cells')) or 0)}"
            + (f" · ızgara {int(grid)}" if grid is not None else ""),
            f"Nokta: {int(_num(scene.get('pointCount')) or 0)} · içerik {content}",
        ]
    )


def _channels(state: dict[str, Any]) -> str:
    channels = state.get("channels") or {}
    roles = channels.get("roles") if isinstance(channels.get("roles"), dict) else {}
    mapping = " · ".join(f"{key}→{value}" for key, value in list(roles.items())[:12]) or "eşleme yok"
    auto = "açık" if channels.get("followAuto") is True else "kapalı"
    return "\n".join(
        [
            f"Kanal eşlemesi: {mapping}",
            f"Kimlik izleme: {_text(channels.get('followText'))} · otomatik {auto}",
        ]
    )


def _acquisition(state: dict[str, Any]) -> str:
    """Oynatma künyesi — TEK modül (recording/sessionPlayback) alanlarından.

    DTA kendi FPS/çözünürlük hesabını YAPMAZ: panel ne yazdıysa onu okur.
    Ölçülemeyen değer (None) satıra girmez — "0" ya da "—" uydurulmaz.
    """
    acquisition = state.get("acquisition") or {}
    speed = _num(acquisition.get("replaySpeed"))
    record_fps = _num(acquisition.get("recordFps"))
    playback_fps = _num(acquisition.get("playbackFps"))
    frame_index = _num(acquisition.get("frameIndex"))
    frame_count = _num(acquisition.get("frameCount"))
    # Boş alan "—" diye yazılmaz: satır HİÇ doğmaz (uydurma künye yok).
    name = _text(acquisition.get("name"), "")
    resolution = _text(acquisition.get("resolution"), "")
    lines = [
        f"Oturum kaydı: {_text(acquisition.get('record'))}",
        f"Kare kaydı: {_text(acquisition.get('frame'))}",
        f"Oynatma: {_text(acquisition.get('replay'))}"
        + (f" · hız {_tr(speed, 1)}×" if speed is not None else ""),
    ]
    if name:
        lines.append(f"Kayıt künyesi: {name}")
    fps_parts = []
    if record_fps is not None:
        fps_parts.append(f"kayıt {_tr(record_fps, 1)} kare/sn (ölçülen)")
    if playback_fps is not None:
        fps_parts.append(f"oynatma {_tr(playback_fps, 1)} kare/sn (gösterim)")
    if fps_parts:
        lines.append("Kare hızı: " + " · ".join(fps_parts))
    if frame_count and frame_count > 0:
        lines.append(f"Kare: {int(frame_index or 0)}/{int(frame_count)}")
    if resolution:
        lines.append(f"Çözünürlük: {resolution}")
    return "\n".join(lines)


def _analysis(state: dict[str, Any]) -> str:
    analysis = state.get("analysis") or {}
    ran = "koştu" if analysis.get("ran") is True else "koşmadı"
    auto = "açık" if analysis.get("auto") is True else "kapalı"
    interval = _num(analysis.get("intervalMs"))
    lines = [
        f"Analiz: {ran} · {int(_num(analysis.get('rows')) or 0)} satır"
        f" · {int(_num(analysis.get('detections')) or 0)} tespit"
        f" · defterden korunan {int(_num(analysis.get('keptCount')) or 0)}",
        f"Eş zamanlı: {auto}"
        + (f" · aralık {_tr(interval / 1000, 2)} s" if interval is not None else ""),
    ]
    for label, key in (
        ("Analiz notu", "text"),
        ("Hedef menzili", "rangeNote"),
        ("Hedef yönlendirmesi", "guidanceNote"),
        ("Gürültü tabanı", "noiseNote"),
    ):
        value = _text(analysis.get(key), "")
        if value:
            lines.append(f"{label}: {value}")
    return "\n".join(lines)


def _passes(state: dict[str, Any]) -> str:
    passes = state.get("passes") if isinstance(state.get("passes"), list) else []
    if not passes:
        return "Tarama geçişi: beyan yok"
    lines = ["Tarama geçişleri (yön/seviye OPERATÖR BEYANI):"]
    for index, item in enumerate(passes[-8:], start=1):
        direction = _text(item.get("direction"), "yön yok")
        level = _num(item.get("level"))
        start = _num(item.get("fromCount"))
        end = _num(item.get("toCount"))
        lines.append(
            f"  {index}. {direction} · seviye {int(level) if level is not None else '—'}"
            f" · nokta {int(start) if start is not None else '—'}–{int(end) if end is not None else '—'}"
        )
    return "\n".join(lines)


def _voids(state: dict[str, Any]) -> str:
    voids = state.get("voids") or {}
    lines = [
        f"Boşluk işareti: {int(_num(voids.get('count')) or 0)} · {_text(voids.get('summary'), 'özet yok')}",
        "Not: işaretler operatör işaretidir; tespit değildir.",
    ]
    evidence = _text(voids.get("evidence"), "")
    if evidence:
        lines.append(f"Kanıt: {evidence}")
    return "\n".join(lines)


def _labels(state: dict[str, Any]) -> str:
    labels = state.get("labels") or {}
    return "\n".join(
        [
            f"Saha doğrulaması: {_text(labels.get('summary'))}",
            f"Etiket notu: {_text(labels.get('note'))}",
        ]
    )


def _identity(state: dict[str, Any]) -> str:
    identity = state.get("identity") or {}
    return "\n".join(
        [
            f"Kimlik testi: {_text(identity.get('status'))}",
            f"Sonuç: {_text(identity.get('summary'))}",
        ]
    )


def _pose(state: dict[str, Any]) -> str:
    pose = state.get("pose") or {}
    x = _num(pose.get("xM"))
    y = _num(pose.get("yM"))
    if x is None or y is None:
        return f"Operatör pozu: {_text(pose.get('note'), 'konum ölçülmedi')}"
    heading = _num(pose.get("headingDeg"))
    if pose.get("headingOk") is True and heading is not None:
        return f"Operatör pozu: {_tr(x, 2)}, {_tr(y, 2)} m · baş {_tr(heading, 1)}° (ölçüldü)"
    return f"Operatör pozu: {_tr(x, 2)}, {_tr(y, 2)} m · baş ölçülmedi (yön söylenemez)"


_SECTION_FUNCS = {
    "link": _link,
    "scene": _scene,
    "channels": _channels,
    "acquisition": _acquisition,
    "analysis": _analysis,
    "passes": _passes,
    "voids": _voids,
    "labels": _labels,
    "identity": _identity,
    "pose": _pose,
}


def format_live_state(state: dict[str, Any] | None, section: str = "all") -> str:
    """`votex_live_state` özetini kısa Türkçe metne çevirir."""
    requested = str(section or "all").strip().lower()
    if requested not in LIVE_STATE_SECTIONS:
        return (
            "Bilinmeyen bölüm. Geçerli bölümler: " + ", ".join(LIVE_STATE_SECTIONS)
        )
    if not isinstance(state, dict) or state.get("schema") != "votex_live_state":
        return (
            "VOTEX CANLI 3D panel durumu yok. VOTEX'te CANLI 3D sekmesi açık "
            "değilse ya da panel henüz durum yayınlamadıysa bu bilgi üretilemez."
        )

    header = (
        f"CANLI 3D PANEL DURUMU (rev {int(_num(state.get('revision')) or 0)}"
        f" · {_text(state.get('generatedAt'))})"
    )
    names = list(_SECTION_FUNCS) if requested == "all" else [requested]
    body = "\n\n".join(_SECTION_FUNCS[name](state) for name in names)
    return f"{header}\n\n{body}"
