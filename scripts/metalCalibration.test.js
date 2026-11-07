/**
 * metalCalibration.test.js — eşik kalibrasyonunun DÜRÜSTLÜK kapıları.
 *
 * Kilitlenen kurallar:
 *   • türetilmiş/sabit bir alan (saha verisinde `spreadM` = uzun kenar/2)
 *     ayrıştırma sayılmaz → ondan eşik türetilmez;
 *   • iki sınıfı ayırmayan alan (AUC < eşik) elenir, `--apply` reddeder;
 *   • ölçü yoksa 0'a çevrilmez (yokluk "0 m" diye okunmaz);
 *   • rapor sayıları ölçümlerden gelir; öneri yoksa "desteklenmiyor" yazar.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  MIN_AUC,
  POSITIVE_MORPH,
  NEGATIVE_MORPH,
  calibrate,
  calibrationVerdict,
  defaultRoots,
  degenerateField,
  describeNumbers,
  metalSamplesFromSurface,
  morphologyCounts,
  readArchive,
  reportMarkdown,
  separationAuc,
} from "./metalCalibration.mjs";

const temps = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "votex-metal-cal-"));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

const surface = (metals) => ({ structures: { metals } });

/** Saha verisindeki gerçek durum: spreadM = uzun kenar / 2 (türetilmiş). */
const derivedMetal = (w, l, morph) => ({
  widthM: w,
  lengthM: l,
  spreadM: Math.max(w, l) / 2,
  spreadRatio: 0.69,
  geometry: { rectangularity: 0.69, elongation: 1.4 },
  fieldStrength: 0.7,
  confidence: 0.6,
  evidence: { reasons: ["red_metal", morph] },
});

describe("metalCalibration — örnek toplama", () => {
  it("ölçüleri ve morfolojiyi okur, oranı hesaplar", () => {
    const [sample] = metalSamplesFromSurface(
      surface([derivedMetal(2, 1, "morphology:diffuse")]),
      "vaka-1",
    );
    expect(sample.caseId).toBe("vaka-1");
    expect(sample.extentRatio).toBe(1); // 2·1 / 2
    expect(sample.morphology).toBe("morphology:diffuse");
    expect(sample.engineSpreadRatio).toBe(0.69);
  });

  it("ölçü yoksa 0 yazmaz", () => {
    const [sample] = metalSamplesFromSurface(surface([{ evidence: { reasons: [] } }]), "v");
    expect(sample.widthM).toBeNull();
    expect(sample.extentRatio).toBeNull();
    expect(sample.morphology).toBe("");
  });
});

describe("metalCalibration — alan seçimi", () => {
  it("sabit/türetilmiş alanı ayrıştırma saymaz", () => {
    const derived = degenerateField([1, 1, 1, 1, 1, 1]);
    expect(derived.usable).toBe(false);
    expect(derived.reason).toContain("türetilmiş");
    expect(degenerateField([0.2, 0.9, 0.4, 1.4, 0.7, 2.1]).usable).toBe(true);
    expect(degenerateField([1, 1]).usable).toBe(false); // örnek az
  });

  it("AUC kusursuz ayrımı 1, ayrımsızlığı 0.5 verir", () => {
    const labels = [POSITIVE_MORPH, POSITIVE_MORPH, NEGATIVE_MORPH, NEGATIVE_MORPH];
    expect(separationAuc([0.9, 0.8, 0.2, 0.1], labels).auc).toBe(1);
    expect(separationAuc([0.5, 0.5, 0.5, 0.5], labels).auc).toBe(0.5);
    expect(separationAuc([0.1, 0.2], [POSITIVE_MORPH, POSITIVE_MORPH]).auc).toBeNull();
  });

  it("dağılım özeti ve morfoloji sayımı ölçümden gelir", () => {
    expect(describeNumbers([1, 2, 3, 4]).median).toBe(3);
    expect(describeNumbers([]).n).toBe(0);
    expect(
      morphologyCounts([
        { morphology: POSITIVE_MORPH },
        { morphology: POSITIVE_MORPH },
        { morphology: NEGATIVE_MORPH },
      ]),
    ).toEqual({ [POSITIVE_MORPH]: 2, [NEGATIVE_MORPH]: 1 });
  });
});

describe("metalCalibration — hüküm", () => {
  it("türetilmiş alan + iç içe dağılım → ÖNERİ YOK, --apply reddedilir", () => {
    const samples = [];
    for (let i = 0; i < 6; i++) {
      const list = metalSamplesFromSurface(surface([
        derivedMetal(2, 1, i % 2 === 0 ? POSITIVE_MORPH : NEGATIVE_MORPH),
      ]));
      // Motor alanı DEĞİŞSİN ama sınıfları AYIRMASIN (iki sınıfta aynı değerler):
      // ayrıştırma 0.5 → gerekçe AUC olur. Gerçek arşivde de dağılımlar iç içe.
      list[0].engineSpreadRatio = 0.6 + (i % 3) * 0.08;
      samples.push(...list);
    }
    const verdict = calibrationVerdict(samples);
    expect(verdict.proposal).toBeNull();
    expect(verdict.refused).toBe(true);
    const extent = verdict.rejectedFields.find((f) => f.key === "extentRatio");
    expect(extent.reason).toContain("türetilmiş");
    // Hiçbir alan AUC eşiğini geçmiyorsa gerekçe AUC'yu söyler.
    const aucRejected = verdict.rejectedFields.find((f) => String(f.reason).includes("AUC"));
    expect(aucRejected).toBeTruthy();
  });

  it("gerçekten ayrışan alan varsa eşik önerir (sınıf medyanlarının ortası)", () => {
    const samples = [];
    for (let i = 0; i < 5; i++) {
      samples.push({
        morphology: POSITIVE_MORPH,
        extentRatio: 1,
        engineSpreadRatio: 0.8 + i * 0.01,
        rectangularity: 0.5,
        elongation: 1,
      });
      samples.push({
        morphology: NEGATIVE_MORPH,
        extentRatio: 1,
        engineSpreadRatio: 0.4 + i * 0.01,
        rectangularity: 0.5,
        elongation: 1,
      });
    }
    const verdict = calibrationVerdict(samples);
    expect(verdict.refused).toBe(false);
    expect(verdict.proposal.field).toBe("engineSpreadRatio");
    expect(verdict.proposal.auc).toBeGreaterThanOrEqual(MIN_AUC);
    expect(verdict.proposal.oxidizedFrom).toBe(0.62);
  });

  it("rapor öneri yokken 'desteklenmiyor' yazar, sayı uydurmaz", () => {
    const md = reportMarkdown({
      verdict: calibrationVerdict([
        { morphology: POSITIVE_MORPH, extentRatio: 1 },
        { morphology: NEGATIVE_MORPH, extentRatio: 1 },
      ]),
      roots: ["C:\\arsiv"],
      generatedAt: "20 Ekim 2026",
    });
    expect(md).toContain("desteklenmiyor");
    expect(md).not.toContain("Öneri:");
    expect(md).toContain("C:\\arsiv");
  });
});

describe("metalCalibration — arşiv taraması", () => {
  it("vakaları okur, bozuk dosyayı sayar, kökleri birleştirir", () => {
    const root = tempDir();
    mkdirSync(join(root, "a"));
    mkdirSync(join(root, "b"));
    writeFileSync(
      join(root, "a", "surface.json"),
      JSON.stringify(surface([derivedMetal(2, 1, "morphology:diffuse")])),
    );
    writeFileSync(join(root, "b", "surface.json"), "{ bozuk");
    const read = readArchive({ root });
    expect(read.cases).toBe(2);
    expect(read.samples).toHaveLength(1);
    expect(read.broken).toEqual(["b"]);

    const { verdict, perRoot } = calibrate({ roots: [root, join(root, "yok")] });
    expect(perRoot[1].cases).toBe(0);
    expect(verdict.samples).toBe(1);
  });

  it("varsayılan kökler APPDATA'dan gelir", () => {
    const roots = defaultRoots({ APPDATA: "C:\\Roaming" });
    expect(roots[0]).toContain("Votex");
    expect(roots[1]).toContain("VotexArtemis");
  });
});
