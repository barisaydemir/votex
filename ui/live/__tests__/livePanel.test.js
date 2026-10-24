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
import { readUiMemory, rememberHybridFrame, rememberLivePlanAzimuth } from "../../app/uiMemory.js";
import { deviceSession } from "../../device/deviceSession.js";
import { LIVE_SURFACE_NAME, clearLiveScene, liveSceneGroup } from "../liveScene.js";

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
    value: "",
    children: [],
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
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
});
