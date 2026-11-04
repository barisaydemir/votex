import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  LIVE_LEADERS_NAME,
  LEADER_DEFAULT_COLOR,
  LEADER_RING_OUTER_M,
  buildStructureLeaders,
  leaderSpec,
} from "../structureLeader.js";

const room = {
  type: "chamber",
  shape: "tombRoom",
  x: 1.5,
  y: -4.2,
  z: -2,
  depth: 4.2,
  depthKnown: true,
  widthM: 2.4,
  lengthM: 2.0,
};

describe("leaderSpec", () => {
  it("ÖLÇÜLMÜŞ derinlikte yüzey noktası ve hedef yüksekliği verir", () => {
    expect(leaderSpec(room)).toEqual({ x: 1.5, z: -2, targetY: -4.2, depthM: 4.2 });
  });

  it("ölçülmemiş derinlikte çizgi ÜRETMEZ (depthKnown kapısı)", () => {
    // `depth` varsayılanı 5 taşısa bile depthKnown yoksa çizgi çizilmez.
    expect(leaderSpec({ ...room, depthKnown: false })).toBeNull();
    expect(leaderSpec({ ...room, depthKnown: undefined })).toBeNull();
    expect(leaderSpec({ ...room, depthKnown: "true" })).toBeNull();
  });

  it("sahne y'si yoksa ölçülen derinlikten hedef kurar; geçersizde null", () => {
    const spec = leaderSpec({ type: "metal", x: 0, z: 0, depth: 1.6, depthKnown: true });
    expect(spec.targetY).toBeCloseTo(-1.6, 5);
    expect(spec.depthM).toBeCloseTo(1.6, 5);

    expect(leaderSpec({ ...room, x: Number.NaN })).toBeNull();
    expect(leaderSpec({ ...room, depthKnown: true, depth: 0, y: 0 })).toBeNull();
    expect(leaderSpec(null)).toBeNull();
  });
});

describe("buildStructureLeaders", () => {
  it("her ölçülmüş tespit için çizgi + halka + nokta kurar", () => {
    const group = buildStructureLeaders([room], { colorFor: () => 0x3edc8c });
    expect(group.name).toBe(LIVE_LEADERS_NAME);
    expect(group.userData.leaders).toBe(1);
    expect(group.children).toHaveLength(3);

    const line = group.getObjectByName(`${LIVE_LEADERS_NAME}-line-1`);
    const pos = line.geometry.getAttribute("position");
    // Çizgi YÜZEYDEN başlar (Y=0) ve gövdenin derinliğinde biter.
    expect(pos.getY(0)).toBeCloseTo(0, 5);
    expect(pos.getY(1)).toBeCloseTo(-4.2, 5);
    expect(pos.getX(0)).toBeCloseTo(1.5, 5);
    expect(pos.getZ(0)).toBeCloseTo(-2, 5);
    expect(line.material.color.getHex()).toBe(0x3edc8c);
    expect(line.material.depthWrite).toBe(false);

    const ring = group.getObjectByName(`${LIVE_LEADERS_NAME}-ring-1`);
    expect(ring.position.y).toBeGreaterThan(0);
    expect(ring.rotation.x).toBeCloseTo(-Math.PI / 2, 5);
    // Halka yere yatık: dış çap ölçülebilir bir işaret.
    expect(ring.geometry.parameters.outerRadius).toBeCloseTo(LEADER_RING_OUTER_M, 5);

    const dot = group.getObjectByName(`${LIVE_LEADERS_NAME}-dot-1`);
    expect(dot).toBeTruthy();
    expect(dot.position.y).toBeCloseTo(ring.position.y, 5);
  });

  it("ölçülmemiş tespiti atlar, sayaçta söyler (uydurma çizgi yok)", () => {
    const unknown = { type: "metal", x: 0, y: -1, z: 0, depth: 5, depthKnown: false };
    const group = buildStructureLeaders([room, unknown]);
    expect(group.userData.leaders).toBe(1);
    expect(group.userData.skipped).toBe(1);
    expect(group.children).toHaveLength(3);
  });

  it("renk verilmezse varsayılan işaret rengi; boş liste boş grup", () => {
    const [line] = buildStructureLeaders([room]).children;
    expect(line.material.color.getHex()).toBe(LEADER_DEFAULT_COLOR);

    const empty = buildStructureLeaders();
    expect(empty.children).toHaveLength(0);
    expect(empty).toBeInstanceOf(THREE.Group);
  });
});
