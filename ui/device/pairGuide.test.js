import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAIR_DEVICE,
  PIN_ENTRY_NOTE,
  emptyScanText,
  pairGuideLines,
  pairGuideText,
  pairingFailureHint,
} from './pairGuide.js';

/**
 * PIN'li eşleşme rehberi (saf) — sahada ÖLÇÜLEN iki durumun sözleşmesi:
 * cihaz BLE listesinde yok (Classic/SPP reklam yayınlamaz) ve PIN'li cihaz
 * eşleşmeden bağlanmıyor. Uygulama PIN YAZAMAZ; metin yolu gösterir.
 */
describe('pairGuide — varsayılan cihaz ve PIN', () => {
  it('operatörün bildirdiği cihazı taşır (ad + PIN)', () => {
    expect(DEFAULT_PAIR_DEVICE.name).toBe('ELIC V2');
    expect(DEFAULT_PAIR_DEVICE.pin).toBe('1234');
  });

  it('boş ad/PIN varsayılana düşer (sessiz boş ad yazılmaz)', () => {
    const line = pairGuideText({ name: '   ', pin: '' });
    expect(line).toContain('ELIC V2');
    expect(line).toContain('PIN 1234');
    const custom = pairGuideText({ name: 'PROTON', pin: '4321' });
    expect(custom).toContain('PROTON');
    expect(custom).toContain('PIN 4321');
    expect(custom).not.toContain('ELIC V2');
  });

  it("PIN penceresi Windows'undur — uygulama PIN yazamaz", () => {
    expect(PIN_ENTRY_NOTE).toContain('uygulama PIN yazamaz');
    const line = pairGuideText();
    expect(line).toContain('PIN');
    // "eşleştirildi" İDDİASI yok: yalnız yol yazılır.
    expect(line).not.toContain('eşleştirildi');
  });
});

describe('pairGuideText — panelin tek satırı', () => {
  it('Windows ayar yolunu ve PIN adımını verir', () => {
    const line = pairGuideText({ transport: 'ble' });
    expect(line).toContain('Ayarlar → Bluetooth ve cihazlar → Cihaz ekle');
    expect(line).toContain('PIN 1234');
    expect(line).toContain('sonra Cihaz Ara');
    expect(line).not.toContain('\n');
  });

  it('seri taşımada port yolunu söyler (tarama değil)', () => {
    const line = pairGuideText({ transport: 'serial' });
    expect(line).toContain('Seri port (COM / SPP)');
    expect(line).toContain('Portları Yenile');
    expect(line).not.toContain('Cihaz Ara');
  });

  it('macOS/Linux yolu platforma göre yazılır', () => {
    expect(pairGuideText({ platform: 'darwin' })).toContain('Sistem Ayarları → Bluetooth');
    expect(pairGuideText({ platform: 'linux' })).toContain('Bluetooth ayarları → Yeni cihaz');
  });

  it('BLE satırı Classic cihazın listede neden olmadığını da taşır', () => {
    expect(pairGuideText({ transport: 'ble' })).toContain('Classic/SPP cihazsa');
  });
});

describe('pairGuideLines — tooltip/günlük adımları', () => {
  it('üç satır: eşleştir · bağla · not', () => {
    const lines = pairGuideLines({ transport: 'serial' });
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('1) Eşleştir:');
    expect(lines[0]).toContain('PIN 1234');
    expect(lines[1]).toContain('2) Bağla:');
    expect(lines[1]).toContain('Portları Yenile');
    expect(lines[2]).toContain('3) Not:');
    expect(lines[2]).toContain(PIN_ENTRY_NOTE);
  });
});

describe('pairingFailureHint — ölçülen eşleşme hataları', () => {
  it('WinRT/btleplug imlerini tanır ve yolu yazar', () => {
    for (const message of [
      'Bağlanılamadı: Erişim reddedildi. (0x80070005)',
      'Access is denied.',
      'Authentication failed',
      'The device requires insufficient authentication',
      'pairing required',
      'eşleştirme gerekiyor',
      'Kimlik doğrulama başarısız',
    ]) {
      const hint = pairingFailureHint(message);
      expect(hint, message).toContain('eşleşme gerekli');
      expect(hint, message).toContain('ELIC V2');
      expect(hint, message).toContain('PIN 1234');
    }
  });

  it('Türkçe büyük harf ve İ imi de okunur (aynı normalizasyon)', () => {
    const hint = pairingFailureHint('EŞLEŞTİRME GEREKLİ — CİHAZ KİMLİK DOĞRULAMA');
    expect(hint).toContain('eşleşme gerekli');
    const denied = pairingFailureHint('ACCESS IS DENIED');
    expect(denied).toContain('eşleşme gerekli');
  });

  it('eşleşme hatası olmayan metinde ipucu uydurulmaz', () => {
    for (const message of ['', '   ', null, 42, {}, 'cihaz bulunamadı', 'port kapandı', 'Cihaz 6 sn içinde yeniden görünmedi']) {
      expect(pairingFailureHint(message), String(message)).toBe('');
    }
  });
});

describe('emptyScanText — boş BLE listesi', () => {
  it('"cihaz yok" değil "Classic/SPP eşleşmeden görünmez" der ve yolu ekler', () => {
    const line = emptyScanText();
    expect(line).toContain('Cihaz görünmedi');
    expect(line).toContain('Classic/SPP cihaz eşleşmeden listede YOKTUR');
    expect(line).toContain('PIN 1234');
    expect(line).toContain('Cihaz Ara');
    expect(line).not.toContain('\n');
  });

  it('seri taşımada port yolunu söyler', () => {
    expect(emptyScanText({ transport: 'serial' })).toContain('Portları Yenile');
  });
});
