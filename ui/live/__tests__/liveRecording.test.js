import { describe, it, expect } from "vitest";
import {
  RECORDING_FALLBACK_FRAME_M,
  createRecording,
  planRecording,
  recordingMode,
  recordingPlayed,
  recordingSlice,
} from "../liveRecording.js";
import { LIVE_MODE_LIVE, LIVE_MODE_REPLAY } from "../liveStream.js";

/** Metre uzayında nokta (manyetik değer yüzeyi besler). */
const pts = (rows) => rows.map(([x, y], i) => ({ x, y, magnetic: 100 + i }));

describe("planRecording", () => {
  const wide = pts([[0.9, -2.1], [13.19, 12.47], [5, 5]]);

  it("kayıt operatör çerçevesinden büyükse plan çerçevesi BÜYÜR", () => {
    const plan = planRecording({ points: wide, liveFrame: { widthM: 6, lengthM: 8 } });
    expect(plan.fitted).toBe(true);
    expect(plan.frame.widthM).toBeGreaterThanOrEqual(12.29);
    expect(plan.frame.lengthM).toBeGreaterThanOrEqual(14.57);
    // Operatörün tercihi planın içinde SAKLANIR (yazılmaz, yalnız taşınır).
    expect(plan.liveFrame).toEqual({ widthM: 6, lengthM: 8, square: false });
    expect(plan.frameNote).toContain("çerçeve kaydın ölçüsünden kuruldu");
    expect(plan.frameNote).toContain("canlı tercih 6.00 × 8.00 m değişmedi");
  });

  it("kayıt çerçeveye sığıyorsa plan onu DEĞİŞTİRMEZ ve uyarı yazmaz", () => {
    const plan = planRecording({ points: pts([[1, 1], [2, 3]]), liveFrame: { widthM: 20, lengthM: 10 } });
    expect(plan.fitted).toBe(false);
    expect(plan.frame).toEqual({ widthM: 20, lengthM: 10, square: false });
    expect(plan.frameNote).toBe("");
  });

  it("çerçeve verilmezse varsayılan kenardan başlar; sığarsa büyümez", () => {
    // Varsayılan 30 m: 12 × 15 m'lik kayıt sığar → çerçeve kurulmaz.
    const plan = planRecording({ points: wide });
    expect(plan.liveFrame.widthM).toBe(RECORDING_FALLBACK_FRAME_M);
    expect(plan.fitted).toBe(false);
    // Varsayılandan BÜYÜK kayıt büyütür (kural eksen başına aynı).
    const huge = pts([[0, 0], [40, 44]]);
    const grown = planRecording({ points: huge });
    expect(grown.fitted).toBe(true);
    expect(grown.frame.widthM).toBeGreaterThanOrEqual(40);
  });

  it("kare adımları SON noktada biter (oynatma yarıda kalmaz)", () => {
    const plan = planRecording({ points: wide, liveFrame: { widthM: 20, lengthM: 20 } });
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.steps.at(-1)).toBe(wide.length);
  });

  it("nokta yoksa boş plan (adım yok, sayı uydurulmaz)", () => {
    const plan = planRecording({ points: [] });
    expect(plan.steps).toEqual([]);
    expect(plan.frameNote).toBe("");
  });
});

describe("createRecording", () => {
  const file = {
    path: "C:/kayit/cihaz-ble.bin",
    fileName: "cihaz-ble.bin",
    bytes: 120,
    totalBytes: 120,
    truncated: false,
  };

  it("künye + nokta + plan + oynatma durumunu TEK nesnede toplar", () => {
    const rec = createRecording({
      file,
      points: pts([[0, 0], [1, 1]]),
      roles: { key: "votex-ble-12", applied: true, columnCount: 12 },
      liveFrame: { widthM: 20, lengthM: 10 },
    });
    expect(rec.path).toBe(file.path);
    expect(rec.fileName).toBe("cihaz-ble.bin");
    expect(rec.points).toHaveLength(2);
    expect(rec.roles.applied).toBe(true);
    expect(rec.plan.frame).toEqual({ widthM: 20, lengthM: 10, square: false });
    expect(rec.playback).toEqual({ mode: LIVE_MODE_LIVE, index: 0, timer: null });
  });

  it("dosya yoksa yol parametresinden kurulur, çözüm künyesi boş kalır", () => {
    const rec = createRecording({ path: "C:/x.bin", points: [] });
    expect(rec.path).toBe("C:/x.bin");
    expect(rec.bytes).toBe(0);
    expect(rec.roles).toEqual({ applied: false, columnCount: 0 });
  });
});

describe("oynatma yardımcıları", () => {
  const rec = createRecording({
    points: pts([[0, 0], [1, 0], [2, 0], [3, 0]]),
    liveFrame: { widthM: 20, lengthM: 10 },
  });

  it("mod kayıttan okunur; kayıt yokken canlı", () => {
    expect(recordingMode(null)).toBe(LIVE_MODE_LIVE);
    expect(recordingMode(rec)).toBe(LIVE_MODE_LIVE);
    rec.playback.mode = LIVE_MODE_REPLAY;
    expect(recordingMode(rec)).toBe(LIVE_MODE_REPLAY);
  });

  it("çizilen dilim kare adımından gelir ve son karede tamamıdır", () => {
    const steps = rec.plan.steps;
    // İlk kare `steps[0]` kadar nokta çizer (0 değil — oynatma boş başlamaz).
    expect(recordingPlayed(rec)).toBe(steps[0]);
    rec.playback.index = steps.length - 1;
    expect(recordingPlayed(rec)).toBe(4);
    expect(recordingSlice(rec)).toHaveLength(4);
    rec.playback.index = 0;
    expect(recordingSlice(rec).length).toBeLessThanOrEqual(4);
    expect(recordingSlice(rec, 2)).toHaveLength(2);
  });

  it("kayıt yokken dilim boştur", () => {
    expect(recordingSlice(null)).toEqual([]);
    expect(recordingPlayed(null)).toBe(0);
  });
});
