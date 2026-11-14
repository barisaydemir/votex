/**
 * scanPassSignalProbe.test.js — P0 dönüş imzası ölçümü.
 *
 * Sözleşme testleri deterministiktir (dosya okumaz); gerçek kayıt koşumu
 * opt-in'dir:
 *
 *   VOTEX_SCAN_PASS_AUDIT=1 npx vitest run scripts/scanPassSignalProbe.test.js
 *   (isteğe bağlı: VOTEX_SCAN_PASS_LIMIT=6 · VOTEX_RECORD_DIR=<klasör>)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular; karar
 * `reports/tarama/p0-donus-olcumu.md` okunarak verilir.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  BOUNDARY_TOL_SHARE,
  SIGNALS,
  angleDiffDeg,
  boundaryMatch,
  gravityAngles,
  magDipBoundaries,
  median,
  runScanPassProbe,
  SIGNAL_LABELS,
  smoothAngles,
  smoothSeries,
  stabilityFor,
  stepGapBoundaries,
  tiltJumpBoundaries,
} from "./scanPassSignalProbe.mjs";

const RUN = process.env.VOTEX_SCAN_PASS_AUDIT === "1";

/** Düz |B| atağına iki çukur (dönüş adayı) serpiştirir. */
function dipSeries({ length = 200, dips = [60, 140] } = {}) {
  return Array.from({ length }, (_, index) => (
    dips.some((at) => Math.abs(index - at) <= 3) ? 10 : 100
  ));
}

/** Düz yerçekimi çifti; verilen satırlarda 180° dönüş. */
function turnAngles({ length = 200, turns = [70, 150] } = {}) {
  return Array.from({ length }, (_, index) => (
    turns.filter((at) => at <= index).length % 2 ? 180 : 0
  ));
}

describe("sinyal sözlüğü", () => {
  it("üç aday sinyal, ikinci liste yok", () => {
    expect(SIGNALS).toEqual(["stepGap", "magDip", "tiltJump"]);
    expect(Object.keys(SIGNAL_LABELS).sort()).toEqual([...SIGNALS].sort());
  });

  it("eşleşme toleransı SATIR oranıdır (saniye değil)", () => {
    expect(BOUNDARY_TOL_SHARE).toBeGreaterThan(0);
    expect(BOUNDARY_TOL_SHARE).toBeLessThan(0.5);
  });
});

describe("yardımcılar", () => {
  it("medyan boş seride null döner (sıfır uydurulmaz)", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("yumuşatma okunamayan satırı null bırakır", () => {
    const out = smoothSeries([10, null, 20], 3);
    expect(out[1]).toBe(15);
    expect(smoothSeries([null, null], 3)).toEqual([null, null]);
  });

  it("açı farkı sarma duyarlı", () => {
    expect(angleDiffDeg(350, 10)).toBe(20);
    expect(angleDiffDeg(10, 350)).toBe(20);
    expect(angleDiffDeg(180, 0)).toBe(180);
  });

  it("açı yumuşatma 0/360 sınırında bozulmaz", () => {
    const [value] = smoothAngles([350, 10, 0], 3);
    expect(Math.min(Math.abs(value - 0), Math.abs(value - 360))).toBeLessThan(12);
  });
});

describe("sayaç boşluğu sinyali", () => {
  it("artış 1 değilse sınır yazar; komşu sapmalar tek dönüş", () => {
    const steps = Array.from({ length: 40 }, (_, index) => index + 1);
    steps[20] = steps[19] + 5; // atlama
    steps[21] = steps[20] + 0; // bekleme
    const result = stepGapBoundaries(steps);
    expect(result.available).toBe(true);
    expect(result.boundaries).toEqual([20]);
  });

  it("sayaç yoksa ÖLÇÜLEMEDİ der (uydurma sayaç yok)", () => {
    const result = stepGapBoundaries([]);
    expect(result.available).toBe(false);
    expect(result.reason).toContain("sayaç");
  });
});

describe("|B| çukuru sinyali", () => {
  it("medyanın altına inen çukur run'ının en derin satırı sınır olur", () => {
    const result = magDipBoundaries(dipSeries());
    expect(result.available).toBe(true);
    expect(result.boundaries).toHaveLength(2);
    expect(result.boundaries[0]).toBeGreaterThanOrEqual(57);
    expect(result.boundaries[0]).toBeLessThanOrEqual(63);
  });

  it("kısa seride karar vermez", () => {
    expect(magDipBoundaries([1, 2, 3]).available).toBe(false);
    expect(magDipBoundaries([]).reason).toContain("|B|");
  });
});

describe("eğim sıçraması sinyali", () => {
  it("180° dönüşleri sınır olarak bulur", () => {
    const angles = gravityAngles(
      turnAngles().map((deg) => Math.cos((deg * Math.PI) / 180)),
      turnAngles().map((deg) => Math.sin((deg * Math.PI) / 180)),
    );
    const result = tiltJumpBoundaries(angles);
    expect(result.available).toBe(true);
    expect(result.boundaries.length).toBeGreaterThanOrEqual(2);
  });

  it("sabit açıda sınır üretmez", () => {
    const result = tiltJumpBoundaries(Array.from({ length: 100 }, () => 90));
    expect(result.available).toBe(true);
    expect(result.boundaries).toEqual([]);
  });

  it("yerçekimi çifti yoksa ölçülemedi", () => {
    expect(tiltJumpBoundaries([]).available).toBe(false);
    expect(gravityAngles([], [])).toEqual([]);
  });
});

describe("eşleşme ve kararlılık", () => {
  it("tolerans içindeki sınırlar eşleşir, dışındakiler eşleşmez", () => {
    const match = boundaryMatch([10, 50, 90], [12, 51, 130], 3);
    expect(match.matched).toBe(2);
    expect(match.shareA).toBeCloseTo(2 / 3, 5);
    expect(match.shareB).toBeCloseTo(2 / 3, 5);
  });

  it("boş listede pay null (sıfır uydurulmaz)", () => {
    const match = boundaryMatch([], [10], 3);
    expect(match.matched).toBe(0);
    expect(match.shareA).toBeNull();
  });

  it("kararlılık ilk %80 dilimini tam seriyle karşılaştırır", () => {
    // Dilim dışındaki (190) çukur yalnız tam seride görünür: kararlılık onu saymaz.
    const series = dipSeries({ length: 200, dips: [60, 190] });
    const result = stabilityFor((s) => magDipBoundaries(s), series, 4);
    expect(result.measured).toBe(true);
    expect(result.cut).toBe(160);
    expect(result.earlyCount).toBe(1);
    expect(result.inSliceCount).toBe(1);
    expect(result.matched).toBe(1);
  });
});

describe.skipIf(!RUN)("P0 — gerçek kayıt koşumu", () => {
  it("kayıtları üç sinyalle ölçer ve raporu yazar", () => {
    const result = runScanPassProbe({
      limit: Number(process.env.VOTEX_SCAN_PASS_LIMIT || 6),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(typeof result.verdict).toBe("string");
    // Ölçüm üç sinyali de denedi (en az bir kayıtta satır okunduysa).
    if (result.measured > 0) {
      expect(result.summary.map((row) => row.id)).toEqual([...SIGNALS]);
    }
  }, 240_000);
});
