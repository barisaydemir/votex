"""ELIC HUD alanlarının kaynak ve aralık doğrulama testleri."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from PIL import Image

from actions.compass_reader import (
    _detect_active_sensor,
    _detect_cardinal_from_top_band,
    enrich_heatmap_with_hud,
)


def _image(tmp_path: Path) -> Path:
    path = tmp_path / "hud.png"
    Image.new("RGB", (80, 60), (70, 120, 90)).save(path)
    return path


def test_local_color_heuristics_do_not_guess_sensor_or_heading(tmp_path):
    path = _image(tmp_path)
    assert _detect_active_sensor({"heatmap_stats": {"thermal_pct": 100}}) is None
    assert _detect_cardinal_from_top_band(path) == (None, None)


def test_gemini_hud_values_are_range_checked_and_sources_are_truthful(monkeypatch, tmp_path):
    path = _image(tmp_path)
    monkeypatch.setattr("actions.compass_reader._read_hud_with_gemini", lambda _path: {
        "heading_cardinal": "NE",
        "heading_deg": 900,
        "depth_m": 99,
        "depth_label_text": "Depth 99 m",
        "active_sensor": "thermal",
        "anomaly_gauge": -1,
    })
    merged = enrich_heatmap_with_hud(
        {"depth_label_m": None, "heatmap_stats": {}, "anomaly_gauge": None},
        path,
        use_gemini=True,
        depth_cap_m=10,
    )
    assert merged["heading_cardinal"] == "NE"
    assert merged["heading_deg"] == 45
    assert merged["hud_sources"]["heading"] == "gemini_vision"
    assert merged["depth_m"] is None
    assert merged["hud_sources"]["depth"] == "unknown"
    assert merged["active_sensor"] == "thermal"
    assert merged["hud_sources"]["active_sensor"] == "gemini_vision"
    assert "anomaly_gauge" not in merged


def test_gemini_label_depth_and_measurements_are_capped(monkeypatch, tmp_path):
    path = _image(tmp_path)
    monkeypatch.setattr("actions.compass_reader._read_hud_with_gemini", lambda _path: {
        "heading_deg": float("nan"),
        "depth_m": float("inf"),
        "depth_label_text": "Depth 0 m 22 cm",
        "active_sensor": "sideways",
        "anomaly_gauge": 100.1,
    })
    merged = enrich_heatmap_with_hud(
        {"depth_label_m": None, "heatmap_stats": {}, "anomaly_gauge": None},
        path,
        use_gemini=True,
        depth_cap_m=10,
    )
    assert merged["heading_deg"] is None
    assert merged["depth_m"] == 0.22
    assert merged["hud_sources"]["depth"] == "gemini_screen_label"
    assert merged["active_sensor"] is None
    assert merged["hud_sources"]["active_sensor"] == "unknown"
    assert "anomaly_gauge" not in merged


def test_non_finite_and_negative_depth_caps_do_not_raise(monkeypatch, tmp_path):
    path = _image(tmp_path)
    monkeypatch.setattr("actions.compass_reader._read_hud_with_gemini", lambda _path: {
        "depth_m": 1.0,
        "depth_label_text": "Depth 1 m",
    })
    merged = enrich_heatmap_with_hud(
        {"depth_label_m": None, "heatmap_stats": {}},
        path,
        use_gemini=True,
        depth_cap_m=float("nan"),
    )
    assert merged["depth_m"] is None

