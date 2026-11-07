"""Respan izleme koprusu birim testleri.

Testler Respan SDK'sini ve Google GenAI enstrumantasyonunu taklit eder
(ag cagrisi yok, gercek anahtar yok); anahtar okuma, tek seferlik kurulum,
anahtar yokken no-op davranis ve flush sozlesmesi gercek koddur.

pytest ile ya da dogrudan `python tests/test_respan_tracing.py` ile calisir.
"""

from __future__ import annotations

import io
import sys
import types
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions import respan_tracing  # noqa: E402

ELIC_VISION_PATH = ROOT / "actions" / "elic_vision.py"


def _fake_sdk(created: list) -> dict:
    """Kurulumu kaydeden sahte `respan` + Google GenAI enstrumantasyonu."""

    respan_module = types.ModuleType("respan")

    class Respan:
        def __init__(self, **kwargs):
            self.kwargs = kwargs
            self.flushed = 0
            created.append(self)

        def flush(self):
            self.flushed += 1

    respan_module.Respan = Respan

    instrumentation_module = types.ModuleType("respan_instrumentation_google_genai")

    class GoogleGenAIInstrumentor:
        def __init__(self):
            self.active = True

    instrumentation_module.GoogleGenAIInstrumentor = GoogleGenAIInstrumentor
    return {
        "respan": respan_module,
        "respan_instrumentation_google_genai": instrumentation_module,
    }


class RespanTracingTests(unittest.TestCase):
    def setUp(self):
        self.state = {"initialised": False, "enabled": False, "client": None}
        self.created: list = []
        patcher = patch.object(respan_tracing, "_STATE", self.state)
        patcher.start()
        self.addCleanup(patcher.stop)

    def _env(self, **values):
        env = {"RESPAN_API_KEY": ""}
        env.update(values)
        return patch.dict("os.environ", env)

    def test_no_key_does_nothing(self):
        with self._env(), patch.dict(sys.modules, _fake_sdk(self.created)):
            with redirect_stdout(io.StringIO()):
                self.assertFalse(respan_tracing.has_api_key())
                self.assertFalse(respan_tracing.setup_respan_tracing())
                respan_tracing.flush_respan_tracing()
        self.assertEqual(self.created, [])
        self.assertFalse(respan_tracing.is_tracing_enabled())
        self.assertEqual(self.state["client"], None)

    def test_key_enables_tracing_once_and_flushes(self):
        with self._env(RESPAN_API_KEY="rs_test_key") as _env, patch.dict(
            sys.modules, _fake_sdk(self.created)
        ):
            with redirect_stdout(io.StringIO()):
                self.assertTrue(respan_tracing.setup_respan_tracing())
                # Ikinci cagri yeni istemci kurmaz (tek kurulum sozlesmesi).
                self.assertTrue(respan_tracing.setup_respan_tracing())
                respan_tracing.flush_respan_tracing()
        self.assertEqual(len(self.created), 1)
        self.assertTrue(respan_tracing.is_tracing_enabled())
        self.assertEqual(self.created[0].flushed, 1)

    def test_key_passed_to_sdk_with_google_genai_instrumentor(self):
        with self._env(RESPAN_API_KEY="rs_test_key"), patch.dict(
            sys.modules, _fake_sdk(self.created)
        ):
            with redirect_stdout(io.StringIO()):
                respan_tracing.setup_respan_tracing()
        instrumentations = self.created[0].kwargs.get("instrumentations") or []
        self.assertEqual(len(instrumentations), 1)
        self.assertEqual(type(instrumentations[0]).__name__, "GoogleGenAIInstrumentor")
        self.assertEqual(self.created[0].kwargs.get("app_name"), respan_tracing.APP_NAME)

    def test_missing_package_keeps_app_running(self):
        with self._env(RESPAN_API_KEY="rs_test_key"):
            with patch.dict(sys.modules, {"respan": None}):
                with redirect_stdout(io.StringIO()):
                    self.assertFalse(respan_tracing.setup_respan_tracing())
                    respan_tracing.flush_respan_tracing()
        self.assertEqual(self.created, [])
        self.assertFalse(respan_tracing.is_tracing_enabled())

    def test_empty_or_blank_key_is_not_enough(self):
        with self._env(RESPAN_API_KEY="   "), patch.dict(sys.modules, _fake_sdk(self.created)):
            self.assertEqual(respan_tracing.get_api_key(), "")
            self.assertFalse(respan_tracing.setup_respan_tracing())
        self.assertEqual(self.created, [])

    def test_elic_vision_sets_up_before_client_and_flushes_after(self):
        """Elic ekran analizi: kurulum istemciden ONCE, flush analizden SONRA."""
        source = ELIC_VISION_PATH.read_text(encoding="utf-8")
        body = source.split("def _analyze_with_gemini(", 1)[1].split("\ndef ", 1)[0]
        setup_at = body.index("setup_respan_tracing()")
        client_at = body.index("genai.Client(")
        flush_at = body.index("flush_respan_tracing()")
        self.assertLess(setup_at, client_at)
        self.assertLess(client_at, flush_at)
        self.assertIn("finally:", body[client_at:flush_at])
        self.assertIn(
            "from actions.respan_tracing import flush_respan_tracing, setup_respan_tracing",
            source,
        )


if __name__ == "__main__":
    unittest.main()
