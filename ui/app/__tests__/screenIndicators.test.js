import { describe, expect, it } from "vitest";
import {
  INDICATOR_SLOTS,
  INDICATOR_STATES,
  indicatorChip,
  indicatorCountText,
  indicatorRow,
  indicatorStateFromText,
  normaliseIndicatorState,
  paintIndicators,
} from "../screenIndicators.js";

/**
 * GÖSTERGE STANDARDI — üç ekran aynı beş yuva/sıra/durum sözlüğünü okur.
 * Kilitlenen iddialar: yuva listesi değişmez sırada, eksik yuva "—" ile
 * DOLDURULUR, bilinmeyen durum `idle`a düşer, metinden durum uydurulmaz.
 */
describe("gösterge yuvaları — tek standart", () => {
  it("beş yuva kanonik sırada: KAYNAK · KAYIT · OYNATMA · ANALİZ · BULGU", () => {
    expect(INDICATOR_SLOTS.map((slot) => slot.key)).toEqual([
      "source",
      "record",
      "replay",
      "analysis",
      "findings",
    ]);
    expect(INDICATOR_SLOTS.map((slot) => slot.label)).toEqual([
      "KAYNAK",
      "KAYIT",
      "OYNATMA",
      "ANALİZ",
      "BULGU",
    ]);
  });

  it("eksik yuva gizlenmez — '—' olarak doldurulur", () => {
    const row = indicatorRow({ record: { state: "live", text: "sürüyor" } });
    expect(row).toHaveLength(5);
    expect(row[0]).toMatchObject({ key: "source", state: "idle", text: "—" });
    expect(row[1]).toMatchObject({ key: "record", state: "live", text: "sürüyor" });
    expect(row[4]).toMatchObject({ key: "findings", state: "idle", text: "—" });
  });

  it("bilinmeyen durum idle'a düşer (renk uydurulmaz)", () => {
    expect(normaliseIndicatorState("LIVE")).toBe("live");
    expect(normaliseIndicatorState("patladi")).toBe("idle");
    expect(normaliseIndicatorState(null)).toBe("idle");
    expect(INDICATOR_STATES).toEqual(["idle", "ok", "live", "busy", "warn", "error"]);
  });

  it("chip metni kırpılır, boş metin '—' olur, tooltip metni taşır", () => {
    expect(indicatorChip("source", { text: "  bağlı  " })).toMatchObject({
      key: "source",
      label: "KAYNAK",
      text: "bağlı",
      title: "bağlı",
    });
    const empty = indicatorChip("replay", { title: "uzun açıklama" });
    expect(empty.text).toBe("—");
    expect(empty.title).toBe("uzun açıklama");
  });
});

describe("metinden durum — ikinci hüküm yok", () => {
  it("uyarı işaretleri warn, canlı işaretler live, hazır sözcükleri ok", () => {
    expect(indicatorStateFromText("⚠ kayıt yarıda")).toBe("warn");
    expect(indicatorStateFromText("kayıt klasörü okunamadı")).toBe("warn");
    expect(indicatorStateFromText("● kayıt · cihaz.bin")).toBe("live");
    expect(indicatorStateFromText("oynatılıyor 12/40")).toBe("live");
    expect(indicatorStateFromText("bağlı · 22 paket/sn")).toBe("ok");
    expect(indicatorStateFromText("hazır")).toBe("ok");
  });

  it("boş/bilinmeyen cümle idle kalır; çağıranın bildiği canlı durum live olur", () => {
    expect(indicatorStateFromText("")).toBe("idle");
    expect(indicatorStateFromText("canlı nokta yok")).toBe("idle");
    expect(indicatorStateFromText("canlı nokta yok", { active: true })).toBe("live");
  });
});

describe("yardımcılar", () => {
  it("sayaç metni 0/okunamaz için '—' yazar", () => {
    expect(indicatorCountText(0)).toBe("—");
    expect(indicatorCountText("yok")).toBe("—");
    expect(indicatorCountText(7, "tespit")).toBe("7 tespit");
  });

  it("paintIndicators DOM'suz ortamda yalnız model döner", () => {
    const row = paintIndicators(null, { analysis: { state: "ok", text: "tamam" } });
    expect(row).toHaveLength(5);
    expect(row[3].text).toBe("tamam");
  });
});
