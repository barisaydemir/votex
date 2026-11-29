from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

MAIN_PY = Path(__file__).resolve().parents[1] / "main.py"
VENV_PY = MAIN_PY.parent / ".venv_jarvis" / "Scripts" / "python.exe"

# Run only the guard block of main.py (everything before the heavy imports),
# with pyaudio hidden so importlib.util.find_spec("pyaudio") returns None.
PROBE = r"""
import sys
src = open(sys.argv[1], encoding="utf-8").read()
header = src.split("\nimport asyncio\n", 1)[0]
sys.modules["pyaudio"] = None
exec(compile(header, sys.argv[1], "exec"), {"__file__": sys.argv[1], "__name__": "guard_probe"})
print("GUARD_PASSED")
"""


def _run(interpreter: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
    return subprocess.run(
        [interpreter, "-c", PROBE, str(MAIN_PY)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
        timeout=60,
    )


def _is_venv_interpreter(path: str) -> bool:
    return Path(path).resolve().parent == VENV_PY.resolve().parent


@pytest.mark.skipif(sys.platform != "win32", reason="venv guard is win32-only")
@pytest.mark.skipif(not VENV_PY.is_file(), reason="project venv .venv_jarvis not present")
def test_guard_exits_1_with_venv_command_outside_venv_when_pyaudio_missing():
    if _is_venv_interpreter(sys.executable):
        pytest.skip("test runner is already the project venv; need an outside interpreter")

    result = _run(sys.executable)

    assert result.returncode == 1
    assert str(VENV_PY) in result.stderr
    assert "main.py" in result.stderr
    assert "GUARD_PASSED" not in result.stdout


@pytest.mark.skipif(sys.platform != "win32", reason="venv guard is win32-only")
@pytest.mark.skipif(not VENV_PY.is_file(), reason="project venv .venv_jarvis not present")
def test_guard_does_nothing_under_venv_even_when_pyaudio_missing():
    result = _run(str(VENV_PY))

    assert result.returncode == 0, result.stderr
    assert "GUARD_PASSED" in result.stdout
    assert "proje venv" not in result.stderr
