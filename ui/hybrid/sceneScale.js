/**
 * sceneScale.js — HİBRİT 3B sahnesinin metre ölçeği ve hedef işaret kuralları.
 *
 * Neden ayrı modül: 3B görünümde havuz 30 m'lik bir alandır ama cetveli yoktu;
 * operatör "bu obje kaç metre?" sorusunu okuyamıyordu. Tik konumları, etiket
 * değerleri ve işaret metinleri burada SAF hesaplanır (THREE/DOM yok, birim
 * testli); `targetMarks.js` yalnız çizer.
 *
 * Sözleşme:
 *   - Havuz MERKEZLİDİR: dünya x = 0 → havuz ortası. Metre değeri = x + boyut/2.
 *   - Cetvel adımı boyuta göre OKUNUR bir değere yuvarlanır; etiketler yalnız
 *     sayı yazar, birim ölçek çubuğunda bir kez belirtilir.
 *   - Her 5 metrede uzun çizgi (major) vardır.
 *   - `rulerFacing`/`depthRulerCorner` kameranın çeyreğini okur: etiketler
 *     yalnız kameraya BAKAN kenarlara, derinlik cetveli YANDA kalan köşeye
 *     kurulur (sabit kenarda/köşede kalan cetvel kadraj dışına taşıyor ya da
 *     haritanın ortasına basıyordu).
 *   - Hedef işaretleri listedeki numarayı `#N` olarak taşır.
 *   - Derinlik KATMANLARI (her `DEPTH_LAYER_STEP_M`'de bir yatay düzlem) ve
 *     bir objenin hangi katmana düştüğü de burada hesaplanır; çizim
 *     `targetMarks.js`'tedir.
 */

import { DEPTH_ROUND_STEP_M, scaleToFrame, isUnityScale } from "./frameScale.js";
import { supportScaleText } from "./sourceMask.js";

/** Okunur cetvel adımları (m). */
const STEP_CHOICES = [1, 2, 5, 10, 20, 25, 50, 100];

/** Kaynak → işaret rengi (liste satırındaki kaynak etiketiyle aynı adlar). */
export const TARGET_MARK_COLORS = Object.freeze({
  ELIC: "#7ec8e8",
  CSV: "#eab308",
  "füzyon": "#3edc8c",
});

/** Bilinmeyen kaynak için nötr renk. */
export const MARK_NEUTRAL_COLOR = "#cbd5e1";

/** Kaynağa göre işaret rengi (bilinmiyorsa nötr). */
export function markColorFor(source) {
  return TARGET_MARK_COLORS[source] || MARK_NEUTRAL_COLOR;
}

/**
 * Havuz boyuna göre okunur cetvel adımı (m).
 *
 * @param {number} sizeM — havuz kenarı (m)
 * @param {number} [targetTicks=6] — istenen yaklaşık tik sayısı
 * @returns {number} adım (m) — 1/2/5/10/20/25/50/100'den biri
 */
export function metreStep(sizeM, targetTicks = 6) {
  const size = Number(sizeM);
  const asked = Math.max(1, Math.floor(Number(targetTicks) || 6));
  if (!Number.isFinite(size) || size <= 0) return STEP_CHOICES[0];
  const raw = size / asked;
  for (const step of STEP_CHOICES) {
    if (step >= raw) return step;
  }
  return STEP_CHOICES[STEP_CHOICES.length - 1];
}

/** Etiket biçimi: tam sayıysa tam, değilse tek ondalık. */
export function formatMetreLabel(m) {
  const v = Number(m);
  if (!Number.isFinite(v)) return "";
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/**
 * Cetvel tikleri: `{ m, offset, label, major }`.
 *
 * `m` havuz başlangıcından metre, `offset` dünya koordinatı (havuz ortası 0).
 * Havuz sonu (sizeM) tam bir değerdir ve her zaman tik olur — cetvel havuzu
 * tam kapsar (son tik öncekine çok yakınsa eklenmez, çakışma olmasın).
 *
 * @param {number} sizeM — havuz kenarı (m)
 * @param {{targetTicks?: number}} [options]
 * @returns {{step:number, ticks:Array<{m:number, offset:number, label:string, major:boolean}>}}
 */
export function metreRulerTicks(sizeM, { targetTicks = 6 } = {}) {
  const size = Number(sizeM);
  if (!Number.isFinite(size) || size <= 0) return { step: STEP_CHOICES[0], ticks: [] };
  const step = metreStep(size, targetTicks);
  const half = size / 2;
  const ticks = [];
  for (let m = 0; m <= size + 1e-6; m += step) {
    ticks.push({ m, offset: m - half, label: formatMetreLabel(m), major: m % 5 === 0 });
  }
  const last = ticks[ticks.length - 1];
  if (last.m !== size && size - last.m >= step * 0.4) {
    ticks.push({ m: size, offset: size - half, label: formatMetreLabel(size), major: size % 5 === 0 });
  }
  return { step, ticks };
}

/** Ölçek çubuğu uzunluğu (m) — adımın 5 katı, 100 m ile sınırlı. */
export function scaleBarLengthM(sizeM, { targetTicks = 6 } = {}) {
  const step = metreStep(sizeM, targetTicks);
  return Math.min(100, step * 5);
}

/** Derinlik cetvelinin tepesindeki etiket (yüzey = 0 m). */
export const DEPTH_SURFACE_LABEL = "yüzey (0 m)";

/** Derinlik cetvelinin adı — sahnedeki ölçeğin ne olduğunu kendisi söylesin. */
export const DEPTH_AXIS_LABEL = "derinlik (m)";

/**
 * Kameranın durduğu ÇEYREĞE göre cetvel yönü.
 *
 * Etiketler yalnız kameraya bakan iki kenara yazılır: arkadaki kenarın
 * etiketleri haritanın üstüne basardı, dik bakışta ise kadrajın dışına
 * taşıyordu. Dikey (derinlik) cetvelinin köşesini `depthRulerCorner` seçer.
 *
 * Ölçüm anlamı değişmez: cetvel hep havuzun kendi eksenlerini okur (x/z
 * boyunca 0..boyut), yalnız çizildiği kenar köşe kamerayla birlikte seçilir.
 *
 * @param {{x?:number, z?:number}} [view] — kamera konumu (dünya)
 * @returns {{labelX:number, labelZ:number}} her biri +1 | -1
 */
export function rulerFacing(view) {
  return {
    labelX: signOf(view?.x),
    labelZ: signOf(view?.z),
  };
}

/** ±1 işaret (bilinmeyen değerde +1 — nötr varsayılan). */
function signOf(v) {
  const n = Number(v);
  return Number.isFinite(n) && n < 0 ? -1 : 1;
}

/** İki cetvel yönünü karşılaştırma anahtarı (yeniden çizim gerekli mi). */
export function facingKey(facing) {
  return `${signOf(facing?.labelX)},${signOf(facing?.labelZ)}`;
}

/**
 * Dikey (derinlik) cetvelinin kurulduğu köşe — yan köşe, yakın köşe DEĞİL.
 *
 * Kamera kögeden bakarken kameraya en yakın köşe kamera ile havuzun arasına
 * girer; cetvel oraya kurulunca tik yazıları haritanın ORTASINA yığılıyor
 * (ölçüldü: kadraj ortasında üst üste 8 etiket). Bu yüzden cetvel ekranda
 * yanda kalan köşeye kurulur: x kameranın işaretini, z tersini alır (kameranın
 * ekran-sağ vektörü bu köşeye bakar).
 *
 * @param {{labelX:number, labelZ:number}} [facing]
 * @returns {{x:number, z:number}} ±1 köşe işaretleri
 */
export function depthRulerCorner(facing) {
  return { x: signOf(facing?.labelX), z: -signOf(facing?.labelZ) };
}

/**
 * Dikey DERİNLİK cetveli tikleri.
 *
 * Tepeden (yüzey, 0 m) aşağı iner; sahne Y'si negatiftir (`y = -depthM`).
 * Adım/tik/etiket kuralları yatay cetvelle AYNI (`metreRulerTicks`) — ikinci
 * bir adım kuralı yazma.
 *
 * @param {number} bottomM — cetvelin dibi (m, yüzeyden aşağı)
 * @param {{targetTicks?: number}} [options]
 * @returns {{step:number, ticks:Array<{depthM:number, y:number, label:string, major:boolean}>}}
 */
export function depthRulerTicks(bottomM, { targetTicks = 6 } = {}) {
  const { step, ticks } = metreRulerTicks(bottomM, { targetTicks });
  return {
    step,
    // `-0` üretme: yüzey tiki tam 0'dır (negatif sıfır gereksiz sürpriz).
    ticks: ticks.map((t) => ({ depthM: t.m, y: t.m === 0 ? 0 : -t.m, label: t.label, major: t.major })),
  };
}

/** Derinlik cetveli açıklaması: "Derinlik 0–30 m · çizgi her 5 m". */
export function depthLegendText(bottomM, stepM) {
  const bottom = Number(bottomM);
  if (!Number.isFinite(bottom) || bottom <= 0) return "";
  const step = Number(stepM);
  if (!Number.isFinite(step) || step <= 0) return `Derinlik 0–${formatMetreLabel(bottom)} m`;
  return `Derinlik 0–${formatMetreLabel(bottom)} m · çizgi her ${formatMetreLabel(step)} m`;
}

/**
 * Derinlik katmanı aralığı (m).
 *
 * Derinlik ekseninin okunur adımıyla (`frameScale.DEPTH_ROUND_STEP_M` = 5 m)
 * AYNI kaynaktır: eksen zaten bu adıma yuvarlanıyor, ayrı bir sabit yazmak
 * düzlemleri cetvel etiketlerinden koparırdı.
 */
export const DEPTH_LAYER_STEP_M = DEPTH_ROUND_STEP_M;

/**
 * Derinlik katmanı seviyeleri: yüzeyin altında her `stepM`'de bir düzlem.
 *
 * Uydurma yok: eksen dibi geçersizse (0/NaN) katman ÜRETİLMEZ; son katman
 * eksenin dibini aşmaz (dibi 12 m olan eksende 5 ve 10 m).
 *
 * @param {number} bottomM — eksen dibi (m, yüzeyden aşağı)
 * @param {{stepM?: number}} [options]
 * @returns {{step:number, levels:Array<{depthM:number, y:number, index:number}>, count:number}}
 */
export function depthLayerLevels(bottomM, { stepM = DEPTH_LAYER_STEP_M } = {}) {
  const bottom = Number(bottomM);
  const step = Number(stepM);
  if (!Number.isFinite(bottom) || bottom <= 0 || !Number.isFinite(step) || step <= 0) {
    return { step, levels: [], count: 0 };
  }
  const levels = [];
  for (let m = step; m <= bottom + 1e-6; m += step) {
    const depthM = Math.round(m * 1000) / 1000;
    levels.push({ depthM, y: -depthM, index: levels.length });
  }
  return { step, levels, count: levels.length };
}

/**
 * Ölçülen bir derinliğin hangi katmana düştüğü.
 *
 * Panel/kart bunu tek kaynaktan okur ("5–10 m katmanı"); derinlik
 * bilinmiyorsa `null` döner — "katman belirsiz" denir, sayı uydurulmaz.
 *
 * @param {number} depthM
 * @param {{stepM?: number}} [options]
 * @returns {{index:number, fromM:number, toM:number, label:string}|null}
 */
export function depthLayerFor(depthM, { stepM = DEPTH_LAYER_STEP_M } = {}) {
  // Boş değer `Number(null)=0` tuzağına düşmemeli: ölçülmemiş derinlik
  // "0–5 m" gibi okunur ve yanlış bir katman iddiası olurdu.
  if (depthM === null || depthM === undefined || depthM === "") return null;
  const d = Number(depthM);
  const step = Number(stepM);
  if (!Number.isFinite(d) || d < 0 || !Number.isFinite(step) || step <= 0) return null;
  const index = Math.floor(d / step);
  const fromM = index * step;
  const toM = fromM + step;
  return {
    index,
    fromM,
    toM,
    label: `${formatMetreLabel(fromM)}–${formatMetreLabel(toM)} m`,
  };
}

/** Katman satırı metni: "5–10 m katmanı" · derinlik yoksa "katman belirsiz". */
export function formatDepthLayerText(depthM, options = {}) {
  const layer = depthLayerFor(depthM, options);
  return layer ? `${layer.label} katmanı` : "katman belirsiz";
}

/**
 * Bir objenin derinliğinin düştüğü katmanı ÇEVRELEYEN düzlemler.
 *
 * Sınırlar `depthLayerFor` ile AYNI (tek kaynak): obje 5–10 m katmanındaysa
 * 5 m ve 10 m düzlemleri ilgilidir. 0–5 m katmanının üst sınırı 0 m'dir ve
 * yüzeyin kendisi bir düzlem DEĞİLDİR — yalnız gerçekten var olan düzlemler
 * döner (uydurma seviye yok).
 *
 * @param {number} depthM — ölçülen obje derinliği
 * @param {Array<number>} planeDepths — sahnedeki düzlem seviyeleri (m)
 * @param {{stepM?: number}} [options]
 * @returns {{layer:{index:number, fromM:number, toM:number, label:string}, planes:Array<number>}|null}
 */
export function depthLayerPlanes(depthM, planeDepths = [], { stepM = DEPTH_LAYER_STEP_M } = {}) {
  const layer = depthLayerFor(depthM, { stepM });
  if (!layer) return null;
  const planes = (Array.isArray(planeDepths) ? planeDepths : [])
    .map((p) => Number(p))
    .filter((p) => Number.isFinite(p) && p >= layer.fromM - 1e-6 && p <= layer.toM + 1e-6)
    .sort((a, b) => a - b);
  return { layer, planes };
}

/**
 * Objeye odaklanınca kamera yüksekliğinin hizalanacağı Y (dünya).
 *
 * "Kamera objenin derinlik hizasına insin": ölçülen derinlik varsa odak
 * noktası tam o derinliğe iner (sahne Y'si negatiftir). Derinlik yoksa mevcut
 * y korunur — uydurma derinliğe kamera indirilmez.
 *
 * @param {number} depthM — objektin ölçülen derinliği
 * @param {number} [fallbackY=0] — derinlik bilinmiyorsa kullanılacak y
 */
export function focusLevelY(depthM, fallbackY = 0) {
  if (depthM === null || depthM === undefined || depthM === "") {
    return Number.isFinite(Number(fallbackY)) ? Number(fallbackY) : 0;
  }
  const d = Number(depthM);
  if (!Number.isFinite(d) || d < 0) return Number.isFinite(Number(fallbackY)) ? Number(fallbackY) : 0;
  return -d;
}

/**
 * Obje odak uçuşunda dikey açı ölçeği (`flyCameraTo` `heightScale`).
 *
 * Üstten bakan kamera derinliği yandan göstermez; hizada kalan neredeyse
 * yatay bakış, objeyi ve katman düzlemini yandan okutur.
 */
export const FOCUS_LEVEL_HEIGHT_SCALE = 0.12;

/**
 * Odak vurgusu metni: "5–10 m katmanı · 5 m, 10 m düzlemleri vurgulandı".
 *
 * Katmanın içinde düzlem yoksa (ör. 0–5 m katmanının 0 m sınırı yüzeyin
 * kendisidir ve çizilen bir düzlem yoksa) bunu dürüstçe söyler.
 *
 * @param {number} depthM
 * @param {Array<number>} planeDepths
 * @param {{stepM?: number}} [options]
 */
export function depthLayerHighlightText(depthM, planeDepths = [], options = {}) {
  const match = depthLayerPlanes(depthM, planeDepths, options);
  if (!match) return "derinlik belirsiz — katman yok";
  const planes = match.planes.map((p) => `${formatMetreLabel(p)} m`).join(", ");
  return match.planes.length > 0
    ? `${match.layer.label} katmanı · ${planes} düzlemleri vurgulandı`
    : `${match.layer.label} katmanı · sınırda çizili düzlem yok`;
}

// ── Sahne içi DERİNLİK HİZASI künyesi ─────────────────────────
//
// Neden: obje odak uçuşu kamerayı objenin DERİNLİK hizasına indirir; bu
// bakışta yüzeydeki cetvel ve manyetik yüzey künyesi kadrajın dışında kalır
// (odak bakışı neredeyse yatay) ve operatör "hangi katmandayım, hangi iki
// düzlemin arasında, kaç metre derinde?" sorusunu sahnede okuyamıyordu. Metin
// burada SAF üretilir (THREE/DOM yok, testli); `targetMarks.js` yalnız çizer.
// Sınırlar `depthLayerFor`/`depthLayerPlanes`'ten (TEK kaynak) gelir — ikinci
// bir katman/sınır kuralı yazma.

/** Sahne içi derinlik hizası künyesinin başlığı. */
export const DEPTH_LEVEL_BADGE_TITLE = "🧭 Derinlik hizası";

/**
 * Derinlik hizası künyesi satırları: ölçülen derinlik · katman · sınır düzlemleri.
 *
 * Uydurma yok: derinlik ÖLÇÜLMEDİYSE `null` döner (hangi katmanda olduğu
 * söylenemez; panel de "katman belirsiz" der). Sınırlar `depthLayerFor` ve
 * `depthLayerPlanes`'ten okunur; katmanın sınırında çizili düzlem yoksa bu
 * dürüstçe yazılır. Katmanlar kullanıcı tercihiyle gizliyse künye bunu söyler
 * (düzlem zorla gösterilmez).
 *
 * @param {{depthM?:number, planeDepths?:Array<number>, layersVisible?:boolean}} [options]
 * @returns {{title:string, lines:string[], depthM:number, layer:Object, planes:number[]}|null}
 */
export function depthLevelBadgeLines({ depthM = null, planeDepths = [], layersVisible = true } = {}) {
  const layer = depthLayerFor(depthM);
  if (!layer) return null;
  const d = Number(depthM);
  const planes = depthLayerPlanes(d, planeDepths)?.planes || [];
  const lines = [
    DEPTH_LEVEL_BADGE_TITLE,
    `ölçülen derinlik ${formatMetreLabel(d)} m`,
    `katman ${layer.label}`,
    planes.length > 0
      ? `düzlemler ${planes.map((p) => `${formatMetreLabel(p)} m`).join(" · ")}`
      : "sınırda çizili düzlem yok",
  ];
  if (layersVisible === false) lines.push("düzlemler gizli (🗂)");
  return { title: DEPTH_LEVEL_BADGE_TITLE, lines, depthM: d, layer, planes };
}

/**
 * Derinlik künyesi ekran eninin kaçta birini kaplar.
 *
 * Ölçülerek seçildi (30 × 20 m çerçeve, 7 m derinde 4 × 3 m obje): 0.42 ve
 * 0.30'da plakanın üst kenarı odaklanan objenin ayak izine giriyordu (NDC
 * y −0.47…−0.51). 0.24'te plaka sağ-altta durur, objeyi örtmez ve satır
 * yüksekliği ~34 px kalır (720 px görünümde).
 */
export const DEPTH_BADGE_SCREEN_SHARE = 0.24;
/** Künyenin kadraj kenarına bıraktığı pay (ekran yarı eninin oranı). */
export const DEPTH_BADGE_MARGIN_SHARE = 0.08;
/** Künye kameranın ne kadar ÖNÜNDE durur (kamera→hedef mesafesinin oranı). */
export const DEPTH_BADGE_DISTANCE_RATIO = 0.4;
/**
 * Künyenin ALT kenarının kadraj alt kenarına bıraktığı pay (NDC).
 *
 * Yuva bu paydan ve plakanın kendi boyundan TÜRETİLİR (sabit bir "aşağı kayma"
 * yok): plaka her görünüm oranında kadrajın İÇİNDE kalır — ölçüldü, sabit
 * kayma (0.55) odaklanan objenin ayak iziyle çakışıyor, büyük pay ise plakayı
 * kadraj altına taşırıyordu.
 */
export const DEPTH_BADGE_BOTTOM_MARGIN = 0.06;
/** Çok yakın kamerada plaka burnun ucuna yapışmasın (m). */
export const DEPTH_BADGE_MIN_DISTANCE_M = 2;

/**
 * Kameraya bağlı künye yuvaları.
 *
 * İki künye aynı köşeye yığılmasın diye yerleşim TEK fonksiyonda iki yuvayı
 * bilir (ikinci bir yerleşim matematiği yazma): derinlik künyesi sağ-altta,
 * kademe künyesi sol-üstte durur. Kenar payı ve açısal boyut kuralları ortaktır.
 */
export const BADGE_SLOT_BOTTOM_RIGHT = "bottom-right";
export const BADGE_SLOT_TOP_LEFT = "top-left";

/** `{x,y,z}` ya da THREE.Vector3 → sonlu sayı üçlüsü (değilse `null`). */
function finiteVec3(value) {
  if (!value) return null;
  const v = { x: Number(value.x), y: Number(value.y), z: Number(value.z) };
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z) ? v : null;
}

/** 0–1 aralığına kırp (geçersiz değer → `fallback`). */
function clamp01(value, fallback) {
  const v = Number(value);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(1, Math.max(0, v));
}

/**
 * Derinlik künyesinin KAMERA ÇERÇEVESİNDEKİ yeri ve ölçüsü.
 *
 * Kural (kullanıcı kararı: "hep okunur kalsın"): plaka kameranın görüş
 * çerçevesinde sabit bir yuvada (sağ-alt) durur ve AÇISAL boyutu sabittir —
 * operatör sahneyi döndürdüğünde/uzaklaştığında da okunur kalır. Bu yüzden
 * yerleşim yüzey künyesi/cetvel kenarına değil KAMERAYA bağlıdır; ölçüldü:
 * kenara ya da obje hizasına çakılan plaka, odak uçuşunda kameranın arkasında
 * (harita kenarı) ya da kadraj dışında (obje hizası, kamera yükselirken)
 * kalıyordu — bkz. `ui/hybrid/__tests__/depthLayerFocus.test.js`.
 *
 * Kamera ile hedef ÇAKIŞIRSA (bakış yönü tanımsız) `null` döner: uydurma yuva
 * yok, plaka önceki yerinde kalır.
 *
 * @param {{cameraPosition?:Object, target?:Object, fovDeg?:number, aspect?:number,
 *   plateAspect?:number, screenShare?:number, marginShare?:number,
 *   distanceRatio?:number, bottomMargin?:number, minDistanceM?:number,
 *   slot?:string}} [options]
 *   `slot` = `BADGE_SLOT_BOTTOM_RIGHT` (varsayılan — eski davranış) ya da
 *   `BADGE_SLOT_TOP_LEFT`: ikisi de aynı kenar payını ve açısal boyutu kullanır,
 *   yalnız hangi köşeye oturduğu değişir.
 * @returns {{position:{x:number,y:number,z:number}, distanceM:number,
 *   widthM:number, heightM:number}|null}
 */
export function depthBadgeViewPlacement({
  cameraPosition = null,
  target = null,
  fovDeg = 45,
  aspect = 1.5,
  plateAspect = 3,
  screenShare = DEPTH_BADGE_SCREEN_SHARE,
  marginShare = DEPTH_BADGE_MARGIN_SHARE,
  distanceRatio = DEPTH_BADGE_DISTANCE_RATIO,
  bottomMargin = DEPTH_BADGE_BOTTOM_MARGIN,
  minDistanceM = DEPTH_BADGE_MIN_DISTANCE_M,
  slot = BADGE_SLOT_BOTTOM_RIGHT,
} = {}) {
  const cam = finiteVec3(cameraPosition);
  const tgt = finiteVec3(target);
  if (!cam || !tgt) return null;
  const dx = tgt.x - cam.x;
  const dy = tgt.y - cam.y;
  const dz = tgt.z - cam.z;
  const distance = Math.hypot(dx, dy, dz);
  if (!(distance > 1e-6)) return null;
  const forward = { x: dx / distance, y: dy / distance, z: dz / distance };
  // Ekran sağı: görüş yönü × dünya yukarısı. Tam dik bakışta (yön ∥ yukarı)
  // tanımsız kalır → ekran sağı yatay varsayılır (görünüm değişmez).
  let right = {
    x: forward.y * 0 - forward.z * 1,
    y: forward.z * 0 - forward.x * 0,
    z: forward.x * 1 - forward.y * 0,
  };
  let rLen = Math.hypot(right.x, right.y, right.z);
  if (!(rLen > 1e-6)) { right = { x: 1, y: 0, z: 0 }; rLen = 1; }
  right = { x: right.x / rLen, y: right.y / rLen, z: right.z / rLen };
  // Ekran yukarısı (sağ × ileri).
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };

  const fov = Number(fovDeg);
  const halfV = Math.tan(((Number.isFinite(fov) && fov > 0 ? fov : 45) * Math.PI) / 180 / 2);
  const asp = Number(aspect);
  const halfH = halfV * (Number.isFinite(asp) && asp > 0 ? asp : 1.5);
  const share = clamp01(screenShare, DEPTH_BADGE_SCREEN_SHARE);
  const margin = clamp01(marginShare, DEPTH_BADGE_MARGIN_SHARE);
  const ratio = Number(distanceRatio);
  const bottom = clamp01(bottomMargin, DEPTH_BADGE_BOTTOM_MARGIN);
  const floor = Number(minDistanceM);
  const d = Math.max(
    Number.isFinite(floor) && floor > 0 ? floor : DEPTH_BADGE_MIN_DISTANCE_M,
    distance * (Number.isFinite(ratio) && ratio > 0 ? ratio : DEPTH_BADGE_DISTANCE_RATIO),
  );
  const widthM = 2 * halfH * d * share;
  const heightM = widthM / Math.max(0.1, Number(plateAspect) || 3);
  // Ekran yuvası: yatayda sağa, dikeyde görüş ekseninin altına (NDC oranları).
  // Dikey yuva plakanın KENDİ boyundan türetilir: alt kenar kadrajın `bottom`
  // kadar üstünde durur → her görünüm oranında kadraj içinde kalır.
  // Yatay yuva: kenardan `share + margin` kadar içeri; dikey yuva plakanın
  // KENDİ boyundan türetilir → her görünüm oranında kadrajın İÇİNDE kalır.
  const lateral = Math.max(0, 1 - share - margin) * halfH * d;
  const halfHeightNdc = heightM / (2 * halfV * d);
  const topLeft = slot === BADGE_SLOT_TOP_LEFT;
  const centerNdc = topLeft
    ? (1 - bottom) - halfHeightNdc
    : -(1 - bottom) + halfHeightNdc;
  const verticalM = centerNdc * halfV * d;
  const lateralSigned = topLeft ? -lateral : lateral;
  return {
    position: {
      x: cam.x + forward.x * d + right.x * lateralSigned + up.x * verticalM,
      y: cam.y + forward.y * d + right.y * lateralSigned + up.y * verticalM,
      z: cam.z + forward.z * d + right.z * lateralSigned + up.z * verticalM,
    },
    distanceM: d,
    widthM,
    heightM,
  };
}

/**
 * Katman açıklaması: "Derinlik katmanları her 5 m · 2 düzlem (0–12 m)".
 *
 * Sayılar eksen dibinden türetilir (kaç düzlem çizileceği); hiç katman yoksa
 * boş dize döner. Panel yalnız basar.
 */
export function depthLayerLegendText(bottomM, { stepM = DEPTH_LAYER_STEP_M } = {}) {
  const bottom = Number(bottomM);
  const { levels, step } = depthLayerLevels(bottom, { stepM });
  if (levels.length === 0) return "";
  return `Derinlik katmanları her ${formatMetreLabel(step)} m · ${levels.length} düzlem (0–${formatMetreLabel(bottom)} m)`;
}

/**
 * Çerçeve biçimini okur: sayı = kare, nesne = en/boy.
 *
 * `frameScale.normaliseFrame` ile AYNI kuraldır (tek kaynak); burada yalnız
 * geçersiz değeri boş metne çevirmek için sarmalanır.
 *
 * @param {number|{widthM?:number, lengthM?:number, sizeM?:number}} frameLike
 * @returns {{widthM:number, lengthM:number}|null}
 */
export function readFrame(frameLike) {
  if (frameLike && typeof frameLike === "object") {
    const w = Number(frameLike.widthM ?? frameLike.sizeM);
    const l = Number(frameLike.lengthM ?? frameLike.sizeM ?? frameLike.widthM);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(l) || l <= 0) return null;
    return { widthM: w, lengthM: l };
  }
  const size = Number(frameLike);
  if (!Number.isFinite(size) || size <= 0) return null;
  return { widthM: size, lengthM: size };
}

/** Cetvel açıklaması: "Havuz 0–30 m · çizgi her 5 m" / "Saha 44 × 22 m · çizgi her 5 m". */
export function scaleLegendText(frameLike, stepM) {
  const frame = readFrame(frameLike);
  if (!frame) return "";
  const step = Number(stepM);
  const stepText = Number.isFinite(step) && step > 0 ? ` · çizgi her ${formatMetreLabel(step)} m` : "";
  if (Math.abs(frame.widthM - frame.lengthM) < 1e-6) {
    return `Havuz 0–${formatMetreLabel(frame.widthM)} m${stepText}`;
  }
  return `Saha ${formatMetreLabel(frame.widthM)} × ${formatMetreLabel(frame.lengthM)} m${stepText}`;
}

// ── Zayıf (gürültü) kademe işaretleri ────────────────────────
//
// Liste HEPSİNİ yazar (`objectSummary.hybridObjectRows`) ve sahne de hepsini
// ÇİZER: zayıf noktalarda gizleme sınırı yoktur (eski 24 nokta sınırı nokta
// çizmiyordu, panel ise satırı yazıyordu — "liste ile sahne birebir örtüşsün").
// Okunurluk İKİ kademeyle korunur:
//   1. NOKTA STİLİ sayıya göre kademelenir (`weakDotStyle`): zayıf nokta sayısı
//      arttıkça her nokta küçülür ve soluklaşır — kaba bir "sinek bulutu"
//      yerine ince serpinti. Hiçbir nokta düşmez.
//   2. NUMARALI İŞARET bütçesi vardır (`WEAK_PIN_LIMIT`): yüzlerce sayı plakası
//      üst üste binerse harita okunmaz. Bütçeyi aşan zayıf nokta numarasız bir
//      IŞIKLA işaretlenir (haritada görünür, numarası listede kalır).

/** Zayıf kademe için çizilen NUMARALI işaret bütçesi (gizleme sınırı DEĞİL). */
export const WEAK_PIN_LIMIT = 24;

/** Zayıf nokta taban yarıçapı (m) ve taban saydamlığı — seyrek saha görünümü. */
export const WEAK_DOT_BASE_M = 0.3;
export const WEAK_DOT_BASE_OPACITY = 0.1;
/** Yoğun sahada inilen tabanlar (kadraj okunur kalsın). */
export const WEAK_DOT_MIN_M = 0.1;
export const WEAK_DOT_MIN_OPACITY = 0.05;
/** Kademelenmenin başladığı ve doyduğu zayıf nokta sayısı. */
export const WEAK_DOT_GRADUATE_FROM = WEAK_PIN_LIMIT;
export const WEAK_DOT_GRADUATE_TO = 240;

function mix(a, b, k) {
  return a + (b - a) * k;
}

/**
 * Zayıf (gürültü) noktasının ÖLÇÜLEN sayıya göre kademeli stili.
 *
 * Sayı arttıkça yarıçap/saydamlık taban değerden tabana iner; arada doğrusal.
 * Tek kaynak burasıdır — çizim (`unifiedAnalysis.drawStructures`) bu değerleri
 * okur, panele ya da ikinci bir modüle kopyalama.
 *
 * @param {number} count — çizilecek zayıf nokta sayısı
 * @returns {{count:number, radiusM:number, opacity:number}}
 */
export function weakDotStyle(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const span = WEAK_DOT_GRADUATE_TO - WEAK_DOT_GRADUATE_FROM;
  const k = span > 0 ? Math.min(1, Math.max(0, (n - WEAK_DOT_GRADUATE_FROM) / span)) : 0;
  return {
    count: n,
    radiusM: Number(mix(WEAK_DOT_BASE_M, WEAK_DOT_MIN_M, k).toFixed(3)),
    opacity: Number(mix(WEAK_DOT_BASE_OPACITY, WEAK_DOT_MIN_OPACITY, k).toFixed(3)),
  };
}

/**
 * İşaret listesini NUMARALI/NUMARASIZ olarak planla (sıra KORUNUR).
 *
 * Bütçe yalnız ZAYIF kademeye uygulanır: güçlü/orta satırlar operatörün sonuç
 * kümesidir, her koşulda numaralıdır. Bütçeyi aşan zayıf işaret `pinned:false`
 * olur — sahne onu numarasız ışıkla çizer, HİÇBİR işaret düşmez.
 *
 * @param {Array<{weak?:boolean}>} marks
 * @returns {{marks:Array, pinned:number, unnumbered:number}}
 */
export function markPlan(marks = []) {
  const list = Array.isArray(marks) ? marks : [];
  let weakBudget = WEAK_PIN_LIMIT;
  let pinned = 0;
  let unnumbered = 0;
  const planned = list.map((mark) => {
    const weak = mark?.weak === true;
    // Bütçe zayıf işaretler arasında LISTE SIRASINA göre harcanır.
    const isPinned = !weak || weakBudget > 0;
    if (weak && isPinned) weakBudget -= 1;
    if (isPinned) pinned += 1;
    else unnumbered += 1;
    return { ...mark, pinned: isPinned };
  });
  return { marks: planned, pinned, unnumbered };
}

/**
 * 3B haritada işaretlenen hedef özeti.
 *
 * Uydurma yok: yerleştirilemeyen hedef sayısı açıkça söylenir. Numaralı işaret
 * bütçesi devreye girdiyse sayıların yanında kaç zayıf noktanın NUMARASIZ
 * ışıkla çizildiği de yazılır (bütçe gizleme değildir: nokta yine haritada).
 *
 * @param {number} placed — işaretlenen (çizilen) hedef
 * @param {number} total — listedeki hedef
 * @param {{pinned?: number|null}} [options] — numaralı işaret sayısı;
 *   verilmezse hepsi numaralı sayılır (eski davranış)
 */
export function marksStatusText(placed, total, { pinned = null } = {}) {
  const p = Math.max(0, Math.floor(Number(placed) || 0));
  const t = Math.max(0, Math.floor(Number(total) || 0));
  const numbered = pinned === null ? p : Math.max(0, Math.min(p, Math.floor(Number(pinned) || 0)));
  if (t === 0 || p === 0) return "3B haritada işaretlenen hedef yok";
  if (p >= t && numbered >= p) return `3B haritada ${p} hedef işaretli (#1–#${p})`;
  const parts = [p >= t ? `3B haritada ${p} hedef işaretli` : `3B haritada ${p}/${t} hedef işaretli`];
  if (numbered < p) {
    const un = p - numbered;
    parts.push(numbered > 0 ? `${numbered} numaralı · ${un} zayıf nokta numarasız` : `${un} zayıf nokta numarasız (ışık)`);
  }
  if (t > p) parts.push(`${t - p} tanesi 3B'de çizilmiyor`);
  return parts.join(" · ");
}

// ── Sahne içi manyetik yüzey künyesi ─────────────────────────
//
// Neden: sahnede çizilen yüzeyin KAYNAĞI (ELIC görüntü grid'i mi, füzyon
// grid'i mi) ve ÖLÇEĞİ (kaynak ölçüsü → çerçeve) yalnız panelde yazılıydı;
// operatör 3B'ye bakarken hangi yüzeye baktığını okuyamıyordu. Etiket metni
// burada SAF üretilir (THREE/DOM yok, testli); `targetMarks.js` yalnız çizer.
// Ölçek iddiası `frameScale` yardımcılarından gelir — ikinci bir eşleme kuralı
// ya da tolerans yazma.

/** Sahne içi künyenin kaynak adları (panel/obje satırlarındaki dille aynı). */
export const SURFACE_SOURCE_LABELS = Object.freeze({
  elic: "ELIC görüntü grid'i",
  fusion: "füzyon grid'i",
  // Veri-yerlisi ızgara (cihaz akışı / CSV): 2D harita + 3B yüzey görüntü
  // olmadan da bu hücrelerden çizilir.
  data: "ölçüm verisi (cihaz/CSV)",
  // Aynı turda görüntü de yüklüyse: ELIC ızgarası veri ızgarasının çerçevesine
  // hizalanıp hücreler birleşir (`dataGrid.mergeImageIntoDataGrid`).
  "image-data": "görüntü + veri füzyonu",
});

/** Sahne içi künyenin başlığı — hangi yüzeye bakıldığını kendisi söyler. */
export const SURFACE_BADGE_TITLE = "Manyetik yüzey";

/** Ölçek oranını kısa yazar (×0.33 / ×2.5) — iki ondalık yeter. */
function formatScaleRatio(value) {
  return String(Math.round(Number(value) * 100) / 100);
}

/** "30 × 20 m" — ölçü ikilisi metni. */
function metrePairText(extent) {
  return `${formatMetreLabel(extent.widthM)} × ${formatMetreLabel(extent.lengthM)} m`;
}

/**
 * Yüzey ÖLÇEĞİ metni: kaynak ölçüsü → metraj çerçevesi.
 *
 * Ölçek verilmezse `frameScale.scaleToFrame`'den türetilir; ölçü ya da çerçeve
 * okunamıyorsa "ölçek bilinmiyor" denir ve sayı uydurulmaz. Kaynak ölçüsü
 * ELIC'te görüntü HARİTAsının plan ölçüsü, füzyonda VERİ sınırlarının
 * açıklığıdır — hangisi olduğunu metin söyler.
 *
 * @param {{source?:string, extent?:Object|null, frame?:Object|null, scaleX?:number, scaleZ?:number}} [surface]
 * @returns {string} örn. "harita 100 × 60 m → ölçek ×0.3 / ×0.5"
 */
export function surfaceScaleText({ source = null, extent = null, frame = null, scaleX = null, scaleZ = null } = {}) {
  const ext = readFrame(extent);
  // `Number(null)` 0 olur — yokluk "ölçek ×0" diye okunmamalı (boş değer NaN).
  const toScale = (value) => (value === null || value === undefined || value === "" ? Number.NaN : Number(value));
  let sx = toScale(scaleX);
  let sz = toScale(scaleZ);
  if (!Number.isFinite(sx) || !Number.isFinite(sz)) {
    const derived = scaleToFrame(ext, readFrame(frame));
    if (derived) {
      sx = derived.scaleX;
      sz = derived.scaleZ;
    }
  }
  const sourceWord = source === "fusion" || source === "data" ? "veri" : "harita";
  const extentText = ext ? `${sourceWord} ${metrePairText(ext)}` : "";
  if (!Number.isFinite(sx) || !Number.isFinite(sz)) {
    return [extentText, "ölçek bilinmiyor (kaynak ölçüsü okunamadı)"].filter(Boolean).join(" · ");
  }
  const scaleText = isUnityScale(sx, sz)
    ? "ölçek ×1"
    : `ölçek ×${formatScaleRatio(sx)} / ×${formatScaleRatio(sz)}`;
  return [extentText, scaleText].filter(Boolean).join(" → ");
}

/**
 * Sahne içi manyetik yüzey künyesi: kaynak · hücre · çerçeve · ölçek.
 *
 * Kaynak ya da çizilen hücre sayısı okunamıyorsa `null` döner — etiket
 * ÜRETİLMEZ ("yüzey var" iddiası yalnız gerçekten çizilen hücreyle verilir).
 *
 * ISI GÖRÜNÜMÜ AÇIKKEN bir satır daha eklenir: yüzeyin ÖLÇÜLEN destek aralığı
 * (`surface.heat.active` + `surface.heat.summary`). Renk o an desteği kodladığı
 * için plaka kendi ölçeğini söyler — operatör paneli okumadan "bu renk kaç
 * ölçüm?" sorusunu yanıtlar. Görünüm kapalıyken satır ÜRETİLMEZ (renk nT'yi
 * okutur); metin tek kaynaktan (`sourceMask.supportScaleText`) gelir.
 *
 * @param {{source?:string, filled?:number, extent?:Object|null, frame?:Object|null,
 *   scaleX?:number, scaleZ?:number, heat?:{active?:boolean, summary?:Object|null}}} [surface]
 * @returns {{title:string, lines:string[], source:string, filled:number,
 *   scaleText:string, heatText:string, ramp:{low:string, high:string}|null}|null}
 */
export function surfaceBadgeLines(surface = {}) {
  const sourceLabel = SURFACE_SOURCE_LABELS[surface?.source] || null;
  const filled = Math.floor(Number(surface?.filled));
  if (!sourceLabel || !Number.isFinite(filled) || filled <= 0) return null;
  const frame = readFrame(surface?.frame);
  const lines = [`🧲 ${SURFACE_BADGE_TITLE} · ${sourceLabel}`];
  lines.push([`${filled} hücre`, frame ? `çerçeve ${metrePairText(frame)}` : ""]
    .filter(Boolean)
    .join(" · "));
  const scaleText = surfaceScaleText({
    source: surface?.source,
    extent: surface?.extent,
    frame: surface?.frame,
    scaleX: surface?.scaleX,
    scaleZ: surface?.scaleZ,
  });
  if (scaleText) lines.push(scaleText);
  // Görünüm KAPALIYKEN satır yok: "ısı" iddiası yalnız renk desteği
  // kodlarken doğrudur (uydurma etiket üretme).
  const heatText = surface?.heat?.active ? `🔆 ısı: ${supportScaleText(surface.heat.summary)}` : "";
  if (heatText) lines.push(heatText);
  // RENK ANAHTARI UÇLARI: rampa çizilecekse iki uçtaki ÖLÇÜM değerleri
  // (az → çok) yazılır; ölçüm yoksa anahtar ÜRETİLMEZ (uydurma sayı yok).
  // Renkler çizimde rampın kendisinden (`gridRender.supportHeatColor`) gelir —
  // burada yalnız metin ve uç değerleri durur.
  const summary = surface?.heat?.summary || null;
  const max = Number(summary?.max) || 0;
  const ramp = heatText && max > 0
    ? { low: String(Number(summary?.min) || 0), high: String(max) }
    : null;
  return { title: lines[0], lines, source: surface.source, filled, scaleText, heatText, ramp };
}

/**
 * NOT: Çerçeve ↔ ELIC harita ölçeği uyarısı (`scaleMismatchNote`) 0.4.264'te
 * KALDIRILDI. Uyarının konusu — ELIC işaretlerinin hibrit cetvelinde
 * kayması — artık geçerli değil: ELIC görüntü dünyası HİBRİT sahnesinde
 * çizilmez (bkz. `ui/modules/rail.js`), çünkü kendi harita ölçeğinde
 * (GÖRÜNTÜ sekmesinin "Harita okuma scalası") çizilen bir dünyayı metraj
 * çerçevesindeki sahneye koymak devasa/uyuşmayan bir yüzey üretiyordu.
 * Satırlar hangi ölçekten geldiğini zaten `kaynak:` alanıyla söyler.
 */
