/**
 * recordingBodyPick.js — KAYIT ANALİZİ: 3B gövde tıklaması → tablo satırı.
 *
 * Neden ayrı modül: panel bu kararı kendi içinde yazıyordu (basış/bırakış
 * farkı + ışın + `indexOf`), yani sürükleme payı `liveBodyPick`teki kuralın
 * İKİNCİ kopyasıydı ve hiçbir test hattı kapsamıyordu. Bu modül kararı adlandırır;
 * seçicinin kendisi yine `liveBodyPick.pickBodyAt`tır (ikinci ışın/ıskarta
 * kuralı YOK) ve pay tek yerde (`liveBodyPick.isBodyPickDrag`).
 *
 * KANITSIZ EŞLEME YOK:
 *  - Satır, gövdenin KENDİ KİMLİĞİYLE bulunur: `userData.structure` (birleşik
 *   /yeniden çizim yollarında `userData.drawn` yedeği) → `detections.indexOf`.
 *    Geometri/koordinat/"en yakın gövde" tahmini YOK.
 *  - Kimlik listede yoksa sonuç `null`: gövdenin satırı yoksa seçim YAPILMAZ,
 *    sessizce başka satır seçilmez.
 *  - Sürükleme (yörünge döndürme) tıklama sayılmaz.
 */
import { isBodyPickDrag, pickBodyAt } from "../live/liveBodyPick.js";

/**
 * Gövdenin tespit indeksi; kimlik listede yoksa `-1`.
 *
 * @param {THREE.Object3D|null} body
 * @param {Array} detections — `panel.analysis.detections`
 * @returns {number}
 */
export function recordingDetectionIndex(body, detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  const detection = body?.userData?.structure ?? body?.userData?.drawn ?? null;
  return detection ? list.indexOf(detection) : -1;
}

/**
 * Tıklamayı TABLO SATIRINA çevir.
 *
 * @param {{viewer:HTMLElement, camera:object, group:object, detections?:Array,
 *          start?:{x:number,y:number}|null, end:{x:number,y:number},
 *          clientX:number, clientY:number}} input
 *   `start` basış noktasıdır (yoksa tıklama yok sayılır — basışsız bırakış
 *   seçim üretmez).
 * @returns {number|null} seçilecek satır indeksi; sürükleme/boş alan/satırsız
 *   gövde/boş liste → `null`.
 */
export function pickRecordingRow({
  viewer, camera, group, detections = [], start = null, end = null, clientX, clientY,
} = {}) {
  if (!start) return null;
  if (isBodyPickDrag(start, end || start)) return null;
  if (!Array.isArray(detections) || detections.length === 0) return null;
  const body = pickBodyAt({ viewer, camera, group, clientX, clientY });
  if (!body) return null;
  const index = recordingDetectionIndex(body, detections);
  return index >= 0 ? index : null;
}
