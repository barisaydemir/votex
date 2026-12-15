/**
 * recordingShortcuts.js — ÜÇ ÖLÇÜM EKRANININ TEK KLAVYE SETİ.
 *
 *   R            kayıt başlat / durdur
 *   Space        oynat / duraklat
 *   F            kare kaydet
 *   Ctrl/Cmd+S   kayıt adını uygula
 *
 * Kural: kısayol PANEL KURMAZ. Var olan düğmeye basar; böylece aynı tuş üç
 * ekranda aynı işi yapar ve ikinci bir kayıt/oynatma yolu doğmaz. Eylem yalnız
 * kayıt destesinin göründüğü modlarda (live/radar/recording) çalışır.
 *
 * Odak bir metin alanındaysa (INPUT/TEXTAREA/SELECT/contentEditable) kısayollar
 * DEVRE DIŞIDIR: operatör ad yazarken `r` harfi kayıt başlatmamalı.
 */

/** Kısayolun göründüğü modlar — `document.body.dataset.module` ile aynı. */
export const SHORTCUT_MODULES = Object.freeze(["live", "radar", "recording"]);

/** Eylem kimlikleri (test/teşhis için sabit). */
export const SHORTCUT_ACTIONS = Object.freeze({
  record: "record-toggle",
  replay: "replay-toggle",
  frame: "frame-save",
  name: "name-save",
});

/**
 * Odak metin düzenleme alanında mı?
 *
 * `SELECT` de korunur: kayıt listesinde ok tuşlarıyla gezinirken Space/R
 * seçimi bozmamalı. `isContentEditable` jsdom/gerçek DOM'da boolean'dır.
 */
export function isEditableTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable === true;
}

/**
 * Olaydan eylem — saf karar (DOM'a dokunmaz).
 *
 * @param {KeyboardEvent|{key?:string, code?:string, ctrlKey?:boolean,
 *   metaKey?:boolean, altKey?:boolean, repeat?:boolean, target?:unknown}} event
 * @returns {string|null}
 */
export function shortcutActionFor(event) {
  if (!event || event.repeat === true) return null;
  if (isEditableTarget(event.target)) return null;
  const key = String(event.key ?? "");
  const lower = key.toLowerCase();
  const command = event.ctrlKey === true || event.metaKey === true;
  if (event.altKey === true) return null;
  if (command) {
    return lower === "s" ? SHORTCUT_ACTIONS.name : null;
  }
  if (event.ctrlKey === true || event.metaKey === true) return null;
  if (lower === "r") return SHORTCUT_ACTIONS.record;
  if (key === " " || event.code === "Space") return SHORTCUT_ACTIONS.replay;
  if (lower === "f") return SHORTCUT_ACTIONS.frame;
  return null;
}

const byId = (doc, id) => doc?.getElementById?.(id) || null;
const enabled = (node) => !!node && node.disabled !== true;

function press(doc, id) {
  const node = byId(doc, id);
  if (!enabled(node)) return false;
  node.click?.();
  return true;
}

/**
 * Eylemi mevcut düğmeye basarak uygula.
 *
 * Dönüş `true` ise tuş TÜKETİLDİ (Space sayfayı kaydırmasın diye çağıran
 * `preventDefault` eder). Düğme pasifse `false` — sessiz yutma yok.
 *
 * @param {string} action
 * @param {{doc?:Document}} [options]
 */
export function applyDeckShortcut(action, { doc = globalThis.document } = {}) {
  const module = String(doc?.body?.dataset?.module || "");
  if (!SHORTCUT_MODULES.includes(module)) return false;
  switch (action) {
    case SHORTCUT_ACTIONS.record:
      // Kayıt sürüyorsa Durdur, duruyorsa Başlat — düğme durumu tek gerçek.
      return press(doc, "btn-live-record-stop") || press(doc, "btn-live-record-start");
    case SHORTCUT_ACTIONS.replay:
      // Oynatma sürüyorsa Dur, duruyorsa Oynat.
      return press(doc, "btn-live-replay-stop") || press(doc, "btn-live-replay-start");
    case SHORTCUT_ACTIONS.frame:
      return press(doc, "btn-screen-frame-save");
    case SHORTCUT_ACTIONS.name: {
      const input = byId(doc, "recording-name");
      if (input && input.disabled === true) return false;
      return press(doc, "btn-recording-name-save");
    }
    default:
      return false;
  }
}

// Belge başına TEK keydown dinleyicisi: sekme değişimi yeni dinleyici eklemez.
let _boundDocs = new WeakSet();

/**
 * Klavye setini belgeye bağla (idempotent).
 *
 * @param {{doc?:Document}} [options]
 * @returns {boolean} bu çağrı yeni dinleyici eklediyse `true`
 */
export function bindRecordingShortcuts({ doc = globalThis.document } = {}) {
  if (!doc?.addEventListener || _boundDocs.has(doc)) return false;
  _boundDocs.add(doc);
  doc.addEventListener("keydown", (event) => {
    const action = shortcutActionFor(event);
    if (!action) return;
    if (applyDeckShortcut(action, { doc })) event.preventDefault?.();
  });
  return true;
}

/** Testler için bağlama durumunu sıfırla (üretimde çağrılmaz). */
export function resetRecordingShortcutsForTests() {
  _boundDocs = new WeakSet();
}
