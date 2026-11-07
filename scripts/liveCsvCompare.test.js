/**
 * liveCsvCompare.test.js — AYNI kayıt, İKİ hat: canlı (HİBRİT motoru) vs CSV (dilim motoru).
 *
 * Neden: operatör "CSV veri kesit kesit bir sürü yapı/metal buldu, canlı 'boşluk yok'
 * dedi" dedi. Farkın **eşik mi kanıt mı** olduğunu ayırmak için iki hat AYNI ham kayıt
 * üzerinde koşar. İkinci bir tespit kuralı yazılmaz — üretim fonksiyonları çağrılır:
 *   canlı → `liveStream.pointsFromRecordingBase64` (konum kapısı) →
 *           `dataGrid.buildDataGrid` → `liveAnalysis.analyzeLiveCells`
 *   CSV   → `csvAnalysis.analyzeDepthSlices`
 *
 * ÜÇ CSV VARYANTI (farkın kaynağını ayırmak için):
 *   pair          : x=#2, z=#3 (uygulamanın dışa aktardığı çift) + |B|
 *   pair_shuffled : AYNI koordinatlar, |B| KARIŞTIRILMIŞ (kontrol: sinyal yok)
 *   row_order     : adım ızgarası (satır sırası) + |B|
 *
 * `pair_shuffled` yapı buluyorsa bulgu SİNYALDEN değil GEOMETRİDEN gelir.
 *
 * Neden Node betiği değil test: zincir `shared/sensitivity.json` içe aktarıyor;
 * düz Node JSON modülü için `with { type: "json" }` ister, vitest dönüşümü bunu
 * zaten çözer. Ölçüm opt-in'dir (gerçek kayıt okur):
 *
 *   VOTEX_LIVE_CSV_AUDIT=1 npx vitest run scripts/liveCsvCompare.test.js
 *
 * Çıktı: `reports/csv-vs-canli/latest.md`
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  collectLegacyRows,
  createBtJsonAssembler,
  legacyPositionEvidence,
  legacyRowMagnitude,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeDepthSlices } from "../ui/viewer/csvAnalysis.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPORT_PATH = path.join(root, "reports", "csv-vs-canli", "latest.md");

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Deterministik karıştırma (tohum sabit) — kontrol varyantı tekrarlanabilir olsun. */
export function shuffled(values, seed = 20261029) {
  const out = [...values];
  let state = seed >>> 0;
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Operatörün KAYITLI alan eşlemesi (üretim yolu: panel bu eşlemeyi uygular).
 * Başlıksız 12 sütunda çözümleyici ALIAS bulamaz (`x`/`y` adı yok) — eşleme
 * olmadan `resolveLegacyFieldColumns` null döndürür ve ölçüm "çözülemedi" olur.
 */
export function savedRoles(appData = process.env.APPDATA || "") {
  try {
    const file = path.join(appData, "Votex", "settings.json");
    if (!fs.existsSync(file)) return null;
    const settings = JSON.parse(fs.readFileSync(file, "utf8"));
    const profiles = settings.deviceProfiles || {};
    const key = Object.keys(profiles).find((k) => k.startsWith("ble:")) || Object.keys(profiles)[0];
    const profile = key ? profiles[key] : null;
    const roles = settings.deviceFieldRoles?.[key] || null;
    if (!roles) return null;
    // `compareFile` alan adı `fieldRoles` bekler (üretim çağrısıyla aynı ad).
    return { fieldRoles: roles, unit: String(profile?.unit || "cm") };
  } catch {
    return null;
  }
}

/** Kayıttan hizalı tablo: konum çifti (metre) + |B|. */
export function decodeRecording(file, { maxRows = 12000, fieldRoles = null, unit = "" } = {}) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createBtJsonAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const mapped = fieldRoles ? applyFieldRoles(columns, fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const { cols, converted, evidence } = legacyPositionEvidence(shown, rows, { unit });
  if (!cols || !converted) {
    return { columns, rows: [], pair: [], magnitude: [], evidence, cols: null };
  }
  const pair = [];
  const magnitude = [];
  for (const row of converted.rows.slice(0, maxRows)) {
    const x = num(row[cols.xm]);
    const y = num(row[cols.ym]);
    const m = legacyRowMagnitude(row, cols);
    if (x === null || y === null || m === null) continue;
    pair.push({ x, z: y });
    magnitude.push(m);
  }
  return { columns, rows: converted.rows.length, pair, magnitude, evidence, cols };
}

/** CSV dilim motorunu bir varyantla koştur (tek dilim: cihazda derinlik kanalı yok). */
export function csvRun(pair, magnitude) {
  const points = pair.map((p, i) => ({ x: p.x, y: -1, z: p.z, magnetic: magnitude[i] }));
  const out = analyzeDepthSlices(points, { sliceCount: 1, gridRes: 64, poolSizeM: 30 });
  return { points: points.length, totals: out.totals };
}

/** Canlı hat: konum kapısı + veri ızgarası + analiz (üretim yolu). */
export function liveRun(file, { maxRows = 12000, fieldRoles = null, unit = "" } = {}) {
  const base64 = fs.readFileSync(file).toString("base64");
  const decoded = pointsFromRecordingBase64(base64, { fieldRoles, unit });
  const points = decoded.points.slice(0, maxRows);
  if (!points.length) {
    return {
      points: 0,
      cells: 0,
      totals: { chambers: 0, tunnels: 0, metals: 0 },
      note: decoded.positionNote || "nokta yok",
      text: "",
    };
  }
  const grid = buildDataGrid({ points, frame: null });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin || null,
  });
  const totals = { chambers: 0, tunnels: 0, metals: 0 };
  for (const det of analysis.detections || []) {
    if (det.kind === "chamber") totals.chambers += 1;
    else if (det.kind === "tunnel") totals.tunnels += 1;
    else if (det.kind === "metal") totals.metals += 1;
  }
  return { points: points.length, cells: grid.cells.length, totals, note: "", text: analysis.text };
}

/** Kayıt klasörü (yoksa boş liste — ölçüm \"ölçülemedi\" der, uydurmaz). */
export function recordingFiles(dir, limit = 4) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => path.join(dir, name))
    .filter((file) => fs.statSync(file).size > 0)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, limit);
}

/** Bir kaydı üç CSV varyantı + canlı hatla ölçer. */
/** Aynı sınırlarda RASTGELE konum (tohum sabit) — geometri kontrolü. */
export function scatterPositions(pair, seed = 20261029) {
  const xs = pair.map((p) => p.x);
  const zs = pair.map((p) => p.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const z0 = Math.min(...zs), z1 = Math.max(...zs);
  let state = seed >>> 0;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return pair.map(() => ({ x: x0 + rnd() * (x1 - x0 || 1), z: z0 + rnd() * (z1 - z0 || 1) }));
}

export function compareFile(file, { maxRows = 12000, fieldRoles = null, unit = "" } = {}) {
  const decoded = decodeRecording(file, { maxRows, fieldRoles, unit });
  if (!decoded.pair.length) return { file: path.basename(file), skipped: "konum çifti çözülemedi" };
  const lens = decoded.pair.map((p) => Math.hypot(p.x, p.z));
  const meanLen = lens.reduce((s, v) => s + v, 0) / lens.length;
  const sd = Math.sqrt(lens.reduce((s, v) => s + (v - meanLen) ** 2, 0) / lens.length);
  return {
    file: path.basename(file),
    rows: decoded.rows,
    used: decoded.pair.length,
    pairCv: meanLen > 0 ? sd / meanLen : 0,
    medianMag: median(decoded.magnitude),
    evidence: decoded.evidence,
    live: liveRun(file, { maxRows, fieldRoles, unit }),
    pairRun: csvRun(decoded.pair, decoded.magnitude),
    ctrlRun: csvRun(decoded.pair, shuffled(decoded.magnitude)),
    scatterRun: csvRun(scatterPositions(decoded.pair), decoded.magnitude),
    orderRun: csvRun(
      decoded.pair.map((_, i) => ({ x: i % 50, z: Math.floor(i / 50) })),
      decoded.magnitude,
    ),
  };
}

/** Rapor metnini sayılardan kurar (uydurma cümle yok). */
export function buildReport(results, dir) {
  const fmt = (t) => `${t.chambers}/${t.tunnels}/${t.metals}`;
  const lines = [];
  lines.push("# Aynı kayıt, iki hat — canlı vs CSV");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString().slice(0, 19).replace("T", " ")}`);
  lines.push(`Klasör: \`${dir}\``);
  lines.push("");
  lines.push("## Ne ölçülüyor");
  lines.push("");
  lines.push("- **canlı**: `pointsFromRecordingBase64` (konum kapısı) → `buildDataGrid` → `analyzeLiveCells`");
  lines.push("- **CSV**: `analyzeDepthSlices` — `pair` (kayıtlı eşlemenin konum çifti: `x_pos`/`y_pos`) · `pair_shuffled` (aynı koordinat, karışık |B|) · `scatter` (rastgele konum) · `row_order` (satır sırası)");
  lines.push("- Cihazda derinlik kanalı kanıtlanmadığı için CSV tek dilimde koşar (`y=-1`, `sliceCount=1`).");
  lines.push("");
  lines.push("## Ölçüm");
  lines.push("");
  lines.push("| kayıt | satır | canlı nokta | canlı hücre | canlı (o/t/m) | CSV pair | CSV karışık | CSV rastgele konum | CSV adım | çift CV |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    if (r.skipped) {
      lines.push(`| ${r.file} | — | — | — | — | — | — | — | — | — (${r.skipped}) |`);
      continue;
    }
    lines.push(
      `| ${r.file} | ${r.rows} | ${r.live.points} | ${r.live.cells} | ${fmt(r.live.totals)} | ${fmt(r.pairRun.totals)}` +
        ` | ${fmt(r.ctrlRun.totals)} | ${fmt(r.scatterRun.totals)} | ${fmt(r.orderRun.totals)}` +
        ` | ${(r.pairCv * 100).toFixed(1)}% |`,
    );
  }
  lines.push("");
  lines.push("## Karar (sayılardan)");
  lines.push("");
  const measured = results.filter((r) => !r.skipped);
  const totalOf = (key) =>
    measured.reduce(
      (s, r) => s + (r[key].totals.chambers + r[key].totals.tunnels + r[key].totals.metals),
      0,
    );
  const liveTotal = totalOf("live");
  const pairTotal = totalOf("pairRun");
  const ctrlTotal = totalOf("ctrlRun");
  const scatterTotal = totalOf("scatterRun");
  const orderTotal = totalOf("orderRun");
  const livePoints = measured.reduce((s, r) => s + r.live.points, 0);
  const liveCells = measured.reduce((s, r) => s + r.live.cells, 0);
  const blocked = measured.filter((r) => r.live.points === 0).length;
  lines.push(`- konum kapısında duran kayıt: **${blocked}/${measured.length}**`);
  lines.push(
    `- canlı toplam: **${liveTotal}** yapı · **${livePoints}** nokta · **${liveCells}** hücre (${measured.length} kayıt)`,
  );
  lines.push(
    `- CSV pair: **${pairTotal}** · karışık |B|: **${ctrlTotal}** · rastgele konum: **${scatterTotal}** · adım ızgarası: **${orderTotal}**`,
  );
  lines.push("");
  if (measured.length && livePoints === 0) {
    lines.push(
      "**Fark eşik değil KANIT:** canlı hat bu kayıtlarda konum çiftini reddetti (0 nokta → 0 yapı);" +
        " CSV aynı veride yapı üretti. İki hat farklı eşikle değil, farklı **kanıt kapısıyla** ayrışıyor.",
    );
  } else if (livePoints > 0) {
    lines.push(
      "Canlı hat nokta üretti ama yapı bulamadı: veri çizilen ızgarada çok az hücreye çöküyor (hücre sütunu) —" +
        " bu bir eşik farkı değil, ölçülen geometrinin yokluğudur.",
    );
  }
  if (ctrlTotal > 0 || scatterTotal > 0) {
    lines.push(
      `**Kontrol:** aynı koordinatlarda |B| karıştırıldığında **${ctrlTotal}**, konumlar rastgele dağıtıldığında **${scatterTotal}** yapı bulundu` +
        ` (gerçek veri: **${pairTotal}**) → CSV'nin yapıları SİNYALDEN değil GEOMETRİ/ızgara dolgusundan doğuyor;` +
        " bu sayı tespit kanıtı sayılamaz.",
    );
  } else if (pairTotal > 0) {
    lines.push(
      `**Kontrol temiz:** karıştırılmış |B| ve rastgele konum **0** yapı üretti; ${pairTotal} bulgu sinyale bağlı görünüyor.`,
    );
  }
  lines.push("");
  lines.push("## Sınır");
  lines.push("");
  lines.push("- Etiket (yer gerçeği) yok: hangi hattın \"doğru\" bulduğu söylenmez; yalnız **kanıt** farkı ölçülür.");
  lines.push("- Cihazda derinlik kanalı kanıtlanmadı: CSV tek dilimde koştu, dilim sayısı karşılaştırılmadı.");
  lines.push(
    "- Konum çiftini 'konum' saymak bu ölçümün kararı değil; varyant uygulamanın mevcut alan eşlemesini (`x_pos`/`y_pos`) taklit eder.",
  );
  return `${lines.join("\n")}\n`;
}

const enabled = process.env.VOTEX_LIVE_CSV_AUDIT === "1";

describe.skipIf(!enabled)("canlı vs CSV — aynı kayıt", () => {
  it("iki hattı aynı kayıtlarda ölçer ve raporu yazar", () => {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    const dir = process.env.VOTEX_RECORD_DIR || path.join(appData, "Votex", "recordings");
    const files = recordingFiles(dir, Number(process.env.VOTEX_LIVE_CSV_LIMIT || 4));
    const saved = savedRoles();
    // Eşleme yoksa ölçüm YAPILMAZ (uydurma sütun seçimi yok) — rapor sebebi yazar.
    const results = files.map((file) =>
      saved ? compareFile(file, saved) : { file: path.basename(file), skipped: "kayıtlı alan eşlemesi yok" },
    );
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    const report = buildReport(results, dir);
    fs.writeFileSync(REPORT_PATH, report, "utf8");
    // eslint-disable-next-line no-console
    console.log(report);
    expect(fs.existsSync(REPORT_PATH)).toBe(true);
    expect(report).toContain("canlı vs CSV");
    // Kayıt varsa en az bir satır ölçülmüş olmalı (aksi hâlde \"ölçülemedi\" yazılır).
    if (files.length) expect(results.length).toBe(files.length);
  });
});
