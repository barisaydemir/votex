import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * OTURUM TEK KAYNAĞI + OTOMATİK YENİDEN BAĞLANMA SÖZLEŞMESİ.
 *
 * Davranış saf modüllerde ölçülür (`deviceSession.test.js`,
 * `reconnectPolicy.test.js`); burada iki panelin AYNI oturumu okuduğu ve
 * kopmada yeniden denemenin bağlı olduğu kilitlenir. Paneller kendi
 * `link`/`record` kopyasını geri getirirse bu test düşer.
 */
const read = (...parts) => readFileSync(join(process.cwd(), ...parts), 'utf8');
const deviceSrc = read('ui', 'ui', 'deviceLink.js');
const liveSrc = read('ui', 'live', 'livePanel.js');

function fnBody(src, marker, length = 1600) {
  const at = src.indexOf(marker);
  expect(at, `${marker} bulunmalı`).toBeGreaterThan(-1);
  return src.slice(at, at + length);
}

describe('cihaz oturumu tek kaynağı', () => {
  it('CİHAZ paneli bağlantı/kaydı oturumdan okur (yerel kopya yok)', () => {
    expect(deviceSrc).toContain('const SESSION = deviceSession;');
    expect(deviceSrc).toContain('const _linkState = SESSION.link();');
    expect(deviceSrc).toContain('SESSION.setRecord(');
    expect(deviceSrc).toContain('SESSION.setRunCase(');
    expect(deviceSrc).not.toMatch(/let _record\s*=/);
    expect(deviceSrc).not.toMatch(/let _runCaseId\s*=/);
    expect(deviceSrc).not.toContain('_recordAttached');
  });

  it('CANLI 3D paneli bağlantı/kaydı oturumdan okur ve olaylara abonedir', () => {
    expect(liveSrc).toContain('import { SESSION_EVENTS, deviceSession }');
    expect(liveSrc).toContain('liveLinkText(deviceSession.link(), deviceSession.health())');
    expect(liveSrc).toContain('const record = deviceSession.record();');
    expect(liveSrc).toContain('deviceSession.on(SESSION_EVENTS.LINK');
    expect(liveSrc).toContain('deviceSession.on(SESSION_EVENTS.RECORD');
    expect(liveSrc).not.toContain('linkRecordStatus');
    expect(liveSrc).not.toContain('linkStatus()');
    expect(liveSrc).not.toMatch(/panel\.link\b/);
    expect(liveSrc).not.toMatch(/panel\.record\b/);
    expect(liveSrc).not.toContain('votex:record-changed');
  });

  it('CANLI 3D kaydı CİHAZ paneliyle aynı fonksiyonlarla yönetir', () => {
    // Kayıt künyesi (0.4.531): panel çözüm izlerini geçirir, imza meta alır.
    expect(liveSrc).toContain('startSessionRecording(recordCues())');
    expect(liveSrc).toContain('stopSessionRecording()');
    expect(deviceSrc).toContain('export async function startSessionRecording(meta = {})');
    expect(deviceSrc).toContain('export async function stopSessionRecording()');
    // Kayıt durumu iki yerde birleştirilmez: birleştirme yalnız CİHAZ panelinde.
    expect(liveSrc).not.toContain('mergeRecordStatus');
  });
});

describe('kopmada otomatik yeniden bağlanma', () => {
  it('kopma olayı denemeyi planlar (sessiz kalmaz)', () => {
    const body = fnBody(deviceSrc, 'listen("bt-link"', 900);
    expect(body).toContain('scheduleReconnect(');
    expect(deviceSrc).toContain('function scheduleReconnect(reason)');
    expect(deviceSrc).toContain('async function runReconnect()');
    expect(deviceSrc).toContain('reconnectDelayMs(');
    // Deneme SAYI SINIRI YOK (operatör kararı, 2026-10-30): bırakma kapısı
    // ve sayacı geri getirme.
    expect(deviceSrc).not.toContain('RECONNECT_MAX_ATTEMPTS');
    expect(deviceSrc).not.toContain('bırakıldı');
  });

  it('elle kesme / Bitir yeniden bağlanmaz (hedef önce silinir)', () => {
    const disconnect = fnBody(deviceSrc, 'async function handleDisconnect()', 600);
    expect(disconnect.indexOf('SESSION.clearTarget()')).toBeLessThan(
      disconnect.indexOf('linkDisconnect()')
    );
    expect(disconnect).toContain('cancelReconnect()');
    const finish = fnBody(deviceSrc, 'async function handleFinish()', 400);
    expect(finish).toContain('SESSION.clearTarget()');
    expect(finish).toContain('cancelReconnect()');
  });

  it('hedef yalnız BAŞARILI bağlantıdan yazılır ve başarıda temizlenir', () => {
    const connect = fnBody(deviceSrc, 'async function handleConnect()', 2400);
    expect(connect).toContain('SESSION.setTarget(');
    expect(connect).toContain('cancelReconnect()');
    const run = fnBody(deviceSrc, 'async function runReconnect()', 2200);
    expect(run).toContain('await startListeners()');
    expect(run).toContain('cancelReconnect()');
    expect(run).toContain('SESSION.setReconnect({ active: true, attempt, lastError: msg })');
  });
});
