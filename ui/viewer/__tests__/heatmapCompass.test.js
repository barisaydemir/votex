import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { planCompassRose, planCompassRoseText } from "../../live/planCompass.js";

/**
 * CSV ISI HARİTASINDA YÖN (K/D/G/B).
 *
 * Operatör isteği: "csv de yön istiyorum kuzey güney batı doğu".
 *
 * Kilitlenen sözleşme:
 *  - Yön geometrisi TEK kaynaktan gelir (`ui/live/planCompass.js`): açı kuralı
 *    (0° = sağ = D, 90° = alt = G, 180° = sol = B, 270° = üst = K) ikinci kez
 *    yazılmaz; CSV tarafı yalnız ÇİZER.
 *  - K haritasının ÜSTÜNÜ gösterir; cihaz manyetik kuzey ölçmediği için künye
 *    her zaman "pusula kuzeyi değil" yazar (uydurma kuzey iddiası yok).
 *  - Gül yapı işaretlerinden SONRA çizilir (plaka ile köşede), yani tespit
 *    etiketleri gülü örtmez; yakınlaştırma gülü kaydırmaz (çerçeve öğesidir).
 */

const overlaySrc = readFileSync(join(process.cwd(), "ui", "viewer", "csvOverlay.js"), "utf8");

function renderBody() {
  const start = overlaySrc.indexOf("export function renderCsvHeatmap");
  expect(start).toBeGreaterThan(0);
  const end = overlaySrc.indexOf("// Birim gösterge", start);
  return overlaySrc.slice(start, end > start ? end : start + 8000);
}

describe("planCompassRose — CSV haritasının köşe gülü", () => {
  it("dört ana yönü K/D/G/B olarak üretir (0° sağ, 270° üst)", () => {
    const rose = planCompassRose({ width: 460, height: 280 });
    expect(rose.ok).toBe(true);
    expect(rose.letters.map((item) => item.letter)).toEqual(["D", "G", "B", "K"]);
    const K = rose.letters.find((item) => item.letter === "K");
    const G = rose.letters.find((item) => item.letter === "G");
    const D = rose.letters.find((item) => item.letter === "D");
    const B = rose.letters.find((item) => item.letter === "B");
    // K üstte, G altta, D sağda, B solda — haritanın kendi ekseni.
    expect(K.y).toBeLessThan(rose.center.y);
    expect(G.y).toBeGreaterThan(rose.center.y);
    expect(D.x).toBeGreaterThan(rose.center.x);
    expect(B.x).toBeLessThan(rose.center.x);
    // Sağ/sol harf İÇERİ doğru büyür, üst/alt ortalı.
    expect(D.align).toBe("left");
    expect(B.align).toBe("right");
    expect(K.align).toBe("center");
    expect(G.align).toBe("center");
  });

  it("gül sağ üst köşeye oturur, ok yukarı bakar ve tuval içinde kalır", () => {
    const width = 460;
    const height = 280;
    const rose = planCompassRose({ width, height });
    expect(rose.center.x).toBeGreaterThan(width / 2);
    expect(rose.center.y).toBeLessThan(height / 2);
    // Ok haritanın üstünü gösterir (y küçülür).
    expect(rose.arrow.y1).toBeLessThan(rose.arrow.y0);
    expect(rose.arrow.x).toBeCloseTo(rose.center.x, 6);
    for (const item of rose.letters) {
      expect(item.x).toBeGreaterThan(0);
      expect(item.x).toBeLessThan(width);
      expect(item.y).toBeGreaterThan(0);
      expect(item.y).toBeLessThan(height);
    }
    // Plaka da tuvalin içinde (kenara taşmaz).
    expect(rose.box.x).toBeGreaterThanOrEqual(0);
    expect(rose.box.x + rose.box.w).toBeLessThanOrEqual(width);
    expect(rose.box.y + rose.box.h).toBeLessThanOrEqual(height);
  });

  it("tuval okunamıyorsa gül UYDURULMAZ (sebep yazılır)", () => {
    expect(planCompassRose({}).ok).toBe(false);
    expect(planCompassRose({}).reason).toBe("harita tuvali yok");
    expect(planCompassRose({ width: 0, height: 100 }).ok).toBe(false);
    const tiny = planCompassRose({ width: 20, height: 20 });
    expect(tiny.ok).toBe(false);
    expect(tiny.letters).toEqual([]);
    expect(tiny.arrow).toBeNull();
  });

  it("künye dört yönü ADIYLA yazar ve kuzey iddiasını reddeder", () => {
    expect(planCompassRoseText()).toBe(
      "yön: doğu sağda (D) · güney altta (G) · batı solda (B) · kuzey üstte (K) · pusula kuzeyi değil",
    );
  });
});

describe("csvOverlay — yön gülü çizim yolu", () => {
  it("geometri tek kaynaktan gelir (viewer'da ikinci açı kuralı yok)", () => {
    expect(overlaySrc).toContain('from "../live/planCompass.js"');
    expect(overlaySrc).toContain("planCompassRose");
    // Açı formülü ve yön sözcüğü viewer'da YAZILMAZ.
    expect(overlaySrc).not.toContain("Math.atan2");
    expect(overlaySrc).not.toContain('"kuzey"');
  });

  it("gül yapı işaretlerinden SONRA çizilir (etiketleri örtmez)", () => {
    const body = renderBody();
    const structures = body.indexOf("drawStructuresOnHeatmap");
    const rose = body.indexOf("drawCompassRose(canvas.getContext");
    expect(structures).toBeGreaterThan(0);
    expect(rose).toBeGreaterThan(structures);
  });

  it("künye satırı yön notunu taşır", () => {
    const body = renderBody();
    expect(body).toContain("planCompassRoseText()");
    expect(body).toContain("${zoomNote}${compassNote}");
  });

  it("gül çizimi plakalı ve harf harf yazar (tek çizim noktası)", () => {
    const start = overlaySrc.indexOf("function drawCompassRose");
    expect(start).toBeGreaterThan(0);
    const body = overlaySrc.slice(start, start + 2400);
    expect(body).toContain("planCompassRose({ width: displayW, height: displayH })");
    expect(body).toContain("if (!rose.ok) return false;");
    // Dört harf modelden gelir — sabit "K/D/G/B" listesi ikinci kez yazılmaz.
    expect(body).toContain("for (const item of letters)");
    expect(body).not.toContain('["D", "G", "B", "K"]');
  });
});
