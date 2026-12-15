import { describe, expect, it } from "vitest";

import {
  CAPTURE_PREFIX,
  captureCaption,
  captureClockText,
  captureTag,
} from "../detectionCapture.js";
import { createDetectionLedger, updateDetectionLedger } from "../liveDetectionLedger.js";
import { formatObjectRow } from "../../hybrid/objectSummary.js";

const FRAME = { widthM: 20, lengthM: 20 };

/** İki x iki hücrelik tespit (kutu = x,z,widthM,lengthM). */
const det = (x, z, extra = {}) => ({
  x,
  z,
  widthM: 2,
  lengthM: 2,
  label: "OBJE",
  scanX: x + 10,
  scanY: z + 10,
  ...extra,
});

describe("yakalama etiketi — zaman · yer · cihaz konumu", () => {
  it("zaman okunamazsa etiket ÜRETİLMEZ (uydurma 'şimdi' yok)", () => {
    expect(captureTag({ atMs: null })).toBeNull();
    expect(captureTag({ atMs: 0 })).toBeNull();
    expect(captureTag({ atMs: Number.NaN })).toBeNull();
  });

  it("zaman + obje yeri + cihaz konumu tek etikette", () => {
    const at = new Date(2026, 11, 5, 14, 3, 22).getTime();
    const tag = captureTag({
      atMs: at,
      scanX: 12.44,
      scanY: 3.06,
      devicePoint: { x: 11, y: 2.5 },
      unit: "m",
    });
    expect(tag).toMatchObject({ atMs: at, clock: "14:03:22", scanX: 12.44, scanY: 3.06, deviceX: 11, deviceY: 2.5, unit: "m" });
    const text = captureCaption(tag);
    expect(text.startsWith(`${CAPTURE_PREFIX} 14:03:22`)).toBe(true);
    expect(text).toContain("obje x 12,4 · y 3,1 m");
    expect(text).toContain("cihaz x 11 · y 2,5 m");
  });

  it("cihaz konumu/obje yeri yoksa ilgili kısım yazılmaz, 0 uydurulmaz", () => {
    const at = new Date(2026, 11, 5, 8, 0, 0).getTime();
    const onlyDevice = captureCaption(captureTag({ atMs: at, devicePoint: { x: 1, y: 2 } }));
    expect(onlyDevice).toContain("cihaz x 1 · y 2");
    expect(onlyDevice).not.toContain("obje x");
    const onlyTarget = captureCaption(captureTag({ atMs: at, scanX: 5, scanY: 6 }));
    expect(onlyTarget).toContain("obje x 5 · y 6");
    expect(onlyTarget).not.toContain("cihaz x");
  });

  it("birim kanıtsızsa 'm' DENMEZ", () => {
    const at = new Date(2026, 11, 5, 8, 0, 0).getTime();
    const text = captureCaption(captureTag({ atMs: at, scanX: 5, scanY: 6 }));
    expect(text).toContain("birim");
    expect(text).not.toContain(" m");
  });

  it("saat metni geçersiz damgada boş", () => {
    expect(captureClockText(null)).toBe("");
    expect(captureClockText("x")).toBe("");
  });
});

describe("defter/iz yakalama etiketini TAŞIR", () => {
  it("satır ilk turda etiketlenir, tazelenince İLK yakalama anı korunur", () => {
    const ledger = createDetectionLedger();
    const first = updateDetectionLedger(ledger, [det(0, 0)], {
      frame: FRAME,
      gridRes: 1,
      cells: [],
      capture: { atMs: 1_000, devicePoint: { x: 3, y: 4 }, unit: "m" },
    });
    expect(first.detections[0].capture).toMatchObject({ atMs: 1_000, scanX: 10, scanY: 10, deviceX: 3, deviceY: 4 });
    const second = updateDetectionLedger(ledger, [det(0.2, 0.2)], {
      frame: FRAME,
      gridRes: 1,
      cells: [],
      capture: { atMs: 9_999, devicePoint: { x: 8, y: 9 }, unit: "m" },
    });
    expect(second.detections[0].capture.atMs).toBe(1_000);
    expect(second.detections[0].capture.deviceX).toBe(3);
    // Kutu yine de TAZELENİR (yakalama anı sabit, ölçü güncel).
    expect(second.detections[0].x).toBeCloseTo(0.2, 6);
  });

  it("etiket verilmezse satır eskisi gibi kalır (capture null)", () => {
    const ledger = createDetectionLedger();
    const out = updateDetectionLedger(ledger, [det(1, 1)], { frame: FRAME, gridRes: 1, cells: [] });
    expect(out.detections[0].capture).toBeNull();
  });

  it("obje satırı yakalama cümlesini taşır (tek kaynak)", () => {
    const ledger = createDetectionLedger();
    const out = updateDetectionLedger(ledger, [det(0, 0)], {
      frame: FRAME,
      gridRes: 1,
      cells: [],
      capture: { atMs: new Date(2026, 11, 5, 9, 30, 0).getTime(), devicePoint: { x: 1, y: 1 }, unit: "m" },
    });
    const text = formatObjectRow(out.detections[0], 1);
    expect(text).toContain("yakalandı 09:30:00");
    expect(text).toContain("cihaz x 1 · y 1");
  });
});
