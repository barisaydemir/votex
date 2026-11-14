/**
 * autoRefit.js — 🎯 KADRAJIN OTOMATİK KURULMASI (saf karar).
 *
 * Neden: operatör her yeni ölçümden sonra "🎯 Kadrajı kur" düğmesine basmak
 * zorunda kalıyordu. Düğme KALIR (anında, operatör isteği); burada yalnız
 * "kendiliğinden kurulsun mu?" kararı verilir ve panel aynı yolu
 * (`liveSurface.refitSurface`) çağırır — ikinci bir kadraj hesabı YOK.
 *
 * Karar sırası (ilk uyan sebep döner):
 *   1. `off`          — operatör anahtarı kapattı
 *   2. `empty`        — sahne/çerçeve yok (boş sahaya kadraj kurulmaz)
 *   3. `focus-locked` — radar odağı kilitli (kamera seçili hedefte kalmalı)
 *   4. `unchanged`    — içerik imzası son kadrajla aynı (aynı içeriği iki kez kurma)
 *   5. `framed`       — bu tur zaten kadrajladı (yumuşak uçuş); üstüne ANINDA
 *                       kadraj kurmak hem uçuşu keser hem ÖLÇÜLEN doluluk
 *                       teşhisini siler (`surface.fill`)
 *   6. `gesture`      — operatörün kamera hareketi `idleMs`ten yeni (hareket bitmeden kurma)
 *   7. `throttled`    — son otomatik kadrajdan bu yana `minIntervalMs` geçmedi
 *   8. `ok`           — kur
 *
 * İKİ TETİK (`trigger`):
 *   - `content` — yeni ölçüm geldi (içerik imzası değişti).
 *   - `gesture` — **operatör kamerayı oynatıp DURDU**; veri değişmese de kadraj
 *     BİR KEZ geri kurulur (`gestureReturn`). Bu yol imza/`framed` kapılarını
 *     ATLAR: kadrajın bozulma sebebi veri değil kameradır. Aynı hareket bir kez
 *     tüketilir (panel `autoRefitGestureAt` ile işaretler) — operatör kamerayı
 *     her bırakışında yeniden çekilir, bıraktığı yerde kalmaz.
 *
 * SINIR: bu modül kameraya/yön kuralına DOKUNMAZ; yön operatörün yönüdür
 * (`refitSurface` → `viewDirectionOf`), haritayı kendiliğinden döndürmez.
 */

/** Otomatik kadraj eşikleri (tek kaynak; panel/test bu sabitleri okur). */
export const AUTO_REFIT = Object.freeze({
  /** Operatörün son kamera hareketinden sonra beklenen sakinlik (ms). */
  idleMs: 2500,
  /** İki otomatik kadraj arası en az süre (ms) — her turda kamera zıplamasın. */
  minIntervalMs: 1500,
});

/**
 * İçerik imzası: çerçeve ölçüsü + nokta sayısı. Aynı imza = aynı kadraj.
 * Çerçeve geçersizse boş dizge (imza yok → kadraj kurulmaz).
 */
export function contentSignature(frame, pointCount = 0) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  if (!Number.isFinite(widthM) || !Number.isFinite(lengthM) || widthM <= 0 || lengthM <= 0) {
    return "";
  }
  const points = Math.max(0, Math.round(Number(pointCount) || 0));
  return `${Math.round(widthM * 100)}x${Math.round(lengthM * 100)}/${points}`;
}

/**
 * Otomatik kadraj kararı.
 *
 * @param {{enabled?:boolean, hasContent?:boolean, signature?:string,
 *   lastSignature?:string, focusLocked?:boolean, reframed?:boolean,
 *   gestureReturn?:boolean, idleMs?:number, sinceLastMs?:number,
 *   idleLimitMs?:number, minIntervalMs?:number}} [input]
 *   `gestureReturn`: operatör son kadrajdan SONRA kamerayı oynattı ve o hareket
 *   henüz tüketilmedi.
 *   `idleMs` / `sinceLastMs` verilmezse "hiç hareket/kadraj yok" sayılır
 *   (`Infinity` → engellemez).
 * @returns {{refit:boolean, reason:"off"|"empty"|"focus-locked"|"unchanged"|"framed"|"gesture"|"throttled"|"ok", trigger?:"content"|"gesture"}}
 */
export function shouldAutoRefit({
  enabled = true,
  hasContent = false,
  signature = "",
  lastSignature = "",
  focusLocked = false,
  reframed = false,
  gestureReturn = false,
  idleMs = Number.POSITIVE_INFINITY,
  sinceLastMs = Number.POSITIVE_INFINITY,
  idleLimitMs = AUTO_REFIT.idleMs,
  minIntervalMs = AUTO_REFIT.minIntervalMs,
} = {}) {
  if (enabled === false) return { refit: false, reason: "off" };
  if (!hasContent || !signature) return { refit: false, reason: "empty" };
  if (focusLocked) return { refit: false, reason: "focus-locked" };
  const idle = Number.isFinite(idleMs) ? idleMs : Number.POSITIVE_INFINITY;
  const since = Number.isFinite(sinceLastMs) ? sinceLastMs : Number.POSITIVE_INFINITY;
  // OPERATÖR HAREKETİ: veri değişmese de bir kez geri kur (imza/framed kapısı
  // bu yolda ATLANIR — kadrajı bozan şey veri değil, kameranın taşınmasıdır).
  if (gestureReturn) {
    if (idle < idleLimitMs) return { refit: false, reason: "gesture" };
    if (since < minIntervalMs) return { refit: false, reason: "throttled" };
    return { refit: true, reason: "ok", trigger: "gesture" };
  }
  if (signature === lastSignature) return { refit: false, reason: "unchanged" };
  // Bu tur YUMUŞAK kadraj kurduysa üstüne anında kadraj kurulmaz: uçuş kesilir
  // ve ölçülen doluluk teşhisi (`live-frame-note` · dikey %N) silinirdi.
  if (reframed) return { refit: false, reason: "framed" };
  if (idle < idleLimitMs) return { refit: false, reason: "gesture" };
  if (since < minIntervalMs) return { refit: false, reason: "throttled" };
  return { refit: true, reason: "ok", trigger: "content" };
}

/**
 * PANEL SATIRI — otomatik kadraj TETİKLENDİĞİNDE yazılan metin.
 *
 * Operatör "kendiliğinden kuruldu mu?" sorusunu panelden okuyabilmeli
 * (operatör isteği): hangi sebeple kurulduğu ve ÖLÇÜLEN doluluk yazılır.
 *
 * @param {{trigger?:"content"|"gesture", percent?:number|null}} [input]
 *   `percent`: `liveStream.fillPercent`in verdiği ÖLÇÜLEN dikey doluluk.
 * @returns {string} tek satır (boşluk yok)
 */
export function autoRefitText({ trigger = "content", percent = null } = {}) {
  const head = trigger === "gesture"
    ? "🎯 otomatik kadraj · kamera durdu"
    : "🎯 otomatik kadraj · yeni ölçüm";
  const value = Number(percent);
  const fill = Number.isFinite(value) && value > 0 ? ` · dikey %${Math.round(value)}` : "";
  return `${head}${fill}`;
}

/**
 * PANEL SATIRI — operatör kamerayı oynattı, kadraj `idleLimitMs` sonra kurulacak.
 * Anahtar kapalıyken çağrılmaz (kapalıyken "kurulacak" denmez).
 */
export function autoRefitWaitText(idleLimitMs = AUTO_REFIT.idleMs) {
  const seconds = (Math.max(0, Number(idleLimitMs) || 0) / 1000).toFixed(1).replace(".", ",");
  return `🎯 otomatik: kamera hareket etti — ${seconds} s sonra kadraj kurulacak`;
}
