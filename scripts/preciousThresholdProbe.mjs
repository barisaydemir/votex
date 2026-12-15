#!/usr/bin/env node
/**
 * preciousThresholdProbe.mjs — `preciousProbability` EŞİKLERİNİ gerçek arşivle sınar.
 *
 * Soru: "değerli metal olasılığı" hücresinin eşikleri (`SPREAD_SHARP` 0,6 ·
 * `SPREAD_OXIDIZED` 1,5) gerçek kayıtlarda motorun morfoloji kanıtını ayırıyor
 * mu? Ölçüm EŞİK DEĞİŞTİRMEZ; yalnız tabloyu ve kararı yazar.
 *
 * Veri kaynağı: uygulamanın kendi analiz arşivi (`metalCalibration.defaultRoots`).
 * Her metalde ÖLÇÜLEN iki şey yan yana konur:
 *   • motorun kendi yayılım oranı (`structures.metals[].spreadRatio`),
 *   • motorun morfoloji kanıtı (`evidence.reasons → morphology:diffuse|compact|
 *     core_halo`; eşleme `metalSignature.MORPHOLOGY_CLASS` — tek kaynak).
 *
 * İKİ AYRI ORAN VARDIR, KARIŞTIRMA:
 *   • `spreadRatio` — motorun ölçtüğü oran; arşivde HER metalde var (bu sonda
 *     onu kullanır).
 *   • `metalSpread` — füzyon zincirinin hale/çekirdek hücre oranı; `preciousProbability`
 *     asıl bunu okur. Görüntü arşivi füzyon ızgarası taşımaz, yani bu oran
 *     arşivden ÜRETİLEMEZ. Sonda eşiği `spreadRatio` üzerine "karşı-olgusal"
 *     katman olarak uygular ve bunu raporda açıkça öyle adlandırır; iki oranı
 *     aynı şey sanıp sonucu füzyon ölçümü diye sunma.
 *
 * Eşik dosyası denetimi: `shared/metalSignature.json` yalnız `--apply` yolunda
 * YAZILIR (metalCalibration). Bu sonda (a) dosyanın varlığını, (b) depodaki
 * referansları, (c) ÇALIŞMA ANINDA hiçbir modülün o dosyayı okumadığını ölçer
 * (`fs.readFileSync` sayacı + taze modül importu). Üçüncü bir eşik deposu yok.
 *
 * Kullanım:
 *   node scripts/preciousThresholdProbe.mjs             ← arşivi tara, rapor yaz
 *   node scripts/preciousThresholdProbe.mjs --root <d>  ← tek arşiv kökü
 *   node scripts/preciousThresholdProbe.mjs --json      ← özet JSON konsola
 *
 * Çıktı: reports/degerli-metal/esik-olcumu.md · esik-olcumu.json
 * Çıkış: 0 = rapor yazıldı · 2 = metal kaydı yok.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { writeSectionsReport } from "./reportBlocks.mjs";

import {
  defaultRoots,
  describeNumbers,
  morphologyCounts,
  readArchive,
} from "./metalCalibration.mjs";
import {
  METAL_CLASS,
  MORPHOLOGY_CLASS,
  SPREAD_OXIDIZED,
  SPREAD_SHARP,
  preciousProbability,
} from "../ui/hybrid/metalSignature.js";

const ROOT = join(import.meta.dirname, "..");

/** Arşiv kökleri (tek kaynak `metalCalibration`; sonda ikinci kök listesi yazmaz). */
export { defaultRoots };

/** Rapor klasörü (repo köküne göre). */
export const REPORT_DIR = join("reports", "degerli-metal");
/** Denetlenen eşik dosyası (tek yazıcı `metalCalibration --apply`). */
export const THRESHOLD_FILE = join("shared", "metalSignature.json");
/** Motorun "değerli metal" kanıtı. */
export const PRECIOUS_MORPH = "morphology:core_halo";
/** Motorun oksitlenmiş taban metal kanıtı (iki ayrı etiket, tek sınıf). */
export const OXIDIZED_MORPHS = ["morphology:diffuse", "morphology:compact"];

const round = (value, digits = 3) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

/**
 * Bir `surface.json` → metal başına sonda satırı.
 * `metalCalibration.metalSamplesFromSurface` kullanılır (ikinci arşiv okuyucusu
 * yazılmaz); okunamayan alan `null` kalır, 0'a çevrilmez.
 */
export function preciousSamples(samples = []) {
  return samples.map((sample) => ({
    caseId: sample.caseId,
    morphology: sample.morphology || "",
    morphologyClass: MORPHOLOGY_CLASS[sample.morphology] || null,
    spreadRatio: sample.engineSpreadRatio,
    extentRatio: sample.extentRatio,
  }));
}

/**
 * İki sınıfın ayrışması (AUC): `positive` grubun değerleri `negative`
 * grubunkilerden ne sıklıkla büyük (eşitlik 0,5). 1 = kusursuz, 0,5 = ayrım yok.
 *
 * `metalCalibration.separationAuc` diffuse↔compact için sabittir; burada
 * değerli↔oksitlenmiş karşılaştırıldığı için sınıf listesi PARAMETREDİR.
 */
export function separationAuc(values = [], labels = [], {
  positive = PRECIOUS_MORPH,
  negative = OXIDIZED_MORPHS,
} = {}) {
  const pos = [];
  const neg = [];
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    if (labels[i] === positive) pos.push(v);
    else if (negative.includes(labels[i])) neg.push(v);
  }
  if (!pos.length || !neg.length) return { auc: null, pos: pos.length, neg: neg.length };
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0;
  return { auc: round(wins / (pos.length * neg.length)), pos: pos.length, neg: neg.length };
}

/**
 * Morfoloji → motor oranının dağılımı.
 * @returns {Array<{morphology:string, morphologyClass:string|null, n:number,
 *   stats:object, extent:object}>}
 */
export function morphologySpreadTable(samples = []) {
  const keys = [PRECIOUS_MORPH, ...OXIDIZED_MORPHS, ""];
  return keys
    .map((key) => {
      const group = samples.filter((s) => s.morphology === key);
      const values = group.map((s) => s.spreadRatio).filter((v) => Number.isFinite(v));
      const extents = group.map((s) => s.extentRatio).filter((v) => Number.isFinite(v));
      return {
        morphology: key || "(kanıt yok)",
        morphologyClass: MORPHOLOGY_CLASS[key] || null,
        n: group.length,
        stats: describeNumbers(values),
        extent: describeNumbers(extents),
      };
    })
    .filter((row) => row.n > 0);
}

/**
 * Eşik bantlarının gerçek oranlarda doluluğu: `preciousProbability` eşikleri
 * `spreadRatio` üzerine KARŞI-OLGUSAL katman olarak uygulanır (arşivde hale/
 * çekirdek oranı yok — dosya başındaki ayrım).
 */
export function thresholdOverlay(samples = []) {
  const levels = {};
  const bands = { sharp: 0, between: 0, oxidized: 0, unmeasured: 0 };
  for (const sample of samples) {
    const spread = sample.spreadRatio;
    const key = sample.morphology || "(kanıt yok)";
    if (!Number.isFinite(spread)) {
      bands.unmeasured += 1;
      levels[key] = { ...(levels[key] || {}), unmeasured: (levels[key]?.unmeasured || 0) + 1 };
      continue;
    }
    if (spread <= SPREAD_SHARP) bands.sharp += 1;
    else if (spread >= SPREAD_OXIDIZED) bands.oxidized += 1;
    else bands.between += 1;
    const level = preciousProbability([{ type: "metal", metalSpread: spread }]).level;
    levels[key] = levels[key] || {};
    levels[key][level] = (levels[key][level] || 0) + 1;
  }
  return { levels, bands };
}

/** Depo kaynaklarında eşik dosyasına yapılan referanslar (yazıcı/okuyucu ayrımı için). */
export function thresholdReferences({ root = ROOT, dirs = ["ui", "scripts"], read = readFileSync, list = readdirSync, stat = statSync } = {}) {
  const hits = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = list(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const path = join(dir, name);
      let info = null;
      try {
        info = stat(path);
      } catch {
        continue;
      }
      if (info.isDirectory()) {
        walk(path);
        continue;
      }
      if (!/\.(?:m?js|cjs|ts)$/.test(name)) continue;
      let text = "";
      try {
        text = read(path, "utf-8");
      } catch {
        continue;
      }
      const lines = text.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (!line.includes("metalSignature.json")) return;
        hits.push({
          file: path.slice(root.length + 1).replaceAll("\\", "/"),
          line: index + 1,
          text: line.trim(),
        });
      });
    }
  };
  for (const dir of dirs) walk(join(root, dir));
  return hits;
}

/**
 * ÇALIŞMA ANI kanıtı: `fs` okuma sayacı takılır ve `preciousProbability`
 * çağrılır; eşik dosyası okunursa `reads > 0`. Modülün kendisi `node:fs`
 * içermez (`sourceClean`), yani import anında da okuyacak bir yolu yoktur —
 * iki kanıt birlikte yazılır.
 */
export async function runtimeThresholdReads({ fsModule = null, source = null } = {}) {
  // ESM ad alanı salt-okunurdur; CJS `default` nesnesi sayaç takılabilir.
  const namespace = fsModule || (await import("node:fs"));
  const fs = namespace.default || namespace;
  const originalSync = fs.readFileSync;
  const originalPromises = fs.promises?.readFile;
  const hits = [];
  const watch = (path) => {
    if (String(path).includes("metalSignature.json")) hits.push(String(path));
  };
  fs.readFileSync = function counted(path, ...rest) {
    watch(path);
    return originalSync.call(this, path, ...rest);
  };
  if (originalPromises) {
    fs.promises.readFile = function counted(path, ...rest) {
      watch(path);
      return originalPromises.call(this, path, ...rest);
    };
  }
  try {
    preciousProbability([{ type: "metal", metalSpread: 0.3 }]);
  } finally {
    fs.readFileSync = originalSync;
    if (originalPromises) fs.promises.readFile = originalPromises;
  }
  // Modül kaynağı okuma yüzeyi taşımıyor mu? (import anı da kapsanır)
  const text = source === null
    ? readFileSync(join(ROOT, "ui", "hybrid", "metalSignature.js"), "utf-8")
    : String(source);
  const sourceClean = !/(?:node:fs|readFileSync|readFile\b|createReadStream|\bimport\s*\()/.test(text);
  return { reads: hits.length, paths: hits, sourceClean };
}

/** Eşik kaynağı denetimi: dosya var mı, kim referans ediyor, okunuyor mu? */
export async function thresholdAudit({ root = ROOT, exists = existsSync } = {}) {
  const path = join(root, THRESHOLD_FILE);
  const references = thresholdReferences({ root });
  // OKUYUCU yalnız uygulama kodunda aranır: sonda/test kendi metninde eşik
  // dosyasının ADINI taşır (denetimin kendisi), bu bir okuyucu değildir.
  const readers = references.filter((hit) => hit.file.startsWith("ui/")
    && /readFile|JSON\.parse|import\s*\(/.test(hit.text));
  // YAZICI: eşik dosyasını üreten kod. 0.4.724'te `--apply` kaldırıldı → 0.
  const writers = references.filter((hit) => hit.file.startsWith("scripts/")
    && /writeFileSync/.test(hit.text) && !hit.file.includes("ThresholdProbe"));
  const runtime = await runtimeThresholdReads();
  return {
    file: THRESHOLD_FILE.replaceAll("\\", "/"),
    exists: exists(path),
    references,
    readers,
    writers,
    runtime,
    // Eşiklerin tek kaynağı modül sabitleridir; dosya okunmuyorsa karar oradadır.
    constants: {
      sharp: SPREAD_SHARP,
      oxidized: SPREAD_OXIDIZED,
      preciousClass: METAL_CLASS.PRECIOUS,
    },
  };
}

/** Rapor metni — tüm sayılar yukarıdaki ölçümlerden gelir. */
export function reportMarkdown({
  samples = [],
  perRoot = [],
  roots = [],
  generatedAt = "",
  auc = { auc: null, pos: 0, neg: 0 },
  tables = [],
  overlay = { levels: {}, bands: {} },
  audit = null,
} = {}) {
  const sign = "—";
  const cell = (value) => (Number.isFinite(value) ? String(value) : sign);
  const lines = [
    "# Değerli metal eşiklerinin gerçek arşivle sınanması",
    "",
    generatedAt ? `Üretim: ${generatedAt}` : "",
    `Veri: ${(roots || []).join(" · ") || "(kök verilmedi)"}`,
    "",
    "## Örnek",
    "",
    ...(perRoot || []).map((p) => `- ${p.root || "(kök)"}: **${p.cases}** vaka · **${p.samples}** metal · ${p.broken} bozuk dosya`),
    `- toplam metal kaydı: **${samples.length}**`,
    `- motor morfolojisi: ${Object.entries(morphologyCounts(samples.map((s) => ({ morphology: s.morphology }))))
      .map(([k, n]) => `${k} ${n}`)
      .join(" · ") || "yok"}`,
    "",
    "## Yayılım oranı × morfoloji",
    "",
    "| Morfoloji | Sınıf | n | min | medyan | p90 | max | 2·spreadM/uzun kenar (medyan) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...tables.map((row) => `| ${row.morphology} | ${row.morphologyClass || "—"} | ${row.n} | ${cell(row.stats.min)} | ${cell(row.stats.median)} | ${cell(row.stats.p90)} | ${cell(row.stats.max)} | ${cell(row.extent.median)} |`),
    "",
    `Ayrışma (AUC, değerli ↔ oksitlenmiş): **${auc.auc ?? "hesaplanamadı"}** (n ${auc.pos}/${auc.neg}; 0,5 = ayrım yok).`,
    "",
    "## Eşik bantları (motor oranı üzerine karşı-olgusal katman)",
    "",
    `- ≤ %${Math.round(SPREAD_SHARP * 100)} → "yüksek": **${overlay.bands.sharp}**`,
    `- %${Math.round(SPREAD_SHARP * 100)}–%${Math.round(SPREAD_OXIDIZED * 100)} → "belirsiz": **${overlay.bands.between}**`,
    `- ≥ %${Math.round(SPREAD_OXIDIZED * 100)} → "düşük": **${overlay.bands.oxidized}**`,
    `- ölçülemedi: **${overlay.bands.unmeasured}**`,
    "",
    "| Morfoloji | yüksek | belirsiz | düşük | ölçülemedi |",
    "| --- | --- | --- | --- | --- |",
    ...Object.entries(overlay.levels).map(([morph, counts]) =>
      `| ${morph} | ${counts.high || 0} | ${counts.uncertain || 0} | ${counts.low || 0} | ${counts.unmeasured || 0} |`),
    "",
    "## Karar",
    "",
    auc.auc !== null && auc.auc < 0.75
      ? "**Eşikler bu veriyle morfolojiyi AYIRMIYOR** (AUC < 0,75): değerli metal olasılığı hücresi gerçek kayıtlarda sınıf kanıtı yerine geçmez; sayı değiştirilmedi (kanıtsız eşik yazma yasağı)."
      : "Ayrışma 0,75 ve üzeri: eşikler bu örnekte morfolojiyi ayırıyor görünüyor — yine de eşik DEĞİŞTİRİLMEDİ; ayrı bir karar ve daha geniş örnek gerekir.",
    "",
    "## Eşik dosyası",
    "",
    `- \`${audit?.file || THRESHOLD_FILE}\` ${audit?.exists ? "VAR" : "YOK"}`,
    `- kaynak referansı: ${audit?.references?.length ?? 0} satır${audit?.references?.length ? ` (${audit.references.map((r) => `${r.file}:${r.line}`).join(", ")})` : ""}`,
    `- okuyucu deseni taşıyan referans: ${audit?.readers?.length ?? 0}`,
    `- yazıcı (eşik dosyasını üreten) referans: ${audit?.writers?.length ?? 0}${audit?.writers?.length ? "" : " — kalibrasyon artık yazmıyor"}`,
    `- çalışma anı okuma: ${audit?.runtime?.reads ?? 0} · modül kaynağında okuma yüzeyi: ${audit?.runtime?.sourceClean ? "YOK" : "VAR"}`,
    `- eşiklerin tek kaynağı: \`ui/hybrid/metalSignature.js\` sabitleri (sharp ${SPREAD_SHARP} · oxidized ${SPREAD_OXIDIZED})`,
    "",
    "## Sınır",
    "",
    "- Arşiv GÖRÜNTÜ tabanlıdır: `structures.metals` füzyon ızgarası (hale/çekirdek hücreleri) taşımaz. `preciousProbability`'nin asıl girdisi `metalSpread` buradan üretilemez; tablodaki oran motorun kendi `spreadRatio`'sudur ve eşik katmanı yalnız bu oran üzerine karşı-olgusal olarak uygulanmıştır.",
    "- Morfoloji motorun kendi etiketidir; \"gerçek\" nesne etiketi değildir (vaka görüntüleri zemin gerçeği taşımıyor).",
    "",
  ];
  const trimmed = [...lines];
  while (trimmed.length && String(trimmed[trimmed.length - 1]).trim() === "") trimmed.pop();
  return trimmed.join("\n");
}

/** Kökleri tarar, tabloyu ve denetimi kurar. */
export async function measure({ roots = [], deps = {} } = {}) {
  const all = [];
  const perRoot = [];
  for (const root of roots) {
    const result = readArchive({ root, ...deps });
    all.push(...result.samples);
    perRoot.push({ root, cases: result.cases, samples: result.samples.length, broken: result.broken.length });
  }
  const samples = preciousSamples(all);
  const values = samples.map((s) => s.spreadRatio);
  const labels = samples.map((s) => s.morphology);
  return {
    samples,
    perRoot,
    auc: separationAuc(values, labels),
    tables: morphologySpreadTable(samples),
    overlay: thresholdOverlay(samples),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const roots = [];
  let jsonOut = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--root") roots.push(argv[++i] ?? "");
    else if (a === "--json") jsonOut = true;
    else if (a === "-h" || a === "--help") {
      console.log("Kullanım: node scripts/preciousThresholdProbe.mjs [--root <arşiv>]... [--json]");
      return;
    } else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      process.exit(1);
    }
  }
  const scanRoots = roots.filter(Boolean).length ? roots.filter(Boolean) : defaultRoots();
  const { samples, perRoot, auc, tables, overlay } = await measure({ roots: scanRoots });
  if (!samples.length) {
    console.error("❌ Arşivde metal kaydı bulunamadı — ölçüm yapılmadı.");
    process.exit(2);
  }
  const audit = await thresholdAudit();
  const generatedAt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" }).format(new Date());
  const md = reportMarkdown({ samples, perRoot, roots: scanRoots, generatedAt, auc, tables, overlay, audit });
  const dir = join(ROOT, REPORT_DIR);
  mkdirSync(dir, { recursive: true });
  // Rapor bölüm motoruna yazılır; ham JSON üzerine yazım KALDIRILDI
  // (bölüm yapısını siliyordu — ölçüldü 2026-12-13).
  writeSectionsReport({
    reportPath: join(dir, "esik-olcumu.md"),
    jsonPath: join(dir, "esik-olcumu.json"),
    measurement: { generatedAt, roots: scanRoots, perRoot, auc, tables, overlay, audit, samples },
    lines: String(md).split("\n"),
  });

  console.log("📊 Değerli metal eşik ölçümü");
  console.log(`   metal: ${samples.length} · AUC ${auc.auc} (değerli ${auc.pos} / oksitlenmiş ${auc.neg})`);
  console.log(`   bantlar: ≤%${Math.round(SPREAD_SHARP * 100)} ${overlay.bands.sharp} · arası ${overlay.bands.between} · ≥%${Math.round(SPREAD_OXIDIZED * 100)} ${overlay.bands.oxidized}`);
  console.log(`   eşik dosyası: ${audit.exists ? "VAR" : "yok"} · referans ${audit.references.length} · çalışma anı okuma ${audit.runtime.reads}`);
  console.log(`   rapor: ${join(REPORT_DIR, "esik-olcumu.md")}`);
  if (jsonOut) console.log(JSON.stringify({ auc, tables, overlay, audit }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/degerli-metal/esik-olcumu.md",
];
