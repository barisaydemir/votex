"""Çalışma zamanı VOTEX-only — ELIC modele bildirilmez ve yürütülmez.

ELIC profili/araç yetenekleri `test_elic_profile_intact.py` sözleşmesi için
tanımlı kalır; bu test onların ÇALIŞMA ZAMANINA sızmadığını kilitler.
"""

from __future__ import annotations

import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import main  # noqa: E402
from actions.sensor_validation import (  # noqa: E402
    ELIC_RUNTIME_TOOLS,
    RUNTIME_DEVICE_PROFILE,
    RUNTIME_TOOL_NAMES,
)


def test_runtime_declares_only_votex_tools():
    names = {declaration["name"] for declaration in main.TOOL_DECLARATIONS}
    assert names == set(RUNTIME_TOOL_NAMES)
    assert not names & ELIC_RUNTIME_TOOLS


def test_runtime_prompt_has_no_elic_instructions():
    prompt = main.load_system_prompt(RUNTIME_DEVICE_PROFILE)
    assert "ELIC" not in prompt
    assert "VOTEX CANLI 3D (asıl çalışma modu)" in prompt


def test_runtime_rejects_legacy_elic_profile(monkeypatch):
    class _UI:
        def __init__(self):
            self.logs = []

        def write_log(self, text):
            self.logs.append(text)

    live = main.JarvisLive.__new__(main.JarvisLive)
    live.ui = _UI()
    live._device_profile = RUNTIME_DEVICE_PROFILE
    live._device_case_context = None
    live._profile_generation = 0
    live._pending_profile_commands = []
    live._profile_lock = threading.RLock()
    live._profile_transition_lock = threading.RLock()
    monkeypatch.setattr(main, "_boot_log", lambda _text: None)

    assert live._set_device_profile("proton_elic") is None
    assert live._device_profile == RUNTIME_DEVICE_PROFILE
    assert live._profile_generation == 0
    assert any("ELIC profili kaldırıldı" in line for line in live.ui.logs)
