/**
 * livePanel.test.js — CANLI 3D panelinin GERÇEK yolunu başsız koşar.
 *
 * Ölçülen iddialar:
 *  - Aktif sekme kararı: sekme CANLI 3D değilken tur hiçbir şey kurmaz.
 *  - Nokta gelince ızgara + sahne kurulur, sayaç satırı ÖLÇÜLEN değerleri yazar.
 *  - Aynı nokta sayısıyla gelen tur sahneyi BOŞUNA tazelemez (yüzey kimliği sabit).
 *  - Kayıt yükle → oynat: noktalar kare kare akar, ilerleme satırı ölçülen
 *    ilerlemeyi yazar, oynatma bitince mod canlıya döner.
 *  - Sekmeden çıkış canlı sahneyi kaldırır (rail'in çağırdığı aynı fonksiyon).
 *
 * Nokta/kayıt okuyucuları SEAM'dir (`bindLivePanel({readPoints, readRecording})`):
 * cihaz köprüsü ve Rust komutu başsız ortamda çağrılamaz, ama panelin kalan
 * tamamı (ızgara, sahne, metinler, oynatma planı) gerçek koddur.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as THREE from "three";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "../../hybrid/__tests__/helpers/headlessScene.js";
import { state } from "../../app/state.js";
import {
  clearUiMemory,
  readUiMemory,
  rememberHybridFrame,
  rememberLiveMiniMode,
  rememberLiveMiniTurnSeconds,
  rememberLivePlanAzimuth,
} from "../../app/uiMemory.js";
import { sliderFromTurnSeconds } from "../liveMiniView.js";
import { POLAR_SCENE_OFF_NOTE } from "../livePolar.js";
import { deviceSession } from "../../device/deviceSession.js";
import { STALE_DETECTION_NOTE } from "../../hybrid/objectSummary.js";
import { SPREAD_OXIDIZED, SPREAD_SHARP } from "../../hybrid/metalSignature.js";
import { localizeRows } from "../../konum/localizer.js";
import { PATTERN_CARD_TITLE, PATTERN_CONSISTENCY_NOTE } from "../cellPattern.js";
import { LIVE_SURFACE_NAME, clearLiveScene, liveSceneGroup, liveStructuresGroup } from "../liveScene.js";
import { noiseFloor, noiseFloorText } from "../noiseFloor.js";
import { RAW_FRAME_NONE } from "../../device/rawFrame.js";
import {
  liveVoidMarkCount,
  resetLiveVoidDraw,
  setLiveVoidStrokes,
} from "../liveVoidDraw.js";

/** Kalıcı sahte düğüm (metin/durum yazımlarını taşır). */
function makeEl(id) {
  const el = {
    id,
    textContent: "",
    title: "",
    disabled: false,
    hidden: false,
    style: {},
    dataset: {},
    _handlers: {},
    attrs: {},
    tabIndex: -1,
    value: "",
    children: [],
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    // Klavye yolu için gerekli DOM yüzeyi: öznitelik, çocuk sorgusu, odak.
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    contains(child) {
      return this.children.includes(child);
    },
    // Gerçek DOM gibi: çocukları değiştirir (cetvel tik'leri).
    replaceChildren(...nodes) {
      this.children = nodes;
    },
    focus() {
      globalThis.document.activeElement = this;
    },
    dispatch(type, event = {}) {
      const ev = {
        type,
        currentTarget: this,
        target: this,
        defaultPrevented: false,
        preventDefault() { ev.defaultPrevented = true; },
        ...event,
      };
      for (const fn of this._handlers[type] || []) fn(ev);
      return ev;
    },
    // Gerçek DOM gibi: panel uzun notu `title`a yazar, not yokken kaldırır.
    removeAttribute(name) {
      if (name === "title") this.title = "";
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      (this._handlers[type] = this._handlers[type] || []).push(fn);
    },
    click() {
      for (const fn of this._handlers.click || []) fn({ target: this });
    },
  };
  // Gerçek DOM gibi: `innerHTML = ""` çocuk düğümleri (seçenekleri) temizler.
  // Panel listeyi bu yolla yeniden kurar; taklit bunu görmezse seçenekler
  // birikir ve test "liste boş" iddiasını ölçemez.
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => html,
    set: (value) => {
      html = String(value ?? "");
      if (!html) el.children = [];
    },
  });
  return el;
}

/** CANLI 3D panelinin dokunduğu düğümler (hepsi kalıcı tek örnek). */
const LIVE_IDS = [
  "live-panel",
  "live-link-status",
  "live-stream-status",
  "live-mode-note",
  "live-frame-note",
  // YERLEŞİM TEŞHİSİ: harita merkezinin SAHA koordinatı (gövde konumunu değiştirmez).
  "live-placement-note",
  "live-placement-note-toggle",
  // HAM BAYT TEŞHİS satırı: bildirimin kendi metni + ayrıştırılan alan sayısı.
  "live-frame-raw",
  "live-noise-note",
  "live-record-status",
  "live-record-library",
  "live-record-folder-note",
  "live-record-recent",
  "live-record-recent-note",
  "live-record-note",
  "live-replay-status",
  "live-replay-note",
  "btn-live-record-start",
  "btn-live-record-stop",
  "btn-live-record-folder",
  "btn-live-replay-last",
  "btn-live-replay-recent",
  "btn-live-replay-pick",
  "btn-live-replay-start",
  "btn-live-replay-stop",
  "btn-live-clear",
  "btn-live-refit",
  // 🎯 OTOMATİK KADRAJ anahtarı (kadraj düğmesinin yanında) + tetiklenme satırı.
  "live-auto-refit",
  "live-refit-note",
  "btn-live-analyze",
  "btn-live-mode-radar",
  "btn-live-mode-grid",
  "live-auto-analyze",
  // HEDEF ODAĞI (P2) kutusu: liste süzgeci. Satır TIKLAMASI bu süzgeçle sınanır.
  "live-focus-analyze",
  "live-auto-interval",
  "live-replay-speed",
  "live-replay-speed-value",
  "btn-live-replay-prev",
  "btn-live-replay-next",
  "btn-live-mini-side",
  "btn-live-mini-orbit",
  "btn-live-mini-target",
  "live-mini-canvas",
  "live-mini-speed",
  "live-mini-speed-value",
  "live-mini-note",
  // TEK 3B EKRAN: kart + gizleme kutusu + geri getirme düğmesi (operatör:
  // "ekran 2 parça, solda ve sağda").
  "live-mini-card",
  "live-mini-merge",
  "live-mini-restore",
  "btn-live-mini-restore",
  // Kart üst-alt bindirmesi: yön başlığı, derinlik metni ve cetvel.
  "live-mini-heading",
  "live-mini-depth-text",
  "live-mini-ruler",
  "btn-live-angle-top",
  "btn-live-angle-oblique",
  "btn-live-angle-side",
  "live-analysis-note",
  // OTONOM TARAMA satırları: odak planı + hedef yönlendirmesi (gerçek yuvalar).
  "live-focus-note",
  "live-target-guidance",
  // KONUM TAHMİNİ satırı + tespit başına konum listesi: iz geçmişinden konum + belirsizlik.
  "live-position-note",
  "live-position-list",
  "live-build-up-note",
  "live-leveling-note",
  "live-structure-list",
  // KATLANIR Tespitler kartı: satırlar ilk geldiğinde açılır.
  "live-detections-fold",
  "live-detections-sub",
  "btn-live-verdict-confirmed",
  "btn-live-verdict-rejected",
  "live-label-summary",
  "live-void-verdict-note",
  // Elle boşluk çizimi kartı (CANLI 3D): düğmeler/çubuklar/satırlar.
  "btn-live-void-mode",
  "btn-live-void-undo",
  "btn-live-void-clear",
  "live-void-depth",
  "live-void-depth-value",
  "live-void-radius",
  "live-void-radius-value",
  "live-void-stat",
  "live-void-note",
  "live-void-evidence",
  // Sağ panel 2B haritası: işaretler de bu tuvale çizilir (künye kanıtı yazar).
  "live-plan-canvas",
  // Desen rozeti kartı: rozete basınca iki turun 3×3 deseni burada açılır.
  "live-pattern-card",
  "live-plan-note",
  "live-shot-note",
  // CETVEL künyesi ayrı satır: K üstte · 0° = D · ölçek N m (pusula kuzeyi değil).
  "live-plan-ruler-note",
  "live-plan-sub",
  "btn-live-plan-metric",
  "btn-live-plan-polar",
  "status",
  // HUD: odak ölçeğinin çizildiği düğümler (stageHud DOM'u hazır sayar ve
  // çizimi bu düğümlere yazar; gerçek tarayıcıda `#viewer` altına kurulur).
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
  "stage-depth-marker",
  "stage-depth-now",
  "stage-depth-readout",
  // ALT KÜNYE: Hedef/Değerli hücreleri panelin verdiği metni basar.
  "stage-foot-targets",
  "stage-foot-precious",
];

let els = {};

function installPanelDom() {
  installDomStubs();
  els = {};
  for (const id of LIVE_IDS) els[id] = makeEl(id);
  const base = globalThis.document;
  globalThis.document = {
    ...base,
    body: { dataset: {} },
    getElementById: (id) => els[id] || base.getElementById(id),
    querySelectorAll: () => [],
    // Liste satırları GERÇEK DOM gibi tıklanabilir olsun: dinleyici + classList
    // + dataset taşır (odak testi satıra basar, vurgu sınıfını okur).
    createElement: (tag) => {
      const node = makeEl(`${tag}#${Math.random().toString(36).slice(2, 7)}`);
      node.tagName = String(tag).toUpperCase();
      // Sınıf durumu GERÇEK: seçili satırın `.active` işareti okunabilsin.
      const classes = new Set();
      node.classList = {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
        toggle: (name, on) => (on === false ? classes.delete(name) : classes.add(name)),
      };
      return node;
    },
  };
}

/** Ölçüm noktası (metre) — düz ızgara. */
const point = (x, y, magnetic = 120) => ({ x, y, magnetic });

/**
 * Klasik şerit kipi: yüzey öne süren testler bunu çağırır. Panel varsayılanı
 * Prob & Radar'dır (klasik şerit gizlenir); kip düğmesi GERÇEK kullanıcı
 * yoludur (ikinci bir kurulum yolu yok).
 */
function useGridMode() {
  els["btn-live-mode-grid"].click();
}

const recording = (rows) => Buffer.from(JSON.stringify({
  scan: {
    columns: ["time", "x", "y", "z", "x_coords", "y_coords"],
    data: rows,
  },
}), "utf8").toString("base64");

/** Cihazın GERÇEK kayıt biçimi: başlıksız 12 alanlı CSV satırları (ham bayt). */
const csvRecording = (rows) => Buffer.from(
  `${rows.map((r) => r.join(",")).join("\r\n")}\r\n`,
  "utf8",
).toString("base64");
/** 12 kanallı satır: #2/#3 konum (cm), #4–#6 eksen, #10 manyetik |B|. */
const csvRow = (t, xCm, yCm) => [t, xCm, yCm, 10, 20, 30, -100, -120, -80, 40, 0, 100 + t];

/**
 * Manyetik izli kayıt: konum çifti sabit (kapı reddeder), ivme darbeleri +
 * pusula #7–#9 yürüyüş izi üretir. Sütun adları `btStream` çözümüyle eşleşir.
 */
function magneticWalkingRecording() {
  const rows = [];
  const base = () => [0, 0, 1050, 10, 10, 10, 0, -250, 0, 0, 0, 0];
  for (let i = 0; i < 40; i += 1) rows.push(base());
  for (let s = 0; s < 4; s += 1) {
    for (let k = 0; k < 3; k += 1) {
      const row = base();
      row[2] = 1050 + 90 - k * 20;
      rows.push(row);
    }
    for (let k = 0; k < 10; k += 1) rows.push(base());
  }
  return Buffer.from(JSON.stringify({
    scan: {
      columns: [
        "acc_x", "acc_y", "acc_z", "m1", "m2", "m3",
        "bx", "by", "bz", "x_coords", "y_coords", "z_coords",
      ],
      data: rows,
    },
  }), "utf8").toString("base64");
}

/**
 * SENTETİK TARAMA: yılan sırasıyla 5 × 24 m'lik ızgara (1029 nokta) ve merkezde
 * |B| tepe noktası. Konum kapısı geçer (net ilerleme %10), manyetik tepe testte
 * en az bir yapı üretir — sayı testte ÖLÇÜLÜR, burada sabitlenmez.
 */
function syntheticAnomalyRecording() {
  const rows = [];
  const data = [];
  let t = 0;
  let row = 0;
  for (let y = -12; y <= 12.001; y += 0.5) {
    const xs = [];
    for (let x = -2.5; x <= 2.501; x += 0.25) xs.push(x);
    if (row % 2 === 1) xs.reverse();
    row += 1;
    for (const x of xs) {
      const spike = Math.round(900 * Math.exp(-((x * x) + (y * y)) / (2 * 0.8 * 0.8)));
      data.push([t++, x, y, 10 + spike, 20, 30]);
    }
  }
  rows.push(...data);
  return Buffer.from(JSON.stringify({
    scan: { columns: ["time", "x_coords", "y_coords", "bx", "by", "bz"], data: rows },
  }), "utf8").toString("base64");
}

let points = [];
const readPoints = () => points;
/** Saha etiketi deposu (Rust dosyasının yerine): aynı `key` GÜNCELLENİR. */
let labelStore = [];
let savedLabelCalls = [];
let saveLabelError = null;
const saveLabel = async (label) => {
  if (saveLabelError) throw new Error(saveLabelError);
  savedLabelCalls.push(label);
  const at = labelStore.findIndex((entry) => entry.key === label.key);
  const updated = at >= 0;
  if (updated) labelStore.splice(at, 1);
  labelStore.unshift({ ...label });
  return {
    path: "C:\\Votex\\field_labels.json",
    count: labelStore.length,
    updated,
    verdict: label.verdict,
  };
};
const readLabels = async () => labelStore.map((entry) => ({ ...entry }));
/** Depo özeti (Rust `field_labels::summary` yerine): sayım depodan türer. */
let labelSummaryError = null;
let labelSummaryCalls = 0;
const readLabelSummary = async () => {
  if (labelSummaryError) throw new Error(labelSummaryError);
  labelSummaryCalls += 1;
  const of = (verdict) => labelStore.filter((entry) => entry.verdict === verdict).length;
  return {
    path: "C:\\Votex\\field_labels.json",
    confirmed: of("confirmed"),
    rejected: of("rejected"),
    total: labelStore.length,
  };
};
let recordingFile = null;
/** Kayıtlı alan eşlemeleri (cihaz anahtarı → roller) — CİHAZ panelinin deposu. */
let savedRoles = {};
const readSavedRoles = () => savedRoles;
/** Yüklenmesi istenen yollar — dosya seçicinin çağrılmadığını ölçer. */
let requestedPaths = [];
const readRecording = async (path) => {
  requestedPaths.push(path);
  return recordingFile;
};
/** Kayıt klasörü fikstürü — her testte tazelenir (testler birbirini kirletmez). */
function defaultLibrary() {
  const newest = {
    path: "C:\\kayit\\recordings\\cihaz-ble-20261021-145804-380.bin",
    fileName: "cihaz-ble-20261021-145804-380.bin",
    bytes: 155_688,
    modifiedMs: Date.UTC(2026, 9, 21, 14, 58),
    complete: true,
  };
  const older = {
    path: "C:\\kayit\\recordings\\cihaz-serial-20261020-090000-000.bin",
    fileName: "cihaz-serial-20261020-090000-000.bin",
    bytes: 2048,
    modifiedMs: Date.UTC(2026, 9, 20, 9, 0),
    complete: false,
  };
  return {
    dir: "C:\\kayit\\recordings",
    exists: true,
    count: 2,
    latest: newest,
    // Rust `scan_library` sırası: yeniden eskiye.
    recent: [newest, older],
  };
}
/** Kayıt klasörü okuyucusu — Rust komutunun yerine test fikstürü. */
let libraryFile = defaultLibrary();
const readLibrary = async () => libraryFile;
/** Klasör açıcı (Rust komutunun yerine): gerçek dosya gezgini açılmaz. */
/** Sağ panel 3B görünümü: gerçek GL bağlamı yerine ÖLÇÜLEBİLİR sahte görünüm. */
let miniViews = [];
let miniCreateError = null;
const createMiniView = (opts) => {
  if (miniCreateError) throw new Error(miniCreateError);
  const view = {
    mode: opts.mode,
    turnSeconds: opts.turnSeconds,
    started: 0,
    stopped: 0,
    angle: 50.2,
    disposed: false,
    start() {
      this.started += 1;
      return true;
    },
    stop() {
      this.stopped += 1;
      return true;
    },
    setMode(next) {
      this.mode = next;
      return next;
    },
    setTurnSeconds(next) {
      this.turnSeconds = Number(next);
      return this.turnSeconds;
    },
    azimuthDeg() {
      return this.angle;
    },
    dispose() {
      this.disposed = true;
    },
  };
  miniViews.push(view);
  return view;
};
let openedFolders = 0;
let openFolderError = null;
const openFolder = async () => {
  if (openFolderError) throw new Error(openFolderError);
  openedFolders += 1;
  return libraryFile.dir;
};

let panelModule = null;

async function loadPanel() {
  if (!panelModule) panelModule = await import("../livePanel.js");
  return panelModule;
}

beforeEach(async () => {
  installPanelDom();
  makeHybridStage();
  rememberHybridFrame({ widthM: 20, lengthM: 10 });
  deviceSession.reset();
  state.voxelRadarSource = "live";
  state.voxelRadarPositionTrack = null;
  points = [];
  recordingFile = null;
  savedRoles = {};
  libraryFile = defaultLibrary();
  openedFolders = 0;
  openFolderError = null;
  miniViews = [];
  miniCreateError = null;
  requestedPaths = [];
  labelStore = [];
  savedLabelCalls = [];
  saveLabelError = null;
  labelSummaryError = null;
  labelSummaryCalls = 0;
  const { bindLivePanel } = await loadPanel();
  bindLivePanel({
    readPoints,
    readRecording,
    readLibrary,
    openFolder,
    readSavedRoles,
    saveLabel,
    readLabels,
    readLabelSummary,
    createMiniView,
  });
});

afterEach(async () => {
  const { stopLivePanel } = await loadPanel();
  stopLivePanel();
  // İşaret deposu modül durumudur: testler birbirine taşımaz.
  resetLiveVoidDraw();
  deviceSession.reset();
  clearLiveScene(state.scene);
  clearHybridStage();
  restoreDomStubs();
  vi.useRealTimers();
});

describe("CANLI 3D paneli", () => {
  it("ham bayt teşhisi: bildirimin kendisini ve alan sayısını yazar", async () => {
    await new Promise((r) => setTimeout(r, 0));
    // Hiç bildirim gelmediyse "çerçeve cihazdan" DENMEZ.
    expect(els["live-frame-raw"].textContent).toBe(RAW_FRAME_NONE);
    const { noteRawFrame } = await import("../../device/rawFrame.js");
    // Cihazın gerçek bildirimi (diskteki ilk satır).
    noteRawFrame({ text: "93,803,802,536,85,-244,105,-210,-127,853,0,149\r\n", len: 47 });
    const line = els["live-frame-raw"].textContent;
    // Ham metin EKRANDA: virgüller ve sayılar cihazın kendi baytlarından.
    expect(line).toContain("«93,803,802,536,85,-244,105,-210,-127,853,0,149");
    expect(line).toContain("47 bayt");
    expect(line).toContain("11 virgül");
    expect(line).toContain("ham 12 alan");
    // Ayrıştırıcı bu testte satır üretmedi → çerçeve iddiası kurulmaz.
    expect(line).toContain("henüz satır üretmedi");
    expect(line).not.toContain("DÜŞÜREN BİZİZ");
  });

  it("ham bayt ile ayrıştırılan alan YAN YANA yazılır: çerçeve cihazdan", async () => {
    const { stopLivePanel, bindLivePanel } = await loadPanel();
    const { noteRawFrame } = await import("../../device/rawFrame.js");
    // Gerçek panel bağı yeniden kurulur (akış musluğu enjekte edilir): satır
    // `frameProfile` yerine buradan gelir — panelin kendi yolunu ölçeriz.
    stopLivePanel();
    let sink = null;
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
      subscribeRows: (fn) => {
        sink = fn;
        return () => { sink = null; };
      },
    });
    const names = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
    const row = [93, 803, 802, 536, 85, -244, 105, -210, -127, 853, 0, 149];
    sink(names, row);
    noteRawFrame({ text: "93,803,802,536,85,-244,105,-210,-127,853,0,149\r\n", len: 47 });
    const line = els["live-frame-raw"].textContent;
    expect(line).toContain("«93,803,802,536,85,-244,105,-210,-127,853,0,149");
    expect(line).toContain("11 virgül");
    expect(line).toContain("12 alan");
    expect(line).toContain("çerçeve CİHAZDAN (aynı satır)");
    expect(line).not.toContain("DÜŞÜREN BİZİZ");
    // Ayrıştırma bir alan düşürürse satır BİZİ suçlar (bayt aynı kalsa da).
    sink(names, row.slice(0, 11));
    expect(els["live-frame-raw"].textContent).toContain("DÜŞÜREN BİZİZ");
  });

  it("kayıt klasörünü ve son kayıt dosyasını tek satırda yazar", async () => {
    // İlk okuma bind anında asenkron başlar: bir tur bekle.
    await new Promise((r) => setTimeout(r, 0));
    const text = els["live-record-library"].textContent;
    expect(text).toContain("Kayıt klasörü: C:\\kayit\\recordings");
    expect(text).toContain("cihaz-ble-20261021-145804-380.bin");
    expect(text).toContain("152 KB");
    // Uzun yol kırılsa da tam metin ipucunda durur.
    expect(els["live-record-library"].title).toBe(text);
  });

  it("kayıt durunca satır yeniden okunur (son dosya tazelenir)", async () => {
    await new Promise((r) => setTimeout(r, 0));
    libraryFile = {
      ...libraryFile,
      count: 2,
      latest: {
        path: "C:\\kayit\\recordings\\cihaz-serial-20261021-160000-000.bin",
        fileName: "cihaz-serial-20261021-160000-000.bin",
        bytes: 2048,
        modifiedMs: Date.UTC(2026, 9, 21, 16, 0),
        complete: false,
      },
    };
    deviceSession.setRecord({
      active: false,
      path: "C:\\kayit\\recordings\\cihaz-serial-20261021-160000-000.bin",
      bytes: 2048,
      startedMs: 1,
      stoppedMs: 2,
    });
    await new Promise((r) => setTimeout(r, 0));
    const text = els["live-record-library"].textContent;
    expect(text).toContain("2 kayıt");
    expect(text).toContain("cihaz-serial-20261021-160000-000.bin");
    expect(text).toContain("yarım");
  });
  it("klasör düğmesi kayıt klasörünü açar ve yolu satırda yazar", async () => {
    await new Promise((r) => setTimeout(r, 0));
    // Klasör okununca düğme etkinleşir (ipucu hangi klasör olduğunu söyler).
    expect(els["btn-live-record-folder"].disabled).toBe(false);
    expect(els["btn-live-record-folder"].title).toContain("C:\\kayit\\recordings");
    expect(els["live-record-folder-note"].textContent).toBe("");

    els["btn-live-record-folder"].click();
    await new Promise((r) => setTimeout(r, 0));
    expect(openedFolders).toBe(1);
    expect(els["live-record-folder-note"].textContent).toBe(
      "Klasör açıldı: C:\\kayit\\recordings",
    );

    // Açma hatası sessizce yutulmaz: Rust'ın sebebi satıra yazılır.
    openFolderError = "Dosya gezgini açılamadı: engellendi";
    els["btn-live-record-folder"].click();
    await new Promise((r) => setTimeout(r, 0));
    expect(openedFolders).toBe(1);
    expect(els["live-record-folder-note"].textContent).toBe(
      "Klasör açılamadı: Dosya gezgini açılamadı: engellendi",
    );
  });

  it("klasör henüz oluşmadıysa düğme pasif ve boş klasör açılmaz", async () => {
    libraryFile = { dir: "C:\\kayit\\recordings", exists: false, count: 0, latest: null };
    deviceSession.setRecord({ active: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(els["live-record-library"].textContent).toContain("henüz oluşmadı");
    expect(els["btn-live-record-folder"].disabled).toBe(true);
    expect(els["btn-live-record-folder"].title).toContain("ilk kayıt");
    els["btn-live-record-folder"].click();
    await new Promise((r) => setTimeout(r, 0));
    expect(openedFolders).toBe(0);
    expect(els["live-record-folder-note"].textContent).toBe("");
  });

  it("son kayıtlar listede Rust sırasıyla durur, seçilen kayıt seçici olmadan yüklenir", async () => {
    await new Promise((r) => setTimeout(r, 0));
    const list = els["live-record-recent"];
    expect(list.disabled).toBe(false);
    expect(list.children.map((o) => o.value)).toEqual(libraryFile.recent.map((e) => e.path));
    // Satır metni zaman · dosya · boyut; yarım kayıt işareti görünür.
    expect(list.children[0].textContent).toContain("cihaz-ble-20261021-145804-380.bin");
    expect(list.children[0].textContent).toContain("152 KB");
    expect(list.children[1].textContent).toContain("⚠ yarım");
    // En yeni kayıt öntanımlı seçimdir; liste doluyken not basılmaz.
    expect(list.value).toBe(libraryFile.recent[0].path);
    expect(els["live-record-recent-note"].textContent).toBe("");
    expect(els["btn-live-replay-recent"].disabled).toBe(false);

    // Listeden ESKİ kaydı seç ve yükle: dosya seçici hiç çağrılmaz.
    recordingFile = {
      path: libraryFile.recent[1].path,
      fileName: libraryFile.recent[1].fileName,
      bytes: 2048,
      totalBytes: 2048,
      truncated: false,
      base64: recording([[0, 3, 4, 0, 0, 0], [1, 3, 4, 0, 5, 0]]),
    };
    list.value = libraryFile.recent[1].path;
    els["btn-live-replay-recent"].click();
    await new Promise((r) => setTimeout(r, 0));
    expect(requestedPaths).toEqual([libraryFile.recent[1].path]);
    expect(els["live-replay-status"].textContent).toBe(
      "cihaz-serial-20261020-090000-000.bin · 2 KB · 2 ölçüm noktası",
    );
  });

  it("liste tazelenirken operatörün seçimi korunur (kayıt olayı onu en yeniye çekmez)", async () => {
    await new Promise((r) => setTimeout(r, 0));
    const list = els["live-record-recent"];
    list.value = libraryFile.recent[1].path;
    // Kayıt olayı klasörü yeniden okur (liste yeniden basılır).
    deviceSession.setRecord({
      active: false,
      path: libraryFile.recent[0].path,
      bytes: 2048,
      startedMs: 1,
      stoppedMs: 2,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(list.children.length).toBe(2);
    expect(list.value).toBe(libraryFile.recent[1].path);
  });

  it("son kayıt listesi boşken düğme pasif, sebep satırı yazar", async () => {
    libraryFile = { dir: "C:\\kayit\\recordings", exists: true, count: 0, latest: null, recent: [] };
    deviceSession.setRecord({ active: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(els["live-record-recent"].disabled).toBe(true);
    expect(els["live-record-recent"].children.length).toBe(0);
    expect(els["btn-live-replay-recent"].disabled).toBe(true);
    expect(els["btn-live-replay-recent"].title).toContain("Kaydı başlat");
    expect(els["live-record-recent-note"].textContent).toContain("Kaydı başlat");
    els["btn-live-replay-recent"].click();
    await new Promise((r) => setTimeout(r, 0));
    expect(requestedPaths).toEqual([]);
  });

  it("sekme açıkken gelen ölçümü ızgaraya ve sahneye kurar", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);

    const group = liveSceneGroup(state.scene);
    expect(group).not.toBeNull();
    expect(group.getObjectByName(LIVE_SURFACE_NAME)).toBeTruthy();
    // 4 ölçüm → hücre sayısı ölçümden türer (uydurma dolgu yok).
    expect(els["live-stream-status"].textContent).toContain("canlı: 4 nokta");
    expect(els["live-stream-status"].textContent).toContain("son 5.00 · 5.00 m");
    // Çerçeve ÖLÇÜLEN sınıra TAM oturur: 5 × 5 m tarama → 5,1 m penceresi
    // (basamak yok; operatörün 20 × 10 m tahmini kullanılmaz, depoya da yazılmaz).
    const frameNote = els["live-frame-note"].textContent;
    expect(frameNote).toContain("Çerçeve 5.1 × 5.1 m · cihazdan (ölçülen 5.0 × 5.0 m)");
    // Açılış YAN görünüm (22° sabit): hedef %75 bir ölçüt değil — kalıcı
    // "hedef altı" alarmı kurulmaz, ÖLÇÜLEN doluluk yazılır (teşhis sürer).
    expect(frameNote).toMatch(/ · dikey %\d+$/);
    expect(frameNote).not.toContain("hedef %75 altı");
    expect(frameNote).not.toContain("harita yönü değişti");
    // YERLEŞİM TEŞHİSİ VARSAYILAN AÇIK: ilk açılışta satır görünür ve sayıyı yazar.
    expect(els["live-placement-note"].hidden).toBe(false);
    expect(els["live-placement-note"].textContent).toContain("merkez ");
    expect(liveSceneGroup(state.scene).userData.liveFrame).toEqual({ widthM: 5.1, lengthM: 5.1 });
    expect(readUiMemory().hybridFrame).toEqual({ widthM: 20, lengthM: 10 });
    expect(els["live-mode-note"].textContent).toContain("cihaz akışı sahneye yazılır");
    // Durgun durak yok (4 nokta, hepsi ayrı konumda) → sayı UYDURULMAZ.
    expect(els["live-noise-note"].textContent).toContain("gürültü tabanı ölçülemedi");
  });

  it("🎯 otomatik kadraj varsayılan AÇIK, anahtarla kapanır ve hatırlanır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    const box = els["live-auto-refit"];
    // Varsayılan: açık (operatör kapatmadıkça yeni ölçümde kadraj kurulur).
    expect(box.checked).toBe(true);
    expect(readUiMemory().liveAutoRefit).toBe(true);
    // Kapatma yazılır: karar `uiMemory.liveAutoRefit`ten okunur (tek depo).
    box.checked = false;
    box.dispatch("change", { target: box });
    expect(readUiMemory().liveAutoRefit).toBe(false);
    // Açma da yazılır; açılınca mevcut içerik beklenmeden kadrajlanır (hata yok).
    box.checked = true;
    box.dispatch("change", { target: box });
    expect(readUiMemory().liveAutoRefit).toBe(true);
  });

  it("🎯 otomatik kadraj: kamera durunca (veri değişmese de) bir kez kurar, panelde yazar, doluluğu silmez", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    // Kamera hareketini GERÇEK panel dinleyicisiyle ölç: controls'e `start`/`end`
    // veren bir dinleyici kaydı kurulur (`watchCameraGestures` bunu okur).
    const handlers = {};
    state.controls.addEventListener = (type, fn) => {
      (handlers[type] ||= []).push(fn);
    };
    const fire = (type) => (handlers[type] || []).forEach((fn) => fn());

    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);
    // ÖLÇÜLEN doluluk satırı çizimden sonra var (dikey %N).
    expect(els["live-frame-note"].textContent).toMatch(/dikey %\d+/);

    vi.useFakeTimers();
    // Operatör kamerayı oynatıp bırakır — YENİ VERİ YOK (puanlar değişmedi).
    fire("start");
    fire("end");
    expect(els["live-refit-note"].hidden).toBe(false);
    expect(els["live-refit-note"].textContent).toContain("2,5 s sonra kadraj kurulacak");
    vi.advanceTimersByTime(2700);
    vi.useRealTimers();

    // Tetiklendi ve panelde GÖRÜNÜR yazıyor (operatör "kuruldu mu?" okuyabilir).
    expect(els["live-refit-note"].hidden).toBe(false);
    expect(els["live-refit-note"].textContent).toContain("🎯 otomatik kadraj · kamera durdu");
    // Doluluk teşhisi SİLİNMEDİ (ölçülen sayı satırda kalır).
    expect(els["live-frame-note"].textContent).toMatch(/dikey %\d+/);

    // SÜREN hareket kadrajı beklemez: yeni `start` bekleyen zamanlayıcıyı iptal eder.
    vi.useFakeTimers();
    fire("end");
    fire("start");
    vi.advanceTimersByTime(3000);
    vi.useRealTimers();
    expect(els["live-refit-note"].textContent).toContain("kadraj kurulacak");
  });

  it("🎯 otomatik kadraj kapalıyken kamera duruşu kadraj kurmaz", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    const handlers = {};
    state.controls.addEventListener = (type, fn) => {
      (handlers[type] ||= []).push(fn);
    };
    const fire = (type) => (handlers[type] || []).forEach((fn) => fn());
    const box = els["live-auto-refit"];
    box.checked = false;
    box.dispatch("change", { target: box });

    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);
    vi.useFakeTimers();
    fire("start");
    fire("end");
    expect(els["live-refit-note"].hidden).toBe(true);
    vi.advanceTimersByTime(3000);
    vi.useRealTimers();
    expect(els["live-refit-note"].hidden).toBe(true);
  });

  it("yerleşim teşhis satırı varsayılan AÇIK, anahtarla kapanır ve hatırlanır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);

    const note = els["live-placement-note"];
    const toggle = els["live-placement-note-toggle"];
    // Varsayılan: açık + görünür + sayı yazılı (ilk açılışta teşhis hazır).
    expect(toggle.checked).toBe(true);
    expect(note.hidden).toBe(false);
    // KISA ek: yalnız kayma (çerçeve notu aynı satırda, tekrar edilmez).
    expect(note.textContent).toContain("merkez ");
    expect(note.textContent).not.toContain("çerçeve");
    expect(readUiMemory().livePlacementNote).toBe(true);
    // Sahnedeki KAYMA OKU aynı anahtardan doğar (satır gizliyken ok da olmaz).
    const arrow = () => liveSceneGroup(state.scene).getObjectByName("livePlacementArrow");
    expect(arrow()).toBeTruthy();

    // Kapanınca metin TEMİZLENİR: kapanan teşhisin bayat sayısı ekranda kalmaz.
    toggle.checked = false;
    toggle.dispatch("change", { target: toggle });
    expect(note.hidden).toBe(true);
    expect(note.textContent).toBe("");
    expect(readUiMemory().livePlacementNote).toBe(false);
    // Ok da KALKAR: gizli teşhis sahnede kalmaz.
    expect(arrow()).toBeFalsy();

    // Yeniden açılınca satır HEMEN yazılır (yeni tur beklenmez).
    toggle.checked = true;
    toggle.dispatch("change", { target: toggle });
    expect(note.hidden).toBe(false);
    expect(note.textContent).toContain("merkez ");
    expect(readUiMemory().livePlacementNote).toBe(true);
    expect(arrow()).toBeTruthy();
  });

  it("veri gelince boşluk çizim kartı AÇILIR (düğme pasif kalmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Bağlanışta çerçeve YOK: kart bunu söyler ve düğme pasiftir.
    expect(els["btn-live-void-mode"].disabled).toBe(true);
    expect(els["live-void-note"].textContent).toContain("Önce canlı yüzey çizilmeli");

    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);

    // Ölçülen çerçeve geldi: kart HER turda tazelenir, düğme açılır.
    expect(els["btn-live-void-mode"].disabled).toBe(false);
    expect(els["live-void-note"].textContent).toContain("Operatör işareti");
    // Derinliğin NEREDEN geldiği kartta yazılı: cihaz z göndermiyor, sayı tahmin.
    expect(els["live-void-note"].textContent).toContain("tahmin ediliyor");
    expect(els["live-void-note"].textContent).toContain("z göndermiyor");
    expect(els["live-void-stat"].textContent).toBe("boşluk işareti yok");

    // Çizim modu düğmesi kararı modülden okur (panel ikinci kural yazmaz).
    els["btn-live-void-mode"].click();
    expect(els["btn-live-void-mode"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-void-mode"].textContent).toContain("Çizim açık");
    expect(els["live-void-note"].textContent).not.toContain("Önce canlı yüzey");
  });

  it("boşluk işareti CİHAZ VERİSİYLE karşılaştırılır: düşüş olan/olmayan işaret", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // 11 × 11 tarama: taban 380–619 nT (σ ölçülebilsin), 0–1 m'de ALÇAK yama.
    points = [];
    for (let gx = 0; gx <= 10; gx += 1) {
      for (let gy = 0; gy <= 10; gy += 1) {
        const patch = gx >= 2 && gx <= 4 && gy >= 2 && gy <= 4;
        const value = patch ? 40 + (gx + gy) * 3 : 380 + ((gx * 37 + gy * 53) % 240);
        points.push(point(gx, gy, value));
      }
    }
    tickLivePanel();
    flushFrames(2);
    // DERİNLİK TAHMİNİ analizden gelir: 🔎 Analiz koşmadan "tahmini derinlik" yok.
    els["btn-live-analyze"].click();

    // İşaret 1 alçak yamanın üstünde, işaret 2 yüksek bölgede.
    setLiveVoidStrokes([
      [{ cellX: 0.3, cellY: 0.3, depthM: 1.5, radiusM: 1.2 }],
      [{ cellX: 0.8, cellY: 0.8, depthM: 2, radiusM: 0.8 }],
    ]);
    // Veri sayısı değişmediği için tur çizim yapmaz; kart `renderVoidDraw`i
    // çizim modu düğmesiyle tetikler (GERÇEK kullanıcı yolu, ikinci render yok).
    els["btn-live-void-mode"].click();
    expect(liveVoidMarkCount()).toBe(2);

    // Özet: kaç işaret + kaçında VERİ düşüş gösteriyor (tek kaynak: kanıt modülü).
    const stat = els["live-void-stat"].textContent;
    expect(stat).toContain("2 boşluk işareti");
    expect(stat).toContain("1 işarette veride düşüş var");
    expect(stat).toContain("1 işarette veride düşüş yok");

    const evidence = els["live-void-evidence"];
    expect(evidence.hidden).toBe(false);
    const lines = evidence.textContent.split("\n");
    expect(lines).toHaveLength(2);
    // İşaret 1: içindeki hücreler + eşik + hüküm + ÖLÇÜLEN alan.
    expect(lines[0]).toMatch(/^1 · \d+ hücre/);
    expect(lines[0]).toContain("eşik");
    expect(lines[0]).toContain("VERİDE DÜŞÜŞ VAR");
    expect(lines[0]).toContain("m² ölçülen alan");
    expect(lines[0]).toContain("x ");
    // Derinlik TAHMİNDEN yazılır (girilen 1,5 m ile karşılaştırılır) — cihaz
    // z göndermediği için "ölçülen derinlik" YAZILMAZ.
    expect(lines[0]).toMatch(/tahmini derinlik \d+\.\d m/);
    expect(lines[0]).toMatch(/girilen 1\.5 m · (TAHMİN BANDINDA|TAHMİNDEN SIĞ|TAHMİNDEN DERİN)/);
    expect(lines[1]).toMatch(/tahmini derinlik \d+\.\d m/);
    expect(lines[0]).not.toContain("ölçülen derinlik");
    expect(lines[1]).not.toContain("ölçülen derinlik");
    // İşaret 2: veri düşüş göstermiyor — "boşluk yok" DENMEZ.
    expect(lines[1]).toContain("VERİDE DÜŞÜŞ YOK");
    expect(lines[1]).not.toContain("m²");
    expect(lines[1]).not.toContain("boşluk yok");

    // İşaretler 2B haritada da görünür ve künye AYNI kanıtı yazar: yalnız
    // veride düşüş olan işaret mavidir (harita ikinci bir hüküm kurmaz).
    const planNote = els["live-plan-note"].textContent;
    expect(planNote).toContain("son nokta:");
    expect(planNote).toContain("2 işaret · 1'i mavi (veride düşüş)");
    // 🗑 işaretler silinince künye işaret iddiasını bırakır.
    els["btn-live-void-clear"].click();
    expect(els["live-plan-note"].textContent).not.toContain("işaret");
  });

  it("analiz koşmadan boşluk satırı derinlik YAZMAZ (girilen değer tahmin sayılmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    els["live-auto-analyze"].checked = false;
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);
    setLiveVoidStrokes([[{ cellX: 0.5, cellY: 0.5, depthM: 1.5, radiusM: 1.2 }]]);
    els["btn-live-void-mode"].click();
    const line = els["live-void-evidence"].textContent;
    expect(line).toContain("tahmini derinlik yok");
    expect(line).toContain("girilen 1.5 m");
    expect(line).not.toContain("tahmini derinlik 1.5 m");
    expect(line).not.toContain("ölçülen derinlik");
  });

  it("durgun durakta gürültü tabanını TEK satırda yazar", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Tarama + 8 okumalık durgun durak (aynı konum): yayılım ölçülebilir.
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    for (let i = 0; i < 8; i += 1) points.push(point(2.5, 2.5, 300 + [0, 4, -3, 6, 1, -5, 2, 3][i]));
    tickLivePanel();
    flushFrames(2);
    const line = els["live-noise-note"].textContent;
    // Birim "birim": kayıtlarda nT ölçeği kanıtlanmadı (reports/cihaz-kimlik/cerceve-ve-birimler.md).
    expect(line).toMatch(/^gürültü tabanı \d+\.\d birim · \d+ durgun durak · \d+ okuma$/);
    expect(line).toContain("8 okuma");
  });

  it("gürültü satırı HAM ölçümden yazılır (seviyelenmiş değerlerden değil)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Bloklar arası 600 nT kayma + her hücrede küçük yayılım: seviyeleme bloğu
    // düzeltir, cihaz gürültüsü HAM ölçümde kalır.
    const scan = (shift) => {
      const out = [];
      for (let i = 0; i < 400; i += 1) {
        const pos = i % 40;
        out.push(point((pos % 10) * 0.5, Math.floor(pos / 10) * 0.5, 200 + pos * 10 + shift + (i % 2 ? 4 : -4)));
      }
      return out;
    };
    points = scan(0);
    tickLivePanel();
    flushFrames(1);
    points = [...scan(0), ...scan(600)];
    tickLivePanel();
    flushFrames(1);
    expect(els["live-stream-status"].textContent).toContain("canlı: 800 nokta");
    expect(els["live-noise-note"].textContent).toBe(noiseFloorText(noiseFloor(points)));
  });

  it("sekme açık değilken tur hiçbir şey kurmaz/yazmaz", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "hybrid";
    els["live-stream-status"].textContent = "dokunulmadi";
    points = [point(1, 1)];
    tickLivePanel();
    expect(liveSceneGroup(state.scene)).toBeNull();
    expect(els["live-stream-status"].textContent).toBe("dokunulmadi");
  });

  it("🔄 Temizle koşan kadraj uçuşunu durdurur (kamera eski hedefe gitmez)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(1, 1)];
    tickLivePanel();
    flushFrames(1, performance.now() + 40);
    // Pencere büyüyor: uçuş yeniden hedeflenir.
    points = [...points, point(12, 14)];
    tickLivePanel();
    els["btn-live-clear"].click();
    const parked = state.camera.position.clone();
    flushFrames(6, performance.now() + 5000);
    expect(state.camera.position.distanceTo(parked)).toBe(0);
    expect(liveSceneGroup(state.scene)).toBeNull();
  });

  it("aynı nokta sayısıyla gelen tur sahneyi boşuna tazelemez", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    points = [point(0, 0), point(3, 3)];
    tickLivePanel();
    const first = liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME);
    tickLivePanel();
    const second = liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME);
    expect(second).toBe(first);
    // Yeni ölçüm gelince yüzey gerçekten yenilenir.
    points = [...points, point(6, 1)];
    tickLivePanel();
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBe(first);
    expect(els["live-stream-status"].textContent).toContain("3 nokta");
  });

  it("sekmeden çıkıp dönünce sahne yeniden kurulur (sayaç dolu/sahne boş kalmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    points = [point(0, 0), point(4, 2)];
    tickLivePanel();
    const first = liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME);
    // rail sekmeden çıkışta canlı sahneyi kaldırır (aynı fonksiyon).
    clearLiveScene(state.scene);
    expect(liveSceneGroup(state.scene)).toBeNull();
    // Nokta sayısı DEĞİŞMEDEN sekmeye dönüş: yüzey yine kurulmalı.
    tickLivePanel();
    expect(liveSceneGroup(state.scene)).not.toBeNull();
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBe(first);
    expect(els["live-stream-status"].textContent).toContain("canlı: 2 nokta");
  });

  describe("CANLI 3D mini kart bindirmesi (DOM bağlantısı)", () => {
    it("ölçü ve yön yokken 'yön yok' + 'ölçülmedi' yazar, cetvel boş kalır", async () => {
      const { tickLivePanel } = await loadPanel();
      globalThis.document.body.dataset.module = "live";
      points = [point(0, 0), point(4, 2)];
      tickLivePanel();
      expect(els["live-mini-heading"].textContent).toBe("yön yok");
      expect(els["live-mini-depth-text"].textContent).toBe("ölçülmedi");
      expect(els["live-mini-ruler"].children.length).toBe(0);
    });

    it("🔎 Analiz ölçülen derinlik üretince metin ve cetvel panel durumundan güncellenir", async () => {
      const { tickLivePanel } = await loadPanel();
      globalThis.document.body.dataset.module = "live";
      const scan = [];
      for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
        for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
          const d = Math.hypot(x - 1, y - 1);
          scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
        }
      }
      points = scan;
      tickLivePanel();
      expect(els["live-mini-depth-text"].textContent).toBe("ölçülmedi");

      els["btn-live-analyze"].click();
      const depthText = els["live-mini-depth-text"].textContent;
      expect(depthText).not.toBe("ölçülmedi");
      expect(depthText).toContain("en derin");
      expect(els["live-mini-ruler"].children.length).toBeGreaterThan(0);
      expect(els["live-mini-heading"].textContent).toBe("yön yok");
    });
  });

  it("🔎 Analiz: ekrandaki hücreler motora gider, liste + 3B gövdeler kurulur", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Hücre yokken düğme pasif: uydurma analiz başlatılamaz.
    expect(els["btn-live-analyze"].disabled).toBe(true);

    // 0,25 m aralıklı tarama + güçlü pozitif tepe (metal) — panel gerçek yolu.
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        const d = Math.hypot(x - 1, y - 1);
        scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
      }
    }
    points = scan;
    tickLivePanel();
    expect(els["btn-live-analyze"].disabled).toBe(false);

    els["btn-live-analyze"].click();
    // Satır ÖLÇÜLEN sayıları yazar (hücre · eşik · bulgu).
    const note = els["live-analysis-note"].textContent;
    expect(note).toContain("analiz:");
    expect(note).toContain("hücre");
    expect(note).toContain("σ");
    expect(note).not.toContain("veri değişti");
    // Liste VE sahne aynı tespit kümesinden: satır sayısı = gövde sayısı.
    const rows = els["live-structure-list"].children;
    expect(rows.length).toBeGreaterThan(0);
    // KATLANIR kart: ilk satırlarla açılır (sayı özette kalır, sonuç görünür).
    expect(els["live-detections-fold"].open).toBe(true);
    expect(els["live-detections-sub"].textContent).toContain("tespit");
    const group = liveStructuresGroup(state.scene);
    expect(group).not.toBeNull();
    expect(group.children.length).toBe(rows.length);
    // Satır metni HİBRİT listesiyle aynı sözcüklerden gelir (tür · ölçü · derinlik).
    expect(rows[0].textContent).toContain("m");
    expect(rows[0].textContent).toContain("·");

    // KONUM TAHMİNİ: aynı iz üç analiz turu görülünce (3 ölçüm) satır konum ve
    // belirsizliği yazar; ilk turda "yeterli ölçüm yok" der, konum uydurmaz.
    expect(els["live-position-note"].textContent).toContain("yeterli ölçüm yok");
    els["btn-live-analyze"].click();
    els["btn-live-analyze"].click();
    expect(els["live-position-note"].textContent).toContain("konum tahmini");
    expect(els["live-position-note"].textContent).toContain("belirsizlik");
    // Tespit başına liste: özetin yanında HER izin x/y · z · güven satırı.
    expect(els["live-position-list"].hidden).toBe(false);
    expect(els["live-position-list"].children.length).toBeGreaterThan(0);
    const positionRow = els["live-position-list"].children[0].textContent;
    expect(positionRow).toContain("· METAL · x ");
    expect(positionRow).toContain("y ");
    expect(positionRow).toContain("güven %");
    expect(positionRow).toContain("ölçüm");

    // Yeni veri gelince eski sonuç sessizce yapışmaz: satır yeniden analiz ister.
    points = [...scan, point(4, 4, 140)];
    tickLivePanel();
    expect(els["live-analysis-note"].textContent).toContain("veri değişti");

    // 🧹 Sahneyi temizle: gövdeler ve liste birlikte gider.
    els["btn-live-clear"].click();
    expect(liveStructuresGroup(state.scene)).toBeNull();
    expect(els["live-structure-list"].children.length).toBe(0);
    // Liste boşalınca kart kapanır (özet satırı kalır).
    expect(els["live-detections-fold"].open).toBe(false);
    // Eş zamanlı analiz varsayılan AÇIK: temizlikten sonra satır "henüz koşmadı"
    // ya da "eş zamanlı" der — ikisi de "eski sonuç yok" demektir, bulgu yazmaz.
    expect(els["live-analysis-note"].textContent).toMatch(/henüz koşmadı|eş zamanlı/);
  });

  it("🔎 listeden bir satıra tıklamak 3B'de gövdeye odaklar ve vurgular", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        const d = Math.hypot(x - 1, y - 1);
        scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const listEl = els["live-structure-list"];
    // Tarama + tek güçlü tepe → en az bir tespit (sayı motordan, sabit değil).
    expect(listEl.children.length).toBeGreaterThan(0);
    const group = liveStructuresGroup(state.scene);
    const before = state.controls.target.clone();

    // Operatör satıra basar: kamera gövde hizasına iner, gövde parlar.
    listEl.children[0].click();
    flushFrames(30, performance.now() + 3000);
    expect(state.controls.target.distanceTo(before)).toBeGreaterThan(0.5);
    // Gövde yüzeyin ALTINDA (ölçülen derinlik): odak oraya iner.
    expect(state.controls.target.y).toBeLessThan(0);
    expect(group.children.some((body) => body.userData.highlighted === true)).toBe(true);

    // Liste seçimi tek satırda ve işaretli (yeniden kurulmus liste).
    const activeRows = els["live-structure-list"].children.filter((row) => row.classList.contains("active"));
    expect(activeRows.length).toBe(1);

    // Yeni analiz yeni nesnelerdir: eski seçim taşınmaz.
    els["btn-live-analyze"].click();
    expect(els["live-structure-list"].children.every((row) => !row.classList.contains("active"))).toBe(true);
    expect(liveStructuresGroup(state.scene).children.every((body) => body.userData.highlighted === false)).toBe(true);
  });

  it("aynı satıra ikinci basım ve Escape odağı bırakır (kamera geri döner)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        const d = Math.hypot(x - 1, y - 1);
        scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const listEl = els["live-structure-list"];
    expect(listEl.children.length).toBeGreaterThan(0);
    const before = {
      position: state.camera.position.clone(),
      target: state.controls.target.clone(),
    };

    // 1) Satıra bas → odak (kamera gövde hizasına iner).
    listEl.children[0].click();
    flushFrames(30, performance.now() + 3000);
    expect(state.controls.target.distanceTo(before.target)).toBeGreaterThan(0.5);

    // 2) AYNI satıra İKİNCİ basım → odak bırakılır.
    els["live-structure-list"].children[0].click();
    flushFrames(30, performance.now() + 6000);
    expect(els["live-structure-list"].children.some((row) => row.classList.contains("active"))).toBe(false);
    expect(liveStructuresGroup(state.scene).children.every((body) => body.userData.highlighted === false)).toBe(true);
    // Kamera ODAKTAN ÖNCEKİ poza döner (yeni bir konum uydurulmaz).
    expect(state.controls.target.distanceTo(before.target)).toBeLessThan(0.02);
    expect(state.camera.position.distanceTo(before.position)).toBeLessThan(0.02);
    expect(els["status"].textContent).toContain("Odak kaldırıldı");

    // 3) Escape de aynı kapanış yolunu kullanır.
    els["live-structure-list"].children[0].click();
    flushFrames(30, performance.now() + 9000);
    expect(els["live-structure-list"].children[0].classList.contains("active")).toBe(true);
    let prevented = false;
    globalThis.window.dispatchEvent({
      type: "keydown",
      key: "Escape",
      preventDefault: () => { prevented = true; },
    });
    flushFrames(30, performance.now() + 12000);
    expect(prevented).toBe(true);
    expect(els["live-structure-list"].children.some((row) => row.classList.contains("active"))).toBe(false);
    expect(state.controls.target.distanceTo(before.target)).toBeLessThan(0.02);

    // 4) Odak yokken Escape hiçbir şey yapmaz (tuşu sahiplenmez).
    prevented = false;
    globalThis.window.dispatchEvent({
      type: "keydown",
      key: "Escape",
      preventDefault: () => { prevented = true; },
    });
    expect(prevented).toBe(false);

    // 5) CANLI 3D sekmesi açık değilken Escape odağı bırakmaz (başka
    //    yüzeyin tuşu olabilir; tuşu biz sahiplenmeyiz).
    els["live-structure-list"].children[0].click();
    flushFrames(30, performance.now() + 15000);
    globalThis.document.body.dataset.module = "hybrid";
    globalThis.window.dispatchEvent({ type: "keydown", key: "Escape", preventDefault: () => { prevented = true; } });
    expect(els["live-structure-list"].children[0].classList.contains("active")).toBe(true);
  });

  it("alt künye Hedef/Değerli hücreleri SEÇİM sonrası analizin metnini basar", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        const d = Math.hypot(x - 1, y - 1);
        scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const list = els["live-structure-list"];
    expect(list.children.length).toBeGreaterThan(0);
    // Seçimden ÖNCE künye analiz metni TAŞIMAZ (hücre boş ya da "—"): test
    // kendi başına karar verir, önceki testin bıraktığı DOM'a yaslanmaz.
    expect(els["stage-foot-targets"].textContent).not.toMatch(/\d+ (metal|tünel|oda|mezar)/);
    expect(els["stage-foot-precious"].textContent).not.toMatch(/yüksek|düşük|belirsiz/);

    // Operatör satıra basar → künye AYNI analizden beslenir.
    list.children[0].click();
    // Hedef hücresi listedeki tespitlerin tür sayımıdır: satırlar ile hücre
    // AYNI kümeyi anlatır (panel kendi sayımını yazmaz).
    const counts = { tunnel: 0, metal: 0, room: 0, tomb: 0 };
    for (const row of list.children) {
      const text = row.textContent;
      if (text.includes("TÜNEL")) counts.tunnel += 1;
      else if (text.includes("METAL")) counts.metal += 1;
      else if (text.includes("MEZAR")) counts.tomb += 1;
      else if (text.includes("ODA")) counts.room += 1;
    }
    expect(counts.metal).toBe(list.children.length);
    expect(els["stage-foot-targets"].textContent).toBe(
      `0 tünel · ${counts.metal} metal · 0 oda · 0 mezar`,
    );
    // Değerli hücresi metalin ÖLÇÜLEN en düşük yayılımından okunur: sentetik
    // tepe keskindir (yayılım ≤ %60) → "yüksek"; gerekçe `title`da durur.
    // HANGİ OBJE + ORAN: hücre listedeki numarayı ve ölçülen yayılım yüzdesini
    // de yazar (`preciousObjectText`); numara listede METAL satırına düşmeli.
    const preciousText = els["stage-foot-precious"].textContent;
    expect(preciousText).toMatch(/^yüksek · #\d+ metal · yayılım %\d+$/);
    const preciousRow = Number((preciousText.match(/#(\d+)/) || [])[1]);
    expect(preciousRow).toBeGreaterThanOrEqual(1);
    expect(preciousRow).toBeLessThanOrEqual(list.children.length);
    expect(list.children[preciousRow - 1].textContent).toContain("METAL");
    expect(els["stage-foot-precious"].title).toMatch(/^en düşük metal yayılımı %\d+/);
    // "yüksek" metni ÖLÇÜLEN sayıyla tutarlı olmalı: title'daki yayılım keskin
    // bandın içinde. Eşik modülün kendi sabitinden okunur (test ikinci eşik yazmaz).
    const spreadPct = Number((els["stage-foot-precious"].title.match(/%([\d.]+)/) || [])[1]);
    expect(Number.isFinite(spreadPct)).toBe(true);
    expect(spreadPct).toBeLessThanOrEqual(Math.round(SPREAD_SHARP * 100));
    expect(spreadPct).toBeLessThan(SPREAD_OXIDIZED * 100);
    // Hücredeki oran TITLE'daki ölçüyle AYNI olmalı (ikinci oran yazılmadı).
    const shownPct = Number((preciousText.match(/yayılım %(\d+)/) || [])[1]);
    expect(shownPct).toBe(Math.round(spreadPct));

    // 🧹 Temizle: künye eski analizin sayılarını taşımaz.
    els["btn-live-clear"].click();
    expect(els["stage-foot-targets"].textContent).toBe("—");
    expect(els["stage-foot-precious"].textContent).toBe("—");
  });

  it("liste KLAVYEYLE gezilir: ok tuşları imleç, Enter seçer, Escape bırakır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // İKİ ayrı tepe: klavye gezintisi en az iki satır ister (tek tespitli
    // listede "sonraki satır" ölçülemez).
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        const a = Math.hypot(x + 1.5, y + 1.5);
        const b = Math.hypot(x - 1.5, y - 1.5);
        scan.push(point(
          x,
          y,
          100
            + 700 * Math.exp(-(a * a) / (2 * 0.45 * 0.45))
            + 700 * Math.exp(-(b * b) / (2 * 0.45 * 0.45)),
        ));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const list = () => els["live-structure-list"];
    expect(list().children.length).toBeGreaterThan(1);

    // 1) Roving tabindex: listede TEK Tab durağı (imleç yokken ilk satır);
    //    satırlar seçenek olarak işaretli, seçim yok.
    expect(list().children[0].tabIndex).toBe(0);
    expect(list().children.slice(1).every((row) => row.tabIndex === -1)).toBe(true);
    expect(list().children[0].attrs.role).toBe("option");
    expect(list().children[0].attrs["aria-selected"]).toBe("false");

    // 2) ArrowDown imleci taşır, SEÇİM yapmaz (kamera kıpırdamaz).
    const targetBefore = state.controls.target.clone();
    const down = list().dispatch("keydown", { key: "ArrowDown", target: list().children[0] });
    expect(down.defaultPrevented).toBe(true);
    expect(list().children[1].tabIndex).toBe(0);
    expect(list().children[0].tabIndex).toBe(-1);
    expect(globalThis.document.activeElement).toBe(list().children[1]);
    expect(state.controls.target.distanceTo(targetBefore)).toBe(0);
    expect(list().children.some((row) => row.classList.contains("active"))).toBe(false);

    // End → son satır, Home → ilk satır (sarma yok).
    list().dispatch("keydown", { key: "End", target: list().children[1] });
    expect(globalThis.document.activeElement).toBe(list().children[list().children.length - 1]);
    list().dispatch("keydown", { key: "Home", target: list().children[list().children.length - 1] });
    expect(globalThis.document.activeElement).toBe(list().children[0]);

    // PageDown on satır atlar; liste on satırdan kısaysa son satıra oturur.
    const pageDown = list().dispatch("keydown", { key: "PageDown", target: list().children[0] });
    expect(pageDown.defaultPrevented).toBe(true);
    expect(globalThis.document.activeElement).toBe(list().children[list().children.length - 1]);
    list().dispatch("keydown", { key: "Home", target: list().children[list().children.length - 1] });
    expect(globalThis.document.activeElement).toBe(list().children[0]);

    // 3) Enter seçer: kamera gövdeye iner, satır .active + aria-selected;
    //    liste yeniden kurulsa da KLAVYE odağı aynı satırda kalır.
    const chosenText = list().children[0].textContent;
    const enter = list().dispatch("keydown", { key: "Enter", target: list().children[0] });
    expect(enter.defaultPrevented).toBe(true);
    flushFrames(30, performance.now() + 3000);
    expect(state.controls.target.distanceTo(targetBefore)).toBeGreaterThan(0.5);
    expect(list().children[0].classList.contains("active")).toBe(true);
    expect(list().children[0].attrs["aria-selected"]).toBe("true");
    expect(list().children[0].textContent).toBe(chosenText);
    expect(globalThis.document.activeElement).toBe(list().children[0]);

    // 4) Aynı satırda Enter odağı bırakır (ikinci basımla AYNI yol).
    list().dispatch("keydown", { key: "Enter", target: list().children[0] });
    flushFrames(30, performance.now() + 6000);
    expect(list().children.some((row) => row.classList.contains("active"))).toBe(false);

    // 5) Escape seçimi bırakır, klavye odağı satırda kalır.
    list().dispatch("keydown", { key: "Enter", target: list().children[0] });
    flushFrames(30, performance.now() + 9000);
    expect(list().children[0].classList.contains("active")).toBe(true);
    globalThis.window.dispatchEvent({ type: "keydown", key: "Escape", preventDefault() {} });
    flushFrames(30, performance.now() + 12000);
    expect(list().children.some((row) => row.classList.contains("active"))).toBe(false);
    expect(globalThis.document.activeElement).toBe(list().children[0]);

    // 6) Yeni analiz seçimi taşımaz ve durum satırı eski objeyi işaretlemez
    //    ("Odak: 18. METAL" derken liste seçimsiz kalıyordu — ölçüldü).
    list().dispatch("keydown", { key: "Enter", target: list().children[0] });
    flushFrames(30, performance.now() + 15000);
    expect(els["status"].textContent).toContain("Odak:");
    els["btn-live-analyze"].click();
    flushFrames(30, performance.now() + 18000);
    expect(list().children.some((row) => row.classList.contains("active"))).toBe(false);
    expect(els["status"].textContent).not.toContain("Odak:");
    expect(liveStructuresGroup(state.scene).children.every((body) => body.userData.highlighted === false)).toBe(true);
  });

  it("Shift+tık aralık, Ctrl+tık tekil seçer; kamera seçilenlerin tamamını kadraja alır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // 5×5 tepe: aralık seçimi için yeterli satır (24 tespit üretir).
    const peaks = [];
    for (let gy = -2; gy <= 2; gy += 1) {
      for (let gx = -2; gx <= 2; gx += 1) peaks.push([gx * 1.2, gy * 1.2]);
    }
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        let magnetic = 100;
        for (const [px, py] of peaks) {
          const d = Math.hypot(x - px, y - py);
          magnetic += 800 * Math.exp(-(d * d) / (2 * 0.22 * 0.22));
        }
        scan.push(point(x, y, magnetic));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const list = () => els["live-structure-list"];
    const group = () => liveStructuresGroup(state.scene);
    const activeRows = () => list().children.filter((row) => row.classList.contains("active"));
    const highlighted = () => group().children.filter((body) => body.userData.highlighted === true).length;
    expect(list().children.length).toBeGreaterThan(4);

    // 1) Tek tık + Shift+tık → 0..2 aralığı seçili ve ÜÇÜ birlikte vurgulu.
    list().children[0].dispatch("click", { target: list().children[0] });
    expect(highlighted()).toBe(1);
    list().children[2].dispatch("click", { target: list().children[2], shiftKey: true });
    flushFrames(30, performance.now() + 3000);
    expect(activeRows().length).toBe(3);
    expect(list().children.slice(0, 3).map((row) => row.attrs["aria-selected"])).toEqual(["true", "true", "true"]);
    expect(list().children[3].attrs["aria-selected"]).toBe("false");
    expect(highlighted()).toBe(3);
    // Kamera çapası seçilen ÜÇ gövdenin sınır kutusunun merkezinde.
    // Beklenen merkez SEÇİLEN (vurgulu) gövdelerden — liste güce göre sıralıdır,
    // yani ilk üç satır ilk üç gövde değildir.
    const bodies = group().children
      .filter((body) => body.userData.highlighted === true)
      .map((body) => body.position);
    expect(bodies.length).toBe(3);
    const centerX = (Math.min(...bodies.map((p) => p.x)) + Math.max(...bodies.map((p) => p.x))) / 2;
    const centerZ = (Math.min(...bodies.map((p) => p.z)) + Math.max(...bodies.map((p) => p.z))) / 2;
    expect(state.controls.target.x).toBeCloseTo(centerX, 1);
    expect(state.controls.target.z).toBeCloseTo(centerZ, 1);
    expect(els["status"].textContent).toContain("3 obje");

    // 2) Ctrl+tık seçime EKLER, aynı satırda tekrar Ctrl+tık ÇIKARIR.
    list().children[3].dispatch("click", { target: list().children[3], ctrlKey: true });
    flushFrames(30, performance.now() + 6000);
    expect(activeRows().length).toBe(4);
    expect(highlighted()).toBe(4);
    expect(els["status"].textContent).toContain("4 obje");
    list().children[3].dispatch("click", { target: list().children[3], ctrlKey: true });
    flushFrames(30, performance.now() + 9000);
    expect(activeRows().length).toBe(3);
    expect(list().children[3].classList.contains("active")).toBe(false);

    // 3) Düz tık seçimi TEKE indirir (önceki aralık kalmaz).
    list().children[1].dispatch("click", { target: list().children[1] });
    flushFrames(30, performance.now() + 12000);
    expect(activeRows().length).toBe(1);
    expect(list().children[1].classList.contains("active")).toBe(true);
    expect(highlighted()).toBe(1);

    // 4) Shift+Ok: imleçle birlikte aralık büyür (çapa korunur).
    list().children[1].focus();
    list().dispatch("keydown", { key: "ArrowDown", target: list().children[1], shiftKey: true });
    flushFrames(30, performance.now() + 15000);
    expect(activeRows().length).toBe(2);
    expect(list().children[2].classList.contains("active")).toBe(true);
    list().dispatch("keydown", { key: "ArrowDown", target: document.activeElement, shiftKey: true });
    flushFrames(30, performance.now() + 18000);
    expect(activeRows().length).toBe(3);
    expect(list().children[3].classList.contains("active")).toBe(true);

    // 5) Ctrl+Boşluk imleçteki satırı seçimden ÇIKARIR.
    const cursorIndex = list().children.indexOf(document.activeElement);
    list().dispatch("keydown", { key: " ", target: document.activeElement, ctrlKey: true });
    flushFrames(30, performance.now() + 21000);
    expect(activeRows().length).toBe(2);
    expect(list().children[cursorIndex].classList.contains("active")).toBe(false);

    // 6) Escape TÜM seçimi bırakır (gövdeler de normale döner).
    globalThis.window.dispatchEvent({ type: "keydown", key: "Escape", preventDefault() {} });
    flushFrames(30, performance.now() + 24000);
    expect(activeRows().length).toBe(0);
    expect(highlighted()).toBe(0);
    expect(els["status"].textContent).toContain("Odak kaldırıldı");
  });

  it("çoklu seçimde hedef derinlik ARALIĞIN ORTASIDIR ve aralık durum satırında yazılır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Derinlikleri AYRIŞAN tespitler: 5×5 tepe (ölçüldü: 1,7–3,0 m).
    const peaks = [];
    for (let gy = -2; gy <= 2; gy += 1) {
      for (let gx = -2; gx <= 2; gx += 1) peaks.push([gx * 1.2, gy * 1.2]);
    }
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        let magnetic = 100;
        for (const [px, py] of peaks) {
          const d = Math.hypot(x - px, y - py);
          magnetic += 800 * Math.exp(-(d * d) / (2 * 0.22 * 0.22));
        }
        scan.push(point(x, y, magnetic));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const list = () => els["live-structure-list"];
    const rows = list().children;
    // Satır metni kendi derinliğini taşır ("… 2.4 m derinlik"): biçim TEK
    // kaynaktan geldiği için test de ondan okur.
    // Birim sözcüğü kaynağa bağlıdır ("m" yalnız konum metre ise; adım
    // ızgarasında "birim") — test ikisini de okur.
    const depths = rows.map((row) => {
      const m = /([\d.,]+) (?:m|birim) derinlik/.exec(row.textContent);
      return m ? Number(m[1].replace(",", ".")) : null;
    });
    const known = depths.filter((d) => d !== null);
    expect(known.length).toBeGreaterThan(1);
    const min = Math.min(...known);
    const max = Math.max(...known);
    expect(max).toBeGreaterThan(min);

    // En sığ + en derin satırı Ctrl ile seç (aralık uçları).
    const mi = depths.indexOf(min);
    const ma = depths.indexOf(max);
    expect(mi).toBeGreaterThanOrEqual(0);
    expect(ma).toBeGreaterThanOrEqual(0);
    // Liste her seçimde yeniden kurulur: satırlar HER adımda tazelenir.
    const clickRow = (position, modifier = {}) => {
      const node = list().children[position];
      node.dispatch("click", { target: node, ...modifier });
    };
    clickRow(mi, { ctrlKey: true });
    clickRow(ma, { ctrlKey: true });
    flushFrames(30, performance.now() + 3000);
    expect(state.controls.target.distanceTo(new state.controls.target.constructor(0, 0, 0))).toBeGreaterThan(0);

    // Hedef y = −(aralığın ORTASI). Eski kural ortalama alıyordu; ikisi
    // ayrışıyorsa hedef ortalamada OLAMAZ (kural gerçekten değişmiş demek).
    const mid = (min + max) / 2;
    expect(state.controls.target.y).toBeCloseTo(-mid, 1);
    expect(els["status"].textContent).toContain(`derinlik ${min.toFixed(1)}–${max.toFixed(1)} m`);
    expect(els["status"].textContent).toContain("2 obje");

    // DERİNLİK ÖLÇEĞİ: kamera aralığı sığdırır, ölçek gövde ayrımını gösterir.
    // İki uç satır seçili → bant (min–max) + iki çentik + bant yazısı.
    const band = els["stage-depth-band"];
    expect(band.style.top).toBeTruthy();
    expect(Number.parseFloat(band.style.height)).toBeGreaterThan(0);
    expect((els["stage-depth-focus-ticks"].innerHTML.match(/stage-focus-tick/g) || [])).toHaveLength(2);
    // Birim kaynaktan ("m" yalnız konum metre ise; adım ızgarasında "birim") —
    // cetvel kendi birimini uydurmaz.
    const unitWord = rows[0].textContent.includes("birim derinlik") ? "birim" : "m";
    expect(els["stage-focus-caption"].textContent).toContain(`${min.toFixed(1)} ${unitWord}`);
    expect(els["stage-focus-caption"].textContent).toContain(`${max.toFixed(1)} ${unitWord}`);
    // Aralık küçükken (≈1,3 m) kamera taban yükseklikte kalır: oran
    // `FOCUS_LEVEL_HEIGHT_SCALE / hypot(0.75, 0.80)` = 0,109 (uydurma yükselme yok).
    const cam = state.camera.position;
    const target = state.controls.target;
    const horizontal = Math.hypot(cam.x - target.x, cam.z - target.z);
    expect((cam.y - target.y) / horizontal).toBeCloseTo(0.12 / Math.hypot(0.75, 0.8), 2);

    // TÜM satırlar: geniş aralıkta da hedef aralığın ortasıdır ve kamera
    // taban yüksekliğin ALTINA inmez (aralık büyükse yükselir).
    for (let i = 0; i < rows.length; i += 1) clickRow(i, { ctrlKey: true });
    flushFrames(30, performance.now() + 6000);
    const selected = list().children.filter((row) => row.classList.contains("active"));
    expect(selected.length).toBeGreaterThan(1);
    expect(els["status"].textContent).toContain(`${selected.length} obje`);
    expect(state.controls.target.y).toBeCloseTo(-(min + max) / 2, 1);
    const wideCam = state.camera.position;
    const wideTarget = state.controls.target;
    const wideRatio = (wideCam.y - wideTarget.y)
      / Math.hypot(wideCam.x - wideTarget.x, wideCam.z - wideTarget.z);
    expect(wideRatio).toBeGreaterThanOrEqual(0.12 / Math.hypot(0.75, 0.8) - 1e-6);

    // Tek satır: hedef o objenin derinliğine iner (tek objede davranış aynı).
    clickRow(mi);
    flushFrames(30, performance.now() + 9000);
    expect(state.controls.target.y).toBeCloseTo(-min, 1);
    expect(els["status"].textContent).not.toContain("–");
    // Tek derinlik = bant yok: ölçek seçimle birlikte gizlenir.
    expect(els["stage-depth-focus"].style.display).toBe("none");
  });

  it("uçuş SÜRERKEN bırakılan odakta kamera tek yönde geri döner (titreme yok)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const scan = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        const d = Math.hypot(x - 1, y - 1);
        scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
      }
    }
    points = scan;
    tickLivePanel();
    els["btn-live-analyze"].click();
    const home = state.camera.position.clone();

    // Odak uçuşu BAŞLAR, bitmeden aynı satıra ikinci basım gelir.
    const t0 = performance.now();
    els["live-structure-list"].children[0].click();
    flushFrames(3, t0 + 200); // uçuş yarıda
    els["live-structure-list"].children[0].click();
    // Geri uçuş sırasında kamera eve YAKLAŞIR; iptal edilmeyen eski uçuş
    // her karede objeye geri çekerdi (ölçülen: mesafe artıyordu).
    let previous = state.camera.position.distanceTo(home);
    for (let step = 1; step <= 12; step += 1) {
      flushFrames(1, t0 + 200 + step * 90);
      const distance = state.camera.position.distanceTo(home);
      expect(distance).toBeLessThanOrEqual(previous + 1e-6);
      previous = distance;
    }
    expect(previous).toBeLessThan(0.05); // eve vardı
  });

  it("🔎 Analiz gövdeleri sekme dönüşünde geri konur (liste ile sahne ayrışmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(1, 1), point(2, 0), point(0, 2), point(2, 2)];
    tickLivePanel();
    els["btn-live-analyze"].click();
    const before = liveStructuresGroup(state.scene);

    // rail sekmeden çıkışta canlı sahneyi kaldırır (aynı fonksiyon).
    clearLiveScene(state.scene);
    expect(liveStructuresGroup(state.scene)).toBeNull();

    // Nokta sayısı değişmeden dönüş: yüzey kurulurken analiz gövdeleri de döner.
    tickLivePanel();
    const after = liveStructuresGroup(state.scene);
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    expect(after.children.length).toBe(els["live-structure-list"].children.length);
  });

  it("yeni kayıt yüklenince önceki taramanın işaretleri kaldırılır (kanıt taşınmaz)", async () => {
    const { tickLivePanel, loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);

    // A taramasının operatör işaretleri (hücre uzayında).
    setLiveVoidStrokes([
      [{ cellX: 0.4, cellY: 0.4, depthM: 1.5, radiusM: 0.5 }],
      [{ cellX: 0.6, cellY: 0.6, depthM: 2, radiusM: 0.5 }],
    ]);
    expect(liveVoidMarkCount()).toBe(2);

    recordingFile = {
      path: "C:/kayit/baska-tarama.bin",
      fileName: "baska-tarama.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/baska-tarama.bin");

    expect(liveVoidMarkCount()).toBe(0);
    expect(els["live-void-stat"].textContent).toBe("boşluk işareti yok");
    expect(els["live-void-note"].textContent).toBe(
      "Yeni kayıt yüklendi — önceki taramanın 2 işareti kaldırıldı.",
    );
  });

  it("kayıt yüklenir, oynatma noktaları kare kare akar ve mod canlıya döner", async () => {
    const { tickLivePanel, loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    points = [point(0, 0), point(1, 1)];
    tickLivePanel();
    const liveSurface = liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME);

    recordingFile = {
      path: "C:/kayit/cihaz.bin",
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
        [3, 3, 4, 0, 5, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz.bin");
    expect(els["live-replay-status"].textContent).toBe("cihaz.bin · 4 KB · 4 ölçüm noktası");
    expect(els["live-replay-note"].textContent).toContain("▶ Oynat");
    expect(els["btn-live-replay-start"].disabled).toBe(false);

    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(els["live-mode-note"].textContent).toContain("canlı akış sahneye yazılmaz");
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/4 nokta (%25)");
    // Canlı yüzey kaldırıldı: oynatma canlının üstüne binmez.
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBe(liveSurface);

    // Plan 4 nokta için 4 kare: ilerleme ÖLÇÜLEN ilerlemeyi yazar.
    vi.advanceTimersByTime(120 * 2);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 3/4 nokta (%75)");
    vi.advanceTimersByTime(120);
    expect(els["btn-live-replay-stop"].disabled).toBe(true);
    expect(els["live-mode-note"].textContent).toContain("cihaz akışı sahneye yazılır");
    // Kayıt ELDE kalır: aynı dosya yeniden oynatılabilir.
    expect(els["live-replay-status"].textContent).toBe("cihaz.bin · 4 KB · 4 ölçüm noktası");
    expect(els["btn-live-replay-start"].disabled).toBe(false);

    // Oynatma bitti: cihazdan VERİ YOKKEN kaydın yüzeyi silinmez (gerçek
    // dosyayla ölçüldü: oynatma sonrası ilk canlı tur sahneyi temizliyordu).
    vi.useRealTimers();
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBeNull();
    points = [];
    tickLivePanel();
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBeNull();
    expect(els["live-stream-status"].textContent).toContain("ölçüm noktası yok");

    // Canlı veri gelince yüzey onunla değişir.
    points = [point(0, 0), point(1, 1), point(2, 2)];
    tickLivePanel();
    expect(els["live-stream-status"].textContent).toContain("canlı: 3 nokta");
  });

  it("konum reddedilen kayıtta ▶ Oynat açılır ve seri kare kare akar", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Gerçek davranış: |çift| sabit 1 035 sayaç birimi, bileşenler yay çiziyor
    // (arşivdeki 10 kayıt) → konum kapısı reddeder, nokta YOK, seri VAR.
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      const rad = (2 * Math.PI * i) / 60;
      const x = Math.round(1035 * Math.cos(rad));
      const y = Math.round(1035 * Math.sin(rad));
      rows.push(`1,${x},${y},0,40,-171,-129,-145,-83,-954,0,163`);
    }
    recordingFile = {
      path: "C:/kayit/egim.bin",
      fileName: "egim.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: Buffer.from(`${rows.join("\r\n")}\r\n`, "utf8").toString("base64"),
    };
    await loadLiveRecording("C:/kayit/egim.bin");
    // Künye dosyanın okunduğunu ve NEDEN harita çizilmediğini yazar.
    expect(els["live-replay-status"].textContent).toContain("egim.bin");
    expect(els["live-replay-status"].textContent).toContain("konum yok — çift eğim/yönelim");
    // DÜZELTME: seri varken düğmeler AÇIK (önce nokta yok diye kapalıydı).
    expect(els["btn-live-replay-start"].disabled).toBe(false);
    expect(els["btn-live-replay-prev"].disabled).toBe(false);
    expect(els["btn-live-replay-next"].disabled).toBe(false);

    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(els["live-mode-note"].textContent).toContain("canlı akış sahneye yazılmaz");
    // Sayaç nokta DEĞİL ölçüm yazar (harita yok, tek hat akıyor).
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/60 ölçüm");
    expect(els["live-stream-status"].textContent).not.toContain("nokta");
    // 2B kart o karenin dilimini anlatır (konum iddiası yok).
    expect(els["live-plan-note"].textContent).toContain("|B| tek hat");
    expect(els["live-plan-note"].textContent).toContain("ölçüm sırası");
    // Kare kare ilerler, son karede tamamlanır ve mod canlıya döner.
    vi.advanceTimersByTime(120 * 47);
    expect(els["btn-live-replay-stop"].disabled).toBe(true);
    expect(els["live-mode-note"].textContent).toContain("cihaz akışı sahneye yazılır");
    // Kayıt ELDE kalır: aynı dosya yeniden oynatılabilir.
    expect(els["btn-live-replay-start"].disabled).toBe(false);
    vi.useRealTimers();
  });

  it("tek çekim kartı kayıt özetini yazar (ölçü + tutuş, karar yok)", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // 60° yay: |çift| sabit (~1G) → konum kapısı reddeder, seri + tutuş taşınır.
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      const rad = (i * Math.PI) / 180;
      rows.push([
        i,
        Math.round(1035 * Math.cos(rad)),
        Math.round(1035 * Math.sin(rad)),
        10, 20, 30, -100, -120, -80, 40, 0, 100,
      ]);
    }
    recordingFile = {
      path: "C:/kayit/cekim.bin",
      fileName: "cekim.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: csvRecording(rows),
    };
    await loadLiveRecording("C:/kayit/cekim.bin");
    const text = els["live-shot-note"].textContent;
    expect(text).toContain("Tek çekim (kayıt)");
    expect(text).toContain("60 ölçüm");
    // |B| tek kanal #10'dan okunur (operatör testi): 40. Eksenlerden hypot
    // (√(10²+20²+30²) ≈ 37,4) HESAPLANMAZ — büyüklük eşlenen sensörden gelir.
    expect(text).toContain("sabit 40,0 birim");
    expect(text).not.toContain("37,4");
    expect(text).toContain("eğim yayılımı ±17");
    // Kart hüküm VERMEZ (eşik uydurulmaz) — ölçüyü yazar.
    expect(text).not.toMatch(/metal|tespit/i);
  });

  it("tek çekim kartı canlı ölçüde de yazar (tutuş yalnız konum reddedilirse)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(1, 1), point(2, 0)];
    tickLivePanel();
    const text = els["live-shot-note"].textContent;
    expect(text).toContain("Tek çekim (canlı)");
    expect(text).toContain("3 ölçüm");
    // Başsız ortamda konum notu boştur: açılar konum yönü sayılır, tutuş yazılmaz.
    expect(text).not.toContain("eğim yayılımı");
  });

  it("oynatma durdurulunca künye ile ok AYNI kareyi anlatır (kaydın sonu yazılmaz)", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Konum sırası: dört kadranı dolaşan 12 nokta (0°…330°, r = 5 m), sonra
    // kaydın sonu (0,9). 12. karede durdurulunca ÇİZİLEN son nokta
    // (4,33;−2,50), kaydın sonu ise (0,9). Ham 12 kanallı kayıtta adlandırılmış
    // bir ivmeölçer üçlüsü YOK → baş ölçülemez; ok çizilmez ve künye ÖLÇÜLEN
    // sebebi yazar (pusula alanı yok).
    const orbit = [
      [5, 0], [4.33, 2.5], [2.5, 4.33], [0, 5], [-2.5, 4.33], [-4.33, 2.5],
      [-5, 0], [-4.33, -2.5], [-2.5, -4.33], [0, -5], [2.5, -4.33], [4.33, -2.5],
    ];
    recordingFile = {
      path: "C:/kayit/yon.bin",
      fileName: "yon.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        ...orbit.map(([x, y], i) => [i, 3, 4, 0, x, y]),
        [orbit.length, 3, 4, 0, 0, 9],
      ]),
    };
    await loadLiveRecording("C:/kayit/yon.bin");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/13 nokta");
    vi.advanceTimersByTime(120 * 11);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 12/13 nokta");
    els["btn-live-replay-stop"].click();
    vi.useRealTimers();
    // ÖLÇÜLEN iddia: künye bırakılan karenin son noktasını yazar; kaydın son
    // noktası (0,9) künyeye sızmaz. Ok yoksa sebebi de AYNI satırdadır.
    expect(els["live-plan-note"].textContent).toContain("son nokta: x 4.3");
    // Bu kayıtta manyetik kanal sabit (DC) ama ADLANDIRILMIŞ ivme üçlüsü yok:
    // kapı sıradaki gerçek sebebi yazar, ok çizilmez.
    expect(els["live-plan-note"].textContent).toContain("yön oku yok — yerçekimi referansı geçersiz");
    expect(els["live-plan-note"].textContent).toContain("ivmeölçer üçlüsü yok");
    expect(els["live-plan-note"].textContent).not.toContain("y 9.0");
    expect(els["live-plan-note"].textContent).not.toContain("yön oku 3");
    // CETVEL künyesi: harita çerçevesi ve açı kuralı yazılır, kuzey iddiası yok.
    expect(els["live-plan-ruler-note"].textContent).toContain("cetvel: K üstte");
    expect(els["live-plan-ruler-note"].textContent).toContain("0° = D (haritanın sağı)");
    expect(els["live-plan-ruler-note"].textContent).toContain("pusula kuzeyi değil");
  });

  it("manyetik izli oynatmada 2B künye son adım + baş başta, ızgara sonda", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/manyetik-iz.bin",
      fileName: "manyetik-iz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: magneticWalkingRecording(),
    };
    await loadLiveRecording("C:/kayit/manyetik-iz.bin");
    // Yükleme künyesi de manyetik izi yazar (oynatma başlamadan).
    expect(els["live-replay-status"].textContent).toContain("manyetik konum (2B): son adım");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    vi.advanceTimersByTime(120 * 30);
    const note = els["live-plan-note"].textContent;
    expect(note).toContain("manyetik konum (2B): son adım");
    expect(note).toContain("baş 90°");
    expect(note).toContain("tarama:");
    // Sıra: manyetik son adım/baş ÖNCE, tarama ızgarası SONDA.
    expect(note.indexOf("son adım")).toBeLessThan(note.indexOf("baş 90°"));
    expect(note.indexOf("baş 90°")).toBeLessThan(note.indexOf("tarama:"));
    expect(note).not.toContain("son nokta");
    // Durum satırı da aynı manyetik künyeyi taşır (ikinci metin yok).
    expect(els["live-stream-status"].textContent).toContain("manyetik konum (2B): son adım");
    vi.useRealTimers();
  });

  it("manyetik izli oynatma 3B radar konum katmanına da yayınlanır (2B ile tek kaynak)", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/manyetik-radar.bin",
      fileName: "manyetik-radar.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: magneticWalkingRecording(),
    };
    await loadLiveRecording("C:/kayit/manyetik-radar.bin");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    // Konum izi ilk adımlarda "yetersiz" olabilir; 30 kare sonra manyetik iz kurulur.
    vi.advanceTimersByTime(120 * 30);
    vi.useRealTimers();
    // Radar denetleyicisi dinamik import: iz yayını bir mikro görev sonra düşer.
    await vi.waitFor(() => {
      expect(state.voxelRadarPositionTrack?.ok).toBe(true);
    });
    const track = state.voxelRadarPositionTrack;
    expect(track.mode).toMatch(/^magnetic/);
    expect(track.points.length).toBeGreaterThan(0);
    expect(track.position?.x).toBeTypeOf("number");
    expect(track.position?.y).toBeTypeOf("number");
  });

  it("canlı artımlı akış localizer raporunu panele taşır", async () => {
    const { stopLivePanel, bindLivePanel, tickLivePanel } = await loadPanel();
    stopLivePanel();
    let sink = null;
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
      subscribeRows: (fn) => {
        sink = fn;
        return () => { sink = null; };
      },
    });
    globalThis.document.body.dataset.module = "live";
    const names = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
    const row = (az = 1050) => [0, 0, az, 10, 10, 10, 0, -250, 0, 0, 0, 0];
    const rows = [];
    for (let i = 0; i < 40; i += 1) rows.push(row());
    for (let s = 0; s < 4; s += 1) {
      for (let k = 0; k < 3; k += 1) rows.push(row(1050 + 90 - k * 20));
      for (let k = 0; k < 9; k += 1) rows.push(row());
    }
    // Tam 90 satır: panelin 10 satırlık anlık görüntüsü son satırı da kapsar.
    while (rows.length < 90) rows.push(row());
    for (const entry of rows) sink(names, entry);
    tickLivePanel();
    await vi.waitFor(() => {
      expect(state.voxelRadarPositionTrack?.localization).toBeTruthy();
    });
    const track = state.voxelRadarPositionTrack;
    // PANEL, toplu üretimle AYNI raporu taşır (ikinci rapor kuralı yok).
    expect(track.localization).toEqual(localizeRows({ rows }).localization);
    expect(track.localization.source).toBe("magnetic-dead-reckoning");
    // Panel her 10 satırda bir anlık görüntü alır: 92 satırın sonuncusu 90'da.
    expect(track.localization.samples).toBe(90);
    expect(track.localization.estimates).toBe(4);
    expect(track.localization.unknownSamples).toBe(86);
    expect(track.localization.unknownReason).toContain("adım");
    expect(track.position?.x).toBeTypeOf("number");
    expect(track.position?.y).toBeTypeOf("number");
  });

  it("canlı panel konum yokken localizer'ın unknown gerekçesini yazar", async () => {
    const { stopLivePanel, bindLivePanel, tickLivePanel } = await loadPanel();
    stopLivePanel();
    let sink = null;
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
      subscribeRows: (fn) => {
        sink = fn;
        return () => { sink = null; };
      },
    });
    globalThis.document.body.dataset.module = "live";
    const names = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
    for (let i = 0; i < 10; i += 1) {
      sink(names, [0, 0, 1050, 10, 10, 10, 0, -250, 0, 0, 0, 0]);
    }
    tickLivePanel();
    const line = els["live-stream-status"].textContent;
    expect(line).toContain("manyetik konum yok");
    expect(line).toContain("yeterli satır yok");
  });

  it("kayıt künyesindeki çıpa/menzil yüklerken MUTLAK konumu gösterir", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/cipa.bin",
      fileName: "cipa.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: magneticWalkingRecording(),
      anchors: [
        { id: "A", x: -2, y: 0 },
        { id: "B", x: 2, y: 0 },
        { id: "C", x: 0, y: 3 },
      ],
      measurements: [
        { anchorId: "A", distanceM: Math.hypot(2, 1) },
        { anchorId: "B", distanceM: Math.hypot(2, 1) },
        { anchorId: "C", distanceM: 2 },
      ],
    };
    await loadLiveRecording("C:/kayit/cipa.bin");
    const note = els["live-replay-status"].textContent;
    expect(note).toContain("çıpa konumu (2B): 3 çıpa");
    expect(note).toContain("merkezden (0,00, 1,00) m");
    expect(note).toContain("belirsizlik ±");
  });

  it("oynatma bitince kaydın manyetik konumu canlı künyeye taşınmaz", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/manyetik-iz.bin",
      fileName: "manyetik-iz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: magneticWalkingRecording(),
    };
    await loadLiveRecording("C:/kayit/manyetik-iz.bin");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    // Kaydın sonuna kadar: mod canlıya döner, yüklü kayıt elde kalır.
    vi.advanceTimersByTime(120 * 100);
    expect(els["live-mode-note"].textContent).toContain("mod: canlı");
    const note = els["live-plan-note"].textContent;
    expect(note).not.toContain("manyetik konum");
    expect(note).not.toContain("son adım");
    expect(els["live-stream-status"].textContent).toContain("canlı:");
    expect(els["live-stream-status"].textContent).not.toContain("manyetik konum");
    vi.useRealTimers();
  });

  it("seviyeleme satırı EKRANDAKİ yüzeyi anlatır (canlı: blok sayısı, kayıt: kaydın sebebi)", async () => {
    const { tickLivePanel, loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // CANLI: ilk blok dolmadan ofset ölçülemez — satır bunu söyler, "0 düzeltme"
    // gibi bir ölçüm iddiası kurmaz.
    points = [point(0, 0), point(1, 1), point(2, 2)];
    tickLivePanel();
    expect(els["live-leveling-note"].textContent)
      .toBe("seviyeleme: ilk blok dolmadı — henüz kanıt yok (3 örnek)");
    recordingFile = {
      path: "C:/kayit/cihaz.bin",
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
        [3, 3, 4, 0, 5, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz.bin");
    // Kayıt ELDE ama ekranda hâlâ CANLI yüzey var: künye canlının (yüklemek
    // tek başına sahneyi değiştirmez — `loadLiveRecording` çizmez).
    expect(els["live-leveling-note"].textContent).toContain("ilk blok dolmadı");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    // Oynatma başladı: ekran KAYIT yüzeyi → künye kaydın kendi sebebi
    // (küçük kayıtta kanıt yok; "düzeltildi" DEMEZ).
    expect(els["live-leveling-note"].textContent)
      .toBe("seviyeleme için en az 60 nokta gerekli (ölçülen 4)");
    // Sahne temizlenince künye de gider (eski kaydın künyesi yeni veriye yapışmaz).
    els["btn-live-clear"].click();
    expect(els["live-leveling-note"].textContent).toBe("");
    vi.useRealTimers();
  });

  it("kayıtlı canlı tercih YOKKEN çerçeve kaydın ölçüsüne oturur (30 m varsayılanı değil)", async () => {
    // Arayüz belleği boş: operatör çerçevesi hiç girilmemiş (taze profil).
    clearUiMemory();
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/cihaz.bin",
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
        [3, 3, 4, 0, 5, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz.bin");
    expect(readUiMemory().hybridFrame).toBeNull();
    // Yükleme notu: çerçeve kaydın ölçüsünden; "canlı tercih" iddiası YOK.
    const note = els["live-replay-note"].textContent;
    expect(note).toContain("çerçeve kaydın ölçüsünden kuruldu");
    expect(note).toContain("kayıtlı canlı tercih yok");
    expect(note).not.toContain("canlı tercih 30");

    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    const drawn = liveSceneGroup(state.scene).userData.liveFrame;
    // 5 × 5 m'lik kayıt 30 × 30 m'ye DEĞİL kendi sınırına oturur.
    expect(drawn.widthM).toBeLessThan(6);
    expect(drawn.lengthM).toBeLessThan(6);
    expect(els["live-frame-note"].textContent).not.toContain("30.0 × 30.0");
    vi.useRealTimers();
  });

  it("harita yönü ilk seçimden sonra SABİTLENİR (yeni yüklemede dönmez)", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/cihaz-ble.bin",
      fileName: "cihaz-ble.bin",
      bytes: 240,
      totalBytes: 240,
      truncated: false,
      transport: "ble",
      port: null,
      base64: csvRecording([
        csvRow(0, 0, 0),
        csvRow(1, 2500, 0),
        csvRow(2, 0, 1400),
        csvRow(3, 2500, 1400),
      ]),
    };
    const dirOf = () => {
      const d = state.camera.position.clone().sub(state.controls.target);
      return Math.atan2(d.z, d.x);
    };
    await loadLiveRecording("C:/kayit/cihaz-ble.bin");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    vi.advanceTimersByTime(120 * 12);
    vi.useRealTimers();
    flushFrames(6, performance.now() + 6000);
    // İLK seçim arayüz belleğine yazıldı (birim yatay vektör).
    const first = readUiMemory().livePlanAzimuth;
    expect(first).toBeTruthy();
    expect(Math.hypot(first.x, first.z)).toBeCloseTo(1, 6);

    // Operatör başka bir yönde kalmış gibi: yönü 90° çevirip kaydı yeniden oynat.
    const pin = { x: -first.z, z: first.x };
    rememberLivePlanAzimuth(pin);
    vi.useFakeTimers();
    els["btn-live-replay-start"].click(); // oynatma sahneyi sıfırlar → plan yeniden koşar
    vi.advanceTimersByTime(120 * 12);
    vi.useRealTimers();
    flushFrames(6, performance.now() + 12000);
    expect(dirOf()).toBeCloseTo(Math.atan2(pin.z, pin.x), 2);
    // Panel yalnız SABİT YOKKEN yazar: saklanan yön aynen kalır.
    expect(readUiMemory().livePlanAzimuth).toEqual(pin);
    // Sabit tuttuğu için kadraj satırı "düşürüldü" eki YAZMAZ.
    expect(els["live-frame-note"].textContent).not.toContain("harita yönü değişti");
  });

  it("kayıtlı harita yönü yan görünümde SABİT kalır, doluluk yine ÖLÇÜLÜR", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Kayıtlı sabit yön: uzun eksene bakış. 40 × 8 m kayıtta bu yön dikey
    // doluluğu hedefin altında bırakır — eski kural haritayı DÖNDÜRÜYORDU;
    // 22° yan görünümde yön bağlayıcıdır (harita kayıtlar arasında dönmez).
    rememberLivePlanAzimuth({ x: 0, z: 1 });
    recordingFile = {
      path: "C:/kayit/cihaz-uzun.bin",
      fileName: "cihaz-uzun.bin",
      bytes: 240,
      totalBytes: 240,
      truncated: false,
      transport: "ble",
      port: null,
      base64: csvRecording([
        csvRow(0, 0, 0),
        csvRow(1, 4000, 0),
        csvRow(2, 0, 800),
        csvRow(3, 4000, 800),
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz-uzun.bin");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    vi.advanceTimersByTime(120 * 12);
    vi.useRealTimers();
    flushFrames(8, performance.now() + 8000);

    const line = els["live-frame-note"].textContent;
    expect(line).toContain("kayıttan");
    // Yön korunur: "harita kendiliğinden döndü" iddiası YOK.
    expect(line).not.toContain("harita yönü değişti");
    // Doluluk teşhisi çalışır: satır ÖLÇÜLEN doluluğu yazar (hedef iddiası yok —
    // sabit yükselişte %75 bir ölçüt değil).
    expect(line).toMatch(/ · dikey %\d+$/);
    expect(line).not.toContain("hedef %75 altı");
    // Uygunsuz tek bir harita operatörün tercihini SİLMEZ (depo aynı kalır).
    expect(readUiMemory().livePlanAzimuth).toEqual({ x: 0, z: 1 });
    // 🎯 operatörün yönüyle kurar: plan koşmaz, eski teşhis eki YAZILMAZ.
    els["btn-live-refit"].click();
    expect(els["live-frame-note"].textContent).not.toContain("hedef %75 altı");
    expect(els["live-frame-note"].textContent).not.toContain("harita yönü değişti");
  });

  it("ince tuvalde de hedef iddiası kurulmaz, ÖLÇÜLEN doluluk yazılır", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // İnce tuval (0,43): 22° yan görünümde dikey doluluk hedefin altında kalır
    // ama hedef bu kipte ölçüt değildir — sayı yazılır, kalıcı alarm kurulmaz.
    state.camera.aspect = 0.43;
    state.camera.updateProjectionMatrix();
    recordingFile = {
      path: "C:/kayit/cihaz-ince.bin",
      fileName: "cihaz-ince.bin",
      bytes: 240,
      totalBytes: 240,
      truncated: false,
      transport: "ble",
      port: null,
      base64: csvRecording([
        csvRow(0, 0, 0),
        csvRow(1, 2500, 0),
        csvRow(2, 0, 1400),
        csvRow(3, 2500, 1400),
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz-ince.bin");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    vi.advanceTimersByTime(120 * 12);
    vi.useRealTimers();
    flushFrames(8, performance.now() + 8000);

    const line = els["live-frame-note"].textContent;
    expect(line).toMatch(/ · dikey %\d+$/);
    expect(line).not.toContain("hedef %75 altı");
    // 🎯 operatörün yönüyle kuruldu: hedef iddiası yine YOK (satır eki boş).
    els["btn-live-refit"].click();
    expect(els["live-frame-note"].textContent).not.toContain("hedef %75 altı");
  });

  it("kayıt metraj çerçevesinden büyükse çerçeve kayda göre büyür, canlı tercih yazılmaz", async () => {
    const { tickLivePanel, loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Cihazın gerçek biçimi: başlıksız 12 kanallı CSV. #2 0…2500 cm, #3 0…1400 cm
    // → 25 × 14 m'lik kayıt, HİBRİT çerçevesi ise 20 × 10 m (beforeEach).
    recordingFile = {
      path: "C:/kayit/cihaz-ble.bin",
      fileName: "cihaz-ble.bin",
      bytes: 240,
      totalBytes: 240,
      truncated: false,
      transport: "ble",
      port: null,
      base64: csvRecording([
        csvRow(0, 0, 0),
        csvRow(1, 2500, 0),
        csvRow(2, 0, 1400),
        csvRow(3, 2500, 1400),
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz-ble.bin");
    expect(els["live-replay-status"].textContent).toContain("4 ölçüm noktası");

    const note = els["live-replay-note"].textContent;
    expect(note).toContain("çerçeve kaydın ölçüsünden kuruldu");
    expect(note).toContain("canlı tercih 20.00 × 10.00 m değişmedi");
    // Hiçbir nokta dışarıda kalmadı: haritanın tamamı çizilebilir.
    expect(note).not.toContain("dışarıda kaldı");
    // Henüz oynatılmadı: sahne canlıyı/boşluğu gösteriyor → satır HİBRİT
    // çerçevesini yazar (henüz çizilmiş bir kayıt yüzeyi yok).
    expect(els["live-frame-note"].textContent).toBe(
      "Çerçeve 20.0 × 10.0 m · HİBRİT metraj çerçevesi",
    );
    // Operatörün CANLI tercihi kalıcı depoya YAZILMAZ.
    expect(readUiMemory().hybridFrame).toEqual({ widthM: 20, lengthM: 10 });

    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    const drawn = liveSceneGroup(state.scene).userData.liveFrame;
    expect(drawn.widthM).toBeGreaterThanOrEqual(25);
    expect(drawn.lengthM).toBeGreaterThanOrEqual(14);
    // Satır EKRANDA ÇİZİLEN çerçeveyi yazar (canlı tercih parantezde durur).
    expect(els["live-frame-note"].textContent).toContain("kayıttan");
    expect(els["live-frame-note"].textContent).toContain("canlı tercih 20.0 × 10.0 m");
    vi.advanceTimersByTime(120 * 10);

    // Oynatma bitti, cihazdan veri yok: kayıt yüzeyi ve KAYIT çerçevesi kalır.
    vi.useRealTimers();
    points = [];
    tickLivePanel();
    expect(liveSceneGroup(state.scene).userData.liveFrame.widthM).toBeGreaterThanOrEqual(25);
    expect(els["live-frame-note"].textContent).toContain("kayıttan");

    // Canlı veri gelince çerçeve ÖLÇÜLEN sınırdan kurulur (1 × 1 m → 1,1 m
    // penceresi); operatörün kayıtlı 20 × 10 m tercihi DEĞİŞMEZ.
    points = [point(0, 0), point(1, 1)];
    tickLivePanel();
    const bareNote = els["live-frame-note"].textContent;
    expect(bareNote).toContain("Çerçeve 1.1 × 1.1 m · cihazdan (ölçülen 1.0 × 1.0 m)");
    // Sabit yan görünümde hedef iddiası kurulmaz; ÖLÇÜLEN doluluk yazılır.
    expect(bareNote).toMatch(/ · dikey %\d+$/);
    expect(readUiMemory().hybridFrame).toEqual({ widthM: 20, lengthM: 10 });
  });

  it("kayıt çerçeveye sığıyorsa çerçeve DEĞİŞMEZ (operatör tercihi korunur)", async () => {
    const { loadLiveRecording } = await loadPanel();
    recordingFile = {
      path: "C:/kayit/cihaz-ble.bin",
      fileName: "cihaz-ble.bin",
      bytes: 120,
      totalBytes: 120,
      truncated: false,
      transport: "ble",
      port: null,
      base64: csvRecording([csvRow(0, 0, 0), csvRow(1, 400, 300)]),
    };
    await loadLiveRecording("C:/kayit/cihaz-ble.bin");
    expect(els["live-replay-status"].textContent).toContain("2 ölçüm noktası");
    expect(els["live-replay-note"].textContent).not.toContain("çerçeve kaydın ölçüsünden");
    expect(els["live-frame-note"].textContent).toBe(
      "Çerçeve 20.0 × 10.0 m · HİBRİT metraj çerçevesi",
    );
  });

  it("bağlantı YOKKEN kayıt kayıtlı alan eşlemesiyle çözülür (kök neden: eşlemenin aktarımı)", async () => {
    const { loadLiveRecording } = await loadPanel();
    // Başlıksız CSV satırları; 5 sütun — hazır 12 kanallı profile UYMUYOR ve
    // legacy 6 sütun düzeni de devreye girmiyor, yani eşleme gerçekten kayıtlı
    // eşlemeden gelmek zorunda.
    const rows = [
      [10, 20, 30, 100, 200],
      [11, 21, 31, 101, 201],
      [12, 22, 32, 102, 202],
    ];
    recordingFile = {
      path: "C:/kayit/cihaz-ble.bin",
      fileName: "cihaz-ble.bin",
      bytes: 120,
      totalBytes: 120,
      truncated: false,
      // Künyeden gelen kimlik (Rust `load_session_recording`): cihaz bağlı değil.
      transport: "ble",
      port: null,
      base64: Buffer.from(rows.map((r) => r.join(",")).join("\r\n") + "\r\n", "utf8")
        .toString("base64"),
    };
    savedRoles = {
      "ble:PROTON": { x_pos: "#1", y_pos: "#2", bx: "#3", by: "#4", bz: "#5" },
    };
    expect(deviceSession.link().connected).toBe(false);
    await loadLiveRecording("C:/kayit/cihaz-ble.bin");

    expect(els["live-replay-status"].textContent).toBe("cihaz-ble.bin · 120 B · 3 ölçüm noktası");
    expect(els["btn-live-replay-start"].disabled).toBe(false);
    // Hangi eşlemenin kullanıldığı ÖLÇÜLEN gerekçeyle yazılır (sessiz varsayım yok).
    expect(els["live-replay-note"].textContent).toContain("tek kayıtlı eşleme (ble:PROTON)");

    // 3B sahne: oynatma yüzeyi kurulur (noktalar sahneye akar).
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBeNull();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/3 nokta");
    vi.advanceTimersByTime(120);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 2/3 nokta (%67)");
    // Son kare: oynatma tamamlanır, mod canlıya döner ve yüzey sahnede kalır.
    vi.advanceTimersByTime(120);
    expect(els["btn-live-replay-stop"].disabled).toBe(true);
    expect(els["live-mode-note"].textContent).toContain("cihaz akışı sahneye yazılır");
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_SURFACE_NAME)).not.toBeNull();
    expect(els["live-replay-status"].textContent).toBe("cihaz-ble.bin · 120 B · 3 ölçüm noktası");
  });

  it("KAYIT KÜNYESİNDEKİ eşleme ve çerçeve oynatmada İLK tercihtir", async () => {
    const { loadLiveRecording } = await loadPanel();
    // 5 sütunlu başlıksız kayıt: hazır 12 kanallı profile de legacy 6 sütun
    // düzenine de uymaz → nokta YALNIZ künyedeki eşlemeyle çıkar.
    const rows = [
      [10, 20, 30, 100, 200],
      [11, 21, 31, 101, 201],
      [12, 22, 32, 102, 202],
    ];
    recordingFile = {
      path: "C:/kayit/cihaz-ble.bin",
      fileName: "cihaz-ble.bin",
      bytes: 120,
      totalBytes: 120,
      truncated: false,
      transport: "ble",
      port: null,
      // 0.4.531: kayıt anındaki çözüm izleri (Rust künyesinden okunur).
      fieldRoles: { x_pos: "#1", y_pos: "#2", bx: "#3", by: "#4", bz: "#5" },
      unit: "cm",
      mappingKey: "ble:PROTON",
      frame: { widthM: 9, lengthM: 9, square: true },
      base64: Buffer.from(`${rows.map((r) => r.join(",")).join("\r\n")}\r\n`, "utf8")
        .toString("base64"),
    };
    // Ortamda BAŞKA bir eşleme kayıtlı: künye onu ezmeli (aksi hâlde noktalar
    // yanlış sütunlardan okunur ve "eşleme uygulandı" notu yanıltırdı).
    savedRoles = {
      "ble:PROTON": { x_pos: "#2", y_pos: "#3", bx: "#4", by: "#5", bz: "#1" },
    };
    await loadLiveRecording("C:/kayit/cihaz-ble.bin");

    expect(els["live-replay-status"].textContent).toBe("cihaz-ble.bin · 120 B · 3 ölçüm noktası");
    // Hangi kaynaktan çözüldüğü ÖLÇÜLEN gerekçeyle yazılır.
    expect(els["live-replay-note"].textContent).toContain("kayıt künyesindeki çözüm izleri");
    // Çerçeve de kayıttan: plan künyenin 9 × 9 m çerçevesinden kurulur ve satır
    // bunu yazar (arayüz belleğindeki 20 × 10 tercihi ezilir).
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(els["live-frame-note"].textContent).toContain("Çerçeve 9.0 × 9.0 m · kayıttan");
    vi.advanceTimersByTime(120 * 3);
  });

  it("aynı taşımada iki eşleme varsa nokta uydurulmaz, sebep yazılır", async () => {
    const { loadLiveRecording } = await loadPanel();
    // 5 sütun: ne hazır 12 kanallı profile ne de legacy 6 sütun düzenine uyar —
    // belirsizlik gerçekten çözülemez; iki eşleme arasında seçim yapılmaz.
    recordingFile = {
      path: "C:/kayit/cihaz-ble.bin",
      fileName: "cihaz-ble.bin",
      bytes: 10,
      totalBytes: 10,
      truncated: false,
      transport: "ble",
      port: null,
      base64: Buffer.from("1,2,3,4,5\r\n", "utf8").toString("base64"),
    };
    // İki eşleme de bu kaydın sütunlarıyla çözülüyor ama farklı sütunlara
    // bağlıyor: hangisinin bu cihaza ait olduğu belirsiz.
    savedRoles = {
      "ble:PROTON": { x_pos: "#1", y_pos: "#2", bx: "#3", by: "#4", bz: "#5" },
      "ble:HB-200": { x_pos: "#2", y_pos: "#3", bx: "#1", by: "#4", bz: "#5" },
    };
    await loadLiveRecording("C:/kayit/cihaz-ble.bin");
    expect(els["live-replay-status"].textContent).toContain("ölçüm noktası okunamadı");
    expect(els["btn-live-replay-start"].disabled).toBe(true);
    expect(els["live-replay-note"].textContent).toContain("2 kayıtlı ble eşlemesi var");
    expect(els["live-replay-note"].textContent).toContain("belirsiz");
  });

  it("okunamayan kayıt sessizce yutulmaz", async () => {
    const { loadLiveRecording } = await loadPanel();
    await loadLiveRecording("C:/kayit/bos.bin");
    expect(els["live-replay-status"].textContent).toContain("ölçüm noktası okunamadı");
    expect(els["btn-live-replay-start"].disabled).toBe(true);
  });

  it("bağlantı ve kayıt AYNI oturumdan gelir (CİHAZ paneliyle tek gerçek)", async () => {
    const { tickLivePanel } = await loadPanel();
    deviceSession.setLink({ connected: true, transport: "serial", port: "COM5", baud: 38400 });
    deviceSession.setRecord({ active: true, path: "C:/kayit/cihaz.bin", bytes: 2048, startedMs: Date.now() });
    tickLivePanel();
    expect(els["live-link-status"].textContent).toContain("Bağlı: seri COM5 · 38400");
    expect(els["live-record-status"].textContent).toContain("● kayıt");
    expect(els["btn-live-record-start"].disabled).toBe(true);
    expect(els["btn-live-record-stop"].disabled).toBe(false);

    // Kayıt CİHAZ panelinde durdurulsa da bu satır ANINDA döner (IPC yoklaması yok).
    deviceSession.setRecord({
      active: false,
      path: "C:/kayit/cihaz.bin",
      bytes: 2048,
      startedMs: Date.now() - 1000,
      stoppedMs: Date.now(),
    });
    expect(els["live-record-status"].textContent).toContain("kayıt durdu");
    expect(els["btn-live-record-stop"].disabled).toBe(true);
    expect(els["btn-live-replay-last"].disabled).toBe(false);
  });

  it("kopmada bağlantı satırı yeniden bağlanma durumunu yazar", async () => {
    const { tickLivePanel } = await loadPanel();
    deviceSession.setLink({ connected: false });
    deviceSession.setReconnect({ active: true, attempt: 0, nextAt: Date.now() + 1500, lastError: "cihaz koptu" });
    tickLivePanel();
    expect(els["live-link-status"].textContent).toContain("yeniden bağlanılıyor");
    expect(els["live-link-status"].textContent).toContain("CİHAZ BAĞLANTISI");
  });

  it("temizle canlı sahneyi kaldırır, sayaçlar sıfırlanır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(4, 4)];
    tickLivePanel();
    expect(liveSceneGroup(state.scene)).not.toBeNull();
    els["btn-live-clear"].click();
    expect(liveSceneGroup(state.scene)).toBeNull();
    expect(els["live-stream-status"].textContent).toBe("canlı: ölçüm noktası yok");
  });
  // ── yeni kontroller: hız · açı · eş zamanlı analiz · boşluk satırı ──

  /** Kameranın ŞU ANKİ bakış yönü (kamera − hedef); test bunu ölçer. */
  const viewDirection = () => {
    const t = state.controls.target;
    const p = state.camera.position;
    return { x: p.x - t.x, y: p.y - t.y, z: p.z - t.z };
  };

  /** 0,25 m aralıklı tarama; `dips` negatif çukurlar (boşluk adayı). */
  const dipScan = (dips = []) => {
    const out = [];
    for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
      for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
        let magnetic = 100 + (((Math.round(x * 8) + Math.round(y * 8)) % 3) - 1);
        for (const dip of dips) {
          const d = Math.hypot(x - dip.x, y - dip.y);
          magnetic += dip.peak * Math.exp(-(d * d) / (2 * dip.sigma * dip.sigma));
        }
        out.push(point(x, y, magnetic));
      }
    }
    return out;
  };

  it("oynatma hızı kare aralığını değiştirir — oynatma sürerken de anında", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/cihaz.bin",
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
        [3, 3, 4, 0, 5, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz.bin");
    // Seçici kaydın hızını gösterir (yeni kayıt 1×).
    expect(els["live-replay-speed"].value).toBe("1");

    // Oynatma başlamadan 2×: kare aralığı 60 ms.
    els["live-replay-speed"].value = "2";
    els["live-replay-speed"].dispatch("change");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/4 nokta (%25)");
    vi.advanceTimersByTime(60);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 2/4 nokta (%50)");

    // Oynatma SÜRERKEN 0,5×: aralık 240 ms; ilk 100 ms'de kare ilerlemez.
    els["live-replay-speed"].value = "0.5";
    els["live-replay-speed"].dispatch("change");
    vi.advanceTimersByTime(100);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 2/4 nokta (%50)");
    vi.advanceTimersByTime(150);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 3/4 nokta (%75)");
  });

  it("hız ÇUBUĞU yavaş çekimi GERÇEK çarpanıyla koşar (0,1× = 1200 ms)", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/cihaz.bin",
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
        [3, 3, 4, 0, 5, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz.bin");
    // Çubuk kaydın hızını gösterir; okunan değer aynı satırda yazılır.
    expect(els["live-replay-speed"].value).toBe("1");
    expect(els["live-replay-speed-value"].textContent).toBe("1×");

    // SÜRÜKLEME yolu (`input`): anında etki + okunabilir ondalık yazım.
    els["live-replay-speed"].value = "0.1";
    els["live-replay-speed"].dispatch("input");
    expect(els["live-replay-speed-value"].textContent).toBe("0,1×");

    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/4 nokta (%25)");
    // 0,1× = 1200 ms/kare: 1100 ms'de kare DEĞİŞMEZ (kırpılmış 400 ms yok).
    vi.advanceTimersByTime(1100);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/4 nokta (%25)");
    vi.advanceTimersByTime(150);
    expect(els["live-stream-status"].textContent).toContain("oynatma: 2/4 nokta (%50)");
    vi.useRealTimers();
  });

  it("kare kare ilerleme: süren oynatmayı durdurur, tek kare ileri/geri", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    recordingFile = {
      path: "C:/kayit/cihaz.bin",
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recording([
        [0, 3, 4, 0, 0, 0],
        [1, 3, 4, 0, 5, 0],
        [2, 3, 4, 0, 0, 5],
        [3, 3, 4, 0, 5, 5],
      ]),
    };
    await loadLiveRecording("C:/kayit/cihaz.bin");
    expect(els["btn-live-replay-prev"].disabled).toBe(false);
    expect(els["btn-live-replay-next"].disabled).toBe(false);

    // 1. adım 1. KAREYİ gösterir (ekranda kayıt yokken "ileri" onu atlamaz).
    els["btn-live-replay-next"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/4 nokta (%25)");
    expect(els["live-mode-note"].textContent).toContain("canlı akış sahneye yazılmaz");

    els["btn-live-replay-next"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 2/4 nokta (%50)");
    els["btn-live-replay-next"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 3/4 nokta (%75)");

    // GERİ: tek kare (kare sınırı aşılmaz).
    els["btn-live-replay-prev"].click();
    expect(els["live-stream-status"].textContent).toContain("oynatma: 2/4 nokta (%50)");

    // SÜREN oynatma kare adımıyla DURUR: zamanlayıcı kareyi öteye taşımaz.
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    vi.advanceTimersByTime(120);
    els["btn-live-replay-next"].click();
    const stepped = els["live-stream-status"].textContent;
    expect(stepped).toContain("oynatma: 3/4 nokta (%75)");
    vi.advanceTimersByTime(5000);
    expect(els["live-stream-status"].textContent).toBe(stepped);
    vi.useRealTimers();
  });

  it("kayıt yokken hız çubuğu ve kare düğmeleri PASİF (sessiz geri alma yok)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(1, 1)];
    tickLivePanel();
    expect(els["live-replay-speed"].disabled).toBe(true);
    expect(els["btn-live-replay-prev"].disabled).toBe(true);
    expect(els["btn-live-replay-next"].disabled).toBe(true);
    // Okunan değer yine yazılır (etkin görünüp seçimi ezen kontrol yok).
    expect(els["live-replay-speed-value"].textContent).toBe("1×");
  });

  it("sağ panel 3B kartı: AÇILIŞTA dönen kamera, yan görünüm düğmeyle (tek görünüm)", async () => {
    clearUiMemory();
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // VARSAYILAN TEK 3B EKRAN (0.4.548): kart gizli, ikinci GL bağlamı YOK.
    expect(els["live-mini-card"].hidden).toBe(true);
    expect(els["live-mini-restore"].hidden).toBe(false);
    expect(miniViews).toHaveLength(0);
    // Geri getirme düğmesi KARTIN YERİNDE: aynı görünüm buradan kurulur.
    els["btn-live-mini-restore"].click();
    expect(els["live-mini-card"].hidden).toBe(false);
    expect(els["live-mini-restore"].hidden).toBe(true);
    // Bind anında CANLI grubu yok: dürüst not, uydurma iddia yok.
    expect(els["live-mini-note"].textContent).toBe("canlı sahne yok — 3B görünüm boş");
    expect(miniViews).toHaveLength(1);
    // Geri getirme bir kez başlatır; panelin kendi açılış yolu bir kez daha
    // çağırır — gerçek `start()` idempotenttir (running ise false döner), yani
    // ikinci çağrı ikinci bir kare döngüsü AÇMAZ; sayacı yalnız çağrı sayısıdır.
    expect(miniViews[0].started).toBe(2);
    // Varsayılan kip görünüme de geçer: kart kendiliğinden döner.
    expect(miniViews[0].mode).toBe("orbit");
    expect(els["btn-live-mini-orbit"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-mini-side"].attrs["aria-pressed"]).toBe("false");

    points = [point(0, 0), point(5, 5)];
    tickLivePanel();
    expect(els["live-mini-note"].textContent).toContain("dönen kamera · 30 sn/tur");
    expect(els["live-mini-note"].textContent).toContain("yatay 50°");
    // Aynı görünüm yeniden kurulmaz: ikinci GL bağlamı açılmaz.
    expect(miniViews).toHaveLength(1);

    // Yan görünüm düğmesi: kip görünüme geçer, düğmeler ve not birlikte döner.
    els["btn-live-mini-side"].click();
    expect(miniViews[0].mode).toBe("side");
    expect(els["btn-live-mini-side"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-mini-orbit"].attrs["aria-pressed"]).toBe("false");
    expect(els["live-mini-note"].textContent).toContain("yan görünüm 22°");

    // Dönen kameraya dönüş: aynı görünüm, tur hızı notta yazılır.
    els["btn-live-mini-orbit"].click();
    expect(miniViews[0].mode).toBe("orbit");
    expect(els["live-mini-note"].textContent).toContain("dönen kamera · 30 sn/tur");
  });

  it("hedef düğmesi MİNİ kamerayı hedefe çevirir; ana kamera DEĞİŞMEZ", async () => {
    clearUiMemory();
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Kart varsayılan olarak gizli: mini kamera sınaması kartı geri getirir.
    els["btn-live-mini-restore"].click();
    points = dipScan();
    tickLivePanel();
    // Bakış yönü düz nesne döner (`{x,y,z}`): alanlar kopyalanır.
    const before = { ...viewDirection() };

    els["btn-live-mini-target"].click();
    expect(miniViews[0].mode).toBe("target");
    expect(els["btn-live-mini-target"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-mini-orbit"].attrs["aria-pressed"]).toBe("false");
    expect(els["btn-live-mini-side"].attrs["aria-pressed"]).toBe("false");
    expect(els["live-mini-note"].textContent).toContain("hedef kamerası");
    // Hedef kamerası AYRI kameradır: ana sahnenin bakış yönü aynı kalır.
    const after = viewDirection();
    expect(Math.abs(after.x - before.x)).toBeLessThan(1e-9);
    expect(Math.abs(after.y - before.y)).toBeLessThan(1e-9);
    expect(Math.abs(after.z - before.z)).toBeLessThan(1e-9);
  });

  it("seçili mini kip OTURUMLAR ARASI hatırlanır; bozuk kayıt varsayılana döner", async () => {
    clearUiMemory();
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Kart varsayılan gizli (tek 3B ekran): kip sınaması için geri getir.
    els["btn-live-mini-restore"].click();
    points = dipScan();
    tickLivePanel();
    expect(miniViews[0].mode).toBe("orbit");

    // Operatör hedef kamerasını seçti: tercih arayüz belleğine yazılır.
    els["btn-live-mini-target"].click();
    expect(readUiMemory().liveMiniMode).toBe("target");

    // Sonraki açılış: AYNI kip ve aynı düğme durumu (ikinci kip kuralı yok).
    stopLivePanel();
    miniViews = [];
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
    });
    els["btn-live-mini-restore"].click();
    tickLivePanel();
    expect(miniViews[0].mode).toBe("target");
    expect(els["btn-live-mini-target"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-mini-orbit"].attrs["aria-pressed"]).toBe("false");

    // Bilinmeyen kayıt: kip UYDURULMAZ — sözlüğün varsayılanı açılır.
    stopLivePanel();
    rememberLiveMiniMode("bilinmeyen-kip");
    miniViews = [];
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
    });
    els["btn-live-mini-restore"].click();
    tickLivePanel();
    expect(miniViews[0].mode).toBe("orbit");
    expect(els["btn-live-mini-orbit"].attrs["aria-pressed"]).toBe("true");
  });

  it("kutup kipi 3B önizlemeyi KAPATIR, sebebini yazar, metre kipinde geri açar", async () => {
    clearUiMemory();
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Kart varsayılan gizli: kutup kipi sınaması kartı geri getirir.
    els["btn-live-mini-restore"].click();
    points = [point(0, 0), point(5, 5)];
    tickLivePanel();
    expect(els["live-mini-canvas"].hidden).toBe(false);
    expect(miniViews).toHaveLength(1);
    expect(miniViews[0].stopped).toBe(0);

    // Kutup kipi: tuval gizlenir, çizim DURUR, 3B kontrolleri pasifleşir ve
    // ekran sebebi yazar — sessizce metre sahnesi gösterilmez.
    els["btn-live-plan-polar"].click();
    expect(els["live-mini-canvas"].hidden).toBe(true);
    // Kutup kipinin kendi açı halkası vardır: cetvel künyesi ekranda KALMAZ.
    expect(els["live-plan-ruler-note"].textContent).toBe("");
    expect(els["live-mini-note"].textContent).toBe(POLAR_SCENE_OFF_NOTE);
    expect(miniViews[0].stopped).toBe(1);
    expect(els["live-mini-speed"].disabled).toBe(true);
    expect(els["btn-live-mini-side"].disabled).toBe(true);
    expect(els["btn-live-mini-orbit"].disabled).toBe(true);
    // Yeni GL bağlamı AÇILMAZ (kutup kipinde görünüm kurulmaz).
    expect(miniViews).toHaveLength(1);

    // Tur da bu kipte 3B durumunu ezmez: not kutup cümlesinde kalır.
    tickLivePanel();
    expect(els["live-mini-note"].textContent).toBe(POLAR_SCENE_OFF_NOTE);

    // Metre kipine dönüş: aynı görünüm yeniden BAŞLAR (ikinci bağlam yok).
    els["btn-live-plan-metric"].click();
    expect(els["live-mini-canvas"].hidden).toBe(false);
    expect(els["live-plan-ruler-note"].textContent).toContain("cetvel: K üstte");
    expect(els["live-mini-note"].textContent).toContain("dönen kamera · 30 sn/tur");
    expect(miniViews).toHaveLength(1);
    // Kutup→metre dönüşü bir kez başlatır (restore + panel yolu; `start()`
    // idempotent — ikinci çağrı yeni döngü açmaz).
    expect(miniViews[0].started).toBe(3);
    expect(els["live-mini-speed"].disabled).toBe(false);
    expect(els["btn-live-mini-orbit"].disabled).toBe(false);
  });

  it("tur hızı çubuğu: görünüm + not + kayıt, sonraki açılışta aynı yerde", async () => {
    clearUiMemory();
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Kart varsayılan gizli (tek 3B ekran): tur sınaması kartı geri getirir.
    els["btn-live-mini-restore"].click();
    points = [point(0, 0), point(5, 5)];
    tickLivePanel();
    // Varsayılan tur 30 sn; çubuk konumu AYNI değerden türer (ters çevrim).
    expect(miniViews[0].turnSeconds).toBe(30);
    expect(els["live-mini-speed-value"].textContent).toBe("30 sn/tur");
    expect(Number(els["live-mini-speed"].value)).toBe(sliderFromTurnSeconds(30));
    expect(els["live-mini-note"].textContent).toContain("dönen kamera · 30 sn/tur");

    // En sağa sürükle: hızlı tur (8 sn) — görünüm, etiket, not ve kayıt birlikte.
    els["live-mini-speed"].dispatch("input", { target: { value: "100" } });
    expect(miniViews[0].turnSeconds).toBe(8);
    expect(els["live-mini-speed-value"].textContent).toBe("8 sn/tur");
    expect(els["live-mini-note"].textContent).toContain("8 sn/tur");
    expect(readUiMemory().liveMiniTurnSeconds).toBe(8);

    // Sol uç: yavaş tur (120 sn).
    els["live-mini-speed"].dispatch("input", { target: { value: "0" } });
    expect(miniViews[0].turnSeconds).toBe(120);
    expect(readUiMemory().liveMiniTurnSeconds).toBe(120);

    // Sonraki açılış: tercih bellekten geri yüklenir (çubuk + görünüm + not).
    stopLivePanel();
    miniViews = [];
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
    });
    els["btn-live-mini-restore"].click();
    tickLivePanel();
    expect(miniViews).toHaveLength(1);
    expect(miniViews[0].turnSeconds).toBe(120);
    expect(els["live-mini-speed-value"].textContent).toBe("120 sn/tur");
    expect(Number(els["live-mini-speed"].value)).toBe(0);

    // Bozuk kayıt: sayı uydurulmaz — kayıt temizlenir, varsayılan tur açılır.
    rememberLiveMiniTurnSeconds(0);
    expect(readUiMemory().liveMiniTurnSeconds).toBeNull();
    stopLivePanel();
    miniViews = [];
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
    });
    els["btn-live-mini-restore"].click();
    tickLivePanel();
    expect(miniViews[0].turnSeconds).toBe(30);
    expect(els["live-mini-speed-value"].textContent).toBe("30 sn/tur");
  });

  it("3B görünüm kurulamazsa SEBEP notta yazılır (sessiz boş kart yok)", async () => {
    const { stopLivePanel, bindLivePanel, tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    stopLivePanel();
    // Bind'ın kurduğu görünüm bırakıldı: sayaç yalnız YENİ denemeyi ölsün.
    miniViews = [];
    miniCreateError = "WebGL bağlamı açılamadı";
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
    });
    // Kart varsayılan gizli: kurulum denemesi kart geri getirilince koşar.
    els["btn-live-mini-restore"].click();
    tickLivePanel();
    expect(miniViews).toHaveLength(0);
    expect(els["live-mini-note"].textContent).toBe("3B görünüm kurulamadı: WebGL bağlamı açılamadı");
    // Kip düğmesi yine çalışır; not yine SEBEBİ söyler (kart ölü değil).
    els["btn-live-mini-orbit"].click();
    expect(els["live-mini-note"].textContent).toBe("3B görünüm kurulamadı: WebGL bağlamı açılamadı");
  });

  it("tek 3B ekran VARSAYILAN: kart gizli, ikinci GL bağlamı yok, geri getirme yerinde", async () => {
    clearUiMemory();
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [point(0, 0), point(5, 5)];
    tickLivePanel();
    // Varsayılan: tek 3B ekran — kart gizli, ikinci tuval HİÇ kurulmadı.
    expect(els["live-mini-card"].hidden).toBe(true);
    expect(els["live-mini-restore"].hidden).toBe(false);
    expect(els["live-mini-merge"].checked).toBe(true);
    expect(miniViews).toHaveLength(0);
    // Kutu kaldırılınca kart geri gelir ve tercih YALNIZ gerçek false yazılır.
    els["live-mini-merge"].checked = false;
    els["live-mini-merge"].dispatch("change", { target: els["live-mini-merge"] });
    expect(els["live-mini-card"].hidden).toBe(false);
    expect(els["live-mini-restore"].hidden).toBe(true);
    expect(miniViews).toHaveLength(1);
    expect(readUiMemory().liveMiniMerged).toBe(false);
    // Yeniden birleştir: kart gizlenir, çizim DURUR.
    els["live-mini-merge"].checked = true;
    els["live-mini-merge"].dispatch("change", { target: els["live-mini-merge"] });
    expect(els["live-mini-card"].hidden).toBe(true);
    expect(els["live-mini-restore"].hidden).toBe(false);
    expect(readUiMemory().liveMiniMerged).toBe(true);
    expect(miniViews[0].stopped).toBeGreaterThan(0);
  });

  it("kamera açısı ön ayarı yükselişi değiştirir ve YATAY yönü korur", async () => {
    const { tickLivePanel } = await loadPanel();
    const { elevationOf } = await import("../liveViewAngle.js");
    globalThis.document.body.dataset.module = "live";
    points = dipScan();
    tickLivePanel();
    const azimuth = (dir) => Math.atan2(dir.z, dir.x);
    const before = azimuth(viewDirection());

    els["btn-live-angle-top"].click();
    // Üstten: yükseliş 89°, azimut AYNI (harita dönmez).
    expect(elevationOf(viewDirection())).toBeCloseTo(89, 0);
    expect(azimuth(viewDirection())).toBeCloseTo(before, 3);
    expect(els["btn-live-angle-top"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-angle-side"].attrs["aria-pressed"]).toBe("false");

    els["btn-live-angle-side"].click();
    expect(elevationOf(viewDirection())).toBeCloseTo(22, 0);
    expect(els["btn-live-angle-side"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-angle-top"].attrs["aria-pressed"]).toBe("false");

    // Seçilen açı SONRAKİ kadrajlarda da korunur (veri büyüdüğünde yeniden
    // planlanmaz): yükseliş 22° civarında kalır.
    points = [...points, point(3.6, 3.6, 118), point(-3.6, 3.4, 121)];
    tickLivePanel();
    flushFrames(40, performance.now() + 4000);
    expect(elevationOf(viewDirection())).toBeCloseTo(22, 0);
  });

  it("eş zamanlı analiz: veri büyüdükçe tespitler kendiliğinden tazelenir", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    tickLivePanel();
    await flushAutoAnalyze();

    // Düğmeye BASMADAN analiz koştu (anahtar varsayılan açık).
    const note = () => els["live-analysis-note"].textContent;
    expect(note()).toContain("analiz:");
    expect(els["live-structure-list"].children.length).toBeGreaterThan(0);

    vi.useFakeTimers();
    // Yeni hücre ama ARALIK (2,5 s) dolmadı: satır tazelemenin BEKLEDİĞİNİ söyler.
    points = [...points, point(3.6, 3.6, 130), point(-3.6, -3.4, 128)];
    tickLivePanel();
    expect(note()).toContain("eş zamanlı tazeleniyor");

    // Aralık doldu ve veri yine büyüdü → tazelendi (satır \"yeniden analiz
    // edin\" demez: sonuç artık ekrandaki hücrelerle aynı).
    // Aralık `AUTO_ANALYZE_MIN_INTERVAL_MS` = 2 500 ms (eski 700 ms'lik bekleme
    // artık tazeleme TETİKLEMEZ — değer değişirse burası da değişir).
    vi.advanceTimersByTime(2600);
    points = [...points, point(3.7, 3.5, 132), point(-3.7, -3.5, 126)];
    tickLivePanel();
    await flushAutoAnalyze();
    expect(note()).not.toContain("veri değişti");
    expect(note()).toContain("analiz:");
    vi.useRealTimers();
  });

  it("eş zamanlı analiz aralığı SEÇİCİDEN gelir (2,5 s varsayılan · 5 s beklemede)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    tickLivePanel();
    await flushAutoAnalyze();
    const note = () => els["live-analysis-note"].textContent;
    expect(note()).toContain("analiz:");

    // Seçici 5 s'de: kapı artık varsayılan 2,5 s ile DEĞİL seçilen aralıkla bekler.
    els["live-auto-interval"].value = "5000";
    vi.useFakeTimers();
    points = [...points, point(3.6, 3.6, 130), point(-3.6, -3.4, 128)];
    tickLivePanel();
    expect(note()).toContain("eş zamanlı tazeleniyor");

    // 2,6 s geçti: varsayılan aralıkta tazelenirdi — 5 s seçili olduğu için BEKLER.
    vi.advanceTimersByTime(2600);
    points = [...points, point(3.7, 3.5, 132), point(-3.7, -3.5, 126)];
    tickLivePanel();
    expect(note()).toContain("eş zamanlı tazeleniyor");

    // 5 s doldu ve veri büyüdü → tazelendi (satır "veri değişti" demez).
    vi.advanceTimersByTime(2600);
    points = [...points, point(3.8, 3.4, 134), point(-3.8, -3.6, 124)];
    tickLivePanel();
    await flushAutoAnalyze();
    expect(note()).not.toContain("veri değişti");
    expect(note()).toContain("analiz:");
    vi.useRealTimers();
  });

  it("eş zamanlı analiz seçim açıkken ERTELENİR (seçim ve kamera korunur)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    tickLivePanel();
    await flushAutoAnalyze();
    const listEl = els["live-structure-list"];
    expect(listEl.children.length).toBeGreaterThan(0);
    listEl.children[0].click();
    flushFrames(30, performance.now() + 3000);
    const target = state.controls.target.clone();

    vi.useFakeTimers();
    vi.advanceTimersByTime(900);
    points = [...points, point(3.6, 3.6, 130), point(-3.6, -3.4, 128)];
    tickLivePanel();
    expect(els["live-analysis-note"].textContent).toContain("seçim açık, tazeleme seçim bitince");
    // Seçim duruyor (otomatik tazeleme seçimi düşürmedi) ve odak korunmuş.
    expect(listEl.children.some((row) => row.classList.contains("active"))).toBe(true);
    expect(state.controls.target.distanceTo(target)).toBeLessThan(1e-6);
    vi.useRealTimers();
  });

  it("eş zamanlı analiz kapatılınca analiz elle istenir", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    els["live-auto-analyze"].checked = false;
    els["live-auto-analyze"].dispatch("change");
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    tickLivePanel();
    expect(els["live-analysis-note"].textContent).toContain("henüz koşmadı");
    expect(els["live-structure-list"].children.length).toBe(0);
    els["btn-live-analyze"].click();
    expect(els["live-analysis-note"].textContent).toContain("analiz:");
    expect(els["live-structure-list"].children.length).toBeGreaterThan(0);
  });

  it("analiz satırı ÖLÇÜLEN tarama konumunu yazar (sıfır = tarama başlangıcı)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Taramayı BİLEREK merkezden kaydır: çerçeve göreli sayı ~0 iken ölçülen
    // (cihaz) konum ~100 m / ~50 m olmalı. İkisini karıştıran satır bu testi düşürür.
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.45 }])
      .map((p) => point(p.x + 100, p.y + 50, p.magnetic));
    tickLivePanel();
    els["btn-live-analyze"].click();
    const items = [...els["live-structure-list"].children];
    expect(items.length).toBeGreaterThan(0);
    const match = items[0].textContent.match(/konum x (-?\d+\.\d) · y (-?\d+\.\d) m/);
    expect(match).not.toBeNull();
    expect(Math.abs(Number(match[1]) - 101)).toBeLessThan(1.5);
    expect(Math.abs(Number(match[2]) - 51)).toBeLessThan(1.5);
  });

  it("odak künyesi (3B kart) seçilen gövdenin SAHADAKİ konumunu yazar", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.45 }])
      .map((p) => point(p.x + 100, p.y + 50, p.magnetic));
    tickLivePanel();
    els["btn-live-analyze"].click();
    els["live-structure-list"].children[0].click();
    expect(els["status"].textContent).toContain("Odak:");
    // Künye satırla AYNI ölçümü yazar (tarama koordinatı, çerçeve göreli değil).
    const match = els["status"].textContent.match(/konum x (-?\d+\.\d) · y (-?\d+\.\d) m/);
    expect(match).not.toBeNull();
    expect(Math.abs(Number(match[1]) - 101)).toBeLessThan(1.5);
    expect(Math.abs(Number(match[2]) - 51)).toBeLessThan(1.5);
  });

  it("boşluk tespiti listede MAVİ satır olarak işaretlenir (gövde paletiyle aynı)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // İnce şerit biçiminde güçlü negatif çukur → motor sınıfı `void`: kısa
    // kenarı obje ölçeğinin altında (0,25 m < `OBJECT_SCALE_MIN_M`), uzun
    // kenarı ise ölçü kapısını geçecek kadar (≈0,5 m ≥ `VOID_MIN_SPAN_M`).
    // Tek hücrelik çukur artık hiç iddia edilmiyor (gürültü kapısı); boşluk
    // satırı ancak ÖLÇÜLEN bir bölge varsa doğar.
    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    await flushAutoAnalyze();
    const rows = els["live-structure-list"].children;
    const voidRows = rows.filter((row) => row.classList.contains("obj-row-void"));
    expect(voidRows.length).toBeGreaterThan(0);
    // Boşluk satırı kendi sözcüğünü taşır (HİBRİT listesiyle aynı kaynak).
    const voidRow = voidRows[0];
    expect(voidRow.textContent.toUpperCase()).toContain("BOŞLUK");
    // Diğer satırlar mavi işaret almaz.
    expect(rows.filter((row) => !voidRows.includes(row)).every((row) => !row.classList.contains("obj-row-void"))).toBe(true);
  });

  it("önceki turdan korunan satır ayrı ROZET taşır (metinde ikinci kez yazılmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    els["btn-live-analyze"].click();
    expect(els["live-structure-list"].children.length).toBeGreaterThan(0);

    // Aynı alan YENİDEN TARANIR ama çukur yok: tespit bu turda bulunmaz, defter
    // onu korur → satır "önceki turdan" rozetiyle kalır. Nokta SAYISI değişir
    // (yüzey yeniden çizilsin; eşit sayıda tur çizimi atlıyor) ve analiz TURU
    // düğmeyle koşar (`tickLivePanel` analizi kendiliğinden tekrarlamaz).
    points = dipScan([]).slice(0, 600);
    tickLivePanel();
    els["btn-live-analyze"].click();
    const rows = [...els["live-structure-list"].children];
    const stale = rows.filter((row) => row.classList.contains("obj-row-stale"));
    expect(stale.length).toBeGreaterThan(0);
    const row = stale[0];
    const tag = row.children.find((child) => child.classList.contains("obj-stale-tag"));
    expect(tag).toBeTruthy();
    expect(tag.textContent).toBe(STALE_DETECTION_NOTE);
    // Rozet sözcüğü satır metnine İKİNCİ kez yazılmaz (tek görünüm).
    expect(row.textContent).not.toContain(STALE_DETECTION_NOTE);

    // DURUM SATIRI: korunan tespit sayısı özetle yazılır. Durum satırı yalnız
    // nokta sayısı değişen turda basıldığı için (`liveFeed` `unchanged` turunda
    // render atlanır) üçüncü tur farklı sayıyla kurulur; analiz tekrarlanmaz,
    // yani sayı hâlâ aynı defter turundan gelir.
    points = dipScan([]).slice(0, 580);
    tickLivePanel();
    const streamText = els["live-stream-status"].textContent;
    expect(streamText).toContain(`${stale.length} tespit ${STALE_DETECTION_NOTE}`);
  });

  it("desen tutarlılığı rozeti aynı satırın İKİNCİ turunda doğar", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Geniş bir çukur alanı (3×3 nokta): tespit kutusu ≥3 kutu dolduracak kadar
    // hücre kaplar — korelasyon ancak o zaman ölçülebilir. İki turda da AYNI
    // saha taranır (satır yeniden ölçülür); nokta sayısı farklı ki yüzey çizilsin.
    const voidArea = () => dipScan(
      [-0.8, -0.3, 0.2].flatMap((x) => [-0.8, -0.3, 0.2].map((y) => ({ x, y, peak: -900, sigma: 0.18 }))),
    );
    // Aynı alan İKİ analiz turunda ölçülür (tur sınırı 🔎; açılışta eş zamanlı
    // analiz de çalışabildiği için "ilk turda yok" iddiası ÖLÇÜLMEZ).
    points = voidArea();
    tickLivePanel();
    els["btn-live-analyze"].click();
    expect(els["live-structure-list"].children.length).toBeGreaterThan(0);

    points = voidArea().slice(0, 600);
    tickLivePanel();
    els["btn-live-analyze"].click();
    const tags = [...els["live-structure-list"].children]
      .flatMap((row) => row.children.filter((child) => child.classList.contains("obj-pattern-tag")));
    expect(tags.length).toBeGreaterThan(0);
    expect(tags[0].textContent).toContain(PATTERN_CONSISTENCY_NOTE);
    expect(tags[0].title).toContain("nesne kanıtı değil");

    // KART: rozete basınca aynı satırın İKİ turdaki 3×3 deseni açılır.
    const card = els["live-pattern-card"];
    // Gerçek sayfada kart `hidden` doğar; taklit düğüm varsayılanı `false`
    // olduğu için başlangıç durumu burada kurulur (panel bunu KAPATMAZ).
    card.hidden = true;
    tags[0].click();
    expect(card.hidden).toBe(false);
    const head = card.children[0];
    expect(head.textContent).toBe(PATTERN_CARD_TITLE);
    const body = card.children[1];
    // İki sütun (önceki tur · bu tur), her biri 1 başlık + 9 kutuluk ızgara.
    expect(body.children).toHaveLength(2);
    for (const column of body.children) {
      expect(column.children).toHaveLength(2);
      expect(column.children[1].children).toHaveLength(9);
      // Ölçülemeyen kutu "0" yazmaz: etiket "—"tir.
      for (const cell of column.children[1].children) expect(cell.textContent).not.toBe("0");
    }
    expect(body.children[0].children[0].textContent).toBe("önceki tur");
    expect(body.children[1].children[0].textContent).toBe("bu tur");
    expect(card.children[2].textContent).toContain("ortak kutu");
    expect(card.children[2].textContent).toContain("nesne kanıtı değil");
    // Aynı rozete ikinci basış kapatır (ikinci kart yuvası yok).
    tags[0].click();
    expect(card.hidden).toBe(true);
    expect(card.children).toHaveLength(0);
  });

  // ── saha etiketi: boşluk satırı doğrulandı/reddedildi (+ etiket dosyası) ──
  /** Listede boşluk satırını bulur ve SEÇER (seçim tek yol: satıra tıkla). */
  const selectVoidRow = () => {
    const rows = [...els["live-structure-list"].children];
    const voidRow = rows.find((row) => row.classList.contains("obj-row-void"));
    expect(voidRow).toBeTruthy();
    voidRow.click();
    return voidRow;
  };
  const listRowsOf = () => [...els["live-structure-list"].children];
  const tickMs = () => new Promise((resolve) => setTimeout(resolve, 0));
  /**
   * Eş zamanlı analiz 3B yüzey çizildikten BİR KARE SONRA koşar
   * (`scheduleAutoAnalyze`): bekleyen analizi burada boşalt — sahte
   * zamanlayıcıdaysa sıfır ilerletmek yeter.
   */
  const flushAutoAnalyze = async () => {
    flushFrames(3);
    if (vi.isFakeTimers()) {
      vi.advanceTimersByTime(0);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  /**
   * METRE FİKSTÜRÜ: 20 × 10 m çerçevenin merkezinde tarama (7…13 × 2…8).
   * `last` son ölçüm noktasıdır — operatörün durduğu yer (`lastMeasurementPoint`).
   */
  const centreScan = (dips = [], last = null) => {
    const mag = (x, y) => {
      let value = 100 + (((Math.round(x * 8) + Math.round(y * 8)) % 3) - 1);
      for (const dip of dips) {
        const d = Math.hypot(x - dip.x, y - dip.y);
        value += dip.peak * Math.exp(-(d * d) / (2 * dip.sigma * dip.sigma));
      }
      return value;
    };
    const out = [];
    for (let y = 2; y <= 8 + 1e-9; y += 0.25) {
      for (let x = 7; x <= 13 + 1e-9; x += 0.25) out.push(point(x, y, mag(x, y)));
    }
    if (last) out.push(point(last.x, last.y, mag(last.x, last.y)));
    return out;
  };
  /** Birim kanalı metreyi söyleyen okuyucuyla paneli yeniden bağla. */
  const bindMeterPanel = (bindLivePanel) => {
    bindLivePanel({
      readPoints,
      readRecording,
      readLibrary,
      openFolder,
      readSavedRoles,
      saveLabel,
      readLabels,
      readLabelSummary,
      createMiniView,
      // ÜRETİM DALI: menzil birimi okuyucunun birim kanalından okunur.
      readRangeUnit: () => "m",
    });
  };

  it("tek seçili bulgu otonom hedef olur: metre kanıtlı 'hedef üzerindesin' satırı yazılır", async () => {
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    stopLivePanel();
    bindMeterPanel(bindLivePanel);
    // Hedef çerçevenin merkezinde; SON ölçüm noktası hedefin 0,22 m yanında →
    // menzil ölçülen kısa kenarın yarısından küçük ("üzerindesin" kanıtı).
    points = centreScan([{ x: 10, y: 5, peak: 900, sigma: 0.5 }], { x: 10.2, y: 5.1 });
    tickLivePanel();
    await flushAutoAnalyze();
    const rows = listRowsOf();
    expect(rows.length).toBeGreaterThan(0);
    rows[0].click();
    const note = els["live-focus-note"].textContent;
    const guidance = els["live-target-guidance"].textContent;
    // Hedef = TEK seçili bulgu; geçiş sayısı ölçülen ayak izi / hücre boyu.
    expect(note).toContain("ayrıntılı tarama");
    expect(note).toContain("geçiş");
    // ODAK SATIRI hedefi ADIYLA yazar: pencere ile işaret aynı bulgu.
    expect(note).toContain("hedef ");
    // Yönlendirme satırı İŞARETLİ hedefi yazar ve menzil kanıtlıysa "üzerindesin".
    expect(els["live-target-guidance"].hidden).toBe(false);
    expect(guidance).toContain("hedef üzerindesin");
    const label = (guidance.match(/hedef üzerindesin — (\S+)/) || [])[1];
    expect(label).toBeTruthy();
    expect(note).toContain(`hedef ${label}`);
  });

  it("seçim çoklu olunca odak penceresi ile işaret AYNI hedefi anlatmaya devam eder", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = centreScan([
      { x: 10, y: 5, peak: -800, sigma: 0.9 },
      { x: 7.8, y: 2.6, peak: -900, sigma: 0.25 },
    ], { x: 10.4, y: 5.4 });
    tickLivePanel();
    await flushAutoAnalyze();
    const rows = listRowsOf();
    expect(rows.length).toBeGreaterThan(1);
    rows[0].click();
    const before = els["live-focus-note"].textContent;
    const targetLabel = (before.match(/hedef (\S+)/) || [])[1];
    expect(targetLabel).toBeTruthy();
    // Ctrl: ikinci satır seçime eklenir (seçim artık TEK değil).
    rows[1].dispatch("click", { target: rows[1], ctrlKey: true });
    const after = els["live-focus-note"].textContent;
    // Pencere mini hedefe kaymaz: satır AYNI işaretli hedefi ve planını yazar.
    expect(after).toContain(`hedef ${targetLabel}`);
    expect(after).toContain("ayrıntılı tarama");
    expect(els["live-target-guidance"].textContent).toContain(targetLabel);
  });

  it("odak süzgeci açıkken satır tıklaması GÖRÜNEN satırı seçer (sıra kaymaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = centreScan([
      { x: 10, y: 5, peak: -800, sigma: 0.9 },
      { x: 6.2, y: 1.4, peak: -900, sigma: 0.25 },
    ], { x: 10.4, y: 5.4 });
    tickLivePanel();
    await flushAutoAnalyze();
    expect(listRowsOf().length).toBeGreaterThan(1);
    // Tek seçim otonom hedefi kurar; kutu açılınca liste o pencereye süzülür.
    listRowsOf()[0].click();
    els["live-focus-analyze"].checked = true;
    els["live-focus-analyze"].dispatch("change", { target: els["live-focus-analyze"] });
    const filtered = listRowsOf();
    const target = filtered[filtered.length - 1];
    const text = target.textContent;
    target.click();
    // Tıklanan satır, listede GÖRÜNEN sırasıyla seçilir: başka tespit seçilmez.
    const active = listRowsOf().filter((row) => row.classList.contains("active"));
    expect(active.length).toBe(1);
    // SIRA NUMARASI süzgeçli listede yeniden başlar; kimlik ölçünün kendisidir.
    const strip = (value) => String(value).replace(/^\d+ · /, "");
    expect(strip(active[0].textContent)).toBe(strip(text));
  });

  it("metre kanıtı yoksa menzil BİRİM olarak yazılır (metre/üzerindesin iddiası yok)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Bu bağda birim kanalı YOK (varsayılan panel): menzil ham birimdir.
    points = centreScan([{ x: 10, y: 5, peak: 900, sigma: 0.5 }], { x: 10.2, y: 5.1 });
    tickLivePanel();
    await flushAutoAnalyze();
    listRowsOf()[0].click();
    const guidance = els["live-target-guidance"].textContent;
    expect(guidance).toContain("birim");
    // Birim kanıtsızken yakınlık iddiası kurulmaz.
    expect(guidance).not.toContain("hedef üzerindesin");
  });

  it("hedefe yürürken 'ısınıyorsun', ters yönde 'yanlış yöne gidiyorsun' yazar", async () => {
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    stopLivePanel();
    bindMeterPanel(bindLivePanel);
    const scan = centreScan([{ x: 10, y: 5, peak: 900, sigma: 0.5 }]);
    // Hedef işaretlenirken operatör hedeften ~3 m uzakta.
    points = [...scan, point(12.5, 7, 100)];
    tickLivePanel();
    await flushAutoAnalyze();
    listRowsOf()[0].click();
    expect(els["live-target-guidance"].textContent).toContain(" m ");
    // Operatör hedefe doğru yürür (son ölçüm noktası yaklaşır) → ısınıyorsun.
    points = [...points, point(11.6, 6.4, 100)];
    tickLivePanel();
    expect(els["live-target-guidance"].textContent).toContain("ısınıyorsun");
    // Ters yönde uzaklaşır → soğuyorsun + yanlış yöne gidiyorsun.
    points = [...points, point(13, 8, 100)];
    tickLivePanel();
    const guidance = els["live-target-guidance"].textContent;
    expect(guidance).toContain("soğuyorsun");
    expect(guidance).toContain("yanlış yöne gidiyorsun");
  });

  it("seçili boşluk doğrulandı olarak konumuyla etiket dosyasına yazılır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Seçim yokken etiket düğmeleri pasif (yazılacak satır yok).
    expect(els["btn-live-verdict-confirmed"].disabled).toBe(true);
    expect(els["btn-live-verdict-rejected"].disabled).toBe(true);
    expect(els["live-void-verdict-note"].textContent).toContain("boşluk satırı seç");

    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    await flushAutoAnalyze();
    selectVoidRow();
    expect(els["btn-live-verdict-confirmed"].disabled).toBe(false);

    els["btn-live-verdict-confirmed"].click();
    await tickMs();

    // Yazılan kayıt: konum satırın KENDİ ölçümünden, hüküm düğmeden.
    expect(savedLabelCalls).toHaveLength(1);
    const record = savedLabelCalls[0];
    expect(record.verdict).toBe("confirmed");
    expect(record.kind).toBe("void");
    expect(Number.isFinite(record.scanX)).toBe(true);
    expect(Number.isFinite(record.scanY)).toBe(true);
    // Canlı yolda yüklü kayıt yok: anahtar yalnız konumdan kurulur (ad uydurulmaz).
    expect(record.recording).toBeNull();
    expect(record.key).toBe(`|${record.scanX.toFixed(1)}|${record.scanY.toFixed(1)}`);
    // Satır: dosya yolu + dosyadaki toplam yazılır (uydurma "kaydedildi" yok).
    expect(els["live-void-verdict-note"].textContent).toContain("✓ doğrulandı kaydedildi");
    expect(els["live-void-verdict-note"].textContent).toContain("C:\\Votex\\field_labels.json");
    expect(els["live-void-verdict-note"].textContent).toContain("dosyada 1 etiket");
    // Liste satırı işareti taşır.
    expect(listRowsOf().some((row) => row.textContent.startsWith("✓ "))).toBe(true);
    // Düğme hangi kararın verildiğini gösterir.
    expect(els["btn-live-verdict-confirmed"].attrs["aria-pressed"]).toBe("true");
    expect(els["btn-live-verdict-rejected"].attrs["aria-pressed"]).toBe("false");
  });

  it("aynı yer yeniden işaretlenirse satır GÜNCELLENİR (etiket kopyası doğmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    await flushAutoAnalyze();
    selectVoidRow();

    els["btn-live-verdict-confirmed"].click();
    await tickMs();
    // Aynı satır SEÇİLİ kalır (kaydetmek seçimi bırakmaz): TERS karar aynı
    // satıra yazılır. Satır sayısı artmaz (kopya değil, güncelleme).
    els["btn-live-verdict-rejected"].click();
    await tickMs();

    expect(labelStore).toHaveLength(1);
    expect(labelStore[0].verdict).toBe("rejected");
    expect(els["live-void-verdict-note"].textContent).toContain("✗ reddedildi güncellendi");
    // İşaret de tek: satırda ✓ KALMAZ.
    const marked = listRowsOf().filter((row) => row.textContent.startsWith("✓ "));
    expect(marked).toHaveLength(0);
    expect(listRowsOf().some((row) => row.textContent.startsWith("✗ "))).toBe(true);
  });

  it("boşluk OLMAYAN satır etiketlenemez (düğmeler pasif, yazma yok)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Simetrik çukur → motor sınıfı oda/mezar; boşluk değil.
    points = dipScan([{ x: 0, y: 0, peak: -900, sigma: 0.5 }]);
    tickLivePanel();
    els["btn-live-analyze"].click();
    const rows = listRowsOf();
    const nonVoid = rows.find((row) => !row.classList.contains("obj-row-void"));
    expect(nonVoid).toBeTruthy();
    nonVoid.click();
    expect(els["btn-live-verdict-confirmed"].disabled).toBe(true);
    expect(els["btn-live-verdict-rejected"].disabled).toBe(true);
    // Pasif düğmeye basmak kayıt üretmez (elle çağrı da aynı kapıdan geçer).
    expect(savedLabelCalls).toHaveLength(0);
    expect(labelStore).toHaveLength(0);
  });

  it("yazılamayan etiket ✓ gibi görünmez; sebep satırda yazılır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    saveLabelError = "disk dolu";
    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    await flushAutoAnalyze();
    selectVoidRow();
    els["btn-live-verdict-confirmed"].click();
    await tickMs();

    expect(labelStore).toHaveLength(0);
    expect(els["live-void-verdict-note"].textContent).toBe("Etiket kaydedilemedi: disk dolu");
    // Sahte işaret yok: hiçbir satır ✓ taşımaz.
    expect(listRowsOf().some((row) => row.textContent.startsWith("✓ "))).toBe(false);
  });

  it("saha etiketi özeti tek satırda: sayılar + dosya yolu, yazmadan sonra tazelenir", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    await tickMs();
    // Depo boş: "0 doğrulandı" diye sayı basılmaz, dosya yolu yine görünür.
    expect(els["live-label-summary"].textContent)
      .toBe("Saha etiketi yok — dosya: C:\\Votex\\field_labels.json");

    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    await flushAutoAnalyze();
    selectVoidRow();
    els["btn-live-verdict-confirmed"].click();
    await tickMs();
    expect(els["live-label-summary"].textContent)
      .toBe("Saha etiketleri: 1 doğrulandı · 0 reddedildi · dosya: C:\\Votex\\field_labels.json");
    // Aynı yer ters karara çevrilince sayı da döner: özet yazmadan SONRA okunur.
    els["btn-live-verdict-rejected"].click();
    await tickMs();
    expect(els["live-label-summary"].textContent).toContain("0 doğrulandı · 1 reddedildi");
    expect(labelSummaryCalls).toBeGreaterThanOrEqual(3);
  });

  it("özet okunamazsa sıfır saymaz: sebep yazılır (işaret yine doğru)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    labelSummaryError = "dosya kilitli";
    points = dipScan([
      { x: -1.2, y: -1.2, peak: -800, sigma: 0.12 },
      { x: -0.6, y: -1.2, peak: -800, sigma: 0.12 },
    ]);
    tickLivePanel();
    await flushAutoAnalyze();
    selectVoidRow();
    els["btn-live-verdict-confirmed"].click();
    await tickMs();
    // Yazma başarılı, sayım okunamadı: iki şey ayrı söylenir.
    expect(labelStore).toHaveLength(1);
    expect(els["live-void-verdict-note"].textContent).toContain("kaydedildi");
    expect(els["live-label-summary"].textContent)
      .toBe("Saha etiketleri okunamadı: dosya kilitli");
  });

  it("listede ÖLÇÜLEN simetri yazılır (liste sayıyı motordan alır, uydurmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const rowsOf = () => [...els["live-structure-list"].children];
    const rowText = () => rowsOf().map((row) => row.textContent).join(" || ");

    // Simetrik çukur (sigma 0,5 m ≈ 4 hücre): simetri yüksek → ODA.
    points = dipScan([{ x: 0, y: 0, peak: -900, sigma: 0.5 }]);
    tickLivePanel();
    // Eş zamanlı tazeleme 2,5 s'de bir koşar: veri değişince analiz ELLE
    // istenir (yoksa liste önceki sonucu gösterir — ölçüldü).
    els["btn-live-analyze"].click();
    const symmetric = rowText();
    expect(symmetric).toContain("ODA");
    expect(symmetric).toMatch(/simetri %(9\d|100)/);

    // Aynı çukur, x boyunca tek yana kayan derinlik (eğimli tavan): simetri
    // düşer → TÜNEL. Ölçü `structureTiers`te; liste yalnız sayıyı basar.
    const base = dipScan([]);
    const slopedPoints = base.map((point) => {
      const d = Math.hypot(point.x - 0, point.y - 0);
      // Eğim çukurun KENDİ genişliğinde: pencerenin tamamına yayılırsa
      // çukurun içindeki değişim %8 kalır ve simetri düşmez (ölçüldü).
      const t = Math.max(0, Math.min(1, (point.x + 0.7) / 1.4));
      const depth = -900 * (0.15 + 0.85 * t) * Math.exp(-(d * d) / (2 * 0.6 * 0.6));
      return { ...point, magnetic: point.magnetic + depth };
    });
    // Nokta SAYISI değişmeli: canlı tur yalnız değişen veride yüzeyi yeniden
    // çizer (aynı sayıda nokta eski hücreleri bırakır — ölçüldü).
    points = [...slopedPoints, point(2.6, 2.6)];
    tickLivePanel();
    els["btn-live-analyze"].click();
    const sloped = rowText();
    // Simetri ÖLÇÜLEN bir sayıdır ve biçime göre değişir: eğimli çukur
    // simetrikten düşük ölçülür. Sınıf kararının eşiği `structureTiers`te
    // (birim testte 0,25 m hücrede ölçülür); burada liste bağlantısı ölçülür.
    const valueOf = (text) => Number((text.match(/simetri %(\d+)/) || [])[1]);
    expect(valueOf(sloped)).toBeGreaterThanOrEqual(0);
    expect(valueOf(sloped)).toBeLessThan(valueOf(symmetric));
    expect(sloped).toMatch(/simetri %\d+/);
  });


  it("oynatma başlarken kaydın TAMAMI analiz edilir: bütün yapılar listede ve radar katmanında", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    state.voxelRadarAnomalies = [];
    recordingFile = {
      path: "C:/kayit/sentetik-yapi.bin",
      fileName: "sentetik-yapi.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: syntheticAnomalyRecording(),
    };

    await loadLiveRecording("C:/kayit/sentetik-yapi.bin");
    expect(els["live-replay-status"].textContent).toContain("1029 ölçüm noktası");
    // Yükleme tek başına analiz koşmaz: liste boş kalır (iddia: "oynatma başlarken").
    expect(els["live-structure-list"].children.length).toBe(0);
    expect(state.voxelRadarAnomalies.length).toBe(0);

    els["btn-live-replay-start"].click();
    await vi.waitFor(() => {
      expect(els["live-structure-list"].children.length).toBeGreaterThan(0);
      // Radar katmanı AYNI tam analizden beslenir: hiçbir tespit listede kalıp
      // katmanda kaybolmaz (veya tersi).
      expect(state.voxelRadarAnomalies.length).toBe(els["live-structure-list"].children.length);
    }, { timeout: 3000 });

    const count = els["live-structure-list"].children.length;
    expect(count).toBeGreaterThan(0);
    expect(els["live-detections-sub"].textContent).toContain(`${count} tespit`);
    els["btn-live-replay-stop"].click();
  });

  /**
   * KADRAJ SÖZLEŞMESİ — PANEL BAĞLANTISI.
   *
   * Üretim fonksiyonları (`liveSurface.refitIfContentChanged` · `returnToAutoPose` ·
   * `offFrameNote`) ve sonda ayrı ayrı ölçülmüştü; burada ölçülen şey PANELİN
   * onları gerçekten bağladığıdır: aykırı süzgeci satırı `#live-refit-note`a yazar,
   * radar kilidi çözülünce kamera KAYITLI otomatik poza uçuşla döner.
   */
  describe("kadraj sözleşmesi panelde (kadraj dışı satırı · kilit çözülünce dönüş)", () => {
    /** 0,25 m aralıklı 12 × 12 m tarama; `dips` ölçülen manyetik tepeler/çukurlar. */
    const wideScan = (dips = []) => {
      const out = [];
      for (let y = 0; y <= 12 + 1e-9; y += 0.25) {
        for (let x = 0; x <= 12 + 1e-9; x += 0.25) {
          let magnetic = 100;
          for (const dip of dips) {
            const d = Math.hypot(x - dip.x, y - dip.y);
            magnetic += dip.peak * Math.exp(-(d * d) / (2 * dip.sigma * dip.sigma));
          }
          out.push(point(x, y, magnetic));
        }
      }
      return out;
    };

    it("aykırı parça satırı 'kadraj dışı: N' olarak panele yazılır (kamera aykırıya gitmez)", async () => {
      const { tickLivePanel } = await loadPanel();
      globalThis.document.body.dataset.module = "live";
      useGridMode();
      // OTOMATİK KADRAJ KAPALI: bu test aykırı süzgecinin SATIRA bağlandığını
      // ölçer; otomatik kadrajın kendi metni satıra karışmasın.
      els["live-auto-refit"].checked = false;
      els["live-auto-refit"].dispatch("change", { target: els["live-auto-refit"] });
      points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
      tickLivePanel();
      flushFrames(30, performance.now() + 4000);
      expect(els["live-refit-note"].textContent).not.toContain("kadraj dışı");

      // KÜME: 20 yakın parça + 60 m'de TEK parça. Üretim süzgeci (p95 × 2,5)
      // uzak parçayı kadraj dışında bırakır; panel bunu satıra yazmalıdır.
      // Sahne testler arasında TAŞINIR: eklenen parçalar sonunda kaldırılır
      // (kalan `hybrid` parçaları sonraki testin kadrajını kirletiyordu).
      const parts = [];
      const addPart = (x, z) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshBasicMaterial());
        mesh.position.set(x, 0.2, z);
        mesh.userData.votexLayer = "hybrid";
        state.scene.add(mesh);
        parts.push(mesh);
        return mesh;
      };
      for (let i = 0; i < 20; i += 1) addPart(1 + (i % 5) * 0.5, 1 + Math.floor(i / 5) * 0.5);
      const stray = addPart(60, 0);

      // Yeni nokta pencereyi büyütür: yüzey yeniden kadrajlanır (aykırı süzgeci koşar).
      points = [...points, point(6.5, 6.5, 130)];
      tickLivePanel();
      flushFrames(30, performance.now() + 5000);
      expect(els["live-refit-note"].hidden).toBe(false);
      expect(els["live-refit-note"].textContent).toContain("kadraj dışı: 1");
      // KAMERA AYKIRIYA GİTMEZ: aykırı kadraj dışında kalır, harita küçülmez.
      expect(state.camera.position.distanceTo(stray.position)).toBeGreaterThan(30);

      // Parça kalkınca satır iddiayı BIRAKIR (bayat metin ekranda kalmaz).
      stray.removeFromParent();
      points = [...points, point(7.5, 6.5, 128)];
      tickLivePanel();
      flushFrames(30, performance.now() + 6000);
      expect(els["live-refit-note"].textContent).not.toContain("kadraj dışı");
      for (const mesh of parts) mesh.removeFromParent();
    });

    it("radar kilidi çözülünce kamera KAYITLI otomatik poza yumuşak döner", async () => {
      const { tickLivePanel } = await loadPanel();
      globalThis.document.body.dataset.module = "live";
      // Önceki testten kalan `hybrid` parça olursa kadraj/kilit başka sahneye
      // bakar: kendi sahnesini kuran başsız sahnede artıkları temizle.
      for (const child of [...state.scene.children]) {
        if (child.userData?.votexLayer) child.removeFromParent();
      }
      // KİLİT kuralı radar kipinde koşar: gerçek düğme yolundan geç.
      els["btn-live-mode-radar"].click();
      // Kamera bu testte ELLE konur (operatörün uzak bakışı); otomatik kadraj
      // araya girmesin. Otomatik analiz de başta kapalı: önce poz kaydedilir.
      els["live-auto-refit"].checked = false;
      els["live-auto-refit"].dispatch("change", { target: els["live-auto-refit"] });
      els["live-auto-analyze"].checked = false;

      points = wideScan([{ x: 3, y: 3, peak: 900, sigma: 0.5 }]);
      tickLivePanel();
      flushFrames(40, performance.now() + 5000);
      const autoPose = state.camera.position.clone();
      const autoTarget = state.controls.target.clone();

      // Operatör uzaktan bakıyor: kilit yalnız YAKLAŞTIRIYORSA uygulanır.
      const away = autoPose.clone().sub(autoTarget).normalize();
      state.camera.position.copy(autoTarget).addScaledVector(away, 110);
      state.camera.lookAt(autoTarget);
      const farPose = state.camera.position.clone();

      // Eş zamanlı analiz (kamera dokunulmaz) ölçülen tespiti kilitler.
      els["live-auto-analyze"].checked = true;
      points = [...points, point(6, 6, 100)];
      tickLivePanel();
      await flushAutoAnalyze();
      flushFrames(40, performance.now() + 6000);

      expect(els["live-structure-list"].children.length).toBeGreaterThan(0);
      const lockPose = state.camera.position.clone();
      expect(state.controls.target.distanceTo(autoTarget)).toBeGreaterThan(1);
      expect(lockPose.distanceTo(farPose)).toBeGreaterThan(1);
      expect(lockPose.distanceTo(autoPose)).toBeGreaterThan(0.05);

      // TESPİTLER KAYBOLUR: anomali yerine İLİŞKİSİZ GÜRÜLTÜ (aşağıda). Defter
      // eski satırı birkaç tur tutabilir; KİLİT, hedef listesi boşalınca çözülür.
      // KİLİT sırasındaki analiz damgası GERÇEK saattir; sahte saat sıfırdan
      // başlarsa `shouldAutoAnalyze` "throttled" der (ölçüldü). Saati gerçek anın
      // ÖTESİNE kur: eş zamanlı analiz koşabilsin.
      const realNow = Date.now();
      vi.useFakeTimers();
      vi.setSystemTime(realNow + 6000);
      vi.advanceTimersByTime(2600);
      // İLİŞKİSİZ GÜRÜLTÜ: hücreler birbirinden bağımsız salınır → eşiği geçen
      // topak minArea'nın altında kalır (tespit YOK). Deterministik karışım:
      // aynı koşum aynı sayıları üretir, sahne her turda "yeni ölçüm"dür.
      const jitter = (n) => {
        const x = Math.sin(n * 12.9898) * 43758.5453;
        return (x - Math.floor(x) - 0.5) * 16;
      };
      // Her tur: YENİ gürültü taraması (hücre sayısı da değişir). Defter eski
      // satırı bir süre tutabilir; dönüş, TESPİT LİSTESİ boşalan turda başlar.
      // Dönüş, liste boşalan turda başlar; kamera o anda hâlâ kilit pozundadır.
      let released = false;
      let softAtRelease = false;
      for (let round = 0; round < 8 && !released; round += 1) {
        vi.advanceTimersByTime(2600);
        points = wideScan().slice(0, 2400 - round * 3).map((entry, index) => ({
          ...entry,
          magnetic: 100 + jitter(index + 7919 * (round + 1)),
        }));
        tickLivePanel();
        await flushAutoAnalyze();
        // Sahte saatte 0 ms'lik görev `advanceTimersByTime(0)` ile koşmaz.
        vi.advanceTimersByTime(50);
        // KİLİT, hedef listesi boşalınca çözülür (defter satırı ayrı histerezis).
        if (els["live-structure-list"].children.length === 0) {
          released = true;
          // ÇÖZÜLDÜĞÜ AN kamera HÂLÂ kilit pozunda: kayıtlı poza ZIPLAMIYOR.
          softAtRelease = state.camera.position.distanceTo(autoPose) > 0.5;
        }
      }
      expect(released, "tespit listesi boşalan tur").toBe(true);
      // YUMUŞAK DÖNÜŞ: hedefe atlama yok; dönüş uçuşu karelerle koşar.
      expect(softAtRelease, "kilit çözülünce kamera zıplamadı").toBe(true);
      // KAYITLI poz: kilit sırasında kamera dönse bile "yeniden hesaplanan"
      // yön değil, son otomatik kadrajın pozu kurulur.
      flushFrames(40, performance.now() + 5000);
      expect(state.camera.position.distanceTo(autoPose)).toBeLessThan(0.05);
      expect(state.controls.target.distanceTo(autoTarget)).toBeLessThan(0.05);
    });
  });

});
