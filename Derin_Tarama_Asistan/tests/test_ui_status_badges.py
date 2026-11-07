"""Visible, localized status and device-profile badge helpers for the DTA UI."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ui import JarvisUI, device_profile_label, status_label_tr


def test_status_badges_cover_runtime_states_in_turkish():
    assert status_label_tr("INITIALISING") == "BAĞLANIYOR"
    assert status_label_tr("LISTENING") == "DİNLİYOR"
    assert status_label_tr("SPEAKING") == "KONUŞUYOR"
    assert status_label_tr("THINKING") == "DÜŞÜNÜYOR"
    assert status_label_tr("MUTED") == "MİKROFON KAPALI"
    assert status_label_tr("PAUSED") == "DURAKLATILDI"
    assert status_label_tr("ERROR") == "BAĞLANTI HATASI"
    assert status_label_tr("unexpected") == "DURUM BİLİNMİYOR"


def test_device_badge_displays_selected_profile_without_guessing():
    assert device_profile_label("proton_elic") == "PROTON ELIC"
    assert device_profile_label("artemis_legacy3dmag") == "ARTEMIS / LEGACY3DMAG"
    assert device_profile_label(None) == "CİHAZ SEÇİLMEDİ"
    assert JarvisUI.set_device_profile(object.__new__(JarvisUI), "artemis_legacy3dmag")
    assert not JarvisUI.set_device_profile(object.__new__(JarvisUI), "guessed from text")


def test_paused_state_takes_precedence_over_runtime_connection_state():
    ui = object.__new__(JarvisUI)
    ui.paused = True
    ui.muted = True
    ui._jarvis_state = "ERROR"
    assert ui._visible_state() == "PAUSED"
    ui.paused = False
    assert ui._visible_state() == "MUTED"
    ui.muted = False
    assert ui._visible_state() == "ERROR"
