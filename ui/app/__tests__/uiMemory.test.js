import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { moduleFoldGroups } from "../appMode.js";
import { applyRightPanelFoldMemory, initTreeAnimations } from "../../ui/treeAnimate.js";
import {
  bindUiMemoryDiagnostics,
  bindUiMemoryReset,
  UI_MEMORY_DIAG_BUTTON_ID,
  UI_MEMORY_DUMP_ID,
  UI_MEMORY_NOTE_ID,
  UI_MEMORY_RESET_BUTTON_ID,
  UI_MEMORY_TREE_ID,
  currentUiMemoryDiagnosticText,
  uiMemoryDiagnosticLines,
  uiMemoryDiagnosticText,
  uiMemoryResetNote,
} from "../../ui/uiMemoryControl.js";
import {
  INTEL_FOLD_ATTR,
  normaliseHybridFrame,
  normaliseHybridHeatOpacity,
  normaliseHybridTierFilter,
  normaliseLivePlanAzimuth,
  normalizeUiMemory,
  panelFoldKey,
  clearUiMemory,
  readUiMemory,
  rememberedFoldOpen,
  rememberHeatOpacity,
  rememberHybridFrame,
  rememberHybridWorld,
  rememberRecordingFrame,
  normaliseRecordingAutoFrame,
  normaliseRecordingSurface,
  HIDDEN_RECORD_NAME_LIMIT,
  hiddenRecordNames,
  normaliseHiddenRecordNames,
  rememberHiddenRecordName,
  RECORDING_APPROVAL_MAX_RECORDINGS,
  rememberRecordingApprovals,
  rememberRecordingAutoFrame,
  rememberRecordingSurface,
  normaliseLiveMiniTurnSec,
  rememberIntelFold,
  rememberLiveMiniMode,
  rememberLiveMiniTurnSeconds,
  rememberLivePlanAzimuth,
  rememberLiveScanUp,
  rememberTierFilter,
  rememberModule,
  resolveStartModule,
  UI_MEMORY_MAX_FOLDS,
  UI_MEMORY_STORAGE_KEY,
  writeUiMemory,
} from "../uiMemory.js";
import {
  normaliseLiveCards,
  normaliseLiveFolds,
  readUiMemory,
  rememberedLiveCard,
  rememberedLiveFoldOpen,
  rememberLiveAutoInterval,
  rememberExportFolder,
  rememberLiveMiniMerged,
  rememberLiveCard,
  rememberLivePlacementNote,
  rememberLiveFold,
  rememberLiveMergeClasses,
} from "../uiMemory.js";

/** Geçerli (boş) bellek — HİBRİT görünüm alanlarıyla birlikte. */
const EMPTY_MEMORY = Object.freeze({
  module: null,
  intelFolds: {},
  hybridWorld: null,
  hybridFrame: null,
  recordingFrame: null,
  // KAYIT ANALİZİ otomatik kadraj; kayıt yoksa AÇIK.
  recordingAutoFrame: true,
  // KAYIT ANALİZİ manyetik yüzey görünürlüğü; kayıt yoksa AÇIK.
  recordingSurface: true,
  hybridTierFilter: null,
  hybridHeatOpacity: null,
  livePlanAzimuth: null,
  liveScanUp: false,
  liveShotArea: null,
  liveShotMode: "moving",
  liveMiniTurnSeconds: null,
  // CANLI 3D 3B önizleme kipi (`side` · `orbit` · `target`); kayıt yoksa `null`.
  liveMiniMode: null,
  // CANLI 3D "tek 3B ekran" (sağdaki 3B kartı gizli); kayıt yoksa AÇIK.
  liveMiniMerged: true,
  // CANLI 3D eş zamanlı analiz aralığı tercihi (ms); kayıt yoksa `null`.
  liveAutoInterval: null,
  // CANLI 3D birleştirme sınıfları: boşluk sınıfları ve metal AÇIK, bina modu KAPALI.
  liveMergeClasses: { void: true, tunnel: true, room: true, building: false, metal: true },
  // Dönüş bant sınırları (dönüş cümlesi bandı) — `live/targetGuidance` doğrular.
  guidanceBands: [12, 35, 110, 140],
  // Sahada biriken ölçüm halkası (varsayılan: boş).
  guidanceSamples: [],
  // CANLI 3D yerleşim teşhis satırı; kayıt yoksa AÇIK.
  livePlacementNote: true,
  // CANLI 3D 🎯 otomatik kadraj; kayıt yoksa AÇIK.
  liveAutoRefit: true,
  // LİTE tablet aktarım klasörü (USB); kayıt yoksa `null`.
  exportFolder: null,
});

const memoryOf = (patch = {}) => ({ ...EMPTY_MEMORY, ...patch });

/**
 * LİTE aktarım klasörü belleği: seçilen USB klasörü oturumlar arası durur;
 * boş kayıt yol UYDURMAZ (klasör seçilmemiş sayılır) ve bozuk depo çökertmez.
 */
const exportFolderStorage = () => {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
};

it("aktarım klasörünü hatırlar, boş kayıttan yol uydurmaz", () => {
  const storage = exportFolderStorage();
  rememberExportFolder("  D:\\USB  ", storage);
  expect(readUiMemory(storage).exportFolder).toBe("D:\\USB");
  rememberExportFolder("", storage);
  expect(readUiMemory(storage).exportFolder).toBe(null);
  const broken = { getItem: () => "{bozuk", setItem: () => {}, removeItem: () => {} };
  expect(readUiMemory(broken).exportFolder).toBe(null);
});

/**
 * uiMemory.test.js — arayüz belleğini ölçer: son seçilen sekme ve sağ panel
 * bölümlerinin açık/kapalı durumu oturumlar arası hatırlanır.
 *
 * Neden gerekli: uygulama her açılışta varsayılan modüle dönüyor ve sağ panelin
 * tüm bölümlerini kapatıyordu; operatör aynı bölümleri her seferinde yeniden
 * açıyordu. Sözleşme: bellek KULLANICI TERCİHİDİR — kayıt yoksa/bozuksa bugünkü
 * davranış korunur (varsayılan sekme, kapalı bölümler), uydurma durum yok.
 *
 * Ölçülen kurallar:
 *   1. Bozuk kayıt (null/dizi/yanlış tip/boş anahtar) geçerli belleğe indirgenir;
 *      boolean olmayan katlanma durumu uydurulmaz, kayıt sınırsız büyümez.
 *   2. Kayıtlı sekme bu derlemede izinliyse açılır, değilse varsayılana düşer.
 *   3. Depo kapalı/erişilemezse okuma varsayılana düşer, yazma sessiz geçer.
 *   4. GERÇEK yol (ui/ui/treeAnimate.js → initTreeAnimations) kaydı uygular ve
 *      toggle'da yazar; index.html bölümleri TEK ve kararlı anahtar taşır.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const INDEX_HTML = readFileSync(resolve(ROOT, "index.html"), "utf8");
const RAIL_SRC = readFileSync(resolve(ROOT, "ui/modules/rail.js"), "utf8");
const TREE_SRC = readFileSync(resolve(ROOT, "ui/ui/treeAnimate.js"), "utf8");

/** Sağ panelde hatırlanan bölümler (markup anahtarları — değişirse test kırılır). */
const EXPECTED_FOLD_KEYS = [
  "detections",
  "ratios",
  "structures",
  "dta-hints",
  "timeseries",
  "filter",
  "cluster",
  "alarm",
  "batch-dta",
  // LEGACY3DMAG sağ panel raporu (Artemis): obje/oran/yapı bölümleri.
  "legacy-intel-objects",
  "legacy-intel-ratios",
  "legacy-intel-structures",
];

function fakeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
}

let savedGlobals = null;

beforeEach(() => {
  savedGlobals = { document: globalThis.document, localStorage: globalThis.localStorage };
});

afterEach(() => {
  globalThis.document = savedGlobals?.document;
  globalThis.localStorage = savedGlobals?.localStorage;
  vi.resetModules();
});

describe("uiMemory — kayıt normalizasyonu", () => {
  it("bozuk girdiyi geçerli belleğe indirger", () => {
    expect(normalizeUiMemory(null)).toEqual(EMPTY_MEMORY);
    expect(normalizeUiMemory("hybrid")).toEqual(EMPTY_MEMORY);
    expect(normalizeUiMemory([])).toEqual(EMPTY_MEMORY);
    expect(normalizeUiMemory({ module: 42, intelFolds: "x" })).toEqual(EMPTY_MEMORY);
    expect(normalizeUiMemory({ module: "  csv  " })).toEqual(memoryOf({ module: "csv" }));
  });

  it("katlanma durumunda yalnız boolean kabul edilir, boş anahtar atlanır", () => {
    const out = normalizeUiMemory({
      intelFolds: { structures: true, alarm: false, filter: "açık", "  ": true, " x ": 1 },
    });
    expect(out.intelFolds).toEqual({ structures: true, alarm: false });
  });

  it("kayıt sınırsız büyümez", () => {
    const big = {};
    for (let i = 0; i < UI_MEMORY_MAX_FOLDS + 20; i++) big[`f${i}`] = true;
    expect(Object.keys(normalizeUiMemory({ intelFolds: big }).intelFolds).length).toBe(
      UI_MEMORY_MAX_FOLDS
    );
  });

  it("panelFoldKey işaretten okur", () => {
    expect(panelFoldKey({ dataset: { panelFold: " structures " } })).toBe("structures");
    expect(panelFoldKey({ dataset: {} })).toBe(null);
    expect(panelFoldKey(null)).toBe(null);
    expect(INTEL_FOLD_ATTR).toBe("data-panel-fold");
  });
});

describe("uiMemory — isim penceresinden gizlenen adlar", () => {
  it("kırpar, tekrari atar (tr küçük harf), bozuk girdiyi ve sınırı süzer", () => {
    expect(normaliseHiddenRecordNames([" deneme 4 ", "DENEME 4", "", 42, "kaya"])).toEqual([
      "deneme 4",
      "kaya",
    ]);
    expect(normaliseHiddenRecordNames(null)).toEqual([]);
    const many = Array.from({ length: HIDDEN_RECORD_NAME_LIMIT + 5 }, (_, i) => `ad ${i}`);
    expect(normaliseHiddenRecordNames(many)).toHaveLength(HIDDEN_RECORD_NAME_LIMIT);
  });

  it("kayıt yoksa gizli ad YOKTUR (varsayılan boş, alan uydurulmaz)", () => {
    expect(normalizeUiMemory({}).hiddenRecordNames).toBeUndefined();
    expect(hiddenRecordNames(fakeStorage())).toEqual([]);
  });

  it("rememberHiddenRecordName adı kalıcı yazar; aynı adı iki kez yazmaz", () => {
    const storage = fakeStorage();
    rememberHiddenRecordName("deneme 4", storage);
    rememberHiddenRecordName("DENEME 4", storage);
    rememberHiddenRecordName("kaya", storage);
    expect(hiddenRecordNames(storage)).toEqual(["deneme 4", "kaya"]);
  });
});

describe("uiMemory — okuma/yazma", () => {
  it("yoksa/bozuksa varsayılana döner, patlamaz", () => {
    expect(readUiMemory(fakeStorage())).toEqual(EMPTY_MEMORY);
    expect(readUiMemory(fakeStorage({ [UI_MEMORY_STORAGE_KEY]: "{bozuk" }))).toEqual(EMPTY_MEMORY);
    expect(readUiMemory(null)).toEqual(EMPTY_MEMORY);
  });

  it("sekme ve katlanma durumu gidiş-dönüş yapar", () => {
    const storage = fakeStorage();
    rememberModule("hybrid", storage);
    rememberIntelFold("structures", true, storage);
    rememberIntelFold("alarm", false, storage);
    expect(readUiMemory(storage)).toEqual(
      memoryOf({ module: "hybrid", intelFolds: { structures: true, alarm: false } })
    );
    // Boş anahtar kaydı bozmaz (önceki durum korunur).
    expect(rememberIntelFold("  ", true, storage)).toEqual(readUiMemory(storage));
  });

  it("sıfırlama kaydı siler (depo kapalı olsa da patlamaz)", () => {
    const storage = fakeStorage();
    rememberModule("hybrid", storage);
    rememberIntelFold("structures", true, storage);
    expect(clearUiMemory(storage)).toEqual(EMPTY_MEMORY);
    expect(storage.store.has(UI_MEMORY_STORAGE_KEY)).toBe(false);
    expect(readUiMemory(storage)).toEqual(EMPTY_MEMORY);
    const throwing = { removeItem: () => { throw new Error("kapalı"); } };
    expect(() => clearUiMemory(throwing)).not.toThrow();
  });

  it("mini görünüm kipi gidiş-dönüş yapar (bozuk kayıt null)", () => {
    const storage = fakeStorage();
    rememberLiveMiniMode("target", storage);
    expect(readUiMemory(storage).liveMiniMode).toBe("target");
    // Kip sözlüğü `liveMiniView`te: burada yalnız saklama biçimi (dizge) korunur.
    rememberLiveMiniMode("  SIDE  ", storage);
    expect(readUiMemory(storage).liveMiniMode).toBe("side");
    // Bozuk/eksik değer kaydı TEMİZLER: uydurma kip saklanmaz.
    rememberLiveMiniMode(5, storage);
    expect(readUiMemory(storage).liveMiniMode).toBe(null);
    rememberLiveMiniMode("", storage);
    expect(readUiMemory(storage).liveMiniMode).toBe(null);
  });

  it("tek 3B ekran varsayılan AÇIK; yalnız gerçek false kartı geri getirir", () => {
    const storage = fakeStorage();
    // İlk açılış: kart GİZLİ (tek 3B ekran) — operatör istedi, 0.4.548.
    expect(readUiMemory(storage).liveMiniMerged).toBe(true);
    rememberLiveMiniMerged(false, storage);
    expect(readUiMemory(storage).liveMiniMerged).toBe(false);
    rememberLiveMiniMerged(true, storage);
    expect(readUiMemory(storage).liveMiniMerged).toBe(true);
    // Dizge/sayı "kartı geri getir" sayılmaz: birleşik kalır (varsayılan korunur).
    rememberLiveMiniMerged("false", storage);
    expect(readUiMemory(storage).liveMiniMerged).toBe(true);
  });

  it("eş zamanlı analiz aralığı tercihi gidiş-dönüş yapar (bozuk kayıt null)", () => {
    const storage = fakeStorage();
    rememberLiveAutoInterval(5000, storage);
    expect(readUiMemory(storage).liveAutoInterval).toBe(5000);
    rememberLiveAutoInterval("2500", storage);
    expect(readUiMemory(storage).liveAutoInterval).toBe(2500);
    // Bozuk/eksik değer kaydı TEMİZLER: uydurma aralık saklanmaz.
    rememberLiveAutoInterval("abc", storage);
    expect(readUiMemory(storage).liveAutoInterval).toBe(null);
    rememberLiveAutoInterval(0, storage);
    expect(readUiMemory(storage).liveAutoInterval).toBe(null);
  });

  it("birleştirme sınıfları gidiş-dönüş yapar (yalnız false kapatır)", () => {
    const storage = fakeStorage();
    // Kayıt yok: boşluk sınıfları ve metal açık, bina modu kapalı.
    expect(readUiMemory(storage).liveMergeClasses).toEqual({
      void: true, tunnel: true, room: true, building: false, metal: true,
    });
    rememberLiveMergeClasses({ tunnel: false, metal: false, building: true }, storage);
    expect(readUiMemory(storage).liveMergeClasses.tunnel).toBe(false);
    expect(readUiMemory(storage).liveMergeClasses.metal).toBe(false);
    expect(readUiMemory(storage).liveMergeClasses.building).toBe(true);
    // Bozuk/eksik değer sınıfı DEĞİŞTİRMEZ (varsayılan metal açık).
    rememberLiveMergeClasses({ tunnel: "kapalı", metal: 0 }, storage);
    expect(readUiMemory(storage).liveMergeClasses).toEqual({
      void: true, tunnel: true, room: true, building: false, metal: true,
    });
  });

  it("yerleşim teşhis satırı varsayılan AÇIK, yalnız gerçek false kapatır", () => {
    const storage = fakeStorage();
    // İlk açılış: satır görünür.
    expect(readUiMemory(storage).livePlacementNote).toBe(true);
    rememberLivePlacementNote(false, storage);
    expect(readUiMemory(storage).livePlacementNote).toBe(false);
    rememberLivePlacementNote(true, storage);
    expect(readUiMemory(storage).livePlacementNote).toBe(true);
    // Dizge/sayı "kapalı" sayılmaz: varsayılan (açık) korunur.
    rememberLivePlacementNote("false", storage);
    expect(readUiMemory(storage).livePlacementNote).toBe(true);
    rememberLivePlacementNote(0, storage);
    expect(readUiMemory(storage).livePlacementNote).toBe(true);
  });

  it("yazma başarısız olsa da akış bozulmaz (depo kapalı)", () => {
    const throwing = {
      getItem: () => { throw new Error("kapalı"); },
      setItem: () => { throw new Error("kapalı"); },
    };
    expect(() => rememberIntelFold("alarm", true, throwing)).not.toThrow();
    expect(readUiMemory(throwing)).toEqual(EMPTY_MEMORY);
    expect(writeUiMemory({ module: "csv" }, throwing)).toEqual(memoryOf({ module: "csv" }));
  });
});

describe("uiMemory — kararlar", () => {
  it("kayıtlı sekme izinliyse o, değilse varsayılan açılır", () => {
    const isAllowed = (n) => ["image", "csv", "hybrid"].includes(n);
    expect(resolveStartModule("hybrid", { isAllowed, fallback: "image" })).toBe("hybrid");
    // VotexArtemis'te kayıtlı "hybrid" izinli DEĞİL → varsayılana düşer.
    expect(resolveStartModule("hybrid", { isAllowed: (n) => n === "legacy", fallback: "legacy" })).toBe("legacy");
    expect(resolveStartModule(null, { isAllowed, fallback: "image" })).toBe("image");
    expect(resolveStartModule("", { isAllowed, fallback: "image" })).toBe("image");
    expect(resolveStartModule("bilinmeyen", { isAllowed, fallback: "image" })).toBe("image");
  });

  it("katlanma durumu: kayıt yoksa null (varsayılan çağıranın)", () => {
    expect(rememberedFoldOpen({ intelFolds: { alarm: true } }, "alarm")).toBe(true);
    expect(rememberedFoldOpen({ intelFolds: { alarm: false } }, "alarm")).toBe(false);
    expect(rememberedFoldOpen({ intelFolds: {} }, "alarm")).toBe(null);
    expect(rememberedFoldOpen(null, "alarm")).toBe(null);
  });
});

describe("uiMemory — HİBRİT görünüm belleği (3B dünya + metraj çerçevesi)", () => {
  const PANEL_SRC = readFileSync(resolve(ROOT, "ui/hybrid/unifiedPanel.js"), "utf8");

  it("çerçeve yalnız iki POZİTİF sonlu sayıdan kurulur", () => {
    expect(normaliseHybridFrame({ widthM: 44, lengthM: 22 })).toEqual({ widthM: 44, lengthM: 22 });
    expect(normaliseHybridFrame({ widthM: "44", lengthM: "22" })).toEqual({ widthM: 44, lengthM: 22 });
    // Yarım/bozuk kayıttan ölçü UYDURULMAZ.
    expect(normaliseHybridFrame({ widthM: 44 })).toBe(null);
    expect(normaliseHybridFrame({ widthM: 44, lengthM: 0 })).toBe(null);
    expect(normaliseHybridFrame({ widthM: 44, lengthM: -3 })).toBe(null);
    expect(normaliseHybridFrame({ widthM: "x", lengthM: 22 })).toBe(null);
    expect(normaliseHybridFrame(null)).toBe(null);
    expect(normalizeUiMemory({ hybridFrame: { widthM: 44 } }).hybridFrame).toBe(null);
  });

  it("kayıt analizi metrajı ayrı anahtarda hatırlanır", () => {
    const storage = fakeStorage();
    rememberRecordingFrame({ widthM: 11, lengthM: 6.3 }, storage);
    expect(readUiMemory(storage).recordingFrame).toEqual({ widthM: 11, lengthM: 6.3 });
    // HİBRİT çerçevesi bu yazmadan etkilenmez (iki sekme ayrı tercih).
    expect(readUiMemory(storage).hybridFrame).toBe(null);
    // Yarım kayıt ölçü uydurmaz; null kaydı TEMİZLER.
    expect(rememberRecordingFrame({ widthM: 11 }, storage).recordingFrame).toBe(null);
    expect(rememberRecordingFrame({ widthM: 11, lengthM: 6.3 }, storage).recordingFrame)
      .toEqual({ widthM: 11, lengthM: 6.3 });
    expect(rememberRecordingFrame(null, storage).recordingFrame).toBe(null);
  });

  it("kayıt otomatik kadrajı varsayılan AÇIK; yalnız gerçek false kapatır", () => {
    const storage = fakeStorage();
    expect(readUiMemory(storage).recordingAutoFrame).toBe(true);
    // Bozuk/eski değer kadrajı sessizce kapatmaz.
    expect(normaliseRecordingAutoFrame("false")).toBe(true);
    expect(normaliseRecordingAutoFrame(0)).toBe(true);
    expect(normaliseRecordingAutoFrame(undefined)).toBe(true);
    expect(normaliseRecordingAutoFrame(false)).toBe(false);
    rememberRecordingAutoFrame(false, storage);
    expect(readUiMemory(storage).recordingAutoFrame).toBe(false);
    rememberRecordingAutoFrame(true, storage);
    expect(readUiMemory(storage).recordingAutoFrame).toBe(true);
    // KAYIT tercihi HİBRİT/çerçeve kayıtlarını değiştirmez.
    expect(readUiMemory(storage).recordingFrame).toBe(null);
    expect(readUiMemory(storage).hybridFrame).toBe(null);
  });

  it("kayıt yüzeyi varsayılan AÇIK; yalnız gerçek false gizler", () => {
    const storage = fakeStorage();
    expect(readUiMemory(storage).recordingSurface).toBe(true);
    expect(normaliseRecordingSurface("false")).toBe(true);
    expect(normaliseRecordingSurface(0)).toBe(true);
    expect(normaliseRecordingSurface(false)).toBe(false);
    rememberRecordingSurface(false, storage);
    expect(readUiMemory(storage).recordingSurface).toBe(false);
    rememberRecordingSurface(true, storage);
    expect(readUiMemory(storage).recordingSurface).toBe(true);
    // Yüzey tercihi kadraj tercihini DEĞİŞTİRMEZ (ayrı anahtarlar).
    expect(readUiMemory(storage).recordingAutoFrame).toBe(true);
  });

  it("kayıt onayları kayıt kimliği altında TEK depoda saklanır", () => {
    const storage = fakeStorage();
    expect(readUiMemory(storage).recordingApprovals || {}).toEqual({});
    rememberRecordingApprovals("name:A.bin", ["void|1.00|2.00"], storage);
    rememberRecordingApprovals("name:B.bin", ["void|3.00|4.00"], storage);
    expect(readUiMemory(storage).recordingApprovals).toEqual({
      "name:A.bin": ["void|1.00|2.00"],
      "name:B.bin": ["void|3.00|4.00"],
    });
    // Boş liste girdiyi SİLER; bozuk imza yazılmaz.
    rememberRecordingApprovals("name:A.bin", [], storage);
    rememberRecordingApprovals("name:B.bin", [7, "", "  "], storage);
    expect(readUiMemory(storage).recordingApprovals || {}).toEqual({});
    // Aynı depo diğer tercihleri SİLMEZ.
    rememberRecordingSurface(false, storage);
    rememberRecordingApprovals("name:A.bin", ["k"], storage);
    expect(readUiMemory(storage).recordingSurface).toBe(false);
  });

  it("kayıt onayları sınırlı tutulur: en eski kayıt düşer", () => {
    const storage = fakeStorage();
    for (let i = 0; i < RECORDING_APPROVAL_MAX_RECORDINGS + 3; i += 1) {
      rememberRecordingApprovals(`id-${i}`, [`key-${i}`], storage);
    }
    const store = readUiMemory(storage).recordingApprovals;
    expect(Object.keys(store)).toHaveLength(RECORDING_APPROVAL_MAX_RECORDINGS);
    expect(store["id-0"]).toBeUndefined();
    expect(store[`id-${RECORDING_APPROVAL_MAX_RECORDINGS + 2}`])
      .toEqual([`key-${RECORDING_APPROVAL_MAX_RECORDINGS + 2}`]);
  });

  it("dünya ve çerçeve gidiş-dönüş yapar; null kaydı TEMİZLER", () => {
    const storage = fakeStorage();
    rememberHybridWorld("CSV", storage);
    rememberHybridFrame({ widthM: 44, lengthM: 22 }, storage);
    expect(readUiMemory(storage)).toEqual(
      memoryOf({ hybridWorld: "csv", hybridFrame: { widthM: 44, lengthM: 22 } })
    );
    // Havuz (kare) tercihi = kayıt YOK.
    expect(rememberHybridFrame(null, storage).hybridFrame).toBe(null);
    expect(rememberHybridWorld(null, storage).hybridWorld).toBe(null);
    // Dizge olmayan/boş dünya yazılmaz; boşluklu dizge kırpılır.
    expect(normalizeUiMemory({ hybridWorld: 7 }).hybridWorld).toBe(null);
    expect(normalizeUiMemory({ hybridWorld: "  ELIC  " }).hybridWorld).toBe("elic");
  });

  it("yazma diğer tercihleri KORUYARAK birleşir (tek kayıt)", () => {
    const storage = fakeStorage();
    rememberModule("hybrid", storage);
    rememberIntelFold("structures", true, storage);
    rememberHybridWorld("elic", storage);
    rememberHybridFrame({ widthM: 30, lengthM: 60 }, storage);
    rememberTierFilter({ confirmed: true, candidate: true, noise: false }, storage);
    rememberHeatOpacity(0.25, storage);
    expect(readUiMemory(storage)).toEqual(
      memoryOf({
        module: "hybrid",
        intelFolds: { structures: true },
        hybridWorld: "elic",
        hybridFrame: { widthM: 30, lengthM: 60 },
        hybridTierFilter: { confirmed: true, candidate: true, noise: false },
        hybridHeatOpacity: 0.25,
      })
    );
    // Sıfırlama HİBRİT görünümünü de siler.
    expect(clearUiMemory(storage)).toEqual(EMPTY_MEMORY);
  });

  it("kademe süzgeci yalnız ÜÇ boolean'dan kurulur; yarım kayıt geçersiz", () => {
    const choice = { confirmed: true, candidate: false, noise: false };
    expect(normaliseHybridTierFilter(choice)).toEqual(choice);
    // Yarım/bozuk kayıt: yarısı uygulanan süzgeç operatörün görmediği tespitleri
    // gizlerdi → kayıt hiç sayılmaz (geçerli varsayılan: hepsi gösterilir).
    expect(normaliseHybridTierFilter({ noise: false })).toBe(null);
    expect(normaliseHybridTierFilter({ confirmed: "evet", candidate: true, noise: true })).toBe(null);
    expect(normaliseHybridTierFilter(null)).toBe(null);
    expect(normaliseHybridTierFilter(["confirmed", "candidate", "noise"])).toBe(null);
    expect(normaliseHybridTierFilter("noise")).toBe(null);
    expect(normalizeUiMemory({ hybridTierFilter: { noise: false } }).hybridTierFilter).toBe(null);
  });

  it("kademe süzgeci gidiş-dönüş yapar; bozuk yazma kaydı TEMİZLER", () => {
    const storage = fakeStorage();
    const choice = { confirmed: true, candidate: false, noise: false };
    expect(rememberTierFilter(choice, storage).hybridTierFilter).toEqual(choice);
    expect(readUiMemory(storage).hybridTierFilter).toEqual(choice);
    expect(rememberTierFilter({ noise: false }, storage).hybridTierFilter).toBe(null);
  });

  it("CANLI harita yönü BİRİM yatay vektör olarak saklanır; bozuk kayıt yönü serbest bırakır", () => {
    // Biçim kapısı: iki sonlu sayı + sıfırdan farklı uzunluk → birime çevrilir.
    expect(normaliseLivePlanAzimuth({ x: 3, z: 4 })).toEqual({ x: 0.6, z: 0.8 });
    expect(normaliseLivePlanAzimuth({ x: 0, z: 2 })).toEqual({ x: 0, z: 1 });
    expect(normaliseLivePlanAzimuth({ x: 0, z: 0 })).toBe(null);
    expect(normaliseLivePlanAzimuth({ x: "abc", z: 1 })).toBe(null);
    expect(normaliseLivePlanAzimuth({ x: 1 })).toBe(null);
    expect(normaliseLivePlanAzimuth(null)).toBe(null);
    expect(normalizeUiMemory({ livePlanAzimuth: { x: 0, z: 0 } }).livePlanAzimuth).toBe(null);
    expect(normalizeUiMemory({ livePlanAzimuth: { x: 2, z: 0 } }).livePlanAzimuth).toEqual({ x: 1, z: 0 });

    const storage = fakeStorage();
    expect(rememberLivePlanAzimuth({ x: 0, z: 5 }, storage).livePlanAzimuth).toEqual({ x: 0, z: 1 });
    expect(readUiMemory(storage).livePlanAzimuth).toEqual({ x: 0, z: 1 });
    // Bozuk yazma yönü TEMİZLER: donmuş yanlış yön, dönen haritadan kötüdür.
    expect(rememberLivePlanAzimuth({ x: 0, z: 0 }, storage).livePlanAzimuth).toBe(null);
  });

  it("haritanın üstü = çekim ekseni tercihi yalnız gerçek true ile açılır", () => {
    expect(normalizeUiMemory({ liveScanUp: "true" }).liveScanUp).toBe(false);
    expect(normalizeUiMemory({ liveScanUp: 1 }).liveScanUp).toBe(false);
    expect(normalizeUiMemory({ liveScanUp: true }).liveScanUp).toBe(true);

    const storage = fakeStorage();
    expect(rememberLiveScanUp(true, storage).liveScanUp).toBe(true);
    expect(readUiMemory(storage).liveScanUp).toBe(true);
    expect(rememberLiveScanUp(false, storage).liveScanUp).toBe(false);
    expect(readUiMemory(storage).liveScanUp).toBe(false);
  });

  it("CANLI 3B tur süresi pozitif sayı olarak saklanır; bozuk kayıt tur uydurmaz", () => {
    // Burada yalnız BİÇİM kapısı: 8–120 sn kırpması `liveMiniView.clampTurnSeconds`te.
    expect(normaliseLiveMiniTurnSec(45)).toBe(45);
    expect(normaliseLiveMiniTurnSec("12")).toBe(12);
    expect(normaliseLiveMiniTurnSec(0)).toBe(null);
    expect(normaliseLiveMiniTurnSec(-30)).toBe(null);
    expect(normaliseLiveMiniTurnSec("abc")).toBe(null);
    expect(normaliseLiveMiniTurnSec(null)).toBe(null);
    // Aralık dışı değer biçim olarak geçerlidir; kırpma görünümde yapılır.
    expect(normaliseLiveMiniTurnSec(999)).toBe(999);
    expect(normalizeUiMemory({ liveMiniTurnSeconds: 20 }).liveMiniTurnSeconds).toBe(20);
    expect(normalizeUiMemory({ liveMiniTurnSeconds: "x" }).liveMiniTurnSeconds).toBe(null);

    const storage = fakeStorage();
    expect(rememberLiveMiniTurnSeconds(8, storage).liveMiniTurnSeconds).toBe(8);
    expect(readUiMemory(storage).liveMiniTurnSeconds).toBe(8);
    // Bozuk yazma kaydı TEMİZLER: varsayılan tur açılır.
    expect(rememberLiveMiniTurnSeconds(0, storage).liveMiniTurnSeconds).toBe(null);
    expect(readUiMemory(storage).liveMiniTurnSeconds).toBe(null);
  });

  it("CANLI kart katlanma durumu yalnız BİLİNEN anahtarlarla saklanır", () => {
    expect(normaliseLiveFolds({ record: true, frame: false, uydurma: true })).toEqual({
      record: true,
      frame: false,
    });
    expect(normaliseLiveFolds({ record: "evet" })).toEqual({});
    expect(normaliseLiveFolds(null)).toEqual({});
    // Kayıt yoksa alan da yazılmaz: eski bellek biçimi birebir korunur.
    expect("liveFolds" in normalizeUiMemory(null)).toBe(false);

    const storage = fakeStorage();
    expect(rememberedLiveFoldOpen(readUiMemory(storage), "record")).toBe(null);
    rememberLiveFold("record", true, storage);
    rememberLiveFold("frame", false, storage);
    expect(rememberedLiveFoldOpen(readUiMemory(storage), "record")).toBe(true);
    expect(rememberedLiveFoldOpen(readUiMemory(storage), "frame")).toBe(false);
    // Tanınmayan kart yazılmaz (çöp anahtar birikmez).
    rememberLiveFold("uydurma", true, storage);
    expect(Object.keys(readUiMemory(storage).liveFolds).sort()).toEqual(["frame", "record"]);
  });

  it("CANLI kartın SON DURUMU zaman damgasıyla saklanır; damgasız kayıt düşer", () => {
    expect(normaliseLiveCards({ record: { state: "  kayıt sürüyor  ", at: 1700 } })).toEqual({
      record: { state: "kayıt sürüyor", at: 1700 },
    });
    // Zaman damgası yok/bozuksa kayıt TAMAMEN düşer: "ne zaman?" bilinmeyen
    // durum satırı canlı durumla karıştırılabilir.
    expect(normaliseLiveCards({ record: { state: "kayıt sürüyor" } })).toEqual({});
    expect(normaliseLiveCards({ record: { state: "", at: 5 } })).toEqual({});
    expect(normaliseLiveCards({ record: "kayıt sürüyor" })).toEqual({});

    const storage = fakeStorage();
    rememberLiveCard("record", "kayıt durdu · 1,2 MB", storage);
    const saved = rememberedLiveCard(readUiMemory(storage), "record");
    expect(saved.state).toBe("kayıt durdu · 1,2 MB");
    expect(saved.at).toBeGreaterThan(0);
    // Boş metin kaydı TEMİZLER (kart "son durum" göstermez).
    rememberLiveCard("record", "  ", storage);
    expect(rememberedLiveCard(readUiMemory(storage), "record")).toBe(null);
  });

  it("ısı saydamlığı yalnız 0–1 kesir olarak saklanır; bozuk kayıt uygulanmaz", () => {
    // Biçim kapısı: kesir mi? Aralık/kırpma kararı `gridRender`da (burada eşik yok).
    expect(normaliseHybridHeatOpacity(0.25)).toBeCloseTo(0.25, 6);
    expect(normaliseHybridHeatOpacity("0.4")).toBeCloseTo(0.4, 6);
    expect(normaliseHybridHeatOpacity(1)).toBe(1);
    expect(normaliseHybridHeatOpacity(0)).toBe(null);
    expect(normaliseHybridHeatOpacity(1.2)).toBe(null);
    expect(normaliseHybridHeatOpacity(-0.5)).toBe(null);
    expect(normaliseHybridHeatOpacity("abc")).toBe(null);
    expect(normaliseHybridHeatOpacity(null)).toBe(null);
    expect(normalizeUiMemory({ hybridHeatOpacity: 7 }).hybridHeatOpacity).toBe(null);
    expect(normalizeUiMemory({ hybridHeatOpacity: 0.35 }).hybridHeatOpacity).toBeCloseTo(0.35, 6);

    const storage = fakeStorage();
    expect(rememberHeatOpacity(0.35, storage).hybridHeatOpacity).toBeCloseTo(0.35, 6);
    expect(readUiMemory(storage).hybridHeatOpacity).toBeCloseTo(0.35, 6);
    // Bozuk yazma kaydı TEMİZLER: katman varsayılan saydamlıkla açılır.
    expect(rememberHeatOpacity(3, storage).hybridHeatOpacity).toBe(null);
    expect(rememberHeatOpacity("0", storage).hybridHeatOpacity).toBe(null);
  });

  it("panel belleği bağlar; çerçeve ve süzgeç YAZMASI tek yoldan gider (eski anahtar yalnız okunur)", () => {
    expect(PANEL_SRC).toContain("restoreHybridMemory(");
    expect(PANEL_SRC).toContain("rememberHybridWorld(");
    expect(PANEL_SRC).toContain("rememberHybridFrame(");
    expect(PANEL_SRC).toContain("rememberTierFilter(");
    expect(PANEL_SRC).toContain("rememberHeatOpacity(");
    expect(PANEL_SRC).toContain("resetHeatOpacityToDefault(");
    expect(PANEL_SRC).toContain("localStorage.getItem(FRAME_STORE_KEY");
    expect(PANEL_SRC).not.toContain("localStorage.setItem(FRAME_STORE_KEY");
    expect(PANEL_SRC).not.toContain("localStorage.removeItem(FRAME_STORE_KEY");
    // Dünya geçerliliği tek kaynaktan denetlenir (paralel dünya listesi yok).
    expect(PANEL_SRC).toContain("SCENE_WORLDS.some((w) => w.id === memory.hybridWorld)");
    // Sıfırlama olayı tek kaynaktan okunur (ikinci bir "sıfırla" yolu yok).
    expect(PANEL_SRC).toContain("UI_MEMORY_CHANGED_EVENT");
  });
});

describe("uiMemory — tanı dökümü (metin)", () => {
  const BASE = {
    appLabel: "VOTEX",
    version: "0.4.287",
    timestamp: "15.10.2026 14:00",
    defaultModule: "image",
    defaultLabel: "GÖRÜNTÜ",
  };

  it("kayıt yoksa 'kayıt yok' der, varsayılanı kayıtlı gibi göstermez", () => {
    const lines = uiMemoryDiagnosticLines({ ...BASE, memory: normalizeUiMemory(null) });
    const text = lines.join("\n");
    expect(text).toContain("VOTEX arayüz belleği · 15.10.2026 14:00");
    expect(text).toContain("sürüm: 0.4.287");
    expect(text).toContain('sekme: kayıt yok — açılış GÖRÜNTÜ ("image")');
    expect(text).toContain("sağ panel bölümleri: kayıt yok — hepsi kapalı başlar");
    expect(text).toContain("HİBRİT 3B harita: kayıt yok — varsayılan");
    expect(text).toContain("HİBRİT metraj çerçevesi: kayıt yok — havuz boyutu (kare)");
    expect(text).toContain("HİBRİT kademe süzgeci: kayıt yok — hepsi gösterilir");
    // Saydamlık kaydı yoksa VARSAYILAN söylenir (kayıtlı tercih gibi sunulmaz).
    expect(text).toContain("HİBRİT ısı saydamlığı: kayıt yok — varsayılan %60");
    // Sürüm/zaman verilmezse uydurulmaz.
    const bare = uiMemoryDiagnosticLines({ memory: normalizeUiMemory(null) });
    expect(bare.join("\n")).toContain("sürüm: bilinmiyor");
    expect(bare[0]).toBe("Arayüz belleği");
  });

  it("kayıtlı sekmeyi, açık/kapalı bölümleri ve HİBRİT görünümünü yazar", () => {
    const memory = normalizeUiMemory({
      module: "hybrid",
      intelFolds: { structures: true, alarm: false },
      hybridWorld: "csv",
      hybridFrame: { widthM: 44, lengthM: 22 },
      hybridTierFilter: { confirmed: true, candidate: true, noise: false },
      hybridHeatOpacity: 0.25,
    });
    const text = uiMemoryDiagnosticText({
      ...BASE,
      memory,
      moduleLabel: "HİBRİT",
      moduleKnown: true,
      foldLabels: { structures: "YAPILAR", alarm: "UYARILAR" },
      hybridWorldLabel: "CSV VERİ",
    });
    expect(text).toContain('sekme: HİBRİT ("hybrid")');
    expect(text).toContain("sağ panel açık bölümler (1): YAPILAR (structures)");
    expect(text).toContain("kapalı işaretli bölümler (1): UYARILAR (alarm)");
    expect(text).toContain('HİBRİT 3B harita: CSV VERİ ("csv")');
    expect(text).toContain("HİBRİT metraj çerçevesi: 44 × 22 m");
    // Gizli kademe ADIYLA yazılır (operatör "bellekte ne kapalı?" sorusunu okur).
    expect(text).toContain("HİBRİT kademe süzgeci: zayıf gizli (güçlü · orta açık)");
    // Yüzde biçimi tek kaynaktan (`gridRender.supportHeatOpacityText`).
    expect(text).toContain("HİBRİT ısı saydamlığı: %25");
    // Etiket verilmeyen bölüm anahtarıyla yazılır (uydurma etiket yok).
    const bare = uiMemoryDiagnosticText({ memory, foldLabels: {} });
    expect(bare).toContain("sağ panel açık bölümler (1): structures");
    expect(bare).toContain('sekme: hybrid ("hybrid")');
  });

  it("uygulanmayacak kayıtları SÖYLER (sekme izinli değil · dünya tanınmıyor)", () => {
    const memory = normalizeUiMemory({ module: "hybrid", hybridWorld: "artemis-3d" });
    const text = uiMemoryDiagnosticText({
      memory,
      moduleLabel: "HİBRİT",
      moduleKnown: false,
      hybridWorldKnown: false,
    });
    expect(text).toContain('sekme: HİBRİT ("hybrid") — bu derlemede izinli değil, açılmaz');
    expect(text).toContain('HİBRİT 3B harita: artemis-3d ("artemis-3d") — bu derlemede tanınmıyor, uygulanmaz');
  });

  it("açık bölüm yoksa bunu söyler; yarım çerçeve kayıt sayılmaz", () => {
    const closedOnly = normalizeUiMemory({ intelFolds: { alarm: false } });
    expect(uiMemoryDiagnosticText({ memory: closedOnly })).toContain(
      "sağ panel açık bölümler: yok (hepsi kapalı)"
    );
    const halfFrame = normalizeUiMemory({ hybridFrame: { widthM: 44 } });
    expect(uiMemoryDiagnosticText({ memory: halfFrame })).toContain(
      "HİBRİT metraj çerçevesi: kayıt yok — havuz boyutu (kare)"
    );
    // Yarım süzgeç kayıt sayılmaz; varsayılan "hepsi gösterilir" diye yazılır.
    const halfTier = normalizeUiMemory({ hybridTierFilter: { noise: false } });
    expect(uiMemoryDiagnosticText({ memory: halfTier })).toContain(
      "HİBRİT kademe süzgeci: kayıt yok — hepsi gösterilir"
    );
    // Hiçbir kademe kapatılmamış kayıt da dürüstçe "hepsi açık" der.
    const allOpen = normalizeUiMemory({
      hybridTierFilter: { confirmed: true, candidate: true, noise: true },
    });
    expect(uiMemoryDiagnosticText({ memory: allOpen })).toContain(
      "HİBRİT kademe süzgeci: hepsi açık (güçlü · orta · zayıf)"
    );
  });
});

describe("uiMemory — tek üretici + DTA bağlamı", () => {
  const CONTROL_SRC = readFileSync(resolve(ROOT, "ui/ui/uiMemoryControl.js"), "utf8");
  const DTA_LINK_SRC = readFileSync(resolve(ROOT, "ui/ui/dtaLink.js"), "utf8");
  const TAURI_SRC = readFileSync(resolve(ROOT, "ui/api/tauri.js"), "utf8");

  it("şu anki dökümü gerçek kayıttan ve etiketlerden üretir", () => {
    const storage = fakeStorage({
      [UI_MEMORY_STORAGE_KEY]: JSON.stringify({
        module: "hybrid",
        intelFolds: { structures: true },
        hybridWorld: "csv",
        hybridFrame: { widthM: 12.34, lengthM: 6 },
        hybridTierFilter: { confirmed: true, candidate: false, noise: false },
      }),
    });
    const root = {
      querySelector: () => ({ querySelector: () => ({ textContent: "YAPILAR" }), textContent: "YAPILAR" }),
    };
    const text = currentUiMemoryDiagnosticText({ root, storage, version: "0.4.288", now: () => null });
    expect(text.split("\n")[0]).toBe("VOTEX arayüz belleği"); // zaman verilmedi
    expect(text).toContain("sürüm: 0.4.288");
    expect(text).toContain('sekme: HİBRİT ("hybrid")');
    expect(text).toContain("sağ panel açık bölümler (1): YAPILAR (structures)");
    expect(text).toContain('HİBRİT 3B harita: CSV VERİ ("csv")');
    expect(text).toContain("HİBRİT metraj çerçevesi: 12.3 × 6 m"); // ölçü yuvarlanır
    expect(text).toContain("HİBRİT kademe süzgeci: orta · zayıf gizli (güçlü açık)");
  });

  it("SİSTEM yüzeyi ve DTA aynı dökümü kullanır (ikinci kurucu yok)", () => {
    expect(CONTROL_SRC).toContain("export function currentUiMemoryDiagnosticText(");
    expect([...CONTROL_SRC.matchAll(/export function uiMemoryDiagnosticText\(/g)].length).toBe(1);
    expect(DTA_LINK_SRC).toContain("import { currentUiMemoryDiagnosticText }");
    expect(DTA_LINK_SRC).toContain("currentUiMemoryDiagnosticText()");
    // Döküm "Ekranı yorumla" isteğinde komuta GİDER (Rust yalnız taşır).
    expect(DTA_LINK_SRC).toContain("interpretVotexScreen(viewContext)");
    expect(TAURI_SRC).toContain('invokeDesktop("interpret_votex_screen", {');
    expect(TAURI_SRC).toContain("viewContext:");
  });

  it("yorum başlamadan önce döküm tek üreticiden alınır", () => {
    // Sıra önemli: `runInterpretVotex` dökümü komuttan ÖNCE toplayıp iletir.
    const body = DTA_LINK_SRC.slice(DTA_LINK_SRC.indexOf("export async function runInterpretVotex"));
    const collectAt = body.indexOf("currentUiMemoryDiagnosticText()");
    const callAt = body.indexOf("await interpretVotexScreen(viewContext)");
    expect(collectAt).toBeGreaterThan(-1);
    expect(callAt).toBeGreaterThan(collectAt);
  });
});

/** Sahte sağ panel bölümü: yalnız işaret + open + summary tıklaması. */
function fakeSection(key, open = false) {
  const attrs = new Set(open ? ["open"] : []);
  const listeners = {};
  const summary = { addEventListener: (type, fn) => { listeners[type] = fn; } };
  return {
    dataset: key ? { panelFold: key } : {},
    hasAttribute: (n) => attrs.has(n),
    setAttribute: (n) => attrs.add(n),
    removeAttribute: (n) => attrs.delete(n),
    querySelector: (sel) => (sel === ":scope > summary" ? summary : null),
    click: () => listeners.click?.({ preventDefault() {} }),
    isOpen: () => attrs.has("open"),
  };
}

describe("uiMemory — sıfırlama düğmesi (SİSTEM → Arayüz)", () => {
  /** Sahte düğme/not/status yuvası olan kök. */
  function fakeRoot(extra = {}) {
    const nodes = {
      [UI_MEMORY_RESET_BUTTON_ID]: { dataset: {}, listeners: {}, addEventListener(t, fn) { this.listeners[t] = fn; } },
      [UI_MEMORY_NOTE_ID]: textSink(),
      status: textSink(),
      ...extra,
    };
    return {
      nodes,
      getElementById: (id) => nodes[id] ?? null,
    };
  }

  it("durum metni ne yapıldığını yazar", () => {
    expect(uiMemoryResetNote({ defaultLabel: "GÖRÜNTÜ" })).toContain("varsayılan sekme: GÖRÜNTÜ");
    expect(uiMemoryResetNote({ defaultLabel: "" })).toContain("Arayüz belleği sıfırlandı");
    expect(uiMemoryResetNote()).not.toContain("varsayılan sekme");
  });

  it("düğme kaydı siler, varsayılanı uygular ve durumu bildirir", () => {
    const storage = fakeStorage();
    rememberModule("hybrid", storage);
    rememberIntelFold("structures", true, storage);
    const root = fakeRoot();
    const calls = [];

    expect(
      bindUiMemoryReset({ root, storage, defaultLabel: "GÖRÜNTÜ", onAfterReset: () => calls.push("after") })
    ).toBe(true);
    // İkinci bağlama dinleyici tekrar eklemez.
    expect(bindUiMemoryReset({ root, storage })).toBe(false);
    expect(Object.keys(root.nodes[UI_MEMORY_RESET_BUTTON_ID].listeners).length).toBe(1);

    // Durum çubuğu GERÇEK yoldan (setStatus → $("status")) yazılır.
    globalThis.document = root;
    root.nodes[UI_MEMORY_RESET_BUTTON_ID].listeners.click();
    expect(readUiMemory(storage)).toEqual(EMPTY_MEMORY);
    expect(calls).toEqual(["after"]);
    expect(root.nodes[UI_MEMORY_NOTE_ID].textContent).toContain("Arayüz belleği sıfırlandı");
    expect(root.nodes.status.textContent).toContain("Arayüz belleği sıfırlandı");
    // Bildirim başka bir yüzeye taşınabilir (çağıran seçer) — durum çubuğuna
    // bağlı olmayan çağrı da aynı metni üretir.
    const seen = [];
    const other = fakeRoot();
    bindUiMemoryReset({ root: other, storage, notify: (m) => seen.push(m) });
    other.nodes[UI_MEMORY_RESET_BUTTON_ID].listeners.click();
    expect(seen.length).toBe(1);
    expect(seen[0]).toContain("Arayüz belleği sıfırlandı");
  });

  it("düğme yoksa sessizce geçer", () => {
    expect(bindUiMemoryReset({ root: { getElementById: () => null } })).toBe(false);
  });
});

describe("uiMemory — tanı dökümü (SİSTEM → Arayüz yüzeyi)", () => {
  /** Döküm yüzeyi: dump + kopyala + reset + not + status + bölüm etiketleri. */
  function diagRoot(extra = {}) {
    const treeListeners = {};
    const resetListeners = {};
    const nodes = {
      [UI_MEMORY_DUMP_ID]: { textContent: "", dataset: {} },
      [UI_MEMORY_DIAG_BUTTON_ID]: { listeners: {}, addEventListener(t, fn) { this.listeners[t] = fn; } },
      [UI_MEMORY_RESET_BUTTON_ID]: { dataset: {}, listeners: resetListeners, addEventListener(t, fn) { resetListeners[t] = fn; } },
      [UI_MEMORY_NOTE_ID]: textSink(),
      [UI_MEMORY_TREE_ID]: { addEventListener: (t, fn) => { treeListeners[t] = fn; } },
      status: textSink(),
      ...extra,
    };
    return {
      nodes,
      treeListeners,
      getElementById: (id) => nodes[id] ?? null,
      // Yalnız `structures` bölümünün etiketi var; öteki anahtarlar etiketsiz
      // kalır (döküm o zaman anahtarı söyler — uydurma etiket üretilmez).
      querySelector: (sel) => {
        const m = /^\[data-panel-fold="([^"]+)"\] > summary$/.exec(sel);
        if (!m || m[1] !== "structures") return null;
        return { querySelector: () => ({ textContent: "YAPILAR" }), textContent: "YAPILAR" };
      },
    };
  }

  function clipboardStub(ok = true) {
    const writes = [];
    return {
      writes,
      nav: { clipboard: { writeText: async (t) => { writes.push(t); if (!ok) throw new Error("izin yok"); } } },
    };
  }

  // Tarayıcıdaki `window` olay hedefini taklit et: bellek değişti olayı gerçek
  // yoldan (dispatchEvent) koşsun — Node'un globalThis'i EventTarget DEĞİL.
  beforeEach(() => { vi.stubGlobal("window", new EventTarget()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** Panosuz ortam / sahte pano (navigator salt-okunur olduğu için stub ile). */
  function stubNavigator(nav) {
    vi.stubGlobal("navigator", nav);
  }

  /** Mikro görev zincirini akıt (sürüm sözü asenkron okunur). */
  const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("kayıtlı belleği döküm yuvasına yazar", () => {
    const storage = fakeStorage({
      [UI_MEMORY_STORAGE_KEY]: JSON.stringify({
        module: "hybrid",
        intelFolds: { structures: true },
        hybridWorld: "csv",
        hybridFrame: { widthM: 44, lengthM: 22 },
      }),
    });
    const root = diagRoot();
    globalThis.document = root;

    expect(
      bindUiMemoryDiagnostics({ root, storage, appLabel: "VOTEX", version: null, defaultModule: "image", defaultLabel: "GÖRÜNTÜ" })
    ).toBe(true);
    const dump = root.nodes[UI_MEMORY_DUMP_ID].textContent;
    expect(dump).toContain("VOTEX arayüz belleği");
    expect(dump).toContain("sürüm: bilinmiyor");
    expect(dump).toContain('sekme: HİBRİT ("hybrid")');
    expect(dump).toContain("YAPILAR (structures)");
    expect(dump).toContain('HİBRİT 3B harita: CSV VERİ ("csv")');
    expect(dump).toContain("HİBRİT metraj çerçevesi: 44 × 22 m");
    // İkinci bağlama dinleyici tekrar eklemez.
    expect(bindUiMemoryDiagnostics({ root, storage })).toBe(false);
  });

  it("kat açılınca ve sıfırlamadan sonra tazelenir", () => {
    const storage = fakeStorage({
      [UI_MEMORY_STORAGE_KEY]: JSON.stringify({ module: "csv", intelFolds: { alarm: true } }),
    });
    const root = diagRoot();
    bindUiMemoryDiagnostics({ root, storage });
    // Etiket ray kaydından (appMode) gelir; etiketsiz bölüm anahtarıyla yazılır.
    const first = root.nodes[UI_MEMORY_DUMP_ID].textContent;
    expect(first).toContain('sekme: CSV VERİ ("csv")');
    expect(first).toContain("sağ panel açık bölümler (1): alarm");

    // Operatör sekmeyi değiştirdi → katı açınca taze metin görünür.
    rememberModule("hybrid", storage);
    root.treeListeners.toggle();
    expect(root.nodes[UI_MEMORY_DUMP_ID].textContent).toContain('sekme: HİBRİT ("hybrid")');

    // Sıfırlama kaydı siler → döküm varsayılana döner (olayla tazelenir;
    // bağlama sırasından bağımsız).
    globalThis.document = root;
    bindUiMemoryReset({ root, storage });
    root.nodes[UI_MEMORY_RESET_BUTTON_ID].listeners.click();
    const dump = root.nodes[UI_MEMORY_DUMP_ID].textContent;
    expect(dump).toContain("sekme: kayıt yok");
    expect(dump).toContain("HİBRİT 3B harita: kayıt yok");
  });

  it("kopyalama düğmesi panoya dökümün TAMAMINI yazar", async () => {
    const storage = fakeStorage({
      [UI_MEMORY_STORAGE_KEY]: JSON.stringify({ module: "image" }),
    });
    const root = diagRoot();
    const clip = clipboardStub();
    stubNavigator(clip.nav);
    globalThis.localStorage = storage;
    globalThis.document = root; // durum çubuğu gerçek `$("status")` yolundan yazılır

    bindUiMemoryDiagnostics({ root, storage });
    await root.nodes[UI_MEMORY_DIAG_BUTTON_ID].listeners.click();

    expect(clip.writes.length).toBe(1);
    expect(clip.writes[0]).toContain('sekme: GÖRÜNTÜ ("image")');
    expect(clip.writes[0]).toBe(root.nodes[UI_MEMORY_DUMP_ID].textContent);
    expect(root.nodes[UI_MEMORY_NOTE_ID].textContent).toContain("Tanı metni kopyalandı (");
    // Durum çubuğu da aynı metni alır (panel varsayılan sekmeye dönebilir).
    expect(root.nodes.status.textContent).toContain("Tanı metni kopyalandı");
  });

  it("pano yoksa/izin yoksa uydurmaz: 'kopyalanamadı' der", async () => {
    const storage = fakeStorage();
    const root = diagRoot();
    stubNavigator({}); // panosuz ortam
    globalThis.document = root;
    bindUiMemoryDiagnostics({ root, storage });
    await root.nodes[UI_MEMORY_DIAG_BUTTON_ID].listeners.click();
    expect(root.nodes[UI_MEMORY_NOTE_ID].textContent).toContain("Panoya kopyalanamadı");

    const failing = diagRoot();
    stubNavigator(clipboardStub(false).nav);
    bindUiMemoryDiagnostics({ root: failing, storage });
    await failing.nodes[UI_MEMORY_DIAG_BUTTON_ID].listeners.click();
    expect(failing.nodes[UI_MEMORY_NOTE_ID].textContent).toContain("Panoya kopyalanamadı");
  });

  it("sürüm okununca döküm tazelenir; okunamazsa 'bilinmiyor' kalır", async () => {
    const storage = fakeStorage();
    const root = diagRoot();
    bindUiMemoryDiagnostics({ root, storage, getVersion: async () => "0.4.287" });
    expect(root.nodes[UI_MEMORY_DUMP_ID].textContent).toContain("sürüm: bilinmiyor");
    await flushPromises();
    expect(root.nodes[UI_MEMORY_DUMP_ID].textContent).toContain("sürüm: 0.4.287");

    const failingRoot = diagRoot();
    bindUiMemoryDiagnostics({
      root: failingRoot,
      storage,
      getVersion: async () => { throw new Error("masaüstü dışı"); },
    });
    await flushPromises();
    expect(failingRoot.nodes[UI_MEMORY_DUMP_ID].textContent).toContain("sürüm: bilinmiyor");
  });

  it("döküm yuvası yoksa sessizce geçer", () => {
    expect(bindUiMemoryDiagnostics({ root: { getElementById: () => null } })).toBe(false);
  });
});

/** Koşulsuz yazılan metin yuvası (status/not). */
function textSink() {
  return { textContent: "" };
}

describe("uiMemory — gerçek yol (initTreeAnimations)", () => {
  it("kayıtlı bölüm açık başlar, toggle belleği yazar", async () => {
    const sections = [fakeSection("structures"), fakeSection("alarm"), fakeSection(null, true)];
    const storage = fakeStorage({
      [UI_MEMORY_STORAGE_KEY]: JSON.stringify({ module: "csv", intelFolds: { structures: true } }),
    });
    globalThis.localStorage = storage;
    globalThis.document = {
      querySelector: (sel) =>
        sel === ".panel-ops" ? { querySelectorAll: () => [] } : sel === ".panel-intel"
          ? { querySelectorAll: (s) => (s === ".tree-section" ? sections : []) }
          : null,
      querySelectorAll: () => [],
    };

    initTreeAnimations();

    expect(sections[0].isOpen()).toBe(true); // kayıtlı: açık
    expect(sections[1].isOpen()).toBe(false); // kayıt yok: kapalı (bugünkü davranış)

    sections[1].click(); // kullanıcı açar
    expect(sections[1].isOpen()).toBe(true);
    expect(readUiMemory(storage).intelFolds.alarm).toBe(true);

    sections[0].click(); // kullanıcı kapatır
    expect(sections[0].isOpen()).toBe(false);
    expect(readUiMemory(storage).intelFolds.structures).toBe(false);
    // Sekme belleği bu yolda DEĞİŞMEZ (tek yazan rail).
    expect(readUiMemory(storage).module).toBe("csv");

    // Anahtarsız bölüm kayıtsız kalır: başlangıçta kapatılır, açılabilir ama
    // belleğe YAZILMAZ (uydurma anahtar üretilmez).
    expect(sections[2].isOpen()).toBe(false);
    sections[2].click();
    expect(sections[2].isOpen()).toBe(true);
    expect(Object.keys(readUiMemory(storage).intelFolds).sort()).toEqual(["alarm", "structures"]);

    // Sıfırlama yolu: boş bellekle uygulanınca tüm bölümler KAPANIR
    // (varsayılan durum; ikinci bir kural yok).
    expect(applyRightPanelFoldMemory(EMPTY_MEMORY)).toBe(sections.length);
    expect(sections.every((s) => !s.isOpen())).toBe(true);
  });
});

describe("uiMemory — index.html işaretleri ve bağlama", () => {
  const intelStart = INDEX_HTML.indexOf('id="panel-intel"');
  const intelHtml = INDEX_HTML.slice(intelStart, INDEX_HTML.indexOf("</main>", intelStart));

  it("sağ panel bölümleri TEK ve kararlı anahtar taşır", () => {
    const found = [...intelHtml.matchAll(/data-panel-fold="([^"]+)"/g)].map((m) => m[1]);
    expect(found.sort()).toEqual([...EXPECTED_FOLD_KEYS].sort());
    expect(new Set(found).size).toBe(found.length);
    // Anahtar dosyada başka yerde tekrarlanmaz (tek kaynak).
    const all = [...INDEX_HTML.matchAll(/data-panel-fold="([^"]+)"/g)].map((m) => m[1]);
    expect(all.length).toBe(found.length);
  });

  it("sıfırlama düğmesi SİSTEM grubunda ve bağlı (tek yer: main.js)", () => {
    const sysFold = INDEX_HTML.slice(
      INDEX_HTML.indexOf('id="ui-settings-fold"'),
      INDEX_HTML.indexOf("</details>", INDEX_HTML.indexOf('id="ui-settings-fold"'))
    );
    expect(sysFold).toContain(`id="${UI_MEMORY_RESET_BUTTON_ID}"`);
    expect(sysFold).toContain(`id="${UI_MEMORY_NOTE_ID}"`);
    expect(sysFold).toContain('data-fold="sys"');
    // Ray görünürlüğü kayıttan türer (paralel liste yok).
    expect(moduleFoldGroups().sys).toContain("ui-settings-fold");
    const mainSrc = readFileSync(resolve(ROOT, "ui/main.js"), "utf8");
    expect(mainSrc).toContain("bindUiMemoryReset({");
    expect(mainSrc).toContain("applyRightPanelFoldMemory()");
    expect(mainSrc).toContain("setModule(defaultModuleFor())");
    // Aynı katta bellek DÖKÜMÜ de bağlı (tek yer: main.js); etiketler çekirdekten.
    expect(mainSrc).toContain("bindUiMemoryDiagnostics({");
    expect(mainSrc).toContain("appLabel: appLabelFor()");
    expect(mainSrc).toContain("getVersion: getAppVersion");
  });

  it("bellek dökümü ve kopyalama düğmesi Arayüz katında", () => {
    const sysFold = INDEX_HTML.slice(
      INDEX_HTML.indexOf('id="ui-settings-fold"'),
      INDEX_HTML.indexOf("</details>", INDEX_HTML.indexOf('id="ui-settings-fold"'))
    );
    expect(sysFold).toContain(`id="${UI_MEMORY_DUMP_ID}"`);
    expect(sysFold).toContain(`id="${UI_MEMORY_DIAG_BUTTON_ID}"`);
    // Döküm kat satırı olamaz: çok satırlı okunur yuva (`pre`).
    expect(sysFold).toMatch(new RegExp(`<pre[^>]*id="${UI_MEMORY_DUMP_ID}"`));
    // Kayıtlı sekmeyi "kayıtlı" gibi gösteren ikinci bir yüzey yok.
    expect([...INDEX_HTML.matchAll(new RegExp(`id="${UI_MEMORY_DUMP_ID}"`, "g"))].length).toBe(1);
    expect([...INDEX_HTML.matchAll(new RegExp(`id="${UI_MEMORY_DIAG_BUTTON_ID}"`, "g"))].length).toBe(1);
  });

  it("döküm kararları çekirdekten okunur (paralel liste yok)", () => {
    const src = readFileSync(resolve(ROOT, "ui/ui/uiMemoryControl.js"), "utf8");
    expect(src).toContain('from "../app/worldLayers.js"'); // dünya etiketi/geçerliliği
    expect(src).toContain('from "../app/appMode.js"'); // modül etiketi/izinliliği
    expect(src).toContain("isModuleAllowed(");
    expect(src).toContain("SCENE_WORLDS.find(");
  });

  it("rail son sekmeyi hatırlar, açılışta izinliyse geri yükler", () => {
    expect(RAIL_SRC).toContain('"../app/uiMemory.js"');
    expect(RAIL_SRC).toContain("resolveStartModule(");
    expect(RAIL_SRC).toContain("rememberModule(");
    expect(RAIL_SRC).toContain("isAllowed: isModuleAllowed");
  });

  it("sağ panel katlanmaları bellekten okunur ve yazılır", () => {
    expect(TREE_SRC).toContain("rememberedFoldOpen(");
    expect(TREE_SRC).toContain("rememberIntelFold(");
    expect(TREE_SRC).toContain("panelFoldKey(");
  });
});
