#!/usr/bin/env node
/**
 * tiltRangeProbe.mjs — "EĞİM AÇISINDAN HEDEF MENZİLİ" KURULABİLİR Mİ? ÖLÇ.
 *
 * Soru (operatör): "sensörün yere açısını değerlerden görebiliyor, bu açı ile
 * hedefe olan konum hesaplanabilir". Bu sonda YALNIZ ÖLÇER: üretim davranışı,
 * eşik, sıcak/soğuk kuralı ya da menzil metni DEĞİŞMEZ. Amaç, aday modelin
 * hangi ölçümleri istediğini ve mevcut kayıtların onları taşıyıp taşımadığını
 * sayıyla göstermek.
 *
 * ADAY MODEL (tek tane; başka bir menzil/açı hesabı yazılmadı):
 *
 *   d = Δh · tan α        α = eğim (yerçekiminden), Δh = hedefin sensörün
 *                           ALTINDAKİ dikey uzaklığı (sensör yüksekliği +
 *                           hedef derinliği)
 *
 * Gerekçe: sensörün z ekseni hedefe doğrultulduğunda huzme yerçekiminden α
 * kadar sapar; huzme üzerindeki hedefin dikey düşümü Δh ise yatay menzil
 * d = Δh·tan α olur. Ters yön de aynı denklemdir (range → gereken Δh).
 *
 * EĞİM KAYNAĞI TEK: `src-tauri/src/mag_signal.rs` `Tilt::from_accel`
 * (`tilt_rad = acos(uz)`, sütun 1-3 = yerçekimi üçlüsü) ve panelin okuduğu
 * `probeOrientationNow().pitchDeg` AYNI açıdır (atan2(hypot(gx,gy), gz) =
 * acos(uz) — birim vektörde özdeş). Sonda bu formülü yalnız OKUR; ikinci bir
 * açı kuralı, kalibrasyon ya da ofset eklemez.
 *
 * NEDEN ÜRETİME ALINMADI (sondanın ölçtüğü):
 *  - Δh ÖLÇÜLMÜYOR: sensörün yerden yüksekliği hiçbir yerde ölçülmez; hedef
 *    derinliği manyetik modelden gelir (m yalnız konum kanalı metreyse).
 *  - "Huzme hedefe doğrultuldu" varsayımı ölçülmüyor (operatör niyeti veride yok).
 *  - Hedef menzili REFERANSI yalnız kaydın yanındaki etiket `.json`unda; etiketsiz
 *    kayıtta mutlak hata ölçülemez (sonda "etiket yok" yazar, sayı uydurmaz).
 *  - Ölçülen eğim gürültüsü, tan() nedeniyle hatayı sinyalin kendisinden büyük
 *    yapar (aşağıdaki duyarlılık tablosu: σd/d = σα / (sinα·cosα)).
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_TILT_RANGE_AUDIT=1 npx vitest run scripts/tiltRangeProbe.test.js
 *   (isteğe bağlı: VOTEX_TILT_RANGE_LIMIT=12 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/egim-menzil.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows } from "../ui/device/btStream.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

/** Sütun sözleşmesi: 1-3 yerçekimi (magSignal.js başlığındaki 12 kanal). */
export const GRAVITY_COLUMNS = Object.freeze(["#1", "#2", "#3"]);

/** Yerçekimi kapısı — Rust `DEFAULT_ACCEL_TOLERANCE_RATIO` (mag_signal.rs:62). */
export const ACCEL_TOLERANCE_RATIO = 0.15;

/** Kanıt için asgari örnek: birkaç satırdan yayılım okunmaz. */
export const TILT_MIN_SAMPLES = 12;

/** tan() patlaması: bu açının üstünde menzil yazılmaz (α → 90° ⇒ d → ∞). */
export const TILT_MAX_DEG = 85;

/** Duyarlılık tablosunda süpürülen eğimler (yalnız rapor; üretim eşiği değil). */
export const TILT_SWEEP_DEG = Object.freeze([15, 30, 45, 60, 75]);

const DEG = 180 / Math.PI;
const round = (value, digits = 3) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const fmt = (value, digits = 1) => (Number.isFinite(value) ? String(Number(value.toFixed(digits))).replace(".", ",") : "—");
const pctText = (value) => (Number.isFinite(value) ? `%${Math.round(value * 100)}` : "—");
/** Küçük oranlar için ondalıklı yüzde (0,8 → "%0,8"). */
const pct1 = (value) => (Number.isFinite(value) ? `%${(value * 100).toFixed(1).replace(".", ",")}` : "—");
const rad = (deg) => (deg * Math.PI) / 180;

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Yüzdelik (doğrusal ara değer); boşta `null`. */
export function percentile(values, p) {
  const list = (Array.isArray(values) ? values : []).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const q = Math.min(1, Math.max(0, Number(p)));
  const pos = (list.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return list[lo] + (list[hi] - list[lo]) * (pos - lo);
}

/**
 * EĞİM (derece): yerçekimi üçlüsünün cihaz z ekseninden sapması.
 *
 * `acos(uz)` = `atan2(hypot(gx,gy), gz)` — Rust `Tilt::from_accel` ile aynı açı
 * (mag_signal.rs:315). Sıfır/bozuk üçlü `null` (0° UYDURULMAZ).
 *
 * @param {number[]|null} acc
 * @returns {number|null}
 */
export function tiltDegFromAccel(acc) {
  if (!Array.isArray(acc) || acc.length !== 3) return null;
  const [x, y, z] = acc.map(num);
  if (x === null || y === null || z === null) return null;
  const g = Math.hypot(x, y, z);
  if (!(g > 0)) return null;
  // Negatif z'de (cihaz ters) acos 90°'yi aşar; açı yine tanımlıdır.
  return round(Math.acos(Math.min(1, Math.max(-1, z / g))) * DEG, 2);
}

/** Yerçekimi büyüklüğü (kapı için) — ölçülemiyorsa `null`. */
export function gravityMagnitude(acc) {
  if (!Array.isArray(acc) || acc.length !== 3) return null;
  const values = acc.map(num);
  return values.some((v) => v === null) ? null : round(Math.hypot(...values), 1);
}

/**
 * ADAY MODEL: yatay menzil `d = Δh · tan α`.
 * @param {{tiltDeg?:number|null, dropM?:number|null, maxDeg?:number}} [input]
 * @returns {number|null} metre ya da model tanımsızsa `null`
 */
export function tiltRangeM({ tiltDeg = null, dropM = null, maxDeg = TILT_MAX_DEG } = {}) {
  const a = num(tiltDeg);
  const h = num(dropM);
  if (a === null || h === null) return null;
  if (!(h > 0)) return null;
  if (a <= 0) return 0; // huzme düşey: yatay bileşen yok
  if (a > Math.min(90, num(maxDeg) ?? TILT_MAX_DEG)) return null;
  return round(h * Math.tan(rad(a)), 3);
}

/** Aynı denklemin tersi: verilen menzil için GEREKEN dikey baz. */
export function dropForRangeM({ rangeM = null, tiltDeg = null, maxDeg = TILT_MAX_DEG } = {}) {
  const d = num(rangeM);
  const a = num(tiltDeg);
  if (d === null || a === null || !(d > 0)) return null;
  if (a <= 0) return null;
  if (a > Math.min(90, num(maxDeg) ?? TILT_MAX_DEG)) return null;
  return round(d / Math.tan(rad(a)), 3);
}

/**
 * Açı hatasının menzile göre ÇOĞALTICI hatası: `σd/d = σα / (sinα·cosα)`.
 * Radyan cinsinden; α → 0 ya da 90°'de patlar (tan'ın türevi).
 *
 * @param {{tiltDeg?:number|null, tiltSigmaDeg?:number|null}} [input]
 * @returns {number|null} bağıl hata (0,5 = %50)
 */
export function tiltRangeRelativeError({ tiltDeg = null, tiltSigmaDeg = null } = {}) {
  const a = num(tiltDeg);
  const sigma = num(tiltSigmaDeg);
  if (a === null || sigma === null || !(sigma >= 0)) return null;
  if (!(a > 0) || a >= 90) return null;
  const denom = Math.sin(rad(a)) * Math.cos(rad(a));
  if (!(Math.abs(denom) > 1e-9)) return null;
  return round(rad(sigma) / Math.abs(denom), 4);
}

/**
 * Eğim ölçümünün özeti (saf): ölçülemeyen alan `null` döner, sıfır yazılmaz.
 *
 * `gateShare`: |‖g‖ − medyan| ≤ %15 olan satır oranı — Rust'ın ivme kapısı
 * düşseydi eğim "ölçülmedi" olurdu; kaydın ne kadarında eğim geçerli?
 *
 * @param {Array<{tiltDeg:number|null, magnitude:number|null}>} samples
 */
export function summariseTilt(samples) {
  const list = Array.isArray(samples) ? samples : [];
  const tilts = list.map((s) => num(s?.tiltDeg)).filter((v) => v !== null);
  const mags = list.map((s) => num(s?.magnitude)).filter((v) => v !== null);
  const magMedian = percentile(mags, 0.5);
  const gate = mags.map((m) => Math.abs(m - magMedian) <= ACCEL_TOLERANCE_RATIO * magMedian);
  const deltas = [];
  for (let i = 1; i < tilts.length; i += 1) deltas.push(Math.abs(tilts[i] - tilts[i - 1]));
  const p10 = percentile(tilts, 0.1);
  const p90 = percentile(tilts, 0.9);
  const median = percentile(tilts, 0.5);
  return {
    tiltPoints: tilts.length,
    magnitudeMedian: magMedian,
    gateShare: mags.length ? round(gate.filter(Boolean).length / mags.length, 3) : null,
    medianDeg: median,
    p10Deg: p10,
    p90Deg: p90,
    spreadDeg: p10 !== null && p90 !== null ? round(p90 - p10, 2) : null,
    // Örnek-örnek gürültü: ardışık iki eğim arasındaki farkın medyanı.
    stepSigmaDeg: deltas.length ? percentile(deltas, 0.5) : null,
  };
}

/** Kayıt → satırlar (12 sütun sözleşmesi; eksikse `error`). */
export function gravitySamplesOf(file) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const collected = collectLegacyRows(assembler.values());
  const names = (collected.columns || []).map((c) => String(c));
  const [ix, iy, iz] = GRAVITY_COLUMNS.map((name) => names.indexOf(name));
  if (ix < 0 || iy < 0 || iz < 0) {
    return { name: path.basename(file), error: "yerçekimi üçlüsü yok (#1/#2/#3 sütunu)", rows: 0, samples: [] };
  }
  const samples = [];
  for (const row of collected.rows || []) {
    if (!Array.isArray(row)) continue;
    const acc = [num(row[ix]), num(row[iy]), num(row[iz])];
    if (acc.some((v) => v === null)) continue;
    samples.push({ tiltDeg: tiltDegFromAccel(acc), magnitude: gravityMagnitude(acc) });
  }
  return {
    name: path.basename(file),
    file,
    rows: (collected.rows || []).length,
    samples,
  };
}

/**
 * MODEL DERİNLİĞİ (Δh ADAYI) — yan dosyadaki `analysis.json` tespitleri.
 *
 * Δh'nin tek "hazır" adayı bu: manyetik modelin derinliği. ÖLÇÜM DEĞİL,
 * model çıktısıdır — birim `m` yazsa bile doğruluğu etiketli kayıtla
 * sınanmamıştır. Sonda yalnız "Δh ne büyüklükte olurdu" sorusunu gösterir.
 *
 * @param {string} file `.bin` yolu
 * @returns {{minM:number|null, medianM:number|null, maxM:number|null, unit:string|null}|null}
 */
export function modelledDepths(file) {
  const side = file.replace(/\.bin$/i, ".analysis.json");
  try {
    if (!fs.existsSync(side)) return null;
    const doc = JSON.parse(fs.readFileSync(side, "utf8"));
    const depths = (Array.isArray(doc?.rows) ? doc.rows : [])
      .map((row) => num(row?.depthM))
      .filter((value) => value !== null && value > 0);
    if (!depths.length) return null;
    return {
      minM: round(Math.min(...depths), 2),
      medianM: round(percentile(depths, 0.5), 2),
      maxM: round(Math.max(...depths), 2),
      unit: doc?.rangeUnit ? String(doc.rangeUnit) : null,
    };
  } catch {
    return null;
  }
}

/**
 * ETİKET (saha ölçümü) — kaydın yanındaki `.json`.
 *
 * Şema `reports/canli-sinyal/saha-olcumu-protokolu.md`: `dropM` (dikey baz),
 * `tapeM` (şerit metre menzili), `aimed`. Dosya yoksa ya da iki sayıdan biri
 * eksik/geçersizse DEĞER UYDURULMAZ: `ok:false` + neden döner; çağıran
 * "etiket yok" yazar.
 *
 * `aimed` ÜÇ DURUMLU: `true` = operatör nişanı doğruladı, `false` = doğrulamadı,
 * `null` = alan yazılmamış. Eksik alan `true` SAYILMAZ — nişan beyan edilmemişse
 * karşılaştırma yapılmaz.
 *
 * `arm` İKİ KOL: `"nisanli"` (varsayılan, α kayıttan) · `"kalibrasyon"`
 * (nişansız: sensör sehpaya sabit, α AÇIÖLÇERDEN `angleDeg`, hedef huzme izine
 * konur). Kalibrasyon kolunda α ile d mekanik olarak bağlı DEĞİL, bu yüzden
 * nişan aranmaz; `angleDeg` yoksa/geçersizse etiket geçersizdir.
 *
 * @param {string} file `.bin` yolu
 */
export function readLabel(file) {
  const side = file.replace(/\.bin$/i, ".json");
  if (!fs.existsSync(side)) return { ok: false, reason: "etiket yok" };
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(side, "utf8"));
  } catch {
    return { ok: false, reason: "etiket okunamadı (bozuk JSON)" };
  }
  const dropM = num(doc?.dropM);
  const tapeM = num(doc?.tapeM);
  if (dropM === null || tapeM === null || !(dropM > 0) || !(tapeM > 0)) {
    return { ok: false, reason: "etiket eksik (dropM/tapeM)" };
  }
  const arm = doc?.arm === "kalibrasyon" ? "kalibrasyon" : "nisanli";
  const out = {
    ok: true,
    arm,
    dropM: round(dropM, 3),
    tapeM: round(tapeM, 3),
    // Eksik alan `true` sayılmaz: nişan YALNIZ açık `true` ile doğrulanmış olur.
    aimed: doc?.aimed === true ? true : doc?.aimed === false ? false : null,
    note: typeof doc?.note === "string" ? doc.note : "",
  };
  if (arm === "kalibrasyon") {
    // Nişansız kolda α ölçerden gelir; sayı yoksa kol sınanamaz.
    const angleDeg = num(doc?.angleDeg);
    if (angleDeg === null || !(angleDeg > 0) || angleDeg >= 85) {
      return { ok: false, reason: "etiket eksik (kalibrasyon angleDeg)" };
    }
    out.angleDeg = round(angleDeg, 2);
  }
  return out;
}

/**
 * ETİKET KARŞILAŞTIRMASI: `d_model = Δh·tan α` ile şerit metre menzili.
 * Etiket/nişan/eğim eksikse `reason` döner; model ya da hata YAZILMAZ.
 *
 * @param {{summary?:object|null, label?:object|null}} [input]
 */
export function labelComparison({ summary = null, label = null } = {}) {
  if (!label || !label.ok) return { reason: label?.reason ?? "etiket yok" };
  if (label.arm === "kalibrasyon") {
    // Nişansız kol: nişan ARANMAZ; α ölçerden, d şerit metreden, ikisi bağımsız.
    const measuredDeg = num(summary?.medianDeg);
    if (measuredDeg === null) return { reason: "eğim ölçülemedi" };
    const modelM = tiltRangeM({ tiltDeg: label.angleDeg, dropM: label.dropM });
    if (modelM === null) return { reason: "model tanımsız (α ≥ 85°)" };
    return {
      arm: "kalibrasyon",
      dropM: label.dropM,
      tapeM: label.tapeM,
      tiltDeg: measuredDeg,
      angleDeg: label.angleDeg,
      angleErrorDeg: round(measuredDeg - label.angleDeg, 2),
      modelM,
      relativeError: round(Math.abs(modelM - label.tapeM) / label.tapeM, 4),
    };
  }
  if (label.aimed === false) return { reason: "nişan yok (aimed:false)" };
  if (label.aimed !== true) return { reason: "nişan beyan edilmedi (aimed yok)" };
  const tiltDeg = num(summary?.medianDeg);
  if (tiltDeg === null) return { reason: "eğim ölçülemedi" };
  const modelM = tiltRangeM({ tiltDeg, dropM: label.dropM });
  if (modelM === null) return { reason: "model tanımsız (α ≥ 85°)" };
  return {
    dropM: label.dropM,
    tapeM: label.tapeM,
    tiltDeg,
    modelM,
    relativeError: round(Math.abs(modelM - label.tapeM) / label.tapeM, 4),
  };
}

/** Ad karşılaştırması için sadeleştirme: uzantı, büyük/küçük harf ve ayraç atılır. */
function stemKey(name) {
  return String(name ?? "")
    .replace(/\.(bin|json)$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * ETİKET DENETİMİ: klasördeki TÜM `.json` dosyaları kayıtlarla eşleştirilir.
 *
 * "etiket yok" ile "etiket var ama kayda bağlanamıyor" ayrılsın diye: yanlış
 * adlandırılmış/başıboş/bozuk etiket sessizce kaybolmaz, raporda sayılır.
 *
 * - `paired`   — aynı kök adlı kayıt sınanan kümede ve etiket geçerli.
 * - `broken`   — kaydı var ama etiket okunamıyor/şema geçersiz (nedeni yazılır).
 * - `orphan`   — aynı kök adlı `.bin` klasörde yok. Adı bir kayda benziyorsa
 *                `nearRecord` yalnız ADAY olarak yazılır — etiket BAĞLANMAZ.
 * - `outside`  — kaydı var ama bu turun sınanan kümesinde değil (limit dışı).
 * - `sidecar`  — kayda bağlı YAN dosya (`<kayıt>.meta.json`, `<kayıt>.analysis.json`):
 *                etiket değildir, "kaydı yok" sayılmaz (klasörde 200+ tanesi var).
 *
 * @param {string} dir
 * @param {string[]} recordFiles bu turda ölçülen kayıt yolları
 */
export function auditLabels(dir, recordFiles = []) {
  const out = { total: 0, paired: [], broken: [], orphan: [], outside: [], sidecar: [] };
  if (!fs.existsSync(dir)) return out;
  const names = fs.readdirSync(dir);
  const binNames = names.filter((name) => /\.bin$/i.test(name));
  const binSet = new Set(binNames.map((name) => name.toLowerCase()));
  const measured = new Set(recordFiles.map((file) => path.basename(file).toLowerCase()));
  const labels = names.filter((name) => /\.json$/i.test(name));
  out.total = labels.length;
  const recordStems = binNames.map((name) => name.replace(/\.bin$/i, "").toLowerCase());
  for (const name of labels) {
    const stem = name.replace(/\.json$/i, "");
    const binName = `${stem}.bin`.toLowerCase();
    if (measured.has(binName)) {
      const label = readLabel(path.join(dir, `${stem}.bin`));
      if (label.ok) out.paired.push({ file: name });
      else out.broken.push({ file: name, reason: label.reason });
      continue;
    }
    if (binSet.has(binName)) {
      out.outside.push({ file: name, record: `${stem}.bin` });
      continue;
    }
    // `<kayıt>.meta.json` / `<kayıt>.analysis.json` etiket değil, yan dosyadır.
    const lower = name.toLowerCase();
    if (recordStems.some((record) => lower.startsWith(`${record}.`))) {
      out.sidecar.push({ file: name });
      continue;
    }
    // Kaydı yok: adı bir kayda benziyor mu? Yalnız ADAY — bağlanmaz, sayı üretmez.
    const key = stemKey(name);
    const near = binNames.find((bin) => {
      const record = stemKey(bin);
      if (record.length < 6 || key.length < 6) return false;
      return record === key || record.startsWith(key) || key.startsWith(record);
    });
    out.orphan.push({ file: name, nearRecord: near ?? null });
  }
  return out;
}

/** Rapor bölümü: etiket denetimi (sayılar + dosya adları). */
export function labelAuditLines(audit) {
  const lines = ["## Etiket denetimi", ""];
  if (!audit || !audit.total) {
    lines.push("Klasörde etiket (`.json`) dosyası yok — her kayıt \"etiket yok\" sayılır.");
    lines.push("");
    return lines;
  }
  const sidecars = Array.isArray(audit.sidecar) ? audit.sidecar.length : 0;
  lines.push(`**${audit.total}** JSON dosyası: ${audit.paired.length} kayda bağlı etiket`
    + ` · ${audit.broken.length} bozuk · ${audit.orphan.length} kaydı yok`
    + ` · ${audit.outside.length} sınanan küme dışında (limit)`
    + (sidecars ? ` · ${sidecars} kayıt yan dosyası (etiket değil)` : "") + ".");
  if (audit.broken.length) {
    lines.push("", "**Bozuk (kaydı var, içerik okunamıyor):**");
    for (const item of audit.broken) lines.push(`- \`${item.file}\` — ${item.reason}`);
  }
  if (audit.orphan.length) {
    lines.push("", "**Kaydı yok:**");
    for (const item of audit.orphan) {
      lines.push(`- \`${item.file}\`${item.nearRecord ? ` — adı tutmuyor olabilir: \`${item.nearRecord}\` (ADAY, bağlanmadı)` : ""}`);
    }
  }
  if (audit.outside.length) {
    lines.push("", "**Sınanan küme dışında (kayıt var, bu tur ölçülmedi):**");
    for (const item of audit.outside) lines.push(`- \`${item.file}\` — kayıt \`${item.record}\``);
  }
  lines.push("");
  return lines;
}

/**
 * TEK KAYIT ölçümü: eğim özeti + etiket karşılaştırması + aday modelin
 * o kayıtta ne isteyeceği.
 *
 * @param {string} file
 */
export function measureTiltRange(file) {
  const read = gravitySamplesOf(file);
  const label = readLabel(file);
  if (read.error) {
    return {
      ...read,
      summary: null,
      verdict: null,
      depths: null,
      label,
      comparison: { reason: read.error },
    };
  }
  const summary = summariseTilt(read.samples);
  return {
    name: read.name,
    file,
    rows: read.rows,
    samples: read.samples.length,
    summary,
    verdict: tiltRangeVerdict(summary, { label }),
    depths: modelledDepths(file),
    label,
    comparison: labelComparison({ summary, label }),
  };
}

/**
 * ÜRETİM KAPISI (karar tek yerde): bu ölçümle menzil YAZILIR MI?
 *
 * Yanıt her zaman "hayır"dır: etiketli kayıt olsa bile kabul sınırı yok, etiketsiz
 * kayıtta ise modelin girdileri (dikey baz, huzme nişanı) hiç ölçülmüyor.
 * Gerekçeler ÖLÇÜLEN sayılarla birlikte döner — çağıran kendi eşiğini yazmaz.
 *
 * @param {object|null} summary `summariseTilt` çıktısı
 * @param {{label?:object|null}} [context] `readLabel` çıktısı
 */
export function tiltRangeVerdict(summary, { label = null } = {}) {
  const s = summary && typeof summary === "object" ? summary : null;
  const missing = [];
  if (!s || !(s.tiltPoints > 0)) {
    missing.push("eğim ölçülemedi (yerçekimi üçlüsü yok)");
  } else if (s.tiltPoints < TILT_MIN_SAMPLES) {
    missing.push(`kanıt için örnek yetmiyor (${s.tiltPoints} < ${TILT_MIN_SAMPLES})`);
  }
  if (s && s.gateShare !== null && s.gateShare < 1) {
    missing.push(`ivme kapısı kaydın ${pctText(1 - s.gateShare)}ünde eğimi reddederdi`);
  }
  if (label?.ok) {
    // Etiket modelin girdilerini taşır; eksik olan tek şey kabul sınırı.
    // Nişansız kolda nişan aranmaz — hedef huzme izine konur, α ölçerden gelir.
    if (label.arm !== "kalibrasyon") {
      if (label.aimed === false) missing.push("nişan etikette false — kayıt geçersiz");
      else if (label.aimed !== true) missing.push("nişan beyan edilmedi (aimed yok) — kayıt geçersiz");
    }
    missing.push("kabul sınırı yok — etiketli hata tablosundan sonra belirlenir");
  } else {
    // Modelin ZORUNLU girdileri — hiçbiri etiketsiz kayıtta ölçülmüyor.
    missing.push("dikey baz Δh ölçülmüyor (sensör yüksekliği + hedef derinliği)");
    missing.push("huzmenin hedefe doğrultulduğu ölçülmüyor (operatör niyeti veride yok)");
    missing.push("referans menzil (etiket) yok — mutlak doğruluk sınanamaz");
  }
  const error = s && s.stepSigmaDeg !== null && s.medianDeg !== null
    ? tiltRangeRelativeError({ tiltDeg: s.medianDeg, tiltSigmaDeg: s.stepSigmaDeg })
    : null;
  return {
    ok: false,
    missing,
    relativeError: error,
    tiltSigmaDeg: s?.stepSigmaDeg ?? null,
    tiltDeg: s?.medianDeg ?? null,
  };
}

/** Rapor satırı (saf; test aynı biçimi okur). */
export function tiltRowText(record) {
  const s = record.summary;
  const c = record.comparison;
  const labelText = Number.isFinite(c?.modelM)
    ? ` · etiket Δh ${fmt(c.dropM, 2)} m · d_model ${fmt(c.modelM, 2)} m / d_tape ${fmt(c.tapeM, 2)} m · hata ~${pctText(c.relativeError)}`
      + (c.arm === "kalibrasyon" ? ` · ölçer α ${fmt(c.angleDeg)}° / kayıt ${fmt(c.tiltDeg)}°` : "")
    : ` · ${c?.reason ?? "etiket yok"}`;
  if (!s) return `${record.name} · ÖLÇÜLEMEDİ: ${record.error}${labelText}`;
  return `${record.name}`
    + ` · ${record.rows} satır · eğim ${s.tiltPoints}`
    + ` · medyan ${fmt(s.medianDeg)}° (${fmt(s.p10Deg)}–${fmt(s.p90Deg)})`
    + ` · adım σ ${fmt(s.stepSigmaDeg)}°`
    + ` · |g| ${fmt(s.magnitudeMedian, 0)} · kapı ${pctText(s.gateShare)}`
    + ` · bağıl hata ~${pctText(record.verdict?.relativeError)}`
    + labelText;
}

/**
 * Kayıtları bul, eğimi ölç, aday modelin gerektirdiklerini yaz.
 * @param {{limit?:number, dir?:string}} [options]
 */
export function runTiltRangeProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_TILT_RANGE_LIMIT ?? 12) || 12);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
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

  const audit = auditLabels(dir, files);
  console.log(`eğim → menzil: ${files.length} kayıt · ${dir}`);
  if (audit.total) {
    console.log(`  etiket denetimi: ${audit.total} dosya · bağlı ${audit.paired.length}`
      + ` · bozuk ${audit.broken.length} · kaydı yok ${audit.orphan.length} · küme dışı ${audit.outside.length}`);
  }
  const records = files.map((file) => {
    const record = measureTiltRange(file);
    console.log(tiltRowText(record));
    return record;
  });
  const measured = records.filter((record) => record.summary && record.summary.tiltPoints > 0);
  const sigmas = measured.map((record) => record.summary.stepSigmaDeg).filter((v) => Number.isFinite(v) && v > 0);
  const sigma = percentile(sigmas, 0.5);
  const medians = measured.map((record) => record.summary.medianDeg).filter((v) => Number.isFinite(v));
  const tiltMedian = percentile(medians, 0.5);
  const gateShares = measured.map((record) => record.summary.gateShare).filter((v) => Number.isFinite(v));
  const gateShare = percentile(gateShares, 0.5);
  // SABİT EĞİM: p10–p90 ≤ 2° ise açı hedefe göre değişmiyor (montaj açısı).
  const PINNED_SPREAD_DEG = 2;
  const pinned = measured.filter((record) =>
    Number.isFinite(record.summary.spreadDeg) && record.summary.spreadDeg <= PINNED_SPREAD_DEG);
  const depthRecords = records.filter((record) => record.depths);
  const depthMedians = depthRecords.map((record) => record.depths.medianM).filter((v) => Number.isFinite(v));
  const depthMin = depthRecords.length ? Math.min(...depthRecords.map((record) => record.depths.minM)) : null;
  const depthMax = depthRecords.length ? Math.max(...depthRecords.map((record) => record.depths.maxM)) : null;
  // ETİKET: yalnız dosyası okunan ve karşılaştırılabilen kayıtlar sayılır.
  const labelled = records.filter((record) => record.label?.ok);
  const aimedCount = labelled.filter((record) => record.label.aimed).length;
  const compared = records.map((record) => record.comparison).filter((cell) => Number.isFinite(cell?.modelM));
  const labelErrors = compared.map((cell) => cell.relativeError);
  const labelErrorMedian = percentile(labelErrors, 0.5);
  const labelErrorWorst = labelErrors.length ? Math.max(...labelErrors) : null;
  // NİŞANSIZ KOL: α ölçerden → kayıt α'sıyla farkı AÇI hatası, d_tape farkı MODEL hatası.
  const calibrated = compared.filter((cell) => cell.arm === "kalibrasyon");
  const angleErrors = calibrated
    .map((cell) => Math.abs(cell.angleErrorDeg))
    .filter((value) => Number.isFinite(value));
  const angleErrorMedian = percentile(angleErrors, 0.5);
  const angleErrorWorst = angleErrors.length ? Math.max(...angleErrors) : null;

  const sweep = TILT_SWEEP_DEG.map((tiltDeg) => ({
    tiltDeg,
    relativeError: tiltRangeRelativeError({ tiltDeg, tiltSigmaDeg: sigma }),
    rangeAt1M: tiltRangeM({ tiltDeg, dropM: 1 }),
  }));

  const lines = [
    "# Eğim açısından hedef menzili — kurulabilir mi?",
    "",
    "> Bu rapor bir ÖLÇÜMDÜR. Üretim davranışı, menzil metni ve sıcak/soğuk kuralı",
    "> DEĞİŞMEDİ; aday model yalnız burada koşar ve doğrulanmadığı için üretime",
    "> ALINMADI.",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Aday model: \`d = Δh · tan α\` (α = eğim, Δh = hedefin sensör altındaki dikey uzaklığı)`,
    `- Eğim kaynağı: sütun 1-3 yerçekimi üçlüsü · \`acos(uz)\` = \`Tilt::from_accel\` (mag_signal.rs:315) = panel \`pitchDeg\``,
    `- İvme kapısı: |‖g‖ − medyan| ≤ %${Math.round(ACCEL_TOLERANCE_RATIO * 100)} (Rust \`DEFAULT_ACCEL_TOLERANCE_RATIO\`, mag_signal.rs:62)`,
    `- Ölçüm: ${new Date().toISOString()}`,
    "",
    ...labelAuditLines(audit),
    "## Kayıtlar",
    "",
    "| kayıt | satır | eğim örneği | medyan α | p10–p90 | adım σ | ‖g‖ medyan | kapı geçen | Δh için gereken (1 m) | bağıl hata ~ | model derinliği |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const record of records) {
    const s = record.summary;
    if (!s) {
      lines.push(`| ${record.name} | ${record.rows} | — | — | — | — | — | — | — | ${record.error} |`);
      continue;
    }
    const drop1 = dropForRangeM({ rangeM: 1, tiltDeg: s.medianDeg });
    const depth = record.depths
      ? `${fmt(record.depths.minM, 2)}–${fmt(record.depths.maxM, 2)}${record.depths.unit === "m" ? " m" : " birim"}`
      : "—";
    lines.push(
      `| ${record.name} | ${record.rows} | ${s.tiltPoints}`
      + ` | ${fmt(s.medianDeg)}° | ${fmt(s.p10Deg)}–${fmt(s.p90Deg)}`
      + ` | ${fmt(s.stepSigmaDeg)}° | ${fmt(s.magnitudeMedian, 0)} | ${pctText(s.gateShare)}`
      + ` | ${fmt(drop1, 2)} m | ${pctText(record.verdict?.relativeError)} | ${depth} |`,
    );
  }

  lines.push(
    "",
    "## Etiket karşılaştırması (d_model = Δh · tan α)",
    "",
    labelled.length
      ? `${labelled.length}/${records.length} kayıtta etiket var; ${compared.length} tanesi karşılaştırılabilir (nişan + eğim + model tanımlı).`
      : "Hiçbir kayıtta etiket yok — hiçbir satırda sayı UYDURULMADI.",
    compared.length
      ? `Bağıl hata medyanı ${pct1(labelErrorMedian)} · en kötü ${pct1(labelErrorWorst)}.`
      : "Değerlendirilebilir etiketli kayıt yok.",
    calibrated.length
      ? `Nişansız kol (α ölçerden): ${calibrated.length} kayıt · açı hatası |kayıt − ölçer| medyanı ${fmt(angleErrorMedian)}° · en kötü ${fmt(angleErrorWorst)}° — model hatası bu satırlarda açı ölçümünden BAĞIMSIZ okunur.`
      : "Nişansız (kalibrasyon) kol yok — hata modelden mi açı ölçümünden mi geldiği ayrılamaz.",
    "",
    "| kayıt | Δh (m) | α (°, nişansızda ölçer/kayıt) | d_model (m) | d_tape (m) | bağıl hata | durum |",
    "|---|---|---|---|---|---|---|",
  );
  for (const record of records) {
    const cell = record.comparison;
    if (!Number.isFinite(cell?.modelM)) {
      const label = record.label?.ok ? record.label : null;
      const tilt = Number.isFinite(record.summary?.medianDeg) ? `${fmt(record.summary.medianDeg)}°` : "—";
      lines.push(`| ${record.name} | ${label ? fmt(label.dropM, 2) : "—"} | ${tilt} | —`
        + ` | ${label ? fmt(label.tapeM, 2) : "—"} | — | ${cell?.reason ?? "etiket yok"} |`);
      continue;
    }
    const tiltCell = cell.arm === "kalibrasyon"
      ? `${fmt(cell.angleDeg)}° ölçer / ${fmt(cell.tiltDeg)}° kayıt`
      : `${fmt(cell.tiltDeg)}°`;
    lines.push(`| ${record.name} | ${fmt(cell.dropM, 2)} | ${tiltCell}`
      + ` | ${fmt(cell.modelM, 2)} | ${fmt(cell.tapeM, 2)}`
      + ` | ${pct1(cell.relativeError)}`
      + ` | ${cell.arm === "kalibrasyon" ? "karşılaştırıldı (nişansız)" : "karşılaştırıldı"} |`);
  }

  lines.push(
    "",
    "## Duyarlılık (ölçülen adım σ ile)",
    "",
    `Havuz medyanı: eğim **${fmt(tiltMedian)}°** · adım σ **${fmt(sigma)}°** · ivme kapısını geçen **${pctText(gateShare)}**.`,
    `Açı hatası menzile \`σd/d = σα / (sinα·cosα)\` olarak geçer — tan() türevi.`,
    "",
    "| α | bağıl hata | Δh = 1 m ise menzil |",
    "|---|---|---|",
  );
  for (const cell of sweep) {
    lines.push(`| ${cell.tiltDeg}° | ${pct1(cell.relativeError)} | ${fmt(cell.rangeAt1M, 2)} m |`);
  }

  lines.push(
    "",
    "## Modelin istediği ölçümler",
    "",
    "| girdi | mevcut kayıtta var mı | neden gerekli |",
    "|---|---|---|",
    "| α (eğim) | **var** — sütun 1-3, ivme kapısıyla | huzmenin düşeyden sapması |",
    `| Δh (dikey baz) | ${labelled.length ? `**var** — ${labelled.length} kayıtta etiket \`dropM\`` : "**yok** — sensör yüksekliği ölçülmüyor; hedef derinliği modelden"} | menzilin ölçeği tamamen buna bağlı (1:1) |`,
    `| huzme nişanı | ${labelled.length ? `**etiketten** — ${labelled.length} kayıtta \`aimed\` (${aimedCount} doğrulanmış)` : "**yok** — operatör niyeti veride yok"} | hedef huzme üzerinde değilse denklem yanlış |`,
    `| referans menzil | ${compared.length ? `**var** — ${compared.length} kayıtta etiket \`tapeM\`` : "**yok** — kayıtlarda etiket yok"} | mutlak doğruluk sınanamaz |`,
    `| nişansız kalibrasyon kolu | ${calibrated.length ? `**var** — ${calibrated.length} kayıtta ölçer açısı` : "**yok** — ölçerli (30/45/60°) kayıt yok"} | α ile d mekanik bağlı değil: model hatası açı hatasından ayrılır |`,
    "",
    "## Bulgular (ölçülen)",
    "",
    `- Eğim GERÇEKTEN ölçülüyor: ${measured.length} kayıtta ivme kapısını geçen oran medyanı ${pctText(gateShare)},`,
    `  ‖g‖ ${fmt(percentile(measured.map((r) => r.summary.magnitudeMedian), 0.5), 0)} (kayıtlar arası sabit).`,
    `- Açı GÜRÜLTÜSÜ küçük: adım σ medyanı ${fmt(sigma)}° → 45°'de ~${pctText(tiltRangeRelativeError({ tiltDeg: 45, tiltSigmaDeg: sigma }))} bağıl hata.`,
    `  Yani engel açı ölçümünün gürültüsü DEĞİL.`,
    `- **${pinned.length}/${measured.length} kayıtta eğim sabit** (p10–p90 ≤ 2°): açı hedefe göre değişmiyor,`,
    "  montaj açısı gibi davranıyor. Sabit açı hedefin mesafesini taşımaz — model için gereken "
    + "\"hedefe dönme\" bilgisi bu kayıtlarda YOK.",
    depthRecords.length
      ? `- Δh adayı tek kaynak model derinliği: ${depthRecords.length} kayıtta tespit derinliği medyanı `
        + `${fmt(percentile(depthMedians, 0.5), 2)} (${fmt(Math.min(...depthMedians), 2)}–${fmt(Math.max(...depthMedians), 2)}); `
        + "bu bir MODEL çıktısıdır, ölçülmüş dikey baz değildir."
      : "- Δh adayı model derinliği de yok (yan dosyada tespit derinliği bulunamadı).",
    depthRecords.length
      ? `- Derinliğin KAYIT İÇİ yayılımı menzile 1:1 geçiyor: medyan eğimde (${fmt(tiltMedian)}°) `
        + `${fmt(depthMin, 2)} m → ${fmt(tiltRangeM({ tiltDeg: tiltMedian, dropM: depthMin }), 2)} m, `
        + `${fmt(depthMax, 2)} m → ${fmt(tiltRangeM({ tiltDeg: tiltMedian, dropM: depthMax }), 2)} m.`
      : "- Derinlik yayılımı ölçülemedi.",
    calibrated.length
      ? `- **Nişansız kol**: açı hatası |kayıt − ölçer| medyanı ${fmt(angleErrorMedian)}° (en kötü ${fmt(angleErrorWorst)}°),`
        + ` model hatası medyanı ${pct1(percentile(calibrated.map((cell) => cell.relativeError), 0.5))} — iki hata ayrı okunuyor.`
      : "- Nişansız kol YOK: ölçerli (30/45/60°) kayıt gelince hata model ↔ açı ölçümü olarak ayrılır.",
    "",
    "## Hüküm",
    "",
    compared.length
      ? `- **ÜRETİME ALINMADI.** ${measured.length} kayıtta eğim ölçüldü; ${compared.length} etiketli kayıtta`
        + ` mutlak hata medyanı ${pct1(labelErrorMedian)} (en kötü ${pct1(labelErrorWorst)}) — kabul sınırı henüz yok.`
      : `- **ÜRETİME ALINMADI.** ${measured.length} kayıtta eğim ölçüldü; modelin iki girdisi`
        + "  (Δh, nişan) hiçbir yerde ölçülmüyor ve kayıtlarda referans menzil yok.",
    "- Sensörün eğimi tek başına yön/koni verir, MESAFE vermez: `d = Δh·tanα` denkleminde Δh",
    "  bilinmiyorsa menzil de bilinmiyor (Δh hatası menzile 1:1 geçer).",
    "- Sahada kurulabilmesi için gereken asgari yeni ölçüm: **sensörün yerden yüksekliği**",
    "  (sabit baz) + hedefin huzme üzerinde olduğunu doğrulayan bir nişan (ör. en güçlü",
    "  sinyal yönü) + en az birkaç ETİKETLİ mesafe (şerit metre) kaydı. Ölçüm adımları:",
    "  `reports/canli-sinyal/saha-olcumu-protokolu.md`.",
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Kayıtlar 12 kanal cihazın ham satırlarıdır; huzme nişanı, sensör yüksekliği ve",
    "  gerçek mesafe kayda girmez — bu yüzden model kendi verisiyle sınanamaz.",
    "- Eğim \"yerçekimi baskın\" varsayımıyla okunur; hızlı sallamada Rust kapısı ölçümü",
    "  reddeder, burada da kapı geçen oran raporlanır.",
    "- Bu rapor menzil, konum ya da metre iddiası ÜRETMEZ.",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "egim-menzil.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return {
    files: files.length,
    measured,
    sigma,
    tiltMedian,
    gateShare,
    pinned,
    depthRecords,
    labelled,
    compared,
    labelErrorMedian,
    labelErrorWorst,
    audit,
    reportPath,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/egim-menzil.md",
];
