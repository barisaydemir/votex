import { describe, expect, it } from "vitest";
import {
  LEGACY_MEASUREMENT_MIN_POINTS,
  LEGACY_SCAN_COLUMNS,
  applyScanPassesToContent,
  buildLegacyScanFromMeasurements,
  importUnitLabel,
  importUnitScale,
  normaliseImportFrame,
} from "../legacyMeasurementImport.js";
import { passesFromSegments } from "../legacyScanPasses.js";

function pointsOf(...rows) {
  return rows.map(([x, y, magnetic]) => ({ x, y, z: 0, magnetic }));
}

function parse(content) {
  return JSON.parse(content);
}

describe("legacyMeasurementImport — birim", () => {
  it("birim çarpanlarını tek yerden okur, pikseli null, bilinmeyeni undefined döner", () => {
    expect(importUnitScale("m")).toBe(1);
    expect(importUnitScale("cm")).toBe(0.01);
    expect(importUnitScale("mm")).toBe(0.001);
    expect(importUnitScale("px")).toBeNull();
    expect(importUnitScale("inç")).toBeUndefined();
    expect(importUnitLabel("cm")).toBe("santimetre (cm)");
  });

  it("piksel çerçevesini doğrular", () => {
    expect(normaliseImportFrame({ widthM: 8, lengthM: 6 })).toEqual({ widthM: 8, lengthM: 6 });
    expect(() => normaliseImportFrame(null)).toThrow(/alan genişliği/);
    expect(() => normaliseImportFrame({ widthM: 8, lengthM: 0 })).toThrow(/alan boyu/);
  });
});

describe("legacyMeasurementImport — metre/cm dönüşümü", () => {
  const csv = {
    points: pointsOf([500000, 500000, 120], [500010, 500000, 140], [500000, 500010, 160], [500010, 500010, 180]),
  };

  it("mutlak koordinatları saha sınırına çeker, skaleri bx'e yazar", () => {
    const out = buildLegacyScanFromMeasurements(csv, { unit: "m", fileName: "olcum.csv" });
    const doc = parse(out.content);
    expect(doc.scan.columns).toEqual([...LEGACY_SCAN_COLUMNS]);
    expect(doc.scan.data).toEqual([
      [120, 0, 0, 0, 0],
      [140, 0, 0, 10, 0],
      [160, 0, 0, 0, 10],
      [180, 0, 0, 10, 10],
    ]);
    // metadata saha = ölçülen yayılım (uydurma büyütme yok)
    expect(doc.metadata.x_meters).toBe(10);
    expect(doc.metadata.y_meters).toBe(10);
    expect(doc.import).toMatchObject({ unit: "m", channels: "scalar", kind: "csv" });
    expect(out.note).toContain("CSV · 4 nokta · metre (m) · skaler (bx)");
  });

  it("cm birimini metreye çevirir ve metadata'yı metre yazar", () => {
    const cm = {
      points: pointsOf([0, 0, 10], [100, 0, 20], [0, 200, 30], [100, 200, 40]),
    };
    const out = buildLegacyScanFromMeasurements(cm, { unit: "cm" });
    const doc = parse(out.content);
    expect(doc.scan.data[1][3]).toBe(1);
    expect(doc.scan.data[3][4]).toBe(2);
    expect(doc.metadata.x_meters).toBe(1);
    expect(doc.metadata.y_meters).toBe(2);
  });

  it("satır sırasını korur (çekim sırası korunur)", () => {
    const out = buildLegacyScanFromMeasurements(csv, { unit: "m" });
    const mags = parse(out.content).scan.data.map((row) => row[0]);
    expect(mags).toEqual([120, 140, 160, 180]);
  });
});

describe("legacyMeasurementImport — piksel", () => {
  const csv = { points: pointsOf([0, 0, 5], [100, 0, 6], [0, 200, 7], [100, 200, 8]) };

  it("pikseli verilen alan ölçüsüne oranlar", () => {
    const out = buildLegacyScanFromMeasurements(csv, {
      unit: "px",
      frame: { widthM: 10, lengthM: 5 },
    });
    const doc = parse(out.content);
    expect(doc.scan.data.map((row) => [row[3], row[4]])).toEqual([
      [0, 0],
      [10, 0],
      [0, 5],
      [10, 5],
    ]);
    expect(doc.metadata.x_meters).toBe(10);
    expect(doc.metadata.y_meters).toBe(5);
  });

  it("pikselde alan ölçüsü yoksa dönüşüm ÜRETMEZ", () => {
    expect(() => buildLegacyScanFromMeasurements(csv, { unit: "px" })).toThrow(/alan genişliği/);
  });
});

describe("legacyMeasurementImport — geçişler", () => {
  function serpentine(passes = 3, perPass = 10, step = 0.5, gap = 1) {
    const rows = [];
    for (let p = 0; p < passes; p += 1) {
      for (let i = 0; i < perPass; i += 1) {
        const row = p % 2 === 0 ? i : perPass - 1 - i;
        rows.push([p * gap, row * step, 100 + i]);
      }
    }
    return { points: pointsOf(...rows), sphere: null };
  }

  it("serpantin ölçümde segment_ranges yazar (matris gerekmez)", () => {
    const out = buildLegacyScanFromMeasurements(serpentine(), { unit: "m", fileName: "hat.csv" });
    const doc = parse(out.content);
    expect(doc.segment_ranges).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    expect(out.passes).toMatchObject({ reliable: true, counts: [10, 10, 10] });
    expect(out.note).toContain("3 geçiş otomatik");
    // Geçiş başına ÖLÇÜLEN adım sayısı belgeye yazılır (motor eşit bölmesin).
    expect(doc.segment_steps).toEqual([10, 10, 10]);
  });

  it("geçişlerden matris türetir: sütun = geçiş, satır = geçiş içi adım", () => {
    const out = buildLegacyScanFromMeasurements(serpentine(), { unit: "m", fileName: "hat.csv" });
    expect(out.matrix).toMatchObject({ rows: 10, cols: 3, cells: 30, reliable: true });
    expect(out.note).toContain("10×3 matris otomatik (30 hücre)");
    // Matris belgeye YAZILMAZ: motorun okuduğu tek geçiş kaydı segment_ranges.
    expect(parse(out.content).matrix).toBeUndefined();
  });

  it("dikdörtgen olmayan geçişlerde matris kurulur, eksik hücre boş kalır", () => {
    const rows = [];
    for (let p = 0; p < 3; p += 1) {
      const n = p === 2 ? 9 : 10;
      for (let i = 0; i < n; i += 1) {
        rows.push([p, p % 2 === 0 ? i : n - 1 - i, 100 + i]);
      }
    }
    const out = buildLegacyScanFromMeasurements({ points: pointsOf(...rows) }, { unit: "m" });
    expect(out.passes.reliable).toBe(true);
    expect(out.passes.counts).toEqual([10, 10, 9]);
    expect(out.matrix).toMatchObject({
      rows: 10,
      cols: 3,
      cells: 30,
      filledCells: 29,
      emptyCells: 1,
      reliable: true,
    });
    expect(out.note).toContain("29 dolu, 1 boş");
    // Geçiş başına GERÇEK adım sayısı motora gider: eşit bölme hücre kaydırırdı.
    const doc = parse(out.content);
    expect(doc.segment_ranges).toEqual([[0, 10], [10, 20], [20, 29]]);
    expect(doc.segment_steps).toEqual([10, 10, 9]);
  });

  function diagonal({ passes = 3, perPass = 10, step = 0.6, gap = 1.2 } = {}) {
    const a = Math.PI / 4;
    const rows = [];
    for (let p = 0; p < passes; p += 1) {
      for (let i = 0; i < perPass; i += 1) {
        const t = p % 2 === 0 ? i : perPass - 1 - i;
        rows.push([
          +(t * step * Math.cos(a) + p * gap * -Math.sin(a)).toFixed(6),
          +(t * step * Math.sin(a) + p * gap * Math.cos(a)).toFixed(6),
          100 + i,
        ]);
      }
    }
    return { points: pointsOf(...rows) };
  }

  function curved({ passes = 3, perPass = 12, sweep = 90, r0 = 6 } = {}) {
    const rows = [];
    for (let p = 0; p < passes; p += 1) {
      const r = r0 - p;
      for (let i = 0; i < perPass; i += 1) {
        const t = p % 2 === 0 ? i : perPass - 1 - i;
        const a = ((-sweep / 2 + (sweep * t) / (perPass - 1)) * Math.PI) / 180;
        rows.push([+(r * Math.cos(a)).toFixed(6), +(r * Math.sin(a)).toFixed(6), 100 + i]);
      }
    }
    return { points: pointsOf(...rows) };
  }

  it("çapraz (45°) ölçümde segment_ranges ve matris yazılır", () => {
    const out = buildLegacyScanFromMeasurements(diagonal(), { unit: "m", fileName: "capraz.csv" });
    const doc = parse(out.content);
    expect(doc.segment_ranges).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    expect(out.passes).toMatchObject({ reliable: true, shape: "capraz", counts: [10, 10, 10] });
    expect(out.matrix).toMatchObject({ rows: 10, cols: 3, cells: 30, reliable: true });
  });

  it("eğrisel (yay) ölçümde segment_ranges ve matris yazılır", () => {
    const out = buildLegacyScanFromMeasurements(curved(), { unit: "m", fileName: "yay.csv" });
    const doc = parse(out.content);
    expect(doc.segment_ranges).toEqual([
      [0, 12],
      [12, 24],
      [24, 36],
    ]);
    expect(out.passes).toMatchObject({ reliable: true, shape: "egrisel" });
    expect(out.matrix).toMatchObject({ rows: 12, cols: 3, cells: 36, reliable: true });
  });

  it("güvenilmez geçişte tanı satırlarını da döner (önizleme gösterir)", () => {
    const single = { points: pointsOf(...Array.from({ length: 20 }, (_, i) => [0, i * 0.5, 100 + i])) };
    const out = buildLegacyScanFromMeasurements(single, { unit: "m" });
    expect(parse(out.content).segment_ranges).toBeUndefined();
    expect(out.passes.diagnostics.length).toBeGreaterThan(0);
    expect(out.passes.diagnostics.join(" ")).toContain("yol/kord");
    expect(out.note).toContain("geçiş çıkarılamadı");
  });

  it("geçiş çıkarılamayan dağınık veride segment YAZMAZ, sebebi söyler", () => {
    let seed = 987654321;
    const rand = () => {
      seed = (1103515245 * seed + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const scattered = Array.from({ length: 40 }, (_, i) => ({
      x: rand() * 10,
      y: rand() * 10,
      magnetic: 100 + i,
    }));
    const out = buildLegacyScanFromMeasurements({ points: scattered }, { unit: "m" });
    const doc = parse(out.content);
    expect(doc.segment_ranges).toBeUndefined();
    expect(out.passes.reliable).toBe(false);
    expect(out.note).toContain("geçiş çıkarılamadı");
  });

  it("kısa dosyada geçiş iddiası yok", () => {
    const out = buildLegacyScanFromMeasurements({ points: pointsOf([0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]) });
    expect(parse(out.content).segment_ranges).toBeUndefined();
    expect(out.note).not.toContain("geçiş");
  });
});

describe("legacyMeasurementImport — elle düzeltilmiş geçişler", () => {
  function serpentine() {
    const rows = [];
    for (let p = 0; p < 3; p += 1) {
      for (let i = 0; i < 10; i += 1) {
        rows.push([p, p % 2 === 0 ? i * 0.5 : (9 - i) * 0.5, 100 + i]);
      }
    }
    return { points: pointsOf(...rows) };
  }

  it("düzeltilmiş aralıkları segment_ranges olarak yazar, belgeyi bozmaz", () => {
    const out = buildLegacyScanFromMeasurements(serpentine(), { unit: "m", fileName: "hat.csv" });
    const edited = applyScanPassesToContent(
      out.content,
      passesFromSegments(out.mappedPoints, [[0, 4], [4, 30]], { manual: true })
    );
    const doc = parse(edited);
    expect(doc.segment_ranges).toEqual([[0, 4], [4, 30]]);
    expect(doc.scan.data).toHaveLength(30);
    expect(doc.metadata.x_meters).toBe(out.xMeters);
  });

  it("geçiş yoksa önceki segment_ranges'i SİLER (sessiz kalmaz)", () => {
    const out = buildLegacyScanFromMeasurements(serpentine(), { unit: "m" });
    expect(parse(out.content).segment_ranges).toEqual([[0, 10], [10, 20], [20, 30]]);
    const cleared = applyScanPassesToContent(out.content, { reliable: false, segments: [] });
    expect(parse(cleared).segment_ranges).toBeUndefined();
  });

  it("bozuk aralıkları yazmaz, bozuk JSON'u yutmaz", () => {
    const out = buildLegacyScanFromMeasurements(serpentine(), { unit: "m" });
    const patched = parse(applyScanPassesToContent(out.content, {
      reliable: true,
      segments: [[0, 5], "bozuk", [5, 7], [7, 7]],
    }));
    expect(patched.segment_ranges).toEqual([[0, 5], [5, 7]]);
    expect(() => applyScanPassesToContent("{bozuk", {})).toThrow();
  });
});

describe("legacyMeasurementImport — ret kapıları", () => {
  it("bilinmeyen birimi reddeder", () => {
    const csv = { points: pointsOf([0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]) };
    expect(() => buildLegacyScanFromMeasurements(csv, { unit: "inç" })).toThrow(/Bilinmeyen birim/);
  });

  it("4'ten az noktayı reddeder (motor da reddediyor)", () => {
    const csv = { points: pointsOf([0, 0, 1], [1, 0, 2], [0, 1, 3]) };
    expect(() => buildLegacyScanFromMeasurements(csv)).toThrow(
      new RegExp(`En az ${LEGACY_MEASUREMENT_MIN_POINTS}`)
    );
  });

  it("küre CSV'sini düzlem tarama saymaz", () => {
    const csv = {
      points: pointsOf([0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]),
      sphere: { radiusM: 1 },
    };
    expect(() => buildLegacyScanFromMeasurements(csv)).toThrow(/küre CSV/i);
  });

  it("aynı konumdaki noktaları saha saymaz", () => {
    const csv = { points: pointsOf([5, 5, 1], [5, 5, 2], [5, 5, 3], [5, 5, 4]) };
    expect(() => buildLegacyScanFromMeasurements(csv)).toThrow(/aynı konumda/);
  });

  it("geçersiz satırları sayar, sessizce yutup sayı uydurmaz", () => {
    const csv = {
      points: [
        ...pointsOf([0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]),
        { x: 2, y: 2, magnetic: Number.NaN },
        { x: "a", y: 2, magnetic: 5 },
      ],
    };
    const out = buildLegacyScanFromMeasurements(csv, { unit: "m" });
    expect(out.pointCount).toBe(4);
    expect(out.skipped).toBe(2);
    expect(out.note).toContain("2 satır atlandı");
  });
});
