#!/usr/bin/env node
/**
 * lidarWallTest.mjs — #12'NİN LİDAR OLDUĞUNU DUVAR TESTİYLE ÖLÇER (salt okur).
 *
 * Test (operatör, 2026-12-15): cihaz duvara dik, kıpırdamadan, sırayla
 * 0,5 / 1 / 2 / 3 m uzağa kondu; son adımda lidar penceresi elle kapatıldı.
 * Kimlik testi kartı adım pencerelerini dosyaya yazmadığı için ölçüm HAM
 * oturum kaydından yapılır (`%APPDATA%\Votex\recordings\cihaz-ble-*.bin` +
 * `.arrivals.csv`: her parça varış zamanıyla, satır başına 12 kolon).
 *
 * Kural (sonuçtan bağımsız; merdiven VARSAYILMAZ):
 *  - PLATO: jiroskop (#4–#6) sakin (|değer| < `CALM_GYRO`) ve #12 son satırların
 *    medyanından en çok `PLATEAU_TOL` sapan ardışık satırlar;
 *  - aynı seviyedeki platolar (`PLATEAU_TOL` içinde) birleşir; toplam süresi
 *    en uzun `distances.length` seviye seçilir, ZAMAN sırasıyla operatörün
 *    mesafe sırasına eşlenir (kısa kesintiler — önünden geçen el/gövde — elenir);
 *  - mesafe ↔ #12 doğrusu en küçük kareler; artıklar raporlanır.
 *
 *   node scripts/lidarWallTest.mjs --from 2026-12-15T10:40:55 --to 2026-12-15T10:44:30
 *     [--distances 0.5,1,2,3] [--dir <kayıt klasörü>] [--no-write]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { splitSections, templateFromSections, writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Bu betiğin yazdığı rapor (rapor koruması `reportGuard` bunu okur). */
export const REPORT_PATHS = ["reports/cihaz-kimlik/lidar-duvar-testi.md"];
const OUT = path.join(ROOT, ...REPORT_PATHS[0].split("/"));

/** Jiroskop sakinlik eşiği (ham birim; duruş gürültüsü ≈ 15–20). */
export const CALM_GYRO = 60;
/** Plato toleransı (#12 birimi; duruş gürültüsü ≈ 1). */
export const PLATEAU_TOL = 8;
/** Kalibre sayılmak için en büyük artık (#12 birimi ≈ cm). */
export const CALIBRATED_RESIDUAL = 3;
/** En kısa plato (satır; ≈ 18 satır/s). */
export const MIN_PLATEAU_ROWS = 15;

const LIDAR = 11;
const GYRO = [3, 4, 5];

function median(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Ham kayıt satırları: [{ t, v:[12 sayı] }] — yalnız 12 kolonlu satırlar. */
export function readRecordingRows(binPath) {
  const arrivals = binPath.replace(/\.bin$/i, ".arrivals.csv");
  if (!fs.existsSync(arrivals)) return [];
  const data = fs.readFileSync(binPath);
  const out = [];
  const lines = fs.readFileSync(arrivals, "utf8").split(/\r?\n/).slice(1);
  for (const line of lines) {
    const [t, off, n] = line.split(",").map(Number);
    if (![t, off, n].every(Number.isFinite)) continue;
    for (const row of data.subarray(off, off + n).toString("latin1").split(/\r?\n/)) {
      const parts = row.trim().split(",");
      if (parts.length !== 12) continue;
      const v = parts.map(Number);
      if (v.every(Number.isFinite)) out.push({ t, v });
    }
  }
  return out;
}

/** Sakin ve sabit #12 platoları. */
export function findPlateaus(rows, { calmGyro = CALM_GYRO, tol = PLATEAU_TOL, minRows = MIN_PLATEAU_ROWS } = {}) {
  const out = [];
  let cur = [];
  const close = () => {
    if (cur.length >= minRows) {
      const vals = cur.map((r) => r.v[LIDAR]);
      out.push({ start: cur[0].t, end: cur[cur.length - 1].t, rows: cur.length, level: median(vals), values: vals });
    }
  };
  for (const row of rows) {
    const calm = GYRO.every((i) => Math.abs(row.v[i]) < calmGyro);
    const ref = cur.length ? median(cur.slice(-15).map((r) => r.v[LIDAR])) : null;
    if (calm && ref !== null && Math.abs(row.v[LIDAR] - ref) <= tol) {
      cur.push(row);
      continue;
    }
    close();
    cur = calm ? [row] : [];
  }
  close();
  return out;
}

/** Aynı seviyedeki platoları birleştir; en uzun `count` seviyeyi zaman sırasıyla döndür. */
export function pickLevels(plateaus, count, { tol = PLATEAU_TOL } = {}) {
  const levels = [];
  for (const p of plateaus) {
    const hit = levels.find((l) => Math.abs(l.level - p.level) <= tol);
    if (hit) {
      hit.parts.push(p);
      hit.values.push(...p.values);
      hit.durationS += (p.end - p.start) / 1000;
      hit.level = median(hit.values);
    } else {
      levels.push({ level: p.level, first: p.start, durationS: (p.end - p.start) / 1000, values: [...p.values], parts: [p] });
    }
  }
  return levels
    .sort((a, b) => b.durationS - a.durationS)
    .slice(0, count)
    .sort((a, b) => a.first - b.first)
    .map((l) => {
      const m = l.values.reduce((s, x) => s + x, 0) / l.values.length;
      const sd = Math.sqrt(l.values.reduce((s, x) => s + (x - m) ** 2, 0) / l.values.length);
      return { level: l.level, first: l.first, durationS: Number(l.durationS.toFixed(1)), rows: l.values.length, sd: Number(sd.toFixed(2)) };
    });
}

/** En küçük kareler doğrusu + R² + artıklar. */
export function fitLine(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = (sxy * sxy) / (sxx * syy);
  const residuals = ys.map((y, i) => y - (slope * xs[i] + intercept));
  return { slope, intercept, r2, residuals };
}

/** Tek tip: platodaki seviyeler mesafeyle birlikte artıyor mu. */
export function isMonotonic(levels) {
  return levels.every((l, i) => i === 0 || l.level > levels[i - 1].level);
}

export function analyseWallTest(rows, distancesM) {
  const plateaus = findPlateaus(rows);
  const levels = pickLevels(plateaus, distancesM.length);
  if (levels.length < distancesM.length) {
    return { ok: false, reason: `yeterli plato yok (${levels.length}/${distancesM.length})`, plateaus, levels };
  }
  const cm = distancesM.map((d) => d * 100);
  const fit = fitLine(cm, levels.map((l) => l.level));
  // El kapatma: en son seviyeden SONRA görülen en küçük #12 değerleri.
  const after = rows.filter((r) => r.t > levels[levels.length - 1].first);
  const lows = after.map((r) => r.v[LIDAR]).filter((v) => v < levels[0].level / 2).sort((a, b) => a - b);
  const cover = lows.length ? { rows: lows.length, min: lows[0], max: lows[lows.length - 1], median: median(lows) } : null;
  return { ok: true, plateaus, levels, distancesM, fit, monotonic: isMonotonic(levels), cover };
}

const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace(".", ",") : "—");
const clock = (ms) => new Date(ms).toLocaleTimeString("tr-TR", { hour12: false });

export function reportLines(result, { source = "", window = "" } = {}) {
  const lines = ["# #12 lidar — duvar mesafe testi", ""];
  lines.push(`Kaynak: ham oturum kaydı \`${source}\` · pencere ${window} · üretici \`scripts/lidarWallTest.mjs\``);
  lines.push("", "## Platolar (cihaz sabit, jiroskop sakin)", "");
  if (!result.ok) {
    lines.push(`Ölçülmedi: ${result.reason}.`, "");
    return lines;
  }
  lines.push("| mesafe | başlangıç | süre (s) | satır | #12 medyan | sapma (sd) | doğrudan artık |", "|---|---|---|---|---|---|---|");
  result.levels.forEach((l, i) => {
    lines.push(`| ${f(result.distancesM[i], 1)} m | ${clock(l.first)} | ${f(l.durationS)} | ${l.rows} | ${f(l.level, 0)} | ${f(l.sd, 2)} | ${f(result.fit.residuals[i])} |`);
  });
  const c = result.cover;
  lines.push("", "## Sonuç", "");
  lines.push(`- Mesafe arttıkça #12 ${result.monotonic ? "**düzenli artıyor**" : "**düzenli ARTMIYOR**"}.`);
  lines.push(`- Doğru: #12 ≈ **${f(result.fit.slope, 3)} × mesafe(cm) + ${f(result.fit.intercept)}** · R² **${f(result.fit.r2, 4)}**.`);
  lines.push(`- Plato gürültüsü (sd): ${result.levels.map((l) => f(l.sd, 2)).join(" · ")} birim.`);
  lines.push(`- El kapatma: ${c ? `${c.rows} satır, #12 ${f(c.min, 0)}–${f(c.max, 0)} (medyan ${f(c.median, 0)})` : "görülmedi"}.`);
  lines.push("", "## Sınırlar", "");
  lines.push("- Mesafeler operatörün koyduğu değerlerdir (lidar camından); kayıtta ayrıca doğrulanmaz.");
  const worst = Math.max(...result.fit.residuals.map((r) => Math.abs(r)));
  lines.push(worst <= CALIBRATED_RESIDUAL
    ? `- En büyük artık ${f(worst)} birim (≤ ${CALIBRATED_RESIDUAL}): ölçek KALİBRE — mesafe(cm) ≈ (#12 − ${f(result.fit.intercept)}) / ${f(result.fit.slope, 3)}.`
    : `- En büyük artık ${f(worst)} birim (> ${CALIBRATED_RESIDUAL}): ölçek ve sıfır noktası KALİBRE edilmiş sayılmaz.`);
  lines.push("- Adımlar ham oturum kaydından plato olarak bulunur (kimlik kartı gerekmez).");
  lines.push("");
  return lines;
}

function argValue(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function runLidarWallTest({ from, to, distancesM = [0.5, 1, 2, 3], dir = null, write = true } = {}) {
  const recordDir = path.resolve(dir ?? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Votex", "recordings"));
  const fromMs = new Date(from).getTime();
  const toMs = new Date(to).getTime();
  const files = fs.existsSync(recordDir)
    ? fs.readdirSync(recordDir).filter((n) => /^cihaz-ble-.*\.bin$/i.test(n)).map((n) => path.join(recordDir, n))
    : [];
  const rows = files
    .flatMap((file) => {
      const st = fs.statSync(file);
      // Dosya pencereden önce bittiyse okunmaz (büyük klasörde hız).
      return st.mtimeMs < fromMs ? [] : readRecordingRows(file);
    })
    .filter((r) => r.t >= fromMs && r.t <= toMs)
    .sort((a, b) => a.t - b.t);
  const result = analyseWallTest(rows, distancesM);
  const lines = reportLines(result, { source: recordDir, window: `${clock(fromMs)}–${clock(toMs)} (${rows.length} satır)` });
  if (write) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    if (!fs.existsSync(OUT)) {
      const parts = splitSections(lines);
      const title = parts.preamble[0]?.startsWith("# ") ? parts.preamble.shift() : "";
      fs.writeFileSync(OUT, templateFromSections({ title, sections: parts.sections }), "utf8");
    }
    writeSectionsReport({ reportPath: OUT, jsonPath: OUT.replace(/\.md$/, ".json"), measurement: { root: recordDir }, lines });
  }
  return { result, lines, rows: rows.length };
}

function main(argv) {
  const from = argValue(argv, "--from");
  const to = argValue(argv, "--to");
  if (!from || !to) {
    console.error("kullanım: node scripts/lidarWallTest.mjs --from <ISO> --to <ISO> [--distances 0.5,1,2,3] [--dir <klasör>] [--no-write]");
    return 2;
  }
  const distancesM = (argValue(argv, "--distances") || "0.5,1,2,3").split(",").map(Number);
  const { lines } = runLidarWallTest({ from, to, distancesM, dir: argValue(argv, "--dir") ?? null, write: !argv.includes("--no-write") });
  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
