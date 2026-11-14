"""Testler makinede açık VOTEX köprüsüne bağlı kalmamalı.

Köprü çalışırken `/health` gerçek PID döndürür; sahte yakalamaların payload'ında
PID olmadığı için testler ortama göre kırılıyordu. Varsayılan "köprü yok";
PID senaryolarını test eden dosyalar kendi monkeypatch'iyle bunu ezer.
"""

from __future__ import annotations

import pytest

import actions.votex_vision as vv


@pytest.fixture(autouse=True)
def _no_live_bridge(monkeypatch):
    monkeypatch.setattr(vv, "_bridge_pid", lambda: 0)
