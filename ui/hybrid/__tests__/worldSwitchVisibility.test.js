/**
 * worldSwitchVisibility.test.js — 3B harita dünyası değişince ne görünür kalıyor?
 *
 * Ölçülen soru (operatör): "harita başka olduğu halde aynı yapılar kalıyor".
 * Bu test GERÇEK panel yolunu (`setHybridWorld`) ve katman kuralını birlikte
 * koşar: hibrit sahnesi, işaretler ve ipuçları başka bir dünyada GÖRÜNMEZ
 * olmalı; yalnız o dünyanın katmanı görünür.
 */
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { state } from "../../app/state.js";
import { layerVisibleInWorld } from "../../app/worldLayers.js";
import {
  clearHybridStage,
  installDomStubs,
  makeHybridStage,
  preloadUnifiedPanel,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

let panel = null;
let savedWorld = null;
const noteNode = { textContent: "" };

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
// Ray'ın "sekme değişti" dalı iki ağır chunk'ı (`stageDepthFocus`, `liveBodyPick`)
// dinamik import eder; hook içinde await edilirse süresi hookTimeout'a sayılır
// (ölçüldü: 20 yakıcı, H=50'de `setModule` 71 → 3 ms). Bu yüzden ikisi de COLLECT'te
// çözülür ve `setModule` önbellekten okur.
const [panelModule, , , railModule] = await Promise.all([
  preloadUnifiedPanel(),
  import("../../ui/stageDepthFocus.js"),
  import("../../live/liveBodyPick.js"),
  import("../../modules/rail.js"),
]);

beforeEach(async () => {
  installDomStubs();
  // Ray `document.body.dataset` damgası ister (sekme kimliği); dünya notu
  // yuvası `#unified-world-note` yazılabilir olmalı.
  const baseDocument = globalThis.document;
  const baseGetById = baseDocument.getElementById;
  noteNode.textContent = "";
  globalThis.document = {
    ...baseDocument,
    body: { dataset: {} },
    documentElement: { dataset: {} },
    getElementById: (id) => (id === "unified-world-note" ? noteNode : baseGetById(id)),
  };
  savedWorld = state.hybridWorld;
  makeHybridStage({ width: 800, height: 500 });
  panel = panel || (await panelModule);
  // Katman görünürlüğü AKTİF sekmeye göre çözülür (`worldForModule`): "HİBRİT"
  // sekmesinde olmak için rayın kendi yolundan geçilir (ray collect'te yüklendi).
  await railModule.setModule("hybrid");

  const hybridScene = new THREE.Group();
  hybridScene.name = "unifiedScene";
  hybridScene.userData.votexLayer = "hybrid";
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  hybridScene.add(body);
  state.scene.add(hybridScene);

  const dtaGroup = new THREE.Group();
  dtaGroup.userData.votexLayer = "dta";
  dtaGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
  state.scene.add(dtaGroup);
});

afterEach(() => {
  state.hybridWorld = savedWorld;
  clearHybridStage();
  restoreDomStubs();
});

describe("3B harita dünyası — yapılar dünya değişimini izler", () => {
  it("CSV/ELIC dünyasına geçince hibrit sahnesi gizlenir, o dünyanın katmanı açılır", () => {
    const group = state.scene.getObjectByName("unifiedScene");
    const dta = state.scene.children.find((c) => c.userData?.votexLayer === "dta");

    panel.setHybridWorld("hybrid", { frame: false });
    expect(group.visible).toBe(true);
    expect(dta.visible).toBe(false);

    panel.setHybridWorld("csv", { frame: false });
    expect(group.visible).toBe(false);
    expect(dta.visible).toBe(false);

    panel.setHybridWorld("elic", { frame: false });
    expect(group.visible).toBe(false);
    expect(dta.visible).toBe(true);

    panel.setHybridWorld("hybrid", { frame: false });
    expect(group.visible).toBe(true);
    expect(dta.visible).toBe(false);
  });

  it("başka dünyadayken not, liste/2D haritanın HİBRİT analizine ait olduğunu söyler", () => {
    panel.setHybridWorld("csv", { frame: false });
    expect(noteNode.textContent).toContain("CSV VERİ");
    expect(noteNode.textContent).toContain("HİBRİT analizine aittir");
    // HİBRİT dünyasında böyle bir kapsam uyarısı YOK (liste zaten bu dünyanın).
    panel.setHybridWorld("hybrid", { frame: false });
    expect(noteNode.textContent).not.toContain("HİBRİT analizine aittir");
  });

  it("katman kuralı sahnedeki HER düğümü kapsar (iç içe yapılar dahil)", () => {
    // Kovalar `unifiedScene` İÇİNDEDİR ve etiket taşımaz; görünürlük kökten
    // miras alınır — kural iç içe düğümlerde ayrıca yazılmaz.
    expect(layerVisibleInWorld("hybrid", "hybrid")).toBe(true);
    expect(layerVisibleInWorld("hybrid", "csv")).toBe(false);
    expect(layerVisibleInWorld("dta", "elic")).toBe(true);
    expect(layerVisibleInWorld("dta", "hybrid")).toBe(false);
  });
});
