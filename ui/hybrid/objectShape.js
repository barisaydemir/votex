/**
 * objectShape.js — ÖLÇÜLEN ayak izinden obje TÜRÜ (saf, testli).
 *
 * Neden: HİBRİT sahnesi her tespiti düz kutu çiziyordu; operatör "bu mezar mı,
 * sandık mı, tünel mi?" sorusunu şekilden okuyamıyordu. İnsan mezarı ve gömü
 * eşyalarının ölçüleri tarihî olarak DAR BANTLARDADIR (tek gömü ~2 × 0.7 m,
 * sandık ~1 × 0.5 m, küp ~0.7 m çap, oda-mezar birkaç metre) — tür bu ölçü
 * bantlarından çıkarılır, uydurma şekil tahmininden değil.
 *
 * Değişmezler:
 *   1. Tür YALNIZ ölçülen ayak izinden çıkar; ölçü yoksa tür de yoktur
 *      ("belirsiz" — uydurma mezar denmez).
 *   2. Ölçü asla banda uydurmak için ESNETİLMEZ: bant dışıysa `inBand:false`
 *      ve gerekçe yazılır, geometri ölçülen kalır.
 *   3. Tünel/metal türü kaynaktan gelir (z-skor uzama sınıfı / metal tespiti);
 *      ölçü bandı onu EZMEZ, yalnız doğrular.
 */

/** Bantlar (metre). Tek kaynak — panel metni ve 3B gövde buradan okur. */
export const SHAPE_BANDS = {
  grave: { longMin: 1.6, longMax: 2.4, shortMin: 0.45, shortMax: 1.05, label: "mezar" },
  chest: { longMin: 0.7, longMax: 1.5, shortMin: 0.35, shortMax: 0.9, label: "sandık" },
  jar: { sizeMin: 0.45, sizeMax: 0.95, maxAspect: 1.6, label: "küp" },
  tombRoom: { minBoth: 2.5, label: "oda-mezar" },
  tunnel: { minAspect: 2.5, minLength: 4, label: "tünel" },
};

/** Sahne/panel sözcükleri (ikinci bir sözlük yazma). */
export const SHAPE_LABELS = {
  grave: SHAPE_BANDS.grave.label,
  chest: SHAPE_BANDS.chest.label,
  jar: SHAPE_BANDS.jar.label,
  tombRoom: SHAPE_BANDS.tombRoom.label,
  tunnel: SHAPE_BANDS.tunnel.label,
  metal: "metal",
  region: "anomali alanı",
  unknown: "belirsiz",
};

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const fmt = (value) => String(Math.round(Number(value) * 10) / 10);

/** Uzun/kısa kenar (ölçü yoksa null). */
function sides(widthM, lengthM) {
  const w = num(widthM);
  const l = num(lengthM);
  if (w === null || l === null) return null;
  return { long: Math.max(w, l), short: Math.min(w, l), widthM: w, lengthM: l };
}

function bandText(band) {
  if (band.longMin !== undefined) {
    return `${fmt(band.longMin)}–${fmt(band.longMax)} × ${fmt(band.shortMin)}–${fmt(band.shortMax)} m`;
  }
  if (band.sizeMin !== undefined) return `${fmt(band.sizeMin)}–${fmt(band.sizeMax)} m (oran < ${band.maxAspect})`;
  if (band.minBoth !== undefined) return `iki kenar ≥ ${fmt(band.minBoth)} m`;
  return `oran ≥ ${band.minAspect} · boy ≥ ${fmt(band.minLength)} m`;
}

/**
 * Ölçülen ayak izi + kaynak türü → obje türü ve GEREKÇE.
 *
 * @param {Object} input
 * @param {string} [input.type] — kaynak türü ("metal" · "tunnel" · "chamber" · "void")
 * @param {number} [input.widthM]
 * @param {number} [input.lengthM]
 * @param {boolean} [input.region] — anomali alanı (obje değil)
 * @returns {{shape:string, label:string, why:string, inBand:boolean,
 *   expected:string|null, measured:{widthM:number, lengthM:number}|null}}
 */
export function classifyObjectShape({ type = "", widthM = null, lengthM = null, region = false } = {}) {
  const s = sides(widthM, lengthM);
  const kind = String(type ?? "").toLowerCase();
  const measured = s ? { widthM: s.widthM, lengthM: s.lengthM } : null;
  const base = (shape, why, { inBand = false, expected = null } = {}) => ({
    shape,
    label: SHAPE_LABELS[shape],
    why,
    inBand,
    expected,
    measured,
  });

  if (region) {
    return base(
      "region",
      `ölçülen yayılım ${s ? `${fmt(s.widthM)} × ${fmt(s.lengthM)} m` : "okunamadı"} — obje değil anomali alanı`,
    );
  }

  if (!s) {
    return base("unknown", "ayak izi ölçülmedi — tür uydurulmadı");
  }

  const aspect = s.long / s.short;
  const sizeText = `${fmt(s.widthM)} × ${fmt(s.lengthM)} m`;

  // Boşluk: alanın DÜŞÜK olduğu yerdir (negatif z kümesi), bir obje türü değil.
  // Ölçü bantları burada aranmaz — arandığında 1,3 × 0,6 m'lik bir boşluk
  // "sandık", 2,1 × 0,7 m'lik "mezar" diye yazılıyor ve mavi gövde sandık/mezar
  // biçiminde çiziliyordu (ölçüldü: `classifyObjectShape({type:"void"…})`).
  if (kind === "void") {
    return base(
      "unknown",
      `boşluk: ölçülen ayak izi ${sizeText} — obje türü iddia edilmez (boşluk alanın düşük olduğu yerdir)`,
    );
  }

  // Metal: kimlik kaynaktan; değerli/taban ayrımı `metalSignature`te.
  if (kind === "metal") {
    if (aspect >= SHAPE_BANDS.tunnel.minAspect && s.long >= SHAPE_BANDS.tunnel.minLength) {
      return base("metal", `metal tespiti · yayılım ${sizeText} (uzun eksende ince şerit)`, {
        inBand: true,
      });
    }
    return base("metal", `metal tespiti · ayak izi ${sizeText}`, { inBand: true });
  }

  // Tünel: kaynak türü ya da ölçünün kendisi (uzun, ince) söyler.
  if (kind === "tunnel") {
    const inBand = aspect >= SHAPE_BANDS.tunnel.minAspect && s.long >= SHAPE_BANDS.tunnel.minLength;
    return base(
      "tunnel",
      inBand
        ? `tünel ölçüsünde ${sizeText} (oran ${fmt(aspect)})`
        : `tünel tespiti ama ölçü bandı dışı: ${sizeText} (beklenen ${bandText(SHAPE_BANDS.tunnel)})`,
      { inBand, expected: bandText(SHAPE_BANDS.tunnel) },
    );
  }

  // Oda-mezar: iki kenar da büyük.
  if (s.short >= SHAPE_BANDS.tombRoom.minBoth) {
    return base("tombRoom", `oda-mezar ölçüsünde ${sizeText}`, { inBand: true });
  }

  // Mezar: uzun 1.6–2.4, kısa 0.45–1.05.
  const g = SHAPE_BANDS.grave;
  if (s.long >= g.longMin && s.long <= g.longMax && s.short >= g.shortMin && s.short <= g.shortMax) {
    return base("grave", `mezar ölçüsünde ${sizeText}`, { inBand: true, expected: bandText(g) });
  }

  // Küp: iki eksende de küçük ve kareye yakın (pithos/küp gövdesi).
  const j = SHAPE_BANDS.jar;
  if (
    s.long <= j.sizeMax &&
    s.short >= j.sizeMin &&
    aspect <= j.maxAspect
  ) {
    return base("jar", `küp ölçüsünde ${sizeText} (oran ${fmt(aspect)})`, {
      inBand: true,
      expected: bandText(j),
    });
  }

  // Sandık: mezar kadar uzun değil, küp kadar da kare değil.
  const c = SHAPE_BANDS.chest;
  if (s.long >= c.longMin && s.long <= c.longMax && s.short >= c.shortMin && s.short <= c.shortMax) {
    return base("chest", `sandık ölçüsünde ${sizeText}`, { inBand: true, expected: bandText(c) });
  }

  return base("unknown", `bilinen obje bant dışı: ${sizeText} — tür uydurulmadı`);
}

/** Satır/künye metni: "mezar ölçüsünde 2.1 × 0.7 m". */
export function shapeText(result) {
  if (!result) return SHAPE_LABELS.unknown;
  return result.why || SHAPE_LABELS[result.shape] || SHAPE_LABELS.unknown;
}
