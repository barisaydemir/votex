import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  LIVE_MODE_LIVE,
  LIVE_MODE_REPLAY,
  PLAYBACK_SPEED_MAX,
  PLAYBACK_SPEED_MIN,
  PLAYBACK_SPEED_STEP,
  PLAYBACK_TICKS_DEFAULT,
  PLAYBACK_TICKS_MAX,
  normalisePlaybackSpeed,
  playbackIntervalMs,
  playbackSpeedText,
  lastMeasurementPoint,
  liveFrameNoteText,
  liveLinkText,
  liveStatsText,
  playbackProgressText,
  playbackSteps,
  pointsFromRecordingBase64,
  replayFileText,
  replayFrameNote,
  replayModeNoteText,
  replayRolesNote,
} from "../liveStream.js";
import { buildDataGrid } from "../../hybrid/dataGrid.js";

const b64 = (text) => Buffer.from(String(text), "utf8").toString("base64");

describe("replayFrameNote", () => {
  const points = Array.from({ length: 41 }, (_, i) => ({
    x: 10 + i * 0.1,
    y: 20,
    magnetic: i,
  }));

  it("çerçeve dışı sayısı ızgaranın KENDİ sayısıdır (veri ortalanır)", () => {
    // Veri x 10…14 m; çerçeve 2 × 1 m. Mutlak (0…2) bir kontrol TÜM noktaları
    // "dışarıda" sanırdı — yerleştirme kuralı `buildDataGrid`tedir.
    const frame = { widthM: 2, lengthM: 1 };
    const grid = buildDataGrid({ points, frame });
    const note = replayFrameNote({ stats: grid.stats, frame });
    expect(grid.stats.outside).toBeGreaterThan(0);
    expect(grid.stats.outside).toBeLessThan(points.length);
    expect(note).toContain(`${grid.stats.outside}/${grid.stats.points} nokta metraj çerçevesinin dışında kaldı`);
    expect(note).toContain("x 10.00…14.00 m");
    expect(note).toContain("2.00 × 1.00 m");
    expect(note).toContain("HİBRİT'te metraj çerçevesini");
  });

  it("sığan veride uyarı yazmaz", () => {
    const frame = { widthM: 20, lengthM: 10 };
    const grid = buildDataGrid({ points, frame });
    expect(grid.stats.outside).toBe(0);
    expect(replayFrameNote({ stats: grid.stats, frame })).toBe("");
  });

  it("ölçüm yoksa yazmaz", () => {
    expect(replayFrameNote()).toBe("");
    expect(replayFrameNote({ stats: { points: 0, outside: 0 } })).toBe("");
  });
});

describe("playbackSteps", () => {
  it("son karede tamamlanır ve artan gider", () => {
    const steps = playbackSteps(412, { ticks: 8 });
    expect(steps).toHaveLength(8);
    expect(steps[steps.length - 1]).toBe(412);
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    }
  });

  it("nokta sayısı azsa plan noktaya iner (boş kare üretmez)", () => {
    const steps = playbackSteps(3, { ticks: 48 });
    expect(steps).toEqual([1, 2, 3]);
  });

  it("kare sayısı sınırlara kırpılır", () => {
    expect(playbackSteps(1000, { ticks: 99999 })).toHaveLength(PLAYBACK_TICKS_MAX);
    expect(playbackSteps(1000, {})).toHaveLength(PLAYBACK_TICKS_DEFAULT);
  });

  it("nokta yoksa plan yok", () => {
    expect(playbackSteps(0)).toEqual([]);
    expect(playbackSteps(-5)).toEqual([]);
    expect(playbackSteps(null)).toEqual([]);
  });
});

describe("lastMeasurementPoint", () => {
  it("son geçerli konumu verir, bozuk kuyruğu atlar", () => {
    expect(lastMeasurementPoint([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toEqual({ x: 3, y: 4 });
    expect(lastMeasurementPoint([{ x: 1, y: 2 }, { x: "yok", y: 4 }])).toEqual({ x: 1, y: 2 });
    expect(lastMeasurementPoint([])).toBeNull();
    expect(lastMeasurementPoint(null)).toBeNull();
  });
});

describe("liveStatsText", () => {
  it("ölçülen nokta/hücre/son konumu yazar", () => {
    const text = liveStatsText({
      mode: LIVE_MODE_LIVE,
      points: 142,
      cells: 36,
      gridRes: 20,
      fillRatio: 0.09,
      last: { x: 12.4, y: 8.1 },
    });
    expect(text).toContain("canlı: 142 nokta");
    expect(text).toContain("36/400 hücre (%9)");
    expect(text).toContain("son 12.40 · 8.10 m");
  });

  it("oynatma modu kendi sözcüğünü kullanır", () => {
    expect(liveStatsText({ mode: LIVE_MODE_REPLAY, points: 5 })).toContain("oynatma: 5 nokta");
  });

  it("nokta yoksa sayı uydurmaz", () => {
    expect(liveStatsText({})).toBe("canlı: ölçüm noktası yok");
    expect(liveStatsText({ points: 0, cells: 3 })).toBe("canlı: ölçüm noktası yok");
  });
});

describe("playbackProgressText", () => {
  it("yüzdeyi ölçülen ilerlemeden yazar", () => {
    expect(playbackProgressText({ played: 103, total: 412 })).toBe("oynatma: 103/412 nokta (%25)");
    // Konumsuz seri aynı sayaçtan okunur, birimi ölçüm yazar (harita noktası yok).
    expect(playbackProgressText({ played: 3, total: 60, unit: "ölçüm" })).toBe("oynatma: 3/60 ölçüm (%5)");
  });

  it("ölçüm yoksa uydurma yüzde yazmaz", () => {
    expect(playbackProgressText({ played: 0, total: 0 })).toBe("oynatma: kayıtta ölçüm noktası yok");
  });
});

describe("replayFileText", () => {
  it("dosya · boyut · okunan nokta sayısı", () => {
    expect(replayFileText({ fileName: "cihaz-ble.bin", bytes: 3481, pointCount: 412 }))
      .toBe("cihaz-ble.bin · 3.4 KB · 412 ölçüm noktası");
  });

  it("kırpma varsa söyler (sessiz kırpma yok)", () => {
    const text = replayFileText({
      fileName: "buyuk.bin",
      bytes: 1024,
      totalBytes: 4 * 1024 * 1024,
      truncated: true,
      pointCount: 10,
    });
    expect(text).toContain("⚠ yalnız ilk 1 KB okundu");
    expect(text).toContain("dosya 4 MB");
  });

  it("nokta okunamadıysa sayı uydurmaz", () => {
    expect(replayFileText({ fileName: "bos.bin", bytes: 0, pointCount: 0 }))
      .toBe("bos.bin · ölçüm noktası okunamadı");
    expect(replayFileText({})).toBe("bilinmiyor · ölçüm noktası okunamadı");
  });

  it("manyetik iz varsa künye 'konum bulunamadı' DEMEZ, adım/başı yazar", () => {
    const text = replayFileText({
      fileName: "cihaz.bin",
      bytes: 2048,
      pointCount: 0,
      positionNote: "konum yok — çift eğim/yönelim",
      magneticNote: "manyetik konum: 12 adım · 7,8 m · baş 57° · göreli",
    });
    expect(text).toContain("manyetik konum: 12 adım");
    expect(text).not.toContain("konum yok");
  });

  it("konum kaynağı reddedildiyse \"okunamadı\" DEMEZ, sebebi yazar", () => {
    // Ölçüldü (kurulu 0.4.425, 5 gerçek kayıt): dosya okunuyor, noktalar konum
    // olmadığı için düşüyor; durum satırı "okunamadı" deyince altındaki künye
    // ("konum çifti … eğim") ile çelişiyordu.
    const short = "konum yok — çift eğim/yönelim (CV %5,42 · salınım 13,05 m)";
    const text = replayFileText({
      fileName: "cihaz-ble.bin",
      bytes: 138359,
      pointCount: 0,
      positionNote: short,
    });
    expect(text).toBe(`cihaz-ble.bin · 135 KB · ${short}`);
    expect(text).not.toContain("okunamadı");
    // Sebep boşsa eski (tek doğru) cümle kalır: dosya gerçekten okunamadı.
    expect(replayFileText({ fileName: "bos.bin", bytes: 0, pointCount: 0, positionNote: "  " }))
      .toBe("bos.bin · ölçüm noktası okunamadı");
  });
});

describe("liveFrameNoteText / liveLinkText / replayModeNoteText", () => {
  it("çerçevenin kaynağını söyler", () => {
    expect(liveFrameNoteText({ widthM: 30, lengthM: 22, source: "hybrid" }))
      .toBe("Çerçeve 30.0 × 22.0 m · HİBRİT metraj çerçevesi");
    expect(liveFrameNoteText({ widthM: 30, lengthM: 30, source: "fallback" }))
      .toContain("varsayılan");
  });

  it("konum kaynağı reddedildiyse ÇERÇEVE iddiası yazmaz, sebebi yazar", () => {
    // Hiç nokta haritaya girmemişken "Çerçeve 4.0 × 3.0 m" demek çizilmiş bir
    // harita varmış gibi okunurdu (ölçüldü: çift yerçekimi, salınım 14,57 m).
    const reason = "konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %4,1 ≤ %20 · salınım 14,57 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil";
    expect(liveFrameNoteText({ widthM: 4, lengthM: 3, source: "hybrid", positionNote: reason }))
      .toBe(reason);
    // Sebep yoksa çerçeve satırı aynen kalır (ikinci bir varsayılan yazılmaz).
    expect(liveFrameNoteText({ widthM: 4, lengthM: 3, source: "hybrid", positionNote: "  " }))
      .toContain("Çerçeve 4.0 × 3.0 m");
  });

  it("sabit yön bu haritada tutturamadıysa sebebini ÖLÇÜLEN dolulukla yazar", () => {
    const dropped = liveFrameNoteText({
      widthM: 40.1,
      lengthM: 8.1,
      source: "recording",
      liveWidthM: 20,
      liveLengthM: 10,
      pinSkipped: { fill: { width: 0.89, height: 0.251 }, targetFill: 0.75 },
    });
    expect(dropped).toContain("kayıttan (canlı tercih 20.0 × 10.0 m)");
    // Ölçü TEK sözcükle nitelenir (dikey), değişen şeyin HARİTA YÖNÜ olduğu
    // yazılır; "dikey doluluk / en dolu bakış seçildi" gibi uzun açıklama yok.
    expect(dropped).toContain("harita yönü değişti (dikey %25 < hedef %75)");
    expect(dropped).not.toContain("dikey doluluk");
    // Doluluk ölçülemediyse sayı UYDURULMAZ, ölçülemediği söylenir.
    expect(liveFrameNoteText({
      widthM: 12, lengthM: 14, source: "hybrid", pinSkipped: { fill: null, targetFill: 0.75 },
    })).toContain("harita yönü değişti (doluluk ölçülemedi)");
    // Sabit tuttuysa/uğraşmadıysa satır bu eki YAZMAZ.
    expect(liveFrameNoteText({
      widthM: 12, lengthM: 14, source: "measured", measuredWidthM: 12, measuredLengthM: 14,
    })).not.toContain("harita yönü değişti");
  });

  it("hedef doluluk hiçbir adayda tutmadıysa en dolu ölçümü yazar", () => {
    const line = liveFrameNoteText({
      widthM: 12.4,
      lengthM: 14.7,
      source: "measured",
      measuredWidthM: 12.4,
      measuredLengthM: 14.7,
      fillShort: { fill: { width: 0.7, height: 0.451 }, targetFill: 0.75 },
    });
    // Hedef BİR kez yazılır: "hedef %75 altı (dikey %45)".
    expect(line).toContain("hedef %75 altı (dikey %45)");
    // Sabitin düşmesi ile hedefin tutmaması BAĞIMSIZ ölçümler: ikisi de yazılır.
    const both = liveFrameNoteText({
      widthM: 12.4,
      lengthM: 14.7,
      source: "recording",
      liveWidthM: 6,
      liveLengthM: 8,
      pinSkipped: { fill: { width: 0.89, height: 0.322 }, targetFill: 0.75 },
      fillShort: { fill: { width: 0.7, height: 0.451 }, targetFill: 0.75 },
    });
    // İki yüzde yan yana: hangisi sabit denemesi, hangisi seçilen yön etiketli.
    expect(both).toContain("harita yönü değişti, hedef %75 altı (dikey sabit %32 · seçilen %45)");
    // Etiketler sayıya bağlı kalır: ölçülemeyen taraf "ölçülemedi" der, sayı uydurulmaz.
    expect(liveFrameNoteText({
      widthM: 12, lengthM: 14, pinSkipped: { fill: null, targetFill: 0.75 }, fillShort: { fill: { height: 0.451 }, targetFill: 0.75 },
    })).toContain("(dikey sabit ölçülemedi · seçilen %45)");
    expect(liveFrameNoteText({
      widthM: 12, lengthM: 14, pinSkipped: { fill: { height: 0.322 }, targetFill: 0.75 }, fillShort: { fill: null, targetFill: 0.75 },
    })).toContain("(dikey sabit %32 · seçilen ölçülemedi)");
    // TEK teşhis eki (iki sebep, iki etiket): ayrı cümle eklenmiyor ve satır
    // bütçesi korunuyor (gerçek panelde en fazla iki satır).
    expect(both.match(/harita yönü/g)).toHaveLength(1);
    expect(both.match(/hedef %75/g)).toHaveLength(1);
    expect(both.match(/altı/g)).toHaveLength(1);
    // Ek kısa kalmalı (satır bütçesi): temel çerçeve metni uzasa da teşhis ~80.
    expect(both.slice(both.indexOf(" · harita yönü")).length).toBeLessThanOrEqual(80);
    // Doluluk okunamazsa sayı UYDURULMAZ.
    expect(liveFrameNoteText({ widthM: 12, lengthM: 14, fillShort: { fill: null, targetFill: 0.75 } }))
      .toContain("hedef %75 altı (dikey ölçülemedi)");
    // Hedef tuttuysa/uğraşmadıysa satır bu eki YAZMAZ.
    expect(liveFrameNoteText({ widthM: 12, lengthM: 14 })).not.toContain("hedef %75 altı");
  });

  it("satır dar panelde İKİ satıra sığar (en uzun yol 129 karakteri geçmez)", () => {
    // ÖLÇÜLDÜ (0.4.405, gerçek DOM, gerçek kayıt): `#live-frame-note` 0.58rem
    // yazıyla 300 px pencerede (panel 262 px) 218 px'e iniyor. Düzeltmeden önce
    // 171 karakter ÜÇ satır oluyordu; 129 karakter (en uzun yol: kayıt + iki
    // teşhis eki) bu genişlikte İKİ satırda kalıyor. SINIR: satır kırılması
    // karakter sayısıyla birebir değil — 129 karakterlik bir yol iki satıra
    // sığarken 128 karakterlik başka bir yol (uzun öbek) üçe bölünmüştü. Bu
    // test bütçeyi kilitler, GERÇEK satır sayısı canlı DOM'da ölçülür
    // (AGENTS.md CANLI 3D notu).
    const worst = {
      pinSkipped: { fill: { height: 0.322 }, targetFill: 0.75 },
      fillShort: { fill: { height: 0.451 }, targetFill: 0.75 },
    };
    const lines = {
      hybrid: liveFrameNoteText({ widthM: 30, lengthM: 22, source: "hybrid", ...worst }),
      fallback: liveFrameNoteText({ widthM: 30, lengthM: 22, source: "fallback", ...worst }),
      measured: liveFrameNoteText({
        widthM: 12.4, lengthM: 14.7, source: "measured", measuredWidthM: 12.4, measuredLengthM: 14.7, ...worst,
      }),
      recording: liveFrameNoteText({
        widthM: 12.4, lengthM: 14.7, source: "recording", liveWidthM: 6, liveLengthM: 8, ...worst,
      }),
    };
    for (const [source, line] of Object.entries(lines)) {
      expect(line.length, source).toBeLessThanOrEqual(129);
    }
    // İki taraf da ölçülemediyse tek sözcük yazılır (bilgi kaybı yok, satır kısalır).
    const none = liveFrameNoteText({
      widthM: 12, lengthM: 14, pinSkipped: { fill: null, targetFill: 0.75 }, fillShort: { fill: null, targetFill: 0.75 },
    });
    expect(none).toContain("(dikey ölçülemedi)");
    expect(none.length).toBeLessThan(lines.recording.length);
  });

  it("çerçeve okunamazsa yüzey sözü vermez", () => {
    expect(liveFrameNoteText({})).toBe("Çerçeve okunamadı — canlı yüzey kurulamaz");
    expect(liveFrameNoteText({ widthM: 0, lengthM: 30 })).toContain("okunamadı");
  });

  it("bağlantı satırı taşımayı yazar, bağlı değilken yönlendirir", () => {
    expect(liveLinkText({ connected: false })).toContain("CİHAZ BAĞLANTISI");
    // Kopmada otomatik deneme sürüyorsa satır bunu söyler (sessiz bekleme yok).
    expect(liveLinkText({ connected: false }, { clause: "yeniden bağlanılıyor · deneme 1 · 1.5 sn sonra" }))
      .toContain("yeniden bağlanılıyor");
    expect(liveLinkText({ connected: true, transport: "serial", port: "COM5", baud: 38400, messageCount: 12 }))
      .toBe("Bağlı: seri COM5 · 38400 · 12 paket");
    expect(liveLinkText({ connected: true, transport: "ble", deviceName: "VOTEX-1" }))
      .toBe("Bağlı: BLE VOTEX-1");
  });

  it("sağlık ölçümünü AYNI bağlantı satırına ekler (ikinci hız hesabı yok)", () => {
    const status = { connected: true, transport: "ble", deviceName: "VOTEX-1", messageCount: 12 };
    expect(liveLinkText(status, { clause: "4 paket/sn · son veri 200 ms önce" }))
      .toBe("Bağlı: BLE VOTEX-1 · 12 paket · 4 paket/sn · son veri 200 ms önce");
    // Sessizlik uyarısı da aynı satırda, sayı ölçümden.
    expect(liveLinkText(status, { clause: "⚠ 6.2 sn veri yok — cihaz sessiz" }))
      .toContain("⚠ 6.2 sn veri yok — cihaz sessiz");
    // Sağlık yoksa satır bugünkü gibi kalır.
    expect(liveLinkText(status, null)).toBe("Bağlı: BLE VOTEX-1 · 12 paket");
  });

  it("mod notu sahneye hangi kaynağın yazdığını söyler", () => {
    expect(replayModeNoteText(LIVE_MODE_REPLAY)).toContain("canlı akış sahneye yazılmaz");
    expect(replayModeNoteText(LIVE_MODE_LIVE)).toContain("cihaz akışı sahneye yazılır");
  });
});

describe("pointsFromRecordingBase64", () => {
  const recording = (rows) => b64(JSON.stringify({
    scan: {
      columns: ["time", "x", "y", "z", "x_coords", "y_coords"],
      data: rows,
    },
  }));

  it("kaydı canlı akışla AYNI zincirden noktalara çevirir", () => {
    const out = pointsFromRecordingBase64(recording([
      [0, 3, 4, 0, 1.5, 2.5],
      [1, 0, 0, 5, 4, 2],
    ]));
    expect(out.points).toEqual([
      { x: 1.5, y: 2.5, z: null, magnetic: 5, mag: [3, 4, 0], acc: null },
      { x: 4, y: 2, z: null, magnetic: 5, mag: [0, 0, 5], acc: null },
    ]);
    expect(out.messageCount).toBe(1);
  });

  it("kayıt künyesindeki çıpa + menzil mutlak konumu üretir (metadata yolu)", () => {
    const anchors = [
      { id: "A", x: -2, y: 0 },
      { id: "B", x: 2, y: 0 },
      { id: "C", x: 0, y: 3 },
    ];
    const measurements = [
      { anchorId: "A", distanceM: Math.hypot(0 - -2, 1 - 0) },
      { anchorId: "B", distanceM: Math.hypot(0 - 2, 1 - 0) },
      { anchorId: "C", distanceM: Math.hypot(0 - 0, 1 - 3) },
    ];
    const out = pointsFromRecordingBase64(recording([[0, 0, 0, 0, 0, 0]]), {
      anchors,
      measurements,
    });
    expect(out.magneticTrack?.ok).toBe(true);
    expect(out.magneticTrack.mode).toBe("anchor-trilateration");
    expect(out.magneticTrack.position.x).toBeCloseTo(0, 2);
    expect(out.magneticTrack.position.y).toBeCloseTo(1, 2);
    expect(out.magneticTrack.signals.bleAnchor).toBe(true);
  });

  it("boş/eksik girdi nokta uydurmaz", () => {
    expect(pointsFromRecordingBase64("").points).toEqual([]);
    expect(pointsFromRecordingBase64(null).points).toEqual([]);
    expect(pointsFromRecordingBase64(b64("bu json degil")).points).toEqual([]);
    expect(pointsFromRecordingBase64("").deviceAxes).toEqual({ lidar: [], scan: [] });
  });

  it("konum sütunu yoksa boş dizi (ızgara uydurulmaz)", () => {
    const out = pointsFromRecordingBase64(b64(JSON.stringify({
      scan: { columns: ["x", "y", "z"], data: [[1, 2, 3]] },
    })));
    expect(out.points).toEqual([]);
    expect(out.columns).toEqual(["x", "y", "z"]);
  });

  it("alan eşlemesi verilirse sütunları kanonik ada çevirir", () => {
    const raw = b64(JSON.stringify({
      scan: {
        columns: ["t", "bx", "by", "bz", "px", "py"],
        data: [[0, 3, 4, 0, 1.5, 2.5]],
      },
    }));
    const roles = { x_pos: "px", y_pos: "py", bx: "bx", by: "by", bz: "bz" };
    const out = pointsFromRecordingBase64(raw, { fieldRoles: roles });
    expect(out.points).toEqual([{ x: 1.5, y: 2.5, z: null, magnetic: 5, mag: [3, 4, 0], acc: null }]);
    expect(out.rolesApplied).toBe(true);
    // Eşlemesiz aynı dosya okunamaz: yanlış sütundan nokta üretilmez.
    const bare = pointsFromRecordingBase64(raw);
    expect(bare.points).toEqual([]);
    expect(bare.rolesApplied).toBe(false);
  });

  it("başlıksız CSV kaydı eşlemesiz çözülemez, eşlemeyle çözülür (gerçek kayıt biçimi)", () => {
    // Cihazın diske yazdığı biçim: `10,811,772,…\r\n` (12 alan, başlık YOK).
    const raw = b64("10,811,772,40,-171,-193,-129,-145,-83,-954,0,163\r\n" +
      "26,731,745,-26,-313,-303,-129,-145,-83,-968,0,161\r\n");
    const bare = pointsFromRecordingBase64(raw);
    expect(bare.messageCount).toBe(2);
    expect(bare.columns).toHaveLength(12);
    expect(bare.columns[0]).toBe("#1");
    expect(bare.points).toEqual([]);

    const roles = { x_pos: "#2", y_pos: "#3", bx: "#4", by: "#5", bz: "#8" };
    const out = pointsFromRecordingBase64(raw, { fieldRoles: roles });
    expect(out.rolesApplied).toBe(true);
    expect(out.points).toHaveLength(2);
    // Nokta artık manyetik ÜÇLÜYÜ de taşır (baş ölçümünün girdisi).
    expect(out.points[0]).toEqual({
      x: 811,
      y: 772,
      z: null,
      magnetic: Math.hypot(40, -171, -145),
      mag: [40, -171, -145],
      acc: null,
    });
  });
});

describe("oynatma: konum çifti eğim çıkarsa nokta üretilmez", () => {
  it("dönen çift (gerçek #2/#3) reddedilir, sebep künyeye gider", () => {
    // 60 satır: |çift| sabit 1 035 sayaç birimi, bileşenler yay çiziyor —
    // arşivdeki 10 kaydın davranışı (cm → 10,35 m yarıçap).
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      const rad = (2 * Math.PI * i) / 60;
      const x = Math.round(1035 * Math.cos(rad));
      const y = Math.round(1035 * Math.sin(rad));
      rows.push(`1,${x},${y},0,40,-171,-129,-145,-83,-954,0,163`);
    }
    const out = pointsFromRecordingBase64(b64(`${rows.join("\r\n")}\r\n`), {
      fieldRoles: { x_pos: "#2", y_pos: "#3", bx: "#4", by: "#5", bz: "#8" },
      unit: "cm",
    });
    expect(out.points).toEqual([]);
    expect(out.positionNote).toContain("konum yok — ");
    expect(out.positionNote).toContain("eğim");
    // Veri YOK SAYILMAZ: ölçülen |B| seri olarak taşınır (konum uydurulmadan).
    // Manyetik kolonlar #4/#5/#8 → satırdaki 0, 40, -145; |B| tek formülden.
    expect(out.series?.ok).toBe(true);
    expect(out.series.count).toBe(60);
    expect(out.series.samples[0].value).toBeCloseTo(Math.hypot(0, 40, -145), 6);
    // Tek çekim özeti AYNI dalda kurulur: 60 ölçüm + tutuş açıları.
    expect(out.shot).not.toBeNull();
    expect(out.shot.count).toBe(60);
    expect(out.series.note).toContain("|B| tek hat");
    expect(out.series.note).toContain("ölçüm sırası");
    // KONUM YOK ≠ RADAR YOK: aynı satırlardan tarama sırası ızgarası doğar
    // (derinlik motorunun girdisi); `points` alanı BOŞ kalır.
    expect(out.radarPoints).toHaveLength(60);
    expect(out.radarPoints.every((p) => Number.isFinite(p.magnetic))).toBe(true);
    // Künyede çıpa YOK: manyetik iz kullanıldığı ve NEDEN çıpaya geçilmediği
    // aynı sonuçta taşınır (künye `positionNote` bunu yazar).
    expect(out.magneticTrack?.anchorFallback?.reason).toContain("çıpa/menzil yok");
    // Kısa biçim DURUM SATIRIna gider (uzun cümle künyede durur) — ikisi de
    // aynı ölçümden (`positionSource`), uydurma yok.
    expect(out.positionShort).toContain("konum yok — çift eğim/yönelim");
    expect(out.positionShort.length).toBeLessThan(out.positionNote.length);
    // Aday havuz eksenleri AYNI çözümde taşınır: #10 (lidar) + #12 (sayaç).
    expect(out.deviceAxes.lidar).toHaveLength(60);
    expect(out.deviceAxes.lidar[0]).toBe(-954);
    expect(out.deviceAxes.scan).toEqual(new Array(60).fill(163));
  });

  it("gerçek yürüyüşte kapı açık kalır (aşırı eleme yok)", () => {
    // İKİ EKSEN de değişir: sabit `y` koordinat değildir (kapı `stuck` der).
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      rows.push(`${i + 1},${i * 20},${i * 5},0,40,-171,-129,-145,-83,-954,0,163`);
    }
    const out = pointsFromRecordingBase64(b64(`${rows.join("\r\n")}\r\n`), {
      fieldRoles: { x_pos: "#2", y_pos: "#3", bx: "#4", by: "#5", bz: "#8" },
      unit: "cm",
    });
    expect(out.points).toHaveLength(60);
    expect(out.positionNote).toBe("");
    // Kapı açıkken seri üretilmez: harita çizilir, tek hatta düşülmez.
    expect(out.series).toBeNull();
    // Kapı açıkken açılar konum yönüdür, tutuş değil: özet kurulmaz.
    expect(out.shot).toBeNull();
    // Kapı açıkken kısa sebep de YOK (durum satırı "okunamadı" demez, sayı yazar).
    expect(out.positionShort).toBe("");
  });

  it("kayıt künyesindeki alan ızgaraya geçer; örnek sayısı alanı büyütmez", () => {
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      rows.push(`1,${i * 20},${i * 5},0,40,-171,-129,-145,-83,-954,0,163`);
    }
    const options = {
      fieldRoles: { x_pos: "#2", y_pos: "#3", bx: "#4", by: "#5", bz: "#8" },
      unit: "cm",
      frame: { widthM: 24, lengthM: 15 },
    };
    const one = pointsFromRecordingBase64(b64(`${rows.join("\r\n")}\r\n`), options);
    const twice = pointsFromRecordingBase64(
      b64(`${[...rows, ...rows].join("\r\n")}\r\n`),
      options,
    );
    expect(one.areaSource).toBe("declared");
    expect(one.areaFrame).toMatchObject({ widthM: 24, lengthM: 15 });
    expect(twice.areaFrame).toMatchObject({ widthM: 24, lengthM: 15 });
    // Nokta sayısı iki katına çıktı, alan AYNI kaldı (karekök yolu kapalı).
    expect(twice.points.length).toBeGreaterThan(one.points.length);
    const xs = one.points.map((p) => p.x);
    const ys = one.points.map((p) => p.y);
    expect(Math.max(...xs)).toBeLessThanOrEqual(24);
    expect(Math.max(...ys)).toBeLessThanOrEqual(15);
  });
});

describe("replayRolesNote — oynatma çözümünün tek metni", () => {
  it("konum çifti eğim çıktıysa SEBEBİ yazar (\"nokta yok\" demez)", () => {
    const reason = "konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %4,1 ≤ %20 · salınım 14,57 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil";
    expect(replayRolesNote({ pointCount: 0, positionNote: reason })).toBe(reason);
    // Nokta varsa oynatma cümlesi kazanır (sebep yalnız reddedilen kaynakta).
    expect(replayRolesNote({ pointCount: 4, positionNote: reason })).toContain("kayıt yüklendi");
  });

  it("nokta varsa oynatma cümlesi; taşıma eşlemesi kullanıldıysa gerekçe eklenir", () => {
    expect(replayRolesNote({ pointCount: 4, resolution: { source: "recording" } })).toBe(
      "kayıt yüklendi — ▶ Oynat: noktalar kare kare sahneye akar (kamera kıpırdamaz)",
    );
    const out = replayRolesNote({
      pointCount: 4,
      resolution: { source: "transport", reason: "kayıtta cihaz adı yok — ble için tek kayıtlı eşleme (ble:PROTON) uygulandı" },
    });
    expect(out).toContain("kayıt yüklendi");
    expect(out).toContain("tek kayıtlı eşleme (ble:PROTON)");
  });

  it("eşleme uygulandı ama sütunlar tutmadı → hangi eşleme, kaç sütun", () => {
    const out = replayRolesNote({
      pointCount: 0,
      rolesApplied: false,
      columnCount: 12,
      resolution: { source: "transport", key: "ble:PROTON" },
    });
    expect(out).toContain("eşleme (ble:PROTON) kaydın sütunlarıyla eşleşmedi");
    expect(out).toContain("kayıt 12 sütun (#1…#12)");
    expect(out).toContain("ölçüm noktası yok");
  });

  it("eşleme hiç yoksa sebebi yazılır (sessiz boş ekran yok)", () => {
    const out = replayRolesNote({
      pointCount: 0,
      resolution: { source: "none", reason: "kayıtta alan eşlemesi yok — ble için kayıtlı eşleme bulunamadı" },
    });
    expect(out).toBe("kayıtta alan eşlemesi yok — ble için kayıtlı eşleme bulunamadı · ölçüm noktası yok");
    expect(replayRolesNote({})).toContain("çözülebilen ölçüm noktası yok");
  });
});

describe("oynatma hızı", () => {
  it("aralık = 120 ms ÷ çarpan; bilinmeyen çarpan 1× sayılır", () => {
    expect(playbackIntervalMs(1)).toBe(120);
    expect(playbackIntervalMs(2)).toBe(60);
    expect(playbackIntervalMs(4)).toBe(30);
    expect(playbackIntervalMs(0.5)).toBe(240);
    // Geçersiz/okunamayan değer uydurma hız üretmez: 1×.
    expect(playbackIntervalMs(0)).toBe(120);
    expect(playbackIntervalMs("abc")).toBe(120);
    expect(playbackIntervalMs(undefined)).toBe(120);
    // YAVAŞ ÇEKİM gerçek çarpanıyla koşar: 0,25× = 480 ms, en yavaş çubuk
    // değeri 0,1× = 1200 ms (kırpılmış "0,25× ama 0,3× gibi akıyor" yok).
    expect(playbackIntervalMs(0.25)).toBe(480);
    expect(playbackIntervalMs(PLAYBACK_SPEED_MIN)).toBe(1200);
    expect(playbackIntervalMs(0.3)).toBe(400);
    // Üst sınır yine var: çubuk dışı absürt yavaş girdi donuk ekrana dönmez.
    expect(playbackIntervalMs(0.05)).toBe(1200);
  });

  it("çubuk değeri TEK normalizasyondan geçer: 0,1 … 4 aralığı, 0,1 adımı", () => {
    expect(normalisePlaybackSpeed(1)).toBe(1);
    expect(normalisePlaybackSpeed("0.3")).toBe(0.3);
    expect(normalisePlaybackSpeed(1.7000000000000002)).toBe(1.7);
    expect(normalisePlaybackSpeed(0.04)).toBe(PLAYBACK_SPEED_MIN);
    expect(normalisePlaybackSpeed(99)).toBe(PLAYBACK_SPEED_MAX);
    // Okunamayan/0 değer uydurma hız üretmez: verilen yedek (yoksa 1×).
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

  it("paneldeki hız ÇUBUĞU aralığı JS sabitleriyle birebir (ikinci aralık yok)", () => {
    const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
    const input = html.match(/<input[^>]*id="live-replay-speed"[^>]*>/);
    expect(input).not.toBeNull();
    const attr = (name) => Number(input[0].match(new RegExp(`${name}="([^"]+)"`))?.[1]);
    expect(input[0]).toContain("type=\"range\"");
    expect(attr("min")).toBe(PLAYBACK_SPEED_MIN);
    expect(attr("max")).toBe(PLAYBACK_SPEED_MAX);
    expect(attr("step")).toBe(PLAYBACK_SPEED_STEP);
    expect(attr("value")).toBe(1);
    // Okunan değer aynı satırda yazılır (ikinci biçim yok).
    expect(html).toContain('id="live-replay-speed-value"');
    // Kare kare ilerleme düğmeleri panelde durur.
    expect(html).toContain('id="btn-live-replay-prev"');
    expect(html).toContain('id="btn-live-replay-next"');
  });
});
