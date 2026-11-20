import { describe, expect, it } from 'vitest';
import {
  applyFieldRoles,
  isRoleMapComplete,
  missingRoleIds,
} from './fieldRoles.js';
import { legacyRowVector, legacyRowsToMeterPoints, resolveLegacyFieldColumns } from './btStream.js';

/**
 * TEK KANALLI SİNYAL (`b_mag`) — ölçülen gerekçe:
 *
 * 14 baytlık ikili çerçeve `adim, zaman, K1, K2, A1, A2` sütunlarını üretiyor ve
 * üç eksenli manyetik ya da konum adı TAŞIMIYOR. B üçlüsü zorunlu kaldıkça
 * operatör hiçbir eşleme yapamıyordu (5 zorunlu rol, 6 sütun). `b_mag` tek
 * sütunla |B| verir; üç eksenli cihazların (PROTON gibi) davranışı DEĞİŞMEZ.
 */

const FULL = { x_pos: 'px', y_pos: 'py', bx: 'x', by: 'y', bz: 'z' };
const SINGLE = { x_pos: 'K1', y_pos: 'K2', b_mag: 'A1' };

describe('tek kanallı |B| eşlemesi', () => {
  it('B üçlüsü yerine tek kanal zorunluluğu karşılar', () => {
    expect(missingRoleIds(SINGLE)).toEqual([]);
    expect(isRoleMapComplete(SINGLE)).toBe(true);
  });

  it('tek kanal yoksa B üçlüsü yine zorunlu (davranış eskisiyle aynı)', () => {
    expect(missingRoleIds({ x_pos: 'K1', y_pos: 'K2' })).toEqual(['bx', 'by', 'bz']);
    expect(isRoleMapComplete(FULL)).toBe(true);
    expect(isRoleMapComplete({ ...FULL, bz: '' })).toBe(false);
  });

  it('eşleme sütunları kanonik adlara çevirir', () => {
    const out = applyFieldRoles(['adim', 'zaman', 'K1', 'K2', 'A1', 'A2'], SINGLE);
    expect(out.ok).toBe(true);
    expect(out.columns).toEqual(['adim', 'zaman', 'x_coords', 'y_coords', 'b_mag', 'A2']);
  });

  it('kanal akışta yoksa eşleme uygulanmaz (yarım eşleme yok)', () => {
    const columns = ['adim', 'K1', 'K2'];
    const out = applyFieldRoles(columns, SINGLE);
    expect(out.ok).toBe(false);
    expect(out.columns).toEqual(columns);
  });

  it('|B| tek kanalın DEĞERİDİR — hypot ile √3 şişmez', () => {
    const rows = [
      [1, 0, 0, 0, 300, 50],
      [2, 3600, 1, 1, 310, 51],
      [3, 7200, 2, 3, 290, 52],
    ];
    const mapped = applyFieldRoles(['adim', 'zaman', 'K1', 'K2', 'A1', 'A2'], SINGLE);
    expect(mapped.ok).toBe(true);
    const points = legacyRowsToMeterPoints(mapped.columns, rows, {
      unit: 'raw',
      allowUnmeasuredPosition: true,
    });
    expect(points.map((p) => p.magnetic)).toEqual([300, 310, 290]);
    expect(points[0].x).toBe(0);
    expect(points[1].y).toBe(1);
    // Üçlü YOK: yalnız ölçülen tek değer taşınır (sıfır uydurulmaz).
    expect(points[0].mag).toEqual([300, null, null]);
  });

  it('üç eksenli akış aynı kalır: |B| = hypot', () => {
    const cols = resolveLegacyFieldColumns(['x_coords', 'y_coords', 'bx', 'by', 'bz']);
    expect(cols.bMag == null || Number(cols.bMag) < 0).toBe(true);
    const points = legacyRowsToMeterPoints(
      ['x_coords', 'y_coords', 'bx', 'by', 'bz'],
      [[0, 0, 3, 4, 0]],
      { unit: 'm' },
    );
    expect(points[0].magnetic).toBe(5);
  });

  it('b_mag (tek kanal) + eksenler ayrı eşlenirse: büyüklük b_mag sütunundan, vektör eksenlerden', () => {
    // Büyüklük eşlenen b_mag sütunundan okunur (hangi kanal olduğu önemli değil);
    // #4–#6 varsa vektör KORUNUR (hypot ile ikinci kez hesaplanmaz).
    const roles = { x_pos: 'px', y_pos: 'py', bx: 'bx', by: 'by', bz: 'bz', b_mag: 'mag' };
    const mapped = applyFieldRoles(['mag', 'px', 'py', 'bx', 'by', 'bz'], roles);
    expect(mapped.ok).toBe(true);
    const cols = resolveLegacyFieldColumns(mapped.columns);
    expect(cols.bMag).toBe(0);
    const points = legacyRowsToMeterPoints(
      mapped.columns,
      [[1200, 1, 2, 3, 4, 0]],
      { unit: 'm' },
    );
    expect(points[0].magnetic).toBe(1200);
    expect(points[0].mag).toEqual([3, 4, 0]);
    expect(legacyRowVector([1200, 1, 2, 3, 4, 0], cols)).toEqual([3, 4, 0]);
  });
});
