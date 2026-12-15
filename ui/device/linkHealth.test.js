import { describe, expect, it } from 'vitest';
import {
  LINK_HEALTH_LEVELS,
  LINK_RATE_MIN_SPAN_MS,
  LINK_SILENT_MS,
  createLinkMeter,
  isLinkHealthy,
  linkHealthStatus,
} from './linkHealth.js';

describe('paket hızı ölçer', () => {
  it('sayaç farkını zaman penceresinden hesaplar', () => {
    const m = createLinkMeter();
    m.sample(0, 0);
    m.sample(1000, 3);
    m.sample(2000, 6);
    expect(m.snapshot()).toMatchObject({ packets: 6, spanMs: 2000, rate: 3 });
  });

  it('ölçüm için yeterli süre yoksa hız UYDURULMAZ', () => {
    const m = createLinkMeter();
    m.sample(0, 0);
    m.sample(400, 4);
    const s = m.snapshot();
    expect(s.rate).toBe(null);
    expect(s.packets).toBe(4);
    expect(s.spanMs).toBeLessThan(LINK_RATE_MIN_SPAN_MS);
  });

  it('veri durunca pencere boşalır (hız 0, eski hız donmaz)', () => {
    const m = createLinkMeter({ windowMs: 3000 });
    m.sample(0, 0);
    m.sample(1000, 5);
    m.sample(2000, 10);
    // 10 sn boyunca sayaç sabit: eski örnekler pencereden düşer.
    for (let t = 3000; t <= 12_000; t += 1000) m.sample(t, 10);
    expect(m.snapshot().rate).toBe(0);
  });

  it('reset sayaçları temizler', () => {
    const m = createLinkMeter();
    m.sample(0, 0);
    m.sample(1000, 4);
    m.reset();
    expect(m.snapshot()).toEqual({ rate: null, spanMs: 0, packets: 0 });
  });
});

describe('bağlantı sağlığı metni', () => {
  const meterAt = (rate) => {
    const m = createLinkMeter();
    m.sample(0, 0);
    m.sample(1000, rate);
    return m;
  };

  it('bağlı değilken sessizlik iddiası yazmaz', () => {
    const h = linkHealthStatus({ connected: false, now: 5000, lastDataAt: 0 });
    expect(h.level).toBe(LINK_HEALTH_LEVELS.OFFLINE);
    expect(h.text).toBe('Bağlı değil');
    expect(h.clause).toBe('');
    expect(isLinkHealthy(h.level)).toBe(false);
  });

  it('bağlı ama henüz veri yokken bekleme süresini yazar', () => {
    const h = linkHealthStatus({ connected: true, now: 3000, connectedAt: 2000 });
    expect(h.level).toBe(LINK_HEALTH_LEVELS.WAITING);
    expect(h.text).toBe('Bağlı · henüz veri yok (1.0 sn)');
    expect(isLinkHealthy(h.level)).toBe(true);
  });

  it('akan veride paket hızını ve son veri yaşını yazar', () => {
    const h = linkHealthStatus({
      connected: true,
      now: 2200,
      lastDataAt: 2000,
      meter: meterAt(4),
    });
    expect(h.level).toBe(LINK_HEALTH_LEVELS.OK);
    expect(h.rate).toBe(4);
    expect(h.text).toBe('Bağlı · 4 paket/sn · son veri 200 ms önce');
    expect(h.clause).toBe('4 paket/sn · son veri 200 ms önce');
  });

  it('yeterli süre geçmeden hız yazmaz', () => {
    const meter = createLinkMeter();
    meter.sample(0, 0);
    const h = linkHealthStatus({ connected: true, now: 500, lastDataAt: 400, meter });
    expect(h.rate).toBe(null);
    expect(h.text).toContain('hız ölçülüyor');
  });

  it(`sessizlik eşiğinde (${LINK_SILENT_MS} ms) uyarıya döner`, () => {
    const before = linkHealthStatus({
      connected: true,
      now: LINK_SILENT_MS - 1,
      lastDataAt: 0,
      meter: meterAt(2),
    });
    expect(before.level).toBe(LINK_HEALTH_LEVELS.OK);

    const after = linkHealthStatus({
      connected: true,
      now: LINK_SILENT_MS,
      lastDataAt: 0,
      meter: meterAt(2),
    });
    expect(after.level).toBe(LINK_HEALTH_LEVELS.SILENT);
    expect(after.silentMs).toBe(LINK_SILENT_MS);
    expect(after.text).toContain('cihaz sessiz');
    expect(after.text).not.toContain('Bağlı ·');
    // Eşik metni SABİTTEN türetilir (literal "4.0 sn" yazma — sonda eşiği ölçüyor).
    expect(after.clause).toContain(`${(LINK_SILENT_MS / 1000).toFixed(1)} sn veri yok`);
  });

  it('gelecekteki/bozuk zaman damgası negatif sessizlik üretmez', () => {
    const h = linkHealthStatus({ connected: true, now: 1000, lastDataAt: 5000 });
    expect(h.silentMs).toBe(0);
    expect(h.text).toContain('son veri 0 ms önce');
  });

  it('bozuk meter girdisi patlamaz', () => {
    const h = linkHealthStatus({
      connected: true,
      now: 1000,
      lastDataAt: 900,
      meter: { snapshot: () => ({ rate: 'abc' }) },
    });
    expect(h.level).toBe(LINK_HEALTH_LEVELS.OK);
    expect(h.rate).toBe(null);
  });
});
