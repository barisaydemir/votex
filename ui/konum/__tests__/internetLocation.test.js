import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COURSE_MIN_MOVE_M,
  GPS_REFERENCE_UNKNOWN_SOURCE,
  NET_AREA_SYMBOL_NOTE,
  NET_AUTO_STOP_AFTER_FAILURES,
  NET_COMPASS_POINTS,
  NET_COURSE_MIXED_SOURCE_REASON,
  NET_DESKTOP_PERMISSION_NOTE,
  NET_DEVICE_CACHE_MAX_AGE_MS,
  NET_INTERVAL_SECONDS,
  NET_FORMAT_IDS,
  NET_PROVIDERS,
  NET_SOURCE_IDS,
  NET_OFFLINE_REASON,
  NET_STATE_STORAGE_KEY,
  NET_STATE_VERSION,
  ageText,
  browserLocation,
  browserPermissionState,
  compassPointName,
  fetchInternetLocation,
  formatCoordinate,
  formatDistanceM,
  gpsReferenceText,
  headingFor,
  manualFix,
  manualGapText,
  migrateState,
  netAutoStopStatus,
  netLocationCopyText,
  netLocationHeadingText,
  netLocationModel,
  netLocationNotes,
  netLocationSummary,
  netLocationTargetText,
  netLocationUncertainty,
  normaliseFix,
  normaliseSettings,
  normaliseState,
  normaliseTarget,
  osmUrl,
  parseProviderPayload,
  readNetState,
  rememberNetState,
  sourceText,
  writeNetState,
} from "../internetLocation.js";
import { NET_PANEL_IDS } from "../internetLocationPanel.js";

/** Sabit "şimdi" — testte saat okunmaz (deterministik yaş metni). */
const NOW = 1_700_000_000_000;

/** Konum kaydı üreticisi (ölçülen alanlar dışında alan taşımaz). */
function fixAt(lat, lon, extra = {}) {
  return { lat, lon, at: NOW - 5000, place: "", provider: "test", source: "ip", ...extra };
}

describe("internetLocation — servis yanıtları", () => {
  it("ipwho.is gövdesini konuma çevirir", () => {
    const parsed = parseProviderPayload("ipwho.is", {
      success: true,
      latitude: 41.0082,
      longitude: 28.9784,
      city: "İstanbul",
      region: "İstanbul",
      country: "Türkiye",
    });
    expect(parsed).toMatchObject({
      ok: true,
      lat: 41.0082,
      lon: 28.9784,
      place: "İstanbul, İstanbul, Türkiye",
      provider: "ipwho.is",
    });
  });

  it("geojs.io dizge koordinatlarını sayıya çevirir", () => {
    const parsed = parseProviderPayload("geojs.io", {
      latitude: "39.9334",
      longitude: "32.8597",
      city: "Ankara",
      country: "Türkiye",
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.lat).toBeCloseTo(39.9334, 6);
    expect(parsed.lon).toBeCloseTo(32.8597, 6);
    expect(parsed.place).toBe("Ankara, Türkiye");
  });

  it("ipapi.co hata gövdesini sebeple reddeder", () => {
    const parsed = parseProviderPayload("ipapi.co", {
      error: true,
      reason: "RateLimited",
      latitude: 41,
      longitude: 29,
    });
    expect(parsed).toEqual({ ok: false, reason: "RateLimited" });
  });

  it("geçersiz koordinatı konum saymaz", () => {
    const parsed = parseProviderPayload("ipwho.is", {
      success: true,
      latitude: 123,
      longitude: 29,
    });
    expect(parsed.ok).toBe(false);
    expect(parsed.reason).toContain("koordinat");
  });

  it("servis listesi anahtarsız HTTPS adreslerdir", () => {
    expect(NET_PROVIDERS.map((p) => p.id)).toEqual(["ipwho.is", "geojs.io", "ipapi.co"]);
    for (const provider of NET_PROVIDERS) {
      expect(provider.url.startsWith("https://")).toBe(true);
    }
  });
});

describe("internetLocation — ağ yolu", () => {
  it("ilk servis hata verince sıradakine düşer", async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      if (url.includes("ipwho.is")) {
        return { ok: true, json: async () => ({ success: false, message: "kota" }) };
      }
      return {
        ok: true,
        json: async () => ({
          latitude: "41.01",
          longitude: "29.02",
          city: "İstanbul",
          country: "Türkiye",
        }),
      };
    };
    const result = await fetchInternetLocation({ fetchImpl, now: () => NOW });
    expect(result.ok).toBe(true);
    expect(result.provider).toBe("geojs.io");
    expect(result.source).toBe("ip");
    expect(result.at).toBe(NOW);
    expect(result.accuracyM).toBeNull();
    expect(calls.length).toBe(2);
  });

  it("tüm servisler düşerse sebebi ve denemeleri yazar", async () => {
    const fetchImpl = async () => {
      throw new Error("ağ yok");
    };
    const result = await fetchInternetLocation({ fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.attempts).toHaveLength(3);
    expect(result.reason).toContain("3 servis");
  });

  it("zaman aşımını 'zaman aşımı' diye adlandırır", async () => {
    const fetchImpl = async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    };
    const result = await fetchInternetLocation({ fetchImpl, timeoutMs: 1000 });
    expect(result.attempts[0].reason).toBe("zaman aşımı");
  });
});

describe("internetLocation — tarayıcı konumu", () => {
  it("izin verilen konumu doğruluk ve başlıkla taşır", async () => {
    const result = await browserLocation({
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41, longitude: 29, accuracy: 25, heading: 87 },
        }),
      },
      now: () => NOW,
    });
    expect(result).toMatchObject({
      ok: true,
      lat: 41,
      lon: 29,
      source: "device",
      provider: "tarayıcı/OS",
      accuracyM: 25,
      headingDeg: 87,
      at: NOW,
    });
  });

  it("izni reddedilen konumu gerekçesiyle reddeder", async () => {
    const result = await browserLocation({
      geolocation: {
        getCurrentPosition: (_ok, fail) => fail({ code: 1 }),
      },
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("izni");
  });

  it("tarayıcı konumu yoksa yol kapalıdır", async () => {
    const result = await browserLocation({ geolocation: null });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("yok");
  });

  it("masaüstü WebView'de tarayıcı konumu yoksa IP yolunu söyler", async () => {
    const result = await browserLocation({ geolocation: null, desktop: true });
    expect(result).toMatchObject({ ok: false, permission: "unavailable" });
    expect(result.reason).toContain("WebView");
    expect(result.reason).toContain("IP konumunu kullan");
  });

  it("tarayıcı düzeltmesinin yaşını gerçek zaman damgasından yazar", async () => {
    // Önbellekten gelen düzeltme "az önce" YAZILMAZ: yaş `position.timestamp`ten
    // gelir ve ESKİ kapısı gerçekten tetiklenir (eski kod `at: now()` diyordu).
    const result = await browserLocation({
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41, longitude: 29 },
          timestamp: NOW - 11 * 60_000,
        }),
      },
      now: () => NOW,
    });
    expect(result.at).toBe(NOW - 11 * 60_000);

    const model = netLocationModel({ fix: result, now: NOW });
    expect(model.ageMs).toBe(11 * 60_000);
    expect(model.stale).toBe(true);
    expect(netLocationSummary(model)).toContain("11 dk önce");
    expect(netLocationSummary(model)).toContain("ESKİ");
  });

  it("makul olmayan zaman damgasında şimdiye düşer", async () => {
    const at = async (timestamp) => (await browserLocation({
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41, longitude: 29 },
          timestamp,
        }),
      },
      now: () => NOW,
    })).at;
    expect(await at(undefined)).toBe(NOW);
    expect(await at(0)).toBe(NOW);
    expect(await at(-5)).toBe(NOW);
    expect(await at("yok")).toBe(NOW);
    expect(await at(NOW + 60_000)).toBe(NOW);
    expect(await at(NOW - 1000)).toBe(NOW - 1000);
  });

  it("önbellek yaşı çağrıdan gelir: otomatik tur 60 s, elle arama 0", async () => {
    const options = [];
    const geolocation = {
      getCurrentPosition: (ok, _fail, opts) => {
        options.push(opts);
        ok({ coords: { latitude: 41, longitude: 29 } });
      },
    };
    await browserLocation({ geolocation, now: () => NOW });
    await browserLocation({ geolocation, now: () => NOW, maximumAgeMs: 0 });
    expect(options[0].maximumAge).toBe(NET_DEVICE_CACHE_MAX_AGE_MS);
    expect(options[1].maximumAge).toBe(0);
  });

  it("izin zaten kapalıysa istek beklemeden masaüstü sebebini yazar", async () => {
    const getCurrentPosition = vi.fn();
    const result = await browserLocation({
      geolocation: { getCurrentPosition },
      desktop: true,
      permissions: { query: async () => ({ state: "denied" }) },
    });
    expect(result).toMatchObject({ ok: false, permission: "denied" });
    expect(result.reason).toContain("engellendi");
    expect(result.reason).toContain("IP konumunu kullan");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("masaüstünde izin 'prompt' ise isteği BAŞLATIR — karar uygulamanın isteminde", async () => {
    // #1: WebView2 istemini Rust köprüsü bastırır ve kararı uygulama verir;
    // istek askıda kalır, bu yüzden panelin isteği BAŞLATMASI gerekir.
    const getCurrentPosition = vi.fn((ok) => ok({
      coords: { latitude: 41, longitude: 29 },
      timestamp: NOW,
    }));
    const result = await browserLocation({
      geolocation: { getCurrentPosition },
      desktop: true,
      permissions: { query: async () => ({ state: "prompt" }) },
      now: () => NOW,
    });
    expect(result).toMatchObject({ ok: true, source: "device" });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    // İzin verilince tarayıcı yolu da aynı sözleşmeyi kullanır.
    const browser = await browserLocation({
      geolocation: { getCurrentPosition },
      permissions: { query: async () => ({ state: "prompt" }) },
      now: () => NOW,
    });
    expect(browser).toMatchObject({ ok: true, source: "device" });
  });

  it("izin durumu okunamazsa 'bilinmiyor' der, izin uydurmaz", async () => {
    expect((await browserPermissionState({ permissions: null })).state).toBe("unknown");
    const thrown = await browserPermissionState({
      permissions: {
        query: () => {
          throw new Error("kapalı");
        },
      },
    });
    expect(thrown).toMatchObject({ state: "unknown", reason: "kapalı" });
    const rejected = await browserPermissionState({
      permissions: { query: () => Promise.reject(new Error("reddedildi")) },
    });
    expect(rejected.state).toBe("unknown");
  });

  it("yanıt vermeyen tarayıcı konumu paneli sonsuza kadar bekletmez", async () => {
    const result = await browserLocation({
      geolocation: { getCurrentPosition: () => {} },
      guardMs: 120,
      desktop: true,
    });
    expect(result).toMatchObject({ ok: false, permission: "timeout" });
    expect(result.reason).toContain("yanıt vermedi");
    expect(result.reason).toContain("IP konumunu kullan");
  });
});

describe("internetLocation — yön kararı", () => {
  it("hedef kuzeydeyse 0°, doğudaysa 90° kerteriz verir", () => {
    const fix = fixAt(41, 29);
    const north = headingFor({ fix, target: { lat: 41.01, lon: 29 } });
    expect(north.source).toBe("target");
    expect(north.deg === 0 || north.deg > 359.9).toBe(true);
    const east = headingFor({ fix, target: { lat: 41, lon: 29.01 } });
    expect(east.deg).toBeGreaterThan(89.5);
    expect(east.deg).toBeLessThan(90.5);
    expect(east.distanceM).toBeGreaterThan(800);
  });

  it("hedef yokken sensör başlığını kullanır", () => {
    const heading = headingFor({ fix: fixAt(41, 29, { headingDeg: 270 }) });
    expect(heading).toMatchObject({ deg: 270, source: "device" });
    expect(heading.name.short).toBe("B");
  });

  it("hareket yönünü yalnız asgari yer değişiminde üretir", () => {
    const device = (lat, lon, extra = {}) => fixAt(lat, lon, {
      source: "device",
      provider: "tarayıcı/OS",
      ...extra,
    });
    const previous = device(41, 29, { at: NOW - 20000 });
    const moved = device(41, 29.01);
    const heading = headingFor({ fix: moved, previousFix: previous });
    expect(heading.source).toBe("course");
    expect(heading.deg).toBeGreaterThan(85);
    expect(heading.deg).toBeLessThan(95);
    expect(heading.distanceM).toBeGreaterThan(COURSE_MIN_MOVE_M);

    const tiny = headingFor({
      fix: device(41, 29.0001),
      previousFix: device(41, 29, { at: NOW - 20000 }),
    });
    expect(tiny.deg).toBeNull();
    expect(tiny.reason).toContain("hedef");
  });

  it("iki IP düzeltmesinden hareket yönü üretmez (şehir düzeyi sıçrama)", () => {
    // Sabit makinede servis değişimi bile yüzlerce metre "hareket" gibi görünür;
    // eski kod bundan ok çiziyordu.
    const heading = headingFor({
      fix: fixAt(41, 29.01),
      previousFix: fixAt(41, 29, { at: NOW - 20000, provider: "geojs.io" }),
    });
    expect(heading).toMatchObject({ deg: null, source: null, name: null, distanceM: null });
    expect(heading.reason).toBe(NET_COURSE_MIXED_SOURCE_REASON);
    expect(heading.reason).toContain("ölçülmedi");
  });

  it("karışık kaynakta (biri cihaz biri IP) hareket yönü üretmez", () => {
    const heading = headingFor({
      fix: fixAt(41, 29.01, { source: "device", provider: "tarayıcı/OS" }),
      previousFix: fixAt(41, 29, { at: NOW - 20000 }),
    });
    expect(heading.source).toBeNull();
    expect(heading.reason).toBe(NET_COURSE_MIXED_SOURCE_REASON);
  });

  it("farklı sağlayıcıdan cihaz düzeltmelerinde hareket yönü üretmez", () => {
    const heading = headingFor({
      fix: fixAt(41, 29.01, { source: "device", provider: "GPS-A" }),
      previousFix: fixAt(41, 29, {
        at: NOW - 20000,
        source: "device",
        provider: "GPS-B",
      }),
    });
    expect(heading.source).toBeNull();
    expect(heading.reason).toBe(NET_COURSE_MIXED_SOURCE_REASON);
  });

  it("kaynak yoksa açı uydurmaz", () => {
    const heading = headingFor({ fix: fixAt(41, 29) });
    expect(heading).toMatchObject({ deg: null, source: null, name: null });
    expect(heading.reason).toContain("ölçülmedi");
  });
});

describe("internetLocation — biçim ve model", () => {
  it("ondalık ve DMS koordinatı Türkçe yön harfleriyle yazar", () => {
    const point = { lat: 41.0082, lon: 28.9784 };
    expect(formatCoordinate(point)).toBe("41,008200° K · 28,978400° D");
    const dms = formatCoordinate(point, { format: "dms" });
    expect(dms).toContain("°");
    expect(dms).toContain('"K');
    expect(dms).toContain('"D');
    expect(dms).not.toContain("N");
    expect(dms).not.toContain("E");
  });

  it("mesafeyi metre/km olarak okunur yazar", () => {
    expect(formatDistanceM(845)).toBe("845 m");
    expect(formatDistanceM(12345)).toBe("12,3 km");
    expect(formatDistanceM(150000)).toBe("150 km");
    expect(formatDistanceM(null)).toBe("—");
  });

  it("8 yönlü gülü doğru noktaya oturtur", () => {
    expect(compassPointName(359).short).toBe("K");
    expect(compassPointName(45).name).toBe("kuzeydoğu");
    expect(compassPointName(200).short).toBe("G");
    expect(NET_COMPASS_POINTS).toHaveLength(8);
  });

  it("yaş metni yaşı yazar, negatif yaşı uydurmaz", () => {
    expect(ageText(10_000)).toBe("az önce");
    expect(ageText(3 * 60_000)).toBe("3 dk önce");
    expect(ageText(2 * 3600_000)).toBe("2 sa önce");
    expect(ageText(-5)).toBe("—");
  });

  it("model eski konumu ESKİ diye işaretler", () => {
    const model = netLocationModel({
      fix: fixAt(41, 29, { provider: "ipwho.is", at: NOW - 11 * 60_000 }),
      now: NOW,
    });
    expect(model.ok).toBe(true);
    expect(model.stale).toBe(true);
    expect(netLocationSummary(model)).toContain("ESKİ");
    expect(netLocationSummary(model)).toContain("ipwho.is");
  });

  it("durum satırında kaynak etiketi BİR kez geçer", () => {
    const device = netLocationModel({
      fix: fixAt(41, 29, { at: NOW - 5000, source: "device", provider: "tarayıcı/OS" }),
      now: NOW,
    });
    expect(netLocationSummary(device)).toBe("tarayıcı/OS · az önce");

    const ip = netLocationModel({
      fix: fixAt(41, 29, { at: NOW - 5000, provider: "ipwho.is" }),
      now: NOW,
    });
    expect(netLocationSummary(ip)).toBe("ağ (IP) · ipwho.is · az önce");
  });

  it("hedef satırı hedefe kerterizi ve mesafeyi yazar", () => {
    const model = netLocationModel({
      fix: fixAt(41, 29),
      target: { lat: 41, lon: 29.1 },
      now: NOW,
    });
    expect(netLocationHeadingText(model)).toContain("hedefe kerteriz");
    expect(netLocationHeadingText(model)).toContain("km");
    const line = netLocationTargetText({ lat: 41, lon: 29.1 }, model.heading);
    expect(line).toContain("hedef:");
    expect(line).toContain("km");
  });

  it("kaynak notu IP sınırını ve gizliliği söyler", () => {
    expect(netLocationNotes("ip")).toContain("şehir düzeyi");
    expect(netLocationNotes("ip")).toContain("IP adresi");
    expect(netLocationNotes("device")).toContain("izin");
    expect(netLocationNotes("device")).toContain("pusula yok");
  });

  it("otomatik yenileme notu gizlilik cümlesini periyodik sorguyla değiştirir", () => {
    expect(netLocationNotes("ip", { auto: true })).toContain("periyodik");
    expect(netLocationNotes("ip", { auto: false })).toContain("yalnız istendiğinde");
  });

  it("masaüstü notu iznin uygulama isteminde olduğunu ve IP yolunu söyler", () => {
    for (const source of ["device", "auto"]) {
      const note = netLocationNotes(source, { desktop: true });
      expect(note).toContain(NET_DESKTOP_PERMISSION_NOTE);
      expect(note).toContain("uygulamanın kendi istemine");
      expect(note.startsWith(NET_DESKTOP_PERMISSION_NOTE)).toBe(true);
    }
    expect(netLocationNotes("ip", { desktop: true })).not.toContain("uygulamanın kendi istemine");
    expect(NET_DESKTOP_PERMISSION_NOTE).toContain("IP konumunu kullan");
  });

  it("izin sorgusu sessiz kalırsa sınırlı sürede 'bilinmiyor' döner", async () => {
    const result = await browserPermissionState({
      permissions: { query: () => new Promise(() => {}) },
      timeoutMs: 60,
    });
    expect(result).toMatchObject({ state: "unknown", reason: "izin sorgusu yanıt vermedi" });
  });
});

describe("internetLocation — ayar kaydı", () => {
  it("bozuk ayarı varsayılana düşürür, hedefi korur", () => {
    const settings = normaliseSettings({
      source: "uydurma",
      intervalSec: 7,
      format: "x",
      target: { lat: 41, lon: 29 },
    });
    expect(settings).toEqual({
      source: "ip",
      intervalSec: 0,
      format: "decimal",
      target: { lat: 41, lon: 29 },
      manual: null,
    });
  });

  it("geçersiz hedefi ve konumu kayda almaz", () => {
    expect(normaliseTarget({ lat: 100, lon: 0 })).toBeNull();
    expect(normaliseFix({ lat: 41, lon: 29, at: 0 })).toBeNull();
    expect(normaliseFix({ lat: 41, lon: 29, at: NOW, headingDeg: 400 }).headingDeg)
      .toBeCloseTo(40, 6);
  });

  it("depoya yazar, okur ve tek alanı günceller", () => {
    const store = new Map();
    const storage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
    };
    const state = writeNetState({
      settings: { source: "auto", intervalSec: 300, format: "dms" },
      last: fixAt(41, 29, { place: "İstanbul" }),
    }, storage);
    expect(state.settings.source).toBe("auto");
    expect(JSON.parse(store.get(NET_STATE_STORAGE_KEY)).settings.intervalSec).toBe(300);

    const read = readNetState(storage);
    expect(read.settings.format).toBe("dms");
    expect(read.last.place).toBe("İstanbul");

    const updated = rememberNetState({ settings: { ...read.settings, source: "device" } }, storage);
    expect(updated.settings.source).toBe("device");
    expect(updated.last.lat).toBe(41);
  });

  it("depo erişilemezse varsayılan döner (istisna yok)", () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error("kapalı");
      }),
      setItem: vi.fn(() => {
        throw new Error("kapalı");
      }),
    };
    expect(readNetState(storage).settings.source).toBe("ip");
    expect(() => writeNetState({}, storage)).not.toThrow();
  });

  it("durum normalizasyonu settings/last yapısını kurar", () => {
    const state = normaliseState({ settings: { source: "device" } });
    expect(state.version).toBe(NET_STATE_VERSION);
    expect(state.version).toBe(2);
    expect(state.settings.source).toBe("device");
    expect(state.settings.manual).toBeNull();
    expect(state.last).toBeNull();
  });

  it("v1 kaydını v2'ye taşır — kayıt silinmez, elle alanı varsayılanla gelir", () => {
    const migrated = migrateState({
      version: 1,
      settings: { source: "device", intervalSec: 60, format: "dms", target: { lat: 41, lon: 29 } },
      last: fixAt(41.01, 29.01, { place: "İstanbul" }),
    });
    expect(migrated.version).toBe(2);
    expect(migrated.settings.manual).toBeNull();
    expect(migrated.settings.intervalSec).toBe(60);
    expect(migrated.last.lat).toBe(41.01);

    const state = normaliseState(migrated);
    expect(state.version).toBe(2);
    expect(state.settings.source).toBe("device");
    expect(state.settings.target).toEqual({ lat: 41, lon: 29 });
    expect(state.last.place).toBe("İstanbul");
  });

  it("sürüm alanı olmayan düz kaydı da taşır (ayarlar korunur)", () => {
    const state = normaliseState({
      source: "auto",
      intervalSec: 300,
      format: "dms",
      target: { lat: 41, lon: 29 },
    });
    expect(state.version).toBe(2);
    expect(state.settings.source).toBe("auto");
    expect(state.settings.intervalSec).toBe(300);
    expect(state.settings.target).toEqual({ lat: 41, lon: 29 });
  });

  it("v2 kaydındaki elle girdiyi korur", () => {
    const state = normaliseState({
      version: 2,
      settings: { source: "manual", manual: { lat: 41.1, lon: 29.1 } },
    });
    expect(state.settings.source).toBe("manual");
    expect(state.settings.manual).toEqual({ lat: 41.1, lon: 29.1 });
  });

  it("elle girdi DOĞRULANMADI diye etiketlenir (0,0 uydurulmaz)", () => {
    const fix = manualFix({ lat: 41.0182, lon: 28.9784 }, { now: () => NOW });
    expect(fix).toMatchObject({
      source: "manual",
      provider: "operatör girdisi",
      at: NOW,
      accuracyM: null,
      headingDeg: null,
    });
    const model = netLocationModel({ fix, now: NOW });
    expect(netLocationSummary(model)).toBe("operatör girdisi · doğrulanmadı · az önce");
    expect(sourceText(model.fix)).toBe("operatör girdisi");
    expect(manualFix({ lat: 100, lon: 0 }, { now: () => NOW })).toBeNull();
    expect(manualFix(null, { now: () => NOW })).toBeNull();
  });

  it("belirsizlik görünür: IP şehir, tarayıcı ±, elle doğrulanmadı (daire ölçekli değil)", () => {
    const city = netLocationUncertainty(netLocationModel({ fix: fixAt(41, 29), now: NOW }));
    expect(city.kind).toBe("city");
    expect(city.accuracyM).toBeNull();
    expect(city.text).toContain("şehir düzeyi");
    expect(city.text).toContain("ölçülmüş doğruluk yok");
    expect(city.areaNote).toBe(NET_AREA_SYMBOL_NOTE);

    const measured = netLocationUncertainty(netLocationModel({
      fix: fixAt(41, 29, { source: "device", provider: "tarayıcı/OS", accuracyM: 30 }),
      now: NOW,
    }));
    expect(measured.kind).toBe("measured");
    expect(measured.text).toContain("±30 m");
    expect(measured.symbolRadius).toBeGreaterThanOrEqual(10);
    expect(measured.symbolRadius).toBeLessThanOrEqual(34);

    const manual = netLocationUncertainty(netLocationModel({
      fix: manualFix({ lat: 41, lon: 29 }, { now: () => NOW }),
      now: NOW,
    }));
    expect(manual.kind).toBe("unverified");
    expect(manual.text).toContain("doğrulanmadı");

    const none = netLocationUncertainty(netLocationModel({ now: NOW }));
    expect(none.kind).toBe("none");
    expect(none.symbolRadius).toBe(0);
  });

  it("ağ yokken istek HİÇ başlatılmaz (zaman aşımı beklenmez)", async () => {
    const fetchImpl = vi.fn();
    const result = await fetchInternetLocation({ fetchImpl, online: false });
    expect(result.ok).toBe(false);
    expect(result.offline).toBe(true);
    expect(result.reason).toBe(NET_OFFLINE_REASON);
    expect(result.attempts).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("otomatik tur durunca 'N kez denendi, durduruldu — elle yenileyin' der", () => {
    expect(netAutoStopStatus(3)).toBe("3 kez denendi, durduruldu — elle yenileyin");
    expect(netAutoStopStatus(NET_AUTO_STOP_AFTER_FAILURES)).toContain(
      `${NET_AUTO_STOP_AFTER_FAILURES} kez denendi`,
    );
    expect(netAutoStopStatus(null)).toContain(`${NET_AUTO_STOP_AFTER_FAILURES} kez denendi`);
    expect(NET_AUTO_STOP_AFTER_FAILURES).toBe(3);
  });

  it("OSM bağlantısı ve kopya satırı kaynağı/yaşı taşır", () => {
    const model = netLocationModel({
      fix: fixAt(41.0082, 28.9784, { place: "İstanbul", provider: "ipwho.is" }),
      now: NOW,
    });
    const url = osmUrl({ lat: 41.0082, lon: 28.9784 });
    expect(url.startsWith("https://www.openstreetmap.org/")).toBe(true);
    expect(url).toContain("mlat=41.008200");
    expect(url).toContain("mlon=28.978400");
    expect(url).toContain("#map=15/");
    expect(osmUrl(null)).toBe("");
    expect(osmUrl({ lat: 100, lon: 0 })).toBe("");

    const copy = netLocationCopyText(model);
    expect(copy).toContain("41,008200° K");
    expect(copy).toContain("İstanbul");
    expect(copy).toContain("ağ (IP)");
    expect(copy).toContain("az önce");
    expect(netLocationCopyText(netLocationModel({ now: NOW }))).toBe("");

    const manualCopy = netLocationCopyText(netLocationModel({
      fix: manualFix({ lat: 41, lon: 29 }, { now: () => NOW }),
      now: NOW,
    }));
    expect(manualCopy).toContain("operatör girdisi");
    expect(manualCopy).toContain("doğrulanmadı");
  });

  it("elle girdi ile ağ konumu arasındaki mesafeyi yazar (tek jeodezi)", () => {
    expect(manualGapText({ lat: 41, lon: 29 }, null)).toBe("");
    const near = manualGapText({ lat: 41, lon: 29 }, { lat: 41, lon: 29.0001 });
    expect(near).toContain("uyuşuyor");
    const far = manualGapText({ lat: 41, lon: 29 }, { lat: 41, lon: 29.1 });
    expect(far).toContain("ayrı");
    expect(far).toContain("km");
  });

  it("GPS referansı kökenini (kaynak + yaş + belirsizlik) yazar; meta yoksa uydurmaz", () => {
    expect(gpsReferenceText(null)).toBe(GPS_REFERENCE_UNKNOWN_SOURCE);
    expect(gpsReferenceText({})).toBe(GPS_REFERENCE_UNKNOWN_SOURCE);
    expect(gpsReferenceText({ source: "uydurma" })).toBe(GPS_REFERENCE_UNKNOWN_SOURCE);

    const ip = gpsReferenceText({ source: "ip", at: NOW - 120_000 }, { now: NOW });
    expect(ip).toBe("kaynak: ağ (IP) · 2 dk önce · şehir düzeyi");

    const device = gpsReferenceText({ source: "device", at: NOW, accuracyM: 30 }, { now: NOW });
    expect(device).toBe("kaynak: tarayıcı/OS · az önce · ±30 m");
    expect(gpsReferenceText({ source: "device" }, { now: NOW })).toBe(
      "kaynak: tarayıcı/OS · doğruluk ölçülmedi",
    );

    const manual = gpsReferenceText({ source: "manual", at: NOW }, { now: NOW });
    expect(manual).toBe("kaynak: operatör girdisi · az önce · doğrulanmadı");
  });
});

describe("internetLocation — index.html seçenek sözleşmesi", () => {
  const html = readFileSync(join(process.cwd(), "index.html"), "utf8");

  function optionValues(selectId) {
    const start = html.indexOf(`id="${selectId}"`);
    expect(start).toBeGreaterThan(-1);
    const end = html.indexOf("</select>", start);
    const block = html.slice(start, end);
    return [...block.matchAll(/value="([^"]+)"/g)].map((match) => match[1]);
  }

  it("kaynak/aralık/biçim seçenekleri modül sabitleriyle birebir", () => {
    expect(optionValues("netkonum-source")).toEqual([...NET_SOURCE_IDS]);
    expect(optionValues("netkonum-interval")).toEqual(NET_INTERVAL_SECONDS.map(String));
    expect(optionValues("netkonum-format")).toEqual([...NET_FORMAT_IDS]);
  });

  it("panel düğüm kimliklerinin hepsi markupta var", () => {
    // Panel ile HTML arasındaki kimlik sözleşmesi: biri silinirse panel sessizce
    // ölü kalmasın (gerçek DOM testi yerine kaynak düzeyi kilit).
    for (const id of Object.values(NET_PANEL_IDS)) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});
