/**
 * liveSurface.js — EKRANIN sahibi: hangi nokta dilimi, hangi çerçeve ve hangi
 * ızgarayla 3B yüzeye iner (DOM'suz; kutu ve sahne DIŞARIDAN verilir).
 *
 * Neden ayrı: `liveScene` three.js gövdelerini kurar, `liveFeed` canlı turu
 * yönetir, `liveRecording` yüklenmiş kaydı taşır. "Ekranda ne var" (çizilen
 * çerçeve · kaynağı · hücreler · sayaç verisi · kadraj) bu üçünün kesişimidir;
 * iki yol da (CANLI + OYNATMA) AYNI çizimden geçer — çerçeve ve ızgara ikinci
 * bir yerde hesaplanmaz.
 *
 * Sözleşmeler:
 *  - Çerçeve ÇAĞIRANDAN gelir: CANLI yol ölçülen pencereler (`frameScale` →
 *    `liveFrameFromBounds`, kaynak `"measured"`), veri yokken operatörün
 *    çerçevesi (`"operator"`); OYNATMA kaydın planı (`"recording"`). Bu modül
 *    çerçeve SEÇMEZ, yalnız çizer ve kaynağını kutuya yazar.
 *  - Izgara `liveGridPlan` kafesinden gelir: **hücre boyu metre cinsinden
 *    SABİT** ve taban (origin) kafese çakılıdır; pencere büyüdüğünde çerçeve
 *    tam hücre adımlarıyla büyür. Eskiden çözünürlük her pencere büyümesinde
 *    yeniden çözülüyor, `buildDataGrid` de veriyi çerçeveye ortalıyordu:
 *    aynı yer her turda başka hücreye düşüyordu (ölçüldü: tespitler turdan
 *    tura p90 1,85–2,11 m kayıyordu).
 *  - Kadraj İLK dolan yüzeyde ve pencere BÜYÜDÜĞÜNDE YUMUŞAK bir uçuşla
 *    kurulur. Canlı pencere ölçülen sınıra TAM oturduğu için (`liveFrameFromBounds`)
 *    hemen her turda biraz büyür — ani tazeleme sahayı zıplatırdı, uçuş ise
 *    hedefe kare kare yaklaşır. Operatörün bakış açısı korunur, yalnız
 *    uzaklık/merkez değişir. Küçülmede kamera KIPIRDAMAZ (kural: `viewFit.boxExtendsOutside`
 *    mantığı). Uçuş TEK sahipte: `surface.flight`; yeni pencere gelirse ŞU
 *    ANKİ pozdan yeniden hedeflenir, temizlikte (`reflowSurface` /
 *    `cancelFramingGlide`) durdurulur. `refitSurface` (🎯) operatörün kendi
 *    isteğidir: ANİNDE kurar.
 *  - Sahne yoksa (görüntüleyici kurulmamış) kutu yine yazılır, çizim atlanır:
 *    sayaç satırı ölçülen hücreleri söyler, sahne kurulunca yüzey gelir.
 */

import { buildDataGrid, suggestDataGridRes } from "../hybrid/dataGrid.js";
import { planLiveGrid } from "./liveGridPlan.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { LOW_FIELD_RGB, lowFieldSummary } from "../hybrid/lowField.js";
import { noiseFloor } from "./noiseFloor.js";
import { applyFramingRange } from "../hybrid/viewFit.js";
import { applyLiveFraming, liveFraming, updateLiveScene } from "./liveScene.js";
import { lastMeasurementPoint } from "./liveStream.js";
import { directionForViewAngle } from "./liveViewAngle.js";
import { headingIndicator } from "./heading.js";
import { vectorEdgeSegments } from "../hybrid/vectorEdges.js";

/** Eşitlik payı: pencere ancak GERÇEKTEN büyüdüğünde kadraj tazelenir. */
const FRAME_GROWTH_EPS_M = 1e-6;
/** Yumuşak kadraj uçuşunun süresi (ms) — okunur bir geçiş, bekleme değil. */
const FRAMING_GLIDE_MS = 520;
/** Hedefe bu kadar yaklaşınca uçuş biter (m). */
const FRAMING_GLIDE_EPS_M = 0.01;

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/**
 * Uçuş eğrisi (smoothstep): yavaş başlar, ortada hızlanır, oturur.
 *
 * Seçim uçuşu (`labels.flyCameraTo`) hızlı başlayan ease-out kullanır; taramanın
 * ortasında kadraj hedefe yaklaşırken ilk karede sıçramaması için burada giriş
 * de yumuşak (ölçüldü: ease-out ilk karede mesafenin %9'unu alıyordu).
 */
function glideEase(u) {
  return u * u * (3 - 2 * u);
}

/**
 * Ekran kutusunun boş hâli — `source:null` = henüz yüzey çizilmedi.
 * @returns {{frame:object|null, source:string|null, gridRes:number, cells:Array,
 *   stats:object|null, framed:boolean, framedFrame:object|null,
 *   flight:object|null, lowField:object|null}}
 */
export function emptySurface() {
  return {
    frame: null,
    source: null,
    gridRes: 0,
    // Canlı kafes (hücre boyu · taban · kare çerçeve): `liveGridPlan`.
    gridPlan: null,
    cells: [],
    stats: null,
    framed: false,
    framedFrame: null,
    flight: null,
    // Son kadrajda sabit yön kullanılamadıysa / hedef doluluk tutturulamadıysa
    // ÖLÇÜLEN sebep (satır yazar).
    pinSkipped: null,
    fillShort: null,
    // ÖLÇÜLEN kadraj doluluğu (plan pozu); sabit yükselişte satır "dikey %42"yi
    // buradan yazar — sayı uydurulmaz, kadraj koşmadıysa `null`.
    fill: null,
    // ÖLÇÜLEN düşük alan özeti (eşik + mavi taranan hücre sayısı).
    lowField: null,
    // Durgunluk testi (gürültü tabanı) — yeni veri çizilince yazılır.
    noiseFloor: null,
    // Son ÇİZİLEN nokta listesi: 2B harita künyesini/okunu buradan okur —
    // oynatma durdurulduğunda künye kaydın sonunu, ok ise bırakılan kareyi
    // anlatmaz (tek ölçüm).
    points: [],
  };
}

/**
 * SAHNE İPUCU (`#placeholder`): "JPG / PNG yükle → çekim tipi seç → Analizi
 * Başlat" yazısı. Görüntü yolu bunu kendi gizler (`viewer/mesh.js` →
 * `buildMesh`); CANLI 3D yolu gizlemiyordu ve canlı veri varken yazı 3B
 * sahnenin üstünde kalıyordu (gerçek köprüde ölçüldü: 11 698 px² örtüşme).
 *
 * Kural: nokta VARSA gizle; nokta yoksa YALNIZ bu yol gizlediyse geri aç
 * (`data-live-hidden` işareti) — başka bir yolun gizlediği ipucu geri
 * getirilmez.
 *
 * @param {number} count çizilen nokta sayısı
 * @param {Document|null} [doc] test için enjekte edilebilir belge
 * @returns {"hidden"|"shown"|"untouched"|null}
 */
export function syncStagePlaceholder(count, doc = typeof document !== "undefined" ? document : null) {
  const el = doc && typeof doc.getElementById === "function" ? doc.getElementById("placeholder") : null;
  if (!el) return null;
  if (Number(count) > 0) {
    el.style.display = "none";
    if (el.dataset) el.dataset.liveHidden = "1";
    return "hidden";
  }
  if (el.dataset && el.dataset.liveHidden === "1") {
    el.style.display = "";
    delete el.dataset.liveHidden;
    return "shown";
  }
  return "untouched";
}

/**
 * Izgara çözünürlüğü ve kadraj yeniden çözülsün: sahne SIFIRDAN kuruluyor
 * (oynatma başlangıcı, sahnesi dışarıdan kaldırılmış canlı tur).
 */
export function reflowSurface(surface) {
  if (!surface) return;
  cancelFramingGlide(surface);
  surface.gridRes = 0;
  surface.gridPlan = null;
  surface.framed = false;
  surface.framedFrame = null;
  // Yeni kadraj kurulacak: eski "sabit yön kullanılamadı / hedef tutmadı"
  // sebepleri taşınmaz.
  surface.pinSkipped = null;
  surface.fillShort = null;
  surface.fill = null;
  // Düşük alan özeti ve gürültü tabanı da eski yüzeye aittir; yenisi çizilince
  // yazılır.
  surface.lowField = null;
  surface.noiseFloor = null;
}

/**
 * Çalışan kadraj uçuşunu durdur (kamera olduğu yerde kalır).
 *
 * Temizlik/sahne değişimi bunu ÇAĞIRMALI: arka planda koşan bir uçuş, kutusu
 * değiştirilmiş sahneye kamera taşımaya devam ederdi.
 * @returns {boolean} durdurulacak bir uçuş var mıydı
 */
export function cancelFramingGlide(surface) {
  if (!surface || !surface.flight) return false;
  surface.flight = null;
  return true;
}

/**
 * Kadrajı YUMUŞAK taşı: kare kare hedef poza yaklaş (ani zoom-out yok).
 *
 * Pencere bir daha büyürse uçuş ŞU ANKİ pozdan yeniden hedeflenir — sıfırdan
 * başlatmak kamerayı geri sıçratırdı. `far`/sis zarfı başlangıçta hedefin
 * ölçüsüne kurulur (uçuş sırasında içerik kırpılmasın).
 *
 * @returns {boolean} uçuş başlatıldı mı (rAF yoksa false → çağıran ANİNDE kurar)
 */
export function startFramingGlide(surface, framing, { stage = null, invalidate = null } = {}) {
  const camera = stage?.camera;
  const scene = stage?.scene;
  if (!surface || !camera?.position || !scene || !framing?.fitted || !framing.position) return false;
  if (typeof globalThis.requestAnimationFrame !== "function") return false;
  const controls = stage.controls || null;
  cancelFramingGlide(surface);
  applyFramingRange(scene, camera, framing);
  const flight = {
    camera,
    controls,
    invalidate,
    startedAt: nowMs(),
    from: {
      position: camera.position.clone(),
      target: (controls?.target || framing.center).clone(),
    },
    to: {
      position: framing.position.clone(),
      target: framing.center.clone(),
    },
  };
  surface.flight = flight;
  const step = (now) => {
    if (surface.flight !== flight) return; // iptal edildi (temizlik / 🎯 / yeniden hedef)
    const raw = (Number(now) - flight.startedAt) / FRAMING_GLIDE_MS;
    const u = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 1;
    const e = glideEase(u);
    camera.position.lerpVectors(flight.from.position, flight.to.position, e);
    if (controls?.target) controls.target.lerpVectors(flight.from.target, flight.to.target, e);
    controls?.update?.();
    camera.lookAt(controls?.target || flight.to.target);
    invalidate?.();
    const settled = u >= 1 || camera.position.distanceTo(flight.to.position) <= FRAMING_GLIDE_EPS_M;
    if (settled) {
      surface.flight = null;
      return;
    }
    globalThis.requestAnimationFrame(step);
  };
  globalThis.requestAnimationFrame(step);
  return true;
}

/**
 * Operatörün ŞU ANKİ bakış yönü (kamera − hedef) — kadraj tazelenirken korunur.
 *
 * Dışa açıktır: panel hangi kamera açısı ön ayarının ekranda olduğunu BUNUNLA
 * ölçer (`liveViewAngle.activeViewAngle`) — ikinci bir yön hesabı yazılmaz.
 */
export function viewDirectionOf(camera, controls) {
  const target = controls?.target;
  if (!camera?.position || !target) return null;
  const x = Number(camera.position.x) - Number(target.x);
  const y = Number(camera.position.y) - Number(target.y);
  const z = Number(camera.position.z) - Number(target.z);
  if (![x, y, z].every(Number.isFinite)) return null;
  if (Math.hypot(x, y, z) < 1e-6) return null;
  return { x, y, z };
}

/**
 * Son ölçüm noktasını HÜCRE uzayına çevir (sahnedeki "güncel konum" işareti).
 *
 * Yerleştirme tek kaynaktan (`buildDataGrid` → `stats.origin`) okunur: veri
 * çerçeve içinde 1 m = 1 m oranıyla ortalanır. Ölçümü metre sanıp hücre gibi
 * çarpan yol, işareti haritanın yüzlerce metre uzağına koyuyordu; kadraj da
 * içeriği o işarete göre kurduğu için harita küçücük kalıyordu.
 * @returns {{x:number,y:number}|null} hücre uzayı (0..1)
 */
function markCell(last, stats, frame) {
  const origin = stats?.origin;
  if (!last || !origin) return null;
  const x = (Number(last.x) - origin.x) / frame.widthM;
  const y = (Number(last.y) - origin.y) / frame.lengthM;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Pencere, kadrajın kurulduğu pencereden BÜYÜDÜ mü? (küçülme kadrajı oynatmaz) */
function windowGrew(frame, framedFrame) {
  if (!framedFrame) return true;
  return Number(frame.widthM) > Number(framedFrame.widthM) + FRAME_GROWTH_EPS_M
    || Number(frame.lengthM) > Number(framedFrame.lengthM) + FRAME_GROWTH_EPS_M;
}

/**
 * Nokta dilimini yüzeye indir: ızgara → sahne → sayaç verisi.
 *
 * @param {{surface:object|null, stage?:{scene?:object|null, camera?:object,
 *   controls?:object}|null, points?:Array, frame?:object|null, gridRes?:number,
 *   source?:string, liveFrame?:() => object, pinnedAzimuth?:object|null,
 *   viewAngle?:string|null, invalidate?:() => void}} input
 *   `frame` verilmezse `liveFrame()` okunur (operatörün çerçevesi — veri yokken).
 *   `pinnedAzimuth`: önceki yüklemede seçilmiş harita yönü (panel arayüz
 *   belleğinden okur) — kadraj kuralınin aynı yönde kalmasını sağlar.
 *   `viewAngle`: operatörün seçtiği kamera açısı (`liveViewAngle`); verilirse
 *   İLK kadrajın yükselişi ondan gelir (plan koşmaz, azimut korunur).
 * @returns {{frame:object|null, source:string|null, cells:Array,
 *   stats:object|null, reframed:boolean, planAzimuth:object|null,
 *   pinSkipped:object|null, fillShort:object|null}}
 *   — kutuya yazılanın aynısı (ölçüm için); `planAzimuth` bu turda planın
 *   SEÇTİĞİ yatay yön (saklanacak değer), plan koşmadıysa `null`; `pinSkipped`
 *   sabitlenmiş yön hedef doluluğu tutturamadıysa ölçülen sebep; `fillShort`
 *   hiçbir aday hedef doluluğa ulaşamadıysa ölçülen en dolu + hedef.
 */
export function drawSurface({
  surface,
  stage = null,
  points = [],
  frame = null,
  gridRes = 0,
  source = "operator",
  liveFrame = null,
  pinnedAzimuth = null,
  viewAngle = null,
  invalidate = null,
  noise = null,
  viewMode = null,
  probeOrientation = null,
  // RADAR HEDEF KİLİDİ: panel hedefe kilitliyse İÇERİK kadrajı KURULMAZ —
  // aksi hâlde her pencere büyümesinde kamera sahaya geri çekilip kilidi
  // bozardı. Kilidi kurmak/taşımak tek kaynakta (`liveRadarFocus` + panel).
  focusLocked = false,
  // Anket kutusu (metre, {minX,minY,maxX,maxY}) — yalnız çizilir; veri süzmesi
  // çağıran tarafta (`deviceMeterPoints`) yapılır. Yoksa `null`.
  box = null,
  // Anket köşeleri ([{index,x,y}] metre) — sahnede "1"–"4" etiketi çizilir.
  corners = null,
} = {}) {
  const empty = {
    frame: null,
    source: null,
    cells: [],
    stats: null,
    reframed: false,
    planAzimuth: null,
    pinSkipped: null,
    fillShort: null,
    // Ölçülen kadraj doluluğu (`viewFill`): plan koşmadıysa `null`.
    fill: null,
    lowField: null,
    // Durgunluk testi (gürültü tabanı): sahne yoksa da kutu yazılır.
    noise: null,
    facing: null,
    viewMode: null,
    probeOrientation: null,
  };
  if (!surface) return empty;
  const list = Array.isArray(points) ? points : [];
  // Sahne ipucu: canlı nokta varken 3B'nin üstünde kalmasın.
  syncStagePlaceholder(list.length);
  const resolvedFrame = frame
    ? normaliseFrame(frame)
    : (typeof liveFrame === "function" ? normaliseFrame(liveFrame()) : normaliseFrame(null));
  // Satırın okuyacağı TEK gerçek: bu turda hangi çerçeve çizildi ve nereden geldi.
  // IZGARA KAFESİ (`liveGridPlan`): taban ve HÜCRE BOYU metre cinsinden
  // turdan tura SABİT. Eskiden çözünürlük her pencere büyümesinde sıfırlanıp
  // sıklıktan yeniden ölçülüyor, `buildDataGrid` de veriyi çerçeveye
  // ortalıyordu — aynı yer her turda başka hücreye düşüyordu. Kural YALNIZ
  // canlı ölçülen yola uygulanır: oynatma kaydın planını, veri yokken
  // operatör çerçevesi eski (ortalanan) davranışı korur.
  const measuredPath = String(source || "operator") === "measured";
  const plan = measuredPath
    ? planLiveGrid({
      frame: resolvedFrame,
      points: list,
      previous: surface.gridPlan ?? null,
      gridRes: Number(gridRes) > 0 ? Number(gridRes) : 0,
      // Noktalar çerçevenin 0…w yerel uzayında: taban 0 olmalı, ilk hücre
      // merkezi haritayı kaydırmasın (3B/2B/radar aynı merkez).
      originAtZero: true,
    })
    : null;
  const drawnFrame = plan?.frame ?? resolvedFrame;
  surface.gridPlan = plan;
  surface.frame = drawnFrame;
  surface.source = String(source || "operator");
  // Kafes planı yoksa (oynatma / operatör) ESKİ davranış: çözünürlük yalnız
  // ilk çizimde çözülür, sonraki kareler onu korur.
  surface.gridRes = plan?.gridRes
    ?? (surface.gridRes > 0
      ? surface.gridRes
      : (Number(gridRes) > 0 ? Number(gridRes) : suggestDataGridRes({ points: list, frame: drawnFrame })));
  const windowChanged = !surface.framed || windowGrew(drawnFrame, surface.framedFrame);
  // Noktalar çizildiği gibi kullanılır. SEVİYELEME (geçişleri ortak tabana
  // oturtma) sahiplerinde yapılır: kayıtta bir kez (`liveRecording` →
  // `levelOffsets.levelPoints`), canlıda ARTIMLI (`liveFeed` →
  // `levelOffsets.createLiveLeveler`); burada her karede yeniden çözülseydi
  // sınırlar kayar ve harita oynatma boyunca renk değiştirirdi.
  const grid = buildDataGrid({
    points: list,
    frame: drawnFrame,
    gridRes: surface.gridRes,
    origin: plan?.origin ?? null,
  });
  surface.cells = grid.cells;
  surface.stats = grid.stats;
  // BOŞLUK KENARI = bx/by/bz vektörünün komşu hücreler arası değişimi.
  // Düşük |B| değeri boşluk sayılmaz; vektör yoksa kenar üretilmez.
  const vectorEdges = vectorEdgeSegments(grid.cells, { gridRes: grid.gridRes, frame: drawnFrame });
  // Bağlı kenar grupları (`vectorEdges.gaps`) = boşluk adayları; metre boyutu çerçeveden.
  surface.vectorEdges = vectorEdges;
  // ÖLÇÜLEN DÜŞÜK ALAN: eşik tek kaynaktan (`lowField`, düşük tohumlamasının
  // sağlam ölçeği) gelir; yüzey bu eşiğin altındaki hücreleri mavi tarar.
  // Nesne iddiası DEĞİLDİR — liste/3B gövde üretmez, yalnız alanı gösterir.
  surface.lowField = lowFieldSummary(grid.cells);
  // DURGUNLUK TESTİ: aynı konumda tekrarlanan okumaların yayılımı (cihaz +
  // ortam gürültüsü). Kayıtta/canlıda zaman damgası yok — konum tekrarından
  // okunur (`noiseFloor`); satır sebebi/ölçüyü oradan yazar.
  // Cihazın gürültüsü SEVİYELEMEDEN önce ölçülür: düzeltme haritanın tabanını
  // kaydırır, cihazın yayılımını değil. Canlı tur HAM ölçümü geçerse o okunur
  // (ölçüldü: seviyelenmiş listeden 10,3 → 14,1 nT'ye şişiyordu).
  surface.noiseFloor = noise || noiseFloor(list);
  // YÖN OKU = GERÇEK BAŞ (yönelim): yerçekimi + manyetik üçlüden eğim telafili
  // baş. Karar TEK yerde `ui/live/heading`te; kanıt (pusula alanı, yerçekimi
  // referansı, tekrarlanabilirlik) ÖLÇÜLÜR ve yoksa ok çizilmez. Burada eşik/açı
  // formülü YOK; 3B iğne ve 2B ok aynı `facing.ok` bayrağını okur.
  const lastPoint = lastMeasurementPoint(list);
  const facing = headingIndicator(list, {
    referenceM: Math.max(drawnFrame.widthM, drawnFrame.lengthM),
  });
  // ÇİZİLEN liste kutuda KALIR: iğnenin açısı bu listenin son noktasından
  // doğduğu için 2B harita künyesini de aynı listenin sonundan yazar. Aksi
  // hâlde oynatma yarıda durdurulunca künye kaydın son noktasını, ok bırakılan
  // karenin açısını gösteriyordu (ölçüldü: 0.4.417 kurulu pakette `x 9.9 ·
  // y 3.1` yazarken ok 28°, doğrusu 17°).
  surface.points = list;
  // İğne yüzey kutusunda KALIR: 3B sahne, 3B kart notu ve 2B harita AYNI
  // ölçümü okur (üç yerde yeniden hesaplanmaz).
  const scene = stage?.scene;
  if (!scene) {
    // Sahne yokken de kutu tazelenir: 2B harita iğneyi buradan okur.
    surface.facing = facing;
    return {
      frame: drawnFrame,
      source: surface.source,
      cells: grid.cells,
      stats: grid.stats,
      reframed: false,
      planAzimuth: null,
      pinSkipped: surface.pinSkipped || null,
      fillShort: surface.fillShort || null,
      fill: surface.fill || null,
      lowField: surface.lowField,
      noiseFloor: surface.noiseFloor,
      facing,
    };
  }
  updateLiveScene(scene, {
    cells: grid.cells,
    frame: drawnFrame,
    gridRes: grid.gridRes || surface.gridRes,
    lastCell: markCell(lastPoint, grid.stats, drawnFrame),
    lowThreshold: surface.lowField?.threshold ?? null,
    lowColor: LOW_FIELD_RGB,
    edgeSegments: vectorEdges.segments,
    vectorGaps: vectorEdges.gaps,
    facing,
    viewMode: viewMode || surface.viewMode || undefined,
    probeOrientation,
    box,
    corners,
    origin: grid.stats?.origin ?? null,
  });
  // Kadraj: yüzey ilk dolduğunda ve pencere BÜYÜDÜĞÜNDE, her zaman YUMUŞAK
  // (kamera hedef poza kare kare yaklaşır). Bakış yönü korunur ki operatörün
  // döndürdüğü sahne her yeni alanda baştan kurulmasın.
  let reframed = false;
  let planAzimuth = null;
  const shouldFrame = grid.cells.length > 0 && windowChanged && !focusLocked;
  if (shouldFrame) {
    // İLK kadrajın YÖNÜ içerikten türetilir (yükseliş + azimut → `liveFraming`
    // plan kuralı); sonraki tazelemeler operatörün (artık var olan) yönünü korur.
    // Operatör bir AÇI seçtiyse ilk kadrajın yükselişi ondan gelir ve plan
    // koşmaz — azimut kameranın şu anki yatay yönünden okunur (harita dönmez).
    const current = viewDirectionOf(stage.camera, stage.controls);
    const chosen = surface.framed ? null : directionForViewAngle(current, viewAngle);
    const direction = chosen || (surface.framed ? current : null);
    const framing = liveFraming(scene, stage.camera, direction, { pinnedAzimuth });
    planAzimuth = direction ? null : (framing.azimuth || null);
    // Sabitlenmiş yön hedefi tutturamadıysa SEBEP ekranda kalır (kamera döndüyse
    // sebebi yazılır); tuttuysa/denenmediyse `null`.
    surface.pinSkipped = framing?.planPin || null;
    // Hiçbir aday hedef doluluğa ulaşamadıysa (ör. dar tuval) en dolu bakış
    // seçilir — bant kalır, sebebi ve ÖLÇÜLEN doluluk satıra yazılır.
    surface.fillShort = framing?.planFillShort || null;
    // ÖLÇÜLEN doluluk her durumda saklanır: sabit yükselişte (yan görünüm)
    // hedef doluluk ölçüt değildir, satır bu sayıyı "dikey %42" diye yazar.
    surface.fill = framing?.planFill || null;
    // rAF yoksa (tarayıcı dışı koşum) uçuş kurulamaz → kadraj ANİNDE kurulur.
    reframed = startFramingGlide(surface, framing, { stage, invalidate })
      || applyLiveFraming(scene, stage.camera, stage.controls, framing);
    surface.framed = true;
    surface.framedFrame = { widthM: drawnFrame.widthM, lengthM: drawnFrame.lengthM };
  }
  invalidate?.();
  surface.facing = facing;
  return {
    frame: drawnFrame,
    source: surface.source,
    cells: grid.cells,
    stats: grid.stats,
    reframed,
    planAzimuth,
    pinSkipped: surface.pinSkipped || null,
    fillShort: surface.fillShort || null,
    fill: surface.fill || null,
    lowField: surface.lowField,
    noiseFloor: surface.noiseFloor,
    facing,
  };
}

/**
 * Kadrajı yeniden kur (🎯 düğmesi). Sahne yoksa hiçbir şey yapılmaz.
 *
 * Sabit yön kullanılmaz (operatörün baktığı yön korunur): varsa bekleyen
 * "sabit tutulamadı" sebebi TEMİZLENİR — satır yeni pozun sebebini yazmasın.
 *
 * @param {{surface:object|null, stage?:object|null, invalidate?:Function|null,
 *   viewAngle?:string|null}} [input] — `viewAngle` verilirse yükseliş o ön
 *   ayardan gelir (yatay yön korunur); verilmezse operatörün yönü AYNEN kalır.
 * @returns {boolean} kadraj kuruldu mu
 */
export function refitSurface({ surface, stage = null, invalidate = null, viewAngle = null } = {}) {
  const scene = stage?.scene;
  if (!surface || !scene) return false;
  // 🎯 operatörün kendi isteğidir: koşan uçuş varsa durur, kadraj ANİNDE kurulur.
  cancelFramingGlide(surface);
  const current = viewDirectionOf(stage.camera, stage.controls);
  // Açı seçildiyse yükseliş ondan; bilinmeyen kimlikte yön değişmez (plan da
  // koşmaz — 🎯 düğmesi haritayı kendiliğinden döndürmez).
  const direction = directionForViewAngle(current, viewAngle) || current;
  const fitted = applyLiveFraming(
    scene,
    stage.camera,
    stage.controls,
    liveFraming(scene, stage.camera, direction),
  );
  surface.framed = true;
  surface.framedFrame = surface.frame
    ? { widthM: surface.frame.widthM, lengthM: surface.frame.lengthM }
    : null;
  // Bu kadraj operatörün yönünden kuruldu (sabit denenmedi): eski "sabit yön
  // tutulamadı / hedef tutmadı" sebepleri artık bu pozun açıklaması DEĞİL.
  surface.pinSkipped = null;
  surface.fillShort = null;
  // ÖLÇÜLEN DOLULUK KORUNUR (`surface.fill`): otomatik kadraj her turda
  // çalıştığı için burayı `null`a çekmek satırdaki " · dikey %N" teşhisini
  // siliyordu (operatör isteği: "doluluk teşhisi silinmesin"). Değer SON
  // ÖLÇÜLEN kadraj doluluğudur; yeni pozu ölçen bir sayı İDDİA EDİLMEZ.
  invalidate?.();
  return fitted;
}
