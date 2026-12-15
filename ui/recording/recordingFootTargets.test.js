import { beforeAll, describe, expect, it, vi } from "vitest";
import { els, flushDom, installRecordingDom } from "./helpers/recordingDom.js";
import { stageClockRecording } from "../ui/stageClock.js";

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
 *  · Oturum kapanışı HUD MODÜL DURUMUNU temizler: alt künye hücreleri ve 3B
 *    çekim saati (`stageClockRecording()`); sonuç durur, dönüşte yeniden basılır.
 *
 * Saat GERÇEK modülle koşar (taklit edilmez): `#stage-clock` her sekmede
 * görünür olduğu için modül durumunun temizlenmesi ölçülebilir bir iddiadır.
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


const flush = flushDom;

/**
 * Kaydı SON KAYITLAR listesinden aç — TEK giriş yolu (analiz oradan koşar).
 *
 * Her test kendi durumunu kurar: dosya sırası değişince (shuffle) bir testin
 * temizlediği hücreler sonrakine miras kalmaz (seed 2/3'te ölçüldü).
 */
async function openRecording() {
  els["recording-recent-rows"].children[0].click();
  await flush();
}

let panel = null;

// Kayıt paneli ön yüklemesi — gerekçe/ölçüm: helpers/recordingDom.js.
installRecordingDom();
const panelModule = await import("./recordingPanel.js");

beforeAll(async () => {
  panel = panelModule;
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
});

describe("alt künye beslemesi — kayıt analizi paneli", () => {
  it("Hedef hücresi dört kovayı sayar; bölge ve tanınmayan tür sayılmaz", async () => {
    const before = h.calls.analyze.length;
    await openRecording();
    // Açma zinciri TAM BİR analiz koşar (`render(result)` künyeyi burada besler).
    expect(h.calls.analyze.length).toBe(before + 1);
    // Sıra `TARGET_KIND_ORDER`: tünel · metal · oda · mezar (sıfırlar yazılır).
    expect(els["stage-foot-targets"].textContent).toBe("1 tünel · 1 metal · 1 oda · 1 mezar");
  });

  it("Değerli hücresi ÖLÇÜLEN en düşük yayılımdan okunur ve gerekçeyi taşır", async () => {
    await openRecording();
    // metalSpread 0,3 ≤ SPREAD_SHARP (0,6) → yüksek; eşik panelde yazılmaz.
    // HANGİ OBJE + ORAN: metal tabloda #2'dir (tespit sırası) ve hale/çekirdek %30 —
    // hücre numarayı ve ölçülen oranı birlikte yazar.
    expect(els["stage-foot-precious"].textContent).toBe("yüksek · #2 metal · hale/çekirdek %30");
    expect(els["stage-foot-precious"].title).toContain("en düşük hale/çekirdek oranı %30");
  });

  it("temizleme eski analizin sayılarını bırakmaz", async () => {
    await openRecording();
    panel.clearRecordingAnalysis();
    expect(els["stage-foot-targets"].textContent).toBe("—");
    expect(els["stage-foot-precious"].textContent).toBe("—");
  });

  // OTURUM KAPANIŞI: sekmeden çıkış analizi DÜŞÜRMEZ (dönüşte aynı sonuç
  // yeniden çizilir) ama HUD'un modül durumundaki alt künye metni oturumla
  // biter — `stopLivePanel` ile aynı sözleşme.
  // AYNI SÖZLEŞME, İKİNCİ YÜZEY: `#stage-clock` görünürlüğünü kimse yönetmez
  // (CSS'te sabit, her sekmede görünür) ve metni `stageClock`un modül
  // durumundan gelir. Oturum kapanışı onu "kayıt yok"a döndürmezse başka
  // sekmenin sahnesinde eski kaydın çekim saati/tarihi kalırdı.
  it("oturum kapanışı çekim saatini temizler, dönüşte sonuçtan yeniden basılır", async () => {
    await openRecording();
    const opened = stageClockRecording();
    expect(opened.fileName).toBe(FILE);
    // Damga dosya adından (UTC) okunur; saat dilimi bağımsız epoch ms.
    expect(opened.startMs).toBe(Date.UTC(2026, 10, 27, 9, 5, 22));
    expect(opened.progressSource).toBe("distance");
    expect(els["stage-clock-time"].textContent).not.toBe("--:--:--");
    expect(els["stage-clock-note"].textContent).toContain("çekim");

    panel.stopRecordingPanel();
    expect(stageClockRecording()).toEqual({
      fileName: "",
      startMs: null,
      stopMs: null,
      endSource: null,
      progressSource: null,
      progress: 0,
    });
    expect(els["stage-clock-time"].textContent).toBe("--:--:--");
    expect(els["stage-clock-note"].textContent).toBe("kayıt yok");

    // Sonuç silinmedi: sekmeye dönüş saati aynı analizden geri kurar.
    expect(panel.redrawRecordingScene()).toBe(true);
    expect(stageClockRecording().fileName).toBe(FILE);
    expect(stageClockRecording().startMs).toBe(Date.UTC(2026, 10, 27, 9, 5, 22));
    expect(els["stage-clock-time"].textContent).not.toBe("--:--:--");
  });

  it("oturum kapanışı alt künyeyi temizler, sonuç durur (dönüşte yeniden basılır)", async () => {
    await openRecording();
    expect(els["stage-foot-targets"].textContent).toBe("1 tünel · 1 metal · 1 oda · 1 mezar");

    panel.stopRecordingPanel();
    expect(els["stage-foot-targets"].textContent).toBe("—");
    expect(els["stage-foot-precious"].textContent).toBe("—");

    // Sonuç silinmedi: sekmeye dönüş aynı analizden künyeyi geri basar.
    expect(panel.redrawRecordingScene()).toBe(true);
    expect(els["stage-foot-targets"].textContent).toBe("1 tünel · 1 metal · 1 oda · 1 mezar");
    expect(els["stage-foot-precious"].textContent).toContain("yüksek");
  });
});
