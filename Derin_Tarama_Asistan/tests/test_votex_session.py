"""VOTEX oturum kaydı + çekim raporu testleri."""

from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import actions.votex_session as session  # noqa: E402


def snapshot(generated_at: str | None = None):
    # Oturum dosyası generatedAt'in GÜNÜNE yazılır, okuma ise bugünün dosyasından
    # yapılır; sabit tarih gece yarısından sonra testi düşürüyordu.
    return {
        "schema": "votex_live3d",
        "schemaVersion": 1,
        "caseType": "live3d",
        "deviceProfile": "artemis_legacy3dmag",
        "generatedAt": generated_at or datetime.now().isoformat(timespec="seconds"),
        "frame": {"widthM": 12.0, "lengthM": 9.0, "source": "measured", "measured": True},
        "surface": {"cells": 240, "gridRes": 32, "ntRange": 5.2, "sensitivityPct": 62},
        "pose": {
            "xM": 5.0, "yM": 4.0, "headingDeg": 0.0, "note": "",
            "frame": "scan-m", "headingOk": True,
        },
        "position": {"note": "Konum ölçüldü"},
        "analysis": {"rows": 1, "detections": 1, "keptCount": 0},
        "detections": [
            {
                "index": 1,
                "label": "BOŞLUK",
                "tier": "güçlü",
                "text": "1 · BOŞLUK · 2,4 m",
                "xM": 5.0,
                "yM": 8.2,
                "widthM": 1.4,
                "lengthM": 2.2,
                "depthM": 2.4,
                "depthKnown": True,
                "stale": False,
            }
        ],
    }


def isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(session, "SESSION_DIR", tmp_path / "sessions")
    monkeypatch.setattr(session, "REPORT_DIR", tmp_path / "reports")


def test_snapshot_is_recorded_once(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    assert session.record_snapshot(snapshot(), "artemis_legacy3dmag")
    # Aynı özet (yeniden bağlanma) ikinci kez yazılmaz.
    assert session.record_snapshot(snapshot(), "artemis_legacy3dmag") is None
    assert session.last_snapshot()["schema"] == "votex_live3d"
    assert "1 VOTEX özeti" in session.status_text()


def test_report_uses_relative_sentences_and_limits(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    session.record_snapshot(snapshot(), "artemis_legacy3dmag")
    session.record_note("Kuzey duvarında nem var.")
    path, summary = session.write_report(operator="Barış", note="Oturum kapandı")
    assert path is not None and Path(path).exists()
    text = Path(path).read_text(encoding="utf-8")
    assert "VOTEX Çekim Raporu" in text
    assert "| 1 | BOŞLUK | sağında |" in text
    assert "Kuzey duvarında nem var." in text
    assert "Oturum kapandı" in text
    assert "hücre = TARAMA SIRASI" in text
    assert "yapılmamıştır" in text
    assert "1 özet" in summary


def test_report_carries_numeric_anomaly(tmp_path, monkeypatch):
    """Rapor sayısal kanıt taşır: |B| − taban = sapma (nT)."""
    isolate(tmp_path, monkeypatch)
    data = snapshot()
    data["field"] = {"unit": "nT", "median": 41.3, "sigma": 4.1, "peakAnomaly": 16.9}
    data["detections"][0]["magnetic"] = 58.2
    data["detections"][0]["zScore"] = 4.2
    session.record_snapshot(data, "artemis_legacy3dmag")
    path, _ = session.write_report(operator="Barış")
    text = Path(path).read_text(encoding="utf-8")
    assert "Sapma (nT)" in text
    assert "| +16,9 |" in text


def test_report_without_records_is_refused(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    path, summary = session.write_report()
    assert path is None
    assert "kayıt yok" in summary


def live_state(revision: int = 3, points: int = 120, ran: bool = True):
    return {
        "schema": "votex_live_state",
        "schemaVersion": 1,
        "revision": revision,
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "scene": {
            "mode": "3D",
            "pointCount": points,
            "cells": 40,
            "gridRes": 12,
            "frame": {"widthM": 12.0, "lengthM": 9.0, "measured": True},
        },
        "analysis": {"ran": ran, "rows": 7, "detections": 3, "keptCount": 1},
        "voids": {"count": 2, "summary": "2 boşluk adayı"},
        "pose": {"xM": 1.2, "yM": 3.4, "note": ""},
    }


def test_live_state_is_recorded_and_rendered(tmp_path, monkeypatch):
    """CANLI 3D panel durumu (votex_live_state) da oturuma yazılır."""
    isolate(tmp_path, monkeypatch)
    assert session.record_snapshot(live_state(), "artemis_legacy3dmag")
    assert session.record_snapshot(live_state(), "artemis_legacy3dmag") is None
    path, summary = session.write_report(operator="Barış")
    assert path is not None
    text = Path(path).read_text(encoding="utf-8")
    assert "CANLI 3D" in text
    assert "120 nokta · 40 hücre" in text
    assert "7 satır · 3 tespit · 1 korunan" in text
    assert "2 boşluk adayı" in text
    assert "ölçüldü (1,2 m, 3,4 m)" in text
    assert "12 × 9 m (ölçülen çerçeve)" in text
    assert "1 özet" in summary


def test_empty_panel_state_is_not_recorded(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    empty = live_state(points=0, ran=False)
    empty["scene"]["cells"] = 0
    empty["analysis"] = {"ran": False, "rows": 0, "detections": 0, "keptCount": 0}
    assert session.record_snapshot(empty) is None
    assert session.records() == []


def test_report_button_records_current_live_state(tmp_path, monkeypatch):
    """RAPOR: kayıt yoksa köprüdeki güncel durum bir kez yazılır."""
    isolate(tmp_path, monkeypatch)
    import actions.votex_chat as votex_chat

    monkeypatch.setattr(votex_chat, "fetch_live_state", lambda: live_state())
    path, summary = session.write_report(capture_live=True)
    assert path is not None, summary
    assert "CANLI 3D" in Path(path).read_text(encoding="utf-8")
    # İkinci tıklama aynı turu ikinci kez yazmaz.
    path2, summary2 = session.write_report(capture_live=True)
    assert path2 is not None
    assert "1 özet" in summary2


def test_report_button_with_empty_bridge_still_refuses(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    import actions.votex_chat as votex_chat

    monkeypatch.setattr(votex_chat, "fetch_live_state", lambda: None)
    path, summary = session.write_report(capture_live=True)
    assert path is None
    assert "kayıt yok" in summary


def test_background_recorder_records_changing_turns_once_each(tmp_path, monkeypatch):
    """Arka plan kaydı: her tur bir kez, aynı ölçüm tekrar yazılmaz."""
    isolate(tmp_path, monkeypatch)
    import actions.votex_chat as votex_chat

    state = live_state(revision=10)
    monkeypatch.setattr(votex_chat, "fetch_live_state", lambda: state)

    assert session.capture_live_state() is not None
    # Aynı ölçüm, yeni panel turu (revision) → tekrar yazılmaz.
    state["revision"] = 11
    assert session.capture_live_state() is None
    # Yeni ölçüm (nokta sayısı değişti) → yazılır.
    state["revision"] = 12
    state["scene"]["pointCount"] = 140
    assert session.capture_live_state() is not None
    assert len([r for r in session.records() if r.get("kind") == "snapshot"]) == 2


def test_recorder_thread_ticks_and_stops(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    calls: list[int] = []

    def fake_capture():
        calls.append(1)
        return None

    recorder = session.LiveSessionRecorder(interval_s=1.0, capture=fake_capture)
    recorder.start()
    try:
        for _ in range(50):
            if len(calls) >= 2:
                break
            import time

            time.sleep(0.05)
    finally:
        recorder.stop()
    assert len(calls) >= 2
    assert recorder._thread is None


def test_recorder_tick_swallows_bridge_errors(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)

    def boom():
        raise RuntimeError("kopru yok")

    assert session.LiveSessionRecorder(capture=boom).tick() is None
    assert session.records() == []


def test_empty_note_is_not_recorded(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    assert "boş" in session.record_note("   ").lower()
    assert session.records() == []
