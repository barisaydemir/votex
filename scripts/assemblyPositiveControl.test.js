import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  POSITIVE_CONTROL_CANDIDATES,
  detectionTouchesRoom,
  roomMetricBox,
  runPositiveControl,
} from "./buildingAssemblyProbe.mjs";

/**
 * POZİTİF KONTROL (varsayılan `npm run test:js` içinde KOŞAR).
 *
 * Soru: gerçek kayıtlarda kapalı bileşen 0 çıkması VERİDEN mi, MONTAJ
 * YOLUNDAN mı? Cevap: gerçek bir kaydın hücrelerine aynı koordinat ölçeğinde
 * gerçek ölçülü dört duvarlı oda gömülür ve ÜRETİM zinciri koşar. Yol
 * sağlamsa tam 1 kapalı bileşen çıkmalı; bir duvarı açınca 0.
 *
 * ADAY SEÇİMİ: en yeni kayıt her zaman temiz zemin değildir — gerçek bir
 * şerit/metal oda penceresine değerse gömülen duvarlar onunla birleşir ve
 * oda (haklı olarak) kapanmaz. `runPositiveControl` en yeni kayıtlardan ilk
 * TEMİZ ARKA PLANLI olanı seçer; seçim yalnız arka plana bakar, kontrolün
 * sonucunu bilmez (bozuk montaj yolu gizlenemez).
 *
 * Kayıt klasörü yoksa ölçüm yapılamaz (CI): test açık gerekçeyle atlanır.
 */
const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const RECORD_DIR = process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings");
const HAS_RECORDS = fs.existsSync(RECORD_DIR)
  && fs.readdirSync(RECORD_DIR).some((name) => name.toLowerCase().endsWith(".bin"));

describe("montaj — pozitif/negatif kontrol (gerçek kayıt + gömülü oda)", () => {
  it("oda penceresine değen arka plan tespiti kaydı eler (kirlilik kuralı)", () => {
    const grid = { gridRes: 10, frame: { widthM: 10, lengthM: 10 } };
    const room = { gx0: 4, gx1: 6, gy0: 4, gy1: 6 };
    // Oda: 10 m çerçevede (hücre 1 m) 4..6 hücre → x/z −1…2 m.
    const box = roomMetricBox(grid, room);
    expect(box.xMin).toBeCloseTo(-1, 9);
    expect(box.xMax).toBeCloseTo(2, 9);
    expect(box.zMin).toBeCloseTo(-1, 9);
    expect(box.zMax).toBeCloseTo(2, 9);
    // Odanın içinde/kenarında ya da 1 hücre payıyla bitişik tespit: kirli.
    expect(detectionTouchesRoom({ x: 1.5, z: 1.5, widthM: 1, lengthM: 1 }, grid, room)).toBe(true);
    expect(detectionTouchesRoom({ x: -0.5, z: 1, widthM: 2, lengthM: 4 }, grid, room)).toBe(true);
    // Uzak tespit: temiz zemin.
    expect(detectionTouchesRoom({ x: -4.5, z: 0, widthM: 1, lengthM: 2 }, grid, room)).toBe(false);
    expect(detectionTouchesRoom({ x: 1, z: 8, widthM: 2, lengthM: 1 }, grid, room)).toBe(false);
    // Ölçüsü olmayan tespit kirlilik iddia etmez.
    expect(detectionTouchesRoom({ x: 1.5, z: 1.5 }, grid, room)).toBe(false);
    expect(POSITIVE_CONTROL_CANDIDATES).toBeGreaterThan(1);
  });

  it.skipIf(!HAS_RECORDS)("gömülü kapalı oda ÜRETİM yolunda tam 1 kapalı bileşen verir, açık halka 0 verir", { timeout: 120_000 }, () => {
    const result = runPositiveControl({ dir: RECORD_DIR });
    expect(result.error).toBeUndefined();
    expect(result.file).toBeTruthy();
    expect(result.room.metres).toBeGreaterThan(0);
    expect(result.positive.closed).toBe(1);
    expect(result.positive.rooms).toBe(1);
    expect(result.negative.closed).toBe(0);
    // Atlanan adaylar varsa gerekçeleri ARKA PLAN kirliliğini söyler (sessiz
    // atlama yok; hangi kayda bağlı olduğu sonuçtan okunur).
    expect(result.candidatesTried).toBe((result.skipped?.length || 0) + 1);
    for (const item of result.skipped || []) {
      expect(item.file).toBeTruthy();
      expect(item.reason === "nokta yok" || item.reason === "oda gömülemedi"
        || item.reason.startsWith("arka plan tespiti oda penceresine değiyor")).toBe(true);
    }
  });
});
