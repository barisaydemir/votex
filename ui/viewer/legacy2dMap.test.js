import { describe, expect, it } from "vitest";
import {
  buildLegacyPlanModel,
  clampLegacyPlanView,
  hitTestLegacyPlan,
  planFrame,
  zoomLegacyPlanView,
} from "./legacy2dMap.js";

const fieldModelFixture = {
  steps: Array.from({ length: 15 }, (_, i) => ({
    stepIndex: i + 1,
    status: i % 5 === 0 ? "strong" : "normal",
    anomalyCount: i % 5 === 0 ? 1 : 0,
    raw: { xCenterM: Math.floor(i / 5) + 0.5, yCenterM: (i % 5) + 0.5 },
  })),
  detections: [
    {
      detectionId: "legacy-dik-shape-1",
      stepIndex: 3,
      confidence: 0.7,
      depthTopM: 1.8,
      status: "strong",
      raw: { cx: 2.5, cy: 1.4, kind: "metal" },
    },
    {
      detectionId: "legacy-dik-shape-2",
      stepIndex: 7,
      confidence: 0.4,
      depthTopM: 0.9,
      status: "attention",
      raw: { cx: 1.5, cy: 2.6, kind: "anomaly" },
    },
  ],
};

const normalizedFixture = {
  matrixRows: 5,
  matrixCols: 3,
  gridWidthM: 3,
  gridDepthM: 5,
  gridOriginXM: 0,
  gridOriginYM: 0,
  fingerprint: "plan-fixture",
  scanSteps: fieldModelFixture.steps.map((step) => ({
    index: step.stepIndex,
    xCenterM: step.raw.xCenterM,
    yCenterM: step.raw.yCenterM,
  })),
};

describe("legacy2dMap plan projeksiyonu", () => {
  it("harita dikdörtgenini tuval ortasına oturtur ve metre↔piksel döngüsü tutarlıdır", () => {
    const frame = planFrame({ widthM: 3, depthM: 5, canvasW: 320, canvasH: 260, padPx: 20 });
    expect(frame.scale).toBeCloseTo(44, 6);
    // +Y yukarı: minY (0) ekranın altında, maxY (5) üstte
    expect(frame.toPx(0, 0)).toEqual([94, 240]);
    expect(frame.toPx(3, 5)[0]).toBeCloseTo(226, 6);
    expect(frame.toPx(3, 5)[1]).toBeCloseTo(20, 6);
    const meter = frame.toMeter(150, 130);
    expect(meter.x).toBeCloseTo(1.2727, 3);
    expect(meter.y).toBeCloseTo(2.5, 6);
    const [px, py] = frame.toPx(meter.x, meter.y);
    expect(px).toBeCloseTo(150, 6);
    expect(py).toBeCloseTo(130, 6);
  });

  it("+Y yukarı büyür: yüksek Y ekranın üstünde kalır", () => {
    const frame = planFrame({ widthM: 2, depthM: 4, canvasW: 300, canvasH: 300, padPx: 20 });
    const low = frame.toPx(1, 0.5);
    const high = frame.toPx(1, 3.5);
    expect(high[1]).toBeLessThan(low[1]);
  });

  it("zoom çarpanı ölçeği büyütür, pan dikdörtgeni kaydırır", () => {
    const base = planFrame({ widthM: 3, depthM: 5, canvasW: 320, canvasH: 260, padPx: 20 });
    const zoomed = planFrame({ widthM: 3, depthM: 5, canvasW: 320, canvasH: 260, padPx: 20, zoom: 2 });
    expect(zoomed.scale).toBeCloseTo(base.scale * 2, 6);
    const panned = planFrame({ widthM: 3, depthM: 5, canvasW: 320, canvasH: 260, padPx: 20, panX: 10, panY: -6 });
    expect(panned.left).toBeCloseTo(base.left + 10, 6);
    expect(panned.top).toBeCloseTo(base.top - 6, 6);
  });
});

describe("legacy2dMap plan modeli", () => {
  it("5×3 matrisi serpantin adım numaralarıyla 15 hücreye çevirir", () => {
    const model = buildLegacyPlanModel(normalizedFixture, fieldModelFixture);
    expect(model.cells).toHaveLength(15);
    expect(model.cells.map((cell) => cell.stepIndex).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 15 }, (_, i) => i + 1),
    );
    // Başlangıç sabittir: 1 sol-altta (düşük Y = haritanın altı, +Y yukarı), 15 sağ-üstte
    const cellAt = (xM, yM) => model.cells.find((cell) => (
      xM >= cell.minXM && xM <= cell.maxXM && yM >= cell.minYM && yM <= cell.maxYM
    ));
    expect(cellAt(0.5, 0.5).stepIndex).toBe(1);
    expect(cellAt(0.5, 4.5).stepIndex).toBe(5);
    expect(cellAt(2.5, 4.5).stepIndex).toBe(15);
    expect(model.steps).toHaveLength(15);
    expect(model.detections).toHaveLength(2);
    expect(model.detections[0]).toMatchObject({ kind: "metal", num: 1, stepIndex: 3 });
    expect(model.detections[1]).toMatchObject({ kind: "anomaly", num: 2 });
  });

  it("matris girilmezse hücre üretmez, ölçülen adımları korur", () => {
    const model = buildLegacyPlanModel({ ...normalizedFixture, matrixRows: 0, matrixCols: 0 }, null, {});
    expect(model.cells).toHaveLength(0);
    expect(model.steps).toHaveLength(15);
    expect(model.steps[0].index).toBe(1);
  });

  it("koordinatsız tespitleri haritaya almaz", () => {
    const model = buildLegacyPlanModel(normalizedFixture, {
      steps: fieldModelFixture.steps,
      detections: [...fieldModelFixture.detections, { detectionId: "x", raw: {} }],
    });
    expect(model.detections).toHaveLength(2);
  });
});

describe("legacy2dMap tıklama ve görünüm", () => {
  const model = buildLegacyPlanModel(normalizedFixture, fieldModelFixture);

  it("tıklamada tespit adımdan önce gelir", () => {
    const hit = hitTestLegacyPlan(model, 2.5, 1.4, { tolM: 0.4 });
    expect(hit).toMatchObject({ type: "detection", id: "legacy-dik-shape-1", stepIndex: 3 });
  });

  it("boş alanda en yakın adımı, hiç yakın yoksa null döndürür", () => {
    const stepHit = hitTestLegacyPlan(model, 2.5, 4.5, { tolM: 0.4 });
    expect(stepHit.type).toBe("step");
    expect(stepHit.stepIndex).toBe(15);
    expect(hitTestLegacyPlan(model, 12, 12, { tolM: 0.4 })).toBeNull();
  });

  it("hücre içi tıklama o hücrenin adım numarasını verir", () => {
    const cell = model.cells.find((item) => item.stepIndex === 6);
    const hit = hitTestLegacyPlan(model, cell.centerXM + 0.42, cell.centerYM + 0.42, { tolM: 0.2 });
    expect(hit).toMatchObject({ type: "step", stepIndex: 6 });
  });

  it("görünüm sınırları: zoom 1–8, pan haritayı ekranda tutar", () => {
    const clamped = clampLegacyPlanView({ scale: 99, x: 9999, y: -9999 }, {
      widthM: 3, depthM: 5, canvasW: 300, canvasH: 220,
    });
    expect(clamped.scale).toBe(8);
    expect(Math.abs(clamped.x)).toBeLessThanOrEqual((3 * 43 * 8) / 2 + 1);
    expect(Math.abs(clamped.y)).toBeLessThanOrEqual((5 * 43 * 8) / 2 + 1);
  });

  it("zoom imlecin altındaki metre noktasını yerinde tutar", () => {
    const options = { model, canvasW: 300, canvasH: 220, factor: 2, px: 120, py: 90 };
    const before = planFrame({
      widthM: model.widthM, depthM: model.depthM, canvasW: 300, canvasH: 220, zoom: 1, panX: 0, panY: 0,
    });
    const anchor = before.toMeter(120, 90);
    const next = zoomLegacyPlanView({ scale: 1, x: 0, y: 0 }, options);
    expect(next.scale).toBeCloseTo(2, 6);
    const after = planFrame({
      widthM: model.widthM, depthM: model.depthM, canvasW: 300, canvasH: 220, zoom: next.scale, panX: next.x, panY: next.y,
    });
    const [px, py] = after.toPx(anchor.x, anchor.y);
    expect(px).toBeCloseTo(120, 4);
    expect(py).toBeCloseTo(90, 4);
  });
});
