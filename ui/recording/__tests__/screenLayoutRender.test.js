/**
 * screenLayoutRender.test.js — 1280 / 1440 YERLEŞİMİ GERÇEK TARAYICIDA ÖLÇÜLÜR.
 *
 * Eski kanıt yalnız CSS + bütçe modeliydi (`screenLayout.test.js`): "taşma yok"
 * iddiası `getBoundingClientRect`/`scrollWidth` okunmadan kuruluyordu. Bu test
 * zincirin TAMAMINI gerçek render'a çevirir:
 *
 *   1. KAYIT ANALİZİ paneli GERÇEK modülle bağlanır (native köprü, 3B/sahne ve
 *      kamera katmanı taklit — `recordingRowSelection.test.js` ile aynı desen),
 *   2. analiz sonucu tabloyu üretir → `#recording-rows` HTML'i ÜRETİMDEN alınır,
 *   3. `scripts/screenLayoutRender.mjs` gerçek `styles.css` + `index.html`
 *      markup'ını Chromium'a yükler, 1280 ve 1440 px'te ölçer,
 *   4. sayfa · panel · gösterge şeridi · deste · tablo ve HER HÜCRE için yatay
 *      taşma/kırpılma iddiası kurulur.
 *
 * Tarayıcı yoksa test ATLANIR ve gerekçe koşum çıktısında görünür — "geçti"
 * denmez. Ölçülen sayılar her koşumda basılır (rapora kanıt).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { els, flushDom, installRecordingDom } from "../../recording/helpers/recordingDom.js";
import { join } from "node:path";
import { findBrowser, measureScreenLayout } from "../../../scripts/screenLayoutRender.mjs";
import { SCREEN_WIDTHS } from "../../app/screenLayout.js";

const h = vi.hoisted(() => ({ library: null }));

vi.mock("../../app/state.js", () => ({
  $: (id) => globalThis.document.getElementById(id),
  state: {},
}));

vi.mock("../../app/analysisContract.js", () => ({
  clearAnalysisSurface: () => true,
  registerAnalysisSurface: () => {},
}));

vi.mock("../../app/uiMemory.js", () => ({
  readUiMemory: () => ({}),
  rememberRecordingApprovals: () => {},
  rememberRecordingAutoFrame: () => {},
  rememberRecordingFrame: () => {},
  rememberRecordingSurface: () => {},
}));

vi.mock("../../viewer/scene.js", () => ({
  ensureViewer: () => {},
}));

vi.mock("../../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: () => ({ position: { x: 0, y: 6, z: 0 }, target: { x: 0, y: 0, z: 0 } }),
  flyCameraTo: () => {},
  flyCameraToPose: () => {},
}));

vi.mock("../../hybrid/objectShape.js", async (importOriginal) => ({
  ...(await importOriginal()),
  classifyObjectShape: () => ({ shape: "box", label: "kutu" }),
}));

vi.mock("../../hybrid/structureMeshes.js", async (importOriginal) => ({
  ...(await importOriginal()),
  nominalHeightFor: () => ({ heightM: 0 }),
}));

vi.mock("../../hybrid/objectSummary.js", async (importOriginal) => ({
  ...(await importOriginal()),
  depthUnitNote: () => "bilinmiyor",
}));

vi.mock("../../ui/stageClock.js", () => ({
  resetStageClock: () => {},
  setStageClockProgress: () => {},
  setStageClockRecording: () => {},
}));

vi.mock("../../ui/reportExport.js", () => ({
  captureSceneImage: () => null,
}));

vi.mock("../recordingFrame.js", () => ({
  composeFrameImage: async () => null,
  frameCaptionLines: () => [],
}));

vi.mock("../recordingScene.js", () => ({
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
  recordingFramePlan: () => null,
  planPointAt: () => null,
  playRecordingDevice: () => {},
  recordingDeviceState: () => ({ ready: false }),
  recordingDrawText: () => "",
  resetRecordingDevice: () => {},
  seekRecordingDevice: () => {},
  setRecordingDeviceSpeed: () => {},
  stepRecordingDevice: () => {},
}));

/* Yerleşim ölçümü için GERÇEK panel açma zinciri: dosya seçici köprüde. */
vi.mock("../../api/tauri.js", () => ({
  isTauriRuntime: () => true,
  pickSessionRecording: async () => PATH,
  loadSessionRecording: async () => ({
    fileName: FILE,
    base64: "",
    bytes: 2097152,
    totalBytes: 2097152,
    truncated: false,
    path: PATH,
    startedAt: null,
    stoppedAt: null,
    stopSource: null,
  }),
  loadRecordingAnalysis: async () => null,
  saveRecordingAnalysis: async () => {},
  saveFileDialog: async () => "",
  sessionRecordingLibrary: async () => h.library,
}));

/* ------------------------------------------------------------ fixture ---- */

const FILE = "cihaz-ble-20261207-235900-999.bin";
const PATH = `C:\\kayit\\${FILE}`;

/**
 * EN KÖTÜ DURUM metinleri: uzun tür adı, üç haneli tekrar, iki dönemli ölçü,
 * "dışarıda" etiketi ve 144,5°'lik yön. Sütun 21-58 px'e düşerken kırpılma
 * burada çıkar (bulunursa düzeltme CSS/sütun payında yapılır).
 */
const DETECTIONS = [
  {
    type: "tünel", x: -2, y: -1, z: 0, widthM: 13.68, lengthM: 13.68, depth: 12.4,
    depthKnown: true, tier: "kesinleşti", confidence: 0.9,
  },
  {
    type: "metal", x: 2, y: -1.2, z: 1, widthM: 10.24, lengthM: 9.87, depth: 10.2,
    depthKnown: true, tier: "aday", confidence: 0.6, metalSpread: 0.31,
  },
  {
    type: "oda", x: 5, y: -0.8, z: 3, widthM: 9.5, lengthM: 9.5, depth: 8.8,
    depthKnown: true, tier: "zayıf", confidence: 0.3,
  },
  {
    type: "mezar", x: 8, y: -0.4, z: 3, widthM: 3.2, lengthM: 4.8, depth: 0,
    depthKnown: false, tier: "belirsiz", confidence: 0.2, originOutside: true,
  },
];

const rowOf = (index, verdict, extra = {}) => ({
  index,
  verdict,
  type: DETECTIONS[index].type,
  reason: "tekrar bandı ve kademe şartı birlikte sağlandı",
  repeatCount: 12 + index,
  tier: DETECTIONS[index].tier,
  widthM: DETECTIONS[index].widthM,
  lengthM: DETECTIONS[index].lengthM,
  depth: DETECTIONS[index].depth,
  depthKnown: DETECTIONS[index].depthKnown,
  heightMeasured: true,
  heightM: 1.35,
  rangeText: `128,${40 + index} birim · KKB 144,5°`,
  strongest: index === 1,
  band: { longM: 12.5, shortM: 8.25 },
  ...extra,
});

const RESULT = {
  ok: true,
  fileName: FILE,
  points: 4,
  analysis: { detections: DETECTIONS, frame: { widthM: 20, lengthM: 20 }, depthUnit: "m", passes: 4 },
  built: { cells: [], gridRes: 0 },
  verdict: {
    rows: [
      rowOf(0, "draw"),
      rowOf(1, "candidate"),
      rowOf(2, "drop"),
      rowOf(3, "drop", { originOutside: true, rangeText: "" }),
    ],
    counts: { total: 4, draw: 1, candidate: 1, drop: 2, bands: 0 },
    strongest: null,
  },
  rangeUnit: "birim",
  rangeScale: null,
  operatorFrame: { widthM: 20, lengthM: 20 },
  captureOrigin: { x: 0, z: 0, inside: true },
  referenceApplied: false,
  recording: null,
};

vi.mock("../recordingAnalysis.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeRecording: async () => ({ ...RESULT }),
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
}));

/* ---------------------------------------------------------------- DOM ---- */

const browser = findBrowser();
if (!browser) {
  console.warn("[screen-layout] gerçek render ölçümü ATLANDI: Chromium/Chrome bulunamadı");
}

installRecordingDom();
const panelModule = await import("../recordingPanel.js");

beforeAll(async () => {
  panelModule.bindRecordingPanel();
  await flushDom();
  h.library = {
    exists: true,
    dir: "C:\\kayit",
    count: 1,
    recent: [{
      path: PATH,
      fileName: FILE,
      bytes: 2097152,
      modifiedMs: Date.UTC(2026, 11, 7, 23, 59, 0),
      complete: true,
      name: null,
    }],
  };
  els["recording-recent-refresh"].click();
  await flushDom();
  // TEK giriş yolu: son kayıt satırı → analiz → tablo.
  els["recording-recent-rows"].children[0].click();
  await flushDom();
});

describe.skipIf(!browser)("1280/1440 gerçek render — taşma ve kırpılma yok", () => {
  it("ölçülen yerleşimde sayfa/panel/şerit/deste/tablo yatay taşmaz, hücre kırpılmaz", async () => {
    const tableHtml = els["recording-rows"].innerHTML;
    // Tablo gerçekten üretildi mi? Boş tablo ölçümü hiçbir şey kanıtlamaz.
    expect(tableHtml).toContain("<table class=\"recording-table\">");
    expect(tableHtml.match(/<tr data-index=/g) || []).toHaveLength(4);

    // TÜRE GÖRE KATEGORİ (gerçek panel HTML'i): ADAY grubu EN ÜSTTE.
    const groupTags = [...tableHtml.matchAll(/<tr class="recording-group" data-candidate="([01])">([\s\S]*?)<\/tr>/g)];
    expect(groupTags, "her satır bir kategori başlığında").toHaveLength(4);
    expect(groupTags[0][1], "ilk kategori ADAY").toBe("1");
    expect(groupTags[0][2]).toMatch(/ADAY/);
    expect(tableHtml.indexOf("recording-group"), "kategori başlığı ilk veri satırından önce")
      .toBeLessThan(tableHtml.indexOf("<tr data-index="));

    const out = await measureScreenLayout({
      widths: SCREEN_WIDTHS,
      tableHtml,
      browser,
      screenshotDir: join(process.cwd(), "reports", "canli-bina"),
    });
    expect(out, "tarayıcı ölçüm vermedi").not.toBeNull();
    expect(out.results.map((r) => r.width)).toEqual(SCREEN_WIDTHS);

    // Ölçülen sayılar koşum çıktısında görünür (rapor kanıtı).
    for (const r of out.results) {
      console.log(
        `[screen-layout ${r.width}px] sayfa ${r.page.scroll}/${r.page.client}`
        + ` · sol ${r.leftPanel.width} · sağ ${r.rightPanel.width}`
        + ` · şerit ${r.indicators.scroll}/${r.indicators.client} (çip ${r.chips[0]?.width})`
        + ` · deste ${r.deck.scroll}/${r.deck.client}`
        + ` · tablo ${r.table.scroll}/${r.table.client}`
        + ` · kırpık hücre ${r.clippedCells}/${r.cells.length}`
        + ` · en dar sütun ${Math.min(...r.cells.map((c) => c.width))}`
        + ` · ekran ${r.screenshot || "—"}`,
      );
    }

    for (const r of out.results) {
      const at = `${r.width}px`;
      expect(r.page.overflow, `${at} · sayfa yatay taşıyor`).toBe(false);
      expect(r.leftPanel?.overflow, `${at} · sol panel yatay taşıyor`).toBe(false);
      expect(r.rightPanel?.overflow, `${at} · sağ panel yatay taşıyor`).toBe(false);
      expect(r.rightPanel?.width, `${at} · sağ panel 340 px`).toBeCloseTo(340, 0);
      expect(r.leftPanel?.width, `${at} · sol panel 400 px`).toBeCloseTo(400, 0);

      // Gösterge şeridi: beş yuva, kap taşmaz; çipler kabın içinde.
      expect(r.chips, `${at} · beş gösterge`).toHaveLength(5);
      expect(r.indicators?.overflow, `${at} · gösterge şeridi taşıyor`).toBe(false);
      for (const chip of r.chips) {
        expect(chip.overflow, `${at} · ${chip.key} çipi taşıyor`).toBe(false);
      }

      // Deste başlığı (ad + kare + notlar) kendi kutusundan taşmaz.
      expect(r.deck?.overflow, `${at} · deste başlığı taşıyor`).toBe(false);
      expect(r.deckGroup?.overflow, `${at} · deste grubu taşıyor`).toBe(false);

      // Tablo: kap ve tablo panel içeriğine oturur; hiçbir hücre kırpılmaz.
      expect(r.rows?.overflow, `${at} · #recording-rows yatay taşıyor`).toBe(false);
      expect(r.table?.overflow, `${at} · tablo yatay taşıyor`).toBe(false);
      expect(r.table?.width, `${at} · tablo panel içeriğinden geniş`)
        .toBeLessThanOrEqual((r.rows?.client || 0) + 1);
      // 4 veri satırı × 8 sütun + 8 başlık + 4 kategori başlığı (türe göre grup).
      expect(r.cells.length, `${at} · 4 satır × 8 sütun + 8 başlık + 4 kategori`).toBe(44);
      for (const cell of r.cells) {
        const where = `${at} · sütun ${cell.col} "${cell.text}"`;
        expect(cell.clipped, `${where} metni kırpılıyor (${cell.scroll}/${cell.client})`).toBe(false);
        expect(cell.childrenOutside, `${where} içeriği hücre dışına çıkıyor`).toBe(false);
        expect(cell.width, `${where} sıfır/sınırsız genişlik`).toBeGreaterThan(8);
      }
    }
  }, 300_000);
});
