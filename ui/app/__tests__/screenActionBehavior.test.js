/**
 * ORTAK EYLEM ÇUBUĞU — GERÇEK TIKLAMA DAVRANIŞI (RADAR · KAYIT).
 *
 * `screenActionWiring.test.js` düğme → işlev eşlemesini KAYNAK METNİNDEN
 * kilitler. Bu dosya aynı çubukları SAHTE DOM'la GERÇEKTEN tıklar ve yan
 * etkiyi ölçer — çünkü "işleyici doğru işlevi çağırıyor" ile "düğme basınca
 * durum satırı/analiz gerçekten koşuyor" aynı iddia değildir:
 *
 *   3D RADAR : Temizle → `clearLiveScreenFromRadar()` + "Sahne temizlendi"
 *              Analiz et → `analyzeLiveScreenFromRadar()` + "Analiz koştu"
 *              CSV → `exportLiveCapturedCsv()`
 *   KAYIT    : Temizle → `clearRecordingAnalysis()` (sonuç/tablo temizlenir,
 *              durum satırı "Kayıt seçilmedi…" olur)
 *              Analiz et → `rerunRecordingAnalysis()` → `analyzeRecording`
 *              AYNI dosyayla yeniden koşar (yeni dosya seçmez)
 *
 * KAPALI DÜĞME: tarayıcı `disabled` düğmede tıklama olayı YAYMAZ. Sahte DOM
 * bunu birebir uygular (`press` → `false`), ve düğmenin kapalı olması üretim
 * kodunun KENDİ ölçütünden gelir (radar: CANLI 3D düğmesinin aynası; kayıt:
 * `syncCameraControls`). Böylece "kapalı düğme hiçbir şey yapmaz" iddiası
 * gerçek bir durumla sınanır, boş bir düğmeyle değil.
 *
 * SINIR: sahte DOM çizim/yerleşim yapmaz; burada ölçülen şey işleyicinin yan
 * etkisi ve kapalı düğmenin olay yaymamasıdır — piksel/yerleşim değil.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { els, flushDom, installRecordingDom, makeEl } from "../../recording/helpers/recordingDom.js";

vi.stubGlobal("requestAnimationFrame", () => 0);

const h = vi.hoisted(() => ({
  live: { clear: null, analyze: null, csv: null },
  rec: { calls: [], result: null },
}));

/* KADRAJ köprüleri: "Sığdır" gerçekten kamera çağırıyor mu? */
const frame = vi.hoisted(() => ({ plan: vi.fn(), pose: vi.fn(), toPose: vi.fn() }));

/* RADAR köprüleri: gerçek CANLI 3D paneli yerine sayılan köprüler. */
vi.mock("../../live/livePanel.js", () => ({
  clearLiveScreenFromRadar: (...args) => h.live.clear(...args),
  analyzeLiveScreenFromRadar: (...args) => h.live.analyze(...args),
  exportLiveCapturedCsv: (...args) => h.live.csv(...args),
}));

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
  invalidate: () => {},
}));

vi.mock("../../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: (...args) => frame.pose(...args),
  flyCameraTo: () => {},
  flyCameraToPose: (...args) => frame.toPose(...args),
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

vi.mock("../../recording/recordingFrame.js", () => ({
  composeFrameImage: async () => null,
  frameCaptionLines: () => [],
}));

/* Sahne çizimi taklit: KAYIT Temizle'nin gerçek yan etkisi SAYILIR. */
const scene = vi.hoisted(() => ({ cleared: 0 }));
vi.mock("../../recording/recordingScene.js", () => ({
  clearRecordingStructures: () => { scene.cleared += 1; },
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
  recordingFramePlan: (...args) => frame.plan(...args),
  planPointAt: () => null,
  playRecordingDevice: () => {},
  recordingDeviceState: () => ({ ready: false }),
  recordingDrawText: () => "",
  resetRecordingDevice: () => {},
  seekRecordingDevice: () => {},
  setRecordingDeviceSpeed: () => {},
  stepRecordingDevice: () => {},
}));

/* Tarayıcı yolu: dosya girişi seçilir (masaüstü seçicisi devre dışı). */
vi.mock("../../api/tauri.js", () => ({
  isTauriRuntime: () => false,
  pickSessionRecording: async () => "",
  loadSessionRecording: async () => null,
  loadRecordingAnalysis: async () => null,
  saveRecordingAnalysis: async () => {},
  saveFileDialog: async () => "",
  sessionRecordingLibrary: async () => ({ exists: false, count: 0, recent: [] }),
}));

vi.mock("../../recording/recordingAnalysis.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeRecording: async (options) => {
    h.rec.calls.push(options);
    return { ...h.rec.result };
  },
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
}));

/* ------------------------------------------------------------ fixture ---- */

const FILE = "cihaz-ble-20261208-101500-001.bin";

const DETECTIONS = [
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
  strongest: index === 0,
  band: { longM: 12.5, shortM: 8.25 },
});

h.rec.result = {
  ok: true,
  fileName: FILE,
  points: 2,
  analysis: { detections: DETECTIONS, frame: { widthM: 20, lengthM: 20 }, depthUnit: "m", passes: 4 },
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
};

/* ---------------------------------------------------------------- DOM ---- */

installRecordingDom();

/** Tarayıcı semantiği: `disabled` düğme tıklama olayı YAYMAZ. */
function press(el) {
  expect(el, "düğme DOM'da olmalı").toBeTruthy();
  if (el.disabled) return false;
  el.click();
  return true;
}

const radarModule = await import("../../ui/voxelRadarController.js");
const recordingModule = await import("../../recording/recordingPanel.js");

beforeAll(async () => {
  await flushDom();
  recordingModule.bindRecordingPanel();
  await flushDom();
});

beforeEach(() => {
  // Varsayılan: kadraj planı yok (kadraj çağrılmaz); test plan verince kurulur.
  frame.plan.mockReset().mockReturnValue(null);
  frame.pose.mockReset().mockReturnValue({
    position: { x: 1, y: 6, z: 2 },
    target: { x: 0, y: 0, z: 0 },
  });
  frame.toPose.mockReset();
});

/* -------------------------------------------------------------- RADAR ---- */

/** Radar çubuğunun sahte DOM'u: her test taze düğüm kümesi kurar. */
function radarDom() {
  const elements = new Map();
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  return { get, elements };
}

describe("3D RADAR çubuğu — gerçek tıklama yan etkisi", () => {
  /** Her test: taze DOM + taze köprü sayaçları + bağlanmış çubuk. */
  function setup() {
    h.live.clear = vi.fn();
    h.live.analyze = vi.fn(() => true);
    h.live.csv = vi.fn();
    const { get, elements } = radarDom();
    const status = [];
    radarModule.bindVoxelRadarControls({
      get,
      setStatus: (text) => status.push(text),
    });
    return { get, elements, status };
  }

  it("Temizle → CANLI 3D köprüsü koşar ve durum satırına yazar", async () => {
    const { elements, status } = setup();
    expect(press(elements.get("radar-action-clear"))).toBe(true);
    await flushDom();
    expect(h.live.clear).toHaveBeenCalledTimes(1);
    expect(status).toEqual(["Sahne temizlendi"]);
  });

  it("Analiz et → köprü koşar; ölçüm yoksa durum satırı bunu söyler", async () => {
    const { elements, status } = setup();

    h.live.analyze.mockReturnValueOnce(true);
    expect(press(elements.get("radar-action-analyze"))).toBe(true);
    await flushDom();
    expect(h.live.analyze).toHaveBeenCalledTimes(1);
    expect(status.at(-1)).toBe("Analiz koştu");

    // Ölçüm yok: aynı düğme aynı köprüyü çağırır, durum satırı ayırır.
    h.live.analyze.mockReturnValueOnce(null);
    expect(press(elements.get("radar-action-analyze"))).toBe(true);
    await flushDom();
    expect(h.live.analyze).toHaveBeenCalledTimes(2);
    expect(status.at(-1)).toBe("Analiz için ölçüm yok");
  });

  it("köprü hata verirse sessiz kalmaz — sebep çubuğun durum satırına yazılır", async () => {
    const { elements, status } = setup();

    // Köprü içinde atılan hata da reddedilen söz de aynı yoldan geçer.
    h.live.clear.mockImplementationOnce(() => { throw new Error("köprü koptu"); });
    press(elements.get("radar-action-clear"));
    await flushDom();
    expect(status.at(-1)).toBe("Temizle başarısız: köprü koptu");

    h.live.analyze.mockImplementationOnce(() => { throw new Error("modül yok"); });
    press(elements.get("radar-action-analyze"));
    await flushDom();
    expect(status.at(-1)).toBe("Analiz başarısız: modül yok");

    h.live.csv.mockImplementationOnce(() => Promise.reject(new Error("yazılamadı")));
    press(elements.get("radar-action-csv"));
    await flushDom();
    expect(status.at(-1)).toBe("CSV başarısız: yazılamadı");

    // Hata sonrası başarı yolu DEĞİŞMEDİ: aynı düğme yine normal metni yazar.
    h.live.clear.mockImplementationOnce(() => {});
    press(elements.get("radar-action-clear"));
    await flushDom();
    expect(status.at(-1)).toBe("Sahne temizlendi");
  });

  it("CSV → köprü koşar ve DÖNEN metni radar satırına yazar (ikinci biçim yok)", async () => {
    const { elements, status } = setup();
    // Radar kendi cümlesini kurmaz: CANLI'nın dışa aktarma metni aynen basılır.
    h.live.csv.mockResolvedValueOnce({ ok: true, text: "7 yakalanan obje yazıldı (CSV) — test/x.csv" });
    expect(press(elements.get("radar-action-csv"))).toBe(true);
    await flushDom();
    expect(h.live.csv).toHaveBeenCalledTimes(1);
    expect(status.at(-1)).toBe("7 yakalanan obje yazıldı (CSV) — test/x.csv");
  });

  it("kapalı düğme hiçbir şey yapmaz — durumu CANLI 3D düğmesinden okur", async () => {
    const { get, elements, status } = setup();
    // KANONİK KAYNAK: CANLI 3D'nin düğmeleri kapalı → radar aynası da kapalı.
    get("btn-live-analyze").disabled = true;
    get("btn-live-capture-csv").disabled = true;
    radarModule.syncVoxelRadarUi(get);

    expect(elements.get("radar-action-analyze").disabled).toBe(true);
    expect(elements.get("radar-action-csv").disabled).toBe(true);

    // Tarayıcı kapalı düğmede olay yaymaz: köprü de durum satırı da DEĞİŞMEZ.
    expect(press(elements.get("radar-action-analyze"))).toBe(false);
    expect(press(elements.get("radar-action-csv"))).toBe(false);
    await flushDom();
    expect(h.live.analyze).not.toHaveBeenCalled();
    expect(h.live.csv).not.toHaveBeenCalled();
    expect(status).toEqual([]);

    // Açılınca aynı düğmeler yeniden çalışır (durum yazımı tek yerden).
    get("btn-live-analyze").disabled = false;
    get("btn-live-capture-csv").disabled = false;
    radarModule.syncVoxelRadarUi(get);
    expect(elements.get("radar-action-analyze").disabled).toBe(false);
    expect(press(elements.get("radar-action-analyze"))).toBe(true);
    await flushDom();
    expect(h.live.analyze).toHaveBeenCalledTimes(1);
    expect(status.at(-1)).toBe("Analiz koştu");
  });
});

/* -------------------------------------------------------------- KAYIT ---- */

describe("KAYIT çubuğu — gerçek tıklama yan etkisi", () => {
  /** Tek giriş yolu: dosya girişi → analiz (masaüstü seçicisi değil). */
  async function loadRecording() {
    h.rec.calls.length = 0;
    els["recording-file-input"].files = [
      { name: FILE, arrayBuffer: async () => new ArrayBuffer(16) },
    ];
    els["recording-file-input"].dispatch("change");
    await flushDom();
  }

  it("Analiz et → ELDEKİ kaydı aynı hattan yeniden analiz eder", async () => {
    await loadRecording();
    expect(h.rec.calls).toHaveLength(1);
    expect(h.rec.calls[0].path).toBe(FILE);
    expect(els["recording-action-analyze"].disabled).toBe(false);

    expect(press(els["recording-action-analyze"])).toBe(true);
    await flushDom();

    // İKİNCİ KOŞUM: yeni dosya seçilmedi, aynı kayıt analiz edildi.
    expect(h.rec.calls).toHaveLength(2);
    expect(h.rec.calls[1].path).toBe(FILE);
    expect(h.rec.calls[1].file?.fileName).toBe(FILE);
  });

  it("Temizle → analiz sonucunu kaldırır, durum satırını yazar", async () => {
    await loadRecording();
    expect(els["recording-action-clear"].disabled).toBe(false);
    const before = scene.cleared;

    expect(press(els["recording-action-clear"])).toBe(true);
    await flushDom();

    expect(scene.cleared).toBe(before + 1);
    expect(els["recording-rows"].innerHTML).toBe("");
    expect(els["recording-status"].textContent).toContain("Kayıt seçilmedi");
  });

  it("kapalı düğme hiçbir şey yapmaz — kapalılık panelin kendi ölçütünden", async () => {
    await loadRecording();
    press(els["recording-action-clear"]);
    await flushDom();

    // Sonuç kalmadı → Temizle kapandı (ölçüt `syncCameraControls`: !_lastResult).
    expect(els["recording-action-clear"].disabled).toBe(true);
    const cleared = scene.cleared;
    const status = els["recording-status"].textContent;

    expect(press(els["recording-action-clear"])).toBe(false);
    await flushDom();
    expect(scene.cleared).toBe(cleared);
    expect(els["recording-status"].textContent).toBe(status);
  });

  it("Sığdır → eldeki tespitlerden kadraj kurar (kamera çağrısı)", async () => {
    await loadRecording();
    expect(els["recording-fit-view"].disabled).toBe(false);
    frame.plan.mockReturnValue({ cx: 1, cy: 2, cz: 3, radiusM: 5 });

    expect(press(els["recording-fit-view"])).toBe(true);

    // Kullanıcının gördüğü sonuç: kadraj KAMERA çağrısıyla kurulur ve plan
    // eldeki ÇİZİLMİŞ tespitlerden gelir (yeniden analiz yok).
    expect(frame.plan).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ type: "metal" })]),
      expect.objectContaining({ autoFrame: true }),
    );
    expect(frame.pose).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 }, 5, expect.any(Object));
    expect(frame.toPose).toHaveBeenCalledWith(
      { x: 1, y: 6, z: 2 },
      { x: 0, y: 0, z: 0 },
      "kayıt analizi",
    );
    expect(h.rec.calls).toHaveLength(1); // analiz TEKRAR koşmadı
    // GÖRÜNÜR ONAY: durum satırı kadrajın kurulduğunu söyler (tek dil).
    expect(els["recording-status"].textContent).toMatch(/^Kadraj kuruldu · .*tespit$/);
  });

  it("Sığdır: kadraj kurulamazsa SEBEBİ yazar — düğme sessiz kalmaz", async () => {
    await loadRecording();

    // 1) Kadraj kutusu kurulamadı (tespit var, kutu yok): plan null döner.
    frame.plan.mockReturnValueOnce(null);
    expect(press(els["recording-fit-view"])).toBe(true);
    expect(els["recording-status"].textContent).toBe("Kadraj kurulmadı: kadraj kutusu kurulamadı");

    // 2) Kutu var ama kamera pozu kurulamadı (gerçek dal: `flyCameraPose` null).
    frame.plan.mockReturnValueOnce({ cx: 1, cy: 2, cz: 3, radiusM: 5 });
    frame.pose.mockReturnValueOnce(null);
    expect(press(els["recording-fit-view"])).toBe(true);
    expect(els["recording-status"].textContent).toBe("Kadraj kurulmadı: kamera pozu kurulamadı");
  });

  it("Sığdır: sonuç yokken kapalıdır, kadraj kurmaz", async () => {
    await loadRecording();
    press(els["recording-action-clear"]);
    await flushDom();

    expect(els["recording-fit-view"].disabled).toBe(true);
    // Analiz sırasında kadraj bir kez sorulmuş olabilir; TIKLAMA yenisini eklemez.
    const planned = frame.plan.mock.calls.length;
    expect(press(els["recording-fit-view"])).toBe(false);
    expect(frame.plan.mock.calls.length).toBe(planned);
  });

  it("CSV → görünen satırları adıyla dosyaya yazar", async () => {
    await loadRecording();
    expect(els["recording-export-csv"].disabled).toBe(false);

    // Dosya yazımı: blob + indirme bağlantısı (tarayıcı yolu).
    const blobs = [];
    const anchors = [];
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    const createElement = globalThis.document.createElement;
    URL.createObjectURL = (blob) => { blobs.push(blob); return "blob:kayit"; };
    URL.revokeObjectURL = () => {};
    globalThis.document.createElement = (tag) => {
      const node = createElement(tag);
      if (tag === "a") anchors.push(node);
      return node;
    };
    try {
      expect(press(els["recording-export-csv"])).toBe(true);
      const text = await blobs[0].text();

      expect(anchors[0].href).toBe("blob:kayit");
      expect(anchors[0].download).toMatch(/-analiz\.csv$/);
      expect(text).toContain("hüküm");
      expect(text).toContain("metal");
      // GÖRÜNÜR ONAY: durum satırı kaç satırın hangi ADLA yazıldığını söyler.
      const dataRows = text.trim().split(/\r?\n/).length - 1;
      expect(dataRows).toBeGreaterThan(0);
      expect(els["recording-status"].textContent).toContain(
        `CSV: ${dataRows} satır → ${anchors[0].download}`,
      );
    } finally {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
      globalThis.document.createElement = createElement;
    }
  });
});
