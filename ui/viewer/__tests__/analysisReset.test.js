import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { readFile } from "node:fs/promises";
import { state } from "../../app/state.js";
import {
  clearPreviousImageAnalysis,
  NEW_IMAGE_NOTE,
} from "../analysisReset.js";
import {
  flushFrames,
  installDomStubs,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * analysisReset.test.js — GÖRÜNTÜ sekmesinde YENİ DOSYA seçildiğinde önceki
 * analiz ekrandan kalkıyor mu?
 *
 * Operatör bulgusu (0.4.350/0.4.351): GÖRÜNTÜ'de yeni kare seçilince yalnız
 * önizleme resmi tazeleniyordu; 3B harita, yapı listesi, INTEL özeti ve
 * istatistik satırları ÖNCEKİ karenin analizinden kalıyordu. HİBRİT'te kurulan
 * sözleşme burada da geçerli: yeni girdi → önceki sonuç kalkar, ekran boş kalır
 * ve NEDENİNİ söyler (sessiz temizlik de bilgi kaybıdır).
 *
 * Ölçülen sözleşme:
 *   1. 3B: zemin + yapı grubu + ipucu topları + eski CSV/legacy katmanları
 *      sahneden kalkar (tek yol `clearStructures` + `clearHints`).
 *   2. Durum: `surfaceState`/kot/şerit seçimi sıfırlanır; SEÇİLEN DOSYA
 *      (`pendingFile`) ve harita ölçeği girdileri KORUNUR.
 *   3. Paneller: yapı listesi boş duruma döner, INTEL sayaçları sıfırlanır,
 *      önizleme işaretleri/cetvel kalkar, istatistik satırı nedenini yazar,
 *      metal alarmı pasife döner, analiz sonrası açılan düğmeler pasifleşir.
 *   4. İdempotent: temizlenecek bir şey yokken de çağrılabilir (gürültü yok).
 *   5. Bağlantı: iki yükleme yolu da aynı olayı yayar ve `main.js` bu olayda
 *      temizliği harita ölçeği önerisinden ÖNCE koşar (ikinci kural yok).
 *
 * Sınır (dürüstçe): görüntü ANALİZİ (`build_surface_3d`) masaüstü derlemesinde
 * koşar; burada panelin ekran/durum sözleşmesi ölçülür.
 */

const WRITABLE_IDS = new Set([
  "structure-list",
  "surface-stats",
  "image-edge-stats",
  "alarm-status",
  "alarm-badge",
  "btn-deep-scan",
  "btn-staged-scan",
  "btn-water-scan",
  "btn-shape-scan",
  "cluster-run",
]);

function makeSink(id) {
  return {
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    disabled: false,
    hidden: false,
    style: {},
    dataset: {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

let nodes = new Map();

function sink(id) {
  if (!nodes.has(id)) nodes.set(id, makeSink(id));
  return nodes.get(id);
}

beforeEach(() => {
  installDomStubs();
  const base = globalThis.document;
  nodes = new Map();
  globalThis.document = {
    ...base,
    getElementById: (id) => (WRITABLE_IDS.has(id) ? sink(id) : base.getElementById(id)),
  };
  state.scene = new THREE.Scene();
  state.pendingFile = null;
});

afterEach(() => {
  flushFrames(4, performance.now() + 5000);
  restoreDomStubs();
  state.scene = null;
  state.structureGroup = null;
  state.groundPlane = null;
  state.legacyDikGroup = null;
  state.csvOverlay = null;
  state.surfaceState = null;
  state.structureKotM = {};
  state.pendingFile = null;
});

/** Önceki karenin analizini sahneye + duruma kur (silinmesi ölçülecek). */
function buildPreviousAnalysis() {
  const structures = new THREE.Group();
  structures.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
  state.scene.add(structures);
  state.structureGroup = structures;

  const ground = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1), new THREE.MeshBasicMaterial());
  state.scene.add(ground);
  state.groundPlane = ground;

  const hints = new THREE.Group();
  hints.name = "hintLayer";
  hints.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial()));
  state.scene.add(hints);

  state.surfaceState = { structures: { chambers: [{ kind: "room" }] }, mapWidthM: 20 };
  state.structureKotM = { "chamber-1": 2.5 };
  sink("structure-list").innerHTML = '<div class="sc-card">ODA 1</div>';
  sink("surface-stats").textContent = "Önceki kare: 3 yapı";
  sink("image-edge-stats").textContent = "Kenar hücresi: 120";
  sink("alarm-badge").style.display = "";
  for (const id of ["btn-deep-scan", "btn-staged-scan", "btn-water-scan", "btn-shape-scan", "cluster-run"]) {
    sink(id).disabled = false;
  }
}

describe("GÖRÜNTÜ — yeni dosya önceki analizi kaldırır", () => {
  it("3B sahne, durum ve paneller BİRLİKTE temizlenir; seçilen dosya korunur", () => {
    buildPreviousAnalysis();
    state.pendingFile = { name: "yeni_kare.png", base64: "data:image/png;base64,AAAA" };
    expect(state.scene.children.length).toBe(3);

    const cleared = clearPreviousImageAnalysis();
    expect(cleared).toBe(true);

    // 3B: yapı grubu, zemin ve ipucu katmanı sahneden kalktı.
    expect(state.scene.getObjectByName("hintLayer")).toBeUndefined();
    expect(state.structureGroup).toBeNull();
    expect(state.groundPlane).toBeNull();
    expect(state.scene.children.length).toBe(0);

    // Durum: analiz sonucu yok.
    expect(state.surfaceState).toBeNull();
    expect(state.structureKotM).toEqual({});

    // SEÇİLEN DOSYA silinmez (yeni kare aynı akıştan çözülecek).
    expect(state.pendingFile).toEqual({ name: "yeni_kare.png", base64: "data:image/png;base64,AAAA" });

    // Paneller: liste boş durumda, istatistik nedeni söylüyor, sayaçlar pasif.
    expect(sink("structure-list").innerHTML).not.toContain("ODA 1");
    expect(sink("structure-list").innerHTML.length).toBeGreaterThan(0);
    expect(sink("surface-stats").textContent).toBe(NEW_IMAGE_NOTE);
    expect(sink("image-edge-stats").textContent).toBe("—");
    expect(sink("alarm-badge").style.display).toBe("none");
    expect(sink("alarm-status").textContent).toContain("analiz yok");
    for (const id of ["btn-deep-scan", "btn-staged-scan", "btn-water-scan", "btn-shape-scan", "cluster-run"]) {
      expect(sink(id).disabled, id).toBe(true);
    }
  });

  it("temizlenecek bir şey yokken gürültü üretmez (idempotent)", () => {
    expect(clearPreviousImageAnalysis()).toBe(false);
    expect(clearPreviousImageAnalysis({ note: "ikinci" })).toBe(false);
    expect(state.scene.children.length).toBe(0);
    expect(sink("surface-stats").textContent).toBe("ikinci");
  });

  it("özel not verilirse istatistik satırı onu yazar", () => {
    buildPreviousAnalysis();
    clearPreviousImageAnalysis({ note: "Kare değişti — yeniden çözün." });
    expect(sink("surface-stats").textContent).toBe("Kare değişti — yeniden çözün.");
  });
});

describe("bağlantı — iki yükleme yolu aynı temizlikten geçer", () => {
  it("files.js iki yolda da `votex:pending-file-set` yayar", async () => {
    const src = await readFile(new URL("../../io/files.js", import.meta.url), "utf8");
    expect(src).toContain('window.dispatchEvent(new CustomEvent("votex:pending-file-set"))');
    // İki giriş noktası da olayı yayar (sürükle-bırak + yerel diyalog).
    expect(src.match(/votex:pending-file-set/g)).toHaveLength(2);
  });

  it("main.js olayda temizliği harita ölçeği önerisinden ÖNCE koşar", async () => {
    const src = await readFile(new URL("../../main.js", import.meta.url), "utf8");
    const at = src.indexOf('window.addEventListener("votex:pending-file-set"');
    expect(at).toBeGreaterThan(-1);
    // Dinleyicinin TAMAMI ölçülür (sabit karakter penceresi, koda eklenen bir
    // yorum yüzünden çağrıyı pencerenin dışında bırakıp testi yanıltıyordu).
    const end = src.indexOf("\n});", at);
    const body = src.slice(at, end > at ? end : at + 1200);
    const clearAt = body.indexOf('clearAnalysisSurface("image")');
    const scaleAt = body.indexOf("suggestScaleForPendingFile()");
    expect(clearAt, "temizlik sözleşmeden çağrılmalı").toBeGreaterThan(-1);
    expect(scaleAt, "ölçek önerisi korunmalı").toBeGreaterThan(-1);
    expect(clearAt).toBeLessThan(scaleAt);
    // Kural tek yerde: main.js kendi temizlik listesini yazmaz.
    expect(body).not.toContain("clearStructures()");
    expect(body).not.toContain("clearPreviousImageAnalysis()");
  });
});
