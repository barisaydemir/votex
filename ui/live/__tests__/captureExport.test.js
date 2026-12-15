import { describe, expect, it } from "vitest";
import {
  CAPTURE_CSV_SEPARATOR,
  CAPTURE_EXPORT_KIND,
  CAPTURE_EXPORT_NOTE,
  captureCsv,
  captureExportBase,
  captureExportPlan,
  captureJson,
  captureRecords,
} from "../captureExport.js";

/**
 * YAKALANAN OBJELER — CSV/JSON dışa aktarımı.
 *
 * Kural: liste panelin yakalama etiketinden gelir (`detectionCapture`), ölçüm
 * uydurulmaz; eksik konum BOŞ hücre olur (0 yazılmaz); birim kanıtı yoksa
 * `birim` yazar; yakalanan yoksa dosya üretilmez.
 */

const tag = (over = {}) => ({
  atMs: 1_700_000_000_000,
  clock: "14:03:22",
  scanX: 12.44,
  scanY: 3.11,
  deviceX: 11.0,
  deviceY: 2.8,
  unit: "m",
  ...over,
});

const row = (over = {}) => ({
  index: 0,
  type: "DEMİR",
  capture: tag(),
  ...over,
});

describe("captureRecords — panel satırlarından yakalama listesi", () => {
  it("etiketi olan satırı zaman · obje · cihaz ile taşır", () => {
    const records = captureRecords([row()]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      n: 1,
      type: "DEMİR",
      atMs: 1_700_000_000_000,
      clock: "14:03:22",
      scanX: 12.44,
      scanY: 3.11,
      deviceX: 11,
      deviceY: 2.8,
      unit: "m",
    });
    expect(records[0].caption).toContain("yakalandı 14:03:22");
    expect(records[0].caption).toContain("obje x 12,4 · y 3,1 m");
  });

  it("etiketsiz satır listeye GİRMEZ (yakalanmamış obje 'yakalandı' sayılmaz)", () => {
    const records = captureRecords([row({ capture: null }), row({ index: 1, type: "BOŞLUK", capture: null })]);
    expect(records).toEqual([]);
  });

  it("zaman okunamıyorsa satır düşer (uydurma 'şimdi' yok)", () => {
    expect(captureRecords([row({ capture: tag({ atMs: 0 }) })])).toEqual([]);
    expect(captureRecords([row({ capture: { clock: "14:03:22" } })])).toEqual([]);
    expect(captureRecords([row({ capture: tag({ atMs: Number.NaN }) })])).toEqual([]);
  });

  it("cihaz konumu yoksa yalnız obje konumu yazılır (0 cihaz yok)", () => {
    const records = captureRecords([row({ capture: tag({ deviceX: null, deviceY: null }) })]);
    expect(records[0].deviceX).toBeNull();
    expect(records[0].deviceY).toBeNull();
    expect(records[0].caption).not.toContain("cihaz");
    expect(captureRecords([row({ capture: tag({ unit: null }) })])[0].unit).toBe("birim");
  });

  it("zaman sırasına dizer (liste güç sırasında olsa bile)", () => {
    const records = captureRecords([
      row({ index: 0, capture: tag({ atMs: 1_700_000_009_000, clock: "14:03:29" }) }),
      row({ index: 1, capture: tag({ atMs: 1_700_000_001_000, clock: "14:03:21" }) }),
    ]);
    expect(records.map((r) => r.clock)).toEqual(["14:03:21", "14:03:29"]);
  });
});

describe("captureCsv — tablo biçimi", () => {
  it("başlık + satır; son sütun ekrandaki cümlenin AYNISI", () => {
    const text = captureCsv(captureRecords([row()]));
    const [header, line] = text.trimEnd().split("\r\n");
    expect(header.split(CAPTURE_CSV_SEPARATOR)).toEqual([
      "#",
      "tür",
      "yakalandı",
      "yakalandı ms",
      "obje x",
      "obje y",
      "cihaz x",
      "cihaz y",
      "birim",
      "etiket",
    ]);
    const cells = line.split(CAPTURE_CSV_SEPARATOR);
    expect(cells[0]).toBe("1");
    expect(cells[1]).toBe("DEMİR");
    expect(cells[2]).toBe("14:03:22");
    expect(cells[3]).toBe("1700000000000");
    expect(cells.slice(4, 9)).toEqual(["12.44", "3.11", "11.00", "2.80", "m"]);
    expect(cells[9]).toContain("yakalandı 14:03:22");
    expect(text).toContain(";");
    expect(text).not.toContain(",".concat("12.44")); // ondalık NOKTA
  });

  it("eksik konum boş hücredir — 0 yazılmaz", () => {
    const text = captureCsv(captureRecords([row({ capture: tag({ deviceX: null, deviceY: null }) })]));
    const cells = text.trimEnd().split("\r\n")[1].split(CAPTURE_CSV_SEPARATOR);
    expect(cells[6]).toBe("");
    expect(cells[7]).toBe("");
    expect(cells.slice(4, 8)).not.toContain("0.00");
  });

  it("ayırıcı/kesme içeren alanı kaçırır", () => {
    const text = captureCsv(captureRecords([row({ type: "a;b\"c" })]));
    expect(text).toContain("\"a;b\"\"c\"");
  });
});

describe("captureJson — dosya kendini tanıtır", () => {
  it("tür · not · kayıt adı · sayaç + kayıtlar", () => {
    const json = JSON.parse(captureJson(captureRecords([row()]), {
      name: "kayit.bin",
      exportedAt: new Date("2026-12-05T12:00:00Z"),
    }));
    expect(json.kind).toBe(CAPTURE_EXPORT_KIND);
    expect(json.version).toBe(1);
    expect(json.recording).toBe("kayit.bin");
    expect(json.exportedAt).toBe("2026-12-05T12:00:00.000Z");
    expect(json.note).toBe(CAPTURE_EXPORT_NOTE);
    expect(json.count).toBe(1);
    expect(json.captures[0]).toMatchObject({
      n: 1,
      type: "DEMİR",
      atMs: 1_700_000_000_000,
      scanX: 12.44,
      scanY: 3.11,
      deviceX: 11,
      deviceY: 2.8,
      unit: "m",
    });
    expect(json.captures[0].label).toContain("yakalandı 14:03:22");
  });

  it("eksik konum null — 0 değil", () => {
    const json = JSON.parse(captureJson(captureRecords([row({ capture: tag({ deviceX: null, deviceY: null }) })])));
    expect(json.captures[0].deviceX).toBeNull();
    expect(json.captures[0].deviceY).toBeNull();
  });
});

describe("captureExportPlan — kapı ve dosya adları", () => {
  it("yakalanan yoksa ok:false + sebep; metin üretilmez", () => {
    const plan = captureExportPlan({ rows: [], now: new Date("2026-12-05T09:07:00") });
    expect(plan.ok).toBe(false);
    expect(plan.reason).toContain("yakalanan obje yok");
    expect(plan.csv).toBe("");
    expect(plan.json).toBe("");
    expect(plan.records).toEqual([]);
  });

  it("yakalanan varsa CSV + JSON birlikte hazır (aynı kayıt kümesi)", () => {
    const plan = captureExportPlan({
      rows: [row({ index: 0, capture: tag({ atMs: 1_700_000_000_000 }) }), row({ index: 1, capture: tag({ atMs: 1_700_000_005_000 }) })],
      name: "kayit.bin",
      now: new Date("2026-12-05T09:07:00"),
    });
    expect(plan.ok).toBe(true);
    expect(plan.records).toHaveLength(2);
    expect(plan.base).toBe(captureExportBase(new Date("2026-12-05T09:07:00")));
    expect(plan.csvName).toMatch(/^votex-yakalanan-\d{8}-\d{4}\.csv$/);
    expect(plan.jsonName).toMatch(/^votex-yakalanan-\d{8}-\d{4}\.json$/);
    expect(plan.csv.trimEnd().split("\r\n")).toHaveLength(3);
    const json = JSON.parse(plan.json);
    expect(json.count).toBe(2);
    expect(json.recording).toBe("kayit.bin");
  });
});
