import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deckNameText,
  deckTargetFromLibrary,
  frameSaveText,
  nameSuggestionsFromLibrary,
  resetRecordingDeckForTests,
  saveDeckRecordingName,
  saveStageFrame,
  stageFrameFileName,
  syncRecordingDeck,
} from "../recordingDeck.js";

/**
 * KAYIT DESTESİ — üç ekranın ortak ad/kare standardı.
 *
 * Kilitlenen iddialar: dosya adı TEK fonksiyondan (güvenli karakter + uzantı),
 * ad birleştirme mevcut notu KORUR, boş ad `null` olur, tarayıcıda diske
 * yazılmış gibi davranılmaz, kare yakalama başarısızsa "kaydedildi" denmez.
 */
beforeAll(() => {
  globalThis.document = {
    activeElement: null,
    getElementById: () => null,
    createElement: () => ({ click: () => {} }),
  };
});

beforeEach(() => {
  resetRecordingDeckForTests();
});

describe("kare dosya adı — tek standart", () => {
  it("ad varsa ad, yoksa dosya kökü; uzantı tek ve güvenli", () => {
    expect(stageFrameFileName({ name: "Kuzey tünel", fileName: "cihaz-1.bin" }))
      .toBe("Kuzey tünel-3b-kare.png");
    expect(stageFrameFileName({ fileName: "cihaz-1.bin" })).toBe("cihaz-1-3b-kare.png");
    expect(stageFrameFileName({ name: "a/b:c*?", fileName: "x.bin" })).toBe("a-b-c---3b-kare.png");
    expect(stageFrameFileName({ name: "", fileName: "" })).toBe("kayit-3b-kare.png");
  });

  it("vaka kimliği addan SONRA, güvenli biçimde eklenir", () => {
    expect(stageFrameFileName({ name: "tünel", fileName: "x.bin", caseId: "v/1" }))
      .toBe("tünel-vaka-v-1-3b-kare.png");
  });
});

describe("ad önerileri + hedef", () => {
  const library = {
    recent: [
      { path: "C:\\kayit\\a.bin", name: "Kuzey tünel", bytes: 120 },
      { path: "C:\\kayit\\b.bin", name: "Kuzey tünel", bytes: 80 },
      { path: "C:\\kayit\\c.bin", name: "", bytes: 10 },
    ],
  };

  it("datalist yalnız dolu ve tekrarsız adlar taşır; dosya adı ad olmaz", () => {
    expect(nameSuggestionsFromLibrary(library)).toEqual(["Kuzey tünel"]);
    expect(nameSuggestionsFromLibrary(null)).toEqual([]);
  });

  it("seçili yol listeden ada + dosya adına çözülür", () => {
    expect(deckTargetFromLibrary(library, "C:\\kayit\\a.bin")).toMatchObject({
      path: "C:\\kayit\\a.bin",
      name: "Kuzey tünel",
      fileName: "a.bin",
      bytes: 120,
    });
    expect(deckTargetFromLibrary(library, "yok")).toBeNull();
  });

  it("sync ad alanını hedefe göre doldurur, hedef yoksa kapatır", () => {
    const input = { value: "", placeholder: "", disabled: false };
    const list = { children: [], replaceChildren() { this.children = []; }, appendChild(el) { this.children.push(el); } };
    globalThis.document = {
      activeElement: null,
      getElementById: (id) => (id === "recording-name" ? input : (id === "recording-name-options" ? list : null)),
      createElement: () => ({}),
    };
    const target = syncRecordingDeck({ library, opened: { path: "C:\\kayit\\a.bin", name: "Kuzey tünel" } });
    expect(target.path).toBe("C:\\kayit\\a.bin");
    expect(input.value).toBe("Kuzey tünel");
    expect(input.disabled).toBe(false);
    // Operatör yazarken alan EZİLMEZ.
    input.value = "yazıyor";
    globalThis.document.activeElement = input;
    syncRecordingDeck();
    expect(input.value).toBe("yazıyor");
  });
});

describe("ad yazma — oku-birleştir-yaz", () => {
  it("mevcut metraj/özet notu korunur, ad temizlenir", async () => {
    const saved = [];
    const result = await saveDeckRecordingName(
      { path: "C:\\kayit\\a.bin", name: "  yeni ad  ", fileName: "a.bin" },
      {
        load: async () => ({ version: 1, file: "a.bin", frame: { widthM: 5, lengthM: 4 } }),
        save: async (path, note) => saved.push({ path, note }),
      },
    );
    expect(result).toMatchObject({ ok: true, name: "yeni ad", fileName: "a.bin" });
    expect(saved[0].path).toBe("C:\\kayit\\a.bin");
    expect(saved[0].note).toMatchObject({
      version: 1,
      file: "a.bin",
      name: "yeni ad",
      frame: { widthM: 5, lengthM: 4 },
    });
  });

  it("yol yoksa yazmaz; hata gizlenmez", async () => {
    expect(await saveDeckRecordingName({ name: "x" }, { load: async () => ({}), save: async () => {} }))
      .toMatchObject({ ok: false, reason: "kayıt seçilmedi" });
    const failed = await saveDeckRecordingName(
      { path: "a.bin", name: "x", fileName: "a.bin" },
      { load: async () => { throw new Error("disk dolu"); }, save: async () => {} },
    );
    expect(failed).toMatchObject({ ok: false });
    expect(failed.reason).toContain("disk dolu");
  });

  it("kare yakalama yoksa 'kaydedildi' denmez", async () => {
    const result = await saveStageFrame({ name: "x" }, { capture: () => null, write: async () => "/tmp/x.png" });
    expect(result.ok).toBe(false);
    expect(frameSaveText(result)).toContain("sahne çizili değil");
  });

  it("kare yazımı dosya adını standarttan alır", async () => {
    const writes = [];
    const result = await saveStageFrame(
      { name: "Kuzey tünel", fileName: "a.bin" },
      { image: "data:image/png;base64,AA", write: async (...args) => { writes.push(args); return "C:\\kare.png"; } },
    );
    expect(result).toMatchObject({ ok: true, path: "C:\\kare.png" });
    expect(writes[0][1]).toBe("Kuzey tünel-3b-kare.png");
    expect(frameSaveText(result)).toContain("kare kaydedildi");
  });
});

describe("durum cümleleri — panel kendi cümlesini kurmaz", () => {
  it("ad ve kare için tek kaynak", () => {
    expect(deckNameText({ ok: true, name: "a", fileName: "b.bin" })).toBe("ad kaydedildi · a · b.bin");
    expect(deckNameText({ browser: true })).toContain("masaüstü");
    expect(deckNameText({ reason: "izinsiz" })).toBe("ad yazılamadı: izinsiz");
    expect(frameSaveText({ cancelled: true })).toBe("kare kaydedilmedi");
    expect(frameSaveText({ ok: true, name: "x.png" })).toBe("kare indirildi: x.png");
  });
});
