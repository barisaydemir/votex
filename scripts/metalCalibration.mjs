#!/usr/bin/env node
/**
 * metalCalibration.mjs — metal yayılım eşiklerini GERÇEK SAHA VERİSİYLE sınar.
 *
 * Soru: "geniş hale = oksitlenmiş taban metal, dar/keskin = değerli metal"
 * kuralının eşikleri (1.5 / 0.6) veriye oturuyor mu, yoksa uydurma mı?
 *
 * Veri kaynağı: uygulamanın kendi analiz arşivi (`%APPDATA%\Votex\archive` ve
 * `…\VotexArtemis\archive`) — her vakada `surface.json` içindeki ÖLÇÜLÜ
 * `structures.metals` kayıtları ve motorun morfoloji kanıtı
 * (`evidence.reasons` → `morphology:diffuse|core_halo|compact`).
 *
 * Yöntem (uydurma yok):
 *   1. Her metal için aday ölçüler toplanır: `spreadM`, `widthM/lengthM`,
 *      motorun `spreadRatio`/`rectangularity` alanları, morfoloji etiketi.
 *   2. Adaylar AYRIŞTIRMA gücüne göre elenir: `diffuse` (oksitlenmiş) ile
 *      `compact` (keskin) sınıfları arasında AUC hesaplanır. AUC ≈ 0.5 →
 *      alan sınıfları AYIRMIYOR; o alandan eşik türetilmez.
 *   3. Öneri yalnız yeterli ayrıştırma varsa üretilir; yoksa rapor açıkça
 *      "bu veriyle eşik değişikliği desteklenmiyor" der ve `--apply` REDDEDER.
 *
 * Kullanım:
 *   node scripts/metalCalibration.mjs                ← arşivleri tara, rapor yaz
 *   node scripts/metalCalibration.mjs --root <dir>   ← tek arşiv kökü
 *   node scripts/metalCalibration.mjs --apply        ← öneriyi eşik dosyasına yaz
 *   node scripts/metalCalibration.mjs --json         ← özet JSON'u konsola bas
 *
 * Çıktı: reports/metal-calibration/latest.md · latest.json
 * Çıkış: 0 = rapor yazıldı · 2 = veri yok · 1 = --apply reddedildi/başarısız.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dirname, "..");

/** Rapor klasörü (repo köküne göre). */
export const CALIBRATION_DIR = join("reports", "metal-calibration");
/** Eşiklerin tek kaynağı — `--apply` yalnız buraya yazar. */
export const THRESHOLD_FILE = join("shared", "metalSignature.json");
/** Arşiv kökleri (varsayılan). */
export function defaultRoots(env = process.env) {
  const appData = env.APPDATA || join(homedir(), "AppData", "Roaming");
  return [join(appData, "Votex", "archive"), join(appData, "VotexArtemis", "archive")];
}

/** Karşılaştırılacak iki sınıf: oksitlenme kanıtı vs keskin çekirdek. */
export const POSITIVE_MORPH = "morphology:diffuse";
export const NEGATIVE_MORPH = "morphology:compact";
/** Aday alanın "ayrıştırıyor" sayılması için gereken AUC (0.5 = ayrım yok). */
export const MIN_AUC = 0.75;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const round = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

/**
 * Bir `surface.json`ın metal kayıtları → kalibrasyon örnekleri.
 * Ölçü okunamayan alan `null` kalır (0'a çevrilmez).
 */
export function metalSamplesFromSurface(surface, caseId = "") {
  const list = surface?.structures?.metals;
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const metal of list) {
    if (!metal || typeof metal !== "object") continue;
    const widthM = num(metal.widthM ?? metal.width_m);
    const lengthM = num(metal.lengthM ?? metal.length_m);
    const spreadM = num(metal.spreadM ?? metal.spread_m);
    const reasons = Array.isArray(metal.evidence?.reasons) ? metal.evidence.reasons.map(String) : [];
    out.push({
      caseId,
      widthM,
      lengthM,
      spreadM,
      // Bizim oranımız: hale çapı / çekirdek uzun kenarı.
      extentRatio: widthM > 0 && lengthM > 0 && spreadM > 0 && spreadM !== null
        ? round((2 * spreadM) / Math.max(widthM, lengthM), 3)
        : null,
      // Motorun kendi alanları (ölçülmüş; adlandırma farkı kabul edilir).
      engineSpreadRatio: num(metal.spreadRatio),
      rectangularity: num(metal.geometry?.rectangularity),
      elongation: num(metal.geometry?.elongation),
      fieldStrength: num(metal.fieldStrength),
      confidence: num(metal.confidence),
      morphology: reasons.find((r) => r.startsWith("morphology:")) || "",
    });
  }
  return out;
}

/** Sayı dizisi → dağılım özeti (boş → n:0). */
export function describeNumbers(values = []) {
  const list = (Array.isArray(values) ? values : []).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return { n: 0 };
  const q = (p) => list[Math.min(list.length - 1, Math.max(0, Math.floor(p * list.length)))];
  return {
    n: list.length,
    min: round(list[0]),
    p10: round(q(0.1)),
    p25: round(q(0.25)),
    median: round(q(0.5)),
    p75: round(q(0.75)),
    p90: round(q(0.9)),
    max: round(list[list.length - 1]),
  };
}

/**
 * Bir alan kullanılabilir mi? Tüm değerler neredeyse aynıysa (ör. `spreadM`
 * ayak izinden türetilmiş → oran hep 1.00) o alan AYIRT ETMEZ.
 * @returns {{usable:boolean, reason:string, share:number}}
 */
export function degenerateField(values = [], tolerance = 0.02) {
  const list = (Array.isArray(values) ? values : []).filter((v) => Number.isFinite(v));
  if (list.length < 5) return { usable: false, reason: "örnek az (n < 5)", share: 1 };
  const median = describeNumbers(list).median;
  const near = list.filter((v) => Math.abs(v - median) <= tolerance).length / list.length;
  if (near >= 0.95) {
    return {
      usable: false,
      reason: `değerlerin %${Math.round(near * 100)}'i ${median} civarında (türetilmiş/ sabit alan)`,
      share: round(near, 3),
    };
  }
  return { usable: true, reason: "", share: round(near, 3) };
}

/**
 * AUC: `positive` grubun değerleri `negative` grubunkilerden ne sıklıkla büyük
 * (eşitlik 0.5 sayılır). 1 = kusursuz ayrım, 0.5 = ayrım yok.
 */
export function separationAuc(values = [], labels = []) {
  const pos = [];
  const neg = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    if (labels[i] === POSITIVE_MORPH) pos.push(v);
    else if (labels[i] === NEGATIVE_MORPH) neg.push(v);
  }
  if (!pos.length || !neg.length) return { auc: null, pos: pos.length, neg: neg.length };
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0;
  return { auc: round(wins / (pos.length * neg.length), 3), pos: pos.length, neg: neg.length };
}

/** Morfoloji dağılımı (motorun kendi sınıfları). */
export function morphologyCounts(samples = []) {
  const counts = {};
  for (const s of samples) {
    const key = s.morphology || "(yok)";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/** Aday alanları (etiket + değer erişimi) — tek liste, ikinci tanım yazma. */
export const CANDIDATE_FIELDS = [
  { key: "extentRatio", label: "bizim oran (2·spreadM / uzun kenar)" },
  { key: "engineSpreadRatio", label: "motor spreadRatio" },
  { key: "rectangularity", label: "geometri rectangularity" },
  { key: "elongation", label: "geometri elongation" },
];

/**
 * Karar: bu veriyle eşik değişikliği destekleniyor mu?
 * Yalnız `usable` alanlardan ve `MIN_AUC` eşiğini geçen ayrıştırmadan öneri
 * üretilir; aksi hâlde `proposal` null ve gerekçe yazılır.
 */
export function calibrationVerdict(samples = []) {
  const usableFields = [];
  const rejectedFields = [];
  const labels = samples.map((s) => s.morphology);
  for (const field of CANDIDATE_FIELDS) {
    const values = samples.map((s) => s[field.key]);
    const measured = values.filter((v) => Number.isFinite(v));
    if (!measured.length) {
      rejectedFields.push({ ...field, reason: "alan ölçülmemiş (null)" });
      continue;
    }
    const degenerate = degenerateField(measured);
    if (!degenerate.usable) {
      rejectedFields.push({ ...field, reason: degenerate.reason });
      continue;
    }
    const { auc, pos, neg } = separationAuc(values, labels);
    if (auc === null) {
      rejectedFields.push({ ...field, reason: "iki sınıfı da taşıyan örnek yok" });
      continue;
    }
    if (auc < MIN_AUC) {
      rejectedFields.push({
        ...field,
        reason: `ayrıştırmıyor (AUC ${auc} < ${MIN_AUC}; n ${pos}/${neg})`,
      });
      continue;
    }
    usableFields.push({ ...field, auc, pos, neg, stats: describeNumbers(measured) });
  }
  const best = usableFields.slice().sort((a, b) => b.auc - a.auc)[0] || null;
  return {
    samples: samples.length,
    measured: samples.filter((s) => Number.isFinite(s.extentRatio)).length,
    morphology: morphologyCounts(samples),
    usableFields,
    rejectedFields,
    proposal: best
      ? {
          field: best.key,
          auc: best.auc,
          // Eşikler sınıf medyanlarının ortasından (veriye oturur, yuvarlanır).
          oxidizedFrom: round((describeNumbers(samples.filter((s) => s.morphology === POSITIVE_MORPH).map((s) => s[best.key])).median + describeNumbers(samples.filter((s) => s.morphology === NEGATIVE_MORPH).map((s) => s[best.key])).median) / 2, 2),
        }
      : null,
    refused: !best,
  };
}

/** Rapor metni — tüm sayılar yukarıdaki ölçümlerden gelir. */
export function reportMarkdown({ verdict, roots = [], generatedAt = "" } = {}) {
  const v = verdict || { samples: 0, morphology: {}, usableFields: [], rejectedFields: [], proposal: null };
  const lines = [
    "# Metal yayılım kalibrasyonu",
    "",
    generatedAt ? `Üretim: ${generatedAt}` : "",
    `Veri: ${(roots || []).join(" · ") || "(kök verilmedi)"}`,
    "",
    "## Örnek",
    "",
    `- metal kaydı: **${v.samples}**`,
    `- yayılım oranı hesaplanabilen: **${v.measured}**`,
    `- motor morfolojisi: ${Object.entries(v.morphology || {}).map(([k, n]) => `${k} ${n}`).join(" · ") || "yok"}`,
    "",
    "## Aday alanlar",
    "",
    "| Alan | Durum | Gerekçe / AUC |",
    "| --- | --- | --- |",
    ...(v.usableFields || []).map(
      (f) => `| ${f.label} | ✅ kullanılabilir | AUC ${f.auc} (n ${f.pos}/${f.neg}) |`,
    ),
    ...(v.rejectedFields || []).map((f) => `| ${f.label} | ⛔ elendi | ${f.reason} |`),
    "",
    "## Karar",
    "",
    v.proposal
      ? `Öneri: **${v.proposal.field}** alanında eşik ${v.proposal.oxidizedFrom} (AUC ${v.proposal.auc}) — \`--apply\` ile yazılabilir.`
      : "**Bu veriyle eşik değişikliği desteklenmiyor.** Hiçbir aday alan oksitlenme/keskin sınıflarını yeterince ayırmıyor; mevcut eşikler veriyle doğrulanamadı ama veriyle çürütülmedi de — sayı UYDURULUP yazılmaz.",
    "",
    "Not: motorun `morphology:*` etiketi bu veride ayrışan tek sinyaldir (dosya başındaki dağılım); sayısal alanlar iç içedir. Eşik kalibrasyonu için hale genliği/çapı ayrı ÖLÇÜLMELİ (motor hücre bazlı halo çıkarımı yapmıyor).",
    "",
  ];
  // Satır araları korunur (başlık/tablo okunur kalsın); yalnız SONDAKİ boş satırlar atılır.
  const trimmed = [...lines];
  while (trimmed.length && String(trimmed[trimmed.length - 1]).trim() === "") trimmed.pop();
  return trimmed.join("\n");
}

/* ── Koşum ───────────────────────────────────────────────── */

/** Bir arşiv kökündeki tüm vakaları okur (bozuk dosya atlanır, sayısı raporlanır). */
export function readArchive({ root, exists = existsSync, read = readFileSync, list = readdirSync } = {}) {
  const samples = [];
  const broken = [];
  if (!root || !exists(root)) return { cases: 0, samples, broken };
  let cases = 0;
  for (const id of list(root)) {
    const path = join(root, id, "surface.json");
    if (!exists(path)) continue;
    cases += 1;
    try {
      const surface = JSON.parse(read(path, "utf-8"));
      samples.push(...metalSamplesFromSurface(surface, id));
    } catch {
      broken.push(id);
    }
  }
  return { cases, samples, broken };
}

/** Kökleri tarar ve hükme bağlar. */
export function calibrate({ roots = [], deps = {} } = {}) {
  const all = [];
  const perRoot = [];
  for (const root of roots) {
    const result = readArchive({ root, ...deps });
    all.push(...result.samples);
    perRoot.push({ root, cases: result.cases, samples: result.samples.length, broken: result.broken.length });
  }
  return { verdict: calibrationVerdict(all), perRoot, samples: all };
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/metalCalibration.mjs [--root <arşiv>]... [--json] [--apply]\n" +
      "  Analiz arşivindeki metal kayıtlarını okur, yayılım eşiklerinin veriyle\n" +
      "  desteklenip desteklenmediğini ölçer ve rapor yazar.\n" +
      "  --apply: öneri varsa shared/metalSignature.json'a yazar (yoksa REDDEDER).",
  );
}

function main() {
  const argv = process.argv.slice(2);
  const roots = [];
  let jsonOut = false;
  let apply = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") roots.push(argv[++i] ?? "");
    else if (a === "--json") jsonOut = true;
    else if (a === "--apply") apply = true;
    else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }
  const scanRoots = roots.filter(Boolean).length ? roots.filter(Boolean) : defaultRoots();
  const { verdict, perRoot, samples } = calibrate({ roots: scanRoots });

  if (!samples.length) {
    console.error("❌ Arşivde metal kaydı bulunamadı — kalibrasyon yapılmadı.");
    console.error(`   taranan kökler: ${scanRoots.join(" · ")}`);
    process.exit(2);
  }

  const generatedAt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" }).format(new Date());
  const dir = join(ROOT, CALIBRATION_DIR);
  mkdirSync(dir, { recursive: true });
  const md = reportMarkdown({ verdict, roots: scanRoots, generatedAt });
  writeFileSync(join(dir, "latest.md"), md, "utf-8");
  writeFileSync(
    join(dir, "latest.json"),
    `${JSON.stringify({ generatedAt, roots: scanRoots, perRoot, verdict, samples }, null, 2)}\n`,
    "utf-8",
  );

  console.log("📊 Metal yayılım kalibrasyonu");
  console.log(`   vakalar: ${perRoot.map((p) => `${p.cases}`).join(" + ")} · metal kaydı: ${verdict.samples}`);
  console.log(`   morfoloji: ${Object.entries(verdict.morphology).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
  for (const f of verdict.usableFields) console.log(`   ✅ ${f.label} — AUC ${f.auc}`);
  for (const f of verdict.rejectedFields) console.log(`   ⛔ ${f.label} — ${f.reason}`);
  console.log(
    verdict.proposal
      ? `   öneri: ${verdict.proposal.field} → eşik ${verdict.proposal.oxidizedFrom}`
      : "   öneri YOK — bu veriyle eşik değişikliği desteklenmiyor",
  );
  console.log(`   rapor: ${join(dir, "latest.md")}`);
  if (jsonOut) console.log(JSON.stringify({ verdict, perRoot }, null, 2));

  if (!apply) return;
  if (!verdict.proposal) {
    console.error("\n⛔ --apply REDDEDİLDİ: veri eşikleri desteklemiyor (uydurma eşik yazılmaz).");
    process.exit(1);
  }
  const path = join(ROOT, THRESHOLD_FILE);
  mkdirSync(join(ROOT, "shared"), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify(
      {
        source: "metalCalibration",
        generatedAt,
        field: verdict.proposal.field,
        auc: verdict.proposal.auc,
        thresholds: { oxidizedFrom: verdict.proposal.oxidizedFrom },
        samples: verdict.samples,
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );
  console.log(`\n✅ eşikler yazıldı: ${path}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
