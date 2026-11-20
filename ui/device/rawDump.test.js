import { describe, expect, it } from 'vitest';
import {
  RAW_DUMP_LIMIT_BYTES,
  RAW_DUMP_MODES,
  asciiOf,
  base64ToBytes,
  createRawDump,
  hexDumpLines,
  padDisplayText,
  padDisplayValue,
  rawDumpHeader,
  rawDumpSaveText,
  rawDumpView,
} from './rawDump.js';

const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');

describe('ekran değer tamamlama (yalnız görünüm)', () => {
  it('pozitif değer 4 haneye sıfırla tamamlanır', () => {
    expect(padDisplayValue(559)).toBe('0559');
    expect(padDisplayValue(0)).toBe('0000');
  });

  it('negatif değer işaretten sonra 4 haneye tamamlanır', () => {
    expect(padDisplayValue(-45)).toBe('-0045');
    expect(padDisplayValue(-245)).toBe('-0245');
  });

  it('5 haneli değer kesilmez', () => {
    expect(padDisplayValue(12800)).toBe('12800');
    expect(padDisplayValue(-11444)).toBe('-11444');
  });

  it('metin içindeki tam sayılar tamamlanır, ondalık ve harf olmayan parçalar kalır', () => {
    expect(padDisplayText('-14,927,500,0,10,7,62,-245,-27,559,0,9')).toBe(
      '-0014,0927,0500,0000,0010,0007,0062,-0245,-0027,0559,0000,0009'
    );
    expect(padDisplayText('12.5 ab 7')).toBe('12.5 ab 0007');
  });

  it('kaydetme metni ham kalır, görünüm tamamlanır', () => {
    const fields = { transport: 'ble', messageCount: 1, byteCount: 4 };
    const view = { mode: RAW_DUMP_MODES.TEXT, text: '559,-45' };
    expect(rawDumpView(view)).toBe('0559,-0045');
    expect(rawDumpSaveText(view, fields)).toContain('\n559,-45');
    expect(rawDumpSaveText(view, fields)).not.toContain('0559');
  });

  it('kaydetme görünüm kırpmadan tam ham veriyi yazar', () => {
    const fields = { transport: 'ble', messageCount: 1, byteCount: 4 };
    const text = '1,2\r\n'.repeat(5000);
    const saved = rawDumpSaveText({ mode: RAW_DUMP_MODES.TEXT, text }, fields);
    expect(saved.endsWith(text)).toBe(true);
    expect(saved).not.toContain('görünümde yok');
  });
});

describe('base64 ve hex biçimleri', () => {
  it('base64 → baytlar; bozuk girdi uydurma bayt üretmez', () => {
    expect([...base64ToBytes(b64('AB'))]).toEqual([65, 66]);
    expect(base64ToBytes('!!!').length).toBe(0);
    expect(base64ToBytes('').length).toBe(0);
    expect(base64ToBytes(null).length).toBe(0);
  });

  it('hex dökümü 16 baytlık satırlar + ascii kolonu', () => {
    const bytes = new Uint8Array([0x41, 0x42, 0x00, 0x1f, 0x7f, 0x80]);
    const lines = hexDumpLines(bytes, { perLine: 4 });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('00000000  41 42 00 1f  |AB..|');
    expect(lines[1]).toBe('00000004  7f 80        |..|');
  });

  it('ascii kolonu yazdırılamayanı nokta yapar', () => {
    expect(asciiOf(new Uint8Array([32, 126, 31, 127]))).toBe(' ~..');
  });

  it('kaydırma ofseti hex adresini ilerletir', () => {
    const lines = hexDumpLines(new Uint8Array([1, 2]), { perLine: 2, offset: 16 });
    expect(lines[0].startsWith('00000010')).toBe(true);
  });
});

describe('halka tampon', () => {
  it('sınırı aşan veri kırpılır ama toplam sayaç hepsini sayar', () => {
    const dump = createRawDump({ limitBytes: 10 });
    dump.pushBytes(new Uint8Array([1, 2, 3, 4, 5, 6]));
    dump.pushBytes(new Uint8Array([7, 8, 9, 10, 11, 12]));
    const stats = dump.stats();
    expect(stats.totalBytes).toBe(12);
    expect(stats.keptBytes).toBe(10);
    expect(stats.trimmedBytes).toBe(2);
    expect([...dump.bytes()]).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('tek parça sınırı aşarsa parçanın başından kırpar', () => {
    const dump = createRawDump({ limitBytes: 4 });
    dump.pushBytes(new Uint8Array([1, 2, 3, 4, 5, 6, 7]));
    expect([...dump.bytes()]).toEqual([4, 5, 6, 7]);
    expect(dump.stats().trimmedBytes).toBe(3);
  });

  it('metin görünümü çok baytlı karakteri parça sınırında bozmaz', () => {
    const dump = createRawDump();
    const utf8 = new TextEncoder().encode('ğı'); // 4 bayt
    dump.pushBytes(utf8.subarray(0, 3));
    dump.pushBytes(utf8.subarray(3));
    expect(dump.text()).toBe('ğı');
  });

  it('temizleme sayaçları sıfırlar', () => {
    const dump = createRawDump();
    dump.pushBytes(new Uint8Array([1, 2, 3]));
    dump.clear();
    expect(dump.stats()).toMatchObject({ totalBytes: 0, keptBytes: 0, trimmedBytes: 0 });
    expect(dump.text()).toBe('');
  });

  it('varsayılan sınır 256 KB', () => {
    expect(createRawDump().stats().limitBytes).toBe(RAW_DUMP_LIMIT_BYTES);
  });

  it('base64 yolu bt-data parçasını tampona yazar', () => {
    const dump = createRawDump();
    expect(dump.pushBase64(b64('{"a":1}'))).toBe(7);
    expect(dump.text()).toBe('{"a":1}');
  });
});

describe('duraklatma', () => {
  it('duraklatılmışken gelen baytlar sayılır ve tampona yazılır', () => {
    const dump = createRawDump();
    dump.pause();
    dump.pushBytes(new Uint8Array([1, 2, 3]));
    expect(dump.stats().pendingWhilePaused).toBe(3);
    expect(dump.stats().keptBytes).toBe(3);
    expect(dump.isPaused()).toBe(true);
    dump.resume();
    expect(dump.stats().pendingWhilePaused).toBe(0);
    expect(dump.isPaused()).toBe(false);
  });
});

describe('görünüm ve kaydetme metni', () => {
  it('kip seçimi tek yerden: text/hex', () => {
    const dump = createRawDump();
    dump.pushBytes(new TextEncoder().encode('OK\n'));
    expect(rawDumpView({ mode: RAW_DUMP_MODES.TEXT, text: dump.text() })).toBe('OK\n');
    const hex = rawDumpView({ mode: RAW_DUMP_MODES.HEX, hexLines: hexDumpLines(dump.bytes()) });
    expect(hex).toMatch(/^00000000  4f 4b 0a/);
  });

  it('bilinmeyen kip metin görünümüne düşer (uydurma hex yok)', () => {
    expect(rawDumpView({ mode: 'saçma', text: 'abc' })).toBe('abc');
  });

  it('görünüm SON parçayı gösterir ve kırpmayı açıkça söyler', () => {
    const text = 'A'.repeat(100) + 'SON';
    const shown = rawDumpView({ mode: RAW_DUMP_MODES.TEXT, text }, { tailChars: 10 });
    expect(shown.endsWith('AAAAAAASON')).toBe(true);
    expect(shown).toContain('görünümde yok');
    expect(shown).toContain('Kaydet tamamını yazar');
    // Sınır içindeki metin kırpılmaz, uyarı satırı ÜRETİLMEZ.
    expect(rawDumpView({ mode: RAW_DUMP_MODES.TEXT, text: 'kısa' }, { tailChars: 10 })).toBe('kısa');

    const lines = Array.from({ length: 30 }, (_, i) => `satır ${i}`);
    const hex = rawDumpView({ mode: RAW_DUMP_MODES.HEX, hexLines: lines }, { tailLines: 5 });
    const rows = hex.split('\n');
    expect(rows[0]).toContain('önceki 25 satır görünümde yok');
    expect(rows).toHaveLength(6);
    expect(rows[5]).toBe('satır 29');
  });

  it('başlık ölçülen değerleri yazar, kırpma varsa söyler', () => {
    const head = rawDumpHeader({ transport: 'serial', port: 'COM5', baud: 115200, messageCount: 12, byteCount: 400, trimmedBytes: 3 });
    expect(head).toContain('taşıma: serial');
    expect(head).toContain('port: COM5');
    expect(head).toContain('baud: 115200');
    expect(head).toContain('paket: 12');
    expect(head).toContain('kırpılan: 3 bayt');
    expect(rawDumpHeader({})).toContain('taşıma: bilinmiyor');
  });

  it('kaydetme metni başlık + görünüm; veri yoksa gövde satırı ÜRETİLMEZ', () => {
    const dump = createRawDump();
    const fields = { transport: 'serial', port: 'COM5', baud: 9600, byteCount: 0 };
    const head = rawDumpHeader(fields);
    const empty = rawDumpSaveText({ mode: RAW_DUMP_MODES.TEXT, text: '' }, fields);
    expect(empty).toBe(head);
    expect(empty.split('\n')).toHaveLength(2);

    dump.pushBytes(new TextEncoder().encode('x'));
    const saved = rawDumpSaveText({ mode: RAW_DUMP_MODES.TEXT, text: dump.text() }, fields);
    expect(saved).toBe(`${head}\nx`);
  });
});
