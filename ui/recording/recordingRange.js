/**
 * recordingRange.js — KAYIT ANALİZİ: her tespite ÇEKİM NOKTASINA uzaklık + yön.
 *
 * Çekim noktası = kaydın İLK ölçümü (operatörün cihazla durduğu yer). Kayıt
 * satırları zaman sırasıyla geldiği için ilk nokta ölçümün başlangıcıdır.
 *
 * Kural YENİ DEĞİL: mesafe/kerteriz `hybrid/targetRange`ten gelir (tek kaynak;
 * burada ikinci bir `hypot`/`atan2` yazılmaz). Birim yalnız operatör metrajı
 * varsa metredir (`plan.basis === "operator"`); aksi hâlde tarama sırası
 * ızgarasının birimidir ve metin "birim" der — metre iddia edilmez.
 */

import { RANGE_FRAME_NOTE, targetRange } from "../hybrid/targetRange.js";

/** Referansın tek cümlelik tanımı (panel kendi cümlesini kurmaz). */
export const CAPTURE_ORIGIN_NOTE = "uzaklık/yön çekim noktasına (kaydın ilk ölçümü) göredir";

/**
 * Çekim noktası taranan alanın dışında kaldığında kullanılan tek etiket.
 *
 * Uzaklık YİNE doğrudur (noktadan noktaya); ancak büyük çıkan değerin sebebi
 * budur — satırda ve notta yazılmazsa operatör "neden 28 birim?" diye sorar.
 */
export const CAPTURE_OUTSIDE_LABEL = "alan dışı";
export const CAPTURE_OUTSIDE_NOTE = "çekim noktası taranan alanın DIŞINDA";

/** Operatör referansı seçtiğinde kullanılan tek cümle (varsayılan ilk ölçüm). */
export const CAPTURE_REFERENCE_NOTE = "uzaklık/yön seçilen referans noktasına göredir";

/**
 * Operatörün girdiği metraj (en/boy, metre) — ikisi de geçerliyse çerçeve.
 *
 * Boş/0/negatif alan `null` döner: "metraj girilmedi" demektir, uydurma
 * çerçeve kurulmaz (uzaklıklar o zaman tarama sırası biriminde kalır).
 *
 * @param {number|string|null} width
 * @param {number|string|null} length
 * @returns {{widthM:number, lengthM:number}|null}
 */
export function recordingFrameFromValues(width, length) {
  const w = num(width);
  const l = num(length);
  if (w === null || l === null || w <= 0 || l <= 0) return null;
  return { widthM: w, lengthM: l };
}

/**
 * OPERATÖR METRAJINDAN ÖLÇEK — birim/metre (eksen başına).
 *
 * Tarama sırası ızgarası fiziksel ölçek taşımaz; kaydın veri sınırı ızgara
 * birimidir. Operatör "taranan alan 11 × 6,3 m" derse ölçek = veri sınırı /
 * metrajdır. Çerçeveyi metraja EŞİTLEMEK yanlış olurdu: `fitFrameToBounds`
 * veri büyükse çerçeveyi büyütür ve "28 m" bir metre iddiası olurdu.
 *
 * `rangeBetween` bu ölçeği böler (`Δx/sx`) → metre. Ölçek yoksa `null`.
 *
 * @param {{frame?:{widthM:number,lengthM:number}|null, bounds?:object|null}} input
 * @returns {{x:number, y:number}|null} birim/metre
 */
export function captureScale({ frame = null, bounds = null } = {}) {
  const w = num(frame?.widthM);
  const l = num(frame?.lengthM);
  const xMin = num(bounds?.xMin);
  const xMax = num(bounds?.xMax);
  const yMin = num(bounds?.yMin);
  const yMax = num(bounds?.yMax);
  if (!(w > 0) || !(l > 0)) return null;
  if (xMin === null || xMax === null || yMin === null || yMax === null) return null;
  const spanX = xMax - xMin;
  const spanY = yMax - yMin;
  if (!(spanX > 0) || !(spanY > 0)) return null;
  return {
    x: Number((spanX / w).toFixed(4)),
    y: Number((spanY / l).toFixed(4)),
  };
}

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Kaydın çekim noktası (ilk ölçüm) — TESPİT UZAYINDA.
 *
 * İlk nokta VERİ uzayındadır (tarama ızgarası indeksi ya da konum noktası);
 * tespitler ise çerçeve uzayındadır (`structureTiers`: `x = (cx − 0,5) × en`).
 * İkisini eşlemek için İKİNCİ bir yerleştirme kuralı yazılmaz: `buildDataGrid`in
 * yazdığı `stats.origin` okunur — hücre normalizasyonu `(p − origin) / çerçeve`.
 *
 * Çerçeve/origin yoksa ham nokta döner (birim iddiası yok).
 *
 * @param {object|null} recording
 * @param {{frame?:object, stats?:object}|null} built — `radarDepthFromPoints().built`
 * `inside`: çekim noktası çerçevenin içinde mi (`false` = taranan alanın
 * dışında; `null` = çerçeve yok, bilinmiyor).
 *
 * @returns {{x:number, z:number, inside:boolean|null}|null}
 */
export function captureOriginOf(recording, built = null) {
  const list = recording?.points?.length
    ? recording.points
    : (Array.isArray(recording?.radarPoints) ? recording.radarPoints : []);
  const first = list[0];
  const x = num(first?.x);
  // Tarama sırası ızgarası 2B'dir (`{x, y}`); konum noktaları `{x, y, z}`.
  // Tespitlerin düzlemi (x, z) olduğu için y buraya z olarak taşınır.
  const y = num(first?.z) ?? num(first?.y);
  if (x === null || y === null) return null;
  const frame = built?.frame || recording?.plan?.frame || null;
  const place = built?.stats?.origin || null;
  const w = num(frame?.widthM);
  const l = num(frame?.lengthM);
  const ox = num(place?.x);
  const oy = num(place?.y);
  if (w && l && ox !== null && oy !== null) {
    return captureOriginAt({ fx: (x - ox) / w, fy: (y - oy) / l }, { frame });
  }
  return { x, z: y, inside: null };
}

/**
 * NORMALİZE referans noktası (çerçevede 0..1) → tespit uzayı.
 *
 * Operatör referansı 2B plandan ya da tarama satırından seçer; saklanan şey
 * piksel/çerçeve birimi DEĞİL normalize konumdur. Böylece metraj girilip
 * çıkarıldığında ya da çerçeve yeniden kurulduğunda referans AYNI fiziksel
 * noktada kalır (ikinci bir yerleştirme kuralı yok; `captureOriginOf` de
 * buradan geçer).
 *
 * @param {{fx:number, fy:number}|null} point
 * @param {{frame?:object|null}|null} built
 * @returns {{x:number, z:number, inside:boolean}|null} çerçeve yoksa `null`
 */
export function captureOriginAt(point = null, built = null) {
  const fx = num(point?.fx);
  const fy = num(point?.fy);
  if (fx === null || fy === null) return null;
  const frame = built?.frame || null;
  const w = num(frame?.widthM);
  const l = num(frame?.lengthM);
  if (!(w > 0) || !(l > 0)) return null;
  return {
    x: Number(((fx - 0.5) * w).toFixed(3)),
    z: Number(((fy - 0.5) * l).toFixed(3)),
    // Taranan alan = çizilen çerçeve; dışındaki nokta ölçüme girmez.
    inside: fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1,
  };
}

/**
 * Tespit uzayındaki bir nokta → NORMALİZE çerçeve konumu (0..1).
 *
 * Plan tıklaması ve tarama satırı bu yoldan referansa çevrilir; saklanan
 * normalize konum `captureOriginAt` ile geri okunur (tek çift dönüşüm).
 *
 * @param {{x:number, z:number}|null} point
 * @param {{widthM:number, lengthM:number}|null} frame
 * @returns {{fx:number, fy:number}|null}
 */
export function capturePointNormalised(point = null, frame = null) {
  const x = num(point?.x);
  const z = num(point?.z);
  const w = num(frame?.widthM);
  const l = num(frame?.lengthM);
  if (x === null || z === null || !(w > 0) || !(l > 0)) return null;
  return {
    fx: Number((x / w + 0.5).toFixed(5)),
    fy: Number((z / l + 0.5).toFixed(5)),
  };
}

/**
 * TABLO HÜCRESİ için menzil metnini mesafe · yön olarak ayır.
 *
 * `veri çerçevesi` kuyruğu her satırda tekrar ediyordu ve dar ekranda hücreyi
 * 5 satıra kadar sarıyordu; kuyruk notta zaten yazıyor, tam metin hücrenin
 * `title`ında durur. Mesafe/yön ayrı parçalar olunca yalnız ARALARINDA satır
 * kırılır (`white-space: nowrap` her parçanın içinde).
 *
 * @param {string|null|undefined} text — `captureRangeText`
 * @returns {{distance:string, bearing:string}}
 */
export function captureRangeCellParts(text) {
  const parts = String(text ?? "")
    .split(" · ")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length && parts[parts.length - 1] === RANGE_FRAME_NOTE) parts.pop();
  return { distance: parts[0] || "", bearing: parts[1] || "" };
}

/**
 * KAYDIN CİHAZ İZİ — tespitlerle AYNI sahne uzayında (m ya da tarama birimi).
 *
 * Kayıt noktaları VERİ uzayındadır (konum izi ya da tarama ızgarası);
 * tespitler ise `buildDataGrid` yerleştirmesinden geçmiş çerçeve uzayındadır.
 * İkinci bir yerleştirme kuralı yazılmaz: `captureOriginOf`in okuduğu
 * `stats.origin` + `frame` burada da kullanılır. Operatör metrajı varsa eksen
 * ölçeği (`scale`, birim/metre) aynı şekilde bölünür — böylece cihaz işareti
 * metre uzayındaki yüzeyin/gövdelerin üstünde yürür.
 *
 * @param {object|null} recording — `createRecording` çıktısı
 * @param {{frame?:object, stats?:object}|null} built
 * @param {{scale?:{x:number,y:number}|null, maxPoints?:number}} [options]
 * @returns {Array<{x:number, z:number, row:number, rows:number}>} sıralı iz;
 *   yerleştirme yoksa `[]`. `row`/`rows`: HAM satır indeksi ve ham satır sayısı —
 *   saat ÖLÇÜLEN x/y yokken bu sıradan akar (`recordingScene.progressAt`).
 */
export function recordingTrackOf(recording, built = null, { scale = null, maxPoints = 4000 } = {}) {
  const raw = recording?.points?.length
    ? recording.points
    : (Array.isArray(recording?.radarPoints) ? recording.radarPoints : []);
  const frame = built?.frame || recording?.plan?.frame || null;
  const place = built?.stats?.origin || null;
  const w = num(frame?.widthM);
  const l = num(frame?.lengthM);
  const ox = num(place?.x);
  const oy = num(place?.y);
  if (!(w > 0) || !(l > 0) || ox === null || oy === null) return [];
  const sx = num(scale?.x);
  const sy = num(scale?.y);
  const stride = Math.max(1, Math.ceil(raw.length / Math.max(1, Number(maxPoints) || 4000)));
  const points = [];
  for (let i = 0; i < raw.length; i += stride) {
    const p = raw[i];
    const x = num(p?.x);
    // Nokta 2B'dir: plan ekseni `y` (tarama ızgarası) — `z` varsa o da kabul.
    const y = num(p?.y) ?? num(p?.z);
    if (x === null || y === null) continue;
    let px = ((x - ox) / w - 0.5) * w;
    let pz = ((y - oy) / l - 0.5) * l;
    if (sx > 0) px /= sx;
    if (sy > 0) pz /= sy;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
    const last = points[points.length - 1];
    if (last && Math.abs(last.x - px) < 1e-6 && Math.abs(last.z - pz) < 1e-6) continue;
    // `row`/`rows` TEKRAR ATILSA DA korunur: saat satır sırasıyla akarken
    // duruş satırları kaybolmasın (yoksa oran yanlış bölünür).
    points.push({
      x: Number(px.toFixed(3)),
      z: Number(pz.toFixed(3)),
      row: i,
      rows: raw.length,
    });
  }
  return points;
}

/**
 * Tespitlere çekim noktasına göre menzil/kerteriz ekle.
 *
 * @param {Array} detections
 * @param {{origin?:{x:number,z:number}|null, unit?:string|null,
 *   scale?:{x:number,y:number}|null}} [options]
 *   `scale`: birim/metre (operatör metrajı) — verilirse metin METRE yazar.
 * @returns {Array} tespitler; `captureRange` + `captureRangeText` eklenmiş
 */
export function withCaptureRange(detections = [], { origin = null, unit = null, scale = null } = {}) {
  const list = Array.isArray(detections) ? detections : [];
  if (!origin) return list;
  return list.map((det) => {
    const x = num(det?.x);
    const z = num(det?.z);
    if (x === null || z === null) {
      return { ...det, captureRange: null, captureRangeText: "", captureOriginOutside: origin.inside === false };
    }
    const range = targetRange({
      from: { x: origin.x, y: origin.z },
      to: { x, y: z },
      unit,
      scale,
    });
    return {
      ...det,
      captureRange: range,
      captureRangeText: range.ok ? range.text : "",
      // Satır kendi bayrağını taşır: sunum metni panelde bir kez eklenir.
      captureOriginOutside: origin.inside === false,
    };
  });
}

/**
 * METRAJ ÖLÇEĞİYLE GEOMETRİYİ METREYE ÇEVİR — ölçü, derinlik ve çizim.
 *
 * Uzaklık `withCaptureRange`te metreye çevriliyordu; ölçü (widthM/lengthM),
 * derinlik ve 3B/2B yerleşim (x/y/z) tarama biriminde kalıyordu. Aynı ölçekten
 * geçirilmezse tabloda "2,5 m uzakta · 3,7 × 0,7 ölçü" gibi iki birim yan yana
 * görünür ve kutu, konumuna göre yanlış oranda çizilir.
 *
 * Eksen kuralı `captureScale`in aynısıdır (en → x, boy → z). Derinlik DÜŞEY
 * eksendir: tarama düzleminde karşılığı yoktur, bu yüzden hücre adımıyla AYNI
 * kural kullanılır — eksen ölçeklerinin ortalaması (`buildStructureDetections`
 * `cellSizeM` de ortalamayı okur). Ölçek yoksa liste DEĞİŞMEDEN döner: metraj
 * girilmediğinde davranış aynen kalır (birim iddiası yok).
 *
 * @param {Array} detections
 * @param {{scale?:{x:number,y:number}|null}} [options] — birim/metre
 * @returns {Array} aynı sıra; geometri metre, `depthUnit: "m"`
 */
export function withMetricGeometry(detections = [], { scale = null } = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const sx = num(scale?.x);
  const sy = num(scale?.y);
  if (!(sx > 0) || !(sy > 0)) return list;
  const sz = (sx + sy) / 2;
  const div = (value, by) => {
    const n = num(value);
    return n === null ? value : Number((n / by).toFixed(3));
  };
  return list.map((det) => {
    if (!det || typeof det !== "object") return det;
    const widthM = div(det.widthM, sx);
    const lengthM = div(det.lengthM, sy);
    const size = num(widthM) !== null && num(lengthM) !== null
      ? Number(Math.max(Number(widthM), Number(lengthM)).toFixed(3))
      : div(det.size, sz);
    return {
      ...det,
      x: div(det.x, sx),
      z: div(det.z, sy),
      y: div(det.y, sz),
      widthM,
      lengthM,
      depth: div(det.depth, sz),
      size,
      // Tünel uç noktaları da aynı eksen ölçeğinden (kutu geometrisi).
      ...(num(det.x0) !== null ? { x0: div(det.x0, sx) } : {}),
      ...(num(det.x1) !== null ? { x1: div(det.x1, sx) } : {}),
      ...(num(det.z0) !== null ? { z0: div(det.z0, sy) } : {}),
      ...(num(det.z1) !== null ? { z1: div(det.z1, sy) } : {}),
      // Derinlik artık metre: satır/künye "birim" demez.
      depthUnit: "m",
    };
  });
}
