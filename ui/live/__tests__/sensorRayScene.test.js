import { describe, it, expect, afterEach } from "vitest";
import { SENSOR_RAY_NAME, sensorRayModel } from "../sensorRay.js";
import {
  PROBE_VIEW_MODES,
  clearLiveStructures,
  liveSceneGroup,
  liveSensorTipM,
  showLiveStructures,
  showSensorRay,
  updateLiveScene,
} from "../liveScene.js";
import {
  clearHybridStage,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

/** hücre (görüntü/dataGrid sözleşmesi: merkez (gx+0.5)/res). */
const cell = (gx, gy, res, magnetic = 120) => ({
  gx,
  gy,
  x: (gx + 0.5) / res,
  y: (gy + 0.5) / res,
  magnetic,
  nT: magnetic,
});

const frame = { widthM: 20, lengthM: 10 };

/** Radar kipinde sahne + prob kur (uç ölçülebilsin). */
function radarScene() {
  const { scene } = makeHybridStage();
  updateLiveScene(scene, {
    cells: [cell(0, 0, 2)],
    frame,
    gridRes: 2,
    viewMode: PROBE_VIEW_MODES.PROBE_RADAR,
  });
  return scene;
}

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("sensör ucu ışını — canlı sahnede kurulum/temizlik", () => {
  it("prob kurulunca sensör ucu ölçülür; ışın çizilir ve metre taşır", () => {
    const scene = radarScene();
    const tip = liveSensorTipM(scene);
    expect(tip).not.toBeNull();
    const model = showSensorRay(scene, {
      probe: tip,
      target: { x: tip.x, y: tip.y, z: tip.z - 2 },
    });
    expect(model.ok).toBe(true);
    expect(model.lengthM).toBeCloseTo(2, 1);
    expect(model.text).toContain("cihaz–obje 2 m");
    const group = liveSceneGroup(scene)?.getObjectByName(SENSOR_RAY_NAME);
    expect(group).toBeTruthy();
    expect(group.children.length).toBeGreaterThan(0);
    expect(group.userData.lengthM).toBeCloseTo(2, 1);
    // Metin de grupta: saha ölçümü etiketi tuvalden okumak zorunda kalmasın.
    expect(group.userData.text).toContain("cihaz–obje 2 m");
  });

  it("hedef yoksa ışın ÇİZİLMEZ (hayalet çizgi kalmaz)", () => {
    const scene = radarScene();
    const model = showSensorRay(scene, { probe: liveSensorTipM(scene), target: null });
    expect(model.ok).toBe(false);
    expect(model.reason).toContain("hedef");
    expect(liveSceneGroup(scene)?.getObjectByName(SENSOR_RAY_NAME)).toBeUndefined();
  });

  it("ızgara kipinde sensör ucu ölçülmez (prob sahnede yok)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    expect(liveSensorTipM(scene)).toBeNull();
  });

  it("gövde temizliği ışını da kaldırır (yarım kalan çizgi yok)", () => {
    const scene = radarScene();
    const tip = liveSensorTipM(scene);
    showSensorRay(scene, { probe: tip, target: { x: tip.x, y: tip.y, z: tip.z - 2 } });
    expect(liveSceneGroup(scene)?.getObjectByName(SENSOR_RAY_NAME)).toBeTruthy();
    clearLiveStructures(scene);
    expect(liveSceneGroup(scene)?.getObjectByName(SENSOR_RAY_NAME)).toBeUndefined();
  });

  it("model yoklukta sayı uydurmaz (aynı sözleşme)", () => {
    expect(sensorRayModel({ probe: null, target: null }).lengthM).toBeNull();
    expect(showLiveStructures).toBeTypeOf("function");
  });
});
