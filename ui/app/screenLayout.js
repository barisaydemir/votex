/**
 * screenLayout.js — ÜÇ ÖLÇÜM EKRANININ YERLEŞİM BÜTÇESİ.
 *
 * Neden saf modül: gösterge şeridi ve kayıt sonuç tablosu "dar panelde taşıyor
 * mu?" sorusu tarayıcı olmadan da ÖLÇÜLEBİLSİN. Buradaki sayılar
 * `ui/styles.css`teki yerleşimin aynısıdır; `screenLayout.test.js` CSS ile
 * birebir eşleşmeyi kilitler (CSS değişirse test kırmızı olur — sessiz kayma
 * yok).
 *
 * Ölçüm modeli (masaüstü, 3 kolon):
 *   viewport - 2 × layout padding - 2 × gap = sol + sahne + sağ
 *   sol  = 400 px (max), sağ = 340 px (max), sahne kalanı alır.
 *   panel içeriği = kolon - 2 × panel padding - 2 × kenar - dikey kaydırma.
 *
 * Tablo `table-layout: fixed` + `width: 100%` olduğu için sütun genişlikleri
 * panel içeriğini AŞAMAZ; sütun yüzdeleri burada TEK kaynaktır (panel colgroup
 * üretir). Metin `overflow-wrap: anywhere` ile hücre içinde kırılır.
 */

/** Ölçüldüğü genişlikler — istekte adı geçen iki masaüstü genişliği. */
export const SCREEN_WIDTHS = Object.freeze([1280, 1440]);

/** `styles.css` ile birebir (test kilitler). */
export const LAYOUT_METRICS = Object.freeze({
  layoutPaddingPx: 12, // .layout padding: 0.75rem
  layoutGapPx: 12, // .layout gap: 0.75rem
  leftColumnPx: 400, // minmax(350px, 400px) — 1280/1440'te max
  rightColumnPx: 340, // minmax(300px, 340px) — 1280/1440'te max
  panelPaddingPx: 13.6, // .panel padding: 0.85rem
  panelBorderPx: 1, // .panel kenarı (her yan)
  scrollbarPx: 8, // panel dikey kaydırma payı (ölçüm için üst sınır)
  indicatorGapPx: 3, // .screen-indicators gap
  indicatorLabelMinPx: 60, // "OYNATMA" + ikon + kutu payı (ölçülen alt sınır)
});

/**
 * Kayıt sonuç tablosunun 8 sütunu — toplam TAM 100 olmalı.
 *
 * `#` sütunu GERÇEK tarayıcıda ölçülerek büyütüldü (0.4.820): satır numarası +
 * `◎` odak + `⏱` geçiş + `⌖` referans düğmeleri 9 %'luk 28 px sütunda 33 px
 * istiyor ve kırpılıyordu. 12 % + sıkı düğme payı kırpılmayı kaldırır; pay
 * `hüküm`/`çekim` sütunlarından alındı (ikisi de satır kırar, taşmaz).
 */
export const RECORDING_COLUMN_WIDTHS = Object.freeze([19, 10, 17, 7, 7, 14, 10, 16]);

/**
 * Masaüstü yerleşim ölçüleri.
 *
 * @param {number} viewport — px
 * @returns {null|{viewport:number, stageWidthPx:number,
 *   leftPanelWidthPx:number, rightPanelWidthPx:number,
 *   leftPanelContentPx:number, rightPanelContentPx:number,
 *   indicatorColumnPx:number, tableWidthPx:number,
 *   tableColumnPx:number[], overflowPx:number}}
 */
export function screenLayoutMetrics(viewport) {
  const width = Number(viewport);
  if (!Number.isFinite(width) || width <= 0) return null;
  const inner = width - 2 * LAYOUT_METRICS.layoutPaddingPx;
  const available = inner - 2 * LAYOUT_METRICS.layoutGapPx;
  const left = LAYOUT_METRICS.leftColumnPx;
  const right = LAYOUT_METRICS.rightColumnPx;
  const stage = available - left - right;
  if (stage <= 0) return null;
  const content = (column) => column
    - 2 * LAYOUT_METRICS.panelPaddingPx
    - 2 * LAYOUT_METRICS.panelBorderPx;
  const leftContent = content(left);
  const rightContent = content(right) - LAYOUT_METRICS.scrollbarPx;
  const indicatorColumn = (leftContent - 4 * LAYOUT_METRICS.indicatorGapPx) / 5;
  const tableColumn = RECORDING_COLUMN_WIDTHS.map((pct) => (rightContent * pct) / 100);
  return {
    viewport: width,
    stageWidthPx: stage,
    leftPanelWidthPx: left,
    rightPanelWidthPx: right,
    leftPanelContentPx: leftContent,
    rightPanelContentPx: rightContent,
    indicatorColumnPx: indicatorColumn,
    tableWidthPx: rightContent,
    tableColumnPx: tableColumn,
    // Sabit yerleşimde tablo kabı panel içeriğine eşitlenir → taşma yok.
    overflowPx: 0,
  };
}

/** Tablo sütun yüzdeleri geçerli mi (8 sütun, toplam 100, hepsi pozitif)? */
export function recordingColumnsValid(widths = RECORDING_COLUMN_WIDTHS) {
  if (!Array.isArray(widths) || widths.length !== 8) return false;
  if (widths.some((w) => !Number.isFinite(w) || w <= 0)) return false;
  const total = widths.reduce((sum, w) => sum + w, 0);
  return Math.abs(total - 100) < 1e-9;
}
