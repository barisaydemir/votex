/**
 * voxelDepthCloud.js — GERÇEK ölçümden noktasal 3B derinlik bulutu.
 *
 * Kaynak: CANLI 3D analizinin `depth.depthGrid`i (`hybrid/depthAnalysis.js`).
 * Her hücre zaten ÖLÇÜLMÜŞ bir derinlik tahmini taşır (`depth`), kendi manyetik
 * değeri (`magnetic`) ve güveni (`confidence`) vardır. Bu modül o hücreleri
 * sahne koordinatına çevirir — YENİ BİR DERİNLİK HESABI YAPMAZ ve arada
 * değer uydurmaz (hücre yoksa nokta da yok).
 *
 * Eksen eşlemesi (tek kural — `liveScene` ile aynı):
 *   hücre.x (m, çerçeve içi)  → sahne X  = x − W/2
 *   hücre.y (m, çerçeve içi)  → sahne Z  = y − L/2
 *   hücre.depth (m, aşağı)    → sahne Y  = −depth
 *
 * Renk DERİNLİK bandından gelir (sığ sıcak → derin soğuk); parlaklık ÖLÇÜLEN
 * manyetik genliğin tur içi maksimuma oranıdır. İkisi de ölçümden türetilir.
 *
 * TESPİT RENGİ: sınıf rengi TEK kaynaktan (`STRUCTURE_COLORS`) okunur — bu
 * modülün kendi renk sabiti YOKTUR. Sınıf/iddia/güven metni
 * `hybrid/detectionClass.js`ten gelir; harita kendi sınıf kuralını yazmaz.
 */

import { STRUCTURE_COLORS } from "../hybrid/structureMeshes.js";
import { detectionClaim, detectionClassKey } from "../hybrid/detectionClass.js";
/** Ölçülmüş sayılmayan derinlik: 0 ve negatif hücreler çizilmez. */
export const DEPTH_CLOUD_MIN_DEPTH_M = 0.05;

/**
 * Defterdeki eksik tur sayısından GÖRSEL solma katsayısı (1 = taze).
 *
 * Bu katsayı ÖLÇÜM GENLİĞİNDEN AYRIDIR: shader eşiği `aIntensity`yi eler,
 * solma ise `aFade`yi. İkisi aynı sayıya çarpılınca solan nokta eşiğin altına
 * düşüp defter turu dolmadan yok oluyordu.
 */
export function radarAgeFade(ledger, { fallbackRetractPasses = 7, min = 0.15 } = {}) {
  const misses = Math.max(0, Number(ledger?.misses) || 0);
  if (misses <= 0) return 1;
  const retire = Math.max(2, Number(ledger?.retractPasses) || fallbackRetractPasses);
  return Math.max(min, 1 - misses / retire);
}

/** Derinlik bandı sınırları (m) — `depthAnalysis` bantlarıyla aynı. */
export const DEPTH_BAND_SHALLOW_M = 3;
export const DEPTH_BAND_MID_M = 10;

/**
 * Haritanın derinlik bandı etiketi (tek kaynak: yukarıdaki sabitler).
 * Panel kendi metre sınırlarını YAZMAZ; metni buradan okur.
 *
 * @returns {string} ör. `sığ 0–3 m · orta 3–10 m · derin 10 m+`
 */
export function depthBandLegendText() {
  const shallow = Number(DEPTH_BAND_SHALLOW_M).toLocaleString("tr-TR");
  const mid = Number(DEPTH_BAND_MID_M).toLocaleString("tr-TR");
  return `sığ 0–${shallow} m · orta ${shallow}–${mid} m · derin ${mid} m+`;
}

/**
 * Sığ → derin renk paleti (RGB 0..1). Isı haritası dili: sıcak = sığ.
 * @param {number} depthM
 * @returns {[number, number, number]}
 */
export function depthColor(depthM) {
  const d = Number(depthM);
  if (!Number.isFinite(d) || d <= 0) return [0.35, 0.45, 0.55];
  if (d < DEPTH_BAND_SHALLOW_M) {
    const t = Math.max(0, Math.min(1, d / DEPTH_BAND_SHALLOW_M));
    return [1.0, 0.72 - t * 0.32, 0.18 + t * 0.05];
  }
  if (d < DEPTH_BAND_MID_M) {
    const t = (d - DEPTH_BAND_SHALLOW_M) / (DEPTH_BAND_MID_M - DEPTH_BAND_SHALLOW_M);
    return [0.40 - t * 0.15, 0.85 - t * 0.10, 0.28 + t * 0.35];
  }
  const t = Math.max(0, Math.min(1, (d - DEPTH_BAND_MID_M) / 15));
  return [0.25 - t * 0.10, 0.75 - t * 0.30, 0.63 + t * 0.25];
}

/**
 * Analiz çıktısından ÖLÇÜLMÜŞ derinlik hücrelerini seç.
 *
 * Okunamayan derinlik (yok/boş/NaN/≤0) hücre atlanır — 0 m'ye yerleştirilmez.
 *
 * @param {{depth?: {depthGrid?: Array}}|null} analysis
 * @returns {Array} `depthGrid` hücreleri
 */
export function depthCellsFromAnalysis(analysis) {
  const grid = analysis?.depth?.depthGrid;
  if (!Array.isArray(grid)) return [];
  return grid.filter((cell) => {
    // Arka plan hücresi derinlik taşımaz (`depthMeasured:false`): 3B radar
    // yalnız ölçülebilir anomali hücrelerini çizer.
    if (cell?.depthMeasured === false) return false;
    const depth = Number(cell?.depth);
    return Number.isFinite(depth) && depth > DEPTH_CLOUD_MIN_DEPTH_M;
  });
}

/** Okunmuş koordinat: yokluk/bozuk değer `null` (0 uydurulmaz). */
function coord(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Hücrenin SAHNE koordinatı (m, merkezli) — TEK dönüşüm.
 *
 * · `worldX/worldY` varsa (hibrit füzyon) doğrudan metre.
 * · Canlı ızgara hücreleri (`gx/gy` + normalize `x/y` 0..1) çerçeveyle
 *   çarpılarak metreye çevrilir: harita metrajı ölçülen çerçeveden gelir.
 * · İkisi de yoksa (test/sentetik hücre) `x/y` metre kabul edilir.
 */
function cellMetres(cell, frame = null) {
  const worldX = coord(cell?.worldX);
  const worldY = coord(cell?.worldY);
  if (worldX !== null && worldY !== null) return { x: worldX, y: worldY };
  const x = coord(cell?.x);
  const y = coord(cell?.y);
  if (x === null || y === null) return null;
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const gridCell = Number.isInteger(cell?.gx) && Number.isInteger(cell?.gy);
  if (gridCell && Number.isFinite(widthM) && widthM > 0 && Number.isFinite(lengthM) && lengthM > 0) {
    return { x: x * widthM, y: y * lengthM };
  }
  return { x, y };
}

/**
 * ÖLÇÜLEN yayılım → harita çerçevesi (m).
 *
 * Çerçeve operatör metrajından değil, hücrelerin gerçek min/maks sınırından
 * kurulur: veri daralınca harita küçülür, yayılınca büyür. Tek hücrede sıfır
 * genişlik olmasın diye `minM` alt sınırı vardır; kenara `padM` pay eklenir.
 * Hücre yoksa `null` döner (uydurma çerçeve yok).
 *
 * @param {Array} depthCells
 * @param {{widthM?:number, lengthM?:number}|null} [frame] normalize hücreleri metreye çeviren çerçeve
 * @param {{padM?:number, minM?:number}} [options]
 * @returns {{widthM:number, lengthM:number, centerX:number, centerY:number, count:number}|null}
 */
export function measuredExtent(depthCells = [], frame = null, { padM = 0.5, minM = 1 } = {}) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const cell of Array.isArray(depthCells) ? depthCells : []) {
    const metres = cellMetres(cell, frame);
    if (!metres) continue;
    const { x, y } = metres;
    count += 1;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (count === 0) return null;
  const pad = Number.isFinite(padM) && padM >= 0 ? padM : 0.5;
  const floorM = Number.isFinite(minM) && minM > 0 ? minM : 1;
  return {
    widthM: Math.max(floorM, maxX - minX + pad * 2),
    lengthM: Math.max(floorM, maxY - minY + pad * 2),
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    count,
  };
}

/**
 * YETKİLİ ÇERÇEVE → harita ölçüsü (m).
 *
 * Radar HUD'u ve kamera pozu, hücrelerin yayılımına +1 m pay eklemek yerine
 * 3B/2B'nin kullandığı çerçevenin AYNISINI okur. Böylece ince izde (ör.
 * 10,8 × 2,0 m) üç görünüm aynı sayıyı yazar; hücre seyrekliği ölçüyü
 * büyütmez. Çerçeve geçersizse `null` (uydurma ölçü yok).
 *
 * @param {{widthM?:number, lengthM?:number}|null} frame
 * @returns {{widthM:number, lengthM:number, centerX:number, centerY:number,
 *   count:number}|null}
 */
export function frameExtent(frame = null) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  if (!(widthM > 0) || !(lengthM > 0)) return null;
  return { widthM, lengthM, centerX: widthM / 2, centerY: lengthM / 2, count: 0 };
}

/**
 * Hücre listesinden bulut verisi kur (Three.js'e bağımlı değil — test edilebilir).
 *
 * @param {{depthCells?: Array, frame?: {widthM?:number, lengthM?:number}|null,
 *   center?: {xM?:number, yM?:number}|null,
 *   extent?: {widthM?:number, lengthM?:number}|null}} options
 * @returns {{count:number, positions:Float32Array, colors:Float32Array,
 *   intensities:Float32Array, widthM:number, lengthM:number,
 *   peakDepthM:number, maxAbs:number}}
 */
export function buildDepthCloudData({ depthCells = [], frame = null, center = null, extent = null } = {}) {
  const list = (Array.isArray(depthCells) ? depthCells : []).filter((cell) => {
    const depth = Number(cell?.depth);
    const metres = cellMetres(cell, frame);
    return Number.isFinite(depth) && depth > DEPTH_CLOUD_MIN_DEPTH_M && metres !== null;
  });

  // Çerçeve: operatör metrajı verilmişse o; verilmemişse ÖLÇÜLEN yayılım.
  let widthM = Number(extent?.widthM ?? frame?.widthM);
  let lengthM = Number(extent?.lengthM ?? frame?.lengthM);
  const measuredMaxX = list.reduce((m, c) => Math.max(m, cellMetres(c, frame)?.x ?? 0), 0);
  const measuredMaxY = list.reduce((m, c) => Math.max(m, cellMetres(c, frame)?.y ?? 0), 0);
  if (!Number.isFinite(widthM) || widthM <= 0) widthM = Math.max(measuredMaxX, 1);
  if (!Number.isFinite(lengthM) || lengthM <= 0) lengthM = Math.max(measuredMaxY, 1);

  let maxAbs = 0;
  let peakDepthM = 0;
  for (const cell of list) {
    const abs = Math.abs(Number(cell.magnetic) || 0);
    if (abs > maxAbs) maxAbs = abs;
    const depth = Number(cell.depth);
    if (depth > peakDepthM) peakDepthM = depth;
  }

  // Merkez: ÖLÇÜLEN yayılımın ortası verilirse harita oraya ortalanır (çerçeve
  // metrajı büyük olsa da veri sağda/köşede kalmaz). Verilmezse eski kural.
  const centerX = Number.isFinite(Number(center?.xM)) ? Number(center.xM) : widthM / 2;
  const centerY = Number.isFinite(Number(center?.yM)) ? Number(center.yM) : lengthM / 2;

  const count = list.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const intensities = new Float32Array(count);
  const fades = new Float32Array(count);

  list.forEach((cell, i) => {
    const metres = cellMetres(cell, frame);
    const x = metres.x;
    const y = metres.y;
    const depth = Number(cell.depth);
    positions[i * 3] = x - centerX;
    positions[i * 3 + 1] = -depth;
    positions[i * 3 + 2] = y - centerY;

    // GÜVEN KODU: ölçülen güven varsa renk nötre doğru soluklaşır (düşük güven =
    // soluk nokta). Güven yoksa renk DEĞİŞMEZ — "güven" uydurulmaz.
    const confidence = Number(cell?.confidence);
    const mix = Number.isFinite(confidence) ? 0.35 + 0.65 * Math.max(0, Math.min(1, confidence)) : 1;
    // SİNYAL KESİLDİĞİNDE YUMUŞAK SOLMA: defter hücreyi 6 tur korur; her eksik
    // turda renk/opaklık biraz düşer (7. turda düşer). Ani kaybolma yok.
    // Solma `fades`te tutulur; `intensities` ÖLÇÜLEN genlik olarak kalır ki
    // shader eşiği (`uThreshold`) taze ölçümü elerken yaşlanan noktayı silmesin.
    const fade = radarAgeFade(cell?.radarLedger, { fallbackRetractPasses: 7 });
    fades[i] = fade;
    const lit = mix * fade;
    const [baseR, baseG, baseB] = depthColor(depth);
    colors[i * 3] = 0.55 + (baseR - 0.55) * lit;
    colors[i * 3 + 1] = 0.55 + (baseG - 0.55) * lit;
    colors[i * 3 + 2] = 0.55 + (baseB - 0.55) * lit;

    // Parlaklık: ÖLÇÜLEN genliğin tur içi maksimuma oranı (0..1).
    const abs = Math.abs(Number(cell.magnetic) || 0);
    intensities[i] = maxAbs > 0 ? Math.min(1, abs / maxAbs) : 0;
  });

  return { count, positions, colors, intensities, fades, widthM, lengthM, peakDepthM, maxAbs };
}

/** Ölçülmüş en küçük ayak izi (m): sıfır genişlikli tespit çizgi olarak kalmasın. */
export const ANOMALY_MIN_FOOTPRINT_M = 0.4;

/**
 * Tespit sınıfının RGB rengi — TEK palet `STRUCTURE_COLORS`.
 * Tanınmayan tür sınıf değildir: nötr gri (uydurma sınıf rengi yok).
 * @param {Object} det
 * @returns {[number, number, number]} 0..1
 */
export function anomalyClassRgb(det = {}) {
  const key = detectionClassKey(det);
  const hex = STRUCTURE_COLORS[key];
  if (!Number.isFinite(hex)) return [0.82, 0.86, 0.9];
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/**
 * Tespitin ÖLÇÜLEN derinliği (m) — ayak izi/çubuk ve dilim süzgeci aynı
 * kuralı okur. `depth` yoksa sahne `y` ekseninden okunur; ölçülemeyen
 * (depthKnown=false, negatif/sıfır) tespit `null` döner.
 *
 * @param {object} det
 * @returns {number|null}
 */
export function anomalyDepthM(det) {
  if (!det || det.depthKnown === false) return null;
  const raw = Number(det.depth);
  const depth = Number.isFinite(raw) ? raw : -coord(det.y);
  if (!Number.isFinite(depth) || depth <= 0) return null;
  return depth;
}

/**
 * Saha dilimi için tespitleri derinlik aralığına süz — TEK kural.
 *
 * Aralık yoksa yalnız derinliği ölçülmüş tespitler döner (çizim yolu aynı).
 * Sınırlar shader ile aynı: `from <= depth <= to`.
 *
 * @param {Array} detections
 * @param {{fromM?:number,toM?:number}|null} range
 * @returns {Array}
 */
export function filterAnomaliesByDepthRange(detections = [], range = null) {
  const list = (Array.isArray(detections) ? detections : [])
    .filter((det) => det && det.depthKnown !== false);
  const fromM = Number(range?.fromM);
  const toM = Number(range?.toM);
  if (!Number.isFinite(fromM) || !Number.isFinite(toM) || toM <= fromM) return list;
  return list.filter((det) => {
    const depth = anomalyDepthM(det);
    return depth !== null && depth >= fromM && depth <= toM;
  });
}

/**
 * Tespitlerin ÖLÇÜLEN ayak izini yere iz düşümü + derinlik çubuğu olarak kur.
 *
 * Nokta işareti tek başına "ne kadar büyük / ne kadar derinde" demiyordu:
 * `widthM`/`lengthM` ölçülen ayak izi, `y` (ya da `depth`) ölçülen derinliktir.
 * Her tespit için 4 kenar (8 köşe) + 1 dikey çubuk (2 köşe) = 10 köşe.
 * Derinliği bilinmeyen tespit çizilmez (`depthKnown === false`).
 *
 * GÜVEN BİÇİMLE KODLANIR (renk sınıfa aittir):
 *   · sınıf güveni ölçülmüş (YAPI / METAL / BOŞLUK) → dolu kutu + çubuk
 *   · YAPI ADAYI (eşik altı simetri)      → KESİKLİ kenar + soluk renk
 *   · SINIF BELİRSİZ (simetri ölçülemedi) → kutu YOK (yalnız nokta + "?")
 *
 * @param {Array} detections
 * @param {{fromM?:number,toM?:number}|null} [range] — saha dilimi; verilirse
 *   dikey çubuk aralığın dışına TAŞMAZ (üst ucu `-fromM`de biter).
 * @returns {{count:number, positions:Float32Array, colors:Float32Array}}
 */
export function buildAnomalyOutlines(detections = [], range = null) {
  const rangeFromM = Number(range?.fromM);
  const rangeToM = Number(range?.toM);
  const slice = Number.isFinite(rangeFromM) && Number.isFinite(rangeToM) && rangeToM > rangeFromM
    ? { fromM: rangeFromM }
    : null;
  const list = (Array.isArray(detections) ? detections : []).filter((det) => det && det.depthKnown !== false);
  const placed = [];
  for (const det of list) {
    const x = coord(det.x);
    const z = coord(det.z);
    const depth = anomalyDepthM(det);
    if (x === null || z === null || depth === null) continue;
    const widthM = Math.max(ANOMALY_MIN_FOOTPRINT_M, Number(det.widthM) || 0);
    const lengthM = Math.max(ANOMALY_MIN_FOOTPRINT_M, Number(det.lengthM) || 0);
    const claim = detectionClaim(det);
    // Ölçülemeyen sınıfa kutu çizilmez: kutu "sınıf ölçüldü" demek olurdu.
    if (claim.state === "unknown") continue;
    placed.push({
      x, z, depth, widthM, lengthM,
      kind: detectionClassKey(det),
      dashed: claim.state === "candidate",
      // Aday soluk; ayrıca defterde eksik tur arttıkça soluklaşır (kaybolma
      // anı görünür olur, nesne turu dolmadan silinmez).
      dim: (claim.state === "candidate" ? 0.55 : 1) * radarAgeFade(det?.ledger, { fallbackRetractPasses: 12 }),
    });
  }

  const vertices = [];
  for (const p of placed) {
    const [r, g, b] = anomalyClassRgb({ type: p.kind });
    const color = [r * p.dim, g * p.dim, b * p.dim];
    const pushSegment = (a, c) => {
      vertices.push({ point: a, color }, { point: c, color });
    };
    const hw = p.widthM / 2;
    const hl = p.lengthM / 2;
    const y = -p.depth;
    const corners = [
      [p.x - hw, y, p.z - hl],
      [p.x + hw, y, p.z - hl],
      [p.x + hw, y, p.z + hl],
      [p.x - hw, y, p.z + hl],
    ];
    const edges = [
      [corners[0], corners[1]],
      [corners[1], corners[2]],
      [corners[2], corners[3]],
      [corners[3], corners[0]],
    ];
    if (p.dashed) {
      // Kesikli kenar: her kenar 4 parçaya bölünür, aralarında boşluk kalır.
      const DASHES = 4;
      for (const [a, c] of edges) {
        for (let d = 0; d < DASHES; d += 1) {
          const t0 = d / DASHES;
          const t1 = t0 + 0.55 / DASHES;
          pushSegment(
            [a[0] + (c[0] - a[0]) * t0, a[1] + (c[1] - a[1]) * t0, a[2] + (c[2] - a[2]) * t0],
            [a[0] + (c[0] - a[0]) * t1, a[1] + (c[1] - a[1]) * t1, a[2] + (c[2] - a[2]) * t1],
          );
        }
      }
    } else {
      for (const [a, c] of edges) pushSegment(a, c);
    }
    // Saha diliminde çubuk yalnız aralığın içinde kalır; üst uç yüzeye değil
    // dilimin sığ sınırına iner (aralık dışında hat bırakılmaz).
    const barTopY = slice ? Math.min(0, -slice.fromM) : 0;
    if (Math.abs(barTopY - y) > 1e-6) {
      pushSegment([p.x, y, p.z], [p.x, barTopY, p.z]);
    }
  }

  const positions = new Float32Array(vertices.length * 3);
  const colors = new Float32Array(vertices.length * 3);
  vertices.forEach((vertex, i) => {
    positions[i * 3] = vertex.point[0];
    positions[i * 3 + 1] = vertex.point[1];
    positions[i * 3 + 2] = vertex.point[2];
    colors[i * 3] = vertex.color[0];
    colors[i * 3 + 1] = vertex.color[1];
    colors[i * 3 + 2] = vertex.color[2];
  });
  return { count: placed.length, positions, colors };
}

/**
 * SINIF BELİRSİZ tespitlerin "?" etiketi konumları (kutu çizilmez).
 * @param {Array} detections
 * @returns {Array<{x:number,y:number,z:number}>}
 */
export function unknownAnomalyPositions(detections = []) {
  const out = [];
  for (const det of Array.isArray(detections) ? detections : []) {
    if (!det || det.depthKnown === false) continue;
    if (detectionClaim(det).state !== "unknown") continue;
    const x = coord(det.x);
    const y = coord(det.y);
    const z = coord(det.z);
    if (x === null || y === null || z === null) continue;
    out.push({ x, y, z });
  }
  return out;
}

/**
 * Tespitleri haritaya konacak işaretlere çevir (boşluk / metal).
 *
 * Tespit koordinatı (`x`, `y`, `z`) ZATEN sahne uzayındadır (merkezli metre);
 * derinlik bulutu da `worldX/worldY` ile aynı uzayda çizilir — ikinci bir
 * çerçeve dönüşümü yapılmaz. Derinliği ÖLÇÜLEMEYEN tespit haritaya konmaz
 * (`depthKnown === false`): 5 m'lik nötr yerleşim değeri ölçüm gibi çizilmez.
 *
 * @param {Array} detections
 * @returns {{count:number, positions:Float32Array, colors:Float32Array,
 *   intensities:Float32Array, kinds:string[]}}
 */
export function buildAnomalyPoints(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  const placed = [];
  for (const det of list) {
    if (!det || det.depthKnown === false) continue;
    const x = coord(det.x);
    const z = coord(det.z);
    const y = coord(det.y);
    if (x === null || z === null || y === null) continue;
    // Dört sınıf ayrı: ODA/TÜNEL/METAL/BOŞLUK (oda+tünel artık "metal" değil).
    placed.push({ kind: detectionClassKey(det), det, x, y, z });
  }

  const count = placed.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const intensities = new Float32Array(count);
  const fades = new Float32Array(count);
  const kinds = new Array(count);
  placed.forEach((p, i) => {
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    // Sınıf rengi TEK paletten; tanınmayan tür nötr gri (sınıf iddiası yok).
    const color = anomalyClassRgb(p.det);
    colors[i * 3] = color[0];
    colors[i * 3 + 1] = color[1];
    colors[i * 3 + 2] = color[2];
    // İşaret eşiğe takılmasın: ölçüm 1, yaş solması ayrı `fades` kanalında.
    intensities[i] = 1;
    fades[i] = radarAgeFade(p.det?.ledger, { fallbackRetractPasses: 12 });
    kinds[i] = p.kind;
  });
  return { count, positions, colors, intensities, fades, kinds };
}
