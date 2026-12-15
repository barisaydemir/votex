/**
 * liveDeviceMarkPixels.test.js — kare/piksel ölçümünün SAF parçaları.
 *
 * Gerçek sonda tarayıcı ister; burada PNG çözücü, sarı küme, halka profili ve
 * piksel HÜKÜMLERİ yapay karelerle kilitlenir. Amaç regresyon: "cihaz karede
 * çizilmemiş", "ikinci sarı gövde var", "halkalar kökte", "kayma uyuşmuyor"
 * durumlarının hepsi KIRMIZI yanmalı.
 */
import { describe, it, expect } from "vitest";
import { deflateSync } from "node:zlib";
import {
  blobs,
  decodePng,
  meanLumaDisc,
  measureFrame,
  medianLuma,
  pixelVerdicts,
  ringProfile,
  yellowMask,
  yellowStats,
} from "./liveDeviceMarkPixels.mjs";

/** Test için minimal PNG (8 bit RGBA, filtre 0 — CRC denetlenmiyor). */
function makePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    return Buffer.concat([head, data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const BG = [18, 34, 46, 255];
const YELLOW = [255, 234, 136, 255];
const ARROW = [245, 197, 66, 255];
const RING = [90, 120, 140, 255];

function blank(width = 80, height = 80) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) data.set(BG, i * 4);
  return { width, height, data };
}

function disc(image, cx, cy, radius, color) {
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (Math.hypot(x - cx, y - cy) > radius) continue;
      image.data.set(color, (y * image.width + x) * 4);
    }
  }
}

function circle(image, cx, cy, radius, color) {
  for (let a = 0; a < 3600; a += 1) {
    const t = (a / 3600) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(t) * radius);
    const y = Math.round(cy + Math.sin(t) * radius);
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    image.data.set(color, (y * image.width + x) * 4);
  }
}

describe("decodePng", () => {
  it("RGBA kareyi piksel piksel çözer", () => {
    const image = blank(3, 2);
    image.data.set([255, 0, 0, 255], (0 * 3 + 1) * 4);
    image.data.set([0, 255, 0, 255], (1 * 3 + 2) * 4);
    const out = decodePng(makePng(3, 2, image.data));
    expect(out.width).toBe(3);
    expect(out.height).toBe(2);
    expect([...out.data.subarray((0 * 3 + 1) * 4, (0 * 3 + 1) * 4 + 3)]).toEqual([255, 0, 0]);
    expect([...out.data.subarray((1 * 3 + 2) * 4, (1 * 3 + 2) * 4 + 3)]).toEqual([0, 255, 0]);
  });

  it("PNG olmayan tamponu reddeder", () => {
    expect(() => decodePng(Buffer.from("merhaba dunya"))).toThrow();
  });
});

describe("sarı küme", () => {
  it("ekrandaki cihaz sarısını bulur, operatör okunu (245,197,66) SAYMAZ", () => {
    const image = blank();
    disc(image, 40, 40, 5, YELLOW);
    disc(image, 10, 70, 6, ARROW);
    const mask = yellowMask(image);
    const stats = yellowStats(image, { x: 40, y: 40, radius: 12 });
    expect(stats.nearCount).toBeGreaterThan(50);
    expect(Math.hypot(stats.cx - 40, stats.cy - 40)).toBeLessThan(1);
    // Ok rengi maskeye girmemeli: maskede (10,70) çevresi boş.
    let arrowPixels = 0;
    for (let y = 62; y <= 78; y += 1) for (let x = 2; x <= 18; x += 1) arrowPixels += mask[y * image.width + x];
    expect(arrowPixels).toBe(0);
  });

  it("birbirinden kopuk iki sarı kümeyi ayrı blob olarak verir", () => {
    const image = blank();
    disc(image, 20, 20, 5, YELLOW);
    disc(image, 60, 60, 5, YELLOW);
    const list = blobs(image, yellowMask(image));
    expect(list.length).toBe(2);
    expect(list[0].area).toBeGreaterThan(30);
  });
});

describe("halka profili ve parlaklık", () => {
  it("çizilen halkaları 4/4 bulur; boş karede 0", () => {
    const image = blank(120, 120);
    for (const r of [12, 24, 36, 48]) circle(image, 60, 60, r, RING);
    const profile = ringProfile(image, { cx: 60, cy: 60, radiiPx: [12, 24, 36, 48] });
    expect(profile.ringsAbove).toBe(4);
    const empty = ringProfile(blank(120, 120), { cx: 60, cy: 60, radiiPx: [12, 24, 36, 48] });
    expect(empty.ringsAbove).toBe(0);
  });

  it("parlak top kare medyanından ayrılır", () => {
    const image = blank();
    disc(image, 40, 40, 6, YELLOW);
    expect(meanLumaDisc(image, { x: 40, y: 40, radius: 5 })).toBeGreaterThan(150);
    expect(medianLuma(image)).toBeLessThan(60);
  });
});

/** Ölçülen gerçek koşumun sayılarına benzer yapay kare ölçümü. */
function frame({ device = { x: 90, y: 240 }, origin = { x: 295, y: 331 }, ringsAtDevice = 4, ringsAtOrigin = 1, second = null } = {}) {
  return {
    width: 592,
    height: 665,
    litShare: 0.21,
    medianLuma: 39,
    discLuma: 190,
    device,
    origin,
    deviceOriginPx: Math.hypot(device.x - origin.x, device.y - origin.y),
    yellow: {
      total: 300,
      nearCount: 120,
      cx: device.x - 5,
      cy: device.y - 3,
      blobs: second ? [{ area: 40, cx: second.x, cy: second.y, width: 8, height: 9, fill: 0.5 }] : [{ area: 40, cx: device.x - 5, cy: device.y - 3, width: 8, height: 9, fill: 0.5 }],
    },
    ringsAtDevice: { ringsAbove: ringsAtDevice, meanHits: 0.5, perRing: [] },
    ringsAtOrigin: { ringsAbove: ringsAtOrigin, meanHits: 0.2, perRing: [] },
  };
}

describe("pixelVerdicts", () => {
  const base = () => ({
    frames: { A: frame(), B: frame({ device: { x: 418, y: 385 } }) },
    expectedShift: { dx: 328, dy: 145 },
  });
  const failed = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);

  it("gerçekçi karelerde tüm piksel kontrolleri geçer", () => {
    const checks = pixelVerdicts(base());
    expect(checks).toHaveLength(13);
    expect(failed(checks)).toEqual([]);
  });

  it("kare boşsa / sarı yoksa KIRMIZI", () => {
    const input = base();
    input.frames.A = { ...input.frames.A, litShare: 0.001, yellow: { ...input.frames.A.yellow, nearCount: 0, cx: null, cy: null } };
    const checks = pixelVerdicts(input);
    expect(failed(checks)).toContain("FAZ A · kare BOŞ DEĞİL (aydınlık piksel payı)");
    expect(failed(checks)).toContain("FAZ A · hesaplanan cihaz noktasında sarı CİHAZ pikselleri");
  });

  it("cihazdan uzakta ikinci sarı gövde varsa KIRMIZI", () => {
    const input = base();
    input.frames.A = frame({ second: { x: 400, y: 240 } });
    const checks = pixelVerdicts(input);
    expect(failed(checks)).toContain("FAZ A · cihazdan uzakta İKİNCİ sarı gövde YOK");
  });

  it("halkalar kökende çiziliyorsa KIRMIZI (ikinci disk)", () => {
    const input = base();
    input.frames.A = frame({ ringsAtOrigin: 4 });
    const checks = pixelVerdicts(input);
    expect(failed(checks)).toContain("FAZ A · KÖKENDE ikinci radar diski yok");
  });

  it("halkalar cihazda yoksa KIRMIZI", () => {
    const input = base();
    input.frames.B = frame({ device: { x: 418, y: 385 }, ringsAtDevice: 1 });
    const checks = pixelVerdicts(input);
    expect(failed(checks)).toContain("FAZ B · radar halkaları CİHAZIN çevresinde çizili");
  });

  it("kayma sahne Δx/Δz ile uyuşmazsa KIRMIZI", () => {
    const input = base();
    input.frames.B = frame({ device: { x: 300, y: 300 } });
    const checks = pixelVerdicts(input);
    expect(failed(checks)).toContain("İKİ KARE · sarı gövde kayması sahne Δx/Δz ile TUTARLI");
  });

  it("kare okunamazsa (decode hatası) KIRMIZI", () => {
    const checks = pixelVerdicts({ frames: { A: null, B: frame() }, expectedShift: { dx: 1, dy: 1 } });
    expect(failed(checks)).toContain("FAZ A · kare okunamadı");
  });
});

describe("measureFrame", () => {
  it("çizilmiş cihaz + halkalarla ölçüm üretir", () => {
    const image = blank(200, 200);
    // Gerçek kadraj gibi aydınlık zemin (medyan ~56): "boş tuval" kapısı geçsin.
    for (let i = 0; i < image.width * image.height; i += 1) image.data.set([35, 60, 80, 255], i * 4);
    disc(image, 50, 50, 5, YELLOW);
    for (const r of [10, 20, 30, 40]) circle(image, 50, 50, r, RING);
    const out = measureFrame(image, { device: { x: 50, y: 50 }, origin: { x: 150, y: 150 }, radiiPx: [10, 20, 30, 40] });
    expect(out.yellow.nearCount).toBeGreaterThan(50);
    expect(out.ringsAtDevice.ringsAbove).toBe(4);
    expect(out.ringsAtOrigin.ringsAbove).toBeLessThan(3);
    const checks = pixelVerdicts({
      frames: { A: out, B: { ...out, device: { x: 60, y: 50 }, yellow: { ...out.yellow, cx: out.yellow.cx + 10 } } },
      expectedShift: { dx: 10, dy: 0 },
    });
    expect(out.device).toEqual({ x: 50, y: 50 });
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });
});
