/**
 * PIN'li eşleştirme panel metinleri — SAF + testli.
 *
 * Ölçüm (2026-12-03, bu makine): WinRT AEP listesi eşleşmemiş Classic cihazı
 * gösteriyor (ELIC V2 · AssociationEndpoint), ama `FindAllAsync`in `IsPaired`
 * özelliği BAYAT (eşleşmiş cihazı `false` gösterdi); gerçek durum
 * `CreateFromIdAsync(id).Pairing.IsPaired`ten okunur. PIN'li eşleştirme
 * `Pairing.Custom.PairAsync(ProvidePin)` + `AcceptWithPin(PIN)` ile koştu,
 * ELIC V2 eşleşti ve SPP portları COM3/COM4 doğdu (ELIC V2 = COM4).
 *
 * Bu modül yalnız YAZAR: seçenek etiketi, liste satırı, sonuç satırı. Karar
 * Rust'ta (`bt_pair`), eşleştirme süreci Windows'ta. Panelde ikinci bir
 * "eşleşti" kuralı yazma — `paired` yalnız Rust'ın yeniden okuduğu ölçümdür.
 *
 * Kurallar:
 *  - Durum ÖLÇÜLENDEN yazılır: `paired === null` → "durum okunamadı".
 *  - Hata varsa sebep uydurulmaz: yalnız ölçülen `error` yazılır.
 *  - Tek satır (`pairStatusLine`) panele, `pairListLine` listeye.
 */

/** Operatörün bildirdiği varsayılan PIN (Rust `bt_pair::DEFAULT_PIN` ile aynı). */
export const PAIR_PIN_DEFAULT = "1234";

/** PIN hane aralığı (Rust `PIN_MIN_DIGITS`/`PIN_MAX_DIGITS` ile aynı). */
export const PAIR_PIN_MIN = 4;
export const PAIR_PIN_MAX = 16;

/** Boş olmayan metin (sayı/nesne metin sayılmaz). */
function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * PIN girdisini doğrular: boş → bildirilmiş varsayılan (1234).
 *
 * @param {string} value
 * @returns {{pin:string, error:string}}
 */
export function normalisePairPin(value) {
  const raw = text(value);
  const pin = raw || PAIR_PIN_DEFAULT;
  if (!/^\d+$/.test(pin) || pin.length < PAIR_PIN_MIN || pin.length > PAIR_PIN_MAX) {
    return {
      pin: "",
      error: `PIN ${PAIR_PIN_MIN}–${PAIR_PIN_MAX} haneli rakam olmalı: '${raw}'`,
    };
  }
  return { pin, error: "" };
}

/** Listedeki cihaz nesneleri (bozuk satırlar atılır). */
export function pairDevices(result) {
  const list = Array.isArray(result?.devices) ? result.devices : [];
  return list.filter((d) => d && typeof d === "object" && text(d.id));
}

/** Tek cihazın okunur adı: ad yoksa kimlik kuyruğu, durum ölçümden. */
export function deviceOptionLabel(device) {
  const name = text(device?.name);
  const id = text(device?.id);
  const tail = name ? "" : ` · adres …${id.slice(-12)}`;
  const state =
    device?.paired === true
      ? "eşleşmiş"
      : device?.paired === false
        ? "eşleşmemiş"
        : "durum okunamadı";
  return `${name || "(isimsiz cihaz)"}${tail} · ${state}`;
}

/**
 * Liste satırı: "4 cihaz · 3 eşleşmemiş · 1 eşleşmiş (1.2 sn)".
 *
 * Hata varsa yalnız ölçülen hata yazılır; cihaz yoksa "cihaz yok" denir.
 */
export function pairListLine(result) {
  const error = text(result?.error);
  if (error) return `Cihaz listesi: ${error}`;
  const devices = pairDevices(result);
  if (!devices.length) {
    return "Cihaz listesi: cihaz yok — Windows Bluetooth açık mı, cihaz menzilde mi?";
  }
  const paired = devices.filter((d) => d?.paired === true).length;
  const unpaired = devices.filter((d) => d?.paired === false).length;
  const unknown = devices.length - paired - unpaired;
  const ms = Number(result?.ms);
  const duration = Number.isFinite(ms) && ms > 0 ? ` (${Math.round(ms)} ms)` : "";
  const parts = [`${devices.length} cihaz${duration}`, `${unpaired} eşleşmemiş`];
  parts.push(`${paired} eşleşmiş`);
  if (unknown > 0) parts.push(`${unknown} durum okunamadı`);
  return parts.join(" · ");
}

/**
 * Eşleştirme sonucu satırı (panelin tek satırı).
 *
 * Eşleşti → sonraki yol yazılır (SPP portları ⟳ Portları Yenile ile doğar).
 * Eşleşmedi → PIN'i kontrol et yolu. Hata → yalnız ölçülen hata.
 */
export function pairStatusLine(outcome) {
  if (!outcome || typeof outcome !== "object") return "Eşleşme: yanıt yok";
  const error = text(outcome.error);
  if (error) return `Eşleşme hatası: ${error}`;
  const name = text(outcome.name) || "cihaz";
  const detail = text(outcome.detail);
  if (outcome.paired === true) {
    const already = detail && detail !== "eşleşti" ? ` · ${detail}` : "";
    return `Eşleşti · ${name}${already} — ⟳ Portları Yenile ile COM portunu seçip Bağlan`;
  }
  const reason = detail || "sebep bildirilmedi";
  return `Eşleşmedi · ${name} · ${reason} — PIN'i kontrol edip yeniden deneyin`;
}

/**
 * Eşleşme düğmesi/akışı için kısa uyarı (varsa); başarıda boş dize.
 *
 * Yedek manuel rehberi panel `pairGuideText`ten okur; burada ikinci bir
 * rehber cümlesi yazılmaz.
 */
export function pairAttemptAllowed(deviceId, pinText) {
  const id = text(deviceId);
  if (!id) return { ok: false, error: "Önce cihazı listeden seçin (📋 Cihazları Listele)" };
  const parsed = normalisePairPin(pinText);
  if (parsed.error) return { ok: false, error: parsed.error };
  return { ok: true, pin: parsed.pin, error: "" };
}
