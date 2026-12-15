import { describe, expect, it } from "vitest";

import arrivals from "./fixtures/headingArrivals-ble.json";
import { probeMotionAlpha, PROBE_GAP_MAX_ALPHA, PROBE_GAP_SNAP_MS } from "../probeRadarView.js";

/**
 * GERÇEK DAMGALARLA ANİMASYON — BLE hattı (0.4.804).
 *
 * Fikstür gerçek `%APPDATA%\Votex\recordings\cihaz-ble-20261203-145222-957.arrivals.csv`
 * dosyasından alınmış damgalardır: BLE ritmi (medyan ~60 ms), TEKRARLI damga
 * (Δt = 0) ve KOPUK damga (6 435 ms). Amaç: animasyonun bu üç durumda da
 * hedefe yaklaşmasını, tekrarlı damgada İLERLEMEMESİNİ, kopuk damgada
 * ışınlanmamasını (α sınırlı) ve hiçbir durumda hedefi AŞMAMASINI sayıyla
 * kilitlemek. Eşikler üretimden okunur — testte ikinci sayı yazılmaz.
 */
const dtOf = (stamps) => stamps.slice(1).map((at, i) => at - stamps[i]);

describe("BLE damgaları — gerçek ritim", () => {
  it("medyan aralık BLE hızında (serial 26 ms değil)", () => {
    const dts = dtOf(arrivals.head).sort((a, b) => a - b);
    const median = dts[Math.floor(dts.length / 2)];
    expect(median).toBeGreaterThanOrEqual(30);
    expect(median).toBeLessThanOrEqual(120);
    // Hiçbir aralık 0 değil: bu dilimde tekrarlı damga yok (ayrı dilimde ölçülür).
    expect(dts.every((dt) => dt > 0)).toBe(true);
  });

  it("tekrarlı damga animasyonu İLERLETMEZ (Δt = 0 → α = 0)", () => {
    const dts = dtOf(arrivals.dupSlice);
    expect(dts).toContain(0);
    for (const dt of dts.filter((v) => v === 0)) {
      expect(probeMotionAlpha(dt, 0)).toBe(0);
    }
  });

  it("kopuk damga (> 500 ms) ışınlanmaz: α tavanda kalır", () => {
    const dts = dtOf(arrivals.dupSlice);
    const gap = Math.max(...dts);
    expect(gap).toBeGreaterThanOrEqual(arrivals.gapMs);
    expect(gap).toBeGreaterThan(PROBE_GAP_SNAP_MS);
    expect(probeMotionAlpha(gap, 0)).toBeCloseTo(PROBE_GAP_MAX_ALPHA, 6);
    expect(PROBE_GAP_MAX_ALPHA).toBeLessThan(1);
  });

  it("gerçek damga dizisinde hedefe yaklaşma tek yönlü — aşma/donma yok", () => {
    const dts = dtOf(arrivals.dupSlice);
    // Hedef 90°: her karede kalan hatanın α kadarı kapanır.
    let error = 90;
    let moved = 0;
    for (const dt of dts) {
      const alpha = probeMotionAlpha(dt, 0);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
      const step = error * alpha;
      expect(step).toBeLessThanOrEqual(error + 1e-9); // aşma yok
      error -= step;
      if (step > 0) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
    expect(error).toBeGreaterThanOrEqual(0);
    expect(error).toBeLessThan(90);
  });
});
