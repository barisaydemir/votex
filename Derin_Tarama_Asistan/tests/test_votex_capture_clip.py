"""VOTEX yorumu yakalamayı VOTEX penceresine kırpar; ELIC tam ekran kalır.

Canlı denemede kadraj tüm ekran geliyordu (DTA/terminal de görünüyordu):
`capture_window(..., clip_to_window=True)` yalnız hedef pencerenin
dikdörtgenini çeker, kırpma alınamazsa tam ekrana düşer.
"""

from __future__ import annotations

import inspect

import actions.votex_vision as vv
from actions.windows_utils import capture_window


def test_capture_defaults_to_full_screen_for_elic():
    default = inspect.signature(capture_window).parameters["clip_to_window"].default
    assert default is False


def test_votex_vision_asks_for_a_window_crop(monkeypatch, tmp_path):
    image = tmp_path / "votex.png"
    image.write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 64)
    seen: dict = {}

    def fake_capture(title, **kwargs):
        seen["title"] = title
        seen["kwargs"] = kwargs
        return True, "ok", {
            "image_path": str(image),
            "window_title": "Votex 0.4.568 — Magnetic Anomaly Analysis",
            "bounds": {"width": 900, "height": 700, "rect": [0, 0, 900, 700]},
            "clip": "window",
        }

    monkeypatch.setattr(vv, "capture_window", fake_capture)
    monkeypatch.setattr(vv, "_image_looks_blank", lambda _path: False)
    monkeypatch.setattr(vv, "_analyze_votex_with_gemini", lambda *a, **k: "Oda adayı var.")

    out = vv.analyze_votex_screen("VOTEX ekranını yorumla")

    assert seen["kwargs"].get("clip_to_window") is True, "VOTEX yorumu pencereye kırpmalı"
    assert "VOTEX ekranında yorum yaptım." in out
