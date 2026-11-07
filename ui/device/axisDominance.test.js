import { describe, expect, it } from "vitest";
import {
  AXIS_GATE_MAX,
  AXIS_GATE_MIN,
  axisBand,
  axisCalibrationText,
  axisCandidates,
  axisGateText,
  axisNumber,
  recommendAxisGate,
} from "./axisDominance.js";
import { identifyColumns } from "./identityProbe.js";

/** Tepki nesnesi — yalnız ölçümün okuduğu alanlar. */
const hit = (peakZ, extra = {}) => ({ available: true, peakZ, retainedZ: 0, keepRatio: 0.05, excursions: 2, ...extra });
const idle = () => ({ available: true, peakZ: 0.5, retainedZ: 0, keepRatio: 0.9, excursions: 0 });

/** Eksen penceresi: `peaks[index] = z` (verilmeyen sütun sessiz). */
const window_ = (peaks = {}) => {
  const width = Math.max(...Object.keys(peaks).map(Number), 5) + 1;
  return Array.from({ length: width }, (_, i) => (peaks[i] === undefined ? idle() : hit(peaks[i])));
};

describe("axisCandidates — sütun başına kendi/öteki oranı", () => {
  it("kendi eksenindeki tepkiyi öteki eksenlerin en büyüğüne böler ve güce göre sıralar", () => {
    const table = axisCandidates(
      { magnet_x: window_({ 3: 100 }), magnet_y: window_({ 3: 10 }) },
      { axisLetter: (id) => id.slice(-1).toUpperCase() },
    );
    const x = table.find((entry) => entry.id === "magnet_x");
    expect(x.axis).toBe("X");
    expect(x.rows[0]).toMatchObject({ index: 3, own: 100, other: 10, ratio: 10, solo: false });
    // Sıra GÜCE göre azalan: ilk satır en güçlü sütun.
    expect(x.rows[0].own).toBeGreaterThanOrEqual(x.rows[1].own);
  });

  it("öteki eksende HİÇ tepki yoksa oran sonsuzdur ve `solo` işaretlenir (finit sayı uydurulmaz)", () => {
    const silent = Array.from({ length: 6 }, () => ({ available: false }));
    const table = axisCandidates({ magnet_x: window_({ 2: 40 }), magnet_y: silent });
    const x = table.find((entry) => entry.id === "magnet_x");
    expect(x.rows[0].ratio).toBe(Infinity);
    expect(x.rows[0].solo).toBe(true);
  });

  it("`qualifies` kapısı ENJEKTE edilir: kapıyı geçmeyen sütun aday olmaz", () => {
    const table = axisCandidates(
      { magnet_x: window_({ 1: 100, 2: 8 }) },
      { qualifies: (r) => r.peakZ >= 50 },
    );
    expect(table[0].rows.map((row) => row.index)).toEqual([1]);
  });
});

describe("axisBand — kazanan / sızma ve bant", () => {
  it("kazanan eşiği geçen en güçlü sütundur; sızma AYNI sütunun öteki penceredeki oranıdır", () => {
    const table = axisCandidates({
      magnet_x: window_({ 0: 100, 1: 30 }),
      magnet_y: window_({ 2: 90 }),
      magnet_z: window_({ 3: 80 }),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const band = axisBand(table, { threshold: 1.25 });
    const x = band.axes.find((a) => a.id === "magnet_x");
    expect(x.best.index).toBe(0);
    expect(x.winner.index).toBe(0);
    // #1 X penceresinde güçlü, Y/Z penceresinde neredeyse sessiz → sızma küçük.
    expect(x.leak).toBeLessThan(1);
    expect(band.ownMin).toBeGreaterThan(1.25);
    expect(band.feasible).toBe(true);
  });

  it("sızma kazananı geçiyorsa bant BOŞTUR (ayrım kanıtlanmadı)", () => {
    // #1 kendi ekseninde 10/1 = 10×; #2 ise 9/0,5 = 18× — ikinci sıradaki sütun
    // birinciden DAHA baskın görünüyor, yani bant (sızma < kendi) boş.
    const table = axisCandidates({
      magnet_x: window_({ 0: 10, 1: 9 }),
      magnet_y: window_({ 0: 1, 1: 0.5 }),
      magnet_z: window_({}),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const band = axisBand(table, { threshold: 1 });
    expect(band.feasible).toBe(false);
    expect(band.leakMax).toBeGreaterThan(band.ownMin);
  });

  it("eşiği geçen sütun yoksa `passed:false` olur ama ORAN yine ölçülür (1×)", () => {
    const table = axisCandidates({ magnet_x: window_({ 0: 10 }), magnet_y: window_({ 0: 10 }) }, {});
    const band = axisBand(table, { threshold: 1.25 });
    const x = band.axes.find((a) => a.id === "magnet_x");
    expect(x.passed).toBe(false);
    expect(x.winner).toBeNull();
    expect(x.ratio).toBe(1);
    expect(band.ownMin).toBe(1);
  });
});

describe("recommendAxisGate — banttan eşik önerisi", () => {
  it("bandın geometrik ortasını önerir ve iki sınırı gerekçede yazar", () => {
    const table = axisCandidates({
      magnet_x: window_({ 0: 100, 1: 20 }),
      magnet_y: window_({ 2: 100 }),
      magnet_z: window_({ 3: 100 }),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const band = axisBand(table, { threshold: 1.25 });
    const rec = recommendAxisGate(band);
    expect(rec.ok).toBe(true);
    // Kazananlar tavana kırpılır (3×); sızma ~1'in altında → taban AXIS_GATE_MIN.
    expect(rec.recommended).toBe(Math.round(Math.sqrt(AXIS_GATE_MIN * AXIS_GATE_MAX) * 100) / 100);
    expect(rec.reason).toContain("sızma");
  });

  it("bant boşsa eşik ÜRETMEZ ve ölçülen sayıları sebep yazar", () => {
    const table = axisCandidates({
      magnet_x: window_({ 0: 10, 1: 9 }),
      magnet_y: window_({ 0: 1, 1: 0.5 }),
      magnet_z: window_({}),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const rec = recommendAxisGate(axisBand(table, { threshold: 1 }));
    expect(rec.ok).toBe(false);
    expect(rec.recommended).toBeNull();
    expect(rec.reason).toMatch(/sızma .* ≥ kendi/);
  });

  it("tek eksen ölçüldüyse eşik önermez (ayrım iki eksen ister)", () => {
    const table = axisCandidates({ magnet_x: window_({ 0: 100 }) }, { axisLetter: () => "X" });
    const rec = recommendAxisGate(axisBand(table, { threshold: 1.25 }));
    expect(rec.ok).toBe(false);
    expect(rec.reason).toContain("tek eksen");
  });
});

describe("axisGateText — panel/rapor satırı", () => {
  it("eksen başına oranı, işareti, sütunu ve eşiği tek satırda yazar", () => {
    const table = axisCandidates({
      magnet_x: window_({ 3: 100 }),
      magnet_y: window_({ 3: 10 }),
      magnet_z: window_({ 4: 100 }),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const text = axisGateText(axisBand(table, { threshold: 1.25 }));
    expect(text).toMatch(/^eksen baskınlığı: /);
    expect(text).toContain("X 10,00× ✓ (#4)");
    expect(text).toContain("Y 0,10× ✗ (#4)");
    expect(text).toContain("eşik 1,25×");
  });

  it("işaret ve sayı AYNI sütundan gelir: kazanan, en güçlü sütundan farklıysa kazanan yazılır", () => {
    // #1 üç pencerede de büyük (karesi 1,00×) — en güçlü sütun ama AYIRMIYOR.
    // #2 yalnız X'te tepki veriyor (200×) — eşiği geçen ve KARARI veren sütun bu.
    const table = axisCandidates({
      magnet_x: window_({ 0: 500, 1: 100 }),
      magnet_y: window_({ 0: 500 }),
      magnet_z: window_({ 0: 500 }),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const band = axisBand(table, { threshold: 1.25 });
    const x = band.axes.find((a) => a.id === "magnet_x");
    expect(x.best.index).toBe(0);
    expect(x.winner.index).toBe(1);
    const text = axisGateText(band);
    expect(text).toContain("X 200,00× ✓ (#2)");
    // Kazanan yoksa en güçlü sütun ✗ olarak yazılır (işaret sayıyla çelişmez).
    expect(text).toContain("Y 1,00× ✗ (#1)");
  });

  it("eksen harfi yoksa satır üretmez (eski tek pencere)", () => {
    const table = axisCandidates({ magnet: window_({ 0: 50 }) }, {});
    expect(axisGateText(axisBand(table, { threshold: 1.25 }))).toBe("");
  });

  it("sonsuz oranı ∞ yazar, sayıyı uydurmaz", () => {
    expect(axisNumber(Infinity)).toBe("∞");
    expect(axisNumber(1.5, 1)).toBe("1,5");
  });
});

describe("axisCalibrationText — ölçülen bant ve öneri", () => {
  it("bandı ve ondan çıkan öneriyi, koddaki değerle birlikte yazar", () => {
    const table = axisCandidates({
      magnet_x: window_({ 0: 100 }),
      magnet_y: window_({ 2: 100 }),
      magnet_z: window_({ 3: 100 }),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const text = axisCalibrationText(axisBand(table, { threshold: 1.25 }), { current: 1.25 });
    expect(text).toMatch(/^kalibrasyon: bant /);
    expect(text).toContain("öneri");
    expect(text).toContain("kodda 1,25×");
  });

  it("bant boşsa öneri YAZMAZ, sebebi yazar", () => {
    const table = axisCandidates({
      magnet_x: window_({ 0: 10, 1: 9 }),
      magnet_y: window_({ 0: 1, 1: 0.5 }),
      magnet_z: window_({}),
    }, { axisLetter: (id) => id.slice(-1).toUpperCase() });
    const text = axisCalibrationText(axisBand(table, { threshold: 1 }), { current: 1.25 });
    expect(text).toContain("desteklemiyor");
    expect(text).not.toContain("öneri");
  });
});

// ── UÇTAN UCA: pencereler → identifyColumns → ölçülen eksen satırı ──

const jit = (i, amp, seed) => Math.sin((i + 1) * (1.91 + seed * 0.37)) * amp;

/** 6 sütunlu satır; `spike` verilen sütunlara z sıçraması ekler. */
function row(i, { spikes = {}, posX = 100 } = {}) {
  const base = [i, posX, 200, 10 + jit(i, 1, 1), 10 + jit(i, 1, 2), 10 + jit(i, 1, 3), -100, -120, -80, 900, 0, 100];
  for (const [col, amp] of Object.entries(spikes)) {
    const phase = i % 20;
    const on = phase < 6 ? amp : 0;
    base[Number(col)] += on + jit(i, 1, Number(col));
  }
  return base;
}

const rowsOf = (n, opts) => Array.from({ length: n }, (_, i) => row(i, opts));

describe("identifyColumns — eksen ölçümü panel satırına taşınır", () => {
  it("üç eksen ayrışınca `axisGateText` ÖLÇÜLEN oranı ve eşiği yazar", () => {
    const result = identifyColumns({
      names: ["#1", "#2", "#3", "#4", "#5", "#6"],
      windows: {
        stance: rowsOf(60),
        magnet_x: rowsOf(60, { spikes: { 3: 400 } }),
        magnet_y: rowsOf(60, { spikes: { 4: 400 } }),
        magnet_z: rowsOf(60, { spikes: { 5: 400 } }),
      },
    });
    expect(result.measured).toBe(true);
    expect(result.axisGateText).toContain("X ");
    expect(result.axisGateText).toContain("Y ");
    expect(result.axisGateText).toContain("Z ");
    expect(result.axisBand?.axes?.length).toBe(3);
    expect(result.axisCalibrationText).toContain("kalibrasyon:");
  });

  it("mıknatıs bir sütun KÜMESİNİ oynatıyorsa not ne yapılacağını da yazar", () => {
    const result = identifyColumns({
      names: ["#1", "#2", "#3", "#4", "#5", "#6"],
      windows: {
        stance: rowsOf(60),
        magnet_x: rowsOf(60, { spikes: { 2: 400, 3: 380, 4: 360, 5: 340 } }),
        magnet_y: rowsOf(60, { spikes: { 2: 380, 3: 360, 4: 340, 5: 320 } }),
        magnet_z: rowsOf(60, { spikes: { 2: 360, 3: 340, 4: 320, 5: 300 } }),
      },
    });
    expect(result.measured).toBe(true);
    expect(result.noteText).toContain("bitişik sütun tepki verdi");
    expect(result.noteText).toContain("TEK yönden ve daha uzaktan");
  });

  it("eksen ayrışmazsa sebep ÖLÇÜLEN oranları taşır (sayı yine gelir)", () => {
    const same = { spikes: { 3: 400 } };
    const result = identifyColumns({
      names: ["#1", "#2", "#3", "#4", "#5", "#6"],
      windows: {
        stance: rowsOf(60),
        magnet_x: rowsOf(60, same),
        magnet_y: rowsOf(60, same),
        magnet_z: rowsOf(60, same),
      },
    });
    expect(result.measured).toBe(true);
    expect(result.noteText).toContain("mıknatıs eksenleri ayrışmadı");
    expect(result.noteText).toContain("ölçülen eksen baskınlığı");
    expect(result.axisGateText).toContain("✗");
  });
});
