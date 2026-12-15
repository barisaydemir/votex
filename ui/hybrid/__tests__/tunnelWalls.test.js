import { describe, expect, it } from "vitest";
import { clusterBoxOfDetection, opposingWalls, surfaceDepthReference, tunnelDepthGate } from "../tunnelWalls.js";
import { computeGridStats } from "../structureTiers.js";

const RES = 20;
const SPAN_M = 20;

/** Düz zemin + isteğe bağlı düşük koridor ve iki yanda yüksek duvar. */
function grid({ low = null, wallA = false, wallB = false } = {}) {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) {
      let magnetic = 500;
      if (low && gx >= low.x0 && gx <= low.x1 && gy >= low.y0 && gy <= low.y1) magnetic = 300;
      if (wallA && gy === low.y0 - 1 && gx >= low.x0 && gx <= low.x1) magnetic = 900;
      if (wallB && gy === low.y1 + 1 && gx >= low.x0 && gx <= low.x1) magnetic = 900;
      cells.push({ x: (gx + 0.5) / RES, y: (gy + 0.5) / RES, gx, gy, magnetic });
    }
  }
  return cells;
}

const LOW = { x0: 4, x1: 14, y0: 8, y1: 10 };
const box = {
  minX: LOW.x0 / RES,
  maxX: (LOW.x1 + 1) / RES,
  minY: LOW.y0 / RES,
  maxY: (LOW.y1 + 1) / RES,
};
const measure = (cells) => opposingWalls({
  cells,
  cluster: box,
  gridRes: RES,
  stats: computeGridStats(cells),
  seedZ: 1.75,
});

describe("tunnelWalls — karşılıklı iki duvar kanıtı", () => {
  it("iki yanda duvar varsa çift ölçülür ve kapı geçer", () => {
    const out = measure(grid({ low: LOW, wallA: true, wallB: true }));
    expect(out.measured).toBe(true);
    expect(out.ok).toBe(true);
    // Eşik VERİDEN: arka plan + gürültü (MAD). Sabit σ çarpanı yok.
    expect(out.background).toBe(500);
    expect(out.noise).toBe(0);
    expect(out.why).toContain("karşılıklı iki duvar");
  });

  it("tek yüzeyli şerit (yalnız bir yanda duvar) tünel DEĞİL", () => {
    const out = measure(grid({ low: LOW, wallA: true, wallB: false }));
    expect(out.measured).toBe(true);
    expect(out.ok).toBe(false);
    expect(out.why).toContain("tek yüzeyli şerit");
  });

  it("duvarsız şerit tünel DEĞİL (çukurun kenarı duvar sayılmaz)", () => {
    const out = measure(grid({ low: LOW }));
    expect(out.measured).toBe(true);
    expect(out.ok).toBe(false);
    expect(out.why).toContain("karşılıklı duvar yok");
  });

  it("arka plan gürültüsü eşiği VERİDEN büyütür", () => {
    // Aynı duvar yüksekliği, gürültülü zemin: eşik arka plan + MAD olur.
    const noisy = grid({ low: LOW, wallA: true, wallB: true }).map((cell, index) => ({
      ...cell,
      magnetic: cell.magnetic + (index % 7) * 4,
    }));
    const out = measure(noisy);
    expect(out.noise).toBeGreaterThan(0);
    expect(out.ok).toBe(true);
  });

  it("arka planın ÜSTÜNDE ama arka plan+gürültünün ALTINDAki duvar elenir", () => {
    // Zemin 300–700 arası yayılı → arka plan ≈ 500, gürültü (MAD) ≈ 100.
    // Yan bantlar 540: arka planın üstünde, ama eşiğin (≈600) altında. Sabit
    // bir "arka planın üstü" kuralı bu duvarı geçirirdi; VERİDEN gelen eşik
    // geçirmez.
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const wall = (gy === LOW.y0 - 1 || gy === LOW.y1 + 1) && gx >= LOW.x0 && gx <= LOW.x1;
        cells.push({
          x: (gx + 0.5) / RES,
          y: (gy + 0.5) / RES,
          gx,
          gy,
          magnetic: wall ? 540 : 300 + ((gx * 37 + gy * 91) % 401),
        });
      }
    }
    const out = measure(cells);
    expect(out.measured).toBe(true);
    expect(out.background).toBeLessThan(540);
    expect(out.noise).toBeGreaterThan(20);
    expect(out.ok).toBe(false);
  });

  it("iki yanı ızgara dışında kalan koridor ÖLÇÜLEMEDİ der (iddia yok)", () => {
    const edge = opposingWalls({
      cells: grid({ low: { x0: 0, x1: 10, y0: 0, y1: 2 }, wallA: true, wallB: true }),
      cluster: { minX: 0, maxX: 11 / RES, minY: 0, maxY: 3 / RES },
      gridRes: RES,
      stats: computeGridStats(grid()),
    });
    expect(edge.measured).toBe(false);
    expect(edge.ok).toBe(false);
    expect(edge.why).toContain("ölçülmedi");
  });
});

describe("tunnelWalls — derinlik kapısı (mutlak metre eşiği yok)", () => {
  it("tur derinlik dağılımı medyanından derin aday geçer", () => {
    const out = tunnelDepthGate({ depth: 3, depthKnown: true, referenceDepthM: 2 });
    expect(out.ok).toBe(true);
    expect(out.measured).toBe(true);
    expect(out.why).toContain("tur derinlik dağılımı medyanı");
  });

  it("tur derinlik dağılımı medyanından sığ aday geçmez", () => {
    const out = tunnelDepthGate({ depth: 0.4, depthKnown: true, referenceDepthM: 2 });
    expect(out.ok).toBe(false);
    expect(out.why).toContain("sığ şerit");
  });

  it("referans yoksa yalnız ÖLÇÜLMÜŞ derinlik yeter (karşılaştırma uydurulmaz)", () => {
    const out = tunnelDepthGate({ depth: 3, depthKnown: true, referenceDepthM: null });
    expect(out.ok).toBe(true);
    expect(out.why).toContain("karşılaştırma uydurulmaz");
  });

  it("tur derinlik dağılımı: referans TÜM yüzeyden okunur (aday listesinden değil)", () => {
    // Yüzey hücreleri 2,0 m; tek düşük aday 0,3 m → aday kendi referansını
    // üretseydi kapıdan geçerdi; dağılımdan gelen referans onu eler.
    const referenceDepthM = surfaceDepthReference([
      { depth: 2 }, { depth: 2.2 }, { depth: 0.3 }, { depth: 1.9 }, { depth: 2.1 },
    ]);
    expect(referenceDepthM).toBe(2);
    const out = tunnelDepthGate({ depth: 0.3, depthKnown: true, referenceDepthM });
    expect(out.ok).toBe(false);
    expect(out.why).toContain("sığ şerit");
    expect(out.why).toContain("tur derinlik dağılımı medyanı 2.00");
  });

  it("derinlik dağılımı: geçersiz/sıfır derinlik sayılmaz, boş dağılım null döner", () => {
    expect(surfaceDepthReference([])).toBe(null);
    expect(surfaceDepthReference(null)).toBe(null);
    expect(surfaceDepthReference([{ depth: 0 }, { depth: null }, { depth: "" }, { depth: NaN }])).toBe(null);
    expect(surfaceDepthReference([{ depth: 1 }, { depth: 3 }, { depth: 0 }])).toBe(2);
  });

  it("derinlik ölçülmediyse kapı geçmez", () => {
    const out = tunnelDepthGate({ depth: 5, depthKnown: false, referenceDepthM: 2 });
    expect(out.ok).toBe(false);
    expect(out.measured).toBe(false);
  });
});

describe("tunnelWalls — tespitten kutu", () => {
  it("tespit x/z + ölçüyü normalize kutuya çevirir", () => {
    const det = { x: 0, z: 0, widthM: 2, lengthM: 10 };
    const out = clusterBoxOfDetection(det, { widthM: SPAN_M, lengthM: SPAN_M });
    expect(out.minX).toBeCloseTo(0.45, 6);
    expect(out.maxX).toBeCloseTo(0.55, 6);
    expect(out.minY).toBeCloseTo(0.25, 6);
    expect(out.maxY).toBeCloseTo(0.75, 6);
  });

  it("ölçüsü/çerçevesi okunamayan tespit kutu üretmez", () => {
    expect(clusterBoxOfDetection({ x: 0, z: 0 }, { widthM: 20, lengthM: 20 })).toBe(null);
    expect(clusterBoxOfDetection({ x: 0, z: 0, widthM: 2, lengthM: 10 }, { widthM: null })).toBe(null);
  });
});
