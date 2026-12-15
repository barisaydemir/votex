import { describe, it, expect } from "vitest";
import {
  recentRecordingRows,
  recentRowFlag,
  recentRecordingGroups,
  groupRecentRows,
  sessionGroupDetail,
} from "./recordingRecent.js";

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

  it("BÖLÜTLER AYRI satırdır: aynı adı taşısalar da bölüt etiketi alt satırdadır", () => {
    const segmented = {
      exists: true,
      recent: [
        {
          path: "C:\\r\\cihaz-ble-20261208-100500-002.bin",
          fileName: "cihaz-ble-20261208-100500-002.bin",
          bytes: 2048,
          modifiedMs: Date.UTC(2026, 11, 8, 7, 5, 1),
          complete: true,
          name: "Kuzey tünel",
          sessionId: "cihaz-ble-20261208-100000-001",
          segmentIndex: 2,
        },
        {
          path: "C:\\r\\cihaz-ble-20261208-100000-001.bin",
          fileName: "cihaz-ble-20261208-100000-001.bin",
          bytes: 4096,
          modifiedMs: Date.UTC(2026, 11, 8, 7, 0, 1),
          complete: true,
          name: "Kuzey tünel",
          sessionId: "cihaz-ble-20261208-100000-001",
          segmentIndex: 1,
        },
      ],
    };
    const rows = recentRecordingRows(segmented);
    expect(rows).toHaveLength(2);
    // İki satır AYRI dosyadır; ikisi de aynı adı taşısa bölüt etiketi ayırt eder.
    expect(rows.map((row) => row.segmentLabel)).toEqual(["bölüt 2/2", "bölüt 1/2"]);
    expect(rows[0].title).toBe("Kuzey tünel");
    expect(rows[0].detail).toContain("bölüt 2/2");
    expect(rows[1].detail).toContain("bölüt 1/2");
    expect(rows[0].path).not.toBe(rows[1].path);
  });
});

describe("oturum başlığı — bölütler tek başlık altında, künyesiz kayıt tek satır", () => {
  const segmented = () => ({
    exists: true,
    recent: [
      {
        path: "C:\\r\\cihaz-ble-20261208-100500-003.bin",
        fileName: "cihaz-ble-20261208-100500-003.bin",
        bytes: 3000,
        modifiedMs: Date.UTC(2026, 11, 8, 10, 5, 0),
        complete: true,
        name: "Kuzey tünel",
        sessionId: "S1",
        segmentIndex: 3,
      },
      {
        path: "C:\\r\\cihaz-ble-20261208-100000-002.bin",
        fileName: "cihaz-ble-20261208-100000-002.bin",
        bytes: 2000,
        modifiedMs: Date.UTC(2026, 11, 8, 10, 0, 0),
        complete: true,
        name: "Kuzey tünel",
        sessionId: "S1",
        segmentIndex: 2,
      },
      {
        // KÜNYESİZ eski kayıt: gruplanamaz, tek satır kalır.
        path: "C:\\r\\eski-20260101-080000-000.bin",
        fileName: "eski-20260101-080000-000.bin",
        bytes: 500,
        modifiedMs: Date.UTC(2026, 0, 1, 8, 0, 0),
        complete: true,
        name: null,
      },
      {
        path: "C:\\r\\cihaz-ble-20261208-095500-001.bin",
        fileName: "cihaz-ble-20261208-095500-001.bin",
        bytes: 1000,
        modifiedMs: Date.UTC(2026, 11, 8, 9, 55, 0),
        complete: true,
        name: "Kuzey tünel",
        sessionId: "S1",
        segmentIndex: 1,
      },
    ],
  });

  it("aynı oturumun bölütleri TEK başlık, künyesiz kayıt TEK satır", () => {
    const items = recentRecordingGroups(segmented());
    // 4 kayıt → 1 oturum başlığı + 1 künyesiz satır (bölütler başlık altında).
    expect(items.map((item) => item.kind)).toEqual(["session", "row"]);
    const group = items[0];
    expect(group.sessionId).toBe("S1");
    expect(group.rows).toHaveLength(3);
    expect(group.title).toBe("Kuzey tünel");
    expect(group.bytes).toBe(6000);
    // Bölütler kendi sırasında (Rust sırası); yeni sıralama kuralı yok.
    expect(group.rows.map((row) => row.segmentIndex)).toEqual([3, 2, 1]);
    expect(items[1].row.fileName).toBe("eski-20260101-080000-000.bin");
  });

  it("başlık satırı: ad · bölüt sayısı · toplam boyut · zaman aralığı", () => {
    const [group] = recentRecordingGroups(segmented());
    expect(group.detail).toContain("3 bölüt");
    expect(group.detail).toContain("5.9 KB");
    // Zaman ARALIĞI: iki damga + ok (aynı gün → ikinci yalnız saat; saat
    // dilimi teste bağlı, bu yüzden biçim ölçülür, sabit saat değil).
    const span = group.detail.split(" · ").pop();
    expect(span).toMatch(/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2} → \d{2}:\d{2}$/);
    expect(sessionGroupDetail(group)).toBe(group.detail);
  });

  it("tek bölütlü oturum başlık AÇMAZ — tek satır kalır (gürültü yok)", () => {
    const one = {
      exists: true,
      recent: [
        {
          path: "C:\\r\\tek.bin",
          fileName: "tek.bin",
          bytes: 10,
          modifiedMs: Date.UTC(2026, 11, 8, 10, 0, 0),
          complete: true,
          name: "Tek",
          sessionId: "S9",
          segmentIndex: 1,
        },
      ],
    };
    expect(recentRecordingGroups(one)).toEqual([
      expect.objectContaining({ kind: "row" }),
    ]);
    // Boş/köprü yok: satır yok.
    expect(groupRecentRows([])).toEqual([]);
    expect(recentRecordingGroups({ bridge: false })).toEqual([]);
  });
});
