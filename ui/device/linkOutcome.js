/**
 * linkOutcome.js — BAĞLANTI SONUCUNU yorumlayan tek kural (saf + testli).
 *
 * Neden ayrı bir modül: iki taşıma sonucu FARKLI biçimde döner ve panel bunları
 * ayrı ayrı okuduğu için başarısız BLE bağlantısı "Bağlandı" diye yazılıyordu.
 *
 *   BLE (`bt_connect`)  → `{ status?, trace: { error? }, services }`
 *                         Başarısızlıkta `status` alanı HİÇ gelmez
 *                         (`skip_serializing_if`), sebep `trace.error`dadır.
 *   SERİ (`link_connect`) → açılış hatası `Err` olarak döner (invoke reddedilir);
 *                         başarıda `DeviceLinkStatus` (connected/port/baud).
 *
 * 0.4.415'te ÖLÇÜLDÜ: cihaz yokken "Bağlan" basıldığında durum satırı
 * "Bağlandı — KAYIT" yazarken sağlık satırı "Bağlı değil" diyordu; yani başarı
 * iddiası kanıtsızdı (panel `out.error` arıyordu, hata ise `trace.error`daydı).
 *
 * KURAL: BAŞARI KANIT İSTER — bir durum nesnesi ve `connected === true`.
 * Kanıt yoksa bağlantı kurulmamıştır; sebep yazılır, "bağlandı" DENMEZ.
 * Sebep yoksa uydurulmaz: sebep bildirilmediği söylenir.
 */

/** Sebep hiçbir yerde yazmıyorsa panelin yazacağı cümle (uydurma sebep yok). */
export const LINK_FAILURE_REASON = "Bağlantı kurulamadı — sebep bildirilmedi";

/** Yalnız boş olmayan metin sebep sayılır (sayı/nesne/boşluk sebep değildir). */
function reasonText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Bağlantı sonucunu TEK biçime çevirir.
 *
 * @param {object|null|undefined} result — `bt_connect` / `link_connect` yanıtı
 * @returns {{connected:boolean, reason:string|null, status:object|null}}
 *   `connected` true ise `status` dolu ve `reason` null; değilse tersi.
 */
export function readLinkOutcome(result) {
  if (!result || typeof result !== "object") {
    return { connected: false, reason: LINK_FAILURE_REASON, status: null };
  }
  // Durum nesnesi: BLE'de `status` altındadır, seride sonucun KENDİSİDİR.
  // (BLE başarısızlığında `status` alanı hiç gelmez → sonuç nesnesi okunur ve
  // `connected` bulunamaz, yani başarı iddiası doğmaz.)
  const status = result.status && typeof result.status === "object" ? result.status : result;
  // Truthy yeterli DEĞİL: yalnız boolean `true` başarı kanıtıdır ("true"/1 değil).
  if (status.connected === true) return { connected: true, reason: null, status };

  const reason =
    reasonText(status.lastError) ||
    reasonText(result.trace && result.trace.error) ||
    reasonText(result.error) ||
    LINK_FAILURE_REASON;
  return { connected: false, reason, status: null };
}
