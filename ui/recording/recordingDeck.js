/**
 * recordingDeck.js — TEK KAYIT DESTESİ: ad · seçim · kare · durum.
 *
 * Neden ayrı: aynı eylemler üç ekranda farklı yerlerdeydi —
 *   CANLI 3D / 3D RADAR → oynatma kartındaki kayıt listesi (ad okunur, ad YAZILAMAZ)
 *   KAYIT ANALİZİ        → kendi ad alanı + kendi kare düğmesi
 * Artık ad verme ve 3B kare kaydetme TEK modülden yürür ve düğmeler paylaşılan
 * kayıt destesinde (`#screen-record-group`) durur; üç sekme aynı standardı görür.
 *
 * Kurallar (projenin genel kuralı):
 *  - AD ÖLÇÜM DEĞİLDİR; kaydın yanındaki analiz notuna yazılır (tek depo).
 *  - Tarayıcıda kayıt yolu yoktur → ad oturumluk kalır, "diske yazıldı" DENMEZ.
 *  - Kare dosya adı tek fonksiyondan gelir (`stageFrameFileName`); panel kendi
 *    ad kuralını yazmaz.
 *  - Ad temizleme/kırpma `sessionPlayback.normaliseRecordingName`ten, birleştirme
 *    `noteWithRecordingName`ten — ikinci kural yok.
 */

import {
  isTauriRuntime,
  loadRecordingAnalysis,
  saveFileDialog,
  saveRecordingAnalysis,
} from "../api/tauri.js";
import { recordFileName } from "../device/sessionRecord.js";
import {
  fileSafeName,
  noteWithRecordingName,
  normaliseRecordingName,
  recordingLabel,
} from "./sessionPlayback.js";
// TEK KLAVYE SETİ: deste kendi bağlanınca kısayollar da aynı yoldan gelir.
import { bindRecordingShortcuts, resetRecordingShortcutsForTests } from "./recordingShortcuts.js";

/** Ad alanı ve düğmeler — üç ekranda aynı kimlikler. */
export const DECK_NAME_INPUT_ID = "recording-name";
export const DECK_NAME_SAVE_ID = "btn-recording-name-save";
export const DECK_NAME_NOTE_ID = "recording-name-note";
export const DECK_NAME_OPTIONS_ID = "recording-name-options";
export const DECK_FRAME_SAVE_ID = "btn-screen-frame-save";
export const DECK_FRAME_NOTE_ID = "screen-frame-note";
export const DECK_SELECT_ID = "live-record-recent";

const el = (id) => globalThis.document?.getElementById?.(id) || null;

/** Kare dosya adı — kaydın ADI varsa o, yoksa dosya adı; uzantı tek. */
export function stageFrameFileName({ name = "", fileName = "", caseId = "" } = {}) {
  const base = String(fileName || "").replace(/\.[^.]+$/, "") || "kayit";
  const id = String(caseId ?? "").trim();
  const suffix = id ? `-vaka-${id.replace(/[\\/:*?"<>|]/g, "-")}` : "";
  return `${fileSafeName(normaliseRecordingName(name) || base)}${suffix}-3b-kare.png`;
}

/**
 * Kayıt listesinden ad ÖNERİLERİ (datalist) — yalnız dolu adlar, tekrarsız,
 * en yeni önce. Ad uydurulmaz: dosya adları listeden gelmez.
 *
 * @param {{recent?:Array<{name?:string}>}|null} library
 * @returns {string[]}
 */
export function nameSuggestionsFromLibrary(library) {
  const rows = Array.isArray(library?.recent) ? library.recent : [];
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const name = normaliseRecordingName(row?.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

/**
 * Liste + seçili yoldan deste hedefi.
 *
 * @param {{recent?:Array}|null} library
 * @param {unknown} path
 * @returns {{path:string, name:string, fileName:string, bytes:number}|null}
 */
export function deckTargetFromLibrary(library, path) {
  const rows = Array.isArray(library?.recent) ? library.recent : [];
  const wanted = String(path ?? "").trim();
  const row = rows.find((entry) => String(entry?.path ?? "").trim() === wanted);
  if (!row) return null;
  const rowPath = String(row.path).trim();
  return {
    path: rowPath,
    name: normaliseRecordingName(row.name),
    fileName: recordFileName(rowPath) || String(row.fileName ?? "").trim(),
    bytes: Number(row.bytes) || 0,
  };
}

/** Ad yazma sonucunun tek cümlesi (panel kendi cümlesini kurmaz). */
export function deckNameText(result = {}) {
  if (result.ok) {
    return `ad kaydedildi · ${recordingLabel(result.name, result.fileName)}`;
  }
  if (result.browser) return "ad yalnız masaüstü uygulamasında diske yazılır (oturumluk)";
  const reason = String(result.reason ?? "").trim();
  return reason ? `ad yazılamadı: ${reason}` : "ad yazılamadı";
}

/** Kare kaydetme sonucunun tek cümlesi. */
export function frameSaveText(result = {}) {
  if (result.ok) {
    return result.path
      ? `kare kaydedildi: ${result.path}`
      : `kare indirildi: ${result.name || "kare"}`;
  }
  if (result.cancelled) return "kare kaydedilmedi";
  const reason = String(result.reason ?? "").trim();
  return reason ? `kare kaydedilemedi: ${reason}` : "kare kaydedilemedi";
}

/**
 * Kaydın adını yan notuna yaz — oku-birleştir-yaz.
 *
 * @param {{path?:string, name?:unknown, fileName?:string}} target
 * @param {{load?:Function, save?:Function}} [io] — test enjeksiyonu
 * @returns {Promise<{ok:boolean, name?:string, fileName?:string, label?:string,
 *   browser?:boolean, reason?:string}>}
 */
export async function saveDeckRecordingName(target = {}, io = {}) {
  const path = String(target.path ?? "").trim();
  const fileName = String(target.fileName ?? "").trim();
  const name = normaliseRecordingName(target.name);
  if (!path) return { ok: false, reason: "kayıt seçilmedi" };
  if (!isTauriRuntime() && !io.load) {
    return { ok: false, browser: true, name, fileName };
  }
  const load = typeof io.load === "function" ? io.load : loadRecordingAnalysis;
  const save = typeof io.save === "function" ? io.save : saveRecordingAnalysis;
  try {
    const existing = await load(path);
    await save(path, noteWithRecordingName(existing, name, fileName));
    return {
      ok: true,
      name,
      fileName,
      label: recordingLabel(name, fileName),
    };
  } catch (err) {
    return {
      ok: false,
      name,
      fileName,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * 3B sahneyi PNG kare olarak kaydet — tek yakalama/yazma yolu.
 *
 * Yakalama varsayılanı `ui/reportExport.captureSceneImage`tir; dinamik import
 * (canlı panelin chunk'ına rapor motoru taşınmasın). Masaüstünde kaydetme
 * diyaloğu, tarayıcıda indirme kullanılır.
 *
 * @param {{name?:string, fileName?:string, caseId?:string}} [target]
 * @param {{capture?:Function, write?:Function, image?:string|null}} [io]
 */
export async function saveStageFrame(target = {}, io = {}) {
  let image = typeof io.image === "string" ? io.image : null;
  if (!image) {
    let capture = io.capture;
    if (typeof capture !== "function") {
      try {
        const mod = await import("../ui/reportExport.js");
        capture = mod.captureSceneImage;
      } catch (err) {
        return { ok: false, reason: `yakalama yüklenemedi: ${err instanceof Error ? err.message : err}` };
      }
    }
    image = typeof capture === "function" ? capture("image/png") : null;
  }
  if (!image) return { ok: false, reason: "sahne çizili değil" };
  const name = stageFrameFileName(target);
  if (isTauriRuntime() || typeof io.write === "function") {
    const write = typeof io.write === "function" ? io.write : saveFileDialog;
    try {
      const saved = await write(image, name, "3B kare (PNG)", ["png"]);
      return saved ? { ok: true, path: saved, name } : { ok: false, cancelled: true, name };
    } catch (err) {
      return { ok: false, name, reason: err instanceof Error ? err.message : String(err) };
    }
  }
  const doc = globalThis.document;
  if (!doc?.createElement) return { ok: false, reason: "tarayıcı indirmesi desteklenmiyor" };
  const link = doc.createElement("a");
  link.href = image;
  link.download = name;
  link.click();
  return { ok: true, name };
}

// Son taranan kütüphane + KAYIT ANALİZİ'nin açtığı kayıt (seçici boşsa o).
let _library = null;
let _opened = null;

/** Paneller kütüphaneyi tazeledikçe desteyi de aynı veriyle besler. */
export function syncRecordingDeck({ library = undefined, opened = undefined } = {}) {
  if (library !== undefined) _library = library;
  if (opened !== undefined) {
    _opened = opened && opened.path
      ? {
        path: String(opened.path).trim(),
        name: normaliseRecordingName(opened.name),
        fileName: String(opened.fileName || recordFileName(opened.path)).trim(),
      }
      : null;
  }
  const names = nameSuggestionsFromLibrary(_library);
  const list = el(DECK_NAME_OPTIONS_ID);
  if (list) {
    if (typeof list.replaceChildren === "function") list.replaceChildren();
    else list.textContent = "";
    for (const name of names) {
      const option = globalThis.document.createElement("option");
      option.value = name;
      list.appendChild?.(option);
    }
  }
  const target = currentDeckTarget();
  const input = el(DECK_NAME_INPUT_ID);
  if (input && globalThis.document?.activeElement !== input) {
    input.value = target?.name || "";
    input.placeholder = target ? "kayda ad ver (ör. kuzey tünel)" : "önce kayıt seç";
    input.disabled = !target;
  }
  return target;
}

/** Seçili kayıt: KAYIT ANALİZİ'nin açtığı kayıt, yoksa destedeki seçim. */
export function currentDeckTarget() {
  const select = el(DECK_SELECT_ID);
  const fromSelect = deckTargetFromLibrary(_library, select?.value);
  if (_opened?.path) {
    const same = fromSelect?.path === _opened.path;
    return same ? { ...fromSelect, name: _opened.name || fromSelect.name } : { ..._opened };
  }
  return fromSelect;
}

async function saveNameNow() {
  const input = el(DECK_NAME_INPUT_ID);
  const note = el(DECK_NAME_NOTE_ID);
  const target = currentDeckTarget();
  if (note && !target) note.textContent = "kayıt seçilmedi — ad yazılamaz";
  if (!target) return;
  const result = await saveDeckRecordingName({ ...target, name: input?.value });
  if (note) note.textContent = deckNameText(result);
  if (result.ok) {
    if (_opened && _opened.path === target.path) _opened.name = result.name;
    if (input) input.value = result.name;
    // Paneller kendi bağlarını kurmaz: ad değişimi tek olayla duyurulur
    // (CANLI 3D listesi ve KAYIT ANALİZİ durumu bu olayı dinler).
    const EventCtor = globalThis.CustomEvent;
    if (typeof EventCtor === "function" && typeof globalThis.document?.dispatchEvent === "function") {
      globalThis.document.dispatchEvent(new EventCtor("recording-deck:renamed", { detail: result }));
    }
    syncRecordingDeck();
  }
}

async function saveFrameNow() {
  const note = el(DECK_FRAME_NOTE_ID);
  const target = currentDeckTarget();
  const result = await saveStageFrame({
    name: target?.name || "",
    fileName: target?.fileName || "",
    caseId: globalThis.document?.getElementById?.("btn-screen-frame-save")?.dataset?.caseId || "",
  });
  if (note) note.textContent = frameSaveText(result);
}

/**
 * Paylaşılan deste düğmelerini ve TEK klavye setini bağla.
 *
 * TEK YOL: rail hangi ölçüm sekmesine girerse girsin yalnız bu fonksiyonu
 * çağırır. Düğüm başına dinleyici `dataset.deckBound`, belge başına klavye
 * dinleyicisi `recordingShortcuts` tarafından bir kez kurulur — sekme
 * değişiminde dinleyici BİRİKMEZ.
 */
export function bindRecordingDeck() {
  bindRecordingShortcuts({ doc: globalThis.document });
  const input = el(DECK_NAME_INPUT_ID);
  if (input && input.dataset?.deckBound !== "1") {
    if (input.dataset) input.dataset.deckBound = "1";
    input.addEventListener?.("change", () => { void saveNameNow(); });
    input.addEventListener?.("keydown", (event) => {
      if (event?.key !== "Enter") return;
      event.preventDefault?.();
      void saveNameNow();
    });
  }
  const nameBtn = el(DECK_NAME_SAVE_ID);
  if (nameBtn && nameBtn.dataset?.deckBound !== "1") {
    if (nameBtn.dataset) nameBtn.dataset.deckBound = "1";
    nameBtn.addEventListener?.("click", () => { void saveNameNow(); });
  }
  const frameBtn = el(DECK_FRAME_SAVE_ID);
  if (frameBtn && frameBtn.dataset?.deckBound !== "1") {
    if (frameBtn.dataset) frameBtn.dataset.deckBound = "1";
    frameBtn.addEventListener?.("click", () => { void saveFrameNow(); });
  }
  // SEÇİM DEĞİŞİNCE "açılan kayıt" hedefi bırakılır: yoksa KAYIT ANALİZİ'nde
  // açılmış eski kayıt, listede başka satır seçilse de hedef kalırdı.
  const select = el(DECK_SELECT_ID);
  if (select && select.dataset?.deckBound !== "1") {
    if (select.dataset) select.dataset.deckBound = "1";
    select.addEventListener?.("change", () => {
      _opened = null;
      syncRecordingDeck();
    });
  }
  syncRecordingDeck();
}

/** Testler için modül durumunu sıfırla (üretimde çağrılmaz). */
export function resetRecordingDeckForTests() {
  _library = null;
  _opened = null;
  resetRecordingShortcutsForTests();
}
