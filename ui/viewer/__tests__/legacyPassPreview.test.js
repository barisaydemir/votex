import { describe, expect, it } from "vitest";
import {
  PASS_PREVIEW_COLORS,
  PASS_PREVIEW_PADDING,
  PASS_PREVIEW_SIZE,
  PASS_PREVIEW_UNRELIABLE_COLOR,
  buildPassPreview,
  passEditMarkup,
  passPreviewMarkup,
} from "../legacyPassPreview.js";
import { detectScanPasses } from "../legacyScanPasses.js";

/**
 * Geçiş önizlemesi: operatör ölçümü motora sokmadan önce hatları görür.
 * Kural: çizim `detectScanPasses`in verdiği aralıkları AYNEN gösterir; model
 * yeni bir geçiş kuralı üretmez, güvenilmez sonuçta noktaları tek hat olarak
 * çizer ve sebebi yazar (uydurma bölme/renk sayısı yok).
 */

function serpentine(passes = 3, perPass = 10, step = 0.5, gap = 1) {
  const rows = [];
  for (let p = 0; p < passes; p += 1) {
    for (let i = 0; i < perPass; i += 1) {
      const row = p % 2 === 0 ? i : perPass - 1 - i;
      rows.push({ x: p * gap, y: row * step });
    }
  }
  return rows;
}

/** 45° çapraz serpantin (eksene yaslanmayan tarama). */
function diagonal(passes = 3, perPass = 10, step = 0.5, gap = 1) {
  const along = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
  const across = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    for (let i = 0; i < perPass; i += 1) {
      const t = p % 2 === 0 ? i : perPass - 1 - i;
      points.push({
        x: t * step * along.x + p * gap * across.x,
        y: t * step * along.y + p * gap * across.y,
      });
    }
  }
  return points;
}

/** Eğrisel serpantin: hatlar yay. */
function curved(passes = 3, perPass = 14, sweep = 90, gap = 1, r0 = 6) {
  const stepDeg = sweep / (perPass - 1);
  const points = [];
  for (let p = 0; p < passes; p += 1) {
    const r = r0 - p * gap;
    for (let i = 0; i < perPass; i += 1) {
      const t = p % 2 === 0 ? i : perPass - 1 - i;
      const a = ((-sweep / 2 + t * stepDeg) * Math.PI) / 180;
      points.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
  }
  return points;
}

function coordsOf(polyline) {
  return String(polyline)
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(",").map(Number));
}

describe("legacyPassPreview — geçiş modeli", () => {
  it("serpantin noktalardan çıkan geçişleri AYNI aralıklarla çizer", () => {
    const points = serpentine();
    const passes = detectScanPasses(points);
    expect(passes.reliable).toBe(true);

    const model = buildPassPreview({ points, passes });
    expect(model.pointCount).toBe(30);
    expect(model.passCount).toBe(3);
    expect(model.passes.map((p) => p.count)).toEqual([10, 10, 10]);
    expect(model.passes.map((p) => p.index)).toEqual([1, 2, 3]);
    // Renkler geçiş başına ayrı — operatör hatları karıştırmaz.
    const colors = model.passes.map((p) => p.color);
    expect(new Set(colors).size).toBe(3);
    expect(colors[0]).toBe(PASS_PREVIEW_COLORS[0]);
    for (const entry of model.passes) {
      expect(coordsOf(entry.polyline)).toHaveLength(entry.count);
    }
    expect(model.detail).toBe("3 geçiş · 10/10/10 nokta · y ekseni · 10×3 matris");
    // Matris önizlemede görünür: onaylanınca panel aynı değeri girdilere yazar.
    expect(model.matrix).toMatchObject({ rows: 10, cols: 3, cells: 30, reliable: true });
    expect(model.reliable).toBe(true);
    expect(model.empty).toBe(false);
  });

  it("dikdörtgen olmayan geçişte matris kurulur, boş hücre SAYILIR", () => {
    const points = serpentine();
    const model = buildPassPreview({
      points,
      passes: { reliable: true, segments: [[0, 10], [10, 20], [20, 29]], axis: "y" },
    });
    expect(model.detail)
      .toBe("3 geçiş · 10/10/9 nokta · y ekseni · 10×3 matris · 1 boş hücre");
    expect(model.matrix).toMatchObject({
      rows: 10,
      cols: 3,
      cells: 30,
      filledCells: 29,
      emptyCells: 1,
      reliable: true,
    });
    // Matris kurulduğu için uyarı YOK; boş hücre bir eksik ölçümdür, hata değil.
    expect(model.warning).toBeNull();
  });

  it("çapraz taramayı çapraz olarak adlandırır, geçişleri ve matrisi gösterir", () => {
    const points = diagonal();
    const passes = detectScanPasses(points);
    expect(passes.reliable).toBe(true);
    const model = buildPassPreview({ points, passes });
    expect(model.passCount).toBe(3);
    expect(model.shape).toBe("capraz");
    expect(model.detail).toBe("3 geçiş · 10/10/10 nokta · çapraz tarama · 10×3 matris");
    expect(model.warning).toBeNull();
  });

  it("eğrisel taramayı eğrisel olarak adlandırır", () => {
    const points = curved();
    const passes = detectScanPasses(points);
    expect(passes.reliable).toBe(true);
    const model = buildPassPreview({ points, passes });
    expect(model.shape).toBe("egrisel");
    expect(model.detail).toBe("3 geçiş · 14/14/14 nokta · eğrisel tarama · 14×3 matris");
    expect(model.warning).toBeNull();
  });

  it("art arda geçişler karşıt kenarda başlar (serpantin dönüşü görünür)", () => {
    const points = serpentine();
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    const startYs = model.passes.map((p) => p.start.y);
    // Serpantin: hat bittiği kenardan döner — her yeni geçiş öncekinin
    // karşıt y kenarında başlar (üç geçişte yalnız iki kenar vardır).
    expect(startYs[0]).not.toBe(startYs[1]);
    expect(startYs[1]).not.toBe(startYs[2]);
  });

  it("noktalar tuvalin içinde ve en-boy oranı korunur", () => {
    // Kare tarama: kare görünmeli (esnetilmez).
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const model = buildPassPreview({ points, passes: { reliable: false, segments: [] } });
    const coords = coordsOf(model.passes[0].polyline);
    const xs = coords.map(([x]) => x);
    const ys = coords.map(([, y]) => y);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    expect(Math.abs(width - height)).toBeLessThan(0.2);

    const { width: W, height: H } = PASS_PREVIEW_SIZE;
    const pad = PASS_PREVIEW_PADDING;
    for (const [x, y] of coords) {
      expect(x).toBeGreaterThanOrEqual(pad - 0.1);
      expect(x).toBeLessThanOrEqual(W - pad + 0.1);
      expect(y).toBeGreaterThanOrEqual(pad - 0.1);
      expect(y).toBeLessThanOrEqual(H - pad + 0.1);
    }
  });

  it("y ekseni harita gibi terstir: büyük y yukarıda çizilir", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 0, y: 5 },
    ];
    const model = buildPassPreview({ points, passes: { reliable: false, segments: [] } });
    const [[, y0], [, y1]] = coordsOf(model.passes[0].polyline);
    expect(y1).toBeLessThan(y0);
  });

  it("güvenilmez geçişte tek hat çizer ve sebebi yazar", () => {
    const points = serpentine(1, 12);
    const passes = detectScanPasses(points);
    expect(passes.reliable).toBe(false);

    const model = buildPassPreview({ points, passes });
    expect(model.passCount).toBe(1);
    expect(model.reliable).toBe(false);
    expect(model.passes[0].count).toBe(12);
    expect(model.detail).toContain("geçiş çıkarılamadı");
    expect(model.detail).toContain(passes.reason);
    expect(model.detail).toContain("tek hat olarak gösterildi");
  });

  it("güvenilmez taramada ölçülen NEDEN satırlarını uyarı bloğuna koyar", () => {
    const points = serpentine(1, 12);
    const passes = detectScanPasses(points);
    const model = buildPassPreview({ points, passes });
    expect(model.warning.title).toContain("Geçişler çıkarılamadı");
    expect(model.warning.lines).toEqual(passes.diagnostics);
    expect(model.warning.lines.join(" ")).toContain("yol/kord");
    // Tek hat geçiş gibi renklenmez: soluk, kesikli çizgi.
    expect(model.passes[0].color).toBe(PASS_PREVIEW_UNRELIABLE_COLOR);
  });

  it("dağınık veride neden satırı verimi ve eşiği söyler (uydurma sayı yok)", () => {
    let seed = 123456789;
    const rand = () => {
      seed = (1103515245 * seed + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const points = Array.from({ length: 60 }, () => ({ x: rand() * 10, y: rand() * 10 }));
    const passes = detectScanPasses(points);
    const model = buildPassPreview({ points, passes });
    expect(model.reliable).toBe(false);
    expect(model.warning.lines.join(" ")).toMatch(/%\d+/);
    expect(model.warning.lines.join(" ")).toContain("eşik %50");
  });

  it("geçişler güvenilir ama matris yoksa nedenini uyarı bloğunda söyler", () => {
    const points = serpentine();
    const model = buildPassPreview({
      points,
      passes: { reliable: true, segments: [[0, 10], [10, 20], [20, 29]], axis: "y" },
      matrix: { rows: 0, cols: 0, cells: 0, reliable: false, reason: "geçiş adım sayıları eşit değil (10/10/9)" },
    });
    expect(model.reliable).toBe(true);
    expect(model.warning.title).toContain("Matris türetilemedi");
    expect(model.warning.lines[0]).toContain("10/10/9");
    // Uyarı matris hakkındadır: geçişler yine kullanılır.
    expect(model.warning.lines.join(" ")).toContain("geçişler adım listesi olarak kullanılır");
  });

  it("aralık sınırlarını nokta sayısına kırpar (bozuk girdi çökertmez)", () => {
    const points = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 0 }));
    const model = buildPassPreview({
      points,
      passes: { reliable: true, segments: [[0, 5], [5, 99], [8, 8]], axis: "x" },
    });
    expect(model.passes.map((p) => p.count)).toEqual([5, 5]);
    expect(model.passCount).toBe(2);
  });

  it("sayısal olmayan noktaları atlar, kalanları sırayla çizer", () => {
    const points = [
      { x: 0, y: 0 },
      { x: Number.NaN, y: 1 },
      { x: 2, y: 0 },
      { x: "a", y: "b" },
      { x: 4, y: 0 },
    ];
    const model = buildPassPreview({ points, passes: { reliable: false, segments: [] } });
    expect(model.pointCount).toBe(3);
  });

  it("nokta yoksa boş model döner (markup üretmez)", () => {
    const model = buildPassPreview({ points: [], passes: {} });
    expect(model.empty).toBe(true);
    expect(model.passCount).toBe(0);
    expect(model.detail).toBe("önizleme için nokta yok");
    expect(passPreviewMarkup(model)).toBe("");
  });

  it("tarama alanını ölçülen yayılımdan yazar", () => {
    const model = buildPassPreview({ points: serpentine(), passes: detectScanPasses(serpentine()) });
    // x 0…2 (2.0 m), y 0…4.5 (4.5 m)
    expect(model.extentText).toBe("2 × 4.5 m");
  });
});

describe("legacyPassPreview — SVG markup", () => {
  it("geçiş başına çizgi + numaralı başlangıç halkası basar", () => {
    const points = serpentine();
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    const markup = passPreviewMarkup(model);
    for (const pass of model.passes) {
      expect(markup).toContain(`data-pass="${pass.index}"`);
      expect(markup).toContain(`data-pass-start="${pass.index}"`);
      expect(markup).toContain(`data-pass-label="${pass.index}"`);
      expect(markup).toContain(`stroke="${pass.color}"`);
    }
    expect((markup.match(/<polyline /g) || [])).toHaveLength(3);
    expect((markup.match(/data-pass-start="\d+"/g) || [])).toHaveLength(3);
    // Sayı uydurulmaz: NaN/undefined markup'a sızmaz.
    expect(markup).not.toMatch(/NaN|undefined/);
  });

  it("iç sınırlar için sürüklenebilir tutamak basar (ilk hattın başlangıcı tutamak değil)", () => {
    const points = serpentine();
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    const markup = passPreviewMarkup(model);
    expect((markup.match(/data-boundary="\d+"/g) || [])).toHaveLength(2);
    expect(markup).toContain('data-boundary="1"');
    expect(markup).toContain('data-boundary="2"');
    // Tutamak ölçüm SIRASINDAKİ noktaya yapışır: 2. geçiş 10. noktada başlar.
    expect(model.boundaries).toEqual([
      { ordinal: 1, index: 10, x: expect.any(Number), y: expect.any(Number) },
      { ordinal: 2, index: 20, x: expect.any(Number), y: expect.any(Number) },
    ]);
    expect(model.points).toHaveLength(30);
  });

  it("tek hatta (güvenilmez) numara/halka üretmez, kesikli çizer", () => {
    const points = serpentine(1, 12);
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    const markup = passPreviewMarkup(model);
    expect((markup.match(/<polyline /g) || [])).toHaveLength(1);
    expect(markup).toContain('stroke-dasharray="3 2"');
    // "1" yazmak onu geçiş gibi gösterirdi.
    expect(markup).not.toContain("<circle ");
    expect(markup).not.toContain("data-pass-label");
  });

  it("çapraz/eğrisel geçişlerde her hat ayrı renk ve numaralı halka alır", () => {
    const points = curved();
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    const markup = passPreviewMarkup(model);
    expect((markup.match(/data-pass-start="\d+"/g) || [])).toHaveLength(3);
    expect(markup).not.toContain("stroke-dasharray");
  });

  it("tek hatta tutamak yok, bölme düğmesi var (çıkarılamayan tarama elle onarılabilir)", () => {
    const points = serpentine(1, 12);
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    expect(model.boundaries).toEqual([]);
    expect(model.editable).toBe(true);
    const controls = passEditMarkup(model);
    expect(controls).toContain('data-pass-split="0"');
    expect(controls).not.toContain("data-pass-merge");
  });

  it("düzenleme denetimleri: hat başına böl, sınır başına birleştir, sıfırla", () => {
    const points = serpentine();
    const model = buildPassPreview({ points, passes: detectScanPasses(points) });
    const controls = passEditMarkup(model);
    expect((controls.match(/data-pass-split="\d+"/g) || [])).toHaveLength(3);
    expect((controls.match(/data-pass-merge="\d+"/g) || [])).toHaveLength(2);
    expect(controls).toContain("data-pass-reset");
    // Düzenlenmemiş modelde sıfırlama pasif.
    expect(controls).toMatch(/data-pass-reset="1" disabled/);
    expect(passEditMarkup(buildPassPreview({ points: [] }))).toBe("");
  });

  it("elle düzeltilmiş modeli 'elle düzeltildi' diye adlandırır", () => {
    const points = serpentine();
    const model = buildPassPreview({
      points,
      passes: { reliable: true, segments: [[0, 5], [5, 30]], axis: "y", shape: "duz" },
      edited: true,
    });
    expect(model.detail).toContain("elle düzeltildi");
    expect(model.edited).toBe(true);
    expect(passEditMarkup(model)).toMatch(/data-pass-reset="1"(?! disabled)/);
  });
});
