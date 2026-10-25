import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

/**
 * Bağlantı testi: birim kararı ve çerçeve TEK yoldan geçmeli.
 *
 * Saf kararlar `csvUnits.test.js` / `frameScale.test.js`te ölçülür; burada
 * panelin o kararları İKİNCİ bir dönüşüm eklemeden kullandığı kilitlenir
 * (repo kuralı: panelde kural kopyası yok).
 */
describe("CSV birim + çerçeve bağlantısı", () => {
  const csvPanel = read("ui/ui/csvPanel.js");
  const unifiedPanel = read("ui/hybrid/unifiedPanel.js");

  it("birim yalnız csvUnits'ten okunur", () => {
    expect(csvPanel).toContain('from "../hybrid/csvUnits.js"');
    expect(unifiedPanel).toContain("import { appliedCsvUnit } from './csvUnits.js'");
    // Panel kendi birim/ölçek tablosunu yazmaz.
    expect(csvPanel).not.toMatch(/0\.01\s*\*\s*.*point/);
    expect(csvPanel).not.toContain("UNIT_SCALE");
  });

  it("birim değişimi TEK yeniden ayrıştırma yolundan geçer", () => {
    expect(csvPanel).toContain("...(unit ? { unit } : {})");
    expect(csvPanel).toContain("const next = await analyzeCsv(state.csvContent, state.csvFileName, unit || null)");
    // 3B yüzey aynı birimi okur.
    expect(csvPanel).toContain("unit: state.csvData?.unit || undefined");
  });

  it("tespit satırı birim ekinden okur ve tünel boyunu ayrı bölmez", () => {
    expect(csvPanel).toContain("const u = csvUnitSuffix(state.csvData);");
    expect(csvPanel).not.toMatch(/Math\.hypot\([^)]*\)\s*\/\s*1000/);
  });

  it("hibrit çerçeve veri sınırlarını havuzdan önce okur", () => {
    expect(hybridPanelUsesDataBounds()).toBe(true);
    expect(unifiedPanel).toContain("bounds: metricDataBounds()");
    // Birim kanıtı yoksa ham sınırlar metre sayılmaz.
    expect(unifiedPanel).toContain("if (!appliedCsvUnit(csv)) return null;");
  });

  it("veriden kurulan çerçeve tercih olarak KAYDEDİLMEZ", () => {
    expect(unifiedPanel).toContain("frame.source === 'operator' || frame.source === 'mixed'");
  });

  function hybridPanelUsesDataBounds() {
    return /const widthM = clampAxis\(askedW, "en"\) \?\? dataW \?\? fallback;/.test(
      read("ui/hybrid/frameScale.js"),
    );
  }
});
