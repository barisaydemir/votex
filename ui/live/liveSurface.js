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
 *  - SONRADAN çizilen içerik (tespit gövdeleri, sonda, ölçülen derinlik) pencereyi
 *    büyütmez: kadraj kurulduğu andaki içerik kutusu saklanır ve yeni kutu onu
 *    aşarsa `refitIfContentChanged` AYNI uçuş yoluyla tazeler (operatörün elle
 *    oynattığı kamera korunur). YENİ bir sahne çizim yolu eklerken bu kuralı
 *    çağır — yoksa sonradan çizilen parça kadraj dışında kalır.
 *  - Sahne yoksa (görüntüleyici kurulmamış) kutu yine yazılır, çizim atlanır:
 *    sayaç satırı ölçülen hücreleri söyler, sahne kurulunca yüzey gelir.
 */

import { buildDataGrid, suggestDataGridRes } from "../hybrid/dataGrid.js";
import { nextGridResetDiag, planLiveGrid } from "./liveGridPlan.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { LOW_FIELD_RGB, lowFieldSummary } from "../hybrid/lowField.js";
import { noiseFloor } from "./noiseFloor.js";
import { applyFramingRange, boxExtendsOutside } from "../hybrid/viewFit.js";
import { applyLiveFraming, liveFraming, updateLiveScene } from "./liveScene.js";
import { lastMeasurementPoint } from "./liveStream.js";
import { directionForViewAngle } from "./liveViewAngle.js";
// Eksen KANITI panelden gelir (2B haritanın çizdiği liste) — burada ikinci
// eksen hesabı YOK; burada yalnız kanıt → kamera yönü çevrimi var.
import { scanUpAzimuth } from "./scanUp.js";
import { headingIndicator } from "./heading.js";
import { disabledVectorEdges } from "../hybrid/vectorEdges.js";
import { diffVoidSceneGaps, diffVoidsFromPoints, diffVoidsUpTo } from "../hybrid/diffVoid.js";

/** Eşitlik payı: pencere ancak GERÇEKTEN büyüdüğünde kadraj tazelenir. */
const FRAME_GROWTH_EPS_M = 1e-6;
/**
 * YÖN EŞİTLİĞİ payı (birimsiz). Kalibrasyon eşiği DEĞİL: kamerayı biz
 * kurduğumuz için beklenen fark yalnız kayan nokta gürültüsüdür; operatör elle
 * döndürdüyse fark bunun kat kat üstünde olur (birkaç derece ≫ 1e-6).
 */
const SAME_DIRECTION_EPS = 1e-6;
/** Yumuşak kadraj uçuşunun süresi (ms) — okunur bir geçiş, bekleme değil. */
const FRAMING_GLIDE_MS = 520;
/** Hedefe bu kadar yaklaşınca uçuş biter (m). */
const FRAMING_GLIDE_EPS_M = 0.01;
/**
 * İÇERİK BÜYÜMESİ payı (m): yeni çizilen parça son kadrajın kutusunu bu kadar
 * aşıyorsa kadraj tazelenir. Kadraj payı (`FIT_MARGIN`) zaten var; bu pay yalnız
 * kayan nokta gürültüsünü eler (ölçülen taşma 0,05 m'nin kat kat üstünde).
 */
const CONTENT_GROWTH_EPS_M = 0.05;
/**
 * KÜÇÜLME eşiği: kadraj kutusunun köşegeni bu orandan fazla küçüldüyse kamera
 * geri yaklaşır. ÖLÇÜLDÜ: gerçek kayıtlarda tüm tespitler silinince kutu yalnız
 * %1,6 küçülüyor (yüzey baskın) — bu tur gürültüsüdür, kamera kıpırdamamalı;
 * materyal küçülme (ölçülen ~%20+) eşiğin çok üstünde. Aradaki pay salınımı
 * engeller: tazeleme kutuyu kaydettiği için aynı küçülme ikinci kez tetiklenmez.
 */
const CONTENT_SHRINK_RATIO = 0.08;
/**
 * "Kamera hâlâ OTOMATİK pozda" payı (m): kadrajı biz kurduysak kamera hedef
 * pozdan bu kadar uzak kalabilir (uçuş sonu yuvarlaması). Operatör kamerayı
 * oynattıysa fark bunun kat kat üstündedir — onun pozu EZİLMEZ.
 */
export const AUTO_POSE_EPS_M = 0.05;

/** Birim yön (okunamazsa `null`). */
function unitDirection(direction) {
  const x = Number(direction?.x);
  const y = Number(direction?.y);
  const z = Number(direction?.z);
  if (![x, y, z].every(Number.isFinite)) return null;
  const length = Math.hypot(x, y, z);
  if (!(length > 1e-9)) return null;
  return { x: x / length, y: y / length, z: z / length };
}

/** İki yön AYNI mı (kayan nokta payıyla)? */
function sameDirection(a, b) {
  const na = unitDirection(a);
  const nb = unitDirection(b);
  if (!na || !nb) return false;
  return Math.hypot(na.x - nb.x, na.y - nb.y, na.z - nb.z) < SAME_DIRECTION_EPS;
}

/**
 * Çekim ekseni kadrajını hatırla: ÖNCEKİ yön yalnız bir kez yazılır (sonraki
 * tazellemeler onu ezmez), `imposed` her uygulamada tazelenir.
 */
function rememberScanUpFrame(surface, { restore = null, imposed = null } = {}) {
  if (!surface) return;
  const saved = surface.scanUpRestore || null;
  surface.scanUpRestore = {
    restore: saved?.restore || (unitDirection(restore) || null),
    imposed: unitDirection(imposed) || saved?.imposed || null,
  };
}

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
    // KAFES SIFIRLAMA SAYACI (tanı): kaç kez koordinat uzayı değişip kafes
    // sıfırdan çözüldü + son geçişin ölçüleri (`liveGridPlan.nextGridResetDiag`).
    gridResets: { count: 0, last: null },
    cells: [],
    stats: null,
    framed: false,
    framedFrame: null,
    // Son kadrajın ÇİZİLEN içerik kutusu ve kurulan pozu (büyüme/küçülme ve
    // radar kilidinden dönüş bunları okur) — ilk kadrajda yazılır.
    framedContentBox: null,
    autoPose: null,
    // Son kadrajda AYKIRI diye dışarıda bırakılan parça sayısı (arayüz söyler).
    offFrameCount: 0,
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
    // ÇEKİM EKSENİ: seçenek açılmadan ÖNCEKİ kamera yönü (`restore`) ve bizim
    // kurduğumuz son yön (`imposed`). Seçenek kapanınca kamerayı eski yöne
    // döndürmek için tutulur; kanıt hiç uygulanmadıysa `null` (uydurma yön yok).
    scanUpRestore: null,
  };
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
  // Kadraj pozu ve kutusu eski sahneye aitti: büyüme kararı yeniden kurulur.
  surface.framedContentBox = null;
  surface.autoPose = null;
  surface.offFrameCount = 0;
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
  // Operatör dinleyicisi de sökülür: iptal edilen uçuşun `start` kancası kalmasın.
  surface.flight.detach?.();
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
  // OPERATÖR DOKUNUŞU UÇUŞU ANINDA İPTAL EDER: `start` olayını yalnız operatör
  // girdisi üretir — bizim yazdığımız poz (`position.copy`/`target.copy` +
  // `controls.update()`) bu olayı YAYMAZ. Kamera o anda kaldığı yerde kalır.
  const onStart = () => {
    if (surface.flight !== flight) return;
    surface.flight = null;
    detach();
  };
  const detach = () => controls?.removeEventListener?.("start", onStart);
  flight.detach = detach;
  if (typeof controls?.addEventListener === "function") controls.addEventListener("start", onStart);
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
      detach();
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
  // FARK KENARI (oynatma): kaydın HAM satırlarından çözülmüş boşluklar
  // (`liveStream` → `recording.diffVoid`, radarPoints uzayı). Verilmezse
  // (canlı akış) çizilen noktalardan hesaplanır.
  diffVoid = null,
  stage = null,
  points = [],
  frame = null,
  gridRes = 0,
  source = "operator",
  liveFrame = null,
  pinnedAzimuth = null,
  viewAngle = null,
  // HARİTA ÜSTÜ = ÇEKİM EKSENİ: açıkken kadrajın AZİMUTU `scanUpEvidence`ten
  // (panel: 2B haritanın çizdiği liste) kurulur; kanıt yoksa hiçbir şey
  // değişmez (eski davranış aynen).
  scanUp = false,
  scanUpEvidence = null,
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
  // CİHAZ YÖNÜ (ÖLÇÜLMÜŞ BAŞ): panel bunu 12 kanallı satırdan kurar
  // (`livePanel` → `headingIndicator`, ivme #1–#3 + pusula #7–#9) ve AYNEN
  // geçer. Verilmezse baş noktaların kendi taşıdığı ivme/pusula örneklerinden
  // hesaplanır (oynatma yolu) — ikinci bir açı kuralı yazılmaz: karar/açı TEK
  // yerde `ui/live/heading`te.
  facing: deviceFacing = null,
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
  // GİRİLEN ALAN ("declared", sabit çekim kipi) da aynı sabit kafesi kullanır:
  // eskiden veri her turda kutusunun ortasına yeniden ortalanıyordu — kutu
  // büyüdükçe tespitler 3,4 m'ye kadar geziyordu (ölçüldü 2026-12-16,
  // 085922-249). Yalnız veri yokken çizilen operatör çerçevesi eski kalır.
  const measuredPath = ["measured", "declared"].includes(String(source || "operator"));
  const previousPlan = surface.gridPlan ?? null;
  const plan = measuredPath
    ? planLiveGrid({
      frame: resolvedFrame,
      points: list,
      previous: previousPlan,
      gridRes: Number(gridRes) > 0 ? Number(gridRes) : 0,
      // Noktalar çerçevenin 0…w yerel uzayında: taban 0 olmalı, ilk hücre
      // merkezi haritayı kaydırmasın (3B/2B/radar aynı merkez).
      originAtZero: true,
    })
    : null;
  const drawnFrame = plan?.frame ?? resolvedFrame;
  // SAYAÇ: plan kararı ne verdiyse o sayılır (bayrak burada yorumlanmaz).
  surface.gridResets = nextGridResetDiag(surface.gridResets, previousPlan, plan);
  surface.gridPlan = plan;
  surface.frame = drawnFrame;
  surface.source = String(source || "operator");
  // Kafes planı yoksa (oynatma / operatör) ESKİ davranış: çözünürlük yalnız
  // ilk çizimde çözülür, sonraki kareler onu korur.
  surface.gridRes = plan?.gridRes
    ?? (surface.gridRes > 0
      ? surface.gridRes
      : (Number(gridRes) > 0 ? Number(gridRes) : suggestDataGridRes({ points: list, frame: drawnFrame })));
  // ORAN DEĞİŞİMİ de yeniden kadraj ister: panel yeniden boyutlanınca (mini kart
  // açılır, pencere daralır) eski `distance` yeni orana göre haritayı KIRPIYOR
  // ("görünen harita sahneye tam sığsın"). Ölçü aynı `liveFraming` hesabıdır.
  const aspectNow = Number(stage?.camera?.aspect) || 0;
  const aspectChanged = surface.framed === true
    && aspectNow > 0
    && Math.abs(aspectNow - (Number(surface.framedAspect) || 0)) > 1e-3;
  const windowChanged = !surface.framed
    || windowGrew(drawnFrame, surface.framedFrame)
    || aspectChanged;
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
  // BOŞLUK KENARI KAPALI (2026-12-15): bx/by/bz = #4–#6 JİROSKOP; komşu hücre
  // farkı dönüş/sarsıntı izini "boşluk" diye çiziyordu (bkz. `vectorEdges`).
  // Kenar #10'un hat boyu farkından kurulacak (yapay sahada puanlanarak).
  const vectorEdges = disabledVectorEdges();
  // BOŞLUK = #10'un hat boyu FARKI (`diffVoid`); jiroskop yalnız maske.
  // Oynatmada kutu, kaydın o boşluğu iddia ettiği okumaya varınca görünür.
  let maxOrder = -Infinity;
  for (const p of list) {
    const order = Number.isFinite(p?.row) ? p.row : (Number.isFinite(p?.step) ? p.step : null);
    if (order !== null && order > maxOrder) maxOrder = order;
  }
  surface.diffVoid = diffVoid
    ? diffVoidsUpTo(diffVoid, Number.isFinite(maxOrder) ? maxOrder : null)
    : diffVoidsFromPoints(list);
  vectorEdges.gaps = diffVoidSceneGaps(surface.diffVoid, grid.stats?.origin);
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
  const facing = deviceFacing && typeof deviceFacing === "object"
    ? deviceFacing
    : headingIndicator(list, {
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
    // ÇEKİM EKSENİ: kanıt varsa azimut eksenden gelir (yükseliş korunur) ve
    // kadraj planı KOŞMAZ — iki görünüm aynı yönü anlatsın. Kanıt yoksa
    // `ok:false` ve eski yol aynen işler.
    const axisView = scanUp === true
      ? scanUpAzimuth(scanUpEvidence, { current })
      : null;
    // Seçenek kapanınca eski yöne dönebilmek için: eksen kadrajından ÖNCEKİ
    // yön (bir kez) + bizim kurduğumuz son yön.
    if (axisView?.ok) rememberScanUpFrame(surface, { restore: current, imposed: axisView.direction });
    const direction = axisView?.ok
      ? axisView.direction
      : (surface.framed ? current : (directionForViewAngle(current, viewAngle) || null));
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
    surface.fill = framing?.fill || null;
    reframed = applyFraming(surface, stage, framing, { glide: true, invalidate });
    surface.framedAspect = aspectNow > 0 ? aspectNow : Number(surface.framedAspect) || 0;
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
 * Kadrajı KUR ve kaydet — TEK yol (çizim · 🎯/açı/eksen · içerik büyümesi).
 *
 * Anında (`applyLiveFraming`) ya da yumuşak uçuşla (`startFramingGlide`); uçuş
 * kurulamazsa (rAF yok) anında kurulur. Kurulunca içerik kutusu ve otomatik poz
 * aynı yerden yazılır (`rememberFramedPose`) ve ancak GERÇEKTEN kurulduysa
 * `framed`/`framedFrame` işaretlenir — kadraj yoksa "kuruldu" denmez.
 *
 * Üç çağıran bu kuralı kopyalamaz; ikinci bir kadraj uygulama yolu yazma.
 *
 * @returns {boolean} kamera bu tura taşındı mı (uçuş başladıysa true)
 */
function applyFraming(surface, stage, framing, { glide = false, invalidate = null } = {}) {
  const scene = stage?.scene;
  if (!surface || !scene) return false;
  let fitted = glide ? startFramingGlide(surface, framing, { stage, invalidate }) : false;
  // rAF yoksa (tarayıcı dışı koşum) uçuş kurulamaz → kadraj ANİNDE kurulur.
  if (!fitted) {
    cancelFramingGlide(surface);
    fitted = applyLiveFraming(scene, stage.camera, stage.controls, framing);
  }
  if (fitted) {
    rememberFramedPose(surface, framing);
    surface.framed = true;
    surface.framedFrame = surface.frame
      ? { widthM: surface.frame.widthM, lengthM: surface.frame.lengthM }
      : null;
    noteOffFrame(surface, framing);
  }
  return fitted;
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
 *   Bu yol ANINDIR (🎯 operatör isteği); içerik büyümesi `refitIfContentChanged`te.
 * @returns {boolean} kadraj kuruldu mu
 */
export function refitSurface({
  surface, stage = null, invalidate = null, viewAngle = null, scanUp = false, scanUpEvidence = null,
} = {}) {
  const scene = stage?.scene;
  if (!surface || !scene) return false;
  const current = viewDirectionOf(stage.camera, stage.controls);
  // HARİTA ÜSTÜ = ÇEKİM EKSENİ: açıksa azimut eksenden kurulur (yükseliş
  // korunur). Kanıt YOKSA kamera KIPIRDAMAZ — `false` döner, hiçbir şey
  // yazılmaz (uydurma azimut/kadraj yok).
  const axisView = scanUp === true
    ? scanUpAzimuth(scanUpEvidence, { current })
    : null;
  if (scanUp === true && axisView?.ok !== true) return false;
  if (axisView?.ok) rememberScanUpFrame(surface, { restore: current, imposed: axisView.direction });
  // Açı seçildiyse yükseliş ondan; bilinmeyen kimlikte yön değişmez (plan da
  // koşmaz — 🎯 düğmesi haritayı kendiliğinden döndürmez).
  const direction = axisView?.direction || directionForViewAngle(current, viewAngle) || current;
  const framing = liveFraming(scene, stage.camera, direction);
  const fitted = applyFraming(surface, stage, framing, { invalidate });
  // Bu kadraj operatörün yönünden kuruldu (sabit denenmedi): eski "sabit yön
  // tutulamadı / hedef tutmadı" sebepleri artık bu pozun açıklaması DEĞİL.
  clearFramingReasons(surface);
  // ÖLÇÜLEN DOLULUK KORUNUR (`surface.fill`): otomatik kadraj her turda
  // çalıştığı için burayı `null`a çekmek satırdaki " · dikey %N" teşhisini
  // siliyordu (operatör isteği: "doluluk teşhisi silinmesin"). Değer SON
  // ÖLÇÜLEN kadraj doluluğudur; yeni pozu ölçen bir sayı İDDİA EDİLMEZ.
  invalidate?.();
  return fitted;
}

/**
 * ÇEKİM EKSENİ SEÇENEĞİ KAPANINCA: kamerayı seçenek açılmadan ÖNCEKİ yöne döndür.
 *
 * Neden: 2B harita seçenek kapanınca kendi çerçevesine (0° = sağ) döner; 3B
 * eksende bırakılırsa iki görünüm aynı anda farklı çerçeve anlatırdı. "Önceki"
 * UYDURULMAZ — seçenek açılırken ölçülüp `surface.scanUpRestore`ta saklanan
 * KAMERA yönüdür; hiç eksen kadrajı uygulanmadıysa kayıt yoktur, `false` döner
 * ve hiçbir şey yazılmaz. Operatör bu arada sahneyi ELLE döndürdüyse kameraya
 * dokunulmaz (onun kararı kazanır; eşitlik payı `SAME_DIRECTION_EPS`).
 *
 * @returns {boolean} eski yöne dönüldü mü
 */
export function releaseScanUp({ surface, stage = null, invalidate = null } = {}) {
  const scene = stage?.scene;
  if (!surface || !scene) return false;
  const saved = surface.scanUpRestore || null;
  // Tüketilir: her açılış yeni bir "önceki yön" ölçer (bayat kayıt taşınmaz).
  surface.scanUpRestore = null;
  if (!saved?.restore) return false;
  const current = viewDirectionOf(stage.camera, stage.controls);
  // Elle döndürülmüşse (bizim kurduğumuz yönden farklıysa) DOKUNMA.
  if (saved.imposed && !sameDirection(current, saved.imposed)) return false;
  const framing = liveFraming(scene, stage.camera, saved.restore);
  if (!applyFraming(surface, stage, framing, { invalidate })) return false;
  clearFramingReasons(surface);
  invalidate?.();
  return true;
}

/**
 * KADRAJ DIŞI SAYISI — her ölçümde tazelenir (kadraj kıpırdamasa da arayüz
 * "kadraj dışı: N" diyebilmeli). Sayı TEK kaynaktan (`framing.outliers`).
 */
function noteOffFrame(surface, framing) {
  if (!surface) return;
  surface.offFrameCount = Number(framing?.outliers) || 0;
}

/**
 * Yeni pozun KADRAJ GEREKÇELERİ eskisinden gelmez: "sabit yön tutulamadı" /
 * "hedef doluluk tutmadı" satırları bir ÖNCEKİ kadrajın ölçümüdür. Tek temizlik
 * noktası — çağıranlar bu iki alanı tek tek sıfırlamaz.
 */
function clearFramingReasons(surface) {
  if (!surface) return;
  surface.pinSkipped = null;
  surface.fillShort = null;
}

/**
 * KADRAJIN İÇERİK KUTUSU + KURULAN POZ — büyüme kararının tek kaydı.
 *
 * Kadraj kurulduğu anda çizilen içeriğin sınır kutusu ve kameranın hedef pozu
 * saklanır. Sonradan çizilen parça kutuyu aşarsa `refitIfContentChanged` aynı
 * yoldan (`refitSurface`) tazeler; kamera otomatik pozdan çıktıysa dokunmaz.
 */
function rememberFramedPose(surface, framing) {
  if (!surface || !framing?.fitted || !framing.position) return;
  // KADRAJA GİREN kutu doğrudan kadrajdan (aykırı süzgeci kırptıysa daralmış
  // hâliyle); sahneyi ikinci kez taramak gerekmez — `contentFraming` kurulmuş
  // her kadrajda `fitBox` taşır (sözleşme, kurgu değil).
  const box = framing.fitBox?.clone?.() || null;
  surface.framedContentBox = box && !box.isEmpty() ? box : null;
  surface.autoPose = {
    position: framing.position.clone(),
    target: framing.center ? framing.center.clone() : null,
  };
}

/**
 * Kamera HÂLÂ kadrajın kurduğu otomatik pozda mı?
 *
 * Operatörün elle oynattığı kamera korunur: poz tutmuyorsa `false` döner ve
 * hiçbir tazeleme yapılmaz.
 */
export function autoPoseHeld(surface, stage, epsM = AUTO_POSE_EPS_M) {
  const pose = surface?.autoPose;
  const camera = stage?.camera;
  if (!pose?.position || !camera?.position) return false;
  const eps = Number.isFinite(Number(epsM)) && epsM > 0 ? Number(epsM) : AUTO_POSE_EPS_M;
  // YUMUŞAK KADRAJ UÇUŞU: kamera henüz hedef poza varmadıysa da poz BİZİMDİR
  // (`surface.flight.to` hedefi taşır) — uçuş sırasında gelen içerik tazelenmeyi
  // kaçırmasın.
  const flightTo = surface?.flight?.to?.position;
  const onPose = camera.position.distanceTo(pose.position) <= eps
    || (!!flightTo && flightTo.distanceTo(pose.position) <= eps);
  if (!onPose) return false;
  const target = stage?.controls?.target;
  if (pose.target && target && target.distanceTo(pose.target) > eps) return false;
  return true;
}

/**
 * İÇERİK DEĞİŞTİYSE KADRAJI TAZELE — İKİ YÖNLÜ sözleşme.
 *
 * Büyüme: yeni kadraj kutusu son kadrajın kutusunu `toleranceM`'den fazla
 * aşıyorsa. Küçülme: kutunun köşegeni `shrinkRatio`'dan fazla azaldıysa
 * (tespitler silindi · radar kilidi çözüldü) — kamera uzakta kalmasın.
 *
 * Kurallar:
 *  - kamera HÂLÂ otomatik pozda ise (`autoPoseHeld`) tazelenir; operatörün elle
 *    oynattığı kamera korunur,
 *  - tazeleme pencere büyümesiyle AYNI yoldan YUMUŞAK uçurulur (`glide`),
 *  - aykırı süzgeci kırptıysa kutuda o parça YOK: tek uzak parça ne büyüme ne
 *    tazeleme salınımı doğurur (arayüz "kadraj dışı: N" der).
 *
 * @returns {boolean} kadraj tazelendi mi
 */
export function refitIfContentChanged({
  surface, stage = null, invalidate = null,
  toleranceM = CONTENT_GROWTH_EPS_M, shrinkRatio = CONTENT_SHRINK_RATIO,
} = {}) {
  const scene = stage?.scene;
  if (!surface || !scene) return false;
  const direction = viewDirectionOf(stage.camera, stage.controls);
  // KARAR KADRAJIN KENDİ ÖLÇÜMÜNDEN (aykırı süzgeci dahil): büyüme ve küçülme
  // aynı kutuya bakılarak karşılaştırılır — ikinci bir ölçüm yolu yok.
  const framing = liveFraming(scene, stage.camera, direction);
  if (!framing?.fitted || !framing.fitBox) return false;
  noteOffFrame(surface, framing);
  const grew = boxExtendsOutside(framing.fitBox, surface.framedContentBox, toleranceM);
  if (!grew && !boxShrank(surface.framedContentBox, framing.fitBox, shrinkRatio)) return false;
  if (!autoPoseHeld(surface, stage)) return false;
  if (!applyFraming(surface, stage, framing, { glide: true, invalidate })) return false;
  invalidate?.();
  return true;
}

/** Kutu köşegeni (m) — `Box3.getSize` kullanmadan (saf). */
function boxDiagonalM(box) {
  if (!box || typeof box.isEmpty !== "function" || box.isEmpty()) return 0;
  const dx = Number(box.max.x) - Number(box.min.x);
  const dy = Number(box.max.y) - Number(box.min.y);
  const dz = Number(box.max.z) - Number(box.min.z);
  return Math.hypot(dx, dy, dz);
}

/** Yeni kutu eskisinden `ratio`'dan fazla KÜÇÜLDÜ mü? (geçersiz oran → varsayılan) */
function boxShrank(before, after, ratio = CONTENT_SHRINK_RATIO) {
  const raw = Number(ratio);
  const cut = Number.isFinite(raw) && raw > 0 && raw < 1 ? raw : CONTENT_SHRINK_RATIO;
  const was = boxDiagonalM(before);
  const now = boxDiagonalM(after);
  return was > 0 && now > 0 && now < was * (1 - cut);
}

/**
 * AYKIRI PARÇA SATIRI: kadraj dışında bırakılan parça sayısı (TEK metin).
 * 0/geçersiz → boş dize ("0 kadraj dışı" gürültüdür, satır yazılmaz).
 */
export function offFrameNote(count) {
  const n = Math.round(Number(count));
  return Number.isFinite(n) && n > 0 ? `kadraj dışı: ${n}` : "";
}

/**
 * OTOMATİK POZA DÖN — radar hedef kilidi ÇÖZÜLDÜĞÜNDE.
 *
 * Kilit kamerayı hedefe uçurur; hedef kaybolunca kamera orada kalırsa harita
 * yakın plana sıkışır. Son otomatik kadraj AYNI kuralla (`liveFraming`) ve
 * AYNI uçuşla yeniden kurulur. Zaten otomatik pozdayken `false` döner;
 * operatörün elle oynattığı kamera bu fonksiyonun sorumluluğu değil — çağıran
 * (panel) kilitten beri operatör hareketi olup olmadığını doğrular.
 *
 * @returns {boolean} dönüş uçuşu başladı mı
 */
export function returnToAutoPose({ surface, stage = null, invalidate = null } = {}) {
  const scene = stage?.scene;
  if (!surface || !scene || !surface.autoPose?.position) return false;
  if (autoPoseHeld(surface, stage)) return false;
  const framing = liveFraming(scene, stage.camera, viewDirectionOf(stage.camera, stage.controls));
  if (!framing?.fitted) return false;
  // AYKIRI SAYISI dönüşte de tazelenir (arayüz aynı satırı okur).
  noteOffFrame(surface, framing);
  // DÖNÜŞ POZU = son otomatik kadrajın KAYDEDİLMİŞ pozu. `liveFraming` yeniden
  // hesaplanan YÖNÜ verir; kilit sırasında kamera dönmüşse o yön otomatik poz
  // değildir. Hedef/mesafe taze ölçümden, poz kayıttan.
  const pose = {
    ...framing,
    position: surface.autoPose.position.clone(),
    center: surface.autoPose.target ? surface.autoPose.target.clone() : framing.center,
  };
  if (startFramingGlide(surface, pose, { stage, invalidate })) {
    invalidate?.();
    return true;
  }
  // rAF yoksa (arka plan sekmesi/test) aynı poz ANINDA kurulur — uydurma yok.
  return applyFraming(surface, stage, pose, { invalidate });
}
