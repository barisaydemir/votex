import { describe, it, expect } from "vitest";
import { analyzeLiveCells } from "../liveAnalysis.js";
import { createDetectionLedger } from "../liveDetectionLedger.js";
import { objectRow, STALE_DETECTION_NOTE } from "../../hybrid/objectSummary.js";
import { VISIBILITY, VISIBILITY_LABELS } from "../trackVisibility.js";

const FRAME = { widthM: 6.6, lengthM: 6.6 };
const DET = {
  type: "void",
  x: 1,
  z: 1,
  widthM: 1,
  lengthM: 1,
  tier: "confirmed",
  depthKnown: true,
  depth: 1,
};

function staleLedger(misses = 2, detection = DET) {
  const ledger = createDetectionLedger();
  ledger.pass = 1;
  ledger.entries.push({ id: "1.1", detection, firstPass: 1, lastPass: 1, misses });
  return ledger;
}

const analyzeHeld = (ledger, extra = {}) => analyzeLiveCells({
  cells: [],
  frame: FRAME,
  gridRes: 8,
  ledger,
  ...extra,
});

describe("görünürlük — analiz çıktısına bağlanır", () => {
  it("boş turda korunan iz ÖRTÜK damgalanır; sayılar ve tek satır özet döner", () => {
    const out = analyzeHeld(staleLedger(2));
    expect(out.detections).toHaveLength(1);
    expect(out.detections[0].visibility).toMatchObject({
      state: VISIBILITY.OCCLUDED,
      label: VISIBILITY_LABELS.occluded,
    });
    expect(out.visibility).toEqual({ seen: 0, occluded: 1, outOfFrame: 0, lost: 0, total: 1 });
    expect(out.visibilityText).toBe("örtük 1");
  });

  it("son konumu çerçevenin dışındaki iz KADRAJ DIŞI olur (0 merkezli sınır)", () => {
    const out = analyzeHeld(staleLedger(1, { ...DET, x: 9 }));
    expect(out.detections[0].visibility).toMatchObject({
      state: VISIBILITY.OUT_OF_FRAME,
      label: VISIBILITY_LABELS.out_of_frame,
    });
    expect(out.visibility).toMatchObject({ outOfFrame: 1, occluded: 0 });
    expect(out.visibilityText).toBe("kadraj dışı 1");
  });

  it("geri çekme eşiği aşılınca KAYIP (eşik parametreden)", () => {
    const out = analyzeHeld(staleLedger(2), { ledgerRetractPasses: 2 });
    expect(out.detections[0].visibility).toMatchObject({
      state: VISIBILITY.LOST,
      label: VISIBILITY_LABELS.lost,
    });
    expect(out.visibilityText).toBe("kayıp 1");
  });

  it("taze tespit GÖRÜLDÜ damgası taşır", () => {
    const out = analyzeHeld(staleLedger(0));
    expect(out.detections[0].visibility).toMatchObject({
      state: VISIBILITY.SEEN,
      label: VISIBILITY_LABELS.seen,
    });
    expect(out.visibilityText).toBe("görüldü 1");
  });
});

describe("görünürlük — satır rozeti tek kaynak", () => {
  it("durum varsa rozet etiketi görünürlükten gelir", () => {
    const row = objectRow({
      type: "void",
      x: 1,
      z: 1,
      widthM: 1,
      lengthM: 1,
      ledger: { stale: true, misses: 2 },
      visibility: { state: VISIBILITY.OCCLUDED, label: VISIBILITY_LABELS.occluded, why: "gerekçe" },
    }, 0);
    expect(row.staleLabel).toBe(VISIBILITY_LABELS.occluded);
    expect(row.visibility).toBe(VISIBILITY.OCCLUDED);
    expect(row.visibilityLabel).toBe(VISIBILITY_LABELS.occluded);
    expect(row.visibilityWhy).toBe("gerekçe");
  });

  it("durum yoksa eski defter sözcüğü korunur (ham defter yolu)", () => {
    const row = objectRow({
      type: "void",
      x: 1,
      z: 1,
      widthM: 1,
      lengthM: 1,
      ledger: { stale: true, misses: 1 },
    }, 0);
    expect(row.staleLabel).toBe(STALE_DETECTION_NOTE);
    expect(row.visibility).toBeNull();
    expect(row.visibilityWhy).toBe("");
  });

  it("taze satırda rozet yok", () => {
    const row = objectRow({
      type: "void",
      x: 1,
      z: 1,
      widthM: 1,
      lengthM: 1,
      ledger: { stale: false },
      visibility: { state: VISIBILITY.SEEN, label: VISIBILITY_LABELS.seen },
    }, 0);
    expect(row.staleLabel).toBe("");
  });
});
