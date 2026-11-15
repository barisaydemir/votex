import { describe, expect, it } from "vitest";
import {
  createRadarDepthLedger,
  depthCellKey,
  RADAR_DEPTH_RETRACT_PASSES,
  resetRadarDepthLedger,
  updateRadarDepthLedger,
} from "../radarDepthLedger.js";

const cell = (gx, gy, depth = 2) => ({ gx, gy, depth, magnetic: 10 + gx + gy });

describe("radarDepthLedger — derinlik hücreleri turdan tura korunur", () => {
  it("ilk tur hücreleri ekler, aynı hücre sonraki turda ÖLÇÜLEN değerle tazelenir", () => {
    const ledger = createRadarDepthLedger();
    const first = updateRadarDepthLedger(ledger, [cell(0, 0, 2), cell(1, 0, 3)]);
    expect(first.added).toBe(2);
    expect(first.cells).toHaveLength(2);
    expect(first.cells[0].radarLedger.stale).toBe(false);

    const second = updateRadarDepthLedger(ledger, [cell(0, 0, 4)]);
    expect(second.refreshed).toBe(1);
    expect(second.cells.find((c) => c.gx === 0 && c.gy === 0).depth).toBe(4);
  });

  it("taranan alan içinde ölçülmeyen hücre KORUNUR ve bayat işaretlenir", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0), cell(5, 5)]);
    const second = updateRadarDepthLedger(ledger, [cell(0, 0), cell(5, 5)]);
    expect(second.kept).toBe(0);

    // (5,5) hâlâ kapsama sınırının içinde ama ölçülmedi → eksik.
    const third = updateRadarDepthLedger(ledger, [cell(0, 0), cell(6, 6)]);
    const held = third.cells.find((c) => c.gx === 5 && c.gy === 5);
    expect(held).toBeTruthy();
    expect(held.radarLedger.stale).toBe(true);
    expect(third.kept).toBe(1);
  });

  it(`${RADAR_DEPTH_RETRACT_PASSES} tur üst üste ölçülmeyince geri çekilir`, () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0), cell(2, 2)]);
    let last = null;
    for (let i = 0; i < RADAR_DEPTH_RETRACT_PASSES; i += 1) {
      last = updateRadarDepthLedger(ledger, [cell(0, 0), cell(3, 3)]);
    }
    expect(last.cells.some((c) => c.gx === 2 && c.gy === 2)).toBe(false);
    expect(last.retracted).toBe(1);
  });

  it("kapsama sınırı DIŞINDA kalan hücre eksik sayılmaz (taranmadı)", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0), cell(50, 50)]);
    const second = updateRadarDepthLedger(ledger, [cell(0, 0), cell(1, 1)]);
    const far = second.cells.find((c) => c.gx === 50 && c.gy === 50);
    expect(far).toBeTruthy();
    expect(far.radarLedger.stale).toBe(false);
    expect(second.retracted).toBe(0);
  });

  it("boş analiz hiçbir şeyi silmez; açık sıfırlama temizler", () => {
    const ledger = createRadarDepthLedger();
    updateRadarDepthLedger(ledger, [cell(0, 0)]);
    const empty = updateRadarDepthLedger(ledger, []);
    expect(empty.cells).toHaveLength(1);
    expect(empty.retracted).toBe(0);
    resetRadarDepthLedger(ledger);
    expect(ledger.entries).toHaveLength(0);
    expect(ledger.pass).toBe(0);
  });

  it("kimlik ızgara, yoksa metre koordinatından gelir; ikisi de yoksa izlenemez", () => {
    expect(depthCellKey({ gx: 2, gy: 3 })).toBe("g:2:3");
    expect(depthCellKey({ worldX: 1.23456, worldY: 2.34567 })).toBe("w:1.235:2.346");
    expect(depthCellKey({ x: 0.5, y: 0.25 })).toBe("m:0.500:0.250");
    expect(depthCellKey({ depth: 2 })).toBe(null);
  });
});
