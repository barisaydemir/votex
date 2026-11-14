/**
 * analysisContract.js — "YENİ GİRDİ → ÖNCEKİ ANALİZ KALKAR" sözleşmesinin TEK kaydı.
 *
 * Operatör kuralı (0.4.350 → 0.4.353): bir sekmeye yeni girdi (görüntü, veri
 * dosyası, Legacy dosyası) geldiğinde ekranda ÖNCEKİ girdinin analizi kalmaz.
 * Kural her sekmede ayrı ayrı yazıldığı için üç ayrı sözleşme doğmuştu
 * (`analysisReset`, `unifiedPanel.invalidateAnalysisDisplay`,
 * `legacyDikPanel.clearLegacyDikPanel`) ve CSV sekmesi hiçbirine bağlı değildi.
 * Artık karar TEK yerde:
 *
 *   · Her analiz sekmesi kendi TEMİZLE fonksiyonunu buraya KAYDEDER
 *     (`registerAnalysisSurface`) — temizlik mantığı sekmenin kendi modülünde
 *     kalır, ikinci bir kopya yazılmaz.
 *   · Girdi yolu temizliği `clearAnalysisSurface("<sekme>")` ile çağırır;
 *     kayıtlı olmayan bir sekme adı SESSİZCE geçilmez, hata verir (yeni sekme
 *     sözleşmeye bağlanmadan "hiç temizlenmiyor" hâlinde kalamaz).
 *   · Sonuç yuvasına yazılan cümle de buradan gelir (`analysisNote`): "Yeni
 *     <girdi> — önceki analiz kaldırıldı. <ne yapmalı>". Sessiz temizlik de
 *     bilgi kaybıdır; operatör NEDENİNİ okur.
 *
 * Kapsam: `index.html`teki her `data-mod` ya kayıtlı bir analiz sekmesidir ya da
 * `NON_ANALYSIS_TABS` içinde GEREKÇESİYLE istisnadır. `analysisContract.test.js`
 * bu kapsamı ve her sekmenin temizliğini ölçer — yeni sekme eklerken test
 * konuşur.
 */

/** @typedef {{ tab: string, label: string, inputLabel: string, hint: string,
 *              clear: (opts?: {note?: string}) => boolean }} AnalysisSurface */

/** @type {Map<string, AnalysisSurface>} */
const surfaces = new Map();

/**
 * Analiz sonucu ÜRETMEYEN sekmeler — gerekçesiyle.
 *
 * Yeni bir sekme eklendiğinde burada gerekçe yazmak ya da kayıt etmek ZORUNLU:
 * test `index.html`teki `data-mod` kümesiyle karşılaştırır.
 */
export const NON_ANALYSIS_TABS = Object.freeze({
  live: "Canlı akış: girdi dosyası değil sürekli ölçüm; kendi \"Temizle\" düğmesi (clearScene) var, kayıt yükleme sahneyi Oynat'ta sıfırlar.",
  radar: "3D Radar: girdi dosyası almaz; CANLI 3D analizinin ÖLÇÜLEN derinlik hücrelerini 3B nokta bulutu olarak gösterir. Sekmeden çıkınca katman kaldırılır (temizleme yaşam döngüsünde).",
  sys: "Sistem paneli: analiz sonucu göstermez (güncelleme/ayar durumu).",
  tools: "Araçlar paneli: analiz sonucu göstermez (hesap/dışa aktarma araçları).",
});

/**
 * Analiz sekmesini sözleşmeye kaydet.
 *
 * @param {{tab: string, label: string, inputLabel?: string, hint?: string,
 *          clear: (opts?: {note?: string}) => boolean}} surface
 * @returns {AnalysisSurface}
 */
export function registerAnalysisSurface({ tab, label, inputLabel, hint, clear } = {}) {
  const id = String(tab || "").trim();
  if (!id) throw new Error("analiz sözleşmesi: sekme kimliği boş");
  if (NON_ANALYSIS_TABS[id]) {
    throw new Error(`analiz sözleşmesi: "${id}" istisna listesinde — hem istisna hem analiz sekmesi olamaz`);
  }
  if (typeof clear !== "function") {
    throw new Error(`analiz sözleşmesi: "${id}" için temizle fonksiyonu yok`);
  }
  if (surfaces.has(id) && surfaces.get(id).clear !== clear) {
    throw new Error(`analiz sözleşmesi: "${id}" ikinci kez farklı bir temizleyiciyle kaydedildi`);
  }
  const entry = Object.freeze({
    tab: id,
    label: String(label || id),
    inputLabel: String(inputLabel || "girdi").trim(),
    hint: String(hint || "").trim(),
    clear,
  });
  surfaces.set(id, entry);
  return entry;
}

/** Kayıtlı sekme tanımı (yoksa null). */
export function analysisSurface(tab) {
  return surfaces.get(String(tab || "").trim()) || null;
}

/** Kayıtlı analiz sekmeleri (kayıt sırasıyla). */
export function analysisTabs() {
  return [...surfaces.keys()];
}

/**
 * Sonuç yuvasına yazılan standart cümle — tek sözcük kaynağı.
 *
 * @param {string} tab
 * @param {{input?: string, hint?: string}} [options]
 * @returns {string} "Yeni veri seçildi — önceki analiz kaldırıldı. Dosya okunuyor…"
 */
export function analysisNote(tab, { input, hint } = {}) {
  const surface = analysisSurface(tab);
  if (!surface) {
    throw new Error(`analiz sözleşmesi: "${tab}" kayıtlı değil — analysisNote için registerAnalysisSurface çağırın`);
  }
  const what = String(input || surface.inputLabel).trim();
  const next = String(hint ?? surface.hint ?? "").trim();
  return `Yeni ${what} — önceki analiz kaldırıldı.${next ? ` ${next}` : ""}`;
}

/**
 * Sekmenin önceki analizini kaldır — girdi yollarının çağırdığı TEK kapı.
 *
 * @param {string} tab
 * @param {{note?: string, input?: string, hint?: string}} [options]
 * @returns {boolean} kaldırılacak bir sonuç var mıydı
 */
export function clearAnalysisSurface(tab, options = {}) {
  const surface = analysisSurface(tab);
  if (!surface) {
    throw new Error(
      `analiz sözleşmesi: "${tab}" kayıtlı değil — yeni girdi önceki analizi temizleyemez. ` +
      "Sekmenin modülünde registerAnalysisSurface çağırın."
    );
  }
  const note = Object.hasOwn(options, "note") && options.note != null
    ? String(options.note)
    : analysisNote(tab, options);
  return surface.clear({ note });
}
