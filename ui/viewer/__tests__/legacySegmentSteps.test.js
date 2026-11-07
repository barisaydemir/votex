import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureSegmentSteps } from "../legacyMeasurementImport.js";

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

/**
 * Operatörün cihaz JSON'u (Legacy3DMagDevice): 776 satır · 8 geçiş ·
 * `segment_steps` YOK. Ölçülen geçiş uzunlukları aşağıdaki gibi.
 */
const PASS_LENGTHS = [103, 90, 106, 97, 95, 97, 95, 93];

function deviceDoc({ steps = null } = {}) {
  const segments = [];
  let from = 0;
  for (const length of PASS_LENGTHS) {
    segments.push([from, from + length]);
    from += length;
  }
  const doc = {
    version: "1.0",
    metadata: { version: "1.0", device_code: "Legacy3DMagDevice", x_meters: 8, y_meters: 8 },
    scan: {
      columns: ["time", "x", "y", "z", "x_coords", "y_coords"],
      data: [],
    },
    segment_ranges: segments,
  };
  if (steps) doc.segment_steps = steps;
  return JSON.stringify(doc);
}

describe("ensureSegmentSteps — cihaz adım sayısı vermediğinde", () => {
  it("adım sayılarını geçişlerden yazar (776 satır 8 adıma çökmez)", () => {
    const out = ensureSegmentSteps(deviceDoc());
    expect(out.added).toBe(true);
    expect(out.steps).toEqual(PASS_LENGTHS);
    expect(out.steps.reduce((sum, n) => sum + n, 0)).toBe(776);
    const doc = JSON.parse(out.content);
    expect(doc.segment_steps).toEqual(PASS_LENGTHS);
    expect(doc.segment_ranges).toHaveLength(8);
    // Belgenin geri kalanı korunur — ikinci bir dönüşüm yapılmaz.
    expect(doc.metadata.device_code).toBe("Legacy3DMagDevice");
    expect(doc.metadata.x_meters).toBe(8);
    expect(doc.scan.columns).toHaveLength(6);
  });

  it("sayılar zaten varsa belgeyi birebir korur", () => {
    const source = deviceDoc({ steps: PASS_LENGTHS });
    const out = ensureSegmentSteps(source);
    expect(out.added).toBe(false);
    expect(out.content).toBe(source);
  });

  it("geçiş yoksa, JSON bozuksa ya da aralık geçersizse dokunmaz", () => {
    const noRanges = JSON.stringify({ version: "1.0", scan: { columns: [], data: [] } });
    expect(ensureSegmentSteps(noRanges)).toMatchObject({ added: false, content: noRanges });
    expect(ensureSegmentSteps("{bozuk")).toMatchObject({ added: false, content: "{bozuk" });
    expect(ensureSegmentSteps(null)).toMatchObject({ added: false, content: "" });
    const badRange = JSON.stringify({ segment_ranges: [[0, 5], [9, 3]] });
    expect(ensureSegmentSteps(badRange)).toMatchObject({
      added: false,
      content: badRange,
      reason: "bozuk aralık",
    });
    const notObject = JSON.stringify([1, 2, 3]);
    expect(ensureSegmentSteps(notObject)).toMatchObject({ added: false, content: notObject });
  });

  it("eksik/kısmi sayı listesi tamamlanır (uzunluk uyuşmazlığı)", () => {
    const out = ensureSegmentSteps(deviceDoc({ steps: [103] }));
    expect(out.added).toBe(true);
    expect(out.steps).toEqual(PASS_LENGTHS);
    expect(JSON.parse(out.content).segment_steps).toEqual(PASS_LENGTHS);
  });
});

describe("JSON analiz kapısı adım sayısını tek kuraldan yazar", () => {
  const panelSrc = read("ui", "ui", "legacyDikPanel.js");

  it("analyzeLegacyContent eksik sayıyı analizden ÖNCE tamamlar", () => {
    const at = panelSrc.indexOf("export async function analyzeLegacyContent(");
    expect(at, "analyzeLegacyContent bulunmalı").toBeGreaterThan(-1);
    const body = panelSrc.slice(at, at + 2600);
    const preparedAt = body.indexOf("ensureSegmentSteps(content)");
    const analyzeAt = body.indexOf("await analyzeLegacyDikJson(");
    expect(preparedAt, "eksik sayı kapıda tamamlanmalı").toBeGreaterThan(-1);
    expect(analyzeAt).toBeGreaterThan(preparedAt);
    expect(body).toContain("prepared.content");
    // Ham içerik ve arşiv AYNI belgeyi taşır — ikinci bir belge üretilmez.
    expect(body).toContain("state.legacyDikRawContent = prepared.content;");
  });
});
