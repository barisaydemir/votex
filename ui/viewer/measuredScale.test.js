import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DECORATED_MODE,
  MEASURED_MODE,
  collectScaleAudit,
  decorationMode,
  decorationsEnabled,
  measuredSizeOfShape,
  setDecorationMode,
  syntheticEnabled,
  toggleDecorationMode,
} from "./measuredScale.js";
import { state } from "../app/state.js";

describe("measured / decorated drawing mode", () => {
  it("defaults to the measured mode", () => {
    state.measuredScaleMode = undefined;
    expect(decorationMode()).toBe(MEASURED_MODE);
    expect(decorationsEnabled()).toBe(false);
    expect(syntheticEnabled("metalGlow")).toBe(false);
  });

  it("honours an explicit per-record request in the measured mode", () => {
    state.measuredScaleMode = MEASURED_MODE;
    expect(syntheticEnabled("terrainNoise", true)).toBe(true);
    expect(syntheticEnabled("terrainNoise", false)).toBe(false);
  });

  it("opens every synthetic item in the decorated mode", () => {
    setDecorationMode(DECORATED_MODE);
    expect(decorationsEnabled()).toBe(true);
    expect(syntheticEnabled("metalGlow")).toBe(true);
    expect(syntheticEnabled("terrainNoise", false)).toBe(true);
  });

  it("treats unknown modes as measured and toggles both ways", () => {
    expect(setDecorationMode("nonsense")).toBe(MEASURED_MODE);
    expect(toggleDecorationMode()).toBe(DECORATED_MODE);
    expect(toggleDecorationMode()).toBe(MEASURED_MODE);
  });
});

describe("measured size extraction", () => {
  it("prefers explicit metric fields", () => {
    expect(measuredSizeOfShape({ widthM: 3, lengthM: 4, heightM: 2 })).toEqual({ x: 3, y: 2, z: 4 });
  });

  it("falls back to the measured radius pair and depth band", () => {
    expect(measuredSizeOfShape({ rx: 1.5, ry: 2, topDepthM: 1, bottomDepthM: 3 })).toEqual({
      x: 3,
      y: 2,
      z: 4,
    });
  });

  it("never returns negative sizes", () => {
    expect(measuredSizeOfShape({ widthM: -5, heightM: -1 })).toEqual({ x: 0, y: 0, z: 0 });
  });
});

function detectionBox({ id, size, role, visible = true }) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    new THREE.MeshBasicMaterial(),
  );
  mesh.position.set(50, 50, 50); // audit yalnız boyutu ölçer
  mesh.visible = visible;
  mesh.userData = {
    legacyDetectionId: id,
    legacyVisualRole: role,
    legacyShape: { widthM: 2, lengthM: 2, heightM: 2 },
  };
  return mesh;
}

describe("scale audit", () => {
  it("flags an object drawn larger than its measured size", () => {
    const group = new THREE.Group();
    group.add(detectionBox({ id: "d1", size: { x: 2, y: 2, z: 2 }, role: "shape" }));
    group.updateMatrixWorld(true);

    const { rows, worstRatio, flagCount } = collectScaleAudit(group);
    expect(worstRatio).toBeCloseTo(1, 5);
    expect(flagCount).toBe(0);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.role === "shape")).toBe(true);
  });

  it("reports the ratio and flags the excess", () => {
    const group = new THREE.Group();
    group.add(detectionBox({ id: "d2", size: { x: 2.5, y: 2, z: 2 }, role: "shape" }));
    group.updateMatrixWorld(true);

    const { rows, flagCount, worstRatio } = collectScaleAudit(group);
    const xRow = rows.find((r) => r.axis === "x");
    expect(xRow.ratio).toBeCloseTo(1.25, 5);
    expect(xRow.flagged).toBe(true);
    expect(flagCount).toBe(1);
    expect(worstRatio).toBeCloseTo(1.25, 5);
  });

  it("separates guide objects from the measured body", () => {
    const group = new THREE.Group();
    group.add(detectionBox({ id: "d3", size: { x: 2, y: 2, z: 2 }, role: "shape" }));
    group.add(detectionBox({ id: "d3", size: { x: 2.3, y: 2, z: 2 }, role: "guide" }));
    group.updateMatrixWorld(true);

    const { rows } = collectScaleAudit(group);
    const guideRow = rows.find((r) => r.role === "guide" && r.axis === "x");
    const shapeRow = rows.find((r) => r.role === "shape" && r.axis === "x");
    expect(guideRow.ratio).toBeCloseTo(1.15, 5);
    expect(guideRow.flagged).toBe(true);
    expect(shapeRow.ratio).toBeCloseTo(1, 5);
  });

  it("ignores hidden objects and returns an empty audit for a bare group", () => {
    const group = new THREE.Group();
    group.add(detectionBox({ id: "d4", size: { x: 9, y: 9, z: 9 }, role: "shape", visible: false }));
    group.updateMatrixWorld(true);
    expect(collectScaleAudit(group).rows).toEqual([]);
    expect(collectScaleAudit(null).worstRatio).toBe(1);
  });
});
