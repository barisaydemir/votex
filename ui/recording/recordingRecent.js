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

import {
  recordRecentEntries,
  recordSegmentCounts,
  formatRecordBytes,
  formatRecordStamp,
} from "../device/sessionRecord.js";
import { normaliseRecordingName } from "./sessionPlayback.js";

/**
 * Son kayıt satırları: başlık (ad → dosya adı), alt satır (dosya adı + tarih).
 *
 * @param {{recent?:Array, bridge?:boolean, error?:string, exists?:boolean}|null} library
 * @returns {Array<{path:string, title:string, detail:string, name:string,
 *   fileName:string, stamp:string, bytes:number, complete:boolean|null,
 *   empty:boolean, sessionId:string, segmentIndex:number,
 *   segmentLabel:string}>}
 *   `segmentLabel`: `bölüt 2/3` — aynı oturumun birden çok bölütü listede
 *   olduğunda doludur; bölütler böylece AYRI AYRI ayırt edilir.
 */
export function recentRecordingRows(library) {
  return recordRecentEntries(library).map((row) => {
    const name = normaliseRecordingName(row.name);
    const fileName = String(row.fileName || "").trim();
    const segmentLabel = String(row.segmentLabel || "").trim();
    return {
      path: row.path,
      // AD varsa başlık odur; yoksa dosya adı (adsız kayda ad yazılmaz).
      title: name || fileName || row.path,
      // Ad varken dosya adı ALT satırda kalır: hangi dosya açıldığı kaybolmasın.
      // Bölüt etiketi de ALT satırdadır: aynı adı taşıyan bölütler ayırt edilir.
      detail: [name ? fileName : "", segmentLabel, row.stamp].filter(Boolean).join(" · "),
      name,
      fileName,
      stamp: row.stamp,
      // Zaman aralığı: oturum başlığı ilk/son bölüt damgasını bundan kurar.
      modifiedMs: row.modifiedMs,
      bytes: row.bytes,
      complete: row.complete,
      empty: Number(row.bytes) === 0,
      sessionId: row.sessionId,
      segmentIndex: row.segmentIndex,
      segmentLabel,
    };
  });
}

const OPEN_ARROW = " → ";

/**
 * İki damga tek aralık: `08.12.2026 19:55 → 20:30` (aynı günse ikinci yalnız
 * saat). Damga yoksa BOŞ dize — uydurma zaman yazılmaz.
 */
function stampSpan(fromMs, toMs) {
  const from = formatRecordStamp(fromMs);
  const to = formatRecordStamp(toMs);
  if (!from && !to) return "";
  if (!from) return to;
  if (!to || from === to) return from;
  const sameDay = from.slice(0, 10) === to.slice(0, 10);
  return `${from}${OPEN_ARROW}${sameDay ? to.slice(11) : to}`;
}

/**
 * OTURUM BAŞLIĞI satırı: `ad · 3 bölüt · 67 KB · 08.12.2026 19:55 → 20:30`.
 *
 * Alanlar ÖLÇÜLENDEN gelir (bölüt sayısı, bayt toplamı, damga aralığı); eksik
 * alan atlanır, uydurma değer yazılmaz.
 *
 * @param {{rows:Array}} group `groupRecentRows` çıktısı
 * @returns {string}
 */
export function sessionGroupDetail(group) {
  const rows = Array.isArray(group?.rows) ? group.rows : [];
  if (!rows.length) return "";
  const bytes = rows.reduce((sum, row) => sum + (Number(row.bytes) || 0), 0);
  const stamps = rows.map((row) => Number(row.modifiedMs) || 0).filter((ms) => ms > 0);
  const span = stamps.length ? stampSpan(Math.min(...stamps), Math.max(...stamps)) : "";
  return [
    `${rows.length} bölüt`,
    formatRecordBytes(bytes),
    span,
  ].filter(Boolean).join(" · ");
}

/**
 * Listeyi OTURUM satırlarına çevirir: aynı `sessionId`yi paylaşan bölütler TEK
 * başlık altında toplanır; künyesiz eski kayıtlar ve tek bölütlü oturumlar
 * olduğu gibi tek satır kalır.
 *
 * Gruplama YALNIZ görünümdür: `recent` dizisinin sırası korunur (grup, ilk
 * bölütünün listedeki yerinde durur; bölütler kendi aralarında Rust sırasında
 * kalır — yeni bir sıralama kuralı yazılmadı). Silme/ölçüm yolu değişmez.
 *
 * @param {Array<{sessionId?:string, title:string, fileName:string}>} rows
 * @returns {Array<{kind:'row', row:object}|{kind:'session', sessionId:string,
 *   title:string, detail:string, rows:Array, bytes:number, fromMs:number, toMs:number}>}
 */
export function groupRecentRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const counts = recordSegmentCounts(list);
  const groups = new Map();
  const items = [];
  for (const row of list) {
    const id = String(row?.sessionId ?? "").trim();
    const total = id ? Number(counts.get(id)) || 0 : 0;
    // Künyesiz / tek bölütlü kayıt: tek satır (başlık+tek bölüt gürültü olurdu).
    if (!id || total < 2) {
      items.push({ kind: "row", row });
      continue;
    }
    let group = groups.get(id);
    if (!group) {
      group = { kind: "session", sessionId: id, title: "", detail: "", rows: [], bytes: 0, fromMs: 0, toMs: 0 };
      groups.set(id, group);
      items.push(group);
    }
    group.rows.push(row);
    // Başlık adı: ilk ADLI bölütün adı (ad oturum düzeyindedir); ad yoksa
    // en düşük sıralı bölütün dosya adı — ad UYDURULMAZ.
    if (!group.title && row.name) group.title = row.name;
    group.bytes += Number(row.bytes) || 0;
  }
  for (const group of groups.values()) {
    if (!group.title) group.title = group.rows[0].fileName || group.rows[0].title;
    group.detail = sessionGroupDetail(group);
    const stamps = group.rows.map((row) => Number(row.modifiedMs) || 0).filter((ms) => ms > 0);
    group.fromMs = stamps.length ? Math.min(...stamps) : 0;
    group.toMs = stamps.length ? Math.max(...stamps) : 0;
  }
  return items;
}

/**
 * Kitaplıktan doğrudan oturum satırları (`recentRecordingRows` + gruplama).
 *
 * @param {{recent?:Array, bridge?:boolean}|null} library
 */
export function recentRecordingGroups(library) {
  return groupRecentRows(recentRecordingRows(library));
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
