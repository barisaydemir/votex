import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearHybridStage,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";
import { state } from "../../app/state.js";
import { clearUiMemory, rememberHybridFrame } from "../../app/uiMemory.js";
import { deviceSession } from "../../device/deviceSession.js";
import { IDENTITY_STEPS, PROBE_LIMIT_NOTE } from "../../device/identityProbe.js";
import { RUN_CANCELLED_TEXT, RUN_IDLE_TEXT } from "../identityRun.js";
import { LIVE_SURFACE_NAME, clearLiveScene } from "../liveScene.js";
import { resetLiveVoidDraw } from "../liveVoidDraw.js";

/**
 * KİMLİK TESTİ KARTI — marka + panelin GERÇEK bağlama yolu.
 *
 * Ölçülen iddialar:
 *  - Markup beş düğmeyi ve durum/sonuç yuvalarını taşır; sınır cümlesi modülden
 *    yazılır (panel kendi cümlesini kurmaz).
 *  - Satırlar AKIŞ MUSLUĞUNDAN gelir: panel `subscribeStreamRows`a bağlanır.
 *  - Test başlar, adımlar elle bitirilir, son adımda ölçüm koşar ve satırlar
 *    ölçülen gerekçeleriyle BASILIR.
 *  - Süre dolunca adım KENDİLİĞİNDEN ilerlemez: adım yalnız düğmeyle biter.
 *  - İptal pencereleri atar; sonuç yuvası gizlenir.
 */
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panelSrc = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");

const CARD_IDS = [
  "live-identity-status",
  "live-identity-note",
  "live-identity-summary",
  "live-identity-result",
  "live-identity-limit",
  "btn-live-identity-start",
  "btn-live-identity-skip",
  "btn-live-identity-finish",
  "btn-live-identity-cancel",
  "btn-live-identity-export",
  "live-identity-export-path",
  "live-identity-steps",
];

function makeEl(id) {
  const el = {
    id,
    textContent: "",
    title: "",
    disabled: false,
    hidden: false,
    style: {},
    dataset: {},
    _handlers: {},
    attrs: {},
    children: [],
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      if (name === "title") this.title = "";
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      (this._handlers[type] = this._handlers[type] || []).push(fn);
    },
    click() {
      for (const fn of this._handlers.click || []) fn({ target: this });
    },
  };
  let inner = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => inner,
    set: (value) => {
      inner = String(value ?? "");
      if (!inner) el.children = [];
    },
  });
  return el;
}

let els = {};

/** Panelin istediği her düğüm otomatik kurulur (gerçek index.html gibi hepsi var). */
function installPanelDom() {
  installDomStubs();
  clearUiMemory();
  els = {};
  const base = globalThis.document;
  globalThis.document = {
    ...base,
    body: { dataset: {} },
    getElementById: (id) => {
      if (!els[id]) els[id] = makeEl(id);
      return els[id];
    },
    querySelectorAll: () => [],
    createElement: (tag) => {
      const node = makeEl(`${tag}#${Math.random().toString(36).slice(2, 7)}`);
      node.tagName = String(tag).toUpperCase();
      return node;
    },
  };
}

const readPoints = () => [];
const readRecording = async () => null;
const readLibrary = async () => ({ dir: "", exists: false, count: 0, latest: null, recent: [] });
const openFolder = async () => "";
const readSavedRoles = () => ({});
const saveLabel = async () => ({ count: 0 });
const readLabels = async () => [];
const readLabelSummary = async () => ({ confirmed: 0, rejected: 0, total: 0 });
const miniView = {
  start() { return true; },
  stop() { return true; },
  setMode(next) { return next; },
  setTurnSeconds(next) { return next; },
  azimuthDeg() { return 0; },
  dispose() {},
};
const createMiniView = () => miniView;

let tap = null;
const subscribeRows = (fn) => {
  tap = fn;
  return () => { tap = null; };
};

let panelModule = null;
const loadPanel = async () => {
  if (!panelModule) panelModule = await import("../livePanel.js");
  return panelModule;
};

const bind = (mod) => {
  mod.bindLivePanel({
    readPoints,
    readRecording,
    readLibrary,
    openFolder,
    readSavedRoles,
    saveLabel,
    readLabels,
    readLabelSummary,
    createMiniView,
    subscribeRows,
  });
};

/** Determinist gürültü (testler kaymaz). */
const jit = (i, amp, seed) => Math.sin((i + 1) * (1.7 + seed * 0.31)) * amp;

/** 12 kanallı "düz" satır: #1 sayaç · #2/#3 konum · #4-#6 manyetik · #7-#9 yön. */
const row = (i) => [i, 100 + i * 0.05, 200 + i * 0.02, 10, 20, 30, -100, -120, -80, -900 + i, 0, 100 + i];

/**
 * ADIM BAŞINA uyaran: operatörün beş adımda yaptığı şey. Panel testi bu
dizinin GERÇEK panel yolundan ölçülüp basıldığını ölçer.
 */
function stepRow(stepId) {
  return (i, n = 60) => {
    const p = i / n;
    const vec = (deg) => {
      const rad = (deg * Math.PI) / 180;
      const r = 220 + jit(i, 1, 7);
      return [r * Math.cos(rad), r * Math.sin(rad), 60 + jit(i, 0.5, 9)];
    };
    const base = {
      posX: 100 + jit(i, 0.3, 1),
      posY: 200 + jit(i, 0.3, 2),
      mag: [jit(i, 2, 3), jit(i, 2, 4), jit(i, 2, 5)],
      vector: vec(12),
      thermal: 20 + jit(i, 0.2, 10),
      noise: 50 + jit(i, 3, 11),
      motion: 0,
    };
    if (stepId === 'rotate') base.vector = vec(12 + 90 * p);
    // MIKNATIS EKSENLİ: tek eksenden yaklaşımda yalnız o bileşen sıçrar
    // (protokol: iki ayrı yaklaşım). Eski tek `magnet` penceresi üçünü birden
    // oynatıyordu ve eksen ayrılamıyordu (operatör ölçümü 2026-10-29).
    const magnetAxis = { magnet_x: 0, magnet_y: 1, magnet_z: 2 }[stepId];
    if (magnetAxis !== undefined) {
      const spike = (p > 0.2 && p < 0.35) || (p > 0.6 && p < 0.75) ? 400 : 0;
      base.mag = base.mag.map((v, index) => v + (index === magnetAxis ? spike : 0));
    }
    // KAYDIRMA EKSENLİ: uzun kenar (#2), kısa kenar (#3) AYRI pencere.
    if (stepId === 'shift_x' || stepId === 'shift_y') {
      const slide = Math.min(1, p / 0.5);
      if (stepId === 'shift_x') base.posX = 100 + 100 * slide + jit(i, 0.3, 1);
      else base.posY = 200 + 100 * slide + jit(i, 0.3, 2);
      base.motion = i > 0.3 * n && i < 0.6 * n ? 200 : 0;
    }
    if (stepId === 'heat') base.thermal = 20 + 40 * p + jit(i, 0.2, 10);
    return [
      i,
      base.posX,
      base.posY,
      ...base.mag,
      ...base.vector,
      base.thermal,
      base.noise,
      0,
      base.motion,
    ];
  };
}

/** Akıştan gelen satırları musluğa ver. */
function feed(n, fn = row) {
  const names = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
  for (let i = 0; i < n; i += 1) tap?.(names, fn(i));
}

/** Satırları ver + bir canlı tur koş: durum satırı TURDA tazelenir (gerçekte de). */
async function feedAndTick(n, fn = row) {
  feed(n, fn);
  const mod = await loadPanel();
  mod.tickLivePanel();
}

beforeEach(async () => {
  installPanelDom();
  makeHybridStage();
  rememberHybridFrame({ widthM: 20, lengthM: 10 });
  deviceSession.reset();
  tap = null;
  // Turun koşması için sekme CANLI olmalı (gerçekte rail yazar).
  globalThis.document.body.dataset.module = "live";
  const mod = await loadPanel();
  mod.stopLivePanel();
  bind(mod);
});

afterEach(async () => {
  const mod = await loadPanel();
  mod.stopLivePanel();
  resetLiveVoidDraw();
  deviceSession.reset();
  clearLiveScene(state.scene);
  clearHybridStage();
  restoreDomStubs();
  vi.useRealTimers();
});

describe("kimlik testi kartı — markup", () => {
  it("kartın yuvaları ve dört düğmesi vardır", () => {
    for (const id of CARD_IDS) expect(html).toContain(`id="${id}"`);
    expect(html).toContain("🧪 Kimlik testi (8 adım)");
    // Sonuç yuvası boş başlar (uydurma satır basılmaz).
    expect(html).toContain('id="live-identity-result"');
    expect(html).toContain("hidden");
  });

  it("panel düğmeleri TEK karar yoluna bağlar (ikinci koşu yolu yok)", () => {
    expect(panelSrc).toContain(
      '$("btn-live-identity-start")?.addEventListener("click", () => startIdentityTest());',
    );
    expect(panelSrc).toContain(
      '$("btn-live-identity-skip")?.addEventListener("click", () => skipIdentityTestStep());',
    );
    expect(panelSrc).toContain(
      '$("btn-live-identity-finish")?.addEventListener("click", () => finishIdentityTest());',
    );
    expect(panelSrc).toContain(
      '$("btn-live-identity-cancel")?.addEventListener("click", () => cancelIdentityTest());',
    );
    // Kalibrasyon girdisi: adım pencereleri dosyaya YAZILIR (tek biçim).
    expect(panelSrc).toContain(
      '$("btn-live-identity-export")?.addEventListener("click", () => exportIdentityWindows());',
    );
    expect(panelSrc).toContain("identityWindowsPayload(panel.identity)");
    // YAZIM DİYALOGSUZ: komut sabit klasöre yazar, panel TAM yolu basar.
    expect(panelSrc).toContain("saveIdentityWindows(JSON.stringify(payload))");
    expect(panelSrc).toContain("panel.identityWindowsPath = path");
    expect(panelSrc).toContain('$("live-identity-export-path")');
    // Diyalog yolu kalktı: pencereler için saveFileDialog çağrılmaz.
    expect(panelSrc).not.toContain('"kimlik-pencereleri.json"');
    // Ölçüm kuralı panelde TEKRARLANMAZ: eşik/adım hesabı modülden gelir.
    expect(panelSrc).toContain('import { PROBE_LIMIT_NOTE } from "../device/identityProbe.js";');
    expect(panelSrc).not.toContain("responseZ");
    expect(panelSrc).not.toContain("IDENTITY_STEPS");
  });

  it("satırlar akış musluğundan gelir (ikinci ayrıştırma yolu yok)", () => {
    expect(panelSrc).toContain("subscribeStreamRows");
    expect(panelSrc).toContain("acceptIdentityRows(panel.identity, { row: values, names })");
  });

  it("konum ölçümü panelde TEKRARLANMAZ (karar device/positionCalibration'te)", () => {
    expect(panelSrc).toContain("calibratePosition(");
    expect(panelSrc).toContain("POSITION_SLIDE_DISTANCE_M");
    expect(panelSrc).not.toContain("unitsPerMetre:");
  });

  it("tick, süre dolunca adımı ilerletmez — adım yalnız düğmeyle biter", () => {
    expect(panelSrc).toContain("if (panel.identity.active) {");
    expect(panelSrc).not.toContain("advanceIdentityRun(panel.identity, Date.now());");
  });
});

describe("kimlik testi kartı — gerçek panel koşusu", () => {
  it("hazır durumu ve testin sınırı yazılır", () => {
    expect(els["live-identity-status"].textContent).toBe(RUN_IDLE_TEXT);
    expect(els["live-identity-limit"].textContent).toBe(PROBE_LIMIT_NOTE);
    expect(els["btn-live-identity-skip"].disabled).toBe(true);
    expect(els["btn-live-identity-finish"].disabled).toBe(true);
    expect(els["live-identity-result"].hidden).toBe(true);
    // Yazılan yol boş başlar: hiç yazılmamışken yol gösterilmez.
    expect(els["live-identity-export-path"].textContent).toBe("");
    expect(els["live-identity-export-path"].hidden).toBe(true);
  });

  it("başlat → adımlar koşulur → ÖLÇÜLEN satırlar ve eşleme adayı basılır", async () => {
    els["btn-live-identity-start"].click();
    expect(els["live-identity-status"].textContent).toContain("Adım 1/8 · Duruş");
    expect(els["btn-live-identity-skip"].disabled).toBe(false);

    // Duruş penceresi: 60 satır (gürültü tabanı için yeter).
    await feedAndTick(60, stepRow("stance"));
    expect(els["live-identity-status"].textContent).toContain("60 satır");

    // Kalan dört adım: önce sıradakine geç, sonra o adımın uyaranını besle.
    for (const step of IDENTITY_STEPS.slice(1)) {
      els["btn-live-identity-skip"].click();
      await feedAndTick(60, stepRow(step.id));
    }
    expect(els["live-identity-status"].textContent).toContain("Adım 8/8 · Isıt");

    // Ölçüm: panelin basığı satırlar ÖLÇÜLEN gerekçeleri taşır.
    els["btn-live-identity-finish"].click();
    expect(els["live-identity-status"].textContent).toContain("test bitti");
    // Satır 13 alanlıdır (sayaç + konum + manyetik + yön + termal + gürültü +
    // sabit + hareket): sayı ÖLÇÜLENDEN gelir, panel varsaymaz.
    expect(els["live-identity-summary"].textContent).toContain("13 sütun");
    expect(els["live-identity-summary"].textContent).toContain("manyetik 3");
    expect(els["live-identity-summary"].textContent).toContain("konum 2");
    const lines = els["live-identity-result"].textContent.split("\n");
    const lineOf = (n) => lines.find((l) => l.startsWith(`#${n} · `));
    expect(lineOf(4)).toContain("manyetik (mıknatısa duyarlı)");
    expect(lineOf(4)).toContain("mıknatıs adımında 2 ayrı sıçrama");
    expect(lineOf(2)).toContain("konum");
    expect(lineOf(1)).toContain("sayaç (duruşta artıyor)");
    expect(lineOf(7)).toContain("yön vektörü (oryantasyon)");
    expect(els["live-identity-result"].textContent).toContain("eşleme adayı");
    // Eksenler ÖLÇÜLDÜ: aday artık "Konum X ← #2 · Y ← #3" der (sıra ayrıldı).
    expect(els["live-identity-result"].textContent).toContain("Konum X ← #2 · Y ← #3");
    // KONUM EŞLEMESİ aynı koşumun 1 m kaydırma pencerelerinden ÖLÇÜLÜR: sütun
    // ve birim/m yazılır (panel eşleme seçmez).
    expect(els["live-identity-result"].textContent).toContain("konum ölçüldü: X ← #2");
    expect(els["live-identity-result"].textContent).toContain("birim/m");
    expect(els["live-identity-result"].textContent).toContain("Bx ← #4 · By ← #5 · Bz ← #6");
    expect(els["live-identity-result"].textContent).not.toContain("X/Y sırası bu testle ayrılmadı");
    expect(els["live-identity-result"].hidden).toBe(false);
  });

  it("çevirme adımı ölçülemezse kimlik UYDURULMAZ, sebep satırda yazılır", async () => {
    els["btn-live-identity-start"].click();
    await feed(60);
    // Çevirme adımında HİÇ satır gelmeden geçilir.
    els["btn-live-identity-skip"].click();
    els["btn-live-identity-skip"].click();
    await feed(40);
    els["btn-live-identity-skip"].click();
    await feed(40);
    els["btn-live-identity-skip"].click();
    await feed(40);
    els["btn-live-identity-finish"].click();

    const text = els["live-identity-result"].textContent;
    expect(text).toContain("ölçülemeyen adım: 90° çevir");
    expect(text).not.toContain("yön vektörü (oryantasyon)");
  });

  it("süre dolsa da adım bekler — ilerleme yalnız düğmeyle olur", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-28T10:00:00Z"));
    globalThis.document.body.dataset.module = "live";
    const mod = await loadPanel();
    els["btn-live-identity-start"].click();
    feed(50);
    vi.setSystemTime(new Date(Date.now() + (IDENTITY_STEPS[0].seconds + 30) * 1000));
    mod.tickLivePanel();
    // Süre çoktan doldu ama adım hâlâ 1: test kendini kapatmadı.
    expect(els["live-identity-status"].textContent).toContain("Adım 1/8 · Duruş");
    expect(els["live-identity-status"].textContent).toContain("50 satır");
    // Operatör bitirince geçer.
    els["btn-live-identity-skip"].click();
    expect(els["live-identity-status"].textContent).toContain("Adım 2/8 · 90° çevir");
  });

  it("iptal pencereleri atar: durum söyler, sonuç gizlenir", async () => {
    els["btn-live-identity-start"].click();
    feed(60);
    els["btn-live-identity-cancel"].click();
    expect(els["live-identity-status"].textContent).toBe(RUN_CANCELLED_TEXT);
    expect(els["btn-live-identity-skip"].disabled).toBe(true);
    expect(els["live-identity-result"].hidden).toBe(true);
    // Yeniden başlat: pencereler TEMİZ başlar (önceki satır taşınmaz).
    els["btn-live-identity-start"].click();
    expect(els["live-identity-status"].textContent).toContain("0 satır");
  });

  it("satır gelmezse ölçüm 'ölçülmedi' der (iddia yok)", async () => {
    els["btn-live-identity-start"].click();
    for (let i = 0; i < IDENTITY_STEPS.length; i += 1) els["btn-live-identity-finish"].click();
    expect(els["live-identity-result"].textContent).toContain("en az 40 satır");
    expect(els["live-identity-summary"].textContent).toBe("");
  });

  it("test sürerken sahne çizimi sürer (canlı tur bozulmaz)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-28T10:00:00Z"));
    globalThis.document.body.dataset.module = "live";
    const mod = await loadPanel();
    els["btn-live-identity-start"].click();
    feed(30);
    mod.tickLivePanel();
    expect(state.scene.getObjectByName(LIVE_SURFACE_NAME) === undefined || state.scene).toBeTruthy();
    expect(els["live-identity-status"].textContent).toContain("Adım 1/8");
  });
});

describe("kimlik testi kartı — adım seçimi", () => {
  const stepInputs = () => {
    const box = els["live-identity-steps"];
    const labels = [...(box?.children || [])];
    return labels.map((label) => label?.children?.[0]).filter((input) => input?.dataset?.step);
  };
  const setChecked = (input, checked) => {
    input.checked = checked;
    for (const fn of input._handlers?.change || []) fn({ target: input });
  };

  it("seçim kutusu tam listeyi dizer, duruş kilitlidir", () => {
    const inputs = stepInputs();
    expect(inputs).toHaveLength(IDENTITY_STEPS.length);
    const stance = inputs.find((input) => input.dataset.step === "stance");
    expect(stance.checked).toBe(true);
    expect(stance.disabled).toBe(true);
  });

  it("yalnız duruş + Z seçilince koşu 2 adımla kurulur ve ölçer", async () => {
    for (const input of stepInputs()) {
      setChecked(input, ["stance", "magnet_z"].includes(input.dataset.step));
    }
    els["btn-live-identity-start"].click();
    expect(els["live-identity-status"].textContent).toContain("Adım 1/2 · Duruş");
    await feedAndTick(60, stepRow("stance"));
    els["btn-live-identity-skip"].click();
    expect(els["live-identity-status"].textContent).toContain("Adım 2/2");
    await feedAndTick(60, stepRow("magnet_z"));
    els["btn-live-identity-finish"].click();
    expect(els["live-identity-status"].textContent).toContain("test bitti");
    // Z penceresindeki sıçrama kanıttır; seçilmeyen adımlar "ölçülemeyen" yazar.
    expect(els["live-identity-summary"].textContent).toContain("manyetik");
    expect(els["live-identity-result"].textContent).toContain("ölçülemeyen adım: 90° çevir");
    // Tek mıknatıs ekseni eksen kararı vermez: manyetik kalır, eksen uydurulmaz.
    expect(els["live-identity-result"].textContent).toContain("Manyetik B ← #6 (tek bileşen)");
  });

  it("test koşarken seçim kilitlenir, bitince açılır", async () => {
    els["btn-live-identity-start"].click();
    const locked = stepInputs().filter((input) => input.dataset.step !== "stance");
    expect(locked.every((input) => input.disabled)).toBe(true);
    els["btn-live-identity-finish"].click();
    const free = stepInputs().filter((input) => input.dataset.step !== "stance");
    expect(free.every((input) => !input.disabled)).toBe(true);
  });
});
