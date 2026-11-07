/**
 * fieldBearing.js — K4 SAHA KERTERİZ ŞERİDİ kararı (saf, DOM'suz).
 *
 * Neden ayrı modül: saha modunda seçili tespitin "menzil + kerteriz" satırı
 * 3B'nin ÜSTÜNDE okunur ve yanında bir ok döner. Ölçümün kendisi burada
 * YAPILMAZ:
 *   - menzil/kerteriz metni tespitin `range`idir (`liveAnalysis.withTargetRange`
 *     → `hybrid/targetRange`; tek hesap yeri, ikinci `hypot`/`atan2` yok),
 *   - ok açısı AYNI `bearingDeg`dir; kamera açısı/ekran yönü EKLENMEZ. Bu yüzden
 *     operatör kamerayı döndürdüğünde ok dönmez — ok yalnız VERİ ÇERÇEVESİNDE
 *     döner (0° = haritanın sağı, 90° = haritanın aşağısı; saat yönü).
 *
 * Dürüstlük kapıları:
 *   1. Saha modu kapalıysa şerit YOK (masaüstü düzeni değişmez).
 *   2. Seçim tek değilse şerit YOK: tek ok birden çok kerterizi temsil edemez.
 *   3. Tespitte `range` yoksa satır sebebi yazar ("menzil ölçülmedi"), sayı
 *      uydurulmaz.
 *   4. Kerteriz okunamıyorsa ok ÇİZİLMEZ (`needleDeg: null`) — menzil varsa
 *      yalnız menzil metni kalır.
 */

/** Şeridin kabuğu (index.html + CSS aynı kimliği okur). */
export const FIELD_BEARING_ID = "saha-bearing";

/** Şerit metni — tespitin `range.text`i buraya yazılır. */
export const FIELD_BEARING_TEXT_ID = "saha-bearing-text";

/** Dönen ok (açı `style.transform: rotate(...)`) — yön yoksa gizlenir. */
export const FIELD_BEARING_NEEDLE_ID = "saha-bearing-needle";

/** Şeridin sabit etiketi. */
export const FIELD_BEARING_LABEL = "KERTERİZ";

/** Tespit menzil taşımıyorsa yazılan sebep (sayı iddiası yok). */
export const FIELD_BEARING_NO_RANGE =
  "kerteriz yok — bu tespitte menzil ölçülmedi (konum kanalı yok)";

const HIDDEN = Object.freeze({
  visible: false,
  text: "",
  needleDeg: null,
  frame: "data",
});

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Şerit modeli: görünür mü, metin ne, ok kaç derece.
 *
 * @param {{fieldMode?:boolean, selectedCount?:number, detection?:Object|null}} [input]
 *   `detection`: `liveAnalysis` tespiti (`range` = `targetRange` sonucu).
 * @returns {{visible:boolean, text:string, needleDeg:number|null, frame:string}}
 *   `needleDeg` veri çerçevesindeki kerterizdir (0..360, saat yönü); yön
 *   ölçülmediyse `null` → ok çizilmez.
 */
export function fieldBearingModel({
  fieldMode = false,
  selectedCount = 0,
  detection = null,
} = {}) {
  if (fieldMode !== true) return { ...HIDDEN };
  const count = Math.max(0, Math.floor(Number(selectedCount) || 0));
  if (count !== 1) return { ...HIDDEN };
  if (!detection || typeof detection !== "object") return { ...HIDDEN };
  const range =
    detection.range && typeof detection.range === "object" ? detection.range : null;
  if (!range) {
    return { visible: true, text: FIELD_BEARING_NO_RANGE, needleDeg: null, frame: "data" };
  }
  const text = typeof range.text === "string" ? range.text.trim() : "";
  const bearingDeg = finite(range.bearingDeg);
  // Metin tespitin kendi menzil metnidir: burada biçimlenmiş sayı ÜRETİLMEZ.
  if (bearingDeg !== null && text) {
    // Zaten 0..360 içindeki ölçülen açı OLDUĞU GİBİ kalır: çift modulo
    // 53,1'i 53,10000000000002 yapıyordu (ölçülen hassasiyet bozulmaz).
    const needleDeg =
      bearingDeg >= 0 && bearingDeg < 360 ? bearingDeg : ((bearingDeg % 360) + 360) % 360;
    return {
      visible: true,
      text,
      needleDeg,
      frame: "data",
    };
  }
  if (text) return { visible: true, text, needleDeg: null, frame: "data" };
  const reason = typeof range.reason === "string" ? range.reason.trim() : "";
  return {
    visible: true,
    text: reason || FIELD_BEARING_NO_RANGE,
    needleDeg: null,
    frame: "data",
  };
}
