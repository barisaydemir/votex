#!/usr/bin/env node
/**
 * positionGateScan.mjs — GERÇEK kayıtların KONUM KAPISI kararını tarar.
 *
 * Soru: bu makinede üretim kapısının (`positionSource`) "measured" dediği bir
 * kayıt/çift var mı? Varsa saha kerteriz şeridi metre birimiyle ölçülebilir;
 * yoksa "ölçülemedi" hükmü kanıtla yazılır (uydurma veri üretilmez).
 *
 * Ölçüm ÜRETİM yolundan okur, kopyalamaz:
 *   assembler  : `btStream.createBtJsonAssembler` (canlı/oynatma ile aynı çözücü)
 *   satırlar   : `btStream.collectLegacyRows`
 *   eşleme     : `fieldRoles.applyFieldRoles` (kayıtlı cihaz eşlemesi, `ble:PROTON`)
 *   kapı       : `btStream.legacyPositionEvidence` → `positionSource.positionPairEvidence`
 *   noktalar   : `live/liveStream.pointsFromRecordingBase64` (oynatma yolunun kendisi)
 *
 * ÜÇ AYRI DURUM (karıştırma):
 *   - `measured`   : kapı çifti KONUM saydı (metre iddiası taşınabilir),
 *   - `unverified` : örnek < 30 → kapı HÜKÜM VERMEDİ (nokta çizilir, ölçek iddiası yok),
 *   - diğerleri    : reddedildi (rotating / static / stuck / no-walk).
 *
 * Kullanım:
 *   node scripts/positionGateScan.mjs [--dir <klasör>] [--file <bin>]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { collectLegacyRows, createBtJsonAssembler, legacyPositionEvidence } from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { positionPairEvidence } from "../ui/device/positionSource.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const dir = arg("--dir", path.join(appData, "Votex", "recordings"));
const single = arg("--file", "");
const settingsPath = path.join(appData, "Votex", "settings.json");

/** Kayıtta birim ALANI YOK → üretim varsayılanı santimetre; kapı metre ister. */
export const UNIT_DIVISOR = 100;

/** Kayıtlı cihaz eşlemesi — YALNIZ bu iki anahtar okunur (dosyanın kalanı basılmaz). */
function readDeviceMapping() {
  try {
    const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    const rolesStore = settings?.deviceFieldRoles || {};
    const key = Object.keys(rolesStore)[0] || null;
    const roles = key ? rolesStore[key] || null : null;
    const units = settings?.deviceUnits || {};
    const unit = key ? String(units[key] ?? roles?.unit ?? "") : String(roles?.unit ?? "");
    return { key, roles, unit };
  } catch {
    return { key: null, roles: null, unit: "" };
  }
}

const round = (n, digits = 2) =>
  Number.isFinite(n) ? String(Math.round(n * 10 ** digits) / 10 ** digits).replace(".", ",") : "—";

/** Kapı kararını tek sözlüğe indir (unverified ≠ measured). */
function gateLabel(evidence) {
  if (!evidence || typeof evidence !== "object") return "kanıt yok";
  if (evidence.kind === "measured") return "measured";
  if (evidence.kind === "unverified") return "unverified";
  return evidence.kind || "kanıt yok";
}

/** Tek kayıt: oynatma yolu + eşlenen çiftin kapı kanıtı + 66 çiftin taraması. */
function scanFile(file, mapping) {
  const base64 = fs.readFileSync(file).toString("base64");
  const replay = pointsFromRecordingBase64(base64, {
    fieldRoles: mapping.roles,
    unit: mapping.unit,
  });
  const assembler = createBtJsonAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const width = rows.length ? Math.max(...rows.map((r) => (Array.isArray(r) ? r.length : 0))) : 0;
  const cols = Array.from({ length: width }, (_, i) => rows.map((r) => Number(r?.[i])));
  const mapped = mapping.roles ? applyFieldRoles(columns, mapping.roles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const probe = legacyPositionEvidence(shown, rows, { unit: mapping.unit });
  const evidence = probe.evidence;

  // 66 çiftin taraması — eşlenmemiş bir konum kanalı var mı? (ham birim → metre)
  const pairs = [];
  for (let i = 0; i < width; i += 1) {
    for (let j = i + 1; j < width; j += 1) {
      const ev = positionPairEvidence({
        xs: cols[i].map((v) => (Number.isFinite(v) ? v / UNIT_DIVISOR : null)),
        ys: cols[j].map((v) => (Number.isFinite(v) ? v / UNIT_DIVISOR : null)),
      });
      pairs.push({ i, j, evidence: ev, progress: ev.walk?.progress ?? null });
    }
  }
  const byKind = pairs.reduce((acc, p) => {
    acc[p.evidence.kind] = (acc[p.evidence.kind] || 0) + 1;
    return acc;
  }, {});
  const measuredPairs = pairs.filter((p) => p.evidence.kind === "measured");
  const bestWalk = pairs
    .filter((p) => Number.isFinite(p.progress))
    .sort((a, b) => b.progress - a.progress)[0] || null;

  return {
    file: path.basename(file),
    bytes: fs.statSync(file).size,
    rows: rows.length,
    width,
    points: replay.points.length,
    positionNote: replay.positionNote,
    positionShort: replay.positionShort,
    gate: gateLabel(evidence),
    cv: evidence?.cv ?? null,
    spanX: evidence?.spanX ?? null,
    spanY: evidence?.spanY ?? null,
    walk: evidence?.walk ?? null,
    byKind,
    measuredPairs,
    bestWalk,
  };
}

const files = single
  ? [single]
  : fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => fs.statSync(file).size > 0)
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

const mapping = readDeviceMapping();
const results = [];
for (const file of files) {
  try {
    results.push(scanFile(file, mapping));
  } catch (e) {
    results.push({
      file: path.basename(file),
      bytes: fs.statSync(file).size,
      error: String(e?.message ?? e).split("\n")[0],
    });
  }
}

const scanned = results.filter((r) => !r.error);
const measured = scanned.filter((r) => r.gate === "measured");
const unverified = scanned.filter((r) => r.gate === "unverified");
const withPoints = scanned.filter((r) => (r.points ?? 0) > 0);
const gateKinds = scanned.reduce((acc, r) => {
  acc[r.gate] = (acc[r.gate] || 0) + 1;
  return acc;
}, {});
const anyMeasuredPair = scanned.filter((r) => (r.measuredPairs?.length ?? 0) > 0);
const totalMeasuredPairs = scanned.reduce((s, r) => s + (r.measuredPairs?.length ?? 0), 0);
const totalPairs = scanned.reduce((s, r) => s + (r.measuredPairs ? 66 : 0), 0);

const lines = [];
lines.push("# Konum kapısı taraması — gerçek kayıtlar (ölçüm)");
lines.push("");
lines.push(`Tarih: ${new Date().toISOString()}`);
lines.push(`Klasör: \`${single || dir}\``);
lines.push(
  `Eşleme: \`${mapping.key || "—"}\`${mapping.roles ? ` · x_pos ${mapping.roles.x_pos || "—"} · y_pos ${mapping.roles.y_pos || "—"}` : ""} · birim \`${mapping.unit || "yok (varsayılan cm)"}\``,
);
lines.push("");
lines.push("## Özet");
lines.push("");
lines.push(`- Taranan kayıt: **${scanned.length}**${results.length !== scanned.length ? ` (çözülemeyen ${results.length - scanned.length})` : ""}`);
lines.push(`- Eşlenen çifti kapı \`measured\` sayan: **${measured.length}**`);
lines.push(`- Kapı HÜKÜM VERMEDİ (\`unverified\`, örnek < 30): **${unverified.length}**`);
lines.push(`- Oynatma yolunda nokta üreten: **${withPoints.length}**`);
lines.push(`- Eşlenen çiftin karar dağılımı: ${Object.entries(gateKinds).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
lines.push(
  `- 66 çiftin taraması: \`measured\` çifti olan kayıt **${anyMeasuredPair.length}/${scanned.length}** · toplam \`measured\` çift **${totalMeasuredPairs}/${totalPairs}**`,
);
lines.push("");
lines.push("## Eşlenen çift (#1/#2) — kayıt kayıt");
lines.push("");
lines.push("| kayıt | satır | nokta | kapı | ilerleme | yol (m) | net (m) | X / Y salınımı (m) | CV |");
lines.push("|---|---|---|---|---|---|---|---|---|");
for (const r of scanned) {
  lines.push(
    `| ${r.file} | ${r.rows} | ${r.points} | ${r.gate} | ${r.walk ? round(r.walk.progress, 3) : "—"} | ${r.walk ? round(r.walk.path) : "—"} | ${r.walk ? round(r.walk.net) : "—"} | ${round(r.spanX)} / ${round(r.spanY)} | ${r.cv == null ? "—" : `%${round(r.cv * 100, 1)}`} |`,
  );
}
lines.push("");
lines.push("## En yüksek yürüyüş oranlı çift (kayıt başına 1)");
lines.push("");
lines.push("| kayıt | çift | kapı | ilerleme | CV | X / Y salınımı (m) |");
lines.push("|---|---|---|---|---|---|");
for (const r of scanned) {
  const b = r.bestWalk;
  if (!b) continue;
  lines.push(
    `| ${r.file} | #${b.i + 1}/#${b.j + 1} | ${b.evidence.kind} | ${round(b.progress, 3)} | ${b.evidence.cv == null ? "—" : `%${round(b.evidence.cv * 100, 1)}`} | ${round(b.evidence.spanX)} / ${round(b.evidence.spanY)} |`,
  );
}
lines.push("");
lines.push("## `measured` çiftler (eşlenmemiş adaylar)");
lines.push("");
const measuredRows = [];
for (const r of scanned) {
  for (const p of r.measuredPairs || []) {
    measuredRows.push({ file: r.file, ...p });
  }
}
if (!measuredRows.length) {
  lines.push("- yok");
} else {
  lines.push("| kayıt | çift | ilerleme | örnek | CV | X / Y salınımı (m) | yol (m) | net (m) |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const p of measuredRows) {
    lines.push(
      `| ${p.file} | #${p.i + 1}/#${p.j + 1} | ${round(p.progress, 3)} | ${p.evidence.samples} | ${p.evidence.cv == null ? "—" : `%${round(p.evidence.cv * 100, 1)}`} | ${round(p.evidence.spanX)} / ${round(p.evidence.spanY)} | ${round(p.evidence.walk?.path)} | ${round(p.evidence.walk?.net)} |`,
    );
  }
  lines.push("");
  lines.push(
    "Bu çiftler EŞLENMEDİ: kapıyı geçmek tek başına konum kanıtı değildir (gürültü/ölü kanal çifti de geçebilir); eşleme operatör kararıdır.",
  );
}
lines.push("");
lines.push("## Çözülemeyen dosyalar");
lines.push("");
const failed = results.filter((r) => r.error);
lines.push(failed.length ? failed.map((r) => `- ${r.file} · ${r.error}`).join("\n") : "- yok");
lines.push("");

const outDir = path.join(root, "reports", "konum-kaynagi-ag");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "kapi-taramasi.md");
// Sonda TEK satır sonu: fazladan boş satır `git diff --check`i düşürüyordu.
fs.writeFileSync(out, `${lines.join("\n")}\n`, "utf8");

console.log(lines.join("\n"));
console.log(`\nrapor: reports/konum-kaynagi-ag/kapi-taramasi.md`);
console.log(
  `JSON: ${JSON.stringify({
    scanned: scanned.length,
    measured: measured.length,
    unverified: unverified.length,
    withPoints: withPoints.length,
    gateKinds,
    measuredPairFiles: anyMeasuredPair.map((r) => r.file),
    totalMeasuredPairs,
    totalPairs,
  })}`,
);

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/konum-kaynagi-ag/kapi-taramasi.md",
];
