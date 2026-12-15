import { describe, it, expect } from "vitest";
import { LEDGER_RETRACT_PASSES } from "../liveDetectionLedger.js";
import {
  VISIBILITY,
  VISIBILITY_LABELS,
  VISIBILITY_NOTE,
  insideFrame,
  stampVisibility,
  visibilityCounts,
  visibilityOf,
  visibilitySummaryText,
} from "../trackVisibility.js";

const FRAME = { widthM: 6, lengthM: 4 };
const det = (over = {}) => ({ type: "void", x: 1, z: 1, widthM: 1, lengthM: 1, ...over });

describe("trackVisibility — durumlar", () => {
  it("defter yoksa/eksik yoksa GÖRÜLDÜ (ölçüm var)", () => {
    const out = visibilityOf(det(), { frame: FRAME });
    expect(out.state).toBe(VISIBILITY.SEEN);
    expect(out.label).toBe(VISIBILITY_LABELS.seen);
    expect(out.why).toBe("");
    expect(out.misses).toBe(0);
  });

  it("taranan alan içinde bulunamadı → ÖRTÜK", () => {
    const out = visibilityOf(det({ ledger: { misses: 2, stale: true, retractPasses: 6 } }), { frame: FRAME });
    expect(out.state).toBe(VISIBILITY.OCCLUDED);
    expect(out.label).toBe("örtük");
    expect(out.misses).toBe(2);
    expect(out.lostAfter).toBe(6);
    expect(out.why).toBe(VISIBILITY_NOTE.occluded);
  });

  it("son konum çerçevenin dışında → KADRAJ DIŞI", () => {
    const out = visibilityOf(det({ x: 9, ledger: { misses: 1, retractPasses: 6 } }), { frame: FRAME });
    expect(out.state).toBe(VISIBILITY.OUT_OF_FRAME);
    expect(out.label).toBe("kadraj dışı");
    expect(out.why).toBe(VISIBILITY_NOTE.out_of_frame);
  });

  it("geri çekme eşiği aşılınca → KAYIP; eşik izin kendi değerinden okunur", () => {
    const out = visibilityOf(det({ ledger: { misses: 2, retractPasses: 2 } }), { frame: FRAME });
    expect(out.state).toBe(VISIBILITY.LOST);
    expect(out.label).toBe("kayıp");
    expect(out.why).toBe(VISIBILITY_NOTE.lost);
    // Eşik verilmezse defterin kendi penceresi; defterde yoksa üretim sabiti.
    expect(visibilityOf(det({ ledger: { misses: LEDGER_RETRACT_PASSES } })).state).toBe(VISIBILITY.LOST);
  });

  it("izleyici misses'i defterden ÖNCE okunur", () => {
    const out = visibilityOf(det({ tracking: { misses: 1 }, ledger: { misses: 5, retractPasses: 6 } }), { frame: FRAME });
    expect(out.misses).toBe(1);
    expect(out.state).toBe(VISIBILITY.OCCLUDED);
  });

  it("çerçeve yoksa kadraj dışı İDDİA EDİLMEZ (örtük/kayıp kalır)", () => {
    const out = visibilityOf(det({ x: 999, ledger: { misses: 1, retractPasses: 6 } }), { frame: null });
    expect(out.state).toBe(VISIBILITY.OCCLUDED);
    expect(insideFrame(det({ x: 999 }), null)).toBeNull();
  });

  it("çerçeve sınırı 0 merkezli yarı-genişliktir; kenar payı ölçülür", () => {
    // x/z MERKEZ koordinatı: 6 m × 4 m çerçeve |x| ≤ 3, |z| ≤ 2 demektir.
    expect(insideFrame(det({ x: 0, z: 0 }), FRAME)).toBe(true);
    expect(insideFrame(det({ x: 3, z: 2 }), FRAME)).toBe(true);
    expect(insideFrame(det({ x: 3.01, z: 0 }), FRAME)).toBe(false);
    expect(insideFrame(det({ x: 3.4, z: 0 }), FRAME, 0.5)).toBe(true);
    expect(insideFrame(det({ x: null }), FRAME)).toBeNull();
  });
});

describe("trackVisibility — damgalama ve özet", () => {
  it("stampVisibility alanı yazar, GİRDİYİ değiştirmez", () => {
    const input = [det(), det({ x: 9, ledger: { misses: 1, retractPasses: 6 } })];
    const out = stampVisibility(input, { frame: FRAME });
    expect(out.map((item) => item.visibility.state)).toEqual([VISIBILITY.SEEN, VISIBILITY.OUT_OF_FRAME]);
    expect(input[0].visibility).toBeUndefined();
    expect(input[1].visibility).toBeUndefined();
    expect(stampVisibility(null)).toEqual([]);
  });

  it("sayılar durum alanından gelir; alansız tespit görüldü SAYILMAZ", () => {
    const counts = visibilityCounts([
      { visibility: { state: VISIBILITY.SEEN } },
      { visibility: { state: VISIBILITY.SEEN } },
      { visibility: { state: VISIBILITY.OCCLUDED } },
      { visibility: { state: VISIBILITY.OUT_OF_FRAME } },
      det(),
    ]);
    expect(counts).toEqual({ seen: 2, occluded: 1, outOfFrame: 1, lost: 0, total: 5 });
    expect(visibilityCounts(null)).toEqual({ seen: 0, occluded: 0, outOfFrame: 0, lost: 0, total: 0 });
  });

  it("özet yalnız sıfırdan farklı durumları yazar; tespit yoksa boş", () => {
    expect(visibilitySummaryText({ seen: 3, occluded: 1, outOfFrame: 0, lost: 0, total: 4 }))
      .toBe("görüldü 3 · örtük 1");
    expect(visibilitySummaryText({ seen: 0, occluded: 0, outOfFrame: 1, lost: 2, total: 3 }))
      .toBe("kadraj dışı 1 · kayıp 2");
    expect(visibilitySummaryText({ seen: 0, occluded: 0, outOfFrame: 0, lost: 0, total: 0 })).toBe("");
    expect(visibilitySummaryText(null)).toBe("");
  });
});
