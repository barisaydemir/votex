import { describe, expect, it } from 'vitest';
import {
  PAIR_PIN_DEFAULT,
  PAIR_PIN_MAX,
  PAIR_PIN_MIN,
  deviceOptionLabel,
  normalisePairPin,
  pairAttemptAllowed,
  pairDevices,
  pairListLine,
  pairStatusLine,
} from './pairPanel.js';

/**
 * PIN'li eşleştirme panel metinleri — ölçülen durum: `paired` yalnız Rust'ın
 * yeniden okuduğu değer, hata varsa sebep uydurulmaz.
 */
describe('normalisePairPin — PIN kapısı', () => {
  it('boş girdi bildirilmiş varsayılana düşer', () => {
    expect(PAIR_PIN_DEFAULT).toBe('1234');
    expect(normalisePairPin('')).toEqual({ pin: '1234', error: '' });
    expect(normalisePairPin('   ')).toEqual({ pin: '1234', error: '' });
    expect(normalisePairPin(null)).toEqual({ pin: '1234', error: '' });
  });

  it('4–16 hane rakam kabul, gerisi hata', () => {
    expect(normalisePairPin(' 9876 ')).toEqual({ pin: '9876', error: '' });
    expect(normalisePairPin('1234567890123456').pin).toHaveLength(PAIR_PIN_MAX);
    for (const bad of ['123', 'abcd', '12 34', '12345678901234567']) {
      expect(normalisePairPin(bad).error, bad).toContain(
        `PIN ${PAIR_PIN_MIN}–${PAIR_PIN_MAX} haneli rakam`,
      );
      expect(normalisePairPin(bad).pin).toBe('');
    }
  });
});

describe('pairDevices — liste okuma', () => {
  it('bozuk satırları atar, kimliği olmayanı almaz', () => {
    const result = {
      devices: [
        { id: 'a', name: 'ELIC V2', paired: false },
        { id: '', name: 'boş' },
        null,
        'x',
        { name: 'kimliksiz' },
      ],
    };
    expect(pairDevices(result).map((d) => d.id)).toEqual(['a']);
    expect(pairDevices(null)).toEqual([]);
    expect(pairDevices({ devices: 'yok' })).toEqual([]);
  });
});

describe('deviceOptionLabel — seçenek metni', () => {
  it('ad + ölçülen durum; adsızda adres kuyruğu', () => {
    expect(deviceOptionLabel({ id: 'id-1', name: 'ELIC V2', paired: false })).toBe(
      'ELIC V2 · eşleşmemiş',
    );
    expect(deviceOptionLabel({ id: 'id-2', name: 'PS07', paired: true })).toBe(
      'PS07 · eşleşmiş',
    );
    const unknown = deviceOptionLabel({
      id: 'Bluetooth#Bluetoothb8:1e:a4:6a:d7:a4-20:16:05:06:73:86',
      name: '',
      paired: null,
    });
    expect(unknown).toContain('(isimsiz cihaz)');
    expect(unknown).toContain('adres …:05:06:73:86');
    expect(unknown).toContain('durum okunamadı');
  });
});

describe('pairListLine — liste satırı', () => {
  it('sayıları ölçülen durumdan yazar', () => {
    const line = pairListLine({
      devices: [
        { id: 'a', name: 'ELIC V2', paired: false },
        { id: 'b', name: 'PS07', paired: true },
        { id: 'c', name: 'X', paired: null },
      ],
      ms: 1234,
    });
    expect(line).toContain('3 cihaz (1234 ms)');
    expect(line).toContain('1 eşleşmemiş');
    expect(line).toContain('1 eşleşmiş');
    expect(line).toContain('1 durum okunamadı');
  });

  it('cihaz yokken ve hatada yolu söyler', () => {
    expect(pairListLine({ devices: [] })).toContain('cihaz yok');
    expect(pairListLine({ error: 'WinRT türleri yüklenemedi' })).toBe(
      'Cihaz listesi: WinRT türleri yüklenemedi',
    );
    expect(pairListLine({ devices: [], ms: 0 })).not.toContain('0 ms');
  });
});

describe('pairStatusLine — sonuç satırı', () => {
  it('eşleşince sonraki yolu yazar', () => {
    const line = pairStatusLine({
      paired: true,
      name: 'ELIC V2',
      detail: 'zaten eşleşmiş',
      error: '',
    });
    expect(line).toContain('Eşleşti · ELIC V2');
    expect(line).toContain('zaten eşleşmiş');
    expect(line).toContain('Portları Yenile');
  });

  it('eşleşmeyince sebebi ölçülen metinden yazar', () => {
    const line = pairStatusLine({
      paired: false,
      name: 'ELIC V2',
      detail: 'PIN yanlış / kimlik doğrulama başarısız — PIN\'i kontrol edin',
    });
    expect(line).toContain('Eşleşmedi');
    expect(line).toContain('PIN yanlış');
    expect(line).toContain('yeniden deneyin');
    expect(pairStatusLine({ paired: false, detail: '' })).toContain('sebep bildirilmedi');
  });

  it('hatada yalnız ölçülen hata yazılır', () => {
    const line = pairStatusLine({ paired: false, error: 'PowerShell çalıştırılamadı' });
    expect(line).toContain('Eşleşme hatası: PowerShell çalıştırılamadı');
    expect(line).not.toContain('Eşleşmedi ·');
    expect(pairStatusLine(null)).toBe('Eşleşme: yanıt yok');
  });
});

describe('pairAttemptAllowed — düğme kapısı', () => {
  it('cihaz ve PIN olmadan denemez, hata yolunu söyler', () => {
    expect(pairAttemptAllowed('', '1234').ok).toBe(false);
    expect(pairAttemptAllowed('', '1234').error).toContain('Cihazları Listele');
    expect(pairAttemptAllowed('id-1', 'abc').ok).toBe(false);
    const ok = pairAttemptAllowed('id-1', '');
    expect(ok.ok).toBe(true);
    expect(ok.pin).toBe(PAIR_PIN_DEFAULT);
  });
});
