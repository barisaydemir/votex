"""CANLI 3D panel durumu → DTA metni sözleşmesi."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions import votex_live_state  # noqa: E402


def _state():
    return {
        "schema": "votex_live_state",
        "schemaVersion": 1,
        "revision": 7,
        "generatedAt": "2026-11-13T12:00:00",
        "link": {
            "text": "Bağlı · 12 kanal",
            "stream": "42 nokta · 8 hücre",
            "signal": "|B| 58,2 nT",
            "mode": "mod: canlı",
        },
        "scene": {
            "mode": "probe-radar",
            "angle": "oblique",
            "autoRefit": True,
            "pointCount": 42,
            "cells": 8,
            "gridRes": 32,
            "source": "measured",
            "hasContent": True,
            "frame": {"widthM": 10.5, "lengthM": 8.0, "measured": True},
        },
        "channels": {
            "roles": {"K1": "position_x", "K2": "position_y"},
            "followText": "eşleme hazır · uygulanmadı",
            "followAuto": False,
        },
        "acquisition": {
            "record": "kayıt açık · 1,2 MB",
            "frame": "kare kaydı kapalı · 3 kare",
            "replay": "oynatma yok",
            "replaySpeed": 1.0,
        },
        "analysis": {
            "ran": True,
            "rows": 2,
            "detections": 1,
            "keptCount": 1,
            "auto": True,
            "intervalMs": 2500,
            "text": "2 satır · 1 tespit",
            "rangeNote": "bana 4,2 m · 53°",
            "guidanceNote": "hafif sağa dön",
            "noiseNote": "gürültü tabanı 1,2 nT",
        },
        "passes": [
            {"direction": "+x", "level": 2, "fromCount": 0, "toCount": 18},
        ],
        "voids": {
            "count": 1,
            "summary": "1 boşluk işareti",
            "evidence": "içinde 4 hücre · düşüş var",
        },
        "labels": {"summary": "1 doğrulandı · 0 reddedildi", "note": "etiket yazıldı"},
        "identity": {"status": "test hazır", "summary": "eksen #4→#5"},
        "pose": {
            "xM": 3.2,
            "yM": 4.1,
            "headingDeg": 87.0,
            "headingOk": True,
            "frame": "scan-m",
            "note": "",
        },
    }


def test_all_sections_are_present_and_measurement_language_is_kept():
    text = votex_live_state.format_live_state(_state())
    assert "CANLI 3D PANEL DURUMU (rev 7" in text
    assert "Bağlantı: Bağlı · 12 kanal" in text
    assert "10,5 × 8 m (ölçülen)" in text
    assert "Kanal eşlemesi: K1→position_x · K2→position_y" in text
    assert "Oturum kaydı: kayıt açık" in text
    assert "Eş zamanlı: açık · aralık 2,5 s" in text
    assert "+x · seviye 2 · nokta 0–18" in text
    assert "operatör işaretidir; tespit değildir" in text
    assert "Saha doğrulaması: 1 doğrulandı" in text
    assert "baş 87° (ölçüldü)" in text


def test_single_section_and_unknown_section():
    scene = votex_live_state.format_live_state(_state(), "scene")
    assert scene.startswith("CANLI 3D PANEL DURUMU")
    assert "Sahne:" in scene
    assert "Bağlantı:" not in scene
    unknown = votex_live_state.format_live_state(_state(), "olmayan")
    assert "Bilinmeyen bölüm" in unknown
    assert "link" in unknown


def test_missing_or_wrong_state_is_not_fabricated():
    missing = votex_live_state.format_live_state(None)
    assert "panel durumu yok" in missing
    wrong = votex_live_state.format_live_state({"schema": "votex_live3d"})
    assert "panel durumu yok" in wrong


def test_missing_values_say_unknown_not_zero():
    text = votex_live_state.format_live_state(
        {"schema": "votex_live_state", "revision": 1, "scene": {}, "pose": {}},
        "pose",
    )
    assert "konum ölçülmedi" in text
    scene = votex_live_state.format_live_state(
        {"schema": "votex_live_state", "revision": 1, "scene": {}}, "scene"
    )
    assert "çerçeve yok" in scene


def test_acquisition_reads_the_single_playback_module_fields():
    state = _state()
    state["acquisition"].update(
        {
            "name": "Kuzey tünel · cihaz-ble-1.bin",
            "recordFps": 2.0,
            "playbackFps": 8.3,
            "frameIndex": 4,
            "frameCount": 10,
            "resolution": "hücre 0,25 m · 120 nokta",
        }
    )
    text = votex_live_state.format_live_state(state, "acquisition")
    assert "Kayıt künyesi: Kuzey tünel · cihaz-ble-1.bin" in text
    assert "kayıt 2 kare/sn (ölçülen)" in text
    assert "oynatma 8,3 kare/sn (gösterim)" in text
    assert "Kare: 4/10" in text
    assert "Çözünürlük: hücre 0,25 m · 120 nokta" in text


def test_acquisition_does_not_invent_missing_fps_or_resolution():
    state = _state()
    state["acquisition"] = {
        "record": "kayıt kapalı",
        "frame": "kare kaydı kapalı",
        "replay": "oynatma yok",
        "replaySpeed": 1.0,
    }
    text = votex_live_state.format_live_state(state, "acquisition")
    assert "kare/sn" not in text
    assert "Çözünürlük:" not in text
    assert "Kare:" not in text
