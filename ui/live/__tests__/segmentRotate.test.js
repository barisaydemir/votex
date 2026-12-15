/**
 * segmentRotate.test.js — bölüt dönüşünün YÜRÜTME yolu (panel bu modülü çağırıyor).
 *
 * Kanıtlanan:
 *  - 180 s tavanı dolunca BULGU OLMASA DA dönüş başlar (`trigger: null`, `forced`),
 *  - kayıt açık değilken hiç komut gitmez,
 *  - min-süre dolmadan gelen bulgu dönüş başlatmaz (bloke),
 *  - uçuşta ikinci dönüş BAŞLAMAZ (tek uçuş),
 *  - dönüşten sonra aynı cisim ikinci kez tetiklemez (kimlik `used`ta kalır),
 *  - komut hata verirse `ok:false` döner ve kilit açılır (kayıt açık kalır).
 */

import { describe, expect, it, vi } from "vitest";

import { createSegmentRotator } from "../segmentRotate.js";
import { createSegmenter } from "../segmentTrigger.js";

const det = (over = {}) => ({
  type: "void",
  x: 1,
  z: 1,
  widthM: 1.2,
  lengthM: 0.9,
  sign: -1,
  ledger: { id: "a", firstPass: 1, lastPass: 3, misses: 0, stale: false },
  ...over,
});

describe("createSegmentRotator — tavan / min / tek uçuş / kimlik", () => {
  it("TAVAN dolunca bulgu olmasa da dönüş başlar (trigger YOK, forced)", async () => {
    const segmenter = createSegmenter({ maxSegmentMs: 40_000 });
    segmenter.reset(0);
    const rotate = vi.fn(async () => ({ ok: true, text: "bölüt 2" }));
    const rotator = createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: true }),
      now: () => 40_000,
    });
    const out = await rotator.tick({ detections: [] });
    expect(out.rotated).toBe(true);
    expect(out.forced).toBe(true);
    expect(out.trigger).toBeNull();
    expect(rotate).toHaveBeenCalledTimes(1);
    expect(rotate.mock.calls[0][0]).toEqual({ reason: "tavan 40 s", trigger: null });
  });

  it("kayıt AÇIK değilse karar bile verilmez, komut gitmez", async () => {
    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0 });
    segmenter.reset(0);
    const rotate = vi.fn(async () => ({ ok: true }));
    const rotator = createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: false }),
      now: () => 5_000,
    });
    const out = await rotator.tick({ detections: [det()] });
    expect(out).toEqual({ rotated: false, skipped: "kayıt açık değil" });
    expect(rotate).not.toHaveBeenCalled();
  });

  it("min süre dolmadan gelen bulgu dönüş BAŞLATMAZ (bloke)", async () => {
    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 20_000, maxSegmentMs: 0 });
    segmenter.reset(0);
    const rotate = vi.fn(async () => ({ ok: true }));
    const rotator = createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: true }),
      now: () => 5_000,
    });
    const out = await rotator.tick({ detections: [det()] });
    expect(out.rotated).toBe(false);
    expect(rotate).not.toHaveBeenCalled();
  });

  it("uçuşta ikinci tick YENİ dönüş başlatmaz (tek uçuş)", async () => {
    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0 });
    segmenter.reset(0);
    let release;
    const rotate = vi.fn(() => new Promise((resolve) => { release = resolve; }));
    const rotator = createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: true }),
      now: () => 1_000,
    });
    const first = rotator.tick({ detections: [det({ x: 1, z: 1 })] });
    const second = await rotator.tick({ detections: [det({ x: 9, z: 9 })] });
    expect(second).toEqual({ rotated: false, skipped: "uçuşta" });
    release({ ok: true });
    await first;
    expect(rotate).toHaveBeenCalledTimes(1);
    expect(rotator.inFlight).toBe(false);
  });

  it("dönüşten sonra AYNI cisim ikinci kez tetiklemez", async () => {
    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, suppressMs: 0, maxSegmentMs: 0 });
    segmenter.reset(0);
    const rotate = vi.fn(async () => ({ ok: true }));
    const rotator = createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: true }),
      now: () => 1_000,
    });
    expect((await rotator.tick({ detections: [det()] })).rotated).toBe(true);
    expect((await rotator.tick({ detections: [det()] })).rotated).toBe(false);
    expect(rotate).toHaveBeenCalledTimes(1);
  });

  it("komut hata verirse ok:false döner, kilit AÇILIR (kayıt açık kalır)", async () => {
    const segmenter = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, suppressMs: 0, maxSegmentMs: 0 });
    segmenter.reset(0);
    const rotate = vi
      .fn()
      .mockRejectedValueOnce(new Error("disk dolu"))
      .mockResolvedValueOnce({ ok: true });
    const rotator = createSegmentRotator({
      segmenter,
      rotate,
      record: () => ({ active: true }),
      now: () => 1_000,
    });
    const failed = await rotator.tick({ detections: [det()] });
    expect(failed).toMatchObject({ rotated: true, ok: false, text: "disk dolu" });
    expect(rotator.inFlight).toBe(false);
    // Kilit açıldı: yeni bulgu (uzak cisim, YENİ kimlik) yeniden dener.
    // (Başarısız dönüşte kimlik `used`ta kalır — aynı cisim yeniden denenmez;
    // veri kaybı yok, kayıt aynı dosyaya yazmayı sürdürür.)
    const retried = await rotator.tick({
      detections: [det({ x: 9, z: 9, ledger: { id: "b", firstPass: 1, lastPass: 3 } })],
    });
    expect(retried).toMatchObject({ rotated: true, ok: true });
  });
});
