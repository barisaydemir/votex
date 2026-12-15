import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { runPositiveControl } from "./buildingAssemblyProbe.mjs";

/**
 * POZİTİF KONTROL (varsayılan `npm run test:js` içinde KOŞAR).
 *
 * Soru: gerçek kayıtlarda kapalı bileşen 0 çıkması VERİDEN mi, MONTAJ
 * YOLUNDAN mı? Cevap: gerçek bir kaydın hücrelerine aynı koordinat ölçeğinde
 * gerçek ölçülü dört duvarlı oda gömülür ve ÜRETİM zinciri koşar. Yol
 * sağlamsa tam 1 kapalı bileşen çıkmalı; bir duvarı açınca 0.
 *
 * Kayıt klasörü yoksa ölçüm yapılamaz (CI): test açık gerekçeyle atlanır.
 */
const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const RECORD_DIR = process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings");
const HAS_RECORDS = fs.existsSync(RECORD_DIR)
  && fs.readdirSync(RECORD_DIR).some((name) => name.toLowerCase().endsWith(".bin"));

describe("montaj — pozitif/negatif kontrol (gerçek kayıt + gömülü oda)", () => {
  // Kayıt klasörü yoksa test GÖRÜNÜR biçimde atlanır (sessiz `return` yok).
  it.skipIf(!HAS_RECORDS)("gömülü kapalı oda ÜRETİM yolunda tam 1 kapalı bileşen verir, açık halka 0 verir", { timeout: 120_000 }, () => {
    const result = runPositiveControl({ dir: RECORD_DIR });
    expect(result.error).toBeUndefined();
    expect(result.room.metres).toBeGreaterThan(0);
    expect(result.positive.closed).toBe(1);
    expect(result.positive.rooms).toBe(1);
    expect(result.negative.closed).toBe(0);
  });
});
