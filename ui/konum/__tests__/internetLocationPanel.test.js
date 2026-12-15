import { describe, expect, it, vi } from "vitest";
import {
  NET_PANEL_IDS,
  PREPARING_TEXT,
  bindInternetLocationPanel,
} from "../internetLocationPanel.js";
import {
  NET_AREA_SYMBOL_NOTE,
  NET_AUTO_STOP_AFTER_FAILURES,
  NET_DEVICE_CACHE_MAX_AGE_MS,
  NET_OFFLINE_REASON,
  NET_STATE_STORAGE_KEY,
  formatCoordinate,
} from "../internetLocation.js";

const NOW = 1_700_000_000_000;

/** Yalnız bu panelin kullandığı DOM API'sini taşıyan sahte düğüm. */
function makeEl(id) {
  return {
    id,
    textContent: "",
    value: "",
    disabled: false,
    style: {},
    dataset: {},
    _attrs: {},
    _handlers: {},
    setAttribute(name, value) {
      this._attrs[name] = String(value);
    },
    getAttribute(name) {
      return this._attrs[name] ?? null;
    },
    addEventListener(type, fn) {
      (this._handlers[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this._handlers[type];
      const index = list ? list.indexOf(fn) : -1;
      if (index >= 0) list.splice(index, 1);
    },
  };
}

function makeDoc() {
  const els = new Map();
  for (const id of Object.values(NET_PANEL_IDS)) els.set(id, makeEl(id));
  const doc = {
    els,
    visibilityState: "visible",
    getElementById: (id) => els.get(id) || null,
    _listeners: {},
    addEventListener(type, fn) {
      (this._listeners[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this._listeners[type];
      const index = list ? list.indexOf(fn) : -1;
      if (index >= 0) list.splice(index, 1);
    },
    root: { getElementById: (id) => els.get(id) || null },
    fire(id, type = "click") {
      for (const fn of els.get(id)?._handlers?.[type] || []) fn({ type });
    },
    fireVisibility(state) {
      this.visibilityState = state;
      for (const fn of this._listeners.visibilitychange || []) fn({ type: "visibilitychange" });
    },
  };
  doc.root = doc;
  return doc;
}

function makeStorage(seed = null) {
  const store = new Map();
  if (seed) store.set(NET_STATE_STORAGE_KEY, JSON.stringify(seed));
  return {
    store,
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    saved: () => JSON.parse(store.get(NET_STATE_STORAGE_KEY) || "null"),
  };
}

function ipwhoPayload(lat = 41.0082, lon = 28.9784) {
  return {
    success: true,
    latitude: lat,
    longitude: lon,
    city: "İstanbul",
    country: "Türkiye",
  };
}

function fakeFetch(payload = ipwhoPayload()) {
  return vi.fn(async () => ({ ok: true, json: async () => payload }));
}

function makeTimers() {
  const intervals = [];
  const cleared = [];
  return {
    intervals,
    cleared,
    timers: {
      setInterval: (fn, ms) => {
        intervals.push({ fn, ms });
        return 42;
      },
      clearInterval: (id) => cleared.push(id),
    },
  };
}

function bind(doc, overrides = {}) {
  return bindInternetLocationPanel({
    root: doc.root,
    storage: overrides.storage || makeStorage(),
    fetchImpl: overrides.fetchImpl || fakeFetch(),
    geolocation: overrides.geolocation ?? null,
    permissions: overrides.permissions ?? null,
    desktop: overrides.desktop ?? false,
    notify: () => {},
    now: overrides.now || (() => NOW),
    timers: (overrides.timers || makeTimers()).timers,
    setGpsRef: overrides.setGpsRef || (() => {}),
    clearGpsRef: overrides.clearGpsRef || (() => {}),
    gpsState: overrides.gpsState || (() => ({ active: false })),
    online: overrides.online || (() => true),
    openUrl: overrides.openUrl || (() => {}),
    clipboard: overrides.clipboard ?? null,
  });
}

describe("internetLocationPanel — konum sorgusu", () => {
  it("IP konumunu koordinat/yer/kaynak satırlarına yazar", async () => {
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const api = bind(doc, { fetchImpl });
    await api.refresh();

    expect(doc.els.get(NET_PANEL_IDS.coords).textContent).toBe("41,008200° K · 28,978400° D");
    expect(doc.els.get(NET_PANEL_IDS.place).textContent).toContain("İstanbul");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("ipwho.is");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("ağ (IP)");
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("ölçülmedi");
    expect(doc.els.get(NET_PANEL_IDS.useGps).disabled).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("açılışta kayıtlı son konumu yaş etiketiyle gösterir, ağ isteği yapmaz", () => {
    const storage = makeStorage({
      settings: { source: "ip", intervalSec: 0, format: "decimal" },
      last: {
        lat: 39.9334,
        lon: 32.8597,
        at: NOW - 5 * 60_000,
        place: "Ankara",
        provider: "geojs.io",
        source: "ip",
      },
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    bind(doc, { storage, fetchImpl });

    expect(doc.els.get(NET_PANEL_IDS.coords).textContent).toContain("39,933400° K");
    expect(doc.els.get(NET_PANEL_IDS.place).textContent).toContain("Ankara");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("5 dk önce");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("tarayıcı/OS kaynağında ağ yoluna düşmez ve doğruluğu yazar", async () => {
    const storage = makeStorage({
      settings: { source: "device", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const api = bind(doc, {
      storage,
      fetchImpl,
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41.01, longitude: 29.02, accuracy: 30 },
        }),
      },
    });
    await api.refresh();

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(doc.els.get(NET_PANEL_IDS.place).textContent).toContain("±30 m");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("tarayıcı/OS");
  });

  it("ikinci bağlama çift dinleyici kurmaz", () => {
    const doc = makeDoc();
    const first = bind(doc);
    expect(first).not.toBe(false);
    const second = bind(doc);
    expect(second).toBe(false);
    first.destroy();
  });

  it("panel kimlikleri benzersizdir; GPS durumu tek kimlik taşır", () => {
    // `gpsRef`/`gpsStatus` aynı id'yi gösteriyordu: biri sessizce ölü kalmıştı.
    const ids = Object.values(NET_PANEL_IDS);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("markup'ta kapalı gelen düğmeyi bağlanınca açar; destroy kapatır", () => {
    const doc = makeDoc();
    const btn = doc.els.get(NET_PANEL_IDS.fetch);
    // `index.html` düğmeyi kapalı ve 'hazırlanıyor' satırıyla getirir.
    btn.disabled = true;
    doc.els.get(NET_PANEL_IDS.status).textContent = PREPARING_TEXT;

    const api = bind(doc);
    expect(btn.disabled).toBe(false);
    expect(btn.dataset.netKonumBound).toBe("1");
    // Bağlanınca satır 'hazırlanıyor'da kalmaz (konum modeli yazılır).
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).not.toContain("hazırlanıyor");

    api.destroy();
    expect(btn.disabled).toBe(true);
    expect(btn.dataset.netKonumBound).toBeUndefined();
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toBe(PREPARING_TEXT);
  });

  it("destroy tüm dinleyicileri söker; sonraki tıklama istek üretmez", async () => {
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const api = bind(doc, { fetchImpl });
    await api.refresh();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    api.destroy();
    expect(doc.els.get(NET_PANEL_IDS.fetch)._handlers.click).toHaveLength(0);
    expect(doc.els.get(NET_PANEL_IDS.targetSet)._handlers.click).toHaveLength(0);
    expect(doc.els.get(NET_PANEL_IDS.fetch).dataset.netKonumBound).toBeUndefined();
    // Söküldükten sonra tıklama sessizce yutulmaz: düğme kapalı, satır dürüst.
    expect(doc.els.get(NET_PANEL_IDS.fetch).disabled).toBe(true);
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toBe(PREPARING_TEXT);

    doc.fire(NET_PANEL_IDS.fetch);
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Temizlikten sonra yeniden bağlanabilir (tek sefer bayrağı silindi).
    const again = bind(doc, { fetchImpl });
    expect(again).not.toBe(false);
    again.destroy();
  });

  it("otomatik kaynakta tarayıcı izni yoksa IP'ye düşer ve iki sebebi yazar", async () => {
    const storage = makeStorage({
      settings: { source: "auto", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const api = bind(doc, {
      storage,
      fetchImpl,
      geolocation: { getCurrentPosition: (_ok, fail) => fail({ code: 1 }) },
    });
    await api.refresh();
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("ipwho.is");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("tüm yollar düşerse durum satırı sebebi yazar", async () => {
    const doc = makeDoc();
    const api = bind(doc, {
      fetchImpl: vi.fn(async () => {
        throw new Error("ağ yok");
      }),
    });
    await api.refresh();
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("konum alınamadı");
    expect(doc.els.get(NET_PANEL_IDS.useGps).disabled).toBe(true);
  });

  it("masaüstünde tarayıcı kaynağı açılışta iznin uygulama isteminde olduğunu yazar", () => {
    const storage = makeStorage({
      settings: { source: "device", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    bind(doc, { storage, fetchImpl, desktop: true });

    // Açılışta ağ isteği YOK; not satırı masaüstü sınırını söyler.
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("uygulamanın kendi istemine");
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("IP konumunu kullan");
  });

  it("masaüstünde izin kapalıysa durum satırı IP yolunu söyler", async () => {
    const storage = makeStorage({
      settings: { source: "device", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const getCurrentPosition = vi.fn();
    const api = bind(doc, {
      storage,
      fetchImpl,
      desktop: true,
      geolocation: { getCurrentPosition },
      permissions: { query: async () => ({ state: "denied" }) },
    });
    await api.refresh();

    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("engellendi");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("IP konumunu kullan");
    expect(doc.els.get(NET_PANEL_IDS.fetch).disabled).toBe(false);
    // "device" kaynağı IP servisine düşmez; istek hiç başlamaz.
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("izin reddi (kod 1) masaüstünde IP yolunu söyler", async () => {
    const storage = makeStorage({
      settings: { source: "auto", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const api = bind(doc, {
      storage,
      fetchImpl,
      desktop: true,
      geolocation: { getCurrentPosition: (_ok, fail) => fail({ code: 1 }) },
    });
    await api.refresh();

    // "auto": tarayıcı reddi → IP yolu DENENİR (tek sebep değil, iki yol).
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("ipwho.is");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("ağ (IP)");
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("uygulamanın kendi istemine");
  });

  it("elle 'Konumu bul' önbelleğe izin vermez, otomatik tur önbelleği kullanır", async () => {
    const storage = makeStorage({
      settings: { source: "device", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const timers = makeTimers();
    const options = [];
    bind(doc, {
      storage,
      timers,
      geolocation: {
        getCurrentPosition: (ok, _fail, opts) => {
          options.push(opts);
          ok({ coords: { latitude: 41, longitude: 29 }, timestamp: NOW });
        },
      },
    });

    doc.fire(NET_PANEL_IDS.fetch);
    await vi.waitFor(() => expect(options).toHaveLength(1));
    expect(options[0].maximumAge).toBe(0);

    // Otomatik tur aynı sınırı kullanmaz: önbellek kabul edilir.
    doc.els.get(NET_PANEL_IDS.interval).value = "60";
    doc.fire(NET_PANEL_IDS.interval, "change");
    timers.intervals[0].fn();
    await vi.waitFor(() => expect(options).toHaveLength(2));
    expect(options[1].maximumAge).toBe(NET_DEVICE_CACHE_MAX_AGE_MS);
  });

  it("tarayıcı düzeltmesinin yaşı gerçek zaman damgasından gelir ve ESKİ olur", async () => {
    const storage = makeStorage({
      settings: { source: "device", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const api = bind(doc, {
      storage,
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41, longitude: 29 },
          timestamp: NOW - 11 * 60_000,
        }),
      },
    });
    await api.refresh();

    const status = doc.els.get(NET_PANEL_IDS.status).textContent;
    expect(status).toContain("11 dk önce");
    expect(status).toContain("ESKİ");
  });

  it("iki IP düzeltmesinden yön oku çizmez (karışık kaynak 'ölçülmedi')", async () => {
    const storage = makeStorage();
    const doc = makeDoc();
    let clock = NOW;
    const payloads = [ipwhoPayload(41, 29), ipwhoPayload(41, 29.01)];
    const api = bind(doc, {
      storage,
      now: () => clock,
      fetchImpl: vi.fn(async () => ({ ok: true, json: async () => payloads.shift() })),
    });
    await api.refresh();
    clock += 5000;
    await api.refresh();

    const heading = doc.els.get(NET_PANEL_IDS.heading).textContent;
    expect(heading).toContain("hareket yönü için iki ölçüm de cihaz kaynaklı");
    expect(heading).not.toContain("hareket yönü ·");
    expect(doc.els.get(NET_PANEL_IDS.needle).style.display).toBe("none");
  });

  it("durum satırında kaynak etiketi bir kez geçer", async () => {
    const storage = makeStorage({
      settings: { source: "device", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const api = bind(doc, {
      storage,
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41, longitude: 29 },
          timestamp: NOW,
        }),
      },
    });
    await api.refresh();
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toBe("tarayıcı/OS · az önce");
  });
});

describe("internetLocationPanel — hedef ve GPS referansı", () => {
  it("hedef kaydedilince yön hedefe kerteriz olur", async () => {
    const storage = makeStorage();
    const doc = makeDoc();
    const api = bind(doc, { storage });
    await api.refresh();

    doc.els.get(NET_PANEL_IDS.targetLat).value = "41.0182";
    doc.els.get(NET_PANEL_IDS.targetLon).value = "28.9784";
    doc.fire(NET_PANEL_IDS.targetSet);

    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("hedefe kerteriz");
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("K");
    expect(doc.els.get(NET_PANEL_IDS.targetLine).textContent).toContain("hedef:");
    expect(storage.saved().settings.target).toEqual({ lat: 41.0182, lon: 28.9784 });
    expect(doc.els.get(NET_PANEL_IDS.needle).style.transform).toMatch(/^rotate\(/);
  });

  it("boş hedef 0,0 üretmez; geçersiz hedef yazılmaz", () => {
    const storage = makeStorage();
    const doc = makeDoc();
    bind(doc, { storage });
    doc.fire(NET_PANEL_IDS.targetSet);
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("hedef geçersiz");
    expect(storage.saved()).toBeNull();
  });

  it("hedef temizlenince yön kaynağı kalmaz", async () => {
    const storage = makeStorage({
      settings: {
        source: "ip",
        intervalSec: 0,
        format: "decimal",
        target: { lat: 41.0182, lon: 28.9784 },
      },
      last: null,
    });
    const doc = makeDoc();
    const api = bind(doc, { storage });
    await api.refresh();
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("hedefe kerteriz");

    doc.fire(NET_PANEL_IDS.targetClear);
    expect(storage.saved().settings.target).toBeNull();
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).not.toContain("hedefe kerteriz");
  });

  it("GPS referansına aktar bulunan koordinatı yerel (0,0) ile yazar", async () => {
    const doc = makeDoc();
    const captured = {};
    const api = bind(doc, {
      setGpsRef: (gps, local) => {
        captured.gps = gps;
        captured.local = local;
      },
      gpsState: () => ({
        active: Boolean(captured.gps),
        gpsRef: captured.gps || null,
      }),
    });
    await api.refresh();
    doc.fire(NET_PANEL_IDS.useGps);

    expect(captured.gps).toEqual({ lat: 41.0082, lon: 28.9784 });
    expect(captured.local).toEqual({ x: 0, z: 0 });
    expect(doc.els.get(NET_PANEL_IDS.gpsStatus).textContent).toContain("GPS referansı:");
    expect(doc.els.get(NET_PANEL_IDS.gpsStatus).textContent).toContain("41,008200° K");
  });
});

describe("internetLocationPanel — ayarlar ve yaşam döngüsü", () => {
  it("aralık/biçim değişikliği kaydedilir, zamanlayıcı kurulur", async () => {
    const storage = makeStorage();
    const doc = makeDoc();
    const timers = makeTimers();
    const api = bind(doc, { storage, timers });

    doc.els.get(NET_PANEL_IDS.interval).value = "60";
    doc.fire(NET_PANEL_IDS.interval, "change");
    expect(storage.saved().settings.intervalSec).toBe(60);
    expect(timers.intervals).toHaveLength(1);
    expect(timers.intervals[0].ms).toBe(60000);

    doc.els.get(NET_PANEL_IDS.format).value = "dms";
    doc.fire(NET_PANEL_IDS.format, "change");
    expect(storage.saved().settings.format).toBe("dms");

    await api.refresh();
    expect(doc.els.get(NET_PANEL_IDS.coords).textContent).toContain('"K');

    api.destroy();
    expect(timers.cleared).toContain(42);
  });

  it("kaynak değişikliği notu ve kaydı günceller", () => {
    const storage = makeStorage();
    const doc = makeDoc();
    bind(doc, { storage });
    doc.els.get(NET_PANEL_IDS.source).value = "device";
    doc.fire(NET_PANEL_IDS.source, "change");
    expect(storage.saved().settings.source).toBe("device");
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("izin");
  });

  it("otomatik yenileme notu periyodik sorguyu söyler", () => {
    const doc = makeDoc();
    const timers = makeTimers();
    bind(doc, { timers });
    doc.els.get(NET_PANEL_IDS.interval).value = "60";
    doc.fire(NET_PANEL_IDS.interval, "change");
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("periyodik");
  });
});

describe("internetLocationPanel — dürüstlük iyileştirmeleri", () => {
  it("belirsizliği görünür yazar: IP şehir, tarayıcı ± (daire ölçekli değil)", async () => {
    const doc = makeDoc();
    const api = bind(doc);
    await api.refresh();

    expect(doc.els.get(NET_PANEL_IDS.uncertainty).textContent).toContain("şehir düzeyi");
    expect(doc.els.get(NET_PANEL_IDS.area).getAttribute("r")).toBe("30");
    expect(doc.els.get(NET_PANEL_IDS.area).style.display).toBe("");

    const deviceDoc = makeDoc();
    const device = bind(deviceDoc, {
      storage: makeStorage({
        settings: { source: "device", intervalSec: 0, format: "decimal" },
        last: null,
      }),
      geolocation: {
        getCurrentPosition: (ok) => ok({
          coords: { latitude: 41, longitude: 29, accuracy: 30 },
          timestamp: NOW,
        }),
      },
    });
    await device.refresh();
    expect(deviceDoc.els.get(NET_PANEL_IDS.uncertainty).textContent).toContain("±30 m");
    expect(Number(deviceDoc.els.get(NET_PANEL_IDS.area).getAttribute("r"))).toBeGreaterThanOrEqual(10);
    expect(deviceDoc.els.get(NET_PANEL_IDS.uncertainty).textContent).not.toContain("şehir düzeyi");

    const emptyDoc = makeDoc();
    bind(emptyDoc);
    expect(emptyDoc.els.get(NET_PANEL_IDS.area).style.display).toBe("none");
    expect(emptyDoc.els.get(NET_PANEL_IDS.uncertainty).textContent).toBe("belirsizlik: —");
  });

  it("elle girdi kaydedilir: DOĞRULANMADI, ağ ile sapma satırı yazılır", async () => {
    const storage = makeStorage({
      settings: { source: "ip", intervalSec: 0, format: "decimal" },
      last: {
        lat: 41.0082,
        lon: 28.9784,
        at: NOW - 5000,
        place: "İstanbul",
        provider: "ipwho.is",
        source: "ip",
      },
    });
    const doc = makeDoc();
    bind(doc, { storage });

    doc.els.get(NET_PANEL_IDS.manualLat).value = "41.0182";
    doc.els.get(NET_PANEL_IDS.manualLon).value = "28.9784";
    doc.fire(NET_PANEL_IDS.manual);

    expect(storage.saved().settings.manual).toEqual({ lat: 41.0182, lon: 28.9784 });
    expect(storage.saved().settings.source).toBe("manual");
    expect(storage.saved().last.source).toBe("manual");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("operatör girdisi");
    expect(doc.els.get(NET_PANEL_IDS.uncertainty).textContent).toContain("doğrulanmadı");
    expect(doc.els.get(NET_PANEL_IDS.gap).textContent).toContain("elle ↔ ağ:");
    expect(doc.els.get(NET_PANEL_IDS.gap).textContent).toContain("ayrı");
  });

  it("elle kaynak ağ sorgulamaz; sapma bilinen ağ konumuyla yazılır", async () => {
    const storage = makeStorage({
      settings: {
        source: "manual",
        intervalSec: 0,
        format: "decimal",
        manual: { lat: 41.0182, lon: 28.9784 },
      },
      last: {
        lat: 41.0082,
        lon: 28.9784,
        at: NOW - 5000,
        place: "İstanbul",
        provider: "ipwho.is",
        source: "ip",
      },
    });
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const api = bind(doc, { storage, fetchImpl });
    await api.refresh();

    // Elle seçilen kaynak IP adresini servise YOLLAMAZ (istenmeyen istek yok).
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("operatör girdisi");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).not.toContain("konum alınamadı");
    expect(doc.els.get(NET_PANEL_IDS.gap).textContent).toContain("elle ↔ ağ:");
  });

  it("boş elle girdi 0,0 üretmez; geçersiz girdi yazılmaz", () => {
    const storage = makeStorage();
    const doc = makeDoc();
    bind(doc, { storage });
    doc.fire(NET_PANEL_IDS.manual);
    expect(doc.els.get(NET_PANEL_IDS.note).textContent).toContain("elle girdi geçersiz");
    expect(storage.saved()).toBeNull();

    doc.els.get(NET_PANEL_IDS.manualLat).value = "100";
    doc.els.get(NET_PANEL_IDS.manualLon).value = "29";
    doc.fire(NET_PANEL_IDS.manual);
    expect(storage.saved()).toBeNull();
  });

  it("ağ yokken ANINDA dürüst düşer: istek ve tarayıcı yolu denenmez", async () => {
    const doc = makeDoc();
    const fetchImpl = fakeFetch();
    const getCurrentPosition = vi.fn();
    const api = bind(doc, {
      fetchImpl,
      online: () => false,
      geolocation: { getCurrentPosition },
    });
    await api.refresh();

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("ağ yok");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).not.toContain("sorgulanıyor");
    expect(doc.els.get(NET_PANEL_IDS.fetch).disabled).toBe(false);
  });

  it("otomatik tur üst üste 3 hatadan sonra durur ve '3 kez denendi' yazar", async () => {
    const storage = makeStorage({
      settings: { source: "ip", intervalSec: 0, format: "decimal" },
      last: null,
    });
    const doc = makeDoc();
    const timers = makeTimers();
    const fetchImpl = vi.fn(async () => {
      throw new Error("ağ yok");
    });
    const api = bind(doc, { storage, timers, fetchImpl });
    // Otomatik turu AÇ: açılışta istek olmasın diye aralık sonradan kurulur.
    doc.els.get(NET_PANEL_IDS.interval).value = "900";
    doc.fire(NET_PANEL_IDS.interval, "change");
    expect(timers.intervals).toHaveLength(1);

    for (let i = 0; i < NET_AUTO_STOP_AFTER_FAILURES; i += 1) {
      await api.refresh();
    }
    expect(api.getState().failures).toBe(NET_AUTO_STOP_AFTER_FAILURES);
    expect(api.getState().autoStopped).toBe(true);
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("3 kez denendi, durduruldu");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("elle yenileyin");
    // Tur durdu: zamanlayıcı söküldü (boşa istek yok).
    expect(timers.cleared).toContain(42);

    // Elle istek sayacı sıfırlar; hata yine dürüst sebebi yazar.
    doc.fire(NET_PANEL_IDS.fetch);
    await vi.waitFor(() => expect(api.getState().failures).toBe(1));
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).not.toContain("sorgulanıyor");
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("konum alınamadı");
  });

  it("panel gizliyken otomatik tur durur, görünür olunca yaş etiketi tazelenir", async () => {
    const storage = makeStorage({
      settings: { source: "ip", intervalSec: 0, format: "decimal" },
      last: {
        lat: 41.0082,
        lon: 28.9784,
        at: NOW - 5 * 60_000,
        place: "İstanbul",
        provider: "ipwho.is",
        source: "ip",
      },
    });
    const doc = makeDoc();
    const timers = makeTimers();
    bind(doc, { storage, timers });
    // Açılışta istek olmasın diye tur sonradan açılır.
    doc.els.get(NET_PANEL_IDS.interval).value = "900";
    doc.fire(NET_PANEL_IDS.interval, "change");

    expect(timers.intervals).toHaveLength(1);
    expect(doc.els.get(NET_PANEL_IDS.status).textContent).toContain("5 dk önce");

    doc.fireVisibility("hidden");
    expect(timers.cleared).toContain(42);

    doc.fireVisibility("visible");
    expect(timers.intervals.length).toBeGreaterThan(1);
    expect(doc.els.get(NET_PANEL_IDS.coords).textContent).toContain("41,008200° K");
  });

  it("GPS referansına aktar kökeni yazar; referansı kaldır geri alır", async () => {
    const doc = makeDoc();
    const captured = { ref: null, cleared: 0 };
    const api = bind(doc, {
      setGpsRef: (gps, local, meta) => {
        captured.gps = gps;
        captured.local = local;
        captured.meta = meta;
        captured.ref = {
          source: meta.source,
          at: meta.at,
          accuracyM: meta.accuracyM,
          place: meta.place,
        };
      },
      clearGpsRef: () => {
        captured.cleared += 1;
        captured.ref = null;
      },
      gpsState: () => ({ active: Boolean(captured.ref), gpsRef: captured.ref ? { lat: 41.0082, lon: 28.9784 } : null, reference: captured.ref }),
      now: () => NOW,
    });
    await api.refresh();
    doc.fire(NET_PANEL_IDS.useGps);

    expect(captured.meta).toMatchObject({ source: "ip", at: NOW, accuracyM: null });
    expect(doc.els.get(NET_PANEL_IDS.gpsStatus).textContent).toContain("kaynak: ağ (IP)");
    expect(doc.els.get(NET_PANEL_IDS.gpsStatus).textContent).toContain("şehir düzeyi");
    expect(doc.els.get(NET_PANEL_IDS.gpsStatus).textContent).toContain("yerel (0, 0)");

    doc.fire(NET_PANEL_IDS.gpsRefClear);
    expect(captured.cleared).toBe(1);
    expect(doc.els.get(NET_PANEL_IDS.gpsStatus).textContent).toBe("GPS referansı: ayarlanmadı");
  });

  it("konumu ve hedefi OSM'de açar, koordinatı kaynağıyla kopyalar", async () => {
    const doc = makeDoc();
    const opened = [];
    const written = [];
    const api = bind(doc, {
      openUrl: (url) => opened.push(url),
      clipboard: { writeText: async (text) => written.push(text) },
    });
    await api.refresh();

    doc.fire(NET_PANEL_IDS.osm);
    expect(opened[0]).toContain("openstreetmap.org");
    expect(opened[0]).toContain("mlat=41.008200");

    doc.els.get(NET_PANEL_IDS.targetLat).value = "41.0182";
    doc.els.get(NET_PANEL_IDS.targetLon).value = "28.9784";
    doc.fire(NET_PANEL_IDS.targetSet);
    doc.fire(NET_PANEL_IDS.osmTarget);
    expect(opened[1]).toContain("mlat=41.018200");

    doc.fire(NET_PANEL_IDS.copy);
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]).toContain(formatCoordinate({ lat: 41.0082, lon: 28.9784 }));
    expect(written[0]).toContain("ağ (IP)");
    expect(written[0]).toContain("az önce");
  });

  it("konum yokken OSM/kopyala/GPS düğmeleri kapalıdır", () => {
    const doc = makeDoc();
    bind(doc, { fetchImpl: vi.fn(async () => { throw new Error("ağ yok"); }) });
    expect(doc.els.get(NET_PANEL_IDS.osm).disabled).toBe(true);
    expect(doc.els.get(NET_PANEL_IDS.osmTarget).disabled).toBe(true);
    expect(doc.els.get(NET_PANEL_IDS.copy).disabled).toBe(true);
    expect(doc.els.get(NET_PANEL_IDS.useGps).disabled).toBe(true);
    expect(doc.els.get(NET_PANEL_IDS.area).getAttribute("r")).toBe("0");
  });

  it("durum ve yön satırları ekran okuyucuya duyurulur", async () => {
    const doc = makeDoc();
    const api = bind(doc);
    await api.refresh();
    expect(doc.els.get(NET_PANEL_IDS.status)._attrs.role).toBeUndefined();
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("yön:");
    expect(doc.els.get(NET_PANEL_IDS.dial).getAttribute("aria-label")).toContain("yön gülü");

    doc.els.get(NET_PANEL_IDS.targetLat).value = "41.0182";
    doc.els.get(NET_PANEL_IDS.targetLon).value = "28.9784";
    doc.fire(NET_PANEL_IDS.targetSet);
    expect(doc.els.get(NET_PANEL_IDS.dial).getAttribute("aria-label")).toContain("yön");
    expect(doc.els.get(NET_PANEL_IDS.dial).getAttribute("aria-label")).not.toContain("ölçülmedi");
  });
});

describe("internetLocationPanel — internet yönü CİHAZ girişine sızmaz", () => {
  /** Panelin dokunmaması gereken cihaz yönü girişi (⚑ damga satırı). */
  function withDeviceHeadingFields(doc) {
    doc.els.set("live-ref-heading", makeEl("live-ref-heading"));
    doc.els.set("live-ref-note", makeEl("live-ref-note"));
    return doc;
  }

  const seededState = (settings = {}) => ({
    version: 2,
    settings: { source: "ip", intervalSec: 0, format: "decimal", target: null, manual: null, ...settings },
    last: {
      lat: 41,
      lon: 29,
      at: NOW - 5000,
      place: "",
      provider: "tarayıcı/OS",
      source: "device",
      accuracyM: null,
      headingDeg: 270,
    },
  });

  it("tarayıcı sensörü yönü panelde yazılır, `#live-ref-heading` DEĞİŞMEZ", () => {
    const doc = withDeviceHeadingFields(makeDoc());
    const api = bind(doc, { storage: makeStorage(seededState()) });
    // Panel kendi yönünü gösterir …
    expect(api.model.heading).toMatchObject({ deg: 270, source: "device" });
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("270°");
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("tarayıcı sensörü");
    // … ama cihazın bilinen yönü alanına YAZMAZ: onu yalnız operatör doldurur.
    expect(doc.els.get("live-ref-heading").value).toBe("");
    expect(doc.els.get("live-ref-note").textContent).toBe("");
  });

  it("hedef kerterizi de cihaz yönü alanına yazılmaz", () => {
    const doc = withDeviceHeadingFields(makeDoc());
    bind(doc, { storage: makeStorage(seededState({ target: { lat: 41.01, lon: 29 } })) });
    expect(doc.els.get(NET_PANEL_IDS.heading).textContent).toContain("hedefe kerteriz");
    expect(doc.els.get("live-ref-heading").value).toBe("");
    expect(doc.els.get("live-ref-note").textContent).toBe("");
  });
});
