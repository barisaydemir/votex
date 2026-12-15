/**
 * liveRecording.js — YÜKLENMİŞ KAYDIN tek sahibi (saf, DOM'suz, testli).
 *
 * Neden ayrı modül: CANLI 3D'de iki ayrı yol var ve ikisinin durumu karışırsa
 * "hangi çerçeve çiziliyor, hangi noktalar ekranda" sorusu tek bakışta
 * cevaplanamıyordu. Ayrım şudur:
 *
 *   CANLI yol      → `ui/live/liveFeed.js`   (cihazdan gelen son noktalar + tur)
 *   OYNATMA yolu   → BU MODÜL              (dosyadan çözülen kayıt + planı)
 *   ekran          → `ui/live/liveSurface.js` (ikisinin buluştuğu tek yer:
 *                    çizilen çerçeve, hücreler, kadraj — `panel.scene`)
 *
 * Burada YALNIZ kaydın kendi gerçeği durur: künye, çözülen noktalar, hangi
 * eşlemeyle çözüldüğü ve oynatma planı (çerçeve · ızgara çözünürlüğü · kare
 * adımları · not). Kararlar burada VERİLMEZ, sahiplerine devredilir:
 *
 *   çerçeve   → `frameScale.fitFrameToBounds` (kayıt büyükse büyür; canlı
 *               tercih yazılmaz — operatörün çerçevesi arayüz belleğinde kalır)
 *   ızgara    → `dataGrid.buildDataGrid` (yerleştirme kuralı TEK yerde)
 *   adımlar   → `liveStream.playbackSteps`
 *   seviye    → `levelOffsets.levelPoints` (kayıt TEK SEFERDE seviyelenir:
 *               aynı yerin farklı geçişteki ölçümü 100–1 100 nT kayıyordu)
 *   not       → `liveStream.replayFrameNote` (sayı `buildDataGrid.stats`ten)
 *
 * Zamanlayıcı/kare ilerlemesi de kaydın durumudur (`playback`), ama DOM'a ve
 * `setInterval`e BURADAN dokunulmaz: panel yazar, modül yalnız taşır.
 */

import { buildDataGrid, dataPointBounds, suggestDataGridRes } from "../hybrid/dataGrid.js";
import { levelPoints } from "./levelOffsets.js";
import {
  FRAME_FALLBACK_M,
  fitFrameToBounds,
  liveFrameFromBounds,
  normaliseFrame,
} from "../hybrid/frameScale.js";
import { LIVE_MODE_LIVE, playbackSteps, replayFrameNote } from "./liveStream.js";
import { positionTrackAt } from "../konum/positionFinder.js";

/** Arayüz belleğinde çerçeve yoksa kullanılan kenar (m) — kaynak `frameScale`. */
export const RECORDING_FALLBACK_FRAME_M = FRAME_FALLBACK_M;

/**
 * Kaydın oynatma planı: hangi çerçeve, hangi ızgara, kaç kare, hangi not.
 *
 * BİR KEZ hesaplanır (yükleme anında) ve oynatma boyunca DEĞİŞMEZ: her karede
 * yeniden hesaplansaydı hücre boyu kareler arasında kayardı.
 *
 * @param {{points?:Array, liveFrame?:object|null, fallbackM?:number}} [input]
 *   `liveFrame`: operatörün çerçevesi (HİBRİT). Kayıt ondan büyükse plan
 *   büyütür; küçükse DOKUNMAZ. VERİLMEZSE (kayıtlı tercih yok) taban kaydın
 *   kendi ölçülen sınırıdır — 30 m varsayılanı yalnız sınır okunamazsa kullanılır.
 * `source:"recording"` planı aynı zamanda ÇİZİM NİYETİDİR: `liveSurface.drawSurface`
 * hangi çerçevenin çizildiğini bundan yazar (CANLI yol `"measured"`/`"operator"`
 * kullanır). İkinci bir "hangi yol çiziyor" bayrağı yazma.
 *
 * @returns {{source:"recording", frame:{widthM:number,lengthM:number,square:boolean},
 *   basis:"operator"|"recording"|"fallback", fitted:boolean,
 *   liveFrame:{widthM:number,lengthM:number,square:boolean}|null,
 *   gridRes:number, steps:number[], frameNote:string}}
 */
/** Radar listesi satır damgalı mı (iz ızgarası hücreleri `row` taşır). */
export function radarRowStamped(list) {
  return Array.isArray(list) && list.length > 0 && Number.isInteger(list[0]?.row);
}

export function planRecording({ points = [], radarPoints = [], seriesCount = 0, liveFrame = null, fallbackM = RECORDING_FALLBACK_FRAME_M } = {}) {
  const list = Array.isArray(points) ? points : [];
  // Konum yoksa çerçeve/ızgara RADAR listesinden kurulur (`radarPoints` =
  // tarama sırası ızgarası; konum iddiası değil). Nokta listesi boş kalır.
  const geometry = list.length > 0 ? list : (Array.isArray(radarPoints) ? radarPoints : []);
  // Nokta YOKSA ama konumsuz seri VARSA adımlar seriden kurulur: oynatma
  // sayacı (|B| ölçümleri) kare kare akar — konum uydurulmadan. İkisi de
  // yoksa adım üretilmez (sayı uydurulmaz).
  const bounds = dataPointBounds(geometry);
  // Çerçevenin SAHİBİ burasıdır (tek karar):
  //   operatör tercihi VAR  → o korunur; kayıt büyükse yalnız BÜYÜR.
  //   operatör tercihi YOK  → 30 m varsayılanı KULLANILMAZ; taban kaydın KENDİ
  //     ölçülen sınırıdır (`liveFrameFromBounds` — canlı pencerenin kuralı).
  //     Yoksa kayıt büyük pencerede küçük kalır ve hücreler kabalaşır (ölçüldü:
  //     3 280 nokta, 836 hücre → 314; düşük bölgeler simetri kapısına ulaşamaz).
  const preferred = liveFrame === null || liveFrame === undefined
    ? null
    : normaliseFrame(liveFrame, { fallbackM });
  const measured = preferred ? null : liveFrameFromBounds(bounds);
  const base = preferred ?? measured?.frame ?? normaliseFrame(null, { fallbackM });
  const basis = preferred ? "operator" : (measured?.frame ? "recording" : "fallback");
  const fit = fitFrameToBounds(base, bounds, { fallbackM });
  const gridRes = suggestDataGridRes({ points: geometry, frame: fit.frame });
  // Not ızgaranın KENDİ sayısını yazar: yerleştirme kuralı `buildDataGrid`te.
  const layout = buildDataGrid({ points: geometry, frame: fit.frame, gridRes });
  return {
    source: "recording",
    frame: fit.frame,
    // Çerçevenin nereden geldiği TEK yerde yazılır (not ve satır bunu okur).
    basis,
    fitted: fit.fitted,
    // `liveFrame` YALNIZ gerçek operatör tercihidir; tercih yoksa `null`
    // (kayıttan kurulan çerçeve "canlı tercih" diye sunulmaz).
    liveFrame: preferred,
    gridRes: layout.gridRes,
    // İZ IZGARASI: hücreler satır damgalıdır, oynatma ZAMANA (satır sayısı)
    // göre akar — hücre başına bir kare değil (yürüyüş gerçek sırasıyla açılır).
    steps: playbackSteps(
      list.length === 0 && radarRowStamped(geometry) && Number(seriesCount) > 0
        ? Math.floor(Number(seriesCount))
        : geometry.length > 0 ? geometry.length : Math.max(0, Math.floor(Number(seriesCount) || 0)),
    ),
    frameNote: replayFrameNote({
      stats: layout.stats,
      frame: fit.frame,
      fit: { ...fit, liveFrame: preferred, basis },
    }),
  };
}

/**
 * Yüklenmiş kaydın TAMAMI — künye + çözüm + plan + oynatma durumu.
 *
 * `playback.mode` PANELİN okuduğu tek mod kaynağıdır (`recordingMode`): kayıt
 * yokken mod CANLI'dır, oynatma bitince de CANLI'ya döner — yüklü kayıt ELDE
 * kalır (tekrar oynatılabilir). Kare zamanlayıcısı (`timer`) panel tarafından
 * yazılır; modül yalnız alanı taşır.
 *
 * @param {{file?:object|null, path?:string, points?:Array, roles?:object|null,
 *   series?:object|null, shot?:object|null, axes?:object|null,
 *   liveFrame?:object|null, fallbackM?:number}} [input]
 */
export function createRecording({
  file = null,
  path = "",
  points = [],
  // Konum reddedilen kaydın RADAR noktaları (tarama sırası ızgarası).
  radarPoints = [],
  // Manyetik baş + adım izi (ayrı konum modülü; göreli).
  magneticTrack = null,
  roles = null,
  // Konum reddedilen kayıtta ölçülen |B| serisi (`liveSeries`): haritanın
  // yerine çizilen tek hat. Nokta listesi BOŞ kalır — konum uydurulmaz.
  series = null,
  // Tek çekim özeti (`shotCard.shotSummary`): kart buradan yazar.
  shot = null,
  // Aday havuz eksenleri (`liveStream` çözümünden: ham #10/#12 dizileri).
  axes = null,
  liveFrame = null,
  fallbackM = RECORDING_FALLBACK_FRAME_M,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  // SEVİYELEME KAYDIN SAHİBİNDE: kayıt TEK SEFERDE seviyelenir, oynatma
  // dilimleri bu listeden kesilir. Her karede yeniden çözülseydi pencere
  // sınırları dilimle birlikte kayar ve harita oynatma boyunca renk değiştirirdi
  // (ölçüldü: pencere ofseti 600 nT'ye kadar çıkıyor). Karar/kapı
  // `levelOffsets.levelPoints`te; burası yalnız bir kez çağırır.
  const leveling = levelPoints(list);
  return {
    path: String(file?.path || path || ""),
    fileName: String(file?.fileName || ""),
    // ÇEKİM ARALIĞI: kayıt FPS'i yalnız bu künye varsa ÖLÇÜLÜR
    // (`sessionPlayback.recordingFps`); yoksa satır "—" der.
    startedAt: file?.startedAt ?? null,
    stoppedAt: file?.stoppedAt ?? null,
    stopSource: file?.stopSource ?? null,
    bytes: Number(file?.bytes) || 0,
    totalBytes: Number(file?.totalBytes) || 0,
    truncated: !!file?.truncated,
    points: leveling.points,
    radarPoints: Array.isArray(radarPoints) ? radarPoints : [],
    magneticTrack: magneticTrack && typeof magneticTrack === "object" ? magneticTrack : null,
    // Seviyeleme künyesi: uygulandı mı, hangi ölçüyle (sayılar `summary`de).
    leveling: { applied: leveling.applied, reason: leveling.reason, summary: leveling.summary },
    // Çözüm künyesi: not hangi eşlemenin uygulandığını BURADAN yazar.
    roles: roles || { applied: false, columnCount: 0 },
  // Konumsuz ölçüm serisi (`liveSeries.magSeries` modeli) — varsa 2B kart
  // harita yerine |B| hattını çizer.
  series: series || null,
  // Tek çekim özeti (`liveStream` çözümünden: |B| istatistiği + tutuş).
  // Nokta listesi BOŞ kalır — konum uydurulmaz.
  shot: shot || null,
  // Aday havuz eksenleri (ham cihaz dizileri — konum uydurulmaz).
  axes: axes && typeof axes === "object"
    ? {
      lidar: Array.isArray(axes.lidar) ? axes.lidar : [],
      scan: Array.isArray(axes.scan) ? axes.scan : [],
    }
    : null,
    plan: planRecording({
      points: leveling.points,
      radarPoints: Array.isArray(radarPoints) ? radarPoints : [],
      seriesCount: series?.ok === true ? series.count : 0,
      liveFrame,
      fallbackM,
    }),
    // `speed`: oynatma çarpanı (1× varsayılan). Kare aralığını panel çevirir
    // (`liveStream.playbackIntervalMs`) — modül karar VERMEZ, durumu taşır.
    playback: { mode: LIVE_MODE_LIVE, index: 0, timer: null, speed: 1 },
  };
}

/**
 * Ekranda hangi mod var: kayıt yokken CANLI, oynatma sürerken OYNATMA.
 * @param {object|null} recording
 * @param {string} [liveMode]
 */
export function recordingMode(recording, liveMode = LIVE_MODE_LIVE) {
  return recording?.playback?.mode || liveMode;
}

/**
 * Oynatmada şu ana kadar çizilen nokta sayısı (kare adımından okunur).
 * @param {object|null} recording
 */
export function recordingPlayed(recording) {
  const steps = recording?.plan?.steps;
  const index = Math.max(0, Math.floor(Number(recording?.playback?.index) || 0));
  const value = Array.isArray(steps) ? Number(steps[index]) : 0;
  return Number.isFinite(value) ? value : 0;
}

/**
 * Oynatılabilir içerik var mı: harita noktası YA DA konumsuz seri.
 *
 * Konum kapısı kaydı reddedince nokta listesi boş kalır ama ölçülen |B|
 * serisi durur — `▶ Oynat` bu kayıtta da açılır (harita değil, tek hat akar).
 * İkisi de yoksa oynatılacak şey yoktur.
 * @param {object|null} recording
 */
export function recordingHasPlayable(recording) {
  if (!recording || typeof recording !== "object") return false;
  if (Array.isArray(recording.points) && recording.points.length > 0) return true;
  if (Array.isArray(recording.radarPoints) && recording.radarPoints.length > 0) return true;
  return recording.series?.ok === true;
}

/**
 * Oynatmanın çizdiği seri dilimi: o kareye kadar olan ölçümler.
 *
 * Eksenler SABİT kalır (toplam sayı + tüm kaydın uç değerleri taşınır): her
 * karede yeniden ölçeklenseydi hat oynatma boyunca yatayda/dikeyde kayardı.
 * Künye kaydın tamamını anlatır (ilerleme satırı karenin sayısını yazar).
 * @param {object|null} recording
 */
export function recordingSeriesSlice(recording, played = recordingPlayed(recording)) {
  const series = recording?.series;
  if (!series || series.ok !== true || !Array.isArray(series.samples)) return null;
  const upto = Math.max(0, Math.floor(Number(played) || 0));
  if (upto >= series.count) return series;
  return { ...series, samples: series.samples.slice(0, upto) };
}

/**
 * Oynatmanın çizdiği cihaz ekseni dilimi (o kareye kadar olan ölçümler).
 * @param {object|null} recording
 * @returns {{lidar:number[], scan:number[]}|null}
 */
export function recordingAxesSlice(recording, played = recordingPlayed(recording)) {
  const axes = recording?.axes;
  if (!axes || !Array.isArray(axes.lidar) || !Array.isArray(axes.scan)) return null;
  const upto = Math.max(0, Math.floor(Number(played) || 0));
  if (upto >= axes.lidar.length && upto >= axes.scan.length) return axes;
  return { lidar: axes.lidar.slice(0, upto), scan: axes.scan.slice(0, upto) };
}

/**
 * Oynatmanın çizdiği nokta dilimi (kayıt yoksa boş dizi).
 * @param {object|null} recording
 */
export function recordingSlice(recording, played = recordingPlayed(recording)) {
  const list = recording?.points;
  if (!Array.isArray(list) || list.length === 0) return [];
  const upto = Math.max(0, Math.floor(Number(played) || 0));
  return upto >= list.length ? list : list.slice(0, upto);
}

/**
 * Oynatmanın RADAR dilimi: konum varsa o, yoksa tarama sırası ızgarası.
 *
 * Bu liste 3B yüzey/derinlik motoruna girer; 2B haritada "konum" diye
 * sunulmaz (künye konum reddinin sebebini yazar).
 */
export function recordingRadarSlice(recording, played = recordingPlayed(recording)) {
  const list = Array.isArray(recording?.points) && recording.points.length > 0
    ? recording.points
    : recording?.radarPoints;
  if (!Array.isArray(list) || list.length === 0) return [];
  const upto = Math.max(0, Math.floor(Number(played) || 0));
  // İz ızgarası: `played` SATIR sayısıdır; son karede liste tamdır.
  if (list === recording?.radarPoints && radarRowStamped(list)) {
    const steps = recording?.plan?.steps;
    const lastPlayed = Array.isArray(steps) ? Number(steps.at(-1)) : NaN;
    if (Number.isFinite(lastPlayed) && upto >= lastPlayed) return list;
    return list.filter((point) => point.row < upto);
  }
  return upto >= list.length ? list : list.slice(0, upto);
}

/**
 * Manyetik konum izinin OYNATILAN dilimi (satır indeksiyle).
 *
 * İz gozlemcinin kendi `row` damgasını taşır (`magneticPosition`) — kare →
 * satır eşlemesi tahmin edilmez. Ölçülmüş X/Y konumu varsa manyetik iz
 * DÖNDÜRÜLMEZ (gerçek konumu ezmez).
 */
export function recordingMagneticAt(recording, played = recordingPlayed(recording)) {
  if (Array.isArray(recording?.points) && recording.points.length > 0) return null;
  const track = recording?.magneticTrack;
  return positionTrackAt(track, played);
}
