/**
 * liveAssemblyWiring.test.js — MONTAJIN CANLI ZİNCİRE BAĞI (uçtan uca).
 *
 * Sınanan:
 *  - `analyzeLiveCells` sentetik 4 duvarlı odada TAM 1 kapalı bileşen üretir,
 *  - künye satırı sayıyı yazar (panel kendi cümlesini kurmaz),
 *  - sahne gövdesi montajdan çıkar: kapalı prizma + tavan ölçülmedi,
 *  - kapalı bileşenin İÇİNDEKİ ham tespit gövdesi ikinci kez çizilmez.
 */

import { afterEach, describe, expect, it } from "vitest";

import { analyzeLiveCells } from "../liveAnalysis.js";
import { liveStructuresGroup, showLiveStructures, updateLiveScene } from "../liveScene.js";
import { clearHybridStage, makeHybridStage, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";
import { ROOM_FRAME, ROOM_RES, roomCells, roomDepthGrid } from "../../hybrid/__tests__/helpers/roomGrid.js";

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("canlı montaj — analiz → künye → sahne", () => {
  const result = analyzeLiveCells({
    cells: roomCells(),
    frame: ROOM_FRAME,
    gridRes: ROOM_RES,
    sensitivity: 50,
  });

  it("analiz TAM 1 kapalı bileşen üretir", () => {
    expect(result.assembly).toBeTruthy();
    expect(result.assembly.counts.closed).toBe(1);
    expect(result.assembly.partCounts.walls).toBe(4);
    expect(result.assembly.specs.length).toBeGreaterThan(0);
    // Derinlik ızgarası verilmedi: kapalı hacim kurulmaz, plan halkası kalır.
    expect(result.assembly.depthKnown).toBeUndefined();
  });

  it("künye satırı kapalı bileşen sayısını yazar", () => {
    expect(result.text).toContain("1 kapalı bileşen");
  });

  it("sahne gövdesi montajdan çıkar ve kapalı prizma işaretlidir", () => {
    const { scene } = makeHybridStage();
    // Sahne konağı canlı katmanla kurulur (gerçek akış: yüzey → gövdeler).
    updateLiveScene(scene, { cells: roomCells(), frame: ROOM_FRAME, gridRes: ROOM_RES });
    const out = showLiveStructures(scene, result.detections, { assembly: result.assembly });
    const group = liveStructuresGroup(scene);
    const assembled = group.children.filter((child) => child.userData?.assembled === true);
    expect(assembled.length).toBe(result.assembly.specs.length);
    const room = assembled.find((child) => child.userData.componentKind === "room");
    expect(room).toBeTruthy();
    // Analiz derinlik ızgarası üretir: taban ÖLÇÜLÜ, tavan değil.
    expect(room.userData.closedPrism).toBe(true);
    expect(room.userData.ceilingMeasured).toBe(false);
    expect(room.children.some((child) => child.name === "assembledBody-floor")).toBe(true);
    expect(out.assembly.closed).toBe(1);
  });

  it("kapalı odanın içindeki ham tespit gövdesi ÇİZİLMEZ (çift çizim yok)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: roomCells(), frame: ROOM_FRAME, gridRes: ROOM_RES });
    const inside = {
      type: "metal", x: 0, z: 0, y: -2, widthM: 1, lengthM: 1,
      depth: 2, depthKnown: true, shape: "metal",
    };
    showLiveStructures(scene, [inside], { assembly: result.assembly });
    const group = liveStructuresGroup(scene);
    expect(group.children.some((child) => child.userData?.structure === inside)).toBe(false);
  });
});
