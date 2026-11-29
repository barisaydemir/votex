/**
 * railStageHud.test.js — sekme yaşam döngüsünde HUD kapanışı TEK yoldan.
 *
 * Neden kaynak sözleşmesi: `rail.js` modül yükleyicileri, Tauri köprüsü ve DOM
 * dinleyicileriyle örülü; birim ortamında tam kurulumu ağır. Regresyonun
 * görüldüğü yer ise `setModule` içindeki kapanış kapısıdır: eskiden gizleme
 * yalnız KAYIT ANALİZİ dalında vardı, CANLI 3B ve HİBRİT çıkışında pusula /
 * derinlik cetveli yeni sekmede görünür kalıyordu (0.4.713'te gerçek
 * uygulamada ölçüldü: CANLI 3B → GÖRÜNTÜ/ARAÇLAR, HİBRİT → GÖRÜNTÜ).
 *
 * Test üç şeyi kilitler:
 *   1) gizleme `setModule` içinde KOŞULSUZ tek kapıdan (`prev !== name`) yapılır,
 *   2) modül dalları (KAYIT ANALİZİ, 3D RADAR) kendi gizleme kopyasını yazmaz,
 *   3) doğrudan `setStageHudVisible(false)` çağrısı ikinci bir yol açmaz.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(HERE, "rail.js"), "utf8");
const radarSrc = readFileSync(join(HERE, "..", "ui", "voxelRadarController.js"), "utf8");

describe("sekme değişiminde HUD kapanışı", () => {
  it("tek gizleme kapısı `setModule` içinde ve koşulsuzdur", () => {
    // Tek kapanış kapısı: seçeneksiz `hideStageDepthFocus()` (HUD dahil).
    const calls = src.match(/hideStageDepthFocus\(\)/g) || [];
    expect(calls).toHaveLength(1);
    expect(src).not.toContain("hideHud");
    // Kapı ekrandaki modüle bakar: aynı sekmeye hızlı ikinci çağrı `active`i
    // çoktan değiştirmiş olur, `prev !== name` yarışta HUD'u bırakıyordu.
    expect(src).toContain("const switched = document.body.dataset.module !== name;");
    expect(src).toContain('import("../ui/stageDepthFocus.js")');
    // Kapı senkron hesaplanan damgaya bakar: `await`den önce yazılır, yoksa
    // hızlı ikinci çağrı ilk çağrının modül bağlamasını düşürür.
    expect(src.indexOf("const switched = document.body.dataset.module !== name;")).toBeLessThan(
      src.indexOf('import("../ui/stageDepthFocus.js")')
    );
    // Kapanış, modül dallarından ÖNCE koşar: giren modül kendi HUD'unu kurar.
    expect(src.indexOf("if (switched) {")).toBeLessThan(
      src.indexOf('if (prev === "recording" && name !== "recording")')
    );
  });

  it("KAYIT ANALİZİ dalı yalnız sahneyi temizler (ikinci gizleme yok)", () => {
    const start = src.indexOf('if (prev === "recording" && name !== "recording")');
    const branch = src.slice(start, start + 700);
    expect(branch).toContain("clearRecordingStructures");
    expect(branch).not.toContain("hideStageDepthFocus");
    expect(branch).not.toContain("setStageHudVisible");
  });

  it("3D RADAR katmanı HUD'a dokunmaz (kapanış rail'in kararı)", () => {
    expect(radarSrc).not.toContain("hideStageDepthFocus");
  });

  it("doğrudan setStageHudVisible(false) ikinci bir yol açmaz", () => {
    expect(src).not.toContain("setStageHudVisible(false)");
  });

});
