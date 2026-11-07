import { describe, expect, it } from 'vitest';
import {
  FRAME_PROFILE_MAX_FIELDS,
  createFrameProfiler,
  detectDelimiter,
  formatProfileNumber,
  looksLikeHeader,
  profileNoteText,
  profileShapeText,
  profileSummaryText,
  splitProfileLine,
  takeCompleteLines,
} from './frameProfile.js';

const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');

describe('satır/ayırıcı çözümü', () => {
  it('tamamlanmış satırları ayırır, yarımı bırakır', () => {
    const r = takeCompleteLines('a,b\nc,d\r\ne,');
    expect(r.lines).toEqual(['a,b', 'c,d']);
    expect(r.rest).toBe('e,');
  });

  it('ayırıcıyı ve adını tanır', () => {
    expect(detectDelimiter('1;2;3')).toBe(';');
    expect(detectDelimiter('1\t2')).toBe('\t');
    expect(detectDelimiter('1 2 3')).toBe(' ');
    expect(detectDelimiter('42')).toBe(null);
  });

  it('ayırıcı yoksa tek alan döner', () => {
    expect(splitProfileLine('42')).toEqual({ tokens: ['42'], delimiter: null });
    expect(splitProfileLine('1, 2 ,3').tokens).toEqual(['1', '2', '3']);
  });

  it('başlık yalnız teknik, sayısal olmayan çok alanlı satırdır', () => {
    expect(looksLikeHeader(['x', 'y', 'z', 'data'])).toBe(true);
    expect(looksLikeHeader(['x', 'y', '1'])).toBe(false);
    expect(looksLikeHeader(['cihaz hazır'])).toBe(false);
    expect(looksLikeHeader(['tek'])).toBe(false);
  });

  it('sayı gösterimi tam sayıyı bozmaz', () => {
    expect(formatProfileNumber(12)).toBe('12');
    expect(formatProfileNumber(1.23456)).toBe('1.235');
    expect(formatProfileNumber(1234567)).toBe('1234567');
    expect(formatProfileNumber(Number.NaN)).toBe('—');
  });
});

describe('satır musluğu (kimlik testi tüketicisi)', () => {
  it('her eşleşmiş sayısal satırı bir kez tüketiciye verir', () => {
    const p = createFrameProfiler();
    const seen = [];
    p.onRow((names, values) => seen.push({ names, values }));
    p.pushText('1,2,3\n4,5,6\n');
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ names: ['#1', '#2', '#3'], values: [4, 5, 6] });
  });

  it('metin/boş alanlı satır musluğa GİTMEZ (yalnız sayısal satır)', () => {
    const p = createFrameProfiler();
    const seen = [];
    p.onRow((names, values) => seen.push(values));
    p.pushText('1,abc,3\n1,2,3\n');
    expect(seen).toEqual([[1, 2, 3]]);
  });

  it('abonelik bırakılır ve tüketici hatası akışı durdurmaz', () => {
    const p = createFrameProfiler();
    const seen = [];
    const off = p.onRow(() => { throw new Error('tüketici patladı'); });
    p.onRow((names, values) => seen.push(values));
    p.pushText('1,2,3\n');
    expect(seen).toHaveLength(1);
    off();
    p.pushText('4,5,6\n');
    expect(seen).toHaveLength(2);
  });

  it('reset() muslukları silmez (abone yaşamı panel yaşamıdır)', () => {
    const p = createFrameProfiler();
    const seen = [];
    p.onRow((names, values) => seen.push(values));
    p.pushText('1,2,3\n');
    p.reset();
    p.pushText('7,8,9\n');
    expect(seen).toEqual([[1, 2, 3], [7, 8, 9]]);
  });
});

describe('alan envanteri', () => {
  it('JSON satırlarında x/y/z/data DIŞINDAKİ alanları da gösterir', () => {
    const p = createFrameProfiler();
    p.pushText('{"x":1.5,"y":2,"z":0.25,"data":12.5,"temp":21.3,"bat":"ok"}\n');
    p.pushText('{"x":2.5,"y":4,"z":0.5,"data":13,"temp":22.1,"bat":"ok"}\n');
    const s = p.snapshot();
    expect(s.frames).toBe(2);
    expect(s.fields.map((f) => f.name)).toEqual(['x', 'y', 'z', 'data', 'temp', 'bat']);

    const x = s.fields.find((f) => f.name === 'x');
    expect(x).toMatchObject({ count: 2, kind: 'sayı', range: '1.5 … 2.5', last: '2.5' });
    const temp = s.fields.find((f) => f.name === 'temp');
    expect(temp.range).toBe('21.3 … 22.1');
    const bat = s.fields.find((f) => f.name === 'bat');
    expect(bat).toMatchObject({ kind: 'metin', last: 'ok', sample: 'ok', range: '—' });
  });

  it('başlıklı CSV: başlık bir kez okunur, alanlar adlandırılır', () => {
    const p = createFrameProfiler();
    p.pushText('x,y,z,data\n1,2,3,10\n4,5,6,20\n');
    const s = p.snapshot();
    expect(s.frames).toBe(2);
    expect(s.headerLines).toBe(1);
    expect(s.header).toEqual(['x', 'y', 'z', 'data']);
    expect(s.delimiterName).toBe('virgül');
    expect(s.fields.find((f) => f.name === 'data').range).toBe('10 … 20');
  });

  it('başlıksız sayı satırlarında alanlar #1…#n (uydurma ad yok)', () => {
    const p = createFrameProfiler();
    p.pushText('1,2,3,4\n5,6,7,8\n');
    const s = p.snapshot();
    expect(s.fields.map((f) => f.name)).toEqual(['#1', '#2', '#3', '#4']);
    expect(s.fields[0].range).toBe('1 … 5');
  });

  it('JSON dizi satırı başlık varsa başlıkla eşlenir', () => {
    const p = createFrameProfiler();
    p.pushText('x,y,z,data\n');
    p.pushText('[1,2,3,4]\n');
    const s = p.snapshot();
    expect(s.fields.map((f) => f.name)).toEqual(['x', 'y', 'z', 'data']);
    expect(s.fields[3].last).toBe('4');
  });

  it('değerler parça sınırında bölünse de satır bozulmaz', () => {
    const p = createFrameProfiler();
    p.pushText('1.0,2.0,');
    p.pushText('3.0,4.0\n5.0,6.0,7.0,8.0\n');
    const s = p.snapshot();
    expect(s.frames).toBe(2);
    expect(s.garbageLines).toBe(0);
    expect(s.fields[1].range).toBe('2 … 6');
  });

  it('onaylanan başlık veri satırını adlandırır', () => {
    const p = createFrameProfiler();
    p.pushText('x;y;z;data\n1;2;3;4\n');
    const s = p.snapshot();
    expect(s.header).toEqual(['x', 'y', 'z', 'data']);
    expect(s.fields.map((f) => f.name)).toEqual(['x', 'y', 'z', 'data']);
    expect(s.delimiterName).toBe('noktalı virgül');
  });

  it('çok baytlı UTF-8 karakterler bayt parçasında bozulmaz', () => {
    const p = createFrameProfiler();
    const bytes = new TextEncoder().encode('{"not":"ölçüm"}\n');
    p.pushBytes(bytes.slice(0, 10));
    p.pushBytes(bytes.slice(10));
    const s = p.snapshot();
    expect(s.frames).toBe(1);
    expect(s.fields.find((f) => f.name === 'not').last).toBe('ölçüm');
  });

  it('base64 akışı (bt-data olayı) aynı yolu kullanır', () => {
    const p = createFrameProfiler();
    p.pushBase64(b64('{"x":1,"y":2,"z":3,"data":4}\n'));
    const s = p.snapshot();
    expect(s.frames).toBe(1);
    expect(s.fields.map((f) => f.name)).toEqual(['x', 'y', 'z', 'data']);
    expect(s.bytes).toBeGreaterThan(0);
  });

  it('öneri sinyalleri ölçülür: ilk değer, yön adımları, tekrar eden değerler', () => {
    const p = createFrameProfiler();
    p.pushText('px,py,mag\n0,0,1.5\n1,0,2.5\n2,0,1.9\n1,1,3.1\n0,1,2.2\n');
    const s = p.snapshot();
    const px = s.fields.find((f) => f.name === 'px');
    // 0 → 1 → 2 → 1 → 0: iki yukarı, iki aşağı, üç farklı değer.
    expect(px).toMatchObject({
      numericCount: 5,
      min: 0,
      max: 2,
      first: 0,
      upSteps: 2,
      downSteps: 2,
      sameSteps: 0,
      uniqueCount: 3,
      uniqueSaturated: false,
    });
    const py = s.fields.find((f) => f.name === 'py');
    expect(py).toMatchObject({ min: 0, max: 1, upSteps: 1, sameSteps: 3, uniqueCount: 2 });
    const mag = s.fields.find((f) => f.name === 'mag');
    // Sürekli değer: hemen her örnek farklı.
    expect(mag.uniqueCount).toBe(5);
  });

  it('farklı değer sınırı aşılırsa sayı uydurulmaz (uniqueCount null)', () => {
    const p = createFrameProfiler();
    const lines = ['a'];
    for (let i = 0; i < 600; i += 1) lines.push(String(i));
    p.pushText(`${lines.join('\n')}\n`);
    const field = p.snapshot().fields[0];
    expect(field.uniqueSaturated).toBe(true);
    expect(field.uniqueCount).toBe(null);
  });

  it('boş değer sayılır, min/max bozulmaz', () => {
    const p = createFrameProfiler();
    p.pushText('x,y\n1,2\n,4\n3,\n');
    const s = p.snapshot();
    expect(s.fields[0]).toMatchObject({ count: 3, range: '1 … 3' });
    expect(s.fields[1]).toMatchObject({ count: 3, range: '2 … 4' });
  });

  it('çözülemeyen ve yarım satırlar gizlenmez', () => {
    const p = createFrameProfiler();
    p.pushText('cihaz hazır\n{"x":1}\n');
    p.pushText('12,34');
    const s = p.snapshot();
    expect(s.frames).toBe(1);
    expect(s.garbageLines).toBe(1);
    expect(s.pendingChars).toBe(5);
    expect(profileNoteText(s)).toContain('1 satır bu tabloya giremedi');
    expect(profileNoteText(s)).toContain('yarım satır/tampon bekliyor (5 bayt)');
  });

  it('flush yarım satırı tüketir', () => {
    const p = createFrameProfiler();
    p.pushText('1,2,3,4');
    expect(p.snapshot().frames).toBe(0);
    p.flush();
    expect(p.snapshot().frames).toBe(1);
    expect(p.snapshot().pendingChars).toBe(0);
  });

  it('sıfırlama tüm sayaç/alanları temizler', () => {
    const p = createFrameProfiler();
    p.pushText('x,y\n1,2\n');
    p.reset();
    const s = p.snapshot();
    expect(s.frames).toBe(0);
    expect(s.fields).toEqual([]);
    expect(s.bytes).toBe(0);
    expect(profileSummaryText(s)).toBe('henüz çözülen satır yok');
  });

  it('alan sınırı aşılırsa kırpma söylenir', () => {
    const p = createFrameProfiler({ maxFields: 2 });
    p.pushText('1,2,3\n');
    const s = p.snapshot();
    expect(s.fields).toHaveLength(2);
    expect(s.fieldsTruncated).toBe(true);
    expect(profileNoteText(s)).toContain('alan listesi 2 ile sınırlandı');
    expect(FRAME_PROFILE_MAX_FIELDS).toBeGreaterThan(2);
  });

  it('başlık adayı ancak aynı genişlikte sayısal satırla onaylanır', () => {
    const p = createFrameProfiler();
    p.pushText('device ready\n');
    expect(p.snapshot().frames).toBe(0);
    expect(p.snapshot().pendingHeader).toEqual(['device', 'ready']);
    expect(profileNoteText(p.snapshot())).toContain('başlık adayı veri bekliyor');
    // Veri satırı 3 alanlı: aday başlık reddedilir, satır veri olarak sayılır.
    p.pushText('1,2,3\n');
    const s = p.snapshot();
    expect(s.header).toBe(null);
    expect(s.frames).toBe(1);
    expect(s.garbageLines).toBe(1);
  });

  it('Türkçe açılış cümlesi başlık sanılmaz (veri sayılmaz)', () => {
    const p = createFrameProfiler();
    p.pushText('cihaz hazır\n');
    const s = p.snapshot();
    expect(s.frames).toBe(0);
    expect(s.pendingHeader).toBe(null);
    expect(s.garbageLines).toBe(1);
    expect(s.fields).toEqual([]);
  });

  it('fazla sayıda farklı biçim "diğer biçimler" kovasında toplanır', () => {
    const p = createFrameProfiler({ maxShapes: 1 });
    p.pushText('1,2\n3,4,5\n6,7,8,9\n');
    const shapes = p.snapshot().shapes;
    expect(shapes.find((s) => s.key === 'satır 2 alan').count).toBe(1);
    expect(shapes.find((s) => s.key === 'diğer biçimler').count).toBe(2);
  });
});

describe('panel metinleri', () => {
  it('özet alanları cihazın sırasıyla yazar', () => {
    const p = createFrameProfiler();
    p.pushText('{"x":1,"y":2,"z":3,"data":4,"temp":5}\n');
    const text = profileSummaryText(p.snapshot());
    expect(text).toContain('1 çerçeve');
    expect(text).toContain('5 alan');
    expect(text).toContain('x · y · z · data · temp');
  });

  it('çerçeve yokken bayt geldiğini söyler (sessiz kalmaz)', () => {
    const p = createFrameProfiler();
    p.pushText('{"yarim":1');
    const text = profileSummaryText(p.snapshot());
    expect(text).toContain('henüz çözülen satır yok');
    expect(text).toContain('bayt geldi');
    expect(text).toContain('yarım satırda');
  });

  it('biçim satırı sayaçları yazar, boşsa boş döner', () => {
    const p = createFrameProfiler();
    expect(profileShapeText(p.snapshot())).toBe('');
    p.pushText('x,y,z,data\n1,2,3,4\n1,2,3,4\n');
    expect(profileShapeText(p.snapshot())).toBe('satır 4 alan × 2');
  });
});

describe('çerçeveleme (satır sonu olmayan cihaz)', () => {
  /** 8 baytlık yapay kayıt: başlık sabit, gövde değişir → senkron baytı öğrenilir. */
  const records = (count) => {
    const out = [];
    for (let i = 0; i < count; i += 1) out.push(0xaa, 0x10, i % 256, 0x00, 0x01, 0x02, 0x03, 0x04);
    return new Uint8Array(out);
  };

  it('satır sonu olmayan ikili akışı çerçevelere böler ve alan uydurmaz', () => {
    const p = createFrameProfiler();
    p.pushBytes(records(10));
    const s = p.snapshot();
    expect(s.framing).toMatchObject({ mode: 'fixed', frameSize: 8 });
    expect(s.binaryFrames).toBe(10);
    expect(s.fields).toEqual([]);
    expect(s.frameSizes).toEqual([{ size: 8, count: 10 }]);
    expect(s.binarySample.startsWith('aa 10 00 00')).toBe(true);
    expect(profileSummaryText(s)).toContain('10 ikili çerçeve');
    expect(profileSummaryText(s)).toContain('alan adı yok');
    expect(profileSummaryText(s)).toContain('çerçeve: sabit kayıt boyu 8 bayt');
    expect(profileNoteText(s)).toContain('ikili çerçevede alan adı yok');
    expect(profileShapeText(s)).toContain('8 bayt × 10');
  });

  it('bitişik JSON belgelerini satır sonu olmadan alanlara çözer', () => {
    const p = createFrameProfiler();
    p.pushText('{"x":1,"y":2,"z":3,"data":4}{"x":5,"y":6,"z":7,"data":8}');
    const s = p.snapshot();
    expect(s.framing.mode).toBe('json');
    expect(s.frames).toBe(2);
    expect(s.fields.map((f) => f.name)).toEqual(['x', 'y', 'z', 'data']);
    expect(s.fields[0].range).toBe('1 … 5');
    expect(profileSummaryText(s)).toContain('çerçeve: bitişik JSON');
  });

  it('ayırıcı öğrenilemezse pencere kipini ve örnek baytları söyler', () => {
    const p = createFrameProfiler({ splitter: { learnMaxBytes: 96, chunkBytes: 32 } });
    const noise = new Uint8Array(96).map((_, i) => (i * 53) % 251);
    p.pushBytes(noise);
    const s = p.snapshot();
    expect(s.framing).toMatchObject({ mode: 'chunk', frameSize: 32 });
    expect(s.binaryFrames).toBe(3);
    expect(profileNoteText(s)).toContain('ayırıcı öğrenilemedi');
    expect(profileNoteText(s)).toContain('ilk baytlar:');
  });

  it('sıfırlama çerçeveleme durumunu da temizler', () => {
    const p = createFrameProfiler();
    p.pushBytes(records(10));
    p.reset();
    const s = p.snapshot();
    expect(s.framing.mode).toBe('pending');
    expect(s.binaryFrames).toBe(0);
    expect(s.frameSizes).toEqual([]);
    expect(s.binarySample).toBe('');
  });
});

describe('alan imzası için eşleşmiş satırlar', () => {
  const send = (p, lines) => p.pushText(lines.map((l) => `${l}\n`).join(''));

  it('sayısal satırları alan adlarıyla birlikte saklar', () => {
    const p = createFrameProfiler();
    send(p, ['1,2,3,4,5,6,7,8,9,10,11,12', '2,3,4,5,6,7,8,9,10,11,12,13']);
    const s = p.snapshot();
    expect(s.rowsNames).toEqual(Array.from({ length: 12 }, (_, i) => `#${i + 1}`));
    expect(s.rows).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    ]);
  });

  it('metin/boş alan taşıyan satır imza tamponuna GİRMEZ', () => {
    const p = createFrameProfiler();
    send(p, ['1,2,3,4,5,6,7,8,9,10,11,12', '1,2,3,4,5,6,7,8,9,10,11,hazır']);
    const s = p.snapshot();
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0][0]).toBe(1);
  });

  it('alan kümesi değişince tampon sıfırlanır (hizasız satır birikmez)', () => {
    const p = createFrameProfiler();
    send(p, ['1,2,3,4,5,6,7,8,9,10,11,12', '1,2,3,4,5,6']);
    const s = p.snapshot();
    expect(s.rowsNames).toHaveLength(6);
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('satır sayısı sınırlıdır ve sıfırlama tamponu temizler', () => {
    const p = createFrameProfiler({ maxRows: 5 });
    const lines = Array.from({ length: 30 }, (_, i) => `1,2,3,4,5,6,7,8,9,10,11,${i}`);
    send(p, lines);
    expect(p.snapshot().rows.length).toBeLessThanOrEqual(5);
    expect(p.snapshot().rows.at(-1)[11]).toBe(29);
    p.reset();
    expect(p.snapshot().rows).toEqual([]);
    expect(p.snapshot().rowsNames).toEqual([]);
  });
});
