import { describe, expect, it } from 'vitest';
import {
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  reconnectDecision,
  reconnectDelayMs,
  reconnectText,
} from './reconnectPolicy.js';

describe('yeniden bağlanma politikası', () => {
  it('bekleme üstel artar ve tavanda durur', () => {
    expect(reconnectDelayMs(1)).toBe(RECONNECT_BASE_DELAY_MS);
    expect(reconnectDelayMs(2)).toBe(RECONNECT_BASE_DELAY_MS * 2);
    expect(reconnectDelayMs(3)).toBe(RECONNECT_BASE_DELAY_MS * 4);
    expect(reconnectDelayMs(20)).toBe(RECONNECT_MAX_DELAY_MS);
    expect(reconnectDelayMs(0)).toBe(RECONNECT_BASE_DELAY_MS);
  });

  it('bağlıyken deneme yapılmaz', () => {
    const d = reconnectDecision({ connected: true, attempt: 3, nextAt: 0, now: 5000 });
    expect(d).toEqual({ action: 'idle', attempt: 0, delayMs: 0 });
  });

  it('deneme sayısı SINIRSIZDIR — yüksek denemede bile bırakmaz', () => {
    const d = reconnectDecision({ attempt: 50, now: 1000 });
    expect(d.action).toBe('connect');
    expect(reconnectText({ attempt: 50 })).toContain('deneme 51');
    expect(reconnectText({ attempt: 50 })).not.toContain('bırakıldı');
  });

  it('zamanı gelmemiş denemede kalan süreyi söyler, gelen denemede connect der', () => {
    const wait = reconnectDecision({ attempt: 1, nextAt: 5000, now: 2000 });
    expect(wait).toEqual({ action: 'wait', attempt: 1, delayMs: 3000 });
    const go = reconnectDecision({ attempt: 1, nextAt: 5000, now: 5000 });
    expect(go).toEqual({ action: 'connect', attempt: 2, delayMs: 0 });
  });

  it('metin deneme sayısını, kalan süreyi ve hatayı yazar', () => {
    const text = reconnectText({ attempt: 1, nextInMs: 1500, error: 'cihaz koptu' });
    expect(text).toContain('deneme 2');
    expect(text).toContain('1.5 sn sonra');
    expect(text).toContain('cihaz koptu');
    expect(reconnectText({ attempt: 1, nextInMs: 0 })).toContain('şimdi');
  });
});
