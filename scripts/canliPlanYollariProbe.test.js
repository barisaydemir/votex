/**
 * canliPlanYollariProbe.test.js — iki plan yolu ölçümünün sözleşmesi.
 *
 * Sözleşme testleri deterministiktir (dosya okumaz). Gerçek kayıt koşumu opt-in:
 *
 *   VOTEX_PLAN_PATHS_AUDIT=1 npx vitest run scripts/canliPlanYollariProbe.test.js
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  REPORT_JSON,
  REPORT_MD,
  planSummary,
  runProbe,
  writePlanPathsReport,
} from "./canliPlanYollariProbe.mjs";

const RUN = process.env.VOTEX_PLAN_PATHS_AUDIT === "1";

describe("plan özeti", () => {
  it("plan yoksa ölçü uydurmaz", () => {
    expect(planSummary(null)).toMatchObject({ ok: false, widthM: null, corners: 0, text: "plan yok" });
  });

  it("kapalı halkanın ölçüsünü ve köşe sayısını taşır", () => {
    const summary = planSummary({
      ok: true,
      closed: true,
      widthM: 5,
      lengthM: 18,
      corners: [{ x: 1, y: 1 }, { x: 2, y: 2 }],
      loop: [{ x: 1.234, y: 2.345 }],
      walls: { horizontal: 2, vertical: 2 },
      segments: [{ lengthM: 5 }, { lengthM: 18 }],
      guides: [],
      text: "",
    });
    expect(summary.closed).toBe(true);
    expect(summary.widthM).toBe(5);
    expect(summary.corners).toBe(2);
    expect(summary.loop[0]).toEqual({ x: 1.23, y: 2.35 });
  });
});

describe("rapor yazımı", () => {
  it("iki yolu aynı tabloda yazar, sayıları ölçümden alır", () => {
    const measured = {
      file: "ornek.bin",
      bytes: 10,
      roles: 12,
      rolesSource: "kayıt künyesi",
      unit: "m",
      rows: 10,
      columns: 12,
      positionPoints: 0,
      radarPoints: 38,
      appSource: "iz ızgarası (radarPoints)",
      positionNote: "konum yok",
      radarNote: "iz ızgarası",
      stepPoints: 900,
      position: {
        frame: { widthM: 20, lengthM: 10 },
        gridRes: 40,
        cells: 38,
        detections: 2,
        bodies: 0,
        assembly: "",
        plan: { ok: true, text: "1,5 × 0,8 m", widthM: 1.5, lengthM: 0.8 },
      },
      stepgrid: {
        frame: { widthM: 30, lengthM: 30 },
        gridRes: 30,
        cells: 900,
        detections: 6,
        bodies: 0,
        assembly: "montaj: 1 koridor",
        plan: { ok: true, text: "5,0 × 18,0 m", widthM: 5, lengthM: 18 },
      },
    };
    const dir = fs.mkdtempSync("votex-plan-");
    const out = writePlanPathsReport(measured, {
      mdPath: `${dir}/plan.md`,
      jsonPath: `${dir}/plan.json`,
    });
    const md = fs.readFileSync(out.mdPath, "utf8");
    expect(md).toContain("1,5 × 0,8 m");
    expect(md).toContain("5,0 × 18,0 m");
    expect(md).toContain("38 iz noktası");
    // JSON rapor motorunun gövdesidir: ölçüm sayıları bölümlerde durur.
    const json = JSON.parse(fs.readFileSync(out.jsonPath, "utf8"));
    expect(JSON.stringify(json.sections)).toContain("900");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe.runIf(RUN)("gerçek kayıt koşumu", () => {
  it("iki yolu ölçer ve raporu yazar", () => {
    const measured = runProbe();
    expect(measured.position.plan).toBeTruthy();
    expect(measured.stepgrid.plan).toBeTruthy();
    expect(fs.existsSync(REPORT_MD)).toBe(true);
    expect(fs.existsSync(REPORT_JSON)).toBe(true);
  });
});
