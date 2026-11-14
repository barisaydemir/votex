import { describe, expect, it } from "vitest";

import {
  PROBE_FOV_DEG,
  REPORT_PATH,
  buildReport,
  projectShare,
  runRadarFocusProbe,
  shareSummary,
} from "./radarFocusProbe.mjs";

const OPT_IN = process.env.VOTEX_RADAR_FOCUS_AUDIT === "1";

const ok = (over = {}) => ({
  name: "a.bin",
  ok: true,
  detections: 4,
  target: "metal",
  targetRadiusM: 0.6,
  diskRadiusM: 3.15,
  before: { vertical: 0.02, horizontal: 0.03 },
  after: { vertical: 0.12, horizontal: 0.14 },
  beforeDistanceM: 18.4,
  afterDistanceM: 9.6,
  applied: true,
  ...over,
});

describe("radar odak sondası — sözleşme", () => {
  it("özet medyanı ölçülen satırlardan alır; ölçülemeyen satır sayılmaz", () => {
    const summary = shareSummary([
      ok({ before: { vertical: 0.02 }, after: { vertical: 0.10 } }),
      ok({ before: { vertical: 0.04 }, after: { vertical: 0.14 } }),
      { name: "b.bin", ok: false, reason: "hedef yok" },
    ]);
    expect(summary.count).toBe(2);
    expect(summary.before).toBeCloseTo(0.03, 6);
    expect(summary.after).toBeCloseTo(0.12, 6);
    expect(summary.ratio).toBeCloseTo(4, 1);
  });

  it("hiç ölçüm yoksa özet ve rapor \"ölçülemedi\" der (uydurma sayı yok)", () => {
    expect(shareSummary([])).toEqual({ count: 0, before: null, after: null, ratio: null });
    const text = buildReport({ rows: [] });
    expect(text).toContain("ölçülemedi");
    expect(text).not.toContain("medyan pay");
    const miss = buildReport({ rows: [{ name: "x.bin", ok: false, reason: "hedef yok" }] });
    expect(miss).toContain("hedef yok");
    expect(miss).not.toContain("0.0 %");
  });

  it("rapor satırları ölçülen payı ve mesafeyi yazar", () => {
    const text = buildReport({ rows: [ok()] });
    expect(text).toContain("| a.bin | 4 | metal");
    expect(text).toContain("2.0 %");
    expect(text).toContain("12.0 %");
    expect(text).toContain("9.60 m");
    // Pay artmadıysa hüküm de artmadı der.
    const flat = buildReport({ rows: [ok({ after: { vertical: 0.01 } })] });
    expect(flat).toContain("ARTIRMADI");
    // Uzaklaştıran kilit ATLANIR ve satır bunu yazar (sessiz atlama yok).
    const skipped = buildReport({ rows: [ok({ applied: false, after: { vertical: 0.02 } })] });
    expect(skipped).toContain("atlandı");
  });

  it("kamera yoksa/boşsa izdüşüm payı null (0 yazılmaz)", () => {
    expect(projectShare([], null)).toEqual({ vertical: null, horizontal: null, corners: 0 });
    expect(projectShare(null, { updateMatrixWorld() {}, updateProjectionMatrix() {} }).vertical).toBeNull();
  });

  it("dikey görüş açısı kadraj kuralının varsayılanını okur", () => {
    expect(PROBE_FOV_DEG).toBeGreaterThan(0);
    expect(PROBE_FOV_DEG).toBeLessThan(180);
  });
});

(OPT_IN ? describe : describe.skip)("radar odak sondası — opt-in koşum", () => {
  it("gerçek kayıtlarla raporu yazar (reports/canli-sinyal/radar-odak.md)", () => {
    const out = runRadarFocusProbe({ limit: Number(process.env.VOTEX_RADAR_FOCUS_LIMIT) || 3 });
    expect(out.reportPath).toBe(REPORT_PATH);
    // Kayıt varsa her satır ya ölçüldü ya SEBEBİYLE ölçülemedi — sessiz satır yok.
    for (const row of out.rows) {
      if (row.ok === true) {
        expect(Number.isFinite(row.before.vertical)).toBe(true);
        expect(Number.isFinite(row.after.vertical)).toBe(true);
      } else {
        expect(typeof row.reason).toBe("string");
      }
    }
  }, 240_000);
});
