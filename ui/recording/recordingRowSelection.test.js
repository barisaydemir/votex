import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * TABLO SATIRI SEÇİMİ — KİLİT.
 *
 * Operatör isteği: "2B planda tespitlere tablo numaralarını yaz ve tablo satırı
 * seçilince plandaki şekil ile 3B gövde işaretlensin; kamera oynamasın,
 * hüküm/ölçüm değişmesin."
 *
 * Bu test panelin GERÇEK modülünü koşar; yalnız native köprü, 3B/sahne katmanı
 * ve kamera katmanı taklit edilir. Ölçülen iddialar:
 *  · Satır tıklaması ANALİZ KOŞMAZ (`analyzeRecording` çağrısı artmaz) ve
 *    KAMERAYI OYNATMAZ (`flyCamera*` çağrısı artmaz) → ölçüm/hüküm değişmez.
 *  · Plan, satırın TABLO numarasıyla ve seçili tespitle yeniden basılır; 3B'ye
 *    AYNI tespit nesnesi işaret için verilir.
 *  · Aynı satıra ikinci tıklama seçimi kaldırır; referans seçimi ayrı `⌖`
 *    düğmesindedir (o yol analizi bilerek yeniden koşturur).
 */

const h = vi.hoisted(() => ({
  calls: { analyze: [] },
  fly: [],
  paint: [],
  highlight: [],
  cleared: 0,
  library: null,
  // Sözleşme: yeni girdi panelin KENDİ temizleyicisini çağırır (üretimde
  // `analysisContract` böyle bağlar) — seçim de o yoldan sıfırlanır.
  surface: null,
}));

vi.mock("../app/state.js", () => ({
  $: (id) => globalThis.document.getElementById(id),
  state: {},
}));

vi.mock("../app/analysisContract.js", () => ({
  clearAnalysisSurface: (tab) => {
    if (h.surface && h.surface.tab === tab) h.surface.clear();
    return true;
  },
  registerAnalysisSurface: (surface) => { h.surface = surface; },
}));

vi.mock("../app/uiMemory.js", () => ({
  readUiMemory: () => ({}),
  rememberRecordingApprovals: () => {},
  rememberRecordingAutoFrame: () => {},
  rememberRecordingFrame: () => {},
  rememberRecordingSurface: () => {},
}));

vi.mock("../viewer/scene.js", () => ({
  ensureViewer: () => {},
}));

// Kamera katmanı: uçuş çağrıları SAYILIR (seçim bunları artırmamalı).
// KISMİ taklit: modülün sabitleri (FLY_CAMERA_POSE …) başka modüllerce de
// okunuyor — yalnız uçuş fonksiyonları gözlenir.
vi.mock("../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: () => ({ position: { x: 0, y: 6, z: 0 }, target: { x: 0, y: 0, z: 0 } }),
  flyCameraTo: (...args) => h.fly.push(["to", ...args]),
  flyCameraToPose: (...args) => h.fly.push(["pose", ...args]),
}));

vi.mock("../hybrid/objectShape.js", async (importOriginal) => ({
  ...(await importOriginal()),
  classifyObjectShape: () => ({ shape: "box", label: "kutu" }),
}));

vi.mock("../hybrid/structureMeshes.js", async (importOriginal) => ({
  ...(await importOriginal()),
  nominalHeightFor: () => ({ heightM: 0 }),
}));

vi.mock("../hybrid/objectSummary.js", async (importOriginal) => ({
  ...(await importOriginal()),
  depthUnitNote: () => "bilinmiyor",
}));

vi.mock("../ui/stageClock.js", () => ({
  resetStageClock: () => {},
  setStageClockProgress: () => {},
  setStageClockRecording: () => {},
}));

vi.mock("../ui/reportExport.js", () => ({
  captureSceneImage: () => null,
}));

vi.mock("./recordingFrame.js", () => ({
  composeFrameImage: async () => null,
  frameCaptionLines: () => [],
}));

/* ------------------------------------------------------------ fixture ---- */

const FILE = "cihaz-ble-20261127-090522-464.bin";
const PATH = `C:\\r\\${FILE}`;

const DETECTIONS = [
  {
    type: "void", x: -2, y: -1, z: 0, widthM: 2, lengthM: 2, depth: 1, depthKnown: true, tier: "confirmed", confidence: 0.9,
  },
  {
    type: "metal", x: 2, y: -1.2, z: 1, widthM: 1.5, lengthM: 2, depth: 1.2, depthKnown: true, tier: "candidate", confidence: 0.6,
  },
  {
    type: "void", x: 5, y: -0.8, z: 3, widthM: 1, lengthM: 1, depth: 0.8, depthKnown: true, tier: "weak", confidence: 0.3,
  },
];

const rowOf = (index, verdict) => {
  const d = DETECTIONS[index];
  return {
    index,
    verdict,
    type: d.type,
    reason: "test gerekçesi",
    repeatCount: 1,
    tier: d.tier,
    widthM: d.widthM,
    lengthM: d.lengthM,
    depth: d.depth,
    depthKnown: true,
    heightMeasured: true,
    heightM: 1,
    rangeText: "",
    strongest: false,
    band: null,
  };
};

const RESULT = {
  ok: true,
  fileName: FILE,
  points: 3,
  analysis: {
    detections: DETECTIONS,
    frame: { widthM: 10, lengthM: 10 },
    depthUnit: "m",
    // Tur satırı özette görünsün: seçim + kaynak (canlı benzetimi hedefi).
    passes: 4,
    passesMeasured: true,
    passTarget: 3,
  },
  built: { cells: [], gridRes: 0 },
  verdict: {
    rows: [rowOf(0, "draw"), rowOf(1, "candidate"), rowOf(2, "drop")],
    counts: { total: 3, draw: 1, candidate: 1, drop: 1, bands: 0 },
    strongest: null,
  },
  rangeUnit: "birim",
  rangeScale: null,
  operatorFrame: { widthM: 10, lengthM: 10 },
  captureOrigin: { x: 0, z: 0, inside: true },
  referenceApplied: false,
  recording: null,
};

vi.mock("./recordingAnalysis.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeRecording: async (input) => {
    h.calls.analyze.push({ ...input });
    // Referans uygulandıysa sonuç da söyler (panel `referenceApplied`i okur).
    return { ...RESULT, referenceApplied: Boolean(input?.reference) };
  },
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
}));

vi.mock("./recordingScene.js", () => ({
  clearRecordingStructures: () => {},
  clearRecordingHighlight: () => { h.cleared += 1; return true; },
  // Hover vurgusu testte ayrı ölçülür; panel yolu burada yalnız çağırır.
  clearRecordingHover: () => 0,
  hoverRecordingStructure: () => ({ hovered: false, parts: 0, reason: "" }),
  drawRecordingDepthScale: () => ({ drawn: false }),
  drawRecordingDevice: () => ({ drawn: false, points: 0 }),
  drawRecordingStructures: (groups) => ({ drawn: (groups?.draw?.length || 0) + (groups?.candidate?.length || 0), reason: "" }),
  drawRecordingSurface: () => ({ drawn: false, cells: 0 }),
  highlightRecordingStructure: (detection) => { h.highlight.push(detection); return { marked: true }; },
  revealSpec: () => [],
  setRecordingSurfaceVisible: () => {},
  recordingDepthRangeText: () => "",
  paintRecordingPlan: (canvas, groups, options) => {
    h.paint.push({ groups, options });
    return { drawn: 3, numbers: 3, highlighted: null };
  },
  pauseRecordingDevice: () => {},
  planBoundsOf: () => null,
  // Kadraj VAR: ilk analizde kamera bir kez uçar (seçim bunu artırmamalı).
  recordingFramePlan: () => ({ cx: 0, cy: 0, cz: 0, radiusM: 5 }),
  planPointAt: () => null,
  playRecordingDevice: () => {},
  recordingDeviceState: () => ({ ready: false }),
  recordingDrawText: () => "",
  resetRecordingDevice: () => {},
  seekRecordingDevice: () => {},
  setRecordingDeviceSpeed: () => {},
  stepRecordingDevice: () => {},
}));

vi.mock("../api/tauri.js", () => ({
  isTauriRuntime: () => true,
  pickSessionRecording: async () => PATH,
  loadSessionRecording: async () => ({
    fileName: FILE,
    base64: "",
    bytes: 69993,
    totalBytes: 69993,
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

/* ---------------------------------------------------------------- DOM ---- */

function makeEl(id) {
  const el = {
    id,
    tagName: "DIV",
    className: "",
    textContent: "",
    title: "",
    value: "",
    checked: false,
    disabled: false,
    hidden: false,
    type: "",
    style: {},
    dataset: {},
    attrs: {},
    children: [],
    _handlers: {},
    width: 320,
    height: 200,
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name);
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    appendChild(node) {
      this.children.push(node);
      return node;
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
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

const els = {};
const flush = async () => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};

let panel = null;

/** Satır tıklaması: yalnız `tr[data-index]` hedefi (düğmeler ayrı testte). */
const clickRow = (index) => {
  const target = {
    closest: (selector) => (selector === "tr[data-index]" ? { dataset: { index: String(index) } } : null),
  };
  for (const fn of els["recording-rows"]._handlers.click || []) fn({ target });
};

const clickReference = (index) => {
  const target = {
    closest: (selector) => (selector === ".recording-reference-btn"
      ? { dataset: { index: String(index) } }
      : null),
  };
  for (const fn of els["recording-rows"]._handlers.click || []) fn({ target });
};

beforeAll(async () => {
  globalThis.document = {
    body: { dataset: {} },
    getElementById: (id) => {
      if (!els[id]) els[id] = makeEl(id);
      return els[id];
    },
    querySelectorAll: () => [],
    createElement: (tag) => {
      const node = makeEl(`${tag}#${els.__n = (els.__n || 0) + 1}`);
      node.tagName = String(tag).toUpperCase();
      return node;
    },
  };
  panel = await import("./recordingPanel.js");
  panel.bindRecordingPanel();
  await flush();
});

beforeEach(async () => {
  h.calls.analyze.length = 0;
  h.fly.length = 0;
  h.paint.length = 0;
  h.highlight.length = 0;
  h.cleared = 0;
  h.library = {
    exists: true,
    dir: "C:\\r",
    count: 1,
    recent: [{
      path: PATH,
      fileName: FILE,
      bytes: 69993,
      modifiedMs: Date.UTC(2026, 10, 27, 6, 7, 1),
      complete: true,
      name: null,
    }],
  };
  els["recording-recent-refresh"].click();
  await flush();
  // Analiz bir kez koştu (açma zinciri). Seçim testleri bunun üstüne biner.
  els["recording-recent-rows"].children[0].click();
  await flush();
});

describe("tablo satırı seçimi — yalnız işaret", () => {
  it("satır tıklaması analizi ve kamerayı KOŞMAZ; ölçüm/hüküm aynı kalır", () => {
    expect(h.calls.analyze).toHaveLength(1);
    const flyBefore = h.fly.length;
    const summary = els["recording-summary"].textContent;
    // TUR SATIRI özette: seçilen tur + kaynağı (panel kendi cümlesini kurmaz).
    expect(summary).toContain("tur 4 · kaynak: canlı benzetimi (hedef 3 yapı)");
    const note = els["recording-note"].textContent;
    const paints = h.paint.length;

    clickRow(1);

    expect(h.calls.analyze).toHaveLength(1);
    expect(h.fly).toHaveLength(flyBefore);
    expect(els["recording-summary"].textContent).toBe(summary);
    expect(els["recording-note"].textContent).toBe(note);
    // Plan yeniden basıldı: aynı sonuçtan, seçimle.
    expect(h.paint.length).toBe(paints + 1);
  });

  it("plan TABLO numarasıyla basılır ve seçilen satırın şekli işaretlenir", () => {
    clickRow(1);
    const last = h.paint[h.paint.length - 1];
    const numbers = last.options.numbers;
    expect([...numbers.values()]).toEqual([1, 2, 3]);
    expect(numbers.get(DETECTIONS[1])).toBe(2);
    expect(last.options.selected).toBe(DETECTIONS[1]);
    // 3B'ye AYNI tespit nesnesi gider (ikinci bir eşleme yok).
    expect(h.highlight[h.highlight.length - 1]).toBe(DETECTIONS[1]);
  });

  it("seçili satır tabloda işaretlenir (aria/veri, tek satır)", () => {
    clickRow(1);
    const html = els["recording-rows"].innerHTML;
    expect(html).toContain("is-selected");
    expect(html).toContain('data-selected="1"');
    expect((html.match(/data-selected="1"/g) || [])).toHaveLength(1);
    expect((html.match(/data-selected="0"/g) || [])).toHaveLength(2);
    expect(els["recording-rows"].innerHTML).toContain('data-index="1"');
  });

  it("aynı satıra ikinci tıklama seçimi kaldırır", () => {
    const clearedBefore = h.cleared;
    clickRow(2);
    expect(h.cleared).toBe(clearedBefore);
    clickRow(2);
    expect(h.cleared).toBe(clearedBefore + 1);
    expect(els["recording-rows"].innerHTML).not.toContain("is-selected");
    expect(els["recording-rows"].innerHTML).not.toContain('data-selected="1"');
    expect(h.calls.analyze).toHaveLength(1);
  });

  it("seçim süzgeç/tablo yeniden çiziminde kaybolmaz (hüküm değişmez)", () => {
    clickRow(0);
    const analyzeBefore = h.calls.analyze.length;
    // Süzgeç çipi tabloyu SATIR seçiminden bağımsız yeniden basar.
    const chip = { dataset: { filter: "all" }, closest: () => chip };
    for (const fn of els["recording-verdict-filters"]._handlers.click || []) fn({ target: chip });
    expect(els["recording-rows"].innerHTML).toContain('data-selected="1"');
    expect(h.calls.analyze).toHaveLength(analyzeBefore);
  });
});

describe("referans seçimi ayrı düğmede", () => {
  it("⌖ analizi bilerek yeniden koşturur ve referans satırı yazar", async () => {
    expect(h.calls.analyze).toHaveLength(1);
    clickReference(1);
    await flush();
    expect(h.calls.analyze).toHaveLength(2);
    const reference = h.calls.analyze[1].reference;
    expect(typeof reference?.fx).toBe("number");
    expect(typeof reference?.fy).toBe("number");
    expect(els["recording-reference"].textContent).toBe("referans: tarama #2");
    // Satır seçimi bu yolu TETİKLEMEZ (yukarıdaki sayaçlar ayrıdır).
    expect(els["recording-rows"].innerHTML).not.toContain("is-selected");
  });

  it("kaynak kilidi: satır tıklaması `selectRow`, referans düğmesi `selectRowReference`", () => {
    const src = readFileSync(new URL("./recordingPanel.js", import.meta.url), "utf8");
    // Tek seçim yolu: satır → `selectRow` (analiz yok).
    expect(src).toContain("selectRow(index);");
    // Referans seçimi TEK yerde çağrılır: ⌖ düğmesi (tanım sayılmaz).
    expect(src.match(/selectRowReference\(Number\(/g)).toHaveLength(1);
    expect(src).toContain('class="recording-reference-btn"');
    // Plan numarası TABLO indeksinden kurulur (ikinci numaralandırma yok).
    expect(src).toContain("numbers: new Map(detections.map((detection, i) => [detection, i + 1])),");
  });
});
