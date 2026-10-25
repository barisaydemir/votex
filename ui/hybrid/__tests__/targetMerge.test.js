/**
 * targetMerge.test.js — ELIC ölçümü + füzyon aynı cismi gösterdiğinde tek bulgu.
 *
 * Kilitlenen sözleşme:
 *   • Aynı tür ailesinde ayak izleri örtüşen (ve derinliği uyumlu) füzyon tespiti
 *     sahneye AYRICA çizilmez, ölçülü yapı kalır;
 *   • eşleşen kaynaklar satırda/kartta KANIT olarak yazılır ("ELIC + füzyon",
 *     kaç füzyon tespiti birleşti);
 *   • anomali ALANI (BÖLGE), farklı tür, uzak derinlik ve konumu/ölçüsü
 *     okunamayan tespit eşleşmez — uydurma birleştirme yok.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  applyMergedConfidence,
  combinedConfidence,
  consolidateTargets,
  mergedTargetEvidence,
  targetConflict,
  targetFamily,
} from "../targetMerge.js";
import { elicitFrameDetections } from "../elicStructures.js";
import { drawStructures } from "../unifiedAnalysis.js";
import { calculateSensitivityParameters } from "../sensitivity.js";
import {
  formatObjectRow,
  hybridObjectRows,
  measuredSignalOf,
  objectCardFields,
} from "../objectSummary.js";

/** Ölçülü tünel: çerçeve metresinde 24 m uzunluğunda hat. */
const measuredTunnel = (overrides = {}) => ({
  type: "tunnel",
  ref: { kind: "tunnel" },
  x: 0,
  z: 0,
  widthM: 1.2,
  x0: -12,
  z0: 0,
  x1: 12,
  z1: 0,
  depth: 3,
  depthKnown: true,
  ...overrides,
});

const fusionTunnel = (overrides = {}) => ({
  type: "tunnel",
  x: 2,
  z: 0,
  widthM: 3,
  lengthM: 2,
  depth: 3.4,
  depthKnown: true,
  ...overrides,
});

describe("targetMerge — eşleşme kuralı", () => {
  it("aynı hattaki füzyon tespiti ölçülü tünelin kopyasıdır", () => {
    const measured = measuredTunnel();
    const fusion = fusionTunnel();
    const out = consolidateTargets({
      elicDetections: [measured],
      fusionDetections: [fusion],
    });
    expect(out.matched).toBe(1);
    expect(out.fusionDrawn).toHaveLength(0);
    expect(out.evidence.get(measured.ref)).toMatchObject({
      sources: ["elic", "fusion"],
      fusionCount: 1,
      depthCompared: true,
    });
    expect(out.note).toContain("tek bulgu");
  });

  it("farklı tür ailesi (metal ↔ tünel) birleşmez", () => {
    const out = consolidateTargets({
      elicDetections: [measuredTunnel()],
      fusionDetections: [fusionTunnel({ type: "metal" })],
    });
    expect(out.matched).toBe(0);
    expect(out.fusionDrawn).toHaveLength(1);
    expect(out.evidence.size).toBe(0);
  });

  it("derinlik farkı 2,5 m'yi aşarsa ayrı hedeftir", () => {
    const out = consolidateTargets({
      elicDetections: [measuredTunnel({ depth: 2 })],
      fusionDetections: [fusionTunnel({ depth: 8 })],
    });
    expect(out.matched).toBe(0);
    expect(out.fusionDrawn).toHaveLength(1);
  });

  it("anomali ALANI (BÖLGE) obje gibi birleştirilmez, çizilmeye devam eder", () => {
    const out = consolidateTargets({
      elicDetections: [measuredTunnel()],
      fusionDetections: [fusionTunnel({ region: true })],
    });
    expect(out.matched).toBe(0);
    expect(out.fusionDrawn).toHaveLength(1);
  });

  it("uzaktaki füzyon tespiti çizilir", () => {
    const out = consolidateTargets({
      elicDetections: [measuredTunnel()],
      fusionDetections: [fusionTunnel({ x: 200, z: 200 })],
    });
    expect(out.matched).toBe(0);
    expect(out.fusionDrawn).toHaveLength(1);
  });

  it("aynı ölçülü hedefe düşen iki füzyon tespiti tek kanıtta toplanır", () => {
    const measured = measuredTunnel();
    const out = consolidateTargets({
      elicDetections: [measured],
      fusionDetections: [fusionTunnel(), fusionTunnel({ type: "tunnel", x: 3, z: 0.2, depth: 3.8 })],
    });
    expect(out.matched).toBe(2);
    expect(out.fusionDrawn).toHaveLength(0);
    expect(out.evidence.get(measured.ref).fusionCount).toBe(2);
  });

  it("konumu/ölçüsü okunamayan tespit eşleşmez", () => {
    const out = consolidateTargets({
      elicDetections: [measuredTunnel()],
      fusionDetections: [{ type: "tunnel", depth: 3, depthKnown: true }],
    });
    expect(out.matched).toBe(0);
    expect(out.fusionDrawn).toHaveLength(1);
  });

  it("derinliği ölçülmemiş tarafta karar ayak izinden gelir ve kanıt bunu söyler", () => {
    const measured = measuredTunnel({ depth: null, depthKnown: false });
    const out = consolidateTargets({
      elicDetections: [measured],
      fusionDetections: [fusionTunnel()],
    });
    expect(out.matched).toBe(1);
    expect(out.evidence.get(measured.ref).depthCompared).toBe(false);
  });

  it("tür ailesi oda/boşluk/şaftı aynı kapta toplar", () => {
    expect(targetFamily("chamber")).toBe("cavity");
    expect(targetFamily("void")).toBe("cavity");
    expect(targetFamily("shaft")).toBe("cavity");
    expect(targetFamily("tunnel")).toBe("tunnel");
    expect(targetFamily("metal")).toBe("metal");
  });
});

describe("obje satırı — kaynaklar kanıt olarak", () => {
  const measured = {
    cx: 0.5,
    cy: 0.5,
    widthM: 4,
    lengthM: 3,
    topFromSurfaceM: 2,
    confidence: 0.9,
  };

  const rowsWith = (evidence) => hybridObjectRows({
    elicStructures: { chambers: [measured], tunnels: [], metals: [], waters: [] },
    fusionDetections: [],
    crossSourceEvidence: evidence,
  }).rows;

  it("birleşen satır 'ELIC + füzyon' yazar, kart kanıtı söyler", () => {
    const evidence = new Map([[
      measured,
      { sources: ["elic", "fusion"], fusionCount: 2, fusionTypes: ["chamber"], depthCompared: true },
    ]]);
    const rows = rowsWith(evidence);
    expect(rows).toHaveLength(1);
    expect(rows[0].sources).toEqual(["ELIC", "füzyon"]);
    expect(formatObjectRow(rows[0], 1)).toContain("ELIC + füzyon");
    const card = objectCardFields(rows[0]);
    expect(card.find((f) => f.label === "Kaynak").value).toBe("ELIC + füzyon");
    expect(card.find((f) => f.label === "Kanıt").value).toContain("2 füzyon tespiti");
  });

  it("UÇTAN UCA: ölçülü oda + aynı yerdeki füzyon → tek satır, tek gövde, kaynak kanıtı", () => {
    const raw = { cx: 0.5, cy: 0.5, widthM: 4, lengthM: 3, topFromSurfaceM: 2, confidence: 0.9 };
    // Gerçek taşıma yolu (ELIC ölçüsü → metraj çerçevesi) — kopya hesap yok.
    const framed = elicitFrameDetections({
      structures: { chambers: [raw] },
      extent: { widthM: 30, lengthM: 30 },
      frame: { widthM: 30, lengthM: 30 },
    });
    const fusion = { type: "chamber", x: 0, z: 0, widthM: 5, lengthM: 4, depth: 2.2, depthKnown: true };
    const merged = consolidateTargets({ elicDetections: framed.detections, fusionDetections: [fusion] });
    expect(merged.matched).toBe(1);
    expect(merged.fusionDrawn).toHaveLength(0);

    // Liste: tek satır, iki kaynak kanıt olarak.
    const rows = hybridObjectRows({
      elicStructures: { chambers: [raw] },
      fusionDetections: merged.fusionDrawn,
      crossSourceEvidence: merged.evidence,
    }).rows;
    expect(rows).toHaveLength(1);
    expect(formatObjectRow(rows[0], 1)).toContain("ELIC + füzyon");

    // Sahne: birleşen füzyon kopyası çizilmez → tek gövde.
    const group = new THREE.Group();
    drawStructures(group, [...merged.fusionDrawn, ...framed.detections], 30);
    const bodies = [];
    group.traverse((obj) => { if (obj.userData?.drawn) bodies.push(obj); });
    expect(bodies).toHaveLength(1);
    expect(rows[0].ref).toBe(bodies[0].userData.structure);
  });

  it("kanıt yoksa satır yalnız ELIC yazar, kartta Kanıt alanı olmaz", () => {
    const rows = rowsWith(null);
    expect(rows[0].sources).toEqual(["ELIC"]);
    expect(formatObjectRow(rows[0], 1)).toContain("ELIC");
    expect(formatObjectRow(rows[0], 1)).not.toContain("füzyon");
    expect(objectCardFields(rows[0]).some((f) => f.label === "Kanıt")).toBe(false);
  });
});

/**
 * BİRLEŞİK GÜVEN — iki bağımsız kaynak aynı hedefte.
 *
 * Sözleşme: tek kaynaklı bulgu kendi güvenini taşır; ELIC + füzyon aynı cismi
 * gösterdiğinde güven iki ölçümden YENİDEN türetilir (1 − Π(1 − p)) — böylece
 * "aynı yer, iki ölçüm" ile "tek ölçüm" aynı yüzdeyi almaz, birleşik güven tek
 * kanalın altına düşmez ve 1'e ulaşmaz. Aynı kaynağın iki tespiti (iki füzyon
 * kümesi) bağımsız sayılmaz: füzyon tarafı tek kanal olarak ortalamasıyla girer.
 */
describe("targetMerge — birleşik güven kuralı", () => {
  it("tek kanal gücünü aynen verir, iki kanal birleşimi her ikisinden yüksektir", () => {
    expect(combinedConfidence([0.79])).toBeCloseTo(0.79, 6);
    expect(combinedConfidence([])).toBeNull();
    const both = combinedConfidence([0.79, 0.46]);
    expect(both).toBeCloseTo(1 - 0.21 * 0.54, 6);
    expect(both).toBeGreaterThan(0.79);
    expect(both).toBeLessThan(1);
  });

  it("eşleşme yoksa güven kaydın kendisidir (birleşik değil)", () => {
    const out = mergedTargetEvidence({ measured: 0.79, evidence: null });
    expect(out.value).toBeCloseTo(0.79, 6);
    expect(out.combined).toBe(false);
    expect(out.parts).toEqual([{ key: "elic", value: 0.79 }]);
  });

  it("ELIC + füzyon aynı hedefte güven iki ölçümden türetilir", () => {
    const out = mergedTargetEvidence({
      measured: 0.79,
      evidence: { fusionCount: 1, fusionConfidences: [0.46] },
    });
    expect(out.combined).toBe(true);
    expect(out.value).toBeCloseTo(0.8866, 4);
    expect(out.parts.map((p) => p.key)).toEqual(["elic", "fusion"]);
  });

  it("iki füzyon tespiti TEK kanal sayılır (aynı ölçüm bağımsız değil)", () => {
    const one = mergedTargetEvidence({ measured: 0.79, evidence: { fusionCount: 1, fusionConfidences: [0.46] } });
    const two = mergedTargetEvidence({
      measured: 0.79,
      evidence: { fusionCount: 2, fusionConfidences: [0.46, 0.46] },
    });
    // Aynı değerin iki kez çarpılması güveni şişirmez: füzyon ortalaması girer.
    expect(two.value).toBeCloseTo(one.value, 6);
    expect(two.parts.find((p) => p.key === "fusion")).toMatchObject({ value: 0.46, count: 2 });
  });

  it("ölçülemeyen kanal 0 sayılmaz", () => {
    const out = mergedTargetEvidence({
      measured: null,
      evidence: { fusionCount: 1, fusionConfidences: [0.46] },
    });
    expect(out.combined).toBe(false);
    expect(out.value).toBeCloseTo(0.46, 6);
  });

  it("eşleşme güveni eşikler önünde bir adım yukarı taşır: aday → güçlü", () => {
    const params = calculateSensitivityParameters(50);
    const single = mergedTargetEvidence({ measured: 0.62, evidence: null });
    const dual = mergedTargetEvidence({ measured: 0.62, evidence: { fusionCount: 1, fusionConfidences: [0.46] } });
    expect(single.value).toBeLessThan(params.confirmedConf);
    expect(dual.value).toBeGreaterThanOrEqual(params.confirmedConf);
  });
});

describe("birleşik güven — satır, kart ve sahne aynı sayı", () => {
  const measured = { cx: 0.5, cy: 0.5, widthM: 4, lengthM: 3, topFromSurfaceM: 2, confidence: 0.62 };
  const evidence = new Map([[
    measured,
    { sources: ["elic", "fusion"], fusionCount: 1, fusionTypes: ["chamber"], depthCompared: true, fusionConfidences: [0.46] },
  ]]);

  it("tek kaynaklı satır %62, birleşik satır %79 — aynı yüzde alınmıyor", () => {
    const single = hybridObjectRows({ elicStructures: { chambers: [measured] }, fusionDetections: [] }).rows[0];
    const dual = hybridObjectRows({
      elicStructures: { chambers: [measured] },
      fusionDetections: [],
      crossSourceEvidence: evidence,
    }).rows[0];
    expect(single.confidencePct).toBe(62);
    expect(dual.confidencePct).toBe(79);
    expect(dual.confidencePct).toBeGreaterThan(single.confidencePct);
    expect(single.tier).toBe("candidate");
    expect(dual.tier).toBe("confirmed");
    // Gerekçe metni iki ölçümü de yazar; tek kaynakta uydurma gerekçe yok.
    expect(single.confidenceWhy).toBeNull();
    expect(dual.confidenceWhy).toBe("ELIC %62 + füzyon %46 → birleşik güven %79 (iki bağımsız ölçüm)");
  });

  it("kart Kanıt alanı birleşik güvenin türetildiği iki ölçümü yazar", () => {
    const dual = hybridObjectRows({
      elicStructures: { chambers: [measured] },
      fusionDetections: [],
      crossSourceEvidence: evidence,
    }).rows[0];
    const card = objectCardFields(dual);
    expect(card.find((f) => f.label === "Güven").value).toBe("%79 · güçlü");
    const kanit = card.find((f) => f.label === "Kanıt").value;
    expect(kanit).toContain("1 füzyon tespiti");
    expect(kanit).toContain("ELIC %62 + füzyon %46 → birleşik güven %79");
    expect(kanit).toContain("tek bulgu");
  });

  it("UÇTAN UCA: sahne gövdesinin güveni ve kovası liste satırıyla aynı", () => {
    const raw = { cx: 0.5, cy: 0.5, widthM: 4, lengthM: 3, topFromSurfaceM: 2, confidence: 0.62 };
    const framed = elicitFrameDetections({
      structures: { chambers: [raw] },
      extent: { widthM: 30, lengthM: 30 },
      frame: { widthM: 30, lengthM: 30 },
    });
    const fusion = { type: "chamber", x: 0, z: 0, widthM: 5, lengthM: 4, depth: 2.2, depthKnown: true, confidence: 0.46, tier: "candidate" };
    const merged = consolidateTargets({ elicDetections: framed.detections, fusionDetections: [fusion] });
    // Sahne tarafı: germe öncesi kademe "aday"dı; birleşik güven onu yükseltir.
    expect(framed.detections[0].tier).toBe("candidate");
    const updated = applyMergedConfidence(
      framed.detections,
      merged.evidence,
      calculateSensitivityParameters(50),
      (det) => measuredSignalOf(det?.ref),
    );
    expect(updated).toBe(1);
    expect(framed.detections[0].confidence).toBeCloseTo(0.7948, 4);
    expect(framed.detections[0].tier).toBe("confirmed");

    // Liste tarafı aynı kararı okur: aynı yüzde, aynı kademe.
    const row = hybridObjectRows({
      elicStructures: { chambers: [raw] },
      fusionDetections: merged.fusionDrawn,
      crossSourceEvidence: merged.evidence,
    }).rows[0];
    expect(row.confidencePct).toBe(Math.round(framed.detections[0].confidence * 100));
    expect(row.tier).toBe(framed.detections[0].tier);

    // Sahne: tek gövde, gövdenin kanıtı listedeki satırla aynı ref.
    const group = new THREE.Group();
    drawStructures(group, [...merged.fusionDrawn, ...framed.detections], 30);
    const bodies = [];
    group.traverse((obj) => { if (obj.userData?.drawn) bodies.push(obj); });
    expect(bodies).toHaveLength(1);
    expect(bodies[0].userData.structure).toBe(row.ref);
  });

  it("eşleşmeyen ölçülü yapı birleşik güven almaz", () => {
    const other = { cx: 0.1, cy: 0.1, widthM: 2, lengthM: 2, topFromSurfaceM: 5, confidence: 0.62 };
    const rows = hybridObjectRows({
      elicStructures: { chambers: [measured, other] },
      fusionDetections: [],
      crossSourceEvidence: evidence,
    }).rows;
    const byRef = new Map(rows.map((r) => [r.ref, r]));
    expect(byRef.get(measured).confidencePct).toBe(79);
    expect(byRef.get(other).confidencePct).toBe(62);
    expect(byRef.get(other).confidenceWhy).toBeNull();
  });
});

/**
 * ÇELİŞKİ UYARISI — birleşen iki ölçüm birbirini tutmuyorsa gizlenmez.
 *
 * Birleşme kapısı (≥ %30 örtüşme, ≤ 2,5 m derinlik farkı) aynı cismin iki
 * ölçümünü tek bulguda toplar; ama 2,1 m ↔ 3,2 m derinlik ya da kaymış merkez
 * operatör için çelişkidir. Eşikler kapıdan türetilir (derinlikte kapının yarısı
 * 1,25 m ya da derinliğin yarısı; konumda küçük kutunun yarı köşegeni) — mutlak
 * metre uydurulmaz. Ölçülemeyen eksen çelişki üretmez; çelişki yoksa satır/kart
 * uyarı YAZMAZ.
 */
describe("targetMerge — ölçüm çelişkisi", () => {
  it("derinlik farkı derinliğin yarısını aşarsa çelişki (ölçülen değerler raporlanır)", () => {
    const c = targetConflict(measuredTunnel({ depth: 2.1 }), fusionTunnel({ depth: 3.2 }));
    expect(c.conflict).toBe(true);
    expect(c.depthConflict).toBe(true);
    expect(c.depthGapM).toBeCloseTo(1.1, 6);
    expect(c.measuredDepth).toBeCloseTo(2.1, 6);
    expect(c.fusionDepth).toBeCloseTo(3.2, 6);
  });

  it("yakın ölçümler çelişki sayılmaz", () => {
    const c = targetConflict(measuredTunnel({ depth: 2.0 }), fusionTunnel({ depth: 2.2, x: 0, z: 0 }));
    expect(c.conflict).toBe(false);
    expect(c.depthConflict).toBe(false);
    expect(c.shiftConflict).toBe(false);
  });

  it("merkez küçük kutunun yarı köşegeninden fazla kaymışsa çelişki", () => {
    // Ölçülü hat: 24 m uzunluğunda, 1,2 m genişlikte koridor; küçük kutu (füzyon)
    // 4 × 4 m → yarı köşegen ≈ 2,24 m. 3 m'lik kayma bunu aşar, örtüşme hâlâ %50.
    const measured = measuredTunnel();
    const fusion = fusionTunnel({ x: 3, z: 0, widthM: 4, lengthM: 4, depth: 3 });
    const merged = consolidateTargets({ elicDetections: [measured], fusionDetections: [fusion] });
    expect(merged.matched).toBe(1);
    const c = merged.evidence.get(measured.ref).conflict;
    expect(c.shiftConflict).toBe(true);
    expect(c.shiftM).toBeCloseTo(3, 6);
    // Sınır = küçük kutunun yarı köşegeni: 4 × 1,2 m (füzyonun 4 m'lik kenarı ile
    // tünelin 1,2 m'lik koridor genişliğinin küçüğü) → ≈ 2,09 m.
    expect(c.shiftLimitM).toBeCloseTo(Math.hypot(4, 1.2) / 2, 6);
  });

  it("ölçüsü okunamayan taraf nokta olduğu için konum çelişkisi üretmez", () => {
    // Füzyon tespiti yalnız merkez taşır (ölçü yok): kutu 0,1 m'lik nokta.
    const c = targetConflict(measuredTunnel(), { type: "tunnel", x: 6, z: 0, depth: 3, depthKnown: true });
    expect(c.shiftConflict).toBe(false);
    expect(c.depthConflict).toBe(false);
  });

  it("ölçülemeyen derinlik uydurma fark üretmez", () => {
    const c = targetConflict(measuredTunnel({ depth: null, depthKnown: false }), fusionTunnel({ depth: 12 }));
    expect(c.depthConflict).toBe(false);
    expect(c.depthGapM).toBeNull();
  });

  it("kanıt en ağır çelişkiyi saklar ve kaç eşleşmenin çeliştiğini sayar", () => {
    const measured = measuredTunnel({ depth: 2 });
    const merged = consolidateTargets({
      elicDetections: [measured],
      fusionDetections: [
        fusionTunnel({ x: 0, z: 0, depth: 2.3 }), // yakın: çelişki yok
        fusionTunnel({ x: 1, z: 0, depth: 3.1 }), // 1,1 m fark: çelişki
        fusionTunnel({ x: 0, z: 0, depth: 2.6 }), // 0,6 m: yakın
      ],
    });
    const ev = merged.evidence.get(measured.ref);
    expect(ev.fusionCount).toBe(3);
    expect(ev.conflictCount).toBe(1);
    expect(ev.conflict.depthGapM).toBeCloseTo(1.1, 6);
  });
});

describe("çelişki — satır işareti ve kart uyarısı", () => {
  const raw = { cx: 0.5, cy: 0.5, widthM: 4, lengthM: 3, topFromSurfaceM: 2.1, confidence: 0.7 };

  const mergedRows = (fusion) => {
    const framed = elicitFrameDetections({
      structures: { chambers: [raw] },
      extent: { widthM: 30, lengthM: 30 },
      frame: { widthM: 30, lengthM: 30 },
    });
    const merged = consolidateTargets({ elicDetections: framed.detections, fusionDetections: [fusion] });
    const rows = hybridObjectRows({
      elicStructures: { chambers: [raw] },
      fusionDetections: merged.fusionDrawn,
      crossSourceEvidence: merged.evidence,
    }).rows;
    return { merged, row: rows[0] };
  };

  it("ayrışan derinlik satırda işaretlenir, kartta ÖLÇÜLEN değerlerle yazılır", () => {
    const { row } = mergedRows({ type: "chamber", x: 0, z: 0, widthM: 5, lengthM: 4, depth: 3.2, depthKnown: true, confidence: 0.46 });
    expect(row.conflict).toBe(true);
    expect(row.conflictWhy).toContain("derinlik 2.1 m ↔ 3.2 m (1.1 m fark)");
    expect(row.conflictWhy).toContain("güven birleşik ama ölçümler çelişiyor");
    // Güven yine birleşik: çelişki birleşimi İPTAL ETMEZ, görünür kılar.
    expect(row.confidencePct).toBe(84);
    expect(formatObjectRow(row, 1)).toContain("⚠ ölçümler ayrışıyor");
    const card = objectCardFields(row);
    expect(card.find((f) => f.label === "Uyarı").value).toContain("derinlik 2.1 m ↔ 3.2 m");
  });

  it("yakın ölçümlerde uyarı yok (satır işareti ve kart alanı yazılmaz)", () => {
    const { row } = mergedRows({ type: "chamber", x: 0, z: 0, widthM: 5, lengthM: 4, depth: 2.3, depthKnown: true, confidence: 0.46 });
    expect(row.conflict).toBe(false);
    expect(row.conflictWhy).toBeNull();
    expect(formatObjectRow(row, 1)).not.toContain("ayrışıyor");
    expect(objectCardFields(row).some((f) => f.label === "Uyarı")).toBe(false);
  });
});
