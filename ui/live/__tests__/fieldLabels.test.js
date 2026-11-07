/**
 * fieldLabels.test.js — SAHA ETİKETİ modeli (saf).
 *
 * Kilitlenen kurallar:
 *   key    → kayıt adı + 0,1 m konum (aynı yer tek satır; başka kayıt ayrı satır)
 *   record → konum YOKSA kayıt yok (sahada bulunamayacak etiket yazılmaz)
 *   mark   → satır başında ✓ / ✗; işaretsiz satırda boş
 *   note   → tek cümle: sonucu, dosyadaki toplamı ve YOLU söyler
 */
import { describe, expect, it } from "vitest";
import {
  FIELD_VERDICT_CONFIRMED,
  FIELD_VERDICT_REJECTED,
  fieldLabelKey,
  fieldLabelMark,
  fieldLabelNoteText,
  fieldLabelRecord,
  fieldLabelSummaryText,
  fieldLabelVerdict,
} from "../fieldLabels.js";

const row = (extra = {}) => ({
  index: 3,
  type: "void",
  scanX: 10.31,
  scanY: 1.66,
  widthM: 0.65,
  lengthM: 0.92,
  depthM: 13.0,
  ...extra,
});

describe("saha etiketi modeli", () => {
  it("aynı yer aynı anahtarı verir; 3 cm kayma yeni satır değildir", () => {
    const a = fieldLabelKey({ recording: "cihaz-ble-1.bin", scanX: 10.31, scanY: 1.66 });
    const b = fieldLabelKey({ recording: "cihaz-ble-1.bin", scanX: 10.34, scanY: 1.69 });
    const c = fieldLabelKey({ recording: "cihaz-ble-1.bin", scanX: 10.6, scanY: 1.66 });
    expect(a).toBe("cihaz-ble-1.bin|10.3|1.7");
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it("kayıt adı yol da gelse dosya adına iner; canlı yolda ad boştur", () => {
    const windows = fieldLabelKey({
      recording: "C:\\\\kayit\\\\recordings\\\\cihaz-ble-1.bin",
      scanX: 1,
      scanY: 2,
    });
    const posix = fieldLabelKey({ recording: "/tmp/kayit/cihaz-ble-1.bin", scanX: 1, scanY: 2 });
    expect(windows).toBe("cihaz-ble-1.bin|1.0|2.0");
    expect(posix).toBe(windows);
    // Canlı yol: kayıt yok → anahtar yalnız konumdan kurulur (uydurma ad yok).
    expect(fieldLabelKey({ recording: "", scanX: 1, scanY: 2 })).toBe("|1.0|2.0");
  });

  it("konum ölçülmemişse anahtar ve kayıt YOKTUR", () => {
    expect(fieldLabelKey({ recording: "a.bin", scanX: null, scanY: 2 })).toBe("");
    expect(fieldLabelKey({ recording: "a.bin", scanX: Number.NaN, scanY: 2 })).toBe("");
    expect(fieldLabelRecord({ row: row({ scanX: null }), recording: "a.bin", verdict: FIELD_VERDICT_CONFIRMED }))
      .toBeNull();
  });

  it("kayıt diske gidecek alanları taşır (ölçü + tür + zaman)", () => {
    const record = fieldLabelRecord({
      row: row(),
      recording: "C:\\\\kayit\\\\cihaz-ble-1.bin",
      verdict: FIELD_VERDICT_REJECTED,
      at: "2026-10-25T12:00:00Z",
    });
    expect(record).toEqual({
      key: "cihaz-ble-1.bin|10.3|1.7",
      verdict: "rejected",
      recording: "cihaz-ble-1.bin",
      scanX: 10.31,
      scanY: 1.66,
      widthM: 0.65,
      lengthM: 0.92,
      depthM: 13,
      kind: "void",
      at: "2026-10-25T12:00:00Z",
    });
  });

  it("ölçüsü olmayan satırda ölçü alanları null kalır (uydurma sayı yok)", () => {
    const record = fieldLabelRecord({
      row: row({ widthM: undefined, lengthM: null, depthM: Number.NaN }),
      recording: "a.bin",
      verdict: FIELD_VERDICT_CONFIRMED,
      at: "",
    });
    expect(record.widthM).toBeNull();
    expect(record.lengthM).toBeNull();
    expect(record.depthM).toBeNull();
  });

  it("bilinmeyen hüküm kayda geçmez", () => {
    expect(fieldLabelRecord({ row: row(), recording: "a.bin", verdict: "belki" })).toBeNull();
    expect(fieldLabelRecord({ row: row(), recording: "a.bin", verdict: "" })).toBeNull();
  });

  it("satır işareti ve hükmü aynı anahtardan okunur", () => {
    const labels = new Map([["cihaz-ble-1.bin|10.3|1.7", FIELD_VERDICT_CONFIRMED]]);
    expect(fieldLabelVerdict(labels, row(), "cihaz-ble-1.bin")).toBe("confirmed");
    expect(fieldLabelMark(labels, row(), "cihaz-ble-1.bin")).toBe("✓ ");
    // Başka kayıtta aynı konum işaretsizdir.
    expect(fieldLabelMark(labels, row(), "baska.bin")).toBe("");
    // Bozuk depo değeri işaret üretmez.
    expect(fieldLabelVerdict(new Map([["x|1.0|1.0", "belki"]]), row({ scanX: 1, scanY: 1 }), "x")).toBeNull();
  });

  it("not: kaydedildi cümlesi yolu ve dosyadaki toplamı söyler; güncelleme ayrı sözcük", () => {
    const text = fieldLabelNoteText({
      saved: { path: "C:\\\\Votex\\\\field_labels.json", count: 4, updated: false, verdict: "confirmed" },
    });
    expect(text).toContain("✓ doğrulandı kaydedildi");
    expect(text).toContain("dosyada 4 etiket");
    expect(text).toContain("C:\\\\Votex\\\\field_labels.json");
    const updated = fieldLabelNoteText({
      saved: { path: "x.json", count: 1, updated: true, verdict: "rejected" },
    });
    expect(updated).toContain("✗ reddedildi güncellendi");
    // Hata yolu: sebep yazılır, "kaydedildi" denmez.
    const failed = fieldLabelNoteText({ error: "disk dolu" });
    expect(failed).toBe("Etiket kaydedilemedi: disk dolu");
  });

  it("özet: sayılar ve dosya yolu tek satırda; sıfır etiket ayrı söylenir", () => {
    const text = fieldLabelSummaryText({
      path: "C:\\Votex\\field_labels.json",
      confirmed: 3,
      rejected: 1,
      total: 4,
    });
    expect(text).toBe("Saha etiketleri: 3 doğrulandı · 1 reddedildi · dosya: C:\\Votex\\field_labels.json");
    // Depo boşken "0 doğrulandı" diye sayı basmayız: dosya yolu yine görünür.
    const empty = fieldLabelSummaryText({ path: "C:\\Votex\\field_labels.json", confirmed: 0, rejected: 0, total: 0 });
    expect(empty).toBe("Saha etiketi yok — dosya: C:\\Votex\\field_labels.json");
  });

  it("özet: okunamayan depo sıfır sayılmaz, yol yoksa da susmaz", () => {
    expect(fieldLabelSummaryText({ error: "dosya kilitli" }))
      .toBe("Saha etiketleri okunamadı: dosya kilitli");
    // Yol gelmezse "dosya: " boş kalmaz.
    expect(fieldLabelSummaryText({ confirmed: 1, rejected: 0, total: 1 }))
      .toBe("Saha etiketleri: 1 doğrulandı · 0 reddedildi · dosya yolu okunamadı");
    // Tarayıcı derlemesi: depo yok, "0 etiket" denmez.
    expect(fieldLabelSummaryText({ bridge: false }))
      .toBe("Saha etiketleri yalnız masaüstü uygulamasında okunur");
    // Henüz okunmadı (bağlanış anı) — "0 etiket" denmez.
    expect(fieldLabelSummaryText(null)).toBe("Saha etiketleri: okunuyor…");
    expect(fieldLabelSummaryText(undefined)).toBe("Saha etiketleri: okunuyor…");
  });

  it("not: seçim yokken ipucu yazar (boş satır kalmaz)", () => {
    const text = fieldLabelNoteText();
    expect(text).toContain("boşluk satırı seç");
    expect(text).toContain("doğrulandı");
    expect(text).toContain("reddedildi");
  });
});
