import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HEADING_FRAME_NOTE, headingIndicator } from "../../live/heading.js";
import { anomalySamples, compassSamples } from "../../hybrid/__tests__/helpers/headingSamples.js";
import {
  LIVE_PLAN_NO_MEASUREMENT,
  LIVE_PLAN_TRAIL_M,
  planBounds,
  planFacingArrow,
  planFacingText,
  planMapModel,
  planMarkSpots,
  planMarkText,
  planMapText,
  planTrail,
} from "../livePlanMap.js";

/**
 * SAĞ PANEL 2B HARİTA MODELİ — imleç/iz/çerçeve.
 *
 * Ölçülen şey: noktanın hücre ızgarasıyla AYNI çerçeveye oturması (ikinci bir
 * yerleştirme yok), izin YOL boyunca toplanması (kuş uçuşu yarıçap değil) ve
 * ölçüm yokken imlecin ÇİZİLMEMESİ (haritada sahte nokta olmaz).
 */
const cell = (gx, gy, magnetic) => ({
  gx,
  gy,
  x: (gx + 0.5) / 4,
  y: (gy + 0.5) / 4,
  magnetic,
});

describe("planBounds", () => {
  it("çerçeve + origin cihaz uzayı sınırlarını verir", () => {
    expect(planBounds({ frame: { widthM: 10, lengthM: 20 }, origin: { x: 100, y: 200 } }))
      .toEqual({ xMin: 100, xMax: 110, yMin: 200, yMax: 220 });
  });

  it("eksik/bozuk çerçevede sınır UYDURULMAZ", () => {
    expect(planBounds({})).toBeNull();
    expect(planBounds({ frame: { widthM: 10 } })).toBeNull();
    expect(planBounds({ frame: { widthM: 10, lengthM: 20 } })).toBeNull();
    expect(planBounds({ frame: { widthM: 0, lengthM: 20 }, origin: { x: 0, y: 0 } })).toBeNull();
  });
});

describe("planTrail", () => {
  it("son noktadan geriye YOL boyunca toplar (kuş uçuşu değil)", () => {
    // 0,4 m aralıklı 10 nokta: 3 m bütçe ≈ 7-8 nokta; düz bir hat.
    const line = Array.from({ length: 10 }, (_, i) => ({ x: i * 0.4, y: 0 }));
    const trail = planTrail(line, { trailM: 3 });
    expect(trail.length).toBeGreaterThanOrEqual(7);
    expect(trail.length).toBeLessThanOrEqual(9);
    // Sıra eskiden yeniye: son eleman SON ölçüm.
    expect(trail[trail.length - 1]).toEqual({ x: 3.6, y: 0 });
  });

  it("bütçeyi aşan nokta izin parçası değildir (kırpılmış çizgi yok)", () => {
    const far = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    expect(planTrail(far, { trailM: 3 })).toEqual([{ x: 100, y: 0 }]);
  });

  it("okunamayan nokta izi kesmez, atlanır; boş liste boş iz", () => {
    const mixed = [{ x: 0, y: 0 }, { x: NaN, y: 0 }, { x: 0.5, y: 0 }];
    expect(planTrail(mixed, { trailM: 3 })).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 0 }]);
    expect(planTrail([], { trailM: 3 })).toEqual([]);
    expect(planTrail(null)).toEqual([]);
  });
});

describe("planMapModel", () => {
  const cells = [cell(0, 0, 120), cell(1, 1, 130), cell(3, 3, 90)];
  const frame = { widthM: 10, lengthM: 20 };
  const origin = { x: 100, y: 200 };

  it("imleç hücre ızgarasıyla AYNI çerçeveye oturur", () => {
    const model = planMapModel({
      cells,
      gridRes: 4,
      frame,
      origin,
      points: [{ x: 105, y: 205 }],
      width: 320,
      height: 320,
    });
    expect(model.gridRes).toBe(4);
    expect(model.cells).toBe(3);
    // 320 px kare, 4 hücre → adım 80; (105,205) çerçevenin yarısı/en üst çeyreği.
    expect(model.cursor.px).toBeCloseTo(160, 6);
    expect(model.cursor.py).toBeCloseTo(80, 6);
    expect(model.cursor.inside).toBe(true);
    expect(model.last).toEqual({ x: 105, y: 205 });
  });

  it("ölçüm yoksa imleç YOK (harita boş görünmez: hücreler çizilir)", () => {
    const model = planMapModel({ cells, gridRes: 4, frame, origin, points: [] });
    expect(model.cursor).toBeNull();
    expect(model.trail).toEqual([]);
    expect(model.cells).toBe(3);
  });

  it("çerçeve yoksa nokta KONUMLANMAZ (hücreler yine sayılır)", () => {
    const model = planMapModel({ cells, gridRes: 4, frame: null, origin, points: [{ x: 1, y: 2 }] });
    expect(model.cursor).toBeNull();
    expect(model.bounds).toBeNull();
    expect(model.cells).toBe(3);
  });

  it("çerçevenin dışındaki nokta 'içeride' sayılmaz (kırpma kararı çizimde)", () => {
    const model = planMapModel({ cells, gridRes: 4, frame, origin, points: [{ x: 90, y: 205 }] });
    expect(model.cursor.inside).toBe(false);
  });

  it("iz noktaları imleçle aynı izdüşümden geçer", () => {
    const model = planMapModel({
      cells,
      gridRes: 4,
      frame,
      origin,
      // 1,4 m aralık: üç nokta 2,8 m yol → 3 m bütçesinin içinde.
      points: [{ x: 101, y: 201 }, { x: 102, y: 202 }, { x: 103, y: 203 }],
    });
    expect(model.trail).toHaveLength(3);
    expect(model.trail[0].px).toBeCloseTo((1 / 10) * 320, 6);
    expect(model.trail[2].px).toBeCloseTo(model.cursor.px, 6);
    expect(LIVE_PLAN_TRAIL_M).toBe(3);
  });
});

describe("planMarkSpots", () => {
  const layout = { size: 320, ox: 0, oy: 0, res: 4 };
  const bounds = { xMin: 100, xMax: 110, yMin: 200, yMax: 220 };

  it("işaret HÜCRE oranından yerleşir: harita merkezi = çerçevenin ortası", () => {
    const [spot] = planMarkSpots(
      [{ id: "m1", cellX: 0.5, cellY: 0.5, radiusM: 1 }],
      { bounds, layout },
    );
    expect(spot.id).toBe("m1");
    expect(spot.px).toBeCloseTo(160, 6);
    expect(spot.py).toBeCloseTo(160, 6);
    expect(spot.inside).toBe(true);
    // Yarıçap: kare tuvalde kare olmayan çerçeve → x/y ölçeklerinin geometrik
    // ortalaması (10 × 20 m çerçeve, 320 px: √(32 × 16) = 22,63 px/m).
    expect(spot.rPx).toBeCloseTo(1 * Math.sqrt(32 * 16), 6);
  });

  it("MAVİ kararı burada VERİLMEZ: yalnız `supported` kimlikleri taşınır", () => {
    const marks = [
      { id: "a", cellX: 0.25, cellY: 0.5, radiusM: 0.5 },
      { id: "b", cellX: 0.75, cellY: 0.5, radiusM: 0.5 },
    ];
    const spots = planMarkSpots(marks, { bounds, layout, supported: ["a"] });
    expect(spots.map((spot) => spot.supported)).toEqual([true, false]);
    // Destek bilgisi VERİLMEZSE hiçbiri mavi sayılmaz (uydurma kanıt yok).
    const plain = planMarkSpots(marks, { bounds, layout });
    expect(plain.map((spot) => spot.supported)).toEqual([false, false]);
    expect(planMarkSpots(marks, { bounds, layout, supported: new Set(["b"]) })[1].supported).toBe(true);
  });

  it("çerçeve/düzen yoksa işaret KONUMLANMAZ (uydurma yer yok)", () => {
    const marks = [{ id: "a", cellX: 0.5, cellY: 0.5, radiusM: 0.5 }];
    expect(planMarkSpots(marks, { layout })).toEqual([]);
    expect(planMarkSpots(marks, { bounds })).toEqual([]);
    expect(planMarkSpots(marks, { bounds: { xMin: 0, xMax: 0, yMin: 0, yMax: 0 }, layout })).toEqual([]);
  });

  it("okunamayan işaret düşer, ölçüsüz yarıçap 0 olur", () => {
    const spots = planMarkSpots(
      [
        { id: "bad", cellX: null, cellY: 0.5, radiusM: 1 },
        { id: "noRadius", cellX: 0.5, cellY: 0.5 },
      ],
      { bounds, layout },
    );
    expect(spots.map((spot) => spot.id)).toEqual(["noRadius"]);
    expect(spots[0].rPx).toBe(0);
  });

  it("model işaretleri çerçeve yokken BOŞ döner (kırpılmış\/uydurma işaret yok)", () => {
    const marks = [{ id: "a", cellX: 0.5, cellY: 0.5, radiusM: 0.5 }];
    expect(planMapModel({ marks, frame: null, origin: null }).marks).toEqual([]);
    expect(planMapModel({ marks, frame: { widthM: 10, lengthM: 20 }, origin: { x: 100, y: 200 } }).marks)
      .toHaveLength(1);
  });
});

describe("planFacingArrow / planFacingText", () => {
  const layout = { size: 320, ox: 0, oy: 0, res: 4 };
  // 10 × 20 m çerçeve (KARE DEĞİL): eksen ölçekleri ayrışır, gerilme ölçülebilir.
  const bounds = { xMin: 100, xMax: 110, yMin: 200, yMax: 220 };
  const LAST = { x: 105, y: 205 };

  it("ok imleçten çıkar ve ÖLÇÜLEN dereceyi taşır (açı yeniden hesaplanmaz)", () => {
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    expect(facing.ok).toBe(true);
    // 2B ok 3B iğnenin KENDİ etiketini yazar: «manyetik kuzey», prob yönü değil.
    expect(facing.label).toBe(`53° · ${HEADING_FRAME_NOTE}`);
    const arrow = planFacingArrow({ facing, last: LAST, bounds, layout });
    expect(arrow.ok).toBe(true);
    // Derece/etiket İĞNEDEN: iki harita aynı ölçümü anlatır (53° = atan2(4,3)).
    expect(arrow.deg).toBe(facing.deg);
    expect(arrow.label).toBe(facing.label);
    // Ok İMLECİN üzerinden çıkar (105,205 → çerçevenin yarısı/en üst çeyreği).
    expect(arrow.from.px).toBeCloseTo(160, 6);
    expect(arrow.from.py).toBeCloseTo(80, 6);
    // Uç: 3,6 m gösterim uzunluğu (20 m × 0,18), kısaltma yok. Beklenen uç
    // İĞNENİN kendi yön vektöründen türer (açı burada yeniden hesaplanmaz).
    const pxPerMX = layout.size / (bounds.xMax - bounds.xMin);
    const pxPerMY = layout.size / (bounds.yMax - bounds.yMin);
    expect(arrow.shortened).toBe(false);
    expect(arrow.to.px).toBeCloseTo(160 + facing.direction[0] * facing.lengthM * pxPerMX, 6);
    expect(arrow.to.py).toBeCloseTo(80 + facing.direction[2] * facing.lengthM * pxPerMY, 6);
  });

  it("ok haritanın KENDİ izdüşümünden geçer: kare olmayan çerçevede ekran eğimi gerilir", () => {
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    const arrow = planFacingArrow({ facing, last: LAST, bounds, layout });
    // Veri eğimi 0,8/0,6 = 1,333; ekranda x ölçeği 32 px/m, y ölçeği 16 px/m →
    // 0,667. Yani ok EKRANDA 53° çizilmez: harita nasıl gerildiyse ok da öyle
    // gerilir (3B'deki eksen ölçeği kuralının aynısı).
    const screenSlope = (arrow.to.py - arrow.from.py) / (arrow.to.px - arrow.from.px);
    const dataSlope = facing.direction[2] / facing.direction[0];
    // x ölçeği 32 px/m, y ölçeği 16 px/m → ekran eğimi veri eğiminin YARISI.
    expect(screenSlope).toBeCloseTo(dataSlope * (16 / 32), 6);
    expect(screenSlope).toBeGreaterThan(0);
    expect(screenSlope).toBeLessThan(dataSlope);
  });

  it("veri zayıfsa ok ÇİZİLMEZ ve sebebi yazılır (uydurma istikamet yok)", () => {
    const facing = headingIndicator(anomalySamples(), { referenceM: 20 });
    const arrow = planFacingArrow({ facing, last: LAST, bounds, layout });
    expect(arrow.ok).toBe(false);
    // Sebep İĞNENİN cümlesidir (pusula kanalı yok — harita cihaz çerçevesinde).
    expect(arrow.reason).toBe(facing.reason);
    expect(arrow.reason).toContain("cihazda pusula yok");
    expect(arrow.from).toBeNull();
    expect(arrow.to).toBeNull();
    expect(arrow.deg).toBeNull();
    expect(planFacingText(arrow)).toBe(`yön oku yok — ${facing.reason}`);
    // Hiç örnek yoksa da ok yok: kanıt kurulamaz (sebep yine modülden).
    expect(planFacingText(planFacingArrow({ facing: headingIndicator([]), last: null })))
      .toContain("yön oku yok — kanıt için örnek yetmiyor");
  });

  it("PUSULA KANITI yoksa 2B ok da çizilmez — 3B iğneyle AYNI karar", () => {
    const facing = headingIndicator(anomalySamples(), { referenceM: 20 });
    expect(facing.ok).toBe(false);
    const arrow = planFacingArrow({ facing, last: LAST, bounds, layout });
    expect(arrow.ok).toBe(false);
    // Sebep İĞNENİN cümlesidir: iki harita tek karar okur (ikinci kapı yok).
    expect(arrow.reason).toBe(facing.reason);
    expect(planFacingText(arrow)).toBe(`yön oku yok — ${facing.reason}`);
  });

  it("takılacak yer/çerçeve/uzunluk yoksa ok üretilmez, sebep ölçülür", () => {
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    expect(planFacingArrow({ facing, last: null, bounds, layout }).reason)
      .toBe("ölçüm noktası yok");
    expect(planFacingArrow({ facing, last: LAST, bounds: null, layout: null }).reason)
      .toBe("harita çerçevesi yok");
    // Gösterim uzunluğu yalnız çerçeve açıklığından türer; açıklık yoksa sayı
    // uydurulmaz (iğne yine de konuşabilir, ok çizilmez).
    const noLength = headingIndicator(compassSamples(53), {});
    expect(noLength.ok).toBe(true);
    expect(planFacingArrow({ facing: noLength, last: LAST, bounds, layout }).reason)
      .toBe("gösterim uzunluğu ölçülemedi");
    // Tam dikey istikamet 2B'de gösterilemez (harita düzlemi `x`/`y`).
    const vertical = {
      ok: true,
      reason: null,
      deg: 90,
      direction: [0, 1, 0],
      label: `90° · ${HEADING_FRAME_NOTE}`,
      lengthM: 2,
    };
    expect(planFacingArrow({ facing: vertical, last: LAST, bounds, layout }).reason)
      .toBe("istikamet harita düzlemine dik (2B'de gösterilemez)");
  });

  it("kenara varan ok KISALTILIR, kırpılmaz: uç haritanın içinde, yön değişmez", () => {
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    // Sağ kenarın 1 m içinde: 2,16 m'lik yatay bileşen sığmaz.
    const arrow = planFacingArrow({ facing, last: { x: 109, y: 210 }, bounds, layout });
    expect(arrow.ok).toBe(true);
    expect(arrow.shortened).toBe(true);
    expect(arrow.to.px).toBeLessThanOrEqual(layout.size);
    expect(arrow.to.px).toBeGreaterThan(arrow.from.px);
    expect(arrow.lengthM).toBeLessThan(facing.lengthM);
    // Kısaltma YÖN boyuncadır: eğim kısaltılmamış okunkiyle aynı kalır.
    const shortSlope = (arrow.to.py - arrow.from.py) / (arrow.to.px - arrow.from.px);
    const full = planFacingArrow({ facing, last: LAST, bounds, layout });
    expect(shortSlope).toBeCloseTo((full.to.py - full.from.py) / (full.to.px - full.from.px), 6);
  });

  it("model: `facing` verilmezse ok da künye satırı da yok (uydurma yön yazılmaz)", () => {
    const cells = [cell(0, 0, 120)];
    const frame = { widthM: 10, lengthM: 20 };
    const origin = { x: 100, y: 200 };
    const points = [{ x: 105, y: 205 }];
    const silent = planMapModel({ cells, gridRes: 4, frame, origin, points });
    expect(silent.facingArrow).toBeNull();
    expect(planMapText(silent)).toBe("son nokta: x 105.0 · y 205.0 m · 1 hücre");
    // Ölçülen iğne verilirse ok ve künye satırı AYNI ölçümü yazar.
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    const loud = planMapModel({ cells, gridRes: 4, frame, origin, points, facing });
    expect(loud.facingArrow.ok).toBe(true);
    expect(planMapText(loud)).toBe(
      `son nokta: x 105.0 · y 205.0 m · 1 hücre · yön oku 53° · ${HEADING_FRAME_NOTE}`,
    );
  });

  it("kaynak: 2B harita açıyı YENİDEN hesaplamaz (tek kaynak `directionIndicator`)", () => {
    const src = readFileSync(join(process.cwd(), "ui", "live", "livePlanMap.js"), "utf8");
    expect(src).toContain('import { facingPlaneVector } from "../hybrid/directionIndicator.js";');
    expect(src).not.toContain("atan2");
  });
});

describe("planMarkText", () => {
  it("kaç işaret ve kaçı MAVİ — sayı dışında hüküm yazılmaz", () => {
    expect(planMarkText([])).toBe("");
    expect(planMarkText([{ supported: false }, { supported: false }])).toBe("2 işaret");
    expect(planMarkText([{ supported: true }, { supported: false }])).toBe("2 işaret · 1'i mavi (veride düşüş)");
    expect(planMarkText([{ supported: true }])).toBe("1 işaret · 1'i mavi (veride düşüş)");
    // Destek bilgisi yokken (eşik ölçülmedi) MAVİ iddiası yazılmaz.
    expect(planMarkText([{}, {}])).toBe("2 işaret");
  });
});

describe("planMapText", () => {
  it("son noktanın SAHADAKİ konumunu listedeki biçimle yazar", () => {
    const model = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      points: [{ x: 107, y: 207.7 }],
    });
    // `objectSummary.formatObjectScanPosition` ile birebir: x 107.0 · y 207.7 m
    expect(planMapText(model)).toBe("son nokta: x 107.0 · y 207.7 m · 1 hücre");
  });

  it("ölçüm yoksa sebebi yazar, sayı uydurmaz", () => {
    expect(planMapText({ last: null, cells: 5 })).toBe("canlı ölçüm yok — imleç yok");
    expect(planMapText(null)).toBe("");
    expect(LIVE_PLAN_NO_MEASUREMENT).toBe("canlı ölçüm yok — imleç yok");
  });

  it("manyetik iz künyesi son adımı + başı yazar, tarama ızgarasını sona atar", () => {
    const model = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      points: [{ x: 107, y: 207.7 }],
    });
    const magneticNote = "manyetik konum (2B): son adım 42 · 27,3 m · baş 60° · göreli · kalibrasyonsuz";
    const text = planMapText(model, { magneticNote });
    expect(text).toBe(`${magneticNote} · tarama: 1 hücre`);
    expect(text).not.toContain("son nokta");
    // Izgara ikinci planda: manyetik metinden SONRA ve işaretlerden sonra.
    const marked = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      points: [{ x: 107, y: 207.7 }],
      marks: [{ id: "a", cellX: 0.7, cellY: 0.385, radiusM: 0.5 }],
    });
    expect(planMapText(marked, { magneticNote }))
      .toBe(`${magneticNote} · 1 işaret · tarama: 1 hücre`);
  });

  it("konum kaynağı reddedildiyse SEBEBİ yazar (\"ölçüm yok\" demez)", () => {
    // Veri AKIYOR ama çift konum değil (eğim): "ölçüm yok" yanlış okunurdu.
    const reason = "konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %4,1 ≤ %20 · salınım 14,57 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil";
    const model = planMapModel({ cells: [], gridRes: 0, frame: { widthM: 10, lengthM: 20 }, points: [] });
    expect(planMapText(model, { positionNote: reason })).toBe(reason);
    // Sebep yoksa eski cümle korunur (ikinci bir varsayılan yazılmaz).
    expect(planMapText(model, { positionNote: "" })).toBe(LIVE_PLAN_NO_MEASUREMENT);
    // İşaretler/sebep birlikte yaşar: sebep başa, işaret sona.
    const withMark = planMapModel({
      cells: [],
      gridRes: 0,
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      points: [],
      marks: [{ id: "a", cellX: 0.5, cellY: 0.5, radiusM: 0.5 }],
    });
    expect(planMapText(withMark, { positionNote: "konum yok — X" })).toBe("konum yok — X · 1 işaret");
  });

  it("işaretleri künyenin SONUNA ekler (imleç yokken de görünür)", () => {
    const model = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      points: [{ x: 107, y: 207.7 }],
      marks: [
        { id: "a", cellX: 0.7, cellY: 0.385, radiusM: 0.5 },
        { id: "b", cellX: 0.2, cellY: 0.2, radiusM: 0.5 },
      ],
      supported: ["a"],
    });
    expect(planMapText(model))
      .toBe("son nokta: x 107.0 · y 207.7 m · 1 hücre · 2 işaret · 1'i mavi (veride düşüş)");
    const withoutCursor = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      points: [],
      marks: [{ id: "a", cellX: 0.5, cellY: 0.5, radiusM: 0.5 }],
    });
    expect(planMapText(withoutCursor))
      .toBe("canlı ölçüm yok — imleç yok · 1 işaret");
  });
});

describe("planDetectionSpots — BULUNTU haritada nerede", () => {
  const frame = { widthM: 10, lengthM: 10 };

  it("kareyi tespitin SAHADAKİ konumuna koyar, numara listedeki sıradır", () => {
    const model = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame,
      origin: { x: 0, y: 0 },
      points: [{ x: 1, y: 1 }],
      detections: [
        { type: "metal", sign: 1, x: 0, z: 0, scanX: 5, scanY: 5 },
        { type: "void", sign: -1, x: 1, z: 1, scanX: 9, scanY: 9 },
      ],
    });
    expect(model.detectionSpots).toHaveLength(2);
    expect(model.detectionSpots.map((spot) => spot.index)).toEqual([1, 2]);
    // Renk 3B gövdeyle AYNI kuraldan (kutupluluk): +1 kırmızı, −1 mavi.
    expect(model.detectionSpots[0].color).toBe("#ff4444");
    expect(model.detectionSpots[1].color).toBe("#1f5eff");
    // Sahadaki (5,5) ve (9,9) köşelere yakın: kare olan haritada x büyükse px büyük.
    expect(model.detectionSpots[1].px).toBeGreaterThan(model.detectionSpots[0].px);
    expect(model.detectionSpots[1].py).toBeGreaterThan(model.detectionSpots[0].py);
  });

  it("scanX/scanY yoksa işaret ÇİZİLMEZ (çerçeve göreli sayı saha konumu değildir)", () => {
    const model = planMapModel({
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame,
      origin: { x: 0, y: 0 },
      points: [],
      detections: [{ type: "metal", sign: 1, x: 1, z: 1 }],
    });
    expect(model.detectionSpots).toEqual([]);
    // Çerçeve/origin yoksa da konumlanmaz.
    expect(planMapModel({ detections: [{ scanX: 1, scanY: 1 }] }).detectionSpots).toEqual([]);
  });

  it("künye buluntu SAYISINI yazar, yoksa susar", () => {
    const base = {
      cells: [cell(0, 0, 120)],
      gridRes: 4,
      frame,
      origin: { x: 0, y: 0 },
      points: [{ x: 5, y: 5 }],
    };
    expect(planMapText(planMapModel(base))).toBe("son nokta: x 5.0 · y 5.0 m · 1 hücre");
    expect(planMapText(planMapModel({
      ...base,
      detections: [{ type: "metal", sign: 1, x: 0, z: 0, scanX: 5, scanY: 5 }],
    }))).toBe("son nokta: x 5.0 · y 5.0 m · 1 hücre · 1 buluntu");
  });

  it("index.html'de CİHAZ/BULUNTU okuma anahtarı var (harita dili belgede)", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
    expect(html).toContain("beyaz halka = CİHAZ · numaralı kare = BULUNTU");
    expect(html).toContain("aria-label=\"Canlı taramanın üstten görünümü: CİHAZ");
  });
});

describe("seçim vurgusu — listedeki numara haritadaki kare", () => {
  const base = {
    cells: [cell(0, 0, 120)],
    gridRes: 4,
    frame: { widthM: 10, lengthM: 10 },
    origin: { x: 0, y: 0 },
    points: [{ x: 5, y: 5 }],
    detections: [
      { type: "metal", sign: 1, rowIndex: 0, number: 1, scanX: 2, scanY: 2 },
      { type: "void", sign: -1, rowIndex: 1, number: 2, scanX: 8, scanY: 8 },
    ],
  };

  it("seçili indeks YALNIZ kendi karesini işaretler", () => {
    const model = planMapModel({ ...base, selected: [1] });
    expect(model.detectionSpots.map((spot) => spot.selected)).toEqual([false, true]);
    // Seçim kalkınca vurgu kalmaz.
    expect(planMapModel(base).detectionSpots.some((spot) => spot.selected)).toBe(false);
  });

  it("seçim `rowIndex` ile eşleşir (numara değil): liste sırası kayarsa da doğru kare", () => {
    // Numara 9, indeks 1 → seçim indeksle yapılır.
    const model = planMapModel({
      ...base,
      detections: [{ type: "void", sign: -1, rowIndex: 1, number: 9, scanX: 8, scanY: 8 }],
      selected: [1],
    });
    expect(model.detectionSpots[0].selected).toBe(true);
    expect(model.detectionSpots[0].index).toBe(9);
  });
});
