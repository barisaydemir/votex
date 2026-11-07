"""Sieve scrape API istemcisi (https://scrape.usesieve.com).

Yerel (tarayici disi) DTA surecinde calisir; API anahtari yalnizca
`config/api_keys.json` icinde (`sieve_api_key`) tutulur ve hicbir zaman
loglara, tarayici paketine veya kullaniciya tam olarak gosterilmez.

Tasarim notlari:
- HTTP cagrilari proje genelindeki tek istemci olan `requests` uzerinden
  yapilir; tek bir `_transport` fonksiyonu tum ag erisimini toplar
  (testler yalnizca bu sinirda taklit kullanir).
- Kosu kimligi (`session_id`) 202 yanitindan hemen sonra diske yazilir;
  cokme halinde yeni bir kosu baslatmak yerine mevcut kosu izlenir.
- POST /api/scrapes zaman asiminda/ag hatasinda ASLA otomatik tekrarlanmaz
  (ilk cagri basarili olmus olabilir). 429 ve 5xx guvenli kabul edilir.
- Sieve yapilandirilmadiginda (anahtar yok) hicbir ag cagrisi yapilmaz ve
  uygulamanin geri kalani etkilenmez.
"""

from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path
from typing import Any, Callable

import requests

from app_config import get_app_config_value, save_app_config
from dta_user_data import USER_DATA_DIR

SIEVE_BASE_URL = os.environ.get("SIEVE_BASE_URL", "https://scrape.usesieve.com").rstrip("/")
SIEVE_API_KEY_CONFIG = "sieve_api_key"
USER_AGENT = "Derin Tarama Asistan"

DEFAULT_TIMEOUT_S = 30.0
POLL_INITIAL_S = 5.0
POLL_MAX_S = 30.0
POLL_BACKOFF_FACTOR = 2.0
POLL_MAX_RETRIES = 6
SCRAPE_RETRY_MAX = 4
SERVER_BACKOFF_BASE_S = 2.0

DEVICE_CODE_PATH = "/api/auth/device/code"
DEVICE_TOKEN_PATH = "/api/auth/device/token"
SCRAPES_PATH = "/api/scrapes"
CREDITS_PATH = "/api/me/credits"

OUTPUT_SCHEMA_MAX_BYTES = 32 * 1024
COMPLIANCE_MODES = ("conservative", "regular", "yolo")
TABLE_SHAPES = ("long", "wide")
STATUS_RUNNING = "running"
STATUS_DONE = "done"
STATUS_REFUSED = "refused"

SESSIONS_FILE = "sieve_sessions.json"


class SieveError(RuntimeError):
    """Sieve API/kontrat hatalarinin tasiyicisi."""

    def __init__(
        self,
        message: str,
        *,
        kind: str = "error",
        status: int | None = None,
        code: str | None = None,
        retry_after: float | None = None,
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.status = status
        self.code = code
        self.retry_after = retry_after


class SieveRefusal(SieveError):
    """Kosu hic baslamadan reddedildi (terminal)."""

    def __init__(self, message: str, *, code: str | None = None, refusal: dict | None = None) -> None:
        super().__init__(message, kind="refused", status=None, code=code)
        self.refusal = refusal or {}


# ── Ayar / anahtar (proje sirlari: config/api_keys.json) ────────────────


def get_api_key() -> str:
    # Proje sir deposu config/api_keys.json'dur; SIEVE_API_KEY ortam degiskeni
    # (tesis/CI icin) ayni anahtarin alternatif kaynagidir, ikinci bir
    # yapilandirma sistemi degil.
    from_env = os.environ.get("SIEVE_API_KEY", "").strip()
    if from_env:
        return from_env
    return str(get_app_config_value(SIEVE_API_KEY_CONFIG, "") or "").strip()


def has_api_key() -> bool:
    return bool(get_api_key())


def mask_api_key(key: str) -> str:
    value = str(key or "").strip()
    if len(value) <= 8:
        return "***" if value else ""
    return f"{value[:7]}…{value[-4:]}"


def save_api_key(key: str) -> None:
    """Anahtari proje sir deposuna yazar. Deger asla loglanmaz/dondurulmez."""
    value = str(key or "").strip()
    if not value:
        raise SieveError("Sieve API anahtari bos.", kind="bad_request")
    save_app_config({SIEVE_API_KEY_CONFIG: value})


# ── HTTP siniri (tek nokta; testler yalnizca burayi taklit eder) ─────────


def _transport(
    method: str,
    url: str,
    *,
    headers: dict | None = None,
    params: dict | None = None,
    json_body: Any = None,
    files: dict | None = None,
    timeout: float | None = None,
    stream: bool = False,
):
    return requests.request(
        method,
        url,
        headers=headers,
        params=params,
        json=json_body,
        files=files,
        timeout=timeout if timeout is not None else DEFAULT_TIMEOUT_S,
        stream=stream,
    )


def _request(
    method: str,
    path: str,
    *,
    api_key: str | None = None,
    auth: bool = True,
    json_body: Any = None,
    params: dict | None = None,
    files: dict | None = None,
    timeout: float | None = None,
    stream: bool = False,
    url_override: str | None = None,
):
    url = url_override or f"{SIEVE_BASE_URL}{path}"
    headers: dict[str, str] = {"Accept": "application/json", "User-Agent": USER_AGENT}
    if auth:
        key = str(api_key or get_api_key()).strip()
        if not key:
            raise SieveError("Sieve API anahtari tanimli degil.", kind="not_configured")
        headers["Authorization"] = f"Bearer {key}"
    if json_body is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
    return _transport(
        method,
        url,
        headers=headers,
        params=params,
        json_body=json_body,
        files=files,
        timeout=timeout,
        stream=stream,
    )


def _safe_json(response) -> dict:
    try:
        payload = response.json()
    except Exception:
        return {}
    return payload if isinstance(payload, dict) else {}


def _retry_after_seconds(response, default: float) -> float:
    raw = None
    try:
        raw = response.headers.get("Retry-After")
    except Exception:
        raw = None
    try:
        value = float(str(raw).strip())
    except Exception:
        return default
    return value if value >= 0 else default


def map_http_error(
    status: int,
    payload: dict | None = None,
    *,
    retry_after: float | None = None,
) -> SieveError:
    """HTTP durumunu anlamli bir SieveError'a cevirir."""
    data = payload or {}
    detail = str(data.get("error") or data.get("message") or "").strip()
    tail = f" — {detail}" if detail else ""
    if status == 400:
        return SieveError(f"Istek gecersiz (400).{tail}", kind="bad_request", status=status)
    if status == 401:
        return SieveError(
            "Sieve API anahtari eksik veya iptal edilmis (401).",
            kind="unauthorized",
            status=status,
        )
    if status == 402:
        return SieveError(
            "Sieve kredisi yetersiz (402). Kalan kredi icin /api/me/credits kontrol edin.",
            kind="out_of_credits",
            status=status,
        )
    if status == 404:
        return SieveError("Sieve kaynagi bulunamadi (404).", kind="not_found", status=status)
    if status == 429:
        return SieveError(
            "Sieve hiz siniri (429).",
            kind="rate_limited",
            status=status,
            retry_after=retry_after,
        )
    if 500 <= status < 600:
        return SieveError(
            f"Sieve sunucu hatasi ({status}).", kind="server_error", status=status
        )
    return SieveError(f"Sieve beklenmeyen yanit ({status}).{tail}", kind="http_error", status=status)


# ── Kosu govdesi / durum cozumleme ─────────────────────────────────────


def build_scrape_payload(
    instruction: str,
    *,
    target_urls: list[str] | None = None,
    fields: list[str] | None = None,
    schema: Any = None,
    output_schema: Any = None,
    table_shape: str | None = None,
    compliance_mode: str | None = None,
) -> dict:
    text = str(instruction or "").strip()
    if not text:
        raise SieveError("Talimat (instruction) zorunlu.", kind="bad_request")

    # Kullanici acikca secmedikce "regular" kullanilir; "yolo" kullanici karari.
    mode = str(compliance_mode or "regular").strip().lower()
    if mode not in COMPLIANCE_MODES:
        raise SieveError(
            f"Gecersiz compliance_mode: {mode} (izinli: {', '.join(COMPLIANCE_MODES)}).",
            kind="bad_request",
        )

    body: dict[str, Any] = {"instruction": text, "compliance_mode": mode}

    if target_urls:
        urls = [str(u).strip() for u in target_urls if str(u).strip()]
        if urls:
            body["target_urls"] = urls
    if fields:
        body["fields"] = [str(f) for f in fields]
    if schema is not None:
        body["schema"] = schema
    if output_schema is not None:
        raw = json.dumps(output_schema, ensure_ascii=False).encode("utf-8")
        if len(raw) > OUTPUT_SCHEMA_MAX_BYTES:
            raise SieveError("output_schema 32KB sinirini asiyor.", kind="bad_request")
        body["output_schema"] = output_schema
    if table_shape:
        shape = str(table_shape).strip().lower()
        if shape not in TABLE_SHAPES:
            raise SieveError(
                f"Gecersiz table_shape: {shape} (izinli: {', '.join(TABLE_SHAPES)}).",
                kind="bad_request",
            )
        body["table_shape"] = shape
    return body


def classify_status(status: str) -> str:
    """running / done / refused / unknown."""
    value = str(status or "").strip().lower()
    if value in (STATUS_RUNNING, "queued", "pending", "processing"):
        return STATUS_RUNNING
    if value == STATUS_DONE:
        return STATUS_DONE
    if value == STATUS_REFUSED:
        return STATUS_REFUSED
    return "unknown"


def schema_conformance_note(status: str) -> str:
    """schema_conformance.status icin kullaniciya donuk not (TR)."""
    value = str(status or "").strip().lower()
    notes = {
        "pass": "Şema doğrulaması geçti.",
        "partial": "Şema ihlali yok ancak bildirilen kolonların bir kısmı eksik.",
        "fail": "Şema uyumu sağlanamadı — bu çıktı temiz veri olarak sunulamaz.",
        "not_checkable": "Şema kontrol edilemedi.",
        "no_artifact": "Kontrol edilecek çıktı dosyası yok.",
    }
    return notes.get(value, f"Bilinmeyen şema durumu: {value or 'yok'}")


def _refusal_error(payload: dict) -> SieveRefusal:
    refusal = payload.get("refusal") if isinstance(payload.get("refusal"), dict) else {}
    code = str(refusal.get("code") or payload.get("code") or "").strip() or None
    message = "Sieve koşusu reddedildi."
    if code == "quota":
        message = "Sieve kredi/kota sınırı nedeniyle koşu reddedildi."
    elif code:
        message = f"Sieve koşusu reddedildi: {code}."
    return SieveRefusal(message, code=code, refusal=refusal)


# ── Kalici kosu kaydi (cokme halinde yeniden baslatmamak icin) ──────────


def sessions_path() -> Path:
    return Path(USER_DATA_DIR) / SESSIONS_FILE


def _load_store(store_path: Path | str | None = None) -> dict:
    path = Path(store_path) if store_path else sessions_path()
    try:
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {"sessions": {}}


def _save_store(data: dict, store_path: Path | str | None = None) -> None:
    path = Path(store_path) if store_path else sessions_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


def record_session(
    session_id: str,
    *,
    status: str = "queued",
    store_path: Path | str | None = None,
    **meta: Any,
) -> dict:
    """session_id'yi 202 sonrasinda HEMEN kalici hale getirir."""
    sid = str(session_id or "").strip()
    if not sid:
        raise SieveError("session_id bos.", kind="protocol")
    data = _load_store(store_path)
    sessions = data.setdefault("sessions", {})
    entry = sessions.get(sid) or {}
    entry.update({"session_id": sid, "status": str(status or "queued")})
    entry["updated_at"] = time.time()
    entry.setdefault("created_at", entry["updated_at"])
    for key, value in meta.items():
        if value is not None:
            entry[key] = value
    sessions[sid] = entry
    _save_store(data, store_path)
    return entry


def load_session_record(session_id: str, *, store_path: Path | str | None = None) -> dict | None:
    data = _load_store(store_path)
    entry = data.get("sessions", {}).get(str(session_id or "").strip())
    return entry if isinstance(entry, dict) else None


def pending_sessions(*, store_path: Path | str | None = None) -> list[dict]:
    data = _load_store(store_path)
    out = []
    for entry in (data.get("sessions") or {}).values():
        if isinstance(entry, dict) and entry.get("status") in ("queued", STATUS_RUNNING):
            out.append(entry)
    return out


def update_session_status(session_id: str, status: str, *, store_path: Path | str | None = None) -> None:
    sid = str(session_id or "").strip()
    if not sid:
        return
    data = _load_store(store_path)
    sessions = data.setdefault("sessions", {})
    entry = sessions.get(sid) or {"session_id": sid}
    entry["status"] = str(status or "")
    entry["updated_at"] = time.time()
    sessions[sid] = entry
    _save_store(data, store_path)


# ── Kosu baslatma ──────────────────────────────────────────────────────


def _open_document(file_path: Path | str) -> dict:
    path = Path(file_path)
    if not path.is_file():
        raise SieveError(f"Dosya bulunamadi: {path}", kind="bad_request")
    return {"file": (path.name, path.read_bytes(), "application/octet-stream")}


def start_scrape(
    instruction: str,
    *,
    target_urls: list[str] | None = None,
    fields: list[str] | None = None,
    schema: Any = None,
    output_schema: Any = None,
    table_shape: str | None = None,
    compliance_mode: str | None = None,
    file_path: Path | str | None = None,
    api_key: str | None = None,
    sleep: Callable[[float], Any] = time.sleep,
    max_retries: int = SCRAPE_RETRY_MAX,
    store_path: Path | str | None = None,
    on_queued: Callable[[dict], Any] | None = None,
) -> dict:
    """POST /api/scrapes. Zaman asimi/ag hatasinda otomatik tekrar YAPILMAZ."""
    key = str(api_key or get_api_key()).strip()
    if not key:
        raise SieveError(
            "Sieve API anahtari ayarli degil. Cihaz girisi veya Ayarlar > API anahtarlari ile ekleyin.",
            kind="not_configured",
        )

    body = build_scrape_payload(
        instruction,
        target_urls=target_urls,
        fields=fields,
        schema=schema,
        output_schema=output_schema,
        table_shape=table_shape,
        compliance_mode=compliance_mode,
    )

    attempt = 0
    while True:
        try:
            if file_path is not None:
                response = _request(
                    "POST", SCRAPES_PATH, api_key=key, json_body=body, files=_open_document(file_path)
                )
            else:
                response = _request("POST", SCRAPES_PATH, api_key=key, json_body=body)
        except requests.Timeout as exc:
            # Ilk cagri basarili olmus olabilir → tekrar denenmez.
            raise SieveError(
                "Sieve istegi zaman aşımına uğradı; otomatik tekrar yapılmadı.",
                kind="timeout",
            ) from exc
        except requests.RequestException as exc:
            raise SieveError(
                f"Sieve isteği başarısız (ağ); otomatik tekrar yapılmadı: {exc}",
                kind="network",
            ) from exc

        status = response.status_code
        if status in (200, 202):
            payload = _safe_json(response)
            session_id = str(payload.get("session_id") or "").strip()
            if not session_id:
                raise SieveError("Sieve yaniti session_id icermiyor.", kind="protocol")
            # 202'den hemen sonra kalici yaz — cokme halinde yeniden baslatma.
            record_session(
                session_id,
                status=str(payload.get("status") or "queued"),
                store_path=store_path,
                instruction=body.get("instruction"),
                target_urls=body.get("target_urls"),
                compliance_mode=body.get("compliance_mode"),
            )
            if on_queued is not None:
                on_queued(payload)
            return {
                "status": "queued",
                "session_id": session_id,
                "poll": payload.get("poll") or f"{SCRAPES_PATH}/{session_id}",
            }

        if status == 429 and attempt < max_retries:
            delay = _retry_after_seconds(response, SERVER_BACKOFF_BASE_S * (attempt + 1))
            sleep(delay)
            attempt += 1
            continue
        if 500 <= status < 600 and attempt < max_retries:
            sleep(SERVER_BACKOFF_BASE_S * (POLL_BACKOFF_FACTOR ** attempt))
            attempt += 1
            continue

        raise map_http_error(status, _safe_json(response), retry_after=_retry_after_seconds(response, 0.0))


# ── Kosu izleme ────────────────────────────────────────────────────────


def _next_delay(current: float, *, initial: float, cap: float) -> float:
    nxt = current * POLL_BACKOFF_FACTOR if current > 0 else initial
    return min(nxt, cap)


def _get_scrape(session_id: str, *, api_key: str | None, sleep: Callable[[float], Any], max_retries: int) -> dict:
    """GET /api/scrapes/<id> with 429/5xx/network backoff (GET tekrar guvenli)."""
    attempt = 0
    while True:
        try:
            response = _request("GET", f"{SCRAPES_PATH}/{session_id}", api_key=api_key)
        except requests.RequestException as exc:
            if attempt >= max_retries:
                raise SieveError(f"Sieve izleme isteği başarısız: {exc}", kind="network") from exc
            sleep(SERVER_BACKOFF_BASE_S * (POLL_BACKOFF_FACTOR ** attempt))
            attempt += 1
            continue

        status = response.status_code
        if status == 200:
            return _safe_json(response)
        if status == 429 and attempt < max_retries:
            sleep(_retry_after_seconds(response, SERVER_BACKOFF_BASE_S * (attempt + 1)))
            attempt += 1
            continue
        if 500 <= status < 600 and attempt < max_retries:
            sleep(SERVER_BACKOFF_BASE_S * (POLL_BACKOFF_FACTOR ** attempt))
            attempt += 1
            continue
        raise map_http_error(status, _safe_json(response), retry_after=_retry_after_seconds(response, 0.0))


def poll_scrape(
    session_id: str,
    *,
    api_key: str | None = None,
    sleep: Callable[[float], Any] = time.sleep,
    initial: float = POLL_INITIAL_S,
    cap: float = POLL_MAX_S,
    max_wait_s: float | None = None,
    max_retries: int = POLL_MAX_RETRIES,
    on_update: Callable[[dict], Any] | None = None,
    store_path: Path | str | None = None,
) -> dict:
    """Kosu bitene kadar izler (5s → 30s backoff). 'done' payload'ini doner."""
    sid = str(session_id or "").strip()
    if not sid:
        raise SieveError("session_id zorunlu.", kind="bad_request")

    elapsed = 0.0
    delay = 0.0
    while True:
        payload = _get_scrape(sid, api_key=api_key, sleep=sleep, max_retries=max_retries)
        state = classify_status(payload.get("status"))
        if on_update is not None:
            on_update(payload)

        if state == STATUS_DONE:
            update_session_status(sid, STATUS_DONE, store_path=store_path)
            return payload
        if state == STATUS_REFUSED:
            update_session_status(sid, STATUS_REFUSED, store_path=store_path)
            raise _refusal_error(payload)
        if state == "unknown":
            raise SieveError(
                f"Sieve bilinmeyen durum dondurdu: {payload.get('status')!r}",
                kind="unknown_status",
            )

        delay = _next_delay(delay, initial=initial, cap=cap)
        if max_wait_s is not None and elapsed + delay > max_wait_s:
            raise SieveError("Sieve koşusu zaman aşımına uğradı.", kind="timeout")
        sleep(delay)
        elapsed += delay


def poll_until_turn(
    session_id: str,
    previous_turns: int | None,
    *,
    api_key: str | None = None,
    sleep: Callable[[float], Any] = time.sleep,
    initial: float = POLL_INITIAL_S,
    cap: float = POLL_MAX_S,
    max_wait_s: float | None = None,
    max_retries: int = POLL_MAX_RETRIES,
    on_update: Callable[[dict], Any] | None = None,
) -> dict:
    """Devam turu: yalnizca status 'done' VE turns ilerlemisse doner."""
    sid = str(session_id or "").strip()
    if not sid:
        raise SieveError("session_id zorunlu.", kind="bad_request")
    base_turns = int(previous_turns or 0)

    elapsed = 0.0
    delay = 0.0
    while True:
        payload = _get_scrape(sid, api_key=api_key, sleep=sleep, max_retries=max_retries)
        state = classify_status(payload.get("status"))
        if on_update is not None:
            on_update(payload)

        if state == STATUS_REFUSED:
            raise _refusal_error(payload)
        if state == "unknown":
            raise SieveError(
                f"Sieve bilinmeyen durum dondurdu: {payload.get('status')!r}",
                kind="unknown_status",
            )

        turns_raw = payload.get("turns")
        turns = int(turns_raw) if isinstance(turns_raw, (int, float)) else base_turns
        if state == STATUS_DONE and turns > base_turns:
            return payload

        # 'done' ama tur ilerlemedi → onceki yaniti okumamak icin bekleyip tekrar bak.
        delay = _next_delay(delay, initial=initial, cap=cap)
        if max_wait_s is not None and elapsed + delay > max_wait_s:
            raise SieveError("Sieve devam turu zaman aşımına uğradı.", kind="timeout")
        sleep(delay)
        elapsed += delay


def send_followup(
    session_id: str,
    instruction: str,
    *,
    target_urls: list[str] | None = None,
    fields: list[str] | None = None,
    schema: Any = None,
    output_schema: Any = None,
    table_shape: str | None = None,
    compliance_mode: str | None = None,
    api_key: str | None = None,
    sleep: Callable[[float], Any] = time.sleep,
    initial: float = POLL_INITIAL_S,
    cap: float = POLL_MAX_S,
    max_wait_s: float | None = None,
    store_path: Path | str | None = None,
    turns_before: int | None = None,
    on_update: Callable[[dict], Any] | None = None,
) -> dict:
    """POST /api/scrapes/<id>/messages — turu kaydeder ve ilerlemeyi bekler."""
    sid = str(session_id or "").strip()
    if not sid:
        raise SieveError("session_id zorunlu.", kind="bad_request")
    key = str(api_key or get_api_key()).strip()
    if not key:
        raise SieveError("Sieve API anahtari tanimli degil.", kind="not_configured")

    body = build_scrape_payload(
        instruction,
        target_urls=target_urls,
        fields=fields,
        schema=schema,
        output_schema=output_schema,
        table_shape=table_shape,
        compliance_mode=compliance_mode,
    )

    baseline = turns_before
    if baseline is None:
        record = load_session_record(sid, store_path=store_path)
        if record and isinstance(record.get("turns"), int):
            baseline = int(record["turns"])

    attempt = 0
    while True:
        try:
            response = _request("POST", f"{SCRAPES_PATH}/{sid}/messages", api_key=key, json_body=body)
        except requests.Timeout as exc:
            raise SieveError(
                "Sieve devam isteği zaman aşımına uğradı; otomatik tekrar yapılmadı.",
                kind="timeout",
            ) from exc
        except requests.RequestException as exc:
            raise SieveError(f"Sieve devam isteği başarısız (ağ): {exc}", kind="network") from exc

        status = response.status_code
        if status in (200, 202):
            payload = _safe_json(response)
            turns_raw = payload.get("turns")
            if isinstance(turns_raw, (int, float)):
                baseline = int(turns_raw)
            elif baseline is None:
                baseline = 0
            answer = poll_until_turn(
                sid,
                baseline,
                api_key=key,
                sleep=sleep,
                initial=initial,
                cap=cap,
                max_wait_s=max_wait_s,
                on_update=on_update,
            )
            return answer
        if status == 409 and attempt < SCRAPE_RETRY_MAX:
            # Bir tur uçuyor: bekle ve ayni istegi yeniden gonder.
            sleep(SERVER_BACKOFF_BASE_S * (attempt + 1))
            attempt += 1
            continue
        if status == 429 and attempt < SCRAPE_RETRY_MAX:
            sleep(_retry_after_seconds(response, SERVER_BACKOFF_BASE_S * (attempt + 1)))
            attempt += 1
            continue
        if 500 <= status < 600 and attempt < SCRAPE_RETRY_MAX:
            sleep(SERVER_BACKOFF_BASE_S * (POLL_BACKOFF_FACTOR ** attempt))
            attempt += 1
            continue
        raise map_http_error(status, _safe_json(response))


# ── Teslim edilen dosyalar ─────────────────────────────────────────────


def _safe_filename(name: str) -> str:
    base = Path(str(name or "sieve-file")).name
    cleaned = "".join(ch if ch.isalnum() or ch in "._- " else "_" for ch in base).strip()
    return cleaned or "sieve-file"


def resolve_file_url(url: str) -> str:
    value = str(url or "").strip()
    if not value:
        raise SieveError("Dosya url yok.", kind="bad_request")
    if value.startswith(("http://", "https://")):
        return value
    return f"{SIEVE_BASE_URL}/{value.lstrip('/')}"


def download_file(
    file_entry: dict,
    dest_dir: Path | str,
    *,
    api_key: str | None = None,
    timeout: float | None = None,
) -> Path:
    """{name,size,ext,url} → Bearer ile indirir; yerel yolu doner."""
    if not isinstance(file_entry, dict):
        raise SieveError("Gecersiz dosya kaydi.", kind="bad_request")
    url = resolve_file_url(file_entry.get("url"))
    response = _request("GET", "", url_override=url, api_key=api_key, timeout=timeout, stream=True)
    if response.status_code != 200:
        raise map_http_error(response.status_code, _safe_json(response))
    dest = Path(dest_dir)
    dest.mkdir(parents=True, exist_ok=True)
    target = dest / _safe_filename(file_entry.get("name"))
    with open(target, "wb") as handle:
        for chunk in response.iter_content(chunk_size=65536):
            if chunk:
                handle.write(chunk)
    return target


def get_credits(*, api_key: str | None = None) -> dict:
    response = _request("GET", CREDITS_PATH, api_key=api_key)
    if response.status_code != 200:
        raise map_http_error(response.status_code, _safe_json(response))
    return _safe_json(response)


# ── Cihaz girisi (kullanici tarayicida onaylar, bir kez) ───────────────


def start_device_login(client_name: str = "Derin Tarama Asistan") -> dict:
    response = _request(
        "POST",
        DEVICE_CODE_PATH,
        auth=False,
        json_body={"client_name": str(client_name or "Derin Tarama Asistan")},
    )
    if response.status_code != 200:
        raise map_http_error(response.status_code, _safe_json(response))
    payload = _safe_json(response)
    if not payload.get("device_code") or not payload.get("user_code"):
        raise SieveError("Cihaz kodu yaniti eksik.", kind="protocol")
    return payload


def poll_device_token(
    device_code: str,
    *,
    interval: float = 5.0,
    expires_in: float = 600.0,
    sleep: Callable[[float], Any] = time.sleep,
) -> dict:
    """POST /api/auth/device/token — authorization_pending/slow_down islenir."""
    code = str(device_code or "").strip()
    if not code:
        raise SieveError("device_code zorunlu.", kind="bad_request")

    wait = max(1.0, float(interval or 5.0))
    waited = 0.0
    while True:
        response = _request(
            "POST", DEVICE_TOKEN_PATH, auth=False, json_body={"device_code": code}
        )
        if response.status_code == 200:
            payload = _safe_json(response)
            if not payload.get("api_key"):
                raise SieveError("Cihaz girisi api_key dondurmedi.", kind="protocol")
            return payload

        if response.status_code == 400:
            error = str(_safe_json(response).get("error") or "").strip()
            if error == "authorization_pending":
                pass  # beklemeye devam
            elif error == "slow_down":
                wait += 5.0
            elif error == "access_denied":
                raise SieveError("Cihaz onayi reddedildi.", kind="access_denied")
            elif error == "expired_token":
                raise SieveError("Cihaz kodu süresi doldu; baştan başlatın.", kind="expired_token")
            else:
                raise SieveError(f"Cihaz girisi hatasi: {error or 'bilinmeyen'}", kind="bad_request")
        else:
            raise map_http_error(response.status_code, _safe_json(response))

        waited += wait
        if waited > float(expires_in or 600.0):
            raise SieveError("Cihaz kodu süresi doldu; baştan başlatın.", kind="expired_token")
        sleep(wait)


def complete_device_login(
    client_name: str = "Derin Tarama Asistan",
    *,
    on_prepare: Callable[[dict], Any] | None = None,
    sleep: Callable[[float], Any] = time.sleep,
) -> dict:
    """Cihaz girisini calistirir ve anahtari sir deposuna yazar.

    `on_prepare` kullaniciya `verification_uri_complete` ve `user_code`
    degerlerini gosterir; anahtar asla ekrana basilMAZ. Donen sozlukte tam
    anahtar yerine maskeli hali bulunur.
    """
    info = start_device_login(client_name)
    if on_prepare is not None:
        on_prepare(info)
    token = poll_device_token(
        info.get("device_code"),
        interval=info.get("interval", 5),
        expires_in=info.get("expires_in", 600),
        sleep=sleep,
    )
    api_key = str(token.get("api_key") or "").strip()
    save_api_key(api_key)
    return {"key_name": token.get("key_name", ""), "masked_key": mask_api_key(api_key)}


# ── Arka plan izleyici (votex_chat poller deseni) ──────────────────────


_watcher_lock = threading.Lock()
_watcher_thread: threading.Thread | None = None
_watcher_stop = threading.Event()


def resume_pending_scrapes(
    *,
    sleep: Callable[[float], Any] = time.sleep,
    on_update: Callable[[dict], Any] | None = None,
    store_path: Path | str | None = None,
) -> list[dict]:
    """Diskteki yarim kalmis kosulari tamamlar (yeni kosu baslatmaz)."""
    finished: list[dict] = []
    for entry in pending_sessions(store_path=store_path):
        sid = str(entry.get("session_id") or "").strip()
        if not sid:
            continue
        try:
            finished.append(
                poll_scrape(sid, sleep=sleep, on_update=on_update, store_path=store_path)
            )
        except SieveError:
            continue
    return finished


def start_watcher(
    *,
    on_update: Callable[[dict], Any] | None = None,
    store_path: Path | str | None = None,
) -> bool:
    """Sieve yapilandirilmissa bekleyen kosulari arka planda tamamlar."""
    if not has_api_key():
        return False
    global _watcher_thread
    with _watcher_lock:
        if _watcher_thread and _watcher_thread.is_alive():
            return True
        _watcher_stop.clear()

        def _run() -> None:
            while not _watcher_stop.is_set():
                resume_pending_scrapes(on_update=on_update, store_path=store_path)
                _watcher_stop.wait(60.0)

        _watcher_thread = threading.Thread(target=_run, name="sieve-scrape-watch", daemon=True)
        _watcher_thread.start()
        return True


def stop_watcher() -> None:
    _watcher_stop.set()


# ── Eylem / durum metinleri (diger action modulleri gibi) ──────────────


def sieve_scrape_status() -> str:
    if not has_api_key():
        return (
            "Sieve API anahtari tanimli degil. Cihaz girisi (device login) veya "
            "Ayarlar > API anahtarlari ile SIEVE_API_KEY ekleyin."
        )
    pending = pending_sessions()
    return f"Sieve hazir. Devam eden kosu: {len(pending)}."


def start_sieve_scrape(instruction: str, *, on_update: Callable[[dict], Any] | None = None, **kwargs: Any) -> str:
    """Talimati kosar ve tamamlanmis ozeti doner; yapilandirilmamissa nazikce uyarir."""
    if not has_api_key():
        return sieve_scrape_status()
    try:
        queued = start_scrape(instruction, **kwargs)
        result = poll_scrape(queued["session_id"], on_update=on_update)
    except SieveRefusal as refusal:
        return str(refusal)
    except SieveError as exc:
        return f"Sieve hatasi: {exc}"
    conformance = result.get("schema_conformance") or {}
    note = schema_conformance_note(conformance.get("status"))
    return f"Sieve koşusu tamamlandı. {note}"
