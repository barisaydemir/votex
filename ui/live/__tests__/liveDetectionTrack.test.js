/**
 * liveDetectionTrack.test.js — iz katmanının süreklilik sözleşmesi.
 *
 * Kilitlenenler:
 *   - yeni tespit ilk karede görünür ama `tentative`; ikinci turda `confirmed`,
 *   - tek karelik gürültü hedefi düşürmez, kendi izi en az `minVisiblePasses`
 *     tur sönerek görünür kalır (tek karede silinme yok),
 *   - küçük konum kayması + değişen genlik AYNI iz kimliğini korur,
 *   - kutup (metal ↔ boşluk) ayrı izdir,
 *   - eksik turda güven düşer, `coasting` olur; pencere dolunca iz düşer.
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  TRACK_CONFIRM_HITS,
  TRACK_RETRACT_PASSES,
  createDetectionTracker,
  updateDetectionTracker,
} from "../liveDetectionTrack.js";
import { liveStructuresGroup, showLiveStructures, updateLiveScene } from "../liveScene.js";
import {
  clearHybridStage,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

const FRAME = { widthM: 10, lengthM: 10 };
const GRID = 40; // hücre 0,25 m

const detAt = (x, z, { magnetic = 900, type = "metal", sign = 1 } = {}) => ({
  type,
  sign,
  x,
  z,
  y: -2,
  widthM: 2,
  lengthM: 1,
  depth: 2,
  depthKnown: true,
  magnetic,
});

const cellsAt = (mx, mz, count = 9) => {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      x: 0.5 + (mx + ((i % 3) - 1) * 0.25) / FRAME.widthM,
      y: 0.5 + (mz + (Math.floor(i / 3) - 1) * 0.25) / FRAME.lengthM,
    });
  }
  return out;
};

const run = (tracker, detections, cells = cellsAt(0, 0), options = {}) => updateDetectionTracker(
  tracker,
  detections,
  { frame: FRAME, gridRes: GRID, cells, ...options },
);

afterEach(() => {
  clearHybridStage();
  restoreDomStubs();
});

describe("iz katmanı — onay ve süreklilik", () => {
  it("ilk kare tentative, ikinci kare confirmed; kimlik korunur", () => {
    const tracker = createDetectionTracker();
    const first = run(tracker, [detAt(0, 0)]);
    expect(first.detections).toHaveLength(1);
    expect(first.detections[0].tracking.state).toBe("tentative");
    expect(first.detections[0].tracking.confirmed).toBe(false);
    expect(first.detections[0].tracking.confidence).toBeLessThan(1);
    const id = first.detections[0].tracking.id;

    const second = run(tracker, [detAt(0.1, 0)]);
    expect(second.detections).toHaveLength(1);
    expect(second.detections[0].tracking.id).toBe(id);
    expect(second.detections[0].tracking.confirmed).toBe(true);
    expect(second.detections[0].tracking.state).toBe("confirmed");
    expect(second.detections[0].tracking.age).toBe(2);
    expect(second.detections[0].tracking.confidence).toBe(1);
    expect(TRACK_CONFIRM_HITS).toBe(2);
  });

  it("tek karelik gürültü hedefi düşürmez; gürültü izi sönerek kaybolur", () => {
    const tracker = createDetectionTracker();
    run(tracker, [detAt(0, 0)]);
    run(tracker, [detAt(0, 0)]);
    const targetId = tracker.tracks[0].id;

    // Üçüncü tur: hedef + uzakta tek karelik sıçrama.
    const noisy = run(tracker, [detAt(0.05, 0), detAt(4, 4, { magnetic: 300 })]);
    expect(noisy.detections).toHaveLength(2);
    const target = noisy.detections.find((det) => det.tracking.id === targetId);
    expect(target.tracking.confirmed).toBe(true);
    const noiseId = noisy.detections.find((det) => det.tracking.id !== targetId).tracking.id;
    expect(noisy.detections.find((det) => det.tracking.id === noiseId).tracking.confirmed).toBe(false);

    // Gürültü bir daha ölçülmez: hemen silinmez, sönerek görünür kalır.
    const afterOne = run(tracker, [detAt(0.05, 0)], [...cellsAt(0, 0), ...cellsAt(4, 4)]);
    expect(afterOne.detections.some((det) => det.tracking.id === noiseId)).toBe(true);
    const noise = afterOne.detections.find((det) => det.tracking.id === noiseId);
    expect(noise.tracking.state).toBe("coasting");
    expect(noise.tracking.misses).toBe(1);
    expect(noise.tracking.confidence).toBeLessThan(1);
    // Hedef kimliği değişmedi.
    expect(afterOne.detections.some((det) => det.tracking.id === targetId && det.tracking.confirmed)).toBe(true);
  });

  it("kaybolan hedef birkaç tur söner, sonra tek tek düşer (tek karede silinmez)", () => {
    const tracker = createDetectionTracker();
    run(tracker, [detAt(0, 0)]);
    run(tracker, [detAt(0, 0)]);
    const id = tracker.tracks[0].id;
    const confidences = [];
    for (let miss = 1; miss < TRACK_RETRACT_PASSES; miss += 1) {
      const out = run(tracker, []);
      const found = out.detections.find((det) => det.tracking.id === id);
      expect(found, `${miss}. eksik turda iz görünür`).toBeTruthy();
      expect(found.tracking.state).toBe("coasting");
      confidences.push(found.tracking.confidence);
    }
    expect(confidences[0]).toBeLessThan(1);
    confidences.slice(1).forEach((value, i) => expect(value).toBeLessThan(confidences[i]));
    const gone = run(tracker, []);
    expect(gone.detections).toHaveLength(0);
    expect(gone.dropped).toBe(1);
  });

  it("küçük konum kayması aynı izi korur; kutup değişimi ayrı iz açar", () => {
    const tracker = createDetectionTracker();
    const first = run(tracker, [detAt(0, 0)]);
    const id = first.detections[0].tracking.id;

    // 0,45 m kayma + genlik değişimi: 3 hücre yarıçapı içinde, aynı iz.
    const shifted = run(tracker, [detAt(0.45, 0.1, { magnetic: 500 })]);
    expect(shifted.detections).toHaveLength(1);
    expect(shifted.detections[0].tracking.id).toBe(id);
    expect(shifted.added).toBe(0);

    // Aynı yerde zıt kutup: metal izi boşluk izine dönüşmez.
    const opposite = run(tracker, [detAt(0.45, 0.1, { type: "void", sign: -1, magnetic: -500 })]);
    expect(opposite.detections).toHaveLength(2);
    expect(opposite.detections.some((det) => det.tracking.id === id)).toBe(true);
    expect(opposite.added).toBe(1);
  });

  it("render katmanı iz kimliği/yaş/güven taşır; tentative iz daha saydamdır", () => {
    const { scene } = makeHybridStage();
    updateLiveScene(scene, { cells: [], frame: FRAME, gridRes: GRID });
    const tentative = {
      ...detAt(0, 0),
      tracking: { id: "t1", age: 1, hits: 1, misses: 0, confidence: 0.5, state: "tentative", confirmed: false },
    };
    const confirmed = {
      ...detAt(3, 0),
      tracking: { id: "t2", age: 3, hits: 3, misses: 0, confidence: 1, state: "confirmed", confirmed: true },
    };
    showLiveStructures(scene, [tentative, confirmed]);
    const group = liveStructuresGroup(scene);
    const bodyOf = (det) => group.children.find((body) => body.userData?.structure === det);
    const materialOf = (body) => {
      let found = null;
      body.traverse((part) => {
        if (!found && part.material) found = part.material;
      });
      return found;
    };
    expect(bodyOf(tentative).userData.structure.tracking).toMatchObject({ id: "t1", age: 1, confidence: 0.5 });
    expect(bodyOf(confirmed).userData.structure.tracking).toMatchObject({ id: "t2", age: 3, confidence: 1 });
    expect(materialOf(bodyOf(tentative)).opacity).toBeLessThan(materialOf(bodyOf(confirmed)).opacity);
  });

  it("derinlik hücresi gelmeyen yeniden ölçüm son ÖLÇÜLEN derinliği korur", () => {
    // 3B radar `depthKnown !== false` olan tespiti çizer. Yeni turda temas
    // bulunup derinlik hücresi gelmezse `{...current}` son derinliği eziyor ve
    // işaret iz penceresi dolmadan düşüyordu.
    const tracker = createDetectionTracker();
    const first = run(tracker, [detAt(0, 0)]);
    const id = first.detections[0].tracking.id;
    const shallow = run(tracker, [{
      ...detAt(0, 0),
      depth: 5,
      y: -5,
      depthKnown: false,
    }]);
    expect(shallow.detections).toHaveLength(1);
    expect(shallow.detections[0].tracking.id).toBe(id);
    expect(shallow.detections[0].depthKnown).toBe(true);
    expect(shallow.detections[0].depth).toBe(2);
    expect(shallow.detections[0].y).toBe(-2);

    // Sonraki gerçek ölçüm derinliği tazeler; eski değer yapışmaz.
    const fresh = run(tracker, [{ ...detAt(0, 0), depth: 4, y: -4 }]);
    expect(fresh.detections[0].depth).toBeGreaterThan(2);
    expect(fresh.detections[0].depth).toBeLessThan(4);
    expect(fresh.detections[0].y).toBeCloseTo(-fresh.detections[0].depth, 3);
  });

  it("yumuşatma konumu kareler arasında sıçratmaz (ölçüyü silmeden)", () => {
    const tracker = createDetectionTracker();
    run(tracker, [detAt(0, 0)]);
    run(tracker, [detAt(0, 0)]);
    const before = tracker.tracks[0].detection.x;
    const out = run(tracker, [detAt(1.2, 0)]);
    const after = out.detections[0].x;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThan(1.2);
    // Ham ölçüm izde durur (denetim için); render yumuşatılmışı okur.
    expect(out.detections[0].tracking.id).toBe(tracker.tracks[0].id);
  });
});
