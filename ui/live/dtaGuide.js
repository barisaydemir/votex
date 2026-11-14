/**
 * dtaGuide.js — CANLI 3D'de DTA'nın KILAVUZ satırı (saf).
 *
 * Operatör "sırada ne var?" sorusunu DTA'ya sorabilsin diye panelin ÖLÇÜLEN
 * durumundan tek cümle üretilir: bağlantı, nokta/hücre, analiz, tespit,
 * birleşik gövde ve kayıt durumu. Cümle YENİ BİR ÖLÇÜM üretmez; yalnız hangi
 * adımın açık olduğunu söyler. Panel kendi kılavuz metnini YAZMAZ.
 *
 * Kural sırası: bağlantı → nokta → yüzey → analiz → tespit → kayıt → seçim.
 */

/** Satırın kimliği (index.html + panel aynı kimliği okur). */
export const DTA_GUIDE_ID = "live-dta-guide";

/**
 * @param {{connected?:boolean, points?:number, cells?:number, analyzed?:boolean,
 *   detections?:number, merged?:number, recording?:boolean}} [input]
 * @returns {string} tek satır (boş dize = satır gizlenir)
 */
export function dtaGuideText({
  connected = false,
  points = 0,
  cells = 0,
  analyzed = false,
  detections = 0,
  merged = 0,
  recording = false,
} = {}) {
  const count = (value) => Math.max(0, Math.floor(Number(value) || 0));
  const pointCount = count(points);
  const cellCount = count(cells);
  const detectionCount = count(detections);
  const mergedCount = count(merged);
  const prefix = "DTA kılavuzu · ";

  if (!connected) {
    return `${prefix}Cihaz bağlı değil: ARAÇLAR › CİHAZ BAĞLANTISI ile eşle, sonra CANLI 3D akışını başlat.`;
  }
  if (pointCount === 0) {
    return `${prefix}Akış bağlı ama nokta yok: probu yüzeye yaklaştır, taramaya başla.`;
  }
  if (cellCount === 0) {
    return `${prefix}${pointCount} nokta geldi, yüzey henüz kurulmadı: birkaç tur bekle.`;
  }
  if (!analyzed) {
    return `${prefix}Yüzey hazır (${cellCount} hücre): ▶ Analiz et ile tespitleri çöz; eş zamanlı açıkken kendiliğinden tazelenir.`;
  }
  if (detectionCount === 0) {
    return `${prefix}Analiz tespit vermedi: hassasiyeti artır ya da alanı çapraz tara (aynı yerden tek geçiş yetmez).`;
  }
  if (!recording) {
    return `${prefix}${detectionCount} tespit var; oturum kaydı kapalı — ● Kayıt ile ham veriyi sakla.`;
  }
  if (mergedCount > 0) {
    return `${prefix}${mergedCount} birleşik boşluk gövdesi sahnede camgöbeği çerçeveyle işaretli; listeden seç, hedef yönlendirmesini izle.`;
  }
  return `${prefix}Listeden bir tespit seç: 3B gövde vurgulanır, hedef menzili ve dönüş yönlendirmesi açılır.`;
}
