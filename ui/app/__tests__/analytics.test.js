import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ANALYTICS_CONSENT_DENIED,
  ANALYTICS_CONSENT_GRANTED,
  ANALYTICS_CONSENT_KEY,
  ANALYTICS_EVENTS,
  ANALYTICS_INSTALL_KEY,
  ANALYTICS_DEFAULT_HOST,
  analyticsConfig,
  analyticsConsentNote,
  analyticsStatus,
  bindAnalyticsConsentControl,
  ensureAnalyticsInstallId,
  initAnalytics,
  normalizeAnalyticsConsent,
  readAnalyticsConsent,
  startProductAnalytics,
  stopAnalytics,
  trackEvent,
  writeAnalyticsConsent,
} from "../analytics.js";

/**
 * analytics.test.js — ÜRÜN ANALİTİĞİ (PostHog) rıza kapısı + kimlik + olay.
 *
 * Ölçülen sözleşme (kural bozulursa ölçüm kişisel veri taşımaya döner):
 *   1. Onay yokken SDK HİÇ yüklenmez ve hiçbir olay gitmez.
 *   2. Anahtar derleme ortamından gelir; yoksa ölçüm kapalıdır (sahte "açık" yok).
 *   3. Kimlik rastgele kurulum UUID'sidir ve oturumlar arası SABİTTİR.
 *   4. Rıza geri alınınca istemci bırakılır ve sonraki olaylar düşer.
 */

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

/** Basit depo taklidi (gerçek `localStorage` gibi davranır). */
function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    size: () => map.size,
    raw: map,
  };
}

/** Bozuk depo: her erişim hata verir. */
const brokenStorage = {
  getItem() { throw new Error("depo kapalı"); },
  setItem() { throw new Error("depo kapalı"); },
  removeItem() { throw new Error("depo kapalı"); },
};

/** posthog-js yerine geçen sahte SDK (çağrıları kaydeder). */
function fakeSdk({ captureThrows = false } = {}) {
  const calls = { init: [], identify: [], capture: [], reset: 0 };
  return {
    calls,
    init(apiKey, options) { calls.init.push({ apiKey, options }); },
    identify(distinctId, props) { calls.identify.push({ distinctId, props }); },
    capture(event, props) {
      if (captureThrows) throw new Error("ağ yok");
      calls.capture.push({ event, props });
    },
    reset() { calls.reset += 1; },
  };
}

const ENV = { VITE_POSTHOG_KEY: "phc_test", VITE_POSTHOG_HOST: "https://eu.i.posthog.com" };

/** İstemci durumu modül geneli — testler arasında sıfırlanır. */
beforeEach(() => {
  stopAnalytics();
});

describe("rıza kaydı", () => {
  it("yalnız granted/denied tanınır; kayıt yoksa null (onay YOK sayılır)", () => {
    expect(normalizeAnalyticsConsent(" GRANTED ")).toBe(ANALYTICS_CONSENT_GRANTED);
    expect(normalizeAnalyticsConsent("denied")).toBe(ANALYTICS_CONSENT_DENIED);
    expect(normalizeAnalyticsConsent("evet")).toBe(null);
    expect(normalizeAnalyticsConsent(undefined)).toBe(null);
    expect(normalizeAnalyticsConsent(true)).toBe(null);
  });

  it("kaydı okur/yazar; null kaydı siler", () => {
    const storage = memoryStorage();
    expect(readAnalyticsConsent(storage)).toBe(null);
    writeAnalyticsConsent(ANALYTICS_CONSENT_GRANTED, storage);
    expect(storage.raw.get(ANALYTICS_CONSENT_KEY)).toBe(ANALYTICS_CONSENT_GRANTED);
    expect(readAnalyticsConsent(storage)).toBe(ANALYTICS_CONSENT_GRANTED);
    writeAnalyticsConsent(null, storage);
    expect(readAnalyticsConsent(storage)).toBe(null);
  });

  it("bozuk depoda sessiz geçer (onay yok sayılır, akış bozulmaz)", () => {
    expect(readAnalyticsConsent(brokenStorage)).toBe(null);
    expect(writeAnalyticsConsent(ANALYTICS_CONSENT_GRANTED, brokenStorage)).toBe(ANALYTICS_CONSENT_GRANTED);
  });
});

describe("kurulum kimliği", () => {
  it("ilk çağrıda üretir, sonraki çağrılarda AYNI kimliği döner", () => {
    const storage = memoryStorage();
    const first = ensureAnalyticsInstallId(storage, () => "uuid-1");
    const second = ensureAnalyticsInstallId(storage, () => "uuid-2");
    expect(first).toBe("uuid-1");
    expect(second).toBe("uuid-1");
    expect(storage.raw.get(ANALYTICS_INSTALL_KEY)).toBe("uuid-1");
  });

  it("depo bozuksa kimlik üretilir ama patlamaz", () => {
    const id = ensureAnalyticsInstallId(brokenStorage, () => "uuid-3");
    expect(id).toBe("uuid-3");
  });
});

describe("yapılandırma", () => {
  it("anahtar yoksa `configured:false` — ölçüm kapalı kabul edilir", () => {
    expect(analyticsConfig({}).configured).toBe(false);
    expect(analyticsConfig({ VITE_POSTHOG_KEY: "   " }).configured).toBe(false);
    expect(analyticsConfig({}).host).toBe(ANALYTICS_DEFAULT_HOST);
  });

  it("anahtar + konak okunur (konak verilmezse varsayılan)", () => {
    expect(analyticsConfig(ENV)).toEqual({
      key: "phc_test",
      host: "https://eu.i.posthog.com",
      configured: true,
    });
    expect(analyticsConfig({ VITE_POSTHOG_KEY: "phc_test" }).host).toBe(ANALYTICS_DEFAULT_HOST);
  });
});

describe("başlatma kapıları", () => {
  it("onay yokken SDK HİÇ yüklenmez, olay gitmez", async () => {
    let loaded = 0;
    const result = await initAnalytics({
      env: ENV,
      storage: memoryStorage(),
      loadSdk: () => { loaded += 1; return fakeSdk(); },
    });
    expect(result).toMatchObject({ enabled: false, reason: "consent-required" });
    expect(loaded).toBe(0);
    expect(trackEvent("x")).toBe(false);
  });

  it("anahtar yokken (rıza olsa da) SDK yüklenmez", async () => {
    let loaded = 0;
    const result = await initAnalytics({
      env: {},
      storage: memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED }),
      loadSdk: () => { loaded += 1; return fakeSdk(); },
    });
    expect(result).toMatchObject({ enabled: false, reason: "missing-api-key", configured: false });
    expect(loaded).toBe(0);
  });

  it("SDK yüklenemezse dürüst sebep döner (sahte açık yok)", async () => {
    const result = await initAnalytics({
      env: ENV,
      storage: memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED }),
      loadSdk: () => { throw new Error("paket yok"); },
    });
    expect(result).toMatchObject({ enabled: false, reason: "sdk-load-failed" });
    expect(trackEvent("x")).toBe(false);
  });

  it("rıza + anahtar varsa kurar, anonim kimliği tanıtır, otomatik toplamayı kapatır", async () => {
    const storage = memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED });
    const sdk = fakeSdk();
    const result = await initAnalytics({
      env: ENV,
      storage,
      loadSdk: () => sdk,
      appMode: "elic",
      appLabel: "VOTEX",
      version: "0.4.440",
      locale: "tr",
    });

    expect(result).toMatchObject({ enabled: true, reason: "running", configured: true });
    expect(sdk.calls.init).toHaveLength(1);
    const { apiKey, options } = sdk.calls.init[0];
    expect(apiKey).toBe("phc_test");
    expect(options).toMatchObject({
      api_host: "https://eu.i.posthog.com",
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      person_profiles: "identified_only",
    });
    // Kimlik kişisel değil: kurulum UUID'si + program/sürüm/yerel ayar.
    expect(sdk.calls.identify).toHaveLength(1);
    expect(sdk.calls.identify[0].distinctId).toBe(storage.raw.get(ANALYTICS_INSTALL_KEY));
    expect(sdk.calls.identify[0].props).toMatchObject({
      app_mode: "elic",
      app_label: "VOTEX",
      app_version: "0.4.440",
      locale: "tr",
    });
  });

  it("init ile identify AYNI kişiyi bağlar (araya giren olay kimliksiz kalmaz)", async () => {
    const storage = memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED });
    const sdk = fakeSdk();
    await initAnalytics({ env: ENV, storage, loadSdk: () => sdk });

    const installId = storage.raw.get(ANALYTICS_INSTALL_KEY);
    expect(installId).toBeTruthy();
    // bootstrap: SDK kurulurken kimlik hazırdır (identify'dan önce).
    expect(sdk.calls.init[0].options.bootstrap).toEqual({ distinctId: installId });
    // identify aynı kimliği tanıtır — iki farklı kişi üretilmez.
    expect(sdk.calls.identify[0].distinctId).toBe(installId);
  });

  it("ikinci başlatma SDK'yı yeniden kurmaz (`already-running`)", async () => {
    const storage = memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED });
    const sdk = fakeSdk();
    const loadSdk = () => sdk;
    await initAnalytics({ env: ENV, storage, loadSdk });
    const again = await initAnalytics({ env: ENV, storage, loadSdk });
    expect(again).toMatchObject({ enabled: true, reason: "already-running" });
    expect(sdk.calls.init).toHaveLength(1);
  });
});

describe("olaylar", () => {
  it("açılış olayı yalnız GERÇEKTEN kurulan istemciyle ve bir kez yazılır", async () => {
    const storage = memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED });
    const sdk = fakeSdk();
    await startProductAnalytics({ env: ENV, storage, loadSdk: () => sdk, version: "0.4.440", locale: "tr" });
    await startProductAnalytics({ env: ENV, storage, loadSdk: () => sdk, version: "0.4.440", locale: "tr" });

    const opened = sdk.calls.capture.filter((c) => c.event === ANALYTICS_EVENTS.appOpened);
    expect(opened).toHaveLength(1);
    expect(opened[0].props).toMatchObject({ app_version: "0.4.440", locale: "tr" });
  });

  it("onay yokken `app_opened` yazılmaz", async () => {
    const sdk = fakeSdk();
    await startProductAnalytics({ env: ENV, storage: memoryStorage(), loadSdk: () => sdk });
    expect(sdk.calls.capture).toHaveLength(0);
  });

  it("capture hatası akışı bozmaz (false döner)", async () => {
    const storage = memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED });
    await initAnalytics({ env: ENV, storage, loadSdk: () => fakeSdk({ captureThrows: true }) });
    expect(trackEvent(ANALYTICS_EVENTS.analysisCompleted, { rooms: 1 })).toBe(false);
    expect(analyticsStatus().enabled).toBe(true);
  });

  it("rıza geri alınınca istemci bırakılır ve sonraki olaylar düşer", async () => {
    const storage = memoryStorage({ [ANALYTICS_CONSENT_KEY]: ANALYTICS_CONSENT_GRANTED });
    const sdk = fakeSdk();
    await initAnalytics({ env: ENV, storage, loadSdk: () => sdk });
    expect(trackEvent("x")).toBe(true);
    stopAnalytics();
    expect(sdk.calls.reset).toBe(1);
    expect(trackEvent("x")).toBe(false);
    expect(sdk.calls.capture).toHaveLength(1);
  });
});

describe("panel notu", () => {
  it("onay/anahtar durumunu dürüstçe söyler", () => {
    expect(analyticsConsentNote({ configured: false })).toContain("anahtarı yapılandırılmamış");
    expect(analyticsConsentNote({ configured: true })).toContain("Onay bekleniyor");
    expect(analyticsConsentNote({ configured: true, consent: ANALYTICS_CONSENT_DENIED })).toContain("Kapalı");
    expect(
      analyticsConsentNote({ configured: true, consent: ANALYTICS_CONSENT_GRANTED, enabled: true })
    ).toContain("Açık");
    // Onay var ama SDK kurulamadı → "açık" denmez.
    expect(
      analyticsConsentNote({ configured: true, consent: ANALYTICS_CONSENT_GRANTED, enabled: false, reason: "init-failed" })
    ).toContain("çalışmıyor");
  });
});

describe("rıza yüzeyi (SİSTEM → Arayüz)", () => {
  function fakeButton() {
    const listeners = {};
    return {
      textContent: "",
      dataset: {},
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      async click() { for (const fn of listeners.click || []) await fn(); },
    };
  }

  it("düğmeler rızayı yazar, ölçümü açar/kapatır ve notu dürüstçe basar", async () => {
    const onButton = fakeButton();
    const offButton = fakeButton();
    const note = { textContent: "" };
    const root = { getElementById: (id) => ({ "btn-analytics-on": onButton, "btn-analytics-off": offButton, "analytics-note": note }[id] ?? null) };
    const storage = memoryStorage();
    const sdk = fakeSdk();
    const notices = [];

    const bound = bindAnalyticsConsentControl({
      root,
      storage,
      env: ENV,
      loadSdk: () => sdk,
      notify: (text) => notices.push(text),
    });
    expect(bound).toBe(true);
    expect(note.textContent).toContain("Onay bekleniyor");

    await onButton.click();
    expect(storage.raw.get(ANALYTICS_CONSENT_KEY)).toBe(ANALYTICS_CONSENT_GRANTED);
    expect(sdk.calls.init).toHaveLength(1);
    expect(sdk.calls.identify).toHaveLength(1);
    expect(sdk.calls.capture.map((c) => c.event)).toEqual([
      ANALYTICS_EVENTS.appOpened,
      ANALYTICS_EVENTS.consentGranted,
    ]);
    expect(note.textContent).toContain("Açık");
    expect(notices.at(-1)).toContain("Açık");

    await offButton.click();
    expect(storage.raw.get(ANALYTICS_CONSENT_KEY)).toBe(ANALYTICS_CONSENT_DENIED);
    expect(sdk.calls.reset).toBe(1);
    expect(note.textContent).toContain("Kapalı");
    expect(notices.at(-1)).toContain("Kapalı");
    // Kapatma olayı SDK hâlâ ayaktayken yazıldı.
    expect(sdk.calls.capture.map((c) => c.event)).toContain(ANALYTICS_EVENTS.consentDenied);
  });

  it("düğme yoksa bağlanmaz; ikinci bağlama yok sayılır", () => {
    expect(bindAnalyticsConsentControl({ root: { getElementById: () => null }, storage: memoryStorage() })).toBe(false);

    const onButton = fakeButton();
    const root = { getElementById: (id) => (id === "btn-analytics-on" ? onButton : null) };
    expect(bindAnalyticsConsentControl({ root, storage: memoryStorage(), env: ENV })).toBe(true);
    expect(bindAnalyticsConsentControl({ root, storage: memoryStorage(), env: ENV })).toBe(false);
  });
});

describe("bağlantı (kaynak sözleşmesi)", () => {
  it("index.html rıza yüzeyini SİSTEM → Arayüz katında taşır", () => {
    const html = read("index.html");
    const start = html.indexOf('id="ui-settings-fold"');
    expect(start).toBeGreaterThan(0);
    const end = html.indexOf("</details>", start);
    const fold = html.slice(start, end);
    expect(fold).toContain('id="btn-analytics-on"');
    expect(fold).toContain('id="btn-analytics-off"');
    expect(fold).toContain('id="analytics-note"');
  });

  it("main.js rıza yüzeyini bağlar ve huni olaylarını yazar", () => {
    const src = read("ui", "main.js");
    expect(src).toContain('from "./app/analytics.js"');
    expect(src).toContain("bindAnalyticsConsentControl({");
    expect(src).toContain("startProductAnalytics({");
    expect(src).toContain("ANALYTICS_EVENTS.imageSelected");
    expect(src).toContain("ANALYTICS_EVENTS.analysisCompleted");
  });

  it("rail.js sekme kullanımını olay olarak yazar", () => {
    const src = read("ui", "modules", "rail.js");
    expect(src).toContain("ANALYTICS_EVENTS.tabOpened");
  });

  it("hiçbir değişen dosyada PostHog anahtarı (phc_) gömülü değil", () => {
    for (const parts of [["ui", "app", "analytics.js"], ["ui", "main.js"], ["ui", "modules", "rail.js"], ["index.html"]]) {
      const src = read(...parts);
      expect(/\bphc_[A-Za-z0-9]+/.test(src)).toBe(false);
    }
  });
});
