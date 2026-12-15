/**
 * liveLedgerIdentityProbe.test.js — defter eşleştirme adaylarının ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_LEDGER_IDENTITY_AUDIT=1 npx vitest run scripts/liveLedgerIdentityProbe.test.js
 *   (isteğe bağlı: VOTEX_LEDGER_SECONDS=60 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: taban kuralın ÜRETİMİN kendisi olduğunu, aday kuralların
 * ayırt ettiğini ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { AUTO_ANALYZE_MIN_INTERVAL_MS } from "../ui/live/liveAnalysis.js";
import {
  BASELINE_RULE,
  MATCH_RULES,
  PATTERN_METRIC_ID,
  PATTERN_METRICS,
  identityRowText,
  matchDetections,
  cellPattern,
  nearestPrevGap,
  pairSignature,
  patternDiff,
  patternDiffMetric,
  patternMetricSweep,
  patternShareByRecord,
  patternSweepValues,
  randomPairs,
  runLedgerIdentityProbe,
  splitRescued,
  summariseMatching,
  summarisePairGroups,
} from "./liveLedgerIdentityProbe.mjs";

const RUN = process.env.VOTEX_LEDGER_IDENTITY_AUDIT === "1";
const CELL = 0.25;

/** Ölçülü tespit (kutu `structureMerge.detectionBox`tan kurulur). */
const det = (x, z, { w = 1, l = 1, type = "void", sign = -1 } = {}) => ({
  type,
  sign,
  x,
  z,
  widthM: w,
  lengthM: l,
});

const ruleOf = (id) => MATCH_RULES.find((rule) => rule.id === id);

describe("kural sözleşmesi", () => {
  it("İLK kural üretimin kendisidir (ayak izi örtüşmesi) ve kimlikler tekildir", () => {
    expect(BASELINE_RULE).toBe(MATCH_RULES[0]);
    expect(BASELINE_RULE.id).toBe("korunan");
    expect(BASELINE_RULE.kind).toBe("overlap");
    const ids = MATCH_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Adaylar üretim aralığını değiştirmez: yalnız ölçüm listesi.
    expect(ids).toEqual(["korunan", "kuresel", "bosluk-1h", "bosluk-2h", "merkez-1h", "merkez-2h"]);
    // ÜRETİM açgözlü örtüşmedir; küresel atama yalnız A/B adayıdır.
    expect(MATCH_RULES.find((rule) => rule.id === "kuresel").kind).toBe("global");
  });
});

describe("eşleştirme", () => {
  it("üretim kuralı kesişen kutuları aynı sayar", () => {
    const result = matchDetections([det(0, 0)], [det(0.2, 0)], { rule: BASELINE_RULE, cellM: CELL });
    expect(result.matched).toBe(1);
    expect(result.added).toBe(0);
    expect(result.dropped).toBe(0);
    expect(result.matches[0].gapM).toBe(0);
  });

  it("kaymış cisim üretimde YENİDİR, boşluk kuralında aynıdır", () => {
    const prev = [det(0, 0)];
    // 1,2 m kayma: 1 m'lik kutular ayrık (boşluk 0,2 m = 0,8 hücre).
    const next = [det(1.2, 0)];
    const overlap = matchDetections(prev, next, { rule: BASELINE_RULE, cellM: CELL });
    expect(overlap.matched).toBe(0);
    expect(overlap.added).toBe(1);
    expect(overlap.dropped).toBe(1);

    const oneCell = matchDetections(prev, next, { rule: ruleOf("bosluk-1h"), cellM: CELL });
    expect(oneCell.matched).toBe(1);
    expect(oneCell.matches[0].gapM).toBeCloseTo(0.2, 6);

    // 2 m kayma: boşluk 1,0 m = 4 hücre → hiçbir aday eşleştirmez.
    const far = matchDetections(prev, [det(2, 0)], { rule: ruleOf("bosluk-2h"), cellM: CELL });
    expect(far.matched).toBe(0);
  });

  it("kutuplar karışmaz: boşluk ile metal aynı satıra girmez", () => {
    const prev = [det(0, 0)];
    const next = [det(0.05, 0, { type: "metal", sign: 1 })];
    for (const rule of MATCH_RULES) {
      expect(matchDetections(prev, next, { rule, cellM: CELL }).matched).toBe(0);
    }
  });

  it("merkez kuralı ölçü bandı ister (farklı ölçü aynı merkezde eşleşmez)", () => {
    const prev = [det(0, 0)];
    const next = [det(0.1, 0, { w: 1.6, l: 1 })];
    expect(matchDetections(prev, next, { rule: ruleOf("merkez-1h"), cellM: CELL }).matched).toBe(0);
    // Ölçüler aynıysa aynı merkez eşleşir.
    expect(matchDetections(prev, [det(0.1, 0)], { rule: ruleOf("merkez-1h"), cellM: CELL }).matched).toBe(1);
  });

  it("ÜRETİM (açgözlü) en iyi adayı seçer ve her eski kaydı bir kez kullanır", () => {
    const prev = [det(0, 0), det(0.3, 0)];
    const next = [det(0.5, 0)];
    const result = matchDetections(prev, next, { rule: BASELINE_RULE, cellM: CELL });
    expect(result.matched).toBe(1);
    expect(result.matches[0].prevIndex).toBe(1);
    expect(result.dropped).toBe(1);
  });

  it("ADAY (küresel) açgözlünün kaçırdığı ikinci çifti bulur (kapı aynı)", () => {
    // Açgözlü (üretim): D1 en iyi A'yı yer → D2 boşta (1 çift). Küresel: D1→B, D2→A.
    const prev = [det(0, 0), det(1.1, 0)];
    const next = [det(0.4, 0), det(-0.1, 0)];
    const greedy = matchDetections(prev, next, { rule: BASELINE_RULE, cellM: CELL });
    expect(greedy.matched).toBe(1);
    expect(greedy.added).toBe(1);
    expect(greedy.dropped).toBe(1);

    const global = matchDetections(prev, next, { rule: ruleOf("kuresel"), cellM: CELL });
    expect(global.matched).toBe(2);
    expect(global.added).toBe(0);
    expect(global.dropped).toBe(0);
    expect(global.matches.map((entry) => [entry.index, entry.prevIndex])).toEqual([[0, 1], [1, 0]]);
    // Kapı AYNI: iki çift de GERÇEKTEN kesişiyor (kutu boşluğu 0).
    expect(global.matches.every((entry) => entry.gapM === 0)).toBe(true);
  });

  it("ADAY (küresel) de kutup ayrımına uyar (boşluk ile metal eşleşmez)", () => {
    const prev = [det(0, 0), det(0.6, 0)];
    const next = [det(0.1, 0, { type: "metal", sign: 1 })];
    const result = matchDetections(prev, next, { rule: ruleOf("kuresel"), cellM: CELL });
    expect(result.matched).toBe(0);
    expect(result.added).toBe(1);
    expect(result.dropped).toBe(2);
  });

  it("ADAY (küresel) deterministiktir: aynı girdi aynı eşleşmeler", () => {
    const prev = [det(0, 0), det(1.1, 0), det(2.2, 0)];
    const next = [det(0.4, 0), det(-0.1, 0), det(2.6, 0)];
    const a = matchDetections(prev, next, { rule: ruleOf("kuresel"), cellM: CELL });
    const b = matchDetections(prev, next, { rule: ruleOf("kuresel"), cellM: CELL });
    expect(a.matches).toEqual(b.matches);
    // Her iki listeden birer kez: kopya eşleşme yok.
    expect(new Set(a.matches.map((entry) => entry.index)).size).toBe(a.matches.length);
    expect(new Set(a.matches.map((entry) => entry.prevIndex)).size).toBe(a.matches.length);
  });

  it("kimlik kaybı en yakın aynı kutuplu kutunun boşluğunu yazar", () => {
    const prev = [det(0, 0), det(3, 0)];
    expect(nearestPrevGap(prev, det(1.2, 0)).gapM).toBeCloseTo(0.2, 6);
    expect(nearestPrevGap([], det(0, 0))).toBe(null);
    // Farklı kutup yok sayılır: metalin yanındaki boşluk \"en yakın\" sayılmaz.
    const metalPrev = [det(0, 0, { type: "metal", sign: 1 })];
    expect(nearestPrevGap(metalPrev, det(1.2, 0))).toBe(null);
  });
});

describe("özet", () => {
  it("kurtarılan = tabanın ayırdığı ama adayın eşleştirdiği çift", () => {
    const prev = [det(0, 0)];
    const next = [det(1.2, 0)];
    const baseline = matchDetections(prev, next, { rule: BASELINE_RULE, cellM: CELL });
    const candidate = matchDetections(prev, next, { rule: ruleOf("bosluk-1h"), cellM: CELL });
    const rescued = candidate.matches.filter((entry) => !baseline.matchNext.has(entry.index));
    expect(rescued.length).toBe(1);
    expect(rescued[0].gapM).toBeCloseTo(0.2, 6);
    expect(rescued[0].sizeBand).toBe(true);
  });

  it("ölçüm yokken sayı UYDURMAZ (oranlar null, kayıp 0)", () => {
    const summary = summariseMatching([]);
    expect(summary.comparisons).toBe(0);
    expect(summary.rules.length).toBe(MATCH_RULES.length);
    for (const row of summary.rules) {
      expect(row.churn).toBe(0);
      expect(row.churnPerComparison).toBe(null);
      expect(row.bandAgree).toBe(null);
    }
    expect(summary.lost.count).toBe(0);
    expect(summary.lost.cells.median).toBe(null);
    expect(summary.lost.withinOneCell).toBe(0);
  });

  it("kimlik kaybında hücre eşikleri sayılır", () => {
    const row = {
      rules: [
        { id: "korunan", added: 2, dropped: 2, rescued: 0, rescuedGaps: [], rescuedCells: [] },
        { id: "bosluk-1h", added: 0, dropped: 0, rescued: 2, rescuedGaps: [0.1, 0.3], rescuedCells: [0.4, 1], rescuedBandAgree: 2 },
      ],
      lost: [
        { gapM: 0.1, gapCells: 0.4, sizeBand: true },
        { gapM: 0.3, gapCells: 1.2, sizeBand: true },
        { gapM: 0.9, gapCells: 3.6, sizeBand: false },
      ],
    };
    const summary = summariseMatching([row]);
    expect(summary.lost.count).toBe(3);
    expect(summary.lost.withinOneCell).toBe(1);
    expect(summary.lost.withinTwoCells).toBe(2);
    const rescued = summary.rules.find((entry) => entry.id === "bosluk-1h");
    expect(rescued.rescued).toBe(2);
    expect(rescued.bandAgree).toBe(1);
    expect(rescued.rescuedCell.median).toBeCloseTo(0.7, 6);
  });
});

describe("çift imzası (ölçü bandı + sinyal sürekliliği)", () => {
  it("aynı ölçü + aynı sinyal imzada sıfır fark verir", () => {
    const a = { ...det(0, 0), magnetic: 900, zScore: 2.5, depthKnown: true, depth: 1.2 };
    const b = { ...det(0.05, 0), magnetic: 900, zScore: 2.5, depthKnown: true, depth: 1.25 };
    const sig = pairSignature(a, b, CELL);
    expect(sig.band).toBe(true);
    expect(sig.relLong).toBe(0);
    expect(sig.relShort).toBe(0);
    expect(sig.strengthRel).toBe(0);
    expect(sig.zRel).toBe(0);
    expect(sig.depthM).toBeCloseTo(0.05, 6);
    expect(sig.gapCells).toBe(0);
  });

  it("farklı ölçü ve farklı güç imzada görünür (uydurma yok)", () => {
    const a = { ...det(0, 0, { w: 1, l: 0.6 }), magnetic: 400 };
    const b = { ...det(1.2, 0, { w: 1.6, l: 0.6 }), magnetic: 900 };
    const sig = pairSignature(a, b, CELL);
    expect(sig.band).toBe(false);
    expect(sig.relLong).toBeCloseTo(0.375, 6);
    expect(sig.strengthRel).toBeCloseTo(0.5556, 3);
  });

  it("derinlik ölçülmediyse `null` kalır (0 uydurulmaz)", () => {
    const sig = pairSignature(
      { ...det(0, 0), depthKnown: false },
      { ...det(0.1, 0), depthKnown: false },
      CELL,
    );
    expect(sig.depthM).toBe(null);
    expect(sig.depthKnown).toBe(false);
  });
});

describe("hücre deseni", () => {
  const grid = () => {
    const cells = [];
    for (let y = 1; y <= 3; y += 1) {
      for (let x = 1; x <= 3; x += 1) {
        cells.push({ x, y, magnetic: x === 2 && y === 2 ? 500 : 100 });
      }
    }
    return cells;
  };

  it("kutunun içindeki hücreleri 3×3 z-profiline indirger", () => {
    // Hücre merkezi = (indeks − 0,5) × kenar: (2,2) hücresi 4,5 m'de.
    const pattern = cellPattern(grid(), { widthM: 3, lengthM: 3 }, det(4.5, 4.5, { w: 3, l: 3 }));
    expect(pattern.bins).toBe(3);
    expect(pattern.z.length).toBe(9);
    const filled = pattern.z.filter((value) => value !== null);
    // Kutu 3..6 m: yalnız merkez hücre (4,5 m) içinde kalır.
    expect(filled.length).toBe(1);
    expect(filled[0]).toBeGreaterThan(0);
    expect(pattern.z[4]).toBeGreaterThan(0);
    // Hücre sayısı da taşınır (ağırlıklı ölçüt için).
    expect(pattern.counts.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it("kutu dışı hücre profile girmez; desen okunamazsa null", () => {
    expect(cellPattern([], { widthM: 3, lengthM: 3 }, det(1.5, 1.5))).toBe(null);
    expect(cellPattern(grid(), null, det(1.5, 1.5))).toBe(null);
    expect(cellPattern(grid(), { widthM: 3, lengthM: 3 }, det(1.5, 1.5, { w: 0, l: 0 }))).toBe(null);
  });

  it("desen farkı yalnız iki tarafta da dolu kutuları karşılaştırır", () => {
    const profile = (z) => ({ 3: { bins: 3, z, counts: z.map(() => 2) }, 5: null });
    const plain = PATTERN_METRICS.find((metric) => metric.id === "mevcut");
    // Ölçütten BAĞIMSIZ kural: yalnız İKİSİNDE DE dolu kutular karşılaştırılır.
    const diff = patternDiffMetric(profile([1, null, 2]), profile([1.5, null, 1]), plain);
    expect(diff.bins).toBe(2);
    expect(diff.meanDiff).toBeCloseTo(0.75, 6);
    expect(diff.maxDiff).toBe(1);
    expect(patternDiffMetric(profile([1, null]), profile([null, null]), plain)).toBe(null);
    expect(patternDiffMetric(profile([1]), profile([1, 2]), plain)).toBe(null);
    // Üretim ölçütü TEKTİR: seçilen ölçüt list de, `patternDiff` onu kullanır.
    expect(PATTERN_METRICS.some((metric) => metric.id === PATTERN_METRIC_ID)).toBe(true);
    // Aynı ŞEKİL farklı seviyede: seçilen ölçüt 0, ham |Δz| 3.
    const shape = profile([3, 1, 2, 0, 1, 2, 1, 3, 2]);
    const shifted = profile([6, 4, 5, 3, 4, 5, 4, 6, 5]);
    expect(patternDiff(shape, shifted).meanDiff).toBeCloseTo(0, 6);
    expect(patternDiffMetric(shape, shifted, plain).meanDiff).toBeCloseTo(3, 3);
  });

  it("aday ölçütler seviye ve ölçek farkını şekilden ayırır", () => {
    const profile = (z) => ({ 3: { bins: 3, z, counts: z.map(() => 2) }, 5: null });
    const a = profile([3, 1, 2, 0, 1, 2, 1, 3, 2]);
    // Aynı ŞEKİL, 3 birim yukarıda: seviye/ölçek normalize ölçütler 0, mevcut 3.
    const b = profile([6, 4, 5, 3, 4, 5, 4, 6, 5]);
    const sweep = patternSweepValues(a, b);
    expect(sweep.mevcut).toBeCloseTo(3, 3);
    expect(sweep.duz).toBe(0);
    expect(sweep.sekil).toBe(0);
    expect(sweep.korelasyon).toBeCloseTo(0, 6);
    // 5×5 profili yoksa o adaylar `null` — sayı uydurulmaz.
    expect(sweep.ince).toBe(null);
    expect(sweep["ince-sekil"]).toBe(null);
  });
});

describe("kayıtlar arası desen payı", () => {
  it("kayıt kayıt çift sayısı + desen payı yazar, eksik alanı 0 yapmaz", () => {
    const rows = patternShareByRecord([
      {
        name: "a.bin",
        pairs: { korunan: { count: 61 }, "bosluk-1h": { count: 21 }, "bosluk-2h": { count: 41 }, rastgele: { count: 143 } },
        row: { refGated: 0.38, oneGated: 0.05, twoGated: 0.07, chanceGated: 0.05, oneMeasurable: 0.14, controlledSeparation: 0.4 },
      },
      { name: "b.bin", pairs: { korunan: { count: 9 } }, row: null },
    ]);
    expect(rows.length).toBe(2);
    expect(rows[0].counts).toEqual({ reference: 61, one: 21, two: 41, chance: 143 });
    expect(rows[0].patternShare.one).toBe(0.05);
    expect(rows[0].separation).toBe(0.4);
    // Ölçüm yoksa pay `null` — "%0" diye yazılmaz.
    expect(rows[1].counts.one).toBe(0);
    expect(rows[1].patternShare.reference).toBe(null);
    expect(rows[1].separation).toBe(null);
    expect(patternShareByRecord([])).toEqual([]);
  });
});

describe("desen ölçütü süpürmesi", () => {
  it("her adayı yalnız desen şartıyla ölçer ve ayrımı yazar", () => {
    const sig = (value) => ({ patternSweep: { mevcut: value } });
    const groups = {
      korunan: [sig(0.1), sig(0.2)],
      "bosluk-1h": [sig(0.15), sig(5)],
      "bosluk-2h": [],
      rastgele: [sig(4), sig(5)],
    };
    const rows = patternMetricSweep(groups, "korunan");
    const mevcut = rows.find((row) => row.id === "mevcut");
    expect(mevcut.limit).toBe(0.2);
    expect(mevcut.refShare).toBe(1);
    expect(mevcut.oneShare).toBe(0.5);
    expect(mevcut.twoShare).toBe(null);
    expect(mevcut.chanceShare).toBe(0);
    expect(mevcut.separation).toBe(1);
    // Aday listesi üretim ölçütünü İÇERİR ve tekildir.
    const ids = rows.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(PATTERN_METRIC_ID);
  });
});

describe("rastgele kontrol ve grup özeti", () => {
  it("rastgele çiftler deterministik ve yalnız aynı kutuplu", () => {
    const prev = [det(0, 0), det(2, 0), det(0, 2, { type: "metal", sign: 1 })];
    const next = [det(0.2, 0), det(2.2, 0.1)];
    const a = randomPairs(prev, next, { cellM: CELL, seed: 7 });
    const b = randomPairs(prev, next, { cellM: CELL, seed: 7 });
    expect(a).toEqual(b);
    expect(a.length).toBe(2);
    expect(a.every((sig) => Number.isFinite(sig.relLong))).toBe(true);
    // Farklı tohum farklı çiftler üretebilir ama sayı aynı kalır.
    expect(randomPairs(prev, next, { cellM: CELL, seed: 8 }).length).toBe(2);
    // Desen de taşınır: yoksa şans tabanında desen 0 görünürdü (ölçüm hatası).
    expect(a[0].patternDiff).toBe(null);
    // Korelasyon 3 ortak kutu ister: aynı profille desen farkı 0.
    const profile = { 3: { bins: 3, z: [1, 2, 3], counts: [1, 1, 1] }, 5: null };
    const patterned = randomPairs(prev, next, {
      cellM: CELL,
      seed: 7,
      prevPatterns: prev.map(() => profile),
      nextPatterns: next.map(() => profile),
    });
    expect(patterned.every((sig) => sig.patternDiff === 0 && sig.patternBins === 3)).toBe(true);
  });

  it("grup özeti: bant oranı, medyanlar ve ölçülen derinlik sayısı", () => {
    const groups = {
      korunan: [
        { band: true, relLong: 0, relShort: 0, strengthRel: 0, zRel: 0, depthM: 0.1, depthKnown: true, gapCells: 0 },
        { band: true, relLong: 0.2, relShort: 0.1, strengthRel: 0.2, zRel: 0.1, depthM: null, depthKnown: false, gapCells: 0 },
      ],
      rastgele: [
        { band: false, relLong: 0.8, relShort: 0.5, strengthRel: 0.6, zRel: 0.4, depthM: null, depthKnown: false, gapCells: 3 },
      ],
    };
    const out = summarisePairGroups(groups);
    expect(out.korunan.count).toBe(2);
    expect(out.korunan.bandShare).toBe(1);
    expect(out.korunan.relLong.median).toBe(0.1);
    expect(out.korunan.depthKnown).toBe(1);
    expect(out.rastgele.bandShare).toBe(0);
    expect(summarisePairGroups({}).korunan).toBeUndefined();
    expect(summarisePairGroups({ korunan: [] }).korunan.bandShare).toBe(null);
  });
});

describe("olası aynı cisim ayrımı", () => {
  it("sınırlar referanstan okunur; üç şart birlikte tutmazsa sayılmaz", () => {
    const groups = {
      korunan: [
        { band: true, relLong: 0.1, relShort: 0, strengthRel: 0, zRel: 0, depthM: null, depthKnown: false, gapCells: 0 },
        { band: true, relLong: 0.3, relShort: 0.1, strengthRel: 0.2, zRel: 0.1, depthM: null, depthKnown: false, gapCells: 0 },
      ],
      "bosluk-1h": [
        // Ölçü + güç referans p90 içinde ve bant uyumlu → olası aynı.
        { band: true, relLong: 0.2, relShort: 0.05, strengthRel: 0.1, zRel: 0.1, depthM: 0.1, depthKnown: true, gapCells: 0.5 },
        // Bant uyumu yok → sayılmaz.
        { band: false, relLong: 0.2, relShort: 0.2, strengthRel: 0.05, zRel: 0.1, depthM: null, depthKnown: false, gapCells: 0.5 },
        // Güç farkı referans p90'ın üstünde → sayılmaz.
        { band: true, relLong: 0.1, relShort: 0.05, strengthRel: 0.9, zRel: 0.3, depthM: null, depthKnown: false, gapCells: 0.5 },
      ],
    };
    const split = splitRescued(groups, "korunan");
    expect(split.korunan.longLimit).toBe(0.3);
    expect(split.korunan.strengthLimit).toBe(0.2);
    expect(split.korunan.plausible).toBe(2);
    expect(split["bosluk-1h"].plausible).toBe(1);
    expect(split["bosluk-1h"].plausibleShare).toBeCloseTo(0.333, 3);
    // Referans yoksa hüküm YOK (sayı uydurulmaz).
    expect(splitRescued({ "bosluk-1h": [{ band: true, relLong: 0, strengthRel: 0 }] }, "korunan")["bosluk-1h"].plausible).toBe(null);
  });

  it("desen şartı da referansın p90'ından okunur (desen yoksa sayılmaz)", () => {
    const groups = {
      korunan: [
        { band: true, relLong: 0.1, relShort: 0, strengthRel: 0.1, zRel: 0, depthM: null, depthKnown: false, gapCells: 0, patternDiff: 0.1 },
        { band: true, relLong: 0.2, relShort: 0, strengthRel: 0.2, zRel: 0, depthM: null, depthKnown: false, gapCells: 0, patternDiff: 0.3 },
      ],
      "bosluk-1h": [
        { band: true, relLong: 0.1, relShort: 0, strengthRel: 0.1, zRel: 0, depthM: null, depthKnown: false, gapCells: 0.5, patternDiff: 0.2 },
        { band: true, relLong: 0.1, relShort: 0, strengthRel: 0.1, zRel: 0, depthM: null, depthKnown: false, gapCells: 0.5, patternDiff: 1.2 },
        { band: true, relLong: 0.1, relShort: 0, strengthRel: 0.1, zRel: 0, depthM: null, depthKnown: false, gapCells: 0.5, patternDiff: null },
      ],
    };
    const split = splitRescued(groups, "korunan");
    expect(split.korunan.patternLimit).toBe(0.3);
    expect(split["bosluk-1h"].plausible).toBe(3);
    expect(split["bosluk-1h"].plausiblePattern).toBe(1);
    expect(split["bosluk-1h"].plausiblePatternShare).toBeCloseTo(0.333, 3);
  });
});

describe("satır metni", () => {
  it("aralığı, taban ekle/çek ve kimlik kaybını tek satırda yazar", () => {
    const row = { name: "kayit.bin", intervalMs: 2500 };
    const summary = summariseMatching([
      {
        rules: [{ id: "korunan", added: 3, dropped: 2, rescued: 0, rescuedGaps: [], rescuedCells: [] }],
        lost: [{ gapM: 0.1, gapCells: 0.5, sizeBand: true }],
      },
    ]);
    const text = identityRowText(row, summary);
    expect(text).toContain("2500 ms");
    expect(text).toContain("taban ekle 3 / çek 2");
    expect(text).toContain("kimlik kaybı 1");
    expect(text).toContain("≤1 hücre 1");
  });
});

describe.skipIf(!RUN)("defter eşleştirmesi — gerçek kayıt koşumu", () => {
  it("adayları ölçer, havuz özetini ve raporu yazar", () => {
    const result = runLedgerIdentityProbe({
      limit: Number(process.env.VOTEX_CHURN_LIMIT || 3),
      seconds: Number(process.env.VOTEX_LEDGER_SECONDS || 60),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.intervalMs).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
    expect(result.pooled.rules.map((row) => row.id)).toEqual(MATCH_RULES.map((rule) => rule.id));
    const measured = result.records.filter((rec) => (rec.comparisons || []).length);
    expect(measured.length, "hiçbir kayıtta karşılaştırma yok").toBeGreaterThan(0);
    // BOŞLUK kuralları tabanın üst kümesidir (kesişen kutunun boşluğu 0'dır):
    // churn DÜŞER ve kurtarılan çift vardır. MERKEZ kuralları ölçü bandı
    // istediği için tabandan DAHA DAR olabilir (churn artabilir) — bu bir hata
    // değil, adayın kendi kuralıdır; rapor ikisini yan yana yazar.
    const baseline = result.pooled.rules[0];
    const gapRules = result.pooled.rules.filter((row) => row.id.startsWith("bosluk-"));
    expect(gapRules.length).toBe(2);
    for (const row of gapRules) {
      expect(row.churn).toBeLessThanOrEqual(baseline.churn);
      expect(row.rescued).toBeGreaterThan(0);
    }
    for (const row of result.pooled.rules) {
      expect(row.rescued).toBeGreaterThanOrEqual(0);
      expect(row.added).toBeGreaterThanOrEqual(0);
    }
  }, 600_000);
});
