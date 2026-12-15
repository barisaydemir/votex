/**
 * internetLocation.js — BİLGİSAYARIN İNTERNET KONUMU (saf, DOM'suz).
 *
 * Neden ayrı modül: `konum/channelPosition` CİHAZIN kanallarından göreli iz
 * üretir; bu modül ise **bilgisayarın kendisinin** konumunu internetten alır.
 * Masaüstünde GPS alıcısı ve pusula YOKTUR; bu yüzden:
 *
 *   - konum: IP tabanlı servisler (anahtarsız, HTTPS) veya tarayıcı/OS konumu,
 *   - yön: hedefe kerteriz, hareket yönü (ardışık iki konum) ya da tarayıcının
 *     bildirdiği `coords.heading`.
 *
 * DÜRÜSTLÜK KAPILARI (hepsi yazılı):
 *   1. IP konumu ŞEHİR DÜZEYİDİR; "GPS doğruluğu" iddia edilmez. Ölçülen
 *      doğruluk yalnız tarayıcı konumunda (`coords.accuracy`) vardır.
 *   2. Yön, pusula ölçümü DEĞİLDİR: kaynağı (`hedef` · `hareket` · `sensör`)
 *      her satırda yazılır; kaynak yoksa açı UYDURULMAZ (`deg:null`).
 *   3. Hareket yönü yalnız İKİ TARAFI DA cihaz kaynaklı (aynı sağlayıcı) ve
 *      aralarındaki yer değiştirme `COURSE_MIN_MOVE_M` üstünde olan
 *      düzeltmelerden hesaplanır. IP konumu şehir düzeyidir: iki IP düzeltmesi
 *      arasındaki "hareket" servis değişimi/IP yeniden atamasıdır, yön değil —
 *      karışık kaynakta açı UYDURULMAZ ("ölçülmedi" yazılır).
 *   4. Ağ isteği yalnız operatör "Konumu bul" dediğinde (ya da kayıtlı otomatik
 *      aralık AÇIKSA) yapılır; açılışta kendiliğinden istek atılmaz.
 *   5. MASAÜSTÜ WebView tarayıcı konumu iznini İSTEYEMEZ: `getCurrentPosition`
 *      izin istemi göstermez, sessizce reddeder (kod 1) ya da hiç yanıt vermez.
 *      Bu yüzden (a) `navigator.permissions` durumu ÖNCEDEN okunur (izin
 *      uydurulmaz; API yoksa "bilinmiyor"), (b) masaüstünde `denied`/`prompt`
 *      görülürse istek HİÇ başlatılmaz (izin istenemez — IP konumunu kullan;
 *      panel notu aynı cümleyi taşır), (c) öteki hâllerde yanıt gelmezse sınırlı
 *      beklenir (`guardMs`).
 *   6. Tarayıcı düzeltmesinin yaşı `position.timestamp`ten okunur; önbellekten
 *      gelen konum "az önce" diye YAZILMAZ (ESKİ kapısı gerçek yaşı görür).
 *      Zaman damgası sonlu/pozitif/gelecekte değilse "şimdi"ye düşülür. Elle
 *      "Konumu bul" önbelleğe izin vermez (`maximumAge: 0`), otomatik tur
 *      önbelleği kullanır (`NET_DEVICE_CACHE_MAX_AGE_MS`).
 *
 * Jeodezi TEK kaynaktan gelir: `viewer/gpsTransform.greatCircle` (haversine +
 * kerteriz); burada ikinci bir mesafe/kerteriz formülü YOK. DMS biçimi de
 * `gpsTransform.toDMS`ten okunur.
 */

import { greatCircle, toDMS } from "../viewer/gpsTransform.js";

/** Modül sürümü — çıktı alanlarının anlamı bununla eşlenir. */
export const NET_LOCATION_VERSION = 1;

/**
 * DEPO ŞEMA SÜRÜMÜ — kayıt biçimi değişirse ARTIR (tek kaynak).
 * v1 → v2: `settings.manual` (operatör girdisi) ve sürüm alanı eklendi.
 * Eski kayıt okuma yolunda `migrateState` ile taşınır — SİLİNMEZ.
 */
export const NET_STATE_VERSION = 2;

/** Ayar + son konum kaydı (localStorage; arayüz tercihi, ölçüm değil). */
export const NET_STATE_STORAGE_KEY = "votex-net-konum-v1";

/** Tek servis isteği için üst sınır (ms). */
export const NET_FETCH_TIMEOUT_MS = 8000;

/** Masaüstü WebView'de tarayıcı konumu yanıt vermezse fazladan beklenen (ms). */
export const NET_DEVICE_GUARD_MS = 1500;

/** İzin sorgusu için üst sınır (ms) — izni uydurmaz, "bilinmiyor" der. */
export const NET_PERMISSION_TIMEOUT_MS = 1000;

/** Tarayıcı önbelleğinden kabul edilen en eski düzeltme (ms) — otomatik tur. */
export const NET_DEVICE_CACHE_MAX_AGE_MS = 60 * 1000;

/** Hareket yönü reddi: iki ölçüm de cihaz kaynaklı olmalı (tek cümle). */
export const NET_COURSE_MIXED_SOURCE_REASON =
  "ölçülmedi — hareket yönü için iki ölçüm de cihaz kaynaklı (aynı sağlayıcı) olmalı";

/** Masaüstü WebView'de izin uygulamanın istemine bağlıdır (tek kaynak). */
export const NET_DESKTOP_PERMISSION_NOTE =
  "masaüstü WebView'de tarayıcı konumu izni uygulamanın kendi istemine bağlıdır — istem yanıtsızsa IP konumunu kullanın (şehir düzeyi)";

/** Masaüstünde uygulama istemi için bekleme süresi (ms) — 90 s'lik tarayıcı
 *  zaman aşımından önce panelin kendi sınırıdır; operatör yanıtlayınca biter. */
export const NET_DESKTOP_PROMPT_WAIT_MS = 60_000;

/** Bu yaştan eski konum "ESKİ" sayılır (gösterim; ölçüm değil). */
export const NET_FIX_MAX_AGE_MS = 10 * 60 * 1000;

/** Hareket yönü için asgari yer değiştirme (m) — altında açı üretilmez. */
export const COURSE_MIN_MOVE_M = 15;

/** Konum kaynağı seçenekleri — `index.html` bu listeyle birebir (test kilitler). */
export const NET_SOURCES = Object.freeze([
  { id: "ip", label: "Ağ (IP)" },
  { id: "device", label: "Tarayıcı/OS konumu" },
  { id: "manual", label: "Elle girdi" },
  { id: "auto", label: "Otomatik (önce tarayıcı, sonra IP)" },
]);

export const NET_SOURCE_IDS = Object.freeze(NET_SOURCES.map((item) => item.id));

/** Otomatik yenileme aralıkları (saniye; 0 = kapalı). */
export const NET_INTERVALS = Object.freeze([
  { sec: 0, label: "Kapalı" },
  { sec: 60, label: "1 dk" },
  { sec: 300, label: "5 dk" },
  { sec: 900, label: "15 dk" },
]);

export const NET_INTERVAL_SECONDS = Object.freeze(NET_INTERVALS.map((item) => item.sec));

/** Koordinat biçimi. */
export const NET_FORMATS = Object.freeze([
  { id: "decimal", label: "Ondalık" },
  { id: "dms", label: "DMS" },
]);

export const NET_FORMAT_IDS = Object.freeze(NET_FORMATS.map((item) => item.id));

/** Varsayılan ayarlar — kaynak IP: masaüstünde izin istemi yok, en güvenilir yol. */
export const NET_DEFAULT_SETTINGS = Object.freeze({
  source: "ip",
  intervalSec: 0,
  format: "decimal",
  target: null,
  manual: null,
});

/** Sınır cümleleri — panel kendi cümlesini kurmaz (tek kaynak). */
export const NET_IP_LIMIT_NOTE =
  "IP konumu şehir düzeyidir; GPS doğruluğu iddiası yok";
export const NET_PRIVACY_NOTE =
  "konum yalnız istendiğinde sorgulanır; IP adresi servise gider";
export const NET_NO_COMPASS_NOTE =
  "bilgisayarda pusula yok — yön hedeften/hareketten hesaplanır";

/** Elle girilen koordinat DOĞRULANMAMIŞ operatör girdisidir (her satırda yazar). */
export const NET_MANUAL_NOT_VERIFIED = "operatör girdisi — doğrulanmadı";

/** Ağ yokken istek HİÇ başlatılmaz: zaman aşımları beklenmez. */
export const NET_OFFLINE_REASON = "ağ yok — çevrimdışı: IP konumu alınamaz";

/** Otomatik tur bu sayıda üst üste hatadan sonra durur. */
export const NET_AUTO_STOP_AFTER_FAILURES = 3;

/** Bölge dairesi ÖLÇEKLİ DEĞİL — sembolik gösterge (dürüstlük kuralı). */
export const NET_AREA_SYMBOL_NOTE = "daire = bölge göstergesi, ölçekli değil";

/** Sembolik yarıçaplar (SVG px): şehir düzeyi ve doğrulanmamış elle girdi. */
const NET_CITY_AREA_RADIUS = 30;
const NET_MANUAL_AREA_RADIUS = 30;

/** Otomatik tur durduğunda durum satırı bunu söyler (tek kaynak). */
export function netAutoStopStatus(count) {
  const n = Number(count);
  return `${Number.isFinite(n) && n > 0 ? n : NET_AUTO_STOP_AFTER_FAILURES} kez denendi, durduruldu — elle yenileyin`;
}

/** 8 yönlü gül (kerteriz adı) — harita çerçevesinin K/D/G/B listesinden AYRIDIR. */
export const NET_COMPASS_POINTS = Object.freeze([
  { deg: 0, short: "K", name: "kuzey" },
  { deg: 45, short: "KD", name: "kuzeydoğu" },
  { deg: 90, short: "D", name: "doğu" },
  { deg: 135, short: "GD", name: "güneydoğu" },
  { deg: 180, short: "G", name: "güney" },
  { deg: 225, short: "GB", name: "güneybatı" },
  { deg: 270, short: "B", name: "batı" },
  { deg: 315, short: "KB", name: "kuzeybatı" },
]);

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const text = (value) => (typeof value === "string" ? value.trim() : "");

/** Enlem/boylam aralığı — geçersiz konum "konum" sayılmaz. */
export function validLatLon(lat, lon) {
  const la = finite(lat);
  const lo = finite(lon);
  if (la === null || lo === null) return null;
  if (la < -90 || la > 90 || lo < -180 || lo > 180) return null;
  return { lat: la, lon: lo };
}

/** Yer adı: şehir · bölge · ülke (boş parçalar atlanır). */
function placeText(city, region, country) {
  return [text(city), text(region), text(country)].filter(Boolean).join(", ");
}

function fixFrom(provider, payload) {
  const point = validLatLon(payload?.lat, payload?.lon);
  if (!point) return null;
  return { ...point, provider, place: text(payload?.place) };
}

/** ipwho.is yanıtı: `{success, latitude, longitude, city, region, country}`. */
function parseIpWho(payload) {
  if (!payload || payload.success === false) {
    return { ok: false, reason: text(payload?.message) || "yanıt başarısız" };
  }
  const fix = fixFrom("ipwho.is", {
    lat: payload.latitude,
    lon: payload.longitude,
    place: placeText(payload.city, payload.region, payload.country),
  });
  return fix ? { ok: true, ...fix } : { ok: false, reason: "geçersiz koordinat" };
}

/** geojs.io yanıtı: sayılar DİZGE gelir (`"41.0"`). */
function parseGeojs(payload) {
  if (!payload || payload.error) {
    return { ok: false, reason: text(payload?.error) || "yanıt başarısız" };
  }
  const fix = fixFrom("geojs.io", {
    lat: payload.latitude,
    lon: payload.longitude,
    place: placeText(payload.city, payload.region, payload.country),
  });
  return fix ? { ok: true, ...fix } : { ok: false, reason: "geçersiz koordinat" };
}

/** ipapi.co yanıtı: hata gövdesi `{error:true, reason}`. */
function parseIpapi(payload) {
  if (!payload || payload.error) {
    return { ok: false, reason: text(payload?.reason) || "yanıt başarısız" };
  }
  const fix = fixFrom("ipapi.co", {
    lat: payload.latitude,
    lon: payload.longitude,
    place: placeText(payload.city, payload.region, payload.country_name),
  });
  return fix ? { ok: true, ...fix } : { ok: false, reason: "geçersiz koordinat" };
}

/**
 * Anahtarsız, CORS'lu HTTPS servisler — sıra yedek sırasıdır.
 * (Liste testte kilitli: servis adı/URL değişirse test kırmızı yanar.)
 */
export const NET_PROVIDERS = Object.freeze([
  { id: "ipwho.is", url: "https://ipwho.is/", parse: parseIpWho },
  { id: "geojs.io", url: "https://get.geojs.io/v1/ip/geo.json", parse: parseGeojs },
  { id: "ipapi.co", url: "https://ipapi.co/json/", parse: parseIpapi },
]);

/**
 * Servis yanıtını konuma çevir (saf; ağ yok).
 * @param {string} providerId
 * @param {object} payload
 * @returns {{ok:true, lat:number, lon:number, place:string, provider:string}
 *   | {ok:false, reason:string}}
 */
export function parseProviderPayload(providerId, payload) {
  const provider = NET_PROVIDERS.find((item) => item.id === providerId);
  if (!provider) return { ok: false, reason: `bilinmeyen servis: ${providerId}` };
  return provider.parse(payload);
}

/**
 * IP tabanlı konumu sırayla servislerden dene (ilk başarılı yanıt kazanır).
 *
 * @param {{fetchImpl?:Function, providers?:Array, timeoutMs?:number,
 *   now?:()=>number}} [options]
 * @returns {Promise<{ok:true, lat:number, lon:number, place:string,
 *   provider:string, source:"ip", at:number, accuracyM:null, headingDeg:null}
 *   | {ok:false, reason:string, attempts:Array<{provider:string, reason:string}>}>}
 */
export async function fetchInternetLocation({
  fetchImpl = globalThis.fetch,
  providers = NET_PROVIDERS,
  timeoutMs = NET_FETCH_TIMEOUT_MS,
  now = Date.now,
  online = globalThis.navigator?.onLine !== false,
} = {}) {
  // Ağ yokken servis sırasını DENEME: 3 × 8 s beklemek yerine anında dürüst
  // sebep döner (hiçbir istek başlatılmaz).
  if (online === false) {
    return { ok: false, offline: true, reason: NET_OFFLINE_REASON, attempts: [] };
  }
  if (typeof fetchImpl !== "function") {
    return { ok: false, reason: "ağ isteği yapılamıyor (fetch yok)", attempts: [] };
  }
  const list = Array.isArray(providers) && providers.length ? providers : NET_PROVIDERS;
  const attempts = [];
  for (const provider of list) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => {
        try {
          controller.abort();
        } catch {
          /* iptal desteklenmiyorsa istek zaman aşımıyla biter */
        }
      }, Math.max(1000, Number(timeoutMs) || NET_FETCH_TIMEOUT_MS))
      : null;
    try {
      const response = await fetchImpl(provider.url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller?.signal,
      });
      if (!response || response.ok === false) {
        throw new Error(`HTTP ${response?.status ?? "?"}`);
      }
      const payload = await response.json();
      const parsed = provider.parse(payload);
      if (parsed.ok) {
        return {
          ok: true,
          lat: parsed.lat,
          lon: parsed.lon,
          place: parsed.place,
          provider: parsed.provider,
          source: "ip",
          at: now(),
          accuracyM: null,
          headingDeg: null,
        };
      }
      attempts.push({ provider: provider.id, reason: parsed.reason });
    } catch (error) {
      const reason = error?.name === "AbortError"
        ? "zaman aşımı"
        : text(error?.message) || "istek başarısız";
      attempts.push({ provider: provider.id, reason });
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }
  return {
    ok: false,
    reason: `konum alınamadı — ${attempts.length} servis yanıt vermedi`,
    attempts,
  };
}

/**
 * Tarayıcı konumu hata kodları → Türkçe sebep (uydurma yok).
 * Kod 1 BURADA yok: izin reddinin metni masaüstüne göre `deniedReasonText`te.
 */
function geolocationReason(error) {
  const code = Number(error?.code);
  if (code === 2) return "konum sağlayıcı yanıt vermedi";
  if (code === 3) return "tarayıcı konumu zaman aşımı";
  return text(error?.message) || "tarayıcı konumu alınamadı";
}

/** İzin reddi metni — masaüstü WebView istemi gösteremez (tek kaynak). */
function deniedReasonText(desktop) {
  return `tarayıcı konumu izni verilmedi — ${desktop
    ? "uygulamanın isteminde engellendi; IP konumunu kullanın (şehir düzeyi)"
    : "tarayıcı izin istemi gösterdi"}`;
}

/** Permissions API'nin bildiği üç durum — dışı "bilinmiyor" sayılır. */
const PERMISSION_STATES = Object.freeze(["granted", "denied", "prompt"]);

/**
 * Tarayıcı konum izni durumu (Permissions API varsa) — "izin verildi" UYDURULMAZ:
 * API yoksa, sorgu hata verirse ya da yanıt gelmezse `unknown` döner.
 *
 * @param {{permissions?:object|null, timeoutMs?:number}} [options]
 * @returns {Promise<{state:"granted"|"denied"|"prompt"|"unknown",
 *   reason:string|null}>}
 */
export async function browserPermissionState({
  permissions = globalThis.navigator?.permissions,
  timeoutMs = NET_PERMISSION_TIMEOUT_MS,
} = {}) {
  const query = permissions?.query;
  if (typeof query !== "function") {
    return { state: "unknown", reason: "izin sorgusu yok" };
  }
  const waitMs = Math.max(100, Number(timeoutMs) || NET_PERMISSION_TIMEOUT_MS);
  let timer = null;
  // Sessiz kalan sorgu yarışı kaybeder: panel bu yüzden beklemede kalmaz.
  const silence = new Promise((resolve) => {
    timer = setTimeout(
      () => resolve({ state: "unknown", reason: "izin sorgusu yanıt vermedi" }),
      waitMs,
    );
  });
  try {
    const status = await Promise.race([
      Promise.resolve().then(() => query.call(permissions, { name: "geolocation" })),
      silence,
    ]);
    const state = PERMISSION_STATES.includes(status?.state) ? status.state : "unknown";
    return { state, reason: text(status?.reason) || null };
  } catch (error) {
    return { state: "unknown", reason: text(error?.message) || "izin sorgulanamadı" };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Tarayıcı düzeltmesinin GERÇEK zamanı: `position.timestamp` sonlu, pozitif ve
 * gelecekte değilse o; aksi hâlde "şimdi". Böylece önbellekten gelen konum
 * "az önce" diye yazılmaz ve yaş/ESKİ kapısı gerçek yaşı görür.
 */
function fixTimestamp(value, nowMs) {
  const ts = finite(value);
  const current = finite(nowMs) ?? Date.now();
  return ts !== null && ts > 0 && ts <= current ? ts : current;
}

/**
 * Tarayıcı/OS konumu (varsa). Masaüstü WebView'de izin UYGULAMANIN istemindedir
 * (#1): `prompt` durumunda istek BAŞLATILIR — Rust `PermissionRequested` köprüsü
 * tarayıcı istemini bastırır ve uygulamanın istemi karar verene kadar isteği
 * askıda tutar. `denied` ise hiç başlatılmaz; yanıt gelmezse sınırlı beklenir ve
 * çağıran IP yoluna düşebilir (`source:"auto"`).
 *
 * `maximumAgeMs` tarayıcının önbelleğini sınırlar: otomatik tur önbelleği
 * kullanır, elle arama (`0`) "şimdi" ister. Düzeltmenin `at` alanı yine
 * `position.timestamp`ten gelir — önbellek kullanılsa da yaş doğru yazılır.
 *
 * @param {{geolocation?:object|null, permissions?:object|null,
 *   timeoutMs?:number, guardMs?:number, desktop?:boolean,
 *   maximumAgeMs?:number, now?:()=>number}} [options]
 * @returns {Promise<object>} başarıda IP yoluyla AYNI konum biçimi
 */
export async function browserLocation({
  geolocation = globalThis.navigator?.geolocation,
  permissions = globalThis.navigator?.permissions,
  timeoutMs = NET_FETCH_TIMEOUT_MS,
  guardMs = null,
  desktop = false,
  maximumAgeMs = NET_DEVICE_CACHE_MAX_AGE_MS,
  now = Date.now,
} = {}) {
  if (!geolocation || typeof geolocation.getCurrentPosition !== "function") {
    return {
      ok: false,
      permission: "unavailable",
      reason: desktop
        ? `tarayıcı konumu yok — ${NET_DESKTOP_PERMISSION_NOTE}`
        : "tarayıcı konumu yok",
    };
  }
  const waitMs = Math.max(1000, Number(timeoutMs) || NET_FETCH_TIMEOUT_MS);
  const permission = await browserPermissionState({
    permissions,
    timeoutMs: NET_PERMISSION_TIMEOUT_MS,
  });
  // #1: masaüstünde `prompt` artık isteği BAŞLATIR — WebView2 `PermissionRequested`
  // olayını Rust köprüsü yakalar, tarayıcı istemini bastırır ve uygulamanın
  // istemi karar verene kadar isteği askıda tutar. `denied` ise geri dönmez.
  if (permission.state === "denied") {
    return { ok: false, permission: "denied", reason: deniedReasonText(desktop) };
  }
  const desktopPrompt = desktop && permission.state === "prompt";
  const requestTimeoutMs = desktopPrompt ? NET_DESKTOP_PROMPT_WAIT_MS : waitMs;
  const guardLimit = finite(guardMs) ?? requestTimeoutMs + NET_DEVICE_GUARD_MS;
  return new Promise((resolve) => {
    let settled = false;
    let guard = null;
    const done = (value) => {
      if (settled) return;
      settled = true;
      if (guard !== null) clearTimeout(guard);
      resolve(value);
    };
    // WebView `timeout` seçeneğini yok sayabilir: sessiz bekleme paneli
    // "sorgulanıyor…"da bırakmasın (sınırlı bekleyiş, geç gelen yanıt yok sayılır).
    guard = setTimeout(() => {
      done({
        ok: false,
        permission: "timeout",
                  reason: desktop
            ? "tarayıcı konumu yanıt vermedi — izin istemi yanıtsız kaldı, IP konumunu kullanın"
            : "tarayıcı konumu yanıt vermedi — izin istemi görünmedi",
      });
    }, guardLimit);
    try {
      geolocation.getCurrentPosition(
        (position) => {
          const coords = position?.coords || {};
          const point = validLatLon(coords.latitude, coords.longitude);
          if (!point) {
            done({
              ok: false,
              permission: "error",
              reason: "tarayıcı geçersiz koordinat verdi",
            });
            return;
          }
          const accuracyM = finite(coords.accuracy);
          done({
            ok: true,
            lat: point.lat,
            lon: point.lon,
            place: "",
            provider: "tarayıcı/OS",
            source: "device",
            at: fixTimestamp(position?.timestamp, now()),
            accuracyM: accuracyM !== null && accuracyM >= 0 ? accuracyM : null,
            headingDeg: finite(coords.heading),
          });
        },
        (error) => {
          const denied = Number(error?.code) === 1;
          done({
            ok: false,
            permission: denied ? "denied" : "error",
            reason: denied ? deniedReasonText(desktop) : geolocationReason(error),
          });
        },
        {
          enableHighAccuracy: false,
          timeout: requestTimeoutMs,
          maximumAge: Math.max(0, finite(maximumAgeMs) ?? NET_DEVICE_CACHE_MAX_AGE_MS),
        },
      );
    } catch (error) {
      done({
        ok: false,
        permission: "error",
        reason: text(error?.message) || "tarayıcı konumu başlatılamadı",
      });
    }
  });
}

/** Dereceyi 0..360'a indir (negatif/360 üstü giriş için). */
export function normaliseDegrees(value) {
  const n = finite(value);
  if (n === null) return null;
  return ((n % 360) + 360) % 360;
}

/** Kerteriz → 8 yönlü gül noktası (en yakın 45°). */
export function compassPointName(deg) {
  const d = normaliseDegrees(deg);
  if (d === null) return null;
  const index = Math.round(d / 45) % 8;
  return NET_COMPASS_POINTS[index];
}

/** Mesafe biçimi: <1 km metre, üstü km (Türkçe ondalık). */
export function formatDistanceM(metres) {
  const n = finite(metres);
  if (n === null || n < 0) return "—";
  if (n < 1000) return `${Math.round(n)} m`;
  const km = n / 1000;
  const shown = km >= 100 ? String(Math.round(km)) : km.toFixed(1).replace(".", ",");
  return `${shown} km`;
}

function decimalCoord(value, kind) {
  const abs = Math.abs(value).toFixed(6).replace(".", ",");
  if (kind === "lat") return `${abs}° ${value >= 0 ? "K" : "G"}`;
  return `${abs}° ${value >= 0 ? "D" : "B"}`;
}

/** DMS biçimindeki İngilizce yön harfini Türkçeye çevirir (biçim değişmez). */
function turkishDms(value, kind) {
  return toDMS(value, kind).replace(/N$/, "K").replace(/S$/, "G")
    .replace(/E$/, "D").replace(/W$/, "B");
}

/**
 * Koordinat metni — biçim `decimal` ya da `dms`; ikisi de tek kaynaktan.
 * @param {{lat:number, lon:number}} point
 * @param {{format?:"decimal"|"dms"}} [options]
 */
export function formatCoordinate(point, { format = "decimal" } = {}) {
  const p = validLatLon(point?.lat, point?.lon);
  if (!p) return "—";
  if (format === "dms") return `${turkishDms(p.lat, "lat")} · ${turkishDms(p.lon, "lon")}`;
  return `${decimalCoord(p.lat, "lat")} · ${decimalCoord(p.lon, "lon")}`;
}

/** Hedef noktası (geçersiz → `null`) — `{lat, lon}` dışındaki alanlar taşınmaz. */
export function normaliseTarget(value) {
  if (!value || typeof value !== "object") return null;
  return validLatLon(value.lat, value.lon);
}

/** Son konum kaydı: koordinat yoksa kayıt TAMAMEN düşer (yarım kayıt yok). */
export function normaliseFix(value) {
  if (!value || typeof value !== "object") return null;
  const point = validLatLon(value.lat, value.lon);
  const at = finite(value.at);
  if (!point || at === null || at <= 0) return null;
  const accuracyM = finite(value.accuracyM);
  const headingDeg = normaliseDegrees(value.headingDeg);
  return {
    ...point,
    at,
    place: text(value.place),
    provider: text(value.provider) || "bilinmiyor",
    source: value.source === "device" || value.source === "manual" ? value.source : "ip",
    accuracyM: accuracyM !== null && accuracyM >= 0 ? accuracyM : null,
    headingDeg,
  };
}

/**
 * Ayarları normalize et: tanınmayan kaynak/aralık/biçim VARSAYILANA düşer
 * (bozuk kayıt yüzünden sessizce başka bir servise gidilmez).
 */
export function normaliseSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const pickedSource = NET_SOURCE_IDS.includes(source.source)
    ? source.source
    : NET_DEFAULT_SETTINGS.source;
  const pickedInterval = NET_INTERVAL_SECONDS.includes(Number(source.intervalSec))
    ? Number(source.intervalSec)
    : NET_DEFAULT_SETTINGS.intervalSec;
  const pickedFormat = NET_FORMAT_IDS.includes(source.format)
    ? source.format
    : NET_DEFAULT_SETTINGS.format;
  return {
    source: pickedSource,
    intervalSec: pickedInterval,
    format: pickedFormat,
    target: normaliseTarget(source.target),
    manual: validLatLon(source.manual?.lat, source.manual?.lon),
  };
}

/**
 * Elle girilen koordinat → son konum kaydı (kaynak "manuel", DOĞRULANMADI).
 *
 * @param {{lat:number, lon:number}|null} manual
 * @param {{now?:()=>number}} [options]
 * @returns {object|null} geçersiz girdi → `null` (0,0 UYDURULMAZ)
 */
export function manualFix(manual, { now = Date.now } = {}) {
  const point = validLatLon(manual?.lat, manual?.lon);
  if (!point) return null;
  const takenAt = Number(now());
  return {
    ...point,
    at: Number.isFinite(takenAt) && takenAt > 0 ? takenAt : 0,
    place: "",
    provider: "operatör girdisi",
    source: "manual",
    accuracyM: null,
    headingDeg: null,
  };
}

/**
 * Eski depo kaydını güncel biçime taşır (OKUMA yolunda; kayıt silinmez).
 * Sürüm yoksa v1 sayılır; bilinmeyen alanlar sessizce düşer, yeni alan
 * varsayılanla gelir — “bozuk kayıt” diye kayıt atılmaz.
 */
export function migrateState(value) {
  const source = value && typeof value === "object" ? value : {};
  const version = finite(source.version);
  const from = version === null ? 1 : version;
  const settings = source.settings && typeof source.settings === "object"
    ? { ...source.settings }
    : { ...source };
  if (from < 2 && !("manual" in settings)) settings.manual = null;
  return { version: NET_STATE_VERSION, settings, last: source.last };
}

/** Depodaki tam kayıt: sürüm + ayarlar + son konum (bozuk alan sessizce düşer). */
export function normaliseState(value) {
  const migrated = migrateState(value);
  return {
    version: NET_STATE_VERSION,
    settings: normaliseSettings(migrated.settings),
    last: normaliseFix(migrated.last),
  };
}

/** Depodan oku; depo yok/bozuksa varsayılan (istisna fırlatmaz). */
export function readNetState(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(NET_STATE_STORAGE_KEY);
    return normaliseState(raw ? JSON.parse(raw) : null);
  } catch {
    return normaliseState(null);
  }
}

/** Depoya yaz (birleştirerek); erişilemezse sessiz geçiş. */
export function writeNetState(state, storage = globalThis.localStorage) {
  const next = normaliseState(state);
  try {
    storage?.setItem?.(NET_STATE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* depo kapalıysa tercih oturumluk kalır — akış bozulmaz */
  }
  return next;
}

/** Tek alanı değiştirip yaz (panel her değişiklikte bunu çağırır). */
export function rememberNetState(patch, storage = globalThis.localStorage) {
  const current = readNetState(storage);
  return writeNetState(
    {
      ...current,
      ...(patch && typeof patch === "object" ? patch : {}),
    },
    storage,
  );
}

/**
 * Yön kararı — TEK yer. Kaynak sırası: hedef → tarayıcı sensörü → hareket.
 *
 * @param {{fix?:object|null, previousFix?:object|null, target?:object|null}} [input]
 * @returns {{deg:number|null, source:"target"|"device"|"course"|null,
 *   name:object|null, distanceM:number|null, reason:string|null}}
 */
export function headingFor({ fix = null, previousFix = null, target = null } = {}) {
  const current = normaliseFix(fix);
  if (!current) {
    return {
      deg: null,
      source: null,
      name: null,
      distanceM: null,
      reason: "ölçülemedi — konum yok",
    };
  }
  const goal = normaliseTarget(target);
  if (goal) {
    const geo = greatCircle(current.lat, current.lon, goal.lat, goal.lon);
    if (geo) {
      const deg = normaliseDegrees(geo.bearingDeg);
      return {
        deg,
        source: "target",
        name: compassPointName(deg),
        distanceM: geo.distanceM,
        reason: null,
      };
    }
  }
  const sensor = normaliseDegrees(current.headingDeg);
  if (sensor !== null) {
    return {
      deg: sensor,
      source: "device",
      name: compassPointName(sensor),
      distanceM: null,
      reason: null,
    };
  }
  const previous = normaliseFix(previousFix);
  if (previous) {
    // IP konumu şehir düzeyi: iki IP düzeltmesi arasındaki "hareket" servis
    // değişimi/IP yeniden atamasıdır. Karışık kaynakta açı UYDURULMAZ.
    if (
      current.source !== "device"
      || previous.source !== "device"
      || previous.provider !== current.provider
    ) {
      return {
        deg: null,
        source: null,
        name: null,
        distanceM: null,
        reason: NET_COURSE_MIXED_SOURCE_REASON,
      };
    }
    const geo = greatCircle(previous.lat, previous.lon, current.lat, current.lon);
    if (geo && geo.distanceM >= COURSE_MIN_MOVE_M) {
      const deg = normaliseDegrees(geo.bearingDeg);
      return {
        deg,
        source: "course",
        name: compassPointName(deg),
        distanceM: geo.distanceM,
        reason: null,
      };
    }
  }
  return {
    deg: null,
    source: null,
    name: null,
    distanceM: null,
    // `netLocationHeadingText` başına "yön: " yazar — sebep onu TEKRAR ETMEZ
    // (gerçek arayüzde "yön: yön yok …" çift yazıyordu).
    reason: "ölçülmedi — hedef girin ya da konumu yenileyin",
  };
}

/** Yaş metni: "az önce" · "3 dk önce" · "2 sa önce". */
export function ageText(ageMs) {
  const ms = finite(ageMs);
  if (ms === null || ms < 0) return "—";
  const sec = Math.round(ms / 1000);
  if (sec < 45) return "az önce";
  const min = Math.round(sec / 60);
  if (min < 90) return `${min} dk önce`;
  const hour = Math.round(min / 60);
  return `${hour} sa önce`;
}

/**
 * Konum + yön modeli (gösterim kararı TEK yerde).
 * @param {{fix?:object|null, previousFix?:object|null, target?:object|null,
 *   now?:number, staleAfterMs?:number}} [input]
 */
export function netLocationModel({
  fix = null,
  previousFix = null,
  target = null,
  now = Date.now(),
  staleAfterMs = NET_FIX_MAX_AGE_MS,
} = {}) {
  const current = normaliseFix(fix);
  if (!current) {
    return {
      ok: false,
      reason: "konum yok — 'Konumu bul' ile sorgulayın",
      fix: null,
      heading: headingFor({}),
      ageMs: null,
      stale: false,
    };
  }
  const ageMs = Math.max(0, Number(now) - current.at);
  const limit = finite(staleAfterMs);
  return {
    ok: true,
    reason: null,
    fix: current,
    heading: headingFor({ fix: current, previousFix, target }),
    ageMs,
    stale: limit !== null && ageMs > limit,
  };
}

/** Kaynak kısa adı — "ağ (IP)" / "tarayıcı/OS". */
export function sourceText(fix) {
  if (fix?.source === "device") return "tarayıcı/OS";
  if (fix?.source === "manual") return "operatör girdisi";
  return "ağ (IP)";
}

/**
 * Durum satırı: kaynak · servis · yaş (+ ESKİ). Servis adı kaynak etiketiyle
 * aynıysa (tarayıcı/OS) TEKRAR YAZILMAZ — satır "tarayıcı/OS · az önce" der.
 */
export function netLocationSummary(model) {
  if (!model?.ok) return text(model?.reason) || "konum yok";
  const fix = model.fix;
  const source = sourceText(fix);
  const parts = [source];
  const provider = text(fix.provider);
  if (provider && provider !== source) parts.push(provider);
  // Elle girdi DOĞRULANMAMIŞTIR: ölçüm gibi görünmesin (tek kaynak etiketi).
  if (fix.source === "manual") parts.push("doğrulanmadı");
  parts.push(ageText(model.ageMs));
  if (model.stale) parts.push("ESKİ");
  return parts.join(" · ");
}

/** Yön satırı — kaynak adı HER ZAMAN yazılır (pusula iddiası yok). */
export function netLocationHeadingText(model) {
  const heading = model?.heading;
  if (!heading || heading.deg === null) {
    return `yön: ${heading?.reason || "ölçülmedi"}`;
  }
  const deg = Math.round(heading.deg);
  const point = heading.name ? `${heading.name.short} (${heading.name.name})` : "";
  const bits = [`yön: ${deg}°${point ? ` ${point}` : ""}`];
  if (heading.source === "target") {
    bits.push(`hedefe kerteriz${heading.distanceM !== null ? ` · ${formatDistanceM(heading.distanceM)}` : ""}`);
  } else if (heading.source === "device") {
    bits.push("tarayıcı sensörü");
  } else if (heading.source === "course") {
    bits.push(`hareket yönü · ${formatDistanceM(heading.distanceM)}`);
  }
  return bits.join(" · ");
}

/**
 * Belirsizliği GÖRÜNÜR kılar — ağ (IP) konumu ŞEHİR düzeyidir, tarayıcı
 * konumu ÖLÇÜLMÜŞ yarıçap taşır, elle girdi DOĞRULANMAMIŞTIR. Ölçülmemiş
 * doğruluk yazılmaz; `symbolRadius` yalnız PANELDEKİ daireyi çizer (ölçek yok).
 *
 * @param {object} model `netLocationModel` çıktısı
 * @returns {{kind:"none"|"city"|"measured"|"unverified",
 *   accuracyM:number|null, symbolRadius:number, text:string,
 *   areaNote:string}}
 */
export function netLocationUncertainty(model) {
  const fix = model?.ok ? model.fix : null;
  if (!fix) {
    return {
      kind: "none",
      accuracyM: null,
      symbolRadius: 0,
      text: "belirsizlik: —",
      areaNote: "",
    };
  }
  if (fix.source === "manual") {
    return {
      kind: "unverified",
      accuracyM: null,
      symbolRadius: NET_MANUAL_AREA_RADIUS,
      text: "belirsizlik: operatör girdisi — doğrulanmadı, yarıçap bilinmiyor",
      areaNote: NET_AREA_SYMBOL_NOTE,
    };
  }
  const accuracy = finite(fix.accuracyM);
  if (accuracy !== null && accuracy >= 0) {
    return {
      kind: "measured",
      accuracyM: accuracy,
      // Yarıçap YALNIZ gösterim: doğruluk ±30 m ise daire 10–34 px arasında.
      symbolRadius: Math.min(34, Math.max(10, Math.round(accuracy * 0.6))),
      text: `belirsizlik: ±${formatDistanceM(accuracy)} (tarayıcı doğruluğu)`,
      areaNote: NET_AREA_SYMBOL_NOTE,
    };
  }
  return {
    kind: "city",
    accuracyM: null,
    symbolRadius: NET_CITY_AREA_RADIUS,
    text: "belirsizlik: şehir düzeyi — ölçülmüş doğruluk yok",
    areaNote: NET_AREA_SYMBOL_NOTE,
  };
}

/**
 * OpenStreetMap bağlantısı — bulunan konum ya da hedef için (geçersiz → "").
 * @param {{lat:number, lon:number}|null} point
 * @param {{zoom?:number}} [options]
 */
export function osmUrl(point, { zoom = 15 } = {}) {
  const p = validLatLon(point?.lat, point?.lon);
  if (!p) return "";
  const z = Math.min(19, Math.max(1, Math.round(Number(zoom) || 15)));
  return "https://www.openstreetmap.org/"
    + `?mlat=${p.lat.toFixed(6)}&mlon=${p.lon.toFixed(6)}`
    + `#map=${z}/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}`;
}

/**
 * Elle girilen konum ile ağ konumu arasındaki mesafe (ikisi de varsa) — TEK
 * jeodezi kaynağı `greatCircle`. 15 m altında "uyuşuyor" denir (eşik değil,
 * `COURSE_MIN_MOVE_M`in aynısı kullanılır — ikinci sayı yazılmaz).
 *
 * @returns {string} ikisi de yoksa boş dize (satır yazılmaz)
 */
export function manualGapText(manual, network) {
  if (!validLatLon(manual?.lat, manual?.lon) || !validLatLon(network?.lat, network?.lon)) {
    return "";
  }
  const geo = greatCircle(manual.lat, manual.lon, network.lat, network.lon);
  if (!geo) return "";
  if (geo.distanceM <= COURSE_MIN_MOVE_M) {
    return `elle ↔ ağ: uyuşuyor (${formatDistanceM(geo.distanceM)})`;
  }
  return `elle ↔ ağ: ${formatDistanceM(geo.distanceM)} ayrı`;
}

/**
 * Panoya kopyalanacak TEK satır: koordinat · yer · kaynak · yaş (uydurma yok).
 * @param {object} model `netLocationModel` çıktısı
 * @param {{format?:"decimal"|"dms"}} [options]
 * @returns {string} konum yoksa boş dize
 */
export function netLocationCopyText(model, { format = "decimal" } = {}) {
  if (!model?.ok) return "";
  const fix = model.fix;
  const bits = [formatCoordinate(fix, { format })];
  if (fix.place) bits.push(fix.place);
  bits.push(sourceText(fix));
  if (fix.source === "manual") bits.push("doğrulanmadı");
  bits.push(ageText(model.ageMs));
  if (model.stale) bits.push("ESKİ");
  return bits.join(" · ");
}

/** GPS referansı kökeni yazılmamışsa satırlar bunu söyler (tek kaynak). */
export const GPS_REFERENCE_UNKNOWN_SOURCE = "kaynak yazılmadı";

/**
 * GPS referansının KÖKENİ — CSV/KML/SİSTEM satırları aynı cümleyi buradan
 * okur: kaynak · yaş · belirsizlik (şehir düzeyi / ölçülmüş / doğrulanmadı).
 * Meta yazılmamışsa "kaynak yazılmadı" denir (kaynak UYDURULMAZ).
 *
 * @param {{source?:string, at?:number, accuracyM?:number|null}|null} reference
 * @param {{now?:number}} [options]
 */
export function gpsReferenceText(reference, { now = Date.now() } = {}) {
  const meta = reference && typeof reference === "object" ? reference : null;
  const source = meta && (meta.source === "ip" || meta.source === "device" || meta.source === "manual")
    ? meta.source
    : null;
  if (!source) return GPS_REFERENCE_UNKNOWN_SOURCE;
  const label = source === "ip"
    ? "ağ (IP)"
    : source === "device" ? "tarayıcı/OS" : "operatör girdisi";
  const bits = [`kaynak: ${label}`];
  const at = finite(meta.at);
  if (at !== null && at > 0) {
    const current = finite(now);
    bits.push(ageText(Math.max(0, (current ?? Date.now()) - at)));
  }
  if (source === "ip") bits.push("şehir düzeyi");
  else if (source === "device") {
    const accuracy = finite(meta.accuracyM);
    bits.push(accuracy !== null ? `±${formatDistanceM(accuracy)}` : "doğruluk ölçülmedi");
  } else bits.push("doğrulanmadı");
  return bits.join(" · ");
}

/** Hedef satırı: hedef yoksa sebep yazılır, sayı uydurulmaz. */
export function netLocationTargetText(target, heading = null, { format = "decimal" } = {}) {
  const goal = normaliseTarget(target);
  if (!goal) return "hedef yok — yön için hedef girin";
  const distance = finite(heading?.distanceM);
  return `hedef: ${formatCoordinate(goal, { format })}${distance !== null ? ` · ${formatDistanceM(distance)}` : ""}`;
}

/**
 * Panelin statik sınır notu (kaynağa, otomatik yenilemeye ve masaüstü WebView'e
 * göre; tek kaynak). `desktop:true` + tarayıcı kaynağı → "izin isteyemez".
 */
export function netLocationNotes(source, { auto = false, desktop = false } = {}) {
  const base = [auto
    ? "otomatik yenileme açık — konum periyodik sorgulanır; IP adresi servise gider"
    : NET_PRIVACY_NOTE];
  if (source === "device") base.unshift("tarayıcı/OS konumu izin ister; sokak düzeyi olabilir");
  else base.unshift(NET_IP_LIMIT_NOTE);
  if (desktop && source !== "ip") base.unshift(NET_DESKTOP_PERMISSION_NOTE);
  base.push(NET_NO_COMPASS_NOTE);
  return base.join(" · ");
}
