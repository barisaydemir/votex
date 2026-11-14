"""Respan Gateway koprusu testleri.

Testler yerel bir SAHTE saglayici kullanir (Gemini'nin OpenAI uyumlu ucu):
ag cagrisi Google'a gitmez, gercek anahtar yoktur. Boylece olculen sey
"gateway istegi tasiyor mu"dur — canli saglayici yaniti DEGILDIR.

pytest ile ya da dogrudan `python tests/test_respan_gateway.py` ile calisir.
"""

from __future__ import annotations

import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from actions import respan_gateway  # noqa: E402
from actions.compass_reader import _read_hud_with_gemini  # noqa: E402


def _gateway_backend_available() -> bool:
    """`respan-gateway` paketi bu ortamda kurulu mu?

    Paket yoksa köprü `None` döner (tasarım gereği: zorunlu bağımlılık değil),
    yani gateway isteğini ölçen iddialar ne doğrulanabilir ne de yanlışlanabilir.
    Bu durumda test ATLANIR (yanlış kırmızı üretmek yerine) ve paketin içinde
    modülün bulunduğu ayrı bir paketleme testiyle kilitlenir:
    `modules/dft_packager/test_prepare_installer.py` → PackagedRespanGatewayTests.
    """
    try:
        import respan.gateway  # noqa: F401
    except Exception:
        return False
    return True


GATEWAY_BACKEND_AVAILABLE = _gateway_backend_available()
needs_gateway_backend = pytest.mark.skipif(
    not GATEWAY_BACKEND_AVAILABLE,
    reason=(
        "respan-gateway kurulu değil (pip install respan-gateway==0.3.0) — gateway "
        "isteği ölçülemez; paketli DTA'da modülün varlığı "
        "modules/dft_packager/test_prepare_installer.py ile doğrulanır"
    ),
)

COMPASS_READER_PATH = ROOT / "actions" / "compass_reader.py"
SAMPLE_SCREEN = ROOT / "tests" / "sample_elic_screen.png"

# Saglayicinin dondurecegi HUD JSON'u (olculen degerler buradan okunur).
HUD_JSON = (
    '{"heading_cardinal":"NE","heading_deg":45,"depth_m":1.5,'
    '"anomaly_gauge":19,"active_sensor":"magnetic",'
    '"depth_label_text":"Depth 1 m 50 cm"}'
)

PROVIDER_PATH = "/v1beta/openai"


class FakeProvider:
    """Gemini'nin OpenAI uyumlu ucunu taklit eden yerel saglayici."""

    def __init__(self, content: str = "", status: int = 200) -> None:
        self.content = content
        self.status = status
        self.requests: list[dict] = []
        self.url = ""
        self._server: socketserver.ThreadingTCPServer | None = None

    def start(self) -> "FakeProvider":
        owner = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):  # sessiz (test ciktisi kirlenmesin)
                pass

            def _send(self, code: int, payload: dict) -> None:
                body = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                owner.requests.append({"method": "GET", "path": self.path, "body": None})
                self._send(
                    200,
                    {"data": [{"id": "gemini-2.5-flash", "object": "model", "owned_by": "gemini"}]},
                )

            def do_POST(self):
                length = int(self.headers.get("Content-Length") or 0)
                payload = json.loads(self.rfile.read(length) or b"{}")
                owner.requests.append({"method": "POST", "path": self.path, "body": payload})
                if owner.status != 200:
                    self._send(owner.status, {"error": {"message": "sahte saglayici reddetti", "type": "fixture"}})
                    return
                self._send(
                    200,
                    {
                        "id": "chatcmpl-sahte",
                        "object": "chat.completion",
                        "created": 0,
                        "model": payload.get("model"),
                        "choices": [
                            {
                                "index": 0,
                                "message": {"role": "assistant", "content": owner.content},
                                "finish_reason": "stop",
                            }
                        ],
                        "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
                    },
                )

        self._server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        port = self._server.server_address[1]
        threading.Thread(target=self._server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{port}{PROVIDER_PATH}"
        return self

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None

    def chat_posts(self) -> list[dict]:
        return [req for req in self.requests if req["method"] == "POST"]


@pytest.fixture
def provider():
    started: list[FakeProvider] = []

    def make(content: str = "", status: int = 200) -> FakeProvider:
        fake = FakeProvider(content, status).start()
        started.append(fake)
        return fake

    yield make
    for fake in started:
        fake.stop()


def _hud_key(monkeypatch, key: str = "test-anahtar") -> None:
    """`config/api_keys.json` yerine gecen anahtar (gercek dosya okunmaz)."""

    def fake_config(name, default=None):
        if name == "gemini_api_key":
            return key
        return default

    monkeypatch.setattr("app_config.get_app_config_value", fake_config)


def test_config_keeps_the_key_in_memory_without_env_reference():
    config = respan_gateway.gateway_config("gizli-anahtar")
    assert config == {"providers": {"gemini": {"vendor": "gemini", "key": "gizli-anahtar"}}}


def test_config_can_point_gemini_at_a_measured_endpoint():
    url = "http://127.0.0.1:9/v1beta/openai"
    provider = respan_gateway.gateway_config("k", provider_url=url)["providers"]["gemini"]
    # Gemini'nin bicimleri ayri adreslerde: base_url degil bicim adresi verilir.
    assert provider["formats"] == {"openai-chat": url}
    assert "base_url" not in provider


def test_no_key_means_no_gateway_and_no_request(provider):
    fake = provider('{"depth_m": 1.5}')
    result = respan_gateway.generate_image_text(
        api_key="   ",
        model="gemini-2.5-flash",
        prompt="HUD oku",
        image_bytes=b"png",
        provider_url=fake.url,
    )
    assert result is None
    assert fake.chat_posts() == []


@needs_gateway_backend
def test_gateway_carries_the_image_request_to_the_provider(provider):
    fake = provider('{"depth_m": 1.5}')
    text = respan_gateway.generate_image_text(
        api_key="test-anahtar",
        model="gemini-2.5-flash",
        prompt="HUD oku",
        image_bytes=b"\x89PNG-sahte",
        provider_url=fake.url,
    )
    assert text == '{"depth_m": 1.5}'
    posts = fake.chat_posts()
    assert len(posts) == 1
    assert posts[0]["path"].endswith("/chat/completions")
    body = posts[0]["body"]
    assert body["model"] == "gemini-2.5-flash"
    parts = body["messages"][0]["content"]
    assert parts[0] == {"type": "text", "text": "HUD oku"}
    assert parts[1]["image_url"]["url"].startswith("data:image/png;base64,")


@needs_gateway_backend
def test_gateway_keeps_a_request_log_for_the_operator(provider):
    fake = provider('{"depth_m": 1.5}')
    with respan_gateway.gateway_session("test-anahtar", provider_url=fake.url) as gw:
        assert gw is not None
        response = gw.request(
            "POST",
            respan_gateway.GATEWAY_CHAT_PATH,
            json={
                "model": "gemini-2.5-flash",
                "messages": [{"role": "user", "content": "HUD oku"}],
            },
            timeout=15,
        )
        assert response.status_code == 200
        log = gw.requests(limit=5)
    assert log and log[0]["model"] == "gemini-2.5-flash"
    assert log[0]["provider"] == "gemini"
    assert log[0]["status"] == 200


def test_provider_error_returns_none_instead_of_raising(provider):
    fake = provider("olmaz", status=500)
    assert (
        respan_gateway.generate_image_text(
            api_key="test-anahtar",
            model="gemini-2.5-flash",
            prompt="HUD oku",
            image_bytes=b"png",
            provider_url=fake.url,
        )
        is None
    )


@needs_gateway_backend
def test_hud_read_goes_through_the_gateway(provider, monkeypatch):
    fake = provider(HUD_JSON)
    monkeypatch.setenv(respan_gateway.PROVIDER_URL_ENV, fake.url)
    _hud_key(monkeypatch)

    hud = _read_hud_with_gemini(SAMPLE_SCREEN)

    assert hud["heading_cardinal"] == "NE"
    assert hud["heading_deg"] == 45
    assert hud["depth_m"] == 1.5
    posts = fake.chat_posts()
    assert len(posts) == 1
    prompt = posts[0]["body"]["messages"][0]["content"][0]["text"]
    assert prompt.startswith("Bu Proton ELIC ekran goruntusunden")


@needs_gateway_backend
def test_hud_read_falls_back_to_the_sdk_when_the_gateway_answers_nothing(provider, monkeypatch):
    fake = provider("", status=500)
    monkeypatch.setenv(respan_gateway.PROVIDER_URL_ENV, fake.url)
    _hud_key(monkeypatch)

    def no_network(*_args, **_kwargs):
        raise RuntimeError("dogrudan yol bu testte kapali")

    # Gateway yolu bos donunce dogrudan google-genai yoluna duser; o yol da
    # kapali oldugunda HUD bos sozluk kalir (uygulama cokmez).
    monkeypatch.setattr("google.genai.Client", no_network)

    assert _read_hud_with_gemini(SAMPLE_SCREEN) == {}
    assert len(fake.chat_posts()) == 1


def test_hud_read_checks_the_gateway_before_the_direct_sdk_call():
    """Kaynak sozlesmesi: gateway yolu SDK istemcisinden ONCE denenir."""
    source = COMPASS_READER_PATH.read_text(encoding="utf-8")
    body = source.split("def _read_hud_with_gemini(", 1)[1].split("\ndef ", 1)[0]
    gateway_at = body.index("respan_gateway.generate_image_text(")
    sdk_at = body.index("genai.Client(")
    assert gateway_at < sdk_at
    assert "from actions import respan_gateway" in source


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
