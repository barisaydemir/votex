/**
 * objectSummary.js — Tespitlerden operatör diline "obje" satırları.
 *
 * Neden ayrı modül: operatör SNR/z-skor/kenar sayısı istemez; "kaç obje var,
 * ne kadar büyük, ne kadar derin, ne kadar güvenilir" ister. Bu satırlar saf
 * veridir (DOM/THREE yok, birim testli); panel yalnız üretilen metni basar.
 *
 * UYDURMA YASAK:
 *   - Ölçü (widthM/lengthM) ölçülmemişse "ölçü belirsiz" denir.
 *   - Derinlik kaynağı yoksa (`depthKnown !== true`) "derinlik belirsiz" denir
 *     — yerleşim için kullanılan nötr değer obje derinliği gibi sunulmaz.
 *   - Hiç obje yoksa "belirgin obje yok" denir; sayı uydurulmaz.
 *
 * LİSTE KAPSAMI ve SIRASI:
 *   - Panel HİÇBİR tespiti gizlemez: satır sınırı yoktur, zayıf (gürültü)
 *     kademesi de listede yer alır ("zayıf" etiketiyle).
 *   - Satırlar EN GÜÇLÜDEN EN ZAYIFA sıralanır (`STRENGTH_RANK`): güçlü kademe
 *     (ONAYLI) → orta (ADAY + ölçüsü/kanıtı olmayan satırlar) → zayıf. Zayıf
 *     kademe her koşulda SONDA kalır; yalnız güven yüzdesine göre sıralamak
 *     z-skorla ONAYLI olmuş güvenli bir yapıyı zayıf bir noktanın altına
 *     düşürürdü.
 *   - ÖLÇÜLÜ satırların (ELIC/CSV) kademesi ÖLÇÜMDEN türetilir: ELIC'te
 *     güven + anomali genliği, CSV'de dilim şiddeti; eşikler tek kaynaktan
 *     (`sensitivity.measuredTierEvidence`) ve aynı kanıt nesnesi satırda
 *     taşınır (`tierWhy`) — obje kartının "Neden" satırı bu kanıtı yazar, yani
 *     kademe ile gösterilen gerekçe çakışamaz. Ölçüm yoksa kademe `null` kalır,
 *     kart "ölçüm okunamadı — varsayılan 'orta'" der ve liste bugünkü gibi
 *     "orta" sayar (`tierFilter.tierKeyFor`).
 *   - GÖRÜNÜRLÜK (aç/kapa) burada DEĞİL `tierFilter.js`tedir: kapsam/sıra burada,
 *     kademe süzgeci orada — süzgeç hiçbir satırı SİLMEZ, yalnız gizler ve
 *     sayaç neyin gizlendiğini söyler.
 */

import { MAX_OBJECT_SPAN_M } from "./structureTiers.js";
import { sortByFootprintDesc } from "./objectSizeOrder.js";
import { DETECTION_CLASS_WORDS } from "./detectionClass.js";
import { SHAPE_LABELS, classifyObjectShape } from "./objectShape.js";
import { metalSignatureFromMorphology } from "./metalSignature.js";
import { mergedTargetEvidence } from "./targetMerge.js";
import {
  calculateSensitivityParameters,
  measuredStrengthScore,
  measuredTierEvidence,
} from "./sensitivity.js";
// Derinlik katmanı metni tek kaynaktan okunur (`sceneScale.formatDepthLayerText`):
// kart, sahnedeki 5 m'lik yatay düzlemlerle AYNI katman sınırlarını söyler.
import { formatDepthLayerText } from "./sceneScale.js";

import { captureCaption } from "../live/detectionCapture.js";

/**
 * Tür → operatör etiketi (kısa, büyük harf).
 *
 * Sözlük TEK kaynaktan (`detectionClass.DETECTION_CLASS_WORDS`) gelir; radar,
 * durum satırı ve liste aynı sözcükleri okur (ikinci sözlük yazma).
 */
export const OBJECT_LABELS = DETECTION_CLASS_WORDS;

/** Tür → çoğul sayım sözcüğü (başlık satırı için). */
export const OBJECT_COUNT_WORDS = Object.freeze({
  chamber: "oda",
  tunnel: "tünel",
  // Kanıtı yetmeyen koridor: TÜNEL sayısına yazılmaz (kendi kovası).
  corridor: "koridor adayı",
  metal: "metal",
  void: "boşluk",
  // DİKEY YAPI (kuyu): dar ağız + kapalı halka + derinlik kanıtı.
  shaft: "kuyu",
  // YAPI DEĞİL: doğrulanmamış düşük alan ayak izi (0.4.862).
  trace: "manyetik iz",
  water: "su",
});

/**
 * Kanıtı yetmeyen koridorun satır etiketi.
 *
 * Motor bir "yol" (path) bulduğunda tünel diyebiliyor; tünel İDDİASI duvar
 * çifti ister. Duvar/zarf desteği ölçülmemişse (`wallSupport <= 0`) ya da
 * motorun kendi geometri etiketi "düzensiz" diyorsa satır TÜNEL yazmaz —
 * "koridor adayı" yazar ve gerekçeyi taşır (0.4.364, operatör bulgusu: her
 * haritada tekrar eden tünel).
 */
export const TUNNEL_CANDIDATE_LABEL = "KORİDOR ADAYI";

/**
 * Host'u geri çekilen kırmızı anomalinin satır etiketi.
 *
 * Neden ayrı etiket: metal satırı "bir yapının içinde" demekti; tünel iddiası
 * duvar kanıtı olmadığı için düştüğünde kayıt artık bir host'a BAĞLI DEĞİL
 * (`structures/validate.rs` → `red_orphan_measured`). Ölçülen ayak izi
 * korunduğu için bulgu kaybolmaz, ama "METAL" etiketi host'lu metalle
 * karıştırılırdı — satır kendi etiketini yazar.
 */
export const INDEPENDENT_METAL_LABEL = "BAĞIMSIZ KIRMIZI ANOMALİ";

/** Bağımsız satırın kısa gerekçesi (satır metni). */
export const INDEPENDENT_METAL_NOTE = "host yok";

/**
 * Kayıt host'u geri çekilmiş bağımsız kırmızı anomali mi?
 *
 * TEK kanıt: motorun kendi işareti (`geometry.method = red_orphan_measured`,
 * `validate.rs`). Eski/başka üretici kayıtlar için aynı olguya bakılır: host
 * kimliği boş VE `insideChamber` açıkça `false`. Host'lu metal bu kapıya
 * düşmez; "ilk bağ" kuralı gereği host'u hiç olmayan kırmızı zaten listelenmez.
 *
 * @param {Object} record — ham metal kaydı (ELIC/füzyon)
 * @returns {boolean}
 */
export function isIndependentRedAnomaly(record = {}) {
  if (!record || typeof record !== "object") return false;
  if (record.geometry?.method === "red_orphan_measured") return true;
  const inside = record.insideChamber ?? record.inside_chamber;
  const host = record.hostKind ?? record.host_kind;
  return inside === false && (host === "" || host === null || host === undefined);
}

/** Kaynak etiketleri — satırda hangi modelden geldiği açıkça yazılır. */
export const OBJECT_SOURCES = Object.freeze({
  elic: "ELIC",
  csv: "CSV",
  fusion: "füzyon",
});

/**
 * Kademe → operatörün anladığı güç sözcüğü.
 *
 * Sözcükler TEK kaynaktır: satır etiketi (`objectRow`) ve kademe süzgecinin
 * düğme/sayaç metinleri (`tierFilter.tierWord`) buradan okur.
 */
export const TIER_WORDS = Object.freeze({
  confirmed: "güçlü",
  candidate: "orta",
  noise: "zayıf",
});

/** Kademe → güç sözcüğü (tanınmayan/eksik kademe: `null` — sözcük uydurulmaz). */
export function tierWord(tier) {
  return TIER_WORDS[tier] || null;
}

/** Ölçüm kanalı → operatör sözcüğü (kanıt nesnesindeki `key`). */
const TIER_CHANNEL_WORDS = Object.freeze({ confidence: "güven", signal: "sinyal" });

/**
 * Sinyal kanalının ADI kaynağa göre değişir: ELIC anomali GENLİĞİ ölçer,
 * CSV dilim ŞİDDETİ. Operatör "hangi ölçüm" sorusunu kendi kaynağının
 * sözcüğüyle okur; tek karar yerinden (kanıt `key: 'signal'`) gelir.
 */
const TIER_SIGNAL_WORDS = Object.freeze({
  [OBJECT_SOURCES.elic]: "genlik",
  [OBJECT_SOURCES.csv]: "şiddet",
});

/** 0–1 ölçüm → operatör yüzdesi. */
function pctOf(value) {
  return `%${Math.round(Number(value) * 100)}`;
}

/** Kanal → metin: "güven %78" · "şiddet %64" (kaynağı bilinmeyen sinyal "sinyal"). */
function channelText(channel, source) {
  const key = channel?.key;
  const word = key === "signal" ? TIER_SIGNAL_WORDS[source] || TIER_CHANNEL_WORDS.signal : TIER_CHANNEL_WORDS[key] || key;
  return `${word} ${pctOf(channel?.value)}`;
}

/**
 * Obje kartının "Neden" metni — ölçülü satırın kademe GEREKÇESİ.
 *
 * Operatör "neden bu kademe?" sorusunu yan panelde sayı olmadan yanıtlayamıyordu
 * (yalnız "%78 güven · orta" görünüyordu ve eşik görünmüyordu). Metin kanıt
 * nesnesinden yazılır (`sensitivity.measuredTierEvidence`): hangi ölçüm(ler)
 * okundu, ortalaması ne oldu ve HANGİ eşiğe göre karar verildi:
 *   · "güven %78 + genlik %64 → ortalama %71 ≥ ONAYLI eşiği %75"
 *   · "şiddet %45 < çubuk eşiği %48"
 *   · "ölçüm okunamadı — varsayılan \"orta\"" (kanal yoksa kademe `null`)
 *
 * `tierWhy` taşımayan satır (füzyon zinciri: kademesi z-skor/alan kararından
 * gelir, ölçülü kanallardan DEĞİL) için metin üretilmez — kart o satırda
 * gerekçe uydurmaz, alanı hiç yazmaz.
 *
 * @param {Object} row — objectRow çıktısı
 * @returns {string|null}
 */
export function tierWhyText(row = {}) {
  const why = row?.tierWhy;
  if (!why || typeof why !== "object") return null;
  const channels = Array.isArray(why.channels) ? why.channels.filter((c) => c && typeof c === "object") : [];
  if (channels.length === 0) return 'ölçüm okunamadı — varsayılan "orta"';

  const parts = channels.map((c) => channelText(c, row.source));
  const score = num(why.score);
  // Tek kanalda puan kanalın kendisidir: "güven %78 → %78" tekrarı yazılmaz.
  const head = parts.length > 1 && score !== null
    ? `${parts.join(" + ")} → ortalama ${pctOf(score)}`
    : parts[0];

  const boundary = why.boundary;
  if (!boundary || !Number.isFinite(Number(boundary.threshold))) return head;
  // ONAYLI sınırı sabittir; "orta ile zayıf" arasındaki sınırı operatörün
  // hassasiyet çubuğu çizer — hangisi olduğu metinde açıkça yazılır.
  const word = boundary.key === "confirmed" ? "ONAYLI eşiği" : "çubuk eşiği";
  const cmp = boundary.crossed === false ? "<" : "≥";
  return `${head} ${cmp} ${word} ${pctOf(boundary.threshold)}`;
}

/**
 * Güç sırası (büyük = daha güçlü). Kademesi olan satır kendi kademesiyle
 * sıralanır; kademesi olmayan satır (ölçümü okunamamış ELIC/CSV satırı ya da
 * eski kayıt) `tierFilter` ile AYNI kararla "orta" sayılır
 * (`MEASURED_STRENGTH_RANK`). Zayıf (gürültü) kademe böylece listenin SONUNDA
 * kalır — tek kural burasıdır, panele ya da ikinci bir modüle kopyalama.
 */
export const STRENGTH_RANK = Object.freeze({ confirmed: 3, candidate: 2, noise: 1 });

/** Kademesi olmayan (ölçümsüz) satırın güç sırası: "orta" kademeyle aynı. */
export const MEASURED_STRENGTH_RANK = 2;

/**
 * ELIC yapısının ÖLÇÜLEN anomali genliği (0–1 sinyal gücü).
 *
 * Alan adları kaynağa göre değişir (`fieldStrength`/`intensity`); zincir
 * uygulamanın başka yerlerinde de okunan AYNI zincirdir (structureList, metal
 * kurucusu, rapor) — kademe türetmesi için ikinci bir ad listesi yazma.
 * Kaynağın kendi test fikstürlerinde bu alan 0.3–0.7 arasında DEĞİŞİR
 * (`structures/validate.rs`), yani arka planda sabit bir değer değildir.
 *
 * @param {Object} record
 * @returns {number|null}
 */
export function measuredSignalOf(record = {}) {
  return num(record?.fieldStrength ?? record?.field_strength ?? record?.intensity);
}

const measuredSignal = measuredSignalOf;

/**
 * Ölçülü kaydın GÜVENİ ve kaynak kanıtı — iki kaynak aynı hedefi gösteriyorsa
 * güven YENİDEN türetilir (`targetMerge.mergedTargetEvidence`).
 *
 * Tek kaynaklı bulguda değer kaydın kendi güvenidir (davranış değişmez); ELIC
 * ölçümü ile füzyon tespiti aynı hedefe düştüyse birleşik güven yazılır ve
 * satır/kart hangi kanallardan çıktığını yazar (`confidenceWhy`). Karar
 * TEK yerde: `targetMerge` — panele eşik/çarpan kopyalama.
 */
function measuredConfidenceFields(record, crossSourceEvidence) {
  const evidence = crossSourceEvidence && typeof crossSourceEvidence.get === "function"
    ? crossSourceEvidence.get(record)
    : null;
  const merged = mergedTargetEvidence({ measured: record?.confidence, evidence });
  return {
    confidence: merged.value ?? record?.confidence,
    confidenceWhy: mergedConfidenceText(merged),
    // Çelişki: iki ölçüm aynı hedefi gösterse de derinlik/konum ayrışmışsa
    // uyarı satıra ve karta yazılır — güven birleşirken çelişki GİZLENMEZ
    // (karar `targetMerge.targetConflict`te ölçüldü, burada yeniden hesaplanmaz).
    conflict: evidence?.conflict?.conflict === true,
    conflictWhy: conflictWhyText(evidence),
  };
}

/**
 * Ölçüm çelişkisi metni — ÖLÇÜLEN iki değer yazılır, eşik de söylenir:
 *   "iki ölçüm ayrışıyor: derinlik 2,1 m ↔ 3,2 m (1,1 m fark) — güven birleşik
 *    ama ölçümler çelişiyor"
 *   "merkez 2,4 m kayık (sınır 1,9 m)"
 * Çelişki yoksa `null` (satır uydurma uyarı yazmaz); birden çok eşleşme
 * çeliştiyse kaç tanesinin ayrıştığı da söylenir.
 */
function conflictWhyText(evidence) {
  const c = evidence?.conflict;
  if (!c || c.conflict !== true) return null;
  const reasons = [];
  if (c.depthConflict === true && num(c.depthGapM) !== null) {
    reasons.push(`derinlik ${fmt1(c.measuredDepth)} m ↔ ${fmt1(c.fusionDepth)} m (${fmt1(c.depthGapM)} m fark)`);
  }
  if (c.shiftConflict === true) {
    reasons.push(`merkez ${fmt1(c.shiftM)} m kayık (sınır ${fmt1(c.shiftLimitM)} m)`);
  }
  if (reasons.length === 0) return null;
  const count = Number(evidence?.conflictCount) > 1 ? ` · ${evidence.conflictCount} eşleşme çelişiyor` : "";
  return `iki ölçüm ayrışıyor: ${reasons.join(" + ")} — güven birleşik ama ölçümler çelişiyor${count}`;
}

/**
 * Birleşik güven metni: "ELIC %79 + füzyon %46 → birleşik güven %89 (iki
 * bağımsız ölçüm)". Tek kaynakta `null` — satır uydurma gerekçe yazmaz.
 */
function mergedConfidenceText(merged) {
  if (!merged || merged.combined !== true) return null;
  const parts = (merged.parts || []).map((part) => {
    const label = OBJECT_SOURCES[part.key] || part.key;
    const count = Number(part.count) > 1 ? ` (${part.count} tespit)` : "";
    return `${label} ${pctOf(part.value)}${count}`;
  });
  return `${parts.join(" + ")} → birleşik güven ${pctOf(merged.value)} (iki bağımsız ölçüm)`;
}

/**
 * Ölçülü satırın kademesi + GEREKÇESİ — tek çağrı yeri.
 *
 * Kademe `sensitivity.measuredTierEvidence`ten gelir; dönen kanıt nesnesi satıra
 * konur ve obje kartının "Neden" satırı AYNI nesneden yazılır — eşikleri kart
 * için ikinci kez hesaplayan bir yol yoktur, gerekçe ile kademe çakışamaz.
 *
 * @param {{confidence?:number, signal?:number}} evidence
 * @param {Object} params — `calculateSensitivityParameters` çıktısı
 * @returns {{tier:'confirmed'|'candidate'|'noise'|null, tierWhy:Object}}
 */
function measuredRowTier(evidence, params) {
  const why = measuredTierEvidence(evidence, params);
  return { tier: why.tier, tierWhy: why };
}

/**
 * CSV dilim analizinin şiddetini (`region.strength`) 0–1 sinyal ölçeğine taşır.
 *
 * Şiddet arka plan yayılımına orandır (`csvAnalysis`: |işaretli sapma| /
 * `mSpread`) ve sınırsızdır (gerçek örneklerde ölçüldü: 0.79–2.95). Ölçek ve
 * tavan TEK KAYNAKTAN gelir (`sensitivity.measuredStrengthScore` → `confirmedZ`)
 * — burada ikinci bir bölen/sabit yazma.
 *
 * CSV metal kayıtlarındaki `fieldStrength` KULLANILMAZ: o alan |alan|/p90'dır ve
 * düz bir arka planda bile ~1.0 çıkar (ölçüldü: 300 nT ± 12 arka planda
 * 0.98–1.16) — anomali kanıtı değildir ve satırı haksız yere "güçlü" yapardı.
 *
 * @param {number|null} strength
 * @param {Object} params — `calculateSensitivityParameters` çıktısı
 * @returns {number|null}
 */
function csvStrengthSignal(strength, params) {
  return measuredStrengthScore(num(strength), params);
}

/**
 * Obje satırının tür → kaynak yapı eşlemesi.
 *
 * `ref`, satırın geldiği ÖLÇÜM nesnesinin kendisidir (kopya değil): panel
 * "3B'de odakla" derken sahne mesh'ini bu referansla bulur, index/id tahmini
 * yapmaz. `kind` ise odak kimliği şemasıdır (`chamber-2` gibi).
 */
export const OBJECT_REF_KINDS = Object.freeze(["chamber", "tunnel", "metal", "water"]);

function num(value) {
  // `null` sayıya çevrilirse 0 olur — yokluk "0 m" diye görünmemeli.
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function fmt1(value) {
  return Number(value).toFixed(1);
}

/**
 * Ölçülmüş ELIC (Rust/desktop) yapılarını obje satırlarına çevirir.
 *
 * Neden gerekli: HİBRİT sekmesinin füzyon zinciri (z-skor kümeleme) gerçek
 * ELIC görüntülerinde obje üretmiyor (ölçüldü: %50 hassasiyette 0 tespit).
 * Operatörün gördüğü ölçülü model ELIC yapı motorundadır
 * (`widthM`/`lengthM`/`topFromSurfaceM`/`confidence`); burada yalnız o model
 * aynı obje satırı biçimine uyarlanır — yeni ölçüm üretilmez.
 *
 * @param {Object} structures — surface.structures ({chambers, tunnels, metals, waters})
 * @param {Object} [options]
 * @param {number} [options.sensitivityPercent=50] — kademe eşiklerini çizen çubuk
 * @returns {Array} obje satırları (source: "ELIC")
 */
/**
 * Ölçülü kaydın satır kaynağı — füzyon kopyası birleştiyse kaynaklar BİRLİKTE.
 *
 * `crossSourceEvidence`, sahne kurulurken aynı hedefe düşen füzyon tespitlerini
 * `targetMerge.consolidateTargets` ile kaydeder (anahtar = kaynak yapı ref'i).
 * Kaynak listesi kanıttır: satır "ELIC + füzyon" yazar, kart kaç füzyon
 * tespitinin aynı hedefe düştüğünü söyler — ikinci bir eşleme yapılmaz.
 */
function measuredSourceFields(record, crossSourceEvidence) {
  const ev = crossSourceEvidence && typeof crossSourceEvidence.get === "function"
    ? crossSourceEvidence.get(record)
    : null;
  const fusionCount = Number(ev?.fusionCount) || 0;
  if (fusionCount <= 0) {
    return { source: OBJECT_SOURCES.elic, sources: [OBJECT_SOURCES.elic], mergedFusionCount: 0 };
  }
  return {
    source: OBJECT_SOURCES.elic,
    sources: [OBJECT_SOURCES.elic, OBJECT_SOURCES.fusion],
    mergedFusionCount: fusionCount,
    mergedFusionTypes: Array.isArray(ev.fusionTypes) ? [...ev.fusionTypes] : [],
  };
}

/**
 * Motorun tünel kaydında TÜNEL iddiasını destekleyen kanıt var mı?
 *
 * Karar TEK olgudur: `evidence.wallSupport > 0` — duvar/zar desteği ÖLÇÜLMÜŞ
 * (0 = yalnız yol/path var; tünelin duvarı yok).
 *
 * Operatör bilgisi (0.4.373): ELIC haritalarında **renk geçişleri / beyaz
 * çizgiler yapı duvarının manyetik yansımasıdır**; bu yüzden çizginin ölçülen
 * gücü duvar desteğidir (motor tarafı: `structures/build.rs`).
 *
 * `geometry.label` "düzensiz" diyorsa bu artık tünel iddiasını DÜŞÜRMEZ:
 * düzensizlik koridorun biçim ölçüsüdür, duvarın yokluğu değil — satır/kart
 * gerekçesinde ayrıca yazılır (bilgi kaybolmaz, sınıf değişmez). Eskiden
 * ikisi birlikte aranıyordu ve duvar kanıtı olan kayıtlar "KORİDOR ADAYI"na
 * düşüyordu.
 */
export function tunnelSupport(record = {}) {
  const wall = Number(record?.evidence?.wallSupport ?? record?.evidence?.wall_support);
  // CANLI yol duvar çiftini kendi ölçer (`tunnelWalls.opposingWalls`): iki yan
  // basamak birlikte okunduysa kanıt O ölçümdür (ELIC `wallSupport` yok).
  const pair = record?.evidence?.tunnelWalls;
  const pairMeasured = pair?.measured === true;
  const wallsMeasured = pairMeasured ? pair.ok === true : (Number.isFinite(wall) && wall > 0);
  const label = String(record?.geometry?.label ?? "").trim();
  const irregular = /d\u00fczensiz/i.test(label);
  const reasons = Array.isArray(record?.evidence?.reasons)
    ? record.evidence.reasons.map(String)
    : [];
  // Kurtarma izleri KANITTIR ama tünel demek değil: motor bu tespiti reddetmiş,
  // bir "rescue" kuralı geri getirmiş olabilir — metinde görünür.
  const rescue = reasons.find((r) => /rescue|red_interior_host|vpe_reject/i.test(r)) || "";
  const parts = [
    label || "motor koridor etiketi yok",
    pairMeasured
      ? (pair.why || "karşılıklı duvar ölçüldü")
      : wallsMeasured
        ? `duvar desteği %${Math.round(wall * 100)}`
        : "duvar/zarf desteği ölçülmedi — yalnız yol var",
  ];
  if (irregular) parts.push("motor koridoru düzensiz buldu");
  if (rescue) parts.push(`kurtarma izi: ${rescue}`);
  if (!wallsMeasured) parts.push("tünel sayılmadı");
  return { ok: wallsMeasured, why: parts.join(" · ") };
}

export function rowsFromElicStructures(
  structures = {},
  { sensitivityPercent = 50, sensitivityParams = null, crossSourceEvidence = null } = {},
) {
  const s = structures || {};
  const params = sensitivityParams || calculateSensitivityParameters(sensitivityPercent);
  const rows = [];

  for (const c of s.chambers || []) {
    if (!c) continue;
    const kind = String(c.kind || "").toLowerCase();
    const conf = measuredConfidenceFields(c, crossSourceEvidence);
    rows.push({
      type: kind === "tunnel" ? "tunnel" : kind === "cavity" ? "void" : "chamber",
      label: kind === "shaft" ? "ŞAFT" : undefined,
      // Odak için kaynak nesne + sahnedeki kimlik şeması (mesh.js ile aynı)
      ref: c,
      kind: "chamber",
      widthM: c.widthM ?? c.width_m,
      lengthM: c.lengthM ?? c.length_m,
      depth: c.topFromSurfaceM ?? c.top_from_surface_m ?? c.depthEstimateM ?? c.depth_estimate_m,
      depthKnown: num(c.topFromSurfaceM ?? c.top_from_surface_m ?? c.depthEstimateM ?? c.depth_estimate_m) !== null,
      confidence: conf.confidence,
      confidenceWhy: conf.confidenceWhy,
      conflict: conf.conflict,
      conflictWhy: conf.conflictWhy,
      // Kademe birleşik güvenle türetilir: iki ölçüm aynı hedefi doğruladığında
      // satır "orta"dan "güçlü"ye geçebilir — eşik aynı, girdi ölçülen kanıttır.
      ...measuredRowTier({ confidence: conf.confidence, signal: measuredSignal(c) }, params),
      ...measuredSourceFields(c, crossSourceEvidence),
    });
  }

  for (const t of s.tunnels || []) {
    if (!t) continue;
    const crown = t.crownFromSurfaceM ?? t.crown_from_surface_m ?? t.floorFromSurfaceM ?? t.floor_from_surface_m;
    const conf = measuredConfidenceFields(t, crossSourceEvidence);
    // Tünel İDDİASI iki motor kanıtını ister: duvar/zarf desteği ve "düzenli"
    // koridor geometrisi. İkisi de motorun KENDİ ölçümüdür (eşik uydurulmaz);
    // eksikse satır "koridor adayı" olur, TÜNEL sayılmaz (0.4.364).
    const support = tunnelSupport(t);
    rows.push({
      type: "tunnel",
      ...(support.ok ? {} : { label: TUNNEL_CANDIDATE_LABEL, corridorCandidate: true }),
      // Şekil alanı ölçüden türetilemez (tünel boyu bu satırda yok); kart
      // "Şekil" yerine motorun koridor kanıtını yazar — "belirsiz" değil.
      shape: "unknown",
      shapeWhy: support.why,
      ref: t,
      kind: "tunnel",
      widthM: t.widthM ?? t.width_m,
      lengthM: t.lengthM ?? t.length_m,
      depth: crown,
      depthKnown: num(crown) !== null,
      confidence: conf.confidence,
      confidenceWhy: conf.confidenceWhy,
      conflict: conf.conflict,
      conflictWhy: conf.conflictWhy,
      ...measuredRowTier({ confidence: conf.confidence, signal: measuredSignal(t) }, params),
      ...measuredSourceFields(t, crossSourceEvidence),
    });
  }

  for (const m of s.metals || []) {
    if (!m) continue;
    const d = m.depthFromSurfaceM ?? m.depth_from_surface_m;
    const widthM = m.widthM ?? m.width_m ?? m.spreadM ?? m.spread_m;
    const lengthM = m.lengthM ?? m.length_m ?? m.spreadM ?? m.spread_m;
    // Metal sınıfı MOTOR MORFOLOJİSİNDEN (`evidence.reasons`): saha verisinde
    // `spreadM` ayak izinden türetilmiş çıktı (93/93), ayrışan sinyal bu etiket.
    const reasons = Array.isArray(m.evidence?.reasons) ? m.evidence.reasons.map(String) : [];
    // Bitişik halolar motorda tek kayda birleşir; iki ÇELİŞEN morfoloji
    // (`compact` + `diffuse`) birlikte taşınır. Sınıf seçimi tek karar yerinde
    // (`metalSignatureFromMorphology`) yapılır — burada "ilki" seçilmez.
    const morphologies = reasons.filter((r) => r.startsWith("morphology:"));
    // Motorun KENDİ etiketi doğrulama kanıtıdır ("Değerli metal" · "Demir veya
    // Bakır" · "Demir ve Oksitlenme"): morfolojiyle çelişirse sınıf seçilmez.
    const engineLabel = typeof m.geometry?.label === "string" ? m.geometry.label : "";
    const metal = metalSignatureFromMorphology({
      morphology: morphologies[0] || "",
      morphologies,
      engineLabel,
    });
    const conf = measuredConfidenceFields(m, crossSourceEvidence);
    // Host'u geri çekilen kayıt SİLİNMEZ (0.4.369); listede host'lu metalden
    // ayrı bir etiketle durur ve sayımda kendi kovasına yazılır.
    const independent = isIndependentRedAnomaly(m);
    rows.push({
      type: "metal",
      ref: m,
      kind: "metal",
      independent,
      ...(independent ? { label: INDEPENDENT_METAL_LABEL } : {}),
      widthM,
      lengthM,
      depth: d,
      depthKnown: num(d) !== null,
      confidence: conf.confidence,
      confidenceWhy: conf.confidenceWhy,
      conflict: conf.conflict,
      conflictWhy: conf.conflictWhy,
      metalClass: metal.klass,
      metalLabel: metal.label,
      metalSpread: metal.spread,
      metalWhy: metal.why,
      ...measuredRowTier({ confidence: conf.confidence, signal: measuredSignal(m) }, params),
      ...measuredSourceFields(m, crossSourceEvidence),
    });
  }

  for (const w of s.waters || []) {
    if (!w) continue;
    const d = w.depthFromSurfaceM ?? w.depth_from_surface_m;
    const conf = measuredConfidenceFields(w, crossSourceEvidence);
    rows.push({
      type: "water",
      ref: w,
      kind: "water",
      widthM: w.widthM ?? w.width_m,
      lengthM: w.lengthM ?? w.length_m,
      depth: d,
      depthKnown: num(d) !== null,
      confidence: conf.confidence,
      confidenceWhy: conf.confidenceWhy,
      conflict: conf.conflict,
      conflictWhy: conf.conflictWhy,
      ...measuredRowTier({ confidence: conf.confidence, signal: measuredSignal(w) }, params),
      ...measuredSourceFields(w, crossSourceEvidence),
    });
  }

  return rows;
}

/**
 * Ölçülen ayak izi `MAX_OBJECT_SPAN_M`'i aşan tek parça obje değil anomali
 * ALANIdır (kural tek kaynakta: `structureTiers.js`). Aynı kapı CSV kaynaklı
 * tespitlere de uygulanır: ölçüsü verinin TÜM genişliği olan bir "tünel"
 * (ölçüldü: 100.0 × 26.6 m) obje diye listelenmez, BÖLGE etiketi alır.
 */
function oversizedRegion(widthM, lengthM) {
  const span = Math.max(num(widthM) ?? -Infinity, num(lengthM) ?? -Infinity);
  return Number.isFinite(span) && span > MAX_OBJECT_SPAN_M;
}

/**
 * CSV analizinin ölçülmüş yapılarını obje satırlarına çevirir
 * (`ui/viewer/csvAnalysis.js` → detectStructuresFromTerrain çıktısı).
 *
 * Çok büyük tek parça (`MAX_OBJECT_SPAN_M` üstü) BÖLGE olarak işaretlenir —
 * ELIC/füzyon satırlarıyla aynı kural; tür sayımına çift yazılmaz.
 *
 * KADEME ve GÜVEN aynı ölçüden gelir: dilim şiddeti (`region.strength`) 0–1
 * sinyal ölçeğine taşınır (`csvStrengthSignal`), satır hem kademesini hem
 * yüzdesini ondan alır. Kart "Neden" satırı da bu kanıtı okur
 * (`tierWhyText` → kanal adı "şiddet").
 *
 * @param {Object} structures — { chambers, tunnels, metals }
 * @param {Object} [options]
 * @param {number} [options.sensitivityPercent=50] — kademe eşiklerini çizen çubuk
 * @returns {Array} obje satırları (source: "CSV")
 */
export function rowsFromCsvStructures(
  structures = {},
  { sensitivityPercent = 50, sensitivityParams = null } = {},
) {
  const s = structures || {};
  const params = sensitivityParams || calculateSensitivityParameters(sensitivityPercent);
  const rows = [];

  for (const c of s.chambers || []) {
    if (!c) continue;
    const d = c.topFromSurfaceM ?? c.top_from_surface_m;
    const widthM = c.widthM ?? c.width_m;
    const lengthM = c.lengthM ?? c.length_m;
    // Gösterilen güven de TÜRETİLMİŞ kademenin okuduğu sinyaldir: aynı satırda
    // "%90 güven · zayıf" demek çelişki olurdu (şiddet oranı 1'i aşınca
    // yüzdeye kırpılıyordu — ölçü bir yerde, iddia başka yerde yaşamasın).
    const signal = csvStrengthSignal(c.strength ?? c.confidence, params);
    rows.push({
      type: "chamber",
      ref: c,
      kind: "chamber",
      widthM,
      lengthM,
      region: oversizedRegion(widthM, lengthM),
      depth: d,
      depthKnown: num(d) !== null,
      confidence: signal,
      ...measuredRowTier({ signal }, params),
      source: OBJECT_SOURCES.csv,
    });
  }

  for (const t of s.tunnels || []) {
    if (!t) continue;
    const d = t.floorFromSurfaceM ?? t.floor_from_surface_m;
    const len = num(t.x1) !== null && num(t.x0) !== null
      ? Math.hypot(Number(t.x1) - Number(t.x0), Number(t.y1 ?? 0) - Number(t.y0 ?? 0))
      : null;
    const widthM = t.widthM ?? t.width_m;
    const lengthM = t.lengthM ?? t.length_m ?? len;
    const signal = csvStrengthSignal(t.strength ?? t.confidence, params);
    rows.push({
      type: "tunnel",
      ref: t,
      kind: "tunnel",
      widthM,
      lengthM,
      region: oversizedRegion(widthM, lengthM),
      depth: d,
      depthKnown: num(d) !== null,
      confidence: signal,
      ...measuredRowTier({ signal }, params),
      source: OBJECT_SOURCES.csv,
    });
  }

  for (const m of s.metals || []) {
    if (!m) continue;
    const d = m.depthFromSurfaceM ?? m.depth_from_surface_m;
    const widthM = m.widthM ?? m.width_m;
    const lengthM = m.lengthM ?? m.length_m;
    const signal = csvStrengthSignal(m.strength ?? m.confidence, params);
    rows.push({
      type: "metal",
      ref: m,
      kind: "metal",
      widthM,
      lengthM,
      region: oversizedRegion(widthM, lengthM),
      depth: d,
      depthKnown: num(d) !== null,
      confidence: signal,
      ...measuredRowTier({ signal }, params),
      source: OBJECT_SOURCES.csv,
    });
  }

  return rows;
}

/**
 * Gösterilen satırların kaynak kırılımı: "ELIC 2 · CSV 1".
 * @param {Array} rows
 */
export function formatObjectSources(rows = []) {
  const counts = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    // Birleşik satır HER iki kaynağa da yazılır (kanıt sayısı gizlenmez);
    // satır başına tekrar sayılmaz.
    const list = Array.isArray(row?.sources) && row.sources.length
      ? [...new Set(row.sources)]
      : (row?.source ? [row.source] : []);
    for (const src of list) {
      counts.set(src, (counts.get(src) || 0) + 1);
    }
  }
  return [...counts.entries()].map(([src, n]) => `${src} ${n}`).join(" · ");
}

/**
 * Tek tespiti obje satırına çevir.
 *
 * @param {Object} det — structureTiers çıktısı ({type, depth, depthKnown, widthM, lengthM, confidence, tier, tierWhy})
 * @param {number} [index=0]
 * @returns {{type:string, label:string, index:number, widthM:number|null, lengthM:number|null,
 *   depthM:number|null, confidencePct:number|null, strengthWord:string|null, tier:string|null,
 *   tierWhy:Object|null, zScore:number|null, magnetic:number|null, score:number|null,
 *   measuredRegion:boolean}}
 */
/**
 * Defterde korunan tespitin satır işareti (tek sözcük kaynağı).
 *
 * "Önceki turdan" = ölçü yakalandığı turunkidir, bu tazelemede YENİDEN
 * bulunmadı (`liveDetectionLedger`). Satır panelde bu cümleyi basar; panel
 * kendi işaret sözcüğünü yazmaz.
 */
export const STALE_DETECTION_NOTE = "önceki turdan";

export function objectRow(det = {}, index = 0) {
  const type = typeof det.type === "string" && det.type ? det.type : "unknown";
  const depth = num(det.depth);
  const confidence = num(det.confidence);
  // BOŞLUK DEĞER TAŞIMAZ (`structureTiers.valueMeasured`): sınıfı geometriden
  // gelir, manyetik genlikten değil. Satırda güven yüzdesi ve "güçlü/orta"
  // sözcüğü yazılmaz; `tier` süzgeç/sıralama için korunur.
  // İZ yapı sınıfı değildir: değer/güven taşımaz ("%… güven" yazılmaz).
  // KUYU de değer taşımaz: kanıtı genlik değil ağız halkası + derinlik.
  const valueMeasured = det.valueMeasured !== false
    && type !== "void" && type !== "trace" && type !== "shaft";
  // Çok büyük tek parça obje değil anomali ALANIdır: etiketi BÖLGE olur,
  // ölçüsü yine yazılır (operatör 22 m'lik "oda" sanmasın).
  const region = det.region === true;
  const baseLabel = (typeof det.label === "string" && det.label) || OBJECT_LABELS[type] || "OBJE";
  // Şekil TEK kuraldan (`objectShape.classifyObjectShape`): tespit kendi
  // şeklini taşıyorsa (füzyon) o kullanılır, yoksa ölçülen ayak izinden
  // türetilir — panel ile sahne aynı türü okur.
  const shapeInfo = det.shape && SHAPE_LABELS[det.shape]
    ? {
        shape: det.shape,
        label: SHAPE_LABELS[det.shape],
        why: String(det.shapeWhy || SHAPE_LABELS[det.shape]),
        inBand: det.shapeInBand !== false,
        measured: num(det.widthM) !== null ? { widthM: num(det.widthM), lengthM: num(det.lengthM) } : null,
      }
    : classifyObjectShape({ type, widthM: det.widthM, lengthM: det.lengthM, region });
  return {
    type,
    region,
    // MANYETİK İZ: doğrulanmamış düşük alan ayak izi — yapı iddiası değil.
    trace: det.trace === true || type === "trace",
    verified: det.structureVerified === true,
    // TESPİT DEFTERİ (`liveDetectionLedger`): bu tazelemede yeniden bulunmadı.
    // Ölçü yakalandığı turunkidir; satır/kart bunu açıkça söyler.
    stale: det.ledger?.stale === true,
    // Liste rozeti: CANLI 3D satırı sözcüğü BURADAN basar. Görünürlük durumu
    // varsa ETİKET ondan gelir (`trackVisibility` tek kaynak: görüldü/örtük/
    // kadraj dışı/kayıp); yoksa ham defter yolu için `STALE_DETECTION_NOTE`.
    // Panel kendi etiket metnini yazmaz. Taze tespitte boş dize.
    staleLabel: det.ledger?.stale === true
      ? (typeof det.visibility?.label === "string" && det.visibility.label
        ? det.visibility.label
        : STALE_DETECTION_NOTE)
      : "",
    // Durum makinesinin alanları (satır/kart gerekçeyi buradan okur).
    visibility: typeof det.visibility?.state === "string" ? det.visibility.state : null,
    visibilityLabel: typeof det.visibility?.label === "string" ? det.visibility.label : "",
    visibilityWhy: typeof det.visibility?.why === "string" ? det.visibility.why : "",
    // Şekil (mezar/sandık/küp/oda-mezar/tünel/metal) + GEREKÇE: kart ve satır
    // bunu basar; ölçü bandı dışıysa "belirsiz" kalır (uydurma tür yok).
    shape: shapeInfo.shape,
    shapeLabel: shapeInfo.label,
    shapeWhy: shapeInfo.why,
    shapeInBand: shapeInfo.inBand,
    // Ölçülen biçim simetrisi (en asimetrik eksen, 0..1 → %): tür kararı
    // buna dayanır (`structureTiers.classifyCluster`), satır/kart yalnız
    // ölçüyü ve gerekçeyi taşır. Ölçülmemişse `null` (sayı uydurulmaz).
    symmetryPct: num(det.symmetry) === null
      ? null
      : Math.round(Math.max(0, Math.min(1, num(det.symmetry))) * 100),
    symmetryWhy: typeof det.symmetryWhy === "string" && det.symmetryWhy ? det.symmetryWhy : null,
    symmetryAxes: det.symmetryAxes && typeof det.symmetryAxes === "object" ? det.symmetryAxes : null,
    // Metal sınıfı (oksitlenmiş taban / değerli metal olasılığı / belirsiz):
    // karar `metalSignature`te, satır yalnız taşır.
    metalClass: det.metalClass ?? null,
    metalLabel: det.metalLabel ?? null,
    metalWhy: typeof det.metalWhy === "string" ? det.metalWhy : "",
    // Host'u geri çekilen kırmızı: satır/3B ayrı dil kullanır (host'lu metal
    // "bir yapının içinde"dir, bu kayıt bağımsızdır).
    independent: det.independent === true,
    // DİKEY METAL: kompakt metal + ölçülen derinlik (`structureTiers.vertical`).
    // Satır/sahne bu bayraktan okur; ikinci bir eşik yok.
    vertical: det.vertical === true || shapeInfo.shape === "column",
    label: region ? `BÖLGE (${OBJECT_COUNT_WORDS[type] || "anomali"})` : baseLabel,
    // Kanıtı yetmeyen koridor bayrağı: satır TÜNEL sayısına yazılmaz
    // (`formatObjectCounts` bunu okur; tür `tunnel` kalır ki sahne/odak
    // eşleşmesi bozulmasın).
    corridorCandidate: det.corridorCandidate === true,
    index,
    // Kaynak ölçüm nesnesi + odak kimliği şeması (3B'de odak için)
    ref: det.ref || null,
    kind: det.kind || null,
    widthM: num(det.widthM),
    lengthM: num(det.lengthM),
    // TARAMA KONUMU (m): yalnız ölçülen konumu geçiren yol yazar (CANLI 3D →
    // `liveAnalysis.withScanPosition`). Verilmezse `null` — çerçeve göreli
    // sayıyı "sahadaki konum" diye sunma.
    scanX: num(det.scanX),
    // YAKALAMA ETİKETİ (0.4.805): "ne zaman, nerede, cihaz o an nerede" —
    // defter/iz satırından gelir, satır metninde yazılır (tek biçim: captureCaption).
    capture: det.capture && typeof det.capture === "object" ? det.capture : null,
    scanY: num(det.scanY),
    // Kaynak (ELIC/CSV/füzyon) satırda açıkça gösterilir. Aynı hedefe düşen
    // füzyon kopyası birleştirildiyse kaynak listesi KANIT olarak taşınır
    // (satır: "ELIC + füzyon"), ana `source` ölçümlü kanaldır (kademe sözcüğü
    // "genlik" için) — ikinci bir eşleme yok.
    source: typeof det.source === "string" && det.source ? det.source : null,
    sources: Array.isArray(det.sources) && det.sources.length
      ? det.sources.filter((src) => typeof src === "string" && src)
      : (typeof det.source === "string" && det.source ? [det.source] : []),
    mergedFusionCount: num(det.mergedFusionCount) ?? 0,
    // Derinlik yalnız ölçülmüşse (depthKnown) gösterilir.
    depthM: det.depthKnown === true && depth !== null ? depth : null,
    // İÇ DERİNLİK BANDI (iz): objenin kendi hücre aralığı — ölçüldüyse
    // satır/kart tek sayı yerine bandı yazar (`formatInteriorDepthText`).
    interiorFromM: num(det.interiorDepth?.fromM),
    interiorToM: num(det.interiorDepth?.toM),
    // DERİNLİK BİRİMİ: "m" yalnız konum kanıtı metre ise (`liveAnalysis` yazar).
    // Adım ızgarasında hücre tarama sırasıdır; "m" yazmak ölçü uydurmaktır.
    depthUnit: normaliseDepthUnit(det.depthUnit),
    confidencePct: valueMeasured && confidence !== null
      ? Math.round(Math.max(0, Math.min(1, confidence)) * 100)
      : null,
    // Birleşik güvenin gerekçesi: "ELIC %79 + füzyon %46 → birleşik güven %89".
    // Tek kaynaklı satırda `null` (kart kanıt alanı o satırda güven türetmez).
    confidenceWhy: typeof det.confidenceWhy === "string" && det.confidenceWhy ? det.confidenceWhy : null,
    // Ölçüm çelişkisi: birleşen iki ölçüm derinlik/konumda ayrışıyorsa satır
    // işaretlenir, kart gerekçeyi yazar (`conflictWhy`) — güven birleşimi bunu
    // örtmez (operatör "iki ölçüm aynı şeyi mi gösteriyor?" sorusunu görür).
    conflict: det.conflict === true,
    conflictWhy: typeof det.conflictWhy === "string" && det.conflictWhy ? det.conflictWhy : null,
    strengthWord: valueMeasured ? tierWord(det.tier) : null,
    tier: typeof det.tier === "string" ? det.tier : null,
    // Kademenin GEREKÇESİ (ölçülü satırlarda `sensitivity.measuredTierEvidence`
    // çıktısı): kart "Neden" satırını bundan yazar, eşik yeniden hesaplanmaz.
    tierWhy: det.tierWhy && typeof det.tierWhy === "object" ? det.tierWhy : null,
    // Sıralama anahtarı: güçlü → orta → zayıf (bkz. STRENGTH_RANK).
    strengthRank: STRENGTH_RANK[det.tier] ?? MEASURED_STRENGTH_RANK,
    zScore: num(det.zScore),
    // KADEME SKORU (`sensitivity.detectionScore`, 0..1): DTA "neden onaylı/aday"
    // sorusunu uygulamanın kendi ölçüsünden yanıtlar (sabit z bandı yok).
    score: num(det.score),
    // Ölçülen düşük BÖLGE: kademe kapısının kendi ayak izi kanıtı.
    measuredRegion: det.measuredRegion === true,
    // Kümenin TEPE manyetik büyüklüğü (nT, `|B|`): DTA sayısal okuma için ham
    // ölçümü satırdan alır. 0 = ölçüm yok (structureTiers eksik değeri 0 yazar).
    magnetic: Number.isFinite(Number(det.magnetic)) && Number(det.magnetic) !== 0
      ? Number(det.magnetic)
      : null,
    // KANIT KÜTLESİ (ölçülen ayak izi, hücre): `structureTiers` her tespite
    // `area` yazar; ELIC/CSV satırlarında alan yok → `null` (uydurulmaz).
    // Satır bunu basar: kaba ızgarada tespit SAYISI yanlı, kaplanan hücre doğru
    // ölçüdür (`structureTiers.claimsAreaCells`).
    // BİRLEŞİK BOŞLUK (CANLI 3D `structureMerge`): satır iç içe listelenir
    // (`objectRows`), ölçü union ayak izidir, tür tekrar eden birimden okunur
    // (`shapeWhy`). Üye satırı `parentBody` taşır: sayıya girmez, girintilenir.
    merged: det.merged === true,
    memberCount: num(det.memberCount),
    parentBody: det.parentBody === true,
    mergeText: typeof det.mergeText === "string" ? det.mergeText : null,
    protrusionText: typeof det.protrusionWhy === "string" && det.protrusionWhy ? det.protrusionWhy : null,
    entranceScanX: num(det.entranceScanX),
    entranceScanY: num(det.entranceScanY),
    // BOŞLUK İÇİ METAL (CANLI 3D `metalInVoid`): metalin merkezi ÖLÇÜLEN
    // birleşik boşluğun ayak izinde. Sözcük modülden gelir, satır kendi
    // cümlesini kurmaz; gerekçe kartta ("Neden") yazılır.
    container: typeof det.container === "string" && det.container ? det.container : null,
    containerLabel: typeof det.containerLabel === "string" && det.containerLabel ? det.containerLabel : null,
    containerWhy: typeof det.containerWhy === "string" && det.containerWhy ? det.containerWhy : null,
    area: num(det.area),
  };
}

/**
 * Tespit listesini obje satırlarına çevir — EN GÜÇLÜDEN EN ZAYIFA sıralı.
 *
 * Varsayılan olarak satır sınırı YOKTUR: panel hiçbir tespiti gizlemez.
 * `limit` verilirse kırpılır ama sessizce atılmaz — `hidden` kalan sayıyı
 * söyler.
 *
 * @param {Array} detections
 * @param {{limit?: number|null, bodies?:Array, sizeOrder?:boolean,
 *   priority?:boolean, confirmedIndices?:Iterable<number>|null}} [options]
 *   `priority`: CANLI liste sırası — onaylı → ayak izi (büyük önce) → taze
 *   (bayat sonda); eşitlikte güç kademesi/güven sırası korunur. Varsayılan
 *   KAPALI: HİBRİT listesi bugünkü güç sırasını korur.
 *   `confirmedIndices`: operatörün "doğrulandı" işaretlediği tespit indeksleri
 *   (panel `field_labels`ten okur; burada ikinci bir etiket deposu yok).
 * @returns {{rows:Array, total:number, hidden:number}}
 */
export function objectRows(detections = [], {
  limit = null,
  bodies = [],
  sizeOrder = false,
  priority = false,
  confirmedIndices = null,
} = {}) {
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const confirmed = confirmedIndices instanceof Set
    ? confirmedIndices
    : new Set(Array.isArray(confirmedIndices) ? confirmedIndices : []);
  const strengthSorted = list.map((d, i) => objectRow(d, i)).sort((a, b) => {
    // CANLI ÖNCELİK (operatör sırası): onaylı → ayak izi → tazelik. Yalnız
    // `priority` açıkken; HİBRİT listesi varsayılan güç sırasında kalır.
    if (priority === true) {
      const ca = confirmed.has(a.index) ? 1 : 0;
      const cb = confirmed.has(b.index) ? 1 : 0;
      if (cb !== ca) return cb - ca;
      // Ayak izi: ÖLÇÜLEN alan (m²); ölçü yoksa en sona (uydurma alan yok).
      const aa = Number.isFinite(Number(a.area)) ? Number(a.area) : -1;
      const ab = Number.isFinite(Number(b.area)) ? Number(b.area) : -1;
      if (ab !== aa) return ab - aa;
      // Tazelik: bu turda yeniden bulunan satır bayattan önce.
      const sa = a.stale === true ? 1 : 0;
      const sb = b.stale === true ? 1 : 0;
      if (sa !== sb) return sa - sb;
    }
    // 1) Güç kademesi: güçlü → orta → zayıf (zayıf her koşulda sonda).
    if (b.strengthRank !== a.strengthRank) return b.strengthRank - a.strengthRank;
    // 2) Güven yüzdesi, 3) z-skor; eşitlikte sıra korunur (kararlı sıralama).
    const ca = a.confidencePct ?? -1;
    const cb = b.confidencePct ?? -1;
    if (cb !== ca) return cb - ca;
    return (b.zScore || 0) - (a.zScore || 0);
  });
  // ÇİZİM SIRASI (operatör seçimi, varsayılan AÇIK): büyük → orta → küçük.
  // Ölçülen ayak izi alanı (`objectSizeOrder`, TEK kural) üstte; güç kademesi
  // eşitlik bozucu olarak KALIR (kararlı sıralama). Kapalıyken `all` bugünkü
  // güç sırasıdır — bu bayrak ikinci bir sıralama kuralı yazmaz.
  // Ölçüye göre sıra TEK kuraldan; kapalıyken liste olduğu gibi kalır.
  const bySize = (items) => (sizeOrder === true ? sortByFootprintDesc(items) : items);
  const all = bySize(strengthSorted);
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : all.length;
  // BİRLEŞİK GÖVDELER: gövde satırı üstte, üyeleri GİRİNTİLİ altında. Numara
  // burada üretilir ("1", "1.1") — panel kendi numaralamasını yazmaz, üyeler
  // tür sayımına girmez (`formatObjectCounts`).
  const groups = (Array.isArray(bodies) ? bodies : [])
    .filter((body) => body && Array.isArray(body.members) && body.members.length);
  // Birleşik gövdeler de aynı sıra kuralına girer (gövde kutusu = birlikte
  // çizilen birim); üyeler kendi gövdelerinin altında kalır.
  const orderedGroups = bySize(groups);
  if (!groups.length) {
    const plain = all.slice(0, max);
    return { rows: plain, total: all.length, hidden: Math.max(0, all.length - max) };
  }
  const byIndex = new Map(all.map((row) => [row.index, row]));
  const consumed = new Set();
  const out = [];
  orderedGroups.forEach((body, gi) => {
    const bodyRow = objectRow({ ...body, parentBody: false }, body.members[0] ?? 0);
    bodyRow.merged = true;
    bodyRow.memberCount = num(body.memberCount) ?? body.members.length;
    bodyRow.depth = 0;
    bodyRow.number = String(gi + 1);
    out.push(bodyRow);
    body.members.forEach((index, mi) => {
      const row = byIndex.get(index);
      if (!row || consumed.has(index)) return;
      consumed.add(index);
      row.parentBody = true;
      row.depth = 1;
      row.number = `${gi + 1}.${mi + 1}`;
      out.push(row);
    });
  });
  let nextNumber = orderedGroups.length + 1;
  for (const row of all) {
    if (consumed.has(row.index)) continue;
    row.depth = 0;
    row.number = String(nextNumber);
    nextNumber += 1;
    out.push(row);
  }
  // Kırpma SINIRI grup sonrası satır sayısından: gövde üyeleri dosyaya eklenir,
  // tespit sayısıyla kırpmak son üyeyi sessizce düşürüyordu.
  const cap = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : out.length;
  return {
    rows: out.slice(0, cap),
    total: out.length,
    hidden: Math.max(0, out.length - cap),
  };
}

/**
 * HİBRİT obje listesinin satırları — panelin listelediği TEK kaynak.
 *
 * Üç model aynı satır biçiminde birleşir (ELIC ölçülü yapı motoru · CSV dilim
 * analizi · füzyon z-skor zinciri) ve HEPSİ listelenir: ölçülü satırların
 * yanında zayıf (gürültü) kademe de "zayıf" etiketiyle sonda durur — hiçbiri
 * sessizce düşmez. Sıra ve kapı kuralları `objectRows`'ta (tek kaynak).
 *
 * `fusionDetections`, SAHNEDE ÇİZİLEN kümenin kendisidir (`tieredStructures`):
 * satırlar sahne mesh'ini `ref` ile bulur, kopya üretilmez ("3B'de odakla"
 * yanlışlıkla "çizilmiyor" demez).
 *
 * @param {Object} input
 * @param {Object|null} [input.elicStructures] — `surfaceState.structures`
 * @param {Object|null} [input.csvStructures] — CSV dilim analizi yapıları
 * @param {Array} [input.fusionDetections] — sahnedeki füzyon tespitleri
 * @param {number} [input.sensitivityPercent=50] — ölçülü satırların kademesini
 *   çizen çubuk (sahne de aynı yüzdeyi okur; analizin çözduğu değeri geç)
 * @returns {{rows:Array, total:number, hidden:number}}
 */
export function hybridObjectRows({
  elicStructures = null,
  csvStructures = null,
  fusionDetections = [],
  sensitivityPercent = 50,
  sensitivityParams = null,
  crossSourceEvidence = null,
} = {}) {
  const tierOpts = { sensitivityPercent, sensitivityParams, crossSourceEvidence };
  const fusion = (Array.isArray(fusionDetections) ? fusionDetections : [])
    .filter((s) => s && typeof s === "object")
    .map((s) => ({ ...s, ref: s, source: OBJECT_SOURCES.fusion }));
  return objectRows([
    ...rowsFromElicStructures(elicStructures, tierOpts),
    ...rowsFromCsvStructures(csvStructures, tierOpts),
    ...fusion,
  ]);
}

/** Obje ölçüsü metni: "4.2 × 3.1 m" · ölçü yoksa "ölçü belirsiz". */
/**
 * Satırın kaynak metni: "ELIC" · "ELIC + füzyon".
 *
 * Etiketler TEK sözlükten (`OBJECT_SOURCES`); sıra tespitin kanıt sırasıdır
 * (önce ölçüm, sonra onu doğrulayan kaynak).
 */
export function sourceLabelText(row = {}) {
  const list = Array.isArray(row?.sources) && row.sources.length
    ? row.sources
    : (row?.source ? [row.source] : []);
  const labels = list.map((src) => OBJECT_SOURCES[src] || src).filter(Boolean);
  return [...new Set(labels)].join(" + ");
}

export function formatObjectSize(row = {}) {
  const w = num(row.widthM);
  const l = num(row.lengthM);
  if (w === null && l === null) return "ölçü belirsiz";
  if (w === null || l === null) return `${fmt1(w ?? l)} m`;
  return `${fmt1(w)} × ${fmt1(l)} m`;
}

/**
 * Derinlik metninin BİRİM SÖZCÜĞÜ — tek kaynak.
 *
 * "m" yalnız derinlik gerçekten metre ise yazılır. Adım ızgarasında hücre =
 * tarama sırasıdır (`positionUnit: "frame"`); o yolda aynı sayı "birim"dir.
 * @param {string|null|undefined} unit — "m" | "frame"
 */
export function depthUnitWord(unit) {
  return unit === "frame" ? "birim" : "m";
}

/**
 * Derinlik biriminin AÇIK etiketi — not/ipucu satırları için.
 *
 * `depthUnitWord` kısa sözcüğü ("m"/"birim") verir; notta yalnız "birim"
 * yazmak operatöre "frame" kadar yabancı kalıyordu. Burada çerçeve biriminin
 * NE olduğu ve metre OLMADIĞI açıkça yazılır — ikinci bir birim kuralı yok,
 * aynı `frame` ayrımıdır.
 *
 * @param {string|null|undefined} unit — "m" | "frame"
 */
export function depthUnitNote(unit) {
  return unit === "frame" ? "tarama birimi (metre değil)" : "metre (m)";
}

/**
 * Bilinmeyen/boş birim → "m" (ölçülü kaynakların varsayılanı); "frame" korunur.
 * @param {string|null|undefined} unit
 */
export function normaliseDepthUnit(unit) {
  return unit === "frame" ? "frame" : "m";
}

/**
 * KONUM biriminden derinlik birimi — tek kural: metre yalnız konum metre ise.
 * @param {string|null|undefined} positionUnit — "m" | "frame" | null
 */
export function depthUnitFromPosition(positionUnit) {
  return positionUnit === "m" ? "m" : "frame";
}

/** Obje derinliği metni: "2.6 m derinlik" · ölçüm yoksa "derinlik belirsiz". */
/**
 * İÇ DERİNLİK METNİ — objenin KENDİ hücre aralığı (iz tespitleri).
 *
 * Aralık ölçülmediyse boş dize döner; satır/kart o zaman tek derinliği eski
 * kuralla yazar (ikinci bir biçim yok).
 */
export function formatInteriorDepthText(row = {}, { label = true } = {}) {
  const from = num(row.interiorFromM);
  const to = num(row.interiorToM);
  if (from === null || to === null || !(to > from)) return "";
  const spanText = `${fmt1(from)}–${fmt1(to)}`;
  return label ? `${spanText} ${depthUnitWord(row.depthUnit)} iç derinlik` : spanText;
}

export function formatObjectDepth(row = {}) {
  const interior = formatInteriorDepthText(row);
  if (interior) return interior;
  const d = num(row.depthM);
  return d === null ? "derinlik belirsiz" : `${fmt1(d)} ${depthUnitWord(row.depthUnit)} derinlik`;
}

/**
 * 3B SAHNE ETİKETİ — bulunan yapının sahada okunan adı (+ ÖLÇÜLEN derinlik).
 *
 * Operatör isteği (0.4.420): "bulunan yapılarda etiket olsun". Sözcükler TEK
 * kaynaktan gelir: tür etiketi `objectRow`dan, kanıtı yetmeyen tünel
 * `tunnelSupport` kapısından (TÜNEL değil KORİDOR ADAYI), host'u geri çekilen
 * kırmızı kendi etiketinden (0.4.370). Derinlik YALNIZ ölçülmüşse yazılır
 * (`depthKnown`); ölçü yoksa etiket derinlik iddia etmez. Sahne etiketi liste
 * satırı DEĞİLDİR (numara/şekil/konum taşımaz) — 3B'de okunacak kısa addır.
 *
 * @param {Object} det — tespit (`structureTiers` / `liveAnalysis` çıktısı)
 * @returns {{ok:boolean, text:string, label:string, depthM:number|null}}
 */
export function objectSceneLabel(det = {}) {
  const row = objectRow(det);
  const support = row.type === "tunnel" ? tunnelSupport(det) : null;
  const label = row.type === "tunnel" && support && support.ok !== true
    ? TUNNEL_CANDIDATE_LABEL
    : (row.independent ? INDEPENDENT_METAL_LABEL : row.label);
  const depthText = row.depthM === null ? "" : ` · ${fmt1(row.depthM)} ${depthUnitWord(row.depthUnit)}`;
  return { ok: true, text: `${label}${depthText}`, label, depthM: row.depthM };
}

/**
 * Tespitin SAHADAKİ konumu: "x 10.31 · y 1.66 m (tarama başlangıcına göre)".
 *
 * Sıfır noktası cihazın tarama başlangıcıdır (kayıttaki `#2/#3` koordinatı).
 * Ölçüm yoksa metin BOŞ — çerçeve göreli bir sayı konum diye yazılmaz.
 * @param {Object} row — objectRow çıktısı
 */
export function formatObjectScanPosition(row = {}) {
  const x = num(row.scanX);
  const y = num(row.scanY);
  if (x === null || y === null) return "";
  return `x ${fmt1(x)} · y ${fmt1(y)} m`;
}

/**
 * Tek satır obje metni: "1 · ODA · 4.2 × 3.1 m · 2.6 m derinlik · %78 güven".
 * @param {Object} row — objectRow çıktısı
 * @param {number} [n=1] — operatöre gösterilen sıra numarası (1 tabanlı)
 * @param {{staleNote?:boolean}} [options] — `staleNote:false`: "önceki turdan"
 *   cümlesi metne YAZILMAZ (CANLI 3D satırı sözcüğü ayrı ROZET olarak basar;
 *   ikisi birden yazılırsa aynı cümle satırda iki kez görünür).
 */
export function formatObjectRow(row = {}, n = 1, { staleNote = true } = {}) {
  const parts = [String(n), row.label || "OBJE", formatObjectSize(row), formatObjectDepth(row)];
  // MANYETİK İZ: sınıfın yapı olmadığı satırda AÇIKÇA yazılır (uydurma oda yok).
  if (row.trace) parts.push("yapı doğrulanmadı");
  // Kanıt kütlesi YALNIZ ölçüldüyse yazılır: ELIC/CSV satırında `area` yoktur,
  // "0 hücre" yazmak ölçüm olmayan yere ölçüm iddiası olurdu.
  const massCells = num(row.area);
  if (massCells !== null && massCells >= 1) parts.push(`kanıt ${Math.round(massCells)} hücre`);
  // Sahadaki konum yalnız ÖLÇÜLDÜYSE yazılır (CANLI 3D kaydında cihaz koordinatı).
  const scanPos = formatObjectScanPosition(row);
  if (scanPos) parts.push(`konum ${scanPos}`);
  // YAKALAMA ETİKETİ: "ne zaman, nerede, o an cihaz neredeydi" (tek kaynak).
  const captured = captureCaption(row.capture);
  if (captured) parts.push(captured);
  // Şekil yalnız ÖLÇÜDEN çıkmışsa yazılır: "belirsiz" satırı uzatmaz, bant dışı
  // ölçüde tür iddia edilmez.
  if (row.shape && row.shape !== "unknown" && !row.region) parts.push(row.shapeLabel || row.shape);
  // Biçim simetrisi ÖLÇÜLDÜYSE yazılır: "simetri %92" (oda ↔ eğimli ayrımı).
  if (!row.region && num(row.symmetryPct) !== null) parts.push(`simetri %${row.symmetryPct}`);
  if (row.metalLabel && row.metalClass && row.metalClass !== "uncertain") parts.push(row.metalLabel);
  // "… içi metal" etiketi yalnız ölçülen yuva varsa yazılır.
  if (row.containerLabel) parts.push(row.containerLabel);
  if (row.independent) parts.push(INDEPENDENT_METAL_NOTE);
  // Defterde korunan tespit: "önceki turdan" — güncel ölçüm gibi okunmasın.
  if (row.stale && staleNote) parts.push(STALE_DETECTION_NOTE);
  // Birleşik gövde: kaç tespitin birleştiği ve GİRİŞ ADAYI (ölçülmüşse).
  // İkisi de ölçü yoksa yazılmaz (uydurma işaret yok).
  if (row.merged && num(row.memberCount) > 0) parts.push(`${Math.round(num(row.memberCount))} tespit`);
  const entranceAt = num(row.entranceScanX) !== null && num(row.entranceScanY) !== null
    ? formatObjectScanPosition({ scanX: row.entranceScanX, scanY: row.entranceScanY })
    : null;
  if (entranceAt) parts.push(`giriş adayı ${entranceAt}`);
  if (num(row.confidencePct) !== null) parts.push(`%${row.confidencePct} güven`);
  if (row.strengthWord) parts.push(row.strengthWord);
  // Çelişki satırın SONUNDA kısa işaretle: ayrıntı obje kartında (\"Uyarı\").
  if (row.conflict) parts.push("⚠ ölçümler ayrışıyor");
  const sourceText = sourceLabelText(row);
  if (sourceText) parts.push(sourceText);
  return parts.join(" · ");
}

/**
 * Obje kartı başlığı: "2. METAL".
 * @param {Object} row — objectRow çıktısı
 * @param {number} [n=1]
 */
export function objectCardTitle(row = {}, n = 1) {
  return `${n}. ${row.label || "OBJE"}`;
}

/**
 * Obje kartı satırları: tip · ölçü · derinlik · katman · güven · **neden** · kaynak.
 *
 * Panel bu alanları YALNIZ basar (biçim burada üretilir); ölçü/derinlik
 * ölçülmediyse "belirsiz" denir — kart sayı uydurmaz.
 *
 * Kademe GEREKÇESİ yalnız kanıtı olan satırda yazılır (`tierWhyText`): ölçülü
 * satırın hangi ölçümünün hangi eşiği geçtiğini söyler; ölçümü okunamayan
 * satırda "ölçüm okunamadı — varsayılan 'orta'" der ve füzyon satırında alan
 * hiç yazılmaz (kademesi ölçülü kanallardan gelmez).
 *
 * Kartta ayrıca DERİNLİK KATMANI yazılır ("5–10 m katmanı"): 3B sahnedeki
 * yatay düzlemlerle aynı sınırlar (`sceneScale.depthLayerFor`), böylece
 * operatör "hangi düzlemin altında" sorusunu panelde okur. Derinlik
 * ölçülmediyse "katman belirsiz" denir.
 *
 * @param {Object} row — objectRow çıktısı
 * @returns {Array<{label:string, value:string}>}
 */
export function objectCardFields(row = {}) {
  const conf = num(row.confidencePct);
  const tier = row.strengthWord ? ` · ${row.strengthWord}` : "";
  const why = tierWhyText(row);
  return [
    { label: "Tür", value: `${row.label || "OBJE"}${row.region ? " · obje değil, anomali alanı" : ""}` },
    // Şekil + gerekçe: "mezar ölçüsünde 2.1 × 0.7 m" · band dışıysa "belirsiz".
    ...(row.shape ? [{ label: "Şekil", value: row.shapeWhy || row.shapeLabel }] : []),
    // Biçim simetrisi: tür kararının ölçüsü (ölçülmediyse alan yazılmaz).
    ...(num(row.symmetryPct) !== null
      ? [{ label: "Simetri", value: `%${row.symmetryPct}${row.symmetryWhy ? ` — ${row.symmetryWhy}` : ""}` }]
      : []),
    // Metal sınıfı yalnız metal satırında ve YALNIZ gerekçe varsa.
    ...(row.metalLabel ? [{ label: "Metal", value: `${row.metalLabel}${row.metalWhy ? ` — ${row.metalWhy}` : ""}` }] : []),
    // Boşluk içi metal: yuvanın gerekçesi (ayak izi + derinlik karşılaştırması).
    ...(row.containerLabel
      ? [{ label: "Yuva", value: `${row.containerLabel}${row.containerWhy ? ` — ${row.containerWhy}` : ""}` }]
      : []),
    // Bağımsız kırmızı: neden host'lu bir yapı gibi okunmamalı (kanıt korundu).
    ...(row.independent
      ? [{
        label: "Bağ",
        value: "host yok (tünel/oda bağı geri çekildi) — ayak izi rx/ry'den ölçüldü, yapı sayılmaz",
      }]
      : []),
    { label: "Ölçü", value: formatObjectSize(row) },
    // Sahada bulunabilmesi için konum: sıfır noktası tarama başlangıcı.
    ...(formatObjectScanPosition(row)
      ? [{
        label: "Konum",
        value: `${formatObjectScanPosition(row)} (tarama başlangıcına göre)`,
      }]
      : []),
    { label: "Derinlik", value: formatObjectDepth(row) },
    { label: "Katman", value: formatDepthLayerText(row.depthM) },
    { label: "Güven", value: conf === null ? "belirsiz" : `%${conf}${tier}` },
    // Gerekçe YALNIZ kanıt varsa yazılır (uydurma yok).
    ...(why ? [{ label: "Neden", value: why }] : []),
    { label: "Kaynak", value: sourceLabelText(row) || "belirsiz" },
    // Aynı hedefe düşen füzyon kopyaları: kaç tespitin birleştiği ve güvenin
    // hangi iki ölçümden türetildiği yazılır (uydurma gerekçe yok).
    ...(num(row.mergedFusionCount) > 0
      ? [{
        label: "Kanıt",
        value: [
          `${row.mergedFusionCount} füzyon tespiti aynı ölçülen hedefe düşüyor`,
          row.confidenceWhy,
        ].filter(Boolean).join(" · ") + " — sahne ve listede tek bulgu",
      }]
      : []),
    // Çelişki uyarısı: ölçülen iki değer + eşik yazılır; yoksa alan hiç yazılmaz.
    ...(row.conflict && row.conflictWhy ? [{ label: "Uyarı", value: row.conflictWhy }] : []),
  ];
}

/**
 * Tür sayımı: "2 oda · 1 tünel" (tür yoksa boş dize).
 * @param {Array} rows
 */
export function formatObjectCounts(rows = []) {
  const counts = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    // Birleşik gövdenin ÜYELERİ ayrı satırdır ama ayrı obje DEĞİLDİR: sayıya
    // girmezler (gövde bir kez sayılır — çift sayım yok).
    if (row?.parentBody === true) continue;
    // BÖLGE satırı tür kovasına değil kendi kovasına yazılır (çift sayım yok).
    if (row?.region) {
      counts.set("region", (counts.get("region") || 0) + 1);
      continue;
    }
    // Kanıtı yetmeyen koridor "tünel" sayısına yazılmaz (kendi kovası).
    if (row?.corridorCandidate === true) {
      counts.set("corridor", (counts.get("corridor") || 0) + 1);
      continue;
    }
    // Host'u geri çekilen kırmızı metal sayısına yazılmaz: "N metal · M bağımsız"
    // operatöre iki ayrı olguyu söyler (bağımlı metal ↔ bağımsız anomali).
    if (row?.independent === true) {
      counts.set("independent", (counts.get("independent") || 0) + 1);
      continue;
    }
    // DİKEY METAL ayrı kovadır: metal sayısı düşmez, "3 metal · 2 dikey metal"
    // iki ayrı olguyu söyler (toplam obje sayısı değişmez).
    if (row?.vertical === true) {
      counts.set("vertical", (counts.get("vertical") || 0) + 1);
      continue;
    }
    const type = OBJECT_COUNT_WORDS[row?.type] ? row.type : "unknown";
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  // Sabit tür sırası: aynı liste her zaman aynı metni verir (test edilebilir).
  // "bağımsız" metalin HEMEN ardında okunur ("3 metal · 9 bağımsız").
  const order = [...Object.keys(OBJECT_COUNT_WORDS), "region", "unknown"];
  order.splice(order.indexOf("metal") + 1, 0, "vertical", "independent");
  return order
    .filter((type) => counts.has(type))
    .map((type) => {
      const word = type === "region"
        ? "bölge"
        : type === "independent"
          ? "bağımsız"
          : type === "vertical"
            ? "dikey metal"
            : (OBJECT_COUNT_WORDS[type] || "obje");
      return `${counts.get(type)} ${word}`;
    })
    .join(" · ");
}

/**
 * ALT KÜNYE İÇİN SABİT TÜR SIRASI — "tünel · metal · oda · mezar".
 *
 * Sözcükler `OBJECT_COUNT_WORDS`/`SHAPE_BANDS`ten TÜRETİLİR (ikinci bir sözlük
 * yok); sıra operatörün istediği okuma sırasıdır.
 */
export const TARGET_KIND_ORDER = Object.freeze([
  { key: "tunnel", label: OBJECT_COUNT_WORDS.tunnel },
  { key: "metal", label: OBJECT_COUNT_WORDS.metal },
  { key: "room", label: OBJECT_COUNT_WORDS.chamber },
  { key: "tomb", label: "mezar" },
]);

/** Mezar sayılan biçimler — tür `chamber` olsa da biçim mezarı söyler. */
const TOMB_SHAPES = Object.freeze(["tomb", "tombroom", "grave"]);

/**
 * Tespitleri dört hedef kovasına say: tünel · metal · oda · mezar.
 *
 * TÜR kaynaktan gelir (`det.type`); mezar/oda ayrımı ÖLÇÜLEN biçimdendir
 * (`det.shape`, `objectShape.SHAPE_BANDS` sözlüğü: `grave` = mezar,
 * `tombRoom` = oda-mezar). Boşluk/alan/bozuk satır sayılmaz — uydurma tür yok.
 *
 * @param {Array} detections
 * @returns {{tunnel:number, metal:number, room:number, tomb:number}|null}
 *   tanınan tespit yoksa `null` ("0 metal" iddiası yazılmaz)
 */
export function targetKindCounts(detections = []) {
  const counts = { tunnel: 0, metal: 0, room: 0, tomb: 0 };
  let any = false;
  for (const det of Array.isArray(detections) ? detections : []) {
    if (!det || typeof det !== "object") continue;
    // ALAN obje değildir (dört kovaya da yazılmaz): `region` bayrağı türdeki
    // "chamber" etiketinden önce gelir.
    if (det.region === true) continue;
    const type = String(det.type ?? "").toLowerCase();
    const shape = String(det.shape ?? "").toLowerCase();
    if (type === "tunnel") {
      counts.tunnel += 1;
      any = true;
      continue;
    }
    if (type === "metal") {
      counts.metal += 1;
      any = true;
      continue;
    }
    if (type === "tomb" || TOMB_SHAPES.includes(shape)) {
      counts.tomb += 1;
      any = true;
      continue;
    }
    if (type === "chamber" || type === "room") {
      counts.room += 1;
      any = true;
    }
  }
  return any ? counts : null;
}

/**
 * Alt künye metni: "tünel 1 · metal 2 · oda 0 · mezar 1" (sıfırlar da yazılır).
 * Tespit yoksa boş dize — HUD "—" basar.
 */
export function targetKindText(detections = []) {
  const counts = targetKindCounts(detections);
  if (!counts) return "";
  return TARGET_KIND_ORDER.map(({ key, label }) => `${counts[key]} ${label}`).join(" · ");
}

/**
 * Operatör başlığı: "3 obje · 2 oda · 1 tünel" · obje yoksa "belirgin obje yok".
 * @param {Array} rows
 * @param {number} [total] — kırpılmadan önceki toplam (verilirse yalnız gösterilen sayılır)
 */
export function objectsHeadline(rows = [], total = null) {
  const list = Array.isArray(rows) ? rows : [];
  // `Number(null)` = 0 olduğu için verilmeyen toplam "obje yok" sanılmamalı:
  // toplam yoksa gösterilen satır sayısı söylenir.
  const asked = total === null || total === undefined || total === "" ? NaN : Number(total);
  const n = Number.isFinite(asked) ? asked : list.length;
  if (n === 0 || list.length === 0) return "Belirgin obje yok";
  const counts = formatObjectCounts(list);
  // Aralarında BÖLGE varsa "obje" demek yanıltır — "bulgu" denir.
  const word = list.some((r) => r?.region) ? "bulgu" : "obje";
  return `${n} ${word}${counts ? ` · ${counts}` : ""}`;
}

/**
 * Objelerin ölçülmüş derinlik aralığı.
 *
 * Alan derinlik tahmini ("her yer 10 m derin") yerine operatöre yalnız
 * ÖLÇÜLEN obje derinlikleri söylenir. Ölçüm yoksa `null` döner (iddia yok).
 *
 * @param {Array} rows
 * @returns {{min:number, max:number, count:number}|null}
 */
export function depthSpanM(rows = []) {
  const depths = (Array.isArray(rows) ? rows : [])
    .map((r) => num(r?.depthM))
    .filter((d) => d !== null);
  if (depths.length === 0) return null;
  return {
    min: Math.min(...depths),
    max: Math.max(...depths),
    count: depths.length,
  };
}

/**
 * Seçim derinlik ARALIĞI metni: "derinlik 1.7–3.0 m" · tek derinlikte "derinlik 2.4 m".
 *
 * Ölçüm yoksa iddia yok ("derinlik belirsiz") — aralık uydurulmaz. Biçim burada
 * üretilir; panel çağırır (`focusCameraForDepths` çıktısını olduğu gibi verir).
 *
 * @param {{min:number|null, max:number|null}} span
 */
export function formatDepthRange(span = {}) {
  const min = num(span?.min);
  const max = num(span?.max);
  if (min === null || max === null) return "derinlik belirsiz";
  return min === max ? `derinlik ${fmt1(min)} m` : `derinlik ${fmt1(min)}–${fmt1(max)} m`;
}
