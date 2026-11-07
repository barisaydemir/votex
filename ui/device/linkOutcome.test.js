import { describe, expect, it } from 'vitest';
import { LINK_FAILURE_REASON, readLinkOutcome } from './linkOutcome.js';

/**
 * BAĞLANTI SONUCU — TEK KURAL.
 *
 * Ölçülen vaka (0.4.415): cihaz yokken BLE "Bağlan" basıldı; Rust hatayı
 * `trace.error`da döndürdü, `status` alanı hiç gelmedi; panel başarı dalına
 * düşüp "Bağlandı — KAYIT" yazdı (sağlık satırı "Bağlı değil" derken).
 */
describe('readLinkOutcome — BLE (trace taşıyan sonuç)', () => {
  it('başarı: status.connected true ise durum nesnesi döner, sebep YOK', () => {
    const status = { connected: true, deviceName: 'PROTON', subscribed: ['notify'] };
    const out = readLinkOutcome({ status, trace: { stages: [], totalMs: 12 }, services: [] });
    expect(out.connected).toBe(true);
    expect(out.reason).toBeNull();
    expect(out.status).toBe(status);
  });

  it('başarısızlık: `status` alanı HİÇ yoksa bağlantı kurulmuş SAYILMAZ, sebep trace.error', () => {
    const out = readLinkOutcome({
      trace: { stages: [{ id: 'adapter' }], error: 'Bluetooth adaptörü bulunamadı' },
      services: [],
    });
    expect(out.connected).toBe(false);
    expect(out.reason).toBe('Bluetooth adaptörü bulunamadı');
    expect(out.status).toBeNull();
  });

  it('başarısızlık: `status: null` yazılmış olsa da aynı hüküm', () => {
    const out = readLinkOutcome({ status: null, trace: { error: '  cihaz bulunamadı  ' } });
    expect(out.connected).toBe(false);
    expect(out.reason).toBe('cihaz bulunamadı');
  });

  it('trace var ama sebep boşsa UYDURULMAZ: sebep bildirilmedi', () => {
    expect(readLinkOutcome({ trace: {} }).reason).toBe(LINK_FAILURE_REASON);
    expect(readLinkOutcome({ trace: { error: '' } }).reason).toBe(LINK_FAILURE_REASON);
    expect(readLinkOutcome({ trace: { error: '   ' } }).reason).toBe(LINK_FAILURE_REASON);
  });

  it('`connected` truthy olması yetmez: yalnız boolean true kanıttır', () => {
    for (const value of ['true', 1, 'evet', {}]) {
      const out = readLinkOutcome({ status: { connected: value }, trace: { error: 'sebep' } });
      expect(out.connected, String(value)).toBe(false);
      expect(out.reason).toBe('sebep');
    }
  });

  it('iz bırakmayan girdi (boş durum nesnesi) başarı iddiası üretmez', () => {
    const out = readLinkOutcome({ status: {}, trace: { error: 'yok' } });
    expect(out.connected).toBe(false);
    expect(out.reason).toBe('yok');
  });
});

describe('readLinkOutcome — seri (durumu kendi taşıyan sonuç)', () => {
  it('başarı: DeviceLinkStatus doğrudan okunur', () => {
    const serial = { connected: true, transport: 'serial', port: 'COM3', baud: 115200 };
    const out = readLinkOutcome(serial);
    expect(out.connected).toBe(true);
    expect(out.reason).toBeNull();
    expect(out.status).toBe(serial);
  });

  it('başarısızlık: lastError sebep olur', () => {
    const out = readLinkOutcome({ connected: false, port: null, lastError: 'COM3 açılamadı' });
    expect(out.connected).toBe(false);
    expect(out.reason).toBe('COM3 açılamadı');
  });

  it('lastError varsa trace.error geride kalır (tek sebep yazılır)', () => {
    const out = readLinkOutcome({
      connected: false,
      lastError: 'port açılamadı',
      trace: { error: 'genel hata' },
    });
    expect(out.reason).toBe('port açılamadı');
  });
});

describe('readLinkOutcome — okunamayan sonuç', () => {
  it('boş/bozuk girdi sebep uydurmaz, genel cümleyi yazar', () => {
    for (const value of [null, undefined, '', 0, 'yanıt yok']) {
      const out = readLinkOutcome(value);
      expect(out.connected, String(value)).toBe(false);
      expect(out.reason).toBe(LINK_FAILURE_REASON);
      expect(out.status).toBeNull();
    }
  });

  it('başarı durumunda sebep asla yazılmaz (çift hüküm yok)', () => {
    const out = readLinkOutcome({ status: { connected: true, lastError: 'eski hata' } });
    expect(out.connected).toBe(true);
    expect(out.reason).toBeNull();
  });
});
