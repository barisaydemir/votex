#!/usr/bin/env node
/**
 * offlineConsensusProbe.mjs — iki dedektör uzlaşmasının ÇEVRİMDIŞI ölçümü.
 *
 * ÜRETİM `crossValidate` + `findConsensusDetections` yolunu bilinen çiftler
 * üzerinde koşar; bu iki dedektörün konsensüsünü beklenenle karşılaştırır.
 * Canlı `hybridEngine` bu doğrulamayı IMPORT ETMEZ: CPU bütçesi çelişkisi
 * çevrimdışı koşumla ayrılır.
 *
 * Bu bir SAHA doğruluk ölçümü DEĞİLDİR: beklenen çiftler elle kurulmuş
 * bilinen çiftlerdir, gerçek dedektör çıktısı değildir. CPU süresi Node'da
 * ölçülür; tarayıcı/worker ya da canlı tur değildir.
 *
 * ÇALIŞTIRMA (düz `node` JSON importu yüzünden olmaz; vitest):
 *   VOTEX_OFFLINE_CONSENSUS_AUDIT=1 npx vitest run scripts/offlineConsensusProbe.test.js
 * Çıktı: reports/canli-sinyal/offline-konsensus.md
 */

import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import {
  OFFLINE_CONSENSUS_BUDGET_MS,
  OFFLINE_CONSENSUS_MAX_PAIRS,
  runOfflineConsensus,
} from "../ui/hybrid/offlineConsensus.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (value, digits = 3) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);
const pct = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `${String(round(n * 100, 1)).replace(".", ",")}%`;
};

const det = (x, y, type = "oda") => ({
  x, y, type, depth: 5, magnetic: 300, confidence: 0.8,
});

const exact = (count, offset = 0) => Array.from({ length: count }, (_, i) => det(
  offset + i * 1.2,
  offset + (i * 0.7) % 12,
  i % 3 === 0 ? "oda" : i % 3 === 1 ? "tunnel" : "metal",
));

const exactCase = (id, count) => {
  const list = exact(count);
  return {
    id,
    imageDetections: list.map((d) => ({ ...d })),
    csvDetections: list.map((d) => ({ ...d, x: d.x + 0.1, y: d.y + 0.1 })),
    expected: list.map((d) => ({ ...d, x: d.x + 0.05, y: d.y + 0.05 })),
  };
};

export function runOfflineConsensusProbe() {
  const cases = [
    exactCase("bilinen-2", 2),
    exactCase("bilinen-3", 3),
    exactCase("sinir-141", 141),
  ];

  const result = runOfflineConsensus({
    cases,
    maxPairs: OFFLINE_CONSENSUS_MAX_PAIRS,
    budgetMs: OFFLINE_CONSENSUS_BUDGET_MS,
    clock: () => performance.now(),
  });

  const lines = [
    "# Canlı sinyal — iki dedektör uzlaşması çevrimdışı doğrulaması (Fikir 12)",
    "",
    `- Amaç: iki dedektörün (` + "`image`" + ` + ` + "`CSV`" + `) konsensüsünü canlı CPU bütçesinden AYIRMAK.`,
    `- Toplam çift: **${result.totalPairs.toLocaleString("tr-TR")} / ${result.maxPairs.toLocaleString("tr-TR")}**`,
    `- Durum: **${result.cases.length}** · tümü geçti mi: **${result.summary?.allPassed ? "evet" : "hayır"}**`,
    `- CPU: **${result.elapsedMs ?? "—"} ms / ${result.budgetMs} ms**`
      + ` · bütçe aşıldı mı: **${result.overBudget === null ? "ölçülemedi" : result.overBudget ? "EVET" : "hayır"}**`,
    `- TP / FP / FN: **${result.summary?.tp ?? "—"} / ${result.summary?.fp ?? "—"} / ${result.summary?.fn ?? "—"}**`
      + ` · precision **${pct(result.summary?.precision)}** · recall **${pct(result.summary?.recall)}**`
      + ` · F1 **${pct(result.summary?.f1)}**`,
    "",
    "## Durumlar",
    "",
    "| durum | çift | TP | FP | FN | precision | recall | F1 | geçti |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---|",
  ];

  for (const item of result.cases) {
    lines.push(
      `| ${item.id} | ${item.pairs.toLocaleString("tr-TR")} | ${item.tp} | ${item.fp} | ${item.fn}`
      + ` | ${pct(item.precision)} | ${pct(item.recall)} | ${pct(item.f1)}`
      + ` | ${item.passed ? "✅" : "⛔"} |`,
    );
  }

  if (result.skipped.length > 0) {
    lines.push("", "## Atlananlar", "");
    for (const entry of result.skipped) {
      lines.push(`- **${entry.id}** — ${entry.reason}`);
    }
  }

  lines.push(
    "",
    "## Tasarım — CPU bütçesi çelişkisi",
    "",
    "- Canlı `hybridEngine` üretimde `crossValidate`yi kendi turunda koşar;",
    "  `offlineConsensus` yalnız çevrimdışı koşum/probe tarafından çağrılır",
    "  (kaynak testi `offlineConsensusWiring.test.js` bunu kilitler).",
    "- Toplam `image × CSV` çifti `OFFLINE_CONSENSUS_MAX_PAIRS`i aşarsa",
    "  doğrulama ÇALIŞMAZ; CPU süresi `OFFLINE_CONSENSUS_BUDGET_MS`i aşarsa",
    "  sonuç yine yazılır ama `overBudget` işaretlenir — canlı yol etkilenmez.",
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- **Gerçek dedektör çıktısı değil**: beklenen çiftler elle kurulmuş bilinen",
    "  çiftlerdir; bu koşum \"iki dedektörün saha doğruluğu\" hükmü vermez.",
    "- CPU süresi **Node**'da ölçüldü; tarayıcı/worker, gerçek cihaz ya da canlı",
    "  tur zamanlaması değildir. Sentetik girdi olduğu için çift sayısı gerçek",
    "  sahne yoğunluğunu temsil etmez.",
    "- Canlı analiz davranışı DEĞİŞMEDİ: bu modül `hybridEngine`e bağlanmadı;",
    "  yalnız çevrimdışı doğrulama tasarımıdır.",
    "",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "offline-konsensus.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(
    `durum: ${result.cases.length} · çift ${result.totalPairs} / ${result.maxPairs}`
    + ` · CPU ${result.elapsedMs ?? "—"} / ${result.budgetMs} ms`
    + ` · TP/FP/FN ${result.summary?.tp}/${result.summary?.fp}/${result.summary?.fn}`,
  );
  console.log(`rapor: ${reportPath}`);

  return { ...result, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/offline-konsensus.md",
];
