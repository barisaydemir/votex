/**
 * recordingSegmentProbe.test.js — bölütleme kuralının SÖZLEŞMESİ + opt-in koşum.
 *
 * Kural testleri üretim sözlüğünü kilitler: boşluk açıklığı, yapı iddiası,
 * kompakt metal, defter yaşı, kimlik kaybı bastırması ve zorla kesme.
 * Gerçek kayıtlarda ölçüm opt-in: `VOTEX_SEGMENT_AUDIT=1`.
 */

import { describe, expect, it } from "vitest";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  SEGMENT_DEFAULTS,
  compactMetal,
  confirmedPasses,
  detectionSpan,
  runSegmentProbe,
  segmentSignificance,
  simulateSegments,
  summariseSegments,
  verifyRotateOnRealFile,
} from "./recordingSegmentProbe.mjs";
// Sonda kuralı KOPYALAMAZ: aynı üretim modülünü okur.
import * as production from "../ui/live/segmentTrigger.js";

const det = (over = {}) => ({
  type: "void",
  x: 1,
  z: 1,
  widthM: 1.2,
  lengthM: 0.9,
  sign: -1,
  ledger: { id: "a", firstPass: 1, lastPass: 1, misses: 0, stale: false },
  ...over,
});

const pass = (nowMs, detections) => ({ nowMs, detections });

describe("segmentSignificance — önemli bulgu kuralı", () => {
  it("ölçülmüş açıklığı olan boşluk bulgudur; gürültü çukuru değildir", () => {
    expect(segmentSignificance(det())).toMatchObject({ ok: true, kind: "void" });
    // 0,3 m < VOID_MIN_SPAN_M (0,5 m): kanıt taşımıyor.
    const noise = segmentSignificance(det({ widthM: 0.3, lengthM: 0.2 }));
    expect(noise.ok).toBe(false);
    expect(noise.why).toContain("gürültü");
  });

  it("oda/tünel YALNIZ yapı iddiası varsa bulgudur (aday yetmez)", () => {
    const candidate = det({ type: "chamber", symmetry: 0.72, symmetryReliable: true, symmetryColumns: 6 });
    expect(segmentSignificance(candidate).ok).toBe(false);
    const structure = det({ type: "chamber", symmetry: 0.95, symmetryReliable: true, symmetryColumns: 6 });
    expect(segmentSignificance(structure)).toMatchObject({ ok: true, kind: "chamber" });
    const tunnel = det({ type: "tunnel", symmetry: 0.94, symmetryReliable: true, symmetryColumns: 6, lengthM: 6 });
    expect(segmentSignificance(tunnel)).toMatchObject({ ok: true, kind: "tunnel" });
    // Simetri ölçülemediyse sınıf belirsiz — bölüt kesilmez.
    expect(segmentSignificance(det({ type: "tunnel", symmetry: null, symmetryReliable: false })).ok).toBe(false);
  });

  it("metal YALNIZ kompakt/değerli sınıfsa bulgudur; oksitlenmiş hale değildir", () => {
    expect(compactMetal({ type: "metal", metalSpread: 0.4 })).toBe(true);
    expect(compactMetal({ type: "metal", metalClass: "precious" })).toBe(true);
    expect(compactMetal({ type: "metal", metalSpread: 1.6 })).toBe(false);
    expect(compactMetal({ type: "chamber" })).toBe(false);
    expect(segmentSignificance(det({ type: "metal", metalSpread: 1.6 })).ok).toBe(false);
    expect(segmentSignificance(det({ type: "metal", metalSpread: 0.3 }))).toMatchObject({ ok: true, kind: "metal" });
  });

  it("türsüz tespit bulgu değildir (tür uydurulmaz)", () => {
    expect(segmentSignificance({}).ok).toBe(false);
  });
});

describe("detectionSpan / confirmedPasses", () => {
  it("açıklık ölçülen uzun kenardır; ölçü yoksa null", () => {
    expect(detectionSpan({ widthM: 1.2, lengthM: 3.4 })).toBe(3.4);
    expect(detectionSpan({})).toBeNull();
    expect(detectionSpan({ widthM: 0, lengthM: -1 })).toBeNull();
  });

  it("yaş defterin ilk/son turundan; bayat satır 0", () => {
    expect(confirmedPasses(det({ ledger: { id: "a", firstPass: 3, lastPass: 5 } }))).toBe(3);
    expect(confirmedPasses(det({ ledger: { id: "a", firstPass: 3, lastPass: 8, stale: true } }))).toBe(0);
    expect(confirmedPasses({})).toBe(1);
  });
});

describe("simulateSegments — onay, min süre, kimlik kaybı, zorla kesme", () => {
  const confirmed = (nowMs, id = "a", over = {}) =>
    pass(nowMs, [det({ ledger: { id, firstPass: 1, lastPass: 3 }, ...over })]);

  it("onay eşiği karşılanınca tek tetik + iki bölüt", () => {
    const result = simulateSegments([
      pass(2500, [det({ ledger: { id: "a", firstPass: 1, lastPass: 1 } })]),
      confirmed(5000),
      confirmed(7500),
    ], { confirmPasses: 3, minSegmentMs: 0, maxSegmentMs: 0 });
    expect(result.triggers).toHaveLength(1);
    expect(result.segments).toHaveLength(2);
    expect(result.triggers[0].kind).toBe("void");
  });

  it("aynı kimlik ikinci kez tetiklemez", () => {
    const result = simulateSegments([confirmed(2500), confirmed(5000)], {
      confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0,
    });
    expect(result.triggers).toHaveLength(1);
  });

  it("min süre dolmadan gelen bulgu BLOKE edilir (tek dosyaya katlanır)", () => {
    // İlk tetik 25 s'de (min 20 s dolmuş); ikincisi 5 s sonra → bölüt kesilmez.
    const result = simulateSegments([
      confirmed(25_000, "a"),
      confirmed(30_000, "b", { x: 8, z: 8 }),
    ], { confirmPasses: 1, minSegmentMs: 20_000, maxSegmentMs: 0 });
    expect(result.triggers).toHaveLength(1);
    expect(result.blockedByMin).toBe(1);
  });

  it("kimliği yenilenen AYNI cisim (kutu örtüşmesi) bastırılır", () => {
    const result = simulateSegments([
      confirmed(2500, "a"),
      confirmed(5000, "b"),
    ], { confirmPasses: 1, minSegmentMs: 0, suppressMs: 15_000, maxSegmentMs: 0 });
    expect(result.triggers).toHaveLength(1);
    expect(result.suppressed).toBe(1);
  });

  it("uzak cisim bastırılmaz", () => {
    const result = simulateSegments([
      confirmed(2500, "a"),
      confirmed(5000, "b", { x: 12, z: 12 }),
    ], { confirmPasses: 1, minSegmentMs: 0, suppressMs: 15_000, maxSegmentMs: 0 });
    expect(result.triggers).toHaveLength(2);
  });

  it("zorla kesme yalnız max süreyi aşan bölütü böler", () => {
    const result = simulateSegments([confirmed(100_000)], {
      confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 40_000,
    });
    expect(result.maxSegmentCloses).toBeGreaterThan(0);
    expect(result.segments.every((s) => s.durationMs <= 40_000)).toBe(true);
  });

  it("kural üretim modülünden gelir (kopya eşik yok)", () => {
    expect(SEGMENT_DEFAULTS).toBe(production.SEGMENT_POLICY_DEFAULTS);
    expect(segmentSignificance).toBe(production.segmentSignificance);
    expect(confirmedPasses).toBe(production.confirmedPasses);
    expect(compactMetal).toBe(production.compactMetal);
    expect(detectionSpan).toBe(production.detectionSpan);
  });

  it("GERÇEK dosya dönüşü: kesim satır sınırında, satır toplamı korunur", () => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "votex-rotate-")), "a.bin");
    // 6 tam satır + yarım satır (Rust carry ölçümü).
    fs.writeFileSync(tmp, "r1\nr2\nr3\nr4\nr5\nr6\npart");
    const passes = [
      pass(2500, [det({ ledger: { id: "a", firstPass: 1, lastPass: 1 } })]),
      pass(5000, [det({ ledger: { id: "a", firstPass: 1, lastPass: 3 } })]),
      pass(7500, [det({ ledger: { id: "b", firstPass: 1, lastPass: 3 }, x: 9, z: 9 })]),
    ].map((p, i) => ({ ...p, points: i === 1 ? 3 : i === 2 ? 5 : 2 }));
    const check = verifyRotateOnRealFile(tmp, { passes }, {
      confirmPasses: 1, minSegmentMs: 0, maxSegmentMs: 0,
    });
    expect(check.triggers).toBe(2);
    expect(check.cuts.length).toBe(2);
    expect(check.parts).toBe(3);
    // Satırlar bölünmedi: her parça tam satırlardan oluşur ve toplam 6 satır.
    // Kesimler 2. ve 5. satır sonunda (passes sırasıyla): 2 + 3 + 1 satır.
    expect(check.rowCounts).toEqual([2, 3, 1]);
    expect(check.rows).toBe(6);
    expect(check.carryBytes).toBe(4);
    // BAYT MUHASEBESİ: parça toplamı dosya boyutuna eşit (kayıp/çoğalma yok).
    expect(check.partBytes.reduce((a, b) => a + b, 0)).toBe(fs.statSync(tmp).size);
    expect(check.ok).toBe(true);
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  });

  it("ölçüm yoksa özet sayı UYDURMAZ", () => {
    const empty = summariseSegments({ segments: [], triggers: [], spanMs: 0 });
    expect(empty).toMatchObject({ segments: 0, triggers: 0, perMinute: null, durationMedianS: null });
    expect(SEGMENT_DEFAULTS.confirmPasses).toBe(3);
  });
});

describe.runIf(process.env.VOTEX_SEGMENT_AUDIT === "1")("gerçek kayıtlarda ölçüm", () => {
  it("bölütleme adaylarını ölçer ve raporu yazar", () => {
    const out = runSegmentProbe({});
    expect(out.reportPath).toBeTruthy();
    expect(out.rows.length).toBeGreaterThan(0);
    for (const row of out.rows) {
      expect(row.summary.segments).toBeGreaterThan(0);
    }
    // GERÇEK .bin dönüşü: her kayıtta parça toplamı dosya boyutuna eşit,
    // kesimler satır sınırında — "geçti" demek için kanıt şart.
    expect(out.rotateChecks.length).toBeGreaterThan(0);
    for (const check of out.rotateChecks) {
      expect(check.ok).toBe(true);
      expect(check.partBytes.reduce((a, b) => a + b, 0)).toBe(check.bytes);
      expect(check.cuts.length).toBe(check.parts - 1);
    }
  }, 900_000);
});
