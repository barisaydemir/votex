import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { state } from "../../app/state.js";
import { setStructureLabel, structureLabelRecord } from "../../viewer/structureLabels.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  preloadUnifiedPanel,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * hybridVerdicts.test.js — HİBRİT sekmesinde saha doğrulaması (✓ / ✗ + tur).
 *
 * Neden: 0.4.382 turu YALNIZ GÖRÜNTÜ sekmesinde çalışıyordu; operatörün
 * işaretlediği 328 yapının çoğu HİBRİT listesinde de duruyor ve orada karar
 * vermenin yolu yoktu. Sözleşme:
 *
 *   1. İŞARETLENEBİLİR satır = ÖLÇÜLÜ tespit satırı (ELIC · CSV dilim · füzyon).
 *      ELIC odak kimliği GÖRÜNTÜ listesiyle AYNI kuraldan (`focusIdForStructure`)
 *      gelir; CSV/füzyon kimliği `detectionIdentity`nden (kaynak · girdi parmak
 *      izi · tür · ölçülen merkez + çerçeve) — sıraya/index'e yazılmaz.
 *   2. Karar verilemeyen satır (boşluk · arşiv kaydı yok) kimliksiz basılır ve
 *      kart SEBEBİ açıkça yazar (sessiz kimliksizlik yok).
 *   3. Kararın YAZIMI tek yoldan gider (`main.js` → `applyStructureVerdict`):
 *      panel yalnız bağlı yazıcıyı çağırır; ELIC'te ölçülen çapa, tespitte
 *      tam kimlik (kaynak/parmak izi/merkez/çerçeve) verilir.
 *   4. Mevcut karar satırda görünür (`data-label-status` + ✓/✗ işareti) ve
 *      GÖRÜNTÜ'de verilen karar olayla HİBRİT'e yayılır (ikinci depo yok).
 *   5. Tur EKRANDAKİ işaretlenebilir satırları gezer: işaretli sorulmaz, Boşluk
 *      karar değildir, diğer yüzeyin turu başlayınca kapanır, yeni analiz kapatır.
 *   6. Yeniden analizde index kaysa da karar AYNI tespitte kalır (ölçülen kimlik).
 *
 * Sınır (dürüstçe): kameranın gerçekten uçtuğu `depthLayerFocus.test.js`te
 * ölçülür; burada kararın kime/nereye yazıldığı ve turun hangi satırları
 * gezdiği ölçülür.
 */

// ── Sahte DOM ────────────────────────────────────────────────

/** Tuval bağlamı: çizim çağrıları sayılmaz, sahne/piksel kodunu düşürmez. */
function noopContext() {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "getImageData" || prop === "createImageData") {
          return (w = 0, h = 0) => ({ data: new Uint8ClampedArray(Math.max(0, Number(w) * Number(h) * 4)) });
        }
        if (prop === "measureText") return () => ({ width: 0 });
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
}

function makeSink(id) {
  return {
    id,
    width: 0,
    height: 0,
    getContext: () => noopContext(),
    innerHTML: "",
    textContent: "",
    value: "",
    hidden: false,
    style: {},
    dataset: {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {},
    setAttribute() {},
    remove() {},
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
    scrollIntoView() {},
  };
}

/** Satır kayıtları — panel `innerHTML` yazar, biz yazılanı ayrıştırırız. */
function parseRows(html) {
  const out = [];
  const re = /<button type="button" class="([^"]*)" data-obj-idx="([^"]*)"(?: data-focus-id="([^"]*)" data-label-status="([^"]*)")?/g;
  for (const m of String(html).matchAll(re)) {
    out.push({
      cls: m[1],
      idx: Number(m[2]),
      focusId: m[3] || "",
      status: m[4] || "",
      labelable: !!m[3],
    });
  }
  return out;
}

/** Obje listesi kabı: `innerHTML`i satır düğümlerine çevirir (tur gerçek DOM arar). */
function makeObjectsHost() {
  const cards = [];
  const classes = new Set();
  const host = {
    id: "unified-objects",
    style: {},
    dataset: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle(c, on) {
        if (on === undefined ? classes.has(c) : !on) classes.delete(c);
        else classes.add(c);
      },
    },
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll(sel) {
      if (String(sel).includes("[data-focus-id]")) return cards;
      return [];
    },
  };
  Object.defineProperty(host, "innerHTML", {
    configurable: true,
    get: () => host.__html || "",
    set(value) {
      host.__html = String(value);
      cards.length = 0;
      for (const row of parseRows(host.__html)) {
        if (!row.labelable) continue;
        cards.push({
          dataset: { focusId: row.focusId, labelStatus: row.status },
          classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
          scrollIntoView() {},
        });
      }
    },
  });
  return host;
}

/** Obje kartı: içindeki ✓/✗ düğmelerini tıklanabilir düğümlere çevirir. */
function makeCardHost() {
  const buttons = [];
  const node = {
    id: "unified-object-card",
    style: {},
    dataset: {},
    querySelector: () => null,
    querySelectorAll(sel) {
      if (String(sel).includes("data-verdict")) return buttons;
      return [];
    },
    addEventListener() {},
  };
  Object.defineProperty(node, "innerHTML", {
    configurable: true,
    get: () => node.__html || "",
    set(value) {
      node.__html = String(value);
      buttons.length = 0;
      for (const block of node.__html.match(/<button[\s\S]*?<\/button>/g) || []) {
        const verdict = /data-verdict="([^"]*)"/.exec(block)?.[1];
        if (!verdict) continue;
        const focusId = /data-focus-id="([^"]*)"/.exec(block)?.[1] || "";
        const handlers = {};
        buttons.push({
          dataset: { verdict, focusId },
          addEventListener: (type, fn) => {
            (handlers[type] = handlers[type] || []).push(fn);
          },
          fire: (type, ev = {}) => (handlers[type] || []).forEach((fn) => fn(ev)),
        });
      }
    },
  });
  return node;
}

// ── Ölçüm verisi ─────────────────────────────────────────────

const FUSION = Object.freeze({
  type: "metal",
  x: 1,
  y: -2,
  z: 1,
  depth: 2,
  depthKnown: true,
  confidence: 0.95,
  zScore: 1.1,
  tier: "noise",
  widthM: 1.5,
  lengthM: 1.5,
});

/** CSV dilim yapısı — kimlik ÖLÇÜLEN merkez + veri parmak izinden kurulur. */
const CSV_DATA = Object.freeze({
  xMin: 0,
  xMax: 30,
  yMin: -10,
  yMax: 10,
  zMin: -10,
  zMax: 10,
  pointCount: 2,
  points: [
    { x: 1, y: 0, z: 1, magnetic: 4 },
    { x: 2, y: 0, z: 1, magnetic: 5 },
  ],
});

const CSV_CHAMBER = Object.freeze({
  cx: 7.5,
  cy: 0,
  topFromSurfaceM: 3,
  widthM: 4,
  lengthM: 3,
  strength: 0.8,
});

function makeSurface() {
  return {
    structures: {
      chambers: [
        {
          kind: "room",
          cx: 0.3,
          cy: 0.4,
          widthM: 4,
          lengthM: 3,
          heightM: 2,
          topFromSurfaceM: 1,
          bottomFromSurfaceM: 3,
          confidence: 0.8,
        },
        {
          kind: "room",
          cx: 0.6,
          cy: 0.5,
          widthM: 3,
          lengthM: 3,
          heightM: 2,
          topFromSurfaceM: 1.2,
          bottomFromSurfaceM: 3,
          confidence: 0.7,
        },
      ],
      tunnels: [],
      metals: [],
      waters: [],
      labels: [],
    },
    metricScaleCalibrated: true,
    mapWidthM: 30,
    mapDepthM: 20,
  };
}

const RESULT = Object.freeze({
  imageGrid: [],
  fusionGrid: [],
  gridRes: 32,
  displayRange: 500,
  imageStats: { filledCells: 12, matchRate: 0.5, gridRes: 32 },
  edgeAnalysis: null,
  depthResult: { stats: { depthMin: 1, depthMax: 5, avgDepth: 3 } },
  structures: [],
  tieredStructures: [],
  tierCounts: {},
  frameWidthM: 30,
  frameLengthM: 20,
  frameDepthM: 10,
  hints: [],
  surfaceLabel: null,
  elapsed: 12,
  sensitivityPercent: 50,
});

let panel = null;
let surface = null;
let objectsHost = null;
let cardHost = null;
let tourBtn = null;
let tourStatus = null;
let listeners = null;
let previousState = null;

function resetSurface() {
  surface = makeSurface();
  state.surfaceState = surface;
}

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
const panelModule = await preloadUnifiedPanel();

async function setupTest() {
  installDomStubs();
  resetSurface();
  previousState = {
    surfaceState: state.surfaceState,
    csvData: state.csvData,
    csvStructures: state.csvStructures,
    currentArchiveId: state.currentArchiveId,
    displayConfidencePercent: state.displayConfidencePercent,
    symmetryPercent: state.symmetryPercent,
  };
  state.csvStructures = null;
  state.csvData = null;
  state.currentArchiveId = "test-arch-1";
  state.displayConfidencePercent = 50;
  state.symmetryPercent = 0;

  listeners = new Map();
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener: (type, fn) => {
      listeners.set(type, [...(listeners.get(type) || []), fn]);
    },
    removeEventListener() {},
    dispatchEvent: (ev) => {
      for (const fn of listeners.get(ev?.type) || []) fn(ev);
      return true;
    },
  };
  globalThis.CustomEvent = class {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };

  objectsHost = makeObjectsHost();
  cardHost = makeCardHost();
  tourBtn = {
    textContent: "",
    title: "",
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    setAttribute() {},
  };
  tourStatus = { textContent: "" };
  const sinks = new Map();
  const sink = (id) => {
    if (!sinks.has(id)) sinks.set(id, makeSink(id));
    return sinks.get(id);
  };

  globalThis.document = {
    getElementById: (id) => {
      if (id === "unified-objects") return objectsHost;
      if (id === "unified-object-card") return cardHost;
      // Harita tuvali: bu yol kendini kapatır (ölçüm konusu obje listesi —
      // `objectListScope` da tuvali bilinçli olarak dışarıda tutar).
      if (id === "unified-map-canvas") return null;
      return sink(id);
    },
    querySelector: (sel) => {
      const text = String(sel);
      if (text.includes("[data-hybrid-tour-status]")) return tourStatus;
      if (text.includes("[data-hybrid-tour]")) return tourBtn;
      return null;
    },
    querySelectorAll: () => [],
    // Sahne künyeleri `canvas.measureText` ile ölçü alır: tuval bağlamı stub'lanır.
    createElement: (tag) => (String(tag).toLowerCase() === "canvas"
      ? { width: 0, height: 0, getContext: () => noopContext(), style: {}, setAttribute() {}, appendChild() {} }
      : { style: {}, setAttribute() {}, appendChild() {} }),
    body: { dataset: {} },
    documentElement: { dataset: {} },
    addEventListener() {},
    removeEventListener() {},
  };

  makeHybridStage({ width: 960, height: 540 });
  // Panel ön yüklemesi bittiyse bu await anında döner (bkz. dosya başı).
  panel = panel || (await panelModule);
  panel.bindHybridStructureReview();
}

function cleanupTest() {
  panel?.stopHybridTour?.("afterEach");
  panel?.setStructureVerdictWriter?.(null);
  flushFrames(4, performance.now() + 5000);
  clearHybridStage();
  restoreDomStubs();
  if (previousState) {
    state.surfaceState = previousState.surfaceState;
    state.csvData = previousState.csvData;
    state.csvStructures = previousState.csvStructures;
    state.currentArchiveId = previousState.currentArchiveId;
    state.displayConfidencePercent = previousState.displayConfidencePercent;
    state.symmetryPercent = previousState.symmetryPercent;
  }
}

/**
 * Test yaşam döngüsü HOOK DIŞINDA (2026-12-07).
 *
 * Neden: `afterEach` temizliği 1–21 ms sürüyordu ve `--hookTimeout=50` altında
 * toplam paket yarışında duvar saati 50 ms'yi aşabiliyordu. Vitest senkron
 * hook'ta bile `now() - startTime >= timeout` kontrolü yapar (süreç askıya
 * alınınca fark şişer) ve `onTestFinished`i de AYNI `hookTimeout` ile sarar
 * (ölçüldü: runner `withTimeout(handler, timeout ?? hookTimeout, true)`).
 * Çözüm hook'u tamamen kaldırmak: temizlik + kurulum test gövdesinde,
 * `testTimeout` bütçesinde koşar. İddialar DEĞİŞMEDİ (13 test, aynı `expect`ler).
 */
let lifecycleArmed = false;
function perTest(name, fn) {
  it(name, async (context) => {
    if (lifecycleArmed) cleanupTest();
    await setupTest();
    lifecycleArmed = true;
    return fn(context);
  });
}

/** Panelin bastığı satırlar (görünen sıra). */
function rows() {
  return parseRows(objectsHost.innerHTML);
}

function rowOf(focusId) {
  return rows().find((r) => r.focusId === focusId) || null;
}

function runAnalysis(extra = {}) {
  panel.showResults({
    ...RESULT,
    allStructures: [FUSION],
    tieredStructures: [FUSION],
    ...extra,
  });
}

/** `main.js`in yerine geçen yazıcı: kaydı mutasyona uğratır + olayı yayar. */
function installWriter() {
  const write = vi.fn((focusId, status, measure) => {
    surface.structures.labels = setStructureLabel(surface.structures.labels, structureLabelRecord({
      focusId,
      kind: String(measure?.kind || String(focusId).split("-")[0]),
      status,
      anchor: { nx: measure?.nx ?? null, ny: measure?.ny ?? null },
      source: measure?.source || "",
      input: measure?.input || "",
      x: measure?.x ?? null,
      y: measure?.y ?? null,
      frame: measure?.frame ?? null,
      widthM: measure?.widthM ?? null,
      lengthM: measure?.lengthM ?? null,
    }));
    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent(panel.STRUCTURE_LABEL_EVENT, { detail: { focusId, status } })
    );
  });
  panel.setStructureVerdictWriter(write);
  return write;
}

/** Tur tuşu — pencere dinleyicisinin kullandığı yol. */
function press(key) {
  const ev = {
    type: "keydown",
    key,
    target: { tagName: "DIV" },
    preventDefault() {},
    stopPropagation() {},
  };
  globalThis.window.dispatchEvent(ev);
  return ev;
}

// ── Ölçümler ─────────────────────────────────────────────────

describe("HİBRİT saha doğrulaması", () => {
  perTest("ELIC satırı GÖRÜNTÜ ile aynı odak kimliğini ve mevcut kararı taşır", () => {
    surface.structures.labels = [
      { focusId: "chamber-0", kind: "chamber", status: "confirmed", nx: 0.3, ny: 0.4, at: "" },
    ];
    runAnalysis();

    const first = rowOf("chamber-0");
    expect(first).not.toBeNull();
    expect(first.status).toBe("confirmed");
    expect(first.cls).toContain("obj-row-confirmed");
    // İşaret satır metninden ÖNCE yazılır (operatör listeyi tararken görür).
    expect(objectsHost.innerHTML).toContain(">✓ 1 · ODA");
    // İkinci oda işaretsiz: kimliği var (turda gezilir), kararı yok.
    expect(rowOf("chamber-1")).toMatchObject({ status: "", labelable: true });
  });

  perTest("CSV dilim yapısı da kimlikli işaretlenir: kaynak/parmak izi/merkez/çerçeve yazıcıya gider", () => {
    state.csvData = { ...CSV_DATA };
    state.csvStructures = { chambers: [CSV_CHAMBER], tunnels: [], metals: [] };
    const write = installWriter();
    runAnalysis();

    const csvRow = rows().find((r) => r.focusId.startsWith("csv:"));
    expect(csvRow).toBeTruthy();
    expect(csvRow.labelable).toBe(true);
    // Füzyon satırı da işaretlenebilir (kimlik ölçülen merkezden).
    expect(rows().some((r) => r.focusId.startsWith("fusion:") && r.labelable)).toBe(true);

    panel.activateObjectRow({ dataset: { objIdx: String(csvRow.idx) } });
    // Kart kimliği GÖSTERİR (operatör hangi tespite yazdığını okuyabilir).
    expect(cardHost.innerHTML).toContain("CSV dilim yapısı");
    expect(cardHost.innerHTML).toContain("data-detection-identity");

    const btn = cardHost.querySelectorAll(".sc-verdict-btn[data-verdict]")
      .find((b) => b.dataset.verdict === "confirmed");
    expect(btn).toBeTruthy();
    btn.fire("click", { stopPropagation() {}, preventDefault() {} });

    expect(write).toHaveBeenCalledTimes(1);
    const [id, status, measure] = write.mock.calls[0];
    expect(id).toBe(csvRow.focusId);
    expect(status).toBe("confirmed");
    expect(measure).toMatchObject({
      source: "csv",
      kind: "chamber",
      x: 7.5,
      y: 0,
      frame: { xMin: 0, xMax: 30, yMin: -10, yMax: 10 },
      widthM: 4,
      lengthM: 3,
    });
    // Girdi parmak izi hangi veri kümesinin ürettiğini taşır (başka veriye taşınmaz).
    expect(measure.input).toContain("|csv:2:");
    // Kayıt döndü ve satır kararı kayıttan okudu (ikinci depo yok).
    expect(surface.structures.labels).toHaveLength(1);
    expect(rowOf(csvRow.focusId)?.status).toBe("confirmed");
    expect(objectsHost.innerHTML).toMatch(/✓ \d+ · ODA/);
  });

  perTest("yeni analizde index kaysa da karar AYNI CSV tespitinde kalır", () => {
    state.csvData = { ...CSV_DATA };
    state.csvStructures = { chambers: [CSV_CHAMBER], tunnels: [], metals: [] };
    installWriter();
    runAnalysis();

    const before = rows().find((r) => r.focusId.startsWith("csv:"));
    panel.activateObjectRow({ dataset: { objIdx: String(before.idx) } });
    cardHost.querySelectorAll(".sc-verdict-btn[data-verdict]")
      .find((b) => b.dataset.verdict === "confirmed")
      .fire("click", { stopPropagation() {}, preventDefault() {} });
    expect(surface.structures.labels[0]).toMatchObject({ source: "csv", kind: "chamber" });

    // Ölçülü ELIC yapısı eklenip analiz yeniden koşar: odak kimliği (index) KAYAR.
    surface.structures.chambers.push({
      kind: "room", cx: 0.2, cy: 0.3, widthM: 2, lengthM: 2, heightM: 2,
      topFromSurfaceM: 1, bottomFromSurfaceM: 3, confidence: 0.6,
    });
    runAnalysis();

    const after = rows().find((r) => r.focusId.startsWith("csv:"));
    expect(after).toBeTruthy();
    expect(after.focusId).not.toBe(before.focusId); // sıra gerçekten kaydı
    expect(after.status).toBe("confirmed"); // karar ölçülen kimlikle döndü
    expect(surface.structures.labels).toHaveLength(1); // kopya kayıt açılmadı
  });

  perTest("girdi değişince eski karar ne satırda ne kartta görünür (karar başka veriye taşınmaz)", () => {
    state.csvData = { ...CSV_DATA };
    state.csvStructures = { chambers: [CSV_CHAMBER], tunnels: [], metals: [] };
    installWriter();
    runAnalysis();
    const first = rows().find((r) => r.focusId.startsWith("csv:"));
    panel.activateObjectRow({ dataset: { objIdx: String(first.idx) } });
    cardHost.querySelectorAll(".sc-verdict-btn[data-verdict]")
      .find((b) => b.dataset.verdict === "confirmed")
      .fire("click", { stopPropagation() {}, preventDefault() {} });
    expect(surface.structures.labels).toHaveLength(1);

    // AYNI arşiv kaydı, BAŞKA CSV verisi: tespitler yeniden üretildi.
    state.csvData = {
      ...CSV_DATA,
      xMax: 40,
      pointCount: 3,
      points: [...CSV_DATA.points, { x: 5, y: 0, z: 5, magnetic: 7 }],
    };
    runAnalysis();

    const again = rows().find((r) => r.focusId.startsWith("csv:"));
    expect(again).toMatchObject({ labelable: true, status: "" });
    panel.activateObjectRow({ dataset: { objIdx: String(again.idx) } });
    // Kart rozeti/düğme durumu SATIRLA aynı kaynaktan: eski kayıt burada
    // "işaretli" görünmez (odak kimliği yedeği tespit satırında kullanılmaz).
    expect(cardHost.innerHTML).not.toContain("sc-verdict-badge");
    expect(cardHost.innerHTML).not.toContain("sc-verdict-btn confirmed active");
    expect(surface.structures.labels).toHaveLength(1); // eski karar silinmedi
  });

  perTest("boşluk satırı ve arşiv kaydı olmayan satır işaretlenmez — kart SEBEBİ yazar", () => {
    // Boşluk: GÖRÜNTÜ listesi bu tür için kart basmaz, iki yüzey aynı kümede.
    const VOID = { ...FUSION, type: "void" };
    runAnalysis({ allStructures: [VOID], tieredStructures: [VOID] });
    const voidRow = rows().find((r) => !r.labelable);
    expect(voidRow).toBeTruthy();
    panel.activateObjectRow({ dataset: { objIdx: String(voidRow.idx) } });
    expect(cardHost.innerHTML).toContain("boşluk");
    expect(cardHost.innerHTML).not.toContain('data-verdict="confirmed"');

    // Arşiv kaydı yok: kimlik üretilmez ve neden yazılır.
    state.surfaceState = null;
    runAnalysis();
    const orphan = rows()[0];
    expect(orphan.labelable).toBe(false);
    panel.activateObjectRow({ dataset: { objIdx: String(orphan.idx) } });
    expect(cardHost.innerHTML).toContain("arşiv kaydı yok");
    expect(cardHost.innerHTML).not.toContain('data-verdict="confirmed"');
  });

  perTest("kart düğmesi kararı ÖLÇÜLEN merkezle bağlı yazıcıya verir", () => {
    const write = installWriter();
    runAnalysis();
    const row = rowOf("chamber-1");
    panel.activateObjectRow({ dataset: { objIdx: String(row.idx) } });

    const btn = cardHost.querySelectorAll(".sc-verdict-btn[data-verdict]")
      .find((b) => b.dataset.verdict === "confirmed");
    expect(btn).toBeTruthy();
    btn.fire("click", { stopPropagation() {}, preventDefault() {} });

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      "chamber-1",
      "confirmed",
      { nx: 0.6, ny: 0.5 }
    );
  });

  perTest("GÖRÜNTÜ'de verilen karar olayla satıra yayılır (ikinci depo yok)", () => {
    installWriter();
    runAnalysis();
    expect(rowOf("chamber-1").status).toBe("");

    surface.structures.labels = setStructureLabel(surface.structures.labels, {
      focusId: "chamber-1",
      kind: "chamber",
      status: "rejected",
      nx: 0.6,
      ny: 0.5,
      at: "",
    });
    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent(panel.STRUCTURE_LABEL_EVENT, { detail: { focusId: "chamber-1" } })
    );

    expect(rowOf("chamber-1")).toMatchObject({ status: "rejected" });
    expect(rowOf("chamber-0")) .toMatchObject({ status: "" });
    expect(objectsHost.innerHTML).toContain("✗ 2 · ODA");
  });

  perTest("tur yalnız işaretsiz işaretlenebilir satırları gezer (işaretli sorulmaz)", () => {
    installWriter();
    surface.structures.labels = [
      { focusId: "chamber-0", kind: "chamber", status: "confirmed", nx: 0.3, ny: 0.4, at: "" },
    ];
    runAnalysis();

    expect(panel.startHybridTour()).toBe(true);
    expect(tourBtn.textContent).toBe("■ Turu bitir");
    // Adaylar: işaretsiz ELIC odası + kimlikli füzyon tespiti (işaretli oda SORULMAZ).
    expect(tourStatus.textContent).toContain("1/2");
    expect(tourStatus.textContent).toContain("Enter ✓");
  });

  perTest("Enter kararı yazar, Boşluk atlar (atlamak karar değildir)", () => {
    const write = installWriter();
    runAnalysis();
    panel.startHybridTour();

    press("Enter");
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toBe("chamber-0");
    // Karar verildi: sıra İKİNCİ satıra geçti (1 ✓ yazıldı, 2/3 soruluyor).
    expect(tourStatus.textContent).toContain("2/3");
    expect(tourStatus.textContent).toContain("1 ✓");

    // Kalan iki aday (işaretli oda dışında) atlanır: atlama pakete YAZILMAZ.
    press(" ");
    expect(write).toHaveBeenCalledTimes(1);
    expect(tourStatus.textContent).toContain("3/3");
    press(" ");
    expect(write).toHaveBeenCalledTimes(1);
    expect(tourBtn.textContent).toBe("▶ Doğrulama turu");
    const note = globalThis.document.getElementById("unified-load-status").textContent;
    expect(note).toContain("Tur tamamlandı: 1/3 yapı işaretlendi");
    expect(note).toContain("2 atlandı");
  });

  perTest("diğer yüzeyin turu başlayınca HİBRİT turu kapanır", () => {
    installWriter();
    runAnalysis();
    panel.startHybridTour();
    expect(tourBtn.textContent).toBe("■ Turu bitir");

    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent(panel.STRUCTURE_TOUR_EVENT, { detail: { tour: "image" } })
    );

    expect(tourBtn.textContent).toBe("▶ Doğrulama turu");
    expect(tourStatus.textContent).toBe("");
    expect(globalThis.document.getElementById("unified-load-status").textContent)
      .toContain("Tur durduruldu");
  });

  perTest("yeni analiz açık turu kapatır (kuyruk eski listeye aitti)", () => {
    installWriter();
    runAnalysis();
    panel.startHybridTour();

    runAnalysis({ sensitivityPercent: 70 });

    expect(tourBtn.textContent).toBe("▶ Doğrulama turu");
    expect(globalThis.document.getElementById("unified-load-status").textContent)
      .toContain("Tur durduruldu");
  });

  perTest("yazıcı bağlı değilken karar SESSİZCE yutulmaz", () => {
    runAnalysis();
    panel.setStructureVerdictWriter(null);
    expect(panel.applyHybridVerdict("chamber-0", "confirmed")).toBe(false);
    expect(globalThis.document.getElementById("unified-load-status").textContent)
      .toContain("yazım yolu bağlı değil");
  });

  perTest("main.js yazımı tek yoldan bağlar ve kararı olayla yayar", () => {
    const mainSrc = readFileSync(new URL("../../main.js", import.meta.url), "utf8");
    expect(mainSrc).toContain("setStructureVerdictWriter(applyStructureVerdict)");
    expect(mainSrc).toContain("STRUCTURE_LABEL_EVENT");
    expect(mainSrc).toMatch(/applyStructureVerdict\(focusId, status, measureOverride = null\)/);
    // Tespit kimliği TEK yoldan yazılır: kaynak/parmak izi/merkez/çerçeve kayda girer.
    expect(mainSrc).toContain("structureLabelMatch(labels0, identity)");
    expect(mainSrc).toContain("String(measure?.source || \"\")");
    // HİBRİT kendi etiket deposunu açmaz: yalnız olayı dinler.
    const panelSrc = readFileSync(new URL("../unifiedPanel.js", import.meta.url), "utf8");
    expect(panelSrc).not.toMatch(/localStorage\.setItem\(/);
    expect(panelSrc).toContain("verdictWriter(id, next, measure)");
  });
});
