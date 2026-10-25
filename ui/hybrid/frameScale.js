/**
 * frameScale.js — HİBRİT metraj çerçevesi (EN × BOY, metre). Saf, DOM'suz, testli.
 *
 * Neden: HİBRİT yapı ölçüsü tek bir KARE havuz boyutundan türetiliyordu
 * (`csv-pool-size`, 30 m). Füzyon hücreleri gerçek kaynak sınırlarını taşısa da
 * metraj `poolSizeM` ile çarpıldığı için dikdörtgen bir saha (ör. 44 × 22 m)
 * yanlış ölçülüyordu. Operatörün girdiği en/boy, ölçünün iki eksenini AYRI
 * metre değerleriyle kurar.
 *
 * Sözleşme:
 *   - En/boy boşsa önce metre kanıtlı VERİ sınırları, veri yoksa havuz boyutu
 *     (kare) kullanılır. Havuz bir gösterim küpüdür (10–100 m) ve otomatik ayar
 *     büyük ham yayılımda onu 100 m'ye kırpıyordu; çerçeveyi ondan kurmak 6 m'lik
 *     bir taramayı dev bir sahaya oturtuyordu.
 *   - Değer aralığı `FRAME_MIN_M`..`FRAME_MAX_M`; sınır dışı kırpılır ve
 *     kırpıldığı söylenir (sessizce başka bir ölçek uygulanmaz).
 *   - "Veriden" önerisi YALNIZ veri aralığı metre olarak makulken yapılır;
 *     piksel birimli veride sayı uydurulmaz, sebebi söylenir.
 *   - DERİNLİK ekseni (`resolveHybridDepth`) en/boy çerçevesinden BAĞIMSIZDIR
 *     ama havuz boyutundan da bağımsızdır: varsayılan `DEFAULT_DEPTH_M` (10 m),
 *     yalnız ölçülen en derin obje/ipucu onu aşarsa uzar.
 */

/**
 * Çerçeve verilmediğinde kullanılan kare kenar (m) — TEK kaynak.
 *
 * CANLI 3D canlı yolu, oynatma planı ve çerçeve notları bu sayıyı varsayılan
 * olarak okur; her modülde ayrı "30" yazmak birini değiştirenin ötekini
 * unutması demekti.
 */
export const FRAME_FALLBACK_M = 30;

/** Kabul edilen en küçük/kurallı çerçeve kenarı (m). */
export const FRAME_MIN_M = 1;
/** Metre olarak hâlâ makul sayılan en büyük kenar (m) — üstü piksel/birim şüphesi. */
export const FRAME_MAX_M = 500;

/** Kayıt çerçevesinin kenar payı (m): en dış ölçüm tam sınıra düşmesin. */
export const FRAME_FIT_MARGIN_M = 0.1;

/**
 * HİBRİT derinlik ekseninin VARSAYILANI (m).
 *
 * Neden ayrı bir sabit: derinlik ekseni eskiden CSV havuz boyutundan
 * (`csv-pool-size`, 10–100 m) okunuyordu; otomatik ayar havuzu veri
 * yayılımıyla ×1.25 büyüttüğü için 10 m'lik bir metraj çerçevesi 100 m derin
 * bir kuyu gibi görünüyordu. Derinlik artık ölçülen veriye göre kurulur ve
 * boşta bu değeri kullanır.
 */
export const DEFAULT_DEPTH_M = 10;
/** Kabul edilen en büyük derinlik ekseni (m) — üstü ölçü/birim şüphesi. */
export const DEPTH_MAX_M = 500;
/** Derinlik ekseninin okunur değere yuvarlanma adımı (m). */
export const DEPTH_ROUND_STEP_M = 5;

/**
 * Çerçeve biçimlerini TEK kurala indirge: sayı = kare kenar, nesne = en/boy.
 *
 * Modüller (gridRender, sceneScale, targetMarks, unifiedAnalysis) yüzey ve cetvel
 * geometrisini bundan kurar — paralel bir "kare mi dikdörtgen mi" kuralı yazma.
 *
 * @param {number|{widthM?:number, lengthM?:number, sizeM?:number}} frameLike
 * @param {{fallbackM?:number}} [options]
 * @returns {{widthM:number, lengthM:number, square:boolean}}
 */
export function normaliseFrame(frameLike, { fallbackM = FRAME_FALLBACK_M } = {}) {
  const fallback = Number.isFinite(Number(fallbackM)) && Number(fallbackM) > 0
    ? Number(fallbackM)
    : FRAME_FALLBACK_M;
  const pick = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  if (typeof frameLike === "number" || typeof frameLike === "string") {
    const size = pick(frameLike) ?? fallback;
    return { widthM: size, lengthM: size, square: true };
  }
  const widthM = pick(frameLike?.widthM) ?? pick(frameLike?.sizeM) ?? fallback;
  const lengthM = pick(frameLike?.lengthM) ?? pick(frameLike?.sizeM) ?? widthM;
  return { widthM, lengthM, square: Math.abs(widthM - lengthM) < 1e-6 };
}

/**
 * Ölçeklerin "×1" (harita ölçüsü ≈ çerçeve) sayıldığı tolerans.
 *
 * TEK kaynak: ELIC yapı/yüzey notu (`elicStructures.js`) ve sahne içi yüzey
 * künyesi (`sceneScale.js`) "ölçek ×1" iddiasını bu eşikle verir — iki yerde
 * ayrı tolerans yazmak bir metinde ×1, öbüründe ×1.004 gibi tutarsız okuma
 * üretirdi.
 */
export const SCALE_UNITY_TOLERANCE = 0.005;

function positiveOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Kaynak plan ölçüsünden metraj çerçevesine EKSEN BAŞINA ölçek.
 *
 * Ölçü ya da çerçeve okunamıyorsa `null` döner — varsayılan çerçeve
 * UYDURULMAZ (yoksa "×1" gibi sahte bir okuma çıkardı).
 *
 * @param {{widthM?:number, lengthM?:number}|null} extent — kaynak plan ölçüsü
 * @param {number|{widthM?:number, lengthM?:number, sizeM?:number}|null} frameLike — metraj çerçevesi
 * @returns {{scaleX:number, scaleZ:number}|null}
 */
export function scaleToFrame(extent, frameLike) {
  const extW = positiveOrNull(extent?.widthM);
  const extL = positiveOrNull(extent?.lengthM);
  const frameW = typeof frameLike === "object" && frameLike !== null
    ? positiveOrNull(frameLike.widthM ?? frameLike.sizeM)
    : positiveOrNull(frameLike);
  const frameL = typeof frameLike === "object" && frameLike !== null
    ? positiveOrNull(frameLike.lengthM ?? frameLike.sizeM ?? frameLike.widthM)
    : positiveOrNull(frameLike);
  if (extW === null || extL === null || frameW === null || frameL === null) return null;
  return { scaleX: frameW / extW, scaleZ: frameL / extL };
}

/** İki eksenin ölçeği de ×1 mi (tolerans içinde) — "ölçülen metre" iddiasının kapısı. */
export function isUnityScale(scaleX, scaleZ, tolerance = SCALE_UNITY_TOLERANCE) {
  const tol = Number.isFinite(Number(tolerance)) && Number(tolerance) >= 0
    ? Number(tolerance)
    : SCALE_UNITY_TOLERANCE;
  const sx = Number(scaleX);
  const sz = Number(scaleZ);
  if (!Number.isFinite(sx) || !Number.isFinite(sz)) return false;
  return Math.abs(sx - 1) < tol && Math.abs(sz - 1) < tol;
}

/**
 * Sınır kutusunun EN × BOY açıklığı (kaynak birimi) — ölçek karşılaştırması için.
 *
 * Geçersiz/kapalı kutuda `null` döner (uydurma açıklık yok).
 *
 * @param {{xMin?:number,xMax?:number,yMin?:number,yMax?:number}|null} bounds
 * @returns {{widthM:number, lengthM:number}|null}
 */
export function boundsSpan(bounds) {
  const xMin = Number(bounds?.xMin);
  const xMax = Number(bounds?.xMax);
  const yMin = Number(bounds?.yMin);
  const yMax = Number(bounds?.yMax);
  const widthM = xMax - xMin;
  const lengthM = yMax - yMin;
  if (!Number.isFinite(widthM) || !Number.isFinite(lengthM) || widthM <= 0 || lengthM <= 0) return null;
  return { widthM, lengthM };
}

/** Ham girdiyi metre değerine çevir (boş/geçersiz → null). */
export function parseFrameMetres(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const n = Number(String(raw).replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * Operatör girdisi + VERİ sınırları + havuz boyutundan metraj çerçevesini kur.
 *
 * Sıra (eksen başına): operatör girdisi → veri yayılımı → havuz boyutu.
 *
 * Neden veri önce geliyor: havuz (`csv-pool-size`) bir GÖSTERİM küpüdür
 * (10–100 m) ve otomatik ayar büyük ham yayılımda onu hep 100 m'ye kırpıyordu;
 * boş bırakılan çerçeve yüzünden 6 m'lik bir tarama 100 m'lik saha gibi
 * ölçülüyordu. Veri sınırları ÖLÇÜLMÜŞ metre ise (birim sözleşmesi geçmişse)
 * çerçeve onlardan kurulur; havuz yalnız veri de yoksa devreye girer.
 *
 * Veri sınırları KIRPILMAZ: 600 m'lik gerçek bir saha da olabilir. Kırpma
 * yalnız operatör girdisine uygulanır (yazım hatasına karşı).
 *
 * @param {{widthRaw?:any, lengthRaw?:any, poolSizeM?:number,
 *          bounds?:{xMin?:number,xMax?:number,yMin?:number,yMax?:number}|null}} [input]
 * @returns {{widthM:number, lengthM:number, square:boolean,
 *            source:"pool"|"operator"|"mixed"|"data",
 *            fallbackSource:"pool"|"data",
 *            clamped:({axis:"en"|"boy", from:number, to:number}|null)}}
 */
export function resolveHybridFrame({ widthRaw = null, lengthRaw = null, poolSizeM = 30, bounds = null } = {}) {
  const pool = Number(poolSizeM);
  const fallback = Number.isFinite(pool) && pool > 0 ? pool : 30;
  const askedW = parseFrameMetres(widthRaw);
  const askedL = parseFrameMetres(lengthRaw);
  const span = boundsSpan(bounds);
  const round1 = (v) => Math.round(v * 10) / 10;
  const dataW = span ? round1(span.widthM) : null;
  const dataL = span ? round1(span.lengthM) : null;

  let clamped = null;
  const clampAxis = (value, axis) => {
    if (value === null) return null;
    if (value < FRAME_MIN_M) {
      if (!clamped) clamped = { axis, from: value, to: FRAME_MIN_M };
      return FRAME_MIN_M;
    }
    if (value > FRAME_MAX_M) {
      if (!clamped) clamped = { axis, from: value, to: FRAME_MAX_M };
      return FRAME_MAX_M;
    }
    return value;
  };

  const widthM = clampAxis(askedW, "en") ?? dataW ?? fallback;
  const lengthM = clampAxis(askedL, "boy") ?? dataL ?? fallback;
  const usedData = (askedW === null && dataW !== null) || (askedL === null && dataL !== null);
  const source = askedW !== null && askedL !== null
    ? "operator"
    : askedW === null && askedL === null
      ? (usedData ? "data" : "pool")
      : "mixed";
  return {
    widthM,
    lengthM,
    square: Math.abs(widthM - lengthM) < 1e-6,
    source,
    fallbackSource: usedData ? "data" : "pool",
    clamped,
  };
}

/**
 * Veri sınırlarından en/boy önerisi.
 *
 * Kaynak sınırlar (`bounds`) CSV'nin kendi birimindedir; ELIC/küre CSV'lerinde
 * metreye ölçeklenmiş, bazı dışa aktarımlarda piksel olabilir. Piksel birimli
 * veride "en/boy = 3200 m" yazmak uydurma olurdu: bu yüzden aralık
 * `FRAME_MAX_M` üstündeyse öneri YAPILMAZ, sebep söylenir.
 *
 * @param {{xMin?:number,xMax?:number,yMin?:number,yMax?:number}|null} bounds
 * @param {{poolSizeM?:number}} [options]
 * @returns {{ok:boolean, widthM:number|null, lengthM:number|null, note:string}}
 */
export function suggestFrameFromBounds(bounds, { poolSizeM = 30 } = {}) {
  const pool = Number(poolSizeM);
  const spanX = Math.abs(Number(bounds?.xMax) - Number(bounds?.xMin));
  const spanY = Math.abs(Number(bounds?.yMax) - Number(bounds?.yMin));
  if (!Number.isFinite(spanX) || !Number.isFinite(spanY) || spanX <= 0 || spanY <= 0) {
    return { ok: false, widthM: null, lengthM: null, note: "Veri çerçevesi yok — en/boy'u elle girin." };
  }
  const round = (v) => Math.round(v * 10) / 10;
  if (spanX > FRAME_MAX_M || spanY > FRAME_MAX_M) {
    return {
      ok: false,
      widthM: null,
      lengthM: null,
      note: `Veri aralığı ${round(spanX)} × ${round(spanY)} — metre birimi değil (piksel olabilir); en/boy'u elle girin.`,
    };
  }
  return {
    ok: true,
    widthM: round(spanX),
    lengthM: round(spanY),
    note: `Veriden: ${round(spanX)} × ${round(spanY)} m (havuz ${Number.isFinite(pool) ? round(pool) : 30} m)`,
  };
}

/**
 * CANLI pencerenin yuvarlama adımı (m): 1 cm.
 *
 * Sınırlar cihazdan 0,1 m'lik adımlarla büyüdüğü için pencere zaten her yeni uç
 * noktada büyür; 1 cm yuvarlama yalnız kayan nokta gürültüsünün pencereyi
 * kendiliğinden oynatmasını engeller (uydurma bir ölçü eklemez).
 */
const LIVE_FRAME_ROUND_M = 0.01;

/**
 * CANLI akış penceresi: ÖLÇÜLEN nokta sınırlarına TAM oturan çerçeve.
 *
 * Neden ayrı bir karar: HİBRİT'te çerçeve operatörün girdisidir (tahmin),
 * oynatma ise kaydın sınırlarına BÜYÜR. CANLI akışta veri doğrudan cihazdan
 * geldiği için ölçü gerçektir — operatörün tahmini EN/BOY kullanılmaz, pencere
 * noktaların kendi sınırından kurulur. Bu kural YALNIZ canlı yol içindir;
 * görüntü/CSV (HİBRİT) ve oynatma çerçevesi değişmez.
 *
 * Pencere BASAMAKLI DEĞİLDİR: `açıklık + FRAME_FIT_MARGIN_M` (1 cm'e yuvarlanır).
 * Basamaklar (1 · 1,5 · 2 · 3 · 5 · 7 · 10 · 15 …) 12,3 × 14,6 m'lik bir taramayı
 * 15 × 15 m pencereye oturtuyordu — yani harita her turda pencereyi ~%20 boş
 * bırakıyor, doluluk oranı taramanın neresinde olduğuna göre değişiyordu. Büyüme
 * sıçramasını artık KADRAJ taşımıyor (`liveSurface.startFramingGlide` yumuşak
 * uçuş), bu yüzden pencere her turda büyüyebilir.
 *
 * @param {{xMin?:number,xMax?:number,yMin?:number,yMax?:number}|null} bounds
 * @returns {{frame:{widthM:number,lengthM:number,square:boolean}|null,
 *   span:{widthM:number,lengthM:number}|null, reason:string}}
 */
export function liveFrameFromBounds(bounds) {
  const xMin = Number(bounds?.xMin);
  const xMax = Number(bounds?.xMax);
  const yMin = Number(bounds?.yMin);
  const yMax = Number(bounds?.yMax);
  if (![xMin, xMax, yMin, yMax].every(Number.isFinite)) {
    return { frame: null, span: null, reason: "ölçüm sınırı yok" };
  }
  // Tek noktada açıklık 0'dır: pencere en küçük kenara oturur (uydurma ölçü
  // yazılmaz, yalnız görüntü penceresi asgari boyuttadır).
  const span = {
    widthM: Math.max(0, xMax - xMin),
    lengthM: Math.max(0, yMax - yMin),
  };
  const fitFor = (value) => {
    const needed = value + FRAME_FIT_MARGIN_M;
    if (needed > FRAME_MAX_M) return null;
    const fitted = Math.max(FRAME_MIN_M, Math.round(needed / LIVE_FRAME_ROUND_M) * LIVE_FRAME_ROUND_M);
    return Number(fitted.toFixed(2));
  };
  const widthM = fitFor(span.widthM);
  const lengthM = fitFor(span.lengthM);
  if (widthM === null || lengthM === null) {
    return {
      frame: null,
      span,
      reason: `ölçülen aralık ${FRAME_MAX_M} m üstünde (birim şüphesi) — çerçeve veriden kurulmadı`,
    };
  }
  return {
    frame: { widthM, lengthM, square: Math.abs(widthM - lengthM) < 1e-6 },
    span,
    reason: "",
  };
}

/**
 * KAYIT (oynatma) çerçevesi: kaydın ÖLÇÜLEN sınırları çerçevede kalsın.
 *
 * Neden ayrı bir karar: canlı akışta çerçeve OPERATÖRÜN seçimidir (HİBRİT
 * metraj çerçevesi) ve bu fonksiyon onu DEĞİŞTİRMEZ; yalnız bir kaydı yeniden
 * oynatırken kayıt o çerçeveden büyükse çerçeve kaydın ölçüsüne BÜYÜTÜLÜR.
 * Ölçüldü (gerçek 12 kanallı kayıt, 3 280 nokta, 6 × 8 m çerçeve): 483 nokta
 * çerçeve dışında kalıyordu — kaydın bir kısmı 2B ızgarada ve 3B yüzeyde hiç
 * görünmüyordu.
 *
 * Kurallar:
 *  - Çerçeve yalnız BÜYÜR: operatörün çerçevesi kaydı kapsıyorsa dokunulmaz
 *    (küçültmek operatörün sahaya bakışını daraltırdı).
 *  - Kenar payı en az `FRAME_FIT_MARGIN_M` kadardır: veri tam sınıra düşerse
 *    kayan nokta yuvarlaması en dış noktayı "dışında" sayabilir.
 *  - Sınır `FRAME_MAX_M` üstündeyse (piksel birimli veri şüphesi) çerçeve
 *    KURULMAZ — metraj önerisindeki (`suggestFrameFromBounds`) kapının aynısı;
 *    sebep döner.
 *  - Sınır yok/bozuk/tek eksende sıfırsa o eksen operatör değerinde kalır
 *    (tek hatlı bir tarama ortalanır ve yine görünür).
 *
 * @param {number|{widthM?:number,lengthM?:number}} frameLike — operatör çerçevesi
 * @param {{xMin?:number,xMax?:number,yMin?:number,yMax?:number}|null} bounds
 * @param {{fallbackM?:number}} [options]
 * @returns {{frame:{widthM:number,lengthM:number,square:boolean}, fitted:boolean,
 *   widthFitted:boolean, lengthFitted:boolean, reason:string}}
 */
export function fitFrameToBounds(frameLike, bounds, { fallbackM = FRAME_FALLBACK_M } = {}) {
  const base = normaliseFrame(frameLike, { fallbackM });
  const widthM = Number(bounds?.xMax) - Number(bounds?.xMin);
  const lengthM = Number(bounds?.yMax) - Number(bounds?.yMin);
  const spanOf = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  const spanX = spanOf(Math.abs(widthM));
  const spanY = spanOf(Math.abs(lengthM));

  // Kenar noktası tam sınıra düşmesin: en az bir pay bırakılır.
  const cover = (span) => {
    const rounded = Math.ceil(span * 10 - 1e-9) / 10;
    return rounded - span < FRAME_FIT_MARGIN_M ? rounded + FRAME_FIT_MARGIN_M : rounded;
  };
  // Büyütme yönlü: yalnız sığmayan eksen değişir, sınır `FRAME_MAX_M`i aşarsa
  // o eksen operatör değerinde kalır (piksel şüphesi — sayı uydurulmaz).
  const grow = (span, current) => {
    if (span === null || span <= current) return { value: current, fitted: false };
    if (span > FRAME_MAX_M) return { value: current, fitted: false };
    return { value: Math.max(current, cover(span)), fitted: true };
  };

  const w = grow(spanX, base.widthM);
  const l = grow(spanY, base.lengthM);
  const fitted = w.fitted || l.fitted;
  const frame = {
    widthM: w.value,
    lengthM: l.value,
    square: Math.abs(w.value - l.value) < 1e-6,
  };
  // Kırpılan eksen varsa SEBEP her durumda yazılır (diğer eksen büyümüş olsa
  // da "tamamı sığdı" denmez).
  const tooBig = (spanX !== null && spanX > FRAME_MAX_M) || (spanY !== null && spanY > FRAME_MAX_M);
  return {
    frame,
    fitted,
    widthFitted: w.fitted,
    lengthFitted: l.fitted,
    reason: tooBig
      ? `veri aralığı ${FRAME_MAX_M} m üstünde (piksel birimi olabilir) — çerçeve bu eksende büyütülmedi`
      : "",
  };
}

/**
 * Kaynak sınırları (`bounds`) içindeki bir noktayı metraj çerçevesine taşı.
 *
 * Neden: füzyon hücreleri, yapı tespitleri ve cetvel çerçeve koordinatındadır
 * (merkez 0, en/boy metre). Bazı ara çıktılar (ör. çapraz doğrulama ipuçları)
 * KAYNAK metre uzayındadır (CSV sınırları). İkisini karıştırmak, çerçeve
 * kaynağın boyundan küçükken devasa/ışık dışı bir sahne üretir; bu yüzden
 * nokta füzyon sınırlarıyla normalize edilip çerçeveye YERLEŞTİRİLİR.
 *
 * Sınır geçersizse (kaynak zaten çerçeve uzayında) nokta olduğu gibi döner.
 *
 * @param {{xMin?:number,xMax?:number,yMin?:number,yMax?:number}|null} bounds
 * @param {number} x — kaynak uzayında x
 * @param {number} y — kaynak uzayında y
 * @param {number|{widthM?:number,lengthM?:number}} frameLike — metraj çerçevesi
 * @returns {{x:number, y:number, inside:boolean}|null} çerçeve koordinatı (sayı değilse null)
 */
export function framePointFromBounds(bounds, x, y, frameLike) {
  const nx = Number(x);
  const ny = Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  const xMin = Number(bounds?.xMin);
  const xMax = Number(bounds?.xMax);
  const yMin = Number(bounds?.yMin);
  const yMax = Number(bounds?.yMax);
  const spanX = xMax - xMin;
  const spanY = yMax - yMin;
  if (!Number.isFinite(spanX) || !Number.isFinite(spanY) || spanX <= 0 || spanY <= 0) {
    return { x: nx, y: ny, inside: true };
  }
  const frame = normaliseFrame(frameLike);
  const u = (nx - xMin) / spanX;
  const v = (ny - yMin) / spanY;
  return {
    x: (u - 0.5) * frame.widthM,
    y: (v - 0.5) * frame.lengthM,
    inside: u >= -0.02 && u <= 1.02 && v >= -0.02 && v <= 1.02,
  };
}

/** Metraj çerçevesinin panel satırı: "📐 Metraj 44 × 22 m · kaynak: operatör". */
export function frameNoteText(frame, { poolSizeM = 30 } = {}) {
  if (!frame || !Number.isFinite(Number(frame.widthM)) || !Number.isFinite(Number(frame.lengthM))) return "";
  const round = (v) => Math.round(Number(v) * 10) / 10;
  const sourceText = frame.source === "data"
    ? `veri (${round(frame.widthM)} × ${round(frame.lengthM)} m)`
    : frame.source === "pool"
      ? `havuz boyutu (${round(poolSizeM)} m)`
      : frame.source === "mixed"
        ? (frame.fallbackSource === "data"
          ? "operatör + veri (eksik eksen veriden)"
          : "operatör + havuz (eksik eksen havuzdan)")
        : "operatör";
  const parts = [`📐 Metraj ${round(frame.widthM)} × ${round(frame.lengthM)} m`, `kaynak: ${sourceText}`];
  if (frame.clamped) {
    parts.push(`${frame.clamped.axis === "en" ? "en" : "boy"} ${round(frame.clamped.from)} → ${round(frame.clamped.to)} m (sınır)`);
  }
  return parts.join(" · ");
}

// ── Derinlik ekseni ──

/**
 * Ölçülen EN DERİN obje (m, yüzeyden aşağı).
 *
 * Derinlik ekseni yalnız VERİDEN uzar; "derin görünsün" diye büyütülmez.
 * Yapı tespitlerinde derinlik `y = -derinlik`, ipuçlarında `depth` alanıdır;
 * ölçüsü olmayan (derinlik belirsiz → nötr y) tespit ihmal edilir çünkü
 * `depthKnown === false` olan bir değer iddia edilemez.
 *
 * @param {{structures?:Array, hints?:Array}} [input]
 * @returns {number|null} metre (ölçüm yoksa null)
 */
export function deepestDepthMeter({ structures = [], hints = [] } = {}) {
  let deepest = null;
  const consider = (v) => {
    const m = Number(v);
    if (!Number.isFinite(m) || m <= 0) return;
    deepest = deepest === null ? m : Math.max(deepest, m);
  };
  for (const s of Array.isArray(structures) ? structures : []) {
    if (s && s.depthKnown === false) continue;
    if (Number.isFinite(Number(s?.depth))) consider(Number(s.depth));
    else if (Number.isFinite(Number(s?.y))) consider(-Number(s.y));
  }
  for (const h of Array.isArray(hints) ? hints : []) {
    consider(h?.depth);
  }
  return deepest;
}

/**
 * Derinlik eksenini kur: varsayılan `DEFAULT_DEPTH_M`, veri onu aşarsa uzar.
 *
 * Kurallar:
 *   - Taban `DEFAULT_DEPTH_M` (10 m); daha sığ veri ekseni KÜÇÜLTMEZ (kısa
 *     kuyu izlenimi, 2 m'lik bir objenin altında zemin kaybolurdu).
 *   - Ölçülen en derin obje aşıyorsa `DEPTH_ROUND_STEP_M` katına YUKARI
 *     yuvarlanır (13.2 → 15 m) — cetvel tikleri okunur kalır.
 *   - Açık istek (`requestedM`, operatör/çağıran) tabanın yerine geçer; veri
 *     onu da aşarsa yine uzar (istek veriyi kırpmaz: obje eksenin dışında
 *     kalırsa 3B'de okunamaz).
 *   - `DEPTH_MAX_M` üstü kırpılır ve `clamped` ile söylenir.
 *
 * @param {{requestedM?:number|null, deepestM?:number|null}} [input]
 * @returns {{depthM:number, baseM:number, deepestM:number|null, extended:boolean, clamped:boolean}}
 */
export function resolveHybridDepth({ requestedM = null, deepestM = null } = {}) {
  const asked = Number(requestedM);
  const baseRaw = Number.isFinite(asked) && asked > 0 ? asked : DEFAULT_DEPTH_M;
  const baseM = Math.max(FRAME_MIN_M, Math.min(DEPTH_MAX_M, baseRaw));
  const deepest = Number(deepestM);
  const needsGrow = Number.isFinite(deepest) && deepest > baseM;
  const rounded = needsGrow
    ? Math.ceil(deepest / DEPTH_ROUND_STEP_M) * DEPTH_ROUND_STEP_M
    : baseM;
  const depthM = Math.min(DEPTH_MAX_M, rounded);
  return {
    depthM,
    baseM,
    deepestM: Number.isFinite(deepest) && deepest > 0 ? deepest : null,
    extended: depthM > baseM,
    clamped: rounded > DEPTH_MAX_M || baseRaw > DEPTH_MAX_M,
  };
}
