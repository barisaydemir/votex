#!/usr/bin/env node
/**
 * channelMapAudit.mjs — 12 kanalın kimliğini operatörün KİMLİK TESTİ
 * pencerelerinden ölçer ve raporlar (salt okur; eşleme YAZMAZ).
 *
 * Girdi: `%APPDATA%\Votex\identity\kimlik-pencereleri-*.json` (uygulama içi
 * 🧪 Kimlik testi kartının yazdığı adım pencereleri: stance, rotate,
 * magnet_x/y/z, shift_x/y, heat …).
 *
 * Ölçüler (her dosya ayrı):
 *  - duruşta ivme bileşkesi |#1,#2,#3| ve pusula bileşkesi |#7,#8,#9|;
 *  - her adımda her kanalın duruş medyanından en büyük sapması, duruş MAD'ı
 *    cinsinden (z);
 *  - TEMİZ MIKNATIS ADIMI: jiroskop (#4–#6) ve ivme (#1–#3) z < 10 — cihaz
 *    kıpırdamadan yalnız mıknatıs yaklaştı. Bu adımda tepki veren kanal
 *    manyetik probdur; tepki vermeyen #4–#6 manyetik DEĞİLDİR.
 *
 * Çıktı: `reports/cihaz-kimlik/kanal-haritasi-olcum.md` (`--no-write` kapatır).
 *
 *   node scripts/channelMapAudit.mjs [--dir <klasör>] [--no-write]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { templateFromSections, splitSections, writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Bu betiğin yazdığı rapor (rapor koruması `reportGuard` bunu okur). */
export const REPORT_PATHS = ["reports/cihaz-kimlik/kanal-haritasi-olcum.md"];
const OUT = path.join(ROOT, ...REPORT_PATHS[0].split("/"));

export const CLEAN_MOTION_Z = 10;

export function median(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
}

export function mad(values) {
  const m = median(values);
  return median(values.map((v) => Math.abs(v - m)));
}

const col = (rows, c) => rows.map((r) => Number(Array.isArray(r) ? r[c] : NaN)).filter(Number.isFinite);
const norm3 = (a, b, c) => Math.hypot(a, b, c);

/** Tek kimlik dosyasının ölçüsü. */
export function auditWindows(json) {
  const steps = json?.steps && typeof json.steps === "object" ? json.steps : {};
  const stance = Array.isArray(steps.stance) ? steps.stance : [];
  const width = Array.isArray(json?.names) ? json.names.length : 0;
  if (stance.length < 20 || width !== 12) return { ok: false, reason: "duruş penceresi yok ya da 12 kanal değil" };
  const base = [];
  for (let c = 0; c < width; c += 1) {
    const v = col(stance, c);
    base.push({ median: median(v), mad: Math.max(1, mad(v) || 0) });
  }
  const response = {};
  for (const [step, rows] of Object.entries(steps)) {
    if (step === "stance" || !Array.isArray(rows) || rows.length === 0) continue;
    response[step] = base.map(({ median: m, mad: d }, c) => {
      const v = col(rows, c);
      if (!v.length) return null;
      const peak = Math.max(...v.map((x) => Math.abs(x - m)));
      return { z: peak / d, delta: peak };
    });
  }
  const accel = norm3(base[0].median, base[1].median, base[2].median);
  const compass = norm3(base[6].median, base[7].median, base[8].median);
  const clean = Object.entries(response)
    .filter(([step]) => step.startsWith("magnet"))
    .filter(([, r]) => [0, 1, 2, 3, 4, 5].every((c) => r[c] && r[c].z < CLEAN_MOTION_Z))
    .map(([step, r]) => ({ step, probe: r[9], gyroMaxZ: Math.max(r[3].z, r[4].z, r[5].z), compassMaxZ: Math.max(r[6].z, r[7].z, r[8].z), ch12: r[11] }));
  return { ok: true, rows: { stance: stance.length }, accel, compass, base, response, clean };
}

function fmt(n, digits = 0) {
  return Number.isFinite(n) ? n.toFixed(digits).replace(".", ",") : "—";
}

export function reportMarkdown(results, sourceDir) {
  const lines = [];
  lines.push("# 12 kanal haritası — kimlik testi pencerelerinden ölçüm", "");
  lines.push(`Kaynak: \`${sourceDir}\` · ${results.length} dosya · üretici: \`scripts/channelMapAudit.mjs\``, "");
  lines.push("## Duruşta bileşkeler", "");
  lines.push("| dosya | duruş satırı | \\|#1,#2,#3\\| (ivme) | \\|#7,#8,#9\\| (pusula) |", "|---|---|---|---|");
  for (const r of results) {
    if (!r.audit.ok) { lines.push(`| ${r.file} | — | ${r.audit.reason} | |`); continue; }
    lines.push(`| ${r.file} | ${r.audit.rows.stance} | ${fmt(r.audit.accel)} | ${fmt(r.audit.compass)} |`);
  }
  lines.push("", "Bir ivmeölçerin duruştaki bileşkesi 1 g'dir (mg cinsinden ≈ 1000). Pusula bileşkesi Dünya alanıdır ve yönelimle değişmez.", "");
  lines.push("## Temiz mıknatıs adımları (cihaz kıpırdamadı)", "");
  lines.push(`Koşul: #1–#6 tepkisi z < ${CLEAN_MOTION_Z}. Bu adımlarda tepkiyi yalnız manyetik sensör verebilir.`, "");
  lines.push("| dosya | adım | #10 z (Δ) | #4–#6 en büyük z | #7–#9 en büyük z | #12 z (Δ) |", "|---|---|---|---|---|---|");
  let cleanCount = 0;
  for (const r of results) {
    for (const c of r.audit.clean || []) {
      cleanCount += 1;
      lines.push(`| ${r.file} | ${c.step} | ${fmt(c.probe?.z)} (${fmt(c.probe?.delta)}) | ${fmt(c.gyroMaxZ)} | ${fmt(c.compassMaxZ)} | ${fmt(c.ch12?.z)} (${fmt(c.ch12?.delta)}) |`);
    }
  }
  if (!cleanCount) lines.push("| — | temiz mıknatıs adımı yok | | | | |");
  lines.push("", "## Adım tepkileri (z = duruş medyanından en büyük sapma / duruş MAD)", "");
  for (const r of results) {
    if (!r.audit.ok) continue;
    const steps = Object.keys(r.audit.response);
    lines.push(`### ${r.file}`, "", `| kanal | duruş medyan | ${steps.join(" | ")} |`, `|---|---|${steps.map(() => "---").join("|")}|`);
    for (let c = 0; c < 12; c += 1) {
      const cells = steps.map((s) => { const v = r.audit.response[s][c]; return v ? `${fmt(v.z)} (Δ${fmt(v.delta)})` : "—"; });
      lines.push(`| #${c + 1} | ${fmt(r.audit.base[c].median)} | ${cells.join(" | ")} |`);
    }
    lines.push("");
  }
  lines.push("## Sınırlar", "");
  lines.push("- Test, adımın gerçekten uygulandığını varsayar. Temiz olmayan adımlarda cihaz da oynadığı için tepkiler karışıktır; hüküm temiz adımlardan verilir.");
  lines.push("- #12'nin lidar olduğu bu pencerelerden KANITLANMAZ: duvar mesafesi adımı yok. Duvar testi (2026-12-15) ayrı ölçüldü: `reports/cihaz-kimlik/lidar-duvar-testi.md`.");
  lines.push("- Termal kanal görülmedi; THERMAL↔MAGNETIC anahtarı THERMAL konumunda ayrı test ister. Isıtmayı motorlu cihazla (saç kurutma makinesi) yapmak #10'u mıknatıs gibi oynatır.");
  lines.push("");
  return lines.join("\n");
}

function main(argv) {
  const dirIdx = argv.indexOf("--dir");
  const dir = dirIdx >= 0 ? argv[dirIdx + 1] : path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Votex", "identity");
  if (!dir || !fs.existsSync(dir)) {
    console.error(`kimlik klasörü yok: ${dir}`);
    return 2;
  }
  const files = fs.readdirSync(dir).filter((n) => /^kimlik-pencereleri-.*\.json$/i.test(n)).sort();
  const results = [];
  for (const file of files) {
    try {
      results.push({ file, audit: auditWindows(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"))) });
    } catch (error) {
      results.push({ file, audit: { ok: false, reason: `okunamadı: ${error.message}` } });
    }
  }
  const md = reportMarkdown(results, dir);
  if (argv.includes("--no-write")) {
    process.stdout.write(md);
    return 0;
  }
  const lines = md.replace(/\n+$/, "").split("\n");
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  // Şablon (başlık + AUTO blok işaretleri) yoksa bir kez kurulur; sayılar
  // yalnız JSON'dan bloklara dolar (`reportBlocks` kuralı).
  if (!fs.existsSync(OUT)) {
    const parts = splitSections(lines);
    const title = parts.preamble[0]?.startsWith("# ") ? parts.preamble.shift() : "";
    fs.writeFileSync(OUT, templateFromSections({ title, sections: parts.sections }), "utf8");
  }
  writeSectionsReport({
    reportPath: OUT,
    jsonPath: OUT.replace(/\.md$/, ".json"),
    measurement: { root: dir },
    lines,
  });
  console.log(`yazıldı: ${path.relative(ROOT, OUT)} · ${results.length} dosya`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
