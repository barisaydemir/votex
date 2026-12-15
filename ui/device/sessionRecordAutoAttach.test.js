import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * OTOMATİK İLİŞTİRME SÖZLEŞMESİ (kaynak düzeyinde).
 *
 * Operatör kuralı: "Tarama bitince oturum kaydı o turun vaka kaydına otomatik
 * iliştirilir — elle düğme basılmaz." Bu test o bağlantının SESSİZCE
 * kaybolmamasını kilitler: karar saf modülde (`sessionRecord.test.js`), panel
 * çağrısı burada ölçülür.
 *
 * Davranış (attach/skip/not) canlı kontrolde `autoAttachRecordingToCase`
 * yuvasıyla doğrulandı; burada yalnız "kim, ne zaman çağırıyor" var.
 */
const deviceSrc = readFileSync(join(process.cwd(), 'ui', 'ui', 'deviceLink.js'), 'utf8');

/** Bir fonksiyonun gövdesini kaba ama yeterli biçimde keser. */
function fnBody(src, marker, length = 1600) {
  const at = src.indexOf(marker);
  expect(at, `${marker} bulunmalı`).toBeGreaterThan(-1);
  return src.slice(at, at + length);
}

describe('tarama bitince otomatik iliştirme bağlantısı', () => {
  it('Bitir ve Kaydet akışı otomatik iliştirmeyi çağırır', () => {
    const body = fnBody(deviceSrc, 'async function handleFinish()', 900);
    expect(body).toContain('await maybeAutoArchive(');
    expect(body).toContain('await autoAttachRecordingToCase({ caseId: SESSION.runCaseId() })');
    // Sıra önemli: kayıt, vaka kaydı oluştuktan SONRA iliştirilir.
    expect(body.indexOf('maybeAutoArchive')).toBeLessThan(body.indexOf('autoAttachRecordingToCase'));
    // Açık arşiv kimliğine DÜŞMEMELİ: eski bir vakanın klasörü olabilir.
    expect(body).not.toContain('state.legacyArchiveEntryId');
  });

  it('elle durdurulan kayıt da bu turun vaka kaydına iliştirilir', () => {
    const body = fnBody(deviceSrc, 'export async function stopSessionRecording()', 1400);
    expect(body).toContain('autoAttachRecordingToCase({ caseId: SESSION.runCaseId(), record: st, refresh: false })');
  });

  it('yeni kayıt / akış sıfırlama tur kimliğini temizler (önceki vakaya yazılmaz)', () => {
    // Kayıt künyesi (0.4.531): imza meta alır, gövde kuralı aynı kalır.
    // Pencere 1800: gövdeye çift-başlatma kapısı + ad penceresi kapısı girdi
    // (tur kimliği temizliği hâlâ bu yolun içinde — kural aynı).
    const start = fnBody(deviceSrc, 'export async function startSessionRecording(meta = {})', 1800);
    expect(start).toContain('SESSION.clearRunCase()');
    const reset = fnBody(deviceSrc, '$("btn-bt-reset")?.addEventListener', 900);
    expect(reset).toContain('SESSION.clearRunCase()');
  });

  it('analiz yolu yalnız YENİ oluşan vaka kaydına iliştirir (eski vakaya kayıt düşmez)', () => {
    const body = fnBody(deviceSrc, 'async function handleAnalyze()', 3800);
    expect(body).toContain('const previousCaseId = state.legacyArchiveEntryId;');
    expect(body).toContain('state.legacyArchiveEntryId !== previousCaseId');
    expect(body).toContain('await autoAttachRecordingToCase({ caseId: createdId })');
  });

  it('karar tek kaynaktan okunur (panele kopyalanmış ikinci kural yok)', () => {
    expect(deviceSrc).toContain('recordAttachDecision({');
    // Ham karşılaştırma panele geri gelmemeli: karar `sessionRecord`ta.
    expect(deviceSrc).not.toMatch(/record\?\.bytes\s*>\s*0/);
    expect(deviceSrc).not.toContain('already-attached');
  });

  it('Rust kaydı kapatınca yerel yol korunur (yoksa iliştirmenin hedefi kalmaz)', () => {
    const body = fnBody(deviceSrc, 'function applyRecordStatus(st)', 640);
    expect(body).toContain('SESSION.setRecord(mergeRecordStatus(SESSION.record(), st))');
    expect(body).not.toContain('incoming.path');
  });
});
