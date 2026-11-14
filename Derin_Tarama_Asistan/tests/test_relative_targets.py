"""Yönlü hedef tarifi testleri — "sağında / solunda / altında" dili."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions.relative_targets import (  # noqa: E402
    LIVE_POSE_FRAME,
    Pose,
    Target,
    describe,
    describe_snapshot,
    metals_inside_voids,
    pose_from_snapshot,
)


def pose(x=0.0, y=0.0, heading=0.0, *, frame=LIVE_POSE_FRAME, heading_ok=True, note=""):
    """Kanıtlı poz (çerçeve + ölçülen baş); kapalı hâller testte açıkça kurulur."""
    return Pose(x, y, heading, note, frame, heading_ok)


def target(index=1, label="BOŞLUK", x=0.0, y=0.0, depth=2.4, known=True, w=1.4, l=2.2, stale=False):
    return Target(
        index=index,
        label=label,
        x_m=x,
        y_m=y,
        depth_m=depth,
        depth_known=known,
        width_m=w,
        length_m=l,
        stale=stale,
    )


def test_front_right_left_back_by_heading():
    here = pose()
    assert "önünde" in describe(here, [target(x=4.0, y=0.0)])[0].lower()
    assert "sağında" in describe(here, [target(x=0.0, y=4.0)])[0].lower()
    assert "solunda" in describe(here, [target(x=0.0, y=-4.0)])[0].lower()
    assert "arkanda" in describe(here, [target(x=-4.0, y=0.0)])[0].lower()


def test_direction_follows_measured_heading():
    # Baş 90° dönükse +y yönü artık "önünde"dir.
    turned = pose(heading=90.0)
    assert "önünde" in describe(turned, [target(x=0.0, y=4.0)])[0].lower()
    assert "sağında" in describe(turned, [target(x=-4.0, y=0.0)])[0].lower()


def test_directly_below_uses_altinda_and_depth():
    text, _ = describe(pose(), [target(x=0.4, y=0.3, depth=2.4)])
    assert "ayağının altında" in text
    assert "2,4 m" in text


def test_distance_is_written_in_metres():
    text, _ = describe(pose(), [target(x=0.0, y=5.2)])
    assert "5,2 m ileride" in text


def test_metal_inside_void_is_named_inside():
    void = target(index=1, label="BOŞLUK", x=3.0, y=3.0, w=4.0, l=4.0)
    metal = target(index=2, label="METAL", x=3.6, y=3.4, w=0.4, l=0.4, depth=1.2)
    text, rows = describe(pose(), [void, metal])
    assert "içinde metal anomalisi var" in text
    # İçeride anılan metal ayrıca kendi satırında tekrarlanmaz.
    assert "metal var" not in text
    assert len(rows) == 1
    assert rows[0]["inside"] == ["METAL"]
    assert metals_inside_voids([void, metal]) == {1: [metal]}


def test_metal_outside_void_is_not_inside():
    void = target(index=1, label="BOŞLUK", x=3.0, y=3.0, w=2.0, l=2.0)
    metal = target(index=2, label="METAL", x=8.0, y=8.0)
    assert metals_inside_voids([void, metal]) == {}


def test_unmeasured_position_never_invents_direction():
    here = Pose(None, None, None, "konum kapısı reddetti", LIVE_POSE_FRAME, False)
    text, rows = describe(here, [target(x=4.0, y=0.0)])
    assert "Konum ölçülmedi" in text
    assert "1. BOŞLUK" in text
    assert "konum kapısı reddetti" in text
    for word in ("sağında", "solunda", "arkanda", "önünde", "altında"):
        assert word not in text
    assert rows[0]["side"] == ""


def test_unknown_depth_is_not_written_as_metre():
    text, _ = describe(pose(), [target(x=0.0, y=3.0, depth=None, known=False)])
    assert "derinliği ölçülmedi" in text
    assert "0.0 m derinlikte" not in text


def test_stale_row_is_announced():
    text, _ = describe(pose(), [target(x=0.0, y=3.0, stale=True)])
    assert "önceki turdan" in text


def test_pose_and_targets_read_from_snapshot():
    snapshot = {
        "schema": "votex_live3d",
        "pose": {
            "xM": 10.0, "yM": 10.0, "headingDeg": 0.0, "note": "",
            "frame": LIVE_POSE_FRAME, "headingOk": True,
        },
        "detections": [
            {
                "index": 1,
                "label": "BOŞLUK",
                "tier": "güçlü",
                "xM": 10.0,
                "yM": 15.2,
                "depthM": 2.4,
                "depthKnown": True,
                "widthM": 1.4,
                "lengthM": 2.2,
                "stale": False,
            }
        ],
    }
    here = pose_from_snapshot(snapshot)
    assert here.ok and here.heading_deg == 0.0
    assert here.frame == LIVE_POSE_FRAME and here.direction_ok
    text, rows = describe_snapshot(snapshot)
    assert "sağında" in text.lower() and "5,2 m" in text
    assert rows[0]["depth_m"] == 2.4


def _snapshot(pose_fields, x=10.0, y=15.2):
    return {
        "schema": "votex_live3d",
        "pose": pose_fields,
        "detections": [{"index": 1, "label": "BOŞLUK", "xM": x, "yM": y, "depthM": 2.4, "depthKnown": True}],
    }


def test_numeric_anomaly_is_spoken_when_measured():
    """Sayısal kanıt cümleye girer: |B|, tabana göre sapma, z (renk değil)."""
    snapshot = {
        "schema": "votex_live3d",
        "field": {"median": 41.3, "sigma": 4.1, "peakAnomaly": 16.9},
        "pose": {
            "xM": 10.0, "yM": 10.0, "headingDeg": 0.0, "note": "",
            "frame": LIVE_POSE_FRAME, "headingOk": True,
        },
        "detections": [
            {
                "index": 1,
                "label": "METAL",
                "xM": 10.0,
                "yM": 11.5,
                "depthM": 1.2,
                "depthKnown": True,
                "widthM": 0.6,
                "lengthM": 0.6,
                "magnetic": 58.2,
                "zScore": 4.2,
            }
        ],
    }
    text, rows = describe_snapshot(snapshot)
    assert "|B| 58,2 nT" in text
    assert "sapma +16,9 nT" in text
    assert "z 4,2" in text
    assert round(rows[0]["anomaly"], 1) == 16.9
    # Ölçüm yoksa sayı uydurulmaz.
    bare_text, _ = describe_snapshot(
        _snapshot({"xM": 10.0, "yM": 10.0, "headingDeg": 0.0, "headingOk": True})
    )
    assert "|B|" not in bare_text


def test_missing_frame_marker_stops_all_position_claims():
    text, rows = describe_snapshot(
        _snapshot({"xM": 10.0, "yM": 10.0, "headingDeg": 0.0, "headingOk": True})
    )
    assert "Koordinat çerçevesi bildirilmedi" in text
    assert "ileride" not in text and "altında" not in text
    assert rows[0]["side"] == ""


def test_foreign_frame_marker_is_rejected():
    text, _ = describe_snapshot(
        _snapshot({"xM": 10.0, "yM": 10.0, "headingDeg": 0.0, "headingOk": True, "frame": "other"})
    )
    assert "Koordinat çerçevesi bildirilmedi" in text


def test_unmeasured_heading_blocks_side_but_keeps_distance():
    text, rows = describe_snapshot(
        _snapshot({"xM": 10.0, "yM": 10.0, "headingDeg": None, "headingOk": False, "frame": LIVE_POSE_FRAME})
    )
    assert "Baş ölçülmedi" in text
    for word in ("sağında", "solunda", "arkanda", "önünde", "altında"):
        assert word not in text
    assert "5,2 m uzakta" in text
    assert rows[0]["side"] == ""


def test_heading_without_evidence_flag_is_not_used():
    # `headingDeg` dolu ama kanıt kapısı `headingOk` false → yön YOK.
    text, _ = describe_snapshot(
        _snapshot({"xM": 10.0, "yM": 10.0, "headingDeg": 90.0, "headingOk": False, "frame": LIVE_POSE_FRAME})
    )
    assert "sağında" not in text and "önünde" not in text
