/**
 * recordingScoreProbe.mjs — GERÇEK kayıtlarda annotation tabanlı puanlama koşumu.
 *
 * Amaç: "hat doğru mu buluyor?" sorusunu sayıyla cevaplamak. Zincir ÜRETİMİN
 * kendisidir — ikinci bir çözücü/ızgara/tespit kuralı YOK:
 *
 *   `.bin` → `radarDepthFromRecording` (konum kapısı + plan + defter)
 *          → tur tur `radarDepthFromPointsProgressive` (uygulamanın o turdaki
 *            listesi) → `recordingScore.scoreRecording` (annotation ile eşleşme)
 *
 * Annotation kaydın YANINDADIR: `kayit.bin` → `kayit.annotations.json`.
 * Dosya yoksa sayı UYDURULMAZ: satır "annotation yok" der, rapor
 * "doğruluk ölçülemedi" yazar. Tur ekseni kayıt analizinin tur sayısıdır ve
 * 2'den başlar (`recordingScore.SCORE_PASS_MIN`).
 *
 * KOŞUM (repo kuralı): düz `node` üretim modüllerindeki JSON içe aktarması
 * (`shared/sensitivity.json`) yüzünden ÇALIŞMAZ — sonda vitest üzerinden koşar:
 *
 *   VOTEX_RECORDING_SCORE_AUDIT=1 npx vitest run scripts/recordingScoreProbe.test.js \
 *     -t "gerçek kayıt koşumu"
 *
 * Rapor: `reports/kayit-analizi/puanlama.md` (sonda yazar; elle sayı ekleme).
 */

import fs from "node:fs";
import path from "node:path";
import {
  radarDepthFromPointsProgressive,
  radarDepthFromRecording,
} from "../ui/radar/radarReplay.js";
import {
  SCORE_IOU_DEFAULT,
  parseAnnotations,
  scoreRecording,
  scoreText,
} from "../ui/recording/recordingScore.js";

const APP_DATA = process.env.APPDATA || "";
/** Varsayılan kayıt klasörü (uygulamanın yazdığı yer). */
export const DEFAULT_DIR = path.join(APP_DATA, "Votex", "recordings");
/** Rapor yolu (sonda yazar). */
export const REPORT_PATH = path.join(process.cwd(), "reports", "kayit-analizi", "puanlama.md");
/** Varsayılan tur tavanı: raporu hızlı tutar; annotation daha ileriyi isterse uyarır. */
export const DEFAULT_PASSES_CAP = 4;

/**
 * Kaydın annotation yolu: `kayit.bin` → `kayit.annotations.json`.
 * `.bin` dışındaki ad korunur (yanlış dosyaya yazılmış etiket sessizce
 * eşleşmesin diye ad açıkça türetilir).
 */
export function annotationPathFor(recordingPath) {
  const name = path.basename(String(recordingPath || ""));
  if (!name) return "";
  const stem = name.replace(/\.bin$/i, "");
  return path.join(path.dirname(String(recordingPath)), `${stem}.annotations.json`);
}

/**
 * Annotation dosyasını oku (yoksa sebep; "boş" diye uydurma yok).
 * @param {string} recordingPath
 * @param {{annotationPath?:string|null, exists?:Function, read?:Function}} [options]
 */
export function annotationOf(recordingPath, {
  annotationPath = null,
  exists = fs.existsSync,
  read = fs.readFileSync,
} = {}) {
  const target = annotationPath || annotationPathFor(recordingPath);
  if (!target) return { ok: false, reason: "annotation yolu belirlenemedi", path: "" };
  if (!exists(target)) return { ok: false, reason: "annotation dosyası yok", path: target };
  try {
    return { ok: true, reason: "", path: target, raw: read(target, "utf8") };
  } catch (err) {
    return {
      ok: false,
      reason: `annotation okunamadı: ${err instanceof Error ? err.message : String(err)}`,
      path: target,
    };
  }
}

/** Klasördeki en yeni `.bin` kayıtları (annotation dosyaları kayıt sayılmaz). */
export function recordingsIn(dir, limit = 3, {
  exists = fs.existsSync,
  readdir = fs.readdirSync,
  stat = fs.statSync,
} = {}) {
  if (!dir || !exists(dir)) return [];
  return readdir(dir)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => {
      const full = path.join(dir, name);
      return { name, path: full, mtimeMs: stat(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, Math.max(1, Math.floor(Number(limit) || 3)));
}

const fmt = (value, digits = 2) => (
  value === null || value === undefined || !Number.isFinite(Number(value))
    ? "—"
    : Number(value).toFixed(digits).replace(".", ",")
);

/**
 * Rapor Markdown'u (saf; sonda yazar). Annotation'sız satır sayı yazmaz.
 *
 * @param {Array<object>} rows `scoreRecordingFile` çıktıları
 * @param {{generatedAt?:Date, iou?:number, passesCap?:number}} [options]
 */
export function scoreReportMarkdown(rows = [], {
  generatedAt = new Date(),
  iou = SCORE_IOU_DEFAULT,
  passesCap = DEFAULT_PASSES_CAP,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const annotated = list.filter((row) => row?.ok === true && row?.score?.ok === true);
  const lines = [
    "# Kayıt puanlama — annotation tabanlı doğruluk",
    "",
    `Ölçüm: ${new Date(generatedAt).toISOString().slice(0, 10)} · ${list.length} kayıt · `
      + `eşik IoU ${fmt(iou)} · tur tavanı ${passesCap}`,
    "",
    "Yöntem: kayıt → üretim zinciri (`pointsFromRecordingBase64` → plan → "
      + "`buildDataGrid` → `analyzeLiveCells`) tur tur koşar; her turun tespitleri "
      + "annotation ile BİRE BİR eşleştirilir (kutu IoU ≥ eşik).",
    "",
    "Metrikler: kesinlik · duyarlılık · F1 · IoU ortalaması · konum RMSE/p90 "
      + "(eşleşen çiftlerin merkez uzaklığı) · kimlik sürekliliği (baskın defter "
      + "kimliği + geçiş sayısı). Ölçülemeyen alan `—` yazar; 0 uydurulmaz.",
    "",
    "Mevcut parçalar (yeniden kullanıldı — ikinci kural yazılmadı): kayıt çözümü "
      + "`pointsFromRecordingBase64`; plan/ızgara `planRecording` + `buildDataGrid`; "
      + "tur tur koşu `radarDepthFromPointsProgressive`; kutu kuralı "
      + "`structureMerge.detectionBox`; tespit kimliği `ledger.id`. `recordingVerdict` "
      + "çiz/aday/ele kararıdır — DOĞRULUK ÖLÇMEZ; puanlama bu yüzden ayrı modüldür.",
    "",
    "Annotation biçimi — kaydın yanına `<ad>.annotations.json`:",
    "```json",
    '{"version":1,"frames":[{"pass":2,"objects":['
      + '{"id":"a","x":1.0,"z":2.0,"widthM":0.6,"lengthM":0.4}]}]}',
    "```",
    "`pass` kayıt analizinin tur sayısıdır (2'den başlar); x/z nesnenin MERKEZidir (m).",
    "",
    "| kayıt | annotation | tur | tespit | eşleşme | kesinlik | duyarlılık | F1 | IoU | konum RMSE (m) | kimlik geçiş | not |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of list) {
    const score = row?.score?.ok === true ? row.score : null;
    const note = score
      ? [score.note, row.capped ? `tur tavanı ${passesCap}: annotation daha ileri tur istiyor` : ""]
        .filter(Boolean).join(" · ")
      : (row?.reason || "—");
    lines.push(
      `| ${row?.file || "—"} | ${score ? "var" : "yok"} | `
      + `${fmt(row?.passes, 0)} | ${fmt(row?.detections, 0)} | `
      + `${score ? fmt(score.counts?.tp, 0) : "—"} | ${fmt(score?.precision)} | `
      + `${fmt(score?.recall)} | ${fmt(score?.f1)} | ${fmt(score?.meanIoU)} | `
      + `${fmt(score?.position?.rmsM)} | `
      + `${score?.identity?.applied === true ? fmt(score.identity.switches, 0) : "—"} | `
      + `${note} |`,
    );
  }
  lines.push("");
  if (annotated.length === 0) {
    lines.push(
      `**Ölçüm: annotation yok — doğruluk ölçülemedi.** ${list.length} kayıt okunabilir `
        + "durumda (tur/tespit sayıları yukarıda); etiket olmadan kesinlik/duyarlılık "
        + "sayısı YAZILMAZ. `kayit.annotations.json` eklenince aynı sonda puanı üretir.",
    );
  } else {
    lines.push(`**Annotation'lı kayıt: ${annotated.length}/${list.length}.**`);
    for (const row of annotated) {
      lines.push(`- \`${row.file}\` — ${scoreText(row.score)}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * TEK kaydı puanla: çöz → annotation → tur tur tespit → puan.
 *
 * @param {{filePath:string, passes?:number, iou?:number,
 *   read?:Function, readAnnotation?:Function, exists?:Function,
 *   decode?:Function, perPass?:Function, annotationFile?:string|null}} input
 * @returns {Promise<object>} satır: `{file, ok, annotation, reason, passes,
 *   scoredPasses, capped, points, detections, score}`
 */
export async function scoreRecordingFile({
  filePath,
  passes = DEFAULT_PASSES_CAP,
  iou = SCORE_IOU_DEFAULT,
  read = fs.readFileSync,
  readAnnotation = fs.readFileSync,
  exists = fs.existsSync,
  decode = radarDepthFromRecording,
  perPass = radarDepthFromPointsProgressive,
  annotationFile = null,
} = {}) {
  const fileName = path.basename(String(filePath || ""));
  const baseRow = { file: fileName, ok: false, annotation: false, reason: "", passes: 0, scoredPasses: 0, capped: false, points: 0, detections: 0, score: null };
  if (!filePath) return { ...baseRow, reason: "kayıt yolu boş" };
  let base64 = "";
  try {
    base64 = read(filePath).toString("base64");
  } catch (err) {
    return { ...baseRow, reason: `kayıt okunamadı: ${err instanceof Error ? err.message : String(err)}` };
  }
  const decoded = await decode({ file: { base64, fileName }, progressive: true });
  if (!decoded?.ok) return { ...baseRow, reason: decoded?.reason || "kayıt çözülemedi" };
  const recording = decoded.recording || {};
  const geometry = Array.isArray(recording.points) && recording.points.length > 0
    ? recording.points
    : (Array.isArray(recording.radarPoints) ? recording.radarPoints : []);
  const totalPasses = Math.max(2, Math.floor(Number(decoded.analysis?.passes) || 5));
  const ready = {
    ...baseRow,
    passes: totalPasses,
    points: geometry.length,
    detections: Array.isArray(decoded.analysis?.detections) ? decoded.analysis.detections.length : 0,
  };
  if (geometry.length === 0) return { ...ready, reason: "kayıtta çözülebilen nokta yok" };
  const annotation = annotationOf(filePath, {
    annotationPath: annotationFile,
    exists,
    read: readAnnotation,
  });
  if (!annotation.ok) return { ...ready, reason: annotation.reason };
  const parsed = parseAnnotations(annotation.raw, { fileName });
  if (!parsed.ok) return { ...ready, annotation: true, reason: parsed.reason };
  // Hangi turlar puanlanacak: kaydın turları, annotation'ın istediği en ileri
  // tur ve sondanın tavanı — en küçüğü. Tavan yetmezse satır `capped` der.
  const needed = Math.max(...parsed.frames.map((frame) => frame.pass));
  const cap = Math.max(2, Math.floor(Number(passes) || DEFAULT_PASSES_CAP));
  const count = Math.max(2, Math.min(totalPasses, needed, cap));
  const frames = [];
  for (let pass = 2; pass <= count; pass += 1) {
    const run = perPass({
      points: geometry,
      frame: recording.plan?.frame ?? null,
      gridRes: recording.plan?.gridRes ?? 0,
      passes: pass,
    });
    frames.push({ pass, detections: Array.isArray(run?.analysis?.detections) ? run.analysis.detections : [] });
  }
  const score = scoreRecording({ frames, annotation: parsed, iou });
  return {
    ...ready,
    ok: true,
    annotation: true,
    reason: "",
    scoredPasses: count,
    capped: count < needed,
    detections: frames.at(-1)?.detections.length ?? 0,
    score,
  };
}

/**
 * Sonda koşumu: en yeni kayıtları puanla, raporu yaz.
 *
 * @param {{dir?:string, limit?:number, passes?:number, iou?:number,
 *   write?:boolean, files?:string[]|null, scoreFile?:Function,
 *   exists?:Function, mkdir?:Function, writeFile?:Function}} [options]
 */
export async function runRecordingScoreProbe({
  dir = DEFAULT_DIR,
  limit = 3,
  passes = DEFAULT_PASSES_CAP,
  iou = SCORE_IOU_DEFAULT,
  write = true,
  files = null,
  scoreFile = scoreRecordingFile,
  exists = fs.existsSync,
  mkdir = fs.mkdirSync,
  writeFile = fs.writeFileSync,
} = {}) {
  const targets = Array.isArray(files) && files.length > 0
    ? files
    : recordingsIn(dir, limit, { exists }).map((entry) => entry.path);
  const rows = [];
  for (const filePath of targets) {
    // Tek kayıt hatası koşumu durdurmaz: satır sebebiyle rapora girer.
    // eslint-disable-next-line no-await-in-loop
    const row = await scoreFile({ filePath, passes, iou });
    rows.push(row);
  }
  const markdown = scoreReportMarkdown(rows, { iou, passesCap: passes });
  if (write === true && rows.length > 0) {
    mkdir(path.dirname(REPORT_PATH), { recursive: true });
    writeFile(REPORT_PATH, markdown, "utf8");
  }
  return { rows, markdown, reportPath: write === true && rows.length > 0 ? REPORT_PATH : "" };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/kayit-analizi/puanlama.md",
];
