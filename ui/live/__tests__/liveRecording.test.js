import { describe, it, expect } from "vitest";
import {
  RECORDING_FALLBACK_FRAME_M,
  createRecording,
  planRecording,
  recordingAxesSlice,
  recordingHasPlayable,
  recordingMode,
  recordingPlayed,
  recordingSeriesSlice,
  recordingSlice,
  recordingRadarSlice,
  recordingMagneticAt,
} from "../liveRecording.js";
import { magSeries } from "../liveSeries.js";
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

  it("kayıtlı operatör çerçevesi YOKSA çerçeve kaydın ölçülen sınırına oturur", () => {
    // 12,29 × 14,57 m'lik kayıt: 30 m varsayılanı haritayı küçük bırakıyordu
    // (ölçüldü: 836 hücre → 314). Taban artık kaydın kendi sınırı.
    const plan = planRecording({ points: wide });
    expect(plan.basis).toBe("recording");
    expect(plan.liveFrame).toBeNull();
    expect(plan.frame.widthM).toBeGreaterThanOrEqual(12.29);
    expect(plan.frame.lengthM).toBeGreaterThanOrEqual(14.57);
    expect(plan.frame.widthM).toBeLessThan(13);
    expect(plan.frame.lengthM).toBeLessThan(15);
    expect(plan.frameNote).toContain("çerçeve kaydın ölçüsünden kuruldu");
    expect(plan.frameNote).toContain("kayıtlı canlı tercih yok");
    expect(plan.frameNote).not.toContain("canlı tercih 30");
    // Kayıt varsayılandan büyükse çerçeve yine kaydı kapsar.
    const huge = pts([[0, 0], [40, 44]]);
    const grown = planRecording({ points: huge });
    expect(grown.frame.widthM).toBeGreaterThanOrEqual(40);
    expect(grown.frame.lengthM).toBeGreaterThanOrEqual(44);
    expect(grown.basis).toBe("recording");
    // Tek nokta: pencere en küçük kenara oturur (uydurma ölçü yok).
    const single = planRecording({ points: pts([[2, 3]]) });
    expect(single.frame.widthM).toBe(1);
    expect(single.frame.lengthM).toBe(1);
  });

  it("sınır okunamazsa (nokta yok) varsayılan kenara düşer", () => {
    const plan = planRecording({ points: [] });
    expect(plan.basis).toBe("fallback");
    expect(plan.liveFrame).toBeNull();
    expect(plan.frame.widthM).toBe(RECORDING_FALLBACK_FRAME_M);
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

  it("nokta yok ama seri varsa adımlar seriden kurulur (oynatma sayacı akar)", () => {
    const plan = planRecording({ points: [], seriesCount: 60 });
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.steps.at(-1)).toBe(60);
    // Çerçeve yine varsayılan (konum yok — uydurma sınır yok).
    expect(plan.basis).toBe("fallback");
  });
});

describe("konumsuz seri kaydı", () => {
  // Konum kapısı reddetti: nokta YOK, ölçülen |B| serisi VAR (60 ölçüm).
  const series = magSeries(Array.from({ length: 60 }, (_, i) => 100 + 10 * Math.sin(i)));
  const rec = () => createRecording({ path: "C:/kayit/egim.bin", points: [], series });

  it("seri varken kayıt oynatılabilir sayılır (nokta şartı yok)", () => {
    expect(series.ok).toBe(true);
    expect(recordingHasPlayable(rec())).toBe(true);
    expect(recordingHasPlayable(createRecording({ points: [] }))).toBe(false);
    expect(recordingHasPlayable(null)).toBe(false);
  });

  it("plan adımları serinin sayısında biter", () => {
    const r = rec();
    expect(r.plan.steps.length).toBeGreaterThan(0);
    expect(r.plan.steps.at(-1)).toBe(60);
  });

  it("seri dilimi o kareye kadardır, eksenler kaydın tamamından kalır", () => {
    const r = rec();
    r.playback.mode = LIVE_MODE_REPLAY;
    const slice = recordingSeriesSlice(r, 10);
    expect(slice.samples).toHaveLength(10);
    // Eksen SABİT: sayı ve uçlar kaydın tamamını taşır (karede kaymaz).
    expect(slice.count).toBe(60);
    expect(slice.min).toBe(series.min);
    expect(slice.max).toBe(series.max);
    // Son karede dilim kaydın kendisidir (kopya yok).
    expect(recordingSeriesSlice(r, 60)).toBe(series);
  });

  it("seri yoksa dilim yoktur", () => {
    expect(recordingSeriesSlice(createRecording({ points: [] }), 10)).toBeNull();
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
    // `speed`: oynatma çarpanı — yeni kayıt 1× ile açılır (kare aralığı panelde).
    expect(rec.playback).toEqual({ mode: LIVE_MODE_LIVE, index: 0, timer: null, speed: 1 });
  });

  it("tek çekim özeti kayıtta taşınır (kart buradan yazar)", () => {
    const shot = { count: 60, min: 1, mean: 300, max: 940, spreadDeg: 8.2 };
    const rec = createRecording({ path: "C:/x.bin", points: [], shot });
    expect(rec.shot).toBe(shot);
    expect(createRecording({ path: "C:/x.bin", points: [] }).shot).toBeNull();
  });

  it("aday havuz eksenleri kayıtta taşınır ve dilimlenir", () => {
    const axes = { lidar: [10, 20, 30], scan: [1, 2, 3] };
    const rec = createRecording({ path: "C:/x.bin", points: [], axes });
    expect(rec.axes).toEqual(axes);
    expect(createRecording({ path: "C:/x.bin", points: [] }).axes).toBeNull();
    // Oynatma dilimi o kareye kadar olan ölçümlerdir.
    expect(recordingAxesSlice(rec, 2)).toEqual({ lidar: [10, 20], scan: [1, 2] });
    expect(recordingAxesSlice(rec, 99)).toBe(rec.axes);
    expect(recordingAxesSlice(null)).toBeNull();
  });

  it("dosya yoksa yol parametresinden kurulur, çözüm künyesi boş kalır", () => {
    const rec = createRecording({ path: "C:/x.bin", points: [] });
    expect(rec.path).toBe("C:/x.bin");
    expect(rec.bytes).toBe(0);
    expect(rec.roles).toEqual({ applied: false, columnCount: 0 });
  });
});

/**
 * SEVİYELEME KAYDIN SAHİBİNDE: üç zaman dilimi, aynı konumlar, bloklar
 * 0 / +400 / +150 nT kaymış. Pencere = 30 → aynı hücre üç blokta da ölçülür.
 */
const drifted = (shifts = [0, 400, 150]) => {
  const points = [];
  for (const shift of shifts) {
    for (let i = 0; i < 160; i += 1) {
      const pos = i % 40;
      points.push({
        x: (pos % 8) * 0.6,
        y: Math.floor(pos / 8) * 0.6,
        magnetic: 250 + 40 * Math.sin(pos * 0.9) + shift,
      });
    }
  }
  return points;
};

describe("kaydın seviyelenmesi", () => {
  it("geçişleri ortak tabana oturtur: kayıt DÜZELTİLMİŞ noktaları taşır", () => {
    const points = drifted();
    const rec = createRecording({ points, liveFrame: { widthM: 5, lengthM: 5 } });
    expect(rec.leveling.applied).toBe(true);
    expect(rec.leveling.summary.gain).toBeGreaterThanOrEqual(0.3);
    expect(rec.points).toHaveLength(points.length);
    // Aynı hücrenin ilk ve son okuması artık yakın (ham veride 550 nT).
    const cells = new Map();
    rec.points.forEach((p) => {
      const key = `${Math.round(p.x * 100)}|${Math.round(p.y * 100)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(p.magnetic);
    });
    const spreads = [...cells.values()].map((list) => Math.max(...list) - Math.min(...list));
    const rawSpreads = (() => {
      const map = new Map();
      points.forEach((p) => {
        const key = `${Math.round(p.x * 100)}|${Math.round(p.y * 100)}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(p.magnetic);
      });
      return [...map.values()].map((list) => Math.max(...list) - Math.min(...list));
    })();
    expect(Math.max(...spreads)).toBeLessThan(Math.max(...rawSpreads) / 2);
    // Konumlar DEĞİŞMEZ (yalnız değer kayar).
    expect(rec.points.map((p) => `${p.x}|${p.y}`)).toEqual(points.map((p) => `${p.x}|${p.y}`));
  });

  it("kaymasız kayıtta noktalar bit-bit aynı kalır (sebep taşınır)", () => {
    // Küçük okuma gürültüsü var, geçiş kayması YOK: düzeltme kazandırmamalı.
    const points = drifted([0, 0, 0]).map((p, i) => ({ ...p, magnetic: p.magnetic + ((i % 3) - 1) }));
    const rec = createRecording({ points });
    expect(rec.leveling.applied).toBe(false);
    expect(rec.leveling.reason).toContain("kazandırmıyor");
    expect(rec.points).toBe(points);
  });

  it("oynatma dilimi seviyelenmiş listenin başıdır (her karede yeniden çözmez)", () => {
    const points = drifted();
    const rec = createRecording({ points });
    expect(rec.leveling.applied).toBe(true);
    const slice = recordingSlice(rec, 10);
    expect(slice).toHaveLength(10);
    expect(slice[0]).toBe(rec.points[0]);
    // Dilim, kaydın seviyelenmiş listesinden kesilir: ham listeden değil.
    expect(slice.map((p) => p.magnetic)).toEqual(rec.points.slice(0, 10).map((p) => p.magnetic));
    expect(slice[0].magnetic).not.toBe(points[0].magnetic);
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

  it("konum yoksa radar dilimi tarama ızgarasından gelir; oynatılabilir", () => {
    const radarPoints = [
      { x: 0, y: 0, magnetic: 10 },
      { x: 1, y: 0, magnetic: 20 },
      { x: 2, y: 0, magnetic: 30 },
    ];
    const r = createRecording({ points: [], radarPoints });
    expect(recordingHasPlayable(r)).toBe(true);
    expect(recordingSlice(r, 2)).toEqual([]);
    expect(recordingRadarSlice(r, 2)).toHaveLength(2);
    expect(r.plan.steps.length).toBeGreaterThan(0);
  });

  it("manyetik iz satır damgasıyla kesilir; ölçülmüş X/Y onu EZMEZ", () => {
    const magneticTrack = {
      ok: true,
      points: [
        { x: 0, y: 0, step: 0, row: 0, headingDeg: 30 },
        { x: 0.65, y: 0, step: 1, row: 10, headingDeg: 31 },
        { x: 1.3, y: 0, step: 2, row: 20, headingDeg: 32 },
      ],
      steps: 2,
      stepLengthM: 0.65,
      headingDeg: 32,
    };
    const r = createRecording({ points: [], radarPoints: [], magneticTrack });
    expect(recordingMagneticAt(r, 5).ok).toBe(false);
    const at20 = recordingMagneticAt(r, 20);
    expect(at20.ok).toBe(true);
    expect(at20.steps).toBe(2);
    expect(at20.pathM).toBeCloseTo(1.3);
    // Dilim belirsizliği TAM izin değeri değil: o karedeki adım/yolla büyür.
    const at10 = recordingMagneticAt(r, 10);
    expect(at10.uncertaintyM).toBeGreaterThan(0);
    expect(at20.uncertaintyM).toBeGreaterThan(at10.uncertaintyM);
    expect(at20.uncertaintyM).toBeLessThan(1);
    // Gerçek konum varsa manyetik iz devre dışı.
    const measured = createRecording({ points: pts([[0, 0]]), magneticTrack });
    expect(recordingMagneticAt(measured, 20)).toBeNull();
  });
});
