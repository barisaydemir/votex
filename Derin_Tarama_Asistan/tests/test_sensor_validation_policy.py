"""Legacy3DMAG donanim siniri icin DTA arac politikasi testleri."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions.sensor_validation import (
    DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG,
    DEVICE_PROFILE_PROTON_ELIC,
    DEVICE_PROFILE_BLOCK_MESSAGE,
    device_profile_block_message,
    normalize_device_profile,
    should_block_device_tool,
    allowed_device_tools,
    should_recommend_thermal,
    recommend_sensor_switch,
    set_last_magnetic_analysis,
)


def test_artemis_profile_blocks_elic_and_thermal_tools():
    profile = DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG
    assert should_block_device_tool(profile, "verify_with_thermal")
    assert should_block_device_tool(profile, "recommend_sensor_switch", {"target": "thermal"})
    assert should_block_device_tool(profile, "export_elic_case")
    assert should_block_device_tool(profile, "recommend_sensor_switch", {"target": "magnetic"})
    assert not should_block_device_tool(profile, "analyze_votex_screen")
    assert not should_block_device_tool(profile, "analyze_workspace_screens")
    assert not should_block_device_tool(profile, "guide_votex")
    # Model/görünür metinlerde profil adı ANILMAZ: ekran "VOTEX" diye anılır.
    assert "VOTEX" in DEVICE_PROFILE_BLOCK_MESSAGE
    assert "Artemis" not in DEVICE_PROFILE_BLOCK_MESSAGE
    assert "Legacy3DMAG" not in DEVICE_PROFILE_BLOCK_MESSAGE


def test_elic_profile_keeps_thermal_and_elic_tools_available():
    profile = DEVICE_PROFILE_PROTON_ELIC
    assert not should_block_device_tool(profile, "verify_with_thermal")
    assert not should_block_device_tool(profile, "recommend_sensor_switch", {"target": "thermal"})
    assert not should_block_device_tool(profile, "analyze_elic_screen")
    assert should_block_device_tool(profile, "analyze_votex_screen")
    assert should_block_device_tool(profile, "guide_votex")
    assert not should_block_device_tool(profile, "analyze_workspace_screens")


def test_unknown_profile_allows_only_common_tools():
    assert not should_block_device_tool(None, "sys_info")
    assert not should_block_device_tool(None, "save_memory")
    assert should_block_device_tool(None, "analyze_elic_screen")
    assert should_block_device_tool(None, "verify_with_thermal")
    assert should_block_device_tool(None, "analyze_votex_screen")
    assert "cihaz profili" in device_profile_block_message(None).lower()
    assert should_block_device_tool("unknown", "analyze_elic_screen")
    assert should_block_device_tool("unknown", "guide_votex")
    assert should_block_device_tool(None, "future_unregistered_tool")
    assert allowed_device_tools(None) == frozenset({"sys_info", "save_memory", "delete_memory"})


def test_profile_capability_sets_are_mutually_exclusive_and_complete():
    elic = allowed_device_tools(DEVICE_PROFILE_PROTON_ELIC)
    artemis = allowed_device_tools(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
    assert "verify_with_thermal" in elic and "guide_votex" not in elic
    assert "guide_votex" in artemis and "verify_with_thermal" not in artemis
    assert "analyze_workspace_screens" in (elic & artemis)


def test_profile_must_be_explicit_and_supported():
    assert normalize_device_profile("proton_elic") == DEVICE_PROFILE_PROTON_ELIC
    assert normalize_device_profile("artemis_legacy3dmag") == DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG
    assert normalize_device_profile("ELIC, termal ekran") is None
    assert normalize_device_profile(None) is None


def test_unknown_or_thermal_sensor_state_never_recommends_cross_check():
    set_last_magnetic_analysis(None)
    assert not should_recommend_thermal({"heatmap_stats": {"void_pct": 8}})
    assert "doğrulanmalı" in recommend_sensor_switch("thermal")
    set_last_magnetic_analysis({"active_sensor": "thermal", "heatmap_stats": {"void_pct": 8}})
    assert not should_recommend_thermal({"active_sensor": "thermal", "heatmap_stats": {"void_pct": 8}})
    assert "doğrulanmalı" in recommend_sensor_switch("thermal")


def test_user_words_never_change_selected_profile():
    from actions.sensor_validation import update_legacy3dmag_context
    assert update_legacy3dmag_context(False, "Legacy3DMAG DİK ÇEKİM VAKA ÖZETİ") is False
    assert update_legacy3dmag_context(True, "Şimdi Proton ELIC ekranını yorumla") is True

