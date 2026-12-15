#!/usr/bin/env node
/**
 * livePositionAudit.mjs — GERÇEK kayıtta hangi sütun KONUM (yer değiştirme) gibi
 * davranıyor? Cihazı oynatmadan ölçülebilen kısım budur.
 *
 * Neden: canlı harita #2/#3 çiftini konum sanıyordu; çiftin **büyüklüğü sabit**
 * (|çift| CV %1,5–7) olduğu için bu bir yerçekimi bileşeni çifti — dönen vektör.
 * Bir yer değiştirme kanalı ise tarama sırasında **basamak** yapar: durunca
 * düzleşir (Δ=0), yürürken art arda değişir; üstelik yol boyunca **menzili
 * büyür** (geri dönüşte azalır). Bu betik 12 sütunun hepsini bu iki imzayla
 * ölçer ve tabloyu yazar.
 *
 * ÖLÇÜLEN (uydurma yok):
 *  - `plato`  : |Δ| ≈ 0 olan örneklerin oranı (duruş imzası; ölçüm aralığı sabit)
 *  - `uzun`   : en uzun tek yönlü koşu (art arda aynı işaretli Δ) — yürüyüş sırası
 *  - `arızi`  : sıfırdan farklı Δ'ların ortalama büyüklüğü / toplam menzil
 *  - `cv(|çift|)`: sütunun BİR SONRAKİYLE çiftinin büyüklük değişkenliği.
 *               DÜŞÜK cv = sabit uzunluk = dönen vektör (eğim), konum DEĞİL.
 *  - `yolVerimi`: net yer değiştirme / alınan yol (tam taramada düşer; yarım
 *               geçişte yüksektir) — tek başına karar DEĞİL, tanı bilgisi.
 *
 * Sınır: bu ölçüm MESAFE (yer gerçeği) içermez; ölçek (birim/metre) yalnız
 * bilinen mesafeli bir koşumla yazılabilir. Betik "şu sütun X metre" DEMEZ.
 *
 * Kullanım:
 *   node scripts/livePositionAudit.mjs [--dir <klasör>] [--file <bin>] [--rows N]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { collectLegacyRows, createBtJsonAssembler } from "../ui/device/btStream.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const dir = arg("--dir", path.join(appData, "Votex", "recordings"));
const single = arg("--file", "");
const maxRows = Math.max(50, Number(arg("--rows", "12000")) || 12000);

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Satır → sütun dizileri (gerçek kayıt, aynı çözücü). */
function columns(file) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createBtJsonAssembler();
  assembler.pushBase64(base64);
  const { columns: names, rows } = collectLegacyRows(assembler.values());
  const width = names.length;
  const cols = Array.from({ length: width }, () => []);
  for (const row of rows.slice(0, maxRows)) {
    if (!Array.isArray(row) || row.length !== width) continue;
    for (let i = 0; i < width; i += 1) {
      const v = Number(row[i]);
      if (Number.isFinite(v)) cols[i].push(v);
    }
  }
  return { names, cols, rows: Math.min(rows.length, maxRows) };
}

/** Tek sütunun imzaları. */
function columnStats(values) {
  const n = values.length;
  if (n < 3) return null;
  const deltas = [];
  for (let i = 1; i < n; i += 1) deltas.push(values[i] - values[i - 1]);
  const range = Math.max(...values) - Math.min(...values);
  const nonzero = deltas.filter((d) => Math.abs(d) > 0);
  // Ölçüm aralığı sabit olduğu için "plato" eşiği menzile göre DEĞİL, ADC
  // çözünürlüğüne göre: |Δ| = 0 olan örnek. Yuvarlanmış sayı üretmeyiz.
  const plateau = deltas.length ? deltas.filter((d) => d === 0).length / deltas.length : 0;
  let best = 0;
  let current = 0;
  let sign = 0;
  for (const d of deltas) {
    if (d === 0) continue;
    const s = Math.sign(d);
    if (s === sign) current += 1;
    else {
      sign = s;
      current = 1;
    }
    best = Math.max(best, current);
  }
  const path_ = deltas.reduce((sum, d) => sum + Math.abs(d), 0);
  const net = Math.abs(values[n - 1] - values[0]);
  return {
    n,
    range,
    plateau,
    longestRun: best,
    stepMean: nonzero.length ? nonzero.reduce((s, d) => s + Math.abs(d), 0) / nonzero.length : 0,
    net,
    path: path_,
    efficiency: path_ > 0 ? net / path_ : 0,
  };
}

/** Bir sonraki sütunla çiftin büyüklük değişkenliği. */
function pairCv(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 30) return null;
  const mags = [];
  for (let i = 0; i < n; i += 1) mags.push(Math.hypot(a[i], b[i]));
  const mean = mags.reduce((s, v) => s + v, 0) / n;
  if (!(mean > 1e-9)) return null;
  const sd = Math.sqrt(mags.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
  return sd / mean;
}

const files = single
  ? [single]
  : fs.readdirSync(dir)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => path.join(dir, name))
    .filter((file) => fs.statSync(file).size > 0)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, 4);

const report = ["# Canlı kayıt: hangi sütun KONUM gibi davranıyor? (ölçüm)", ""];
report.push(`- Kaynak: \`${single || dir}\``);
report.push(`- Satır sınırı: ${maxRows}`);
report.push("");

for (const file of files) {
  const { names, cols, rows } = columns(file);
  report.push(`## ${path.basename(file)} · ${rows} satır`);
  report.push("");
  report.push("| # | ad | menzil | plato | en uzun koşu | adım | net | yol | verim | cv(çift) |");
  report.push("|---|---|---|---|---|---|---|---|---|---|");
  for (let i = 0; i < cols.length; i += 1) {
    const s = columnStats(cols[i]);
    const cv = i + 1 < cols.length ? pairCv(cols[i], cols[i + 1]) : null;
    if (!s) {
      report.push(`| ${i + 1} | ${names[i] ?? ""} | — | — | — | — | — | — | — | — |`);
      continue;
    }
    report.push(
      `| ${i + 1} | ${names[i] ?? ""} | ${s.range} | ${(s.plateau * 100).toFixed(1)}% | ${s.longestRun} | `
      + `${s.stepMean.toFixed(1)} | ${s.net} | ${s.path} | ${s.efficiency.toFixed(3)} | `
      + `${cv === null ? "—" : `${(cv * 100).toFixed(1)}%`} |`,
    );
  }
  report.push("");
}

const reportDir = path.join(root, "reports", "konum-kanali");
fs.mkdirSync(reportDir, { recursive: true });
fs.writeFileSync(path.join(reportDir, "latest.md"), `${report.join("\n")}\n`, "utf8");
console.log(report.join("\n"));
console.log(`\nrapor: reports/konum-kanali/latest.md`);

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/konum-kanali/latest.md",
];
