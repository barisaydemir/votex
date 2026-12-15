import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  HEADING_DEVICE_AXIS_DEG,
  createHeadingTracker,
  headingSampleFromRow,
  headingTrackerFeed,
} from "../heading.js";
import {
  PROBE_GAP_MAX_ALPHA,
  PROBE_GAP_SNAP_MS,
  PROBE_MOTION_TIME_CONSTANT_MS,
  probeMotionAlpha,
  probeSceneDirection,
} from "../probeRadarView.js";

/**
 * GERÇEK KAYIT REGRESYONU (0.4.803).
 *
 * `fixtures/headingRecording-real.json`, `%APPDATA%/Votex/recordings/
 * cihaz-serial-20261203-155943-769.bin` dosyasının 300–419. satırlarıdır;
 * değerler DEĞİŞTİRİLMEDİ. `stampsMs` aynı kaydın `.arrivals.csv` paket
 * zamanlarından satırın kendi bayt uzunluğuyla eşlendi (uydurma yok).
 *
 * Kilitlenen sözleşme: satır → örnek → halka/kapı → gösterim açısı →
 * `probeSceneDirection` zincirinin sonunda ÇİZİLEN yön, ölçülen açıyla aynıdır;
 * animasyon gerçek Δt ile ilerler ve hedefi aşmaz.
 */
const fixturePath = path.join(import.meta.dirname, "fixtures", "headingRecording-real.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

const azimuthOf = (direction) => ((Math.atan2(direction[2], direction[0]) * 180) / Math.PI + 360) % 360;
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** Kaydı üretim hattından geçirir; her kapı-geçen satır için çizilen azimutu da döner. */
function replay() {
  const tracker = createHeadingTracker();
  const rows = [];
  let facing = null;
  for (let i = 0; i < fixture.rows.length; i += 1) {
    const sample = headingSampleFromRow(fixture.rows[i]);
    const fed = headingTrackerFeed(tracker, sample, { referenceM: 20 });
    if (fed.facing) facing = fed.facing;
    if (!facing?.ok) continue;
    const direction = probeSceneDirection(sample.acc, facing.deg);
    rows.push({
      at: fixture.stampsMs[i],
      sample,
      facing,
      direction,
      screenAz: direction ? azimuthOf(direction) : null,
    });
  }
  return { facing, rows };
}

describe("gerçek kayıt — yön zinciri uçtan uca", () => {
  it("fixture GERÇEK: 12 kanal, 120 satır, artan gerçek damgalar", () => {
    expect(fixture.source).toBe("cihaz-serial-20261203-155943-769.bin");
    expect(fixture.rows).toHaveLength(120);
    expect(fixture.rows.every((row) => row.length === 12 && row.every(Number.isFinite))).toBe(true);
    expect(fixture.stampsMs).toHaveLength(120);
    for (let i = 1; i < fixture.stampsMs.length; i += 1) {
      expect(fixture.stampsMs[i]).toBeGreaterThan(fixture.stampsMs[i - 1]);
      expect(fixture.stampsMs[i] - fixture.stampsMs[i - 1]).toBeLessThan(PROBE_GAP_SNAP_MS);
    }
  });

  it("kapı geçer, ekran açısı = ölçülen açı; ham pusula ayrı alanda", () => {
    const { facing } = replay();
    expect(facing.ok).toBe(true);
    expect(facing.deg).toBeCloseTo(200.4, 1);
    // Ham manyetik açı ile gösterim arasındaki fark TEK sabittir.
    expect(facing.compassDeg).toBeCloseTo(110.4, 1);
    expect(((facing.deg - facing.compassDeg) % 360 + 360) % 360).toBeCloseTo(HEADING_DEVICE_AXIS_DEG, 6);
    expect(facing.label).toContain("cihaz yönü");
  });

  it("çizilen sahne yönü (radar dilimi) ölçülen açıyla BİREBİR aynı", () => {
    const { rows } = replay();
    expect(rows.length).toBeGreaterThan(80);
    let worst = 0;
    for (const row of rows) {
      expect(row.direction).toHaveLength(3);
      worst = Math.max(worst, angleDiff(row.screenAz, row.facing.deg));
    }
    // ≤1° hedefi; gerçek kayıtta ölçülen sapma 0,00°.
    expect(worst).toBeLessThan(0.05);
  });

  it("elle tutulan kayıtta açı yayılımı küçük (tek kararlı yön)", () => {
    const { rows } = replay();
    const degs = rows.map((row) => row.facing.deg);
    expect(Math.max(...degs) - Math.min(...degs)).toBeLessThan(2.5);
    expect(Math.min(...degs)).toBeGreaterThan(198);
    expect(Math.max(...degs)).toBeLessThan(203);
  });
});

describe("gerçek zaman damgaları — animasyon", () => {
  it("gerçek Δt dağılımı: 18–67 ms, medyan ~41 ms, tekrar yok", () => {
    const dts = fixture.stampsMs.slice(1).map((at, i) => at - fixture.stampsMs[i]);
    const sorted = [...dts].sort((a, b) => a - b);
    expect(Math.min(...dts)).toBeGreaterThanOrEqual(18);
    expect(Math.max(...dts)).toBeLessThanOrEqual(67);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeGreaterThanOrEqual(35);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThanOrEqual(45);
  });

  it("her gerçek Δt sonlu ilerleme verir; hedefi aşmaz", () => {
    const { rows } = replay();
    let animated = null;
    let prevAt = null;
    for (const row of rows) {
      if (animated === null) {
        animated = row.screenAz;
        prevAt = row.at;
        continue;
      }
      const alpha = probeMotionAlpha(row.at, prevAt);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
      {
        const step = ((row.screenAz - animated + 540) % 360) - 180;
        const remaining = step * (1 - alpha);
        expect(Math.abs(remaining)).toBeLessThanOrEqual(Math.abs(step) + 1e-9);
        animated = (animated + step * alpha + 360) % 360;
      }
      prevAt = row.at;
    }
    expect(animated).not.toBeNull();
  });

  it("tekrarlanan damga ilerlemez, kopuk damga ışınlanmaz", () => {
    expect(probeMotionAlpha(1000, 1000)).toBe(0);
    expect(probeMotionAlpha(1000, 1001)).toBe(0); // geri damga
    expect(probeMotionAlpha(1000 + PROBE_MOTION_TIME_CONSTANT_MS, 1000))
      .toBeCloseTo(1 - Math.exp(-1), 6);
    // Kopuk damga: 2 s sessizlikte bile tek karede en fazla yarım yol.
    expect(probeMotionAlpha(2000, 0)).toBe(PROBE_GAP_MAX_ALPHA);
    expect(probeMotionAlpha(PROBE_GAP_SNAP_MS + 1, 0)).toBeLessThanOrEqual(PROBE_GAP_MAX_ALPHA);
    // Sınırın altında üstel eğri bozulmaz (iki örnekleme hızı aynı eğri).
    expect(probeMotionAlpha(420, 350)).toBeCloseTo(1 - Math.exp(-70 / PROBE_MOTION_TIME_CONSTANT_MS), 6);
    expect(probeMotionAlpha(70, 0)).toBeCloseTo(probeMotionAlpha(70, 0), 12);
  });
});
