/**
 * screenActions.js — ÜÇ ÖLÇÜM EKRANININ ORTAK EYLEM ÇUBUĞU.
 *
 * CANLI 3D · 3D RADAR · KAYIT ANALİZİ aynı sol panelde yaşar; düğmeleri ise
 * farklı yerlerde, farklı adlarla ve farklı kümelerdeydi ("🎯 Kadrajı kur" /
 * "⛶ Veriye sığdır" / "⛶ Tümünü sığdır"; temizleme yalnız canlıda; analiz
 * yalnız canlıda...). Bu modül EYLEMİ tek standarda indirir:
 *
 *   sıra   : Sığdır · Temizle · Analiz et · CSV   (dört düğme, hep aynı)
 *   etiket : ikon + ad (bu dosyadan; panel kendi etiketini yazmaz)
 *   işlev  : panelin KENDİ kanonik yolu (kopya yok)
 *
 * Kayıt destesi (`#screen-record-group`: ad + 🖼 kare + oynatma) zaten üç
 * ekranda aynı bloktur; çubuk onun altında durur ve yalnız EYLEMLERİ
 * standartlaştırır. Kare eylemi destede olduğu için burada TEKRAR EDİLMEZ.
 *
 * KURAL: `index.html` düğmeleri BOŞ metinle taşır; metni/ipucunu
 * `paintScreenActions` yazar. İşlevi panel bağlar (`data-action` yuvasına) ve
 * açık/kapalı durumunu panelin KENDİ ölçütü yazar — bu modül düğmenin
 * `disabled` durumuna dokunmaz (ikinci bir durum yazma yolu yok; hangi
 * düğmenin ne zaman açılacağı ölçümün sahibinde kalır).
 */

/** Kanonik eylemler — sıra, ikon, etiket ve ipucu panelde tekrar edilmez. */
export const SCREEN_ACTIONS = Object.freeze([
  Object.freeze({
    key: "fit",
    icon: "⛶",
    label: "Sığdır",
    title: "Kamerayı ölçülen içeriğe sığdır (tek seferlik)",
  }),
  Object.freeze({
    key: "clear",
    icon: "🧹",
    label: "Temizle",
    title: "Bu ekranın çizdiği ölçüm sonucunu kaldır",
  }),
  Object.freeze({
    key: "analyze",
    icon: "▶",
    label: "Analiz et",
    title: "Eldeki ölçümü yeniden analiz et",
  }),
  Object.freeze({
    key: "csv",
    icon: "🧾",
    label: "CSV",
    title: "Ölçülen tespitleri CSV olarak dışa aktar",
  }),
]);

/**
 * Üç çubuğun etiket/ipucunu kanonik modelden basar.
 *
 * Var olan düğüm GÜNCELLENİR (yeniden kurulmaz); DOM'suz ortamda sessizce
 * döner. Panel metin yazmaz — böylece üç ekranın etiketi ayrışamaz.
 *
 * @param {Document|null} doc
 */
export function paintScreenActions(doc = globalThis.document) {
  const hosts = doc?.querySelectorAll?.("[data-screen-actions]");
  if (!hosts) return;
  for (const host of hosts) {
    for (const action of SCREEN_ACTIONS) {
      const btn = host.querySelector?.(`[data-action="${action.key}"]`);
      if (!btn) continue;
      const text = `${action.icon} ${action.label}`;
      if (btn.textContent !== text) btn.textContent = text;
      if (btn.title !== action.title) btn.title = action.title;
      btn.setAttribute?.("aria-label", `${action.label} — ${action.title}`);
    }
  }
}
