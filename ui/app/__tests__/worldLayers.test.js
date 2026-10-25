import { describe, it, expect } from "vitest";
import {
  WORLD_ELIC,
  WORLD_CSV,
  WORLD_HYBRID,
  HYBRID_DEFAULT_WORLD,
  SCENE_WORLDS,
  worldOfLayer,
  isHintLayer,
  normaliseHybridWorld,
  worldNoteText,
  layerVisibleInWorld,
  countWorldObjects,
} from "../worldLayers.js";

/**
 * 3B sahne dünyaları: katman → dünya eşlemesi ve görünürlük kuralı.
 *
 * Kural: HİBRİT'te aynı anda YALNIZ bir dünya çizilir (üç ayrı ölçekte üst üste
 * binmiş harita görüntüsünü önler). Bilinmeyen değer varsayılana düşer.
 */
describe("worldLayers", () => {
  it("katmanları dünyalara eşler", () => {
    expect(worldOfLayer("dta")).toBe(WORLD_ELIC);
    expect(worldOfLayer("hint-dta")).toBe(WORLD_ELIC);
    expect(worldOfLayer("csv")).toBe(WORLD_CSV);
    expect(worldOfLayer("hint-csv")).toBe(WORLD_CSV);
    expect(worldOfLayer("hybrid")).toBe(WORLD_HYBRID);
    // Hibrit çapraz doğrulama ipuçları: HİBRİT dünyasında ama aç/kapa tercihine uyar.
    expect(worldOfLayer("hybrid-hints")).toBe(WORLD_HYBRID);
    expect(isHintLayer("hybrid-hints")).toBe(true);
  });

  it("hibrit ipuçları ipucu katmanı kuralına girer (dünya + tercih)", () => {
    // Dünya: yalnız HİBRİT görünümünde
    expect(layerVisibleInWorld("hybrid-hints", "hybrid")).toBe(true);
    expect(layerVisibleInWorld("hybrid-hints", "csv")).toBe(false);
    expect(layerVisibleInWorld("hybrid-hints", "elic")).toBe(false);
    // Tercih: İPUÇLARI kapalıyken rail.applyLayerVisibility bu katmanı gizler
    // (koşul: isHintLayer(layer) && !isHintsVisible()).
    expect(isHintLayer("hybrid")).toBe(false);
  });

  it("eşlemede olmayan katmanı serbest bırakır (eski `hint`)", () => {
    expect(worldOfLayer("hint")).toBe(null);
    expect(worldOfLayer(undefined)).toBe(null);
    expect(isHintLayer("hint")).toBe(true);
    expect(isHintLayer("hybrid")).toBe(false);
  });

  it("seçilen dünyada yalnız o dünyanın katmanları çizilir", () => {
    expect(layerVisibleInWorld("hybrid", "hybrid")).toBe(true);
    expect(layerVisibleInWorld("csv", "hybrid")).toBe(false);
    expect(layerVisibleInWorld("dta", "hybrid")).toBe(false);

    expect(layerVisibleInWorld("csv", "csv")).toBe(true);
    expect(layerVisibleInWorld("hint-csv", "csv")).toBe(true);
    expect(layerVisibleInWorld("hybrid", "csv")).toBe(false);

    expect(layerVisibleInWorld("hint-dta", "elic")).toBe(true);
    expect(layerVisibleInWorld("hybrid", "elic")).toBe(false);
  });

  it("bilinmeyen dünya varsayılana düşer", () => {
    expect(normaliseHybridWorld("yok")).toBe(HYBRID_DEFAULT_WORLD);
    expect(normaliseHybridWorld("")).toBe(HYBRID_DEFAULT_WORLD);
    expect(normaliseHybridWorld(undefined)).toBe(HYBRID_DEFAULT_WORLD);
    expect(normaliseHybridWorld("CSV")).toBe(WORLD_CSV);
  });

  it("buton listesi kanonik: üç dünya, İngilizce olmayan etiketler", () => {
    expect(SCENE_WORLDS.map((w) => w.id)).toEqual([WORLD_HYBRID, WORLD_CSV, WORLD_ELIC]);
    for (const w of SCENE_WORLDS) {
      expect(w.label.length).toBeGreaterThan(0);
      expect(w.note.length).toBeGreaterThan(0);
    }
    expect(worldNoteText("csv")).toContain("CSV");
  });

  it("dünyadaki katmanları görünürlükten bağımsız sayar", () => {
    const scene = {
      children: [
        { userData: { votexLayer: "hybrid" }, children: [] },
        { userData: { votexLayer: "hybrid-hints" }, children: [] },
        {
          userData: {},
          children: [{ userData: { votexLayer: "csv" }, children: [] }],
        },
        { userData: { votexLayer: "dta" }, children: [] },
      ],
    };
    expect(countWorldObjects(scene, "hybrid")).toBe(2);
    expect(countWorldObjects(scene, "csv")).toBe(1);
    expect(countWorldObjects(scene, "elic")).toBe(1);
    expect(countWorldObjects(null, "csv")).toBe(0);
  });
});
