import { describe, expect, it } from "vitest";

import {
  PROXIMITY_MAX_INTERVAL_MS,
  PROXIMITY_MIN_INTERVAL_MS,
  PROXIMITY_NEAR_M,
  PROXIMITY_NO_RANGE,
  PROXIMITY_ON_M,
  PROXIMITY_ON_PHRASE,
  PROXIMITY_RELEASE_M,
  PROXIMITY_THRESHOLDS,
  PROXIMITY_TUNING_LIMITS,
  createProximityChannel,
  createProximitySession,
  proximityCue,
  proximitySessionText,
  proximityThresholdText,
  proximityTick,
  proximityTuningText,
} from "../targetProximity.js";

describe("yaklaşma sesi — mesafeden bip planı", () => {
  it("yaklaştıkça bip sıklaşır ve tizleşir, uzaklaştıkça seyrekleşir", () => {
    const near = proximityCue(0.5);
    const mid = proximityCue(3);
    const far = proximityCue(PROXIMITY_NEAR_M);
    expect(near.intervalMs).toBeLessThan(mid.intervalMs);
    expect(mid.intervalMs).toBeLessThan(far.intervalMs);
    expect(near.freqHz).toBeGreaterThan(far.freqHz);
    expect(far.intervalMs).toBe(PROXIMITY_MAX_INTERVAL_MS);
    expect(near.intervalMs).toBeGreaterThanOrEqual(PROXIMITY_MIN_INTERVAL_MS);
  });

  it("üzerine gelince 'obje üzerindesin' seviyesi", () => {
    expect(proximityCue(PROXIMITY_ON_M).level).toBe("on");
    expect(proximityCue(PROXIMITY_ON_M).text).toContain(PROXIMITY_ON_PHRASE);
    expect(proximityCue(PROXIMITY_ON_M + 0.05).level).toBe("near");
    expect(proximityCue(50).level).toBe("far");
  });

  it("mesafe ölçülmediyse plan YOK (ses çıkmaz, mesafe uydurulmaz)", () => {
    expect(proximityCue(null)).toBeNull();
    expect(proximityCue("")).toBeNull();
    expect(proximityCue(Number.NaN)).toBeNull();
    expect(proximityCue(-1)).toBeNull();
  });

  it("birim kanıtsızsa metin 'm' demez", () => {
    const cue = proximityCue(2, { unit: null });
    expect(cue.text).toContain("birim");
    expect(cue.text).not.toContain(" m ");
  });
});

describe("yaklaşma sesi — bip zamanlaması ve anons tekrarı", () => {
  it("ilk okumada bip hemen; sonra aralık dolmadan bip yok", () => {
    const first = proximityTick({}, { distanceM: 2, nowMs: 1_000 });
    expect(first.beep).toBe(true);
    const early = proximityTick(first.state, { distanceM: 2, nowMs: 1_000 + 50 });
    expect(early.beep).toBe(false);
    const due = proximityTick(first.state, { distanceM: 2, nowMs: 1_000 + first.cue.intervalMs });
    expect(due.beep).toBe(true);
  });

  it("'obje üzerindesin' anonsu bir kez; çıkıp yeniden gelince tekrar", () => {
    const enter = proximityTick({}, { distanceM: 0.2, nowMs: 1_000 });
    expect(enter.speak).toBe(true);
    const again = proximityTick(enter.state, { distanceM: 0.2, nowMs: 1_500 });
    expect(again.speak).toBe(false);
    const left = proximityTick(again.state, { distanceM: PROXIMITY_RELEASE_M + 0.5, nowMs: 2_000 });
    expect(left.speak).toBe(false);
    expect(left.state.announced).toBe(false);
    const back = proximityTick(left.state, { distanceM: 0.2, nowMs: 2_500 });
    expect(back.speak).toBe(true);
  });

  it("histerezis: eşik üstüne hafif çıkışta anons HÂLÂ 'girdi' sayılmaz", () => {
    const enter = proximityTick({}, { distanceM: 0.1, nowMs: 1_000 });
    const justOver = proximityTick(enter.state, { distanceM: PROXIMITY_ON_M + 0.1, nowMs: 1_100 });
    expect(justOver.state.announced).toBe(true);
    expect(justOver.speak).toBe(false);
  });

  it("mesafe yoksa ses yok ve metin sebebi söyler", () => {
    const tick = proximityTick({}, { distanceM: null, nowMs: 1_000 });
    expect(tick.beep).toBe(false);
    expect(tick.speak).toBe(false);
    expect(tick.text).toBe(PROXIMITY_NO_RANGE);
  });

  it("kanal reset'i eski hedefin ritmini yeni objeye taşımaz", () => {
    const channel = createProximityChannel();
    channel.update({ distanceM: 5, nowMs: 1_000 });
    channel.update({ distanceM: 0.2, nowMs: 1_040 });
    expect(channel.state.announced).toBe(true);
    channel.reset();
    expect(channel.state.announced).toBe(false);
    // Sıfırlanmış kanalda ilk okuma yine bip/anons üretir.
    const out = channel.update({ distanceM: 0.2, nowMs: 2_000 });
    expect(out.speak).toBe(true);
    expect(out.beep).toBe(true);
  });
});

describe("saha ayarı — sayısal ölçüm satırı", () => {
  it("canlı satır mesafe · bip · frekans · bant · eşikleri SAYIYLA taşır", () => {
    const cue = proximityCue(2.04);
    const text = proximityTuningText(cue);
    expect(text).toContain("canlı 2 m");
    expect(text).toContain(`bip ${cue.intervalMs} ms`);
    expect(text).toContain(`${cue.freqHz} Hz`);
    expect(text).toContain("bant yakın");
    expect(text).toContain(proximityThresholdText());
  });

  it("eşik metni yürürlükteki sabitlerden gelir (ikinci tablo yok)", () => {
    const text = proximityThresholdText();
    expect(text).toContain(`eşik ${String(PROXIMITY_THRESHOLDS.onM).replace(".", ",")} m anons`);
    expect(text).toContain(`${String(PROXIMITY_THRESHOLDS.releaseM).replace(".", ",")} m çıkış`);
    expect(text).toContain(`${PROXIMITY_THRESHOLDS.nearM} m en yavaş`);
    expect(PROXIMITY_TUNING_LIMITS.onM.max).toBeGreaterThan(PROXIMITY_THRESHOLDS.onM);
  });

  it("mesafe yoksa satır 'ölçüm yok' der ama eşikleri YİNE gösterir", () => {
    const text = proximityTuningText(null);
    expect(text).toContain("canlı ölçüm yok");
    expect(text).toContain("eşik");
  });

  it("birim kanıtsızsa 'birim' yazar", () => {
    expect(proximityTuningText(proximityCue(1), { unit: null })).toContain("1 birim");
  });

  it("oturum: en yakın/en uzak/anons sayısı birikir, sıfırlanır", () => {
    const session = createProximitySession();
    expect(proximitySessionText(session.summary())).toContain("oturum ölçümü yok");
    session.update(5);
    session.update(0.3, { on: true });
    session.update(2.5);
    session.update(null);
    const summary = session.summary();
    expect(summary).toEqual({ samples: 3, minM: 0.3, maxM: 5, onHits: 1 });
    const text = proximitySessionText(summary);
    expect(text).toContain("3 tur");
    expect(text).toContain("en yakın 0,3 m");
    expect(text).toContain("en uzak 5 m");
    expect(text).toContain("anons 1 kez");
    session.reset();
    expect(session.summary().samples).toBe(0);
  });
});
