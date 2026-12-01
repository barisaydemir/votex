/**
 * viewFit.js — HİBRİT 3B sahnesini ÇİZİLEN İÇERİĞE göre çerçeveleme (kadraj).
 *
 * Neden: kamera eskiden yalnız PLAN çerçevesine göre kuruluyordu
 * (`unifiedAnalysis.setupCamera`: uzaklık = max(en, boy) × 2, bakış hedefi
 * `(0, −derinlik/4, 0)`). Oysa HİBRİT sahnesinin çizdiği içerik plan
 * çerçevesinden DIŞARI taşar:
 *   · cetvel tik yazıları + ölçek çubuğu +1.6 m'ye kadar yükselir,
 *   · sahne içi manyetik yüzey künyesi yakın kenarın DIŞINDA durur
 *     (`targetMarks.buildSurfaceBadge`),
 *   · derinlik cetveli tabana (−derinlik) iner.
 * Ölçüldü (başsız projeksiyon, 640×480): 10 × 10 m çerçevede künye kadrajın sol
 * kenarından taşıyor (NDC x −1.23…−0.48), 2 × 2 m çerçevede cetvel çerçevesinin
 * 17 sprite'ından 14'ü kadraj dışında kalıyordu; 30 × 30 m'de hepsi içerideydi.
 * Yani küçük çerçevede (a) sabit metre yükseklikleri plan çerçevesine göre dev
 * kalıyor, (b) `aspect` hiç hesaba katılmıyordu (dar görünümde içerik yatayda
 * taşar, geniş görünümde gereksiz uzaklaşır).
 *
 * Sözleşme:
 *   - Mesafe KÖŞELERDEN hesaplanır (`fitDistanceForBox`): kutuyu çevreleyen küre
 *     her zaman daha uzak kalır ve sahneyi gereksiz küçültürdü. Dikey ve yatay
 *     yarı açı ayrı okunur — kadrajın dar/uzun olması artık ölçüye girer.
 *   - İçerik YOKSA kamera kıpırdamaz (`fitted:false`); uydurma kadraj kurulmaz
 *     ("bu görünümde çizilen katman yok" durumu panelde söylenir).
 *   - Bakış YÖNÜ sabittir (mevcut izometrik bakış); fit yalnız içeriği ve
 *     uzaklığı kurar. Operatörün kendi döndürme/zoom hareketi analiz ve dünya
 *     değişimi dışında EZİLMEZ.
 *   - `far` içeriği kapsayacak kadar uzatılır: kendi içeriğini kırpan bir kadraj
 *     bozuktur (500 m'lik varsayılan `far` büyük çerçevede içeriği kesiyordu).
 *   - SİS zarfı da kadrajdan türetilir (`fogRangeForFit`/`applyFogRange`): sahnenin
 *     global sisi (`scene.js` → `Fog(0x080c10, 45, 160)`) arazi görünümü için
 *     kurulmuştu; kadraj büyüdükçe kamera sisin ARKASINA geçiyor ve harita tek
 *     renge dönüyordu (ölçüldü, sis faktörü = (d−45)/115: 60 m çerçeve %31 ·
 *     100 m %100 · 500 m %100; ELIC dünyasında da 109 m haritada %86). Kadraj
 *     kuran bu fonksiyon zarfı içeriğe göre kurar (içerik MUAF, sis ötesinde
 *     çalışır), temizlik `resetFogRange` ile varsayılana döner. Sis İKİNCİ bir
 *     çerçeveleme kuralı DEĞİLDİR.
 *   - Künye bir BILLBOARD'dır; kutu içindeki eksen hizalı ayak izi gerçek
 *     ekran izinden büyüktür, yani fit künye için de güvenli tarafta kalır
 *     (kadraj dışına taşmadığı `ui/hybrid/__tests__/surfaceBadgeFraming.test.js`
 *     ile başsız render + projeksiyonla doğrulanır).
 */

import * as THREE from "three";
import { normaliseHybridWorld, worldOfLayer } from "../app/worldLayers.js";

/** Sabit izometrik bakış yönü (birim vektör olarak normalize edilir). */
export const VIEW_DIRECTION = Object.freeze({ x: 0.6, y: 0.4, z: 0.5 });

/**
 * Güvenlik payı: içerik kadraja tam DAYANMASIN.
 *
 * Köşe hesabı kutu köşelerini içeri alır; sprite'lar kameraya döndüğü için
 * billboard köşesi kutunun köşe sınırının biraz ötesine geçebilir (ölçüldü:
 * köşe sınırı 0.926 NDC iken künye köşesi 0.963). %12 pay en kötü durumda
 * ~0.93 NDC bırakır — kadraj kenarında kırpılma olmaz.
 */
export const FIT_MARGIN = 1.12;
/** Çok küçük sahneye kamerayı yapıştırma sınırı (m). */
export const FIT_MIN_DISTANCE_M = 6;

/**
 * Sis zarfı — sahnenin GLOBAL sisinin varsayılanı (ui/viewer/scene.js).
 *
 * Arazi/görüntü dünyası için anlamlı (uzaklık hissi); ölçüm çerçevesi için
 * değil: kadraj içeriğe göre kurulunca kamera sisin arkasına geçebiliyor.
 */
export const DEFAULT_FOG_NEAR_M = 45;
export const DEFAULT_FOG_FAR_M = 160;
/**
 * Sis bandının en küçük genişliği (near → far) — bugünkü varsayılan zarfın
 * genişliğiyle aynı; küçük sahnede görünüm değişmez.
 */
export const FOG_BAND_MIN_M = DEFAULT_FOG_FAR_M - DEFAULT_FOG_NEAR_M;

const _dir = new THREE.Vector3();
const _center = new THREE.Vector3();
const _corner = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3();
const _spritePos = new THREE.Vector3();
const _envelope = new THREE.Vector3();

/** Yön vektörü (sayı/vektör/eksik girdi güvenli). */
function viewDirection(direction) {
  const d = direction && typeof direction === "object" ? direction : VIEW_DIRECTION;
  _dir.set(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0);
  if (_dir.lengthSq() < 1e-9) _dir.set(VIEW_DIRECTION.x, VIEW_DIRECTION.y, VIEW_DIRECTION.z);
  return _dir.normalize();
}

/**
 * Kamera eksen takımı: z ekseni kameradan ÇIKAR (three kamerası −z'e bakar).
 * Modül içi geçici vektörleri döndürür — çağıran anında kullanır.
 */
function cameraBasis(direction) {
  _zAxis.copy(viewDirection(direction));
  _right.crossVectors(_worldUp, _zAxis);
  if (_right.lengthSq() < 1e-9) _right.set(1, 0, 0);
  _right.normalize();
  _up.crossVectors(_zAxis, _right).normalize();
  return { zAxis: _zAxis, right: _right, up: _up };
}

/**
 * Sprite'ın BILLBOARD ayak izini kutuya ekle.
 *
 * Sprite'lar kameraya döner: eksen hizalı sınır kutusu (geometri kutusu ×
 * ölçek) ekrandaki izi kaçırır — künye plakası ve cetvel etiketleri fit
 * sonrası kadraj kenarına taşabiliyordu (ölçüldü: 30 × 30 m'de NDC x 0.96).
 * En büyük sapma eksen başına |sağ| · genişlik/2 + |yukarı| · yükseklik/2'dir.
 */
function expandByBillboard(box, sprite, right, up) {
  sprite.getWorldPosition(_spritePos);
  const hw = Math.abs(Number(sprite.scale?.x) || 0) / 2;
  const hh = Math.abs(Number(sprite.scale?.y) || 0) / 2;
  const hx = Math.abs(right.x) * hw + Math.abs(up.x) * hh;
  const hy = Math.abs(right.y) * hw + Math.abs(up.y) * hh;
  const hz = Math.abs(right.z) * hw + Math.abs(up.z) * hh;
  box.expandByPoint(_envelope.set(_spritePos.x - hx, _spritePos.y - hy, _spritePos.z - hz));
  box.expandByPoint(_envelope.set(_spritePos.x + hx, _spritePos.y + hy, _spritePos.z + hz));
}

/**
 * Kutuyu, verilen yönde duran bir kameranın kadrajına sığdıran mesafe (m).
 *
 * Kamera `center + direction × d` konumundadır ve `center`e bakar; dikey yarı
 * açı `fovDeg/2`, yatay yarı açı `atan(tan(dikey/2) × aspect)`. Her köşe için
 * gereken en küçük `d` hesaplanır ve en büyüğü seçilir — kutu DIŞBÜKEY
 * olduğundan bütün köşeler kadraj içindeyse kutunun tamamı içeridedir.
 *
 * @param {THREE.Box3} box
 * @param {{direction?:Object, fovDeg?:number, aspect?:number, margin?:number,
 *   minDist?:number, near?:number}} [options]
 * @returns {number} kameranın kutu merkezinden uzaklığı (m)
 */
export function fitDistanceForBoxes(boxes, {
  center = null,
  direction = VIEW_DIRECTION,
  fovDeg = 45,
  aspect = 1.5,
  margin = FIT_MARGIN,
  minDist = FIT_MIN_DISTANCE_M,
  near = 0.1,
} = {}) {
  const floor = Number(minDist);
  const safeFloor = Number.isFinite(floor) && floor > 0 ? floor : FIT_MIN_DISTANCE_M;
  const list = (Array.isArray(boxes) ? boxes : [boxes])
    .filter((b) => b && typeof b.isEmpty === "function" && !b.isEmpty());
  if (list.length === 0) return safeFloor;
  const fov = Number(fovDeg);
  const halfV = Math.tan(((Number.isFinite(fov) && fov > 0 ? fov : 45) * Math.PI) / 180 / 2);
  const asp = Number(aspect);
  const halfH = halfV * (Number.isFinite(asp) && asp > 0 ? asp : 1.5);
  const pay = Number(margin);
  const safeMargin = Number.isFinite(pay) && pay >= 1 ? pay : FIT_MARGIN;
  const nearPlane = Number(near);
  const safeNear = Number.isFinite(nearPlane) && nearPlane > 0 ? nearPlane : 0.1;

  // Hedef: verilmezse kutuların birleşiminin merkezi (kamera oraya bakar).
  if (center && Number.isFinite(Number(center.x))) _center.copy(center);
  else {
    const union = new THREE.Box3();
    for (const box of list) union.union(box);
    union.getCenter(_center);
  }
  cameraBasis(direction);

  // Önce KÖŞELERİN geometrik gereği, sonra pay, en son taban: `margin` taban
  // mesafeyi büyütmemeli (küçük sahne ayrıca uzaklaşmasın).
  let distance = 0;
  for (const box of list) {
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          _corner.set(x, y, z).sub(_center);
          // Kamera yönünde önde olan köşe daha uzağa iter (o·dir).
          const along = _corner.dot(_zAxis);
          const need = Math.max(
            safeNear,
            Math.abs(_corner.dot(_right)) / halfH,
            Math.abs(_corner.dot(_up)) / halfV,
          );
          distance = Math.max(distance, along + need);
        }
      }
    }
  }
  return Math.max(safeFloor, distance * safeMargin);
}

/**
 * Kutuyu, verilen yönde duran bir kameranın kadrajına sığdıran mesafe (m).
 *
 * Tek kutuluk kısayol — kural `fitDistanceForBoxes`ta durur (parça listesi de
 * aynı formülü okur; ikinci bir kadraj matematiği yazma).
 *
 * @param {THREE.Box3} box
 * @param {Object} [options] — `fitDistanceForBoxes` seçenekleri
 * @returns {number}
 */
export function fitDistanceForBox(box, options = {}) {
  const floor = Number(options?.minDist);
  const safeFloor = Number.isFinite(floor) && floor > 0 ? floor : FIT_MIN_DISTANCE_M;
  if (!box || typeof box.isEmpty !== "function" || box.isEmpty()) return safeFloor;
  return fitDistanceForBoxes([box], options);
}

/* --------------------------------------------------------------- plan kadrajı */

/**
 * Dikey doluluk HEDEFİ: harita ekran yüksekliğinin en az bu kadarını doldurur.
 * Ölçü `projectedFill` → içeriğin izdüşüm kutusu / ekran (0.75 = %75).
 */
export const PLAN_TARGET_FILL = 0.75;
/**
 * En YATIK bakış (derece): bundan yatığında düz bir harita ekrana oturmaz.
 * Taban, taramanın alt sınırıdır — hedefe ulaşmak için gereken açı bunun
 * altındaysa yine bu açı kullanılır (3B kabartı okunur kalsın).
 */
export const PLAN_MIN_ELEVATION_DEG = 32;
/**
 * En DİK bakış: 89° (tam üstten). Tam 90°'de kamera eksenleri tanımsızdır
 * (`lookAt` ile `up` paralel kalır, dünya yönü kaybolur) — ölçülen doluluk ile
 * gerçek projeksiyon ayrışır; 89° pratikte aynı doluluğu verir ve ölçülebilir.
 * Hedefe burada da ulaşılamıyorsa geometri/aspect elvermiyordur — uydurma açı
 * yok, en dolusu seçilir.
 */
export const PLAN_MAX_ELEVATION_DEG = 89;
/** Yükseliş taramasının adımı (derece) — 1° ölçülebilir bir çözünürlük. */
export const PLAN_ELEVATION_STEP_DEG = 1;

/**
 * Azimut (yatay yön) + yükselişten birim bakış yönü (hedeften kameraya).
 *
 * Azimut korunur (uygulamanın varsayılan yerleşimi), YÜKSELİŞ değişir: düz bir
 * harita yatık bakışta ekrana geniş bir bant olarak düşer, dikleştikçe dikeyde
 * doldurur. `azimuth` yalnızca yatay bileşenin yönüdür (uzunluk önemsiz).
 *
 * @param {{x?:number, z?:number}} [azimuth]
 * @param {number} [elevationDeg] — 0 = ufuk, 90 = tam üstten
 * @returns {{x:number, y:number, z:number}} birim vektör
 */
export function elevationDirection(azimuth = VIEW_DIRECTION, elevationDeg = 60) {
  const ax = Number(azimuth?.x) || 0;
  const az = Number(azimuth?.z) || 0;
  const horizontal = Math.hypot(ax, az);
  const ux = horizontal > 1e-9 ? ax / horizontal : 1;
  const uz = horizontal > 1e-9 ? az / horizontal : 0;
  const wanted = Number(elevationDeg);
  const deg = Math.min(90, Math.max(0, Number.isFinite(wanted) ? wanted : 60));
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  return { x: ux * cos, y: Math.sin(rad), z: uz * cos };
}

/**
 * Kameranın gördüğü içeriğin EKRAN doluluğu (ölçüm — kadraj kararı değil).
 *
 * Verilen poz için köşeler three'nin perspektif projeksiyonuyla NDC'ye vurulur
 * (`x = sağ·köşe / (derinlik · yatay yarı açı)`); dönen değer izdüşüm kutusunun
 * ekrana oranıdır (genişlik/yükseklik, 0..1). Kamera düzleminin gerisinde köşe
 * varsa ölçüm YAPILMAZ (`null`) — uydurma doluluk yazılmaz.
 *
 * @param {THREE.Box3[]|THREE.Box3} boxes
 * @param {{center?:Object|null, direction?:Object, distance?:number,
 *   fovDeg?:number, aspect?:number}} [options]
 * @returns {{width:number, height:number}|null}
 */
export function projectedFill(boxes, {
  center = null,
  direction = VIEW_DIRECTION,
  distance = 0,
  fovDeg = 45,
  aspect = 1.5,
} = {}) {
  const list = (Array.isArray(boxes) ? boxes : [boxes])
    .filter((b) => b && typeof b.isEmpty === "function" && !b.isEmpty());
  const dist = Number(distance);
  if (list.length === 0 || !Number.isFinite(dist) || dist <= 0) return null;
  const fov = Number(fovDeg);
  const halfV = Math.tan(((Number.isFinite(fov) && fov > 0 ? fov : 45) * Math.PI) / 180 / 2);
  const asp = Number(aspect);
  const halfH = halfV * (Number.isFinite(asp) && asp > 0 ? asp : 1.5);
  if (center && Number.isFinite(Number(center.x))) _center.copy(center);
  else {
    const union = new THREE.Box3();
    for (const box of list) union.union(box);
    union.getCenter(_center);
  }
  cameraBasis(direction);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const box of list) {
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          _corner.set(x, y, z).sub(_center);
          const depth = dist - _corner.dot(_zAxis);
          if (!(depth > 1e-6)) return null;
          const ndcX = _corner.dot(_right) / (depth * halfH);
          const ndcY = _corner.dot(_up) / (depth * halfV);
          if (ndcX < minX) minX = ndcX;
          if (ndcX > maxX) maxX = ndcX;
          if (ndcY < minY) minY = ndcY;
          if (ndcY > maxY) maxY = ndcY;
        }
      }
    }
  }
  // NDC aralığı −1..1'dir: oran = genişlik / 2.
  return { width: (maxX - minX) / 2, height: (maxY - minY) / 2 };
}

/**
 * Tek bir azimutta yükseliş taraması: hedefi TUTAN EN YATIK açı (yoksa en dolu).
 *
 * @returns {{direction:{x,y,z}, azimuth:{x:number,z:number}, distance:number,
 *   elevationDeg:number, fill:{width:number,height:number}, reached:boolean}}
 */
function scanElevation({
  boxes, center, fovDeg, aspect, margin, minDist, azimuth, lo, hi, step, target,
}) {
  const candidates = [];
  for (let deg = lo; deg <= hi + 1e-9; deg += step) candidates.push(Math.min(hi, deg));
  if (candidates.length === 0 || candidates[candidates.length - 1] < hi) candidates.push(hi);

  let best = null;
  for (const elevationDeg of candidates) {
    const direction = elevationDirection(azimuth, elevationDeg);
    const distance = fitDistanceForBoxes(boxes, {
      center, direction, fovDeg, aspect, margin, minDist,
    });
    const fill = projectedFill(boxes, { center, direction, distance, fovDeg, aspect });
    if (!fill) continue;
    if (fill.height >= target) {
      return { direction, azimuth, distance, elevationDeg, fill, reached: true };
    }
    if (!best || fill.height > best.fill.height) {
      best = { direction, azimuth, distance, elevationDeg, fill, reached: false };
    }
  }
  return best;
}

/**
 * Plan kadrajının BAKIŞ YÖNÜNÜ ve mesafesini seç: YÜKSELİŞİ ve AZİMUTU içerik +
 * ekran oranından türet (sabit derece yazma).
 *
 * İki kural:
 *  1. **Yükseliş**: hedef dikey doluluğu (`targetFill`) tutan EN YATIK açı
 *     (32°–89°, 1°'lik tarama) — harita ekrana oturur, 3B kabartı okunur kalır.
 *  2. **Azimut**: adaylar tek tek denenir (`azimuths`); hedefi tutanlar arasından
 *     YATAY doluluğu EN BÜYÜK olan seçilir (yan bantları azaltır). Eşitlikte
 *     listenin İLKİ (varsayılan yön) kazanır — harita kendiliğinden dönmez.
 *     Aynı tuvalde kare bir haritada köşegen bakış (45°) ile eksene hizalı bakış
 *     arasındaki fark ölçüldü: eksene hizalı yatayda +12 puan, mesafe −%29
 *     (dönen kare köşegeni kutuyu 1,41 kat şişiriyordu).
 *  3. **Sabitlenmiş yön (`pinnedAzimuth`)**: daha önce seçilmiş bir yön verilirse
 *     ve hedefi tutuyorsa o yön KULLANILIR (başka aday yatayda daha dolu olsa
 *     bile) — kayıtlar arasında harita dönmesin. Yalnız hedefi tutamadığında
 *     seçim serbest kalır: yön sabitliği, "hedefi tut" kuralının önüne geçmez.
 *
 * Hiçbir aday hedefe ulaşamıyorsa (ör. çok dar/uzun tuval, çok ince harita) EN
 * DOLU dikey açı seçilir ve `reached:false` döner — ölçülemeyen bir hedef
 * "tutuldu" diye sunulmaz.
 *
 * Mesafe ve doluluk AYNI formüllerden okunur (`fitDistanceForBoxes` ·
 * `projectedFill`): ikinci bir kadraj matematiği yok.
 *
 * @param {{boxes:THREE.Box3[], center?:Object|null, fovDeg?:number, aspect?:number,
 *   margin?:number, minDist?:number, azimuth?:Object, azimuths?:Object[],
 *   pinnedAzimuth?:Object|null, minElevationDeg?:number,
 *   maxElevationDeg?:number, stepDeg?:number, targetFill?:number,
 *   elevationDeg?:number|null}} params
 *   `azimuth` = varsayılan/tek yön; `azimuths` verilirse aday listesi olarak
 *   okunur (ilk aday eşitlikte kazanır); `pinnedAzimuth` hedefi tutuyorsa
 *   doğrudan o yön kullanılır.
 *   `elevationDeg` verilirse yükseliş TARANMAZ: plan yalnız AZİMUTU seçer ve
 *   kamera o açıda kalır (operatörün "yan görünüm" kararı). Bu kipte %75 hedefi
 *   ÖLÇÜT DEĞİLDİR (o açıda ulaşılamaz): sabitlenmiş yön AYNEN korunur (harita
 *   dönmez), doluluk ölçülüp geri yazılır — "hedef altı" iddiası kurulmaz.
 * @returns {{direction:{x:number,y:number,z:number}, azimuth:{x:number,z:number}|null,
 *   distance:number, elevationDeg:number,
 *   fill:{width:number,height:number}|null, reached:boolean, pinned:boolean,
 *   fixedElevation:boolean,
 *   pinSkipped:{azimuth:{x:number,z:number}, elevationDeg:number|null,
 *   fill:{width:number,height:number}|null, targetFill:number,
 *   bestFill?:{width:number,height:number}}|null,
 *   reason:string|null}}
 *   `pinSkipped` YALNIZ serbest yükselişte, sabit bir yön verilip de o yön hedef
 *   doluluğu tutturamadığında doludur (ölçülen doluluk + hedef): satır "neden yön
 *   değişti"yi buradan yazar. Sabit yükselişte pin hiç düşürülmez (null).
 *   `fixedElevation` = yükseliş sabit istendi; hedef doluluk bir ölçüt değildir.
 */
export function planDirectionFor({
  boxes = [],
  center = null,
  fovDeg = 45,
  aspect = 1.5,
  margin = FIT_MARGIN,
  minDist = FIT_MIN_DISTANCE_M,
  azimuth = VIEW_DIRECTION,
  azimuths = null,
  pinnedAzimuth = null,
  minElevationDeg = PLAN_MIN_ELEVATION_DEG,
  maxElevationDeg = PLAN_MAX_ELEVATION_DEG,
  stepDeg = PLAN_ELEVATION_STEP_DEG,
  targetFill = PLAN_TARGET_FILL,
  elevationDeg = null,
} = {}) {
  const list = (Array.isArray(boxes) ? boxes : [boxes])
    .filter((b) => b && typeof b.isEmpty === "function" && !b.isEmpty());
  const floorRaw = Number(minDist);
  const floor = Number.isFinite(floorRaw) && floorRaw > 0 ? floorRaw : FIT_MIN_DISTANCE_M;
  const clampDeg = (value, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(PLAN_MAX_ELEVATION_DEG, Math.max(0, n));
  };
  // SABİT YÜKSELİŞ: tarama tek açıya iner (operatörün "yan görünüm" kararı).
  // `Number(null) === 0` tuzağı: yokluk 0° demek DEĞİLDİR (o zaman her kadraj
  // ufuk çizgisinde kurulurdu) — yoksa tarama normal aralıkta koşar.
  const fixedRaw = elevationDeg === null || elevationDeg === undefined || elevationDeg === ""
    ? Number.NaN
    : Number(elevationDeg);
  const fixedElevation = Number.isFinite(fixedRaw);
  const lo = fixedElevation
    ? Math.min(PLAN_MAX_ELEVATION_DEG, Math.max(0, fixedRaw))
    : clampDeg(minElevationDeg, PLAN_MIN_ELEVATION_DEG);
  const hi = fixedElevation
    ? lo
    : Math.max(lo, clampDeg(maxElevationDeg, PLAN_MAX_ELEVATION_DEG));
  const stepRaw = Number(stepDeg);
  const step = Number.isFinite(stepRaw) && stepRaw > 0 ? stepRaw : PLAN_ELEVATION_STEP_DEG;
  const wanted = Number(targetFill);
  const target = Math.min(1, Math.max(0, Number.isFinite(wanted) ? wanted : PLAN_TARGET_FILL));
  if (list.length === 0) {
    return {
      direction: elevationDirection(azimuth, hi),
      azimuth: null,
      distance: floor,
      elevationDeg: hi,
      fill: null,
      reached: false,
      pinned: false,
      fixedElevation,
      pinSkipped: null,
      targetFill: target,
      reason: "kadraj kuracak içerik yok",
    };
  }
  // SABİTLENMİŞ yön önce denenir: hedefi tutuyorsa seçim yapılmaz (harita
  // kayıtlar arasında dönmesin). Tutamıyorsa aşağıdaki seçime düşer ve NEDEN
  // düştüğü `pinSkipped`te taşınır ("harita kendiliğinden döndü" sessiz kalmasın).
  // SABİT YÜKSELİŞTE pin yarışa girmez: yön bağlayıcıdır, karar aşağıda verilir.
  let pinSkipped = null;
  const pinnedX = Number(pinnedAzimuth?.x);
  const pinnedZ = Number(pinnedAzimuth?.z);
  const hasPin = Number.isFinite(pinnedX) && Number.isFinite(pinnedZ) && Math.hypot(pinnedX, pinnedZ) > 1e-9;
  let pinnedScan = null;
  if (hasPin) {
    pinnedScan = scanElevation({
      boxes: list,
      center,
      fovDeg,
      aspect,
      margin,
      minDist: floor,
      azimuth: { x: pinnedX, z: pinnedZ },
      lo,
      hi,
      step,
      target,
    });
    if (!fixedElevation && pinnedScan?.reached) {
      return {
        ...pinnedScan, pinned: true, fixedElevation: false, pinSkipped: null, targetFill: target, reason: null,
      };
    }
  }

  // Aday yönler: `azimuths` verilirse liste (ilk = varsayılan/eşitlik kazananı),
  // yoksa tek `azimuth` — tek adaylı çağrı eskisiyle BİREBİR aynı sonucu verir.
  const azimuthList = Array.isArray(azimuths) && azimuths.length > 0 ? azimuths : [azimuth];
  const bases = azimuthList
    .filter((a) => a && Number.isFinite(Number(a.x)) && Number.isFinite(Number(a.z)))
    .map((a) => ({ x: Number(a.x), z: Number(a.z) }));
  if (bases.length === 0) bases.push({ x: VIEW_DIRECTION.x, z: VIEW_DIRECTION.z });

  let bestReached = null;
  let bestFallback = null;
  for (const base of bases) {
    const scan = scanElevation({
      boxes: list, center, fovDeg, aspect, margin, minDist: floor,
      azimuth: base, lo, hi, step, target,
    });
    if (!scan) continue;
    if (scan.reached) {
      // Yan bantları azaltan kazanan: yatay doluluk (eşitlikte İLK aday kalır).
      if (!bestReached || scan.fill.width > bestReached.fill.width + 1e-9) bestReached = scan;
    } else if (fixedElevation) {
      // SABİT YÜKSELİŞTE hedef tutmaz; kazanan YATAY doluluktur (yan görünümde
      // dikey doluluk açıdan gelir, yönün onu değiştirmesi beklenmez).
      if (!bestFallback || scan.fill.width > bestFallback.fill.width + 1e-9) bestFallback = scan;
    } else if (!bestFallback || scan.fill.height > bestFallback.fill.height + 1e-9) {
      bestFallback = scan;
    }
  }
  const chosen = bestReached || bestFallback;
  if (!chosen) {
    return {
      direction: elevationDirection(azimuth, hi),
      azimuth: null,
      distance: floor,
      elevationDeg: hi,
      fill: null,
      reached: false,
      pinned: false,
      fixedElevation,
      pinSkipped,
      targetFill: target,
      reason: "doluluk ölçülemedi",
    };
  }
  // SABİT YÜKSELİŞ: dönme dikey doluluğu düzeltemez (açı sabit), bu yüzden
  // sabitlenmiş yön AYNEN kullanılır — yön sabitliği bu kipte bağlayıcıdır.
  // Doluluk yine ÖLÇÜLÜR (`fill`): `reached` hedefin tutmadığını söyler ama
  // "hedef altı" iddiası yazılmaz (hedef bu kipte ölçüt değil).
  if (fixedElevation && pinnedScan) {
    return {
      ...pinnedScan, pinned: true, fixedElevation: true, pinSkipped: null, targetFill: target, reason: null,
    };
  }
  if (!fixedElevation && pinnedScan) {
    // Hedefi tutturamadı: sebep KORUNUR (kadraj satırı yazar), seçim serbest kalır.
    pinSkipped = {
      azimuth: { x: pinnedX, z: pinnedZ },
      elevationDeg: pinnedScan.elevationDeg,
      fill: pinnedScan.fill,
      targetFill: target,
    };
  }
  return {
    ...chosen, pinned: false, fixedElevation, pinSkipped, targetFill: target, reason: null,
  };
}

/**
 * Kadraj mesafesinden SİS zarfını türet.
 *
 * Sis faktörü `(d − near) / (far − near)`dir. Kural: **çizilen içerik sisten
 * MUAF kalır** — `near` içeriğin en uzak köşesine (kamera uzaklığı + yarı
 * köşegen) kurulur, `far` onun ötesine taşınır. Böylece ölçüm çerçevesi sisin
 * arkasına düşmez; sis yalnız içeriğin ötesindeki boşlukta çalışır (atmosferik
 * derinlik kaybolmaz, harita tek renge dönmez). Küçük sahnede varsayılan
 * görünüm KORUNUR: `near`/`far` bugünkü 45/160'ın altına inmez.
 *
 * @param {number} distance — kameranın içerik merkezinden uzaklığı (m)
 * @param {number} [contentLength] — içeriğin köşegen uzunluğu (m)
 * @returns {{near:number, far:number}}
 */
export function fogRangeForFit(distance, contentLength = 0) {
  const d = Number(distance);
  const len = Number(contentLength);
  const safeD = Number.isFinite(d) && d > 0 ? d : 0;
  const safeLen = Number.isFinite(len) && len > 0 ? len : 0;
  const near = Math.max(DEFAULT_FOG_NEAR_M, safeD + safeLen / 2);
  const band = Math.max(FOG_BAND_MIN_M, safeLen);
  return { near, far: near + band };
}

/** Sis zarfını sahneye uygula (sis yoksa sessizce geçer — uydurma zarf yok). */
export function applyFogRange(fog, distance, contentLength = 0) {
  if (!fog || typeof fog !== "object") return null;
  const { near, far } = fogRangeForFit(distance, contentLength);
  fog.near = near;
  fog.far = far;
  return { near, far };
}

/** Sis zarfını sahnenin varsayılanına döndür (HİBRİT sahnesi kaldırılınca). */
export function resetFogRange(fog) {
  if (!fog || typeof fog !== "object") return null;
  fog.near = DEFAULT_FOG_NEAR_M;
  fog.far = DEFAULT_FOG_FAR_M;
  return { near: DEFAULT_FOG_NEAR_M, far: DEFAULT_FOG_FAR_M };
}

/**
 * Seçili dünyanın ÇİZİLEN içeriğinin sınır kutusu (görünmeyen dallar atlanır).
 *
 * Katman etiketi `votexLayer` grup kökündedir (ör. `unifiedScene`, `hybridMarks`);
 * kutuyu grup kökünden büyütmek çocukları (cetvel, künye, işaretler) de kapsar.
 *
 * Sprite'lar (cetvel etiketleri, sahne içi künye, pinler) kameraya döndüğü
 * için tek başına `expandByObject` yetmez: billboard ayak izi de eklenir.
 *
 * `userData.fitExclude` işaretli (KAMERAYA BAĞLI) plakalar kadraj girdisi
 * DEĞİLDİR: konumları kameradan türetilir (ör. `targetMarks` derinlik hizası
 * künyesi), yani kutuyu büyütmeleri kamera → plaka → kutu → kamera döngüsü
 * kurar ve operatörün zoom/çeyrek ayarını boşa ezerdi. Dünya konumlu her şey
 * (cetvel, yüzey künyesi, işaretler) içerikte KALIR; bayrak yalnız kamera
 * çerçevesinde yerleşen yaprak sprite'lar içindir.
 *
 * @param {THREE.Object3D} root — sahne
 * @param {string} world — "hybrid" | "csv" | "elic"
 * @param {Object} [direction] — kadraj yönü (billboard izini bu yöne göre kurar)
 * @returns {THREE.Box3} boş kutu → çizilen içerik yok
 */
/**
 * Seçili dünyanın çizilen içeriği: birleşim kutusu + PARÇA kutuları.
 *
 * Neden parça: birleşim kutusu düz bir haritayı da kapsayan bir KUTU olur ve
 * köşeleri BOŞ UZAYDIR (ör. 12,39 × 1,32 × 14,67 m canlı yüzeyde alt köşe
 * y = −1,1 m, yani haritanın 1,1 m ALTI). O boş köşeleri "içerik" sayan kadraj
 * kamerayı gereksiz uzağa itiyordu (ölçüldü: harita 513 × 363 px tuvalde
 * %69 × %60'ını dolduruyordu). Parça kutuları her çizilen nesnenin KENDİ dünya
 * kutusudur (düz zemin → düz kutu), böylece uydurma köşe kalmaz.
 *
 * @param {THREE.Object3D} root — sahne
 * @param {string} world — "hybrid" | "csv" | "elic"
 * @param {Object} [direction] — kadraj yönü (billboard izini bu yöne göre kurar)
 * @returns {{box:THREE.Box3, parts:THREE.Box3[]}} `box` boş → çizilen içerik yok
 */
export function contentPartsForWorld(root, world, direction = VIEW_DIRECTION, { parts: wantParts = true } = {}) {
  const box = new THREE.Box3();
  const parts = [];
  if (!root) return { box, parts };
  const target = normaliseHybridWorld(world);
  const { right, up } = cameraBasis(direction);
  const layerRoots = [];
  root.traverse((obj) => {
    if (!obj.visible) return;
    if (obj.userData?.fitExclude) return;
    if (worldOfLayer(obj.userData?.votexLayer) !== target) return;
    layerRoots.push(obj);
    box.expandByObject(obj);
    if (obj.isSprite) expandByBillboard(box, obj, right, up);
  });
  if (!wantParts) return { box, parts };
  // Parçalar: katmanın ALTINDAKİ yapraklar (mesh/çizgi/nokta/sprite) — katman
  // etiketi grup kökündedir, çocuklar onu taşımaz. Gizli ata varsa yaprak
  // kadraja girmez (`contentBoxForWorld`in "yalnız görünür" kuralı).
  const isLeaf = (obj) => !!(obj.isMesh || obj.isLine || obj.isLineSegments
    || obj.isPoints || obj.isSprite);
  // TEK KEZ: katman etiketi hem grupta hem çocukta olabiliyor; aynı yaprak iki
  // kez toplanırsa "kadraj dışı: N" iki katı söyler (ölçüldü: tek aykırı = 2).
  const collected = new Set();
  const collectLeaf = (leaf) => {
    if (!isLeaf(leaf)) return;
    if (collected.has(leaf)) return;
    collected.add(leaf);
    const part = new THREE.Box3();
    if (leaf.isSprite) expandByBillboard(part, leaf, right, up);
    else part.setFromObject(leaf);
    if (!part.isEmpty()) parts.push(part);
  };
  for (const layerRoot of layerRoots) {
    if (isLeaf(layerRoot)) {
      collectLeaf(layerRoot);
      continue;
    }
    layerRoot.traverse((obj) => {
      if (obj !== layerRoot && !obj.visible) return;
      if (obj.userData?.fitExclude) return;
      collectLeaf(obj);
    });
  }
  return { box, parts };
}

/**
 * AYKIRI PARÇA EŞİĞİ (`selectFitBoxes`) — VERİDEN türetildi, sabit değil.
 *
 * Kural: parça merkezinin İÇERİK KUTUSU MERKEZİNE uzaklığı, dağılımın **p95**
 * değerinin `OUTLIER_P95_FACTOR` katından büyükse parça aykırıdır.
 *
 * Neden p95 (medyan değil): medyan, parçaların yoğunluğuna göre kayar (küçük bir
 * küme medyanı merkeze çeker, gerçek yüzey köşeleri "aykırı" görünür). p95
 * dağılımın kuyruğunu temsil eder ve tek bir aykırıdan etkilenmez.
 *
 * Ölçüm (3 gerçek kayıt, 408–1 877 parça): max/p95 = **1,87 · 1,76 · 1,79**;
 * seçilen 2,5 en kötü gerçek oranın %34 üstünde → gerçek saha kırpılmıyor.
 * Sentetik tek aykırı (60 m) oranı 3,1–3,7'ye çıkar → süzgeç yakalar.
 */
export const OUTLIER_P95_FACTOR = 2.5;
/** Aynı anda kırpılabilecek parça payı (gerçek kayıtlarda süzgeç 0 parça kırptı; tavan yalnız
 * "kitlesel kırpma"yı engeller: her şey dağınıksa süzgeç kapanır). */
export const OUTLIER_MAX_SHARE = 0.05;

/** İki kutunun birleşimi (boş liste → boş kutu). */
function unionBoxes(boxes) {
  const out = new THREE.Box3();
  for (const box of boxes) if (box && !box.isEmpty()) out.union(box);
  return out;
}

/** p95 (en yakın sıra): dağılımın kuyruğu, tek aykırıdan etkilenmez. */
function percentile95(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor(0.95 * (sorted.length - 1)));
  return sorted[index];
}

/**
 * Kadraja ALINACAK parçaları seç: ana küme kalır, uzak aykırılar ayrılır.
 *
 * Neden: fit "tüm parçalar sığsın" diyor; kadrajdan 60 m uzakta tek bir yanlış
 * tespit kamerayı 52 → 96 m'ye itip haritayı yarısından küçük gösteriyordu
 * (ölçüldü: 3 kayıt, tek aykırı parça). Aykırı parça SİLİNMEZ: kadraj dışında
 * kalır ve arayüz "kadraj dışı: N" der.
 *
 * @param {THREE.Box3[]} boxes — parça kutuları
 * @returns {{fit:THREE.Box3[], outliers:THREE.Box3[]}} süzgeç kapalıysa
 *   `fit` girdinin aynısı, `outliers` boş
 */
export function selectFitBoxes(boxes, { factor = OUTLIER_P95_FACTOR, maxShare = OUTLIER_MAX_SHARE } = {}) {
  const list = (Array.isArray(boxes) ? boxes : []).filter((b) => b && !b.isEmpty());
  // 3'ten az parçada dağılım yok: süzgeç kapalı (uydurma aykırı yok).
  if (list.length < 3) return { fit: list, outliers: [] };
  const centers = list.map((b) => b.getCenter(new THREE.Vector3()));
  // ANKRAJ = MEDYAN MERKEZ: birleşim kutusunun merkezi tek aykırıyla kayar ve
  // aykırıyı gizler (ölçüldü: 60 m parça ankrajı 28 m'ye çekip p95'i şişirdi).
  const medianOf = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const anchor = {
    x: medianOf(centers.map((c) => c.x)),
    y: medianOf(centers.map((c) => c.y)),
    z: medianOf(centers.map((c) => c.z)),
  };
  const distances = centers.map((c) => Math.hypot(c.x - anchor.x, c.y - anchor.y, c.z - anchor.z));
  const tail = percentile95(distances);
  if (!(tail > 1e-6)) return { fit: list, outliers: [] };
  const k = Number(factor) > 1 ? Number(factor) : OUTLIER_P95_FACTOR;
  const limit = tail * k;
  const isOutlier = distances.map((d) => d > limit);
  const outliers = list.filter((_, index) => isOutlier[index]);
  const fit = list.filter((_, index) => !isOutlier[index]);
  // Kitle kırpma yok: aykırı payı tavanda ya da çekirdek çok küçükse süzgeç kapanır.
  if (outliers.length === 0 || fit.length < 3) return { fit: list, outliers: [] };
  const share = outliers.length / list.length;
  const cap = Number(maxShare) > 0 ? Number(maxShare) : OUTLIER_MAX_SHARE;
  if (share > cap) return { fit: list, outliers: [] };
  return { fit, outliers };
}

/**
 * Seçili dünyanın çizilen içeriğinin sınır kutusu (görünmeyen dallar atlanır).
 *
 * @param {THREE.Object3D} root — sahne
 * @param {string} world — "hybrid" | "csv" | "elic"
 * @param {Object} [direction] — kadraj yönü (billboard izini bu yöne göre kurar)
 * @returns {THREE.Box3} boş kutu → çizilen içerik yok
 */
export function contentBoxForWorld(root, world, direction = VIEW_DIRECTION) {
  // Parça kutuları YALNIZ isteyene (`perPart`) hesaplanır: çoğu çağrı yalnız
  // birleşim kutusunu ister.
  return contentPartsForWorld(root, world, direction, { parts: false }).box;
}

/**
 * Yeni içerik kutusu eskisinin DIŞINA taşıyor mu?
 *
 * Katman aç/kapa çizilen içeriği değiştirir (`contentBoxForWorld` yalnız
 * GÖRÜNÜR nesneleri sayar) ama kamera her seferinde oynatılmaz: tazeleme
 * kararı bu karşılaştırmaya bağlanır — operatörün zoom/çeyrek ayarı yalnız
 * yeni içerik eski kadraja sığmadığında ezilir.
 *
 * @param {THREE.Box3} inner — yeni (güncel) içerik kutusu
 * @param {THREE.Box3} outer — son kadrajın kutusu
 * @param {number} [toleranceM] — sayılan pay (m); altındaki taşma yok sayılır
 * @returns {boolean} boş yeni kutu → false (kıpırdatacak içerik yok);
 *   ölçülemeyen/kurulmamış eski kutu → true (kadraj yoksa kurulmalı)
 */
export function boxExtendsOutside(inner, outer, toleranceM = 0) {
  if (!inner || typeof inner.isEmpty !== "function" || inner.isEmpty()) return false;
  if (!outer || typeof outer.isEmpty !== "function" || outer.isEmpty()) return true;
  const tolRaw = Number(toleranceM);
  const tol = Number.isFinite(tolRaw) && tolRaw > 0 ? tolRaw : 0;
  return (
    inner.min.x < outer.min.x - tol || inner.max.x > outer.max.x + tol
    || inner.min.y < outer.min.y - tol || inner.max.y > outer.max.y + tol
    || inner.min.z < outer.min.z - tol || inner.max.z > outer.max.z + tol
  );
}

/**
 * Seçili dünyanın çizilen içeriğine göre kadrajı HESAPLA (kameraya dokunmaz).
 *
 * Tek kural: kadrajın nereye kurulacağını bu fonksiyon söyler; ANİNDE uygulama
 * (`frameHybridContent`), yumuşak uçuş (`liveSurface`) ve yalnız ölçüm yapan
 * testler aynı hesabı okur — ikinci bir kadraj formülü yazılmaz.
 *
 * `perPart:true` mesafeyi birleşim kutusu yerine ÇİZİLEN PARÇALARIN kendi
 * köşelerinden kurar ve aynı `fitDistanceForBoxes` formülünü kullanır (canlı
 * harita düz bir yüzey: birleşim kutusunun boş köşeleri kadrajı büyütüyordu).
 * Merkez/boyut yine birleşimden gelir — kamera aynı noktaya bakar.
 *
 * `plan` verilirse BAKIŞ YÖNÜ de içerikten türetilir (`planDirectionFor`):
 * yükseliş sabit değil, tuvalin en/boy oranına ve haritanın ölçülmüş
 * izdüşümüne göre seçilir. Operatörün yönü verildiğinde `plan` KULLANILMAZ
 * (çağrı `plan:null` geçer) — operatörün baktığı açı ezilmez.
 *
 * @returns {{fitted:boolean, center:THREE.Vector3|null, size:THREE.Vector3|null,
 *   distance:number, span:number, position:THREE.Vector3|null, reason:string|null,
 *   direction:{x:number,y:number,z:number}|null,
 *   elevationDeg:number|null, fill:{width:number,height:number}|null,
 *   planReached:boolean, planPinned:boolean, planPin:object|null,
 *   planFillShort:{fill:object|null, targetFill:number|null}|null}}
 *   `position` = hedef kamera konumu (yön korunarak); `fitted:false` iken null.
 *   `elevationDeg`/`fill` YALNIZ plan kadrajında doludur (ölçülen gerçek).
 */
export function contentFraming({
  camera = null,
  root = null,
  world,
  direction = VIEW_DIRECTION,
  margin = FIT_MARGIN,
  minDist = FIT_MIN_DISTANCE_M,
  perPart = false,
  // AYKIRI SÜZGECİ: yalnız istenen yolda (canlı kadraj). Aykırı parça kadraj
  // dışında kalır, sayısı `outliers` ile çağırana bildirilir.
  trimOutliers = false,
  plan = null,
} = {}) {
  const empty = { fitted: false, center: null, size: null, distance: 0, span: 0, position: null, outliers: 0 };
  if (!camera || !root) return { ...empty, reason: "kamera/sahne yok" };
  // Billboard ayak izi için SEED yön: plan varsa ilk aday (varsayılan) azimut.
  const planSeed = plan
    ? (Array.isArray(plan.azimuths) && plan.azimuths.length > 0 ? plan.azimuths[0] : plan.azimuth)
    : null;
  const { box, parts } = contentPartsForWorld(
    root,
    world,
    direction || (plan ? elevationDirection(planSeed, PLAN_MIN_ELEVATION_DEG) : VIEW_DIRECTION),
    { parts: perPart || !!plan },
  );
  if (box.isEmpty()) return { ...empty, reason: "bu görünümde çizilen katman yok" };
  // AYKIRI SÜZGECİ: uzak tek parça kadrajı itmesin (yalnız istenen yolda).
  const candidateBoxes = perPart && parts.length > 0 ? parts : [box];
  const selection = trimOutliers ? selectFitBoxes(candidateBoxes) : { fit: candidateBoxes, outliers: [] };
  const fitBoxes = selection.fit;
  // Kırpma olduysa merkez/ölçü de KADRAJA GİREN kümeden: birleşim kutusu aykırıyı
  // taşısaydı kamera haritanın değil boşluğun ortasına bakardı.
  const frameBox = selection.outliers.length > 0 ? unionBoxes(fitBoxes) : box;
  if (frameBox.isEmpty()) return { ...empty, reason: "içerik sınırı okunamadı" };
  const center = frameBox.getCenter(new THREE.Vector3());
  const size = frameBox.getSize(new THREE.Vector3());
  if (!Number.isFinite(center.x) || !Number.isFinite(center.y) || !Number.isFinite(center.z)) {
    return { ...empty, reason: "içerik sınırı okunamadı" };
  }
  const span = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(span) || span <= 0) return { ...empty, reason: "içerik sınırı okunamadı" };
  const planned = plan
    ? planDirectionFor({
      boxes: fitBoxes,
      center,
      fovDeg: camera.fov,
      aspect: camera.aspect,
      margin,
      minDist,
      ...plan,
    })
    : null;
  const resolvedDirection = planned ? planned.direction : (direction || VIEW_DIRECTION);
  const distance = planned
    ? planned.distance
    : fitDistanceForBoxes(fitBoxes, {
      center,
      direction: resolvedDirection,
      fovDeg: camera.fov,
      aspect: camera.aspect,
      margin,
      minDist,
    });
  const position = center.clone().addScaledVector(viewDirection(resolvedDirection), distance);
  return {
    fitted: true,
    center,
    size,
    distance,
    span,
    position,
    reason: null,
    // KADRAJA GİREN kutu (aykırı süzgeci kırptıysa daralmış hâli): "son kadrajın
    // kutusu" kaydı ve büyüme karşılaştırması bunu okur.
    fitBox: frameBox,
    // Kadraj dışında bırakılan parça sayısı (arayüz "kadraj dışı: N" der).
    outliers: selection.outliers.length,
    direction: planned ? planned.direction : null,
    azimuth: planned ? planned.azimuth : null,
    elevationDeg: planned ? planned.elevationDeg : null,
    fill: planned ? planned.fill : null,
    planReached: planned ? planned.reached : false,
    planPinned: planned ? !!planned.pinned : false,
    // ÖLÇÜLEN doluluk her durumda taşınır (sabit yükselişte kadraj satırı
    // "dikey %42"yi buradan yazar; sayı uydurulmaz).
    planFill: planned ? (planned.fill || null) : null,
    // Sabit yükseliş istendiyse ("yan görünüm") hedef doluluk bir ölçüt
    // DEĞİLDİR — o açıda %75'e ulaşılamaz, bu yüzden "hedef tutmadı" yazılmaz.
    planFixedElevation: planned ? !!planned.fixedElevation : false,
    // Hiçbir aday hedef doluluğa ulaşamadıysa ÖLÇÜLEN en dolu ve hedef
    // (kadraj satırı "bant neden kaldı"yı bundan yazar); ulaştıysa null.
    // SABİT YÜKSELİŞTE hedef bir ölçüt DEĞİLDİR (o açıda %75 tanım gereği
    // tutmaz): sebep alanı boş kalır, ölçülen doluluk `planFill`/`fill`te
    // taşınır ve satır yalnız sayıyı yazar — kalıcı "hedef altı" alarmı yok.
    planFillShort: planned && !planned.reached && !planned.fixedElevation
      ? { fill: planned.fill, targetFill: planned.targetFill ?? null, elevationDeg: planned.elevationDeg }
      : null,
    // Sabit yön hedefi tutturamadıysa ölçülen sebep (kadraj satırı yazar);
    // yoksa null — "yön değişti" iddiası yalnız ölçüldüğünde yazılır.
    planPin: planned ? (planned.pinSkipped || null) : null,
  };
}

/**
 * Kadrajın KAMERA ZARFI: `far` ve sis.
 *
 * Kendi içeriğini kırpan kadraj bozuktur. `far` yalnız UZATILIR — geri kısmak
 * başka görünümlerin (aynı kamera) kırpma payını sessizce değiştirirdi. Sis
 * zarfı kadraja bağlanır: yoksa 60 m üstü çerçevelerde kamera sisin arkasına
 * geçer ve çizilen harita tek renge dönerdi (temizlik `resetFogRange`).
 *
 * Yumuşak uçuşta da ÇAĞRILIR: hedefe varmadan önce zarf hedefin ölçüsüne
 * kurulmazsa uçuş sırasında içerik kırpılır.
 */
export function applyFramingRange(root, camera, framing) {
  if (!camera || !framing?.fitted) return;
  const contentLength = framing.size ? framing.size.length() : 0;
  const needed = framing.distance + contentLength;
  if (Number.isFinite(needed) && needed > camera.far) camera.far = needed * 1.1;
  applyFogRange(root?.fog, framing.distance, contentLength);
  camera.updateProjectionMatrix();
}

/**
 * HİBRİT sahnesini seçili dünyanın çizilen içeriğine göre çerçevele (ANİNDE).
 *
 * @param {{camera: import("three").PerspectiveCamera|null, controls?: Object|null,
 *   root: import("three").Object3D|null, world: string, direction?: Object,
 *   margin?: number, minDist?: number}} params
 * @returns {{fitted:boolean, center:THREE.Vector3|null, size:THREE.Vector3|null,
 *   distance:number, span:number, position:THREE.Vector3|null,
 *   reason:string|null}} — `fitted:false` iken kamera/controls DEĞİŞTİRİLMEZ.
 */
export function frameHybridContent({
  camera = null,
  controls = null,
  root = null,
  world,
  direction = VIEW_DIRECTION,
  margin = FIT_MARGIN,
  minDist = FIT_MIN_DISTANCE_M,
} = {}) {
  const framing = contentFraming({ camera, root, world, direction, margin, minDist });
  if (!framing.fitted) return framing;
  camera.position.copy(framing.position);
  if (controls?.target) controls.target.copy(framing.center);
  camera.lookAt(framing.center);
  applyFramingRange(root, camera, framing);
  camera.updateMatrixWorld();
  return framing;
}
