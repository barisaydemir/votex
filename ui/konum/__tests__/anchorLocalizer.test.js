import { describe, expect, it } from "vitest";
import {
  ANCHOR_CONFIDENCE,
  ANCHOR_MODE,
  ANCHOR_PATH_LOSS,
  localizeFromAnchors,
  rssiToDistanceMeters,
} from "../anchorLocalizer.js";

const TARGET = { x: 3, y: 4 };
const ANCHORS = [
  { id: "A", x: 0, y: 0 },
  { id: "B", x: 10, y: 0 },
  { id: "C", x: 0, y: 10 },
  { id: "D", x: 10, y: 10 },
  { id: "E", x: 10, y: 5 },
];

const range = (anchor) => Math.hypot(TARGET.x - anchor.x, TARGET.y - anchor.y);

function measurementsFor(anchors = ANCHORS) {
  return anchors.map((anchor) => ({ anchorId: anchor.id, distanceM: range(anchor) }));
}

function rssiFor(distanceM) {
  return ANCHOR_PATH_LOSS.rssiAtOneMeter - 10 * ANCHOR_PATH_LOSS.exponent * Math.log10(distanceM);
}

describe("localizeFromAnchors — sentetik geometri", () => {
  it("dört çıpadan hedefi metre uzayında doğru çözer; belirsizlik ve güven taşır", () => {
    const fix = localizeFromAnchors({
      anchors: ANCHORS.slice(0, 4),
      measurements: measurementsFor(ANCHORS.slice(0, 4)),
    });
    expect(fix.ok).toBe(true);
    expect(fix.mode).toBe(ANCHOR_MODE);
    expect(fix.position.x).toBeCloseTo(TARGET.x, 2);
    expect(fix.position.y).toBeCloseTo(TARGET.y, 2);
    expect(fix.x).toBeCloseTo(TARGET.x, 2);
    expect(fix.y).toBeCloseTo(TARGET.y, 2);
    expect(fix.anchorCount).toBe(4);
    expect(fix.usedAnchors).toHaveLength(4);
    expect(fix.uncertaintyM).toBeGreaterThan(0);
    expect(fix.uncertainty.anchorCount).toBe(4);
    expect(fix.confidence.label).not.toBe(ANCHOR_CONFIDENCE.NONE);
    expect(fix.signals).toMatchObject({ bleAnchor: true, bleRssi: false, range: true });
  });

  it("üç çıpa yeterlidir (minimum) ve daha az çıpa anlamlı geri düşüş bildirir", () => {
    const three = localizeFromAnchors({
      anchors: ANCHORS.slice(0, 3),
      measurements: measurementsFor(ANCHORS.slice(0, 3)),
    });
    expect(three.ok).toBe(true);
    expect(three.position.x).toBeCloseTo(TARGET.x, 2);
    expect(three.position.y).toBeCloseTo(TARGET.y, 2);
    expect(three.anchorCount).toBe(3);

    const two = localizeFromAnchors({
      anchors: ANCHORS.slice(0, 2),
      measurements: measurementsFor(ANCHORS.slice(0, 2)),
    });
    expect(two.ok).toBe(false);
    expect(two.position).toBeNull();
    expect(two.fallbackHint).toBe("magnetic-dead-reckoning");
    expect(two.missingAnchors).toBe(1);
    expect(two.reason).toContain("en az 3");
  });

  it("aykırı menzili reddeder; kalan çıpalarla konumu bozmaz", () => {
    const measurements = measurementsFor();
    measurements[3] = { anchorId: "D", distanceM: 42 };
    const fix = localizeFromAnchors({ anchors: ANCHORS, measurements });
    expect(fix.ok).toBe(true);
    expect(fix.position.x).toBeCloseTo(TARGET.x, 2);
    expect(fix.position.y).toBeCloseTo(TARGET.y, 2);
    expect(fix.usedAnchors.map((anchor) => anchor.id)).not.toContain("D");
    expect(fix.rejectedAnchors.some((anchor) => anchor.id === "D")).toBe(true);
  });

  it("RSSI'yı log-distance ile metreye çevirip çözer; model varsayımı çıktıda yazar", () => {
    const anchors = ANCHORS.slice(0, 4);
    const measurements = anchors.map((anchor) => ({
      anchorId: anchor.id,
      rssiDbm: rssiFor(range(anchor)),
    }));
    const fix = localizeFromAnchors({ anchors, measurements });
    expect(fix.ok).toBe(true);
    expect(fix.position.x).toBeCloseTo(TARGET.x, 2);
    expect(fix.position.y).toBeCloseTo(TARGET.y, 2);
    expect(fix.signals.bleRssi).toBe(true);
    expect(fix.assumptions.join(" ")).toContain("RSSI → mesafe");
    expect(rssiToDistanceMeters(rssiFor(5))).toBeCloseTo(5, 4);
  });

  it("tek doğruda çıpalarda konum uydurmaz", () => {
    const anchors = [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 5, y: 0 },
      { id: "C", x: 10, y: 0 },
    ];
    const fix = localizeFromAnchors({
      anchors,
      measurements: [
        { anchorId: "A", distanceM: Math.hypot(5, 3) },
        { anchorId: "B", distanceM: 3 },
        { anchorId: "C", distanceM: Math.hypot(5, 3) },
      ],
    });
    expect(fix.ok).toBe(false);
    expect(fix.reason).toContain("tek doğru");
  });

  it("eksik/bozuk ölçümü konum gibi saymaz; bilinmeyen çıpayı reddeder", () => {
    const fix = localizeFromAnchors({
      anchors: ANCHORS.slice(0, 3),
      measurements: [
        { anchorId: "A", distanceM: range(ANCHORS[0]) },
        { anchorId: "B", distanceM: null },
        { anchorId: "C", distanceM: Number.NaN },
        { anchorId: "YOK", distanceM: 1 },
      ],
    });
    expect(fix.ok).toBe(false);
    expect(fix.rejectedAnchors.some((anchor) => anchor.id === "YOK")).toBe(true);
    expect(fix.reason).toContain("3");
  });

  it("aynı girdi aynı konumu üretir (kareler arasında zıplamaz)", () => {
    const input = {
      anchors: ANCHORS.slice(0, 4),
      measurements: measurementsFor(ANCHORS.slice(0, 4)),
    };
    const first = localizeFromAnchors(input);
    const second = localizeFromAnchors(input);
    expect(second.position).toEqual(first.position);
    expect(second.uncertaintyM).toBe(first.uncertaintyM);
  });

  it("sabit gürültülü menzillerde konum sapmaz; belirsizlik sıfıra inmez", () => {
    // Deterministik gürültü: rastgelelik yok, aynı girdi aynı sonucu verir.
    const offsets = [0.15, -0.2, 0.1, -0.15];
    const noisy = ANCHORS.slice(0, 4).map((anchor, i) => ({
      anchorId: anchor.id,
      distanceM: range(anchor) + offsets[i],
      sigmaM: 0.25,
    }));
    const fix = localizeFromAnchors({ anchors: ANCHORS.slice(0, 4), measurements: noisy });
    expect(fix.ok).toBe(true);
    expect(Math.hypot(fix.position.x - TARGET.x, fix.position.y - TARGET.y)).toBeLessThan(0.5);
    expect(fix.uncertaintyM).toBeGreaterThan(0);
    expect(fix.confidence.label).not.toBe(ANCHOR_CONFIDENCE.NONE);
  });

  it("çıpa kimliği kararlıdır: aynı çıpanın ikinci ölçümü yeni çıpa sayılmaz", () => {
    const good = measurementsFor(ANCHORS.slice(0, 3));
    const fix = localizeFromAnchors({
      anchors: ANCHORS.slice(0, 3),
      measurements: [...good, { anchorId: "A", distanceM: 999 }],
    });
    expect(fix.ok).toBe(true);
    expect(fix.position.x).toBeCloseTo(TARGET.x, 2);
    expect(fix.position.y).toBeCloseTo(TARGET.y, 2);
    // Kimlik anahtarı `anchorId`dir: ikinci A ölçümü yeni çıpa açmaz, reddedilir.
    expect(fix.usedAnchors).toHaveLength(3);
    expect(fix.usedAnchors.filter((anchor) => anchor.id === "A")).toHaveLength(1);
    expect(fix.rejectedAnchors.some((anchor) => (
      anchor.id === "A" && String(anchor.reason).includes("ikinci ölçüm")
    ))).toBe(true);
  });

  it("beş çıpa güveni yükseltir; çıpa yoksa güven NONE", () => {
    const many = localizeFromAnchors({ anchors: ANCHORS, measurements: measurementsFor() });
    expect(many.confidence.label).toBe(ANCHOR_CONFIDENCE.HIGH);
    expect(many.confidence.score).toBeGreaterThan(
      localizeFromAnchors({
        anchors: ANCHORS.slice(0, 3),
        measurements: measurementsFor(ANCHORS.slice(0, 3)),
      }).confidence.score,
    );
    const none = localizeFromAnchors({ anchors: [], measurements: [] });
    expect(none.ok).toBe(false);
    expect(none.confidence.label).toBe(ANCHOR_CONFIDENCE.NONE);
    expect(none.signals.bleAnchor).toBe(false);
  });
});
