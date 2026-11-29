import { describe, it, expect } from "vitest";
import { recentRecordingRows, recentRowFlag } from "./recordingRecent.js";

const library = {
  exists: true,
  recent: [
    {
      path: "C:\\r\\cihaz-ble-20261127-090522-464.bin",
      fileName: "cihaz-ble-20261127-090522-464.bin",
      bytes: 69993,
      modifiedMs: Date.UTC(2026, 10, 27, 6, 7, 1),
      complete: true,
      name: "  Kuzey tünel  ",
    },
    {
      path: "C:\\r\\cihaz-ble-20261127-084235-691.bin",
      fileName: "cihaz-ble-20261127-084235-691.bin",
      bytes: 0,
      modifiedMs: Date.UTC(2026, 10, 27, 5, 47, 3),
      complete: false,
      name: null,
    },
  ],
};

describe("son kayıtlar — ad analiz notundan, sıra Rust'tan", () => {
  it("ad varsa başlık ad, alt satırda dosya adı + tarih", () => {
    const [first] = recentRecordingRows(library);
    expect(first.title).toBe("Kuzey tünel");
    expect(first.name).toBe("Kuzey tünel");
    expect(first.detail.startsWith("cihaz-ble-20261127-090522-464.bin")).toBe(true);
    expect(first.detail).toContain("·");
    expect(first.empty).toBe(false);
  });

  it("ad yoksa başlık DOSYA ADI (ad uydurulmaz), alt satır yalnız tarih", () => {
    const rows = recentRecordingRows(library);
    expect(rows[1].title).toBe("cihaz-ble-20261127-084235-691.bin");
    expect(rows[1].name).toBe("");
    expect(rows[1].detail).not.toContain(".bin");
    expect(rows[1].detail.length).toBeGreaterThan(0);
  });

  it("sıra DEĞİŞTİRİLMEZ (ilk satır Rust'ın en yenisi)", () => {
    const rows = recentRecordingRows(library);
    expect(rows.map((row) => row.fileName)).toEqual([
      "cihaz-ble-20261127-090522-464.bin",
      "cihaz-ble-20261127-084235-691.bin",
    ]);
  });

  it("TÜM kayıtları basar — istemcide ikinci bir kesme YOK", () => {
    const many = {
      exists: true,
      recent: Array.from({ length: 20 }, (_, i) => ({
        path: `C:\\r\\cihaz-ble-20261127-09${String(i).padStart(2, "0")}-000.bin`,
        fileName: `cihaz-ble-20261127-09${String(i).padStart(2, "0")}-000.bin`,
        bytes: 10 + i,
        modifiedMs: Date.UTC(2026, 10, 27, 6, 7, 1) - i * 1000,
        complete: true,
        name: null,
      })),
    };
    const rows = recentRecordingRows(many);
    expect(rows).toHaveLength(20);
    // Sıra Rust'tan aynen gelir (kesme de yeniden sıralama da yok).
    expect(rows[0].fileName).toBe("cihaz-ble-20261127-0900-000.bin");
    expect(rows[19].fileName).toBe("cihaz-ble-20261127-0919-000.bin");
  });

  it("tarayıcıda köprü yok → satır yok; eksik alan satır üretmez", () => {
    expect(recentRecordingRows({ bridge: false })).toEqual([]);
    expect(recentRecordingRows(null)).toEqual([]);
    expect(recentRecordingRows({ recent: [{ fileName: "a.bin" }] })).toEqual([]);
  });

  it("durum işareti ölçülen baytlardan (boş / yarım)", () => {
    expect(recentRowFlag({ empty: true, complete: false })).toBe("boş · ⚠ yarım");
    expect(recentRowFlag({ empty: false, complete: true })).toBe("");
  });
});
