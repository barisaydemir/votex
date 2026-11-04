/**
 * frameRecord.test.js — KARE KARE CANLI KAYIT.
 *
 * Ölçülen iddialar:
 *  - Kayıt kapalıyken kare yazılmaz; ölçüm yoksa da yazılmaz (boş kare yok).
 *  - Kare o anki noktaları + teşhis satırını + prob yönelimini taşır.
 *  - Nokta ve kare sınırları DÜŞEN SAYIYI yazar (sessiz kırpma yok).
 *  - Dışa aktarım gövdesi kayıt yokken null; dosya adı zaman damgası taşır.
 */
import { describe, expect, it } from "vitest";
import {
  FRAME_MAX_FRAMES,
  FRAME_MAX_POINTS,
  FRAME_RECORD_VERSION,
  appendFrame,
  createFrameRecording,
  frameDue,
  frameRecordFileName,
  frameRecordNoteText,
  frameRecordPayload,
  frameRecordStatusText,
  startFrameRecording,
  stopFrameRecording,
} from "../frameRecord.js";

const pts = (n) => Array.from({ length: n }, (_, i) => ({ x: i, y: i / 2, magnetic: 100 + i }));

describe("kare kaydı durumu", () => {
  it("boş kayıt kapalıdır ve aralık varsayılan 1 sn", () => {
    const rec = createFrameRecording();
    expect(rec.active).toBe(false);
    expect(rec.intervalMs).toBe(1000);
    expect(rec.frames).toEqual([]);
    expect(frameRecordStatusText(rec)).toContain("kare kaydı yok");
  });

  it("başlatınca ilk kare HEMEN yazılır", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 10_000 });
    expect(rec.active).toBe(true);
    expect(rec.startedAt).toBe(10_000);
    expect(frameDue(rec, 10_000)).toBe(true);
    // Kare YAZILANA kadar due kalır (tur bir sonraki turda kareyi yazar).
    expect(frameDue(rec, 10_001)).toBe(true);
    appendFrame(rec, { now: 10_001, points: [{ x: 0, y: 0, magnetic: 1 }] });
    expect(frameDue(rec, 10_002)).toBe(false);
  });

  it("durdurunca kareler ELDE kalır ve durum 'durdu' der", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 1000 });
    appendFrame(rec, { now: 1000, points: pts(2) });
    stopFrameRecording(rec, { now: 4000 });
    expect(rec.active).toBe(false);
    expect(rec.frames).toHaveLength(1);
    expect(frameRecordStatusText(rec)).toContain("kare kaydı durdu: 1 kare");
    expect(frameRecordStatusText(rec)).toContain("son kare 2 nokta");
  });
});

describe("appendFrame", () => {
  it("noktaları, teşhis satırını, yönelimi ve birimi taşır", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 5000 });
    const frame = appendFrame(rec, {
      now: 5000,
      points: [{ x: 1, y: 2, magnetic: 30 }],
      row: [1, 2, 3, 1000],
      orientation: { pitchDeg: 12, headingDeg: 90, magneticNorm: 300 },
      unit: "m",
      cells: 42,
      note: "analiz: 1 metal",
    });
    expect(frame.count).toBe(1);
    expect(frame.row).toEqual([1, 2, 3, 1000]);
    expect(frame.orientation).toEqual({ pitchDeg: 12, headingDeg: 90, magneticNorm: 300 });
    expect(frame.unit).toBe("m");
    expect(frame.cells).toBe(42);
    expect(rec.nextAt).toBe(6000);
  });

  it("ölçüm yoksa kare yazmaz (uydurma kare yok)", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 1000 });
    expect(appendFrame(rec, { now: 1000, points: [] })).toBe(null);
    expect(appendFrame(rec, { now: 1500, points: [{ x: "a", y: 1, magnetic: 2 }] })).toBe(null);
    expect(rec.frames).toHaveLength(0);
    // Aralık yine ilerler: boş tur kare üretmez ama zamanlayıcıyı kilitlemez.
    expect(rec.nextAt).toBe(1500 + rec.intervalMs);
  });

  it("birimsiz ölçümde metre iddiası taşınmaz", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 1 });
    expect(appendFrame(rec, { now: 1, points: pts(1), unit: null }).unit).toBe(null);
    expect(appendFrame(rec, { now: 1, points: pts(1), unit: "cm" }).unit).toBe(null);
  });

  it("nokta sınırını aşınca en yenileri tutar ve düşen sayıyı yazar", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 1 });
    const frame = appendFrame(rec, { now: 1, points: pts(FRAME_MAX_POINTS + 7) });
    expect(frame.points).toHaveLength(FRAME_MAX_POINTS);
    expect(frame.points[0].x).toBe(7);
    expect(rec.droppedPoints).toBe(7);
    expect(frameRecordNoteText(rec)).toContain("7 nokta sınır dışı");
  });

  it("kare sınırında en eski düşer ve sayılır", () => {
    const rec = createFrameRecording({ intervalMs: 250 });
    startFrameRecording(rec, { now: 0 });
    for (let i = 0; i < FRAME_MAX_FRAMES + 2; i += 1) {
      appendFrame(rec, { now: i * 250 + 1, points: pts(1) });
    }
    expect(rec.frames).toHaveLength(FRAME_MAX_FRAMES);
    expect(rec.droppedFrames).toBe(2);
    expect(frameRecordNoteText(rec)).toContain("2 eski kare düştü");
  });

  it("yarım nokta listesini atlar, kalanı yazar", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 1 });
    const frame = appendFrame(rec, {
      now: 1,
      points: [{ x: 1, y: 1, magnetic: 1 }, { x: 2, y: null, magnetic: 3 }],
    });
    expect(frame.count).toBe(1);
  });
});

describe("dışa aktarım", () => {
  it("kayıt yokken gövde yok", () => {
    expect(frameRecordPayload(createFrameRecording())).toBe(null);
  });

  it("gövde sürümü, aralığı ve kareleri taşır", () => {
    const rec = createFrameRecording();
    startFrameRecording(rec, { now: 100 });
    appendFrame(rec, { now: 100, points: pts(3) });
    stopFrameRecording(rec, { now: 200 });
    const payload = frameRecordPayload(rec, { at: 300 });
    expect(payload.version).toBe(FRAME_RECORD_VERSION);
    expect(payload.kind).toBe("votex-live-frames");
    expect(payload.intervalMs).toBe(1000);
    expect(payload.frames).toHaveLength(1);
    expect(payload.at).toBe(300);
  });

  it("dosya adı zaman damgası ve .json taşır", () => {
    const name = frameRecordFileName(new Date(2026, 10, 4, 9, 5, 7).getTime());
    expect(name).toBe("votex-kare-20261104-090507.json");
  });
});
