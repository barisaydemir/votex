/**
 * Otomatik port taraması ("Tüm Portları Dene") — ÖLÇÜLEN sonucun TEK satırı
 * (saf + testli).
 *
 * Operatörün elle "COM3/9600 → COM3/19200 → COM4/9600 …" denemesini kaldırır.
 * Ölçüm Rust'tan gelir (`serial_link::scan_ports` → `PortScanResult`): her
 * port×baud denemesi için bayt/paket/bekleme süresi, açılamayan denemeler için
 * sebep. Bu modül yalnız yazar ve KARAR vermez:
 * - "veri geldi" = `bytes > 0` ve açma hatası yok,
 * - "veri vermedi" = port açıldı ama bayt gelmedi,
 * - "açılamadı" = port açılmadı (başka programda açık/izin) — ayrı söylenir,
 * - süre bütçesine takılan deneme DENENMEDİ sayılır.
 */

import { formatStageDuration } from "./linkTrace.js";

/** Denemeleri olduğu gibi (güvenli) diziye çevirir. */
export function scanAttempts(scan) {
  return Array.isArray(scan?.attempts) ? scan.attempts.filter((a) => a && typeof a === "object") : [];
}

/** Portu açıldı ve bayt geldi mi. */
export function attemptHasData(attempt) {
  if (!attempt || typeof attempt !== "object") return false;
  if (typeof attempt.error === "string" && attempt.error.trim()) return false;
  return Number(attempt.bytes) > 0;
}

/** Veri veren denemeler (port + baud + bayt); başarısızlar buraya girmez. */
export function portScanWinners(scan) {
  return scanAttempts(scan)
    .filter(attemptHasData)
    .map((a) => ({ port: a.port, baud: Number(a.baud), bytes: Number(a.bytes) }));
}

/** Taramanın durumu: `"ok"` (en az bir veri veren) | `"fail"`. */
export function portScanState(scan) {
  return portScanWinners(scan).length ? "ok" : "fail";
}

/** Deneme planı metni: "3 port · 5 hız · 15 deneme". */
function planText(scan, attempts) {
  const ports = new Set(attempts.map((a) => a.port)).size;
  const bauds = new Set(attempts.map((a) => Number(a.baud))).size;
  const parts = [];
  if (ports) parts.push(`${ports} port`);
  if (bauds) parts.push(`${bauds} hız`);
  parts.push(`${attempts.length} deneme`);
  return parts.join(" · ");
}

/**
 * Tek satırlık özet.
 *
 * Örnek: `2 port · 5 hız · 10 deneme (7.4 sn) · ✓ veri veren: COM3 @ 115200 (348 bayt) · ✕ 7 veri vermedi · ⚠ 2 port açılamadı`
 *
 * Kısa tutulur (panel satırı): `deneme` sözcüğü başta bir kez geçer; açılamayan
 * portun SEBEBİ gerektiğinde `portScanHintText`/günlük satırı söyler.
 *
 * Hiç deneme yapılamadıysa (bütçe/port yok) uydurma sayı yazılmaz.
 *
 * @param {{attempts?:Array<object>, skipped?:number, totalMs?:number, error?:string}|null} scan
 * @returns {string}
 */
export function formatPortScanLine(scan) {
  if (scan && typeof scan.error === "string" && scan.error.trim()) {
    return `Port taraması: ${scan.error.trim()}`;
  }
  const attempts = scanAttempts(scan);
  const skipped = Number(scan?.skipped) > 0 ? Number(scan.skipped) : 0;
  const totalMs = Number(scan?.totalMs);
  const duration = Number.isFinite(totalMs) && totalMs > 0 ? ` (${formatStageDuration(totalMs)})` : "";

  if (!attempts.length) {
    if (skipped) {
      return `Port taraması: ${skipped} deneme süre bütçesine takıldı — cihazın akışını başlatıp yeniden deneyin`;
    }
    return "Port taraması: deneme yapılamadı — ⟳ ile port listesini tazeleyin";
  }

  const winners = portScanWinners(scan);
  const openSilent = attempts.filter(
    (a) => !(typeof a.error === "string" && a.error.trim()) && Number(a.bytes) <= 0,
  ).length;
  const failed = attempts.filter((a) => typeof a.error === "string" && a.error.trim()).length;

  const parts = [
    `${planText(scan, attempts)}${duration}`,
    winners.length
      ? `✓ veri veren: ${winners
          .map((w) => `${w.port} @ ${w.baud} (${w.bytes} bayt)`)
          .join(", ")}`
      : "✓ veri veren yok",
  ];
  if (openSilent) parts.push(`✕ ${openSilent} veri vermedi`);
  if (failed) parts.push(`⚠ ${failed} port açılamadı`);
  if (skipped) parts.push(`⏭ ${skipped} denenmedi (süre bütçesi)`);
  return parts.join(" · ");
}

/**
 * Bulunan kombinasyonu panele uygulama metni (tek satır; bulunamadıysa boş).
 * Otomatik seçim BAĞLANMAZ — oturumu operatör açar.
 */
export function portScanAppliedText(scan) {
  const [winner] = portScanWinners(scan);
  if (!winner) return "";
  return `${winner.port} · ${winner.baud} seçildi — BAĞLAN ile oturumu açın`;
}

/** Veri veren port yoksa operatöre ne yapacağını söyleyen satır (bulunduysa boş). */
export function portScanHintText(scan) {
  if (portScanWinners(scan).length) return "";
  const attempts = scanAttempts(scan);
  const allLocked =
    attempts.length > 0 &&
    attempts.every((a) => typeof a.error === "string" && a.error.trim());
  if (allLocked) {
    return "portların hepsi açılamadı — cihazın kendi programını kapatın (tek port aynı anda açılır)";
  }
  return "veri veren kombinasyon yok — cihazın veri akışını başlatın (cihaz menüsünden yayın) ve yeniden deneyin";
}
