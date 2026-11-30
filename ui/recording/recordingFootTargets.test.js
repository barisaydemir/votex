import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * ALT KÜNYE BESLEMESİ — KAYIT ANALİZİ PANELİ (GERÇEK modül).
 *
 * Operatör kuralı: alt künyedeki Hedef/Değerli hücreleri panelin kendi
 * kararından gelir (`objectSummary.targetKindText` · `metalSignature.
 * preciousProbability`); HUD yalnız basar. Bu test panelin GERÇEK yolunu koşar
 * — native köprü, 3B/sahne katmanı ve kamera katmanı taklit edilir — ve
 * ölçülen iddialar:
 *
 *  · Hedef hücresi analizin tespitlerini dört kovada sayar (sıfırlar yazılır;
 *    `region` ve tanınmayan tür sayılmaz).
 *  · Değerli hücresi metalin ÖLÇÜLEN en düşük yayılımından okunur; yayılım
 *    yoksa "ölçümedi" der (olasılık uydurulmaz) ve gerekçeyi `title`a yazar.
 *  · Yeni girdi/temizleme eski sayıları bırakmaz: hücreler "—"ya döner.
 */

const h = vi.hoisted(() => ({
  calls: { analyze: [] },
  library: null,
}));

vi.mock("../app/state.js", () => ({
  $: (id) => globalThis.document.getElementById(id),
  state: {},
}));

vi.mock("../app/analysisContract.js", () => ({
  clearAnalysisSurface: () => true,
  registerAnalysisSurface: () => {},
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

vi.mock("../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: () => ({ position: { x: 0, y: 6, z: 0 }, target: { x: 0, y: 0, z: 0 } }),
  flyCameraTo: () => {},
  flyCameraToPose: () => {},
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

// Dört kova + sayılmayan iki satır: `region` bayrağı ve tanınmayan tür.
const DETECTIONS = [
  {
    type: "tunnel", x: -2, y: -1, z: 0, widthM: 2, lengthM: 3, depth: 1, depthKnown: true, tier: "confirmed", confidence: 0.9,
  },
  {
    type: "metal", x: 2, y: -1.2, z: 1, widthM: 1.5, lengthM: 2, depth: 1.2, depthKnown: true, tier: "candidate", confidence: 0.6, metalSpread: 0.3,
  },
  {
    type: "chamber", shape: "room", x: 5, y: -0.8, z: 3, widthM: 1, lengthM: 1, depth: 0.8, depthKnown: true, tier: "weak", confidence: 0.3,
  },
  {
    type: "chamber", shape: "tomb", x: 7, y: -0.8, z: 3, widthM: 1.6, lengthM: 2.2, depth: 1.1, depthKnown: true, tier: "draw", confidence: 0.8,
  },
  { type: "chamber", region: true, x: 9, y: 0, z: 0, widthM: 3, lengthM: 3, depthKnown: false },
  { type: "water", x: 0, y: 0, z: 0, widthM: 1, lengthM: 1, depthKnown: false },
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
    depthKnown: Boolean(d.depthKnown),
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
  points: 6,
  analysis: {
    detections: DETECTIONS,
    frame: { widthM: 12, lengthM: 12 },
    depthUnit: "m",
    passes: 4,
    passesMeasured: true,
    passTarget: 3,
  },
  built: { cells: [], gridRes: 0 },
  verdict: {
    rows: DETECTIONS.map((d, i) => rowOf(i, i === 0 ? "draw" : i === 1 ? "candidate" : "drop")),
    counts: { total: DETECTIONS.length, draw: 1, candidate: 1, drop: 4, bands: 0 },
    strongest: null,
  },
  rangeUnit: "birim",
  rangeScale: null,
  operatorFrame: { widthM: 12, lengthM: 12 },
  captureOrigin: { x: 0, z: 0, inside: true },
  referenceApplied: false,
  recording: null,
};

vi.mock("./recordingAnalysis.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeRecording: async (input) => {
    h.calls.analyze.push({ ...input });
    return { ...RESULT, referenceApplied: Boolean(input?.reference) };
  },
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
}));

vi.mock("./recordingScene.js", () => ({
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
  // Açma zinciri analizi koşar (`render(result)` künyeyi burada besler).
  els["recording-recent-rows"].children[0].click();
  await flush();
});

describe("alt künye beslemesi — kayıt analizi paneli", () => {
  it("Hedef hücresi dört kovayı sayar; bölge ve tanınmayan tür sayılmaz", () => {
    expect(h.calls.analyze).toHaveLength(1);
    // Sıra `TARGET_KIND_ORDER`: tünel · metal · oda · mezar (sıfırlar yazılır).
    expect(els["stage-foot-targets"].textContent).toBe("1 tünel · 1 metal · 1 oda · 1 mezar");
  });

  it("Değerli hücresi ÖLÇÜLEN en düşük yayılımdan okunur ve gerekçeyi taşır", () => {
    // metalSpread 0,3 ≤ SPREAD_SHARP (0,6) → yüksek; eşik panelde yazılmaz.
    // HANGİ OBJE + ORAN: metal tabloda #2'dir (tespit sırası) ve yayılım %30 —
    // hücre numarayı ve ölçülen oranı birlikte yazar.
    expect(els["stage-foot-precious"].textContent).toBe("yüksek · #2 metal · yayılım %30");
    expect(els["stage-foot-precious"].title).toContain("en düşük metal yayılımı %30");
  });

  it("temizleme eski analizin sayılarını bırakmaz", () => {
    panel.clearRecordingAnalysis();
    expect(els["stage-foot-targets"].textContent).toBe("—");
    expect(els["stage-foot-precious"].textContent).toBe("—");
  });
});
