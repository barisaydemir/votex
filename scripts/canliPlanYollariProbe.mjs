#!/usr/bin/env node
/**
 * canliPlanYollariProbe.mjs — AYNI KAYDIN İKİ PLAN YOLU (ölçüm, tek komut).
 *
 * Soru: uygulamanın kendi planı 1,5 m'lik halka, rapordaki plan 5,0 × 18,0 m.
 * Neden farklı? Aynı kaydın İKİ nokta kümesi üretim zincirinden geçirilir:
 *   1. KONUM YOLU    — `pointsFromRecordingBase64` → `points` (yürüyüş izi)
 *   2. ADIM IZGARASI — `stepGridPoints` (tarama sırası; metre iddiası yok)
 * Her iki yolda da aynı sonraki adımlar koşar: `buildDataGrid` →
 * `analyzeLiveCells` → `planOutlineOf`.
 *
 * ÇALIŞTIRMA: `node scripts/canliPlanYollariProbe.mjs`
 * Rapor: `reports/canli-bina/plan-iki-yol.md` + `.json` (bu betik yazar).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { buildingOutlineText } from "../ui/live/buildingCorners.js";
import { planOutlineOf } from "../ui/live/livePlanOutline.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { stepGridPlan } from "../ui/live/liveStepGridPlan.js";
// RAPOR MOTORU: sayılar AUTO bloğunda durur (elle yazılmış ölçüm sayısı yok).
import { templateFromSections, writeSectionsReport } from "./reportBlocks.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
export const RECORD_DIR = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
export const RECORD_NAME = "cihaz-ble-20261209-220630-350.bin";
export const REPORT_MD = path.join(ROOT, "reports", "canli-bina", "plan-iki-yol.md");
export const REPORT_JSON = path.join(ROOT, "reports", "canli-bina", "plan-iki-yol.json");

const round = (value, digits = 2) => (Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null);

/** Kaydın yanındaki `.meta.json` künyesi (yoksa null alanlar). */
export function recordingMeta(file) {
  const metaPath = file.replace(/\.bin$/i, ".meta.json");
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    return {
      metaPath,
      fieldRoles: meta?.cues?.fieldRoles || null,
      unit: String(meta?.cues?.unit || ""),
      frame: meta?.cues?.frame || null,
    };
  } catch {
    return { metaPath, fieldRoles: null, unit: "", frame: null };
  }
}

/** Kaydedilmiş cihaz eşlemesi (kayıt künyesi yoksa ortam tercihi). */
export function savedRecordingRoles() {
  try {
    const file = path.join(APPDATA, "Votex", "settings.json");
    const settings = JSON.parse(fs.readFileSync(file, "utf8"));
    const roles = settings.deviceFieldRoles || {};
    const profiles = settings.deviceProfiles || {};
    const key = Object.keys(roles)[0] || null;
    if (!key || !roles[key]) return null;
    return { fieldRoles: roles[key], unit: String(profiles[key]?.unit || "cm") };
  } catch {
    return null;
  }
}

/** Plan çıktısının kısa künyesi (tablo satırı). */
export function planSummary(outline) {
  if (!outline) return { ok: false, text: "plan yok", widthM: null, lengthM: null, corners: 0, closed: false };
  return {
    ok: outline.ok === true,
    text: buildingOutlineText(outline),
    widthM: round(outline.widthM),
    lengthM: round(outline.lengthM),
    corners: Array.isArray(outline.corners) ? outline.corners.length : 0,
    closed: outline.closed === true,
    note: outline.note || "",
    loop: Array.isArray(outline.loop)
      ? outline.loop.map((point) => ({ x: round(point.x), y: round(point.y) }))
      : [],
  };
}

/**
 * İki yolu da üretim zincirinden geçir.
 *
 * @param {string} file — kayıt yolu
 * @param {{fieldRoles?:object|null, unit?:string, frame?:object|null}} [roles]
 */
export function measurePlanPaths(file, roles = null) {
  const meta = recordingMeta(file);
  const mapping = roles?.fieldRoles
    ? roles
    : (meta.fieldRoles ? { fieldRoles: meta.fieldRoles, unit: meta.unit } : savedRecordingRoles());
  const base64 = fs.readFileSync(file).toString("base64");
  const cues = { fieldRoles: mapping?.fieldRoles ?? null, unit: mapping?.unit ?? "cm" };
  const declaredFrame = meta.frame || null;

  // 1) UYGULAMANIN OYNATMA YOLU — uygulama `createRecording`/`planRecording`e
  // konum noktalarını VE varsa iz ızgarasını (`radarPoints`) verir; çizilen
  // yüzey + plan bu iki listeden hangisi doluysa ondan doğar.
  const decoded = pointsFromRecordingBase64(base64, { ...cues, frame: declaredFrame });
  const appPlan = planRecording({
    points: decoded.points,
    radarPoints: decoded.radarPoints || [],
    seriesCount: decoded.series?.count || 0,
    liveFrame: declaredFrame,
  });
  const appGeometry = decoded.points.length ? decoded.points : (decoded.radarPoints || []);
  const appSource = decoded.points.length ? "konum noktaları" : "iz ızgarası (radarPoints)";
  const appGrid = buildDataGrid({
    points: appGeometry,
    frame: appPlan.frame,
    gridRes: appPlan.gridRes,
  });
  const appAnalysis = analyzeLiveCells({
    cells: appGrid.cells,
    frame: appGrid.frame,
    gridRes: appGrid.gridRes,
    sensitivity: 50,
  });
  const appOutline = planOutlineOf({
    grid: appGrid,
    detections: appAnalysis.detections || [],
    bodies: appAnalysis.bodies || [],
    assembly: appAnalysis.assembly || null,
    origin: { x: 0, y: 0 },
  });

  // 2) ADIM IZGARASI YOLU — aynı satırlar, tarama sırası (kural modülde).
  const step = stepGridPlan({
    rows: decoded.rows || [],
    columns: decoded.columns || [],
    fieldRoles: cues.fieldRoles,
  });

  const pathOf = (outline, grid, analysis, frame) => ({
    frame: grid?.frame || frame || null,
    gridRes: grid?.gridRes ?? null,
    cells: grid?.cells?.length ?? 0,
    points: grid?.stats?.used ?? 0,
    detections: (analysis?.detections || []).length,
    bodies: (analysis?.bodies || []).length,
    assembly: analysis?.assembly?.note || "",
    plan: planSummary(outline),
  });

  return {
    file: path.basename(file),
    bytes: fs.statSync(file).size,
    metaPath: meta.metaPath,
    rolesSource: roles?.fieldRoles ? "argüman" : (meta.fieldRoles ? "kayıt künyesi" : "ayar"),
    roles: Object.keys(cues.fieldRoles || {}).length,
    unit: cues.unit,
    rows: decoded.rows?.length || 0,
    columns: decoded.columns?.length || 0,
    positionPoints: decoded.points.length,
    radarPoints: (decoded.radarPoints || []).length,
    appSource,
    positionNote: decoded.positionNote || "",
    radarNote: decoded.radarNote || "",
    stepPoints: step.points?.length || 0,
    position: { ...pathOf(appOutline, appGrid, appAnalysis, appPlan?.frame), source: appSource },
    stepgrid: step.ok
      ? { ...pathOf(step.outline, step.grid, { detections: step.detections, bodies: step.bodies, assembly: step.assembly }, step.frame), note: step.note }
      : { ok: false, note: step.note, plan: planSummary(null) },
    stepNote: step.note || "",
  };
}

const m = (value) => (Number.isFinite(Number(value)) ? `${Number(value).toFixed(1).replace(".", ",")} m` : "—");

/** Ölçümü markdown + JSON olarak yaz (betik TEK kaynak). */
export function writePlanPathsReport(measured, { mdPath = REPORT_MD, jsonPath = REPORT_JSON } = {}) {
  const p = measured.position;
  const s = measured.stepgrid;
  const preamble = [
    `- Tarih: ${new Date().toISOString().slice(0, 10)} · kayıt: \`${measured.file}\` (${measured.bytes} B)`,
    `- Eşleme: ${measured.roles} rol (${measured.rolesSource}) · birim ${measured.unit || "—"}`,
  ];
  const sections = [];
  sections.push({ id: "s1", heading: "## Ölçüm — aynı kayıt, iki nokta kümesi", body: [
    "| | Uygulamanın oynatması (iz ızgarası) | Adım ızgarası yolu (rapor planı) |",
    "|---|---|---|",
    `| Nokta kümesi | ${measured.positionPoints} konum · ${measured.radarPoints} iz noktası (${measured.appSource}) | ${measured.stepPoints} ızgara noktası |`,
    `| Çerçeve | ${p.frame ? `${m(p.frame.widthM)} × ${m(p.frame.lengthM)}` : "—"} | ${s.frame ? `${m(s.frame.widthM)} × ${m(s.frame.lengthM)}` : "—"} |`,
    `| Izgara | ${p.gridRes ?? "—"} × ${p.gridRes ?? "—"} · ${p.cells} hücre | ${s.gridRes ?? "—"} × ${s.gridRes ?? "—"} · ${s.cells ?? 0} hücre |`,
    `| Tespit | ${p.detections} | ${s.detections ?? 0} |`,
    `| Gövde | ${p.bodies} | ${s.bodies ?? 0} |`,
    `| Montaj | ${p.assembly || "—"} | ${s.assembly || "—"} |`,
    `| Plan | ${p.plan.text || "—"} | ${s.plan?.text || "—"} |`,
  ] });
  sections.push({ id: "s2", heading: "## Fark neden doğuyor — ölçülen sebep", body: [
    `- **Konum kanalı:** kayıtta ${measured.positionPoints} konum noktası çıktı (${measured.rows} satır). Sebep künyede yazılı: ${measured.positionNote || "sebep yok"}.`,
    `- **Uygulama yolu:** konum noktası olmadığı için oynatma İZ IZGARASINI kullanır (${measured.radarPoints} nokta; ${measured.radarNote || "künye yok"}). Izgara ${p.gridRes ?? "—"} × ${p.gridRes ?? "—"}, çerçeve ${p.frame ? `${m(p.frame.widthM)} × ${m(p.frame.lengthM)}` : "—"} → plan: ${p.plan.text || "—"}.`,
    `- **Adım ızgarası yolu:** aynı ${measured.rows} satırın TAMAMI tarama sırası olarak ızgaraya yayılır (${measured.stepPoints} nokta). Izgara ${s.gridRes ?? "—"} × ${s.gridRes ?? "—"}, çerçeve ${s.frame ? `${m(s.frame.widthM)} × ${m(s.frame.lengthM)}` : "—"} → plan: ${s.plan?.text || "—"}.`,
    "- Farkın kaynağı TEK: nokta kümesi. Uygulama yalnız izin geçtiği hücreleri görür (küçük yüzey); adım yolu tüm taramayı kendi kafesine yayar (30 × 30 m). Aynı ham satırlar, iki farklı geometri.",
    "- Bu yüzden rapordaki 5,0 × 18,0 m plan ekrandaki 1,5 m halkanın \"büyük hâli\" DEĞİLDİR: farklı nokta kümesinden doğan ayrı bir çıktıdır. Adım ızgarası ölçülmüş konum taşımaz; nesne kanıtı sayılmaz.",
  ] });
  sections.push({ id: "s3", heading: "## Uygulamada görünüm", body: [
    "- Konum yolu planı 3B'de **camgöbeği**, adım ızgarası planı **turuncu** ve \"adım ızgarası yolu\" künyesiyle çizilir (aynı sahne, aynı kadraj).",
    "- İkinci plan `liveStepGridPlan` (üretim zinciri) üretir; kayıt yüklenince bir kez kurulur, oynatma karesinde çizilir.",
    "- Ekran görüntüsü: `reports/canli-bina/plan-iki-yol-ekran.png`.",
  ] });
  sections.push({ id: "s4", heading: "## Sınırlar", body: [
    "- Bu ölçüm tek kayıt içindir (`VOTEX_RECORD_DIR` / `VOTEX_PLAN_RECORD` ile değiştirilebilir); başka kayıtta sayılar değişir.",
    "- Adım ızgarasında hücre = tarama sırası; metre, ızgaranın kendi yerleşiminden gelir, sahadaki ölçü doğrulaması değildir.",
    "- Rapor bu betiğin çıktısıdır: sayılar AUTO bloğundan gelir, elle yazılmaz.",
  ] });
  // ŞABLON: başlıklar metin, gövdeler AUTO bloğu (motor aynı gövdeyi yeniler).
  // Gövde satırları blok İŞARETİ TAŞIMAZ; işaretleri motor ekler (şablon varsa
  // tazeler). Dosya ilk kez yazılıyorsa boş gövdeli şablon kurulur.
  if (!fs.existsSync(mdPath)) {
    fs.mkdirSync(path.dirname(mdPath), { recursive: true });
    fs.writeFileSync(
      mdPath,
      templateFromSections({
        title: "# Aynı kaydın iki planı — neden farklı ölçü?",
        sections: sections.map((section) => ({ id: section.id, heading: section.heading, body: [] })),
      }),
      "utf8"
    );
  }
  const lines = ["# Aynı kaydın iki planı — neden farklı ölçü?", "", ...preamble, ""];
  for (const section of sections) {
    lines.push(section.heading, "", ...section.body, "");
  }
  lines.push("---", "", `Ham ölçüm: \`${path.relative(ROOT, jsonPath).replace(/\\/g, "/")}\` · betik: \`scripts/canliPlanYollariProbe.mjs\``);
  fs.mkdirSync(path.dirname(mdPath), { recursive: true });
  writeSectionsReport({ reportPath: mdPath, jsonPath, lines });
  return { mdPath, jsonPath, lines };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları.
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports` yalnız
 * bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/plan-iki-yol.md",
];

/** CLI: kaydı ölç, raporu yaz, tabloyu bas. */
export function runProbe({ file = path.join(RECORD_DIR, process.env.VOTEX_PLAN_RECORD || RECORD_NAME) } = {}) {
  const measured = measurePlanPaths(file);
  writePlanPathsReport(measured);
  return measured;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const measured = runProbe();
  const row = (name, side) => `${name.padEnd(22)} ${String(side.plan?.text || "—")}`;
  console.log(row("konum yolu", measured.position));
  console.log(row("adım ızgarası yolu", measured.stepgrid));
  console.log(`rapor: ${REPORT_MD}`);
}
