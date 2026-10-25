/**
 * Cihaz servis envanteri — ÖLÇÜLEN kanalların tek listesi (saf + testli).
 *
 * Neden var: saha kaydı (0.4.343) bağlanma+servis tamam, `bildirim 0 ms` ile
 * düştü — "neden bildirim yok?" sorusunun yanıtı cihazın SUNDUĞU kanallarda.
 * Envanter Rust'tan gelir (`BtConnectResult.services`: servis UUID'si,
 * karakteristik UUID'si, yetenek bayrakları, bildirebiliyor mu); bu modül
 * yalnız yazar. Kanal UYDURULMAZ: bayrağı okunamayan karakteristik "yetenek
 * okunamadı" der, veri yolu varsayılmaz.
 */

/** Bildirim verebilen karakteristikler (`notify` bayrağı Rust'ta ölçülür). */
export function notifyChannels(services) {
  const list = Array.isArray(services) ? services : [];
  const out = [];
  for (const service of list) {
    if (!service || typeof service !== "object") continue;
    for (const ch of Array.isArray(service.characteristics) ? service.characteristics : []) {
      if (ch && ch.notify === true) {
        out.push({ service: String(service.uuid ?? ""), uuid: String(ch.uuid ?? "") });
      }
    }
  }
  return out;
}

/** Envanterdeki gerçek karakteristik sayısı (ölçülen; tahmin yok). */
export function characteristicCount(services) {
  const list = Array.isArray(services) ? services : [];
  return list.reduce(
    (n, s) => n + (Array.isArray(s?.characteristics) ? s.characteristics.length : 0),
    0,
  );
}

/** Kat başlığı: "4 servis · 16 karakteristik · 0 bildiren". */
export function serviceInventorySummary(services) {
  const services_ = (Array.isArray(services) ? services : []).filter(
    (s) => s && typeof s === "object",
  );
  if (!services_.length) return "servis listesi yok";
  return `${services_.length} servis · ${characteristicCount(services_)} karakteristik · ${notifyChannels(services_).length} bildiren`;
}

/**
 * Satırlar: "• <servis> → <karakteristik> · read, write".
 * Yetenek listesi boşsa "yetenek okunamadı" yazılır (uydurma bayrak yok).
 */
export function serviceInventoryLines(services) {
  const list = (Array.isArray(services) ? services : []).filter(
    (s) => s && typeof s === "object",
  );
  const lines = [];
  for (const service of list) {
    const serviceUuid = String(service.uuid ?? "servis");
    const primary = service.primary === true ? " (birincil)" : "";
    const chars = (Array.isArray(service.characteristics) ? service.characteristics : []).filter(
      (c) => c && typeof c === "object",
    );
    if (!chars.length) {
      lines.push(`• ${serviceUuid}${primary} → karakteristik yok`);
      continue;
    }
    for (const ch of chars) {
      const flags = Array.isArray(ch.properties)
        ? ch.properties.filter((p) => typeof p === "string" && p.trim())
        : [];
      const label = flags.length ? flags.join(", ") : "yetenek okunamadı";
      const mark = ch.notify === true ? "⤴ " : "";
      lines.push(`• ${serviceUuid}${primary} → ${mark}${String(ch.uuid ?? "?")} · ${label}`);
    }
  }
  return lines;
}

/**
 * Bildiren kanal yoksa operatöre söylenecek kısa yol (varsa boş dize).
 * Bu bir TAHMİN değil, ölçülen yokluğun sonucudur: "bildiren kanal yok".
 */
export function notifyGapNote(services) {
  const list = (Array.isArray(services) ? services : []).filter(
    (s) => s && typeof s === "object",
  );
  if (!list.length) return "";
  if (notifyChannels(list).length > 0) return "";
  return "bildiren kanal yok — cihaz veriyi yazma (write) kanalından başlatıyor olabilir";
}
