"""Cift ekran (ELIC + VOTEX) algilama smoke."""

from __future__ import annotations

from actions.screen_workspace import (
    _elic_candidates,
    _votex_candidates,
    analyze_workspace_screens,
    detect_open_screens,
)
from actions.sensor_validation import (
    DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG,
    DEVICE_PROFILE_PROTON_ELIC,
)


def test_candidates_include_votex_and_elic():
    assert any("elic" in c.lower() or "proton" in c.lower() for c in _elic_candidates())
    assert any("votex" in c.lower() for c in _votex_candidates())


def test_detect_open_screens_shape():
    d = detect_open_screens(DEVICE_PROFILE_PROTON_ELIC)
    assert "elic_open" in d and "votex_open" in d
    assert isinstance(d["elic_open"], bool)
    assert isinstance(d["votex_open"], bool)


def test_profile_limits_window_detection(monkeypatch):
    calls = []

    def find(*titles):
        calls.append(titles)
        return True, titles[0]

    monkeypatch.setattr("actions.screen_workspace.find_window_visible", find)
    artemis = detect_open_screens(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
    assert len(calls) == 1 and artemis["votex_open"] and not artemis["elic_open"]
    calls.clear()
    elic = detect_open_screens(DEVICE_PROFILE_PROTON_ELIC)
    assert len(calls) == 1 and elic["elic_open"] and not elic["votex_open"]


def test_unknown_profile_does_not_scan_either_window(monkeypatch):
    def unexpected_detection(*_titles):
        raise AssertionError("should not detect any device")

    monkeypatch.setattr("actions.screen_workspace.find_window_visible", unexpected_detection)
    result = detect_open_screens(None)
    assert result == {"elic_open": False, "elic_title": "", "votex_open": False, "votex_title": ""}


def test_unknown_profile_refuses_to_mix_devices():
    result = analyze_workspace_screens("ELIC ve VOTEX ekranini karsilastir", device_profile=None)
    assert "profil" in result.lower()
    assert "birlikte analiz edilmedi" in result


def test_profile_route_calls_only_selected_vision(monkeypatch):
    calls = []
    monkeypatch.setattr("actions.screen_workspace.detect_open_screens", lambda _profile: {
        "elic_open": True, "elic_title": "ELIC", "votex_open": True, "votex_title": "VOTEX",
    })
    monkeypatch.setattr("actions.elic_vision.analyze_elic_screen", lambda query: calls.append(("elic", query)) or "elic")
    monkeypatch.setattr("actions.votex_vision.analyze_votex_screen", lambda query, **kwargs: calls.append(("artemis", query, kwargs.get("device_context"))) or "artemis")

    elic = analyze_workspace_screens("Ekrani yorumla", device_profile=DEVICE_PROFILE_PROTON_ELIC)
    assert elic.endswith("elic")
    assert calls == [("elic", "Ekrani yorumla")]
    calls.clear()
    context = {"caseType": "legacy3dmag", "scan": {"stepCount": 2}}
    artemis = analyze_workspace_screens(
        "Ekrani yorumla", device_profile=DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, device_context=context
    )
    assert artemis.endswith("artemis")
    assert calls == [("artemis", "Ekrani yorumla", context)]
