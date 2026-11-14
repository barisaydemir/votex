"""Structured device-profile control event handling in the DTA outbox poller."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions import votex_chat


def test_ack_cursor_processes_only_pending_events_in_order_and_stops_on_failure(monkeypatch):
    events = [
        {"id": 4, "text": "önceki mesaj", "meta": "panel"},
        {"id": 5, "text": "__window_hide__", "meta": "window"},
    ]
    monkeypatch.setattr(votex_chat, "_on_window_hide", lambda _text: None)
    cursor = votex_chat._handled_prefix_cursor(events, 3, lambda *_args: False)
    assert cursor == 3


def test_ack_cursor_advances_only_through_contiguous_handled_prefix(monkeypatch):
    events = [
        {"id": 3, "text": "first", "meta": "panel"},
        {"id": 4, "text": "second", "meta": "panel"},
        {"id": 5, "text": "__window_hide__", "meta": "window"},
    ]
    calls = []
    monkeypatch.setattr(votex_chat, "_on_window_hide", lambda _text: None)

    def on_message(text):
        calls.append(text)
        return text == "first"

    cursor = votex_chat._handled_prefix_cursor(events, 2, on_message)
    assert cursor == 3
    assert calls == ["first", "second"]


def test_ack_cursor_handles_window_event_after_contiguous_messages(monkeypatch):
    events = [
        {"id": 2, "text": "first", "meta": "panel"},
        {"id": 3, "text": "__window_hide__", "meta": "window"},
    ]
    handled = []
    monkeypatch.setattr(votex_chat, "_on_window_hide", lambda text: handled.append(text))
    cursor = votex_chat._handled_prefix_cursor(events, 1, lambda _text: True)
    assert cursor == 3
    assert handled == ["__window_hide__"]


def test_dispatch_does_not_ack_window_events_without_handler(monkeypatch):
    monkeypatch.setattr(votex_chat, "_on_window_hide", None)
    assert not votex_chat._dispatch_panel_message(
        {"id": 1, "text": "__window_hide__", "meta": "window"}, lambda *_args: True
    )


def test_report_action_runs_direct_handler_and_not_chat(monkeypatch):
    calls = []
    chat_calls = []
    monkeypatch.setattr(votex_chat, "_on_report", lambda text: calls.append(text) or True)
    event = {"id": 7, "text": "__report__", "meta": "report", "role": "system"}

    assert votex_chat._dispatch_panel_message(event, lambda *args: chat_calls.append(args) or True)
    assert calls == ["__report__"]
    assert chat_calls == []


def test_report_action_without_handler_is_not_acked(monkeypatch):
    monkeypatch.setattr(votex_chat, "_on_report", None)
    assert not votex_chat._dispatch_panel_message(
        {"id": 8, "text": "__report__", "meta": "report"}, lambda *_args: True
    )


def test_fetch_live_state_validates_schema(monkeypatch):
    good = {"schema": "votex_live_state", "revision": 3, "scene": {"cells": 12}}
    monkeypatch.setattr(votex_chat, "_http_json", lambda *_args, **_kwargs: {"ok": True, "state": good})
    assert votex_chat.fetch_live_state() == good

    monkeypatch.setattr(
        votex_chat,
        "_http_json",
        lambda *_args, **_kwargs: {"ok": True, "state": {"schema": "votex_live3d"}},
    )
    assert votex_chat.fetch_live_state() is None


def test_legacy_context_is_dispatched_before_ack(monkeypatch):
    event = {
        "id": 1,
        "text": "Vaka ozeti",
        "meta": "panel",
        "deviceProfile": "artemis_legacy3dmag",
        "deviceContext": {"caseType": "legacy3dmag", "source": {"fingerprint": "fp-1"}},
    }
    calls = []

    def callback(text, profile, context):
        calls.append((text, profile, context))
        return True

    assert votex_chat._dispatch_panel_message(event, callback)
    assert calls == [("Vaka ozeti", "artemis_legacy3dmag", event["deviceContext"])]



class _StopAfterOnePoll:
    def __init__(self):
        self.stopped = False

    def clear(self):
        self.stopped = False

    def is_set(self):
        return self.stopped

    def set(self):
        self.stopped = True

    def wait(self, _timeout):
        self.stopped = True
        return True


def _run_one_poll(monkeypatch, events, callback, acknowledgements):
    monkeypatch.setattr(votex_chat, "fetch_pending_panel_messages", lambda: events)
    monkeypatch.setattr(
        votex_chat,
        "_send_ack",
        lambda: acknowledgements.append(1) or {"ok": True},
    )
    monkeypatch.setattr(votex_chat, "_ack_cursor", 0)
    monkeypatch.setattr(votex_chat, "_poll_stop", _StopAfterOnePoll())
    votex_chat._poll_loop(callback)


def test_profile_control_event_acknowledged_without_chat_text(monkeypatch):
    events = [{
        "id": 1,
        "text": "",
        "meta": "device-profile",
        "deviceProfile": "artemis_legacy3dmag",
        "deviceContext": {"clearCaseContext": False},
    }]
    callbacks = []
    acknowledgements = []

    def callback(text, profile, context):
        callbacks.append((text, profile, context))
        return True

    _run_one_poll(monkeypatch, events, callback, acknowledgements)

    assert callbacks == [("", "artemis_legacy3dmag", {"clearCaseContext": False})]
    assert acknowledgements == [1]
    assert votex_chat._ack_cursor == 1


def test_ack_retry_is_sent_after_a_transient_ack_failure(monkeypatch):
    acknowledgements = []
    replies = iter([{"ok": False}, {"ok": True}])
    monkeypatch.setattr(votex_chat, "_send_ack", lambda: acknowledgements.append(1) or next(replies))
    monkeypatch.setattr(votex_chat, "fetch_pending_panel_messages", lambda: [])
    monkeypatch.setattr(votex_chat, "_ack_cursor", 5)
    monkeypatch.setattr(votex_chat, "_poll_stop", _StopAfterOnePoll())

    # One loop pass triggers the first failed ack; its stop event lets us call a
    # second poll explicitly to prove the idempotent cursor is retried.
    votex_chat._poll_loop(lambda *_args: True)
    assert acknowledgements == [1]
    monkeypatch.setattr(votex_chat, "_poll_stop", _StopAfterOnePoll())
    votex_chat._poll_loop(lambda *_args: True)
    assert acknowledgements == [1, 1]
    assert votex_chat._ack_cursor == 5


def test_invalid_profile_event_is_not_acked(monkeypatch):
    events = [{"id": 2, "text": "", "meta": "device-profile", "deviceProfile": "made-up"}]
    acknowledgements = []
    callbacks = []
    _run_one_poll(monkeypatch, events, lambda *args: callbacks.append(args) or True, acknowledgements)
    assert callbacks == []
    assert votex_chat._ack_cursor == 0
    assert not acknowledgements
