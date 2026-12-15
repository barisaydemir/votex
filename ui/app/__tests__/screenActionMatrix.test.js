/**
 * ORTAK EYLEM ÇUBUĞU — 3 EKRAN × 4 EYLEM SÖZLEŞMESİ (SESSİZ HÜCRE YOK).
 *
 * Üç ölçüm ekranı da aynı çubuğu taşır: **Sığdır · Temizle · Analiz et · CSV**.
 * Bu dosyanın ölçtüğü tek şey: her hücre GERÇEKTEN tıklanıyor ve kullanıcının
 * görebileceği bir satır (onay ya da gerekçe) doğuyor. "İşleyici doğru işlevi
 * çağırıyor" başka bir iddiadır (`screenActionWiring.test.js`); burada ölçülen
 * şey operatörün GÖRDÜĞÜ satırdır.
 *
 * Matris TEK tablodan yürür (`MATRIX`): 12 hücre, her biri kendi koşucusuyla
 * (`RUNNERS`). Yeni bir ekran/eylem eklenip koşucusu yazılmazsa hücre kırmızı
 * olur — sessiz hücre sessizce geri gelemez.
 *
 * KURULUM: CANLI 3D ve 3D RADAR GERÇEK panel/kamera ile koşar (paylaşılan
 * `headlessScene`). KAYIT panelinde ağır 3B çizim ve dosya çözümü taklit
 * edilir (proje standardı — `screenActionBehavior.test.js`); panelin kendisi,
 * çubuğu ve durum satırı gerçektir.
 *
 * SINIR: sahte DOM çizim/yerleşim yapmaz; burada ölçülen şey yan etki ve
 * durum satırıdır — piksel değil.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHybridStage, makeHybridStage } from "../../hybrid/__tests__/helpers/headlessScene.js";
import { els, flushDom, installRecordingDom } from "../../recording/helpers/recordingDom.js";
import { state } from "../../app/state.js";

vi.stubGlobal("requestAnimationFrame", () => 0);
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

/* ------------------------------------------------------------ fixture ---- */

const FILE = "cihaz-ble-20261208-101500-001.bin";

const h = vi.hoisted(() => {
  const detections = [
    {
      type: "metal", x: 2, y: -1.2, z: 1, widthM: 10.24, lengthM: 9.87, depth: 10.2,
      depthKnown: true, tier: "aday", confidence: 0.6, metalSpread: 0.31,
    },
    {
      type: "oda", x: 5, y: -0.8, z: 3, widthM: 9.5, lengthM: 9.5, depth: 8.8,
      depthKnown: true, tier: "zayıf", confidence: 0.3,
    },
  ];
  const rowOf = (index, verdict) => ({
    index,
    verdict,
    type: detections[index].type,
    reason: "tekrar bandı ve kademe şartı birlikte sağlandı",
    repeatCount: 12 + index,
    tier: detections[index].tier,
    widthM: detections[index].widthM,
    lengthM: detections[index].lengthM,
    depth: detections[index].depth,
    depthKnown: detections[index].depthKnown,
    heightMeasured: true,
    heightM: 1.35,
    rangeText: `128,${40 + index} birim · KKB 144,5°`,
    strongest: index === 0,
    band: { longM: 12.5, shortM: 8.25 },
  });
  return {
    result: {
      ok: true,
      fileName: "cihaz-ble-20261208-101500-001.bin",
      points: 2,
      analysis: { detections, frame: { widthM: 20, lengthM: 20 }, depthUnit: "m", passes: 4 },
      built: { cells: [], gridRes: 0 },
      verdict: {
        rows: [rowOf(0, "draw"), rowOf(1, "candidate")],
        counts: { total: 2, draw: 1, candidate: 1, drop: 0, bands: 0 },
        strongest: null,
      },
      rangeUnit: "birim",
      rangeScale: null,
      operatorFrame: { widthM: 20, lengthM: 20 },
      captureOrigin: { x: 0, z: 0, inside: true },
      referenceApplied: false,
      recording: null,
    },
  };
});

/* ------------------------------------------------------------- taklit ---- */

// 3B görüntüleyici Node'da kurulamaz (WebGL yok): sahne `headlessScene`ten gelir.
vi.mock("../../viewer/scene.js", () => ({
  ensureViewer: () => {},
  invalidate: () => {},
  onPreRender: () => {},
}));

// Masaüstü yolu kapalı (tarayıcı davranışı), dosya diyalogları sessiz.
vi.mock("../../api/tauri.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isTauriRuntime: () => false,
  pickSessionRecording: async () => "",
  loadSessionRecording: async () => null,
  loadRecordingAnalysis: async () => null,
  saveRecordingAnalysis: async () => {},
  saveFileDialog: async () => "",
  sessionRecordingLibrary: async () => ({ exists: false, count: 0, recent: [] }),
}));

// KAYIT analizi: ağır dosya çözümü yerine sabit sonuç (panel gerçek).
vi.mock("../../recording/recordingAnalysis.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeRecording: async () => ({ ...h.result }),
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
}));

vi.mock("../../ui/reportExport.js", async (importOriginal) => ({
  ...(await importOriginal()),
  captureSceneImage: () => null,
}));

vi.mock("../../recording/recordingFrame.js", async (importOriginal) => ({
  ...(await importOriginal()),
  composeFrameImage: async () => null,
  frameCaptionLines: () => [],
}));

// KAYIT sahnesi: çizim yok; kadraj planı gerçek sözleşmeyi döndürür.
vi.mock("../../recording/recordingScene.js", () => ({
  clearRecordingStructures: () => {},
  clearRecordingHighlight: () => true,
  clearRecordingHover: () => 0,
  hoverRecordingStructure: () => ({ hovered: false, parts: 0, reason: "" }),
  drawRecordingDepthScale: () => ({ drawn: false }),
  drawRecordingDevice: () => ({ drawn: false, points: 0 }),
  drawRecordingStructures: () => ({ drawn: 0, reason: "" }),
  drawRecordingSurface: () => ({ drawn: false, cells: 0 }),
  highlightRecordingStructure: () => ({ marked: true }),
  revealSpec: () => [],
  setRecordingSurfaceVisible: () => {},
  recordingDepthRangeText: () => "",
  paintRecordingPlan: () => ({ drawn: 0, numbers: 0, highlighted: null }),
  pauseRecordingDevice: () => {},
  planBoundsOf: () => null,
  recordingFramePlan: () => ({ cx: 0, cy: 0, cz: 0, radiusM: 4 }),
  planPointAt: () => null,
  playRecordingDevice: () => {},
  recordingDeviceState: () => ({ ready: false }),
  recordingDrawText: () => "",
  resetRecordingDevice: () => {},
  seekRecordingDevice: () => {},
  setRecordingDeviceSpeed: () => {},
  stepRecordingDevice: () => {},
  stepRecordingDeviceFrame: () => {},
}));

/* ------------------------------------------------------------ modüller ---- */

const el = (id) => globalThis.document.getElementById(id);

installRecordingDom();
const live = await import("../../live/livePanel.js");
const radar = await import("../../ui/voxelRadarController.js");
const recording = await import("../../recording/recordingPanel.js");

/** Radar çubuğunun `setStatus` kanalı — üretimde uygulamanın durum çubuğu. */
let radarStatus = [];
/** CANLI panelin yazdığı durum satırı — tur başına temizlenir. */
let points = [];

beforeAll(async () => {
  // Dinleyiciler TEK kez bağlanır: sahte DOM testler arasında aynı düğümleri
  // tutar (yeniden bağlamak işleyiciyi iki kez koştururdu).
  recording.bindRecordingPanel();
  radar.bindVoxelRadarControls({
    get: el,
    setStatus: (text) => radarStatus.push(text),
  });
  await flushDom();
});

beforeEach(() => {
  makeHybridStage();
  globalThis.document.body.dataset.module = "live";
  points = [];
  radarStatus = [];
  state.voxelRadarDepthCells = [];
  state.voxelRadarFrame = null;
  state.voxelRadarAnomalies = [];
  state.voxelRadarDepthUnit = "m";
  live.bindLivePanel({
    readPoints: () => points,
    // YAZMA SEAMİ: CSV hücresi gerçek dosya istemez, yazılan yolu görür.
    writeFile: async (_text, name) => `test/${name}`,
  });
});

afterEach(() => {
  live.stopLivePanel();
  clearHybridStage();
});

/** Tarayıcı semantiği: `disabled` düğme tıklama olayı YAYMAZ. */
function press(node) {
  expect(node, "düğme DOM'da olmalı").toBeTruthy();
  if (node.disabled) return false;
  node.click();
  return true;
}

/** Yoğun tarama: analiz motoru hücre ve tespit üretir (gerçek kayıt deseni). */
function denseScan() {
  const scan = [];
  for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
    for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
      const d = Math.hypot(x - 1, y - 1);
      scan.push({ x, y, magnetic: 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5)) });
    }
  }
  return scan;
}

/** KAYIT: dosya girişi → analiz (tek giriş yolu; masaüstü seçicisi kapalı). */
async function loadRecording() {
  els["recording-file-input"].files = [{ name: FILE, arrayBuffer: async () => new ArrayBuffer(16) }];
  els["recording-file-input"].dispatch("change");
  await flushDom();
}

/** CANLI: noktalar gelir, tur koşar. */
function feedLive() {
  points = denseScan();
  live.tickLivePanel();
}

/* ---------------------------------------------------------- matris ------- */

/**
 * Matris tablosu — SIRA ve KAPSAM burada; hücre gövdesi `RUNNERS`ta.
 * Satırın ekranda NEREDE doğduğunu koşucu söyler (`id` ya da `radar`), tablo
 * ikinci kez söylemez: aynı bilgiyi iki yerde tutmak bayatlatır.
 */
const MATRIX = [
  { screen: "canli", label: "CANLI 3D", action: "sigdir", actionLabel: "Sığdır" },
  { screen: "canli", label: "CANLI 3D", action: "temizle", actionLabel: "Temizle" },
  { screen: "canli", label: "CANLI 3D", action: "analiz", actionLabel: "Analiz et" },
  { screen: "canli", label: "CANLI 3D", action: "csv", actionLabel: "CSV" },
  { screen: "radar", label: "3D RADAR", action: "sigdir", actionLabel: "Sığdır" },
  { screen: "radar", label: "3D RADAR", action: "temizle", actionLabel: "Temizle" },
  { screen: "radar", label: "3D RADAR", action: "analiz", actionLabel: "Analiz et" },
  { screen: "radar", label: "3D RADAR", action: "csv", actionLabel: "CSV" },
  { screen: "kayit", label: "KAYIT ANALİZİ", action: "sigdir", actionLabel: "Sığdır" },
  { screen: "kayit", label: "KAYIT ANALİZİ", action: "temizle", actionLabel: "Temizle" },
  { screen: "kayit", label: "KAYIT ANALİZİ", action: "analiz", actionLabel: "Analiz et" },
  { screen: "kayit", label: "KAYIT ANALİZİ", action: "csv", actionLabel: "CSV" },
];

/**
 * Hücre koşucuları: tıklar, kullanıcının gördüğü satırı ve beklenen parçayı
 * döndürür; `radar: true` satırın radar çubuğunun `setStatus` kanalında (üretimde
 * uygulamanın durum çubuğu) doğduğunu, `id` ise paneldeki düğümü söyler.
 */
const RUNNERS = {
  "canli:sigdir": () => {
    feedLive();
    expect(press(el("btn-live-refit"))).toBe(true);
    return { id: "live-refit-note", expect: "Kadraj kuruldu" };
  },
  "canli:temizle": () => {
    feedLive();
    expect(press(el("btn-live-clear"))).toBe(true);
    return { id: "live-stream-status", expect: "ölçüm noktası yok" };
  },
  "canli:analiz": () => {
    feedLive();
    expect(press(el("btn-live-analyze"))).toBe(true);
    return { id: "live-analysis-note", expect: "analiz:" };
  },
  "canli:csv": () => {
    feedLive();
    expect(press(el("btn-live-analyze"))).toBe(true);
    expect(press(el("btn-live-capture-csv"))).toBe(true);
    return { id: "live-capture-note", expect: "yazıldı (CSV)" };
  },
  "radar:sigdir": () => {
    state.voxelRadarDepthCells = [{ x: 1, y: 1, depth: 1 }, { x: 4, y: 3, depth: 2 }];
    state.voxelRadarFrame = { widthM: 6, lengthM: 4 };
    expect(press(el("radar-fit"))).toBe(true);
    return { radar: true, expect: "Kadraj kuruldu" };
  },
  "radar:temizle": async () => {
    globalThis.document.body.dataset.module = "radar"; // gerçek sekme
    feedLive();
    // Açık/kapalı durumu CANLI'nın kanonik düğmesinden okunur: tazele.
    radar.syncVoxelRadarUi(el);
    expect(press(el("radar-action-clear"))).toBe(true);
    await flushDom();
    return { radar: true, expect: "Sahne temizlendi" };
  },
  "radar:analiz": async () => {
    // GERÇEK KOŞUL: operatör radar sekmesindedir (`data-module` = radar) ve tur
    // yalnız bu sekmede de koşar. Köprü `panel.scene.cells`i okur; sekme geçişi
    // hücreleri SİLMEZ (yalnız Temizle/teardown siler) → ölçülen: 625 hücre,
    // analiz KOŞAR. Gerekçe dalını gevşek bırakma: o dal gerçek "ölçüm yok"
    // hâlinin hücresidir ve `screenActionBehaviorLive.test.js`te kilitlidir.
    globalThis.document.body.dataset.module = "radar";
    feedLive();
    // Hücreler tarama turundan doğar; radar düğmesi açık (durum tek kaynaktan).
    radar.syncVoxelRadarUi(el);
    expect(press(el("radar-action-analyze"))).toBe(true);
    await flushDom(); // köprü `void import(...)` — sözü çözülsün
    return { radar: true, expect: "Analiz koştu" };
  },
  "radar:csv": async () => {
    globalThis.document.body.dataset.module = "radar"; // gerçek sekme
    feedLive();
    expect(press(el("btn-live-analyze"))).toBe(true);
    expect(press(el("radar-action-csv"))).toBe(true);
    await flushDom();
    return { radar: true, expect: "yazıldı (CSV)" };
  },
  "kayit:sigdir": async () => {
    await loadRecording();
    expect(press(el("recording-fit-view"))).toBe(true);
    return { id: "recording-status", expect: "Kadraj kuruldu" };
  },
  "kayit:temizle": async () => {
    await loadRecording();
    expect(press(el("recording-action-clear"))).toBe(true);
    return { id: "recording-status", expect: "Kayıt seçilmedi" };
  },
  "kayit:analiz": async () => {
    await loadRecording();
    expect(press(el("recording-action-analyze"))).toBe(true);
    await flushDom();
    return { id: "recording-status", expect: FILE };
  },
  "kayit:csv": async () => {
    await loadRecording();
    expect(press(el("recording-export-csv"))).toBe(true);
    await flushDom();
    return { id: "recording-status", expect: "CSV:" };
  },
};

describe("ortak eylem çubuğu — 3 ekran × 4 eylem görünür satır yazar", () => {
  for (const cell of MATRIX) {
    const key = `${cell.screen}:${cell.action}`;
    it(`${cell.label} · ${cell.actionLabel}`, async () => {
      const run = RUNNERS[key];
      expect(run, `${key} için koşucu yok — sessiz hücre eklenemez`).toBeTypeOf("function");
      const out = await run();
      const text = out.radar ? String(radarStatus.at(-1) || "") : String(el(out.id).textContent || "");
      // SESSİZ HÜCRE = tıklamadan sonra kullanıcının okuyacağı satır YOK.
      expect(text.trim(), `SESSİZ HÜCRE: ${cell.label}/${cell.actionLabel} hiçbir satır yazmadı`).not.toBe("");
      if (out.expect instanceof RegExp) expect(text).toMatch(out.expect);
      else expect(text).toContain(out.expect);
    });
  }

  it("matris tam: 3 ekran × 4 eylem = 12 hücre, her hücrenin koşucusu var", () => {
    expect(MATRIX).toHaveLength(12);
    expect(new Set(MATRIX.map((cell) => `${cell.screen}:${cell.action}`)).size).toBe(12);
    for (const screen of ["canli", "radar", "kayit"]) {
      for (const action of ["sigdir", "temizle", "analiz", "csv"]) {
        const cell = MATRIX.find((item) => item.screen === screen && item.action === action);
        expect(cell, `${screen}/${action} matriste yok`).toBeTruthy();
        expect(RUNNERS[`${screen}:${action}`], `${screen}/${action} koşucusu yok`).toBeTypeOf("function");
      }
    }
  });
});
