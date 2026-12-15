/**
 * segmentTrigger.test.js — bölütleme kuralının ve politikasının sözleşmesi.
 *
 * Eşikler üretim sözlüğünden gelir (VOID_MIN_SPAN_M, detectionClaim,
 * metalSignature, detectionBox) — burada ikinci bir eşik yazılmaz.
 */

import { describe, expect, it } from "vitest";

import {
  SEGMENT_POLICY_DEFAULTS,
  compactMetal,
  confirmedPasses,
  createSegmenter,
  detectionSpan,
  normaliseSegmentPolicy,
  segmentSignificance,
} from "../segmentTrigger.js";

const det = (over = {}) => ({
  type: "void",
  x: 1,
  z: 1,
  widthM: 1.2,
  lengthM: 0.9,
  sign: -1,
  ledger: { id: "a", firstPass: 1, lastPass: 1, misses: 0, stale: false },
  ...over,
});

describe("politika — tek yerden, ölçülen varsayılanlar", () => {
  it("varsayılan onay 3 · min 20 s · tavan 180 s", () => {
    expect(SEGMENT_POLICY_DEFAULTS.confirmPasses).toBe(3);
    expect(SEGMENT_POLICY_DEFAULTS.minSegmentMs).toBe(20_000);
    expect(SEGMENT_POLICY_DEFAULTS.maxSegmentMs).toBe(180_000);
    expect(normaliseSegmentPolicy()).toMatchObject(SEGMENT_POLICY_DEFAULTS);
  });

  it("bozuk/sınır dışı değerler kırpılır, tavan min'in altına inemez", () => {
    expect(normaliseSegmentPolicy({ confirmPasses: 0 }).confirmPasses).toBe(1);
    expect(normaliseSegmentPolicy({ confirmPasses: "x" }).confirmPasses).toBe(3);
    expect(normaliseSegmentPolicy({ minSegmentMs: -5 }).minSegmentMs).toBe(0);
    expect(normaliseSegmentPolicy({ minSegmentMs: 60_000, maxSegmentMs: 30_000 }).maxSegmentMs).toBe(60_000);
    // 0 tavanı KAPATIR (zorla kesme yok).
    expect(normaliseSegmentPolicy({ maxSegmentMs: 0 }).maxSegmentMs).toBe(0);
    expect(normaliseSegmentPolicy({ auto: false }).auto).toBe(false);
  });
});

describe("segmentSignificance — önemli bulgu", () => {
  it("ölçülmüş açıklığı olan boşluk bulgudur; gürültü değildir", () => {
    expect(segmentSignificance(det())).toMatchObject({ ok: true, kind: "void" });
    const noise = segmentSignificance(det({ widthM: 0.3, lengthM: 0.2 }));
    expect(noise.ok).toBe(false);
    expect(noise.why).toContain("gürültü");
  });

  it("oda/tünel YALNIZ yapı iddiası varsa bulgudur", () => {
    expect(segmentSignificance(det({ type: "chamber", symmetry: 0.72, symmetryReliable: true, symmetryColumns: 6 })).ok).toBe(false);
    expect(segmentSignificance(det({ type: "chamber", symmetry: 0.95, symmetryReliable: true, symmetryColumns: 6 }))).toMatchObject({ ok: true, kind: "chamber" });
    expect(segmentSignificance(det({ type: "tunnel", symmetry: 0.94, symmetryReliable: true, symmetryColumns: 6, lengthM: 6 }))).toMatchObject({ ok: true, kind: "tunnel" });
    expect(segmentSignificance(det({ type: "tunnel", symmetry: null, symmetryReliable: false })).ok).toBe(false);
  });

  it("metal YALNIZ kompakt/değerli sınıfsa bulgudur", () => {
    expect(compactMetal({ type: "metal", metalSpread: 0.4 })).toBe(true);
    expect(compactMetal({ type: "metal", metalClass: "precious" })).toBe(true);
    expect(compactMetal({ type: "metal", metalSpread: 1.6 })).toBe(false);
    expect(segmentSignificance(det({ type: "metal", metalSpread: 1.6 })).ok).toBe(false);
    expect(segmentSignificance(det({ type: "metal", metalSpread: 0.3 }))).toMatchObject({ ok: true, kind: "metal" });
  });

  it("türsüz tespit bulgu değildir", () => {
    expect(segmentSignificance({}).ok).toBe(false);
  });
});

describe("detectionSpan / confirmedPasses", () => {
  it("açıklık ölçülen uzun kenardır", () => {
    expect(detectionSpan({ widthM: 1.2, lengthM: 3.4 })).toBe(3.4);
    expect(detectionSpan({})).toBeNull();
  });

  it("yaş defterin ilk/son turundan; bayat satır 0", () => {
    expect(confirmedPasses(det({ ledger: { id: "a", firstPass: 3, lastPass: 5 } }))).toBe(3);
    expect(confirmedPasses(det({ ledger: { id: "a", firstPass: 3, lastPass: 8, stale: true } }))).toBe(0);
    expect(confirmedPasses({})).toBe(1);
  });
});

describe("createSegmenter — onay, min süre, kimlik kaybı, tavan", () => {
  const confirmed = (nowMs, id = "a", over = {}, lastPass = 3) =>
    ({ nowMs, detections: [det({ ledger: { id, firstPass: 1, lastPass }, ...over })] });

  it("onay eşiği karşılanmadan döndürmez, karşılanınca döndürür", () => {
    const seg = createSegmenter({ minSegmentMs: 0, maxSegmentMs: 0 });
    seg.reset(0);
    // Tek tur görmüş tespit (yaş 1) onay eşiğini geçmez.
    expect(seg.evaluate(confirmed(2_500, "a", {}, 1)).rotate).toBe(false);
    const out = seg.evaluate(confirmed(5_000));
    expect(out.rotate).toBe(true);
    expect(out.trigger.kind).toBe("void");
    expect(out.forced).toBe(false);
  });

  it("aynı kimlik ikinci kez tetiklemez", () => {
    const seg = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0 });
    seg.reset(0);
    expect(seg.evaluate(confirmed(1_000)).rotate).toBe(true);
    expect(seg.evaluate(confirmed(2_000)).rotate).toBe(false);
  });

  it("min süre dolmadan gelen bulgu BLOKE edilir", () => {
    const seg = createSegmenter({ confirmPasses: 1, minSegmentMs: 20_000, maxSegmentMs: 0 });
    seg.reset(0);
    expect(seg.evaluate(confirmed(25_000, "a")).rotate).toBe(true);
    const blocked = seg.evaluate(confirmed(30_000, "b", { x: 8, z: 8 }));
    expect(blocked.rotate).toBe(false);
    expect(blocked.blockedByMin).toBe(1);
  });

  it("kimliği yenilenen AYNI cisim bastırılır, uzak cisim bastırılmaz", () => {
    const seg = createSegmenter({ confirmPasses: 1, minSegmentMs: 0, suppressMs: 15_000, maxSegmentMs: 0 });
    seg.reset(0);
    expect(seg.evaluate(confirmed(1_000, "a")).rotate).toBe(true);
    const same = seg.evaluate(confirmed(2_000, "b"));
    expect(same.rotate).toBe(false);
    expect(same.suppressed).toBe(1);
    const far = seg.evaluate(confirmed(3_000, "c", { x: 12, z: 12 }));
    expect(far.rotate).toBe(true);
  });

  it("tavan dolunca bulgu olmasa da keser (forced, trigger yok)", () => {
    const seg = createSegmenter({ maxSegmentMs: 40_000 });
    seg.reset(0);
    const out = seg.evaluate({ detections: [], nowMs: 40_000 });
    expect(out).toMatchObject({ rotate: true, forced: true, trigger: null });
    expect(out.reason).toContain("tavan");
  });

  it("auto kapalıyken hiç döndürmez", () => {
    const seg = createSegmenter({ auto: false, confirmPasses: 1, minSegmentMs: 0 });
    seg.reset(0);
    expect(seg.evaluate(confirmed(1_000)).rotate).toBe(false);
  });

  it("politika tek yerden değiştirilebilir; reset durumu temizler", () => {
    const seg = createSegmenter({ confirmPasses: 3, minSegmentMs: 0, maxSegmentMs: 0 });
    seg.reset(0);
    seg.evaluate(confirmed(1_000));
    seg.setPolicy({ confirmPasses: 1 });
    expect(seg.policy.confirmPasses).toBe(1);
    // UZAK cisim: kimlik kaybı bastırması (kutu örtüşmesi) devreye girmesin.
    expect(seg.evaluate(confirmed(2_000, "b", { x: 9, z: 9 })).rotate).toBe(true);
    seg.reset(3_000);
    // Reset'ten sonra aynı kimlik yeniden adaydır (yeni oturum/bölüt zinciri).
    expect(seg.evaluate(confirmed(4_000, "b", { x: 9, z: 9 })).rotate).toBe(true);
  });
});
