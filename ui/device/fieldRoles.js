/**
 * fieldRoles.js — cihaz alanlarını ÖLÇÜM ROLLERİNE eşleme (saf + testli).
 *
 * Neden gerekli: cihaz üreticileri sütunları `x, y, z, data` gibi genel adlarla
 * gönderir; analiz hattı ise `bx/by/bz` (manyetik) + `x_coords/y_coords`
 * (konum) ister. Varsayılan çözüm (`btStream.resolveLegacyFieldColumns`) cihazın
 * adlandırmasını bilmediğinde harita çizilmez. Operatör burada hangi alanın
 * hangi rol olduğunu BİR KEZ söyler; eşleme cihaz anahtarıyla saklanır
 * (`AppSettings.deviceFieldRoles`) ve her analizde sütun adları kanonik ada
 * çevrilir — Rust ayrıştırıcısı zaten bu adları tanır.
 *
 * Kurallar:
 * - Eksik eşleme YARIM UYGULANMAZ: zorunlu rollerden biri çözülemezse sütunlar
 *   OLDUĞU GİBİ kalır (yarı çevrilmiş tablo sessizce yanlış harita üretirdi)
 *   ve panel eksiği adıyla söyler.
 * - Aynı alan iki role atanamaz; ikinci atama sorun olarak döner.
 * - Uydurma alan/rol YOK: yalnız `FIELD_ROLES` içindeki roller ve akışta
 *   gerçekten görünen alanlar eşlenir; eşlenen alan akışta yoksa `rolesDrift`
 *   bunu söyler.
 */

import { roleChannelWarnings } from './channelRoles.js';

/**
 * Eşlenebilir roller — TEK kaynak (panel düğme/satır üretmez, buradan okur).
 *
 * İki tür rol vardır:
 *  - VERİ HATTI rolleri (`canonical` dolu): sütun kanonik ada çevrilir.
 *  - TANIM rolleri (`canonical: null`): yalnız "bu kanal ne?" sorusunu yanıtlar;
 *    sütun adı DEĞİŞMEZ. Operatör 12 kanallı akışta #7–#9 gibi kanalları da
 *    tanımlayabilsin diye eklendi. `shared: true` olan tanım rolü, aynı alanı
 *    kullanan veri hattı rolüyle (ör. #2 Konum X + Eğim X) birlikte durabilir.
 */
export const FIELD_ROLES = Object.freeze([
  { id: 'x_pos', label: 'Konum X', canonical: 'x_coords', required: true },
  { id: 'y_pos', label: 'Konum Y', canonical: 'y_coords', required: true },
  { id: 'bx', label: 'Manyetik Bx', canonical: 'bx', required: true },
  { id: 'by', label: 'Manyetik By', canonical: 'by', required: true },
  { id: 'bz', label: 'Manyetik Bz', canonical: 'bz', required: true },
  // TEK KANALLI SİNYAL: cihaz üç eksen yerine tek bir büyüklük gönderiyorsa
  // (ör. 14 baytlık GLOBAL 3D çerçevesinde `A1` gibi) B üçlüsü ZORUNLU OLMAKTAN
  // ÇIKAR: |B| = o kanalın değeri. Üç eksen eşlenirse bu rol kullanılmaz; iki
  // yol aynı anda zorunlu tutulmaz (üç eksen varken tek kanalı da istemek
  // operatörü olmayan bir sütun uydurmaya zorlardı).
  { id: 'b_mag', label: 'Manyetik |B| (tek kanal)', canonical: 'b_mag', required: false },
  // Ölçüm değeri belgede taşınır; büyüklük hattı B bileşenlerinden hesaplar.
  { id: 'value', label: 'Ölçüm değeri', canonical: 'value', required: false },
  // Konum Z OPSİYONELDİR: kanıtlanmadıkça uydurulmaz. Eşlenirse metreye
  // çevrilip noktada taşınır ve DAT dışa aktarımına 4. sütun olarak girer
  // (CSV ayrıştırıcı x,y,z,değer okur); eşlenmezse hat eski 3 sütunda kalır.
  { id: 'z_pos', label: 'Konum Z', canonical: 'z_coords', required: false },
  // ── TANIM ROLLERİ (veri hattını değiştirmez) ──
  // 12 kanallı akışta monitörün bildiği kanalların hepsi tanımlanabilsin.
  // `tilt_x/tilt_y` hazır profilde Konum X/Y ile AYNI kanaldır; `shared` bunu
  // çelişki saymaz. Ötekiler kendi kanallarını işaretler.
  // `raw`: #1 gibi ölçülen imzası adlandırılamayan kanal için HAM/GENEL rol.
  // Sensör anlamı UYDURULMAZ; yalnız "bu kanal ham/genel" der.
  { id: 'raw', label: 'Ham / Genel kanal', canonical: null, required: false },
  { id: 'tilt_x', label: 'Eğim X', canonical: null, required: false, shared: true },
  { id: 'tilt_y', label: 'Eğim Y', canonical: null, required: false, shared: true },
  { id: 'heading_x', label: 'Yön X', canonical: null, required: false },
  { id: 'heading_y', label: 'Yön Y', canonical: null, required: false },
  { id: 'heading_z', label: 'Yön Z', canonical: null, required: false },
  { id: 'lidar', label: 'Lidar / Ham sensör', canonical: null, required: false },
  { id: 'constant', label: 'Sabit / Rezerve', canonical: null, required: false },
]);

/** Rol kimlikleri (Rust `set_device_field_roles` da bu listeyi doğrular). */
export const ROLE_IDS = Object.freeze(FIELD_ROLES.map((r) => r.id));

/** Serbest metin etiket taşıyabilen roller (yalnız TANIM rolleri). */
export const LABEL_ROLE_IDS = Object.freeze(
  FIELD_ROLES.filter((r) => r.canonical === null).map((r) => r.id)
);

/** Serbest etiket en fazla bu kadar karakter taşır (tek satır). */
export const ROLE_LABEL_MAX = 48;

/** Zorunlu roller — eksikse eşleme UYGULANMAZ. */
export const REQUIRED_ROLE_IDS = Object.freeze(
  FIELD_ROLES.filter((r) => r.required).map((r) => r.id)
);

/** Rol tanımı (bilinmeyen kimlikte `null`). */
export function roleById(id) {
  return FIELD_ROLES.find((r) => r.id === id) || null;
}

/** Rolün okunur adı (panel kendi sözcüğünü yazmaz). */
export function roleLabel(id, roleLabels = null) {
  const custom = normaliseRoleLabels(roleLabels)[id];
  return custom || roleById(id)?.label || String(id ?? '');
}

const norm = (value) => String(value ?? '').trim();

/**
 * Serbest metin kanal etiketlerini doğrular.
 *
 * Yalnız TANIM rollerine etiket yazılabilir (`canonical: null`): etiket veri
 * hattındaki sütun adını DEĞİŞTİRMEZ, yalnız operatörün okuduğu adı verir.
 * Bilinmeyen/veri hattı rolü ve boş etiket atılır; metin kırpılır ve kısaltılır.
 *
 * @param {Record<string,string>|null|undefined} input
 * @returns {Record<string,string>}
 */
export function normaliseRoleLabels(input) {
  const source = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const role of FIELD_ROLES) {
    if (role.canonical !== null) continue;
    const label = norm(source[role.id]);
    if (!label) continue;
    out[role.id] = Array.from(label).slice(0, ROLE_LABEL_MAX).join('');
  }
  return out;
}

/**
 * Kayıtlı/verilen eşlemeyi doğrular: bilinmeyen rol kimliği ve boş alan atılır,
 * aynı alanın iki role atanması sorun olarak bildirilir (ikincisi atılır).
 *
 * @param {Record<string,string>|null|undefined} input
 * @returns {{ roles: Record<string,string>, problems: Array<{role:string, field:string, reason:string}> }}
 */
export function normaliseFieldRoles(input) {
  const source = input && typeof input === 'object' ? input : {};
  const roles = {};
  const problems = [];
  const usedFields = new Map(); // küçük harf → rol kimliği

  for (const role of FIELD_ROLES) {
    const field = norm(source[role.id]);
    if (!field) continue;
    const key = field.toLowerCase();
    const owner = usedFields.get(key);
    if (owner) {
      // Tanım rolü, veri hattı rolüyle AYNI kanalı işaretleyebilir (#2 hem
      // Konum X hem Eğim X). İki veri hattı rolü ya da iki tanım rolü aynı
      // alanı alamaz.
      const ownerRole = roleById(owner);
      if (role.shared === true && ownerRole && ownerRole.shared !== true) {
        roles[role.id] = field;
        continue;
      }
      problems.push({
        role: role.id,
        field,
        reason: `aynı alan zaten "${roleLabel(owner)}" rolünde`,
      });
      continue;
    }
    usedFields.set(key, role.id);
    roles[role.id] = field;
  }
  for (const key of Object.keys(source)) {
    if (!ROLE_IDS.includes(key) && norm(source[key])) {
      problems.push({ role: key, field: norm(source[key]), reason: 'bilinmeyen rol' });
    }
  }
  return { roles, problems };
}

/**
 * Eşlenmemiş zorunlu roller (yoksa boş dizi).
 *
 * `b_mag` eşlendiyse B üçlüsü (bx/by/bz) zorunlu DEĞİLDİR — cihaz tek kanal
 * gönderiyor demektir. Üçlü eşlenmemiş ve tek kanal da yoksa üçü de eksik kalır
 * (davranış eskisiyle aynı: kısmi B eşlemesi yine yarım sayılır).
 */
export function missingRoleIds(roles) {
  const map = roles && typeof roles === 'object' ? roles : {};
  const missing = REQUIRED_ROLE_IDS.filter((id) => !norm(map[id]));
  if (!norm(map.b_mag)) return missing;
  return missing.filter((id) => id !== 'bx' && id !== 'by' && id !== 'bz');
}

/** Eşleme tam mı (tüm zorunlu roller dolu). */
export function isRoleMapComplete(roles) {
  return missingRoleIds(roles).length === 0;
}

/** Sütunda alanı bulur: önce birebir, sonra büyük/küçük harf duyarsız. */
export function resolveFieldColumn(columns, field) {
  const name = norm(field);
  if (!name) return -1;
  const list = Array.isArray(columns) ? columns.map((c) => String(c ?? '')) : [];
  const exact = list.indexOf(name);
  if (exact >= 0) return exact;
  const lower = name.toLowerCase();
  return list.findIndex((c) => c.trim().toLowerCase() === lower);
}

/**
 * Eşlemeyi sütun listesine uygular.
 *
 * Zorunlu rollerden biri çözülemezse sütunlar DEĞİŞTİRİLMEZ (`ok:false`);
 * panel "eşleme uygulanmadı" der ve varsayılan çözüm yürürlükte kalır.
 *
 * @param {string[]} columns
 * @param {Record<string,string>} roles
 * @returns {{ ok:boolean, columns:string[], renamed:Array<{role:string,from:string,to:string}>,
 *            missing:Array<{role:string,field:string}> }}
 */
export function applyFieldRoles(columns, roles) {
  const original = Array.isArray(columns) ? columns.map((c) => String(c ?? '')) : [];
  const { roles: clean } = normaliseFieldRoles(roles);
  const renamed = [];
  const missing = [];
  const next = original.slice();

  for (const role of FIELD_ROLES) {
    const field = norm(clean[role.id]);
    if (!field) {
      // Atanmamış ZORUNLU rol de eksiktir (sessizce yok sayılmaz).
      if (role.required) missing.push({ role: role.id, field: '' });
      continue;
    }
    const index = resolveFieldColumn(original, field);
    if (index < 0) {
      missing.push({ role: role.id, field });
      continue;
    }
    // TANIM ROLÜ: yalnız doğrulanır, sütun adı değiştirilmez.
    if (!role.canonical) continue;
    next[index] = role.canonical;
    renamed.push({ role: role.id, from: field, to: role.canonical });
  }

  // Tek kanallı sinyal (`b_mag` SÜTUNDA VARSA) B üçlüsünü gereksiz kılar.
  const bMagField = norm(clean.b_mag);
  const bMagResolved = bMagField ? resolveFieldColumn(original, bMagField) >= 0 : false;
  const requiredMissing = missing.filter(
    (m) => roleById(m.role)?.required && !(bMagResolved && ['bx', 'by', 'bz'].includes(m.role)),
  );
  if (requiredMissing.length || renamed.length === 0) {
    return { ok: false, columns: original, renamed: [], missing };
  }
  return { ok: true, columns: next, renamed, missing };
}

/**
 * Eşlenen alan canlı akışta yok mu? (Cihaz sütun adı değiştirdiyse uyarı.)
 * @returns {Array<{role:string, field:string}>}
 */
export function rolesDrift(roles, inventoryNames) {
  const names = Array.isArray(inventoryNames) ? inventoryNames : [];
  const { roles: clean } = normaliseFieldRoles(roles);
  const drift = [];
  for (const role of FIELD_ROLES) {
    const field = norm(clean[role.id]);
    if (!field) continue;
    if (resolveFieldColumn(names, field) < 0) drift.push({ role: role.id, field });
  }
  return drift;
}

/** Eşleme metni: `Konum X ← px · Manyetik Bx ← x …` (atanmamış rol yazılmaz). */
export function rolesAssignmentText(roles, roleLabels = {}) {
  const { roles: clean } = normaliseFieldRoles(roles);
  const labels = normaliseRoleLabels(roleLabels);
  const parts = [];
  for (const role of FIELD_ROLES) {
    const field = norm(clean[role.id]);
    if (field) parts.push(`${labels[role.id] || role.label} ← ${field}`);
    // Veride olmayan/özel kanal: yalnız etiket taşır, sütun adı iddia etmez.
    else if (labels[role.id]) parts.push(`${labels[role.id]} (etiket)`);
  }
  return parts.join(' · ');
}

/**
 * Durum metni — tek satır: kaç rol eşlendi, eksik varsa adıyla, akışta
 * görünmeyen alan varsa uyarı. Eşleme yoksa bunu açıkça söyler.
 */
export function rolesStatusText({ roles, inventoryNames, roleLabels = {} } = {}) {
  const { roles: clean, problems } = normaliseFieldRoles(roles);
  const labels = normaliseRoleLabels(roleLabels);
  const assigned = FIELD_ROLES.filter((r) => norm(clean[r.id]));
  const bits = [];
  if (!assigned.length) {
    bits.push('eşleme yok — varsayılan sütun adları kullanılıyor');
  } else {
    bits.push(`${assigned.length}/${FIELD_ROLES.length} rol eşlendi`);
    const missing = missingRoleIds(clean).map((id) => roleLabel(id, labels));
    if (missing.length) bits.push(`eksik: ${missing.join(', ')}`);
    const drift = rolesDrift(clean, inventoryNames).map(
      (d) => `${roleLabel(d.role, labels)} (${d.field})`
    );
    if (drift.length) bits.push(`akışta yok: ${drift.join(', ')}`);
  }
  if (problems.length) bits.push(problems.map((p) => p.reason).join('; '));
  // Monitör sözlüğüyle çelişen seçim görünür olsun: `#7` monitörde Yön X iken
  // "Manyetik Bx" seçilirse radar sabit yön vektörünü okur ve anomali üretmez.
  for (const warning of roleChannelWarnings(clean)) bits.push(warning);
  return bits.join(' · ');
}

/**
 * Cihaz anahtarı: `serial:COM5` / `ble:Cihaz adı`. Ad yoksa boş dize döner —
 * kimliksiz eşleme SAKLANMAZ (yanlış cihaza uygulanırdı).
 */
export function fieldRoleKey(transport, name) {
  const t = norm(transport).toLowerCase() === 'serial' ? 'serial' : 'ble';
  const n = norm(name);
  return n ? `${t}:${n}` : '';
}

