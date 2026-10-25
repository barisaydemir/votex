/**
 * targetMarks.js — HİBRİT 3B sahnesinde metre cetveli ve numaralı hedef işaretleri.
 *
 * Neden: 3B görünüm bir "harita"dır ama okunacak ölçeği yoktu; operatör
 * "hangi obje kaç metre?" diye soramıyordu. Burada ÇİZİM yapılır, hesap
 * `sceneScale.js`'tedir (saf ve testli) — tik değerleri/etiketler oradan gelir.
 *
 * Yerleşim sözleşmesi:
 *   - Cetvel, manyetik yüzeyin en yüksek noktasının (0.8 m) ÜSTÜNDE bir çerçeve
 *     olarak çizilir; yüzeyin altına çizilen çizgiler görünmez olurdu.
 *   - Çerçevenin etiketli kenarları ve dikey derinlik cetvelinin köşesi
 *     kameraya göre seçilir (`sceneScale.rulerFacing`) ve kamera başka bir
 *     çeyreğe geçince yeniden kurulur — sabit kenarda kalan cetvel kadraj
 *     dışına taşıyor ve okunmuyordu.
 *   - Her hedef, kendi plan konumunda (x/z) haritanın üstünde "#N" pini alır ve
 *     pinden objenin gerçek derinliğine inen bir çizgi çizilir — obje derinde
 *     olsa da haritada okunur.
 *   - Pin rengi kaynağı söyler (ELIC/CSV/füzyon); numara listedeki sıradır.
 *   - Zayıf (gürültü) noktalarda numara BÜTÇELİDİR (`sceneScale.WEAK_PIN_LIMIT`):
 *     bütçeyi aşanlar numarasız ışıkla işaretlenir — haritada görünürler, sayı
 *     plakası ile üst üste binip haritayı okunmaz yapmazlar.
 *   - Her cetvel etiketi ne olduğunu kendi üzerinde taşır
 *     (`userData.labelKind`: `tick` | `axis` | `bar` | `depth` | `depthTitle`):
 *     "tik yazıları yalnız yakın kenarlarda" gibi kurallar etiket türünü
 *     konum/ölçüden tahmin etmeden ölçülebilsin.
 *   - Konum çözülemeyen hedef için işaret ÜRETİLMEZ (uydurma yer yok).
 *   - DERİNLİK KATMANLARI: yüzeyin altında her 5 m'de bir soluk yatay ızgara
 *     düzlemi çizilir (`hybridDepthLayers` grubu) — operatör "bu obje kaç
 *     metrede?" sorusunu cetvelden tahmin etmek zorunda kalmaz. Aç/kapa
 *     tercihi burada TEK kaynaktır (`setDepthLayersVisible`); panel yalnız
 *     çağırır ve durumu okur. Seviyeler `sceneScale.depthLayerLevels`'ten
 *     (saf + testli) gelir; ikinci bir adım/kural yazma. Bir obje seçilince
 *     o objenin katmanını çevreleyen düzlemler vurgulanır
 *     (`highlightDepthLayerFor`); yeni analiz grubu yeniden kurar ve vurgu
 *     baz görünüme döner.
 */

import * as THREE from "three";
import { invalidate, onPreRender, offPreRender } from "../viewer/scene.js";
import { state } from "../app/state.js";
import { SUPPORT_PEAKS_GROUP, supportHeatColor, surfaceViewData } from "./gridRender.js";
import {
  metreRulerTicks,
  depthRulerTicks,
  scaleBarLengthM,
  markColorFor,
  rulerFacing,
  facingKey,
  depthRulerCorner,
  readFrame,
  depthLayerLevels,
  depthLayerPlanes,
  depthLayerHighlightText,
  depthLevelBadgeLines,
  depthBadgeViewPlacement,
  BADGE_SLOT_TOP_LEFT,
  surfaceBadgeLines,
  DEPTH_LAYER_STEP_M,
  DEPTH_SURFACE_LABEL,
  DEPTH_AXIS_LABEL,
} from "./sceneScale.js";

/** Sahnedeki işaret grubunun adı (temizlik ve katman görünürlüğü bu adı kullanır). */
export const HYBRID_MARKS_GROUP = "hybridMarks";

const RULER_Y = 1.0;
const LABEL_Y = 1.24;
// Tik yazıları okunur boyutta olsun: sahne ölçeğinde pin (1.4 m) mertebesinde.
// Etiketlerin İÇ kenarı sabit uzaklıkta hizalanır (uzun metin dışa taşar).
const METRE_LABEL_H = 0.6;
const DEPTH_LABEL_H = 1.0;
const DEPTH_LABEL_GAP = 0.8;
// Uzun metinler daha küçük yazılır: cetvelin dışında kalacak yer dar (sahne
// dar ekranda sağ kenara dayanıyor), taşarsa okunmaz hale geliyordu.
const DEPTH_SURFACE_LABEL_H = 0.85;
const DEPTH_TITLE_H = 0.8;
const PIN_Y = 1.85;
const PIN_W = 1.1;
const PIN_H = 1.4;
// Sahne içi yüzey künyesi: yerleşim ve okunur boyut.
//
// Künye cetvel düzleminin ÜSTÜNDE (tik yazıları ve ölçek çubuğu ~1.6 m'ye
// kadar çıkar) ve yakın kenarın DIŞINDA durur — haritanın ortasına basmaz.
// Satır yüksekliği çerçeve boyutuna ORANLA kurulur: sahne metre ölçeklidir ve
// kamera çerçeveyi kadraja sığdırdığı için, sabit metre yüksekliği küçük
// çerçevede okunmaz, büyük çerçevede haritayı kaplardı.
const SURFACE_BADGE_SPAN_DIVISOR = 36;
const SURFACE_BADGE_Y = RULER_Y + 1.5;
const SURFACE_BADGE_GAP = 2.4;
/** Künyenin çerçeve enini aşma sınırı (oran) — taşarsa ÖLÇEK küçültülür. */
const SURFACE_BADGE_MAX_WIDTH_RATIO = 0.86;

/** Sahnedeki derinlik katmanı grubunun adı (temizlik görünürlüğü bu adı kullanır). */
export const HYBRID_DEPTH_LAYERS_GROUP = "hybridDepthLayers";

// Zirve işaretleri: yüzeyin en yüksek destekli hücreleri ısı görünümünde
// parlak halkalarla okunur. Halka dokusu PAYLAŞILIR (her analizde yeniden
// üretilmez) ve işaretler TEK `THREE.Points` nesnesidir — hücre başına ayrı
// geometri üretmek binlerce hücrede sahneyi şişirirdi.
const PEAK_RING_COLOR = 0xfff4cf;
const PEAK_LIFT_M = 0.06;
let _peakTexture = null;

/** Zirve halkası dokusu (paylaşılan): parlak halka + küçük merkez. */
function peakRingTexture() {
  if (_peakTexture) return _peakTexture;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.33, 0, Math.PI * 2);
  ctx.lineWidth = size * 0.13;
  ctx.strokeStyle = "rgba(255,247,214,1)";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,247,214,0.95)";
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  _peakTexture = tex;
  return tex;
}

/**
 * Isı görünümü için ZİRVE İŞARETLERİ: ölçülen desteği EN YÜKSEK olan hücreler.
 *
 * "En yüksek" TANIMI ölçümden gelir (`support[i] === 1`, yani hücrenin desteği
 * yüzeyin ölçülen maksimumu); eşik/percentile UYDURULMAZ ve eşit zirveler
 * birlikte işaretlenir. Destek ölçülmemişse (`supportMax <= 0`) işaret
 * ÜRETİLMEZ — ölçümsüz yüzeyde "zirve" iddia edilmez.
 *
 * İşaretler yüzey mesh'inin ÇOCUĞUDUR: yerel koordinatlar vertex'lerle aynı,
 * dünya/kademe görünürlüğü ve temizlik yüzeyden miras alınır. Yalnız
 * görünürlük `applySupportView` tarafından yazılır (ısı aç/kapa).
 *
 * @param {THREE.Mesh} mesh — `createMagneticSurface` çıktısı (`userData.surfaceView`)
 * @param {{visible?: boolean}} [options]
 * @returns {THREE.Points|null} zirve yoksa `null`
 */
export function buildSupportPeakMarkers(mesh, { visible = false } = {}) {
  const data = surfaceViewData(mesh);
  const pos = mesh?.geometry?.attributes?.position;
  if (!data || !pos || !(Number(data.supportMax) > 0)) return null;
  const res = Math.max(1, Math.round(Number(data.res) || 0));
  const coords = [];
  // Tıklama için hücre künyesi NOKTA SIRASIYLA tutulur (ray hit.index → hücre).
  const cells = [];
  const supportMax = Number(data.supportMax) || 0;
  for (let i = 0; i < res * res; i += 1) {
    if (data.filled[i] !== 1) continue;
    // Destek ORANI bire eşit = ölçülen maksimum (denormalizasyon gerekmez).
    if (!(data.support[i] >= 1 - 1e-9)) continue;
    coords.push(pos.getX(i), pos.getY(i) + PEAK_LIFT_M, pos.getZ(i));
    cells.push({
      gx: i % res,
      gy: Math.floor(i / res),
      // ÖLÇÜLEN sayı (oran × maksimum) — kartta "kaç ölçüm" yazılır.
      support: Math.round(data.support[i] * supportMax),
      value: Number.isFinite(Number(data.values?.[i])) ? Number(data.values[i]) : null,
    });
  }
  if (coords.length === 0) return null;
  const widthM = Number(mesh?.geometry?.parameters?.width) || 0;
  const lengthM = Number(mesh?.geometry?.parameters?.height) || 0;
  const cellM = widthM > 0 && lengthM > 0 ? Math.min(widthM, lengthM) / res : 0.4;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
  const material = new THREE.PointsMaterial({
    map: peakRingTexture(),
    color: PEAK_RING_COLOR,
    size: cellM * 0.95,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = SUPPORT_PEAKS_GROUP;
  points.userData.supportPeaks = true;
  points.userData.peakCount = cells.length;
  points.userData.cells = cells;
  points.userData.cellM = cellM;
  // Tıklama toleransı halka boyuna oranlı (sabit piksel varsayımı yok).
  points.userData.pickRadiusM = cellM * 0.7;
  points.visible = !!visible;
  points.renderOrder = 950;
  return points;
}

const FRAME_COLOR = 0x7dd3fc;
const MAJOR_COLOR = 0xeaf6ff;
const LABEL_COLOR = "#e6f2ff";
const BAR_COLOR = 0x3edc8c;
// Derinlik katmanı düzlemleri: cetvelden DAHA soluk çizilir — ızgaralar
// yüzeyi/objeleri örtmesin, yalnız derinlik algısı versin.
const LAYER_COLOR = 0x7dd3fc;
const LAYER_OPACITY = 0.16;

/** Cetvel yönü verilmezse kameranın +x/+z çeyreğinde varsayılır. */
const DEFAULT_FACING = Object.freeze({ labelX: 1, labelZ: 1 });

/** ±1'e indirgenmiş cetvel yönü. */
function normalFacing(facing) {
  return {
    labelX: facing?.labelX < 0 ? -1 : 1,
    labelZ: facing?.labelZ < 0 ? -1 : 1,
  };
}

/** Geometri + sprite dokularını serbest bırak (önbelleğe alınmış doku dahil). */
function disposeGroup(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of materials) {
      if (mat.map) mat.map.dispose();
      mat.dispose();
    }
  });
}

/** Zaten canvas ölçekli bir sprite dokusu üretir. */
function spriteFromCanvas(canvas, { wM, hM, renderOrder }) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false, // etiket/pin renkleri ACES'ten etkilenmesin
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(wM, hM, 1);
  sprite.renderOrder = renderOrder;
  return sprite;
}

/**
 * Metin etiketi (cetvel tikleri, ölçek çubuğu, eksen adı).
 * @param {string} text
 * @param {{color?: string, heightM?: number}} [options]
 */
export function makeTextSprite(text, { color = LABEL_COLOR, heightM = 0.45 } = {}) {
  const px = 44;
  const canvas = document.createElement("canvas");
  const probe = canvas.getContext("2d");
  probe.font = `bold ${px}px Segoe UI, sans-serif`;
  canvas.width = Math.ceil(probe.measureText(String(text)).width) + 24;
  canvas.height = Math.ceil(px * 1.5);
  const ctx = canvas.getContext("2d");
  ctx.font = `bold ${px}px Segoe UI, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.88)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = color;
  ctx.fillText(String(text), canvas.width / 2, canvas.height / 2);
  const wM = heightM * (canvas.width / canvas.height);
  return spriteFromCanvas(canvas, { wM, hM: heightM, renderOrder: 998 });
}

/**
 * Sahne içi künye plakası: yarı saydam koyu zemin + kenarlık, soldan hizalı
 * satırlar. Cetvel tikleri tek satırlık sayılardır (`makeTextSprite`); künye
 * birkaç satır taşıdığı için ayrı çizilir ve arka planı vardır — 3B haritanın
 * üzerinde okunur kalır.
 *
 * ISI RENK ANAHTARI (`ramp`): ısı görünümü açıkken plakanın altına mavi→kırmızı
 * şerit ve iki uçtaki ÖLÇÜM değerleri çizilir. Şerit, yüzeyin kendi rampasından
 * (`gridRender.supportHeatColor`) örneklenir — ayrı bir renk listesi yazma;
 * degrade API'si yerine bitişik dilimler kullanılır (headless canvas stubları
 * yalnız `fillRect` bilir, görsel sonuç aynı).
 *
 * @param {string[]} lines
 * @param {{color?: string, lineHeightM?: number,
 *   ramp?: {low:string, high:string}|null}} [options] — `lineHeightM`
 *   bir satırın sahne yüksekliği (m); çerçeve boyutuna göre çağıran seçer
 * @returns {THREE.Sprite|null} satır yoksa `null`
 */
export function makeSurfaceBadge(lines, { color = LABEL_COLOR, lineHeightM = 0.45, ramp = null } = {}) {
  const rows = (Array.isArray(lines) ? lines : [lines])
    .map((line) => String(line ?? ""))
    .filter((line) => line.length > 0);
  if (rows.length === 0) return null;
  const px = 40;
  const lineH = Math.ceil(px * 1.35);
  const pad = Math.ceil(px * 0.5);
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = `bold ${px}px Segoe UI, sans-serif`;
  const widest = Math.max(...rows.map((row) => probe.measureText(row).width));
  // Anahtar satırı: renk şeridi + altında iki uç sayısı (ramp yoksa yer almaz).
  const rampH = ramp ? Math.ceil(lineH * 0.72) : 0;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(widest) + pad * 2;
  canvas.height = lineH * rows.length + rampH + pad;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(8,18,26,0.74)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(125,211,252,0.75)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  ctx.font = `bold ${px}px Segoe UI, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  rows.forEach((row, i) => ctx.fillText(row, pad, pad / 2 + lineH * (i + 0.5)));

  if (ramp) {
    const barX = pad;
    const barW = canvas.width - pad * 2;
    const barH = Math.max(4, Math.ceil(lineH * 0.26));
    const barY = pad / 2 + lineH * rows.length + Math.ceil(lineH * 0.08);
    // Rampa DİLİMLERLE: renk her dilimde yüzeyin kullandığı fonksiyondan gelir.
    const slices = 32;
    for (let i = 0; i < slices; i += 1) {
      const [r, g, b] = supportHeatColor(i / (slices - 1));
      ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
      const x = barX + (barW * i) / slices;
      ctx.fillRect(x, barY, Math.ceil(barW / slices) + 1, barH);
    }
    ctx.strokeStyle = "rgba(230,242,255,0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barW, barH);
    // Uç sayıları şeridin ALTINDA, hizalı: hangi ucun az/çok olduğunu renk
    // (mavi→kırmızı) ve sayı birlikte söyler.
    ctx.font = `bold ${Math.round(px * 0.62)}px Segoe UI, sans-serif`;
    ctx.fillStyle = color;
    ctx.textBaseline = "top";
    const labelY = barY + barH + Math.ceil(px * 0.08);
    ctx.textAlign = "left";
    ctx.fillText(ramp.low, barX, labelY);
    ctx.textAlign = "right";
    ctx.fillText(ramp.high, barX + barW, labelY);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
  }

  // Sahne yüksekliği: satırlar + anahtar + plaka boşluğu, verilen satır yüksekliğiyle.
  const heightM = Math.max(0.1, Number(lineHeightM) || 0.45) * (canvas.height / lineH);
  const wM = heightM * (canvas.width / canvas.height);
  return spriteFromCanvas(canvas, { wM, hM: heightM, renderOrder: 1001 });
}

/**
 * Sahne içi manyetik yüzey künyesi: kaynağı ve ölçeği yazar, kameraya bakan
 * kenarın önünde durur (cetvel çerçevesiyle birlikte kurulur, kamera çeyreği
 * değişince yenilenir). Künye metni `sceneScale.surfaceBadgeLines`'ten gelir;
 * kaynak/hücre bilgisi yoksa ETİKET ÜRETİLMEZ.
 *
 * @param {number|{widthM:number, lengthM:number}} frameLike
 * @param {{labelX:number, labelZ:number}} [facing]
 * @param {Object|null} [surface] — {source, filled, extent, frame, scaleX, scaleZ}
 * @returns {THREE.Sprite|null}
 */
export function buildSurfaceBadge(frameLike, facing = DEFAULT_FACING, surface = null) {
  const model = surfaceBadgeLines(surface);
  const frame = readFrame(frameLike);
  if (!model || !frame) return null;
  const span = Math.max(frame.widthM, frame.lengthM);
  const sprite = makeSurfaceBadge(model.lines, {
    lineHeightM: span / SURFACE_BADGE_SPAN_DIVISOR,
    // Isı görünümü açıksa renk anahtarı da plakaya girer (uçlar ölçülen değil
    // ölçümsüzse `model.ramp` null → şerit çizilmez).
    ramp: model.ramp,
  });
  if (!sprite) return null;
  // Çok dar/uzun çerçevede künye eni çerçeveyi aşar: taşımak yerine ölçeği
  // küçült (okunur kalsın, haritanın dışına taşmasın).
  const maxWidthM = frame.widthM * SURFACE_BADGE_MAX_WIDTH_RATIO;
  if (sprite.scale.x > maxWidthM) {
    const k = maxWidthM / sprite.scale.x;
    sprite.scale.set(sprite.scale.x * k, sprite.scale.y * k, 1);
  }
  const { labelZ } = normalFacing(facing);
  // Yakın kenarın ortasında, kenarın DIŞINDA ve cetvel düzleminin ÜSTÜNDE
  // durur: tik yazıları/eksen adları/ölçek çubuğuyla aynı basamağa binmez.
  sprite.position.set(0, SURFACE_BADGE_Y, labelZ * ((frame.lengthM / 2) + SURFACE_BADGE_GAP));
  sprite.userData.surfaceBadge = true;
  sprite.userData.surfaceSource = model.source;
  return sprite;
}

/**
 * Sahne içi yüzey künyesini YENİDEN kur (analiz koşmadan).
 *
 * Isı görünümü aç/kapandığında künyeye bir satır eklenir/kalkar: künye metni
 * `sceneScale.surfaceBadgeLines`'ten gelir, burada yalnız plaka değiştirilir —
 * cetvel, işaretler, kadraj ve kamera ELLENMEZ (ısı geçişi geometriye dokunmaz).
 * Yeni çeyrek kurulumu da aynı satırları kursun diye `rulerOpts.surface`
 * güncellenir (`buildRulerFrame` oradan okur).
 *
 * Eski plaka `disposeGroup` ile atılır (doku dahil): aç/kapa tekrarında sahne
 * tek künye taşır.
 *
 * @param {Object|null} surface — `surfaceBadgeLines` girdisi (+ `heat`)
 * @returns {{updated:boolean, lines:string[]}} `updated`: yeni plaka çizildi mi
 */
export function refreshSurfaceBadge(surface = null) {
  const group = state.scene?.getObjectByName(HYBRID_MARKS_GROUP);
  const opts = group?.userData?.rulerOpts || null;
  const frame = readFrame(opts);
  const ruler = group?.getObjectByName(RULER_FRAME_NAME) || null;
  if (!group || !frame || !ruler) return { updated: false, lines: [] };
  // Çeyrek değişiminde yeniden kurulan çerçeve de güncel görünümü taşısın.
  if (opts) opts.surface = surface;
  const old = ruler.children.find((child) => child.userData?.surfaceBadge) || null;
  const facing = rulerFacing(state.camera?.position);
  const fresh = buildSurfaceBadge(frame, facing, surface);
  if (old) {
    ruler.remove(old);
    disposeGroup(old);
  }
  if (fresh) ruler.add(fresh);
  if (old || fresh) invalidate();
  return { updated: !!fresh, lines: surfaceBadgeLines(surface)?.lines || [] };
}

/**
 * Hedef pini: "#3" rozeti. `makeBadgeSprite`'dan ayrı çizilir çünkü ana
 * görüntüleyicinin yapı rozetleri yapı türüne göre numaralanır; liste numarası
 * ile karışmaması için "#" ön eki ve kaynak rengi kullanılır.
 */
export function makeMarkPin(label, colorHex = "#7ec8e8") {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 232;
  const ctx = canvas.getContext("2d");
  const cx = 96;
  const cy = 74;
  const r = 52;
  const tipY = 212;
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.7, cy + r * 0.4);
  ctx.lineTo(cx + r * 0.7, cy + r * 0.4);
  ctx.lineTo(cx, tipY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(6,12,16,0.9)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#08121a";
  ctx.font = "bold 44px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(label), cx, cy + 2);
  return spriteFromCanvas(canvas, { wM: PIN_W, hM: PIN_H, renderOrder: 1000 });
}

function line(a, b, material) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  return new THREE.Line(geo, material);
}

/**
 * Metre cetveli (çerçeve + tikler + etiketler + ölçek çubuğu).
 *
 * @param {number|{widthM:number, lengthM:number}} frameLike — havuz kenarı (m) ya da en/boy çerçevesi
 * @param {{labelX:number, labelZ:number}} [facing] — etiketlerin yazıldığı kenarlar
 * @returns {THREE.Group}
 */
export function buildMetreRuler(frameLike, facing = DEFAULT_FACING) {
  const group = new THREE.Group();
  group.name = "hybridMetreRuler";
  const frame = readFrame(frameLike);
  if (!frame) return group;
  const { widthM, lengthM } = frame;
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const { labelX, labelZ } = normalFacing(facing);
  // Her eksen KENDİ uzunluğunun tiklerini okur (en≠boy ise kare varsayımı yanlış olurdu).
  const xTicks = metreRulerTicks(widthM);
  const zTicks = metreRulerTicks(lengthM);
  const step = Math.max(xTicks.step, zTicks.step);

  const frameMat = new THREE.LineBasicMaterial({ color: FRAME_COLOR, transparent: true, opacity: 0.7, depthWrite: false });
  const majorMat = new THREE.LineBasicMaterial({ color: MAJOR_COLOR, transparent: true, opacity: 0.95, depthWrite: false });
  const postMat = new THREE.LineBasicMaterial({ color: FRAME_COLOR, transparent: true, opacity: 0.45, depthWrite: false });
  const barMat = new THREE.LineBasicMaterial({ color: BAR_COLOR, transparent: true, opacity: 0.95, depthWrite: false });

  // Dört kenar çizilir (her açıdan bir çerçeve görünür); tikler her kenarda
  // var ama ETİKETLER yalnız kameraya bakan iki kenarda — spriteler derinlik
  // testi kapalı olduğu için arkadaki kenarın etiketleri haritanın üstüne
  // basardı, dik/uzak bakışta ise kadrajın dışına taşıyordu.
  const edges = [
    { axis: "x", sign: 1 },
    { axis: "x", sign: -1 },
    { axis: "z", sign: 1 },
    { axis: "z", sign: -1 },
  ];

  for (const edge of edges) {
    const side = edge.sign * (edge.axis === "x" ? halfL : halfW);
    const withLabels = edge.axis === "x" ? edge.sign === labelZ : edge.sign === labelX;
    const a = edge.axis === "x"
      ? [new THREE.Vector3(-halfW, RULER_Y, side), new THREE.Vector3(halfW, RULER_Y, side)]
      : [new THREE.Vector3(side, RULER_Y, -halfL), new THREE.Vector3(side, RULER_Y, halfL)];
    group.add(line(a[0], a[1], frameMat));

    for (const t of (edge.axis === "x" ? xTicks : zTicks).ticks) {
      const len = t.major ? 0.8 : 0.4;
      const mat = t.major ? majorMat : frameMat;
      // Tik, kenardan havuzun içine doğru uzanır.
      const inner = side - edge.sign * len;
      const b = edge.axis === "x"
        ? new THREE.Vector3(t.offset, RULER_Y, inner)
        : new THREE.Vector3(inner, RULER_Y, t.offset);
      const p = edge.axis === "x"
        ? new THREE.Vector3(t.offset, RULER_Y, side)
        : new THREE.Vector3(side, RULER_Y, t.offset);
      group.add(line(p, b, mat));

      if (!withLabels) continue;
      // Etiket her zaman kenarın DIŞINA yazılır (havuz içine yazılsa haritayı örterdi).
      const label = makeTextSprite(t.label, { heightM: METRE_LABEL_H });
      label.userData.labelKind = "tick";
      // İç kenar kenardan 0.45 m dışarıda hizalanır (etiket yarısı kadar kaydır).
      const out = 0.45 + label.scale.x / 2;
      if (edge.axis === "x") label.position.set(t.offset, LABEL_Y, side + edge.sign * out);
      else label.position.set(side + edge.sign * out, LABEL_Y, t.offset);
      group.add(label);
    }
  }

  // Çerçeveyi zemine bağlayan direkler — "havada duran çizgi" olmasın.
  for (const cx of [-halfW, halfW]) {
    for (const cz of [-halfL, halfL]) {
      group.add(line(new THREE.Vector3(cx, 0, cz), new THREE.Vector3(cx, RULER_Y, cz), postMat));
    }
  }

  // Eksen adları — yakın iki kenarın ortasında, tik yazılarının bir basamak
  // dışında (tik etiketleriyle çakışmasın).
  const xAxis = makeTextSprite("X (m)", { heightM: 0.5 });
  xAxis.userData.labelKind = "axis";
  xAxis.position.set(0, LABEL_Y + 0.4, labelZ * (halfL + 1.5));
  group.add(xAxis);
  const zAxis = makeTextSprite("Z (m)", { heightM: 0.5 });
  zAxis.userData.labelKind = "axis";
  zAxis.position.set(labelX * (halfW + 1.5), LABEL_Y + 0.4, 0);
  group.add(zAxis);

  // Ölçek çubuğu — yakın kenarın dışında, tik yazılarının altında ayrı bir
  // basamakta; derinlik cetvelinin köşesine çarpmasın.
  const barM = scaleBarLengthM(Math.max(widthM, lengthM));
  const barZ = labelZ * (halfL + 2.4);
  const barY = RULER_Y - 0.35;
  const barX0 = -halfW;
  group.add(line(new THREE.Vector3(barX0, barY, barZ), new THREE.Vector3(barX0 + barM, barY, barZ), barMat));
  group.add(line(new THREE.Vector3(barX0, barY - 0.3, barZ), new THREE.Vector3(barX0, barY + 0.3, barZ), barMat));
  group.add(line(new THREE.Vector3(barX0 + barM, barY - 0.3, barZ), new THREE.Vector3(barX0 + barM, barY + 0.3, barZ), barMat));
  const barLabel = makeTextSprite(`${barM} m`, { heightM: 0.55 });
  barLabel.userData.labelKind = "bar";
  barLabel.position.set(barX0 + barM / 2, barY + 0.3, barZ);
  group.add(barLabel);

  group.userData.metreStep = step;
  group.userData.metreTicks = xTicks.ticks.length + zTicks.ticks.length;
  group.userData.frame = { widthM, lengthM };
  return group;
}

/**
 * DERİNLİK cetveli — yüzeyden (0 m) aşağı inen dikey ölçek.
 *
 * Neden: sahnede derinliği okumanın yolu yoktu; pinlerin iniş çizgisi kendi
 * başına bir ölçek değildir. Cetvel kameraya göre YANDA kalan havuz köşesinin
 * dışında durur (uzak köşede kadraj dışına taşıyor, kameraya en yakın köşede
 * tik yazıları haritanın ortasına yığılıyordu — `sceneScale.depthRulerCorner`),
 * tikleri haritaya doğru bakar; tik yazıları tiklerin ötesinde, harita tarafında
 * tek bir kolon olarak hizalanır. Tepedeki tik yüzeyi
 * (0 m) adıyla yazar; cetvelin adı da üstünde durur — operatör hangi ekseni
 * okuduğunu sahnede görsün.
 *
 * @param {number|{widthM:number, lengthM:number}} frameLike — havuz kenarı (m) ya da en/boy çerçevesi
 * @param {number} bottomM — cetvelin dibi (m, yüzeyden aşağı)
 * @param {{labelX:number, labelZ:number}} [facing] — cetvelin kurulduğu köşe
 * @returns {THREE.Group}
 */
export function buildDepthRuler(frameLike, bottomM, facing = DEFAULT_FACING) {
  const group = new THREE.Group();
  group.name = "hybridDepthRuler";
  const frame = readFrame(frameLike);
  if (!frame) return group;
  const { labelX, labelZ } = normalFacing(facing);
  // Havuz köşesinden biraz uzakta dursun: etiketler kutu çizgilerine binmesin.
  const corner = depthRulerCorner({ labelX, labelZ });
  const x = corner.x * (frame.widthM / 2 + 2.0);
  const z = corner.z * (frame.lengthM / 2 + 2.0);
  const bottom = Number.isFinite(bottomM) && bottomM > 0 ? bottomM : Math.max(frame.widthM, frame.lengthM);
  const { step, ticks } = depthRulerTicks(bottom);

  const frameMat = new THREE.LineBasicMaterial({ color: FRAME_COLOR, transparent: true, opacity: 0.75, depthWrite: false });
  const majorMat = new THREE.LineBasicMaterial({ color: MAJOR_COLOR, transparent: true, opacity: 0.95, depthWrite: false });

  group.add(line(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, -bottom, z), frameMat));

  for (const t of ticks) {
    const len = t.major ? 0.9 : 0.45;
    // Tik, cetvelden havuzun içine doğru uzanır.
    group.add(line(
      new THREE.Vector3(x, t.y, z),
      new THREE.Vector3(x - corner.x * len, t.y, z),
      t.major ? majorMat : frameMat,
    ));
    // Etiket kolonu HARİTA TARAFINDA (tiklerin ötesinde): cetvelin dışı dar
    // ekranda kadraj dışına taşıyor, iç taraf okunacak yeri kadrajın içinde
    // tutuyor. İÇ kenar sabit uzaklıkta hizalanır: sayılar tek kolon gibi okunur.
    const text = t.depthM === 0 ? DEPTH_SURFACE_LABEL : t.label;
    const label = makeTextSprite(text, { heightM: t.depthM === 0 ? DEPTH_SURFACE_LABEL_H : DEPTH_LABEL_H });
    label.userData.labelKind = "depth";
    label.position.set(x - corner.x * (DEPTH_LABEL_GAP + label.scale.x / 2), t.y, z);
    group.add(label);
  }

  // Cetvelin adı, yüzey etiketinin üstünde — tik çizgilerine değmez.
  const title = makeTextSprite(DEPTH_AXIS_LABEL, { heightM: DEPTH_TITLE_H });
  title.userData.labelKind = "depthTitle";
  title.position.set(x - corner.x * (DEPTH_LABEL_GAP + title.scale.x / 2), 1.3, z);
  group.add(title);

  group.userData.depthStep = step;
  group.userData.depthBottomM = bottom;
  return group;
}

/**
 * Numarasız zayıf nokta ışığı: sayı plakası YOK, paylaşılan ufak küre.
 *
 * Neden: numaralı işaret bütçesi (`sceneScale.WEAK_PIN_LIMIT`) aşıldığında
 * yüzlerce sayı plakası üst üste binip haritayı okunmaz yapıyordu. Bütçeyi aşan
 * zayıf nokta yine HARİTADA görünür (liste ile sahne örtüşür) ama numarasız
 * kalır — numarası obje satırında yazılıdır. Doku/canvas üretilmez.
 */
const WEAK_BEACON_M = 0.18;
let _weakBeaconGeometry = null;

function weakBeaconGeometry() {
  if (!_weakBeaconGeometry) _weakBeaconGeometry = new THREE.SphereGeometry(WEAK_BEACON_M, 6, 6);
  return _weakBeaconGeometry;
}

/**
 * Hedef işaretleri (pin/ışık + derinliğe inen çizgi).
 *
 * Her işaret ÇİZİLİR: `pinned !== false` olanlar numaralı pin, olmayan zayıf
 * noktalar numarasız ışık alır — hiçbir işaret düşmez (bütçe kararı
 * `sceneScale.markPlan`'da, tek kaynak).
 *
 * @param {Array<{n:number, x:number, y:number, z:number, source?:string, pinned?:boolean}>} marks
 * @returns {THREE.Group}
 */
export function buildTargetMarks(marks = []) {
  const group = new THREE.Group();
  group.name = "hybridTargetMarks";
  for (const m of marks) {
    const color = markColorFor(m.source);
    if (m.pinned === false) {
      const beacon = new THREE.Mesh(
        weakBeaconGeometry(),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).getHex(),
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      beacon.position.set(m.x, PIN_Y, m.z);
      beacon.userData.markNumber = null;
      beacon.userData.markSource = m.source || null;
      beacon.userData.weakMark = true;
      beacon.renderOrder = 1000;
      group.add(beacon);
    } else {
      const pin = makeMarkPin(`#${m.n}`, color);
      pin.position.set(m.x, PIN_Y, m.z);
      pin.userData.markNumber = m.n;
      pin.userData.markSource = m.source || null;
      group.add(pin);
    }
    const dropMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color).getHex(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const bottom = Math.min(Number.isFinite(m.y) ? m.y : 0, PIN_Y - 0.2);
    group.add(line(new THREE.Vector3(m.x, PIN_Y - 0.3, m.z), new THREE.Vector3(m.x, bottom, m.z), dropMat));
  }
  return group;
}

/**
 * Bir derinlik katmanının yatay ızgara geometrisi (y = 0 düzleminde).
 *
 * Kenar çizgileri çerçeveyi tam kapsar; iç çizgiler `stepM`'de bir çizilir
 * (hücreler operatöre okunur bir referans verir). Tek `LineSegments` — her
 * düzlem tek çizim çağrısı.
 */
function depthLayerGeometry(widthM, lengthM, stepM) {
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const positions = [];
  const seg = (ax, az, bx, bz) => positions.push(ax, 0, az, bx, 0, bz);
  // Kenarlar (dikdörtgen çerçeve).
  seg(-halfW, -halfL, halfW, -halfL);
  seg(halfW, -halfL, halfW, halfL);
  seg(halfW, halfL, -halfW, halfL);
  seg(-halfW, halfL, -halfW, -halfL);
  // İç çizgiler (adım aralığıyla).
  for (let x = -halfW + stepM; x < halfW - 1e-6; x += stepM) seg(x, -halfL, x, halfL);
  for (let z = -halfL + stepM; z < halfL - 1e-6; z += stepM) seg(-halfW, z, halfW, z);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

/**
 * Derinlik katmanları: her `DEPTH_LAYER_STEP_M`'de bir soluk yatay düzlem.
 *
 * Düzlemler metraj çerçevesini kapsar ve yüzeyin ALTINA iner (`y = -derinlik`).
 * Cetvelden bağımsızdır: kamera çeyreği değişince yeniden kurulmaz (yatay
 * düzlemlerin yönü yoktur). Dibi geçersizse boş grup döner — katman uydurulmaz.
 *
 * @param {number|{widthM:number, lengthM:number}} frameLike
 * @param {number} bottomM — derinlik ekseninin dibi (m)
 * @param {{stepM?: number}} [options]
 * @returns {THREE.Group} (`userData.depthLevels`, `userData.depthStepM`)
 */
export function buildDepthLayers(frameLike, bottomM, { stepM = DEPTH_LAYER_STEP_M } = {}) {
  const group = new THREE.Group();
  group.name = HYBRID_DEPTH_LAYERS_GROUP;
  const frame = readFrame(frameLike);
  const { step, levels } = depthLayerLevels(bottomM, { stepM });
  group.userData.depthStepM = step;
  group.userData.depthLevels = levels.map((l) => l.depthM);
  group.userData.layerCount = levels.length;
  if (!frame || levels.length === 0) return group;
  for (const level of levels) {
    const mat = new THREE.LineBasicMaterial({
      color: LAYER_COLOR,
      transparent: true,
      opacity: LAYER_OPACITY,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(depthLayerGeometry(frame.widthM, frame.lengthM, step), mat);
    lines.position.y = level.y;
    // Düzlem, üzerindeki objeleri gizlemesin: çizgiler yarı saydam ve
    // derinlik yazmıyor; işaret/pinler (renderOrder 1000) yine önde kalır.
    lines.userData.depthM = level.depthM;
    lines.renderOrder = 900;
    group.add(lines);
  }
  group.visible = _depthLayersVisible;
  return group;
}

// ── Derinlik katmanı aç/kapa (TEK kaynak) ────────────────────
// Panel ve gelecekteki her yüzey bu durumu okur; ikinci bir görünürlük
// bayrağı tutulmaz. Grup sahnedeyse tercih ANINDA uygulanır (yeniden analiz
// gerekmez), sahnede yoksa durum yine saklanır ve sonraki çizim onu uygular.

let _depthLayersVisible = true;

/** Kullanıcı tercihi: derinlik katmanları çizilsin mi. */
export function isDepthLayersVisible() {
  return _depthLayersVisible;
}

/** Tercihi var olan gruba uygula; grupta katman yoksa `false` döner. */
export function applyDepthLayerVisibility() {
  const group = state.scene?.getObjectByName(HYBRID_DEPTH_LAYERS_GROUP);
  if (!group || (group.userData?.layerCount || 0) === 0) return false;
  group.visible = _depthLayersVisible;
  invalidate();
  return true;
}

/**
 * Katmanları aç/kapa.
 *
 * @param {boolean} on
 * @returns {{visible:boolean, applied:boolean}} `applied=false` → sahnede
 *   çizilecek katman yok (analiz bekleniyor); tercih yine saklanır.
 */
export function setDepthLayersVisible(on) {
  _depthLayersVisible = !!on;
  const applied = applyDepthLayerVisibility();
  // Künye katman durumunu kendi metninde söyler ("düzlemler gizli"): plaka
  // duruyorsa tazelenir, yoksa bir şey yapılmaz.
  if (_depthFocusDepthM !== null) applyDepthLevelBadge(_depthFocusDepthM);
  return { visible: _depthLayersVisible, applied };
}

// ── Kameraya bağlı DERİNLİK HİZASI künyesi ────────────────────
//
// Neden: obje odak uçuşu kamerayı objenin DERİNLİK hizasına indirir ve bu
// bakışta yüzeydeki cetvel ile manyetik yüzey künyesi kadrajın DIŞINDA kalır;
// operatör "hangi katmanda, hangi iki düzlemin arasında, kaç metre?" sorusunu
// sahnede okuyamıyordu. Künye kameranın GÖRÜŞ ÇERÇEVESİNDE sabit bir yuvada
// (sağ-alt) durur ve açısal boyutu sabittir: operatör sahneyi döndürdüğünde ve
// uzaklaştığında da aynı yerde, aynı boyutta okunur ("hep okunur kalsın" —
// kullanıcı kararı). Ölçüldü: harita kenarına (yüzey künyesi gibi) ya da obje
// hizasına çakılan plaka, odak uçuşunda kameranın ARKASINDA (kamera haritanın
// içine iner) veya kadraj dışında kalıyordu.
//
// Metin `sceneScale.depthLevelBadgeLines`'ten gelir (saf + testli); derinlik
// ÖLÇÜLMEDİYSE etiket ÜRETİLMEZ. Katmanlar kullanıcı tercihiyle gizliyse künye
// bunu yazar, düzlemleri ZORLA göstermez. Künye kameraya bağlı olduğu için
// kadraj girdisi DEĞİLDİR (`userData.fitExclude`; bkz. `viewFit.contentBoxForWorld`).

const DEPTH_BADGE_NAME = "hybridDepthLevelBadge";
/** Odakta ölçülmüş derinlik (m) — künye durumu TEK bu değerden türetilir. */
let _depthFocusDepthM = null;

/**
 * Künye kapsayıcısı (sahne kökünde durur — işaret grubunda DEĞİL).
 *
 * İşaret grubunun altında dursaydı `contentBoxForWorld` onu, grubu
 * `expandByObject` ile tararken alt ağaca bakmadan kadraja katardı: kamera →
 * plaka → kutu → kamera döngüsü kurar ve operatörün zoom/çeyrek ayarını
 * boşa ezerdi. Dünya görünürlüğü katman etiketini kapsayıcı kökünde okur.
 */
function depthBadgeHolder() {
  return state.scene?.getObjectByName(DEPTH_BADGE_NAME) || null;
}

/** Sahnede duran derinlik künyesi plakası (yoksa `null`). */
function depthBadgeSprite() {
  return depthBadgeHolder()?.children.find((child) => child.isSprite) || null;
}

/** Çizilen derinlik katmanı seviyeleri (künyenin "düzlemler" satırı buradan). */
function drawnPlaneDepths() {
  const levels = state.scene?.getObjectByName(HYBRID_DEPTH_LAYERS_GROUP)?.userData?.depthLevels;
  return Array.isArray(levels) ? levels : [];
}

/**
 * Künyeyi kameranın görüş çerçevesindeki yuvasına yerleştir.
 *
 * Konum/ölçek her ÇİZİLEN karede tazelenir (ucuz: doku yeniden üretilmez);
 * kamera döndüğünde/uzaklaştığında künyenin okunur kalması buna bağlıdır.
 * Bakış yönü tanımsızsa (kamera hedefin üstünde) yuvayı terk eder ve
 * `false` döner — uydurma konum yok.
 *
 * @returns {boolean} yerleştirildi mi
 */
export function updateDepthBadgePlacement() {
  const sprite = depthBadgeSprite();
  if (!sprite) return false;
  const placement = depthBadgeViewPlacement({
    cameraPosition: state.camera?.position,
    target: state.controls?.target,
    fovDeg: state.camera?.fov,
    aspect: state.camera?.aspect,
    plateAspect: sprite.userData.plateAspect,
  });
  if (!placement) return false;
  sprite.position.set(placement.position.x, placement.position.y, placement.position.z);
  sprite.scale.set(placement.widthM, placement.heightM, 1);
  sprite.userData.distanceM = placement.distanceM;
  return true;
}

/**
 * Derinlik hizası künyesini kur / tazele / kaldır.
 *
 * @param {number|null} depthM — OBJE tarafında ölçülen derinlik; ölçülmemişse
 *   (`null`/`undefined`/boş) künye kaldırılır ve sayı uydurulmaz
 * @returns {{placed:boolean, depthM:number|null, lines:string[], reason:string|null}}
 */
export function applyDepthLevelBadge(depthM = null) {
  const scene = state.scene;
  const existing = depthBadgeHolder();
  if (existing) {
    existing.parent?.remove(existing);
    disposeGroup(existing);
  }
  const model = depthLevelBadgeLines({
    depthM,
    planeDepths: drawnPlaneDepths(),
    layersVisible: _depthLayersVisible,
  });
  if (!model) {
    const reason = depthM === null || depthM === undefined || depthM === ""
      ? "ölçülmüş derinlik yok"
      : "derinlik okunamadı";
    return { placed: false, depthM: null, lines: [], reason };
  }
  if (!scene) {
    return { placed: false, depthM: null, lines: model.lines, reason: "3B sahne yok" };
  }
  const sprite = makeSurfaceBadge(model.lines, { lineHeightM: 1 });
  if (!sprite) return { placed: false, depthM: null, lines: model.lines, reason: "plaka üretilemedi" };
  sprite.name = `${DEPTH_BADGE_NAME}Plate`;
  sprite.userData.depthLevelBadge = true;
  sprite.userData.depthM = model.depthM;
  // Plaka ne yazdığını kendi taşır (panel/test metni kopyalamasın).
  sprite.userData.lines = model.lines;
  sprite.userData.plateAspect = sprite.scale.x / Math.max(1e-6, sprite.scale.y);
  // KAMERAYA bağlıdır: kendi KAPSAYICISINDA durur ve kadraj girdisi DEĞİLDİR
  // (konum kameradan türetildiği için kutuyu büyütmesi kamera → plaka → kutu →
  // kamera döngüsü kurar ve operatörün zoom/çeyrek ayarını boşa ezerdi). İşaret
  // KAPSAYICI KÖKÜNDE olmak zorundadır: `Box3.expandByObject` ata düğümden
  // çağrıldığında alt ağacı görünürlük/işaret gözetmeden katar (bkz.
  // `viewFit.contentBoxForWorld`) ve dünya görünürlüğü de katman etiketini grup
  // kökünde okur.
  const holder = new THREE.Group();
  holder.name = DEPTH_BADGE_NAME;
  holder.userData.votexLayer = "hybrid";
  holder.userData.fitExclude = true;
  holder.add(sprite);
  scene.add(holder);
  updateDepthBadgePlacement();
  invalidate();
  return { placed: true, depthM: model.depthM, lines: model.lines, reason: null };
}

/** Künyeyi sahneden kaldır (odak temizliği / yeni analiz / sahne temizliği). */
export function clearDepthLevelBadge() {
  const existing = depthBadgeHolder();
  if (!existing) return false;
  existing.parent?.remove(existing);
  disposeGroup(existing);
  invalidate();
  return true;
}

// ── Sahne içi KADEME künyesi (güçlü · orta · zayıf) ───────────
//
// Neden: kademe süzgeci operatörün kararıdır ve listeyi/sahneyi birlikte
// süzebilir; 3B'ye bakan operatör "kaç tespit var, hangi kademe gizli?"
// sorusunu yan paneli okumadan yanıtlamalı (operatör isteği). Metin
// `ui/hybrid/tierFilter.js` `tierBadgeLines`'ten gelir (saf + testli) ve
// sayılar PANELİN okuduğu özetin aynısıdır — burada sayı ÜRETİLMEZ.
//
// Plaka derinlik künyesiyle AYNI kurallarla çalışır: kameranın görüş
// çerçevesinde sabit yuvada (SOL-ÜST — derinlik künyesinin karşısı; yuva
// matematiği tek kaynakta, `sceneScale.depthBadgeViewPlacement`), açısal
// boyutu sabit, kapsayıcısı sahne KÖKÜNDE ve `userData.fitExclude` taşır
// (kameraya bağlı olduğu için kadraj GİRDİSİ değildir).

const TIER_BADGE_NAME = "hybridTierFilterBadge";

/** Kademe künyesi kapsayıcısı (sahne kökünde — işaret grubunda değil). */
function tierBadgeHolder() {
  return state.scene?.getObjectByName(TIER_BADGE_NAME) || null;
}

/** Sahnede duran kademe künyesi plakası (yoksa `null`). */
function tierBadgeSprite() {
  return tierBadgeHolder()?.children.find((child) => child.isSprite) || null;
}

/**
 * Kademe künyesini kameranın görüş yuvasına yerleştir (her ÇİZİLEN karede
 * tazelenir; doku yeniden üretilmez). Bakış yönü tanımsızsa yuvayı terk eder
 * ve `false` döner — uydurma konum yok.
 *
 * @returns {boolean} yerleştirildi mi
 */
export function updateTierBadgePlacement() {
  const sprite = tierBadgeSprite();
  if (!sprite) return false;
  const placement = depthBadgeViewPlacement({
    cameraPosition: state.camera?.position,
    target: state.controls?.target,
    fovDeg: state.camera?.fov,
    aspect: state.camera?.aspect,
    plateAspect: sprite.userData.plateAspect,
    slot: BADGE_SLOT_TOP_LEFT,
  });
  if (!placement) return false;
  sprite.position.set(placement.position.x, placement.position.y, placement.position.z);
  sprite.scale.set(placement.widthM, placement.heightM, 1);
  sprite.userData.distanceM = placement.distanceM;
  return true;
}

/**
 * Kademe künyesini kur / tazele / kaldır.
 *
 * @param {{title:string, lines:string[]}|null} model — `tierFilter.tierBadgeLines`
 *   çıktısı; `null` (tespit yok) künyeyi KALDIRIR ve sayı uydurmaz
 * @returns {{placed:boolean, lines:string[], reason:string|null}}
 */
export function applyTierFilterBadge(model = null) {
  const scene = state.scene;
  const existing = tierBadgeHolder();
  if (existing) {
    existing.parent?.remove(existing);
    disposeGroup(existing);
  }
  const lines = Array.isArray(model?.lines) ? model.lines : [];
  if (lines.length === 0 || !model) {
    if (existing) invalidate();
    return { placed: false, lines: [], reason: "gösterilecek tespit yok" };
  }
  if (!scene) return { placed: false, lines, reason: "3B sahne yok" };
  const sprite = makeSurfaceBadge(lines, { lineHeightM: 1 });
  if (!sprite) return { placed: false, lines, reason: "plaka üretilemedi" };
  sprite.name = `${TIER_BADGE_NAME}Plate`;
  sprite.userData.tierFilterBadge = true;
  // Plaka ne yazdığını kendi taşır (panel/test metni kopyalamasın) + sayılar.
  sprite.userData.lines = lines;
  sprite.userData.tierTotal = model.total;
  sprite.userData.tierVisible = model.visible;
  sprite.userData.tierHidden = model.hidden;
  sprite.userData.plateAspect = sprite.scale.x / Math.max(1e-6, sprite.scale.y);
  // KAMERAYA bağlıdır: kapsayıcı kökte durur ve kadraj girdisi DEĞİLDİR.
  const holder = new THREE.Group();
  holder.name = TIER_BADGE_NAME;
  holder.userData.votexLayer = "hybrid";
  holder.userData.fitExclude = true;
  holder.add(sprite);
  scene.add(holder);
  updateTierBadgePlacement();
  invalidate();
  return { placed: true, lines, reason: null };
}

/** Kademe künyesini sahneden kaldır (yeni analiz / sahne temizliği). */
export function clearTierFilterBadge() {
  const existing = tierBadgeHolder();
  if (!existing) return false;
  existing.parent?.remove(existing);
  disposeGroup(existing);
  invalidate();
  return true;
}

// ── Katman vurgusu (obje seçilince) ────
//
// Seçilen objenin derinlik katmanını çevreleyen düzlemler (5–10 m katmanı →
// 5 m ve 10 m) beyaza yakın ve daha belirgin çizilir; ötekiler solukta kalır.
// Hesaplama `sceneScale.depthLayerPlanes`'te (saf + testli) — sınır mantığı
// burada TEKRAR yazılmaz. Vurgu, aç/kapa tercihini EZMEZ: katmanlar gizliyse
// düzlem zorla gösterilmez, durum çağırana `visible:false` ile söylenir.

const LAYER_HIGHLIGHT_COLOR = 0xf8fafc;
const LAYER_HIGHLIGHT_OPACITY = 0.52;

/** Katman grubunu ya da yokluğunu çöz. */
function depthLayerGroup() {
  const group = state.scene?.getObjectByName(HYBRID_DEPTH_LAYERS_GROUP);
  if (!group || (group.userData?.layerCount || 0) === 0) return null;
  return group;
}

/** Bir düzlemi vurgu ya da baz görünümüne al. */
function styleLayerPlane(lines, highlighted) {
  const mat = lines?.material;
  if (!mat) return;
  mat.color.setHex(highlighted ? LAYER_HIGHLIGHT_COLOR : LAYER_COLOR);
  mat.opacity = highlighted ? LAYER_HIGHLIGHT_OPACITY : LAYER_OPACITY;
  lines.userData.highlighted = !!highlighted;
}

/**
 * Seçilen objenin derinlik katmanını vurgula (ötekiler soluk kalır).
 *
 * @param {number} depthM — objenin ÖLÇÜLEN derinliği
 * @returns {{applied:boolean, visible:boolean, layer:Object|null, planes:Array<number>, note:string}}
 *   `applied=false` → sahnede derinlik katmanı yok (analiz bekleniyor);
 *   `visible=false` → katmanlar kullanıcı tercihiyle gizli (zorla açılmaz).
 */
export function highlightDepthLayerFor(depthM) {
  const group = depthLayerGroup();
  const planes = group?.userData?.depthLevels || [];
  const match = group ? depthLayerPlanes(depthM, planes) : null;
  const note = depthLayerHighlightText(depthM, planes);
  // Kameraya bağlı künye: bilgi düzlem ÇİZİMİNE bağlı değildir (örtüşen düzlem
  // yoksa da "hangi katman" okunur), bu yüzden düzlem stillemesinden önce kurulur.
  const badge = applyDepthLevelBadge(depthM);
  _depthFocusDepthM = badge.placed ? badge.depthM : null;
  if (!group) {
    return { applied: false, visible: _depthLayersVisible, layer: null, planes: [], note, badge };
  }
  for (const lines of group.children) {
    const d = Number(lines.userData?.depthM);
    const hit = !!match && match.planes.some((p) => Math.abs(p - d) < 1e-6);
    styleLayerPlane(lines, hit);
  }
  invalidate();
  return {
    applied: true,
    visible: group.visible !== false,
    layer: match?.layer || null,
    planes: match?.planes || [],
    note,
    badge,
  };
}

/**
 * Vurguyu kaldır — tüm düzlemler baz (soluk) görünümüne döner ve derinlik
 * künyesi sahneden kalkar (künye de bu odağın parçasıdır).
 */
export function clearDepthLayerHighlight() {
  _depthFocusDepthM = null;
  clearDepthLevelBadge();
  const group = depthLayerGroup();
  if (!group) return false;
  for (const lines of group.children) styleLayerPlane(lines, false);
  invalidate();
  return true;
}

/** Çerçeve (yatay cetvel + derinlik cetveli) — birlikte taşınır/kurulur. */
const RULER_FRAME_NAME = "hybridRulerFrame";

function buildRulerFrame(frameLike, bottomM, facing, surface = null) {
  const frame = new THREE.Group();
  frame.name = RULER_FRAME_NAME;
  frame.add(buildMetreRuler(frameLike, facing));
  if (bottomM > 0) frame.add(buildDepthRuler(frameLike, bottomM, facing));
  // Künye de çerçeveyle birlikte kurulur: kamera çeyreği değişince yeni yakın
  // kenara taşınır (spriteler kameraya döner, konum yakın kenarı izlemeli).
  const badge = buildSurfaceBadge(frameLike, facing, surface);
  if (badge) frame.add(badge);
  return frame;
}

// ── Kamera yönü (etiketli kenarlar + derinlik cetveli köşesi) ─────
// Kamera başka bir çeyreğe geçince çerçeve yeniden kurulur; her karede
// yeniden kurmak yerine yalnız yön DEĞİŞTİĞİNDE çalışır.
let _facingHook = null;

function ensureFacingHook() {
  if (_facingHook) return;
  _facingHook = () => {
    // Kameraya bağlı künyeler (derinlik hizası + kademe) her ÇİZİLEN karede
    // yuvasına oturur: kamera hareketi (döndürme/zoom) onları okunur yuvada
    // tutar. Ayrı bir kanca açılmaz — ikisi de burada tazelenir.
    updateDepthBadgePlacement();
    updateTierBadgePlacement();
    const group = state.scene?.getObjectByName(HYBRID_MARKS_GROUP);
    const opts = group?.userData?.rulerOpts;
    const frame = readFrame(opts);
    if (!group || !frame) return;
    const facing = rulerFacing(state.camera?.position);
    const key = facingKey(facing);
    if (key === group.userData.rulerFacingKey) return;
    const old = group.getObjectByName(RULER_FRAME_NAME);
    if (old) {
      group.remove(old);
      disposeGroup(old);
    }
    group.add(buildRulerFrame(frame, opts.bottomM, facing, opts.surface));
    group.userData.rulerFacingKey = key;
  };
  onPreRender(_facingHook);
}

function stopFacingHook() {
  if (!_facingHook) return;
  offPreRender(_facingHook);
  _facingHook = null;
}

/**
 * Eski işaret grubunu (ve kameraya bağlı derinlik künyesini) sahneden kaldır
 * (geometri/materyal dispose edilir).
 *
 * Künye işaret grubunun altında DEĞİL, sahne kökünde durur (kadraj girdisi
 * olmasın diye); bu yüzden sahneyi temizleyen her yol onu da buradan kaldırır.
 */
export function clearHybridMarks(scene) {
  stopFacingHook();
  // Sahne kökünde duran kameraya bağlı künyeler: işaret grubu kalkarken onlar
  // da kalkar (bayat sayı kalmaz); panel bir sonraki basımda yeniden kurar.
  // İkisi AYRI çağrılır: `||` kısa devre yapıp ikinciyi atlardı.
  const parkedDepth = clearDepthLevelBadge();
  const parkedTier = clearTierFilterBadge();
  const parked = parkedDepth || parkedTier;
  if (!scene) return parked;
  const existing = scene.getObjectByName(HYBRID_MARKS_GROUP);
  if (!existing) return parked;
  disposeGroup(existing);
  scene.remove(existing);
  return true;
}

/**
 * Cetvel + derinlik cetveli + hedef işaretlerini birlikte çiz (eskisini temizleyerek).
 *
 * @param {THREE.Scene} scene
 * @param {{sizeM?:number, widthM?:number, lengthM?:number, depthM?:number, marks:Array,
 *   surface?:Object|null}} params
 *   `sizeM` = kare çerçeve (eski çağrı), `widthM`/`lengthM` = en/boy metraj çerçevesi,
 *   `surface` = çizilen manyetik yüzeyin künye modeli ({source, filled, extent, frame})
 * @returns {{placed:number, ruler:boolean, depthRuler:boolean, depthM:number, widthM:number, lengthM:number,
 *   depthLayers:number, depthLayerStepM:number, depthLayersVisible:boolean, surfaceLines:string[]}}
 */
export function renderHybridMarks(scene, { sizeM = null, widthM = null, lengthM = null, depthM = null, marks = [], surface = null } = {}) {
  if (!scene) {
    return {
      placed: 0, pinned: 0, unnumbered: 0, ruler: false, depthRuler: false, depthM: 0, widthM: 0, lengthM: 0,
      depthLayers: 0, depthLayerStepM: 0, depthLayersVisible: _depthLayersVisible, surfaceLines: [],
    };
  }
  clearHybridMarks(scene);
  // Yeni analiz = yeni içerik: odak durumu (kameraya bağlı derinlik künyesi)
  // SIFIRLANIR ve künye `clearHybridMarks` ile sahneden kalkar.
  _depthFocusDepthM = null;
  const frame = readFrame({ widthM: widthM ?? sizeM, lengthM: lengthM ?? sizeM });
  const hasSize = !!frame;
  // Cetvelin dibi: havuz derinliği ya da en derin işaret — hepsi kapsanır.
  const deepest = marks.reduce((acc, m) => Math.max(acc, Number.isFinite(m?.y) ? -m.y : 0), 0);
  const bottom = Math.max(Number.isFinite(Number(depthM)) ? Number(depthM) : 0, deepest);
  const facing = rulerFacing(state.camera?.position);
  // Numaralı pin bütçesi (zayıf kademe): işaret yine çizilir, yalnız numarasız
  // ışığa düşer. Kanun `sceneScale.markPlan`dadır; burada yalnız SAYILIR.
  const unnumbered = marks.filter((m) => m?.pinned === false).length;
  const group = new THREE.Group();
  group.name = HYBRID_MARKS_GROUP;
  group.userData.votexLayer = "hybrid"; // yalnız HİBRİT sekmesinde görünür
  group.userData.rulerOpts = hasSize
    ? { widthM: frame.widthM, lengthM: frame.lengthM, bottomM: bottom, surface }
    : { widthM: 0, lengthM: 0, bottomM: bottom, surface };
  group.userData.rulerFacingKey = facingKey(facing);
  if (hasSize) group.add(buildRulerFrame(frame, bottom, facing, surface));
  if (marks.length > 0) group.add(buildTargetMarks(marks));
  // Derinlik katmanları: cetvel çerçevesinin DIŞINDA durur çünkü kamera
  // çeyreği değişince yeniden kurulması gerekmez (yatay düzlemin yönü yok).
  const layers = hasSize ? buildDepthLayers(frame, bottom) : null;
  if (layers) group.add(layers);
  scene.add(group);
  ensureFacingHook();
  invalidate();
  return {
    placed: marks.length,
    // `pinned` = numaralı pin sayısı; kalanı numarasız zayıf ışığı.
    pinned: marks.length - unnumbered,
    unnumbered,
    ruler: hasSize,
    depthRuler: hasSize && bottom > 0,
    depthM: bottom,
    widthM: hasSize ? frame.widthM : 0,
    lengthM: hasSize ? frame.lengthM : 0,
    depthLayers: layers?.userData.layerCount || 0,
    depthLayerStepM: layers?.userData.depthStepM || 0,
    depthLayersVisible: _depthLayersVisible,
    // Sahne içi künye satırları (boş dizi = etiket üretilmedi) — panel
    // "3B'de künye var mı" sorusunu uydurmadan yanıtlar.
    surfaceLines: surfaceBadgeLines(surface)?.lines || [],
  };
}
