import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { state } from "../state.js";
import {
  flushFrames,
  installDomStubs,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";
import {
  NON_ANALYSIS_TABS,
  analysisNote,
  analysisSurface,
  analysisTabs,
  clearAnalysisSurface,
  registerAnalysisSurface,
} from "../analysisContract.js";

/**
 * analysisContract.test.js — "YENİ GİRDİ → ÖNCEKİ ANALİZ KALKAR" sözleşmesi.
 *
 * Operatör isteği (0.4.353): kural her sekmede ayrı yazıldığı için üç ayrı
 * sözleşme doğmuş, CSV sekmesi hiçbirine bağlı kalmamıştı. Bu test TEK kaydı
 * (`ui/app/analysisContract.js`) ve HER sekmeyi ölçer:
 *
 *   1. KAPSAM: `index.html`teki her `data-mod` ya kayıtlı bir analiz sekmesidir
 *      ya da `NON_ANALYSIS_TABS`ta GEREKÇESİYLE istisnadır. Yeni sekme sessizce
 *      sözleşme dışında kalamaz.
 *   2. KAYIT: kayıt alanları (etiket, girdi adı, temizleyici) ve kayıtlı
 *      olmayan sekmenin SESSİZCE geçilmemesi (hata).
 *   3. DAVRANIŞ: her sekmede önceki analizin izleri (sahne + paneller + durum)
 *      gerçekten kalkar ve sonuç yuvası NEDENİNİ söyler.
 *   4. GİRDİ YOLU: her sekmenin yeni-girdi fonksiyonu sözleşmenin kapısından
 *      (`clearAnalysisSurface("<sekme>")`) geçer ve temizlik okuma/analizden
 *      ÖNCE koşar.
 *
 * Temizleyicinin KENDİSİ sekmenin modülünde kalır (kopya yok): kayıt
 * `clear: <sekmenin fonksiyonu>` ile yapılır, test bunu da kilitler.
 */

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");
const htmlSrc = read("index.html");

// ── sekmelerin temizleyicileri kayıt için içe aktarılır (main.js gibi) ──
// PANELLER COLLECT AŞAMASINDA, PARALEL YÜKLENİR — neden: bu beş modülün import'u
// tek başına hook'un TAMAMIYDI (ölçüm, 20 yakıcı: hook toplamı 10 003 ms; stub 0).
// Sıralı `await` zinciri 12,4 s'ye çıkıyordu (unifiedPanel 6,3 s + analysisReset
// 3,2 s + recordingPanel 2,9 s; legacyDikPanel/csvPanel aynı bağımlılık grafiğini
// paylaştığı için 0 ms) — o yüzden import'lar PARALEL. Üst düzey `await` işi
// COLLECT aşamasında bitirir; hookTimeout'a hiç binmez. `beforeAll`/`beforeEach`
// içinde kalsaydı (paralel olsa bile) süre hook'a sayılmaya devam ederdi.
// Modüller import ANINDA DOM'a dokunabildiği için taklitler ÖNCE kurulur; her
// test kendi `installSinks()`iyle tazeler, `afterEach` geri alır. Modüller
// birbirinden bağımsız: her biri KENDİ sekmesinin temizleyicisini
// `registerAnalysisSurface` ile kaydeder, sıra anlamlı değil. İddialar değişmiyor.
installDomStubs();
await Promise.all([
  import("../../viewer/analysisReset.js"),
  import("../../hybrid/unifiedPanel.js"),
  import("../../ui/legacyDikPanel.js"),
  import("../../ui/csvPanel.js"),
  import("../../recording/recordingPanel.js"),
]);

// ── DOM taklidi: yazılabilir yuvalar ─────────────────────────
const WRITABLE_IDS = new Set([
  // GÖRÜNTÜ
  "structure-list", "surface-stats", "image-edge-stats", "alarm-status", "alarm-badge",
  "btn-deep-scan", "btn-staged-scan", "btn-water-scan", "btn-shape-scan", "cluster-run",
  // HİBRİT
  "unified-results", "unified-objects", "unified-stats", "unified-cv-report",
  "unified-edge-stats", "unified-sensitivity-count",
  // LEGACY3DMAG
  "legacy-dik-list", "legacy-dik-status", "legacy-2d-map-card", "legacy-2d-map", "legacy-2d-map-meta",
  "legacy-field-summary", "legacy-dik-matrix-product", "btn-legacy-dik-clear",
  "btn-legacy-tomography", "legacy-tomo-controls",
  // CSV VERİ
  "csv-slice-report", "csv-struct-info", "csv-result-summary", "csv-result-state",
  "csv-heatmap-wrap", "csv-heatmap-stats", "csv-quick-tune", "csv-tune-note",
  "csv-tune-new", "csv-autotune-note", "csv-depth-play",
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
    getContext: () => null,
    setAttribute() {},
    removeAttribute() {},
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

let nodes = new Map();
const sink = (id) => {
  if (!nodes.has(id)) nodes.set(id, makeSink(id));
  return nodes.get(id);
};

function installSinks() {
  installDomStubs();
  const base = globalThis.document;
  nodes = new Map();
  globalThis.document = {
    ...base,
    getElementById: (id) => (WRITABLE_IDS.has(id) ? sink(id) : base.getElementById(id)),
  };
}

afterEach(() => {
  try { flushFrames(4, performance.now() + 5000); } catch (_) {}
  restoreDomStubs();
  state.scene = null;
  state.structureGroup = null;
  state.groundPlane = null;
  state.surfaceState = null;
  state.structureKotM = {};
  state.legacyDikGroup = null;
  state.legacyDikResult = null;
  state.legacyDikFileName = null;
  state.csvOverlay = null;
  state.csvStructures = null;
  state.csvSliceReport = null;
});

describe("kapsam — her sekme kayıtlı ya da GEREKÇELİ istisna", () => {
  it("index.html'teki her data-mod sözleşmede karşılık bulur", () => {
    const mods = [...htmlSrc.matchAll(/data-mod="([a-z0-9-]+)"/g)].map((m) => m[1]);
    const tabs = new Set(mods);
    expect(tabs.size).toBeGreaterThan(3);

    const registered = new Set(analysisTabs());
    for (const tab of tabs) {
      const covered = registered.has(tab) || Object.hasOwn(NON_ANALYSIS_TABS, tab);
      expect(covered, `"${tab}" sekmesi ne kayıtlı ne gerekçeli istisna`).toBe(true);
    }
    // Kayıt defterinde index.html'te olmayan bir sekme olmamalı (hayalet kayıt).
    for (const tab of registered) expect(tabs.has(tab), `"${tab}" index.html'te yok`).toBe(true);
  });

  it("her istisna GEREKÇESİNİ taşır (sessiz muafiyet yok)", () => {
    for (const [tab, reason] of Object.entries(NON_ANALYSIS_TABS)) {
      expect(typeof reason, tab).toBe("string");
      expect(reason.trim().length, `${tab} gerekçesi boş`).toBeGreaterThan(20);
    }
  });

  it("beş analiz sekmesi kayıtlı: image · hybrid · legacy · csv · recording", () => {
    expect(new Set(analysisTabs())).toEqual(new Set(["image", "hybrid", "legacy", "csv", "recording"]));
  });
});

describe("kayıt defteri", () => {
  it("her kayıt etiket, girdi adı ve temizleyici taşır", () => {
    for (const tab of analysisTabs()) {
      const surface = analysisSurface(tab);
      expect(surface.tab).toBe(tab);
      expect(surface.label.length).toBeGreaterThan(2);
      expect(surface.inputLabel.length).toBeGreaterThan(2);
      expect(typeof surface.clear).toBe("function");
    }
  });

  it("kayıtlı olmayan sekme SESSİZCE geçilmez", () => {
    expect(() => clearAnalysisSurface("yok-boyle-sekme")).toThrow(/kayıtlı değil/);
    expect(() => analysisNote("yok-boyle-sekme")).toThrow(/kayıtlı değil/);
    expect(analysisSurface("yok-boyle-sekme")).toBeNull();
  });

  it("istisna listesindeki sekme analiz sekmesi olarak kaydedilemez", () => {
    expect(() => registerAnalysisSurface({
      tab: "sys", label: "SİSTEM", clear: () => false,
    })).toThrow(/istisna/);
  });

  it("aynı sekme ikinci kez FARKLI temizleyiciyle kaydedilemez", () => {
    expect(() => registerAnalysisSurface({
      tab: "csv", label: "CSV VERİ", clear: () => false,
    })).toThrow(/ikinci kez/);
  });
});

describe("cümle — tek sözcük kaynağı", () => {
  it("standart cümle nedeni ve sonraki adımı söyler", () => {
    const note = analysisNote("image");
    expect(note).toContain("Yeni görüntü seçildi");
    expect(note).toContain("önceki analiz kaldırıldı");
    expect(note).toContain("3D OLUŞTUR");
  });

  it("girdi ve ipucu çağrı yerinde değiştirilebilir", () => {
    expect(analysisNote("hybrid", { input: "veri yüklendi", hint: "BAŞLAT ile bu dosyayı çözün." }))
      .toBe("Yeni veri yüklendi — önceki analiz kaldırıldı. BAŞLAT ile bu dosyayı çözün.");
    expect(analysisNote("csv", { input: "birim", hint: "Veri yeniden okunuyor…" }))
      .toBe("Yeni birim — önceki analiz kaldırıldı. Veri yeniden okunuyor…");
  });
});

describe("davranış — her sekmede önceki analiz gerçekten kalkar", () => {
  it("GÖRÜNTÜ: sahne + liste + özet + istatistik birlikte temizlenir", () => {
    installSinks();
    state.scene = new THREE.Scene();
    const groups = new THREE.Group();
    groups.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    state.scene.add(groups);
    state.structureGroup = groups;
    const ground = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1), new THREE.MeshBasicMaterial());
    state.scene.add(ground);
    state.groundPlane = ground;
    const hints = new THREE.Group();
    hints.name = "hintLayer";
    state.scene.add(hints);
    state.surfaceState = { structures: { chambers: [{ kind: "room" }] } };
    sink("structure-list").innerHTML = "<div class='sc-card'>ODA 1</div>";
    sink("surface-stats").textContent = "Önceki kare: 3 yapı";

    const cleared = clearAnalysisSurface("image");

    expect(cleared).toBe(true);
    expect(state.scene.children.length).toBe(0);
    expect(state.structureGroup).toBeNull();
    expect(state.groundPlane).toBeNull();
    expect(state.surfaceState).toBeNull();
    expect(sink("structure-list").innerHTML).not.toContain("ODA 1");
    expect(sink("surface-stats").textContent).toContain("önceki analiz kaldırıldı");
  });

  it("HİBRİT: 2D harita, obje listesi, özet ve 3B sahne birlikte kalkar", () => {
    installSinks();
    state.scene = new THREE.Scene();
    const unified = new THREE.Group();
    unified.name = "unifiedScene";
    unified.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    state.scene.add(unified);
    sink("unified-objects").innerHTML = "<div class='obj-row'>mezar 2.1 m</div>";
    sink("unified-stats").innerHTML = "<div>güçlü 2 · orta 1</div>";
    sink("unified-cv-report").innerHTML = "<div>rapor</div>";

    const cleared = clearAnalysisSurface("hybrid");

    expect(cleared, "sahne temizliği sonuç sayılmalı").toBe(true);
    expect(state.scene.getObjectByName("unifiedScene")).toBeUndefined();
    expect(sink("unified-objects").innerHTML).toBe("");
    expect(sink("unified-stats").innerHTML).toBe("");
    expect(sink("unified-edge-stats").textContent).toContain("önceki analiz kaldırıldı");
  });

  it("LEGACY3DMAG: liste + 2D harita + seçim + sonuç durumu birlikte kalkar", () => {
    installSinks();
    state.scene = new THREE.Scene();
    state.legacyDikResult = {
      shapes: [{ id: "s1" }],
      scanSteps: [{ index: 1 }],
      matrixRows: 5,
      matrixCols: 3,
    };
    state.legacyDikFileName = "eski_dik.json";
    state.legacyDikRawContent = "{\"eski\":true}";
    state.legacyFieldModel = { points: [{ x: 0, y: 0 }] };
    state.legacy2dMapModel = { rows: 5, cols: 3, cells: 15 };
    sink("legacy-dik-list").innerHTML = "<div class='legacy-dik-row'>ADIM 1 · oda</div>";
    sink("legacy-dik-status").textContent = "Eski dosya çözüldü — 15 adım";
    sink("legacy-2d-map-card").hidden = false;

    const cleared = clearAnalysisSurface("legacy");

    expect(cleared).toBe(true);
    expect(sink("legacy-dik-list").innerHTML).toBe("");
    expect(state.legacyDikResult).toBeNull();
    expect(state.legacyDikFileName).toBeNull();
    expect(state.legacyFieldModel).toBeNull();
    expect(state.legacy2dMapModel).toBeNull();
    expect(sink("legacy-2d-map-card").hidden).toBe(true);
    expect(sink("btn-legacy-dik-clear").disabled).toBe(true);
  });

  it("CSV VERİ: 3B katman + dilim raporu + yapı kartı + sonuç satırı kalkar", () => {
    installSinks();
    state.scene = new THREE.Scene();
    const overlay = new THREE.Group();
    overlay.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    state.scene.add(overlay);
    state.csvOverlay = overlay;
    state.csvStructures = { chambers: [{ kind: "room" }], tunnels: [], metals: [] };
    state.csvSliceReport = { slices: [{ index: 1, count: 12 }] };
    state.csvHighlightDet = { type: "chamber", idx: 0 };
    sink("csv-slice-report").innerHTML = "<div class='slice-row'>1. dilim · 1 oda</div>";
    sink("csv-struct-info").innerHTML = "<div>ODA 1</div>";
    sink("csv-heatmap-wrap").style.display = "";
    sink("csv-result-summary").innerHTML = "12 nokta · 1 oda";

    const cleared = clearAnalysisSurface("csv");

    expect(cleared).toBe(true);
    expect(state.csvOverlay).toBeNull();
    expect(state.scene.children.includes(overlay)).toBe(false);
    expect(state.csvStructures).toBeNull();
    expect(state.csvSliceReport).toBeNull();
    expect(state.csvHighlightDet).toBeNull();
    expect(sink("csv-slice-report").innerHTML).toBe("");
    expect(sink("csv-slice-report").style.display).toBe("none");
    expect(sink("csv-struct-info").innerHTML).toBe("");
    expect(sink("csv-heatmap-wrap").style.display).toBe("none");
    expect(sink("csv-result-summary").innerHTML).toContain("önceki analiz kaldırıldı");
    expect(sink("csv-result-state").textContent).toBe("Bekleniyor");
  });

  it("her sekme kendi modülünün temizleyicisini kaydeder (kopya yok)", () => {
    const expected = {
      image: read("ui", "viewer", "analysisReset.js"),
      hybrid: read("ui", "hybrid", "unifiedPanel.js"),
      legacy: read("ui", "ui", "legacyDikPanel.js"),
      csv: read("ui", "ui", "csvPanel.js"),
      recording: read("ui", "recording", "recordingPanel.js"),
    };
    const clearNames = {
      image: "clear: clearPreviousImageAnalysis",
      hybrid: "clear: invalidateAnalysisDisplay",
      legacy: "clear: clearLegacyDikPanel",
      csv: "clear: clearCsvAnalysis",
      recording: "clear: clearRecordingAnalysis",
    };
    for (const [tab, src] of Object.entries(expected)) {
      expect(src, tab).toContain("registerAnalysisSurface({");
      expect(src, tab).toContain(`tab: "${tab}"`);
      expect(src, tab).toContain(clearNames[tab]);
    }
  });
});

describe("girdi yolu — temizlik okumadan/analizden ÖNCE ve tek kapıdan", () => {
  const paths = [
    {
      tab: "image",
      file: ["ui", "main.js"],
      fn: 'window.addEventListener("votex:pending-file-set"',
      clear: 'clearAnalysisSurface("image")',
      after: "suggestScaleForPendingFile()",
    },
    {
      tab: "hybrid",
      file: ["ui", "hybrid", "unifiedPanel.js"],
      fn: "function applyImage(",
      clear: "clearAnalysisSurface('hybrid'",
      after: "const frame = frameForImage(img)",
    },
    {
      tab: "legacy",
      file: ["ui", "ui", "legacyDikPanel.js"],
      fn: "export async function analyzeLegacyContent(",
      clear: 'clearAnalysisSurface("legacy")',
      after: "readLegacyAnalyzeInputs()",
    },
    {
      tab: "csv",
      file: ["ui", "ui", "csvPanel.js"],
      fn: "async function pickCsv()",
      clear: 'clearAnalysisSurface("csv")',
      after: "analyzeCsv(content, fileName)",
    },
    {
      tab: "recording",
      file: ["ui", "recording", "recordingPanel.js"],
      fn: 'input.addEventListener("change"',
      clear: 'clearAnalysisSurface("recording")',
      // Girdi işleyicisi paylaşılan koşucuya devreder (metraj değişiminde de
      // aynı yol koşar); koşucunun `analyzeRecording` çağırdığı ayrıca kilitli.
      after: "runAnalysis(",
    },
  ];

  for (const path of paths) {
    it(`${path.tab}: yeni girdi önce temizler, sonra okur`, () => {
      const src = read(...path.file);
      const at = src.indexOf(path.fn);
      expect(at, `${path.fn} bulunmalı`).toBeGreaterThan(-1);
      const body = src.slice(at, at + 2600);
      const clearAt = body.indexOf(path.clear);
      const afterAt = body.indexOf(path.after);
      expect(clearAt, `${path.tab} temizliği sözleşmeden çağrılmalı`).toBeGreaterThan(-1);
      expect(afterAt, `${path.after} bulunmalı`).toBeGreaterThan(-1);
      expect(clearAt).toBeLessThan(afterAt);
    });
  }

  it("kayıt analizi koşucusu üretim zincirini çağırır (ikinci yol yok)", () => {
    const src = read("ui", "recording", "recordingPanel.js");
    const at = src.indexOf("async function runAnalysis(");
    expect(at).toBeGreaterThan(-1);
    const body = src.slice(at, at + 700);
    expect(body).toContain("analyzeRecording({");
  });

  it("görüntü girdisi HİBRİT'i de geçersiz kılar (aynı kareyi okur)", () => {
    // HİBRİT aynı görüntüyü girdi olarak okur: yalnız GÖRÜNTÜ temizlenince
    // operatör "yeni kare + eski objeler" görüyordu (2D harita, obje listesi,
    // 3B sahne önceki kareden kalıyordu).
    const src = read("ui", "main.js");
    const at = src.indexOf('window.addEventListener("votex:pending-file-set"');
    expect(at).toBeGreaterThan(-1);
    const body = src.slice(at, at + 1400);
    expect(body).toContain('clearAnalysisSurface("image")');
    // Kayıt yoksa (modül yüklenmediyse) çizilmiş bir HİBRİT sonucu da yoktur;
    // yine de adı SESSİZCE geçilmez — kayıt kontrolü açıkça yazılır.
    expect(body).toContain('analysisSurface("hybrid")');
    expect(body).toContain('clearAnalysisSurface("hybrid")');
    expect(body.indexOf('clearAnalysisSurface("hybrid")'))
      .toBeLessThan(body.indexOf("suggestScaleForPendingFile()"));
  });

  it("arşiv açma da girdi yoludur: önceki analiz arşiv sonucundan ÖNCE kalkar", () => {
    // `pendingFile` doğrudan yazıldığı için dosya seçicideki olay yayılmaz —
    // temizlik çağrılmazsa yeni harita eski objelerle açılıyordu.
    const src = read("ui", "ui", "archive.js");
    const at = src.indexOf("async function openEntry(");
    expect(at).toBeGreaterThan(-1);
    const body = src.slice(at, at + 3200);
    expect(body).toContain('clearAnalysisSurface("image")');
    expect(body).toContain('clearAnalysisSurface("hybrid")');
    expect(body.indexOf('clearAnalysisSurface("image")'))
      .toBeLessThan(body.indexOf("applySurfaceFn(surface"));
  });

  it("CSV'nin TÜM girdi yolları sözleşmeden geçer (seçim + toplu yükleme + birim)", () => {
    const src = read("ui", "ui", "csvPanel.js");
    for (const fn of ["async function pickCsv()", "export async function loadDataFiles(", "async function reparseWithUnit("]) {
      const at = src.indexOf(fn);
      expect(at, fn).toBeGreaterThan(-1);
      expect(src.slice(at, at + 1600), fn).toContain("clearAnalysisSurface(\"csv\"");
    }
  });
});
