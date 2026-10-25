/**
 * analysisProgress.js — HİBRİT analizinin İLERLEME kararı (saf + testli).
 *
 * Neden ayrı modül: ilerleme yüzdesi ve aşama adları TEK kaynaktan gelmeli.
 * Worker `gridWorker`ten aşama içi oran (0..1) yollar, panel bunu yüzdeye
 * çevirir; ikinci bir yüzde tablosu (panele gömülü sabitler) yazılmaz.
 *
 * Ölçüm (gerçek ELIC kareleri, 0.4.308): toplam analiz ~166–301 ms ve bunun
 * %85–95'i piksel sınıflamasıdır. Aşama ağırlıkları bu ölçüme göre kuruldu —
 * çubuk, işin gerçekten uzun sürdüğü yerde yavaş ilerler.
 */

/** Aşama → { etiket, toplam yüzdenin başı/sonu }. */
export const ANALYSIS_STAGES = Object.freeze({
  prepare: { label: 'Görüntü hazırlanıyor', from: 0, to: 0.04 },
  // Piksel taraması: worker'ın `extractMagneticGrid` ilerlemesinin 0–0.85'i.
  scan: { label: 'Renkler sınıflanıyor', from: 0.04, to: 0.66 },
  // Grid indirgeme: aynı ilerlemenin 0.85–1'i.
  reduce: { label: 'Grid indirgeniyor', from: 0.66, to: 0.74 },
  fusion: { label: 'Kaynaklar birleştiriliyor', from: 0.74, to: 0.84 },
  depth: { label: 'Derinlik çözülüyor', from: 0.84, to: 0.90 },
  structures: { label: 'Yapılar tespit ediliyor', from: 0.90, to: 0.95 },
  scene: { label: '3B sahne kuruluyor', from: 0.95, to: 0.99 },
  done: { label: 'Tamamlandı', from: 1, to: 1 },
});

/** `extractMagneticGrid` içinde grid indirgemenin başladığı oran. */
export const GRID_REDUCE_AT = 0.85;

/** 0..1'e sıkıştır (bozuk/eksik değer 0 sayılır — uydurma yüzde yok). */
export function clampFraction(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

/**
 * Tek bir aşama olayı üret.
 * @param {string} stage — `ANALYSIS_STAGES` anahtarı
 * @param {number} [inner=0] — aşama içi oran (0..1)
 * @returns {{stage:string,label:string,percent:number}}
 */
export function stageEvent(stage, inner = 0) {
  const key = Object.prototype.hasOwnProperty.call(ANALYSIS_STAGES, stage) ? stage : 'prepare';
  const spec = ANALYSIS_STAGES[key];
  const f = clampFraction(inner);
  const percent = Math.round((spec.from + (spec.to - spec.from) * f) * 100);
  return { stage: key, label: spec.label, percent };
}

/**
 * `extractMagneticGrid` ilerlemesini (0..1) analiz yüzdesine çevir.
 *
 * İki aşamaya bölünür çünkü aynı fonksiyon hem piksel taramasını hem grid
 * indirgemeyi yapar; operatöre "hangi iş sürüyor" sorusunun yanıtı değişir.
 *
 * @param {number} fraction — çıkarım içi 0..1
 * @returns {{stage:string,label:string,percent:number}}
 */
export function gridExtractionEvent(fraction) {
  const f = clampFraction(fraction);
  if (f <= GRID_REDUCE_AT) return stageEvent('scan', f / GRID_REDUCE_AT);
  return stageEvent('reduce', (f - GRID_REDUCE_AT) / (1 - GRID_REDUCE_AT));
}

/**
 * Çubuk/etiket metni — tek kaynak (panel kendi metnini kurmaz).
 * @param {{stage?:string,label?:string,percent?:number}} event
 * @returns {string} ör. "Renkler sınıflanıyor · %48"
 */
export function progressText(event = {}) {
  const label = String(event.label || ANALYSIS_STAGES.prepare.label);
  const percent = Math.round(clampFraction(Number(event.percent) / 100) * 100);
  return `${label} · %${percent}`;
}

/**
 * Analizin hangi iş parçacığında koştuğunu dürüstçe söyler.
 * `worker` ölçülmüş durumdur (ayrı iş parçacığı); `inline` yalnız worker
 * kurulamadığında kullanılan geri dönüş yoludur — arayüz o sırada donabilir.
 * @param {string} mode — 'worker' | 'inline'
 */
export function analysisThreadText(mode) {
  if (mode === 'worker') return 'ayrı iş parçacığı — arayüz analiz sırasında donmaz';
  if (mode === 'inline') return 'ana iş parçacığı — worker kullanılamadı, analiz sırasında arayüz donabilir';
  // Veri-yerlisi ızgara: piksel okuma YOK — ölçüm noktalarından kurulur.
  if (mode === 'data') return 'ölçüm verisinden — görüntü okunmadı';
  // Aynı turda görüntü de var: ELIC ızgarası veri çerçevesine hizalanıp
  // hücreler birleşir (tek ızgara).
  if (mode === 'data+image') return 'görüntü + ölçüm verisi — aynı çerçevede birleşik';
  // Yol bilinmiyorsa iddia YOK (ör. analiz hata ile bitti): boş metin.
  return '';
}

/**
 * Aynı kararın KISA etiketi (özet satırı). Sözcük listesi ikinci kez
 * yazılmaz: uzun metinden türetilir (`analysisThreadText`), yalnız ilk
 * parçası alınır — panel kendi eşlemesini kurmaz.
 * @param {string} mode — 'worker' | 'inline' | 'data'
 */
export function analysisThreadLabel(mode) {
  const text = analysisThreadText(mode);
  return text ? text.split(' — ')[0] : '';
}
