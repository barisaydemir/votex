/**
 * positionLocator.js — ÖLÇÜLMÜŞ kalibrasyondan konum üreten AYRI modül (saf).
 *
 * Neden ayrı: cihaz akışındaki `#2/#3` çifti konum değil, yerçekimi/eğim
 * bileşenleridir (`positionSource` kapısı bunu ölçer). Konum üretmek için
 * sütunların 1 m'lik bilinen kaydırmada gerçekten ilerlediği ölçülmüş olmalı
 * (`positionCalibration` → `shared/positionCalibration.json`). Bu modül o
 * ölçümü TEK yerde tüketir:
 *
 *   ham cihaz sayacı → (sayaç − origin) × işaret ÷ birim/metre → metre
 *
 * Kurallar:
 *  - Kalibrasyon yok/eksik/bozuksa konum ÜRETİLMEZ (`ok:false`, sebep yazılır).
 *    Varsayılan birim, varsayılan sütun ya da "0" origin uydurulmaz.
 *  - Üretilen noktalar `positionSource.positionPairEvidence` kapısından geçer;
 *    çift dönüyor/yerinde sayıyorsa nokta yoktur (kalibrasyon tek başına yeter
 *    değil: kalibrasyon ölçeği, kapı ise konum davranışını ölçer).
 *  - Origin verilmezse koordinatlar GÖRELİdir ve sonuç bunu söyler; mutlak
 *    konum iddiası için operatörün çıpa noktası gerekir.
 *  - Kapıya metre uzayı verilir (birim sözleşmesi `positionSource` ile aynı).
 */

import { positionPairEvidence, POS_MIN_SAMPLES } from "./positionSource.js";

/** Kalibrasyon dosyasının desteklenen sürümü. */
export const POSITION_CALIBRATION_VERSION = 1;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Kalibrasyon kaydını doğrula (dosya ya da panel çıktısı).
 *
 * Beklenen biçim (`scripts/positionCalibration.mjs` → `applyCalibration`):
 * `{ version, roles:{x_pos,y_pos}, unitsPerMetre:{x,y}, sign:{x,y} }`.
 *
 * @param {object|null} raw
 * @returns {{ok:boolean, reason:string, roles:object|null,
 *   unitsPerMetre:object|null, sign:object|null, distanceM:number|null}}
 */
export function readPositionCalibration(raw) {
  const empty = { ok: false, reason: "", roles: null, unitsPerMetre: null, sign: null, distanceM: null };
  if (!raw || typeof raw !== "object") {
    return { ...empty, reason: "konum kalibrasyonu yok — 1 m kaydırma ölçümü yapılmadı" };
  }
  const version = num(raw.version);
  if (version !== null && version !== POSITION_CALIBRATION_VERSION) {
    return { ...empty, reason: `konum kalibrasyonu sürümü desteklenmiyor (${version})` };
  }
  const xColumn = String(raw.roles?.x_pos ?? "").trim();
  const yColumn = String(raw.roles?.y_pos ?? "").trim();
  if (!xColumn || !yColumn) {
    return { ...empty, reason: "konum kalibrasyonunda X/Y sütunu yok" };
  }
  if (xColumn === yColumn) {
    return { ...empty, reason: "konum kalibrasyonunda X ve Y aynı sütun — eksen ayrımı yok" };
  }
  const ux = num(raw.unitsPerMetre?.x);
  const uy = num(raw.unitsPerMetre?.y);
  if (!(ux > 0) || !(uy > 0)) {
    return { ...empty, reason: "konum kalibrasyonunda birim/metre okunamadı" };
  }
  // İşaret yoksa ölçüm eksik sayılır: yönü tahmin etmek konumu ters çevirir.
  const sx = num(raw.sign?.x);
  const sy = num(raw.sign?.y);
  if (sx === null || sy === null || sx === 0 || sy === 0) {
    return { ...empty, reason: "konum kalibrasyonunda eksen işareti yok" };
  }
  return {
    ok: true,
    reason: `konum kalibrasyonu: X ← ${xColumn} · Y ← ${yColumn}`,
    roles: { x_pos: xColumn, y_pos: yColumn },
    unitsPerMetre: { x: ux, y: uy },
    sign: { x: Math.sign(sx), y: Math.sign(sy) },
    distanceM: num(raw.distanceM),
  };
}

/** Sütun adı → satır indeksi (tam ad ya da `#n` biçimi). */
function columnIndex(names, column) {
  const list = Array.isArray(names) ? names.map((name) => String(name ?? "").trim()) : [];
  const wanted = String(column ?? "").trim();
  const exact = list.findIndex((name) => name === wanted);
  if (exact >= 0) return exact;
  // `#5` → 5. sütun (1 tabanlı). Yalnız ad `#n` ise; serbest metin tahmin edilmez.
  const match = /^#(\d+)$/.exec(wanted);
  if (match) {
    const index = Number(match[1]) - 1;
    if (index >= 0 && index < list.length) return index;
  }
  return -1;
}

/**
 * Kalibre edilmiş satırlardan konum noktaları üret.
 *
 * @param {{rows?:Array<Array>, names?:string[], calibration?:object|null,
 *   origin?:{x:number,y:number}|null}} input
 *   `origin`: mutlak çıpa (metre). Verilmezse ilk nokta (0,0) kabul edilir ve
 *   sonuç `relative:true` olur.
 * @returns {{ok:boolean, reason:string, points:Array<{x:number,y:number}>,
 *   relative:boolean, evidence:object|null, calibration:object|null}}
 */
export function locatePositions({ rows = [], names = [], calibration = null, origin = null } = {}) {
  const empty = { ok: false, reason: "", points: [], relative: true, evidence: null, calibration: null };
  const config = readPositionCalibration(calibration);
  if (!config.ok) return { ...empty, reason: config.reason };
  const xi = columnIndex(names, config.roles.x_pos);
  const yi = columnIndex(names, config.roles.y_pos);
  if (xi < 0 || yi < 0) {
    return {
      ...empty,
      calibration: config,
      reason: `kalibrasyon sütunları akışta yok (X ${config.roles.x_pos} · Y ${config.roles.y_pos})`,
    };
  }
  const list = (Array.isArray(rows) ? rows : []).filter((row) => Array.isArray(row));
  const valid = [];
  for (const row of list) {
    const rx = num(row[xi]);
    const ry = num(row[yi]);
    if (rx === null || ry === null) continue;
    valid.push({ rx, ry });
  }
  if (valid.length < POS_MIN_SAMPLES) {
    return {
      ...empty,
      calibration: config,
      reason: `konum için yeterli satır yok (${valid.length} < ${POS_MIN_SAMPLES})`,
    };
  }
  const mx = valid.map(({ rx }) => (rx * config.sign.x) / config.unitsPerMetre.x);
  const my = valid.map(({ ry }) => (ry * config.sign.y) / config.unitsPerMetre.y);
  const evidence = positionPairEvidence({ xs: mx, ys: my });
  if (evidence?.kind !== "measured") {
    return {
      ...empty,
      calibration: config,
      evidence,
      reason: `konum kapısı reddetti: ${evidence?.reason || evidence?.kind || "ölçülemedi"}`,
    };
  }
  const ox = num(origin?.x);
  const oy = num(origin?.y);
  const relative = ox === null || oy === null;
  // Çıpa İLK ÖLÇÜMÜ origin'e oturtur; ölçüm sıfırı ile çıpa arasındaki fark
  // korunur (origin'i mutlak koordinat sanıp ilk noktayı ters çevirme).
  // Göreli: ilk ölçüm (0,0). Mutlak: ilk ölçüm çıpaya oturur (origin + fark).
  const shiftX = relative ? mx[0] : mx[0] - ox;
  const shiftY = relative ? my[0] : my[0] - oy;
  const points = valid.map((_, i) => ({
    x: mx[i] - shiftX,
    y: my[i] - shiftY,
  }));
  return {
    ok: true,
    reason: relative
      ? "konum üretildi (GÖRELİ — çıpa noktası verilmedi)"
      : "konum üretildi (çıpa noktasına göre metre)",
    points,
    relative,
    evidence,
    calibration: config,
  };
}
