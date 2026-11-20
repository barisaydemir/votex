import { describe, expect, it } from 'vitest';
import { buildLegacyJsonFromMessages, collectLegacyRows, createBtJsonAssembler } from './btStream.js';
import { applyFieldRoles } from './fieldRoles.js';
import { MONITOR_ROLE_PRESET } from './channelRoles.js';
import {
  BUILTIN_DEVICE_PROFILES,
  PROFILE_LABEL_MAX,
  builtinProfileFor,
  deviceProfileIsEmpty,
  normaliseDeviceProfile,
  profileFieldText,
  profileStatusText,
  recordingDeviceMapping,
  repairDefinitionRoles,
} from './deviceProfile.js';

const HEADERLESS_12 = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);

describe('hazır 12 kanallı profil (ölçülen akış)', () => {
  it('başlıksız #1…#12 akışında onaylanmış eşlemeyi verir', () => {
    const p = builtinProfileFor({ arity: 12, columns: HEADERLESS_12 });
    expect(p).not.toBeNull();
    expect(p.roles).toEqual({ ...MONITOR_ROLE_PRESET });
    expect(p.roles.raw).toBe('#1');
    expect(p.roleLabels.raw).toBe('Ham / Genel');
    expect(p.unit).toBe('cm');
    expect(p.fieldWidthM).toBe(4);
    expect(p.fieldLengthM).toBe(3);
    expect(p.label).toBe('Votex 12 kanallı BLE');
  });

  it('başlıklı akışa uygulanmaz (sıra iddiası başlıksız #N akışı içindir)', () => {
    const named = ['time', 'x', 'y', 'z', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    expect(builtinProfileFor({ arity: 12, columns: named })).toBeNull();
  });

  it('farklı genişlikte uygulanmaz (6 kanallı cihaz 12 profiline girmez)', () => {
    const six = Array.from({ length: 6 }, (_, i) => `#${i + 1}`);
    expect(builtinProfileFor({ arity: 6, columns: six })).toBeNull();
  });

  it('envanter yoksa profil üretmez (uydurma eşleşme yok)', () => {
    expect(builtinProfileFor()).toBeNull();
    expect(builtinProfileFor({ arity: 12, columns: [] })).toBeNull();
  });

  it('hazır profil listesi doğrulanmış tek kayıttır', () => {
    expect(BUILTIN_DEVICE_PROFILES).toHaveLength(1);
    expect(BUILTIN_DEVICE_PROFILES[0].match.arity).toBe(12);
  });

  it('#10 manyetik |B| rolü taşır; #12 veri hattına bağlanmaz; diğer kanallar tanım taşır', () => {
    const p = builtinProfileFor({ arity: 12, columns: HEADERLESS_12 });
    const covered = new Set(Object.values(p.roles));
    expect(p.roles.b_mag).toBe('#10');
    expect(p.roles.value).toBeUndefined();
    expect(covered.has('#12')).toBe(false);
    for (const field of HEADERLESS_12.filter((f) => f !== '#12')) {
      expect(covered.has(field)).toBe(true);
    }
    expect(p.roles.raw).toBe('#1');
  });

  it('UÇTAN UCA: gerçek 12 kanallı akış profil ile analize hazır belgeye dönüşür', () => {
    // Ölçülen gerçek satırlar (BLE dökümü): başlıksız 12 alan.
    const text = [
      '4,943,452,10,6,5,-40,-245,34,102,0,187',
      '7,943,453,0,5,5,-40,-247,35,130,0,187',
      '5,943,450,-2,11,3,-40,-247,35,155,0,187',
    ].join('\n') + '\n';
    const a = createBtJsonAssembler();
    a.pushText(text);
    const { columns } = collectLegacyRows(a.values());
    const profile = builtinProfileFor({ arity: columns.length, columns });
    expect(profile).not.toBeNull();
    // Profil sütunları kanonik adlara çevirir (Rust bu adları tanır).
    const applied = applyFieldRoles(columns, profile.roles);
    expect(applied.ok).toBe(true);
    const built = buildLegacyJsonFromMessages(a.values(), {
      fieldRoles: profile.roles,
      unit: profile.unit,
      xMeters: profile.fieldWidthM,
      yMeters: profile.fieldLengthM,
    });
    expect(built.ok).toBe(true);
    expect(built.pointCount).toBe(3);
    const doc = JSON.parse(built.content);
    expect(doc.scan.columns).toContain('x_coords');
    expect(doc.scan.columns).toContain('bz');
    expect(doc.metadata.coordinate_unit).toBe('m'); // cm → m dönüşümü
    expect(doc.metadata.x_meters).toBe(4);
    expect(doc.metadata.y_meters).toBe(3);
    // Konum sütunu (dizinde 1) 943 cm → 9,43 m.
    expect(doc.scan.data[0][1]).toBeCloseTo(9.43);
    expect(doc.scan.data[0][2]).toBeCloseTo(4.52);
  });
});

describe('profil doğrulama', () => {
  it('etiketi kırpar, bilinmeyen rolü ve tekrarlı alanı atar', () => {
    const p = normaliseDeviceProfile({
      label: '  Votex  ',
      roles: { x_pos: '#2', y_pos: '#2', bx: '#4', tuhaf: '#9' },
      unit: 'CM',
      fieldWidthM: 4,
      fieldLengthM: 3,
    });
    expect(p.label).toBe('Votex');
    expect(p.roles).toEqual({ x_pos: '#2', bx: '#4' });
    expect(p.unit).toBe('cm');
  });

  it('bilinmeyen birim boşalır — "m" iddia edilmez', () => {
    expect(normaliseDeviceProfile({ unit: 'furlong' }).unit).toBe('');
    expect(normaliseDeviceProfile({}).unit).toBe('');
  });

  it('geçersiz alan ölçüsü null olur (0 m ölçü değildir)', () => {
    const p = normaliseDeviceProfile({ fieldWidthM: 0, fieldLengthM: -3 });
    expect(p.fieldWidthM).toBeNull();
    expect(p.fieldLengthM).toBeNull();
    expect(profileFieldText(p)).toBe('alan belirtilmedi');
  });

  it('etiket sınırı aşılmaz', () => {
    const p = normaliseDeviceProfile({ label: 'x'.repeat(PROFILE_LABEL_MAX + 20) });
    expect(p.label).toHaveLength(PROFILE_LABEL_MAX);
  });

  it('boş profil tanınır', () => {
    expect(deviceProfileIsEmpty({})).toBe(true);
    expect(deviceProfileIsEmpty({ label: 'Votex' })).toBe(false);
    expect(deviceProfileIsEmpty({ roles: { bx: '#4' } })).toBe(false);
    expect(deviceProfileIsEmpty({ fieldWidthM: 0 })).toBe(true);
    expect(deviceProfileIsEmpty({ roleLabels: { raw: 'Özel kanal' } })).toBe(false);
  });

  it('serbest etiket profilde korunur; veri hattı rollerini değiştirmez', () => {
    const p = normaliseDeviceProfile({
      roles: { x_pos: '#2', y_pos: '#3', bx: '#4', by: '#5', bz: '#6' },
      roleLabels: { raw: '  Sağ alt sensör  ', bx: 'bu etiket değil' },
    });
    expect(p.roleLabels).toEqual({ raw: 'Sağ alt sensör' });
    expect(p.roles).toEqual({ x_pos: '#2', y_pos: '#3', bx: '#4', by: '#5', bz: '#6' });
  });

  it('serbest etiket kaydedilip yeniden yüklenince korunur (JSON round-trip)', () => {
    const saved = normaliseDeviceProfile({
      roles: { raw: '#1' },
      roleLabels: { raw: 'Sağ alt sensör' },
    });
    const loaded = normaliseDeviceProfile(JSON.parse(JSON.stringify(saved)));
    expect(loaded.roles).toEqual({ raw: '#1' });
    expect(loaded.roleLabels).toEqual({ raw: 'Sağ alt sensör' });
  });

  it('eski profili yalnız eksik TANIM rolleriyle tamamlar (veri hattı korunur)', () => {
    const old = normaliseDeviceProfile({
      label: 'Eski profil',
      roles: { x_pos: '#2', y_pos: '#3', bx: '#4', by: '#5', bz: '#6', value: '#12' },
      unit: 'cm',
    });
    const repaired = repairDefinitionRoles(old, { arity: 12, columns: HEADERLESS_12 });
    expect(repaired.added).toEqual(['raw', 'tilt_x', 'tilt_y', 'heading_x', 'heading_y', 'heading_z', 'constant']);
    expect(repaired.profile.roles.raw).toBe('#1');
    expect(repaired.profile.roles.x_pos).toBe('#2');
    expect(repaired.profile.roles.bx).toBe('#4');
    expect(repaired.profile.roleLabels.raw).toBe('Ham / Genel');
    // Başlıklı akışta sıra iddiası yok: hiçbir tanım eklenmez.
    const noEvidence = repairDefinitionRoles(old, { arity: 12, columns: ['a','b','c','d','e','f','g','h','i','j','k','l'] });
    expect(noEvidence.added).toEqual([]);
  });
});

describe('kayıt için eşleme + birim (oynatma cihaz kapalıyken)', () => {
  const FULL = { ...MONITOR_ROLE_PRESET };

  it('başlıksız 12 kanallı kayıtta ÖLÇÜLEN hazır profili uygular (rol + birim)', () => {
    const out = recordingDeviceMapping({ transport: 'ble', columns: HEADERLESS_12 });
    expect(out.source).toBe('profile');
    expect(out.key).toBe('votex-ble-12');
    expect(out.roles).toEqual(FULL);
    expect(out.unit).toBe('cm');
    expect(out.reason).toContain('12 kanallı hazır profil');
  });

  it('KAYIT KÜNYESİNDEKİ eşleme ilk tercihtir (ortam değişse de kayıt kendi çözümüyle açılır)', () => {
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12,
      // Kayıt anındaki eşleme: hazır profilden FARKLI (ör. #8/#9 manyetik).
      recordedRoles: { x_pos: '#2', y_pos: '#3', bx: '#8', by: '#9', bz: '#10' },
      recordedUnit: 'mm',
      recordedKey: 'ble:PROTON',
      savedProfiles: { 'ble:PROTON': { label: 'Sonradan değişen', roles: FULL, unit: 'cm' } },
    });
    expect(out.source).toBe('recording');
    expect(out.unit).toBe('mm');
    expect(out.key).toBe('ble:PROTON');
    expect(out.roles.bx).toBe('#8');
    expect(out.reason).toContain('kayıt künyesi');
  });

  it('künye eşlemesi kaydın SÜTUNLARINA uymuyorsa aday değildir (sıradaki adaya geçer)', () => {
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12.slice(0, 6),
      // 12 kanallı kayda ait bir eşleme 6 sütuna uygulanamaz.
      recordedRoles: { x_pos: '#10', y_pos: '#11', bx: '#12', by: '#13', bz: '#14' },
      recordedUnit: 'mm',
      savedRoles: { 'ble:PROTON': FULL },
    });
    expect(out.source).toBe('roles');
    expect(out.roles).toEqual(FULL);
  });

  it('künye cihazı tanımlıyorsa (seri port) kayıtlı PROFİL önceliklidir', () => {
    const out = recordingDeviceMapping({
      transport: 'serial',
      port: 'COM5',
      columns: HEADERLESS_12,
      savedProfiles: {
        'serial:COM5': { label: 'Kendi profilim', roles: FULL, unit: 'mm' },
      },
    });
    expect(out.source).toBe('profile');
    expect(out.key).toBe('serial:COM5');
    expect(out.label).toBe('Kendi profilim');
    expect(out.unit).toBe('mm');
    expect(out.reason).toBe('');
  });

  it('profil yoksa o cihazın kayıtlı ROL eşlemesi kullanılır (birim bilinmiyor)', () => {
    const out = recordingDeviceMapping({
      transport: 'serial',
      port: 'COM9',
      columns: HEADERLESS_12,
      savedRoles: { 'serial:COM9': FULL },
    });
    expect(out.source).toBe('roles');
    expect(out.roles).toEqual(FULL);
    expect(out.unit).toBe('');
  });

  it('hazır profile uymayan akışta tek kayıtlı eşleme kullanılır ve söylenir', () => {
    // 6 sütun: hazır 12 kanallı profilin aritesine uymaz, eşleme operatörden gelir.
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12.slice(0, 6),
      savedRoles: { 'ble:PROTON': FULL },
    });
    expect(out.source).toBe('roles');
    expect(out.key).toBe('ble:PROTON');
    expect(out.reason).toContain('tek kayıtlı eşleme (ble:PROTON)');
  });

  it('aynı taşımada iki eşleme varsa SEÇİLMEZ (uydurma yok)', () => {
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12.slice(0, 6),
      savedRoles: { 'ble:PROTON': FULL, 'ble:HB-200': FULL },
    });
    expect(out.roles).toEqual({});
    expect(out.source).toBe('none');
    expect(out.reason).toContain('2 kayıtlı ble eşlemesi var');
  });

  it('eşleme yoksa ve künye de yoksa sebep yazılır', () => {
    const missing = recordingDeviceMapping({ transport: 'ble', columns: ['a', 'b'] });
    expect(missing.source).toBe('none');
    expect(missing.reason).toContain('kayıtta alan eşlemesi yok');
    // Künye yok + hazır profile uymayan akış: taşıma bilinmediği söylenir.
    const noMedia = recordingDeviceMapping({ columns: ['a', 'b'] });
    expect(noMedia.source).toBe('none');
    expect(noMedia.reason).toContain('taşıma bilgisi yok');
    // Künye yok AMA sütunlar hazır profile uyuyor: kanıt kaydın kendisinden.
    const builtinWithoutMeta = recordingDeviceMapping({ columns: HEADERLESS_12 });
    expect(builtinWithoutMeta.source).toBe('profile');
    expect(builtinWithoutMeta.key).toBe('votex-ble-12');
    expect(recordingDeviceMapping().roles).toEqual({});
  });

  it('kayıtlı eşleme kaydın sütunlarıyla çözülmüyorsa kabul edilmez', () => {
    // Adlı eşleme başlıksız `#1…#12` kayda uygulanamaz (uydurma "uygulandı" notu yok).
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12,
      savedRoles: { 'ble:PROTON': { x_pos: 'x', y_pos: 'y', bx: 'a', by: 'b', bz: 'c' } },
    });
    expect(out.source).toBe('profile');
    expect(out.key).toBe('votex-ble-12');
  });

  it('hazır profile uyan akışta kayıtlı eşleme ÖLÇÜLEN profili ezmez', () => {
    // Operatörün makinesinde `ble:PROTON` eşlemesi x_pos=#1 diyor (sayaç sütunu):
    // 12 kanallı kayda uygulanırsa noktalar metre uzayında anlamsız dağılır.
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12,
      savedRoles: { 'ble:PROTON': { x_pos: '#1', y_pos: '#2', bx: '#4', by: '#5', bz: '#8' } },
    });
    expect(out.source).toBe('profile');
    expect(out.key).toBe('votex-ble-12');
    expect(out.roles).toEqual(FULL);
  });

  it('aynı taşımada iki eşleme + hazır profile uyan akış: hazır profil kullanılır', () => {
    const out = recordingDeviceMapping({
      transport: 'ble',
      columns: HEADERLESS_12,
      savedRoles: { 'ble:PROTON': FULL, 'ble:HB-200': FULL },
    });
    expect(out.source).toBe('profile');
    expect(out.key).toBe('votex-ble-12');
  });
});

describe('profil durum metni', () => {
  const profile = {
    label: 'Votex 12 kanallı BLE',
    roles: { x_pos: '#2', y_pos: '#3', bx: '#4' },
    unit: 'cm',
    fieldWidthM: 4,
    fieldLengthM: 3,
  };

  it('ad · roller · birim · alanı tek satırda yazar', () => {
    const text = profileStatusText(profile);
    expect(text).toContain('profil: Votex 12 kanallı BLE');
    expect(text).toContain('Konum X ← #2');
    expect(text).toContain('birim cm');
    expect(text).toContain('4 × 3 m');
  });

  it('özel etiketi özet satırında yazar', () => {
    const text = profileStatusText({
      ...profile,
      roles: { ...profile.roles, raw: '#1' },
      roleLabels: { raw: 'Sağ alt sensör', tilt_x: 'Eğim özel' },
    });
    expect(text).toContain('Sağ alt sensör ← #1');
    expect(text).toContain('Eğim özel (etiket)');
  });

  it('profil yokken cihaz anahtarını söyler, uydurma eşleme yazmaz', () => {
    expect(profileStatusText(null, { deviceKey: 'ble:Cihaz' })).toContain('ble:Cihaz');
    expect(profileStatusText(null)).toContain('bağlanınca');
  });

  it('birim yoksa "m" demez', () => {
    const text = profileStatusText({ roles: { bx: '#4' } });
    expect(text).toContain('birim belirtilmedi');
    expect(text).not.toContain('birim m');
  });
});
