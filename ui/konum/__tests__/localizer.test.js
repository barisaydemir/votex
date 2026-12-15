import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { pointsFromRecordingBase64 } from "../../live/liveStream.js";
import { createDeviceRowAssembler } from "../../device/deviceRowAssembler.js";
import { collectLegacyRows } from "../../device/btStream.js";
import {
  LOCALIZER_SOURCE,
  LOCALIZER_VERSION,
  createLocalizer,
  localizeRows,
  pathLengthM,
  placeTrackInFrame,
} from "../localizer.js";

/** 12 kanal: #1–#3 ivme, #4–#6 anomali, #7–#9 manyetometre, #10–#12 eksen. */
function row({ az = 1050, mx = 0, my = 250 } = {}) {
  return [0, 0, az, 10, 10, 10, mx, my, 0, 0, 0, 0];
}

/** Düz cihaz, baş 90°: gövde +X doğuya bakar. */
function headingRow(deg = 90, az = 1050) {
  const r = (deg * Math.PI) / 180;
  // İşaret kuralı TEK kaynaktan (`ui/live/heading.js`, 0.4.803): cihaz +x'in
  // azimutu ψ = deg − 90° (gösterim ekseni +y), kuzey bileşeni (cosψ, −sinψ).
  const psi = r - Math.PI / 2;
  return row({ az, mx: 250 * Math.cos(psi), my: -250 * Math.sin(psi) });
}

function walkingRows({ steps = 12, headingDeg = 90 } = {}) {
  const rows = [];
  for (let i = 0; i < 40; i += 1) rows.push(headingRow(headingDeg));
  for (let s = 0; s < steps; s += 1) {
    for (let k = 0; k < 3; k += 1) rows.push(headingRow(headingDeg, 1050 + 90 - k * 20));
    for (let k = 0; k < 10; k += 1) rows.push(headingRow(headingDeg));
  }
  return rows;
}

const RECORDINGS = path.join(process.env.APPDATA || "", "Votex", "recordings");
const SETTINGS = path.join(process.env.APPDATA || "", "Votex", "settings.json");
const RECORDING = process.env.VOTEX_RECORDING
  || path.join(RECORDINGS, "cihaz-ble-20261115-161539-102.bin");
const realEnabled = process.env.VOTEX_LIVE_LOCALIZER_AUDIT === "1";

function profile() {
  const settings = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
  const entries = Object.values(settings.deviceProfiles || {});
  const found = entries.find((p) => p?.roles?.x_pos && p?.roles?.y_pos && p?.roles?.bx);
  return found ? { roles: found.roles, unit: found.unit || "" } : null;
}

function readMeta(file) {
  const meta = file.replace(/\.bin$/i, ".meta.json");
  return fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, "utf8")) : {};
}

describe("localizer — bağımsız yerelleştirme birimi", () => {
  it("sentetik doğrusal harekette yolu izler; hata, belirsizlik ve frame içi kalır", () => {
    const truthStepM = 0.7;
    const result = localizeRows({
      rows: walkingRows({ steps: 12, headingDeg: 90 }),
      stepLengthM: truthStepM,
      frame: { widthM: 10, lengthM: 10 },
    });
    const report = result.localization;
    expect(report.version).toBe(LOCALIZER_VERSION);
    expect(report.source).toBe(LOCALIZER_SOURCE.MAGNETIC);
    expect(report.samples).toBeGreaterThan(100);
    expect(report.estimates).toBeGreaterThanOrEqual(12);
    expect(report.unknownSamples).toBe(report.samples - report.estimates);
    // İlk KESTİRİM ilk adımdır (başlangıç çıpası ayrı `origin`dır).
    expect(report.first.x).toBeCloseTo(truthStepM, 6);
    expect(Math.abs(report.first.y)).toBeLessThan(1e-6);
    // Gerçek yol: her adım 0,7 m doğuya. İz en az 11 adım ilerlemeli.
    expect(report.last.x).toBeGreaterThan(7.5);
    expect(Math.abs(report.last.y)).toBeLessThan(0.2);
    const truthX = truthStepM * 12;
    expect(Math.abs(report.last.x - truthX)).toBeLessThan(truthStepM * 2);
    expect(report.coveredDistanceM).toBeGreaterThan(7.5);
    expect(report.uncertaintyM).toBeGreaterThan(0);
    expect(report.frame).toMatchObject({ widthM: 10, lengthM: 10, center: { x: 5, y: 5 } });
    expect(report.insideFrame).toBe(true);
    const xs = report.framePoints.map((point) => point.x);
    const ys = report.framePoints.map((point) => point.y);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(5, 3);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(5, 3);
    expect(report.framePoints.every((point) => point.x >= 0 && point.x <= 10 && point.y >= 0 && point.y <= 10)).toBe(true);
    console.log(JSON.stringify({
      synthetic: "0,7 m/adım doğu (12 adım)",
      truthLast: { x: truthX, y: 0 },
      first: report.first,
      last: report.last,
      errorM: Math.hypot(report.last.x - truthX, report.last.y),
      errorPct: Number(((Math.hypot(report.last.x - truthX, report.last.y) / truthX) * 100).toFixed(2)),
      samples: report.samples,
      estimates: report.estimates,
      coveredDistanceM: report.coveredDistanceM,
      uncertaintyM: report.uncertaintyM,
    }, null, 2));
  });

  it("çıpa çözümü tek mutlak kestirimdir; adım izi yok diye unknown sayılmaz", () => {
    const anchors = [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 10, y: 0 },
      { id: "C", x: 0, y: 10 },
      { id: "D", x: 10, y: 10 },
    ];
    const target = { x: 3, y: 4 };
    const measurements = anchors.map((anchor) => ({
      anchorId: anchor.id,
      distanceM: Math.hypot(target.x - anchor.x, target.y - anchor.y),
    }));
    const result = localizeRows({ anchors, measurements, frame: { widthM: 24, lengthM: 15 } });
    const report = result.localization;
    expect(report.source).toBe(LOCALIZER_SOURCE.ANCHOR);
    expect(report.estimates).toBe(1);
    expect(report.first.x).toBeCloseTo(target.x, 2);
    expect(report.first.y).toBeCloseTo(target.y, 2);
    expect(report.coveredDistanceM).toBe(0);
    expect(report.insideFrame).toBe(true);
    expect(report.framePoints[0].x).toBeCloseTo(12, 6);
    expect(report.framePoints[0].y).toBeCloseTo(7.5, 6);
  });

  it("artımlı createLocalizer, toplu localizeRows ile AYNI raporu üretir", () => {
    const rows = walkingRows({ steps: 12, headingDeg: 90 });
    const frame = { widthM: 10, lengthM: 10 };
    const batch = localizeRows({ rows, stepLengthM: 0.7, frame });
    const live = createLocalizer({ stepLengthM: 0.7 });
    for (const row of rows) live.pushRow(row);
    const incremental = live.snapshot(frame);
    expect(incremental.localization).toEqual(batch.localization);
    expect(incremental.localization.estimates).toBe(12);
    expect(incremental.localization.unknownSamples).toBe(rows.length - 12);
    expect(incremental.localization.unknownReason).toContain("adım");
  });

  it("canlı artımlı yolda konum yoksa gerekçeli unknown döner", () => {
    const live = createLocalizer();
    for (let i = 0; i < 5; i += 1) live.pushRow(headingRow(90));
    const out = live.snapshot({ widthM: 24, lengthM: 15 });
    expect(out.localization.source).toBe(LOCALIZER_SOURCE.UNKNOWN);
    expect(out.localization.estimates).toBe(0);
    expect(out.localization.unknownSamples).toBe(5);
    expect(out.localization.unknownReason).toContain("yeterli satır");
    expect(out.position).toBeNull();
  });

  it("konum üretilemeyen veride uydurma sayı yok: unknown + gerekçe", () => {
    const result = localizeRows({ rows: [], frame: { widthM: 10, lengthM: 10 } });
    expect(result.ok).toBe(false);
    expect(result.localization.source).toBe(LOCALIZER_SOURCE.UNKNOWN);
    expect(result.localization.estimates).toBe(0);
    expect(result.localization.unknownSamples).toBe(0);
    expect(result.localization.first).toBeNull();
    expect(result.localization.last).toBeNull();
    expect(result.localization.unknownReason.length).toBeGreaterThan(0);
    expect(result.position).toBeNull();
  });

  it("öteleme ölçek değiştirmez; sığmayan iz içinde=false kalır", () => {
    const local = [{ x: 0, y: 0, step: 0 }, { x: 10, y: 0, step: 1 }];
    const placed = placeTrackInFrame(local, { widthM: 24, lengthM: 15 });
    expect(placed.insideFrame).toBe(true);
    expect(placed.points[1].x - placed.points[0].x).toBeCloseTo(10, 6);
    expect(placed.frame.center).toEqual({ x: 12, y: 7.5 });
    const tooLong = placeTrackInFrame(
      [{ x: 0, y: 0 }, { x: 20, y: 0 }],
      { widthM: 10, lengthM: 10 },
    );
    expect(tooLong.insideFrame).toBe(false);
    expect(tooLong.points[1].x - tooLong.points[0].x).toBeCloseTo(20, 6);
  });

  it("yol uzunluğu adım varsayımından değil noktalardan ölçülür", () => {
    expect(pathLengthM([{ x: 0, y: 0 }, { x: 3, y: 4 }])).toBeCloseTo(5, 6);
  });
});

describe.skipIf(!realEnabled || !fs.existsSync(RECORDING))("gerçek kayıt — yerelleştirme", () => {
  it("üretim veri yolundan geçer; kestirim, belirsizlik ve çerçeve raporlanır", () => {
    const meta = readMeta(RECORDING);
    const frame = meta?.cues?.frame || null;
    const saved = profile();
    const decoded = pointsFromRecordingBase64(fs.readFileSync(RECORDING).toString("base64"), {
      fieldRoles: saved?.roles || null,
      unit: saved?.unit || "",
      frame,
    });
    const track = decoded.magneticTrack;
    const report = track?.localization;
    // CANLI ARTIMLI YOL: aynı kaydın ham satırlarını kare kare besle.
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(fs.readFileSync(RECORDING).toString("base64"));
    const { rows } = collectLegacyRows(assembler.values());
    const live = createLocalizer();
    for (const row of rows) live.pushRow(row);
    const incremental = live.snapshot(frame);
    expect(incremental.localization).toEqual(report);
    expect(report).toBeTruthy();
    expect(report.source).toBe(LOCALIZER_SOURCE.MAGNETIC);
    expect(report.samples).toBeGreaterThan(1000);
    expect(report.estimates).toBeGreaterThan(0);
    expect(report.first).not.toBeNull();
    expect(report.last).not.toBeNull();
    expect(report.unknownSamples).toBe(report.samples - report.estimates);
    expect(report.unknownReason).toContain("adım");
    expect(report.coveredDistanceM).toBeGreaterThan(1);
    expect(report.uncertaintyM).toBeGreaterThan(0);
    expect(report.frame).toMatchObject({ widthM: 24, lengthM: 15, center: { x: 12, y: 7.5 } });
    expect(report.insideFrame).toBe(true);
    expect(report.framePoints.every((point) => (
      point.x >= 0 && point.x <= 24 && point.y >= 0 && point.y <= 15
    ))).toBe(true);

    console.log(JSON.stringify({
      recording: path.basename(RECORDING),
      frame: report.frame,
      source: report.source,
      samples: report.samples,
      liveSamples: incremental.localization.samples,
      estimates: report.estimates,
      unknownSamples: report.unknownSamples,
      unknownReason: report.unknownReason,
      first: report.first,
      last: report.last,
      coveredDistanceM: report.coveredDistanceM,
      meanUncertaintyM: report.meanUncertaintyM,
      confidence: report.confidence,
      offsetM: report.frameOffsetM,
      insideFrame: report.insideFrame,
      framePointBounds: {
        minX: Math.min(...report.framePoints.map((p) => p.x)),
        maxX: Math.max(...report.framePoints.map((p) => p.x)),
        minY: Math.min(...report.framePoints.map((p) => p.y)),
        maxY: Math.max(...report.framePoints.map((p) => p.y)),
      },
    }, null, 2));
  });
});
