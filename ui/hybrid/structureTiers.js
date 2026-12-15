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

// TÜNEL KAPISI: karşılıklı duvar + derinlik ölçümü (`ui/hybrid/tunnelWalls.js`).
import { opposingWalls, surfaceDepthReference, tunnelDepthGate } from "./tunnelWalls.js";
// DİKEY YAPI KAPISI: ağız halkası + derinlik (`ui/hybrid/shaftGate.js`).
import { ringCoverage, shaftGate } from "./shaftGate.js";
// DİPOL EŞLEŞTİRME: metalin negatif kanadı boşluk sayılmaz (`ui/hybrid/dipolePairing.js`).
import { pairDipoles } from "./dipolePairing.js";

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
 * DUVAR KANITI EŞİĞİ — yan bandın MEDYANI duvar tohumunu geçmeli.
 *
 * `opposingWalls.coverage` = iki yan bandın en düşük "tohumu geçen hücre
 * oranı"dır (z ≥ `seedZ`). Oran 0,5 ise bandın medyan hücresi eşiğin üstündedir
 * — yani "duvar" iddiası, duvar sayılan sinyal seviyesinde ölçülmüş olur.
 * Eski kapı yalnız `yan medyan > arka plan + MAD` istiyordu; MAD küçükken bu,
 * tohumun çok altındaki bir bandı "duvar" sayıyordu.
 *
 * ÖLÇÜM (573 gerçek kayıt, simetrik betonarme bina + karıştırılmış kontrol):
 * tünel iddiası veren 5 kaydın duvar kapsamı **0 – 0,17**; karıştırılmış
 * kontrolde tünel **0**. 0,5 eşiği bu örneklemde yanlış tüneli bitirir; gerçek
 * tünel etiketi geldiğinde yeniden ölçülmelidir.
 */
export const WALL_MIN_COVERAGE = 0.5;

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
 *
 * `{mean, std}` bekler; sağlam istatistik (`robustGridStats`) verildiğinde
 * `{center, sigma}` alanlarını da okur, böylece TEK z-formülü iki ölçekte koşar.
 */
export function zScoreOf(value, stats) {
  const center = Number.isFinite(stats?.center) ? stats.center : stats?.mean;
  const scale = Number.isFinite(stats?.sigma) ? stats.sigma : stats?.std;
  return ((value || 0) - (center || 0)) / (scale || 1);
}

/**
 * Sağlam (robust) grid istatistikleri — DÜŞÜK bölgelerin ölçeği: medyan +
 * 1.4826·MAD (normal dağılımda σ'ya eşdeğer).
 *
 * NEDEN AYRI ÖLÇEK (ölçüldü, gerçek 6 cihaz kaydı): manyetik genlik dağılımı
 * ağır kuyrukludur — metal tepeleri (2000 nT) ortalamayı ve σ'yı şişirir:
 * ortalama-bazlı σ 96–324 nT iken sağlam σ 37–235 nT. Bu yüzden `mean − 1,75σ`
 * eşiği düşük bölgeleri hiç yakalamıyordu (bkz. `HET`): kayıtların 843 hücresinde
 * eşiğin altında 0 hücre; aynı kayıtlarda sağlam ölçekte 0,65–0,92 m'lik tutarlı
 * düşük bölgeler tohumlanıyor. Pozitif (metal) tohumlama DEĞİŞMEZ: tepe,
 * ortalamanın üstünde anlamlıdır ve eşiği orada doğrudur.
 *
 * @param {Array<{magnetic?: number}>} cells
 * @returns {{center:number, sigma:number, median:number, mad:number}} —
 *   `sigma` 0 ise düşük tohumlaması YAPILMAZ (ölçek yok, karar yok).
 */
export function robustGridStats(cells = []) {
  const vals = cells.map((c) => c.magnetic || 0).sort((a, b) => a - b);
  if (!vals.length) return { center: 0, sigma: 0, median: 0, mad: 0 };
  const mid = Math.floor(vals.length / 2);
  const median = vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
  const devs = vals.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = devs.length % 2 ? devs[mid] : (devs[mid - 1] + devs[mid]) / 2;
  // MAD 0 OLABİLİR: değerlerin yarısından fazlası AYNI sayıysa (nicemlenmiş
  // veri) sapmaların medyanı sıfır çıkar ve ölçek kaybolur. O durumda çeyreklik
  // açıklığı ölçeğe çevir (IQR / 1.349 — normal dağılımda σ'ya eşdeğer). İkisi de
  // sıfırsa veri gerçekten sabittir: `sigma` 0 kalır, düşük tohumlaması YAPILMAZ.
  const iqrSigma = () => {
    const q = (p) => {
      const pos = p * (vals.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(vals.length - 1, lo + 1);
      return vals[lo] + (vals[hi] - vals[lo]) * (pos - lo);
    };
    return (q(0.75) - q(0.25)) / 1.349;
  };
  const scale = 1.4826 * mad || iqrSigma();
  return { center: median, sigma: scale, median, mad };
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
 * Tohumlanma: YÜKSEK hücreler ortalamaya göre (`stats`), DÜŞÜK hücreler
 * sağlam ölçeğe göre (`lowStats`, `robustGridStats`) — ağır kuyruklu dağılımda
 * tek bir σ iki tarafa birden hizmet edemez (gerekçe: `robustGridStats`).
 * `lowStats` verilmezse eski davranış: iki taraf da `stats` (|z| ≥ seedZ).
 *
 * @param {Array} cells — {x, y, gx?, gy?, magnetic, confidence?}
 * @param {{mean: number, std: number}} stats — pozitif (tepe) ölçeği
 * @param {number} seedZ — keşif tohumu (σ)
 * @param {number} [gridRes=64]
 * @param {{center:number, sigma:number}|null} [lowStats] — düşük (boşluk) ölçeği
 * @param {number|null} [lowSeedZ] — düşük tohumu AYRI tutulabilsin diye: boşluk
 *   kararı manyetik hassasiyet çubuğundan bağımsızdır (kanıtı genlik değil
 *   biçim). Verilmezse `seedZ` — eski davranış aynen korunur.
 * @returns {Array} kümeler: {sign, cells, area, peakCell, peakZ, dataConf, cx, cy, minX, maxX, minY, maxY, aspect}
 */
export function clusterSeeds(cells = [], stats, seedZ = 1.75, gridRes = 64, lowStats = null, lowSeedZ = null) {
  const lowScale = Number.isFinite(lowStats?.sigma) && lowStats.sigma > 0 ? lowStats : null;
  const lowGate = Number.isFinite(Number(lowSeedZ)) && Number(lowSeedZ) > 0 ? Number(lowSeedZ) : seedZ;
  const byKey = new Map();
  for (const cell of cells) {
    const zHigh = zScoreOf(cell.magnetic, stats);
    const zLow = lowScale ? zScoreOf(cell.magnetic, lowScale) : zHigh;
    const isLow = zLow <= -lowGate;
    if (!isLow && zHigh < seedZ) continue;
    const z = isLow ? zLow : zHigh;
    const key = `${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`;
    byKey.set(key, { cell, z, sign: isLow ? -1 : 1 });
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

/**
 * MEKÂNSAL TUTARLILIK — kümenin hücre DOLULUĞU (hücre / kapladığı dikdörtgen).
 *
 * Neden gerekli (0.4.487 ölçümü): tohum eşiğini geçen hücreler 8-komşulukla
 * birleştirildiği için DEĞERLERİ KARIŞTIRMAK (kontrol) tespit sayısını
 * DÜŞÜRMÜYOR, çoğu zaman ARTIRIYOR — gerçek veride komşu tohumlar tek büyük
 * kümeye birleşirken rastgele dağılımda çok sayıda KÜÇÜK, dağınık küme
 * doğuyor ve bunlar ölçü kapısını geçiyordu (16/16 satırda `gerçek ≤ kontrol`).
 *
 * Doluluk, dağınık "zincir" kümeleri ayırır: gerçek bölge dikdörtgenini
 * doldurur, rastgele sıçramalar doldurmaz. `null` = ölçülemedi (hücre yok).
 *
 * @param {{cells?:Array}} cluster
 * @param {number} [gridRes=64]
 * @returns {number|null} 0..1
 */
export function clusterSolidity(cluster, gridRes = 64) {
  const cells = Array.isArray(cluster?.cells) ? cluster.cells : [];
  if (!cells.length) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const cell of cells) {
    const gx = cellGx(cell, gridRes);
    const gy = cellGy(cell, gridRes);
    if (gx < minX) minX = gx;
    if (gx > maxX) maxX = gx;
    if (gy < minY) minY = gy;
    if (gy > maxY) maxY = gy;
  }
  const box = (maxX - minX + 1) * (maxY - minY + 1);
  return box > 0 ? cells.length / box : null;
}

/**
 * ALANIN MEKÂNSAL TUTARLILIĞI — Moran's I (8-komşuluk).
 *
 * Neden (0.4.487 ölçümü): tohum eşiği + 8-komşuluk birleştirme, değerleri
 * KARIŞTIRINCA tespit sayısını düşürmüyor, artırıyordu (kontrol 9/147/211/48,
 * gerçek 6/85/106/31) — yani çıkan "yapı" sayısı sinyalin sürekliliğinden
 * değil, değer dağılımından doğuyor. Doluluk (küme dikdörtgenini doldurma)
 * ayırmadı: iki tarafta da ~1 (kümeler zaten bitişik lekeler).
 *
 * Moran's I komşu hücrelerin birlikte değişip değişmediğini ölçer:
 *   I > 0 → komşular benzer (taranmış alan), I ≈ 0 → rastgele dağılım
 *   (karıştırılmış kontrolün beklenen değeri ≈ −1/(n−1) ≈ 0).
 * `null` = ölçülemedi (komşu çift yok).
 *
 * @param {Array} cells — {gx?, gy?, x, y, magnetic}
 * @param {number} [gridRes=64]
 * @returns {number|null}
 */
export function gridMoranI(cells = [], gridRes = 64) {
  const byKey = new Map();
  for (const cell of cells) {
    if (!Number.isFinite(cell?.magnetic)) continue;
    byKey.set(`${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`, cell.magnetic);
  }
  if (byKey.size < 9) return null;
  let sum = 0;
  for (const v of byKey.values()) sum += v;
  const mean = sum / byKey.size;
  let devSum = 0;
  let lag = 0;
  let pairs = 0;
  for (const [key, value] of byKey) {
    const [gx, gy] = key.split(",").map(Number);
    const zi = value - mean;
    devSum += zi * zi;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const neighbor = byKey.get(`${gx + dx},${gy + dy}`);
        if (neighbor === undefined) continue;
        lag += zi * (neighbor - mean);
        pairs += 1;
      }
    }
  }
  if (!(devSum > 0) || !pairs) return null;
  return (byKey.size / pairs) * (lag / devSum);
}

import { SHAPE_BANDS, classifyObjectShape } from "./objectShape.js";
import { metalSignature } from "./metalSignature.js";
import { SYMMETRY_AXIS_MIN, buildCellIndex, clusterSymmetry } from "./clusterSymmetry.js";
import { applyVerticalPeers } from "./verticalColumn.js";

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
 * DÜŞÜK bölge (boşluk) iddiası için ölçülen en küçük açıklık (m).
 *
 * Ölçüldü (gerçek 6 cihaz kaydı): sağlam ölçekle tohumlanan tutarlı düşük
 * bölgelerin kısa kenarı **0,65–2,39 m**; tek hücrelik gürültü çukurları
 * **0,04–0,15 m**. Aradaki boşluk net: 0,5 m altındaki bir çukur "boşluk var"
 * demek için kanıt taşımıyor (10 cm'lik bir oyuk ne görünür ne ölçülür), ama
 * üstündeki bölgeler operatörün haritada gördüğü koyu alanlardır.
 *
 * Bu iddia `clusterSymmetry.SYMMETRY_MIN_COLUMNS` kapısıyla aynı ilkedendir:
 * kanıt kadar iddia. Izgaraya göre değil ÖLÇÜYE göre kapıdır (hücre sayısı
 * çözünürlükle ölçeklenir — `OBJECT_SCALE_MIN_M` gerekçesi).
 */
export const VOID_MIN_SPAN_M = 0.5;

/**
 * Düşük bölge iddiası için en az hücre sayısı (ızgara çözünürlüğüne bağlı alt
 * sınır). Ölçüldü: gerçek düşük bölgeler 10–17 hücre; gürültü tek hücre. 3,
 * "en az iki komşulu bir leke" demektir — tek hücrelik sıçrama iddia edilmez.
 */
export const VOID_MIN_CELLS = 3;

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
/**
 * TÜNEL KAPISI: iki ölçülü kanıt birlikte ister.
 *
 *  - `wallPair.ok`: düşük koridorun İKİ UZUN KENARINDA karşılıklı duvar — tek
 *    yüzeyli beton derzi bu kapıdan GEÇMEZ (`tunnelWalls.opposingWalls`).
 *  - `depthGate.ok`: derinlik ölçülmüş ve tur derinlik dağılımı medyanının
 *    altında değil (`tunnelWalls.tunnelDepthGate`).
 *
 * Kanıt yoksa uzun düşük şerit tünel sayılmaz (boşluk kalır).
 */
function tunnelGatePasses(cluster) {
  return cluster?.wallPair?.ok === true && cluster?.depthGate?.ok === true;
}

export function classifyCluster(cluster) {
  if (cluster.sign > 0) return "metal";
  // DİKEY YAPI (kuyu): dar ağız + dört yanı kapalı halka (derinlik kapı değil,
  // gerekçe `shaftGate`). Kanıt yoksa bu dal çalışmaz; küme eskisi gibi
  // boşluk/iz olur.
  if (cluster?.shaft?.ok === true) return "shaft";
  if (cluster.aspect >= 2.5 && cluster.area >= 5) {
    // Uzun + ince düşük bölge tek başına tünel DEĞİL: duvar çifti + derinlik.
    return tunnelGatePasses(cluster) ? "tunnel" : "void";
  }
  const shortSide = Number(cluster.shortM);
  const symMin = Number(cluster.symmetryMin);
  const symX = Number(cluster.symX);
  const symY = Number(cluster.symY);  if (Number.isFinite(shortSide)) {
    if (shortSide < OBJECT_SCALE_MIN_M) return "void";
    // Simetri YALNIZ güvenilir ölçüde sınıf değiştirir (kaba ızgarada
    // simetrik/eğimli ayrımı ölçülemiyor — `clusterSymmetry.SYMMETRY_MIN_COLUMNS`).
    if (cluster.symmetryReliable === true && Number.isFinite(symMin) && symMin < SYMMETRY_AXIS_MIN) {
      // Öteki eksen simetrikse eğim TEK eksendedir (bir yana kayan düşük):
      // tünel. İki eksende birden asimetrikse çentikli/düzensiz bölge: oda
      // kanıtı yok, boşluk.
      const other = Math.max(symX, symY);
      const singleAxis = Number.isFinite(other) && other >= SYMMETRY_OTHER_AXIS_MIN;
      // Tünel iddiası bu yolda da duvar çifti + derinlik ister.
      return singleAxis && tunnelGatePasses(cluster) ? "tunnel" : "void";
    }
    // ODA iddiası ÖLÇÜLEN simetri ister. Ölçü yoksa/güvenilmezse düşük bölge
    // ODA sayılmaz: operatörün kuralı "negatif anomali = boşluk" (mavi).
    // Ölçüldü (gerçek 6 kayıt): kaba ızgaradaki düşük bölgelerin simetrisi
    // 3–4 sütunda ölçülebiliyor, güvenilir sınır 5 — yani bu veride oda iddiası
    // kanıtsız kalıyordu; eskiden `chamber` yazılıyordu.
    return cluster.symmetryReliable === true ? "chamber" : "void";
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
 * @returns {Array} tespitler: {type, sign, x, y, z, depth, depthKnown, magnetic, zScore, confidence, area, widthM, lengthM, region, size, ...}
 *   `sign`: ÖLÇÜLEN kutupluluk (−1 düşük/negatif bölge · +1 yüksek tepe) —
 *   çizim rengi (`structureMeshes.detectionBodyColor`) buradan okur.
 */
/**
 * KÜME MEKÂNSAL TUTARLILIĞI (0..1) — üyenin kendi 8-KOMŞULUĞU ile uyumu.
 *
 * Neden küme başına (0.4.487 ölçümü): tohum eşiği + 8-komşuluk birleştirme,
 * değerleri KARIŞTIRINCA tespit sayısını düşürmüyor, artırıyordu (kontrol
 * 9/147/211/48, gerçek 6/85/106/31). ALANIN tamamına bakan Moran's I bu veride
 * ayrışıyordu (gerçek 0,14–0,25 · kontrol ≈ 0) ama YANLIŞ bir kapıydı: düz
 * zeminli, tek objeli temiz bir taramada da I ≈ 0 çıkar ve gerçek objeyi
 * sustururdu (ölçüldü: `structureTiers` fikstürleri).
 *
 * Bu yüzden ölçü KÜMEYE bağlandı: her üyenin z'si ile komşularının ortalama
 * z'sinin çarpımı. Objenin içindeki/kenarındaki hücre, komşuları da benzer
 * olduğu için POZİTİF; rastgele serpiştirilmiş bir tepe, komşuları rastgele
 * olduğu için ≈ 0. Düz zemin ölçüye girmez (z ≈ 0).
 *
 * @returns {number|null} ölçülemediyse null (komşu yok)
 */
/**
 * Küme komşuluğu EŞİĞİ — ölçülen ayrışma (0.4.487, 4 gerçek kayıt · 11 × 6,3 m):
 *
 * | eşik | gerçek kalan | kontrol kalan |
 * |---|---|---|
 * | 0    | 3 / 61 / 83 / 20 | 4 / 23 / 111 / 2 |
 * | 0,20 | 2 / 59 / 82 / 20 | 3 / 22 / 67 / 0 |
 * | 0,50 | 2 / 56 / 76 / 20 | 2 / 19 / 40 / 0 |
 *
 * 0,20'de kontrol bir kayıtta gerçeği GEÇİYOR (3 > 2); 0,50'de dört kayıtta da
 * kontrol ≥ gerçek değil (2 = 2 · 19 < 56 · 40 < 76 · 0 < 20) — istenen kural
 * ancak bu eşikte sağlanıyor. 0,50 z × z ölçeğinde zayıf bir istektir (üye ve
 * komşusu ~0,7σ); gerçek tespitlerin ~%68'i, karıştırılmış kontrolün ~%35'i
 * kalır. Eşiği ölçüm yenilenmeden düşürme.
 */
export const MIN_CLUSTER_COHESION = 0.5;

export function clusterCohesion(cluster, { valueMap, mean, sigma, gridRes = 64 }) {
  const cells = Array.isArray(cluster?.cells) ? cluster.cells : [];
  if (!valueMap || !cells.length || !(sigma > 0)) return null;
  let sum = 0;
  let used = 0;
  for (const cell of cells) {
    const gx = cellGx(cell, gridRes);
    const gy = cellGy(cell, gridRes);
    const zi = ((cell.magnetic || 0) - mean) / sigma;
    let nsum = 0;
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const v = valueMap.get(`${gx + dx},${gy + dy}`);
        if (v === undefined) continue;
        nsum += (v - mean) / sigma;
        n += 1;
      }
    }
    if (!n) continue;
    sum += zi * (nsum / n);
    used += 1;
  }
  return used ? sum / used : null;
}

/**
 * İZ İÇ DERİNLİK BANDI — objenin kendi hücrelerindeki derinlik aralığı.
 *
 * Sözleşme: en az İKİ hücre ve sıfırdan büyük aralık gerekir. Tek hücreli ya
 * da bütün hücreleri aynı değeri gösteren küme ARALIK ÖLÇMEZ → `null` (uydurma
 * bant yok). `medM` sahne yerleşimidir (kayıt yüksekliği).
 *
 * @param {number[]} depths — küme hücrelerinin derinlikleri (m)
 * @returns {{fromM:number,toM:number,medM:number,cells:number}|null}
 */
export function interiorDepthBand(depths = []) {
  const list = (Array.isArray(depths) ? depths : [])
    .map((value) => Number(value))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (list.length < 2) return null;
  const fromM = list[0];
  const toM = list[list.length - 1];
  if (!(toM > fromM)) return null;
  const mid = Math.floor(list.length / 2);
  const medM = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  return {
    fromM: Number(fromM.toFixed(3)),
    toM: Number(toM.toFixed(3)),
    medM: Number(medM.toFixed(3)),
    cells: list.length,
  };
}

export function buildStructureDetections({
  fusionGrid = [],
  depthResult = null,
  poolSizeM = 30,
  frameWidthM = null,
  frameLengthM = null,
  gridRes = 64,
  sensitivityParams = {},
  // DİPOL EŞLEŞTİRME (varsayılan AÇIK): metale bitişik zayıf negatif kanat
  // boşluk listesinden çıkar ve metale `dipole` olarak bağlanır. `false`
  // yalnız A/B ölçümü içindir (`scripts/dipolePairingProbe`).
  dipolePairing = true,
} = {}) {
  const stats = computeGridStats(fusionGrid);
  // Düşük bölgeler (boşluk) SAĞLAM ölçekle tohumlanır: metal tepeleri
  // ortalamayı/σ'yı şişirdiği için tek ölçek düşükleri yutuyordu
  // (`robustGridStats` gerekçesi). Pozitif tohumlama bu satırdan etkilenmez.
  const lowStats = robustGridStats(fusionGrid);
  const seedZ = Number.isFinite(sensitivityParams.seedZ) ? sensitivityParams.seedZ : 1.75;
  // DÜŞÜK (boşluk) tohumu AYRIDIR: boşluğun kanıtı manyetik genlik değil,
  // ölçülen düşük alanın biçimidir (açıklık + simetri). Çubuk yalnız pozitif
  // keşfi sürer; `lowSeedZ` verilmezse eski davranış korunur.
  const lowSeedZ = Number.isFinite(sensitivityParams.lowSeedZ) ? sensitivityParams.lowSeedZ : seedZ;
  const clusters = clusterSeeds(fusionGrid, stats, seedZ, gridRes, lowStats, lowSeedZ);

  // Metraj çerçevesi: en ve boy AYRI metre değerleridir (dikdörtgen saha).
  // Verilmezse kare havuz boyutuna düşer — eski davranış korunur.
  const poolFallback = Number.isFinite(Number(poolSizeM)) && Number(poolSizeM) > 0 ? Number(poolSizeM) : 30;
  const spanW = Number.isFinite(Number(frameWidthM)) && Number(frameWidthM) > 0 ? Number(frameWidthM) : poolFallback;
  const spanL = Number.isFinite(Number(frameLengthM)) && Number(frameLengthM) > 0 ? Number(frameLengthM) : poolFallback;

  // Bölge simetrisi ızgara indeksini ister: İLK düşük kümede bir kez kurulur
  // (küme başına yeniden kurmak 96 × 96 ızgarada gereksiz işti).
  let cellIndex = null;
  // DÜŞÜK tohumlar ölçülen ayak izi kapısından geçer: tek hücrelik çukurlar
  // "boşluk var" demek için kanıt taşımıyor (`VOID_MIN_SPAN_M` ölçümü: gerçek
  // düşük bölgeler 0,65–2,39 m, gürültü 0,04–0,15 m). Kapı UZUN açıklığa ve
  // hücre sayısına bakar: uzamış koridorun kısa kenarı bir hücre olabilir
  // (kanıtı uzunluğu), o yüzden kısa kenarla elenmez. Pozitif (metal) tohumlar
  // bu kapıya girmez — onların kanıtı genliktir.
  // Küme komşuluğu için değer haritası (bir kez kurulur; küme başına kurmak
  // 96 × 96 ızgarada gereksiz işti — `buildCellIndex` ile aynı gerekçe).
  let valueMap = null;
  const cohesionFor = (cl) => {
    if (!valueMap) {
      valueMap = new Map();
      for (const cell of fusionGrid) {
        if (!Number.isFinite(cell?.magnetic)) continue;
        valueMap.set(`${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`, cell.magnetic);
      }
    }
    // Düşük küme sağlam ölçekle (medyan/σ), tepe kümesi ortalama/σ ile
    // değerlendirilir — tohumlamadaki ölçek ayrımının aynısı.
    const useLow = cl.sign < 0 && Number.isFinite(lowStats?.sigma) && lowStats.sigma > 0;
    return clusterCohesion(cl, {
      valueMap,
      mean: useLow ? lowStats.center ?? lowStats.median ?? 0 : stats.mean ?? 0,
      sigma: useLow ? lowStats.sigma : stats.std,
      gridRes,
    });
  };
  // TUR DERİNLİK DAĞILIMI (veriden): tünel derinlik kapısı MUTLAK metre eşiği
  // kullanmaz. Referans, turun TÜM derinlik ızgarasının medyanıdır — aday
  // listesinden değil, ölçülen yüzeyden gelir. Böylece turun tek düşük adayı
  // kendi derinliğini referans yapıp kapıdan geçemez. Yeni bir sabit yazma.
  const depthOf = (cl) => {
    const depthCell = depthResult?.depthGrid?.find(
      (d) => d.gx === cl.peakCell?.gx && d.gy === cl.peakCell?.gy
    );
    const known = Number.isFinite(depthCell?.depth);
    return { depth: known ? depthCell.depth : 5, depthKnown: known };
  };
  const referenceDepthM = surfaceDepthReference(depthResult?.depthGrid);
  // DİKEY YAPI KANITI (kuyu) — küme başına BİR kez, komşuluk kapısından ÖNCE.
  const shaftByCluster = new Map();
  const shaftOf = (cl) => {
    if (cl.sign >= 0) return null;
    const spanXm = (cl.maxX - cl.minX) * spanW;
    const spanYm = (cl.maxY - cl.minY) * spanL;
    const { depth, depthKnown } = depthOf(cl);
    const gate = shaftGate({
      footprint: {
        widthM: spanXm + spanW / Math.max(1, gridRes),
        lengthM: spanYm + spanL / Math.max(1, gridRes),
      },
      ring: ringCoverage({ cells: fusionGrid, cluster: cl, gridRes, stats, seedZ }),
      depth,
      depthKnown,
      referenceDepthM,
    });
    shaftByCluster.set(cl, gate);
    return gate;
  };
  const cohesionByCluster = new Map();
  const claims = clusters.filter((cl) => {
    if (cl.sign > 0) return true;
    const spanXm = (cl.maxX - cl.minX) * spanW;
    const spanYm = (cl.maxY - cl.minY) * spanL;
    return Math.max(spanXm, spanYm) >= VOID_MIN_SPAN_M && cl.area >= VOID_MIN_CELLS;
  }).filter((cl) => {
    // DİKEY YAPI MUAFİYETİ: ağız halkası kanıtı geçen kompakt düşük
    // küme komşuluk kapısına TAKILMAZ. Kuyu ağzının çevresi ZORUNLU olarak
    // yüksektir; komşuluk ölçüsü (üye z × komşu z) bu biçimde negatife düşer.
    // Ölçüldü: yapay kuyu fikstüründe sınıf 0/12 çıkıyordu, çünkü küme bu
    // kapıda eleniyordu. Sınıfın gürültü sınavı karıştırılmış kontroldür
    // (`reports/canli-bina/dikey-yapi.md`).
    if (shaftOf(cl)?.ok === true) {
      cohesionByCluster.set(cl, cohesionFor(cl));
      return true;
    }
    // MEKÂNSAL TUTARLILIK KAPISI (gerekçe/eşik: `MIN_CLUSTER_COHESION`).
    // Ölçülemediyse (komşu yok) iddia ÜRETİLMEZ — kapı kanıt ister.
    const cohesion = cohesionFor(cl);
    cohesionByCluster.set(cl, cohesion);
    return Number.isFinite(cohesion) && cohesion >= MIN_CLUSTER_COHESION;
  });
  // İZ İÇ DERİNLİĞİ: izin KENDİ hücrelerindeki derinliklerin ARALIĞI.
  // Neden: sinyal taban çizgisinin altındaki hücrede model taban değerini
  // basıyor (7 × hücre boyu × yayılım) — tek sayı obje ölçüsü değil. İz için
  // derinlik, kümenin ölçülen hücre aralığından gelir; tek hücreli/tek değerli
  // kümede aralık YOKTUR → null (iddia üretilmez).
  let interiorCells = null;
  const interiorDepthOf = (cl) => {
    if (!depthResult?.depthGrid?.length) return null;
    if (!interiorCells) {
      interiorCells = new Map();
      for (const cell of depthResult.depthGrid) {
        const gx = Number(cell?.gx);
        const gy = Number(cell?.gy);
        const d = Number(cell?.depth);
        if (Number.isFinite(gx) && Number.isFinite(gy) && Number.isFinite(d)) {
          interiorCells.set(`${gx},${gy}`, d);
        }
      }
    }
    const members = Array.isArray(cl?.cells) ? cl.cells : [];
    const depths = [];
    for (const cell of members) {
      const d = interiorCells.get(`${cellGx(cell, gridRes)},${cellGy(cell, gridRes)}`);
      if (Number.isFinite(d)) depths.push(d);
    }
    return interiorDepthBand(depths);
  };
  const detections = claims.map((cl) => {
    const cohesion = cohesionByCluster.get(cl) ?? null;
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
    // Simetri ÖLÇÜSÜ TÜM kümelere koşar: düşük bölgede oda/tünel ayrımı,
    // metal bölgede BİNA gövdesi kararı bu ölçüye bağlanır (2026-12-12).
    // Izgara indeksi ilk kümede bir kez kurulur.
    let symmetry = null;
    if (!cellIndex) cellIndex = buildCellIndex(fusionGrid);
    symmetry = clusterSymmetry({ cluster: cl, gridIndex: cellIndex, stats, region: true });
    // DERİNLİK (sınıftan ÖNCE): tünel kapısı derinliği okur, bu yüzden ölçüm
    // sınıflandırmadan önce yapılır — aynı hücre, ikinci bir derinlik yolu yok.
    const { depth, depthKnown } = depthOf(cl);
    // TÜNEL KANITI: her DÜŞÜK kümeye koşar — tünel yalnız uzun/ince yoldan
    // değil simetri yolundan da çıkabiliyor; kapı ikisini de bağlar. Alan
    // sınırı burada TEKRARLANMAZ: sınıflandırma kendi eşiğini uygular.
    // Duvar = iki yan banttaki ölçülmüş yüksek şerit.
    const tunnelCandidate = cl.sign < 0;
    const wallPair = tunnelCandidate
      ? opposingWalls({ cells: fusionGrid, cluster: cl, gridRes, stats, seedZ })
      : null;
    const depthGate = tunnelCandidate
      ? tunnelDepthGate({ depth, depthKnown, referenceDepthM })
      : null;
    // DİKEY YAPI KANITI (kuyu): komşuluk kapısından ÖNCE ölçüldü (aynı küme,
    // ikinci bir ölçüm yolu yok). Kanıt yoksa `ok:false` — tip üretilmez.
    const shaft = shaftByCluster.get(cl) ?? null;
    const clusterType = classifyCluster({
      // DİKEY YAPI: dar ağız + kapalı halka (kanıt yoksa alan yok).
      shaft,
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
      // TÜNEL KAPISI (0.4.847): karşılıklı iki duvar + derinlik ölçümü.
      wallPair,
      depthGate,
    });
    // YAPI DOĞRULAMA (0.4.862): düşük manyetik küme, YALNIZ bağımsız duvar
    // kanıtı varsa "tünel" olarak gösterilir. Oda/boşluk iddiasının bağımsız
    // kanıtı yoktur — düşük alanın kendi biçimi kanıt sayılmaz (ölçüldü:
    // karıştırılmış manyetik, gerçek veriden DAHA ÇOK düşük iddia üretiyor).
    // Bu yüzden doğrulanmayan düşük küme `trace` olur: "manyetik iz", yapı değil.
    const wallCoverage = Number(wallPair?.coverage);
    const structureVerified = clusterType === "metal"
      ? true
      : (clusterType === "tunnel"
        && wallPair?.ok === true
        && Number.isFinite(wallCoverage)
        && wallCoverage >= WALL_MIN_COVERAGE)
        // DİKEY YAPI: kanıt kapısı geçtiyse (ağız bandı + halka + derinlik).
        || (clusterType === "shaft" && shaft?.ok === true);
    const type = structureVerified ? clusterType : "trace";
    // İZ İÇ DERİNLİĞİ: yalnız GÖSTERİM/ölçü alanı. `depth` (tepe hücresi) ve
    // yerleşim DEĞİŞMEZ — sinyal→derinlik davranışı ve kapılar aynı kalır.
    const interiorDepth = type === "trace" ? interiorDepthOf(cl) : null;
    // DEĞER KURALI: güç/güven ÖLÇÜLEN manyetik sınıfa aittir. BOŞLUK/İZ değer
    // üretmez — sınıfı genlikten değil ölçülen biçimden gelir (açıklık +
    // simetri). Satıra "%… güven · güçlü" yazılırsa operatör onu ölçüm sanır.
    // DİKEY YAPI da değer ÜRETMEZ: kanıtı genlik değil ağız halkası + derinlik.
    const valueMeasured = type === "metal"
      || (structureVerified && type !== "void" && type !== "shaft");
    const strength = valueMeasured ? Math.min(1, cl.peakZ / 4) : null;
    const confidence = valueMeasured
      ? Math.max(CONF_FLOOR, Math.min(CONF_CEIL, 0.55 * strength + 0.45 * cl.dataConf))
      : null;

    // Derinlik yukarıda (sınıftan önce) okundu; hücre yoksa `depthKnown=false`
    // ve nötr y kullanılır — derinlik iddia edilmez.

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
    // DİKEY METAL: ölçülen derinlik biçim kararına girer (metal + kompakt iz +
    // `depthKnown` → `column`). Derinlik yoksa metal kutusu kalır.
    const shape = classifyObjectShape({
      type, widthM, lengthM, region,
      depthM: depthKnown ? depth : null,
      depthKnown,
      // BİNA: ölçülen simetri burada GEÇİRİLİR; güvenilir değilse biçim
      // "çizim kararı" olarak işaretlenir (`objectShape.shapeEvidence`).
      symmetric: symmetry?.reliable === true && Number(symmetry?.symmetryMin) >= SYMMETRY_AXIS_MIN,
      symmetryMin: Number.isFinite(Number(symmetry?.symmetryMin)) ? Number(symmetry.symmetryMin) : null,
      symmetryReliable: symmetry?.reliable === true,
    });

    const det = {
      type,
      // YAPI DOĞRULANDI MI: `trace` yapı değil, manyetik ayak izi. Kümenin
      // biçimi hangi sınıfa BENZEDİĞİNİ söyler (`candidateType`) ama çizim ve
      // etiket yapı iddiası kurmaz.
      structureVerified,
      trace: type === "trace",
      candidateType: clusterType,
      // ÖLÇÜLEN kutupluluk: küme düşük (negatif) bölgeden mi, yüksek tepeden mi
      // geldi. Çizim kuralı (negatif MAVİ / pozitif KIRMIZI) bunu okur; tür
      // sözlüğü bunu KAPSAYAMAZ (oda da tünel de negatif olabilir).
      sign: cl.sign,
      shape: shape.shape,
      shapeWhy: shape.why,
      shapeInBand: shape.inBand,
      // BİNA biçiminin kanıtı: "symmetry" (ölçüldü) · "drawing" (çizim kararı)
      // · null (bina değil). Satır/rapor bu alanı okur, ikinci kural yazmaz.
      shapeEvidence: shape.shapeEvidence ?? null,
      // DİKEY GÖVDE bayrağı: sahne gövdeyi yüzeyden derinliğe çizer, satır
      // "dikey metal" sayılır (`objectSummary`). Kanıt: metal + kompakt iz +
      // ölçülen derinlik — yeni eşik yok.
      vertical: shape.vertical === true,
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
      // İZ İÇ DERİNLİĞİ (m): {fromM, toM, medM, cells} · aralık ölçülemezse null.
      // Satır/kart bandı buradan yazar; ikinci bir derinlik kuralı yok.
      interiorDepth,
      // TÜNEL KAPISI ölçüsü (kanıt kadar iddia): duvar çifti + derinlik.
      wallPair,
      // DİKEY YAPI KAPISI ölçüsü: ağız halkası + ölçü bandı (derinlik bilgi).
      shaft,
      tunnelWhy: tunnelCandidate
        ? [wallPair?.why, depthGate?.why].filter(Boolean).join(" · ")
        : null,
      // `objectSummary.tunnelSupport` bu alanları okur: tünel etiketi ölçülen
      // duvar çiftine bağlanır (canlı yolda ELIC `wallSupport`u yok).
      evidence: tunnelCandidate
        ? {
          wallSupport: wallPair?.measured === true ? wallPair.coverage : null,
          tunnelWalls: wallPair ? { ...wallPair } : null,
          tunnelDepth: depthGate ? { ...depthGate } : null,
          reasons: [wallPair?.why, depthGate?.why].filter(Boolean).map(String),
        }
        : undefined,
      magnetic: cl.peakCell.magnetic || 0,
      zScore: Number(cl.peakZ.toFixed(3)),
      // `null` = değer ÜRETİLMEDİ (boşluk); kademe/sıralama yine `tier`den gelir.
      confidence: confidence === null ? null : Number(confidence.toFixed(3)),
      valueMeasured,
      area: cl.area,
      // Ölçü (m) ve 3B için ölçek: en büyük ölçülen kenar.
      widthM: Number(widthM.toFixed(2)),
      lengthM: Number(lengthM.toFixed(2)),
      region,
      size: Number(Math.max(1.2, Math.max(widthM, lengthM)).toFixed(2)),
      // ÖLÇÜLEN düşük BÖLGE: iki eksende de `VOID_MIN_SPAN_M` üstünde açıklık
      // (ince bir koridor değil, alan). Kademe kapısı bunu ONAYLI sayar — kanıtı
      // görüntü-piksel alanı değil kendi ayak izi (`sensitivity.tierDetection`).
      measuredRegion: cl.sign < 0 && Math.min(spanXm, spanYm) >= VOID_MIN_SPAN_M,
      // MEKÂNSAL TUTARLILIK (0..1): kümenin dikdörtgenini doldurma oranı.
      // Karıştırılmış kontrolle ayrışmayı ölçmek için satırda taşınır.
      solidity: Number((clusterSolidity(cl, gridRes) ?? 0).toFixed(3)),
      // KÜME KOMŞULUĞU: üyelerin komşularıyla uyumu (gerekçe: `clusterCohesion`).
      // Ölçülemediyse null — iddia üretilmez, kapı da uygulanmaz.
      cohesion: cohesion === null ? null : Number(cohesion.toFixed(3)),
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
  // DİKEY METAL KAPISI: aynı derinlikte kompakt metal komşu YOKSA dikey iddia
  // düşer (tespit silinmez). Ölçüm/gerekçe `verticalColumn.js`te.
  const peered = applyVerticalPeers(detections);
  if (dipolePairing === false) return peered;
  // Hücre boyu (m): çerçevenin ortalama kenarı / ızgara çözünürlüğü.
  const cellM = ((spanW + spanL) / 2) / Math.max(1, Number(gridRes) || 1);
  return pairDipoles(peered, { cells: fusionGrid, cellM }).detections;
}

/**
 * KANIT KÜTLESİ — tespitlerin ÖLÇÜLEN ayak izi (hücre sayısı toplamı).
 *
 * Neden tespit SAYISI değil (0.4.487 ölçümü, 4 gerçek kayıt × 4 hücre boyu):
 * kaba hücre boyunda gerçek anomali BİRLEŞİR (az sayıda büyük küme), aynı
 * değerler karıştırıldığında ise serpişir (çok sayıda küçük küme). Ölçüldü
 * (143212 · 0,25 m): gerçek 13 küme/93 hücre, kontrol 34 küme/59 hücre — yani
 * sayı karşılaştırması kaba ızgarada yanlıdır ("kontrol gerçeği geçiyor"
 * gözlemi bu yapıdan doğuyor). Kaplanan hücre sayısı iddianın ölçüsüdür:
 * 0,115/0,25/0,5 m koşumlarında kontrol gerçeği geçmiyor (12/12, bir satırda
 * eşit); tek istisna nesnenin hücreden küçük kaldığı 0,92 m (4'e karşı 6 hücre)
 * — o boyda hücre bir ölçüm değil ortalamadır (ölçüm: `reports/mekansal-kapi`).
 */
export function claimsAreaCells(detections = []) {
  return (Array.isArray(detections) ? detections : []).reduce((sum, det) => {
    const area = Number(det?.area);
    return sum + (Number.isFinite(area) && area > 0 ? area : 0);
  }, 0);
}
