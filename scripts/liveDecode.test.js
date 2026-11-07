import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { channelReport, decodeBytes, newestRecording, seriesStats } from "./liveDecode.mjs";

/** 14 baytlık gerçek çerçeve düzeni (g3dFrames.G3D_FRAME_BYTES). */
function frame(seq, time, k1, a1, k2, a2) {
  const b = new Uint8Array(14);
  const put32 = (v, i) => {
    b[i] = v & 0xff;
    b[i + 1] = (v >>> 8) & 0xff;
    b[i + 2] = (v >>> 16) & 0xff;
    b[i + 3] = (v >>> 24) & 0xff;
  };
  put32(seq, 0);
  put32(time, 4);
  b[8] = k1 & 0xff;
  b[9] = (k1 >> 8) & 0xff;
  b[10] = a1;
  b[11] = k2 & 0xff;
  b[12] = (k2 >> 8) & 0xff;
  b[13] = a2;
  return b;
}

describe("liveDecode — üretim çözücüsünden ölçüm", () => {
  it("seri aralığını ve artan adım oranını ölçer", () => {
    const s = seriesStats([5, 6, 6, 9]);
    expect(s).toMatchObject({ count: 4, min: 5, max: 9, span: 4, unique: 3 });
    expect(s.stepUpShare).toBeCloseTo(2 / 3, 6); // 5→6 artar, 6→6 artmaz, 6→9 artar
    expect(seriesStats([])).toMatchObject({ count: 0, min: null, max: null });
  });

  it("14 baytlık çerçeveleri üretim yoluyla çözer ve kanal aralığını yazar", () => {
    const bytes = new Uint8Array([
      ...frame(100, 1000, 260, 55, 256, 53),
      ...frame(101, 4600, 257, 54, 254, 53),
      ...frame(102, 8200, 254, 55, 249, 53),
    ]);
    const report = decodeBytes(bytes);
    expect(report.active).toBe(true);
    expect(report.stats.frames).toBe(3);
    expect(report.channels.columns).toEqual(["adim", "zaman", "K1", "K2", "A1", "A2"]);
    const k1 = report.channels.channels.find((c) => c.name === "K1");
    expect(k1).toMatchObject({ count: 3, min: 254, max: 260, span: 6 });
  });

  it("ölçüm çerçevesi olmayan akışta satır UYDURMAZ", () => {
    const report = decodeBytes(new Uint8Array([0x33, 0x09, 0x40, 0x64, 0x0b]));
    expect(report.active).toBe(false);
    expect(report.channels.rowCount).toBe(0);
  });

  it("en yeni kaydı klasörlerden seçer (meta dosyalarını saymaz)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-livedecode-"));
    fs.writeFileSync(path.join(dir, "a.bin"), Buffer.from([1]));
    fs.writeFileSync(path.join(dir, "a.meta.json"), "{}");
    const older = path.join(dir, "a.bin");
    fs.writeFileSync(path.join(dir, "b.bin"), Buffer.from([2, 3]));
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(older, past, past);
    const found = newestRecording([path.join(dir, "yok"), dir]);
    expect(found.path).toBe(path.join(dir, "b.bin"));
    expect(found.size).toBe(2);
  });
});
