"""ELIC profili bozulmadı — VOTEX'e geçiş ELIC yolunu kapatmadı.

Kilitlenen sözleşmeler:
- ELIC araçları (`analyze_elic_screen`, `export_elic_case`, `recommend_sensor_switch`,
  `verify_with_thermal`) ELIC profilinde AÇIK, VOTEX profilinde kapalı.
- VOTEX'e özel yeni araçlar ELIC profilinde KAPALI.
- ELIC sistem yönergesi ELIC sensör/HUD kurallarını taşır, VOTEX CANLI 3D
  yönergesini taşımaz (ve tersi).
- Saha taraması profili yönlendirir: ELIC → ELIC HUD, VOTEX → CANLI 3D pozu.
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import main  # noqa: E402
from actions import survey_nav  # noqa: E402
from actions.sensor_validation import (  # noqa: E402
    DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG,
    DEVICE_PROFILE_PROTON_ELIC,
    allowed_device_tools,
    normalize_device_profile,
    should_block_device_tool,
)

ELIC_TOOLS = (
    "analyze_elic_screen",
    "export_elic_case",
    "recommend_sensor_switch",
    "verify_with_thermal",
    "start_survey",
    "mark_survey_corner",
    "mark_measured_fourth",
    "get_navigation_guidance",
    "get_survey_status",
)
VOTEX_ONLY_TOOLS = (
    "analyze_votex_screen",
    "guide_votex",
    "describe_targets",
    "record_observation",
    "finish_survey_report",
    "guide_device_connection",
)


def test_elic_profile_keeps_its_tools_and_blocks_votex_ones():
    allowed = allowed_device_tools(DEVICE_PROFILE_PROTON_ELIC)
    for tool in ELIC_TOOLS:
        assert tool in allowed, f"ELIC aracı kapandı: {tool}"
    for tool in VOTEX_ONLY_TOOLS:
        assert tool not in allowed, f"VOTEX aracı ELIC'e sızdı: {tool}"


def test_votex_profile_blocks_elic_only_tools():
    for tool in ("export_elic_case", "recommend_sensor_switch", "verify_with_thermal"):
        assert should_block_device_tool(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, tool) is True
    for tool in VOTEX_ONLY_TOOLS:
        assert should_block_device_tool(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, tool) is False
    # Saha taraması iki profilde de açık (ELIC kendi HUD'unu okur).
    assert should_block_device_tool(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, "start_survey") is False
    assert should_block_device_tool(DEVICE_PROFILE_PROTON_ELIC, "start_survey") is False


def test_elic_prompt_keeps_elic_rules_only():
    prompt = main.load_system_prompt(DEVICE_PROFILE_PROTON_ELIC)
    assert "ETKIN CIHAZ PROFILI: Proton ELIC" in prompt
    assert "ELIC SENSOR MODELI" in prompt
    assert "LiDAR" in prompt
    assert "VOTEX CANLI 3D (asıl çalışma modu)" not in prompt
    assert "describe_targets" in prompt  # yasak listesinde anılır


def test_votex_prompt_keeps_live_rules_only():
    prompt = main.load_system_prompt(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
    assert "VOTEX CANLI 3D (asıl çalışma modu)" in prompt
    assert "ETKIN CIHAZ PROFILI: Proton ELIC" not in prompt


def test_elic_capture_path_stays_elic(monkeypatch):
    calls = []

    def fake_elic():
        calls.append("elic")
        return True, "ok", {"heading_deg": 42.0, "heading_cardinal": "KD"}

    monkeypatch.setattr(survey_nav, "_capture_elic_hud", fake_elic)
    monkeypatch.setattr(
        survey_nav,
        "last_snapshot",
        lambda: (_ for _ in ()).throw(AssertionError("ELIC profilinde VOTEX pozu okunmamalı")),
    )
    ok, detail, hud = survey_nav._capture_hud(DEVICE_PROFILE_PROTON_ELIC)
    assert ok and detail == "ok"
    assert hud["heading_deg"] == 42.0
    assert calls == ["elic"]


def test_votex_capture_path_uses_pose(monkeypatch):
    from datetime import datetime, timedelta, timezone

    fixed_now = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)

    class _FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return fixed_now if tz is None else fixed_now.astimezone(tz)

    monkeypatch.setattr(survey_nav, "datetime", _FrozenDatetime)
    monkeypatch.setattr(
        survey_nav,
        "last_snapshot",
        lambda: {
            "schema": "votex_live3d",
            "generatedAt": (fixed_now - timedelta(seconds=5)).isoformat(timespec="seconds"),
            "pose": {"xM": 1.5, "yM": 2.5, "headingDeg": 30.0, "headingOk": True, "frame": "scan-m"},
        },
    )
    monkeypatch.setattr(
        survey_nav,
        "_capture_elic_hud",
        lambda: (_ for _ in ()).throw(AssertionError("VOTEX profilinde ELIC ekranı okunmamalı")),
    )
    ok, _, hud = survey_nav._capture_hud(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
    assert ok
    assert hud["x_m"] == 1.5 and hud["y_m"] == 2.5 and hud["heading_deg"] == 30.0


def test_elic_corner_marking_writes_elic_heading(monkeypatch):
    state = {"active": True, "width_m": 10.0, "length_m": 10.0, "corners": [], "corner4": None}
    monkeypatch.setattr(survey_nav, "_load_session", lambda: state)
    monkeypatch.setattr(survey_nav, "_save_session", lambda data: state.update(data))
    monkeypatch.setattr(survey_nav, "max_corners_allowed", lambda: 0)
    monkeypatch.setattr(
        survey_nav,
        "_capture_elic_hud",
        lambda: (True, "ok", {"heading_deg": 42.0, "heading_cardinal": "KD", "depth_m": 1.4, "surface_ref_ok": True}),
    )
    msg = survey_nav.mark_survey_corner(1, DEVICE_PROFILE_PROTON_ELIC)
    assert "Kose 1 kaydedildi" in msg
    assert "KD" in msg
    assert state["corners"] and state["corners"][0]["heading_deg"] == 42.0


def test_profile_identity_and_ui_labels_unchanged():
    assert normalize_device_profile("proton_elic") == DEVICE_PROFILE_PROTON_ELIC
    assert normalize_device_profile("artemis_legacy3dmag") == DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG
    ui_src = (ROOT / "ui.py").read_text(encoding="utf-8")
    # ELIC etiketi ve profil seçimi durur; varsayılan VOTEX'e taşındı.
    assert '"proton_elic": "PROTON ELIC"' in ui_src
    assert "def set_device_profile" in ui_src
