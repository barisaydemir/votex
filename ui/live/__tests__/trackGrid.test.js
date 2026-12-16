import { describe, expect, it } from "vitest";
import { positionAtRow, trackGridPoints, trackKnots } from "../trackGrid.js";

/** Doğu yönünde düz yürüyüş izi: başlangıç + her `rowsPerStep` satırda bir adım. */
function straightTrack({ steps = 10, firstRow = 100, rowsPerStep = 20, stepM = 0.65 } = {}) {
  const points = [{ x: 0, y: 0, step: 0, headingDeg: null }];
  for (let s = 1; s <= steps; s += 1) {
    points.push({ x: s * stepM, y: 0, step: s, row: firstRow + (s - 1) * rowsPerStep, headingDeg: 90 });
  }
  return { ok: true, points, pathM: steps * stepM, uncertaintyM: 1.5 };
}

/** Satır: [b, mx, my, mz, hx, hy, hz]. */
const signalOf = (r) => r[0];
const vectorOf = (r) => [r[1], r[2], r[3]];
const headingOf = (r) => [r[4], r[5], r[6]];
const row = (b, { motion = 0, heading = 245 } = {}) => [b, motion, 0, 0, 0, -heading, 0];

/**
 * 400 satır: 0–99 baştaki duruş (sağlam zemin), 100–299 yürüyüş,
 * 300–399 sondaki duruş. `atRow` ile istenen satırlara değer verilir.
 */
function recording({ base = 500, atRow = () => null, drift = 0 } = {}) {
  const rows = [];
  for (let i = 0; i < 400; i += 1) {
    const custom = atRow(i);
    rows.push(custom ?? row(base + drift * (i / 399)));
  }
  return rows;
}

describe("trackGrid — |B| ölçümlerini yürüyüş izine bağlar", () => {
  it("düğümler: başlangıç satır 0, adımlar kendi satırında; ara satır doğrusal", () => {
    const knots = trackKnots(straightTrack({ steps: 2 }));
    expect(knots.map((k) => k.row)).toEqual([0, 100, 120]);
    expect(positionAtRow(knots, 110).x).toBeCloseTo(0.975, 6);
    expect(positionAtRow(knots, 5000).x).toBeCloseTo(1.3, 6);
  });

  it("iz yoksa ya da çok kısaysa ızgara kurmaz, sebebi söyler", () => {
    expect(trackGridPoints({ rows: recording(), track: null, signalOf }).reason).toContain("sensör izi yok");
    const out = trackGridPoints({ rows: recording(), track: straightTrack({ steps: 1 }), signalOf });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("kısa");
  });

  it("düşük bölge izin DOĞRU metresine düşer, referansa göre negatif çıkar", () => {
    // 180–219 satırları = adım 5 (satır 180) – adım 7 (satır 220) ≈ x 3,25–4,55 m.
    const rows = recording({ atRow: (i) => (i >= 180 && i < 220 ? row(300) : null) });
    const out = trackGridPoints({
      rows, track: straightTrack(), signalOf, vectorOf, headingOf, marginM: 0, corridorM: 0,
    });
    expect(out.ok).toBe(true);
    expect(out.stats.referenceSource).toBe("start+end");
    const low = out.points.filter((p) => p.magnetic < -100);
    expect(low.length).toBeGreaterThan(0);
    for (const p of low) {
      expect(p.x).toBeGreaterThanOrEqual(3.0);
      expect(p.x).toBeLessThanOrEqual(4.6);
    }
    // Sağlam zemin hücreleri referansla aynı → ~0.
    const start = out.points.find((p) => p.x === 0);
    expect(Math.abs(start.magnetic)).toBeLessThan(1);
    expect(out.note).toContain("iz ızgarası");
    expect(out.note).toContain("±1.5 m");
  });

  it("taban kayması baş+son duruşla düzeltilir (kayma boşluk sanılmaz)", () => {
    const rows = recording({ drift: -400 });
    const out = trackGridPoints({ rows, track: straightTrack(), signalOf, vectorOf, headingOf });
    expect(out.ok).toBe(true);
    for (const p of out.points) expect(Math.abs(p.magnetic)).toBeLessThan(60);
  });

  it("dönme anındaki okumalar (#4–#6 sıçraması) haritaya girmez", () => {
    const rows = recording({ atRow: (i) => (i >= 200 && i < 210 ? row(-5000, { motion: 600 }) : null) });
    const out = trackGridPoints({ rows, track: straightTrack(), signalOf, vectorOf, headingOf });
    expect(out.stats.motionDropped).toBe(10);
    for (const p of out.points) expect(p.magnetic).toBeGreaterThan(-100);
    expect(out.note).toContain("10 dönme okuması atıldı");
  });

  it("pusula sapması = metal: o okumalar boşluk değerine karışmaz", () => {
    // Çelik yakını: |B| düşüyor AMA pusula büyüklüğü %40 artıyor.
    const rows = recording({ atRow: (i) => (i >= 240 && i < 300 ? row(-4000, { heading: 345 }) : null) });
    const out = trackGridPoints({ rows, track: straightTrack(), signalOf, vectorOf, headingOf });
    expect(out.ok).toBe(true);
    expect(out.stats.metalCount).toBe(60);
    expect(out.metalPoints.length).toBeGreaterThan(0);
    for (const p of out.points) expect(p.magnetic).toBeGreaterThan(-100);
    expect(out.note).toContain("metal");
  });

  it("metal geçişinden sonra kalıcı taban kayması sahte boşluk üretmez (kırılma seviyelemesi)", () => {
    // 200–210 kaşık geçişi; ardından taban kalıcı −300 (sondaki duruş dahil):
    // baş+son doğrusal kayma bunu YAYAR, kırılma seviyelemesi geri alır.
    const atRow = (i) => {
      if (i >= 200 && i <= 210) return row(i % 2 ? -1500 : 2500);
      return i > 210 ? row(200) : null;
    };
    const rows = recording({ atRow });
    const on = trackGridPoints({ rows, track: straightTrack(), signalOf, vectorOf, headingOf, corridorM: 0 });
    expect(on.ok).toBe(true);
    expect(on.stats.breaksLeveled).toBe(1);
    expect(on.note).toContain("taban kırılması seviyelendi");
    const calm = on.points.filter((p) => p.row < 195 || p.row > 230);
    for (const p of calm) expect(Math.abs(p.magnetic)).toBeLessThan(60);
    // A/B: kapalıyken eski davranış — kaymanın bir kısmı haritada kalır.
    const off = trackGridPoints({
      rows, track: straightTrack(), signalOf, vectorOf, headingOf, corridorM: 0, breakLeveling: false,
    });
    expect(off.stats.breaksLeveled).toBe(null);
    expect(off.points.some((p) => Math.abs(p.magnetic) > 100)).toBe(true);
  });

  it("referans duruşu yoksa kayıt medyanına düşer ve bunu yazar", () => {
    const rows = recording().slice(100, 300);
    const track = straightTrack({ firstRow: 0 });
    const out = trackGridPoints({ rows, track, signalOf });
    expect(out.ok).toBe(true);
    expect(out.stats.referenceSource).toBe("median");
    expect(out.note).toContain("referans duruşu YOK");
  });

  it("koridor: düz hattın iki yanı ±1 m doldurulur, düzenli 0,5 m kafeste", () => {
    const rows = recording({ atRow: (i) => (i >= 180 && i < 220 ? row(300) : null) });
    const out = trackGridPoints({ rows, track: straightTrack(), signalOf, vectorOf, headingOf });
    expect(out.stats.corridorCells).toBeGreaterThan(0);
    const ys = [...new Set(out.points.map((p) => p.y))].sort((a, b) => a - b);
    expect(ys.length).toBe(5); // hat + iki yanda 2'şer hücre
    for (const p of out.points) {
      expect(((p.x - 1) / 0.5) % 1).toBeCloseTo(0, 6);
    }
    // Düşük bölge koridorda da düşük kalır (yan hücreler ölçülen hücreden beslenir).
    const filledLow = out.points.filter((p) => p.filled && p.magnetic < -100);
    expect(filledLow.length).toBeGreaterThan(0);
    expect(out.note).toContain("koridor");
  });

  it("noktalar satır damgalı ve ilk ziyaret sırasında; kenar payından başlar", () => {
    const out = trackGridPoints({ rows: recording(), track: straightTrack(), signalOf, marginM: 1 });
    const rowsOf = out.points.map((p) => p.row);
    expect([...rowsOf].sort((a, b) => a - b)).toEqual(rowsOf);
    expect(Math.min(...out.points.map((p) => p.x))).toBeCloseTo(1, 6);
    expect(out.frame.widthM).toBeGreaterThan(Math.max(...out.points.map((p) => p.x)));
  });

  describe("şerit ölçüsü (lineLengthM): iz başlangıç→bitiş mesafesi ölçülen boya ölçeklenir", () => {
    // İz 10 × 0,65 = 6,5 m diyor; şerit 9,1 m ölçtü → ×1,4.
    const lowRows = () => recording({ atRow: (i) => (i >= 180 && i < 220 ? row(300) : null) });

    it("düşük bölge ölçeklenmiş metreye taşınır, not ölçeği yazar", () => {
      const out = trackGridPoints({
        rows: lowRows(), track: straightTrack(), signalOf, vectorOf, headingOf,
        marginM: 0, corridorM: 0, lineLengthM: 9.1,
      });
      expect(out.ok).toBe(true);
      expect(out.stats.lineScale).toBeCloseTo(1.4, 6);
      expect(out.stats.lineLengthM).toBe(9.1);
      // Ölçeksiz 3,25–4,55 m → ölçekli ≈ 4,55–6,37 m.
      const low = out.points.filter((p) => p.magnetic < -100);
      expect(low.length).toBeGreaterThan(0);
      for (const p of low) {
        expect(p.x).toBeGreaterThanOrEqual(4.2);
        expect(p.x).toBeLessThanOrEqual(6.6);
      }
      expect(Math.max(...out.points.map((p) => p.x))).toBeCloseTo(9, 0);
      expect(out.note).toContain("şerit 9.1 m");
      expect(out.note).toContain("×1.40");
    });

    it("girilmezse ölçek 1, not şerit demez", () => {
      const out = trackGridPoints({ rows: lowRows(), track: straightTrack(), signalOf });
      expect(out.stats.lineScale).toBe(1);
      expect(out.stats.lineLengthM).toBeNull();
      expect(out.note).not.toContain("şerit");
    });

    it("akıl dışı ölçek (×4'ten büyük) uygulanmaz, sebebi notta", () => {
      const out = trackGridPoints({ rows: lowRows(), track: straightTrack(), signalOf, lineLengthM: 40 });
      expect(out.ok).toBe(true);
      expect(out.stats.lineScale).toBe(1);
      expect(out.note).toContain("şerit ölçüsü UYGULANMADI");
    });
  });
});

/**
 * CANLI KİP (`live:true`): liste her turda büyür, eski noktalar kaymaz.
 * Kayıt kipi en küçük koordinata + paya taşır; batıya dönen yürüyüş tüm
 * haritayı kaydırıyordu (ölçüldü 0,5–2 m).
 */
describe("trackGrid — canlı kip", () => {
  /** Doğuya 6 adım, sonra batıya 12 adım (başlangıcın batısına geçer). */
  function outAndBack(steps) {
    const points = [{ x: 0, y: 0, step: 0, headingDeg: null }];
    let x = 0;
    for (let s = 1; s <= steps; s += 1) {
      x += s <= 6 ? 0.65 : -0.65;
      points.push({ x, y: 0, step: s, row: 100 + (s - 1) * 10, headingDeg: s <= 6 ? 90 : 270 });
    }
    return { ok: true, points, pathM: steps * 0.65, uncertaintyM: 1 };
  }

  it("yerleşim sabit kafes: yürüyüş batıya uzayınca eski noktalar kaymaz", () => {
    const rows = recording();
    const early = trackGridPoints({ rows: rows.slice(0, 170), track: outAndBack(6), signalOf, vectorOf, headingOf, live: true, corridorM: 0 });
    const late = trackGridPoints({ rows: rows.slice(0, 290), track: outAndBack(18), signalOf, vectorOf, headingOf, live: true, corridorM: 0 });
    expect(early.ok && late.ok).toBe(true);
    expect(Math.min(...late.points.map((p) => p.x))).toBeLessThan(0);
    const lateByRow = new Map(late.points.map((p) => [p.row, p]));
    for (const p of early.points) {
      const q = lateByRow.get(p.row);
      if (q) expect([q.x, q.y]).toEqual([p.x, p.y]);
    }
    // Kayıt kipi aynı durumda kayardı (taban en küçük koordinat).
    const recEarly = trackGridPoints({ rows: rows.slice(0, 170), track: outAndBack(6), signalOf, vectorOf, headingOf, corridorM: 0 });
    const recLate = trackGridPoints({ rows: rows.slice(0, 290), track: outAndBack(18), signalOf, vectorOf, headingOf, corridorM: 0 });
    const recLateByRow = new Map(recLate.points.map((p) => [p.row, p]));
    expect(recEarly.points.some((p) => recLateByRow.get(p.row) && recLateByRow.get(p.row).x !== p.x)).toBe(true);
  });

  it("taban yalnız baştaki duruş: bitiş duruşu belirince değerler kaymaz", () => {
    const rows = recording({ drift: 300 });
    const out = trackGridPoints({ rows, track: straightTrack(), signalOf, vectorOf, headingOf, live: true });
    expect(out.ok).toBe(true);
    expect(out.stats.referenceSource).toBe("start");
    expect(out.stats.refEnd).toBeNull();
  });
});
