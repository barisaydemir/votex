import { describe, expect, it } from "vitest";
import {
  PLAN_COMPASS_CARDINALS,
  PLAN_COMPASS_LABEL_DEG,
  PLAN_COMPASS_NO_NORTH,
  PLAN_COMPASS_TICK_DEG,
  compassLetter,
  planCompassModel,
  planCompassRing,
  planCompassRose,
  planCompassRoseText,
  planCompassScale,
  planCompassText,
} from "../planCompass.js";
import { LIVE_PLAN_PAD, LIVE_PLAN_SIZE, planCanvasSize, planMapModel } from "../livePlanMap.js";

/**
 * 2B HARİTA CETVELİ — pusula taksimatı + ölçek çubuğu.
 *
 * Operatörün isteği: "haritanın yanına bir cetvel koy; kuzey güney batı doğu
 * şeklinde görüntünün üst kısmına dereceli olarak." Kilitlenen iddialar:
 *  - Taksimat haritanın KENDİ kare sınırına kurulur (45° köşeye, 0° sağ kenar
 *    ortasına) ve DIŞA bakar — harita verisinin üstüne yazılmaz.
 *  - Açı kuralı haritadaki yön okuyla AYNI: 0° = D (sağ), 90° = G (alt),
 *    180° = B (sol), 270° = K (üst). İkinci bir açı kuralı yok.
 *  - K = haritanın üstü; cihaz manyetik kuzey ölçmediği için künye her zaman
 *    "pusula kuzeyi değil" yazar.
 *  - Ölçek çubuğu ÖLÇÜLEN çerçeveden türer; çerçeve yoksa çizilmez ve sebep
 *    yazılır (uydurma metre yok).
 */

const layout = { size: 320, ox: 22, oy: 28, res: 4 };

describe("planCompassRing — taksimat geometrisi", () => {
  it("15°'de bir tik, 45°'de bir etiket üretir (24 tik · 8 etiket)", () => {
    const ring = planCompassRing({ layout });
    expect(ring.ticks).toHaveLength(360 / PLAN_COMPASS_TICK_DEG);
    expect(ring.labels).toHaveLength(360 / PLAN_COMPASS_LABEL_DEG);
    expect(ring.ticks.map((tick) => tick.deg)).toEqual(
      Array.from({ length: 24 }, (_, i) => i * 15),
    );
    expect(ring.labels.map((label) => label.deg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    // Kare merkezi: kare + pay.
    expect(ring.cx).toBeCloseTo(22 + 160, 6);
    expect(ring.cy).toBeCloseTo(28 + 160, 6);
    expect(ring.half).toBeCloseTo(160, 6);
  });

  it("0° sağ kenar ortasında, 90° alt, 180° sol, 270° üst — haritanın kendi ekseni", () => {
    const ring = planCompassRing({ layout });
    const at = (deg) => ring.ticks.find((tick) => tick.deg === deg);
    expect(at(0).x1).toBeCloseTo(22 + 320, 6);
    expect(at(0).y1).toBeCloseTo(28 + 160, 6);
    expect(at(90).y1).toBeCloseTo(28 + 320, 6);
    expect(at(90).x1).toBeCloseTo(22 + 160, 6);
    expect(at(180).x1).toBeCloseTo(22, 6);
    expect(at(270).y1).toBeCloseTo(28, 6);
    // 45° köşeye varır (ırşın kare sınırını kestiği yer).
    expect(at(45).x1).toBeCloseTo(22 + 320, 6);
    expect(at(45).y1).toBeCloseTo(28 + 320, 6);
  });

  it("tik DIŞA bakar (harita verisinin üstüne binmez)", () => {
    const ring = planCompassRing({ layout });
    for (const tick of ring.ticks) {
      const rad = (tick.deg * Math.PI) / 180;
      const vx = tick.x2 - tick.x1;
      const vy = tick.y2 - tick.y1;
      expect(vx * Math.cos(rad) + vy * Math.sin(rad)).toBeGreaterThan(0);
    }
    const top = ring.ticks.find((tick) => tick.deg === 270);
    expect(top.y2).toBeLessThan(top.y1);
    const right = ring.ticks.find((tick) => tick.deg === 0);
    expect(right.x2).toBeGreaterThan(right.x1);
  });

  it("harf yalnız dört ana yönde (K/D/G/B), diğer 45°'ler derece yazar", () => {
    const ring = planCompassRing({ layout });
    const texts = ring.labels.map((label) => label.text);
    expect(texts).toEqual(["D", "45", "G", "135", "B", "225", "K", "315"]);
    expect(PLAN_COMPASS_CARDINALS.map((item) => item.letter)).toEqual(["D", "G", "B", "K"]);
    expect(compassLetter(270)).toBe("K");
    expect(compassLetter(0)).toBe("D");
    expect(compassLetter(45)).toBeNull();
    expect(compassLetter(null)).toBeNull();
  });

  it("etiketler TUVALİN içinde kalır (kenarda taşma yok)", () => {
    const pad = LIVE_PLAN_PAD;
    const canvas = planCanvasSize(LIVE_PLAN_SIZE, pad);
    const shifted = {
      size: LIVE_PLAN_SIZE,
      ox: pad.left,
      oy: pad.top,
      res: 4,
    };
    const ring = planCompassRing({ layout: shifted });
    for (const label of ring.labels) {
      expect(label.x).toBeGreaterThanOrEqual(4);
      expect(label.x).toBeLessThanOrEqual(canvas.width - 4);
      expect(label.y).toBeGreaterThanOrEqual(4);
      expect(label.y).toBeLessThanOrEqual(canvas.height - 4);
    }
    // Sağ/sol kenardaki etiket İÇERİ doğru büyür.
    expect(ring.labels.find((label) => label.deg === 0).align).toBe("right");
    expect(ring.labels.find((label) => label.deg === 180).align).toBe("left");
    expect(ring.labels.find((label) => label.deg === 270).align).toBe("center");
  });

  it("düzen okunamazsa çerçeve UYDURULMAZ", () => {
    expect(planCompassRing({ layout: null })).toBeNull();
    expect(planCompassRing({ layout: { size: 0, ox: 0, oy: 0 } })).toBeNull();
    expect(planCompassRing({ layout: { size: 320, ox: null, oy: 0 } })).toBeNull();
  });
});

describe("planCompassScale — ölçek çubuğu", () => {
  it("uzunluk ÖLÇÜLEN çerçeveden seçilir (10 m kare → 2 m)", () => {
    const scale = planCompassScale({
      layout,
      bounds: { xMin: 100, xMax: 110, yMin: 200, yMax: 220 },
    });
    expect(scale.ok).toBe(true);
    // 320 px / 10 m = 32 px/m → 5 m 160 px (çok uzun), 2 m 64 px (40–90 arası).
    expect(scale.pxPerM).toBeCloseTo(32, 6);
    expect(scale.lengthM).toBe(2);
    expect(scale.px).toBeCloseTo(64, 6);
    expect(scale.label).toBe("2 m");
    expect(scale.x).toBeCloseTo(layout.ox + 4, 6);
    expect(scale.y).toBeCloseTo(layout.oy + layout.size + 30, 6);
  });

  it("büyük çerçevede daha uzun okunur adım seçilir", () => {
    const big = planCompassScale({
      layout,
      bounds: { xMin: 0, xMax: 400, yMin: 0, yMax: 400 },
    });
    // 320 px / 400 m = 0,8 px/m → 100 m = 80 px.
    expect(big.lengthM).toBe(100);
    expect(big.px).toBeCloseTo(80, 6);
  });

  it("çerçeve/düzen yoksa çubuk ÇİZİLMEZ, sebep ölçülür", () => {
    const noBounds = planCompassScale({ layout, bounds: null });
    expect(noBounds.ok).toBe(false);
    expect(noBounds.reason).toBe("harita çerçevesi yok");
    expect(noBounds.label).toBeNull();
    expect(noBounds.px).toBe(0);
    // Sıfır genişlikli çerçeve de çerçeve sayılmaz.
    expect(planCompassScale({ layout, bounds: { xMin: 5, xMax: 5, yMin: 0, yMax: 1 } }).ok).toBe(false);
    expect(planCompassScale({ layout: null, bounds: null }).reason).toBe("harita düzeni yok");
  });
});

describe("planCompassText — cetvel künyesi", () => {
  it("çerçeveyi, açı kuralını, ölçülen ölçeği ve kuzey uyarısını yazar", () => {
    const compass = planCompassModel({
      layout,
      bounds: { xMin: 100, xMax: 110, yMin: 200, yMax: 220 },
    });
    expect(planCompassText(compass)).toBe(
      "cetvel: K üstte · 0° = D (haritanın sağı) · ölçek 2 m · pusula kuzeyi değil",
    );
    expect(PLAN_COMPASS_NO_NORTH).toBe("pusula kuzeyi değil");
  });

  it("ölçek yoksa SEBEBİNİ yazar (metre uydurulmaz)", () => {
    const compass = planCompassModel({ layout, bounds: null });
    expect(planCompassText(compass)).toBe(
      "cetvel: K üstte · 0° = D (haritanın sağı) · ölçek yok — harita çerçevesi yok · pusula kuzeyi değil",
    );
  });

  it("çerçeve yoksa künye de yok (boş dize)", () => {
    expect(planCompassText(null)).toBe("");
    expect(planCompassText(planCompassModel({ layout: null }))).toBe("");
  });
});

describe("planMapModel — cetvel modele bağlanır", () => {
  const cell = { gx: 0, gy: 0, x: 0.1, y: 0.1, magnetic: 120 };
  const frame = { widthM: 10, lengthM: 20 };
  const origin = { x: 100, y: 200 };

  it("pay verilince kare İÇERİ kayar, tuval büyür; imleç aynı yerleşimden okur", () => {
    const model = planMapModel({
      cells: [cell],
      gridRes: 4,
      frame,
      origin,
      points: [{ x: 105, y: 205 }],
      width: LIVE_PLAN_SIZE,
      height: LIVE_PLAN_SIZE,
      pad: LIVE_PLAN_PAD,
    });
    expect(model.layout.ox).toBe(LIVE_PLAN_PAD.left);
    expect(model.layout.oy).toBe(LIVE_PLAN_PAD.top);
    expect(model.canvas).toEqual({
      width: LIVE_PLAN_SIZE + LIVE_PLAN_PAD.left + LIVE_PLAN_PAD.right,
      height: LIVE_PLAN_SIZE + LIVE_PLAN_PAD.top + LIVE_PLAN_PAD.bottom,
    });
    // Pay yerleşimin içinde: nokta kareye göre değil, kaydırılmış kareye düşer.
    expect(model.cursor.px).toBeCloseTo(LIVE_PLAN_PAD.left + 160, 6);
    expect(model.cursor.py).toBeCloseTo(LIVE_PLAN_PAD.top + 80, 6);
    expect(model.compass.ring).not.toBeNull();
    expect(model.compass.scale.ok).toBe(true);
  });

  it("pay verilmezse eski davranış korunur (kare tuval, cetvel yine var)", () => {
    const model = planMapModel({
      cells: [cell],
      gridRes: 4,
      frame,
      origin,
      points: [{ x: 105, y: 205 }],
    });
    expect(model.layout.ox).toBe(0);
    expect(model.canvas).toEqual({ width: LIVE_PLAN_SIZE, height: LIVE_PLAN_SIZE });
    expect(model.compass.ring.labels).toHaveLength(8);
    // Varsayılan (paysız) tuval boyutu ayrı yardımcıdan okunur.
    expect(planCanvasSize()).toEqual({
      width: LIVE_PLAN_SIZE + LIVE_PLAN_PAD.left + LIVE_PLAN_PAD.right,
      height: LIVE_PLAN_SIZE + LIVE_PLAN_PAD.top + LIVE_PLAN_PAD.bottom,
    });
  });
});
