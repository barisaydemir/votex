import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SON KAYITLAR — TIKLAMA YOLU KİLİDİ.
 *
 * Operatör isteği: "Son kayıtlar satırına tıklama yolunu da testle kilitle:
 * tıklanan kaydın seçiciyle aynı açma zincirine gittiğini ve adın nottan
 * geldiğini doğrula."
 *
 * Bu test panelin GERÇEK modülünü koşar; yalnız native köprü (dosya okuma/not
 * okuma) ve 3B/sahne katmanı taklit edilir. Ölçülen iddialar:
 *  · Listeye tıklamak `loadSessionRecording`ı SEÇİCİNİN verdiği AYNI yolla
 *    çağırır (tek açma zinciri `openDesktopRecording`) — çağrı dizileri birebir
 *    aynıdır, ikinci bir açma yolu yoktur.
 *  · Satırın başlığı AD'dır ve ad kaydın yanındaki analiz notundan
 *    (`RecordingAnalysisNote.name`) okunur; notta ad yoksa ad UYDURULMAZ
 *    (dosya adı gösterilir, ad alanı boş kalır).
 */

const h = vi.hoisted(() => ({
  // Çağrı izi: iki yolun dizileri BİREBİR karşılaştırılır.
  calls: { load: [], note: [], analyze: [] },
  library: null,
  note: null,
  picked: "",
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

// KISMİ taklit: sabitler (FLY_CAMERA_POSE …) başka modüllerin import zincirinde
// okunuyor; yalnız uçuş fonksiyonları susturulur.
vi.mock("../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: () => null,
  flyCameraTo: () => {},
  flyCameraToPose: () => {},
}));

// Kısmi taklit: bu modüller başka modüllerce de okunuyor (sabitler gerekir).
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

vi.mock("./recordingAnalysis.js", () => ({
  analyzeRecording: async (input) => {
    h.calls.analyze.push({ ...input });
    return { ok: false, reason: "test" };
  },
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
  recordingPassNote: () => "",
}));

vi.mock("./recordingScene.js", () => ({
  clearRecordingHighlight: () => false,
  clearRecordingStructures: () => {},
  drawRecordingDepthScale: () => ({ drawn: false }),
  drawRecordingDevice: () => ({ drawn: false, points: 0 }),
  drawRecordingStructures: () => ({ drawn: 0, reason: "" }),
  drawRecordingSurface: () => ({ drawn: false, cells: 0 }),
  highlightRecordingStructure: () => ({ marked: false }),
  revealSpec: () => [],
  setRecordingSurfaceVisible: () => {},
  recordingDepthRangeText: () => "",
  paintRecordingPlan: () => {},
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
  pickSessionRecording: async () => h.picked,
  loadSessionRecording: async (path) => {
    h.calls.load.push(path);
    const fileName = String(path).split(/[\\/]/).pop();
    return {
      fileName,
      base64: "",
      bytes: 69993,
      totalBytes: 69993,
      truncated: false,
      path,
      startedAt: null,
      stoppedAt: null,
      stopSource: null,
    };
  },
  loadRecordingAnalysis: async (path) => {
    h.calls.note.push(path);
    return h.note;
  },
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
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attrs[name];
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

/* -------------------------------------------------------------- fixtures -- */

const PATH = "C:\\r\\cihaz-ble-20261127-090522-464.bin";
const FILE = "cihaz-ble-20261127-090522-464.bin";
const NAME = "Kuzey tünel";

const libraryWithName = () => ({
  exists: true,
  dir: "C:\\r",
  count: 1,
  recent: [
    {
      path: PATH,
      fileName: FILE,
      bytes: 69993,
      modifiedMs: Date.UTC(2026, 10, 27, 6, 7, 1),
      complete: true,
      // AD: Rust `scan_library` kaydın yanındaki analiz notundan okur.
      name: `  ${NAME}  `,
    },
  ],
});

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
});

beforeEach(async () => {
  h.calls.load.length = 0;
  h.calls.note.length = 0;
  h.calls.analyze.length = 0;
  h.library = libraryWithName();
  // Not: ad AYNI kaydın yanındaki analiz notunda durur.
  h.note = { name: NAME };
  h.picked = PATH;
  els["recording-recent-refresh"].click();
  await flush();
});

describe("son kayıtlar — satır tıklaması seçiciyle AYNI açma zinciri", () => {
  it("liste TÜM kayıtları basar — panel kendi kesmesini yazmaz", async () => {
    const recent = Array.from({ length: 12 }, (_, i) => ({
      path: `C:\\r\\cihaz-ble-20261127-08${String(i).padStart(2, "0")}-000.bin`,
      fileName: `cihaz-ble-20261127-08${String(i).padStart(2, "0")}-000.bin`,
      bytes: 100 + i,
      modifiedMs: Date.UTC(2026, 10, 27, 5, 47, 3) - i * 1000,
      complete: true,
      name: null,
    }));
    h.library = { ...libraryWithName(), count: recent.length, recent };
    els["recording-recent-refresh"].click();
    await flush();

    const rows = els["recording-recent-rows"].children;
    expect(rows).toHaveLength(12);
    expect(rows.map((row) => row.dataset.path)).toEqual(recent.map((row) => row.path));
  });

  it("liste satırı adı analiz notundan basar (ad → başlık, dosya adı alt satırda)", () => {
    const rows = els["recording-recent-rows"].children;
    expect(rows).toHaveLength(1);
    const [title, detail] = rows[0].children;
    expect(title.textContent).toBe(NAME);
    expect(detail.textContent).toContain(FILE);
  });

  it("satıra tıklamak seçicinin zincirini koşar (load → not → analiz)", async () => {
    els["recording-recent-rows"].children[0].click();
    await flush();

    expect(h.calls.load).toEqual([PATH]);
    expect(h.calls.note).toEqual([PATH]);
    // Analiz AYNI dosya adıyla koşar: liste yalnız hangi kaydın açılacağını seçer.
    expect(h.calls.analyze.map((row) => row.path)).toEqual([FILE]);
    // AD NOTTAN: alan nottaki adı taşır (ad uydurulmaz).
    expect(els["recording-name"].value).toBe(NAME);
  });

  it("seçici de satırla AYNI çağrı dizisini üretir — ikinci açma yolu yok", async () => {
    els["recording-recent-rows"].children[0].click();
    await flush();
    const fromRow = {
      load: [...h.calls.load],
      note: [...h.calls.note],
      analyze: h.calls.analyze.map((row) => row.path),
    };

    h.calls.load.length = 0;
    h.calls.note.length = 0;
    h.calls.analyze.length = 0;

    els["recording-pick"].click();
    await flush();
    const fromPicker = {
      load: [...h.calls.load],
      note: [...h.calls.note],
      analyze: h.calls.analyze.map((row) => row.path),
    };

    expect(fromRow).toEqual(fromPicker);
    expect(fromPicker.load).toEqual([PATH]);
  });

  it("notta ad yoksa ad UYDURULMAZ: alan boş, başlık dosya adı", async () => {
    h.note = { frame: null };
    h.library = { ...libraryWithName(), recent: [{ ...libraryWithName().recent[0], name: null }] };
    els["recording-recent-refresh"].click();
    await flush();

    expect(els["recording-recent-rows"].children[0].children[0].textContent).toBe(FILE);
    els["recording-recent-rows"].children[0].click();
    await flush();
    expect(els["recording-name"].value).toBe("");
  });

  it("kaynak kilidi: tek açma zinciri (`openDesktopRecording`), tek dosya okuma", () => {
    const src = readFileSync(new URL("./recordingPanel.js", import.meta.url), "utf8");
    // Dosya okuma TEK yerde: açma zincirinin içinde.
    expect(src.match(/loadSessionRecording\(/g)).toHaveLength(1);
    // İki giriş de aynı zincire bağlanır (seçici + son kayıtlar satırı).
    expect(src.match(/await openDesktopRecording\(/g)).toHaveLength(2);
    expect(src).toContain("void openRecentRecording(row.path);");
    expect(src).toContain("await openDesktopRecording(target);");
    expect(src).toContain("await openDesktopRecording(path);");
    // AD tek kaynaktan: notun `name`i (yeni depo yok).
    expect(src).toContain("applyRecordingName(note?.name);");
  });
});
