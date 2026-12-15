/**
 * shaftGate.js — DİKEY YAPI (KUYU) KAPISI: ağız halkası + derinlik.
 *
 * Neden: HİBRİT sınıfları yalnız "boşluk / tünel / oda / metal / iz" üretiyordu.
 * Kuyu gibi DİKEY yapı (dar ağız, derin gövde) hiç çizilmiyordu. Yükseklik
 * ölçülmediği için dikey yapı iddiası yalnız iki ÖLÇÜLÜ kanıtla kurulur:
 *
 *  1. AĞIZ HALKASI — kümenin hemen çevresindeki 1 hücrelik halkada YÜKSEK
 *     (tohumu geçen) hücreler. Kuyu, zeminin içine açılmış bir deliktir: dört
 *     yanında da zemin (yüksek manyetik) vardır. Halka ölçülmemişse iddia yok.
 *  2. DERİNLİK — ÖLÇÜLÜR ama KAPI DEĞİLDİR: derinlik modeli güçlü düşük
 *     sinyali SIĞ gösterir, yani "güçlü kanıt" ile "derin" aynı veride çelişir
 *     (ölçüldü: yapay kuyu ağzı 2,8 m, tur medyanı 12,6 m). Bu yüzden dikey
 *     yapı iddiası derinliğe bağlanmaz; derinlik yalnız satırda/gövdede yazılır.
 *
 * Eşikler YENİDEN YAZILMAZ: halka kapsamı `structureTiers.WALL_MIN_COVERAGE`
 * (duvar kanıtıyla aynı sayı). Bandı `objectShape.SHAPE_BANDS.shaft` verir.
 *
 * SINIR: buradaki "halka" manyetik yüksek şerittir; yapısal duvar kanıtı
 * değildir. Ölçü yoksa kapı `ok:false` ve sebep yazılır — tip üretilmez.
 */

import { tunnelDepthGate } from "./tunnelWalls.js";
import { WALL_MIN_COVERAGE } from "./structureTiers.js";
import { SHAPE_BANDS } from "./objectShape.js";

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const nz = (value) => (Number.isFinite(value) ? Number(value.toFixed(3)) : null);

/** z-skor — `structureTiers.zScoreOf` ile aynı tanım (döngüsel içe aktarma yok). */
function zScoreOf(value, stats) {
  const mean = Number(stats?.mean);
  const std = Number(stats?.std);
  if (!Number.isFinite(mean) || !(std > 0)) return 0;
  return (Number(value) - mean) / std;
}

/**
 * AĞIZ HALKASI ölçümü — kümenin kutusunun hemen dışındaki 1 hücrelik halka.
 *
 * @param {Object} input
 * @param {Array} input.cells — `{gx, gy, magnetic}` hücreleri
 * @param {{minX:number,maxX:number,minY:number,maxY:number}} input.cluster
 * @param {number} input.gridRes
 * @param {Object} input.stats — `computeGridStats` (mean/std)
 * @param {number} [input.seedZ]
 * @returns {{measured:boolean, coverage:number|null, highCells:number,
 *   ringCells:number, sides:number, why:string}}
 */
export function ringCoverage({ cells = [], cluster = null, gridRes = 0, stats = null, seedZ = 1.75 } = {}) {
  const none = (why) => ({
    measured: false,
    coverage: null,
    highCells: 0,
    ringCells: 0,
    sides: 0,
    why,
  });
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  const list = Array.isArray(cells) ? cells : [];
  if (!res || !list.length || !cluster) return none("ızgara/kutu okunamadı — halka ölçülmedi");
  if (!stats || !Number.isFinite(Number(stats.mean))) {
    return none("ızgara istatistiği okunamadı — halka ölçülmedi");
  }
  const gate = Number(seedZ);
  const value = new Map();
  for (const cell of list) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = num(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || magnetic === null) continue;
    value.set(`${gx},${gy}`, magnetic);
  }
  const minGx = Math.floor(Number(cluster.minX) * res);
  const maxGx = Math.ceil(Number(cluster.maxX) * res) - 1;
  const minGy = Math.floor(Number(cluster.minY) * res);
  const maxGy = Math.ceil(Number(cluster.maxY) * res) - 1;
  if (!(maxGx >= minGx) || !(maxGy >= minGy)) return none("küme kutusu boş — halka ölçülmedi");
  let ringCells = 0;
  let highCells = 0;
  const sideHigh = { west: false, east: false, north: false, south: false };
  for (let gy = minGy - 1; gy <= maxGy + 1; gy += 1) {
    for (let gx = minGx - 1; gx <= maxGx + 1; gx += 1) {
      const inside = gx >= minGx && gx <= maxGx && gy >= minGy && gy <= maxGy;
      if (inside) continue;
      const magnetic = value.get(`${gx},${gy}`);
      if (magnetic === undefined) continue;
      ringCells += 1;
      if (zScoreOf(magnetic, stats) < gate) continue;
      highCells += 1;
      if (gx < minGx) sideHigh.west = true;
      if (gx > maxGx) sideHigh.east = true;
      if (gy < minGy) sideHigh.north = true;
      if (gy > maxGy) sideHigh.south = true;
    }
  }
  if (!ringCells) return none("halka taranmamış — iddia edilmez");
  const sides = Object.values(sideHigh).filter(Boolean).length;
  const coverage = highCells / ringCells;
  return {
    measured: true,
    coverage: nz(coverage),
    highCells,
    ringCells,
    sides,
    why: `ağız halkası: ${highCells}/${ringCells} yüksek hücre (kapsam ${coverage.toFixed(2)}) · ${sides}/4 yan`,
  };
}

/**
 * DİKEY YAPI KAPISI — ölçülen ayak izi + halka + derinlik birlikte.
 *
 * Ölçü bandı `objectShape.SHAPE_BANDS.shaft`ten gelir (yeni sayı yazılmaz):
 * iki kenar da en küçük obje ölçüsü ile oda ölçüsü arasında ve kareye yakın.
 * Halka eşiği `WALL_MIN_COVERAGE`; dört yan da kapalı olmalı.
 *
 * @param {Object} input
 * @param {{widthM?:number,lengthM?:number}} [input.footprint]
 * @param {number} [input.aspect]
 * @param {Object} [input.ring] — `ringCoverage` çıktısı
 * @param {number|null} [input.depth]
 * @param {boolean} [input.depthKnown]
 * @param {number|null} [input.referenceDepthM]
 * @returns {{ok:boolean, measured:boolean, band:boolean, ringOk:boolean,
 *   coverage:number|null, sides:number, why:string}}
 */
export function shaftGate({
  footprint = null,
  aspect = null,
  ring = null,
  depth = null,
  depthKnown = false,
  referenceDepthM = null,
} = {}) {
  const band = SHAPE_BANDS.shaft;
  const widthM = num(footprint?.widthM);
  const lengthM = num(footprint?.lengthM);
  const shortM = widthM !== null && lengthM !== null ? Math.min(widthM, lengthM) : null;
  const longM = widthM !== null && lengthM !== null ? Math.max(widthM, lengthM) : null;
  const measuredAspect = num(aspect) ?? (shortM !== null && longM !== null && shortM > 0 ? longM / shortM : null);
  let bandOk = false;
  let bandWhy = "ayak izi ölçülmedi";
  if (shortM !== null && longM !== null && measuredAspect !== null) {
    bandOk = shortM >= band.sizeMin && longM <= band.sizeMax && measuredAspect <= band.maxAspect;
    bandWhy = bandOk
      ? `kuyu ağzı ölçüsünde ${shortM.toFixed(2)} × ${longM.toFixed(2)} m (oran ${measuredAspect.toFixed(2)})`
      : `kuyu ağzı bandı dışı: ${shortM.toFixed(2)} × ${longM.toFixed(2)} m (oran ${measuredAspect.toFixed(2)} · beklenen ${band.sizeMin}–${band.sizeMax} m · oran ≤ ${band.maxAspect})`;
  }
  const coverage = num(ring?.coverage);
  const sides = Number(ring?.sides) || 0;
  const ringOk = ring?.measured === true
    && coverage !== null
    && coverage >= WALL_MIN_COVERAGE
    && sides === 4;
  const ringWhy = ring?.measured !== true
    ? (ring?.why || "ağız halkası ölçülmedi")
    : ringOk
      ? `dört yan kapalı · ${ring.why}`
      : `halka kapalı değil (${sides}/4 yan · kapsam ${(coverage ?? 0).toFixed(2)} · eşik ${WALL_MIN_COVERAGE})`;
  // Derinlik ÖLÇÜLÜR (satır/gövde yazar) ama kapıya girmez: gerekçe modül
  // başlığında — güçlü düşük sinyal modelde sığ derinlik üretiyor.
  const depthGate = tunnelDepthGate({ depth, depthKnown, referenceDepthM });
  // Derinlik metni NÖTR yazılır: `tunnelDepthGate.why` "tünel değil" der ve
  // burada kapı olmadığı için o cümle yanıltırdı.
  const depthText = depthGate.measured
    ? `derinlik ${depthGate.depthM} m · tur medyanı ${depthGate.referenceM ?? "—"} m (kapı değil)`
    : "derinlik ölçülmedi (kapı değil)";
  const ok = bandOk && ringOk;
  const why = ok
    ? `dikey yapı: kuyu ağzı ${bandWhy} · ${ringWhy} · ${depthText}`
    : [bandOk ? null : bandWhy, ringOk ? null : ringWhy].filter(Boolean).join(" · ");
  return {
    ok,
    measured: shortM !== null && ring?.measured === true,
    band: bandOk,
    ringOk,
    coverage,
    sides,
    depthGate,
    why: why || "dikey yapı kanıtı ölçülmedi",
  };
}
