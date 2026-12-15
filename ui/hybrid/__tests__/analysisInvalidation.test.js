import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { state } from "../../app/state.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  preloadUnifiedPanel,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * analysisInvalidation.test.js — YENİ GİRDİ (görüntü / CSV-DAT) geldiğinde
 * EKRANDAKİ ÖNCEKİ ANALİZ kalkıyor mu?
 *
 * Operatör bulgusu (0.4.350): HİBRİT sekmesinde yeni bir dosya yüklendiğinde
 * önceki analizin 2D haritası, obje listesi ve 3B sahnesi ekranda kalıyordu;
 * yeni dosyanın adı/nokta sayısı panelde yazarken harita ESKİ dosyanın
 * sonucuydu — yani "bu dosya böyle çıktı" diye okunuyordu. İkinci bulgu daha
 * ağırdı: Veri kaynağı (`dataPoints`) CSV sekmesinden alınan bir ANLIK
 * GÖRÜNTÜYDÜ; yeni CSV/DAT yüklenince tazelenmiyordu ve BAŞLAT ÖNCEKİ dosyayı
 * analiz ediyordu (panelde yeni dosyanın nokta sayısı yazarken).
 *
 * Sözleşme:
 *   1. Yeni görüntü → önceki analiz (2D harita, liste, özet, 3B sahne + cetvel/
 *      işaretler) kalkar; harita bölümü boş kalır ve NEDENİNİ yazar (sessiz
 *      temizlik de bilgi kaybıdır).
 *   2. CSV/DAT kaynağı canlıdır: yeni dosya (ya da birim yeniden ayrıştırması)
 *      noktaları YENİ veriden kurar (damga: nokta sayısı + birim + sınırlar) ve
 *      ekranı temizler; BAŞLAT düğmesi yeni nokta sayısını söyler. Aynı veri
 *      ikinci kez senkronlanınca HİÇBİR ŞEY yapılmaz (boşa tazeleme yok).
 *   3. Veri temizlenirse nokta listesi boşalır (uydurma nokta yok) ve ekran
 *      temizlenir.
 *   4. Cihaz akışı kaynağı CSV değişiminden ETKİLENMEZ (operatörün seçtiği
 *      kaynak sessizce değiştirilmez).
 *   5. Bağlantı sırası: BAŞLAT, analizden ÖNCE kaynağı tazeler — eski noktalarla
 *      analiz koşmaz.
 *
 * Sınır (dürüstçe): analizin kendisi (`runUnifiedAnalysis`) burada koşmaz;
 * ölçülen şey panelin EKRAN/DURUM sözleşmesi ve kaynak tazeleme yoludur.
 */

const WRITABLE_IDS = new Set([
  "unified-results",
  "unified-objects",
  "unified-stats",
  "unified-edge-stats",
  "unified-cv-report",
  "unified-hints-list",
  "unified-hints-note",
  "unified-sensitivity-count",
  "unified-data-status",
  "unified-source-note",
  "unified-load-status",
  "unified-source-image",
  "unified-source-data",
  "btn-unified-start",
  "unified-image-status",
  "unified-preview",
  "unified-image-canvas",
  "unified-mask-canvas",
  "unified-mask-note",
  "unified-map-canvas",
]);

/** Metin/HTML yuvası — panel yalnız yazar, test okur. */
function makeSink(id) {
  return {
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    checked: false,
    hidden: false,
    disabled: false,
    width: 0,
    height: 0,
    style: {},
    dataset: {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    remove() {},
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

/** 2D bağlamı sayan tuval yuvası: "harita temizlendi mi" ölçüsü. */
function makeCanvasSink(id) {
  const sink = makeSink(id);
  sink.width = 320;
  sink.height = 320;
  const calls = { clearRect: 0, drawImage: 0, fillRect: 0, putImageData: 0 };
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    clearRect() { calls.clearRect += 1; },
    drawImage() { calls.drawImage += 1; },
    fillRect() { calls.fillRect += 1; },
    putImageData() { calls.putImageData += 1; },
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    measureText: (text) => ({ width: String(text ?? "").length * 6 }),
    fillText() {},
    strokeRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
  };
  sink.getContext = () => ctx;
  sink.calls = calls;
  return sink;
}

const CANVAS_IDS = new Set([
  "unified-map-canvas",
  "unified-image-canvas",
  "unified-mask-canvas",
]);

let nodes = new Map();
let panel = null;

function sink(id) {
  if (!nodes.has(id)) nodes.set(id, CANVAS_IDS.has(id) ? makeCanvasSink(id) : makeSink(id));
  return nodes.get(id);
}

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
const panelModule = await preloadUnifiedPanel();

beforeEach(async () => {
  installDomStubs();
  const base = globalThis.document;
  nodes = new Map();
  globalThis.document = {
    ...base,
    getElementById: (id) => (WRITABLE_IDS.has(id) ? sink(id) : base.getElementById(id)),
    body: { dataset: {} },
    documentElement: { dataset: {} },
  };
  makeHybridStage({ width: 960, height: 540 });
  panel = panel || (await panelModule);
});

afterEach(() => {
  flushFrames(4, performance.now() + 5000);
  clearHybridStage();
  restoreDomStubs();
  state.csvData = null;
  state.csvStructures = null;
  state.surfaceState = null;
});

// ── Ölçüm verisi ──

const RESULT = Object.freeze({
  imageGrid: [],
  fusionGrid: [],
  gridRes: 32,
  displayRange: 500,
  imageStats: { filledCells: 4, matchRate: 0.5, gridRes: 32 },
  edgeAnalysis: null,
  depthResult: { stats: {} },
  structures: [],
  tieredStructures: [],
  hints: [],
  surfaceLabel: null,
  elapsed: 12,
});

/** Sahneye GERÇEK bir birleşik analiz grubu koy (silinmesi ölçülecek). */
function addUnifiedScene() {
  const group = new THREE.Group();
  group.name = "unifiedScene";
  group.userData.votexLayer = "hybrid";
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  group.add(mesh);
  state.scene.add(group);
  return group;
}

/** İki farklı CSV/DAT vakası: noktaları ve sınırları ayrı. */
function csvFixture(count, bounds, unit = "m") {
  const points = Array.from({ length: count }, (_, i) => ({
    x: i * 0.5,
    y: -i * 0.25,
    z: 0,
    magnetic: 100 + i,
  }));
  return {
    points,
    pointCount: count,
    xMin: bounds[0],
    xMax: bounds[1],
    yMin: bounds[2],
    yMax: bounds[3],
    zMin: 0,
    zMax: 0,
    magneticMin: 100,
    magneticMax: 200,
    unit,
  };
}

const CSV_A = csvFixture(3, [0, 10, -5, 0], "m");
const CSV_B = csvFixture(5, [0, 20, -10, 0], "cm");

describe("yeni girdi → önceki analiz ekrandan kalkar", () => {
  it("temizlik 2D haritayı, listeyi/özeti ve 3B sahneyi BİRLİKTE kaldırır", () => {
    addUnifiedScene();
    panel.showResults({ ...RESULT, hints: [] });
    const mapCanvas = sink("unified-map-canvas");
    const drawnBefore = mapCanvas.calls.drawImage;
    expect(drawnBefore).toBeGreaterThan(0); // önceki harita gerçekten çizildi
    expect(globalThis.document.getElementById("unified-objects").innerHTML.length).toBeGreaterThan(0);

    const cleared = panel.invalidateAnalysisDisplay({ note: "Yeni veri yüklendi — önceki analiz kaldırıldı." });
    expect(cleared).toBe(true);

    // 3B: sahne kalktı (cetvel/işaretler `clearUnifiedScene` içinde).
    expect(state.scene.getObjectByName("unifiedScene")).toBeUndefined();
    // 2D: tuval temizlendi (eski harita pikseli ekranda kalmaz).
    expect(mapCanvas.calls.clearRect).toBeGreaterThan(0);
    // Paneller: satır/özet kalmadı, harita bölümü NEDENİNİ yazıyor.
    expect(globalThis.document.getElementById("unified-objects").innerHTML).toBe("");
    expect(globalThis.document.getElementById("unified-stats").innerHTML).toBe("");
    expect(globalThis.document.getElementById("unified-edge-stats").textContent)
      .toContain("önceki analiz kaldırıldı");
    // Durum: sayaç "tespit yok" der (eski sayı kalmaz).
    expect(globalThis.document.getElementById("unified-sensitivity-count").textContent).toBe("🎯 Tespit: —");
  });

  it("yeni GÖRÜNTÜ yüklemek önceki analizi kaldırır (gerçek applyImage yolu)", () => {
    addUnifiedScene();
    panel.showResults(RESULT);
    expect(globalThis.document.getElementById("unified-objects").innerHTML.length).toBeGreaterThan(0);

    // Gerçek yol: panelin tek görüntü uygulama noktası.
    panel.applyImage({ width: 640, height: 480, naturalWidth: 640, naturalHeight: 480 });

    expect(state.scene.getObjectByName("unifiedScene")).toBeUndefined();
    expect(globalThis.document.getElementById("unified-objects").innerHTML).toBe("");
    expect(globalThis.document.getElementById("unified-edge-stats").textContent)
      .toContain("Yeni görüntü yüklendi");
  });

  it("temizlik boş panelde gürültü üretmez (idempotent)", () => {
    const first = panel.invalidateAnalysisDisplay({ note: "x" });
    expect(first).toBe(false); // kaldırılacak bir şey yoktu
    const second = panel.invalidateAnalysisDisplay({});
    expect(second).toBe(false);
    expect(globalThis.document.getElementById("unified-edge-stats").textContent)
      .toContain("Analiz yok");
  });
});

describe("CSV/DAT kaynağı canlıdır — eski dosya analiz edilmez", () => {
  it("yeni dosya gelince noktalar YENİ veriden kurulur ve ekran temizlenir", () => {
    state.csvData = CSV_A;
    panel.useCsvPoints();
    expect(panel.dataSourcePoints().length).toBe(3);

    addUnifiedScene();
    panel.showResults(RESULT);

    // Veri sekmesinde yeni dosya yüklendi (state.csvData değişti).
    state.csvData = CSV_B;
    const refreshed = panel.syncCsvDataSource({ displayVisible: true });
    expect(refreshed).toBe(true);

    // Noktalar eski dosyadan DEĞİL (3 → 5): BAŞLAT önceki veriyi çözmez.
    expect(panel.dataSourcePoints().length).toBe(5);
    expect(panel.dataSourcePoints().every((p) => Number.isFinite(p.x) && Number.isFinite(p.magnetic))).toBe(true);
    // Ekran: önceki analiz kalktı, neden yazıldı.
    expect(state.scene.getObjectByName("unifiedScene")).toBeUndefined();
    expect(globalThis.document.getElementById("unified-objects").innerHTML).toBe("");
    expect(globalThis.document.getElementById("unified-edge-stats").textContent)
      .toContain("Yeni veri yüklendi");
    // Düğme yeni dosyanın nokta sayısını söyler.
    expect(globalThis.document.getElementById("btn-unified-start").textContent).toContain("5 nokta");
  });

  it("aynı veri ikinci kez senkronlanınca hiçbir şey yapılmaz (boşa tazeleme yok)", () => {
    state.csvData = CSV_A;
    panel.useCsvPoints();
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(false);
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(false);
  });

  it("birim yeniden ayrıştırması da YENİ veridir (aynı nokta sayısı, yeni ölçek)", () => {
    state.csvData = CSV_A;
    panel.useCsvPoints();
    // Aynı dosya cm→m onaylandı: sınırlar ve birim değişir.
    state.csvData = { ...CSV_A, unit: "cm", xMax: 1000, yMin: -500 };
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(true);
  });

  it("veri temizlenince nokta listesi boşalır (uydurma nokta yok)", () => {
    state.csvData = CSV_A;
    panel.useCsvPoints();
    addUnifiedScene();
    panel.showResults(RESULT);

    state.csvData = null;
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(true);
    expect(panel.dataSourcePoints().length).toBe(0);
    expect(state.scene.getObjectByName("unifiedScene")).toBeUndefined();
    expect(globalThis.document.getElementById("unified-edge-stats").textContent)
      .toContain("Veri temizlendi");
  });

  it("cihaz akışı kaynağı CSV değişiminden ETKİLENMEZ", () => {
    const devicePoints = [{ x: 1, y: 2, magnetic: 5 }, { x: 3, y: 4, magnetic: 6 }];
    panel.setAnalysisSource("data", { points: devicePoints, label: "cihaz akışı", origin: "device" });
    state.csvData = CSV_B;
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(false);
    expect(panel.dataSourcePoints()).toEqual(devicePoints);
  });

  it("panel görünmüyorken yalnız noktalar tazelenir, ekran temizliği dönüşte yapılır", () => {
    state.csvData = CSV_A;
    panel.useCsvPoints();
    addUnifiedScene();
    panel.showResults(RESULT);

    state.csvData = CSV_B;
    expect(panel.syncCsvDataSource({ displayVisible: false })).toBe(true);
    // Noktalar yenilendi ama sahne henüz kaldırılmadı (görünmeyen sahnede
    // çizim/temizlik koşmaz).
    expect(panel.dataSourcePoints().length).toBe(5);
    expect(state.scene.getObjectByName("unifiedScene")).toBeTruthy();

    // Panel görünür olduğunda bekleyen temizlik uygulanır.
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(true);
    expect(state.scene.getObjectByName("unifiedScene")).toBeUndefined();
    expect(panel.syncCsvDataSource({ displayVisible: true })).toBe(false);
  });
});

describe("bağlantı sırası — BAŞLAT kaynağı ÖNCE tazeler", () => {
  it("handleStart, analizden önce syncCsvDataSource çağırır", async () => {
    const src = await readFile(new URL("../unifiedPanel.js", import.meta.url), "utf8");
    const start = src.slice(src.indexOf("async function handleStart"));
    const body = start.slice(0, start.indexOf("// ── 3B harita görünümü"));
    const syncAt = body.indexOf("syncCsvDataSource(");
    const runAt = body.indexOf("runUnifiedAnalysis(");
    expect(syncAt).toBeGreaterThan(-1);
    expect(runAt).toBeGreaterThan(-1);
    expect(syncAt).toBeLessThan(runAt);
  });

  it("görüntü yolu ve sekme çıkışı aynı temizlik fonksiyonunu okur (ikinci kural yok)", async () => {
    const panelSrc = await readFile(new URL("../unifiedPanel.js", import.meta.url), "utf8");
    const applyImage = panelSrc.slice(panelSrc.indexOf("function applyImage("));
    // Girdi yolu sözleşmenin kapısından geçer (kendi temizlik listesini yazmaz).
    expect(applyImage.slice(0, applyImage.indexOf("const status =")).includes("clearAnalysisSurface('hybrid'"))
      .toBe(true);
    // Sözleşmenin HİBRİT temizleyicisi panelin KENDİ fonksiyonudur — kopya yok.
    expect(panelSrc).toContain("clear: invalidateAnalysisDisplay");
    const railSrc = await readFile(new URL("../../modules/rail.js", import.meta.url), "utf8");
    expect(railSrc).toContain("invalidateAnalysisDisplay(");
  });
});
