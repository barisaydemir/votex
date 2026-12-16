/**
 * thermalGround.js — 8×8 TERMAL DİZİYİ ZEMİNE İZDÜŞÜRME (saf, DOM'suz, testli).
 *
 * Neden "3D bulut" değil zemin haritası: dizinin pikselleri DERİNLİK taşımaz;
 * yalnız yüzey sıcaklığı görür. Geometri ÖLÇÜLEN üç şeyden kurulur:
 *  - duruş: ivme (#1–#3) yukarıyı, pusula (#7–#9) kuzeyi verir (aynı 9-DOF
 *    IMU, eksenler paralel varsayılır). Tam vektörle çalışılır → yana yatma
 *    (roll) da hesaba girer;
 *  - yükseklik: lidar (#12) + eğim, kural `sensorHeight.js` (20–200 cm,
 *    eğim ≥ 20°); kapı geçmezse operatörün girdiği yedek yükseklik;
 *  - ışın: pikselin görüş açısı içindeki yeri.
 * Her pikselin ışını zemin düzlemiyle (z = −yükseklik) kesilir.
 *
 * CİHAZ EKSENLERİ (2026-12-15 ölçümleri): cihaz düz tutulunca #2 düşey
 * (yukarı = +y), lidar ön eksende ve eğim = atan2(#3, #2) aşağı bakarken
 * artı → ileri = −z, sağ = +x (sağ el kuralı). Termal dizinin lidarla aynı
 * yöne baktığı VARSAYILIR.
 *
 * DOĞRULANMAMIŞ VARSAYIMLAR (ayarla değiştirilir, sessiz sabit değil):
 *  - görüş açısı `fovDeg` (8×8 dizilerde yaygın 60°);
 *  - dizinin cihaz üstündeki yönü (`rotation` 0/90/180/270, `mirror`);
 *  - pusula ekseninin işareti (`headingSign`; sağa dönünce harita sola
 *    kayıyorsa −1).
 * Doğrulama testi: sıcak cisim lidarın önünde sağa ve yukarı geçirilir.
 *
 * Konum: operatör YERİNDE durur (ayakta tarama). Yürüyüş izi bağlanmadı —
 * Gemlik kayıtlarında adım izi güvenilmez çıktı. Harita, ilk karenin baktığı
 * yön "ileri" (+y) olacak biçimde döndürülür; mutlak kuzey iddiası yoktur.
 */

import { sensorHeightOfRow } from "./sensorHeight.js";
import { THERMAL_SIDE, THERMAL_UNIT_C } from "./thermalView.js";

export const THERMAL_GROUND_DEFAULTS = Object.freeze({
  fovDeg: 60,
  rotation: 0,
  mirror: false,
  headingSign: 1,
  fallbackHeightCm: 100,
  cellM: 0.1,
});
/** Bu uzaklığın ötesine düşen ışın atılır (piksel ayak izi çok büyür). */
export const MAX_GROUND_RANGE_M = 5;
/** Işın yatayın en az bu kadar altına bakmalı (z bileşeni). */
const MIN_DOWN = 0.08;
/** Piksel iz yarıçapı sınırı (m): uzak/yatık ışının izi bunun ötesine yayılmaz. */
export const MAX_FOOTPRINT_M = 0.6;
/** Pusulanın yatay payı bunun altındaysa yön okunamaz. */
const MIN_HORIZONTAL_SHARE = 0.2;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => Math.sqrt(dot(a, a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const finite3 = (v) => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => Number.isFinite(Number(x)));

/** Cihaz çerçevesinde ileri / sağ / üst eksenleri. */
const FORWARD = [0, 0, -1];
const RIGHT = [1, 0, 0];
const UP = [0, 1, 0];

/**
 * Dünya eksenlerinin (Doğu, Kuzey, Yukarı) cihaz çerçevesindeki karşılığı.
 * @param {number[]} head 12 kanal
 * @param {{mag?: number[]|null}} [opts] kalibre pusula vektörü (yoksa ham #7–#9)
 * @returns {{ok:boolean, E?:number[], N?:number[], U?:number[], reason:string}}
 */
export function deviceBasis(head, { mag = null } = {}) {
  const a = Array.isArray(head) ? head.slice(0, 3).map(Number) : null;
  const m = finite3(mag) ? mag.slice(0, 3).map(Number) : Array.isArray(head) ? head.slice(6, 9).map(Number) : null;
  if (!finite3(a) || !finite3(m)) return { ok: false, reason: "ivme/pusula eksik" };
  const la = norm(a);
  const lm = norm(m);
  if (!(la > 0) || !(lm > 0)) return { ok: false, reason: "ivme/pusula sıfır" };
  const U = scale(a, 1 / la);
  const horizontal = sub(m, scale(U, dot(m, U)));
  const lh = norm(horizontal);
  if (lh / lm < MIN_HORIZONTAL_SHARE) return { ok: false, reason: "pusula neredeyse düşey" };
  const N = scale(horizontal, 1 / lh);
  const E = cross(N, U);
  return { ok: true, E, N, U, reason: "" };
}

/** Piksel (sıra, sütun) → dizinin ayarlanan yönüne göre (sıra, sütun). */
export function orientPixel(row, col, { rotation = 0, mirror = false } = {}) {
  const last = THERMAL_SIDE - 1;
  let r = row;
  let c = mirror ? last - col : col;
  const turns = ((Math.round(Number(rotation) / 90) % 4) + 4) % 4;
  for (let i = 0; i < turns; i += 1) [r, c] = [c, last - r];
  return [r, c];
}

/** Pikselin cihaz çerçevesindeki ışın yönü (birim değil). */
export function pixelRayDevice(row, col, { fovDeg = 60, rotation = 0, mirror = false } = {}) {
  const [r, c] = orientPixel(row, col, { rotation, mirror });
  const half = THERMAL_SIDE / 2;
  const fov = (Number(fovDeg) * Math.PI) / 180;
  const u = Math.tan(((c + 0.5 - half) / THERMAL_SIDE) * fov);
  const v = Math.tan(((half - r - 0.5) / THERMAL_SIDE) * fov);
  return [FORWARD[0] + u * RIGHT[0] + v * UP[0], FORWARD[1] + u * RIGHT[1] + v * UP[1], FORWARD[2] + u * RIGHT[2] + v * UP[2]];
}

/** Cihaz vektörü → dünya (Doğu, Kuzey, Yukarı). */
function toWorld(d, basis, headingSign) {
  return [Math.sign(headingSign || 1) * dot(d, basis.E), dot(d, basis.N), dot(d, basis.U)];
}

/** İleri eksenin dünya azimutu (derece, kuzeyden saat yönü). */
export function forwardAzimuthDeg(basis, headingSign = 1) {
  const w = toWorld(FORWARD, basis, headingSign);
  if (Math.hypot(w[0], w[1]) < 1e-6) return null;
  return ((Math.atan2(w[0], w[1]) * 180) / Math.PI + 360) % 360;
}

/**
 * Bir termal güncellemenin TAZE piksellerini zemine düşürür.
 *
 * @param {{pixels:Array<number|null>, age?:number[], head:number[]}} update
 * @param {object} [opts] `THERMAL_GROUND_DEFAULTS` + `mag` (kalibre pusula) +
 *   `refAzimuthDeg` (haritanın "ileri" yönü; yoksa bu karenin yönü)
 * @returns {{ok:boolean, reason:string, points:Array<{x:number,y:number,c:number,k:number}>,
 *   heightCm:number|null, heightSource:"lidar"|"yedek"|null, tiltDeg:number|null,
 *   azimuthDeg:number|null, aim:{x:number,y:number}|null}}
 */
export function projectThermalFrame(update, opts = {}) {
  const o = { ...THERMAL_GROUND_DEFAULTS, ...opts };
  const head = Array.isArray(update?.head) ? update.head.map(Number) : null;
  const empty = (reason, extra = {}) => ({
    ok: false, reason, points: [], heightCm: null, heightSource: null, tiltDeg: null, azimuthDeg: null, aim: null, ...extra,
  });
  if (!head || head.length < 12) return empty("satır başı yok");
  const basis = deviceBasis(head, { mag: o.mag });
  if (!basis.ok) return empty(basis.reason);
  const h = sensorHeightOfRow(head);
  const lidarOk = h.ok === true;
  const heightCm = lidarOk ? h.heightCm : Number(o.fallbackHeightCm);
  if (!(heightCm > 0)) return empty("yükseklik yok");
  const heightM = heightCm / 100;
  const azimuthDeg = forwardAzimuthDeg(basis, o.headingSign);
  const ref = Number.isFinite(o.refAzimuthDeg) ? o.refAzimuthDeg : azimuthDeg ?? 0;
  // Haritayı "ileri" = +y olacak biçimde döndür.
  const rot = (ref * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  // Bir pikselin açısal boyu; zemindeki izi uzaklık × açı, yatık ışında
  // menzil boyunca 1/sin(yükseliş) kadar uzar → iz yarıçapı ikisinin ortası.
  const pixelRad = ((Number(o.fovDeg) * Math.PI) / 180) / THERMAL_SIDE;
  const place = (w) => {
    const len = norm(w);
    if (w[2] > -MIN_DOWN * len) return null;
    const s = heightM / -w[2];
    const e = w[0] * s;
    const n = w[1] * s;
    if (Math.hypot(e, n) > MAX_GROUND_RANGE_M) return null;
    const range = s * len;
    const across = range * pixelRad;
    const along = across / (-w[2] / len);
    const r = Math.min(MAX_FOOTPRINT_M, 0.5 * Math.sqrt(across * along));
    return { x: e * cos - n * sin, y: e * sin + n * cos, r };
  };
  const tiltDeg = (Math.asin(Math.max(-1, Math.min(1, -dot(FORWARD, basis.U)))) * 180) / Math.PI;
  const base = {
    heightCm,
    heightSource: lidarOk ? "lidar" : "yedek",
    tiltDeg,
    azimuthDeg,
    aim: place(toWorld(FORWARD, basis, o.headingSign)),
  };
  const pixels = Array.isArray(update?.pixels) ? update.pixels : [];
  const age = Array.isArray(update?.age) ? update.age : [];
  const points = [];
  for (let k = 0; k < THERMAL_SIDE * THERMAL_SIDE; k += 1) {
    const raw = pixels[k];
    if (raw == null || !Number.isFinite(Number(raw))) continue;
    if (age.length && Number(age[k]) !== 0) continue;
    const ray = pixelRayDevice(Math.floor(k / THERMAL_SIDE), k % THERMAL_SIDE, o);
    const p = place(toWorld(ray, basis, o.headingSign));
    if (p) points.push({ ...p, c: Number(raw) * THERMAL_UNIT_C, k });
  }
  if (!points.length) return { ok: false, reason: "ışınlar zemine düşmüyor (cihaz aşağı bakmalı)", points, ...base };
  return { ok: true, reason: "", points, ...base };
}

/** Zemin haritasında tutulan en çok hücre; çizim tavanı da bu değerdir. */
export const THERMAL_GROUND_MAX_CELLS = 40000;
/**
 * Zemin hücrelerinde biriken sıcaklık haritası. Her okuma pikselin zemindeki
 * iz alanına (`r`) yayılır; hücre son okumaların yarı yarıya ortalamasını ve
 * son okunma anını tutar. Hücreyi daha dar izle (daha yakından) görmüş okuma
 * varsa, ondan iki kat geniş izli okuma o hücreyi DEĞİŞTİRMEZ — uzaktan
 * bulanık bakış yakın ölçümü silmez.
 *
 * Hücre tavanı (`maxCells`): tavan dolunca EN ESKİ hücre atılır. Depo ve
 * `stats()` aynı kümeyi okur; çizim tavanı da bu sayıdır — ekranda olmayan
 * hücre lejantı/aralığı etkilemez.
 */
export function createThermalGroundMap({ cellM = THERMAL_GROUND_DEFAULTS.cellM, maxCells = THERMAL_GROUND_MAX_CELLS } = {}) {
  const cells = new Map();
  const limit = Number.isFinite(Number(maxCells)) && Number(maxCells) > 0 ? Math.floor(Number(maxCells)) : THERMAL_GROUND_MAX_CELLS;
  let version = 0;
  return {
    cellM,
    maxCells: limit,
    add(points, tMs = 0) {
      for (const p of points || []) {
        const r = Math.max(cellM / 2, Number(p.r) || 0);
        const ci = Math.round(p.x / cellM);
        const cj = Math.round(p.y / cellM);
        const span = Math.ceil(r / cellM);
        for (let i = ci - span; i <= ci + span; i += 1) {
          for (let j = cj - span; j <= cj + span; j += 1) {
            if (i !== ci || j !== cj) {
              if (Math.hypot(i * cellM - p.x, j * cellM - p.y) > r) continue;
            }
            const key = `${i},${j}`;
            const cell = cells.get(key);
            if (!cell) {
              if (cells.size >= limit) cells.delete(cells.keys().next().value);
              cells.set(key, { x: i * cellM, y: j * cellM, c: p.c, t: tMs, n: 1, r });
              continue;
            }
            if (r > 2 * cell.r) continue;
            cell.c = (cell.c + p.c) / 2;
            cell.t = tMs;
            cell.n += 1;
            cell.r = Math.min(cell.r, r);
            // Güncellenen hücre en taze konuma taşınır; tavan dolunca gerçekten en eski düşer.
            cells.delete(key);
            cells.set(key, cell);
          }
        }
      }
      if (points?.length) version += 1;
    },
    cells() {
      return [...cells.values()];
    },
    stats() {
      let min = Infinity;
      let max = -Infinity;
      for (const cell of cells.values()) {
        if (cell.c < min) min = cell.c;
        if (cell.c > max) max = cell.c;
      }
      return cells.size ? { count: cells.size, minC: min, maxC: max } : { count: 0, minC: null, maxC: null };
    },
    version: () => version,
    reset() {
      cells.clear();
      version += 1;
    },
  };
}
