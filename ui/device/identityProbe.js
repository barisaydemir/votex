/**
 * identityProbe.js — BEŞ ADIMLIK KİMLİK TESTİNİN ÖLÇÜMÜ (saf + testli).
 *
 * Neden: cihaz 12 ham sütun gönderiyor ve firmware adları depoda YOK. Bir sütunu
 * "manyetik" ya da "konum" diye adlandırmak ancak cihaza BİLİNEN bir uyaran
 * uygulayıp tepkisini ölçmekle olur. `fieldSignatures` tek bir kaydın imzasını
 * ölçer; bu modül ise ADIM ADIM uyaran altında ölçer:
 *
 *   1) duruş   → gürültü tabanı: hangi sütun oynuyor, hangisi hiç değişmiyor
 *   2) 90° çevir → yönle dönen çift (sabit büyüklüklü vektör = pusula/yön)
 *   3) mıknatıs X · Y · Z → her eksende AYRI yaklaşım; sütun KENDİ ekseninde
 *      baskınsa o bileşen (Bx/By/Bz) — tek pencere "10 sütun birlikte oynadı"
 *      dediği için eksen ayrımı tek yaklaşımla YAPILAMIYOR (0.4.429 ölçümü).
 *   4) kaydır X · Y → iki DİK yönde 1 m; kalıcı yer değiştiren sütun konum,
 *      hangi yönde kalıcı olduğu eksenini (X/Y) verir; geçici tepki = hareket
 *   5) ısıt     → yavaş kayıp kalıcı kalan sütun = termal/drift
 *
 * EKSEN SÖZLEŞMESİ (protokol, ölçüm değil): X = cihazın UZUN kenarı, Y = KISA
 * kenarı, Z = dikey. Operatör talimatta bu adları okur; ölçüm bu sözleşmeyi
 * varsayar (yönünü ölçmenin başka yolu yok — pusula yok).
 *
 * Sözleşmeler:
 *  - Uydurma yok: her kimlik ÖLÇÜLEN sayıyla ve o sayının hangi adımdan geldiğiyle
 *    yazılır. Hiçbir adım eşiği geçmiyorsa kimlik `tanımsız` KALIR ve en büyük
 *    tepkiler sebep olarak yazılır ("kanıt yetersiz").
 *  - Adım ölçülemiyorsa (az satır) o adımın kanıtı KULLANILMAZ; sonuç notu hangi
 *    adımın ölçülemediğini ve kaç satır geldiğini söyler.
 *  - Z eşiği gürültü tabanına göredir (medyan/MAD); taban sıfırsa ölçülen aralık,
 *    o da sıfırsa 1 ham birim kullanılır ve bu, gerekçede yazılır.
 *  - "Kuzey" iddiası yoktur: açılar ve süpürmeler sütun çiftinin KENDİ
 *    çerçevesindedir.
 *  - Bu modül ROL YAZMAZ: yalnız ölçülen kimliği söyler. Eşleme adayı satırı
 *    (`probeRoleHintText`) "aday"dır — X/Y sırası bu testle ayrılmaz.
 *
 * Arayüz: `ui/live/livePanel.js` (koşu + basım) · `scripts/deviceIdentityTest.mjs`
 * (beş metin kaydından kalıcı rapor; dosya adı eşleşmesi `stepFileAliasMatch`).
 * Eşikler TEK yerde: `PROBE_LIMITS`.
 */

/**
 * Testin adımları — sıra, süre, operatör talimatı VE dosya adı eşleşmesi TEK kaynak.
 *
 * `fileAliases`: operatör kayıtları kendi dilinde adlandırır (`duruş.dat`, `çevir.dat`);
 * dosya adı eşleşmesi bu yüzden adımın KİMLİĞİNE değil bu listeye bakar — kural
 * ikinci bir yerde (betikte) yazılmaz.
 */
export const IDENTITY_STEPS = Object.freeze([
  {
    id: 'stance',
    label: 'Duruş',
    seconds: 15,
    instruction: 'Cihazı masaya bırak — hiç oynatmadan bekle (gürültü tabanı).',
    fileAliases: Object.freeze(['duruş', 'durus', 'durgun', 'stance', 'rest', 'bekleme']),
  },
  {
    id: 'rotate',
    label: '90° çevir',
    seconds: 12,
    instruction: 'Cihazı dikey eksende yavaşça 90° çevir, sonra geri getir (dönüş de ölçülür).',
    fileAliases: Object.freeze(['çevir', 'cevir', 'döndür', 'dondur', 'rotate', 'turn']),
  },
  // ── MIKNATIS: ÜÇ AYRI EKSEN ──
  // Neden bölündü: tek pencerede mıknatıs yaklaşımı bitişik 10 sütunu birlikte
  // oynatıyor (operatör ölçümü, 2026-10-29: "10 bitişik sütun tepki verdi") ve
  // hangi sütunun hangi bileşen olduğu ayrılamıyordu. Tek eksenli yaklaşımda
  // kutup sensöre bakar; alanın O eksendeki bileşeni baskın olur — ayrım bu
  // fiziksel düzenden gelir, sayı eşiğinden değil.
  {
    id: 'magnet_x',
    label: 'Mıknatıs X (uzun kenar)',
    axis: 'X',
    seconds: 12,
    instruction:
      'Mıknatısı cihazın UZUN kenarı yönünden ~10 cm\'e yaklaştır (kutup sensöre baksın), '
      + '3 s tut, uzaklaştır; iki kez tekrarla.',
    fileAliases: Object.freeze([
      'mıknatıs-x', 'mıknatıs_x', 'mıknatıs x', 'mıknatısx',
      'miknatis-x', 'miknatis_x', 'magnet-x', 'magnet_x', 'magnetx', 'mag-x', 'magx',
    ]),
  },
  {
    id: 'magnet_y',
    label: 'Mıknatıs Y (kısa kenar)',
    axis: 'Y',
    seconds: 12,
    instruction:
      'Aynı mıknatısı KISA kenar yönünden yaklaştır (kutup sensöre baksın), 3 s tut, '
      + 'uzaklaştır; iki kez tekrarla.',
    fileAliases: Object.freeze([
      'mıknatıs-y', 'mıknatıs_y', 'mıknatıs y', 'mıknatısy',
      'miknatis-y', 'miknatis_y', 'magnet-y', 'magnet_y', 'magnety', 'mag-y', 'magy',
    ]),
  },
  {
    id: 'magnet_z',
    label: 'Mıknatıs Z (üstten)',
    axis: 'Z',
    seconds: 12,
    instruction:
      'Aynı mıknatısı ÜSTTEN (dikey) yaklaştır (kutup sensöre baksın), 3 s tut, uzaklaştır; '
      + 'iki kez tekrarla.',
    fileAliases: Object.freeze([
      'mıknatıs-z', 'mıknatıs_z', 'mıknatıs z', 'mıknatısz',
      'miknatis-z', 'miknatis_z', 'magnet-z', 'magnet_z', 'magnetz', 'mag-z', 'magz',
    ]),
  },
  // ── KAYDIRMA: İKİ DİK YÖN ──
  // Neden bölündü: tek yönlü kaydırmada iki konum sütunu birlikte değişiyor ve
  // X/Y sırası ayrılamıyordu. Dik iki yönde bir sütun BİR yönde kalıcı olur,
  // ötekinde olmaz — ekseni bu ayrım verir.
  {
    id: 'shift_x',
    label: '1 m kaydır X (uzun kenar)',
    axis: 'X',
    seconds: 15,
    instruction:
      'Cihazı UZUN kenarı yönünde ~1 m sabit hızla kaydır (kaldırmadan); sonra hiç '
      + 'oynatmadan bekle (kalıcı yer değiştirme ölçülecek).',
    fileAliases: Object.freeze([
      'kaydır-x', 'kaydir-x', 'kaydır_x', 'kaydir_x', 'kaydır x', 'shift-x', 'shift_x',
      'shiftx', 'move-x', 'movex',
    ]),
  },
  {
    id: 'shift_y',
    label: '1 m kaydır Y (kısa kenar)',
    axis: 'Y',
    seconds: 15,
    instruction:
      'Cihazı KISA kenarı yönünde ~1 m sabit hızla kaydır (kaldırmadan); sonra hiç '
      + 'oynatmadan bekle.',
    fileAliases: Object.freeze([
      'kaydır-y', 'kaydir-y', 'kaydır_y', 'kaydir_y', 'kaydır y', 'shift-y', 'shift_y',
      'shifty', 'move-y', 'movey',
    ]),
  },
  {
    id: 'heat',
    label: 'Isıt',
    seconds: 20,
    instruction: 'Sensörü elinle ya da sıcak havayla, dokunmadan ısıt.',
    fileAliases: Object.freeze(['ısıt', 'isit', 'sıcak', 'heat', 'warm', 'termal']),
  },
]);

/** Mıknatıs eksen adımları (kimlik: sıra); eksen sütun eşlemesi buradan okunur. */
export const MAGNET_AXIS_STEPS = Object.freeze(['magnet_x', 'magnet_y', 'magnet_z']);

/** Kaydırma eksen adımları (dik iki yön). */
export const SHIFT_AXIS_STEPS = Object.freeze(['shift_x', 'shift_y']);

/**
 * Eski 5 adımlı protokolün pencere adları. Dosyalardan ölçen betik ve eski
 * kayıtlar bunları taşır: eksen AYRILAMAZ (tek pencere) ama kimlik ölçümü
 * durur — eskiği sessizce yok saymak " ölçülmedi" demekten kötü olurdu.
 */
export const LEGACY_WINDOW_IDS = Object.freeze(['magnet', 'shift']);

/** Adım kimliği → eksen harfi (X/Y/Z); eksen adımı değilse `''`. */
export function stepAxisLetter(id) {
  const step = IDENTITY_STEPS.find((s) => s.id === id);
  return step?.axis ? String(step.axis) : '';
}

/**
 * Bir dosya adı bu adıma mı ait? Adım kimliği + `fileAliases` (küçük harf
 * karşılaştırması). Boş/geçersiz ad eşleşmez — uydurma eşleme yok.
 *
 * @param {string} fileName
 * @param {{id?:string, fileAliases?:string[]}} step
 */
export function stepFileAliasMatch(fileName, step) {
  const name = String(fileName ?? '').toLowerCase();
  if (!name || !step) return false;
  const aliases = [step.id, ...(Array.isArray(step.fileAliases) ? step.fileAliases : [])];
  return aliases.some((alias) => {
    const key = String(alias ?? '').toLowerCase();
    return key !== '' && name.includes(key);
  });
}

/** Kimlik kimlikleri (paneller ve rapor bu adları okur). */
export const IDENTITIES = Object.freeze({
  MAGNETIC: 'magnetic',
  ORIENTATION: 'orientation',
  POSITION: 'position',
  MOTION: 'motion',
  THERMAL: 'thermal',
  COUNTER: 'counter',
  CONSTANT: 'constant',
  UNKNOWN: 'unknown',
});

/** Kimlik → insan cümlesi (panel kendi sözcüğünü kurmaz). */
export const IDENTITY_LABELS = Object.freeze({
  [IDENTITIES.MAGNETIC]: 'manyetik (mıknatısa duyarlı)',
  [IDENTITIES.ORIENTATION]: 'yön vektörü (oryantasyon)',
  [IDENTITIES.POSITION]: 'konum',
  [IDENTITIES.MOTION]: 'harekete duyarlı (kalıcı değil)',
  [IDENTITIES.THERMAL]: 'termal / yavaş kayma',
  [IDENTITIES.COUNTER]: 'sayaç (duruşta artıyor)',
  [IDENTITIES.CONSTANT]: 'sabit (kullanılmıyor)',
  [IDENTITIES.UNKNOWN]: 'tanımsız (kanıt yetersiz)',
});

/** Kimlik yazım sırası (özet satırı bu sırayı okur). */
export const IDENTITY_ORDER = Object.freeze([
  IDENTITIES.MAGNETIC,
  IDENTITIES.ORIENTATION,
  IDENTITIES.POSITION,
  IDENTITIES.MOTION,
  IDENTITIES.THERMAL,
  IDENTITIES.COUNTER,
  IDENTITIES.CONSTANT,
  IDENTITIES.UNKNOWN,
]);

import {
  axisBand,
  axisCalibrationText,
  axisCandidates,
  axisGateText,
  axisNumber,
} from './axisDominance.js';

/**
 * Eşikler — TEK yer. Hepsi ÖLÇÜLEN değerlerdir; hiçbiri "makul görünen" bir
 * sayı değil, testlerde yerleştirilmiş kimliklerin ayrıştığı değerlerdir.
 */
export const PROBE_LIMITS = Object.freeze({
  /** Bir uyaran penceresinin ölçülebilmesi için en az satır. */
  minRows: 20,
  /** Gürültü tabanı (duruş) için en az satır — altında test koşmaz. */
  minStanceRows: 40,
  /** Tepki eşiği: tabana göre medyan/MAD (z). */
  responseZ: 6,
  /**
   * Mıknatıs adımı İKİ kez yapılır (protokol): manyetik kimlik için EN AZ bu
   * kadar ayrı sıçrama gerekir. Bu kapı olmadan TEK bir sıçrama (ör. bir taramada
   * rastgele bir tepe) "mıknatıs tepkisi" sanılıyordu — ölçüldü: uyaransız
   * gerçek taramada #4 "manyetik" çıkıyordu (`--control` ile).
   */
  magnetMinExcursions: 2,
  /** Sıçrama sayacı: giriş/çıkış eşikleri (chatter önlemek için histerezis). */
  excursionEnterZ: 6,
  excursionExitZ: 3,
  /** Kalıcı değişim eşiği (kaydırma/ısıtma). */
  retainedZ: 6,
  /**
   * "Kalıcı mı, geçici mi": kalan sapma / tepe sapma. Manyetik tepki döner
   * (cihaz aynı yerde), konum kayması KALIR. Oran bunun altındaysa geçici.
   */
  transientKeepRatio: 0.35,
  /** Çevirmede yön vektörü için asgari toplam süpürme (derece). */
  rotateSweepDeg: 40,
  /**
   * BACAK: ters yöne bu kadar birikince yeni bacak açılır (histerezis).
   * Protokol "90° çevir, sonra geri getir" der; düz iki bacaklı dönüş tek yön
   * adımı oranıyla ölçülürse yarıda (≈0,5) kalır ve YÖN VEKTÖRÜ hiç bulunamaz
   * (ölçüldü: uygulamanın kendi protokolü kendi kapısında düşüyordu).
   */
  rotateLegReversalDeg: 10,
  /** Anlamlı bacak sayısı üst sınırı: çevir + geri getir = 2, bir el sürçmesi = 3. */
  rotateMaxLegs: 3,
  /** Çevirmede dönüş yönü tutarlılığı (BACAK İÇİNDE tek yönde giden adımların oranı). */
  rotateConsistency: 0.75,
  /** Yön vektörü büyüklüğünün kendi ortalamasına göre CV sınırı. */
  rotateAmplitudeCv: 0.15,
  /**
   * Çiftin İKİ üyesi de dönüşe katkı vermeli: en küçük salınım / çift büyüklüğü.
   * Bu kapı olmadan sabit bir sütun, dönen bir sütunla eşleşip "yön vektörü"
   * sanılıyordu (ölçüldü: sabit 20 birimlik sütun, 220 birimlik dönen çiftte).
   */
  rotateMinContribution: 0.15,
  /** Süpürme hesabında "hareket" sayılan en küçük açı adımı (derece). */
  sweepMinStepDeg: 0.05,
  /** Sayaç: duruş penceresinde tek yönlü adım oranı. */
  counterConsistency: 0.9,
  /** Sayaç: duruşta görülen farklı değer oranı. */
  counterUniqueRatio: 0.9,
  /**
   * Konum: yol verimi — |son − ilk| / alınan yol. Titrek ama tek yönde giden
   * sütun yüksek verir (gerçek kaydırma), gidip gelen salınım düşük verir.
   */
  positionEfficiency: 0.5,
  /** Eşitlik sayılan sütun değişiminin altındaki fark (ayni değer). */
  epsilon: 1e-9,
  /**
   * EKSEN BASKINLIĞI — "bu sütun X bileşeni" demek için sütunun kendi
   * eksenindeki tepkisi, öteki eksenlerdeki EN BÜYÜK tepkisinin en az bu katı
   * olmalı. Bu satır EŞİĞİN TEK YAZIM YERİdir (`scripts/axisCalibration.mjs`
   * yalnız burayı yazar). 1,49 ÖLÇÜLDÜ — ikinci panel bandı
   * (1,05× … 2,11× → geometrik orta; ilk ölçüm 1,28× idi). İki koşumun
   * bandı [1,05× … 1,55×] aralığında kesişiyor; "temsili" diye sunma.
   */
  magnetAxisDominance: 1.49,
});

/** Test hiç koşamadığında yazılan cümle. */
export const PROBE_NO_MEASUREMENT =
  'kimlik ölçülmedi — adımların verisi gerekli (en az 40 satır duruş)';

/**
 * Testin SINIRI — ekranda (ve raporda) yazılan tek cümle. Panel kendi cümlesini
 * kurmaz: bu test sütunları ölçülen tepkiyle ADLANDIRIR, rol eşlemesini yazmaz.
 */
export const PROBE_LIMIT_NOTE =
  'Bu test sütunları ÖLÇÜLEN tepkiyle adlandırır: eşlemeyi kendisi YAZMAZ. Eksen ayrımı fiziksel düzene ' +
  'dayanır (mıknatıs kendi ekseninden yaklaşınca o bileşen baskın; dik kaydırmada bir konum sütunu bir ' +
  'yönde kalıcı olur) ve X = UZUN kenar, Y = KISA kenar, Z = dikey sözleşmesine dayanır — bu sözleşme ' +
  'PROTOKOLDÜR, ölçüm değil. Adımın gerçekten uygulandığını varsayar: uyaran uygulanmadan koşulursa doğal ' +
  'sıçramalar da tepki gibi görünür (ölçüldü: uyaransız taramada 5 sıçramalı bir sütun "manyetik" çıktı). ' +
  'Etiket (yer gerçeği) yoksa "doğru tespit" denmez; eksen baskınlık eşiği de henüz ölçümle kalibre ' +
  'edilmedi.';

// ── küçük sayı yardımcıları ──
const finite = (v) => Number.isFinite(v) ? v : null;

function meanOf(values) {
  if (!values.length) return NaN;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

function sdOf(values) {
  if (values.length < 2) return NaN;
  const m = meanOf(values);
  let s = 0;
  for (const v of values) s += (v - m) ** 2;
  return Math.sqrt(s / values.length);
}

function quantile(values, p) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.min(
    sorted.length - 1,
    Math.max(0, Math.round(p * (sorted.length - 1))),
  );
  return sorted[at];
}

/** Türkçe ondalık: 42.3 → "42,3" (panel/rapor aynı biçimi okur). */
export function probeNumber(value, digits = 1) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const text = abs >= 1000
    ? String(Math.round(n))
    : String(Number(n.toFixed(digits)));
  return text.replace('.', ',');
}

/** Bir sütunun pencere ölçüleri (uydurma değer yok). */
export function windowStats(values) {
  const list = values.filter((v) => Number.isFinite(v));
  if (!list.length) {
    return { n: 0, median: null, mad: null, sd: null, min: null, max: null, unique: 0, integer: false };
  }
  const sorted = [...list].sort((a, b) => a - b);
  const median = quantile(sorted, 0.5);
  const deviations = list.map((v) => Math.abs(v - median));
  const mad = quantile(deviations, 0.5);
  return {
    n: list.length,
    median,
    mad,
    sd: sdOf(list),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    unique: new Set(list).size,
    integer: list.every(Number.isInteger),
  };
}

/**
 * Sapma ölçeği: medyan/MAD (sağlam). Taban tamamen düzse ölçülen aralık, o da
 * sıfırsa 1 ham birim kullanılır — ölçek uydurulmaz, SEÇİLİR ve gerekçede yazılır.
 */
export function responseScale(stats) {
  const mad = Number(stats?.mad);
  if (Number.isFinite(mad) && mad > 0) return mad * 1.4826;
  const min = Number(stats?.min);
  const max = Number(stats?.max);
  if (Number.isFinite(min) && Number.isFinite(max) && max > min) return (max - min) / 2;
  return 1;
}

/** Ardışık adımlarda baskın yönün oranı (0…1). Hiç adım yoksa 0. */
export function directionConsistency(values) {
  let up = 0;
  let down = 0;
  for (let i = 1; i < values.length; i += 1) {
    const d = values[i] - values[i - 1];
    if (d > 0) up += 1;
    else if (d < 0) down += 1;
  }
  const steps = up + down;
  if (!steps) return 0;
  return Math.max(up, down) / steps;
}

/** Açı farkını (−180…180] aralığına indirger. */
function wrapDegrees(deg) {
  const wrapped = ((deg + 540) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/**
 * İki sütunun ÇİFT olarak dönüşü — çevirme adımının ölçüsü.
 *
 * Bir yön vektörü (pusula/manyetik yatay bileşen) çevrilirken büyüklüğünü korur
 * ve açısı TEK YÖNDE süpürür; gürültü ise yön karıştırır. Bu yüzden üç kapı
 * vardır: toplam süpürme, dönüş yönü tutarlılığı ve büyüklük CV'si.
 *
 * @param {number[][]} rows
 * @param {number} a sütun indeksi (0 tabanlı)
 * @param {number} b sütun indeksi
 * @returns {{sweepDeg:number, consistency:number, amplitudeCv:number|null,
 *   amplitude:number, moved:number, samples:number}|null}
 */
export function pairSweep(rows, a, b) {
  const angles = [];
  const magnitudes = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(row)) continue;
    const x = finite(row[a]);
    const y = finite(row[b]);
    if (x === null || y === null) continue;
    angles.push((Math.atan2(y, x) * 180) / Math.PI);
    magnitudes.push(Math.hypot(x, y));
  }
  if (angles.length < 2 || magnitudes.length < 2) return null;
  const amplitude = quantile(magnitudes, 0.5);
  const ampMean = meanOf(magnitudes);
  const amplitudeCv = ampMean > 0 ? sdOf(magnitudes) / ampMean : null;
  // Her üyenin KENDİ salınımı: sabit sütun çiftin dönüşüne katkı vermez.
  const aValues = rows.map((row) => finite(row[a])).filter((v) => v !== null);
  const bValues = rows.map((row) => finite(row[b])).filter((v) => v !== null);
  const aSwing = aValues.length ? Math.max(...aValues) - Math.min(...aValues) : 0;
  const bSwing = bValues.length ? Math.max(...bValues) - Math.min(...bValues) : 0;
  const contribution = amplitude > 0 ? Math.min(aSwing, bSwing) / amplitude : 0;
  // BACAK TAKİBİ (yukarıdaki `rotateLegReversalDeg` gerekçesi): ters yöne eşik
  // kadar birikmedikçe bacak devam eder; jitter bacağın İÇİNDE kalır ve o
  // bacağın tutarlılığını düşürür. Tutarlılık, ANLAMLI bacakların (kendi
  // süpürmesi ≥ eşik) adım oranıdır — bacak uçlarındaki ters adımlar sayılmaz.
  const legs = [];
  let leg = null;
  let sweepDeg = 0;
  for (let i = 1; i < angles.length; i += 1) {
    const d = wrapDegrees(angles[i] - angles[i - 1]);
    if (Math.abs(d) < PROBE_LIMITS.sweepMinStepDeg) continue;
    sweepDeg += Math.abs(d);
    const dir = d > 0 ? 1 : -1;
    if (!leg) {
      leg = { dir, sweepDeg: 0, withSteps: 0, againstSteps: 0, against: 0 };
      legs.push(leg);
    }
    if (dir === leg.dir) {
      leg.sweepDeg += d;
      leg.withSteps += 1;
      leg.against = Math.max(0, leg.against - Math.abs(d));
      continue;
    }
    leg.against += Math.abs(d);
    if (leg.against < PROBE_LIMITS.rotateLegReversalDeg) {
      // Bacak içi ters adım: jitter. Çekince kadar süpürmeyi geri alır.
      leg.sweepDeg += d;
      leg.againstSteps += 1;
      continue;
    }
    leg = { dir, sweepDeg: d, withSteps: 1, againstSteps: 0, against: 0 };
    legs.push(leg);
  }
  const significant = legs.filter(
    (l) => Math.abs(l.sweepDeg) >= PROBE_LIMITS.rotateLegReversalDeg,
  );
  const withSteps = significant.reduce((sum, l) => sum + l.withSteps, 0);
  const againstSteps = significant.reduce((sum, l) => sum + l.againstSteps, 0);
  const moved = withSteps + againstSteps;
  return {
    sweepDeg,
    consistency: moved ? withSteps / moved : 0,
    legs: significant.length,
    legSweeps: significant.map((l) => l.sweepDeg),
    amplitudeCv: Number.isFinite(amplitudeCv) ? amplitudeCv : null,
    amplitude,
    contribution,
    moved,
    samples: angles.length,
  };
}

/**
 * Bir sütunun uyaran penceresindeki tepkisi — taban penceresine göre.
 *
 * @param {object} baseStats `windowStats` (duruş penceresi, aynı sütun)
 * @param {number[][]} rows uyaran penceresi
 * @param {number} index sütun indeksi
 */
export function windowResponse(baseStats, rows, index) {
  const values = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const v = Array.isArray(row) ? finite(row[index]) : null;
    if (v !== null) values.push(v);
  }
  const base = baseStats || { median: null, mad: null, min: null, max: null };
  if (values.length < PROBE_LIMITS.minRows || !Number.isFinite(base.median)) {
    return { available: false, samples: values.length };
  }
  const scale = responseScale(base);
  const stats = windowStats(values);
  // Kalıcılık: pencerenin SON çeyreği ile taban farkı — uyaran bittiğinde ne kaldı.
  const tailLength = Math.max(1, Math.round(values.length * 0.25));
  const tail = values.slice(values.length - tailLength);
  const peakZ = Math.max(...values.map((v) => Math.abs(v - base.median))) / scale;
  // SIÇRAMA SAYISI: eşiği geçip GERİ dönen ayrı olaylar. Protokol mıknatısı iki
  // kez uyguluyor; tek sıçrama manyetik kanıt sayılmaz.
  let excursions = 0;
  let inside = false;
  for (const v of values) {
    const z = Math.abs(v - base.median) / scale;
    if (!inside && z >= PROBE_LIMITS.excursionEnterZ) {
      inside = true;
      excursions += 1;
    } else if (inside && z <= PROBE_LIMITS.excursionExitZ) {
      inside = false;
    }
  }
  const shiftZ = (stats.median - base.median) / scale;
  const retainedZ = (quantile(tail, 0.5) - base.median) / scale;
  // Yol verimi: gidip gelen salınım düşük, tek yönde giden kayma yüksek verir.
  let path = 0;
  for (let i = 1; i < values.length; i += 1) path += Math.abs(values[i] - values[i - 1]);
  const net = Math.abs(values[values.length - 1] - values[0]);
  return {
    available: true,
    samples: values.length,
    scale,
    peakZ,
    shiftZ,
    retainedZ,
    excursions,
    keepRatio: Math.abs(retainedZ) / Math.max(Math.abs(peakZ), PROBE_LIMITS.epsilon),
    consistency: directionConsistency(values),
    efficiency: path > 0 ? net / path : 0,
    range: stats.max - stats.min,
  };
}

/**
 * MANYETİK KİMLİK KAPISI — bir eksen penceresinde "mıknatısa tepki" sayılmak
 * için: eşik üstü tepe, uyaran bitince DÖNÜŞ ve protokolün istediği EN AZ iki
 * ayrı yaklaşım. TEK yerde: hem kimlik hem eksen çözümü bunu okur.
 */
export function magnetResponseQualifies(response) {
  return !!response?.available
    && response.peakZ >= PROBE_LIMITS.responseZ
    && response.keepRatio < PROBE_LIMITS.transientKeepRatio
    && response.excursions >= PROBE_LIMITS.magnetMinExcursions;
}

/** KONUM KİMLİK KAPISI — kalıcı (uyaran bittikten sonra kalan) ve tek yönlü. */
export function positionResponseQualifies(response) {
  return !!response?.available
    && Math.abs(response.retainedZ) >= PROBE_LIMITS.retainedZ
    && response.efficiency >= PROBE_LIMITS.positionEfficiency;
}

/**
 * ÜÇLÜ ÇÖZÜMÜ — hangi sütun hangi eksenin bileşeni?
 *
 * Kural (fiziksel düzen, sayı eşiği değil): mıknatıs KENDİ ekseninden
 * yaklaştırıldığında o bileşen baskın olur. Bu yüzden her eksen için en güçlü
 * sütun aranır, ama o sütun KENDİ ekseninde öteki eksenlerdeki en büyük
 * tepkisinden `magnetAxisDominance` kat güçlü olmalıdır; aksi hâlde sütun o
 * eksene yazılmaz ("her yaklaşımda birlikte oynuyor" = eksen kanıtı yok).
 *
 * Üçü farklı sütunlara düşmezse çözüm BAŞARISIZDIR ve kimlikler axis'siz
 * kalır — operatörün 2026-10-29 koşumundaki "10 bitişik sütun birlikte"
 * durumu böyle yazılır, uydurma eşleme yapılmaz.
 *
 * @param {Record<string, Array<object>>} axisResponses — adım kimliği → tepki listesi
 * @returns {{ok:boolean, reason:string, winners:Record<string,{index:number,peakZ:number,other:number}>,
 *   axisOf:Record<number,string>, dominance:Record<number,number|null>, axes:string[]}}
 */
export function resolveMagnetTriple(axisResponses = {}) {
  // Ölçüm kuralı `axisDominance`ta (aday tablosu + bant); burada YALNIZ üçlü
  // kararı verilir. "Mıknatısa tepki sayılır mı" kapısı bu modülden ENJEKTE edilir.
  const table = axisCandidates(axisResponses, {
    qualifies: magnetResponseQualifies,
    axisLetter: stepAxisLetter,
  });
  const band = axisBand(table, { threshold: PROBE_LIMITS.magnetAxisDominance });
  const measured = axisGateText(band);
  const fail = (reason) => ({
    ok: false,
    reason: measured ? `${reason} · ölçülen ${measured}` : reason,
    winners: {},
    axisOf: {},
    dominance: {},
    axes: [],
    band,
    table,
  });
  if (table.length < 2) return fail('tek eksen ölçüldü — ayrım için en az iki eksen gerekir');

  const winners = {};
  const missing = [];
  for (const entry of table) {
    const win = band.axes.find((axis) => axis.id === entry.id)?.winner || null;
    if (win) winners[entry.id] = { index: win.index, peakZ: win.own, other: win.other, ratio: win.ratio };
    else missing.push(entry.id);
  }
  const missingLetters = missing.map((id) => stepAxisLetter(id) || id);
  if (missingLetters.length) {
    return fail(`${missingLetters.join('/')} ekseninde kendi ekseninde baskın sütun yok (eşik ${axisNumber(PROBE_LIMITS.magnetAxisDominance)}×)`);
  }
  // Aynı sütun iki eksende birden kazanamaz: kazanmak için her eksende ötekine
  // BASKIN olmak gerekir, bu iki koşul aynı anda sağlanamaz. Bu yüzden çakışma
  // kontrolü yok; başarısızlık yukarıdaki "baskın sütun yok" dalından gelir.
  const axisOf = {};
  const dominance = {};
  for (const [id, winner] of Object.entries(winners)) {
    axisOf[winner.index] = stepAxisLetter(id) || id;
    dominance[winner.index] = winner.other > 0 ? winner.peakZ / winner.other : null;
  }
  return {
    ok: true,
    reason: '',
    winners,
    axisOf,
    dominance,
    axes: Object.keys(winners),
    band,
    table,
  };
}

function fmt(value, digits = 1) {
  return probeNumber(value, digits);
}

/** Satır dizisini aynı genişlikte tutar (farklı genişlik düşer, sayısı bildirilir). */
function uniformRows(rows, width) {
  const out = [];
  let dropped = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(row) || !width || row.length !== width) {
      dropped += 1;
      continue;
    }
    out.push(row);
  }
  return { rows: out, dropped };
}

function stepRows(windows, id, width) {
  const raw = windows && typeof windows === 'object' ? windows[id] : null;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.rows) ? raw.rows : [];
  return uniformRows(list, width).rows;
}

/**
 * Beş adımın pencerelerinden sütun kimliklerini ölçer.
 *
 * @param {{names?:string[], windows?:Record<string, number[][]|{rows:number[][]}>}} [input]
 *   `windows`: adım kimliği → satır listesi (`IDENTITY_STEPS` kimlikleri).
 * @returns {{
 *   measured:boolean, reason:string, width:number, rows:number,
 *   steps:Array<{id:string,label:string,samples:number,available:boolean}>,
 *   columns:Array<{index:number, name:string, identity:string, label:string,
 *     reason:string, partner:number|null, responses:object, base:object}>,
 *   counts:Record<string,number>, noteText:string, tableLines:string[],
 *   summaryText:string, roleHintText:string
 * }}
 */
export function identifyColumns({ names = [], windows = {} } = {}) {
  const nameList = Array.isArray(names) ? names.map((n) => String(n ?? '')) : [];
  const stanceRaw = windows?.stance;
  const stanceList = Array.isArray(stanceRaw)
    ? stanceRaw
    : Array.isArray(stanceRaw?.rows) ? stanceRaw.rows : [];
  const firstWidth = Array.isArray(stanceList[0]) ? stanceList[0].length : 0;
  const stanceRows = uniformRows(stanceList, firstWidth).rows;

  const empty = (reason) => ({
    measured: false,
    reason,
    width: firstWidth,
    rows: stanceRows.length,
    steps: IDENTITY_STEPS.map((step) => ({
      id: step.id,
      label: step.label,
      samples: step.id === 'stance' ? stanceRows.length : 0,
      available: false,
    })),
    columns: [],
    counts: {},
    noteText: reason,
    tableLines: [],
    summaryText: '',
    roleHintText: '',
    axisBand: null,
    axisGateText: '',
    axisCalibrationText: '',
  });

  if (stanceRows.length < PROBE_LIMITS.minStanceRows) {
    return empty(
      `kimlik ölçülmedi — duruş (gürültü tabanı) için en az ${PROBE_LIMITS.minStanceRows} satır gerekir (${stanceRows.length} var)`,
    );
  }
  if (!firstWidth) return empty(PROBE_NO_MEASUREMENT);

  const nameOf = (index) => nameList[index] || `#${index + 1}`;
  const baseStats = Array.from({ length: firstWidth }, (_, i) =>
    windowStats(stanceRows.map((row) => row[i])),
  );

  // Adım pencereleri: her biri kendi satır listesinden (eksikse BOŞ).
  const stepWindows = {};
  const steps = IDENTITY_STEPS.map((step) => {
    const rows = step.id === 'stance' ? stanceRows : stepRows(windows, step.id, firstWidth);
    stepWindows[step.id] = rows;
    return {
      id: step.id,
      label: step.label,
      samples: rows.length,
      available: rows.length >= (step.id === 'stance' ? PROBE_LIMITS.minStanceRows : PROBE_LIMITS.minRows),
    };
  });
  const stepOf = (id) => steps.find((s) => s.id === id);
  const stimulusAvailable = (id) => stepOf(id)?.available === true;

  const responsesOf = (id) => {
    const rows = stepWindows[id] || [];
    return baseStats.map((stats, i) => windowResponse(stats, rows, i));
  };

  // ESKİ 5 ADIMLI KAYIT: tek `magnet` / `shift` penceresi. Eksen ayrımı
  // yapılamaz (tek yaklaşım) ama kimlik ölçümü durur — "ölçülmedi" demek
  // veriyi yok saymak olurdu.
  const legacyUsed = [];
  for (const id of LEGACY_WINDOW_IDS) {
    const rows = stepRows(windows, id, firstWidth);
    if (!rows.length) continue;
    if (stepWindows[`${id}_x`]?.length || stepWindows[`${id}_y`]?.length) continue;
    stepWindows[id] = rows;
    legacyUsed.push(id);
    // Eski pencere ölçüm listesinde de görünür: çağıranlar (iddia betiği,
    // rapor) "mıknatıs uyaranı ölçüldü mü" sorusunu `steps`ten soruyor.
    steps.push({
      id,
      label: id === 'magnet' ? 'Mıknatıs (eski tek pencere)' : 'Kaydırma (eski tek pencere)',
      samples: rows.length,
      available: rows.length >= PROBE_LIMITS.minRows,
      legacy: true,
    });
  }

  /**
   * Eksen başına tepki listeleri. Eksen penceresi yoksa eski tek pencere
   * `magnet`/`shift` anahtarıyla döner (eksen harfi YOK).
   */
  const axisResponsesOf = (ids, legacyId) => {
    const out = {};
    for (const id of ids) {
      if (!stepWindows[id]?.length) continue;
      out[id] = responsesOf(id);
    }
    if (!Object.keys(out).length && stepWindows[legacyId]?.length) {
      out[legacyId] = responsesOf(legacyId);
    }
    return out;
  };

  const rotate = responsesOf('rotate');
  const heat = responsesOf('heat');
  const magnetAxes = axisResponsesOf(MAGNET_AXIS_STEPS, 'magnet');
  const shiftAxes = axisResponsesOf(SHIFT_AXIS_STEPS, 'shift');
  // ÜÇLÜ ÇÖZÜMÜ: eksen → en güçlü sütun (karar `resolveMagnetTriple`ta).
  const triple = resolveMagnetTriple(magnetAxes);

  // Mıknatıs adım(lar)ında BİRLİKTE tepki veren bitişik sütunlar: manyetik
  // kanıtı tek sütunda da olabilir, ama kaç sütunun birlikte oynadığı ölçülür.
  const magnetHit = (i) => Object.values(magnetAxes)
    .some((arr) => !!arr?.[i]?.available && arr[i].peakZ >= PROBE_LIMITS.responseZ);
  let magnetGroup = 0;
  let run = 0;
  for (let i = 0; i < firstWidth; i += 1) {
    if (magnetHit(i)) {
      run += 1;
      magnetGroup = Math.max(magnetGroup, run);
    } else {
      run = 0;
    }
  }

  // Her sütun için en iyi dönüş çifti: süpürme + tutarlılık + büyüklük CV'si.
  const orientationPartner = Array.from({ length: firstWidth }, () => null);
  if (stimulusAvailable('rotate')) {
    for (let a = 0; a < firstWidth; a += 1) {
      let best = null;
      for (let b = 0; b < firstWidth; b += 1) {
        if (a === b) continue;
        const sweep = pairSweep(stepWindows.rotate, a, b);
        if (!sweep) continue;
        if (sweep.moved < 5) continue;
        if (sweep.sweepDeg < PROBE_LIMITS.rotateSweepDeg) continue;
        if (sweep.consistency < PROBE_LIMITS.rotateConsistency) continue;
        // Anlamlı bacak sayısı: çevir+geri getir iki bacaktır; dağınık sallanma
        // çok bacak üretir (uydurma "dönüş" yok).
        if (sweep.legs > PROBE_LIMITS.rotateMaxLegs) continue;
        if (sweep.amplitudeCv === null || sweep.amplitudeCv > PROBE_LIMITS.rotateAmplitudeCv) continue;
        if (sweep.contribution < PROBE_LIMITS.rotateMinContribution) continue;
        // Eşleşme BÜYÜKLÜĞÜ EN SABİT çiftle kurulur: tek yönlü bir sayaç/ramp,
        // dönen bir sütunla eşleşince de "dönüş" gibi görünür (ölçüldü: sayaç
        // sütunu 105° süpürme veriyordu) — büyüklük CV'si bunu ayırır.
        const better = !best
          || sweep.amplitudeCv < best.sweep.amplitudeCv - 1e-9
          || (Math.abs(sweep.amplitudeCv - best.sweep.amplitudeCv) <= 1e-9
            && sweep.sweepDeg > best.sweep.sweepDeg);
        if (better) best = { partner: b, sweep };
      }
      if (best) orientationPartner[a] = best;
    }
  }

  const columns = [];
  for (let i = 0; i < firstWidth; i += 1) {
    const base = baseStats[i];
    const name = nameOf(i);
    const constant = base.min !== null && base.min === base.max;
    const counter =
      !constant
      && base.n >= PROBE_LIMITS.minStanceRows
      && directionConsistency(stanceRows.map((row) => row[i])) >= PROBE_LIMITS.counterConsistency
      && base.unique / base.n >= PROBE_LIMITS.counterUniqueRatio;

    // Eksen bazında ölçülen tepkiler (eksen penceresi yoksa eski tek pencere
    // `magnet`/`shift` altında döner — eksen harfi YOK).
    const magnetAxisList = Object.entries(magnetAxes)
      .map(([id, list]) => ({ id, axis: stepAxisLetter(id), response: list?.[i] }));
    const shiftAxisList = Object.entries(shiftAxes)
      .map(([id, list]) => ({ id, axis: stepAxisLetter(id), response: list?.[i] }));
    const magnetHits = magnetAxisList.filter((e) => magnetResponseQualifies(e.response));
    const shiftHits = shiftAxisList.filter((e) => positionResponseQualifies(e.response));
    // "En güçlü" pencere: gerekçeyi bu satır taşır (sayı seçilir, uydurulmaz).
    const strongest = (list) => list.reduce(
      (best, item) => (!best || (item.response?.peakZ ?? 0) > (best.response?.peakZ ?? 0) ? item : best),
      null,
    );
    const magnetTop = strongest(magnetHits.length ? magnetHits : magnetAxisList);
    const shiftTop = strongest(shiftHits.length ? shiftHits : shiftAxisList);
    const rMagnet = magnetTop?.response || null;
    const rShift = shiftTop?.response || null;
    const rHeat = heat[i];
    const partnerInfo = orientationPartner[i];

    let identity = IDENTITIES.UNKNOWN;
    let reason = '';
    let partner = null;
    let axis = '';

    const magnetStrong = magnetHits.length > 0;
    const allMagnetResponses = magnetAxisList.map((e) => e.response);
    const allShiftResponses = shiftAxisList.map((e) => e.response);

    // ── 1) Sabit: duruşta hiç değişmedi ve hiçbir uyaran oynatmadı.
    if (constant) {
      const movedSomewhere = [...allMagnetResponses, ...allShiftResponses, rHeat]
        .some((r) => r?.available && r.peakZ >= PROBE_LIMITS.responseZ);
      if (!movedSomewhere) {
        identity = IDENTITIES.CONSTANT;
        reason = `duruşta hep aynı değer (${fmt(base.median, 0)}) · hiçbir adımda değişmedi`;
      }
    }

    // ── 2) Sayaç: duruşta her satırda tek yönde ilerliyor (zaman/paket sayacı).
    if (identity === IDENTITIES.UNKNOWN && counter) {
      identity = IDENTITIES.COUNTER;
      reason =
        `duruşta tek yönde ilerledi (%${fmt(directionConsistency(stanceRows.map((row) => row[i])) * 100, 0)} · ${base.unique} farklı değer / ${base.n} satır)`
        + ` · aralık ${fmt(base.min, 0)}…${fmt(base.max, 0)}`;
    }

    // ── 3) Manyetik: bir eksende tepki verdi ve uyaran bitince DÖNDÜ.
    if (identity === IDENTITIES.UNKNOWN && magnetStrong) {
      identity = IDENTITIES.MAGNETIC;
      // Eksen YALNIZ üçlü çözümü bu sütunu bu eksene yazdıysa yazılır.
      axis = triple.ok ? (triple.axisOf[i] || '') : '';
      const axisBit = axis
        ? ` · eksen ${axis} (kendi ekseninde ${fmt(triple.dominance[i], 1)}× baskın)`
        : (Object.keys(magnetAxes).length > 1 ? ' · eksen çözülmedi' : '');
      reason =
        `mıknatıs adımında ${rMagnet.excursions} ayrı sıçrama, tepe sapma z ${fmt(rMagnet.peakZ, 0)} (taban MAD ${fmt(base.mad, 2)})`
        + ` · uyaran bitince döndü (kalan ${fmt(rMagnet.keepRatio * 100, 0)}%)`
        + axisBit
        + (magnetGroup > 1 ? ` · aynı adımda ${magnetGroup} bitişik sütun birlikte` : '');
    }

    // ── 4) Yön vektörü: çevirmede çiftiyle birlikte tek yönde süpürdü.
    if (identity === IDENTITIES.UNKNOWN && partnerInfo) {
      identity = IDENTITIES.ORIENTATION;
      partner = partnerInfo.partner;
      reason =
        `çevirme adımında ${nameOf(partnerInfo.partner)} ile birlikte ${fmt(partnerInfo.sweep.sweepDeg, 0)}° döndü`
        + ` (${partnerInfo.sweep.legs} bacak)`
        + ` · dönüş yönü tutarlılığı %${fmt(partnerInfo.sweep.consistency * 100, 0)}`
        + ` · büyüklük CV %${fmt((partnerInfo.sweep.amplitudeCv ?? 0) * 100, 0)}`;
    }

    // ── 5) Konum: bir kaydırma EKSENİNDE kalıcı ve tek yönlü yer değiştirdi.
    if (identity === IDENTITIES.UNKNOWN && rShift?.available) {
      if (shiftHits.length) {
        identity = IDENTITIES.POSITION;
        // Dik iki yönde de kalıcıysa eksen AYRILMAZ (eğik kaydırma ya da ortak mod).
        const axes = shiftHits.map((e) => e.axis).filter(Boolean);
        axis = shiftHits.length === 1 ? (axes[0] || '') : '';
        // Eksen yoksa (eski tek pencere / tek yön) cümleye BOŞ parça eklenmez.
        const where = axis
          ? `${axis} yönünde `
          : (axes.length > 1 ? 'iki yönde de (X ve Y) ' : '');
        const others = shiftAxisList
          .filter((e) => e.response?.available && e !== rShift && e.response !== rShift)
          .map((e) => `${e.axis || ''} yönünde kalıcı değil (z ${fmt(Math.abs(e.response.retainedZ), 0)})`)
          .join(' · ');
        reason =
          `kaydırma adımında ${where}kalıcı ${fmt(Math.abs(rShift.retainedZ), 0)}× taban sapması yer değiştirme`
          + ` · yol verimi %${fmt(rShift.efficiency * 100, 0)}`
          + (others ? ` · ${others}` : '');
        if (!axis && axes.length > 1) reason += ' — eksen ayrılmadı';
      } else if (rShift.peakZ >= PROBE_LIMITS.responseZ) {
        // Hareket tepkisi: cihaz oynadı ama ölçüm AYNI yere dönmedi/kalmadı.
        identity = IDENTITIES.MOTION;
        reason =
          `kaydırma adımında tepe sapma z ${fmt(rShift.peakZ, 0)} ama kalıcı değil (tepenin %${fmt(rShift.keepRatio * 100, 0)}'i)`
          + ' — hareket tepkisi, yer değiştirme kanıtı değil';
      }
    }

    // ── 6) Termal: ısıtma adımında yavaş ve KALICI kaydı.
    if (identity === IDENTITIES.UNKNOWN && rHeat?.available) {
      const retained = Math.abs(rHeat.retainedZ) >= PROBE_LIMITS.retainedZ;
      if (retained) {
        identity = IDENTITIES.THERMAL;
        reason =
          `ısıtma adımında yavaş kayma z ${fmt(rHeat.retainedZ, 0)} · kalıcı (kalan ${fmt(rHeat.keepRatio * 100, 0)}%)`
          + ` · taban MAD ${fmt(base.mad, 2)}`;
      }
    }

    // ── 7) Kanıt yok: en büyük tepkiler SEBEP olarak yazılır (kimlik uydurulmaz).
    if (identity === IDENTITIES.UNKNOWN) {
      const bits = [];
      const best = (label, r) => {
        if (!r?.available) {
          bits.push(`${label} ölçülmedi`);
          return;
        }
        bits.push(`${label} z ${fmt(Math.max(r.peakZ, Math.abs(r.retainedZ)), 0)}`);
      };
      best('mıknatıs', rMagnet);
      best('kaydırma', rShift);
      best('ısıtma', rHeat);
      if (rMagnet?.available && rMagnet.excursions > 0) {
        bits.push(`mıknatıs sıçraması ${rMagnet.excursions} (en az ${PROBE_LIMITS.magnetMinExcursions} gerekir)`);
      }
      if (!stimulusAvailable('rotate')) bits.push('çevirme ölçülmedi');
      reason = `eşik üstü tepki yok (${bits.join(' · ')})`;
    }

    columns.push({
      index: i,
      name,
      identity,
      label: IDENTITY_LABELS[identity],
      reason,
      partner,
      // Ölçülen eksen (X/Y/Z) — yalnız eksen ayrımı KANITLANDIYSA dolu.
      axis,
      base: {
        median: base.median,
        mad: base.mad,
        min: base.min,
        max: base.max,
        unique: base.unique,
      },
      responses: {
        rotate: rotate[i],
        magnet: rMagnet,
        shift: rShift,
        heat: rHeat,
        // Eksen bazında ham ölçüm: panel/rapor "hangi eksende ne görüldü"
        // sorusunu buradan cevaplar, ikinci hesap yapmaz.
        magnetAxes: magnetAxisList.map((e) => ({
          id: e.id,
          axis: e.axis,
          peakZ: e.response?.available ? e.response.peakZ : null,
          retainedZ: e.response?.available ? e.response.retainedZ : null,
          excursions: e.response?.available ? e.response.excursions : null,
        })),
        shiftAxes: shiftAxisList.map((e) => ({
          id: e.id,
          axis: e.axis,
          retainedZ: e.response?.available ? e.response.retainedZ : null,
          efficiency: e.response?.available ? e.response.efficiency : null,
        })),
      },
    });
  }

  const counts = {};
  for (const column of columns) counts[column.identity] = (counts[column.identity] || 0) + 1;

  const noteBits = [];
  const missing = steps.filter((step) => !step.available);
  for (const step of missing) {
    noteBits.push(
      `ölçülemeyen adım: ${step.label} (${step.samples}/${step.id === 'stance' ? PROBE_LIMITS.minStanceRows : PROBE_LIMITS.minRows} satır) — bu adımın kanıtı kullanılmadı`,
    );
  }
  if (magnetGroup > 3) {
    // Ölçülen durum: mıknatıs bir sütun üçlüsünü değil bitişik bir KÜMEYİ
    // oynatıyor → eksen ayrımı bu koşumda kanıtlanamaz. Cümle hem ne olduğunu
    // hem ne yapılacağını yazar (operatör "ne değiştireyim" sorusunu ekranda görsün).
    noteBits.push(
      `mıknatısa ${magnetGroup} bitişik sütun tepki verdi — tek üçlü beklenirdi; `
      + 'mıknatısı her eksende TEK yönden ve daha uzaktan yaklaştırıp tekrar koş',
    );
  }
  // EKSEN NOTLARI: eksen ayrımı başarısızsa sebebi yazılır; başarılıysa
  // hangi eksenin hangi sütuna düştüğü zaten satırlarda.
  if (Object.keys(magnetAxes).length > 1 && !triple.ok) {
    noteBits.push(`mıknatıs eksenleri ayrışmadı: ${triple.reason}`);
  }
  if (legacyUsed.length) {
    noteBits.push(
      `eski tek pencere kullanıldı (${legacyUsed.join(', ')}) — eksen ayrımı yok`,
    );
  }
  if (!noteBits.length) noteBits.push('tüm adımlar ölçüldü');

  const result = {
    measured: true,
    reason: '',
    width: firstWidth,
    rows: stanceRows.length,
    steps,
    columns,
    counts,
    noteText: noteBits.join(' · '),
    tableLines: [],
    summaryText: '',
    roleHintText: '',
    // EKSEN BANT ölçümü: panel/rapor "hangi eksen ne kadar baskın, eşik nerede"
    // sorusunu buradan okur — ikinci hesap yok.
    axisBand: triple.band || null,
    axisGateText: triple.band ? axisGateText(triple.band) : '',
    // Kalibrasyon önerisi de AYNI banttan (panel kendi eşiğini hesaplamaz).
    axisCalibrationText: triple.band
      ? axisCalibrationText(triple.band, { current: PROBE_LIMITS.magnetAxisDominance })
      : '',
  };
  result.tableLines = probeTableLines(result);
  result.summaryText = probeSummaryText(result);
  result.roleHintText = probeRoleHintText(result);
  return result;
}

/** Sütun başına tek satır: `#4 · manyetik — <ölçülen gerekçe>`. */
export function probeTableLines(result) {
  const columns = Array.isArray(result?.columns) ? result.columns : [];
  return columns.map(
    (column) => `#${column.index + 1} · ${column.label} — ${column.reason}`,
  );
}

/** Sayaç özeti: `12 sütun · manyetik 3 · yön vektörü 2 …` (sıfır kovalar yazılmaz). */
export function probeSummaryText(result) {
  const columns = Array.isArray(result?.columns) ? result.columns : [];
  if (!columns.length) return PROBE_NO_MEASUREMENT;
  const counts = result?.counts || {};
  const parts = [`${columns.length} sütun`];
  for (const identity of IDENTITY_ORDER) {
    const n = Number(counts[identity]) || 0;
    if (!n) continue;
    parts.push(`${IDENTITY_LABELS[identity].split(' (')[0]} ${n}`);
  }
  return parts.join(' · ');
}

/**
 * Eşleme ADAYI — karar değil: kimliği ölçülmüş sütunlardan hangisi hangi role
 * benzeyebilir.
 *
 * Eksen ayrımı ÖLÇÜLDÜYSE aday ekseniyle yazılır (`Konum X ← #10 · Konum Y ← #12`,
 * `Manyetik Bx/By/Bz ← #1 / #2 / #3`); ayrılmadıysa metin bunu söyler — "sıra
 * ayrılmaz" cümlesi artık yalnız kanıt yokken çıkar.
 */
export function probeRoleHintText(result) {
  const columns = Array.isArray(result?.columns) ? result.columns : [];
  if (!columns.length) return '';
  const of = (identity) => columns.filter((c) => c.identity === identity);
  const bits = [];

  const positions = of(IDENTITIES.POSITION);
  const axisTag = (c) => (c.axis ? `${c.axis} ` : '');
  if (positions.length === 1) {
    bits.push(`Konum ${axisTag(positions[0])}← #${positions[0].index + 1}`);
  } else if (positions.length > 1) {
    const byAxis = positions.filter((c) => c.axis);
    if (byAxis.length === positions.length) {
      // Sıra ölçüldü: eksen harfi doğrudan role yazılır.
      bits.push(`Konum ${byAxis.map((c) => `${c.axis} ← #${c.index + 1}`).join(' · ')}`);
    } else {
      bits.push(
        `Konum ← ${positions.map((c) => `#${c.index + 1}`).join(', ')} (X/Y sırası bu testle ayrılmadı)`,
      );
    }
  }

  const magnetics = of(IDENTITIES.MAGNETIC);
  if (magnetics.length) {
    const withAxis = magnetics.filter((c) => c.axis);
    if (withAxis.length === magnetics.length && magnetics.length <= 3) {
      const ordered = [...withAxis].sort((a, b) => a.axis.localeCompare(b.axis));
      bits.push(
        `Manyetik ${ordered.map((c) => `B${c.axis.toLowerCase()} ← #${c.index + 1}`).join(' · ')}`,
      );
    } else {
      const names = magnetics.slice(0, 3).map((c) => `#${c.index + 1}`);
      bits.push(
        names.length === 1
          ? `Manyetik B ← ${names[0]} (tek bileşen)`
          : `Manyetik Bx/By/Bz ← ${names.join(' / ')} (eksen ayrılmadı, sıra |B|'yi değiştirmez)`,
      );
    }
  }
  return bits.length ? `eşleme adayı: ${bits.join(' · ')}` : '';
}

/**
 * Koşu satırı: `Adım 2/8 · 90° çevir · 6,4/12 s · 143 satır`.
 * Toplam adım sayısı `IDENTITY_STEPS`ten gelir (protokol büyüdükçe kendiliğinden).
 */
export function probeRunText({ index = 0, total = IDENTITY_STEPS.length, step = null, elapsedSec = 0, samples = 0 } = {}) {
  if (!step) return '';
  const n = Math.max(0, Math.min(total, Math.round(Number(index) + 1)));
  return `Adım ${n}/${total} · ${step.label} · ${fmt(elapsedSec, 1)}/${fmt(step.seconds, 0)} s · ${Math.max(0, Math.round(samples))} satır`;
}
