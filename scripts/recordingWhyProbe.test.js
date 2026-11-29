/**
 * recordingWhyProbe.test.js — GERÇEK kayıtlarda iki SORUYU ölçer (opt-in).
 *
 * Koşum: `VOTEX_RECORDING_AUDIT=1 npx vitest run scripts/recordingWhyProbe.test.js`
 *
 *   1) "ele" hükmü neden hiç oluşmuyor? Hüküm havuzundaki kademe dağılımı,
 *      tekrar (ölçü bandı) durumu ve güven aralığı sayılır. Ölçü bandı
 *      `recurringSizeBands(..., {minRecurrence: 1})` ile TEKİLSİZ bantlar da
 *      görünür kılınır (üretim kuralı değişmez; yalnız ölçüm).
 *   2) Boş kayıtların sebebi ne? Süre (arrivals.csv ilk/son damga), satır
 *      sayısı (çözülen |B| ölçümü + ham chunk), sinyal aralığı (|B| min/max,
 *      ızgara hücrelerinin tepe/çukur z-skorları).
 *
 * KURAL DEĞİŞMEZ: üretim varsayılanları (hassasiyet %50, `MERGE.SIZE_TOLERANCE`)
 * aynen kullanılır; bu dosya hiçbir eşiği üretime yazmaz.
 *
 * Çıktı: `reports/kayit-analizi/ele-ve-bos-kayit.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { recurringSizeBands } from "../ui/live/structureMerge.js";
import { computeGridStats, robustGridStats, zScoreOf } from "../ui/hybrid/structureTiers.js";
import { LOW_FIELD_K } from "../ui/hybrid/lowField.js";

const AUDIT = process.env.VOTEX_RECORDING_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "ele-ve-bos-kayit.md");

function newestRecordings(dir, limit) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => {
      const path = join(dir, name);
      return { name, path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

function sidecarMeta(path) {
  const metaPath = path.replace(/\.bin$/i, ".meta.json");
  if (!existsSync(metaPath)) return {};
  try {
    const raw = JSON.parse(readFileSync(metaPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

/** arrivals.csv: ilk/son varış damgası + satır (chunk) sayısı. */
function arrivalsInfo(path) {
  const csvPath = path.replace(/\.bin$/i, ".arrivals.csv");
  if (!existsSync(csvPath)) return { chunks: 0, durationSec: null };
  const lines = readFileSync(csvPath, "utf8").trim().split(/\r?\n/);
  if (lines.length <= 1) return { chunks: 0, durationSec: null };
  const rows = lines.slice(1);
  const first = Number(rows[0].split(",")[0]);
  const last = Number(rows[rows.length - 1].split(",")[0]);
  const durationSec = Number.isFinite(first) && Number.isFinite(last)
    ? Number(((last - first) / 1000).toFixed(1))
    : null;
  return { chunks: rows.length, durationSec };
}

async function readFileAsSupplied(file) {
  const bytes = readFileSync(file.path);
  return {
    fileName: file.name,
    base64: bytes.toString("base64"),
    bytes: bytes.length,
    totalBytes: bytes.length,
    truncated: false,
    ...sidecarMeta(file.path),
  };
}

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function median(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

const fmt = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");
const fmtInt = (value) => (Number.isFinite(value) ? String(Math.round(value)) : "—");

/** Tek kaydın "ele" tarafı: kademe × tekrar ve tekilsiz bant sayıları. */
function verdictWhy(result) {
  const detections = Array.isArray(result.analysis?.detections) ? result.analysis.detections : [];
  const verdict = result.verdict;
  // TEKİLSİZ BANTLAR: üretim `minRecurrence: 2` ile tekilleri eler; ölçüm için
  // aynı bant kuralı `minRecurrence: 1` ile koşar (ikinci kural yazılmadı).
  const allBands = recurringSizeBands(detections, { minRecurrence: 1 });
  const bandOf = new Map();
  for (const band of allBands) for (const index of band.indices) bandOf.set(index, band);
  const rows = verdict.rows.map((row, index) => {
    const band = bandOf.get(index) || null;
    const sizeKnown = num(row.widthM) !== null && num(row.lengthM) !== null
      && Number(row.widthM) > 0 && Number(row.lengthM) > 0;
    return {
      tier: row.tier,
      confirmed: row.confirmed,
      repeated: row.repeated,
      repeatCount: row.repeatCount,
      confidence: row.confidence,
      sizeKnown,
      bandCount: band ? band.count : 0,
    };
  });
  const tally = (predicate) => rows.filter(predicate).length;
  return {
    total: rows.length,
    confirmed: tally((r) => r.confirmed),
    candidateTier: tally((r) => r.tier === "candidate"),
    noiseTier: tally((r) => r.tier === "noise"),
    nullTier: tally((r) => r.tier === null),
    repeated: tally((r) => r.repeated),
    singleton: tally((r) => r.sizeKnown && r.bandCount === 1),
    sizeless: tally((r) => !r.sizeKnown),
    cross: {
      confirmedRepeated: tally((r) => r.confirmed && r.repeated),
      confirmedSingleton: tally((r) => r.confirmed && !r.repeated),
      candidateRepeated: tally((r) => r.tier === "candidate" && r.repeated),
      candidateSingleton: tally((r) => r.tier === "candidate" && !r.repeated),
    },
    bands: verdict.counts.bands,
    allBandCount: allBands.length,
    singletonBands: allBands.filter((band) => band.count === 1).length,
    confidences: rows.map((r) => r.confidence).filter((v) => v !== null),
    confidenceMissing: rows.filter((r) => r.confidence === null).length,
  };
}

/** Boş kaydın sinyal tarafı: ızgara hücrelerinde tohum eşiğini geçen var mı? */
function signalWhy(result) {
  const cells = Array.isArray(result.built?.cells) ? result.built.cells : [];
  const stats = computeGridStats(cells);
  const low = robustGridStats(cells);
  let maxHigh = -Infinity;
  let minLow = Infinity;
  let highSeeds = 0;
  let lowSeeds = 0;
  const seedZ = Number(result.analysis?.parameters?.seedZ);
  for (const cell of cells) {
    const value = Number(cell.magnetic ?? cell.nT);
    if (!Number.isFinite(value)) continue;
    const zHigh = zScoreOf(value, stats);
    const zLow = zScoreOf(value, low);
    if (zHigh > maxHigh) maxHigh = zHigh;
    if (zLow < minLow) minLow = zLow;
    if (zHigh >= seedZ) highSeeds += 1;
    if (zLow <= -LOW_FIELD_K) lowSeeds += 1;
  }
  return {
    cells: cells.length,
    ntRange: num(result.analysis?.ntRange),
    maxHigh: Number.isFinite(maxHigh) ? maxHigh : null,
    minLow: Number.isFinite(minLow) ? minLow : null,
    highSeeds,
    lowSeeds,
    seedZ: Number.isFinite(seedZ) ? seedZ : null,
    sigma: num(low.sigma),
    median: num(low.median),
  };
}

function reasonOf(row) {
  if (row.detections > 0) return "tespit var";
  if (row.seriesCount < 4) return `satır yetersiz (${row.seriesCount} < 4)`;
  if (row.cells === 0) return "ızgara hücresi yok";
  if (row.highSeeds === 0 && row.lowSeeds === 0) {
    return `sinyal eşik altı (tepe z ${fmt(row.maxHigh, 2)} < ${fmt(row.seedZ, 2)} · çukur z ${fmt(row.minLow, 2)} > -${fmt(LOW_FIELD_K, 2)})`;
  }
  return `tohum var (tepe ${row.highSeeds} · çukur ${row.lowSeeds}) ama tespit 0`;
}

function report(rows) {
  const totals = rows.reduce((acc, row) => {
    for (const key of ["total", "confirmed", "candidateTier", "noiseTier", "nullTier", "repeated", "singleton", "sizeless", "bands", "allBandCount", "singletonBands"]) {
      acc[key] += row[key];
    }
    for (const key of Object.keys(row.cross)) acc.cross[key] += row.cross[key];
    acc.confidences.push(...row.confidences);
    acc.confidenceMissing += row.confidenceMissing;
    return acc;
  }, {
    total: 0, confirmed: 0, candidateTier: 0, noiseTier: 0, nullTier: 0,
    repeated: 0, singleton: 0, sizeless: 0, bands: 0, allBandCount: 0,
    singletonBands: 0, confidences: [], confidenceMissing: 0,
    cross: { confirmedRepeated: 0, confirmedSingleton: 0, candidateRepeated: 0, candidateSingleton: 0 },
  });
  const confMin = totals.confidences.length ? Math.min(...totals.confidences) : null;
  const confMax = totals.confidences.length ? Math.max(...totals.confidences) : null;
  const lines = [
    "# Kayıt analizi — 'ele' hükmü ve boş kayıtların sebebi (ölçüm)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${rows.length} gerçek kayıt`,
    "",
    "KURAL DEĞİŞMEDİ: hassasiyet %50 · ölçü toleransı üretim varsayılanı; bu rapor",
    "yalnız sayıları yazar. Tekilsiz bantlar `recurringSizeBands(..., {minRecurrence: 1})`",
    "ile görünür kılındı — üretim kararı hâlâ `minRecurrence: 2`.",
    "",
    "## 1) 'Ele' neden hiç oluşmuyor",
    "",
    "Hüküm havuzu `analyzeLiveCells` çıktısıdır ve o havuz `tieredStructureSets(...).kept`",
    "ile süzülür: **`tier === \"noise\"` tespitler hükme HİÇ ulaşmaz**. Yani 'ele' için",
    "gereken \"onaysız\" taraf yalnız `candidate` kademesinden gelebilir; o da tekilsiz",
    "ölçü bandında kalırsa 'ele' olur.",
    "",
    "| kayıt | tespit | onaylı | aday kademe | gürültü | tekrar eden | tekilsiz | ölçüsüz | çiz | aday | ele | bant (≥2) | tek band |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.name} | ${row.total} | ${row.confirmed} | ${row.candidateTier} | ${row.noiseTier} | `
      + `${row.repeated} | ${row.singleton} | ${row.sizeless} | ${row.verdict.draw} | ${row.verdict.candidate} | ${row.verdict.drop} | `
      + `${row.bands} | ${row.singletonBands} |`,
    );
  }
  lines.push(
    "",
    "### Toplam ve kademe × tekrar",
    "",
    `- Tespit: **${totals.total}** · onaylı: **${totals.confirmed}** · aday kademe: **${totals.candidateTier}** · gürültü: **${totals.noiseTier}** · kademesiz: **${totals.nullTier}**`,
    `- Tekrar eden: **${totals.repeated}** · tekilsiz bant üyesi: **${totals.singleton}** · ölçüsü okunamayan: **${totals.sizeless}**`,
    `- Bant (≥2): **${totals.bands}** · tek band (1 üye): **${totals.singletonBands}** · tüm bant: **${totals.allBandCount}**`,
    "",
    "| kademe \\ tekrar | tekrar var | tekrar yok |",
    "| --- | --- | --- |",
    `| onaylı | ${totals.cross.confirmedRepeated} → **çiz** | ${totals.cross.confirmedSingleton} → **aday** |`,
    `| aday | ${totals.cross.candidateRepeated} → **aday** | ${totals.cross.candidateSingleton} → **ele** |`,
    "",
    `**'Ele' üretebilecek tek hücre** (aday kademe + tekrar yok): **${totals.cross.candidateSingleton}**.`,
    `Güven: ${totals.confidences.length} tespitte okundu (min ${fmt(confMin, 3)} · medyan ${fmt(median(totals.confidences), 3)} · max ${fmt(confMax, 3)}), `
    + `${totals.confidenceMissing} tespitte yok.`,
    "",
    "## 2) Boş kayıtların sebebi",
    "",
    "Süre `arrivals.csv` ilk/son varış damgasından; satır = çözülen |B| ölçümü;",
    "hücre = ızgara hücresi; z = hücre manyetiğinin tepe (ortalama/σ) ve çukur",
    "(medyan/MAD) ölçeğindeki z-skoru.",
    "",
    "| kayıt | tespit | süre (sn) | chunk | |B| satır | hücre | |B| min | |B| max | aralık | ntRange | tepe z | çukur z | tepe tohum | çukur tohum | künye | sebep |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const row of rows) {
    const magMin = row.magMin;
    const magMax = row.magMax;
    const span = magMin !== null && magMax !== null ? Number((magMax - magMin).toFixed(1)) : null;
    lines.push(
      `| ${row.name} | ${row.detections} | ${fmt(row.durationSec, 1)} | ${fmtInt(row.chunks)} | ${fmtInt(row.seriesCount)} | `
      + `${fmtInt(row.cells)} | ${fmt(magMin, 1)} | ${fmt(magMax, 1)} | ${fmt(span, 1)} | ${fmt(row.ntRange, 1)} | `
      + `${fmt(row.maxHigh, 2)} | ${fmt(row.minLow, 2)} | ${row.highSeeds} | ${row.lowSeeds} | `
      + `${row.complete ? "tam" : "kapanmadı"} · ${fmtInt(row.metaChunks)} chunk · ${fmtInt(row.metaBytes)} B | ${row.reason} |`,
    );
  }
  const empty = rows.filter((row) => row.detections === 0);
  const nonEmpty = rows.filter((row) => row.detections > 0);
  const mean = (list, key) => {
    const vals = list.map((row) => row[key]).filter((v) => Number.isFinite(v));
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  lines.push(
    "",
    "### Boş (0 tespit) ile dolu kayıtların karşılaştırması",
    "",
    `- Boş: **${empty.length}** kayıt · ortalama süre **${fmt(mean(empty, "durationSec"), 1)} sn** · ortalama |B| satır **${fmt(mean(empty, "seriesCount"), 1)}** · ortalama hücre **${fmt(mean(empty, "cells"), 1)}**`,
    `- Dolu: **${nonEmpty.length}** kayıt · ortalama süre **${fmt(mean(nonEmpty, "durationSec"), 1)} sn** · ortalama |B| satır **${fmt(mean(nonEmpty, "seriesCount"), 1)}** · ortalama hücre **${fmt(mean(nonEmpty, "cells"), 1)}**`,
    "",
    "SINIR: bu bir olasılık/nesne kanıtı değildir; 'ele' sayısı hüküm havuzunun",
    "kendi kuralının sonucudur, sahadaki nesne yokluğunun kanıtı değildir.",
    "",
  );
  return lines.join("\n");
}

describe("kayıt analizi — 'ele' ve boş kayıt sondası", () => {
  it("opt-in koşumda 10 gerçek kaydı ölçer ve raporu yazar", async () => {
    if (!AUDIT) {
      expect(AUDIT).toBe(false);
      return;
    }
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length, `kayıt bulunamadı: ${RECORDINGS_DIR}`).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });

    const rows = [];
    for (const file of files) {
      const meta = sidecarMeta(file.path);
      const arrivals = arrivalsInfo(file.path);
      const result = await analyzeRecording({ path: file.path, file: await readFileAsSupplied(file) });
      expect(result.ok, `${file.name}: ${result.reason}`).toBe(true);
      const why = verdictWhy(result);
      const signal = signalWhy(result);
      const series = result.recording?.series;
      const row = {
        name: file.name,
        detections: why.total,
        verdict: result.verdict.counts,
        ...why,
        ...signal,
        seriesCount: Number(series?.count) || 0,
        magMin: num(series?.min),
        magMax: num(series?.max),
        durationSec: arrivals.durationSec,
        chunks: arrivals.chunks,
        complete: meta.complete === true,
        metaChunks: Number(meta.chunks) || 0,
        metaBytes: Number(meta.bytes) || 0,
      };
      row.reason = reasonOf(row);
      rows.push(row);
    }
    writeFileSync(REPORT_PATH, report(rows), "utf8");
    expect(existsSync(REPORT_PATH)).toBe(true);
    // Boş kayıtların sebebi ölçülebilmiş olmalı (her satırda bir sebep metni).
    for (const row of rows) expect(row.reason.length).toBeGreaterThan(0);
  }, 300_000);
});
