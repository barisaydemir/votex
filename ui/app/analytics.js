/**
 * analytics.js — ÜRÜN ANALİTİĞİ (PostHog): rıza kapısı + kimlik + olay.
 *
 * NEDEN: operatör hangi adımda takılıyor (açılış → görüntü seçimi → analiz)
 * sorusunun cevabı bu cihazda tutulmuyordu. Buradaki tek iş, sahada KULLANIM
 * akışını ölçmek: huni (funnel) ve geri dönüş (retention) PostHog tarafında
 * kurulur, arayüz yalnız olayı yollar.
 *
 * KURALLAR (bozulursa ölçüm kişisel veri taşımaya döner):
 *   1. RIZA KAPISI: olay YALNIZ kullanıcı "Analitiği aç" derse gider. Varsayılan
 *      durum "onay yok"tur; onay yokken SDK HİÇ yüklenmez (ağa çıkılmaz).
 *      Rıza (`votex-analytics-consent-v1`) ve anonim kurulum kimliği
 *      (`votex-analytics-install-v1`) `localStorage`da yaşar — depolama deseni
 *      çekirdekteki diğer kullanıcı tercihleriyle aynıdır (`ui/app/uiMemory.js`),
 *      ikinci bir depo yolu (dosya, Tauri ayarı) yazma.
 *   2. KİMLİK KİŞİSEL DEĞİL: kullanıcı e-postası/adı YOK; rastgele UUID
 *      (`ensureAnalyticsInstallId`) ile aynı cihaz oturumlar arası aynı kişi
 *      sayılır — retention bundan çalışır. Kimlik yalnız rıza verilmişken
 *      gönderilir (`identify`).
 *   3. VERİ EN AZDIR: dosya adı, görüntü, koordinat, konum, not, metin
 *      gönderilmez; olay özellikleri sayı ve sekme adıdır.
 *   4. ANAHTAR KODA YAZILMAZ: PostHog proje anahtarı derleme ortamından gelir
 *      (`VITE_POSTHOG_KEY`, konak `VITE_POSTHOG_HOST`). Anahtar yoksa modül
 *      sessizce KAPALI kalır ve panel bunu dürüstçe söyler — "çalışıyor" gibi
 *      gösterme.
 *   5. RIZA GERİ ALINIR: "Analitiği kapat" SDK'yı bırakır (`reset` + istemci
 *      yok edilir); sonraki açılışta da hiç yüklenmez.
 *
 * Hazır SDK (`posthog-js`) TEMBEL yüklenir: statik import tek giriş
 * noktasındadır (`ui/app/posthogSdk.js`) ve o modül yalnız burada, rıza
 * verildiğinde `import("./posthogSdk.js")` ile çağrılır — onay yoksa paket de
 * indirilmez. Testler SDK'yı `loadSdk` ile enjekte eder — modül yükleme anında
 * yan etki üretmez.
 */

import { APP_MODE, appLabelFor } from "./appMode.js";

/** Rıza kaydı: "granted" | "denied"; kayıt yoksa `null` (onay YOK sayılır). */
export const ANALYTICS_CONSENT_KEY = "votex-analytics-consent-v1";
/** Anonim kurulum kimliği (rastgele UUID) — kişisel veri değildir. */
export const ANALYTICS_INSTALL_KEY = "votex-analytics-install-v1";

export const ANALYTICS_CONSENT_GRANTED = "granted";
export const ANALYTICS_CONSENT_DENIED = "denied";

export const ANALYTICS_ON_BUTTON_ID = "btn-analytics-on";
export const ANALYTICS_OFF_BUTTON_ID = "btn-analytics-off";
export const ANALYTICS_NOTE_ID = "analytics-note";

/** PostHog varsayılan veri bölgesi (AB bölgesi kullanılıyorsa env ile değişir). */
export const ANALYTICS_DEFAULT_HOST = "https://us.i.posthog.com";

/**
 * Ölçülen olay sözlüğü — TEK kaynak. Yeni olay eklerseniz adı buraya yazın;
 * panel/main/rail kendi olay adını uydurmasın (PostHog'da huni bu adlarla
 * kurulur: app_opened → image_selected → analysis_completed).
 */
export const ANALYTICS_EVENTS = Object.freeze({
  consentGranted: "analytics_consent_granted",
  consentDenied: "analytics_consent_denied",
  appOpened: "app_opened",
  tabOpened: "tab_opened",
  imageSelected: "image_selected",
  analysisCompleted: "analysis_completed",
});

/** Depodaki ham değeri "granted" | "denied" | `null`a indirger. */
export function normalizeAnalyticsConsent(value) {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (text === ANALYTICS_CONSENT_GRANTED) return ANALYTICS_CONSENT_GRANTED;
  if (text === ANALYTICS_CONSENT_DENIED) return ANALYTICS_CONSENT_DENIED;
  return null;
}

/** Kayıtlı rıza; depo kapalı/bozuksa `null` (onay yok sayılır — güvenli taraf). */
export function readAnalyticsConsent(storage = globalThis.localStorage) {
  try {
    return normalizeAnalyticsConsent(storage?.getItem?.(ANALYTICS_CONSENT_KEY));
  } catch {
    return null;
  }
}

/** Rızayı yaz; `null` kaydı SİLER. Depo kapalıysa sessizce geçilir. */
export function writeAnalyticsConsent(value, storage = globalThis.localStorage) {
  const consent = normalizeAnalyticsConsent(value);
  try {
    if (consent) storage?.setItem?.(ANALYTICS_CONSENT_KEY, consent);
    else storage?.removeItem?.(ANALYTICS_CONSENT_KEY);
  } catch {
    /* depo kapalıysa tercih oturumluk kalır — analiz akışı bozulmaz */
  }
  return consent;
}

/** Rastgele kimlik üretici (kripto varsa `randomUUID`; yoksa damga + rastgele). */
export function defaultInstallId() {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  return `anon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Kurulum kimliğini oku; yoksa üretip yazar. Aynı cihaz oturumlar arası AYNI
 * kimliği taşır (retention bunun üzerinden okunur); kimlik rastgele olduğu
 * için kullanıcıyı tanımlamaz.
 */
export function ensureAnalyticsInstallId(
  storage = globalThis.localStorage,
  makeId = defaultInstallId
) {
  try {
    const saved = String(storage?.getItem?.(ANALYTICS_INSTALL_KEY) || "").trim();
    if (saved) return saved;
  } catch {
    /* depo okunamadı — kimlik oturumluk üretilir */
  }
  let id = "";
  try {
    id = String(makeId() || "").trim();
  } catch {
    id = "";
  }
  if (!id) return "";
  try {
    storage?.setItem?.(ANALYTICS_INSTALL_KEY, id);
  } catch {
    /* yazılamadıysa kimlik oturumluk kalır */
  }
  return id;
}

/** Derleme ortamından PostHog yapılandırması (anahtar yoksa `configured:false`). */
export function analyticsConfig(env = import.meta.env) {
  const key = String(env?.VITE_POSTHOG_KEY ?? "").trim();
  const host = String(env?.VITE_POSTHOG_HOST ?? "").trim() || ANALYTICS_DEFAULT_HOST;
  return { key, host, configured: key.length > 0 };
}

// ── çalışma durumu (TEK kaynak) ──────────────────────────────
// `posthogClient` yalnız rıza verilmiş ve SDK gerçekten kurulmuşsa doludur.
let posthogClient = null;
let status = {
  enabled: false,
  reason: "not-started",
  configured: false,
  consent: null,
  distinctId: null,
};

function setStatus(next) {
  status = { ...status, ...next };
  return { ...status };
}

/** Son kurulum durumu (panel/durum satırı bunu okur; tahmin yok). */
export function analyticsStatus() {
  return { ...status };
}

/** posthog-js tembel yükleyici (test bunu enjekte eder). */
function defaultSdkLoader() {
  return import("./posthogSdk.js").then((mod) => mod.default ?? mod);
}

/**
 * Analitiği başlat: rıza + anahtar varsa SDK'yı kurar ve anonim kimliği tanıtır.
 *
 * Hiçbir adım atlanmış gibi gösterilmez: dönüş `reason` alanı NEDEN kapalı
 * olduğunu söyler (`consent-required`, `missing-api-key`, `sdk-load-failed`,
 * `init-failed`).
 */
export async function initAnalytics({
  env = import.meta.env,
  storage = globalThis.localStorage,
  loadSdk = defaultSdkLoader,
  appMode = APP_MODE,
  appLabel = appLabelFor(),
  version = null,
  locale = null,
  consent = readAnalyticsConsent(storage),
} = {}) {
  const config = analyticsConfig(env);
  setStatus({ configured: config.configured, consent });
  if (consent !== ANALYTICS_CONSENT_GRANTED) {
    return setStatus({ enabled: false, reason: "consent-required", distinctId: null });
  }
  if (!config.configured) {
    return setStatus({ enabled: false, reason: "missing-api-key", distinctId: null });
  }
  if (posthogClient) return setStatus({ enabled: true, reason: "already-running" });

  let sdk = null;
  try {
    sdk = await loadSdk();
  } catch {
    sdk = null;
  }
  if (!sdk || typeof sdk.init !== "function") {
    return setStatus({ enabled: false, reason: "sdk-load-failed", distinctId: null });
  }

  const distinctId = ensureAnalyticsInstallId(storage);
  try {
    sdk.init(config.key, {
      api_host: config.host,
      // Yalnız AÇIKÇA gönderdiğimiz olaylar: otomatik tıklama/sayfa görüntüsü,
      // oturum kaydı ve çerez bandı yok.
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      persistence: "localStorage",
      person_profiles: "identified_only",
      // KİMLİK TUTARLILIĞI: init ile identify arasında yazılan olaylar
      // kimliksiz kalıp ayrı bir kişiye düşmesin — aynı anonim kurulum kimliği
      // bootstrap ile baştan bağlanır (huni/retention TEK kişi üzerinden
      // okunur). `identify` çağrısı yine yapılır: cihaz özellikleri oradan
      // yazılır.
      bootstrap: { distinctId },
    });
    sdk.identify(distinctId, {
      app_mode: appMode,
      app_label: appLabel,
      app_version: version ?? null,
      locale: locale ?? null,
    });
  } catch {
    posthogClient = null;
    return setStatus({ enabled: false, reason: "init-failed", distinctId: null });
  }
  posthogClient = sdk;
  return setStatus({ enabled: true, reason: "running", distinctId });
}

/** Olay yolla. Analitik kapalıysa (`posthogClient` yok) SESSİZCE false döner. */
export function trackEvent(event, properties = {}) {
  const name = typeof event === "string" ? event.trim() : "";
  if (!name || !posthogClient || typeof posthogClient.capture !== "function") return false;
  try {
    posthogClient.capture(name, properties && typeof properties === "object" ? properties : {});
    return true;
  } catch {
    return false;
  }
}

/** Analitiği durdur (rıza geri alındı): kimlik ve istemci bırakılır. */
export function stopAnalytics() {
  if (posthogClient) {
    try {
      posthogClient.reset?.();
    } catch {
      /* istemci zaten kapanmış olabilir */
    }
  }
  posthogClient = null;
  return setStatus({ enabled: false, reason: "consent-revoked", distinctId: null });
}

/**
 * Açılış akışı: başlat + `app_opened` olayı. Olay YALNIZ bu çağrıda SDK
 * gerçekten kurulduysa yazılır (`already-running`de tekrar sayılmaz).
 */
export async function startProductAnalytics(options = {}) {
  const result = await initAnalytics(options);
  if (result.reason === "running") {
    trackEvent(ANALYTICS_EVENTS.appOpened, {
      app_mode: options.appMode ?? APP_MODE,
      app_version: options.version ?? null,
      locale: options.locale ?? null,
    });
  }
  return result;
}

/**
 * Panel notu (SAF): ne olduğunu söyler, olmayan ölçümü varmış gibi göstermez.
 *
 * @param {{consent?: string|null, configured?: boolean, enabled?: boolean, reason?: string}} input
 */
export function analyticsConsentNote({
  consent = null,
  configured = false,
  enabled = false,
  reason = "",
} = {}) {
  if (!configured) {
    return "PostHog anahtarı yapılandırılmamış (VITE_POSTHOG_KEY) — onay verilse de olay gönderilmez.";
  }
  if (consent === ANALYTICS_CONSENT_GRANTED) {
    if (enabled) return "Açık — anonim kurulum kimliğiyle kullanım adımları gönderiliyor.";
    const why =
      reason === "init-failed" || reason === "sdk-load-failed"
        ? "SDK kurulamadı"
        : "henüz başlatılmadı";
    return `Onay kayıtlı ama ölçüm çalışmıyor — ${why}.`;
  }
  if (consent === ANALYTICS_CONSENT_DENIED) {
    return "Kapalı — bu cihazda hiçbir analitik olayı gönderilmiyor.";
  }
  return "Onay bekleniyor — onay vermeden hiçbir olay gönderilmez.";
}

/**
 * SİSTEM → Arayüz rıza yüzeyi: aç/kapat düğmeleri + dürüst not.
 *
 * Rıza yazımı ve SDK kurulumu TEK yerden (`writeAnalyticsConsent`,
 * `startProductAnalytics`, `stopAnalytics`) geçer; burada ikinci bir kural yok.
 *
 * @returns {boolean} bağlandı mı (düğüm yoksa/ikinci kez bağlanıyorsa false)
 */
export function bindAnalyticsConsentControl({
  root = globalThis.document,
  storage = globalThis.localStorage,
  env = import.meta.env,
  loadSdk = defaultSdkLoader,
  version = null,
  locale = null,
  notify = null,
  onStateChange = null,
} = {}) {
  const onButton = root?.getElementById?.(ANALYTICS_ON_BUTTON_ID);
  const offButton = root?.getElementById?.(ANALYTICS_OFF_BUTTON_ID);
  const noteEl = root?.getElementById?.(ANALYTICS_NOTE_ID);
  if (!onButton && !offButton) return false;
  if (onButton?.dataset?.analyticsConsentBound === "1") return false;
  if (onButton?.dataset) onButton.dataset.analyticsConsentBound = "1";

  const render = (next = analyticsStatus()) => {
    if (noteEl) noteEl.textContent = analyticsConsentNote(next);
    onStateChange?.(next);
    return next;
  };

  render({ ...analyticsStatus(), consent: readAnalyticsConsent(storage), configured: analyticsConfig(env).configured });

  onButton?.addEventListener?.("click", async () => {
    writeAnalyticsConsent(ANALYTICS_CONSENT_GRANTED, storage);
    const next = await startProductAnalytics({ env, storage, loadSdk, version, locale });
    trackEvent(ANALYTICS_EVENTS.consentGranted, { app_mode: APP_MODE });
    render(next);
    notify?.(analyticsConsentNote(next));
  });

  offButton?.addEventListener?.("click", () => {
    // Kapatma olayı SDK hâlâ ayaktayken yazılır (kapanış nedeni ölçülsün).
    trackEvent(ANALYTICS_EVENTS.consentDenied, { app_mode: APP_MODE });
    writeAnalyticsConsent(ANALYTICS_CONSENT_DENIED, storage);
    const next = {
      ...stopAnalytics(),
      consent: ANALYTICS_CONSENT_DENIED,
      configured: analyticsConfig(env).configured,
    };
    render(next);
    notify?.(analyticsConsentNote(next));
  });

  return true;
}
