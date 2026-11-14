/**
 * poseAxisProbe.test.js — poz ↔ tespit ekseni ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_POSE_AXIS_AUDIT=1 npx vitest run scripts/poseAxisProbe.test.js
 *   (VOTEX_RECORD_DIR=… · VOTEX_CHURN_LIMIT=6)
 *
 * Test HÜKÜM VERMEZ: yardımcıların sözleşmesini ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  POSE_AXIS_REPORT_PATH,
  headingMotionGap,
  insideBounds,
  median,
  poseAxisMarkdown,
  runPoseAxisProbe,
  summarisePoseAxis,
  wrapDeg,
} from "./poseAxisProbe.mjs";

const RUN = process.env.VOTEX_POSE_AXIS_AUDIT === "1";

describe("yardımcılar", () => {
  it("açı −180..180 aralığına iner", () => {
    expect(wrapDeg(190)).toBe(-170);
    expect(wrapDeg(-190)).toBe(170);
    expect(wrapDeg(360)).toBe(0);
    expect(wrapDeg(null)).toBeNull();
  });

  it("sınır kontrolü pay ile genişler", () => {
    const bounds = { xMin: 0, xMax: 10, yMin: 0, yMax: 5 };
    expect(insideBounds({ x: 5, y: 2 }, bounds)).toBe(true);
    expect(insideBounds({ x: 10.4, y: 2 }, bounds)).toBe(false);
    expect(insideBounds({ x: 10.4, y: 2 }, bounds, 0.5)).toBe(true);
    expect(insideBounds({ x: null, y: 2 }, bounds)).toBe(false);
  });

  it("medyan çift/tek ve boş listeyi ayırır (null → 0 tuzağı yok)", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([null, null])).toBeNull();
    expect(median([])).toBeNull();
  });

  it("baş ile yürüyüş farkı: düz +x yürüyüş, baş 0° → fark 0", () => {
    const points = [
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 },
    ];
    const gap = headingMotionGap(points, 0);
    expect(gap.pairs).toBe(3);
    expect(gap.medianAbsDeg).toBe(0);
  });

  it("baş 90° dönükse aynı yürüyüş −90° fark verir", () => {
    const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }];
    expect(headingMotionGap(points, 90).medianSignedDeg).toBe(-90);
  });

  it("5 cm altı hareket yön sayılmaz", () => {
    const points = [{ x: 0, y: 0 }, { x: 0.01, y: 0 }, { x: 0.02, y: 0.01 }];
    expect(headingMotionGap(points, 0).pairs).toBe(0);
  });
});

describe("özet hükmü", () => {
  it("tespit kutuları nokta sınırında kalıyorsa eksen uyumlu", () => {
    const summary = summarisePoseAxis([
      {
        positionSource: "measured",
        boxCompare: { detections: 3, maxOutsideM: 0.01, inside: true },
        poseRaw: { inside: true }, poseShifted: { inside: true },
        heading: { ok: true }, motion: { medianAbsDeg: 4 },
      },
    ]);
    expect(summary.axisAgrees).toBe(true);
    expect(summary.shiftedOutside).toBe(0);
    expect(summary.headingOk).toBe(1);
    expect(summary.detectionBoxes).toBe(3);

    const bad = summarisePoseAxis([
      {
        positionSource: "measured",
        boxCompare: { detections: 2, maxOutsideM: 6.1, inside: false },
        poseRaw: { inside: true }, poseShifted: { inside: false },
        heading: { ok: false }, motion: {},
      },
    ]);
    expect(bad.axisAgrees).toBe(false);
    expect(bad.shiftedOutside).toBe(1);
  });

  it("sıra ızgarası kaydı poz hükmüne girmez", () => {
    const summary = summarisePoseAxis([
      {
        positionSource: "step-grid",
        boxCompare: { detections: 5, maxOutsideM: 0, inside: true },
        poseRaw: { inside: null }, poseShifted: { inside: null },
        heading: { ok: false }, motion: {},
      },
    ]);
    expect(summary.positions).toBe(0);
    expect(summary.shiftedOutside).toBe(0);
    expect(summary.rawOutside).toBe(0);
    expect(summary.axisAgrees).toBe(true);
  });

  it("ölçüm yoksa hüküm null (uydurma yok)", () => {
    expect(summarisePoseAxis([]).axisAgrees).toBeNull();
    expect(summarisePoseAxis([{ error: "kayıt yok" }]).measured).toBe(0);
  });

  it("rapor tablosu ölçülemeyen satırı 'ölçülemedi' yazar", () => {
    const md = poseAxisMarkdown(
      [{ name: "a.bin", error: "konum kapısı nokta üretmedi" }],
      { measured: 0, positions: 0, headingOk: 0, maxBoxOutsideM: null, detectionBoxes: 0, axisAgrees: null, rawOutside: 0, shiftedOutside: 0, motionMedianAbsDeg: null },
    );
    expect(md).toContain("ölçülemedi: konum kapısı nokta üretmedi");
    expect(md).toContain("eksen uyumlu: ölçülemedi");
  });
});

describe.runIf(RUN)("gerçek kayıt koşumu", () => {
  it("kayıtları ölçer ve raporu yazar", () => {
    const result = runPoseAxisProbe();
    expect(result.files).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(process.cwd(), POSE_AXIS_REPORT_PATH))).toBe(true);
    expect(result.summary.measured).toBeGreaterThan(0);
  }, 120000);
});
