#!/usr/bin/env node
/**
 * liveStepGridShapeProbe.mjs — SIRA IZGARASI BİÇİMİNİ DONDURMAYI ÖLÇ (hüküm vermez).
 *
 * Soru (0.4.516 ölçümünden kalan): metraj YOKKEN (`karekok` modu) tespit kayması
 * sürüyor — p90 1,63–2,47 m, 30 turda 84–166 tespit ekleniyor. Kalan kaynağın
 * sıra ızgarasının KENDİSİ olduğu ölçüldü: biçim (sütun×satır) 29/30 turda
 * değişiyor, çünkü sütun sayısı `round(sqrt(n))`ten geliyor ve serpentin
 * numaralandırma (`legacyGridTemplate`) yüzünden biçim değişince TÜM hücreler
 * başka adıma düşüyor.
 *
 * ADAYLAR (kural tek yerde: `live/stepGrid.resolveStepGridShape`; sonda İKİNCİ
 * bir kural yazmaz, üretim fonksiyonuna `freeze` seçeneği verir):
 *   `mevcut` — dondurma yok: her turda karekök biçimi (bugünkü davranış).
 *   `sutun`  — SÜTUN SAYISI ilk turdan dondurulur; satır sayısı adımla büyür.
 *   `gecis`  — GEÇİŞ UZUNLUĞU (sütun başına adım) ilk turdan dondurulur;
 *              sütun sayısı yeni geçişlerle büyür.
 *
 * Ölçüm zinciri ÜRETİMİN kendisidir (`liveAnalysisChurnProbe.measureChurn`):
 * kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` →
 * `analyzeLiveCells` + defter. Yalnız `karekok` modu ölçülür (soru orada).
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_STEP_SHAPE_AUDIT=1 npx vitest run scripts/liveStepGridShapeProbe.test.js
 *   (VOTEX_CHURN_TURNS=30 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/sira-izgarasi.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { measureChurn } from "./liveAnalysisChurnProbe.mjs";
import { dateOf, packageVersion, refreshReport, withSourceData } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Ölçülen adaylar. */
export const SHAPE_CANDIDATES = ["mevcut", "sutun", "gecis"];

/** Aday → `freeze` seçeneği (`null` = dondurma yok). */
export const CANDIDATE_FREEZE = { mevcut: null, sutun: "colCount", gecis: "rowCount" };

/** Sıra ızgarası sorusunun yaşadığı mod. */
export const SHAPE_MODE = "karekok";

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/**
 * Bir kaydı üç aday için ölçer (her aday KENDİ defteri/dondurmasıyla koşar).
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measureShapeCandidates(file, roles, { turns = 30, sensitivity = 50 } = {}) {
  return SHAPE_CANDIDATES.map((candidate) => {
    const rec = measureChurn(file, roles, {
      turns,
      sensitivity,
      modes: [SHAPE_MODE],
      freeze: CANDIDATE_FREEZE[candidate],
    });
    return {
      name: rec.name,
      source: rec.source,
      candidate,
      error: rec.error || null,
      run: (rec.runs || [])[0] || null,
    };
  });
}

/**
 * Ölçümleri satırlara çevir (saf: rapor + test aynı biçimi okur).
 * @param {Array} results `measureShapeCandidates` çıktıları
 */
export function shapeSummaryRows(results) {
  const rows = [];
  for (const rec of results || []) {
    for (const candidate of rec.candidates || []) {
      const summary = candidate.run?.summary || null;
      rows.push({
        name: candidate.name,
        source: candidate.source,
        candidate: candidate.candidate,
        freeze: CANDIDATE_FREEZE[candidate.candidate] ?? null,
        error: candidate.error || null,
        turns: summary ? summary.turns : 0,
        shapeChanges: summary ? summary.shapeChanges : null,
        relayouts: summary ? (summary.relayouts ?? null) : null,
        resChanges: summary ? summary.resChanges : null,
        frozenShape: summary ? summary.frozenShape : null,
        detectionsRange: summary ? summary.detectionsRange : [null, null],
        added: summary ? summary.added : null,
        dropped: summary ? summary.dropped : null,
        moves: summary ? summary.moves : { count: 0, median: null, p90: null, max: null },
        overCell: summary ? summary.overCell : null,
        detectionTotal: summary ? summary.detectionTotal : null,
      });
    }
  }
  return rows;
}

/** Aday satırını konsola basılacak tek satıra çevir. */
export function shapeRowText(row) {
  if (row.error) return `${row.name} · ${row.candidate} · ÖLÇÜLEMEDİ: ${row.error}`;
  const m = row.moves || {};
  return (
    `${row.name} · ${row.candidate} (${row.freeze || "dondurma yok"})`
    + ` · tur ${row.turns}`
    + ` · biçim değişti ${row.shapeChanges} (yeniden dağıtım ${row.relayouts})`
    + ` · çözünürlük değişti ${row.resChanges}`
    + ` · tespit ${row.detectionsRange[0]}–${row.detectionsRange[1]}`
    + ` · eklenen ${row.added} · geri çekilen ${row.dropped}`
    + ` · kayma medyan ${m.median === null || m.median === undefined ? "—" : round(m.median)} m`
    + ` / p90 ${m.p90 === null || m.p90 === undefined ? "—" : round(m.p90)} m`
    + ` · hücreden büyük ${row.overCell}/${row.detectionTotal}`
  );
}

/** Rapor dosyası — sayılar ölçümden (JSON) üretilir, iki yerde durmaz. */
export const REPORT_MD = path.join(OUT_DIR, "sira-izgarasi.md");
export const REPORT_JSON = path.join(OUT_DIR, "sira-izgarasi.json");

/** Rapor blokları (ortak motor: `scripts/reportBlocks.mjs`). */
export const REPORT_BLOCKS = {
  header: (d) => [
    `- Kayıt klasörü: \`${d.recordDir}\``,
    `- Alan eşlemesi: \`${d.roles ?? "(yok)"}\``,
    `- Mod: \`${d.mode}\` (metraj yok) · tur: ${d.turns} · hassasiyet: %${d.sensitivity}`,
    `- Ölçüm: ${d.at}`,
  ].join("\n"),
  rows: (d) => [
    "| kayıt | aday | dondurma | tur | biçim değişti | yeniden dağıtım | çözünürlük değişti | tespit | eklenen | geri çekilen | kayma medyan | kayma p90 | hücreden büyük |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...(d.rows || []).map((row) => {
      if (row.error) {
        return `| ${row.name} | ${row.candidate} | — | — | — | — | — | — | — | — | — | ${row.error} |`;
      }
      const m = row.moves || {};
      const range = row.detectionsRange || [null, null];
      return `| ${row.name} | ${row.candidate} | ${row.freeze || "yok"} | ${row.turns} | ${row.shapeChanges}`
        + ` | ${row.relayouts} | ${row.resChanges} | ${range[0]}–${range[1]} | ${row.added} | ${row.dropped}`
        + ` | ${m.median === null || m.median === undefined ? "—" : `${round(m.median)} m`}`
        + ` | ${m.p90 === null || m.p90 === undefined ? "—" : `${round(m.p90)} m`}`
        + ` | ${row.overCell}/${row.detectionTotal} |`;
    }),
  ].join("\n"),
};

/**
 * Kayıtları bul, üç adayı ölç, raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runStepGridShapeProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 3) || 3);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_CHURN_TURNS ?? 30) || 30);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`sıra ızgarası biçimi: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const results = files.map((file) => ({ name: path.basename(file), candidates: measureShapeCandidates(file, roles, { turns: turnCount }) }));
  const rows = shapeSummaryRows(results);
  for (const row of rows) console.log(shapeRowText(row));

  // TEK ölçüm kaynağı: JSON; markdown ondan üretilir.
  const at = new Date().toISOString();
  const measurement = {
    at,
    version: packageVersion(),
    recordDir: dir,
    roles: roles ? roles.key : null,
    mode: SHAPE_MODE,
    turns: turnCount,
    sensitivity: 50,
    rows,
  };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(REPORT_JSON, `${JSON.stringify(withSourceData(measurement), null, 2)}\n`, "utf8");
  const report = refreshReport({
    reportPath: REPORT_MD,
    measurement,
    blocks: REPORT_BLOCKS,
    meta: { date: dateOf(at), version: measurement.version },
  });
  console.log(`\nrapor: ${REPORT_MD} (${report.blocks} blok · ${report.changed ? "tazelendi" : "değişmedi"})`);
  console.log(`ölçüm: ${REPORT_JSON}`);
  return {
    files: files.length,
    turns: turnCount,
    rows,
    reportPath: REPORT_MD,
    jsonPath: REPORT_JSON,
    report,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/sira-izgarasi.md",
];
