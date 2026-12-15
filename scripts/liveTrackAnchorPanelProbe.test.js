/**
 * liveTrackAnchorPanelProbe.test.js — iz çapası arayüz sondasının sözleşmesi.
 *
 * Karar mantığı (hükümler) sayfadan bağımsız test edilir; tarayıcı koşumu
 * `npm run test:e2e:live-track-anchor` ile yapılır.
 */
import { describe, expect, it } from "vitest";

import {
  formatAnchorReport,
  peakScan,
  trackAnchorVerdicts,
} from "./liveTrackAnchorPanelProbe.mjs";

const track = (id, { ax = 3, dx = 3, w = 2.4 } = {}) => ({
  id,
  anchor: { x: ax, z: 6, widthM: w, lengthM: w },
  detection: { x: dx, z: 6, widthM: w, lengthM: w },
  misses: 0,
});
const read = (tracks, rows = tracks.length) => ({ tracks, rows, matchAnchor: true, pass: 3 });

const good = () => ({
  on: {
    base: read([track("t1", { dx: 3 })]),
    drift: read([track("t1", { dx: 3.7 })], 1),
    final: read([track("t1", { dx: 3.7 }), track("t2", { ax: 6, dx: 6 })], 2),
  },
  off: {
    base: read([track("t1", { dx: 3 })]),
    drift: read([track("t1", { dx: 3.7 })], 1),
    final: read([track("t1", { dx: 6 })], 1),
  },
  replay: { tracks: [{ id: "r1", anchor: null, detection: { x: 1 } }], rows: 1, matchAnchor: false, pass: 2 },
  liveAfterReplay: read([track("l1")]),
  errors: [],
});

describe("trackAnchorVerdicts — çapa kanıtı", () => {
  it("çapa açık: kimlik korunur, çapa sabit, komşu ayrı iz; kapalı: zincir", () => {
    const checks = trackAnchorVerdicts(good());
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks).toHaveLength(11);
  });

  it("çapa kapalı da yutuyorsa KIRMIZI (zincir yeniden üretilemedi)", () => {
    const data = good();
    data.off.final = read([track("t1"), track("t2", { ax: 6, dx: 6 })], 2);
    const checks = trackAnchorVerdicts(data);
    expect(checks.find((c) => c.name.includes("zinciri kurar"))?.ok).toBe(false);
  });

  it("çapa açıkken iz kayınca yeni kimlik açarsa KIRMIZI", () => {
    const data = good();
    data.on.drift = read([track("t1"), track("t9", { ax: 4 })], 2);
    const checks = trackAnchorVerdicts(data);
    expect(checks.find((c) => c.name.includes("YENİ iz açmaz"))?.ok).toBe(false);
  });

  it("oynatmada çapa açık kalırsa ya da izler çapa taşırsa KIRMIZI", () => {
    const data = good();
    data.replay = { ...data.replay, matchAnchor: true };
    data.replay.tracks = [track("r1")];
    const checks = trackAnchorVerdicts(data);
    expect(checks.find((c) => c.name.includes("OYNATMA: eşleştirme"))?.ok).toBe(false);
    expect(checks.find((c) => c.name.includes("çapa taşımaz"))?.ok).toBe(false);
  });

  it("sayfa hatası varsa KIRMIZI", () => {
    const data = good();
    data.errors = ["[error] boom"];
    const checks = trackAnchorVerdicts(data);
    expect(checks.find((c) => c.name.includes("hata yok"))?.ok).toBe(false);
  });
});

describe("peakScan — aynı girdi", () => {
  it("tepe noktasını verilen konuma koyar, ızgarayı doldurur", () => {
    const points = peakScan({ peakX: 3, peakY: 6 });
    expect(points).toHaveLength(13 * 13);
    const top = points.reduce((best, p) => (p.magnetic > best.magnetic ? p : best), points[0]);
    expect(top.x).toBe(3);
    expect(top.y).toBe(6);
    expect(top.magnetic).toBeGreaterThan(500);
    // Uzak köşe taban çizgisinde (100 nT).
    expect(points.find((p) => p.x === 12 && p.y === 0)?.magnetic).toBeLessThan(101);
  });
});

describe("formatAnchorReport — rapor", () => {
  it("iki koşumun iz kimliklerini ve kontrol sayısını yazar", () => {
    const checks = trackAnchorVerdicts(good());
    const text = formatAnchorReport({ checks, info: {
      on: { final: read([track("t1"), track("t2", { ax: 6 })]) },
      off: { final: read([track("t1")]) },
      replay: { tracks: [], rows: 1, matchAnchor: false, pass: 2 },
      liveAfterReplay: read([track("l1")]),
      errors: [],
    } });
    expect(text).toContain("kimlik çapası");
    expect(text).toContain("t1, t2");
    expect(text).toContain("11/11");
    expect(text).toContain("Sayfa hatası: yok");
  });
});
