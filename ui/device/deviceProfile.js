/**
 * deviceProfile.js — cihaz PROFİLİ: ad · alan eşlemesi · birim · alan ölçüsü.
 *
 * Neden ayrı modül: aynı cihaz her bağlantıda elle eşleniyordu (12 kanallı bir
 * akışta beş rolü her seferinde seçmek) ve birim/alan ölçüsü oturumlar arasında
 * yaşamıyordu. Profil bu üç bilgiyi TEK kayıtta tutar; panel bağlanınca aynı
 * kaydı uygular. Rol kimlikleri `fieldRoles.js`ten, birim kümesi buradan gelir —
 * ikinci bir rol listesi ya da ikinci bir eşleme deposu yazılmaz.
 *
 * Dürüstlük kuralları:
 *  - HAZIR profil yalnız ÖLÇÜLEN akışla eşleşirse uygulanır: başlıksız
 *    `#1…#N` adları ve N = 12. Başka bir cihazın 12 sütunlu akışına
 *    uygulanmaz (adlar farklıysa eşleşme yok).
 *  - Hazır profilin zorunlu sütunlarından biri akışta yoksa profil ÜRETİLMEZ
 *    (yarım eşleme yanlış harita üretirdi).
 *  - Geçersiz birim/alan ölçüsü saklanmaz; alan ölçüsü bilinmiyorsa `null`
 *    kalır (eski 4 × 5 varsayılanı 0.4.355'te kaldırılmıştı).
 */

import {
  FIELD_ROLES,
  applyFieldRoles,
  fieldRoleKey,
  isRoleMapComplete,
  normaliseFieldRoles,
  normaliseRoleLabels,
  rolesAssignmentText,
} from './fieldRoles.js';
import { MONITOR_ROLE_PRESET } from './channelRoles.js';

/** Profilde saklanabilen koordinat birimleri (`deviceUnits` bilinen değerleri). */
export const PROFILE_UNITS = Object.freeze(['m', 'cm', 'mm', 'raw']);

/** Profil adı en fazla bu kadar karakter taşır (panel tek satır basar). */
export const PROFILE_LABEL_MAX = 60;

/** Birim yoksa panelin yazdığı sözcük — "m" iddia edilmez. */
export const PROFILE_NO_UNIT_TEXT = 'birim belirtilmedi';

/**
 * HAZIR profiller — yalnız ölçülen akışla eşleşince devreye girer.
 *
 * `votex-ble-12`: operatörün gerçek ham dökümünde ölçüldü (12 alanlı başlıksız
 * satırlar; `#2/#3` bu profilde KONUM rolüdür, `#4–#6` hareketle salınan
 * manyetik). Operatör sırayı onayladı (21 Ekim 2026) ve birimi cm, alanı
 * 4 × 3 m verdi. Yeni bir cihaz eklenecekse sıra O CİHAZIN kılavuzundan gelir.
 *
 * TUZAK (0.4.424'te ölçüldü): bu sıra "konum" DER demek değildir — arşivdeki
 * 10 kaydın 10'unda `#2/#3` çifti **sabit büyüklüklü** (1 002–1 046, CV
 * %1,5–7,0) bir vektördür, yani yürüyüş değil **eğim/yönelim**. Rol eşlemesi bu
 * yüzden SİLİNMEZ (kapı hangi sütunu ölçeceğini buradan bilir); çiftin gerçekten
 * konum olup olmadığı her veride ölçülür (`ui/device/positionSource.js`) ve
 * reddedilirse harita çizilmez. Bu yorumu "kanıt" diye okuma.
 */
export const BUILTIN_DEVICE_PROFILES = Object.freeze([
  Object.freeze({
    id: 'votex-ble-12',
    label: 'Votex 12 kanallı BLE',
    /** Eşleşme kanıtı: başlıksız akışın alan sayısı. */
    match: Object.freeze({ arity: 12 }),
    // 12 kanalın TAMAMI tanımlı gelir: veri hattı rolleri + eğim/yön/lidar/sabit
    // tanım rolleri. Tanım rolleri sütun adını değiştirmez; eşleme ekranında
    // #7–#11 "tanımsız" kalmasın diye hazır profilden gelir.
    roles: Object.freeze({ ...MONITOR_ROLE_PRESET }),
    // Tanım rollerinin varsayılan serbest etiketleri. Operatör bunları
    // değiştirebilir; değişiklik profilde `roleLabels` olarak korunur.
    roleLabels: Object.freeze({
      raw: 'Ham / Genel',
      tilt_x: 'Eğim X',
      tilt_y: 'Eğim Y',
      heading_x: 'Yön X',
      heading_y: 'Yön Y',
      heading_z: 'Yön Z',
      constant: 'Sabit / Rezerve',
    }),
    unit: 'cm',
    fieldWidthM: 4,
    fieldLengthM: 3,
  }),
]);

function positiveOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function cleanUnit(value) {
  const unit = String(value ?? '').trim().toLowerCase();
  return PROFILE_UNITS.includes(unit) ? unit : '';
}

/**
 * Profili doğrular/normalize eder. Bilinmeyen rol atılır (`normaliseFieldRoles`),
 * geçersiz birim boşalır, geçersiz alan ölçüsü `null` olur.
 *
 * @param {object|null} input
 * @returns {{label:string, roles:Record<string,string>, unit:string,
 *   fieldWidthM:number|null, fieldLengthM:number|null, updatedAt:string}}
 */
export function normaliseDeviceProfile(input) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    label: String(src.label ?? '').trim().slice(0, PROFILE_LABEL_MAX),
    roles: normaliseFieldRoles(src.roles).roles,
    roleLabels: normaliseRoleLabels(src.roleLabels),
    unit: cleanUnit(src.unit),
    fieldWidthM: positiveOrNull(src.fieldWidthM),
    fieldLengthM: positiveOrNull(src.fieldLengthM),
    updatedAt: String(src.updatedAt ?? '').trim(),
  };
}

/** Profil boş mu? (rol/birim/alan/ad hiçbiri yok → kayıt silinir.) */
export function deviceProfileIsEmpty(profile) {
  const p = normaliseDeviceProfile(profile);
  return (
    !p.label &&
    Object.keys(p.roles).length === 0 &&
    Object.keys(p.roleLabels).length === 0 &&
    !p.unit &&
    p.fieldWidthM === null &&
    p.fieldLengthM === null
  );
}

/**
 * Akış envanterine uyan HAZIR profil (yoksa `null`).
 *
 * Eşleşme kanıtı yalnız ÖLÇÜLENDEN gelir: sütun adları başlıksız `#1…#N`
 * dizisi olmalı ve N hazır profilin aritesine eşit olmalı. Zorunlu
 * sütunlardan biri eksikse profil ÜRETİLMEZ.
 *
 * @param {{arity?:number, columns?:string[]}} [inventory]
 */
export function builtinProfileFor({ arity = 0, columns = [] } = {}) {
  const names = Array.isArray(columns) ? columns.map((c) => String(c ?? '')) : [];
  const width = Math.max(0, Math.floor(Number(arity) || names.length));
  if (!names.length || width !== names.length) return null;
  // Başlık adları (x, y, data…) hazır profile EŞLEŞMEZ: sıra iddiası yalnız
  // başlıksız, konum adlarıyla taşınan `#N` akışı içindir.
  const headerless = names.every((name, i) => name === `#${i + 1}`);
  if (!headerless) return null;
  const preset = BUILTIN_DEVICE_PROFILES.find((p) => p.match.arity === width);
  if (!preset) return null;
  const roles = {};
  for (const [role, field] of Object.entries(preset.roles)) {
    if (!names.includes(field)) return null; // yarım eşleme yazılmaz
    roles[role] = field;
  }
  return normaliseDeviceProfile({
    label: preset.label,
    roles,
    roleLabels: preset.roleLabels,
    unit: preset.unit,
    fieldWidthM: preset.fieldWidthM,
    fieldLengthM: preset.fieldLengthM,
  });
}

/**
 * KAYITLI profili hazır 12 kanal tanımıyla tamamlar.
 *
 * Neden: eski profiller #1/#7–#11 tanım rollerini taşımıyordu ve eşleme
 * ekranında "tanımsız" kalıyordu. Yalnız EKSİK TANIM rollerini ekler; veri
 * hattı rolleri (x/y/B/value) ve operatörün kendi etiketleri DEĞİŞMEZ.
 * Kanıt yoksa (akış başlıksız 12 kanal değilse) hiçbir şey eklenmez.
 *
 * @returns {{profile:object, added:string[]}}
 */
export function repairDefinitionRoles(profile, inventory = {}) {
  const p = normaliseDeviceProfile(profile);
  const builtin = builtinProfileFor(inventory);
  if (!builtin) return { profile: p, added: [] };
  const roles = { ...p.roles };
  const roleLabels = { ...p.roleLabels };
  const added = [];
  for (const role of FIELD_ROLES) {
    if (role.canonical !== null) continue;
    if (roles[role.id] || !builtin.roles[role.id]) continue;
    roles[role.id] = builtin.roles[role.id];
    added.push(role.id);
    if (!roleLabels[role.id] && builtin.roleLabels[role.id]) {
      roleLabels[role.id] = builtin.roleLabels[role.id];
    }
  }
  return {
    profile: added.length
      ? normaliseDeviceProfile({ ...p, roles, roleLabels })
      : p,
    added,
  };
}

/**
 * KAYIT İÇİN EŞLEME + BİRİM — oynatma kaydı hangi sözlükle çözecek?
 *
 * Neden gerekli (0.4.392): kayıt HAM bayttır, sütun başlığı taşımaz (12 alanlı
 * akış `#1…#12` olur). Anlamı cihazın eşlemesindedir. Panel bunu canlı
 * bağlantının cihazından okuyordu (`currentFieldRoles`); oynatma ise tanım
 * gereği cihaz KAPALIYKEN yapılır → eşleme boş → `resolveLegacyFieldColumns`
 * null → 0 nokta ("ölçüm noktası okunamadı"). Birim de hiç aktarılmıyordu.
 *
 * Kanıt sırası (güçlüden zayıfa):
 *  1. `profile` — eksiz anahtar (`serial:COM5`) cihazı TANIMLIYOR ve kayıtlı bir
 *     profili varsa o (roller + birim); yoksa o cihazın kayıtlı rol eşlemesi.
 *  2. `profile` — kaydın sütunları BAŞLIKSIZ `#1…#N` ve `N` ölçülen hazır
 *     profile uyuyorsa o profil (roller + birim + alan). Kanıt kaydın
 *     KENDİSİNDEN: başlık yok, alan sayısı eşleşiyor (`builtinProfileFor`).
 *  3. `roles` — aynı taşımada TEK kayıtlı eşleme (BLE künyesinde ad yok; cihaz
 *     kimliği bilinmiyor, bu yüzden hazır profilden SONRA gelir).
 *  4. `none` — eşleme yok/belirsiz: nokta üretilmez, sebep yazılır.
 *
 * KAPI: bir eşleme ancak BU kaydın sütunlarıyla çözülüyorsa kabul edilir
 * (`applyFieldRoles`). Başka cihazın adlı eşlemesi başlıksız kayda uygulanırsa
 * nokta üretmez ama "eşleme uygulandı" notu yazardı — yanıltıcı not yerine
 * sıradaki adaya geçilir.
 *
 * @param {{transport?:string, port?:string, columns?:string[],
 *   savedRoles?:Object, savedProfiles?:Object,
 *   recordedRoles?:Object|null, recordedUnit?:string, recordedKey?:string}} [input]
 *   `recorded*`: KAYIT KÜNYESİNDEKİ çözüm izleri (0.4.531). Kayıt anındaki
 *   eşleme — ortam sonradan değişse de kayıt kendi çözümüyle açılır; sütunlara
 *   uymuyorsa ADAY DEĞİLDİR (yanlış eşlemeyle nokta üretmek yerine sıradaki
 *   adaya geçilir).
 * @returns {{roles:Object, unit:string, source:'recording'|'profile'|'roles'|'none',
 *   key:string, label:string, reason:string}}
 */
export function recordingDeviceMapping({
  transport = '',
  port = '',
  columns = [],
  savedRoles = {},
  savedProfiles = {},
  recordedRoles = null,
  recordedUnit = '',
  recordedKey = '',
} = {}) {
  const none = (reason) => ({ roles: {}, unit: '', source: 'none', key: '', label: '', reason });
  const roleMaps = savedRoles && typeof savedRoles === 'object' ? savedRoles : {};
  const profiles = savedProfiles && typeof savedProfiles === 'object' ? savedProfiles : {};
  const names = Array.isArray(columns) ? columns.map((c) => String(c ?? '')) : [];
  // Sütun bilgisi yoksa kapı uygulanamaz (kanıt yok, eleme de yok).
  const fits = (roles) => {
    if (!isRoleMapComplete(roles)) return false;
    if (!names.length) return true;
    return !!applyFieldRoles(names, roles)?.ok;
  };
  // 0. KAYIT KÜNYESİ (0.4.531): kayıt anında kullanılan eşleme. En güçlü kanıt —
  // kaydı çözen eşlemenin ta kendisi; yalnız sütunlara UYUYORSA kullanılır.
  if (fits(recordedRoles)) {
    return {
      roles: normaliseFieldRoles(recordedRoles).roles,
      unit: String(recordedUnit ?? '').trim(),
      source: 'recording',
      key: String(recordedKey ?? '').trim(),
      label: '',
      reason: 'kayıt künyesindeki çözüm izleri (kayıt anındaki eşleme)',
    };
  }

  // 1. Künye cihazı TANIMLIYOR (seri port): birebir profil ya da eşleme.
  const exactKey = fieldRoleKey(transport, port);
  if (exactKey) {
    const wanted = exactKey.toLowerCase();
    const profileKey = Object.keys(profiles).find((k) => k.toLowerCase() === wanted);
    if (profileKey) {
      const profile = normaliseDeviceProfile(profiles[profileKey]);
      if (fits(profile.roles)) {
        return {
          roles: { ...profile.roles },
          unit: profile.unit,
          source: 'profile',
          key: profileKey,
          label: profile.label,
          reason: '',
        };
      }
    }
    const roleKey = Object.keys(roleMaps).find((k) => k.toLowerCase() === wanted);
    if (roleKey) {
      const roles = normaliseFieldRoles(roleMaps[roleKey]).roles;
      if (fits(roles)) {
        return { roles, unit: '', source: 'roles', key: roleKey, label: '', reason: '' };
      }
    }
  }

  // Kaydın kendi sütunları ölçülen hazır profile uyuyor mu? (başlıksız + arite)
  // Bu kanıt KAYDIN BAYTLARINDAN gelir; "aynı taşımada tek eşleme" yalnız
  // taşımaya dayanan zayıf bir çıkarımdır (kayıtta cihaz adı yok) — bu yüzden
  // hazır profil önce gelir: 12 kanallı kayda başka bir cihazın elle yazılmış
  // eşlemesi (ör. `x_pos=#1`, sayaç sütunu) uygulanırsa noktalar metre uzayında
  // anlamsız konumlara dağılır.
  const builtin = builtinProfileFor({ arity: names.length, columns: names });
  if (builtin) {
    return {
      roles: { ...builtin.roles },
      unit: builtin.unit,
      source: 'profile',
      key: 'votex-ble-12',
      label: builtin.label,
      reason: `kayıtta sütun başlığı yok — ölçülen ${names.length} kanallı hazır profil (${builtin.label}) uygulandı`,
    };
  }

  // Cihaz kimliği TAŞIMIYORSA (BLE künyesinde ad yok / port yok): aynı taşımada
  // TEK kayıtlı eşleme kullanılır (kaydın sütunlarıyla çözülüyorsa).
  const media = String(transport ?? '').trim().toLowerCase();
  const t = media === 'serial' ? 'serial' : media ? 'ble' : '';
  const sameRoles = t
    ? Object.keys(roleMaps).filter((k) =>
      k.toLowerCase().startsWith(`${t}:`) &&
      fits(normaliseFieldRoles(roleMaps[k]).roles))
    : [];
  // KAPI (ölçüldü 06.12.2026): künye cihazı TANIMLIYORSA (serial:COM3) başka
  // portun profili bu kayda YAZILMAZ. `serial:COM4` profili, COM3 kaydına
  // `mappingKey: serial:COM4` olarak düşüyordu — kimlik yanlış etiketleniyordu.
  if (!exactKey && sameRoles.length === 1) {
    return {
      roles: normaliseFieldRoles(roleMaps[sameRoles[0]]).roles,
      unit: '',
      source: 'roles',
      key: sameRoles[0],
      label: '',
      reason: `kayıtta cihaz adı yok — ${t} için tek kayıtlı eşleme (${sameRoles[0]}) uygulandı`,
    };
  }
  if (exactKey) {
    return none(
      `${exactKey} için kayıtlı alan eşlemesi yok — başka cihazın eşlemesi uygulanmadı (CİHAZ BAĞLANTISI'nda eşlemeyi kaydedin)`,
    );
  }

  // Hiçbir aday kalmadı: sebep ÖLÇÜLENDEN yazılır, nokta uydurulmaz.
  if (!t) {
    return none('kayıtta taşıma bilgisi yok (künye okunamadı) — alan eşlemesi uygulanamadı');
  }
  const same = Object.keys(roleMaps).filter((k) => k.toLowerCase().startsWith(`${t}:`));
  if (sameRoles.length > 1) {
    return none(`${sameRoles.length} kayıtlı ${t} eşlemesi var (${sameRoles.join(', ')}) — hangisinin bu kayda ait olduğu belirsiz`);
  }
  if (!same.length) {
    return none(
      `kayıtta alan eşlemesi yok — ${t} için kayıtlı eşleme bulunamadı (CİHAZ BAĞLANTISI'nda eşlemeyi kaydedin)`,
    );
  }
  return none(
    `${t} için kayıtlı eşleme (${same.join(', ')}) bu kaydın sütunlarıyla eşleşmedi — nokta üretilmedi`,
  );
}

/** Alan ölçüsü metni: `4 × 3 m` ya da `alan belirtilmedi`. */
export function profileFieldText(profile) {
  const p = normaliseDeviceProfile(profile);
  if (p.fieldWidthM === null || p.fieldLengthM === null) return 'alan belirtilmedi';
  const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))));
  return `${fmt(p.fieldWidthM)} × ${fmt(p.fieldLengthM)} m`;
}

/** Profil özeti (`profil:` öneki YOK — başlığı çağıran yazar). */
export function profileSummaryText(profile) {
  const p = normaliseDeviceProfile(profile);
  const bits = [p.label || '(adsız)'];
  const roles = rolesAssignmentText(p.roles, p.roleLabels);
  if (roles) bits.push(roles);
  bits.push(p.unit ? `birim ${p.unit}` : PROFILE_NO_UNIT_TEXT);
  bits.push(profileFieldText(p));
  return bits.join(' · ');
}

/**
 * Profil durum satırı — TEK metin kaynağı (panel cümle kurmaz).
 *
 * @param {object|null} profile
 * @param {{deviceKey?:string}} [options]
 */
export function profileStatusText(profile, { deviceKey = '' } = {}) {
  const p = normaliseDeviceProfile(profile);
  const hasProfile =
    !!p.label ||
    Object.keys(p.roles).length > 0 ||
    Object.keys(p.roleLabels).length > 0 ||
    !!p.unit ||
    p.fieldWidthM !== null;
  if (!hasProfile) {
    return deviceKey
      ? `profil yok — ${deviceKey} için eşleme elle yapılır`
      : 'profil yok — bağlanınca cihaz anahtarıyla kaydedilir';
  }
  return `profil: ${profileSummaryText(p)}`;
}
