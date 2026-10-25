import { describe, expect, it } from "vitest";
import {
  characteristicCount,
  notifyChannels,
  notifyGapNote,
  serviceInventoryLines,
  serviceInventorySummary,
} from "./linkServices.js";

/**
 * Cihaz servis envanteri (saf biçim).
 *
 * Saha: bağlanma ve servis tamam, bildirim 0 ms'de düştü — bu liste cihazın
 * NE sunduğunu gösterir. Kural: yalnız ÖLÇÜLEN satırlar yazılır, kanal/yetkek
 * uydurulmaz.
 */
const sample = [
  {
    uuid: "0000180a-0000-1000-8000-00805f9b34fb",
    primary: true,
    characteristics: [
      { uuid: "00002a29-0000-1000-8000-00805f9b34fb", properties: ["read"], notify: false },
      { uuid: "00002a24-0000-1000-8000-00805f9b34fb", properties: [], notify: false },
    ],
  },
  {
    uuid: "0000ffe0-0000-1000-8000-00805f9b34fb",
    primary: false,
    characteristics: [
      { uuid: "0000ffe1-0000-1000-8000-00805f9b34fb", properties: ["read", "write", "notify"], notify: true },
    ],
  },
];

describe("servis envanteri — sayılar", () => {
  it("servis·karakteristik·bildiren sayısı ÖLÇÜLENDEN gelir", () => {
    expect(characteristicCount(sample)).toBe(3);
    expect(notifyChannels(sample)).toEqual([
      { service: "0000ffe0-0000-1000-8000-00805f9b34fb", uuid: "0000ffe1-0000-1000-8000-00805f9b34fb" },
    ]);
    expect(serviceInventorySummary(sample)).toBe("2 servis · 3 karakteristik · 1 bildiren");
  });

  it("boş envanter sayı uydurmaz", () => {
    expect(serviceInventorySummary([])).toBe("servis listesi yok");
    expect(serviceInventoryLines([])).toEqual([]);
    expect(notifyChannels(null)).toEqual([]);
    expect(characteristicCount(undefined)).toBe(0);
  });
});

describe("servis envanteri — satırlar", () => {
  it("her karakteristik tek satır: servis → karakteristik · yetenekler", () => {
    // Sıra GİRDİDEN gelir (Rust UUID'ye göre sıralar): panel/biçim ikinci bir
    // sıralama kuralı yazmaz.
    expect(serviceInventoryLines(sample)).toEqual([
      "• 0000180a-0000-1000-8000-00805f9b34fb (birincil) → 00002a29-0000-1000-8000-00805f9b34fb · read",
      "• 0000180a-0000-1000-8000-00805f9b34fb (birincil) → 00002a24-0000-1000-8000-00805f9b34fb · yetenek okunamadı",
      "• 0000ffe0-0000-1000-8000-00805f9b34fb → ⤴ 0000ffe1-0000-1000-8000-00805f9b34fb · read, write, notify",
    ]);
  });

  it("karakteristiği olmayan servis yazılır, uydurma kanal eklenmez", () => {
    const lines = serviceInventoryLines([
      { uuid: "svc-a", primary: false, characteristics: [] },
    ]);
    expect(lines).toEqual(["• svc-a → karakteristik yok"]);
  });

  it("bozuk girdi satır üretmez", () => {
    expect(serviceInventoryLines([null, 3, "x", { uuid: "s1", characteristics: [null, {}] }])).toEqual([
      "• s1 → ? · yetenek okunamadı",
    ]);
  });
});

describe("servis envanteri — bildiren kanal yokluğu", () => {
  it("bildiren kanal yoksa yol gösterir (tahmin değil ölçülen yokluk)", () => {
    const noNotify = [{ uuid: "s1", primary: true, characteristics: [{ uuid: "c1", properties: ["read"], notify: false }] }];
    expect(notifyGapNote(noNotify)).toContain("bildiren kanal yok");
    expect(notifyGapNote(noNotify)).toContain("write");
  });

  it("bildiren kanal varsa not yazılmaz", () => {
    expect(notifyGapNote(sample)).toBe("");
    expect(notifyGapNote([])).toBe("");
  });
});
