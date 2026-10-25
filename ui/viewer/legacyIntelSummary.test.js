import { describe, expect, it } from "vitest";
import rustResultFixture from "../../examples/legacy_dik_result_fixture.json";
import { buildLegacyFieldModel } from "./legacyDikModel.js";
import {
  LEGACY_INTEL_DEPTH_BANDS_M,
  buildLegacyIntelObjects,
  buildLegacyIntelRatios,
  buildLegacyIntelStructures,
  buildLegacyIntelSummary,
  depthBandIndex,
  depthBandLabel,
  depthMeasuredOf,
  detectionSourceLabel,
  ratioRows,
  shapeNameOf,
  sharePct,
} from "./legacyIntelSummary.js";

/** 5 adım tek hat + 3 tespit: iki anomali, bir metal; biri derinliksiz. */
const result = {
  scanSteps: Array.from({ length: 5 }, (_, index) => ({
    index: index + 1,
    xStartM: 0, xEndM: 0, xCenterM: 0,
    yStartM: index, yEndM: index + 1, yCenterM: index + 0.5,
    widthM: 1, lengthM: 1,
  })),
  anomalies: [
    { kind: "anomaly", cx: 0, cy: 0.5, confidence: 0.96, peakSigma: 3.4, depthTopM: 1.2, depthBottomM: 1.8, shapeType: "ellipse", shapeSource: "grid-contour" },
    { kind: "anomaly", cx: 0, cy: 2.5, confidence: 0.5, peakSigma: 1.8, depthTopM: 4.1, depthBottomM: 4.6, shapeType: "irregular" },
    // Derinlik alanı YOK — model 0 m'ye indirger, rapor "belirsiz" demeli (uydurma bant yok).
    { kind: "anomaly", cx: 0, cy: 3.5, confidence: 0.6, peakSigma: 2.4, shapeType: "circle" },
  ],
  metals: [
    { kind: "metal", cx: 0, cy: 1.5, confidence: 0.86, peakSigma: 4.2, depthTopM: 0.4, depthBottomM: 1.1, shapeType: "circle" },
  ],
};

const model = buildLegacyFieldModel(result, { mergeProfile: "research" });

describe("legacyIntelSummary.objeler", () => {
  it("her tespit için tip · şekil · kaynak · adım · hat · derinlik · güven · ölçü satırı üretir", () => {
    const rows = buildLegacyIntelObjects(model);
    expect(rows).toHaveLength(model.detections.length);
    expect(rows.map((row) => row.num)).toEqual(rows.map((_row, index) => index + 1));
    expect(rows.map((row) => row.key)).toEqual(model.detections.map((detection) => detection.detectionId));
    const contour = rows.find((row) => row.kind === "anomaly" && row.sourceLabel === "ölçüm konturu");
    expect(contour.kindLabel).toBe("Anomali");
    expect(contour.shapeLabel).toBe("elips");
    expect(contour.depthText).toMatch(/^\d+\.\d{2}–\d+\.\d{2} m$/);
    expect(contour.confidencePct).toBe(96);
    expect(contour.sigmaText).toBe("3.4σ");
    expect(contour.statusLabel).toBe("GÜÇLÜ");
    expect(contour.stepIndex).toBeGreaterThanOrEqual(1);
    expect(Number.isFinite(contour.stationM)).toBe(true);
    // Bu sentetik tespitte genişlik/uzunluk yok → ölçü uydurulmaz.
    expect(contour.sizeMeasured).toBe(false);
    expect(contour.sizeText).toBe("ölçü belirsiz");
    const metal = rows.find((row) => row.kind === "metal");
    expect(metal.kindLabel).toBe("Metal");
    expect(metal.shapeLabel).toBe("daire");
    expect(metal.sourceLabel).toBe("tahmini şekil");
  });

  it("derinliği ölçülmeyen tespit 'derinlik belirsiz' der, 0 m uydurmaz", () => {
    const rows = buildLegacyIntelObjects(model);
    const unmeasured = rows.find((row) => !depthMeasuredOf(model.detections[row.num - 1]));
    expect(unmeasured).toBeTruthy();
    expect(unmeasured.depthText).toBe("derinlik belirsiz");
    expect(unmeasured.depthTopM).toBeNull();
    expect(unmeasured.depthBottomM).toBeNull();
  });

  it("tespit yoksa boş liste döner", () => {
    expect(buildLegacyIntelObjects({ detections: [] })).toEqual([]);
    expect(buildLegacyIntelObjects(null)).toEqual([]);
  });
});

describe("legacyIntelSummary.oranlar", () => {
  it("durum · tür · şekil kaynağı kovalarını sayar ve yüzdeleri toplam üzerinden verir", () => {
    const ratios = buildLegacyIntelRatios(model, model.result);
    expect(ratios.available).toBe(true);
    expect(ratios.total).toBe(model.detections.length);
    for (const group of [ratios.status, ratios.kinds, ratios.shapeSource]) {
      const sum = group.reduce((acc, item) => acc + item.count, 0);
      expect(sum).toBe(ratios.total);
      for (const item of group) expect(item.pct).toBe(sharePct(item.count, ratios.total));
    }
    const metal = ratios.kinds.find((item) => item.id === "metal");
    expect(metal.count).toBe(1);
    const contour = ratios.shapeSource.find((item) => item.id === "grid-contour");
    expect(contour.count).toBe(1);
  });

  it("derinlik bantlarını yalnız ölçülen derinlikten doldurur, ölçülmeyeni nota yazar", () => {
    const ratios = buildLegacyIntelRatios(model, model.result);
    const measured = model.detections.filter((detection) => depthMeasuredOf(detection));
    const bandSum = ratios.depthBands.reduce((acc, band) => acc + band.count, 0);
    expect(bandSum).toBe(measured.length);
    expect(ratios.unmeasuredDepth).toBe(model.detections.length - measured.length);
    expect(ratios.notes.some((note) => note.includes("derinliği ölçülmedi"))).toBe(true);
    expect(ratios.depthBands.map((band) => band.label)).toEqual(
      LEGACY_INTEL_DEPTH_BANDS_M.map((_band, index) => depthBandLabel(index)),
    );
  });

  it("adım doluluğunu ve matris kapsamasını bildirir; matris yoksa sayı uydurmaz", () => {
    const withMatrix = buildLegacyIntelRatios(model, { matrixRows: 5, matrixCols: 2 });
    expect(withMatrix.stepFill.stepCount).toBe(model.steps.length);
    expect(withMatrix.stepFill.pct).toBe(sharePct(withMatrix.stepFill.stepsWithDetection, withMatrix.stepFill.stepCount));
    expect(withMatrix.coverage.matrixCells).toBe(10);
    expect(withMatrix.coverage.pct).toBe(sharePct(model.steps.length, 10));

    const withoutMatrix = buildLegacyIntelRatios(model, model.result);
    expect(withoutMatrix.coverage.matrixCells).toBeNull();
    expect(withoutMatrix.coverage.pct).toBeNull();
    expect(withoutMatrix.notes.some((note) => note.includes("Matris girilmedi"))).toBe(true);
  });

  it("tespit yoksa oran üretmez ve nedenini söyler", () => {
    const ratios = buildLegacyIntelRatios({ detections: [], steps: [] }, { matrixRows: 2, matrixCols: 2 });
    expect(ratios.available).toBe(false);
    expect(ratios.status.every((item) => item.count === 0 && item.pct === 0)).toBe(true);
    expect(ratios.notes).toContain("Oran hesaplanamadı · tespit yok");
  });

  it("yüzde payda yoksa 0 döner (sıfıra bölme yok)", () => {
    expect(sharePct(3, 0)).toBe(0);
    expect(sharePct(1, 3)).toBe(33);
    expect(ratioRows([{ id: "a", label: "A", count: 1 }], 4)).toEqual([{ id: "a", label: "A", count: 1, pct: 25 }]);
  });
});

describe("legacyIntelSummary.yapılar", () => {
  it("birleşik hedefleri inceleme sırasıyla ve kanıt sayısıyla listeler", () => {
    const structures = buildLegacyIntelStructures(model);
    expect(structures).toHaveLength(model.mergedTargets.length);
    expect(structures.map((row) => row.rank)).toEqual(structures.map((_row, index) => index + 1));
    expect(structures.map((row) => row.key)).toEqual(model.mergedTargets.map((target) => target.targetId));
    for (const row of structures) {
      expect(row.label).toMatch(/^Hedef \d+$/);
      expect(row.evidenceCount).toBeGreaterThanOrEqual(1);
      expect(row.depthText === "derinlik belirsiz" || /m$/.test(row.depthText)).toBe(true);
      expect(row.stepsText === "adım belirsiz" || row.stepsText.startsWith("Adım")).toBe(true);
      expect(row.consistencyLabel).toMatch(/tutarlı|orta|dağınık|belirsiz/);
    }
    const totalEvidence = structures.reduce((acc, row) => acc + row.evidenceCount, 0);
    expect(totalEvidence).toBe(model.detections.length);
  });

  it("birleşik hedef yoksa boş liste döner", () => {
    expect(buildLegacyIntelStructures({ mergedTargets: [] })).toEqual([]);
  });
});

describe("legacyIntelSummary.özet", () => {
  it("sayaçları, objeleri, oranları ve yapıları tek çağrıda verir", () => {
    const summary = buildLegacyIntelSummary(model, model.result);
    expect(summary.ok).toBe(true);
    expect(summary.stepCount).toBe(model.steps.length);
    expect(summary.detectionCount).toBe(model.detections.length);
    expect(summary.strongCount).toBe(buildLegacyIntelObjects(model).filter((row) => row.status === "strong").length);
    expect(summary.objects).toHaveLength(summary.detectionCount);
    expect(summary.structures.length).toBeGreaterThanOrEqual(1);
  });

  it("bulgu yoksa ok=false ve gerekçe yazar", () => {
    const summary = buildLegacyIntelSummary({ detections: [], steps: [], mergedTargets: [] }, null);
    expect(summary.ok).toBe(false);
    expect(summary.detectionCount).toBe(0);
    expect(summary.notes).toContain("Bulgu yok · belirgin tespit üretilmedi");
  });

  it("gerçek Rust fixture'ında ölçülen tespiti uydurmadan raporlar", () => {
    const fixtureModel = buildLegacyFieldModel(rustResultFixture);
    const summary = buildLegacyIntelSummary(fixtureModel, fixtureModel.result);
    expect(summary.detectionCount).toBe(fixtureModel.detections.length);
    expect(summary.objects[0].key).toBe(fixtureModel.detections[0].detectionId);
    // Fixture tespitinde derinlik ve ölçü ÖLÇÜLMÜŞ: satır gerçek değerleri taşır.
    expect(summary.objects[0].depthText).toBe("0.80–1.20 m");
    expect(summary.objects[0].sizeMeasured).toBe(true);
    expect(summary.objects[0].sizeText).toBe("0.40 × 0.60 m");
    expect(summary.objects[0].sourceLabel).toBe("ölçüm konturu");
    expect(summary.ratios.depthBands.find((band) => band.label === "0–1 m")?.count).toBe(1);
    expect(summary.ratios.unmeasuredDepth).toBe(0);
  });
});

describe("legacyIntelSummary.etiketler", () => {
  it("şekil/kaynak etiketleri bilinmeyen değerde yedek etikete düşer", () => {
    expect(shapeNameOf("capsule")).toBe("kapsül");
    expect(shapeNameOf("bilinmeyen")).toBe("düzensiz");
    expect(shapeNameOf(null)).toBe("düzensiz");
    expect(detectionSourceLabel("grid-contour")).toBe("ölçüm konturu");
    expect(detectionSourceLabel(undefined)).toBe("tahmini şekil");
  });

  it("derinlik bandı sınırları: 0–1 · 1–3 · 3–5 · 5+", () => {
    expect(depthBandIndex(0)).toBe(0);
    expect(depthBandIndex(0.99)).toBe(0);
    expect(depthBandIndex(1)).toBe(1);
    expect(depthBandIndex(2.9)).toBe(1);
    expect(depthBandIndex(3)).toBe(2);
    expect(depthBandIndex(5)).toBe(3);
    expect(depthBandIndex(120)).toBe(3);
    expect(depthBandIndex(undefined)).toBeNull();
    expect(depthBandLabel(3)).toBe("5 m+");
    expect(depthBandLabel(0)).toBe("0–1 m");
  });
});
