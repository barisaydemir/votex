import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installDomStubs, restoreDomStubs } from "./helpers/headlessScene.js";
import { state } from "../../app/state.js";
import { clearUiMemory, readUiMemory, UI_MEMORY_STORAGE_KEY } from "../../app/uiMemory.js";
import {
  SUPPORT_HEAT_OPACITY_DEFAULT,
  getSupportHeatOpacity,
  setSupportHeatOpacity,
} from "../gridRender.js";

/**
 * hybridMemory.test.js — HİBRİT panelinin ARAYÜZ BELLEĞİNİ gerçek yoldan geri
 * yüklemesini ölçer: son seçilen 3B harita dünyası (`state.hybridWorld`), metraj
 * çerçevesi (`#unified-frame-width` / `-length`), kademe süzgeci
 * (güçlü/orta/zayıf açık-kapalı: `tierFilterState`) ve ısı katmanı saydamlığı
 * (`getSupportHeatOpacity`).
 *
 * Neden gerekli: operatör her açılışta dünyayı/çerçeveyi ve süzgecini yeniden
 * seçiyordu.
 * Bellek KULLANICI TERCİHİDİR (ölçüm değil): kayıt yoksa/bozuksa sahne
 * DEĞİŞMEZ, uydurma dünya/ölçü üretilmez; kayıtlı dünya bu derlemede tanınmıyorsa
 * (ör. eski bir sürümün kimliği) yine sahne kıpırdamaz.
 *
 * Ölçülen kurallar:
 *   1. Kayıtlı dünya + çerçeve sahneye ve GİRDİ yuvalarına yazılır (satır notu
 *      gerçek çerçeveyi yazar — ölçü panelde ikinci kez hesaplanmaz).
 *   2. Kayıt yok / yarım / tanınmayan dünya → sahne ve yuvalar bugünkü hâlinde
 *      (süzgeç de varsayılanda: hiçbir kademe gizlenmez). *   3. Eski sürümün kendi anahtarı (`votex.hybrid.frame.v1`) BİR KEZ belleğe
 *      taşınır — sonrası arayüz belleğinden okunur.
 *   4. Kademe süzgeci TERCİHTİR: paneldeki aç/kapa kaydı yazar, geri yükleme
 *      kaydı uygular; arayüz belleği sıfırlanınca canlı süzgeç varsayılana
 *      döner ve kayıt yeniden YAZILMAZ.
 */

const LEGACY_FRAME_KEY = "votex.hybrid.frame.v1";
const DEFAULT_WORLD = "hybrid";

function inputNode() {
  return { value: "", style: {} };
}

let savedWorld = DEFAULT_WORLD;

function seedMemory(value) {
  globalThis.localStorage.setItem(UI_MEMORY_STORAGE_KEY, JSON.stringify(value));
}

beforeEach(() => {
  savedWorld = state.hybridWorld;
  installDomStubs();
  // headlessScene stub'ı yalnız `#status` bilir; yuvalar burada eklenir.
  const dom = globalThis.document;
  dom.__nodes = {
    "unified-frame-width": inputNode(),
    "unified-frame-length": inputNode(),
    "unified-frame-note": { textContent: "", style: {} },
    status: { textContent: "" },
  };
  dom.getElementById = (id) => dom.__nodes[id] ?? null;
});

afterEach(() => {
  state.hybridWorld = savedWorld;
  setSupportHeatOpacity(SUPPORT_HEAT_OPACITY_DEFAULT);
  restoreDomStubs();
});

async function loadPanel() {
  return import("../unifiedPanel.js");
}

// Gerçek sahne kurulumunu koşan ağır bir bütünleşme testi: tek başına ~3.5 s,
// paralel koşumda makine yüküyle 5 s varsayılanı aşabiliyordu (kural değil,
// zamanlama). İddialar değişmez; yalnız zaman aşımı ölçülmüş tabana göre açılır.
describe("HİBRİT görünüm belleği — panel geri yükleme (gerçek yol)", () => {
  it("kayıtlı dünya ve çerçeve sahneye + girdi yuvalarına uygulanır", { timeout: 20000 }, async () => {
    seedMemory({ hybridWorld: "csv", hybridFrame: { widthM: 44, lengthM: 22 } });
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied).toEqual({
      world: "csv",
      frame: { widthM: 44, lengthM: 22 },
      tierFilter: null,
      heatOpacity: null,
    });
    expect(state.hybridWorld).toBe("csv");
    const nodes = globalThis.document.__nodes;
    expect(nodes["unified-frame-width"].value).toBe("44");
    expect(nodes["unified-frame-length"].value).toBe("22");
    // Not gerçek çerçeveden okunur: ölçü "havuz boyutu" değil operatör değeri.
    expect(nodes["unified-frame-note"].textContent).toContain("44 × 22");
    expect(nodes["unified-frame-note"].textContent).toContain("kaynak: operatör");
  });

  it("kayıt yoksa sahne ve yuvalar bugünkü hâlinde kalır", async () => {
    state.hybridWorld = "elic";
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied).toEqual({ world: null, frame: null, tierFilter: null, heatOpacity: null });
    expect(state.hybridWorld).toBe("elic"); // varsayılana ZORLANMAZ
    // Süzgeç kaydı yok → hiçbir kademe gizli değil (uy durma gizleme yok).
    expect(panel.tierFilterState()).toEqual({ confirmed: true, candidate: true, noise: true });
    const nodes = globalThis.document.__nodes;
    expect(nodes["unified-frame-width"].value).toBe("");
    expect(nodes["unified-frame-length"].value).toBe("");
    expect(nodes["unified-frame-note"].textContent).toContain("havuz boyutu");
  });

  it("tanınmayan dünya ve yarım çerçeve sahneyi DEĞİŞTİRMEZ", async () => {
    seedMemory({ hybridWorld: "artemis-3d", hybridFrame: { widthM: 44 } });
    state.hybridWorld = "elic"; // operatörün o anki görünümü korunmalı
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied).toEqual({ world: null, frame: null, tierFilter: null, heatOpacity: null });
    expect(state.hybridWorld).toBe("elic");
    expect(globalThis.document.__nodes["unified-frame-width"].value).toBe("");
    // Geçersiz kayıt da TEMİZLENİR: bu derlemede karşılığı olmayan dünya ve
    // yarım çerçeve ileride okunmaz.
    expect(readUiMemory().hybridWorld).toBe(null);
    expect(readUiMemory().hybridFrame).toBe(null);
  });

  it("kayıtlı kademe süzgeci uygulanır; paneldeki aç/kapa TERCİHİ yazar", async () => {
    seedMemory({ hybridTierFilter: { confirmed: true, candidate: true, noise: false } });
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied.tierFilter).toEqual({ confirmed: true, candidate: true, noise: false });
    expect(panel.tierFilterState()).toEqual({ confirmed: true, candidate: true, noise: false });
    // Panelde aç/kapa → kayıt güncellenir (tek yazma yolu).
    panel.toggleTierFilter("noise");
    expect(panel.tierFilterState()).toEqual({ confirmed: true, candidate: true, noise: true });
    expect(readUiMemory().hybridTierFilter).toEqual({
      confirmed: true,
      candidate: true,
      noise: true,
    });
  });

  it("yarım süzgeç kaydı uygulanmaz (uydurma gizleme yok)", async () => {
    seedMemory({ hybridTierFilter: { noise: false } });
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied.tierFilter).toBe(null);
    expect(panel.tierFilterState()).toEqual({ confirmed: true, candidate: true, noise: true });
  });

  it("arayüz belleği sıfırlanınca canlı süzgeç varsayılana döner (kayıt YAZILMAZ)", async () => {
    seedMemory({ hybridTierFilter: { confirmed: false, candidate: false, noise: false } });
    const panel = await loadPanel();
    panel.restoreHybridMemory();
    expect(panel.tierFilterState().noise).toBe(false);

    // GERÇEK sıfırlama yolu: kayıt silinir, sonra olay duyurulur → panel süzgeci
    // varsayılana döner (SİSTEM → Arayüz düğmesi varsayılanı HEMEN uygular).
    clearUiMemory();
    panel.resetTierFilterToDefault();

    expect(panel.tierFilterState()).toEqual({ confirmed: true, candidate: true, noise: true });
    expect(readUiMemory().hybridTierFilter).toBe(null);
  });

  it("kayıtlı ısı saydamlığı katmana uygulanır; bozuk kayıt CANLI tercihi ezmez", async () => {
    seedMemory({ hybridHeatOpacity: 0.25 });
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied.heatOpacity).toBeCloseTo(0.25, 6);
    expect(getSupportHeatOpacity()).toBeCloseTo(0.25, 6);
    expect(readUiMemory().hybridHeatOpacity).toBeCloseTo(0.25, 6);

    // Kesir olmayan kayıt (2) uygulanmaz: operatörün o anki saydamlığı korunur.
    seedMemory({ hybridHeatOpacity: 2 });
    setSupportHeatOpacity(0.45);
    const rejected = panel.restoreHybridMemory();
    expect(rejected.heatOpacity).toBe(null);
    expect(getSupportHeatOpacity()).toBeCloseTo(0.45, 6);
  });

  it("arayüz belleği sıfırlanınca saydamlık varsayılana döner (kayıt YAZILMAZ)", async () => {
    seedMemory({ hybridHeatOpacity: 0.2 });
    const panel = await loadPanel();
    panel.restoreHybridMemory();
    expect(getSupportHeatOpacity()).toBeCloseTo(0.2, 6);

    clearUiMemory();
    panel.resetHeatOpacityToDefault();

    expect(getSupportHeatOpacity()).toBe(SUPPORT_HEAT_OPACITY_DEFAULT);
    expect(readUiMemory().hybridHeatOpacity).toBe(null);
  });

  it("eski çerçeve anahtarı belleğe TAŞINIR (tek okuma, ikinci yazma yolu yok)", async () => {
    globalThis.localStorage.setItem(LEGACY_FRAME_KEY, JSON.stringify({ widthM: 50, lengthM: 25 }));
    const panel = await loadPanel();

    const applied = panel.restoreHybridMemory();

    expect(applied.frame).toEqual({ widthM: 50, lengthM: 25 });
    expect(readUiMemory().hybridFrame).toEqual({ widthM: 50, lengthM: 25 });
    expect(applied.tierFilter).toBe(null);
  });

  it("bozuk eski kayıt çerçeve üretmez", async () => {
    globalThis.localStorage.setItem(LEGACY_FRAME_KEY, "{bozuk");
    const panel = await loadPanel();

    expect(panel.restoreHybridMemory().frame).toBe(null);
    expect(readUiMemory().hybridFrame).toBe(null);
  });
});
