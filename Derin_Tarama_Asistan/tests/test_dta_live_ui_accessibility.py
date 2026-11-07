"""Headless tests for incremental DTA assistant text and live audio handling."""

from __future__ import annotations

import asyncio
import sys
import time
import threading
from collections import deque
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import main as dta_main
from ui import JarvisUI


class _FakeRoot:
    def __init__(self):
        self.calls = []
        self.defer_zero = False

    def after(self, delay, callback, *args):
        self.calls.append((delay, callback, args))
        if delay != 0 or not self.defer_zero:
            callback(*args)


class _FakeText:
    def __init__(self):
        self.content = ""
        self.options = {}
        self.marks = {}

    def configure(self, **kwargs):
        self.options.update(kwargs)

    def insert(self, _index, text, *_tags):
        self.content += text

    def delete(self, start, _end):
        if start == "dta_stream_start":
            self.content = self.content[:self.marks.get(start, len(self.content))]

    def mark_set(self, mark, _index):
        self.marks[mark] = len(self.content)

    def mark_gravity(self, *_args):
        pass

    def see(self, *_args):
        pass


class _FakeCanvas:
    def __init__(self, width=104, height=52):
        self.options = {"width": width, "height": height}
        self.bindings = {}
        self.items = []

    def __getitem__(self, key):
        return self.options[key]

    def delete(self, _tag):
        self.items.clear()

    def create_line(self, *args, **kwargs):
        self.items.append(("line", args, kwargs))

    def create_text(self, *args, **kwargs):
        self.items.append(("text", args, kwargs))

    def create_rectangle(self, *args, **kwargs):
        self.items.append(("rectangle", args, kwargs))

    def configure(self, **kwargs):
        self.options.update(kwargs)

    def bind(self, sequence, callback):
        self.bindings[sequence] = callback


def _ui():
    ui = object.__new__(JarvisUI)
    ui.root = _FakeRoot()
    ui.typing_queue = deque()
    ui.is_typing = False
    ui.log_text = _FakeText()
    return ui


def test_streaming_log_batches_deltas_and_finishes_one_assistant_line():
    ui = _ui()
    ui.root.defer_zero = True

    ui.write_streaming_log("Merhaba ", start=True)
    ui.write_streaming_log("dünya")
    assert ui.log_text.content == ""
    assert len(ui.root.calls) == 1
    _delay, callback, args = ui.root.calls.pop(0)
    callback(*args)
    assert ui.log_text.content == "DTA: Merhaba dünya"
    assert ui._stream_log_active is True

    ui.write_streaming_log(finish=True)
    _delay, callback, args = ui.root.calls.pop(0)
    callback(*args)
    assert ui.log_text.content == "DTA: Merhaba dünya\n"
    assert ui.log_text.options["state"] == "disabled"
    assert ui._stream_log_active is False


def test_streaming_log_can_remove_interrupted_partial_response():
    ui = _ui()
    ui.write_streaming_log("Yarım yanıt", start=True)
    ui.write_streaming_log(reset=True)
    assert ui.log_text.content == ""
    assert ui._stream_log_active is False


def test_transcript_delta_handles_incremental_and_cumulative_chunks():
    append, delta = dta_main.JarvisLive._transcript_delta("", "Merhaba ")
    assert (append, delta) == ("Merhaba ", "Merhaba ")
    append, delta = dta_main.JarvisLive._transcript_delta(append, "Merhaba dünya")
    assert (append, delta) == ("Merhaba dünya", "dünya")
    append, delta = dta_main.JarvisLive._transcript_delta(append, "Merhaba dünya!")
    assert (append, delta) == ("Merhaba dünya!", "!")
    append, delta = dta_main.JarvisLive._transcript_delta(append, "Merhaba dünya!")
    assert (append, delta) == ("Merhaba dünya!", "")


def test_receive_audio_streams_deltas_then_pushes_complete_turn(monkeypatch, tmp_path):
    class _StopReceive(Exception):
        pass

    class _Session:
        async def receive(self):
            for text, complete in (("Merhaba ", False), ("dünya.", False), (None, True)):
                yield SimpleNamespace(
                    data=None,
                    tool_call=None,
                    server_content=SimpleNamespace(
                        output_transcription=SimpleNamespace(text=text) if text else None,
                        model_turn=None,
                        input_transcription=None,
                        turn_complete=complete,
                        interrupted=False,
                    ),
                )
            raise _StopReceive

    class _UI:
        def __init__(self):
            self.stream_calls = []
            self.logs = []

        def write_streaming_log(self, text="", **kwargs):
            self.stream_calls.append((text, {key: value for key, value in kwargs.items() if key != "on_first_text"}))
            callback = kwargs.get("on_first_text")
            if callable(callback) and text:
                callback()

        def write_log(self, text):
            self.logs.append(text)

        def mark_user_activity(self, *_args):
            pass

        def set_state(self, *_args):
            pass

    ui = _UI()
    live = dta_main.JarvisLive.__new__(dta_main.JarvisLive)
    live.session = _Session()
    live.ui = ui
    live._audio_latency_turn = None
    live._text_latency_lock = threading.Lock()
    live._text_latency_queue = deque()
    live._text_latency_sequence = 1
    text_turn = dta_main.TextTurnLatency(1, "text_entry", time.perf_counter() - 0.1)
    text_turn.mark_send_started(time.perf_counter() - 0.08)
    text_turn.mark_send_completed(time.perf_counter() - 0.07)
    live._text_latency_queue.append(text_turn)
    pushed = []
    live.set_speaking = lambda *_args: None
    live._push_votex_chat = lambda user, assistant: pushed.append((user, assistant))
    monkeypatch.setattr(dta_main, "USER_DATA_DIR", tmp_path)
    monkeypatch.setattr(dta_main, "_boot_log", lambda *_args: None)

    with pytest.raises(_StopReceive):
        asyncio.run(live._receive_audio())

    assert ui.stream_calls == [
        ("Merhaba ", {"start": True}),
        ("dünya.", {"start": False}),
        ("", {"finish": True}),
    ]
    assert ui.logs == []
    assert pushed == [("", "Merhaba dünya.")]
    assert text_turn.status == "completed"
    assert text_turn.first_output_at is not None
    assert text_turn.first_text_at is not None
    assert text_turn.first_text_rendered_at is not None
    assert text_turn.completed_at is not None


def test_pcm_rms_to_meter_is_bounded_and_responds_to_level():
    assert dta_main.microphone_level_percent(0) == 0.0
    quiet = dta_main.microphone_level_percent(400)
    loud = dta_main.microphone_level_percent(16000)
    assert 0 <= quiet < loud <= 100
    assert dta_main.microphone_level_percent(32767) == 100.0
    assert dta_main.microphone_level_percent(50000) == 100.0


def test_audio_activity_detector_preserves_silence_and_flushes_only_after_safe_gap():
    detector = dta_main.AudioActivityDetector(
        sample_rate=16000, frame_samples=1024, threshold=400, end_silence_s=0.6,
    )

    leading_silence = b"\x00\x00" * 16
    speech = b"\x10\x00" * 16
    pause = b"\x00\x00" * 16

    assert detector.process(leading_silence, rms=0, now=0.0) == ([], False, False)
    chunks, started, ended = detector.process(speech, rms=500, now=0.1)
    assert chunks == [leading_silence, speech]
    assert (started, ended) == (True, False)
    assert detector.process(pause, rms=0, now=0.2) == ([pause], False, False)
    assert detector.process(speech, rms=500, now=0.5) == ([speech], False, False)
    assert detector.process(pause, rms=0, now=0.6) == ([pause], False, False)
    assert detector.process(pause, rms=0, now=1.19) == ([pause], False, False)
    assert detector.process(pause, rms=0, now=1.2) == ([pause], False, True)
    assert detector.process(pause, rms=0, now=1.3) == ([], False, False)


def test_audio_activity_detector_flushes_active_speech_once_when_stopped():
    detector = dta_main.AudioActivityDetector(sample_rate=16000, frame_samples=1024)
    detector.process(b"speech", rms=900, now=3.0)

    assert detector.stop() is True
    assert detector.stop() is False
    assert detector.process(b"silence", rms=0, now=3.1) == ([], False, False)


def test_send_realtime_turn_end_sends_gemini_audio_stream_end(monkeypatch):
    class _StopSend(Exception):
        pass

    class _Session:
        def __init__(self):
            self.calls = []

        async def send_realtime_input(self, **kwargs):
            self.calls.append(kwargs)
            if "audio_stream_end" in kwargs:
                raise _StopSend

    class _Blob:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)

    live = dta_main.JarvisLive.__new__(dta_main.JarvisLive)
    live.session = _Session()
    live.out_queue = asyncio.Queue()
    live.out_queue.put_nowait({"data": b"pcm", "latency_turn": None})
    live.out_queue.put_nowait({"audio_stream_end": True, "latency_turn": None})
    monkeypatch.setattr(dta_main, "types", type("_Types", (), {"Blob": _Blob}))

    async def _run():
        try:
            await live._send_realtime()
        except _StopSend:
            pass

    asyncio.run(_run())
    assert live.session.calls[0]["audio"].data == b"pcm"
    assert live.session.calls[1] == {"audio_stream_end": True}


def test_live_audio_config_keeps_server_vad_and_reasonable_silence_window():
    vad = dta_main.LIVE_REALTIME_INPUT_CONFIG["automatic_activity_detection"]
    assert vad["disabled"] is False
    assert vad["prefix_padding_ms"] == 120
    assert vad["silence_duration_ms"] == 700
    assert vad["silence_duration_ms"] >= 500


def test_audio_latency_measurements_are_numeric_and_do_not_include_user_content():
    turn = dta_main.AudioTurnLatency(7, started_at=10.0)
    turn.mark_speech(12.0)
    turn.mark_sent(10.15)
    turn.mark_send_completed(10.2)
    turn.mark_first_output(10.4)
    turn.mark_first_audio(10.45)
    turn.mark_playback_started(10.5)
    turn.max_queue_depth = 2
    turn.dropped_chunks = 1

    metrics = turn.measurements(completed_at=11.0)
    assert metrics == {
        "mic_to_first_send_ms": 150,
        "mic_to_first_send_complete_ms": 200,
        "mic_to_first_model_output_ms": 400,
        "mic_to_first_audio_ms": 450,
        "last_detected_voice_to_first_audio_ms": 0,
        "first_audio_to_playback_start_ms": 50,
        "mic_to_playback_start_ms": 500,
        "mic_to_turn_complete_ms": 1000,
        "first_audio_to_turn_complete_ms": 550,
        "max_audio_send_queue_depth": 2,
        "dropped_input_audio_chunks": 1,
    }
    assert all(isinstance(value, int) for value in metrics.values())


def test_audio_latency_metrics_mark_missing_response_as_not_available():
    turn = dta_main.AudioTurnLatency(1, started_at=4.0)
    metrics = turn.measurements(completed_at=5.0)
    assert metrics["mic_to_first_send_ms"] is None
    assert metrics["mic_to_first_send_complete_ms"] is None
    assert metrics["mic_to_first_audio_ms"] is None
    assert metrics["mic_to_turn_complete_ms"] == 1000


def test_text_latency_separates_send_model_text_render_and_completion():
    turn = dta_main.TextTurnLatency(4, "text_entry", started_at=10.0)
    turn.mark_send_started(10.02)
    turn.mark_send_completed(10.05)
    turn.mark_first_output(10.42)
    turn.mark_first_text(10.48)
    turn.mark_first_text_rendered(10.50)
    turn.completed_at = 10.90
    turn.mark_tool_started(10.60)
    turn.mark_tool_finished(10.75)

    assert turn.measurements() == {
        "input_to_send_start_ms": 20,
        "send_duration_ms": 30,
        "input_to_send_complete_ms": 50,
        "send_complete_to_first_model_output_ms": 370,
        "send_complete_to_first_text_ms": 430,
        "first_model_output_to_text_ms": 60,
        "model_text_to_ui_render_ms": 20,
        "input_to_first_text_ms": 480,
        "input_to_first_visible_text_ms": 500,
        "input_to_turn_complete_ms": 900,
        "first_text_to_turn_complete_ms": 420,
        "tool_execution_total_ms": 150,
    }
    assert "Gemini yanıtının devamı/turun kapanışı" in turn.diagnose()

    model_wait_turn = dta_main.TextTurnLatency(5, "text_entry", started_at=0.0)
    model_wait_turn.mark_send_completed(0.02)
    model_wait_turn.mark_first_output(0.25)
    model_wait_turn.mark_first_text(0.30)
    assert "Ağ + Gemini ilk çıktı" in model_wait_turn.diagnose()


def test_text_latency_jsonl_is_private_and_single_line_per_turn(monkeypatch, tmp_path):
    diagnostics = []
    live = dta_main.JarvisLive.__new__(dta_main.JarvisLive)
    live._text_latency_lock = threading.Lock()
    live._text_latency_queue = deque()
    live.ui = SimpleNamespace(write_debug=lambda text, level="INFO": diagnostics.append((text, level)))
    turn = dta_main.TextTurnLatency(8, "text_entry", started_at=20.0)
    turn.mark_send_started(20.01)
    turn.mark_send_completed(20.02)
    turn.mark_first_output(20.10)
    turn.mark_first_text(20.11)
    turn.mark_first_text_rendered(20.12)
    turn.completed_at = 20.2
    live._text_latency_queue.append(turn)
    monkeypatch.setattr(dta_main, "USER_DATA_DIR", tmp_path)
    monkeypatch.setattr(dta_main, "_boot_log", lambda *_args: None)

    live._finish_text_latency(turn, "completed")
    live._finish_text_latency(turn, "completed")

    log_path = tmp_path / "logs" / "session-diagnostics.jsonl"
    lines = log_path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    event = __import__("json").loads(lines[0])
    assert event["event"] == "dta_text_turn_latency"
    assert event["status"] == "completed"
    assert event["source"] == "text_entry"
    assert event["measurements"]["send_complete_to_first_text_ms"] == 90
    assert "text" not in event
    assert "secret text" not in lines[0].lower()
    assert diagnostics and "Yazılı sohbet gecikmesi" in diagnostics[0][0]


def test_streaming_ui_invokes_first_text_callback_when_rendered():
    ui = _ui()
    callbacks = []
    ui.write_streaming_log("İlk yanıt", start=True, on_first_text=lambda: callbacks.append("rendered"))

    assert ui.log_text.content == "DTA: İlk yanıt"
    assert callbacks == ["rendered"]


def test_typed_turkish_input_is_sent_unchanged_to_single_live_turn(monkeypatch):
    class _Session:
        def __init__(self):
            self.calls = []

        async def send_client_content(self, **kwargs):
            self.calls.append(kwargs)

    live = dta_main.JarvisLive.__new__(dta_main.JarvisLive)
    live.session = _Session()
    live.ui = SimpleNamespace(write_log=lambda *_args: None, set_state=lambda *_args: None)
    original = "Lütfen bu ölçüm sonuçlarını Türkçe açıkla."
    monkeypatch.setattr(dta_main, "_boot_log", lambda *_args: None)

    assert asyncio.run(live._send_user_text(original)) is True
    assert live.session.calls == [{
        "turns": {"role": "user", "parts": [{"text": original}]},
        "turn_complete": True,
    }]


def test_jarvis_text_submit_passes_performance_timestamp(monkeypatch):
    ui = _ui()
    ui._input_var = SimpleNamespace(get=lambda: "test", set=lambda _value: None)
    ui.paused = False
    ui.write_log = lambda *_args: None
    ui.on_stop_command = None
    captured = []
    ui.on_text_command = lambda *args, **kwargs: captured.append((args, kwargs))

    ui._on_input_submit()

    deadline = time.time() + 1
    while not captured and time.time() < deadline:
        time.sleep(0.005)
    assert captured[0][0] == ("test",)
    assert isinstance(captured[0][1]["submitted_at"], float)


def test_dta_prompt_defaults_to_direct_turkish_without_translation():
    prompt = dta_main.load_system_prompt()
    assert "once Ingilizceye cevirme" in prompt
    assert "yanitini baska dilden Turkceye yeniden cevirme" in prompt
    assert "Kullanicinin sana seslendigi dil KESINLIKLE TURKCE'DIR" not in prompt
