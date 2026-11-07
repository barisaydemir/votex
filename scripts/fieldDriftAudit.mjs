#!/usr/bin/env node
/**
 * fieldDriftAudit.mjs — KANAL KİMLİĞİ KAYMASI ölçüm sondası (saf ölçüm).
 *
 * Neden: operatör "alan eşleşmede sürekli değişken bir yapı var, bazen 1. kanaldan
 * bazen başka kanaldan geliyor" diyor. Bu iddia tahminle yanıtlanmaz: aynı kaydın
 * dilimlerinde ve farklı oturumlarda kanal imzaları karşılaştırılır.
 *
 * Ölçülen (kanal başına, dilim başına):
 *   - `aralık`      : max − min (ham birim)
 *   - `sd`          : standart sapma
 *   - `hücre sd`    : aynı 5 cm hücrede tekrar eden okumaların medyan sd'si
 *                     (konum kanalı ≈ gürültü tabanı; konum DEĞİLSE yüksek)
 *   - `tekil`       : ayrık değer sayısı
 *   - `adım |Δ|`    : ardışık satırlar arası medyan mutlak fark
 *   - üçlüler (#2-#3, #4-#6, #7-#9) için büyüklük ortancası ve CV'si
 *
 * Kayma hükmü: dilimler arasında kanalın İMZA PARMAK İZİ (hücre sd mertebesi +
 * aralık mertebesi) başka bir kanala geçmişse "kayma var" denir; geçmiyorsa
 * "kanal kimliği sabit" yazılır. Karar eşiği burada ölçüm kolaylığı içindir,
 * üretim kuralı DEĞİLDİR (üretim kararı ayrı modülde ve testlidir).
 *
 * Kullanım:
 *   node scripts/fieldDriftAudit.mjs                # son 6 kayıt, 4 dilim
 *   node scripts/fieldDriftAudit.mjs --files 3 --slices 6
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"));
const DIRS = [path.join(ROOT, "Votex", "recordings"), path.join(ROOT, "VotexArtemis", "recordings")];

const COLS = 12;
const CELL_CM = 5;

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const sd = (a) => {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};
const median = (a) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)];
};
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/** Kayıt metnini 12 sütunlu satırlara çevirir (bozuk satır sayısıyla). */
export function parseRows(text) {
  const rows = [];
  let bad = 0;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const nums = line.split(",").map((p) => Number(p.trim()));
    if (nums.length !== COLS || nums.some((v) => !Number.isFinite(v))) {
      bad += 1;
      continue;
    }
    rows.push(nums);
  }
  return { rows, bad };
}

/** Bir satır bloğunun kanal ölçümleri. */
export function measureBlock(rows) {
  const n = rows.length;
  if (!n) return { rows: 0, channels: [] };

  // Aynı 5 cm hücrede tekrar eden okumalar = kanalın kendi gürültüsü.
  const cells = new Map();
  for (const r of rows) {
    const key = `${Math.round(r[1] / CELL_CM)}_${Math.round(r[2] / CELL_CM)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(r);
  }
  const repeated = [...cells.values()].filter((g) => g.length >= 4);

  const channels = Array.from({ length: COLS }, (_, i) => {
    const values = rows.map((r) => r[i]);
    const within = repeated.map((g) => sd(g.map((r) => r[i]))).filter(Number.isFinite);
    let stepSum = 0;
    for (let k = 1; k < values.length; k += 1) stepSum += Math.abs(values[k] - values[k - 1]);
    return {
      index: i + 1,
      min: Math.min(...values),
      max: Math.max(...values),
      span: Math.max(...values) - Math.min(...values),
      sd: r2(sd(values)),
      cellSd: r2(median(within)),
      unique: new Set(values).size,
      step: r2(values.length > 1 ? stepSum / (values.length - 1) : 0),
    };
  });

  const triad = (idxs) => {
    const mag = rows.map((r) => Math.hypot(...idxs.map((i) => r[i - 1])));
    const m = mean(mag);
    return { median: r2(median(mag)), cv: r2(sd(mag) / m) };
  };

  return {
    rows: n,
    repeatCells: repeated.length,
    channels,
    triads: {
      tilt: triad([2, 3]),
      magnetic: triad([4, 5, 6]),
      orientation: triad([7, 8, 9]),
    },
  };
}

/** Satırları eşit dilimlere böler (dilim başına en az 30 satır). */
export function sliceRows(rows, count = 4) {
  const n = rows.length;
  const size = Math.floor(n / count);
  if (size < 30) return [rows];
  return Array.from({ length: count }, (_, i) => rows.slice(i * size, i === count - 1 ? n : (i + 1) * size));
}

const fmt = (v) => (v == null || Number.isNaN(v) ? "—" : String(v));
const pad = (s, w) => String(s).padStart(w);

function printBlock(label, block) {
  console.log(`  ${label} · ${block.rows} satır · tekrar hücresi ${block.repeatCells}`);
  console.log("    kanal " + Array.from({ length: COLS }, (_, i) => pad(`#${i + 1}`, 6)).join(""));
  const line = (key) => "    " + key.padEnd(6) + block.channels.map((c) => pad(fmt(c[key]), 6)).join("");
  console.log(line("span"));
  console.log(line("cellSd"));
  console.log(line("sd"));
  console.log(line("unique"));
  console.log(line("step"));
  const t = block.triads;
  console.log(
    `    üçlü ortanca/CV · #2#3 ${fmt(t.tilt.median)}/${fmt(t.tilt.cv)} · #4#6 ${fmt(t.magnetic.median)}/${fmt(t.magnetic.cv)} · #7#9 ${fmt(t.orientation.median)}/${fmt(t.orientation.cv)}`,
  );
}

/**
 * Kanal imza parmak izi: hücre sd mertebesi (gürültü tabanı) + aralık mertebesi.
 * Kayma, A kanalının izinin B kanalında görünmesidir.
 */
export function fingerprints(block) {
  return block.channels.map((c) => {
    const noise = c.cellSd;
    const noiseBucket = noise == null || Number.isNaN(noise) ? "yok" : noise <= 1 ? "sessiz" : noise <= 8 ? "orta" : "gürültülü";
    const spanBucket = c.span <= 2 ? "sabit" : c.span <= 50 ? "dar" : c.span <= 500 ? "geniş" : "çok geniş";
    return { index: c.index, print: `${noiseBucket}/${spanBucket}`, cellSd: noise, span: c.span };
  });
}

/**
 * Kanal kimliği testinin KESİN hali: iki oturumun kanallarını ÖZELLİKLERE göre
 * eşleştirir. Aynı fiziksel büyüklük başka kanal numarasına geçtiyse eşleştirme
 * kimlik dışına düşer.
 *
 * Özellikler (kanal başına, oturum içinde z-skorlanır): log10 medyan |Δ|,
 * log10 hücre sd, log10 aralık, tekil oranı. Eşleştirme açgözlüdür (en yakın
 * çiftler önce) — 12! permütasyon denenmez, bu bir ÖLÇÜM kolaylığıdır.
 */
export function channelFeatures(block) {
  const zs = (values) => {
    const m = mean(values.filter((v) => Number.isFinite(v)));
    const s = sd(values.filter((v) => Number.isFinite(v)));
    return values.map((v) => (Number.isFinite(v) && s > 0 ? (v - m) / s : 0));
  };
  const step = zs(block.channels.map((c) => Math.log10((c.step ?? 0) + 1e-3)));
  const cell = zs(block.channels.map((c) => Math.log10((c.cellSd ?? 0) + 1e-3)));
  const span = zs(block.channels.map((c) => Math.log10((c.span ?? 0) + 1e-3)));
  const uniq = zs(block.channels.map((c) => c.unique / Math.max(1, block.rows)));
  return block.channels.map((c, i) => [step[i], cell[i], span[i], uniq[i]]);
}

/** Açgözlü en yakın eşleştirme: dönen dizi `[aIndex] = bIndex`. */
export function matchChannels(featuresA, featuresB) {
  const pairs = [];
  for (let i = 0; i < featuresA.length; i += 1) {
    for (let j = 0; j < featuresB.length; j += 1) {
      let d = 0;
      for (let k = 0; k < featuresA[i].length; k += 1) d += (featuresA[i][k] - featuresB[j][k]) ** 2;
      pairs.push({ a: i, b: j, d });
    }
  }
  pairs.sort((x, y) => x.d - y.d);
  const usedA = new Set();
  const usedB = new Set();
  const map = new Array(featuresA.length).fill(null);
  for (const p of pairs) {
    if (usedA.has(p.a) || usedB.has(p.b)) continue;
    usedA.add(p.a);
    usedB.add(p.b);
    map[p.a] = p.b;
  }
  return map;
}

/** İki dilimin parmak izlerini karşılaştırır: kaç kanal izini değiştirdi? */
export function compareFingerprints(a, b) {
  const swapped = [];
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].print === b[i].print) continue;
    const target = b.findIndex((x) => x.print === a[i].print);
    swapped.push({
      channel: a[i].index,
      from: a[i].print,
      to: b[i].print,
      matchesChannel: target >= 0 ? target + 1 : null,
    });
  }
  return swapped;
}

function main() {
  const args = process.argv.slice(2);
  const argNum = (flag, fallback) => {
    const i = args.indexOf(flag);
    const v = i >= 0 ? Number(args[i + 1]) : NaN;
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const maxFiles = argNum("--files", 6);
  const slices = argNum("--slices", 4);

  const entries = [];
  for (const dir of DIRS) {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (_) {
      continue;
    }
    for (const name of names) {
      if (!name.toLowerCase().endsWith(".bin")) continue;
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      if (stat.size === 0) continue;
      entries.push({ path: full, name, size: stat.size, mtimeMs: stat.mtimeMs });
    }
  }
  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  const chosen = entries.slice(-maxFiles);
  if (!chosen.length) {
    console.error("kayıt bulunamadı (Votex/VotexArtemis recordings)");
    process.exitCode = 2;
    return;
  }

  console.log(`ölçüm: ${chosen.length} kayıt · dilim ${slices}`);
  const summaries = [];
  for (const entry of chosen) {
    const { rows, bad } = parseRows(fs.readFileSync(entry.path, "latin1"));
    console.log(`\n== ${entry.name} · ${rows.length} satır · bozuk ${bad}`);
    if (!rows.length) continue;
    const blocks = sliceRows(rows, slices);
    const prints = [];
    blocks.forEach((block, i) => {
      const measured = measureBlock(block);
      printBlock(`dilim ${i + 1}/${blocks.length}`, measured);
      prints.push(fingerprints(measured));
    });
    for (let i = 1; i < prints.length; i += 1) {
      const changed = compareFingerprints(prints[0], prints[i]);
      if (!changed.length) {
        console.log(`    → dilim 1 ↔ ${i + 1}: kanal kimliği DEĞİŞMEDİ`);
      } else {
        for (const c of changed) {
          const moved = c.matchesChannel ? ` (iz #${c.matchesChannel}'de görünüyor)` : "";
          console.log(`    → dilim 1 ↔ ${i + 1}: #${c.channel} ${c.from} → ${c.to}${moved}`);
        }
      }
    }
    const whole = measureBlock(rows);
    summaries.push({
      name: entry.name,
      rows: rows.length,
      prints: fingerprints(whole),
      features: channelFeatures(whole),
    });
  }

  if (summaries.length > 1) {
    console.log("\n== OTURUMLAR ARASI (tüm kayıt) ==");
    const base = summaries[0];
    console.log("    kanal " + Array.from({ length: COLS }, (_, i) => pad(`#${i + 1}`, 12)).join(""));
    for (const s of summaries) {
      console.log("    " + s.name.slice(-20).padEnd(6) + s.prints.map((p) => pad(p.print, 12)).join(""));
    }
    for (const s of summaries.slice(1)) {
      const changed = compareFingerprints(base.prints, s.prints);
      console.log(`    ${base.name.slice(-20)} ↔ ${s.name.slice(-20)}: ${changed.length} kanal izi farklı`);
      const map = matchChannels(base.features, s.features);
      const moved = map
        .map((b, a) => ({ a: a + 1, b: b + 1 }))
        .filter((p) => p.a !== p.b);
      if (!moved.length) {
        console.log("      kimlik eşleşmesi: AYNI (12/12 kanal kendi numarasında)");
      } else {
        const text = moved.map((p) => `#${p.a}→#${p.b}`).join(", ");
        console.log(`      kimlik eşleşmesi: ${12 - moved.length}/12 aynı · kayan: ${text}`);
      }
    }
  }
}

if (process.argv[1] && process.argv[1].endsWith("fieldDriftAudit.mjs")) main();
