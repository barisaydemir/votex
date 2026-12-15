import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  PLAYBACK_MAX_INTERVAL_MS,
  PLAYBACK_SPEED_MAX,
  PLAYBACK_SPEED_MIN,
  PLAYBACK_SPEED_STEP,
  RECORDING_NAME_MAX_CHARS,
  TRANSPORT_NOTE,
  TRANSPORT_SPEED_CHOICES,
  TRANSPORT_STEP_S,
  clampFrameIndex,
  clampTransportM,
  fileSafeName,
  formatTransportClock,
  frameCountOf,
  frameFraction,
  normalisePlaybackSpeed,
  normaliseRecordingName,
  normaliseTransportSpeed,
  playbackFps,
  playbackFpsText,
  playbackIntervalMs,
  playbackSpeedText,
  recordingFps,
  recordingFrameSeconds,
  recordingLabel,
  recordingResolution,
  seekFrameIndex,
  sessionPlaybackInfo,
  stepFrameIndex,
  transportClockText,
  transportDurationS,
  transportFraction,
  transportSeekM,
  transportSpeedText,
  transportStepM,
} from "./sessionPlayback.js";

describe("kayıt adı — operatör etiketi", () => {
  it("adı kırpar, denetim karakterlerini atar, sınırda keser", () => {
    expect(normaliseRecordingName("  Kuzey tünel  ")).toBe("Kuzey tünel");
    expect(normaliseRecordingName("Kuzey\ntünel\t2")).toBe("Kuzeytünel2");
    expect(normaliseRecordingName("   ")).toBe("");
    expect(normaliseRecordingName(null)).toBe("");
    const long = "a".repeat(RECORDING_NAME_MAX_CHARS + 20);
    expect(normaliseRecordingName(long)).toHaveLength(RECORDING_NAME_MAX_CHARS);
  });

  it("etiket ad + dosya adı; ad yoksa dosya adı, o da yoksa 'kayıt'", () => {
    expect(recordingLabel("Kuzey tünel", "cihaz-ble-1.bin")).toBe("Kuzey tünel · cihaz-ble-1.bin");
    expect(recordingLabel("", "cihaz-ble-1.bin")).toBe("cihaz-ble-1.bin");
    expect(recordingLabel("Kuzey tünel", "")).toBe("Kuzey tünel");
    expect(recordingLabel("", "")).toBe("kayıt");
  });

  it("indirilen dosya adında yasak karakterler '-' olur", () => {
    expect(fileSafeName("Kuzey/tünel: 2?")).toBe("Kuzey-tünel- 2-");
    expect(fileSafeName("  ")).toBe("kayit");
    expect(fileSafeName("a\\b|c")).toBe("a-b-c");
  });
});

describe("gösterim saati (metre tabanlı sarma)", () => {
  it("süre iz uzunluğu / gösterim hızıdır; okunamazsa 0", () => {
    expect(transportDurationS(12, 2.4)).toBe(5);
    expect(transportDurationS(0, 2.4)).toBe(0);
    expect(transportDurationS(12, 0)).toBe(0);
    expect(transportDurationS(null, 2.4)).toBe(0);
  });

  it("saat d:ss,d biçiminde; dakika taşınca büyür", () => {
    expect(formatTransportClock(0)).toBe("0:00,0");
    expect(formatTransportClock(4.2)).toBe("0:04,2");
    expect(formatTransportClock(62.5)).toBe("1:02,5");
    expect(formatTransportClock(-3)).toBe("0:00,0");
    expect(formatTransportClock("yok")).toBe("0:00,0");
  });

  it("sayaç ilerleme / toplam yazar; iz yoksa sıfır kalır", () => {
    expect(transportClockText({ travelledM: 6, totalM: 12, speedMps: 2.4 }))
      .toBe("0:02,5 / 0:05,0");
    expect(transportClockText({ totalM: 0 })).toBe("0:00,0 / 0:00,0");
    expect(transportClockText({ travelledM: 99, totalM: 12, speedMps: 2.4 }))
      .toBe("0:05,0 / 0:05,0");
  });

  it("adım ve sarma sınırda kırpılır", () => {
    expect(clampTransportM(-1, 12)).toBe(0);
    expect(clampTransportM(20, 12)).toBe(12);
    expect(clampTransportM("yok", 12)).toBe(0);
    expect(transportStepM(TRANSPORT_STEP_S, 2.4)).toBe(2.4);
    expect(transportStepM(1, 0)).toBe(0);
    expect(transportSeekM(0.5, 12)).toBe(6);
    expect(transportSeekM(2, 12)).toBe(12);
    expect(transportSeekM(-1, 12)).toBe(0);
    expect(transportFraction(6, 12)).toBe(0.5);
    expect(transportFraction(6, 0)).toBe(0);
  });

  it("seçici hızı listeden gelir; liste dışı 1×'e düşer", () => {
    expect([...TRANSPORT_SPEED_CHOICES]).toEqual([0.5, 1, 2]);
    expect(normaliseTransportSpeed("2")).toBe(2);
    expect(normaliseTransportSpeed(0.5)).toBe(0.5);
    expect(normaliseTransportSpeed(3)).toBe(1);
    expect(normaliseTransportSpeed("yok")).toBe(1);
    expect(transportSpeedText(0.5)).toBe("0,5×");
    expect(transportSpeedText(2)).toBe("2×");
  });

  it("sınır cümlesi sürenin ölçüm olmadığını yazar", () => {
    expect(TRANSPORT_NOTE).toContain("zaman damgası");
    expect(TRANSPORT_NOTE).toContain("gösterim");
  });
});

describe("oynatma hızı — üç sekmenin tek kuralı", () => {
  it("aralık = 120 ms ÷ çarpan; bilinmeyen çarpan 1× sayılır", () => {
    expect(playbackIntervalMs(1)).toBe(120);
    expect(playbackIntervalMs(2)).toBe(60);
    expect(playbackIntervalMs(4)).toBe(30);
    expect(playbackIntervalMs(0.5)).toBe(240);
    expect(playbackIntervalMs(0)).toBe(120);
    expect(playbackIntervalMs("abc")).toBe(120);
    expect(playbackIntervalMs(undefined)).toBe(120);
    expect(playbackIntervalMs(0.25)).toBe(480);
    expect(playbackIntervalMs(PLAYBACK_SPEED_MIN)).toBe(1200);
    expect(playbackIntervalMs(0.3)).toBe(400);
    // Üst sınır: çubuk dışı absürt yavaş girdi donuk ekrana dönmez.
    expect(playbackIntervalMs(0.05)).toBe(PLAYBACK_MAX_INTERVAL_MS);
  });

  it("çubuk değeri TEK normalizasyondan geçer: 0,1 … 4 aralığı, 0,1 adımı", () => {
    expect(normalisePlaybackSpeed(1)).toBe(1);
    expect(normalisePlaybackSpeed("0.3")).toBe(0.3);
    expect(normalisePlaybackSpeed(1.7000000000000002)).toBe(1.7);
    expect(normalisePlaybackSpeed(0.04)).toBe(PLAYBACK_SPEED_MIN);
    expect(normalisePlaybackSpeed(99)).toBe(PLAYBACK_SPEED_MAX);
    expect(normalisePlaybackSpeed("abc")).toBe(1);
    expect(normalisePlaybackSpeed(0, 0.5)).toBe(0.5);
    expect(normalisePlaybackSpeed(null, 2)).toBe(2);
  });

  it("çarpan 1 ms'den küçük aralık üretmez", () => {
    expect(playbackIntervalMs(1000)).toBe(1);
  });

  it("hız sözcüğü tek yerden: 1× · 0,5× · 0,1×", () => {
    expect(playbackSpeedText(1)).toBe("1×");
    expect(playbackSpeedText(4)).toBe("4×");
    expect(playbackSpeedText(0.5)).toBe("0,5×");
    expect(playbackSpeedText(0.1)).toBe("0,1×");
    expect(playbackSpeedText(1.7000000000000002)).toBe("1,7×");
    expect(playbackSpeedText(0)).toBe("1×");
  });

  it("oynatma FPS'i GÖSTERİM hızıdır (ölçüm gibi sunulmaz)", () => {
    expect(playbackFps(1)).toBe(8.3);
    expect(playbackFps(2)).toBe(16.7);
    expect(playbackFpsText(1)).toBe("8,3 kare/sn (gösterim)");
  });

  it("paneldeki hız ÇUBUĞU aralığı JS sabitleriyle birebir (ikinci aralık yok)", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const input = html.match(/<input[^>]*id="live-replay-speed"[^>]*>/);
    expect(input).not.toBeNull();
    const attr = (name) => Number(input[0].match(new RegExp(`${name}="([^"]+)"`))?.[1]);
    expect(input[0]).toContain("type=\"range\"");
    expect(attr("min")).toBe(PLAYBACK_SPEED_MIN);
    expect(attr("max")).toBe(PLAYBACK_SPEED_MAX);
    expect(attr("step")).toBe(PLAYBACK_SPEED_STEP);
    expect(attr("value")).toBe(1);
    expect(html).toContain('id="live-replay-speed-value"');
    expect(html).toContain('id="btn-live-replay-prev"');
    expect(html).toContain('id="btn-live-replay-next"');
    // KÜNYE SATIRI: FPS + çözünürlük aynı kartta, tek modülden yazılır.
    expect(html).toContain('id="live-replay-info"');
    expect(html).toContain('id="recording-transport-info"');
    // KAYIT ANALİZİ kare düğmeleri: aynı modülün kare adımı (ikinci kural yok).
    expect(html).toContain('id="recording-transport-prev-frame"');
    expect(html).toContain('id="recording-transport-next-frame"');
  });
});

describe("kare adımı — kare kare oynatma", () => {
  it("kare sayısı adımlardan gelir; adım yoksa 0", () => {
    expect(frameCountOf([1, 4, 9])).toBe(3);
    expect(frameCountOf(null)).toBe(0);
  });

  it("adım sınırda kırpılır: uydurma kare yok", () => {
    expect(stepFrameIndex(0, 1, 3)).toBe(1);
    expect(stepFrameIndex(2, 1, 3)).toBe(2);
    expect(stepFrameIndex(0, -1, 3)).toBe(0);
    expect(stepFrameIndex("yok", 1, 3)).toBe(1);
    expect(clampFrameIndex(99, 3)).toBe(2);
    expect(clampFrameIndex(-4, 3)).toBe(0);
  });

  it("kare süresi yalnız ölçülmüş kayıt FPS'inden gelir — adım mesafesi buradan türetilmez", () => {
    // Künye yoksa süre de yok: kare sarma devre dışı, sayı uydurulmaz.
    expect(recordingFrameSeconds(null)).toBeNull();
    expect(recordingFrameSeconds(0)).toBeNull();
    expect(recordingFrameSeconds("yok")).toBeNull();
    expect(recordingFrameSeconds(2)).toBe(0.5);
    expect(recordingFrameSeconds(2.5)).toBe(0.4);
    // Adım MESAFESİ burada YOK: KAYIT ANALİZİ çizilen iz noktaları arasında
    // yürür (düzensiz satır aralığında düzgün varsayım yapılmaz).
  });

  it("kaydırıcı oranı → kare indeksi (0..son) ve geri", () => {
    expect(seekFrameIndex(0, 5)).toBe(0);
    expect(seekFrameIndex(1, 5)).toBe(4);
    expect(seekFrameIndex(0.5, 5)).toBe(2);
    expect(seekFrameIndex("yok", 5)).toBe(0);
    expect(frameFraction(0, 5)).toBe(0);
    expect(frameFraction(4, 5)).toBe(1);
    expect(frameFraction(2, 1)).toBe(0);
  });
});

describe("künye — kayıt FPS'i ÖLÇÜLEN, çözünürlük ÖLÇÜLEN", () => {
  it("kayıt FPS'i künyedeki çekim aralığından hesaplanır", () => {
    const out = recordingFps({
      rows: 120,
      startedAt: "2026-11-30T10:00:00Z",
      stoppedAt: "2026-11-30T10:01:00Z",
    });
    // 120 satır / 60 s = 2,0 kare/sn — ölçülen.
    expect(out.durationS).toBe(60);
    expect(out.fps).toBe(2);
    expect(out.text).toBe("2 kare/sn (ölçülen)");
  });

  it("künye yoksa FPS YAZILMAZ ('—') — sayı uydurulmaz", () => {
    expect(recordingFps({ rows: 120 }).fps).toBeNull();
    expect(recordingFps({ rows: 120 }).text).toBe("—");
    expect(recordingFps({ rows: 120, startedAt: "2026-11-30T10:00:00Z" }).fps).toBeNull();
  });

  it("çözünürlük: ölçülen hücre boyu (m) + nokta sayısı", () => {
    const measured = recordingResolution({ cellWidthM: 0.3, cellLengthM: 0.2, points: 1029 });
    expect(measured.cellM).toBe(0.25);
    expect(measured.text).toBe("hücre 0,25 m · 1029 nokta");
    // Hücre verisi yoksa çerçeve ÷ ızgara ile aynı sayı.
    const fromFrame = recordingResolution({ frame: { widthM: 20, lengthM: 10 }, gridRes: 100, points: 5 });
    expect(fromFrame.cellM).toBe(0.15);
    // Hiçbiri yoksa metre iddiası yok.
    expect(recordingResolution({ points: 5 }).text).toBe("hücre — · 5 nokta");
    expect(recordingResolution({}).text).toBe("hücre — · nokta —");
  });

  it("tek satır künye: ad · kayıt FPS · oynatma FPS · kare · çözünürlük", () => {
    const info = sessionPlaybackInfo({
      name: "Kuzey tünel",
      fileName: "cihaz-ble-1.bin",
      rows: 120,
      startedAt: "2026-11-30T10:00:00Z",
      stoppedAt: "2026-11-30T10:01:00Z",
      speed: 2,
      frameIndex: 3,
      frameCount: 10,
      cellWidthM: 0.3,
      cellLengthM: 0.2,
      points: 120,
    });
    expect(info.label).toBe("Kuzey tünel · cihaz-ble-1.bin");
    expect(info.recordFps).toBe(2);
    expect(info.playbackFps).toBe(16.7);
    expect(info.frameText).toBe("kare 4/10");
    expect(info.resolutionText).toBe("hücre 0,25 m · 120 nokta");
    expect(info.text).toBe(
      "Kuzey tünel · cihaz-ble-1.bin · kayıt 2 kare/sn (ölçülen) · 16,7 kare/sn (gösterim) · kare 4/10 · hücre 0,25 m · 120 nokta",
    );
  });

  it("künyesiz kayıtta satır yalan söylemez: FPS '—', çerçeve yok", () => {
    const info = sessionPlaybackInfo({ fileName: "cihaz-ble-1.bin", rows: 5, speed: 1 });
    expect(info.recordFpsText).toBe("—");
    expect(info.frameText).toBe("kare —");
    expect(info.resolutionText).toBe("hücre — · 5 nokta");
    expect(info.text).not.toMatch(/\d kare\/sn \(ölçülen\)/);
  });
});
