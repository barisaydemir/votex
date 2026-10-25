import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { runUnifiedAnalysis } from "../unifiedAnalysis.js";
import { buildDataGrid, dataPointBounds } from "../dataGrid.js";
import { SURFACE_RISE_M } from "../gridRender.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "./helpers/headlessScene.js";
import { installPixelCanvas, syntheticImage } from "./helpers/syntheticElicImage.js";

/**
 * dataGridAnalysis.test.js — VERİ-YERLİSİ ANALİZİN ÜRETİM YOLU.
 *
 * Görüntü olmadan (cihaz akışı / CSV) ölçüm noktaları analizi besler. Ölçülen
 * sözleşme:
 *   1. `runUnifiedAnalysis` veri modunu kurar (`dataSource:'data'`, `analysisMode:'data'`),
 *      ızgara çözünürlüğü ölçüm sıklığından gelir ve SONUÇTA taşınır.
 *   2. 2D haritaya giden hücreler = yüzeye giden hücreler = kaynak dökümündeki
 *      `data` sayısı (tek kaynak; kopya ızgara yok).
 *   3. 3B yüzey vertex'i HÜCRE MERKEZİNE düşer: yapı merkezi ile yüzey aynı
 *      çerçevededir (görüntü yolundaki eşitliğin veri karşılığı).
 *   4. Delikler delik kalır (vertex yüksekliği 0, `filled` 0) — uydurma değer yok.
 *   5. Veri çerçeveden küçükse ORTALANIR (3B'de de gerilmez).
 */

/** 10 × 10 m saha, 0,5 m aralık; merkezde güçlü pozitif anomali. */
function anomalyPoints({ centerValue = 240, background = 20, span = 10, step = 0.5 } = {}) {
  const points = [];
  for (let y = 0; y <= span + 1e-9; y += step) {
    for (let x = 0; x <= span + 1e-9; x += step) {
      const distance = Math.hypot(x - span / 2, y - span / 2);
      points.push({ x, y, magnetic: distance < 1.2 ? centerValue : background });
    }
  }
  return points;
}

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  flushFrames(4, performance.now() + 5000);
  clearHybridStage();
  restoreDomStubs();
});

async function analyseData({ points = anomalyPoints(), frameWidthM = 10, frameLengthM = 10 } = {}) {
  const stage = makeHybridStage({ width: 960, height: 540 });
  const result = await runUnifiedAnalysis({
    image: null,
    dataPoints: points,
    options: {
      scene: stage.scene,
      frameWidthM,
      frameLengthM,
      poolSizeM: 30,
      sensitivityPercent: 60,
    },
  });
  return { stage, result, points };
}

describe("veri-yerlisi analiz — üretim yolu", () => {
  it("görüntü olmadan analiz koşar; ızgara çözünürlüğü veriden gelir", async () => {
    const { result } = await analyseData();
    const preview = buildDataGrid({ points: anomalyPoints(), frame: { widthM: 10, lengthM: 10 } });

    expect(result.dataSource).toBe("data");
    expect(result.analysisMode).toBe("data");
    expect(result.sourceMask).toBeNull();
    // Resim işlemeye ait çıktı veri modunda İDDİA EDİLMEZ.
    expect(result.edgeAnalysis).toBeNull();
    expect(result.gridRes).toBe(preview.gridRes);
    expect(result.dataStats.points).toBe(preview.stats.points);
    expect(result.dataStats.filled).toBe(preview.stats.filled);
    expect(result.dataStats.outside).toBe(0);
  });

  it("2D harita hücreleri = 3B yüzey hücreleri = kaynak dökümü", async () => {
    const { stage, result } = await analyseData();
    const surface = stage.scene.getObjectByName("unifiedMagneticSurface");
    expect(surface).toBeTruthy();
    const view = surface.userData.surfaceView;

    expect(result.mapCells.length).toBe(result.dataStats.filled);
    expect(view.res).toBe(result.gridRes);
    expect(view.filled.reduce((sum, v) => sum + v, 0)).toBe(result.mapCells.length);
    // Kaynak dökümü AYNI hücrelerden: hepsi ölçüm verisi.
    expect(result.sourceSummary.data).toBe(result.mapCells.length);
    expect(result.sourceSummary.image).toBe(0);
    expect(result.sourceSummary.csv).toBe(0);
    expect(result.sourceSummary.both).toBe(0);
    // Künye "hangi yüzey" sorusunu veriden yanıtlar.
    expect(result.surfaceSource).toBe("data");
    expect(result.surfaceLabel.source).toBe("data");
    expect(result.surfaceLabel.filled).toBe(result.mapCells.length);
    expect(result.surfaceNote).toContain("dolu hücre");
  });

  it("yüzey vertex'i hücre MERKEZİNDE; yükseklik ölçülen değerden", async () => {
    const { stage, result } = await analyseData();
    const surface = stage.scene.getObjectByName("unifiedMagneticSurface");
    const view = surface.userData.surfaceView;
    const geometry = surface.geometry;
    const positions = geometry.attributes.position.array;

    const frameW = result.frameWidthM;
    const frameL = result.frameLengthM;
    const res = result.gridRes;
    const stepW = frameW / res;
    const stepL = frameL / res;

    // Veri hücresi: vertex konumu = (hücre merkezi − 0.5) × çerçeve.
    for (const cell of result.mapCells.slice(0, 40)) {
      const index = cell.gy * res + cell.gx;
      const v = index * 3;
      expect(positions[v]).toBeCloseTo((cell.x - 0.5) * frameW);
      expect(positions[v + 2]).toBeCloseTo((cell.y - 0.5) * frameL);
      // Yükseklik: -magnetic × (SURFACE_RISE_M / gösterim aralığı).
      expect(positions[v + 1]).toBeCloseTo(-cell.magnetic * (SURFACE_RISE_M / view.range));
      expect((cell.gx + 0.5) * stepW).toBeGreaterThan(0);
      expect((cell.gy + 0.5) * stepL).toBeGreaterThan(0);
    }
  });

  it("delikler delik kalır: ölçümsüz vertex 0, filled 0", async () => {
    // Yalnız sol-alt 4 × 4 m ölçülmüş; 10 m çerçevenin geri kalanı boş.
    const points = [];
    for (let y = 3; y <= 7; y += 0.5) {
      for (let x = 3; x <= 7; x += 0.5) points.push({ x, y, magnetic: 40 });
    }
    const { stage, result } = await analyseData({ points });
    const view = stage.scene.getObjectByName("unifiedMagneticSurface").userData.surfaceView;

    expect(result.dataStats.fillRatio).toBeLessThan(0.5);
    const holes = view.filled.reduce((sum, filled, i) => {
      if (filled === 0) {
        expect(view.values[i]).toBeNaN();
        return sum + 1;
      }
      return sum;
    }, 0);
    expect(holes).toBe(view.filled.length - result.mapCells.length);
    expect(holes).toBeGreaterThan(0);
  });

  it("veri çerçeveden küçükse ORTALANIR; yapı tespiti merkezde", async () => {
    const { result } = await analyseData();
    // 10 m veri + 10 m çerçeve → hücreler çerçevenin tamamına yayılır.
    const xs = result.mapCells.map((c) => c.x);
    expect(Math.min(...xs)).toBeLessThan(0.1);
    expect(Math.max(...xs)).toBeGreaterThan(0.9);

    // Anomali merkezde: tespit edilen yapı sahne merkezine yakın olmalı.
    expect(result.allStructures.length).toBeGreaterThan(0);
    const nearCenter = result.allStructures.some((s) => Math.hypot(s.x, s.z) < 2.5);
    expect(nearCenter).toBe(true);
    // Her tespit ölçülen ayak izi taşır (uydurma "size" yok).
    for (const s of result.allStructures) {
      expect(Number.isFinite(s.widthM) || Number.isFinite(s.lengthM) || s.region === true).toBe(true);
    }
  });

  it("çerçeve veriden büyükse veri ORTADA kalır (gerilmez)", async () => {
    const points = [];
    for (let y = 4; y <= 6; y += 1) {
      for (let x = 4; x <= 6; x += 1) points.push({ x, y, magnetic: 50 });
    }
    const { result } = await analyseData({ points, frameWidthM: 10, frameLengthM: 10 });
    const xs = result.mapCells.map((c) => c.x);
    expect(Math.min(...xs)).toBeGreaterThan(0.35);
    expect(Math.max(...xs)).toBeLessThan(0.65);
    // Çerçeve/ölçü rapordaki ölçüyle aynı.
    const bounds = dataPointBounds(points);
    expect(bounds.xMin).toBe(4);
    expect(bounds.xMax).toBe(6);
  });
});

/**
 * AYNI TURDA GÖRÜNTÜ + VERİ (veri modunun görüntüyü yok sayması regresyonu).
 *
 * Sözleşme: ELIC ızgarası VERİ çerçevesine hizalanır, hücreler birleşir ve
 * 2D harita + 3B yüzey + kaynak dökümü AYNI birleşik hücreleri okur. Görüntü
 * yoksa yol değişmez (`dataGridAnalysis` üstteki testler).
 */
describe("veri + görüntü birleşimi — üretim yolu", () => {
  beforeEach(() => {
    installPixelCanvas(syntheticImage());
  });

  async function analyseBoth() {
    const stage = makeHybridStage({ width: 960, height: 540 });
    const points = anomalyPoints();
    const result = await runUnifiedAnalysis({
      image: syntheticImage(),
      dataPoints: points,
      options: {
        scene: stage.scene,
        frameWidthM: 10,
        frameLengthM: 10,
        poolSizeM: 30,
        sensitivityPercent: 60,
      },
    });
    return { stage, result, points };
  }

  it("görüntü + veri aynı ızgarada birleşir; tek yüzey çizilir", async () => {
    const { stage, result, points } = await analyseBoth();
    const fused = result.dataFusionStats;

    expect(result.dataSource).toBe("data");
    expect(result.analysisMode).toBe("data+image");
    expect(fused).toBeTruthy();
    expect(fused.imageCells).toBeGreaterThan(0);
    expect(fused.bothCells).toBeGreaterThan(0);
    // Veri ızgarası korunur: ölçülen nokta sayısı/hücreleri raporda aynı.
    expect(result.dataStats.points).toBe(points.length);
    expect(result.dataStats.filled).toBeGreaterThan(0);

    // Harita = yüzey = birleşik hücreler (kopya ızgara yok).
    expect(result.surfaceSource).toBe("image-data");
    expect(result.surfaceLabel.source).toBe("image-data");
    expect(result.mapCells.length).toBe(fused.filledCells);
    // Ölçüm ızgarası yoğunsa birleşim yeni hücre eklemeyebilir; hücreler
    // KAYBOLMAZ (birleşik küme veri hücrelerini kapsar).
    expect(result.mapCells.length).toBeGreaterThanOrEqual(result.dataStats.filled);
    const surface = stage.scene.getObjectByName("unifiedMagneticSurface");
    expect(surface).toBeTruthy();
    const view = surface.userData.surfaceView;
    expect(view.res).toBe(result.gridRes);
    expect(view.filled.reduce((sum, v) => sum + v, 0)).toBe(result.mapCells.length);

    // Kaynak dökümü ÖLÇÜLEN birleşimi anlatır.
    expect(result.sourceSummary.bothData).toBe(fused.bothCells);
    expect(result.sourceSummary.image).toBe(fused.imageOnlyCells);
    expect(result.sourceSummary.data).toBe(fused.dataOnlyCells);
    expect(result.surfaceNote).toContain("görüntü + veri füzyonu");
    expect(result.surfaceNote).toContain("dolu hücre");
    // Görüntü de yüklü: kaynak maskesi gerçek görüntü çıkarımından gelir.
    expect(result.sourceMask).toBeTruthy();
  });

  it("birleşik hücre vertex'i kendi hücre merkezinde; veri değeri tek başına korunur", async () => {
    const { stage, result } = await analyseBoth();
    const surface = stage.scene.getObjectByName("unifiedMagneticSurface");
    const view = surface.userData.surfaceView;
    const positions = surface.geometry.attributes.position.array;
    for (const cell of result.mapCells) {
      const v = (cell.gy * view.res + cell.gx) * 3;
      expect(positions[v]).toBeCloseTo((cell.x - 0.5) * result.frameWidthM, 6);
      expect(positions[v + 2]).toBeCloseTo((cell.y - 0.5) * result.frameLengthM, 6);
      expect(cell.sources?.length).toBeGreaterThan(0);
    }
    // Ölçümsüz görüntü hücresi uydurma ölçüm gibi yazılmaz: destek alanı boş.
    const imageOnly = result.mapCells.find((c) => c.sources?.length === 1 && c.sources[0] === "image");
    if (imageOnly) expect(imageOnly.pointCount).toBeUndefined();
  });
});
