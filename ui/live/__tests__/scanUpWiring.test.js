import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * ÇEKİM EKSENİ TEK KAYNAKTAN (panel → 2B + 3B).
 *
 * Neden kilit: 2B harita manyetik iz yoluna düştüğünde `panel.scene.points`i
 * DEĞİL manyetik listeyi çizer. Eksen iki ayrı listeden okunursa iki görünüm
 * farklı yöne döner — bu yüzden liste seçimi ve eksen hesabı panelde TEK kez
 * yapılır (`planDrawPoints` + `scanUpEvidenceNow`) ve AYNI nesne iki görünüme
 * geçer. 3B/çizim tarafı ikinci bir eksen hesabı yapmaz.
 */
const panel = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const surface = readFileSync(new URL("../liveSurface.js", import.meta.url), "utf8");
const view = readFileSync(new URL("../../ui/livePlanView.js", import.meta.url), "utf8");

describe("çekim ekseni tek kaynaktan", () => {
  it("eksen kanıtı haritanın ÇİZDİĞİ listeden bir kez hesaplanır", () => {
    expect(panel).toContain("function planDrawPoints()");
    expect(panel).toContain("function scanUpEvidenceNow()");
    expect(panel).toContain(
      "return scanUpRotation(planDrawPoints().mapPoints, { enabled: scanUpOn() });",
    );
    // Manyetik yol da AYNI yardımcıdan geçer: liste ikinci kez seçilmez.
    expect(panel).toContain(
      "const { points, mapPoints, magneticActive, magneticPosition, mapNote, last } = planDrawPoints();",
    );
  });

  it("2B harita ve 3B AYNI kanıt nesnesini okur", () => {
    expect(panel).toContain("scanUp: scanUpEvidenceNow(),");
    expect(panel).toContain("scanUpEvidence: scanUpEvidenceNow(),");
    // Açılma anındaki kadraj da aynı kanıttan kurulur (üçüncü çağrı).
    const occurrences = panel.match(/scanUpEvidence: scanUpEvidenceNow\(\),/g) || [];
    expect(occurrences.length).toBe(2);
  });

  it("seçenek kapanınca 3B ÖNCEKİ yöne döner (tek yol `releaseScanUp`)", () => {
    expect(panel).toContain("releaseScanUp({ surface: panel.scene, stage: stage(), invalidate });");
    expect(panel).toContain("releaseScanUp,");
  });

  it("3B ve çizim ikinci bir eksen hesabı yapmaz", () => {
    // Çağrı YOK (yorumda adı geçebilir): eksen yalnız panelde hesaplanır.
    expect(surface).not.toContain("scanUpRotation(");
    expect(view).not.toContain("scanUpRotation(");
  });
});
