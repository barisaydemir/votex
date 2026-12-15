import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  LIVE_BUILDING_OUTLINE_NAME,
  LIVE_STEP_GRID_OUTLINE_NAME,
  buildBuildingOutlineGroup,
  outlineSceneSpots,
} from "../liveBuildingOutline.js";
import { planBuildingOutline } from "../buildingCorners.js";
import { planMapModel } from "../livePlanMap.js";
import {
  clearLiveStructures,
  clearStepGridOutline,
  liveBuildingOutlineGroup,
  liveStepGridOutlineGroup,
  showBuildingOutline,
  showLiveStructures,
  showStepGridOutline,
  updateLiveScene,
} from "../liveScene.js";
import {
  clearHybridStage,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

const frame = { widthM: 20, lengthM: 10 };
const origin = { x: 0, y: 0 };
// Saha merkezi (10, 5): sahne uzayında (0, 0).
const detection = (extra = {}) => ({
  type: "void",
  scanX: 10,
  scanY: 5,
  widthM: 4,
  lengthM: 4,
  ...extra,
});

describe("outlineSceneSpots", () => {
  it("saha metrelerini sahne merkezine göre çevirir", () => {
    const outline = planBuildingOutline([detection()], { cellM: 1 });
    expect(outline.ok).toBe(true);
    const spots = outlineSceneSpots(outline, { frame, origin });
    expect(spots).not.toBeNull();
    // 4 × 4 m kutu, merkez (10, 5) → sahne x −2..2, z −2..2
    const xs = spots.loop.map((p) => p.x).sort((a, b) => a - b);
    const zs = spots.loop.map((p) => p.z).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-2, 6);
    expect(xs[xs.length - 1]).toBeCloseTo(2, 6);
    expect(zs[0]).toBeCloseTo(-2, 6);
    expect(zs[zs.length - 1]).toBeCloseTo(2, 6);
    expect(spots.corners).toHaveLength(4);
    expect(spots.guides.length).toBeGreaterThan(0);
  });

  it("origin ya da çerçeve yoksa null döner (uydurma yer yok)", () => {
    const outline = planBuildingOutline([detection()], { cellM: 1 });
    expect(outlineSceneSpots(outline, { frame, origin: null })).toBeNull();
    expect(outlineSceneSpots(outline, { frame: null, origin })).toBeNull();
    expect(outlineSceneSpots(planBuildingOutline([]), { frame, origin })).toBeNull();
  });
});

describe("buildBuildingOutlineGroup", () => {
  it("duvarları, köşe halkalarını, kılavuzları ve dolguyu kurar", () => {
    const outline = planBuildingOutline([detection()], { cellM: 1 });
    const spots = outlineSceneSpots(outline, { frame, origin });
    const group = buildBuildingOutlineGroup(spots, { text: "plan" });
    expect(group).not.toBeNull();
    expect(group.name).toBe(LIVE_BUILDING_OUTLINE_NAME);
    expect(group.userData.fitExclude).toBe(true);
    expect(group.getObjectByName(`${LIVE_BUILDING_OUTLINE_NAME}-walls`)).toBeTruthy();
    expect(group.getObjectByName(`${LIVE_BUILDING_OUTLINE_NAME}-guides`)).toBeTruthy();
    expect(group.getObjectByName(`${LIVE_BUILDING_OUTLINE_NAME}-fill`)).toBeTruthy();
    const corners = group.children.filter((child) => /-corner-\d+$/.test(child.name));
    expect(corners).toHaveLength(4);
    // Plan çizgileri yüzeyin altında kalmasın: derinlik testi kapalı.
    const walls = group.getObjectByName(`${LIVE_BUILDING_OUTLINE_NAME}-walls`);
    expect(walls.material.depthTest).toBe(false);
  });

  it("boş plan için grup kurmaz", () => {
    expect(buildBuildingOutlineGroup(null)).toBeNull();
  });
});

describe("showBuildingOutline (3B sahne)", () => {
  it("ölçülen teslisten 3B plan grubunu sahneye ekler", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    const out = showBuildingOutline(scene, [detection()], {
      frame,
      origin,
      gridRes: 15,
    });
    expect(out.ok).toBe(true);
    expect(out.text).toContain("bina ayak izi planı");
    const group = liveBuildingOutlineGroup(scene);
    expect(group).toBeTruthy();
    expect(group.children.length).toBeGreaterThan(3);
  });

  it("tespit yoksa çizim yapmaz ve eski grubu kaldırır", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    showBuildingOutline(scene, [detection()], { frame, origin, gridRes: 15 });
    const out = showBuildingOutline(scene, [], { frame, origin, gridRes: 15 });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("ayak izi");
    expect(liveBuildingOutlineGroup(scene)).toBeNull();
  });

  it("sahne yoksa çizim yapmaz", () => {
    const out = showBuildingOutline(null, [detection()], { frame, origin });
    expect(out.ok).toBe(false);
    expect(out.group).toBeNull();
  });
});

describe("2B harita ↔ 3B sahne aynı geometri", () => {
  const bigFrame = { widthM: 30, lengthM: 30 };
  const bigOrigin = { x: 20, y: 20 };
  // Gerçek kaydın montaj çıktısı: 5 × 18 m koridor (sahne uzayı).
  const assembly = {
    specs: [{ componentKind: "corridor", closed: false, footprint: { x: -9.5, z: -6, widthM: 5, lengthM: 18 } }],
  };

  it("iki görünüm de aynı plan metnini ve aynı ölçüyü verir", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame: bigFrame });
    const model = planMapModel({
      cells: [], gridRes: 30, frame: bigFrame, origin: bigOrigin, detections: [], assembly,
    });
    const out = showBuildingOutline(scene, [], {
      frame: bigFrame, origin: bigOrigin, gridRes: 30, assembly,
    });
    expect(model.outline).not.toBeNull();
    expect(model.outlineText).toContain("(montaj)");
    expect(model.outlineText).toContain("5,0 × 18,0 m");
    // 2B künyesi 3B grubun metniyle BİREBİR aynı (tek kaynak).
    expect(model.outlineText).toBe(out.text);
    // Sahne çizimi de aynı ölçüde: x açıklığı 5 m, z açıklığı 18 m.
    const walls = out.group.getObjectByName(`${LIVE_BUILDING_OUTLINE_NAME}-walls`);
    const position = walls.geometry.attributes.position;
    const xs = [];
    const zs = [];
    for (let i = 0; i < position.count; i += 1) {
      xs.push(position.getX(i));
      zs.push(position.getZ(i));
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(5, 6);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(18, 6);
  });

  it("montaj varken ham iz şeridi plana girmez", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame: bigFrame });
    const track = { type: "trace", scanX: 21.5, scanY: 20.47, widthM: 3, lengthM: 30 };
    const out = showBuildingOutline(scene, [track], {
      frame: bigFrame, origin: bigOrigin, gridRes: 30, assembly,
    });
    expect(out.text).toContain("5,0 × 18,0 m");
    expect(out.text).not.toContain("3,0 × 30,0 m");
  });
});

describe("showLiveStructures → 3B plan bağlantısı", () => {
  it("gövde çizimi planı da kurar, temizlik ikisini birden kaldırır", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, {
      cells: [{ gx: 0, gy: 0, x: 0.05, y: 0.05, magnetic: 120, nT: 120 }],
      frame,
      gridRes: 15,
    });
    const out = showLiveStructures(scene, [detection()], {
      frame,
      origin,
      gridRes: 15,
    });
    expect(out.group).toBeTruthy();
    expect(liveBuildingOutlineGroup(scene)).toBeTruthy();
    clearLiveStructures(scene);
    expect(liveBuildingOutlineGroup(scene)).toBeNull();
  });

  it("ikinci plan 3B'ye ayrı adla çizilir, ana planı kaldırmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    showBuildingOutline(scene, [detection()], { frame, origin, gridRes: 15 });
    expect(liveBuildingOutlineGroup(scene)).toBeTruthy();
    const plan = {
      ok: true,
      outline: planBuildingOutline([detection()], { cellM: 0.5 }),
      frame,
      origin,
      text: "ikinci plan",
    };
    const out = showStepGridOutline(scene, plan);
    expect(out.ok).toBe(true);
    // İKİ PLAN BİRLİKTE durur; adları ayrı (temizlik ikisini karıştırmaz).
    expect(liveBuildingOutlineGroup(scene)).toBeTruthy();
    const group = liveStepGridOutlineGroup(scene);
    expect(group).toBeTruthy();
    expect(group.name).toBe(LIVE_STEP_GRID_OUTLINE_NAME);
    expect(group.userData.outlineVariant).toBe("stepgrid");
    expect(group.userData.outlineTitle).toBeTruthy();
    clearStepGridOutline(scene);
    expect(liveStepGridOutlineGroup(scene)).toBeNull();
    expect(liveBuildingOutlineGroup(scene)).toBeTruthy();
  });

  it("plan yoksa ikinci çizim kurulmaz ve sebep döner", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    const out = showStepGridOutline(scene, { ok: false, note: "adım ızgarası: satır yok (0)" });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("satır yok");
    expect(liveStepGridOutlineGroup(scene)).toBeNull();
  });

  it("ölçülemeyen çerçevede plan kurulmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame });
    const out = showLiveStructures(scene, [detection()], {
      origin,
      frame: { widthM: 0, lengthM: 0 },
    });
    expect(out.group).toBeTruthy();
    expect(out.group.userData.buildingOutline).toBe(false);
    expect(liveBuildingOutlineGroup(scene)).toBeNull();
  });
});
