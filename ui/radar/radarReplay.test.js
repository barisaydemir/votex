import { describe, expect, it } from "vitest";
import { radarDepthFromPoints, radarDepthFromRecording } from "./radarReplay.js";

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
});
