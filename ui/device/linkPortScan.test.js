import { describe, expect, it } from 'vitest';
import {
  attemptHasData,
  formatPortScanLine,
  portScanAppliedText,
  portScanHintText,
  portScanState,
  portScanWinners,
} from './linkPortScan.js';

/**
 * OTOMATİK PORT TARAMASI — tek satır özet.
 *
 * Ölçüm Rust'tan gelir; burada kilitlenen şey KARAR ve SÖZCÜKLER: "veri veren",
 * "veri vermedi", "portu açamadı" ve "denenmedi" birbirine karışmaz, sayı
 * uydurulmaz. Panel yalnız bu satırı basar.
 */

const attempt = (port, baud, bytes, extra = {}) => ({
  port,
  baud,
  bytes,
  chunks: bytes > 0 ? 2 : 0,
  waitedMs: 700,
  ...extra,
});

describe('portScanWinners', () => {
  it('yalnız bayt gelen ve açma hatası olmayan denemeler kazanır', () => {
    const scan = {
      attempts: [
        attempt('COM3', 9600, 0),
        attempt('COM3', 115200, 348),
        attempt('COM5', 9600, 12, { error: 'COM5 açılamadı: erişim reddedildi' }),
      ],
    };
    expect(portScanWinners(scan)).toEqual([{ port: 'COM3', baud: 115200, bytes: 348 }]);
    expect(portScanState(scan)).toBe('ok');
    expect(attemptHasData(scan.attempts[2])).toBe(false);
  });

  it('birden çok kazanan sırayla döner; veri yoksa durum fail', () => {
    const scan = {
      attempts: [attempt('COM4', 9600, 5), attempt('COM3', 115200, 9)],
    };
    expect(portScanWinners(scan).map((w) => `${w.port}@${w.baud}`)).toEqual(['COM4@9600', 'COM3@115200']);
    expect(portScanState({ attempts: [attempt('COM4', 9600, 0)] })).toBe('fail');
    expect(portScanState(null)).toBe('fail');
  });
});

describe('formatPortScanLine', () => {
  it('kazananı, sessiz denemeleri ve süreyi TEK satırda yazar', () => {
    const line = formatPortScanLine({
      attempts: [
        attempt('COM3', 9600, 0),
        attempt('COM3', 19200, 0),
        attempt('COM3', 115200, 348),
      ],
      skipped: 0,
      totalMs: 2_400,
    });
    expect(line).toContain('1 port · 3 hız · 3 deneme');
    expect(line).toContain('✓ veri veren: COM3 @ 115200 (348 bayt)');
    expect(line).toContain('✕ 2 veri vermedi');
    expect(line.split('\n')).toHaveLength(1);
  });

  it('açılamayan portu "veri vermedi"den AYRI söyler', () => {
    const line = formatPortScanLine({
      attempts: [
        attempt('COM5', 9600, 0, { error: 'COM5 açılamadı: erişim reddedildi' }),
        attempt('COM5', 19200, 0, { error: 'COM5 açılamadı: erişim reddedildi' }),
        attempt('COM3', 9600, 0),
      ],
      totalMs: 2_100,
    });
    expect(line).toContain('✓ veri veren yok');
    expect(line).toContain('✕ 1 veri vermedi');
    expect(line).toContain('⚠ 2 port açılamadı');
  });

  it('bütçeye takılan denemeyi "denenmedi" olarak yazar', () => {
    const line = formatPortScanLine({
      attempts: [attempt('COM3', 9600, 0)],
      skipped: 4,
      totalMs: 20_010,
    });
    expect(line).toContain('⏭ 4 denenmedi (süre bütçesi)');
    expect(line).not.toContain('veri veren:');
  });

  it('hiç deneme yapılmadıysa uydurma sayı yazmaz', () => {
    expect(formatPortScanLine({ attempts: [], skipped: 0, totalMs: 0 })).toContain(
      'deneme yapılamadı',
    );
    expect(formatPortScanLine({ attempts: [], skipped: 3 })).toContain('süre bütçesine takıldı');
    expect(formatPortScanLine({ error: 'Seri port bulunamadı' })).toBe(
      'Port taraması: Seri port bulunamadı',
    );
  });
});

describe('uygulama ve ipucu satırları', () => {
  it('bulunan kombinasyonu seçim metni olarak verir, BAĞLANMAZ', () => {
    const scan = { attempts: [attempt('COM3', 9600, 0), attempt('COM3', 57600, 50)] };
    expect(portScanAppliedText(scan)).toBe('COM3 · 57600 seçildi — BAĞLAN ile oturumu açın');
    expect(portScanAppliedText({ attempts: [attempt('COM3', 9600, 0)] })).toBe('');
  });

  it('hiç veri yoksa sebebi ayırır: portlar kilitli ya da yayın başlamamış', () => {
    const locked = {
      attempts: [
        attempt('COM5', 9600, 0, { error: 'açılamadı' }),
        attempt('COM6', 9600, 0, { error: 'açılamadı' }),
      ],
    };
    expect(portScanHintText(locked)).toContain('cihazın kendi programını kapatın');
    const silent = { attempts: [attempt('COM3', 9600, 0)] };
    expect(portScanHintText(silent)).toContain('veri akışını başlatın');
    expect(portScanHintText({ attempts: [attempt('COM3', 9600, 5)] })).toBe('');
  });
});
