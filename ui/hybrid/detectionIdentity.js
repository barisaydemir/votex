/**
 * detectionIdentity.js — CSV dilim ve füzyon tespitlerinin ARŞİV KİMLİĞİ (saf).
 *
 * Sorun: bu iki model her analizde YENİDEN üretilir; liste sırası (index) analiz
 * başına kayar. Karar sıraya yazılsaydı yeniden analizde BAŞKA bir tespitin
 * işareti olurdu. ELIC yapılarında bu sorun `structures.labels` kaydının
 * ÖLÇÜLEN merkez taşımasıyla çözülmüş (Rust ±0,02 normalize ile eşler). Bu
 * modül aynı sözleşmeyi iki tespite uygular:
 *
 *   kimlik = kaynak (`csv` | `fusion`)
 *          + GİRDİ parmak izi (hangi veri kümesi/görüntü üretti)
 *          + tür (chamber | tunnel | metal)
 *          + ÖLÇÜLEN merkez (kaynak birimi) + ölçüm çerçevesi
 *
 * Parmak izi eşleşmezse karar BAŞKA bir veri kümesine uygulanmaz — "harita
 * başka, objeler aynı" hatasının (0.4.372) etiket tarafındaki karşılığı budur.
 * Çerçeve kayda yazılır çünkü eşleme payı (±%2) çerçevenin büyük kenarına göre
 * ölçülür; tespitin ham merkezi kaydın KENDİ çerçevesine göre normalize edilir
 * (ikinci bir çerçeve kuralı yok).
 *
 * DOM/THREE yok — saf ve birim testli. Kalıcı yazım çağıranın işidir
 * (`unifiedPanel` → `main.js` → arşiv `surface.json`).
 */
import { normaliseImageName } from "./elicScope.js";
import { normaliseLabelCenter, normaliseLabelFrame } from "../viewer/structureLabels.js";

/** Karar verilebilen tespit kaynakları (Rust `StructureLabel.source` ile aynı). */
export const DETECTION_LABEL_SOURCES = Object.freeze({ csv: "csv", fusion: "fusion" });

/** Tespit türleri — `STRUCTURE_LABEL_KINDS`in ölçülebilir alt kümesi (void yok). */
export const DETECTION_LABEL_KINDS = Object.freeze(["chamber", "tunnel", "metal"]);

function num(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function round2(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
}

/**
 * CSV verisinin ölçüm çerçevesi (veri sınırları, kaynak birimi).
 *
 * İkinci eksen için önce `z` sınırı, yoksa `y` sınırı okunur; ikisi de sıfır
 * genişlikteyse (tek çizgi taraması) çerçeve kurulamaz — `null` (uydurma
 * genişlik yazılmaz).
 *
 * @param {Object|null} csvData — `state.csvData`
 * @returns {{xMin:number,xMax:number,yMin:number,yMax:number}|null}
 */
export function csvFrameOf(csvData) {
  if (!csvData || typeof csvData !== "object") return null;
  const xMin = num(csvData.xMin);
  const xMax = num(csvData.xMax);
  if (xMin === null || xMax === null || !(xMax > xMin)) return null;
  const candidates = [
    [num(csvData.zMin), num(csvData.zMax)],
    [num(csvData.yMin), num(csvData.yMax)],
  ];
  const pair = candidates.find(([lo, hi]) => lo !== null && hi !== null && hi > lo);
  if (!pair) return null;
  return { xMin, xMax, yMin: pair[0], yMax: pair[1] };
}

/**
 * Füzyon tespitlerinin çerçevesi — sahnenin metraj çerçevesi (merkez 0).
 *
 * Tespitler `structureTiers`te `x = (gx - 0.5) * en`, `z = (gy - 0.5) * boy`
 * olarak üretilir; normalize bu çerçevede yapılır.
 *
 * @param {{widthM?:number, lengthM?:number}|null} frame
 * @returns {{xMin:number,xMax:number,yMin:number,yMax:number}|null}
 */
export function fusionFrameOf(frame) {
  const width = num(frame?.widthM);
  const length = num(frame?.lengthM);
  if (width === null || length === null || !(width > 0) || !(length > 0)) return null;
  return { xMin: -width / 2, xMax: width / 2, yMin: -length / 2, yMax: length / 2 };
}

/**
 * Tespitin ÖLÇÜLEN merkezi (kaynak birimi).
 *
 * CSV: oda/metal `cx`/`cy`, tünel iki ucun ortası. Füzyon: `x`/`z` (yoksa
 * `cx`/`cz`), tünel `x0`/`z0`–`x1`/`z1` ortası. Ölçü yoksa `null`.
 *
 * @param {string} source — csv | fusion
 * @param {string} kind — chamber | tunnel | metal
 * @param {Object} det
 * @returns {{x:number, y:number}|null}
 */
export function detectionCenter(source, kind, det) {
  if (!det || typeof det !== "object") return null;
  const src = String(source || "");
  if (src === DETECTION_LABEL_SOURCES.csv) {
    if (kind === "tunnel") {
      const x0 = num(det.x0);
      const x1 = num(det.x1);
      const y0 = num(det.y0);
      const y1 = num(det.y1);
      if (x0 === null || x1 === null || y0 === null || y1 === null) return null;
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    }
    const x = num(det.cx ?? det.c_x);
    const y = num(det.cy ?? det.c_y);
    return x === null || y === null ? null : { x, y };
  }
  if (src === DETECTION_LABEL_SOURCES.fusion) {
    if (kind === "tunnel") {
      const x0 = num(det.x0);
      const x1 = num(det.x1);
      const z0 = num(det.z0);
      const z1 = num(det.z1);
      if (x0 === null || x1 === null || z0 === null || z1 === null) return null;
      return { x: (x0 + x1) / 2, y: (z0 + z1) / 2 };
    }
    const x = num(det.x ?? det.cx);
    const y = num(det.z ?? det.cz);
    return x === null || y === null ? null : { x, y };
  }
  return null;
}

/**
 * Girdi parmak izi — "bu tespitleri HANGİ veri üretti".
 *
 * CSV: nokta sayısı + sınırlar + toplamlar (aynı dosya → aynı iz; başka dosya
 * → farklı iz). Veri (cihaz) modunda nokta kümesi aynı kuralla özetlenir.
 * Görüntü adı okunamıyorsa `img:?` yazılır: karar yine de arşiv kaydının
 * içinde durur (kayıt zaten kareye bağlıdır), ama iki farklı veri kümesi
 * aynı izi ALMAZ çünkü veri kısmı farklıdır.
 *
 * @param {{csvData?:Object|null, dataPoints?:Array|null, imageName?:string}} [input]
 * @returns {string}
 */
export function analysisInputKey({ csvData = null, dataPoints = null, imageName = "" } = {}) {
  const image = normaliseImageName(imageName) || "?";
  const data = csvData
    ? csvInputKey(csvData)
    : (Array.isArray(dataPoints) && dataPoints.length ? pointsInputKey("data", dataPoints) : "");
  return `img:${image}|${data || "none"}`;
}

/** CSV veri kümesinin parmak izi (nokta sayısı + sınır + toplamlar). */
export function csvInputKey(csvData) {
  if (!csvData || typeof csvData !== "object") return "";
  const points = Array.isArray(csvData.points) ? csvData.points : [];
  const bounds = [csvData.xMin, csvData.xMax, csvData.yMin, csvData.yMax].map(round2).join(",");
  return pointsInputKey("csv", points, {
    count: points.length || Math.max(0, Number(csvData.pointCount) || 0),
    bounds,
  });
}

/** Nokta kümesi özeti: sayı + sınır + x/z/manyetik toplamları (kayan nokta kırpılır). */
function pointsInputKey(prefix, points, extra = null) {
  const list = Array.isArray(points) ? points : [];
  let sumX = 0;
  let sumY = 0;
  let sumM = 0;
  for (const point of list) {
    sumX += Number(point?.x) || 0;
    sumY += Number(point?.z ?? point?.y) || 0;
    sumM += Number(point?.magnetic ?? point?.m) || 0;
  }
  const count = extra?.count ?? list.length;
  const bounds = extra?.bounds || "";
  return `${prefix}:${count}:${bounds}:${round2(sumX)},${round2(sumY)},${round2(sumM)}`;
}

/**
 * Tek tespitin arşiv kimliği.
 *
 * @param {{source:string, kind:string, index?:number, det:Object,
 *          frame:Object|null, input:string}} input
 * @returns {{ok:true, identity:{source:string, kind:string, input:string,
 *   x:number, y:number, frame:Object, anchor:{nx:number,ny:number},
 *   widthM:number|null, lengthM:number|null, focusId:string}}
 *   | {ok:false, reason:string}} — sebep operatöre yazılır (sessiz kimliksizlik yok)
 */
export function detectionIdentity({ source, kind, index = 0, det, frame = null, input = "" } = {}) {
  const src = String(source || "");
  if (!Object.values(DETECTION_LABEL_SOURCES).includes(src)) {
    return { ok: false, reason: "tespit kaynağı tanınmadı" };
  }
  const type = String(kind || "");
  if (!DETECTION_LABEL_KINDS.includes(type)) {
    return { ok: false, reason: `tespit türü tanınmadı (${type || "boş"})` };
  }
  const box = normaliseLabelFrame(frame);
  if (!box) return { ok: false, reason: "ölçüm çerçevesi okunamadı" };
  const center = detectionCenter(src, type, det);
  if (!center) return { ok: false, reason: "tespitin ölçülen merkezi yok" };
  const key = String(input || "").trim();
  if (!key) return { ok: false, reason: "girdi parmak izi okunamadı" };
  const anchor = normaliseLabelCenter(center, box);
  if (!anchor) return { ok: false, reason: "merkez çerçeveye oturtulamadı" };
  const order = Math.max(0, Math.floor(Number(index) || 0));
  return {
    ok: true,
    identity: {
      source: src,
      kind: type,
      input: key,
      x: center.x,
      y: center.y,
      frame: box,
      anchor,
      widthM: num(det?.widthM ?? det?.width_m),
      lengthM: num(det?.lengthM ?? det?.length_m),
      // Odak kimliği GÖRÜNÜM bağıdır (indeks tabanlı); kalıcı kimlik ölçülen
      // merkez + parmak izidir — arşiv eşlemesi `structureLabelMatch` ile.
      focusId: `${src}:${type}:${order}`,
    },
  };
}
