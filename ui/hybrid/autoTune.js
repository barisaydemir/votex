/**
 * autoTune.js — AUTO Akıllı Ayarlar · Kural Tabanlı Parametre Motoru
 *
 * Veri profiline (dataProfiler.js) bakarak analiz parametrelerini otomatik önerir.
 * Öğrenme döngüsü: kullanıcı AUTO sonrası bir slider'ı elle değiştirirse,
 * aynı profil tipinde sonraki sefere o değer önerilir (localStorage).
 *
 * Tamamen bağımsız — silindiğinde hiçbir şey bozulmaz.
 *
 * Kullanım:
 *   import { computeSuggestions, applySuggestions, hashProfile } from "./autoTune.js";
 *   const suggestions = computeSuggestions(profile, hashProfile(profile));
 *   applySuggestions(suggestions); // DOM slider'larına yazar
 */

/* ── Parametre Rehberi (DOM slider id → sınırlar) ──────── */

const PARAM_GUIDE = {
  "csv-pool-size":     { min: 10,   max: 100,  step: 5 },
  "csv-fit":           { min: 50,   max: 100,  step: 5 },
  "csv-point-size":    { min: 0.05, max: 1.0,  step: 0.05 },
  "csv-slice-count":   { min: 4,    max: 16,   step: 1 },
  "csv-threshold":     { min: 0.3,  max: 2.0,  step: 0.05 },
  "csv-min-strength":  { min: 0.05, max: 1.0,  step: 0.05 },
  "csv-grid-res":      { min: 8,    max: 64,   step: 1 },
  "csv-sigma":         { min: 1,    max: 4,    step: 0.5 },
  "unified-csv-weight":{ min: 0,    max: 100,  step: 5 },
  "main-sensitivity-slider": { min: 0, max: 100, step: 5 }, // Yapı hassasiyeti % (min güven 0.80 ↔ 0.15)
};

/* ── Otonom (veriden seçilen) parametreler ───────────── */

/**
 * CSV yüklemesinde VERİDEN seçilen parametreler: dilim sayısı, tespit eşiği,
 * min güç ve sigma. Kalanlar (havuz/sığdırma/nokta boyutu/grid) görsel tercih
 * olduğu için istatistikten seçilmez, elle kalır.
 */
export const CSV_AUTO_PARAM_IDS = [
  "csv-slice-count",
  "csv-threshold",
  "csv-min-strength",
  "csv-sigma",
];

/** Parametre başlıkları — öneri kartı ve otonom not için TEK kaynak. */
const PARAM_TITLES = {
  "csv-pool-size": "Havuz Boyutu",
  "csv-fit": "Sığdırma Payı",
  "csv-point-size": "Nokta Boyutu",
  "csv-slice-count": "Dilim Sayısı",
  "csv-threshold": "Tespit Eşiği",
  "csv-min-strength": "Min Güç",
  "csv-grid-res": "Grid Çözünürlüğü",
  "csv-sigma": "Sigma (σ)",
  "unified-csv-weight": "CSV Desteği",
  "main-sensitivity-slider": "Yapı Hassasiyeti",
};

/** id → görünen biçim (kart, otonom not ve etiket aynı biçimi kullanır). */
const PARAM_FORMATS = {
  "csv-pool-size": (v) => `${v} m`,
  "csv-fit": (v) => `%${v}`,
  "csv-point-size": (v) => Number(v).toFixed(2),
  "csv-slice-count": (v) => String(v),
  "csv-threshold": (v) => Number(v).toFixed(2),
  "csv-min-strength": (v) => Number(v).toFixed(2),
  "csv-grid-res": (v) => `${v}³`,
  "csv-sigma": (v) => Number(v).toFixed(1),
  "unified-csv-weight": (v) => `%${v}`,
  "main-sensitivity-slider": (v) => `%${v}`,
};

/** id → bağlı etiket span'i (sessiz uygulamada da etiket senkronlanır). */
const PARAM_LABEL_IDS = {
  "csv-pool-size": "csv-pool-size-label",
  "csv-fit": "csv-fit-label",
  "csv-point-size": "csv-point-size-label",
  "csv-slice-count": "csv-slice-count-label",
  "csv-threshold": "csv-threshold-label",
  "csv-min-strength": "csv-min-strength-label",
  "csv-grid-res": "csv-grid-res-label",
  "csv-sigma": "csv-sigma-label",
};

/** Otonom not için kısa etiketler (uzun başlıklar satırı şişirir). */
const PARAM_SHORT = {
  "csv-slice-count": "dilim",
  "csv-threshold": "tespit eşiği",
  "csv-min-strength": "min güç",
  "csv-sigma": "σ",
};

/** Parametre başlığı (bilinmeyen id kendisini döner). */
export function paramTitle(id) {
  return PARAM_TITLES[id] || id;
}

/** Değerin görünen biçimi. */
export function formatParamValue(id, v) {
  const f = PARAM_FORMATS[id];
  return f ? f(v) : String(v);
}

/** Bağlı etiket span'ini güncelle (span yoksa sessizce geç). */
export function syncParamLabel(id, value) {
  if (typeof document === "undefined") return;
  const labelId = PARAM_LABEL_IDS[id];
  if (!labelId) return;
  const lbl = document.getElementById(labelId);
  if (lbl) lbl.textContent = formatParamValue(id, value);
}

/**
 * Otonom akışta uygulanan öneriler için tek satır özet.
 * Öneri yoksa "" döner — arayüz uydurma metin göstermez.
 */
export function autoTuneNoteText(suggestions) {
  const parts = (suggestions || [])
    .filter((s) => s && s.value != null)
    .map((s) => `${PARAM_SHORT[s.id] || paramTitle(s.id)} ${formatParamValue(s.id, s.value)}${s.learned ? " 🧠" : ""}`);
  if (!parts.length) return "";
  return `⚡ Veriden seçildi: ${parts.join(" · ")}`;
}

const FEEDBACK_KEY = "votex.autotune.feedback.v1";
const FEEDBACK_MAX_KEYS = 60;

/* ── Yardımcılar ─────────────────────────────────────── */

function clamp(value, guide) {
  const v = Number(value);
  if (!Number.isFinite(v)) return null;
  return Math.max(guide.min, Math.min(guide.max, v));
}

/** Profil kalite sınıfı — kuralların ortak dili */
function qualityClass(profile) {
  const csv = profile?.csv;
  const img = profile?.image;
  if (csv) {
    if (csv.snr < 1.5) return "noisy";
    if (csv.snr < 2.5) return "normal";
    return "clean";
  }
  if (img) {
    if (!img.lutOk) return "noisy";
    if (img.anomalyLoad > 0.6) return "normal";
    return "clean";
  }
  return "normal";
}

/* ── Kural Seti ───────────────────────────────────────── */

/**
 * Her kural: (profile) → { value, reason } ya da null (önerme).
 * Kurallar veri istatistiğine dayalı, deterministik ve açıklanabilir.
 */
const RULES = {
  /* Havuz boyutu: CSV alanının en büyük kenarını ~1.25 kat ört */
  "csv-pool-size": (p) => {
    const csv = p.csv;
    if (!csv) return null;
    const span = Math.max(csv.widthM, csv.heightM);
    const val = clamp(span * 1.25, PARAM_GUIDE["csv-pool-size"]);
    if (val == null) return null;
    return { value: val, reason: `Saha en geniş kenarı ${span.toFixed(0)} m` };
  },

  /* Sığdırma payı: boşluklu taramada kutuyu biraz daha doldur */
  "csv-fit": (p) => {
    const csv = p.csv;
    if (!csv) return null;
    const val = csv.gapRatio > 0.3 ? 90 : csv.gapRatio > 0.15 ? 88 : 85;
    return {
      value: clamp(val, PARAM_GUIDE["csv-fit"]),
      reason: csv.gapRatio > 0.15
        ? `Tarama boşluklu (gap %${Math.round(csv.gapRatio * 100)})`
        : "Tarama düzenli",
    };
  },

  /* Nokta boyutu: yoğun veride küçük göster */
  "csv-point-size": (p) => {
    const csv = p.csv;
    if (!csv) return null;
    const val = csv.density > 5 ? 0.1 : csv.density > 1 ? 0.15 : 0.2;
    return { value: clamp(val, PARAM_GUIDE["csv-point-size"]), reason: `${csv.density.toFixed(1)} nokta/m²` };
  },

  /* Dilim sayısı: büyük sahada daha çok dilim */
  "csv-slice-count": (p) => {
    const csv = p.csv;
    if (!csv) return null;
    const val = csv.areaM2 > 800 ? 12 : csv.areaM2 > 300 ? 10 : 8;
    return { value: clamp(val, PARAM_GUIDE["csv-slice-count"]), reason: `Alan ${csv.areaM2.toFixed(0)} m²` };
  },

  /* Tespit eşiği: gürültülü veride yükselt, temizde düşür */
  "csv-threshold": (p) => {
    const q = qualityClass(p);
    if (!p.csv) return null;
    const val = q === "noisy" ? 1.3 : q === "normal" ? 0.9 : 0.6;
    return {
      value: clamp(val, PARAM_GUIDE["csv-threshold"]),
      reason: q === "noisy" ? `Gürültülü veri (SNR ${p.csv.snr.toFixed(1)})` : q === "normal" ? "SNR normal" : `Temiz veri (SNR ${p.csv.snr.toFixed(1)})`,
    };
  },

  /* Min güç: gürültüde yükselt, temizde düşür */
  "csv-min-strength": (p) => {
    const q = qualityClass(p);
    if (!p.csv) return null;
    const val = q === "noisy" ? 0.6 : q === "normal" ? 0.45 : 0.35;
    return { value: clamp(val, PARAM_GUIDE["csv-min-strength"]), reason: "Gürültü eşiği" };
  },

  /* Grid çözünürlüğü: nokta yoğunluğuna göre */
  "csv-grid-res": (p) => {
    const csv = p.csv;
    if (!csv) return null;
    const val = csv.density < 0.5 ? 16 : csv.density <= 2 ? 32 : 48;
    return { value: clamp(val, PARAM_GUIDE["csv-grid-res"]), reason: `${csv.pointCount} nokta` };
  },

  /* Sigma: boşluklu taramada yumuşatma artar */
  "csv-sigma": (p) => {
    const csv = p.csv;
    if (!csv) return null;
    const val = csv.gapRatio > 0.3 ? 3 : csv.gapRatio > 0.15 ? 2.5 : 2;
    return { value: clamp(val, PARAM_GUIDE["csv-sigma"]), reason: "Ara değerleme gücü" };
  },

  /* Hibrit ağırlık: iki kaynak varsa kaliteye göre paylaş */
  "unified-csv-weight": (p) => {
    if (!p.image || !p.csv) return null; // tek kaynak: değiştirme
    let val = 70;
    let reason = "CSV birincil kaynak";
    if (!p.image.lutOk) { val = 80; reason = "Görsel renk şeridi zayıf"; }
    else if (p.csv.snr > 2.5 && p.image.anomalyLoad > 0.5) { val = 50; reason = "İki kaynak da güçlü — 50/50"; }
    else if (p.csv.snr < 1.5) { val = 60; reason = "CSV gürültülü — görsel payı arttı"; }
    return { value: clamp(val, PARAM_GUIDE["unified-csv-weight"]), reason };
  },

  /* Yapı hassasiyeti: gürültülü veride daha katı (yanlış pozitif önlenir), temiz veride detaycı */
  "main-sensitivity-slider": (p) => {
    if (!p.image && !p.csv) return null; // veri yokken önerme
    const q = qualityClass(p);
    // %0-100 hassasiyet: gürültülü → 50 (min güven ~0.48), temiz/normal → 60 (~0.41)
    const val = q === "noisy" ? 50 : 60;
    const reason = q === "noisy" ? "Gürültülü veri — hassasiyet düşürüldü" : "Standart hassasiyet";
    const pct = clamp(val, PARAM_GUIDE["main-sensitivity-slider"]);
    return pct == null ? null : { value: pct, reason };
  },
};

/* ── Öneri Hesaplama ─────────────────────────────────── */

/**
 * Profil + öğrenilmiş tercihlerden parametre önerileri üret.
 *
 * @param {Object} profile - buildProfile() sonucu
 * @param {string} [profileKey] - hashProfile() sonucu (öğrenme anahtarı)
 * @returns {Array<{id, value, reason, learned}>} öneri listesi
 */
export function computeSuggestions(profile, profileKey) {
  const out = [];
  const learned = getLearned(profileKey);

  for (const [id, rule] of Object.entries(RULES)) {
    const res = rule(profile);
    if (!res || res.value == null) continue;

    // Öğrenilmiş değer varsa önceliklidir
    const learnedEntry = learned?.[id];
    if (learnedEntry != null) {
      const guide = PARAM_GUIDE[id];
      const lv = clamp(learnedEntry.value, guide);
      if (lv != null) {
        out.push({ id, value: lv, reason: "Önceki tercihiniz", learned: true });
        continue;
      }
    }
    out.push({ id, value: res.value, reason: res.reason, learned: false });
  }
  return out;
}

/* ── DOM Uygulama ────────────────────────────────────── */

/**
 * Önerileri DOM slider'larına uygular (value yazar, input+change event tetikler).
 * DOM elemanı yoksa sessizce atlanır.
 *
 * `silent: true` → değer + bağlı etiket yazılır, event TETİKLENMEZ. Otonom
 * akışta kullanılır: slider dinleyicileri ağır 3D yeniden kurulumunu ayrı
 * ayrı zamanlamasın, çağıran tek seferde kursun.
 *
 * @param {Array<{id, value}>} suggestions
 * @param {(id: string) => void} [onParamChange] - her değişimde geri çağrı
 * @param {{ silent?: boolean }} [options]
 * @returns {{ applied: Array<{id, oldValue, newValue}>, skipped: string[] }}
 */
export function applySuggestions(suggestions, onParamChange, options = {}) {
  const silent = !!options.silent;
  const applied = [];
  const skipped = [];
  for (const s of suggestions || []) {
    const el = document.getElementById(s.id);
    if (!el || s.value == null) { skipped.push(s.id); continue; }
    const oldValue = Number(el.value);
    const newValue = clamp(s.value, PARAM_GUIDE[s.id] || { min: -Infinity, max: Infinity, step: 0.01 });
    if (newValue == null) { skipped.push(s.id); continue; }
    el.value = String(newValue);
    if (silent) {
      // Etiket elle senkronlanır (event yok) — değer ile yazı tutarlı kalsın
      syncParamLabel(s.id, newValue);
    } else {
      // Bağlı etiketler ve yeniden hesaplamalar event ile uyanır
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      if (onParamChange) onParamChange(s.id);
    }
    applied.push({ id: s.id, oldValue, newValue });
  }
  return { applied, skipped };
}

/** Parametre rehberini dışa aç (test/panel için) */
export function getParamGuide() {
  return { ...PARAM_GUIDE };
}

/** Kural listesinin id'leri (test için) */
export function getRuleIds() {
  return Object.keys(RULES);
}

/* ── Öğrenme Döngüsü (Feedback Store) ────────────────── */

function readStore() {
  try {
    const raw = localStorage.getItem(FEEDBACK_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
  try {
    // Boyut sınırla — en eski anahtarları at
    const keys = Object.keys(store);
    if (keys.length > FEEDBACK_MAX_KEYS) {
      const sorted = keys.sort((a, b) => (store[a].lastAt || 0) - (store[b].lastAt || 0));
      for (const k of sorted.slice(0, keys.length - FEEDBACK_MAX_KEYS)) delete store[k];
    }
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn("[AutoTune] Feedback kaydı yazılamadı:", e);
  }
}

/**
 * Kullanıcı AUTO'dan sonra bir parametreyi elle değiştirdi — öğren.
 *
 * @param {string} profileKey - hashProfile() sonucu
 * @param {string} paramId - slider id
 * @param {number} userValue - kullanıcının tercih ettiği değer
 */
export function recordUserOverride(profileKey, paramId, userValue) {
  if (!profileKey || !paramId || profileKey === "none") return;
  const guide = PARAM_GUIDE[paramId];
  if (!guide) return;
  const v = clamp(userValue, guide);
  if (v == null) return;

  const store = readStore();
  if (!store[profileKey]) store[profileKey] = { overrides: {}, lastAt: 0 };
  const o = store[profileKey].overrides;
  if (!o[paramId]) o[paramId] = { value: v, count: 0, lastAt: 0 };
  o[paramId].value = v;
  o[paramId].count = (o[paramId].count || 0) + 1;
  o[paramId].lastAt = Date.now();
  store[profileKey].lastAt = Date.now();
  writeStore(store);
}

/** Bir profil için öğrenilmiş tercihleri getir */
export function getLearned(profileKey) {
  if (!profileKey || profileKey === "none") return null;
  const store = readStore();
  return store[profileKey]?.overrides || null;
}

/** Tüm öğrenme kaydını sıfırla */
export function resetLearning() {
  try {
    localStorage.removeItem(FEEDBACK_KEY);
  } catch { /* yoksay */ }
}

/** Öğrenme durumu özeti (panel gösterimi için) */
export function getLearningStats() {
  const store = readStore();
  const keys = Object.keys(store);
  let totalOverrides = 0;
  for (const k of keys) {
    totalOverrides += Object.keys(store[k]?.overrides || {}).length;
  }
  return { profileCount: keys.length, totalOverrides };
}
