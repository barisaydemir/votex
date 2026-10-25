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
  rememberLivePlanAzimuth,
} from "../../app/uiMemory.js";
import { deviceSession } from "../../device/deviceSession.js";
import { LIVE_SURFACE_NAME, clearLiveScene, liveSceneGroup, liveStructuresGroup } from "../liveScene.js";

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
  "btn-live-analyze",
  "live-auto-analyze",
  "live-replay-speed",
  "btn-live-angle-top",
  "btn-live-angle-oblique",
  "btn-live-angle-side",
  "live-analysis-note",
  "live-structure-list",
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
  "stage-depth-readout",
  "placeholder",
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
/** 12 kanallı satır: #2/#3 konum (cm), #4–#6 manyetik (hazır profil sırası). */
const csvRow = (t, xCm, yCm) => [t, xCm, yCm, 10, 20, 30, -100, -120, -80, -900, 0, 100 + t];

let points = [];
const readPoints = () => points;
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
  points = [];
  recordingFile = null;
  savedRoles = {};
  libraryFile = defaultLibrary();
  openedFolders = 0;
  openFolderError = null;
  requestedPaths = [];
  const { bindLivePanel } = await loadPanel();
  bindLivePanel({ readPoints, readRecording, readLibrary, openFolder, readSavedRoles });
});

afterEach(async () => {
  const { stopLivePanel } = await loadPanel();
  stopLivePanel();
  deviceSession.reset();
  clearLiveScene(state.scene);
  clearHybridStage();
  restoreDomStubs();
  vi.useRealTimers();
});

describe("CANLI 3D paneli", () => {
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
    expect(els["live-frame-note"].textContent).toBe(
      "Çerçeve 5.1 × 5.1 m · cihazdan (ölçülen 5.0 × 5.0 m)",
    );
    expect(liveSceneGroup(state.scene).userData.liveFrame).toEqual({ widthM: 5.1, lengthM: 5.1 });
    expect(readUiMemory().hybridFrame).toEqual({ widthM: 20, lengthM: 10 });
    expect(els["live-mode-note"].textContent).toContain("cihaz akışı sahneye yazılır");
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
    const group = liveStructuresGroup(state.scene);
    expect(group).not.toBeNull();
    expect(group.children.length).toBe(rows.length);
    // Satır metni HİBRİT listesiyle aynı sözcüklerden gelir (tür · ölçü · derinlik).
    expect(rows[0].textContent).toContain("m");
    expect(rows[0].textContent).toContain("·");

    // Yeni veri gelince eski sonuç sessizce yapışmaz: satır yeniden analiz ister.
    points = [...scan, point(4, 4, 140)];
    tickLivePanel();
    expect(els["live-analysis-note"].textContent).toContain("veri değişti");

    // 🧹 Sahneyi temizle: gövdeler ve liste birlikte gider.
    els["btn-live-clear"].click();
    expect(liveStructuresGroup(state.scene)).toBeNull();
    expect(els["live-structure-list"].children.length).toBe(0);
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
    const depths = rows.map((row) => {
      const m = /([\d.]+) m derinlik/.exec(row.textContent);
      return m ? Number(m[1]) : null;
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
    expect(els["stage-focus-caption"].textContent).toContain(`${min.toFixed(1)} m`);
    expect(els["stage-focus-caption"].textContent).toContain(`${max.toFixed(1)} m`);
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

  it("kayıt yüklenir, oynatma noktaları kare kare akar ve mod canlıya döner", async () => {
    const { tickLivePanel, loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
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

  it("sabit yön bu haritada tutturamazsa kadraj satırı SEBEBİ ölçülen dolulukla yazar", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Kayıtlı sabit yön: uzun eksene bakış. 40 × 8 m'lik ince kayıtta bu yön
    // dikey doluluğu hedefin altında bırakır (ölçüldü: %25 < %75).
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
    // Sebep ÖLÇÜLEN sayıyla yazılır: "neden döndü" sorusu ekranda cevaplanır.
    expect(line).toMatch(/harita yönü değişti \(dikey %\d+ < hedef %75\)/);
    // Uygunsuz tek bir harita operatörün tercihini SİLMEZ (depo aynı kalır).
    expect(readUiMemory().livePlanAzimuth).toEqual({ x: 0, z: 1 });
    // 🎯 operatörün yönüyle kurar: satır artık eski sebebi yazmaz.
    els["btn-live-refit"].click();
    expect(els["live-frame-note"].textContent).not.toContain("harita yönü değişti");
  });

  it("hedef doluluk bu tuvalde tutmuyorsa kadraj satırı en dolu ölçümü yazar", async () => {
    const { loadLiveRecording } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // İnce tuval (0,43): 75% dikey doluluk HİÇBİR yönde tutmaz — bant kalır,
    // satır sebebi ve ölçülen en dolu değeri yazar (sessiz kalmaz).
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
    expect(line).toMatch(/hedef %75 altı \(dikey %\d+\)/);
    // 🎯 operatörün yönüyle kuruldu: bu sebep artık geçerli değil.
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
    expect(els["live-frame-note"].textContent).toBe(
      "Çerçeve 1.1 × 1.1 m · cihazdan (ölçülen 1.0 × 1.0 m)",
    );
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

    // Düğmeye BASMADAN analiz koştu (anahtar varsayılan açık).
    const note = () => els["live-analysis-note"].textContent;
    expect(note()).toContain("analiz:");
    expect(els["live-structure-list"].children.length).toBeGreaterThan(0);

    vi.useFakeTimers();
    // Yeni hücre + 700 ms dolmadı: satır tazelemenin BEKLEDİĞİNİ söyler.
    points = [...points, point(3.6, 3.6, 130), point(-3.6, -3.4, 128)];
    tickLivePanel();
    expect(note()).toContain("eş zamanlı tazeleniyor");

    // Aralık doldu ve veri yine büyüdü → tazelendi (satır \"yeniden analiz
    // edin\" demez: sonuç artık ekrandaki hücrelerle aynı).
    vi.advanceTimersByTime(800);
    points = [...points, point(3.7, 3.5, 132), point(-3.7, -3.5, 126)];
    tickLivePanel();
    expect(note()).not.toContain("veri değişti");
    expect(note()).toContain("analiz:");
    vi.useRealTimers();
  });

  it("eş zamanlı analiz seçim açıkken ERTELENİR (seçim ve kamera korunur)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    points = dipScan([{ x: 1, y: 1, peak: 900, sigma: 0.5 }]);
    tickLivePanel();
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

  it("boşluk tespiti listede MAVİ satır olarak işaretlenir (gövde paletiyle aynı)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    // Obje ölçeğinin ALTINDA kalan güçlü negatif çukur → motor sınıfı `void`.
    // Sınıf artık hücre SAYISINDAN değil ÖLÇÜLEN AÇIKLIKTAN okunuyor
    // (`structureTiers.OBJECT_SCALE_MIN_M`): sigma 0,15 · canlı pencere 6,1 m ·
    // hücre 0,25 m (ölçüldü) 0,51 × 0,51 m'lik bir oyuk demek — o obje ölçeğinde,
    // yani ODA. Boşluk fikstürü ölçeğin altında kalmalı: sigma 0,08 → 1 hücre
    // (0,25 m), onaylı `void`.
    points = dipScan([{ x: -1.2, y: -1.2, peak: -800, sigma: 0.08 }]);
    tickLivePanel();
    const rows = els["live-structure-list"].children;
    const voidRows = rows.filter((row) => row.classList.contains("obj-row-void"));
    expect(voidRows.length).toBeGreaterThan(0);
    // Boşluk satırı kendi sözcüğünü taşır (HİBRİT listesiyle aynı kaynak).
    const voidRow = voidRows[0];
    expect(voidRow.textContent.toUpperCase()).toContain("BOŞLUK");
    // Diğer satırlar mavi işaret almaz.
    expect(rows.filter((row) => !voidRows.includes(row)).every((row) => !row.classList.contains("obj-row-void"))).toBe(true);
  });

  it("listede ÖLÇÜLEN simetri yazılır (liste sayıyı motordan alır, uydurmaz)", async () => {
    const { tickLivePanel } = await loadPanel();
    globalThis.document.body.dataset.module = "live";
    const rowsOf = () => [...els["live-structure-list"].children];
    const rowText = () => rowsOf().map((row) => row.textContent).join(" || ");

    // Simetrik çukur (sigma 0,5 m ≈ 4 hücre): simetri yüksek → ODA.
    points = dipScan([{ x: 0, y: 0, peak: -900, sigma: 0.5 }]);
    tickLivePanel();
    // Eş zamanlı tazeleme 700 ms'de bir koşar: veri değişince analiz ELLE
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

});
