"""Proton ELIC HUD okuma: pusula, manyetik depth, LiDAR zemin ref, aktif sensör."""

from __future__ import annotations

import json
import re
from math import isfinite
from pathlib import Path
from typing import Any

from PIL import Image

from actions import respan_gateway
from actions.elic_parser import (
    analyze_heatmap,
    extract_physics_signal,
    heatmap_roi,
    parse_depth_label_text,
)

CARDINAL_DEG = {
    "N": 0.0,
    "NE": 45.0,
    "E": 90.0,
    "SE": 135.0,
    "S": 180.0,
    "SW": 225.0,
    "W": 270.0,
    "NW": 315.0,
}


def cardinal_to_deg(cardinal: str | None) -> float | None:
    if not cardinal:
        return None
    key = re.sub(r"[^A-Z]", "", str(cardinal).upper())
    return CARDINAL_DEG.get(key)


def is_lidar_green_soil(sig: dict) -> bool:
    if sig.get("type") in ("soil", "glow"):
        return True
    h = float(sig.get("h", 0))
    c = float(sig.get("c", 0))
    return 70 <= h <= 160 and 30 <= c <= 55


def _detect_surface_ref_ok(image_path: Path) -> bool:
    with Image.open(image_path) as img:
        work = img.convert("RGB")
        roi = heatmap_roi(*work.size)
        crop = work.crop((roi["x0"], roi["y0"], roi["x1"], roi["y1"]))
        pixels = crop.load()
        cw, ch = crop.size
        step = max(1, min(cw, ch) // 40)
        soil = 0
        total = 0
        for iy in range(0, ch, step):
            for ix in range(0, cw, step):
                sig = extract_physics_signal(*pixels[ix, iy])
                total += 1
                if is_lidar_green_soil(sig):
                    soil += 1
        return total > 0 and (soil / total) >= 0.28


def _detect_active_sensor(stats: dict) -> str | None:
    """Color ratios do not identify a physical sensor mode."""
    return None


def _detect_cardinal_from_top_band(image_path: Path) -> tuple[str | None, float | None]:
    """Yatay banttaki parlaklik yonu belirlemez; kalibrasyonsuz tahmin yapma."""
    return None, None


# HUD okumasinin tek model adi ve tek istemi (iki yol da bunlari okur).
HUD_VISION_MODEL = "gemini-2.5-flash"
HUD_PROMPT = (
    "Bu Proton ELIC ekran goruntusunden SADECE su alanlari JSON olarak ver:\n"
    '{"heading_cardinal":"S|SE|E|NW|...", "heading_deg":135, "depth_m":0.22, '
    '"anomaly_gauge":19, "active_sensor":"magnetic|thermal", '
    '"depth_label_text":"Depth 0 m 22 cm"}\n'
    "HUD: ust yatay cizgi=yon; orta daire yani Depth=derinlik; "
    "yan dikey olcek=anomaly_gauge (isaretli deger).\n"
    "Bulamazsan null birak. Sadece JSON."
)


def _hud_json_from_text(text: str) -> dict[str, Any]:
    """Model metninden HUD JSON'unu cikarir (yoksa bos sozluk)."""
    match = re.search(r"\{[\s\S]*\}", str(text or ""))
    if not match:
        return {}
    try:
        data = json.loads(match.group(0))
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def _read_hud_with_gemini(image_path: Path) -> dict[str, Any]:
    api_key = ""
    try:
        from app_config import get_app_config_value
        api_key = str(get_app_config_value("gemini_api_key", "") or "").strip()
    except Exception:
        pass
    if not api_key:
        return {}

    try:
        img_bytes = Path(image_path).read_bytes()
    except Exception:
        return {}

    # 1) Respan Gateway (surec ici): HUD okumasi saglayicidan tek yerden gecer,
    #    istek gateway kaydina duser (`gw.requests()`). Anahtar yalniz bellekte.
    gateway_text: str | None = None
    try:
        gateway_text = respan_gateway.generate_image_text(
            api_key=api_key,
            model=HUD_VISION_MODEL,
            prompt=HUD_PROMPT,
            image_bytes=img_bytes,
        )
    except Exception:
        gateway_text = None
    gateway_hud = _hud_json_from_text(gateway_text or "")
    if gateway_hud:
        return gateway_hud

    # 2) Dogrudan google-genai: gateway yoksa/hata verdiyse ayni cagri (yedek).
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=HUD_VISION_MODEL,
            contents=[
                HUD_PROMPT,
                types.Part.from_bytes(data=img_bytes, mime_type="image/png"),
            ],
            config=types.GenerateContentConfig(temperature=0.0),
        )
        return _hud_json_from_text(str(getattr(response, "text", "") or ""))
    except Exception:
        return {}


def enrich_heatmap_with_hud(
    heatmap: dict[str, Any],
    image_path: Path,
    *,
    use_gemini: bool = True,
    depth_cap_m: float = 10.0,
) -> dict[str, Any]:
    """analyze_heatmap ciktisina HUD alanlarini ekler."""
    path = Path(image_path)
    stats = heatmap.get("heatmap_stats", {})
    cardinal, heading_deg = _detect_cardinal_from_top_band(path)
    surface_ref_ok = _detect_surface_ref_ok(path)
    active_sensor = _detect_active_sensor(stats)
    depth_m = heatmap.get("depth_label_m")
    depth_source = "local_parser" if depth_m is not None else "unknown"
    heading_source = "local_parser" if heading_deg is not None else "unknown"
    sensor_source = "unknown"
    depth_label_text = heatmap.get("depth_label_text")
    anomaly_gauge = heatmap.get("anomaly_gauge")
    gauge_source = "local_parser" if anomaly_gauge is not None else "unknown"

    if use_gemini and (heading_deg is None or depth_m is None or anomaly_gauge is None):
        gemini_hud = _read_hud_with_gemini(path)
        if gemini_hud.get("heading_cardinal"):
            candidate_cardinal = str(gemini_hud["heading_cardinal"]).upper()
            candidate_heading = cardinal_to_deg(candidate_cardinal)
            if candidate_heading is not None:
                cardinal = candidate_cardinal
                heading_deg = candidate_heading
                heading_source = "gemini_vision"
        if gemini_hud.get("heading_deg") is not None:
            try:
                candidate_heading = float(gemini_hud["heading_deg"])
                if isfinite(candidate_heading) and 0 <= candidate_heading < 360:
                    heading_deg = candidate_heading
                    heading_source = "gemini_vision"
            except (TypeError, ValueError):
                pass
        if gemini_hud.get("depth_m") is not None:
            try:
                candidate_depth = float(gemini_hud["depth_m"])
                cap = float(depth_cap_m)
                if isfinite(cap) and cap >= 0 and isfinite(candidate_depth) and 0 <= candidate_depth <= cap:
                    depth_m = candidate_depth
                    depth_source = "gemini_vision"
            except (TypeError, ValueError, OverflowError):
                pass
        if gemini_hud.get("depth_label_text"):
            depth_label_text = str(gemini_hud["depth_label_text"])
            parsed = parse_depth_label_text(depth_label_text)
            try:
                cap = float(depth_cap_m)
                if isfinite(cap) and cap >= 0 and parsed is not None and isfinite(parsed) and 0 <= parsed <= cap:
                    depth_m = parsed
                    depth_source = "gemini_screen_label"
            except (TypeError, ValueError, OverflowError):
                pass
        if gemini_hud.get("active_sensor") in ("magnetic", "thermal"):
            active_sensor = gemini_hud["active_sensor"]
            sensor_source = "gemini_vision"
        if gemini_hud.get("anomaly_gauge") is not None:
            try:
                candidate_gauge = float(gemini_hud["anomaly_gauge"])
                if isfinite(candidate_gauge) and 0 <= candidate_gauge <= 100:
                    anomaly_gauge = candidate_gauge
                    gauge_source = "gemini_vision"
            except (TypeError, ValueError):
                pass

    merged = dict(heatmap)
    merged.update({
        "heading_deg": heading_deg,
        "heading": heading_deg,
        "heading_cardinal": cardinal,
        "depth_m": depth_m,
        "depth_label_m": depth_m,
        "depth_label_text": depth_label_text,
        "surface_ref_ok": surface_ref_ok,
        "active_sensor": active_sensor,
        "hud_sources": {
            "heading": heading_source,
            "depth": depth_source,
            "active_sensor": sensor_source,
            "anomaly_gauge": gauge_source,
        },
    })
    if anomaly_gauge is not None:
        merged["anomaly_gauge"] = anomaly_gauge
    else:
        merged.pop("anomaly_gauge", None)
    try:
        from actions.elic_inference import format_inference_summary, infer_scene
        inference = infer_scene(merged)
        merged["inference"] = {
            "findings": inference.get("findings"),
            "hypotheses": inference.get("hypotheses"),
            "top_hypothesis": inference.get("top_hypothesis"),
            "recommended_actions": inference.get("recommended_actions"),
            "summary": format_inference_summary(inference),
        }
    except Exception:
        pass
    return merged


def read_elic_hud(
    image_path: Path,
    depth_cap_m: float = 10.0,
    use_gemini: bool = True,
    heatmap: dict[str, Any] | None = None,
) -> dict[str, Any]:
    path = Path(image_path)
    heatmap = heatmap or analyze_heatmap(path, depth_cap_m=depth_cap_m)
    return enrich_heatmap_with_hud(
        heatmap,
        path,
        use_gemini=use_gemini,
        depth_cap_m=depth_cap_m,
    )
