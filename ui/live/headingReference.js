/**
 * BİLİNEN YÖN REFERANSI — kayıt sırasında damgalanan gerçek yön.
 *
 * Neden var: depodaki gerçek kayıtlarda bağımsız yön kanalı YOK. `#7–#9`
 * pusuladır ve ekranın girdisiyle AYNIdır; `#4–#6` metal sinyalidir ve dönüşü
 * izlemez (rate korelasyonu |≤0,06|, 15 dönen kayıtta ölçüldü); akışta
 * jiroskop/rotation vektörü yok. Bu yüzden "ekranda çizilen açı gerçek yönde
 * mi" sorusunun tek dürüst kanıtı, operatörün cihazı bilinen bir yöne tutup
 * damgalamasıdır (`cues.headings`). Bu modül damgayı ve karşılaştırmayı
 * TEK yerde tanımlar; panel/sonda kendi formülünü yazmaz.
 */

export const HEADING_REFERENCE_MIN_DEG = 0;
export const HEADING_REFERENCE_MAX_DEG = 360;

/**
 * ANA YÖNLER — kutup açıları (0 = kuzey, saat yönü). Seçici (değer = `key`),
 * derece doldurma ve damga notu AYNI listeden okur; panelde ikinci bir
 * 0/90/180/270 ya da ad tablosu yazma.
 */
export const HEADING_CARDINALS = Object.freeze([
  Object.freeze({ key: "kuzey", label: "Kuzey", deg: 0 }),
  Object.freeze({ key: "dogu", label: "Doğu", deg: 90 }),
  Object.freeze({ key: "guney", label: "Güney", deg: 180 }),
  Object.freeze({ key: "bati", label: "Batı", deg: 270 }),
]);

/**
 * Derecenin ana yönü (tam eşleşme; 360° = 0°). Ara açıda `null` — "en yakın
 * yöne yuvarla" YAPILMAZ, yoksa seçici yazılan açıyı yanlış gösterir.
 *
 * Girdi `parseHeadingReference`ten geçmiş bir SAYIdır; metin/virgül ayrıştırma
 * burada tekrarlanmaz. Yalnız `Number(null) === 0` tuzağı kapalı kalır.
 *
 * @param {number} deg
 * @returns {{key:string, label:string, deg:number}|null}
 */
export function headingCardinalFor(deg) {
  if (deg === null || deg === undefined || deg === "") return null;
  const value = Number(deg);
  if (!Number.isFinite(value)) return null;
  const normal = ((value % 360) + 360) % 360;
  return HEADING_CARDINALS.find((cardinal) => cardinal.deg === normal) ?? null;
}

/** İki ölçüm arasındaki en kısa açı farkı (0..180). */
export function headingReferenceDelta(measuredDeg, knownDeg) {
  // `Number(null) === 0` tuzağı: ölçüm YOKLUĞU 0° değildir.
  const num = (value) => (value === null || value === undefined || value === ""
    ? Number.NaN
    : Number(value));
  const a = num(measuredDeg);
  const b = num(knownDeg);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * Operatörün yazdığı bilinen yönü çözer.
 *
 * 360° kabul edilir ve 0° olarak saklanır (ekran dili 0..360); 400°, boş metin
 * ve sayı olmayan girdi REDDEDİLİR — "en yakın yöne yuvarla" gibi bir tahmin
 * yapılmaz, yoksa referans kendi kendini doğrular.
 *
 * @param {string|number} text
 * @returns {{ok:boolean, deg:number|null, reason:string}}
 */
export function parseHeadingReference(text) {
  const raw = typeof text === "string" ? text.trim().replace(",", ".") : text;
  const value = raw === "" || raw === null || raw === undefined ? Number.NaN : Number(raw);
  if (!Number.isFinite(value)) {
    return { ok: false, deg: null, reason: "bilinen yön sayı değil" };
  }
  if (value < HEADING_REFERENCE_MIN_DEG || value > HEADING_REFERENCE_MAX_DEG) {
    return {
      ok: false,
      deg: null,
      reason: `bilinen yön ${HEADING_REFERENCE_MIN_DEG}–${HEADING_REFERENCE_MAX_DEG} arasında olmalı`,
    };
  }
  return { ok: true, deg: value >= 360 ? 0 : value, reason: "" };
}

/**
 * Künyeye yazılacak işaret (`atMs` = bilgisayar saati, `.arrivals.csv` ile aynı).
 *
 * @param {number} deg — 0..360 (parse edilmiş)
 * @param {number} atMs
 * @param {string|null} [note]
 * @returns {{atMs:number, headingDeg:number, note:string|null}}
 */
export function headingReferenceMark(deg, atMs, note = null) {
  const at = Number(atMs);
  const value = Number(deg);
  if (!Number.isFinite(at) || !Number.isFinite(value) || value < 0 || value >= 360) {
    throw new Error("geçersiz yön işareti");
  }
  const clean = typeof note === "string" && note.trim() ? note.trim() : null;
  return { atMs: at, headingDeg: value, note: clean };
}

/** Panel satırı: kaç işaret var (0 → "henüz işaret yok"). */
export function headingReferenceNoteText(count) {
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 0) {
    return "bilinen yön işareti yok — cihazı işaretli yöne tutup ⚑ ile damgala";
  }
  return `${n} bilinen yön işareti kayıtta (künye: cues.headings)`;
}

/** Elle yön DOĞRULAMA satırı: operatör girdisi olduğunu her satırda söyler. */
export const MANUAL_HEADING_EVIDENCE_NOTE = "elle yön kanıt değil";

const verificationNum = (value) => (value === null || value === undefined || value === "" ? null : Number(value));
const verificationDeg = (value) => `${Number(value).toFixed(1).replace(".", ",")}°`;

/**
 * SON DOĞRULAMA SATIRI — elle girilen cihaz yönüyle yön doğrulamasını tamamlar.
 *
 * Ölçüm hiç yokken ya da bayatken operatör cihazın baktığı yönü bilir: girilen
 * açı sahne okuna uygulanır ve satır "yön doğrulaması elle tamamlandı" der.
 * Ölçülen baş varsa FARK yazılır (`headingReferenceDelta`, tek kaynak) — bayat
 * ölçüm "(bayat)" diye işaretlenir. Bu satır KANIT DEĞİLDİR: kayıt damgasına
 * (`cues.headings.measuredDeg`) girmez, kanıt/karşılaştırma sayılmaz.
 *
 * @param {{manualDeg?:number|null, measuredDeg?:number|null, stale?:boolean}} [input]
 * @returns {{complete:boolean, deltaDeg:number|null, text:string}}
 */
export function manualHeadingVerification({ manualDeg = null, measuredDeg = null, stale = false } = {}) {
  const manual = verificationNum(manualDeg);
  if (manual === null || !Number.isFinite(manual)) {
    return { complete: false, deltaDeg: null, text: "" };
  }
  const normalized = ((manual % 360) + 360) % 360;
  const stage = `elle ${verificationDeg(normalized)} → sahne oku ${verificationDeg(normalized)}`;
  const measured = verificationNum(measuredDeg);
  if (measured === null || !Number.isFinite(measured)) {
    return {
      complete: true,
      deltaDeg: null,
      text: `${stage} · ölçüm yok — yön doğrulaması elle tamamlandı (kanıt değil)`,
    };
  }
  const delta = headingReferenceDelta(measured, normalized);
  return {
    complete: true,
    deltaDeg: delta === null ? null : Math.round(delta * 10) / 10,
    text: `${stage} · ölçülen ${verificationDeg(measured)}${stale ? " (bayat)" : ""} · fark ${verificationDeg(delta)} — ${MANUAL_HEADING_EVIDENCE_NOTE}`,
  };
}

/**
 * İşaretleri üretim açısıyla karşılaştırır.
 *
 * BAYAT DAMGA KANIT DEĞİLDİR: akış sessizken (`stale`) alınan damganın yanındaki
 * "ölçülen" açı donmuş bir kare olabilir; onu sapma ortalamasına katmak
 * "cihaz yönü doğrulandı" yanılgısı üretir. Bu yüzden bayat satırın sapması
 * HESAPLANMAZ (`null`) ve sayaçta AYRI gösterilir (`staleCount`).
 *
 * @param {Array<{atMs:number, headingDeg:number, measuredDeg:number|null,
 *   stale?:boolean}>} marks
 * @returns {{count:number, matched:number, freshCount:number, staleCount:number,
 *   maxAbs:number|null, meanAbs:number|null,
 *   rows:Array<{atMs:number, knownDeg:number, measuredDeg:number|null, deltaDeg:number|null,
 *   stale:boolean, lagMs:number|null}>}}
 */
export function summariseHeadingReferences(marks) {
  const list = Array.isArray(marks) ? marks : [];
  const rows = [];
  for (const mark of list) {
    const known = Number(mark?.headingDeg);
    const measured = mark?.measuredDeg === null || mark?.measuredDeg === undefined
      ? null
      : Number(mark.measuredDeg);
    const stale = mark?.stale === true;
    // Bayat damga sapmaya GİRMEZ: ölçülen açı taze akış kanıtı taşımıyor.
    const delta = measured === null || stale ? null : headingReferenceDelta(measured, known);
    const lag = Number(mark?.lagMs);
    rows.push({
      atMs: Number(mark?.atMs),
      knownDeg: Number.isFinite(known) ? known : null,
      measuredDeg: Number.isFinite(measured) ? measured : null,
      deltaDeg: delta === null ? null : Math.round(delta * 100) / 100,
      stale,
      lagMs: Number.isFinite(lag) ? lag : null,
    });
  }
  const deltas = rows.map((row) => row.deltaDeg).filter((value) => value !== null);
  const staleCount = rows.filter((row) => row.stale).length;
  return {
    count: rows.length,
    matched: deltas.length,
    freshCount: rows.length - staleCount,
    staleCount,
    maxAbs: deltas.length ? Math.max(...deltas) : null,
    meanAbs: deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null,
    rows,
  };
}
