#!/usr/bin/env node
/**
 * reportBlocks.mjs — SAYI TAŞIYAN RAPORLARI ÖLÇÜMDEN ÜRETEN ORTAK MODÜL.
 *
 * Sorun: sonda raporları elle yazılıyordu ve ölçüm sayıları iki yerde duruyordu
 * (ölçüm + markdown). Bir sayı değişince markdown eski sayıyı taşımaya devam
 * ediyordu.
 *
 * Kural: rapor dosyası ELLE yazılır, SAYILARI elle yazılmaz. Sayı taşıyan her
 * yer iki biçimden biridir:
 *   1. `<!-- AUTO:ad --> … <!-- /AUTO:ad -->` bloğu — koşumda ölçümden üretilir,
 *   2. `{{ad}}` yer tutucusu — `meta`dan dolar.
 *
 * Sonda ölçümü JSON'a yazdıktan sonra `refreshReport` çağırır ve markdown
 * kendiliğinden tazelenir.
 *
 * Bilinmeyen blok ya da yer tutucu SESSİZCE geçilmez: hata verir (yazım hatası
 * raporu boş bırakmasın).
 */

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Ölçülen değer: en çok ÜÇ ondalık, Türkçe virgül. Üç ondalık, ölçümdeki
 * değerin yuvarlanmadan yazılmasını sağlar (ör. yarıçap 3,225).
 */
export function fmt(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return String(Math.round(n * 1000) / 1000).replace(".", ",");
}

/** Ölçümün tarihi (YYYY-MM-DD) — koşum anından. */
export function dateOf(at) {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "—" : d.toISOString().slice(0, 10);
}

/** Çalışan kodun sürümü (`package.json`) — rapor bunu ölçümle birlikte taşır. */
export function packageVersion(root = ROOT) {
  try {
    const text = readFileSync(join(root, "package.json"), "utf8");
    return String(JSON.parse(text).version || "—");
  } catch {
    return "—";
  }
}

/**
 * Ölçümün VERİ KÖKLERİ: ölçümün kendi yazdığı yollar (kayıt klasörü, kökler,
 * kayıt dosyaları). Ölçüm hiç yol yazmamışsa varsayılan kayıt klasörü kullanılır;
 * yazmışsa varsayılan EKLENMEZ (kendi kaynağını bildiren ölçüme ikinci kök
 * karıştırılmaz).
 */
export function dataRoots(measurement = {}, { env = process.env } = {}) {
  const roots = new Set();
  const push = (value) => {
    if (typeof value === "string" && value.trim()) roots.add(value.trim());
  };
  for (const key of ["recordDir", "dir", "root", "archiveDir"]) push(measurement[key]);
  if (Array.isArray(measurement.roots)) measurement.roots.forEach(push);
  for (const record of measurement.records || []) push(record?.source || record?.dir);
  if (!roots.size) {
    const appdata = env.APPDATA || join(homedir(), "AppData", "Roaming");
    push(env.VOTEX_RECORD_DIR || join(appdata, "Votex", "recordings"));
  }
  return [...roots];
}

/**
 * Kaynak verinin parmak izi: var olan köklerdeki dosya sayısı, toplam bayt ve
 * EN YENİ değişiklik zamanı. Veri yoksa `null` (uydurma damga yazılmaz).
 */
export function sourceStamp(roots = []) {
  let files = 0;
  let bytes = 0;
  let newestMs = 0;
  const present = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { walk(path); continue; }
      let stat;
      try {
        stat = statSync(path);
      } catch {
        continue;
      }
      files += 1;
      bytes += stat.size;
      if (stat.mtimeMs > newestMs) newestMs = stat.mtimeMs;
    }
  };
  for (const root of roots) {
    try {
      if (!statSync(root).isDirectory()) continue;
    } catch {
      continue;
    }
    present.push(root);
    walk(root);
  }
  if (!files) return null;
  return { roots: present, files, bytes, newestAt: new Date(newestMs).toISOString() };
}

/**
 * Ölçüme kaynak veri parmak izini ekler (varsa korunur). Veri okunamıyorsa
 * alan YAZILMAZ: "bilinmiyor" uydurulmaz.
 */
export function withSourceData(measurement = {}) {
  if (measurement.sourceData) return measurement;
  const stamp = sourceStamp(dataRoots(measurement));
  return stamp ? { ...measurement, sourceData: stamp } : measurement;
}

// Blok AÇILIŞ işaretiyle başlar; içerik bir sonraki işarete (ya da dosya
// sonuna) kadar uzanır. Böylece taze dosyada içerik olmasa da, üretilmiş
// dosyada eski içerik de aynı kuralla yenilenir.
export const AUTO_RE = /<!-- AUTO:([a-z0-9-]+) -->[\s\S]*?(?=<!-- \/?AUTO:|$)/g;
export const TOKEN_RE = /\{\{([a-z0-9-]+)\}\}/g;

/** Yeni (durumsuz) eşleme nesnesi — `lastIndex` taşınmaz. */
export function autoRegex() {
  return new RegExp(AUTO_RE.source, "g");
}

/** Blokların DIŞINDA kalan metin (sayı denetimi ve testler için). */
export function proseOf(markdown) {
  return String(markdown)
    .replace(autoRegex(), "")
    .replace(/<!-- \/?AUTO:[a-z0-9-]+ -->/g, "");
}

// ÖLÇÜM sayısı desenleri: ondalık (0,502 · 0.502), birimli sayı (29 ms · 5 m ·
// 12 nokta), oran (29/29), ölçü çarpımı (11 × 6,3), yüzde (%50 istisna: etiket).
const MEASURE_PATTERNS = [
  /\d+[.,]\d+/g,
  /\d+\s*(?:ms|sn|dk|nokta|örnek|hücre|kare|kapı|test|adım)\b/g,
  /\d+\s*(?:m|s)\b/g,
  /\b\d+\/\d+\b/g,
  /\d+\s*[×x]\s*\d+/g,
];

/**
 * Blok DIŞINDA kalan ÖLÇÜM sayıları. "3B", "2B", "CANLI 3D", "P2" gibi adlar
 * sayılmaz: bunlar ölçüm değeri değil, ürünün kendi adıdır.
 *
 * @param {string} prose
 * @returns {string[]} eşleşen metinler (boş = temiz)
 */
export function handWrittenNumbers(prose) {
  const found = [];
  for (const re of MEASURE_PATTERNS) {
    for (const m of String(prose).matchAll(new RegExp(re.source, "g"))) found.push(m[0]);
  }
  return found;
}

/**
 * Rapor markdown'unu ölçümden üretir: AUTO bloklarını yeniler, yer
 * tutucuları doldurur. Bilinmeyen ad hata verir.
 *
 * @param {string} markdown rapor dosyası (şablon + son üretilmiş içerik)
 * @param {object} measurement ölçüm (JSON'un kendisi)
 * @param {{blocks?:Record<string,Function>, meta?:object}} options
 * @returns {{text:string, blocks:string[], tokens:string[]}}
 */
export function renderReport(markdown, measurement, { blocks = {}, meta = {} } = {}) {
  if (!measurement || typeof measurement !== "object") throw new Error("ölçüm yok");
  const used = [];
  const withBlocks = String(markdown).replace(autoRegex(), (_all, name) => {
    const render = blocks[name];
    if (typeof render !== "function") throw new Error(`bilinmeyen otomatik blok: ${name}`);
    used.push(name);
    return `<!-- AUTO:${name} -->\n${render(measurement, meta)}\n`;
  });
  const filled = [];
  const text = withBlocks.replace(new RegExp(TOKEN_RE.source, "g"), (_all, name) => {
    if (!(name in meta)) throw new Error(`bilinmeyen yer tutucu: {{${name}}}`);
    filled.push(name);
    return String(meta[name]);
  });
  return { text, blocks: used, tokens: filled };
}

/**
 * Üretilmiş bir belgeyi BÖLÜMLERE ayırır: `## ` başlıkları bölüm sınırıdır,
 * ilk başlıktan önceki kısım `preamble`dır.
 *
 * Bölüm bazlı geçiş için: sayı taşıyan her bölüm kendi AUTO bloğundan gelir,
 * başlıklar şablonda metin olarak kalır. Tek parça "tüm belge" bloğu DEĞİLDİR.
 *
 * @param {string[]} lines
 * @returns {{preamble:string[], sections:Array<{id:string, heading:string, body:string[]}>}}
 */
export function splitSections(lines) {
  const list = Array.isArray(lines) ? lines.map((line) => String(line)) : [];
  const preamble = [];
  const sections = [];
  let current = null;
  for (const line of list) {
    if (line.startsWith("## ")) {
      current = { id: `s${sections.length + 1}`, heading: line, body: [] };
      sections.push(current);
      continue;
    }
    (current ? current.body : preamble).push(line);
  }
  // Başlık altındaki ilk boş satır gövdeye girer; kırpılırken korunur.
  for (const section of sections) {
    while (section.body.length && section.body[0] === "") section.body.shift();
    while (section.body.length && section.body[section.body.length - 1] === "") section.body.pop();
  }
  while (preamble.length && preamble[preamble.length - 1] === "") preamble.pop();
  return { preamble, sections };
}

/** Bölüm listesini blok haritasına çevirir (`s0` = preamble). */
export function sectionBlocks({ preamble = [], sections = [] } = {}) {
  const blocks = {};
  const body = (lines) => (Array.isArray(lines) ? lines.join("\n") : "");
  blocks.s0 = () => body(preamble);
  for (const section of sections) {
    const lines = Array.isArray(section) ? section.body : section.body;
    blocks[section.id] = () => body(lines);
  }
  return blocks;
}

/**
 * Bölüm listesinden ŞABLON üretir: başlıklar metin, gövdeler AUTO bloğu.
 * Yalnız geçiş sırasında şablonu bir kez yazmak için kullanılır; sonra şablon
 * elle/commit'te durur ve test onu JSON'la karşılaştırır.
 *
 * @param {{title?:string, note?:string, preamble?:string[], sections?:Array}} parts
 */
export function templateFromSections({ title = "", note = "", preamble = [], sections = [] } = {}) {
  const out = [];
  if (title) out.push(title, "");
  if (note) out.push(note, "");
  out.push("<!-- AUTO:s0 -->", "<!-- /AUTO:s0 -->", "");
  for (const section of sections) {
    out.push(section.heading, "", `<!-- AUTO:${section.id} -->`, `<!-- /AUTO:${section.id} -->`, "");
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}

/**
 * BÖLÜM BAZLI rapor yazımı: sonda kendi ürettiği satırları verir, metin
 * bölümlere ayrılır, JSON'a yazılır ve markdown JSON'dan tazelenir.
 *
 * Sayılar hâlâ sondaya ait ÖLÇÜM değerleridir (JSON'da durur); markdown'a elle
 * yazılmaz. Bölümler ayrı bloklardır — tek parça "tüm belge" bloğu değil.
 *
 * @param {{reportPath:string, jsonPath:string, measurement?:object, lines:string[]}} options
 */
export function writeSectionsReport({
  reportPath,
  jsonPath,
  measurement = {},
  lines = [],
} = {}) {
  const parts = splitSections(lines);
  // Belge başlığı (`# …`) şablonda durur: preamble'a ikinci kez yazılmaz.
  if (parts.preamble[0]?.startsWith("# ")) {
    parts.preamble.shift();
    while (parts.preamble[0] === "") parts.preamble.shift();
  }
  const at = measurement.at || new Date().toISOString();
  const data = {
    ...withSourceData(measurement),
    at,
    version: measurement.version || packageVersion(),
    preamble: parts.preamble,
    sections: parts.sections,
  };
  writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  // Şablon YOKSA (hedef yol ilk kez yazılıyor): bölüm işaretleri kurulmaz,
  // satırlar olduğu gibi yazılır — ikinci koşumda şablon varsa tazelenir.
  if (!existsSync(reportPath)) {
    writeFileSync(reportPath, `${lines.join("\n")}\n`, "utf8");
    return { path: reportPath, jsonPath, changed: true, text: lines.join("\n") };
  }
  const result = refreshReport({
    reportPath,
    measurement: data,
    blocks: sectionBlocks(data),
    meta: { date: dateOf(at), version: data.version },
  });
  return { path: reportPath, jsonPath, ...result };
}

/**
 * Raporu yerinde tazeler. Dosya zaten güncelse YAZMAZ (değişen bayt yok).
 *
 * `write:false` ile AYNI üreteç yalnız denetler: metin üretilir, karşılaştırılır
 * ve dosyaya dokunulmaz (`checkReport` bunu kullanır). Böylece tazeleme yolu ile
 * denetim yolu ayrı kod yazmaz.
 *
 * @param {{reportPath:string, measurement:object, blocks?:object, meta?:object, write?:boolean}} options
 */
export function refreshReport({
  reportPath,
  measurement,
  blocks = {},
  meta = {},
  write = true,
} = {}) {
  if (!reportPath) throw new Error("rapor yolu yok");
  let source;
  try {
    source = readFileSync(reportPath, "utf8");
  } catch {
    throw new Error(`rapor şablonu yok: ${reportPath}`);
  }
  const result = renderReport(source, measurement, { blocks, meta });
  const changed = result.text !== source;
  if (changed && write) writeFileSync(reportPath, result.text, "utf8");
  return {
    path: reportPath,
    changed,
    written: changed && write,
    blocks: result.blocks.length,
    tokens: result.tokens.length,
  };
}
