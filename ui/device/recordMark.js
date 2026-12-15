/**
 * BİLİNEN YÖN DAMGASI — CANLI paneli açılmadan da aynı yol.
 *
 * Ölçülen sessiz yol ayrışması (06.12.2026): kayıt satırının durumu ve
 * başlat/durdur düğmeleri panel açılmadan çalışıyordu, ama `⚑ Yönü damgala`
 * düğmesinin dinleyicisi yalnız panel bağlanınca kuruluyordu — panel hiç
 * açılmadıysa damga sessizce ölüydü (düğme kayıt sürerken etkin görünürken).
 *
 * Kural: yön metni/aralığı ve ana yön adı TEK kaynaktan (`live/headingReference`)
 * gelir; bu modül yalnız DOM girdisini okur, açık kayıt kapısını uygular ve
 * köprüyü (`markRecordHeadingReference`) çağırır. Panel ve belge delegasyonu
 * aynı işlevi kullanır — ikinci bir ayrıştırma/biçim yolu yok.
 */

import { headingCardinalFor, parseHeadingReference } from "../live/headingReference.js";

/** Damga satırının ortak düğüm kimlikleri (panel markup'ı ile aynı). */
export const HEADING_MARK_IDS = Object.freeze({
  input: "live-ref-heading",
  note: "live-ref-note",
});

/** Kayıt yokken damga YAZILMAZ (künye açık kaydın yanına düşer). */
export const HEADING_INACTIVE_TEXT = "önce kaydı başlat — işaret açık kayda yazılır";

/**
 * Girdideki bilinen yönü açık kayda damgalar.
 *
 * @param {{
 *   doc?: Document,
 *   active?: boolean,
 *   measuredDeg?: number|null,
 *   mark?: (deg:number, note:string|null, measured:number|null) => Promise<object>,
 * }} [options]
 * @returns {Promise<{ok:boolean, reason:string|null, count:number, text:string}>}
 */
export async function markRecordedHeading({
  doc = globalThis.document,
  active = false,
  measuredDeg = null,
  mark,
} = {}) {
  const input = doc?.getElementById?.(HEADING_MARK_IDS.input) || null;
  const noteEl = doc?.getElementById?.(HEADING_MARK_IDS.note) || null;
  const parsed = parseHeadingReference(input?.value ?? "");
  if (!parsed.ok) {
    if (noteEl) noteEl.textContent = parsed.reason;
    return { ok: false, reason: "parse", count: 0, text: parsed.reason };
  }
  if (!active) {
    if (noteEl) noteEl.textContent = HEADING_INACTIVE_TEXT;
    return { ok: false, reason: "inactive", count: 0, text: HEADING_INACTIVE_TEXT };
  }
  if (typeof mark !== "function") {
    const text = "bilinen yön köprüsü yok — damga yazılmadı";
    if (noteEl) noteEl.textContent = text;
    return { ok: false, reason: "no-bridge", count: 0, text };
  }
  // O ANDAKİ ÖLÇÜLEN AÇI panelden gelir; panel yoksa `null` gider (uydurma yok).
  // `Number(null) === 0` tuzağı: yokluk 0° sayılmaz.
  const measured =
    measuredDeg === null || measuredDeg === undefined || measuredDeg === ""
      ? null
      : Number.isFinite(Number(measuredDeg))
        ? Number(measuredDeg)
        : null;
  const result = await mark(parsed.deg, headingCardinalFor(parsed.deg)?.label ?? null, measured);
  if (noteEl && result?.text) noteEl.textContent = result.text;
  return {
    ok: result?.ok === true,
    reason: result?.ok === true ? null : "mark",
    count: Number(result?.count) || 0,
    text: result?.text ?? "",
  };
}
