import { describe, expect, it } from 'vitest';
import {
  FIELD_ROLES,
  REQUIRED_ROLE_IDS,
  applyFieldRoles,
  fieldRoleKey,
  isRoleMapComplete,
  missingRoleIds,
  normaliseFieldRoles,
  normaliseRoleLabels,
  resolveFieldColumn,
  roleLabel,
  rolesAssignmentText,
  rolesDrift,
  rolesStatusText,
} from './fieldRoles.js';

const FULL = { x_pos: 'px', y_pos: 'py', bx: 'x', by: 'y', bz: 'z' };

describe('eşleme doğrulama', () => {
  it('bilinmeyen rol ve boş alan atılır, sorun bildirilir', () => {
    const { roles, problems } = normaliseFieldRoles({ bx: 'x', tuhaf: 'q', by: '  ' });
    expect(roles).toEqual({ bx: 'x' });
    expect(problems.some((p) => p.reason === 'bilinmeyen rol' && p.role === 'tuhaf')).toBe(true);
    expect(problems).toHaveLength(1);
  });

  it('aynı alan iki role atanamaz (ikincisi atılır)', () => {
    const { roles, problems } = normaliseFieldRoles({ bx: 'x', by: 'X' });
    expect(roles).toEqual({ bx: 'x' });
    expect(problems[0].reason).toContain('aynı alan');
  });

  it('bozuk girdi boş eşleme döner (uydurma rol yok)', () => {
    expect(normaliseFieldRoles(null).roles).toEqual({});
    expect(normaliseFieldRoles('abc').roles).toEqual({});
    expect(normaliseFieldRoles([1, 2]).roles).toEqual({});
  });

  it('eksik zorunlu roller adıyla sayılır', () => {
    expect(missingRoleIds({ bx: 'x' })).toEqual(['x_pos', 'y_pos', 'by', 'bz']);
    expect(isRoleMapComplete(FULL)).toBe(true);
    expect(isRoleMapComplete({ ...FULL, bz: '' })).toBe(false);
    expect(REQUIRED_ROLE_IDS).toEqual(['x_pos', 'y_pos', 'bx', 'by', 'bz']);
  });

  it('rol sözcükleri tek kaynaktan gelir', () => {
    expect(FIELD_ROLES.map((r) => r.label)).toEqual([
      'Konum X',
      'Konum Y',
      'Manyetik Bx',
      'Manyetik By',
      'Manyetik Bz',
      'Manyetik |B| (tek kanal)',
      'Ölçüm değeri',
      'Konum Z',
      'Ham / Genel kanal',
      'Eğim X',
      'Eğim Y',
      'Yön X',
      'Yön Y',
      'Yön Z',
      'Lidar / Ham sensör',
      'Sabit / Rezerve',
    ]);
    expect(roleLabel('bz')).toBe('Manyetik Bz');
    expect(roleLabel('raw')).toBe('Ham / Genel kanal');
    expect(roleLabel('yok')).toBe('yok');
  });

  it('serbest etiket yalnız tanım rollerinde tutulur; veri hattına yazılmaz', () => {
    const labels = normaliseRoleLabels({
      raw: '  Sağ alt sensör  ',
      tilt_x: 'Eğim özel',
      bx: 'bu etiket değil',
      tuhaf: 'x',
      lidar: '   ',
    });
    expect(labels).toEqual({ raw: 'Sağ alt sensör', tilt_x: 'Eğim özel' });
    // Etiket rol eşlemesini DEĞİŞTİRMEZ.
    const { roles } = normaliseFieldRoles({ bx: '#4', raw: '#1' });
    expect(roles).toEqual({ bx: '#4', raw: '#1' });
    expect(roles).not.toHaveProperty('raw_label');
  });

  it('tanım rolü veri hattı rolüyle aynı kanalı paylaşabilir; iki veri rolü paylaşamaz', () => {
    const shared = normaliseFieldRoles({ x_pos: '#2', tilt_x: '#2', tilt_y: '#3' });
    expect(shared.problems).toEqual([]);
    expect(shared.roles).toMatchObject({ x_pos: '#2', tilt_x: '#2', tilt_y: '#3' });
    const clash = normaliseFieldRoles({ bx: '#4', by: '#4' });
    expect(clash.roles).toEqual({ bx: '#4' });
    expect(clash.problems[0].reason).toContain('aynı alan');
  });
});

describe('sütuna uygulama', () => {
  it('eşleme sütunları kanonik adlara çevirir', () => {
    const out = applyFieldRoles(['px', 'py', 'x', 'y', 'z'], FULL);
    expect(out.ok).toBe(true);
    expect(out.columns).toEqual(['x_coords', 'y_coords', 'bx', 'by', 'bz']);
    expect(out.renamed).toHaveLength(5);
  });

  it('büyük/küçük harf farkı eşlemeyi bozmaz', () => {
    const out = applyFieldRoles(['PX', 'Py', 'X', 'y', 'Z'], FULL);
    expect(out.ok).toBe(true);
    expect(out.columns).toEqual(['x_coords', 'y_coords', 'bx', 'by', 'bz']);
    expect(resolveFieldColumn(['A', 'b'], 'B')).toBe(1);
    expect(resolveFieldColumn(['A'], 'yok')).toBe(-1);
  });

  it('zorunlu rol eksikse YARIM uygulanmaz', () => {
    const columns = ['px', 'x', 'y', 'z'];
    const out = applyFieldRoles(columns, FULL);
    expect(out.ok).toBe(false);
    expect(out.columns).toEqual(columns);
    expect(out.renamed).toEqual([]);
    expect(out.missing.map((m) => m.role)).toContain('y_pos');
  });

  it('eşlenen alan tabloda yoksa o rol eksik sayılır', () => {
    const out = applyFieldRoles(['px', 'py', 'x', 'y'], FULL);
    expect(out.ok).toBe(false);
    expect(out.missing).toEqual([{ role: 'bz', field: 'z' }]);
  });

  it('ölçüm değeri isteğe bağlıdır: tek başına eksikse eşleme yine uygulanır', () => {
    const out = applyFieldRoles(['px', 'py', 'x', 'y', 'z'], { ...FULL, value: 'data' });
    expect(out.ok).toBe(true);
    expect(out.columns).toEqual(['x_coords', 'y_coords', 'bx', 'by', 'bz']);
    expect(out.missing).toEqual([{ role: 'value', field: 'data' }]);
  });

  it('ölçüm değeri varsa belgeye kanonik adla taşınır', () => {
    const out = applyFieldRoles(['px', 'py', 'x', 'y', 'z', 'data'], { ...FULL, value: 'data' });
    expect(out.ok).toBe(true);
    expect(out.columns[5]).toBe('value');
  });

  it('eşleme yoksa sütunlar dokunulmadan döner', () => {
    const out = applyFieldRoles(['x', 'y', 'z'], {});
    expect(out.ok).toBe(false);
    expect(out.columns).toEqual(['x', 'y', 'z']);
    expect(out.missing.map((m) => m.role)).toEqual(['x_pos', 'y_pos', 'bx', 'by', 'bz']);
  });

  it('tanım rolleri yalnız doğrulanır; sütun adını değiştirmez', () => {
    const fields = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
    const out = applyFieldRoles(fields, {
      ...FULL, x_pos: '#2', y_pos: '#3', bx: '#4', by: '#5', bz: '#6',
      tilt_x: '#2', heading_x: '#7', lidar: '#10', constant: '#11',
    });
    expect(out.ok).toBe(true);
    expect(out.columns[1]).toBe('x_coords');
    expect(out.columns[6]).toBe('#7');
    expect(out.columns[9]).toBe('#10');
    expect(out.columns[10]).toBe('#11');
  });
});

describe('akışla uyum ve metinler', () => {
  it('akışta görünmeyen eşlenmiş alanı bildirir', () => {
    expect(rolesDrift(FULL, ['px', 'py', 'x', 'y'])).toEqual([{ role: 'bz', field: 'z' }]);
    expect(rolesDrift(FULL, ['px', 'py', 'X', 'y', 'z'])).toEqual([]);
    expect(rolesDrift({}, ['a'])).toEqual([]);
  });

  it('durum metni eksik ve kayan alanı adıyla yazar', () => {
    const partial = rolesStatusText({ roles: { bx: 'x', by: 'y' }, inventoryNames: ['x', 'y'] });
    expect(partial).toContain(`2/${FIELD_ROLES.length} rol eşlendi`);
    expect(partial).toContain('eksik: Konum X, Konum Y, Manyetik Bz');
    expect(partial).not.toContain('akışta yok');

    const drift = rolesStatusText({ roles: FULL, inventoryNames: ['px', 'py', 'x', 'y'] });
    expect(drift).toContain('akışta yok: Manyetik Bz (z)');

    expect(rolesStatusText({ roles: {}, inventoryNames: ['x'] })).toBe(
      'eşleme yok — varsayılan sütun adları kullanılıyor'
    );
  });

  it('eşleme metni yalnız atanmış rolleri yazar', () => {
    expect(rolesAssignmentText(FULL)).toBe(
      'Konum X ← px · Konum Y ← py · Manyetik Bx ← x · Manyetik By ← y · Manyetik Bz ← z'
    );
    expect(rolesAssignmentText({})).toBe('');
    expect(rolesAssignmentText({ raw: '#1' }, { raw: 'Sağ alt sensör' })).toBe(
      'Sağ alt sensör ← #1'
    );
    // Veride olmayan özel kanal: yalnız etiket, sütun adı yok.
    expect(rolesAssignmentText({}, { raw: 'Özel kanal' })).toBe('Özel kanal (etiket)');
  });

  it('cihaz anahtarı taşıma + ad; ad yoksa boş (kaydedilmez)', () => {
    expect(fieldRoleKey('serial', 'COM5')).toBe('serial:COM5');
    expect(fieldRoleKey('ble', 'HB-200')).toBe('ble:HB-200');
    expect(fieldRoleKey('serial', '  ')).toBe('');
    expect(fieldRoleKey(null, 'X')).toBe('ble:X');
  });
});
