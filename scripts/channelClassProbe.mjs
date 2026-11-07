#!/usr/bin/env node
/**
 * channelClassProbe.mjs — KANAL SINIFLANDIRMASI için HAM ÖZELLİK ölçümü.
 *
 * Neden: 0.4.483'te eklenen sınıflandırıcı pencerede `unique` sayısına bakıyor;
 * operatör "çoğu zaman değişik algılıyor" dedi. Eşiği tahminle değiştirmek
 * yerine gerçek kayıtlarda her kanalın davranışı ölçülür:
 *
 *   - `tekil`       : penceredeki farklı değer sayısı (mevcut kuralın girdisi)
 *   - `tekil oranı` : tekil / satır
 *   - `durma`       : |Δ| = 0 olan adım oranı (ızgara koordinatı aynı değerde bekler)
 *   - `küçük adım`  : |Δ| ≤ aralık × %1 olan adım oranı (gürültü tabanı)
 *   - `sıçrama`     : |Δ| > aralık × %5 olan adım oranı (ızgara hücre değişimi)
 *   - `adım ort.`   : ortalama |Δ|
 *
 * Karar bu betikte VERİLMEZ: yalnız ölçüm basar. Üretim kuralı
 * `ui/device/channelFollow.js`te ve testlidir.
 *
 * Kullanım:
 *   node scripts/channelClassProbe.mjs [--files 3] [--window 600] [--step 300]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  measureChannelClasses,
  stabiliseClasses,
} from "../ui/device/channelFollow.js";

const ROOT = path.resolve(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"));
const DIR = path.join(ROOT, "Votex", "recordings");
const COLS = 12;

const median = (a) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)];
};
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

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

/**
 * 0.4.483'teki (eski) kural — YALNIZ karşılaştırma için burada durur.
 * Üretim kodu bu kuralı kullanmaz: `tekil ≤ 64` bu cihazda 12 kanalın 9'unu
 * "konum" sayıyordu, bu yüzden sınıf pencere başına zıplıyordu.
 */
export function legacyClass(f) {
  if (f.span === 0) return "sabit";
  if (f.unique <= 64 && f.uniqueRatio !== null && f.uniqueRatio <= 0.6 && f.dwell !== 1) {
    return "konum";
  }
  return f.span > 0 ? "sinyal" : "tanımsız";
}

/** Pencere başına kanal özellikleri — hepsi ölçülen sayı. */
export function channelFeatures(window, index) {
  const values = window.map((r) => r[index]);
  const n = values.length;
  let min = Infinity;
  let max = -Infinity;
  const steps = [];
  for (let i = 0; i < n; i += 1) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
    if (i > 0) steps.push(Math.abs(v - values[i - 1]));
  }
  const span = max - min;
  const unique = new Set(values).size;
  const dwell = steps.length ? steps.filter((d) => d === 0).length / steps.length : 0;
  const small = steps.length
    ? steps.filter((d) => d <= Math.max(span * 0.01, 0)).length / steps.length
    : 0;
  const jump = steps.length ? steps.filter((d) => d > span * 0.05).length / steps.length : 0;
  return {
    index: index + 1,
    span: r2(span),
    unique,
    uniqueRatio: r2(n ? unique / n : null),
    dwell: r2(dwell),
    small: r2(small),
    jump: r2(jump),
    step: r2(steps.length ? steps.reduce((s, v) => s + v, 0) / steps.length : 0),
    medianStep: r2(median(steps)),
  };
}

function main() {
  const args = process.argv.slice(2);
  const num = (flag, fallback) => {
    const i = args.indexOf(flag);
    const v = i >= 0 ? Number(args[i + 1]) : NaN;
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const maxFiles = num("--files", 3);
  const win = num("--window", 600);
  const step = num("--step", 300);

  const entries = [];
  try {
    for (const name of fs.readdirSync(DIR)) {
      if (!name.endsWith(".bin")) continue;
      const full = path.join(DIR, name);
      const stat = fs.statSync(full);
      if (stat.size === 0) continue;
      entries.push({ full, name, size: stat.size, mtimeMs: stat.mtimeMs });
    }
  } catch (_) {
    console.error("kayıt klasörü okunamadı:", DIR);
    process.exitCode = 2;
    return;
  }
  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  const chosen = entries.slice(-maxFiles);
  if (!chosen.length) {
    console.error("kayıt bulunamadı:", DIR);
    process.exitCode = 2;
    return;
  }

  console.log(`ölçüm: ${chosen.length} kayıt · pencere ${win} · adım ${step}`);
  const classCounts = Array.from({ length: COLS }, () => ({}));
  for (const entry of chosen) {
    const { rows, bad } = parseRows(fs.readFileSync(entry.full, "latin1"));
    if (!rows.length) continue;
    const windows = [];
    for (let end = Math.min(win, rows.length); end <= rows.length; end += step) {
      windows.push(rows.slice(end - win, end));
    }
    if (!windows.length) continue;
    console.log(`\n== ${entry.name} · ${rows.length} satır · bozuk ${bad} · ${windows.length} pencere`);
    const perChannel = Array.from({ length: COLS }, () => []);
    for (const w of windows) {
      for (let i = 0; i < COLS; i += 1) perChannel[i].push(channelFeatures(w, i));
    }
    const measured = windows.map((w) =>
      measureChannelClasses({ names: Array.from({ length: COLS }, (_, i) => `#${i + 1}`), rows: w }),
    );
    for (const m of measured) {
      for (const c of m.channels) {
        classCounts[c.index - 1][c.cls] = (classCounts[c.index - 1][c.cls] || 0) + 1;
      }
    }
    const med = (list, key) => median(list.map((x) => x[key]).filter(Number.isFinite));
    console.log("    kanal" + Array.from({ length: COLS }, (_, i) => String(i + 1).padStart(7)).join(""));
    const line = (label, key, digits = 2) =>
      "    " +
      label.padEnd(11) +
      Array.from({ length: COLS }, (_, i) => {
        const v = med(perChannel[i], key);
        return String(v == null || Number.isNaN(v) ? "—" : Number(v.toFixed(digits))).padStart(7);
      }).join("");
    console.log(line("aralık", "span", 0));
    console.log(line("tekil", "unique", 0));
    console.log(line("tekil oranı", "uniqueRatio"));
    console.log(line("durma", "dwell"));
    console.log(line("küçük adım", "small"));
    console.log(line("sıçrama", "jump"));
    console.log(line("adım ort.", "step", 1));
    // GÖSTERİLEN sınıfın kaç kez değiştiği: eski kural (histerezissiz) ↔
    // yeni kural + sınıf histerezisi. Operatörün "değişik algılıyor" dediği
    // şey tam olarak bu sayıdır; ham sınıf dağılımı değil.
    const legacyShown = perChannel.map((list) => list.map((f) => legacyClass(f)));
    const newShown = Array.from({ length: COLS }, () => []);
    let previous = {};
    for (const w of windows) {
      const m = measureChannelClasses({
        names: Array.from({ length: COLS }, (_, i) => `#${i + 1}`),
        rows: w,
        previous,
      });
      const st = stabiliseClasses({ previous, measurement: m });
      previous = st.next;
      for (const c of st.measurement.channels) newShown[c.index - 1].push(c.cls);
    }
    const flips = (list) => list.reduce((n, cls, i) => (i > 0 && cls !== list[i - 1] ? n + 1 : n), 0);
    console.log("    sınıf DEĞİŞİMİ (pencere başına gösterilen):");
    console.log("      kanal" + Array.from({ length: COLS }, (_, i) => String(i + 1).padStart(7)).join(""));
    console.log(
      "      eski".padEnd(12) + legacyShown.map((l) => String(flips(l)).padStart(7)).join(""),
    );
    console.log(
      "      yeni".padEnd(12) + newShown.map((l) => String(flips(l)).padStart(7)).join(""),
    );
    const current = Array.from({ length: COLS }, (_, i) => {
      const counts = classCounts[i];
      const total = Object.values(counts).reduce((s, v) => s + v, 0) || 1;
      return Object.entries(counts)
        .map(([cls, c]) => `${cls} ${Math.round((c / total) * 100)}%`)
        .join(" ");
    });
    console.log("    yeni kural (ham sınıf dağılımı):");
    for (let i = 0; i < COLS; i += 1) console.log(`      #${i + 1}: ${current[i] || "—"}`);
  }
}

if (process.argv[1] && process.argv[1].endsWith("channelClassProbe.mjs")) main();
