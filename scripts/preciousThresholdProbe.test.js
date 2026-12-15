import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import {
  OXIDIZED_MORPHS,
  PRECIOUS_MORPH,
  THRESHOLD_FILE,
  defaultRoots,
  measure,
  morphologySpreadTable,
  preciousSamples,
  reportMarkdown,
  runtimeThresholdReads,
  separationAuc,
  thresholdAudit,
  thresholdOverlay,
  thresholdReferences,
} from "./preciousThresholdProbe.mjs";
import { SPREAD_OXIDIZED, SPREAD_SHARP } from "../ui/hybrid/metalSignature.js";

/**
 * Sonda sözleşmesi: eşik ölçümünün parçaları yalnız SAYI üretir, eşik yazmaz.
 * Gerçek arşiv koşumu opt-in'dir (`VOTEX_PRECIOUS_AUDIT=1`) — sıradan testte
 * makinenin arşivine bağımlılık kurulmaz.
 */

const tempDirs = [];
afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

const sample = (morphology, spreadRatio, extentRatio = 1) => ({
  caseId: "vaka",
  morphology,
  spreadRatio,
  extentRatio,
});

describe("separationAuc — değerli ↔ oksitlenmiş", () => {
  it("tam ayrışmada 1, ters düzende 0 verir", () => {
    const labels = [PRECIOUS_MORPH, PRECIOUS_MORPH, OXIDIZED_MORPHS[0], OXIDIZED_MORPHS[1]];
    // AUC "pozitif daha BÜYÜK" olasılığıdır; ters yön de tam ayrışmadır.
    expect(separationAuc([0.9, 1.0, 0.2, 0.3], labels).auc).toBe(1);
    expect(separationAuc([0.2, 0.3, 0.9, 1.0], labels).auc).toBe(0);
  });

  it("tek sınıf varsa AUC hesaplanmaz (null), sınıf sayıları raporlanır", () => {
    const out = separationAuc([0.5, 0.6], [PRECIOUS_MORPH, PRECIOUS_MORPH]);
    expect(out).toEqual({ auc: null, pos: 2, neg: 0 });
  });
});

describe("morphologySpreadTable", () => {
  it("morfoloji başına dağılımı ayırır; kanıtsız satır '(kanıt yok)' olur", () => {
    const rows = morphologySpreadTable([
      sample(PRECIOUS_MORPH, 0.4, 1),
      sample(PRECIOUS_MORPH, 0.6, 1.2),
      sample(OXIDIZED_MORPHS[0], 0.8, 1),
      sample("", 1.5, 2),
    ]);
    const precious = rows.find((r) => r.morphology === PRECIOUS_MORPH);
    expect(precious.n).toBe(2);
    // `describeNumbers` medyanı üst ortanca indeksinden okur (n=2 → 0,6).
    expect(precious.stats.median).toBe(0.6);
    expect(precious.morphologyClass).toBe("precious");
    expect(rows.find((r) => r.morphology === "(kanıt yok)").morphologyClass).toBe(null);
  });
});

describe("thresholdOverlay", () => {
  it("bantları ve seviyeleri eşiklerden okur (eşik kopyası yazmaz)", () => {
    const out = thresholdOverlay([
      sample(PRECIOUS_MORPH, SPREAD_SHARP),
      sample(OXIDIZED_MORPHS[0], (SPREAD_SHARP + SPREAD_OXIDIZED) / 2),
      sample(OXIDIZED_MORPHS[1], SPREAD_OXIDIZED),
      sample("", null),
    ]);
    expect(out.bands).toEqual({ sharp: 1, between: 1, oxidized: 1, unmeasured: 1 });
    expect(out.levels[PRECIOUS_MORPH].high).toBe(1);
    expect(out.levels[OXIDIZED_MORPHS[0]].uncertain).toBe(1);
    expect(out.levels[OXIDIZED_MORPHS[1]].low).toBe(1);
  });
});

describe("eşik dosyası denetimi", () => {
  it("referansları bulur, okuyucu desenini ayırır", () => {
    const root = mkdtempSync(join(tmpdir(), "votex-precious-ref-"));
    tempDirs.push(root);
    mkdirSync(join(root, "ui"), { recursive: true });
    writeFileSync(
      join(root, "ui", "reader.mjs"),
      'readFileSync(join(ROOT, "shared", "metalSignature.json"))\n',
      "utf-8",
    );
    writeFileSync(
      join(root, "ui", "comment.mjs"),
      '// shared/metalSignature.json yalnız yazılır\n',
      "utf-8",
    );
    const hits = thresholdReferences({ root });
    expect(hits).toHaveLength(2);
    expect(hits.filter((h) => h.file === "ui/reader.mjs")).toHaveLength(1);
  });

  it("çalışma anında eşik dosyası OKUNMAZ", async () => {
    const out = await runtimeThresholdReads();
    expect(out.reads).toBe(0);
    expect(out.paths).toEqual([]);
    // Modül kaynağında fs/okuma yüzeyi yok: import anı da kapsanır.
    expect(out.sourceClean).toBe(true);
  });

  // Denetim tüm depoyu tarar ve çalışma anı okumasını ayrı süreçte dener: tam
  // paket paralel koşarken 5 s'lik varsayılan pay doldu (ölçüldü 5,1 s +
  // "Test timed out in 5000ms"). Pay altyapı sınırıdır — iddialar aynen durur.
  it("denetim dosyanın yokluğunu, yazıcı/okuyucu yokluğunu ve modül sabitlerini raporlar", async () => {
    const audit = await thresholdAudit();
    expect(audit.file).toBe(THRESHOLD_FILE.replaceAll("\\", "/"));
    expect(audit.readers).toEqual([]);
    // Kalibrasyon yazıcısı kaldırıldı: dosyayı üreten kod da yok.
    expect(audit.writers).toEqual([]);
    expect(audit.runtime.reads).toBe(0);
    expect(audit.runtime.sourceClean).toBe(true);
    expect(audit.constants).toEqual({
      sharp: SPREAD_SHARP,
      oxidized: SPREAD_OXIDIZED,
      preciousClass: "precious",
    });
  }, 20_000);
});

describe("rapor", () => {
  it("AUC < 0,75'te eşik değişikliği önermez", () => {
    const md = reportMarkdown({
      samples: [sample(PRECIOUS_MORPH, 0.7)],
      tables: morphologySpreadTable([sample(PRECIOUS_MORPH, 0.7)]),
      overlay: thresholdOverlay([sample(PRECIOUS_MORPH, 0.7)]),
      auc: { auc: 0.65, pos: 1, neg: 3 },
      audit: { file: "shared/metalSignature.json", exists: false, references: [], readers: [], runtime: { reads: 0 } },
    });
    expect(md).toContain("AYIRMIYOR");
    expect(md).toContain("sayı değiştirilmedi");
  });

  it("preciousSamples okunamayan oranı null bırakır (0 uydurmaz)", () => {
    const [row] = preciousSamples([
      { caseId: "x", morphology: PRECIOUS_MORPH, engineSpreadRatio: null, extentRatio: null },
    ]);
    expect(row.spreadRatio).toBe(null);
    expect(row.morphologyClass).toBe("precious");
  });
});

describe.skipIf(!process.env.VOTEX_PRECIOUS_AUDIT)("gerçek arşiv koşumu (opt-in)", () => {
  it("metal kaydı ve ayrışma tablosu üretir; eşik DEĞİŞMEZ", async () => {
    const out = await measure({ roots: defaultRoots() });
    expect(out.samples.length).toBeGreaterThan(0);
    expect(out.tables.length).toBeGreaterThan(0);
    const total = out.tables.reduce((sum, row) => sum + row.n, 0);
    expect(total).toBe(out.samples.length);
    // Eşikler modüldeki sabitlerdir; koşum onları değiştirmez.
    expect(SPREAD_SHARP).toBe(0.6);
    expect(SPREAD_OXIDIZED).toBe(1.5);
  }, 120_000);
});
