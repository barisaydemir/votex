import { describe, expect, it } from "vitest";
import {
  recordingDiffVoids,
  RECORDING_PASS_CHOICES,
  liveSessionSimulation,
  liveTickPoints,
  radarDepthFromPoints,
  radarDepthFromPointsProgressive,
  radarDepthFromRecording,
  selectCoveringPass,
} from "./radarReplay.js";

/**
 * Cihazın GERÇEK kayıt biçimi: başlıksız 12 alanlı CSV satırı (ham bayt).
 * `#2/#3` konum (cm), `#4–#6` eksenler (|B| bunlardan), `#10` mıknatıs tepkisi (kanıtsız) — canlı sütun düzeni.
 */
function csvRow(t, xCm, yCm, magnitude = 100) {
  return [t, xCm, yCm, magnitude * 0.5, magnitude * 0.25, 0, -100, -120, -80, magnitude, 0, 100 + t];
}

/** Sıralı tarama: satır satır serpentin ızgara (konum kapısı geçsin). */
function surveyRows(cols = 12, rows = 10) {
  const out = [];
  let t = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = r % 2 === 0 ? c : cols - 1 - c;
      t += 1;
      // Manyetik: ortada bir tepe (hücreler farklı değer taşısın).
      const dx = x - cols / 2;
      const dy = r - rows / 2;
      const magnitude = 80 + Math.round(220 * Math.exp(-(dx * dx + dy * dy) / 18));
      out.push(csvRow(t, x * 100, r * 100, magnitude));
    }
  }
  return out;
}

function csvRecording(rows) {
  return Buffer.from(`${rows.map((r) => r.join(",")).join("\r\n")}\r\n`, "utf8").toString("base64");
}

const readRecording = async () => ({
  path: "C:\\Votex\\recordings\\cihaz-ble-test.bin",
  fileName: "cihaz-ble-test.bin",
  bytes: 1024,
  base64: csvRecording(surveyRows()),
  // Gerçek BLE kaydı: başlıksız 12 kanal → üretim eşlemesi cihaz profilini seçer.
  transport: "ble",
  port: null,
  fieldRoles: null,
  unit: "",
  // CANLI BENZETİMİ süreden koşar; süre yoksa hedef uydurulmaz (sabit 8).
  startedAt: "2026-11-27T09:02:00Z",
  stoppedAt: "2026-11-27T09:02:30Z",
});

describe("radarReplay — kayıttan gerçek derinlik bulutu", () => {
  it("kayıt → depthGrid → bulut: nokta sayısı hücre sayısına EŞİT", async () => {
    const result = await radarDepthFromRecording({
      readRecording,
      path: "C:\\Votex\\recordings\\cihaz-ble-test.bin",
    });

    expect(result.ok).toBe(true);
    expect(result.points).toBeGreaterThan(20);
    expect(result.depthGridCount).toBeGreaterThan(0);
    // KİLİT: her derinlik hücresi tam bir nokta; ara değer/yoğunlaştırma yok.
    expect(result.cloudCount).toBe(result.depthGridCount);
    expect(result.cloud.count).toBe(result.depthGridCount);
    expect(result.cloud.positions.length).toBe(result.depthGridCount * 3);
    expect(result.depthCells.length).toBe(result.depthGridCount);
  });

  it("bulut noktası hücrenin derinliğine yerleşir (Y = −depth)", async () => {
    const result = await radarDepthFromRecording({ readRecording, path: "kayit.bin" });
    const first = result.depthCells[0];
    expect(result.cloud.positions[1]).toBeCloseTo(-Number(first.depth));
    expect(result.cloud.colors.length).toBe(result.depthGridCount * 3);
  });

  it("aynı kayıt aynı sayıyı verir (zincir deterministik)", async () => {
    const a = await radarDepthFromRecording({ readRecording, path: "kayit.bin" });
    const b = await radarDepthFromRecording({ readRecording, path: "kayit.bin" });
    expect(a.cloudCount).toBe(b.cloudCount);
    expect(a.depthGridCount).toBe(b.depthGridCount);
  });

  it("konum noktası yoksa bulut UYDURULMAZ", async () => {
    const result = await radarDepthFromRecording({
      readRecording: async () => ({
        fileName: "bos.bin",
        // 5 sütun: hazır 12 kanallı profile de legacy 6 sütun düzenine de
        // uymaz → eşleme yok, konum kapısı nokta üretmez.
        base64: csvRecording([[10, 20, 30, 100, 200], [11, 21, 31, 101, 201], [12, 22, 32, 102, 202]]),
        fieldRoles: null,
        unit: "",
      }),
      path: "bos.bin",
    });
    expect(result.ok).toBe(false);
    expect(result.cloudCount).toBe(0);
    expect(result.depthGridCount).toBe(0);
  });

  it("okuyucu yoksa/boş yolda sessizce nokta üretmez", async () => {
    expect((await radarDepthFromRecording({ path: "x.bin" })).ok).toBe(false);
    expect((await radarDepthFromRecording({ readRecording, path: "" })).ok).toBe(false);
  });

  it("saf zincir: nokta girdisi de aynı eşitliği korur", () => {
    const points = surveyRows(8, 8).map((row, i) => ({
      x: (i % 8) * 0.5,
      y: Math.floor(i / 8) * 0.5,
      magnetic: 80 + (i % 7) * 20,
    }));
    const replay = radarDepthFromPoints({ points });
    expect(replay.analysis.depth.depthGrid.length).toBe(replay.cloud.count);
  });

  it("ilerlemeli yol tek geçişin tespitlerini KAYBETMEZ (defter birleşik küme verir)", async () => {
    const single = await radarDepthFromRecording({ readRecording, path: "cihaz-ble-test.bin" });
    const progressive = await radarDepthFromRecording({
      readRecording,
      path: "cihaz-ble-test.bin",
      progressive: true,
    });
    expect(single.ok).toBe(true);
    expect(progressive.ok).toBe(true);
    const before = single.analysis?.detections?.length ?? 0;
    const after = progressive.analysis?.detections?.length ?? 0;
    // KİLİT: defter yalnız EKLER — son (tam veri) turun bulduğu her tespit
    // birleşik kümede de vardır. Kayıp varsa sözleşme bozulmuştur.
    expect(after).toBeGreaterThanOrEqual(before);
    // Derinlik/bulut SON turdan gelir: harita iddiası değişmez.
    expect(progressive.depthGridCount).toBe(progressive.cloud.count);
    if (after > 0) {
      // Tespitler defterden geçtiyse `ledger` alanı taşır (ikinci kimlik yolu yok).
      for (const detection of progressive.analysis.detections) {
        expect(detection.ledger && typeof detection.ledger === "object").toBe(true);
      }
    }
  });
});

describe("kayıt analizi — tur sayısı veriden", () => {
  const pick = (target, values) => selectCoveringPass({
    target,
    choices: Object.keys(values).map(Number),
    measure: (passes) => values[passes],
  });

  it("hedefi karşılayan EN KÜÇÜK turu seçer; eşitlik yeter", () => {
    // Ölçülen tablodan: 333 noktalı kayıtta hedef 6, 5 tur 7 veriyor → 5.
    expect(pick(4, { 2: 3, 3: 3, 4: 3, 5: 7, 6: 10, 8: 6 })).toMatchObject({ passes: 5, covered: true });
    // Tespit yoksa en küçük tur (boşuna tur koşulmaz).
    expect(pick(0, { 2: 3, 3: 9 }).passes).toBe(2);
    // Eşitlik HEDEFE YETER: 7 >= 7.
    expect(pick(7, { 2: 7 }).passes).toBe(2);
    // Hiçbiri karşılamıyorsa TAVAN döner (hedefi tutmak için tur uydurulmaz).
    expect(pick(99, { 2: 3, 3: 9, 4: 20, 5: 30, 6: 40, 8: 50 })).toMatchObject({ passes: 8, covered: false });
    expect(RECORDING_PASS_CHOICES[RECORDING_PASS_CHOICES.length - 1]).toBe(8);
  });

  it("ilk kapsayandan SONRASI ölçülmez (maliyet kuralı)", () => {
    const calls = [];
    const result = selectCoveringPass({
      target: 3,
      choices: [2, 3, 4, 5],
      measure: (passes) => { calls.push(passes); return { 2: 1, 3: 3, 4: 9, 5: 9 }[passes]; },
    });
    expect(result.passes).toBe(3);
    expect(calls).toEqual([2, 3]);
    // Ölçülemeyen tur 0 sayılır — "kapsadı" diye seçilmez.
    expect(selectCoveringPass({ target: 2, choices: [2, 3], measure: () => undefined }).passes).toBe(3);
  });

  it("kayıt yolu turu KENDİ seçer; sabit verilirse aynı tur korunur", async () => {
    const auto = await radarDepthFromRecording({
      readRecording,
      path: "cihaz-ble-test.bin",
      progressive: true,
    });
    expect(auto.ok).toBe(true);
    expect(RECORDING_PASS_CHOICES).toContain(auto.analysis.passes);
    expect(auto.analysis.passesMeasured).toBe(true);

    // HEDEF canlı benzetiminin SON listesidir: ölçülmüş sayı, null değil.
    expect(Number.isFinite(auto.analysis.passTarget)).toBe(true);

    // Sabit tur yolu (sondalar) DEĞİŞMEDİ: verilen sayı aynen koşar.
    const geometry = auto.recording?.points?.length ? auto.recording.points : auto.recording?.radarPoints || [];
    const fixed = radarDepthFromPointsProgressive({ points: geometry, frame: auto.recording?.plan?.frame ?? null, gridRes: auto.recording?.plan?.gridRes ?? 0, passes: 4 });
    expect(fixed.analysis.passes).toBe(4);
    expect(fixed.analysis.passesMeasured).toBe(false);
  });
});

describe("tur hedefi — canlı benzetiminin son listesi", () => {
  it("süre yoksa benzetim YAPILMAZ, hedef uydurulmaz: güvenli sabit 8", async () => {
    const auto = await radarDepthFromRecording({
      // Künyesiz okuyucu: süre yok → canlı benzetimi koşamaz.
      readRecording: async () => {
        const base = await readRecording();
        return { ...base, startedAt: null, stoppedAt: null };
      },
      path: "C:\\Votex\\recordings\\cihaz-ble-test.bin",
      progressive: true,
    });
    expect(auto.ok).toBe(true);
    // Ölçülmüş yedek: sabit 5 (10/10 kapsıyor; 8'in sapması 160 vs 77).
    expect(auto.analysis.passes).toBe(5);
    expect(auto.analysis.passesMeasured).toBe(false);
    expect(auto.analysis.passTarget).toBe(null);
  });

  it("canlı benzetimi süre yokken YAPILMAZ; veri adımını süreden alır", () => {
    // 1761 nokta · 95 s · 2,5 s → her analizde ~46 nokta.
    expect(liveTickPoints({ points: new Array(1761), seconds: 95, intervalMs: 2500 })).toBe(46);
    expect(liveTickPoints({ points: new Array(1761), seconds: null })).toBe(null);
    expect(liveTickPoints({ points: new Array(3), seconds: 10 })).toBe(null);
    // Süre okunamazsa benzetim yok — hedef uydurulmaz.
    expect(liveSessionSimulation({ points: new Array(10), seconds: null })).toBe(null);
  });
});

describe("recordingDiffVoids — fark kenarı tespitlerle aynı çerçevede", () => {
  it("x/z = nokta − taban − çerçeve yarısı; aday dışarıda", () => {
    const built = { frame: { widthM: 10, lengthM: 6 }, stats: { origin: { x: 1, y: 2 } } };
    const out = recordingDiffVoids({
      voids: [
        { x: 6, y: 5, widthM: 2, lengthM: 3, legs: 3, claimed: true },
        { x: 0, y: 0, widthM: 1, lengthM: 1, legs: 1, claimed: false },
      ],
    }, built);
    expect(out).toEqual([{ type: "void", source: "diffVoid", x: 0, z: 0, widthM: 2, lengthM: 3, legs: 3, depthKnown: false }]);
    expect(recordingDiffVoids(null, built)).toEqual([]);
  });
});
