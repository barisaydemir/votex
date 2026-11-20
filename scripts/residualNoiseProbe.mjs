#!/usr/bin/env node
/**
 * residualNoiseProbe.mjs — RESIDUAL (kayan medyan artığı) GÜRÜLTÜ ÖLÇÜMÜ.
 *
 * Yalnız ölçüm: karar vermez, uygulamaya bağlanmaz. Her kanal için üç görünüm
 * ölçülür ve gürültü tabanı (robust σ = 1.4826 × MAD) olarak basılır:
 *
 *   - `ham`       : değerin kendisi, σ = 1.4826·MAD(x) / (kanal kayması dahil)
 *   - `fark`      : ardışık fark Δx, σ = 1.4826·MAD(Δx)/√2 (zaman farkı)
 *   - `artık`     : x − medyan(x, pencere ortası), σ = 1.4826·MAD(artık)
 *
 * Yanlış alarm oranı: her görünümde |z| > K olan satır oranı; z = artık / σ.
 * Not: σ aynı kayıttan ölçüldüğü için bu oran "kendi kendini normalize eden"
 * bir tabandır — gerçek yanlış alarm için boş alan kaydı ayrıca gerekir.
 *
 * Sakin pencere referansı (`--quiet`): her kanalın en sakin penceresinden alınan σ
 * YALNIZ ALT SINIRDIR — en küçük pencere seçildiği için gerçek gürültüyü olduğundan
 * düşük gösterir; boş alan yerine geçmez.
 *
 * Kullanım:
 *   node scripts/residualNoiseProbe.mjs [--files 3] [--median 61] [--k 3] [--quiet]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { parseRows } from "./channelClassProbe.mjs";

const ROOT = path.resolve(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"));
const DIR = path.join(ROOT, "Votex", "recordings");
const MAD_TO_SD = 1.4826;
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

export function median(a) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function robustSd(a) {
  if (!a.length) return NaN;
  const m = median(a);
  return MAD_TO_SD * median(a.map((v) => Math.abs(v - m)));
}

/**
 * Tek boyutlu, ortası merkezli kayan medyan; pencere kenarında daraltılır.
 * Sıralı pencere artımlı tutulur (ikili arama + ekle/çıkar), her örnek için
 * tam sıralama yapılmaz.
 */
export function rollingMedian(values, window) {
  const half = Math.floor(window / 2);
  const out = new Array(values.length);
  const sorted = [];
  const lowerBound = (v) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const medianOfSorted = () => {
    const n = sorted.length;
    const m = Math.floor(n / 2);
    return n % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
  };
  let added = 0;
  let removed = 0;
  for (let i = 0; i < values.length; i += 1) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(values.length, i + half + 1);
    while (added < hi) {
      sorted.splice(lowerBound(values[added]), 0, values[added]);
      added += 1;
    }
    while (removed < lo) {
      sorted.splice(lowerBound(values[removed]), 1);
      removed += 1;
    }
    out[i] = medianOfSorted();
  }
  return out;
}

/** Bir kanal için üç görünümün σ ve |z|>k oranlarını döndürür. */
export function channelViews(values, { window, k }) {
  const diffs = [];
  for (let i = 1; i < values.length; i += 1) diffs.push(values[i] - values[i - 1]);
  const med = rollingMedian(values, window);
  const resid = values.map((v, i) => v - med[i]);

  const view = (series, sigma) => {
    const z = series.map((v) => (sigma > 0 ? v / sigma : 0));
    const over = z.filter((v) => Math.abs(v) > k).length;
    return {
      sigma: r2(sigma),
      alarmPct: series.length ? r2((100 * over) / series.length) : null,
    };
  };

  const medRaw = median(values);
  const sdRaw = robustSd(values);
  const sdDiff = robustSd(diffs) / Math.SQRT2;
  const sdResid = robustSd(resid);
  return {
    ham: view(values.map((v) => v - medRaw), sdRaw),
    fark: view(diffs, sdDiff),
    artik: view(resid, sdResid),
  };
}

/**
 * Boş alan yerine: kanalın en sakin penceresini bul ve σ'yı oradan al.
 * Her pencerede ardışık farkların robust σ'sı ölçülür; en küçüğü seçilir.
 * Seçim en-sakin olduğu için bu σ gerçek tabandan biraz düşük çıkar; sonuç
 * üst sınır değil alt sınır gibi yorumlanmalıdır.
 */
export function quietReference(values, window, step = Math.max(1, Math.floor(window / 2))) {
  let best = { sigma: Infinity, start: -1 };
  for (let s = 0; s + window <= values.length; s += step) {
    const seg = values.slice(s, s + window);
    const diffs = [];
    for (let i = 1; i < seg.length; i += 1) diffs.push(seg[i] - seg[i - 1]);
    const sigma = robustSd(diffs) / Math.SQRT2;
    if (sigma < best.sigma) best = { sigma, start: s };
  }
  return Number.isFinite(best.sigma) ? { sigma: best.sigma, start: best.start } : null;
}

/** Verilen σ ile tüm kayıt için |artık|>k oranı. */
export function alarmWithSigma(values, sigma, { window, k }) {
  const med = rollingMedian(values, window);
  let over = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (sigma > 0 && Math.abs((values[i] - med[i]) / sigma) > k) over += 1;
  }
  return values.length ? r2((100 * over) / values.length) : null;
}

/** #9 (index 8) → #10 (index 9) bağlaşımı için eşikler; sayılar burada tek yerde. */
export const COUPLING_SLICES = 4;
export const COUPLING_R2_MIN = 0.1;
/** Bu sayının altındaki kayıtlarda (dilim başına kısa) eğim işareti güvenilir değildir. */
export const COUPLING_MIN_ROWS = 300;

/** En küçük kareler: y = a + b·x. Sabit x/y için eğim ve R² null döner. */
export function linearFit(xs, ys) {
  const n = xs.length;
  if (n < 2) return { slope: null, rSquared: null };
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return { slope: null, rSquared: null };
  return {
    slope: sxy / sxx,
    rSquared: syy === 0 ? null : (sxy * sxy) / (sxx * syy),
  };
}

/**
 * Kayıt için #9–#10 bağlaşım denetimi. Tüm kayıtta R² düşükse ya da eğim
 * dilimler arasında işaret değiştiriyorsa `reasons` boş olmaz: bu durumda #10
 * değişimi gürültü olarak okunmamalıdır (kanal kimliği/karışıklığı şüphesi).
 */
export function couplingCheck(rows) {
  const x = rows.map((r) => r[8]);
  const y = rows.map((r) => r[9]);
  const overall = linearFit(x, y);
  const slopes = [];
  const sliceRows = [];
  for (let s = 0; s < COUPLING_SLICES; s += 1) {
    const a = Math.floor((x.length * s) / COUPLING_SLICES);
    const b = Math.floor((x.length * (s + 1)) / COUPLING_SLICES);
    const fit = linearFit(x.slice(a, b), y.slice(a, b));
    slopes.push(fit.slope);
    sliceRows.push(b - a);
  }
  const signs = new Set(slopes.filter((v) => Number.isFinite(v) && v !== 0).map((v) => Math.sign(v)));
  const reasons = [];
  if (signs.size > 1) reasons.push("eğim dilimler arasında işaret değiştiriyor");
  if (overall.rSquared !== null && overall.rSquared < COUPLING_R2_MIN) reasons.push(`R² < ${COUPLING_R2_MIN}`);
  const unreliable = x.length < COUPLING_MIN_ROWS;
  return {
    slopes: slopes.map(r2),
    sampleCount: x.length,
    sliceRows,
    unreliable,
    overallR2: r2(overall.rSquared),
    reasons,
  };
}

function printCoupling(name, rows) {
  const c = couplingCheck(rows);
  const slopeText = c.slopes.map((v) => (v === null ? "—" : String(v))).join(" | ");
  const sliceText = c.sliceRows.join("/");
  console.log(
    `  #9–#10 bağlaşım (eğim, ${COUPLING_SLICES} dilim): ${slopeText} · örnek ${c.sampleCount} (dilim ${sliceText}) · tüm kayıt R² ${c.overallR2 ?? "—"}`,
  );
  if (c.unreliable) {
    console.log(
      `  GÜVENİLMEZ (${name}): ${c.sampleCount} satır < ${COUPLING_MIN_ROWS} — dilim eğim işaretleri kısa dosyada gürültüdür, işaret değişimi gerçek sayılmamalı.`,
    );
  }
  if (c.reasons.length === 0) return;
  console.log(
    `  UYARI (${name}): ${c.reasons.join("; ")} — #10 varyasyonu gerçek gürültü olarak okunmamalı (kanal kimliği/karışıklığı şüphesi).`,
  );
}

function quietMain(names, { window, k }) {
  console.log(`\n--- SAKİN PENCERE REFERANSI (boş alan yerine) · pencere=${window} · eşik |z|>${k}`);
  console.log("    σ ALT SINIRDIR: kanalın en sakin penceresinden (ardışık fark robust σ, min) alınır.");
  console.log("    En küçük pencere seçildiği için gerçek gürültüyü olduğundan düşük gösterir.");
  for (const name of names) {
    const { rows } = parseRows(fs.readFileSync(path.join(DIR, name), "utf8"));
    console.log(`\n== ${name} · ${rows.length} satır`);
    if (rows.length < window * 2) {
      console.log("  satır sayısı yetersiz, atlandı");
      continue;
    }
    printCoupling(name, rows);
    console.log("    kanal  σ_sakin  başlangıç  tüm kayıt %  sakin pencere %  durum");
    for (let c = 0; c < 12; c += 1) {
      const values = rows.map((r) => r[c]);
      const ref = quietReference(values, window);
      if (!ref) continue;
      const all = alarmWithSigma(values, ref.sigma, { window, k });
      const med = rollingMedian(values, window);
      const seg = values.slice(ref.start, ref.start + window);
      let qOver = 0;
      seg.forEach((v, j) => {
        if (ref.sigma > 0 && Math.abs((v - med[ref.start + j]) / ref.sigma) > k) qOver += 1;
      });
      // σ = 0: sakin pencerede ardışık fark hiç değişmiyor. Bu gürültüsüz değil,
      // sabit ya da kuantize (değer adımı) demektir; oran 0 gibi okunmasın diye "—" basılır.
      const flat = ref.sigma === 0;
      const allCell = flat ? "—" : String(all);
      const quietCell = flat ? "—" : String(r2((100 * qOver) / seg.length));
      const status = flat ? "sabit/kuantize (σ=0, gürültü ölçülemez)" : "ölçüldü";
      console.log(
        `    #${String(c + 1).padEnd(2)} ${String(r2(ref.sigma)).padStart(7)} ${String(ref.start).padStart(10)} ${allCell.padStart(12)} ${quietCell.padStart(15)}  ${status}`,
      );
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  const num = (flag, fallback) => {
    const i = args.indexOf(flag);
    const v = i >= 0 ? Number(args[i + 1]) : NaN;
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const maxFiles = num("--files", 3);
  const pick = args.indexOf("--largest");
  const window = num("--median", 61);
  const k = num("--k", 3);

  const quiet = args.indexOf("--quiet") >= 0;
  let names = [];
  try {
    names = fs
      .readdirSync(DIR)
      .filter((n) => n.endsWith(".bin"))
      .map((n) => ({ n, mtimeMs: fs.statSync(path.join(DIR, n)).mtimeMs, size: fs.statSync(path.join(DIR, n)).size }))
      .filter((e) => e.size > 0)
      .sort((a, b) => (pick >= 0 ? b.size - a.size : a.mtimeMs - b.mtimeMs))
      .slice(pick >= 0 ? 0 : -maxFiles, pick >= 0 ? maxFiles : undefined)
      .map((e) => e.n);
  } catch (_) {
    console.error("kayıt klasörü okunamadı:", DIR);
    process.exitCode = 2;
    return;
  }
  if (!names.length) {
    console.error("kayıt bulunamadı:", DIR);
    process.exitCode = 2;
    return;
  }

  console.log(`pencere=${window} satır · eşik |z|>${k}`);
  for (const name of names) {
    const { rows, bad } = parseRows(fs.readFileSync(path.join(DIR, name), "utf8"));
    if (quiet) continue;
    console.log(`\n== ${name} · ${rows.length} satır · bozuk ${bad}`);
    if (rows.length < window) {
      console.log("  satır sayısı pencereden az, atlandı");
      continue;
    }
    printCoupling(name, rows);
    console.log("    kanal   ham σ  ham %   fark σ  fark %  artık σ artık %");
    for (let c = 0; c < 12; c += 1) {
      const values = rows.map((r) => r[c]);
      const v = channelViews(values, { window, k });
      console.log(
        `    #${String(c + 1).padEnd(2)} ${String(v.ham.sigma).padStart(8)} ${String(v.ham.alarmPct).padStart(6)} ${String(v.fark.sigma).padStart(8)} ${String(v.fark.alarmPct).padStart(6)} ${String(v.artik.sigma).padStart(8)} ${String(v.artik.alarmPct).padStart(6)}`,
      );
    }
  }
  if (quiet) quietMain(names, { window, k });
}

if (process.argv[1] && process.argv[1].endsWith("residualNoiseProbe.mjs")) {
  main();
}
