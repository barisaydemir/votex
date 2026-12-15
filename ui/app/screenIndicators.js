/**
 * screenIndicators.js — ÜÇ ÖLÇÜM EKRANININ STANDART GÖSTERGE ŞERİDİ.
 *
 * CANLI 3D · 3D RADAR · KAYIT ANALİZİ aynı sol panelde yaşar ama durum
 * satırları farklı yerlerde, farklı sırada ve farklı renklerdeydi. Bu modül
 * göstergeyi TEK standarda indirir:
 *
 *   sıra   : KAYNAK · KAYIT · OYNATMA · ANALİZ · BULGU   (beş yuva, hep aynı)
 *   durum  : idle · ok · live · busy · warn · error        (renk tek yerden)
 *   metin  : kısa değer (tooltip tam cümleyi taşır)
 *
 * KURAL: panel kendi "yeşil/kırmızı" sınıfını ya da kendi yuva listesini
 * YAZMAZ. Değeri üretir (`indicatorRow`), boyamayı `paintIndicators` yapar;
 * renkler `styles.css`teki `[data-state]` kurallarındadır.
 *
 * Durum metinden de türetilebilir (`indicatorStateFromText`): ekranlar mevcut
 * durum satırlarını (tek kaynak) zaten yazıyor; ikinci bir hüküm kurmadan aynı
 * cümleden renk seçilir.
 */

/** Kanonik yuvalar — sıra ve etiket panelde tekrar edilmez. */
export const INDICATOR_SLOTS = Object.freeze([
  Object.freeze({ key: "source", label: "KAYNAK", icon: "◉" }),
  Object.freeze({ key: "record", label: "KAYIT", icon: "⏺" }),
  Object.freeze({ key: "replay", label: "OYNATMA", icon: "▶" }),
  Object.freeze({ key: "analysis", label: "ANALİZ", icon: "🔎" }),
  Object.freeze({ key: "findings", label: "BULGU", icon: "🎯" }),
]);

/** İzinli durumlar (değerler CSS `[data-state]` ile birebir). */
export const INDICATOR_STATES = Object.freeze([
  "idle",
  "ok",
  "live",
  "busy",
  "warn",
  "error",
]);

/** Bilinmeyen durum güvenli tarafa düşer (renk uydurulmaz). */
export function normaliseIndicatorState(value) {
  const state = String(value ?? "").trim().toLowerCase();
  return INDICATOR_STATES.includes(state) ? state : "idle";
}

/** Yuva tanımı (bilinmeyen anahtar kendi etiketiyle gelir — yuva uydurulmaz). */
export function indicatorSlot(key) {
  const found = INDICATOR_SLOTS.find((slot) => slot.key === key);
  if (found) return { ...found };
  const name = String(key ?? "").trim();
  return { key: name, label: (name || "?").toUpperCase(), icon: "•" };
}

/**
 * Tek gösterge modeli.
 *
 * @param {string} key — `INDICATOR_SLOTS` anahtarı
 * @param {{state?:string, text?:string, title?:string}} [value]
 * @returns {{key:string,label:string,icon:string,state:string,text:string,title:string}}
 */
export function indicatorChip(key, value = {}) {
  const slot = indicatorSlot(key);
  const text = String(value?.text ?? "").trim() || "—";
  const title = String(value?.title ?? "").trim() || text;
  return {
    key: slot.key,
    label: slot.label,
    icon: slot.icon,
    state: normaliseIndicatorState(value?.state),
    text,
    title,
  };
}

/**
 * Kanonik sırada beş yuva — eksik yuva "—" olarak DOLDURULUR.
 * Böylece her ekranda aynı beş gösterge durur; boş kalan yuva gizlenmez
 * (gizlenirse "hangi ekranda ne var" sorusu yine kaybolur).
 *
 * @param {Record<string, {state?:string, text?:string, title?:string}>} [values]
 */
export function indicatorRow(values = {}) {
  return INDICATOR_SLOTS.map((slot) => indicatorChip(slot.key, values?.[slot.key] || {}));
}

/**
 * Mevcut durum cümlesinden gösterge durumu.
 *
 * Yeni bir hüküm ÜRETMEZ: yalnız cümledeki işaretleri/sözcükleri okur
 * (`⚠`, `●`, "bağlı", "hazır", "okunamadı"). Bilinmeyen cümle `idle` kalır —
 * "çalışıyor" iddiası cümlede yoksa yazılmaz.
 *
 * @param {unknown} text
 * @param {{active?:boolean}} [options] `active`: çağıran ölçtüğü canlı durumu biliyor
 */
export function indicatorStateFromText(text, { active = false } = {}) {
  const line = String(text ?? "");
  if (!line.trim()) return "idle";
  if (/⚠|hata|başarısız|okunamadı|yarıda|açılamadı/i.test(line)) return "warn";
  if (active || /●|oynatılıyor|kayıt sürüyor/i.test(line)) return "live";
  if (/✓|hazır|tamam|bağlı|yüklendi|kaydedildi/i.test(line)) return "ok";
  return "idle";
}

/** Kısa bayt/ölçü metni — gösterge satırı için (0 → "0 B"). */
export function indicatorCountText(count, unit = "") {
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 0) return "—";
  const rounded = Math.round(n);
  return unit ? `${rounded} ${unit}` : String(rounded);
}

/**
 * Gösterge şeridini DOM'a basar (beş yuva, kanonik sıra).
 *
 * Var olan düğüm GÜNCELLENİR (her turda yeniden kurulmaz): canlı ekranlarda
 * bu fonksiyon sık çağrılır, `innerHTML` yeniden yazımı gereksiz reflow
 * üretirdi. Düğüm yoksa kurulur; DOM'suz ortamda yalnız model döner.
 *
 * @param {Element|null} host — `[data-indicators]` kabı
 * @param {Record<string, object>} [values]
 * @returns {Array<object>} basılan model (test/teşhis için)
 */
export function paintIndicators(host, values = {}) {
  const row = indicatorRow(values);
  if (!host || typeof host.querySelector !== "function") return row;
  const doc = host.ownerDocument || globalThis.document;
  for (const chip of row) {
    let el = host.querySelector(`[data-indicator="${chip.key}"]`);
    if (!el) {
      el = doc?.createElement?.("span");
      if (!el) continue;
      el.className = "screen-indicator";
      el.dataset.indicator = chip.key;
      el.innerHTML = '<i aria-hidden="true"></i><b></b><span class="ind-value"></span>';
      host.appendChild?.(el);
    }
    el.dataset.state = chip.state;
    el.title = chip.title;
    el.setAttribute?.("aria-label", `${chip.label}: ${chip.text}`);
    const iconEl = el.querySelector?.("i");
    const labelEl = el.querySelector?.("b");
    const valueEl = el.querySelector?.(".ind-value");
    if (iconEl) iconEl.textContent = chip.icon;
    if (labelEl) labelEl.textContent = chip.label;
    if (valueEl) valueEl.textContent = chip.text;
  }
  return row;
}
