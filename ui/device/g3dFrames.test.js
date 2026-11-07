import { describe, expect, it } from 'vitest';

import {
  G3D_COLUMNS,
  G3D_FRAME_BYTES,
  createG3dAssembler,
  decodeG3dFrames,
  findFrameStart,
  g3dRows,
  readFrame,
} from './g3dFrames.js';
import { createDeviceRowAssembler } from './deviceRowAssembler.js';

/** 14 baytlık çerçeve kurar (ölçülen düzen: sayaç · zaman · K1 A1 K2 A2). */
function frame(seq, time, k1, a1, k2, a2) {
  const b = new Uint8Array(G3D_FRAME_BYTES);
  const put32 = (v, i) => {
    b[i] = v & 0xff;
    b[i + 1] = (v >>> 8) & 0xff;
    b[i + 2] = (v >>> 16) & 0xff;
    b[i + 3] = (v >>> 24) & 0xff;
  };
  put32(seq, 0);
  put32(time, 4);
  b[8] = k1 & 0xff;
  b[9] = (k1 >>> 8) & 0xff;
  b[10] = a1;
  b[11] = k2 & 0xff;
  b[12] = (k2 >>> 8) & 0xff;
  b[13] = a2;
  return b;
}

function build(count, { startSeq = 0x5033, startTime = 1000000, delta = 3600 } = {}) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(frame(startSeq + i, startTime + i * delta, 240 + i, 62, 230 + i, 58));
  }
  return out;
}

function concatBytes(list) {
  const total = list.reduce((sum, b) => sum + b.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of list) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const AUX = new Uint8Array([0xcd, 0x08, 0x3d, 0x73, 0x0b]);

describe('g3dFrames — çerçeve çözümü', () => {
  it('çöp önekinden sonra hizayı bulur', () => {
    const bytes = concatBytes([new Uint8Array([0x01, 0x02, 0x03]), ...build(4)]);
    expect(findFrameStart(bytes)).toBe(3);
  });

  it('alanları ölçülen düzenden okur', () => {
    const bytes = concatBytes(build(3));
    const frame0 = readFrame(bytes, 0);
    expect(frame0).toMatchObject({ seq: 0x5033, time: 1000000, k1: 240, a1: 62, k2: 230, a2: 58 });
  });

  it('bitişik çerçeveleri çözer ve kuyruğu bildirir', () => {
    const bytes = concatBytes(build(5));
    const out = decodeG3dFrames(bytes);
    expect(out.detected).toBe(true);
    expect(out.frames).toHaveLength(5);
    expect(out.nextOffset).toBe(5 * G3D_FRAME_BYTES);
    expect(out.skippedBytes).toBe(0);
  });

  it('araya giren 5 baytlık mesajı çerçeve saymaz, yeniden hizalanır', () => {
    const bytes = concatBytes([...build(3), AUX, ...build(3, { startSeq: 0x5036, startTime: 1000000 + 3 * 3600 })]);
    const out = decodeG3dFrames(bytes);
    expect(out.frames).toHaveLength(6);
    expect(out.resyncs).toBe(1);
    expect(out.skippedBytes).toBe(AUX.length);
    // Sayaç kesintisiz: araya giren mesaj sıra numarasını kaydırmaz.
    expect(out.frames.map((f) => f.seq)).toEqual([0x5033, 0x5034, 0x5035, 0x5036, 0x5037, 0x5038]);
  });

  it('çerçeve kanıtı yoksa iddia etmez', () => {
    const text = new TextEncoder().encode('93,803,802,536,85\r\n69,759,672,427,373\r\n');
    const out = decodeG3dFrames(text);
    expect(out.detected).toBe(false);
    expect(out.frames).toHaveLength(0);
  });

  it('adım numarası cihazın sayacından gelir (düşen çerçeve numarayı kaydırmaz)', () => {
    const rows = g3dRows([
      { seq: 10, time: 100, k1: 1, k2: 2, a1: 3, a2: 4 },
      { seq: 11, time: 103, k1: 5, k2: 6, a1: 7, a2: 8 },
      { seq: 13, time: 109, k1: 9, k2: 10, a1: 11, a2: 12 },
    ]);
    expect(rows.map((r) => r[0])).toEqual([1, 2, 4]);
    expect(rows[2]).toEqual([4, 109, 9, 10, 11, 12]);
  });
});

describe('g3dFrames — bildirim birleştiricisi', () => {
  it('parçalara bölünen akışı çift saymadan toplar', () => {
    const bytes = concatBytes(build(20));
    const assembler = createG3dAssembler();
    for (let i = 0; i < bytes.length; i += 7) {
      assembler.pushBytes(bytes.subarray(i, Math.min(i + 7, bytes.length)));
    }
    const values = assembler.values();
    expect(values[0]).toEqual([...G3D_COLUMNS]);
    expect(values).toHaveLength(21); // 1 başlık + 20 satır
    expect(assembler.stats()).toMatchObject({ binary: true, frames: 20, totalRows: 20 });
    expect(values.slice(1).map((r) => r[0])).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('14 baytlık bildirimlerle akan çerçevelerin HİÇBİRİ kaybolmaz', () => {
    // Regresyon (0.4.455): gerçek kayıtta (5 382 bayt) canlı yol 383 çerçevenin
    // yalnız 58'ini alıyor, 4 564 baytı atık sayıyordu.
    const bytes = concatBytes(build(400));
    const assembler = createG3dAssembler();
    for (let i = 0; i < bytes.length; i += G3D_FRAME_BYTES) {
      assembler.pushBytes(bytes.subarray(i, Math.min(i + G3D_FRAME_BYTES, bytes.length)));
    }
    const stats = assembler.stats();
    expect(stats.frames).toBe(400);
    expect(stats.skippedBytes).toBe(0);
    expect(stats.resyncs).toBe(0);
    expect(assembler.values()).toHaveLength(401);
  });

  it('düşen çerçeve + araya giren mesaj akışı durdurmaz, veri çöpe atılmaz', () => {
    const all = build(60);
    // 20. çerçeve DÜŞTÜ (sayaç atlar), 30. çerçeveden sonra 5 baytlık mesaj girdi.
    const parts = [...all.slice(0, 20), ...all.slice(21, 30), AUX, ...all.slice(30)];
    const bytes = concatBytes(parts);
    const assembler = createG3dAssembler();
    for (let i = 0; i < bytes.length; i += 11) {
      assembler.pushBytes(bytes.subarray(i, Math.min(i + 11, bytes.length)));
    }
    const stats = assembler.stats();
    expect(stats.frames).toBe(59); // 60 çerçeveden yalnız gerçekten düşen 1 tanesi yok
    expect(stats.resyncs).toBeGreaterThanOrEqual(1); // mesaj sınırında en az bir hiza
    expect(stats.skippedBytes).toBe(AUX.length); // yalnız mesaj baytları atık
    const seqs = assembler.values().slice(1).map((r) => r[0]);
    expect(seqs[0]).toBe(1);
    expect(seqs.at(-1)).toBe(60); // numara cihazın sayacından: kayıp çerçeve kaydırmaz
    expect(seqs).not.toContain(21); // düşen çerçevenin numarası listede YOK (uydurulmaz)
    expect(seqs).toContain(22);
  });

  it('metin akışında çerçeve uydurmaz', () => {
    const assembler = createG3dAssembler();
    assembler.pushBytes(new TextEncoder().encode('1,2,3,4,5,6\r\n7,8,9,10,11,12\r\n'));
    expect(assembler.active()).toBe(false);
    expect(assembler.values()).toEqual([]);
    expect(assembler.summary()).toBe('ikili çerçeve yok');
  });
});

describe('deviceRowAssembler — biçim seçimi', () => {
  it('metin cihazında eski satır yolunu korur', () => {
    const assembler = createDeviceRowAssembler();
    assembler.pushText('1,2,3,4,5,6\r\n7,8,9,10,11,12\r\n');
    const stats = assembler.stats();
    expect(stats.format).toBe('text');
    expect(stats.binary).toBe(false);
    expect(assembler.values().length).toBe(2);
  });

  it('ikili akış kanıtlanınca metin yolunu bırakır', () => {
    const assembler = createDeviceRowAssembler();
    assembler.pushText('çöp satır\r\n');
    assembler.pushBytes(concatBytes(build(8)));
    const stats = assembler.stats();
    expect(stats.format).toBe('g3d');
    expect(stats.binary).toBe(true);
    expect(stats.formatLabel).toContain('GLOBAL 3D');
    const values = assembler.values();
    expect(values[0]).toEqual([...G3D_COLUMNS]);
    expect(values).toHaveLength(9);
    // Metin yolundan kalan çöp ölçüm sayılmaz.
    expect(stats.pointCount).toBe(8);
  });

  it('sıfırlama biçimi yeniden arar', () => {
    const assembler = createDeviceRowAssembler();
    assembler.pushBytes(concatBytes(build(5)));
    assembler.reset();
    expect(assembler.format()).toBe('unknown');
    expect(assembler.values()).toEqual([]);
  });
});
