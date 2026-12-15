import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { els, flushDom, installRecordingDom } from "./helpers/recordingDom.js";

/**
 * KAYIT ANALİZİ — KARE KARE İLERİ/GERİ (GERÇEK PANEL + GERÇEK TAŞIMA).
 *
 * Operatör isteği: "kare modeli olmayan sekmede 'kare —' bırakmak yetmiyor;
 * kayıt FPS'i üzerinden kare adımını zamana çevirip KAYIT ANALİZİ'nde de
 * ileri/geri kare sarmayı işler hale getir."
 *
 * Bu test panelin GERÇEK modülünü ve `recordingScene`in GERÇEK taşımasını
 * koşar: cihaz izi gerçek `drawRecordingDevice` ile kurulur, `#…-next-frame`
 * düğmesine basmak gerçek `stepRecordingDevice`ı çağırır ve probun ölçülen
 * konumu (`recordingDeviceState().travelledM`) değişir. Yalnız çizim/HUD
 * katmanı (sahne, kadraj, plan) taklit edilir — adım kuralı taklit EDİLMEZ.
 *
 * Ölçülen iddialar:
 *  · Kayıt künyesi (10 satır / 10 s → 1 kare/sn) varsa bir kare ileri adım
 *    konumu BİR kare ilerletir; bir kare geri adım aynı yere döner.
 *  · Künye yoksa (eski .bin) adım YOK: düğmeler kapalı, künye "kare —",
 *    uydurma sayı yazılmaz.
 *  · Hız değişimi oynatma FPS künyesine yansır; kayıt FPS'i (ölçülen) sabit.
 */

const h = vi.hoisted(() => ({ result: null, file: null }));

// Başsız testte tarayıcı kare döngüsü yok: kare isteğini taklit et (çizim
// kuralı değişmez; taşıma adımı RAF'a bağlı değildir).
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);
globalThis.cancelAnimationFrame = globalThis.cancelAnimationFrame || (() => {});

vi.mock("../app/state.js", async () => {
  const THREE = await import("three");
  return {
    $: (id) => globalThis.document.getElementById(id),
    state: { scene: new THREE.Scene(), camera: null },
  };
});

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
  invalidate: () => {},
}));

vi.mock("../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: () => null,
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

vi.mock("../ui/stageHud.js", async (importOriginal) => ({
  ...(await importOriginal()),
  setStageFootTargets: () => {},
  showStageDepthFocus: () => {},
  hideStageDepthFocus: () => {},
  clearStageDepthFocus: () => {},
}));

vi.mock("../ui/reportExport.js", () => ({
  captureSceneImage: () => null,
}));

vi.mock("./recordingFrame.js", () => ({
  composeFrameImage: async () => null,
  frameCaptionLines: () => [],
}));

// ÇİZİM/HUD taklit; TAŞIMA (draw/state/step/pause/speed) GERÇEK.
vi.mock("./recordingScene.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    clearRecordingHover: () => {},
    clearRecordingStructures: () => {},
    hoverRecordingStructure: () => {},
    recordingStructuresGroup: () => null,
    drawRecordingDepthScale: () => ({ drawn: false }),
    drawRecordingSurface: () => ({ drawn: false, cells: 0 }),
    drawRecordingStructures: () => ({ drawn: 0, reason: "" }),
    recordingDepthRangeText: () => "",
    recordingDrawText: () => "",
    paintRecordingPlan: () => {},
    revealSpec: () => [],
    setRecordingSurfaceVisible: () => {},
    clearRecordingHighlight: () => false,
    highlightRecordingStructure: () => ({ marked: false }),
  };
});

vi.mock("./recordingAnalysis.js", () => ({
  analyzeRecording: async () => h.result,
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
  recordingPassNote: () => "",
}));

vi.mock("../api/tauri.js", () => ({
  isTauriRuntime: () => true,
  pickSessionRecording: async () => "C:\\r\\kare.bin",
  loadSessionRecording: async (path) => h.file || {
    fileName: "kare.bin",
    base64: "",
    bytes: 4096,
    totalBytes: 4096,
    truncated: false,
    path,
    startedAt: "2026-11-30T10:00:00Z",
    stoppedAt: "2026-11-30T10:00:10Z",
    stopSource: "operator",
  },
  loadRecordingAnalysis: async () => null,
  saveRecordingAnalysis: async () => {},
  saveFileDialog: async () => "",
  sessionRecordingLibrary: async () => ({ exists: false, dir: "", count: 0, recent: [] }),
}));

/* ---------------------------------------------------------------- DOM ---- */


const flush = () => flushDom(10);

/* -------------------------------------------------------------- fixtures -- */

const ROWS = 10;

/** Kayıt sonucu: 10 satır, ölçülen çerçeve + origin → gerçek iz kurulur. */
function analysisResult() {
  const points = Array.from({ length: ROWS }, (_, i) => ({ x: i, y: i }));
  return {
    ok: true,
    points: ROWS,
    fileName: "kare.bin",
    positionKnown: true,
    recording: { points, plan: { frame: { widthM: 10, lengthM: 10 } } },
    built: {
      cells: [],
      gridRes: 10,
      frame: { widthM: 10, lengthM: 10 },
      stats: { origin: { x: 0, y: 0 }, points: ROWS, cellWidthM: 1, cellLengthM: 1 },
    },
    analysis: { detections: [], frame: { widthM: 10, lengthM: 10 }, depthUnit: "birim" },
    verdict: { rows: [], counts: { total: 0, draw: 0, candidate: 0, drop: 0 } },
    operatorFrame: null,
    rangeScale: null,
    rangeUnit: null,
  };
}

let panel = null;
let sceneModule = null;

// Kayıt paneli ön yüklemesi — gerekçe/ölçüm: helpers/recordingDom.js.
installRecordingDom({ bodyDataset: { module: "recording" } });
const sceneModulePreloaded = await import("./recordingScene.js");
const panelModule = await import("./recordingPanel.js");

beforeAll(async () => {
  sceneModule = sceneModulePreloaded;
  panel = panelModule;
  panel.bindRecordingPanel();
  await flush();
});

beforeEach(async () => {
  h.result = analysisResult();
  h.file = null;
  // Önceki testten kalan taşımayı temizle.
  sceneModule.stopRecordingDevice();
  sceneModule.setRecordingDeviceSpeed(1);
  els["recording-pick"].click();
  await flush();
});

describe("KAYIT ANALİZİ — kare kare ileri/geri (gerçek panel + gerçek taşıma)", () => {
  it("künye varsa kare ileri konumu bir kare yürütür, kare geri aynı yere döner", async () => {
    const state0 = sceneModule.recordingDeviceState();
    expect(state0.ready).toBe(true);
    expect(state0.travelledM).toBe(0);
    // 10 satır / 10 s = 1 kare/sn → bir kare 1 gösterim saniyesi.
    expect(els["recording-transport-info"].textContent).toContain("kare 1/10");
    expect(els["recording-transport-next-frame"].disabled).toBe(false);

    els["recording-transport-next-frame"].click();
    await flush();
    const afterNext = sceneModule.recordingDeviceState();
    const oneFrameM = afterNext.travelledM - state0.travelledM;
    expect(oneFrameM).toBeGreaterThan(0);
    // Konum GERÇEKTEN değişti ve künye kare indeksi ilerledi.
    expect(els["recording-transport-info"].textContent).toContain("kare 2/10");

    els["recording-transport-prev-frame"].click();
    await flush();
    const afterBack = sceneModule.recordingDeviceState();
    // Bir kare ileri + bir kare geri = başlangıç (aynı adım büyüklüğü).
    expect(afterBack.travelledM).toBeCloseTo(state0.travelledM, 6);
    expect(els["recording-transport-info"].textContent).toContain("kare 1/10");
    expect(oneFrameM).toBeGreaterThan(0);
  });

  it("hız değişimi oynatma FPS künyesine yansır; kayıt FPS'i sabit kalır", async () => {
    const before = els["recording-transport-info"].textContent;
    expect(before).toContain("kayıt 1 kare/sn (ölçülen)");
    expect(before).toContain("8,3 kare/sn (gösterim)");

    els["recording-transport-speed"].value = "2";
    els["recording-transport-speed"].dispatch("change", { target: { value: "2" } });
    await flush();
    const after = els["recording-transport-info"].textContent;
    expect(after).toContain("16,7 kare/sn (gösterim)");
    // Ölçülen kayıt FPS'i hızdan ETKİLENMEZ.
    expect(after).toContain("kayıt 1 kare/sn (ölçülen)");
    // Kare adımı hıza göre kısalır ama konum adımı bir kare kalır.
    const state0 = sceneModule.recordingDeviceState();
    els["recording-transport-next-frame"].click();
    await flush();
    const moved = sceneModule.recordingDeviceState().travelledM - state0.travelledM;
    expect(moved).toBeGreaterThan(0);
    expect(els["recording-transport-info"].textContent).toContain("kare 2/10");
  });

  it("son karede ileri basmak konumu taşırmaz — son noktada kalır", async () => {
    const last = els["recording-transport-next-frame"];
    // 10 nokta → 9 adım son kare. Fazladan basışlar taşırmamalı.
    for (let i = 0; i < 9; i += 1) {
      last.click();
      await flush();
    }
    const atEnd = sceneModule.recordingDeviceState();
    expect(atEnd.frameIndex).toBe(9);
    expect(atEnd.travelledM).toBeCloseTo(atEnd.totalM, 6);
    expect(els["recording-transport-info"].textContent).toContain("kare 10/10");

    last.click();
    await flush();
    const afterExtra = sceneModule.recordingDeviceState();
    expect(afterExtra.frameIndex).toBe(9);
    expect(afterExtra.travelledM).toBeCloseTo(atEnd.totalM, 6);
    expect(els["recording-transport-info"].textContent).toContain("kare 10/10");
  });

  it("oynatma sürerken kare düğmesi duraklatır ve TEK kare ilerler", async () => {
    expect(sceneModule.playRecordingDevice()).toBe(true);
    expect(sceneModule.recordingDeviceState().playing).toBe(true);
    const before = sceneModule.recordingDeviceState();

    els["recording-transport-next-frame"].click();
    await flush();
    const after = sceneModule.recordingDeviceState();
    // Duraklatıldı ve tam BİR kare ilerlendi (oynatma sürerken sıçrama yok).
    expect(after.playing).toBe(false);
    expect(after.frameIndex).toBe(before.frameIndex + 1);
    expect(els["recording-transport-info"].textContent).toContain("kare 2/10");
    expect(after.travelledM).toBeGreaterThan(before.travelledM);
  });

  it("tek satırlı kayıtta iz kurulmaz: kare adımı kapalı, sayı uydurulmaz", async () => {
    h.result = {
      ...analysisResult(),
      points: 1,
      recording: { points: [{ x: 0, y: 0 }], plan: { frame: { widthM: 10, lengthM: 10 } } },
    };
    els["recording-pick"].click();
    await flush();

    const state = sceneModule.recordingDeviceState();
    expect(state.ready).toBe(false);
    expect(els["recording-transport-info"].textContent).toContain("kayıt 1 kare/sn (ölçülen)");
    expect(els["recording-transport-info"].textContent).toContain("kare —");
    expect(els["recording-transport-prev-frame"].disabled).toBe(true);
    expect(els["recording-transport-next-frame"].disabled).toBe(true);
    els["recording-transport-next-frame"].click();
    await flush();
    expect(sceneModule.recordingDeviceState().travelledM).toBe(0);
  });

  it("künye yoksa (eski .bin) kare adımı devre dışı — sayı uydurulmaz", async () => {
    h.file = {
      fileName: "eski.bin",
      base64: "",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      path: "C:\\r\\eski.bin",
      startedAt: null,
      stoppedAt: null,
      stopSource: null,
    };
    els["recording-pick"].click();
    await flush();

    expect(els["recording-transport-info"].textContent).toContain("kayıt —");
    expect(els["recording-transport-info"].textContent).toContain("kare —");
    expect(els["recording-transport-prev-frame"].disabled).toBe(true);
    expect(els["recording-transport-next-frame"].disabled).toBe(true);
    const before = sceneModule.recordingDeviceState().travelledM;
    els["recording-transport-next-frame"].click();
    await flush();
    expect(sceneModule.recordingDeviceState().travelledM).toBe(before);
  });
});
