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


def test_empty_note_is_not_recorded(tmp_path, monkeypatch):
    isolate(tmp_path, monkeypatch)
    assert "boş" in session.record_note("   ").lower()
    assert session.records() == []
