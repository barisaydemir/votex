#!/usr/bin/env node
/**
 * clockArrivalProbe.mjs — 3B saatin ÇEKİM eşlemesi, GERÇEK alım zamanlarıyla.
 *
 * İki soru, iki tablo:
 *  1) ZAMANLAMA (nokta gerekmez): ilk alım `startedAt`ten ne kadar sonra?
 *     Son alım bitişten ne kadar önce? mtime son alıma ne kadar yakın?
 *  2) SAPMA (cihaz izi gerekir): saat, oynatma KONUMUNU çekim aralığına
 *     orantılı ölçekliyor. Gerçek alım zamanıyla ne kadar uyuşuyor? Her satır
 *     için `zaman oranı = (arrived_i − arrived_0)/(arrived_n − arrived_0)` ile
 *     saatin kullandığı eksen karşılaştırılır ve fark SANİYEYE çevrilir.
 *     İKİ EKSEN ölçülür: `distance` (kümülatif yol / toplam yol — ÖNCE) ve
 *     `index` (satır sırası i/(n−1) — konum izi yokken SONRA).
 *
 * Zincir ÜRETİMİN kendisidir: `.bin` → `pointsFromRecordingBase64` (kayıtlı alan
 * eşlemesi) → noktalar; mesafe formülü sahnenin kullandığı Öklid adımıdır
 * (`recordingScene.drawRecordingDevice`). Alım eşlemesi satır sırasıdır: BLE'de
 * her bildirim ayrı `append`tir (bir satır).
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_CLOCK_ARRIVAL_AUDIT=1 npx vitest run scripts/clockArrivalProbe.test.js
 *   (isteğe bağlı: VOTEX_CLOCK_ARRIVAL_LIMIT=80 · VOTEX_RECORD_DIR=<klasör>)
 * Çıktı: reports/kayit-analizi/saat-alim-sapmasi.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "kayit-analizi");

/** `cihaz-….bin` → `cihaz-….arrivals.csv` (üretimdeki `ARRIVALS_SUFFIX`). */
export function arrivalsPathOf(file) {
  return String(file).replace(/\.bin$/i, ".arrivals.csv");
}

/**
 * Alım yan dosyasını çöz. Başlık (`arrived_ms,offset,bytes`) ve bozuk satırlar
 * atlanır; sıra bozulması SAYILIR (gizlenmez).
 * @param {string} text
 * @returns {{rows:Array<{ms:number,offset:number|null,bytes:number|null}>,
 *   skipped:number, outOfOrder:number, monotonic:boolean}}
 */
export function parseArrivals(text) {
  const rows = [];
  let skipped = 0;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split(",");
    const ms = Number(String(parts[0] ?? "").trim());
    if (!Number.isFinite(ms) || ms <= 0) {
      skipped += 1;
      continue;
    }
    const offset = Number(String(parts[1] ?? "").trim());
    const bytes = Number(String(parts[2] ?? "").trim());
    rows.push({
      ms,
      offset: Number.isFinite(offset) ? offset : null,
      bytes: Number.isFinite(bytes) ? bytes : null,
    });
  }
  let outOfOrder = 0;
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].ms < rows[i - 1].ms) outOfOrder += 1;
  }
  return { rows, skipped, outOfOrder, monotonic: outOfOrder === 0 };
}

/**
 * Kümülatif yol oranları — sahnenin adım formülü (Öklid, iki boyut).
 * @param {Array<{x:number,y:number}>} points
 * @returns {{fractions:number[]|null, total:number}}
 */
export function distanceFractions(points = []) {
  const list = Array.isArray(points) ? points : [];
  if (list.length < 2) return { fractions: null, total: 0 };
  const dist = [0];
  let total = 0;
  for (let i = 1; i < list.length; i += 1) {
    const dx = Number(list[i]?.x) - Number(list[i - 1]?.x);
    const dy = Number(list[i]?.y) - Number(list[i - 1]?.y);
    if (Number.isFinite(dx) && Number.isFinite(dy)) total += Math.hypot(dx, dy);
    dist.push(total);
  }
  if (!(total > 0)) return { fractions: null, total: 0 };
  return { fractions: dist.map((d) => d / total), total };
}

const quantile = (sorted, p) => {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[index];
};

const round = (value, digits = 2) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

// `Number(null) === 0` tuzağı: null/boş "ölçülmüş 0" sayılmaz.
const hasNumber = (value) => (
  value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
);

/**
 * Saatin ZAMAN TABANI çekim verisiyle ne kadar uyuşuyor (nokta gerekmez).
 *
 * `startOffsetS` = ilk alım − `startedAt` (saat t=0'da verinin önünde mi?).
 * `endOffsetS`   = `stoppedAt` − son alım (saat sonunda verinin arkasında mı?).
 * `mtimeAfterLastS` = dosya mtime − son alım (mtime bitişi ne kadar iyi temsil eder?).
 * @param {{arrivals?:Array<{ms:number}>, startMs?:number|null, stopMs?:number|null,
 *   mtimeMs?:number|null}} input
 */
export function arrivalTiming({ arrivals = [], startMs = null, stopMs = null, mtimeMs = null } = {}) {
  const count = Array.isArray(arrivals) ? arrivals.length : 0;
  if (count < 2) return { ok: false, reason: `alım damgası yok (${count} satır)`, arrivals: count };
  const first = arrivals[0].ms;
  const last = arrivals[count - 1].ms;
  const spanMs = last - first;
  if (!(spanMs > 0)) return { ok: false, reason: "alım aralığı 0", arrivals: count };
  return {
    ok: true,
    arrivals: count,
    spanS: round(spanMs / 1000, 2),
    cadenceHz: round((count - 1) / (spanMs / 1000), 1),
    startOffsetS: hasNumber(startMs) ? round((first - Number(startMs)) / 1000, 2) : null,
    // ÜRETİM KURALI (0.4.646): bitiş = son alım; künye bitişi yalnızca
    // karşılaştırma sütunu (saatlerce sonra yazılmış olabilir).
    stopSource: "arrivals",
    metaGapS: hasNumber(stopMs) ? round((Number(stopMs) - last) / 1000, 2) : null,
    mtimeAfterLastS: hasNumber(mtimeMs) ? round((Number(mtimeMs) - last) / 1000, 2) : null,
  };
}

/**
 * Bir kaydın saat sapmasını ölçer.
 *
 * `errorSec > 0` → gerçek zaman saatten İLERİ (saat geride kalıyor).
 * `model` = saatin ilerleme EKSENİ: `distance` (mesafe oranı) · `index`
 * (satır sırası — KONUM İZİ yokken üretimin kullandığı eksen; iz o zaman
 * tarama sırası ızgarasıdır, hücreler konum değildir).
 * @param {{points?:Array<object>, arrivals?:Array<{ms:number}>,
 *   startMs?:number|null, stopMs?:number|null,
 *   model?:"distance"|"index"}} input
 */
export function clockDeviation({
  points = [], arrivals = [], startMs = null, stopMs = null, model = "distance",
} = {}) {
  const rows = Array.isArray(points) ? points.length : 0;
  const count = Array.isArray(arrivals) ? arrivals.length : 0;
  if (rows < 2) return { ok: false, reason: `cihaz izi yok (${rows} nokta)`, rows, arrivals: count, model };
  if (count < 2) return { ok: false, reason: `alım damgası yok (${count} satır)`, rows, arrivals: count, model };
  const { fractions: distanceFraction, total } = distanceFractions(points);
  // SATIR EKSENİ: nokta sayısı ≠ alım sayısı olduğunda bile satır sırası
  // monotondur ve zamanla aynı kadansa yakındır; mesafe oranı ise duruşta
  // ilerlemez. Üretim bu ekseni YALNIZ konum izi yokken kullanır.
  const fractions = model === "index"
    ? Array.from({ length: rows }, (_, i) => i / (rows - 1))
    : distanceFraction;
  if (!fractions) return { ok: false, reason: "iz uzunluğu yok", rows, arrivals: count, model };

  const first = arrivals[0].ms;
  const last = arrivals[count - 1].ms;
  const arrivalSpanMs = last - first;
  if (!(arrivalSpanMs > 0)) {
    return { ok: false, reason: "alım aralığı 0", rows, arrivals: count };
  }
  // Satır ↔ alım eşleşmesi: sayılar eşitse birebir (BLE: satır = bildirim);
  // değilse satır sırasına orantılı en yakın alım satırı — eşleşme SAYILIR.
  const aligned = count === rows;
  const at = (index) => (
    aligned
      ? arrivals[index].ms
      : arrivals[Math.round((index / (rows - 1)) * (count - 1))].ms
  );

  // ÜRETİM ARALIĞI: başlangıç `startedAt`, bitiş SON ALIM (Rust 0.4.646).
  const clockSpanMs = (hasNumber(startMs) && last > Number(startMs))
    ? last - Number(startMs)
    : arrivalSpanMs;
  const spanS = clockSpanMs / 1000;
  const errors = [];
  for (let i = 0; i < rows; i += 1) {
    const timeFraction = (at(i) - first) / arrivalSpanMs;
    errors.push((timeFraction - fractions[i]) * spanS);
  }
  const absSorted = errors.map((e) => Math.abs(e)).sort((a, b) => a - b);
  const errorAt = (progress) => {
    let best = 0;
    for (let i = 1; i < rows; i += 1) {
      if (Math.abs(fractions[i] - progress) < Math.abs(fractions[best] - progress)) best = i;
    }
    return errors[best];
  };
  const startOffsetS = hasNumber(startMs) ? (first - Number(startMs)) / 1000 : null;
  const endOffsetS = hasNumber(stopMs) ? (Number(stopMs) - last) / 1000 : null;

  return {
    ok: true,
    model,
    rows,
    arrivals: count,
    aligned,
    lengthM: round(total, 2),
    arrivalSpanS: round(arrivalSpanMs / 1000, 2),
    clockSpanS: round(spanS, 2),
    cadenceHz: round((count - 1) / (arrivalSpanMs / 1000), 1),
    medianAbsS: round(quantile(absSorted, 0.5), 2),
    p95AbsS: round(quantile(absSorted, 0.95), 2),
    maxAbsS: round(absSorted[absSorted.length - 1], 2),
    leadS: round(Math.max(...errors), 2),
    lagS: round(Math.min(...errors), 2),
    atP25: round(errorAt(0.25), 2),
    atP50: round(errorAt(0.5), 2),
    atP75: round(errorAt(0.75), 2),
    startOffsetS: round(startOffsetS, 2),
    endOffsetS: round(endOffsetS, 2),
    // Saatin son noktadaki hatası: bitiş kaynağı künye/alım farkını gösterir.
    endErrorS: round(errors[errors.length - 1], 2),
  };
}

/**
 * Ölçümü koş ve raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string}} [options]
 */
export function runClockArrivalProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CLOCK_ARRIVAL_LIMIT ?? 80) || 80);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const allBins = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".bin"))
    : [];
  const withArrivals = allBins
    .map((name) => path.join(dir, name))
    .filter((file) => {
      try {
        return fs.statSync(file).size > 0 && fs.existsSync(arrivalsPathOf(file));
      } catch {
        return false;
      }
    });
  const files = withArrivals
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, limit);
  if (!files.length) {
    return { files: 0, dir, error: `alım yan dosyası olan kayıt yok: ${dir}`, reportPath: null };
  }

  console.log(`saat ↔ alım zamanı: ${files.length}/${allBins.length} kayıt (alım dosyası olan) · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok — ham sütunlar)"}`);
  const records = files.map((file) => {
    const name = path.basename(file);
    const parsed = parseArrivals(fs.readFileSync(arrivalsPathOf(file), "utf8"));
    const meta = readMeta(file);
    const timing = arrivalTiming({
      arrivals: parsed.rows,
      startMs: meta.startMs,
      stopMs: meta.stopMs,
      mtimeMs: fs.statSync(file).mtimeMs,
    });
    const base64 = fs.readFileSync(file).toString("base64");
    const decoded = pointsFromRecordingBase64(base64, {
      fieldRoles: roles?.fieldRoles ?? null,
      unit: roles?.unit ?? "cm",
    });
    // ÜRETİM İZİ: panel `recordingTrackOf` ile `recording.points` → yoksa
    // `radarPoints` okur (konum kapısı reddinde manyetik yol). Sahne yerleştirmesi
    // izi ölçekler/kaydırır — ORAN değişmez; sonda ham noktaları kullanır.
    const positionPoints = decoded.points?.length || 0;
    const radarPoints = decoded.radarPoints?.length || 0;
    // KONUM İZİ iki türlü olabilir: ölçülen x/y (`points`) ya da GÖRELİ
    // yürüyüş izi (`magneticTrack.ok` — ivme #1–#3 + baş #7–#9; panel onu
    // "manyetik konum (2B)" diye gösterir). İkisi de yoksa `radarPoints`
    // TARAMA SIRASI ızgarasıdır: hücre konum değil, sıra numarasıdır.
    // İZ TÜRÜ (rapor sütunu): göreli yürüyüş izi mi, tarama sırası ızgarası mı?
    const walkTrack = decoded.magneticTrack?.ok === true;
    const hasMeasuredPosition = positionPoints > 0;
    // ÜRETİM İZİ: panel `recordingTrackOf` ile `recording.points` → yoksa
    // `radarPoints` okur. Sahne yerleştirmesi izi ölçekler/kaydırır — ORAN
    // değişmez; sonda ham noktaları kullanır.
    const points = positionPoints ? decoded.points : (decoded.radarPoints || []);
    const input = { points, arrivals: parsed.rows, startMs: meta.startMs, stopMs: meta.stopMs };
    // ÖNCE: bugüne kadarki üretim — saat HER ZAMAN mesafe oranıyla akıyordu.
    const before = clockDeviation({ ...input, model: "distance" });
    // SONRA (üretim kuralı): ÖLÇÜLEN x/y yoksa satır sırası; varsa mesafe.
    // İz o zaman göreli yürüyüş izi (walkTrack) ya da tarama sırası ızgarasıdır.
    const model = hasMeasuredPosition ? "distance" : "index";
    const index = clockDeviation({ ...input, model: "index" });
    const after = model === "index" ? index : before;
    const rec = {
      name,
      arrivalsSkipped: parsed.skipped,
      outOfOrder: parsed.outOfOrder,
      timing,
      points: positionPoints,
      radarPoints,
      trackPoints: points.length,
      track: walkTrack ? "konum izi" : "tarama sırası",
      trackSteps: decoded.magneticTrack?.steps ?? null,
      model,
      before,
      after,
      index,
      ...after,
    };
    const timingText = timing.ok
      ? `· ${timing.arrivals} alım · ${timing.spanS}s · ${timing.cadenceHz}Hz`
        + ` · başlangıç ofseti ${timing.startOffsetS ?? "—"}s · mtime−son ${timing.mtimeAfterLastS ?? "—"}s`
      : `· ${timing.reason}`;
    console.log(
      `${name} ${timingText}`
      + ` · iz ${rec.track} (${positionPoints} x/y · ${radarPoints} nokta`
      + `${rec.trackSteps === null ? "" : ` · ${rec.trackSteps} adım`}) · model ${model}`
      + (after.ok
        ? ` · sapma önce ${before.ok ? `${before.medianAbsS}s` : "—"}`
          + ` → sonra ${after.medianAbsS}s (p95 ${after.p95AbsS}s)`
        : ` · sapma ölçülemedi: ${after.reason} (iz ${rec.trackPoints})`),
    );
    return rec;
  });

  const measuredRows = records.filter((rec) => rec.after?.ok);
  const timingRows = records.filter((rec) => rec.timing?.ok);
  const offsets = timingRows.map((r) => r.timing.startOffsetS).filter((v) => Number.isFinite(v));
  const mtimeGaps = timingRows.map((r) => r.timing.mtimeAfterLastS).filter((v) => Number.isFinite(v));
  // Aynı toplama ÖNCE/SONRA/satır-modeli için TEK yerden: raporda üç farklı
  // hesap yazılırsa sayılar birbirini tutmaz.
  const stats = (list) => {
    const rows = (Array.isArray(list) ? list : []).filter((m) => m?.ok);
    return {
      measured: rows.length,
      medianAbsS: round(quantile(rows.map((m) => m.medianAbsS).sort((a, b) => a - b), 0.5), 2),
      worstP95S: rows.length ? round(Math.max(...rows.map((m) => m.p95AbsS)), 2) : null,
      worstMaxS: rows.length ? round(Math.max(...rows.map((m) => m.maxAbsS)), 2) : null,
    };
  };
  const aggregate = (pick) => stats(records.map(pick));
  // İKİ GRUP: konum izi olan (göreli yürüyüş) ve tarama sırası ızgarası.
  // Eksen karşılaştırması grup bazında yapılır; havuzlanmış medyan kararı gizler.
  const tracked = records.filter((r) => r.track === "konum izi");
  const grid = records.filter((r) => r.track !== "konum izi");
  const groups = {
    konum: { records: tracked.length, before: stats(tracked.map((r) => r.before)), index: stats(tracked.map((r) => r.index)) },
    tarama: { records: grid.length, before: stats(grid.map((r) => r.before)), index: stats(grid.map((r) => r.index)) },
  };
  const beforeStats = aggregate((r) => r.before);
  const afterStats = aggregate((r) => r.after);
  const indexStats = aggregate((r) => r.index);
  const summary = {
    records: records.length,
    measured: measuredRows.length,
    measuredTiming: timingRows.length,
    totalBins: allBins.length,
    withArrivals: withArrivals.length,
    rowModelCount: records.filter((r) => r.model === "index").length,
    positionTrackCount: records.filter((r) => r.track === "konum izi").length,
    measuredPointsCount: records.filter((r) => r.points > 0).length,
    before: beforeStats,
    after: afterStats,
    index: indexStats,
    groups,
    medianAbsS: afterStats.medianAbsS,
    worstP95S: afterStats.worstP95S,
    worstMaxS: afterStats.worstMaxS,
    alignedCount: measuredRows.filter((r) => r.aligned).length,
    medianStartOffsetS: round(quantile([...offsets].sort((a, b) => a - b), 0.5), 2),
    medianMtimeGapS: round(quantile([...mtimeGaps].sort((a, b) => a - b), 0.5), 2),
    metaLateCount: timingRows.filter((r) => Number(r.timing.metaGapS) > 60).length,
  };

  const fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : "—");
  const lines = [
    "# 3B saat — çekim zamanı eşlemesi ↔ gerçek alım zamanları",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Ölçüm: ${new Date().toISOString()}`,
    `- Arşiv: **${summary.totalBins}** \`.bin\` · **${summary.withArrivals}** \`.arrivals.csv\` (%${(summary.withArrivals / Math.max(1, summary.totalBins) * 100).toFixed(0)})`,
    `- Ölçüme giren: ${summary.records} · zamanlaması ölçülen: ${summary.measuredTiming} · **sapması ölçülen: ${summary.measured}**`,
    `- İz türü: **${summary.positionTrackCount}** göreli yürüyüş izi · **${summary.records - summary.positionTrackCount}** tarama sırası · ölçülen x/y olan kayıt: **${summary.measuredPointsCount}**`,
    `- Satır modeli (ölçülen x/y olmayan kayıt): **${summary.rowModelCount}**`,
    "",
    "## Yöntem",
    "",
    "1. **Zamanlama** (nokta gerekmez): `startOffsetS = ilk alım − startedAt`,",
    "   `endOffsetS = stoppedAt − son alım`, `mtimeAfterLastS = dosya mtime − son alım`.",
    "2. **ÖNCE** (bugüne kadarki üretim): saat `mesafe oranı = kümülatif yol / toplam yol`.",
    "3. **SONRA** (üretim kuralı): ÖLÇÜLEN x/y yoksa saat `satır sırası = i/(n−1)`.",
    "   İz o zaman GÖRELİ yürüyüş izidir (`magneticTrack.ok` — panel onu \"manyetik konum (2B)\"",
    "   diye gösterir) ya da tarama sırası ızgarasıdır; ölçülen x/y varsa mesafe oranı",
    "   DEĞİŞMEDEN kalır. Her iki eksende",
    "   `hata = (zaman oranı − saat oranı) × saat süresi` (`errorSec > 0` → gerçek zaman saatten ileri).",
    "4. Noktalar üretim yolundan gelir: `.bin` → `pointsFromRecordingBase64` (kayıtlı eşleme);",
    "   alım eşlemesi satır sırasıdır (BLE: her bildirim ayrı `append` = bir satır).",
    "",
    "## 1) Zamanlama (tüm ölçülebilen kayıtlar)",
    "",
    "| kayıt | alım | süre (s) | kadans (Hz) | ilk alım − startedAt (s) | künye bitişi − son alım (s) | mtime − son alım (s) | bitiş kaynağı |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (!rec.timing?.ok) {
      lines.push(`| ${rec.name} | ${rec.arrivals ?? 0} | ölçülemedi: ${rec.timing?.reason ?? "—"} | — | — | — | — | — |`);
      continue;
    }
    const t = rec.timing;
    lines.push(
      `| ${rec.name} | ${t.arrivals} | ${fmt(t.spanS)} | ${fmt(t.cadenceHz)}`
      +     ` | ${fmt(t.startOffsetS)} | ${fmt(t.metaGapS)} | ${fmt(t.mtimeAfterLastS)} | ${t.stopSource} |`,
    );
  }
  lines.push(
    "",
    "## 2) Sapma — ÖNCE (saat: mesafe oranı)",
    "",
    "| kayıt | iz | ölçülen x/y | göreli nokta | alım | eşleşme | saat süresi (s) | medyan (mesafe) | medyan (satır) | p95 (mesafe) | maks (mesafe) |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    const m = rec.before;
    if (!m?.ok) {
      lines.push(`| ${rec.name} | ${rec.track} | ${rec.points} | ${rec.radarPoints} | ${m?.arrivals ?? 0} | ölçülemedi: ${m?.reason ?? "—"} | — | — | — | — | — |`);
      continue;
    }
    lines.push(
      `| ${rec.name} | ${rec.track} | ${rec.points} | ${rec.radarPoints} | ${m.arrivals}`
      + ` | ${m.aligned ? "birebir" : "orantılı"} | ${fmt(m.clockSpanS)}`
      + ` | ${fmt(m.medianAbsS)} | ${fmt(rec.index?.ok ? rec.index.medianAbsS : null)}`
      + ` | ${fmt(m.p95AbsS)} | ${fmt(m.maxAbsS)} |`,
    );
  }
  lines.push(
    "",
    "## 3) Sapma — SONRA (konum izi yoksa satır sırası)",
    "",
    "| kayıt | iz | model | alım | medyan | p95 | maks | Δ medyan (s) |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const rec of records) {
    const m = rec.after;
    if (!m?.ok) {
      lines.push(`| ${rec.name} | ${rec.track} | ${rec.model} | ${m?.arrivals ?? 0} | ölçülemedi: ${m?.reason ?? "—"} | — | — | — |`);
      continue;
    }
    const delta = rec.before?.ok ? m.medianAbsS - rec.before.medianAbsS : null;
    lines.push(
      `| ${rec.name} | ${rec.track} | ${m.model === "index" ? "satır" : "mesafe"} | ${m.arrivals}`
      + ` | ${fmt(m.medianAbsS)} | ${fmt(m.p95AbsS)} | ${fmt(m.maxAbsS)} | ${fmt(delta)} |`,
    );
  }
  lines.push(
    "",
    "## Toplam",
    "",
    `- **ÖNCE** (mesafe oranı): ölçülen **${summary.before.measured}/${summary.records}** · medyan |sapma| **${summary.before.medianAbsS ?? "—"} s** · en kötü p95 **${summary.before.worstP95S ?? "—"} s** · en kötü maks **${summary.before.worstMaxS ?? "—"} s**`,
    `- **SONRA** (satır modeli ${summary.rowModelCount} kayıtta): ölçülen **${summary.after.measured}/${summary.records}** · medyan **${summary.after.medianAbsS ?? "—"} s** · en kötü p95 **${summary.after.worstP95S ?? "—"} s** · en kötü maks **${summary.after.worstMaxS ?? "—"} s**`,
    `- **Konum izi olan ${summary.groups.konum.records} kayıt**: mesafe medyan **${summary.groups.konum.before.medianAbsS ?? "—"} s** · satır medyan **${summary.groups.konum.index.medianAbsS ?? "—"} s** · en kötü p95 mesafe **${summary.groups.konum.before.worstP95S ?? "—"}** / satır **${summary.groups.konum.index.worstP95S ?? "—"}** · en kötü maks mesafe **${summary.groups.konum.before.worstMaxS ?? "—"}** / satır **${summary.groups.konum.index.worstMaxS ?? "—"}**`,
    `- **Tarama sırası ${summary.groups.tarama.records} kayıt**: mesafe medyan **${summary.groups.tarama.before.medianAbsS ?? "—"} s** · satır medyan **${summary.groups.tarama.index.medianAbsS ?? "—"} s** · en kötü p95 mesafe **${summary.groups.tarama.before.worstP95S ?? "—"}** / satır **${summary.groups.tarama.index.worstP95S ?? "—"}** · en kötü maks mesafe **${summary.groups.tarama.before.worstMaxS ?? "—"}** / satır **${summary.groups.tarama.index.worstMaxS ?? "—"}**`,
    `- **Başlangıç ofseti** (ilk alım − startedAt): medyan **${summary.medianStartOffsetS ?? "—"} s**`,
    `- **mtime − son alım**: medyan **${summary.medianMtimeGapS ?? "—"} s**`,
    `- **Künye bitişi son alımdan >60 s sonra**: **${summary.metaLateCount}/${summary.measuredTiming}** (künye bitişi saat için kullanılmaz)`,
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- `arrived_ms` BİLGİSAYARIN ALIM anıdır; cihazın örnekleme anı ve BLE yığınının gecikmesi/batch'lemesi veride YOK.",
    "  Bu yüzden MUTLAK çekim anı doğrulanamaz; ölçülen şey GÖRELİ zaman ekseni ile saat ekseninin uyuşmasıdır.",
    "- **İZ ÜÇ TÜRLÜ**: (a) ölçülen x/y (`points`), (b) göreli yürüyüş izi (`magneticTrack.ok` — adım × varsayım,",
    "  panel \"manyetik konum (2B)\"), (c) tarama sırası ızgarası (hücre konum değil, sıra numarası).",
    "  Saat yalnız (a)'da mesafe oranıyla akar; (b) ve (c)'de satır sırası.",
    "- Tarama sırası ızgarası satırda TEKDÜZEdir: (c)'de iki eksen birebir aynı sonucu verir.",
    "- Hiç iz yoksa saat ilerlemez ve o kayıt \"ölçülemedi\" satırıdır — \"sapma 0\" DEĞİLDİR.",
    "- **Satır sırası zaman damgası DEĞİLDİR**: sabit kadans varsayar; alım aralıkları düzensizse artık oradan gelir.",
    "  Nokta sayısı alım sayısına eşit değilse satır modeli de indeks ölçeklemesidir (yine de mesafe oranından bağımsızdır).",
    "- Seri taşımada parça = okuma tamponu (birden çok satır) olabilir; o kayıtlarda eşleşme \"orantılı\"dır ve çözünürlük daha kabadır.",
    "- Sapma sayısı eşik/hassasiyet DEĞİLDİR; rapor hangi eksenin hangi kayıtta ne verdiğini yazar.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "saat-alim-sapmasi.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, summary, records, reportPath, dir };
}

/** Kayıt künyesinden epoch ms (yoksa null) — panelin okuduğu alanların aynısı. */
function readMeta(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file.replace(/\.bin$/i, ".meta.json"), "utf8"));
    const ms = (value) => {
      const parsed = Date.parse(String(value ?? ""));
      return Number.isFinite(parsed) ? parsed : null;
    };
    return { startMs: ms(raw?.startedAt), stopMs: ms(raw?.stoppedAt) };
  } catch {
    return { startMs: null, stopMs: null };
  }
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/kayit-analizi/saat-alim-sapmasi.md",
];
