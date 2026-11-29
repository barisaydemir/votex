/**
 * recordLabel.test.js — kayıt biterken açılan saha etiketi formunun saf kuralları.
 *
 * Test HÜKÜM VERMEZ: formun ne zaman açıldığını, eksik girdinin yazılmadığını ve
 * sonuç satırının uydurma sayı basmadığını kilitler. Yazma Rust'ta
 * (`session_record::write_record_label`) — burada dosya yazılmaz.
 */
import { describe, expect, it } from "vitest";

import {
  LABEL_NOTE_MAX_CHARS,
  labelFormNote,
  labelFormState,
  labelSaveText,
  parseLabelInput,
} from "./recordLabel.js";

describe("etiket formu görünürlüğü", () => {
  it("yalnız DURMUŞ, dolu ve yolu bilinen kayıtta açılır", () => {
    expect(labelFormState({ path: "C:\\r\\a.bin", bytes: 10 })).toEqual({
      show: true,
      path: "C:\\r\\a.bin",
      reason: "",
    });
    expect(labelFormState({ path: "a.bin", bytes: 10, active: true }).show).toBe(false);
    expect(labelFormState({ path: "a.bin", bytes: 0 }).show).toBe(false);
    expect(labelFormState({ path: "a.bin", bytes: 0 }).reason).toContain("boş");
    expect(labelFormState(null).show).toBe(false);
    expect(labelFormState(null).reason).toBe("kayıt yok");
  });

  it("süren kayıtta sebep yazar — yarım kayda etiket yazılmaz", () => {
    const state = labelFormState({ path: "a.bin", bytes: 5, active: true });
    expect(state.reason).toContain("kayıt sürüyor");
    expect(labelFormNote(state)).toBe(state.reason);
    expect(labelFormNote(labelFormState({ path: "a.bin", bytes: 1 }))).toContain(".json");
  });
});

describe("form girdisi → etiket", () => {
  it("iki ölçüm ve açık nişan onayıyla etiket üretir", () => {
    const out = parseLabelInput({ dropM: "0,75", tapeM: "1.504", aimed: true, note: "  sehpa A  " });
    expect(out.ok).toBe(true);
    expect(out.label).toEqual({ dropM: 0.75, tapeM: 1.504, aimed: true, note: "sehpa A" });
  });

  it("eksik/pozitif olmayan ölçümde sayı üretmez", () => {
    expect(parseLabelInput({ dropM: "", tapeM: "1", aimed: true }).ok).toBe(false);
    expect(parseLabelInput({ dropM: "0", tapeM: "1", aimed: true }).ok).toBe(false);
    expect(parseLabelInput({ dropM: "-0.5", tapeM: "1", aimed: true }).ok).toBe(false);
    expect(parseLabelInput({ dropM: "0.5", tapeM: "abc", aimed: true }).ok).toBe(false);
    const bad = parseLabelInput({ dropM: "", tapeM: "1", aimed: true });
    const zero = parseLabelInput({ dropM: "0", tapeM: "1", aimed: true });
    expect(bad.label).toBeUndefined();
    expect(zero.label).toBeUndefined();
    expect(zero.reason).toContain("Δh");
  });

  it("nişan onaylanmadan etiket üretilmez (eksik onay true sayılmaz)", () => {
    for (const aimed of [false, undefined, "true", 1]) {
      const out = parseLabelInput({ dropM: "0.5", tapeM: "1", aimed });
      expect(out.ok).toBe(false);
      expect(out.label).toBeUndefined();
      expect(out.reason).toContain("Nişan");
    }
  });

  it("not temizlenir ve sınırda kesilir", () => {
    const long = "x".repeat(LABEL_NOTE_MAX_CHARS + 40);
    const out = parseLabelInput({ dropM: "1", tapeM: "1", aimed: true, note: `a\u0007b\n${long}` });
    expect(out.label.note.startsWith("a b")).toBe(true);
    expect(out.label.note.length).toBe(LABEL_NOTE_MAX_CHARS);
  });
});

describe("sonuç satırı", () => {
  it("başarıda yazılan dosya adını, hatada sebebi yazar", () => {
    expect(labelSaveText({ ok: true, path: "C:\\r\\kayit.json" })).toBe("Etiket yazıldı: kayit.json");
    expect(labelSaveText({ ok: true })).toBe("Etiket yazıldı");
    expect(labelSaveText({ ok: false, error: "Δh pozitif olmalı" })).toBe(
      "Etiket yazılamadı: Δh pozitif olmalı",
    );
    expect(labelSaveText({ ok: false })).toBe("Etiket yazılamadı");
    expect(labelSaveText(null)).toBe("Etiket yazılamadı");
  });
});
