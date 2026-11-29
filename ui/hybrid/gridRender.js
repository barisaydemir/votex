/**
 * gridRender.js — Grid → görsel eşleme (saf yardımcılar; DOM yok, test edilebilir).
 *
 * ELIC görüntü grid'i (`extractMagneticGrid`) ve füzyon grid'i (`fuseDataSources`)
 * SEYREKTİR: yalnız veri olan hücreler dizide yer alır — yeşil zemin, eşleşmeyen
 * piksel ve boş komşuluk hücreleri dizide yoktur. Bir hücrenin DİZİDEKİ SIRASINI
 * konumu sanmak hem 2D haritayı hem 3D yüzeyi kaydırır (hücreler birbirine
 * kayar, ızgaranın ölçeği bozulur). Bu modül her hücreyi `gy * gridRes + gx`
 * indeksine yerleştirir ve veri olmayan hücreyi DELİK olarak bırakır —
 * uydurma yok: boş hücre çizilmez, yüksekliği 0 ve rengi nötrdür.
 */

import * as THREE from "three";
import { normaliseFrame } from "./frameScale.js";
import { SCALE_HOLE_RGB, divergingColor } from "./signedScale.js";
import {
  CELL_SOURCE_CSV,
  CELL_SOURCE_DATA,
  CELL_SOURCE_IMAGE,
  cellSourceMask,
  supportCount,
  supportScaleText,
} from "./sourceMask.js";

// Metin kuralı `sourceMask`ta durur (saf): harita künyesi, panel notu ve sahne
// içi yüzey künyesi aynı cümleyi okur — burada yeniden yazılmaz. Eski çağrı
// yolları (testler) bu modülden okumaya devam eder.
export { supportScaleText };

/** Veri olmayan hücrenin rengi (0..1 RGB) — nötr koyu. Kaynak: `signedScale`. */
export const HOLE_COLOR = Object.freeze([...SCALE_HOLE_RGB]);

/** nT aralığı geçersizse kullanılan varsayılan (Proton ELIC ±500 nT). */
export const DEFAULT_NT_RANGE = 500;

/**
 * Manyetik hücre rengi (0..1 RGB) — **SIFIR YEŞİL**: mavi (negatif) → camgöbeği
 * → yeşil (0) → sarı → kırmızı (pozitif).
 *
 * Rampa `signedScale.divergingColor`te TEK yerde durur: ölçüm çubuğu da aynı
 * fonksiyonu okur (`signedScale().colorFor`), yani "çubukta yeşil, haritada
 * kırmızı" olamaz. Eski rampa sıfırda kırmızıydı (`rgb(204,0,51)`) ve nötr saha
 * "her yer kırmızı" okunuyordu — bkz. `reports/olcum-cubugu/latest.md`.
 *
 * `ntRange` SİMETRİK yarıçaptır (`±ntRange`); asimetrik ölçek isteyen çağrı
 * `signedScale(values, {mode:"measured"})` üretip `colorFor`unu kullanır.
 *
 * @param {number} nT
 * @param {number} [ntRange=500]
 * @returns {[number, number, number]}
 */
export function magneticCellColor(nT, ntRange = DEFAULT_NT_RANGE) {
  const range = Number.isFinite(ntRange) && ntRange > 0 ? ntRange : DEFAULT_NT_RANGE;
  if (nT === null || nT === undefined || nT === "") return [...HOLE_COLOR];
  const value = Number(nT);
  if (!Number.isFinite(value)) return [...HOLE_COLOR];
  return divergingColor(value, -range, range);
}

// ── DESTEK ISI KATMANI (2D harita + 3B yüzey) ──
//
// Isı görünümü EKLEMELİ bir katmandır: taban manyetik yüzey/harita renkleri
// analizde BİR kez yazılır ve görünüm tercihi onları ASLA değiştirmez. Isı
// katmanı ayrı çizilir (`createSupportHeatLayer`; 2D haritada tabanın ardından
// ikinci geçiş) ve `applySupportView` yalnız görünürlüğünü yazar. Böylece
// "kapalı" hâl analizden çıkan manyetik görünümün birebir kendisidir; tabanı
// solgunlaştıran bir yan etki yoktur (0.4.310). KABARTMA KORUNUR: katman
// geometrisi taban yüzeyin kopyasıdır (aynı vertex'ler, 1 cm üstte).

/** Görünüm adları — dize tek kaynak (panel/lejant bu değerleri kullanır). */
export const SUPPORT_VIEW_MAGNETIC = 'magnetic';
export const SUPPORT_VIEW_SUPPORT = 'support';

/**
 * YÜZEY PALETİ: manyetik rampa (varsayılan) ya da YEŞİL zemin (CANLI 3D).
 *
 * Yeşil palet operatör isteğidir (0.4.420): "harita yüzeyi yeşil olsun ve yarı
 * saydam olsun, altında oluşan yapılar görünür olsun". Renk hâlâ ÖLÇÜLEN
 * değerden türer (koyu → açık yeşil); değer aralığı yine `robustDisplayRange`den
 * gelir, sabit bir nT aralığı yazılmaz. Düşük alan mavisi KORUNUR (0.4.35x
 * operatör kuralı: negatif bölge mavi) — yeşil taban onu örtmez.
 */
export const SURFACE_PALETTE_MAGNETIC = 'magnetic';
export const SURFACE_PALETTE_GREEN = 'green';

/** Yeşil yüzeyin köşe renkleri (koyu → parlak); ölçülen orana göre karışır. */
export const GREEN_SURFACE_LOW_RGB = [0.09, 0.30, 0.13];
export const GREEN_SURFACE_HIGH_RGB = [0.36, 0.98, 0.46];

/**
 * Yeşil yüzeyin saydamlığı ve derinlik yazımı.
 *
 * `depthWrite: false` ŞART: yüzey derinlik yazarsa altındaki analiz gövdeleri
 * görünmez (sahne "boş" okunur). Saydamlık 0,42 — kabartma ve alttaki gövde
 * birlikte okunur.
 */
export const GREEN_SURFACE_OPACITY = 0.42;

/**
 * Yeşil paletin köşe rengi: ölçülen değer → koyu/açık yeşil.
 * @param {number} value @param {number} range
 * @returns {[number,number,number]}
 */
function greenSurfaceColor(value, range) {
  const span = Number.isFinite(range) && range > 0 ? range : 1;
  const t = Math.max(0, Math.min(1, (Number(value) || 0) / span * 0.5 + 0.5));
  return GREEN_SURFACE_LOW_RGB.map((low, i) => low + (GREEN_SURFACE_HIGH_RGB[i] - low) * t);
}

/**
 * Isı görünümünde en yüksek destekli hücrelerin sahne grubu (`targetMarks`
 * çizer). Yüzeyin ÇOCUĞUDUR: dünya/kademe görünürlüğünü ve temizliğini
 * yüzeyden miras alır; adı yalnız görünüm geçişinde (`applySupportView`) ve
 * testlerde okunur. Ayrı bir kök grup yazma (temizlikte kalırdı).
 */
export const SUPPORT_PEAKS_GROUP = 'hybridSupportPeaks';

/**
 * Isı KATMANININ sahne grubu (`createSupportHeatLayer`). Taban yüzeyin
 * ÇOCUĞUDUR: dünya/kademe görünürlüğünü ve temizliğini ondan miras alır;
 * görünürlüğü yalnız `applySupportView` yazar. Taban yüzeyin renklerine
 * dokunulmaz — katman kapatılınca manyetik görünüm birebir geri gelir.
 */
export const SUPPORT_HEAT_LAYER = 'hybridSupportHeatLayer';

/** Katman taban yüzeyin hemen üstünde durur (kopya geometri z-fighting yapmasın). */
export const HEAT_LAYER_LIFT_M = 0.01;

/**
 * Isı KATMANININ saydamlığı — operatör ayarı, tek kaynak.
 *
 * Katman taban yüzeyin geometri kopyasıdır: tam opakken manyetik kabartmayı
 * tümüyle örter ve yüzey "düzleşmiş" gibi görünür. Varsayılan 0.6 kabartmayı
 * alttan okunur bırakır; alt sınır 0.1 katmanın görünmez olmasını (kapalı
 * görünümle karışmasını) engeller.
 */
export const SUPPORT_HEAT_OPACITY_DEFAULT = 0.6;
export const SUPPORT_HEAT_OPACITY_MIN = 0.1;
export const SUPPORT_HEAT_OPACITY_MAX = 1;

let _heatOpacity = SUPPORT_HEAT_OPACITY_DEFAULT;

/**
 * Saydamlık girdisini okunur aralığa çöz.
 *
 * Okunamayan girdi (boş/NaN) VARSAYILANA düşer — uydurma bir saydamlık
 * yazılmaz; aralık dışı değer kırpılır.
 * @param {number|string|null} [value]
 * @returns {number} 0.1…1
 */
export function normaliseHeatOpacity(value = null) {
  // Boş girdi "ölçüm yok"tur: `Number(null)` 0'dır ve kırpılınca ALT SINIRA
  // düşerdi ("en saydam" gibi uydurma bir tercih). Varsayılana dön.
  if (value === null || value === undefined || value === '') return SUPPORT_HEAT_OPACITY_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return SUPPORT_HEAT_OPACITY_DEFAULT;
  return Math.max(SUPPORT_HEAT_OPACITY_MIN, Math.min(SUPPORT_HEAT_OPACITY_MAX, n));
}

/** Kayıtlı ısı katmanı saydamlığı (0.1…1). */
export function getSupportHeatOpacity() {
  return _heatOpacity;
}

/**
 * Saydamlık tercihini yaz (uygulama `applyHeatOpacity` işidir).
 * @param {number|string|null} value
 * @returns {number} yazılan (kırpılmış) değer
 */
export function setSupportHeatOpacity(value) {
  _heatOpacity = normaliseHeatOpacity(value);
  return _heatOpacity;
}

/** Panel etiketi: saydamlığı yüzde olarak yazar (tek biçim). */
export function supportHeatOpacityText(value = null) {
  const opacity = value === null || value === undefined
    ? _heatOpacity
    : normaliseHeatOpacity(value);
  return `%${Math.round(opacity * 100)}`;
}

/**
 * Isı rampası durakları: az ölçüm (koyu mavi) → çok ölçüm (kırmızı).
 * Durakların ton sırası MONOTONdur; renk hangi sayıyı kodladığını lejantta söyler.
 */
export const SUPPORT_HEAT_STOPS = Object.freeze([
  Object.freeze([0, Object.freeze([0.06, 0.12, 0.32])]),
  Object.freeze([0.35, Object.freeze([0.1, 0.55, 0.55])]),
  Object.freeze([0.7, Object.freeze([0.85, 0.8, 0.2])]),
  Object.freeze([1, Object.freeze([0.95, 0.25, 0.15])]),
]);

/**
 * Destek oranını ısı rengine çevir (0..1 RGB).
 * @param {number} ratio 0..1 (`densifyGrid().support`)
 * @returns {[number,number,number]} okunamayan oran → delik rengi (uydurma ısı yok)
 */
export function supportHeatColor(ratio) {
  // Ölçüm YOKLUĞU (null/undefined) delik rengidir: 0'a düşürülseydi "en az
  // ölçülmüş hücre" gibi koyu mavi boyanır ve olmayan bir ölçüm iddia edilirdi.
  if (ratio === null || ratio === undefined) return [...HOLE_COLOR];
  const value = Number(ratio);
  if (!Number.isFinite(value)) return [...HOLE_COLOR];
  const t = Math.max(0, Math.min(1, value));
  for (let i = 1; i < SUPPORT_HEAT_STOPS.length; i += 1) {
    const [t1, c1] = SUPPORT_HEAT_STOPS[i];
    if (t <= t1) {
      const [t0, c0] = SUPPORT_HEAT_STOPS[i - 1];
      const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      return [0, 1, 2].map((k) => c0[k] + (c1[k] - c0[k]) * f);
    }
  }
  return [...SUPPORT_HEAT_STOPS[SUPPORT_HEAT_STOPS.length - 1][1]];
}

let _supportView = false;

/** Kullanıcı tercihi: hücre rengi desteği mi kodlasın (taban: manyetik). */
export function isSupportHeatView() {
  return _supportView;
}

/**
 * Tercihi yaz (uygulama `applySupportView`/`createUnified2DMap` işidir).
 * @param {boolean} on
 * @returns {string} yeni görünüm adı
 */
export function setSupportHeatView(on) {
  _supportView = !!on;
  return _supportView ? SUPPORT_VIEW_SUPPORT : SUPPORT_VIEW_MAGNETIC;
}

/**
 * Görünüm adını çöz: tanınmayan/eksik değer KAYITLI tercihe düşer (uydurma yok).
 * @param {string|boolean|null} view
 * @returns {string}
 */
export function normaliseSurfaceView(view = null) {
  if (view === SUPPORT_VIEW_SUPPORT || view === true) return SUPPORT_VIEW_SUPPORT;
  if (view === SUPPORT_VIEW_MAGNETIC || view === false) return SUPPORT_VIEW_MAGNETIC;
  return _supportView ? SUPPORT_VIEW_SUPPORT : SUPPORT_VIEW_MAGNETIC;
}

/**
 * Yüzey vertex rengi: TEK karar yeri (taban yüzey ve ısı katmanı bunu okur).
 *
 * Manyetik renk DESTEKTEN bağımsızdır: destek yalnız ısı katmanını renklendirir.
 * @param {string} mode — `SUPPORT_VIEW_*`
 * @param {{has:boolean, value:number, ratio:number}} cell
 * @param {number} range
 * @returns {[number,number,number]}
 */
function surfaceVertexColor(mode, cell, range) {
  if (!cell.has) return [...HOLE_COLOR];
  return mode === SUPPORT_VIEW_SUPPORT
    ? supportHeatColor(cell.ratio)
    : magneticCellColor(cell.value, range);
}

/** Yüzeyin yeniden boyanabilmesi için taşıdığı ölçüm verisi (yoksa null). */
export function surfaceViewData(mesh) {
  const data = mesh?.userData?.surfaceView;
  return data && data.res > 0 && data.values ? data : null;
}

/**
 * Taban yüzeyden BAĞIMSIZ ısı katmanı üret (geometri kopyası, 1 cm üstte).
 *
 * Renkler analizde BİR kez yazılır (`support[i]`, destek oranı): yüksek destek
 * kırmızıya, düşük destek koyu maviye. Taban yüzeyin renkleri ELLENMEZ; katman
 * yalnız görünürlükle açılır/kapanır. Destek ölçülemiyorsa (veri yok) katman
 * ÜRETİLMEZ — "ısı" iddiası olmayan bir katman çizilmez.
 *
 * Saydamlık `getSupportHeatOpacity()`ten gelir (varsayılan 0.6): katman üstte
 * durur, altındaki manyetik kabartmanın okunmasını tümüyle kesmez. Değer
 * sonradan `applyHeatOpacity` ile malzemeye yazılır (geometri yeniden kurulmaz).
 *
 * @param {THREE.Mesh} surface — `createMagneticSurface` çıktısı (`userData.surfaceView`)
 * @returns {THREE.Mesh|null}
 */
export function createSupportHeatLayer(surface) {
  const data = surfaceViewData(surface);
  const baseGeo = surface?.geometry;
  if (!data || !baseGeo?.attributes?.position) return null;
  const geometry = baseGeo.clone();
  const vertices = geometry.attributes.position.count;
  const colors = new Float32Array(vertices * 3);
  for (let i = 0; i < vertices; i += 1) {
    const v = i * 3;
    const [r, g, b] = i < data.filled.length
      ? surfaceVertexColor(SUPPORT_VIEW_SUPPORT, {
        has: data.filled[i] === 1,
        value: data.values[i],
        ratio: data.support[i],
      }, data.range)
      : [...HOLE_COLOR];
    colors[v] = r;
    colors[v + 1] = g;
    colors[v + 2] = b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    opacity: _heatOpacity,
    side: THREE.DoubleSide,
    // Kopya geometri tabanla aynı yerde: ofset z-fighting'i keser (1 cm lift
    // büyük çerçevelerde tek başına yeterli olmayabilir).
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const layer = new THREE.Mesh(geometry, material);
  layer.name = SUPPORT_HEAT_LAYER;
  layer.userData.supportHeatLayer = true;
  layer.position.y = HEAT_LAYER_LIFT_M;
  layer.renderOrder = 1;
  layer.visible = false;
  return layer;
}

/**
 * Isı KATMANINI ve zirve işaretlerini aç/kapa — TABAN YÜZEY BOYANMAZ.
 *
 * Isı görünümü ayrı bir katmandır (`createSupportHeatLayer`): taban manyetik
 * yüzeyin renkleri analizde bir kez yazılır, görünüm geçişi onlara dokunmaz.
 * Bu yüzden "kapalı" hâl analizden çıkan manyetik görünümün birebir kendisidir;
 * aç/kapa geometri/kamera işi üretmez (yalnız iki bool yazılır).
 *
 * @param {THREE.Object3D} scene
 * @param {string|null} [view] — null: kayıtlı tercih
 * @returns {{view:string, layers:number, applied:number}} `applied` = sahnede ısı katmanı var mı
 */
export function applySupportView(scene, view = null) {
  const mode = normaliseSurfaceView(view);
  const show = mode === SUPPORT_VIEW_SUPPORT;
  let layers = 0;
  scene?.traverse?.((obj) => {
    if (!obj.userData?.supportHeatLayer) return;
    obj.visible = show;
    // Saydamlık tercihi her geçişte yazılır: sahne yeniden kurulduğunda da
    // kayıtlı değer katmana uygulanır (tek yazan yer burası + `applyHeatOpacity`).
    if (obj.material) obj.material.opacity = _heatOpacity;
    layers += 1;
  });
  const peaks = scene?.getObjectByName?.(SUPPORT_PEAKS_GROUP) || null;
  if (peaks) peaks.visible = show;
  return { view: mode, layers, applied: layers };
}

/**
 * Isı katmanı saydamlığını KAYITLI tercihten yaz — taban yüzeye dokunmaz.
 *
 * Yalnız `material.opacity` değişir: geometri, konum, görünüm ve kamera aynı
 * kalır (saydamlık shader yeniden derlemesi gerektirmez).
 * @param {THREE.Object3D} scene
 * @returns {{opacity:number, layers:number}}
 */
export function applyHeatOpacity(scene) {
  let layers = 0;
  scene?.traverse?.((obj) => {
    if (!obj.userData?.supportHeatLayer) return;
    if (obj.material) obj.material.opacity = _heatOpacity;
    layers += 1;
  });
  return { opacity: _heatOpacity, layers };
}

/**
 * Hücrenin 2D haritada çizilen rengi — görünüm kararı TEK yerde.
 *
 * Taban geçiş `SUPPORT_VIEW_MAGNETIC` ile SAF manyetik rengi çizer (destek
 * solgunlaştırması YOK); ısı geçişi `SUPPORT_VIEW_SUPPORT` ile katman rengini.
 * @param {string} mode
 * @param {{has:boolean, value:number, ratio:number}} cell
 * @param {number} range
 * @returns {[number,number,number]}
 */
export function mapCellColor(mode, cell, range) {
  if (!cell.has) return [...HOLE_COLOR];
  return normaliseSurfaceView(mode) === SUPPORT_VIEW_SUPPORT
    ? supportHeatColor(cell.ratio)
    : magneticCellColor(cell.value, range);
}

// ── HÜCRE KAYNAĞI (ısı görünümünde ÇİZGİ deseni) ──
//
// Isı rengi desteğin MİKTARINI kodlar; kaynak (görüntü / CSV / füzyon) ikinci
// bir renk kanalına giremez (rampa renk uzayını dolduruyor). Bu yüzden kaynak
// hücrenin içine çizilen desenle okunur: yalnız CSV = tek eğik çizgi (╱),
// görüntü+CSV = çapraz desen (▨); yalnız görüntü İŞARETSİZDİR (çoğunluk —
// her hücreyi boyamak haritayı metne çevirirdi). Çizim kararı da burada durur
// (`sourceHatchSegments`); panel deseni yeniden türetmez.

/** Kaynak taraması rengi — ısı rampasının hiçbir durağına benzemeyen nötr. */
export const SOURCE_HATCH_COLOR = 'rgba(255,255,255,0.62)';

/** Kaynak taraması çizgi kalınlığı (px). */
export const SOURCE_HATCH_LINE_WIDTH = 1;

/**
 * Bir hücrenin kaynak tarama çizgileri (tuval koordinatında segmentler).
 *
 * Kaynağı okunamayan ya da yalnız görüntüden beslenen hücre için segment
 * ÜRETİLMEZ (işaretsiz = görüntü; uydurma kaynak yok).
 *
 * @param {number} mask — `sourceMask.CELL_SOURCE_*` bit maskesi
 * @param {number} x — hücrenin sol üst köşesi (px)
 * @param {number} y — hücrenin sol üst köşesi (px)
 * @param {number} step — hücre kenarı (px)
 * @returns {Array<[[number,number],[number,number]]>}
 */
export function sourceHatchSegments(mask, x, y, step) {
  const kind = Number(mask) || 0;
  const size = Number(step);
  if (!(size > 1)) return [];
  // VERİ-yerlisi ızgara (cihaz/CSV): yatay orta çizgi — ╱ deseninden AYRI,
  // böylece "hücreyi ölçüm verisi besliyor" ısı haritasında okunur.
  if ((kind & CELL_SOURCE_DATA) && !(kind & CELL_SOURCE_CSV) && !(kind & CELL_SOURCE_IMAGE)) {
    const pad = Math.max(0.5, size * 0.14);
    return [[[x + pad, y + size / 2], [x + size - pad, y + size / 2]]];
  }
  // GÖRÜNTÜ + ÖLÇÜM VERİSİ (aynı hücre): yatay ölçüm çizgisi + eğik görüntü
  // çizgisi. Görüntü+CSV çaprazından (╱+╲) AYRI: iki birleşim karışmasın.
  if ((kind & CELL_SOURCE_DATA) && (kind & CELL_SOURCE_IMAGE)) {
    const pad = Math.max(0.5, size * 0.14);
    return [
      [[x + pad, y + size / 2], [x + size - pad, y + size / 2]],
      [[x + pad, y + size - pad], [x + size - pad, y + pad]],
    ];
  }
  if (!(kind & CELL_SOURCE_CSV)) return [];
  // Kenar payı: desen komşu hücreye taşıp ızgarayı tek renge boyamasın.
  const pad = Math.max(0.5, size * 0.14);
  const segments = [[[x + pad, y + size - pad], [x + size - pad, y + pad]]];
  // Her iki kaynak (füzyon): ikinci eğik çizgi → çapraz desen.
  if ((kind & CELL_SOURCE_IMAGE) && (kind & CELL_SOURCE_CSV)) {
    segments.push([[x + pad, y + pad], [x + size - pad, y + size - pad]]);
  }
  return segments;
}

/**
 * Kaynak dökümünü kısa sayı satırına çevir ("812 görüntü · 143 görüntü+CSV …").
 * Ölçüm yoksa sayı UYDURULMAZ.
 * @param {Object} [summary] — `sourceMask.sourceBreakdown` çıktısı
 * @returns {string}
 */
export function sourceBreakdownText(summary) {
  const known = Number(summary?.count) || 0;
  if (known <= 0) return 'kaynak okunamadı (hücre yok)';
  const parts = [];
  const image = Number(summary?.image) || 0;
  const both = Number(summary?.both) || 0;
  const bothData = Number(summary?.bothData) || 0;
  const csv = Number(summary?.csv) || 0;
  const data = Number(summary?.data) || 0;
  const unknown = Number(summary?.unknown) || 0;
  if (image > 0) parts.push(`${image} görüntü`);
  if (both > 0) parts.push(`${both} görüntü+CSV`);
  if (bothData > 0) parts.push(`${bothData} görüntü+veri`);
  if (csv > 0) parts.push(`${csv} yalnız CSV`);
  if (data > 0) parts.push(`${data} ölçüm verisi`);
  if (unknown > 0) parts.push(`${unknown} kaynak okunamadı`);
  return parts.length > 0 ? parts.join(' · ') : 'kaynak okunamadı (hücre yok)';
}

/** Isı görünümünde kaynağı olan (CSV katkılı) hücre var mı — lejant satırı için. */
function hasCsvCells(summary) {
  return (Number(summary?.csv) || 0) + (Number(summary?.both) || 0) > 0;
}

/**
 * 2D harita lejantı — görünüme göre NE OKUNDUĞUNU söyler (metni haritaya ya da
 * panele kopyalama).
 * @param {Object} [options]
 * @param {string} [options.view]
 * @param {number} [options.res] — hücre çözünürlüğü ("boşluk = veri yok N²")
 * @param {Object} [options.summary] — `supportSummary`
 * @param {Object} [options.sources] — `sourceBreakdown` (haritanın çizdiği hücreler)
 * @returns {Array<{text:string,color:string}>}
 */
export function mapLegendLines({ view = null, res = 0, summary = null, sources = null } = {}) {
  const mode = normaliseSurfaceView(view);
  const r = Math.max(1, Math.round(Number(res) || 0));
  const lines = mode === SUPPORT_VIEW_SUPPORT
    ? [
      { color: '#ff6a4a', text: '■ ısı katmanı = hücreyi besleyen ÖLÇÜM (az → çok)' },
      { color: '#8ea8b8', text: supportScaleText(summary) },
      // Kaynak deseni: yalnız CSV katkısı olan hücreler işaretlenir; işaretsiz
      // hücre GÖRÜNTÜdür (çoğunluk). Sayılar panel notundadır — künye kısa kalır.
      ...(sources && hasCsvCells(sources)
        ? [{ color: '#ffffff', text: '╱ yalnız CSV · ▨ görüntü+CSV · işaretsiz = görüntü' }]
        : []),
      ...(sources && (Number(sources.unknown) || 0) > 0
        ? [{ color: '#8ea8b8', text: `? kaynak okunamadı ${sources.unknown} hücre` }]
        : []),
      { color: '#ffffff', text: 'kabartma manyetik yüzeydir · ● CSV nokta' },
    ]
    : [
      // Rampa `signedScale`: sıfır YEŞİL, uçlar kırmızı (+) / mavi (−).
      { color: '#ff6a4a', text: '■ nT kırmızı + / yeşil 0 / mavi −' },
      { color: '#ffffff', text: '● CSV nokta' },
      { color: '#ffffff', text: '─ izo-nT · → gradyan' },
    ];
  lines.push({ color: '#8ea8b8', text: `boşluk = veri yok ${r}²` });
  return lines;
}

/**
 * Panel durum notu (düğme altındaki satır): görünümü ve ölçülen aralığı söyler,
 * sahnede yüzey yoksa bunu gizlemez.
 * @param {Object} [options]
 * @param {string} [options.view]
 * @param {Object} [options.summary]
 * @param {boolean} [options.applied] — sahnede yüzey boyandı mı
 * @param {Object} [options.sources] — `sourceBreakdown` (haritanın hücreleri)
 * @param {number|null} [options.opacity] — ısı katmanı saydamlığı (yok: kayıtlı)
 * @returns {string}
 */
export function supportViewNoteText({ view = null, summary = null, applied = true, sources = null, opacity = null } = {}) {
  if (normaliseSurfaceView(view) !== SUPPORT_VIEW_SUPPORT) {
    return 'Isı görünümü kapalı — hücre rengi manyetik değeri gösterir (2D harita + 3B yüzey).';
  }
  // Aralık YÜZEYİN özetidir: 2D harita kendi hücrelerini çizer ve kendi
  // aralığını künyesinde yazar (CSV'li vakada füzyon hücrelerinin desteği
  // görüntü hücrelerinden farklıdır) — not tek bir aralığı iki çizime
  // yazmaz, hangi çizimin sayısı olduğunu söyler.
  const scale = supportScaleText(summary);
  // Kaynak dökümü YALNIZ okunabildiğinde yazılır (kaynak alanı yoksa sayı uydurma).
  const sourceLine = sources ? ` Haritada kaynak: ${sourceBreakdownText(sources)}.` : '';
  // Saydamlık YALNIZ 1'in altındayken yazılır: "%100" satırı bilgi taşımaz,
  // kabartmanın alttan okunduğunu söylemek operatörün sorusunu yanıtlar.
  const heatOpacity = opacity === null || opacity === undefined ? _heatOpacity : normaliseHeatOpacity(opacity);
  const opacityLine = heatOpacity < 1
    ? ` Katman ${supportHeatOpacityText(heatOpacity)} saydam — manyetik kabartma alttan okunur.`
    : '';
  return applied
    ? `Isı görünümü açık: renk ÖLÇÜLEN desteği gösterir (3B yüzey ${scale}).${sourceLine} Katman manyetik yüzeyin üzerinde durur; kapatınca manyetik görünüm birebir geri gelir.${opacityLine}`
    : `Isı görünümü açık (${scale}).${sourceLine} 3B sahnede ısı katmanı yok, tercih sonraki analizde uygulanır.`;
}

/** Panel düğmesi yazısı — tek kaynak ("manyetik" ↔ "destek"). */
export function supportViewButtonText(view = null) {
  return normaliseSurfaceView(view) === SUPPORT_VIEW_SUPPORT ? '🔆 Isı: destek' : '🔆 Isı: manyetik';
}

/** Panel düğmesi ipucu metni. */
export function supportViewButtonTitle(view = null) {
  return normaliseSurfaceView(view) === SUPPORT_VIEW_SUPPORT
    ? 'Hücre rengini manyetik değere döndür'
    : 'Hücre rengini ÖLÇÜLEN desteğe çevir (2D harita + 3B yüzey)';
}

/**
 * Seyrek grid'i hücre KONUMUNA göre yoğun (gridRes×gridRes) diziye açar.
 *
 * Veri olmayan hücre `NaN` kalır (`filled` = 0) — çizim katmanı bunu delik
 * olarak gösterir, ortalama/uydurma değer üretmez.
 *
 * @param {Array<{gx?: number, gy?: number, nT?: number, magnetic?: number}>} cells
 * @param {number} [gridRes=0] — 0/geçersiz ise hücrelerin en büyük gx/gy'sinden çıkarılır
 * @returns {{res: number, values: Float64Array, filled: Uint8Array, filledCount: number, support: Float32Array, supportMax: number, sources: Uint8Array}}
 *   `support` 0..1 orandır (en iyi destekli hücre = 1), `supportMax` ÖLÇÜLEN
 *   en yüksek ölçüm sayısıdır — lejant sayıyı buradan yazar. `sources` her
 *   hücrenin kaynak bit maskesidir (`CELL_SOURCE_*`): ısı rengi desteği
 *   kodlarken kaynak deseni buradan çizilir.
 */
export function densifyGrid(cells = [], gridRes = 0) {
  const list = Array.isArray(cells) ? cells : [];
  const inferred = list.reduce((max, cell) => {
    const gx = Number(cell?.gx);
    const gy = Number(cell?.gy);
    return Math.max(max, Number.isFinite(gx) ? gx + 1 : 0, Number.isFinite(gy) ? gy + 1 : 0);
  }, 0);
  const wanted = Number(gridRes);
  const res = Math.max(1, Math.round(Number.isFinite(wanted) && wanted > 0 ? wanted : inferred));

  const values = new Float64Array(res * res);
  values.fill(NaN);
  const filled = new Uint8Array(res * res);
  // DESTEK: hücreyi besleyen ölçüm sayısı (görüntüde eşleşen piksel, füzyonda
  // komşu ölçüm). Bu oran yalnız ISI KATMANINI renklendirir; taban manyetik
  // harita/yüzey rengi destekten bağımsızdır (solgunlaştırma yok).
  const support = new Float32Array(res * res);
  // KAYNAK: hücreyi hangi ölçüm kaynağı besledi (görüntü / CSV / ikisi).
  // Isı rengi desteği kodlar; kaynak ayrımı çizgi deseniyle okunur.
  const sources = new Uint8Array(res * res);
  let maxSupport = 0;
  let filledCount = 0;

  for (const cell of list) {
    const gx = Math.round(Number(cell?.gx));
    const gy = Math.round(Number(cell?.gy));
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    if (gx < 0 || gy < 0 || gx >= res || gy >= res) continue;
    const value = Number(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(value)) continue;
    const i = gy * res + gx;
    values[i] = value;
    if (filled[i] === 0) filledCount += 1;
    filled[i] = 1;
    const s = supportCount(cell);
    if (s > support[i]) support[i] = s;
    if (s > maxSupport) maxSupport = s;
    sources[i] |= cellSourceMask(cell);
  }

  // Oran (0..1): en iyi destekli hücre = 1. Hiçbir hücrede ölçüm yoksa
  // soluklaştırma YAPILMAZ (haksız siliklik yok).
  if (maxSupport > 0) {
    for (let i = 0; i < support.length; i += 1) support[i] /= maxSupport;
  } else {
    support.fill(1);
  }

  return { res, values, filled, filledCount, support, supportMax: maxSupport, sources };
}

/**
 * 2D harita yerleşimi — hücre ızgarası KARE bir çerçeveye oturur.
 *
 * Harita kare çizilir (havuz ve 3B yüzey de karedir), böylece hücreler
 * kare kalır ve x/y aynı metrikle ölçeklenir; tuval dikdörtgense kare
 * çerçeve ortalanır.
 *
 * @param {Array} cells — seyrek grid
 * @param {number} [canvasW=320]
 * @param {number} [canvasH=320]
 * @param {number} [gridRes=0]
 * @returns {{res:number,size:number,ox:number,oy:number,step:number,values:Float64Array,filled:Uint8Array,filledCount:number,support:Float32Array,sources:Uint8Array}}
 */
export function unifiedMapLayout(cells = [], canvasW = 320, canvasH = 320, gridRes = 0) {
  const { res, values, filled, filledCount, support, supportMax, sources } = densifyGrid(cells, gridRes);
  const w = Number.isFinite(canvasW) && canvasW > 0 ? canvasW : 320;
  const h = Number.isFinite(canvasH) && canvasH > 0 ? canvasH : 320;
  const size = Math.max(1, Math.min(w, h));
  const ox = (w - size) / 2;
  const oy = (h - size) / 2;
  return { res, size, ox, oy, step: size / res, values, filled, filledCount, support, supportMax, sources };
}

/**
 * Kaynak düzlem sınırları (metre) — CSV noktalarını ve hücreleri aynı
 * çerçevede göstermek için tek sınır kaynağı.
 * @param {Array<{x:number,y:number}>} points
 * @returns {{xMin:number,xMax:number,yMin:number,yMax:number}|null}
 */
export function boundsFromPoints(points = []) {
  const list = (Array.isArray(points) ? points : []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (list.length === 0) return null;
  return {
    xMin: Math.min(...list.map((p) => p.x)),
    xMax: Math.max(...list.map((p) => p.x)),
    yMin: Math.min(...list.map((p) => p.y)),
    yMax: Math.max(...list.map((p) => p.y)),
  };
}

/**
 * Kaynak koordinatını (metre) harita çerçevesindeki piksele çevir.
 * @param {number} x
 * @param {number} y
 * @param {{xMin:number,xMax:number,yMin:number,yMax:number}|null} bounds
 * @param {{size:number,ox:number,oy:number}} layout
 * @returns {{px:number,py:number,u:number,v:number}}
 */
export function projectToMap(x, y, bounds, layout) {
  const b = bounds || {};
  const xMin = Number.isFinite(b.xMin) ? b.xMin : 0;
  const yMin = Number.isFinite(b.yMin) ? b.yMin : 0;
  const rangeX = Number.isFinite(b.xMax) && b.xMax > xMin ? b.xMax - xMin : 1;
  const rangeY = Number.isFinite(b.yMax) && b.yMax > yMin ? b.yMax - yMin : 1;
  const u = (Number(x) - xMin) / rangeX;
  const v = (Number(y) - yMin) / rangeY;
  return {
    px: layout.ox + u * layout.size,
    py: layout.oy + v * layout.size,
    u,
    v,
  };
}

/**
 * Veriden türeyen GÖSTERİM aralığı (|nT|).
 *
 * Sabit ±500 nT aralığı, gerçek değerler bu aralığın dışındaysa haritayı
 * tümüyle kırmızı/mavi doldurur (her hücre kırpılır) — "harita anomali
 * renkleriyle kaplı" görüntüsünün kaynağı budur. Burada aralık ölçülen
 * değerlerin yüzdelik diliminden seçilir; zayıf gürültü `floorRatio`
 * tabanının altına indirilemediği için abartılmaz (uydurma yok, yalnız
 * ölçeği veriye uydurma).
 *
 * @param {number[]} values — ölçülen manyetik değerler (nT)
 * @param {Object} [options]
 * @param {number} [options.fallback=DEFAULT_NT_RANGE] — veri yoksa aralık
 * @param {number} [options.percentile=0.9] — kırpma üst yüzdelik dilimi
 * @param {number} [options.floorRatio=0.05] — taban = fallback × oran
 * @returns {number} > 0 gösterim aralığı
 */
export function robustDisplayRange(values = [], { fallback = DEFAULT_NT_RANGE, percentile = 0.9, floorRatio = 0.05 } = {}) {
  const base = Number.isFinite(fallback) && fallback > 0 ? fallback : DEFAULT_NT_RANGE;
  const nums = (Array.isArray(values) ? values : [])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map((v) => Math.abs(Number(v)))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (nums.length === 0) return base;
  const p = Math.max(0, Math.min(1, Number(percentile)));
  const idx = Math.min(nums.length - 1, Math.max(0, Math.ceil(p * nums.length) - 1));
  return Math.max(base * Math.max(0, Number(floorRatio) || 0), nums[idx]);
}

/**
 * Yüzeyde nT → düşey kayma (m).
 *
 * Gösterim aralığı kadar sapma ≈ 0.8 m: havuz 30 m iken kabartma %3'ün
 * altında kalır — yüzey "dağ sırası" gibi görünmez, obje kutuları okunur.
 */
export const SURFACE_RISE_M = 0.8;

/**
 * Birleşik manyetik yüzey — her hücre KENDİ konumuna yerleşir. Kabartma
 * `SURFACE_RISE_M` ile ölçeklenir (veriden türeyen `ntRange` verilirse
 * yüzey sakin kalır).
 *
 * Vertex'ler hücre merkezindedir; yapılar ve derinlik de aynı çerçeveyi
 * (`(x − 0.5) × çerçeve`) kullandığı için sahne üst üste oturur. Veri olmayan
 * hücrede yükseklik 0 ve renk nötrdür (delik).
 *
 * Yüzey HER ZAMAN manyetik renklerle çizilir; ısı görünümü bunun üzerine ayrı
 * katman olarak eklenir (`createSupportHeatLayer`). Böylece görünüm tercihi
 * tabanı değiştirmez — kapatınca manyetik yüzey birebir ortaya çıkar.
 *
 * @param {Array} cells — seyrek grid ({gx,gy,magnetic|nT})
 * @param {number|{widthM?:number, lengthM?:number}} [frameLike=30] — kare kenar ya da en/boy (m)
 * @param {number} [ntRange=500]
 * @param {number} [gridRes=0]
 * @param {{lowThreshold?:number|null, lowColor?:Array<number>|null,
 *   palette?:string, measuredOnly?:boolean}} [options]
 *   `lowThreshold`: ÖLÇÜLEN düşük alan eşiği (nT). Verilirse bu eşiğin altındaki
 *   hücreler `lowColor` ile boyanır (CANLI 3D'nin mavi alanı —
 *   `lowField.lowFieldSummary`). VERİLMEZSE renkler değişmez: HİBRİT'in manyetik
 *   yüzeyi birebir eskisi gibi çizilir (ikinci bir boyama kuralı yok).
 *   `measuredOnly`: yalnız ÖLÇÜLEN hücreye değen dörtgenler çizilir; veri
 *   olmayan alan hiç yüzey taşımaz (boş cam tepsi görünümü). Varsayılan
 *   `false` — HİBRİT/CANLI yüzeyi değişmez.
 * @returns {THREE.Mesh}
 */
export function createMagneticSurface(
  cells = [],
  frameLike = 30,
  ntRange = DEFAULT_NT_RANGE,
  gridRes = 0,
  {
    lowThreshold = null,
    lowColor = null,
    palette = SURFACE_PALETTE_MAGNETIC,
    measuredOnly = false,
  } = {},
) {
  const green = palette === SURFACE_PALETTE_GREEN;
  const { res, values, filled, support, supportMax } = densifyGrid(cells, gridRes);
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const range = Number.isFinite(ntRange) && ntRange > 0 ? ntRange : DEFAULT_NT_RANGE;
  const risePerNt = SURFACE_RISE_M / range;
  // Düşük alan eşiği YALNIZ çağıran verdiyse uygulanır; renk dizisi 3 sayı değilse
  // eşik de yok sayılır (sayı/boyut uydurulmaz).
  const lowLimit = Number.isFinite(Number(lowThreshold)) && lowThreshold !== null ? Number(lowThreshold) : null;
  const lowRgb = Array.isArray(lowColor) && lowColor.length === 3 ? lowColor : null;
  const lowOn = lowLimit !== null && lowRgb !== null;

  const geo = new THREE.PlaneGeometry(widthM, lengthM, res - 1, res - 1);
  const pos = geo.attributes.position.array;
  const colors = new Float32Array(pos.length);
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const stepW = widthM / res;
  const stepL = lengthM / res;

  for (let iy = 0; iy < res; iy += 1) {
    for (let ix = 0; ix < res; ix += 1) {
      const i = iy * res + ix;
      const v = i * 3;
      const value = values[i];
      const has = filled[i] === 1;
      // Vertex = hücre merkezi (yapı/derinlik çerçevesiyle birebir).
      pos[v] = -halfW + (ix + 0.5) * stepW;
      pos[v + 2] = -halfL + (iy + 0.5) * stepL;
      // KABARTMA TAVANI `SURFACE_RISE_M`dir: renk zaten gösterim aralığına
      // kırpılır (`mapCellColor`), yükseklik de kırpılır. Aksi hâlde aralığın
      // çok üstündeki tek bir güçlü anomali (ör. 240 nT / 25 nT aralık) 7,7 m'lik
      // "kuyu" çiziyordu — 0,8 m'lik okunur kabartma sözü tutmuyordu.
      const clamped = Math.max(-range, Math.min(range, Number(value) || 0));
      pos[v + 1] = has ? -clamped * risePerNt : 0;
      // Taban renk SAF manyetik değerden gelir: destek oranı buraya GİRMEZ
      // (solgunlaştırma yok) — ısı katmanı ayrı çizilir.
      // DÜŞÜK ALAN: eşik çağırandan geldiyse (CANLI 3D) hücre maviye boyanır;
      // manyetik rampa bu tonda bir renk ÜRETEMEZ, yani alan ayırt edilir.
      const [r, g, b] = lowOn && has && Number(value) <= lowLimit
        ? lowRgb
        : green && has
          ? greenSurfaceColor(value, range)
          : surfaceVertexColor(SUPPORT_VIEW_MAGNETIC, { has, value, ratio: support[i] }, range);
      colors[v] = r;
      colors[v + 1] = g;
      colors[v + 2] = b;
    }
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (measuredOnly) {
    // BOŞ CAM TEPSİ (0.4.660): yüzey tüm çerçeveyi kaplıyordu; ölçüm olmayan
    // hücreler nötr renkte kaldığı için plaka "boş cam tepsi" gibi okunuyordu.
    // Yalnız ÖLÇÜLEN hücreye değen dörtgenler tutulur: veri olmayan alan
    // çizilmez, uydurma dolgu yoktur. Vertex'ler/renkler aynı kalır (ölçüm ve
    // yükseklik korunur), yalnız indeks süzülür.
    const index = geo.index?.array;
    if (index) {
      const kept = [];
      for (let i = 0; i < index.length; i += 6) {
        const a = index[i];
        const b = index[i + 1];
        const c = index[i + 2];
        const d = index[i + 3];
        const e = index[i + 4];
        const f = index[i + 5];
        if (filled[a] || filled[b] || filled[c] || filled[d] || filled[e] || filled[f]) {
          for (let k = 0; k < 6; k += 1) kept.push(index[i + k]);
        }
      }
      geo.setIndex(kept);
    }
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    opacity: green ? GREEN_SURFACE_OPACITY : 0.7,
    // Yeşil (CANLI 3D) yüzey derinlik YAZMAZ: altındaki analiz gövdeleri
    // görünür kalır (operatör isteği). Manyetik yüzey eski davranışını korur.
    depthWrite: !green,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "unifiedMagneticSurface";
  mesh.position.y = 0.1;
  // Ölçülen veri mesh üzerinde taşınır: ısı katmanı ve zirve işaretleri bunu
  // okur (kopya çıkarılmaz). Taban renkleri bu dizilerden YENİDEN YAZILMAZ.
  mesh.userData.surfaceView = {
    res,
    range,
    supportMax,
    values,
    filled,
    support,
    palette: green ? SURFACE_PALETTE_GREEN : SURFACE_PALETTE_MAGNETIC,
    // Hangi eşikle mavi tarandığı yüzeyde taşınır (ısı katmanı bunu okumaz).
    lowThreshold: lowOn ? lowLimit : null,
    // Boş hücrelerin çizilmediği bilgisi yüzeyde taşınır (panel notu okur).
    measuredOnly: measuredOnly === true,
  };
  return mesh;
}

/**
 * Yalnız DÜŞÜK ALAN hücrelerini kaplayan düz mavi katman.
 *
 * Neden ayrı: CANLI 3D'nin varsayılan görünümü "3B Prob & Radar"dır ve o
 * kipte manyetik yüzey hiç kurulmaz (`liveScene.updateLiveScene`). Mavi
 * düşük-alan boyaması yüzeyin İÇİNDE olduğu için radar görünümünde boşluklar
 * görünmüyordu. Bu katman yüzeyden bağımsızdır: eşiğin altındaki her hücrenin
 * ayak izi kadar mavi dörtgen çizer; eşik/renk YİNE çağırandan gelir (ikinci
 * bir ölçek yazılmaz).
 *
 * @param {Array} cells — seyrek grid ({gx,gy,magnetic|nT})
 * @param {number|{widthM?:number, lengthM?:number}} [frameLike=30]
 * @param {number} [gridRes=0]
 * @param {{lowThreshold?:number|null, lowColor?:Array<number>|null, liftM?:number}} [options]
 * @returns {THREE.Mesh|null} düşük hücre yoksa `null` (uydurma katman yok)
 */
export function createLowFieldOverlay(
  cells = [],
  frameLike = 30,
  gridRes = 0,
  { lowThreshold = null, lowColor = null, liftM = 0.14 } = {},
) {
  const limit = Number.isFinite(Number(lowThreshold)) && lowThreshold !== null
    ? Number(lowThreshold)
    : null;
  const rgb = Array.isArray(lowColor) && lowColor.length === 3 ? lowColor : null;
  if (limit === null || rgb === null) return null;
  const { res, values, filled } = densifyGrid(cells, gridRes);
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const stepW = widthM / res;
  const stepL = lengthM / res;
  const positions = [];
  const indices = [];
  const lift = Number.isFinite(Number(liftM)) ? Number(liftM) : 0.14;
  let lowCells = 0;
  for (let iy = 0; iy < res; iy += 1) {
    for (let ix = 0; ix < res; ix += 1) {
      const i = iy * res + ix;
      if (filled[i] !== 1 || !(Number(values[i]) <= limit)) continue;
      const x0 = -halfW + ix * stepW;
      const x1 = x0 + stepW;
      const z0 = -halfL + iy * stepL;
      const z1 = z0 + stepL;
      const base = positions.length / 3;
      positions.push(
        x0, lift, z0,
        x1, lift, z0,
        x1, lift, z1,
        x0, lift, z1,
      );
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      lowCells += 1;
    }
  }
  if (!lowCells) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(rgb[0], rgb[1], rgb[2]),
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.lowFieldOverlay = { cells: lowCells, threshold: limit, res };
  return mesh;
}
