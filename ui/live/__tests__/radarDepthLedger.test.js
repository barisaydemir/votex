import { describe, expect, it } from "vitest";
import {
  createRadarDepthLedger,
  depthCellKey,
  RADAR_DEPTH_RETRACT_PASSES,
  resetRadarDepthLedger,
  updateRadarDepthLedger,
} from "../radarDepthLedger.js";

const cell = (gx, gy, depth = 2) => ({ gx, gy, depth, magnetic: 10 + gx + gy });

/** Sahne: A(0,0) · B(1,0) · C(2,0) — B'yi kapsama içinde bırakır. */
const trioSansB = () => [cell(0, 0), cell(2, 0)];

describe("radarDepthLedger — derinlik hücreleri turdan tura korunur", () => {
  it("ölçülmüş pencere 48 turdur (12'de 1.684 eko erken emekliydi)", () => {
    expect(RADAR_DEPTH_RETRACT_PASSES).toBe(48);
  });

  it("(a) aynı hücre yeniden ölçülünce GÜNCEL derinlikle tazelenir ve bayat işareti kalkar", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0, 2), cell(1, 0, 3), cell(2, 0, 4)]);
    // B ölçülmedi → bayat.
    const stale = updateRadarDepthLedger(ledger, trioSansB());
    const staleB = stale.cells.find((c) => c.gx === 1 && c.gy === 0);
    expect(staleB.radarLedger.stale).toBe(true);
    expect(staleB.depth).toBe(3);
    // B yeniden ölçüldü → yeni derinlik yazılır, bayat işareti kalkar.
    const fresh = updateRadarDepthLedger(ledger, [cell(0, 0, 2), cell(1, 0, 9), cell(2, 0, 4)]);
    const freshB = fresh.cells.find((c) => c.gx === 1 && c.gy === 0);
    expect(freshB.depth).toBe(9);
    expect(freshB.radarLedger.stale).toBe(false);
    expect(freshB.radarLedger.misses).toBe(0);
  });

  it("(b) kapsama içinde ölçülmeyen hücre 48 tura kadar KORUNUR, 49. turda düşer", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0), cell(1, 0, 3), cell(2, 0)]);
    let last = null;
    // 48 eksik tur: B hâlâ bayat olarak durur.
    for (let i = 0; i < RADAR_DEPTH_RETRACT_PASSES; i += 1) {
      last = updateRadarDepthLedger(ledger, trioSansB());
    }
    const heldB = last.cells.find((c) => c.gx === 1 && c.gy === 0);
    expect(heldB).toBeTruthy();
    expect(heldB.radarLedger.stale).toBe(true);
    expect(heldB.radarLedger.misses).toBe(RADAR_DEPTH_RETRACT_PASSES);
    expect(last.retracted).toBe(0);
    // 49. eksik tur: düşer.
    const seventh = updateRadarDepthLedger(ledger, trioSansB());
    expect(seventh.cells.some((c) => c.gx === 1 && c.gy === 0)).toBe(false);
    expect(seventh.retracted).toBe(1);
  });

  it("(c) taranan alan DIŞINDA kalan hücre hiçbir turda silinmez", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0), cell(50, 50)]);
    let last = null;
    for (let i = 0; i < 12; i += 1) {
      last = updateRadarDepthLedger(ledger, [cell(0, 0)]);
    }
    const far = last.cells.find((c) => c.gx === 50 && c.gy === 50);
    expect(far).toBeTruthy();
    expect(far.radarLedger.stale).toBe(false);
    expect(last.retracted).toBe(0);
  });

  it("(d) boş analiz hiçbir hücreyi silmez", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0), cell(1, 1)]);
    let last = null;
    for (let i = 0; i < 10; i += 1) {
      last = updateRadarDepthLedger(ledger, []);
    }
    expect(last.cells).toHaveLength(2);
    expect(last.retracted).toBe(0);
    expect(last.cells.every((c) => c.radarLedger.stale === false)).toBe(true);
  });

  it("açık sıfırlama defteri temizler; kimlik ızgara/metre koordinatından gelir", () => {
    expect(depthCellKey({ gx: 2, gy: 3 })).toBe("g:2:3");
    expect(depthCellKey({ worldX: 1.23456, worldY: 2.34567 })).toBe("w:1.235:2.346");
    expect(depthCellKey({ x: 0.5, y: 0.25 })).toBe("m:0.500:0.250");
    expect(depthCellKey({ depth: 2 })).toBe(null);
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0)]);
    resetRadarDepthLedger(ledger);
    expect(ledger.entries).toHaveLength(0);
    expect(ledger.pass).toBe(0);
  });

  it("smoothing yeni derinliği eskiye karıştırır (kareler arası sıçrama yok)", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0, 10)]);
    const next = updateRadarDepthLedger(ledger, [cell(0, 0, 20)], { smoothing: 0.35 });
    expect(next.cells[0].depth).toBeCloseTo(13.5);
    // smoothing 0 üretim varsayılanıdır: ölçülen değer doğrudan yazılır.
    const direct = updateRadarDepthLedger(ledger, [cell(0, 0, 20)]);
    expect(direct.cells[0].depth).toBe(20);
  });
});
