import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  HEATMAP_ZOOM_MAX,
  HEATMAP_ZOOM_MIN,
  clampHeatmapZoom,
  formatHeatmapZoom,
  getHeatmapZoom,
  heatmapViewFractions,
  nextHeatmapZoom,
  resetHeatmapZoom,
  resolveHeatmapView,
  setHeatmapZoom,
  zoomHeatmapAt,
  zoomHeatmapStep,
} from "../heatmapZoom.js";
import { bindHeatmapPick, heatmapPixelToGrid, heatmapPixelToGridRaw } from "../csvHeatmap.js";

/**
 * heatmapZoom.test.js — ısı haritası büyütme/küçültme.
 *
 * Kural: yakınlaştırma TUVAL büyütmesi değil GÖRÜNÜM PENCERESİDİR. Çizim,
 * eksen sayıları, yapı işaretleri ve ipucu aynı pencereyi okur; bu yüzden
 * pencere matematiği tek modülde ve burada kilitlidir.
 */

const bounds = { xMin: 0, xMax: 1e7, yMin: 0, yMax: 1e7 };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

beforeEach(() => resetHeatmapZoom());

describe("heatmapZoom — ölçek durumu", () => {
  it("0.25× altına inmez (küçültme var), 8× üstüne çıkmaz", () => {
    expect(HEATMAP_ZOOM_MIN).toBe(0.25);
    expect(HEATMAP_ZOOM_MAX).toBe(8);
    expect(clampHeatmapZoom(0.25)).toBe(0.25);
    expect(clampHeatmapZoom(0.1)).toBe(0.25);
    expect(clampHeatmapZoom(99)).toBe(8);
    // NaN güvenli tarafa (tüm veri) düşer — küçültmeye değil.
    expect(clampHeatmapZoom(NaN)).toBe(1);
  });

  it("adımlar ikiye katlar: 1 → 2 → 4 → 8 → 8, küçültme 1 → 0.5 → 0.25 → 0.25", () => {
    const up = [];
    for (let i = 0; i < 4; i++) up.push(zoomHeatmapStep(1).zoom);
    expect(up).toEqual([2, 4, 8, 8]);
    // 8×'ten geri: 4 → 2 → 1 → 0.5 → 0.25 (taban) → 0.25
    const down = [];
    for (let i = 0; i < 6; i++) down.push(zoomHeatmapStep(-1).zoom);
    expect(down).toEqual([4, 2, 1, 0.5, 0.25, 0.25]);
    expect(nextHeatmapZoom(1, -1)).toBe(0.5);
    expect(nextHeatmapZoom(0.25, -1)).toBe(0.25);
    expect(nextHeatmapZoom(8, 1)).toBe(8);
  });

  it("sıfırlama tüm veri çerçevesine ve merkeze döner", () => {
    setHeatmapZoom({ zoom: 4, cx: 0.2, cy: 0.8 });
    expect(getHeatmapZoom()).toEqual({ zoom: 4, cx: 0.2, cy: 0.8 });
    expect(resetHeatmapZoom()).toEqual({ zoom: 1, cx: 0.5, cy: 0.5 });
  });

  it("etiket okunur: 1×, 2×, 4× ve küçültmede 0.5× / 0.25×", () => {
    expect(formatHeatmapZoom(1)).toBe("1×");
    expect(formatHeatmapZoom(2)).toBe("2×");
    expect(formatHeatmapZoom(4)).toBe("4×");
    expect(formatHeatmapZoom(0.5)).toBe("0.5×");
    expect(formatHeatmapZoom(0.25)).toBe("0.25×");
  });
});

describe("heatmapZoom — görünüm penceresi", () => {
  it("1× tüm veri çerçevesidir", () => {
    const view = resolveHeatmapView(bounds, { zoom: 1, cx: 0.5, cy: 0.5 });
    expect([view.xMin, view.xMax, view.yMin, view.yMax]).toEqual([0, 1e7, 0, 1e7]);
    expect(view.zoom).toBe(1);
  });

  it("2× pencerenin YARISINI, 4× çeyreğini gösterir ve veri sınırında kalır", () => {
    const v2 = resolveHeatmapView(bounds, { zoom: 2, cx: 0.5, cy: 0.5 });
    expect(near(v2.xMin, 2.5e6) && near(v2.xMax, 7.5e6)).toBe(true);
    const v4 = resolveHeatmapView(bounds, { zoom: 4, cx: 0.5, cy: 0.5 });
    expect(near(v4.xMin, 3.75e6) && near(v4.xMax, 6.25e6)).toBe(true);

    // Merkez sol kenarda: pencere dışarı TAŞMAZ, xMin'den başlar.
    const edge = resolveHeatmapView(bounds, { zoom: 4, cx: 0, cy: 1 });
    expect(edge.xMin).toBe(0);
    expect(near(edge.xMax, 2.5e6)).toBe(true);
    expect(near(edge.yMax, 1e7) && near(edge.yMin, 7.5e6)).toBe(true);
  });

  it("pencere veri çerçevesindeki ORANA çevrilir (piksel→hücre eşlemesi)", () => {
    const view = resolveHeatmapView(bounds, { zoom: 2, cx: 0.5, cy: 0.5 });
    const vf = heatmapViewFractions(view, bounds);
    expect(near(vf.x0, 0.25) && near(vf.x1, 0.75)).toBe(true);
    expect(near(vf.y0, 0.25) && near(vf.y1, 0.75)).toBe(true);
    // 1× oranı tam çerçeve
    const full = heatmapViewFractions(resolveHeatmapView(bounds, getHeatmapZoom()), bounds);
    expect([full.x0, full.x1, full.y0, full.y1]).toEqual([0, 1, 0, 1]);
  });

  it("küçültme penceresi veri çerçevesini ORTALI genişletir (kırpılmaz)", () => {
    const v = resolveHeatmapView(bounds, { zoom: 0.5, cx: 0.5, cy: 0.5 });
    expect(near(v.xMin, -0.5e7) && near(v.xMax, 1.5e7)).toBe(true);
    expect(near(v.yMin, -0.5e7) && near(v.yMax, 1.5e7)).toBe(true);
    const vf = heatmapViewFractions(v, bounds);
    expect(near(vf.x0, -0.5) && near(vf.x1, 1.5)).toBe(true);
    expect(near(vf.y0, -0.5) && near(vf.y1, 1.5)).toBe(true);
    // 4× küçültme: pencere çerçevenin DÖRT katı, veri ortada 1/4 kalır.
    const vq = resolveHeatmapView(bounds, { zoom: 0.25, cx: 0.5, cy: 0.5 });
    expect(near(vq.xMin, -1.5e7) && near(vq.xMax, 2.5e7)).toBe(true);
    const vfq = heatmapViewFractions(vq, bounds);
    expect(near(vfq.x1 - vfq.x0, 4)).toBe(true);
  });

  it("imlecin altındaki nokta yakınlaşınca İMLECİN ALTINDA kalır", () => {
    const point = { x: 0.25, y: 0.5 };
    zoomHeatmapAt(point, 1);
    const vf = heatmapViewFractions(resolveHeatmapView(bounds, getHeatmapZoom()), bounds);
    // Tıklanan veri oranı pencerenin AYNI göreli yerinde kalır: 1×'te %25 → 2×'te yine %25
    expect(near((0.25 - vf.x0) / (vf.x1 - vf.x0), 0.25, 1e-6)).toBe(true);
    // İkinci adımda da aynı nokta altında kalır
    const before = getHeatmapZoom();
    const again = heatmapViewFractions(resolveHeatmapView(bounds, before), bounds);
    zoomHeatmapAt({ x: 0.25, y: 0.5 }, 1);
    const after = heatmapViewFractions(resolveHeatmapView(bounds, getHeatmapZoom()), bounds);
    const relBefore = (0.25 - again.x0) / (again.x1 - again.x0);
    const relAfter = (0.25 - after.x0) / (after.x1 - after.x0);
    expect(near(relBefore, relAfter, 1e-6)).toBe(true);
  });

  it("küçültmede piksel→hücre eşlemesi ızgarayı ORTAYA koyar (kenar hücre DIŞI)", () => {
    const vf = { x0: -0.5, x1: 1.5, y0: -0.5, y1: 1.5 };
    // Çizim KIRPILMAMIŞ eşlemeyi okur: kenar pikselleri ızgara dışında (−4 / 11).
    expect(heatmapPixelToGridRaw(0, 0, 160, 160, vf, 8, 8).gx).toBe(-4);
    expect(heatmapPixelToGridRaw(80, 80, 160, 160, vf, 8, 8).gx).toBe(4);
    expect(heatmapPixelToGridRaw(159, 80, 160, 160, vf, 8, 8).gx).toBe(11);
    // İpucu KIRPILMIŞ eşlemeyi kullanır (kenarda son hücre / ilk hücre).
    expect(heatmapPixelToGrid(0, 0, 160, 160, vf, 8, 8).gx).toBe(0);
    expect(heatmapPixelToGrid(159, 80, 160, 160, vf, 8, 8).gx).toBe(7);
  });

  it("çizim ızgara dışı hücreyi ATLAR (marja komşu satırın rengi basılmaz)", () => {
    const heatmapSrc = readFileSync(join(process.cwd(), "ui", "viewer", "csvHeatmap.js"), "utf8");
    expect(heatmapSrc).toContain("gx >= gridW || gy >= gridH");
    const guard = heatmapSrc.slice(heatmapSrc.indexOf("gx >= gridW || gy >= gridH") - 120);
    expect(guard).toContain("continue;");
  });

  it("piksel→hücre eşlemesi pencereyi okur (ızgara köşesini değil)", () => {
    const gridW = 8, gridH = 8, displayW = 160, displayH = 160;
    const full = heatmapPixelToGrid(80, 80, displayW, displayH, null, gridW, gridH);
    expect(full.gx).toBe(4);
    const zoomed = heatmapPixelToGrid(80, 80, displayW, displayH, { x0: 0.5, x1: 1, y0: 0, y1: 1 }, gridW, gridH);
    expect(zoomed.gx).toBe(6); // veri oranı 0,75 → ızgara 6
    expect(zoomed.gy).toBe(4);
    expect(near(zoomed.fx, 0.75)).toBe(true);
    // Sol kenar pencerenin başı, sağ kenar pencerenin sonu
    expect(heatmapPixelToGrid(0, 0, displayW, displayH, { x0: 0.5, x1: 1, y0: 0, y1: 1 }, gridW, gridH).gx).toBe(4);
    expect(heatmapPixelToGrid(displayW, 0, displayW, displayH, { x0: 0.5, x1: 1, y0: 0, y1: 1 }, gridW, gridH).gx).toBe(7);
  });
});

describe("heatmapZoom — ipucu (pick) yakınlaştırmayı izler", () => {
  function stubCanvas(width = 200, height = 100) {
    const handlers = {};
    const canvas = {
      id: "csv-heatmap-canvas",
      style: {},
      addEventListener: (t, fn) => { handlers[t] = fn; },
      removeEventListener: (t) => { delete handlers[t]; },
      getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    };
    return { canvas, handlers };
  }

  it("yakınlaşınca aynı imleç EKRANDAKİ noktayı bulur (ızgara köşesini değil)", () => {
    const points = [
      { x: 0.75e7, y: 0.5e7, z: 0, magnetic: 11 }, // ekranda ortadaki, sağ yarı
      { x: 0.5e7, y: 0.5e7, z: 0, magnetic: 22 },  // veri merkezi
      { x: 0.1e7, y: 0.5e7, z: 0, magnetic: 33 },
    ];
    const g = { innerWidth: 1200 };
    globalThis.window = g;
    const tooltip = () => ({ style: {}, offsetWidth: 150, offsetHeight: 60, innerHTML: "" });

    // Yakınlaştırma YOK: ekran ortası = veri merkezi → #2
    {
      const { canvas, handlers } = stubCanvas();
      const tip = tooltip();
      bindHeatmapPick(canvas, points, bounds, tip, { gridW: 8, gridH: 8 });
      handlers.mousemove({ clientX: 100, clientY: 50 });
      expect(tip.innerHTML.startsWith('<strong style="color:#6aee88">◉ #2</strong>')).toBe(true);
    }

    // 2× pencere sağ yarıda: ekran ortası artık veri oranı 0,75 → #1
    {
      const { canvas, handlers } = stubCanvas();
      const tip = tooltip();
      bindHeatmapPick(canvas, points, bounds, tip, {
        gridW: 8, gridH: 8,
        view: { x0: 0.5, x1: 1, y0: 0, y1: 1 },
      });
      handlers.mousemove({ clientX: 100, clientY: 50 });
      // Başlık seçilen NOKTADIR; alt satırlar komşu listesidir (orada #2 görünür).
      expect(tip.innerHTML.startsWith('<strong style="color:#6aee88">◉ #1</strong>')).toBe(true);
    }
  });
});

describe("heatmapZoom — panel bağlantısı", () => {
  const src = readFileSync(join(process.cwd(), "ui", "ui", "csvPanel.js"), "utf8");
  const html = readFileSync(join(process.cwd(), "index.html"), "utf8");

  it("düğmeler HTML'de var ve panel onları bağlar", () => {
    for (const id of ["csv-zoom-in", "csv-zoom-out", "csv-zoom-reset", "csv-zoom-label"]) {
      expect(html, id).toContain(`id="${id}"`);
    }
    const start = src.indexOf("export function bindCsvPanel");
    expect(src.slice(start, start + 2000)).toContain("bindCsvZoom()");
  });

  it("ölçek değişimi analizi değil GÖRÜNÜMÜ yeniler (tek çağrı yolu)", () => {
    const zoomBody = src.slice(src.indexOf("function applyHeatmapZoom"), src.indexOf("function bindCsvZoom"));
    expect(zoomBody).toContain("_heatmap(last.csvData, last.opts)");
    expect(zoomBody).toContain("_bindHeatmapPick(last.csvData)");
    // Yakınlaştırma yalnız görünümdür: analiz/tespit zinciri çağrılmaz.
    expect(zoomBody).not.toContain("runSliceAnalysis");
    expect(zoomBody).not.toContain("build3dFromCsv");
    expect(zoomBody).not.toContain("autoAnalyzeCsv");
  });

  it("yeni dosya 1× ile açılır (önceki görünüm taşınmaz)", () => {
    const clearBody = src.slice(src.indexOf("export function clearCsvAnalysis"), src.indexOf("registerAnalysisSurface({"));
    expect(clearBody).toContain("resetHeatmapZoom()");
    expect(clearBody).toContain("_lastHeatmap = null");
  });
});
