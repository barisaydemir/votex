import { describe, expect, it } from "vitest";
import {
  MAG_DEFAULT_STEP_M,
  POSITION_STATUS,
  applyMagneticTrackToMap,
  createMagneticPositionTracker,
  createPositionCalibration,
  estimateMagneticTrack,
  magneticPositionNote,
  positionUncertainty,
  radToDeg,
  tiltCompensatedHeading,
} from "../magneticPosition.js";
import { planMapModel } from "../../live/livePlanMap.js";

/** 12 kanallı ham satır: ivme #1–#3, anomali #4–#6, manyetometre #7–#9. */
function row({ ax = 0, ay = 0, az = 1050, mx = 250, my = 0, mz = 0, a = 10 } = {}) {
  return [ax, ay, az, a, a, a, mx, my, mz, 0, 0, 0];
}

/**
 * Düz cihaz, ileri +X: baş 0 → kuzey; baş 90 → doğu (kuzey gövde +Y'sinde).
 *
 * İşaret kuralı TEK kaynaktan (`ui/live/heading.js`): +Y = yerçekimine göre
 * sol eksen (`u × x`). Doğuya bakan cihazda kuzey SOLda (+Y) kalır — eski
 * fixture −Y yazıyordu ve pusula başı canlı başla ters okunuyordu
 * (`reports/canli-sinyal/yon-tersligi.md`).
 */
function magneticForHeading(deg) {
  // 0.4.803: cihaz +x'in azimutu ψ = deg − 90° (gösterim ekseni +y);
  // kuzeyin cihaz çerçevesindeki bileşeni (cosψ, −sinψ).
  const psi = ((deg - 90) * Math.PI) / 180;
  return row({ mx: 250 * Math.cos(psi), my: -250 * Math.sin(psi) });
}

describe("tiltCompensatedHeading — manyetometre #7–#9", () => {
  it("düz cihazda kuzey/doğu/güney/batı başını verir", () => {
    // 0.4.803 fiziği: kuzey gövde +y'deyken CİHAZ +y kuzeye bakar → ekran 0°;
    // kuzey gövde +x'teyken cihazın baktığı +y ekseni DOĞUya bakar → 90°.
    const east = tiltCompensatedHeading([0, 0, 1050], [250, 0, 0]);
    const north = tiltCompensatedHeading([0, 0, 1050], [0, 250, 0]);
    const west = tiltCompensatedHeading([0, 0, 1050], [-250, 0, 0]);
    const south = tiltCompensatedHeading([0, 0, 1050], [0, -250, 0]);
    expect(north.ok).toBe(true);
    expect(north.headingDeg).toBeCloseTo(0, 6);
    expect(east.headingDeg).toBeCloseTo(90, 6);
    expect(south.headingDeg).toBeCloseTo(180, 6);
    expect(west.headingDeg).toBeCloseTo(270, 6);
  });

  it("düşey manyetik bileşen başı değiştirmez (eğim telafisi)", () => {
    const flat = tiltCompensatedHeading([0, 0, 1050], [250, 0, 0]);
    const tiltedField = tiltCompensatedHeading([0, 0, 1050], [250, 0, 180]);
    expect(tiltedField.ok).toBe(true);
    expect(tiltedField.headingDeg).toBeCloseTo(flat.headingDeg, 6);
  });

  it("cihaz yatıkken de baş aynı kalır (yerçekimiyle eğim telafisi)", () => {
    // 30° yatış: ivme #2/#3'e yerçekimi bileşeni biner; baş değişmez.
    const flat = tiltCompensatedHeading([0, 0, 1050], [250, 0, 0]);
    const tilted = tiltCompensatedHeading([0, 525, 909], [250, 0, 0]);
    expect(tilted.ok).toBe(true);
    expect(tilted.headingDeg).toBeCloseTo(flat.headingDeg, 4);
  });

  it("anomali #4–#6 başı bozmaz (pusula #7–#9'dan okunur)", () => {
    const clean = tiltCompensatedHeading([0, 0, 1050], [250, 0, 0]);
    // #4–#6 aynı satırda 10 kat şişse bile bu fonksiyona hiç girmiyor.
    const noisy = row({ a: 900 });
    const fromNoisy = tiltCompensatedHeading(noisy.slice(0, 3), noisy.slice(6, 9));
    expect(fromNoisy.headingDeg).toBeCloseTo(clean.headingDeg, 6);
  });

  it("manyetik alan neredeyse düşeyse baş UYDURMAZ", () => {
    const result = tiltCompensatedHeading([0, 0, 1050], [0, 0, 250]);
    expect(result.ok).toBe(false);
    expect(result.headingDeg).toBeNull();
    // Sebep TEK kaynaktan (`ui/live/heading`): yatay bileşen yok = yerçekimine paralel.
    expect(result.reason).toContain("paralel");
  });

  it("eksik/bozuk üçlüde baş yok", () => {
    expect(tiltCompensatedHeading([0, 0], [250, 0, 0]).ok).toBe(false);
    expect(tiltCompensatedHeading([0, 0, NaN], [250, 0, 0]).ok).toBe(false);
    expect(tiltCompensatedHeading([0, 0, 0], [250, 0, 0]).ok).toBe(false);
  });

  it("headingSign yönü çevirir (montaj işareti)", () => {
    // İşaret HAM açıya uygulanır, +90° sabiti en sonda eklenir (ψ = 270 → 0/180).
    const plus = tiltCompensatedHeading([0, 0, 1050], [0, 250, 0], { headingSign: 1 });
    const minus = tiltCompensatedHeading([0, 0, 1050], [0, 250, 0], { headingSign: -1 });
    expect(plus.headingDeg).toBeCloseTo(0, 6);
    expect(minus.headingDeg).toBeCloseTo(180, 6);
  });
});

/** Adım darbeleri: 3 örnek yükselen ivme, arada 9 örnek taban. */
function walkingRows({ steps = 4, headingDeg = 90 } = {}) {
  const rows = [];
  for (let i = 0; i < 40; i += 1) rows.push(magneticForHeading(headingDeg));
  for (let s = 0; s < steps; s += 1) {
    for (let k = 0; k < 3; k += 1) {
      const step = magneticForHeading(headingDeg);
      step[2] = 1050 + 90 - k * 20;
      rows.push(step);
    }
    for (let k = 0; k < 10; k += 1) rows.push(magneticForHeading(headingDeg));
  }
  return rows;
}

describe("estimateMagneticTrack — adım × baş", () => {
  it("doğuya yürüyüşte x artar, y yerinde kalır; göreli ve varsayım işaretlenir", () => {
    const track = estimateMagneticTrack({ rows: walkingRows({ steps: 4, headingDeg: 90 }) });
    expect(track.ok).toBe(true);
    expect(track.relative).toBe(true);
    expect(track.assumedStepLength).toBe(true);
    expect(track.stepLengthM).toBeCloseTo(MAG_DEFAULT_STEP_M, 6);
    expect(track.steps).toBeGreaterThanOrEqual(4);
    expect(track.x).toBeGreaterThan(2);
    expect(Math.abs(track.y)).toBeLessThan(0.2);
    expect(track.points.length).toBe(track.steps + 1);
    expect(track.points[0]).toEqual({ x: 0, y: 0, step: 0, headingDeg: null });
  });

  it("kuzeye yürüyüşte y artar (harita kuzeyi)", () => {
    const track = estimateMagneticTrack({ rows: walkingRows({ steps: 4, headingDeg: 0 }) });
    expect(track.ok).toBe(true);
    expect(track.y).toBeGreaterThan(2);
    expect(Math.abs(track.x)).toBeLessThan(0.2);
  });

  it("adım yoksa konum ÜRETMEZ (manyetik baş tek başına konum değil)", () => {
    const still = Array.from({ length: 120 }, () => row());
    const track = estimateMagneticTrack({ rows: still });
    expect(track.ok).toBe(false);
    expect(track.steps).toBe(0);
    expect(track.points).toHaveLength(1);
    expect(track.reason).toContain("adım algılanmadı");
  });

  it("yeterli satır yoksa ölçüm yapmaz", () => {
    const track = estimateMagneticTrack({ rows: walkingRows().slice(0, 10) });
    expect(track.ok).toBe(false);
    expect(track.reason).toContain("yeterli satır yok");
  });

  it("adım boyu verilirse varsayım işareti kalkar", () => {
    const track = estimateMagneticTrack({ rows: walkingRows(), stepLengthM: 0.8 });
    expect(track.ok).toBe(true);
    expect(track.assumedStepLength).toBe(false);
    expect(track.x).toBeCloseTo(track.steps * 0.8, 4);
  });
});

describe("createMagneticPositionTracker — canlı akış", () => {
  it("satır satır aynı sonucu üretir ve resetlenebilir", () => {
    const tracker = createMagneticPositionTracker();
    for (const r of walkingRows({ steps: 3, headingDeg: 180 })) tracker.pushRow(r);
    const snap = tracker.snapshot();
    expect(snap.ok).toBe(true);
    expect(snap.y).toBeLessThan(-1);
    tracker.reset();
    expect(tracker.snapshot().steps).toBe(0);
    expect(tracker.snapshot().points).toHaveLength(1);
  });

  it("bozuk satır akışı durdurmaz, sebebi taşır", () => {
    const tracker = createMagneticPositionTracker();
    tracker.pushRow([1, 2]);
    tracker.pushRow(row({ mx: NaN }));
    const snap = tracker.snapshot();
    expect(snap.ok).toBe(false);
    expect(snap.rows).toBe(0);
  });
});

describe("applyMagneticTrackToMap + künye", () => {
  const track = estimateMagneticTrack({ rows: walkingRows({ steps: 4, headingDeg: 90 }) });

  it("çerçeve merkezine çapalar; kuzey haritada yukarı (y azalır)", () => {
    const applied = applyMagneticTrackToMap(track, {
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
    });
    expect(applied.ok).toBe(true);
    expect(applied.points[0]).toEqual({ x: 105, y: 210, step: 0 });
    expect(applied.points.at(-1).x).toBeGreaterThan(107);
    expect(applied.points.at(-1).y).toBeCloseTo(210, 3);
  });

  it("statik çıpa çözümünü tek imleç olarak çerçeve merkezine oturtur", () => {
    const applied = applyMagneticTrackToMap({
      ok: true,
      mode: "anchor-trilateration",
      position: { x: 2, y: -1 },
      points: [],
    }, {
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
    });
    expect(applied.ok).toBe(true);
    expect(applied.points).toEqual([{ x: 107, y: 211, step: 0 }]);
  });

  it("çerçeve yoksa yerleştirmez", () => {
    expect(applyMagneticTrackToMap(track, { origin: { x: 0, y: 0 } }).ok).toBe(false);
    expect(applyMagneticTrackToMap({ ...track, ok: false }, {})).toBeNull();
  });

  it("konum 2B harita modeline imleç + iz olarak girer", () => {
    const applied = applyMagneticTrackToMap(track, {
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
    });
    const model = planMapModel({
      frame: { widthM: 10, lengthM: 20 },
      origin: { x: 100, y: 200 },
      gridRes: 4,
      cells: [],
      points: applied.points,
    });
    expect(model.cursor).not.toBeNull();
    expect(model.cursor.inside).toBe(true);
    expect(model.cursor.u).toBeGreaterThan(0.5);
    expect(model.trail.length).toBeGreaterThan(1);
    expect(model.last.x).toBeGreaterThan(100);
  });

  it("künye sayıları ve göreli/varsayım sınırını yazar", () => {
    const text = magneticPositionNote(track);
    expect(text).toContain("sensör izi");
    expect(text).toContain("son adım 4");
    expect(text).toContain("adım");
    expect(text).toContain("m varsayım");
    expect(text).toContain("göreli");
    expect(text).toContain("kalibrasyonsuz");
    expect(text).toContain("belirsizlik ±");
    // Koordinat künyede: radar merkezine göre x/y (yalnız adım sayısı değil).
    expect(text).toContain("merkezden (");
    expect(text).toContain(" m");
    expect(magneticPositionNote({ ok: false, reason: "adım yok" })).toContain("adım yok");
    // CANLI localizer raporu gerekçeyi taşır: künye onu tercih eder.
    expect(magneticPositionNote({
      ok: false,
      reason: "eski sebep",
      localization: { unknownReason: "adım algılanmadı — satır konum güncellemedi" },
    })).toContain("adım algılanmadı — satır konum güncellemedi");
  });

  it("radToDeg 0..360 aralığında", () => {
    expect(radToDeg(-Math.PI / 2)).toBeCloseTo(270, 6);
    expect(radToDeg(Math.PI)).toBeCloseTo(180, 6);
  });
});

describe("konum kalibrasyonu + belirsizlik (ayrı modül sözleşmesi)", () => {
  it("çıpa ve ölçülmüş adım birlikte verilince KALİBRE olur; biri eksikse göreli kalır", () => {
    const partial = createPositionCalibration({ stepLengthM: 0.8 });
    expect(partial.calibrated).toBe(false);
    expect(partial.status).toBe(POSITION_STATUS.UNCALIBRATED);
    expect(partial.reasons.join(" ")).toContain("çıpa");
    // Hata payı verilmezse KALİBRASYONSUZ geniş varsayılanlar (null → 0 değil).
    expect(partial.stepLengthErrorRatio).toBeCloseTo(0.2, 6);
    expect(partial.headingErrorDeg).toBeCloseTo(10, 6);
    // Çözülmüş kısmi nesne izleyiciye AYNEN geçer: varsayılan 0,65 m adım
    // yeniden "ölçülmüş" sayılıp kalibre durumunu açmamalı.
    const track = estimateMagneticTrack({ rows: walkingRows({ steps: 3 }), calibration: partial });
    expect(track.calibrated).toBe(false);
    expect(track.calibrationStatus).toBe(POSITION_STATUS.UNCALIBRATED);
    // Adım boyu VERİLDİ (0,8 m) → varsayım değil; eksik olan çıpadır.
    expect(track.assumedStepLength).toBe(false);

    // Yalnız çıpa verilirse ölçek hâlâ varsayım: mutlak koordinat iddiası yok.
    const originOnly = createPositionCalibration({ originM: { x: 3, y: 4 } });
    const originTrack = estimateMagneticTrack({ rows: walkingRows({ steps: 3 }), calibration: originOnly });
    expect(originTrack.calibrated).toBe(false);
    expect(originTrack.relative).toBe(true);
    expect(originTrack.assumedStepLength).toBe(true);
    expect(magneticPositionNote(originTrack)).toContain("göreli");

    const full = createPositionCalibration({ originM: { x: 10, y: 20 }, stepLengthM: 0.8 });
    expect(full.calibrated).toBe(true);
    expect(full.status).toBe(POSITION_STATUS.CALIBRATED);
    expect(full.stepLengthSource).toBe("measured");
    // Kalibreli varsayılan hata payı DAR (2% / 1,5°), kalibrasyonsuzla aynı değil.
    expect(full.stepLengthErrorRatio).toBeCloseTo(0.02, 6);
    expect(full.headingErrorDeg).toBeCloseTo(1.5, 6);
  });

  it("kalibre iz çıpadan başlar, mutlak x/y üretir; künye 'kalibre' yazar", () => {
    const calibration = createPositionCalibration({
      originM: { x: 10, y: 20 },
      stepLengthM: 0.8,
      stepLengthErrorRatio: 0.01,
      headingErrorDeg: 0.5,
    });
    expect(calibration.stepLengthErrorRatio).toBeCloseTo(0.01, 6);
    expect(calibration.headingErrorDeg).toBeCloseTo(0.5, 6);
    const track = estimateMagneticTrack({
      rows: walkingRows({ steps: 4, headingDeg: 90 }),
      calibration,
    });
    expect(track.ok).toBe(true);
    expect(track.relative).toBe(false);
    expect(track.calibrationStatus).toBe(POSITION_STATUS.CALIBRATED);
    expect(track.points[0]).toMatchObject({ x: 10, y: 20, step: 0 });
    expect(track.x).toBeGreaterThan(12);
    expect(track.uncertaintyM).toBeGreaterThan(0);
    expect(track.verticalAvailable).toBe(false);
    const text = magneticPositionNote(track);
    expect(text).toContain("kalibre");
    expect(text).not.toContain("göreli");
    expect(text).toContain("sensör izi");
    expect(text).toContain("adım kalibrasyonu ±%1");
    expect(text).toContain("baş drifti ±0,5°");

    // Aynı adım/yolda kalibrasyonsuz iz ÇOK daha geniş olmalı.
    const rawTrack = estimateMagneticTrack({ rows: walkingRows({ steps: 4, headingDeg: 90 }) });
    expect(track.uncertaintyM).toBeLessThan(rawTrack.uncertaintyM);
  });

  it("veri yetersizken durum INSUFFICIENT olur ve künye sebebi yazar", () => {
    const track = estimateMagneticTrack({ rows: walkingRows().slice(0, 10) });
    expect(track.ok).toBe(false);
    expect(track.calibrationStatus).toBe(POSITION_STATUS.INSUFFICIENT);
    const text = magneticPositionNote(track);
    expect(text).toContain("veri yetersiz");
    expect(text).toContain("yeterli satır yok");
  });

  it("belirsizlik adım sayısıyla büyür, yolun yüzdesi olarak raporlanır", () => {
    const few = positionUncertainty({ steps: 4, stepLengthM: 0.65, pathM: 2.6 }).totalM;
    const many = positionUncertainty({ steps: 42, stepLengthM: 0.65, pathM: 27.3 }).totalM;
    expect(few).toBeGreaterThan(0);
    expect(many).toBeGreaterThan(few);
    const track = estimateMagneticTrack({ rows: walkingRows({ steps: 6 }) });
    expect(track.driftPct).toBeGreaterThan(0);
    expect(track.driftPct).toBeLessThan(100);
  });

  it("kalibrasyonsuz belirsizlik GENİŞ, kalibreli DAR; fark bileşenlerden gelir", () => {
    const base = { steps: 42, stepLengthM: 0.65, pathM: 27.3 };
    const raw = positionUncertainty(base);
    const calibrated = positionUncertainty({
      ...base,
      stepLengthErrorRatio: 0.01,
      headingErrorDeg: 0.5,
      headingRandomDeg: 1,
    });
    // Varsayılan adım hatası %20 ve baş drifti 10° → yolun ~%25'i.
    expect(raw.totalM).toBeGreaterThan(5);
    expect(raw.stepLengthErrorRatio).toBeCloseTo(0.2, 6);
    expect(raw.headingErrorDeg).toBeCloseTo(10, 6);
    expect(raw.stepM).toBeCloseTo(5.46, 2);
    expect(raw.headingM).toBeCloseTo(4.74, 2);
    // Kalibrasyon girdisindeki gerçek hata payı daraltır.
    expect(calibrated.totalM).toBeLessThan(1);
    expect(calibrated.totalM).toBeLessThan(raw.totalM / 3);
  });

  it("belirsizlik %25 → %50 → %100 ilerlemede MONOTON büyür", () => {
    const at = (steps, pathM) => positionUncertainty({ steps, stepLengthM: 0.65, pathM }).totalM;
    const quarter = at(10, 6.5);
    const half = at(21, 13.65);
    const full = at(42, 27.3);
    expect(quarter).toBeLessThan(half);
    expect(half).toBeLessThan(full);
  });

  it("künye belirsizliğin KAYNAĞINI yazar: adım varsayımı yüzdesi + baş drifti", () => {
    const track = estimateMagneticTrack({ rows: walkingRows({ steps: 6 }) });
    const text = magneticPositionNote(track);
    expect(text).toContain("belirsizlik ±");
    expect(text).toContain("adım varsayımı ±%20");
    expect(text).toContain("baş drifti ±10°");
    expect(text).toContain("kalibrasyonsuz");
    expect(text).toContain("göreli");
  });

  it("iz sıçramaz: ardışık noktalar arası mesafe adım boyunu AŞMAZ", () => {
    const track = estimateMagneticTrack({ rows: walkingRows({ steps: 8, headingDeg: 45 }) });
    expect(track.ok).toBe(true);
    for (let i = 1; i < track.points.length; i += 1) {
      const a = track.points[i - 1];
      const b = track.points[i];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(track.stepLengthM + 1e-9);
    }
  });
});
