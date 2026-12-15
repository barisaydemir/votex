#!/usr/bin/env node
/**
 * liveSaturationProbe.mjs — DOYGUNLUK SİNYALLERİNİ GERÇEK KAYITTA ÖLÇ.
 *
 * Soru: "doygunluğu nasıl ölçeriz, doygunluk tepe yaptığında kaydı/bağlantıyı
 * durdurmak gerekir mi?" Bu sonda yalnız ÖLÇER — üretim davranışı, eşik ya da
 * dedektör DEĞİŞMEZ. Amaç, aday kuralın gerçek kayıtlarda ne zaman tetiklendiğini
 * ve ne kadar kararlı olduğunu sayıyla göstermek.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir hesap yok):
 *   kayıt → `stepGridPoints` (|B|) → `liveFrameFromBounds`
 *          → `planLiveGrid` → `buildDataGrid`
 *          → `shouldAutoAnalyze` (üretim aralığı) → `analyzeLiveCells` + defter
 *
 * Sinyaller (her ANALİZ turunda, o turun çizilen hücrelerinden):
 *  - `discovery`: bu turda İLK KEZ görülen hücre oranı (yeni hücre keşfi),
 *  - `repeat`: daha önce görülmüş hücre oranı,
 *  - `sd` / `maxAbs` / `cv`: |B| dağılımının yayılımı; `cv = sd / max|B|`.
 * Kayan pencere (`SATURATION_WINDOW` tur) ortalamaları aday kuralı besler:
 *   keşif < `CANDIDATE_DISCOVERY_MAX` VE cv < `CANDIDATE_CV_MAX`.
 *
 * EŞİKLER ADAYDIR, ÜRETİM DEĞİLDİR: 20 kayıtta tanımlandı, etiketli kayıtla
 * doğrulanmadı (`reports/canli-sinyal/doygunluk.md`). Sonda ayrıca eşik
 * ızgarasını süpürür ki kararın eşiğe ne kadar duyarlı olduğu görülsün.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_SATURATION_AUDIT=1 npx vitest run scripts/liveSaturationProbe.test.js
 *   (isteğe bağlı: VOTEX_SATURATION_SECONDS=60 · VOTEX_SATURATION_LIMIT=6 ·
 *    VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/doygunluk.md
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
import { buildDataGrid, dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import { AUTO_ANALYZE_MIN_INTERVAL_MS, analyzeLiveCells, shouldAutoAnalyze } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { planLiveGrid } from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { DEVICE_TICK_MS, cadenceTicks } from "./liveAutoAnalyzeCadenceProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Kayan pencere uzunluğu (analiz turu). */
export const SATURATION_WINDOW = 3;

/**
 * ADAY kural eşikleri — ÜRETİM DEĞİL, yalnız bu sonda için.
 * 20 kayıtta gözlenen ayrım: doygun bölgede keşif %1–6, doygun olmayanda
 * %84–87; σ/max|B| 0,01–0,14. Etiketli kayıtla DOĞRULANMADI.
 */
export const CANDIDATE_DISCOVERY_MAX = 0.1;
export const CANDIDATE_CV_MAX = 0.15;

/** Eşik duyarlılığı için süpürülen ızgara (yalnız rapor). */
export const DISCOVERY_SWEEP = Object.freeze([0.05, 0.1, 0.15, 0.2]);
export const CV_SWEEP = Object.freeze([0.1, 0.15, 0.2]);

const round = (value, digits = 4) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const fmt = (value, digits = 2) => (Number.isFinite(value) ? String(Number(value.toFixed(digits))).replace(".", ",") : "—");
const pctText = (value) => (Number.isFinite(value) ? `%${Math.round(value * 100)}` : "—");

/** Ortalama (boş listede `null` — 0 uydurulmaz). */
function mean(values) {
  const list = values.filter((value) => Number.isFinite(value));
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
}

/** Yığın standart sapması (`ddof=0`); tek örnekte 0 değil `null` (yayılım kanıtı yok). */
function stdDev(values) {
  const list = values.filter((value) => Number.isFinite(value));
  if (list.length < 2) return null;
  const m = mean(list);
  return Math.sqrt(list.reduce((sum, value) => sum + (value - m) ** 2, 0) / list.length);
}

/**
 * Bir analiz turunun sinyalleri (saf).
 *
 * @param {{cells?:Array, previousKeys?:Set<string>|null, tick?:number, nowMs?:number}} [input]
 * @returns {{tick:number, nowMs:number, cells:number, newCells:number,
 *   discovery:number|null, repeat:number|null, sd:number|null,
 *   maxAbs:number|null, cv:number|null, keys:Set<string>}}
 */
export function saturationSample({ cells = [], previousKeys = null, tick = 0, nowMs = 0 } = {}) {
  const list = Array.isArray(cells) ? cells : [];
  const seen = previousKeys instanceof Set ? previousKeys : new Set();
  const keys = new Set();
  const values = [];
  let fresh = 0;
  for (const cell of list) {
    const key = `${Math.floor(Number(cell?.gx))}:${Math.floor(Number(cell?.gy))}`;
    // Aynı hücre iki kez sayılmaz: keşif oranı hücre kümesine göredir.
    if (keys.has(key)) continue;
    keys.add(key);
    if (!seen.has(key)) fresh += 1;
    const value = Number(cell?.magnetic ?? cell?.nT);
    if (Number.isFinite(value)) values.push(value);
  }
  const count = keys.size;
  const sd = stdDev(values);
  const maxAbs = values.length ? Math.max(...values.map((value) => Math.abs(value))) : null;
  return {
    tick: Math.max(0, Math.floor(Number(tick) || 0)),
    nowMs: Math.max(0, Number(nowMs) || 0),
    cells: count,
    newCells: fresh,
    discovery: count > 0 ? fresh / count : null,
    repeat: count > 0 ? (count - fresh) / count : null,
    sd: round(sd),
    maxAbs: round(maxAbs),
    // Sıfır alan: oran tanımsızdır (0'a bölüp "doygun" yazma).
    cv: sd !== null && Number.isFinite(maxAbs) && maxAbs > 0 ? round(sd / maxAbs) : null,
    keys,
  };
}

/**
 * Kayan pencere ortalaması (saf). Yeterli tur yoksa `ok:false`.
 * @param {Array} samples
 * @param {number} index — pencerenin SON örneği
 * @param {number} [window]
 */
export function windowSignal(samples, index, window = SATURATION_WINDOW) {
  const list = Array.isArray(samples) ? samples : [];
  const size = Math.max(1, Math.floor(Number(window) || SATURATION_WINDOW));
  const end = Math.floor(Number(index));
  if (!Number.isInteger(end) || end < size - 1 || end >= list.length) {
    return { ok: false, window: size, discovery: null, cv: null, from: null, to: null };
  }
  const slice = list.slice(end - size + 1, end + 1);
  return {
    ok: true,
    window: size,
    discovery: round(mean(slice.map((sample) => sample?.discovery))),
    cv: round(mean(slice.map((sample) => sample?.cv))),
    from: slice[0]?.tick ?? null,
    to: slice[slice.length - 1]?.tick ?? null,
  };
}

/**
 * Aday kural: pencerede keşif VE cv eşiğin altındaysa doygunluk başlar.
 * İlk tetiklenen tur döner; yoksa `null` (hüküm değil, "bu kayıtta tetiklenmedi").
 *
 * @param {Array} samples
 * @param {{window?:number, discoveryMax?:number, cvMax?:number}} [options]
 * @returns {{index:number, tick:number, nowMs:number, discovery:number, cv:number,
 *   share:number}|null} `share`: analizin ilerleme oranı (0..1)
 */
export function resolveSaturationOnset(samples, {
  window = SATURATION_WINDOW,
  discoveryMax = CANDIDATE_DISCOVERY_MAX,
  cvMax = CANDIDATE_CV_MAX,
} = {}) {
  const list = Array.isArray(samples) ? samples : [];
  const dMax = Number(discoveryMax);
  const cMax = Number(cvMax);
  if (!Number.isFinite(dMax) || !Number.isFinite(cMax)) return null;
  for (let index = 0; index < list.length; index += 1) {
    const signal = windowSignal(list, index, window);
    if (!signal.ok) continue;
    if (signal.discovery === null || signal.cv === null) continue;
    if (signal.discovery < dMax && signal.cv < cMax) {
      return {
        index,
        tick: list[index]?.tick ?? null,
        nowMs: list[index]?.nowMs ?? null,
        discovery: signal.discovery,
        cv: signal.cv,
        share: list.length > 1 ? round(index / (list.length - 1), 3) : 0,
      };
    }
  }
  return null;
}

/**
 * Kayıt özeti (saf): ölçüm yoksa sayı UYDURMAZ.
 *
 * `tailDiscovery`: son üçte birin ortalama keşfi — "doygunluk sürüyor mu".
 * `regime`: aday kuralın okunur sonucu; hüküm değil, sınıflandırma:
 *   doygun · geç-hareket · doygun-değil.
 *
 * @param {Array} samples
 * @param {{window?:number, discoveryMax?:number, cvMax?:number}} [options]
 */
export function summariseSaturation(samples, {
  window = SATURATION_WINDOW,
  discoveryMax = CANDIDATE_DISCOVERY_MAX,
  cvMax = CANDIDATE_CV_MAX,
} = {}) {
  const list = Array.isArray(samples) ? samples : [];
  const onset = resolveSaturationOnset(list, { window, discoveryMax, cvMax });
  const third = Math.max(1, Math.floor(list.length / 3));
  const tail = list.slice(-third);
  const tailDiscovery = round(mean(tail.map((sample) => sample?.discovery)));
  const discovery = list.map((sample) => sample?.discovery);
  const cvs = list.map((sample) => sample?.cv);
  const measured = list.filter((sample) => Number.isFinite(sample?.cv));
  const regime = onset
    ? (tailDiscovery !== null && tailDiscovery < discoveryMax ? "doygun" : "geç-hareket")
    : "doygun-değil";
  return {
    analyses: list.length,
    cells: list.length ? [Math.min(...list.map((sample) => Number(sample.cells) || 0)), Math.max(...list.map((sample) => Number(sample.cells) || 0))] : [null, null],
    discoveryMedian: round(mean(discovery)),
    discoveryTail: tailDiscovery,
    discoveryMax: list.length ? Math.max(...discovery.map((value) => (Number.isFinite(value) ? value : -Infinity))) : null,
    cvMedian: round(mean(measured.map((sample) => sample.cv))),
    cvRange: measured.length
      ? [Math.min(...measured.map((sample) => sample.cv)), Math.max(...measured.map((sample) => sample.cv))]
      : [null, null],
    cvSamples: measured.length,
    detections: list.length
      ? [Math.min(...list.map((sample) => Number(sample.detections) || 0)), Math.max(...list.map((sample) => Number(sample.detections) || 0))]
      : [null, null],
    onset,
    onsetShare: onset ? onset.share : null,
    regime,
    window: Math.max(1, Math.floor(Number(window) || SATURATION_WINDOW)),
    discoveryMax,
    cvMax,
  };
}

/** Rapor satırı (saf; test aynı biçimi okur). */
export function saturationRowText(row) {
  const s = row.summary;
  const onset = s.onset
    ? `doygunluk başlangıcı ${pctText(s.onsetShare)} (tur ${s.onset.tick})`
    : "doygunluk tetiklenmedi";
  return `${row.name}`
    + ` · ${s.analyses} analiz · hücre ${s.cells[0]}–${s.cells[1]}`
    + ` · keşif medyan ${pctText(s.discoveryMedian)} · kuyruk ${pctText(s.discoveryTail)}`
    + ` · cv medyan ${fmt(s.cvMedian, 3)} (${fmt(s.cvRange[0], 3)}–${fmt(s.cvRange[1], 3)})`
    + ` · ${onset} · ${s.regime}`;
}

/**
 * Tek kaydı üretim zinciriyle ölç.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{seconds?:number, tickMs?:number, sensitivity?:number,
 *   intervalMs?:number, window?:number}} [options]
 */
export function measureSaturation(file, roles, {
  seconds = 60,
  tickMs = DEVICE_TICK_MS,
  sensitivity = 50,
  intervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS,
  window = SATURATION_WINDOW,
} = {}) {
  const name = path.basename(file);
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  const rows = collected.rows;
  if (!cols) return { name, error: "alan sütunları çözülemedi", samples: [] };
  const sizes = cadenceTicks(rows.length, tickMs, seconds);
  if (!sizes.length) return { name, error: "ölçüm yok", samples: [] };

  const ledger = createDetectionLedger();
  let planState = null;
  let lastMs = null;
  let analyzedCells = null;
  let previousKeys = null;
  const samples = [];

  sizes.forEach((end, index) => {
    const nowMs = (index + 1) * tickMs;
    const slice = rows.slice(0, end);
    const grid = stepGridPoints({
      rows: slice,
      stepIndex: findStepColumn(slice),
      signalOf: (row) => legacyRowMagnitude(row, cols),
    });
    if (!grid.ok) return;
    const bounds = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({ frame: bounds.frame, points: grid.points, previous: planState });
    const frame = plan?.frame ?? bounds.frame;
    const built = buildDataGrid({
      points: grid.points,
      frame,
      gridRes: plan?.gridRes ?? 0,
      origin: plan?.origin ?? null,
    });
    planState = plan;
    const decision = shouldAutoAnalyze({
      cells: built.cells.length,
      analyzedCells,
      lastMs,
      nowMs,
      minIntervalMs: intervalMs,
    });
    if (!decision.run) return;

    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      sensitivity,
      ledger,
    });
    const sample = saturationSample({
      cells: built.cells,
      previousKeys,
      tick: index + 1,
      nowMs,
    });
    samples.push({ ...sample, detections: analysis.detections.length, kept: analysis.keptCount });
    previousKeys = sample.keys;
    analyzedCells = built.cells.length;
    lastMs = nowMs;
  });

  const measuredMs = sizes.length * tickMs;
  return {
    name,
    file,
    rows: rows.length,
    ticks: sizes.length,
    measuredSeconds: round(measuredMs / 1000, 1),
    samples,
    summary: summariseSaturation(samples, { window }),
  };
}

/** Eşik ızgarasını aynı örneklerde süpür (ikinci ölçüm yok — yalnız karar). */
export function sweepThresholds(samples, {
  window = SATURATION_WINDOW,
  discoveries = DISCOVERY_SWEEP,
  cvs = CV_SWEEP,
} = {}) {
  const out = [];
  for (const discoveryMax of discoveries) {
    for (const cvMax of cvs) {
      const onset = resolveSaturationOnset(samples, { window, discoveryMax, cvMax });
      out.push({
        discoveryMax,
        cvMax,
        triggered: onset !== null,
        onsetShare: onset ? onset.share : null,
        onsetTick: onset ? onset.tick : null,
      });
    }
  }
  return out;
}

/**
 * Kayıtları bul, sinyalleri ölç, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number, window?:number}} [options]
 */
export function runSaturationProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  seconds = null,
  window = SATURATION_WINDOW,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_SATURATION_LIMIT ?? 6) || 6);
  const span = Math.max(15, Number(seconds ?? process.env.VOTEX_SATURATION_SECONDS ?? 60) || 60);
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

  console.log(`doygunluk sinyalleri: ${files.length} kayıt · ${span} s · ${DEVICE_TICK_MS} ms tur · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  console.log(
    `aday kural: keşif < ${pctText(CANDIDATE_DISCOVERY_MAX)} ve cv < ${fmt(CANDIDATE_CV_MAX, 2)}`
    + ` · pencere ${window} analiz turu (ÜRETİM DEĞİL)`,
  );

  const records = files.map((file) => {
    const measured = measureSaturation(file, roles, { seconds: span, window });
    if (measured.error) {
      console.log(`${measured.name} · ÖLÇÜLEMEDİ: ${measured.error}`);
    } else {
      console.log(saturationRowText(measured));
    }
    return {
      ...measured,
      sweep: measured.samples?.length ? sweepThresholds(measured.samples, { window }) : [],
    };
  });

  const measured = records.filter((record) => !record.error && record.samples?.length);
  const triggered = measured.filter((record) => record.summary.onset);
  const regimes = {
    doygun: measured.filter((record) => record.summary.regime === "doygun").length,
    "geç-hareket": measured.filter((record) => record.summary.regime === "geç-hareket").length,
    "doygun-değil": measured.filter((record) => record.summary.regime === "doygun-değil").length,
  };
  // Izgara kararlılığı: kaç eşik kombinasyonu kaç kayıtta tetikliyor.
  const grid = DISCOVERY_SWEEP.flatMap((discoveryMax) =>
    CV_SWEEP.map((cvMax) => ({
      discoveryMax,
      cvMax,
      triggered: measured.filter((record) => record.sweep.some(
        (cell) => cell.discoveryMax === discoveryMax && cell.cvMax === cvMax && cell.triggered,
      )).length,
    })),
  );

  const lines = [
    "# Doygunluk sinyalleri — gerçek kayıt ölçümü",
    "",
    "> Bu rapor bir ÖLÇÜMDÜR. Üretim davranışı, eşik ya da doygunluk dedektörü DEĞİŞMEDİ;",
    "> aday kural yalnız burada koşar ve etiketli kayıtla doğrulanmamıştır.",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Zaman modeli: cihaz turu ${DEVICE_TICK_MS} ms · pencere ${span} s (simülasyon — gerçek BLE paket zamanlaması yok)`,
    `- Analiz aralığı: \`AUTO_ANALYZE_MIN_INTERVAL_MS\` = ${AUTO_ANALYZE_MIN_INTERVAL_MS} ms (üretim varsayılanı)`,
    `- Zincir: \`stepGridPoints\` (|B|) → \`planLiveGrid\` → \`buildDataGrid\` → \`shouldAutoAnalyze\` → \`analyzeLiveCells\` + defter`,
    `- Aday kural: son ${window} analiz turunda keşif < ${pctText(CANDIDATE_DISCOVERY_MAX)} **ve** σ/max|B| < ${fmt(CANDIDATE_CV_MAX, 2)}`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Kayıtlar",
    "",
    "| kayıt | analiz | hücre | keşif medyan | kuyruk keşfi | σ/max|B| medyan (aralık) | doygunluk başlangıcı | rejim |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const record of records) {
    if (record.error) {
      lines.push(`| ${record.name} | — | — | — | — | — | — | ${record.error} |`);
      continue;
    }
    const s = record.summary;
    const onset = s.onset
      ? `${pctText(s.onsetShare)} (tur ${s.onset.tick})`
      : "tetiklenmedi";
    lines.push(
      `| ${record.name} | ${s.analyses} | ${s.cells[0]}–${s.cells[1]}`
      + ` | ${pctText(s.discoveryMedian)} | ${pctText(s.discoveryTail)}`
      + ` | ${fmt(s.cvMedian, 3)} (${fmt(s.cvRange[0], 3)}–${fmt(s.cvRange[1], 3)})`
      + ` | ${onset} | ${s.regime} |`,
    );
  }

  lines.push(
    "",
    "## Havuz",
    "",
    `- Ölçülen kayıt: **${measured.length}** · doygunluk tetiklenen: **${triggered.length}**`,
    `- Rejim: doygun ${regimes.doygun} · geç-hareket ${regimes["geç-hareket"]} · doygun değil ${regimes["doygun-değil"]}`,
    `- Başlangıç yeri (analiz ilerlemesi): ${triggered.length
      ? triggered.map((record) => `${record.name.slice(-18)} ${pctText(record.summary.onsetShare)}`).join(" · ")
      : "—"}`,
    "",
    "## Eşik duyarlılığı (aynı örnekler, yalnız karar değişir)",
    "",
    "| keşif eşiği | σ/max|B| eşiği | tetikleyen kayıt |",
    "|---|---|---|",
  );
  for (const cell of grid) {
    lines.push(`| < ${pctText(cell.discoveryMax)} | < ${fmt(cell.cvMax, 2)} | ${cell.triggered}/${measured.length} |`);
  }
  lines.push(
    "",
    "## Sinyallerin tur tur seyri (aday kuralın pencere ortalaması)",
    "",
    "| kayıt | tur | sn | hücre | keşif | tekrar | σ | max|B| | σ/max|B| | tespit |",
    "|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const record of measured) {
    record.samples.forEach((sample, sampleIndex) => {
      const signal = windowSignal(record.samples, sampleIndex, window);
      lines.push(
        `| ${record.name.slice(-18)} | ${sample.tick} | ${fmt(sample.nowMs / 1000, 1)} | ${sample.cells}`
        + ` | ${pctText(sample.discovery)} (${signal.ok ? pctText(signal.discovery) : "—"})`
        + ` | ${pctText(sample.repeat)} | ${fmt(sample.sd, 3)} | ${fmt(sample.maxAbs, 2)}`
        + ` | ${fmt(sample.cv, 3)} (${signal.ok ? fmt(signal.cv, 3) : "—"}) | ${sample.detections} |`,
      );
    });
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt 250 ms'lik turlara eşit bölünür; gerçek paket zamanlaması, BLE gecikmesi ve operatör etkileşimi yoktur.",
    "- Keşif oranı ÇİZİLEN HÜCRE kümesine göredir (`buildDataGrid`); ızgara geometrisi değişirse \"yeni hücre\" mekanik olarak artar — sinyal nesne keşfi iddiası değildir.",
    "- `σ/max|B|` ham |B| hücrelerinden; canlı pencere büyüdükçe dağılım da büyür — eşik bu yüzden kayıtlar arasında karşılaştırılabilir bir orandır, kalibre edilmiş bir doygunluk ölçüsü değildir.",
    "- Eşikler 20 kayıtta tanımlandı, ETİKETLİ kayıtla doğrulanmadı; operatörün \"saçmaladı\" dediği kayıtlar işaretlenmeden üretime alınmamalı.",
    "- Doygunluk \"tepe\" yapmaz: öncesindeki veri geçerlidir. Bu rapor kaydı/bağlantıyı durdurma gerekçesi ÜRETMEZ.",
    "- Tespit sayıları nesne kanıtı değildir.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "doygunluk.md");
  // Bölüm blokları: sayılar JSON'dan, markdown ondan üretilir.
  const report = writeSectionsReport({
    reportPath,
    jsonPath: path.join(OUT_DIR, "doygunluk.json"),
    lines,
  });
  console.log(`\nrapor: ${reportPath} (${report.changed ? "tazelendi" : "değişmedi"})`);
  return { files: files.length, seconds: span, window, records, measured, triggered, regimes, grid, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/doygunluk.md",
];
