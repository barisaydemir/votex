import { describe, expect, it } from 'vitest';
import { SESSION_EVENTS, createDeviceSession } from './deviceSession.js';
import { createLinkMeter } from './linkHealth.js';

function sessionAt(clock) {
  return createDeviceSession({ now: () => clock.t, meter: createLinkMeter() });
}

describe('cihaz oturumu (tek kaynak)', () => {
  it('bağlantı + kayıt + tur kimliği aynı oturumdan okunur', () => {
    const clock = { t: 1000 };
    const s = sessionAt(clock);
    s.setLink({ connected: true, transport: 'serial', port: 'COM5', baud: 38400 });
    s.setRecord({ active: true, path: 'C:/kayit.bin', bytes: 10 });
    s.setRunCase('vaka-7');
    expect(s.link()).toMatchObject({ connected: true, port: 'COM5', baud: 38400 });
    expect(s.record()).toMatchObject({ active: true, bytes: 10 });
    expect(s.runCaseId()).toBe('vaka-7');
    // `link()` referansı korunur — panel her olayda yeni nesne kurmaz.
    const ref = s.link();
    s.setLink({ connected: true, messageCount: 3 });
    expect(s.link()).toBe(ref);
    expect(ref.messageCount).toBe(3);
  });

  it('veri sayacı/hızı tek çağrıda güncellenir ve olay yayınlanır', () => {
    const clock = { t: 1000 };
    const s = sessionAt(clock);
    const events = [];
    s.on(SESSION_EVENTS.DATA, (snap) => events.push(snap.link));
    s.on(SESSION_EVENTS.HEALTH, () => events.push('health'));
    s.setLink({ connected: true });
    clock.t = 1200;
    s.noteData({ bytes: 12 });
    clock.t = 1400;
    s.noteData({ bytes: 8 });
    expect(s.link().messageCount).toBe(2);
    expect(s.link().byteCount).toBe(20);
    expect(s.lastDataAt()).toBe(1400);
    expect(events.filter((e) => e !== 'health')).toHaveLength(2);
    expect(s.health().level).toBe('ok');
  });

  it('yeni bağlantı önceki hız/sessizlik ölçümünü taşımaz', () => {
    const clock = { t: 1000 };
    const s = sessionAt(clock);
    s.setLink({ connected: true });
    s.noteData({ bytes: 1 });
    s.setLink({ connected: false });
    expect(s.health().level).toBe('offline');
    s.setLink({ connected: true });
    expect(s.lastDataAt()).toBe(null);
    expect(s.health().level).toBe('waiting');
  });

  it('yeniden bağlanma metni sağlık satırına girer, bağlanınca temizlenir', () => {
    const clock = { t: 1000 };
    const s = sessionAt(clock);
    s.setLink({ connected: false });
    s.setReconnect({ active: true, attempt: 1, nextAt: 3000, lastError: 'cihaz koptu' });
    const health = s.health();
    expect(health.text).toContain('yeniden bağlanılıyor');
    expect(health.text).toContain('2.0 sn sonra');
    expect(health.clause).toBe(health.text);
    s.setLink({ connected: true });
    expect(s.reconnect()).toMatchObject({ active: false, attempt: 0 });
    expect(s.health().text).toContain('Bağlı');
  });

  it('hedef ve sonraki vaka kimliği ayrı alanlardır (kopmada hedef yaşar)', () => {
    const s = sessionAt({ t: 0 });
    s.setTarget({ transport: 'ble', deviceId: 'AA:BB' });
    s.setRunCase('vaka-1');
    s.setLink({ connected: false });
    expect(s.target()).toMatchObject({ transport: 'ble', deviceId: 'AA:BB' });
    expect(s.runCaseId()).toBe('vaka-1');
    s.clearTarget();
    expect(s.target()).toBe(null);
  });

  it('akış sıfırlama bağlantıyı/hedefi korur, sayaçları temizler', () => {
    const clock = { t: 1000 };
    const s = sessionAt(clock);
    s.setLink({ connected: true, transport: 'serial', port: 'COM1' });
    s.setTarget({ transport: 'serial', portName: 'COM1', baud: 9600 });
    s.noteData({ bytes: 5 });
    s.resetStream();
    expect(s.link().connected).toBe(true);
    expect(s.link().messageCount).toBe(0);
    expect(s.link().byteCount).toBe(0);
    expect(s.target()).toMatchObject({ portName: 'COM1' });
  });

  it('dinleyici hataları diğer dinleyicileri durdurmaz', () => {
    const s = sessionAt({ t: 0 });
    let called = false;
    s.on(SESSION_EVENTS.LINK, () => {
      throw new Error('patladı');
    });
    s.on(SESSION_EVENTS.LINK, () => {
      called = true;
    });
    s.setLink({ connected: true });
    expect(called).toBe(true);
  });

  it('tam sıfırlama tüm alanları başlangıca döndürür', () => {
    const s = sessionAt({ t: 0 });
    s.setLink({ connected: true, port: 'COM9', messageCount: 4 });
    s.setRecord({ active: true });
    s.setRunCase('vaka');
    s.markAttached('vaka', 'C:/x.bin');
    s.setTarget({ transport: 'ble', deviceId: '1' });
    s.setReconnect({ active: true, attempt: 2 });
    s.reset();
    expect(s.link()).toMatchObject({ connected: false, messageCount: 0 });
    expect(s.record()).toBe(null);
    expect(s.runCaseId()).toBe('');
    expect(s.attached()).toEqual({ caseId: '', path: '' });
    expect(s.target()).toBe(null);
    expect(s.reconnect()).toMatchObject({ active: false, attempt: 0 });
  });
});
