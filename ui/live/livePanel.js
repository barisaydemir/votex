/**
 * livePanel.js — ⚡ CANLI 3D sekmesi: cihaz akışını 3B'de gösterir, kaydeder ve
 * tekrar oynatır.
 *
 * İş bölümü (bilinçli):
 *   HİBRİT   — analiz yeri: ızgara, derinlik, yapı tespiti, obje listesi.
 *   CANLI 3D — gösterim: son analizin metraj çerçevesinde canlı ölçüm yüzeyi
 *              büyür, oturum kaydı tutulur, kayıt baştan oynatılır.
 * Ağır hesap AKIŞTA SINIRSIZ KOŞMAZ: EKRANDAKİ hücreler HİBRİT'in motoruna
 * verilir (`liveAnalysis.analyzeLiveCells` — ikinci bir tespit kuralı yok) ve
 * sonuç yapı listesine + 3B gövdelere yazılır. İki giriş var: 🔎 (elle; kadrajı
 * da kurar) ve 🔁 eş zamanlı (en çok 700 ms'de bir, yalnız hücre sayısı
 * değişince ve satır seçili değilken — `liveAnalysis.shouldAutoAnalyze`).
 * Otomatik tazeleme kameraya/seçime DOKUNMAZ (`runLiveAnalysis({refit:false})`).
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
 *   `panel.analysis`  → 🔎 Analiz'in ANLIK GÖRÜNTÜSÜ (`liveAnalysis.analyzeLiveCells`):
 *                       tespitler + satırlar + kaç hücrede koştuğu. Çizilen hücre
 *                       sayısı değişince satır "yeniden analiz edin" der.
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
 *   oynatma hızı  → `ui/live/liveStream.js` (`PLAYBACK_SPEEDS` · `playbackIntervalMs`;
 *                   hız kaydın `playback.speed`inde taşınır)
 *   kamera açısı  → `ui/live/liveViewAngle.js` (yükseliş ön ayardan, AZİMUT
 *                   kameranın yatay yönünden; ekrandaki açı ÖLÇÜLÜR)
 *   eş zamanlı    → `ui/live/liveAnalysis.js` (`shouldAutoAnalyze`: hücre · seçim ·
 *                   aralık kapıları; panel yalnız bağlar)
 *   oynatma       → `ui/live/liveRecording.js` (plan) + `ui/live/liveStream.js`
 *                   (metinler, kare adımları)
 *   sahne         → `ui/live/liveScene.js` (gövdeler) + `ui/live/liveSurface.js`
 *                   (kadraj: yumuşak uçuş; 🎯 düğmesi ANİNDE kurar)
 *   odak          → `ui/live/liveFocusCamera.js` (derinlik aralığı → kamera pozu)
 *                   + `ui/live/liveDepthScale.js` (aynı aralığın HUD ölçeği;
 *                   bant + gövde çentikleri, çizim `ui/ui/stageHud.js`te)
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
  viewDirectionOf,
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
  PLAYBACK_SPEEDS,
  lastMeasurementPoint,
  liveFrameNoteText,
  liveLinkText,
  liveStatsText,
  playbackIntervalMs,
  playbackProgressText,
  pointsFromRecordingBase64,
  replayFileText,
  replayModeNoteText,
  replayRolesNote,
} from "./liveStream.js";
import {
  clearLiveScene,
  clearLiveStructureFocus,
  clearLiveStructures,
  focusLiveStructures,
  liveSceneGroup,
  liveStructuresGroup,
  showLiveStructures,
} from "./liveScene.js";
import { analyzeLiveCells, liveAnalysisNoteText, shouldAutoAnalyze } from "./liveAnalysis.js";
import { LIVE_VIEW_ANGLES, activeViewAngle } from "./liveViewAngle.js";
import { clampListCursor, listActivationKey, listNavigateKey, listTabIndex } from "./liveListNav.js";
import {
  formatDepthRange,
  formatObjectCounts,
  formatObjectRow,
  formatObjectSize,
  objectCardTitle,
} from "../hybrid/objectSummary.js";
// Odak kuralı TEK: kamera uçuşu uygulamanın kendi yolu (`viewer/labels`),
// derinlik hizası da HİBRİT satır odağıyla aynı sabitten (`sceneScale`).
// Çoklu seçimin derinlik/kamera kararı tek sahipte: `liveFocusCamera`.
import { clearSelectionMarker, flyCameraTo, flyCameraToPose } from "../viewer/labels.js";
import { focusLevelY } from "../hybrid/sceneScale.js";
import { focusCameraForDepths } from "./liveFocusCamera.js";
import { depthScaleForFocus } from "./liveDepthScale.js";
import {
  clearStageDepthFocus,
  setStageDepthFocus,
  setStageHudVisible,
} from "../ui/stageHud.js";
import { setStatus } from "../app/status.js";

/** Akış yoklaması: cihaz verisi ~300 ms'de bir gelir; daha sık bakmak boşa iş. */
const LIVE_TICK_MS = 250;

let _bound = false;
let _timer = null;
/** Escape dinleyicisi — panel kapatılınca bırakılır (ikinci bir kapanış yolu yok). */
let _onKeyDown = null;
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
  /** ANALİZ: 🔎 Analiz'in anlık görüntüsü (`liveAnalysis`; null = koşmadı). */
  analysis: null,
  /**
   * Eş zamanlı analizin son koşum anı (ms). Aralık/kapı kuralı tek yerde
   * (`liveAnalysis.shouldAutoAnalyze`); burada yalnız zaman damgası taşınır.
   */
  autoAnalyzedMs: null,
  /**
   * Operatörün kamera açısı TERCİHİ (`liveViewAngle` kimliği; null = otomatik).
   * Kadraj kurulurken okunur; EKRANDAKİ açı bundan değil KAMERADAN ölçülür
   * (`renderViewAngle`) — sahneyi elle döndüren operatöre "seçili" denmez.
   */
  viewAngle: null,
  /** SEÇİLİ satırların tespit indeksleri ([] = seçim yok; sıra = seçim sırası). */
  selectedIndices: [],
  /** Aralık seçiminin ÇAPASI: listedeki DOM sırası (`null` = çapa yok). */
  selectionAnchor: null,
  /** KLAVYE imlecinin listedeki SIRASI (DOM sırası, tespit indeksi değil). */
  listFocusIndex: null,
  /** Odaktan ÖNCEKİ kamera pozu (seçim bırakılınca oraya dönülür). */
  focusReturn: null,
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

/** Kayıtlı operatör tercihi (yoksa `null`) — kayıt planına geçen tek değer. */
function livePreferenceFrame() {
  const live = liveFrame();
  return live.source === "hybrid" ? live.frame : null;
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
  // Kayıtlı canlı tercih YOKSA "canlı tercih 30 × 30 m" yazılmaz: çerçeve
  // kaydın kendi ölçüsünden kurulmuştur (`liveRecording.planRecording`).
  if (source === "recording") {
    return { frame, source: "recording", liveFrame: live.source === "hybrid" ? live.frame : null };
  }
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
  // Hız seçicisi kaydın kendi hızını gösterir. OYNATILACAK KAYIT YOKKEN
  // devre dışıdır: etkin görünüp seçimi sessizce geri alan bir kontrol
  // operatörü yanıltırdı.
  const speedEl = $("live-replay-speed");
  if (speedEl) {
    const speed = Number(recording?.playback?.speed) > 0 ? Number(recording.playback.speed) : 1;
    speedEl.value = String(speed);
    speedEl.disabled = !recording;
  }
}

/**
 * 🔎 Analiz bölümünü bas: düğme durumu, yapı listesi ve ÖLÇÜLEN satır.
 *
 * Satırlar `objectSummary.formatObjectRow`dan gelir — CANLI 3D kendi
 * tür/sınıf sözcüğünü YAZMAZ (HİBRİT listesiyle aynı metin). Liste tespit
 * kalmadıysa boşalır; satır da durumu söyler (`liveAnalysisNoteText`).
 */
function renderAnalysis() {
  const analysis = panel.analysis;
  const cells = panel.scene.cells.length;
  const button = $("btn-live-analyze");
  if (button) {
    button.disabled = cells === 0;
    button.title = cells > 0
      ? `Ekrandaki ${cells} hücreyi HİBRİT motoruna ver (eşik ve sonuç satırda yazılır)`
      : "Analiz edilecek hücre yok — önce canlı veri ya da kayıt gelmeli";
  }
  const listEl = $("live-structure-list");
  if (listEl) {
    // Liste yeniden KURULUR (innerHTML boşaltma): klavye imleci kaybolmasın
    // diye odak listedeyse aynı satıra geri verilir. İmleç DOM sırasıdır.
    const hadFocus = !!document.activeElement && listEl.contains?.(document.activeElement) === true;
    panel.listFocusIndex = clampListCursor(panel.listFocusIndex, (analysis?.rows || []).length);
    listEl.innerHTML = "";
    const rows = analysis?.rows || [];
    const items = [];
    for (const [index, row] of rows.entries()) {
      const item = document.createElement("li");
      item.textContent = formatObjectRow(row, index + 1);
      // Boşluk satırı MAVİ (3B gövdesiyle aynı aile; renk `styles.css`te).
      if (row.type === "void") item.classList?.add("obj-row-void");
      // Seçili satırlar işaretlidir; tıklama 3B'de gövdeleri vurgular.
      const selected = panel.selectedIndices.includes(row.index);
      if (selected) item.classList?.add("active");
      // Klavye: listede TEK Tab durağı (roving tabindex), seçim `aria-selected`.
      item.tabIndex = listTabIndex(index, panel.listFocusIndex);
      item.setAttribute?.("role", "option");
      item.setAttribute?.("aria-selected", selected ? "true" : "false");
      item.addEventListener?.("click", (event) => activateRowAt(index, event || {}));
      listEl.appendChild(item);
      items.push(item);
    }
    if (hadFocus && panel.listFocusIndex !== null) items[panel.listFocusIndex]?.focus?.();
  }
  const noteEl = $("live-analysis-note");
  if (noteEl) {
    noteEl.textContent = liveAnalysisNoteText({
      analysis,
      cellsNow: cells,
      // Eş zamanlı analiz açıkken "yeniden analiz edin" denmez: tazelemeyi
      // panel yapar (seçim varsa ertelendiğini söyler).
      auto: autoAnalyzeEnabled(),
      selectionActive: panel.selectedIndices.length > 0,
    });
  }
}

/**
 * Listedeki klavye hareketi: ok/Home/End/PageUp/PageDown İMLECİ taşır,
 * Enter/Boşluk seçer (adım kuralı `liveListNav`).
 *
 * İmleç taşımak SEÇİM yapmaz — her ok basışında kamera objeden objeye göç
 * etseydi liste gezilemezdi. Seçim satırın `click` dinleyicisinden geçer
 * (ikinci basım odağı bırakır): klavye için ikinci bir seçim kuralı yok.
 * Escape burada ele alınmaz; panelin pencere dinleyicisi odağı bırakır.
 */
function onListKeyDown(event) {
  const listEl = event?.currentTarget;
  const items = [...(listEl?.children || [])];
  if (items.length === 0) return;
  const position = items.indexOf(event?.target);
  if (position < 0) return;
  const move = listNavigateKey(event.key, position, items.length);
  if (move !== null) {
    event.preventDefault?.();
    // Shift basılıysa imleçle birlikte ARALIK seçilir (Shift+tıkla aynı kural).
    moveListCursor(move, { extend: event.shiftKey === true });
    return;
  }
  if (listActivationKey(event.key)) {
    event.preventDefault?.();
    // Ctrl/Cmd satırı seçime ekler/çıkarır; düz Enter tıklamanın kendisidir.
    activateRowAt(position, event);
  }
}

/** İmleci taşı (tabindex + DOM odağı) — `extend` ise seçim de uzatılır. */
function moveListCursor(move, { extend = false } = {}) {
  const listEl = $("live-structure-list");
  const items = [...(listEl?.children || [])];
  if (items.length === 0) return;
  const previous = panel.listFocusIndex;
  panel.listFocusIndex = move;
  for (const [index, item] of items.entries()) item.tabIndex = listTabIndex(index, move);
  items[move]?.focus?.();
  if (!extend) return;
  // Çapa yoksa imlecin ÖNCEKİ yeri çapa olur (ilk Shift+Ok tek satır seçer).
  const anchor = panel.selectionAnchor ?? (Number.isInteger(previous) ? previous : move);
  panel.selectionAnchor = anchor;
  selectRowRange(anchor, move);
}

/**
 * Liste satırını etkinleştir — SEÇİMİN TEK GİRİŞİ (tık ve klavye buraya gelir).
 *
 * Kurallar farenin ve klavyenin AYNISI:
 *   düz        → yalnız bu satır seçilir; TEK seçili satıra tekrar basmak bırakır
 *   Shift      → çapadan bu satıra kadar ARALIK (listede görünen sıra)
 *   Ctrl/Cmd   → satırı seçime EKLE/ÇIKAR (öteki seçimler kalır)
 */
function activateRowAt(position, modifier = {}) {
  const rows = panel.analysis?.rows || [];
  const row = rows[position];
  if (!row) return;
  const previous = panel.listFocusIndex;
  panel.listFocusIndex = position;
  const additive = modifier.ctrlKey === true || modifier.metaKey === true;
  if (modifier.shiftKey === true) {
    const anchor = panel.selectionAnchor ?? (Number.isInteger(previous) ? previous : position);
    panel.selectionAnchor = anchor;
    selectRowRange(anchor, position);
    return;
  }
  if (additive) {
    toggleRowSelection(row.index, position);
    return;
  }
  // Düz tık: zaten TEK seçili olan satıra basmak odağı bırakır.
  if (panel.selectedIndices.length === 1 && panel.selectedIndices[0] === row.index) {
    clearLiveFocus();
    return;
  }
  applySelection([row.index], { anchor: position });
}

/** Ctrl/Cmd: satırı seçime ekle ya da çıkar (öteki seçimler korunur). */
function toggleRowSelection(rowIndex, domIndex) {
  const next = panel.selectedIndices.includes(rowIndex)
    ? panel.selectedIndices.filter((index) => index !== rowIndex)
    : [...panel.selectedIndices, rowIndex];
  applySelection(next, { anchor: domIndex });
}

/** Shift: çapadan imlece kadar listedeki aralık seçilir (görünen sıra). */
function selectRowRange(anchorDom, cursorDom) {
  const rows = panel.analysis?.rows || [];
  const from = Math.max(0, Math.min(anchorDom, cursorDom));
  const to = Math.min(rows.length - 1, Math.max(anchorDom, cursorDom));
  applySelection(rows.slice(from, to + 1).map((row) => row.index), { anchor: anchorDom });
}

/**
 * Seçimi sahneye ve kadraja uygula — seçim durumunun TEK yazıcısı.
 *
 * Gövdeler TEK çağrıda birlikte vurgulanır (`liveScene.focusLiveStructures`) ve
 * kamera çapası SEÇİLENLERİN TAMAMINI kapsar: merkez ölçülen sınır kutusundan,
 * yarıçap yatay köşegenin yarısından gelir (operatör kararı: “seçilenlerin
 * tamamı kadraja”). Seçim boşsa odak bırakılır — ayrı bir temizleme yolu yok.
 */
function applySelection(indices, { anchor = null } = {}) {
  const rows = panel.analysis?.rows || [];
  const unique = [];
  for (const index of indices) {
    if (!rows.some((row) => row.index === index)) continue;
    if (!unique.includes(index)) unique.push(index);
  }
  if (unique.length === 0) {
    clearLiveFocus();
    return;
  }
  if (Number.isInteger(anchor) && anchor >= 0) panel.selectionAnchor = anchor;
  panel.selectedIndices = unique;
  // Geri dönüş pozu SEÇİMDEN ÖNCE alınır (seçim değiştikçe ilk poz korunur).
  if (!panel.focusReturn && state.camera && state.controls) {
    panel.focusReturn = {
      position: state.camera.position.clone(),
      target: state.controls.target.clone(),
      // Odak HUD'u açar: odaktan ÖNCEKİ görünürlük de geri dönüşün parçası.
      hud: document.getElementById?.("stage-hud")?.classList?.contains?.("visible") === true,
    };
  }
  // Koşan kadraj uçuşu eski hedefe aittir: durdurulmazsa kamera sallanır.
  cancelFramingGlide(panel.scene);
  const detections = unique
    .map((index) => panel.analysis?.detections?.[index])
    .filter(Boolean);
  const hit = state.scene ? focusLiveStructures(state.scene, detections) : null;
  if (!hit) {
    renderAnalysis();
    invalidate();
    return;
  }
  const selectedRows = rows.filter((row) => unique.includes(row.index));
  const depths = selectedRows
    .map((row) => Number(row.depthM))
    .filter((depth) => Number.isFinite(depth));
  // Hedef = seçimin DERİNLİK ORTASI, kamera yüksekliği = aralık sığsın diye
  // ölçülen pay (tek objede taban yükseklik korunur: aralık sıfır).
  const focus = focusCameraForDepths(depths, {
    radiusM: hit.radiusM,
    fovDeg: Number(state.camera?.fov) || undefined,
  });
  const depthKnown = focus.mid !== null;
  const point = hit.position.clone();
  if (depthKnown) point.y = focusLevelY(focus.mid, hit.position.y);
  const lastRow = selectedRows[selectedRows.length - 1] || rows[0];
  const title = unique.length === 1
    ? `${objectCardTitle(lastRow, rows.indexOf(lastRow) + 1)} · ${formatObjectSize(lastRow)}`
    : `${unique.length} obje · ${formatObjectCounts(selectedRows)} · ${formatDepthRange(focus)}${focus.fits ? "" : " \u00b7 aral\u0131k s\u0131\u011fmad\u0131"}`;
  flyCameraTo(point, hit.radiusM, title, depthKnown ? { heightScale: focus.heightScale } : undefined);
  // Kamera aralığı sığdırır ama gövde başına hiza kuramaz: ölçek hangi gövdenin
  // hangi derinlikte olduğunu gösterir (uçuşla birlikte görünür).
  applyDepthScale(selectedRows);
  renderAnalysis();
}

/**
 * Seçimin DERİNLİK ÖLÇEĞİNİ HUD'a ver — odak uçuşuyla birlikte görünür.
 *
 * Ölçek modeli `liveDepthScale`ten gelir (bant + gövde çentikleri); kamera
 * kararı aynı kuraldan (`focusCameraForDepths`) okunur, ayrı min/max yok.
 * Tek derinlikte/ölçümsüz seçimde ölçek çizilmez (uydurma bant yok) ve HUD
 * görünürlüğü eski hâline bırakılır.
 *
 * @param {Array} selectedRows — seçili satırlar (`depthM` ölçülen derinlik)
 */
function applyDepthScale(selectedRows = []) {
  const depths = selectedRows
    .map((row) => Number(row.depthM))
    .filter((depth) => Number.isFinite(depth));
  const model = depthScaleForFocus(focusCameraForDepths(depths), depths);
  if (!model.visible) {
    clearStageDepthFocus();
    return;
  }
  setStageHudVisible(true);
  setStageDepthFocus(model);
}

/**
 * Odağı bırak: seçim + vurgu temizlenir, kamera ODAKTAN ÖNCEKİ poza döner.
 *
 * Tek kapanış yolu: satıra ikinci basım ve Escape ikisi de buraya gelir.
 * Kamera dönüşü de aynı uçuş kuralından (`labels.flyCameraToPose`) geçer;
 * seçim halkası ve sahne künyesi kaldırılır — geride "seçili" iz kalmaz.
 *
 * @param {{restoreCamera?:boolean}} [opts] — `restoreCamera:false` kamera
 *   uçuşunu atlar: çağıran kamerayı zaten yeniden kuracaksa (🔎 Analiz kadraja
 *   oturur) odağa dönüş uçuşu boşa gider ve kadraj uçuşuyla çatışır.
 * @returns {boolean} bırakılacak bir odak var mıydı
 */
function clearLiveFocus({ restoreCamera = true } = {}) {
  const had = panel.selectedIndices.length > 0;
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  // Odak ölçeği seçimle birlikte gider (HUD'da "seçim var" izi kalmaz).
  clearStageDepthFocus();
  if (state.scene) clearLiveStructureFocus(state.scene);
  const back = panel.focusReturn;
  panel.focusReturn = null;
  if (back) {
    // Yalnız bir odak kurduysak halka/künye de bizimdir (başka panelin
    // seçimini kaldırmayalım: `back` varken bu halka odakta kurulmuştu).
    if (restoreCamera) flyCameraToPose(back.position, back.target);
    clearSelectionMarker();
    setStageHudVisible(back.hud === true);
  }
  renderAnalysis();
  if (had) setStatus("Odak kaldırıldı — canlı görünüm");
  invalidate();
  return had;
}

/**
 * 🔎 Analiz: EKRANDAKİ hücreleri aynı motora ver, listeyi ve gövdeleri kur.
 *
 * Karar/hesap `liveAnalysis.analyzeLiveCells`te (HİBRİT'in eşiği, tespit
 * kuralları ve derinlik modeli); burada yalnız bağlanır. Gövdeler kadraja
 * girer: kamera operatörün 🎯 düğmesiyle AYNI yoldan (mevcut bakış yönü
 * korunarak) yeniden kurulur — yeni bir kadraj kuralı yok.
 *
 * @param {{refit?:boolean}} [options] — `refit:false` (eş zamanlı tazeleme)
 *   kameraya DOKUNMAZ: arka planda yenilenen tespitler operatörün seçtiği
 *   açıyı/odağı sıfırlamaz.
 */
function runLiveAnalysis({ refit = true } = {}) {
  // Eski odak YENİ tespitlere taşınmaz: seçim, geri dönüş pozu ve klavye imleci
  // bırakılır — yoksa durum satırı "Odak: 18. METAL" derken liste seçimsiz
  // kalıyordu ve gövde vurgusu eski nesneye aitti (ölçüldü). Kamera uçuşu YOK:
  // aşağıda kadraj zaten yeniden kurulur.
  if (panel.selectedIndices.length > 0 || panel.focusReturn) clearLiveFocus({ restoreCamera: false });
  // Seçim yokken de eski ölçek kalmasın (analiz yeni nesneler üretir).
  clearStageDepthFocus();
  panel.analysis = analyzeLiveCells({
    cells: panel.scene.cells,
    frame: panel.scene.frame,
    gridRes: panel.scene.gridRes,
  });
  // Yeni sonuç = yeni nesneler: eski seçim/geri dönüş pozu ve KLAVYE imleci
  // taşınmaz (Tab yeniden ilk satırdan başlar).
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  panel.listFocusIndex = null;
  panel.focusReturn = null;
  if (state.scene) {
    showLiveStructures(state.scene, panel.analysis.detections);
    if (refit && panel.analysis.detections.length > 0) {
      refitSurface({ surface: panel.scene, stage: stage(), invalidate });
    }
  }
  renderAnalysis();
  renderStatus();
  invalidate();
}

/**
 * Eş zamanlı analiz anahtarı açık mı?
 *
 * Anahtar DOM'dadır (tek gerçek); kontrol yoksa AÇIK sayılır — operatör bu
 * özelliği istedi ve varsayılan akış "veri geldikçe tazelenir"dir.
 */
function autoAnalyzeEnabled() {
  const el = $("live-auto-analyze");
  return el ? el.checked !== false : true;
}

/**
 * Eş zamanlı analiz: veri büyüdükçe tespitleri KENDİLİĞİNDEN tazele.
 *
 * Karar tek yerde (`liveAnalysis.shouldAutoAnalyze`): hücre yoksa / operatör
 * bir satır seçtiyse (ERTELENİR) / hücre sayısı değişmediyse / son tazelemeden
 * bu yana 700 ms geçmediyse koşmaz. Kamera oynatılmaz (`refit:false`):
 * arka plan tazelemesi seçilen açıyı ve odağı sıfırlamaz.
 *
 * @returns {{run:boolean, reason:string}|null} karar (anahtar kapalıysa null)
 */
function maybeAutoAnalyze() {
  if (!autoAnalyzeEnabled()) return null;
  const decision = shouldAutoAnalyze({
    cells: panel.scene.cells.length,
    analyzedCells: panel.analysis ? panel.analysis.cells : null,
    lastMs: panel.autoAnalyzedMs,
    nowMs: Date.now(),
    selectionActive: panel.selectedIndices.length > 0,
  });
  if (decision.run) {
    panel.autoAnalyzedMs = Date.now();
    runLiveAnalysis({ refit: false });
    return decision;
  }
  // Bekleyen tazeleme SESSİZ kalmasın: satır "seçim açık, tazeleme seçim
  // bitince" der (aynı sonuç için yeniden basım yapılmaz).
  if (panel.analysis && decision.reason !== "same-cells" && decision.reason !== "no-cells") {
    renderAnalysis();
  }
  return decision;
}

/**
 * Hangi kamera açısı ön ayarı ekranda? Kamera durumun KENDİSİDİR: yön
 * ölçülür (`liveViewAngle.activeViewAngle`), ayrı bir "seçili açı" bayrağı
 * tutulmaz — operatör sahneyi döndürürse düğme kendiliğinden düşer.
 */
function renderViewAngle() {
  const active = activeViewAngle(viewDirectionOf(state.camera, state.controls));
  for (const angle of LIVE_VIEW_ANGLES) {
    const el = $(`btn-live-angle-${angle.id}`);
    if (!el) continue;
    const on = active === angle.id;
    el.classList?.toggle?.("active", on);
    el.setAttribute?.("aria-pressed", on ? "true" : "false");
  }
}

/**
 * Operatörün seçtiği kamera açısını uygula (yükseliş ön ayardan, azimut
 * korunur). Kadraj kurulacak içerik yoksa hiçbir şey uydurulmaz — sebep
 * durum satırına yazılır.
 */
function applyViewAngle(id) {
  // Tercih SONRAKİ kadrajlara da taşınır (kayıt yeniden yüklenirse aynı açı).
  panel.viewAngle = id;
  const fitted = refitSurface({ surface: panel.scene, stage: stage(), invalidate, viewAngle: id });
  if (!fitted) setStatus("Kamera açısı: kadraj kurulacak içerik yok — önce canlı veri ya da kayıt gelmeli");
  renderViewAngle();
  renderStatus();
}

/**
 * Oynatma hızını uygula. Oynatma SÜRERKEN anında etkilidir: zamanlayıcı yeni
 * aralıkla yeniden kurulur (kare sayısı/plan değişmez).
 */
function applyReplaySpeed(value) {
  const recording = panel.recording;
  // Kayıt yokken hız yazılacak bir oynatma durumu da yok (seçici pasif).
  if (!recording?.playback) return;
  const raw = Number(value);
  const speed = PLAYBACK_SPEEDS.includes(raw) ? raw : 1;
  recording.playback.speed = speed;
  if (recording.playback.timer) startReplayTimer();
  renderReplay();
}

function renderAll() {
  renderStatus();
  renderRecord();
  renderLibrary();
  renderReplay();
  renderAnalysis();
  renderViewAngle();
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
    // Operatörün açı tercihi İLK kadraja uygulanır (yeni yükleme/oynatma
    // başlangıcı sahneyi sıfırdan kurar; seçim kaybolmasın).
    viewAngle: panel.viewAngle,
    invalidate,
  });
  // İlk seçilen yönü HATIRLA: sonraki yüklemelerde aynı yönde kalır (kilit
  // `viewFit.planDirectionFor.pinnedAzimuth`; panel ikinci bir kural yazmaz).
  if (!pinned && out?.planAzimuth) rememberLivePlanAzimuth(out.planAzimuth);
  // Yeni veri = yeni hücre kümesi: analiz satırı "yeniden analiz edin" der
  // (eski tespitler sessizce yeni veriye yapışmaz).
  renderAnalysis();
  // Eş zamanlı analiz: koşup koşmayacağına `shouldAutoAnalyze` karar verir.
  maybeAutoAnalyze();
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
      // Yalnız GERÇEK tercih plana girer; arayüz belleği boşsa `null` →
      // çerçeve kaydın ölçülen sınırından kurulur.
      liveFrame: livePreferenceFrame(),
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

/** Oynatmanın bir karesi: dilim büyür, sahne + satır tazelenir. */
function replayTick() {
  const recording = panel.recording;
  if (!recording) return;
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
}

/**
 * Kare zamanlayıcısını (yeniden) kur — aralık TEK kuraldan: `playbackIntervalMs`.
 *
 * Oynatma sürerken hız değiştirilirse yalnız bu çağrılır: kare indeksi ve
 * plan korunur, sadece aralık değişir.
 */
function startReplayTimer() {
  const recording = panel.recording;
  if (!recording) return;
  const previous = recording.playback.timer;
  if (previous) clearInterval(previous);
  recording.playback.timer = setInterval(replayTick, playbackIntervalMs(recording.playback.speed));
}

function startReplay() {
  const recording = panel.recording;
  if (!recording || recording.points.length === 0 || recording.playback.timer) return;
  recording.playback.mode = LIVE_MODE_REPLAY;
  recording.playback.index = 0;
  // Yeni oynatma = yeni anlık görüntü serisi: eski analiz zaman damgası
  // taşınmaz (eş zamanlı tazeleme ilk karede hemen koşabilsin).
  panel.autoAnalyzedMs = null;
  // Sahne baştan kurulur: oynatma bir "yeniden çizim"dir, canlı yüzeyin üstüne
  // eklenmez (karışık iki yüzey hangi ölçümün nerede olduğunu okutamazdı).
  if (state.scene) clearLiveScene(state.scene);
  resetFeed(panel.live);
  // Kaydın TAMAMIYLA çözülen ızgara: kareler arasında hücre boyu değişmez.
  reflowSurface(panel.scene);
  draw(recordingSlice(recording), recording.plan);
  // ÖNCE zamanlayıcı yazılır, sonra düğmeler basılır: ters sırada `▶ Oynat`
  // oynatma boyunca etkin, `⏹ Durdur` pasif kalıyordu (operatör durduramıyordu).
  startReplayTimer();
  renderStatus();
  renderReplay();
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
  const hadFocus = panel.selectedIndices.length > 0;
  if (state.scene) clearLiveScene(state.scene);
  resetFeed(panel.live);
  panel.scene = emptySurface();
  panel.recording = null;
  // Analiz sahneyle birlikte gider: gövdesiz bir liste ve ölü seçim kalmaz.
  clearStageDepthFocus();
  panel.analysis = null;
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  panel.listFocusIndex = null;
  panel.autoAnalyzedMs = null;
  // Açı tercihi temizlikle birlikte gider: sahne boşken "seçili açı" izi kalmasın.
  panel.viewAngle = null;
  // Odaktan kalan seçim halkası/künyesi de gider (sekmede "seçili" iz kalmaz).
  if (hadFocus) {
    clearSelectionMarker();
    setStageHudVisible(false);
  }
  panel.focusReturn = null;
  renderReplay();
  renderStatus();
  renderAnalysis();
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
  if (!liveTabActive()) {
    // Sekme kapalıyken odak ölçeği çizilmez: HUD başka bir yüzeyin (görüntü /
    // hibrit) olabilir — canlı seçimin bandı oraya taşınmaz.
    clearStageDepthFocus();
    return;
  }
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
  // Sahne dışarıdan kaldırılmışsa (sekmeden çıkış) yüzey yeniden kuruldu:
  // analiz elde duruyorsa gövdeleri de geri konur — liste ile sahne ayrışmaz.
  if (turn.drawn && panel.analysis && state.scene && !liveStructuresGroup(state.scene)) {
    showLiveStructures(state.scene, panel.analysis.detections);
    // Seçim duruyorsa vurgu da geri konur (liste "seçili" derken gövde sönük kalmasın).
    const selected = panel.selectedIndices
      .map((index) => panel.analysis.detections[index])
      .filter(Boolean);
    if (selected.length > 0) focusLiveStructures(state.scene, selected);
  }
  // Sekme dönüşünde ölçek de geri konur: seçim duruyorsa bant/çentikler aynı
  // ölçümden yeniden kurulur (ikinci bir derinlik kuralı yok).
  if (panel.selectedIndices.length > 0) {
    applyDepthScale(
      (panel.analysis?.rows || []).filter((row) => panel.selectedIndices.includes(row.index)),
    );
  }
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
  $("btn-live-analyze")?.addEventListener("click", () => runLiveAnalysis());
  // Kamera açısı ön ayarları: yükseliş ön ayardan, AZİMUT kameranın kendi
  // yatay yönünden (harita kendiliğinden dönmez).
  for (const angle of LIVE_VIEW_ANGLES) {
    $(`btn-live-angle-${angle.id}`)?.addEventListener("click", () => applyViewAngle(angle.id));
  }
  // Oynatma hızı: seçim kaydın `playback.speed`ine yazılır; oynatma sürüyorsa
  // zamanlayıcı yeni aralıkla yeniden kurulur (anında etki).
  $("live-replay-speed")?.addEventListener("change", (event) => {
    applyReplaySpeed(event?.target?.value ?? $("live-replay-speed")?.value);
  });
  // Eş zamanlı analiz: açılınca bekleyen tazeleme hemen koşar.
  $("live-auto-analyze")?.addEventListener("change", () => {
    renderAnalysis();
    if (autoAnalyzeEnabled()) maybeAutoAnalyze();
  });
  // Liste klavyesi: ok/Home/End imleci taşır, Enter/Boşluk seçer (tıklamanın
  // aynı yolu). Satırlar yeniden kurulsa da dinleyici listede durur.
  $("live-structure-list")?.addEventListener("keydown", onListKeyDown);
  // Escape: seçili odak varsa bırakır (satıra ikinci basımla AYNI fonksiyon).
  // Bağlantı bir kez kurulur; panel kapanınca bırakılır (`stopLivePanel`).
  if (!_onKeyDown) {
    _onKeyDown = (event) => {
      if (event?.key !== "Escape") return;
      // Escape başka bir yüzeyin tuşudur (modal, çizim modu): yalnız CANLI 3D
      // sekmesi açıkken ve gerçekten bir odak varken devralınır.
      if (!liveTabActive()) return;
      if (panel.selectedIndices.length === 0) return;
      clearLiveFocus();
      event.preventDefault?.();
    };
    globalThis.window?.addEventListener?.("keydown", _onKeyDown);
  }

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
  panel.analysis = null;
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  panel.listFocusIndex = null;
  panel.focusReturn = null;
  panel.autoAnalyzedMs = null;
  panel.viewAngle = null;
  clearStageDepthFocus();
  if (_onKeyDown) {
    globalThis.window?.removeEventListener?.("keydown", _onKeyDown);
    _onKeyDown = null;
  }
  _bound = false;
}
