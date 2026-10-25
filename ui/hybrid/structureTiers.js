/**
 * structureTiers.js — z-skor tohumlama, küme birleştirme ve şekil sınıflandırma.
 *
 * Amaç: "hassasiyet çubuğu sadece silmesin, yüksek oranlı yapı ve anomalileri
 * açığa çıkarsın". Bunun için:
 *   1. Tohum eşiği manyetik **genlik z-skoruna** bağlı (sensParams.seedZ) —
 *      çubuk arttıkça zayıf ama tutarlı anomaliler de KEŞFEDİLİR.
 *   2. Bitişik tohumlar 8-bağlantılı kümelere BİRLEŞTİRİLİR — kırık parçalar
 *      tek yapı sayılır, alan filtresi birleşik yapı üzerinde uygulanır.
 *   3. Her küme şekil sınıflandırmasına girer: metal / oda / tünel / boşluk.
 *
 * Saf fonksiyonlar (THREE/DOM yok) — birim testlenebilir.
 */

const CONF_FLOOR = 0.05;
const CONF_CEIL = 0.99;

/**
 * Tek parçanın obje sayılabileceği en büyük kenar (m).
 *
 * Ölçüldü: gerçek ELIC görüntüsünde füzyon zinciri 22.5 × 12.2 m'lik tek bir
 * birleşik bölge üretiyor — 30 m'lik havuzda bu bir ODA değil, anomali
 * ALANIdır. Böyle parçalar `region: true` işaretlenir: ölçü yine yazılır,
 * ama "obje" diye sunulmaz (operatör yanıltılmaz).
 */
export const MAX_OBJECT_SPAN_M = 8;

/**
 * Grid manyetik istatistikleri (z-skor için μ/σ).
 * @param {Array<{magnetic?: number}>} cells
 * @returns {{mean: number, std: number}}
 */
export function computeGridStats(cells = []) {
  const vals = cells.map((c) => c.magnetic || 0);
  const n = vals.length || 1;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  return { mean, std: Math.sqrt(variance) || 1 };
}

/**
 * Değerin z-skoru (σ cinsinden manyetik genlik — "oranın" ham ölçüsü).
 */
export function zScoreOf(value, stats) {
  return ((value || 0) - stats.mean) / (stats.std || 1);
}

function cellGx(cell, gridRes) {
  if (Number.isFinite(cell.gx)) return cell.gx;
  return Math.round((cell.x || 0) * Math.max(1, (gridRes || 64) - 1));
}

function cellGy(cell, gridRes) {
  if (Number.isFinite(cell.gy)) return cell.gy;
  return Math.round((cell.y || 0) * Math.max(1, (gridRes || 64) - 1));
}

/**
 * |z| ≥ seedZ hücrelerini işaretine göre 8-bağlantılı kümelere birleştir.
 * @param {Array} cells — {x, y, gx?, gy?, magnetic, confidence?}
 * @param {{mean: number, std: number}} stats
 * @param {number} seedZ — keşif tohumu (σ)
 * @param {number} [gridRes=64]
 * @returns {Array} kümeler: {sign, cells, area, peakCell, peakZ, dataConf, cx, cy, minX, maxX, minY, maxY, aspect}
 */
export function clusterSeeds(cells = [], stats, seedZ = 1.75, gridRes = 64) {
  const byKey = new Map();
  for (const cell of cells) {
    const z = zScoreOf(cell.magnetic, stats);
    if (Math.abs(z) < seedZ) continue;
    const key = `${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`;
    byKey.set(key, { cell, z, sign: Math.sign(z) || 1 });
  }

  const clusters = [];
  const visited = new Set();
  for (const [key, seed] of byKey) {
    if (visited.has(key)) continue;
    // Sel doldurma (aynı işaretli 8-komşuluk)
    const members = [];
    const stack = [key];
    visited.add(key);
    while (stack.length) {
      const cur = stack.pop();
      const node = byKey.get(cur);
      if (!node) continue;
      members.push(node);
      const [gx, gy] = cur.split(",").map(Number);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (!dx && !dy) continue;
          const nk = `${gx + dx},${gy + dy}`;
          const neighbor = byKey.get(nk);
          if (!visited.has(nk) && neighbor && neighbor.sign === seed.sign) {
            visited.add(nk);
            stack.push(nk);
          }
        }
      }
    }

    let peak = members[0];
    let confSum = 0;
    let confN = 0;
    let cx = 0;
    let cy = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const m of members) {
      const mag = Math.abs(m.cell.magnetic || 0);
      if (mag > Math.abs(peak.cell.magnetic || 0)) peak = m;
      if (typeof m.cell.confidence === "number") {
        confSum += m.cell.confidence;
        confN++;
      }
      const x = m.cell.x || 0;
      const y = m.cell.y || 0;
      cx += x;
      cy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanX = Math.max(maxX - minX, 1e-6);
    const spanY = Math.max(maxY - minY, 1e-6);
    clusters.push({
      sign: seed.sign,
      cells: members.map((m) => m.cell),
      area: members.length,
      peakCell: peak.cell,
      peakZ: Math.abs(peak.z),
      dataConf: confN > 0 ? confSum / confN : 0.6,
      cx: cx / members.length,
      cy: cy / members.length,
      minX,
      maxX,
      minY,
      maxY,
      aspect: Math.max(spanX, spanY) / Math.min(spanX, spanY),
    });
  }
  return clusters;
}

import { SHAPE_BANDS, classifyObjectShape } from "./objectShape.js";
import { metalSignature } from "./metalSignature.js";
import { SYMMETRY_AXIS_MIN, buildCellIndex, clusterSymmetry } from "./clusterSymmetry.js";

/**
 * Simetrik düşük → ODA, tek eksende asimetrik düşük → TÜNEL, iki eksende
 * asimetrik düşük → BOŞLUK (gerekçe `clusterSymmetry.SYMMETRY_AXIS_MIN`).
 *
 * `SYMMETRY_AXIS_MIN` ekili sahadan ölçüldü: simetrik %92–%100 · eğimli
 * %73–%82 · çentikli %67–%71. "Tek eksende asimetrik" sınırı, ÖTEKİ eksenin
 * simetrik kalmasıdır (eğim tek eksende olur): %90.
 */
export const SYMMETRY_OTHER_AXIS_MIN = 0.9;

/**
 * Bir düşük kümenin "obje" sayılabileceği en küçük ölçü (m) — TEK kaynak:
 * `objectShape.SHAPE_BANDS.jar.sizeMin` (uygulamanın adlandırdığı en küçük obje
 * bandı). Bunun altındaki bir çukur obje değildir: BOŞLUK.
 *
 * Neden m ve hücre SAYISI değil (ölçüldü): aynı 0,3 m'lik ekili düşük, ızgara
 * çözünürlüğüne göre BOŞLUK ↔ ODA arasında DÖNÜYORDU — hücre 0,25 m'de 9 hücre
 * "ODA", hücre 0,125 m'de 9 hücre (0,37 × 0,31 m) yine "ODA", hücre 0,375 m'de
 * 1 hücre "BOŞLUK". Hücre sayısı ızgarayla ölçeklendiği için fiziksel sınır
 * taşımaz; ölçülen ayak izi taşır.
 *
 * ÖLÇÜ OLARAK KÜMENİN KAPLADIĞI AÇIKLIK KULLANILIR (`span`), gösterilen ayak
 * izinin (+1 hücre adımı dolgusu) DEĞİL: bir hücrelik kümede dolgu da o hücredir
 * ve "0,63 m oda" gibi bir iddia üretir (ölçüldü: 0,31 m hücrede 3 hücrelik
 * 0,3 m'lik çukur 0,63 × 0,63 m görünüp ODA oluyordu). Açıklık bölgenin
 * BİLİNEN alt sınırıdır: kanıt kadar iddia.
 */
export const OBJECT_SCALE_MIN_M = SHAPE_BANDS.jar.sizeMin;

/**
 * Kümenin ÇEVRESİNDEKİ orta genlikli hücreler — oksitlenme halesi ölçüsü.
 *
 * Yayılım, çekirdeğin dışında kalan ama tohum eşiğine ulaşmayan hücrelerdir:
 * |z| ∈ [0.4·seedZ, seedZ). Bunlar demir/bakır oksitlenmesinin bıraktığı geniş
 * zayıf haledir; değerli metalde yoktur. Uydurma yok: grid yoksa sayı 0'dır ve
 * `metalSignature` "yayılım ölçülmedi" der (sınıf verilmez).
 */
export function haloCellsForCluster({ cluster, fusionGrid = [], stats, seedZ = 1.75, padCells = 2, gridRes = 64 } = {}) {
  if (!cluster || !Array.isArray(fusionGrid) || !fusionGrid.length) return null;
  const members = new Set((cluster.cells || []).map((cell) => `${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`));
  if (!members.size) return null;
  const pad = (Number(padCells) || 2) / Math.max(1, gridRes);
  const lowZ = seedZ * 0.4;
  let count = 0;
  for (const cell of fusionGrid) {
    const x = cell.x || 0;
    const y = cell.y || 0;
    if (x < cluster.minX - pad || x > cluster.maxX + pad) continue;
    if (y < cluster.minY - pad || y > cluster.maxY + pad) continue;
    if (members.has(`${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`)) continue;
    const z = Math.abs(zScoreOf(cell.magnetic, stats));
    if (z >= lowZ && z < seedZ) count += 1;
  }
  return count;
}

/**
 * Küme → yapı tipi (şekil sınıflandırma):
 *   pozitif küme                          → metal (güçlü manyetik anomali)
 *   negatif · uzamış                      → tunnel (tünel/boşluk koridoru)
 *   negatif · simetrisi ölçülmüş düşük     → BİÇİME göre (aşağıda)
 *   negatif · açıklığı obje ölçeğinde      → chamber (oda)
 *   negatif · açıklığı obje ölçeğinin altı → void (küçük boşluk)
 *
 * ODA/BOŞLUK sınırı ÖLÇÜLEN AÇIKLIKTAN (`shortM`) okunur — hücre sayısından
 * değil (gerekçe `OBJECT_SCALE_MIN_M`). Ölçü verilmezse (eski/başka çağrı
 * biçimi) hücre sayısı kuralı korunur: 8 hücre ve üstü oda.
 *
 * SİMETRİ ölçülmüşse (0..1, en asimetrik eksen) biçim ayrımı ölçüye bağlanır:
 * simetrik düşük oda, tek eksende asimetrik düşük eğimli (tünel), iki eksende
 * asimetrik düşük çentikli (oda değil, boşluk). Ölçü yoksa eski yol geçerlidir.
 */
export function classifyCluster(cluster) {
  if (cluster.sign > 0) return "metal";
  if (cluster.aspect >= 2.5 && cluster.area >= 5) return "tunnel";
  const shortSide = Number(cluster.shortM);
  const symMin = Number(cluster.symmetryMin);
  const symX = Number(cluster.symX);
  const symY = Number(cluster.symY);
  if (Number.isFinite(shortSide)) {
    if (shortSide < OBJECT_SCALE_MIN_M) return "void";
    // Simetri YALNIZ güvenilir ölçüde sınıf değiştirir (kaba ızgarada
    // simetrik/eğimli ayrımı ölçülemiyor — `clusterSymmetry.SYMMETRY_MIN_COLUMNS`).
    if (cluster.symmetryReliable === true && Number.isFinite(symMin) && symMin < SYMMETRY_AXIS_MIN) {
      // Öteki eksen simetrikse eğim TEK eksendedir (bir yana kayan düşük):
      // tünel. İki eksende birden asimetrikse çentikli/düzensiz bölge: oda
      // kanıtı yok, boşluk.
      const other = Math.max(symX, symY);
      return Number.isFinite(other) && other >= SYMMETRY_OTHER_AXIS_MIN ? "tunnel" : "void";
    }
    return "chamber";
  }
  if (cluster.aspect < 2.5 && cluster.area >= 8) return "chamber";
  return "void";
}

/**
 * Fusion grid'den yapı tespitlerini üret — KADEME DOSTU: burada güven eşiğiyle
 * budama YOK; tek kesim noktası `filterDetectionsBySensitivity`'dir.
 *
 * @param {Object} input
 * @param {Array} input.fusionGrid — {x, y, gx?, gy?, magnetic, confidence?}
 * @param {Object} [input.depthResult] — {depthGrid: [{gx, gy, depth}]}
 * @param {number} [input.poolSizeM=30] — KARE çerçeve (eski çağrı biçimi)
 * @param {number} [input.frameWidthM] — metraj çerçevesi en (m); verilmezse poolSizeM
 * @param {number} [input.frameLengthM] — metraj çerçevesi boy (m); verilmezse poolSizeM
 * @param {number} [input.gridRes=64]
 * @param {Object} [input.sensitivityParams] — {seedZ}
 * @returns {Array} tespitler: {type, x, y, z, depth, depthKnown, magnetic, zScore, confidence, area, widthM, lengthM, region, size, ...}
 */
export function buildStructureDetections({
  fusionGrid = [],
  depthResult = null,
  poolSizeM = 30,
  frameWidthM = null,
  frameLengthM = null,
  gridRes = 64,
  sensitivityParams = {},
} = {}) {
  const stats = computeGridStats(fusionGrid);
  const seedZ = Number.isFinite(sensitivityParams.seedZ) ? sensitivityParams.seedZ : 1.75;
  const clusters = clusterSeeds(fusionGrid, stats, seedZ, gridRes);

  // Metraj çerçevesi: en ve boy AYRI metre değerleridir (dikdörtgen saha).
  // Verilmezse kare havuz boyutuna düşer — eski davranış korunur.
  const poolFallback = Number.isFinite(Number(poolSizeM)) && Number(poolSizeM) > 0 ? Number(poolSizeM) : 30;
  const spanW = Number.isFinite(Number(frameWidthM)) && Number(frameWidthM) > 0 ? Number(frameWidthM) : poolFallback;
  const spanL = Number.isFinite(Number(frameLengthM)) && Number(frameLengthM) > 0 ? Number(frameLengthM) : poolFallback;

  // Bölge simetrisi ızgara indeksini ister: İLK düşük kümede bir kez kurulur
  // (küme başına yeniden kurmak 96 × 96 ızgarada gereksiz işti).
  let cellIndex = null;
  return clusters.map((cl) => {
    // Sınıflandırmanın okuduğu uzama ORANI metrik olmalı: en/boy farklıysa
    // normalize yayılım oranı yanıltır (kare çerçevede ikisi aynıdır).
    const spanXm = (cl.maxX - cl.minX) * spanW;
    const spanYm = (cl.maxY - cl.minY) * spanL;
    const aspect = Math.max(spanXm, spanYm) / Math.max(1e-6, Math.min(spanXm, spanYm));
    // ÖLÇÜLEN ayak izi (m): kümenin yayılımı + bir hücre adımı (dizideki hücre
    // sayısından türetilen uydurma "size" yerine gerçek genişlik/uzunluk).
    // En boy çerçevesi eksen başına okunur (kare varsayımı yok). Sınıflandırma
    // da bu ÖLÇÜYÜ okur (`shortM`) — ODA/BOŞLUK sınırı hücre sayısından değil
    // ölçüden gelir (`OBJECT_SCALE_MIN_M`).
    const cellStepM = spanW / Math.max(1, gridRes);
    const cellStepL = spanL / Math.max(1, gridRes);
    const widthM = spanXm + cellStepM;
    const lengthM = spanYm + cellStepL;
    // Simetri/birim ölçüsü YALNIZ düşük kümelerde gerekir (metal sınıfı
    // yayılımdan okunur); pahalı ızgara indeksi boşuna kurulmaz.
    let symmetry = null;
    if (cl.sign < 0) {
      if (!cellIndex) cellIndex = buildCellIndex(fusionGrid);
      symmetry = clusterSymmetry({ cluster: cl, gridIndex: cellIndex, stats, region: true });
    }
    const type = classifyCluster({
      ...cl,
      aspect,
      // ODA/BOŞLUK kanıtı: kümenin KAPLADIĞI AÇIKLIK (m). Gösterilen ayak izi
      // bir hücre adımı dolgu taşır; o dolgu burada KANIT sayılmaz.
      shortM: Math.min(spanXm, spanYm),
      longM: Math.max(spanXm, spanYm),
      // Ölçülmüş biçim: simetrik → oda, tek eksende asimetrik → tünel.
      // Güvenilmez ölçü sınıfı DEĞİŞTİRMEZ (gerekçe modülde).
      symmetryMin: symmetry?.symmetryMin ?? null,
      symX: symmetry?.symX ?? null,
      symY: symmetry?.symY ?? null,
      symmetryReliable: symmetry?.reliable === true,
    });
    // Güven: manyetik güç (z-skor) + veri kaynağı güveni bileşimi
    const strength = Math.min(1, cl.peakZ / 4);
    const confidence = Math.max(
      CONF_FLOOR,
      Math.min(CONF_CEIL, 0.55 * strength + 0.45 * cl.dataConf)
    );

    // Derinlik: tepe hücresinin derinlik hücresi. Hücre yoksa derinlik
    // İDDİA EDİLMEZ: `depthKnown=false` işaretlenir, panel "derinlik belirsiz"
    // der ve yalnız 3B yerleşimi için nötr bir y değeri verilir.
    const rep = cl.peakCell;
    const depthCell = depthResult?.depthGrid?.find(
      (d) => d.gx === rep.gx && d.gy === rep.gy
    );
    const depthKnown = Number.isFinite(depthCell?.depth);
    const depth = depthKnown ? depthCell.depth : 5;

    // Çok büyük tek parça = obje değil anomali alanı (bkz. MAX_OBJECT_SPAN_M).
    const region = Math.max(widthM, lengthM) > MAX_OBJECT_SPAN_M;

    // Metal imzası: yayılım → oksitlenmiş taban metal / yayılımsız → değerli
    // metal olasılığı. Karar `metalSignature`ta (tek kaynak); burada yalnız
    // ÖLÇÜLEN hücre sayıları verilir.
    let metal = null;
    if (type === "metal") {
      // Hale ÖLÇÜLEMEDİYSE `null` geçer: `0` yazmak "hale yok" diye okunur ve
      // sınıf uydururdu (`metalSignature` → belirsiz).
      const halo = haloCellsForCluster({ cluster: cl, fusionGrid, stats, seedZ, gridRes });
      metal = metalSignature({ peakZ: cl.peakZ, coreCells: cl.area, haloCells: halo });
    }
    const shape = classifyObjectShape({ type, widthM, lengthM, region });

    const det = {
      type,
      shape: shape.shape,
      shapeWhy: shape.why,
      shapeInBand: shape.inBand,
      // Ölçülen biçim simetrisi (en asimetrik eksen). Sınıf kararı buna
      // dayanır; satır/kart sayıyı ve gerekçeyi buradan basar.
      symmetry: symmetry?.symmetryMin ?? null,
      symmetryAxes: symmetry?.measured ? { x: symmetry.symX, y: symmetry.symY } : null,
      symmetryWhy: symmetry?.why ?? "",
      symmetryReliable: symmetry?.reliable === true,
      symmetryColumns: symmetry?.columns ?? 0,
      metalClass: metal?.klass ?? null,
      metalLabel: metal?.label ?? null,
      metalSpread: metal?.spread ?? null,
      metalWhy: metal?.why ?? "",
      x: (cl.cx - 0.5) * spanW,
      y: -depth,
      z: (cl.cy - 0.5) * spanL,
      depth,
      depthKnown,
      magnetic: cl.peakCell.magnetic || 0,
      zScore: Number(cl.peakZ.toFixed(3)),
      confidence: Number(confidence.toFixed(3)),
      area: cl.area,
      // Ölçü (m) ve 3B için ölçek: en büyük ölçülen kenar.
      widthM: Number(widthM.toFixed(2)),
      lengthM: Number(lengthM.toFixed(2)),
      region,
      size: Number(Math.max(1.2, Math.max(widthM, lengthM)).toFixed(2)),
    };

    // Tünel: uzun eksen boyunca uç noktalar (koridor çizgisi)
    if (type === "tunnel") {
      const horiz = spanXm >= spanYm;
      const midX = (cl.minX + cl.maxX) / 2;
      const midY = (cl.minY + cl.maxY) / 2;
      const [ax, az] = horiz ? [cl.minX, midY] : [midX, cl.minY];
      const [bx, bz] = horiz ? [cl.maxX, midY] : [midX, cl.maxY];
      det.x0 = (ax - 0.5) * spanW;
      det.z0 = (az - 0.5) * spanL;
      det.x1 = (bx - 0.5) * spanW;
      det.z1 = (bz - 0.5) * spanL;
    }

    return det;
  });
}
