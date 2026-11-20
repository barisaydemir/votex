import { describe, expect, it } from 'vitest';
import { unitsPerMetre, unitsPerMetreText } from './unitsPerMetre.js';

describe('unitsPerMetre', () => {
  it('metre başına birim sayısını doğru verir', () => {
    expect(unitsPerMetre('m')).toBe(1);
    expect(unitsPerMetre('cm')).toBe(100);
    expect(unitsPerMetre('mm')).toBe(1000);
  });

  it('varsayılan birim metre sayılır', () => {
    expect(unitsPerMetre('')).toBe(1);
    expect(unitsPerMetre(undefined)).toBe(1);
  });

  it('doğrulanmamış ham birim için null döner', () => {
    expect(unitsPerMetre('raw')).toBeNull();
    expect(unitsPerMetre('xyz')).toBeNull();
  });

  it('metin çıktısı birim sayısını ve ham birim uyarısını içerir', () => {
    expect(unitsPerMetreText('cm')).toBe('1 m = 100 cm');
    expect(unitsPerMetreText('mm')).toBe('1 m = 1000 mm');
    expect(unitsPerMetreText('raw')).toContain('hesaplanmaz');
  });
});
