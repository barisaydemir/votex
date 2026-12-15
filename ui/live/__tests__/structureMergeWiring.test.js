/**
 * structureMergeWiring.test.js — birleşik boşluk katmanının UÇTAN UCA bağı.
 *
 * Sınanan sözleşmeler:
 *   - sahne: birleşik gövde ÖLÇÜLEN ayak izinde çizilir, seçim kimliği ÜYEDİR
 *     (panel tespit indeksiyle seçer; ikinci kimlik şeması yok),
 *   - giriş işareti YALNIZ ölçülmüş giriş varsa doğar,
 *   - liste: gövde satırı üstte, üyeler girintili; numaralar `objectRows`tan,
 *     üyeler tür sayımına GİRMEZ (çift sayım yok),
 *   - analiz çıktısı `bodies` + `mergeNote` taşır (panel kendi cümlesini kurmaz).
 */

import { describe, it, expect, afterEach } from "vitest";
import { analyzeLiveCells } from "../liveAnalysis.js";
import { liveStructuresGroup, showLiveStructures, updateLiveScene } from "../liveScene.js";
import { formatObjectCounts, formatObjectRow, objectRows } from "../../hybrid/objectSummary.js";
import { clearHybridStage, makeHybridStage, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

const cell = (gx, gy, res, magnetic = 120) => ({
  gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res, magnetic, nT: magnetic,
});
const frame = { widthM: 20, lengthM: 10 };

const DETECTIONS = [
  { type: "void", x: 0, z: 0, y: -2, widthM: 2, lengthM: 1, depth: 2, depthKnown: true, area: 12, symmetry: 0.95, symmetryAxes: { x: 0.95, y: 0.6 }, symmetryReliable: true },
  { type: "void", x: 2, z: 0, y: -2, widthM: 2, lengthM: 1, depth: 2, depthKnown: true, area: 12, symmetry: 0.95, symmetryAxes: { x: 0.95, y: 0.6 }, symmetryReliable: true },
];

const BODY = {
  merged: true, type: "void", label: "BİRLEŞİK BOŞLUK", members: [0, 1], memberCount: 2,
  x: 1, y: -2, z: 0, x0: -1, x1: 3, z0: -0.5, z1: 0.5, widthM: 4, lengthM: 1,
  shape: "grave", shapeLabel: "mezar", shapeWhy: "birleşik boşluk: 2 tespit aynı EN/BOY bandında · mezar ölçüsünde 2 × 1 m",
  shapeInBand: true, depth: 2, depthKnown: true, area: 24, symmetry: 0.95,
  unit: { longM: 2, shortM: 1, count: 2 },
  entrance: { x: 1, z: 0.46, gapM: 1.67, atDeg: 90 },
  entranceScanX: 10.3, entranceScanY: 1.7,
};

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("birleşik gövde — sahne", () => {
  it("ölçülen ayak izinde çizilir, seçim kimliği ÜYEDİR, etiket basılmaz", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const out = showLiveStructures(scene, DETECTIONS, { bodies: [BODY] });
    const group = liveStructuresGroup(scene);
    const merged = group.children.find((body) => body.userData?.merged === true && !body.userData?.entrance);
    expect(merged).toBeTruthy();
    expect(merged.userData.body).toBe(BODY);
    // Panel satırı tespit indeksiyle seçer: gövde o tespitin kimliğini taşır.
    expect(merged.userData.structure).toBe(DETECTIONS[0]);
    // Ayak izi gövdenin ölçüsüdür; konum ölçülen merkez.
    expect(merged.position.x).toBe(1);
    expect(merged.userData.live).toBe(true);
    // 2 tespit gövdesi + 1 birleşik gövde + 1 giriş işareti.
    expect(out.bodies).toBe(4);
    // ETİKET KURALI (0.4.421): seçim yokken etiket yok.
    expect(group.userData.labelsShown || 0).toBe(0);
  });

  it("bina ayak izi gövdesi TEK nesne olarak çizilir (üyeler ayrı gövde değil)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    const building = {
      ...BODY,
      label: "BİNA",
      shape: "building",
      shapeLabel: "bina",
      shapeWhy: "bina ayak izi modu: 2 düşük yapı tek gövdede · iç duvarlar üye",
      shapeInBand: false,
      entrance: null,
    };
    showLiveStructures(scene, DETECTIONS, { bodies: [building] });
    const group = liveStructuresGroup(scene);
    const merged = group.children.filter((child) => child.userData?.merged === true);
    // Gövde BİR tane; iki üye ayrı bina gövdesi çizmez.
    expect(merged).toHaveLength(1);
    expect(merged[0].userData.body).toBe(building);
    expect(merged[0].userData.structure).toBe(DETECTIONS[0]);
  });

  it("giriş ölçülmemişse işaret çizilmez (uydurma işaret yok)", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });
    showLiveStructures(scene, DETECTIONS, { bodies: [{ ...BODY, entrance: null }] });
    const group = liveStructuresGroup(scene);
    expect(group.children.some((child) => Boolean(child.userData?.entrance))).toBe(false);
  });
});

describe("birleşik gövde — liste", () => {
  it("gövde satırı üstte, üyeler girintili; numara `objectRows`tan", () => {
    const { rows } = objectRows(DETECTIONS, { bodies: [BODY] });
    expect(rows.map((row) => row.number)).toEqual(["1", "1.1", "1.2"]);
    expect(rows[0].merged).toBe(true);
    expect(rows[0].memberCount).toBe(2);
    expect(rows[1].parentBody).toBe(true);
    expect(rows[1].depth).toBe(1);
  });

  it("üyeler tür sayımına girmez (gövde bir kez sayılır)", () => {
    const { rows } = objectRows(DETECTIONS, { bodies: [BODY] });
    const counts = formatObjectCounts(rows);
    expect(counts).toContain("1 boşluk");
    expect(counts).not.toContain("2 boşluk");
  });

  it("satır metni birleşmeyi ve ÖLÇÜLEN giriş adayını yazar", () => {
    const { rows } = objectRows(DETECTIONS, { bodies: [BODY] });
    const text = formatObjectRow(rows[0], rows[0].number);
    expect(text).toContain("BİRLEŞİK BOŞLUK");
    expect(text).toContain("2 tespit");
    expect(text).toContain("mezar");
    expect(text).toContain("giriş adayı x 10.3 · y 1.7 m");
  });
});

describe("birleşik gövde — analiz çıktısı", () => {
  it("analiz `bodies` + `mergeNote` taşır (panel kendi cümlesini kurmaz)", () => {
    const result = analyzeLiveCells({ cells: [cell(0, 0, 2), cell(1, 1, 2, 80)], frame, gridRes: 2 });
    expect(Array.isArray(result.bodies)).toBe(true);
    expect(typeof result.mergeNote).toBe("string");
    expect(result.mergeNote.length).toBeGreaterThan(0);
    expect(result.text).toContain("hücre");
  });
});

describe("tespit defteri — sahne", () => {
  const firstMaterial = (object) => {
    let found = null;
    object?.traverse?.((node) => {
      if (found || !node.material) return;
      found = Array.isArray(node.material) ? node.material[0] : node.material;
    });
    return found;
  };

  it("önceki turdan korunan gövde SOLUK çizilir ve `userData.stale` taşır", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [cell(0, 0, 2)], frame, gridRes: 2 });

    showLiveStructures(scene, DETECTIONS, { bodies: [] });
    const fresh = liveStructuresGroup(scene).children[0];
    const freshOpacity = firstMaterial(fresh).opacity;
    expect(fresh.userData.stale).toBe(false);

    const staleDet = { ...DETECTIONS[0], ledger: { id: "1.1", stale: true, misses: 1 } };
    showLiveStructures(scene, [staleDet], { bodies: [] });
    const stale = liveStructuresGroup(scene).children[0];
    expect(stale.userData.stale).toBe(true);
    expect(firstMaterial(stale).opacity).toBeLessThan(freshOpacity);
  });
});
