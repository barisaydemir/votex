/**
 * verticalColumn.test.js — DİKEY METAL KAPISI: aynı derinlikte komşu.
 *
 * Sınanan sözleşme:
 *  - Dikey iddia ÖLÇÜLEN komşuluk ister: aynı derinlikte (±0,5 m) kompakt
 *    metal komşu 5 m içinde yoksa dikey gövde çizilmez.
 *  - Kapı tespit SİLMEZ: sayı değişmez, tespit metal olarak kalır.
 *  - Derinliği ölçülmemiş aday komşuluk kuramaz (kanıtsız iddia yok).
 */

import { describe, expect, it } from "vitest";

import {
  VERTICAL_PEER_RADIUS_M,
  applyVerticalPeers,
  depthPeerCount,
  isVerticalCandidate,
  verticalPeerDepthTolM,
} from "../verticalColumn.js";
import { formatObjectCounts, objectRow } from "../objectSummary.js";

const metal = (extra = {}) => ({
  type: "metal",
  shape: "column",
  vertical: true,
  widthM: 1,
  lengthM: 1,
  x: 0,
  z: 0,
  depth: 8,
  depthKnown: true,
  shapeWhy: "dikey metal",
  ...extra,
});

describe("depthPeerCount — aynı derinlikte komşu", () => {
  it("aynı derinlikte yakın metal komşu sayılır", () => {
    const a = metal({ x: 0, z: 0 });
    const b = metal({ x: 3, z: 0 });
    expect(depthPeerCount(a, [a, b])).toBe(1);
  });

  it("5 m'den uzak komşu sayılmaz", () => {
    const a = metal({ x: 0, z: 0 });
    const b = metal({ x: 0, z: VERTICAL_PEER_RADIUS_M + 1 });
    expect(depthPeerCount(a, [a, b])).toBe(0);
  });

  it("derinlik farkı toleransı aşınca komşu sayılmaz", () => {
    const tol = verticalPeerDepthTolM();
    const a = metal({ x: 0, z: 0 });
    const near = metal({ x: 2, z: 0, depth: 8 + tol - 0.01 });
    const far = metal({ x: 2, z: 0, depth: 8 + tol + 0.4 });
    expect(depthPeerCount(a, [a, near])).toBe(1);
    expect(depthPeerCount(a, [a, far])).toBe(0);
  });

  it("derinliği ölçülmemiş aday komşu kuramaz", () => {
    const a = metal({ depthKnown: false });
    const b = metal({ x: 1, z: 1 });
    expect(depthPeerCount(a, [a, b])).toBe(0);
  });

  it("metal olmayan komşu sayılmaz", () => {
    const a = metal();
    const b = metal({ type: "void", x: 1 });
    expect(depthPeerCount(a, [a, b])).toBe(0);
  });
});

describe("applyVerticalPeers — kapı", () => {
  it("komşusuz aday DÜŞER: metal kalır, tespit sayısı değişmez, gerekçe yazılır", () => {
    const lonely = metal({ x: 20, z: 20 });
    const list = applyVerticalPeers([lonely]);
    expect(list.length).toBe(1);
    expect(lonely.vertical).toBe(false);
    expect(lonely.shape).toBe("metal");
    expect(lonely.shapeWhy).toContain("dikey sayılmadı");
    expect(lonely.verticalPeers).toBe(0);
  });

  it("komşulu aday KALIR", () => {
    const a = metal({ x: 0, z: 0 });
    const b = metal({ x: 3, z: 0 });
    applyVerticalPeers([a, b]);
    expect(a.vertical).toBe(true);
    expect(b.vertical).toBe(true);
    expect(a.verticalPeers).toBe(1);
  });

  it("dikey olmayan tespitlere dokunmaz", () => {
    const tunnel = { type: "tunnel", shape: "tunnel", vertical: false };
    const list = applyVerticalPeers([tunnel]);
    expect(list[0]).toBe(tunnel);
    expect(tunnel.shape).toBe("tunnel");
  });

  it("sayaç düşen adayı dikey metal saymaz", () => {
    const lonely = metal({ x: 20, z: 20 });
    const plain = { type: "metal", widthM: 4, lengthM: 1, x: 0, z: 0, depth: 3, depthKnown: true };
    applyVerticalPeers([lonely]);
    const rows = [objectRow(lonely, 0), objectRow(plain, 1)];
    expect(formatObjectCounts(rows)).toBe("2 metal");
    expect(isVerticalCandidate(lonely)).toBe(false);
  });
});
