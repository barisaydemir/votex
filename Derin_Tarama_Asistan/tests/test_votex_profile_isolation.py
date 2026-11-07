"""Live DTA profile/case changes start a clean, profile-scoped conversation."""

from __future__ import annotations

import asyncio
import sys
import threading
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions.sensor_validation import DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, DEVICE_PROFILE_PROTON_ELIC
import main as dta_main


class _FakeUI:
    def __init__(self):
        self.logs = []

    def write_log(self, text):
        self.logs.append(text)


def _live():
    live = dta_main.JarvisLive.__new__(dta_main.JarvisLive)
    live.ui = _FakeUI()
    live._paused = False
    live._device_profile = DEVICE_PROFILE_PROTON_ELIC
    live._device_case_context = None
    live._profile_generation = 0
    live._live_profile_generation = 0
    live._pending_profile_commands = []
    live._profile_lock = threading.RLock()
    live._profile_transition_lock = threading.RLock()
    return live


def test_profile_or_case_change_advances_generation_and_discards_old_commands(monkeypatch):
    monkeypatch.setattr(dta_main, "_boot_log", lambda _text: None)
    live = _live()
    live._pending_profile_commands = [(0, "old ELIC request")]

    changed, generation = live._set_device_profile(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
    assert changed is True
    assert generation == 1
    assert live._device_case_context is None
    assert live._pending_profile_commands == []

    case = {"caseType": "legacy3dmag", "scan": {"stepCount": 4}}
    changed, generation = live._set_device_profile(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, case)
    assert changed is True
    assert generation == 2
    assert live._device_case_context == case

    # An explicit same-profile selection clears the prior case snapshot and forces a reset.
    changed, generation = live._set_device_profile(
        DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG,
        {"clearCaseContext": True},
    )
    assert changed is True
    assert generation == 3
    assert live._device_case_context is None


def test_false_clear_control_preserves_current_case_and_generation(monkeypatch):
    monkeypatch.setattr(dta_main, "_boot_log", lambda _text: None)
    live = _live()
    case = {"caseType": "legacy3dmag", "scan": {"stepCount": 4}}
    assert live._set_device_profile(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, case)[0]

    handled = live._on_votex_panel_message(
        "", DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG, {"clearCaseContext": False}
    )

    assert handled is True
    assert live._device_case_context == case
    assert live._profile_generation == 1


def test_profile_tool_rejects_stale_generation_before_side_effect():
    live = _live()
    live._profile_generation = 2
    effects = []

    try:
        live._run_profile_tool(1, lambda: effects.append("ran"), mutating=True)
    except dta_main.ProfileSwitchRequested:
        pass
    else:
        raise AssertionError("stale tool must be rejected")

    assert effects == []


def test_profile_transition_waits_for_inflight_mutation():
    live = _live()
    started = threading.Event()
    finish = threading.Event()
    transitioned = threading.Event()

    def mutation():
        started.set()
        assert finish.wait(2)

    tool = threading.Thread(
        target=lambda: live._run_profile_tool(0, mutation, mutating=True), daemon=True
    )
    tool.start()
    assert started.wait(2)

    def switch_profile():
        live._set_device_profile(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
        transitioned.set()

    transition = threading.Thread(target=switch_profile, daemon=True)
    transition.start()
    assert not transitioned.wait(0.05)
    finish.set()
    tool.join(2)
    transition.join(2)

    assert transitioned.is_set()
    assert live._profile_generation == 1


def test_only_current_generation_commands_are_sent_to_new_live_session():
    live = _live()
    live._device_profile = DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG
    live._profile_generation = 2
    live._pending_profile_commands = [(1, "old case"), (2, "current case")]
    sent = []

    async def send(text):
        sent.append(text)
        return True

    live._send_user_text = send
    asyncio.run(live._flush_profile_commands(2))

    assert sent == ["current case"]
    assert live._pending_profile_commands == []


def test_failed_send_keeps_command_for_retry():
    live = _live()
    live._pending_profile_commands = [(0, "retry me")]

    async def fail(_text):
        return False

    live._send_user_text = fail
    asyncio.run(live._flush_profile_commands(0))
    assert live._pending_profile_commands == [(0, "retry me")]


def test_profile_switch_exception_group_is_detected():
    error = ExceptionGroup("task group", [RuntimeError("other"), dta_main.ProfileSwitchRequested("switch")])
    assert dta_main._contains_profile_switch(error)
