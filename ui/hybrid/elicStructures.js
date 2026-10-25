/**
 * elicStructures.js — Ölçülü ELIC yapılarını HİBRİT metraj çerçevesine taşı.
 * Saf (THREE/DOM yok), testli.
 *
 * Neden: ELIC yapı motorunun ölçülü çıktısı (oda/tünel/metal/su) KENDİ görüntü
 * haritası ölçeğinde yaşar (`ui/viewer/mesh.js` → `dta` katmanı, harita okuma
 * ölçeği). HİBRİT 3B sahnesi ise TEK ÖLÇEKLİDİR: metraj çerçevesi (en × boy).
 * İkisini ham hâlde aynı sahneye koymak uyuşmayan, kat kat büyük bir yapı yığını
 * üretirdi; bu yüzden ELIC yapıları çerçeveye TAŞINIR: plan konumu ve ölçü,
 * haritanın plan ölçüsünden çerçeveye EKSEN BAŞINA doğrusal eşlenir. Harita
 * ölçüsü ile çerçeve aynıysa ölçek ×1 olur ve çizilen ölçüler ölçülmüş
 * metrelerdir (kayıp yok). Derinlik ekseni bu eşlemeden BAĞIMSIZDIR (ölçülen
 * metre) — `frameScale.resolveHybridDepth` ile aynı kural.
 *
 * Sözleşme:
 *   - Satırlar TEK kaynaktan gelir: `objectSummary.rowsFromElicStructures`
 *     (panel listesi ile sahne AYNI tür/ölçü/derinlik sayısını okur; ikinci bir
 *     tür eşlemesi yazma).
 *   - Plan koordinatı olmayan yapı için tespit ÜRETİLMEZ (uydurma yer yok).
 *   - Harita ölçüsü okunamıyorsa hiç tespit üretilmez ve sebep söylenir.
 */

import { recordPointToWorld, recordSegmentToWorld } from "../viewer/coords.js";
import { normaliseFrame, scaleToFrame, isUnityScale } from "./frameScale.js";
import { rowsFromElicStructures } from "./objectSummary.js";

/**
 * Derinliği ÖLÇÜLMEMİŞ yapının 3B yerleşim yüksekliği (m).
 *
 * Bu bir ÖLÇÜM İDDİASI değildir: yalnız gövde sahneye otursun diye kullanılır,
 * derinlik cetvelini UZATMAZ (`deepestDepthMeter` `depthKnown === false` olanı
 * saymaz) ve panelde "derinlik belirsiz" yazılmaya devam eder — füzyon modeli
 * de bilinmeyen derinliği aynı şekilde nötr bir y değerine yerleştirir.
 */
const UNKNOWN_DEPTH_PLACEHOLDER_M = 5;

function positiveNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function numOrNull(value) {
  // `null`/"" sayıya çevrilirse 0 olur — yokluk "0 m" diye görünmemeli.
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

function fmtM(value) {
  return String(Math.round(Number(value) * 10) / 10);
}

function fmtScale(value) {
  const n = Math.round(Number(value) * 100) / 100;
  return String(n);
}

/**
 * ELIC görüntü haritasının PLAN ölçüsü (m) — ELIC sahnesinin gerçekten
 * kullandığı ölçü okunur.
 *
 * Sıra: `buildMesh`'in yazdığı `_computedMapW/_computedMapD` → `ground.js`
 * `surfaceMapDimensions` ile AYNI kural (metrikse metrik alanlar, değilse
 * render birimi alanları). Hiçbiri okunamazsa `null` döner ve çağıran hiçbir
 * şey çizmez (varsayılan harita ölçüsü UYDURULMAZ).
 *
 * @param {Object} surfaceLike — `state.surfaceState`
 * @returns {{widthM:number, lengthM:number}|null}
 */
export function elicPlanExtent(surfaceLike) {
  const s = surfaceLike || {};
  const metric = !!(s.metricScaleCalibrated ?? s.metric_scale_calibrated);
  const metricW = positiveNumber(s.mapWidthM ?? s.map_width_m ?? s.mapSizeM ?? s.map_size_m);
  const metricD = positiveNumber(s.mapDepthM ?? s.map_depth_m);
  const renderW = positiveNumber(s.renderWidthUnits ?? s.render_width_units);
  const renderD = positiveNumber(s.renderDepthUnits ?? s.render_depth_units);
  const widthM = positiveNumber(s._computedMapW)
    ?? (metric ? metricW : renderW)
    ?? metricW
    ?? renderW;
  const lengthM = positiveNumber(s._computedMapD)
    ?? (metric ? (metricD ?? metricW) : (renderD ?? renderW))
    ?? metricD
    ?? renderD;
  if (widthM === null || lengthM === null) return null;
  return { widthM, lengthM };
}

/**
 * Taşıma notu: kaç yapı çizildi, hangi ölçekle ve ne atlandı.
 * Uydurma yok — çizilmemişken "çizildi" denmez, ölçek gizlenmez.
 */
function transportNote({ drawn, skipped, ext, frameNorm, scaleX, scaleZ }) {
  if (drawn === 0 && skipped === 0) return "";
  if (drawn === 0) {
    return `${skipped} ELIC yapısının plan konumu yok — metraj çerçevesine taşınmadı.`;
  }
  const sameScale = isUnityScale(scaleX, scaleZ);
  const parts = [
    `🧲 ${drawn} ELIC yapısı metraj çerçevesine taşındı`,
    `harita ${fmtM(ext.widthM)} × ${fmtM(ext.lengthM)} m → çerçeve ${fmtM(frameNorm.widthM)} × ${fmtM(frameNorm.lengthM)} m`,
    sameScale
      ? "ölçek ×1 — çizilen ölçüler ölçülmüş metre"
      : `ölçek ×${fmtScale(scaleX)} / ×${fmtScale(scaleZ)} · satır ölçüleri ELIC'in kendi metresi`,
  ];
  if (skipped > 0) parts.push(`${skipped} plan konumsuz atlandı`);
  return `${parts.join(" · ")}.`;
}

/** Plan ölçüsü nesnesini doğrula (eksik/geçersiz → null; uydurma yok). */
function planExtentOrNull(extent) {
  const extW = positiveNumber(extent?.widthM);
  const extL = positiveNumber(extent?.lengthM);
  return extW !== null && extL !== null ? { widthM: extW, lengthM: extL } : null;
}

/**
 * Ölçülü ELIC yapılarını metraj çerçevesindeki tespitlere çevir.
 *
 * Ölçü kaynağı normal (kare/kalibreli) yapı düzeniyle aynıdır
 * (`ui/viewer/coords.js`): nokta → `cx/cy`, hat → `x0/y0..x1/y1`; 0–1 normalize
 * ya da metre otomatik ayrılır. Tespitler füzyon tespitleriyle AYNI biçimdedir
 * (`{type, x, y, z, depth, depthKnown, widthM, lengthM, confidence}`) ki
 * sahne aynı çizim yolundan geçsin; `ref` kaynak yapıya referanstır
 * (`userData.structure`) — böylece obje listesi satırı mesh'i REFERANSLA bulur.
 *
 * @param {Object} input
 * @param {Object|null} input.structures — `surfaceState.structures`
 * @param {{widthM:number, lengthM:number}|null} input.extent — ELIC harita ölçüsü (m)
 * @param {number|{widthM:number, lengthM:number}} input.frame — metraj çerçevesi
 * @param {boolean} [input.sideView] — ELIC düzeni yan kesit mi (aynı koordinat kuralı)
 * @param {number} [input.sensitivityPercent=50] — ölçülü satırların kademesini
 *   çizen çubuk; taşınan tespit `tier` alanını KENDİ kovasına girmek için taşır
 *   (liste ve sahne aynı kararı okur — `tierFilter.tierKeyFor`)
 * @returns {{detections:Array, drawn:number, skipped:number, extent:Object|null,
 *   scaleX:number|null, scaleZ:number|null, note:string}}
 */
export function elicitFrameDetections({
  structures = null,
  extent = null,
  frame = null,
  sideView = false,
  sensitivityPercent = 50,
  sensitivityParams = null,
} = {}) {
  const frameNorm = normaliseFrame(frame, { fallbackM: 30 });
  const rows = rowsFromElicStructures(structures || {}, { sensitivityPercent, sensitivityParams });
  const ext = planExtentOrNull(extent);

  if (!ext) {
    return {
      detections: [],
      drawn: 0,
      skipped: rows.length,
      extent: null,
      scaleX: null,
      scaleZ: null,
      note: rows.length > 0
        ? "ELIC yapıları metraj çerçevesine taşınamadı: görüntü haritası ölçüsü okunamadı."
        : "",
    };
  }

  // Ölçek TEK kaynaktan (`frameScale.scaleToFrame`) — ikinci bir eşleme kuralı yok.
  const { scaleX, scaleZ } = scaleToFrame(ext, frameNorm);
  const detections = [];
  let skipped = 0;

  for (const row of rows) {
    const ref = row?.ref;
    if (!ref) {
      skipped += 1;
      continue;
    }
    // Hat (tünel) ya da nokta: hangi alan varsa o okunur — sıraya göre
    // eşleştirme yapılmaz, koordinatı olmayan yapı çizilmez.
    const segment = recordSegmentToWorld(ref, ext.widthM, ext.lengthM, sideView);
    const point = segment ? null : recordPointToWorld(ref, "cx", "cy", ext.widthM, ext.lengthM, sideView);
    if (!segment && (!point || point.mode === "invalid")) {
      skipped += 1;
      continue;
    }

    const widthM = numOrNull(row.widthM);
    const lengthM = numOrNull(row.lengthM);
    const depthMeasured = numOrNull(row.depth);
    const depthKnown = row.depthKnown === true && depthMeasured !== null;
    const depthM = depthKnown ? depthMeasured : UNKNOWN_DEPTH_PLACEHOLDER_M;

    const det = {
      type: row.type,
      ref,
      kind: row.kind || null,
      label: row.label,
      // Ölçü: satırın ÖLÇÜLEN değeri (panel listesiyle AYNI sayı) çerçeveye
      // eşlenir; ölçü yoksa `null` kalır (nötr en küçük kutu, uydurma ölçü yok).
      widthM: widthM === null ? null : round3(widthM * scaleX),
      lengthM: lengthM === null ? null : round3(lengthM * scaleZ),
      x: round3((segment ? (segment.a.x + segment.b.x) / 2 : point.x) * scaleX),
      z: round3((segment ? (segment.a.z + segment.b.z) / 2 : point.z) * scaleZ),
      y: -depthM,
      depth: depthM,
      depthKnown,
      confidence: numOrNull(row.confidence),
      // Kademe satırdan gelir (tek türetme yeri `objectSummary` → `sensitivity`):
      // sahne kovası, liste satırı ve süzgeç aynı kararı okur. Ölçüm yoksa
      // `null` kalır; kova eşlemesi bugünkü gibi "orta"ya düşer.
      tier: row.tier || null,
      source: row.source,
      // Metal sınıfı (oksitlenmiş taban / değerli metal olasılığı) satırdan
      // taşınır: sahne gövdesi ve kart aynı kararı okur (ikinci hesap yok).
      metalClass: row.metalClass ?? null,
      // Host'u geri çekilen kırmızı: sahne gövdesi ayrı dil çizer (kapalı
      // gövde değil) — karar satırdan gelir, sahnede ikinci kez türetilmez.
      independent: row.independent === true,
      metalLabel: row.metalLabel ?? null,
      metalSpread: row.metalSpread ?? null,
      metalWhy: row.metalWhy ?? "",
      shape: row.shape ?? null,
      shapeWhy: row.shapeWhy ?? "",
    };
    if (segment) {
      det.x0 = round3(segment.a.x * scaleX);
      det.z0 = round3(segment.a.z * scaleZ);
      det.x1 = round3(segment.b.x * scaleX);
      det.z1 = round3(segment.b.z * scaleZ);
    }
    detections.push(det);
  }

  return {
    detections,
    drawn: detections.length,
    skipped,
    extent: ext,
    scaleX,
    scaleZ,
    note: transportNote({ drawn: detections.length, skipped, ext, frameNorm, scaleX, scaleZ }),
  };
}

/**
 * Yüzey taşıma notu: kaç hücre, hangi ölçek, füzyon yüzeyinin yerine mi.
 * Uydurma yok — ölçek gizlenmez ve "yapılar kendi yüzeyinin üstünde" iddiası
 * ancak gerçekten taşındığında yazılır.
 */
function surfaceNote({ filled, ext, frameNorm, scaleX, scaleZ, fusionAvailable }) {
  const sameScale = isUnityScale(scaleX, scaleZ);
  const parts = [
    `🧭 ELIC görüntü manyetik yüzeyi metraj çerçevesinde çizildi${fusionAvailable ? " (füzyon yüzeyi yerine)" : ""}`,
    `${filled} hücre`,
    `harita ${fmtM(ext.widthM)} × ${fmtM(ext.lengthM)} m → çerçeve ${fmtM(frameNorm.widthM)} × ${fmtM(frameNorm.lengthM)} m`,
    sameScale ? "ölçek ×1 — ölçülen metre" : `ölçek ×${fmtScale(scaleX)} / ×${fmtScale(scaleZ)}`,
  ];
  return `${parts.join(" · ")} — taşınan ELIC yapıları kendi yüzeylerinin üstünde.`;
}

/**
 * ELIC GÖRÜNTÜsünün manyetik yüzeyini (image grid'i) metraj çerçevesine taşı.
 *
 * Yapılar için geçerli olan eşleme yüzey için de geçerlidir ve TEK eşlemedir:
 * `extractMagneticGrid` grid'i YALNIZ harita alanında (`mapX0` … genişlik)
 * örnekler, yani hücrenin ızgara oranı ile haritadaki oranı aynıdır. Bu yüzden
 * hücre merkezi çerçevede `((gx + 0.5)/res − 0.5) × en` olur — bu da yapıların
 * `(cx − 0.5) × en` eşlemesinin ta kendisidir (`ui/viewer/coords.js`). Yüzeyi
 * ikinci bir eğriyle taşımak gerekmez; `gridRender.createMagneticSurface`
 * hücreleri KENDİ konumuna (delik korunarak) yerleştirir ve bu taşımadır.
 *
 * Burada dönen `scaleX/scaleZ` operatöre ÖLÇEĞİ söylemek içindir; hücre
 * verisi (`cells`) `createMagneticSurface`'e verilir ve yapıların altında
 * kalan yüzey o olur. Görüntü grid'i boşsa (`filled` 0) çağıran füzyon grid'ini
 * çizer — bu durumda not üretilmez (sessiz; yüzey zaten görüntüden geliyor
 * olabilir, "taşındı" denmez).
 *
 * @param {Object} input
 * @param {Array} [input.grid] — image grid hücreleri ({gx, gy, nT}); boş hücre elenir
 * @param {{widthM:number, lengthM:number}|null} [input.extent] — ELIC harita plan ölçüsü (m)
 * @param {number|{widthM:number, lengthM:number}} [input.frame] — metraj çerçevesi
 * @param {boolean} [input.fusionAvailable] — füzyon yüzeyi de çizilebilir mi (not söyler)
 * @returns {{cells:Array, filled:number, extent:Object|null, scaleX:number|null,
 *   scaleZ:number|null, note:string}}
 */
export function elicitFrameSurface({ grid = [], extent = null, frame = null, fusionAvailable = false } = {}) {
  const frameNorm = normaliseFrame(frame, { fallbackM: 30 });
  // Veri olmayan hücre yüzey DEĞİLDİR: değeri okunamayan hücre elenir (delik
  // olarak değil, hiç yok gibi — taşıma yalnız ölçülmüş hücreleri anlatır).
  const cells = (Array.isArray(grid) ? grid : [])
    .filter((cell) => Number.isFinite(Number(cell?.nT ?? cell?.magnetic)));
  const empty = { cells: [], filled: 0, extent: null, scaleX: null, scaleZ: null, note: "" };
  if (cells.length === 0) return empty;

  const ext = planExtentOrNull(extent);
  if (!ext) {
    return {
      ...empty,
      note: "ELIC görüntü manyetik yüzeyi metraj çerçevesine taşınamadı: görüntü haritası ölçüsü okunamadı.",
    };
  }

  const { scaleX, scaleZ } = scaleToFrame(ext, frameNorm);
  return {
    cells,
    filled: cells.length,
    extent: ext,
    scaleX,
    scaleZ,
    note: surfaceNote({ filled: cells.length, ext, frameNorm, scaleX, scaleZ, fusionAvailable }),
  };
}
