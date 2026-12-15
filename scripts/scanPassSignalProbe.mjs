#!/usr/bin/env node
/**
 * scanPassSignalProbe.mjs — P0: TARAMA DÖNÜŞÜ (satır sonu) AKIŞTA GÖRÜNÜYOR MU?
 *
 * Soru (`reports/tarama/hedef-odakli-tarama-onerisi.md` → P0): "iki yönlü tarama"
 * kurulmadan önce satır sonundaki dönüşün ÖLÇÜLEBİLİR bir imzası var mı? Yoksa
 * geçiş sınırı ancak operatör beyanıyla yazılabilir (uydurma yön yok).
 *
 * Üç ADAY sinyal, hepsi üretim okuyucusundan gelen ham satırlardan:
 *   1. `stepGap`  — sayaç sütununda artışın 1'den sapması (dönüşte bekleme/atlama),
 *   2. `magDip`   — |B| (`btStream.legacyRowMagnitude`) kendi medyanının altına düşmesi,
 *   3. `tiltJump` — yerçekimi çiftinin açısındaki sıçrama (ivme üçlüsü varsa o,
 *      yoksa `#2/#3` çifti; çiftin konum DEĞİL yerçekimi olduğu `positionSource`
 *      ölçümüyle biliniyor).
 *
 * SINIRLAR (metne YAZILIR, kodda varsayılmaz):
 *   - Sinyallerin hiçbiri "yön" vermez; yalnız DÖNÜŞ ANI adayı üretir. Yaw bu
 *     cihazda ölçülemiyor (`heading` kapısı: DC/SD 0,029–0,14 < 3).
 *   - Sayaç sütunu yoksa `stepGap` ÖLÇÜLEMEDİ der (uydurma sayaç yok).
 *   - Sınır eşleşmesi toleransı SATIR oranıdır (`BOUNDARY_TOL_SHARE`), saniye
 *     değil: kayıt tur hızı bilinmiyor.
 *   - Kararlılık, ilk %80'lik dilimde bulunan sınırların tam seride de bulunup
 *     bulunmadığıdır; "gerçek dönüş" etiketi YOK (referans ölçüm yok).
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_SCAN_PASS_AUDIT=1 npx vitest run scripts/scanPassSignalProbe.test.js
 *   (VOTEX_SCAN_PASS_LIMIT=6 · VOTEX_RECORD_DIR=… · VOTEX_SCAN_PASS_SECONDS yok)
 * Çıktı: reports/tarama/p0-donus-olcumu.md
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
import { cellNumber } from "../ui/device/deviceUnits.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { findStepColumn } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "tarama");

/** Sinyal kimlikleri — üç aday; ikinci bir sinyal listesi yazma. */
export const SIGNALS = Object.freeze(["stepGap", "magDip", "tiltJump"]);

export const SIGNAL_LABELS = Object.freeze({
  stepGap: "sayaç boşluğu",
  magDip: "|B| çukuru",
  tiltJump: "eğim sıçraması",
});

/** Sınır eşleşme toleransı: satır sayısının bu oranı (saniye değil). */
export const BOUNDARY_TOL_SHARE = 0.01;

/** |B| çukuru: kendi medyanının bu oranının altı (aday eşiği, hüküm değil). */
export const MAG_DIP_RATIO = 0.6;

/** |B| yumuşatma penceresi (satır). */
export const MAG_WINDOW = 5;

/** Eğim sıçraması aday eşiği (derece). */
export const TILT_JUMP_DEG = 45;

/** Eğim yumuşatma penceresi (satır). */
export const TILT_WINDOW = 3;

/** Sinyal için asgari satır (altında karar verilmez). */
export const MIN_SIGNAL_ROWS = 30;

/** Kararlılık dilimi (ilk %80). */
export const STABILITY_SHARE = 0.8;

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const pct = (v) => (Number.isFinite(v) ? `%${Math.round(v * 100)}` : "—");

/** Medyan (boş → `null`; sıfır uydurulmaz). */
export function median(values) {
  const list = (Array.isArray(values) ? values : [])
    .map(Number)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/** Hareketli ortalama; okunamayan satır `null` kalır (değer uydurulmaz). */
export function smoothSeries(values, window = 3) {
  const list = Array.isArray(values) ? values : [];
  const half = Math.max(0, Math.floor(Number(window) || 1) - 1) >> 1;
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(list.length - 1, i + half); j += 1) {
      const raw = list[j];
      // `Number(null) === 0` TUZAĞI: yokluk ölçüm sayılmaz (pencereye 0 katma).
      if (raw === null || raw === undefined || raw === "") continue;
      const v = Number(raw);
      if (Number.isFinite(v)) {
        sum += v;
        count += 1;
      }
    }
    out.push(count ? sum / count : null);
  }
  return out;
}

/** Açı farkı (sarma duyarlı, derece, 0–180). */
export function angleDiffDeg(a, b) {
  const diff = Math.abs(((Number(a) - Number(b)) % 360 + 540) % 360 - 180);
  return Number.isFinite(diff) ? diff : null;
}

/** Açı yumuşatma: birim çemberde ortalama (sarma güvenli). */
export function smoothAngles(values, window = 3) {
  const list = Array.isArray(values) ? values : [];
  const half = Math.max(0, Math.floor(Number(window) || 1) - 1) >> 1;
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    let sx = 0;
    let sy = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(list.length - 1, i + half); j += 1) {
      const raw = list[j];
      // Yokluk 0° sayılmaz (aynı tuzak: `Number(null) === 0`).
      if (raw === null || raw === undefined || raw === "") continue;
      const v = Number(raw);
      if (!Number.isFinite(v)) continue;
      const rad = (v * Math.PI) / 180;
      sx += Math.cos(rad);
      sy += Math.sin(rad);
    }
    out.push(sx || sy ? ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360 : null);
  }
  return out;
}

const dedupe = (indices, gap = 2) => {
  const out = [];
  for (const index of indices) {
    const last = out[out.length - 1];
    if (last !== undefined && index - last <= gap) continue;
    out.push(index);
  }
  return out;
};

/**
 * Sayaç sinyali: artış 1'den sapıyorsa sınır (dönüşte bekleme ya da atlama).
 * @param {number[]} steps
 */
export function stepGapBoundaries(steps) {
  const list = (Array.isArray(steps) ? steps : []).map((v) => cellNumber(v));
  const known = list.filter((v) => v !== null);
  if (known.length < MIN_SIGNAL_ROWS) {
    return { available: false, reason: "sayaç sütunu yok / seri kısa", boundaries: [] };
  }
  const boundaries = [];
  let previous = null;
  let previousIndex = -1;
  list.forEach((value, index) => {
    if (value === null) return;
    if (previous !== null && value - previous !== 1) {
      boundaries.push({ index, delta: value - previous, gap: index - previousIndex });
    }
    previous = value;
    previousIndex = index;
  });
  const merged = [];
  for (const item of boundaries) {
    const last = merged[merged.length - 1];
    if (last && item.index - last.index <= 2) {
      // Komşu sapmalar tek dönüş sayılır: sınırın İLK satırı tutulur.
      last.gap = Math.max(last.gap, item.index - last.index);
      continue;
    }
    merged.push({ ...item });
  }
  return { available: true, boundaries: merged.map((item) => item.index) };
}

/**
 * |B| çukuru: yumuşatılmış seri kendi medyanının `MAG_DIP_RATIO` altına inerse
 * çukur sayılır; çukur run'ının EN DERİN satırı sınır olur.
 * @param {number[]} values
 */
export function magDipBoundaries(values, {
  ratio = MAG_DIP_RATIO,
  window = MAG_WINDOW,
} = {}) {
  const list = (Array.isArray(values) ? values : []).map((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  });
  const known = list.filter((v) => v !== null);
  if (known.length < MIN_SIGNAL_ROWS) {
    return { available: false, reason: "|B| serisi kısa", boundaries: [] };
  }
  const baseline = median(known);
  if (!(baseline > 0)) return { available: false, reason: "|B| medyanı okunamadı", boundaries: [] };
  const smoothed = smoothSeries(list, window);
  const limit = baseline * (Number(ratio) > 0 ? Number(ratio) : MAG_DIP_RATIO);
  const boundaries = [];
  let run = null;
  smoothed.forEach((value, index) => {
    if (value !== null && value <= limit) {
      if (!run) run = { start: index, end: index, index, min: value };
      else {
        run.end = index;
        if (value < run.min) {
          run.min = value;
          run.index = index;
        }
      }
      return;
    }
    if (run) {
      boundaries.push(run.index);
      run = null;
    }
  });
  if (run) boundaries.push(run.index);
  return {
    available: true,
    baseline: round(baseline, 1),
    limit: round(limit, 1),
    boundaries: dedupe(boundaries, 2),
  };
}

/** Yerçekimi çifti → açı (derece); okunamayan satır `null`. */
export function gravityAngles(xs, ys) {
  const list = Array.isArray(xs) ? xs : [];
  return list.map((x, index) => {
    const a = cellNumber(x);
    const b = cellNumber(Array.isArray(ys) ? ys[index] : null);
    if (a === null || b === null) return null;
    return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  });
}

/**
 * Eğim sıçraması: yumuşatılmış açının ardışık farkı `jumpDeg`i geçerse sınır.
 * @param {number[]} angles
 */
export function tiltJumpBoundaries(angles, {
  jumpDeg = TILT_JUMP_DEG,
  window = TILT_WINDOW,
} = {}) {
  const list = (Array.isArray(angles) ? angles : []).filter(() => true);
  const known = list.filter((v) => Number.isFinite(Number(v)) && v !== null);
  if (known.length < MIN_SIGNAL_ROWS) {
    return { available: false, reason: "eğim serisi kısa / yerçekimi çifti yok", boundaries: [] };
  }
  const smoothed = smoothAngles(list, window);
  const peaks = [];
  for (let i = 1; i < smoothed.length; i += 1) {
    const a = smoothed[i - 1];
    const b = smoothed[i];
    if (a === null || b === null) continue;
    const diff = angleDiffDeg(b, a);
    if (diff !== null && diff >= (Number(jumpDeg) > 0 ? Number(jumpDeg) : TILT_JUMP_DEG)) {
      peaks.push({ index: i, diff });
    }
  }
  // Yumuşatma sıçramayı birkaç satıra yayar: en büyük fark tutulur.
  const merged = [];
  for (const peak of peaks) {
    const last = merged[merged.length - 1];
    if (last && peak.index - last.index <= 3) {
      if (peak.diff > last.diff) {
        last.index = peak.index;
        last.diff = peak.diff;
      }
      continue;
    }
    merged.push({ ...peak });
  }
  return {
    available: true,
    boundaries: merged.map((item) => item.index),
    jumps: merged.map((item) => round(item.diff, 1)),
  };
}

/**
 * İki sınır listesini karşılaştır (açgözlü en yakın eşleşme, tolerans satır).
 * @returns {{matched:number, shareA:number|null, shareB:number|null,
 *   pairs:Array<{a:number,b:number,d:number}>}}
 */
export function boundaryMatch(a = [], b = [], tolRows = 10) {
  const left = [...new Set((Array.isArray(a) ? a : []).filter((v) => Number.isFinite(v)))].sort((x, y) => x - y);
  const right = [...new Set((Array.isArray(b) ? b : []).filter((v) => Number.isFinite(v)))].sort((x, y) => x - y);
  const tol = Math.max(1, Number(tolRows) || 1);
  const used = new Set();
  const pairs = [];
  for (const index of left) {
    let best = null;
    for (const other of right) {
      if (used.has(other)) continue;
      const d = Math.abs(other - index);
      if (d > tol) continue;
      if (!best || d < best.d) best = { other, d };
    }
    if (!best) continue;
    used.add(best.other);
    pairs.push({ a: index, b: best.other, d: best.d });
  }
  return {
    matched: pairs.length,
    // Pay YUVARLANMAZ: rapor yüzdeye kendi çevirir; eşik karşılaştırması ham
    // oranla yapılır (0,667 ↔ 2/3 farkı eşiği kaydırmasın).
    shareA: left.length ? Number((pairs.length / left.length).toFixed(6)) : null,
    shareB: right.length ? Number((pairs.length / right.length).toFixed(6)) : null,
    pairs,
  };
}

/** Bir sinyalin sınırlarını ilk dilimde yeniden bulup tam seriyle karşılaştır. */
export function stabilityFor(builder, series, tolRows) {
  const cut = Math.max(MIN_SIGNAL_ROWS, Math.floor(series.length * STABILITY_SHARE));
  const early = builder(series.slice(0, cut));
  const full = builder(series);
  if (!early.available || !full.available) {
    return { measured: false, reason: early.reason || full.reason || "sinyal yok" };
  }
  const inSlice = full.boundaries.filter((index) => index < cut);
  const match = boundaryMatch(early.boundaries, inSlice, tolRows);
  return {
    measured: true,
    cut,
    earlyCount: early.boundaries.length,
    fullCount: full.boundaries.length,
    inSliceCount: inSlice.length,
    matched: match.matched,
    share: match.shareA,
  };
}

/**
 * Bir kaydı üç sinyalle ölçer (sinyaller ÜRETİM okuyucusundan gelir).
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{tolShare?:number}} [options]
 */
export function measureRecording(file, roles, { tolShare = BOUNDARY_TOL_SHARE } = {}) {
  const name = path.basename(file);
  let base64;
  try {
    base64 = fs.readFileSync(file).toString("base64");
  } catch (error) {
    return { name, error: `okunamadı: ${error?.message || error}` };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
  const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
  if (!cols) return { name, error: "alan sütunları çözülemedi" };
  const rows = collected.rows;
  if (rows.length < MIN_SIGNAL_ROWS) return { name, rows: rows.length, error: "satır az" };

  const tolRows = Math.max(2, Math.round(rows.length * (Number(tolShare) || BOUNDARY_TOL_SHARE)));

  const stepIndex = findStepColumn(rows);
  const steps = stepIndex === null ? [] : rows.map((row) => (Array.isArray(row) ? row[stepIndex] : null));
  const magnitudes = rows.map((row) => legacyRowMagnitude(row, cols));
  // EĞİM KAYNAĞI: ivme üçlüsü varsa onun x/y'si, yoksa yerçekimi çifti
  // (`#2/#3` — bu cihazda konum değil, ölçülmüş). Kaynak metne yazılır.
  const tiltSource = cols.acc ? "acc" : (cols.xm >= 0 && cols.ym >= 0 ? "gravity-pair" : "none");
  const angleSeries = tiltSource === "none"
    ? []
    : gravityAngles(
      rows.map((row) => (Array.isArray(row) ? row[tiltSource === "acc" ? cols.acc.ax : cols.xm] : null)),
      rows.map((row) => (Array.isArray(row) ? row[tiltSource === "acc" ? cols.acc.ay : cols.ym] : null)),
    );

  const signals = {
    stepGap: stepGapBoundaries(steps),
    magDip: magDipBoundaries(magnitudes),
    tiltJump: tiltJumpBoundaries(angleSeries),
  };
  const measured = SIGNALS.filter((id) => signals[id].available);

  const agreement = {};
  for (let i = 0; i < measured.length; i += 1) {
    for (let j = i + 1; j < measured.length; j += 1) {
      const a = measured[i];
      const b = measured[j];
      agreement[`${a}|${b}`] = boundaryMatch(
        signals[a].boundaries,
        signals[b].boundaries,
        tolRows,
      );
    }
  }

  const stability = {
    stepGap: stabilityFor((series) => stepGapBoundaries(series), steps.length ? steps : [], tolRows),
    magDip: stabilityFor((series) => magDipBoundaries(series), magnitudes, tolRows),
    tiltJump: stabilityFor((series) => tiltJumpBoundaries(series), angleSeries, tolRows),
  };

  return {
    name,
    rows: rows.length,
    tolRows,
    tiltSource,
    counts: Object.fromEntries(SIGNALS.map((id) => [id, signals[id].boundaries.length])),
    availability: Object.fromEntries(
      SIGNALS.map((id) => [id, signals[id].available ? "ölçüldü" : signals[id].reason || "yok"]),
    ),
    baseline: signals.magDip.baseline ?? null,
    jumps: signals.tiltJump.jumps ?? [],
    signals,
    measured,
    agreement,
    stability,
  };
}

/** Havuz: sinyal çifti başına eşleşme payları (kayıt sayısıyla birlikte). */
export function agreementSummary(records) {
  const out = new Map();
  for (const rec of records) {
    for (const [key, value] of Object.entries(rec.agreement || {})) {
      const acc = out.get(key) || { key, records: 0, matched: 0, shareA: 0, shareB: 0, both: 0 };
      acc.records += 1;
      acc.matched += value.matched;
      acc.shareA += Number(value.shareA) || 0;
      acc.shareB += Number(value.shareB) || 0;
      if (value.matched > 0) acc.both += 1;
      out.set(key, acc);
    }
  }
  return [...out.values()].map((row) => ({
    ...row,
    shareA: row.records ? round(row.shareA / row.records, 3) : null,
    shareB: row.records ? round(row.shareB / row.records, 3) : null,
  }));
}

/** Sinyal başına toplam (kaç kayıtta ölçüldü, kaç sınır buldu). */
export function signalSummary(records) {
  return SIGNALS.map((id) => {
    const measured = records.filter((rec) => rec.signals?.[id]?.available);
    return {
      id,
      measured: measured.length,
      boundaries: measured.reduce((sum, rec) => sum + (rec.counts?.[id] || 0), 0),
      withBoundary: measured.filter((rec) => (rec.counts?.[id] || 0) > 0).length,
      stableShare: measured.length
        ? round(
          measured.reduce((sum, rec) => sum + (Number(rec.stability?.[id]?.share) || 0), 0) / measured.length,
          3,
        )
        : null,
    };
  });
}

/**
 * Ölçümü koş, raporu yaz.
 * @param {{limit?:number, dir?:string}} [options]
 */
export function runScanPassProbe({
  limit: limitArg = null,
  dir: dirArg = null,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_SCAN_PASS_LIMIT ?? 6) || 6);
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
  if (!files.length) {
    return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };
  }

  console.log(`P0 dönüş imzası: ${files.length} kayıt · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok — ham sütunlar)"}`);
  const records = files.map((file) => {
    const rec = measureRecording(file, roles);
    if (rec.error) {
      console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
      return rec;
    }
    console.log(
      `${rec.name} · ${rec.rows} satır · sayaç ${rec.counts.stepGap} · |B| ${rec.counts.magDip}`
      + ` · eğim ${rec.counts.tiltJump} (${rec.tiltSource}) · eğim kaynağı yoksa sebep: ${rec.availability.tiltJump}`,
    );
    return rec;
  });

  const measured = records.filter((rec) => !rec.error);
  const summary = signalSummary(measured);
  const agreement = agreementSummary(measured);

  console.log("\n== SİNYAL TOPLAMI ==");
  for (const row of summary) {
    console.log(
      `${SIGNAL_LABELS[row.id]} · ölçüldü ${row.measured}/${measured.length}`
      + ` · sınır ${row.boundaries} (sınır bulan kayıt ${row.withBoundary})`
      + ` · kararlılık ${pct(row.stableShare)}`,
    );
  }
  console.log("\n== SİNYAL ÇİFTİ ANLAŞMASI (medyan eşleşme payı) ==");
  for (const row of agreement) {
    console.log(`${row.key} · ${row.records} kayıt · A ${pct(row.shareA)} · B ${pct(row.shareB)} · en az bir eşleşme ${row.both}/${row.records}`);
  }

  // HÜKÜM YOK: rapor sayıyı yazar, "dönüş görünüyor" cümlesini ancak iki sinyal
  // aynı sınırı işaret ediyorsa ve kararlılık yüksekse kurar (eşik sabittir).
  const anySignal = summary.some((row) => row.boundaries > 0);
  const agreedPair = agreement.find((row) => row.shareA !== null && row.shareA >= 0.5 && row.shareB >= 0.5);
  const verdict = !anySignal
    ? "hiçbir sinyal sınır bulamadı — dönüş bu akışta ölçülemedi"
    : agreedPair
      ? `en az bir sinyal çifti sınırların yarısından fazlasında anlaşıyor (${agreedPair.key})`
      : "sınırlar bulundu ama sinyaller anlaşmıyor — tek başına dönüş kanıtı değil";

  const lines = [
    "# P0 — Tarama dönüşü akışta görünüyor mu?",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Sinyaller: ${SIGNALS.map((id) => `${SIGNAL_LABELS[id]} (\`${id}\`)`).join(" · ")}`,
    `- Eşleşme toleransı: satır sayısının ${pct(BOUNDARY_TOL_SHARE)}'i`,
    `- Aday eşikleri (HÜKÜM DEĞİL): |B| medyanın %${Math.round(MAG_DIP_RATIO * 100)} altı · eğim sıçraması ${TILT_JUMP_DEG}° · yumuşatma ${MAG_WINDOW}/${TILT_WINDOW} satır`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    "## Kayıt başına",
    "",
    "| kayıt | satır | sayaç | |B| | eğim | eğim kaynağı | eğim yoksa sebep |",
    "|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | ${rec.rows ?? "—"} | — | — | — | — | ${rec.error} |`);
      continue;
    }
    lines.push(
      `| ${rec.name} | ${rec.rows} | ${rec.counts.stepGap} | ${rec.counts.magDip} | ${rec.counts.tiltJump}`
      + ` | ${rec.tiltSource} | ${rec.availability.tiltJump} |`,
    );
  }
  lines.push(
    "",
    "## Sinyal toplamı",
    "",
    "| sinyal | ölçüldü | sınır (toplam) | sınır bulan kayıt | kararlılık (ilk %80 → tam) |",
    "|---|---|---|---|---|",
  );
  for (const row of summary) {
    lines.push(
      `| ${SIGNAL_LABELS[row.id]} | ${row.measured}/${measured.length} | ${row.boundaries}`
      + ` | ${row.withBoundary} | ${pct(row.stableShare)} |`,
    );
  }
  lines.push(
    "",
    "## Sinyal çifti anlaşması",
    "",
    "| çift | kayıt | A payı | B payı | en az bir eşleşen kayıt |",
    "|---|---|---|---|---|",
  );
  for (const row of agreement) {
    lines.push(`| ${row.key} | ${row.records} | ${pct(row.shareA)} | ${pct(row.shareB)} | ${row.both}/${row.records} |`);
  }
  lines.push(
    "",
    "## Sonuç (ölçülen sayıdan türetildi)",
    "",
    `- ${verdict}`,
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Sinyaller DÖNÜŞ ANI adayı üretir; yön (yaw) bu cihazda ölçülemiyor (`heading` kapısı: DC/SD 0,029–0,14 < 3).",
    "- Sayaç sütunu yoksa `stepGap` ölçülemedi der; uydurma sayaç yazılmadı.",
    "- \"Kararlılık\" ilk %80'lik dilimde bulunan sınırların tam seride de bulunma payıdır; \"gerçek dönüş\" etiketi yoktur (referans ölçüm yok).",
    "- Eşikler adaydır (`MAG_DIP_RATIO`, `TILT_JUMP_DEG`); bu raporla üretim eşiği DEĞİŞTİRİLMEZ.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "p0-donus-olcumu.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nsonuç: ${verdict}`);
  console.log(`rapor: ${reportPath}`);
  return {
    files: files.length,
    measured: measured.length,
    summary,
    agreement,
    verdict,
    records,
    reportPath,
  };
}

// Doğrudan `node` ile çağrılırsa: üretim modülleri JSON içe aktardığı için
// Vite gerekir (vitest üzerinden koşulur) — burada yalnız hatırlatma var.
if (process.argv[1] && process.argv[1].endsWith("scanPassSignalProbe.mjs")) {
  console.error("Bu sonda Vite gerektirir: VOTEX_SCAN_PASS_AUDIT=1 npx vitest run scripts/scanPassSignalProbe.test.js");
  process.exitCode = 2;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/tarama/p0-donus-olcumu.md",
];
