import { describe, expect, it } from 'vitest';
import { createFrameProfiler } from './frameProfile.js';
import { isRoleMapComplete } from './fieldRoles.js';
import {
  CONFIDENCE_WORDS,
  nameHintLevel,
  normaliseFieldName,
  suggestFieldRoles,
  suggestionButtonText,
} from './fieldRoleSuggest.js';

function snapshotOf(lines) {
  const profiler = createFrameProfiler();
  profiler.pushText(`${lines.join('\n')}\n`);
  return profiler.snapshot();
}

/** Adlı CSV: konum sütunları tekrar eder, manyetik bileşenler salınır. */
function namedDeviceLines(rows = 12) {
  const lines = ['px,py,hx,hy,hz,value'];
  for (let i = 0; i < rows; i += 1) {
    const px = i % 4;
    const py = Math.floor(i / 4);
    lines.push(`${px},${py},${(i % 3) * 0.7 - 1.1},${(i % 5) * 0.31 + 0.2},${(i % 7) * -0.13},${40 + i * 0.9}`);
  }
  return lines;
}

describe('ad ipuçları', () => {
  it('adı normalize eder ve güçlü/zayıf ipucu ayırır', () => {
    expect(normaliseFieldName('X_Coords')).toBe('xcoords');
    expect(nameHintLevel('x_pos', 'x_coords')).toBe(2);
    expect(nameHintLevel('x_pos', 'x')).toBe(1);
    expect(nameHintLevel('bx', 'bx')).toBe(2);
    expect(nameHintLevel('bx', 'x')).toBe(0);
    expect(nameHintLevel('value', 'data')).toBe(2);
    expect(nameHintLevel('value', 'yok')).toBe(0);
  });
});

describe('adlı cihaz: tek tıkla tam eşleme', () => {
  it('adlardan beş zorunlu rolü de çözer ve gerekçe yazar', () => {
    const snap = snapshotOf(namedDeviceLines());
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.complete).toBe(true);
    expect(isRoleMapComplete(r.roles)).toBe(true);
    expect(r.roles).toMatchObject({
      x_pos: 'px',
      y_pos: 'py',
      bx: 'hx',
      by: 'hy',
      bz: 'hz',
      value: 'value',
    });
    expect(r.applyEnabled).toBe(true);
    expect(r.changedRoles).toBe(6);
    const reason = r.rows.find((row) => row.role === 'x_pos').reason;
    expect(reason).toContain('ad eşleşmesi');
    expect(reason).toContain('farklı değer');
    // Gerekçe dökümü her satırı yazar (panel ek cümle kurmaz).
    expect(r.detailText.split('\n')).toHaveLength(r.rows.length);
    expect(r.detailText).toContain('Konum X ← px');
    expect(r.noteText).toContain('öneri hazır');
    // Ad kanıtı varken "tahmin" uyarısı yazılmaz — uyarı yıpranmamalı.
    expect(r.noteText).not.toContain('DAVRANIŞTAN');
  });

  it('düğme yazısı değişen rol sayısını söyler', () => {
    const snap = snapshotOf(namedDeviceLines());
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(suggestionButtonText(r)).toBe('✨ 6 rolü uygula');
    const same = suggestFieldRoles({ fields: snap.fields, roles: r.roles });
    expect(same.changedRoles).toBe(0);
    expect(same.applyEnabled).toBe(false);
    expect(suggestionButtonText(same)).toBe('✨ Öneri eşleşiyor');
  });

  it('mevcut (operatör) eşlemeyi korur, aynı alanı iki role yazmaz', () => {
    const snap = snapshotOf(namedDeviceLines());
    const r = suggestFieldRoles({ fields: snap.fields, roles: { x_pos: 'px' } });
    expect(r.roles.x_pos).toBe('px');
    const fields = Object.values(r.roles);
    expect(new Set(fields).size).toBe(fields.length);
    expect(r.rows.some((row) => row.role === 'x_pos')).toBe(false);
  });
});

describe('adsız cihaz: ölçülen davranıştan öneri', () => {
  /** #1 serpantin X, #2 tek yönlü Y, #3–#5 salınan manyetik. */
  function behaviorLines() {
    const lines = [];
    for (let i = 0; i < 16; i += 1) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const x = row % 2 === 0 ? col : 3 - col;
      const y = row;
      // Manyetik bileşenler GERÇEK akıştaki gibi sürekli/salınımlıdır: aynı
      // değer neredeyse hiç tekrar etmez (konum sütununun tersi).
      const a = Math.sin(i * 1.7) * 0.72 + i * 0.013;
      const b = Math.cos(i * 2.3) * 0.41 - i * 0.007;
      const c = Math.sin(i * 0.9 + 1.2) * 0.28 + i * 0.021;
      lines.push(`${x},${y},${a},${b},${c}`);
    }
    return lines;
  }

  it('tekrar eden iki sütunu konum, kalan üçünü manyetik seçer', () => {
    const snap = snapshotOf(behaviorLines());
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.complete).toBe(true);
    expect(r.roles.x_pos).toBe('#1');
    expect(r.roles.y_pos).toBe('#2');
    expect([r.roles.bx, r.roles.by, r.roles.bz].sort()).toEqual(['#3', '#4', '#5']);
    const xReason = r.rows.find((row) => row.role === 'x_pos').reason;
    expect(xReason).toContain('farklı değer');
    expect(xReason).toContain('yön değişimi');
    // B üçlüsünün sırası |B|'yi değiştirmez — not bunu açıkça söyler.
    expect(r.noteText).toContain('hypot');
    expect(r.detailText).toContain('orta güven');
  });

  it('ad kanıtı yokken öneri TAHMİN olarak işaretlenir (kesin gibi sunulmaz)', () => {
    const snap = snapshotOf(behaviorLines());
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    // Rol önerisi korunur (davranış ölçüldü) ama operatör uyarılır: 12 kanallı
    // gerçek akışta yavaş bir sensör sütunu konum sanılabiliyor.
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.noteText).toContain('DAVRANIŞTAN');
    expect(r.noteText).toContain('kontrol edin');
  });

  it('ad yokken X, yön değişimi çok olan eksendir (serpantin)', () => {
    // #1 tek yönlü, #2 serpantin: sıra ters olsa da X #2 olmalı.
    const lines = [];
    for (let i = 0; i < 16; i += 1) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const x = row % 2 === 0 ? col : 3 - col;
      const y = row;
      lines.push(
        `${y},${x},${Math.sin(i * 1.3) * 0.6 + i * 0.011},${Math.cos(i * 2.1) * 0.33 - i * 0.006},${Math.sin(i * 0.7 + 0.4) * 0.19 + i * 0.017}`,
      );
    }
    const snap = snapshotOf(lines);
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.roles.x_pos).toBe('#2');
    expect(r.roles.y_pos).toBe('#1');
  });
});

describe('12 kanallı başlıksız akış: monitör imzası', () => {
  /** Gerçek döküm sırası: #2/#3 eğim, #4–#6 eksen, #7–#9 yön, #10 manyetik |B|, #12 ham. */
  function monitorLines(rows = 20) {
    const lines = [];
    for (let i = 0; i < rows; i += 1) {
      const tiltX = 850 + Math.round(Math.sin(i * 0.4) * 20);
      const tiltY = 600 + Math.round(Math.cos(i * 0.3) * 18);
      const bx = i % 6 === 0 ? 240 : 5 + (i % 3);
      const by = i % 6 === 0 ? -160 : 8 + (i % 2);
      const bz = i % 6 === 0 ? 90 : -2 + (i % 4);
      const hx = 80 + Math.round(Math.sin(i * 0.2) * 4);
      const hy = -220 + Math.round(Math.cos(i * 0.2) * 5);
      const hz = -60 + Math.round(Math.sin(i * 0.1) * 3);
      lines.push([
        -14 + (i % 3), tiltX, tiltY, bx, by, bz, hx, hy, hz,
        160 + (i % 20), 0, 10 + (i % 7),
      ].join(','));
    }
    return lines;
  }

  it('B üçlüsünü #4–#6 eksene, |B|\'yi #10\'a bağlar; #12 veri hattına girmez', () => {
    const snap = snapshotOf(monitorLines());
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.complete).toBe(true);
    expect(r.roles).toEqual({
      raw: '#1',
      x_pos: '#2', y_pos: '#3', bx: '#4', by: '#5', bz: '#6', b_mag: '#10',
      tilt_x: '#2', tilt_y: '#3',
      heading_x: '#7', heading_y: '#8', heading_z: '#9',
      constant: '#11',
    });
    expect(r.noteText).toContain('monitör imzası');
    expect(r.noteText).toContain('Eğim');
    expect(r.applyEnabled).toBe(true);
  });

  it('yanlış kayıtlı eşlemeyi (Bx #7, X #12) düzeltir', () => {
    const snap = snapshotOf(monitorLines());
    const r = suggestFieldRoles({
      fields: snap.fields,
      roles: { x_pos: '#12', y_pos: '#1', bx: '#7', by: '#8', bz: '#9', value: '#10', z_pos: '#3' },
    });
    expect(r.roles.bx).toBe('#4');
    expect(r.roles.by).toBe('#5');
    expect(r.roles.bz).toBe('#6');
    expect(r.roles.x_pos).toBe('#2');
    expect(r.roles.z_pos).toBeUndefined();
    expect(r.noteText).toContain('Konum Z kaldırılacak');
    expect(r.detailText).toContain('Manyetik Bx ← #4');
  });
});

describe('kanıt yetmediğinde uydurmaz', () => {
  it('jenerik x,y,z,data: ölçüm değeri ayrılır, B üçlüsü tamamlanmaz', () => {
    const lines = ['x,y,z,data'];
    for (let i = 0; i < 12; i += 1) {
      lines.push(`${i % 4},${Math.floor(i / 4)},${i * 0.5},${50 + i * 0.4}`);
    }
    const snap = snapshotOf(lines);
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.roles.value).toBe('data');
    expect(r.complete).toBe(false);
    expect(r.applyEnabled).toBe(false);
    expect(r.missing.length).toBeGreaterThan(0);
    expect(r.noteText).toContain('öneri eksik');
    expect(r.noteText).toContain('Manyetik');
    expect(suggestionButtonText(r)).toContain('eksik');
  });

  it('sayısal alan yoksa öneri üretmez', () => {
    const snap = snapshotOf(['durum', 'cihaz hazır']);
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.rows).toHaveLength(0);
    expect(r.complete).toBe(false);
    expect(r.applyEnabled).toBe(false);
    expect(r.noteText).toContain('sayısal alan yok');
    expect(r.noteText).not.toContain('Manyetik');
    expect(r.missing).toEqual([]);
    expect(r.detailText).toBe('');
    expect(suggestionButtonText(r)).toBe('✨ Öneri yok');
  });

  it('karışık (sayı+metin) sütunu ölçüm alanı saymaz', () => {
    const lines = ['a,b,c,d,e'];
    for (let i = 1; i <= 8; i += 1) {
      // `d` yarısı metin: karışık sütun ölçüm alanı SAYILMAZ.
      const d = i % 2 === 0 ? 'ok' : String(i);
      lines.push(`${i},${i + 1},${i * 2},${d},${i * 3}`);
    }
    const snap = snapshotOf(lines);
    const r = suggestFieldRoles({ fields: snap.fields, roles: {} });
    expect(r.numericFields).toBe(4);
    expect(Object.values(r.roles)).not.toContain('d');
  });

  it('boş/bozuk girdi patlamaz', () => {
    expect(() => suggestFieldRoles()).not.toThrow();
    const r = suggestFieldRoles({ fields: null, roles: null });
    expect(r.complete).toBe(false);
    expect(r.roles).toEqual({});
  });

  it('güven sözcükleri tek kaynaktan gelir', () => {
    expect(CONFIDENCE_WORDS).toEqual({ high: 'yüksek', medium: 'orta', low: 'düşük' });
  });
});
