/**
 * recordLabel.js — KAYIT BİTERKEN açılan saha etiketi formunun SAF kuralları.
 *
 * Etiketin kendisini Rust yazar (`session_record::write_record_label`): dosya adı
 * kaydın kök adından türetilir (`kayit.bin` → `kayit.json`), değerler doğrulanır.
 * Bu modül yalnız formun GÖRÜNÜRLÜĞÜNÜ, girdinin okunmasını ve sonuç satırını
 * üretir — panel JSON kurmaz, dosya adı yazmaz.
 *
 * Şema sonda ile AYNI (`reports/canli-sinyal/saha-olcumu-protokolu.md`):
 * `dropM` (dikey baz) · `tapeM` (şerit metre) · `aimed` · `note`.
 */

import { recordFileName } from './sessionRecord.js';

/** Not alanının üst sınırı (Rust `LABEL_NOTE_MAX_CHARS` ile AYNI). */
export const LABEL_NOTE_MAX_CHARS = 200;

/**
 * Form ne zaman açılır?
 *
 * Yalnız DURMUŞ, bayt taşıyan ve yolu bilinen kayıt için: süren kayda etiket
 * yazmak ölçümü yarıda etiketlerdi, boş kayıt (0 bayt) etiketi hak etmez.
 *
 * @param {{path?:string|null, active?:boolean, bytes?:number}|null} record
 * @returns {{show:boolean, path:string, reason:string}}
 */
export function labelFormState(record) {
  const path = String(record?.path ?? '').trim();
  if (!path) return { show: false, path: '', reason: 'kayıt yok' };
  if (record?.active) return { show: false, path, reason: 'kayıt sürüyor — durdurunca açılır' };
  if (!(Number(record?.bytes) > 0)) return { show: false, path, reason: 'kayıt boş (0 bayt)' };
  return { show: true, path, reason: '' };
}

/**
 * Formdaki metinleri etikete çevirir.
 *
 * Kural: iki ölçüm de POZİTİF sonlu sayı olmalı; nişan kutusu AÇIKÇA işaretlenmeli
 * (eksik onay `true` sayılmaz — etiket karşılaştırmaya giremez). Eksikse
 * `ok:false` + sebep döner ve hiçbir sayı üretilmez.
 *
 * @param {{dropM?:string|number, tapeM?:string|number, aimed?:boolean, note?:string}} [input]
 * @returns {{ok:boolean, reason?:string, label?:{dropM:number, tapeM:number, aimed:true, note:string}}}
 */
export function parseLabelInput({ dropM, tapeM, aimed, note } = {}) {
  const dropText = String(dropM ?? '').trim().replace(',', '.');
  const tapeText = String(tapeM ?? '').trim().replace(',', '.');
  const drop = Number(dropText);
  const tape = Number(tapeText);
  if (!dropText || !Number.isFinite(drop) || drop <= 0) {
    return { ok: false, reason: 'Δh (dikey baz) pozitif bir sayı olmalı' };
  }
  if (!tapeText || !Number.isFinite(tape) || tape <= 0) {
    return { ok: false, reason: 'Şerit metre menzili pozitif bir sayı olmalı' };
  }
  if (aimed !== true) {
    return { ok: false, reason: 'Nişan onaylanmadı — kutu işaretlenmeden etiket yazılmaz' };
  }
  const clean = String(note ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, LABEL_NOTE_MAX_CHARS);
  const round = (value) => Math.round(value * 1000) / 1000;
  return { ok: true, label: { dropM: round(drop), tapeM: round(tape), aimed: true, note: clean } };
}

/**
 * Kaydetme denemesinin tek satırı — başarıda yazılan dosya adını, hatada Rust'ın
 * sebebini yazar (uydurma "kaydedildi" yok).
 *
 * @param {{ok?:boolean, path?:string, error?:string}} [result]
 */
export function labelSaveText(result) {
  const r = result || {};
  if (r.ok) {
    const file = recordFileName(r.path);
    return file ? `Etiket yazıldı: ${file}` : 'Etiket yazıldı';
  }
  const error = String(r.error ?? '').trim();
  return error ? `Etiket yazılamadı: ${error}` : 'Etiket yazılamadı';
}

/**
 * Formun alt satırı — kayıt varken ne yapılacağını söyler (yoksa boş).
 *
 * @param {{show:boolean, reason:string}} state `labelFormState` çıktısı
 */
export function labelFormNote(state) {
  const s = state || {};
  if (s.show) {
    return 'Δh ve şerit metreyi sahada ölçün; nişanı doğruladıysanız kutuyu işaretleyin — etiket kaydın yanına .json olarak yazılır.';
  }
  return String(s.reason ?? '').trim();
}
