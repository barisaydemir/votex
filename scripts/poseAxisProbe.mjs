#!/usr/bin/env node
/**
 * poseAxisProbe.mjs — POZ İLE TESPİT METRELERİ AYNI EKSENDE Mİ?
 *
 * Soru: DTA'ya gönderdiğimiz `pose` (operatör konumu, m) ile tespit metreleri
 * (`scanX/scanY`) aynı koordinat çerçevesinde mi? Değilse DTA'nın
 * "sağında/solunda/arkanda" demesi yanlış taraf verir.
 *
 * Yöntem (ÜRETİM zinciri, gerçek kayıt): kayıt → `pointsFromRecordingBase64`
 * (`btStream.legacyRowsToMeterPoints`) → `liveFrameFromBounds` → `buildDataGrid`
 * → `analyzeLiveCells` (`origin: stats.origin`). İki metre üreticisi
 * karşılaştırılır:
 *   - TESPİT: `analyzeLiveCells`in `scanX/scanY`si (`origin + w/2 + det.x`).
 *   - HÜCRE: ızgara hücresinin metre karşılığı (`origin + cell.x·w`) — bu
 *     nokta bulutunun kendi uzayıdır (`deviceLink` noktaları).
 * Tespitin ayak izine düşen hücrelerin metre ortalaması ile tespitin
 * `scanX/scanY`si tutmuyorsa iki uzay farklıdır.
 *
 * Ayrıca POZ FORMÜLÜ sınanır: son ölçüm noktası "olduğu gibi" mi (nokta uzayı
 * = tarama uzayı), yoksa `origin + w/2 + x` kaydırması mı doğru? Kaydırma
 * noktayı taranan alanın DIŞINA atıyorsa formül yanlıştır (nokta zaten cihaz
 * uzayındadır).
 *
 * Ve BAŞ EKSENİ: ölçülen baş (`headingIndicator`) ile yürüyüş yönü
 * (`atan2(dy,dx)`) arasındaki fark ölçülür; fark ~0 ise baş, konum metreleriyle
 * aynı eksen dilini konuşuyor demektir.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_POSE_AXIS_AUDIT=1 npx vitest run scripts/poseAxisProbe.test.js
 *   (VOTEX_RECORD_DIR=… · VOTEX_CHURN_LIMIT=6)
 * Çıktı: reports/canli-sinyal/poz-eksen.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { stepGridPoints } from "../ui/live/stepGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { headingIndicator } from "../ui/live/heading.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
// Alan eşlemesi TEK kaynaktan (diğer sondalarla aynı): kayıtlı roller olmadan
// konum kanalı tanınmaz ve ölçüm sessizce boş kalır.
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const HEADING_SAMPLES = 40;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const round = (value, digits = 2) => {
  const n = num(value);
  if (n === null) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** Bir noktanın ölçülen sınırların içinde olup olmadığı (pay: m). */
export function insideBounds(point, bounds, padM = 0) {
  const x = num(point?.x);
  const y = num(point?.y);
  if (x === null || y === null || !bounds) return false;
  const pad = Math.max(0, num(padM) ?? 0);
  return x >= bounds.xMin - pad && x <= bounds.xMax + pad
    && y >= bounds.yMin - pad && y <= bounds.yMax + pad;
}

/** −180..180 aralığına indirger. */
export function wrapDeg(deg) {
  const n = num(deg);
  if (n === null) return null;
  let out = n % 360;
  if (out > 180) out -= 360;
  if (out <= -180) out += 360;
  return out;
}

export function median(values) {
  const list = (Array.isArray(values) ? values : []).map(num).filter((v) => v !== null).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/**
 * Baş ile yürüyüş yönü farkı (derece, işaretli).
 * @returns {{pairs:number, medianAbsDeg:number|null, medianSignedDeg:number|null}}
 */
export function headingMotionGap(points, headingDeg) {
  const list = Array.isArray(points) ? points : [];
  const heading = num(headingDeg);
  const deltas = [];
  for (let i = 1; i < list.length; i += 1) {
    const dx = num(list[i]?.x) - num(list[i - 1]?.x);
    const dy = num(list[i]?.y) - num(list[i - 1]?.y);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    // 5 cm altı hareket yön taşımaz (gürültü); eşik ölçüm kararı değil,
    // yürüyüş adımı ayrımıdır.
    if (Math.hypot(dx, dy) < 0.05) continue;
    if (heading === null) continue;
    const bearing = (Math.atan2(dy, dx) * 180) / Math.PI;
    deltas.push(wrapDeg(bearing - heading));
  }
  return {
    pairs: deltas.length,
    medianAbsDeg: median(deltas.map((d) => Math.abs(d))),
    medianSignedDeg: median(deltas),
  };
}

/**
 * Tek kaydı ölçer.
 * @param {string} file
 * @param {{fieldRoles?:object|null, unit?:string}} [options]
 */
export function measurePoseAxis(file, { fieldRoles = null, unit = "" } = {}) {
  const name = path.basename(file);
  let decoded;
  try {
    decoded = pointsFromRecordingBase64(fs.readFileSync(file).toString("base64"), { fieldRoles, unit });
  } catch (error) {
    return { name, error: `kayıt okunamadı: ${error instanceof Error ? error.message : String(error)}` };
  }
  let points = Array.isArray(decoded?.points) ? decoded.points : [];
  let positionSource = "measured";
  let positionNote = decoded?.positionNote || "";
  if (!points.length) {
    // Konum kapısı reddetti: ÜRETİM yolu sıra ızgarasına düşer. Bu uzay ÖLÇÜM
    // konumu DEĞİLDİR (metre iddiası yok) — yalnız tespit↔hücre eksenini
    // sınamak için aynı üretim zinciri koşar, poz sütunları "—" kalır.
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(fs.readFileSync(file).toString("base64"));
    const collected = collectLegacyRows(assembler.values());
    const mapped = fieldRoles ? applyFieldRoles(collected.columns, fieldRoles) : null;
    const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
    if (!cols) return { name, error: "alan sütunları çözülemedi" };
    const grid = stepGridPoints({
      rows: collected.rows,
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) return { name, error: grid.note || "sıra ızgarası kurulamadı" };
    points = grid.points;
    positionSource = "step-grid";
  }
  const bounds = dataPointBounds(points);
  const fit = liveFrameFromBounds(bounds);
  if (!fit?.frame) return { name, error: fit?.reason || "çerçeve kurulamadı" };
  const frame = fit.frame;
  const grid = buildDataGrid({ points, frame });
  const origin = grid.stats.origin;
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame,
    gridRes: grid.gridRes,
    origin,
  });
  const detections = Array.isArray(analysis.detections) ? analysis.detections : [];
  const heading = headingIndicator(points.slice(-HEADING_SAMPLES), {
    referenceM: Math.max(frame.widthM, frame.lengthM),
  });
  const last = points[points.length - 1];
  const measuredPosition = positionSource === "measured";
  // POZ ADAYLARI: (a) noktanın kendi metresi, (b) `origin + w/2 + x` kaydırması.
  const poseRaw = {
    x: num(last?.x),
    y: num(last?.y),
    inside: measuredPosition ? insideBounds({ x: last?.x, y: last?.y }, bounds) : null,
  };
  const poseShifted = {
    x: num(origin?.x) === null || num(last?.x) === null ? null : num(origin.x) + frame.widthM / 2 + num(last.x),
    y: num(origin?.y) === null || num(last?.y) === null ? null : num(origin.y) + frame.lengthM / 2 + num(last.y),
  };

  // TESPİT MERKEZİ NOKTA BULUTUNUN SINIRLARI İÇİNDE Mİ? Tespit metreleri nokta
  // uzayındaysa merkezler taranan alanda kalır; çerçeve kayması olsaydı (eski
  // `origin + w/2 + x` hatası, ~yarım çerçeve) merkezler dışarı düşerdi.
  // Kutunun KENDİSİ ölçüt değildir: kenardaki kümenin kutusu bir hücre adımı
  // taşar (ayak izi dolgusu) — bu normaldir, çerçeve karşılaştırması değildir.
  const centres = [];
  for (const det of detections) {
    const scanX = num(det?.scanX);
    const scanY = num(det?.scanY);
    if (scanX === null || scanY === null) continue;
    const outsideM = Math.max(
      0,
      bounds.xMin - scanX,
      scanX - bounds.xMax,
      bounds.yMin - scanY,
      scanY - bounds.yMax,
    );
    centres.push({ outsideM, label: String(det?.label || det?.type || "") });
  }
  const cellStep = frame.widthM / Math.max(1, grid.gridRes);

  return {
    name,
    points: points.length,
    cells: grid.cells.length,
    detections: detections.length,
    frame: { widthM: frame.widthM, lengthM: frame.lengthM },
    bounds: {
      xMin: round(bounds.xMin), xMax: round(bounds.xMax),
      yMin: round(bounds.yMin), yMax: round(bounds.yMax),
    },
    origin: { x: round(origin?.x), y: round(origin?.y) },
    positionSource,
    positionNote,
    poseRaw: { x: round(poseRaw.x), y: round(poseRaw.y), inside: poseRaw.inside },
    poseShifted: {
      x: round(poseShifted.x),
      y: round(poseShifted.y),
      inside: measuredPosition ? insideBounds(poseShifted, bounds) : null,
    },
    heading: {
      ok: heading?.ok === true,
      deg: round(heading?.deg, 1),
      reason: heading?.reason || "",
      spreadDeg: heading?.spreadDeg ?? null,
    },
    motion: headingMotionGap(points, heading?.ok ? heading.deg : null),
    cellStep: round(cellStep),
    boxCompare: {
      detections: centres.length,
      maxOutsideM: centres.length ? round(Math.max(...centres.map((row) => row.outsideM))) : null,
      // Merkez bir hücre adımından fazla dışarıdaysa "ayrı çerçeve" şüphesi.
      inside: centres.length ? centres.every((row) => row.outsideM <= cellStep + 1e-6) : null,
    },
  };
}

/** Kayıtların toplu hükmü (saf). */
export function summarisePoseAxis(records) {
  const measured = (Array.isArray(records) ? records : []).filter((rec) => !rec?.error);
  const boxes = measured.map((rec) => rec.boxCompare).filter((b) => b && b.detections > 0);
  const outside = boxes.map((b) => num(b.maxOutsideM)).filter((v) => v !== null);
  const motionGaps = measured.map((rec) => rec.motion?.medianAbsDeg).map(num).filter((v) => v !== null);
  // Poz sütunları yalnız ÖLÇÜLEN konumlu kayıtlarda anlamlıdır (sıra ızgarası
  // konum değildir) — bu yüzden poz hükümleri o alt kümede sayılır.
  const withPosition = measured.filter((rec) => rec.positionSource === "measured");
  return {
    measured: measured.length,
    positions: withPosition.length,
    // Tespit kutuları nokta sınırları içinde mi (bir hücre adımı payıyla)?
    axisAgrees: boxes.length ? boxes.every((b) => b.inside === true) : null,
    maxBoxOutsideM: outside.length ? round(Math.max(...outside)) : null,
    detectionBoxes: boxes.reduce((sum, b) => sum + b.detections, 0),
    // Kaydırılmış poz noktanın dışına düşüyorsa "poz kaydırılmamalı" hükmü.
    shiftedOutside: withPosition.filter((rec) => rec.poseRaw?.inside && !rec.poseShifted?.inside).length,
    rawOutside: withPosition.filter((rec) => !rec.poseRaw?.inside).length,
    headingOk: measured.filter((rec) => rec.heading?.ok).length,
    motionMedianAbsDeg: median(motionGaps),
  };
}

/** Markdown rapor (saf). */
export function poseAxisMarkdown(records, summary) {
  const insideWord = (value) => (value === null || value === undefined ? "—" : value ? "evet" : "HAYIR");
  const lines = [
    "# Poz ↔ Tespit Ekseni (gerçek kayıtlar)",
    "",
    `Ölçülen kayıt: ${summary.measured} · ölçülen konumlu: ${summary.positions} · baş ölçüldü: ${summary.headingOk}`,
    `Tespit MERKEZİ nokta sınırı dışına taşma (en büyük): ${summary.maxBoxOutsideM ?? "—"} m (${summary.detectionBoxes} tespit) · eksen uyumlu: ${summary.axisAgrees === null ? "ölçülemedi" : summary.axisAgrees ? "EVET" : "HAYIR"}`,
    `Poz: ham nokta dışarıda ${summary.rawOutside} · kaydırılmış poz dışarıda ${summary.shiftedOutside}`,
    `Baş ↔ yürüyüş yönü medyan |fark|: ${summary.motionMedianAbsDeg ?? "—"}°`,
    "",
    "| Kayıt | Konum | Nokta | Hücre | Tespit | Çerçeve | Ham poz içinde | Kaydırılmış içinde | merkez dışarı (m) | Baş | Yürüyüş farkı |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | — | — | — | ölçülemedi: ${rec.error} |`);
      continue;
    }
    lines.push(
      `| ${rec.name} | ${rec.positionSource === "measured" ? "ölçüldü" : "sıra (konum yok)"} `
      + `| ${rec.points} | ${rec.cells} | ${rec.detections} `
      + `| ${rec.frame.widthM}×${rec.frame.lengthM} | ${insideWord(rec.poseRaw.inside)} `
      + `| ${insideWord(rec.poseShifted.inside)} `
      + `| ${rec.boxCompare.detections ? rec.boxCompare.maxOutsideM : "—"} `
      + `| ${rec.heading.ok ? `${rec.heading.deg}°` : "ölçülmedi"} `
      + `| ${rec.motion.medianAbsDeg ?? "—"}° (${rec.motion.pairs} çift) |`,
    );
  }
  lines.push("", "Sınır: tespitler nesne kanıtı değil; hücre↔tespit karşılaştırması ayak izine düşen hücrelerle sınırlı.", "");
  return lines.join("\n");
}

/** Kayıtları bul, ölç, raporu yaz. */
export function runPoseAxisProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 6) || 6);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => { try { return fs.statSync(file).size > 0; } catch { return false; } })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };
  const roles = savedRoles();
  console.log(`poz ekseni: ${files.length} kayıt · ${dir} · roller: ${roles?.fieldRoles ? "kayıtlı" : "YOK"}`);
  const records = files.map((file) => measurePoseAxis(file, {
    fieldRoles: roles?.fieldRoles || null,
    unit: roles?.unit || "",
  }));
  const summary = summarisePoseAxis(records);
  const reportDir = path.join(process.cwd(), "reports", "canli-sinyal");
  fs.mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "poz-eksen.md");
  fs.writeFileSync(reportPath, poseAxisMarkdown(records, summary), "utf8");
  return { files: files.length, records, summary, reportPath };
}

export const POSE_AXIS_REPORT_PATH = "reports/canli-sinyal/poz-eksen.md";

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/poz-eksen.md",
];
