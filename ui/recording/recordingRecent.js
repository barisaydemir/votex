/**
 * recordingRecent.js — KAYIT ANALİZİ "son kayıtlar" satırları (saf).
 *
 * Liste Rust taramasından gelir (`session_record::scan_library` → `recent`,
 * yeniden eskiye, TÜM kayıtlar); burada ikinci bir sıralama/kesme kuralı
 * YOK — klasörde kaç kayıt varsa o kadar satır basılır. AD kaydın yanındaki analiz notundan okunur (`RecordingAnalysisNote.name`)
 * — yeni bir depo kurulmaz. Ad yoksa dosya adı gösterilir; ad UYDURULMAZ.
 *
 * Satıra tıklamak kaydı açar; hüküm/ölçüm bu listeden DEĞİŞMEZ (liste yalnız
 * hangi kaydın açılacağını seçer).
 */

import { recordRecentEntries } from "../device/sessionRecord.js";
import { normaliseRecordingName } from "./recordingName.js";

/**
 * Son kayıt satırları: başlık (ad → dosya adı), alt satır (dosya adı + tarih).
 *
 * @param {{recent?:Array, bridge?:boolean, error?:string, exists?:boolean}|null} library
 * @returns {Array<{path:string, title:string, detail:string, name:string,
 *   fileName:string, stamp:string, bytes:number, complete:boolean|null,
 *   empty:boolean}>}
 */
export function recentRecordingRows(library) {
  return recordRecentEntries(library).map((row) => {
    const name = normaliseRecordingName(row.name);
    const fileName = String(row.fileName || "").trim();
    return {
      path: row.path,
      // AD varsa başlık odur; yoksa dosya adı (adsız kayda ad yazılmaz).
      title: name || fileName || row.path,
      // Ad varken dosya adı ALT satırda kalır: hangi dosya açıldığı kaybolmasın.
      detail: [name ? fileName : "", row.stamp].filter(Boolean).join(" · "),
      name,
      fileName,
      stamp: row.stamp,
      bytes: row.bytes,
      complete: row.complete,
      empty: Number(row.bytes) === 0,
    };
  });
}

/**
 * Satırın durum işareti (boş dosya / yarım kayıt) — ölçülen baytlardan.
 * Anlamlı bir şey yoksa BOŞ dize.
 *
 * @param {{empty?:boolean, complete?:boolean|null}} row
 * @returns {string}
 */
export function recentRowFlag(row) {
  const flags = [];
  if (row?.empty === true) flags.push("boş");
  if (row?.complete === false) flags.push("⚠ yarım");
  return flags.join(" · ");
}
