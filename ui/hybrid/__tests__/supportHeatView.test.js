import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { clearUiMemory, readUiMemory } from "../../app/uiMemory.js";
import { createUnified2DMap, runUnifiedAnalysis } from "../unifiedAnalysis.js";
import { contentBoxForWorld } from "../viewFit.js";
import {
  applySupportView,
  createMagneticSurface,
  createSupportHeatLayer,
  densifyGrid,
  getSupportHeatOpacity,
  isSupportHeatView,
  mapCellColor,
  mapLegendLines,
  normaliseSurfaceView,
  setSupportHeatView,
  supportHeatColor,
  supportScaleText,
  sourceBreakdownText,
  sourceHatchSegments,
  supportViewButtonText,
  supportViewButtonTitle,
  supportViewNoteText,
  HOLE_COLOR,
  HEAT_LAYER_LIFT_M,
  SOURCE_HATCH_COLOR,
  SOURCE_HATCH_LINE_WIDTH,
  SUPPORT_HEAT_LAYER,
  SUPPORT_HEAT_OPACITY_DEFAULT,
  SUPPORT_HEAT_OPACITY_MAX,
  SUPPORT_HEAT_OPACITY_MIN,
  SUPPORT_HEAT_STOPS,
  SUPPORT_PEAKS_GROUP,
  setSupportHeatOpacity,
  SUPPORT_VIEW_MAGNETIC,
  SUPPORT_VIEW_SUPPORT,
  magneticCellColor,
} from "../gridRender.js";
import { buildSupportPeakMarkers } from "../targetMarks.js";
import {
  CELL_SOURCE_CSV,
  CELL_SOURCE_DATA,
  CELL_SOURCE_FUSION,
  CELL_SOURCE_IMAGE,
  CELL_SOURCE_UNKNOWN,
  sourceBreakdown,
  supportSummary,
} from "../sourceMask.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  preloadUnifiedPanel,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * supportHeatView.test.js — DESTEK ISI GÖRÜNÜMÜ.
 *
 * Neden: operatör "bu hücre kaç ölçümle bulundu?" sorusunu haritada okumak
 * istedi. Görünüm TEK düğmedir ve manyetik ↔ destek arasında değişir; renk
 * kararı, lejant, düğme metni ve durum notu tek kaynaktan (`gridRender.js`)
 * gelir. Ölçülen sözleşme:
 *
 *   1. Isı rampası ölçülen desteği kodlar; desteği olmayan hücre DELİK kalır
 *      (uydurma ısı yok) ve ölçüm aralığı metni UYDURMA sayı yazmaz.
 *   2. Isı EKLEMELİ katmandır: taban yüzey/harita rengi analizde BİR kez
 *      yazılır (saf manyetik, destek solgunlaştırması yok) ve geçiş onu
 *      DEĞİŞTİRMEZ. Geometri/kadraj/kamera da aynı kalır.
 *   3. GERÇEK üretim yolu: `runUnifiedAnalysis` sentetik ELIC ekranıyla sahne
 *      kurar, `unifiedPanel.showResults` 2D haritayı çizer; panelin GERÇEK
 *      düğme bağlayıcısı tetiklendiğinde 3B ısı katmanı ve 2D ısı geçişi
 *      açılır, taban renkleri aynı kalır, analiz TEKRAR KOŞMAZ.
 *   4. KAYNAK (görüntü / CSV / füzyon) renk kanalına girmez (orası destek):
 *      haritada ÇİZGİ deseniyle, künyede kısa işaret satırıyla, notta sayıyla
 *      okunur. Yalnız görüntü hücreleri işaretsizdir; kaynağı okunamayan hücre
 *      "görüntü" diye boyanmaz.
 */

// ── 1. Saf kurallar ────────────────────────────────────────────

describe("destek ısı görünümü — kurallar", () => {
  afterEach(() => setSupportHeatView(false));

  it("ısı rampası uçlarda sabit ve desteği olmayan hücrede delik rengi döner", () => {
    expect(supportHeatColor(0)).toEqual([...SUPPORT_HEAT_STOPS[0][1]]);
    expect(supportHeatColor(1)).toEqual([...SUPPORT_HEAT_STOPS[SUPPORT_HEAT_STOPS.length - 1][1]]);
    // NaN = ölçüm yok → zemin/delik: uydurma ısı üretilmez.
    expect(supportHeatColor(Number.NaN)).toEqual([...HOLE_COLOR]);
    expect(supportHeatColor(null)).toEqual([...HOLE_COLOR]);
    // Aralık kırpılır (oran dışı girdi rampayı taşırmaz).
    expect(supportHeatColor(-3)).toEqual(supportHeatColor(0));
    expect(supportHeatColor(7)).toEqual(supportHeatColor(1));
    // Rampa SICAKLIĞA göre monoton: kırmızı kanal destek arttıkça artar
    // (az ölçüm koyu mavi → çok ölçüm kırmızı); sıçrama/uydurma ara değer yok.
    const reds = SUPPORT_HEAT_STOPS.map(([, color]) => color[0]);
    expect(reds).toEqual([...reds].sort((a, b) => a - b));
    expect(reds[0]).toBeLessThan(reds[reds.length - 1]);
  });

  it("görünüm adı tanınmayan girdide KAYITLI tercihe düşer", () => {
    expect(normaliseSurfaceView("destek")).toBe(SUPPORT_VIEW_MAGNETIC);
    expect(normaliseSurfaceView(SUPPORT_VIEW_SUPPORT)).toBe(SUPPORT_VIEW_SUPPORT);
    expect(normaliseSurfaceView(true)).toBe(SUPPORT_VIEW_SUPPORT);
    setSupportHeatView(true);
    expect(isSupportHeatView()).toBe(true);
    expect(normaliseSurfaceView(null)).toBe(SUPPORT_VIEW_SUPPORT);
    expect(normaliseSurfaceView(false)).toBe(SUPPORT_VIEW_MAGNETIC);
    expect(setSupportHeatView(false)).toBe(SUPPORT_VIEW_MAGNETIC);
    expect(isSupportHeatView()).toBe(false);
  });

  it("lejant ve düğme metni hangi görünümde neyin okunduğunu söyler", () => {
    const support = mapLegendLines({ view: SUPPORT_VIEW_SUPPORT, res: 32, summary: { min: 2, max: 9 } });
    expect(support[0].text).toContain("ÖLÇÜM");
    expect(support[1].text).toBe("destek 2–9 ölçüm");
    // Kabartmanın manyetik yüzey olduğu ısı görünümünde AÇIKÇA yazılır.
    expect(support[2].text).toContain("kabartma manyetik yüzey");
    expect(support[support.length - 1].text).toContain("boşluk = veri yok 32²");
    const magnetic = mapLegendLines({ view: SUPPORT_VIEW_MAGNETIC, res: 32 });
    expect(magnetic[0].text).toContain("nT");
    expect(magnetic.some((line) => line.text.includes("ÖLÇÜM"))).toBe(false);

    expect(supportViewButtonText(SUPPORT_VIEW_SUPPORT)).toBe("🔆 Isı: destek");
    expect(supportViewButtonText(SUPPORT_VIEW_MAGNETIC)).toBe("🔆 Isı: manyetik");
    expect(supportViewButtonTitle(SUPPORT_VIEW_SUPPORT)).toContain("manyetik");
    expect(supportViewButtonTitle(SUPPORT_VIEW_MAGNETIC)).toContain("ÖLÇÜLEN desteğe");
  });

  it("ölçüm yoksa metin sayı uydurmaz; yüzey yoksa uygulanmadığını söyler", () => {
    expect(supportScaleText(null)).toBe("destek ölçülemedi (ölçüm sayısı yok)");
    expect(supportScaleText({ max: 0 })).toBe("destek ölçülemedi (ölçüm sayısı yok)");
    expect(supportScaleText({ min: 1, max: 3, missing: 2 })).toBe("destek 1–3 ölçüm · 2 hücrede destek yok");
    expect(supportViewNoteText({ view: SUPPORT_VIEW_MAGNETIC })).toContain("Isı görünümü kapalı");
    expect(supportViewNoteText({ view: SUPPORT_VIEW_SUPPORT, summary: { max: 4 }, applied: false }))
      .toContain("3B sahnede ısı katmanı yok");
    expect(supportViewNoteText({ view: SUPPORT_VIEW_SUPPORT, summary: { max: 4 } }))
      .toContain("destek 0–4 ölçüm");
    // Not tek aralığı iki çizime yazmaz: aralığın hangi çizimin ölçümü
    // olduğunu söyler (2D harita kendi künyesini yazar).
    expect(supportViewNoteText({ view: SUPPORT_VIEW_SUPPORT, summary: { max: 4 } }))
      .toContain("3B yüzey destek 0–4 ölçüm");
  });

  it("2D hücre rengi görünüme göre tek karardan gelir", () => {
    const cell = { has: true, value: -120, ratio: 0.75 };
    expect(mapCellColor(SUPPORT_VIEW_SUPPORT, cell, 500)).toEqual(supportHeatColor(0.75));
    // TABAN rengi destek oranını YOK SAYAR (solgunlaştırma yok).
    expect(mapCellColor(SUPPORT_VIEW_MAGNETIC, cell, 500))
      .toEqual(magneticCellColor(-120, 500));
    // Delik hücre her iki görünümde de delik (veri yok).
    expect(mapCellColor(SUPPORT_VIEW_SUPPORT, { has: false }, 500)).toEqual([...HOLE_COLOR]);
  });

  it("taban yüzey SAF manyetik; ısı ayrı katmanda kurulur, taban renkleri yazılmaz", () => {
    const cells = [
      { gx: 1, gy: 1, nT: -80, pixelCount: 30 },
      { gx: 2, gy: 1, nT: 40, pixelCount: 4 },
      { gx: 2, gy: 2, nT: 120, pixelCount: 12 },
    ];
    const mesh = createMagneticSurface(cells, 10, 200, 4);
    const data = mesh.userData.surfaceView;
    const positions = Float32Array.from(mesh.geometry.attributes.position.array);
    const baseColors = Float32Array.from(mesh.geometry.attributes.color.array);
    const count = data.res * data.res;

    // TABAN: destek oranı rengi DEĞİŞTİRMEZ (solgunlaştırma yok).
    for (let i = 0; i < count; i += 1) {
      const expected = data.filled[i] === 1
        ? magneticCellColor(data.values[i], data.range)
        : HOLE_COLOR;
      expect([baseColors[i * 3], baseColors[i * 3 + 1], baseColors[i * 3 + 2]])
        .toEqual(expected.map((c) => expect.closeTo(c, 6)));
    }

    // KATMAN: geometri KOPYASI (aynı vertex'ler, 1 cm üstte), ısı rampası.
    const layer = createSupportHeatLayer(mesh);
    expect(layer).toBeTruthy();
    expect(layer.name).toBe(SUPPORT_HEAT_LAYER);
    expect(layer.visible).toBe(false);
    expect(layer.position.y).toBeCloseTo(HEAT_LAYER_LIFT_M, 6);
    expect(layer.geometry.attributes.position.count).toBe(count);
    expect(Array.from(layer.geometry.attributes.position.array)).toEqual(Array.from(positions));
    const heatColors = layer.geometry.attributes.color.array;
    for (let i = 0; i < count; i += 1) {
      const expected = data.filled[i] === 1
        ? supportHeatColor(data.support[i])
        : HOLE_COLOR;
      expect([heatColors[i * 3], heatColors[i * 3 + 1], heatColors[i * 3 + 2]])
        .toEqual(expected.map((c) => expect.closeTo(c, 6)));
    }
    // Katman üretimi taban renklerine dokunmadı.
    expect(Array.from(mesh.geometry.attributes.color.array)).toEqual(Array.from(baseColors));
  });

  it("ısı geçişi yalnız görünürlük yazar; kapalı hâl tabanın birebir kendisidir", () => {
    const stage = makeHybridStage({ width: 320, height: 240 });
    const mesh = createMagneticSurface([
      { gx: 1, gy: 1, nT: 60, pixelCount: 9 },
      { gx: 2, gy: 2, nT: -40, pixelCount: 3 },
    ], 10, 200, 4);
    const layer = createSupportHeatLayer(mesh);
    mesh.add(layer);
    const peaks = buildSupportPeakMarkers(mesh, { visible: false });
    expect(peaks).toBeTruthy();
    mesh.add(peaks);
    stage.scene.add(mesh);
    const baseColors = Float32Array.from(mesh.geometry.attributes.color.array);
    const positions = Float32Array.from(mesh.geometry.attributes.position.array);

    expect(applySupportView(stage.scene, SUPPORT_VIEW_SUPPORT))
      .toEqual({ view: SUPPORT_VIEW_SUPPORT, layers: 1, applied: 1 });
    expect(layer.visible).toBe(true);
    expect(peaks.visible).toBe(true);

    expect(applySupportView(stage.scene, SUPPORT_VIEW_MAGNETIC))
      .toEqual({ view: SUPPORT_VIEW_MAGNETIC, layers: 1, applied: 1 });
    expect(layer.visible).toBe(false);
    expect(peaks.visible).toBe(false);
    // TABAN HİÇ YAZILMADI: kapatınca analizden çıkan görünüm birebir geri gelir.
    expect(Array.from(mesh.geometry.attributes.color.array)).toEqual(Array.from(baseColors));
    expect(Array.from(mesh.geometry.attributes.position.array)).toEqual(Array.from(positions));
  });

  it("sahnede ısı katmanı yoksa uygulama 0 döner (iddia edilmez)", () => {
    const empty = new THREE.Scene();
    const info = applySupportView(empty, SUPPORT_VIEW_SUPPORT);
    expect(info).toEqual({ view: SUPPORT_VIEW_SUPPORT, layers: 0, applied: 0 });
  });

  it("hücre kaynağı yoğunluk dizisinde KONUMA yazılır (sıraya göre değil)", () => {
    const { sources } = densifyGrid([
      { gx: 0, gy: 0, nT: 10, pixelCount: 4 },
      { gx: 1, gy: 0, nT: 20, sources: ["csv"], csvCount: 2 },
      { gx: 0, gy: 1, nT: 30, sources: ["csv", "image"], csvCount: 1, imageCount: 2 },
    ], 2);
    expect(sources[0]).toBe(CELL_SOURCE_IMAGE);
    expect(sources[1]).toBe(CELL_SOURCE_CSV);
    expect(sources[2]).toBe(CELL_SOURCE_FUSION);
    // Veri olmayan hücrede kaynak YOK (delik): işaret de çizilmez.
    expect(sources[3]).toBe(CELL_SOURCE_UNKNOWN);
  });

  it("kaynak deseni: yalnız CSV tek eğik çizgi, görüntü+CSV çapraz; diğerleri işaretsiz", () => {
    const step = 10;
    expect(sourceHatchSegments(CELL_SOURCE_IMAGE, 0, 0, step)).toEqual([]);
    expect(sourceHatchSegments(CELL_SOURCE_UNKNOWN, 0, 0, step)).toEqual([]);
    expect(sourceHatchSegments(CELL_SOURCE_CSV, 0, 0, step)).toHaveLength(1);
    const cross = sourceHatchSegments(CELL_SOURCE_FUSION, 0, 0, step);
    expect(cross).toHaveLength(2);
    // Çizgiler hücrenin İÇİNDE kalır: desen komşu hücreye taşmaz.
    for (const [a, b] of cross) {
      for (const [x, y] of [a, b]) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(step);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(step);
      }
    }
    // Okunamayan hücre boyu → segment yok (bölme/sıfır adım güvenli).
    expect(sourceHatchSegments(CELL_SOURCE_CSV, 0, 0, 0)).toEqual([]);
    expect(sourceHatchSegments(CELL_SOURCE_CSV, 0, 0, Number.NaN)).toEqual([]);
    // VERİ-yerlisi ızgara: YATAY orta çizgi — ╱ deseninden ayrı okunur.
    const dataSeg = sourceHatchSegments(CELL_SOURCE_DATA, 0, 0, step);
    expect(dataSeg).toHaveLength(1);
    expect(dataSeg[0][0][1]).toBe(dataSeg[0][1][1]);
    expect(dataSeg[0][0][1]).toBeCloseTo(step / 2);
  });

  it("kaynak sayıları lejantta ve notta yazılır; kaynak yoksa cümle üretilmez", () => {
    const sources = { count: 10, image: 6, csv: 1, both: 3, unknown: 0 };
    expect(sourceBreakdownText(sources)).toBe("6 görüntü · 3 görüntü+CSV · 1 yalnız CSV");
    expect(sourceBreakdownText({ count: 3, data: 3 })).toBe("3 ölçüm verisi");
    expect(sourceBreakdownText({ count: 2, image: 0, csv: 0, both: 0, unknown: 2 }))
      .toBe("2 kaynak okunamadı");
    expect(sourceBreakdownText(null)).toBe("kaynak okunamadı (hücre yok)");

    const withCsv = mapLegendLines({ view: SUPPORT_VIEW_SUPPORT, res: 8, summary: { max: 3 }, sources });
    expect(withCsv.some((line) => line.text.includes("görüntü+CSV"))).toBe(true);
    expect(withCsv.some((line) => line.text.includes("işaretsiz"))).toBe(true);
    // CSV katkılı hücre yoksa desen satırı YAZILMAZ (olmayan işareti anlatma).
    const imageOnly = mapLegendLines({
      view: SUPPORT_VIEW_SUPPORT,
      res: 8,
      sources: { count: 10, image: 10, csv: 0, both: 0, unknown: 0 },
    });
    expect(imageOnly.some((line) => line.text.includes("görüntü+CSV"))).toBe(false);
    // Manyetik görünümde kaynak satırı yok (harita manyetik değeri okutur).
    const magnetic = mapLegendLines({ view: SUPPORT_VIEW_MAGNETIC, res: 8, sources });
    expect(magnetic.some((line) => line.text.includes("işaretsiz"))).toBe(false);

    const note = supportViewNoteText({ view: SUPPORT_VIEW_SUPPORT, summary: { max: 4 }, sources });
    expect(note).toContain("Haritada kaynak: 6 görüntü · 3 görüntü+CSV · 1 yalnız CSV");
    // Kaynak dökümü yoksa kaynak iddiası YOK.
    expect(supportViewNoteText({ view: SUPPORT_VIEW_SUPPORT, summary: { max: 4 } }))
      .not.toContain("Haritada kaynak");
  });

  it("kaynak dökümü yalnız gerçek kanıttan sayar", () => {
    const summary = sourceBreakdown([
      { pixelCount: 3 },
      { sources: ["csv"] },
      { sources: ["csv", "image"] },
      { nT: 7 },
    ]);
    expect(summary).toEqual({ count: 4, image: 1, csv: 1, data: 0, both: 1, bothData: 0, unknown: 1 });
  });

  it("destek özeti çizilen hücrelerden okunur", () => {
    const summary = supportSummary([
      { pixelCount: 12, thresholdPassed: true },
      { pixelCount: 3, thresholdPassed: true },
      { gx: 0, gy: 0, pixelCount: 1, thresholdPassed: true },
    ]);
    expect(summary.max).toBe(12);
    expect(summary.count).toBe(3);
  });
});

// ── 2. Üretim yolu: analiz + panel düğmesi ─────────────────────

/** Sentetik ELIC ekranı: sol LUT şeridi + yeşil zemin + tonu farklı bloklar. */
function syntheticImage(w = 160, h = 160) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const t = y / (h - 1);
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      if (x < 20) {
        data[i] = Math.round(255 * (1 - t));
        data[i + 1] = 0;
        data[i + 2] = Math.round(255 * t);
      } else {
        data[i] = 0;
        data[i + 1] = 255;
        data[i + 2] = 0;
      }
      data[i + 3] = 255;
    }
  }
  for (const [bx, by, bw, bh, rgb] of [
    [40, 40, 12, 12, [255, 0, 0]],
    [90, 40, 10, 10, [210, 0, 140]],
    [40, 100, 9, 9, [0, 0, 255]],
    [100, 100, 8, 8, [120, 0, 220]],
  ]) {
    for (let y = by; y < by + bh; y += 1) {
      for (let x = bx; x < bx + bw; x += 1) {
        const i = (y * w + x) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    }
  }
  return { naturalWidth: w, naturalHeight: h, width: w, height: h, data };
}

/** Panelin yazdığı yuvalar; `unified-panel` bağlamayı açar. */
const WRITABLE_IDS = new Set([
  "unified-panel",
  "unified-results",
  "unified-objects",
  "unified-stats",
  "unified-map-canvas",
  "unified-edge-stats",
  "unified-hints-list",
  "unified-hints-note",
  "unified-world-note",
  "unified-world-buttons",
  "unified-tier-filter",
  "unified-tier-note",
  "unified-support-heat-toggle",
  "unified-support-heat-note",
  "unified-heat-opacity",
  "unified-heat-opacity-value",
  "unified-depth-layers-toggle",
  "unified-depth-layers-note",
  "unified-hints-toggle",
  "unified-mask-canvas",
  "unified-mask-note",
  "unified-sensitivity-count",
]);

/** Çizim çağrılarını karşılayan 2D bağlam (ölçüm tutmaz). */
function makeNoopContext() {
  return {
    font: "", fillStyle: "", strokeStyle: "", lineWidth: 1,
    textAlign: "", textBaseline: "", shadowColor: "", shadowBlur: 0,        measureText: (text) => ({ width: String(text ?? "").length * 8 }),
        save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {},
        fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {},
    stroke() {}, moveTo() {}, lineTo() {}, closePath() {}, clearRect() {}, drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray(0), width: 0, height: 0 }),
  };
}

function makeSink(id) {
  const classes = new Set();
  return {
    width: 0,
    height: 0,
    getContext: () => makeNoopContext(),
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    hidden: false,
    style: {},
    dataset: {},
    listeners: {},
    attrs: {},
    classes,
    classList: {
      toggle(name, on) {
        if (on === undefined) return classes.has(name);
        if (on) classes.add(name); else classes.delete(name);
        return on;
      },
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    addEventListener(type, handler) { this.listeners[type] = handler; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    remove() {},
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

/** Oluşturulan her tuvalin dolgu renkleri (2D haritanın ne çizdiği ölçülür). */
let canvasLog = [];

function installRecordingCanvases(img) {
  const base = globalThis.document;
  canvasLog = [];
  globalThis.document = {
    ...base,
    createElement: (tag) => {
      if (tag !== "canvas") return base.createElement(tag);
      const record = { width: 0, height: 0, fills: [], rects: [], strokes: [], texts: [] };
      let path = [];
      const ctx = {
        font: "", fillStyle: "", strokeStyle: "", lineWidth: 1,
        textAlign: "", textBaseline: "", shadowColor: "", shadowBlur: 0,
        measureText: (text) => ({ width: String(text ?? "").length * 8 }),
        save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
        setLineDash() {},
        fillRect(x, y, w, h) { record.rects.push([x, y, w, h]); },
        strokeRect() {}, fillText(text) { record.texts.push(String(text ?? "")); },
        beginPath() { path = []; },
        moveTo(x, y) { path.push([x, y]); },
        lineTo(x, y) { path.push([x, y]); },
        stroke() {
          record.strokes.push({ style: record.strokeStyle || "", width: ctx.lineWidth, points: path.slice() });
          path = [];
        },
        arc() {}, fill() {}, closePath() {},
        clearRect() {}, drawImage() {},
        getImageData: () => ({ data: img.data, width: img.width, height: img.height }),
      };
      Object.defineProperty(ctx, "fillStyle", {
        get: () => record.fillStyle || "",
        set: (value) => {
          record.fillStyle = value;
          record.fills.push(value);
        },
      });
      Object.defineProperty(ctx, "strokeStyle", {
        get: () => record.strokeStyle || "",
        set: (value) => { record.strokeStyle = value; },
      });
      const canvas = {
        style: {},
        getContext: () => ctx,
        records: record,
      };
      Object.defineProperty(canvas, "width", {
        get: () => record.width,
        set: (v) => { record.width = v; },
      });
      Object.defineProperty(canvas, "height", {
        get: () => record.height,
        set: (v) => { record.height = v; },
      });
      canvasLog.push(canvas);
      return canvas;
    },
  };
}

let panel = null;
let nodes = null;
let image = null;

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
const panelModule = await preloadUnifiedPanel();

beforeEach(async () => {
  installDomStubs();
  const base = globalThis.document;
  nodes = new Map();
  const sink = (id) => {
    if (!nodes.has(id)) nodes.set(id, makeSink(id));
    return nodes.get(id);
  };
  globalThis.document = {
    ...base,
    getElementById: (id) => (WRITABLE_IDS.has(id) ? sink(id) : null),
    body: { dataset: {} },
    documentElement: { dataset: {} },
  };
  image = syntheticImage();
  installRecordingCanvases(image);
  makeHybridStage({ width: 960, height: 540 });
  panel = panel || panelModule;
  setSupportHeatView(false);
  setSupportHeatOpacity(SUPPORT_HEAT_OPACITY_DEFAULT);
});

afterEach(() => {
  flushFrames(4, performance.now() + 5000);
  clearHybridStage();
  restoreDomStubs();
  setSupportHeatView(false);
  setSupportHeatOpacity(SUPPORT_HEAT_OPACITY_DEFAULT);
  image = null;
  canvasLog = [];
});

/** Onaltılık `rgb()` dolgu dizisi → 2D haritada çizilen hücre renkleri. */
function plottedColors(result) {
  const cells = result.fusionGrid?.length ? result.fusionGrid : result.imageGrid;
  const gridRes = result.imageStats?.gridRes || result.gridRes;
  const { res, values, filled, support } = densifyGrid(cells, gridRes);
  const range = result.displayRange || 500;
  const out = [];
  for (let gy = 0; gy < res; gy += 1) {
    for (let gx = 0; gx < res; gx += 1) {
      const i = gy * res + gx;
      if (filled[i] !== 1) continue;
      out.push({ value: values[i], ratio: support[i] });
    }
  }
  return { cells: out, range };
}

function rgbLine([r, g, b]) {
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

/**
 * Sahne içi yüzey künyesinin çizilen satırları (GERÇEK plaka tuvalleri).
 * Künye `makeSurfaceBadge` ile tuvale yazılır; kayıt tutan tuval taklidi
 * `fillText` metinlerini burada toplar.
 */
function surfaceBadgeCanvases() {
  return canvasLog.filter((c) => c.records.texts.some((text) => text.includes("Manyetik yüzey")));
}

function surfaceBadgeTexts() {
  return surfaceBadgeCanvases().map((c) => c.records.texts.join("\n"));
}

/** Sahnede kaç yüzey künyesi plakası var (aç/kapada eskiyen plaka kalmamalı). */
function surfaceBadgeCount(scene) {
  let count = 0;
  scene.traverse((obj) => { if (obj.userData?.surfaceBadge) count += 1; });
  return count;
}

/** Isı görünümünün zirve işaretleri (yüzeyin çocuğu olan tek `Points`). */
function peakMarkersOf(scene) {
  return scene.getObjectByName(SUPPORT_PEAKS_GROUP) || null;
}

/** Ölçülen desteği EN YÜKSEK olan hücrelerin x/z anahtarları (yüzey vertex'leri). */
function maxSupportKeys(surface) {
  const data = surface.userData.surfaceView;
  const pos = surface.geometry.attributes.position;
  const keys = new Set();
  for (let i = 0; i < data.res * data.res; i += 1) {
    if (data.filled[i] !== 1) continue;
    if (!(data.support[i] >= 1 - 1e-9)) continue;
    keys.add(`${pos.getX(i)},${pos.getZ(i)}`);
  }
  return keys;
}

// ── 3. Kaynak deseni: 2D haritanın ne çizdiği ──────────────────

describe("destek ısı görünümü — kaynak deseni (2D harita)", () => {
  const cells = [
    { gx: 0, gy: 0, nT: 40, pixelCount: 12 },                                      // görüntü → işaretsiz
    { gx: 1, gy: 0, nT: 40, sources: ["csv"], csvCount: 3 },                        // yalnız CSV
    { gx: 0, gy: 1, nT: 40, sources: ["image", "csv"], csvCount: 2, imageCount: 5 }, // füzyon
  ];

  it("kaynağı ÇİZGİ deseniyle yazar; çizgiler hücre sınırında kalır", () => {
    const canvas = createUnified2DMap(cells, [], 320, 320, 500, null, {
      gridRes: 2,
      view: SUPPORT_VIEW_SUPPORT,
    });
    const hatches = canvas.records.strokes.filter((s) => s.style === SOURCE_HATCH_COLOR);
    // Beklenen segmentler AYNI kaynaktan (`sourceHatchSegments`): yalnız CSV 1,
    // görüntü+CSV 2, yalnız görüntü 0 → toplam 3 çizgi.
    const step = 160;
    const expected = [
      ...sourceHatchSegments(CELL_SOURCE_CSV, step, 0, step),
      ...sourceHatchSegments(CELL_SOURCE_FUSION, 0, step, step),
    ];
    expect(hatches.map((s) => s.points)).toEqual(expected);
    expect(hatches.every((s) => s.width === SOURCE_HATCH_LINE_WIDTH)).toBe(true);
    // Görüntü hücresi (sol üst) işaretsiz: desen oraya dokunmaz.
    expect(hatches.some((s) => s.points.some(([x, y]) => x < step && y < step))).toBe(false);
  });

  it("manyetik görünümde desen ÇİZİLMEZ (renk orada nT'yi okutur)", () => {
    const canvas = createUnified2DMap(cells, [], 320, 320, 500, null, {
      gridRes: 2,
      view: SUPPORT_VIEW_MAGNETIC,
    });
    expect(canvas.records.strokes.filter((s) => s.style === SOURCE_HATCH_COLOR)).toHaveLength(0);
  });

  it("künye kaynak dökümünü okur (desen satırı kutuya girer)", () => {
    const plain = createUnified2DMap(cells, [], 320, 320, 500, null, {
      gridRes: 2,
      view: SUPPORT_VIEW_SUPPORT,
      supportSummary: { min: 1, max: 9, missing: 0 },
    });
    const withSources = createUnified2DMap(cells, [], 320, 320, 500, null, {
      gridRes: 2,
      view: SUPPORT_VIEW_SUPPORT,
      supportSummary: { min: 1, max: 9, missing: 0 },
      sourceSummary: { count: 3, image: 1, csv: 1, both: 1, unknown: 0 },
    });
    const legendOf = (canvas) => canvas.records.rects[canvas.records.rects.length - 1];
    // Kaynak satırı künyeye eklenir: kutu metne göre YÜKSELİR (tek satır fazla).
    expect(legendOf(withSources)[3]).toBeGreaterThan(legendOf(plain)[3]);
  });
});

describe("destek ısı görünümü — üretim yolu (analiz + panel düğmesi)", () => {
  it("düğme 2D haritayı ve 3B yüzeyi birlikte değiştirir; kamera/kadraj kıpırdamaz", async () => {
    const stage = makeHybridStage({ width: 960, height: 540 });
    const result = await runUnifiedAnalysis({
      image,
      csvPoints: [],
      options: { scene: stage.scene, frameWidthM: 30, frameLengthM: 30, poolSizeM: 30 },
    });
    panel.showResults(result);

    // Bağlayıcı gerçek düğme yolundan tetiklenir (taklit tıklama değil).
    panel.bindUnifiedPanel();
    const heatBtn = nodes.get("unified-support-heat-toggle");
    const note = nodes.get("unified-support-heat-note");
    expect(heatBtn?.listeners.click).toBeTypeOf("function");
    expect(heatBtn.textContent).toBe("🔆 Isı: manyetik");
    expect(note.textContent).toContain("Isı görünümü kapalı");

    const surface = (() => {
      let found = null;
      stage.scene.traverse((obj) => { if (!found && obj.userData?.surfaceView) found = obj; });
      return found;
    })();
    expect(surface).toBeTruthy();

    // ZİRVE İŞARETLERİ analizde kurulur ama manyetik görünümde GİZLİDİR
    // (ısı açıkken anlamlı: rengi desteği kodlar).
    const peaks = peakMarkersOf(stage.scene);
    expect(peaks).toBeTruthy();
    expect(peaks.parent).toBe(surface);
    expect(peaks.visible).toBe(false);
    const positions = Float32Array.from(surface.geometry.attributes.position.array);
    const camera = stage.camera.position.clone();
    const box = contentBoxForWorld(stage.scene, "hybrid");

    // Isı görünümüne geç: 2D harita bu çağrıda yeniden çizilir.
    canvasLog = [];
    heatBtn.listeners.click();
    flushFrames(4, performance.now() + 5000);

    expect(heatBtn.textContent).toBe("🔆 Isı: destek");
    expect(heatBtn.attrs["aria-pressed"]).toBe("true");
    expect(heatBtn.classes.has("accent")).toBe(true);
    expect(note.textContent).toContain("Isı görünümü açık");
    expect(note.textContent).toContain("ÖLÇÜLEN desteği");
    // Isı KATMAN olduğunu ve kapatınca tabanın geri geldiğini söyler.
    expect(note.textContent).toContain("Katman manyetik yüzeyin üzerinde durur");
    expect(note.textContent).toContain("manyetik görünüm birebir geri gelir");

    // SAHNE İÇİ KÜNYE: ısı açıkken ÖLÇÜLEN destek aralığını yazar — operatör
    // paneli okumadan "bu renk kaç ölçüm?" sorusunu yanıtlar. Plaka AYNI
    // geçişte tazelenir ve sahnede tek kalır (eskiyen plaka bırakılmaz).
    const heatCanvas = surfaceBadgeCanvases().pop();
    expect(heatCanvas).toBeTruthy();
    const heatBadge = heatCanvas.records.texts.join("\n");
    expect(heatBadge).toContain(supportScaleText(result.supportSummary));
    expect(heatBadge).toMatch(/🔆 ısı: destek/);
    expect(surfaceBadgeCount(stage.scene)).toBe(1);

    // ZİRVE VURGUSU: ölçülen desteği maksimum olan hücreler ışıkla işaretlenir
    // (eşik uydurulmaz: oran === 1) ve ısı görünümüyle birlikte görünür olur.
    const expectedPeaks = maxSupportKeys(surface);
    expect(peaks.visible).toBe(true);
    const peakPos = peaks.geometry.attributes.position;
    expect(peakPos.count).toBe(expectedPeaks.size);
    expect(expectedPeaks.size).toBeGreaterThan(0);
    for (let k = 0; k < peakPos.count; k += 1) {
      expect(expectedPeaks.has(`${peakPos.getX(k)},${peakPos.getZ(k)}`)).toBe(true);
    }

    // RENK ANAHTARI: şerit yüzeyin KENDİ rampasından örneklenir (ayrı renk
    // listesi yok) ve iki uçta ÖLÇÜLEN değerler yazılır.
    expect(heatCanvas.records.fills).toContain(rgbLine(supportHeatColor(0)));
    expect(heatCanvas.records.fills).toContain(rgbLine(supportHeatColor(1)));
    expect(heatCanvas.records.texts).toContain(String(result.supportSummary.min));
    expect(heatCanvas.records.texts).toContain(String(result.supportSummary.max));

    // 3B: TABAN yüzey SAF manyetik kaldı; ısı AYRI katmanda göründü.
    const data = surface.userData.surfaceView;
    const colors = surface.geometry.attributes.color.array;
    const filledIndex = [...data.filled].indexOf(1);
    const baseColor = [colors[filledIndex * 3], colors[filledIndex * 3 + 1], colors[filledIndex * 3 + 2]];
    // Kapanış karşılaştırması için TABANIN anlık kopyası (dizi canlı referans).
    const baseColorsBefore = Float32Array.from(colors);
    expect(baseColor)
      .toEqual(magneticCellColor(data.values[filledIndex], data.range).map((c) => expect.closeTo(c, 6)));
    const heatLayer = surface.getObjectByName(SUPPORT_HEAT_LAYER);
    expect(heatLayer).toBeTruthy();
    expect(heatLayer.visible).toBe(true);
    const heatColors = heatLayer.geometry.attributes.color.array;
    const expectedHeat = supportHeatColor(data.support[filledIndex]);
    expect([heatColors[filledIndex * 3], heatColors[filledIndex * 3 + 1], heatColors[filledIndex * 3 + 2]])
      .toEqual(expectedHeat.map((c) => expect.closeTo(c, 6)));
    expect(Array.from(surface.geometry.attributes.position.array)).toEqual(Array.from(positions));
    expect(stage.camera.position.equals(camera)).toBe(true);
    expect(contentBoxForWorld(stage.scene, "hybrid").equals(box)).toBe(true);

    // 2D harita: TABAN manyetik geçişi, sonra ÜSTÜNE ısı geçişi (taban değişmez).
    const mapCanvas = canvasLog.filter((c) => c.records.width === 320 && c.records.height === 320).pop();
    expect(mapCanvas).toBeTruthy();
    const { cells, range } = plottedColors(result);
    expect(cells.length).toBeGreaterThan(0);
    const magnetic = cells.map((cell) => rgbLine(mapCellColor(SUPPORT_VIEW_MAGNETIC, { has: true, ...cell }, range)));
    const expected = cells.map((cell) => rgbLine(mapCellColor(SUPPORT_VIEW_SUPPORT, { has: true, ...cell }, range)));
    const basePass = mapCanvas.records.fills.slice(1, 1 + cells.length);
    const heatPass = mapCanvas.records.fills.slice(1 + cells.length, 1 + 2 * cells.length);
    expect(basePass).toEqual(magnetic);
    expect(heatPass).toEqual(expected);
    expect(heatPass).not.toEqual(magnetic);

    // KAYNAK: CSV yok → bütün hücreler görüntüden; desen çizilmez ve not bunu
    // uydurmadan söyler (harita hücreleri görüntü kaynaklı).
    expect(result.sourceSummary).toMatchObject({ csv: 0, both: 0, unknown: 0 });
    expect(result.sourceSummary.image).toBe(result.sourceSummary.count);
    expect(result.sourceSummary.count).toBe(cells.length);
    expect(note.textContent).toContain("Haritada kaynak:");
    expect(note.textContent).toContain(`${result.sourceSummary.count} görüntü`);
    expect(mapCanvas.records.strokes.filter((s) => s.style === SOURCE_HATCH_COLOR)).toHaveLength(0);

    // Künye kutusu ÖLÇÜLEN metne göre genişler: desteği okunamayan görünümün
    // uzun satırı ("destek ölçülemedi (ölçüm sayısı yok)") 120 px kutuda taşardı.
    // Künye desteği KENDİ hücrelerinden ölçer: desteği okunamayan hücre
    // "destek ölçülemedi (ölçüm sayısı yok)" satırını üretir.
    const longLegend = createUnified2DMap(
      [{ gx: 0, gy: 0, nT: 10 }],
      [],
      320,
      320,
      500,
      null,
      { gridRes: 2, view: SUPPORT_VIEW_SUPPORT },
    );
    const legendRect = longLegend.records.rects[longLegend.records.rects.length - 1];
    expect(legendRect[2]).toBeGreaterThan(120);
    expect(legendRect[3]).toBeGreaterThanOrEqual(58);

    // Geri dönüş: ısı katmanı gizlenir; TABAN renkleri hiç yazılmadığı için
    // manyetik görünüm birebir ortaya çıkar (yeniden boyama yok).
    canvasLog = [];
    heatBtn.listeners.click();
    flushFrames(4, performance.now() + 5000);
    expect(heatBtn.textContent).toBe("🔆 Isı: manyetik");
    expect(heatLayer.visible).toBe(false);
    expect(Array.from(surface.geometry.attributes.color.array)).toEqual(Array.from(baseColorsBefore));
    // Künye ısı satırını bırakmaz: renk yine nT'yi okutuyor, destek iddiası
    // yazılmaz (kapalı görünümde satır ÜRETİLMEZ).
    const backBadge = surfaceBadgeTexts().pop() || "";
    expect(backBadge).not.toContain("ısı:");
    expect(surfaceBadgeCount(stage.scene)).toBe(1);
    // Zirve vurgusu ısıyla birlikte kapanır, işaretler SİLİNMEZ (yeniden
    // açınca aynı noktalar geri gelir).
    expect(peakMarkersOf(stage.scene)).toBe(peaks);
    expect(peaks.visible).toBe(false);
    expect(peaks.geometry.attributes.position.count).toBe(expectedPeaks.size);
    const backCanvas = canvasLog.filter((c) => c.records.width === 320 && c.records.height === 320).pop();
    const backDrawn = backCanvas.records.fills.slice(1, 1 + cells.length);
    const expectedMagnetic = cells.map((cell) => rgbLine(mapCellColor(SUPPORT_VIEW_MAGNETIC, { has: true, ...cell }, range)));
    expect(backDrawn).toEqual(expectedMagnetic);
    // Kapanışta ısı geçişi YOK: ikinci hücre dizisi ısı renkleriyle başlamaz.
    expect(backCanvas.records.fills.slice(1 + cells.length, 1 + 2 * cells.length)).not.toEqual(expected);
    expect(stage.camera.position.equals(camera)).toBe(true);
  });

  it("analiz ısı görünümü açıkken başlarsa zirve işaretleri görünür doğar", async () => {
    setSupportHeatView(true);
    const stage = makeHybridStage({ width: 960, height: 540 });
    const result = await runUnifiedAnalysis({
      image,
      csvPoints: [],
      options: { scene: stage.scene, frameWidthM: 30, frameLengthM: 30, poolSizeM: 30 },
    });
    expect(result.supportSummary.max).toBeGreaterThan(0);
    const surface = (() => {
      let found = null;
      stage.scene.traverse((obj) => { if (!found && obj.userData?.surfaceView) found = obj; });
      return found;
    })();
    const peaks = peakMarkersOf(stage.scene);
    const heatLayer = surface.getObjectByName(SUPPORT_HEAT_LAYER);
    expect(heatLayer).toBeTruthy();
    expect(heatLayer.visible).toBe(true);
    expect(peaks).toBeTruthy();
    expect(peaks.parent).toBe(surface);
    expect(peaks.visible).toBe(true);
    expect(peaks.geometry.attributes.position.count).toBe(maxSupportKeys(surface).size);
  });

  it("CSV katkılı hücreler haritada DESENLE, notta SAYIYLA okunur (gerçek analiz)", async () => {
    const stage = makeHybridStage({ width: 960, height: 540 });
    // Kimlik hizalaması: CSV noktaları görüntü grid'iyle AYNI 0..1 uzayında —
    // böylece füzyon hücreleri gerçekten CSV katkısı taşır.
    const aligner = {
      transform: { a: 1, b: 0, tx: 0, ty: 0 },
      csvToImage: (x, y) => ({ x, y }),
      imageToCsv: (x, y) => ({ x, y }),
      transformImageGrid: (grid) => grid.map((c) => ({ ...c, csvX: c.x, csvY: c.y })),
    };
    const csvPoints = [];
    for (let i = 0; i < 12; i += 1) {
      for (let j = 0; j < 12; j += 1) {
        csvPoints.push({ x: 0.05 + i * 0.08, y: 0.05 + j * 0.08, magnetic: (i % 2 === 0 ? 1 : -1) * 120 });
      }
    }

    const result = await runUnifiedAnalysis({
      image,
      csvPoints,
      options: {
        scene: stage.scene,
        frameWidthM: 30,
        frameLengthM: 30,
        poolSizeM: 30,
        manualAligner: aligner,
        // Görüntü + veri birlikte: 3B yüzey FÜZYON hücreleridir (harita ile
        // aynı hücreler) — iki ayrı kabartma/eşleme çizilmez.
        elicExtent: { widthM: 30, lengthM: 30 },
      },
    });
    panel.showResults(result);
    panel.bindUnifiedPanel();
    const heatBtn = nodes.get("unified-support-heat-toggle");
    const note = nodes.get("unified-support-heat-note");

    canvasLog = [];
    heatBtn.listeners.click();
    flushFrames(4, performance.now() + 5000);

    // Kaynak dökümü ÖLÇÜMDEN gelir: bu analizde CSV katkılı hücre vardır.
    expect(result.sourceSummary.csv + result.sourceSummary.both).toBeGreaterThan(0);
    expect(note.textContent).toContain("Haritada kaynak:");
    expect(note.textContent).toContain("CSV");
    expect(note.textContent).toContain(`${result.sourceSummary.both} görüntü+CSV`);

    const mapCanvas = canvasLog.filter((c) => c.records.width === 320 && c.records.height === 320).pop();
    expect(mapCanvas).toBeTruthy();
    const hatches = mapCanvas.records.strokes.filter((s) => s.style === SOURCE_HATCH_COLOR);

    // Beklenen desen HARİTANIN çizdiği hücrelerden türetilir (`densifyGrid` →
    // `sourceHatchSegments`): işaret yalnız CSV katkılı hücrelere konur.
    // Panel haritanın hücrelerini TEK alandan çizer (`result.mapCells`).
    const mapCells = result.mapCells;
    expect(mapCells).toBe(result.fusionGrid);
    expect(result.sourceSummary.count).toBe(mapCells.length);
    const gridRes = result.imageStats?.gridRes || result.gridRes;
    const { res, filled, sources } = densifyGrid(mapCells, gridRes);

    // KÜNYE ↔ HARİTA ↔ 3B YÜZEY: görüntü + veri birlikteyken ÜÇÜ de aynı
    // füzyon hücrelerini okur (tek ızgara, tek ölçüm).
    const mapSupport = supportSummary(mapCells);
    const surfaceSupport = result.supportSummary;
    expect(result.surfaceSource).toBe("fusion");
    expect(result.surfaceNote).toContain("görüntü + veri füzyonu");
    expect(surfaceSupport).toEqual(mapSupport);
    expect(surfaceSupport).toEqual(supportSummary(result.fusionGrid));
    expect(mapCanvas.records.texts.join("\n"))
      .toContain(`destek ${mapSupport.min}–${mapSupport.max} ölçüm`);
    expect(note.textContent)
      .toContain(`3B yüzey destek ${surfaceSupport.min}–${surfaceSupport.max} ölçüm`);
    // SAHNE İÇİ KÜNYE çizilen yüzeyin ölçümünü yazar: ikisi aynı sayıdır.
    const badgeText = surfaceBadgeTexts().pop() || "";
    expect(badgeText).toContain(`ısı: destek ${surfaceSupport.min}–${surfaceSupport.max} ölçüm`);

    // TEK YÜZEY: ELIC yüzeyi AYRICA çizilmez (üst üste iki kabartma olmaz) ve
    // füzyon yüzeyinin vertex'leri haritanın hücre merkezleridir.
    let elicSurfaces = 0;
    let surfaceObj = null;
    stage.scene.traverse((obj) => {
      if (obj.name === "elicFrameSurface") elicSurfaces += 1;
      if (!surfaceObj && obj.userData?.surfaceView) surfaceObj = obj;
    });
    expect(elicSurfaces).toBe(0);
    expect(surfaceObj?.name).toBe("unifiedMagneticSurface");
    const view = surfaceObj.userData.surfaceView;
    expect(view.res).toBe(result.imageStats.gridRes);
    expect(view.filled.reduce((sum, v) => sum + v, 0)).toBe(result.mapCells.length);
    const positions = surfaceObj.geometry.attributes.position.array;
    for (const cell of result.mapCells) {
      expect(cell.x).toBeCloseTo((cell.gx + 0.5) / view.res, 12);
      const v = (cell.gy * view.res + cell.gx) * 3;
      expect(positions[v]).toBeCloseTo((cell.x - 0.5) * result.frameWidthM, 6);
      expect(positions[v + 2]).toBeCloseTo((cell.y - 0.5) * result.frameLengthM, 6);
    }
    const step = 320 / res;
    const expected = [];
    let imageOnly = 0;
    for (let gy = 0; gy < res; gy += 1) {
      for (let gx = 0; gx < res; gx += 1) {
        const i = gy * res + gx;
        if (filled[i] !== 1) continue;
        if (sources[i] === CELL_SOURCE_IMAGE) imageOnly += 1;
        expected.push(...sourceHatchSegments(sources[i], gx * step, gy * step, step));
      }
    }
    expect(imageOnly).toBeGreaterThan(0);
    expect(expected.length).toBeGreaterThan(0);
    expect(hatches.map((s) => s.points)).toEqual(expected);
    // Yalnız görüntü hücreleri desen ALMAZ: işaret yalnız CSV katkılı hücrede.
    const hatchCells = new Set(hatches.map((s) => `${Math.floor(s.points[0][0] / step)},${Math.floor(s.points[0][1] / step)}`));
    const marked = [...sources].filter((m, i) => filled[i] === 1 && (m & CELL_SOURCE_CSV) > 0).length;
    expect(hatchCells.size).toBe(marked);
    expect(hatchCells.size).toBeLessThan(res * res);
  });

  it("saydamlık kaydırıcısı yalnız ısı katmanını inceltir; taban/kadraj/kamera/harita değişmez", async () => {
    const stage = makeHybridStage({ width: 960, height: 540 });
    const result = await runUnifiedAnalysis({
      image,
      csvPoints: [],
      options: { scene: stage.scene, frameWidthM: 30, frameLengthM: 30, poolSizeM: 30 },
    });
    panel.showResults(result);
    panel.bindUnifiedPanel();

    const heatBtn = nodes.get("unified-support-heat-toggle");
    const slider = nodes.get("unified-heat-opacity");
    const sliderValue = nodes.get("unified-heat-opacity-value");
    const note = nodes.get("unified-support-heat-note");
    expect(slider?.listeners.input).toBeTypeOf("function");
    // Kaydırıcı ısı KAPALIYKEN devre dışı: yazdığı değer o anda görünmezdi.
    expect(slider.disabled).toBe(true);
    expect(sliderValue.textContent).toBe("%60");
    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);

    heatBtn.listeners.click();
    flushFrames(4, performance.now() + 5000);
    expect(slider.disabled).toBe(false);

    const surface = (() => {
      let found = null;
      stage.scene.traverse((obj) => { if (!found && obj.userData?.surfaceView) found = obj; });
      return found;
    })();
    const layer = stage.scene.getObjectByName(SUPPORT_HEAT_LAYER);
    expect(layer).toBeTruthy();
    expect(layer.material.opacity).toBeCloseTo(SUPPORT_HEAT_OPACITY_DEFAULT, 6);

    // Isı geçişi taban renklerine dokunmadı: karşılaştırma TABANIN anlık kopyasıyla.
    const baseColors = Float32Array.from(surface.geometry.attributes.color.array);
    const positions = Float32Array.from(surface.geometry.attributes.position.array);
    const positionAttr = surface.geometry.attributes.position;
    const camera = stage.camera.position.clone();
    const box = contentBoxForWorld(stage.scene, "hybrid");
    canvasLog = [];

    // GERÇEK kaydırıcı olayı (panel bağlayıcısı): %60 → %25.
    slider.listeners.input({ target: { value: "25" } });
    flushFrames(4, performance.now() + 5000);

    expect(layer.material.opacity).toBeCloseTo(0.25, 6);
    expect(getSupportHeatOpacity()).toBeCloseTo(0.25, 6);
    expect(sliderValue.textContent).toBe("%25");
    expect(slider.value).toBe("25");
    expect(note.textContent).toContain("Katman %25 saydam");
    expect(note.textContent).toContain("manyetik kabartma alttan okunur");
    // KAYIT (tek yazma yolu): kaydırıcı tercihi arayüz belleğine yazar.
    expect(readUiMemory().hybridHeatOpacity).toBeCloseTo(0.25, 6);

    // TABAN manyetik yüzey, geometri, kadraj ve kamera AYNI.
    expect(Array.from(surface.geometry.attributes.color.array)).toEqual(Array.from(baseColors));
    expect(Array.from(surface.geometry.attributes.position.array)).toEqual(Array.from(positions));
    expect(surface.geometry.attributes.position).toBe(positionAttr);
    expect(stage.camera.position.equals(camera)).toBe(true);
    expect(contentBoxForWorld(stage.scene, "hybrid").equals(box)).toBe(true);
    // Isı hâlâ açık; görünürlük değişmedi.
    expect(layer.visible).toBe(true);
    expect(heatBtn.textContent).toBe("🔆 Isı: destek");
    // 2D harita yeniden ÇİZİLMEDİ (saydamlık haritayı ilgilendirmez) ve analiz
    // TEKRAR KOŞMADI (yeni 320×320 tuval yok).
    expect(canvasLog.filter((c) => c.records.width === 320 && c.records.height === 320)).toHaveLength(0);

    // TAVAN: %100 katman tam opaktır ve not saydamlık iddiası yazmaz.
    slider.listeners.input({ target: { value: "100" } });
    expect(layer.material.opacity).toBe(SUPPORT_HEAT_OPACITY_MAX);
    expect(note.textContent).not.toContain("saydam");
    // TABAN: %100 opak katman bile taban renklerini yazmaz.
    expect(Array.from(surface.geometry.attributes.color.array)).toEqual(Array.from(baseColors));

    // Isı kapanınca kaydırıcı yine devre dışı; tercih KAYITLI kalır.
    heatBtn.listeners.click();
    expect(layer.visible).toBe(false);
    expect(slider.disabled).toBe(true);
    expect(sliderValue.textContent).toBe("%100");
    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_MAX);

    // Isı yeniden açılınca kayıtlı saydamlık uygulanır (varsayılana dönmez).
    heatBtn.listeners.click();
    expect(layer.material.opacity).toBe(SUPPORT_HEAT_OPACITY_MAX);
    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_MAX);
    expect(SUPPORT_HEAT_OPACITY_MIN).toBeLessThan(SUPPORT_HEAT_OPACITY_DEFAULT);

    // Arayüz belleği sıfırlanınca canlı saydamlık da varsayılana döner ve kayıt
    // YENİDEN YAZILMAZ (SİSTEM → Arayüz düğmesiyle aynı kural).
    clearUiMemory();
    panel.resetHeatOpacityToDefault();
    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(sliderValue.textContent).toBe("%60");
    expect(readUiMemory().hybridHeatOpacity).toBe(null);
  });
});
