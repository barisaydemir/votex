"""Yakalanan VOTEX penceresi köprüdeki örneğe PID ile kilitlenir.

İki VOTEX açıkken başlık eşleşmesi yanlış örneği seçebilir; o zaman yanlış
sahnenin sayıları "doğrulanmış" gibi sunulmamalı.
"""

from __future__ import annotations

import json

import actions.votex_chat as vc
import actions.votex_vision as vv
from actions.windows_utils import find_window_hwnd_by_pid


def _setup(
    monkeypatch, tmp_path, *, bridge_pid, captured_pid, calls, model_calls,
    live_state={"schema": "votex_live_state", "analysis": {"detections": 8}},
):
    shot = tmp_path / "shot.png"
    shot.write_bytes(b"\x89PNG\r\n\x1a\n")
    audit = tmp_path / "audit.jsonl"

    def fake_capture(*args, **kwargs):
        calls.update(kwargs)
        return (
            True,
            "window_crop_printwindow",
            {
                "image_path": str(shot),
                "window_title": "Votex 0.4.568",
                "hwnd": 4242,
                "window_pid": captured_pid,
            },
        )

    def fake_gemini(*a, **k):
        model_calls.append(1)
        return "VOTEX ekranında yorum yaptım. 8 adet metal anomalisi var."

    monkeypatch.setattr(vv, "capture_window", fake_capture)
    monkeypatch.setattr(vv, "_analyze_votex_with_gemini", fake_gemini)
    monkeypatch.setattr(vv, "_image_looks_blank", lambda p: False)
    monkeypatch.setattr(vv, "_bridge_pid", lambda: bridge_pid)
    monkeypatch.setattr(vv, "_fetch_live_state_quietly", lambda: live_state)
    monkeypatch.setattr(vv, "AUDIT_PATH", audit)
    return audit


def test_wrong_instance_is_rejected_without_a_comment(monkeypatch, tmp_path):
    calls: dict = {}
    model_calls: list = []
    audit = _setup(
        monkeypatch, tmp_path, bridge_pid=4242, captured_pid=99,
        calls=calls, model_calls=model_calls,
    )
    out = vv.analyze_votex_screen("VOTEX ekranını yorumla")

    assert "eşleşmiyor" in out
    assert "99" in out and "4242" in out
    assert vv.VOTEX_COMMENT_INTRO not in out  # "yorum yaptım" DENMEZ
    assert vv.VERIFICATION_MARK not in out  # doğrulanmış gibi sunulmaz
    assert model_calls == []  # pahalı/yanıltıcı yorum hiç üretilmedi
    # Yakalama zaten PID ile istendi.
    assert calls.get("expect_pid") == 4242

    row = json.loads(audit.read_text(encoding="utf-8").splitlines()[-1])
    assert row["status"] == "window-mismatch"
    assert "99" in row["error"] and "4242" in row["error"]


def test_matching_instance_produces_a_verified_comment(monkeypatch, tmp_path):
    calls: dict = {}
    model_calls: list = []
    audit = _setup(
        monkeypatch, tmp_path, bridge_pid=4242, captured_pid=4242,
        calls=calls, model_calls=model_calls,
    )
    out = vv.analyze_votex_screen("VOTEX ekranını yorumla")

    assert out.startswith("[VOTEX:")
    assert vv.VOTEX_COMMENT_INTRO in out
    assert vv.VERIFICATION_MARK in out  # sayılar denetlendi
    assert calls.get("expect_pid") == 4242
    row = json.loads(audit.read_text(encoding="utf-8").splitlines()[-1])
    assert row["status"] == "comment"


def test_without_bridge_pid_capture_falls_back_to_title(monkeypatch, tmp_path):
    calls: dict = {}
    model_calls: list = []
    audit = _setup(
        monkeypatch, tmp_path, bridge_pid=0, captured_pid=0,
        calls=calls, model_calls=model_calls, live_state=None,
    )
    out = vv.analyze_votex_screen("VOTEX ekranını yorumla")

    assert vv.VOTEX_COMMENT_INTRO in out  # köprü kapalı: PID kapısı yok
    assert calls.get("expect_pid") is None
    row = json.loads(audit.read_text(encoding="utf-8").splitlines()[-1])
    assert row["status"] == "comment"
    # Köprü verisi yok → sayılar "tutuyor" diye sunulmaz.
    assert "doğrulanamadı" in out


def test_bridge_pid_is_read_from_health(monkeypatch):
    monkeypatch.setattr(vc, "_http_json", lambda method, path, payload=None: {"ok": True, "pid": 777})
    assert vc.fetch_health()["pid"] == 777
    assert vv._bridge_pid.__name__ == "_bridge_pid"  # gerçek fonksiyon yerinde

    monkeypatch.setattr(vc, "_http_json", lambda *a, **k: {"ok": True})
    assert "pid" not in (vc.fetch_health() or {})

    def boom(*a, **k):
        raise RuntimeError("baglanti yok")

    monkeypatch.setattr(vc, "_http_json", boom)
    assert vc.fetch_health() is None


def test_zero_pid_never_matches_a_window():
    # PID bilinmiyorken pencere araması YAPILMAZ (yanlış eşleşme riski yok).
    assert find_window_hwnd_by_pid(0) == 0
