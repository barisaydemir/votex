/**
 * stageHudDepthFocus.test.js — CANLI 3D odak ölçeğinin ÇİZİMİ (gerçek HUD kodu).
 *
 * Ölçülen iddialar:
 *  - Bant seçimin alt/üst derinliğine oturur; yüzdeler çubuğun ETKİN aralığından.
 *  - Gövde çentikleri her ayrı derinlikte; iç çentikler yazılı, uçlar bant yazısında.
 *  - Ölçek, çubuğun varsayılan aralığından DERİN seçimde çubuğu büyütür (bant kırpılmaz).
 *  - Marker hedefin (aralık ortası) hizasında; ölçek kaldırılınca geri döner.
 *  - Model `visible:false` ise hiç çizilmez.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { state } from "../../app/state.js";
import {
  clearStageDepthFocus,
  setStageDepthFocus,
  setStageHudVisible,
  updateStageHud,
} from "../stageHud.js";
import { depthScaleForFocus } from "../../live/liveDepthScale.js";
import { focusCameraForDepths } from "../../live/liveFocusCamera.js";

const HUD_IDS = [
  "viewer",
  "stage-hud",
  "stage-compass-tape",
  "stage-compass-deg",
  "stage-compass-card",
  "stage-depth-rail",
  "stage-depth-ticks",
  "stage-depth-focus",
  "stage-depth-band",
  "stage-depth-focus-ticks",
  "stage-focus-caption",
  "stage-focus-legend",
  "stage-depth-marker",
  "stage-depth-readout",
  "placeholder",
];

function makeEl(id) {
  const el = {
    id,
    textContent: "",
    title: "",
    style: {},
    dataset: {},
    children: [],
    _visible: false,
    classList: {
      toggle(name, on) {
        if (name === "visible") el._visible = !!on;
      },
      add() {},
      remove() {},
      contains: () => false,
    },
    setAttribute() {},
    appendChild(child) {
      el.children.push(child);
      return child;
    },
  };
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => html,
    set: (value) => { html = String(value ?? ""); },
  });
  return el;
}

let els = {};
let saved = null;

function installHudDom() {
  saved = {
    document: globalThis.document,
    camera: state.camera,
    controls: state.controls,
    surfaceState: state.surfaceState,
    selectedStructureId: state.selectedStructureId,
    structureTargets: state.structureTargets,
  };
  els = {};
  for (const id of HUD_IDS) els[id] = makeEl(id);
  globalThis.document = { getElementById: (id) => els[id] || null };
  // Kamera: pusula yalnız yön okur; ölçüm için kuzeye bakan sahte kamera yeter.
  state.camera = {
    fov: 50,
    position: { x: 0, y: 10, z: 0 },
    getWorldDirection: (target) => target.set(0, 0, -1),
  };
  state.controls = { target: { x: 0, y: 0, z: 0 } };
  state.surfaceState = null;
  state.selectedStructureId = null;
  state.structureTargets = {};
}

afterEach(() => {
  if (!saved) return;
  // Ölçek önce (DOM hâlâ kurulu) bırakılır, sonra ortam geri verilir.
  clearStageDepthFocus();
  globalThis.document = saved.document;
  state.camera = saved.camera;
  state.controls = saved.controls;
  state.surfaceState = saved.surfaceState;
  state.selectedStructureId = saved.selectedStructureId;
  state.structureTargets = saved.structureTargets;
  saved = null;
});

/** Yüzde değerini sayıya çevir (`"13.33%"` → 13.33). */
const pct = (value) => Number.parseFloat(String(value ?? ""));

function scaleOf(depths) {
  return depthScaleForFocus(focusCameraForDepths(depths), depths);
}

beforeEach(() => {
  installHudDom();
  // Önceki testten kalan ölçek yeni DOM'a taşınmasın.
  clearStageDepthFocus();
});

describe("CANLI 3D odak ölçeği çizimi", () => {
  it("bant seçimin derinlik sınırlarına oturur, çentikler her gövdede", () => {
    setStageHudVisible(true);
    setStageDepthFocus(scaleOf([1.2, 2.0, 3.0]));
    // Varsayılan çubuk aralığı 15 m (yüzey yok): %8 ve %20.
    expect(pct(els["stage-depth-band"].style.top)).toBeCloseTo((1.2 / 15) * 100, 1);
    expect(pct(els["stage-depth-band"].style.height)).toBeCloseTo((1.8 / 15) * 100, 1);
    expect(els["stage-depth-focus"].style.display || "").not.toBe("none");
    // 3 çentik: uçlar (1.2 / 3.0) yazısız, orta çentik yazılı.
    expect(els["stage-depth-focus-ticks"].innerHTML.match(/stage-focus-tick/g)).toHaveLength(3);
    expect(els["stage-depth-focus-ticks"].innerHTML).toContain("2.0 m");
    expect(els["stage-depth-focus-ticks"].innerHTML).not.toContain("1.2 m");
    expect(els["stage-focus-caption"].textContent).toBe("3 gövde · 1.2 m–3.0 m");
    // Marker aralığın ORTASINDA (hedef derinliği).
    expect(pct(els["stage-depth-marker"].style.top)).toBeCloseTo((2.1 / 15) * 100, 1);
  });

  it("çubuk varsayılan aralıktan derin seçimde BÜYÜR (bant kırpılmaz)", () => {
    setStageHudVisible(true);
    setStageDepthFocus(scaleOf([2, 20]));
    // Aralık 15 değil 20 m: bant %10–%100, çubuk dibi tam seçimin en derini.
    expect(pct(els["stage-depth-band"].style.top)).toBeCloseTo(10, 1);
    expect(pct(els["stage-depth-band"].style.height)).toBeCloseTo(90, 1);
    expect(els["stage-depth-ticks"].dataset.range.startsWith("20:")).toBe(true);
    expect(els["stage-focus-caption"].textContent).toBe("2 gövde · 2.0 m–20.0 m");
  });

  it("çok çentikte yazı basılmaz, bant yazısı kalır", () => {
    setStageHudVisible(true);
    setStageDepthFocus(scaleOf([1, 3, 5, 7, 9]));
    expect(els["stage-depth-focus-ticks"].innerHTML).not.toContain("<b>");
    expect(els["stage-focus-caption"].textContent).toBe("5 gövde · 1.0 m–9.0 m");
  });

  it("kısa form açıklaması odak bırakılınca kalkar", () => {
    setStageHudVisible(true);
    els["viewer"].clientWidth = 200;
    els["stage-depth-focus"].clientHeight = 480;
    const depths = [1.6, 1.7, 1.8, 1.9];
    setStageDepthFocus(scaleOf(depths));
    expect(els["stage-focus-legend"].style.display).not.toBe("none");
    clearStageDepthFocus();
    expect(els["stage-focus-legend"].style.display).toBe("none");
    // Tek kümeli (kısa form yok) seçimde de açıklama yazılmaz.
    els["viewer"].clientWidth = 200;
    setStageDepthFocus(scaleOf([1.0, 3.0]));
    expect(els["stage-focus-legend"].style.display).toBe("none");
  });

  it("ölçek kaldırılınca bant gizlenir ve marker hedefe döner", () => {
    setStageHudVisible(true);
    state.controls.target.y = -2.4;
    setStageDepthFocus(scaleOf([1, 2, 3]));
    expect(els["stage-depth-band"].style.top).toBeTruthy();
    clearStageDepthFocus();
    expect(els["stage-depth-focus"].style.display).toBe("none");
    // Marker artık bakış hedefinin derinliğinde (odak seçimi yok).
    expect(pct(els["stage-depth-marker"].style.top)).toBeCloseTo((2.4 / 15) * 100, 1);
  });

  it("tek derinlikli model GÖSTERİLMEZ (uydurma bant yok)", () => {
    setStageHudVisible(true);
    setStageDepthFocus(scaleOf([2.4, 2.4]));
    expect(els["stage-depth-focus"].style.display).toBe("none");
    expect(els["stage-depth-band"].style.top).toBeUndefined();
  });

  it("dar bantta çentikler KÜMELENİR: az çizgi + ×N etiketi", () => {
    setStageHudVisible(true);
    // Çubuk 480 px / varsayılan aralık 15 m → 32 px/m; 0,1 m = 3,2 px.
    els["stage-depth-focus"].clientHeight = 480;
    const depths = [1.6, 1.7, 1.8, 1.9, 2.0, 2.1, 2.2];
    setStageDepthFocus(scaleOf(depths));
    const html = els["stage-depth-focus-ticks"].innerHTML;
    // 7 ayrı derinlik 19 px'lik banda sığmaz: tek küme çizilir.
    expect(html.match(/stage-focus-tick/g)).toHaveLength(1);
    expect(html).toContain('data-cluster="7"');
    expect(html).toContain("×7");
    expect(html).toContain("clustered");
    // Etiket GÖVDE sayısını da yazar (7 ayrı derinlik, 7 gövde).
    expect(html).toContain('data-bodies="7"');
    expect(html).toContain("7 gövde");
    // Küme ortalaması 1,9 m'de; bant yazısı gövde sayısını yine söyler.
    expect(pct(els["stage-depth-band"].style.top)).toBeCloseTo((1.6 / 15) * 100, 1);
    expect(els["stage-focus-caption"].textContent).toBe("7 gövde · 1.6 m–2.2 m");
  });

  it("dar tuvalde (230 px altı) yazı KISALIR, sayılar aynı kalır", () => {
    setStageHudVisible(true);
    els["viewer"].clientWidth = 200;
    els["stage-depth-focus"].clientHeight = 480;
    const depths = [1.6, 1.7, 1.8, 1.9, 2.0, 2.1, 2.2];
    setStageDepthFocus(scaleOf(depths));
    const html = els["stage-depth-focus-ticks"].innerHTML;
    expect(html).toContain("<b>×7·7</b>");
    // YALNIZ yazı kısalır; ipucu (title) tam bilgiyi taşımaya devam eder.
    expect(html).not.toContain("gövde</b>");
    // Kısa formun anlamı TEK bir açıklama satırında (her kümeye ayrı yazı yok).
    // İki satır (ölçüldü: tek satır 200 px tuvalde kenara dayanıyordu).
    expect(els["stage-focus-legend"].textContent).toBe("×a·b =\na derinlik · b gövde");
    expect(els["stage-focus-legend"].style.display).not.toBe("none");
    // Aynı seçim GENİŞ tuvalde tam yazıyı geri alır (anahtar tuvali taşır).
    els["viewer"].clientWidth = 600;
    setStageDepthFocus(scaleOf(depths));
    expect(els["stage-depth-focus-ticks"].innerHTML).toContain("7 gövde");
    // Geniş tuvalde kısa forma gerek yok → açıklama satırı da yok.
    expect(els["stage-focus-legend"].style.display).toBe("none");
  });

  it("çubuk yüksekliği okunamazsa nominal yükseklikle gruplanır (başsız DOM)", () => {
    setStageHudVisible(true);
    // clientHeight yok → nominal 480 px; 0,2 m = 6,4 px.
    const depths = [1.6, 1.7, 1.8, 2.4];
    setStageDepthFocus(scaleOf(depths));
    const html = els["stage-depth-focus-ticks"].innerHTML;
    // 1,6–1,8 tek küme; 2,4 ayrı (0,6 m = 19,2 px > 16 px).
    expect(html.match(/stage-focus-tick/g)).toHaveLength(2);
    expect(html).toContain('data-cluster="3"');
    expect(html).toContain('data-cluster="1"');
  });

  it("aynı model her karede yeniden basılmaz (DOM kimliği korunur)", () => {
    setStageHudVisible(true);
    const model = scaleOf([1, 3]);
    setStageDepthFocus(model);
    const first = els["stage-depth-focus-ticks"].innerHTML;
    updateStageHud(true);
    expect(els["stage-depth-focus-ticks"].innerHTML).toBe(first);
    // Yeni seçim (farklı çentik) DOM'u tazeler.
    setStageDepthFocus(scaleOf([1, 5]));
    expect(els["stage-depth-focus-ticks"].innerHTML).not.toBe(first);
  });
});
