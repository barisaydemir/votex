/**
 * directionIndicator.js — ÖLÇÜLEN istikametin 3B haritadaki göstergesi (saf + testli).
 *
 * Neden ayrı modül: iki ayrı harita istikamet gösterecek ve kural tek olmalı.
 *
 *   1. CSV VERİ 3B haritası (küre yön taraması): `findTargetDirection` iki ucu
 *      ölçer — TEPE (pozitif · metal) ve ÇUKUR (negatif · boşluk). Bu modül o
 *      sonucu ok çizimine çevirir; açı YENİDEN HESAPLANMAZ.
 *   2. CANLI haritalar (3B iğne + 2B ok): okun kaynağı artık **gerçek baş**
 *      ölçümüdür (`ui/live/heading.js`) — bu modül yalnız 2B okun düzlem
 *      bileşenini söyler (`facingPlaneVector`); açı YENİDEN HESAPLANMAZ.
 *      `#2/#3` konum/yerçekimi karışımı olduğu için açısı baş sayılmaz:
 *      kanıtsız ok çizilmez (bkz. `heading` kapıları).
 *
 * Dürüstlük kapıları (operatör kuralı: "veri zayıfsa istikamet yazma"):
 * - Küre tarafında karar `directionFinding`in kendi kanıt kapılarıdır (≥60 yön ·
 *   R² ≥ 0,50 · kontrast/gürültü ≥ 2×). Kanıt yoksa **ok çizilmez** ve sebep
 *   yazılır — burada ikinci bir eşik uydurulmaz.
 * - İki uçtan biri kanıtlıysa yalnız o çizilir (tersi yönde iddia üretilmez).
 * - Açı **prob çerçevesindedir**: kuzey iddiası yoktur, etiket bunu yazar.
 * - CANLI okun kanıtı `ui/live/heading.js`tedir (pusula alanı + yerçekimi
 *   referansı + tekrarlanabilirlik); burada ikinci bir kapı YOK.
 * - Ok UZUNLUĞU ölçüm değil GÖSTERİM uzunluğudur: yarıçap/çerçeve verisinden
 *   türetilir ve metinde metre iddiası yoktur (derinlik/mesafe çıkmaz).
 *
 * Çizim burada DEĞİL: geometri `ui/viewer/directionArrow.js`, yerleştirme
 * `csvOverlay` (küre) ve `liveScene` (canlı). Renk anahtarı da oradan çözülür
 * (`structureMeshes.ANOMALY_SIGN_COLORS`: pozitif kırmızı · negatif mavi).
 */

/** Etiketin sonundaki çerçeve uyarısı — tek kaynak. */
export const INDICATOR_FRAME_NOTE = "prob çerçevesi";

/** Hiçbir uç kanıtlı değilken yazılan başlık. */
export const INDICATOR_MISSING = "İstikamet göstergesi yok";

/** Küre okunun uzunluğu: çizilen bulutun yarıçapına oranı (gösterim uzunluğu). */
export const SPHERE_INDICATOR_LENGTH_SHARE = 0.9;

/**
 * Canlı iğnenin RENGİ — ölçüm işaretinin sarısı (3B'de `liveScene.MARK_COLOR`).
 *
 * Kutupluluk rengi DEĞİL: iğne "pozitif/negatif anomali" demez, ölçüm noktasıyla
 * aynı dili konuşur. 2B harita aynı iğneyi çizdiği için ton TEK kez burada
 * yazılır (iki harita iki sarı kullanmasın).
 */
export const PROBE_FACING_COLOR = 0xffd23f;
export const PROBE_FACING_COLOR_CSS = "#ffd23f";

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Açıyı tam sayıya yuvarla (metin satırıyla aynı okunurluk). */
function rounded(value) {
  const n = finite(value);
  return n === null ? null : Math.round(n);
}

/** Yatay/düşey açı metni: `327°/−42°` (işaret U+2212, metin satırıyla aynı). */
function bearingText(bearing) {
  const horizontal = rounded(bearing?.horizontalDeg);
  const vertical = rounded(bearing?.verticalDeg);
  if (horizontal === null) return null;
  if (vertical === null) return `${horizontal}°`;
  return `${horizontal}°/${vertical < 0 ? `−${Math.abs(vertical)}` : vertical}°`;
}

/**
 * Yön vektörünü çizim uzayına taşır (eksen başına ölçek) ve birimler.
 *
 * Normalizasyon eksen başına POZİTİF ölçektir; yön vektörü bu yüzden ölçekle
 * çarpılıp yeniden birimlenir. Ölçek yoksa/geçersizse vektör olduğu gibi döner —
 * uydurma ölçek yazılmaz.
 *
 * @param {number[]} direction — `[x,y,z]` birim vektör (veri uzayı)
 * @param {{x:number,y:number,z:number}|null} scale
 * @returns {number[]|null} `[x,y,z]` birim vektör (çizim uzayı)
 */
export function scaleDirection(direction, scale = null) {
  const list = Array.isArray(direction) ? direction.map(Number) : [];
  if (list.length !== 3 || !list.every((v) => Number.isFinite(v))) return null;
  const sx = finite(scale?.x);
  const sy = finite(scale?.y);
  const sz = finite(scale?.z);
  const useScale = sx !== null && sy !== null && sz !== null && sx > 0 && sy > 0 && sz > 0;
  const x = useScale ? list[0] * sx : list[0];
  const y = useScale ? list[1] * sy : list[1];
  const z = useScale ? list[2] * sz : list[2];
  const length = Math.hypot(x, y, z);
  if (!(length > 0)) return null;
  return [x / length, y / length, z / length];
}

/** Gösterim uzunluğu: referanstan türetilir; referans yoksa `null` (uydurma yok). */
function displayLength(referenceM, share) {
  const n = finite(referenceM);
  if (n === null || n <= 0) return null;
  return Number((n * share).toFixed(3));
}

/**
 * KÜRE taraması istikametleri → 3B harita okları.
 *
 * @param {object|null} result — `findTargetDirection` çıktısı
 * @param {{scale?:{x:number,y:number,z:number}|null, referenceM?:number|null}} [options]
 *   `scale`: veri uzayı → çizim uzayı eksen ölçekleri (CSV overlay normalizasyonu).
 *   `referenceM`: çizilen bulutun yarıçapı (m) — ok uzunluğu bundan türer.
 * @returns {{ok:boolean, reason:string|null, indicators:Array<{
 *   kind:"metal"|"void", colorKey:"positive"|"negative", direction:number[],
 *   label:string, lengthM:number|null}>, note:string}}
 */
export function sphereDirectionIndicators(result, options = {}) {
  const scale = options && typeof options === "object" ? options.scale : null;
  const referenceM = options && typeof options === "object" ? options.referenceM : null;
  const lengthM = displayLength(referenceM, SPHERE_INDICATOR_LENGTH_SHARE);
  const indicators = [];

  const metalDir = scaleDirection(result?.direction, scale);
  const metalText = bearingText(result?.bearing);
  if (result?.ok === true && metalDir && metalText) {
    indicators.push({
      kind: "metal",
      colorKey: "positive",
      direction: metalDir,
      label: `metal ${metalText} · ${INDICATOR_FRAME_NOTE}`,
      lengthM,
    });
  }

  const voidEnd = result?.voidDirection;
  const voidDir = scaleDirection(voidEnd?.direction, scale);
  const voidText = bearingText(voidEnd?.bearing);
  if (voidEnd?.ok === true && voidDir && voidText) {
    indicators.push({
      kind: "void",
      colorKey: "negative",
      direction: voidDir,
      label: `boşluk ${voidText} · ${INDICATOR_FRAME_NOTE}`,
      lengthM,
    });
  }

  if (indicators.length === 0) {
    const reason = String(result?.reason || "istikamet ölçülmedi");
    return { ok: false, reason, indicators, note: `${INDICATOR_MISSING} — ${reason}` };
  }
  const parts = indicators.map((item) => item.label.replace(` · ${INDICATOR_FRAME_NOTE}`, ""));
  return {
    ok: true,
    reason: null,
    indicators,
    note: `${parts.join(" · ")} (${INDICATOR_FRAME_NOTE})`,
  };
}

/**
 * İğnenin HARİTA DÜZLEMİ bileşeni (2B harita için).
 *
 * İğnenin yönü veri uzayında `[x, 0, y]`dir: orta bileşen yükseklik değil
 * SIFIRdır, düzlem `x`/`y` çiftidir. Düzlemde payı kalmayan (tam dikey) bir
 * istikamet 2B haritada GÖSTERİLEMEZ — o durumda ok çizilmez ve sebep yazılır.
 * Açı burada HESAPLANMAZ: `deg`/`label` kararı veren modülden gelir
 * (`ui/live/heading`).
 *
 * @param {{ok:boolean, reason?:string|null, direction?:number[]|null,
 *   deg?:number|null, label?:string|null}} facing — karar TEK yerde
 *   (`headingIndicator`); 3B iğne ile 2B ok aynı `ok` bayrağını okur
 * @returns {{ok:boolean, reason:string|null, ux:number, uy:number,
 *   deg:number|null, label:string|null}}
 */
export function facingPlaneVector(facing) {
  const fail = (reason) => ({
    ok: false,
    reason,
    ux: 0,
    uy: 0,
    deg: null,
    label: null,
  });
  if (!facing || facing.ok !== true) {
    return fail(String(facing?.reason || "ölçüm yok"));
  }
  const dir = Array.isArray(facing.direction) ? facing.direction.map(Number) : [];
  if (dir.length !== 3 || !dir.every((value) => Number.isFinite(value))) {
    return fail("iğnenin yönü okunamadı");
  }
  const ux = dir[0];
  const uy = dir[2];
  const planar = Math.hypot(ux, uy);
  if (!(planar > 0)) return fail("istikamet harita düzlemine dik (2B'de gösterilemez)");
  return {
    ok: true,
    reason: null,
    ux: ux / planar,
    uy: uy / planar,
    deg: Number.isFinite(Number(facing.deg)) ? Number(facing.deg) : null,
    label: facing.label ? String(facing.label) : null,
  };
}
