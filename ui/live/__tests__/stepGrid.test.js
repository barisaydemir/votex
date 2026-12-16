/**
 * stepGrid.test.js — sıra ızgarası (konum kanalı yokken canlı harita).
 *
 * Kilitlenen sözleşmeler:
 *  - sayaç sütunu YALNIZ gerçekten sayıyorsa seçilir (sabit/gürültülü sütun değil),
 *  - hücre numarası TEK kaynaktan (`legacyGridTemplate.displayStepIndexForCell`)
 *    gelir: 1 sol sütunun ALT ucundadır, sütunlar serpantin devam eder,
 *  - not metre iddiası taşımaz ("hücreler tarama SIRASIDIR"),
 *  - CANLI hat bu yolu konum kapısı reddettiğinde kullanır (ikinci kural yok).
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  STEP_COLUMN_MIN_SAMPLES,
  STEP_GRID_FREEZE,
  STEP_GRID_MAX_CELLS,
  STEP_GRID_NOTE,
  STEP_GRID_SEQUENCE_NOTE,
  findStepColumn,
  fitStepGridToBox,
  pickSignalIndex,
  resolveStepGridShape,
  stepGridPoints,
} from "../stepGrid.js";
import { displayStepIndexForCell } from "../../viewer/legacyGridTemplate.js";

/** `n` adımlık sayaç sütunu + tek değer sütunu. */
const rowsOf = (n, value = (i) => 100 + i) =>
  Array.from({ length: n }, (_, i) => [i + 1, value(i), 7]);

describe("findStepColumn", () => {
  it("tam +1 ilerleyen sütunu bulur", () => {
    expect(findStepColumn(rowsOf(12))).toBe(0);
  });

  it("sabit sütunu sayaç sanmaz", () => {
    const rows = Array.from({ length: 12 }, () => [5, 5, 5]);
    expect(findStepColumn(rows)).toBeNull();
  });

  it("gürültülü/karışık sütunu sayaç sanmaz", () => {
    const rows = Array.from({ length: 20 }, (_, i) => [(i * 7) % 13, 3, 4]);
    expect(findStepColumn(rows)).toBeNull();
  });

  it("çok az örnekte karar vermez", () => {
    expect(findStepColumn(rowsOf(STEP_COLUMN_MIN_SAMPLES - 1))).toBeNull();
  });

  it("sayaç ikinci sütundaysa orayı bulur", () => {
    const rows = Array.from({ length: 10 }, (_, i) => [900 - i, i + 1]);
    expect(findStepColumn(rows)).toBe(1);
  });
});

describe("stepGridPoints", () => {
  it("adımları serpantin hücrelere yerleştirir (numara tek kaynaktan)", () => {
    const rows = rowsOf(8);
    const grid = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, cols: 4 });
    expect(grid.ok).toBe(true);
    expect(grid.points).toHaveLength(8);
    expect(grid.colCount).toBe(4);
    expect(grid.rowCount).toBe(2);
    // 4×2 ızgarada hücre numarası: 1 sol sütunun ALT ucunda.
    expect(displayStepIndexForCell(0, 0, 2, 4)).toBe(1);
    const first = grid.points.find((p) => p.step === 1);
    expect(first.x).toBe(0.5); // sol sütun merkezi
    expect(first.y).toBe(0.5); // alt satır merkezi (+Y yukarı)
    // 2. adım aynı sütunda bir üst hücre.
    const second = grid.points.find((p) => p.step === 2);
    expect(second.x).toBe(0.5);
    expect(second.y).toBe(1.5);
    // 3. adım komşu sütunun ÜST ucundan devam eder (serpantin).
    const third = grid.points.find((p) => p.step === 3);
    expect(third.x).toBe(1.5);
    expect(third.y).toBe(1.5);
  });

  it("ölçülen değeri noktaya taşır ve tüm hücreler tekil", () => {
    const rows = rowsOf(9, (i) => 250 + i);
    const grid = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, cols: 3 });
    expect(grid.points.map((p) => p.magnetic)).toEqual([250, 251, 252, 253, 254, 255, 256, 257, 258]);
    const cells = new Set(grid.points.map((p) => `${p.x}|${p.y}`));
    expect(cells.size).toBe(9);
  });

  it("signalOf verilirse hücre değeri |B|'den okunur (bx sütunu 0 olsa da)", () => {
    // Ölçülen kusur: sinyal tek eksenden (bx) alınınca gerçek kayıtta hücrelerin
    // çoğu 0 → tespit 0. |B| = hypot(üç eksen) sinyali taşır.
    const rows = Array.from({ length: 9 }, (_, i) => [i + 1, 0, 0, 0, 900 + i]);
    const grid = stepGridPoints({
      rows,
      stepIndex: 0,
      valueIndex: 1, // eski yol: sıfır sütunu
      signalOf: (row) => Math.hypot(row[2], row[3], row[4]),
    });
    expect(grid.ok).toBe(true);
    expect(grid.points.every((p) => p.magnetic >= 900)).toBe(true);
  });

  it("signalOf okunamayan satırda değer UYDURMAZ (null)", () => {
    const rows = Array.from({ length: 6 }, (_, i) => [i + 1, 5, 5, 5]);
    const grid = stepGridPoints({
      rows,
      stepIndex: 0,
      signalOf: (row) => (row[0] === 3 ? null : Math.hypot(row[1], row[2], row[3])),
    });
    const missing = grid.points.find((p) => p.step === 3);
    expect(missing.magnetic).toBeNull();
    expect(grid.points.filter((p) => p.magnetic === null)).toHaveLength(1);
  });

  it("ızgara kapasitesini aşan adımı ATAR ve sayar", () => {
    const rows = [
      [1, 10],
      [2, 11],
      [3, 12],
      [4, 13],
      [99, 14], // ızgarada hücresi yok
    ];
    const grid = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, cols: 2 });
    expect(grid.points).toHaveLength(4);
    expect(grid.skipped).toBe(1);
    expect(grid.note).toContain("ızgara dışında");
  });

  it("not SIRA ızgarası olduğunu söyler, metre iddia etmez", () => {
    const grid = stepGridPoints({ rows: rowsOf(6), stepIndex: 0, valueIndex: 1 });
    expect(grid.note).toContain(STEP_GRID_NOTE);
    expect(grid.note).toContain("tarama SIRASIDIR");
    expect(grid.note).not.toMatch(/\d+(,\d+)?\s*m\b/);
    expect(grid.shortNote).toContain("adım ızgarası");
  });

  it("sayaç sütunu yoksa SIRADAN kurar (uydurma sayaç yazmaz)", () => {
    // 12 alanlı akışta +1 ilerleyen sütun YOK (ölçüldü); ızgara yine kurulur
    // çünkü ölçüm SIRASI ölçülmüş bir olgudur — not bunu söyler.
    const rows = Array.from({ length: 10 }, () => [4, 4, 4]);
    const grid = stepGridPoints({ rows });
    expect(grid.ok).toBe(true);
    expect(grid.sequenceMode).toBe(true);
    expect(grid.steps).toBe(10);
    expect(grid.note).toContain(STEP_GRID_SEQUENCE_NOTE);
    // Hiçbir sütun değişmiyorsa değer UYDURULMAZ.
    expect(grid.points.every((p) => p.magnetic === null)).toBe(true);
  });

  it("satır yoksa ızgara kurmaz (boş ızgara uydurmaz)", () => {
    const grid = stepGridPoints({ rows: [] });
    expect(grid.ok).toBe(false);
    expect(grid.points).toEqual([]);
    expect(grid.note).toBe("");
  });

  it("sinyal sütunu verilmezse EN ÇOK DEĞİŞEN sütundan okur (ad tahmini yok)", () => {
    // Sinyal GİDİP GELİR (tek yönlü olsa saat sayılırdı).
    const rows = [
      [1, 900, 7],
      [2, 905, 7],
      [3, 903, 7],
      [4, 930, 7],
      [5, 920, 7],
    ];
    expect(pickSignalIndex(rows, 0)).toBe(1);
    const grid = stepGridPoints({ rows, stepIndex: 0 });
    expect(grid.points.map((p) => p.magnetic)).toEqual([900, 905, 903, 930, 920]);
  });

  it("saat/sayaç sütununu (tek yönlü) sinyal sanmaz", () => {
    // Gerçek 14 baytlık çerçeve düzeni: adim · zaman (saat) · K1 …
    const rows = Array.from({ length: 20 }, (_, i) => [i + 1, 65_167_200 + i * 3600, 270 + (i % 5), 265]);
    expect(pickSignalIndex(rows, 0)).toBe(2); // saat DEĞİL, salınan kanal
    const grid = stepGridPoints({ rows, stepIndex: 0 });
    expect(grid.points.map((p) => p.magnetic)).toEqual(rows.map((r) => r[2]));
  });

  it("hiçbir sütun değişmiyorsa değer UYDURMAZ (null)", () => {
    expect(pickSignalIndex([[1, 5], [2, 5], [3, 5], [4, 5]], 0)).toBe(-1);
    const grid = stepGridPoints({ rows: [[1, 5], [2, 5], [3, 5], [4, 5]], stepIndex: 0 });
    expect(grid.points.every((p) => p.magnetic === null)).toBe(true);
  });

  it("sütun sayısı verilmezse karekökten türetir", () => {
    const grid = stepGridPoints({ rows: rowsOf(16), stepIndex: 0, valueIndex: 1 });
    expect(grid.colCount).toBe(4);
    expect(grid.rowCount).toBe(4);
  });
});

/**
 * BİÇİM DONDURMA — ölçülen kusur: metraj yokken biçim `round(sqrt(n))`den her
 * turda türüyor ve serpentin numaralandırma yüzünden tüm hücreler kayıyordu.
 * Burada yalnız KURAL sınanır; kayma ölçümü `scripts/liveStepGridShapeProbe`te.
 */
describe("sıra ızgarası biçimi — ilk turdan dondurma", () => {
  it("dondurulmamışken karekök kuralı (eski davranış) korunur", () => {
    expect(resolveStepGridShape({ measuredCount: 16 })).toEqual({ colCount: 4, rowCount: 4, frozen: false });
    expect(resolveStepGridShape({ measuredCount: 30 })).toEqual({ colCount: 5, rowCount: 6, frozen: false });
    // `null` DONDURMA YOK demektir: `frozen` verilse bile yok sayılır.
    expect(resolveStepGridShape({ measuredCount: 30, frozen: { colCount: 4, rowCount: 4 }, freeze: null }).frozen).toBe(false);
  });

  it("üretim varsayılanı SÜTUN dondurma (ölçümle seçildi)", () => {
    expect(STEP_GRID_FREEZE).toBe("colCount");
    const frozen = { colCount: 5, rowCount: 5 };
    expect(resolveStepGridShape({ measuredCount: 25, frozen })).toEqual({ colCount: 5, rowCount: 5, frozen: true });
    expect(resolveStepGridShape({ measuredCount: 60, frozen })).toEqual({ colCount: 5, rowCount: 12, frozen: true });
  });

  it("geçiş uzunluğu dondurulursa satır sabit, sütun yeni geçişlerle büyür", () => {
    const frozen = { colCount: 5, rowCount: 5 };
    expect(resolveStepGridShape({ measuredCount: 26, frozen, freeze: "rowCount" })).toEqual({
      colCount: 6,
      rowCount: 5,
      frozen: true,
    });
    expect(resolveStepGridShape({ measuredCount: 60, frozen, freeze: "rowCount" })).toEqual({
      colCount: 12,
      rowCount: 5,
      frozen: true,
    });
  });

  it("operatör sütunu ve metrajı dondurmayı EZER (biçim onlardan gelir)", () => {
    const frozen = { colCount: 5, rowCount: 5 };
    expect(resolveStepGridShape({ measuredCount: 20, cols: 4, frozen })).toEqual({
      colCount: 4,
      rowCount: 5,
      frozen: false,
    });
    // Metrajlı yolda biçim orandan gelir; ikinci dondurma kuralı yok.
    expect(resolveStepGridShape({
      measuredCount: 60,
      frameWidthM: 11,
      frameLengthM: 6.3,
      frozen,
    }).frozen).toBe(false);
  });

  it("sütun dondurma: sütun sayısı sabit kalır, yeni adımlar satır olarak eklenir", () => {
    const rows = rowsOf(30);
    const first = stepGridPoints({ rows: rows.slice(0, 25), stepIndex: 0, valueIndex: 1 });
    const frozen = { colCount: first.colCount, rowCount: first.rowCount };
    const later = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, frozen });
    expect(later.frozen).toBe(true);
    expect(later.colCount).toBe(first.colCount);
    expect(later.rowCount).toBeGreaterThan(first.rowCount);
    expect(later.note).toContain(`${first.colCount} sütun ilk turdan sabit`);
  });

  it("geçiş uzunluğu dondurma: MEVCUT adımların yeri kaymaz, yeni adımlar sona eklenir", () => {
    const rows = rowsOf(30);
    const first = stepGridPoints({ rows: rows.slice(0, 25), stepIndex: 0, valueIndex: 1 });
    const frozen = { colCount: first.colCount, rowCount: first.rowCount };
    const later = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, frozen, freeze: "rowCount" });
    expect(later.colCount).toBeGreaterThan(first.colCount);
    expect(later.rowCount).toBe(first.rowCount);
    const place = (grid) => new Map(grid.points.map((p) => [p.step, `${p.x}|${p.y}`]));
    const before = place(first);
    const after = place(later);
    let moved = 0;
    for (const [step, xy] of before) if (after.get(step) !== xy) moved += 1;
    expect(moved).toBe(0);
    expect(later.note).toContain("adım/geçiş ilk turdan sabit");
  });

  it("dondurulmamış ızgarada aynı adımlar KAYAR (kusurun kendisi)", () => {
    const rows = rowsOf(30);
    const first = stepGridPoints({ rows: rows.slice(0, 25), stepIndex: 0, valueIndex: 1, freeze: null });
    const later = stepGridPoints({ rows, stepIndex: 0, valueIndex: 1, freeze: null });
    const place = (grid) => new Map(grid.points.map((p) => [p.step, `${p.x}|${p.y}`]));
    const before = place(first);
    const after = place(later);
    let moved = 0;
    for (const [step, xy] of before) if (after.get(step) !== xy) moved += 1;
    expect(moved).toBeGreaterThan(0);
  });
});


describe("stepGridPoints — operatör metrajı", () => {
  const rows = rowsOf(600, (i) => 240 + Math.sin(i / 5));

  it("EN/BOY oranını hücrelere geçirir (kare kök kuralı metrajı yamultmaz)", () => {
    const grid = stepGridPoints({ rows, frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.ok).toBe(true);
    expect(grid.frameUsed).toBe(true);
    const aspect = grid.colCount / grid.rowCount;
    expect(aspect).toBeGreaterThan((11 / 6.3) * 0.7);
    expect(aspect).toBeLessThan((11 / 6.3) * 1.4);
    // Hücre metreleri metrajdan gelir: hücre × sayı = metraj.
    expect(grid.cellWidthM * grid.colCount).toBeCloseTo(11, 5);
    expect(grid.cellLengthM * grid.rowCount).toBeCloseTo(6.3, 5);
    // Noktalar çerçevenin İÇİNDE kalır.
    expect(Math.min(...grid.points.map((p) => p.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...grid.points.map((p) => p.x))).toBeLessThanOrEqual(11);
    expect(Math.max(...grid.points.map((p) => p.y))).toBeLessThanOrEqual(6.3);
  });

  it("not metrajı OPERATÖRE atfeder, ölçüm demez", () => {
    const grid = stepGridPoints({ rows, frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.note).toContain("OPERATÖR METRAJINDAN");
    expect(grid.note).toContain("11 × 6,3 m");
    expect(grid.note).toContain("ölçülmüş konum değil");
  });

  it("hücre sayısı dataGrid tavanını aşmaz; tavan dolunca SON adımlar gösterilir", () => {
    // Ölçülen kusur (0.4.495): tavan dolduğunda yeni adımlar `byStep`te
    // bulunamıyordu → operatör "ızgara doldu, yeni ölçüm gelmiyor, programı
    // yeniden başlatmak gerekiyor" diyordu. Artık pencere SON adımlardadır.
    const many = rowsOf(20000, (i) => 240 + (i % 7));
    const grid = stepGridPoints({ rows: many, frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.ok).toBe(true);
    expect(grid.colCount * grid.rowCount).toBeLessThanOrEqual(STEP_GRID_MAX_CELLS);
    expect(grid.colCount).toBeGreaterThan(1);
    expect(grid.windowed).toBe(true);
    expect(grid.droppedSteps).toBeGreaterThan(0);
    // Yeni ölçüm KAYBOLMAZ: pencerenin son noktası en yeni adımdır.
    expect(grid.points.length).toBeGreaterThan(0);
    expect(Math.max(...grid.points.map((p) => p.step))).toBe(20000);
    expect(grid.note).toContain("son");
    expect(grid.note).toContain("eski adım pencerede değil");
    expect(grid.note).not.toContain("ızgara dışında");
  });

  it("tavanın altındaki taramada pencere yok (tüm adımlar görünür)", () => {
    const grid = stepGridPoints({ rows: rowsOf(60), frame: { widthM: 11, lengthM: 6.3 } });
    expect(grid.ok).toBe(true);
    expect(grid.windowed).toBe(false);
    expect(grid.droppedSteps).toBe(0);
    expect(grid.points.length).toBe(60);
    expect(grid.note).not.toContain("pencerede değil");
  });

  it("metraj yoksa davranış DEĞİŞMEZ (kare kök, 1 hücre = 1 birim)", () => {
    const grid = stepGridPoints({ rows: rowsOf(16) });
    expect(grid.frameUsed).toBe(false);
    expect(grid.colCount).toBe(4);
    expect(grid.cellWidthM).toBe(1);
    expect(grid.note).toContain(STEP_GRID_NOTE);
  });
});

describe("CANLI hat bağlantısı", () => {
  const src = fs.readFileSync(
    path.join(process.cwd(), "ui", "ui", "deviceLink.js"),
    "utf8",
  );

  it("sinyal |B|'dir: üretim kuralı `legacyRowMagnitude` (tek eksen bx geri gelmez)", () => {
    const body = src.slice(src.indexOf("export function deviceMeterPoints("));
    const gridAt = body.indexOf("stepGridPoints({");
    expect(gridAt).toBeGreaterThan(-1);
    const call = body.slice(gridAt, body.indexOf("});", gridAt));
    expect(call).toContain("legacyRowMagnitude(row, cols)");
    expect(call).toContain("signalOf:");
    // Ölçülen kusur: tek eksen (`bx`) sinyal verildiğinde kayıtta tespit çıkmıyordu.
    expect(call).not.toContain("cols.bx");
    expect(src).toContain("legacyRowMagnitude,");
  });

  it("konum kapısı reddedince sıra ızgarasını kullanır", () => {
    expect(src).toContain('from "../live/stepGrid.js"');
    const body = src.slice(src.indexOf("export function deviceMeterPoints("));
    expect(body).toContain("evidence?.ok === false");
    expect(body).toContain("findStepColumn(rows)");
    expect(body).toContain("stepGridPoints({");
    // Izgara kurulursa noktalar ORADAN gelir; ölçüm çifti yolu yalnız yedek.
    expect(body.indexOf("stepGridPoints({")).toBeLessThan(
      body.indexOf("legacyRowsToMeterPoints(shown, rows"),
    );
  });

  it("SABİT CİHAZ kipi adım izini ATLAR, noktaları sıra ızgarasından kurar", () => {
    const body = src.slice(src.indexOf("export function deviceMeterPoints("));
    // Yeni seçenek varsayılan `false`: hareketli kipin eski yolu korunur.
    expect(body).toContain(
      'export function deviceMeterPoints({ frame = null, frameSource = "operator", box = null, fixedDevice = false } = {})',
    );
    // 1) İz yolu sabit kipte çağrılmaz: çağrı ve eski iz bloğu `!fixedDevice` koşullu.
    expect(body).toContain("let liveTrack = fixedDevice ? null : (_meterPoints.track || null);");
    expect(body).toContain("if (!fixedDevice && policy.drawPoints && evidence?.ok === false) {");
    // 2) Sıra ızgarası sabit kipte de kurulur (konum çifti ölçülmüş olsa bile).
    expect(body).toContain("} else if (policy.drawPoints && (fixedDevice || evidence?.ok === false)) {");
    // 3) Ölçüm çifti yedeği sabit kipte KAPALI (sensör hareketi cihaz yeri sayılmaz).
    expect(body).toContain("if (!points.length && policy.drawPoints && !fixedDevice) {");
    // 4) Önbellek anahtarı kipi ayırır: sabit ↔ hareketli nokta listesi karışmaz.
    expect(body).toContain('(fixedDevice ? "|fixed" : "")');
    // 5) Izgara çağrısı iz çağrısından sonra, else dalındadır.
    expect(body.indexOf("liveTrackPoints({")).toBeGreaterThan(-1);
    expect(body.indexOf("stepGridPoints({")).toBeGreaterThan(body.indexOf("liveTrackPoints({"));
  });

  it("bx/by/bz vektörünü noktaya taşır (kenar tespiti girdisi)", () => {
    const rows = Array.from({ length: 12 }, (_, i) => [i + 1, 10 + i, 4, 5, 6]);
    const grid = stepGridPoints({
      rows,
      stepIndex: 0,
      signalOf: (row) => Math.hypot(row[2], row[3], row[4]),
      vectorOf: (row) => [row[2], row[3], row[4]],
    });
    expect(grid.ok).toBe(true);
    expect(grid.points.every((p) => Array.isArray(p.mag) && p.mag.length === 3)).toBe(true);
    expect(grid.points[0].mag).toEqual([4, 5, 6]);
  });

  it("vektör yoksa mag alanı UYDURULMAZ", () => {
    const grid = stepGridPoints({ rows: rowsOf(12), stepIndex: 0 });
    expect(grid.ok).toBe(true);
    expect(grid.points.every((p) => p.mag === undefined)).toBe(true);
  });
});

describe("fitStepGridToBox (anket kutusu)", () => {
  const box = { minX: 10, minY: 20, maxX: 14, maxY: 30 };

  it("kutu yoksa noktaları olduğu gibi döndürür", () => {
    const pts = [{ x: 0, y: 0 }, { x: 5, y: 5 }];
    expect(fitStepGridToBox(pts, null)).toBe(pts);
  });

  it("tüm hücreleri kutunun içine yerleştirir (uçlar kutu köşelerine oturur)", () => {
    const out = fitStepGridToBox(
      [{ x: 0.5, y: 0.5, step: 1 }, { x: 9.5, y: 4.5, step: 2 }],
      box,
    );
    expect(out[0]).toMatchObject({ x: 10, y: 20, step: 1 });
    expect(out[1]).toMatchObject({ x: 14, y: 30, step: 2 });
    for (const p of out) {
      expect(p.x).toBeGreaterThanOrEqual(box.minX);
      expect(p.x).toBeLessThanOrEqual(box.maxX);
      expect(p.y).toBeGreaterThanOrEqual(box.minY);
      expect(p.y).toBeLessThanOrEqual(box.maxY);
    }
  });

  it("tek nokta kutunun merkezine düşer", () => {
    expect(fitStepGridToBox([{ x: 3, y: 3 }], box)).toEqual([{ x: 12, y: 25 }]);
  });
});
