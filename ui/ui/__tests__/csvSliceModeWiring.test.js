import { describe, expect, it } from "vitest";
import fs from "node:fs";

/**
 * DİLİM GÖSTERİMİ RADYOSU + 3B YANINDAKİ CETVEL — bağlantı kilidi.
 *
 * Operatör isteği: "dilim radyo butonu koyalım istersek bütün dilimler aynı anda
 * yada tek tek seçilsin" ve "3d haritanın yanı metre koyalım". Bu test üç yüzeyin
 * (işaretleme · panel bağlantısı · cetvel yuvası) birbirinden kopmadığını kilitler.
 */
const panel = fs.readFileSync(new URL("../csvPanel.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

describe("CSV dilim radyosu + derinlik cetveli", () => {
  it("iki radyo aynı grupta ve varsayılan \"Tüm dilimler\"", () => {
    expect(html).toContain('name="csv-slice-mode"');
    expect(html).toMatch(/id="csv-slice-mode-all"[^>]*checked/);
    expect(html).toContain('id="csv-slice-mode-one"');
    expect(html).toContain('role="radiogroup"');
  });

  it("panel iki radyoyu da bağlar ve seçimi kaydırıcıya yazar", () => {
    expect(panel).toContain('["csv-slice-mode-all", "all"]');
    expect(panel).toContain('["csv-slice-mode-one", "one"]');
    expect(panel).toContain("function applySliceMode");
    // "Tüm dilimler" kaydırıcıyı 0'a çeker (0 = tümü), tek dilimde 1'e.
    expect(panel).toMatch(/slider\.value = "0";\s*\n\s*slider\.disabled = true;/);
    expect(panel).toMatch(/if \(!\(Number\(slider\.value\) > 0\)\) slider\.value = "1";/);
  });

  it("radyo değişimi 3B'yi yeniden kurar (tek yol build3dFromCsv)", () => {
    const block = panel.slice(panel.indexOf('["csv-slice-mode-all", "all"]'));
    expect(block).toContain("refreshSliceView()");
    expect(block).toContain("build3dFromCsv(true)");
  });

  it("cetvel 3B çerçevesinin içinde ve panelden besleniyor", () => {
    expect(html).toMatch(/id="viewer"[\s\S]{0,200}id="viewer-depth-ruler"/);
    expect(panel).toContain("depthRulerModel(");
    expect(panel).toContain('$("viewer-depth-ruler")');
    // Yeni veri → önceki dosyanın cetveli kalkar.
    expect(panel).toMatch(/rulerEl\.hidden = true; rulerEl\.innerHTML = "";/);
  });

  it("cetvel görünümü tanımlı (yoksa yuva çıplak kalırdı)", () => {
    expect(css).toContain(".viewer-depth-ruler {");
    expect(css).toContain(".viewer-depth-ruler .vdr-tick {");
    expect(css).toContain(".csv-slice-mode-row {");
  });

  it("rapor satırları yüzeyden aşağıya sıralanır", () => {
    expect(panel).toContain("const ordered = [...rep.slices].sort((a, b) => Number(b.yMax) - Number(a.yMax));");
    expect(panel).toContain("for (const s of ordered) {");
    expect(panel).toContain("yüzeyden aşağıya");
  });
});
