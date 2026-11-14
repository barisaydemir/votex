/**
 * stageFullscreen.js — TABLET (saha kipi) için 3B sahneyi tam ekran göster.
 *
 * NEDEN YEREL API DEĞİL: `requestFullscreen()` bu uygulamanın WebView'inde
 * (ve gömülü tarayıcı önizlemelerinde) sessizce reddediliyor — söz çözülüyor
 * ama `fullscreenElement` boş kalıyor, düğme hiçbir şey yapmıyordu (ölçüldü).
 * Bu yüzden tam ekran, `body.stage-3d-fullscreen` sınıfıyla CSS kaplamasıdır:
 * `#viewer` görünüm alanını doldurur, tarayıcı izni gerekmez, her tablette
 * aynı davranır. Kapanış: düğme veya Escape.
 *
 * Masaüstünde düğme GİZLİDİR: saha kipi (`body[data-saha="1"]`) yoksa
 * `syncStageFullscreenButton` düğmeyi `hidden` yapar.
 */

export const STAGE_FULLSCREEN_ID = "btn-live-stage-fullscreen";
export const STAGE_HOST_ID = "viewer";
/** Tam ekran kaplama sınıfı (CSS: `body.stage-3d-fullscreen #viewer`). */
export const STAGE_FULLSCREEN_CLASS = "stage-3d-fullscreen";

/** Düğme yazısı — aktifken çıkışı söyler. */
export function stageFullscreenLabel(active) {
  return active ? "✕ Tam ekranı bırak" : "⛶ Tam ekran";
}

/** Şu an tam ekran kaplamasında mı? */
export function stageFullscreenActive(doc = globalThis.document) {
  return doc?.body?.classList?.contains?.(STAGE_FULLSCREEN_CLASS) === true;
}

/**
 * Tam ekranda #viewer'ı geçici olarak `body` altına taşı.
 *
 * Neden: sahne kabının ebeveyninde CSS dönüşümü var; `position: fixed` o
 * durumda VIEWPORT'a değil ebeveyne göre konumlanıyor ve kaplama kayıyordu
 * (ölçüldü: 451×718 boyuta rağmen x=8, y=−250). `body` altında fixed gerçekten
 * görünüm alanını doldurur. Çıkışta düğüm ESKİ yerine geri konur.
 */
function moveHostToBody(doc) {
  const host = doc?.getElementById?.(STAGE_HOST_ID);
  const body = doc?.body;
  if (!host || !body?.appendChild) return null;
  if (host.parentNode === body) return null;
  const home = { parent: host.parentNode, next: host.nextSibling || null };
  host.__fullscreenHome = home;
  body.appendChild(host);
  return home;
}

/** Kaplamadan çıkarken #viewer'ı eski yerine geri koy. */
function restoreHost(doc) {
  const host = doc?.getElementById?.(STAGE_HOST_ID);
  const home = host?.__fullscreenHome;
  if (!host || !home?.parent) return false;
  try {
    home.parent.insertBefore(host, home.next && home.next.parentNode === home.parent ? home.next : null);
  } catch {
    home.parent.appendChild(host);
  }
  delete host.__fullscreenHome;
  return true;
}

/** 3B tuvalin yeni boyuta geçmesi için sahneye yeniden boyut olayı gönder. */
function nudgeResize(doc) {
  try {
    const win = doc?.defaultView;
    if (!win) return;
    win.dispatchEvent(new win.Event("resize"));
  } catch {
    // Boyut olayı yoksa çizim bir sonraki karede kendi ölçüsünü alır.
  }
}

/**
 * Tam ekranı aç/kapat ve düğmeyi senkronla.
 * @returns {boolean} yeni durum
 */
export function setStageFullscreen(doc = globalThis.document, active = false) {
  const body = doc?.body;
  if (!body?.classList) return false;
  const on = active === true;
  if (typeof body.classList.toggle === "function") {
    body.classList.toggle(STAGE_FULLSCREEN_CLASS, on);
  } else if (on) {
    body.classList.add(STAGE_FULLSCREEN_CLASS);
  } else {
    body.classList.remove?.(STAGE_FULLSCREEN_CLASS);
  }
  if (on) moveHostToBody(doc);
  else restoreHost(doc);
  syncStageFullscreenButton({ doc });
  nudgeResize(doc);
  return on;
}

/** Tam ekranı açar/kapatır. @returns {boolean} yeni durum */
export function toggleStageFullscreen(doc = globalThis.document) {
  return setStageFullscreen(doc, !stageFullscreenActive(doc));
}

/**
 * Düğmeyi ortama göre senkronla: yalnız saha kipinde görünür.
 * @returns {{field:boolean, active:boolean}|null}
 */
export function syncStageFullscreenButton({ doc = globalThis.document } = {}) {
  const button = doc?.getElementById?.(STAGE_FULLSCREEN_ID) || null;
  if (!button) return null;
  const field = doc?.body?.dataset?.saha === "1";
  const active = stageFullscreenActive(doc);
  button.hidden = !field;
  button.textContent = stageFullscreenLabel(active);
  button.title = active
    ? "Tam ekrandan çık (3B sahne)"
    : "3B sahneyi tam ekran göster (tablet)";
  return { field, active };
}

/** Düğmeyi + Escape'i bağla (idempotent); masaüstünde düğme gizli kalır. */
export function bindStageFullscreen({ doc = globalThis.document } = {}) {
  const button = doc?.getElementById?.(STAGE_FULLSCREEN_ID) || null;
  if (!button || button.dataset?.bound === "1") return false;
  button.dataset.bound = "1";
  button.addEventListener?.("click", () => {
    toggleStageFullscreen(doc);
  });
  doc?.addEventListener?.("keydown", (event) => {
    if (event?.key !== "Escape") return;
    if (!stageFullscreenActive(doc)) return;
    setStageFullscreen(doc, false);
  });
  syncStageFullscreenButton({ doc });
  return true;
}
