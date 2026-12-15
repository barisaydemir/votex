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
  // DİKEY YAPI (kuyu): ağız dar ve kareye yakın. Bant SINIRLARI UYDURULMAZ —
  // uygulamanın kendi ölçülerinden türetilir: en küçük adlandırılmış obje
  // (küp `sizeMin`) ile oda bandının alt sınırı (`tombRoom.minBoth`) arası;
  // karelik sınırı küpün oranıdır. Kuyunun DİKEY olduğunu ölçü belirlemez —
  // kanıtı `shaftGate` (ağız halkası + derinlik).
  shaft: { sizeMin: 0.45, sizeMax: 2.5, maxAspect: 1.6, label: "kuyu (dikey yapı)" },
  // DİKEY METAL (donatı/boru): metal imzası + kompakt ayak izi + ÖLÇÜLEN
  // derinlik. Bant SINIRLARI YENİ DEĞİL: kuyu ağzıyla aynı kompakt bant
  // (en küçük adlandırılmış obje ↔ oda alt sınırı, karelik = küp oranı).
  // Dikeyliği ölçü belirlemez; kanıtı `structureTiers` → `vertical` bayrağı
  // (metal + kompakt iz + `depthKnown`).
  column: { sizeMin: 0.45, sizeMax: 2.5, maxAspect: 1.6, label: "dikey metal" },
};

/** Sahne/panel sözcükleri (ikinci bir sözlük yazma). */
export const SHAPE_LABELS = {
  grave: SHAPE_BANDS.grave.label,
  chest: SHAPE_BANDS.chest.label,
  jar: SHAPE_BANDS.jar.label,
  tombRoom: SHAPE_BANDS.tombRoom.label,
  tunnel: SHAPE_BANDS.tunnel.label,
  shaft: SHAPE_BANDS.shaft.label,
  column: SHAPE_BANDS.column.label,
  // Bina bir ÖLÇÜ BANDI değildir: mod operatör beyanıdır (`structureMerge`
  // bina ayak izi modu). Bu yüzden `SHAPE_BANDS`te bina satırı YOKTUR.
  building: "bina",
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
 * Ölçülen en/boy → bant eşleşmesi (TEK tablo `SHAPE_BANDS`).
 *
 * Tünel/metal/küp öncesi sıra korunur: oda-mezar → mezar → küp → sandık.
 * Ayrı fonksiyon olmasının sebebi: birleşik boşluk da AYNI bant zincirini
 * okur (`classifyObjectShape` void dalı) — ikinci bir bant sırası yazılmasın.
 */
function bandMatch(s, aspect, sizeText) {
  // Oda-mezar: iki kenar da büyük.
  if (s.short >= SHAPE_BANDS.tombRoom.minBoth) {
    return { shape: "tombRoom", why: `oda-mezar ölçüsünde ${sizeText}`, inBand: true, expected: bandText(SHAPE_BANDS.tombRoom) };
  }
  // Mezar: uzun 1.6–2.4, kısa 0.45–1.05.
  const g = SHAPE_BANDS.grave;
  if (s.long >= g.longMin && s.long <= g.longMax && s.short >= g.shortMin && s.short <= g.shortMax) {
    return { shape: "grave", why: `mezar ölçüsünde ${sizeText}`, inBand: true, expected: bandText(g) };
  }
  // Küp: iki eksende de küçük ve kareye yakın (pithos/küp gövdesi).
  const j = SHAPE_BANDS.jar;
  if (s.long <= j.sizeMax && s.short >= j.sizeMin && aspect <= j.maxAspect) {
    return { shape: "jar", why: `küp ölçüsünde ${sizeText} (oran ${fmt(aspect)})`, inBand: true, expected: bandText(j) };
  }
  // Sandık: mezar kadar uzun değil, küp kadar da kare değil.
  const c = SHAPE_BANDS.chest;
  if (s.long >= c.longMin && s.long <= c.longMax && s.short >= c.shortMin && s.short <= c.shortMax) {
    return { shape: "chest", why: `sandık ölçüsünde ${sizeText}`, inBand: true, expected: bandText(c) };
  }
  return { shape: "unknown", why: `bilinen obje bant dışı: ${sizeText} — tür uydurulmadı`, inBand: false, expected: null };
}

/**
 * Ölçülen ayak izi + kaynak türü → obje türü ve GEREKÇE.
 *
 * @param {Object} input
 * @param {string} [input.type] — kaynak türü ("metal" · "tunnel" · "chamber" · "void")
 * @param {{merged?:boolean, recurrence?:number}} [input.evidence] — BİRLEŞME
 *   kanıtı (CANLI 3D `structureMerge`): yalnız boşluk dalında okunur. Tek
 *   boşluğa tür verme yasağı (0.4.339) durur; kanıt varsa bant AYNI tablodan
 *   aranır, gerekçe birleşmeyi söyler.
 * @param {number} [input.widthM]
 * @param {number} [input.lengthM]
 * @param {boolean} [input.region] — anomali alanı (obje değil)
 * @returns {{shape:string, label:string, why:string, inBand:boolean,
 *   expected:string|null, measured:{widthM:number, lengthM:number}|null}}
 */
export function classifyObjectShape({ type = "", widthM = null, lengthM = null, region = false, evidence = null, depthM = null, depthKnown = false, symmetric = false, symmetryMin = null, symmetryReliable = false } = {}) {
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

  // METAL bölgesi "anomali alanı" olarak bırakılmaz: büyük metal ayak izi
  // bina biçimine girer (aşağıdaki metal dalı). Diğer türlerde alan = anomali.
  if (region && kind !== "metal") {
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
    // BİRLEŞİK BOŞLUK: tekrar eden ölçü (aynı EN/BOY bandında ≥ 2 tespit) varsa
    // biçim AYNI bant tablosundan okunur — kanıt birleşmedir, uydurma değil.
    const recurrence = Number(evidence?.recurrence);
    if (evidence?.merged === true && Number.isFinite(recurrence) && recurrence >= 2) {
      const band = bandMatch(s, aspect, sizeText);
      if (band.shape === "unknown") {
        return base("unknown", `birleşik boşluk: tekrar eden birim ${sizeText} — ${band.why}`);
      }
      return base(
        band.shape,
        `birleşik boşluk: ${Math.floor(recurrence)} tespit aynı EN/BOY bandında · ${band.why}`,
        { inBand: band.inBand, expected: band.expected },
      );
    }
    return base(
      "unknown",
      `boşluk: ölçülen ayak izi ${sizeText} — obje türü iddia edilmez (boşluk alanın düşük olduğu yerdir)`,
    );
  }

  // MANYETİK İZ: yapı değil, doğrulanmamış düşük alan ayak izi. Ölçü
  // bantlarından mezar/sandık/oda biçimi ÇIKARILMAZ (uydurma tür olurdu).
  if (kind === "trace") {
    return base("unknown", `manyetik iz: ${sizeText} — yapı biçimi iddia edilmez`);
  }

  // Metal: kimlik kaynaktan; değerli/taban ayrımı `metalSignature`te.
  if (kind === "metal") {
    // BİNA GÖVDESİ: obje ölçeğini aşan (anomali alanı) VE ÖLÇÜLEN simetrisi
    // güvenilir olan metal ayak izi bina olarak çizilir. Simetri ölçülmeden
    // (veya güvenilmezse) bina iddiası kurulmaz — biçim kaynaktan gelir.
    // BİNA BİÇİMİ: büyük metal ayak izi (anomali alanı ya da iki kenarı da
    // oda bandını geçer, ≥ 2,5 m) küre/oktahedron değil SİMETRİK BİNA KÜTLESİ
    // olarak çizilir (operatör: "bina simetrik, tünel/boru gibi çizilmesin").
    // Simetri ölçüldüyse gerekçeye yazılır; GÜVENİLİR değilse (kaba ızgarada
    // 5 sütun altı) biçim ÇİZİM kararıdır — `shapeEvidence:"drawing"` bunu
    // satırda/raporda söyler, "ölçülen simetri" iddiası kurulmaz.
    const buildingScale = region === true || s.short >= SHAPE_BANDS.tombRoom.minBoth;
    if (buildingScale) {
      const measured = symmetryReliable === true && Number.isFinite(Number(symmetryMin));
      return {
        ...base(
          "building",
          measured
            ? `bina: simetrik metal ayak izi ${sizeText} (oran ${fmt(aspect)}) · ölçülen simetri ${Math.round(Number(symmetryMin) * 100)}%`
            : `bina: metal ayak izi ${sizeText} (oran ${fmt(aspect)}) · simetri ölçülemedi (ızgara kaba) — biçim çizim kararı`,
          { inBand: measured },
        ),
        shapeEvidence: measured ? "symmetry" : "drawing",
      };
    }
    if (aspect >= SHAPE_BANDS.tunnel.minAspect && s.long >= SHAPE_BANDS.tunnel.minLength) {
      return base("metal", `metal tespiti · yayılım ${sizeText} (uzun eksende ince şerit)`, {
        inBand: true,
      });
    }
    // DİKEY METAL: kompakt iz + ÖLÇÜLEN derinlik → yüzeyden derinliğe gövde.
    // İki ölçü de kaynaktan gelir; yeni eşik yok. Derinlik yoksa dikey iddia
    // kurulmaz (gövde boyu uydurulmaz) ve metal kutusu kalır.
    const cb = SHAPE_BANDS.column;
    const depth = num(depthM);
    const compact = s.short >= cb.sizeMin && s.long <= cb.sizeMax && aspect <= cb.maxAspect;
    if (compact && depthKnown === true && depth !== null) {
      return {
        ...base(
          "column",
          `dikey metal: kompakt ayak izi ${sizeText} (oran ${fmt(aspect)}) · model derinliği ${fmt(depth)} m — yüzeyden bu derinliğe dikey gövde (donatı/boru)`,
          { inBand: true, expected: `${fmt(cb.sizeMin)}–${fmt(cb.sizeMax)} m (oran ≤ ${cb.maxAspect})` },
        ),
        vertical: true,
      };
    }
    return base("metal", `metal tespiti · ayak izi ${sizeText}`, { inBand: true });
  }

  // DİKEY YAPI (kuyu): tür kaynaktan gelir (`structureTiers` → `shaftGate`),
  // ölçü bandı onu yalnız DOĞRULAR; band dışıysa tür EZİLMEZ, gerekçe yazılır.
  if (kind === "shaft") {
    const sb = SHAPE_BANDS.shaft;
    const inBand = s.short >= sb.sizeMin && s.long <= sb.sizeMax && aspect <= sb.maxAspect;
    return base(
      "shaft",
      inBand
        ? `dikey yapı: kuyu ağzı ${sizeText} (oran ${fmt(aspect)})`
        : `dikey yapı tespiti ama ağız bandı dışı: ${sizeText} (beklenen ${fmt(sb.sizeMin)}–${fmt(sb.sizeMax)} m · oran ≤ ${sb.maxAspect})`,
      { inBand, expected: `${fmt(sb.sizeMin)}–${fmt(sb.sizeMax)} m (oran ≤ ${sb.maxAspect})` },
    );
  }

  // DİKEY METAL: kaynak türü `metal`, biçim satırdan/sahneden gelir; bandı
  // doğrular, türü EZMEZ.
  if (kind === "column" || kind === "dikey") {
    const cb = SHAPE_BANDS.column;
    const inBand = s.short >= cb.sizeMin && s.long <= cb.sizeMax && aspect <= cb.maxAspect;
    return base(
      "column",
      inBand
        ? `dikey metal: kompakt ayak izi ${sizeText} (oran ${fmt(aspect)})`
        : `dikey metal tespiti ama ayak izi bandı dışı: ${sizeText} (beklenen ${fmt(cb.sizeMin)}–${fmt(cb.sizeMax)} m · oran ≤ ${cb.maxAspect})`,
      { inBand, expected: `${fmt(cb.sizeMin)}–${fmt(cb.sizeMax)} m (oran ≤ ${cb.maxAspect})` },
    );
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

  const band = bandMatch(s, aspect, sizeText);
  return base(band.shape, band.why, { inBand: band.inBand, expected: band.expected });
}

/** Satır/künye metni: "mezar ölçüsünde 2.1 × 0.7 m". */
export function shapeText(result) {
  if (!result) return SHAPE_LABELS.unknown;
  return result.why || SHAPE_LABELS[result.shape] || SHAPE_LABELS.unknown;
}
