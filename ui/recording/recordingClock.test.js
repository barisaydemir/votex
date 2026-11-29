import { describe, it, expect } from "vitest";
import {
  formatClockDate,
  formatClockTime,
  parseClockMs,
  parseRecordingStart,
  recordingTimes,
  stageClockModel,
} from "./recordingClock.js";

describe("recordingClock — çekim zamanı", () => {
  it("dosya adındaki damga UTC'dir", () => {
    const ms = parseRecordingStart("cihaz-ble-20261106-142525-104.bin");
    expect(ms).toBe(Date.UTC(2026, 10, 6, 14, 25, 25));
    expect(parseRecordingStart("kayit_20260102-030405.txt"))
      .toBe(Date.UTC(2026, 0, 2, 3, 4, 5));
  });

  it("ISO damgasını da okur", () => {
    expect(parseRecordingStart("2026-11-06T14:25:25Z.json"))
      .toBe(Date.UTC(2026, 10, 6, 14, 25, 25));
    expect(parseClockMs("2026-11-06T14:41:02Z")).toBe(Date.UTC(2026, 10, 6, 14, 41, 2));
    expect(parseClockMs(0)).toBeNull();
    expect(parseClockMs("yok")).toBeNull();
  });

  it("damga yoksa ya da tarih geçersizse null döner (uydurma yok)", () => {
    expect(parseRecordingStart("kayit.bin")).toBeNull();
    expect(parseRecordingStart("")).toBeNull();
    expect(parseRecordingStart("kayit-20261340-142525.bin")).toBeNull();
    expect(parseRecordingStart("kayit-20261106-256099.bin")).toBeNull();
    expect(parseRecordingStart(null)).toBeNull();
  });

  it("künye zamanı dosya adından önce gelir; bitiş başlangıçtan önceyse yok sayılır", () => {
    const times = recordingTimes({
      startedAt: "2026-11-06T14:25:25Z",
      stoppedAt: "2026-11-06T14:41:02Z",
      fileName: "cihaz-ble-20260101-000000-000.bin",
    });
    expect(times.startMs).toBe(Date.UTC(2026, 10, 6, 14, 25, 25));
    expect(times.stopMs).toBe(Date.UTC(2026, 10, 6, 14, 41, 2));

    const backwards = recordingTimes({
      startedAt: "2026-11-06T14:41:02Z",
      stoppedAt: "2026-11-06T14:25:25Z",
    });
    expect(backwards.stopMs).toBeNull();
  });

  it("saat/tarih yerel biçimde yazılır", () => {
    const ms = new Date(2026, 10, 6, 9, 5, 3, 0).getTime();
    expect(formatClockTime(ms)).toBe("09:05:03");
    expect(formatClockDate(ms)).toBe("06.11.2026");
    expect(formatClockTime("yok")).toBe("--:--:--");
    expect(formatClockDate("yok")).toBe("—");
  });

  it("çekim saati oynatma konumuyla akar", () => {
    const start = Date.UTC(2026, 10, 6, 14, 0, 0);
    const stop = start + 10 * 60 * 1000;
    const atStart = stageClockModel({ startMs: start, stopMs: stop, progress: 0 });
    const atMid = stageClockModel({ startMs: start, stopMs: stop, progress: 0.5 });
    const atEnd = stageClockModel({ startMs: start, stopMs: stop, progress: 2 });
    expect(atStart.time).toBe(formatClockTime(start));
    expect(atMid.time).toBe(formatClockTime(start + 5 * 60 * 1000));
    // Sınır dışı konum kırpılır — saat aralığı aşmaz.
    expect(atEnd.time).toBe(formatClockTime(stop));
    expect(atMid.note).toContain("çekim");
    expect(atMid.title).toContain("ölçeklendi");
    // Varsayılan eksen oynatma konumudur; satır etiketi YAZILMAZ.
    expect(atMid.title).toContain("oynatma konumundan");
    expect(atMid.note).not.toContain("saat:");
  });

  it("konum izi yokken saat satır sırasıyla akar ve eksen etiketlenir", () => {
    const start = Date.UTC(2026, 10, 6, 14, 0, 0);
    const stop = start + 60_000;
    const rows = stageClockModel({
      startMs: start,
      stopMs: stop,
      progress: 0.5,
      progressSource: "index",
    });
    expect(rows.time).toBe(formatClockTime(start + 30_000));
    expect(rows.note).toContain("saat: satır sırası");
    expect(rows.title).toContain("satır sırasından ölçeklendi");
    // İz VARDIR (göreli yürüyüş ya da tarama sırası); olmayan ÖLÇÜLEN x/y'dir.
    expect(rows.title).toContain("ölçülen x/y yok");
    expect(rows.title).not.toContain("konum izi yok");
  });

  it("türetilen bitiş kaynağı etiketlenir", () => {
    const start = Date.UTC(2026, 10, 6, 14, 0, 0);
    const stop = start + 60_000;
    const arrivals = stageClockModel({ startMs: start, stopMs: stop, endSource: "arrivals" });
    expect(arrivals.note).toContain("bitiş: son alım");
    expect(arrivals.title).toContain("bitiş kaynağı: son alım");

    const mtime = stageClockModel({ startMs: start, stopMs: stop, endSource: "mtime" });
    expect(mtime.note).toContain("bitiş: dosya zamanı");

    // Kapalı künye etiket taşımaz (türetilmiş değil).
    const meta = stageClockModel({ startMs: start, stopMs: stop, endSource: "meta" });
    expect(meta.note).not.toContain("bitiş:");
  });

  it("süre bilinmiyorsa saat ilerlemez; kayıt yoksa zaman uydurulmaz", () => {
    const start = Date.UTC(2026, 10, 6, 14, 0, 0);
    const still = stageClockModel({ startMs: start, progress: 0.8 });
    expect(still.time).toBe(formatClockTime(start));
    expect(still.note).toContain("süre bilinmiyor");

    const idle = stageClockModel({});
    expect(idle.time).toBe("--:--:--");
    expect(idle.note).toBe("kayıt yok");

    const unknown = stageClockModel({ recordingName: "kayit.bin" });
    expect(unknown.note).toBe("kayıt başlangıcı bilinmiyor");
  });
});
