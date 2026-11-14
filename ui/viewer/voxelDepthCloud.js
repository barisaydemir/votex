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
 */

/** Ölçülmüş sayılmayan derinlik: 0 ve negatif hücreler çizilmez. */
export const DEPTH_CLOUD_MIN_DEPTH_M = 0.05;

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
    const [baseR, baseG, baseB] = depthColor(depth);
    colors[i * 3] = 0.55 + (baseR - 0.55) * mix;
    colors[i * 3 + 1] = 0.55 + (baseG - 0.55) * mix;
    colors[i * 3 + 2] = 0.55 + (baseB - 0.55) * mix;

    // Parlaklık: ÖLÇÜLEN genliğin tur içi maksimuma oranı (0..1).
    const abs = Math.abs(Number(cell.magnetic) || 0);
    intensities[i] = maxAbs > 0 ? Math.min(1, abs / maxAbs) : 0;
  });

  return { count, positions, colors, intensities, widthM, lengthM, peakDepthM, maxAbs };
}

/** Ölçülmüş en küçük ayak izi (m): sıfır genişlikli tespit çizgi olarak kalmasın. */
export const ANOMALY_MIN_FOOTPRINT_M = 0.4;

/**
 * Tespitlerin ÖLÇÜLEN ayak izini yere iz düşümü + derinlik çubuğu olarak kur.
 *
 * Nokta işareti tek başına "ne kadar büyük / ne kadar derinde" demiyordu:
 * `widthM`/`lengthM` ölçülen ayak izi, `y` (ya da `depth`) ölçülen derinliktir.
 * Her tespit için 4 kenar (8 köşe) + 1 dikey çubuk (2 köşe) = 10 köşe.
 * Derinliği bilinmeyen tespit çizilmez (`depthKnown === false`).
 *
 * @param {Array} detections
 * @returns {{count:number, positions:Float32Array, colors:Float32Array}}
 */
export function buildAnomalyOutlines(detections = []) {
  const list = (Array.isArray(detections) ? detections : []).filter((det) => det && det.depthKnown !== false);
  const placed = [];
  for (const det of list) {
    const x = coord(det.x);
    const z = coord(det.z);
    const depth = Number.isFinite(Number(det.depth)) ? Number(det.depth) : -coord(det.y);
    if (x === null || z === null || !Number.isFinite(depth) || depth <= 0) continue;
    const widthM = Math.max(ANOMALY_MIN_FOOTPRINT_M, Number(det.widthM) || 0);
    const lengthM = Math.max(ANOMALY_MIN_FOOTPRINT_M, Number(det.lengthM) || 0);
    const kind = det.type === "void" ? "void" : "metal";
    placed.push({ x, z, depth, widthM, lengthM, kind });
  }

  const positions = new Float32Array(placed.length * 10 * 3);
  const colors = new Float32Array(placed.length * 10 * 3);
  placed.forEach((p, i) => {
    const color = ANOMALY_COLORS[p.kind];
    const hw = p.widthM / 2;
    const hl = p.lengthM / 2;
    const y = -p.depth;
    const corners = [
      [p.x - hw, y, p.z - hl],
      [p.x + hw, y, p.z - hl],
      [p.x + hw, y, p.z + hl],
      [p.x - hw, y, p.z + hl],
    ];
    const segments = [
      [corners[0], corners[1]],
      [corners[1], corners[2]],
      [corners[2], corners[3]],
      [corners[3], corners[0]],
      [[p.x, y, p.z], [p.x, 0, p.z]],
    ];
    segments.forEach((segment, s) => {
      segment.forEach((point, v) => {
        const index = (i * 10 + s * 2 + v) * 3;
        positions[index] = point[0];
        positions[index + 1] = point[1];
        positions[index + 2] = point[2];
        colors[index] = color[0];
        colors[index + 1] = color[1];
        colors[index + 2] = color[2];
      });
    });
  });
  return { count: placed.length, positions, colors };
}

/** Anomali renkleri: boşluk SOĞUK camgöbeği, metal SICAK kırmızı-turuncu. */
export const ANOMALY_COLORS = Object.freeze({
  void: Object.freeze([0.20, 0.85, 1.0]),
  metal: Object.freeze([1.0, 0.32, 0.12]),
});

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
    const kind = det.type === "void" ? "void" : "metal";
    placed.push({ kind, x, y, z });
  }

  const count = placed.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const intensities = new Float32Array(count);
  const kinds = new Array(count);
  placed.forEach((p, i) => {
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    const color = ANOMALY_COLORS[p.kind];
    colors[i * 3] = color[0];
    colors[i * 3 + 1] = color[1];
    colors[i * 3 + 2] = color[2];
    intensities[i] = 1;
    kinds[i] = p.kind;
  });
  return { count, positions, colors, intensities, kinds };
}
