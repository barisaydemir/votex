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
// TEK KLAVYE SETİ + PAYLAŞILAN KAYIT DESTESİ: kısayolun gerçek akışa gittiğini
// aynı koşumda ölçmek için panelin yanına bağlanır (üretimde `rail.setModule`).
import {
  bindRecordingDeck,
  resetRecordingDeckForTests,
  syncRecordingDeck,
} from "../../recording/recordingDeck.js";
import { resetRecordingShortcutsForTests } from "../../recording/recordingShortcuts.js";
import { devicePositionTrack } from "../../device/positionTrack.js";
import {
  SYNTHETIC_CALIBRATION,
  SYNTHETIC_EXPECTED,
  SYNTHETIC_NAMES,
  rotatingRows,
  walkRowsEndingAt,
} from "./fixtures/deviceWalk5m.fixture.js";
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
import { VISIBILITY_LABELS } from "../trackVisibility.js";
import { SPREAD_OXIDIZED, SPREAD_SHARP } from "../../hybrid/metalSignature.js";
import { localizeRows } from "../../konum/localizer.js";
import { PATTERN_CARD_TITLE, PATTERN_CONSISTENCY_NOTE } from "../cellPattern.js";
import { LIVE_FACING_NAME, LIVE_SURFACE_NAME, clearLiveScene, liveSceneGroup, liveStructuresGroup } from "../liveScene.js";
import { TRACK_RETRACT_PASSES } from "../liveDetectionTrack.js";
import { noiseFloor, noiseFloorText } from "../noiseFloor.js";
import { RAW_FRAME_NONE, noteRawFrame } from "../../device/rawFrame.js";
import { elevationOf } from "../liveViewAngle.js";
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
  // KAFES SIFIRLAMA SAYACI: birim → metre geçişinin ölçülen anı.
  "live-grid-resets",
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
  // BİRLEŞTİRME SINIFLARI: beş düğme (boşluk · tünel · oda · bina · metal).
  "live-merge-void",
  "live-merge-tunnel",
  "live-merge-room",
  "live-merge-building",
  "live-merge-metal",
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
  // CİHAZ → OBJE satırı: `analysis.rangeNote` buraya basılır (gerçek yuva).
  "live-range-note",
  // OYNATMA KÜNYESİ: ad · kayıt FPS (ölçülen) · oynatma FPS (gösterim) · kare · hücre.
  "live-replay-info",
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
  // GÖRÜNÜR SATIR SINIRI: gizlenen satırlara erişim (tümünü göster / ilk N).
  "live-row-limit-bar",
  "btn-live-show-all",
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
  // ÇEKİM KİPLERİ şeridi: üç düğme + alan kutuları + durum satırı (alan kilide
  // bağlıdır: kilit kurulunca/bırakılınca kare yeni satır beklemeden tazelenir).
  "live-shot-bar",
  "live-shot-area",
  "btn-live-shot-fixed",
  "btn-live-shot-moving",
  "btn-live-shot-target",
  "live-shot-width",
  "live-shot-length",
  "live-shot-mode-note",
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
  // SAĞ ÜST KİLİT ROZETİ: ok + yazı (canlı hat `syncTargetGuidance`ten basar).
  "stage-target-lock",
  "stage-target-lock-arrow",
  "stage-target-lock-text",
  // YAKLAŞMA SESİ + SAHA AYARI (0.4.806): sayısal ölçüm yüzeyi.
  "live-proximity-sound",
  "live-proximity-note",
  "live-proximity-measure",
  "live-proximity-session",
  "btn-live-proximity-reset",
  // YAKALANAN OBJELER dışa aktarımı (0.4.808).
  "btn-live-capture-csv",
  "btn-live-capture-json",
  "live-capture-note",
  // BİLİNEN YÖN: ana yön seçici + derece kutusu + damga düğmesi.
  "live-ref-dir",
  "live-ref-heading",
  "live-ref-note",
  "btn-live-ref-mark",
  // ELLE CİHAZ YÖNÜ (doğrulama): uygula/temizle + satırı.
  "btn-live-ref-manual",
  "btn-live-ref-clear",
  "live-ref-manual-note",
  // PAYLAŞILAN KAYIT DESTESİ (üç ekranda aynı düğümler): R · Space · F ·
  // Ctrl+S'in gerçek ad/kare akışını ölçen entegrasyon testi bu yuvaları ister.
  "recording-name",
  "recording-name-options",
  "recording-name-note",
  "screen-frame-note",
  "btn-recording-name-save",
  "btn-screen-frame-save",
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
    // KLAVYE YOLU GERÇEK: dinleyiciler saklanır, `pressKey` onlara basar.
    _listeners: {},
    addEventListener(type, fn) {
      (this._listeners[type] = this._listeners[type] || []).push(fn);
    },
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

/**
 * GERÇEK TUŞ BASIMI: belgeye bağlı `keydown` dinleyicilerine olay verir.
 * Kısayolların kendi kararını (mod/odak kapısı, preventDefault) üretim kodu verir.
 */
function pressKey(key, overrides = {}) {
  const event = {
    key,
    code: key === " " ? "Space" : `Key${key.toUpperCase()}`,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    target: { tagName: "BODY" },
    preventDefault: vi.fn(),
    ...overrides,
  };
  for (const handler of globalThis.document._listeners.keydown || []) handler(event);
  return event;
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
  // Baş 90° (doğu): 0.4.803 fiziği — kuzeyin gövde bileşeni (cosψ, −sinψ),
  // ψ = baş − 90° = 0 → manyetik üçlü (+x, 0). (Eski fikstür +y yazıyordu.)
  const base = () => [0, 0, 1050, 10, 10, 10, 250, 0, 0, 0, 0, 0];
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

/** Panel seam'leri — bağlanan okuyucu/yazıcılar (test boyunca sabit referanslar). */
const panelSeams = () => ({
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

async function loadPanel() {
  if (!panelModule) panelModule = await import("../livePanel.js");
  return panelModule;
}

// SINAMA KAPISI: panel teşhis nesnesi (`__votexSurfaceDiag`) yalnız bu bayrakla
// kurulur. Test canlı/oynatma `matchAnchor` değerini buradan okur; bayrak
// üretimde tanımsızdır (davranış değişmez).
globalThis.__VOTEX_TEST_FEED__ = true;

// Panel ön yüklemesi — DOM taklidi önce; import COLLECT'te biter, hook'ta await kalmaz.
installPanelDom();
await loadPanel();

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
  bindLivePanel(panelSeams());
  // Ağaç açık gövde kümesi modül durumudur: testler birbirine taşımaz.
  globalThis.__votexTestResetTree?.();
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
  it("bilinen yön: ana yön seçici dereceyi doldurur, yazılan derece seçiciye döner", async () => {
    await new Promise((r) => setTimeout(r, 0));
    const dir = els["live-ref-dir"];
    const input = els["live-ref-heading"];
    // 1) Seçim → derece kutusu (dört ana yön).
    for (const [key, deg] of [["kuzey", "0"], ["dogu", "90"], ["guney", "180"], ["bati", "270"]]) {
      dir.value = key;
      dir.dispatch("change");
      expect(input.value, `seçim ${key}`).toBe(deg);
    }
    // 2) Derece → seçim (tam ana yön).
    input.value = "90";
    input.dispatch("input");
    expect(dir.value).toBe("dogu");
    input.value = "360";
    input.dispatch("input");
    expect(dir.value).toBe("kuzey");
    // 3) Ara açıda seçici boş kalır; serbest giriş korunur (yuvarlama yok).
    input.value = "45";
    input.dispatch("input");
    expect(dir.value).toBe("");
    expect(input.value).toBe("45");
    // 4) "yön seç"e dönüş seçimi VE dereceyi temizler.
    dir.value = "";
    dir.dispatch("change");
    expect(input.value).toBe("");
  });

  it("elle cihaz yönü: kayıt ve taze veri gerekmeden uygulanır, DOĞRULANMADI yazar", async () => {
    await new Promise((r) => setTimeout(r, 0));
    const input = els["live-ref-heading"];
    const apply = els["btn-live-ref-manual"];
    const clear = els["btn-live-ref-clear"];
    const note = els["live-ref-manual-note"];
    // Başta elle yön YOK: temizleme düğmesi kapalı, satır boş.
    expect(clear.disabled).toBe(true);
    expect(note.textContent).toBe("");
    // Kayıt kapalı ve sensör verisi yok — yine de uygulanır (son doğrulama).
    input.value = "270";
    apply.dispatch("click");
    expect(note.textContent).toContain("elle 270,0° → sahne oku 270,0°");
    expect(note.textContent).toContain("ölçüm yok — yön doğrulaması elle tamamlandı");
    expect(note.textContent).toContain("kanıt değil");
    expect(clear.disabled).toBe(false);
    // ARALIK DIŞI girdi sahneyi değiştirmez: sebep yazılır, elle yön sürer.
    input.value = "400";
    apply.dispatch("click");
    expect(note.textContent).toContain("0–360");
    expect(clear.disabled).toBe(false);
    // "Ölçüme dön": elle yön bırakılır, satır susar.
    clear.dispatch("click");
    expect(note.textContent).toBe("");
    expect(clear.disabled).toBe(true);
  });

  it("ölçüm yokken ELLE yön yönlendirmeyi TAMAMLAR; Ölçüme dön sebebi geri getirir", async () => {
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    stopLivePanel();
    bindMeterPanel(bindLivePanel);
    points = centreScan([{ x: 10, y: 5, peak: 900, sigma: 0.5 }], { x: 9.6, y: 5 });
    tickLivePanel();
    await flushAutoAnalyze();
    listRowsOf()[0].click();
    // Sensör başı HİÇ gelmedi → yönlendirme dönüş yazmaz, sebebi söyler.
    expect(els["live-target-guidance"].textContent).toContain("cihaz yönü ölçülmedi");
    // ELLE YÖN: son doğrulama adımı ölçüm olmadan TAMAMLANIR.
    els["live-ref-heading"].value = "270";
    els["btn-live-ref-manual"].dispatch("click");
    tickLivePanel();
    const guidance = els["live-target-guidance"].textContent;
    expect(guidance).toContain("elle yön (doğrulanmadı)");
    expect(guidance).toMatch(/düz git|dön/);
    expect(guidance).not.toContain("cihaz yönüne göre");
    expect(guidance).not.toContain("cihaz yönü ölçülmedi");
    // Rozet de ölçüm gibi okunmaz: "elle yön" yazar.
    expect(els["stage-target-lock-text"].textContent).toContain("elle yön");
    // Doğrulama satırı: ölçüm yok, elle tamamlandı, kanıt değil.
    expect(els["live-ref-manual-note"].textContent).toContain("yön doğrulaması elle tamamlandı");
    expect(els["live-ref-manual-note"].textContent).toContain("kanıt değil");
    // ⚑ DAMGA hattına elle yön SIZMAZ: kayıt yokken damga yazılmaz ve
    // ölçülen açı yoktur (elle girilen açı kanıt sayılmaz).
    els["live-ref-note"].textContent = "";
    els["btn-live-ref-mark"].dispatch("click");
    expect(els["live-ref-note"].textContent).toContain("önce kaydı başlat");
    // "Ölçüme dön": elle yön gider → ölçüm yok, yönlendirme yine sebebi söyler.
    els["btn-live-ref-clear"].dispatch("click");
    tickLivePanel();
    expect(els["live-target-guidance"].textContent).toContain("cihaz yönü ölçülmedi");
    expect(els["live-ref-manual-note"].textContent).toBe("");
  });

  it("elle cihaz yönü ÖLÇÜM YOKKEN 3B oku çizer; Ölçüme dön oku kaldırır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    useGridMode();
    // Sensör başı HİÇ gelmedi: manual açı tek başına sahneye yazılır.
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);
    els["live-ref-heading"].value = "270";
    els["btn-live-ref-manual"].dispatch("click");
    tickLivePanel();
    flushFrames(2);
    const arrow = liveSceneGroup(state.scene).getObjectByName(LIVE_FACING_NAME);
    expect(arrow).toBeTruthy();
    expect(arrow.userData.label).toBe("270° · elle girildi — doğrulanmadı");
    // ÖLÇÜM gibi görünmez: manyetik referans etiketi taşımaz, damga saymaz.
    expect(arrow.userData.label).not.toContain("manyetik referans");
    expect(els["live-ref-note"].textContent).not.toContain("bilinen yön işareti kayıtta");
    // "Ölçüme dön": elle yön gider; ölçüm de yok → ok çizilmez.
    els["btn-live-ref-clear"].dispatch("click");
    tickLivePanel();
    flushFrames(2);
    expect(liveSceneGroup(state.scene).getObjectByName(LIVE_FACING_NAME)).toBeUndefined();
  });

  it("ham bayt teşhisi: bildirimin kendisini ve alan sayısını yazar", async () => {
    await new Promise((r) => setTimeout(r, 0));
    // Hiç bildirim gelmediyse "çerçeve cihazdan" DENMEZ.
    expect(els["live-frame-raw"].textContent).toBe(RAW_FRAME_NONE);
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
    // KAFES SIFIRLAMA SATIRI: ilk turda geçiş YOK — satır yine de yazılır
    // (boş satır "tanı çalışmıyor" sanılırdı).
    expect(els["live-grid-resets"].textContent).toBe("kafes sıfırı 0");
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
    // Jest çizimden SONRA gelsin: aynı milisaniyede gelen `end`, `lastGestureMs >
    // lastFramedMs` katı eşitsizliğinde "hareket yok" sayılır (üretim kuralı) ve
    // satır "kamera durdu" yerine içerik tetiğini yazardı — sıraya bağlı kırılma.
    vi.advanceTimersByTime(20);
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

  it("panel durup yeniden bağlanınca otomatik kadraj ESKİ aralık kilidine takılmaz", async () => {
    // SIRA BAĞIMSIZLIĞI (shuffle'da ölçüldü): kadraj aralığı kilidi (`autoRefitAt`)
    // modül durumundadır; panel durdurulup yeniden bağlanınca SIFIRLANMALI. Yoksa
    // yeni oturumun ilk kamera hareketi, bir ÖNCEKİ oturumun kadrajına 1,5 s'lik
    // `minIntervalMs` kilidiyle takılır ve "kadraj kurulacak" satırında kalır.
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    /** Kamera jesti dinleyicilerini YAKALA (ilk çizimden ÖNCE kurulmalı). */
    const captureGestures = () => {
      const handlers = {};
      state.controls.addEventListener = (type, fn) => {
        (handlers[type] ||= []).push(fn);
      };
      return (type) => (handlers[type] || []).forEach((fn) => fn());
    };

    globalThis.document.body.dataset.module = "live";
    let fire = captureGestures();
    useGridMode();
    points = [point(0, 0), point(5, 0), point(0, 5), point(5, 5)];
    tickLivePanel();
    flushFrames(2);
    // İlk oturum: kadraj kurulur (kilit `autoRefitAt`e yazılır).
    vi.useFakeTimers();
    // Saat çizimden SONRAYA ilerler: aynı milisaniyede jest "hareket yok"
    // sayılırdı (`lastGestureMs > lastFramedMs` katı eşitsizliği — üretim kuralı).
    vi.advanceTimersByTime(50);
    fire("start");
    fire("end");
    vi.advanceTimersByTime(2700);
    vi.useRealTimers();
    // Kadraj GERÇEKTEN kuruldu (tetik "jest" ya da "yeni ölçüm" olabilir; kilit
    // sıfırlanmasa satır "… kadraj kurulacak" bekleme metninde kalırdı).
    expect(els["live-refit-note"].textContent).toContain("🎯 otomatik kadraj ·");
    expect(els["live-refit-note"].textContent).not.toContain("kadraj kurulacak");

    // Oturum kapanır, AYNI içerikle YENİ kamera/kontrol ile yeniden bağlanır.
    stopLivePanel();
    expect(els["live-refit-note"].hidden).toBe(true); // satır eski metni taşımaz
    makeHybridStage();
    fire = captureGestures();
    bindLivePanel(panelSeams());
    useGridMode();
    tickLivePanel();
    flushFrames(2);

    vi.useFakeTimers();
    vi.advanceTimersByTime(50);
    fire("start");
    fire("end");
    vi.advanceTimersByTime(2700);
    vi.useRealTimers();
    // Kilit sıfırlandığı için ilk hareket kadrajlanır (bekleme metninde kalmaz).
    expect(els["live-refit-note"].textContent).toContain("🎯 otomatik kadraj ·");
    expect(els["live-refit-note"].textContent).not.toContain("kadraj kurulacak");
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

  it("ÇEKİM KİPİ: hedef kilidi kurulunca/bırakılınca kare HEMEN yeniden çizilir (yeni satır beklemez)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Küçük tarama (≈4 × 3 m): kilitli hedef bu alanın DIŞINDA (20; 10).
    points = [point(0, 0), point(4, 0), point(0, 3), point(4, 3)];
    tickLivePanel();
    els["btn-live-shot-target"].dispatch("click");
    expect(els["live-shot-mode-note"].textContent).toContain("hedef kilidi yok");
    expect(globalThis.__votexSurfaceDiag().frame.widthM).toBeLessThan(20);

    // Panelin GERÇEK satır yolu: tek metal tespit, kilit satıra tıklamayla kurulur.
    globalThis.__votexTestSetAnalysis({
      detections: [{
        type: "metal", x: 20, y: 0, z: 10,
        widthM: 0.8, lengthM: 0.8, depth: 2.4, depthKnown: true,
        tier: "kesinleşti", confidence: 0.8,
      }],
      bodies: [], frame: { widthM: 30, lengthM: 20 },
      gridRes: 0.5, depthUnit: "m", passes: 2,
    });
    els["live-structure-list"].children[0].click();
    // NOKTA LİSTESİ DEĞİŞMEDİ: kare yalnız ALAN değişimiyle yeniden kurulur.
    // Konum izi yok → kilitli alan hedefin kendisidir (1 × 1 m); asıl büyüme
    // saha ölçümünde (`scripts/shotModesLiveProbe.mjs`, iz + hedef 20,1 × 10,1).
    const before = globalThis.__votexSurfaceDiag();
    tickLivePanel();
    const locked = globalThis.__votexSurfaceDiag();
    expect(locked.selected.length).toBe(1);
    expect(locked.liveCount).toBe(before.liveCount);
    expect(els["live-shot-mode-note"].textContent).toContain("kilitli hedefe kadar");
    // ÖLÇÜLEN yol bu turda koştu: kare yeni alanla kuruldu.
    expect(locked.source).toBe("measured");
    expect(locked.frame.widthM).not.toBe(before.frame.widthM);

    // KİLİDİ BIRAK: analiz boşalınca kilit düşer; aynı turda alan yeniden kurulur.
    globalThis.__votexTestSetAnalysis({
      detections: [], bodies: [], frame: { widthM: 30, lengthM: 20 },
      gridRes: 0.5, depthUnit: "m", passes: 2,
    });
    tickLivePanel();
    const released = globalThis.__votexSurfaceDiag();
    expect(released.liveCount).toBe(locked.liveCount);
    expect(els["live-shot-mode-note"].textContent).toContain("hedef kilidi yok");
    // Kilit gitti: çerçeve ölçülen hedef alanında kalmaz (operatör çerçevesi).
    expect(released.source).toBe("operator");
    expect(released.frame.widthM).not.toBe(locked.frame.widthM);
  });

  it("SABİT ÇEKİM varsayılan: alan girilen metrajı aşmaz, cihaz sabit yazılır, tespit künyesi sıra ızgarası der", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Varsayılan kip SABİT (cihaz sabit, sensör taranıyor).
    expect(readUiMemory().liveShotMode).toBe("fixed");
    // Operatör tarama alanı: 4 × 3 m.
    els["live-shot-width"].value = "4";
    els["live-shot-length"].value = "3";
    els["live-shot-width"].dispatch("change");
    els["live-shot-length"].dispatch("change");
    expect(readUiMemory().liveShotArea).toEqual({ widthM: 4, lengthM: 3 });
    // Operatörün 4 × 3 m alanı tarandı (sabit kipte alan girilen metrajdır).
    points = [];
    for (let gx = 0; gx <= 4; gx += 0.5) {
      for (let gy = 0; gy <= 3; gy += 0.5) {
        points.push(point(gx, gy, 300 + gx * 10 + gy));
      }
    }
    tickLivePanel();
    flushFrames(2);
    // Durum satırı + kip satırı cihazın SABİT olduğunu söyler.
    const status = els["live-stream-status"].textContent;
    expect(status).toContain("cihaz: sabit — konumu ölçülmedi");
    expect(status).not.toContain("konum: ölçüldü");
    expect(status).not.toContain("cihaz izi");
    expect(status).not.toContain("manyetik konum");
    expect(els["live-shot-mode-note"].textContent).toBe(
      "Sabit çekim · cihaz: sabit — konumu ölçülmedi · tarama alanı 4 × 3 m (girilen alan) — analiz bu alanda",
    );
    // Alan GİRİLEN metrajda kalır; nokta yayılımı alanı büyütmez.
    const diag = globalThis.__votexSurfaceDiag();
    expect(diag.frame.widthM).toBe(4);
    expect(diag.frame.lengthM).toBe(3);
    expect(els["live-frame-note"].textContent).toContain("girilen tarama alanı");
    // 2B ve 3B AYNI nokta dilimini kullanır: 2B harita sensör iziyle DEĞİŞMEZ.
    expect(diag.scenePoints).toBeGreaterThan(0);
    const planText = els["live-plan-note"].textContent;
    expect(planText).toContain("son nokta:");
    expect(planText).not.toContain("sensör izi: son adım");
    // Sabit kipte boşluk (fark kenarı) kenarı çizilmez: iz yolu yok → açık sebep.
    expect(status).toContain("boşluk (fark kenarı): çizilmez — konum ölçülmedi");
    expect(status).not.toMatch(/boşluk \(fark kenarı\): \d/);
    // Tespit künyesi sabit kipte 'konum ölçülmedi, sıra ızgarası' der.
    els["btn-live-analyze"].click();
    expect(els["live-analysis-note"].textContent).toContain("konum ölçülmedi, sıra ızgarası");
  });

  it("HAREKETLİ ÇEKİM eski davranışı korur: alan ölçülen sınırdan kurulur, tercih uiMemory'ye yazılır", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Girilen alan kayıtlı olsa da HAREKETLİ kipte alan ölçülen sınırdan gelir.
    els["live-shot-width"].value = "4";
    els["live-shot-length"].value = "3";
    els["live-shot-width"].dispatch("change");
    els["live-shot-length"].dispatch("change");
    points = [point(0, 0, 300), point(6, 0, 320), point(0, 4, 310), point(6, 4, 330)];
    els["btn-live-shot-moving"].click();
    flushFrames(2);
    expect(readUiMemory().liveShotMode).toBe("moving");
    const status = els["live-stream-status"].textContent;
    expect(status).not.toContain("cihaz: sabit");
    expect(els["live-shot-mode-note"].textContent).toContain("Hareketli çekim");
    expect(els["live-shot-mode-note"].textContent).toContain("sensör izi");
    expect(els["live-frame-note"].textContent).toContain("ölçülen");
    expect(globalThis.__votexSurfaceDiag().frame.widthM).toBeGreaterThan(4);
    // Sabit kipe dönüş: tercih yine uiMemory'ye yazılır, girilen alan geçerli olur.
    els["btn-live-shot-fixed"].click();
    flushFrames(2);
    expect(readUiMemory().liveShotMode).toBe("fixed");
    expect(els["live-shot-mode-note"].textContent).toContain("tarama alanı 4 × 3 m (girilen alan)");
    expect(els["live-stream-status"].textContent).toContain("cihaz: sabit — konumu ölçülmedi");
  });

  it("2B HARİTA: kare ve hücre SAYISI aynı kalırken hücre DEĞERLERİ değişince yeniden çizilir", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Aynı konumlar, yalnız DEĞER farklı: çerçeve ve hücre sayısı değişmemeli.
    const grid = (base, flip) => {
      const list = [];
      for (let iy = 0; iy < 9; iy += 1) {
        for (let ix = 0; ix < 9; ix += 1) {
          const t = flip ? 8 - ix + (8 - iy) : ix + iy;
          list.push(point(ix * 0.5, iy * 0.5, base + t * 25));
        }
      }
      return list;
    };
    points = grid(200, false);
    tickLivePanel();
    const before = globalThis.__votexSurfaceDiag();
    points = grid(900, true);
    tickLivePanel();
    const after = globalThis.__votexSurfaceDiag();
    const a = String(before.planKey).split("|");
    const b = String(after.planKey).split("|");
    // Kare ve hücre sayısı DEĞİŞMEDİ (aynı konumlar, aynı ızgara).
    expect(after.frame).toEqual(before.frame);
    expect(b[0]).toBe(a[0]);
    expect(b[2]).toBe(a[2]);
    expect(b[3]).toBe(a[3]);
    // Hücre imzası (anahtarın SON alanı) değişti: harita yeniden çizilir.
    expect(b[b.length - 1]).not.toBe(a[a.length - 1]);
    expect(after.planKey).not.toBe(before.planKey);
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
    expect(preciousText).toMatch(/^yüksek · #\d+ metal · hale\/çekirdek %\d+$/);
    const preciousRow = Number((preciousText.match(/#(\d+)/) || [])[1]);
    expect(preciousRow).toBeGreaterThanOrEqual(1);
    expect(preciousRow).toBeLessThanOrEqual(list.children.length);
    expect(list.children[preciousRow - 1].textContent).toContain("METAL");
    expect(els["stage-foot-precious"].title).toMatch(/^en düşük hale\/çekirdek oranı %\d+/);
    // "yüksek" metni ÖLÇÜLEN sayıyla tutarlı olmalı: title'daki yayılım keskin
    // bandın içinde. Eşik modülün kendi sabitinden okunur (test ikinci eşik yazmaz).
    const spreadPct = Number((els["stage-foot-precious"].title.match(/%([\d.]+)/) || [])[1]);
    expect(Number.isFinite(spreadPct)).toBe(true);
    expect(spreadPct).toBeLessThanOrEqual(Math.round(SPREAD_SHARP * 100));
    expect(spreadPct).toBeLessThan(SPREAD_OXIDIZED * 100);
    // Hücredeki oran TITLE'daki ölçüyle AYNI olmalı (ikinci oran yazılmadı).
    const shownPct = Number((preciousText.match(/hale\/çekirdek %(\d+)/) || [])[1]);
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
    // OYNATMADA canlı oturumun kafes sıfırlama sayacı YAZILMAZ (kayıt kendi
    // kafesini kurar; bayat sayı oynatmaya taşınmaz).
    expect(els["live-grid-resets"].textContent).toBe("");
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

  it("kimlik çapası canlıda AÇIK, oynatmada KAPALI (matchAnchor)", async () => {
    const { tickLivePanel, loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // 11 × 11 tarama: taban + ALÇAK yama (analiz tespit üretsin).
    points = [];
    for (let gx = 0; gx <= 10; gx += 1) {
      for (let gy = 0; gy <= 10; gy += 1) {
        const patch = gx >= 2 && gx <= 4 && gy >= 2 && gy <= 4;
        points.push(point(gx, gy, patch ? 40 : 400 + ((gx * 37 + gy * 53) % 200)));
      }
    }
    tickLivePanel();
    flushFrames(2);
    els["btn-live-analyze"].click();
    // Canlı yol: eşleştirme izin İLK ölçüsüne göre (kimlik kayması azalır).
    expect(globalThis.__votexSurfaceDiag?.().matchAnchor).toBe(true);

    // Oynatma: 120 ms karede çapa ölçülmedi → KAPALI (davranış değişmez).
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
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    expect(globalThis.__votexSurfaceDiag?.().matchAnchor).toBe(false);
    vi.useRealTimers();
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
    expect(els["live-replay-status"].textContent).toContain("sensör izi: son adım");
    vi.useFakeTimers();
    els["btn-live-replay-start"].click();
    vi.advanceTimersByTime(120 * 30);
    const note = els["live-plan-note"].textContent;
    expect(note).toContain("sensör izi: son adım");
    expect(note).toContain("baş 90°");
    expect(note).toContain("tarama:");
    // Sıra: manyetik son adım/baş ÖNCE, tarama ızgarası SONDA.
    expect(note.indexOf("son adım")).toBeLessThan(note.indexOf("baş 90°"));
    expect(note.indexOf("baş 90°")).toBeLessThan(note.indexOf("tarama:"));
    expect(note).not.toContain("son nokta");
    // Durum satırı da aynı manyetik künyeyi taşır (ikinci metin yok).
    expect(els["live-stream-status"].textContent).toContain("sensör izi: son adım");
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
    // HAREKETLİ KİP: sensör izi cihazın yoludur (eski davranış kanıtı).
    // Satırlardan sonra seçilir: iz sıfır noktasından (çerçevesiz) başlar.
    els["btn-live-shot-moving"].click();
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
    expect(line).toContain("sensör izi yok");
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

  it("oynatma bitince kaydın sensör izi canlı künyeye taşınmaz", async () => {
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
    expect(note).not.toContain("sensör izi: son adım");
    expect(note).not.toContain("son adım");
    expect(els["live-stream-status"].textContent).toContain("canlı:");
    expect(els["live-stream-status"].textContent).not.toContain("sensör izi: son adım");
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
    expect(els["live-stream-status"].textContent).toBe("canlı: ölçüm noktası yok · cihaz: sabit — konumu ölçülmedi");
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

    useCadenceTimers();
    // Yeni hücre ama ARALIK (2,5 s) dolmadı: satır tazelemenin BEKLEDİĞİNİ söyler.
    points = [...points, point(3.6, 3.6, 130), point(-3.6, -3.4, 128)];
    tickLivePanel();
    expect(note()).toContain("eş zamanlı tazeleniyor");

    // Aralık doldu ve veri yine büyüdü → tazelendi (satır \"yeniden analiz
    // edin\" demez: sonuç artık ekrandaki hücrelerle aynı).
    // Aralık `AUTO_ANALYZE_MIN_INTERVAL_MS` = 2 500 ms (eski 700 ms'lik bekleme
    // artık tazeleme TETİKLEMEZ — değer değişirse burası da değişir).
    // Yeni veri ÖNCE gelir, saat SONRA ilerler: panelin KENDİ 250 ms'lik turu
    // da aynı aralık kapısından geçer (aralık dolunca tazeler) — sıraya bağlı
    // "tur önce analiz etti" yarışı böyle kapanır.
    vi.advanceTimersByTime(2600);
    points = [...points, point(3.7, 3.5, 132), point(-3.7, -3.5, 126)];
    tickLivePanel();
    // Planlanan analiz `rAF → setTimeout(0)` zincirindedir: `flushAutoAnalyze`
    // kareyi boşaltıp 0 ms'lik görevi koşturur (rAF gerçek — `useCadenceTimers`).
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
    useCadenceTimers();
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

  it("kilit düşünce rozet 'kilit bırakıldı' yazar; sonraki tur kilidi YENİDEN KURMAZ", async () => {
    // `stopLivePanel` Escape dinleyicisini de bırakır: panel AÇIK kalmalı
    // (odağı bırakma yolu uygulamanın kendi dinleyicisinden geçsin).
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const scanAt = (cx, cy, peak = 900) => {
      const list = [];
      for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
        for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
          const d = Math.hypot(x - cx, y - cy);
          list.push(point(x, y, 100 + peak * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
        }
      }
      return list;
    };
    // 1) Tarama + analiz + satır seçimi: kilit KURULUR.
    points = scanAt(1, 1);
    tickLivePanel();
    els["btn-live-analyze"].click();
    const list = els["live-structure-list"];
    expect(list.children.length).toBeGreaterThan(0);
    list.children[0].click();
    flushFrames(30, performance.now() + 3000);
    expect(els["stage-target-lock-text"].textContent).toContain("kilitli");
    // 2) KİLİT KAYBI — UYGULAMANIN KENDİ AKIŞI: operatör odağı bırakır
    // (Escape). Seçim kalkınca kilit kapsamı da kalkar; rozet "kilit
    // bırakıldı"yı taşır (kilidi yeniden kurup kaybı maskelemez).
    globalThis.window.dispatchEvent({
      type: "keydown",
      key: "Escape",
      preventDefault: () => {},
    });
    flushFrames(30, performance.now() + 6000);
    expect(els["stage-target-lock-text"].textContent).toContain("kilit bırakıldı");
    expect(els["stage-target-lock-arrow"].hidden).toBe(true);
    // 3) MASKELEME YOK: seçim aynı kaldıkça sonraki tur kilidi YENİDEN
    //    KURMAZ; kayıp yazısı ekranda kalır (0.4.786'da düzeltildi).
    tickLivePanel();
    flushFrames(30, performance.now() + 9000);
    expect(els["stage-target-lock-text"].textContent).toContain("kilit bırakıldı");
    // 4) YENİ SEÇİM kilidi yeniden kurar: rozet yine "kilitli"ye döner.
    els["live-structure-list"].children[0].click();
    flushFrames(30, performance.now() + 12000);
    expect(els["stage-target-lock-text"].textContent).toContain("kilitli");
    expect(els["stage-target-lock-text"].textContent).not.toContain("kilit bırakıldı");
  });

  it("duyarlı analiz bütçesi pahalı turu seyreltir, seçilenin altına inmez", async () => {
    const { stopLivePanel, bindLivePanel, tickLivePanel } = await loadPanel();
    stopLivePanel();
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
      // ÖLÇÜLEN maliyet: 84 ms / %5 = 1 680 ms bütçe aralığı.
      readAnalysisCost: () => 84,
    });
    globalThis.document.body.dataset.module = "live";
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    els["live-auto-interval"].value = "1000";
    tickLivePanel();
    await flushAutoAnalyze();
    const note = () => els["live-analysis-note"].textContent;
    expect(note()).toContain("analiz:");

    useCadenceTimers();
    // 1 000 ms seçiliydi: bütçe 1 680 ms istedi → tazeleme BEKLER.
    points = [...points, point(3.6, 3.6, 130), point(-3.6, -3.4, 128)];
    tickLivePanel();
    expect(note()).toContain("eş zamanlı tazeleniyor");

    // Bütçe doldu ve veri büyüdü → tazelendi (seçilenin altına inmedi).
    vi.advanceTimersByTime(1700);
    points = [...points, point(3.7, 3.5, 132), point(-3.7, -3.5, 126)];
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

  it("birleştirme sınıfı düğmeleri tercihi saklar ve analizi yeniler", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    els["live-auto-analyze"].checked = false;
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    tickLivePanel();
    els["btn-live-analyze"].click();
    expect(els["live-analysis-note"].textContent).toContain("analiz:");

    // Açılışta hepsi AÇIK.
    const tunnel = els["live-merge-tunnel"];
    expect(tunnel.attrs["aria-pressed"]).toBe("true");
    // Metal öbeği VARSAYILAN AÇIK (donatı ağıyla kalibre); bina modu KAPALI.
    expect(els["live-merge-metal"].attrs["aria-pressed"]).toBe("true");
    expect(els["live-merge-building"].attrs["aria-pressed"]).toBe("false");
    // Bina modu açılınca tercih saklanır ve tekrar basınca kapanır.
    els["live-merge-building"].click();
    expect(readUiMemory().liveMergeClasses.building).toBe(true);
    expect(els["live-merge-building"].attrs["aria-pressed"]).toBe("true");
    els["live-merge-building"].click();
    expect(readUiMemory().liveMergeClasses.building).toBe(false);

    // Tünel kapatılır: düğme durumu + tercih aynı yoldan yazılır.
    tunnel.click();
    expect(tunnel.attrs["aria-pressed"]).toBe("false");
    expect(readUiMemory().liveMergeClasses.tunnel).toBe(false);
    expect(readUiMemory().liveMergeClasses.metal).toBe(true);

    // Tekrar basılır: sınıf yeniden açılır (kilit değil, anahtar).
    tunnel.click();
    expect(tunnel.attrs["aria-pressed"]).toBe("true");
    expect(readUiMemory().liveMergeClasses.tunnel).toBe(true);

    // SINIF KAPATMA ANALİZİ YENİLER (0.4.842): eskiden yalnız ELDEKİ analiz
    // yeniden basılıyordu; birleşik gövdeler eski kapılarla kalıyor ve düğme
    // etkisiz görünüyordu (eş zamanlı tazeleme "aynı hücre" deyip koşmuyor).
    // Üç boşluk sınıfı kapanınca analiz yeniden koşar ve künye sebebi yazar.
    els["live-merge-void"].click();
    els["live-merge-room"].click();
    expect(els["live-analysis-note"].textContent).not.toContain("boşluk birleştirme kapalı");
    els["live-merge-tunnel"].click();
    expect(els["live-analysis-note"].textContent).toContain("boşluk birleştirme kapalı");

    // Geri aç: sonraki testlere kapalı tercih bırakma.
    els["live-merge-void"].click();
    els["live-merge-room"].click();
    els["live-merge-tunnel"].click();
    expect(readUiMemory().liveMergeClasses).toEqual({ void: true, tunnel: true, room: true, building: false, metal: true });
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

  it("manyetik iz listede GRİ satır olarak işaretlenir (yapı değil)", async () => {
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
    const traceRows = rows.filter((row) => row.classList.contains("obj-row-trace"));
    expect(traceRows.length).toBeGreaterThan(0);
    // İz satırı kendi sözcüğünü taşır (HİBRİT listesiyle aynı kaynak).
    const traceRow = traceRows[0];
    expect(traceRow.textContent.toUpperCase()).toContain("MANYETİK İZ");
    expect(traceRow.textContent.toUpperCase()).not.toContain("BOŞLUK");
    // Hiçbir satır doğrulanmış boşluk işareti almaz (bu binada boşluk yok).
    expect(rows.every((row) => !row.classList.contains("obj-row-void"))).toBe(true);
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
    // ROZET artık GÖRÜNÜRLÜK durumunu yazar (Fikir 2): korunan iz taranan
    // alanda bulunamadıysa "örtük", son konumu çerçevenin dışındaysa "kadraj
    // dışı" — hangisi olduğu ölçülen çerçeveye bağlı, ikisi de geçerli.
    expect([VISIBILITY_LABELS.occluded, VISIBILITY_LABELS.out_of_frame]).toContain(tag.textContent);
    expect(tag.textContent).not.toBe(VISIBILITY_LABELS.seen);
    // Rozet sözcüğü satır metnine İKİNCİ kez yazılmaz (tek görünüm).
    expect(row.textContent).not.toContain(tag.textContent);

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
    // 0.4.862: doğrulanmamış düşük alan "manyetik iz" satırıdır (gri) ve
    // etiketlenebilir; boşluk yalnız duvar kanıtıyla doğrulanırsa doğar.
    const voidRow = rows.find((row) => row.classList.contains("obj-row-void")
      || row.classList.contains("obj-row-trace"));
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
  // PLANLANMIŞ ANALİZİ BOŞALT: analiz rAF → setTimeout(0) zincirinden koşar;
  // 250 ms'lik tur çok kare kuyruklarsa 3 kare yetmiyordu ve planlanan tur
  // askıda kalıyordu (shuffle'da sıraya bağlı kırılma). Kare/0 ms döngüsü
  // kuyruğu bitirir; analiz yine PANELİN kendi kapısından koşar.
  // PLANLANMIŞ ANALİZİ BOŞALT: analiz `rAF → setTimeout(0)` zincirinden koşar;
  // sahte saatte `advanceTimersByTime(0)` 0 ms'lik görevi KOŞMAZ (ölçüldü),
  // bu yüzden 1 ms ilerlenir. Daha ileri sürmek kamera uçuşunun zaman
  // damgasını kaydırıyor — bu yardımcı saatte ölçülü kalır.
  const flushAutoAnalyze = async () => {
    flushFrames(3);
    if (vi.isFakeTimers()) {
      vi.advanceTimersByTime(1);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  /**
   * SAHTE SAAT YALNIZ ZAMANLAYICILAR: panelin eş zamanlı analizi
   * `requestAnimationFrame → setTimeout(0)` zincirinden koşar; Vitest rAF'ı da
   * sahteleştirdiğinde kare kuyruğu `flushFrames` ile BOŞALMIYOR ve karar
   * verilmiş analiz askıda kalıyordu (shuffle'da ölçüldü: hücre 627, analiz
   * 625'te donuyordu). rAF gerçek kalınca zincir başsız ortamda koşar.
   */
  const useCadenceTimers = () =>
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });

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
      // İkinci bulgu UZAK: birleştirme (komşu düşük yapılar tek gövde) devreye
      // girmesin — bu test ÇOKLU SEÇİMİ ölçer, birleşik gövdeyi değil.
      { x: 4.2, y: 1.4, peak: -900, sigma: 0.25 },
    ], { x: 10.4, y: 5.4 });
    tickLivePanel();
    await flushAutoAnalyze();
    const rows = listRowsOf();
    expect(rows.length).toBeGreaterThan(1);
    rows[0].click();
    const before = els["live-focus-note"].textContent;
    const targetLabel = (before.match(/hedef (\S+)/) || [])[1];
    expect(targetLabel).toBeTruthy();
    // Ctrl: BAŞKA bir gövde satırı seçime eklenir (üye satırı gövdesini seçer;
    // seçim artık TEK değil). Gövde satırı "N · …", üye satırı "N.M · …".
    const other = rows.slice(1).find((row) => /^\d+ · /.test(row.textContent)) || rows[1];
    other.dispatch("click", { target: other, ctrlKey: true });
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
    // AĞAÇ varsayılan KAPALI: birleşik gövdenin üyeleri görünmez; üyeden
    // BAŞKA bir satır seçilebilsin diye gövde açılır.
    const toggle = (filtered[0].children || [])
      .find((child) => child.classList?.contains?.("obj-tree-toggle"));
    if (toggle) toggle.click();
    const filterRows = listRowsOf();
    const target = filterRows[filterRows.length - 1];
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

  it("canlı hat kilit rozetine 'kilitli' yazar (cihaz yönü ölçülmezse ok yok)", async () => {
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    stopLivePanel();
    bindMeterPanel(bindLivePanel);
    points = centreScan([{ x: 10, y: 5, peak: 900, sigma: 0.5 }], { x: 9.6, y: 5 });
    tickLivePanel();
    await flushAutoAnalyze();
    listRowsOf()[0].click();
    // Seçim kilidi KURAR (önceki kilit yokken `lockFrom`): kilit hiç kurulmuyordu.
    expect(els["stage-target-lock"].hidden).toBe(false);
    expect(els["stage-target-lock"].dataset.locked).toBe("1");
    expect(els["stage-target-lock-text"].textContent).toContain("kilitli");
    // Bu akış baş (acc/mag) taşımıyor → ok açısı YOK ve yazı sebebi söyler.
    expect(els["stage-target-lock-arrow"].hidden).toBe(true);
    expect(els["stage-target-lock-text"].textContent).toContain("cihaz yönü ölçülmedi");
  });

  it("12 kanallı satır ivme+pusula taşıyorsa cihaz yönü ÖLÇÜLÜR: satır dereceyi, rozet yön sözcüğünü yazar", async () => {
    const { tickLivePanel, stopLivePanel, bindLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    stopLivePanel();
    // Cihaz satırı musluğu enjekte edilir: panelin GERÇEK yolu (feedDevicePosition).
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
    // HAREKETLİ KİP: cihaz yönü sensör iziyle birlikte eski kuraldan okunur.
    els["btn-live-shot-moving"].click();
    points = centreScan([{ x: 10, y: 5, peak: 900, sigma: 0.5 }], { x: 9.6, y: 5 });
    tickLivePanel();
    await flushAutoAnalyze();
    listRowsOf()[0].click();

    // 12 kanallı GERÇEK sıra: #1–#3 ivme, #7–#9 pusula (baş 53°).
    // 0.4.803: satırdaki pusula üçlüsü cihaz +x'in azimutunu taşır; 53°'lik
    // GÖSTERİM yönü için ψ = −37° → (cosψ, −sinψ) yazılır.
    const psi = ((53 - 90) * Math.PI) / 180;
    const row = [0, 0, 1050, 12, 13, 14, 250 * Math.cos(psi), -250 * Math.sin(psi), 0, 853, 0, 149];
    const names = ["#1", "#2", "#3", "#4", "#5", "#6", "#7", "#8", "#9", "#10", "#11", "#12"];
    for (let i = 0; i < 20; i += 1) sink(names, row);

    // NOKTA EKLENMEZ: nokta imzası birebir aynı kalır. Yüzey yalnız ÖLÇÜLEN BAŞ
    // değiştiği için çizilmeli (`headingDrawKey`, 0.4.793 gecikme kusuru).
    tickLivePanel();

    // Ölçülen 53° baş: kerteriz 33° → hedef cihazın SOLunda, dönüş cümlesi yazılır.
    const guidance = els["live-target-guidance"].textContent;
    expect(guidance).not.toContain("cihaz yönü ölçülmedi");
    expect(guidance).toContain("sola");
    expect(guidance).not.toContain("sağa dön");
    // Rozet: ok açısı ÇİZİLİR (ölçülmüş baş) ve yön sözcüğü yazılır.
    expect(els["stage-target-lock-arrow"].hidden).toBe(false);
    expect(els["stage-target-lock-text"].textContent).not.toContain("cihaz yönü ölçülmedi");
    expect(els["stage-target-lock-text"].textContent).toContain("hedef önde");

    // A/B: cihaz yarım tur döner (baş 53° → 233°) → dönüş cümlesi TERS tarafa döner.
    const back = ((233 - 90) * Math.PI) / 180;
    const turned = [0, 0, 1050, 12, 13, 14, 250 * Math.cos(back), -250 * Math.sin(back), 0, 853, 0, 149];
    // PENCERE SIFIRLANIR (0.4.794): 180°'lik sıçrama halkayı atar, kanıt yalnız
    // yeni yönde birikir. Eski davranışta 60 satır (40 örneklik halka) gerekirdi;
    // 8 satır yetiyor — sıçrama eşiği `HEADING_JUMP_MIN_SAMPLES` = 6.
    for (let i = 0; i < 8; i += 1) sink(names, turned);
    // Nokta listesi DEĞİŞMEDEN yalnız baş döndü: aynı turda tazelenmeli.
    tickLivePanel();
    const after = els["live-target-guidance"].textContent;
    expect(after).not.toContain("cihaz yönü ölçülmedi");
    expect(after).toContain("sağ");
    expect(els["stage-target-lock-text"].textContent).not.toContain("hedef önde");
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
    expect(record.kind).toBe("trace");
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

  it("manyetik iz OLMAYAN satır etiketlenemez (düğmeler pasif, yazma yok)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Güçlü tepe → metal satırı; etiket yalnız düşük alan adayına yazılır.
    points = dipScan([{ x: 1, y: 1, peak: 1600, sigma: 0.35 }]);
    tickLivePanel();
    els["btn-live-analyze"].click();
    const rows = listRowsOf();
    const nonVoid = rows.find((row) => !row.classList.contains("obj-row-void")
      && !row.classList.contains("obj-row-trace"));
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

  it("manyetik iz satırı SINIF/SİMETRİ iddiası yazmaz (yapı doğrulanmadı)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const rowsOf = () => [...els["live-structure-list"].children];
    const rowText = () => rowsOf().map((row) => row.textContent).join(" || ");

    // Simetrik çukur (sigma 0,5 m ≈ 4 hücre): biçim ODA'ya BENZER, ama bağımsız
    // duvar kanıtı yok → çizim "manyetik iz" der, sınıf/simetri yazmaz.
    points = dipScan([{ x: 0, y: 0, peak: -900, sigma: 0.5 }]);
    tickLivePanel();
    els["btn-live-analyze"].click();
    const symmetric = rowText();
    expect(symmetric).toContain("MANYETİK İZ");
    expect(symmetric).not.toContain("ODA");
    expect(symmetric).not.toContain("TÜNEL");

    // Eğimli çukur da aynı kurala tabidir: biçim değişse de yapı iddiası yok.
    const base = dipScan([]);
    const slopedPoints = base.map((point) => {
      const d = Math.hypot(point.x - 0, point.y - 0);
      const t = Math.max(0, Math.min(1, (point.x + 0.7) / 1.4));
      const depth = -900 * (0.15 + 0.85 * t) * Math.exp(-(d * d) / (2 * 0.6 * 0.6));
      return { ...point, magnetic: point.magnetic + depth };
    });
    points = [...slopedPoints, point(2.6, 2.6)];
    tickLivePanel();
    els["btn-live-analyze"].click();
    const sloped = rowText();
    expect(sloped).toContain("MANYETİK İZ");
    expect(sloped).not.toContain("TÜNEL");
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
      // rAF GERÇEK (başsız kuyruk): kamera dönüş uçuşunu kareler ilerletir;
      // rAF da sahteleşince `flushFrames` kuyruğu boşaltamıyor ve dönüş
      // hiç koşmuyordu (ölçüldü: poz 12 birim uzakta kalıyordu).
      useCadenceTimers();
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
      // Tur sınırı gösterim histerezisinden gelir (`TRACK_RETRACT_PASSES`):
      // sabit 8 yazılsaydı pencere 6 → 10 olunca test boşalan turu göremezdi.
      for (let round = 0; round < TRACK_RETRACT_PASSES + 2 && !released; round += 1) {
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
/**
 * CİHAZ → OBJE — PANELİN GERÇEK HATTI (kaynak/grep iddiası DEĞİL).
 *
 * Çağrılan zincir üretimdeki zincirin aynısıdır: `bindLivePanel` ile kurulan
 * panel → oynatma/analiz turu → `deviceTrackNow()` (seam: `readDeviceTrack`) →
 * `analyzeLiveCells` → `analysis.rangeNote` → GERÇEK `#live-range-note`
 * düğümü. Metin panelin kendi düğümünden okunur.
 *
 * Fikstür SENTETİKTİR (saha ölçümü değil, dosya başlığında yazılı): 3-4-5
 * üçgeni kurulur; beklenen 5 m · 53,1° fikstürün tanımından gelir.
 */
describe("oynatma künyesi — panelin gerçek hattı (tek modül)", () => {
  it("kayıt FPS'i ÖLÇÜLEN, oynatma FPS'i GÖSTERİM olarak karta yazılır", async () => {
    const { loadLiveRecording } = await loadPanel();
    recordingFile = {
      path: "C:/kayit/kunye.bin",
      fileName: "kunye.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: syntheticAnomalyRecording(),
      // ÇEKİM ARALIĞI künyesi: 1 029 satır / 600 s = 1,7 kare/sn (ölçülen).
      startedAt: "2026-11-30T10:00:00Z",
      stoppedAt: "2026-11-30T10:10:00Z",
    };
    await loadLiveRecording("C:/kayit/kunye.bin");
    const info = els["live-replay-info"].textContent;
    expect(info).toContain("kayıt 1,7 kare/sn (ölçülen)");
    expect(info).toContain("8,3 kare/sn (gösterim)");
    expect(info).toContain("hücre ");
    expect(info).toContain("nokta");
    // Kare modeli yalnız oynatma planından gelir: kare sayısı yazılır.
    expect(info).toMatch(/kare \d+\/\d+/);
  });

  it("künye yoksa kayıt FPS'i '—' kalır — sayı uydurulmaz", async () => {
    const { loadLiveRecording } = await loadPanel();
    recordingFile = {
      path: "C:/kayit/kunyesiz.bin",
      fileName: "kunyesiz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: syntheticAnomalyRecording(),
    };
    await loadLiveRecording("C:/kayit/kunyesiz.bin");
    const info = els["live-replay-info"].textContent;
    expect(info).toContain("kayıt —");
    expect(info).not.toMatch(/kayıt \d/);
    expect(info).toContain("kare/sn (gösterim)");
  });
});

describe("cihaz → obje canlı panel hattı (sentetik fikstür — saha ölçümü değil)", () => {
  const number = (text) => Number(String(text).replace(",", "."));
  /** Panelin listesindeki ÖLÇÜLEN tarama konumları ("konum x … · y … m"). */
  const parseScans = () => {
    const out = [];
    for (const row of els["live-structure-list"].children) {
      const found = /konum x (-?[\d.,]+) · y (-?[\d.,]+) m/.exec(row.textContent || "");
      if (!found) continue;
      out.push({ x: number(found[1]), y: number(found[2]) });
    }
    return out;
  };
  const bindWithTrack = async (readTrack) => {
    const { stopLivePanel, bindLivePanel } = await loadPanel();
    stopLivePanel();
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
      // Birim kanıtı: panelin kendi seam'i (metre yalnız kanıtla yazılır).
      readRangeUnit: () => "m",
      readDeviceTrack: readTrack,
    });
  };
  /** Oynatmayı başlatır ve listede ÖLÇÜLEN tespit görünene kadar bekler. */
  const replayUntilDetections = async () => {
    const { loadLiveRecording } = await loadPanel();
    recordingFile = {
      path: "C:/kayit/sentetik-yapi.bin",
      fileName: "sentetik-yapi.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: syntheticAnomalyRecording(),
    };
    await loadLiveRecording("C:/kayit/sentetik-yapi.bin");
    els["btn-live-replay-start"].click();
    await vi.waitFor(() => {
      expect(parseScans().length).toBeGreaterThan(0);
    }, { timeout: 3000 });
  };

  it("5 m yürüyüş panelin hattından geçer: 'cihaz → obje: 5 m · 53,1°'", async () => {
    let track = {
      ok: false,
      code: "no-calibration",
      points: [],
      reason: "kalibrasyon yok — fikstür öncesi",
      relative: true,
      evidence: null,
    };
    await bindWithTrack(() => track);
    await replayUntilDetections();

    // Hedefin ÖLÇÜLEN tarama konumu listeden okunur; iz onun (3, 4) m gerisinde
    // bitecek şekilde kurulur → 3-4-5 üçgeni: 5,00 m · 53,1°.
    const scans = parseScans();
    const chosen = scans
      .map((scan) => ({ scan, end: { x: scan.x - 3, y: scan.y - 4 } }))
      .find(({ scan, end }) => {
        const distance = (other) => Math.hypot(other.x - end.x, other.y - end.y);
        return scans.every((other) => distance(other) >= distance(scan) - 1e-9);
      });
    expect(chosen).toBeTruthy();

    // İz, hedefin (3, 4) m gerisinde BİTMELİ. Konum kapısı izi süzdüğü için son
    // nokta ham bitişe eşit değil: bitiş, ölçülen son nokta istenen yere gelene
    // kadar düzeltilir (kapanınca 3-4-5 üçgeni kesinleşir).
    const desired = { x: chosen.scan.x - 3, y: chosen.scan.y - 4 };
    let end = { ...desired };
    for (let i = 0; i < 6; i += 1) {
      track = devicePositionTrack({
        rows: walkRowsEndingAt(end),
        names: SYNTHETIC_NAMES,
        calibration: SYNTHETIC_CALIBRATION,
      });
      if (!track.ok) break;
      const last = track.points[track.points.length - 1];
      const dx = desired.x - last.x;
      const dy = desired.y - last.y;
      if (Math.hypot(dx, dy) < 0.01) break;
      end = { x: end.x + dx, y: end.y + dy };
    }
    // Kapı bu izi GEÇİRİR: noktalar ölçülmüş sayılır.
    expect(track.ok).toBe(true);
    expect(track.points.length).toBeGreaterThan(0);

    // GERÇEK kullanıcı yolu: analiz düğmesi. Satır panelin kendi düğümüne yazılır.
    els["btn-live-analyze"].click();
    const note = els["live-range-note"].textContent;
    expect(note.startsWith("cihaz → obje: ")).toBe(true);
    expect(note).not.toContain("ölçüm yok");
    const found = /cihaz → obje: (-?[\d.,]+) m · (-?[\d.,]+)°/.exec(note);
    expect(found).toBeTruthy();
    expect(Math.abs(number(found[1]) - SYNTHETIC_EXPECTED.distanceM))
      .toBeLessThan(SYNTHETIC_EXPECTED.toleranceShare * SYNTHETIC_EXPECTED.distanceM);
    expect(Math.abs(number(found[2]) - SYNTHETIC_EXPECTED.bearingDeg)).toBeLessThan(1);
    // Kerteriz çerçevesi yazılı: kuzey iddiası yok.
    expect(note).toContain("veri çerçevesi");
  });

  it("aynı hat kalibrasyon yokken 0 nokta + 'kalibrasyon yok' yazar", async () => {
    // Kalibrasyon YOK: `devicePositionTrack` gerçek modülden, sıfır nokta.
    const track = devicePositionTrack({
      rows: walkRowsEndingAt({ x: 5, y: 5 }),
      names: SYNTHETIC_NAMES,
      calibration: null,
    });
    expect(track.ok).toBe(false);
    expect(track.points).toEqual([]);
    await bindWithTrack(() => track);
    const { tickLivePanel } = await loadPanel();
    tickLivePanel();
    flushFrames(1);
    els["btn-live-analyze"].click();
    const note = els["live-range-note"].textContent;
    expect(note).toContain("cihaz → obje: ölçüm yok");
    expect(note).toContain("kalibrasyon yok");
    expect(note).not.toMatch(/\d+ m · \d+°/);
  });

  it("aynı hat kapı reddettiğinde 0 nokta + 'kapı reddetti' yazar", async () => {
    const track = devicePositionTrack({
      rows: rotatingRows(),
      names: SYNTHETIC_NAMES,
      calibration: SYNTHETIC_CALIBRATION,
    });
    expect(track.ok).toBe(false);
    expect(track.points).toEqual([]);
    await bindWithTrack(() => track);
    const { tickLivePanel } = await loadPanel();
    tickLivePanel();
    flushFrames(1);
    els["btn-live-analyze"].click();
    const note = els["live-range-note"].textContent;
    expect(note).toContain("cihaz → obje: ölçüm yok");
    expect(note).toContain("kapı reddetti");
    expect(note).not.toMatch(/\d+ m · \d+°/);
  });
});

/**
 * SAHA AYARI PANELİ — UÇTAN UCA (0.4.806).
 *
 * İzole birim modülü DEĞİL: uygulamanın normal açılışı `bindLivePanel` +
 * `tickLivePanel` ile kurulur (appMode'un çağırdığı yol), sentetik kamera/iz
 * akışı panelin kendi tüketicisine verilir, obje listedeki satıra basılarak
 * KİLİTLENİR ve cihaz izi değiştirilerek mesafe değiştirilir. Okunan düğümler
 * panelin GERÇEK DOM yuvalarıdır (#live-proximity-*).
 *
 * Ölçülen iddialar: canlı mesafe sayı+birimle yazılır; bant ve bip ms/Hz
 * mesafeyle DEĞİŞİR; oturum sayaçları (tur, en yakın/en uzak, anons) artar;
 * "ölçümü sıfırla" sayaçları temizler; kalibrasyon yokken SAYI YAZILMAZ.
 */
describe("saha ayarı paneli — kilitli obje + değişen cihaz konumu (uçtan uca)", () => {
  const num = (text) => Number(String(text).replace(",", "."));
  /** 20 × 10 m çerçevede tek anomali: ölçülen tespit üretir. */
  const scanWithTarget = () => {
    const out = [];
    for (let y = 2; y <= 8 + 1e-9; y += 0.25) {
      for (let x = 7; x <= 13 + 1e-9; x += 0.25) {
        const d = Math.hypot(x - 10, y - 5);
        out.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
      }
    }
    return out;
  };
  /** Hedefin TARAMA konumu (satırdaki "konum x … · y … m"). */
  const targetScan = () => {
    const text = els["live-structure-list"].children[0]?.textContent || "";
    const found = /konum x (-?[\d.,]+) · y (-?[\d.,]+) m/.exec(text);
    expect(found, `hedef satırı konum taşımalı: ${text}`).toBeTruthy();
    return { x: num(found[1]), y: num(found[2]) };
  };
  /** İzi istenen noktada BİTİREN ölçülmüş cihaz izi (konum kapısından geçer). */
  const trackEndingAt = (desired) => {
    let end = { ...desired };
    let track = null;
    for (let i = 0; i < 6; i += 1) {
      track = devicePositionTrack({
        rows: walkRowsEndingAt(end),
        names: SYNTHETIC_NAMES,
        calibration: SYNTHETIC_CALIBRATION,
      });
      if (!track.ok) break;
      const last = track.points[track.points.length - 1];
      const dx = desired.x - last.x;
      const dy = desired.y - last.y;
      if (Math.hypot(dx, dy) < 0.01) break;
      end = { x: end.x + dx, y: end.y + dy };
    }
    expect(track?.ok, "sentetik iz ölçülmüş sayılmalı").toBe(true);
    return track;
  };
  let track = null;
  /** Dışa aktarımın yazdığı dosyalar (yazma seamı — başsız test). */
  const written = [];
  const writeFile = async (text, name) => {
    written.push({ text, name });
    return `C:/tmp/${name}`;
  };
  const bindWithTrack = async (readTrack) => {
    const { stopLivePanel, bindLivePanel } = await loadPanel();
    stopLivePanel();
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
      readRangeUnit: () => "m",
      readDeviceTrack: readTrack,
      writeFile,
    });
  };
  /** Panel turu + obje listesinin doğması + satıra basıp KİLİT kurma. */
  const lockTarget = async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = scanWithTarget();
    tickLivePanel();
    flushFrames(3);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const row = els["live-structure-list"].children[0];
    expect(row, "analiz tespit üretmeli").toBeTruthy();
    row.click();
    expect(els["stage-target-lock"].dataset.locked).toBe("1");
    return targetScan();
  };
  const measure = () => els["live-proximity-measure"].textContent;
  const session = () => els["live-proximity-session"].textContent;
  const parseLive = () => {
    const found = /canlı (-?[\d.,]+) (m|birim) · bip (\d+) ms · (\d+) Hz · bant (üzerinde|yakın|uzak)/.exec(measure());
    expect(found, `canlı satır okunmalı: ${measure()}`).toBeTruthy();
    return {
      distance: num(found[1]),
      unit: found[2],
      intervalMs: Number(found[3]),
      freqHz: Number(found[4]),
      band: found[5],
    };
  };

  it("kilitli obje + yakın/uzak cihaz: sayı, bant ve bip mesafeyle değişir", async () => {
    track = null;
    await bindWithTrack(() => track);
    const target = await lockTarget();
    const { tickLiveProximity } = await loadPanel();

    // 3 m uzakta: ölçüm satırı sayı + birim + eşiklerle yazılır.
    track = trackEndingAt({ x: target.x - 3, y: target.y });
    tickLiveProximity();
    const far = parseLive();
    expect(far.unit).toBe("m");
    expect(Math.abs(far.distance - 3)).toBeLessThan(0.35);
    expect(far.band).toBe("yakın");
    // Eşikler YÜRÜRLÜKTEKİ sabitlerden yazılır (ikinci tablo yok).
    expect(measure()).toContain("eşik 0,4 m anons · 0,9 m çıkış · 8 m en yavaş");

    // 0,3 m'ye yaklaş: mesafe düşer, bip SIKLAŞIR ve TİZLEŞİR, bant "üzerinde".
    track = trackEndingAt({ x: target.x - 0.3, y: target.y });
    tickLiveProximity();
    const near = parseLive();
    expect(near.distance).toBeLessThan(far.distance);
    expect(near.band).toBe("üzerinde");
    expect(near.intervalMs).toBeLessThan(far.intervalMs);
    expect(near.freqHz).toBeGreaterThan(far.freqHz);
    expect(measure()).toContain("üzerinde");

    // OTURUM SAYAÇLARI: tur arttı, en yakın/en uzak yazıldı, anons sayıldı.
    const summary = session();
    expect(summary).toContain("tur");
    expect(summary).toContain("en yakın");
    expect(summary).toContain("en uzak");
    expect(num(/en yakın (-?[\d.,]+) m/.exec(summary)[1])).toBeLessThan(1);
    expect(num(/en uzak (-?[\d.,]+) m/.exec(summary)[1])).toBeGreaterThan(2);
    expect(summary).toContain("anons 1 kez");

    // UZAKLAŞ (9 m — 8 m eşiğinin ötesi): bip seyrekleşir, bant "uzak",
    // anons tekrarı YOK.
    track = trackEndingAt({ x: target.x - 9, y: target.y });
    tickLiveProximity();
    const away = parseLive();
    expect(away.distance, `9 m'lik iz beklenir: ${measure()}`).toBeGreaterThan(8);
    expect(away.band).toBe("uzak");
    expect(away.intervalMs).toBeGreaterThan(near.intervalMs);
    expect(away.freqHz).toBeLessThan(near.freqHz);
    expect(session()).toContain("anons 1 kez");
    expect(num(/en uzak (-?[\d.,]+) m/.exec(session())[1])).toBeGreaterThan(8);

    // SIFIRLA: oturum sayaçları temizlenir (canlı satır kalır).
    els["btn-live-proximity-reset"].click();
    expect(session()).toContain("oturum ölçümü yok");
    expect(measure()).toContain("eşik 0,4 m anons");
  });

  it("kalibrasyon yokken SAYI YAZILMAZ (uydurma metre yok)", async () => {
    // Kalibrasyonsuz iz: gerçek modül sıfır nokta + sebep döndürür.
    track = devicePositionTrack({
      rows: walkRowsEndingAt({ x: 5, y: 5 }),
      names: SYNTHETIC_NAMES,
      calibration: null,
    });
    expect(track.ok).toBe(false);
    await bindWithTrack(() => track);
    await lockTarget();
    const { tickLiveProximity } = await loadPanel();
    tickLiveProximity();
    expect(measure()).toContain("canlı ölçüm yok");
    expect(measure()).not.toMatch(/canlı -?\d/);
    expect(measure()).toContain("eşik 0,4 m anons");
    expect(session()).toContain("oturum ölçümü yok");
  });

  it("CSV/JSON dışa aktarımı yakalama etiketini (zaman · obje · cihaz) taşır", async () => {
    track = null;
    written.length = 0;
    await bindWithTrack(() => track);
    await lockTarget();
    // Satırın kendisi etiketi taşır (dışa aktarımın kaynağı bu satır).
    expect(els["live-structure-list"].children[0].textContent).toContain("yakalandı ");

    els["btn-live-capture-csv"].click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Butona birden çok dinleyici bağlı olabilir (test DOM'u testler arası
    // yaşar); ÖNEMLİ olan YAZILAN dosyanın içeriği.
    const csvWrites = written.filter((item) => item.name.endsWith(".csv"));
    expect(csvWrites.length).toBeGreaterThanOrEqual(1);
    expect(csvWrites[0].name).toMatch(/^votex-yakalanan-\d{8}-\d{4}\.csv$/);
    const lines = csvWrites.at(-1).text.trimEnd().split("\r\n");
    // Başlık + her yakalanan obje bir satır (panelde kaç tespit varsa o kadar).
    const rowsWritten = lines.length - 1;
    expect(rowsWritten).toBeGreaterThanOrEqual(1);
    expect(lines[0]).toContain("yakalandı");
    expect(lines[0]).toContain("obje x");
    expect(lines[0]).toContain("cihaz x");
    for (const line of lines.slice(1)) {
      expect(line).toContain("yakalandı ");
      expect(line).toContain(";m;");
    }
    expect(els["live-capture-note"].textContent).toContain(`${rowsWritten} yakalanan obje yazıldı (CSV)`);

    els["btn-live-capture-json"].click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const jsonWrites = written.filter((item) => item.name.endsWith(".json"));
    expect(jsonWrites.length).toBeGreaterThanOrEqual(1);
    const json = JSON.parse(jsonWrites.at(-1).text);
    expect(json.kind).toBe("votex-yakalanan");
    // CSV ile AYNI küme: iki dosya ayrı liste üretmez.
    expect(json.count).toBe(rowsWritten);
    for (const capture of json.captures) {
      expect(capture.atMs).toBeGreaterThan(0);
      expect(capture.scanX).toBeGreaterThan(0);
      expect(capture.label).toContain("yakalandı ");
    }
    expect(els["live-capture-note"].textContent).toContain("(JSON)");
  });

  it("yakalanan obje yokken CSV/JSON dosyası İSTENMEZ", async () => {
    track = null;
    written.length = 0;
    await bindWithTrack(() => track);
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [];
    tickLivePanel();
    els["btn-live-capture-csv"].click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    els["btn-live-capture-json"].click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(written).toHaveLength(0);
    expect(els["live-capture-note"].textContent).toContain("yakalanan obje yok");
  });

  it("kilit yokken canlı satır sayı yazmaz", async () => {
    track = null;
    await bindWithTrack(() => track);
    const { tickLivePanel, tickLiveProximity } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = [];
    tickLivePanel();
    tickLiveProximity();
    expect(measure()).toContain("canlı ölçüm yok");
    expect(measure()).not.toMatch(/canlı -?\d/);
  });
});

/**
 * KISAYOL → GERÇEK AKIŞ (R · Space · F · Ctrl+S).
 *
 * `recordingShortcuts.test.js` tuşun DOĞRU düğmeye bastığını kilitler; bu bölüm
 * zincirin devamını ÜRETİM kodunda ölçer: gerçek `keydown` → paylaşılan deste /
 * panel düğmesi → panelin kendi işleyicisi → gerçek kayıt/oynatma/ad/kare
 * fonksiyonu → ekrana yazılan sonuç cümlesi. Node'da köprü/cihaz yoktur; bu
 * yüzden ortamın DÜRÜST cevabı beklenir (uydurma "başladı" yazılmaz).
 */
describe("kısayol → gerçek akış (R · Space · F · Ctrl+S)", () => {
  const recordingBase64 = () => recording([
    [0, 3, 4, 0, 0, 0],
    [1, 3, 4, 0, 5, 0],
    [2, 3, 4, 0, 0, 5],
    [3, 3, 4, 0, 5, 5],
  ]);

  beforeEach(async () => {
    resetRecordingDeckForTests();
    resetRecordingShortcutsForTests();
    globalThis.document.body.dataset.module = "live";
    await loadPanel();
    // Deste bağlanır: ad/kare düğmeleri + TEK klavye seti (üretimde rail yapar).
    syncRecordingDeck({
      opened: { path: "C:\kayit\cihaz.bin", name: "kuzey tünel", fileName: "cihaz.bin" },
    });
    bindRecordingDeck();
  });

  it("R, kaydı başlat düğmesinin GERÇEK işleyicisini çalıştırır (köprü yolu)", async () => {
    // Cihaz/köprü yokken panel düğmeyi kapalı tutar; tuşun DÜĞMEYE gittiğini
    // ölçmek için düğme açılır (üretimde köprü bağlıyken zaten açıktır).
    els["btn-live-record-start"].disabled = false;
    const event = pressKey("r");
    await vi.waitFor(() => {
      expect(els["live-record-note"].textContent).toContain("kaydı başlat");
      expect(els["live-record-note"].textContent).toContain("köprü adresi yok");
    });
    // Tuş tüketildi: tarayıcı varsayılanı (kaydırma/kısayol) çalışmaz.
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("Space gerçek oynatmayı başlatır, ikinci basışta durdurur", async () => {
    recordingFile = {
      fileName: "cihaz.bin",
      bytes: 4096,
      totalBytes: 4096,
      truncated: false,
      base64: recordingBase64(),
    };
    const { loadLiveRecording } = await loadPanel();
    await loadLiveRecording("C:/kayit/cihaz.bin");
    expect(els["btn-live-replay-start"].disabled).toBe(false);

    pressKey(" ");
    expect(els["live-stream-status"].textContent).toContain("oynatma: 1/4 nokta");
    expect(els["btn-live-replay-stop"].disabled).toBe(false);

    pressKey(" ");
    expect(els["btn-live-replay-stop"].disabled).toBe(true);
  });

  it("F, kareyi kaydın ADINDAN türetilen dosya adıyla kaydeder", async () => {
    // Kare yakalama taklit edilir (gerçek WebGL yok); ad/kaydetme yolu ÜRETİM.
    state.renderer.domElement = { toDataURL: () => "data:image/png;base64,iVBORw0KGgo=" };
    pressKey("f");
    // Tam pakette paralel yük altında kare kaydı 1 s'yi aşabiliyor (ölçüldü:
    // boş not). Bekleme uzatıldı; iddialar aynı.
    await vi.waitFor(
      () => {
        expect(els["screen-frame-note"].textContent).toContain("kare indirildi");
        expect(els["screen-frame-note"].textContent).toContain("kuzey");
        expect(els["screen-frame-note"].textContent).toContain("-3b-kare.png");
      },
      { timeout: 8000, interval: 50 },
    );
  });

  it("Ctrl+S adı gerçek yazma yolundan geçirir; odak metin alanındayken durur", async () => {
    // Hedef/kayıt adı üretim `syncRecordingDeck`ten gelir (ikinci kural yok).
    expect(els["recording-name"].value).toBe("kuzey tünel");
    expect(els["recording-name"].disabled).toBe(false);

    const event = pressKey("s", { ctrlKey: true });
    await vi.waitFor(() => {
      expect(els["recording-name-note"].textContent)
        .toBe("ad yalnız masaüstü uygulamasında diske yazılır (oturumluk)");
    });
    expect(event.preventDefault).toHaveBeenCalled();

    // Odak inputtayken aynı tuş hiçbir şeye dokunmaz, preventDefault etmez.
    const before = els["recording-name-note"].textContent;
    const inField = pressKey("s", { ctrlKey: true, target: { tagName: "INPUT" } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(inField.preventDefault).not.toHaveBeenCalled();
    expect(els["recording-name-note"].textContent).toBe(before);
  });
});

// GÖRÜNÜR SATIR SINIRI — DAVRANIŞ: gerçek panel, gerçek analiz, gerçek DOM.
// Sınır "metinde gizli" demekle kalmaz: panel 40'tan fazla satır ÜRETMEZ.
describe("CANLI liste — görünür satır sınırı (davranış)", () => {
  // Ayrı 3×3 düşük yamalar: yama arası 2 hücre yüksek boşluk (birleşme eşiği
  // 1 hücre) → her yama kendi tespiti olur. Sütun × satır = yama sayısı.
  const patchScan = (columns, rows) => {
    const PITCH = 5;
    const out = [];
    for (let gx = 0; gx < columns * PITCH; gx += 1) {
      for (let gy = 0; gy < rows * PITCH; gy += 1) {
        const patch = gx % PITCH >= 1 && gx % PITCH <= 3 && gy % PITCH >= 1 && gy % PITCH <= 3;
        const base = 400 + ((gx * 37 + gy * 53) % 200);
        out.push(point(gx * 0.5, gy * 0.5, patch ? 40 : base));
      }
    }
    return out;
  };

  // Sınırın TAM kırılma noktası için sentetik analiz: tespit sayısı motorun
  // eşiklerine bırakılırsa 40/41'i tutturmak şansa kalır. Satırlar yine panelin
  // GERÇEK üretim yolundan geçer (`__votexTestSetAnalysis` → `rebuildLiveRows`
  // + `renderAnalysis`); üretimde bu kapı kurulmaz.
  const syntheticAnalysis = (count) => ({
    detections: Array.from({ length: count }, (_, i) => ({
      type: "metal",
      x: i * 0.5,
      z: 0,
      widthM: 0.5,
      lengthM: 0.5,
      area: 0.25,
      confidence: 0.5,
      zScore: 1,
      magnetic: 100,
    })),
    bodies: [],
    rows: [],
    total: 0,
    hidden: 0,
    text: "",
    frame: { widthM: 30, lengthM: 30 },
    gridRes: 64,
    cells: count,
    parameters: {},
    sensitivity: 50,
    depthUnit: "birim",
  });

  it("45 tespitli canlı analizde liste TAM 40 satır üretir; kalan satırlar DOM'a hiç girmez", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = patchScan(9, 5);
    tickLivePanel();
    flushFrames(2);
    els["btn-live-analyze"].click();
    const diag = globalThis.__votexSurfaceDiag();
    // Girdi gerçekten sınırın üstünde: 45 yamadan 45+ tespit doğdu.
    expect(diag.detections).toBeGreaterThanOrEqual(45);
    expect(diag.total).toBeGreaterThan(40);
    // Panelin ÜRETTİĞİ satır: tam 40. Kalanı hiç üretilmedi.
    expect(diag.rows).toBe(40);
    expect(diag.hidden).toBe(diag.total - 40);
    expect(diag.hidden).toBeGreaterThanOrEqual(5);
    // Doğrulanmış yapı yok → birleşik gövde de yok: 40 satırın hepsi yaprak,
    // ağaç düğümü DOM'a girmez.
    const collapsed = [...els["live-structure-list"].children];
    expect(collapsed.length).toBe(40);
    // Her gövdeyi aç: liste TAM 40 satıra çıkar, 41. satır yok.
    const toggleOf = (item) => (item.children || [])
      .find((child) => child.classList?.contains?.("obj-tree-toggle"));
    for (let guard = 0; guard < 60; guard += 1) {
      const closed = [...els["live-structure-list"].children]
        .map(toggleOf)
        .find((btn) => btn && btn.attrs?.["aria-expanded"] === "false");
      if (!closed) break;
      closed.click();
    }
    const items = [...els["live-structure-list"].children];
    expect(items.length).toBe(40);
    expect(items[40]).toBeUndefined();
    // Alt bilgi gizlenen sayıyı doğru verir (toplam = üretilen + gizlenen).
    const sub = els["live-detections-sub"].textContent;
    expect(sub).toContain(`${diag.total} satır`);
    expect(sub).toContain(`${diag.hidden} satır gizli`);
    expect(sub).toContain(`${diag.total} satırın ${diag.hidden}'i`);
  });

  // GERÇEK MOTOR: 40/41 sınırı SENTETİK analizle değil, `analyzeLiveCells`in
  // kendisiyle. Noktalar panelin ÜRETİM okuma seam'inden girer
  // (`__votexTestFeedPoints` → `panel.readPoints`); tespiti, satırı ve sınırı
  // üretim kodu üretir (🔎 düğmesi → `runLiveAnalysis` → `analyzeLiveCells`).
  // Her yama 3 hücrelik yatay şerit: ölçülen oran 1 yama = 1 tespit
  // (3×3 yamada bir yama 3 tespit doğuruyordu, 40/41 tutturulamıyordu).
  const patchPointsN = (count) => {
    const PITCH = 5;
    const cols = 9;
    const rows = Math.ceil(count / cols);
    const out = [];
    for (let gx = 0; gx < cols * PITCH; gx += 1) {
      for (let gy = 0; gy < rows * PITCH; gy += 1) {
        const index = Math.floor(gy / PITCH) * cols + Math.floor(gx / PITCH);
        const mark = index < count && gx % PITCH >= 1 && gx % PITCH <= 3 && gy % PITCH === 1;
        const base = 400 + ((gx * 37 + gy * 53) % 200);
        out.push(point(gx * 0.5, gy * 0.5, mark ? 40 : base));
      }
    }
    return out;
  };

  /** Gerçek motor turu: noktalar seam'e, çizim turu, 🔎 tıklaması. */
  const realEnginePass = async (count) => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    globalThis.__votexTestFeedPoints(patchPointsN(count));
    tickLivePanel();
    flushFrames(2);
    els["btn-live-analyze"].click();
    return globalThis.__votexSurfaceDiag();
  };

  it("GERÇEK motor: 40 yama → tam 40 tespit · 40 satır · gizli 0 · çubuk kapalı", async () => {
    const diag = await realEnginePass(40);
    expect(diag.detections).toBe(40);
    expect(diag.rows).toBe(40);
    expect(diag.total).toBe(40);
    expect(diag.hidden).toBe(0);
    expect(els["live-structure-list"].children.length).toBe(40);
    expect(els["live-row-limit-bar"].hidden).toBe(true);
    expect(els["live-detections-sub"].textContent).not.toContain("gizli");
  });

  it("GERÇEK motor: 41 yama → 41 tespit · 40 satır · 1 gizli · çubuk görünür", async () => {
    const diag = await realEnginePass(41);
    expect(diag.detections).toBe(41);
    expect(diag.rows).toBe(40);
    expect(diag.total).toBe(41);
    expect(diag.hidden).toBe(1);
    expect(els["live-structure-list"].children.length).toBe(40);
    expect(els["live-row-limit-bar"].hidden).toBe(false);
    expect(els["btn-live-show-all"].textContent).toContain("1 gizli");
    expect(els["live-detections-sub"].textContent).toContain("41 satırın 1'i");
  });

  it("sınırın altı: 40 tespit → 40 satır, gizli yok, alt bilgi 'gizli' demez", async () => {
    globalThis.document.body.dataset.module = "live";
    const diag = globalThis.__votexTestSetAnalysis(syntheticAnalysis(40));
    expect(diag.rows).toBe(40);
    expect(diag.total).toBe(40);
    expect(diag.hidden).toBe(0);
    expect(els["live-structure-list"].children.length).toBe(40);
    expect(els["live-detections-sub"].textContent).not.toContain("gizli");
  });

  it("sınırın bir üstü: 41 tespit → 40 satır, 1 gizli, alt bilgi 41'in 1'i der", async () => {
    globalThis.document.body.dataset.module = "live";
    const diag = globalThis.__votexTestSetAnalysis(syntheticAnalysis(41));
    expect(diag.rows).toBe(40);
    expect(diag.total).toBe(41);
    expect(diag.hidden).toBe(1);
    expect(els["live-structure-list"].children.length).toBe(40);
    const sub = els["live-detections-sub"].textContent;
    expect(sub).toContain("1 satır gizli");
    expect(sub).toContain("41 satırın 1'i");
  });

  it("'Tümünü göster' gizli satırları listeye katar ve SEÇİLEBİLİR yapar", async () => {
    globalThis.document.body.dataset.module = "live";
    const limited = globalThis.__votexTestSetAnalysis(syntheticAnalysis(45));
    expect(limited.rows).toBe(40);
    expect(limited.hidden).toBe(5);
    // Çubuk görünür ve gizlenen sayıyı söyler (sessiz kırpma yok).
    expect(els["live-row-limit-bar"].hidden).toBe(false);
    expect(els["btn-live-show-all"].textContent).toContain("5 gizli");
    expect(els["live-structure-list"].children.length).toBe(40);

    // Tümünü göster: 45 satırın HEPSİ DOM'a girer.
    els["btn-live-show-all"].click();
    const all = globalThis.__votexSurfaceDiag();
    expect(all.rows).toBe(45);
    expect(all.hidden).toBe(0);
    expect(els["live-structure-list"].children.length).toBe(45);
    expect(els["btn-live-show-all"].textContent).toContain("İlk 40 satırı göster");

    // Sınırlı listeye dönüş: 40 satır + gizli sayı geri gelir.
    els["btn-live-show-all"].click();
    expect(globalThis.__votexSurfaceDiag().rows).toBe(40);
    expect(globalThis.__votexSurfaceDiag().hidden).toBe(5);
    expect(els["live-structure-list"].children.length).toBe(40);

    // Yeniden tümü: son satır (sınırlıyken DOM'a hiç girmeyen 45. satır) seçilir.
    els["btn-live-show-all"].click();
    const last = els["live-structure-list"].children[44];
    expect(last).toBeTruthy();
    last.click();
    const selected = globalThis.__votexSurfaceDiag().selected;
    expect(selected).toEqual([44]);
  });

  it("sınır yokken (≤40) çubuk gizli kalır", async () => {
    globalThis.document.body.dataset.module = "live";
    globalThis.__votexTestSetAnalysis(syntheticAnalysis(40));
    expect(els["live-row-limit-bar"].hidden).toBe(true);
    expect(els["btn-live-show-all"].hidden).toBe(true);
  });
});


// AĞAÇ: birleşik gövde varsayılan KAPALI; düğme üyeleri açar/kapatır.
describe("CANLI liste — birleşik obje ağacı", () => {
  const analysisWithBody = (members) => ({
    detections: members.map((index) => ({
      type: "void",
      x: index * 0.5,
      z: 0,
      widthM: 0.5,
      lengthM: 0.5,
      area: 0.25,
      confidence: 0.6,
      zScore: 2,
      magnetic: 80,
    })),
    bodies: [{
      type: "void", x: 0, z: 0, widthM: 1.5, lengthM: 0.5, area: 0.75,
      members, memberCount: members.length, confidence: 0.6, zScore: 2,
    }],
    rows: [], total: 0, hidden: 0, text: "",
    frame: { widthM: 10, lengthM: 10 }, gridRes: 8, cells: members.length,
    parameters: {}, sensitivity: 50, depthUnit: "birim",
  });

  it("varsayılan kapalı: yalnız gövde satırı; düğme üyeleri açar, tekrar kapatır", async () => {
    globalThis.document.body.dataset.module = "live";
    const diag = globalThis.__votexTestSetAnalysis(analysisWithBody([0, 1]));
    expect(diag.rows).toBe(3);
    const list = els["live-structure-list"];
    const toggleOf = (item) => (item.children || [])
      .find((child) => child.classList?.contains?.("obj-tree-toggle"));
    expect(list.children.length).toBe(1);
    const closed = toggleOf(list.children[0]);
    expect(closed).toBeTruthy();
    expect(closed.attrs["aria-expanded"]).toBe("false");
    closed.click();
    expect(list.children.length).toBe(3);
    expect(list.children[1].textContent).toContain("1.1");
    const open = toggleOf(list.children[0]);
    expect(open.attrs["aria-expanded"]).toBe("true");
    open.click();
    expect(list.children.length).toBe(1);
  });
});
