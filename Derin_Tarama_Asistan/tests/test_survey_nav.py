"""Survey navigasyon birim testleri."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import actions.survey_nav as survey_nav
from actions.survey_nav import SIZE_TOLERANCE_M, compute_fourth_corner, navigation_instruction, size_warning


def test_compute_fourth_corner_rectangle():
    session = {
        "corners": [
            {"index": 1, "x_m": 0.0, "y_m": 0.0},
            {"index": 2, "x_m": 10.0, "y_m": 0.0},
            {"index": 3, "x_m": 10.0, "y_m": 15.0},
        ]
    }
    c4 = compute_fourth_corner(session)
    assert c4 is not None
    assert abs(c4.x_m - 0.0) < 0.01
    assert abs(c4.y_m - 15.0) < 0.01


def test_size_warning_when_declared_differs():
    corners = [
        {"index": 1, "x_m": 0.0, "y_m": 0.0},
        {"index": 2, "x_m": 10.0, "y_m": 0.0},
        {"index": 3, "x_m": 10.0, "y_m": 15.0},
    ]
    assert size_warning({"width_m": 10.0, "length_m": 15.0, "corners": corners}) is None
    msg = size_warning({"width_m": 3.0, "length_m": 3.0, "corners": corners})
    assert msg is not None and "en" in msg and "boy" in msg
    assert size_warning({"width_m": 3.0, "length_m": 3.0, "corners": corners[:2]}) is None
    assert SIZE_TOLERANCE_M > 0


def _active_survey(session_file, corners):
    session_file.write_text(
        json.dumps({"active": True, "width_m": 3.0, "length_m": 3.0, "corners": corners}),
        encoding="utf-8",
    )


def test_mark_measured_fourth_requires_corners_1_to_3(tmp_path, monkeypatch):
    session_file = tmp_path / "survey_session.json"
    monkeypatch.setattr(survey_nav, "SESSION_PATH", session_file)
    _active_survey(session_file, [{"index": 1, "x_m": 0.0, "y_m": 0.0}])
    msg = survey_nav.mark_measured_fourth()
    assert "1, 2 ve 3" in msg
    assert "measured_fourth" not in json.loads(session_file.read_text(encoding="utf-8"))


def test_mark_measured_fourth_rejects_unreadable_pose(tmp_path, monkeypatch):
    session_file = tmp_path / "survey_session.json"
    monkeypatch.setattr(survey_nav, "SESSION_PATH", session_file)
    corners = [{"index": i, "x_m": 0.0, "y_m": 0.0} for i in (1, 2, 3)]
    _active_survey(session_file, corners)
    monkeypatch.setattr(survey_nav, "_capture_votex_pose", lambda: (False, "zaman asimi", {}))
    msg = survey_nav.mark_measured_fourth()
    assert "olculmedi" in msg
    assert "measured_fourth" not in json.loads(session_file.read_text(encoding="utf-8"))


def test_mark_measured_fourth_writes_own_field(tmp_path, monkeypatch):
    session_file = tmp_path / "survey_session.json"
    monkeypatch.setattr(survey_nav, "SESSION_PATH", session_file)
    corners = [{"index": i, "x_m": 0.0, "y_m": 0.0} for i in (1, 2, 3)]
    _active_survey(session_file, corners)
    monkeypatch.setattr(
        survey_nav, "_capture_votex_pose", lambda: (True, "", {"x_m": 12.42, "y_m": 1.96})
    )
    survey_nav.mark_measured_fourth()
    data = json.loads(session_file.read_text(encoding="utf-8"))
    assert data["measured_fourth"]["x_m"] == 12.42
    assert data["measured_fourth"]["y_m"] == 1.96
    assert len(data["corners"]) == 3


def test_survey_events_are_timestamped_in_recording_log(tmp_path, monkeypatch):
    from actions import votex_session

    log_dir = tmp_path / "votex_sessions"
    monkeypatch.setattr(votex_session, "SESSION_DIR", log_dir)
    session_file = tmp_path / "survey_session.json"
    monkeypatch.setattr(survey_nav, "SESSION_PATH", session_file)
    monkeypatch.setattr(
        survey_nav, "_capture_votex_pose", lambda: (True, "", {"x_m": 1.0, "y_m": 2.0})
    )
    survey_nav.start_survey(3.0, 3.0)
    survey_nav.mark_survey_corner(1, "artemis_legacy3dmag")
    logs = list(log_dir.glob("votex-*.jsonl"))
    assert len(logs) == 1
    events = [json.loads(line) for line in logs[0].read_text(encoding="utf-8").splitlines()]
    assert [e["event"] for e in events] == ["start", "corner"]
    assert all(e["kind"] == "survey" and e["at"] for e in events)
    assert events[1]["corner"] == 1 and events[1]["measured"] is True


def test_navigation_instruction_has_distance():
    msg = navigation_instruction(180.0, 0.0, 15.0, 10.0, 0.0)
    assert "metre" in msg.lower()


def test_survey_session_example_exists():
    example = ROOT / "memory" / "survey_session.example.json"
    assert example.exists()
    data = json.loads(example.read_text(encoding="utf-8"))
    assert "width_m" in data
    assert "corners" in data


if __name__ == "__main__":
    test_compute_fourth_corner_rectangle()
    test_size_warning_when_declared_differs()
    test_navigation_instruction_has_distance()
    test_survey_session_example_exists()
    print("OK: survey_nav tests passed")
