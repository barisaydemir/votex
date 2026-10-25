import { describe, expect, it } from 'vitest';
import {
  CHUNK_FALLBACK_BYTES,
  FRAME_SPLITTER_MODES,
  createFrameSplitter,
  learnPeriod,
  splitterSummaryText,
} from './frameSplitter.js';

const b64 = (bytes) => Buffer.from(bytes).toString('base64');

/** 8 baytlık yapay kayıt: son bayt sayaç, gerisi sabit → periyot 8. */
function record(i) {
  return [0xaa, 0x10, i % 256, 0x00, 0x01, 0x02, 0x03, 0x04];
}

function records(count) {
  const out = [];
  for (let i = 0; i < count; i += 1) out.push(...record(i));
  return new Uint8Array(out);
}

describe('learnPeriod — tekrar eden kayıt boyu', () => {
  it('sabit uzunlukta kayıtların boyunu bulur', () => {
    expect(learnPeriod(records(6))).toBe(8);
    expect(learnPeriod(new Uint8Array([1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4]))).toBe(4);
  });

  it('düz akışta periyot iddia etmez (varyans yok)', () => {
    expect(learnPeriod(new Uint8Array(200))).toBe(0);
    expect(learnPeriod(new Uint8Array([7, 7, 7, 7, 7, 7, 7, 7]))).toBe(0);
  });

  it('tekrar yoksa 0 döner', () => {
    const bytes = new Uint8Array(64).map((_, i) => (i * 37) % 251);
    expect(learnPeriod(bytes)).toBe(0);
  });

  it('en küçük periyodu seçer', () => {
    // 4 baytlık desen 12 baytta 3 kez → 4
    const bytes = new Uint8Array([9, 8, 7, 6, 9, 8, 7, 6, 9, 8, 7, 6]);
    expect(learnPeriod(bytes)).toBe(4);
  });
});

describe('satır kipi', () => {
  it('\\n ve \\r\\n ile böler, sonlandırıcıyı çerçeveye katmaz', () => {
    const s = createFrameSplitter();
    const frames = s.pushText('1,2,3\n4,5,6\r\n7');
    expect(frames.map((f) => f.text)).toEqual(['1,2,3', '4,5,6']);
    expect(frames.every((f) => f.mode === FRAME_SPLITTER_MODES.LINE)).toBe(true);
    expect(s.stats()).toMatchObject({ mode: 'line', pendingBytes: 1, framesOut: 2 });
  });

  it('akış bitince kalan parça çerçeve olur (kayıp yok)', () => {
    const s = createFrameSplitter();
    s.pushText('satir1\nson');
    const tail = s.flush();
    expect(tail).toHaveLength(1);
    expect(tail[0].text).toBe('son');
  });
});

describe('JSON kipi (bitişik belgeler)', () => {
  it('satır sonu olmadan bitişik JSON nesnelerini ayırır', () => {
    const s = createFrameSplitter();
    const frames = s.pushText('{"x":1,"y":2}{"x":3,"y":4}');
    expect(frames).toHaveLength(2);
    expect(JSON.parse(frames[0].text)).toEqual({ x: 1, y: 2 });
    expect(JSON.parse(frames[1].text)).toEqual({ x: 3, y: 4 });
    expect(s.stats().mode).toBe('json');
  });

  it('dizgi içindeki süslü parantezleri sınır saymaz', () => {
    const s = createFrameSplitter();
    const frames = s.pushText('{"s":"}x{"}{"s":"ok"}');
    expect(frames).toHaveLength(2);
    expect(JSON.parse(frames[0].text).s).toBe('}x{');
  });

  it('parça sınırında bölünen JSON tamamlanınca çıkar', () => {
    const s = createFrameSplitter();
    expect(s.pushText('{"x":1,')).toHaveLength(0);
    expect(s.stats().pendingBytes).toBeGreaterThan(0);
    const frames = s.pushText('"y":2}');
    expect(frames).toHaveLength(1);
    expect(JSON.parse(frames[0].text)).toEqual({ x: 1, y: 2 });
  });

  it('JSON dışı artığı sayar (sessizce yutulmaz)', () => {
    const s = createFrameSplitter();
    const frames = s.pushText('{"a":1}xx{"b":2}');
    expect(frames).toHaveLength(2);
    expect(s.stats().droppedBytes).toBeGreaterThan(0);
  });
});

describe('sabit kayıt boyu kipi', () => {
  it('satır sonu olmayan ikili akışı öğrenilen boyda böler', () => {
    const s = createFrameSplitter();
    const frames = s.pushBytes(records(10));
    expect(s.stats()).toMatchObject({ mode: 'fixed', frameSize: 8 });
    expect(frames).toHaveLength(10);
    expect(frames.every((f) => f.bytes.length === 8)).toBe(true);
    expect(frames[3].bytes[2]).toBe(3);
  });

  it('base64 akışı aynı yolu kullanır', () => {
    const s = createFrameSplitter();
    const frames = s.pushBase64(b64(records(10)));
    expect(frames).toHaveLength(10);
    expect(s.stats().mode).toBe('fixed');
  });

  it('özet metni öğrenilen boyu yazar', () => {
    const s = createFrameSplitter();
    s.pushBytes(records(10));
    expect(splitterSummaryText(s.stats())).toBe('sabit kayıt boyu · 8 bayt');
  });

  it('öğrenme 64 bayttan önce başlamaz (erken kip iddiası yok)', () => {
    const s = createFrameSplitter();
    expect(s.pushBytes(records(5))).toEqual([]);
    expect(s.stats().mode).toBe('pending');
    // Yeterli bayt gelince aynı tampon öğrenilir.
    const frames = s.pushBytes(records(3));
    expect(s.stats()).toMatchObject({ mode: 'fixed', frameSize: 8 });
    expect(frames).toHaveLength(8);
  });
});

describe('öğrenilemeyen ayırıcı', () => {
  it('boy bulunamazsa pencere kipine düşer ve bunu söyler', () => {
    const s = createFrameSplitter({ learnMaxBytes: 96 });
    const noise = new Uint8Array(96).map((_, i) => (i * 53) % 251);
    const frames = s.pushBytes(noise);
    const stats = s.stats();
    expect(stats.mode).toBe('chunk');
    expect(stats.learnFailed).toBe(true);
    expect(frames[0].bytes.length).toBe(CHUNK_FALLBACK_BYTES);
    expect(splitterSummaryText(stats)).toContain('ayırıcı öğrenilemedi');
  });

  it('karar öncesi tamponu bildirir, veri yutmaz', () => {
    const s = createFrameSplitter();
    // 0x0a yok: satır kipi tetiklenmez, 64 bayttan önce karar verilmez.
    expect(s.pushBytes(new Uint8Array(10).map((_, i) => 0x40 + i))).toEqual([]);
    expect(s.stats()).toMatchObject({ mode: 'pending', pendingBytes: 10 });
    expect(splitterSummaryText(s.stats())).toContain('10 bayt tamponda');
  });

  it('flush pending tamponu çerçeve olarak verir', () => {
    const s = createFrameSplitter();
    s.pushBytes(new Uint8Array(10).map((_, i) => 0x40 + i));
    const frames = s.flush();
    expect(frames).toHaveLength(1);
    expect(frames[0].bytes.length).toBe(10);
  });
});

describe('yaşam döngüsü', () => {
  it('reset kipi ve sayaçları sıfırlar', () => {
    const s = createFrameSplitter();
    s.pushBytes(records(5));
    s.reset();
    expect(s.stats()).toMatchObject({
      mode: 'pending',
      frameSize: 0,
      bytesIn: 0,
      framesOut: 0,
      pendingBytes: 0,
    });
  });

  it('seçilmiş sabit kipte boy yoksa pencere boyuna düşer (sonsuz döngü yok)', () => {
    const s = createFrameSplitter({ mode: 'fixed', chunkBytes: 16 });
    const frames = s.pushBytes(new Uint8Array(40).map((_, i) => i + 1));
    expect(frames).toHaveLength(2);
    expect(frames[0].bytes.length).toBe(16);
  });
});
