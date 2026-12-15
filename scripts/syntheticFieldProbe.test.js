/**
 * syntheticFieldProbe.test.js — yapay saha üreticisi + puanlama sözleşmeleri.
 *
 * Kilitlenen:
 *  - üretici PROTON biçiminde 12 alanlı satır yazar, arrivals ofsetleri tutar;
 *  - zincirin adım izi yapay yürüyüşü okur (adım sayısı ≈ yol / 0,65 m);
 *  - temiz veride güçlü bir metal gerçek yerinde (≤ 1 m) bulunur — eşleyici
 *    çerçeveyi doğru kuruyor;
 *  - merkez puanı tür uyuşmasını ve sahte/iz ayrımını doğru sayar.
 * Tam koşum (105+ koşu, dakikalar) yalnız VOTEX_SYNTHETIC_FIELD_AUDIT=1 ile.
 */
import { describe, expect, it } from "vitest";
import { STEP_M, makeSurvey, toFiles } from "./syntheticField.mjs";
import { DEFECT_SETS, centerScore, runDiffVoidOne, runOne, runSyntheticFieldProbe } from "./syntheticFieldProbe.mjs";
import { estimateMagneticTrack } from "../ui/device/magneticPosition.js";

const AUDIT = process.env.VOTEX_SYNTHETIC_FIELD_AUDIT === "1";

describe("syntheticField — üretici", () => {
  it("12 alanlı satır yazar; arrivals ofsetleri .bin baytlarını tutar", () => {
    const { rows } = makeSurvey({ lines: 2, lineLengthM: 4, standS: 2 });
    expect(rows.every((r) => r.length === 12 && r.every(Number.isFinite))).toBe(true);
    const files = toFiles(rows);
    const lines = files.arrivals.trim().split("\n").slice(1).map((l) => l.split(",").map(Number));
    expect(lines).toHaveLength(rows.length);
    const last = lines.at(-1);
    expect(last[1] + last[2]).toBe(Buffer.byteLength(files.bin, "latin1"));
  });

  it("zincirin adım izi yapay yürüyüşü okur (adım ≈ yol / adım boyu)", () => {
    const { rows } = makeSurvey({ lines: 3, lineLengthM: 8, spacingM: 1.3 });
    const track = estimateMagneticTrack({ rows });
    expect(track.ok).toBe(true);
    const expected = (3 * 8 + 2 * 1.3) / STEP_M;
    expect(Math.abs(track.steps - expected)).toBeLessThanOrEqual(3);
  });
});

describe("syntheticFieldProbe — puan", () => {
  const identity = (x, y) => ({ x, z: y });

  it("tür uyuşan en yakın tespit isabettir; uzak metal sahte, trace ayrı sayılır", () => {
    const targets = [{ id: "m", type: "metal", x: 0, y: 0 }, { id: "v", type: "void", x: 10, y: 0 }];
    const detections = [
      { type: "metal", x: 0.4, z: 0 },
      { type: "metal", x: 10, z: 0 }, // boşluğun üstünde metal: tür uymaz, ama yakın → sahte değil
      { type: "metal", x: 5, z: 5 },
      { type: "trace", x: 7, z: 7 },
    ];
    const score = centerScore(targets, identity, detections);
    expect(score.hits).toBe(1);
    expect(score.byTarget.find((t) => t.id === "v").hit).toBe(false);
    expect(score.falseMetal).toBe(1);
    expect(score.trace).toBe(1);
  });

  it("temiz veride güçlü metal gerçek yerinde bulunur (eşleyici çerçeveyi doğru kurar)", async () => {
    const defects = { noise: false, drift: false, breaks: false, turnOff: false, spikes: false };
    const run = await runOne({ scenario: "metal", set: "temiz", defects, seed: 1 });
    expect(run.ok).toBe(true);
    const m1 = run.byTarget.find((t) => t.id === "m1");
    expect(m1.hit).toBe(true);
    expect(m1.nearestM).toBeLessThan(1);
  }, 60000);
});

describe.skipIf(!AUDIT)("syntheticFieldProbe — tam koşum (opt-in)", () => {
  it("senaryo × kusur × tohum puanlarını raporlar", async () => {
    const out = await runSyntheticFieldProbe({ seeds: 3, write: true });
    expect(out.summary.length).toBeGreaterThan(0);
    expect(out.markdown).toContain("Yapay saha puanlaması");
  }, 1800000);
});

describe("syntheticFieldProbe — fark kenarı yolu", () => {
  it("kayıt analizi belirgin boşluğu bulur, boş sahada hiçbir şey çizmez", async () => {
    // Ölçülmüş (ilintili) gürültüde −150'lik boşluk algılama sınırında:
    // 20 tohumda 17/20 (K 2,5, ikinci fark σ). Tek tohum kırılgan → 10 tohumda en az 5.
    let hits = 0;
    for (let seed = 1; seed <= 10; seed += 1) {
      const hit = await runDiffVoidOne({ scenario: "bosluk", set: "gürültü", defects: DEFECT_SETS["gürültü"], seed });
      expect(hit.ok).toBe(true);
      expect(hit.falseVoid).toBe(0);
      hits += hit.hits;
    }
    expect(hits).toBeGreaterThanOrEqual(5);
    for (let seed = 1; seed <= 5; seed += 1) {
      const empty = await runDiffVoidOne({ scenario: "bos", set: "tümü", defects: DEFECT_SETS["tümü"], seed });
      expect(empty.ok).toBe(true);
      expect(empty.falseVoid).toBe(0);
      expect(empty.falseRidge).toBe(0);
    }
  }, 300000);

  it("örgü tonoz (artı iz) artı yapı olarak bulunur, boşluk sayılmaz", async () => {
    // 20 tohumda 16/20 (tüm kusurlarla); 5 tohumda en az 3.
    let hits = 0;
    for (let seed = 1; seed <= 5; seed += 1) {
      const run = await runDiffVoidOne({ scenario: "tonoz", set: "tümü", defects: DEFECT_SETS["tümü"], seed });
      expect(run.ok).toBe(true);
      expect(run.falseVoid).toBe(0);
      expect(run.falseRidge).toBe(0);
      hits += run.ridgeHits;
    }
    expect(hits).toBeGreaterThanOrEqual(3);
  }, 300000);
});
