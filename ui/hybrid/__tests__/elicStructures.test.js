import { describe, it, expect } from "vitest";
import { elicPlanExtent, elicitFrameDetections, elicitFrameSurface } from "../elicStructures.js";
import { createMagneticSurface } from "../gridRender.js";

/**
 * Ölçülü ELIC yapıları metraj çerçevesine taşınırken:
 *   - konum VE ölçü aynı eksen eşlemesinden geçer (harita = çerçeve ise ×1),
 *   - tespit kaynak yapıya REFERANS taşır (panel sahne mesh'ini böyle bulur),
 *   - plan konumu/ölçüsü okunamayan için sayı uydurulmaz.
 */
const chamber = (over = {}) => ({
  kind: "room",
  cx: 0.5,
  cy: 0.5,
  widthM: 4,
  lengthM: 3,
  topFromSurfaceM: 2.5,
  confidence: 0.8,
  ...over,
});

describe("elicStructures — harita ölçüsü (elicPlanExtent)", () => {
  it("ELIC sahnesinin kullandığı hesaplanmış ölçüyü önceler", () => {
    expect(elicPlanExtent({ _computedMapW: 44, _computedMapD: 22, mapWidthM: 100 }))
      .toEqual({ widthM: 44, lengthM: 22 });
  });

  it("hesaplanmış ölçü yoksa metrik alanlara düşer (snake_case dahil)", () => {
    expect(elicPlanExtent({ metricScaleCalibrated: true, mapWidthM: 109, mapDepthM: 109 }))
      .toEqual({ widthM: 109, lengthM: 109 });
    expect(elicPlanExtent({ metric_scale_calibrated: true, map_size_m: 24 }))
      .toEqual({ widthM: 24, lengthM: 24 });
  });

  it("ölçü hiç okunamıyorsa varsayılan harita ölçüsü UYDURMAZ", () => {
    expect(elicPlanExtent({})).toBeNull();
    expect(elicPlanExtent(null)).toBeNull();
    expect(elicPlanExtent({ mapWidthM: 0, mapDepthM: 0 })).toBeNull();
  });
});

describe("elicStructures — çerçeveye taşıma", () => {
  it("harita ölçüsü = çerçeve ise ölçek ×1: konum ve ölçü aynen", () => {
    const c = chamber({ cx: 0.5, cy: 0.5 });
    const out = elicitFrameDetections({
      structures: { chambers: [c] },
      extent: { widthM: 24, lengthM: 24 },
      frame: { widthM: 24, lengthM: 24 },
    });
    expect(out.drawn).toBe(1);
    expect(out.scaleX).toBeCloseTo(1, 6);
    const d = out.detections[0];
    expect(d.x).toBeCloseTo(0, 6);
    expect(d.z).toBeCloseTo(0, 6);
    expect(d.widthM).toBeCloseTo(4, 6);
    expect(d.lengthM).toBeCloseTo(3, 6);
    expect(d.y).toBeCloseTo(-2.5, 6);
    expect(d.ref).toBe(c);
    expect(d.source).toBe("ELIC");
    expect(out.note).toContain("ölçek ×1");
  });

  it("çerçeve haritadan küçükse konum VE ölçü eksen başına eşlenir", () => {
    const c = chamber({ cx: 1, cy: 1, widthM: 6, lengthM: 4 });
    const out = elicitFrameDetections({
      structures: { chambers: [c] },
      extent: { widthM: 100, lengthM: 50 },
      frame: { widthM: 10, lengthM: 5 },
    });
    const d = out.detections[0];
    // (1 − 0.5) × 100 = 50 → ×0.1 = 5 (çerçevenin sağ kenarı)
    expect(d.x).toBeCloseTo(5, 6);
    expect(d.z).toBeCloseTo(2.5, 6);
    expect(d.widthM).toBeCloseTo(0.6, 6);
    expect(d.lengthM).toBeCloseTo(0.4, 6);
    expect(out.note).toContain("ölçek ×0.1 / ×0.1");
  });

  it("metre koordinatlı ELIC yapısı da aynı kurala girer", () => {
    const c = chamber({ cx: 20, cy: 0, coordinateSpace: "m" });
    const out = elicitFrameDetections({
      structures: { chambers: [c] },
      extent: { widthM: 100, lengthM: 100 },
      frame: { widthM: 100, lengthM: 100 },
    });
    expect(out.detections[0].x).toBeCloseTo(20, 6);
    expect(out.detections[0].z).toBeCloseTo(0, 6);
  });

  it("normalize tünel uç noktalarıyla taşınır (koridor çizgisi korunur)", () => {
    const t = { x0: 0.25, y0: 0.5, x1: 0.75, y1: 0.5, widthM: 2, crownFromSurfaceM: 3, confidence: 0.5 };
    const out = elicitFrameDetections({
      structures: { tunnels: [t] },
      extent: { widthM: 100, lengthM: 100 },
      frame: { widthM: 20, lengthM: 20 },
    });
    const d = out.detections[0];
    expect(d.type).toBe("tunnel");
    // 0.25 → (0.25−0.5)×100 = −25 → ×0.2 = −5
    expect(d.x0).toBeCloseTo(-5, 6);
    expect(d.x1).toBeCloseTo(5, 6);
    expect(d.x).toBeCloseTo(0, 6);
    expect(d.z0).toBeCloseTo(0, 6);
  });

  it("ELIC tür/sıra etiketleri listedekiyle AYNI kalır (cavity → BOŞLUK, şaft → ŞAFT)", () => {
    const out = elicitFrameDetections({
      structures: {
        chambers: [
          chamber({ kind: "cavity" }),
          chamber({ kind: "shaft", widthM: 1.7, lengthM: 1.7 }),
        ],
        metals: [{ cx: 0.2, cy: 0.2, widthM: 1, lengthM: 1.5, depthFromSurfaceM: 1.1, confidence: 0.6 }],
        waters: [{ cx: 0.8, cy: 0.8, widthM: 3, lengthM: 4, depthFromSurfaceM: 2, confidence: 0.4 }],
      },
      extent: { widthM: 24, lengthM: 24 },
      frame: 24,
    });
    // Liste satırlarıyla AYNI tür dizisi (ikinci bir tür eşlemesi yok).
    expect(out.detections.map((d) => d.type)).toEqual(["void", "chamber", "metal", "water"]);
    expect(out.detections[1].label).toBe("ŞAFT");
  });

  it("derinlik/ölçü ölçülmediyse yerleşim nötr kalır, iddia edilmez", () => {
    const out = elicitFrameDetections({
      structures: { chambers: [{ kind: "room", cx: 0.5, cy: 0.5, confidence: 0.5 }] },
      extent: { widthM: 24, lengthM: 24 },
      frame: 24,
    });
    const d = out.detections[0];
    expect(d.depthKnown).toBe(false);
    expect(d.y).toBeLessThan(0);
    // Ölçü yoksa sayı uydurulmaz: null kalır (sahne en küçük kutuya düşer).
    expect(d.widthM).toBeNull();
    expect(d.lengthM).toBeNull();
  });

  it("plan konumu olmayan yapı için tespit üretilmez ve söylenir", () => {
    const out = elicitFrameDetections({
      structures: { chambers: [{ kind: "room", widthM: 2, lengthM: 2, confidence: 0.5 }] },
      extent: { widthM: 24, lengthM: 24 },
      frame: 24,
    });
    expect(out.detections).toEqual([]);
    expect(out.skipped).toBe(1);
    expect(out.note).toContain("plan konumu yok");
  });

  it("harita ölçüsü yoksa hiçbir şey çizilmez ve sebep söylenir", () => {
    const out = elicitFrameDetections({
      structures: { chambers: [chamber()] },
      extent: null,
      frame: 24,
    });
    expect(out.detections).toEqual([]);
    expect(out.drawn).toBe(0);
    expect(out.note).toContain("haritası ölçüsü okunamadı");
  });

  it("ELIC yapısı yoksa not üretilmez (sessiz kalmaz, uydurmaz)", () => {
    const out = elicitFrameDetections({ structures: {}, extent: { widthM: 24, lengthM: 24 }, frame: 24 });
    expect(out.detections).toEqual([]);
    expect(out.note).toBe("");
    expect(elicitFrameDetections().note).toBe("");
  });
});

describe("elicStructures — manyetik yüzeyi çerçeveye taşıma (elicitFrameSurface)", () => {
  const cells = [
    { gx: 0, gy: 0, nT: 120 },
    { gx: 6, gy: 2, nT: -80 },
  ];

  it("hücreler + ölçü varsa yüzey taşınır ve ölçek söylenir", () => {
    const out = elicitFrameSurface({
      grid: cells,
      extent: { widthM: 30, lengthM: 20 },
      frame: { widthM: 15, lengthM: 10 },
    });
    expect(out.filled).toBe(2);
    expect(out.cells).toHaveLength(2);
    expect(out.scaleX).toBeCloseTo(0.5, 6);
    expect(out.scaleZ).toBeCloseTo(0.5, 6);
    expect(out.note).toContain("harita 30 × 20 m → çerçeve 15 × 10 m");
    expect(out.note).toContain("ölçek ×0.5 / ×0.5");
    expect(out.note).toContain("kendi yüzeylerinin üstünde");
  });

  it("harita = çerçeve ise ölçek ×1 (uydurma ölçek yazılmaz)", () => {
    const out = elicitFrameSurface({
      grid: cells,
      extent: { widthM: 24, lengthM: 24 },
      frame: 24,
    });
    expect(out.scaleX).toBeCloseTo(1, 6);
    expect(out.note).toContain("ölçek ×1");
  });

  it("füzyon yüzeyi de çizilebilirken bunun yerine geçtiğini söyler", () => {
    const out = elicitFrameSurface({
      grid: cells,
      extent: { widthM: 24, lengthM: 24 },
      frame: 24,
      fusionAvailable: true,
    });
    expect(out.note).toContain("füzyon yüzeyi yerine");
  });

  it("değeri okunamayan hücre yüzeye sayılmaz (uydurma değer yok)", () => {
    const out = elicitFrameSurface({
      grid: [...cells, { gx: 3, gy: 3, nT: NaN }, { gx: 4, gy: 4 }],
      extent: { widthM: 24, lengthM: 24 },
      frame: 24,
    });
    expect(out.filled).toBe(2);
    expect(out.cells).toHaveLength(2);
  });

  it("görüntü grid'i boşsa yüzey taşınmaz ve not üretilmez (füzyon kaynağı kalır)", () => {
    const out = elicitFrameSurface({ grid: [], extent: { widthM: 24, lengthM: 24 }, frame: 24 });
    expect(out.cells).toEqual([]);
    expect(out.filled).toBe(0);
    expect(out.note).toBe("");
  });

  it("harita ölçüsü okunamıyorsa yüzey çizilmez ve sebep söylenir", () => {
    const out = elicitFrameSurface({ grid: cells, extent: null, frame: 24 });
    expect(out.cells).toEqual([]);
    expect(out.filled).toBe(0);
    expect(out.note).toContain("haritası ölçüsü okunamadı");
  });

  it("host'u geri çekilen kırmızı sahneye BAĞIMSIZ olarak taşınır", () => {
    // Sahne gövdesi ayrı dil çizer (`structureMeshes.buildMetal`); bayrak
    // satırdan gelir, sahnede ikinci kez türetilmez.
    const out = elicitFrameDetections({
      structures: {
        metals: [
          {
            cx: 0.4,
            cy: 0.5,
            widthM: 1.2,
            lengthM: 0.9,
            depthFromSurfaceM: 2,
            confidence: 0.7,
            insideChamber: false,
            hostKind: "",
            evidence: { reasons: ["red_metal", "morphology:diffuse"] },
            geometry: { method: "red_orphan_measured", label: "Demir ve Oksitlenme · bağımsız (host yok)" },
          },
          {
            cx: 0.6,
            cy: 0.5,
            widthM: 1.2,
            lengthM: 0.9,
            depthFromSurfaceM: 2,
            confidence: 0.7,
            insideChamber: true,
            hostKind: "room",
            evidence: { reasons: ["red_metal", "morphology:diffuse"] },
            geometry: { method: "red_metal", label: "… · room içi" },
          },
        ],
      },
      extent: { widthM: 20, lengthM: 20 },
      frame: { widthM: 20, lengthM: 20 },
    });
    expect(out.detections).toHaveLength(2);
    expect(out.detections[0].independent).toBe(true);
    expect(out.detections[1].independent).toBe(false);
  });

  it("taşınan yapı ile çizilen yüzey AYNI noktaya oturur (tek eşleme)", () => {
    const gridRes = 8;
    const extent = { widthM: 30, lengthM: 20 };
    const frame = { widthM: 15, lengthM: 10 };
    const gx = 6, gy = 2;
    const surface = elicitFrameSurface({ grid: [{ gx, gy, nT: 250 }], extent, frame });
    const mesh = createMagneticSurface(surface.cells, frame, 500, gridRes);

    // Hücrenin kapladığı harita oranı = yapının normalize plan konumu.
    const cx = (gx + 0.5) / gridRes;
    const cy = (gy + 0.5) / gridRes;
    const det = elicitFrameDetections({
      structures: { chambers: [{ kind: "room", cx, cy, widthM: 2, lengthM: 2, confidence: 0.5 }] },
      extent,
      frame,
    }).detections[0];

    const pos = mesh.geometry.attributes.position.array;
    const v = (gy * gridRes + gx) * 3;
    // Yapı konumu panele mm'ye yuvarlanır (`round3`); fark ondan büyük olamaz.
    expect(Math.abs(det.x - pos[v])).toBeLessThanOrEqual(0.001);
    expect(Math.abs(det.z - pos[v + 2])).toBeLessThanOrEqual(0.001);
    // Kabartma: manyetik değer yüzeyde yukarı taşınır (yapılar altında kalır).
    expect(pos[v + 1]).toBeLessThan(0);
  });
});
