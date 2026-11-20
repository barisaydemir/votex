/**
 * fieldMode.js — SAHA/TABLET KATMANI (K1+K2): yalnız dokunmatik + dar ekranda.
 *
 * Neden ayrı modül: masaüstü arayüzü HİÇ değişmesin. Karar burada verilir ve
 * gövdeye tek bir işaret yazılır (`body[data-saha="1"]`); stillerin tamamı o
 * işarete bağlıdır. Masaüstünde `(pointer: coarse)` eşleşmediği için işaret
 * YAZILMAZ → CSS bloğu tek kural bile uygulamaz.
 *
 * Neden yalnız `pointer: coarse`: tablet genişliği 1366'yı aşabiliyor; birincil
 * işaretçi dokunmatikse cihaz tablet sayılır. Test/görsel ölçüm
 * için `?saha=1` (zorla aç) ve `?saha=0` (zorla kapat) vardır. Windows 10
 * tablette tarayıcı birincil işaretçiyi `fine` bildirebiliyor; aynı kapı
 * `?tablet=1` / `?tablet=0` ile de açılıp kapanır (üretimde operatörün bunları
 * kullanması gerekmez, yalnız işaretçi raporu yanıltıcıysa).
 *
 * Kapsam (bilinçli, dar): yerleşim (3B ilk ekran, paneller alt şerit) + ray ve
 * masaüstüne ait başlık düğmelerinin gizlenmesi + "saha" çipi. Burada YENİ bir
 * panel/liste/sayaç üretilmez; var olan yüzeyler yalnız yeniden yerleştirilir.
 */

/**
 * Tablet/saha ölçütü — tek kaynak (CSS yorumunda da aynı sorgu yazılı).
 *
 * `pointer: coarse` TEK BAŞINA yeter: dokunmatik tablette genişlik 1366'yı
 * aşabiliyor (yatay iPad Pro 1366+), o yüzden genişlik koşulu kaldırıldı.
 * Birincil işaretçisi fare/iz kapadı olan masaüstü dokunmatik ekranlar saha
 * kipine girmez; `?saha=0` her durumda kapatır.
 */
export const FIELD_MEDIA = "(pointer: coarse)";

/** Saha eylem çubuğu: yalnız saha katmanında görünür (HTML'de varsayılan `hidden`). */
export const FIELD_ACTION_BAR_ID = "saha-action-bar";

/** Saha/tablet katmanında açık kalan modüller (masaüstü sekmeleri gizlenir). */
export const FIELD_MODULES = Object.freeze(["live", "radar"]);

/** Açılış modülü — 3D RADAR'a geçiş ray düğmesinden yapılır. */
export const FIELD_MODULE = FIELD_MODULES[0];

/** Saha katmanında gizlenen modüller — index.html ray kimlikleriyle aynı. */
export const FIELD_HIDDEN_MODULES = Object.freeze([
  "image",
  "csv",
  "legacy",
  "tools",
  "hybrid",
  "sys",
]);

/** Saha çipinin kimliği (index.html + CSS aynı kimliği okur). */
export const FIELD_CHIP_ID = "saha-chip";

/**
 * Saha katmanı açık mı?
 *
 * Sıra: açık zorlama (`?saha=1`) → kapalı zorlama (`?saha=0`) → medya sorgusu.
 * Medya API'si yoksa/okunamıyorsa **kapalı** kabul edilir: bilinmeyen ortamda
 * masaüstü düzenini bozmak, saha düzenini kaçırmaktan daha pahalıdır.
 *
 * @param {{search?:string|null, matchMedia?:((q:string)=>MediaQueryList|null)|null}} [options]
 * @returns {boolean}
 */
export function fieldModeActive({ search = null, matchMedia = null } = {}) {
  const query = new URLSearchParams(search ?? globalThis.location?.search ?? "");
  // Windows 10 tablet tarayıcısı `pointer: fine` bildirebilir: açık zorlama
  // medya sorgusundan ÖNCE gelir, böylece aynı sahne iki işaretçi raporunda da açılır.
  const tablet = query.get("tablet");
  if (tablet === "1") return true;
  if (tablet === "0") return false;
  const forced = query.get("saha");
  if (forced === "1") return true;
  if (forced === "0") return false;
  const media =
    matchMedia ?? globalThis.window?.matchMedia?.bind(globalThis.window) ?? null;
  if (typeof media !== "function") return false;
  try {
    return Boolean(media(FIELD_MEDIA)?.matches);
  } catch {
    return false;
  }
}

/**
 * Kararı gövdeye uygula: açıksa `data-saha="1"`, kapalıysa alan SİLİNİR.
 *
 * Silme önemli: masaüstünde önceki oturumdan kalan bir işaret kalmamalı.
 *
 * @param {{root?: Document, search?:string|null,
 *   matchMedia?:((q:string)=>MediaQueryList|null)|null}} [options]
 * @returns {boolean} saha katmanı açık mı
 */
export function applyFieldMode({ root = globalThis.document, ...options } = {}) {
  const active = fieldModeActive(options);
  const body = root?.body;
  if (body?.dataset) {
    if (active) body.dataset.saha = "1";
    else delete body.dataset.saha;
  }
  // Eylem çubuğu masaüstünde DOM'da kalır ama görünmez; görünürlük kararı
  // gövde işaretiyle AYNI yerden verilir (ikinci bir medya sorgusu yok).
  const actionBar = root?.getElementById?.(FIELD_ACTION_BAR_ID);
  if (actionBar) actionBar.hidden = !active;
  return active;
}

/**
 * Gövde işareti okunur — CSS ile AYNI kaynak (`body[data-saha="1"]`).
 *
 * Saha katmanına bağlı davranış (ör. K3 kart şeridinin dokunuş kuralı) bu
 * işareti okur; medya sorgusunu ikinci kez değerlendirmez, böylece karar ile
 * görünüm ayrışamaz.
 *
 * @param {{body?: {dataset?: Record<string, string>}}} [root]
 * @returns {boolean}
 */
export function fieldModeOn(root = globalThis.document) {
  return root?.body?.dataset?.saha === "1";
}
