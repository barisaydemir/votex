"""
DTA → VOTEX sohbet halkası köprüsü.

VOTEX 3D altındaki DTA paneli ile konuşma akışı:
- DTA konuşma turu bitince (turn_complete) kullanıcı sözü + asistan yanıtı
  POST /dta/chat ile VOTEX halkasına itilir (push).
- VOTEX panelinden yazılan mesajlar GET /dta/chat/pending ile çekilir (poll);
  işlenen mesaj sonraki POST'ta ackCursor ile onaylanır.
- Arka plan poller'ı 2 saniyede bir pending kontrol eder; gelen mesaj
  Jarvis metin komutuna dönüştürülür (on_text_command).

Bu localhost (127.0.0.1:18765) köprüsüdür; internet/Gemini bağlantısı ile
karıştırılmaz.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.request
from typing import Any, Callable

from actions.sensor_validation import normalize_device_profile

VOTEX_BRIDGE = "http://127.0.0.1:18765"
CHAT_TIMEOUT_S = 4
POLL_INTERVAL_S = 2.0

_poll_lock = threading.Lock()
_poll_thread: threading.Thread | None = None
_poll_stop = threading.Event()
_ack_cursor = 0

# Panel sırası boşken gereksiz log şişmesini önler
_last_empty_poll_log = 0.0


def _http_json(method: str, path: str, payload: dict | None = None) -> dict[str, Any]:
    url = f"{VOTEX_BRIDGE}{path}"
    data = None
    headers = {"Accept": "application/json", "Connection": "close"}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=CHAT_TIMEOUT_S) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    if not raw.strip():
        return {"ok": True}
    out = json.loads(raw)
    if isinstance(out, dict):
        out.setdefault("ok", True)
    return out


def push_chat_turns(
    turns: list[dict[str, Any]], *, retries: int = 2
) -> dict[str, Any]:
    """
    Konuşma turunu VOTEX halkasına iter.

    turns: [{role: "user"|"assistant"|"system", text, ts?, meta?}]
    Dönüş: {"ok": bool, "accepted": int, "pending": [...]} — pending,
    VOTEX panelinden gelen henüz ack'lenmemiş mesajlardır.
    """
    global _ack_cursor
    clean: list[dict[str, Any]] = []
    for turn in turns or []:
        if not isinstance(turn, dict):
            continue
        text = str(turn.get("text") or "").strip()
        if not text:
            continue
        item: dict[str, Any] = {
            "role": str(turn.get("role") or "assistant"),
            "text": text[:2000],
        }
        if turn.get("ts"):
            item["ts"] = int(turn.get("ts") or 0)
        if turn.get("meta"):
            item["meta"] = str(turn.get("meta"))[:200]
        clean.append(item)
    if not clean:
        return {"ok": True, "accepted": 0, "pending": []}

    payload: dict[str, Any] = {"turns": clean}
    if _ack_cursor > 0:
        payload["ackCursor"] = _ack_cursor

    last_err: dict[str, Any] = {"ok": False, "message": "VOTEX köprüsü yanıt vermiyor."}
    for attempt in range(max(1, retries)):
        try:
            out = _http_json("POST", "/dta/chat", payload)
            if out.get("ok"):
                return out
            last_err = out
        except Exception as e:
            last_err = {"ok": False, "message": str(e)}
        time.sleep(0.4 * (attempt + 1))
    return last_err


def fetch_live_state() -> dict[str, Any] | None:
    """VOTEX CANLI 3D panelinin son durum özetini okur (`GET /live/state`).

    Dönen sözlük `votex_live_state` şemasındadır; panel hiç yayın yapmadıysa
    `None` döner. Tahmin/ikinci durum üretilmez.
    """
    try:
        out = _http_json("GET", "/live/state")
    except Exception:
        return None
    state = out.get("state") if isinstance(out, dict) else None
    if not isinstance(state, dict):
        return None
    if state.get("schema") != "votex_live_state":
        return None
    return state


def fetch_health() -> dict[str, Any] | None:
    """Köprünün kimlik bilgisi (`GET /health`) — VOTEX örneğinin PID'i burada.

    Köprü kapalıysa `None`; PID yoksa çağıran taraf "bilinmiyor" der, uydurmaz.
    """
    try:
        out = _http_json("GET", "/health")
    except Exception:
        return None
    return out if isinstance(out, dict) and out.get("ok") else None


def fetch_pending_panel_messages() -> list[dict[str, Any]]:
    """VOTEX panelinden gelen, henüz ack'lenmemiş mesajları çeker."""
    global _ack_cursor
    try:
        out = _http_json("GET", "/dta/chat/pending")
        items = out.get("pending") or []
        return [it for it in items if isinstance(it, dict)]
    except Exception:
        return []


def _send_ack() -> dict[str, Any]:
    """Mevcut _ack_cursor'ı tek başına VOTEX'e bildirir (push gerektirmez)."""
    global _ack_cursor
    if _ack_cursor <= 0:
        return {"ok": True, "accepted": 0}
    payload: dict[str, Any] = {"turns": [], "ackCursor": _ack_cursor}
    try:
        return _http_json("POST", "/dta/chat", payload)
    except Exception as e:
        return {"ok": False, "message": str(e)}


def _dispatch_panel_message(msg: dict[str, Any], on_message: Callable[..., Any]) -> bool:
    text = str(msg.get("text") or "").strip()
    profile = str(msg.get("deviceProfile") or "").strip() or None
    meta = str(msg.get("meta") or "").strip()
    device_context = msg.get("deviceContext")

    # Sistem kontrol mesajları sohbet metni olarak modele gönderilmez.
    if meta == "report" and text == "__report__":
        # Rapor DOĞRUDAN çalışır: model araç seçmez, ELIC/ekran görüntüsü
        # aramaz. Eski DTA kopyalarındaki `export_elic_case` sapması kapanır.
        try:
            return bool(on_report(text))
        except Exception:
            return False
    if meta == "device-profile":
        normalized_profile = normalize_device_profile(profile)
        if normalized_profile is None:
            return False
        if device_context is not None:
            valid_control_context = (
                isinstance(device_context, dict)
                and len(device_context) == 1
                and isinstance(device_context.get("clearCaseContext"), bool)
                and (
                    not device_context["clearCaseContext"]
                    or normalized_profile == "artemis_legacy3dmag"
                )
            )
            if not valid_control_context:
                return False
        try:
            return bool(on_message("", normalized_profile, device_context))
        except TypeError:
            if device_context is not None:
                return False
            try:
                return bool(on_message("", normalized_profile))
            except Exception:
                return False
        except Exception:
            return False
    if text == "__window_hide__":
        try:
            return bool(on_window_hide(text))
        except Exception:
            return False
    if text == "__window_restore__":
        try:
            return bool(on_window_restore(text))
        except Exception:
            return False
    if not text:
        return False

    if profile:
        normalized_profile = normalize_device_profile(profile)
        if normalized_profile is None:
            return False
        try:
            return bool(on_message(text, normalized_profile, device_context))
        except TypeError:
            # Existing integrations may still accept the original two-argument form;
            # a non-empty case context cannot be safely consumed by that handler.
            if device_context is not None:
                return False
            try:
                return bool(on_message(text, normalized_profile))
            except Exception:
                return False
        except Exception:
            return False
    try:
        return bool(on_message(text))
    except Exception:
        return False


def _handled_prefix_cursor(messages: list[dict[str, Any]], ack_cursor: int, on_message: Callable[..., Any]) -> int:
    """Dispatch in queue order and advance only through a contiguous handled prefix."""
    cursor = ack_cursor
    for msg in sorted(messages, key=lambda item: int(item.get("id") or 0)):
        msg_id = int(msg.get("id") or 0)
        if msg_id <= cursor:
            continue
        # The shared turn/outbox ID space can contain gaps from DTA transcripts;
        # ordering is defined by listed pending events, not numeric adjacency.
        if not _dispatch_panel_message(msg, on_message):
            break
        cursor = msg_id
    return cursor


def _poll_loop(on_message: Callable[..., None]) -> None:
    global _ack_cursor
    while not _poll_stop.is_set():
        try:
            messages = fetch_pending_panel_messages()
            next_cursor = _handled_prefix_cursor(messages, _ack_cursor, on_message)
            if next_cursor > _ack_cursor:
                _ack_cursor = next_cursor
            # Ack is idempotent; retry it even when dispatch cursor did not move,
            # otherwise a transient HTTP failure leaves already-handled rows stuck.
            if _ack_cursor > 0:
                ack_result = _send_ack()
                if isinstance(ack_result, dict) and ack_result.get("ok") is False:
                    # Keep local cursor monotonic; remote outbox retains messages until
                    # a later idempotent ack retry succeeds.
                    pass
        except Exception:
            pass
        _poll_stop.wait(POLL_INTERVAL_S)


# Pencere istek geri çağrıları (main.py bağlar; imza: (text) -> None)
_on_window_hide: Callable[[str], None] | None = None
_on_window_restore: Callable[[str], None] | None = None
# Rapor eylemi geri çağrısı (main.py bağlar; imza: (text) -> bool)
_on_report: Callable[[str], bool] | None = None


def set_window_handlers(
    on_hide: Callable[[str], None] | None,
    on_restore: Callable[[str], None] | None,
    on_report: Callable[[str], bool] | None = None,
) -> None:
    """Pencere ve rapor isteklerinin işleyicilerini bağlar."""
    global _on_window_hide, _on_window_restore, _on_report
    _on_window_hide = on_hide
    _on_window_restore = on_restore
    _on_report = on_report


def on_window_hide(text: str) -> bool:
    if not _on_window_hide:
        return False
    _on_window_hide(text)
    return True


def on_window_restore(text: str) -> bool:
    if not _on_window_restore:
        return False
    _on_window_restore(text)
    return True


def on_report(text: str) -> bool:
    if not _on_report:
        return False
    return bool(_on_report(text))


def start_panel_message_poller(on_message: Callable[..., Any]) -> None:
    """DTA açık kaldığı sürece VOTEX panel mesajlarını çeker (2 sn)."""
    global _poll_thread
    with _poll_lock:
        if _poll_thread and _poll_thread.is_alive():
            return
        _poll_stop.clear()
        _poll_thread = threading.Thread(
            target=_poll_loop,
            args=(on_message,),
            name="votex-chat-poll",
            daemon=True,
        )
        _poll_thread.start()


def stop_panel_message_poller() -> None:
    _poll_stop.set()
