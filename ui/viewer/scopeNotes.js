/**
 * scopeNotes.js — ölçüm kapsamı notlarının TEK kaynağı.
 *
 * Aynı not (residual ölçeği, invert proxy, jeotermal ısı, plan koordinatı)
 * panel, buton başlığı, lejant, sahne etiketi ve dışa aktarım arasında
 * kopyalanmıştı. Metinler burada bir kez yazılır; diğer yerler yalnızca
 * buradan okur. Böylece metin değişimi tek yerden yapılır ve ekranda
 * aynı cümle birden çok kere basılmaz.
 *
 * Derinlik birimi notu zaten tek kaynaktaydı (viewer/depthDisplay.js) ve
 * oradan okunmaya devam eder.
 *
 * Not: müşteriye giden HTML/GeoJSON çıktıları da bu sabitleri kullanır;
 * bu yüzden çıktı metinleri birebir aynı kalır.
 */

/** Residual / σ ölçeği — σ'ya bölünmüş ham veriden. */
export const RESIDUAL_NOTE_SIGMA = "residual / magSigma · kalibre nT değil";

/** Residual ölçeği — σ'ya bölünmemiş ham veriden. */
export const RESIDUAL_NOTE_RAW = "ham residual · σ’ya bölünmedi · kalibre nT değil";

/** Saha özeti / rapor çıktısında varsayılan residual notu. */
export const RESIDUAL_NOTE_DEFAULT = "residual σ · kalibre nT değil";

/** Invert proxy — dipol ayak izi. Sahne etiketi ve lejant notu. */
export const INVERT_NOTE = "uydurma ayak izi · CAD değil · ölçülen kontürü değiştirmez";

/** Invert proxy açıldığında durum satırında gösterilen kısa not. */
export const INVERT_NOTE_SHORT = "uydurma ayak izi (CAD değil)";

/** Jeotermal ısı skoru — manyetik residual |σ|. */
export const HEAT_PROXY_NOTE = "gerçek °C değil";

/** Jeotermal sahne katmanı etiketi. */
export const HEAT_PROXY_LAYER_NOTE = "Isı anomalisi proxy (|σ|) — gerçek °C değil";

/** Jeotermal AI özeti başlığı. */
export const HEAT_PROXY_TITLE = "AI yorumu (jeotermal proxy — gerçek °C değil)";

/** Jeotermal AI özet gövdesi — skorin ne olduğunu tek cümlede söyler. */
export const HEAT_PROXY_DISCLAIMER =
  "Bu skor gerçek sıcaklık (°C) değildir; manyetik residual |σ| tabanlı ısı anomalisi proxy’sidir.";

/** GeoJSON çıktısında plan koordinatının niteliği. */
export const PLAN_COORDINATE_DISCLAIMER = "Plan metre koordinat; CAD / gerçek cisim şekli değil.";
