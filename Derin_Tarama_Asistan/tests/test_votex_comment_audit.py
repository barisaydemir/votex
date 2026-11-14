"""Görsel yorum alınamazsa köprü verisinden deterministik cümle + jsonl denetim kaydı."""

from __future__ import annotations

import json

import pytest

import actions.votex_vision as vv
from actions.votex_vision import (
    VOTEX_COMMENT_INTRO,
    _audit_comment,
    fallback_comment,
    live_state_facts,
)

STATE = {
    "schema": "votex_live_state",
    "revision": 42,
    "scene": {"pointCount": 2000, "cells": 1620},
    "analysis": {"ran": True, "detections": 8},
    "voids": {"count": 2},
}


def test_fallback_comment_is_deterministic_from_bridge_numbers():
    facts = live_state_facts(STATE)
    line = fallback_comment(facts)
    assert line == (
        "VOTEX ekranı okunamadı; köprü verisi: 8 tespit, 2 boşluk, 2000 nokta, 1620 hücre "
        "(köprü rev 42)."
    )
    # Ekran okunmadıysa "yorum yaptım" DENMEZ.
    assert VOTEX_COMMENT_INTRO not in line
    assert not any(mark in line for mark in ("*", "#", "`", "|"))


def test_fallback_without_bridge_data_says_so():
    assert fallback_comment({}) == (
        "VOTEX ekranı okunamadı; köprü verisi de yok — VOTEX ve CANLI 3D paneli açık mı?"
    )
    assert fallback_comment(None) == fallback_comment({})


def test_audit_appends_one_json_line_per_comment(tmp_path, monkeypatch):
    audit = tmp_path / "votex-comments.jsonl"
    monkeypatch.setattr(vv, "AUDIT_PATH", audit)
    facts = live_state_facts(STATE)
    _audit_comment(
        query="VOTEX ekranını yorumla", title="Votex 0.4.568", status="comment",
        comment="yorum", spoken="kısa", facts=facts,
        verification={"status": "match", "checked": 1, "mismatches": []},
        capture="window_crop_printwindow",
    )
    _audit_comment(query="q", title="", status="no-window", error="pencere yok")
    rows = [json.loads(line) for line in audit.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 2
    assert rows[0]["status"] == "comment"
    assert rows[0]["revision"] == 42
    assert rows[0]["facts"]["detections"] == 8
    assert rows[0]["verification"]["status"] == "match"
    assert rows[0]["spokenChars"] == len("kısa")
    assert rows[1]["status"] == "no-window" and rows[1]["error"] == "pencere yok"


def test_audit_failure_never_breaks_the_comment(monkeypatch, tmp_path):
    monkeypatch.setattr(vv, "AUDIT_PATH", tmp_path)  # klasör → yazma hatası
    _audit_comment(query="q", title="t", status="comment", comment="yorum")
    assert tmp_path.is_dir()


def _capture_stub(monkeypatch, tmp_path):
    shot = tmp_path / "shot.png"
    shot.write_bytes(b"\x89PNG\r\n\x1a\n")
    monkeypatch.setattr(
        vv, "capture_window",
        lambda *a, **k: (True, "window_crop_printwindow", {"image_path": str(shot), "window_title": "Votex"}),
    )
    monkeypatch.setattr(vv, "_image_looks_blank", lambda path: False)
    monkeypatch.setattr(vv, "_fetch_live_state_quietly", lambda: STATE)
    audit = tmp_path / "audit.jsonl"
    monkeypatch.setattr(vv, "AUDIT_PATH", audit)
    return audit


def test_vision_failure_speaks_bridge_numbers_and_is_logged(monkeypatch, tmp_path):
    audit = _capture_stub(monkeypatch, tmp_path)

    def boom(*a, **k):
        raise RuntimeError("503 UNAVAILABLE")

    monkeypatch.setattr(vv, "_analyze_votex_with_gemini", boom)
    out = vv.analyze_votex_screen("VOTEX ekranını yorumla")
    assert "köprü verisi: 8 tespit, 2 boşluk" in out
    assert VOTEX_COMMENT_INTRO not in out
    row = json.loads(audit.read_text(encoding="utf-8").splitlines()[-1])
    assert row["status"] == "fallback"
    assert "503" in row["error"]
    assert row["facts"]["detections"] == 8


def test_successful_comment_is_logged_with_verification(monkeypatch, tmp_path):
    audit = _capture_stub(monkeypatch, tmp_path)
    monkeypatch.setattr(
        vv, "_analyze_votex_with_gemini",
        lambda *a, **k: "VOTEX ekranında yorum yaptım. 9 adet metal anomalisi var.",
    )
    out = vv.analyze_votex_screen("VOTEX ekranını yorumla")
    assert "köprü verisi 8" in out
    row = json.loads(audit.read_text(encoding="utf-8").splitlines()[-1])
    assert row["status"] == "comment"
    assert row["verification"]["status"] == "mismatch"
    assert row["verification"]["mismatches"][0]["spoken"] == 9
    assert row["capture"] == "window_crop_printwindow"
