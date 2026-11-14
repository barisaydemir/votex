"""Yönlü hedef tarifi — "sağında / solunda / arkanda / altında ne var?"

Girdi: operatör pozu (çerçeve metre koordinatı + baş açısı) ve VOTEX CANLI 3D
tespitleri (`scanX`/`scanY` metre, `depthM`, `widthM`/`lengthM`).

Sözleşme:
- SAF modül: dosya/DOM/API yok; aynı girdi aynı cümleyi verir.
- ÖLÇÜM DİLİ: konum ölçülmediyse YÖN SÖYLENMEZ ("konum ölçülmedi" denir);
  derinlik yalnız `depthKnown` ise metreyle yazılır, değilse "ölçülmedi".
- Yön, ölçülen baş açısına göredir (`headingDeg`); baş yoksa yön verilmez.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Iterable

# Doğrudan altında sayılan yatay uzaklık (m). Bu yarıçapta hedef "ayağının
# altında" diye anılır; daha uzakta yön (ön/arka/sağ/sol) kullanılır.
UNDER_M = 1.0
# Ölçülen tarama uzayının kimliği (VOTEX `pose.frame`). İşaret yoksa koordinat
# çerçevesi BİLİNMİYOR sayılır: yön de konum cümlesi de kurulmaz.
LIVE_POSE_FRAME = "scan-m"
# Yön sektörü: ±45° ön, 45–135 sağ/sol, >135 arka.
SECTOR_DEG = 45.0
# "İçinde metal" sayılması için metal merkezinin boşluk dikdörtgenine girmesi
# yeterli; ek tolerans YOK (uydurma ilişki kurmama kuralı).
INSIDE_TOLERANCE_M = 0.0


@dataclass(frozen=True)
class Pose:
    x_m: float | None
    y_m: float | None
    heading_deg: float | None
    note: str = ""
    # Varsayılan KAPALI: çerçeve/baş kanıtı verilmezse yön söylenmez.
    frame: str = ""
    heading_ok: bool = False

    @property
    def ok(self) -> bool:
        return (
            self.x_m is not None
            and self.y_m is not None
            and math.isfinite(float(self.x_m))
            and math.isfinite(float(self.y_m))
        )

    @property
    def frame_ok(self) -> bool:
        return str(self.frame or "") == LIVE_POSE_FRAME

    @property
    def direction_ok(self) -> bool:
        """Yön söylemek için üç kanıt birlikte: sayı, çerçeve, ölçülen baş."""
        return self.ok and self.frame_ok and self.heading_ok and self.heading_deg is not None


@dataclass(frozen=True)
class Target:
    index: int
    label: str
    x_m: float | None
    y_m: float | None
    depth_m: float | None
    depth_known: bool
    width_m: float | None
    length_m: float | None
    stale: bool
    tier: str = ""
    # Ham manyetik ölçüm (nT): kanıt sayıdır, renk değil.
    magnetic: float | None = None
    z_score: float | None = None


def _num(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def pose_from_snapshot(snapshot: dict[str, Any] | None) -> Pose:
    """VOTEX `votex_live3d` özetindeki `pose` alanını okur."""
    if not isinstance(snapshot, dict):
        return Pose(None, None, None, "VOTEX özeti yok")
    pose = snapshot.get("pose")
    if isinstance(pose, dict):
        position = snapshot.get("position") if isinstance(snapshot.get("position"), dict) else {}
        return Pose(
            _num(pose.get("xM")),
            _num(pose.get("yM")),
            _num(pose.get("headingDeg")),
            str(pose.get("note") or position.get("note") or ""),
            str(pose.get("frame") or ""),
            pose.get("headingOk") is True,
        )
    position = snapshot.get("position") if isinstance(snapshot.get("position"), dict) else {}
    return Pose(None, None, None, str(position.get("note") or "konum ölçülmedi"))


def targets_from_snapshot(snapshot: dict[str, Any] | None) -> list[Target]:
    """Özetin tespit satırlarını yön hesabına uygun hedeflere çevirir."""
    rows = snapshot.get("detections") if isinstance(snapshot, dict) else None
    out: list[Target] = []
    for position, row in enumerate(rows or [], start=1):
        if not isinstance(row, dict):
            continue
        depth = _num(row.get("depthM"))
        out.append(
            Target(
                index=int(_num(row.get("index")) or position),
                label=str(row.get("label") or "ADAY"),
                x_m=_num(row.get("xM") if row.get("xM") is not None else row.get("scanX")),
                y_m=_num(row.get("yM") if row.get("yM") is not None else row.get("scanY")),
                depth_m=depth,
                depth_known=bool(row.get("depthKnown")) if row.get("depthKnown") is not None else depth is not None,
                width_m=_num(row.get("widthM")),
                length_m=_num(row.get("lengthM")),
                stale=bool(row.get("stale")),
                tier=str(row.get("tier") or ""),
                magnetic=_num(row.get("magnetic")),
                z_score=_num(row.get("zScore")),
            )
        )
    return out


def _norm_angle(deg: float) -> float:
    while deg <= -180.0:
        deg += 360.0
    while deg > 180.0:
        deg -= 360.0
    return deg


def relative_of(pose: Pose, target: Target) -> dict[str, Any] | None:
    """Hedefin poza göre yönü/uzaklığı; konum eksikse `None`."""
    if not pose.ok or not pose.frame_ok or target.x_m is None or target.y_m is None:
        return None
    dx = float(target.x_m) - float(pose.x_m)
    dy = float(target.y_m) - float(pose.y_m)
    distance = math.hypot(dx, dy)
    bearing = math.degrees(math.atan2(dy, dx))
    heading = float(pose.heading_deg) if pose.direction_ok else None
    delta = None
    side = ""
    if heading is not None:
        delta = _norm_angle(bearing - heading)
        if abs(delta) <= SECTOR_DEG:
            side = "önünde"
        elif abs(delta) >= 180.0 - SECTOR_DEG:
            side = "arkanda"
        else:
            side = "sağında" if delta > 0 else "solunda"
    if distance <= UNDER_M:
        side = "altında"
    return {
        "distance_m": round(distance, 2),
        "bearing_deg": round(bearing, 1),
        "relative_deg": None if delta is None else round(delta, 1),
        "side": side,
        "under": distance <= UNDER_M,
    }


def _inside(outer: Target, inner: Target) -> bool:
    """`inner` (metal) `outer` (boşluk) ayak izinin içinde mi — yalnız ölçü varsa."""
    if None in (outer.x_m, outer.y_m, outer.width_m, outer.length_m, inner.x_m, inner.y_m):
        return False
    half_w = max(0.0, float(outer.width_m)) / 2.0 + INSIDE_TOLERANCE_M
    half_l = max(0.0, float(outer.length_m)) / 2.0 + INSIDE_TOLERANCE_M
    return abs(float(inner.x_m) - float(outer.x_m)) <= half_w and abs(
        float(inner.y_m) - float(outer.y_m)
    ) <= half_l


def metals_inside_voids(targets: Iterable[Target]) -> dict[int, list[Target]]:
    """Boşluk indeksi → içindeki metal hedefleri (yalnız gerçek ayak izi kapsaması)."""
    target_list = list(targets)
    voids = [t for t in target_list if "BOŞLUK" in t.label.upper()]
    metals = [t for t in target_list if "METAL" in t.label.upper()]
    found: dict[int, list[Target]] = {}
    for void in voids:
        inside = [metal for metal in metals if _inside(void, metal)]
        if inside:
            found[void.index] = inside
    return found


def _m(value: float) -> str:
    """Metre sayısı Türkçe ondalık virgülle: 2.4 → "2,4"."""
    return f"{float(value):.1f}".replace(".", ",")


def _size_text(target: Target) -> str:
    if target.width_m is None or target.length_m is None:
        return "ölçüsü belirsiz"
    return f"{_m(target.width_m)} × {_m(target.length_m)} m"


def _depth_text(target: Target) -> str:
    if target.depth_known and target.depth_m is not None:
        return f"{_m(target.depth_m)} m derinlikte (proxy)"
    return "derinliği ölçülmedi"


def _signed(value: float) -> str:
    """İşaretli sapma: "+16,9" / "-4,3" (Türkçe ondalık virgül)."""
    return f"{float(value):+.1f}".replace(".", ",")


def _signal_text(target: Target, median: float | None) -> str:
    """Ölçülen sayısal kanıt: |B|, tabana göre sapma, z. Ölçüm yoksa boş."""
    if target.magnetic is None:
        return ""
    parts = [f"|B| {_m(target.magnetic)} nT"]
    if median is not None:
        parts.append(f"sapma {_signed(target.magnetic - median)} nT")
    if target.z_score is not None:
        parts.append(f"z {_m(target.z_score)}")
    return " · ".join(parts)


def describe(
    pose: Pose,
    targets: list[Target],
    *,
    limit: int = 6,
    field_median: float | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    """Saha dilinde yönlü tarif üretir.

    Dönüş: (metin, satır kayıtları). Konum yoksa yön YOK: yalnız liste sırası +
    "konum ölçülmedi" uyarısı verilir (uydurma yön yazılmaz).
    """
    inside_map = metals_inside_voids(targets)
    lines: list[str] = []
    records: list[dict[str, Any]] = []

    if not pose.frame_ok:
        lines.append(
            "Koordinat çerçevesi bildirilmedi: konum ve yön cümlesi kurulmaz "
            "(VOTEX ölçülen tarama uzayını işaretlemedi)."
        )
    elif not pose.ok:
        lines.append(
            "Konum ölçülmedi: taraf söylenemez (yön uydurulmaz). "
            f"Sebep: {pose.note or 'konum kapısı reddetti'}."
        )
    elif not pose.direction_ok:
        lines.append(
            "Baş ölçülmedi: sağ/sol/ön/arka söylenemez; yalnız uzaklık ve derinlik yazılır."
        )

    # Boşluğun içinde anılan metal AYRI satır olmaz: aynı bulgu iki kez
    # söylenmesin ("içinde metal anomalisi var" yeter).
    nested = {metal.index for metals in inside_map.values() for metal in metals}

    for target in targets[:limit]:
        if target.index in nested:
            continue
        relation = relative_of(pose, target)
        inside = inside_map.get(target.index) or []
        inside_text = (
            "; içinde " + ", ".join(f"{m.label.lower()} anomalisi" for m in inside) + " var"
            if inside
            else ""
        )
        if relation and relation["side"]:
            side = relation["side"]
            distance = relation["distance_m"]
            if side == "altında":
                sentence = (
                    f"Şu an ayağının altında, {_depth_text(target)} {target.label.lower()} var"
                    f" ({_size_text(target)})"
                )
            else:
                sentence = (
                    f"{side[0].upper() + side[1:]} {_m(distance)} m ileride "
                    f"{_depth_text(target)} {target.label.lower()} var ({_size_text(target)})"
                )
        elif relation:
            sentence = (
                f"{target.index}. {target.label} · {_m(relation['distance_m'])} m uzakta · "
                f"{_depth_text(target)} · {_size_text(target)}"
            )
        else:
            sentence = f"{target.index}. {target.label} · {_depth_text(target)} · {_size_text(target)}"
        signal_text = _signal_text(target, field_median)
        if signal_text:
            sentence += f" · {signal_text}"
        if target.stale:
            sentence += " · önceki turdan"
        sentence += inside_text + "."
        lines.append(sentence)
        records.append(
            {
                "index": target.index,
                "label": target.label,
                "side": (relation or {}).get("side", ""),
                "distance_m": (relation or {}).get("distance_m"),
                "depth_m": target.depth_m if target.depth_known else None,
                "inside": [m.label for m in inside],
                "size": _size_text(target),
                # Sapma BURADA hesaplanır: rapor ikinci kez taban çıkarmasın.
                "anomaly": (
                    target.magnetic - field_median
                    if target.magnetic is not None and field_median is not None
                    else None
                ),
                "stale": target.stale,
                "sentence": sentence,
            }
        )

    if not targets:
        lines.append("Henüz tespit yok: önce VOTEX'te CANLI 3D taraması yapılmalı.")
    elif len(targets) > limit:
        lines.append(f"(+{len(targets) - limit} aday listede kırpıldı.)")
    return " ".join(lines).strip(), records


def describe_snapshot(snapshot: dict[str, Any] | None, *, limit: int = 6) -> tuple[str, list[dict[str, Any]]]:
    """Kısayol: VOTEX özeti → (metin, satırlar).

    Taban (`field.median`) özetten gelir: sapma sayısı burada yeniden
    hesaplanmaz, VOTEX'in ölçtüğü taban kullanılır.
    """
    field = snapshot.get("field") if isinstance(snapshot, dict) else None
    median = _num(field.get("median")) if isinstance(field, dict) else None
    return describe(
        pose_from_snapshot(snapshot),
        targets_from_snapshot(snapshot),
        limit=limit,
        field_median=median,
    )
