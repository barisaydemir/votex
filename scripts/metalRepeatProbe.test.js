/**
 * metalRepeatProbe.test.js — metal tekrar sondası (saf testler + opt-in koşum).
 *
 * Koşum: `VOTEX_METAL_REPEAT_AUDIT=1 npx vitest run scripts/metalRepeatProbe.test.js`
 *   isteğe bağlı: `VOTEX_METAL_REPEAT_LIMIT`, `VOTEX_METAL_REPEAT_WINDOWS`,
 *   `VOTEX_METAL_REPEAT_MODE` ("windows" eski ölçüm)
 * Çıktı: `reports/kayit-analizi/metal-tekrar-ziyaret.md` (varsayılan)
 *
 * KURAL DEĞİŞMEZ: bu dosya üretim hükmünü (`recordingVerdict`) sınamaz/değiştirmez;
 * yalnız \"metal tespitleri yeniden ölçülüyor mu\" sorusunu İKİ YÖNDEN sayar.
 */

import { describe, it, expect } from "vitest";
import {
  CELL_THRESHOLDS,
  cellStepOf,
  metalOnly,
  metalRepeatMarkdown,
  metalVisitStats,
  revisitMarkdown,
  revisitMetalStats,
  revisitPasses,
  revisitTotalsOf,
  totalsOf,
  trackCellsOf,
  visitCountsOf,
  windowMetalStats,
} from "./metalRepeatProbe.mjs";

const metal = (over = {}) => ({
  type: "metal",
  x: 0,
  z: 0,
  widthM: 1,
  lengthM: 1,
  tier: "confirmed",
  ...over,
});

describe("metalRepeatProbe — saf hesap", () => {
  it("hücre boyu çerçeve ortalaması / ızgara çözünürlüğü", () => {
    expect(cellStepOf({ widthM: 10, lengthM: 10 }, 10)).toBe(1);
    expect(cellStepOf({ widthM: 10, lengthM: 20 }, 10)).toBe(1.5);
    expect(cellStepOf({ widthM: 10, lengthM: 10 }, 0)).toBeNull();
    expect(cellStepOf(null, 10)).toBeNull();
  });

  it("yalnız metal tespitleri geçer", () => {
    const list = [metal(), { type: "void" }, null, { type: "METAL" }, { x: 1 }];
    expect(metalOnly(list)).toHaveLength(2);
  });

  it("AYNI pencere içi çift tekrar sayılmaz, pencereler arası sayılır", () => {
    const stats = windowMetalStats([
      [metal({ x: 0, z: 0 }), metal({ x: 0.2, z: 0 })],
      [metal({ x: 0.4, z: 0 })],
    ], { cellStepM: 1 });
    expect(stats.metalTotal).toBe(3);
    expect(stats.pairs).toBe(2); // yalnız 1↔2 penceresi (iki çift), aynı pencere 0
    expect(stats.pairsAt[0]).toBe(2);
    expect(stats.repeatedAt[0]).toBe(3);
  });

  it("uzak tespit kesit dışında kalır, yakın olan girer", () => {
    // 4 hücre: ≤5 kesitinin İÇİNDE kalır (kesitler üst sınır), 9 hücre hiçbirine girmez.
    const near = windowMetalStats([[metal({ x: 0, z: 0 })], [metal({ x: 4, z: 0 })]], { cellStepM: 1 });
    expect(near.pairsAt).toEqual([0, 0, 0, 1]);
    expect(near.repeatedAt).toEqual([0, 0, 0, 2]);
    expect(near.nearestMedianCells).toBe(4);
    const far = windowMetalStats([[metal({ x: 0, z: 0 })], [metal({ x: 9, z: 0 })]], { cellStepM: 1 });
    expect(far.pairs).toBe(1);
    expect(far.pairsAt).toEqual([0, 0, 0, 0]);
    expect(far.repeatedAt).toEqual([0, 0, 0, 0]);
  });

  it("metal olmayan tespitler sayıya girmez", () => {
    const stats = windowMetalStats([
      [{ type: "void", x: 0, z: 0 }],
      [{ type: "void", x: 0.1, z: 0 }],
    ], { cellStepM: 1 });
    expect(stats.metalTotal).toBe(0);
    expect(stats.pairs).toBe(0);
    expect(stats.windowsWithMetal).toBe(0);
  });

  it("şans tabanı: tespit sayısı korunur, aynı tohum aynı sonucu verir", () => {
    const windows = [
      [metal({ x: 0, z: 0 }), metal({ x: 8, z: 0 })],
      [metal({ x: 0.3, z: 0 }), metal({ x: 8.3, z: 0 })],
    ];
    const a = windowMetalStats(windows, { cellStepM: 1, seed: 7 });
    const b = windowMetalStats(windows, { cellStepM: 1, seed: 7 });
    expect(a.control).toEqual(b.control);
    expect(a.control.repeatedAt).toHaveLength(CELL_THRESHOLDS.length);
    expect(a.control.pairs).toBe(a.pairs);
    expect(a.repeatedAt[0]).toBe(4);
  });

  it("toplamlar kayıt satırlarını toplar, kesitler sabit", () => {
    const rows = [
      { name: "a", stats: windowMetalStats([[metal()], [metal({ x: 0.5 })], [metal({ x: 9 })]], { cellStepM: 1 }) },
      { name: "b", stats: windowMetalStats([[metal()], []], { cellStepM: 1 }) },
    ];
    const totals = totalsOf(rows);
    expect(totals.recordings).toBe(2);
    expect(totals.metalTotal).toBe(4);
    expect(totals.pairsAt).toHaveLength(CELL_THRESHOLDS.length);
    expect(totals.recordingsWithRepeat[0]).toBe(1);
  });

  it("rapor kesit tablosunu ve sınır cümlesini yazar", () => {
    const rows = [{ name: "x", stats: windowMetalStats([[metal()], [metal({ x: 0.5 })]], { cellStepM: 1 }) }];
    const md = metalRepeatMarkdown(rows, totalsOf(rows));
    expect(md).toContain("| ≤ 1 hücre |");
    expect(md).toContain("ÜRETİM KURALI DEĞİŞMEDİ");
    expect(md).toContain("| x | 2 |");
  });
});

/** Test hücresi: hücre aralığı 3 birim → yarıçap (2) yalnız AYNI hücreyi eşler. */
const cellsOf = (keys) => keys.map((cell) => {
  const parts = String(cell).split(":").map(Number);
  const i = parts[0];
  const j = Number.isFinite(parts[1]) ? parts[1] : 0;
  return { cell: String(cell), i, j, x: i * 3, y: j * 3 };
});

describe("metalRepeatProbe — ileri yön (iz aynı noktaya döndü)", () => {
  it("iz noktaları analiz ızgarasıyla aynı hücreye düşer", () => {
    const frame = { widthM: 10, lengthM: 10 };
    const cells = trackCellsOf([{ x: 0.5, y: 0.5 }, { x: 9.9, y: 9.9 }, { x: 5, y: 5 }], { frame, gridRes: 10 });
    expect(cells.map((c) => c.cell)).toEqual(["0:0", "9:9", "5:5"]);
    expect(trackCellsOf([{ x: 1, y: 1 }], { frame: null, gridRes: 10 })).toEqual([]);
  });

  it("dönüş geçişi kapatır, yeni geçiş aynı hücrede açılır", () => {
    const { passes, revisits } = revisitPasses(cellsOf([0, 1, 2, 3, 4, 5, 6, 2, 7, 8]), { minSteps: 6 });
    expect(revisits).toHaveLength(1);
    expect(revisits[0].cell).toBe("2");
    expect(revisits[0].pass).toBe(0);
    expect(passes[0]).toEqual({ start: 0, end: 7 });
    expect(passes[1].start).toBe(7);
  });

  it("yarıçap: bir hücre yakınına dönüş de ziyaret sayılır", () => {
    const { revisits } = revisitPasses(cellsOf([0, 1, 2, 3, 4, 5, 6, 2]), { minSteps: 6, radiusM: 2 });
    expect(revisits).toHaveLength(1);
    expect(revisits[0].firstAt).toBe(2);
    expect(revisitPasses(cellsOf([0, 1, 2, 3, 4, 5, 6, 2]), { minSteps: 6 }).revisits).toHaveLength(1);
    expect(revisitPasses(cellsOf([0, 1, 2, 3, 4, 5, 6, 9]), { minSteps: 6, radiusM: 2 }).revisits).toHaveLength(0);
  });

  it("kısa geçişte dönüş sayılmaz (en kısa geçiş şartı)", () => {
    const { passes, revisits } = revisitPasses(cellsOf([0, 1, 0, 1]), { minSteps: 6 });
    expect(revisits).toHaveLength(0);
    expect(passes).toHaveLength(1);
  });

  it("dönüş noktasında metal varsa tekrar sayılır, uzaktaysa sayılmaz", () => {
    const revisits = [{ pass: 0, cell: "0:0", x: 0, y: 0, at: 7, firstAt: 0 }];
    const frame = { widthM: 10, lengthM: 10 };
    const near = revisitMetalStats([metal({ x: 0.4, z: 0 })], revisits, { cellStepM: 1, frame });
    expect(near.repeatAt[0]).toBe(1);
    expect(near.controlRepeatAt).toHaveLength(CELL_THRESHOLDS.length);
    const far = revisitMetalStats([metal({ x: 9, z: 9 })], revisits, { cellStepM: 1, frame });
    expect(far.repeatAt).toEqual([0, 0, 0, 0]);
    expect(revisitMetalStats([], revisits, { cellStepM: 1, frame }).revisits).toBe(1);
  });
});

describe("metalRepeatProbe — ters yön (metal hücresi kaç kez ziyaret edildi)", () => {
  it("ardışık aynı hücre tek ziyaret, ayrı dönüşler ayrı ziyaret", () => {
    const counts = visitCountsOf(cellsOf([0, 0, 1, 1, 0, 2, 0]));
    expect(counts.get("0")).toBe(3);
    expect(counts.get("1")).toBe(1);
    expect(counts.get("2")).toBe(1);
    expect(visitCountsOf([]).size).toBe(0);
  });

  it("metal hücrelerinin ziyaret sayıları okunur", () => {
    // İz: 3 kez \"0:0\", 1 kez \"4:0\" — metal 0:0'da (3 ziyaret), 4:0'da (1 ziyaret).
    const frame = { widthM: 10, lengthM: 10 };
    const cells = trackCellsOf([
      { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 4.5, y: 0.5 },
      { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 },
    ], { frame, gridRes: 10 });
    const stats = metalVisitStats([metal({ x: 0.5, z: 0.5 }), metal({ x: 4.5, z: 0.5 })], cells, {
      frame, gridRes: 10, draws: 20,
    });
    expect(stats.metals).toBe(2);
    expect(stats.visitOne).toBe(1); // 4:0
    expect(stats.visitTwo).toBe(1); // 0:0 — iki ayrı ziyaret
    expect(stats.visitThree).toBe(0); // hiçbiri 3 ziyaret değil
    expect(stats.visitMean).toBe(1.5); // (2 + 1) / 2
    expect(stats.allVisitMean).toBe(1.5);
  });

  it("şans tabanı aynı sayıda çekiliş yapar ve deterministiktir", () => {
    const frame = { widthM: 10, lengthM: 10 };
    const cells = trackCellsOf([
      { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 }, { x: 2.5, y: 0.5 }, { x: 3.5, y: 0.5 },
      { x: 4.5, y: 0.5 }, { x: 5.5, y: 0.5 }, { x: 6.5, y: 0.5 }, { x: 7.5, y: 0.5 },
    ], { frame, gridRes: 10 });
    const metals = [metal({ x: 0.5, z: 0.5 }), metal({ x: 1.5, z: 0.5 })];
    const a = metalVisitStats(metals, cells, { frame, gridRes: 10, draws: 30, seed: 9 });
    const b = metalVisitStats(metals, cells, { frame, gridRes: 10, draws: 30, seed: 9 });
    expect(a.baselineMean).toBe(b.baselineMean);
    expect(a.baselineTwo).toBe(b.baselineTwo);
    expect(a.baselineMean).toBeGreaterThanOrEqual(0);
    expect(metalVisitStats(metals, cells, { frame, gridRes: 10, control: false }).baselineMean).toBeNull();
    // Metal izde yoksa ziyaretli hücre yoktur: oran uydurulmaz.
    const none = metalVisitStats([metal({ x: 9.5, z: 9.5 })], cells, { frame, gridRes: 10, draws: 5 });
    expect(none.visitMean).toBeNull();
    expect(none.visitOne + none.visitTwo + none.visitThree).toBe(0);
  });
});

describe("metalRepeatProbe — toplamlar ve rapor (iki yön)", () => {
  const frame = { widthM: 10, lengthM: 10 };
  const row = (name) => {
    const cells = trackCellsOf([
      { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 3.5, y: 0.5 }, { x: 0.5, y: 0.5 },
    ], { frame, gridRes: 10 });
    const revisits = [{ pass: 0, cell: "0:0", x: 0, y: 0, at: 2, firstAt: 0 }];
    return {
      name,
      stats: {
        passes: 3,
        forward: revisitMetalStats([metal({ x: 0.5, z: 0.5 })], revisits, { cellStepM: 1, frame }),
        visits: metalVisitStats([metal({ x: 0.5, z: 0.5 })], cells, { frame, gridRes: 10, draws: 10 }),
      },
    };
  };

  it("iki yönün toplamları ayrı ayrı toplanır", () => {
    const rows = [row("a"), row("b")];
    const totals = revisitTotalsOf(rows);
    expect(totals.recordings).toBe(2);
    expect(totals.passes).toBe(6);
    expect(totals.revisits).toBe(2);
    expect(totals.repeatAt[0]).toBe(2);
    expect(totals.visitTwo).toBe(2);
    expect(totals.visitMean).toBe(2);
    expect(totals.baselineTwo).toBeGreaterThanOrEqual(0);
  });

  it("rapor iki yönü de yazar, üretim kuralına dokunmaz", () => {
    const rows = [row("x")];
    const md = revisitMarkdown(rows, revisitTotalsOf(rows));
    expect(md).toContain("İleri yön");
    expect(md).toContain("Ters yön");
    expect(md).toContain("| x | 3 | 1 |");
    expect(md).toContain("ÜRETİM KURALI DEĞİŞMEDİ");
  });
});

const AUDIT = process.env.VOTEX_METAL_REPEAT_AUDIT === "1";

describe.skipIf(!AUDIT)("metalRepeatProbe — gerçek arşiv (opt-in)", () => {
  it("kayıtları koşar, raporu yazar ve sayıları basar", async () => {
    const { runMetalRepeatProbe } = await import("./metalRepeatProbe.mjs");
    const limit = Math.max(1, Number(process.env.VOTEX_METAL_REPEAT_LIMIT) || 40);
    const windows = Math.max(2, Number(process.env.VOTEX_METAL_REPEAT_WINDOWS) || 8);
    const overlap = Number.isFinite(Number(process.env.VOTEX_METAL_REPEAT_OVERLAP))
      ? Math.max(0, Math.min(0.9, Number(process.env.VOTEX_METAL_REPEAT_OVERLAP)))
      : 0;
    const reportPath = process.env.VOTEX_METAL_REPEAT_REPORT
      ? String(process.env.VOTEX_METAL_REPEAT_REPORT)
      : undefined;
    const mode = process.env.VOTEX_METAL_REPEAT_MODE === "windows" ? "windows" : "revisits";
    const out = await runMetalRepeatProbe({ limit, windows, overlap, mode, ...(reportPath ? { reportPath } : {}) });
    expect(out.ok, out.reason).toBe(true);
    const t = out.totals;
    if (mode === "revisits") {
      console.log(
        `[metal-tekrar] mod ziyaret · kayıt ${t.recordings} · geçiş ${t.passes}`
        + ` · dönüş ${t.revisits} · metal ${t.metalTotal}`
        + ` · dönüşte metal ${t.repeatAt.join("/")} · şans ${t.controlRepeatAt.join("/")}`
        + ` · ziyaret edilen hücre ${t.visitedCells}`
        + ` · metal hücresi 1/≥2/≥3 ziyaret ${t.visitOne}/${t.visitTwo}/${t.visitThree}`
        + ` · ortalama ziyaret ${t.visitMean ?? "—"} · şans ${t.baselineMean ?? "—"}`
        + ` · şans ≥2 ${t.baselineTwo ?? "—"}`
        + ` · iz yok ${out.skippedTrack} · analiz yok ${out.skipped}`,
      );
      for (const row of out.rows) {
        const { passes, forward, visits } = row.stats;
        if (forward.revisits === 0 && visits.visitOne + visits.visitTwo + visits.visitThree === 0) continue;
        console.log(
          `[metal-tekrar] ${row.name} · geçiş ${passes} · dönüş ${forward.revisits}`
          + ` · metal ${forward.metalTotal} · dönüşte metal ${forward.repeatAt.join("/")}`
          + ` · ziyaret 1/≥2/≥3 ${visits.visitOne}/${visits.visitTwo}/${visits.visitThree}`
          + ` · ortalama ${visits.visitMean ?? "—"}`,
        );
      }
    } else {
      console.log(`[metal-tekrar] örtüşme ${overlap}`);
      console.log(
        `[metal-tekrar] kayıt ${t.recordings} · pencere ${t.windows} · metal ${t.metalTotal}`
        + ` · metal pencere ${t.windowsWithMetal} · çift ${t.pairs}`
        + ` · kesit ${CELL_THRESHOLDS.join("/")} çift ${t.pairsAt.join("/")}`
        + ` · tekrar ${t.repeatedAt.join("/")} · kayıt ${t.recordingsWithRepeat.join("/")}`
        + ` · atlanan ${out.skipped}`,
      );
    }
    expect(t.recordings).toBeGreaterThan(0);
  }, 600_000);
});
