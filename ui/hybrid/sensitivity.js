/**
 * sensitivity.js — Yapı Tespit Hassasiyeti ve Kademe Dönüştürücü.
 *
 * Eşik katsayılarının TEK KAYNAĞI `shared/sensitivity.json` dosyasıdır;
 * Rust tarafı (`src-tauri/src/sensitivity.rs`) aynı dosyayı `include_str!`
 * ile okur. `golden` vektörleri iki taraftaki birim testlerle ortak doğrulanır.
 *
 * Kademe modeli:
 *   - ONAYLI (confirmed): yüksek oranlı tespitler (z-skor ≥ confirmedZ VEYA
 *     güven ≥ confirmedConf) hassasiyet eşiğinden MUAFTIR — çubuk kısalsa da
 *     asla silinmezler. Amaç: yüksek oranlı yapı ve anomalileri açığa çıkarmak.
 *   - ADAY (candidate): min_confidence / min_area aday eşiğini geçenler.
 *   - GÜRÜLTÜ (noise): kalanlar — listeden düşer, 3D'de soluk gösterilir.
 *
 * Çubuk oynatılınca füzyon tespitlerinin kademesi YERİNDE yeniden türetilir
 * (`annotateTierInPlace`): aday ↔ gürültü sınırını min alan/güven çizer, ONAYLI
 * sınırları (confirmedZ/confirmedConf) çubuktan MUAFTIR — çubuk kısalsa da
 * güçlü tespit zayıflamaz.
 *
 * Çubuk ayrıca keşif tohumunu (seed_z) sürer: yüksek hassasiyet zayıf ama
 * tutarlı anomalileri de KEŞFEDER, düşük hassasiyet yalnız güçlü sinyali.
 *
 * ÖLÇÜLÜ satırlar (ELIC yapı motoru · CSV dilim analizi) füzyon zincirinin
 * dışındadır ve z-skoru taşımaz; onların kademesi de AYNI eşiklerden
 * çıkarılır (`measuredTier`: sinyal gücü + güven ortalaması, ya da kendi
 * z-benzeri ölçümü) — ikinci bir eşik listesi yok.
 */
// Import attribute ZORUNLU: Node 25 bu olmadan JSON modülünü reddeder
// (`ERR_IMPORT_ATTRIBUTE_MISSING`) ve sonda başsız koşamaz (ölçüldü 2026-12-13).
import spec from "../../shared/sensitivity.json" with { type: "json" };

const MATCH_MIN = spec.match_threshold.min;
const MATCH_RANGE = spec.match_threshold.range;
const AREA_MAX = spec.min_area.max;
const AREA_RANGE = spec.min_area.range;
const CONF_MAX = spec.min_confidence.max;
const CONF_RANGE = spec.min_confidence.range;
const SEED_Z_MAX = spec.seed_z.max;
const SEED_Z_RANGE = spec.seed_z.range;
const CONFIRMED_Z = spec.confirmed.z;
const CONFIRMED_CONF = spec.confirmed.confidence;

/**
 * Şiddet → 0–1 ölçeğinin tavanı: bir ölçüm "4 kat" ve üstünde tepe sayılır.
 * Uygulamada zaten kullanılan kural (`detectionScore`, `structureTiers`),
 * ölçülü satırların sinyal ölçeğini de bu taşır — ikinci bir tavan yazma.
 */
export const STRENGTH_CEILING = 4;

/** Güven alanı 0–1'e normalize (0–100 ölçeğinde gelmiş olabilir). */
function confNorm(a) {
  if (typeof a?.confidence !== "number") return null;
  return a.confidence > 1 ? a.confidence / 100 : a.confidence;
}

/**
 * Hassasiyet yüzdesini (%0 - %100) teknik analiz eşiklerine dönüştürür.
 * @param {number} percent — 0 ile 100 arasında hassasiyet değeri
 * @returns {{
 *   percent: number,
 *   normalized: number,
 *   matchThreshold: number,
 *   minArea: number,
 *   minConfidence: number,
 *   seedZ: number,
 *   confirmedZ: number,
 *   confirmedConf: number,
 *   label: string,
 *   badgeColor: string,
 *   description: string
 * }}
 */
export function calculateSensitivityParameters(percent = 50) {
  const num = Number(percent);
  const p = Math.max(0, Math.min(100, Number.isFinite(num) ? num : 50));
  const norm = p / 100.0;

  // Renk/Sinyal Toleransı (0.15 katı .. 0.60 maksimum detay)
  const matchThreshold = Number((MATCH_MIN + norm * MATCH_RANGE).toFixed(3));

  // Min Yapı Piksel Alanı (250px kütlesel .. 15px ince detay)
  const minArea = Math.round(AREA_MAX - norm * AREA_RANGE);

  // ADAY güven eşiği (%80 katı .. %15 hassas sinyaller) — ONAYLI kademe muaf
  const minConfidence = Number((CONF_MAX - norm * CONF_RANGE).toFixed(2));

  // Keşif tohumu (σ): 2.5σ yalnız güçlü .. 1.0σ zayıf ama tutarlı anomaliler
  const seedZ = Number((SEED_Z_MAX - norm * SEED_Z_RANGE).toFixed(3));

  let label = "Dengeli";
  let badgeColor = "#eab308";
  let description = "Dengeli keşif · yüksek oranlılar ONAYLI, zayıflar ADAY";

  if (p <= 20) {
    label = "🔴 Katı (Düşük)";
    badgeColor = "#ef4444";
    description = "Katı aday eşiği · ONAYLI yüksek oranlı yapılar her koşulda görünür";
  } else if (p <= 45) {
    label = "🟠 Düşük";
    badgeColor = "#f97316";
    description = "Yalnız güçlü-orta yapılar aday olur · ONAYLI kademe muaf";
  } else if (p <= 65) {
    label = "🟡 Dengeli";
    badgeColor = "#eab308";
    description = "Dengeli keşif · yüksek oranlılar ONAYLI, zayıflar ADAY";
  } else if (p <= 85) {
    label = "🟢 Yüksek";
    badgeColor = "#3edc8c";
    description = "Zayıf anomali keşfi açık · tohum eşiği düşer, yeni yapılar açığa çıkar";
  } else {
    label = "🔵 Maksimum (Detaylı)";
    badgeColor = "#3b82f6";
    description = "Maksimum keşif · en zayıf tutarlı sinyaller bile aday kademeye girer";
  }

  return {
    percent: p,
    normalized: norm,
    matchThreshold,
    minArea,
    minConfidence,
    seedZ,
    confirmedZ: CONFIRMED_Z,
    confirmedConf: CONFIRMED_CONF,
    label,
    badgeColor,
    description,
  };
}

/**
 * Tespitin "oran" skoru (0–1): manyetik güç (z-skor) + güven bileşimi.
 * Yüksek oranlı tespitlerin sıralanması ve vurgulanması için kullanılır.
 * @param {Object} a — tespit nesnesi ({zScore, magnetic, confidence, area})
 * @returns {number} 0–1 arası oran skoru
 */
export function detectionScore(a = {}) {
  const strength =
    typeof a.zScore === "number"
      ? Math.min(1, Math.abs(a.zScore) / STRENGTH_CEILING)
      : Math.min(1, Math.abs(a.magnetic || 0) / 500);
  const conf = confNorm(a) ?? 0.5;
  return Math.max(0, Math.min(1, 0.65 * strength + 0.35 * conf));
}

/**
 * Tek tespiti kademele: 'confirmed' | 'candidate' | 'noise'.
 * ONAYLI tespitler hassasiyet eşiğinden muaftır.
 * @param {Object} a — tespit nesnesi
 * @param {Object} params — calculateSensitivityParameters çıktısı
 * @returns {'confirmed'|'candidate'|'noise'}
 */
export function tierDetection(a, params) {
  const conf = confNorm(a);
  const zs = Math.abs(a.zScore || 0);
  if (zs >= params.confirmedZ || (conf != null && conf >= params.confirmedConf)) {
    return "confirmed";
  }
  // ÖLÇÜLEN düşük bölge (kısa kenar ≥ 0,5 m tutarlı çukur, `structureTiers.
  // VOID_MIN_SPAN_M`) ONAYLIdır: kanıtı piksel ALANI değil kendi ayak izidir.
  // `min_area` görüntü hücresi ölçeğinde kalibre edilmiştir (%50 → 133 hücre);
  // 0,13 m'lik nokta ızgarasında 133 hücre 2,2 m² demek olduğu için gerçek
  // boşluklar (0,65–2,39 m ölçüldü) hep elenip yalnız tek hücrelik gürültü
  // z ≥ 2 ile "onaylı" kalıyordu (ölçüldü: 6 kayıtta 8 boşluğun 7'si 1 hücre).
  if (a.measuredRegion === true) return "confirmed";
  const areaOk = typeof a.area !== "number" || a.area >= params.minArea;
  const judged = conf != null || typeof a.zScore === "number";
  if (!judged) return areaOk ? "candidate" : "noise";
  if (conf != null && conf >= params.minConfidence && areaOk) return "candidate";
  return "noise";
}

/**
 * Ham ölçümden 0–1 değer (0–100 ölçeğinde gelmiş olabilir); ölçüm yoksa `null`.
 *
 * `null`/boş değer 0'a ÇEVRİLMEZ: ölçülmemiş kanal ortalamaya 0 diye girerse
 * satır haksız yere "zayıf" olur (ölçüldü: güveni 0.9 olan oda, genliği
 * okunmadığı için ortalamada 0 ile birleşip 0.45'e düşüyordu).
 */
function unitOf(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  const v = n > 1 ? n / 100 : n;
  return Math.max(0, Math.min(1, v));
}

/**
 * ÖLÇÜLÜ satırın kademesi (ELIC yapı motoru · CSV dilim analizi) — TEK karar.
 *
 * Sadece kademeyi verir; gerekçe (hangi kanal, hangi eşik) `measuredTierEvidence`
 * çıktısındadır ve operatöre obje kartında yazılır.
 * Neden: füzyon zincirinin dışındaki satırların kademesi yoktu ve hepsi "orta"
 * sayılıyordu; o zaman "zayıf" süzgeci bu satırlar için hiçbir şey yapmıyor ve
 * sahne künyesi kovalardan birini boş gösteriyordu. Burada kademe ÖLÇÜLEN
 * kanallardan çıkarılır:
 *   · `confidence` — kaynağın kendi güveni (ELIC yapı motoru, 0–1);
 *   · `signal` — ölçülen anomali şiddeti (0–1 ölçeğine ÇAĞIRAN taşır,
 *     `objectSummary` kaynak başına eşler).
 * İki kanal birlikte varsa ORTALAMASI alınır: ikisinin ortak ölçeği budur
 * (operatör isteği: "sinyal gücü güven ortalaması"); tek kanal varsa puan
 * odur — uydurma kanal üretilmez.
 *
 * Eşikler YENİ DEĞİLDİR: hepsi `calculateSensitivityParameters`ten gelir, yani
 * füzyon kademesinin okuduğu aynı kaynak (`shared/sensitivity.json`). ONAYLI
 * sınırı sabittir (puan ≥ confirmedConf) ve hassasiyet eşiğinden MUAFTIR;
 * "orta" ile "zayıf" arasındaki sınırı operatörün çubuğu çizer (min güven) —
 * çubuk böylece ölçülü satırları da süzer.
 *
 * Z-SKOR KANALI YOKTUR: eşiklerin z kısmı (confirmedZ/seedZ) ızgara HÜCRE
 * tepeleri için kalibre edilmiştir; bölge ortalaması (CSV şiddeti) o eksende
 * sistematik olarak "zayıf" düşer (ölçüldü: 0.45–6 aralığındaki CSV
 * şiddetlerinin çoğu seedZ 1.75 altında kalıyordu). Kaynak kendi şiddetini
 * 0–1 ölçeğine `measuredStrengthScore` ile taşır, kademe tek ölçekte karar
 * verir.
 *
 * EDİLGENLİK: hiçbir kanal yoksa `null` döner — burada "orta" DENMEZ, çağıran
 * yerin kademe eşlemesi (`tierFilter.tierKeyFor`) bugünkü gibi "orta"ya düşer;
 * ikinci bir kademe/sözcük eşlemesi yazılmaz.
 *
 * @param {{confidence?:number, signal?:number}} [evidence]
 * @param {Object} [params] — `calculateSensitivityParameters` çıktısı
 * @returns {'confirmed'|'candidate'|'noise'|null}
 */
export function measuredTier(evidence = {}, params = null) {
  return measuredTierEvidence(evidence, params).tier;
}

/**
 * ÖLÇÜLÜ satırın kademesi VE "neden bu kademe?" kanıtı — TEK karar yeri.
 *
 * `measuredTier` bunun `tier` alanını döndürür; obje kartının "Neden" satırı da
 * AYNI nesneden okunur (`objectSummary.tierWhyText`). Böylece operatöre
 * gösterilen gerekçe ile satırın kademesi tanım gereği çakışamaz — metni
 * üretmek için eşikleri ikinci kez hesaplayan bir yol yazma.
 *
 * Kanal listesi OKUNAN ölçümleri taşır (`confidence` → güven, `signal` → kaynağın
 * şiddet/genlik ölçümü); ölçülmemiş kanal listeye GİRMEZ, çünkü ortalamaya 0
 * diye girseydi satır haksız yere "zayıf" olurdu.
 *
 * @param {{confidence?:number, signal?:number}} [evidence]
 * @param {Object} [params] — `calculateSensitivityParameters` çıktısı
 * @returns {{
 *   tier: 'confirmed'|'candidate'|'noise'|null,
 *   score: number|null,
 *   channels: Array<{key:'confidence'|'signal', value:number}>,
 *   boundary: {key:'confirmed'|'candidate', threshold:number, crossed:boolean}|null
 * }} — ölçüm yoksa `tier`/`score`/`boundary` `null`, `channels` boş
 */
export function measuredTierEvidence(evidence = {}, params = null) {
  const p = params && typeof params === "object" ? params : calculateSensitivityParameters(50);
  const channels = [];
  const confidence = unitOf(evidence.confidence);
  if (confidence !== null) channels.push({ key: "confidence", value: confidence });
  const signal = unitOf(evidence.signal);
  if (signal !== null) channels.push({ key: "signal", value: signal });
  if (channels.length === 0) {
    // Ölçüm yok → karar yok (kademe `null`; "orta" demek çağıranın işi).
    return { tier: null, score: null, channels: [], boundary: null };
  }
  // Kanal nesnelerinin `value` alanı toplanır (nesneyi doğrudan toplamak NaN verir).
  const score = channels.reduce((sum, channel) => sum + channel.value, 0) / channels.length;

  // ONAYLI: sabit eşik, hassasiyet çubuğundan MUAF (çubuk kısalsa da güçlü).
  if (score >= p.confirmedConf) {
    return {
      tier: "confirmed",
      score,
      channels,
      boundary: { key: "confirmed", threshold: p.confirmedConf, crossed: true },
    };
  }
  // ADAY: çubuğun çizdiği sınır — aynı eşik hem geçildiğinde hem geçilemediğinde
  // okunur (operatör "hangi eşiği geçemedi" sorusunu da görebilsin).
  return {
    tier: score >= p.minConfidence ? "candidate" : "noise",
    score,
    channels,
    boundary: { key: "candidate", threshold: p.minConfidence, crossed: score >= p.minConfidence },
  };
}

/**
 * ÖLÇÜLEN şiddeti (CSV dilim şiddeti gibi sınırsız bir oran) 0–1 sinyal
 * ölçeğine taşır — kademe kararının okuduğu ölçek.
 *
 * TAVAN TEK KAYNAKTAN gelir: `confirmedZ` (ONAYLI z eşiği, `shared/sensitivity.json`).
 * Gerekçe: `confirmedZ` hücre TEPESİ için "onaylı" demektir; bölge ORTALAMASI
 * (satırın ölçtüğü şey) aynı sahada sistematik olarak daha küçüktür, bu yüzden
 * onaylı σ seviyesi bölge ölçeği için tavan sayılır. Sabit bir çarpan (ör. /4)
 * yazma: gerçek veride CSV şiddetleri 0.8–3.0 aralığında yaşar ve /4 onların
 * TAMAMINI "zayıf" yapıyordu (ölçüldü: iki gerçek örnekte 12/12 ve 24/24 zayıf;
 * `/confirmedZ` ile 2 güçlü/6 orta/4 zayıf ve 20/4/0 dağılıyor).
 *
 * @param {number|null} strength — ölçülen şiddet (ör. `region.strength`)
 * @param {Object} [params] — `calculateSensitivityParameters` çıktısı
 * @returns {number|null} 0–1 sinyal (ölçüm yoksa `null`)
 */
export function measuredStrengthScore(strength, params = null) {
  if (strength === null || strength === undefined || strength === "") return null;
  const n = typeof strength === "number" ? strength : Number(strength);
  if (!Number.isFinite(n)) return null;
  const p = params && typeof params === "object" ? params : calculateSensitivityParameters(50);
  const ceiling = Number.isFinite(p.confirmedZ) && p.confirmedZ > 0 ? p.confirmedZ : CONFIRMED_Z;
  return Math.min(1, Math.abs(n) / ceiling);
}

/**
 * Tespit listesini kademeleyip `tier` ve `score` alanlarıyla zenginleştirir.
 * @param {Array} anomalies
 * @param {number} sensitivityPercent — %0 - %100
 * @returns {Array} tier/score eklenmiş yeni liste (orijinal sıra korunur)
 */
export function annotateTiers(anomalies = [], sensitivityPercent = 50) {
  if (!Array.isArray(anomalies)) return [];
  const params = calculateSensitivityParameters(sensitivityPercent);
  return anomalies.map((a) => annotateTierInPlace({ ...a }, params));
}

/**
 * Tespitin kademesini YERİNDE yaz (`tier` + `score`) — kopya üretmez.
 *
 * Neden gerekli: sahneye çizilen füzyon tespitleri (`tieredStructures`) liste
 * satırlarının `ref`i ve mesh'lerin `userData.structure`ıdır; çubuk oynatılınca
 * kademe bu NESNELERİN üzerinde güncellenmelidir, yoksa kopya üretilir ve
 * sahne/liste eski kademede kalır ("3B'de odakla" eşleşmesi de bozulurdu).
 * Karar kuralı TEKTİR: `tierDetection` + `detectionScore` (`annotateTiers` de
 * bunu kullanır) — ikinci bir eşik/kademe kuralı yazma.
 *
 * @param {Object} det
 * @param {Object} params — `calculateSensitivityParameters` çıktısı
 * @returns {Object} aynı nesne (zincirleme için)
 */
export function annotateTierInPlace(det, params) {
  if (!det || typeof det !== "object") return det;
  const p = params && typeof params === "object" ? params : calculateSensitivityParameters(50);
  det.tier = tierDetection(det, p);
  det.score = detectionScore(det);
  return det;
}

/**
 * Kademe kırılımı: {confirmed, candidate, noise, kept}.
 */
export function summarizeTiers(anomalies = [], sensitivityPercent = 50) {
  const tiers = annotateTiers(anomalies, sensitivityPercent);
  const counts = { confirmed: 0, candidate: 0, noise: 0, kept: 0 };
  for (const t of tiers) {
    counts[t.tier] += 1;
    if (t.tier !== "noise") counts.kept += 1;
  }
  return counts;
}

/**
 * Kesim ölçütü: elenmemiş kademeler (gürültü HARİÇ).
 *
 * Not: HİBRİT obje listesi artık bu kesimi UYGULAMAZ — panel zayıf kademeyi de
 * yazar ("en güçlüden en zayıfa", bkz. `objectSummary.hybridObjectRows`).
 * `kept` elenmemiş kümeyi isteyen yollar (`filterDetectionsBySensitivity`) için
 * kalır.
 */
const isKeptTier = (t) => t.tier !== "noise";

/**
 * Sahne + panel için TEK annotate geçişi.
 *
 * Neden: sahne `tiered` listesini çizer, panel de `tiered`i listeler (hepsi).
 * İki ayrı geçiş yapılırsa `annotateTiers` KOPYA üretir ve liste satırı
 * sahnedeki mesh'le eşleşemez — "3B'de odakla" yanlışlıkla "bu obje 3B
 * sahnede çizilmiyor" der. Aynı geçişte üretilen nesneler paylaşılınca
 * nesne kimliği odak anahtarı olur.
 *
 * @param {Array} anomalies
 * @param {number} sensitivityPercent — %0 - %100
 * @returns {{tiered: Array, kept: Array}}
 */
export function tieredStructureSets(anomalies = [], sensitivityPercent = 50) {
  const tiered = annotateTiers(anomalies, sensitivityPercent);
  return { tiered, kept: tiered.filter(isKeptTier) };
}

/**
 * Tespitleri hassasiyet seviyesine göre süzer — TEK KESİM NOKTASI.
 * ONAYLI (yüksek oranlı) tespitler her koşulda geçer; çubuk yalnız ADAY
 * eşiğini (min güven / min alan) uygular.
 * @param {Array} anomalies — Tespit edilen anomali/yapı nesneleri listesi
 * @param {number} sensitivityPercent — %0 - %100 hassasiyet
 * @returns {Array} ONAYLI + ADAY tespitler (kademe/score alanlarıyla)
 */
export function filterDetectionsBySensitivity(anomalies = [], sensitivityPercent = 50) {
  return tieredStructureSets(anomalies, sensitivityPercent).kept;
}

/**
 * Min güven skorunu (0–1) tersine çevirip hassasiyet yüzdesine döndürür.
 * Arşiv geri yükleme gibi, kayıtlı min güven değerinden slider konumunu
 * yeniden kurmak için kullanılır. `calculateSensitivityParameters` içindeki
 * min güven formülünün tersidir ve 5'lik slider adımına yuvarlanır.
 * @param {number} minConfidence — 0.15 (hassas) ↔ 0.80 (katı)
 * @returns {number} 0–100 hassasiyet yüzdesi
 */
export function sensitivityPercentForMinConfidence(minConfidence = 0.45) {
  const raw = Number(minConfidence);
  const lo = CONF_MAX - CONF_RANGE;
  const mc = Math.max(lo, Math.min(CONF_MAX, Number.isFinite(raw) ? raw : 0.45));
  const pct = ((CONF_MAX - mc) / CONF_RANGE) * 100;
  return Math.max(0, Math.min(100, Math.round(pct / 5) * 5));
}
