import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { preferenceFrame, resolveRecordCues } from "./recordCues.js";

/**
 * REGRESYON: kayıt künyesi iki yolda da (otomatik başlatma + panel düğmesi)
 * aynı çözüm alanlarını taşır.
 *
 * Ölçülen hata (06.12.2026): cihaza bağlanınca açılan BLE kayıtlarının
 * künyesinde `fieldRoles/unit/frame/mappingKey` null'du; oynatma eşlemeyi
 * ortamdan tahmin ediyordu. Bu test hem üreticinin doldurduğunu hem de iki
 * çağrı yolunun AYNI üreticiden geçtiğini kilitler.
 */
const FULL = Object.freeze({ x_pos: "#2", y_pos: "#3", bx: "#7", by: "#8", bz: "#9" });

afterEach(() => {
  delete globalThis.localStorage;
});

describe("kayıt künyesi — çözüm izleri", () => {
  it("bağlı cihazın kayıtlı profilinden eşleme · birim · anahtar doldurur", () => {
    const cues = resolveRecordCues({
      transport: "ble",
      port: "",
      deviceName: "PROTON",
      savedProfiles: { "ble:PROTON": { label: "PROTON", roles: FULL, unit: "mm" } },
    });
    expect(cues.mappingKey).toBe("ble:PROTON");
    expect(cues.unit).toBe("mm");
    expect(cues.fieldRoles).toEqual(FULL);
    expect(cues.frame).toBeNull();
  });

  it("metraj YALNIZ operatör tercihi varsa yazılır", () => {
    globalThis.localStorage = {
      getItem: () => JSON.stringify({ hybridFrame: { widthM: 11, lengthM: 6.3 } }),
    };
    const cues = resolveRecordCues({ transport: "ble", savedProfiles: {} });
    expect(cues.frame?.widthM).toBe(11);
    expect(cues.frame?.lengthM).toBe(6.3);
    expect(preferenceFrame()?.widthM).toBe(11);
  });

  it("profil yoksa alanlar null — uydurma çözüm yazılmaz", () => {
    const cues = resolveRecordCues({ transport: "ble", savedProfiles: {} });
    expect(cues.fieldRoles).toBeNull();
    expect(cues.unit).toBeNull();
    expect(cues.mappingKey).toBeNull();
  });

  it("cünye cihazı TANIMLIYORSA başka portun profili yazılmaz", () => {
    // Ölçülen hata (06.12.2026): COM3 kaydına `serial:COM4` profili geçmişti.
    const cues = resolveRecordCues({
      transport: "serial",
      port: "COM3",
      savedProfiles: { "serial:COM4": { label: "COM4", roles: FULL, unit: "m" } },
      savedRoles: { "serial:COM4": FULL },
    });
    expect(cues.mappingKey).toBeNull();
    expect(cues.fieldRoles).toBeNull();
  });

  it("otomatik yol ile panel yolu AYNI üreticiyi kullanır (yol ayrışması geri gelemez)", () => {
    const root = process.cwd();
    const device = fs.readFileSync(path.join(root, "ui/ui/deviceLink.js"), "utf8");
    const panel = fs.readFileSync(path.join(root, "ui/live/livePanel.js"), "utf8");
    // Otomatik başlatma boş künye gönderme yoluna GERİ DÖNMEZ. Geçirilen
    // `promptName` KÜNYE DEĞİLDİR — yalnız ad penceresi kapısı (yeniden
    // bağlanmada susar); çözüm alanları yine argümansız meta'dan tamamlanır.
    expect(device).toContain("await startSessionRecording({ promptName });");
    expect(device).not.toContain("startSessionRecording({})");
    // İki taraf da aynı üreticiden geçer.
    expect(device).toContain("resolveRecordCues({");
    expect(panel).toContain("return resolveRecordCues({");
    // Dört alan da Rust'a eksiksiz gider (eksik alan varsayılandan tamamlanır).
    for (const key of ["fieldRoles", "unit", "mappingKey", "frame"]) {
      expect(device).toContain(`${key}: meta.${key} ?? base.${key}`);
    }
  });
});
