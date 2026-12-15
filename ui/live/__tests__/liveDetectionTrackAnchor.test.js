/**
 * liveDetectionTrackAnchor.test.js — iz katmanının KİMLİK ÇAPASI sözleşmesi.
 *
 * ÖLÇÜLEN SORUN (defterde 0.4.675, canlı listede iz katmanında hâlâ açıktı):
 * izin eşleştirme kutusu her turda son ölçüye taşınınca satır kayıyor ve
 * komşu tespitleri yutuyor; tur sayısı arttıkça görünür yapı sayısı düşüyor.
 * Çapa açıkken eşleştirme izin İLK ölçü kutusuna göre yapılır, gösterilen
 * ölçü yine tazelenir.
 */
import { describe, expect, it } from "vitest";

import {
  createDetectionTracker,
  updateDetectionTracker,
} from "../liveDetectionTrack.js";

const FRAME = { widthM: 10, lengthM: 10 };
const GRID = 40; // hücre 0,25 m → eşleştirme yarıçapı 3 hücre = 0,75 m

const detAt = (x, z = 0) => ({
  type: "metal",
  sign: 1,
  x,
  z,
  y: -2,
  widthM: 2,
  lengthM: 1,
  depth: 2,
  depthKnown: true,
  magnetic: 900,
});

const run = (tracker, detections, matchAnchor) => updateDetectionTracker(tracker, detections, {
  frame: FRAME,
  gridRes: GRID,
  cells: [],
  ...(matchAnchor === true ? { matchAnchor: true } : {}),
});

describe("iz katmanı — kimlik çapası", () => {
  it("çapasız iz zinciri kurar (kayma) — çapalı KURMAZ", () => {
    const chain = createDetectionTracker();
    run(chain, [detAt(0)], false);
    run(chain, [detAt(1.5)], false);
    const chained = run(chain, [detAt(2.2)], false);
    // Zincir: üç ayrı konum TEK izde temsil edilir (yutulma).
    expect(chained.detections).toHaveLength(1);

    const anchored = createDetectionTracker();
    run(anchored, [detAt(0)], true);
    const refreshed = run(anchored, [detAt(1.5)], true);
    // Çapa kutusuyla (0 ± 1) örtüşen ölçüm aynı izi tazeler.
    expect(refreshed.detections).toHaveLength(1);
    const added = run(anchored, [detAt(2.2)], true);
    // Çapa kutusuyla örtüşmeyen, yarıçap dışındaki ölçüm YENİ iz olur.
    expect(added.detections).toHaveLength(2);
  });

  it("çapalı izde GÖSTERİLEN ölçü tazelenir, kimlik ilk ölçüde kalır", () => {
    const tracker = createDetectionTracker();
    run(tracker, [detAt(0)], true);
    const out = run(tracker, [{ ...detAt(0.4), widthM: 3.2 }], true);
    expect(out.detections).toHaveLength(1);
    // Gösterilen ölçü bu turdan TAZELENİR (yumuşatma ilk ölçüye dönmez).
    expect(out.detections[0].widthM).toBeGreaterThan(2);
    // Çapa ilk ölçü kutusudur: sonraki turlar onunla eşleştirilir.
    expect(tracker.tracks[0].anchor.x).toBe(0);
    expect(tracker.tracks[0].anchor.widthM).toBe(2);
  });
});
