import { describe, expect, it } from "vitest";
import {
  VOID_DEPTH_BASIS_NOTE,
  VOID_DEPTH_MISSING,
  VOID_DEPTH_VERDICT_WORDS,
  VOID_EVIDENCE_MIN_CELLS,
  VOID_EVIDENCE_WORDS,
  depthIndexFor,
  markCells,
  voidEvidenceLine,
  voidEvidenceLines,
  voidEvidenceSummary,
  voidMarkEvidence,
  voidMarksEvidence,
} from "../liveVoidEvidence.js";

/**
 * Operatör boşluk işareti ↔ CİHAZ VERİSİ karşılaştırması.
 *
 * Kilitlenen kurallar:
 *  - Hüküm VERİNİN söylediğidir ("veride düşüş var / yok"), boşluğun varlığı
 *    değil — sensör göremediği boşluğu yok saymaz.
 *  - Ölçüm yetmezse sayı/hüküm uydurulmaz (az hücre → `insufficient`,
 *    eşik ölçülmedi → `unmeasured`; `Number(null)=0` tuzağı kapalı).
 *  - Alan/konum ÖLÇÜLENDEN: hücre sayısı × hücre alanı, `origin` + çerçeve.
 *  - İşaret tespit değildir: hiçbir çıktı tespit listesine girmez.
 */

const FRAME = { widthM: 10, lengthM: 10 };
const RES = 10;

/** Hücre merkezi normalize 0..1 (üretim `buildDataGrid` ile aynı sözleşme). */
function cell(gx, gy, magnetic) {
  return { gx, gy, x: (gx + 0.5) / RES, y: (gy + 0.5) / RES, magnetic };
}

function lowField({ threshold = 225, median = 400, sigma = 100, measured = true } = {}) {
  return { measured, threshold, median, sigma, cells: 0, total: 10, share: 0, k: 1.75 };
}

/** İşaret merkezi ızgaranın ortasında: 4 hücre içeri, 1,2 m yarıçap. */
const MARK = { id: "m1", cellX: 0.5, cellY: 0.5, radiusM: 1.2, depthM: 1.5 };

/** `analyzeDepth` hücresi: derinlik MODELİN TAHMİNİ (`hybrid/depthAnalysis`). */
function depthCell(gx, gy, depth) {
  return { gx, gy, depth };
}

/** Alçak yamanın dört hücresi: 2,8–3,4 m TAHMİNİ derinlik bandı. */
function patchDepthGrid() {
  return [
    depthCell(4, 4, 2.8), depthCell(5, 4, 3.0),
    depthCell(4, 5, 3.2), depthCell(5, 5, 3.4),
  ];
}

const PATCH_CELLS = [
  cell(4, 4, 52), cell(5, 4, 58), cell(4, 5, 61), cell(5, 5, 47),
];

describe("boşluk işareti — cihaz verisi kanıtı", () => {
  it("işaretin içindeki hücreler metreden seçilir, dışarıdakiler sayılmaz", () => {
    const cells = [
      cell(4, 4, 50), cell(5, 4, 60), cell(4, 5, 55), cell(5, 5, 58),
      // Merkezden 1,5 m uzakta: yarıçap 1,2 m'nin dışında.
      cell(3, 4, 10), cell(5, 6, 12),
    ];
    const inside = markCells(MARK, { cells, frame: FRAME });
    expect(inside).toHaveLength(4);
    // Okunamayan hücre karşılaştırmaya girmez (uydurma değer yok).
    expect(markCells(MARK, { cells: [cell(4, 4, null)], frame: FRAME })).toHaveLength(0);
    expect(markCells(MARK, { cells, frame: null })).toHaveLength(0);
  });

  it("düşük hücreler hükmü VERİDE DÜŞÜŞ VAR yapar; alan/konum ölçülür", () => {
    const cells = [cell(4, 4, 52), cell(5, 4, 58), cell(4, 5, 61), cell(5, 5, 47)];
    const row = voidMarkEvidence(MARK, {
      cells,
      frame: FRAME,
      gridRes: RES,
      low: lowField(),
      origin: { x: 0, y: 0 },
    });
    expect(row.verdict).toBe("drop");
    expect(row.supported).toBe(true);
    expect(row.cellsInside).toBe(4);
    expect(row.insideMedian).toBe(55);
    expect(row.threshold).toBe(225);
    expect(row.dropNt).toBe(345);
    expect(row.lowShare).toBe(1);
    // 4 hücre × 1 m² = 4 m² ve 2 × 2 hücrelik kutu (en/boy ölçüldü).
    expect(row.areaM2).toBeCloseTo(4, 6);
    expect(row.lowWidthM).toBeCloseTo(2, 6);
    expect(row.lowLengthM).toBeCloseTo(2, 6);
    // Saha koordinatı: origin + normalize × çerçeve.
    expect(row.scanX).toBe(5);
    expect(row.scanY).toBe(5);
  });

  it("düşük olmayan bölgede hüküm VERİDE DÜŞÜŞ YOK (boşluk yok demez)", () => {
    const cells = [cell(4, 4, 380), cell(5, 4, 420), cell(4, 5, 410), cell(5, 5, 395)];
    const row = voidMarkEvidence(MARK, { cells, frame: FRAME, gridRes: RES, low: lowField() });
    expect(row.verdict).toBe("none");
    expect(row.supported).toBe(false);
    expect(row.lowCells).toBe(0);
    // Ölçülen sayı yine yazılır (kararın gerekçesi).
    expect(row.insideMedian).toBeCloseTo(402.5, 6);
    expect(row.dropNt).toBeCloseTo(-2.5, 6);
    // Desteklenmeyen işaret için "ölçülen alan" iddiası yok.
    expect(row.areaM2).toBeNull();
    expect(voidEvidenceLine(row, 1)).toContain(VOID_EVIDENCE_WORDS.none);
    expect(voidEvidenceLine(row, 1)).not.toContain("m²");
  });

  it("düşük hücreler BİTİŞİK değilse bölge sayılmaz (dağınık düşük = düşüş yok)", () => {
    // İki düşük hücre ÇAPRAZ komşu: 4-komşulukta bağlı değil → bölge değil.
    const scattered = [cell(4, 4, 50), cell(5, 5, 55), cell(4, 5, 410), cell(5, 4, 400)];
    const out = voidMarkEvidence(MARK, {
      cells: scattered, frame: FRAME, gridRes: RES, low: lowField(),
    });
    expect(out.lowCells).toBe(2);
    expect(out.componentCells).toBe(1);
    expect(out.verdict).toBe("none");
    // Ölçülen alan yine dürüsttür (1 hücre = 1 m²) ama satıra YAZILMAZ:
    // bölge olmayan tek hücre "ölçülen boşluk" diye sunulmaz.
    expect(out.areaM2).toBeCloseTo(1, 6);
    expect(voidEvidenceLine(out, 1)).not.toContain("m²");

    // İki komşu düşük hücre hâlâ bölge değil (asgari 3).
    const pair = [cell(4, 4, 50), cell(5, 4, 60), cell(4, 5, 410), cell(5, 5, 400)];
    const two = voidMarkEvidence(MARK, { cells: pair, frame: FRAME, gridRes: RES, low: lowField() });
    expect(two.componentCells).toBe(2);
    expect(two.verdict).toBe("none");

    // Yanyana üç hücre: bölge = ölçülen düşüş.
    const line = [cell(4, 4, 50), cell(5, 4, 60), cell(4, 5, 55), cell(5, 5, 410)];
    const three = voidMarkEvidence(MARK, { cells: line, frame: FRAME, gridRes: RES, low: lowField() });
    expect(three.componentCells).toBe(3);
    expect(three.verdict).toBe("drop");
    expect(three.areaM2).toBeCloseTo(3, 6);
    expect(three.lowWidthM).toBeCloseTo(2, 6);
    expect(three.lowLengthM).toBeCloseTo(2, 6);
  });

  it("ölçüm yetmezse hüküm yok: az hücre → ÖLÇÜM YETERSİZ", () => {
    const cells = [cell(4, 4, 50), cell(5, 4, 60)];
    const row = voidMarkEvidence(MARK, { cells, frame: FRAME, gridRes: RES, low: lowField() });
    expect(row.verdict).toBe("insufficient");
    expect(row.supported).toBe(false);
    expect(row.cellsInside).toBeLessThan(VOID_EVIDENCE_MIN_CELLS);
    const line = voidEvidenceLine(row, 2);
    expect(line).toContain(VOID_EVIDENCE_WORDS.insufficient);
    expect(line).toContain(`en az ${VOID_EVIDENCE_MIN_CELLS} hücre gerekir`);
    // Düşük hücre olsa bile "veride düşüş var" DENMEZ.
    expect(line).not.toContain(VOID_EVIDENCE_WORDS.drop);
  });

  it("eşik ölçülmediyse karşılaştırma yapılmaz (Number(null)=0 tuzağı)", () => {
    const cells = [cell(4, 4, 1), cell(5, 4, 2), cell(4, 5, 3), cell(5, 5, 4)];
    const row = voidMarkEvidence(MARK, {
      cells,
      frame: FRAME,
      gridRes: RES,
      low: lowField({ measured: false, threshold: null }),
    });
    expect(row.verdict).toBe("unmeasured");
    expect(row.threshold).toBeNull();
    expect(row.supported).toBe(false);
    const line = voidEvidenceLine(row, 1);
    expect(line).toContain(VOID_EVIDENCE_WORDS.unmeasured);
    // "eşik 0.0 nT" ya da "her şey düşük" gibi bir iddia yazılmaz.
    expect(line).not.toContain("eşik 0.0");
    expect(line).not.toContain(VOID_EVIDENCE_WORDS.drop);
  });

  it("origin yoksa saha koordinatı YAZILMAZ; çerçeve yoksa kanıt üretilmez", () => {
    const cells = [cell(4, 4, 50), cell(5, 4, 60), cell(4, 5, 55)];
    const row = voidMarkEvidence(MARK, { cells, frame: FRAME, gridRes: RES, low: lowField() });
    expect(row.scanX).toBeNull();
    expect(voidEvidenceLine(row, 1)).not.toContain("x 5.0");
    expect(voidMarkEvidence(MARK, { cells, frame: null, low: lowField() })).toBeNull();
  });

  it("tüm işaretler: özet + veriyle desteklenen kimlikler (tek hesap)", () => {
    const cells = [
      cell(4, 4, 52), cell(5, 4, 58), cell(4, 5, 61), cell(5, 5, 47),
      cell(7, 7, 420), cell(8, 7, 410), cell(7, 8, 400), cell(8, 8, 430),
    ];
    const marks = [
      { ...MARK, id: "a" },
      { id: "b", cellX: 0.75, cellY: 0.75, radiusM: 1.2, depthM: 2.5 },
    ];
    const out = voidMarksEvidence(marks, {
      cells,
      frame: FRAME,
      gridRes: RES,
      low: lowField(),
      origin: { x: 1, y: 2 },
    });
    expect(out.rows).toHaveLength(2);
    expect(out.rows[0].index).toBe(0);
    expect(out.rows[1].index).toBe(1);
    expect(out.supported).toEqual(["a"]);
    expect(out.summary).toBe("2 işaret · 1 işarette veride düşüş var · 1 işarette veride düşüş yok");
    // Satırlar sıralı ve sözcükler tek kaynaktan.
    const lines = voidEvidenceLines(out.rows);
    expect(lines[0].startsWith("1 · 4 hücre")).toBe(true);
    // İkinci işaretin köşe hücresi yarıçapın dışında kalır (1,41 m > 1,2 m).
    expect(lines[1].startsWith("2 · 3 hücre")).toBe(true);
  });

  it("derinlik MODELİN TAHMİNİNDEN gelir: aynı alandaki düşük bölgenin bandı", () => {
    const row = voidMarkEvidence(MARK, {
      cells: PATCH_CELLS,
      frame: FRAME,
      gridRes: RES,
      low: lowField(),
      depthIndex: depthIndexFor({ depthGrid: patchDepthGrid() }),
    });
    // Tahmin düşük topluluğun hücrelerinden gelir (işaret yarıçapından değil).
    expect(row.estimatedDepthCells).toBe(4);
    expect(row.depthBasis).toBe("low");
    expect(row.estimatedDepth).toBeCloseTo(3.1, 6);
    expect(row.estimatedDepthMin).toBe(2.8);
    expect(row.estimatedDepthMax).toBe(3.4);
    // Girilen 1,5 m tahmin bandının (2,8–3,4) ÜSTÜNDE → daha sığ.
    expect(row.depthVerdict).toBe("shallow");
    expect(row.depthM).toBe(1.5);
    const line = voidEvidenceLine(row, 1);
    expect(line).toContain("tahmini derinlik 3.1 m (bant 2.8–3.4 m)");
    expect(line).toContain(`girilen 1.5 m · ${VOID_DEPTH_VERDICT_WORDS.shallow}`);
  });

  it("derinlik satırı \"ölçülen\" DEMEZ: cihaz z göndermiyor, sayı modelin tahmini", () => {
    // Kural tek yerde: `VOID_DEPTH_BASIS_NOTE` de bunu söyler.
    expect(VOID_DEPTH_BASIS_NOTE).toContain("tahmin");
    expect(VOID_DEPTH_BASIS_NOTE).toContain("z göndermiyor");
    expect(VOID_DEPTH_VERDICT_WORDS["in-band"]).not.toMatch(/ÖLÇÜM|BANT İÇİNDE/);
    expect(VOID_DEPTH_VERDICT_WORDS.shallow).not.toContain("ÖLÇÜMDEN");
    expect(VOID_DEPTH_VERDICT_WORDS.deep).not.toContain("ÖLÇÜMDEN");
    const row = voidMarkEvidence(MARK, {
      cells: PATCH_CELLS,
      frame: FRAME,
      gridRes: RES,
      low: lowField(),
      depthIndex: depthIndexFor({ depthGrid: patchDepthGrid() }),
    });
    const line = voidEvidenceLine(row, 1);
    expect(line).not.toContain("ölçülen derinlik");
    expect(line).toContain("tahmini derinlik");
  });

  it("girilen derinlik tahmini bant içindeyse/altındaysa hüküm değişir", () => {
    const grid = patchDepthGrid();
    const depthIndex = depthIndexFor({ depthGrid: grid });
    const inBand = voidMarkEvidence({ ...MARK, depthM: 3.05 }, {
      cells: PATCH_CELLS, frame: FRAME, gridRes: RES, low: lowField(), depthIndex,
    });
    expect(inBand.depthVerdict).toBe("in-band");
    expect(voidEvidenceLine(inBand, 1)).toContain(VOID_DEPTH_VERDICT_WORDS["in-band"]);
    const deep = voidMarkEvidence({ ...MARK, depthM: 6.4 }, {
      cells: PATCH_CELLS, frame: FRAME, gridRes: RES, low: lowField(), depthIndex,
    });
    expect(deep.depthVerdict).toBe("deep");
    expect(voidEvidenceLine(deep, 1)).toContain(VOID_DEPTH_VERDICT_WORDS.deep);
  });

  it("tahmin yoksa sayı UYDURULMAZ (girilen değer ölçüm gibi yazılmaz)", () => {
    const row = voidMarkEvidence(MARK, {
      cells: PATCH_CELLS, frame: FRAME, gridRes: RES, low: lowField(),
    });
    expect(row.estimatedDepth).toBeNull();
    expect(row.estimatedDepthMin).toBeNull();
    expect(row.estimatedDepthMax).toBeNull();
    expect(row.depthVerdict).toBeNull();
    expect(row.depthBasis).toBeNull();
    const line = voidEvidenceLine(row, 1);
    expect(line).toContain(VOID_DEPTH_MISSING);
    expect(line).toContain("girilen 1.5 m");
    // "tahmini derinlik yok" cümlesi dışında derinlik sayısı yazılmaz.
    expect(line).not.toMatch(/tahmini derinlik \d/);
    expect(line).not.toContain("ölçülen derinlik");
  });

  it("düşük bölge yoksa derinlik işaret ALANINDAN okunur (uydurma bant yok)", () => {
    const cells = [
      cell(4, 4, 380), cell(5, 4, 420), cell(4, 5, 410), cell(5, 5, 395),
    ];
    const row = voidMarkEvidence(MARK, {
      cells,
      frame: FRAME,
      gridRes: RES,
      low: lowField(),
      depthIndex: depthIndexFor({ depthGrid: patchDepthGrid() }),
    });
    expect(row.verdict).toBe("none");
    expect(row.depthBasis).toBe("area");
    expect(row.estimatedDepth).toBeCloseTo(3.1, 6);
  });

  it("tüm işaretler: derinlik indeksi TEK kez kurulur, özet bant dışını sayar", () => {
    const cells = [
      ...PATCH_CELLS,
      cell(7, 7, 420), cell(8, 7, 410), cell(7, 8, 400), cell(8, 8, 430),
    ];
    const depth = {
      depthGrid: [
        ...patchDepthGrid(),
        depthCell(7, 7, 4.0), depthCell(8, 7, 4.4),
        depthCell(7, 8, 4.2), depthCell(8, 8, 4.6),
      ],
    };
    const out = voidMarksEvidence(
      [{ ...MARK, id: "a" }, { id: "b", cellX: 0.75, cellY: 0.75, radiusM: 1.2, depthM: 4.2 }],
      { cells, frame: FRAME, gridRes: RES, low: lowField(), depth },
    );
    expect(out.rows[0].estimatedDepth).toBeCloseTo(3.1, 6);
    // (8,8) köşe hücresi 1,41 m uzakta: yarıçap dışı → medyan üç hücreden (4,2).
    expect(out.rows[1].estimatedDepth).toBeCloseTo(4.2, 6);
    expect(out.rows[0].depthVerdict).toBe("shallow");
    expect(out.rows[1].depthVerdict).toBe("in-band");
    expect(out.summary).toContain("1 işarette girilen derinlik tahmini bantta");
    expect(out.summary).toContain("1 işarette girilen derinlik tahmini bant dışında");
  });

  it("işaret yoksa özet BOŞ (kart uydurma satır basmaz)", () => {
    expect(voidEvidenceSummary([])).toBe("");
    expect(voidEvidenceLines([])).toEqual([]);
    expect(voidMarksEvidence([], { cells: [], frame: FRAME })).toEqual({
      rows: [], summary: "", supported: [],
    });
  });
});
