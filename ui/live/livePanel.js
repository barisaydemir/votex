/**
 * livePanel.js — ⚡ CANLI 3D sekmesi: cihaz akışını 3B'de gösterir, kaydeder ve
 * tekrar oynatır.
 *
 * İş bölümü (bilinçli):
 *   HİBRİT   — analiz yeri: ızgara, derinlik, yapı tespiti, obje listesi.
 *   CANLI 3D — gösterim: son analizin metraj çerçevesinde canlı ölçüm yüzeyi
 *              büyür, oturum kaydı tutulur, kayıt baştan oynatılır.
 * Ağır hesap burada KOŞMAZ (300 ms'lik akışta yapı tespiti sahneyi kilitlerdi).
 *
 * DURUM SAHİPLERİ (üç kutu, buluşma noktası tek: `liveSurface.drawSurface`):
 *   `panel.live`      → CANLI yolun girdisi (`liveFeed.emptyFeed`); turu
 *                       `liveFeed.runLiveTurn` yürütür (mod kapısı · kayıt
 *                       yüzeyini koruma · aynı sayıyla boşuna çizme).
 *   `panel.recording` → OYNATMA yolunun TEK sahibi (`liveRecording.createRecording`):
 *                       künye + çözülen noktalar + `plan` (çerçeve·ızgara·adımlar·not)
 *                       + `playback` (mod·kare indeksi·zamanlayıcı). Mod da burada.
 *   `panel.scene`     → EKRANDA ne var (`liveSurface.emptySurface`): çizilen
 *                       çerçeve ve kaynağı (`live`|`recording`), hücreler, ızgara,
 *                       kadraj kuruldu mu. Yazan tek yer `drawSurface`dir.
 * Paneller arası bağlantı/kayıt durumu BURADA TUTULMAZ (`deviceSession`).
 *
 * Tek kaynaklar (paralel kural yazma):
 *   tur/karar     → `ui/live/liveFeed.js` (hangi turda ne çizilir)
 *   çizim/ekran   → `ui/live/liveSurface.js` (çerçeve → ızgara → sahne → kadraj)
 *   noktalar      → `ui/ui/deviceLink.js` → `deviceMeterPoints()` (ısı haritasıyla
 *                   aynı alan eşlemesi; METRE uzayı)
 *   eşleme/birim  → `ui/device/deviceProfile.js` → `recordingDeviceMapping`
 *   ızgara        → `ui/hybrid/dataGrid.js` → `buildDataGrid` (görüntü grid'iyle
 *                   aynı hücre sözleşmesi: `gx/gy` + merkez + delik)
 *   yüzey/renk    → `ui/hybrid/gridRender.js` (metraj çerçevesi, veriden seçilen
 *                   gösterim aralığı)
 *   çerçeve       → CANLI: `ui/hybrid/frameScale.js` → `liveFrameFromBounds`
 *                   (cihaz noktalarının ÖLÇÜLEN sınırı — tahmini EN/BOY
 *                   kullanılmaz; veri yokken arayüz belleği `hybridFrame`)
 *                   OYNATMA: `frameScale.fitFrameToBounds` (kayıt büyükse
 *                   büyür; canlı tercih YAZILMAZ)
 *   kayıt durumu  → Rust `session_record` + `ui/device/sessionRecord.js` metinleri
 *   oynatma       → `ui/live/liveRecording.js` (plan) + `ui/live/liveStream.js`
 *                   (metinler, kare adımları)
 *   sahne         → `ui/live/liveScene.js` (gövdeler) + `ui/live/liveSurface.js`
 *                   (kadraj: yumuşak uçuş; 🎯 düğmesi ANİNDE kurar)
 */

import { $, state } from "../app/state.js";
import { ensureViewer, invalidate } from "../viewer/scene.js";
import { readUiMemory, rememberLivePlanAzimuth } from "../app/uiMemory.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import {
  createRecording,
  recordingMode,
  recordingPlayed,
  recordingSlice,
} from "./liveRecording.js";
import { emptyFeed, resetFeed, runLiveTurn } from "./liveFeed.js";
import {
  cancelFramingGlide,
  drawSurface,
  emptySurface,
  reflowSurface,
  refitSurface,
} from "./liveSurface.js";
import {
  recordFolderButton,
  recordFolderOpenText,
  recordLibraryText,
  recordNoteText,
  recordRecentEntries,
  recordRecentNote,
  recordStatusText,
} from "../device/sessionRecord.js";
import {
  isTauriRuntime,
  loadSessionRecording,
  openSessionRecordingFolder,
  pickSessionRecording,
  sessionRecordingLibrary,
} from "../api/tauri.js";
import { SESSION_EVENTS, deviceSession } from "../device/deviceSession.js";
import {
  deviceMeterPoints,
  savedDeviceProfiles,
  savedFieldRoleMaps,
  startSessionRecording,
  stopSessionRecording,
} from "../ui/deviceLink.js";
import { recordingDeviceMapping } from "../device/deviceProfile.js";
import {
  LIVE_MODE_LIVE,
  LIVE_MODE_REPLAY,
  PLAYBACK_TICK_MS,
  lastMeasurementPoint,
  liveFrameNoteText,
  liveLinkText,
  liveStatsText,
  playbackProgressText,
  pointsFromRecordingBase64,
  replayFileText,
  replayModeNoteText,
  replayRolesNote,
} from "./liveStream.js";
import { clearLiveScene, liveSceneGroup } from "./liveScene.js";

/** Akış yoklaması: cihaz verisi ~300 ms'de bir gelir; daha sık bakmak boşa iş. */
const LIVE_TICK_MS = 250;

let _bound = false;
let _timer = null;
/** Oturum abonelikleri — panel kapatildiğinda bırakılır (çift basım yok). */
let _unsubs = [];

/**
 * Sekmenin durumu — bağlantı/kayıt BURADA TUTULMAZ: ikisi de
 * `deviceSession`tan okunur (CİHAZ BAĞLANTISI ile aynı gerçek).
 *
 * CANLI girdi, YÜKLENMİŞ KAYIT ve EKRAN birbirine karışmasın diye ayrı üç
 * kutu: `live` · `recording` · `scene` (başlıkta sözleşme). Kutuların BİÇİMİ
 * sahiplerinden gelir — panel elle kopya kurmaz.
 */
const panel = {
  /** CANLI yol: cihazdan son okunan noktalar (`liveFeed`). */
  live: emptyFeed(),
  /** OYNATMA yolu: yüklenmiş kayıt (null = yüklü kayıt yok; `liveRecording`). */
  recording: null,
  /** EKRAN: en son çizilen çerçeve/kaynak + hücreler + kadraj (`liveSurface`). */
  scene: emptySurface(),
  // Girdi kaynakları: varsayılanlar cihaz köprüsü + Rust komutu; başsız test
  // GERÇEK panel yolunu koşabilmek için kendi okuyucularını verir (ikinci bir
  // akış/okuma yolu yazılmaz).
  readPoints: deviceMeterPoints,
  readRecording: loadSessionRecording,
  // Kayıtlı alan eşlemeleri (cihaz anahtarı → roller): oynatma cihaz bağlı
  // değilken de kaydı doğru çözebilsin diye okunur. Başsız test kendi deposunu
  // verir (ikinci bir eşleme deposu yazılmaz).
  readSavedRoles: null,
  readSavedProfiles: null,
  // Kayıt klasörü okuyucusu: varsayılan Rust komutu (yol tek kaynaktan gelir).
  // Tarayıcı derlemesinde klasör okunamaz → `bridge:false` yazılır; başsız test
  // kendi okuyucusunu verir (ikinci bir okuma yolu yok).
  readLibrary: null,
  // Klasör açıcı: varsayılan Rust komutu (yol tek kaynaktan gelir); başsız test
  // kendi açıcısını verir — gerçek dosya gezgini açılmaz.
  openFolder: null,
  library: null,
};

/** Sekme gerçekten açık mı? (rail `body[data-module]` yazar — ikinci durum yok.) */
function liveTabActive() {
  return document.body?.dataset?.module === "live";
}

// ── operatörün çerçevesi (veri YOKKEN çizilen) — HİBRİT panelinin kaydı ──
// CANLI ölçüm penceresi buradan GELMEZ: `liveFeed` ölçülen sınırlardan kurar.
function liveFrame() {
  const saved = readUiMemory().hybridFrame;
  if (saved) return { frame: normaliseFrame(saved), source: "hybrid" };
  // Varsayılan kenar `frameScale.FRAME_FALLBACK_M`dir — panel kendi sayısını yazmaz.
  return { frame: normaliseFrame(null), source: "fallback" };
}

/**
 * Önceki yüklemede SEÇİLMİŞ harita yönü (arayüz belleği) — harita kayıtlar
 * arasında dönmesin. Kayıt yoksa `null` (seçim serbest: `viewFit` adayları).
 */
function pinnedPlanAzimuth() {
  return readUiMemory().livePlanAzimuth || null;
}

// ── basım (tüm metinler çekirdek modüllerden okunur) ──
/**
 * Satırın okuyacağı çerçeve — EKRANDA ÇİZİLEN (satır gerçeği yazsın diye).
 *
 * Üç durum var: OYNATMA (yüzey KAYDIN çerçevesiyle çizilmiştir), CANLI ÖLÇÜM
 * (pencere cihaz noktalarının ölçülen sınırından) ve ÖLÇÜM YOK (operatörün
 * HİBRİT çerçevesi). Kaynak `liveSurface.drawSurface`in gerçekten çizdiği turdan
 * (`panel.scene`) gelir — yeni bir kayıt yüklemek, henüz oynatılmamış eski
 * yüzeyin çerçevesini değiştirmiş gibi göstermez.
 */
function drawnFrame() {
  const live = liveFrame();
  const { frame, source, stats } = panel.scene;
  if (!frame) return live;
  if (source === "recording") return { frame, source: "recording", liveFrame: live.frame };
  if (source === "measured") {
    // Pencere BASAMAKLIDIR: gerçek açıklık ölçüden ayrı yazılır.
    const bounds = stats?.bounds;
    const widthM = Number(bounds?.xMax) - Number(bounds?.xMin);
    const lengthM = Number(bounds?.yMax) - Number(bounds?.yMin);
    const valid = [widthM, lengthM].every((v) => Number.isFinite(v) && v > 0);
    return {
      frame,
      source: "measured",
      measuredWidthM: valid ? widthM : 0,
      measuredLengthM: valid ? lengthM : 0,
    };
  }
  return live;
}

function renderStatus() {
  const {
    frame,
    source,
    liveFrame: livePreference = null,
    measuredWidthM = 0,
    measuredLengthM = 0,
  } = drawnFrame();
  const linkEl = $("live-link-status");
  // Sağlık AYNI ölçerden (CİHAZ BAĞLANTISI) okunur: paket hızı + sessizlik.
  if (linkEl) linkEl.textContent = liveLinkText(deviceSession.link(), deviceSession.health());
  const streamEl = $("live-stream-status");
  if (streamEl) {
    const replaying = recordingMode(panel.recording) === LIVE_MODE_REPLAY;
    streamEl.textContent = replaying
      ? playbackProgressText({
        played: recordingPlayed(panel.recording),
        total: panel.recording.points.length,
      })
      : liveStatsText({
        mode: recordingMode(panel.recording),
        points: panel.live.points.length,
        cells: panel.scene.cells.length,
        gridRes: panel.scene.gridRes,
        fillRatio: panel.scene.stats?.fillRatio,
        last: lastMeasurementPoint(panel.live.points),
      });
  }
  const modeEl = $("live-mode-note");
  if (modeEl) modeEl.textContent = replayModeNoteText(recordingMode(panel.recording));
  const frameEl = $("live-frame-note");
  if (frameEl) {
    frameEl.textContent = liveFrameNoteText({
      widthM: frame.widthM,
      lengthM: frame.lengthM,
      source,
      liveWidthM: livePreference?.widthM,
      liveLengthM: livePreference?.lengthM,
      measuredWidthM,
      measuredLengthM,
      // Sabitlenmiş yön bu kadrajda düşürüldüyse sebebi satıra yazılır
      // (`liveSurface.drawSurface` → `viewFit.planDirectionFor` ölçümü).
      pinSkipped: panel.scene.pinSkipped || null,
      // Hedef doluluk hiçbir adayda tutmadıysa (dar tuval) bant kalır: sebebi
      // ve ölçülen en dolu aynı satırda yazılır.
      fillShort: panel.scene.fillShort || null,
    });
  }
}

function renderRecord() {
  const record = deviceSession.record();
  const statusEl = $("live-record-status");
  if (statusEl) statusEl.textContent = recordStatusText(record);
  const noteEl = $("live-record-note");
  if (noteEl) noteEl.textContent = recordNoteText(record);
  const startBtn = $("btn-live-record-start");
  if (startBtn) startBtn.disabled = !deviceSession.link().connected || !!record?.active;
  const stopBtn = $("btn-live-record-stop");
  if (stopBtn) stopBtn.disabled = !record?.active;
  const lastBtn = $("btn-live-replay-last");
  if (lastBtn) {
    const path = String(record?.path || "").trim();
    lastBtn.disabled = !path || !!record?.active;
    lastBtn.title = path
      ? `Son kaydı yükle: ${path}`
      : "Bu oturumda yazılmış kayıt yok — 📂 ile diskten seçin";
  }
}

/**
 * Son kayıt listesi — satırlar Rust taramasından (`recent`, yeniden eskiye).
 *
 * Panel SIRALAMAZ/KESMEZ (tek kural Rust'ta `RECENT_LIMIT`): yalnız seçenek
 * basar. Seçim yeniden çizimde korunur (kayıt sürerken liste tazelenir) ve
 * seçili kayıt yüklü değilse ilk (en yeni) satır seçilir; yükleme ayrı
 * düğmeyle yapılır, böylece ok tuşlarıyla gezinmek 32 MB'lik dosyayı
 * kazara okumaz.
 */
function renderRecent() {
  const listEl = $("live-record-recent");
  const loadBtn = $("btn-live-replay-recent");
  const noteEl = $("live-record-recent-note");
  const rows = recordRecentEntries(panel.library);
  if (listEl) {
    const previous = String(listEl.value || "").trim();
    listEl.innerHTML = "";
    for (const row of rows) {
      const option = document.createElement("option");
      option.value = row.path;
      option.textContent = row.label;
      option.title = row.path;
      listEl.appendChild(option);
    }
    listEl.value = rows.some((row) => row.path === previous)
      ? previous
      : rows[0]?.path || "";
    listEl.disabled = rows.length === 0;
  }
  if (loadBtn) {
    loadBtn.disabled = rows.length === 0;
    loadBtn.title = rows.length
      ? "Listeden seçili kaydı yükle — dosya seçici açılmaz"
      : "Yüklenecek kayıt yok — önce ⏺ Kaydı başlat ile kayıt oluşturun";
  }
  if (noteEl) noteEl.textContent = recordRecentNote(panel.library);
}

/**
 * Kayıt klasörü + son kayıt satırı — metin `recordLibraryText`ten gelir.
 *
 * `title` tam metni taşır: uzun yol satırda kırılsa da fareyle okunabilir.
 */
function renderLibrary() {
  // Düğme durumu aynı kayıttan türer: açılacak klasör yoksa pasif.
  const button = $("btn-live-record-folder");
  if (button) {
    const state = recordFolderButton(panel.library);
    button.disabled = state.disabled;
    button.title = state.title;
  }
  renderRecent();
  const el = $("live-record-library");
  if (!el) return;
  const text = recordLibraryText(panel.library);
  el.textContent = text;
  el.title = text;
}

/**
 * Kayıt klasörünü dosya gezgininde açar — sonucu `#live-record-folder-note`e
 * yazar (başarıda yol, hatada Rust'ın sebebi; uydurma "açıldı" yok).
 */
async function openRecordFolder() {
  const noteEl = $("live-record-folder-note");
  if (noteEl) noteEl.textContent = "";
  // Açılacak klasör yoksa hiçbir şey yapılmaz: satır zaten sebebi yazar.
  if (recordFolderButton(panel.library).disabled) return;
  const dir = String(panel.library?.dir ?? "").trim();
  if (!panel.openFolder) {
    if (!isTauriRuntime()) {
      if (noteEl) noteEl.textContent = recordFolderOpenText({ ok: false, error: "masaüstü uygulaması gerekir" });
      return;
    }
    panel.openFolder = openSessionRecordingFolder;
  }
  try {
    const path = await panel.openFolder();
    if (noteEl) noteEl.textContent = recordFolderOpenText({ ok: true, path: path || dir });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (noteEl) noteEl.textContent = recordFolderOpenText({ ok: false, error });
  }
}

/**
 * Klasörü tazele (Rust komutu) — kayıt başlayınca/durunca ve panel açılınca.
 *
 * Tarayıcıda köprü yok: masaüstü uygulaması söylenir, uydurma yol basılmaz.
 */
async function refreshLibrary() {
  if (!panel.readLibrary) {
    if (!isTauriRuntime()) {
      panel.library = { bridge: false };
      renderLibrary();
      return;
    }
    panel.readLibrary = sessionRecordingLibrary;
  }
  try {
    panel.library = await panel.readLibrary();
  } catch (e) {
    panel.library = { error: e instanceof Error ? e.message : String(e) };
  }
  renderLibrary();
}

function renderReplay() {
  const recording = panel.recording;
  const statusEl = $("live-replay-status");
  if (statusEl) {
    statusEl.textContent = recording
      ? replayFileText({
        fileName: recording.fileName,
        bytes: recording.bytes,
        totalBytes: recording.totalBytes,
        truncated: recording.truncated,
        pointCount: recording.points.length,
      })
      : "oynatılacak kayıt yüklü değil";
  }
  const noteEl = $("live-replay-note");
  if (noteEl) {
    const text = recording
      ? [
        replayRolesNote({
          pointCount: recording.points.length,
          resolution: recording.roles,
          rolesApplied: !!recording.roles?.applied,
          columnCount: recording.roles?.columnCount,
        }),
        recording.plan.frameNote || "",
      ].filter(Boolean).join(" · ")
      : "";
    noteEl.textContent = text;
    // Uzun çözüm notu (hangi eşleme · kaç nokta çerçeve dışında) satırda
    // kırpılır: tam metin ipucunda durur, yoksa "neden boş" okunamıyordu.
    if (text) noteEl.title = text;
    else noteEl.removeAttribute("title");
  }
  const startBtn = $("btn-live-replay-start");
  if (startBtn) {
    startBtn.disabled = !!recording?.playback?.timer
      || !recording
      || recording.points.length === 0;
  }
  const stopBtn = $("btn-live-replay-stop");
  if (stopBtn) stopBtn.disabled = !recording?.playback?.timer;
}

function renderAll() {
  renderStatus();
  renderRecord();
  renderLibrary();
  renderReplay();
}

// ── çizim portu: karar `liveSurface`te, panel yalnız bağlar ──
/** Sahne portu — çizim modülü app state'i TANIMAZ; sahne parametreyle geçer. */
function stage() {
  return { scene: state.scene, camera: state.camera, controls: state.controls };
}

/**
 * Nokta dilimini yüzeye indir (ızgara → sahne → sayaç verisi).
 *
 * @param {Array} points — METRE uzayında ölçüm noktaları (çizilecek alt küme)
 * @param {{frame?:object, gridRes?:number, source?:string}|null} [spec] —
 *   ÇİZİM NİYETİ: CANLI tur ölçülen pencereyi (`source:"measured"`) ya da
 *   veri yokken operatörün çerçevesini (`"operator"`) verir; OYNATMA kaydın
 *   planını (`"recording"`) verir.
 */
function draw(points, spec = null) {
  const pinned = pinnedPlanAzimuth();
  const out = drawSurface({
    surface: panel.scene,
    stage: stage(),
    points,
    frame: spec?.frame ?? null,
    gridRes: spec?.gridRes ?? 0,
    source: spec?.source || "operator",
    liveFrame: () => liveFrame().frame,
    pinnedAzimuth: pinned,
    invalidate,
  });
  // İlk seçilen yönü HATIRLA: sonraki yüklemelerde aynı yönde kalır (kilit
  // `viewFit.planDirectionFor.pinnedAzimuth`; panel ikinci bir kural yazmaz).
  if (!pinned && out?.planAzimuth) rememberLivePlanAzimuth(out.planAzimuth);
}

// ── kayıt ──
/**
 * Kayıt İKİ panel için tek yoldur (`deviceLink.startSessionRecording`):
 * CİHAZ BAĞLANTISI'nda başlayan kayıt burada da görünür, tersi de.
 */
async function startRecording() {
  if (!isTauriRuntime()) return;
  const result = await startSessionRecording();
  if (!result.ok) {
    const noteEl = $("live-record-note");
    if (noteEl) noteEl.textContent = `Kayıt başlatılamadı: ${result.text}`;
  }
  renderRecord();
  renderStatus();
  // Yeni dosya klasörde hemen görünür: satır tazelenir (bayt sayısı kayıt
  // ilerledikçe `record` olayıyla güncellenir).
  void refreshLibrary();
}

async function stopRecording() {
  if (!isTauriRuntime()) return;
  const result = await stopSessionRecording();
  if (!result.ok) {
    const noteEl = $("live-record-note");
    if (noteEl) noteEl.textContent = `Kayıt durdurulamadı: ${result.text}`;
  }
  renderRecord();
  renderStatus();
  // Duran kaydın künyesi `complete` yazdı: satır yeniden okunur.
  void refreshLibrary();
}

// ── oynatma ──
/**
 * Kaydı yükle (çöz → kaydı oluştur → bas) — düğmelerin çağırdığı fonksiyon.
 *
 * Okuma SEAM'i `panel.readRecording`tir (varsayılan Rust komutu): başsız test
 * GERÇEK yükleme + çözümleme + oynatma yolunu kendi okuyucusuyla koşar.
 *
 * Durum TEK yere yazılır: `panel.recording` (`liveRecording.createRecording`).
 * Çerçeve/eşleme/ızgara kararları orada bir kez alınır.
 */
export async function loadLiveRecording(path) {
  const target = String(path || "").trim();
  if (!target) return;
  stopReplay();
  try {
    const file = await panel.readRecording(target);
    // Eşleme ve BİRİM kaydın kendisinden çözülür, canlı bağlantıdan değil
    // (oynatma tanım gereği cihaz kapalıyken yapılır). Sütun adlarını öğrenmek
    // için ilk çözüm eşlemesiz koşar (başlıksız 12 alanlı kayıtta `#1…#12`).
    const probe = pointsFromRecordingBase64(file?.base64);
    const mapping = recordingDeviceMapping({
      transport: file?.transport,
      port: file?.port,
      columns: probe.columns,
      savedRoles: savedRoles(),
      savedProfiles: savedProfiles(),
    });
    const mapped = Object.keys(mapping.roles).length > 0;
    const decoded = mapped
      ? pointsFromRecordingBase64(file?.base64, { fieldRoles: mapping.roles, unit: mapping.unit })
      : probe;
    panel.recording = createRecording({
      file,
      path: target,
      points: decoded.points,
      roles: {
        ...mapping,
        applied: !!decoded.rolesApplied,
        columnCount: decoded.columns.length,
      },
      liveFrame: liveFrame().frame,
    });
    renderReplay();
    renderStatus();
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    panel.recording = null;
    renderReplay();
    const noteEl = $("live-replay-note");
    if (noteEl) noteEl.textContent = `Kayıt yüklenemedi: ${text}`;
  }
}

function stopReplay() {
  const timer = panel.recording?.playback?.timer;
  if (timer) clearInterval(timer);
  if (panel.recording?.playback) {
    panel.recording.playback.timer = null;
    panel.recording.playback.mode = LIVE_MODE_LIVE;
  }
  renderReplay();
  renderStatus();
}

function startReplay() {
  const recording = panel.recording;
  if (!recording || recording.points.length === 0 || recording.playback.timer) return;
  recording.playback.mode = LIVE_MODE_REPLAY;
  recording.playback.index = 0;
  // Sahne baştan kurulur: oynatma bir "yeniden çizim"dir, canlı yüzeyin üstüne
  // eklenmez (karışık iki yüzey hangi ölçümün nerede olduğunu okutamazdı).
  if (state.scene) clearLiveScene(state.scene);
  resetFeed(panel.live);
  // Kaydın TAMAMIYLA çözülen ızgara: kareler arasında hücre boyu değişmez.
  reflowSurface(panel.scene);
  draw(recordingSlice(recording), recording.plan);
  renderStatus();
  renderReplay();
  recording.playback.timer = setInterval(() => {
    recording.playback.index += 1;
    draw(recordingSlice(recording), recording.plan);
    renderStatus();
    if (recording.playback.index >= recording.plan.steps.length - 1) {
      const timer = recording.playback.timer;
      recording.playback.timer = null;
      if (timer) clearInterval(timer);
      // Oynatma bitince mod CANLIYA döner: "oynatma" modunda kalıp canlı akışı
      // yok saymak, kaydın bittiğini söylemeyen donuk bir ekran bırakırdı.
      // Yüklü kayıt ELDE KALIR (`▶ Oynat` ile yeniden oynatılır).
      recording.playback.mode = LIVE_MODE_LIVE;
      renderStatus();
      renderReplay();
    }
  }, PLAYBACK_TICK_MS);
}

/**
 * Kayıtlı alan eşlemeleri — TEK depo `deviceLink.savedFieldRoleMaps`.
 * Başsız test kendi deposunu verir; panel eşleme türetmez.
 */
function savedRoles() {
  if (typeof panel.readSavedRoles === "function") {
    try {
      return panel.readSavedRoles() || {};
    } catch (e) {
      console.warn("[live] alan eşlemeleri okunamadı:", e);
      return {};
    }
  }
  return savedFieldRoleMaps();
}

/** Kayıtlı cihaz profilleri — TEK depo `deviceLink.savedDeviceProfiles`. */
function savedProfiles() {
  if (typeof panel.readSavedProfiles === "function") {
    try {
      return panel.readSavedProfiles() || {};
    } catch (e) {
      console.warn("[live] cihaz profilleri okunamadı:", e);
      return {};
    }
  }
  return savedDeviceProfiles();
}

/** Sahneyi ve sayaçları sıfırla (canlı yeniden kurulur, kamera kıpırdamaz). */
function clearScene() {
  stopReplay();
  // Koşan kadraj uçuşu YENİ kutuya değil, eski kutuya aittir: durdurulmazsa
  // temizlenmiş sahneye kamera taşımaya devam ederdi.
  cancelFramingGlide(panel.scene);
  if (state.scene) clearLiveScene(state.scene);
  resetFeed(panel.live);
  panel.scene = emptySurface();
  panel.recording = null;
  renderReplay();
  renderStatus();
  invalidate();
}

/** Kadrajı yeniden kur (🎯 düğmesi) — kural `liveSurface.refitSurface`te. */
function refitScene() {
  refitSurface({ surface: panel.scene, stage: stage(), invalidate });
  // Kadraj artık operatörün yönünde: satır varsa eski "sabit tutulamadı"
  // sebebini göstermesin (tazeleme `refitSurface`te temizlenen alandan okur).
  renderStatus();
}

// ── bağlama ──
/**
 * Şu anki canlı akış turu — zamanlayıcının çağırdığı fonksiyonun KENDİSİ.
 *
 * Turun KARARI `liveFeed.runLiveTurn`da (mod kapısı · kayıt yüzeyini koruma ·
 * aynı sayıyla boşuna çizme), ÇİZİMİ `liveSurface.drawSurface`te; burada yalnız
 * portlar bağlanır. Dışa açıktır çünkü başsız test GERÇEK panel yolunu bununla
 * koşar: aktif sekme kararı, ızgara kurulumu, sahne tazeleme ve sayaç metinleri
 * aynı koddan geçer.
 */
export function tickLivePanel() {
  if (!liveTabActive()) return;
  // Bağlantı/kayıt yoklaması YOK: ikisi de oturum olaylarıyla tazelenir.
  const turn = runLiveTurn({
    feed: panel.live,
    readPoints: panel.readPoints,
    mode: recordingMode(panel.recording),
    // Sahne DIŞARIDAN kaldırılmış olabilir (sekmeden çıkışta rail
    // `clearLiveScene` çağırır): o hâlde nokta sayısı değişmese de yeniden kurulur.
    sceneMissing: !liveSceneGroup(state.scene),
    // Cihazdan veri YOKKEN yüklü kaydın yüzeyi korunur (oynatma bitince ilk boş
    // tur sahneyi temizliyordu); temizleme operatörün 🔄 düğmesindedir.
    held: panel.recording
      ? { points: panel.recording.points, plan: panel.recording.plan }
      : null,
    surface: { reflow: () => reflowSurface(panel.scene), draw },
    render: renderStatus,
  });
  if (turn.error) console.warn("[live] cihaz noktaları okunamadı:", turn.error);
}

/**
 * Paneli bağla (ray tek çağırır: `LAZY_LOADERS.live`).
 *
 * @param {{readPoints?:() => Array}} [options] — nokta okuyucusu. Varsayılan
 *   `deviceLink.deviceMeterPoints`tir (ısı haritasıyla aynı alan eşlemesi);
 *   başsız test GERÇEK panel yolunu koşmak için kendi okuyucusunu verir.
 */
export function bindLivePanel({
  readPoints,
  readRecording,
  readLibrary,
  openFolder,
  readSavedRoles,
  readSavedProfiles,
} = {}) {
  if (_bound) return;
  const panelEl = $("live-panel");
  if (!panelEl) return;
  _bound = true;
  if (typeof readPoints === "function") panel.readPoints = readPoints;
  if (typeof readRecording === "function") panel.readRecording = readRecording;
  if (typeof readLibrary === "function") panel.readLibrary = readLibrary;
  if (typeof openFolder === "function") panel.openFolder = openFolder;
  if (typeof readSavedRoles === "function") panel.readSavedRoles = readSavedRoles;
  if (typeof readSavedProfiles === "function") panel.readSavedProfiles = readSavedProfiles;
  document.body.dataset.liveBound = "1";

  $("btn-live-record-start")?.addEventListener("click", () => void startRecording());
  $("btn-live-record-stop")?.addEventListener("click", () => void stopRecording());
  $("btn-live-record-folder")?.addEventListener("click", () => void openRecordFolder());
  $("btn-live-replay-last")?.addEventListener("click", () => {
    const path = String(deviceSession.record()?.path || "").trim();
    if (path) void loadLiveRecording(path);
  });
  $("btn-live-replay-recent")?.addEventListener("click", () => {
    const path = String($("live-record-recent")?.value || "").trim();
    if (path) void loadLiveRecording(path);
  });
  $("btn-live-replay-pick")?.addEventListener("click", () => {
    void (async () => {
      if (!isTauriRuntime()) return;
      try {
        const path = await pickSessionRecording();
        if (path) await loadLiveRecording(path);
      } catch (e) {
        const noteEl = $("live-replay-note");
        if (noteEl) {
          noteEl.textContent = `Kayıt seçilemedi: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
    })();
  });
  $("btn-live-replay-start")?.addEventListener("click", () => startReplay());
  $("btn-live-replay-stop")?.addEventListener("click", () => stopReplay());
  $("btn-live-clear")?.addEventListener("click", () => clearScene());
  $("btn-live-refit")?.addEventListener("click", () => refitScene());

  // 3B görüntüleyici TEMBEL kurulur (CSV/arşiv yolları da `ensureViewer` çağırır).
  // CANLI 3D ilk açılan sekme olabilir: sahne yoksa yüzey hiç çizilemezdi —
  // burada kurulur, kurulum yalnız bir kez koşar (`state.renderer` kapısı).
  if (!state.scene) {
    try {
      ensureViewer();
    } catch (e) {
      console.warn("[live] 3B görüntüleyici kurulamadı:", e);
    }
  }

  // Oturum gerçeği: iki panel aynı bağlantı/kaydı okur. Olaylar basımı tazeler
  // (IPC yoklaması yok); `record` olayı düğme durumlarını da döndürür.
  _unsubs = [
    deviceSession.on(SESSION_EVENTS.LINK, () => {
      renderStatus();
      renderRecord();
    }),
    deviceSession.on(SESSION_EVENTS.HEALTH, () => renderStatus()),
    deviceSession.on(SESSION_EVENTS.RECONNECT, () => renderStatus()),
    deviceSession.on(SESSION_EVENTS.RECORD, () => {
      renderRecord();
      // Kayıt sürerken dosya büyür; durunca künye `complete` yazar — satır
      // her iki durumda da klasörü yeniden okur.
      void refreshLibrary();
    }),
  ];
  // Sahne durumu: bind anında canlı yüzey yoksa yalnız çerçeve notu yazılır;
  // sayaçlar ilk turda dolar (uydurma sayı basılmaz).
  renderAll();
  // İlk okuma: panel açılır açılmaz klasör ve son kayıt yazılır.
  void refreshLibrary();
  if (state.scene && !liveSceneGroup(state.scene)) renderStatus();
  if (_timer === null) _timer = setInterval(tickLivePanel, LIVE_TICK_MS);
}

/**
 * Paneli kapat: sayaç + oynatma durur, üç kutu BOŞALIR (uygulamada çağrılmaz;
 * testler bununla temiz başlar — ekran durumu bir sonraki koşuma sızmasın).
 */
export function stopLivePanel() {
  cancelFramingGlide(panel.scene);
  if (_timer !== null) {
    clearInterval(_timer);
    _timer = null;
  }
  for (const off of _unsubs) off();
  _unsubs = [];
  stopReplay();
  resetFeed(panel.live);
  panel.recording = null;
  panel.scene = emptySurface();
  _bound = false;
}
