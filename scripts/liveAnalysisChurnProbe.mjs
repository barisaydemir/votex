#!/usr/bin/env node
/**
 * liveAnalysisChurnProbe.mjs — "SÜREKLİ YENİ YAPI" ŞİKÂYETİNİ TUR TUR ÖLÇ.
 *
 * Soru (operatör, 2026-11-09): "Sürekli yapı bulma durumu var; belli doygunluğa
 * ulaşınca yeniden tarama başlıyor, sürekli farklı yapılar var." Bu bir his mi,
 * yoksa turdan tura KAYAN bir mekanizma mı? Tahminle cevap verilmez: gerçek
 * kayıt büyüyen bir liste gibi beslenir ve HER TUR üretim zincirinden geçirilir.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir kural yok):
 *   noktalar (kümülatif) → `stepGridPoints` (|B| sinyali — canlı yol)
 *                        → `liveFrameFromBounds` (canlı pencere, ölçülen sınır)
 *                        → canlı yüzey kuralı (pencere büyüdüyse ızgara yeniden
 *                          çözülür — `liveSurface.drawSurface`)
 *                        → `buildDataGrid` → `analyzeLiveCells` (+ tespit defteri)
 *
 * ÖLÇÜLEN ŞEYLER:
 *  - pencere her turda büyüyor mu / ızgara çözünürlüğü (gridRes) kaç kez değişti,
 *  - sıra ızgarasının BİÇİMİ (sütun×satır) kaç kez değişti — hücre numarası
 *    `legacyGridTemplate`ten geldiği için biçim değişince TÜM hücreler kayar,
 *  - defter kaç tespit EKLEDİ / kaçını geri ÇEKTİ / kaçı bayat kaldı,
 *  - hayatta kalan tespitlerin turdan tura MERKEZ KAYMASI (m ve hücre cinsinden).
 *
 * İki mod ölçülür:
 *   `karekok` — operatör metrajı YOK: sıra ızgarası karekökten kurulur (canlı
 *               panelin metraj girilmemiş hâli).
 *   `metraj`  — operatör metrajı SABİT (11 × 6,3 m): ızgara biçimi sabit kalır,
 *               kalan kayma pencere/çözünürlük kaynaklıdır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_LIVE_CHURN_AUDIT=1 npx vitest run scripts/liveAnalysisChurnProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_TURNS=30 · VOTEX_CHURN_LIMIT=2 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/canli-tur-kaymasi.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { buildDataGrid, dataPointBounds, suggestDataGridRes } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { STEP_GRID_FREEZE, findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { detectionBox } from "../ui/live/structureMerge.js";
// Rozet ölçümü (`badge:true`) AYNI kuraldan: panel `renderAnalysis` içinde
// `followPatternConsistency`i çağırır — ikinci desen/tutarlılık kuralı yok.
import { followPatternConsistency } from "../ui/live/patternFollow.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Ölçülen iki mod: metraj yok / sabit metraj. */
export const CHURN_MODES = ["karekok", "metraj"];

/** Sabit operatör metrajı (mod `metraj`). */
export const OPERATOR_FRAME = { widthM: 11, lengthM: 6.3 };

const EPS_M = 1e-6;

/**
 * Kümülatif dilim uçları: her turda `end` satıra kadar ölçüm.
 *
 * Adım en az 1'dir; son dilim TAM boydur (son tur = tüm kayıt). Tekrar eden
 * dilim üretilmez (aynı veri iki kez analiz edilirse "değişmedi" turu ölçüme
 * girer ve churn olduğundan az görünür).
 *
 * @param {number} total
 * @param {number} requestedTurns
 * @returns {number[]}
 */
export function chunkSizes(total, requestedTurns) {
  const size = Math.max(0, Math.floor(Number(total) || 0));
  if (size === 0) return [];
  const want = Math.max(1, Math.floor(Number(requestedTurns) || 1));
  const step = Math.max(1, Math.ceil(size / want));
  const out = [];
  for (let end = step; end < size; end += step) out.push(end);
  out.push(size);
  return out;
}

/**
 * Kayma dizisinin sağlam özeti (m).
 * @param {number[]} values
 * @returns {{count:number, median:number|null, p90:number|null, max:number|null}}
 */
export function movementStats(values) {
  // `Number(null) === 0` TUZAĞI: okunamayan kayma "0 m" (kaymadı) diye
  // sayılırsa ölçüm olduğundan iyi görünür. Önce yokluk, sonra sayı.
  const list = (Array.isArray(values) ? values : [])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map(Number)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!list.length) return { count: 0, median: null, p90: null, max: null };
  const mid = Math.floor(list.length / 2);
  const median = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  const at = (p) => list[Math.min(list.length - 1, Math.floor(p * list.length))];
  return { count: list.length, median, p90: at(0.9), max: list[list.length - 1] };
}

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/**
 * Bir kaydı büyüyen canlı akış gibi besleyip her turda analiz eder.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number, modes?:string[]}} [options]
 */
export function measureChurn(file, roles, {
  turns = 30,
  sensitivity = 50,
  modes = CHURN_MODES,
  // Sıra ızgarası biçimi: `null` = dondurma yok (eski davranış), `"colCount"` /
  // `"rowCount"` = ilk turun biçimi korunur. Üretim varsayılanı `stepGrid`te.
  freeze = STEP_GRID_FREEZE,
  // `badge`: her turda panelin desen rozeti kuralını da koş (rozet ölçümü).
  badge = false,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  const source = positional.points?.length ? "points" : "step-grid";
  let rows = [];
  let cols = null;
  if (source === "step-grid") {
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    rows = collected.rows;
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    const shown = mapped?.ok ? mapped.columns : collected.columns;
    cols = resolveLegacyFieldColumns(shown);
    if (!cols) return { name, source, error: "alan sütunları çözülemedi", runs: [] };
  }
  const total = source === "points" ? positional.points.length : rows.length;
  const sizes = chunkSizes(total, turns);
  if (!sizes.length) return { name, source, error: "ölçüm yok", runs: [] };

  const runs = [];
  for (const mode of modes) {
    const ledger = createDetectionLedger();
    // Rozet izleme: önceki turun desen haritası (panel `patternProfiles`).
    let patternPrevious = null;
    const everBadgeCandidates = new Set();
    const everBadged = new Set();
    // İlk turun sıra ızgarası biçimi — dondurma adayı bunu turlar boyunca taşır.
    let frozenShape = null;
    const stepFrame = mode === "metraj" ? OPERATOR_FRAME : null;
    let planState = null;
    let prevFrame = null;
    let prevShape = null;
    let prevRes = null;
    let prevBoxes = new Map();
    const turnRows = [];

    for (const [index, end] of sizes.entries()) {
      let points;
      let shape = null;
      // Dondurulmuş ızgarada biçim SÜTUN EKLEYEREK büyür; "biçim değişti"
      // sayısı o yüzden tek başına yanıltır. `relayouts` = mevcut adımların
      // yeniden dağıtıldığı tur (dondurma yokken biçim değişimi = yeniden dağıtım).
      let gridFrozen = false;
      if (source === "points") {
        points = positional.points.slice(0, end);
      } else {
        const slice = rows.slice(0, end);
        const grid = stepGridPoints({
          rows: slice,
          stepIndex: findStepColumn(slice),
          signalOf: (row) => legacyRowMagnitude(row, cols),
          frame: stepFrame,
          frozen: frozenShape,
          freeze,
        });
        if (grid.ok && !frozenShape) {
          frozenShape = { colCount: grid.colCount, rowCount: grid.rowCount };
        }
        if (!grid.ok) {
          turnRows.push({ turn: index + 1, skipped: grid.note || "ızgara kurulamadı" });
          continue;
        }
        points = grid.points;
        shape = `${grid.colCount}×${grid.rowCount}`;
        gridFrozen = grid.frozen === true;
      }

      // CANLI PENCERE: ölçülen sınıra tam oturur; ızgara ÜRETİM kuralından
      // gelir (`liveGridPlan` — hücre boyu ve taban turdan tura sabit).
      const window = liveFrameFromBounds(dataPointBounds(points));
      const plan = planLiveGrid({ frame: window.frame || stepFrame, points, previous: planState });
      const frame = plan?.frame ?? window.frame ?? stepFrame;
      const frameGrew = !prevFrame || !frame
        ? true
        : frame.widthM > prevFrame.widthM + EPS_M || frame.lengthM > prevFrame.lengthM + EPS_M;
      const built = buildDataGrid({
        points,
        frame,
        gridRes: plan?.gridRes ?? 0,
        origin: plan?.origin ?? null,
      });
      planState = plan;
      prevFrame = frame ? { widthM: frame.widthM, lengthM: frame.lengthM } : null;
      const analysis = analyzeLiveCells({
        cells: built.cells,
        frame: built.frame,
        gridRes: built.gridRes,
        sensitivity,
        ledger,
      });

      // DESEN ROZETİ (isteğe bağlı): o turda rozet alabilecek satır (kimlikli +
      // taze) ve bunlardan metni yazılan. Panel kuralı AYNEN koşar.
      let badgeCandidates = 0;
      let badged = 0;
      if (badge) {
        const follow = followPatternConsistency({
          detections: analysis.detections,
          cells: built.cells,
          frame: built.frame,
          previous: (Number(ledger.pass) || 0) > 1 ? patternPrevious : null,
        });
        patternPrevious = follow.profiles;
        for (const detection of analysis.detections) {
          const id = detection?.ledger?.id;
          if (!id || detection.ledger.stale === true) continue;
          badgeCandidates += 1;
          everBadgeCandidates.add(id);
          if (follow.texts.has(id)) {
            badged += 1;
            everBadged.add(id);
          }
        }
      }

      // HAYATTA KALAN tespitlerin kayması: aynı defter kimliği turdan tura nereye gitti.
      const boxes = new Map();
      const moved = [];
      for (const detection of analysis.detections) {
        const box = detectionBox(detection);
        if (!box) continue;
        const id = detection?.ledger?.id || "";
        boxes.set(id, box);
        const before = prevBoxes.get(id);
        if (before) moved.push(Math.hypot(box.cx - before.cx, box.cz - before.cz));
      }
      const prevIds = new Set(prevBoxes.keys());
      const ids = new Set(boxes.keys());
      const added = [...ids].filter((id) => !prevIds.has(id)).length;
      const dropped = [...prevIds].filter((id) => !ids.has(id)).length;
      const stale = analysis.detections.filter((d) => d?.ledger?.stale).length;
      prevBoxes = boxes;

      const res = built.gridRes;
      turnRows.push({
        turn: index + 1,
        points: points.length,
        shape,
        shapeChanged: prevShape !== null && shape !== null && shape !== prevShape,
        frozen: gridFrozen,
        relayouted: prevShape !== null && shape !== null && shape !== prevShape && !gridFrozen,
        frameW: round(frame?.widthM),
        frameL: round(frame?.lengthM),
        frameGrew,
        res,
        resChanged: prevRes !== null && res !== prevRes,
        cells: built.cells.length,
        cellM: round(Math.max(Number(built.stats.cellWidthM) || 0, Number(built.stats.cellLengthM) || 0), 3),
        detections: analysis.detections.length,
        added,
        dropped,
        stale,
        moved,
        badgeCandidates,
        badged,
      });
      prevShape = shape;
      prevRes = res;
    }

    const measured = turnRows.filter((row) => !row.skipped);
    const movements = measured.flatMap((row) => row.moved);
    const moves = movementStats(movements);
    const overCell = measured.flatMap((row) =>
      row.moved.filter((value) => Number.isFinite(row.cellM) && row.cellM > 0 && value > row.cellM));
    const summary = {
      mode,
      freeze,
      frozenShape,
      turns: measured.length,
      skipped: turnRows.length - measured.length,
      frameGrewTurns: measured.filter((row) => row.frameGrew).length,
      resChanges: measured.filter((row) => row.resChanged).length,
      shapeChanges: measured.filter((row) => row.shapeChanged).length,
      // Yeniden dağıtım: dondurulmuş ızgarada biçim büyür ama adımlar YERİNDE kalır.
      relayouts: measured.filter((row) => row.relayouted).length,
      resRange: measured.length
        ? [Math.min(...measured.map((row) => row.res)), Math.max(...measured.map((row) => row.res))]
        : [null, null],
      added: measured.reduce((sum, row) => sum + row.added, 0),
      dropped: measured.reduce((sum, row) => sum + row.dropped, 0),
      staleMax: measured.length ? Math.max(...measured.map((row) => row.stale)) : 0,
      detectionsRange: measured.length
        ? [Math.min(...measured.map((row) => row.detections)), Math.max(...measured.map((row) => row.detections))]
        : [null, null],
      moves,
      overCell: overCell.length,
      detectionTotal: movements.length,
      // Rozet ölçümü kapalıysa alanlar `null` ("0 rozet" yazılmaz).
      badgeCandidates: badge ? measured.reduce((sum, row) => sum + (row.badgeCandidates || 0), 0) : null,
      badged: badge ? measured.reduce((sum, row) => sum + (row.badged || 0), 0) : null,
      badgeShare: badge && measured.length
        ? round((100 * measured.reduce((sum, row) => sum + (row.badged || 0), 0))
          / Math.max(1, measured.reduce((sum, row) => sum + (row.badgeCandidates || 0), 0)), 1)
        : null,
      badgeEverCandidates: badge ? everBadgeCandidates.size : null,
      badgeEverBadged: badge ? everBadged.size : null,
    };
    runs.push({ mode, turns: turnRows, summary });
  }

  return { name, source, total, sizes: sizes.length, sensitivity, runs };
}

/**
 * Ölçümü koş, raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runChurnProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 2) || 2);
  const turnCount = Math.max(4, Number(turns ?? process.env.VOTEX_CHURN_TURNS ?? 30) || 30);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`canlı tur kayması: ${files.length} kayıt · ${turnCount} tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = files.map((file) => {
    const rec = measureChurn(file, roles, { turns: turnCount });
    if (rec.error) { console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`); return rec; }
    for (const run of rec.runs) {
      const s = run.summary;
      console.log(
        `${rec.name} · ${run.mode} · ${s.turns} tur (${s.skipped} atlandı)`
        + ` · pencere büyüdü ${s.frameGrewTurns} · çözünürlük değişti ${s.resChanges} (${s.resRange[0]}–${s.resRange[1]})`
        + ` · biçim değişti ${s.shapeChanges}`
        + ` · tespit ${s.detectionsRange[0]}–${s.detectionsRange[1]} · eklenen ${s.added} · geri çekilen ${s.dropped}`
        + ` · kayma medyan ${round(s.moves.median, 2)} m / p90 ${round(s.moves.p90, 2)} m`
        + ` · hücreden büyük kayma ${s.overCell}/${s.detectionTotal}`,
      );
    }
    return rec;
  });

  const lines = [
    "# Canlı tur kayması — \"sürekli farklı yapılar\" ölçümü",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Tur sayısı: ${turnCount} · hassasiyet: %50`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Kayıt / mod özeti",
    "",
    "| kayıt | yol | mod | tur | pencere büyüdü | çözünürlük değişti | biçim değişti | tespit aralığı | eklenen | geri çekilen | bayat (max) | kayma medyan | kayma p90 | hücreden büyük |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    for (const run of rec.runs || []) {
      const s = run.summary;
      lines.push(
        `| ${rec.name} | ${rec.source} | ${s.mode} | ${s.turns} | ${s.frameGrewTurns} | ${s.resChanges}`
        + ` | ${s.shapeChanges} | ${s.detectionsRange[0]}–${s.detectionsRange[1]} | ${s.added} | ${s.dropped}`
        + ` | ${s.staleMax} | ${round(s.moves.median, 2)} m | ${round(s.moves.p90, 2)} m | ${s.overCell}/${s.detectionTotal} |`,
      );
    }
  }
  lines.push(
    "",
    "## Tur tablosu (ilk kayıt · her mod)",
    "",
    "| mod | tur | nokta | biçim | pencere (m) | büyüdü | gridRes | değişti | hücre | hücre (m) | tespit | eklenen | geri çekilen | bayat | kayma (m) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  const first = records.find((rec) => (rec.runs || []).length);
  for (const run of first?.runs || []) {
    for (const row of run.turns) {
      if (row.skipped) {
        lines.push(`| ${run.mode} | ${row.turn} | — | — | — | — | — | — | — | — | — | — | — | — | ${row.skipped} |`);
        continue;
      }
      lines.push(
        `| ${run.mode} | ${row.turn} | ${row.points} | ${row.shape || "—"} | ${row.frameW}×${row.frameL}`
        + ` | ${row.frameGrew ? "✔" : ""} | ${row.res} | ${row.resChanged ? "✔" : ""} | ${row.cells}`
        + ` | ${row.cellM} | ${row.detections} | ${row.added} | ${row.dropped} | ${row.stale}`
        + ` | ${row.moved.length ? `${round(movementStats(row.moved).median, 2)} (${row.moved.length})` : "—"} |`,
      );
    }
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Bu ölçüm bir SİMÜLASYONDUR: gerçek kayıt büyüyen liste gibi beslenir; cihazın 700 ms'lik canlı tur ritmi ve BLE zamanlaması burada yok.",
    "- `karekok` modunda operatör metrajı yoktur (karekök kuralı); `metraj` modunda sabit 11 × 6,3 m verilir.",
    "- Sıra ızgarasında hücre = tarama SIRASI, metre iddiası yoktur; `kayma (m)` ızgara noktalarının metre uzayındaki merkez farkıdır.",
    "- Tespitler nesne kanıtı değildir (sinyal sürekliliği kontrolü ayrı sondada: `adim-izgara-sinyali.md`).",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "canli-tur-kaymasi.md");
  fs.writeFileSync(reportPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, turns: turnCount, records, reportPath };
}
