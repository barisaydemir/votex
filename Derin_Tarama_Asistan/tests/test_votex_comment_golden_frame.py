"""Altın-kare regresyonu: sabit VOTEX karesi + sahte model yanıtı, AĞ YOK.

Tek koşumda hattın tüm sözleşmesini ölçer: onay cümlesi, profil adı temizliği,
kimlik maskeleme, sesli/detay ayrımı ve köprü+manifest sayı denetimi.
Model yanıtı sabittir; gerçek Gemini çağrısı yapılmaz.
"""

from __future__ import annotations

import json
from pathlib import Path

import actions.votex_vision as vv

FIXTURE = Path(__file__).parent / "fixtures" / "votex-golden-frame.png"

# Sabit model yanıtı: ad anıyor, lisans/cihaz kimliği taşıyor, markdown'lu ve
# dört ayrı sayıyı YANLIŞ söylüyor (9 tespit, 4,1 m, %90, 12,5 nT).
MODEL_TEXT = (
    "Artemis / Legacy3DMAG ekranında 9 adet metal anomalisi var. "
    "**Derinlik:** 4,1 m. **Güven:** %90. Sapma 12,5 nT. "
    "Cihaz ID FC64D9DC5E8DD756 · lisans anahtarı ABCDEFGHIJKLMNOPQRSTUVWXYZ234567."
)

LIVE_STATE = {
    "schema": "votex_live_state",
    "revision": 42,
    "analysis": {"ran": True, "detections": 8},
    "voids": {"count": 2},
    "scene": {"pointCount": 2000, "cells": 1620},
}

DEVICE_CONTEXT = {
    "caseType": "live3d",
    "detections": [
        {"index": 1, "depthM": 3.6, "confidencePct": 74, "magnetic": 10.5, "anomaly": 10.5}
    ],
}


class _FakeResponse:
    def __init__(self, text: str):
        self.text = text


class _FakeClient:
    prompts: list[str] = []

    def __init__(self, api_key):  # noqa: ARG002 — gerçek imza
        self.models = self

    def generate_content(self, model, contents, config=None):  # noqa: ARG002
        _FakeClient.prompts.append(str(contents[0]))
        return _FakeResponse(MODEL_TEXT)


def _run(monkeypatch, tmp_path) -> tuple[str, Path]:
    shot = tmp_path / "golden-shot.png"
    shot.write_bytes(FIXTURE.read_bytes())
    audit = tmp_path / "audit.jsonl"
    _FakeClient.prompts = []

    monkeypatch.setattr(
        vv,
        "capture_window",
        lambda *a, **k: (
            True,
            "window_crop_printwindow",
            {"image_path": str(shot), "window_title": "Votex 0.4.568"},
        ),
    )
    monkeypatch.setattr(vv, "_fetch_live_state_quietly", lambda: LIVE_STATE)
    monkeypatch.setattr(vv, "get_app_config_value", lambda *a, **k: "fake-key")
    monkeypatch.setattr(vv.genai, "Client", _FakeClient)
    monkeypatch.setattr(vv, "AUDIT_PATH", audit)
    out = vv.analyze_votex_screen("VOTEX ekranını yorumla", device_context=DEVICE_CONTEXT)
    return out, audit


def test_golden_frame_end_to_end(monkeypatch, tmp_path):
    assert FIXTURE.is_file(), "altın kare fikstürü eksik"
    assert vv._image_looks_blank(FIXTURE) is False  # gerçek kare, boş değil

    out, audit = _run(monkeypatch, tmp_path)
    payload = vv.votex_comment_payload(out)

    # 1) Başlık + onay cümlesi (bir kez) ve intro'nun seste kalması
    assert payload["title"] == "Votex 0.4.568"
    assert payload["spoken"].startswith(vv.VOTEX_COMMENT_INTRO)
    assert payload["detail"].count(vv.VOTEX_COMMENT_INTRO) == 1

    # 2) Profil adı temizliği: yorumda Artemis/Legacy geçmez
    for text in (payload["spoken"], payload["detail"]):
        assert "artemis" not in text.lower()
        assert "legacy" not in text.lower()
    assert "VOTEX" in payload["detail"]

    # 3) Kimlik maskeleme: cihaz ID / lisans anahtarı çıktıda YOK
    for secret in ("FC64D9DC5E8DD756", "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"):
        assert secret not in payload["detail"]
        assert secret not in payload["spoken"]
    assert vv.IDENTITY_MASK in payload["detail"]

    # 4) Sesli/detay ayrımı: sesli kısım markdown'sız, 2-3 cümle, detay tam
    spoken = payload["spoken"]
    assert not any(mark in spoken for mark in ("*", "#", "`", "|", "_"))
    assert len([s for s in vv._SENTENCE_SPLIT.split(spoken) if s.strip()]) <= vv.SPOKEN_MAX_SENTENCES
    assert len(spoken) <= vv.SPOKEN_MAX_CHARS + 1
    assert "**" in payload["detail"] or "Veri" in payload["detail"]
    assert len(payload["detail"]) > len(spoken)

    # 5) Köprü + manifest sayı denetimi: dört uyuşmazlık, ikisinin değeriyle
    line = [l for l in payload["detail"].splitlines() if l.startswith(vv.VERIFICATION_MARK)]
    assert len(line) == 1
    assert "4 uyuşmazlık" in line[0]
    assert "9 metal/tespit" in line[0] and "8" in line[0]
    assert "4,1 derinlik (m)" in line[0] and "3,6" in line[0]
    assert "90 güven (%)" in line[0] and "74" in line[0]
    assert "12,5 nT" in line[0] and "10,5" in line[0]
    # Uyuşmazlık sesli kısımda da duyulur; denetim satırı seste YOK.
    assert "Canlı veri kontrolü" in spoken
    assert vv.VERIFICATION_MARK not in spoken

    # 6) Prompt gerçek verilerle kuruldu (köprü sayımları + manifest değerleri)
    prompt = _FakeClient.prompts[0]
    assert vv.LIVE_STATE_HEADER in prompt
    assert '"detections":8' in prompt
    assert '"magnetic":10.5' in prompt or '"magnetic": 10.5' in prompt

    # 7) Denetim kaydı aynı koşumu raporlar
    row = json.loads(audit.read_text(encoding="utf-8").splitlines()[-1])
    assert row["status"] == "comment"
    assert row["revision"] == 42
    assert row["verification"]["status"] == "mismatch"
    assert len(row["verification"]["mismatches"]) == 4
    assert row["capture"] == "window_crop_printwindow"
    assert row["spokenChars"] == len(spoken)
