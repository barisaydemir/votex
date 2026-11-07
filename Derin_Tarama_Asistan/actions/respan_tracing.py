"""Respan izleme (tracing) koprusu — saglayici yonlendirmesi degismez.

`RESPAN_API_KEY` ortam degiskeni doluysa Respan SDK'si Google GenAI
enstrumantasyonuyla BIR KEZ kurulur; bundan sonra `genai.Client` cagrilari
ayni anahtar/saglayici uzerinden gider, yalniz span'leri Respan'e kopyalanir.
Anahtar yoksa ya da `respan-ai` kurulu degilse hicbir sey yapilmaz ve ekran
analizi yollari aynen calismaya devam eder.

Tasarim notlari:
- SDK istemciyi sardigi icin kurulum `genai.Client(...)` olusturulmadan ONCE
  cagrilmalidir; `setup_respan_tracing()` idempotenttir (tek kurulum).
- Uygulama uzun omurludur ama her ekran analizi kisa omurlu bir akistir:
  span'lerin surec beklemeden gitmesi icin analiz sonunda `flush` edilir.
- Anahtar yalnizca ortamdan okunur; log'a, dosyaya veya kullaniciya yazilmaz.
"""

from __future__ import annotations

import os
import threading

RESPAN_API_KEY_ENV = "RESPAN_API_KEY"
APP_NAME = "derin-tarama-asistan"

_lock = threading.Lock()
_STATE: dict[str, object] = {"initialised": False, "enabled": False, "client": None}


def get_api_key() -> str:
    """`RESPAN_API_KEY` ortam degiskeni (yoksa bos metin)."""
    return str(os.environ.get(RESPAN_API_KEY_ENV, "") or "").strip()


def has_api_key() -> bool:
    return bool(get_api_key())


def is_tracing_enabled() -> bool:
    return bool(_STATE.get("enabled"))


def setup_respan_tracing() -> bool:
    """Respan izlemeyi kurar; izleme etkinse `True` doner.

    Anahtar yok, paket kurulu degil ya da kurulum basarisiz ise `False`
    doner ve uygulamanin geri kalani etkilenmez.
    """
    with _lock:
        if _STATE.get("initialised"):
            return bool(_STATE.get("enabled"))
        _STATE["initialised"] = True
        if not get_api_key():
            return False
        try:
            from respan import Respan
            from respan_instrumentation_google_genai import GoogleGenAIInstrumentor
        except Exception:
            return False
        try:
            client = Respan(
                app_name=APP_NAME,
                instrumentations=[GoogleGenAIInstrumentor()],
            )
        except Exception:
            return False
        _STATE["client"] = client
        _STATE["enabled"] = True
        print("[respan] izleme etkin (Google GenAI)", flush=True)
        return True


def flush_respan_tracing() -> None:
    """Bekleyen span'leri gonderir (kisa omurlu akis sonu)."""
    client = _STATE.get("client")
    if client is None:
        return
    try:
        client.flush()
    except Exception:
        pass
