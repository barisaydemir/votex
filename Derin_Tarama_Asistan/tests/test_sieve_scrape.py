"""Sieve scrape API birim testleri.

Testler yalnizca HTTP sinirini (`sieve_scrape._transport`) ve proje sir/ayar
katmanini taklit eder; request govdesi, durum cozumleme, tekrar politikasi,
devam turu kontrolu ve hata eslemesi gibi mantik gercek koddur.

pytest ile ya da dogrudan `python tests/test_sieve_scrape.py` ile calisir.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from contextlib import ExitStack, contextmanager
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import requests  # noqa: E402

from actions import sieve_scrape  # noqa: E402
from actions.sieve_scrape import (  # noqa: E402
    SieveError,
    SieveRefusal,
    build_scrape_payload,
    classify_status,
    map_http_error,
    schema_conformance_note,
)

TEST_KEY = "dc_sk_unit_test_key_123456"


class FakeResponse:
    def __init__(self, status_code=200, payload=None, headers=None, chunks=None):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}
        self._chunks = list(chunks or [])

    def json(self):
        if self._payload is None:
            raise ValueError("no json body")
        return self._payload

    def iter_content(self, chunk_size=65536):
        for chunk in self._chunks:
            yield chunk


class FakeTransport:
    """Kayitli yanitlari sirayla donduren HTTP siniri taklidi."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def __call__(self, method, url, **kwargs):
        self.calls.append({"method": method, "url": url, **kwargs})
        if not self.responses:
            raise AssertionError(f"beklenmeyen fazladan istek: {method} {url}")
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


@contextmanager
def _env(transport=None, *, api_key=TEST_KEY, saved=None):
    """Transport + sir deposu + kalici kosu klasorunu izole eder."""
    with ExitStack() as stack:
        if transport is not None:
            stack.enter_context(patch.object(sieve_scrape, "_transport", transport))
        stack.enter_context(
            patch.object(
                sieve_scrape,
                "get_app_config_value",
                lambda key, default=None: (api_key if key == "sieve_api_key" else default),
            )
        )
        sink = saved if saved is not None else {}
        stack.enter_context(
            patch.object(
                sieve_scrape,
                "save_app_config",
                lambda updates: sink.update(updates) or dict(sink),
            )
        )
        # Ortam degiskeni sizmasin: yalnizca test edilen deger gecerli olsun.
        stack.enter_context(patch.dict(os.environ, {"SIEVE_API_KEY": ""}))
        tmp = stack.enter_context(tempfile.TemporaryDirectory())
        stack.enter_context(patch.object(sieve_scrape, "USER_DATA_DIR", Path(tmp)))
        yield


# ── Istek govdesi kurulumu ─────────────────────────────────────────────


def test_build_payload_defaults_to_regular_and_omits_empty():
    body = build_scrape_payload("Alıntıları topla", target_urls=["https://quotes.toscrape.com"])
    assert body["instruction"] == "Alıntıları topla"
    assert body["compliance_mode"] == "regular"
    assert body["target_urls"] == ["https://quotes.toscrape.com"]
    assert "output_schema" not in body
    assert "fields" not in body
    assert "table_shape" not in body


def test_build_payload_keeps_optional_fields_and_shape():
    schema = {"type": "array", "items": {"type": "object"}}
    body = build_scrape_payload(
        "x",
        fields=["quote", "author"],
        schema={"advisory": True},
        output_schema=schema,
        table_shape="Wide",
        compliance_mode="conservative",
    )
    assert body["fields"] == ["quote", "author"]
    assert body["schema"] == {"advisory": True}
    assert body["output_schema"] == schema
    assert body["table_shape"] == "wide"
    assert body["compliance_mode"] == "conservative"


def test_build_payload_rejects_oversized_output_schema():
    big = {"type": "object", "pad": "x" * (33 * 1024)}
    try:
        build_scrape_payload("x", output_schema=big)
    except SieveError as exc:
        assert exc.kind == "bad_request"
        assert "32KB" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("buyuk output_schema reddedilmedi")


def test_build_payload_validates_inputs():
    for kwargs, needle in [
        ({"table_shape": "diagonal"}, "table_shape"),
        ({"compliance_mode": "wild"}, "compliance_mode"),
    ]:
        try:
            build_scrape_payload("x", **kwargs)
        except SieveError as exc:
            assert exc.kind == "bad_request"
            assert needle in str(exc)
        else:  # pragma: no cover
            raise AssertionError(f"{kwargs} reddedilmedi")
    try:
        build_scrape_payload("   ")
    except SieveError as exc:
        assert exc.kind == "bad_request"
    else:  # pragma: no cover
        raise AssertionError("bos talimat reddedilmedi")


# ── Yetkilendirme basliklari ───────────────────────────────────────────


def test_authenticated_request_sends_bearer_header():
    transport = FakeTransport([FakeResponse(200, {"plan": "pro"})])
    with _env(transport):
        sieve_scrape.get_credits()
    headers = transport.calls[0]["headers"]
    assert headers["Authorization"] == f"Bearer {TEST_KEY}"
    assert transport.calls[0]["url"].endswith("/api/me/credits")


def test_device_login_has_no_auth_header():
    transport = FakeTransport(
        [FakeResponse(200, {"device_code": "dc", "user_code": "WDJB-MJHT"})]
    )
    with _env(transport, api_key=""):
        info = sieve_scrape.start_device_login()
    assert info["user_code"] == "WDJB-MJHT"
    assert "Authorization" not in transport.calls[0]["headers"]


# ── Durum cozumleme / izleme ───────────────────────────────────────────


def test_classify_status_values():
    assert classify_status("running") == "running"
    assert classify_status("queued") == "running"
    assert classify_status("done") == "done"
    assert classify_status("refused") == "refused"
    assert classify_status("weird") == "unknown"
    assert classify_status("") == "unknown"


def test_poll_running_then_done():
    transport = FakeTransport(
        [
            FakeResponse(200, {"status": "running"}),
            FakeResponse(200, {"status": "running"}),
            FakeResponse(200, {"status": "done", "files": [{"name": "a.csv", "url": "/f/a.csv"}]}),
        ]
    )
    with _env(transport):
        result = sieve_scrape.poll_scrape("sess-1", sleep=lambda _s: None, initial=0, cap=0)
    assert result["status"] == "done"
    assert result["files"][0]["name"] == "a.csv"
    assert len(transport.calls) == 3


def test_poll_refused_reports_quota():
    transport = FakeTransport(
        [FakeResponse(200, {"status": "refused", "refusal": {"code": "quota"}})]
    )
    with _env(transport):
        try:
            sieve_scrape.poll_scrape("sess-2", sleep=lambda _s: None, initial=0, cap=0)
        except SieveRefusal as refusal:
            assert refusal.code == "quota"
            assert "kredi" in str(refusal).lower()
        else:  # pragma: no cover
            raise AssertionError("refused yakalanmadi")


def test_poll_unknown_status_raises():
    transport = FakeTransport([FakeResponse(200, {"status": "teleported"})])
    with _env(transport):
        try:
            sieve_scrape.poll_scrape("sess-3", sleep=lambda _s: None, initial=0, cap=0)
        except SieveError as exc:
            assert exc.kind == "unknown_status"
        else:  # pragma: no cover
            raise AssertionError("bilinmeyen durum yakalanmadi")


def test_poll_retries_get_on_5xx_then_succeeds():
    transport = FakeTransport(
        [
            FakeResponse(503),
            FakeResponse(200, {"status": "done"}),
        ]
    )
    with _env(transport):
        result = sieve_scrape.poll_scrape("sess-4", sleep=lambda _s: None, initial=0, cap=0)
    assert result["status"] == "done"
    assert len(transport.calls) == 2


def test_schema_conformance_fail_is_not_clean():
    note = schema_conformance_note("fail")
    assert "temiz veri olarak sunulamaz" in note
    assert "geçti" not in note
    assert "geçti" in schema_conformance_note("pass")


# ── Hata eslemesi ──────────────────────────────────────────────────────


def test_error_mapping_statuses():
    expected = {
        400: "bad_request",
        401: "unauthorized",
        402: "out_of_credits",
        404: "not_found",
        429: "rate_limited",
        500: "server_error",
        418: "http_error",
    }
    for status, kind in expected.items():
        err = map_http_error(status, {"error": "detay"})
        assert err.kind == kind, (status, err.kind)
        assert err.status == status


# ── Kosu baslatma: tekrar politikasi + kalici kayit ────────────────────


def test_start_scrape_never_retries_on_timeout():
    transport = FakeTransport([requests.Timeout("zaman asimi")])
    with _env(transport):
        try:
            sieve_scrape.start_scrape("x", sleep=lambda _s: None)
        except SieveError as exc:
            assert exc.kind == "timeout"
        else:  # pragma: no cover
            raise AssertionError("timeout yakalanmadi")
    assert len(transport.calls) == 1  # tek deneme


def test_start_scrape_never_retries_on_network_error():
    transport = FakeTransport([requests.ConnectionError("kopuk")])
    with _env(transport):
        try:
            sieve_scrape.start_scrape("x", sleep=lambda _s: None)
        except SieveError as exc:
            assert exc.kind == "network"
        else:  # pragma: no cover
            raise AssertionError("ag hatasi yakalanmadi")
    assert len(transport.calls) == 1


def test_start_scrape_retries_429_and_5xx():
    transport = FakeTransport(
        [
            FakeResponse(429, headers={"Retry-After": "0"}),
            FakeResponse(502),
            FakeResponse(202, {"status": "queued", "session_id": "sess-9"}),
        ]
    )
    with _env(transport):
        queued = sieve_scrape.start_scrape("x", sleep=lambda _s: None)
    assert queued["session_id"] == "sess-9"
    assert queued["poll"] == "/api/scrapes/sess-9"
    assert len(transport.calls) == 3


def test_start_scrape_gives_up_after_retry_budget():
    transport = FakeTransport([FakeResponse(503) for _ in range(10)])
    with _env(transport):
        try:
            sieve_scrape.start_scrape("x", sleep=lambda _s: None, max_retries=2)
        except SieveError as exc:
            assert exc.kind == "server_error"
        else:  # pragma: no cover
            raise AssertionError("butce sonunda hata yok")
    assert len(transport.calls) == 3  # ilk + 2 tekrar


def test_start_scrape_persists_session_before_returning():
    persisted = {}

    def on_queued(_payload):
        record = sieve_scrape.load_session_record("sess-77")
        persisted["seen"] = record

    transport = FakeTransport(
        [FakeResponse(202, {"status": "queued", "session_id": "sess-77"})]
    )
    with _env(transport):
        sieve_scrape.start_scrape("x", sleep=lambda _s: None, on_queued=on_queued)
        assert persisted["seen"] is not None
        assert persisted["seen"]["session_id"] == "sess-77"
        assert sieve_scrape.load_session_record("sess-77")["status"] == "queued"
        assert [s["session_id"] for s in sieve_scrape.pending_sessions()] == ["sess-77"]
    assert len(transport.calls) == 1


def test_start_scrape_unconfigured_makes_no_http_call():
    transport = FakeTransport([])
    with _env(transport, api_key=""):
        try:
            sieve_scrape.start_scrape("x")
        except SieveError as exc:
            assert exc.kind == "not_configured"
        else:  # pragma: no cover
            raise AssertionError("yapilandirilmamis kosu reddedilmedi")
    assert transport.calls == []
    assert sieve_scrape.has_api_key() is False


def test_env_var_can_supply_sieve_api_key():
    with _env(api_key=""):
        with patch.dict(os.environ, {"SIEVE_API_KEY": "dc_sk_from_env"}):
            assert sieve_scrape.get_api_key() == "dc_sk_from_env"
            assert sieve_scrape.has_api_key() is True


def test_start_sieve_scrape_inert_when_unconfigured():
    with _env(api_key=""):
        text = sieve_scrape.start_sieve_scrape("x")
    assert "anahtari tanimli degil" in text.lower()


# ── Devam turu (follow-up) ─────────────────────────────────────────────


def test_followup_waits_until_turns_advance():
    transport = FakeTransport(
        [
            FakeResponse(202, {"turns": 1}),  # mesaj kaydi
            FakeResponse(200, {"status": "running", "turns": 1}),
            FakeResponse(200, {"status": "done", "turns": 1}),  # henuz ilerlemedi
            FakeResponse(200, {"status": "done", "turns": 2}),  # gercek yanit
        ]
    )
    with _env(transport):
        answer = sieve_scrape.send_followup(
            "sess-turn", "devam", sleep=lambda _s: None, initial=0, cap=0, turns_before=1
        )
    assert answer["turns"] == 2
    assert len(transport.calls) == 4


def test_followup_resends_on_409():
    transport = FakeTransport(
        [
            FakeResponse(409),
            FakeResponse(202, {"turns": 0}),
            FakeResponse(200, {"status": "done", "turns": 1}),
        ]
    )
    with _env(transport):
        answer = sieve_scrape.send_followup(
            "sess-409", "soru", sleep=lambda _s: None, initial=0, cap=0, turns_before=0
        )
    assert answer["turns"] == 1
    assert [c["method"] for c in transport.calls] == ["POST", "POST", "GET"]


def test_followup_baseline_from_session_record():
    # POST tur sayisi dondurmezse taban degeri kalici kayittan okunmali.
    transport = FakeTransport(
        [
            FakeResponse(202, {}),
            FakeResponse(200, {"status": "running", "turns": 2}),
            FakeResponse(200, {"status": "done", "turns": 3}),
        ]
    )
    with _env(transport):
        sieve_scrape.record_session("sess-rec", turns=2)
        answer = sieve_scrape.send_followup("sess-rec", "devam", sleep=lambda _s: None, initial=0, cap=0)
    assert answer["turns"] == 3


# ── Dosya indirme ──────────────────────────────────────────────────────


def test_download_file_uses_absolute_url_and_bearer():
    transport = FakeTransport([FakeResponse(200, chunks=[b"a,b\n", b"1,2\n"])])
    with _env(transport):
        with tempfile.TemporaryDirectory() as out:
            path = sieve_scrape.download_file(
                {"name": "quotes.csv", "url": "/files/abc.csv", "size": 8, "ext": "csv"},
                out,
            )
            assert path.read_bytes() == b"a,b\n1,2\n"
    call = transport.calls[0]
    assert call["url"] == f"{sieve_scrape.SIEVE_BASE_URL}/files/abc.csv"
    assert call["headers"]["Authorization"] == f"Bearer {TEST_KEY}"


# ── Cihaz girisi ───────────────────────────────────────────────────────


def _device_payload():
    return {
        "device_code": "dev-code-1",
        "user_code": "WDJB-MJHT",
        "verification_uri": "https://scrape.usesieve.com/device",
        "verification_uri_complete": "https://scrape.usesieve.com/device?code=WDJB-MJHT",
        "expires_in": 600,
        "interval": 5,
    }


def test_device_login_pending_slowdown_success_writes_secret_without_exposing():
    saved = {}
    prepared = {}

    def on_prepare(info):
        prepared.update(info)

    transport = FakeTransport(
        [
            FakeResponse(200, _device_payload()),
            FakeResponse(400, {"error": "authorization_pending"}),
            FakeResponse(400, {"error": "slow_down"}),
            FakeResponse(200, {"api_key": "dc_sk_secret_value", "key_name": "cli"}),
        ]
    )
    with _env(transport, api_key="", saved=saved):
        result = sieve_scrape.complete_device_login(on_prepare=on_prepare, sleep=lambda _s: None)

    assert saved["sieve_api_key"] == "dc_sk_secret_value"
    assert prepared["verification_uri_complete"].endswith("code=WDJB-MJHT")
    assert prepared["user_code"] == "WDJB-MJHT"
    assert "dc_sk_secret_value" not in json.dumps(result)  # tam anahtar sizmaz
    assert result["masked_key"].startswith("dc_sk_s")
    assert len(transport.calls) == 4


def test_device_login_access_denied_stops():
    transport = FakeTransport(
        [FakeResponse(400, {"error": "authorization_pending"}), FakeResponse(400, {"error": "access_denied"})]
    )
    with _env(transport, api_key=""):
        try:
            sieve_scrape.poll_device_token("dev-code-1", sleep=lambda _s: None)
        except SieveError as exc:
            assert exc.kind == "access_denied"
        else:  # pragma: no cover
            raise AssertionError("access_denied yakalanmadi")


def test_device_login_expired_token():
    transport = FakeTransport([FakeResponse(400, {"error": "expired_token"})])
    with _env(transport, api_key=""):
        try:
            sieve_scrape.poll_device_token("dev-code-1", sleep=lambda _s: None)
        except SieveError as exc:
            assert exc.kind == "expired_token"
        else:  # pragma: no cover
            raise AssertionError("expired_token yakalanmadi")


def test_device_login_slow_down_increases_interval():
    slept = []
    transport = FakeTransport(
        [
            FakeResponse(400, {"error": "slow_down"}),
            FakeResponse(200, {"api_key": "dc_sk_x", "key_name": "k"}),
        ]
    )
    with _env(transport, api_key=""):
        sieve_scrape.poll_device_token("dev-code-1", interval=5, sleep=slept.append)
    assert slept == [10.0]


# ── Yapilandirilmamis durumda geri kalan davranis ──────────────────────


def test_status_text_and_watcher_inert_without_key():
    with _env(api_key=""):
        assert "tanimli degil" in sieve_scrape.sieve_scrape_status().lower()
        assert sieve_scrape.start_watcher() is False


def test_status_reports_pending_count():
    with _env(api_key=TEST_KEY):
        sieve_scrape.record_session("sess-a", status="running")
        sieve_scrape.record_session("sess-b", status="done")
        text = sieve_scrape.sieve_scrape_status()
    assert "1" in text


def _run_all():
    tests = [
        (name, obj)
        for name, obj in sorted(globals().items())
        if name.startswith("test_") and callable(obj)
    ]
    failures = []
    for name, fn in tests:
        try:
            fn()
        except Exception as exc:  # noqa: BLE001
            failures.append((name, exc))
            print(f"FAIL {name}: {exc!r}")
        else:
            print(f"ok   {name}")
    print(f"\n{len(tests) - len(failures)}/{len(tests)} geçti")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(_run_all())
