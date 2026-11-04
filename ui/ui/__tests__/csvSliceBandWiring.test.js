import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * DİLİM SEÇİMİ TEK YOL — panel bağlantısı.
 *
 * Operatör bulgusu (0.4.472): "burada başka bir şey seçiyorum, o başka bir
 * dilimle geçiyor". Panel iki ayrı bant hesabı kullanıyordu (rapor: tüm
 * noktalar, seçim: yeraltı kapısı). Bu dosya panelin tek kaynağı
 * (`sliceBandSelect`) okuduğunu ve radyoyu da hizaladığını kilitler.
 */

const panel = readFileSync(join(process.cwd(), "ui", "ui", "csvPanel.js"), "utf8");

describe("dilim seçimi — tek kaynak", () => {
  it("panel sliceBandsSelect'ten geçer, kendi bant kuralını kurmaz", () => {
    expect(panel).toContain('import { selectSlicePoints } from "../viewer/sliceBandSelect.js";');
    expect(panel).toContain("function slicePointsFor(");
    // Doğrudan sliceDepths çağrısı KALMADI: ikinci kural kapısı.
    expect(panel).not.toContain("sliceDepths(");
    expect(panel).not.toContain("sliceDepths,");
  });

  it("seçim raporu okur (bant sınırı rapordan gelir)", () => {
    const start = panel.indexOf("function slicePointsFor(");
    const body = panel.slice(start, panel.indexOf("function getSliceMode()", start));
    expect(body).toContain("{ report: state.csvSliceReport }");
  });

  it("3B kurulumu ve ısı haritası AYNI seçimi okur", () => {
    // 3B: dilim aktifken dilim noktaları slicePointsFor'dan
    const build = panel.slice(panel.indexOf("const sd = slicePointsFor(slice, sliceCount, csvData.points || []);"));
    expect(build.length).toBeGreaterThan(0);
    // Isı haritası yenileme yolu
    const refreshStart = panel.indexOf("function refreshSliceView()");
    const refresh = panel.slice(refreshStart, refreshStart + 900);
    expect(refresh).toContain("slicePointsFor(v, total)");
  });

  it("rapordan dilim seçmek radyoyu 'Tek dilim'e alır (kaydırıcı pasif kalmasın)", () => {
    const start = panel.indexOf("function selectDepthSlice(");
    const body = panel.slice(start, panel.indexOf("function getSliceCount()", start));
    expect(body).toContain('applySliceMode("one")');
    expect(body).toContain("if (getSliceMode() !== \"one\")");
  });
});
