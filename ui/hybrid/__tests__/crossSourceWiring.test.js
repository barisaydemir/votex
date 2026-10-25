/**
 * crossSourceWiring.test.js — ELIC + füzyon tek bulgu kararının BAĞLANTISI.
 *
 * Kural saf modülde (`targetMerge.test.js`) ve satır biçiminde ölçülür; burada
 * üretim yolları kilitlenir: analiz eşleşmeyi kurup sahneye yalnız
 * `fusionDrawn`ı çizer, panel listesi/canlı kademe/sayaçlar aynı kümeyi ve
 * kanıt haritasını okur. İki yoldan biri `tieredStructures`a dönerse birleşen
 * kopya yeniden satır/gövde olurdu.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("ELIC + füzyon tek bulgu — bağlantı", () => {
  const analysis = read("ui/hybrid/unifiedAnalysis.js");
  const panel = read("ui/hybrid/unifiedPanel.js");

  it("analiz eşleşmeyi kurar, sahneye çizilen kümeyi ve kanıtı döndürür", () => {
    expect(analysis).toContain("consolidateTargets({");
    expect(analysis).toContain("drawStructuresByTier(tierBuckets, crossSource.fusionDrawn");
    expect(analysis).toContain("fusionDrawn: crossSource.fusionDrawn");
    expect(analysis).toContain("crossSourceEvidence: crossSource.evidence");
    expect(analysis).toContain("crossSourceMatched: crossSource.matched");
  });

  it("panel iki yol da çizilen kümeyi + kanıtı okur", () => {
    const uses = panel.match(/fusionDetections: result\.fusionDrawn \|\|/g) || [];
    expect(uses.length).toBe(2);
    const evidence = panel.match(/crossSourceEvidence: result\.crossSourceEvidence/g) || [];
    expect(evidence.length).toBe(2);
  });

  it("canlı kademe yalnız çizilen füzyon kümesini yeniden kademeler", () => {
    expect(panel).toContain("for (const det of result.fusionDrawn || result.tieredStructures");
  });

  it("füzyon sayaçları çizilen kümeyi sayar (birleşen kopya ikinci kez sayılmaz)", () => {
    expect(panel).toContain("const list = result?.fusionDrawn || result?.tieredStructures");
  });

  it("birleşik güven sahneye taşınır; kural tek yerde, panelde ikinci hesap yok", () => {
    // Eşleşme çerçeveye taşınmış tespitlerle kurulur, bu yüzden güven analiz
    // içinde güncellenir — kural `targetMerge`, eşikler `sensitivity`.
    expect(analysis).toContain("applyMergedConfidence(elic.detections, crossSource.evidence");
    const summary = read("ui/hybrid/objectSummary.js");
    expect(summary).toContain("mergedTargetEvidence({");
    expect(summary).not.toContain("combinedConfidence(");
    expect(panel).not.toContain("combinedConfidence(");
    expect(panel).not.toContain("mergedTargetEvidence(");
  });
});
