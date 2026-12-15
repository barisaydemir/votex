/**
 * detectionClass.js — tespitin SINIFI, "yapı mı?" iddiası ve sınıf güveni.
 *
 * Neden ayrı modül: radar haritası bugüne kadar tespitin türünü yalnız
 * "boşluk / metal" diye ikiye indiriyordu; oda ve tünel "metal" sayılıyordu.
 * Aynı zamanda simetri ölçüsü sınıfı değiştiriyor ama güvene girmiyordu.
 * Sınıf sözlüğü, üç durumlu iddia ve güven burada TEK yerde üretilir; radar,
 * durum satırı ve kart kendi metnini/eşiğini YAZMAZ.
 *
 * Eşikler YENİDEN TANIMLANMAZ: simetri eşiği `clusterSymmetry.SYMMETRY_AXIS_MIN`,
 * güvenilirlik kapısı `SYMMETRY_MIN_COLUMNS`tir. Kademe (güçlü/orta/zayıf)
 * ayrı bir olgudur (`sensitivity`) ve bu dosyada üretilmez.
 *
 * ÜÇ DURUM (operatör kuralı):
 *   · simetri güvenilir + eşik üstü  → YAPI (yüksek sınıf güveni)
 *   · simetri güvenilir + eşik altı  → YAPI ADAYI (güven düşük)
 *   · simetri ölçülemedi/güvenilmez  → SINIF BELİRSİZ — "yapı"/"boşluk" DENMEZ
 *
 * Sınıf güveni = min(sinyal güveni, biçim güveni); biçim güveni yalnız
 * GÜVENİLİR simetri ölçüsünden gelir. Ölçü yoksa sınıf güveni "—"dir.
 * Metal simetri taşımaz (sınıfı yayılımdan), boşluk değer/güven üretmez:
 * ikisinde de simetri→güven iddiası KURULMAZ.
 */

import { SYMMETRY_AXIS_MIN, SYMMETRY_MIN_COLUMNS } from "./clusterSymmetry.js";

/** Haritada/satırda kullanılan sınıf sırası (sayaçlar bu sırayı izler). */
export const DETECTION_CLASS_KEYS = Object.freeze(["chamber", "tunnel", "metal", "void"]);

/** Sınıf → operatör sözcüğü (büyük harf). */
export const DETECTION_CLASS_WORDS = Object.freeze({
  chamber: "ODA",
  tunnel: "TÜNEL",
  metal: "METAL",
  void: "BOŞLUK",
  // DİKEY YAPI (kuyu): kanıtı ağız halkası + derinlik (`shaftGate`).
  shaft: "KUYU (DİKEY)",
  // YAPI DEĞİL: doğrulanmamış düşük alan ayak izi (0.4.862).
  trace: "MANYETİK İZ",
  water: "SU",
  unknown: "OBJE",
});

/** Sınıf → sayaç sözcüğü (küçük harf). */
const CLASS_COUNT_WORDS = Object.freeze({
  chamber: "oda",
  tunnel: "tünel",
  metal: "metal",
  void: "boşluk",
  shaft: "kuyu",
  trace: "manyetik iz",
});

const r2 = (value) => Math.round(value * 100) / 100;

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Tespitin sınıf anahtarı — tanınmayan tür "unknown" (uydurma sınıf yok). */
export function detectionClassKey(det = {}) {
  const type = typeof det?.type === "string" ? det.type : "";
  return DETECTION_CLASS_WORDS[type] ? type : "unknown";
}

/** Sınıf sözcüğü — "unknown" için "OBJE". */
export function detectionClassWord(det = {}) {
  return DETECTION_CLASS_WORDS[detectionClassKey(det)] || DETECTION_CLASS_WORDS.unknown;
}

/**
 * Simetri kanıtı: ölçüldü mü, güvenilir mi, kaç sütun?
 *
 * `structureTiers` simetriyi `symmetry` (en asimetrik eksen) olarak yazar;
 * eksen değerleri `symmetryAxes`tir. Metalde simetri ÖLÇÜLMEZ.
 */
export function symmetryEvidence(det = {}) {
  const key = detectionClassKey(det);
  if (key === "metal") {
    return {
      applicable: false,
      measured: false,
      reliable: false,
      symmetryMin: null,
      symX: null,
      symY: null,
      columns: 0,
      pct: null,
      why: "simetri ölçülmez (metal sınıfı yayılımdan)",
    };
  }
  const symmetryMin = num(det.symmetry);
  const columns = Math.max(0, Math.round(num(det.symmetryColumns) || 0));
  const axes = det.symmetryAxes && typeof det.symmetryAxes === "object" ? det.symmetryAxes : null;
  const reliable = det.symmetryReliable === true;
  const measured = symmetryMin !== null;
  return {
    applicable: true,
    measured,
    reliable,
    symmetryMin,
    symX: num(axes?.x),
    symY: num(axes?.y),
    columns,
    // Ölçülmemiş simetri "%0" YAZILMAZ.
    pct: measured ? Math.round(Math.max(0, Math.min(1, symmetryMin)) * 100) : null,
    why: typeof det.symmetryWhy === "string" ? det.symmetryWhy : "",
  };
}

/**
 * Ölçülemeyen simetrinin SABİT başlığı. Başlık ayrıntıyla DEĞİŞMEZ;
 * sütun sayısı/gerekçe ayrı alanda durur. "yapı"/"boşluk" sözcüğü içermez.
 */
export const UNKNOWN_TITLE = "SINIF BELİRSİZ — simetri ölçülemedi";

/**
 * "Yapı mı?" iddiası — üç durumlu.
 *
 * @returns {{state:string, classKey:string, classWord:string, word:string,
 *   isStructure:boolean, reliable:boolean, measured:boolean, columns:number,
 *   symmetryPct:number|null, reason:string}}
 */
export function detectionClaim(det = {}) {
  const classKey = detectionClassKey(det);
  const classWord = DETECTION_CLASS_WORDS[classKey] || DETECTION_CLASS_WORDS.unknown;
  const symmetry = symmetryEvidence(det);
  const base = {
    classKey,
    classWord,
    reliable: symmetry.reliable,
    measured: symmetry.measured,
    columns: symmetry.columns,
    symmetryPct: symmetry.pct,
    word: "",
    isStructure: false,
    reason: "",
    detail: "",
  };

  // Çok büyük tek parça obje değil ALANdır: sınıf iddiası kurulmaz. Bu da
  // "ölçülemedi" sözleşmesine girer (başlık aynı, ayrıntı alan).
  if (det?.region === true) {
    return {
      ...base,
      state: "unknown",
      word: UNKNOWN_TITLE,
      reason: "obje değil, anomali alanı",
      detail: "alan sınırı aşıldı (obje değil, anomali alanı)",
    };
  }
  if (classKey === "metal") {
    return { ...base, state: "metal", word: "METAL", reason: symmetry.why };
  }
  // MANYETİK İZ: düşük alanın KENDİ bir alan değil, ayak izi olduğu söylenir.
  // "Yapı" iddiası kurulmaz — bağımsız (duvar/oda) kanıt yoktur.
  if (classKey === "trace") {
    return {
      ...base,
      state: "trace",
      word: "MANYETİK İZ — yapı doğrulanmadı",
      reason: "düşük alan ayak izi · bağımsız duvar/oda kanıtı yok",
    };
  }
  // DİKEY YAPI: sınıf iddiası ölçülen ağız halkası + derinliğe bağlanır;
  // simetri bu sınıfta karar vermez (kanıt biçim değil, çevre + derinlik).
  if (classKey === "shaft") {
    return {
      ...base,
      state: "shaft",
      word: "KUYU — dikey yapı",
      isStructure: true,
      reason: "dar ağız + dört yanı kapalı halka + derinlik",
    };
  }
  if (!symmetry.measured || !symmetry.reliable) {
    // Sınıf adı BİLE yazılmaz: ölçülemeyen simetri "oda/boşluk" demeye yetmez.
    // Başlık SABİTTİR; sütun sayısı yalnız AYRINTI alanına yazılır.
    const detail = symmetry.measured
      ? `${symmetry.columns} sütun < ${SYMMETRY_MIN_COLUMNS} — sınıf için yetersiz çözünürlük`
      : "simetri ölçüsü yok";
    return { ...base, state: "unknown", word: UNKNOWN_TITLE, reason: detail, detail };
  }
  if (classKey === "void") {
    return {
      ...base,
      state: "void",
      word: "BOŞLUK",
      reason: symmetry.why || "oda kanıtı yok (iki eksende asimetrik)",
    };
  }
  if (symmetry.symmetryMin >= SYMMETRY_AXIS_MIN) {
    return {
      ...base,
      state: "structure",
      word: "YAPI",
      isStructure: true,
      reason: symmetry.why || `simetri %${symmetry.pct}`,
    };
  }
  return {
    ...base,
    state: "candidate",
    word: "YAPI ADAYI",
    reason: `simetri %${symmetry.pct} < %${Math.round(SYMMETRY_AXIS_MIN * 100)}`,
  };
}

function confidenceWord(value) {
  if (value === null || value === undefined) return null;
  if (value >= 0.75) return "yüksek";
  if (value >= 0.5) return "orta";
  return "düşük";
}

/**
 * Güven ayrımı: sinyal (manyetik) ile sınıf (biçim) güveni AYRI etiketlerdir.
 *
 * Sınıf güveni = min(sinyal, biçim); biçim yalnız güvenilir simetriden gelir.
 * Metal/boşluk/ölçülemez/alan/`region` durumlarında sınıf güveni `null` —
 * simetri→güven iddiası yoktur.
 */
export function detectionConfidence(det = {}) {
  const claim = detectionClaim(det);
  const signal = num(det?.confidence);
  const signalPct = claim.classKey === "void" || claim.classKey === "shaft"
    || claim.classKey === "trace" || claim.classKey === "unknown"
    ? null
    : (signal === null ? null : Math.round(Math.max(0, Math.min(1, signal)) * 100));
  const shapePct = claim.symmetryPct;
  let classPct = null;
  let classWord = null;
  if ((claim.state === "structure" || claim.state === "candidate")
    && signalPct !== null && shapePct !== null) {
    classPct = Math.min(signalPct, shapePct);
    // Eşik altı simetri sınıf iddiasını zayıflatır: sözcük DAİMA "düşük".
    classWord = claim.state === "candidate" ? "düşük" : confidenceWord(classPct / 100);
  }
  return {
    claim,
    signalPct,
    shapePct,
    classPct,
    classWord,
    // Ekranda sinyal güveni ayrı satırdır; sınıf güveniyle aynı sözcük değil.
    signalWord: confidenceWord(signalPct === null ? null : signalPct / 100),
  };
}

/**
 * Tek satır sınıf metni — radar, durum satırı ve kart bunu basar.
 * "SINIF BELİRSİZ" satırında "yapı"/"boşluk" sözcüğü GEÇMEZ.
 */
export function detectionClassLine(det = {}) {
  const { claim, signalPct, classPct, classWord } = detectionConfidence(det);
  switch (claim.state) {
    case "metal":
      return `METAL · simetri ölçülmez (sınıf yayılımdan) · sinyal güveni ${signalPct === null ? "—" : `%${signalPct}`}`;
    case "void":
      return `BOŞLUK · oda kanıtı yok (simetri %${claim.symmetryPct}) · güven üretilmez`;
    case "trace":
      return `MANYETİK İZ · yapı doğrulanmadı · ${claim.reason} · güven üretilmez`;
    case "shaft":
      return `KUYU (DİKEY) · ${claim.reason} · güven üretilmez`;
    case "unknown":
      return `${claim.word}${claim.detail ? ` · ${claim.detail}` : ""} · sınıf güveni —`;
    case "structure":
      return `YAPI · ${claim.classWord} · simetri %${claim.symmetryPct} · sınıf güveni ${classWord} (%${classPct})`;
    case "candidate":
      return `YAPI ADAYI · ${claim.classWord} · ${claim.reason} · sınıf güveni düşük (%${classPct})`;
    default:
      return `SINIF BELİRSİZ — ${claim.reason} · sınıf güveni —`;
  }
}

function fmt1(value) {
  const n = num(value);
  if (n === null) return null;
  return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
}

/**
 * Tespit kartı modeli — alan etiketleri ve değerleri TEK kaynaktan.
 * Radar paneli yalnız bu alanları basar (kendi cümlesini kurmaz).
 */
export function detectionCardModel(det = {}) {
  const { claim, signalPct, classPct, classWord } = detectionConfidence(det);
  const sym = symmetryEvidence(det);
  const axes = sym.measured && sym.symX !== null && sym.symY !== null
    ? ` (x %${Math.round(sym.symX * 100)} · y %${Math.round(sym.symY * 100)})`
    : "";
  const widthM = fmt1(det.widthM);
  const lengthM = fmt1(det.lengthM);
  const depth = num(det.depthKnown === false ? null : det.depth);
  const unknown = claim.state === "unknown";
  // İZ yapı sınıfı taşımaz: "Sınıf" satırı "—" der (boşluk/oda yazmak iddia olurdu).
  const notStructure = unknown || claim.state === "trace";
  const fields = [
    // Başlık SABİT; ayrıntı ayrı alanda durur, başlığı değiştirmez.
    { label: "Tür", value: claim.word },
    // Ölçülemeyen simetride sınıf adı YAZILMAZ: "BOŞLUK/ODA" demek iddia olurdu.
    { label: "Sınıf", value: notStructure ? "—" : claim.classWord },
    {
      label: "Simetri",
      value: claim.classKey === "metal"
        ? "ölçülmez (sınıf yayılımdan)"
        : (notStructure || sym.pct === null ? "ölçülemedi" : `%${sym.pct}${axes}`),
    },
    {
      label: "Güvenilirlik",
      value: sym.measured
        ? (sym.reliable ? `güvenilir (${sym.columns} sütun)` : `yetersiz (${sym.columns} sütun < ${SYMMETRY_MIN_COLUMNS})`)
        : "ölçülmedi",
    },
    {
      label: "Sınıf güveni",
      value: classPct === null ? "—" : `${classWord} (%${classPct})`,
    },
    {
      label: "Sinyal güveni",
      value: signalPct === null ? "—" : `%${signalPct}`,
    },
    // Gerekçe operatörün gördüğü simetri açıklamasıdır (`symmetryWhy`); yoksa
    // iddianın kendi gerekçesi (uydurma cümle kurulmaz).
    { label: "Gerekçe", value: (typeof det.symmetryWhy === "string" && det.symmetryWhy) || claim.reason || "—" },
    ...(unknown && claim.detail ? [{ label: "Ayrıntı", value: claim.detail }] : []),
    { label: "Ayak izi", value: widthM !== null && lengthM !== null ? `${widthM} × ${lengthM} m` : "ölçü belirsiz" },
    { label: "Derinlik", value: depth === null ? "derinlik belirsiz" : `${fmt1(depth)} m` },
  ];
  return {
    title: notStructure ? claim.word : claim.classWord,
    state: claim.state,
    classKey: claim.classKey,
    line: detectionClassLine(det),
    fields,
  };
}

/**
 * Durum satırı sayaçları: "2 oda · 1 tünel · 0 metal · 1 boşluk".
 *
 * Dört sınıf HER ZAMAN yazılır (0 dahil) ve toplam tespit sayısına eşittir;
 * tanınmayan tür varsa "N diğer" eklenir. Oda/tünel metal sayılmaz.
 */
export function formatDetectionClassCounts(detections = []) {
  // İZ ayrı kovadır ve YALNIZ varsa yazılır: dört yapı sınıfı her zaman yazılır.
  const counts = { chamber: 0, tunnel: 0, metal: 0, void: 0, shaft: 0, trace: 0, unknown: 0 };
  let total = 0;
  for (const det of Array.isArray(detections) ? detections : []) {
    if (!det) continue;
    total += 1;
    counts[detectionClassKey(det)] += 1;
  }
  if (total === 0) return "";
  const parts = DETECTION_CLASS_KEYS.map((key) => `${counts[key]} ${CLASS_COUNT_WORDS[key]}`);
  if (counts.shaft > 0) parts.push(`${counts.shaft} kuyu`);
  if (counts.trace > 0) parts.push(`${counts.trace} manyetik iz`);
  if (counts.unknown > 0) parts.push(`${counts.unknown} diğer`);
  return parts.join(" · ");
}

/** Sınıfın ölçülen simetri eşiği (test/kart gerekçesi için dışa açık). */
export const DETECTION_SYMMETRY_AXIS_MIN = SYMMETRY_AXIS_MIN;
