"""VOTEX yorumu yakalamayı VOTEX penceresine kırpar; ELIC tam ekran kalır.

Kırpma sırası kilitli:
1. `PrintWindow` — pencere başka pencerenin altında olsa da kendi içeriği.
2. Boş/uygunsuzsa pencere öne alınır ve ekrandan kesilir (`bitblt`).
3. O da olmazsa tam ekrana düşülür.
"""

from __future__ import annotations

import inspect

import actions.votex_vision as vv
from actions import windows_utils as wu
from PIL import Image


def _image(size=(200, 120), color=(0, 0, 0)):
    img = Image.new("RGB", size, color)
    # Tek renk kare "boş" sayılacağı için içine kontrast koy.
    for x in range(10, size[0] - 10, 10):
        img.putpixel((x, size[1] // 2), (255, 255, 255))
    return img


def _patch_window(monkeypatch, printwindow):
    """Pencere/ekran yardımcılarını sahte pencereye bağla; çağrıları topla."""
    calls: dict = {"raise": [], "bitblt": 0}

    monkeypatch.setattr(wu, "get_window_hwnd_and_title", lambda _t: (4242, "votex.exe", "Votex 0.4.568"))
    monkeypatch.setattr(wu, "_ensure_dpi_aware", lambda: None)
    monkeypatch.setattr(wu, "_window_rect", lambda _h: (0, 0, 200, 120))
    monkeypatch.setattr(wu, "_virtual_screen_rect", lambda: (0, 0, 3840, 1080))
    monkeypatch.setattr(wu, "_capture_hwnd_printwindow", lambda _h: printwindow())
    monkeypatch.setattr(wu, "raise_window_topmost", lambda title, steal_focus=False: calls["raise"].append(title) or True)
    monkeypatch.setattr(wu, "time", type("T", (), {"sleep": staticmethod(lambda _s: None)}))

    def fake_bitblt(_bounds):
        calls["bitblt"] += 1
        return _image((200, 120), (10, 20, 30))

    monkeypatch.setattr(wu, "_capture_screen_rect", fake_bitblt)
    return calls


def test_capture_defaults_to_full_screen_for_elic():
    assert inspect.signature(wu.capture_window).parameters["clip_to_window"].default is False


def test_printwindow_content_is_used_without_stealing_focus(monkeypatch, tmp_path):
    calls = _patch_window(monkeypatch, lambda: _image())
    ok, _detail, payload = wu.capture_window("Votex", tmp_path / "a.png", clip_to_window=True)
    assert ok
    assert payload["detail"] == "window_crop_printwindow"
    assert payload["clip"] == "window"
    # Yakalama sonunda DTA öne alınır; VOTEX'in öne alınması beklenmez.
    assert [t for t in calls["raise"] if "Votex" in t] == [], "PrintWindow kare verdiyse VOTEX öne alınmamalı"
    assert calls["bitblt"] == 0
    assert (payload["bounds"]["width"], payload["bounds"]["height"]) == (200, 120)


def test_blank_printwindow_falls_back_to_raise_and_bitblt(monkeypatch, tmp_path):
    # Tek renk (boş) bitmap: PrintWindow pencere içeriğini veremedi.
    calls = _patch_window(monkeypatch, lambda: Image.new("RGB", (200, 120), (0, 0, 0)))
    ok, _detail, payload = wu.capture_window("Votex", tmp_path / "b.png", clip_to_window=True)
    assert ok
    assert payload["detail"] == "window_crop_bitblt"
    assert payload["clip"] == "window"
    assert "Votex 0.4.568" in calls["raise"], "boş karede pencere öne alınmalı"
    assert calls["bitblt"] == 1
    assert (payload["bounds"]["width"], payload["bounds"]["height"]) == (200, 120)


def test_missing_printwindow_also_falls_back(monkeypatch, tmp_path):
    calls = _patch_window(monkeypatch, lambda: None)
    ok, _detail, payload = wu.capture_window("Votex", tmp_path / "c.png", clip_to_window=True)
    assert ok
    assert payload["detail"] == "window_crop_bitblt"
    assert calls["raise"], "PrintWindow yoksa pencere öne alınmalı"


def test_votex_vision_asks_for_a_window_crop(monkeypatch, tmp_path):
    image = tmp_path / "votex.png"
    image.write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 64)
    seen: dict = {}

    def fake_capture(title, **kwargs):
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
