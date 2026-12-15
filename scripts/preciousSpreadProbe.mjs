#!/usr/bin/env node
/**
 * preciousSpreadProbe.mjs — `preciousProbability`'nin GERÇEK girdisini ölçer.
 *
 * Önceki sonda (`preciousThresholdProbe.mjs`) arşivdeki `spreadRatio`'yu okudu:
 * arşiv GÖRÜNTÜ tabanlıdır ve füzyon ızgarası (hale/çekirdek hücreleri) taşımaz,
 * yani `preciousProbability`'nin asıl okuduğu `metalSpread` oradan ÜRETİLEMEZ.
 *
 * Bu sonda o boşluğu kapatır: eşikleri KARŞI-OLGUSAL bir orana değil, kendi
 * girdisine uygular. Veri gerçek kayıtlardır ve ÜRETİM zincirinden geçer:
 *   • `.bin` cihaz kayıtları → `analyzeRecording` (kayıt → ızgara → tespit)
 *   • `.dat` metin ölçümleri  → `buildDataGrid` + `analyzeLiveCells`
 * Her iki yolda da tespitler `buildStructureDetections`tan gelir, yani
 * `metalSpread` (`haloCellsForCluster` / `coreCells`) üretimin KENDİ ölçüsüdür —
 * sonda ikinci bir hale sayacı yazmaz.
 *
 * Ölçülenler:
 *   1. Metal başına yayılım dağılımı ve `SPREAD_SHARP`/`SPREAD_OXIDIZED`
 *      bantlarının gerçek doluluğu (eşikler bu eksende anlamlı mı?).
 *   2. Dosya düzeyinde `preciousProbability` kararı: "yüksek" kaç dosyada ve
 *      kaçında sürücü yayılım **0** (hale bulunamadı). `classifyMetalSpread`
 *      "hale bulunamadı → sınıf verilmedi" derken aynı ölçünün "yüksek"
 *      olasılık üretmesi burada SAYILIR.
 *   3. Eşik duyarlılığı: aday `SPREAD_SHARP` değerlerinde kaç metalin/dosyanın
 *      bant değiştirdiği. Sayı seçilmez, tablo yazılır.
 *
 * Eşik DEĞİŞTİRİLMEZ; rapor `reports/degerli-metal/yayilim-olcumu.md|json`.
 *
 * Kullanım:
 *   node scripts/preciousSpreadProbe.mjs [--dir <kayıt klasörü>] [--json]
 *
 * Test: `VOTEX_PRECIOUS_SPREAD_AUDIT=1 npx vitest run scripts/preciousSpreadProbe.test.js`
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import {
  METAL_CLASS,
  SPREAD_OXIDIZED,
  SPREAD_SHARP,
  preciousProbability,
} from "../ui/hybrid/metalSignature.js";
import { describeNumbers } from "./metalCalibration.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = join(import.meta.dirname, "..");

/** Rapor klasörü (repo köküne göre). */
export const REPORT_DIR = join("reports", "degerli-metal");
/** Gerçek kayıtların varsayılan kökü (uygulamanın kendi kayıt klasörü). */
export const DEFAULT_RECORDINGS = join(
  process.env.APPDATA || join(process.env.USERPROFILE || "", "AppData", "Roaming"),
  "Votex",
  "recordings",
);
/** Bu sayının altındaki metin dosyası ızgara kurmaya yetmez (gürültü değil, veri yok). */
export const MIN_POINTS = 200;
/** Aday `SPREAD_SHARP` değerleri — tabloda HEPSİ yazılır, biri seçilmez. */
export const SHARP_CANDIDATES = Object.freeze([0.4, 0.5, 0.6, 0.8, 1.0]);
/** Aday `SPREAD_OXIDIZED` değerleri — aynı kural. */
export const OXIDIZED_CANDIDATES = Object.freeze([1.0, 1.25, 1.5, 2.0, 3.0]);

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * `.dat` metin ölçümü → noktalar. Biçim: `x,y,z,alan` (virgülle ayrılmış).
 * Okunamayan satır sayılır, atlanır (0'a çevrilmez).
 */
export function parseMeasurePoints(text = "") {
  const points = [];
  let bad = 0;
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split(",").map(num);
    if (parts.length < 4 || parts.slice(0, 4).some((v) => v === null)) {
      bad += 1;
      continue;
    }
    points.push({ x: parts[0], y: parts[1], magnetic: parts[3] });
  }
  return { points, bad };
}

/** Tespit listesi → metal satırları (tür karşılaştırması büyük/küçük harf duyarsız). */
export function metalRows(detections = []) {
  return (Array.isArray(detections) ? detections : [])
    .filter((det) => det && typeof det === "object")
    .filter((det) => String(det.type ?? "").toLowerCase() === "metal")
    .map((det) => ({
      spread: num(det.metalSpread),
      klass: det.metalClass ?? null,
      peakZ: num(det.zScore),
    }));
}

/** Ölçülen yayılımın eşik bandı. `null` ölçü → "unmeasured". */
export function bandOf(spread, { sharp = SPREAD_SHARP, oxidized = SPREAD_OXIDIZED } = {}) {
  const value = num(spread);
  if (value === null || value < 0) return "unmeasured";
  if (value <= Number(sharp)) return "sharp";
  if (value >= Number(oxidized)) return "oxidized";
  return "between";
}

/**
 * Noktalar → ızgara → tespitler (ÜRETİM fonksiyonları; ikinci ızgara yok).
 * Çerçeve ölçülen veri sınırlarından kurulur (`liveFrameFromBounds`).
 */
export function measurePoints(points = [], { buildGrid = buildDataGrid, fitFrame = liveFrameFromBounds, analyze = analyzeLiveCells } = {}) {
  const list = Array.isArray(points) ? points : [];
  if (list.length < MIN_POINTS) return { ok: false, reason: `nokta az (${list.length} < ${MIN_POINTS})` };
  const fit = fitFrame(dataPointBounds(list));
  if (!fit?.frame) return { ok: false, reason: `çerçeve kurulamadı (${fit?.reason || "sınır yok"})` };
  const grid = buildGrid({ points: list, frame: fit.frame, gridRes: 0 });
  if (!grid?.cells?.length) return { ok: false, reason: "ızgara boş" };
  const analysis = analyze({
    cells: grid.cells,
    frame: fit.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin ?? null,
  });
  const detections = Array.isArray(analysis?.detections) ? analysis.detections : [];
  return {
    ok: true,
    frame: fit.frame,
    gridRes: grid.gridRes,
    cells: grid.cells.length,
    detections,
  };
}

/** Tek `.dat` dosyası → ölçüm satırı. */
export function measureDatText(text, name = "", deps = {}) {
  const { points, bad } = parseMeasurePoints(text);
  const measured = measurePoints(points, deps);
  return rowOf(name, "dat", points.length, bad, measured);
}

/** Tek `.bin` kaydı → ölçüm satırı (üretim `analyzeRecording` yolu). */
export async function measureBinFile(path, { read = readFileSync, analyze = analyzeRecording } = {}) {
  const name = String(path).split(/[\\/]/).pop();
  let bytes;
  try {
    bytes = read(path);
  } catch (error) {
    return rowOf(name, "bin", 0, 0, { ok: false, reason: `okunamadı: ${String(error?.message || error)}` });
  }
  const result = await analyze({
    path,
    file: {
      fileName: name,
      base64: bytes.toString("base64"),
      bytes: bytes.length,
      totalBytes: bytes.length,
      truncated: false,
    },
  });
  if (!result?.ok) {
    return rowOf(name, "bin", 0, 0, { ok: false, reason: result?.reason || "analiz başarısız" });
  }
  const detections = Array.isArray(result.analysis?.detections) ? result.analysis.detections : [];
  return rowOf(name, "bin", null, 0, {
    ok: true,
    frame: result.built?.frame ?? null,
    gridRes: result.built?.gridRes ?? 0,
    cells: Array.isArray(result.built?.cells) ? result.built.cells.length : null,
    detections,
  });
}

/** Ölçüm çıktısı → rapor satırı (dosya düzeyi karar burada bir kez hesaplanır). */
export function rowOf(name, kind, points, bad, measured) {
  if (!measured?.ok) {
    return { name, kind, ok: false, reason: measured?.reason || "ölçülmedi", metals: [], level: null };
  }
  const metals = metalRows(measured.detections);
  const level = preciousProbability(measured.detections);
  return {
    name,
    kind,
    ok: true,
    points,
    bad,
    frame: measured.frame,
    gridRes: measured.gridRes ?? null,
    cells: measured.cells ?? null,
    detections: measured.detections.length,
    metals,
    level: { level: level.level, text: level.text, spread: level.spread, why: level.why },
  };
}

/**
 * Tüm kayıtları ölçer. `.bin` cihaz kayıtları üretim analizinden, `.dat` metin
 * ölçümleri üretim ızgara/tespit fonksiyonlarından geçer.
 */
export async function measureRecordings({
  dir = DEFAULT_RECORDINGS,
  limit = Infinity,
  read = readFileSync,
  exists = existsSync,
  list = readdirSync,
  bin = measureBinFile,
  deps = {},
} = {}) {
  if (!exists(dir)) return { ok: false, reason: `kayıt klasörü yok: ${dir}`, rows: [] };
  const names = list(dir)
    .filter((name) => /\.(bin|dat)$/i.test(name))
    .sort()
    .slice(0, Math.max(1, Number(limit) || Infinity));
  const rows = [];
  for (const name of names) {
    const path = join(dir, name);
    if (/\.dat$/i.test(name)) {
      rows.push(measureDatText(String(read(path, "utf-8")), name, deps));
      continue;
    }
    rows.push(await bin(path, { read, ...deps }));
  }
  return { ok: true, dir, rows };
}

/** Metal düzeyi toplamlar: dağılım, bantlar, sıfır-hale sayısı, sınıf dağılımı. */
export function metalTotals(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row?.ok);
  const metals = list.flatMap((row) => row.metals || []);
  const spreads = metals.map((metal) => metal.spread).filter((value) => value !== null);
  const bands = { sharp: 0, between: 0, oxidized: 0, unmeasured: 0 };
  for (const metal of metals) bands[bandOf(metal.spread)] += 1;
  const classes = {};
  for (const metal of metals) {
    const key = metal.klass || "(sınıf yok)";
    classes[key] = (classes[key] || 0) + 1;
  }
  return {
    files: list.length,
    filesWithMetal: list.filter((row) => (row.metals || []).length > 0).length,
    metals: metals.length,
    measured: spreads.length,
    zeroSpread: spreads.filter((value) => value === 0).length,
    zeroShare: spreads.length ? Number((spreads.filter((v) => v === 0).length / spreads.length).toFixed(3)) : null,
    stats: describeNumbers(spreads),
    bands,
    classes,
  };
}

/**
 * Dosya düzeyi kararlar (`preciousProbability` tek kaynak).
 * `highFromZero`: "yüksek" kararında okunan yayılımın 0 olması — hale YOK.
 */
export function fileTotals(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row?.ok);
  const levels = { high: 0, low: 0, uncertain: 0, unmeasured: 0, none: 0 };
  let highFromZero = 0;
  const highExamples = [];
  for (const row of list) {
    const level = row.level?.level;
    if (!level) { levels.none += 1; continue; }
    levels[level] = (levels[level] || 0) + 1;
    if (level === "high" && num(row.level.spread) === 0) {
      highFromZero += 1;
      if (highExamples.length < 5) highExamples.push(row.name);
    }
  }
  return { files: list.length, levels, highFromZero, highExamples };
}

/**
 * Eşik duyarlılığı: aday değerlerde bant değiştiren metal/dosya sayıları.
 * Karar kuralı YENİDEN YAZILMAZ — yalnız `bandOf` ile bant sayılır.
 */
export function thresholdSensitivity(rows = [], {
  sharpCandidates = SHARP_CANDIDATES,
  oxidizedCandidates = OXIDIZED_CANDIDATES,
} = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row?.ok);
  const spreads = list.flatMap((row) => (row.metals || []).map((metal) => metal.spread))
    .filter((value) => num(value) !== null);
  const fileMin = list
    .map((row) => {
      const values = (row.metals || []).map((metal) => metal.spread).filter((v) => num(v) !== null);
      return values.length ? Math.min(...values) : null;
    })
    .filter((value) => value !== null);
  const sharp = sharpCandidates.map((candidate) => ({
    value: candidate,
    metals: spreads.filter((value) => value <= candidate).length,
    files: fileMin.filter((value) => value <= candidate).length,
  }));
  const oxidized = oxidizedCandidates.map((candidate) => ({
    value: candidate,
    metals: spreads.filter((value) => value >= candidate).length,
  }));
  return { metals: spreads.length, files: fileMin.length, sharp, oxidized };
}

const fmt = (value) => (Number.isFinite(value) ? String(value).replace(".", ",") : "—");

/** Rapor metni — tüm sayılar yukarıdaki ölçümlerden gelir. */
export function reportMarkdown({
  dir = DEFAULT_RECORDINGS,
  rows = [],
  metals = null,
  files = null,
  sensitivity = null,
  generatedAt = "",
  thresholdNote = "",
  tableLimit = 40,
} = {}) {
  const m = metals || metalTotals(rows);
  const f = files || fileTotals(rows);
  const s = sensitivity || thresholdSensitivity(rows);
  const measuredRows = rows.filter((row) => row?.ok && (row.metals || []).length > 0);
  const shown = measuredRows.slice(0, tableLimit);
  const lines = [
    "# Değerli metal olasılığı — gerçek kayıtlarda yayılım ölçümü",
    "",
    generatedAt ? `Üretim: ${generatedAt}` : "",
    `Veri: \`${dir}\` — \`.bin\` cihaz kayıtları üretim \`analyzeRecording\` yolundan, \`.dat\` metin ölçümleri üretim \`buildDataGrid\` + \`analyzeLiveCells\` yolundan.`,
    "",
    "## Örnek",
    "",
    `- ölçülen dosya: **${m.files}** (metal görülen: **${m.filesWithMetal}**)`,
    `- metal tespiti: **${m.metals}** (yayılım ölçülen: **${m.measured}**)`,
    `- sıfır yayılım (hale bulunamadı): **${m.zeroSpread}**${m.zeroShare === null ? "" : ` (%${Math.round(m.zeroShare * 100)})`}`,
    `- dağılım: min ${fmt(m.stats.min)} · p10 ${fmt(m.stats.p10)} · medyan ${fmt(m.stats.median)} · p90 ${fmt(m.stats.p90)} · max ${fmt(m.stats.max)}`,
    `- füzyon sınıfı: ${Object.entries(m.classes).map(([k, n]) => `${k} ${n}`).join(" · ") || "yok"}`,
    "",
    "## Eşik bantları (ölçülen yayılım — eşiklerin GERÇEK girdisi)",
    "",
    `- ≤ %${Math.round(SPREAD_SHARP * 100)} → keskin: **${m.bands.sharp}** metal`,
    `- %${Math.round(SPREAD_SHARP * 100)}–%${Math.round(SPREAD_OXIDIZED * 100)} → arası: **${m.bands.between}** metal`,
    `- ≥ %${Math.round(SPREAD_OXIDIZED * 100)} → oksitlenmiş: **${m.bands.oxidized}** metal`,
    `- ölçülemedi: **${m.bands.unmeasured}** metal`,
    "",
    "## Dosya düzeyi karar (`preciousProbability`)",
    "",
    `- yüksek: **${f.levels.high || 0}** · düşük: **${f.levels.low || 0}** · belirsiz: **${f.levels.uncertain || 0}** · ölçülmedi: **${f.levels.unmeasured || 0}**`,
    `- "yüksek" kararında okunan yayılım **0**: **${f.highFromZero}** dosya${f.highExamples.length ? ` (ör. ${f.highExamples.join(", ")})` : ""}`,
    "",
    "## Eşik duyarlılığı (aday değerler; sayı seçilmedi)",
    "",
    "| Aday SPREAD_SHARP | ≤ eşik metal | en düşük yayılımı ≤ eşik dosya |",
    "| --- | --- | --- |",
    ...s.sharp.map((row) => `| ${fmt(row.value)} | ${row.metals} / ${s.metals} | ${row.files} / ${s.files} |`),
    "",
    "| Aday SPREAD_OXIDIZED | ≥ eşik metal |",
    "| --- | --- |",
    ...s.oxidized.map((row) => `| ${fmt(row.value)} | ${row.metals} / ${s.metals} |`),
    "",
    "## Metal görülen dosyalar",
    "",
    "| Dosya | Tür | Metal | en düşük | medyan | karar | neden |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...shown.map((row) => {
      const values = row.metals.map((metal) => metal.spread).filter((v) => v !== null);
      const stats = describeNumbers(values);
      return `| ${row.name} | ${row.kind} | ${row.metals.length} | ${fmt(stats.min)} | ${fmt(stats.median)} | ${row.level?.text || "—"} | ${String(row.level?.why || "").replaceAll("|", "/")} |`;
    }),
    measuredRows.length > shown.length
      ? `\n(${measuredRows.length - shown.length} dosya daha ölçüldü — tabloda ilk ${shown.length}.)`
      : "",
    "",
    "## Karar",
    "",
    ...decisionLines(m, f),
    "",
    "## Eşik dosyası",
    "",
    thresholdNote || "- ölçüm bu bölümü doldurmadı",
    "",
    "## Sınır",
    "",
    "- `metalSpread` üretimin KENDİ hale/çekirdek sayımıdır (`haloCellsForCluster` / `coreCells`), yani eşikler doğru eksende sınanır; bağımsız zemin gerçeği DEĞİLDİR (kayıtlarda nesne etiketi yok).",
    "- `.dat` dosyaları operatörün metin ölçümleridir; uygulamanın kayıt/içe aktarma biçimi değildir — ızgara/tespit fonksiyonları üretimden, çerçeve ölçülen sınırlardan kurulur.",
    "- Karar kuralı (en düşük yayılımı okuma) DEĞİŞTİRİLMEDİ; yalnız ölçüldü.",
    "",
  ];
  const trimmed = [...lines];
  while (trimmed.length && String(trimmed[trimmed.length - 1]).trim() === "") trimmed.pop();
  return trimmed.join("\n");
}

/** Karar satırları — sayılar `metalTotals`/`fileTotals`ten gelir. */
function decisionLines(m, f) {
  const measured = m.measured || 0;
  const lines = [];
  const inBands = m.bands.sharp + m.bands.between + m.bands.oxidized;
  if (!measured) {
    return ["**Ölçülecek metal yok** — karar yazılmadı."];
  }
  const share = (n) => `%${Math.round((n / measured) * 100)}`;
  lines.push(
    `- Eşikler bu eksende **inert değil**: ölçülen ${measured} metalin ${m.bands.sharp} tanesi (${share(m.bands.sharp)}) keskin, `
    + `${m.bands.oxidized} tanesi (${share(m.bands.oxidized)}) oksitlenmiş bandında; ${inBands ? "iki uç da gerçek veride dolu." : "bantlar boş."}`,
  );
  if (f.levels.high && f.highFromZero === f.levels.high) {
    lines.push(
      `- **Dosya düzeyi rozet DOYMUŞ**: ${f.levels.high} "yüksek" kararının ${f.highFromZero} tanesi yayılım 0'dan (hale bulunamadı) geliyor. `
      + "`classifyMetalSpread` aynı ölçüde \"hale bulunamadı → sınıf verilmedi\" derken `preciousProbability` \"yüksek\" yazıyor — "
      + "modülün kendi \"yokluk kanıt değildir\" kapısıyla ÇELİŞİR. Sayı değiştirilmedi.",
    );
  } else if (f.levels.high && f.highFromZero > 0) {
    lines.push(
      `- **Rozet kısmen doymuş**: ${f.levels.high} "yüksek" kararının ${f.highFromZero} tanesi yayılım 0'dan geliyor `
      + "(hale bulunamadı \"yüksek\" okunuyor) — `classifyMetalSpread`in \"yokluk kanıt değil\" kapısıyla çelişen kısım.",
    );
  }
  if (f.levels.high && f.highFromZero === 0) {
    lines.push(
      `- "Yüksek" kararların hiçbiri 0 yayılımdan gelmiyor (${f.levels.high} dosya) — bu örnekte yokluk sorunu görülmedi.`,
    );
  }
  return lines;
}

async function main() {
  const argv = process.argv.slice(2);
  let dir = DEFAULT_RECORDINGS;
  let jsonOut = false;
  let limit = Infinity;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--dir") dir = argv[++i] ?? dir;
    else if (a === "--limit") limit = Number(argv[++i]) || Infinity;
    else if (a === "--json") jsonOut = true;
    else if (a === "-h" || a === "--help") {
      console.log("Kullanım: node scripts/preciousSpreadProbe.mjs [--dir <kayıtlar>] [--limit N] [--json]");
      return;
    } else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      process.exit(1);
    }
  }
  const result = await measureRecordings({ dir, limit });
  if (!result.ok) {
    console.error(`❌ ${result.reason}`);
    process.exit(2);
  }
  const metals = metalTotals(result.rows);
  if (!metals.measured) {
    console.error("❌ Hiçbir kayıtta ölçülmüş metal yayılımı yok — rapor yazılmadı.");
    process.exit(2);
  }
  const files = fileTotals(result.rows);
  const sensitivity = thresholdSensitivity(result.rows);
  const generatedAt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" }).format(new Date());
  const md = reportMarkdown({
    dir,
    rows: result.rows,
    metals,
    files,
    sensitivity,
    generatedAt,
    thresholdNote: THRESHOLD_NOTE,
  });
  const outDir = join(ROOT, REPORT_DIR);
  mkdirSync(outDir, { recursive: true });
  // Ölçüm alanları bölüm JSON'una yazılır; ham JSON üzerine yazım KALDIRILDI
  // (bölüm yapısını siliyordu — ölçüldü 2026-12-13).
  writeSectionsReport({
    reportPath: join(outDir, "yayilim-olcumu.md"),
    jsonPath: String(join(outDir, "yayilim-olcumu.md")).replace(/\.md$/, ".json"),
    measurement: { generatedAt, dir, metals, files, sensitivity, rows: result.rows },
    lines: String(md).split("\n"),
  });
  console.log("📊 Değerli metal yayılım ölçümü (gerçek kayıtlar)");
  console.log(`   dosya: ${metals.files} · metal: ${metals.metals} · ölçülen: ${metals.measured} · sıfır: ${metals.zeroSpread}`);
  console.log(`   bantlar: ≤%${Math.round(SPREAD_SHARP * 100)} ${metals.bands.sharp} · arası ${metals.bands.between} · ≥%${Math.round(SPREAD_OXIDIZED * 100)} ${metals.bands.oxidized}`);
  console.log(`   dosya kararı: yüksek ${files.levels.high || 0} (0'dan ${files.highFromZero}) · düşük ${files.levels.low || 0} · belirsiz ${files.levels.uncertain || 0}`);
  console.log(`   rapor: ${join(REPORT_DIR, "yayilim-olcumu.md")}`);
  if (jsonOut) console.log(JSON.stringify({ metals, files, sensitivity }, null, 2));
}

/**
 * Eşik dosyası notu — kalibrasyon çıktısı artık ÜRETİLMİYOR (yazıcı kaldırıldı)
 * ve hiçbir modül okumuyor; eşiklerin tek kaynağı modül sabitleridir.
 */
export const THRESHOLD_NOTE = [
  "- `shared/metalSignature.json` **yok**; kalibrasyon artık bu dosyayı YAZMIYOR (yazıcı 0.4.724'te kaldırıldı: okuyucusu yoktu).",
  `- eşiklerin tek kaynağı \`ui/hybrid/metalSignature.js\` sabitleridir (SPREAD_SHARP ${SPREAD_SHARP} · SPREAD_OXIDIZED ${SPREAD_OXIDIZED}).`,
  `- metal sınıfı sözlüğü \`${METAL_CLASS.PRECIOUS}\` / \`${METAL_CLASS.OXIDIZED}\` / \`${METAL_CLASS.UNCERTAIN}\``,
].join("\n");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/degerli-metal/yayilim-olcumu.md",
];
