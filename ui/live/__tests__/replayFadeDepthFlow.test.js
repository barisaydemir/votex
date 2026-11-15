/**
 * replayFadeDepthFlow.test.js — OYNATMA'da solma + kareler arası derinlik.
 *
 * Bağımsız akış: gerçek kayıt gibi KARE KARE büyüyen bir tarama sahası
 * üretilir (Gauss tepe + gürültüsüz arka plan) ve ÜRETİM zinciri koşar:
 * `analyzeLiveCells` → tespit defteri → `showLiveStructures` ve
 * `updateRadarDepthLedger`. Test, üretim eşik/derinlik/defter formülünü
 * KOPYALAMAZ; yalnız ölçülen çıktıyı okur.
 *
 * Kilitlenen sözleşmeler:
 *  - hedef bir karede yeniden bulunmazsa HEMEN düşmez: soluklaşır, 11 kare
 *    görünür kalır, 12. eksik karede tek tek geri çekilir;
 *  - 6 → 5 gibi düşüşün sebebi defter emekliliğidir (misses = 12), rastgele
 *    bir eşik/kırpma değil;
 *  - aynı hedefin derinliği kareler arasında sabit kalmaz; zayıflayan sinyal
 *    daha derin okunur ve radar defteri yumuşatarak taşır.
 */

import { afterEach, describe, expect, it } from "vitest";
import { analyzeLiveCells } from "../liveAnalysis.js";
import {
  REPLAY_LEDGER_RETRACT_PASSES,
  createDetectionLedger,
} from "../liveDetectionLedger.js";
import {
  createRadarDepthLedger,
  depthCellKey,
  updateRadarDepthLedger,
} from "../radarDepthLedger.js";
import { liveStructuresGroup, showLiveStructures, updateLiveScene } from "../liveScene.js";
import { depthCellsFromAnalysis } from "../../viewer/voxelDepthCloud.js";
import { clearHybridStage, makeHybridStage, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

const FRAME = { widthM: 28, lengthM: 18 };
const RES = 56;

/** Gerçek kayıttaki gibi altı ayrı hedef; işaretler dönüşümlü (birleşmesin). */
const TARGETS = [
  { x: -10, z: -5, sign: -1 },
  { x: -4, z: -5, sign: 1 },
  { x: 2, z: -5, sign: -1 },
  { x: 8, z: -5, sign: 1 },
  { x: -7, z: 5, sign: -1 },
  { x: -1, z: 5, sign: 1 },
];

/** Kare akışı: her hücre = ölçülen manyetik alan (gürültüsüz Gauss sahnesi). */
function frameCells(scales = TARGETS.map(() => 1)) {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) {
      const mx = ((gx + 0.5) / RES) * FRAME.widthM - FRAME.widthM / 2;
      const mz = ((gy + 0.5) / RES) * FRAME.lengthM - FRAME.lengthM / 2;
      let value = 0;
      TARGETS.forEach((target, i) => {
        value += (900 * target.sign * scales[i])
          * Math.exp(-(((mx - target.x) ** 2) + ((mz - target.z) ** 2)) / (2 * 0.7 ** 2));
      });
      cells.push({
        gx,
        gy,
        x: (gx + 0.5) / RES,
        y: (gy + 0.5) / RES,
        magnetic: value,
        nT: value,
      });
    }
  }
  return cells;
}

function nearest(list, x, z) {
  let best = null;
  for (const item of list) {
    const distance = Math.hypot(Number(item.x) - x, Number(item.z) - z);
    if (!best || distance < best.distance) best = { item, distance };
  }
  return best?.item ?? null;
}

function firstMaterial(object) {
  let found = null;
  object?.traverse?.((node) => {
    if (found || !node.material) return;
    found = Array.isArray(node.material) ? node.material[0] : node.material;
  });
  return found;
}

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("replay — kademeli solma ve 6 → 5 düşüşünün sebebi", () => {
  it("hedef 11 kare soluk kalır, 12. eksik karede TEK TEK geri çekilir", () => {
    const ledger = createDetectionLedger();
    const counts = [];
    const misses = [];
    const staleOpacities = [];
    let freshOpacity = null;
    const { scene } = makeHybridStage();

    for (let pass = 1; pass <= REPLAY_LEDGER_RETRACT_PASSES + 3; pass += 1) {
      // 1. kare: altı hedef. Sonraki karelerde son hedef kaybolur; diğer beşi
      // yeniden ölçülür (gerçek kayıtta ızgara kayması/karartma gibi).
      const scales = TARGETS.map((_, i) => (pass > 1 && i === TARGETS.length - 1 ? 0 : 1));
      const before = new Set(ledger.entries);
      const result = analyzeLiveCells({
        cells: frameCells(scales),
        frame: FRAME,
        gridRes: RES,
        ledger,
        ledgerRetractPasses: REPLAY_LEDGER_RETRACT_PASSES,
      });
      counts.push(result.detections.length);

      const lostTarget = TARGETS[TARGETS.length - 1];
      const tracked = nearest(result.detections, lostTarget.x, lostTarget.z);
      // Emeklilikten sonra en yakın tespit BAŞKA hedeftir; onu "kayıp hedef"
      // diye okumayız (yalnız aynı konumdaki satır solma kanıtıdır).
      const stillLost = tracked
        && Math.hypot(Number(tracked.x) - lostTarget.x, Number(tracked.z) - lostTarget.z) < 1;
      if (pass > 1 && stillLost) {
        expect(tracked.ledger.stale).toBe(true);
        misses.push(tracked.ledger.misses);
      }

      // Her düşüş yalnız defter emekliliğidir: kaybolan satırın 12 turu dolmuş.
      if (pass > 1) {
        const retired = [...before].filter((entry) => !ledger.entries.includes(entry));
        if (result.detections.length < counts[counts.length - 2]) {
          expect(retired).toHaveLength(1);
          expect(retired[0].misses).toBe(REPLAY_LEDGER_RETRACT_PASSES);
        }
      }

      // Sahne her karede ÜRETİM çizimiyle kurulur; opaklık doğrudan okunur.
      updateLiveScene(scene, { cells: frameCells(scales), frame: FRAME, gridRes: RES });
      showLiveStructures(scene, result.detections, { bodies: result.bodies });
      const group = liveStructuresGroup(scene);
      const body = group.children.find((item) => item.userData?.structure === tracked);
      const opacity = firstMaterial(body)?.opacity ?? null;
      if (pass === 1) freshOpacity = opacity;
      else if (stillLost) {
        expect(body?.userData?.stale).toBe(true);
        staleOpacities.push(opacity);
      }
    }

    // Kademeli solma: aynı hedef sahnede KALIR, opaklığı her karede düşer.
    expect(freshOpacity).toBeGreaterThan(0);
    expect(staleOpacities).toHaveLength(REPLAY_LEDGER_RETRACT_PASSES - 1);
    expect(staleOpacities[0]).toBeLessThan(freshOpacity);
    staleOpacities.slice(1).forEach((opacity, i) => {
      expect(opacity).toBeLessThan(staleOpacities[i]);
    });
    expect(staleOpacities.at(-1)).toBeGreaterThan(0);
    // 11 kare boyunca yaşlanır; sayaç 1..11 (kademeli), 12. eksikte emekli.
    expect(misses).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    // 1 tam kare + 11 eksik kare = 6 hedef; 12. eksik karede 5.
    expect(counts.slice(0, REPLAY_LEDGER_RETRACT_PASSES).every((n) => n === 6)).toBe(true);
    expect(counts.slice(REPLAY_LEDGER_RETRACT_PASSES).every((n) => n === 5)).toBe(true);
    expect(counts.filter((n, i) => i > 0 && n < counts[i - 1])).toHaveLength(1);
  });
});

describe("replay — derinlik kareler arasında sabit kalmaz", () => {
  it("zayıflayan hedef daha derin okunur; radar defteri yumuşak taşır", () => {
    const ledger = createDetectionLedger();
    const radar = createRadarDepthLedger();
    const factors = [1, 0.9, 0.8, 0.7, 0.6, 0.55];
    const detectionsDepth = [];
    const radarDepth = [];
    let radarKey = null;

    for (const factor of factors) {
      const scales = TARGETS.map((_, i) => (i === 0 ? factor : 1));
      const result = analyzeLiveCells({
        cells: frameCells(scales),
        frame: FRAME,
        gridRes: RES,
        ledger,
        ledgerRetractPasses: REPLAY_LEDGER_RETRACT_PASSES,
      });
      const target = nearest(result.detections, TARGETS[0].x, TARGETS[0].z);
      expect(target).toBeTruthy();
      expect(target.depthKnown).toBe(true);
      detectionsDepth.push(Number(target.depth));

      const tracked = updateRadarDepthLedger(radar, depthCellsFromAnalysis(result), { smoothing: 0.35 });
      if (!radarKey) {
        const nearestCell = nearest(
          tracked.cells.map((cell) => ({ ...cell, x: cell.gx, z: cell.gy })),
          Math.round(((TARGETS[0].x + FRAME.widthM / 2) / FRAME.widthM) * RES),
          Math.round(((TARGETS[0].z + FRAME.lengthM / 2) / FRAME.lengthM) * RES),
        );
        radarKey = depthCellKey(nearestCell);
      }
      const radarCell = tracked.cells.find((cell) => depthCellKey(cell) === radarKey);
      expect(radarCell).toBeTruthy();
      radarDepth.push(Number(radarCell.depth));
    }

    // Aynı hedefin derinliği altı karede tek bir sayıya çakılı değil.
    expect(new Set(detectionsDepth.map((d) => d.toFixed(3))).size).toBeGreaterThanOrEqual(4);
    expect(detectionsDepth.at(-1)).toBeGreaterThan(detectionsDepth[0]);
    expect(Math.max(...detectionsDepth) - Math.min(...detectionsDepth)).toBeGreaterThan(0.1);
    // Radar katmanı da her karede değişir (EMA) ve ölçülen yöne yaklaşır.
    expect(new Set(radarDepth.map((d) => d.toFixed(3))).size).toBeGreaterThanOrEqual(4);
    expect(radarDepth.at(-1)).toBeGreaterThan(radarDepth[0]);
    expect(radarDepth.every((d) => Number.isFinite(d) && d > 0)).toBe(true);
  });
});