/**
 * PIN'li eşleşme rehberi — cihaz PIN istiyor, UYGULAMA PIN YAZAMAZ (saf + testli).
 *
 * Saha (2026-12-03): operatör "bir cihazda Bluetooth'ta PIN'li giriş var, o yüzden
 * bağlanamıyoruz ya da cihaz görünmüyor" dedi — adı **ELIC V2**, PIN **1234**.
 *
 * ÖLÇÜLEN iki durum AYRIdır ve ikisi de bu modülden okunur:
 *  1. CİHAZ GÖRÜNMÜYOR: BLE taraması (`bt_link::scan`) yalnız BLE reklamı yapan
 *     çevre birimlerini listeler (btleplug `Central::peripherals`). Bluetooth
 *     CLASSIC (SPP) cihaz reklam yayınlamaz → BLE listesinde görünmez;
 *     eşleştikten sonra `Standart Seri Bağlantı Noktası (COMx)` olarak
 *     `serial_link::list_ports`ta görünür.
 *  2. BAĞLANILAMIYOR: PIN'li cihaza bağlantı, eşleşme yapılmadan Windows
 *     tarafından reddedilir (ör. `0x80070005` E_ACCESSDENIED). btleplug'ta
 *     PIN/pairing API'si YOK (0.11: tarama · bağlanma · servis · abonelik) —
 *     PIN penceresi Windows'undur.
 *
 * Bu yüzden uygulama PIN'i KENDİSİ girmez; operatöre ad + PIN ile TEK SEFERLİK
 * eşleştirme adımlarını ve eşleştikten sonra hangi yolu kullanacağını yazar.
 * Varsayılan cihaz operatörün bildirdiğidir (`DEFAULT_PAIR_DEVICE`); başka cihaz
 * için ad/PIN argümanla verilir.
 *
 * Kurallar:
 *  - Metin ÖLÇÜLENDEN yazılır: "eşleştirildi" iddiası yok, yalnız yol.
 *  - Tek satır (`pairGuideText`) panel içindir; adımlar (`pairGuideLines`)
 *    tooltip/günlük içindir — panelde ikinci bir biçim kuralı yazılmaz.
 *  - Hata metni eşleşme hatası DEĞİLSE ipucu üretilmez (uydurma teşhis yok).
 */

/** Operatörün bildirdiği saha cihazı ve PIN'i (2026-12-03). */
export const DEFAULT_PAIR_DEVICE = Object.freeze({ name: "ELIC V2", pin: "1234" });

/** PIN penceresi Windows'undur — uygulama PIN yazamaz (panel/günlük metni). */
export const PIN_ENTRY_NOTE =
  "PIN penceresini Windows açar — uygulama PIN yazamaz, yalnız eşleştirme durumunu bildirir";

/**
 * OS eşleştirme/kimlik hatası imleri — ÖLÇÜLEN platform hata metinleri.
 *
 * Windows WinRT GATT bağlantısı eşleşme yokken `E_ACCESSDENIED` (0x80070005),
 * eski/yok eşleşmede `ERROR_NOT_FOUND` (0x80070490), yanlış PIN'de
 * `ERROR_LOGON_FAILURE` (0x8007052E) döndürür; btleplug bu metni
 * `Bağlanılamadı: …` içine koyar. Türkçe Windows metinleri de okunur.
 */
const AUTH_MARKERS = Object.freeze([
  "0x80070005",
  "0x80070490",
  "0x8007052e",
  "access is denied",
  "access denied",
  "authentication",
  "not authorized",
  "insufficient authentication",
  "insufficient encryption",
  "pairing",
  "eşleştir",
  "kimlik doğrulama",
  "yetkilendirme",
]);

/** Boş olmayan metin (sayı/nesne metin sayılmaz). */
function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * İm karşılaştırma normalizasyonu — TEK kapı.
 *
 * Türkçe büyük harf tuzağı: `"İ".toLowerCase()` → `i` + birleşik nokta
 * (U+0307) verir, yani `"EŞLEŞTİRME"` → `"eşleşti̇rme"` olur ve `"eşleştir"`
 * imi EŞLEŞMEZ. Aynı şekilde `toLocaleLowerCase("tr")` `I`yı `ı` yapar ve
 * `"ACCESS IS DENIED"` imi kaybolur. Bu yüzden hem metin hem imler aynı
 * `fold`tan geçer: küçük harf + ayrıştırma + birleşik işaretlerin atılması.
 * @param {string} value
 * @returns {string}
 */
function fold(value) {
  return String(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "");
}

/** Ad/PIN: boş argüman varsayılana düşer (sessiz boş ad yazılmaz). */
function deviceOf({ name, pin } = {}) {
  return {
    name: text(name) || DEFAULT_PAIR_DEVICE.name,
    pin: text(pin) || DEFAULT_PAIR_DEVICE.pin,
  };
}

/**
 * Eşleştirme adımı (platforma göre YOL; iddia değil).
 * @returns {string}
 */
function pairStep(platform, name, pin) {
  if (platform === "darwin") {
    return `Sistem Ayarları → Bluetooth → ${name} yanında Eşleştir → PIN ${pin}`;
  }
  if (platform === "linux") {
    return `Bluetooth ayarları → Yeni cihaz → ${name} → PIN ${pin}`;
  }
  return `Windows → Ayarlar → Bluetooth ve cihazlar → Cihaz ekle → ${name} → PIN ${pin}`;
}

/**
 * Eşleştikten sonraki bağlanma yolu (taşıma operatörün seçimidir).
 * @returns {string}
 */
function afterStep(transport) {
  return transport === "serial"
    ? "Seri port (COM / SPP) → ⟳ Portları Yenile → Tüm Portları Dene"
    : "Cihaz Ara (BLE); Classic/SPP cihazsa Seri port (COM / SPP) → ⟳ Portları Yenile";
}

/**
 * Hata metni eşleşme/kimlik hatası mı — ÖLÇÜLEN imlerle.
 *
 * @param {string} message — Rust `trace.error` / `lastError` metni
 * @param {{name?:string, pin?:string}} [device]
 * @returns {string} operatöre yol yazan ipucu; eşleşme hatası değilse `""`
 */
export function pairingFailureHint(message, device = {}) {
  const raw = text(message);
  if (!raw) return "";
  const lower = fold(raw);
  if (!AUTH_MARKERS.some((marker) => lower.includes(fold(marker)))) return "";
  const { name, pin } = deviceOf(device);
  return `eşleşme gerekli: Windows'ta ${name} cihazını PIN ${pin} ile eşleştirin, sonra yeniden bağlanın`;
}

/**
 * Eşleştirme adımları (tooltip/günlük için; panel satırı `pairGuideText`).
 *
 * @param {{name?:string, pin?:string, platform?:string, transport?:string}} [options]
 * @returns {string[]} 3 satır: eşleştir · bağla · not
 */
export function pairGuideLines({
  name,
  pin,
  platform = "win32",
  transport = "ble",
} = {}) {
  const device = deviceOf({ name, pin });
  return [
    `1) Eşleştir: ${pairStep(platform, device.name, device.pin)}`,
    `2) Bağla: ${afterStep(transport)}`,
    `3) Not: ${PIN_ENTRY_NOTE}`,
  ];
}

/**
 * Panelin TEK satırı: ad + PIN + eşleştirme yolu + sonraki yol.
 *
 * Örnek: `ELIC V2 PIN'li eşleşme — Windows → Ayarlar → Bluetooth ve cihazlar →
 * Cihaz ekle → ELIC V2 → PIN 1234 · sonra Cihaz Ara (BLE); Classic/SPP cihazsa
 * Seri port (COM / SPP) → ⟳ Portları Yenile`
 *
 * @param {{name?:string, pin?:string, platform?:string, transport?:string}} [options]
 * @returns {string} tek satır (satır sonu YOK)
 */
export function pairGuideText({
  name,
  pin,
  platform = "win32",
  transport = "ble",
} = {}) {
  const device = deviceOf({ name, pin });
  return (
    `${device.name} PIN'li eşleşme — ` +
    `${pairStep(platform, device.name, device.pin)} · ` +
    `sonra ${afterStep(transport)}`
  );
}

/**
 * Tarama boşken panelin satırı: cihaz yokluğu iki duruma AYRILIR.
 *
 * Boş BLE listesi "cihaz yok" değildir: yalnız BLE reklamı yapan cihazlar
 * listelenir, Classic/SPP cihaz eşleşmeden görünmez.
 *
 * @param {{name?:string, pin?:string, platform?:string, transport?:string}} [options]
 * @returns {string}
 */
export function emptyScanText(options = {}) {
  const guide = pairGuideText(options);
  return (
    `Cihaz görünmedi — BLE taraması yalnız reklam yapan cihazları listeler; ` +
    `Classic/SPP cihaz eşleşmeden listede YOKTUR. ${guide}`
  );
}
