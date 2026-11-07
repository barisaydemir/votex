import { describe, expect, it } from "vitest";
import { IDENTITY_STEPS, PROBE_LIMITS } from "../../device/identityProbe.js";
import {
  RUN_CANCELLED_TEXT,
  RUN_DONE_TEXT,
  RUN_IDLE_TEXT,
  RUN_MAX_ROWS,
  acceptIdentityRows,
  advanceIdentityRun,
  cancelIdentityRun,
  createIdentityRun,
  finishIdentityRun,
  identityRunStatus,
  identityRunTotalSeconds,
  startIdentityRun,
} from "../identityRun.js";

/**
 * KOŞU DURUMU — ölçülen iddialar:
 *  - Sütun kümesi ilk satırla sabitlenir; farklı genişlik SAYILIR ve düşer.
 *  - Pencere sınırı aşılırsa satır sayılır (`dropped`), sessiz kırpma olmaz.
 *  - Panelde adım YALNIZ düğmeyle ilerler (süre dolunca kendiliğinden geçiş
 *    YOK); `advanceIdentityRun` başsız/komut yolu için korunur. Son adım
 *    bitince ÖLÇÜM koşar.
 *  - Satır hiç gelmezse ölçüm "ölçülmedi + sebep" der (iddia yok).
 */

const names = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
const row = (value) => Array.from({ length: 12 }, (_, i) => value + i);

/** Testi başlatıp verilen pencereye `n` satır yaz. */
function feed(run, stepIndex, seconds, n, fn = (i) => row(i)) {
  const now = stepIndex * 1000;
  run.index = stepIndex;
  run.stepStartedAt = now;
  for (let i = 0; i < n; i += 1) acceptIdentityRows(run, { row: fn(i), names });
}

describe("identityRun — kabul kuralları", () => {
  it("ilk satır sütun kümesini sabitler, sonraki genişlikler DÜŞER ve sayılır", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    expect(acceptIdentityRows(run, { row: row(0), names })).toBe(true);
    expect(run.names).toEqual(names);
    expect(acceptIdentityRows(run, { row: [1, 2, 3] })).toBe(false);
    expect(run.mismatch).toBe(1);
    expect(run.windows.stance).toHaveLength(1);
  });

  it("sayı olmayan satır pencereye girmez (uydurma değer yok)", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    expect(acceptIdentityRows(run, { row: [1, 2, NaN] })).toBe(false);
    expect(acceptIdentityRows(run, { row: [1, 2, null] })).toBe(false);
    expect(run.mismatch).toBe(2);
    expect(acceptIdentityRows(run, { row: [] })).toBe(false);
  });

  it("satır adları verilmezse #1…#N kullanılır", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    acceptIdentityRows(run, { row: [1, 2, 3] });
    expect(run.names).toEqual(["#1", "#2", "#3"]);
  });

  it("pencere sınırı aşılırsa satır SAYILIR, sessiz kırpılmaz", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    for (let i = 0; i < RUN_MAX_ROWS; i += 1) acceptIdentityRows(run, { row: row(i) });
    expect(run.windows.stance).toHaveLength(RUN_MAX_ROWS);
    expect(acceptIdentityRows(run, { row: row(1) })).toBe(false);
    expect(run.dropped).toBe(1);
  });

  it("test kapalıyken satır kabul edilmez (koşu yoksa pencere yok)", () => {
    const run = createIdentityRun();
    expect(acceptIdentityRows(run, { row: row(0) })).toBe(false);
    cancelIdentityRun(run);
    expect(acceptIdentityRows(run, { row: row(0) })).toBe(false);
  });
});

describe("identityRun — zamanlama", () => {
  it("adım süresi dolmadan ilerlemez", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    const step = IDENTITY_STEPS[0];
    expect(advanceIdentityRun(run, (step.seconds - 1) * 1000).changed).toBe(false);
    expect(run.index).toBe(0);
  });

  it("süre dolunca sıradaki adıma geçer ve o adımın süresi yeniden başlar", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    const first = advanceIdentityRun(run, IDENTITY_STEPS[0].seconds * 1000);
    expect(first).toMatchObject({ changed: true, finished: false });
    expect(first.step.id).toBe("rotate");
    // Yeni adımın süresi sıfırdan: hemen bitmez.
    expect(advanceIdentityRun(run, IDENTITY_STEPS[0].seconds * 1000 + 500).changed).toBe(false);
  });

  it("son adım bitince ÖLÇÜM koşar ve koşu kapanır", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    let now = 0;
    for (let i = 0; i < IDENTITY_STEPS.length; i += 1) {
      feed(run, i, i * 1000, PROBE_LIMITS.minStanceRows + 5, (k) => row(k * 0.1));
      now = i * 1000 + IDENTITY_STEPS[i].seconds * 1000;
      advanceIdentityRun(run, now);
    }
    expect(run.active).toBe(false);
    expect(run.done).toBe(true);
    expect(run.result.measured).toBe(true);
    // Ölçüm pencereleri adım başına AYRI tutulur (karışmaz).
    expect(run.result.steps.map((s) => s.id)).toEqual([
      "stance", "rotate", "magnet_x", "magnet_y", "magnet_z", "shift_x", "shift_y", "heat",
    ]);
  });

  it("satır hiç gelmezse ölçüm 'ölçülmedi' der ve sebebini yazar", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    const out = finishIdentityRun(run, 1000);
    expect(out.finished).toBe(true);
    expect(out.result.measured).toBe(false);
    expect(out.result.reason).toContain("en az 40 satır");
    expect(run.windows.stance).toEqual([]);
  });

  it("iptal pencereleri ATAR (yarım pencere ölçülmez)", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    acceptIdentityRows(run, { row: row(0), names });
    cancelIdentityRun(run);
    expect(run.windows.stance).toEqual([]);
    expect(run.result).toBeNull();
    expect(run.active).toBe(false);
    expect(identityRunStatus(run, 0).text).toBe(RUN_CANCELLED_TEXT);
  });
});

describe("identityRun — durum satırı", () => {
  it("hazır durumu adım sayısını ve toplam süreyi yazar", () => {
    const run = createIdentityRun();
    const status = identityRunStatus(run, 0);
    expect(status.text).toBe(RUN_IDLE_TEXT);
    expect(status.note).toContain("8 adım");
    expect(status.note).toContain(`${identityRunTotalSeconds()} s`);
    // 15 + 12 + 12+12+12 + 15+15 + 20 = 113 s (eksenli protokol).
    expect(identityRunTotalSeconds()).toBe(113);
  });

  it("aktif durum adım/süre/satır sayısını ÖLÇÜM modülünden yazar", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    feed(run, 0, 0, 143, (i) => row(i * 0.1));
    const status = identityRunStatus(run, 6400);
    expect(status.active).toBe(true);
    expect(status.step.id).toBe("stance");
    expect(status.elapsedSec).toBeCloseTo(6.4, 6);
    expect(status.remainingSec).toBeCloseTo(8.6, 6);
    expect(status.samples).toBe(143);
    expect(status.text).toBe("Adım 1/8 · Duruş · 6,4/15 s · 143 satır");
    expect(status.note).toBe(IDENTITY_STEPS[0].instruction);
  });

  it("biten koşu sonucun notunu basar", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    for (let i = 0; i < 60; i += 1) acceptIdentityRows(run, { row: row(i), names });
    finishIdentityRun(run, 1000);
    const status = identityRunStatus(run, 1000);
    expect(status.done).toBe(true);
    expect(status.text).toBe(RUN_DONE_TEXT);
    expect(status.note.length).toBeGreaterThan(0);
    expect(status.step).toBeNull();
  });

  it("sayaçlar (düşen/uyumsuz) durumda görünür", () => {
    const run = createIdentityRun();
    startIdentityRun(run, 0);
    acceptIdentityRows(run, { row: row(0), names });
    acceptIdentityRows(run, { row: [1] });
    const status = identityRunStatus(run, 0);
    expect(status.mismatch).toBe(1);
    expect(status.samples).toBe(1);
  });
});
