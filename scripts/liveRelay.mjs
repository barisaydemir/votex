#!/usr/bin/env node
/**
 * liveRelay.mjs — MASAÜSTÜ ↔ TABLET canlı yayın köprüsü (port 1422).
 *
 * Sorun: masaüstü uygulaması cihaza BLE ile bağlanıyor; tablet aynı ağdaki
 * TARAYICIDA çalışıyor ve tarayıcıda BLE/`invoke` yok. Yani tabletin "aynı şeyi
 * görmesi" için veriyi PC'den tarayıcıya taşıyan bir yol gerekir.
 *
 * Ne TAŞINIR: masaüstünün ZATEN çözdüğü ölçüm noktaları (`x`, `y`, ölçülen
 * manyetik değer) + konum notu + birim + SON AYRIŞTIRILMIŞ TEŞHİS SATIRI ve
 * masaüstünün kayıt künyesi. Ham BLE baytı taşınmaz: çözücü, alan eşlemesi ve
 * konum kapısı masaüstünde kalır — tablet aynı satırdan/noktalardan aynı motoru
 * koşar, ikinci bir çözücü/algoritma doğmaz.
 *
 * Güvenlik (ölçülebilir, varsayım değil):
 *  - ÖLÇÜM YAZMASI yalnız geri döngüden (`POST /publish`: 127.0.0.1 · ::1):
 *    ağdaki başka bir cihaz sahte ölçüm basamaz.
 *  - OKUMA (`GET /snapshot`) ve KOMUT (`POST /command`) eşleşmiş cihazlara
 *    açıktır: masaüstünde gösterilen 6 haneli PIN `/pair` ile yüksek entropili
 *    token'a çevrilir ve `X-Votex-Pair` başlığıyla taşınır. Eşleşmemiş LAN
 *    cihazı 401 alır; geri döngü muaftır.
 *  - KOMUT yalnız sabit iki eylem (kayıt başlat/durdur) kuyruğa girer; masaüstü
 *    kuyruğu geri döngüden tüketir (`GET /commands`). Yani ağ yüzeyi veri
 *    yazamaz, yalnız düğme basar. PIN/token'lar süreçle birlikte silinir.
 *  - Gövde sınırı, nokta sayısı sınırı ve komut kuyruğu sınırı vardır.
 *
 * Kullanım: `npm run relay` (port 1422). Tablet sayfası kendi ana makinesinden
 * `http://<PC-LAN-IP>:1422/snapshot` adresini okur (`ui/live/relayClient.js`);
 * kayıt düğmesi `http://<PC-LAN-IP>:1422/command` adresine istek bırakır.
 */
import http from "node:http";
// VARSAYILAN import: bu dosya TARAYICIDA da içe aktarılıyor (`relayClient`);
// node modüllerinin ADLANDIRILMIŞ ihraçları Vite'ın tarayıcı dışlamasında
// çözülemiyor ve derlemeyi kırıyor (0.4.554'te ölçüldü). Dosya okuma yalnız
// `relayDistReader` içinde, tarayıcıda hiç çağrılmadığı için erişim güvenli.
import fs from "node:fs";
import path from "node:path";
// Sıkıştırma yalnız SUNUCUDA çağrılır (`gzipSync`) — tarayıcıda bu modül
// yalnız yol/tip yardımcıları için içe aktarılır, sıkıştırma kodu çalışmaz.
import zlib from "node:zlib";

export const RELAY_PORT = 1422;
/** Gövde sınırı: tek yayın 4 MB'ı geçemez (bellek kapısı, ölçüm değil). */
export const RELAY_MAX_BODY_BYTES = 4 * 1024 * 1024;
/** Tek yayında taşınacak en çok nokta; fazlası EN YENİ lerden tutulur. */
export const RELAY_MAX_POINTS = 20000;
/**
 * Yayında taşınan TEŞHİS SATIRI (kanal sayısı): cihazın son ayrıştırılmış
 * alanları. Tablet bunu 12 kanal monitörüne ve prob yönelimine verir — köprüde
 * ikinci bir ayrıştırıcı yok, masaüstünün çözdüğü satır taşınır.
 */
export const RELAY_MAX_ROW_VALUES = 64;
/**
 * TABLET → MASAÜSTÜ komut eylemleri (sabit liste).
 *
 * Neden ayrı yüzey: ölçüm YAYINI geri döngü kapısındadır ve öyle kalır. Komut,
 * operatörün tablette bastığı düğümdür; masaüstü onu geri döngüden OKUR ve
 * KENDİ kaydını açar — sunucu dosya okumaz, süreç çalıştırmaz.
 */
export const RELAY_COMMAND_ACTIONS = Object.freeze(["record.start", "record.stop"]);
/** Kuyruk sınırı: masaüstü kapalıyken biriken komutlar sınırsız büyümez. */
export const RELAY_MAX_COMMANDS = 16;

/**
 * EŞLEŞTİRME — LAN'daki yetkisiz cihazlar ölçüm okuyamaz ve kayıt komutu
 * bırakamaz. Tablet, masaüstünde gösterilen 6 haneli PIN'i `/pair` ucuna
 * gönderir; başarılı yanıt yüksek entropili bir token verir. Token `/snapshot`
 * ve `/command` isteklerinde `X-Votex-Pair` başlığıyla taşınır.
 *
 * Geri döngü (masaüstü) muaftır: yayıncı, teşhis ve `/commands` tüketicisi
 * aynı makinede çalışır. PIN denemeleri sınırlıdır; token'lar süreç yeniden
 * başlayınca geçersiz olur ve yeniden eşleştirme gerekir.
 */
export const RELAY_PAIR_PATH = "/pair";
export const RELAY_PAIRING_PATH = "/pairing";
export const RELAY_PAIRING_REFRESH_PATH = "/pairing/refresh";
export const RELAY_PAIRING_REVOKE_PATH = "/pairing/revoke";
export const RELAY_TOKEN_HEADER = "X-Votex-Pair";
export const PAIRING_PIN_LENGTH = 6;
export const PAIRING_MAX_ATTEMPTS = 5;
export const PAIRING_LOCK_MS = 60_000;
export const PAIRING_MAX_TOKENS = 8;
export const PAIRING_TOKEN_BYTES = 32;

function secureRandomBytes(length) {
  const out = new Uint8Array(length);
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("güvenli rastgelelik yok");
  }
  cryptoApi.getRandomValues(out);
  return out;
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function newPin(randomBytes) {
  const bytes = randomBytes(4);
  const value = ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
  return String(value % 10 ** PAIRING_PIN_LENGTH).padStart(PAIRING_PIN_LENGTH, "0");
}

/**
 * Yeni eşleştirme durumu. `randomBytes` testte enjekte edilebilir; üretimde
 * Web Crypto kullanılır (Node 18+ ve tarayıcı aynı API).
 */
export function createPairing({ randomBytes = secureRandomBytes, now = () => Date.now() } = {}) {
  return {
    pin: newPin(randomBytes),
    // Cihaz kaydı: token + masaüstünde gösterilecek etiket + eşleşme zamanı.
    // Token ASLA `pairingInfo` ile dışarı çıkmaz; iptal kimliği ayrıdır.
    devices: [],
    nextDevice: 1,
    failures: [],
    lockedUntil: 0,
    createdAt: Number(now()),
  };
}

/** Token bu köprüde eşleşmiş mi? (sabit zamanlı karşılaştırma) */
export function pairingTokenValid(pairing, token) {
  const supplied = String(token || "").trim();
  if (!supplied || !Array.isArray(pairing?.devices)) return false;
  let matched = false;
  for (const device of pairing.devices) {
    const a = String(device?.token || "");
    if (a.length !== supplied.length) continue;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ supplied.charCodeAt(i);
    if (diff === 0) matched = true;
  }
  return matched;
}

/** İstek başlıklarından token (büyük/küçük harf duyarsız). */
export function relayTokenFromHeaders(headers = {}) {
  const wanted = RELAY_TOKEN_HEADER.toLowerCase();
  for (const [key, value] of Object.entries(headers || {})) {
    if (String(key).toLowerCase() === wanted) return String(value || "").trim();
  }
  return "";
}

/**
 * PIN ile token üret. PIN yanlışsa deneme sayılır; 5 hatalı denemeden sonra
 * 60 sn kilit. Başarılı eşleşme yeni bir token ekler (en çok 8 cihaz).
 */
export function pairWithPin(pairing, pin, { now = () => Date.now(), randomBytes = secureRandomBytes } = {}) {
  if (!pairing) return { ok: false, reason: "eşleştirme kapalı" };
  const at = Number(now());
  const failures = (Array.isArray(pairing.failures) ? pairing.failures : [])
    .filter((stamp) => at - Number(stamp) < PAIRING_LOCK_MS);
  pairing.failures = failures;
  if (Number(pairing.lockedUntil) > at) {
    return {
      ok: false,
      reason: `çok fazla hatalı deneme — ${Math.ceil((Number(pairing.lockedUntil) - at) / 1000)} sn sonra tekrar deneyin`,
      retryAfterMs: Number(pairing.lockedUntil) - at,
    };
  }
  const supplied = String(pin || "").trim();
  if (supplied !== String(pairing.pin || "")) {
    failures.push(at);
    if (failures.length >= PAIRING_MAX_ATTEMPTS) {
      pairing.lockedUntil = at + PAIRING_LOCK_MS;
      pairing.failures = [];
      return { ok: false, reason: "çok fazla hatalı deneme — 60 sn sonra tekrar deneyin", retryAfterMs: PAIRING_LOCK_MS };
    }
    return { ok: false, reason: "PIN yanlış" };
  }
  const token = toHex(randomBytes(PAIRING_TOKEN_BYTES));
  const sequence = Math.max(1, Number(pairing.nextDevice) || 1);
  const device = {
    id: `dev-${sequence}-${at.toString(36)}`,
    token,
    label: `Tablet ${sequence}`,
    createdAt: at,
  };
  pairing.nextDevice = sequence + 1;
  pairing.devices = [...(Array.isArray(pairing.devices) ? pairing.devices : []), device]
    .slice(-PAIRING_MAX_TOKENS);
  pairing.failures = [];
  return { ok: true, token };
}

/** PIN'i elle yenile; eşleşmiş cihaz token'ları AYNEN kalır. */
export function refreshPairingPin(pairing, { randomBytes = secureRandomBytes, now = () => Date.now() } = {}) {
  if (!pairing) return null;
  const previous = String(pairing.pin || "");
  let next = newPin(randomBytes);
  // Aynı PIN'i "yenilendi" diye göstermeyelim; çakışmada sınırlı yeniden üret.
  for (let i = 0; i < 8 && next === previous; i += 1) next = newPin(randomBytes);
  if (next === previous) {
    next = String((Number(previous) + 1) % 10 ** PAIRING_PIN_LENGTH).padStart(PAIRING_PIN_LENGTH, "0");
  }
  pairing.pin = next;
  pairing.failures = [];
  pairing.lockedUntil = 0;
  pairing.pinRotatedAt = Number(now());
  return pairing.pin;
}

/** Tek cihazı iptal et; diğer token'lar çalışmaya devam eder. */
export function revokePairingDevice(pairing, id) {
  const wanted = String(id || "").trim();
  if (!wanted || !Array.isArray(pairing?.devices)) return false;
  const before = pairing.devices.length;
  pairing.devices = pairing.devices.filter((device) => String(device?.id || "") !== wanted);
  return pairing.devices.length < before;
}

/** Masaüstünün göstereceği eşleştirme bilgisi — token ASLA dönmez. */
export function pairingInfo(pairing) {
  const devices = (Array.isArray(pairing?.devices) ? pairing.devices : []).map((device) => ({
    id: String(device?.id || ""),
    label: String(device?.label || "Tablet"),
    createdAt: Number(device?.createdAt) || 0,
  }));
  return {
    pin: String(pairing?.pin || ""),
    pinLength: PAIRING_PIN_LENGTH,
    paired: devices.length,
    maxPaired: PAIRING_MAX_TOKENS,
    locked: Number(pairing?.lockedUntil) > Date.now(),
    devices,
  };
}

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": `Content-Type, ${RELAY_TOKEN_HEADER}`,
};

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Geri döngü mü? Yayın yazma kapısı buna bakar (IPv4/IPv6 eşlemeli biçimler dâhil). */
export function isLoopback(address) {
  const raw = String(address || "").trim().toLowerCase();
  if (raw === "127.0.0.1" || raw === "::1" || raw === "[::1]") return true;
  if (raw.startsWith("::ffff:")) {
    const v4 = raw.slice("::ffff:".length);
    return v4 === "127.0.0.1" || v4.startsWith("127.");
  }
  return raw.startsWith("127.");
}

/**
 * Teşhis satırını sadeleştirir: yalnız SONLU sayılar, sınırlı uzunluk.
 *
 * Okunamayan alan ATILIR (uydurma 0 yazılmaz); hiç okunabilir alan yoksa `null`
 * döner ve tablet monitörü boş kalır — "0 paket" gerçeği söyler.
 */
export function sanitiseRow(row) {
  if (!Array.isArray(row)) return null;
  const out = [];
  for (const item of row.slice(0, RELAY_MAX_ROW_VALUES)) {
    const value = finite(item);
    if (value === null) continue;
    out.push(value);
  }
  return out.length ? out : null;
}

/**
 * bx/by/bz vektörünü sadeleştirir: tam üç SONLU sayı, yoksa `null`.
 *
 * Tablet kenarları bu vektörün komşu hücreler arası değişiminden çıkarır;
 * eksik/bozuk üçlü sıfırla tamamlanmaz (uydurma kenar üretmemek için).
 */
export function sanitiseMag(value) {
  if (!Array.isArray(value) || value.length < 3) return null;
  const out = value.slice(0, 3).map(finite);
  return out.every((item) => item !== null) ? out : null;
}

/** Kayıt künyesi: masaüstünün KENDİ kayıt durumu (tablet yalnız okur). */
export function sanitiseRecord(record) {
  if (!record || typeof record !== "object") return null;
  const text = String(record.text ?? "").slice(0, 200);
  const active = record.active === true;
  if (!text && !active) return null;
  return { active, text };
}

/**
 * Yayın gövdesini doğrular ve sadeleştirir.
 *
 * Ölçümü okunamayan nokta ATILIR (uydurma değer yok); hiç geçerli nokta yoksa
 * yayın REDDEDİLİR — "0 noktalı yayın" tablette boş haritayı gerçek sanardı.
 *
 * @param {unknown} payload
 * @param {{now?:() => number}} [options]
 * @returns {{ok:boolean, reason:string|null, snapshot:object|null}}
 */
export function sanitiseSnapshot(payload, { now = () => Date.now() } = {}) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, reason: "yayın gövdesi boş", snapshot: null };
  }
  const raw = Array.isArray(payload.points) ? payload.points : [];
  const points = [];
  for (const item of raw) {
    const x = finite(item?.x);
    const y = finite(item?.y);
    const magnetic = finite(item?.magnetic);
    if (x === null || y === null || magnetic === null) continue;
    const mag = sanitiseMag(item?.mag);
    points.push({ x, y, magnetic, ...(mag ? { mag } : {}) });
  }
  if (points.length === 0) {
    return { ok: false, reason: "yayında okunabilir ölçüm noktası yok", snapshot: null };
  }
  const kept = points.slice(-RELAY_MAX_POINTS);
  const at = finite(payload.at);
  return {
    ok: true,
    reason: null,
    snapshot: {
      at: at === null ? Number(now()) : at,
      receivedAt: Number(now()),
      // Metre iddiası masaüstünün konum kapısından gelir; taşınırken DEĞİŞMEZ.
      unit: payload.unit === "m" ? "m" : null,
      positionNote: String(payload.positionNote || "").slice(0, 300),
      // Teşhis satırı ve kayıt künyesi: tablet monitörü/prob yönelimi ve kayıt
      // satırı bunları okur (masaüstünün çözdüğü satır — ikinci ayrıştırıcı yok).
      row: sanitiseRow(payload.row),
      record: sanitiseRecord(payload.record),
      points: kept,
      dropped: points.length - kept.length,
    },
  };
}

/**
 * HTTP isteğini karara çevirir (saf; sunucu yalnız bunu çağırır).
 *
 * @param {{method?:string, url?:string, remoteAddress?:string, body?:string,
 *   store:{snapshot:object|null, commands?:Array}, now?:() => number}} input
 * @returns {{status:number, headers:object, body:string}}
 */
/**
 * SAYFA YOLU — tarayıcının açabileceği TEK yol listesi (`/` = tam VOTEX arayüzü).
 *
 * Neden: lite paketi bırakıldı; tablette yalnız AETHON düğümü + tarayıcı kalıyor,
 * yani tarayıcının sayfayı bir yerden alması gerekiyor. Sayfa `dist`ten sunulur:
 * `/` ve `/tablet.html` sayfa, `/assets/<ad>` varlık. Liste SABİT: yol geçişi
 * (`..`, kodlanmış `%2e%2e`) bu kalıba hiç uymaz.
 */
export const RELAY_ASSET_PATH = /^\/assets\/[A-Za-z0-9._-]+$/;

/** Sayfa yolları: `/` ve `/index.html` → TAM VOTEX arayüzü (ayrı tablet sayfası YOK). */
export const RELAY_PAGE_PATHS = Object.freeze(["/", "/index.html"]);

/**
 * `dist` kökündeki tek tek dosyalar (index.html bunlara mutlak yol ile bağlanır).
 * Liste SABİT: dizin geçişi kalıba uymaz.
 */
export const RELAY_ROOT_FILES = Object.freeze(["/votex-logo.webp", "/votex-logo.png"]);

/**
 * SIKIŞTIRMA EŞİĞİ — bu boyutun altında gzip başlık yükü kazancı yer.
 * (Köprü metin/JSON'u sıkıştırır: tablet Wi-Fi'sinde inen bayt sayısı düşer.)
 */
export const RELAY_GZIP_MIN_BYTES = 1024;

/** Metin/JSON/SVG sıkıştırılabilir; PNG/JPEG gibi sıkıştırılmış ikililer DEĞİL. */
export function isCompressibleType(type) {
  const t = String(type || "").toLowerCase();
  return t.startsWith("text/") || t.startsWith("application/json") || t.startsWith("image/svg");
}

/** Bu yanıt gzip'lenmeli mi? (istemci kabul ediyor + eşik üstü + metin) */
export function shouldGzip({ type, bytes, acceptEncoding } = {}) {
  if (!isCompressibleType(type)) return false;
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < RELAY_GZIP_MIN_BYTES) return false;
  return /\bgzip\b/.test(String(acceptEncoding || "").toLowerCase());
}

/**
 * Önbellek politikası: içerik karması taşıyan varlıklar SINIRSIZ, sayfa `no-store`
 * (yeni derleme hemen görünsün), kök dosyalar (logo) kısa süre.
 *
 * DİNAMİK UÇLAR `no-store` (0.4.785'te gerçek tarayıcıda ölçüldü):
 * `/snapshot` `public, max-age=86400` dönüyordu — tablet ilk yanıtı bir GÜN
 * önbelleğe alıp yeni ölçümleri hiç görmedi (canlı harita donuyordu; 3 321
 * nokta iki kez basıldı, satırlar aynı konumda kaldı). Ölçüm hattı (snapshot,
 * pair/pairing, command/commands, publish) asla önbelleklenmez.
 */
export function relayCacheControl(pathname) {
  const p = String(pathname || "");
  if (p === "/" || p === "/index.html") return "no-store";
  if (
    p === "/snapshot"
    || p === "/publish"
    || p === "/command"
    || p === "/commands"
    || p === "/pair"
    || p.startsWith("/pairing")
  ) {
    return "no-store";
  }
  if (p.startsWith("/assets/")) return "public, max-age=31536000, immutable";
  return "public, max-age=86400";
}

/**
 * Yanıt gövdesini (gerekirse) sıkıştırır — sunucu bunu TEK yerde çağırır.
 * @returns {{body:Buffer, headers:object}}
 */
export function encodeRelayBody({ acceptEncoding = "", type = "", body } = {}) {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ""), "utf8");
  if (!shouldGzip({ type, bytes: raw.length, acceptEncoding })) return { body: raw, headers: {} };
  return {
    body: zlib.gzipSync(raw),
    headers: { "Content-Encoding": "gzip", Vary: "Accept-Encoding" },
  };
}

/** Dosya uzantısı → içerik tipi (sayfa/varlık; bilinmeyen ikili olarak gider). */
export function relayAssetType(filePath) {
  // Uzantı ELDE hesaplanır: `node:path` tarayıcı paketinde dışlanıyor.
  const text = String(filePath || "");
  const dot = text.lastIndexOf(".");
  const ext = dot > text.lastIndexOf("/") ? text.slice(dot).toLowerCase() : "";
  if (ext === ".html" || ext === ".htm") return "text/html; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json" || ext === ".map") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

export function handleRelayRequest({
  method = "GET",
  url = "/",
  remoteAddress = "",
  headers = {},
  body = "",
  store,
  readPage = null,
  now = () => Date.now(),
} = {}) {
  const path = String(url || "/").split("?")[0];
  const loopback = isLoopback(remoteAddress);
  const paired = pairingTokenValid(store?.pairing, relayTokenFromHeaders(headers));
  const requirePairing = () => {
    if (loopback || paired) return null;
    return {
      status: 401,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: false, reason: "eşleşme gerekli — masaüstündeki PIN ile eşleştirin", pairingRequired: true }),
    };
  };
  if (method === "OPTIONS") return { status: 204, headers: JSON_HEADERS, body: "" };
  // SAYFA: `/` tam arayüzü verir; sayfa yoksa aşağıdaki JSON kök bilgisi.
  if (
    typeof readPage === "function" &&
    method === "GET" &&
    (RELAY_PAGE_PATHS.includes(path) || RELAY_ROOT_FILES.includes(path) || RELAY_ASSET_PATH.test(path))
  ) {
    let page = null;
    try {
      page = readPage(path);
    } catch {
      page = null;
    }
    if (page && page.body !== undefined && page.body !== null && page.body !== "") {
      return {
        status: 200,
        headers: {
          ...JSON_HEADERS,
          "Content-Type": page.type || relayAssetType(path),
          "Cache-Control": relayCacheControl(path),
        },
        body: page.body,
      };
    }
  }
  if (path === RELAY_PAIRING_PATH && method === "GET") {
    if (!loopback) {
      return { status: 403, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "eşleştirme bilgisi yalnız masaüstünden okunur" }) };
    }
    return { status: 200, headers: JSON_HEADERS, body: JSON.stringify({ ok: true, ...pairingInfo(store?.pairing) }) };
  }
  // MASAÜSTÜ EŞLEŞME YÖNETİMİ: yalnız geri döngü. PIN yenileme cihazlara
  // dokunmaz; tek cihaz iptali yalnız o token'ı düşürür.
  if (path === RELAY_PAIRING_REFRESH_PATH && method === "POST") {
    if (!loopback) {
      return { status: 403, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "eşleştirme yönetimi yalnız masaüstünden yapılır" }) };
    }
    if (!store?.pairing) {
      return { status: 503, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "eşleştirme kapalı" }) };
    }
    refreshPairingPin(store.pairing, { now, randomBytes: store.randomBytes });
    return { status: 200, headers: JSON_HEADERS, body: JSON.stringify({ ok: true, ...pairingInfo(store.pairing) }) };
  }
  if (path === RELAY_PAIRING_REVOKE_PATH && method === "POST") {
    if (!loopback) {
      return { status: 403, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "eşleştirme yönetimi yalnız masaüstünden yapılır" }) };
    }
    let parsed = null;
    try {
      parsed = JSON.parse(String(body || ""));
    } catch {
      return { status: 400, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "gövde JSON değil" }) };
    }
    const id = String(parsed?.id || "").trim();
    if (!id) {
      return { status: 422, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "cihaz kimliği yok" }) };
    }
    if (!revokePairingDevice(store?.pairing, id)) {
      return { status: 404, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "cihaz bulunamadı" }) };
    }
    return { status: 200, headers: JSON_HEADERS, body: JSON.stringify({ ok: true, revoked: id, ...pairingInfo(store.pairing) }) };
  }
  if (path === RELAY_PAIR_PATH && method === "POST") {
    let parsed = null;
    try {
      parsed = JSON.parse(String(body || ""));
    } catch {
      return { status: 400, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "gövde JSON değil" }) };
    }
    const result = pairWithPin(store?.pairing, parsed?.pin, { now, randomBytes: store?.randomBytes });
    if (!result.ok) {
      return { status: result.retryAfterMs ? 429 : 401, headers: JSON_HEADERS, body: JSON.stringify(result) };
    }
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: true, token: result.token, paired: pairingInfo(store?.pairing).paired }),
    };
  }
  if (path === "/snapshot" && method === "GET") {
    const denied = requirePairing();
    if (denied) return denied;
    const snapshot = store?.snapshot || null;
    // GERÇEK YAŞ: sunucu, son yayının ALINDIĞI andan bu yanıtın üretildiği ana
    // kadar geçen süreyi kendi saatinde hesaplar. İstemci saatine güvenilmez
    // (masaüstü ile tablet saati kayabilir); böylece yayın durduğunda `ageMs`
    // her yoklamada BÜYÜR, eski anlık görüntü "taze" görünmez.
    const ageMs = snapshot
      ? Math.max(0, Number(now()) - Number(snapshot.receivedAt ?? now()))
      : null;
    const revision = Number.isFinite(Number(store?.revision))
      ? Number(store.revision)
      : (Number(snapshot?.revision) || 0);
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify(
        snapshot
          ? { ...snapshot, revision, ageMs }
          : { at: null, points: [], unit: null, positionNote: "", row: null, record: null, revision, ageMs: null, empty: true },
      ),
    };
  }
  if (path === "/publish" && method === "POST") {
    if (!isLoopback(remoteAddress)) {
      return {
        status: 403,
        headers: JSON_HEADERS,
        body: JSON.stringify({ ok: false, reason: "yayın yalnız masaüstünden (geri döngü) kabul edilir" }),
      };
    }
    let parsed = null;
    try {
      parsed = JSON.parse(String(body || ""));
    } catch {
      return { status: 400, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "gövde JSON değil" }) };
    }
    // `receivedAt` SUNUCUNUN saatinden yazılır; `/snapshot` yaşı buradan
    // hesaplanır. Aynı yayın tekrar tekrar okunsa da yaş sıfırlanmaz.
    const result = sanitiseSnapshot(parsed, { now });
    if (!result.ok) {
      return { status: 422, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: result.reason }) };
    }
    const revision = (Number(store?.revision) || 0) + 1;
    result.snapshot.revision = revision;
    if (store) {
      store.snapshot = result.snapshot;
      store.revision = revision;
    }
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: true, points: result.snapshot.points.length, dropped: result.snapshot.dropped, revision }),
    };
  }
  // TABLET → MASAÜSTÜ: komut kuyruğu. Ağdan gelir (operatör tablette basar),
  // masaüstü geri döngüden TÜKETİR; eylem listesi sabittir.
  if (path === "/command" && method === "POST") {
    const denied = requirePairing();
    if (denied) return denied;
    let parsed = null;
    try {
      parsed = JSON.parse(String(body || ""));
    } catch {
      return { status: 400, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "gövde JSON değil" }) };
    }
    const action = String(parsed?.action || "").trim();
    if (!RELAY_COMMAND_ACTIONS.includes(action)) {
      return {
        status: 422,
        headers: JSON_HEADERS,
        body: JSON.stringify({ ok: false, reason: `bilinmeyen komut: ${action || "(boş)"}`, allowed: RELAY_COMMAND_ACTIONS }),
      };
    }
    const queue = Array.isArray(store?.commands) ? store.commands : [];
    const stamp = Number(now());
    queue.push({ id: `${stamp}-${queue.length}`, action, at: stamp });
    while (queue.length > RELAY_MAX_COMMANDS) queue.shift();
    if (store) store.commands = queue;
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: true, action, queued: queue.length }),
    };
  }
  if (path === "/commands" && method === "GET") {
    if (!isLoopback(remoteAddress)) {
      return {
        status: 403,
        headers: JSON_HEADERS,
        body: JSON.stringify({ ok: false, reason: "komutlar yalnız masaüstünden (geri döngü) okunur" }),
      };
    }
    const list = Array.isArray(store?.commands) ? store.commands.slice() : [];
    if (store) store.commands = [];
    return { status: 200, headers: JSON_HEADERS, body: JSON.stringify({ ok: true, commands: list }) };
  }
  if ((path === "/" || path === "/info") && method === "GET") {
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ok: true,
        role: "Votex canlı yayın köprüsü",
        page: "GET / (TAM VOTEX arayüzü, dist/index.html)",
        write: "POST /publish (yalnız geri döngü)",
        read: "GET /snapshot (eşleşmiş cihaz; geri döngü serbest)",
        command: "POST /command (eşleşmiş cihaz: kayıt başlat/durdur) · GET /commands (yalnız geri döngü)",
        pair: "POST /pair (PIN ile token) · GET /pairing (yalnız geri döngü)",
        points: store?.snapshot?.points?.length || 0,
        queued: Array.isArray(store?.commands) ? store.commands.length : 0,
      }),
    };
  }
  return { status: 404, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "yol yok" }) };
}

/**
 * Sunucuyu kur (dinlemeye BAŞLAMAZ — çağıran `listen` eder).
 * @param {{port?:number, host?:string, now?:() => number}} [options]
 */
/**
 * `dist`ten okuma: yalnız izinli yollar (`/` + `/index.html` tam arayüz,
 * `/assets/<ad>`, kök dosyalar).
 * Dönen gövde Buffer'dır; yol `dist` DIŞINA çıkamaz.
 */
export function relayDistReader(distDir) {
  if (!distDir) return null;
  const base = path.resolve(distDir);
  return (pathname) => {
    // DİKKAT: yerel ad `requestPath` — `path` yazarsan `node:path` modülünü
    // gölgeler ve `path.resolve` çağrısı patlar (0.4.554'te ölçüldü: sayfa
    // yerine JSON dönüyordu, hata sessizce yutuluyordu).
    const requestPath = String(pathname || "");
    let rel = "";
    // `/` → TAM VOTEX arayüzü (canlı 3D + analiz). Ayrı hafif tablet sayfası
    // KALDIRILDI: `/tablet.html` artık 404.
    if (requestPath === "/" || requestPath === "/index.html") rel = "index.html";
    else if (RELAY_ASSET_PATH.test(requestPath)) rel = requestPath.slice(1);
    else if (RELAY_ROOT_FILES.includes(requestPath)) rel = requestPath.slice(1);
    else return null;
    const full = path.resolve(base, rel);
    if (full !== base && !full.startsWith(base + path.sep)) return null;
    try {
      return { body: fs.readFileSync(full), type: relayAssetType(rel) };
    } catch {
      return null;
    }
  };
}

export function createRelayServer({ port = RELAY_PORT, host = "0.0.0.0", distDir = null, now = () => Date.now(), randomBytes = secureRandomBytes } = {}) {
  const store = { snapshot: null, commands: [], revision: 0, pairing: createPairing({ randomBytes, now }), randomBytes };
  const readPage = relayDistReader(distDir);
  const server = http.createServer((req, res) => {
    let body = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > RELAY_MAX_BODY_BYTES) {
        res.writeHead(413, JSON_HEADERS);
        res.end(JSON.stringify({ ok: false, reason: "gövde çok büyük" }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on("end", () => {
      if (res.writableEnded) return;
      const out = handleRelayRequest({
        method: req.method,
        url: req.url,
        remoteAddress: req.socket?.remoteAddress || "",
        headers: req.headers || {},
        body,
        store,
        readPage,
        now,
      });
      // SIKIŞTIRMA (ölçüldü: açılışta inen metin ~2,6 MB → gzip ile ~0,7 MB).
      // Önbellek YOK: `/snapshot` her saniye değişir, bayat gzip dönmemeli.
      const encoded = encodeRelayBody({
        acceptEncoding: req.headers?.["accept-encoding"] || "",
        type: out.headers?.["Content-Type"] || "",
        body: out.body,
      });
      res.writeHead(out.status, { ...out.headers, ...encoded.headers });
      res.end(encoded.body);
    });
  });
  return { server, store, port, host, now };
}

const invokedDirectly = (() => {
  try {
    return process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, "/")}`).href;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  const distDir = path.resolve(process.cwd(), "dist");
  const { server, store, port } = createRelayServer({
    port: Number(process.env.VOTEX_RELAY_PORT) || RELAY_PORT,
    distDir,
  });
  console.log(`  eşleştirme PIN: ${store.pairing.pin} (masaüstü: SİSTEM → Tablet bağlantısı)`);
  server.listen(port, "0.0.0.0", () => {
    console.log(`Votex canlı yayın köprüsü — port ${port}`);
    console.log("  yazma: POST /publish (yalnız bu bilgisayar)");
    console.log("  okuma: GET /snapshot (eşleşmiş tablet; PIN: yukarıda)");
    console.log("  komut: POST /command (eşleşmiş tablet: kayıt başlat/durdur) → masaüstü /commands ile alır");
    console.log(`  arayüz: tarayıcıda http://<PC-LAN-IP>:${port}/ açılır (TAM VOTEX arayüzü · canlı 3D + analiz)`);
    console.log(`  köprü okuma: http://<PC-LAN-IP>:${port}/snapshot`);
  });
  setInterval(() => {
    const count = store.snapshot?.points?.length || 0;
    const queued = Array.isArray(store.commands) ? store.commands.length : 0;
    if (count) console.log(`  yayın: ${count} nokta · ${new Date().toLocaleTimeString("tr-TR")}${queued ? ` · ${queued} komut bekliyor` : ""}`);
  }, 5000).unref?.();
}
