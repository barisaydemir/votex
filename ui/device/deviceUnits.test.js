import { describe, expect, it } from "vitest";
import {
  COORD_UNITS,
  ROW_DROP_REASONS,
  cellNumber,
  conversionLines,
  conversionStatusText,
  convertRowsForAnalysis,
  coordUnit,
  coordUnitFactor,
  coordUnitText,
  formatFactor,
  formatMeasure,
  unitChangeText,
} from "./deviceUnits.js";

const COLS = { bx: 0, by: 1, bz: 2, xm: 3, ym: 4 };
const row = (x, y, bx = 0, by = 0, bz = 369) => [bx, by, bz, x, y];

describe("koordinat birimi sözleşmesi", () => {
  it("bilinen birimler ve çarpanları TEK listeden gelir", () => {
    expect(COORD_UNITS.map((u) => u.id)).toEqual(["m", "cm", "mm", "raw"]);
    expect(coordUnitFactor("m")).toBe(1);
    expect(coordUnitFactor("cm")).toBeCloseTo(0.01, 12);
    expect(coordUnitFactor("mm")).toBeCloseTo(0.001, 12);
  });

  it("boş değer cihaz sözleşmesine (m) düşer, bilinmeyen değer metre İDDİA ETMEZ", () => {
    expect(coordUnit("").id).toBe("m");
    expect(coordUnit(undefined).id).toBe("m");
    const unknown = coordUnit("furlong");
    expect(unknown.id).toBe("raw");
    expect(unknown.verified).toBe(false);
    // Bilinmeyen birim sessizce metreye çevrilmez: çarpan 1 ama doğrulanmadı.
    expect(unknown.factor).toBe(1);
  });

  it("birim metni çarpanı açıkça yazar (cm → m dönüşümü görünür)", () => {
    expect(coordUnitText("m")).toBe("metre (m) · ×1");
    expect(coordUnitText("cm")).toBe("santimetre (cm) · ×0,01 → m");
    expect(coordUnitText("mm")).toBe("milimetre (mm) · ×0,001 → m");
    expect(coordUnitText("raw")).toBe("ham birim · ×1");
    expect(formatFactor(0.001)).toBe("0,001");
    expect(formatMeasure(4)).toBe("4");
    expect(formatMeasure(12.5)).toBe("12,5");
    expect(formatMeasure(0.1)).toBe("0,1");
    expect(formatMeasure(100)).toBe("100");
  });
});

describe("satır dönüşümü ve dönüşüm raporu", () => {
  it("cm satırları metreye çevirir; manyetik bileşenlere DOKUNMAZ", () => {
    const rows = [row(100, 200, 1.5, -2, 369)];
    const { rows: out, report } = convertRowsForAnalysis(rows, COLS, { unit: "cm" });
    expect(out[0][COLS.xm]).toBeCloseTo(1, 12);
    expect(out[0][COLS.ym]).toBeCloseTo(2, 12);
    expect(out[0][COLS.bx]).toBe(1.5);
    expect(out[0][COLS.by]).toBe(-2);
    expect(out[0][COLS.bz]).toBe(369);
    expect(report).toMatchObject({
      unit: "cm",
      factor: 0.01,
      verified: true,
      columnsResolved: true,
      rowsIn: 1,
      rowsOut: 1,
      dropped: 0,
      scaled: true,
    });
  });

  it("aynı kayıt cm ve m olarak AYNI metre uzayına düşer", () => {
    const metres = [row(1.25, 3.5)];
    const centimetres = [row(125, 350)];
    const a = convertRowsForAnalysis(metres, COLS, { unit: "m" }).rows[0];
    const b = convertRowsForAnalysis(centimetres, COLS, { unit: "cm" }).rows[0];
    expect(b[COLS.xm]).toBeCloseTo(a[COLS.xm], 12);
    expect(b[COLS.ym]).toBeCloseTo(a[COLS.ym], 12);
  });

  it("girdi satırlarını DEĞİŞTİRMEZ (canlı akış yeniden okunabilir kalır)", () => {
    const rows = [row(100, 200)];
    const snapshot = JSON.stringify(rows);
    convertRowsForAnalysis(rows, COLS, { unit: "cm" });
    expect(JSON.stringify(rows)).toBe(snapshot);
  });

  it("birim m iken kopya ÜRETMEZ (ısı haritası sıcak yolu)", () => {
    const rows = [row(1, 2), row(3, 4)];
    const { rows: out, report } = convertRowsForAnalysis(rows, COLS, { unit: "m" });
    expect(out).toBe(rows);
    expect(report.scaled).toBe(false);
  });

  it("kullanılamayan satırı NEDENİYLE sayar, belgeden SİLMEZ (sıra kaymaz)", () => {
    const rows = [
      row(1, 1),
      row(2, 2, Number.NaN), // manyetik bozuk
      ["bozuk", 1], // konum yok
      row(3, 3),
      null, // satır biçimi bozuk
    ];
    const { rows: out, report } = convertRowsForAnalysis(rows, COLS, { unit: "m" });
    expect(out).toBe(rows); // m'de kopya yok
    expect(out.length).toBe(5);
    expect(report.rowsIn).toBe(5);
    expect(report.rowsOut).toBe(2);
    expect(report.dropped).toBe(3);
    expect(report.reasons.map((r) => `${r.code}:${r.count}:${r.firstRow}`).sort()).toEqual([
      "magnetic:1:1",
      "position:1:2",
      "shape:1:4",
    ]);
    for (const reason of report.reasons) {
      expect(reason.text).toBe(ROW_DROP_REASONS[reason.code]);
    }
  });

  it("sayısal metinleri okur (Rust `cell_f32` gibi), boş/geçersiz değeri okumaz", () => {
    expect(cellNumber(" 1.5 ")).toBe(1.5);
    expect(cellNumber("")).toBeNull();
    expect(cellNumber("abc")).toBeNull();
    expect(cellNumber(null)).toBeNull();
    expect(cellNumber(Infinity)).toBeNull();
    const rows = [["1", "2", "369", "10", "20"]];
    const { report } = convertRowsForAnalysis(rows, COLS, { unit: "cm" });
    expect(report.rowsOut).toBe(1);
  });

  it("sütunlar çözülemezse birim uygulanmaz ve satır hakkında iddia yok", () => {
    const rows = [row(1, 2)];
    const { rows: out, report } = convertRowsForAnalysis(rows, null, { unit: "cm" });
    expect(out).toBe(rows);
    expect(report.columnsResolved).toBe(false);
    expect(report.rowsIn).toBe(1);
    expect(report.rowsOut).toBe(1);
    expect(report.dropped).toBe(0);
    expect(report.scaled).toBe(false);
  });
});

describe("rapor metni (panel cümle kurmaz)", () => {
  const base = {
    unit: "cm",
    rowsIn: 120,
    rowsOut: 118,
    dropped: 2,
    reasons: [{ code: "position", text: ROW_DROP_REASONS.position, count: 2, firstRow: 6 }],
    columnsResolved: true,
  };

  it("birim, satır sayısı, düşen nedeni ve alan ölçüsünü yazar", () => {
    const lines = conversionLines({ ...base, unit: "cm" }, { widthM: 4, lengthM: 5 });
    expect(lines[0]).toBe("Birim: santimetre (cm) · ×0,01 → m");
    expect(lines[1]).toBe("Satır: 120 girdi · 118 kullanılabilir · 2 analiz dışı");
    expect(lines[2]).toBe("Düşen 2: konum okunamadı (ilk satır #7)");
    expect(lines[3]).toBe("Alan: 4 × 5 m");
  });

  it("alan ölçüsü yoksa 0,1 m'lik uydurma sahne KURULMAZ — açık uyarı yazar", () => {
    const lines = conversionLines(base, null);
    expect(lines.at(-1)).toContain("Alan ölçüsü yok");
    expect(lines.at(-1)).toContain("uydurma 0,1 m sahne kurulmaz");
    // Alan satırı 0 × 0 gibi bir ölçü UYDURMAZ.
    expect(lines.join(" ")).not.toMatch(/Alan: 0/);
  });

  it("doğrulanmamış birimde metre iddiası yazılmaz", () => {
    const lines = conversionLines(
      { ...base, unit: "raw", rowsOut: 120, dropped: 0, reasons: [] },
      null,
    );
    expect(lines[0]).toBe("Birim: ham birim — doğrulanmadı, metre iddia edilmiyor");
    expect(lines[1]).toBe("Satır: 120 girdi · 120 kullanılabilir");
  });

  it("çözülemeyen sütunda dönüşüm uygulanmadığını söyler", () => {
    const lines = conversionLines(
      { unit: "m", rowsIn: 3, rowsOut: 3, dropped: 0, reasons: [], columnsResolved: false },
      null,
    );
    expect(lines).toContain("Konum/manyetik sütunları çözülemedi — birim dönüşümü uygulanmadı.");
  });

  it("durum çubuğu özeti tek satırda kalan bilgiyi taşır", () => {
    expect(conversionStatusText(base, { widthM: 4, lengthM: 5 })).toBe(
      "118/120 satır · birim cm · alan girildi · 2 düşen",
    );
    expect(conversionStatusText({ ...base, unit: "raw", dropped: 0 }, null)).toBe(
      "118/120 satır · birim doğrulanmadı · alan yok — ölçülen sınırlardan",
    );
    expect(conversionStatusText(null)).toBe("");
  });

  it("birim değişimi metni yeniden analiz gerektiğini söyler", () => {
    expect(unitChangeText("mm")).toContain("yeniden analiz");
    expect(unitChangeText("raw")).toContain("metre iddia edilmiyor");
  });
});
