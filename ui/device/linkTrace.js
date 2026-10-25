/**
 * Bağlantı adım dökümü — TEK satır (saf + testli).
 *
 * Ölçüm Rust'tadır (`bt_link.rs` → `BtTrace.stages`: adaptör · tarama ·
 * bağlanma · servis · bildirim; her adımın `ms`i ve `ok` sonucu). Bu modül
 * yalnız YAZAR: hangi adımın kaç sürdüğünü operatörün okuyacağı tek satıra
 * çevirir. Panele biçim/metin kopyalama; ikinci bir etiket listesi yazma.
 *
 * Kurallar:
 *  - Yalnız DÖNEN adımlar yazılır; koşmayan adım satırda YOKTUR (uydurma yok).
 *  - Başarısız adım `✕` ile işaretlenir; uzun hata metni satıra konmaz
 *    (tam metin durum satırında ve `title`da durur).
 *  - Süre ölçülemiyorsa sayı uydurulmaz, "süre okunamadı" denir.
 */

/** Adım kimliği → operatöre söylenen ad (Rust sabitleriyle aynı kimlikler). */
export const LINK_STAGE_LABELS = Object.freeze({
  adapter: "adaptör",
  scan: "tarama",
  connect: "bağlanma",
  services: "servis",
  notify: "bildirim",
});

/** Başarısız adım işareti — panel CSS'i de bu karakteri bekler. */
export const LINK_STAGE_FAIL_MARK = "✕";

/** Süre metni: 12 → "12 ms" · 4200 → "4.2 sn" · 1000 → "1.0 sn". */
export function formatStageDuration(ms) {
  // `Number(null)` ve `Number("")` SIFIRDIR: ölçülmemiş süre "0 ms" diye
  // yazılırsa operatöre "anında oldu" derdi — boş girdi ölçüm sayılmaz.
  if (ms === null || ms === undefined || ms === "") return "süre okunamadı";
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return "süre okunamadı";
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(1)} sn`;
}

/** Adım kimliğini okunur ada çevirir; bilinmeyen kimlik olduğu gibi yazılır. */
export function stageLabel(id) {
  const key = String(id ?? "").trim();
  if (!key) return "adım";
  return LINK_STAGE_LABELS[key] || key;
}

/**
 * Dökümü tek satıra çevirir: "adaptör 12 ms · tarama 4.0 sn (7 cihaz) · …".
 * Döküm yoksa boş dize döner (panel satırı gizler).
 * @param {{stages?:Array, totalMs?:number, error?:string}|null} trace
 * @returns {string}
 */
export function formatLinkTrace(trace) {
  const raw = trace && typeof trace === "object" ? trace.stages : null;
  const stages = (Array.isArray(raw) ? raw : []).filter(
    (s) => s && typeof s === "object",
  );
  if (!stages.length) return "";
  const parts = stages.map((stage) => {
    const mark = stage.ok === false ? `${LINK_STAGE_FAIL_MARK} ` : "";
    const detail =
      typeof stage.detail === "string" && stage.detail.trim()
        ? ` (${stage.detail.trim()})`
        : "";
    return `${mark}${stageLabel(stage.id)} ${formatStageDuration(stage.ms)}${detail}`;
  });
  const total = Number(trace.totalMs);
  if (Number.isFinite(total) && total > 0) {
    parts.push(`toplam ${formatStageDuration(total)}`);
  }
  // Hata VAR ama hiçbir adım başarısız işaretlenmediyse (ör. kilit hatası)
  // sonucu yine söyle — sessiz kalan bir satır operatöre "oldu" derdi.
  const failed = stages.some((s) => s.ok === false);
  if (trace.error && !failed) parts.push(`${LINK_STAGE_FAIL_MARK} hata`);
  return parts.join(" · ");
}

/** Satırın ipucu metni (tam hata) — yoksa boş dize. */
export function linkTraceTitle(trace) {
  return trace && typeof trace.error === "string" ? trace.error.trim() : "";
}

/**
 * Döküm satırının durumu: `"ok"` | `"fail"` (panel renk seçimi bunu okur).
 * @param {{error?:string, stages?:Array}|null} trace
 */
export function linkTraceState(trace) {
  const stages = trace && Array.isArray(trace.stages) ? trace.stages : [];
  if (trace && trace.error) return "fail";
  return stages.some((s) => s && s.ok === false) ? "fail" : "ok";
}
