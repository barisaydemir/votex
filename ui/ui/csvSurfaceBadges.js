/**
 * csvSurfaceBadges.js — CSV sekmesindeki her kontrolün HANGİ YÜZEYİ etkilediğini
 * yazan rozet (tek kaynak).
 *
 * Neden var: `reports/csv-kalibrasyon.md` §4.1 — operatör CSV'de bir çubuğu
 * oynatıp HİBRİT listesinin değişmesini bekliyordu; ölçüm (0.4.368) ise
 * çubukların çoğunun YALNIZ CSV katmanını/dilim raporunu etkilediğini, hibrit
 * metraj çerçevesine yalnız `csv-pool-size`ın YEDEK olarak girdiğini gösterdi.
 * İki yüzey aynı görsel dilde çizildiği için karışma ekrandan okunamıyordu.
 *
 * HÜKÜM YOK: bu modül eşik seçmez, kalibrasyon yapmaz; yalnız "bu çubuk neyi
 * yeniler" cümlesini ve rozetin metnini taşır. Hibrit kararını `unifiedPanel`
 * yazar, CSV katmanını `csvPanel` — burada ikinci bir karar yolu yoktur.
 */

/** Yalnız CSV sekmesinin kendi yüzeyi (2B ısı haritası, katman, dilim raporu). */
export const CSV_SURFACE_CSV = "csv";
/** CSV + HİBRİT metraj çerçevesi (yalnız yedek yol; EN/BOY operatör girdisi ezer). */
export const CSV_SURFACE_FRAME = "frame";

/** Rozet metinleri — paneller kendi sözcüğünü yazmaz. */
export const CSV_SURFACE_LABELS = Object.freeze({
  [CSV_SURFACE_CSV]: "yalnız CSV",
  [CSV_SURFACE_FRAME]: "CSV + HİBRİT çerçeve",
});

/**
 * Kontrol id → etkilediği yüzey + ölçülmüş açıklama.
 *
 * Açıklamalar `reports/csv-kalibrasyon.md` tablosundan gelir; yeni bir çubuk
 * eklerken buraya da yaz (aşağıdaki test eksik kimliği yakalar).
 */
export const CSV_SURFACE_BADGES = Object.freeze({
  // ── yalnız CSV ──
  "csv-threshold": {
    surface: CSV_SURFACE_CSV,
    title: "Tespit eşiği — CSV dilim raporu ve CSV katmanındaki tespitler",
  },
  "csv-min-strength": {
    surface: CSV_SURFACE_CSV,
    title: "Min güç — CSV dilim raporu ve CSV katmanındaki tespitler",
  },
  "csv-slice-count": {
    surface: CSV_SURFACE_CSV,
    title: "Dilim sayısı — CSV dilim raporu (analyzeDepthSlices) ve katman",
  },
  "csv-grid-res": {
    surface: CSV_SURFACE_CSV,
    title: "Grid çözünürlüğü — CSV katmanının 2B ızgarası",
  },
  "csv-sigma": {
    surface: CSV_SURFACE_CSV,
    title: "Anomali σ — CSV ısı haritası eşiği",
  },
  "csv-thresh-low": {
    surface: CSV_SURFACE_CSV,
    title: "Eşik alt sınırı — CSV ısı haritası renk bandı",
  },
  "csv-thresh-high": {
    surface: CSV_SURFACE_CSV,
    title: "Eşik üst sınırı — CSV ısı haritası renk bandı",
  },
  "csv-fit": {
    surface: CSV_SURFACE_CSV,
    title: "Sığdırma payı — CSV 3B kutusunun ölçüsü",
  },
  "csv-auto-box": {
    surface: CSV_SURFACE_CSV,
    title: "Otomatik kutu — CSV 3B kutusunun ölçüsü",
  },
  "csv-point-size": {
    surface: CSV_SURFACE_CSV,
    title: "Nokta boyutu — yalnız nokta sprite boyu",
  },
  "csv-underground-filter": {
    surface: CSV_SURFACE_CSV,
    title: "Yer altı filtresi — CSV ısı haritası/katman süzgeci",
  },
  "csv-depth-slice": {
    surface: CSV_SURFACE_CSV,
    title: "Derinlik dilimi — CSV katmanında tek bant",
  },
  "csv-slice-mode-all": {
    surface: CSV_SURFACE_CSV,
    title: "Dilim gösterimi (tüm dilimler) — CSV katmanı ve ısı haritası bütün bantlar",
  },
  "csv-slice-mode-one": {
    surface: CSV_SURFACE_CSV,
    title: "Dilim gösterimi (tek dilim) — CSV katmanında tek bant",
  },
  "csv-depth-play": {
    surface: CSV_SURFACE_CSV,
    title: "Derinlik animasyonu — CSV katmanındaki bandı gezer",
  },
  // ── CSV + HİBRİT çerçeve ──
  "csv-pool-size": {
    surface: CSV_SURFACE_FRAME,
    title:
      "Havuz boyutu — CSV normalizasyonu; HİBRİT metraj çerçevesinin YEDEĞİ " +
      "(yalnız EN/BOY boş ve veri sınırları metre kanıtlı değilse)",
  },
  "csv-unit": {
    surface: CSV_SURFACE_FRAME,
    title:
      "Birim — CSV ölçeği; metre kanıtı hibrit çerçevenin veri yedeğini de etkiler",
  },
});

/** Değer etiketleri (`-label` ekli yuvalar) — kontrol değil, rozet almaz. */
const LABEL_REASON = "değer etiketi (kontrol değil)";

/** Rozet almayan yuvalar ve GEREKÇELERİ (test gerekçesiz istisnayı reddeder). */
export const CSV_SURFACE_SKIP = Object.freeze({
  "csv-fold": "katlanır bölüm kabı",
  "csv-panel": "panel kabı",
  "csv-dropzone": "dosya bırakma alanı",
  "csv-preview": "dosya önizleme yuvası",
  "csv-3d-pick-tooltip": "3B seçim ipucu katmanı",
  "csv-heatmap-wrap": "ısı haritası kabı",
  "csv-heatmap-canvas": "ısı haritası tuvali",
  "csv-heatmap-xaxis": "eksen çizimi",
  "csv-heatmap-yaxis": "eksen çizimi",
  "csv-heatmap-legend": "lejant çizimi",
  "csv-heatmap-tooltip": "ısı haritası ipucu",
  "csv-heatmap-stats": "ısı haritası istatistik yuvası",
  "csv-heatmap-units": "ısı haritası birim şeridi",
  "csv-struct-info": "yapı kartı yuvası",
  "csv-slice-report": "dilim raporu yuvası",
  "csv-anomaly-fold": "katlanır anomali bölümü",
  "csv-anomaly-settings": "anomali ayar kabı",
  "csv-anomaly-stats": "anomali istatistik yuvası",
  "csv-direction-note": "yön notu (metin yuvası)",
  "csv-unit-note": "birim notu (metin yuvası)",
  "csv-heatmap-zoom": "ısı haritası yakınlaştırma şeridi (analiz yenilemez)",
  "csv-zoom-in": "2B görünüm ölçeği (analiz yenilemez)",
  "csv-zoom-out": "2B görünüm ölçeği (analiz yenilemez)",
  "csv-zoom-reset": "2B görünüm ölçeği (analiz yenilemez)",
  "csv-zoom-label": "ölçek etiketi (kontrol değil)",
});

/**
 * Tek kontrolün rozet bilgisi.
 *
 * @param {string} id - kontrol id (ör. `csv-threshold`)
 * @returns {{text:string, title:string, surface:string}|null} eşlenmemiş id'de null
 */
export function csvSurfaceBadge(id) {
  const entry = CSV_SURFACE_BADGES[id];
  if (!entry) return null;
  return {
    text: CSV_SURFACE_LABELS[entry.surface],
    title: entry.title,
    surface: entry.surface,
  };
}

/**
 * Kontrol rozet almalı mı? Almıyorsa GEREKÇESİ.
 *
 * @param {string} id
 * @returns {string|null} gerekçe; rozet alacaksa null
 */
export function csvSurfaceSkipReason(id) {
  if (CSV_SURFACE_BADGES[id]) return null;
  if (CSV_SURFACE_SKIP[id]) return CSV_SURFACE_SKIP[id];
  if (/-label$/.test(id)) return LABEL_REASON;
  return null;
}

/**
 * Rozetleri panele bas (idempotent: ikinci çağrı çoğaltmaz).
 *
 * Yerleşim: kontrolün HEMEN ardına küçük bir `<span>`; yuva/etiket metinleri
 * değişmez, ikinci bir açıklama bloğu açılmaz.
 *
 * @param {Document} [doc] - testte taklit edilebilir belge
 * @returns {string[]} bu turda eklenen kontrol id'leri
 */
export function applyCsvSurfaceBadges(doc = document) {
  if (!doc || typeof doc.getElementById !== "function") return [];
  const added = [];
  for (const id of Object.keys(CSV_SURFACE_BADGES)) {
    const el = doc.getElementById(id);
    if (!el || !el.parentNode) continue;
    if (typeof doc.querySelector === "function" &&
      doc.querySelector(`[data-csv-surface="${id}"]`)) continue;
    const badge = csvSurfaceBadge(id);
    if (!badge) continue;
    const span = doc.createElement("span");
    span.className = "csv-surface-badge";
    span.dataset.csvSurface = id;
    span.dataset.surface = badge.surface;
    span.textContent = badge.text;
    span.title = badge.title;
    el.insertAdjacentElement("afterend", span);
    added.push(id);
  }
  return added;
}
