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
 *   not       → `liveStream.replayFrameNote` (sayı `buildDataGrid.stats`ten)
 *
 * Zamanlayıcı/kare ilerlemesi de kaydın durumudur (`playback`), ama DOM'a ve
 * `setInterval`e BURADAN dokunulmaz: panel yazar, modül yalnız taşır.
 */

import { buildDataGrid, dataPointBounds, suggestDataGridRes } from "../hybrid/dataGrid.js";
import {
  FRAME_FALLBACK_M,
  fitFrameToBounds,
  liveFrameFromBounds,
  normaliseFrame,
} from "../hybrid/frameScale.js";
import { LIVE_MODE_LIVE, playbackSteps, replayFrameNote } from "./liveStream.js";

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
export function planRecording({ points = [], liveFrame = null, fallbackM = RECORDING_FALLBACK_FRAME_M } = {}) {
  const list = Array.isArray(points) ? points : [];
  const bounds = dataPointBounds(list);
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
  const gridRes = suggestDataGridRes({ points: list, frame: fit.frame });
  // Not ızgaranın KENDİ sayısını yazar: yerleştirme kuralı `buildDataGrid`te.
  const layout = buildDataGrid({ points: list, frame: fit.frame, gridRes });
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
    steps: playbackSteps(list.length),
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
 *   liveFrame?:object|null, fallbackM?:number}} [input]
 */
export function createRecording({
  file = null,
  path = "",
  points = [],
  roles = null,
  liveFrame = null,
  fallbackM = RECORDING_FALLBACK_FRAME_M,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  return {
    path: String(file?.path || path || ""),
    fileName: String(file?.fileName || ""),
    bytes: Number(file?.bytes) || 0,
    totalBytes: Number(file?.totalBytes) || 0,
    truncated: !!file?.truncated,
    points: list,
    // Çözüm künyesi: not hangi eşlemenin uygulandığını BURADAN yazar.
    roles: roles || { applied: false, columnCount: 0 },
    plan: planRecording({ points: list, liveFrame, fallbackM }),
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
 * Oynatmanın çizdiği nokta dilimi (kayıt yoksa boş dizi).
 * @param {object|null} recording
 */
export function recordingSlice(recording, played = recordingPlayed(recording)) {
  const list = recording?.points;
  if (!Array.isArray(list) || list.length === 0) return [];
  const upto = Math.max(0, Math.floor(Number(played) || 0));
  return upto >= list.length ? list : list.slice(0, upto);
}
