"""Respan Gateway koprusu — Gemini cagrilari tek yerel uctan gecer.

`respan-gateway` (0.3.0) surec icinde calisir: `rg.Gateway` mevcut
`gemini_api_key` ile bir Gemini saglayicisi kurar ve OpenAI uyumlu
`/v1/chat/completions` ucunu Gemini'ye cevirir (`gemini` saglayicisi
`openai-chat` bicimini konusur). Boylece HUD/ekran okuma cagrisi tek yerden
gecer ve saglayici/istek kaydi `gw.requests()`ten okunur.

Tasarim notlari:
- Respan hesabi, `RESPAN_API_KEY`, izleme ihracati veya barindirilan kredi
  GEREKMEZ: saglayicinin anahtari gelistiricinin kendi `gemini_api_key`
  degeridir (konum: `config/api_keys.json`, repoda izlenmez).
- Anahtar yalniz bellekteki config sozlugunde yasar; dosyaya, log'a veya
  kullaniciya yazilmaz (`env:NAME` referansi da kullanilmaz, cunku anahtar
  ortam degiskeninde degil config dosyasindadir).
- Paket kurulu degilse, anahtar bos ise ya da saglayici yanit vermezse
  `generate_image_text()` `None` doner; cagiran taraf dogrudan
  `google-genai` yoluna duser — uygulamanin geri kalani etkilenmez (R02
  kurali: yeni zorunlu bagimlilik yok).
- `RESPAN_GEMINI_OPENAI_CHAT_URL` (ya da `provider_openai_chat_url`) yalniz
  olcum/ayna icindir: Gemini saglayicisini yerel bir sahte uca yonlendirir;
  dagitimda bos kalir ve saglayici kendi varsayilan adresini kullanir.
"""

from __future__ import annotations

import base64
import contextlib
import os
import time
from pathlib import Path
from typing import Any, Iterator

GATEWAY_CHAT_PATH = "/v1/chat/completions"
GATEWAY_PROVIDER = "gemini"
GATEWAY_VENDOR = "gemini"
GATEWAY_TIMEOUT_S = 45.0
PROVIDER_URL_ENV = "RESPAN_GEMINI_OPENAI_CHAT_URL"
GATEWAY_LOG = Path(__file__).resolve().parent.parent / "logs" / "gateway.log"


def _log_gateway(msg: str) -> None:
    line = f"{time.strftime('%Y-%m-%dT%H:%M:%S')} {msg}"
    print(f"[gateway] {msg}", flush=True)
    try:
        GATEWAY_LOG.parent.mkdir(parents=True, exist_ok=True)
        with GATEWAY_LOG.open("a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def provider_openai_chat_url() -> str | None:
    """Gemini saglayicisinin yerine gececek adres (olcum/ayna; yoksa None)."""
    value = str(os.environ.get(PROVIDER_URL_ENV, "") or "").strip()
    return value or None


def gateway_config(api_key: str, *, provider_url: str | None = None) -> dict[str, Any]:
    """Surec ici gateway yapilandirmasi; anahtar yalniz burada yasar.

    Gemini'nin bicimleri ayri adreslerde oldugu icin saglayiciya `base_url`
    degil bicim basina adres verilir (gateway aksi halde `ConfigError` verir).
    """
    provider: dict[str, Any] = {"vendor": GATEWAY_VENDOR, "key": str(api_key or "").strip()}
    url = str(provider_url or "").strip()
    if url:
        provider["formats"] = {"openai-chat": url}
    return {"providers": {GATEWAY_PROVIDER: provider}}


@contextlib.contextmanager
def gateway_session(
    api_key: str, *, provider_url: str | None = None
) -> Iterator[Any]:
    """`rg.Gateway` oturumu; paket yoksa ya da anahtar bossa `None` verir."""
    key = str(api_key or "").strip()
    if not key:
        yield None
        return
    try:
        import respan_gateway as rg
    except Exception as exc:
        _log_gateway(f"respan-gateway kurulu degil, dogrudan yol kullanilir: {exc}")
        yield None
        return
    try:
        gateway = rg.Gateway(config=gateway_config(key, provider_url=provider_url))
    except Exception as exc:
        _log_gateway(f"gateway kurulamadi, dogrudan yol kullanilir: {exc}")
        yield None
        return
    try:
        yield gateway
    finally:
        try:
            gateway.close()
        except Exception:
            pass


def _image_data_url(image_bytes: bytes, mime_type: str) -> str:
    encoded = base64.b64encode(image_bytes or b"").decode("ascii")
    return f"data:{mime_type or 'image/png'};base64,{encoded}"


def _first_message_text(response: Any) -> str:
    """OpenAI uyumlu yanittan ilk mesaj metni (yoksa bos metin)."""
    try:
        payload = response.json()
    except Exception:
        return ""
    choices = payload.get("choices") if isinstance(payload, dict) else None
    if not isinstance(choices, list) or not choices:
        return ""
    message = choices[0].get("message") if isinstance(choices[0], dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if isinstance(content, list):
        # Bazi saglayicilar icerigi parca listesi olarak dondurur.
        chunks = [str(part.get("text") or "") for part in content if isinstance(part, dict)]
        content = "".join(chunks)
    return str(content or "").strip()


def generate_image_text(
    *,
    api_key: str,
    model: str,
    prompt: str,
    image_bytes: bytes,
    mime_type: str = "image/png",
    temperature: float = 0.0,
    timeout_s: float = GATEWAY_TIMEOUT_S,
    provider_url: str | None = None,
) -> str | None:
    """Goruntu + istemden metin uretir; gateway cevap vermezse `None`.

    `None` "gateway bu istegi yurutemedi" demektir (paket yok, anahtar yok,
    HTTP hatasi ya da bos yanit); cagiran taraf ag cagrisini dogrudan SDK ile
    yapar. Istek kaydi gateway'de tutulur: ayni oturumda `gw.requests()`.
    """
    url = provider_url or provider_openai_chat_url()
    with gateway_session(api_key, provider_url=url) as gateway:
        if gateway is None:
            return None
        payload = {
            "model": str(model or "").strip(),
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": str(prompt or "")},
                        {"type": "image_url", "image_url": {"url": _image_data_url(image_bytes, mime_type)}},
                    ],
                }
            ],
            "temperature": float(temperature),
        }
        try:
            response = gateway.request(
                "POST",
                GATEWAY_CHAT_PATH,
                json=payload,
                timeout=timeout_s,
            )
        except Exception as exc:
            _log_gateway(f"istek atilamadi model={model}: {exc}")
            return None
        if response.status_code != 200:
            _log_gateway(f"model={model} durum={response.status_code} govde={response.text[:200]}")
            return None
        text = _first_message_text(response)
        if not text:
            _log_gateway(f"model={model} bos yanit")
            return None
        _log_gateway(f"ok model={model} chars={len(text)}")
        return text
