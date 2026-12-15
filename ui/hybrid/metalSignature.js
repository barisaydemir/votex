/**
 * metalSignature.js — metal anomalisinin YAYILIMINDAN metal sınıfı (saf, testli).
 *
 * Operatörün saha kuralı: oksitlenmiş taban metaller (demir/bakır) çevresinde
 * GENİŞ, ZAYIF bir manyetik hale bırakır; değerli metaller (altın, gümüş)
 * oksitlenmediği için bu yayılımı YAPMAZ — anomali keskin ve derli topludur.
 *
 * Bu bir KANIT SINIFIDIR, kesin teşhis değil. Bu yüzden:
 *   • "altın" YAZILMAZ — yalnız "değerli metal olasılığı" denir (tercih edilen
 *     sözcük operatörün kendisinden: "değerli metal diyebiliriz").
 *   • Yayılımın YOKLUĞU tek başına değerli metal demek değildir — hücre tabanlı
 *     ölçümde hale bulunamaması sınıf VERMEZ (0.4.364: yokluk kanıt değil).
 *     "Değerli metal olasılığı" yalnız motorun kendi `core_halo` kanıtından
 *     gelir (`metalSignatureFromMorphology`); tarihî bağlam varsayımı METİNDE
 *     görünür (`historicalContext`).
 *   • Güçlü manyetik yanıt değerli metalle ÇELİŞİR: altın manyetik değildir.
 *     z-skor yüksekse "değerli" iddiası düşürülür, çelişki yazılır.
 *
 * Girdi ÖLÇÜLEN sayılardır (küme çekirdeği + bbox içindeki orta genlik hücreleri);
 * varsayılan/uydurma değer yoksa sonuç "belirsiz" kalır.
 */

/** Sınıf anahtarları (panel/sahne aynı sözlüğü okur). */
export const METAL_CLASS = {
  OXIDIZED: "oxidized",
  PRECIOUS: "precious",
  UNCERTAIN: "uncertain",
};

/** Sınıf → okunur ad. */
export const METAL_LABELS = {
  [METAL_CLASS.OXIDIZED]: "oksitlenmiş taban metal",
  [METAL_CLASS.PRECIOUS]: "değerli metal olasılığı",
  [METAL_CLASS.UNCERTAIN]: "belirsiz",
};

/** Yayılım eşiği: çevre hücreleri çekirdekten bu kat fazlaysa oksitlenme okunur. */
export const SPREAD_OXIDIZED = 1.5;
/** Yayılım eşiği: bu katın altı "keskin çekirdek" sayılır (sınıf VERMEZ). */
export const SPREAD_SHARP = 0.6;
/** Bu z-skorun üstü güçlü manyetik yanıttır — değerli metalle çelişir. */
export const MAGNETIC_CONTRADICTION_Z = 3.5;

const fmt = (value) => String(Math.round(Number(value) * 100) / 100);
const pct = (value) => String(Math.round(Number(value) * 100));

/**
 * Ölçülen yayılımdan metal sınıfı.
 *
 * @param {Object} input
 * @param {number} input.peakZ — kümenin tepe |z| değeri (ölçülen)
 * @param {number} [input.coreCells] — çekirdek hücre sayısı (|z| ≥ tohum)
 * @param {number} [input.haloCells] — çevredeki ORTA genlik hücre sayısı
 * @param {boolean} [input.historicalContext=true] — tarihî bağlam varsayımı
 * @returns {{klass:string, label:string, spread:number|null, spreadPercent:number|null,
 *   why:string, historicalContext:boolean}}
 */
export function metalSignature({
  peakZ = null,
  coreCells = 0,
  haloCells = null,
  historicalContext = true,
} = {}) {
  const core = Number(coreCells);
  // `Number(null)` = 0: "hale ölçülmedi" ile "hale 0 hücre" AYRI şeylerdir.
  const halo = haloCells === null || haloCells === undefined || haloCells === ""
    ? NaN
    : Number(haloCells);
  const measuredCore = Number.isFinite(core) && core > 0;
  const measuredHalo = Number.isFinite(halo) && halo >= 0;
  const spread = measuredCore && measuredHalo ? halo / core : null;
  const source = `(çevre ${Math.round(halo)} / çekirdek ${Math.round(core)} hücre)`;
  return classifyMetalSpread({ spread, peakZ, historicalContext, source });
}

/**
 * ELIC metalinin MOTOR MORFOLOJİSİNDEN sınıf.
 *
 * Neden `spreadM` değil: saha verisi ölçüldü (`scripts/metalCalibration.mjs`,
 * 50 vaka / 93 metal) — `spreadM` kayıtların **93/93**'ünde `max(w,l)/2`'dir,
 * yani ayak izinden TÜRETİLMİŞ; ondan oran çıkarmak her zaman 1.00 verir ve
 * sınıf üretmez (0.4.340'taki hata). Ayrışan sinyal motorun kendi kanıtıdır:
 * `evidence.reasons` → `morphology:diffuse|core_halo|compact`.
 *
 * EŞLEME MOTORUN KENDİ ETİKETİYLE DOĞRULANDI (0.4.364, 50 vaka · 93 metal):
 *   diffuse   68 → motor etiketi **"Demir ve Oksitlenme"** 68/68
 *   compact   14 → motor etiketi **"Demir veya Bakır"** 14/14
 *   core_halo 11 → motor etiketi **"Değerli metal"** 11/11
 * (Rust `structures::cues::morphology_label` — etiketler birebir sayıldı.)
 * 0.4.341'deki eşleme compact → değerli / core_halo → oksitlenmiş TERSİNE
 * kurulmuştu: operatör her analizde motorun "Demir veya Bakır" dediği metali
 * "değerli metal olasılığı" olarak okuyordu (ölçüldü: 14 compact metalin
 * 14'ü). Sınıf motorun söylediğinden TÜRETİLİR, tersine çevrilmez.
 *
 * Eşleme (motor sınıfı → bizim sınıf), tek yerde:
 *   diffuse / compact → oksitlenmiş taban metal (demir/bakır oksidi)
 *   core_halo         → değerli metal olasılığı (motor: "Değerli metal")
 *   okunamadı         → belirsiz (sınıf VERİLMEZ)
 */
export const MORPHOLOGY_CLASS = {
  "morphology:diffuse": METAL_CLASS.OXIDIZED,
  "morphology:compact": METAL_CLASS.OXIDIZED,
  "morphology:core_halo": METAL_CLASS.PRECIOUS,
};

/**
 * Motorun serbest metin etiketinden sınıf (yalnız DOĞRULAMA için).
 *
 * `geometry.label` motorun kendi cümlesidir ("Demir veya Bakır · tünel içi",
 * "Değerli metal · room içi", "Demir ve Oksitlenme"). Eşleme anahtarı
 * morfolojidir (kararlı token); etiket çeliştiğinde sınıf SEÇİLMEZ — iki kanıt
 * yan yana yazılır, operatör hangi ölçüme inanacağını görür.
 */
export function metalLabelClass(label = "") {
  const text = String(label ?? "");
  if (!text.trim()) return null;
  if (text.includes("Değerli metal")) return METAL_CLASS.PRECIOUS;
  if (text.includes("Demir")) return METAL_CLASS.OXIDIZED;
  return null;
}

export function metalSignatureFromMorphology({
  morphology = "",
  morphologies = null,
  historicalContext = true,
  engineLabel = "",
} = {}) {
  const keys = [...new Set([morphology, ...(Array.isArray(morphologies) ? morphologies : [])]
    .map((m) => String(m ?? "").trim())
    .filter(Boolean))];
  const out = (klass, why) => ({
    klass,
    label: METAL_LABELS[klass],
    spread: null,
    spreadPercent: null,
    why,
    historicalContext: historicalContext !== false,
  });
  // ÇELİŞKİ KAPISI: motor aynı hedefe iki farklı morfoloji verdiyse (tolere
  // edilen birleşik halo) sınıf SEÇİLMEZ — "değerli" ile "oksitlenmiş taban"
  // yan yana yazılırsa operatör hangi ölçüme inanacağını bilemez. İki etiket
  // de `reasons`ta durur (silinmez), yalnız sınıf iddiası düşer.
  const conflicting = [...new Set(keys.map((k) => MORPHOLOGY_CLASS[k]).filter(Boolean))];
  if (conflicting.length > 1) {
    const words = keys.map((k) => k.replace("morphology:", "")).join(" + ");
    return out(
      METAL_CLASS.UNCERTAIN,
      `aynı hedefte çelişen morfoloji (${words}) — metal sınıfı verilmedi (bitişik halolar tek metalde birleşti)`,
    );
  }
  const key = keys[0] || "";
  const klass = MORPHOLOGY_CLASS[key];
  if (!klass) {
    return out(
      METAL_CLASS.UNCERTAIN,
      key
        ? `motor morfolojisi \"${key}\" tanınmadı — metal sınıfı verilmedi`
        : "motor morfoloji kanıtı yok — metal sınıfı verilmedi",
    );
  }
  // Motorun kendi etiketi ÇELİŞİRSE sınıf seçilmez (ikinci bir yorum yazma).
  const labelClass = metalLabelClass(engineLabel);
  const labelText = engineLabel ? ` · motor etiketi \"${String(engineLabel).trim()}\"` : "";
  if (labelClass && labelClass !== klass) {
    return out(
      METAL_CLASS.UNCERTAIN,
      `motor etiketi \"${String(engineLabel).trim()}\" ile morfoloji \"${key.replace("morphology:", "")}\" çelişiyor — metal sınıfı verilmedi`,
    );
  }
  const word = key.replace("morphology:", "");
  if (klass === METAL_CLASS.OXIDIZED) {
    return out(
      METAL_CLASS.OXIDIZED,
      `ELIC morfoloji \"${word}\" → oksitlenmiş taban metal (demir/bakır)${labelText}`,
    );
  }
  if (historicalContext === false) {
    return out(
      METAL_CLASS.UNCERTAIN,
      `ELIC morfoloji \"${word}\" (motor: çekirdek + hale) ama tarihî bağlam varsayımı kapalı — modern alaşım olasılığı dışlanamaz`,
    );
  }
  return out(
    METAL_CLASS.PRECIOUS,
    `ELIC morfoloji \"${word}\" (motor: çekirdek + hale) → değerli metal olasılığı (kaynak sınıfı · tarihî bağlam varsayımı)${labelText}`,
  );
}

/**
 * TEK karar: ölçülen `spread` oranı (+ varsa tepe z) → metal sınıfı.
 * İki kaynak (hücre sayısı · ELIC ölçüsü) buraya düşer; eşik tek yerde.
 */
export function classifyMetalSpread({
  spread = null,
  peakZ = null,
  historicalContext = true,
  source = "",
} = {}) {
  const z = Number(peakZ);
  // `Number(null)` = 0'dIr: yokluğu "yayılım 0" sanmamak için açıkça ayır.
  const rawSpread = spread === null || spread === undefined || spread === "" ? NaN : Number(spread);
  const measuredSpread = Number.isFinite(rawSpread) && rawSpread >= 0 ? rawSpread : null;
  const out = (klass, why) => ({
    klass,
    label: METAL_LABELS[klass],
    spread: measuredSpread === null ? null : Number(measuredSpread.toFixed(2)),
    spreadPercent: measuredSpread === null ? null : Math.round(measuredSpread * 100),
    why,
    historicalContext: historicalContext !== false,
  });

  if (measuredSpread === null) {
    return out(METAL_CLASS.UNCERTAIN, "yayılım ölçülmedi — metal sınıfı verilmedi");
  }

  // EKSEN ADI: oran "yayılım" değil HALE/ÇEKİRDEK oranıdır; "düşük" değerli
  // olasılığıdır. İki eksen yan yana okununca çelişki gibi görünmesin.
  const spreadText = `hale/çekirdek %${pct(measuredSpread)}${source ? ` ${source}` : ""}`;
  const strongMagnetic = Number.isFinite(z) && z >= MAGNETIC_CONTRADICTION_Z;

  if (measuredSpread >= SPREAD_OXIDIZED) {
    return out(
      METAL_CLASS.OXIDIZED,
      `${spreadText} · geniş hale → oksitlenmiş taban metal (demir/bakır)`,
    );
  }

  if (measuredSpread <= SPREAD_SHARP) {
    // YOKLUK KANIT DEĞİLDİR (0.4.364): hale oranı düşük/0 çıkması "değerli
    // metal" demek değildir — hale hücresi bulunamaması ölçümün kendisi değil,
    // çevrenin sakinliğidir. Bu yüzden hücre tabanlı füzyon zinciri sınıf
    // VERMEZ; "değerli metal olasılığı" yalnız motorun kendi `core_halo`
    // etiketinden gelir (`metalSignatureFromMorphology`).
    if (strongMagnetic) {
      return out(
        METAL_CLASS.UNCERTAIN,
        `${spreadText} · yayılım yok ama tepe z=${fmt(z)} güçlü — değerli metalle çelişir (altın manyetik değildir)`,
      );
    }
    return out(
      METAL_CLASS.UNCERTAIN,
      `${spreadText} · hale bulunamadı — yokluk değerli metal kanıtı değildir, sınıf verilmedi (motor morfolojisi gerekli)`,
    );
  }

  return out(METAL_CLASS.UNCERTAIN, `${spreadText} · eşikler arasında — sınıf verilmedi`);
}

/**
 * Değerli metal OLASILIĞI — operatör kuralı: metalde yayılım DÜŞÜKSE değerli
 * olasılığı YÜKSEKTİR (oksitlenmiş taban metal geniş hale bırakır).
 *
 * Sınıf iddiası DEĞİLDİR ("değerli metal" demez); ölçülen yayılımın okunuşudur
 * ve eşikler yine bu dosyadaki `SPREAD_SHARP`/`SPREAD_OXIDIZED`dir — ikinci bir
 * eşik yazılmadı. Güçlü manyetik tepe (`MAGNETIC_CONTRADICTION_Z`) olasılığı
 * yükseltmez: altın manyetik değildir, çelişki yazılır.
 *
 * @param {Array} detections — metal tespitleri (`type:"metal"`; `metalSpread`
 *   ölçüldüyse yayılım oranı, `peakZ` ölçüldüyse tepe z, `metalClass` motor
 *   morfolojisinden gelen sınıf)
 * @returns {{level:string|null, text:string, why:string, spread:number|null,
 *   spreadPercent:number|null, index:number|null, objectType:string|null}}
 *   `level`: high · low · uncertain · unmeasured; metal yoksa `null` + "—".
 *   `index`/`objectType` SEÇİLEN metalin tespit dizisindeki yeridir (hangi obje
 *   olduğu `preciousObjectText` ile tablo numarasına çevrilir); `spreadPercent`
 *   ölçülen yayılımın yüzdesidir (oran uydurulmaz — yayılım ölçülmediyse null).
 */
export function preciousProbability(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  const metals = list
    .filter((det) => det && typeof det === "object" && String(det.type ?? "").toLowerCase() === "metal");
  if (!metals.length) {
    return {
      level: null,
      text: "—",
      why: "metal tespiti yok",
      spread: null,
      spreadPercent: null,
      index: null,
      objectType: null,
    };
  }

  const measured = [];
  for (const det of metals) {
    const raw = det.metalSpread;
    if (raw === null || raw === undefined || raw === "") continue;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0) measured.push({ det, spread: value });
  }
  if (measured.length) {
    // EN DÜŞÜK yayılım okunur: "içlerinden biri keskin" olasılığı yükseltir.
    const lowest = measured.reduce((best, item) => (item.spread < best.spread ? item : best));
    const spread = Number(lowest.spread.toFixed(2));
    const spreadText = `en düşük hale/çekirdek oranı %${pct(spread)}`;
    // HANGİ OBJE: en düşük yayılımı veren tespitin kimliği (tablo numarası
    // panelde `preciousObjectText` ile çözülür — burada numara üretilmez).
    const index = list.indexOf(lowest.det);
    const objectType = String(lowest.det.type || "metal").toLowerCase();
    const spreadPercent = Math.round(spread * 100);
    const zRaw = lowest.det.peakZ;
    const z = zRaw === null || zRaw === undefined || zRaw === "" ? null : Number(zRaw);
    const strongMagnetic = z !== null && Number.isFinite(z) && z >= MAGNETIC_CONTRADICTION_Z;
    if (spread <= SPREAD_SHARP) {
      if (strongMagnetic) {
        return {
          level: "uncertain",
          text: "çelişki",
          spread,
          spreadPercent,
          index,
          objectType,
          why: `${spreadText} (≤ %${pct(SPREAD_SHARP)}) ama tepe z=${fmt(z)} güçlü — değerli metalle çelişir (altın manyetik değildir)`,
        };
      }
      return {
        level: "high",
        text: "yüksek",
        spread,
        spreadPercent,
        index,
        objectType,
        why: `${spreadText} (≤ %${pct(SPREAD_SHARP)}) — yayılım düşük, değerli metal olasılığı yüksek`,
      };
    }
    if (spread >= SPREAD_OXIDIZED) {
      return {
        level: "low",
        text: "düşük",
        spread,
        spreadPercent,
        index,
        objectType,
        why: `${spreadText} (≥ %${pct(SPREAD_OXIDIZED)}) — yayılım geniş, oksitlenmiş taban metal okunur`,
      };
    }
    return {
      level: "uncertain",
      text: "belirsiz",
      spread,
      spreadPercent,
      index,
      objectType,
      why: `${spreadText} — eşikler arasında (%${pct(SPREAD_SHARP)}–%${pct(SPREAD_OXIDIZED)}), olasılık yazılmadı`,
    };
  }

  // Yayılım ölçülmediyse tek kanıt motorun kendi `core_halo` sınıfıdır.
  const enginePick = metals.find((det) => det.metalClass === METAL_CLASS.PRECIOUS) || null;
  if (enginePick) {
    return {
      level: "high",
      text: "yüksek",
      spread: null,
      spreadPercent: null,
      index: list.indexOf(enginePick),
      objectType: String(enginePick.type || "metal").toLowerCase(),
      why: "motor kanıtı: çekirdek + hale (core_halo) → değerli metal olasılığı (yayılım ölçülmedi)",
    };
  }
  return {
    level: "unmeasured",
    text: "ölçülmedi",
    spread: null,
    spreadPercent: null,
    index: null,
    objectType: null,
    why: "metal yayılımı ölçülmedi — olasılık yazılmadı",
  };
}

/**
 * HANGİ OBJE + HANGİ ORAN — "Değerli" hücresinin kısa künyesi.
 *
 * Tablo numarası PANELİN kendi numaralandırmasından okunur (`rows`: satırlar
 * `index` ve varsa `number` taşır; CANLI liste güç/ölçü sırasına göre
 * numaralar, kayıt tablosu tespit sırasına göre). Burada ikinci bir sıralama
 * ya da numara kuralı YOKTUR: satır bulunamazsa tespit indeksinin bir fazlası
 * yazılır (tablonun numarası budur). Oran, ölçülen yayılımın yüzdesidir;
 * yayılım ölçülmediyse oran YAZILMAZ (uydurma yüzde yok).
 *
 * @param {{index?:number|null, objectType?:string|null, spreadPercent?:number|null}|null} precious
 * @param {{rows?:Array<{index?:number, number?:string|number}>}} [options]
 * @returns {string} ör. "#3 metal · hale/çekirdek %30"; obje yoksa boş dize
 */
export function preciousObjectText(precious = null, { rows = [] } = {}) {
  const index = Number(precious?.index);
  if (precious?.index === null || precious?.index === undefined || !Number.isInteger(index)) return "";
  const list = Array.isArray(rows) ? rows : [];
  const position = list.findIndex((row) => row && Number(row.index) === index);
  const number = position >= 0
    ? (list[position].number ?? position + 1)
    : index + 1;
  const type = String(precious.objectType || "metal").toLowerCase();
  const spreadPercent = Number(precious.spreadPercent);
  const ratio = precious.spreadPercent === null || precious.spreadPercent === undefined
    || !Number.isFinite(spreadPercent)
    ? ""
    : ` · hale/çekirdek %${Math.round(spreadPercent)}`;
  return `#${number} ${type}${ratio}`;
}

/** Satır/künye metni (ikinci bir sözcük listesi yazma). */
export function metalSignatureText(signature) {
  if (!signature) return "";
  return `${signature.label} — ${signature.why}`;
}
