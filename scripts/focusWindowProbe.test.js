/**
 * focusWindowProbe.test.js — P2 kabul ölçümü (odak penceresi ↔ karıştırılmış kontrol).
 *
 * Sözleşme testleri deterministiktir; gerçek kayıt koşumu opt-in'dir:
 *   VOTEX_FOCUS_AUDIT=1 npx vitest run scripts/focusWindowProbe.test.js
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  FOCUS_CANDIDATES,
  FOCUS_SENSITIVITY,
  MARGIN_CANDIDATES,
  MIN_CELL_CANDIDATES,
  PRODUCTION_FOCUS,
  focusSummary,
  runFocusProbe,
  runFocusSweep,
  sweepSummary,
  sweepVerdict,
} from "./focusWindowProbe.mjs";

const RUN = process.env.VOTEX_FOCUS_AUDIT === "1";
const SWEEP = process.env.VOTEX_FOCUS_SWEEP === "1";

describe("odak sondası — sözleşme", () => {
  it("hassasiyet üretim varsayılanıdır", () => {
    expect(FOCUS_SENSITIVITY).toBe(50);
  });

  it("havuz: kontrolü yenen koşum sayısı ve pay", () => {
    const summary = focusSummary([
      { focusDetections: 3, controlDetections: 1, beatsControl: true },
      { focusDetections: 0, controlDetections: 2, beatsControl: false },
      { focusDetections: 1, controlDetections: 1, beatsControl: false },
      { error: "hücre yok" },
    ]);
    expect(summary).toMatchObject({
      measured: 3,
      beats: 1,
      ties: 1,
      focusDetections: 4,
      controlDetections: 4,
    });
    expect(summary.share).toBeCloseTo(1 / 3, 3);
  });

  it("ölçüm yoksa pay null (sıfır uydurulmaz)", () => {
    expect(focusSummary([{ error: "kayıt yok" }])).toMatchObject({ measured: 0, share: null });
  });
});

describe("süpürme — sözleşme", () => {
  it("aday listesi tek kaynaktan ve üretim ayarını içerir", () => {
    expect(FOCUS_CANDIDATES).toHaveLength(MARGIN_CANDIDATES.length * MIN_CELL_CANDIDATES.length);
    const ids = new Set(FOCUS_CANDIDATES.map((c) => `${c.marginCells}/${c.minCells}`));
    expect(ids.size).toBe(FOCUS_CANDIDATES.length);
    expect(ids.has(`${PRODUCTION_FOCUS.marginCells}/${PRODUCTION_FOCUS.minCells}`)).toBe(true);
  });

  it("aday havuzu yalnız kendi satırlarını sayar", () => {
    const records = [
      { rows: [{ marginCells: 2, minCells: 3, focusDetections: 2, controlDetections: 1, beatsControl: true, focusCells: 10 }] },
      { rows: [{ marginCells: 2, minCells: 3, focusDetections: 1, controlDetections: 1, beatsControl: false, focusCells: 8 }] },
      { rows: [{ marginCells: 4, minCells: 5, focusDetections: 0, controlDetections: 3, beatsControl: false, focusCells: 30 }] },
      { rows: [{ marginCells: 2, minCells: 3, error: "pencerede hücre yok" }] },
    ];
    const rows = sweepSummary(records, [{ marginCells: 2, minCells: 3 }, { marginCells: 4, minCells: 5 }]);
    expect(rows[0]).toMatchObject({ measured: 2, beats: 1, ties: 1, medianFocusCells: 9 });
    expect(rows[0].share).toBeCloseTo(0.5, 3);
    expect(rows[1]).toMatchObject({ measured: 1, beats: 0 });
  });

  it("kazanç yoksa üretim ayarı korunur, kazanç varsa aday yazar", () => {
    const keep = sweepVerdict(sweepSummary([
      { rows: [{ marginCells: 2, minCells: 3, focusDetections: 1, controlDetections: 1, beatsControl: false, focusCells: 9 }] },
      { rows: [{ marginCells: 4, minCells: 3, focusDetections: 1, controlDetections: 1, beatsControl: false, focusCells: 20 }] },
    ]));
    expect(keep).toMatchObject({ keep: true, winner: null });
    expect(keep.text).toContain("korundu");

    // Kazanç ancak BENZER pencere boyunda ve komşularda tekrarlarsa geçerlidir.
    const rows = [
      { rows: [{ marginCells: 2, minCells: 3, focusDetections: 0, controlDetections: 1, beatsControl: false, focusCells: 40 }] },
      { rows: [{ marginCells: 3, minCells: 3, focusDetections: 2, controlDetections: 0, beatsControl: true, focusCells: 44 }] },
      { rows: [{ marginCells: 3, minCells: 3, focusDetections: 2, controlDetections: 1, beatsControl: true, focusCells: 46 }] },
      { rows: [{ marginCells: 4, minCells: 3, focusDetections: 2, controlDetections: 1, beatsControl: true, focusCells: 45 }] },
      { rows: [{ marginCells: 3, minCells: 5, focusDetections: 2, controlDetections: 1, beatsControl: true, focusCells: 48 }] },
    ];
    const gain = sweepVerdict(sweepSummary(rows));
    expect(gain.keep).toBe(false);
    expect(gain.winner).toMatchObject({ marginCells: 3, minCells: 3 });
    expect(gain.sizeRatio).toBeLessThan(2);
  });

  it("pencere büyüyerek gelen kazanç \"odak\" sayılmaz", () => {
    // Üretim 40 hücre, aday 150 hücre — 3,75× büyük pencere bağlamdır.
    const decision = sweepVerdict(sweepSummary([
      { rows: [{ marginCells: 2, minCells: 3, focusDetections: 0, controlDetections: 1, beatsControl: false, focusCells: 40 }] },
      { rows: [{ marginCells: 6, minCells: 7, focusDetections: 3, controlDetections: 1, beatsControl: true, focusCells: 150 }] },
      { rows: [{ marginCells: 4, minCells: 7, focusDetections: 1, controlDetections: 1, beatsControl: false, focusCells: 120 }] },
      { rows: [{ marginCells: 6, minCells: 5, focusDetections: 1, controlDetections: 1, beatsControl: false, focusCells: 130 }] },
    ]));
    expect(decision.keep).toBe(true);
    expect(decision.reasons.join(" ")).toContain("bağlam");
    expect(decision.text).toContain("korundu");
  });

  it("komşularda tekrarlamayan sıçrama kazanç değildir", () => {
    const decision = sweepVerdict(sweepSummary([
      { rows: [{ marginCells: 2, minCells: 3, focusDetections: 0, controlDetections: 1, beatsControl: false, focusCells: 40 }] },
      { rows: [{ marginCells: 3, minCells: 3, focusDetections: 3, controlDetections: 0, beatsControl: true, focusCells: 42 }] },
      { rows: [{ marginCells: 4, minCells: 3, focusDetections: 0, controlDetections: 1, beatsControl: false, focusCells: 44 }] },
      { rows: [{ marginCells: 3, minCells: 5, focusDetections: 0, controlDetections: 1, beatsControl: false, focusCells: 46 }] },
    ]));
    expect(decision.keep).toBe(true);
    expect(decision.reasons.join(" ")).toContain("komşu");
  });

  it("hiç ölçüm yoksa hüküm kurmaz", () => {
    const decision = sweepVerdict(sweepSummary([{ rows: [{ marginCells: 2, minCells: 3, error: "yok" }] }]));
    expect(decision.keep).toBe(true);
    expect(decision.text).toContain("ölçülemedi");
  });
});

describe.skipIf(!RUN)("P2 — gerçek kayıt koşumu", () => {
  it("pencereyi üretim zincirinden kurar ve raporu yazar", () => {
    const result = runFocusProbe({
      limit: Number(process.env.VOTEX_FOCUS_LIMIT || 6),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(typeof result.verdict).toBe("string");
  }, 240_000);
});

describe.skipIf(!SWEEP)("P2 — pay/asgari süpürmesi (gerçek kayıtlar)", () => {
  it("tüm adayları koşar ve süpürme raporunu yazar", () => {
    const result = runFocusSweep({
      limit: Number(process.env.VOTEX_FOCUS_LIMIT || 6),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.rows).toHaveLength(FOCUS_CANDIDATES.length);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(typeof result.decision.text).toBe("string");
  }, 300_000);
});
