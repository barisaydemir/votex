import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { els, flushDom, installRecordingDom } from "./helpers/recordingDom.js";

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


const flush = flushDom;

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

// Kayıt paneli ön yüklemesi — gerekçe/ölçüm: helpers/recordingDom.js.
installRecordingDom();
const panelModule = await import("./recordingPanel.js");

beforeAll(async () => {
  panel = panelModule;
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

  it("oynatma künyesi taşıma kartına TEK modülden yazılır (künye yoksa —)", async () => {
    els["recording-recent-rows"].children[0].click();
    await flush();
    const info = els["recording-transport-info"].textContent;
    // Oynatma FPS'i her zaman GÖSTERİM'dir; kayıt FPS'i künye varsa ölçülür.
    expect(info).toContain("kare/sn (gösterim)");
    expect(info).toContain("kayıt ");
    expect(info).toContain("hücre ");
    expect(info).toContain("nokta");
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

  it("OTURUM: bölütler tek başlık altında, başlık açar/kapar ve kayıt AÇMAZ", async () => {
    const session = Array.from({ length: 3 }, (_, i) => ({
      path: `C:\\r\\cihaz-ble-20261208-10000${i}-00${i + 1}.bin`,
      fileName: `cihaz-ble-20261208-10000${i}-00${i + 1}.bin`,
      bytes: 1000 * (i + 1),
      modifiedMs: Date.UTC(2026, 11, 8, 7, i, 0),
      complete: true,
      name: NAME,
      sessionId: "S1",
      segmentIndex: 3 - i,
    }));
    h.library = { exists: true, dir: "C:\\r", count: 3, recent: session };
    els["recording-recent-refresh"].click();
    await flush();

    const list = els["recording-recent-rows"];
    // TEK başlık satırı — 3 bölüt satırı başlığın altında.
    expect(list.children).toHaveLength(1);
    const group = list.children[0];
    const [headRow, segments] = group.children;
    const head = headRow.children[0];
    expect(head.children[1].textContent).toContain("3 bölüt");
    expect(segments.children).toHaveLength(3);
    // Varsayılan KATLI: bölütler gizli, başlık "kapalı".
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(segments.hidden).toBe(true);

    // Başlık yalnız açar — kayıt AÇMAZ (açma zinciri boş kalır).
    head.click();
    await flush();
    expect(h.calls.load).toEqual([]);
    const [headRowAgain, segmentsAgain] = list.children[0].children;
    const headAgain = headRowAgain.children[0];
    expect(headAgain.getAttribute("aria-expanded")).toBe("true");
    expect(segmentsAgain.hidden).toBe(false);
    expect(segmentsAgain.children).toHaveLength(3);

    // Bölüt satırı seçicinin AYNI zincirini koşar.
    segmentsAgain.children[0].click();
    await flush();
    expect(h.calls.load).toEqual([session[0].path]);
    h.calls.load.length = 0;
  });

  it("kaynak kilidi: tek açma zinciri (`openDesktopRecording`), tek dosya okuma", () => {
    const src = readFileSync(new URL("./recordingPanel.js", import.meta.url), "utf8");
    // Dosya okuma TEK yerde: açma zincirinin içinde.
    expect(src.match(/loadSessionRecording\(/g)).toHaveLength(1);
    // Üç giriş de AYNI zincire bağlanır (seçici + son kayıtlar satırı +
    // oturumun tamamını oynat); ayrı bir açma yolu yok.
    expect(src.match(/await openDesktopRecording\(/g)).toHaveLength(3);
    expect(src).toContain("void openRecentRecording(row.path);");
    expect(src).toContain("await openDesktopRecording(target);");
    // Oturum zinciri TEK çağrıdan geçer ve yalnız `chain: true` ile açılır.
    expect(src.match(/loadSessionRecordingChain\(/g)).toHaveLength(1);
    expect(src).toContain("await openDesktopRecording(first.path, { chain: true });");
    expect(src).toContain("await openDesktopRecording(path);");
    // AD tek kaynaktan: notun `name`i (yeni depo yok).
    expect(src).toContain("applyRecordingName(note?.name);");
  });
});
