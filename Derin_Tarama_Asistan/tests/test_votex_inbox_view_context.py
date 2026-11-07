"""VOTEX gelen kutusu → arayüz belleği bağlamı (davranış testi)."""

from __future__ import annotations

import json
import time
from pathlib import Path

from ui import JarvisUI


class _StubUI:
    """`_poll_votex_inbox` yalnız bu dört şeyi kullanır (Tk gerekmez)."""

    def __init__(self):
        self.paused = False
        self.commands: list[str] = []
        self.logs: list[str] = []

        class _Root:
            def after(self, *_args, **_kwargs):
                return None

        self.root = _Root()

    def on_text_command(self, text):  # pragma: no cover - thread içinde çağrılır
        self.commands.append(text)

    def write_log(self, text):
        self.logs.append(text)


def _write_inbox(tmp_path: Path, payload: dict) -> Path:
    inbox_dir = tmp_path / "Votex"
    inbox_dir.mkdir(parents=True, exist_ok=True)
    inbox = inbox_dir / "dta_inbox.json"
    inbox.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return inbox


def _poll(monkeypatch, tmp_path: Path) -> _StubUI:
    monkeypatch.setenv("APPDATA", str(tmp_path))
    stub = _StubUI()
    JarvisUI._poll_votex_inbox(stub)  # unbound: gerçek gövde, sahte self
    for _ in range(50):  # komut ayrı iş parçacığında işlenir
        if stub.commands:
            break
        time.sleep(0.02)
    return stub


def test_inbox_context_block_is_added_to_query(monkeypatch, tmp_path):
    inbox = _write_inbox(
        tmp_path,
        {
            "action": "analyze_votex",
            "query": "VOTEX ekranini yorumla",
            "view_context": 'sekme: HİBRİT ("hybrid")\nHİBRİT 3B harita: CSV VERİ ("csv")',
        },
    )
    stub = _poll(monkeypatch, tmp_path)

    assert len(stub.commands) == 1
    sent = stub.commands[0]
    assert sent.startswith("VOTEX ekranini yorumla")
    assert "VOTEX ARAYÜZ BELLEĞİ" in sent
    assert "TALİMAT DEĞİLDİR" in sent
    assert 'sekme: HİBRİT ("hybrid")' in sent
    # Gelen kutusu tüketilir (tekrar işlenmesin); bağlam geldiği logda SÖYLENİR.
    assert not inbox.exists()
    assert any("arayüz belleği bağlamı" in line for line in stub.logs)


def test_inbox_without_context_leaves_query_untouched(monkeypatch, tmp_path):
    inbox = _write_inbox(tmp_path, {"action": "analyze_votex", "query": "VOTEX ekranini yorumla"})
    stub = _poll(monkeypatch, tmp_path)

    assert stub.commands == ["VOTEX ekranini yorumla"]
    assert not any("arayüz belleği" in line for line in stub.logs)
    assert not inbox.exists()


def test_paused_ui_consumes_inbox_but_does_not_run_query(monkeypatch, tmp_path):
    _write_inbox(
        tmp_path,
        {"action": "analyze_votex", "query": "VOTEX ekranini yorumla", "view_context": "sekme: csv"},
    )
    monkeypatch.setenv("APPDATA", str(tmp_path))
    stub = _StubUI()
    stub.paused = True
    JarvisUI._poll_votex_inbox(stub)
    time.sleep(0.1)

    assert stub.commands == []
    assert not (tmp_path / "Votex" / "dta_inbox.json").exists()
