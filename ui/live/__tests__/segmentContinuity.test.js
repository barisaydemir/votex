/**
 * segmentContinuity.test.js — bölüt dönüşü SÜREKLİLİĞİ (gerçek üretim modülleri).
 *
 * Panel bir bulguda dosyayı döndürürken ızgara dondurmasını ve tespit defterini
 * SIFIRLAMAZ; aksi hâlde aynı cisim her bölütte "yeni" doğar ve kesme döngüsü
 * başlar. Burada dönüşün KENDİSİ (`segmentRotate`) koşar, ardından üretim
 * ızgara planı ve defteri aynı cismi tanımaya devam ediyor mu diye bakılır.
 *
 * Son test panelin dönüş yolunu kaynak düzeyinde kilitler: `maybeRotateRecording`
 * yalnız dönüş modülünü çağırır — `resetDetectionLedger`/`emptySurface`/
 * `liveSegmenter.reset` gibi bir sıfırlama çağrısı o gövdede YOK.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { createDetectionLedger, updateDetectionLedger } from "../liveDetectionLedger.js";
import { planLiveGrid } from "../liveGridPlan.js";
import { createSegmentRotator } from "../segmentRotate.js";
import { createSegmenter } from "../segmentTrigger.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const POINTS = Array.from({ length: 36 }, (_, i) => ({
  x: (i % 6) * 0.5,
  y: Math.floor(i / 6) * 0.5,
}));
const FRAME = { widthM: 4, lengthM: 4 };
const BODY = {
  type: "void",
  x: 1,
  z: 1,
  widthM: 1.2,
  lengthM: 0.9,
  sign: -1,
  scanX: 1,
  scanY: 1,
};

function rotatorFor(segmenter, { rotate = vi.fn(async () => ({ ok: true })) } = {}) {
  return {
    rotate,
    rotator: createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: true }),
      now: () => Date.now(),
    }),
  };
}

describe("bölüt dönüşü ızgarayı dondurulmuş bırakır", () => {
  it("dönüşten sonra plan AYNI hücre boyu ve tabanı verir", async () => {
    const first = planLiveGrid({ frame: FRAME, points: POINTS });
    expect(first).not.toBeNull();
    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0 });
    segmenter.reset(0);
    const { rotator } = rotatorFor(segmenter);
    const det = { ...BODY, ledger: { id: "a", firstPass: 1, lastPass: 3 } };
    expect((await rotator.tick({ detections: [det] })).rotated).toBe(true);
    const after = planLiveGrid({ frame: first.frame, points: POINTS, previous: first });
    expect(after.cellM).toBe(first.cellM);
    expect(after.origin).toEqual(first.origin);
    expect(after.gridRes).toBe(first.gridRes);
  });
});

describe("bölüt dönüşü defteri sıfırlamaz", () => {
  it("aynı cisim dönüşten sonra da AYNI kimliği taşır (yeni sayılmaz)", async () => {
    const ledger = createDetectionLedger();
    const context = { frame: FRAME, gridRes: 8 };
    const before = updateDetectionLedger(ledger, [{ ...BODY }], context);
    expect(before.added).toBe(1);
    const id = before.detections[0].ledger.id;

    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0 });
    segmenter.reset(0);
    const { rotate, rotator } = rotatorFor(segmenter);
    const det = { ...BODY, ledger: { id, firstPass: 1, lastPass: 3 } };
    const outcome = await rotator.tick({ detections: [det] });
    expect(outcome.rotated).toBe(true);
    expect(rotate).toHaveBeenCalledTimes(1);

    // Dönüş SADECE dosya katmanı: defter aynı nesne, aynı giriş.
    const after = updateDetectionLedger(ledger, [{ ...BODY }], context);
    expect(after.added).toBe(0);
    expect(after.refreshed).toBe(1);
    expect(after.detections[0].ledger.id).toBe(id);
    expect(after.detections[0].ledger.firstPass).toBe(1);
  });

  it("TAVAN dönüşü de defteri sıfırlamaz (kimlik zinciri sürer)", async () => {
    const ledger = createDetectionLedger();
    const context = { frame: FRAME, gridRes: 8 };
    const firstPass = updateDetectionLedger(ledger, [{ ...BODY }], context);
    const id = firstPass.detections[0].ledger.id;

    const segmenter = createSegmenter({ maxSegmentMs: 30_000 });
    segmenter.reset(0);
    const { rotator } = rotatorFor(segmenter);
    // Bulgu yok, süre tavanı doldu → zorla dönüş.
    const outcome = await rotator.tick({ detections: [] });
    expect(outcome).toMatchObject({ rotated: true, forced: true, trigger: null });

    const after = updateDetectionLedger(ledger, [{ ...BODY }], context);
    expect(after.added).toBe(0);
    expect(after.detections[0].ledger.id).toBe(id);
    expect(after.detections[0].ledger.lastPass).toBe(2);
  });
});

describe("panel dönüş yolu sıfırlama çağırmaz (kaynak kilidi)", () => {
  it("maybeRotateRecording yalnız dönüş modülünü çağırır", () => {
    const source = fs.readFileSync(path.join(ROOT, "ui/live/livePanel.js"), "utf8");
    const start = source.indexOf("async function maybeRotateRecording()");
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf("\n}", start);
    const body = source.slice(start, end);
    expect(body).toContain("liveRotator.tick(");
    for (const forbidden of [
      "resetDetectionLedger",
      "resetDetectionTracker",
      "emptySurface",
      "planLiveGrid",
      "liveSegmenter.reset",
      "panel.analysis = null",
    ]) {
      expect(body).not.toContain(forbidden);
    }
  });
});
