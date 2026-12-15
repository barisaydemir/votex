#!/usr/bin/env node
/**
 * liveExportAudit.mjs — GERÇEK kayıtlarla iki soruyu ölçer.
 *
 *  1. "Önceki kaydı oynat" GERÇEKTEN önceki (dolu) kaydı mı seçiyor?
 *     Kural tek yerde: `sessionRecord.recordReplayTarget`. Burada yalnız
 *     gerçek klasör listesi (`APPDATA/Votex/recordings`) verilir ve hedef yazılır.
 *  2. Dışa aktarılan `.dat` HİBRİT'in ayrıştırdığı biçimde mi?
 *     Üretim `acquisitionExport.hybridExportPlan` ile yapılır (ikinci dönüşüm
 *     yok) ve satırlar Rust ayrıştırıcısının kurallarıyla sınanır:
 *     3 sütun · 2 virgül (fazlası "binlik ayraç" sayılır, satır bozulur) ·
 *     her alan sayı · konum sütunları DEĞİŞİYOR.
 *
 * Kullanım:
 *   node scripts/liveExportAudit.mjs                    # varsayılan klasör
 *   VOTEX_RECORDINGS_DIR=... node scripts/liveExportAudit.mjs
 *   node scripts/liveExportAudit.mjs --limit 5
 *
 * Çıktı: stdout tablosu + `reports/live-export/latest.md`.
 * Ölçülemeyen satır "ölçülemedi" yazar — sayı uydurulmaz.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { hybridExportPlan } from "../ui/live/acquisitionExport.js";
import { recordRecentEntries, recordReplayTarget } from "../ui/device/sessionRecord.js";
import { fuseDataSources } from "../ui/hybrid/dataFusion.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function argValue(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const recordingsDir = process.env.VOTEX_RECORDINGS_DIR
  || argValue("--dir", path.join(appData, "Votex", "recordings"));
const limit = Math.max(1, Number(argValue("--limit", "6")) || 6);

/** Aktif cihaz profilindeki rol eşlemesi (uygulamanın okuduğu ayar dosyası). */
function savedProfile() {
  const file = path.join(appData, "Votex", "settings.json");
  try {
    const json = JSON.parse(fs.readFileSync(file, "utf8"));
    const profiles = json?.deviceProfiles && typeof json.deviceProfiles === "object"
      ? json.deviceProfiles
      : {};
    const keys = Object.keys(profiles);
    const preferred = keys.find((k) => k.includes("PROTON")) || keys[0];
    if (!preferred) return { roles: {}, unit: "" };
    const entry = profiles[preferred] || {};
    return { roles: entry.roles || {}, unit: entry.unit || "" };
  } catch {
    return { roles: {}, unit: "" };
  }
}

/** Klasördeki kayıtlar — yeniden eskiye (Rust taramasıyla aynı sıra). */
function recentFiles() {
  let names = [];
  try {
    names = fs.readdirSync(recordingsDir);
  } catch {
    return { rows: [], error: `kayıt klasörü okunamadı: ${recordingsDir}` };
  }
  const entries = names
    .filter((name) => name.endsWith(".bin"))
    .map((name) => {
      const full = path.join(recordingsDir, name);
      const stat = fs.statSync(full);
      return { path: full, label: name, bytes: stat.size, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { rows: entries, error: "" };
}

/** `.dat` satırlarını Rust ayrıştırıcısının kurallarıyla sınar. */
function checkDatFormat(text) {
  const lines = String(text || "").split("\n").filter((line) => line.trim());
  let badColumns = 0;
  let badNumbers = 0;
  let thousandSeparator = 0;
  const xs = new Set();
  const ys = new Set();
  for (const line of lines) {
    const cells = line.split(",");
    if (cells.length !== 3) badColumns += 1;
    // Rust: virgül sayısı > 3 ise satır "binlik ayraçlı" sayılır ve virgüller
    // silinir — 3 sütunlu satır bu tuzağa düşmez.
    if ((line.match(/,/g) || []).length > 3) thousandSeparator += 1;
    if (!cells.every((cell) => Number.isFinite(Number(cell)))) badNumbers += 1;
    xs.add(cells[0]);
    ys.add(cells[1]);
  }
  return {
    lines: lines.length,
    badColumns,
    badNumbers,
    thousandSeparator,
    distinctX: xs.size,
    distinctY: ys.size,
    firstLine: lines[0] || "",
  };
}

const library = recentFiles();
const profile = savedProfile();

console.log(`kayıt klasörü : ${recordingsDir}`);
console.log(`profil        : ${Object.keys(profile.roles).length} rol · birim "${profile.unit || "—"}"`);
if (library.error) console.log(`HATA          : ${library.error}`);

const rows = library.rows;
const recent = recordRecentEntries({ recent: rows });
const newest = rows[0] || null;

// Oturumun kaydı = klasördeki EN YENİ dosya. "Son kaydı yükle" bu yolu okur;
// dosya boşsa kural bir önceki DOLU kayda düşmek zorunda.
const target = recordReplayTarget({
  currentPath: newest?.path || "",
  rows: recent,
});

const measured = [];
for (const row of rows.slice(0, limit)) {
  const base64 = fs.readFileSync(row.path).toString("base64");
  const decoded = pointsFromRecordingBase64(base64, {
    fieldRoles: profile.roles,
    unit: profile.unit,
  });
  const plan = hybridExportPlan({ points: decoded.points || [] });
  const format = plan.text ? checkDatFormat(plan.text) : null;
  measured.push({
    label: row.label,
    bytes: row.bytes,
    points: (decoded.points || []).length,
    rows: plan.rows,
    dropped: plan.dropped,
    ok: plan.ok,
    reason: plan.reason,
    span: plan.span,
    positionNote: decoded.positionNote || decoded.positionShort || "",
    format,
    sample: plan.text ? plan.text.split("\n").slice(0, 2).join(" / ") : "",
  });
}

const lines = [];
lines.push("# Canlı kayıt → HİBRİT dışa aktarımı (ölçüm)");
lines.push("");
lines.push(`- Kayıt klasörü: \`${recordingsDir}\``);
lines.push(`- Profil: ${Object.entries(profile.roles).map(([k, v]) => `${k}=${v}`).join(" · ") || "—"} · birim "${profile.unit || "—"}"`);
lines.push("");
lines.push("## 1) \"Önceki kaydı oynat\" hedefi");
lines.push("");
lines.push(`- En yeni dosya: \`${newest?.label || "—"}\` · ${newest ? newest.bytes : 0} bayt`);
lines.push(`- Kuralın seçtiği hedef: \`${target.path ? path.basename(target.path) : "—"}\` (kaynak: ${target.source})`);
lines.push(`- Sebep: ${target.reason || "—"}`);
lines.push(`- Atlanan boş kayıt: ${target.skipped.length ? target.skipped.map((s) => s.label).join(", ") : "yok"}`);
lines.push("");
lines.push("## 2) Kayıtlar → `.dat` (HİBRİT verisi)");
lines.push("");
lines.push("| Dosya | Bayt | Nokta | .dat satırı | Atılan | Konum açıklığı (m) | Biçim |");
lines.push("|---|---|---|---|---|---|---|");
for (const m of measured) {
  const span = `${m.span.x.toFixed(2)} × ${m.span.y.toFixed(2)}`;
  const format = m.format
    ? `${m.format.lines} satır · 3 sütun ${m.format.badColumns ? `✗${m.format.badColumns}` : "✓"} · sayı ${m.format.badNumbers ? `✗${m.format.badNumbers}` : "✓"} · X ${m.format.distinctX} Y ${m.format.distinctY}`
    : "—";
  lines.push(`| ${m.label} | ${m.bytes} | ${m.points} | ${m.rows} | ${m.dropped} | ${span} | ${format} |`);
}
lines.push("");
for (const m of measured) {
  lines.push(`### ${m.label}`);
  lines.push("");
  lines.push(`- Yazılabilir mi: ${m.ok ? "evet" : `hayır — ${m.reason}`}`);
  if (m.positionNote) lines.push(`- Konum notu: ${m.positionNote}`);
  if (m.sample) lines.push(`- İlk satırlar: \`${m.sample}\``);
  lines.push("");
}

// ── 3) Yazılan `.dat` HİBRİT'in veri yolundan geçiyor mu? ──
// Ayrıştırma kuralı Rust `parse_csv`le AYNI (3 sütun → x,y,magnetic). Sonra
// HİBRİT'in kendi füzyonu (`fuseDataSources`) koşar: kaç hücre kurulduğunu ve
// hangi çerçevede durduğunu yazar — "yüklendi" demekle yetinilmez.
function hybridConsumption(datText) {
  const rows = String(datText || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(",").map((cell) => Number(cell)))
    .filter((cells) => cells.length === 3 && cells.every((v) => Number.isFinite(v)))
    .map(([x, y, magnetic]) => ({ x, y, magnetic }));
  if (!rows.length) return { points: 0, cells: 0, bounds: null };
  const fused = fuseDataSources({ csvPoints: rows, imageGrid: [], gridRes: 40 });
  return { points: rows.length, cells: (fused.grid || []).length, bounds: fused.bounds || null };
}

const usable = measured.find((m) => m.ok && m.sample);
let consumption = { points: 0, cells: 0, bounds: null };
if (usable) {
  const row = rows.find((r) => r.label === usable.label);
  const base64 = fs.readFileSync(row.path).toString("base64");
  const decoded = pointsFromRecordingBase64(base64, { fieldRoles: profile.roles, unit: profile.unit });
  consumption = hybridConsumption(hybridExportPlan({ points: decoded.points || [] }).text);
}

lines.push("## 3) `.dat` → HİBRİT veri yolu");
lines.push("");
if (usable) {
  lines.push(`- Kaynak kayıt: \`${usable.label}\``);
  lines.push(`- Ayrıştırılan nokta: ${consumption.points}`);
  lines.push(`- Füzyon hücresi (gridRes 40): ${consumption.cells}`);
  lines.push(
    `- Çerçeve: ${consumption.bounds
      ? `${Number(consumption.bounds.minX ?? consumption.bounds.xMin ?? 0).toFixed(2)}…${Number(consumption.bounds.maxX ?? consumption.bounds.xMax ?? 0).toFixed(2)} × ${Number(consumption.bounds.minY ?? consumption.bounds.yMin ?? 0).toFixed(2)}…${Number(consumption.bounds.maxY ?? consumption.bounds.yMax ?? 0).toFixed(2)} m`
      : "ölçülemedi (nokta yok)"}`,
  );
} else {
  lines.push("- Ölçülemedi: dışa aktarılabilir (konumlu) kayıt yok");
}
lines.push("");

const reportDir = path.join(root, "reports", "live-export");
fs.mkdirSync(reportDir, { recursive: true });
const reportPath = path.join(reportDir, "latest.md");
fs.writeFileSync(reportPath, `${lines.join("\n")}\n`, "utf8");

console.log("");
console.log(`hedef: ${target.path ? path.basename(target.path) : "—"} (${target.source}) · ${target.reason || "sebep yok"}`);
for (const m of measured) {
  console.log(
    `${m.label.padEnd(34)} ${String(m.bytes).padStart(7)} B · ${String(m.points).padStart(5)} nokta · `
    + `.dat ${String(m.rows).padStart(5)} satır${m.ok ? "" : " (yazılmaz)"}`
    + (m.format ? ` · virgül ${m.format.badColumns} hata` : ""),
  );
}
console.log("");
if (usable) {
  console.log(`HİBRİT: ${consumption.points} nokta → ${consumption.cells} füzyon hücresi`);
} else {
  console.log("HİBRİT: ölçülemedi — konumlu kayıt yok");
}
console.log(`rapor: ${path.relative(root, reportPath)}`);

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/live-export/latest.md",
];
