/**
 * vectorEdges.js — BOŞLUK KENARI = bx/by/bz VEKTÖRÜNÜN KOMŞU HÜCRELER ARASI
 * DEĞİŞİMİ (saf, DOM'suz, testli).
 *
 * Neden ayrı: düşük |B| değeri boşluk DEĞİLDİR; boşluğun kendisi manyetik güç
 * üretmez. Ölçülen şey kenardaki alan değişimidir: xyz düzleminde komşu
 * hücrelerin B vektörü ne kadar farklıysa sınır o kadar belirgindir. Bu modül
 * yalnız vektörü olan hücreleri kullanır; tek kanallı |B| akışında vektör
 * olmadığı için kenar ÜRETMEZ (uydurma yok).
 *
 * Sözleşme:
 *  - Girdi hücreleri `{gx, gy, mag:[bx,by,bz]}` taşır (`buildDataGrid` yazar).
 *  - Kenar gücü = vektör bileşenlerinin x/y yönündeki sonlu farklarının
 *    Frobenius normu (nT / hücre). Merkezi fark; bir komşu yoksa tek yanlı fark.
 *  - Eşik ROBUST: medyan + `VECTOR_EDGE_K` × 1,4826·MAD. Düz alanda güç 0,
 *    eşik 0 → kenar YOK. Tekdüze gradyanda (MAD 0) eşik medyanın 1,5 katıdır;
 *    her hücre sınır sayılmaz.
 *  - Çıktı `segments`: hücre sınırlarının normalize (0..1) kenar parçaları —
 *    sahne bunları metreye çevirip çizer. Segment = kenar hücresinin, kenar
 *    olmayan komşusuna bakan kenarı.
 */

/**
 * PROTON'DA KAPALI (2026-12-15): bx/by/bz rolü #4–#6'ya bağlı ve bu üç kanal
 * JİROSKOPTUR (cihaz dururken 0, dönünce sıçrar, mıknatısa tepkisiz). Ölçüldü
 * (3 gerçek kayıt): kenar gücü jiroskop büyüklüğüyle r 0,50–0,75, #10 farkıyla
 * r −0,05–0,20; kaşık kaydında cihaz kıpırdamadan 11 "boşluk grubu". Yani
 * kenarlar dönüş/sarsıntı izidir. Canlı yüzey bu modülü ÇAĞIRMAZ
 * (`disabledVectorEdges`); modül gerçek üç eksenli manyetometre için durur.
 */
export const VECTOR_EDGE_GYRO_NOTE = "#4–#6 jiroskop, manyetik vektör değil";

/**
 * Kapalı kenar sonucu — `vectorEdgeSegments` ile AYNI biçim, sebep taşır.
 * @param {string} reason
 */
export function disabledVectorEdges(reason = VECTOR_EDGE_GYRO_NOTE) {
  return { segments: [], edgeCells: 0, vectorCells: 0, gaps: [], disabled: reason };
}

/** Robust eşik çarpanı (medyan + k·σ_robust). */
export const VECTOR_EDGE_K = 2.5;

/** Kenar iddiası için en az vektörlü hücre. */
export const VECTOR_EDGE_MIN_VECTOR_CELLS = 8;

/** Kenar iddiası için en az kenar hücresi. */
export const VECTOR_EDGE_MIN_CELLS = 3;

/**
 * Durum satırı özeti — sayı TEK yerden (`vectorEdgeSegments`) gelir.
 * Kenar yoksa "0" yazılır: "0 boşluk" cümlesi kenarın ölçülmediği sanılmasın.
 * Vektör hiç yoksa uydurma sayı yerine sebep yazılır.
 *
 * @param {{edgeCells?:number,segments?:Array,vectorCells?:number}|null} edges
 * @returns {string}
 */
export function vectorEdgeSummaryText(edges) {
  if (!edges || typeof edges !== "object") return "";
  if (edges.disabled) return `boşluk kenarı: kapalı (${edges.disabled})`;
  const vectorCells = Number(edges.vectorCells);
  const edgeCells = Number(edges.edgeCells);
  const lines = Array.isArray(edges.segments) ? edges.segments.length : 0;
  if (!(vectorCells > 0)) return "boşluk kenarı: yok (bx/by/bz eşlenmemiş)";
  if (!(edgeCells > 0)) return "boşluk kenarı: 0";
  return `boşluk kenarı: ${edgeCells} hücre · ${lines} çizgi`;
}

function median(values) {
  const list = (Array.isArray(values) ? values : []).filter(Number.isFinite).sort((a, b) => a - b);
  if (list.length === 0) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function finiteVector(cell) {
  const raw = Array.isArray(cell?.mag) ? cell.mag : null;
  if (!raw || raw.length < 3) return null;
  const values = raw.slice(0, 3).map(Number);
  return values.every(Number.isFinite) ? values : null;
}

function cellKey(gx, gy) {
  return `${gx},${gy}`;
}

/**
 * Hücre başına vektör gradyan gücü.
 *
 * @param {Array<{gx?:number,gy?:number,x?:number,y?:number,mag?:number[]}>} cells
 * @param {{gridRes?:number}} [input]
 * @returns {{strengths:Map<string,number>, vectorCells:number, gridRes:number}}
 */
export function vectorEdgeStrengths(cells, { gridRes = 0 } = {}) {
  const list = Array.isArray(cells) ? cells : [];
  let res = Math.floor(Number(gridRes));
  if (!(res > 0)) {
    let max = 0;
    for (const cell of list) {
      const gx = Math.floor(Number(cell?.gx));
      const gy = Math.floor(Number(cell?.gy));
      if (Number.isFinite(gx)) max = Math.max(max, gx + 1);
      if (Number.isFinite(gy)) max = Math.max(max, gy + 1);
    }
    res = max;
  }
  const vectors = new Map();
  for (const cell of list) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const vector = finiteVector(cell);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || !vector) continue;
    vectors.set(cellKey(gx, gy), vector);
  }
  const strengths = new Map();
  for (const [key, vector] of vectors) {
    const [gx, gy] = key.split(",").map(Number);
    const left = vectors.get(cellKey(gx - 1, gy));
    const right = vectors.get(cellKey(gx + 1, gy));
    const down = vectors.get(cellKey(gx, gy - 1));
    const up = vectors.get(cellKey(gx, gy + 1));
    const derivative = (a, b) => {
      if (!a && !b) return [0, 0, 0];
      if (a && b) return [0, 1, 2].map((i) => (b[i] - a[i]) / 2);
      const other = a || b;
      const sign = b ? 1 : -1;
      return [0, 1, 2].map((i) => sign * (other[i] - vector[i]));
    };
    const dx = derivative(left, right);
    const dy = derivative(down, up);
    const strength = Math.hypot(dx[0], dx[1], dx[2], dy[0], dy[1], dy[2]);
    if (Number.isFinite(strength)) strengths.set(key, strength);
  }
  return { strengths, vectorCells: vectors.size, gridRes: res };
}

/**
 * Vektör kenar segmentleri ve bu kenardan türeyen boşluk grupları.
 *
 * @param {Array} cells — `{gx, gy, mag:[bx,by,bz]}`
 * @param {{gridRes?:number, frame?:{widthM?:number,lengthM?:number}|null}} [input]
 *   `frame` verilmezse grupların metre ölçüsü `null` kalır.
 * @returns {{segments:Array<{x1:number,y1:number,x2:number,y2:number}>,
 *   edgeCells:number, vectorCells:number, gaps:Array}}
 */
export function vectorEdgeSegments(cells, { gridRes = 0, frame = null } = {}) {
  const { strengths, vectorCells, gridRes: res } = vectorEdgeStrengths(cells, { gridRes });
  const none = { segments: [], edgeCells: 0, vectorCells, gaps: [] };
  if (vectorCells < VECTOR_EDGE_MIN_VECTOR_CELLS || !(res > 0)) return none;
  // Medyan SIFIRLARLA birlikte alınır: seyrek bir sınırda hücrelerin çoğu
  // değişimsizdir; yalnız pozitifleri almak eşiği sınırın kendi değerine
  // yükseltip kenarı eliyordu.
  const values = [...strengths.values()].filter(Number.isFinite);
  const max = values.length > 0 ? Math.max(...values) : 0;
  const med = median(values);
  const deviations = values.map((v) => Math.abs(v - (med ?? 0)));
  const mad = median(deviations) ?? 0;
  let threshold = null;
  if (med !== null && max > 0) {
    if (med === 0) threshold = max * 0.5;
    else threshold = mad > 0 ? med + VECTOR_EDGE_K * 1.4826 * mad : med * 1.5;
  }
  const edge = new Set();
  if (threshold > 0) {
    for (const [key, value] of strengths) {
      if (value > 0 && value >= threshold) edge.add(key);
    }
  }
  // Eşik yeterli kenar bulamazsa (ör. tekdüze alan): ölçülmüş tüm vektör
  // hücrelerinin DIŞ SINIRI boşluk konturu olarak kullanılır.
  if (edge.size < VECTOR_EDGE_MIN_CELLS) {
    edge.clear();
    for (const key of strengths.keys()) edge.add(key);
  }
  const gaps = vectorEdgeGaps(edge, { gridRes: res, frame });
  const segments = [];
  const step = 1 / res;
  for (const key of edge) {
    const [gx, gy] = key.split(",").map(Number);
    const x0 = gx * step;
    const x1 = (gx + 1) * step;
    const y0 = gy * step;
    const y1 = (gy + 1) * step;
    const neighbors = [
      { key: cellKey(gx - 1, gy), a: [x0, y0], b: [x0, y1] },
      { key: cellKey(gx + 1, gy), a: [x1, y0], b: [x1, y1] },
      { key: cellKey(gx, gy - 1), a: [x0, y0], b: [x1, y0] },
      { key: cellKey(gx, gy + 1), a: [x0, y1], b: [x1, y1] },
    ];
    for (const side of neighbors) {
      // Kenar olmayan ya da vektörü olmayan komşuya bakan kenar çizilir.
      if (edge.has(side.key)) continue;
      segments.push({ x1: side.a[0], y1: side.a[1], x2: side.b[0], y2: side.b[1] });
    }
  }
  return { segments, edgeCells: edge.size, vectorCells, gaps };
}

/**
 * Kenar hücrelerini komşulukla BAĞLA (noktaları birleştir) → her bağlı grup bir
 * boşluk adayı; boyutu grubun hücre kutusundan METRE cinsinden ölçülür.
 *
 * Boyut yalnız çerçeve ölçüsü (`frame.widthM/lengthM`) ve ızgara çözünürlüğünden
 * hesaplanır; çerçeve yoksa `widthM/lengthM` `null` kalır (uydurma ölçü yok).
 * Komşuluk 8 yönlüdür: köşegen komşu kenar noktaları aynı boşluğa aittir.
 *
 * @param {Set<string>} edge — "gx,gy" anahtarları
 * @param {{gridRes:number, frame?:{widthM?:number,lengthM?:number}|null}} input
 * @returns {Array<{cells:number, widthM:number|null, lengthM:number|null,
 *   x:number|null, z:number|null}>}
 */
export function vectorEdgeGaps(edge, { gridRes, frame = null } = {}) {
  const res = Math.floor(Number(gridRes));
  if (!(res > 0) || !(edge instanceof Set)) return [];
  const cellW = Number(frame?.widthM) > 0 ? Number(frame.widthM) / res : null;
  const cellL = Number(frame?.lengthM) > 0 ? Number(frame.lengthM) / res : null;
  const parsed = [...edge].map((key) => key.split(",").map(Number));
  const seen = new Set();
  const groups = [];
  for (const [sx, sy] of parsed) {
    const start = cellKey(sx, sy);
    if (seen.has(start)) continue;
    seen.add(start);
    const stack = [[sx, sy]];
    const group = [];
    while (stack.length) {
      const [gx, gy] = stack.pop();
      group.push([gx, gy]);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          if (dx === 0 && dy === 0) continue;
          const key = cellKey(gx + dx, gy + dy);
          if (!edge.has(key) || seen.has(key)) continue;
          seen.add(key);
          stack.push([gx + dx, gy + dy]);
        }
      }
    }
    groups.push(group);
  }
  return groups.map((group) => {
    const xs = group.map(([gx]) => gx);
    const ys = group.map(([, gy]) => gy);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const widthM = cellW === null ? null : round3((maxX - minX + 1) * cellW);
    const lengthM = cellL === null ? null : round3((maxY - minY + 1) * cellL);
    const x = cellW === null ? null : round3(((minX + maxX + 1) / 2) * cellW);
    const z = cellL === null ? null : round3(((minY + maxY + 1) / 2) * cellL);
    return { cells: group.length, widthM, lengthM, x, z };
  });
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}
