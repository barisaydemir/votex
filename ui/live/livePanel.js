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
 * da kurar) ve 🔁 eş zamanlı (en çok 2,5 s'de bir, yalnız hücre sayısı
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
 *   oynatma hızı  → `ui/live/liveStream.js` (`normalisePlaybackSpeed` ·
 *                   `playbackIntervalMs`; hız kaydın `playback.speed`inde taşınır;
 *                   kare adımı süren oynatmayı durdurur — `stepReplay`)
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

// SENSÖR YÜKSEKLİĞİ: lidar (#12) + eğim; kural ve kapılar `device/sensorHeight.js`.
import { createSensorHeightTracker, sensorHeightText } from "../device/sensorHeight.js";
import { $, state } from "../app/state.js";
import { ensureViewer, invalidate, onPreRender } from "../viewer/scene.js";
import {
  LIVE_VOID_MAX_MARKS,
  LIVE_VOID_NOTE,
  bindLiveVoidDraw,
  clearLiveVoidMarks,
  isLiveVoidMode,
  frameMeters,
  liveVoidDepth,
  liveVoidMarkCount,
  liveVoidMarks,
  liveVoidRadius,
  liveVoidStrokes,
  liveVoidSummary,
  setLiveVoidDepth,
  setLiveVoidMode,
  setLiveVoidRadius,
  syncLiveVoidLayer,
  undoLiveVoidStroke,
} from "./liveVoidDraw.js";
// GÖVDE → SATIR: 3B tuvalindeki tıklamanın liste karşılığı. Kimlik eşleşmesi
// ve jest kapıları modüldedir; panel yalnız seçimin MEVCUT girişine bağlar.
import {
  bindLiveBodyPick,
  bodyRowPosition,
  releaseLiveBodyPickHover,
} from "./liveBodyPick.js";
// MOD KAPISI: canlı sekmede genel yapı seçimi hattı susar (tuval tek sahipli).
import { setStructurePickGate } from "../viewer/pick.js";
// ÖLÇÜM ARACI: açıkken tuval tıklaması ölçüm noktasıdır — gövde seçimi susar.
import { isMeasuring } from "../viewer/measurementTool.js";
import {
  readUiMemory,
  rememberedLiveCard,
  rememberedLiveFoldOpen,
  rememberLiveCard,
  rememberLiveFold,
  rememberLiveAutoInterval,
  rememberLiveMergeClasses,
  rememberLiveAutoRefit,
  rememberLiveSizeOrder,
  rememberLiveMiniMerged,
  rememberLivePlacementNote,
  rememberLiveMiniMode,
  rememberLiveMiniTurnSeconds,
  rememberLivePlanAzimuth,
  rememberLiveScanUp,
  rememberLiveShotMode,
  rememberLiveShotArea,
  rememberGuidanceBands,
  rememberGuidanceSamples,
} from "../app/uiMemory.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import {
  normaliseObjectSizeOrder,
  objectSizeOrderEnabled,
} from "../hybrid/objectSizeOrder.js";
// 🎯 Otomatik kadraj KARARI saf modülde (`autoRefit`); panel yalnız bağlar ve
// aynı yolu (`refitSurface`) çağırır — ikinci bir kadraj hesabı yok.
import {
  AUTO_REFIT,
  autoRefitText,
  autoRefitWaitText,
  contentSignature,
  shouldAutoRefit,
} from "./autoRefit.js";
// DTA BAĞLAMI: CANLI 3D özeti (saf) — DTA cihazdan gelen veriyi bu şemayla
// yorumlar; panel metin/şema kurmaz (`liveDtaBrief`).
import { buildLiveDtaBrief, formatLiveDtaBriefText } from "./liveDtaBrief.js";
import { createSurvey, markCorner, surveyBarText, surveyBox, surveyCardView, surveyCornerPoints } from "./surveyScan.js";
// ÇEKİM KİPİ: sabit · hareketli · hedef — alan kuralı TEK yerde. Panel burada
// ikinci bir çerçeve/alan kuralı yazmaz, yalnız seçimi bağlar.
import {
  FIXED_DEVICE_NOTE,
  FIXED_SCAN_GRID_NOTE,
  SHOT_MODE_LIST,
  SHOT_MODES,
  resolveShotArea,
  shotAreaFrame,
  shotMode as normaliseShotMode,
  shotModeNoteText,
} from "./captureMode.js";
// PANEL DURUMU: DTA'nın "akış/kayıt/sahne/boşluk" sorularını tahminle değil
// panelin gerçek durumundan yanıtlaması için yayınlanan şema (saf modül).
import { buildLiveState } from "./liveState.js";
// "ÜZERİNE İNŞA": üç köşeden dördüncü köşe YALNIZ hayalet öneri (saf modül).
import { buildUpNoteText, buildUpProposals } from "./buildUp.js";
import { createBuildUpStabilityGate } from "./buildUpStability.js";
import { createLatencyMeter, latencyBudgetText } from "./latencyBudget.js";
import { analysisBudgetInterval, analysisBudgetText } from "./analysisBudget.js";
import {
  createRecording,
  recordingAxesSlice,
  recordingHasPlayable,
  recordingMode,
  recordingPlayed,
  recordingSeriesSlice,
  recordingSlice,
  recordingRadarSlice,
  recordingMagneticAt,
} from "./liveRecording.js";
import { shotCardText, shotSummary } from "./shotCard.js";
import { vectorEdgeSummaryText } from "../hybrid/vectorEdges.js";
import { diffVoidSummaryText } from "../hybrid/diffVoid.js";
import { hybridExportPlan } from "./acquisitionExport.js";
// YAKALANAN OBJELER: liste → CSV/JSON. Kapı ve biçim tek yerde (`captureExport`).
import { captureExportPlan } from "./captureExport.js";
import { emptyFeed, resetFeed, runLiveTurn } from "./liveFeed.js";
// TARAMA GEÇİŞİ (P1): beyan + ölçülen aralık — karar `scanPlan`ta.
import {
  createScanPlan,
  declareScanPass,
  resetScanPlan,
  scanPassText,
  scanPlanText,
} from "./scanPlan.js";
// HEDEF ODAĞI (P2): pencere + liste süzgeci — karar `targetFocus`ta.
import {
  detectionInWindow,
  focusCells,
  focusSummary,
  focusWindowFor,
} from "./targetFocus.js";
// OTONOM TARAMA: tek seçili bulgu → hedef → ayrıntılı geçiş planı + yönlendirme.
// Karar tek yerde (`autoSurveyPlan`); panel yalnız durumu taşır ve bağlar.
import {
  clearTarget,
  createAutoSurvey,
  markTarget,
  navigationStep,
  refinePlan,
} from "./autoSurveyPlan.js";
// GEÇİŞ ŞERİTLERİ (P1): beyan edilen aralıklar haritada şerit olarak çizilir.
import { passBandSummary, passBands } from "./scanPassBands.js";
import { drawPassBands } from "./livePassBands.js";
import { createDetectionLedger, resetDetectionLedger, REPLAY_LEDGER_RETRACT_PASSES, cellStepOf } from "./liveDetectionLedger.js";
// PERİYOTLU KAYIT: bölüt kararı (saf) — eşikler tek yerden (`SEGMENT_POLICY_DEFAULTS`).
import { createSegmenter } from "./segmentTrigger.js";
// Dönüş yolu (tek uçuş + kayıt kapısı) ayrı modülde: buradan yalnız çağrılır.
import { createSegmentRotator } from "./segmentRotate.js";
import {
  createDetectionTracker,
  resetDetectionTracker,
  REPLAY_TRACK_RETRACT_PASSES,
  TRACK_CONFIRM_HITS,
} from "./liveDetectionTrack.js";
// KONUM KESTİRİMİ: ayrı saf modül; takip katmanını değiştirmez, yalnız iz
// geçmişini tüketir. Panel durumu taşır, cümleyi modül kurar.
import {
  createPositionEstimator,
  livePositionRowText,
  livePositionSummaryText,
  resetPositionEstimator,
} from "./livePositionEstimate.js";
import { REPLAY_RADAR_DEPTH_RETENTION_PASSES } from "./radarDepthLedger.js";
import {
  cancelFramingGlide,
  drawSurface,
  emptySurface,
  offFrameNote,
  returnToAutoPose,
  reflowSurface,
  refitSurface,
  refitIfContentChanged,
  releaseScanUp,
  viewDirectionOf,
} from "./liveSurface.js";
// KAFES SIFIRLAMA SATIRI: cümle tek kaynaktan (`gridResetText`); panel sayaç
// tutmaz, `drawSurface`ın yazdığı `panel.scene.gridResets`i okur.
import { gridResetText } from "./liveGridPlan.js";
// STANDART GÖSTERGE ŞERİDİ: üç ölçüm ekranı aynı beş yuvayı okur (tek sözlük).
import { paintIndicators } from "../app/screenIndicators.js";
// "Sığdır" onay/gerekçe cümlesi TEK kaynak (üç ekran aynı dili konuşur).
import { fitStatusText } from "../app/screenActionText.js";
// PAYLAŞILAN KAYIT DESTESİ: ad + kare eylemleri üç ekranda tek modülden.
import { currentDeckTarget, syncRecordingDeck } from "../recording/recordingDeck.js";
import {
  recordFolderButton,
  recordFolderOpenText,
  recordLibraryText,
  recordNoteText,
  recordRecentEntries,
  recordRecentNote,
  recordReplayTarget,
  recordStatusText,
} from "../device/sessionRecord.js";
// Kayıt biterken açılan SAHA ETİKETİ formunun kuralları (saf): görünürlük,
// girdi okuma, sonuç satırı. Etiketi Rust yazar (`saveRecordingLabel`) — panel
// dosya adı/JSON kurmaz.
import {
  labelFormNote,
  labelFormState,
  labelSaveText,
  parseLabelInput,
} from "../device/recordLabel.js";
import {
  fieldLabelSummary,
  fieldLabels,
  isTauriRuntime,
  loadSessionRecording,
  openSessionRecordingFolder,
  pickSessionRecording,
  saveFieldLabel,
  saveFileDialog,
  saveRecordingLabel,
  saveIdentityWindows,
  sessionRecordingLibrary,
} from "../api/tauri.js";
// KÖPRÜ: tablet → masaüstü kayıt komutu ve tablet tarafında kuyruk okuma.
import {
  createRelayCommandPoller,
  relayCommandBase,
  relayCommandNoteText,
  relayCommandsUrl,
  sendRelayCommand,
} from "./relayCommand.js";
import {
  FIELD_VERDICT_CONFIRMED,
  FIELD_VERDICT_REJECTED,
  fieldLabelMark,
  fieldLabelNoteText,
  fieldLabelRecord,
  fieldLabelSummaryText,
} from "./fieldLabels.js";
import { liveLevelingText } from "./levelOffsets.js";
import { noiseFloorText } from "./noiseFloor.js";
import { SESSION_EVENTS, deviceSession } from "../device/deviceSession.js";
// Canlı sinyal hattı (Rust): ölçüm ve cümle `device/magSignal`ten gelir —
// panel kendi eşiğini/sayısını kurmaz.
import { magSignalFeed, magSignalText } from "../device/magSignal.js";
import {
  HEADING_CARDINALS,
  headingCardinalFor,
  headingReferenceNoteText,
  manualHeadingVerification,
  parseHeadingReference,
} from "./headingReference.js";
// KAYIT KÜNYESİ: otomatik ve elle başlatma AYNI çözüm alanlarını kullanır.
import { resolveRecordCues } from "../device/recordCues.js";
import {
  deviceChannelMap,
  deviceMeasuredTrack,
  deviceMeterPoints,
  deviceDiffVoid,
  devicePositionNote,
  refreshPositionCalibration,
  saveDeviceFieldRoles,
  setDevicePositionCalibration,
  devicePositionShortNote,
  savedDeviceProfiles,
  savedFieldRoleMaps,
  startSessionRecording,
  stopSessionRecording,
  rotateSessionRecording,
  markRecordHeadingReference,
  markRecordCapture,
  subscribeStreamRows,
} from "../ui/deviceLink.js";
// AYRI KONUM MODÜLÜ: manyetik baş (#7–#9) + adım (#1–#3) → göreli konum.
// Kalibre X/Y sayacına bağlı DEĞİL; haritaya yalnız konum olarak uygulanır.
import {
  applyMagneticTrackToMap,
} from "../device/magneticPosition.js";
import { positionNote } from "../konum/positionFinder.js";
// KANAL SÖZLÜĞÜNE BAĞLI KONUM: ayrı modül. Girdiler paylaşılan sözlükten
// çözülür; eşleme yok/çelişkili ise konum uydurulmaz. Panel kural yazmaz.
import {
  channelPositionMeta,
  channelPositionNote,
  channelPositionReadout,
  channelPositionSignalsText,
  createChannelPosition,
} from "../konum/channelPosition.js";
// CANLI ARTIMLI KONUM: tek çağrı noktası `createLocalizer`; rapor (2B iz,
// belirsizlik, güven, kaynak, unknown, frame/insideFrame) localizer'dan gelir.
import { createLocalizer } from "../konum/localizer.js";
// ALAN: konum izinin ölçülen yayılımı — örnek sayısı alanı büyütmez.

// KANAL SEÇİMİ: 14 baytlık ikili çerçeve büyüklük ADI taşımıyor; operatör
// kanal→rol eşlemesini CANLI 3D'den yapar. Rol listesi `device/fieldRoles`,
// basım `live/liveChannelSelect` — panel kural yazmaz, yalnız bağlar.
import {
  LIVE_CHANNEL_ATTR,
  channelRowsKey,
  nextRoles,
  renderLiveChannelSelect,
} from "./liveChannelSelect.js";
// Kimlik testi: ÖLÇÜM kuralı `device/identityProbe`, KOŞU durumu `live/identityRun`.
// Panel yalnız bağlar/basar — eşik ya da adım mantığı burada yazılmaz.
import { probeBeamDepthM } from "./probeRadarView.js";
import { miniDepthView, miniHeadingText } from "./miniOverlay.js";
import { PROBE_LIMIT_NOTE } from "../device/identityProbe.js";
// Konum eşlemesi ÖLÇÜMÜ: kimlik koşumunun `shift_x`/`shift_y` pencereleri 1 m
// kaydırma talimatıyla koşuyor; karar `device/positionCalibration`te (panel
// eşleme seçmez, yalnız ölçülen satırı basar).
import { POSITION_SLIDE_DISTANCE_M, calibratePosition } from "../device/positionCalibration.js";
// KALİBRASYON KAYMASI: referans (önceki kabul) + artık (yeni ölçüm farkı).
// Karar `live/calibrationDrift`te; panel referansı saklar ve satırı basar.
import { calibrationFromMeasurement, lastTrackPoint } from "../device/positionTrack.js";
import { auditCalibrationDrift, calibrationDriftText } from "./calibrationDrift.js";
// HAM BAYT TEŞHİSİ: cihazdan gelen bildirimin KENDİSİ (bayt/metin/virgül) ile
// ayrıştırıcının ürettiği alan yan yana yazılır. Karar `device/rawFrame.js`te;
// panel ikinci bir "kim gönderdi" kuralı yazmaz.
import {
  latestRawFrame,
  rawFrameLine,
  resetRawFrame,
  subscribeRawFrame,
} from "../device/rawFrame.js";
import {
  acceptIdentityRows,
  cancelIdentityRun,
  createIdentityRun,
  finishIdentityRun,
  identityRunStatus,
  identityWindowsPayload,
  skipIdentityStep,
  startIdentityRun,
} from "./identityRun.js";
import {
  RADAR_CHANNEL_MONITOR_IDS,
  createChannelMonitorState,
  renderChannelMonitorDOM,
  resetChannelMonitorStats,
  tareChannelMonitor,
  togglePauseChannelMonitor,
  updateChannelMonitor,
} from "./channelMonitor.js";
import {
  CHANNEL_10_STEPS,
  channel10SummaryText,
  channel10Value,
  summarizeChannel10,
} from "./channel10Test.js";
import { recordingDeviceMapping } from "../device/deviceProfile.js";
import {
  LIVE_MODE_LIVE,
  LIVE_MODE_REPLAY,
  fillPercent,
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
import {
  normalisePlaybackSpeed,
  playbackIntervalMs,
  playbackSpeedText,
  frameCountOf,
  sessionPlaybackInfo,
} from "../recording/sessionPlayback.js";
// İKİNCİ PLAN: aynı kaydın adım ızgarası yolu (kural modülde, panel kurmaz).
import { stepGridPlan, stepGridPlanNote } from "./liveStepGridPlan.js";
import {
  PROBE_VIEW_MODES,
  RADAR_DISK_NAME,
  clearLivePool,
  clearLiveScene,
  clearLiveStructureFocus,
  clearStepGridOutline,
  clearLiveStructures,
  focusLiveStructures,
  hoverLiveStructure,
  facingStatusText,
  liveFacingState,
  liveSceneGroup,
  liveSensorTipM,
  liveStructureBodyPosition,
  liveStructuresGroup,
  placementNoteText,
  showLivePool,
  showLiveStructures,
  showSensorRay,
  showStepGridOutline,
  updatePlacementArrow,
} from "./liveScene.js";
import {
  poolFrameFromDeviceAxes,
  poolHeldNoteText,
  poolNoteText,
  subPoolFrames,
} from "./livePool.js";
import {
  LIVE_VISIBLE_ROW_LIMIT,
  analyzeLiveCells,
  liveAnalysisNoteText,
  liveLedgerSummaryText,
  liveRowLimitFor,
  liveRowLimitText,
  liveRowLimitToggleText,
  normaliseAutoAnalyzeInterval,
  shouldAutoAnalyze,
} from "./liveAnalysis.js";
// Birleştirme sınıfları (boşluk · tünel · oda · metal): doğrulama tek yerde.
import { normaliseMergeClasses } from "./metalInVoid.js";
// İZ BOŞLUĞU (köprü) + 2B HARİTA BİNDİRMESİ (iz + belirsizlik elipsi).
import { appendTrailEstimates, createTrailSmoother } from "./trackGapSmoothing.js";
import { bestPositionEstimate } from "./planOverlay.js";
// DTA KILAVUZU: panelin ÖLÇÜLEN durumundan tek satırlık sonraki adım.
// Cümle tek kaynaktan (`dtaGuide`), panel kendi kılavuz metnini yazmaz.
import { DTA_GUIDE_ID, dtaGuideText } from "./dtaGuide.js";
// TABLET: 3B sahne tam ekran düğmesi (masaüstünde gizli kalır).
import { bindStageFullscreen } from "./stageFullscreen.js";
// TABLET EKRANI: uyanık tutma + uygulama tam ekranı + yatay yön kilidi.
// 3B sahnenin tam ekranından AYRI; sahada eylem çubuğundan yönetilir.
import { bindTabletDisplay } from "./tabletDisplay.js";
// DESEN TUTARLILIĞI (teşhis): aynı satırın iki turdaki yerel hücre deseni.
// Kural `patternFollow`/`cellPattern`te (TEK kaynak); panel yalnız göstergeyi basar.
import { followPatternConsistency } from "./patternFollow.js";
import { PATTERN_CONSISTENCY_TITLE, patternCardModel } from "./cellPattern.js";
// RADAR HEDEF KİLİDİ: seçim + kadraj payı `liveRadarFocus`ta (TEK kaynak);
// panel yalnız kamerayı mevcut uçuş kuralıyla (`flyCameraTo`) taşır.
import { radarFocusTarget, radarLockApplies } from "./liveRadarFocus.js";
// TABLET YAYINI: masaüstü cihaz noktalarını köprüye basar, tarayıcı (tablet)
// aynı noktaları köprüden okur — tek veri yolu, ikinci çözücü yok.
import {
  RELAY_BAND_AGE_ID,
  RELAY_BAND_ID,
  RELAY_BAND_MAIN_ID,
  createRelayReader,
  relayBandModel,
  relayBaseUrl,
} from "./relayClient.js";
import { createAethonPublisher, aethonStatusText } from "./aethonPublish.js";
import { createRelayPublisher } from "./relayPublish.js";
// İşaret → SORGU: içine düşen ölçülmüş hücreler cihazın düşük-alan eşiğiyle
// karşılaştırılır. Kural/hesap modüldedir; panel yalnız basar.
import {
  VOID_DEPTH_BASIS_NOTE,
  VOID_EVIDENCE_HEAD,
  voidEvidenceLines,
  voidMarksEvidence,
} from "./liveVoidEvidence.js";
import { LIVE_VIEW_ANGLES, activeViewAngle } from "./liveViewAngle.js";
// HARİTA ÜSTÜ = ÇEKİM EKSENİ: eksen kanıtı TEK kez burada hesaplanır (2B + 3B).
import { scanUpRotation } from "./scanUp.js";
import {
  MINI_DEFAULT_MODE,
  MINI_DEFAULT_TURN_SEC,
  MINI_MODES,
  clampTurnSeconds,
  createLiveMiniView,
  miniMode,
  miniTurnText,
  miniViewNoteText,
  sliderFromTurnSeconds,
  turnSecondsFromSlider,
} from "./liveMiniView.js";
import { clampListCursor, listActivationKey, listNavigateKey, listTabIndex } from "./liveListNav.js";
import {
  formatDepthRange,
  formatObjectCounts,
  formatObjectRow,
  formatObjectScanPosition,
  formatObjectSize,
  normaliseDepthUnit,
  objectCardTitle,
  objectRows,
  targetKindText,
} from "../hybrid/objectSummary.js";
// AĞAÇ: birleşik gövde satırı + üyeleri; kapalı gövdenin üyeleri gizlenir.
import { objectTreeVisibleRows } from "../hybrid/objectTree.js";
import { preciousObjectText, preciousProbability } from "../hybrid/metalSignature.js";
// Odak kuralı TEK: kamera uçuşu uygulamanın kendi yolu (`viewer/labels`),
// derinlik hizası da HİBRİT satır odağıyla aynı sabitten (`sceneScale`).
// Çoklu seçimin derinlik/kamera kararı tek sahipte: `liveFocusCamera`.
import {
  FLY_CAMERA_DEFAULT_HEIGHT_SCALE,
  clearSelectionMarker,
  flyCameraDistance,
  flyCameraTo,
  flyCameraToPose,
} from "../viewer/labels.js";
import { focusLevelY } from "../hybrid/sceneScale.js";
import { focusCameraForDepths, frameFitDistanceM } from "./liveFocusCamera.js";
// SAHA (K3): kart şeridinde tekrar dokunuş odağı DÜŞÜRMEZ — karar tek yerde
// (`fieldCards`), panel kendi dokunma kuralını yazmaz.
import { fieldCardTapMode } from "./fieldCards.js";
// SAHA (K4): seçili tespitin kerteriz/menzil şeridi 3B'nin üstünde. Metin
// tespitin `range.text`i, ok açısı aynı kerterizdir — karar `fieldBearing`te.
import {
  FIELD_BEARING_ID,
  FIELD_BEARING_NEEDLE_ID,
  FIELD_BEARING_TEXT_ID,
  fieldBearingModel,
} from "./fieldBearing.js";
import {
  DEFAULT_GUIDANCE_BANDS,
  GUIDANCE_BAND_KEYS,
  GUIDANCE_ID,
  guidanceBandsFromLimits,
  guidanceModel,
  bandDistribution,
  bandLimitsFromQuantiles,
  distributionText,
  guidanceTuneNoteText,
  normaliseGuidanceBands,
  normaliseGuidanceSamples,
  targetLockBadge,
} from "./targetGuidance.js";
// CİHAZ YÖNÜ (ÖLÇÜLMÜŞ BAŞ): 12 kanallı satırın ivme (#1–#3) + pusula (#7–#9)
// örnekleri `headingIndicator` kapılarına gider; açı/işaret kuralı TEK yerde
// (`live/heading`). Panel kendi atan2/açı hesabını YAZMAZ.
import {
  createHeadingTracker,
  headingDrawKey,
  headingSampleFromRow,
  headingTrackerFeed,
  manualDeviceFacing,
} from "./heading.js";
// Baş tazeliği köprü bayatlığıyla AYNI eşikten okunur (ikinci bir süre yazma).
import { RELAY_STALE_MS } from "./relayClient.js";
// OBJE KİLİDİ: kilit kararı saf modülde (`live/targetLock`); panel yalnız
// çağırır — ikinci bir eşleştirme/eşik burada yazılmaz.
import { lockFrom, lockTarget, verticalOffsetM, TARGET_LOCK_PREDICT_DEFAULT } from "./targetLock.js";
// KİLİT GÜNLÜĞÜ: kilit yalnız DEĞİŞTİĞİNDE tek satır "ne oldu?" (`live/lockLog`).
import { lockChangeText } from "./lockLog.js";
// GÜNLÜK YUVASI: depo yuvanın kendi metnidir; yazma tek adaptörden (`lockLogView`).
import { writeLockLog } from "./lockLogView.js";
// Kilidin konum çerçevesi için (yaklaşma sesi eşleştirmesi) — ikinci kilit kuralı yok.
import { targetPosition } from "./targetLock.js";
// YAKLAŞMA SESİ: karar `targetProximity`, çıkış `proximityAudio` — panel
// ikinci bir eşik/bip kuralı yazmaz.
import {
  PROXIMITY_ON_PHRASE,
  PROXIMITY_TICK_MS,
  createProximityChannel,
  createProximitySession,
  proximityCue as proximityCueForMeasure,
  proximitySessionText,
  proximityTuningText,
} from "./targetProximity.js";
import { proximityAudio } from "./proximityAudio.js";
import { rangeBetween } from "../hybrid/targetRange.js";
import { fieldModeOn } from "../app/fieldMode.js";
import { bindRelayPairing } from "./relayPairing.js";
import { depthScaleForFocus } from "./liveDepthScale.js";
// SEÇİM ÇERÇEVESİ: seçili gövdenin ekran sınırı (köşe parantezleri) — hesap
// saf modülde (`liveSelectionFrame`), çizim bu dosyada tek yerde.
import { selectionScreenRects } from "./liveSelectionFrame.js";
// HUD/odak ölçeği zinciri TEK yerde: KAYIT ANALİZİ ve 3D RADAR da buradan.
import { showStageDepthFocus } from "../ui/stageDepthFocus.js";
import {
  clearStageDepthFocus,
  setStageDepthFocus,
  setStageFootTargets,
  setStageHudVisible,
  syncStageHudFromSurface,
  setStageTargetLock,
} from "../ui/stageHud.js";
import { setStatus } from "../app/status.js";
import { renderLivePlan, renderLivePolar } from "../ui/livePlanView.js";
import { renderLiveSeries } from "../ui/liveSeriesView.js";
import { LIVE_SERIES_SUB } from "./liveSeries.js";
import { POLAR_SCENE_OFF_NOTE } from "./livePolar.js";

/**
 * 2B haritanın okuma kipi — TEK kaynak (düğme/markup bu adları okur).
 *
 * `metric`: `#2/#3` metre koordinat (bugünkü kartezyen harita).
 * `polar`: aynı iki sayı YÖN — açı `atan2(#3,#2)`, yarıçap ölçülen |B|
 * (`ui/live/livePolar.js`).
 */
export const PLAN_MODES = Object.freeze({ METRIC: "metric", POLAR: "polar" });

/** Kip başına harita kartı alt başlığı (panel cümleyi buradan yazar). */
const PLAN_MODE_SUB = Object.freeze({
  [PLAN_MODES.METRIC]: "üstten · imleç son ölçüm",
  [PLAN_MODES.POLAR]: "yön · yarıçap |B|",
});

/** Akış yoklaması: cihaz verisi ~300 ms'de bir gelir; daha sık bakmak boşa iş. */
const LIVE_TICK_MS = 250;

/**
 * HIZLI KANIT PENCERESİ (ms) — baş sıçramasından sonra köprü her turda yoklanır.
 * 800 ms'lik olağan yoklama sıçrama eşiğini (6 örnek) 4,8 s'ye uzatıyordu;
 * tur başına yoklama ~1,5 s. Pencere kısa: sonra olağan aralığa dönülür.
 */
const HEADING_BURST_MS = 3000;
/** Hızlı kanıt YOKLAMA aralığı (ms): 6 örnek ~0,8 s'de dolar. */
const HEADING_BURST_POLL_MS = 120;

/**
 * Monitörü İKİ YÜZEYE de basar: CANLI 3D kartı + RADAR sekmesindeki kart.
 * Tek durum (`panel.channelMonitor`), tek çizim fonksiyonu; fark yalnız kimlik
 * kümesidir. İkinci bir monitör durumu/hesabı YOK.
 */
function renderChannelMonitors(doc = globalThis.document) {
  renderChannelMonitorDOM(doc, panel.channelMonitor);
  renderChannelMonitorDOM(doc, panel.channelMonitor, RADAR_CHANNEL_MONITOR_IDS);
}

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
  /** AĞAÇ: açık gövde numaraları (varsayılan boş = hepsi kapalı). */
  expandedBodies: new Set(),
  /** Ağaç açma/kapama sayacı — görünür satır önbelleği bunu da okur. */
  expandedVersion: 0,
  /** 12 Kanal Gerçek Zamanlı Teşhis Monitörü durumu (`channelMonitor.js`). */
  channelMonitor: createChannelMonitorState(),
  /** Lidar + eğimden sensör yüksekliği (kayan pencere; yalnız gösterilir). */
  sensorHeight: createSensorHeightTracker(),
  /** Köprüden uygulanan son teşhis satırının zamanı (aynı satır iki kez yazılmaz). */
  relayRowAt: null,
  /** Köprü kayıt künyesinin son yazılan hâli (DOM her turda yeniden yazılmaz). */
  relayRecordKey: "",
  /** Büyük bağlantı bandının son basılan hükmü (aynı metin her turda yazılmaz). */
  relayBandKey: "",
  /**
   * TEŞHİS: ayrıştırıcının ürettiği SON satır (ham baytla karşılaştırılır).
   * Karşılaştırma `rawFrame.rawFrameLine`ta; burada yalnız son satır tutulur.
   */
  lastRawParsed: null,
  /** CANLI yol: cihazdan son okunan noktalar (`liveFeed`). */
  live: emptyFeed(),
  /** Manyetik baş + adım izleyicisi — localizer sarmalayıcısı (kalibrasyon istemez). */
  magneticTracker: createLocalizer(),
  /** Son manyetik konum anlık görüntüsü (harita bunu okur). */
  magneticPosition: null,
  /** AYRI KONUM MODÜLÜ: kanal sözlüğüne bağlı izleyici + son rapor. */
  channelPositionTracker: null,
  channelPosition: null,
  channelPositionRows: 0,
  channelPositionKey: "",
  /**
   * OYNATMANIN manyetik konumu — canlı alandan AYRI. Oynatma bitince mod
   * canlıya döner; kaydın izi canlı ızgaraya karışmasın diye bu alan okunmaz.
   */
  replayMagneticPosition: null,
  /** Anlık görüntüyü her satırda kopyalamamak için satır sayacı. */
  magneticRows: 0,
  /**
   * CİHAZ YÖNÜ ÖRNEKLERİ — 12 kanallı satırın ivme (#1–#3) + pusula (#7–#9)
   * çiftleri (son `HEADING_SAMPLE_LIMIT` satır). Baş KAPIDAN geçerse
   * `deviceHeading` yazılır; geçmezse `deviceHeading` `ok:false` + gerekçe taşır
   * ve panel hiçbir yerde uydurma açı göstermez.
   */
  headingSamples: [],
  /** Son ÖLÇÜLEBİLİR baş (derece) — sıçrama karşılaştırmasının referansı. */
  headingLastDeg: null,
  /** Büyük açı sıçraması görüldü mü? (true: hızlı kanıt eşiği geçerli) */
  headingJump: false,
  /** Hızlı kanıt penceresinin sonu (ms) — bu süre boyunca köprü her turda yoklanır. */
  headingBurstUntil: 0,
  /** Ölçülen baş (headingIndicator çıktısı) — yoksa null (nokta yolu okunur). */
  deviceHeading: null,
  /** Baş örneğinin son geldiği an (ms) — bayat baş TAZE gibi yazılmaz. */
  deviceHeadingAt: 0,
  /**
   * ELLE CİHAZ YÖNÜ (0..360) — operatörün verdiği açı; `null` = yok.
   * ÖLÇÜM DEĞİLDİR: taze/bayat sensör verisini beklemez, kayıt kanıtına
   * (`cues.headings`) ve yönlendirme cümlesine girmez; yalnız sahne okunu çizer.
   */
  manualHeadingDeg: null,
  /** 3B radar konum katmanına son yayınlanan izin imzası (aynı iz tekrar kurulmaz). */
  radarPositionKey: "",
  /** OYNATMA yolu: yüklenmiş kayıt (null = yüklü kayıt yok; `liveRecording`). */
  recording: null,
  /** EKRAN: en son çizilen çerçeve/kaynak + hücreler + kadraj (`liveSurface`). */
  scene: emptySurface(),
  /** ANALİZ: 🔎 Analiz'in anlık görüntüsü (`liveAnalysis`; null = koşmadı). */
  analysis: null,
  /** "ÜZERİNE İNŞA" önerileri: tespit değil, `buildUp` çıktısı (null = yok). */
  buildUp: null,
  /** Otomatik tekrar kapısı: aynı öneri iki ardışık analizde görülmedikçe çizilmez. */
  buildUpGate: createBuildUpStabilityGate(),
  /**
   * TESPİT DEFTERİ: yakalanan tespit sonraki tazelemede kaybolmaz
   * (`liveDetectionLedger`). Sahne/tur sıfırlanınca boşaltılır.
   */
  ledger: createDetectionLedger(),
  /**
   * TESPİT İZİ: kare-kare süreklilik (kimlik/yaş/güven, onay penceresi,
   * konum+kanıt eşleştirmesi). Liste ve sahne bu izlerden okunur; defter yalnız
   * desen karşılaştırmasının tur sayacını taşır.
   */
  tracker: createDetectionTracker(),
  /**
   * KONUM KESTİRİMİ: iz kimliği → ölçüm geçmişi. Takip/ledger sıfırlanınca
   * o da sıfırlanır (eski taramanın konumu yeni sahneye taşınmaz).
   */
  positionEstimator: createPositionEstimator(),
  /**
   * İZ GEÇMİŞİ (0.4.783): her turun ÖLÇÜLEN konum kestirimleri iz başına
   * birikir; 2B harita boşlukları köprüleyip kesintiyi bölerek çizer. Kural
   * `live/trackGapSmoothing`te — panel yalnız durumu taşır.
   */
  trailSmoother: createTrailSmoother(),
  /** Haritadaki belirsizlik elipsinin kaynağı: en güvenli konum kestirimi. */
  trailEstimate: null,
  // Desen izleme durumu: profil haritası tur başına YENİLENİR (panel yalnız taşır).
  patternProfiles: null,
  patternTexts: null,
  // Kart için iki tur birlikte (`followPatternConsistency.pairs`) + açık kart.
  patternPairs: null,
  patternCardId: null,
  patternSource: null,
  /**
   * Eş zamanlı analizin son koşum anı (ms). Aralık/kapı kuralı tek yerde
   * (`liveAnalysis.shouldAutoAnalyze`); burada yalnız zaman damgası taşınır.
   */
  autoAnalyzedMs: null,
  /**
   * Son analiz turunun ÖLÇÜLEN toplam süresi (ms) — duyarlı bütçenin girdisi.
   * `null` = ölçüm yok; bütçe devreye girmez, seçilen aralık aynen kalır.
   */
  analysisCostMs: null,
  /**
   * Operatörün kamera açısı TERCİHİ (`liveViewAngle` kimliği; null = otomatik).
   * Kadraj kurulurken okunur; EKRANDAKİ açı bundan değil KAMERADAN ölçülür
   * (`renderViewAngle`) — sahneyi elle döndüren operatöre "seçili" denmez.
   *
   * Başlangıç OTOMATİKTİR: ilk kadrajı `viewFit.planDirectionFor` kurar ve
   * hedef dikey doluluğu tutan EN YATIK açıyı seçer — yani sahne kendiliğinden
   * yan/kesit görünümde ekrana oturur. Sabit bir varsayılan açı yazmak planı
   * atlatır (sabitlenmiş harita yönü ve doluluk ölçümü devre dışı kalır).
   */
  viewAngle: null,
  /** Sağ panel 3B önizlemesi: kip + görünüm (TEMBEL kurulur, sekme açılınca). */
  miniMode: MINI_DEFAULT_MODE,
  // Tur süresi (sn): kullanıcı tercihi, `bindLivePanel`de bellekten geri yüklenir.
  miniTurnSec: MINI_DEFAULT_TURN_SEC,
  miniView: null,
  miniError: null,
  /** Mini HEDEF kamerasının baktığı tespit (`radarFocusTarget` seçimi). */
  miniTarget: null,
  /** TARAMA GEÇİŞ PLANI (P1): operatör BEYANI — ölçüm değil (`scanPlan`). */
  scanPlan: createScanPlan(),
  /** DTA durum yayınının monoton tur sayacı (panel içi; ikinci depo yok). */
  stateRevision: 0,
  /** HEDEF ODAK PENCERESİ (P2): yalnız liste süzgeci; analiz tüm sahnede koşar. */
  focusWindow: null,
  /**
   * OTONOM TARAMA: operatörün işaretlediği TEK bulgu + ayrıntılı geçiş planı.
   * Seçim analiz turunda sıfırlanır; işaret operatör temizleyene kadar KALIR
   * (hedefe yürüyüş 2,5 s'lik analiz turundan uzun sürer).
   */
  autoSurvey: createAutoSurvey(),
  surveyPlan: refinePlan(null),
  /**
   * SICAK/SOĞUK örneği: işaretli hedefin SON menzil ölçümü + hangi hedefe ait
   * olduğu (hedef değişince karşılaştırma sıfırlanır — iki bulgunun mesafesi
   * kıyaslanmaz). Karar `autoSurveyPlan.rangeTrend`te.
   */
  surveyNavTarget: null,
  surveyNavKey: null,
  surveyNavSample: null,
  surveyNav: null,
  /** GEÇİŞ ŞERİTLERİ (P1): beyan aralıkları (hücre uzayı) — çizim `livePassBands`. */
  passBands: [],
  /**
   * 3B önizleme kutup kipi yüzünden DURDURULDU mu? Açıkken dönüşte aynı
   * görünüm yeniden başlatılır (yeni GL bağlamı açılmaz).
   */
  miniPaused: false,
  /** 2B harita kipi: metre (kartezyen) ya da kutup (yön) — `PLAN_MODES`. */
  planMode: PLAN_MODES.METRIC,
  /**
   * SAHA ETİKETLERİ: `key → verdict` (✓ doğrulandı / ✗ reddedildi).
   *
   * Tek sahibi Rust'tır (`field_labels.json`); bu kutu onun bellekteki
   * görünümüdür — panel yalnız yazdıktan sonra tazeler. Anahtar kayıt adı +
   * 0,1 m konumdur (`fieldLabels.fieldLabelKey`), yani aynı yer tek satır.
   */
  labels: new Map(),
  /** Saha etiketi satırının son cümlesi (kaydedildi/hata); boş = varsayılan. */
  labelNote: "",
  /**
   * Depodaki etiketlerin ÖZETİ (`field_labels::summary`: yol + sayılar).
   * Rust yazar, panel yalnız biçimler; `{error}` = okunamadı.
   */
  labelSummary: null,
  /**
   * 2B haritanın son çizim anahtarı (`renderPlanMap`). Aynı hücre/nokta/
   * çerçeveyle 300 ms'lik turda yeniden çizmek boşa iş olurdu; anahtar
   * değişince çizilir. Sahne temizlenince `""`e döner.
   */
  planKey: "",
  /** SEÇİLİ satırların tespit indeksleri ([] = seçim yok; sıra = seçim sırası). */
  selectedIndices: [],
  /** Aralık seçiminin ÇAPASI: listedeki DOM sırası (`null` = çapa yok). */
  selectionAnchor: null,
  /** KLAVYE imlecinin listedeki SIRASI (DOM sırası, tespit indeksi değil). */
  listFocusIndex: null,
  /** Odaktan ÖNCEKİ kamera pozu (seçim bırakılınca oraya dönülür). */
  focusReturn: null,
  /** 🎯 OTOMATİK KADRAJ açık mı (tercih `uiMemory.liveAutoRefit`; varsayılan AÇIK). */
  autoRefit: true,
  /** Son otomatik kadrajın içerik imzası — aynı içerik iki kez kadrajlanmaz. */
  autoRefitSignature: "",
  /** Son otomatik kadrajın zamanı (ms) — `AUTO_REFIT.minIntervalMs` kapısı. */
  autoRefitAt: 0,
  /** Son otomatik kadraj kararının sebebi (`autoRefit.shouldAutoRefit`) — teşhis. */
  autoRefitReason: "",
  /** Son YUMUŞAK kadrajın zamanı (ms) — operatör hareketinin ondan sonra olup olmadığı. */
  lastFramedMs: 0,
  /** Otomatik kadrajın tükettiği son operatör hareketi (ms) — aynı hareket iki kez kurulmaz. */
  lastAutoRefitGesture: 0,
  /** Kamera durunca koşacak bekleme zamanlayıcısı (tek zamanlayıcı). */
  autoRefitTimer: null,
  /** Panelde görünen otomatik kadraj satırı (`live-refit-note`). */
  refitNote: "",
  /** Operatörün son KAMERA hareketi (controls `start`/`end`) — ms. */
  lastGestureMs: 0,
  /** Kamera hareketi dinleyicisinin bağlı olduğu controls (çift bağlama yok). */
  gestureBound: null,
  // Girdi kaynakları: varsayılanlar cihaz köprüsü + Rust komutu; başsız test
  // GERÇEK panel yolunu koşabilmek için kendi okuyucularını verir (ikinci bir
  // akış/okuma yolu yazılmaz).    // Operatör metrajı verilmişse sıra ızgarası O metrajın içine kurulur.
    readPoints: () => liveMeterPoints(),
  // Nokta okuyucusunun BİRİM kanalı: verilirse menzil birimi oradan okunur
  // (başsız test gerçek yolun metre dalını aynı seam'den koşar). Verilmezse
  // birim kanıtı kendi kanalından gelir (`probeRangeUnit`).
  readRangeUnit: null,
  // Kanal seçicisinin okuma/yazma kapıları (tek depo: `deviceLink`). Başsız
  // test kendi depolarını verir; panel ikinci bir eşleme deposu açmaz.
  readChannelMap: deviceChannelMap,
  saveChannelRoles: saveDeviceFieldRoles,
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
  // Saha etiketi deposu: yazma/okuma Rust komutları (tek depo); başsız test
  // kendi deposunu verir — dosyaya yazılmaz.
  saveLabel: saveFieldLabel,
  readLabels: fieldLabels,
  readLabelSummary: fieldLabelSummary,
  // Klasör açıcı: varsayılan Rust komutu (yol tek kaynaktan gelir); başsız test
  // kendi açıcısını verir — gerçek dosya gezgini açılmaz.
  openFolder: null,
  library: null,
  /**
   * Kimlik koşumundan ÖLÇÜLEN konum eşlemesi (1 m kaydırma pencereleri).
   * Koşu başlarken/iptalde temizlenir; karar modülden gelir.
   */
  positionCalibration: null,
  /**
   * KALİBRASYON KAYMASI: referans (önceki kabul edilen ölçüm) ve son denetim.
   * Referans yoksa kayma HESAPLANMAZ; ilk kabul edilen ölçüm taban olur.
   */
  calibrationBaseline: null,
  calibrationDrift: null,
  /**
   * Pencerelerin YAZILDIĞI tam yol (`identity_export`); yazım diyalogsuz olduğu
   * için operatör kaybolmaz. Yeni koşu/iptal temizler — eski koşunun yolu
   * yeni ölçümmüş gibi okunmasın.
   */
  identityWindowsPath: "",
  // Sağ panel 3B görünüm kurucusu (varsayılan `liveMiniView.createLiveMiniView`).
  createMiniView: null,
  /**
   * Elle boşluk çiziminin son cümlesi (ret/hata); boş = varsayılan not.
   * İşaretlerin KENDİSİ `liveVoidDraw`te tutulur — burada ikinci bir depo yok.
   */
  voidNote: "",
  /**
   * İşaretlerin CİHAZ VERİSİ kanıtı (`liveVoidEvidence.voidMarksEvidence`):
   * işaret başına hücre/medyan/eşik ve hüküm. null = henüz hesaplanmadı;
   * depo `liveVoidDraw`te kalır, burada yalnız sonuç tutulur.
   */
  voidEvidence: null,
  /** Kanıtın son hesap anahtarı (işaret/hücre/eşik değişmediyse yeniden hesap yok). */
  voidEvidenceKey: "",
  /**
   * KİMLİK TESTİ koşusu (`live/identityRun`): beş adımın pencereleri AYRI tutulur,
   * sonuç ölçümden gelir (`identityProbe`). Satırlar musluktan yazılır; panel
   * karar vermez.
   */
  identity: createIdentityRun(),
  /** Tam adım listesi: ilk bağlamadaki kutudan alınır (seçimlik koşu tabloyu daraltmasın). */
  identityFullSteps: null,
  /** Seçili adım kimlikleri (null = hepsi seçili). */
  identitySelection: null,
  /** Son basılan durum satırı (boşuna yeniden basım yok). */
  identityText: "",
  /**
   * 3B CANLI SAHNE GÖRÜNÜM KIPI: `PROBE_VIEW_MODES.PROBE_RADAR` (varsayılan,
   * kavisli şerit yerine 3B sanal prob + zemin radar diski) ya da
   * `PROBE_VIEW_MODES.GRID` (klasik ızgara/şerit görünüm).
   * Değiştiren tek yer: `btn-live-mode-radar` / `btn-live-mode-grid` butonları.
   */
  sceneMode: PROBE_VIEW_MODES.PROBE_RADAR,
  /**
   * ÇEKİM KİPİ (`captureMode.SHOT_MODES`): analiz ALANINI belirler.
   * sabit → operatörün girdiği tarama alanı; hareketli → ulaşılan en uzak
   * nokta; hedef → kilitli hedefe kadar. Kural tek yerde (`resolveShotArea`).
   */
  shotMode: SHOT_MODES.FIXED,
  /** SABİT çekimin girdiği tarama alanı (en × boy m); girilmemişse `null`. */
  shotArea: null,
  /** Son basılan çekim-kipi cümlesi (aynı metin yeniden yazılmaz). */
  shotNoteText: "",
  /**
   * ÇİZİLEN alanın anahtarı (kaynak + en/boy): hedef kilidi kurulunca ya da
   * bırakılınca alan değişir. `refreshShotFrameNow` bu anahtarı karşılaştırır —
   * farklıysa kare YENİ SATIR BEKLEMEDEN yeniden kurulur, aynıysa boşa çizilmez.
   */
  shotFrameKey: "",
  // Kilitli hedefin anahtarı: aynı hedefe her turda yeniden uçulmaz.
  radarFocusKey: null,
  /** Radar kilidinin kurulduğu an (ms) — kilit çözülürken operatör hareketi
   * bu andan SONRA mıydı diye bakılır. */
  radarLockAt: 0,
  /**
   * Son hover'ın ait olduğu analiz: yeni analiz yeni gövde nesneleridir —
   * imlecin üstündeki gövde iddiası taşınmaz (imleç/çip/vurgu bırakılır).
   */
  hoverAnalysis: null,
  /**
   * GÖRÜNEN satır süzgeci önbelleği: hover kare başına `visibleAnalysisRows`
   * çağırıyor; süzgeç tüm satırlar için `detectionInWindow`ı yeniden koşmasın.
   * Anahtar analiz + pencerenin KİMLİĞİdir (içerik karşılaştırması yok).
   */
  visibleRowsCache: null,
  /**
   * "Tümünü göster": görünür satır sınırı KAPALI (gizlenen tespitler listeye
   * girer ve seçilebilir). Yalnız gösterim — analiz değişmez.
   */
  showAllRows: false,
};

/** Sekme gerçekten açık mı? (rail `body[data-module]` yazar — ikinci durum yok.) */
function liveTabActive() {
  return document.body?.dataset?.module === "live";
}

/**
 * RADAR sekmesi: ölçüm hattı burada da koşar (harita ve tespitler aynı
 * analizden gelir). Kamera/kadraj yine YALNIZ canlı sekmede çalışır.
 */
function radarTabActive() {
  return document.body?.dataset?.module === "radar";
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
 * SABİT ÇEKİM KİPİ (varsayılan): cihaz sabit, sensör el ile taranıyor.
 * Bu kipte sensör hareketi cihazın konumu diye okunmaz: adım izi atlanır,
 * 2B harita sensör iziyle değiştirilmez, alan yalnız operatör metrajıdır.
 */
function fixedScanNow() {
  // Oynatma kaydın kendi planını oynatır: çekim kipi orada uygulanmaz.
  if (recordingMode(panel.recording) === LIVE_MODE_REPLAY) return false;
  return normaliseShotMode(panel.shotMode) === SHOT_MODES.FIXED;
}

/**
 * CANLI ALAN ÇERÇEVESİ — ölçü gelse de alan örnek sayısıyla büyümesin.
 *
 * Konum kanalı reddedildiğinde noktalar tarama sırası ızgarasına düşer; ızgara
 * çerçevesi verilmezse 1 hücre = 1 m kabul edilip 13 bin ölçüm ~115 × 116 m
 * alan üretiyordu. Artık çerçeve konum modülünün izinden okunur; iz yoksa
 * operatör metrajı (eski davranış) korunur.
 */
function liveStepFrame() {
  // ÇEKİM KİPİ alanı belirler (tek karar `captureMode.resolveShotArea`):
  // sabit → girilen tarama alanı; hareketli → izin ulaştığı en uzak nokta;
  // hedef → kilitli hedefe kadar. Karekök/örnek sayısı alan ÜRETMEZ.
  const area = resolveShotArea({
    mode: panel.shotMode,
    declared: panel.shotArea,
    track: panel.magneticPosition,
    target: shotTargetPoint(),
  });
  return { frame: area.frame, source: area.source };
}

/** Kilitli hedefin ALAN düzlemi konumu (x · y metre) — yoksa `null`.
 *  Tespit konumu `x`/`z` alanında yazılır (`z` = ikinci eksen); nokta
 *  sınırları `x`/`y` okur, bu yüzden burada ad çevrilir, ölçü değişmez. */
function shotTargetPoint() {
  const pos = panel.targetLock?.position;
  if (!pos) return null;
  const x = Number(pos.x);
  const y = Number(pos.z);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/** Paneldeki en/boy kutuları → geçerli tarama alanı (yoksa `null`). */
function shotAreaInputs() {
  const read = (id) => Number(String($(id)?.value ?? "").replace(",", "."));
  return shotAreaFrame({ widthM: read("live-shot-width"), lengthM: read("live-shot-length") });
}

/** Canlı noktaları alan çerçevesiyle okuyan TEK yol (harita · 3B · radar · yayın). */
function liveMeterPoints() {
  const fit = liveStepFrame();
  return deviceMeterPoints({
    frame: fit.frame,
    frameSource: fit.source,
    box: surveyBox(panel.scanSurvey),
    // SABİT kipte adım izi (`liveTrackPoints`) atlanır → sıra ızgarası.
    fixedDevice: fixedScanNow(),
  });
}

/**
 * Önceki yüklemede SEÇİLMİŞ harita yönü (arayüz belleği) — harita kayıtlar
 * arasında dönmesin. Kayıt yoksa `null` (seçim serbest: `viewFit` adayları).
 */
function pinnedPlanAzimuth() {
  return readUiMemory().livePlanAzimuth || null;
}

/**
 * Harita üstü = çekim ekseni tercihi (arayüz belleği).
 *
 * Yalnız `true` açıktır. Eksen ölçüm sırasından çıkar (`live/scanUp`); kanıt
 * yoksa harita dönmez ve hiçbir şey yazılmaz.
 */
function scanUpOn() {
  return readUiMemory().liveScanUp === true;
}

/**
 * 2B haritanın GERÇEKTEN çizdiği nokta listesi — TEK kaynak (harita + 3B ekseni).
 *
 * Manyetik iz yolu (konum çifti reddedildiğinde) haritanın imlecini/izini
 * `applyMagneticTrackToMap`ten kurar; bu durumda harita `panel.scene.points`i
 * DEĞİL manyetik listeyi çizer. Eksen de çizilen listeden doğmalı, yoksa 2B ile
 * 3B farklı kanıta dönerdi — bu yüzden liste seçimi burada BİR kez yapılır.
 */
function planDrawPoints() {
  const drawnPoints = Array.isArray(panel.scene?.points) ? panel.scene.points : null;
  const points = drawnPoints && drawnPoints.length > 0 ? drawnPoints : planPoints();
  const magneticPosition = magneticPositionNow();
  const magneticMap = applyMagneticTrackToMap(magneticPosition, {
    frame: panel.scene?.frame || null,
    origin: panel.scene?.stats?.origin || null,
  });
  const magneticPoints = magneticMap?.ok ? magneticMap.points : null;
  const legacyRejected = !legacyPositionMeasuredNow();
  // SABİT kipte harita sensör iziyle DEĞİŞTİRİLMEZ: noktalar sıra ızgarasıdır.
  const magneticActive = legacyRejected
    && !fixedScanNow()
    && Array.isArray(magneticPoints)
    && magneticPoints.length > 0;
  const mapPoints = magneticActive ? magneticPoints : points;
  return {
    points,
    mapPoints,
    magneticActive,
    magneticPosition,
    mapNote: fixedScanNow()
      ? [FIXED_DEVICE_NOTE, positionNote(magneticPosition)].filter(Boolean).join(" · ")
      : (magneticActive ? positionNote(magneticPosition) : devicePositionShortNote()),
    last: mapPoints[mapPoints.length - 1] || null,
  };
}

/**
 * ÇEKİM EKSENİ KANITI — TEK HESAP.
 *
 * 2B harita ve 3B azimut AYNI nesneyi okur (`live/scanUp.scanUpRotation`);
 * panel ikinci bir eksen kuralı yazmaz. Kanıt yoksa `active:false` döner ve
 * iki görünüm de hiçbir şey yazmaz.
 */
function scanUpEvidenceNow() {
  return scanUpRotation(planDrawPoints().mapPoints, { enabled: scanUpOn() });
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
  if (source === "declared") {
    // SABİT çekim: çerçeve operatörün girdiği tarama alanıdır. "Ölçüldü"
    // denmez; satır kaynağı yazar (`liveFrameNoteText` aynı kimliği tanır).
    return { frame, source: "declared" };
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

/**
 * CANLI kanal seçicisi — alan listesi/eşleme değişmedikçe yeniden basılmaz
 * (`channelRowsKey`): her turda DOM kurmak açık listeyi kapatıyordu.
 * Veriyi `panel.readChannelMap`ten okur (varsayılan `deviceLink.deviceChannelMap`).
 */
let _channelKey = "";
function renderChannelSelect() {
  const reader = panel.readChannelMap;
  if (typeof reader !== "function") return;
  let map;
  try {
    map = reader() || {};
  } catch (e) {
    return;
  }
  const state = {
    fields: Array.isArray(map.fields) ? map.fields : [],
    roles: map.roles && typeof map.roles === "object" ? map.roles : {},
    deviceKey: String(map.deviceKey || ""),
  };
  const key = channelRowsKey(state);
  if (key === _channelKey) return;
  _channelKey = key;
  renderLiveChannelSelect(document, state);
}

// ── AYRI KONUM MODÜLÜ: kanal sözlüğü kapısı + canlı kart ──
// Eşleme/alan listesi değişince izleyici yeniden kurulur; her satır modüle
// gider, kart 10 satırda bir tazelenir. Eksik/çelişkili eşlemede modül
// `ok:false` döner ve kart "konum hesaplanamıyor" + eksik girdiyi yazar.
function readChannelPositionMap() {
  try {
    const map = panel.readChannelMap?.() || {};
    return {
      fields: Array.isArray(map.fields) ? map.fields : [],
      roles: map.roles && typeof map.roles === "object" ? map.roles : {},
      deviceKey: String(map.deviceKey || ""),
    };
  } catch (e) {
    return { fields: [], roles: {}, deviceKey: "" };
  }
}

function ensureChannelPosition(map) {
  const key = channelRowsKey(map);
  if (!panel.channelPositionTracker || key !== panel.channelPositionKey) {
    panel.channelPositionKey = key;
    panel.channelPositionRows = 0;
    panel.channelPositionTracker = createChannelPosition({ fields: map.fields, roles: map.roles });
    panel.channelPosition = panel.channelPositionTracker.snapshot();
    renderDevicePosition();
  }
  return panel.channelPositionTracker;
}

function feedDevicePosition(values) {
  if (!Array.isArray(values) || !values.length) return;
  // CİHAZ YÖNÜ: aynı ham satırın ivme + pusula üçlüleri baş halkasına girer.
  // Ölçüm/kapı kararı `ui/live/heading`te; panel yalnız örneği taşır.
  pushHeadingSample(values);
  const tracker = ensureChannelPosition(readChannelPositionMap());
  tracker.pushRow(values);
  panel.channelPositionRows += 1;
  // Hatalı eşlemede ilk satırda, sağlıklı akışta 10 satırda bir bas.
  const mapping = tracker.mapping;
  if (panel.channelPositionRows === 1 || panel.channelPositionRows % 10 === 0 || (mapping && mapping.ok === false)) {
    panel.channelPosition = tracker.snapshot();
    renderDevicePosition();
  }
}

/**
 * 12 kanallı ham satırdan ÖLÇÜLMÜŞ BAŞ — örnek halkası + kanıt kapısı.
 *
 * Kaynak: aynı satırın #1–#3 ivmesi (yerçekimi) + #7–#9 pusulası; sıra
 * `headingSampleFromRow`da (belgelenmiş akış sırası) tek yerde. Örnek
 * eklendikçe `headingIndicator` kapıları (alan DC/SD, yerçekimi CV, örnek
 * sayısı) koşar; kapı geçmezse `deviceHeading.ok === false` ve gerekçe taşınır.
 */
let _headingBurst = null;

/**
 * HIZLI KANIT YOKLAMASI — baş sıçramasından sonra köprü 120 ms'de bir yoklanır
 * ve gelen satır HEMEN uygulanır. Tur başına (250 ms) yoklama 6 örneği ~1,7 s'ye
 * çıkarıyordu; ölçülen dönüş 2,07 s. Pencere `HEADING_BURST_MS` sonunda kendini
 * kapatır (olağan 800 ms yoklamaya dönülür). Aynı satır iki kez uygulanmaz.
 */
function startHeadingBurst() {
  const reader = _relayReader;
  if (!reader?.poll) return;
  panel.headingBurstUntil = Date.now() + HEADING_BURST_MS;
  if (_headingBurst) return;
  _headingBurst = setInterval(() => {
    if (Date.now() >= (Number(panel.headingBurstUntil) || 0)) {
      clearInterval(_headingBurst);
      _headingBurst = null;
      return;
    }
    const before = panel.relayRowAt;
    void Promise.resolve(reader.poll()).then(() => {
      const fresh = reader.row?.() || null;
      const at = Number(reader.state?.snapshot?.at) || 0;
      if (!Array.isArray(fresh) || !at || at === before || at === panel.relayRowAt) return;
      panel.relayRowAt = at;
      applyRelayRow(fresh, at);
    }).catch(() => {});
  }, HEADING_BURST_POLL_MS);
  _headingBurst?.unref?.();
}

function pushHeadingSample(values) {
  const sample = headingSampleFromRow(values);
  if (!sample) return;
  // Halka + kapı kuralı TEK yerde (`heading.headingTrackerFeed`): kayıt sondası
  // da aynı yolu koşar, panel kendi kopyasını tutmaz.
  if (!panel.headingTracker) panel.headingTracker = createHeadingTracker();
  const { facing, jumped } = headingTrackerFeed(panel.headingTracker, sample, {
    referenceM: headingReferenceM(),
  });
  if (jumped) startHeadingBurst();
  if (!facing) return;
  panel.deviceHeading = facing;
  panel.deviceHeadingAt = Date.now();
}

/** Ok uzunluğu için çerçeve açıklığı — `liveSurface` ile aynı girdi. */
function headingReferenceM() {
  const width = Number(panel.scene?.frame?.widthM);
  const length = Number(panel.scene?.frame?.lengthM);
  const size = Math.max(Number.isFinite(width) ? width : 0, Number.isFinite(length) ? length : 0);
  return size > 0 ? size : null;
}

/**
 * SAHNENİN CİHAZ YÖNÜ — elle girilen yön varsa O kazanır (taze/bayat farkı
 * yok), yoksa TAZE ölçülmüş baş; bayatsa `null` (o hâlde yüzey noktaların kendi
 * örneklerinden okur). Yaş eşiği köprü bayatlığıyla AYNI (`RELAY_STALE_MS`) —
 * ikinci bir süre yazılmaz; durmuş akışın donmuş açısı "canlı baş" diye yazılmaz.
 *
 * ELLE YÖN ÖLÇÜM DEĞİLDİR: yalnız çizim içindir, kanıta/yönlendirmeye girmez.
 */
function freshDeviceHeading() {
  const manual = Number(panel.manualHeadingDeg);
  if (panel.manualHeadingDeg !== null && panel.manualHeadingDeg !== "" && Number.isFinite(manual)) {
    return manualDeviceFacing(manual, { referenceM: headingReferenceM() });
  }
  const heading = panel.deviceHeading;
  const at = Number(panel.deviceHeadingAt) || 0;
  if (!heading || !at || Date.now() - at > RELAY_STALE_MS) return null;
  return heading;
}

/**
 * ELLE CİHAZ YÖNÜ — operatörün girdiği açıyı sahneye uygular (`null` = bırak).
 *
 * Neden: pusula kanalı suskun/bayatken ya da cihazda pusula yokken operatör
 * cihazın baktığı yönü bilir. Bu açı kayıt künyesine YAZILMAZ ve ölçülen baş
 * sayılmaz; sahne etiketi "elle girildi — doğrulanmadı" der.
 */
function setManualDeviceHeading(deg) {
  if (deg === null || deg === undefined || deg === "") {
    panel.manualHeadingDeg = null;
  } else {
    const value = Number(deg);
    panel.manualHeadingDeg = Number.isFinite(value) ? ((value % 360) + 360) % 360 : null;
  }
  // Satır/düğme durumu `renderRecord`ta basılır; sahne bir sonraki turda
  // `drawKey` değiştiği için yeniden çizilir.
  renderRecord();
  renderStatus();
}

function renderDevicePosition() {
  const result = panel.channelPosition;
  const noteEl = $("device-position-note");
  const coordsEl = $("device-position-coords");
  const metaEl = $("device-position-meta");
  const signalsEl = $("device-position-signals");
  const stateEl = $("device-position-state");
  const cardEl = $("device-position-card");
  if (noteEl) noteEl.textContent = result
    ? channelPositionNote(result)
    : "konum hesaplanamıyor — kanal eşlemesi bekleniyor";
  if (coordsEl) coordsEl.textContent = result ? channelPositionReadout(result) : "—";
  if (metaEl) metaEl.textContent = result ? channelPositionMeta(result) : "kanal eşlemesi bekleniyor";
  if (signalsEl) signalsEl.textContent = result ? channelPositionSignalsText(result) : "—";
  const state = !result ? "bekliyor" : result.ok ? (result.lost ? "sinyal kaybı" : "canlı") : "kapalı";
  if (stateEl) stateEl.textContent = state;
  if (cardEl?.dataset) cardEl.dataset.positionState = state;
}

/** Çizilen hücre içeriğinin ucuz imzası (|B| toplamı) — eş zamanlı kapı okur. */
function sceneSignature(cells = []) {
  const list = Array.isArray(cells) ? cells : [];
  let sum = 0;
  for (const cell of list) {
    const value = Number(cell?.magnetic);
    if (Number.isFinite(value)) sum += value;
  }
  return `${list.length}:${sum.toFixed(2)}`;
}

/** CANLI 3D başlar başlamaz oturum kaydını aç (tek deneme; masaüstünde). */
let _autoRecordTried = false;
function maybeAutoRecord() {
  if (_autoRecordTried || !isTauriRuntime()) return;
  const record = deviceSession.record();
  if (record?.active === true) {
    _autoRecordTried = true;
    return;
  }
  // Cihaz henüz bağlı değilse sonraki canlı turda yeniden denenir.
  if (!deviceSession.link().connected) return;
  _autoRecordTried = true;
  void startRecording();
}

/** DTA kılavuz satırı: ölçülen panel durumundan sonraki adım (tek kaynak). */
function renderDtaGuide() {
  const el = $(DTA_GUIDE_ID);
  if (!el) return;
  const text = dtaGuideText({
    connected: deviceSession.link().connected === true,
    points: panel.scene?.points?.length || 0,
    cells: panel.scene?.cells?.length || 0,
    analyzed: !!panel.analysis,
    detections: panel.analysis?.detections?.length || 0,
    merged: (panel.analysis?.bodies || []).filter((body) => body?.merged === true).length,
    recording: deviceSession.record()?.active === true,
  });
  el.textContent = text;
  el.hidden = !text;
}

/**
 * Ölçülmüş X/Y konumu var mı? TEK kural: oynatmada kaydın noktaları, canlıda
 * konum kapısının "ölçüldü" hükmü. Durum satırı ve 2B harita aynı cevabı okur;
 * manyetik iz yalnız bu cevap `false`ken devreye girer.
 */
function legacyPositionMeasuredNow() {
  return recordingMode(panel.recording) === LIVE_MODE_REPLAY
    ? (panel.recording?.points?.length || 0) > 0
    : String(positionNoteNow() || "").startsWith("konum çifti: ölçüldü");
}

/**
 * KÜNYENİN manyetik konumu — kipin kendi kaynağı.
 *
 * Oynatmada kaydın dilimi, canlıda cihazın izleyicisi okunur. Alanlar ayrı
 * tutulur: oynatma bittiğinde kaydın izi canlı ızgara sayısıyla karışmaz.
 */
function magneticPositionNow() {
  return recordingMode(panel.recording) === LIVE_MODE_REPLAY
    ? panel.replayMagneticPosition
    : panel.magneticPosition;
}

/**
 * BÜYÜK BAĞLANTI BANDI: köprü canlı mı, son ölçüm kaç saniyelik?
 *
 * Tazelik kararı `relayClient.relayBandModel`te (sunucunun `ageMs`i + yerel
 * geçen süre); panel yaş HESAPLAMAZ. Masaüstünde ve köprü okuyucusu yokken
 * gizlidir; saha CSS'i yalnız `body[data-saha="1"]` altında gösterir.
 */
function renderRelayBand() {
  const el = $(RELAY_BAND_ID);
  if (!el) return;
  if (isTauriRuntime() || !_relayReader) {
    el.hidden = true;
    return;
  }
  const model = relayBandModel(_relayReader.state, { now: Date.now() });
  el.hidden = !model.visible;
  if (!model.visible) return;
  const key = `${model.tone}|${model.text}|${model.ageText}`;
  if (key === panel.relayBandKey) return;
  panel.relayBandKey = key;
  el.dataset.state = model.tone;
  const mainEl = $(RELAY_BAND_MAIN_ID);
  if (mainEl) mainEl.textContent = model.text;
  const ageEl = $(RELAY_BAND_AGE_ID);
  if (ageEl) ageEl.textContent = model.ageText;
}

/**
 * Standart gösterge şeridi — KAYNAK · KAYIT · OYNATMA · ANALİZ · BULGU.
 *
 * Değerler MEVCUT tek kaynaklardan okunur (deviceSession · panel · durum
 * satırları); panel yeni bir hüküm üretmez. Şerit üç ekranda (CANLI 3D,
 * 3D RADAR, KAYIT ANALİZİ) aynı sıradadır; radar/kayıt kendi şeridini aynı
 * modülle boyar.
 */
function renderIndicators() {
  const host = $("live-indicators");
  if (!host) return;
  const link = deviceSession.link();
  const record = deviceSession.record();
  const recording = panel.recording;
  const detections = panel.analysis?.detections?.length || 0;
  const connected = link?.connected === true;
  const target = currentDeckTarget();
  paintIndicators(host, {
    source: {
      state: connected ? "live" : "idle",
      text: connected ? String(link?.transport || "bağlı") : "yok",
      title: $("live-link-status")?.textContent || "Bağlı değil",
    },
    record: {
      state: record?.active ? "live" : (Number(record?.bytes) > 0 ? "ok" : "idle"),
      text: record?.active ? "sürüyor" : (Number(record?.bytes) > 0 ? "durdu" : "yok"),
      title: $("live-record-status")?.textContent || "kayıt yok",
    },
    replay: {
      state: recording?.playback?.timer ? "live" : (recording ? "ok" : "idle"),
      text: recording?.playback?.timer ? "oynatılıyor" : (recording ? "yüklü" : "yok"),
      title: panel.replayInfo?.text
        || (recording ? String(target?.name || recording.fileName || "kayıt") : "oynatılacak kayıt yok"),
    },
    analysis: {
      state: panel.analysis ? "ok" : "idle",
      text: panel.analysis ? "tamam" : "bekle",
      title: $("live-analysis-note")?.textContent || "analiz çalışmadı",
    },
    findings: {
      state: detections > 0 ? "ok" : "idle",
      text: detections > 0 ? `${detections} tespit` : "yok",
      title: $("live-detections-sub")?.textContent || "analiz çalışınca listelenir",
    },
  });
}

function renderStatus() {
  renderDtaGuide();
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
  const replaying = recordingMode(panel.recording) === LIVE_MODE_REPLAY;
  // Manyetik konum varsa durum satırı onu yazar; yoksa eski konum kapısının
  // sebebi kalır. İki metin aynı anda basılmaz (çelişki olmasın).
  // Ölçülmüş X/Y konumu varsa manyetik iz onu EZMEZ; yalnız konum kapısı
  // reddettiyse devreye girer.
  const legacyPositionMeasured = legacyPositionMeasuredNow();
  // İz henüz 2 adıma ulaşmadıysa da künye yazılır: "veri yetersiz" sessiz
  // kalmamalı (konum izi yokken nedenini operatör görür).
  const magneticPosition = magneticPositionNow();
  const magneticNow = magneticPosition && !legacyPositionMeasured
    ? positionNote(magneticPosition)
    : "";
  // SABİT kipte cihaz konumu ÖLÇÜLMEDİ: sensör izi cihaz yeri diye yazılmaz.
  const fixedNow = fixedScanNow();
  const fixedNowNote = fixedNow && !replaying ? FIXED_DEVICE_NOTE : "";
  // AYNI İZ → 3B RADAR: durum satırı ile sahne tek kaynağı okur. Ölçülmüş X/Y
  // varsa iz zaten `null` kalır; sabit kipte sensör izi konum olarak yayınlanmaz.
  publishVoxelRadarPosition(fixedNow ? null : magneticPosition);
  const streamEl = $("live-stream-status");
  // Defter özeti DURUM SATIRINDA: korunan tespit sayısı kısa yazılır ("2 tespit
  // önceki turdan"). Sayı `analyzeLiveCells.keptCount`tan, sözcük tek kaynaktan.
  const ledgerSummary = liveLedgerSummaryText({ kept: panel.analysis?.keptCount });
  // BOŞLUK: #10'un hat boyu farkından (`diffVoid`); bx/by/bz (#4–#6)
  // jiroskop kenarı kapalı. Sayı `drawSurface`ın yazdığı tek kaynaktan.
  const edgeSummary = panel.scene?.diffVoid
    ? diffVoidSummaryText(panel.scene.diffVoid)
    : vectorEdgeSummaryText(panel.scene?.vectorEdges);
  if (streamEl) {
    const progress = replaying
      ? playbackProgressText({
        played: recordingPlayed(panel.recording),
        // Nokta yoksa sayaç seriden gelir (|B| ölçümleri akar, harita değil).
        total: panel.recording.points.length > 0
          ? panel.recording.points.length
          : (panel.recording.series?.ok ? panel.recording.series.count : 0),
        unit: panel.recording.points.length > 0 ? "nokta" : "ölçüm",
      })
      : liveStatsText({
        mode: recordingMode(panel.recording),
        points: panel.live.points.length,
        // Konum kaynağı reddedildiyse satır SEBEBİ yazar (boş harita sessiz kalmasın).
        // Tarayıcıda (tablet) sebep KÖPRÜDEN gelir (`positionNoteNow`).
        positionNote: magneticNow || positionNoteNow(),
        cells: panel.scene.cells.length,
        gridRes: panel.scene.gridRes,
        fillRatio: panel.scene.stats?.fillRatio,
        last: lastMeasurementPoint(panel.live.points),
      });
    // OYNATMADA manyetik konum: üst satır adım/baş bilgisini yazar; konum
    // kapısı reddi cümlesi manyetik iz varken BASILMAZ ("konum bulunamadı"
    // iz çizerken yanlış olurdu). Ölçülmüş X/Y varsa manyetik devre dışı.
    streamEl.textContent = replaying && magneticNow
      ? `${progress} · ${magneticNow}`
      : progress;
    // Özet HER İKİ kipte (canlı/oynatma) satırın sonuna eklenir.
    if (ledgerSummary) streamEl.textContent += ` · ${ledgerSummary}`;
    if (edgeSummary) streamEl.textContent += ` · ${edgeSummary}`;
    // SABİT kipte durum satırı cihazın SABİT olduğunu söyler; sensör izi ayrı
    // etiketle yazılır — cihazın yeri diye okunmaz.
    if (fixedNowNote) {
      streamEl.textContent += ` · ${fixedNowNote}`;
      if (magneticNow && !streamEl.textContent.includes(magneticNow)) {
        streamEl.textContent += ` · ${magneticNow}`;
      }
    }
    // İSTİKAMET: iğne çizilemediyse SEBEBİ satırda — sarı top yalnız KONUM
    // işaretidir ("son ölçüm noktası"), "baktığı yer" sanılmasın. Karar
    // `liveScene.liveFacingState`te, metin tek kaynaktan (`facingStatusText`).
    // İğne çizildiyse açı zaten okun üzerinde yazar → satıra ek yazılmaz.
    const facingSummary = facingStatusText(liveFacingState(state.scene));
  if (facingSummary) streamEl.textContent += ` · ${facingSummary}`;
  }
  // CANLI SİNYAL (Rust hattı, tek satır): skor · |B| · eğim · taban/ölçek.
  // Oynatmada ölçüm YOKTUR: kayıt canlı akıştan geçmediği için satır bunu
  // söyler — eski sayıyı yeni sahne için göstermek yanlış olurdu.
  const signalEl = $("live-mag-signal");
  if (signalEl) {
    signalEl.textContent = magSignalText(magSignalFeed().state(), { replaying });
    // SENSÖR YÜKSEKLİĞİ yalnız canlı akışta (oynatmada lidar satırı akmaz).
    const heightText = replaying ? "" : sensorHeightText(panel.sensorHeight.state());
    if (heightText) signalEl.textContent += ` · ${heightText}`;
  }
  const modeEl = $("live-mode-note");
  if (modeEl) modeEl.textContent = replayModeNoteText(recordingMode(panel.recording));
  // KAFES SIFIRLAMA: birim → metre geçişi kaç kez oldu ve son geçişin ölçüleri.
  // OYNATMADA canlı oturumun sayacı yazılmaz (kayıt kendi kafesini kurar).
  const gridResetEl = $("live-grid-resets");
  if (gridResetEl) {
    gridResetEl.textContent = replaying ? "" : gridResetText(panel.scene?.gridResets);
  }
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
      // ÖLÇÜLEN doluluk: sabit yükselişte (açılış yan görünüm) hedef bir ölçüt
      // değil, satır sayıyı yazar (" · dikey %42").
      viewFill: panel.scene.fill || null,
      // Konum kaynağı reddedildiyse ÇERÇEVE iddiası yazılmaz: haritaya hiç nokta
      // girmediği hâlde "Çerçeve 4 × 3 m" demek çizilmiş harita varmış gibi
      // okunurdu. KISA biçim: bu satır kart içindedir (uzun cümle 3B görünümü
      // sıkıştırır); sayılar aynı ölçümden gelir.
      positionNote: magneticNow || devicePositionShortNote(),
    });
  }
  // ÇEKİM KİPİ SATIRI: kilit kurulunca/düşünce alan cümlesi tazelenir (hedef
  // çekimi kilide bağlıdır; bayat cümle yeni durumu yanlış anlatırdı).
  renderShotMode();
  // DURGUNLUK TESTİ (tek satır): cihaz aynı noktada beklerken okumaların
  // yayılımı. Cümleyi panel KURMAZ — ölçüm ve metin `noiseFloor`ten gelir.
  // Yerleşim TEŞHİS satırı yalnız anahtar açıksa yazılır (varsayılan KAPALI).
  renderPlacementNote();
  const noiseEl = $("live-noise-note");
  if (noiseEl) noiseEl.textContent = noiseFloorText(panel.scene.noiseFloor);
  // Seviyeleme satırı her turda tazelenir: bloklar kapandıkça sayı değişir.
  renderLeveling();
  // 2B harita: hücre/nokta/çerçeve değişmediyse yeniden çizilmez (`planKey`).
  renderPlanMap();
  // Tek çekim kartı: kartın cümlesi `shotCard`tan, panel sayı taşımaz.
  renderShot();
  // Gösterge şeridi EN SON: yukarıdaki tüm satırlar tazelendikten sonra
  // aynı turda okunur (bayat değer gösterme).
  renderIndicators();
}

/**
 * YERLEŞİM TEŞHİS SATIRI — anahtar (varsayılan AÇIK) açıksa yazılır.
 *
 * Cümle tek kaynaktan (`liveScene.placementNoteText`), sayılar panelin ÇİZDİĞİ
 * sahneden (`scene.frame`, `scene.stats.origin`) okunur — panel ikinci bir
 * yerleşim kuralı yazmaz. Kapalıyken satır `hidden`dır ve metni TEMİZLENİR:
 * kapanan teşhisin bayat sayısı ekranda kalmaz.
 */
function renderPlacementNote() {
  syncPlacementArrow();
  const el = $("live-placement-note");
  if (!el) return;
  const on = panel.placementNote === true;
  el.hidden = !on;
  el.textContent = on
    ? placementNoteText({
      frame: panel.scene?.frame ?? null,
      origin: panel.scene?.stats?.origin ?? null,
    })
    : "";
}

/**
 * KAYMA OKU (sahne teşhisi) — anahtar DEĞİŞMEDİKÇE yeniden kurulmaz.
 *
 * Her turda sahneye ok eklemek/çıkarmak titretir; bu yüzden anahtar çerçeve,
 * taban ve sahne grubunun kimliğini (uuid) taşır — sahne yeniden kurulunca ok
 * da yeniden doğar. Karar `liveScene.updatePlacementArrow`ta (kayma 0/taban yok
 * → ok çizilmez); panel ikinci bir kural yazmaz.
 */
function syncPlacementArrow() {
  const on = panel.placementNote === true;
  const host = liveSceneGroup(state.scene);
  const frame = panel.scene?.frame ?? null;
  const origin = panel.scene?.stats?.origin ?? null;
  const key = on
    ? [host?.uuid || "yok", frame?.widthM, frame?.lengthM, origin?.x, origin?.y].join("|")
    : "kapali";
  if (key === panel.placementArrowKey) return;
  panel.placementArrowKey = key;
  updatePlacementArrow(state.scene, { frame, origin, visible: on });
}

/** Teşhis anahtarı: tercih saklanır, satır HEMEN tazelenir (tur beklenmez). */
function applyPlacementNote(on) {
  panel.placementNote = on === true;
  rememberLivePlacementNote(panel.placementNote);
  const toggle = $("live-placement-note-toggle");
  if (toggle) toggle.checked = panel.placementNote;
  renderPlacementNote();
  return panel.placementNote;
}

/**
 * SEVİYELEME SATIRI — EKRANDAKİ yüzeyin künyesi.
 *
 * Ekranda KAYIT varsa (`panel.scene.source === "recording"`: oynatma ya da
 * cihaz sessizken tutulan kayıt yüzeyi) künye KAYDIN kendi seviyelemesidir
 * (`createRecording` → `leveling.reason`); canlı yüzeyde ise canlı
 * seviyeleyicinin O ANKİ kararı yazılır (`liveLevelingText`: kaç blok kapandı,
 * kaçı düzeltildi, en büyük kayma). Sayı/karar uydurulmaz: ölçüm yoksa satır
 * boş kalır ve "0 düzeltme" denmez — `Number(null)=0` tuzağı metinde kilitli.
 */
function renderLeveling() {
  const el = $("live-leveling-note");
  if (!el) return;
  const onScreenRecording = String(panel.scene?.source || "") === "recording";
  el.textContent = onScreenRecording
    ? String(panel.recording?.leveling?.reason || "")
    : liveLevelingText(panel.live?.leveler?.summary?.());
}

/**
 * TEK ÇEKİM KARTI — tek nokta ölçüsünün özeti (harita değil).
 *
 * Yüklü kayıtta çözümün taşıdığı özet (`recording.shot`), canlıda biriken
 * ölçümler yazılır. Tutuş satırı YALNIZ konum reddedildiyse görünür: kapı
 * açıkken açılar konum yönüdür, tutuş değil (`positionSource` tek kaynak).
 * Karar cümlesi YOKTUR (eşik uydurulmaz) — kart ölçümü yazar, hükmü vermez.
 */
function renderShot() {
  const el = $("live-shot-note");
  if (!el) return;
  const recording = panel.recording;
  if (recording?.series?.ok && recording?.shot) {
    el.textContent = shotCardText(recording.shot, { origin: "kayıt" });
    return;
  }
  const live = Array.isArray(panel.live?.points) ? panel.live.points : [];
  if (!live.length) {
    el.textContent = "";
    return;
  }
  const rejected = String(devicePositionNote() || "").trim() !== "";
  const values = [];
  const anglesDeg = [];
  for (const p of live) {
    const magnetic = Number(p?.magnetic);
    if (Number.isFinite(magnetic)) values.push(magnetic);
    if (rejected) {
      const x = Number(p?.x);
      const y = Number(p?.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        anglesDeg.push((Math.atan2(y, x) * 180) / Math.PI);
      }
    }
  }
  el.textContent = shotCardText(shotSummary({ values, anglesDeg }), { origin: "canlı" });
}

/**
 * 2B haritanın NOKTALARI — EKRANDAKİ yüzeyle aynı kaynaktan.
 *
 * Canlı akışta son ölçümler (`panel.live.points`), oynatmada çizilmiş dilim
 * (`recordingSlice` — kare kare büyür), oynatma bittikten sonra ekranda duran
 * kayıt yüzeyinde kaydın tamamı. Böylece imleç her zaman haritanın anlattığı
 * ölçümün son noktasıdır; başka bir listeye konmaz.
 */
function planPoints() {
  const recording = panel.recording;
  if (recordingMode(recording) === LIVE_MODE_REPLAY) return recordingSlice(recording);
  if (panel.live.points.length > 0) return panel.live.points;
  if (recording && String(panel.scene?.source || "") === "recording") return recording.points;
  return [];
}

/**
 * SAĞ PANEL 2B HARİTA — çizilen yüzeyin üstten görünümü + hareket imleci.
 *
 * Hücreler `panel.scene.cells` (3B'de görünen yüzeyin kendisi), noktalar
 * `planPoints()`, işaretler `liveVoidMarks()`. Model/çizim `live/livePlanMap` +
 * `ui/livePlanView`te; panel yerleştirme/imleç/renk kararı YAPMAZ.
 *
 * Mavi işaret kararı TEK yerden okunur: `voidEvidence().supported` (kanıt
 * modülünün hükmü). İşaretler/sayılar anahtara girer — yeni işaret ya da
 * kanıt değişince harita yeniden çizilir; hücre/nokta değişmezse boşa iş
 * yapılmaz (`planKey`, 250 ms'lik tur).
 */
/**
 * Harita kipinin GÖRÜNÜŞÜ: düğme durumu, alt başlık ve tuvalin erişilebilir adı.
 *
 * Metin TEK kaynaktan (`PLAN_MODE_SUB`); panel iki yerde ayrı cümle kurmaz.
 */
function renderPlanMode() {
  const polar = panel.planMode === PLAN_MODES.POLAR;
  const metricBtn = $("btn-live-plan-metric");
  const polarBtn = $("btn-live-plan-polar");
  if (metricBtn) {
    metricBtn.setAttribute("aria-pressed", polar ? "false" : "true");
    metricBtn.classList.toggle("accent", !polar);
  }
  if (polarBtn) {
    polarBtn.setAttribute("aria-pressed", polar ? "true" : "false");
    polarBtn.classList.toggle("accent", polar);
  }
  const scanUpBtn = $("btn-live-plan-scanup");
  if (scanUpBtn) {
    const on = scanUpOn();
    scanUpBtn.setAttribute("aria-pressed", on ? "true" : "false");
    scanUpBtn.classList.toggle("accent", on);
  }
  const sub = $("live-plan-sub");
  if (sub) sub.textContent = PLAN_MODE_SUB[panel.planMode] || PLAN_MODE_SUB[PLAN_MODES.METRIC];
  const canvas = $("live-plan-canvas");
  if (canvas) {
    canvas.setAttribute(
      "aria-label",
      polar
        ? "Canlı ölçümün yön (kutup) görünümü: açı konum yönü, yarıçap ölçülen |B|"
        : "Canlı taramanın üstten görünümü; imleç son ölçüm noktası",
    );
  }
}

/**
 * Harita kipini değiştirir ve yeniden çizer.
 *
 * Kip değişimi `planKey`i SIFIRLAR: aynı nokta sayısıyla gelen tur haritayı
 * boşuna tazelemesin kuralı burada yeni kipe uygulanmaz (aksi hâlde düğme
 * basıldıktan sonra tuval eski kipte kalırdı).
 */
function setPlanMode(mode) {
  const next = mode === PLAN_MODES.POLAR ? PLAN_MODES.POLAR : PLAN_MODES.METRIC;
  if (next === panel.planMode) return panel.planMode;
  panel.planMode = next;
  panel.planKey = "";
  renderPlanMode();
  renderPlanMap();
  // 3B kart kipten ETKİLENİR: kutup kipinde çizim durur (sebep notta), metre
  // kipinde aynı görünüm kaldığı yerden sürer — tur beklemeden uygulanır.
  renderMini();
  return panel.planMode;
}

/**
 * Harita yönünü çekim eksenine çevir/aç (tercih hatırlanır) ve yeniden çiz.
 * Kanıt yoksa çizim yine eskisi gibi kalır: dönme yok, işaret/metin yok.
 */
function setScanUp(on) {
  const next = on === true;
  rememberLiveScanUp(next);
  panel.planKey = "";
  // 3B AZİMUT: seçenek açıkken kamera çekim eksenine kurulur ki iki görünüm
  // aynı yönü anlatsın. Eksen kanıtı yoksa `refitSurface` false döner ve
  // KAMERA KIPIRDAMAZ (uydurma azimut/kadraj yok). Radar hedef kilidi ya da
  // CANLI 3D sekmesi kapalıyken kadraj kurulmaz — aynı kapı `drawSurface`te.
  if (liveTabActive() && !radarFocusLocked()) {
    if (next) {
      refitSurface({
        surface: panel.scene,
        stage: stage(),
        invalidate,
        scanUp: true,
        // 2B harita ile AYNI kanıt (haritanın çizdiği liste).
        scanUpEvidence: scanUpEvidenceNow(),
      });
    } else {
      // KAPATILINCA harita kendi çerçevesine döner; 3B de seçenek açılmadan
      // ÖNCEKİ yöne döner (ölçülüp saklanan kamera yönü). Eksen kadrajı hiç
      // uygulanmadıysa ya da operatör elle döndürdüyse hiçbir şey yazılmaz.
      releaseScanUp({ surface: panel.scene, stage: stage(), invalidate });
    }
  }
  renderPlanMode();
  renderPlanMap();
}

function renderPlanMap() {
  const canvas = $("live-plan-canvas");
  const note = $("live-plan-note");
  // CETVEL künyesi ayrı satırdır: metni `planCompassText` yazar (K üstte ·
  // 0° = D · ölçek N m · pusula kuzeyi değil). Panel cümle KURMAZ.
  const ruler = $("live-plan-ruler-note");
  // ÖLÇÜM ÇUBUĞU yuvası: sol kenarda dikey renk skalası + sayılar. İçeriği
  // `scaleBar.renderScaleBar` basar; ölçek `signedScale`ten — panel eşik kurmaz.
  const scaleEl = $("live-plan-scale");
  if (!canvas && !note) return;
  // Noktalar ÇİZİLEN yüzeyin listesidir (yüzey kutusu son turda neyi çizdiyse
  // o). `planPoints()` yalnız yüzey henüz çizilmemişken okunur: oynatma yarıda
  // durdurulduğunda buradan kaydın TAMAMI geliyordu, künye kaydın son noktasını
  // yazarken ok bırakılan karede kalıyordu (0.4.417'de ölçüldü). İğne, imleç,
  // iz ve künye böylece TEK listeden doğar — liste seçimi `planDrawPoints`te,
  // çünkü çekim ekseni de AYNI listeden okunur.
  const { points, mapPoints, magneticActive, magneticPosition, mapNote, last } = planDrawPoints();
  renderPlanMode();
  // KONUMSUZ ÖLÇÜM (tek hat): konum kapısı reddettiyse harita çizilemez ama
  // ölçülen |B| çizilir — yatay eksen ölçüm SIRASI, konum değil. Karar
  // `liveSeries` modelinde; panel eşik kurmaz. Kutup kipi kendi okumasını
  // yaptığı için buradan önce döner (aşağıda).
  if (panel.planMode !== PLAN_MODES.POLAR && !magneticActive) {
    const series = panel.recording?.series || null;
    if (series?.ok) {
      // Oynatma sürerken hat kare kare UZAR (dilim o karenin ölçümleridir);
      // yüklemede ve oynatma bitince kaydın tamamı görünür. Eksenler dilimde
      // SABİT tutulur (`recordingSeriesSlice`) — her karede yeniden ölçek
      // hatı oynatırdı. Anahtar kare sayısını taşır (aynı kare boşa çizilmez).
      const replaying = recordingMode(panel.recording) === LIVE_MODE_REPLAY;
      const played = replaying ? recordingPlayed(panel.recording) : series.count;
      const view = recordingSeriesSlice(panel.recording, played) || series;
      const seriesKey = ["series", replaying ? played : "full", series.count, series.min, series.max].join("|");
      if (seriesKey !== panel.planKey) {
        panel.planKey = seriesKey;
        renderLiveSeries({
          canvas,
          note,
          scaleEl,
          series: view,
          positionNote: devicePositionShortNote(),
        });
        if (ruler) ruler.textContent = "";
        // Alt başlık da bu görünümü anlatır: "üstten · imleç son ölçüm" burada
        // yanlış olurdu (ne üstten harita ne imleç var). Metin tek kaynaktan.
        const sub2 = $("live-plan-sub");
        if (sub2) sub2.textContent = LIVE_SERIES_SUB;
        // Ekran okuyucu da "harita/imleç" duymasın (aynı sebep).
        canvas?.setAttribute?.(
          "aria-label",
          "Ölçülen |B| serisi: yatay eksen ölçüm sırası, konum bilgisi yok",
        );
        // ADAY HAVUZ: konum yok ama cihaz eksenleri (#10/#12) ölçüldü — ana
        // havuz bu aralıktan kurulur, küçük havuzlar ölçüm sırası pencereleri.
        // Z yoksa taban düzdür; metal varsa analiz gövdesi çizer (burası üretmez).
        const axes = recordingAxesSlice(panel.recording, played) || panel.recording?.axes || null;
        const poolFrame = poolFrameFromDeviceAxes({ lidar: axes?.lidar, scan: axes?.scan });
        if (poolFrame.ok && state.scene) {
          showLivePool(
            state.scene,
            poolFrame,
            subPoolFrames({ lidar: axes.lidar, scan: axes.scan }),
          );
          if (note) note.textContent += ` · ${poolNoteText(poolFrame)}`;
        } else {
          clearLivePool(state.scene);
          if (!poolFrame.ok && note) note.textContent += ` · ${poolNoteText(poolFrame)}`;
        }
      }
      return;
    }
  }
  // KUTUP kipi: aynı noktalar YÖN olarak okunur — açı `atan2(#3,#2)`,
  // yarıçap ölçülen |B|. Çerçeve/hücre bu kipte KULLANILMAZ (metre yok).
  if (panel.planMode === PLAN_MODES.POLAR) {
    const polarKey = ["polar", points.length, last?.x, last?.y, last?.magnetic].join("|");
    if (polarKey === panel.planKey) return;
    panel.planKey = polarKey;
    renderLivePolar({ canvas, note, scaleEl, points, positionNote: devicePositionShortNote() });
    // Kutup kipinde cetvel yoktur: kendi açı halkasını çizer, harita karesi ve
    // ölçek çubuğu kullanılmaz (bayat cetvel künyesi ekranda kalmaz).
    if (ruler) ruler.textContent = "";
    return;
  }
  // Harita çiziliyorsa aday havuz kalkar (iki çerçeve üst üste binmez).
  // Yüklü konumsuz kaydın havuzu bu yüzden GİZLİ kalır — sebep nota yazılır
  // (sessiz kaybolma yok); havuz `▶ Oynat` ile replay sahnesinde kurulur.
  clearLivePool(state.scene);
  const heldRecording = panel.recording?.series?.ok === true
    && (panel.recording.points?.length || 0) === 0
    ? panel.recording
    : null;
  const heldPool = heldRecording
    ? poolFrameFromDeviceAxes({ lidar: heldRecording.axes?.lidar, scan: heldRecording.axes?.scan })
    : null;
  const frame = panel.scene.frame;
  const origin = panel.scene.stats?.origin || null;
  // İşaretler haritanın İÇERİĞİDİR; hangisinin mavi olduğunu veri söyler.
  const marks = liveVoidMarks();
  const evidence = marks.length > 0 ? voidEvidence() : null;
  const supported = evidence?.supported || [];
  // İğne de anahtardadır: aynı nokta sayısıyla gelse bile ölçülen YÖN
  // değişirse (yeni satır) ok tazelenir — `last.x/y` zaten yönün kaynağıdır,
  // etiket de "aynı ölçüm mü" kararını verir (ikinci bir kural yazılmaz).
  const facing = panel.scene.facing || null;
  // BULUNTULAR: 2B harita 3B'deki tespitlerin yerini gösterir ("buluntu nerede").
  // `scanX/scanY` üretim dönüşümünden gelir (`liveAnalysis.withScanPosition`) —
  // panel ikinci bir konum hesabı yapmaz.
  // Satırlar LİSTENİN kendisidir: numara `row.number`dan taşınır, yoksa
  // haritadaki sayı listedeki sayıdan kayardı.
  const detections = (panel.analysis?.rows || [])
    .map((row) => {
      const det = panel.analysis?.detections?.[row.index];
      // `rowIndex` = SEÇİM anahtarı (3B gövde vurgusuyla aynı `selectedIndices`).
      return det ? { ...det, rowIndex: row.index, number: row.number ?? row.index + 1 } : null;
    })
    .filter(Boolean);
  const key = [
    panel.scene.cells.length,
    panel.scene.gridRes || 0,
    frame?.widthM, frame?.lengthM,
    origin?.x, origin?.y,
    mapPoints.length,
    last?.x, last?.y,
    magneticPosition?.steps || 0,
    magneticPosition?.headingDeg || 0,
    magneticPosition?.ok === true ? "mb" : "mb-yok",
    mapNote,
    marks.length,
    marks[marks.length - 1]?.id || "",
    // Özet kanıtın SAYILARINI taşır: hüküm değişirse anahtar da değişir.
    evidence?.summary || "",
    facing?.label || "",
    facing?.ok === true ? "ok" : "yok",
    // Tespit sayısı/konumu değişirse harita tazelenir (buluntu kareleri).
    detections.length,
    // PLAN GEOMETRİSİ: montaj/birleşik gövde değişince plan tazelenir (2B ve
    // 3B aynı kaynaktan çizer; sayı değişmezse çizim yeniden yapılmaz).
    panel.analysis?.assembly?.counts?.components ?? 0,
    panel.analysis?.assembly?.specs?.length ?? 0,
    (panel.analysis?.bodies || []).length,
    detections[detections.length - 1]?.scanX ?? "",
    detections[detections.length - 1]?.scanY ?? "",
    // SEÇİM: liste seçimi değişince harita hemen tazelenir (27 ↔ 27).
    panel.selectedIndices.join(","),
    // Konum kaynağı reddi künyeyi değiştirir; anahtarda olmazsa satır bayat kalır.
    devicePositionShortNote(),
    // ÇEKİM KİPİ: sabit ↔ hareketli geçişi haritayı aynı noktalarla tazeler.
    fixedScanNow() ? "sabit" : "serbest",
    // HARİTA YÖNÜ: seçenek açılınca harita beklemeden döner (aynı noktalarda).
    scanUpOn() ? "up" : "duz",
    // BİNDİRME: iz büyüdükçe ve belirsizlik değiştikçe harita tazelenir
    // (sayı değişmezse çizim gereksiz yere yeniden yapılmaz).
    panel.trailSmoother?.pass || 0,
    Object.keys(panel.trailSmoother?.tracks || {}).length,
    panel.trailEstimate?.x ?? "",
    panel.trailEstimate?.y ?? "",
    panel.trailEstimate?.uncertainty ?? "",
    // HÜCRE İÇERİĞİ: sayı ve kare aynı kalsa da DEĞER değişince harita tazelenir.
    // Ölçülen kusur: aynı konumlara yeni değer basıldığında `cells.length`
    // değişmiyordu ve harita eski renklerde kalıyordu (künye de aynı metni
    // yazdığı için anahtarın hiçbir alanı değişmiyordu). İmza TEK kaynaktan
    // (`sceneSignature`, analiz imzasıyla aynı kural) — ikinci bir özet yazma.
    sceneSignature(panel.scene.cells),
  ].join("|");
  if (key === panel.planKey) return;
  panel.planKey = key;
  renderLivePlan({
    canvas,
    note,
    ruler,
    scaleEl,
    cells: panel.scene.cells,
    gridRes: panel.scene.gridRes,
    frame,
    origin,
    points: mapPoints,
    marks,
    supported,
    detections,
    // YAPI AYAK İZLERİ: 3B gövdenin kullandığı montaj ve birleşik gövdeler.
    // 2B plan da bu kaynaktan çizer (`buildingCorners.structureFootprintRects`).
    bodies: panel.analysis?.bodies || [],
    assembly: panel.analysis?.assembly || null,
    // Ölçülen istikamet AYNI ölçümden gelir (`liveSurface` iğnesi): 2B harita
    // açıyı hesaplamaz, haritanın kendi izdüşümüyle çizer. Manyetik iz
    // çizilirken konum çiftinin yön oku GİZLENİR — "pusula alanı yok" cümlesi
    // adım/baş ölçen manyetik izin yanında çelişki olurdu.
    facing: magneticActive ? null : facing,
    // Manyetik iz kullanılıyorsa künye İZİ anlatır (son adım + baş); ızgara
    // bilgisi `planMapText`te satır sonuna düşer. Yoksa eski konum kapısının
    // sebebi yazılır (boş harita sessiz kalmasın).
    positionNote: magneticActive ? "" : mapNote,
    magneticNote: magneticActive ? mapNote : "",
    // Seçim TEK kaynaktan: 3B gövde vurgusu neyi seçtiyse haritadaki kare de o.
    selected: panel.selectedIndices,
    // ÜST = ÇEKİM EKSENİ: kanıt TEK yerden (`scanUpEvidenceNow`) — haritanın
    // çizdiği listeden; kanıt yoksa hiçbir şey yazılmaz.
    scanUp: scanUpEvidenceNow(),
    // İZ GEÇMİŞİ + BELİRSİZLİK ELİPSİ: harita bunları çizer (kural
    // `live/planOverlay`te; panel ikinci bir ölçek/merkez hesabı yapmaz).
    trails: panel.trailSmoother?.tracks || null,
    estimate: panel.trailEstimate || null,
  });
  if (heldPool?.ok && note) note.textContent += ` · ${poolHeldNoteText()}`;
}

/**
 * KATLANIR KARTLAR: açık/kapalı durumu + SON DURUM satırı oturumlar arası kalır.
 *
 * Kural (0.4.495): geri yüklenen durum CANLI İDDİA DEĞİLDİR — "son durum
 * (14:32) · …" diye yazılır, çünkü kopmuş bir kayıt "sürüyor" gösterilemez.
 * Metin tektir: canlı durum varsa o, yoksa kayıtlı son durum basılır.
 */
const LIVE_CARD_EMPTY = Object.freeze({
  record: "kayıt yok",
  frame: "kare kaydı yok",
  replay: "oynatılacak kayıt yüklenmedi",
  detections: "analiz çalışınca listelenir",
});
/** Son yazılan metin (her turda localStorage'a yazmamak için). */
const _cardMemory = {};
/** Saat: "14:32" — zaman dilimi ekrandaki yerel saatle aynı. */
function cardClockText(at) {
  const d = new Date(Number(at));
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (v) => String(v).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Boş durum metni mi? (kayıt yok · kare kaydı yok · … — eşleşme ÖNEK ile) */
function isCardEmptyText(key, text) {
  const value = String(text || "").trim();
  const empty = LIVE_CARD_EMPTY[key] || "";
  if (!value) return true;
  return value === empty || value.startsWith(`${empty} —`) || value.startsWith(`${empty} ·`);
}

/**
 * Kartın özet metni: canlı durum varsa o; boşsa kayıtlı son durum (damgalı).
 * Canlı metni EZMEZ — yalnız "hiçbir şey yok" hâlinde hatırlatır.
 */
function cardStateText(key, liveText) {
  const text = String(liveText || "").trim();
  if (!isCardEmptyText(key, text)) return text;
  const saved = rememberedLiveCard(readUiMemory(), key);
  if (!saved) return text;
  const clock = cardClockText(saved.at);
  return `son durum${clock ? ` (${clock})` : ""} · ${saved.state}`;
}

/**
 * Canlı durum metnini hatırla (değişmediyse yazmaz).
 *
 * BOŞ durum kaydı SİLMEZ: "son durum" geçmişin son GERÇEK hâlidir ve zaman
 * damgasıyla yazılır. Ölçülen kusur (0.4.496): ilk çizimden sonra boş metin
 * kaydı siliyordu, yani geri yükleme bir sonraki turda yok oluyordu.
 */
function rememberCardState(key, liveText) {
  const text = String(liveText || "").trim();
  if (!text || isCardEmptyText(key, text)) return;
  if (_cardMemory[key] === text) return;
  _cardMemory[key] = text;
  rememberLiveCard(key, text);
}

/** Kart ↔ katlanır kutu eşlemesi (markup işareti `data-panel-fold`). */
const LIVE_FOLDS = Object.freeze([
  { key: "record", id: "live-record-fold" },
  { key: "replay", id: "live-replay-fold" },
  { key: "identity", id: "live-identity-fold" },
  { key: "detections", id: "live-detections-fold" },
]);

/**
 * Kayıtlı katlanma durumunu uygula + aç/kapa değişikliklerini yaz.
 *
 * Tespitler kartının açık/kapalı durumu VERİYE bağlıdır (`renderAnalysis`
 * satır gelince açar, boşalınca kapatır) — burada geri yüklenmez.
 */
function bindLiveFoldMemory() {
  const memory = readUiMemory();
  for (const { key, id } of LIVE_FOLDS) {
    const el = $(id);
    if (!el) continue;
    if (key !== "detections") {
      const open = rememberedLiveFoldOpen(memory, key);
      if (open !== null) el.open = open;
    }
    el.addEventListener?.("toggle", () => {
      if (key === "detections") return;
      rememberLiveFold(key, el.open === true);
    });
  }
}

/**
 * SAHA EYLEM ÇUBUĞU: kayıt düğmelerini panelden çubuğa TAŞIR (kopya ID yok).
 *
 * Masaüstünde `fieldModeOn()` false olduğu için düğmeler panelde kalır; iki
 * yüzeyde de aynı `#btn-live-record-start/stop` düğümleri ve aynı tıklama yolu
 * kullanılır. Çubuk görünürlüğü `applyFieldMode` tarafından yönetilir.
 */
function mountFieldRecordControls() {
  if (!fieldModeOn()) return;
  const bar = $("saha-record-actions");
  if (!bar) return;
  for (const id of ["btn-live-record-start", "btn-live-record-stop"]) {
    const button = $(id);
    if (button && button.parentElement !== bar) bar.appendChild(button);
  }
}

function renderRecord() {
  const record = deviceSession.record();
  // YEREL oturum kaydı varsa (masaüstü) o konuşur; tablet kendi oturumunu
  // uydurmaz ama masaüstünün yayınladığı künyeyi (`snapshot.record`) okur.
  const local = isTauriRuntime() || !!record;
  const relay = local ? null : (_relayReader?.record?.() || null);
  const statusEl = $("live-record-status");
  if (statusEl) {
    statusEl.textContent = local
      ? recordStatusText(record)
      : (relay
        ? `masaüstü kaydı: ${relay.text || (relay.active ? "kayıt açık" : "kayıt yok")}`
        : "kayıt yok — köprüden masaüstü kaydı okunamadı");
  }
  // Katlanmış kartın ÖZETİ: durum tek satırda her zaman görünür kalır (kart
  // kapalıyken de "kayıt sürüyor mu" okunur). Metin TEK kaynaktan kopyalanır.
  const recordFold = $("live-record-fold-state");
  const recordText = String(statusEl?.textContent || "kayıt yok");
  if (recordFold) recordFold.textContent = cardStateText("record", recordText);
  rememberCardState("record", recordText);
  // Sabit çubuk aynı durum cümlesini gösterir (ikinci bir metin üretilmez).
  const actionStatus = $("saha-record-status");
  if (actionStatus) actionStatus.textContent = recordText;
  const noteEl = $("live-record-note");
  if (noteEl) {
    noteEl.textContent = local
      ? recordNoteText(record)
      : "kayıt ham baytları masaüstünde yazar; tablet yalnız komut gönderir";
  }
  // Kayıt DURDUYSA etiket formu açılır (süren/boş kayıtta kapalı, sebebi yazılır).
  renderRecordLabel(record, local);
  const startBtn = $("btn-live-record-start");
  if (startBtn) {
    startBtn.disabled = local
      ? (!deviceSession.link().connected || !!record?.active)
      : (!_relayReader || relay?.active === true);
    if (!local) {
      startBtn.title = _relayReader
        ? "Masaüstünde kaydı başlat (komut köprüye bırakılır)"
        : "Köprü yok — masaüstü uygulaması köprüyü açılışta açar";
    }
  }
  const stopBtn = $("btn-live-record-stop");
  if (stopBtn) stopBtn.disabled = local ? !record?.active : relay?.active !== true;
  // BİLİNEN YÖN: işaret yalnız AÇIK kayda yazılabilir (künye kaydın yanına düşer).
  const refBtn = $("btn-live-ref-mark");
  if (refBtn) refBtn.disabled = local ? !record?.active : relay?.active !== true;
  const refNote = $("live-ref-note");
  if (refNote && headingReferenceCount > 0) {
    refNote.textContent = headingReferenceNoteText(headingReferenceCount);
  }
  // ELLE CİHAZ YÖNÜ — SON DOĞRULAMA: ölçüm hiç yokken/bayatken operatörün
  // girdiği açı sahne okuna uygulanır ve satır doğrulamayı TAMAMLAR. Ölçülen
  // baş varsa farkı yazar (bayat damgalı); yine "kanıt değil" der.
  const manualNote = $("live-ref-manual-note");
  const manualDeg = Number(panel.manualHeadingDeg);
  const manualOn = panel.manualHeadingDeg !== null && Number.isFinite(manualDeg);
  const measuredDeg = panel.deviceHeading?.ok === true ? Number(panel.deviceHeading.deg) : null;
  const measuredAt = Number(panel.deviceHeadingAt) || 0;
  const measuredStale = Number.isFinite(measuredDeg)
    && (!measuredAt || Date.now() - measuredAt > RELAY_STALE_MS);
  if (manualNote) {
    manualNote.textContent = manualOn
      ? manualHeadingVerification({
        manualDeg,
        measuredDeg: Number.isFinite(measuredDeg) ? measuredDeg : null,
        stale: measuredStale,
      }).text
      : "";
  }
  const clearManualBtn = $("btn-live-ref-clear");
  if (clearManualBtn) clearManualBtn.disabled = !manualOn;
  const lastBtn = $("btn-live-replay-last");
  if (lastBtn) {
    // Hedef KURALI tek yerde (`recordReplayTarget`): bu oturumun kaydı boşsa
    // (0 bayt) listedeki en yeni DOLU kayda düşer.
    const target = replayTarget();
    lastBtn.disabled = !target.path || !!record?.active;
    lastBtn.title = target.path
      ? (target.source === "recent"
        ? `Önceki kaydı yükle (bu oturumun kaydı boş): ${target.path}`
        : `Son kaydı yükle: ${target.path}`)
      : target.reason;
  }
}

// ── Saha etiketi formu (kayıt bitince) ──
// Son kaydetmenin satırı — yalnız GÖRÜNÜM durumu; etiketi Rust yazar.
let _labelSaved = null;

/**
 * Formu basar: yalnız DURMUŞ, dolu ve yolu bilinen kayıtta görünür.
 *
 * Metin tek kaynaktan (`recordLabel.labelFormNote`) gelir; son kaydetmenin
 * sonucu aynı kaydın yoluna bağlıdır (yeni kayıt → yeni form, eski satır taşınmaz).
 */
function renderRecordLabel(record, local) {
  const host = $("live-record-label");
  if (!host) return;
  const state = local
    ? labelFormState(record)
    : { show: false, path: "", reason: "etiket yalnız masaüstü uygulamasında yazılır" };
  host.hidden = !state.show;
  if (state.path) host.dataset.path = state.path;
  else delete host.dataset.path;
  const msg = $("live-label-note-msg");
  if (!msg) return;
  const saved = _labelSaved && state.path && _labelSaved.path === state.path ? _labelSaved.text : "";
  msg.textContent = saved || labelFormNote(state);
}

/**
 * Formdaki değerleri yazar — TEK yazma yolu (`saveRecordingLabel` → Rust).
 *
 * Girdi geçersizse (pozitif olmayan Δh/şerit metre, işaretsiz nişan) hiçbir şey
 * yazılmaz; sebep satıra düşer, sayı uydurulmaz.
 */
async function saveRecordLabel() {
  const msg = $("live-label-note-msg");
  const state = labelFormState(deviceSession.record());
  if (!state.show) {
    if (msg) msg.textContent = labelFormNote(state);
    return;
  }
  const parsed = parseLabelInput({
    dropM: $("live-label-drop")?.value,
    tapeM: $("live-label-tape")?.value,
    aimed: $("live-label-aimed")?.checked === true,
    note: $("live-label-note")?.value,
  });
  if (!parsed.ok) {
    _labelSaved = { path: state.path, text: labelSaveText({ ok: false, error: parsed.reason }) };
    if (msg) msg.textContent = _labelSaved.text;
    return;
  }
  let text = "";
  try {
    const path = await saveRecordingLabel(state.path, parsed.label);
    text = labelSaveText({ ok: true, path });
  } catch (e) {
    text = labelSaveText({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
  _labelSaved = { path: state.path, text };
  if (msg) msg.textContent = text;
  renderStatus();
}

/** Oynatma hedefi — "bu oturumun kaydı yoksa önceki": kural `sessionRecord`te. */
function replayTarget() {
  return recordReplayTarget({
    currentPath: deviceSession.record()?.path || "",
    rows: recordRecentEntries(panel.library),
  });
}

/**
 * Kayıt listesi — satırlar Rust taramasından (`recent`, yeniden eskiye, tüm
 * kayıtlar).
 *
 * Panel SIRALAMAZ/KESMEZ (tek kural Rust'ta): yalnız seçenek basar. Seçim yeniden çizimde korunur (kayıt sürerken liste tazelenir) ve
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
      // Boş (0 bayt) kayıt GİZLENMEZ — neden oynatılamadığı satırda yazar.
      option.textContent = Number(row.bytes) > 0 ? row.label : `${row.label} · boş`;
      option.title = row.path;
      listEl.appendChild(option);
    }
    // Seçim: korunan seçim, yoksa EN YENİ DOLU kayıt (boş dosya seçili gelmesin).
    const firstUsable = rows.find((row) => Number(row.bytes) > 0) || rows[0];
    listEl.value = rows.some((row) => row.path === previous)
      ? previous
      : firstUsable?.path || "";
    listEl.disabled = rows.length === 0;
  }
  if (loadBtn) {
    loadBtn.disabled = rows.length === 0;
    loadBtn.title = rows.length
      ? "Listeden seçili kaydı yükle — dosya seçici açılmaz"
      : "Yüklenecek kayıt yok — önce ⏺ Kaydı başlat ile kayıt oluşturun";
  }
  if (noteEl) noteEl.textContent = recordRecentNote(panel.library);
  // DESTE TEK HEDEF: listedeki seçim ad/kare düğmelerinin hedefidir.
  syncRecordingDeck({ library: panel.library });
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

/**
 * Kayıtlı saha etiketlerini yükle — işaretler yeniden açılışta da görünür.
 *
 * Tek depo Rust'tır (dosyayı burada OKUMA/YAZMA yok); hata olursa işaret
 * gösterilmez ve sebep satıra yazılır (uydurma ✓ yok).
 */
async function loadFieldLabels() {
  try {
    const list = await panel.readLabels?.();
    const labels = new Map();
    for (const entry of Array.isArray(list) ? list : []) {
      const key = String(entry?.key ?? "").trim();
      const verdict = String(entry?.verdict ?? "").trim();
      if (key && (verdict === FIELD_VERDICT_CONFIRMED || verdict === FIELD_VERDICT_REJECTED)) {
        labels.set(key, verdict);
      }
    }
    panel.labels = labels;
  } catch (e) {
    panel.labelNote = fieldLabelNoteText({ error: e instanceof Error ? e.message : String(e) });
  }
  // Özet aynı anda okunur: işaretlerle sayı satırı iki farklı anda dolmasın.
  await refreshLabelSummary();
  // Kayıtlı "doğrulandı" işaretleri sırayı belirler (onaylı → ayak izi → tazelik).
  rebuildLiveRows();
  renderAnalysis();
}

/**
 * Depo özetini tazele (sayılar + dosya yolu) ve satıra bas.
 *
 * Sayım Rust'tındır (`field_labels::summary`); panel listeyi süzüp sayı
 * ÜRETMEZ. Okunamazsa sıfır DENMEZ: sebep satıra yazılır.
 */
async function refreshLabelSummary() {
  if (typeof panel.readLabelSummary !== "function") return;
  try {
    panel.labelSummary = await panel.readLabelSummary();
  } catch (e) {
    panel.labelSummary = { error: e instanceof Error ? e.message : String(e) };
  }
  renderLabelSummary();
}

function renderReplay() {
  const recording = panel.recording;
  const statusEl = $("live-replay-status");
  // Manyetik iz yüklendiği an künyede görünür (oynatma başlamadan da ölçüm var).
  const magneticReplayNote = recording?.magneticTrack?.ok === true
    ? positionNote(recording.magneticTrack)
    : "";
  if (statusEl) {
    statusEl.textContent = recording
      ? replayFileText({
        fileName: recording.fileName,
        bytes: recording.bytes,
        totalBytes: recording.totalBytes,
        truncated: recording.truncated,
        pointCount: recording.points.length,
        // Konum kapısı reddettiyse durum satırı "okunamadı" demez, sebebi yazar
        // (kısa biçim; uzun cümle alttaki künyede durur).
        positionNote: recording.roles?.positionShort || "",
        magneticNote: magneticReplayNote,
      })
      : "oynatılacak kayıt yüklü değil";
  }
  const replayFold = $("live-replay-fold-state");
  const replayText = String(statusEl?.textContent || "oynatılacak kayıt yok");
  if (replayFold) replayFold.textContent = cardStateText("replay", replayText);
  rememberCardState("replay", replayText);
  const noteEl = $("live-replay-note");
  if (noteEl) {
    const text = recording
      ? [
        replayRolesNote({
          pointCount: recording.points.length,
          resolution: recording.roles,
          rolesApplied: !!recording.roles?.applied,
          columnCount: recording.roles?.columnCount,
          // Konum çifti eğim çıktıysa künye "nokta yok" demez, SEBEBİ yazar.
          positionNote: recording.roles?.positionNote || "",
          magneticNote: magneticReplayNote,
        }),
        recording.plan.frameNote || "",
        recording.stepPlanNote || "",
      ].filter(Boolean).join(" · ")
      : "";
    noteEl.textContent = text;
    // Uzun çözüm notu (hangi eşleme · kaç nokta çerçeve dışında) satırda
    // kırpılır: tam metin ipucunda durur, yoksa "neden boş" okunamıyordu.
    if (text) noteEl.title = text;
    else noteEl.removeAttribute("title");
  }
  // Seviyeleme satırı: EKRANDAKI yüzeyin künyesi (`renderLeveling` — kayıtta
  // kaydın sebebi, canlıda o anki blok/düzeltme sayısı).
  renderLeveling();
  // Oynatılabilir içerik = harita noktası YA DA konumsuz seri: konum kapısı
  // kaydı reddedince nokta listesi boş kalır ama seri akar (`▶ Oynat` açılır).
  const playable = !!recording && recordingHasPlayable(recording);
  const startBtn = $("btn-live-replay-start");
  if (startBtn) {
    startBtn.disabled = !!recording?.playback?.timer || !playable;
  }
  const stopBtn = $("btn-live-replay-stop");
  if (stopBtn) stopBtn.disabled = !recording?.playback?.timer;
  // Kare kare ilerleme düğmeleri yalnız oynatılacak kayıt varken etkindir.
  const canStep = playable;
  const prevBtn = $("btn-live-replay-prev");
  if (prevBtn) prevBtn.disabled = !canStep;
  const nextBtn = $("btn-live-replay-next");
  if (nextBtn) nextBtn.disabled = !canStep;
  // Hız ÇUBUĞU kaydın kendi hızını gösterir; okunan değer aynı satırda yazılır
  // (`playbackSpeedText` — panel kendi biçimini yazmaz).
  const speedEl = $("live-replay-speed");
  if (speedEl) {
    const speed = normalisePlaybackSpeed(recording?.playback?.speed, 1);
    speedEl.value = String(speed);
    speedEl.disabled = !recording;
    const speedValue = $("live-replay-speed-value");
    if (speedValue) speedValue.textContent = playbackSpeedText(speed);
  }
  // OYNATMA KÜNYESİ: ad · kayıt FPS (ölçülen) · oynatma FPS (gösterim) ·
  // kare i/N · hücre boyu + nokta. Sayıların hepsi TEK modülden
  // (`sessionPlaybackInfo`); künye yoksa "—" yazılır, sayı uydurulmaz.
  const infoEl = $("live-replay-info");
  if (infoEl) {
    if (!recording) {
      panel.replayInfo = null;
      infoEl.textContent = "";
      infoEl.removeAttribute("title");
    } else {
      const scene = panel.scene;
      const info = sessionPlaybackInfo({
        fileName: recording.fileName,
        rows: recording.points?.length || 0,
        startedAt: recording.startedAt ?? null,
        stoppedAt: recording.stoppedAt ?? null,
        speed: recording.playback?.speed,
        frameIndex: recording.playback?.index,
        frameCount: frameCountOf(recording.plan?.steps),
        cellWidthM: scene?.stats?.cellWidthM ?? null,
        cellLengthM: scene?.stats?.cellLengthM ?? null,
        frame: scene?.frame ?? recording.plan?.frame ?? null,
        gridRes: scene?.gridRes ?? recording.plan?.gridRes ?? null,
        points: recording.points?.length || 0,
      });
      panel.replayInfo = info;
      infoEl.textContent = info.text;
      infoEl.title = info.text;
    }
  }
}

/**
 * Etiketin ait olduğu kayıt adı (yüklenmiş kayıt; canlı yolda boş dize).
 * Anahtar bu adla kurulur — aynı konum başka kayıtta ayrı satırdır.
 */
function recordingName() {
  return String(panel.recording?.fileName || "").trim();
}

/**
 * Etiketlenecek satır: SEÇİLİ TEK boşluk satırı (konumu ölçülmüş).
 *
 * Kısıt bilinçli: çoklu seçimde tek etiket yazmak hangi bulgunun
 * işaretlendiğini belirsiz bırakır; konumsuz satır sahada bulunamaz
 * (`fieldLabels.fieldLabelRecord` de aynı kapıyı uygular).
 */
function selectedVoidRow() {
  if (panel.selectedIndices.length !== 1) return null;
  const row = (panel.analysis?.rows || []).find((item) => item.index === panel.selectedIndices[0]);
  // 0.4.862: düşük alan artık "manyetik iz" (yapı doğrulanmadı). Operatör
  // SAHADA ayak izini doğrular; bu, çizimde yapı iddiası üretmez.
  if (!row || (row.type !== "void" && row.type !== "trace")) return null;
  // Konum ölçülmemişse anahtar kurulmaz → satır etiketlenemez (tek kapı).
  return fieldLabelRecordKey(row) ? row : null;
}

/** Saha etiketi satırı: düğme durumu + tek cümle (son kayıt/hata ya da ipucu). */
function renderVerdict() {
  const row = selectedVoidRow();
  for (const [id, verdict] of [
    ["btn-live-verdict-confirmed", FIELD_VERDICT_CONFIRMED],
    ["btn-live-verdict-rejected", FIELD_VERDICT_REJECTED],
  ]) {
    const button = $(id);
    if (!button) continue;
    button.disabled = !row;
    // Kayıtlı hüküm düğmede işaretli görünür: operatör hangi kararı verdiğini
    // listedeki ✓/✗ işaretinden değil, seçili satırın düğmesinden de okur.
    const verdictNow = panel.labels.get(fieldLabelRecordKey(row));
    button.classList?.toggle?.("active", !!verdictNow && verdictNow === verdict);
    button.setAttribute?.("aria-pressed", verdictNow === verdict ? "true" : "false");
  }
  const noteEl = $("live-void-verdict-note");
  if (noteEl) noteEl.textContent = panel.labelNote || fieldLabelNoteText();
  renderLabelSummary();
}

/** Kayıtlı etiket özeti satırı (tek satır; metin `fieldLabelSummaryText`ten). */
function renderLabelSummary() {
  const el = $("live-label-summary");
  if (el) el.textContent = fieldLabelSummaryText(panel.labelSummary);
}

/** Seçili satırın etiket anahtarı (satır yoksa boş dize) — tek hesap yeri. */
function fieldLabelRecordKey(row) {
  if (!row) return "";
  const record = fieldLabelRecord({
    row,
    recording: recordingName(),
    verdict: FIELD_VERDICT_CONFIRMED,
    at: "",
  });
  return record ? record.key : "";
}

/**
 * Seçili boşluğu sahada doğrulandı/reddedildi olarak işaretle ve KAYDET.
 *
 * Depo/yol Rust'ındır (`field_labels::save_label`); panel dönen yolu ve
 * dosyadaki toplamı yazar — uydurma "kaydedildi" yok. Yalnız yazma BAŞARILI
 * olursa işaret listeye eklenir: yazılamayan bir hüküm ✓ gibi görünmez.
 */
async function markSelectedVoid(verdict) {
  const row = selectedVoidRow();
  if (!row) return;
  const record = fieldLabelRecord({
    row,
    recording: recordingName(),
    verdict,
    at: new Date().toISOString(),
  });
  if (!record) {
    panel.labelNote = fieldLabelNoteText({ error: "konum ölçülmemiş — etiket yazılmaz" });
    renderVerdict();
    return;
  }
  if (!panel.saveLabel) {
    panel.labelNote = fieldLabelNoteText({ error: "masaüstü uygulaması gerekir" });
    renderVerdict();
    return;
  }
  try {
    const saved = await panel.saveLabel(record);
    panel.labels.set(record.key, saved?.verdict || record.verdict);
    panel.labelNote = fieldLabelNoteText({ saved: { ...saved, verdict: saved?.verdict || record.verdict } });
    // Sayı satırı yazmadan SONRA tazelenir (dosyadaki gerçek durum).
    await refreshLabelSummary();
    // Yeni hüküm sırayı değiştirir: onaylı satır listenin başına geçer.
    rebuildLiveRows();
  } catch (e) {
    panel.labelNote = fieldLabelNoteText({ error: e instanceof Error ? e.message : String(e) });
  }
  renderAnalysis();
}

/**
 * TABLET YAYINI — tek okuyucu/tek yayıncı (modül düzeyinde, panel tekil).
 *
 * Masaüstünde (`isTauriRuntime()`) cihazdan çözülen noktalar köprüye yazılır;
 * tarayıcıda (tablet) noktalar köprüden okunur. Aynı köprü, iki yön: yazma yalnız
 * geri döngüden, okuma ağdan (`scripts/liveRelay.mjs`).
 */
let _relayReader = null;
let _relayPublisher = null;
let _aethonPublisher = null;

/** Tarayıcı okuyucusu (yoklama kendiliğinden başlar). */
function relayReaderNow() {
  if (!_relayReader) {
    _relayReader = createRelayReader({ baseUrl: relayBaseUrl() });
    // İLK OKUMA BEKLETİLMEZ: okuyucu kurulur kurulmaz yoklar (yoklama aralığı
    // beklenmez) ve cevap gelir gelmez BİR TUR koşar — noktalar ilk turda çizilir,
    // 3B alan boş kalmaz. Ölçüldü: soğuk ilk tıklamada ilk `/snapshot` isteği
    // 1 446 ms sonra gidiyordu (tick bekliyordu), veri 2 326 ms'de görünüyordu.
    const first = _relayReader.start();
    void Promise.resolve(first)
      .then(() => tickLivePanel())
      .catch(() => {});
  }
  return _relayReader;
}

/**
 * YAYIN GİRDİSİ — TEK kaynak: köprü (relay) ve AETHON aynı anlık görüntüyü
 * basar; ikinci bir nokta seçici/kayıt satırı yazılmaz.
 */
function livePublishInput() {
  const note = devicePositionNote();
  return {
    points: liveMeterPoints(),
    positionNote: note,
    unit: note ? null : "m",
    // TEŞHİS SATIRI + KAYIT KÜNYESİ: tablet monitörü/prob yönelimi ve kayıt
    // satırı masaüstünün KENDİ ölçümünü okur (ikinci çözüm yok).
    row: panel.lastRawParsed,
    record: {
      active: deviceSession.record()?.active === true,
      text: recordStatusText(deviceSession.record()),
    },
  };
}

/** Masaüstü yayıncısı (1 sn'de bir son ölçüm noktaları). */
function relayPublisherNow() {
  if (!_relayPublisher) {
    _relayPublisher = createRelayPublisher({ read: livePublishInput });
    _relayPublisher.start();
  }
  return _relayPublisher;
}

/**
 * AETHON yayıncısı — PC'den yayın (mesh eş düğümlere çoğaltır).
 *
 * AETHON kapalıysa yayın durumu "yayın yok" der ve canlı okuma DURMAZ; durum
 * satırı hata sebebini taşır (sessiz başarı yok). Anahtar `AETHON_API_KEY`
 * varsayılanıdır; farklı anahtar kullanılıyorsa çağıran `apiKey` verir.
 */
function aethonPublisherNow() {
  if (!_aethonPublisher) {
    _aethonPublisher = createAethonPublisher({ read: livePublishInput });
    _aethonPublisher.start();
    const timer = setInterval(() => {
      const text = aethonStatusText(_aethonPublisher?.state);
      if (text && panel.lastAethonStatus !== text) {
        panel.lastAethonStatus = text;
        console.info(text);
      }
    }, 5000);
    timer?.unref?.();
  }
  return _aethonPublisher;
}

/**
 * KONUM NOTU — yüzeye göre tek kaynak.
 *
 * Masaüstünde cihazın konum kapısı (`devicePositionNote`), tarayıcıda köprünün
 * durumu (`relayClient.relayNoteText`). Satırlar ikisini ayrı ayrı yazmaz.
 */
function positionNoteNow() {
  if (isTauriRuntime()) return devicePositionNote();
  // Tarayıcıda köprü durumu ANCAK okuyucu kurulduysa yazılır: okuyucu yoksa
  // (başsız test, köprüsüz önizleme) cihaz yolu aynen korunur — "köprü yok"
  // cümlesi her tarayıcı açılışında basılmaz.
  if (_relayReader) return _relayReader.note();
  return devicePositionNote();
}

/**
 * Menzil BİRİMİ: prob noktaları metre mi?
 *
 * Konum kapısı açıkken canlı noktalar metredir (`deviceLink.deviceMeterPoints`).
 * Kapı reddettiğinde harita ADIM IZGARASIDIR (`live/stepGrid`: 1 hücre = 1
 * birim) → metre iddiası yazılmaz, menzil "birim" olarak okunur. Oynatmada
 * kaydın kendi konum notu okunur (`liveStream` → `positionNote`): iki yol da
 * aynı cümleyi taşır, panel yeni bir ölçüm yapmaz.
 */
/**
 * ÖLÇÜLMÜŞ CİHAZ İZİ — panelin tek okuma noktası.
 *
 * Verilen okuyucu (başsız test/ikinci akış) kazanır; üretimde
 * `deviceLink.deviceMeasuredTrack` okunur. Kalibrasyon yokken bu çağrı 0 nokta
 * ve "kalibrasyon yok" sebebi döndürür (uydurma koordinat yok).
 */
function deviceTrackNow() {
  if (typeof panel.readDeviceTrack === "function") return panel.readDeviceTrack();
  return deviceMeasuredTrack();
}

function probeRangeUnit() {
  // VERİLEN OKUYUCU: birim de aynı kanaldan gelir (başsız test/ikinci akış yok).
  if (typeof panel.readRangeUnit === "function") {
    return panel.readRangeUnit() === "m" ? "m" : null;
  }
  // Tarayıcıda birim KÖPRÜDEN gelir: masaüstü adım ızgarası yayınladıysa `m`
  // yazılmaz (uydurma metre yok).
  if (!isTauriRuntime()) return _relayReader?.unit?.() === "m" ? "m" : null;
  const note = recordingMode(panel.recording) === LIVE_MODE_REPLAY
    ? String(panel.recording?.roles?.positionNote || "")
    : String(devicePositionNote() || "");
  return note.trim() ? null : "m";
}

/**
 * 🔎 Analiz bölümünü bas: düğme durumu, yapı listesi ve ÖLÇÜLEN satır.
 *
 * Satırlar `objectSummary.formatObjectRow`dan gelir — CANLI 3D kendi
 * tür/sınıf sözcüğünü YAZMAZ (HİBRİT listesiyle aynı metin). Liste tespit
 * kalmadıysa boşalır; satır da durumu söyler (`liveAnalysisNoteText`).
 */
/** Desen kartını kapat (kart DOM'u temizlenir — ikinci kart yuvası yok). */
function closePatternCard() {
  const card = $("live-pattern-card");
  panel.patternCardId = null;
  if (!card) return;
  card.hidden = true;
  card.innerHTML = "";
}

/**
 * Rozet kartı: aynı satırın İKİ turdaki 3×3 desenini bas.
 *
 * Hesap YOK: çift `followPatternConsistency.pairs`ten, biçim
 * `cellPattern.patternCardModel`ten gelir. Kart açıkken yeni tur gelirse
 * `renderAnalysis` aynı satırın çiftini yeniler; satır kıyaslanamıyorsa kapanır.
 */
function renderPatternCard(id) {
  const card = $("live-pattern-card");
  const model = patternCardModel(panel.patternPairs?.get?.(id));
  if (!card || !model) {
    closePatternCard();
    return;
  }
  panel.patternCardId = id;
  card.hidden = false;
  card.innerHTML = "";
  const head = document.createElement("div");
  head.className = "pattern-card-head";
  head.textContent = model.title;
  card.appendChild?.(head);
  const body = document.createElement("div");
  body.className = "pattern-card-body";
  for (const [caption, cells] of [["önceki tur", model.before], ["bu tur", model.after]]) {
    const column = document.createElement("div");
    column.className = "pattern-card-col";
    const cap = document.createElement("div");
    cap.className = "pattern-card-cap";
    cap.textContent = caption;
    column.appendChild?.(cap);
    const grid = document.createElement("div");
    grid.className = "pattern-card-grid";
    for (const cell of cells) {
      const box = document.createElement("span");
      box.className = "pattern-card-cell";
      box.textContent = cell.label;
      if (cell.tone) box.style.background = cell.tone;
      box.title = `kutu ${cell.index + 1} · z ${cell.label}`;
      grid.appendChild?.(box);
    }
    column.appendChild?.(grid);
    body.appendChild?.(column);
  }
  card.appendChild?.(body);
  const foot = document.createElement("div");
  foot.className = "pattern-card-foot";
  foot.textContent = [model.text, model.summary, model.note].filter(Boolean).join(" · ");
  card.appendChild?.(foot);
}

/** Rozete bas: aynı satırda ikinci basış kartı kapatır. */
function togglePatternCard(id) {
  if (!id) return;
  const card = $("live-pattern-card");
  if (panel.patternCardId === id && card && card.hidden === false) {
    closePatternCard();
    return;
  }
  renderPatternCard(id);
}

/**
 * Analizin listede GÖRÜNEN satırları (DOM sırası) — TEK süzgeç.
 *
 * ODAK (P2) kutusu açıkken liste yalnız penceredeki tespitleri gösterir; tespit
 * nesneleri DEĞİŞMEZ (analiz tüm sahnede koşar). 3B gövde tıklaması da AYNI
 * listeyi okur: ikinci bir süzgeç/sıra kuralı yazma.
 */
function toggleLiveBody(number) {
  const key = String(number ?? "");
  if (!key) return;
  if (panel.expandedBodies.has(key)) panel.expandedBodies.delete(key);
  else panel.expandedBodies.add(key);
  panel.expandedVersion += 1;
  panel.visibleRowsCache = null;
  renderAnalysis();
}

function visibleAnalysisRows() {
  const analysis = panel.analysis;
  const allRows = analysis?.rows || [];
  // AĞAÇ: kapalı gövdenin üyeleri GÖRÜNMEZ (varsayılan kapalı). Gövde satırı
  // ile üyeleri `objectRows`tan gelir; süzgeç `objectTree`te tek yerde.
  if (!panel.focusWindow) return objectTreeVisibleRows(allRows, panel.expandedBodies);
  // ÖNBELLEK: anahtar analiz + pencere + ağaç sürümüdür; üçü de değişmedikçe
  // süzgeç yeniden koşmaz (hover her karede bu listeyi sorar).
  const cache = panel.visibleRowsCache;
  if (cache
    && cache.analysis === analysis
    && cache.window === panel.focusWindow
    && cache.expanded === panel.expandedVersion) {
    return cache.rows;
  }
  const rows = objectTreeVisibleRows(allRows, panel.expandedBodies).filter((row) => detectionInWindow(
    analysis?.detections?.[row.index],
    panel.focusWindow,
    analysis?.frame,
    analysis?.gridRes,
  ));
  panel.visibleRowsCache = {
    analysis,
    window: panel.focusWindow,
    expanded: panel.expandedVersion,
    rows,
  };
  return rows;
}

function renderAnalysis() {
  const analysis = panel.analysis;
  // BAYAT HOVER: yeni analiz yeni gövde nesneleri kurar; imlecin üstündeki
  // gövde/vurgu/çip eski nesneye ait olurdu. Bırakılır — ilk hareket yeniler.
  if (panel.hoverAnalysis !== analysis) {
    panel.hoverAnalysis = analysis;
    releaseLiveBodyPickHover();
  }
  // DESEN TUTARLILIĞI (teşhis): aynı defter satırının iki turdaki yerel deseni.
  // Aynı `analysis` nesnesi için İKİ kez koşmaz (yoksa profil kendisiyle
  // karşılaştırılıp %100 yazılırdı); defter sıfırlanınca (pass=1) önceki tur yok.
  const ledgerPass = Number(panel.ledger?.pass) || 0;
  if (analysis && panel.patternSource !== analysis) {
    const follow = followPatternConsistency({
      detections: analysis.detections || [],
      cells: panel.scene?.cells || [],
      frame: analysis.frame || null,
      previous: ledgerPass > 1 ? panel.patternProfiles : null,
    });
    panel.patternProfiles = follow.profiles;
    panel.patternTexts = follow.texts;
    panel.patternPairs = follow.pairs;
    panel.patternSource = analysis;
    // Açık kart YENİ turla tazelenir; satır bu turda kıyaslanamıyorsa kapanır
    // (bayat profil göstermek "iki tur" iddiasını bozardı).
    if (panel.patternCardId) {
      if (follow.pairs.has(panel.patternCardId)) renderPatternCard(panel.patternCardId);
      else closePatternCard();
    }
  }
  const patternTexts = panel.patternTexts instanceof Map ? panel.patternTexts : new Map();
  const cells = panel.scene.cells.length;
  const button = $("btn-live-analyze");
  if (button) {
    button.disabled = cells === 0;
    button.title = cells > 0
      ? `Ekrandaki ${cells} hücreyi HİBRİT motoruna ver (eşik ve sonuç satırda yazılır)`
      : "Analiz edilecek hücre yok — önce canlı veri ya da kayıt gelmeli";
  }
  // ROZET YENİ ANALİZDE TAZELENİR (0.4.786'da düzeltildi): analiz seçimi
  // bıraktığı için rozet güncellemesi yalnız `renderStatus`te kalıyordu — liste
  // yenilendiği turda rozet eski/boş yazıda kalıyordu (kilit kaybı görünmez).
  // Rozetin TEK yazıcısı yine `syncTargetGuidance`; burada ikinci hesap yok.
  syncTargetGuidance();
  const listEl = $("live-structure-list");
  if (listEl) {
    // Liste yeniden KURULUR (innerHTML boşaltma): klavye imleci kaybolmasın
    // diye odak listedeyse aynı satıra geri verilir. İmleç DOM sırasıdır.
    const hadFocus = !!document.activeElement && listEl.contains?.(document.activeElement) === true;
    // ODAK (P2) süzgeci TEK yerde: `visibleAnalysisRows` (3B tıklaması da aynı
    // listeyi okur — ikinci bir süzgeç/sıra kuralı yok). İmleç sınırı da
    // GÖRÜNEN satır sayısından: süzgeç açıkken tam liste sayısı imleci
    // görünmeyen satıra bırakıyordu.
    const rows = visibleAnalysisRows();
    panel.listFocusIndex = clampListCursor(panel.listFocusIndex, rows.length);
    listEl.innerHTML = "";
    const items = [];
    for (const [index, row] of rows.entries()) {
      const item = document.createElement("li");
      // MENZİL/YÖN: satırın kendi tespiti `rangeText` taşıyorsa sonuna yazılır
      // ("bana 12,4 m · 37° · veri çerçevesi"); hesap `liveAnalysis`te.
      const det = analysis?.detections?.[row.index] || null;
      const rangeText = typeof det?.rangeText === "string" && det.rangeText ? ` · ${det.rangeText}` : "";
      // Kayıtlı saha hükmü satırın BAŞINDA: ✓ doğrulandı · ✗ reddedildi.
      // "Önceki turdan" satırın ROZETİNDE durur (aşağıda): metne de yazılsaydı
      // aynı cümle satırda iki kez görünürdü.
      item.textContent = fieldLabelMark(panel.labels, row, recordingName())
        + formatObjectRow(row, row.number ?? index + 1, { staleNote: !row.staleLabel })
        + rangeText;
      // AĞAÇ DÜĞMESİ: birleşik gövde varsayılan KAPALI; düğme üyeleri açar.
      if (row.merged) {
        const open = panel.expandedBodies.has(String(row.number ?? ""));
        const toggle = document.createElement("button");
        toggle.type = "button";
        // SINIF classList ile yazılır: test DOM'u `className` atamasını görmüyor
        // (aynı tuzak eski "önceki turdan" rozetinde ölçüldü).
        if (toggle.classList?.add) toggle.classList.add("obj-tree-toggle");
        else toggle.className = "obj-tree-toggle";
        toggle.textContent = open ? "▾" : "▸";
        toggle.title = open
          ? "üyeleri kapat"
          : `üyeleri aç (${Math.max(0, Number(row.memberCount) || 0)} tespit)`;
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.addEventListener("click", (event) => {
          event?.stopPropagation?.();
          toggleLiveBody(row.number);
        });
        if (typeof item.insertBefore === "function") item.insertBefore(toggle, item.firstChild ?? null);
        else item.appendChild(toggle);
      }
      // DESEN TUTARLILIĞI rozeti: yalnız ölçülebilen (≥3 ortak kutu) ve bu turda
      // yeniden ölçülen satırda doğar. Sözcük `cellPattern`ten (tek kaynak).
      const patternText = det?.ledger?.id ? patternTexts.get(det.ledger.id) || "" : "";
      if (patternText) {
        const patternTag = document.createElement("span");
        if (patternTag.classList?.add) patternTag.classList.add("obj-pattern-tag");
        else patternTag.className = "obj-pattern-tag";
        patternTag.textContent = ` · ${patternText}`;
        patternTag.title = PATTERN_CONSISTENCY_TITLE;
        // KART: rozete basmak iki turun 3×3 desenini açar (ikinci bir kural yok —
        // içerik `cellPattern.patternCardModel`ten gelir).
        patternTag.setAttribute?.("role", "button");
        patternTag.tabIndex = 0;
        patternTag.addEventListener?.("click", (event) => {
          event?.stopPropagation?.();
          togglePatternCard(det.ledger.id);
        });
        patternTag.addEventListener?.("keydown", (event) => {
          if (event?.key !== "Enter" && event?.key !== " ") return;
          event.preventDefault?.();
          event.stopPropagation?.();
          togglePatternCard(det.ledger.id);
        });
        item.appendChild?.(patternTag);
      }
      // Boşluk satırı MAVİ (3B gövdesiyle aynı aile; renk `styles.css`te).
      if (row.type === "void") item.classList?.add("obj-row-void");
      // Manyetik iz satırı GRİ: yapı değil (renk `structureMeshes` paletinden).
      if (row.type === "trace") item.classList?.add("obj-row-trace");
      // Birleşik gövde satırı listenin başında, üyeleri girintili altında.
      if (row.merged) item.classList?.add("obj-row-merged");
      if (row.parentBody) item.classList?.add("obj-row-member");
      // Önceki turdan korunan satır ayrı işaretlenir: soluk şerit + satırın
      // BAŞINDA ayrı ROZET. Sözcük `row.staleLabel`den gelir (tek kaynak
      // `objectSummary.STALE_DETECTION_NOTE`) — panel kendi etiketini yazmaz.
      if (row.stale) item.classList?.add("obj-row-stale");
      if (row.staleLabel) {
        const tag = document.createElement("span");
        if (tag.classList?.add) tag.classList.add("obj-stale-tag");
        else tag.className = "obj-stale-tag";
        tag.textContent = row.staleLabel;
        // Gerekçe görünürlükten: "örtük" ile "kadraj dışı" aynı başlığı taşımaz.
        tag.title = det?.visibility?.why
          || "Bu tespit bu tazelemede yeniden bulunmadı; ölçü yakalandığı turunkidir";
        if (typeof item.insertBefore === "function") item.insertBefore(tag, item.firstChild ?? null);
        else item.appendChild?.(tag);
      }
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
    // Seçili satır GÖRÜNÜR kalsın: liste yeniden kuruldu (3B'den seçim uzun
    // listede kaybolmaz); `block:"nearest"` zaten görünen satırı oynatmaz.
    if (panel.selectedIndices.length > 0) scrollListRowIntoView(panel.listFocusIndex);
  }
  // SAĞ PANEL künyesi: satır sayısı + tespit sayısı (sayaç UYDURULMAZ — analiz
  // yoksa "analiz çalışınca listelenir" yazar).
  const subEl = $("live-detections-sub");
  if (subEl) {
    // Gizlenen satır SESSİZ kalmaz: sınır yalnız gösterimi kırpar, sayı yazılır.
    const hiddenRows = Math.max(0, Math.floor(Number(analysis?.hidden) || 0));
    const totalRows = Math.max(0, Math.floor(Number(analysis?.total) || (analysis?.rows || []).length));
    const liveText = analysis
      ? `${totalRows} satır · ${(analysis.detections || []).length} tespit${hiddenRows ? ` · ${liveRowLimitText({ hidden: hiddenRows, total: totalRows })}` : ""}`
      : "analiz çalışınca listelenir";
    subEl.textContent = cardStateText("detections", liveText);
    rememberCardState("detections", liveText);
  }
  // SINIR ÇUBUĞU: gizlenen satır varsa "Tümünü göster" düğmesi görünür;
  // açıkken "İlk N satırı göster" sınırlı listeye döndürür. Sınır toplamdan
  // küçük değilse çubuk gizlenir (düğme sıfır gizli satır vaat etmez).
  const limitTotal = Math.max(0, Math.floor(Number(analysis?.total) || 0));
  const limitHidden = Math.max(0, Math.floor(Number(analysis?.hidden) || 0));
  const limitBar = $("live-row-limit-bar");
  if (limitBar) limitBar.hidden = !(limitTotal > LIVE_VISIBLE_ROW_LIMIT);
  const limitButton = $("btn-live-show-all");
  if (limitButton) {
    limitButton.hidden = !(limitTotal > LIVE_VISIBLE_ROW_LIMIT);
    limitButton.textContent = liveRowLimitToggleText({
      showAll: panel.showAllRows === true,
      hidden: limitHidden,
      total: limitTotal,
    });
  }
  // KATLANIR KART (operatör: "aynı katlanır tek satır durum dili"): sayı özette
  // durur. Satırlar İLK kez geldiğinde kart açılır — operatör kapattıysa sonraki
  // tazelemeler AÇMAZ (kendi seçimi)
  // ezilmez); liste boşalınca kapanır ve sonraki analiz yeniden açabilir.
  const detectionsFold = $("live-detections-fold");
  if (detectionsFold) {
    const rowCount = (analysis?.rows || []).length;
    const previousCount = Number(panel.detectionRowsShown) || 0;
    if (rowCount > 0 && previousCount === 0) detectionsFold.open = true;
    if (rowCount === 0) detectionsFold.open = false;
    panel.detectionRowsShown = rowCount;
  }
  // KONUM TAHMİNİ: yalnız yeterli iz geçmişi varsa konum + belirsizlik; yoksa
  // "konum tahmini: yok — sebep" yazılır. Cümle tek kaynaktan (`livePositionEstimate`).
  const positionEl = $("live-position-note");
  if (positionEl) {
    positionEl.textContent = analysis
      ? livePositionSummaryText(analysis.positionEstimates || [], {
        reason: analysis.positionReason,
        // "frame" bilinmeyen birimdir; kestirimin kendi birimini (saha tarama =
        // m) ezmesin. Yalnız kanıtlı "m" açıkça geçirilir.
        unit: analysis.positionUnit === "m" ? "m" : null,
      })
      : "";
  }
  // TESPİT BAŞINA KONUM: özet yalnız en iyi izi söylüyordu; operatörün her izin
  // koordinatını/güvenini görmesi gerekir. Satır biçimi modülden gelir; panel
  // ikinci bir koordinat/güven hesabı yazmaz. Tahmin yoksa liste gizlenir.
  const positionListEl = $("live-position-list");
  if (positionListEl) {
    const estimates = Array.isArray(analysis?.positionEstimates) ? analysis.positionEstimates : [];
    positionListEl.innerHTML = "";
    positionListEl.hidden = estimates.length === 0;
    for (const estimate of estimates) {
      const rowEl = document.createElement("div");
      rowEl.className = "live-position-row";
      rowEl.textContent = livePositionRowText(estimate, {
        unit: analysis?.positionUnit === "m" ? "m" : null,
      });
      rowEl.title = "Konum, iz geçmişinin ortalamasıdır; belirsizlik modeldir (ölçülmüş doğruluk değildir)";
      positionListEl.appendChild(rowEl);
    }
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
      // TAŞIMA-DUYARLI TAZELİK: bayatlık gerekçesi link sağlığından okunur
      // (oturum TEK kaynak; panel ikinci bir sessizlik hesabı yapmaz).
      link: deviceSession.health(),
    });
  }
  // "ÜZERİNE İNŞA": yalnız öneri varsa görünür. Metin `buildUp`tan gelir;
  // tespit sayısına/rapora karışmadığını açıkça söyler.
  const buildEl = $("live-build-up-note");
  if (buildEl) {
    const proposalCount = panel.buildUp?.proposals?.length || 0;
    buildEl.textContent = analysis && proposalCount > 0 ? buildUpNoteText(panel.buildUp) : "";
    buildEl.hidden = !analysis || proposalCount === 0;
  }
  // HEDEF MENZİLİ satırı: referans + en yakın hedef + konumsuz sayısı. Cümle
  // `liveAnalysis.liveRangeNoteText`ten gelir (panel kendi metnini kurmaz).
  const rangeEl = $("live-range-note");
  if (rangeEl) rangeEl.textContent = analysis ? String(analysis.rangeNote || "") : "";
  // K4 (saha): seçili TEK tespitin kerteriz + menzil şeridi 3B'nin üstünde.
  // Tek yazıcı burasıdır: seçim değişimi ve analiz tazelemesi ikisi de
  // `renderAnalysis`ten geçer; panel ikinci bir menzil/açı hesabı yapmaz.
  syncFieldBearing(
    panel.selectedIndices
      .map((index) => panel.analysis?.detections?.[index])
      .filter(Boolean),
  );
  syncTargetGuidance();
  renderVerdict();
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
  // KONUM = listede GÖRÜNEN sıra (tık ve klavye bu sırayı verir). Süzgeç
  // açıkken tam listenin indeksini okumak BAŞKA tespiti seçiyordu.
  const rows = visibleAnalysisRows();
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
  // Düz tık: zaten TEK seçili olan satıra basmak odağı bırakır — SAHA kart
  // şeridinde ise odağı TAZELER (tablette Escape yok; kazara ikinci dokunuş
  // operatörün odağını kaybettirmesin). Karar `fieldCards.fieldCardTapMode`.
  const keepFieldFocus =
    fieldCardTapMode({
      fieldMode: fieldModeOn(),
      selectedIndices: panel.selectedIndices,
      rowIndex: row.index,
    }) === "keep";
  if (!keepFieldFocus && panel.selectedIndices.length === 1 && panel.selectedIndices[0] === row.index) {
    clearLiveFocus();
    return;
  }
  applySelection([row.index], { anchor: position });
}

/**
 * Gövdenin listede GÖRÜNEN satırının sırası (`null` = seçilemez).
 *
 * Tek tüketici değil: tıklama seçimi ve imleç geri bildirimi AYNI soruyu
 * sorar — imleç, tıklamanın seçemeyeceği gövdeyi vaat etmez.
 */
function bodyRowPositionFor(body) {
  return bodyRowPosition({
    body,
    detections: panel.analysis?.detections || [],
    rows: visibleAnalysisRows(),
  });
}

/**
 * 3B gövde tıklaması → listedeki satır (seçimin MEVCUT tek girişi).
 *
 * Eşleşme gövdenin KENDİ tespit kimliğinden gelir (`liveBodyPick.bodyRowPosition`):
 * geometri/koordinat tahmini yok. Gövdenin satırı listede görünmüyorsa (odak
 * penceresi süzgeci) seçim YAPILMAZ ve sebebi durum satırına yazılır — sessizce
 * başka satır seçilmez, tuvalde "tıkladım ama olmadı" da kalmaz.
 *
 * @param {THREE.Object3D} body — `liveStructures` gövdesi
 */
function selectRowForBody(body, modifier = {}) {
  const position = bodyRowPositionFor(body);
  if (position === null) {
    setStatus("3B'de tıklanan gövde listede yok (odak süzgeci) — seçim yapılmadı");
    return;
  }
  // Seçim kuralı kopyalanmaz: liste tıklamasıyla AYNI giriş. Ctrl/Cmd/Shift
  // tuvalde de aynı anlamdadır (ekle/çıkar · aralık).
  activateRowAt(position, modifier);
}

/**
 * Seçilen satırı listenin GÖRÜNÜR alanına getir.
 *
 * 3B'den seçimde satır uzun listenin altında kalabiliyordu: operatör gövdeyi
 * seçiyor ama hangi satırın seçildiğini göremiyordu. `block:"nearest"` zaten
 * görünen satırı oynatmaz (listeye tıklamada sıçrama yok).
 */
function scrollListRowIntoView(position) {
  if (!Number.isInteger(position)) return;
  const item = $("live-structure-list")?.children?.[position];
  item?.scrollIntoView?.({ block: "nearest" });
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
  const rows = visibleAnalysisRows();
  const from = Math.max(0, Math.min(anchorDom, cursorDom));
  const to = Math.min(rows.length - 1, Math.max(anchorDom, cursorDom));
  applySelection(rows.slice(from, to + 1).map((row) => row.index), { anchor: anchorDom });
}

/**
 * K4 — 3B'nin üstündeki kerteriz/menzil şeridini tazele.
 *
 * Ölçüm burada yapılmaz: metin tespitin `range.text`i (`hybrid/targetRange`),
 * ok açısı aynı `bearingDeg`dir — EKRAN/kamera açısı eklenmez, yani ok yalnız
 * veri çerçevesinde döner. Saha kapalıyken, seçim tek değilken ya da yön
 * ölçülmemişken şerit kapanır/ok çizilmez (karar `fieldBearingModel`).
 *
 * @param {Array} detections — seçili tespitler (`panel.analysis.detections`)
 * @returns {ReturnType<typeof fieldBearingModel>}
 */
function syncFieldBearing(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  const model = fieldBearingModel({
    fieldMode: fieldModeOn(),
    selectedCount: list.length,
    detection: list[0] || null,
  });
  const host = document.getElementById?.(FIELD_BEARING_ID);
  if (!host) return model;
  host.hidden = model.visible !== true;
  const text = document.getElementById?.(FIELD_BEARING_TEXT_ID);
  if (text) text.textContent = model.text;
  const needle = document.getElementById?.(FIELD_BEARING_NEEDLE_ID);
  if (needle) {
    needle.hidden = model.needleDeg === null;
    if (model.needleDeg !== null) needle.style.transform = `rotate(${model.needleDeg}deg)`;
  }
  return model;
}

/**
 * Saat metni (yerel, saniyeli): tespitin bulunduğu an satırda yazar.
 */
function clockText(atMs) {
  const ms = Number(atMs);
  if (!Number.isFinite(ms)) return "";
  try {
    return new Date(ms).toLocaleTimeString("tr-TR", { hour12: false });
  } catch {
    return "";
  }
}

/**
 * HEDEF YÖNLENDİRMESİ — "12:34:05'te bulundu · bana 4,2 m · 53° · cihaz yönüne
 * göre 35° sağda — hafif sağa dön" + "cihazı sabit tut" uyarısı.
 *
 * Ölçüm burada YAPILMAZ: menzil/kerteriz tespitin `range`idir (`targetRange`),
 * cihazın baktığı yön ÖLÇÜLMÜŞ baştır (`liveSurface` → `headingIndicator`;
 * `panel.scene.facing`). Açı farkı + bant kararı TEK yerde (`targetGuidance`).
 * Yalnız TEK obje seçiliyken yazılır: iki hedefe tek dönüş cümlesi olmaz.
 */
const GUIDANCE_TUNE_INPUTS = Object.freeze([
  { id: "live-guid-duz", index: 0 },
  { id: "live-guid-hafif", index: 1 },
  { id: "live-guid-don", index: 2 },
  { id: "live-guid-yan", index: 3 },
]);

/** Ölçüm halkasının kalıcıya yazılma adımı (her örnekte yazmak pahalı). */
const GUIDANCE_SAMPLE_WRITE_STEP = 5;

/**
 * Yönlendirme örneğini halkaya ekle ve ARALIKLI olarak kalıcıya yaz.
 *
 * Örnek = o turda yazılan işaretli açı (+ metre kanıtlı mesafe). Ölçüm burada
 * yeniden hesaplanmaz: açı `guidanceModel`ten gelir.
 */
function recordGuidanceSample({ deg, distanceM = null }) {
  const next = normaliseGuidanceSamples([
    ...(panel.guidanceSamples || []),
    { deg, at: Date.now(), distanceM },
  ]);
  panel.guidanceSamples = next;
  if (next.length - (Number(panel.guidancePersistedCount) || 0) >= GUIDANCE_SAMPLE_WRITE_STEP) {
    panel.guidancePersistedCount = next.length;
    rememberGuidanceSamples(next);
  }
}

/**
 * BANT AYARI — sınırları yaz, sakla, yönlendirmeyi tazele (TEK yazma yolu).
 *
 * Doğrulama `targetGuidance.normaliseGuidanceBands`te: sınırlar artan değilse
 * ya da aralık dışındaysa VARSAYILAN'a döner (bozuk girdi sahada açılmaz).
 */
function applyGuidanceBands(limits) {
  const next = normaliseGuidanceBands(limits);
  panel.guidanceBands = next;
  rememberGuidanceBands(next);
  renderGuidanceTune();
  renderAnalysis();
}

/** Ayar kutusu dinleyicileri BİR kez bağlanır (ikinci dinleyici yok). */
function bindGuidanceTune() {
  if (panel.guidanceTuneBound) return;
  panel.guidanceTuneBound = true;
  const readInputs = () => GUIDANCE_TUNE_INPUTS.map((item) => $(item.id)?.value ?? "");
  for (const item of GUIDANCE_TUNE_INPUTS) {
    $(item.id)?.addEventListener?.("change", () => applyGuidanceBands(readInputs()));
  }
  $("btn-live-guidance-reset")?.addEventListener?.("click", () => applyGuidanceBands([...DEFAULT_GUIDANCE_BANDS]));
  // ÖNERİ: ölçülen yüzdeliklerden sınır önerir (kural `targetGuidance`te);
  // yeterli örnek yoksa hiçbir şey uygulanmaz — satır sebebi yazar.
  $("btn-live-guidance-suggest")?.addEventListener?.("click", () => {
    const dist = bandDistribution(panel.guidanceSamples, guidanceBandsFromLimits(panel.guidanceBands));
    const suggestion = bandLimitsFromQuantiles(dist.quantiles, { samples: dist.n });
    if (suggestion.ok) applyGuidanceBands(suggestion.limits);
    else renderGuidanceNote();
  });
  // ÖLÇÜMÜ SIFIRLA: halka + oturum sayaçları temizlenir (sınırlar kalır).
  $("btn-live-guidance-clear")?.addEventListener?.("click", () => {
    panel.guidanceSamples = [];
    panel.guidancePersistedCount = 0;
    panel.guidanceHits = Object.fromEntries(GUIDANCE_BAND_KEYS.map((key) => [key, 0]));
    panel.guidanceLast = null;
    rememberGuidanceSamples([]);
    renderGuidanceNote();
    renderAnalysis();
  });
}

/** Ayar kutusunu bas (girdiler + ölçüm satırı). */
function renderGuidanceTune() {
  const state = normaliseGuidanceBands(panel.guidanceBands);
  panel.guidanceBands = state;
  for (const item of GUIDANCE_TUNE_INPUTS) {
    const el = $(item.id);
    if (el && document.activeElement !== el) el.value = String(state[item.index]);
  }
  renderGuidanceNote();
}

/** Ölçüm satırı: bu oturumda hangi bant kaç kez çalıştı (cümle modülden). */
function renderGuidanceNote() {
  const el = $("live-guidance-tune-note");
  if (el) {
    el.textContent = guidanceTuneNoteText({
      hits: panel.guidanceHits,
      lastDeg: panel.guidanceLast,
    });
  }
  // ÖLÇÜM SATIRI: kaç örnek, yüzdelikler, bant payları (cümle modülden).
  const measure = $("live-guidance-measure-note");
  if (measure) {
    measure.textContent = distributionText(
      bandDistribution(panel.guidanceSamples, guidanceBandsFromLimits(panel.guidanceBands)),
    );
  }
}

/* ── YAKLAŞMA SESİ (0.4.805) ─────────────────────────────────────────────
 * Kilitli obje varken cihaz yaklaştıkça bip sıklaşır/tizleşir, üzerine
 * gelince bir kez "obje üzerindesin" denir. Karar `live/targetProximity`te,
 * ses çıkışı `live/proximityAudio`da; panel yalnız mesafeyi okur ve düğmeyi
 * bağlar. Mesafe TEK kaynaktan (`hybrid/targetRange.rangeBetween`); panel
 * kendi hypot'unu yazmaz.
 */
const proximityChannel = createProximityChannel();
// SAHA AYARI (0.4.806): oturumun en yakın/en uzak mesafesi ve anons sayısı —
// operatör bu sayıları okuyup eşikleri birlikte kalibre ediyoruz.
const proximitySession = createProximitySession();
let proximityTimer = null;
let proximitySoundOn = false;
let proximityUnitLabel = null;

function proximityNoteWrite(text) {
  const el = $("live-proximity-note");
  if (el) el.textContent = String(text || "");
}

/** Ayar yüzeyi: canlı mesafe/bip + oturum özeti (sayıyla). */
function proximityMeasureWrite(cue) {
  const live = $("live-proximity-measure");
  if (live) live.textContent = proximityTuningText(cue, { unit: proximityUnitLabel });
  const session = $("live-proximity-session");
  if (session) session.textContent = proximitySessionText(proximitySession.summary(), { unit: proximityUnitLabel });
}

/**
 * Kilit günlüğü: yalnız gerçek değişimde yazılır. Son 5 olay en yeni başta,
 * `#live-lock-log` yuvasının kendi metninde tutulur (panelde ikinci dizi yok).
 */
function lockLogWrite(text) {
  writeLockLog($("live-lock-log"), text);
}

/** Kilitli objenin BU TURDAKİ satırı — kilit konumuyla aynı çerçevede. */
function lockedDetectionRow() {
  const lock = panel.targetLock;
  if (!lock?.position) return null;
  const list = panel.analysis?.detections || [];
  let best = null;
  let bestDistance = Infinity;
  for (const det of list) {
    const pos = targetPosition(det);
    if (!pos || pos.frame !== lock.position.frame) continue;
    const distance = Math.hypot(pos.x - lock.position.x, pos.z - lock.position.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = det;
    }
  }
  // Kilit zaten ölçülen konuma bağlanır; 0,75 birim kilit toleransıdır.
  return bestDistance <= 0.75 ? best : null;
}

function proximityStep() {
  // ÖLÇÜM HER ZAMAN: ses kapalıyken de canlı mesafe/bip sayıları ekranda
  // (operatör eşik denemesi için okuyor). Ses yalnız kutu işaretliyken çıkar.
  const row = lockedDetectionRow();
  if (!row) {
    proximityChannel.reset();
    proximityMeasureWrite(null);
    if (proximitySoundOn) proximityNoteWrite("kilit yok — yaklaşma sesi bekliyor");
    return;
  }
  const device = lastTrackPoint(deviceTrackNow());
  const target = { x: row.scanX, y: row.scanY };
  if (!device || !Number.isFinite(Number(target.x)) || !Number.isFinite(Number(target.y))) {
    proximityChannel.reset();
    proximityMeasureWrite(null);
    if (proximitySoundOn) proximityNoteWrite("cihaz ya da obje konumu ölçülmedi — yaklaşma sesi yok");
    return;
  }
  // Birim KONUM KAPISINDAN bir kez okunur (ikinci birim kararı yok).
  const proximityUnit = probeRangeUnit();
  const range = rangeBetween(device, target, { unit: proximityUnit });
  const distance = range.rangeM ?? range.rangeUnits;
  const unitLabel = range.rangeM !== null ? "m" : null;
  proximityUnitLabel = unitLabel;
  const cue = proximityCueForMeasure(distance, { unit: unitLabel });
  proximitySession.update(distance, { on: cue?.on === true });
  proximityMeasureWrite(cue);
  if (!proximitySoundOn) return;
  const tick = proximityChannel.update({
    distanceM: distance,
    nowMs: Date.now(),
    unit: unitLabel,
  });
  if (tick.beep && tick.cue) proximityAudio.beep({ freqHz: tick.cue.freqHz });
  if (tick.speak) proximityAudio.speak(PROXIMITY_ON_PHRASE);
  proximityNoteWrite(tick.text);
}

function startProximityLoop() {
  if (proximityTimer !== null) return;
  proximityTimer = setInterval(proximityStep, PROXIMITY_TICK_MS);
  proximityStep();
}

function stopProximityLoop(reason = "yaklaşma sesi kapalı") {
  if (proximityTimer !== null) {
    clearInterval(proximityTimer);
    proximityTimer = null;
  }
  proximityChannel.reset();
  proximityNoteWrite(reason);
  proximityMeasureWrite(null);
}

/** Aç/kapat — kapatınca sayaç ve anons durumu SIFIRLANIR. */
function applyProximitySound(on) {
  proximitySoundOn = on === true;
  const toggle = $("live-proximity-sound");
  if (toggle && toggle.checked !== proximitySoundOn) toggle.checked = proximitySoundOn;
  if (!proximitySoundOn) {
    proximityChannel.reset();
    proximityNoteWrite("yaklaşma sesi kapalı");
    // ÖLÇÜM SÜRER: kilit varsa canlı mesafe/bip sayıları görünür kalır
    // (ses kapalıyken de operatör eşik denemesi okuyabiliyor).
    if (panel.targetLock) startProximityLoop();
    else stopProximityLoop();
    return;
  }
  proximityChannel.reset();
  proximityNoteWrite("yaklaşma sesi açık — kilitli obje bekleniyor");
  startProximityLoop();
}

function bindProximitySound() {
  const toggle = $("live-proximity-sound");
  if (toggle) toggle.checked = proximitySoundOn;
  toggle?.addEventListener?.("change", () => applyProximitySound(toggle.checked === true));
  // ÖLÇÜMÜ SIFIRLA: operatör yeni bir deneme turu başlatır (eşik değişimi
  // sonrası eski en yakın/en uzak değerler karışmasın).
  $("btn-live-proximity-reset")?.addEventListener?.("click", () => {
    proximitySession.reset();
    proximityChannel.reset();
    proximityMeasureWrite(null);
  });
  if (!proximitySoundOn) {
    proximityNoteWrite("yaklaşma sesi kapalı");
    proximityMeasureWrite(null);
  }
}

function syncTargetGuidance() {
  const host = document.getElementById?.(GUIDANCE_ID);
  // Tek seçili bulgu (yoksa/çokluysa `null`): seçimin tek okuması zaten var.
  const single = singleSelectedDetection();
  // ELLE YÖN: ölçüm yokken/bayatken yönlendirmeyi TAMAMLAR — cümle bunu
  // "elle yön (doğrulanmadı)" diye söyler (`guidanceModel`), ölçüm gibi sunmaz.
  const facing = panel.scene?.facing || null;
  // Analiz damgası: aynı `analysis` nesnesi için BİR kez alınır (yeni analiz
  // yeni turdur → saat tazelenir).
  if (panel.analysis && panel.guidanceStampSource !== panel.analysis) {
    panel.guidanceStampSource = panel.analysis;
    panel.guidanceStampAt = Date.now();
  }
  const now = Date.now();
  const nowDeg = Number(facing?.deg);
  const prev = panel.guidanceHeading || null;
  // SENSÖR UCU → HEDEF IŞINI (CANLI 3D): uç probun sensör LED'i, hedef seçili
  // gövdenin ÖLÇÜLMÜŞ sahne konumu. Uzaklık TEK yerden (`sensorRay`) gelir;
  // ışın etiketi, sağ üst rozet ve yönlendirme satırı AYNI sayıyı okur — panel
  // ikinci bir mesafe formülü kurmaz. Seçim yoksa ışın silinir (hayalet çizgi yok).
  const sensorTip = state.scene ? liveSensorTipM(state.scene) : null;
  const targetPoint = single && state.scene
    ? liveStructureBodyPosition(state.scene, single, {
      index: Number.isInteger(panel.selectedIndices?.[0]) ? panel.selectedIndices[0] : null,
    })
    : null;
  const sensorRay = state.scene
    ? showSensorRay(state.scene, { probe: sensorTip, target: targetPoint })
    : null;
  if (sensorRay?.ok) invalidate();
  const model = guidanceModel({
    detection: single,
    facing,
    bands: guidanceBandsFromLimits(panel.guidanceBands),
    atText: panel.guidanceStampAt ? clockText(panel.guidanceStampAt) : "",
    headingPrevDeg: prev ? prev.deg : null,
    headingNowDeg: Number.isFinite(nowDeg) ? nowDeg : null,
    dtMs: prev ? now - prev.at : null,
    proximityM: sensorRay?.lengthM ?? null,
  });
  // ÖLÇÜM: hangi bant kaç kez çalıştı — operatör bandı buna bakarak daraltır.
  if (model.visible && model.band && panel.guidanceHits) {
    panel.guidanceHits[model.band] = (Number(panel.guidanceHits[model.band]) || 0) + 1;
    panel.guidanceLast = model.relativeDeg;
  }
  // ÖLÇÜM HALKASI: yalnız gerçekten yazılan (yön ÖLÇÜLMÜŞ) turlar sayılır;
  // elle yön örnek halkasına/baş salınımına girmez (kanıt değil).
  if (model.visible && model.relativeDeg !== null && model.manual !== true) {
    recordGuidanceSample({ deg: model.relativeDeg, distanceM: model.distanceM ?? null });
  }
  renderGuidanceNote();
  if (Number.isFinite(nowDeg) && model.manual !== true) panel.guidanceHeading = { deg: nowDeg, at: now };
  // SAĞ ÜST KİLİT ROZETİ (CANLI 3D): obje kilidi + cihaza göre yön oku/yazısı.
  // Kilit her turda ÖLÇÜLMÜŞ konumla yeniden bağlanır (numara taşınmaz); yön
  // `model`den, dikey fark ölçülen sahne yüksekliklerinden gelir — panel
  // ikinci bir açı/menzil hesabı kurmaz. HUD yoksa bile kilit durumu yazılır
  // (rozet 3D ekrana dönüldüğünde günceldir).
  const badgeProbe = lastMeasurementPoint(panel.scene?.points || []);
  // Kilit YOKKEN seçilen obje kilidi KURAR (`lockFrom`): `lockTarget` önceki kilit
  // olmadan "kilit yok" döndüğü için kilit hiç kurulmuyordu (0.4.783'te canlı
  // hatta ölçüldü) — rozet `kilitli` yazısını hiç göremezdi. Sonraki turlar
  // ölçülen konuma yeniden bağlanır.
  // YENİDEN-KİLİTLENME MASKESİ (0.4.786'da düzeltildi): kilit düştükten
  // sonra her turda `lockFrom(single)` kilidi YENİDEN kuruyordu — rozet bir
  // sonraki turda yine "kilitli"ye dönüp kaybı maskeliyordu (canlı hatta
  // ölçüldü: tespit 11,7 m kaydı, rozet "kilitli" kaldı). Kayıp yazısı YENİ
  // BİR SEÇİM yapılana kadar yaşar: seçim aynı kaldıkça kilit kurulmaz.
  const previousLock = panel.targetLock || null;
  // Hücre boyu KİLİT GÜNLÜĞÜ/TAHMİN için tek yerden okunur (`cellStepOf`).
  const lockStepM = cellStepOf({
    frame: panel.analysis?.frame || null,
    gridRes: panel.analysis?.gridRes || panel.scene?.gridRes || 0,
  }) ?? 0;
  const badgeLock = lockTarget({
    detections: panel.analysis?.detections || [],
    // Geçmiş kilidin KENDİSİNDE taşınır (`history`): ikinci bir dizi yok ve
    // yeni seçimde hız uydurulmaz.
    previous: previousLock || (panel.lockLost ? null : lockFrom(single)),
    stepM: lockStepM,
    predict: TARGET_LOCK_PREDICT_DEFAULT,
  });
  // SEÇİM YOKKEN KİLİT KAYBI SUSMAZ: obje 3 m'den fazla kopunca analiz
  // seçimi bırakıyor, `guidanceModel` gizli kalıyordu ve rozet "kilit
  // bırakıldı"yı HİÇ yazamıyordu (0.4.783'te canlı hatta ölçüldü: kilit
  // düşünce yazı boşalıyordu — operatör kilidin düştüğünü göremezdi).
  // Kilit kaybı turunda rozet yalnız sebep modeliyle yazılır; bir sonraki
  // turda `panel.targetLock` zaten `null` olduğu için susar.
  // Kilit kaybı SEBEBİ TURDAN TURA KALIR: kilit düşünce rozet susmuyor, yeni
  // bir seçim yapılana (ya da sahne temizlenene) kadar "kilit bırakıldı"yı
  // taşır — yoksa operatör kilidin düştüğünü görmeden obje yönüne güvenirdi.
  if (badgeLock.released === true) panel.lockLost = true;
  // Kayıp yazısını yalnız BAŞARILI bir kilit (yeni seçim) siler; seçim aynı
  // kaldıkça "kilit bırakıldı" ekranda kalır (maskeleme yok).
  if (badgeLock.ok) panel.lockLost = false;
  // SEÇİM KİLİDİ MASKELEMEZ (0.4.786'da düzeltildi): kilit düşerken analiz
  // seçimi bırakmayabilir (seçim yeni tespitin 0. satırına kayar) — eski
  // `!single` koşulu yüzünden "kilit bırakıldı" yazısı HİÇ doğmuyordu.
  const releaseNote = badgeLock.released === true || panel.lockLost === true;
  panel.targetLock = badgeLock.ok
    ? {
      key: badgeLock.key,
      name: badgeLock.name,
      position: badgeLock.position,
      // Ölçü bandı kapısı sonraki turda AYNI tespitle karşılaştırılır.
      detection: panel.analysis?.detections?.[badgeLock.index] ?? null,
      // KİLİT GEÇMİŞİ: son üç kabul edilen konum (hız/tahmin girdisi).
      history: [...(previousLock?.history || []), badgeLock.position].slice(-3),
    }
    : null;
  // GÜNLÜK: yalnız bırakma / tahminli taşıma / kimlik değişimi (her turda değil).
  const lockEvent = lockChangeText({ previous: previousLock, next: badgeLock, stepM: lockStepM });
  if (lockEvent) lockLogWrite(lockEvent);
  // ESKİ KAYIP SATIRI YENİ KİLİDİN ALTINDA KALMAZ: kilit DÜŞTÜKTEN sonraki ilk
  // başarılı kilit (operatörün yeni seçimi) temiz sayfa açar. Kilit ayaktayken
  // yapılan seçim geçmişi SİLMEZ: günlük oturumun kilit olaylarıdır, son seçimin
  // olayları değil. (Temizlemenin öteki noktaları: odak bırakma, sahne, oturum.)
  else if (!previousLock && badgeLock.ok === true) lockLogWrite("");
  // KİLİT VARSA ÖLÇÜM DÖNGÜSÜ: yaklaşma sayıları ses kapalıyken de görünür.
  // Kilit yoksa döngü durur (boş yere 100 ms tur koşmaz).
  if (panel.targetLock) startProximityLoop();
  else if (proximityTimer !== null) stopProximityLoop(proximitySoundOn ? "kilit yok — yaklaşma sesi bekliyor" : "yaklaşma sesi kapalı");
  // YAPIŞKAN KAYIP GİRDİSİ: kilit bir kez düştüyse sonraki turlarda
  // `lockTarget` "yok" döner (`released` false) — rozet yine "kilit
  // bırakıldı" yazmalı. Tek biçimlendirici `targetLockBadge`; panel kendi
  // metnini kurmaz, yalnız kayıp bayrağını girişe taşır.
  const badgeInput = panel.lockLost === true
    ? {
      ...badgeLock,
      released: true,
      reason: badgeLock.reason || "hedef kayboldu — kilit bırakıldı",
    }
    : badgeLock;
  setStageTargetLock(targetLockBadge({
    model: model?.visible === true || !releaseNote
      ? model
      : { visible: true, relativeDeg: null, distanceM: null },
    lock: badgeInput,
    verticalOffsetM: verticalOffsetM({ probe: badgeProbe, target: single }),
    proximityM: sensorRay?.lengthM ?? null,
  }));
  if (!host) return model;
  // OTONOM TARAMA: işaretli hedef varsa satır ONU yönlendirir (menzil + dönüş
  // + "hedef üzerindesin"); metin `autoSurveyPlan.navigationStep`ten gelir —
  // panel ikinci bir menzil/açı cümlesi kurmaz. Seçim yoksa model zaten gizli.
  const rangeUnit = probeRangeUnit();
  const target = panel.autoSurvey?.target || null;
  const probe = lastMeasurementPoint(panel.scene?.points || []);
  // Hedef değiştiyse önceki menzil O hedefin değildir: karşılaştırma sıfırlanır
  // (iki ayrı bulgunun mesafesi kıyaslanmaz).
  const targetKey = target ? `${target.label}|${target.scanX}|${target.scanY}` : null;
  if (panel.surveyNavTarget !== targetKey) {
    panel.surveyNavTarget = targetKey;
    panel.surveyNavKey = null;
    panel.surveyNavSample = null;
    panel.surveyNav = null;
  }
  // AYNI hedef + AYNI ölçüm noktası = AYNI cümle: trend örneği her çağrıda
  // ilerlemez (aynı noktayı iki kez örneklemek "soğuma yok" yazardı).
  // BAŞ DA ANAHTARDA: yerinde dönen operatörün ölçülen başı değişince dönüş
  // cümlesi TAZELENİR — eskiden anahtar yalnız hedef+ölçüm noktasıydı, yani
  // durup yön değiştirmek eski "sağa dön"ü ekranda bırakıyordu. Ölçülen açı
  // 1°ye yuvarlanır (kapı zaten 12 örnekle karar veriyor; ikinci eşik yok).
  const facingKey = Number.isFinite(Number(facing?.deg)) ? Math.round(Number(facing.deg)) : "";
  // ELLE ÖLÇÜM DEĞİL: etiket (ve dolayısıyla cümle) değişince tazelenmeli.
  const facingSource = facing?.manual === true ? "elle" : "olcum";
  const navKey = target
    ? `${targetKey}|${probe?.x ?? ""}|${probe?.y ?? ""}|${panel.surveyPlan?.passIndex ?? ""}|${facingKey}|${facingSource}`
    : null;
  let nav = null;
  if (target) {
    nav = panel.surveyNavKey === navKey && panel.surveyNav
      ? panel.surveyNav
      : navigationStep({
        target,
        probe,
        facing,
        unit: rangeUnit,
        plan: panel.surveyPlan,
        previous: panel.surveyNavSample,
      });
    // Yeni ölçüm noktası: karşılaştırma örneği ilerler (menzil okunamadıysa
    // örnek korunur — ölçülemeyen tur trendi bozmaz).
    if (nav?.sample) panel.surveyNavSample = nav.sample;
    panel.surveyNavKey = navKey;
    panel.surveyNav = nav;
  }
  const visible = model.visible === true || nav?.ok === true;
  host.hidden = !visible;
  host.textContent = !visible
    ? ""
    : `${nav?.ok ? nav.text : model.text}${model.alert ? ` · ${model.alert}` : ""}`;
  return model;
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
  // YENİ SEÇİM KİLİDİ YENİDEN KURAR: kilit düşmesinden sonra operatör satıra
  // yeniden basınca rozet "kilitli"ye döner (kayıp yazısı yeni seçimin
  // kararını maskelemez).
  panel.lockLost = false;
  panel.targetLock = null;
  // OTONOM HEDEF: tek seçili bulgu işaret olur (seçim tek yazıcıdan geçer).
  refreshFocusWindow();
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
  // Sahadaki konum künyeye yazılır (ölçüldüyse): operatör seçtiği gövdeyi
  // sahada bulabilsin. Konum yoksa künye eski hâlinde kalır (uydurma yok).
  const scanPos = formatObjectScanPosition(lastRow);
  const title = unique.length === 1
    ? `${objectCardTitle(lastRow, rows.indexOf(lastRow) + 1)} · ${formatObjectSize(lastRow)}${scanPos ? ` · konum ${scanPos}` : ""}`
    : `${unique.length} obje · ${formatObjectCounts(selectedRows)} · ${formatDepthRange(focus)}${focus.fits ? "" : " \u00b7 aral\u0131k s\u0131\u011fmad\u0131"}`;
  // KADRAJ: ana ekran HEP ölçüm çerçevesini içine alsın — odak yakınlaşması
  // çerçevenin kenarını kırpmasın (alt sınır tek kuraldan: `frameFitDistanceM`).
  const heightScale = depthKnown ? focus.heightScale : FLY_CAMERA_DEFAULT_HEIGHT_SCALE;
  const minDistanceM = frameFitDistanceM({
    frame: panel.scene?.frame,
    point,
    heightScale,
    fovDeg: Number(state.camera?.fov) || undefined,
    aspect: Number(state.camera?.aspect) || undefined,
  });
  flyCameraTo(point, hit.radiusM, title, {
    heightScale,
    minDistanceM: minDistanceM ?? undefined,
  });
  // Kamera aralığı sığdırır ama gövde başına hiza kuramaz: ölçek hangi gövdenin
  // hangi derinlikte olduğunu gösterir (uçuşla birlikte görünür).
  applyDepthScale(selectedRows);
  renderAnalysis();
  // 2B harita seçimi ANINDA göstersin (tur beklemesin): planKey seçimi taşır.
  renderPlanMap();
  // Çerçeve kamera uçuşundan ÖNCE kurulur; kare döngüsü her çizimde tazeler.
  paintSelectionFrames();
}

/**
 * Seçimin DERİNLİK ÖLÇEĞİNİ HUD'a ver — odak uçuşuyla birlikte görünür.
 *
 * Ölçek modeli `liveDepthScale`ten gelir (bant + gövde çentikleri); kamera
 * kararı aynı kuraldan (`focusCameraForDepths`) okunur, ayrı min/max yok.
 * Tek derinlikte/ölçümsüz seçimde ölçek çizilmez (uydurma bant yok); HUD
 * görünürlüğü modül kapısının kararıdır (`showStageDepthFocus`).
 *
 * @param {Array} selectedRows — seçili satırlar (`depthM` ölçülen derinlik)
 */
function applyDepthScale(selectedRows = []) {
  // Zincir TEK yerde (`ui/stageDepthFocus`): KAYIT ANALİZİ ve 3D RADAR da aynı
  // kapıyı kullanır — burada ikinci bir model kurulmaz.
  showStageDepthFocus(selectedRows.map((row) => Number(row.depthM)));
  // ALT KÜNYE: tür sayımı + değerli metal olasılığı aynı analizden (tek karar
  // yerleri `objectSummary.targetKindText` · `metalSignature.preciousProbability`).
  const detections = panel.analysis?.detections || [];
  const precious = preciousProbability(detections);
  // HANGİ OBJE + ORAN: tablo numarası listenin KENDİ satırlarından çözülür
  // (`objectRows` güç/ölçü sırasına göre numaralar; panel ikinci numara yazmaz).
  setStageFootTargets({
    targets: targetKindText(detections),
    precious: {
      ...precious,
      detail: preciousObjectText(precious, { rows: panel.analysis?.rows || [] }),
    },
  });
}

/**
 * Seçim çerçevesinin katmanı — `#viewer` içinde BİR kez kurulur.
 *
 * Z-index'i HUD'un üstünde ama tuvalin altındadır; `pointer-events:none`
 * olmadan gövde seçimi (`liveBodyPick`) tıklamayı alamazdı.
 */
let _frameLayer = null;
function selectionFrameLayer(viewer) {
  if (_frameLayer && (!_frameLayer.parentElement || _frameLayer.parentElement === viewer)) {
    return _frameLayer;
  }
  if (!viewer || typeof viewer.appendChild !== "function") return null;
  if (typeof document.createElement !== "function") return null;
  const layer = document.createElement("div");
  layer.id = "live-sel-frames";
  layer.className = "live-sel-frames";
  layer.setAttribute?.("aria-hidden", "true");
  layer.hidden = true;
  viewer.appendChild(layer);
  _frameLayer = layer;
  return layer;
}

/** Çerçeve düğümlerini mevcut sınırlara oturt (fazlaysa gizle). */
function renderSelectionFrames(layer, rects) {
  const frames = layer.children || [];
  layer.hidden = rects.length === 0;
  for (let i = 0; i < rects.length; i += 1) {
    let frame = frames[i];
    if (!frame) {
      frame = document.createElement("div");
      frame.className = "live-sel-frame";
      for (const corner of ["tl", "tr", "bl", "br"]) {
        const arm = document.createElement("i");
        arm.className = `live-sel-arm ${corner}`;
        frame.appendChild(arm);
      }
      layer.appendChild(frame);
    }
    const rect = rects[i];
    frame.hidden = false;
    frame.style.left = `${rect.left}px`;
    frame.style.top = `${rect.top}px`;
    frame.style.width = `${rect.width}px`;
    frame.style.height = `${rect.height}px`;
  }
  for (let i = rects.length; i < frames.length; i += 1) frames[i].hidden = true;
}

/**
 * Seçili gövdelere köşe parantezi çiz — seçimin tek okunur işareti.
 *
 * Gövdeler sahnedeki seçim kümesinden okunur (`userData.selected`); panel
 * kendi seçim listesini ikinci kez yorumlamaz. Çizilemeyen gövde (kamera
 * içinde/ekran dışı) çerçevesiz kalır — yanlış kutu çizilmez.
 */
function paintSelectionFrames() {
  const viewer = $("viewer");
  const layer = selectionFrameLayer(viewer);
  if (!layer) return;
  const group = liveStructuresGroup(state.scene);
  const indices = Array.isArray(group?.userData?.selected) ? group.userData.selected : [];
  const bodies = indices.map((index) => group.children[index]).filter(Boolean);
  const width = Number(viewer?.clientWidth) || 0;
  const height = Number(viewer?.clientHeight) || 0;
  renderSelectionFrames(layer, selectionScreenRects(bodies, state.camera, width, height));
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
function clearLiveFocus({ restoreCamera = true, releaseLock = true } = {}) {
  const had = panel.selectedIndices.length > 0;
  panel.selectedIndices = [];
  // SEÇİM BIRAKILDI = KİLİT BIRAKILDI (0.4.786): operatör odağı bırakınca
  // rozet eski kilidi "kilitli" diye taşıyamaz — kayıp yazısı YENİ SEÇİME
  // kadar kalır (kilit kaybının gerçek akışı: seçim bırakıldı).
  if (releaseLock && panel.targetLock && panel.lockLost !== true) {
    panel.targetLock = null;
    panel.lockLost = true;
    // Kilit sıfırlandı: oturum günlüğü de temizlenir (bayat olay taşınmaz).
    lockLogWrite("");
  }
  // Odak kalkınca otonom hedef de kalkar (bayat hedefe yönlendirme olmaz);
  // planı `refreshFocusWindow` hedeften yeniden türetir.
  panel.autoSurvey = clearTarget(panel.autoSurvey);
  refreshFocusWindow();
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
  // Seçim kalkınca haritadaki vurgu da kalkar (aynı anahtar: boş seçim).
  renderPlanMap();
  paintSelectionFrames();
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
function lockRadarFocus() {
  if (panel.sceneMode !== PROBE_VIEW_MODES.PROBE_RADAR || !state.scene) return null;
  const target = radarFocusTarget(panel.analysis?.detections || []);
  const key = target?.key ?? null;
  // Aynı hedef: kamera yerinde kalır (her 2,5 s'de yeniden uçmak titretir).
  if (key === panel.radarFocusKey) return target;
  const wasLocked = panel.radarFocusKey != null;
  panel.radarFocusKey = key;
  if (!target) {
    // KİLİT ÇÖZÜLDÜ (hedef yok): kamera HÂLÂ bizim kilidimizden geliyorsa son
    // otomatik kadraja YUMUŞAK döner. Operatör kilitten sonra kamerayı elle
    // oynattıysa dönülmez (onun pozu kazanır) — `returnToAutoPose` da bunu
    // otomatik pozdayken reddeder.
    if (wasLocked && !(panel.lastGestureMs > panel.radarLockAt)) {
      returnToAutoPose({ surface: panel.scene, stage: stage(), invalidate });
    }
    return null;
  }
  // Çapa ÖLÇÜLEN ayak izinden (`focusLiveStructures`): yarıçap uydurulmaz.
  const hit = focusLiveStructures(state.scene, [target.detection]);
  if (!hit) return null;
  // Derinlik kararı aynı kuraldan; bilinmiyorsa taban yükseklik korunur.
  const depth = probeBeamDepthM([target.detection]);
  const focus = focusCameraForDepths(depth === null ? [] : [depth], {
    radiusM: hit.radiusM,
    fovDeg: Number(state.camera?.fov) || undefined,
  });
  // Kural: kilit YALNIZ kamerayı yaklaştırıyorsa uygulanır (küçük hedefte
  // `flyCameraDistance` tabanı kamerayı geriye itebilir — ölçüldü 0.4.536).
  const currentDistance = state.camera?.position
    ? state.camera.position.distanceTo(hit.position)
    : null;
  // KADRAJ: kilit de ölçüm çerçevesini kırpmaz — sınır tek kuraldan.
  const heightScale = depth === null ? FLY_CAMERA_DEFAULT_HEIGHT_SCALE : focus.heightScale;
  const minDistanceM = frameFitDistanceM({
    frame: panel.scene?.frame,
    point: hit.position,
    heightScale,
    fovDeg: Number(state.camera?.fov) || undefined,
    aspect: Number(state.camera?.aspect) || undefined,
  });
  // Kilit kararı EFEKTİF uzaklıkla verilir: kadraj sınırı pozu geriye itiyorsa
  // "yaklaştırıyor" sayılmaz (0.4.536 kuralı aynen).
  if (!radarLockApplies({
    lockDistanceM: Math.max(flyCameraDistance(hit.radiusM), minDistanceM ?? 0),
    currentDistanceM: currentDistance,
  })) {
    return target;
  }
  flyCameraTo(
    hit.position,
    hit.radiusM,
    target.detection.label || null,
    { heightScale, minDistanceM: minDistanceM ?? undefined },
  );
  panel.radarLockAt = Date.now();
  return target;
}

function liveBuildUpStepM(scene) {
  const width = Number(scene?.frame?.widthM);
  const length = Number(scene?.frame?.lengthM);
  const res = Number(scene?.gridRes);
  if (!Number.isFinite(width) || !Number.isFinite(length) || !Number.isFinite(res) || res <= 0) {
    return 0.5;
  }
  return ((width + length) / 2) / res;
}

/**
 * VOKSEL RADAR KÖPRÜSÜ: ÖLÇÜLEN derinlik hücrelerini radar katmanına yayınlar.
 *
 * Kaynak tek: CANLI 3D analizinin `depth.depthGrid`i (ikinci derinlik hesabı
 * yok). Katman kapalıysa denetleyici yalnız state'i tazeler — sahne çizilmez.
 */
function publishVoxelRadarDepth(analysis, options = {}) {
  import("../ui/voxelRadarController.js")
    .then(({ syncVoxelRadarDepth }) => syncVoxelRadarDepth(analysis, options))
    .catch(() => {
      // Radar modülü yüklenemezse canlı analiz yolu etkilenmez.
    });
}

let _voxelRadarApiPromise = null;

/** Radar denetleyicisi TEK kez yüklenir: her karede yeni chunk isteği yok. */
function voxelRadarApi() {
  if (!_voxelRadarApiPromise) {
    _voxelRadarApiPromise = import("../ui/voxelRadarController.js")
      .catch(() => {
        _voxelRadarApiPromise = null;
        return null;
      });
  }
  return _voxelRadarApiPromise;
}

/**
 * KONUM İZİ → 3B RADAR. Manyetik/çıpa izi aynı konum modülünden gelir; burada
 * ikinci bir koordinat hesabı YOKTUR. Yalnız iz DEĞİŞTİĞİNDE yayınlanır:
 * durum satırı her turda koşsa da aynı iz yeniden kurulmaz.
 */
function publishVoxelRadarPosition(track) {
  const points = Array.isArray(track?.points) ? track.points : [];
  const last = points[points.length - 1] || null;
  const px = track?.position?.x ?? last?.x ?? "";
  const py = track?.position?.y ?? last?.y ?? "";
  const key = track?.ok === true
    ? [track.mode || "", points.length, px, py, track.reason || ""].join("|")
    : "none";
  if (key === panel.radarPositionKey) return;
  panel.radarPositionKey = key;
  voxelRadarApi().then((api) => {
    api?.syncVoxelRadarPosition?.(track?.ok === true ? track : null);
  });
}

/**
 * Canlı yeniden hesap süresi (opt-in). Bayrak kapalıyken yalnız gövde çağrılır;
 * açıkken her turun ms süresi konsola yazılır. Varsayılan: kapalı.
 *   localStorage.setItem("votex_live_timing", "1")  → aç
 *   localStorage.removeItem("votex_live_timing")     → kapat
 */
const LIVE_TIMING_KEY = "votex_live_timing";
function liveTimingEnabled() {
  try {
    return globalThis.localStorage?.getItem(LIVE_TIMING_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Gecikme bütçesi denetimi açık mı? (varsayılan: kapalı)
 *   localStorage.setItem("votex_latency_audit", "1") → aşama bütçesini yaz.
 */
function liveLatencyAuditEnabled() {
  try {
    return globalThis.localStorage?.getItem("votex_latency_audit") === "1";
  } catch {
    return false;
  }
}

function runLiveAnalysis(options = {}) {
  // Her tur aşamaları damgalar (capture · ledger · detection · note · render);
  // log yalnız yukarıdaki iki anahtardan biri açıksa basılır.
  const timing = panel.latencyBudget || createLatencyMeter();
  panel.latencyBudget = null;
  const result = runLiveAnalysisBody(options, timing);
  // DUYARLI ANALİZ BÜTÇESİ: son turun toplam süresi sonraki aralığa girdi olur.
  // Bu bir analiz turu DEĞİL; maliyet zaten ölçülen aşama damgalarından gelir.
  const cost = Number(timing.snapshot()?.totalMs);
  panel.analysisCostMs = Number.isFinite(cost) ? cost : null;
  if (liveTimingEnabled() || liveLatencyAuditEnabled()) {
    const budget = analysisBudgetInterval({
      selectedMs: autoAnalyzeIntervalMs(),
      costMs: panel.analysisCostMs,
    });
    console.info(
      `[votex-live-budget] ${latencyBudgetText(timing)} · ${analysisBudgetText(budget)} · cells=${panel.scene.cells.length} · pass=${Number(panel.ledger?.pass) || 0}`,
    );
  }
  return result;
}

function runLiveAnalysisBody({ refit = true } = {}, timing = null) {
  // Eski odak YENİ tespitlere taşınmaz: seçim, geri dönüş pozu ve klavye imleci
  // bırakılır — yoksa durum satırı "Odak: 18. METAL" derken liste seçimsiz
  // kalıyordu ve gövde vurgusu eski nesneye aitti (ölçüldü). Kamera uçuşu YOK:
  // aşağıda kadraj zaten yeniden kurulur.
  // Analiz kendi seçimini bırakır: kilidi BIRAKMAZ (kilit analizle yürür).
  if (panel.selectedIndices.length > 0 || panel.focusReturn) {
    clearLiveFocus({ restoreCamera: false, releaseLock: false });
  }
  // Seçim yokken de eski ölçek kalmasın (analiz yeni nesneler üretir).
  clearStageDepthFocus();
  const replayingNow = recordingMode(panel.recording) === LIVE_MODE_REPLAY;
  // Birim tek kez okunur: konum kestirimi ve menzil aynı kanıtı kullanır.
  const positionUnit = probeRangeUnit();
  // ÖLÇÜLMÜŞ CİHAZ İZİ: kalibrasyon yoksa/kapı reddettiyse 0 nokta ve sebep
  // döner; menzil satırı sayı yerine sebebi yazar (`deviceTargetLink`).
  const deviceTrack = deviceTrackNow();
  panel.analysis = analyzeLiveCells({
    cells: panel.scene.cells,
    frame: panel.scene.frame,
    gridRes: panel.scene.gridRes,
    // Operatörün birleştirme seçimi (boşluk · tünel · oda · metal).
    mergeClasses: mergeClassesNow(),
    timing,
    ledger: panel.ledger,
    // OYNATMA: kare aralığı 120 ms — 6 karelik geri çekme toplu düşüş gibi
    // görünüyordu. Oynatmada daha uzun pencere (canlı varsayılanı değişmez).
    ledgerRetractPasses: replayingNow ? REPLAY_LEDGER_RETRACT_PASSES : null,
    // İZ KATMANI: liste/sahne iz kimliği+yaş+güven taşır. Yeni tespit ilk
    // karede görünür (test/operatör akışı beklemez) ama `tentative` işaretlidir;
    // ikinci turda `confirmed` olur. Kaybolan iz en az 3 tur söner.
    tracker: panel.tracker,
    trackConfirmHits: TRACK_CONFIRM_HITS,
    trackRetractPasses: replayingNow ? REPLAY_TRACK_RETRACT_PASSES : null,
    // KİMLİK ÇAPASI (canlı): eşleştirme izin İLK ölçüsüne göre yapılır — satır
    // her turda son ölçüye kayınca komşu tespitleri yutuyordu (defterde 0.4.675
    // ölçüldü; canlı liste iz katmanını okuduğu için aynı hata burada kalmıştı).
    // Ölçüldü (3 gerçek kayıt, 180 s = 49–64 analiz turu): iz 517→534 · 514→516 ·
    // 142→159, ömür medyanı ve tek-kare kayıp AYNI, sayı oynaklığı 2/3 kayıtta
    // düştü (`reports/canli-sinyal/tespit-takip.md`). OYNATMA 120 ms karede
    // ölçülmedi → orada kapatılır (davranış değişmez).
    // SINAMA KAPISI: e2e ölçümü aynı girdiyle çapa AÇIK/KAPALI koşumu yapabilsin
    // diye yalnız test süreci `__VOTEX_TEST_TRACK_ANCHOR__ = false` yazar; üretimde
    // tanımsızdır → canlıda HER ZAMAN açık, oynatmada kapalı.
    matchAnchor: !replayingNow && globalThis.__VOTEX_TEST_TRACK_ANCHOR__ !== false,
    // KONUM KESTİRİMİ: iz geçmişi + çerçeve. Birim ölçülen konum kanıtından
    // (`probeRangeUnit`); kanıt yoksa "çerçeve birimi" — metre uydurulmaz.
    positionEstimator: panel.positionEstimator,
    positionUnit,
    // YAKALAMA ETİKETİ: yeni tespit/iz "ne zaman, nerede, cihaz o an nerede"
    // bilgisini taşır (`live/detectionCapture`); ilk turda yazılır, korunur.
    capture: {
      atMs: Date.now(),
      devicePoint: lastTrackPoint(deviceTrack),
      unit: positionUnit,
    },
    // Sahadaki konum: çerçevenin cihaz uzayındaki origin'i (ızgara yerleştirmesi
    // `buildDataGrid`te; ikinci bir dönüşüm yok).
    origin: panel.scene.stats?.origin ?? null,
    // HEDEF MENZİLİ: referans probun SON ölçüm noktası (operatörün durduğu yer),
    // birim ölçülen konum kanalından (`probeRangeUnit`) — adım ızgarasında “birim”.
    from: lastMeasurementPoint(panel.scene.points),
    unit: positionUnit,
    deviceTrack,
    // Sıra tercihi analizde okunur: satırlar panelde değil TEK kaynakta sıralanır.
    sizeOrder: objectSizeOrderEnabled(sizeOrderMode()),
    // TAŞIMA-DUYARLI TAZELİK: analiz sonucu da link tazeliği damgası taşır.
    link: deviceSession.health(),
    // SABİT kipte tespit künyesi sıra ızgarasını söyler (panel cümle kurmaz).
    gridNote: fixedScanNow() ? FIXED_SCAN_GRID_NOTE : "",
  });
  // LİSTE: öncelik (onaylı → ayak izi → tazelik) + görünür satır sınırı.
  // Analiz/3B gövdeler DEĞİŞMEZ; yalnız liste kırpılır (`hidden` sayısı taşınır).
  rebuildLiveRows();
  // SAHNE DERİNLİK CETVELİ: birim ANALİZDEN okunur ("m" yalnız konum metre
  // ise); cetvel kendi birimini uydurmaz (`stageHud` bunu okur).
  state.liveDepthUnit = normaliseDepthUnit(panel.analysis.depthUnit);
  // PERİYOTLU KAYIT: onaylanmış bulgu → bölüt dönüşü (dosyayı Rust keser).
  void maybeRotateRecording();
  // Konum durumunu bir sonraki tura taşı (modül durumu mutasyona uğratmaz).
  panel.positionEstimator = panel.analysis.positionState || panel.positionEstimator;
  // İZ GEÇMİŞİ: bu turun ölçülen kestirimleri izlere eklenir (aynı turda ikinci
  // çağrı noktayı iki kez yazmaz; kestirim yoksa iz açılmaz).
  const trail = appendTrailEstimates(
    panel.trailSmoother,
    panel.analysis.positionEstimates || [],
  );
  panel.trailSmoother = trail.state;
  panel.trailEstimate = bestPositionEstimate(panel.analysis.positionEstimates || []);
  // Ölçülen derinlik haritası radar katmanına gider (kaynak: bu analiz).
  // OYNATMA: kare başına analiz olduğu için derinlik EMA ile taşınır (ani
  // sıçrama yok). Canlı yolda smoothing 0 — mevcut davranış değişmez.
  publishVoxelRadarDepth(panel.analysis, {
    smoothing: replayingNow ? 0.35 : 0,
    retractPasses: replayingNow ? REPLAY_RADAR_DEPTH_RETENTION_PASSES : null,
  });
  // "ÜZERİNE İNŞA": yalnız boşlukların düşük-alan maskesinden dördüncü köşe
  // ÖNERİSİ. Tespit listesine/sayaca/rapora yazılmaz; 3B'de hayalet çizilir.
  // OTOMATİK TEKRAR KAPISI: ilk kez görülen öneri çizilmez; aynı geometri
  // ikinci ardışık analizde görülürse çizilir. Operatör onayı yoktur.
  const rawBuildUp = buildUpProposals({
    detections: panel.analysis.detections,
    cells: panel.scene.cells,
    frame: panel.scene.frame,
    gridRes: panel.scene.gridRes,
  });
  const buildUpStability = panel.buildUpGate.update(rawBuildUp.proposals, {
    stepM: liveBuildUpStepM(panel.scene),
  });
  panel.buildUp = {
    ...rawBuildUp,
    rawProposals: rawBuildUp.proposals,
    proposals: buildUpStability.visible,
    stability: buildUpStability,
  };
  // Yeni sonuç = yeni nesneler: eski seçim/geri dönüş pozu ve KLAVYE imleci
  // taşınmaz (Tab yeniden ilk satırdan başlar).
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  panel.listFocusIndex = null;
  panel.focusReturn = null;
  // PANEL RENDER aşaması: gövdeler + liste + durum satırı çizimi.
  const renderStarted = timing ? performance.now() : 0;
  if (state.scene) {
    drawStructures();
    if (panel.analysis.detections.length > 0) {
      // Elle 🔎: kadraj ANINDA kurulur. Eş zamanlı tazeleme (`refit:false`)
      // operatörün kamerasına dokunmaz — ama SONRADAN çizilen gövdeler
      // kadrajın dışına taşıyorsa ve kamera hâlâ otomatik pozdaysa aynı
      // sözleşme (`liveSurface.refitIfContentChanged`) kadrajı tazeler.
      if (refit) refitSurface({ surface: panel.scene, stage: stage(), invalidate });
      else refitIfContentChanged({ surface: panel.scene, stage: stage(), invalidate });
    }
  }
  // Analiz imzası: bu sonucun hangi |B| içeriğinden doğduğunu taşır (eş
  // zamanlı kapı aynı sayı + aynı içerikte boşuna koşmasın).
  if (panel.analysis) panel.analysis.signature = sceneSignature(panel.scene.cells);
  renderAnalysis();
  // RADAR KİLİDİ: yeni tespit geldiyse çekim hedefe kilitlenir (hedef yoksa
  // anahtar temizlenir ve içerik kadrajı yeniden serbest kalır).
  lockRadarFocus();
  // MİNİ HEDEF KAMERASI: hedef seçimi AYNI kuraldan (`radarFocusTarget`); hedef
  // yoksa `null` kalır ve mini kadraj içeriğe döner (uydurma hedef yok).
  panel.miniTarget = radarFocusTarget(panel.analysis?.detections || [])?.detection ?? null;
  renderMini();
  // ODAK: hedef değiştiyse pencere yeniden kurulur (yoksa kutu kapanır).
  refreshFocusWindow();
  renderStatus();
  // Yeni analiz YENİ derinlik demek: işaret satırları ölçülen derinliği burada
  // okur (`voidEvidence` anahtarı `depthGrid` sayısını taşır).
  renderVoidDraw();
  if (timing) timing.sample("render", performance.now() - renderStarted);
  invalidate();
  // YAKALAMA KÜNYESİ: bu turda DOĞAN etiketler açık kayda yazılır (her etiket
  // bir kez). Kayıt yoksa hiçbir şey yazılmaz; liste yine ekranda/dışa
  // aktarımda durur — künye yalnız TAŞIMA yoludur.
  void noteNewCaptures(panel.analysis?.rows || []);
  // DÖNÜŞ SÖZLEŞMESİ: tur koştuysa sonucun kendisi döner. Çağıran köprü
  // (`analyzeLiveScreenFromRadar`) "koştu mu?" sorusunu bu değerle cevaplar;
  // eskiden gövde hiçbir şey döndürmüyordu ve radar çubuğu analiz KOŞARKEN
  // "Analiz için ölçüm yok" yazıyordu (ölçüldü: 625 hücre, liste/gövdeler
  // tazelendi, satır yalan söyledi).
  return panel.analysis;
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
 * Seçili eş zamanlı tazeleme aralığı (ms).
 *
 * Seçici DOM'dadır (`#live-auto-interval`; seçenekler `liveAnalysis`
 * `AUTO_ANALYZE_INTERVAL_CHOICES` = 1 s · 2,5 s · 5 s). Tanınmayan/okunamayan
 * değer varsayılana düşer (`normaliseAutoAnalyzeInterval`) — burada ikinci bir
 * aralık listesi yok. Elle 🔎 analizi bu aralık SINIRLAMAZ.
 */
function autoAnalyzeIntervalMs() {
  const el = $("live-auto-interval");
  return normaliseAutoAnalyzeInterval(el ? el.value : null);
}

/**
 * Bütçe girdisi: son analizin ÖLÇÜLEN maliyeti (ms).
 *
 * Üretimde `panel.analysisCostMs` (tur ölçerinden); başsız testte verilen
 * okuyucu kazanır. `null` = ölçüm yok → bütçe devreye girmez.
 */
function probeAnalysisCost() {
  if (typeof panel.readAnalysisCost === "function") {
    const n = Number(panel.readAnalysisCost());
    return Number.isFinite(n) ? n : null;
  }
  return panel.analysisCostMs;
}

/**
 * BİRLEŞTİRME SINIFLARI: düğme ↔ tercih. Sınıf listesi ve doğrulama TEK
 * yerde (`live/metalInVoid` → `normaliseMergeClasses`); panel kendi kuralını
 * yazmaz, yalnız düğmelerin `aria-pressed` durumunu basar.
 */
const MERGE_TOGGLE_IDS = Object.freeze({
  void: "live-merge-void",
  tunnel: "live-merge-tunnel",
  room: "live-merge-room",
  building: "live-merge-building",
  metal: "live-merge-metal",
});

function mergeClassesNow() {
  return normaliseMergeClasses(readUiMemory().liveMergeClasses);
}

/** Düğme durumunu verilen sınıf haritasına kur (yazma YOK). */
function paintMergeToggles(classes) {
  const gates = normaliseMergeClasses(classes);
  for (const [key, id] of Object.entries(MERGE_TOGGLE_IDS)) {
    const el = $(id);
    if (!el) continue;
    const on = gates[key] !== false;
    el.setAttribute("aria-pressed", on ? "true" : "false");
    el.classList.toggle("is-off", !on);
  }
}

/**
 * Bir sınıfı aç/kapa: tercih saklanır ve analiz ÜRETİM YOLUNDAN yeniden koşar.
 *
 * Neden yeniden koşar: sınıf kapıları `analyzeLiveCells`e GİRDİdir; eski
 * sonucu yeniden basmak (eski `renderAnalysis`) birleşik gövdeleri eski
 * kapılarla bırakır. Eş zamanlı tazeleme de çoğu turda "aynı hücre/aralık"
 * diyerek koşmadığı için düğme hiçbir şey yapmıyor görünüyordu (0.4.842'de
 * ölçüldü). Kamera korunur (`refit:false`) — otomatik tazelemeyle aynı.
 */
function toggleMergeClass(key) {
  const current = mergeClassesNow();
  if (!Object.prototype.hasOwnProperty.call(MERGE_TOGGLE_IDS, key)) return current;
  const next = { ...current, [key]: current[key] === false };
  rememberLiveMergeClasses(next);
  paintMergeToggles(next);
  // Hücre yoksa çalıştırılacak analiz de yok: yalnız düğme durumu basılır.
  if (panel.analysis && (panel.scene?.cells?.length || 0) > 0) {
    runLiveAnalysis({ refit: false });
  } else {
    renderAnalysis();
  }
  if (autoAnalyzeEnabled()) maybeAutoAnalyze();
  return next;
}

/** Seçiciyi verilen aralığa kur ve tercihi sakla (yazma tek yoldan buradan). */
function applyAutoAnalyzeInterval(value) {
  const ms = normaliseAutoAnalyzeInterval(value);
  const el = $("live-auto-interval");
  if (el) el.value = String(ms);
  rememberLiveAutoInterval(ms);
  return ms;
}

/**
 * Analiz gövdelerini sahneye koy — TEK yer.
 *
 * Üç çağrı (yeni analiz · sekme dönüşü · sıra değişimi) aynı seçenek bloğunu
 * kopyalıyordu; seçenekler burada toplanır. Sıra tercihi her çizimde okunur.
 */
function drawStructures() {
  if (!state.scene || !panel.analysis) return null;
  return showLiveStructures(state.scene, panel.analysis.detections || [], {
    bodies: panel.analysis.bodies || [],
    // Sıra (varsayılan AÇIK): gövdeler büyükten küçüğe kurulur/çizilir. Ölçü
    // değişmez; kural `hybrid/objectSizeOrder`.
    sizeOrder: objectSizeOrderEnabled(sizeOrderMode()),
    // YERLEŞİM: tespit koordinatı ZATEN sahne uzayında; `frame`/`origin` yalnız
    // etiket ölçeği ve teşhis satırı içindir (konumu değiştirmez).
    frame: panel.scene?.frame ?? null,
    origin: panel.scene?.stats?.origin ?? null,
    // Izgara çözünürlüğü: 3B ayak izi planının hücre adımı 2B haritayla aynı
    // formülden türer (`livePlanMap.planMapModel`).
    gridRes: panel.scene?.gridRes ?? null,
    // MONTAJ: analizde bir kez kurulan kapalı bileşenler (ikinci montaj yolu
    // yok). Kapalı odanın içindeki ham tespit gövdesi çizilmez.
    assembly: panel.analysis.assembly || null,
    // Hayalet öneri gövde sayısına girmez; ayrı `liveBuildUp` grubu.
    buildUp: panel.buildUp?.proposals || [],
  });
}

/**
 * Obje ÇİZİM SIRASI seçimi (radyo grubu): "size" (büyük → orta → küçük) ya da
 * "off" (eski güç kademesi sırası).
 *
 * Seçim DOM'dadır; okunamıyorsa kayıtlı tercih (yok/bozuksa AÇIK) okunur —
 * sözlük ve varsayılan `hybrid/objectSizeOrder`ta, burada ikinci liste yok.
 */
function sizeOrderMode() {
  const on = $("live-size-order-size");
  if (on?.checked === true) return "size";
  const off = $("live-size-order-off");
  if (off?.checked === true) return "off";
  return normaliseObjectSizeOrder(readUiMemory().liveSizeOrder);
}

/**
 * Sıra seçimini uygula: radyoları kur, tercihi sakla ve ELDEKİ analizin
 * satırlarını yeniden sırala (tespit/ölçü yeniden HESAPLANMAZ; sıra tek
 * kuraldan — `objectRows` — gelir). Sahne sırası bir sonraki çizimde okunur.
 */
/**
 * CANLI liste satırlarını TEK kuraldan yeniden kur: öncelik (onaylı → ayak
 * izi → tazelik) + görünür satır sınırı (`LIVE_VISIBLE_ROW_LIMIT`).
 *
 * Analiz, 3B gövdeler ve tür sayımı DEĞİŞMEZ: sınır yalnız GÖSTERİMİ kırpar,
 * gizlenen sayı `analysis.hidden`da taşınır (sessiz kırpma yok).
 *
 * Çağrı yerleri: yeni analiz · sıra tercihi · saha etiketi yazımı/yüklemesi.
 * `renderAnalysis` içinde ÇAĞIRMA — her çizimde yeniden sıralar.
 */
function rebuildLiveRows() {
  const analysis = panel.analysis;
  if (!analysis) return null;
  const next = objectRows(analysis.detections || [], {
    bodies: analysis.bodies || [],
    sizeOrder: objectSizeOrderEnabled(sizeOrderMode()),
    priority: true,
    limit: liveRowLimitFor(panel.showAllRows),
    confirmedIndices: confirmedRowIndices(analysis),
  });
  panel.analysis = { ...analysis, rows: next.rows, total: next.total, hidden: next.hidden };
  return panel.analysis;
}

/**
 * Operatörün "doğrulandı" işaretlediği satırların tespit indeksleri.
 * Depo TEK: `panel.labels` (`field_labels`); burada ikinci etiket deposu yok.
 */
function confirmedRowIndices(analysis) {
  const set = new Set();
  for (const row of analysis?.rows || []) {
    if (panel.labels.get(fieldLabelRecordKey(row)) === FIELD_VERDICT_CONFIRMED) set.add(row.index);
  }
  return set;
}

function applySizeOrder(value, { persist = true } = {}) {
  const mode = normaliseObjectSizeOrder(value);
  const on = $("live-size-order-size");
  const off = $("live-size-order-off");
  if (on) on.checked = mode === "size";
  if (off) off.checked = mode === "off";
  if (persist) rememberLiveSizeOrder(mode);
  if (panel.analysis) {
    rebuildLiveRows();
    renderAnalysis();
    // SAHNE de aynı sırayla kurulur: sıra değişikliği bir sonraki analizi beklemez.
    drawStructures();
  }
  return mode;
}

/**
 * Bekleyen otomatik analiz (tek uçuş).
 *
 * Analiz `null` ile temizlenir; kapatma `cancelled` ile iptal eder (panel
 * kapandıktan sonra sahneye yazmaz).
 */
let _autoAnalyzePending = null;

/**
 * Otomatik analizi BİR KARE SONRAYA bırak.
 *
 * Aynı görevde koşarken yüzey çizimi ile hücre analizi tek bloktu: `drawSurface`
 * noktaları sahneye yazsa da tarayıcı analiz bitene kadar boyamıyordu (ölçüldü:
 * soğuk ilk tıklamada noktaların görünmesi 260–520 ms). Yüzey çizildikten sonra
 * bir kare beklenip analiz ayrı görevde koşunca 3B alan önce görünür, liste ve
 * gövdeler ardından gelir. Elle 🔎 analizi bu kapıya GİRMEZ (anında koşar).
 */
function scheduleAutoAnalyze() {
  if (_autoAnalyzePending) return;
  const token = { cancelled: false };
  _autoAnalyzePending = token;
  const run = () => {
    if (_autoAnalyzePending === token) _autoAnalyzePending = null;
    // Kapanmış sekmede sahneye yazma (sekmeden çıkışta `stopLivePanel` iptal eder).
    if (token.cancelled || !(liveTabActive() || radarTabActive())) return;
    runLiveAnalysis({ refit: false });
  };
  // rAF varsa ÖNCE o kare: boyama ile analiz aynı göreve düşmesin. Başsız
  // ortamda (rAF yok) sıraya bırakmak yeter — senkron koşmaz.
  const raf = globalThis.requestAnimationFrame;
  if (typeof raf === "function") raf(() => setTimeout(run, 0));
  else setTimeout(run, 0);
}

/**
 * Eş zamanlı analiz: veri büyüdükçe tespitleri KENDİLİĞİNDEN tazele.
 *
 * Karar tek yerde (`liveAnalysis.shouldAutoAnalyze`): hücre yoksa / operatör
 * bir satır seçtiyse (ERTELENİR) / hücre sayısı değişmediyse / son tazelemeden
 * bu yana SEÇİLEN aralık (varsayılan 2,5 s) geçmediyse koşmaz. Kamera
 * oynatılmaz (`refit:false`):
 * arka plan tazelemesi seçilen açıyı ve odağı sıfırlamaz.
 *
 * @returns {{run:boolean, reason:string}|null} karar (anahtar kapalıysa null)
 */

function maybeAutoAnalyze() {
  // OYNATMA: tespitler kaydın TAMAMINDAN bir kez çıkarılır (`startReplay`).
  // Kare kare akan dilim, tam analizin listesini kısmi sonuçla ezmemeli.
  if (recordingMode(panel.recording) === LIVE_MODE_REPLAY) return null;
  if (!autoAnalyzeEnabled()) return null;
  const selectedIntervalMs = autoAnalyzeIntervalMs();
  // Duyarlı bütçe: seçilen aralık + son analizin ÖLÇÜLEN maliyeti. Maliyet yoksa
  // seçilen aralık aynen kalır (davranış değişmez).
  const budget = analysisBudgetInterval({
    selectedMs: selectedIntervalMs,
    costMs: probeAnalysisCost(),
  });
  const decision = shouldAutoAnalyze({
    cells: panel.scene.cells.length,
    analyzedCells: panel.analysis ? panel.analysis.cells : null,
    lastMs: panel.autoAnalyzedMs,
    nowMs: Date.now(),
    selectionActive: panel.selectedIndices.length > 0,
    minIntervalMs: budget.intervalMs,
    // Hücre SAYISI aynı kalsa da içerik (|B|) değiştiyse tazelenir — sahne ve
    // liste düğme beklemez.
    signature: sceneSignature(panel.scene.cells),
    analyzedSignature: panel.analysis?.signature ?? null,
  });
  if (decision.run) {
    panel.autoAnalyzedMs = Date.now();
    scheduleAutoAnalyze();
    return decision;
  }
  // Bekleyen tazeleme SESSİZ kalmasın: satır "seçim açık, tazeleme seçim
  // bitince" der (aynı sonuç için yeniden basım yapılmaz).
  if (panel.analysis && decision.reason !== "same-cells" && decision.reason !== "no-cells") {
    renderAnalysis();
  }
  return decision;
}

/** Alanın çizim anahtarı: kaynak + ölçü (aynı alan ikinci kez kurulmaz). */
function shotFrameKeyOf(area) {
  const frame = area?.frame || null;
  const size = frame ? `${Number(frame.widthM)}x${Number(frame.lengthM)}` : "-";
  return `${area?.source || ""}|${size}`;
}

/**
 * ÇEKİM ALANI DEĞİŞTİYSE KAREYİ HEMEN YENİDEN KUR — yeni satır beklenmez.
 *
 * Hedef çekiminin alanı kilide bağlıdır: kilit kurulunca alan hedefe kadar
 * büyür, kilit bırakılınca iz alanına döner. Eskiden yüzey ancak bir sonraki
 * VERİ turunda yeniden çiziliyordu (`runLiveTurn` → `unchanged`); not yeni
 * sayıyı yazarken çizim eski çerçevede kalıyordu (ölçüldü: not 20,1 × 10,1
 * derken sahne 14,35 × 6,45'te duruyordu). Burada ÇİZİLMİŞ nokta dilimi
 * (`panel.scene.points`) yeni alana yerleştirilir — okuma ve seviyeleme
 * TEKRARLANMAZ, yani ikinci bir tur yolu yok.
 */
function refreshShotFrameNow() {
  if (!state.scene || !(liveTabActive() || radarTabActive())) return;
  const area = liveStepFrame();
  const key = shotFrameKeyOf(area);
  if (key === panel.shotFrameKey) return;
  // NOKTA LİSTESİ BOŞ OLABİLİR (cihaz sustu): tur da o hâlde yetkili çerçeveyi
  // çizer — burada da çizilir, nokta uydurulmaz.
  const points = Array.isArray(panel.scene?.points) ? panel.scene.points : [];
  panel.shotFrameKey = key;
  const fallback = area.source === "fallback";
  draw(points, {
    frame: fallback ? null : area.frame,
    source: area.source === "declared" ? "declared" : (fallback ? "operator" : "measured"),
    noise: panel.scene?.noiseFloor ?? null,
    facing: freshDeviceHeading(),
    // Canlı adım izinin ham satır boşlukları (iz yoksa null → sebep yazılır).
    diffVoid: deviceDiffVoid(),
  });
  // NOT ile ÇİZİM AYNI TURDA: cümle `renderStatus`tan (tek kaynak) gelir.
  renderStatus();
}

/**
 * ÇEKİM KİPİ yüzeyi: düğme durumu, alan kutuları ve DURUM CÜMLESİ.
 *
 * Cümle TEK kaynaktan (`captureMode.shotModeNoteText`): kaç metre alan, hangi
 * kaynaktan (girilen · iz · varsayılan). Panel kendi sayısını yazmaz; aynı
 * metin değişmedikçe DOM'a yeniden basılmaz.
 */
function renderShotMode() {
  const active = normaliseShotMode(panel.shotMode);
  for (const mode of SHOT_MODE_LIST) {
    const el = $(`btn-live-shot-${mode.id}`);
    if (!el) continue;
    const on = active === mode.id;
    el.classList?.toggle?.("active", on);
    el.setAttribute?.("aria-pressed", on ? "true" : "false");
  }
  const areaEl = $("live-shot-area");
  if (areaEl) areaEl.hidden = active !== SHOT_MODES.FIXED;
  // Kutular yalnız BOŞKEN doldurulur: operatörün yazdığı sayı her turda ezilmez.
  const widthEl = $("live-shot-width");
  const lengthEl = $("live-shot-length");
  if (widthEl && !widthEl.value && panel.shotArea) widthEl.value = String(panel.shotArea.widthM);
  if (lengthEl && !lengthEl.value && panel.shotArea) lengthEl.value = String(panel.shotArea.lengthM);
  const area = resolveShotArea({
    mode: active,
    declared: panel.shotArea,
    track: panel.magneticPosition,
    target: shotTargetPoint(),
  });
  const text = shotModeNoteText(area);
  if (text !== panel.shotNoteText) {
    panel.shotNoteText = text;
    const noteEl = $("live-shot-mode-note");
    if (noteEl) noteEl.textContent = text;
  }
}

/**
 * Çekim kipini uygula (düğmelerin tek yazma yolu).
 *
 * Alan değiştiği için nokta dilimi yeniden yerleşmeli: tur zorlanır
 * (`panel.live.count = -1`) ve liste aynı alanla tazelenir — operatör bir
 * sonraki veriyi beklemez.
 */
function applyShotMode(value) {
  panel.shotMode = normaliseShotMode(value);
  rememberLiveShotMode(panel.shotMode);
  panel.live.count = -1;
  panel.frameDiagKey = "";
  renderShotMode();
  renderStatus();
  if (!(liveTabActive() || radarTabActive())) return;
  tickLivePanel();
  if (panel.scene?.cells?.length > 0) runLiveAnalysis({ refit: false });
  renderShotMode();
}

/** SABİT çekimin tarama alanını uygula (kutuların tek yazma yolu). */
function applyShotArea() {
  panel.shotArea = shotAreaInputs();
  rememberLiveShotArea(panel.shotArea);
  panel.shotNoteText = "";
  if (panel.shotMode === SHOT_MODES.FIXED) {
    panel.live.count = -1;
    panel.frameDiagKey = "";
    if (liveTabActive() || radarTabActive()) tickLivePanel();
  }
  renderShotMode();
  renderStatus();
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
  // Kayıt yokken hız yazılacak bir oynatma durumu da yok (çubuk pasif).
  if (!recording?.playback) return;
  // Çubuk değeri TEK normalizasyondan geçer: aralık dışı/okunamaz değer
  // sessizce geri alınmaz, okunabilir bir hıza indirgenir (0,1 … 4).
  const speed = normalisePlaybackSpeed(value, recording.playback.speed);
  recording.playback.speed = speed;
  if (recording.playback.timer) startReplayTimer();
  renderReplay();
}

/**
 * SAĞ PANEL 3B ÖNİZLEMESİ — yan görünüm ↔ dönen kamera.
 *
 * Görünüm TEMBEL kurulur (ilk kez CANLI 3D sekmesi açıkken): ikinci WebGL
 * bağlamı açılışta değil, gerçekten bakılacağında açılır. Kurulamazsa sebep
 * notta yazılır — boş kart "canlı sahne yok" der gibi sessiz kalmaz.
 *
 * Karar/ölçü `live/liveMiniView.js`tedir; panel yalnız bağlar (ikinci kamera
 * kuralı yazma).
 */
function ensureMiniView() {
  if (panel.miniView) return panel.miniView;
  // TEK 3B EKRAN: birleşikken ikinci WebGL bağlamı HİÇ açılmaz (kart gizli,
  // çizim boşa çalışmaz). Kart geri getirilince buradan kurulur.
  if (panel.miniMerged) return null;
  // Kurulum bir kez denenir: her turda yeniden denemek GL hatasını 4 Hz'de
  // tekrarlar (sebep zaten notta duruyor).
  if (panel.miniError) return null;
  const canvas = $("live-mini-canvas");
  if (!canvas || !state.scene) return null;
  const factory = typeof panel.createMiniView === "function" ? panel.createMiniView : createLiveMiniView;
  try {
    panel.miniView = factory({
      canvas,
      getScene: () => state.scene,
      // Hedef kamerası AYNI seçimi okur (`radarFocusTarget`): ikinci hedef kuralı yok.
      getTarget: () => panel.miniTarget,
      mode: panel.miniMode,
      turnSeconds: panel.miniTurnSec,
    });
    panel.miniView?.start?.();
    panel.miniError = null;
  } catch (e) {
    panel.miniView = null;
    panel.miniError = e instanceof Error ? e.message : String(e);
  }
  return panel.miniView;
}

/**
 * Kutup kipi 3B önizlemeyi KAPATIR — sebebi kartta yazılır (karar `livePolar`).
 *
 * 3B yüzey METRE çerçevesinde kurulur (x/y düzlemi + manyetik yükseklik);
 * kutup kipinin eksenleri derece ve nT'dir. İkisini aynı sahnede göstermek
 * nT → metre uydurma bir gösterim ölçeği isterdi. Bu yüzden çizim DURUR (GPU
 * boşa çalışmaz), tuval gizlenir, 3B kontrolleri pasifleşir; Metre kipine
 * dönünce aynı görünüm kaldığı yerden sürer (ikinci GL bağlamı açılmaz).
 */
function applyMiniAvailability(polar) {
  const canvas = $("live-mini-canvas");
  if (canvas) canvas.hidden = polar;
  for (const id of ["live-mini-speed", "btn-live-mini-side", "btn-live-mini-orbit", "btn-live-mini-target"]) {
    const el = $(id);
    if (el) el.disabled = polar;
  }
  if (polar) {
    panel.miniView?.stop?.();
    panel.miniPaused = true;
  } else if (panel.miniPaused) {
    panel.miniView?.start?.();
    panel.miniPaused = false;
  }
}

/**
 * TEK 3B EKRAN — sağ paneldeki 🧊 3B kartını gizle/aç (operatör: "ekran 2 parça").
 *
 * Kart ana sahnenin AYNISINI ayrı kamerayla çiziyordu (ikinci WebGL tuvali).
 * İşaretlenince kart gizlenir, mini çizim DURUR (GPU boşa çalışmaz) ve tek 3B
 * ekran kalır; geri getirme düğmesi kartın YERİNDE durur, yani kartı kaybetmek
 * "yol yok" demek olmaz. Ana sahnenin kamerası/kadrajı bu tercihten ETKİLENMEZ
 * (yan/dönen/hedef kiplerinin karşılığı ana sahnede zaten var: açı ön ayarları,
 * sürükleyerek döndürme, satır seçimi odağı).
 *
 * @param {boolean} merged — `true` kartı gizler
 * @param {{persist?:boolean}} [options] — açılışta `false` (kayıt okunuyor)
 */
function applyMiniMerged(merged, { persist = true } = {}) {
  panel.miniMerged = merged === true;
  const card = $("live-mini-card");
  if (card) card.hidden = panel.miniMerged;
  const restore = $("live-mini-restore");
  if (restore) restore.hidden = !panel.miniMerged;
  const box = $("live-mini-merge");
  if (box) box.checked = panel.miniMerged;
  if (panel.miniMerged) {
    panel.miniView?.stop?.();
    panel.miniPaused = true;
  } else if (panel.planMode === PLAN_MODES.POLAR) {
    // Kutup kipinde 3B görünüm KAPALIDIR (eksen uyuşmazlığı): geri getirmek
    // çizimi zorlamaz, yalnız kart görünür — kural `applyMiniAvailability`de.
    applyMiniAvailability(true);
  } else {
    // Açılışta (persist:false) görünüm TEMBEL kalır: ikinci WebGL bağlamı
    // yalnız operatör kartı geri getirince kurulur (davranış değişmedi).
    if (persist) ensureMiniView();
    panel.miniView?.start?.();
    panel.miniPaused = false;
  }
  if (persist) rememberLiveMiniMerged(panel.miniMerged);
}

/** 3B kartı bas: düğme durumu + ÖLÇÜLEN açı (metin `liveMiniView`ten gelir). */
function renderMini() {
  const polar = panel.planMode === PLAN_MODES.POLAR;
  // Üç kip, TEK kural: düğme durumu `panel.miniMode`dan türer (ikinci kip yok).
  for (const [id, mode] of [
    ["btn-live-mini-side", MINI_MODES.SIDE],
    ["btn-live-mini-orbit", MINI_MODES.ORBIT],
    ["btn-live-mini-target", MINI_MODES.TARGET],
  ]) {
    const btn = $(id);
    if (!btn) continue;
    const on = panel.miniMode === mode;
    btn.classList.toggle("accent", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  // Hız çubuğu: konum KAYITLI tur süresinden türer (ters çevrim tek yerde).
  const speed = $("live-mini-speed");
  if (speed && globalThis.document?.activeElement !== speed) {
    const position = String(sliderFromTurnSeconds(panel.miniTurnSec));
    if (String(speed.value) !== position) speed.value = position;
  }
  const speedValue = $("live-mini-speed-value");
  if (speedValue) speedValue.textContent = miniTurnText(panel.miniTurnSec);
  applyMiniAvailability(polar);
  const note = $("live-mini-note");
  if (!note) return;
  // Kutup kipinde 3B görünüm KURULMAZ (GL bağlamı da açılmaz): sebep yazılır.
  if (polar) {
    note.textContent = POLAR_SCENE_OFF_NOTE;
    return;
  }
  const view = ensureMiniView();
  const hasContent = !!state.scene && !!liveSceneGroup(state.scene);
  const text = miniViewNoteText({
    mode: panel.miniMode,
    hasContent,
    azimuthDeg: view?.azimuthDeg?.() ?? null,
    turnSeconds: panel.miniTurnSec,
    targetAvailable: !!panel.miniTarget,
    error: panel.miniError,
  });
  // İstikamet iğnesi ÇİZİLEMEDİYSE sebebi yazılır (karar `directionIndicator` +
  // `liveScene`); iğne çizildiyse açı zaten okun üstündedir. Yalnız 3B kart
  // GERÇEKTEN çiziyorken eklenir (sahne var + mini görünüm kuruldu): kart ölüyse
  // not zaten SEBEBİ söyler, oraya ikinci bir cümle eklemek hatayı bulanıklaştırırdı.
  const facing = liveFacingState(state.scene);
  const miniReady = hasContent && !panel.miniError;
  const facingText = miniReady ? facingStatusText(facing) : "";
  note.textContent = facingText ? `${text} · ${facingText}` : text;
  renderMiniOverlay();
}

/** 3B kartın bindirmesi: pusula şeridi (yön yok) + derinlik cetveli (ölçülmedi). */
function renderMiniOverlay() {
  const pose = liveOperatorPose();
  const heading = $("live-mini-heading");
  if (heading) heading.textContent = miniHeadingText(pose.headingOk, pose.headingDeg);
  const depth = miniDepthView(panel.analysis?.detections || []);
  const depthText = $("live-mini-depth-text");
  if (depthText) depthText.textContent = depth.text;
  const ruler = $("live-mini-ruler");
  if (ruler) {
    if (typeof ruler.replaceChildren === "function") ruler.replaceChildren();
    else ruler.textContent = "";
    for (const tick of depth.ticks) {
      const span = document.createElement("span");
      span.className = "live-mini-ruler-tick";
      span.style.top = `${(tick.frac * 100).toFixed(2)}%`;
      span.textContent = tick.label;
      ruler.appendChild(span);
    }
  }
}

/** Ölçülen nokta sayısı (geçiş aralığı ÖLÇÜLEN sayıdan yazılır). */
function measuredCount() {
  return Array.isArray(panel.scene?.points) ? panel.scene.points.length : 0;
}

/** Geçiş planı satırı (tek metin kaynağı `scanPlan.scanPlanText`). */
function renderScanPlan() {
  const note = $("live-pass-note");
  const count = $("live-pass-count");
  if (count) count.textContent = `${panel.scanPlan.passes.length} geçiş`;
  if (!note) return;
  const bands = panel.passBands || [];
  const bandText = bands.length ? ` · ${passBandSummary(bands)}` : "";
  note.textContent = `${scanPlanText(panel.scanPlan, { atCount: measuredCount() })}${bandText}`;
}

/**
 * «Geçiş bitti»: kapanışta ÖLÇÜLEN nokta sayısı + operatörün yön/seviye beyanı
 * yazılır. Boş geçiş yazılmaz (sebep durum satırında).
 */
function declarePass() {
  const result = declareScanPass(panel.scanPlan, {
    atCount: measuredCount(),
    direction: $("live-pass-direction")?.value ?? null,
    depthLevel: $("live-pass-depth")?.value ?? null,
  });
  panel.scanPlan = result.plan;
  renderScanPlan();
  syncPassBands();
  setStatus(result.reason ? `Geçiş yazılmadı — ${result.reason}` : scanPassText(result.pass));
}

function resetPassPlan() {
  panel.scanPlan = resetScanPlan();
  renderScanPlan();
  syncPassBands();
  setStatus("Geçiş beyanı sıfırlandı");
}

/**
 * Hedef odak penceresi: yalnız kutu açık + ölçülmüş hedef varsa kurulur.
 * Analiz DEĞİŞMEZ (tüm sahne) — pencere yalnız listeyi süzer.
 */
/** Tek seçili bulgu (seçim yok / çoklu seçim → `null`). */
function singleSelectedDetection() {
  const indices = Array.isArray(panel.selectedIndices) ? panel.selectedIndices : [];
  return indices.length === 1 ? panel.analysis?.detections?.[indices[0]] ?? null : null;
}

/**
 * Hedef odak penceresi + OTONOM HEDEF. Pencere yalnız liste süzgecidir
 * (analiz tüm sahnede koşar); işaret ise tek seçili bulgudan kurulur ve
 * operatör temizleyene kadar kalır.
 */
function refreshFocusWindow() {
  const enabled = $("live-focus-analyze")?.checked === true;
  const selected = singleSelectedDetection();
  if (selected) {
    const marked = markTarget(panel.autoSurvey, {
      detection: selected,
      frame: panel.scene?.frame ?? null,
      gridRes: panel.scene?.gridRes ?? 0,
    });
    panel.autoSurvey = marked.state;
  }
  // PENCERE ve İŞARET AYNI BULGUYU anlatır: işaret varsa pencere onun kendi
  // penceresidir (seçim çoklu/eski kalsa bile). Mini hedef yalnız işaret
  // yokken odak olur — iki farklı bulgu tek satırda yan yana yazılmaz.
  const target = panel.autoSurvey?.target || null;
  const detection = target ? null : panel.miniTarget;
  const window = !enabled
    ? null
    : target
      ? target.window
      : detection
        ? focusWindowFor({
          detection,
          frame: panel.scene?.frame ?? null,
          gridRes: panel.scene?.gridRes ?? 0,
        })
        : null;
  panel.focusWindow = window || null;
  panel.surveyPlan = refinePlan(target, {
    passIndex: panel.autoSurvey.passIndex,
  });
  renderFocus();
}

/** Odak satırı (tek metin kaynağı `targetFocus.focusSummary`). */
function renderFocus() {
  const note = $("live-focus-note");
  if (!note) return;
  const analysis = panel.analysis;
  const window = panel.focusWindow;
  // İŞARETLİ HEDEF: satırı HANGİ bulgunun anlattığını `focusSummary` adlandırır
  // (pencere açıkken aynı ad, kapalıyken "seçilmedi" denmez).
  const target = panel.autoSurvey?.target || null;
  const summary = focusSummary({
    allCells: panel.scene?.cells?.length || 0,
    focusCells: window ? focusCells(panel.scene?.cells || [], window).length : 0,
    allDetections: analysis?.detections?.length || 0,
    focusDetections: window && analysis
      ? (analysis.detections || []).filter((det) => detectionInWindow(
        det,
        window,
        analysis.frame,
        analysis.gridRes,
      )).length
      : 0,
    window,
    target,
  });
  // AYRINTILI GEÇİŞ PLANI (metin `autoSurveyPlan.refinePlan`ten; panel kendi
  // cümlesini kurmaz). Hedef adı yukarıda — burada ikinci kez yazılmaz.
  note.textContent = panel.surveyPlan?.ok ? `${summary} · ${panel.surveyPlan.note}` : summary;
}

/**
 * Geçiş şeritleri: beyan edilen aralıkları ÖLÇÜLEN nokta sınırından hücre
 * uzayına çevirip haritaya çizer. Kaynak yalnız CANLI ölçüm yolu
 * (`source:"measured"`) — oynatma noktaları geçiş beyanıyla eşleşmez.
 */
function syncPassBands() {
  const live = panel.scene?.source === "measured";
  panel.passBands = live
    ? passBands(panel.scanPlan.passes, panel.scene?.points || [], {
      frame: panel.scene?.frame ?? null,
      origin: panel.scene?.stats?.origin ?? null,
    })
    : [];
  drawPassBands(state.scene, panel.passBands, panel.scene?.frame ?? null);
  renderScanPlan();
  invalidate();
}

/**
 * Kip değiştir: görünüm + düğmeler + not AYNI karardan tazelenir ve tercih
 * arayüz belleğine yazılır (`liveMiniMode`) — sonraki açılışta aynı kip açılır.
 */
function setMiniMode(value) {
  panel.miniMode = miniMode(value);
  panel.miniView?.setMode?.(panel.miniMode);
  renderMini();
  rememberLiveMiniMode(panel.miniMode);
}

/**
 * Tur hızını ayarla (sn): görünüm + çubuk etiketi + not AYNI değerden
 * tazelenir ve tercih arayüz belleğine yazılır (`liveMiniTurnSeconds`) —
 * sonraki açılışta çubuk aynı yerde durur.
 *
 * Kırpma `liveMiniView.clampTurnSeconds`te; panel ikinci bir sınır yazmaz.
 */
function setMiniTurnSeconds(value, { persist = true } = {}) {
  panel.miniTurnSec = clampTurnSeconds(value);
  panel.miniView?.setTurnSeconds?.(panel.miniTurnSec);
  renderMini();
  if (persist) rememberLiveMiniTurnSeconds(panel.miniTurnSec);
}

function renderAll() {
  renderChannelSelect();
  renderStatus();
  renderRecord();
  renderLibrary();
  renderReplay();
  renderAnalysis();
  renderViewAngle();
  renderShotMode();
  renderMini();
  renderScanPlan();
  renderFocus();
  renderVoidDraw();
  renderIdentity();
  renderRawFrame();
  renderChannelMonitors();
}

/**
 * HAM BAYT TEŞHİS SATIRI — çerçeve cihazdan mı, bizden mi?
 *
 * Aynı cümlenin iki kanıtı: bildirimin HAM metni (virgülleriyle) ve
 * ayrıştırıcının çıkardığı alanlar. Uyuşmazsa "DÜŞÜREN BİZİZ" yazar — ham
 * baytı göstermeden "çerçeve cihazdan" demek kanıtsız iddia olurdu.
 */
function renderRawFrame() {
  const el = $("live-frame-raw");
  if (!el) return;
  const latest = latestRawFrame();
  el.textContent = rawFrameLine({
    raw: latest?.raw || "",
    parsed: panel.lastRawParsed,
    byteLength: latest?.byteLength ?? null,
  });
}

/**
 * İşaretlerin cihaz verisi kanıtı — TEK hesap yeri (`liveVoidEvidence`).
 *
 * Anahtar işaret/hücre/eşik/çerçeve değişimini taşır: 250 ms'lik turda
 * işaretlerin içini yeniden taramak boşa iş olurdu (400 işaret × binlerce
 * hücre). Veri büyüdükçe `cells.length` değişir → kanıt tazelenir.
 */
function voidEvidence() {
  const marks = liveVoidMarks();
  const frame = frameMeters(panel.scene?.frame || null);
  const cells = panel.scene?.cells || [];
  const low = panel.scene?.lowField || null;
  // Derinlik TAHMİNİ (`panel.analysis.depth`) de anahtara girer: analiz koşunca
  // kanıt tazelenir, aksi hâlde kartta "tahmini derinlik yok" kalırdı.
  const depth = panel.analysis?.depth || null;
  const depthCells = Array.isArray(depth?.depthGrid) ? depth.depthGrid.length : 0;
  const key = [
    marks.length,
    marks[marks.length - 1]?.id || "",
    cells.length,
    low?.threshold ?? "-",
    frame?.widthM, frame?.lengthM,
    depthCells,
  ].join("|");
  if (key === panel.voidEvidenceKey && panel.voidEvidence) return panel.voidEvidence;
  panel.voidEvidenceKey = key;
  panel.voidEvidence = marks.length === 0 || !frame
    ? { rows: [], summary: "", supported: [] }
    : voidMarksEvidence(marks, {
      cells,
      frame,
      gridRes: panel.scene?.gridRes || 0,
      low,
      origin: panel.scene?.stats?.origin || null,
      depth,
    });
  return panel.voidEvidence;
}

/**
 * Elle boşluk çizimi kartı: düğme/satır durumları + sahne katmanı.
 * Çizim kararı `liveVoidDraw`te; panel yalnız basar ve bağlar.
 */
function renderVoidDraw() {
  const evidence = voidEvidence();
  const mode = isLiveVoidMode();
  const count = liveVoidMarkCount();
  const hasFrame = !!panel.scene?.frame;
  // Veri gittiyse çizim modu açık kalamaz (boş sahaya işaret konmaz).
  if (mode && !hasFrame) setLiveVoidMode(false);

  const modeBtn = $("btn-live-void-mode");
  if (modeBtn) {
    const on = isLiveVoidMode();
    modeBtn.classList?.toggle?.("active", on);
    modeBtn.setAttribute?.("aria-pressed", on ? "true" : "false");
    modeBtn.textContent = on ? "✎ Çizim açık" : "✎ Çizim modu";
    modeBtn.disabled = !hasFrame;
  }
  const undoBtn = $("btn-live-void-undo");
  if (undoBtn) undoBtn.disabled = liveVoidStrokes().length === 0;
  const clearBtn = $("btn-live-void-clear");
  if (clearBtn) clearBtn.disabled = count === 0;

  const depthEl = $("live-void-depth");
  if (depthEl) depthEl.value = String(liveVoidDepth());
  const depthLabel = $("live-void-depth-value");
  if (depthLabel) depthLabel.textContent = `${String(liveVoidDepth()).replace(".", ",")} m`;
  const radiusEl = $("live-void-radius");
  if (radiusEl) radiusEl.value = String(liveVoidRadius());
  const radiusLabel = $("live-void-radius-value");
  if (radiusLabel) radiusLabel.textContent = `${String(liveVoidRadius()).replace(".", ",")} m`;

  const statEl = $("live-void-stat");
  if (statEl) {
    // Özet iki parçadır: kaç işaret (operatör) · kaçında VERİ düşüş gösteriyor.
    statEl.textContent = [liveVoidSummary(), evidence.summary].filter(Boolean).join(" · ");
  }
  // İşaret satırları: her satır o işaretin içindeki ÖLÇÜLMÜŞ hücreleri ve
  // hükmü yazar. Ölçüm yoksa satır sebebi söyler (sayı uydurulmaz).
  const evidenceEl = $("live-void-evidence");
  if (evidenceEl) {
    const lines = voidEvidenceLines(evidence.rows);
    evidenceEl.textContent = lines.join("\n");
    evidenceEl.hidden = lines.length === 0;
    if (lines.length > 0) evidenceEl.title = `${VOID_EVIDENCE_HEAD}: işaretin içine düşen ölçülmüş hücreler.`;
    else evidenceEl.removeAttribute?.("title");
  }
  const noteEl = $("live-void-note");
  if (noteEl) {
    // Derinliğin NEREDEN geldiği tek cümleyle yazılır (`VOID_DEPTH_BASIS_NOTE`):
    // cihaz z göndermiyor, sayı modelin tahmini — "ölçüldü" denmez.
    noteEl.textContent = panel.voidNote
      || (hasFrame
        ? `${LIVE_VOID_NOTE} · ${VOID_DEPTH_BASIS_NOTE}`
        : "Önce canlı yüzey çizilmeli (veri/kayıt) — boş sahaya işaret konmaz.");
  }

  // Sahne katmanını eşitle: çerçeve büyüyünce işaret hücre uzayında yerinde
  // kalır; VERİYLE DESTEKLENEN işaretler mavi çizilir (renk kanıttan gelir).
  syncLiveVoidLayer(state.scene, panel.scene?.frame || null, { supported: evidence.supported });
  // Sağ panel 2B haritası da işaretleri aynı kanıtla çizer (3B ↔ harita aynı
  // karar). Çizim modunda tur `renderStatus`i koşmadığı için çağrı BURADADIR;
  // `planKey` sayesinde değişmeyen içerik yeniden çizilmez.
  renderPlanMap();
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
  // Prob & Radar modunda anlık prob yönelimini monitörden türet.
  // #1/#2/#3 → ölçülen yerçekimi (duruş), #7/#8 → heading, #4-#6 norm → manyetik
  // Prob yönelimi ve huzme sınırı TEK türetmeden (`probeOrientationNow`):
  // panel burada ikinci bir açı/derinlik kuralı yazmaz.
  const probeOrientation = panel.sceneMode === PROBE_VIEW_MODES.PROBE_RADAR
    ? probeOrientationNow()
    : null;
  const out = drawSurface({
    surface: panel.scene,
    // Oynatma: kaydın ham satırlarından çözülmüş boşluklar (yoksa canlı hesap).
    diffVoid: spec?.diffVoid ?? null,
    stage: stage(),
    points,
    frame: spec?.frame ?? null,
    gridRes: spec?.gridRes ?? 0,
    source: spec?.source || "operator",
    // Gürültü tabanı HAM ölçümden gelir (canlı tur geçer): seviyeleme haritanın
    // tabanını kaydırır, cihazın yayılımını değil.
    noise: spec?.noise ?? null,
    // CİHAZ YÖNÜ: 12 kanallı satırdan ölçülen baş. Yoksa/bayatsa `null` ve
    // yüzey noktaların kendi ivme/pusula örneklerine düşer (oynatma yolu).
    // Tur `facing`i taşıdıysa (aynı turda ölçülen baş) O kazanır: anahtarı
    // üreten başla çizilen baş aynıdır.
    facing: spec?.facing ?? freshDeviceHeading(),
    // Anket kutusu: 3B haritada yalnız bu alan çizilir (null = kutu yok).
    box: surveyBox(panel.scanSurvey),
    corners: surveyCornerPoints(panel.scanSurvey),
    liveFrame: () => liveFrame().frame,
    pinnedAzimuth: pinned,
    // Operatörün açı tercihi İLK kadraja uygulanır (yeni yükleme/oynatma
    // başlangıcı sahneyi sıfırdan kurar; seçim kaybolmasın).
    viewAngle: panel.viewAngle,
    invalidate,
    // Sahne modu ve prob yönelimi: PROBE_RADAR modunda kavisli şerit gizlenir,
    // sanal prob + zemin radar diski gösterilir; GRID modunda klasik şerit.
    viewMode: panel.sceneMode,
    probeOrientation,
    // Hedef kilitliyken içerik kadrajı kurulmaz (kamera kilidi bozulmasın).
    // RADAR sekmesinde de kurulmaz: ölçüm hattı orada koşsa da kamera sabit
    // kalır (radar görünümü operatörün açısıdır; ölçüm: [22,16,24]).
    focusLocked: radarFocusLocked() || !liveTabActive(),
    // HARİTA ÜSTÜ = ÇEKİM EKSENİ: 3B azimut 2B haritanın ÇİZDİĞİ listeden
    // doğan AYNI kanıtı okur; kanıt yoksa hiçbir şey değişmez.
    scanUp: scanUpOn(),
    scanUpEvidence: scanUpEvidenceNow(),
  });
  // İlk seçilen yönü HATIRLA: sonraki yüklemelerde aynı yönde kalır (kilit
  // `viewFit.planDirectionFor.pinnedAzimuth`; panel ikinci bir kural yazmaz).
  if (!pinned && out?.planAzimuth) rememberLivePlanAzimuth(out.planAzimuth);
  // Yeni veri = yeni hücre kümesi: analiz satırı "yeniden analiz edin" der
  // (eski tespitler sessizce yeni veriye yapışmaz).
  renderAnalysis();
  // Çizim kartı HER turda tazelenir: `renderAll` yalnız bağlanışta koştuğu için
  // kart orada "çerçeve yok" hâlinde donuyordu (düğme pasif kalıyor, işaret
  // katmanı sahneyle eşitlenmiyordu — operatör "3B'de görmüyorum" diyordu).
  // Katman eşitlemesi de burada: çerçeve büyüdüğünde işaretler hücre uzayında
  // yeniden yerleşir (`syncLiveVoidLayer`).
  renderVoidDraw();
  // GEÇİŞ ŞERİTLERİ (P1): beyan edilen aralıklar haritada görünür kalır.
  syncPassBands();
  // Eş zamanlı analiz: koşup koşmayacağına `shouldAutoAnalyze` karar verir.
  maybeAutoAnalyze();
  // 🎯 Otomatik kadraj: yeni içerik geldikçe kamera kendiliğinden çerçevelenir
  // (operatör kapatabilir; karar `autoRefit`te). Bu tur yumuşak kadraj
  // kurduysa üstüne kurulmaz — uçuş kesilmez, doluluk teşhisi silinmez.
  autoRefitAfterDraw(!!out?.reframed);
  // AYKIRI SÜZGECİ: bu turda kadraj dışında bırakılan parça sayısı satıra yazılır.
  renderRefitNote();
}

// ── kayıt ──
/**
 * Kayıt İKİ panel için tek yoldur (`deviceLink.startSessionRecording`):
 * CİHAZ BAĞLANTISI'nda başlayan kayıt burada da görünür, tersi de.
 */
/**
 * KAYIT KÜNYESİ — kayıt anındaki eşleme · birim · çerçeve.
 *
 * Eşleme/birim TEK kuraldan (`recordingDeviceMapping`) çözülür: panel yeni bir
 * öncelik sırası yazmaz. Oynatma bu izleri İLK tercih olarak okur; böylece
 * ortam sonradan değişse de kayıt kendi çözümüyle açılır (ölçülen sorun:
 * künye eşleme taşımadığı için kayıtların çoğu oynatmada haritasız açılıyordu).
 */
function recordCues() {
  const link = deviceSession.link();
  // TEK üretici (`device/recordCues`): otomatik başlatma da aynı modülü
  // kullanır — panel kendi kopyasını yazmaz (yol ayrışması geri gelemez).
  return resolveRecordCues({
    transport: link?.transport || "",
    port: link?.port || "",
    deviceName: link?.deviceName || "",
    savedRoles: savedRoles(),
    savedProfiles: savedProfiles(),
  });
}

/**
 * BİLİNEN YÖN İŞARETİ (0.4.804).
 *
 * Kaydın kendi akışında bağımsız yön kanalı YOK (jiroskop/rotation vektörü
 * taşınmıyor; `#7–#9` ekranın da girdisi, `#4–#6` dönüşü izlemiyor). Tek
 * dürüst referans, operatörün cihazı bildiği yöne tutup damgalamasıdır; işaret
 * kayıt künyesine (`cues.headings`) yazılır, ekran açısının gerçek yönle
 * karşılaştırması oradan yapılır. Formül/doğrulama `live/headingReference`te.
 */
let headingReferenceCount = 0;

/**
 * PERİYOTLU KAYIT (F2): bölütleyici PANEL durumudur.
 *
 * Izgara dondurma ve tespit defteri gibi bölüt dönüşünde SIFIRLANMAZ; yalnız
 * kayıt başlarken/dururken sıfırlanır. Politika tek yerden değiştirilir:
 * `live/segmentTrigger.SEGMENT_POLICY_DEFAULTS` (+ `setPolicy`).
 */
const liveSegmenter = createSegmenter();
/**
 * DÖNÜŞ YOLU TEK MODÜLDE (`live/segmentRotate`): tek uçuş kilidi, kayıt kapısı,
 * karar → `link_record_rotate`. Buradan ızgaraya/deftere DOKUNULMAZ.
 */
const liveRotator = createSegmentRotator({
  segmenter: liveSegmenter,
  rotate: rotateSessionRecording,
  record: () => deviceSession.record(),
});

/**
 * Onaylanmış önemli bulgu bölütü kapatır (karar burada, dosya dönüşü Rust'ta).
 *
 * `link_record_rotate` satır sınırında keser ve carry baytını yeni dosyaya
 * taşır — panel `stop` + `start` YAPMAZ. Hata olursa kayıt AÇIK kalır (bulgu
 * yüzünden veri kaybı olmaz), not satırına yazılır.
 */
async function maybeRotateRecording() {
  if (!isTauriRuntime()) return; // tablet: ham bayt masaüstünde yazılır
  const result = await liveRotator.tick({ detections: panel.analysis?.detections || [] });
  if (!result.rotated) return;
  if (!result.ok) {
    const noteEl = $("live-record-note");
    if (noteEl) noteEl.textContent = `Bölüt dönüşü: ${result.text}`;
  }
  renderRecord();
  renderStatus();
  void refreshLibrary();
}

async function markKnownHeading() {
  const input = $("live-ref-heading");
  const noteEl = $("live-ref-note");
  const parsed = parseHeadingReference(input?.value ?? "");
  if (!parsed.ok) {
    if (noteEl) noteEl.textContent = parsed.reason;
    return;
  }
  const record = deviceSession.record();
  if (!record?.active) {
    if (noteEl) noteEl.textContent = "önce kaydı başlat — işaret açık kayda yazılır";
    return;
  }
  // O ANDAKİ ÖLÇÜLEN AÇI: damga kendi bağlamını taşır; kapı geçmemişse
  // (facing.ok false) `null` gider — uydurma açı yazılmaz.
  // ELLE YÖN BURAYA GİRMEZ: damga ÖLÇÜLEN açıyı taşır (`deviceHeading`);
  // operatörün elle girdiği açı ölçüm sayılmaz (kendini doğrulama olmasın).
  const measured = panel.deviceHeading?.ok === true ? Number(panel.deviceHeading.deg) : NaN;
  const result = await markRecordHeadingReference(
    parsed.deg,
    headingCardinalFor(parsed.deg)?.label ?? null,
    Number.isFinite(measured) ? measured : null
  );
  headingReferenceCount = result.count || headingReferenceCount;
  if (noteEl) noteEl.textContent = result.text;
}

async function startRecording() {
  if (!isTauriRuntime()) {
    // TABLET: kayıt HAM BAYTI masaüstünde yazılır — tablet komutu köprüye bırakır.
    // "Başladı" cümlesi burada YAZILMAZ; kaydın açıldığını masaüstünün yayınladığı
    // künye (`snapshot.record`) söyler.
    const result = await sendRelayCommand("record.start", { baseUrl: relayCommandBase() });
    setRecordCommandNote(relayCommandNoteText({ action: "record.start", ...result }));
    return;
  }
  const result = await startSessionRecording(recordCues());
  // BÖLÜT SAYACI yeni oturumla başlar (önceki oturumun kimlikleri taşınmaz).
  liveSegmenter.reset(Date.now());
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
  if (!isTauriRuntime()) {
    const result = await sendRelayCommand("record.stop", { baseUrl: relayCommandBase() });
    setRecordCommandNote(relayCommandNoteText({ action: "record.stop", ...result }));
    return;
  }
  const result = await stopSessionRecording();
  // Kayıt kapandı: bölüt durumu da kapanır (sonraki kayıt temiz başlar).
  liveSegmenter.reset(Date.now());
  if (!result.ok) {
    const noteEl = $("live-record-note");
    if (noteEl) noteEl.textContent = `Kayıt durdurulamadı: ${result.text}`;
  }
  renderRecord();
  renderStatus();
  // Duran kaydın künyesi `complete` yazdı: satır yeniden okunur.
  void refreshLibrary();
}

// ── dışa aktarım: HİBRİT'e veri + 2B görüntü ──
/**
 * Canlı ölçümü HİBRİT'in istediği İKİ dosyaya yazar: `.dat` (x,y,değer veya Z varsa x,y,z,değer) ve 2B
 * haritanın PNG'si.
 *
 * Noktalar HARİTANIN ÇİZDİĞİ listeyle aynıdır (`panel.scene.points`, henüz
 * çizilmediyse `planPoints()`) — ikinci bir okuma/eşleme yolu yok. Dönüşüm ve
 * kapı `live/acquisitionExport`ta (3 satır altı / aynı konum → yazmaz).
 *
 * İki ayrı kaydetme diyalogu bilinçli: `.dat` ve `.png` aynı klasöre, operatörün
 * seçtiği adla gider ve HİBRİT'te ayrı yuvalara yüklenir.
 */
async function exportAcquisitionForHybrid() {
  const noteEl = $("live-export-note");
  const note = (text) => {
    if (noteEl) noteEl.textContent = text;
    setStatus(text);
  };
  // YÜKLÜ KAYIT VARSA TAMAMI yazılır: `.dat` bir VERİ SETİDİR, oynatmanın bir
  // karesi değil. `planPoints()` oynatma modunda dilimi döndürür — yarım kareyi
  // "ölçüm" diye yazmak yanlış olurdu. Canlı ölçüm varsa liste ondan gelir.
  const recording = panel.recording;
  const loadedPoints = recording && Array.isArray(recording.points) ? recording.points : null;
  const points = loadedPoints && loadedPoints.length ? loadedPoints : planPoints();
  const plan = hybridExportPlan({ points });
  if (!plan.ok) {
    // SEBEP tek kaynaktan: kayıt konum taşımıyorsa kapı "nokta yok" der ama
    // operatör NEDENİNİ (konum çifti eğim çıktı) künyeden okur — ikinci ölçüm
    // yok, `recording.roles.positionNote` aynı çözümün cümlesidir.
    const why = String(panel.recording?.roles?.positionNote || "").trim();
    note(`HİBRİT dışa aktarımı yapılmadı — ${plan.reason}${why ? ` · ${why}` : ""}`);
    return;
  }
  if (!isTauriRuntime()) {
    note("HİBRİT dışa aktarımı yalnız masaüstü uygulamasında yazılır");
    return;
  }
  try {
    const datPath = await saveFileDialog(
      plan.text,
      plan.datName,
      "Ölçüm verisi (DAT)",
      ["dat"],
    );
    if (!datPath) {
      note("HİBRİT dışa aktarımı iptal edildi (veri dosyası yazılmadı)");
      return;
    }
    // GÖRÜNTÜ: 2B harita tuvalinin KENDİSİ (aynı çerçeve, aynı renk skalası).
    const canvas = $("live-plan-canvas");
    const png = typeof canvas?.toDataURL === "function" ? canvas.toDataURL("image/png") : "";
    let imagePath = "";
    if (png.startsWith("data:image")) {
      imagePath = await saveFileDialog(png, plan.imageName, "2B harita (PNG)", ["png"]);
    }
    const dropped = plan.dropped ? ` · ${plan.dropped} geçersiz satır atlandı` : "";
    const where = recording?.fileName ? ` (${recording.fileName})` : "";
    note(
      `HİBRİT için yazıldı: ${plan.rows} nokta${where}${dropped}`
      + (imagePath ? " · 2B görüntü dahil" : " · görüntü yazılmadı (iptal)")
      + " — HİBRİT sekmesinde veri (.dat) + görüntü (.png) olarak yükleyin",
    );
  } catch (err) {
    note(`HİBRİT dışa aktarımı yazılamadı: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ── dışa aktarım: YAKALANAN OBJELER (CSV · JSON) ──
/**
 * Yakalanan objeleri CSV/JSON yazar (`live/captureExport` planı).
 *
 * Kapı PLANDA: yakalanan yoksa dosya istenmez (boş dosya "kayıt" sanılmasın).
 * Kaynak `panel.analysis.rows` — listeyi çizen satırların KENDİSİ; ikinci bir
 * yakalama okuması yok. Yazma masaüstünde diyalogla (başsız testte
 * `panel.writeFile`), tarayıcıda yalnız cümle yazar.
 */
async function exportCapturedObjects(kind = "csv") {
  const noteEl = $("live-capture-note");
  // CÜMLE TEK KAYNAK: hangi dal olursa olsun metin burada kurulur, satıra
  // yazılır ve `{ok, text}` olarak DÖNER — 3D RADAR çubuğu aynı cümleyi kendi
  // durum satırına basar (ikinci biçim yok, gizli düğüme bağımlılık yok).
  const settle = (text, ok = false) => {
    if (noteEl) noteEl.textContent = text;
    setStatus(text);
    return { ok, text };
  };
  const plan = captureExportPlan({
    rows: panel.analysis?.rows || [],
    name: panel.recording?.fileName || null,
  });
  if (!plan.ok) {
    return settle(`yakalananlar dışa aktarılmadı — ${plan.reason}`);
  }
  if (!isTauriRuntime() && typeof panel.writeFile !== "function") {
    return settle("yakalananlar dışa aktarımı yalnız masaüstü uygulamasında yazılır");
  }
  const write = typeof panel.writeFile === "function" ? panel.writeFile : saveFileDialog;
  const json = kind === "json";
  try {
    const where = await write(
      json ? plan.json : plan.csv,
      json ? plan.jsonName : plan.csvName,
      json ? "Yakalanan objeler (JSON)" : "Yakalanan objeler (CSV)",
      [json ? "json" : "csv"],
    );
    if (!where) {
      return settle("yakalananlar dışa aktarımı iptal edildi (dosya yazılmadı)");
    }
    return settle(
      `${plan.records.length} yakalanan obje yazıldı (${json ? "JSON" : "CSV"}) — ${where}`,
      true,
    );
  } catch (err) {
    return settle(`yakalananlar dışa aktarımı yazılamadı: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ── kayıt künyesi: yakalanan objeler (`cues.captures`) ──
/** Künyeye yazılmış etiketler — aynı yakalama ikinci kez yazılmaz. */
const capturedSent = new Set();

/** Etiketin kimliği: zaman + iki konum (aynı tur iki kez gönderilmez). */
function captureKey(tag) {
  return `${tag.atMs}|${tag.scanX}|${tag.scanY}|${tag.deviceX}|${tag.deviceY}`;
}

/**
 * Yeni yakalananları AÇIK kaydın künyesine yazar.
 *
 * Kayıt sürmüyorsa hiçbir şey yapılmaz (künye yok — "yazıldı" denmez).
 * Etiket panelde kurulmuş olanın TA KENDİSİdir; burada yalnız taşınır.
 */
async function noteNewCaptures(rows = []) {
  const record = deviceSession.record();
  if (!record?.active) return;
  for (const row of Array.isArray(rows) ? rows : []) {
    const tag = row?.capture;
    if (!tag || typeof tag !== "object") continue;
    if (!Number.isFinite(tag.atMs) || tag.atMs <= 0) continue;
    const key = captureKey(tag);
    if (capturedSent.has(key)) continue;
    capturedSent.add(key);
    const label = row.type ? `${Number(row.index) + 1} · ${row.type}` : null;
    try {
      const result = await markRecordCapture({
        atMs: tag.atMs,
        scanX: tag.scanX,
        scanY: tag.scanY,
        deviceX: tag.deviceX,
        deviceY: tag.deviceY,
        unit: tag.unit,
        label,
      });
      if (!result?.ok) console.warn("[votex-live] yakalama künyesi:", result?.text || "yazılamadı");
    } catch (err) {
      console.warn("[votex-live] yakalama künyesi:", err);
    }
  }
}

// ── oynatma ──
/** Son yüklenen kayıt (hat boyu değişince yeniden çözmek için). */
let lastLoadedRecording = null;

/** Paneldeki şerit ölçüsü (m); boş/geçersizse `null`. */
export function lineLengthInput() {
  const raw = String($("live-replay-line-length")?.value ?? "").trim().replace(",", ".");
  const n = Number(raw);
  return raw && Number.isFinite(n) && n > 0 ? n : null;
}

/** Hat boyu değişti: yüklü kayıt aynı dosyadan yeniden çözülür. */
function reloadForLineLength() {
  if (!lastLoadedRecording) return;
  const { path, file } = lastLoadedRecording;
  void loadLiveRecording(path, { file });
}

/**
 * Kaydı yükle (çöz → kaydı oluştur → bas) — düğmelerin çağırdığı fonksiyon.
 *
 * Okuma SEAM'i `panel.readRecording`tir (varsayılan Rust komutu): başsız test
 * GERÇEK yükleme + çözümleme + oynatma yolunu kendi okuyucusuyla koşar.
 *
 * Durum TEK yere yazılır: `panel.recording` (`liveRecording.createRecording`).
 * Çerçeve/eşleme/ızgara kararları orada bir kez alınır.
 */
export async function loadLiveRecording(path, { file: suppliedFile = null } = {}) {
  const target = String(path || "").trim();
  if (!target) return;
  stopReplay();
  try {
    // TARAYICI: dosya seçici Rust okuyucusu olmadan dosyayı doğrudan verir;
    // çözüm/çerçeve/oynatma yolu AYNI kalır (ikinci bir okuyucu yok).
    const file = suppliedFile || await panel.readRecording(target);
    // Hat boyu kutusu değişince AYNI dosya yeniden çözülür (diskten tekrar okunmaz).
    lastLoadedRecording = { path: target, file };
    // Eşleme ve BİRİM kaydın kendisinden çözülür, canlı bağlantıdan değil
    // (oynatma tanım gereği cihaz kapalıyken yapılır). Sütun adlarını öğrenmek
    // için ilk çözüm eşlemesiz koşar (başlıksız 12 alanlı kayıtta `#1…#12`).
    // KONUM KÜNYESİ: kayıt `.meta.json`ında `cues.anchors/measurements` varsa
    // (radar sahne merkezine göre metre) çıpa yolu ilk çözümden itibaren okunur.
    const positionCues = {
      anchors: file?.anchors || null,
      measurements: file?.measurements || null,
      frame: file?.frame || null,
      // ŞERİT ÖLÇÜSÜ: paneldeki "Hat (m)" kutusu → yoksa kayıt künyesi.
      lineLengthM: lineLengthInput() ?? (Number(file?.lineLengthM) > 0 ? Number(file.lineLengthM) : null),
    };
    const probe = pointsFromRecordingBase64(file?.base64, positionCues);
    const mapping = recordingDeviceMapping({
      transport: file?.transport,
      port: file?.port,
      columns: probe.columns,
      savedRoles: savedRoles(),
      savedProfiles: savedProfiles(),
      // KAYIT KÜNYESİ (0.4.531): kayıt anındaki eşleme/birim İLK tercih.
      // Ortam (kayıtlı profil) sonradan değişse de kayıt kendi çözümüyle açılır.
      recordedRoles: file?.fieldRoles || null,
      recordedUnit: file?.unit || "",
      recordedKey: file?.mappingKey || "",
    });
    const mapped = Object.keys(mapping.roles).length > 0;
    const decoded = mapped
      ? pointsFromRecordingBase64(file?.base64, {
        ...positionCues,
        fieldRoles: mapping.roles,
        unit: mapping.unit,
      })
      : probe;
    panel.recording = createRecording({
      file,
      path: target,
      points: decoded.points,
      // Konum reddedilse de radar derinliği için GERÇEK satırlardan kurulan
      // tarama sırası ızgarası taşınır (konum iddiası değil).
      radarPoints: decoded.radarPoints || [],
      // Ayrı konum modülünün göreli manyetik izi (satır damgalı).
      magneticTrack: decoded.magneticTrack || null,
      // Konum reddedildiyse |B| serisi taşınır (2B kart harita değil tek hat).
      series: decoded.series || null,
      // Tek çekim özeti (|B| istatistiği + tutuş) — kart buradan yazar.
      shot: decoded.shot || null,
      // Aday havuz eksenleri (ham #10/#12 dizileri) — kayıtla taşınır.
      axes: decoded.deviceAxes || null,
      roles: {
        ...mapping,
        applied: !!decoded.rolesApplied,
        columnCount: decoded.columns.length,
        // Konum reddinin sebebi kaydın künyesinde TAŞINIR (ikinci ölçüm yok):
        // uzun cümle künyeye, kısa biçim durum satırına.
        positionNote: decoded.positionNote || "",
        positionShort: decoded.positionShort || "",
      },
      // Çerçeve: KAYIT KÜNYESİNDEKİ tercih, yoksa arayüz belleği (eski yol);
      // ikisi de yoksa `null` → çerçeve kaydın ölçülen sınırından kurulur.
      // Çözümün yetkili alanı: kayıt künyesi → konum izi → sabit görünüm.
      // (Aynı sayı ızgaraya da verildi; ikinci hesap yok.)
      // `planRecording` "canlı tercih" diye YALNIZ beyan edilmiş alanı alır;
      // izden kurulan çerçeve kaydın kendi planıdır (basis="recording").
      liveFrame: file?.frame
        || (decoded.areaSource === "declared" ? decoded.areaFrame : null)
        || livePreferenceFrame(),
    });
    // Fark kenarı boşlukları (ham satırlardan, radarPoints uzayı) — oynatma
    // kutuları buradan çizer (`drawSurface({diffVoid})`).
    panel.recording.diffVoid = decoded.diffVoid ?? null;
    // İKİNCİ ÇIKTI (adım ızgarası yolu): aynı satırlardan ÜRETİM zinciriyle
    // kurulur. Oynatma başlayınca 3B'de turuncu çizilir; iki plan birlikte
    // görünür (fark ekranda okunur). Hata kaydı düşürmez, sebep yazılır.
    try {
      panel.recording.stepPlan = stepGridPlan({
        rows: decoded.rows || [],
        columns: decoded.columns || [],
        fieldRoles: mapping.roles,
      });
      panel.recording.stepPlanNote = stepGridPlanNote(panel.recording.stepPlan);
    } catch (e) {
      panel.recording.stepPlan = null;
      panel.recording.stepPlanNote = `adım ızgarası planı kurulamadı: ${e instanceof Error ? e.message : String(e)}`;
    }
    // Yeni kayıt = yeni konum izi: önceki canlı iz bu haritaya taşınmaz.
    panel.magneticTracker.reset();
    panel.magneticPosition = null;
    panel.replayMagneticPosition = null;
    renderReplay();
    renderStatus();
    // YENİ KAYIT = YENİ TARAMA: önceki taramanın operatör işaretleri bu haritaya
    // taşınmaz. İşaretler hücre uzayında saklandığı için yeni çerçevede "aynı
    // yerde" görünüyor ve başka bir taramanın kanıtı gibi okunuyorlardı.
    const droppedMarks = liveVoidMarkCount();
    if (droppedMarks > 0) {
      clearLiveVoidMarks();
      panel.voidNote = `Yeni kayıt yüklendi — önceki taramanın ${droppedMarks} işareti kaldırıldı.`;
    }
    renderVoidDraw();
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
  clearReplayMagnetic();
  // Oynatma bitti/durdu: ikinci plan da sahneden kalkar (bayat çizim kalmaz).
  if (state.scene) clearStepGridOutline(state.scene);
  renderReplay();
  renderStatus();
}

/** Oynatmanın manyetik konumunu bırak — canlı künye kaydın izini okumaz. */
function clearReplayMagnetic() {
  panel.replayMagneticPosition = null;
  panel.planKey = "";
}

/**
 * Oynatmanın manyetik konum dilimi: kayıt satır indeksiyle kesilir.
 *
 * Ölçülmüş X/Y varsa `null` döner (`recordingMagneticAt` kuralı) — manyetik iz
 * gerçek konumu EZMEZ. Durum satırı ve 2B harita bu tek alanı okur.
 */
function updateReplayMagnetic(recording) {
  panel.replayMagneticPosition = recordingMagneticAt(recording, recordingPlayed(recording));
}

/**
 * Oynatmanın bir karesini UYGULA: sahne dilimi çizilir, derinlik/tespit aynı
 * üretim motorundan kare için yeniden analiz edilir (tam kayıt analizi YOK).
 *
 * Defter (`panel.ledger`) kareler arasında korunur: bir karede bulunan hedef
 * sonraki karede sebepsiz düşmez; derinlik hücreleri de defterle/smoothingle
 * sürekli kalır (`publishVoxelRadarDepth` → `radarDepthLedger`).
 */
function runReplayFrame(recording) {
  if (!recording) return;
  updateReplayMagnetic(recording);
  const points = recordingRadarSlice(recording);
  if (points.length === 0) return;
  draw(points, { ...(recording.plan || {}), diffVoid: recording.diffVoid ?? null });
  // `draw` yalnız yüzeyi kurar; analiz aynı hücrelerden (canlı yolun kendisi).
  runLiveAnalysis({ refit: false });
  // İKİNCİ PLAN: adım ızgarası yolu (turuncu) aynı sahneye, aynı kadraja çizilir.
  // Konum yolu planı camgöbeği kalır; iki çıktı birlikte okunur.
  if (state.scene && recording.stepPlan?.ok === true) {
    showStepGridOutline(state.scene, recording.stepPlan);
  }
}

/** Oynatmanın bir karesi: dilim büyür, sahne + satır tazelenir. */
function replayTick() {
  const recording = panel.recording;
  if (!recording) return;
  recording.playback.index += 1;
  // KARE BAŞINA ANALİZ: derinlik ve tespitler o karenin ölçümünden doğar.
  runReplayFrame(recording);
  renderStatus();
  if (recording.playback.index >= recording.plan.steps.length - 1) {
    const timer = recording.playback.timer;
    recording.playback.timer = null;
    if (timer) clearInterval(timer);
    // Oynatma bitince mod CANLIYA döner: "oynatma" modunda kalıp canlı akışı
    // yok saymak, kaydın bittiğini söylemeyen donuk bir ekran bırakırdı.
    // Yüklü kayıt ELDE KALIR (`▶ Oynat` ile yeniden oynatılır).
    recording.playback.mode = LIVE_MODE_LIVE;
    // Kaydın manyetik izi canlı ızgara künyesine taşınmaz (künye kipin
    // kendi kaynağını okur — `magneticPositionNow`).
    clearReplayMagnetic();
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

/**
 * Oynatma sahnesini hazırla: canlı yüzey kaldırılır, defter sıfırlanır; ilk
 * kareyi çağıran `runReplayFrame` çizer.
 *
 * `▶ Oynat` ile kare adımı AYNI kurulumu kullanır — panelde ikinci bir
 * "oynatma sahnesi" kuralı yok.
 */
function prepareReplayScene() {
  // Yeni anlık görüntü serisi: eski analiz zaman damgası taşınmaz (eş zamanlı
  // tazeleme ilk karede hemen koşabilsin).
  panel.autoAnalyzedMs = null;
  // Sahne baştan kurulur: oynatma bir "yeniden çizim"dir, canlı yüzeyin üstüne
  // eklenmez (karışık iki yüzey hangi ölçümün nerede olduğunu okutamazdı).
  if (state.scene) clearLiveScene(state.scene);
  resetFeed(panel.live);
  resetDetectionLedger(panel.ledger);
  resetDetectionTracker(panel.tracker);
  panel.positionEstimator = resetPositionEstimator();
  // İz geçmişi de yeni taramaya gider: önceki taramanın izi yeni haritaya
  // taşınırsa "cihaz oraya kadar gitmiş" gibi yanlış okunurdu.
  panel.trailSmoother = createTrailSmoother();
  panel.trailEstimate = null;
  // 3D RADAR DE YENİ TARAMA: önceki oynatmanın derinlik defteri/merkezi
  // taşınırsa ilk karede eski hücreler "önceki turdan" olarak görünür ve yeni
  // hedefler eski haritanın üstüne düşer. Açık temizlik defteri, hücreleri ve
  // sabit merkezi birlikte sıfırlar; ilk kare kendi ölçümünden kurulur.
  publishVoxelRadarDepth(null, { reset: true });
  reflowSurface(panel.scene);
  // İlk kareyi çağıran çizer (`runReplayFrame`): burada ikinci kez dilim/analiz
  // kurmak aynı yüzeyi iki kez hazırlardı.
}

/**
 * Oynatmayı başlat: sahne sıfırlanır ve İLK kare aynı `runReplayFrame`
 * hattından çizilir/analiz edilir. Tam kayıt ön-analizi yoktur; derinlik ve
 * tespitler kare kare aynı üretim motorundan doğar.
 */
function startReplay() {
  const recording = panel.recording;
  if (!recording || recording.playback.timer || !recordingHasPlayable(recording)) return;
  recording.playback.mode = LIVE_MODE_REPLAY;
  recording.playback.index = 0;
  prepareReplayScene();
  // İlk kare: aynı yol, tek kare (tam kayıt ön-analizi yok).
  runReplayFrame(recording);
  // ÖNCE zamanlayıcı yazılır, sonra düğmeler basılır: ters sırada `▶ Oynat`
  // oynatma boyunca etkin, `⏹ Durdur` pasif kalıyordu (operatör durduramıyordu).
  startReplayTimer();
  renderStatus();
  renderReplay();
}

/**
 * KARE KARE İLERLE (geri: negatif · ileri: pozitif).
 *
 * Süren oynatma DURUR: kare adımı zamanlayıcıyla yarışmaz (adım = kararlı
 * kare). İndeks planın kare sınırlarında kırpılır — uydurma kare yok. Ekranda
 * henüz kayıt yoksa ilk adım 1. kareyi GÖSTERİR: "ileri" doğrudan 2. kareye
 * atlarsa 1. kare hiç görünmezdi.
 */
function stepReplay(direction) {
  const recording = panel.recording;
  if (!recording || !recordingHasPlayable(recording)) return;
  const steps = Array.isArray(recording.plan?.steps) ? recording.plan.steps : [];
  if (steps.length === 0) return;
  // Adım önce oynatmayı durdurur (zamanlayıcı kareyi hemen öteye taşımasın).
  const timer = recording.playback.timer;
  if (timer) clearInterval(timer);
  recording.playback.timer = null;
  // Ekranda kaydın kendi karesi var mı? Yoksa adım GÖRECELİ değildir.
  const showing = panel.scene?.source === "recording";
  const delta = Number(direction) < 0 ? -1 : 1;
  const last = steps.length - 1;
  const current = Math.max(0, Math.floor(Number(recording.playback.index) || 0));
  const next = showing ? Math.min(last, Math.max(0, current + delta)) : 0;
  recording.playback.index = next;
  recording.playback.mode = LIVE_MODE_REPLAY;
  // Kayıt ilk kez çiziliyorsa tam kurulum: canlı yüzey kalkar, ızgara kaydın
  // tamamıyla çözülür. Sonraki adımlar yalnız dilimi büyütür/küçültür.
  // Konumsuz seride 3B yüzey YOK: kart `renderStatus` ile dilimi çizer.
  if (!showing) prepareReplayScene();
  runReplayFrame(recording);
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
  state.liveDepthUnit = "m";
  panel.analysis = null;
  panel.buildUp = null;
  panel.buildUpGate.reset();
  // Sahne temizlendi: radar katmanındaki ölçüm hücreleri de gider.
  publishVoxelRadarDepth(null);
  // Defter ve iz de sahnenin parçasıdır: temizlenen alanın tespiti yeni taramaya taşınmaz.
  resetDetectionLedger(panel.ledger);
  resetDetectionTracker(panel.tracker);
  panel.positionEstimator = resetPositionEstimator();
  panel.trailSmoother = createTrailSmoother();
  panel.trailEstimate = null;
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  panel.listFocusIndex = null;
  panel.autoAnalyzedMs = null;
  // Otomatik kadrajın bekleyen zamanlayıcısı ve satırı da gider: temizlenmiş
  // sahneye "kadraj kurulacak" sözü verilmez.
  cancelGestureReturn();
  panel.refitNote = "";
  renderRefitNote();
  // Sahne temizlenince etiket satırının son cümlesi de gider (satır yok).
  panel.labelNote = "";
  // 2B harita anahtarı sıfırlanır: boş yüzey `renderStatus`ta yeniden çizilir
  // (eski taramanın imleci yeni duruma yapışmaz).
  panel.planKey = "";
  // Açı tercihi VARSAYILANA (OTOMATİK) döner: sahne boşken "seçili açı" izi
  // kalmaz ve yeni taramanın ilk kadrajını plan kurar (en yatık, ekrana oturan
  // kesit görünümü).
  panel.viewAngle = null;
  // Odaktan kalan seçim halkası/künyesi de gider (sekmede "seçili" iz kalmaz).
  if (hadFocus) {
    clearSelectionMarker();
    setStageHudVisible(false);
  }
  panel.focusReturn = null;
  // Eski analizin tür sayımı/değerli olasılığı bir sonraki seçime taşınmaz.
  setStageFootTargets(null);
  // Rozet de sıfırlanır: eski kilidin yazısı yeni/boş sahneye yapışmaz.
  setStageTargetLock(null);
  panel.targetLock = null;
  panel.lockLost = false;
  lockLogWrite("");
  renderReplay();
  renderStatus();
  renderAnalysis();
  invalidate();
}

/** Kadrajı yeniden kur (🎯 düğmesi) — kural `liveSurface.refitSurface`te. */
/**
 * ORTAK EYLEM ÇUBUĞU KÖPRÜSÜ (3D RADAR): radar aynı ölçüm hattını gösterir;
 * temizle/analiz/CSV'nin kanonik yolu CANLI 3D'de kalır — radar ikinci kopya
 * yazmaz. Dönen değer çağıranın durum satırını yazması içindir.
 */
export function clearLiveScreenFromRadar() {
  clearScene();
  return true;
}

export function analyzeLiveScreenFromRadar() {
  // KAPI: analiz EKRANDAKİ hücreleri okur (`analyzeLiveCells({cells: panel.scene.cells})`).
  // Hücreler yalnız Temizle (`clearScene`) ve panel teardown'ı ile boşalır; SEKME
  // GEÇİŞİ boşaltmaz (ray yalnız sahne grubunu kaldırır, bir sonraki tur yeniden
  // çizer) — bu yüzden radar sekmesinden "Analiz et" canlı analizden sonra KOŞAR.
  if (!panel.scene?.cells?.length) return null;
  return runLiveAnalysis();
}

export function exportLiveCapturedCsv() {
  return exportCapturedObjects("csv");
}

function refitScene() {
  // ÖLÇÜM YOKSA KADRAJ KURULMAZ: boş sahnenin operatör çerçevesi (30 × 30 m)
  // "içerik" değildir — kamera oynatılıp "kadraj kuruldu" denmez, GEREKÇE yazılır.
  if (!hasLiveContent()) {
    panel.refitNote = fitStatusText({ ok: false, reason: "ölçüm noktası yok" });
    renderRefitNote();
    renderStatus();
    return;
  }
  const fitted = refitSurface({ surface: panel.scene, stage: stage(), invalidate });
  // GÖRÜNÜR ONAY: kadraj satırı düğmenin SONUCUNU söyler — kurulamadıysa SEBEP
  // (boş sahnede de sessiz kalmaz). Metin TEK kaynaktan (`fitStatusText`).
  panel.refitNote = fitStatusText(
    fitted
      ? { ok: true, points: panel.scene?.points?.length || 0 }
      : { ok: false, reason: "sahne kadrajı kurulamadı" },
  );
  // Kadraj satırı HEMEN basılır (tur beklenmez); kadraj artık operatörün
  // yönünde: eski "sabit tutulamadı" sebebi gösterilmesin.
  renderRefitNote();
  renderStatus();
}

/**
 * CANLI 3D özetini DTA'ya gönder (🧠 düğmesi).
 *
 * Kanal: VOTEX outbox → DTA (`sendDtaPanelMessage`), aynı yol Legacy3DMAG vaka
 * köprüsünde kullanılıyor. Profil önce yazılır (DTA Artemis bağlamına geçsin),
 * sonra yapılandırılmış özet gider. Özet metni/şeması TEK modülden gelir.
 */
/**
 * OPERATÖR POZU — CANLI 3D bağlamı için konum (m) + ölçülen baş.
 *
 * KONUM: nokta bulutu ZATEN tarama uzayındadır (`panel.live.points`); tespit
 * `scanX/scanY` de aynı uzaydadır (gerçek kayıt ölçümü: `reports/canli-sinyal/
 * poz-eksen.md` — `origin + w/2` kaydırması pozu taranan alanın DIŞINA atıyor).
 * Bu yüzden nokta olduğu gibi yazılır, ikinci bir dönüşüm yok.
 *
 * Baş: `headingIndicator` kanıt kapıları (manyetik alan + yerçekimi +
 * tekrarlanabilirlik); kapı geçmezse `headingDeg: null` — kanallar yokken
 * varsayılan 0° YAZILMAZ (yanlış taraf söylemenin kaynağı buydu).
 * Konum/baş ölçülmediyse DTA yön söylemez.
 */
function liveOperatorPose() {
  const point = lastMeasurementPoint(panel.live?.points || []);
  const facing = panel.scene?.facing ?? null;
  const measured = panel.scene?.source === "measured"
    && Boolean(point)
    && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y));
  const headingOk = facing?.ok === true && Number.isFinite(Number(facing.deg));
  return {
    xM: measured ? Number(Number(point.x).toFixed(2)) : null,
    yM: measured ? Number(Number(point.y).toFixed(2)) : null,
    headingDeg: headingOk ? Number(Number(facing.deg).toFixed(1)) : null,
    headingOk,
    // Çerçeve kimliği: DTA yalnız bu işaretle yön konuşur (eksen iddiası
    // ölçümle kuruldu; işaretsiz özet yön söylemez).
    frame: measured ? "scan-m" : "",
    note: measured ? "" : "konum ölçülmedi (ölçülen çerçeve veya nokta yok)",
  };
}

/**
 * TARAMA KARTI (DTA'dan bağımsız, saf mantık `surveyScan.js`).
 * Poz zaman damgası: ölçülen nokta (x,y) her değiştiğinde "şimdi" yazılır;
 * böylece tazelik = son ölçüm anından beri geçen süre. Nokta yoksa null.
 */
function scanPoseNow(nowMs) {
  const pose = liveOperatorPose();
  const hasPoint = pose.xM !== null && pose.yM !== null;
  const key = hasPoint ? `${panel.live?.points?.length ?? 0}|${pose.xM}|${pose.yM}` : null;
  if (key !== panel.scanPoseKey) {
    panel.scanPoseKey = key;
    panel.scanPoseChangedMs = nowMs;
  }
  return {
    x: pose.xM,
    y: pose.yM,
    headingDeg: pose.headingDeg,
    tsMs: hasPoint ? panel.scanPoseChangedMs : null,
  };
}

/** Tarama kartı metnini yazar (yalnız CANLI 3D açıkken çağrılır). */
function renderScanCard() {
  if (!panel.scanSurvey) panel.scanSurvey = createSurvey();
  const nowMs = Date.now();
  const view = surveyCardView(panel.scanSurvey, scanPoseNow(nowMs), nowMs);
  const set = (id, text) => {
    const el = $(id);
    if (el) el.textContent = text;
  };
  set("live-scan-status", view.statusText);
  set("live-scan-next", view.nextText);
  set("live-scan-fourth", view.fourthText);
  const bar = $("survey-bar");
  if (bar) {
    const hasCorners = panel.scanSurvey.corners.length > 0;
    bar.textContent = surveyBarText(panel.scanSurvey);
    bar.hidden = !hasCorners;
  }
}

/** Tarama kartı: sıradaki köşeyi o anki pozla işaretler. */
function markScanCorner() {
  if (!panel.scanSurvey) panel.scanSurvey = createSurvey();
  const nowMs = Date.now();
  const pose = scanPoseNow(nowMs);
  const next = panel.scanSurvey.corners.length + 1;
  const result = markCorner(panel.scanSurvey, next, pose, nowMs);
  if (result.ok) panel.scanSurvey = result.survey;
  renderScanCard();
  const errEl = $("live-scan-next");
  if (!result.ok && errEl) errEl.textContent = result.error;
}

/** Panel DOM'undan kısa metin (yoksa boş dize) — durum yayını için. */
function stateText(id) {
  const el = $(id);
  return el ? String(el.textContent || "").trim() : "";
}

/**
 * CANLI 3D panel durumunu köprüye yayınla (DTA `get_live_state` okur).
 *
 * Her tikte değil, en çok 2,5 s'de bir: durum LLM mesajı DEĞİLDİR, yalnız
 * sorgulandığında okunur. Böylece sohbet/token maliyeti doğmaz. Tarayıcı
 * (tablet) derlemesinde köprü yoktur; sessizce atlanır.
 */
let _lastStatePublishedMs = 0;
function maybePublishLiveState() {
  if (!isTauriRuntime() || !liveTabActive()) return;
  const now = Date.now();
  if (now - _lastStatePublishedMs < 2500) return;
  _lastStatePublishedMs = now;
  try {
    panel.stateRevision += 1;
    const state = buildLiveState({
      revision: panel.stateRevision,
      link: {
        text: stateText("live-link-status"),
        stream: stateText("live-stream-status"),
        signal: stateText("live-mag-signal"),
        mode: stateText("live-mode-note"),
      },
      scene: {
        mode: panel.sceneMode,
        angle: panel.viewAngle || "auto",
        autoRefit: $("live-auto-refit")?.checked !== false,
        pointCount: panel.live?.points?.length || 0,
        cells: panel.scene?.cells?.length || 0,
        gridRes: panel.scene?.gridRes ?? null,
        source: panel.scene?.source || "",
        hasContent: hasLiveContent(),
        frame: panel.scene?.frame || null,
      },
      channels: {
        roles: panel.readChannelMap?.()?.roles || {},
      },
      acquisition: {
        record: stateText("live-record-status"),
        replay: stateText("live-replay-status"),
        replaySpeed: Number($("live-replay-speed")?.value || 1),
        // OYNATMA KÜNYESİ (tek modül): DTA aynı alanları okur.
        name: panel.replayInfo?.label || "",
        recordFps: panel.replayInfo?.recordFps ?? null,
        playbackFps: panel.replayInfo?.playbackFps ?? null,
        frameIndex: panel.replayInfo?.frameIndex || 0,
        frameCount: panel.replayInfo?.frameCount || 0,
        resolution: panel.replayInfo?.resolutionText || "",
      },
      analysis: {
        ran: !!panel.analysis,
        rows: panel.analysis?.rows?.length || 0,
        detections: panel.analysis?.detections?.length || 0,
        keptCount: panel.analysis?.keptCount || 0,
        auto: $("live-auto-analyze")?.checked !== false,
        intervalMs: autoAnalyzeIntervalMs(),
        text: panel.analysis?.text || "",
        rangeNote: stateText("live-range-note"),
        guidanceNote: stateText("live-target-guidance"),
        noiseNote: stateText("live-noise-note"),
      },
      passes: panel.scanPlan?.passes || [],
      voids: {
        count: liveVoidMarkCount(),
        summary: liveVoidSummary(),
        evidence: String($("live-void-evidence")?.textContent || "").trim(),
      },
      labels: {
        summary: stateText("live-label-summary"),
        note: panel.labelNote || "",
      },
      identity: {
        status: stateText("live-identity-status"),
        summary: stateText("live-identity-summary"),
      },
      pose: liveOperatorPose(),
    });
    void import("../api/tauri.js")
      .then(({ publishLiveState }) => publishLiveState(state))
      .catch(() => {});
  } catch {
    // Durum yayını yardımcı yoldur; panel turunu asla düşürmez.
  }
}

/** DTA'ya gönderim TEK yol: profil + panel mesajı (iki düğme de buradan geçer). */
async function sendToDtaPanel(text, brief = null, { clearCaseContext = false } = {}) {
  const { setSelectedDtaDeviceProfile } = await import("../ui/dtaChatPanel.js");
  await setSelectedDtaDeviceProfile("artemis_legacy3dmag", { clearCaseContext });
  const { sendDtaPanelMessage } = await import("../api/tauri.js");
  await sendDtaPanelMessage(text, "artemis_legacy3dmag", brief ?? undefined);
}

/**
 * ÇEKİM RAPORU — DTA oturum kaydından rapor ister (yeni bir ölçüm yolu yok).
 *
 * Rapor DTA tarafında üretilir (`finish_survey_report` → `reports/…`): özet
 * göndermeden rapor istemek veri uydurmaz, DTA "kayıt yok" der.
 */
async function requestLiveSurveyReport() {
  const noteEl = $("live-dta-note");
  try {
    // DOĞRUDAN rapor eylemi: modelin araç seçmesine bırakılmaz (eski DTA
    // kopyalarında `export_elic_case`e sapıp olmayan ELIC penceresini arıyordu).
    const { requestDtaReport } = await import("../api/tauri.js");
    await requestDtaReport();
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = "DTA'dan çekim raporu istendi · rapor DTA tarafında reports/ altına yazılır";
    }
  } catch (e) {
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = `Rapor istenemedi: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
}

async function sendLiveBriefToDta() {
  const noteEl = $("live-dta-note");
  // Boş sahne (varsayılan 30 × 30 m çerçeve) "içerik" değildir: DTA'ya "0 satır"
  // göndermek veri varmış gibi okunurdu (kapı `hasLiveContent`).
  if (!hasLiveContent()) {
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = "DTA özeti için önce canlı yüzey veya tespit gerekir.";
    }
    return;
  }
  const brief = buildLiveDtaBrief({
    frame: panel.scene?.frame || null,
    source: panel.scene?.source || "operator",
    cells: panel.scene?.cells || [],
    sensitivity: panel.analysis?.sensitivity ?? null,
    ntRange: panel.analysis?.ntRange ?? null,
    // Sayısal okuma: taban/σ/eşik ve gürültü tabanı sahneden (tek kaynak:
    // `lowFieldSummary` + `noiseFloor`); DTA medyanı yeniden hesaplamaz.
    lowField: panel.scene?.lowField || null,
    noiseFloor: panel.scene?.noiseFloor || null,
    // Konum satırı TEK kaynaktan (kapı reddettiyse "konum yok" yazar).
    positionNote: devicePositionShortNote(),
    pose: liveOperatorPose(),
    analysis: panel.analysis,
    passes: panel.scanPlan?.passes || [],
    cadence: {
      auto: $("live-auto-analyze")?.checked !== false,
      intervalMs: autoAnalyzeIntervalMs(),
    },
    viewMode: panel.sceneMode,
  });
  if (!brief) {
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = "DTA özeti için önce canlı yüzey veya tespit gerekir.";
    }
    return;
  }
  const body = formatLiveDtaBriefText(brief);
  try {
    await sendToDtaPanel(body, brief, { clearCaseContext: true });
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = `DTA'ya iletildi · ${brief.analysis.rows} satır · ${brief.analysis.detections} tespit`
        + `${brief.frame.measured ? " · ölçülen çerçeve" : " · operatör çerçevesi"}`;
    }
  } catch (e) {
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = `DTA'ya iletilemedi (${e?.message || e}) — özet panoya kopyalanabilir.`;
    }
  }
}

/** Radar odağı kilitli mi — kadraj kuralının TEK okuması (draw + otomatik kadraj). */
function radarFocusLocked() {
  return panel.sceneMode === PROBE_VIEW_MODES.PROBE_RADAR && panel.radarFocusKey != null;
}

/**
 * Operatörün kamera hareketini izle (controls `start`/`end`): otomatik kadraj
 * hareket SÜRERKEN kamerayı çekmez (`AUTO_REFIT.idleMs`). Kendi kadrajlarımız
 * kamerayı doğrudan yazar, bu olayları üretmez — yani ölçülen şey GERÇEKTEN
 * operatör girdisidir.
 */
function watchCameraGestures() {
  const controls = state.controls;
  if (!controls || panel.gestureBound === controls) return;
  panel.gestureBound = controls;
  controls.addEventListener?.("start", () => {
    panel.lastGestureMs = Date.now();
    cancelGestureReturn();
  });
  controls.addEventListener?.("end", () => {
    panel.lastGestureMs = Date.now();
    scheduleGestureReturn();
  });
}

/** Bekleyen "kamera durunca kadraj kur" zamanlayıcısını iptal et (yeni hareket). */
function cancelGestureReturn() {
  if (panel.autoRefitTimer) {
    clearTimeout(panel.autoRefitTimer);
    panel.autoRefitTimer = null;
  }
}

/**
 * Operatör kamerayı BIRAKINCA bir kez kadraj kur (`AUTO_REFIT.idleMs` sonra).
 *
 * Neden zamanlayıcı: veri akmıyorken çizim turu de yoktur — "kamera durdu"
 * olayı kendi başına tetiklenmeli, yoksa otomatik kadraj pratikte hiç
 * çalışmıyordu (operatör gözlemi).
 */
function scheduleGestureReturn() {
  cancelGestureReturn();
  if (panel.autoRefit === false) return;
  if (!hasLiveContent()) return;
  if (radarFocusLocked()) return;
  panel.refitNote = autoRefitWaitText();
  renderRefitNote();
  panel.autoRefitTimer = setTimeout(() => {
    panel.autoRefitTimer = null;
    attemptAutoRefit(false);
  }, AUTO_REFIT.idleMs + 60);
}

/**
 * Otomatik kadrajın "içerik" ölçütü — TEK okuma: sahne var + ÇİZİLMİŞ nokta var.
 * Boş sahnenin operatör çerçevesi (varsayılan 30 × 30 m) kadraj kurma sebebi değil.
 */
function hasLiveContent() {
  return !!state.scene && (panel.scene?.points?.length || 0) > 0;
}

/** Son ÖLÇÜLEN doluluk yüzdesi — kural TEK yerde (`liveStream.fillPercent`). */
function refitFillPercent() {
  return fillPercent(panel.scene?.fill || null);
}

/** Otomatik kadraj satırını bas (`live-refit-note`); metin boşsa satır gizlenir. */
function renderRefitNote() {
  const el = $("live-refit-note");
  if (!el) return;
  // KADRAJ DIŞI: aykırı süzgeci bir parçayı dışarıda bırakıyorsa söylenir —
  // metin TEK kaynaktan (`liveSurface.offFrameNote`), ikinci bir cümle yok.
  const note = [panel.refitNote, offFrameNote(panel.scene?.offFrameCount)]
    .filter(Boolean)
    .join(" · ");
  el.textContent = note;
  el.hidden = !note;
}

/**
 * 🎯 OTOMATİK KADRAJ: her çizimden sonra karar `shouldAutoRefit`te verilir;
 * kurulum 🎯 düğmesiyle AYNI yoldan (`refitSurface`) yapılır — ikinci hesap yok.
 */
function autoRefitAfterDraw(reframed = false) {
  // Sekme kamerası: radar görünümü operatörün sabitlediği açıdır — otomatik
  // kadraj orada çalışmaz (ölçüldü: radar kamerası [22,16,24] sabit kalıyordu).
  if (!liveTabActive()) return;
  watchCameraGestures();
  if (reframed) panel.lastFramedMs = Date.now();
  attemptAutoRefit(reframed);
}

/**
 * 🎯 otomatik kadraj denemesi — çizimden sonra ve kamera durduğunda koşar.
 *
 * İki tetik: (1) yeni ölçüm (içerik imzası değişti), (2) **operatör kamerayı
 * oynatıp durdurdu** (veri değişmese de bir kez geri kurulur). Kurulum 🎯
 * düğmesiyle aynı yol (`liveSurface.refitSurface`); panel ikinci hesap yapmaz.
 */
function attemptAutoRefit(reframed = false) {
  const now = Date.now();
  const signature = contentSignature(panel.scene?.frame, panel.scene?.points?.length);
  // Operatör SON KADRAJDAN sonra kamerayı oynattı mı? Tüketilmemiş hareket =
  // kadrajın bozulma sebebi veri değil, kameranın taşınması.
  const gestureReturn = panel.lastGestureMs > panel.lastAutoRefitGesture
    && panel.lastGestureMs > panel.lastFramedMs;
  const decision = shouldAutoRefit({
    enabled: panel.autoRefit !== false,
    // İÇERİK = ÇİZİLMİŞ NOKTA: boş sahnenin operatör çerçevesi (varsayılan 30 × 30 m)
    // kadraj kurma sebebi değildir — ölçülen sürücü koşumunda boş sahnede
    // "🎯 otomatik kadraj · yeni ölçüm" satırı çıkıyordu (yakalandı).
    hasContent: hasLiveContent(),
    signature,
    lastSignature: panel.autoRefitSignature,
    focusLocked: radarFocusLocked(),
    reframed,
    gestureReturn,
    idleMs: panel.lastGestureMs ? now - panel.lastGestureMs : Number.POSITIVE_INFINITY,
    sinceLastMs: panel.autoRefitAt ? now - panel.autoRefitAt : Number.POSITIVE_INFINITY,
  });
  panel.autoRefitReason = decision.reason;
  if (!decision.refit) {
    // Kamera hareketi beklemedeyse satır ne zaman kurulacağını söyler; diğer
    // sebeplerde EN SON "kuruldu" satırı silinmez (teşhis kaybolmasın).
    if (gestureReturn && decision.reason === "gesture" && panel.autoRefit !== false) {
      panel.refitNote = autoRefitWaitText();
      renderRefitNote();
    }
    return;
  }
  if (!refitSurface({ surface: panel.scene, stage: stage(), invalidate })) return;
  panel.autoRefitAt = Date.now();
  panel.autoRefitSignature = signature;
  panel.lastAutoRefitGesture = panel.lastGestureMs;
  panel.refitNote = autoRefitText({ trigger: decision.trigger, percent: refitFillPercent() });
  renderRefitNote();
  renderStatus();
}

// ── KİMLİK TESTİ (adım adım: duruş · çevir · mıknatıs X/Y/Z · kaydır X/Y · ısıt) ──
// Ölçüm `device/identityProbe`te, koşu (`live/identityRun`) ayrı; burada yalnız
// düğmeler bağlanır, durum/sonuç basılır ve zaman ilerletilir.

/** Tam adım listesi: ilk bağlamadaki kutudan (ölçü tablosu modülde kalır). */
function identityFullList() {
  if (Array.isArray(panel.identityFullSteps) && panel.identityFullSteps.length) {
    return panel.identityFullSteps;
  }
  const steps = Array.isArray(panel.identity?.steps) ? panel.identity.steps : [];
  if (steps.length) panel.identityFullSteps = steps.slice();
  return panel.identityFullSteps?.length ? panel.identityFullSteps : steps;
}

/** Seçili adım kimlikleri: duruş (ilk adım) her koşuda vardır. */
function identitySelectedIds() {
  const full = identityFullList();
  const all = full.map((s) => s?.id).filter(Boolean);
  if (!Array.isArray(panel.identitySelection) || !panel.identitySelection.length) return all;
  const first = full[0]?.id;
  const set = new Set(panel.identitySelection);
  if (first) set.add(first);
  return all.filter((id) => set.has(id));
}

/** Adım seçim kutularını diz/tazele: etiketler kutunun kendi listesinden gelir. */
function renderIdentityStepPicker(active) {
  const box = $("live-identity-steps");
  if (!box) return;
  const full = identityFullList();
  if (!full.length) return;
  const selected = new Set(identitySelectedIds());
  const kids = [...(box.children || [])];
  if (kids.length !== full.length) {
    box.innerHTML = "";
    for (const step of full) {
      const label = document.createElement("label");
      label.className = "live-identity-step";
      label.title = step.instruction || step.label || step.id;
      label.style.cssText = "display:inline-flex;align-items:center;gap:0.2rem;font-size:0.58rem;color:var(--muted);";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.step = step.id;
      input.checked = step.id === full[0]?.id ? true : selected.has(step.id);
      input.disabled = !!active || step.id === full[0]?.id;
      if (step.id === full[0]?.id) input.title = "Gürültü tabanı her koşuda ölçülür";
      input.addEventListener("change", (ev) => {
        const id = ev?.target?.dataset?.step;
        if (!id || id === identityFullList()[0]?.id) return;
        const next = new Set(identitySelectedIds());
        if (ev.target.checked) next.add(id);
        else next.delete(id);
        panel.identitySelection = [...next];
      });
      label.appendChild(input);
      const text = document.createElement("span");
      text.textContent = `${step.label || step.id} · ${step.seconds || 0}s`;
      label.appendChild(text);
      box.appendChild(label);
    }
    return;
  }
  for (const label of kids) {
    const input = label?.children?.[0];
    if (!input?.dataset?.step) continue;
    const first = input.dataset.step === full[0]?.id;
    input.checked = first ? true : selected.has(input.dataset.step);
    input.disabled = !!active || first;
  }
}

/** Kimlik testi kartını bas: durum + düğmeler + ölçülen sonuç. */
function renderIdentity() {
  const status = identityRunStatus(panel.identity, Date.now());
  panel.identityText = status.text;
  renderIdentityStepPicker(status.active);
  const statusEl = $("live-identity-status");
  if (statusEl) statusEl.textContent = status.text;
  const noteEl = $("live-identity-note");
  if (noteEl) noteEl.textContent = status.note || PROBE_LIMIT_NOTE;
  const startBtn = $("btn-live-identity-start");
  if (startBtn) {
    startBtn.disabled = status.active;
    startBtn.textContent = status.active ? "▶ Test sürüyor" : "▶ Testi başlat";
  }
  const skipBtn = $("btn-live-identity-skip");
  if (skipBtn) skipBtn.disabled = !status.active;
  const finishBtn = $("btn-live-identity-finish");
  if (finishBtn) finishBtn.disabled = !status.active;
  const cancelBtn = $("btn-live-identity-cancel");
  if (cancelBtn) cancelBtn.disabled = !status.active;

  // Sonuç: ölçülmediyse SEBEP, ölçüldüyse satırlar + eşleme adayı + not.
  const result = panel.identity?.result || null;
  const summaryEl = $("live-identity-summary");
  if (summaryEl) {
    summaryEl.textContent = result?.measured ? result.summaryText : "";
  }
  const resultEl = $("live-identity-result");
  if (resultEl) {
    const lines = !result
      ? []
      : result.measured
        ? [result.axisGateText, result.axisCalibrationText, ...result.tableLines, result.roleHintText, result.noteText]
        : [result.reason];
    // KONUM EŞLEMESİ: 1 m kaydırma pencerelerinden ölçülür (aynı koşum, ikinci
    // koşum istemez). Eşleme yazılmaz — yalnız ölçülen sütunlar ve ölçek söylenir.
    const positionLine = positionCalibrationText();
    if (positionLine) lines.push(positionLine);
    const text = lines.filter(Boolean).join("\n");
    resultEl.textContent = text;
    resultEl.hidden = text.length === 0;
  }
  // Kalibrasyon yazımı yalnız PENCERE varken anlamlı (boş dosya ölçüm sayılmaz).
  const exportBtn = $("btn-live-identity-export");
  if (exportBtn) exportBtn.disabled = !identityWindowsCount();
  // YAZILAN TAM YOL: diyalog yok, dosya sabit klasöre düştü — operatör yolu
  // buradan okur (kalibrasyon aracına aynen verilir).
  const pathEl = $("live-identity-export-path");
  if (pathEl) {
    const saved = panel.identityWindowsPath || "";
    pathEl.textContent = saved ? `yazıldı: ${saved}` : "";
    pathEl.hidden = !saved;
  }
}

/**
 * Konum eşlemesi satırı — koşu bittiğinde BİR kez ölçülür, sonuç satırına girer.
 *
 * Mesafe adım talimatındandır (`POSITION_SLIDE_DISTANCE_M` = 1 m); "1 m"
 * yazılı talimata uyulduğu varsayılır — ölçek bu yüzden operatörün uyduğu
 * mesafeye bağlıdır (`scripts/positionCalibration.mjs --distance` ile düzeltilir).
 */
function positionCalibrationText() {
  const run = panel.identity;
  if (!run?.done) return "";
  if (!panel.positionCalibration) {
    panel.positionCalibration = calibratePosition(
      { names: run.names, windows: run.windows },
      { distanceM: POSITION_SLIDE_DISTANCE_M },
    );
  }
  // Ölçüm çalışma zamanına bağlanır: kalibrasyon geçtiyse cihaz izi metre
  // olarak üretilir; geçmediyse eski ölçüm TEMİZLENİR (uydurma konum yok).
  const measuredContract = calibrationFromMeasurement(panel.positionCalibration);
  // KALİBRASYON KAYMASI: referans + artık. İlk kabul edilen ölçüm referans
  // olur (kayma hesaplanmaz); sonraki ölçüm eşiğe göre sabit/KAYMA der.
  const drift = auditCalibrationDrift({
    baseline: panel.calibrationBaseline,
    measured: measuredContract,
  });
  panel.calibrationDrift = drift;
  if (measuredContract && !panel.calibrationBaseline) {
    panel.calibrationBaseline = measuredContract;
  }
  setDevicePositionCalibration(panel.positionCalibration);
  const driftLine = calibrationDriftText(drift);
  return [panel.positionCalibration.reason || "", driftLine].filter(Boolean).join(" · ");
}

/** Testi başlat: SEÇİLİ adımlarla yeni koşu kurulur, pencereler boş başlar. */
/** Kanal #10 testi: aşamalı koşu (baz → mıknatıs); örnekler satır akışından toplanır. */
let _ch10 = null;

function setCh10Text(text) {
  const el = $("live-ch10-test-text");
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

function ch10FinishPhase() {
  if (!_ch10) return;
  if (_ch10.phase === 0) {
    _ch10.phase = 1;
    _ch10.phaseEnd = Date.now() + CHANNEL_10_STEPS[1].seconds * 1000;
    setCh10Text(`${CHANNEL_10_STEPS[1].instruction}\nKalan: ${CHANNEL_10_STEPS[1].seconds} s`);
    return;
  }
  const summary = summarizeChannel10(_ch10.baselineSamples, _ch10.magnetSamples);
  _ch10 = null;
  clearInterval(_ch10Timer);
  _ch10Timer = null;
  setCh10Text(`Test bitti.\n${channel10SummaryText(summary)}`);
}

let _ch10Timer = null;

function startChannel10Test() {
  if (_ch10) return;
  _ch10 = { phase: 0, phaseEnd: Date.now() + CHANNEL_10_STEPS[0].seconds * 1000, baselineSamples: [], magnetSamples: [] };
  setCh10Text(`${CHANNEL_10_STEPS[0].instruction}\nKalan: ${CHANNEL_10_STEPS[0].seconds} s`);
  _ch10Timer = setInterval(() => {
    if (!_ch10) return;
    const left = Math.max(0, Math.ceil((_ch10.phaseEnd - Date.now()) / 1000));
    if (left <= 0) ch10FinishPhase();
    else setCh10Text(`${CHANNEL_10_STEPS[_ch10.phase].instruction}\nKalan: ${left} s`);
  }, 250);
}

function cancelChannel10Test() {
  _ch10 = null;
  clearInterval(_ch10Timer);
  _ch10Timer = null;
  setCh10Text("Kanal 10 testi iptal edildi.");
}

/** Satır akışından #10 örneği topla (yalnızca testin açık olduğu fazda). */
function collectChannel10Sample(values) {
  if (!_ch10) return;
  const v = channel10Value(values);
  if (v === null) return;
  if (_ch10.phase === 0) _ch10.baselineSamples.push(v);
  else _ch10.magnetSamples.push(v);
}

function startIdentityTest() {
  panel.positionCalibration = null;
  // Yeni koşu: önceki koşunun yazılmış yolu gösterilmez.
  panel.identityWindowsPath = "";
  const full = identityFullList();
  const ids = identitySelectedIds();
  const chosen = full.filter((s) => ids.includes(s?.id));
  if (chosen.length < 2) {
    setStatus("Kimlik testi: duruş dışında en az bir uyaran adımı seçin — tek başına taban ölçülmez");
    return;
  }
  panel.identity = createIdentityRun({ steps: chosen });
  panel.identityFullSteps = full.slice();
  panel.identitySelection = chosen.map((s) => s.id);
  const step = startIdentityRun(panel.identity, Date.now());
  renderIdentity();
  // Adım sayısı/adı KOŞU modülünden gelir — panel adım tablosunu okumaz.
  setStatus(`Kimlik testi başladı — ${panel.identityText || step?.label || "adım 1"}`);
}

/** Açık adımı elle bitir (süre beklenmez); son adımdaysa ölçüm koşar. */
function skipIdentityTestStep() {
  const out = skipIdentityStep(panel.identity, Date.now());
  renderIdentity();
  if (out.finished) setStatus("Kimlik testi bitti — ölçüm aşağıda");
}

/** Testi elle bitir ve ölç. */
function finishIdentityTest() {
  panel.positionCalibration = null;
  const out = finishIdentityRun(panel.identity, Date.now());
  renderIdentity();
  if (out.finished) setStatus("Kimlik testi bitirildi — ölçüm aşağıda");
}

/** Testi iptal et: pencereler ATILIR (yarım pencere ölçülmez). */
function cancelIdentityTest() {
  panel.positionCalibration = null;
  panel.identityWindowsPath = "";
  cancelIdentityRun(panel.identity);
  renderIdentity();
  setStatus("Kimlik testi iptal edildi — pencere tutulmadı");
}

/** Koşuda dolu adım penceresi sayısı (yazım düğmesinin kapısı). */
function identityWindowsCount() {
  const steps = identityWindowsPayload(panel.identity)?.steps || {};
  return Object.keys(steps).length;
}

/**
 * Adım pencerelerini dosyaya yaz — eksen eşiği KALİBRASYONUNUN girdisi.
 *
 * Biçim tek yerde (`identityRun.identityWindowsPayload`) ve okuma tarafı
 * `scripts/axisCalibration.mjs`. Panel burada yalnız yazar.
 */
async function exportIdentityWindows() {
  const payload = identityWindowsPayload(panel.identity);
  const count = identityWindowsCount();
  if (!count) {
    setStatus("Kimlik testi: yazılacak adım penceresi yok — önce testi koş");
    return;
  }
  if (!isTauriRuntime()) {
    setStatus("Kimlik testi: pencere dosyası yalnız masaüstü uygulamasında yazılır");
    return;
  }
  try {
    // DİYALOG YOK: Rust sabit klasöre yazar, TAM yolu döner (panel basar).
    const path = await saveIdentityWindows(JSON.stringify(payload));
    panel.identityWindowsPath = path || "";
    renderIdentity();
    setStatus(path
      ? `Kimlik pencereleri yazıldı (${count} adım) — ${path}`
      : "Kimlik pencereleri yazılmadı — yol dönmedi");
  } catch (err) {
    panel.identityWindowsPath = "";
    renderIdentity();
    setStatus(`Kimlik pencereleri yazılamadı: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ── köprü: teşhis satırı · kayıt komutu ──
/**
 * PROB YÖNELİMİ — TEK türetme (musluk · köprü · çizim aynı sayıyı okur).
 *
 * DURUŞ: 12 kanal monitörünün ölçtüğü yerçekimi üçlüsü (#1–#3).
 * YÖN: monitörün #7/#8'inden KAPISIZ bir açı TÜRETİLMEZ — baş `headingIndicator`
 * (ivme + pusula, kanıt kapıları) çıktısıdır; kapı geçmediyse `null`.
 */
function probeOrientationNow(atMs = Date.now()) {
  const mon = panel.channelMonitor;
  const channelValue = (index) => {
    const value = mon.channels[index]?.value;
    return value === null || value === undefined ? null : value;
  };
  // DURUŞ TEK KAYNAKTAN: ölçülen yerçekimi üçlüsü (#1,#2,#3). Duruş tek bir
  // Euler açısına sıkıştırılmaz — eski `tilt.angleDeg` (= atan2(#3,#2)) X
  // eksenine veriliyordu; eğim yanlış eksende ve ters görünüyordu.
  const gravity = [channelValue(0), channelValue(1), channelValue(2)];
  const gravityMeasured = gravity.every((value) => value !== null && Number.isFinite(Number(value)));
  // CİHAZ YÖNÜ KAPIDAN: radar dilimi/iğnesi artık `#7/#8`in KAPISIZ
  // atan2'sinden sürülmez — baş `headingIndicator`den (ivme + pusula, kanıt
  // kapıları) gelir. Kapı geçmediyse `null`: radar tarama çizgisi çizilmez ve
  // hiçbir yerde "ölçülmüş cihaz yönü" diye bir açı görünmez.
  const facing = panel.scene?.facing || null;
  const headingOk = facing?.ok === true && Number.isFinite(Number(facing.deg));
  return {
    gravity: gravityMeasured ? gravity : null,
    // Kare kaydı için okunur eğim: yerçekiminin sonda ekseninden (cihaz z) sapması.
    pitchDeg: gravityMeasured
      ? Math.round((Math.atan2(Math.hypot(gravity[0], gravity[1]), gravity[2]) * 180) / Math.PI)
      : 0,
    headingDeg: headingOk ? Number(facing.deg) : null,
    magneticNorm: mon.vectors.magnetic?.norm ?? 0,
    // Tarama huzmesi SINIRI: bulunan en derin yapı (yoksa null → taban uzunluk).
    depthM: probeBeamDepthM(panel.analysis?.detections),
    // AKIŞ ZAMANI: duruş iki örnek arasındaki GERÇEK süreyle ilerler — 4 Hz
    // köprü ile 10 Hz cihaz yolu aynı görsel hızı verir (zamanlama ilişkisi).
    atMs: Number.isFinite(Number(atMs)) ? Number(atMs) : Date.now(),
  };
}

/** Sanal probu ve radar diskini verilen yönelimle boyar (sahne/kip yoksa susar). */
function paintProbe(orientation) {
  if (panel.sceneMode !== PROBE_VIEW_MODES.PROBE_RADAR || !state.scene) return;
  import("./liveScene.js").then(({ VIRTUAL_PROBE_NAME, RADAR_DISK_NAME }) => {
    import("./probeRadarView.js").then(({ updateVirtualProbe, updateRadarSweep }) => {
      if (!state.scene) return;
      const group = state.scene.getObjectByName("liveScene");
      if (!group) return;
      const probe = group.getObjectByName(VIRTUAL_PROBE_NAME);
      if (probe) updateVirtualProbe(probe, orientation);
      const radar = group.getObjectByName(RADAR_DISK_NAME);
      if (radar) updateRadarSweep(radar, orientation);
      invalidate();
    });
  });
}

/**
 * TABLET: köprüden gelen TEŞHİS SATIRI masaüstünün musluğuyla AYNI yolu koşar
 * (12 kanal monitörü + prob yönelimi). Satır bayat ise okuyucu `null` döndüğü
 * için buraya hiç gelmez — donmuş prob "canlı" gösterilmez.
 */
function applyRelayRow(values, atMs) {
  if (!Array.isArray(values) || values.length === 0) return;
  panel.lastRawParsed = values.slice();
  feedDevicePosition(values);
  updateChannelMonitor(panel.channelMonitor, values, atMs);
  panel.sensorHeight.push(values);
  renderRawFrame();
  renderChannelMonitors();
  // Köprü satırının KENDİ zaman damgası: animasyon köprünün temposuna bağlanır.
  paintProbe(probeOrientationNow(atMs));
}

/**
 * RADAR sekmesi için satır tazeleme: canlı tur (`tickLivePanel`) yalnız CANLI 3D
 * sekmesinde koşar (kamera/kadraj oraya aittir); radar kartındaki 12 kanal
 * monitörü yine de köprüden beslenir. Yalnız SATIR uygulanır — çizim/kadraj yok.
 * Masaüstünde satırlar zaten akış aboneliğinden gelir; bu yol tarayıcı içindir.
 */
export function refreshRelayRowsNow() {
  if (isTauriRuntime()) return;
  applyRelayRows();
}

/** Tablet turu: köprü satırını YENİ olduğunda uygular, kayıt künyesini basar. */
function applyRelayRows() {
  const snapshot = _relayReader?.state?.snapshot || null;
  const row = _relayReader?.row?.() || null;
  // HIZLI KANIT (baş sıçraması): halka yeniden dolarken köprü TUR BAŞINA
  // yoklanır — 800 ms'lik olağan aralık hızlı kanıtı 3 katına uzatıyordu.
  // (Hızlı kanıt yoklaması `startHeadingBurst` zamanlayıcısında — tur beklemez.)
  // OKUYUCU SESSİZLEŞTİYSE SÜRÜKLE: yoklama zinciri bir kez koparsa (ağ hatası,
  // arka plan kısıtlaması) 12 kanal monitörü ve cihaz yönü TABLETTE hiç
  // tazelenmiyordu — bayat anlık görüntü kalıcı oluyordu (ölçüldü: köprü 395 ms
  // tazeyken panel "son ölçüm 1 dk önce" diyordu). Yalnız satır yokken ve
  // saniyede bir kez yoklanır; kendi yoklama aralığı (RELAY_POLL_MS) bozulmaz.
  if (!row && _relayReader?.poll) {
    const now = Date.now();
    if (!(now - (Number(panel.relayRepollAt) || 0) < 1000)) {
      panel.relayRepollAt = now;
      void _relayReader.poll();
    }
  }
  if (Array.isArray(row)) {
    const at = Number(snapshot?.at) || 0;
    if (at !== panel.relayRowAt) {
      panel.relayRowAt = at;
      applyRelayRow(row, at || Date.now());
    }
  }
  renderRelayRecord();
}

/** Köprü kayıt künyesi değiştiyse satırı tazeler (her turda DOM yazılmaz). */
function renderRelayRecord() {
  const record = _relayReader?.record?.() || null;
  const key = record ? `${record.active}|${record.text}` : "yok";
  if (key === panel.relayRecordKey) return;
  panel.relayRecordKey = key;
  renderRecord();
}

/** Komut sonucu cümlesi — kayıt satırının notuna ve duruma yazılır. */
function setRecordCommandNote(text) {
  const noteEl = $("live-record-note");
  if (noteEl) noteEl.textContent = text;
  setStatus(text);
}

/**
 * MASAÜSTÜ: tabletin bıraktığı kayıt komutlarını tüketen yoklayıcı.
 *
 * Tekilliği burada: panel bir kez bağlanır, ikinci bir zamanlayıcı açılmaz.
 * Köprü kapalıysa komut gelmez (tablet "gönderilemedi" yazar) — sessiz yutma yok.
 */
let _relayCommands = null;
function startRelayCommands() {
  if (_relayCommands) return _relayCommands;
  _relayCommands = createRelayCommandPoller({
    url: relayCommandsUrl(),
    onCommand: (action) => {
      if (action === "record.start") void startRecording();
      else if (action === "record.stop") void stopRecording();
    },
  });
  _relayCommands.start();
  return _relayCommands;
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
/**
 * Yaklaşma ölçümünün BİR turu — üretimde `startProximityLoop` bunu setInterval
 * ile çağırır; test/otomasyon da aynı fonksiyonu çağırır (ikinci bir hesap yolu
 * yazmaz). Ses yalnız kutu açıkken çıkar, ölçüm her zaman güncellenir.
 */
export function tickLiveProximity() {
  proximityStep();
}

export function tickLivePanel() {
  // Radar sekmesi de ölçüm turu koşar: 3B harita, boşluk/metal işaretleri ve
  // monitör satırları aynı analizden beslenir. Kamera dokunulmaz (`autoRefitAfterDraw`).
  if (!liveTabActive() && !radarTabActive()) {
    // Sekme kapalıyken odak ölçeği çizilmez: HUD başka bir yüzeyin (görüntü /
    // hibrit) olabilir — canlı seçimin bandı oraya taşınmaz.
    clearStageDepthFocus();
    return;
  }
  // Köprü yaşı her turda tazelenir: yeni nokta gelmese de "veri eski" hükmü
  // saniye saniye ilerler (bant yalnız metin değişince DOM'a yazar).
  renderRelayBand();
  panel.relayPairing?.sync?.();
  if (!liveTabActive()) {
    // Radar sekmesi: canlı sekmeden kalan kadraj uçuşu kamera taşımaya devam
    // etmesin (ölçülen radar açısı [22,16,24] korunur).
    cancelFramingGlide(panel.scene);
  }
  // Bağlantı/kayıt yoklaması YOK: ikisi de oturum olaylarıyla tazelenir.
  const liveArea = liveStepFrame();
  // TEŞHİS (geçici): konum izinin nokta sayısı ve çerçeve ölçüsü her turda
  // izlenir, yalnız değişince basılır. Çerçeve kuralına dokunulmaz.
  const trackPts = panel.magneticPosition?.points?.length ?? 0;
  const diagKey = `${trackPts}|${liveArea.source}|${liveArea.frame?.widthM}|${liveArea.frame?.lengthM}`;
  if (diagKey !== panel.frameDiagKey) {
    panel.frameDiagKey = diagKey;
    console.info(`[live-frame] iz=${trackPts} kaynak=${liveArea.source} en=${liveArea.frame?.widthM} boy=${liveArea.frame?.lengthM}`);
  }
  // Tur ölçeri: yakalama (runLiveTurn) ve analiz/render aynı turu paylaşır.
  const timing = createLatencyMeter();
  panel.latencyBudget = timing;
  // CİHAZ YÖNÜ TEK OKUMA: anahtar ve çizim aynı baş nesnesini kullanır.
  const facingNow = freshDeviceHeading();
  const turn = runLiveTurn({
    feed: panel.live,
    timing,
    readPoints: panel.readPoints,
    // ÇEKİM KİPİNİN alanı 3B/2B/radar için AYNIdır: sabit → girilen alan,
    // hareketli → en uzak nokta, hedef → hedefe kadar. Yalnız varsayılan alan
    // verilmez (o zaman çerçeve ölçülen nokta sınırından kurulur).
    frame: liveArea.source === "fallback" ? null : liveArea.frame,
    // Sabit çekimin alanı ÖLÇÜM DEĞİL operatör girdisidir: çerçeve satırı
    // "cihazdan" demesin (kaynak `captureMode`tan gelir, panel uydurmaz).
    frameSource: liveArea.source === "declared" ? "declared" : "measured",
    mode: recordingMode(panel.recording),
    // Sahne DIŞARIDAN kaldırılmış olabilir (sekmeden çıkışta rail
    // `clearLiveScene` çağırır): o hâlde nokta sayısı değişmese de yeniden kurulur.
    sceneMissing: !liveSceneGroup(state.scene),
    // Cihazdan veri YOKKEN yüklü kaydın yüzeyi korunur (oynatma bitince ilk boş
    // tur sahneyi temizliyordu); temizleme operatörün 🔄 düğmesindedir.
    held: panel.recording
      ? { points: panel.recording.points, plan: panel.recording.plan }
      : null,
    // NOKTA VERİSİ AYNI KALSA DA BAŞ DEĞİŞİNCE ÇİZ: aksi hâlde cihaz yerinde
    // dönerken iğne/rozet eski açıda donuyordu (`headingDrawKey`).
    drawKey: headingDrawKey(facingNow),
    facing: facingNow,
    surface: { reflow: () => reflowSurface(panel.scene), draw },
    render: renderStatus,
  });
  if (turn.error) console.warn("[live] cihaz noktaları okunamadı:", turn.error);
  // Çizilen alanın anahtarı YALNIZ gerçekten çizilen turda yazılır: tur
  // "unchanged" ise kare eski alandadır, anahtar tazelenirse alan değişimi
  // (`refreshShotFrameNow`) görülmezdi.
  if (turn.drawn) panel.shotFrameKey = shotFrameKeyOf(liveArea);
  // Akış alanları ilk kez göründüğünde seçiciler de kurulur (aynı anahtar
  // sayesinde değişmeyen içerik yeniden basılmaz).
  renderChannelSelect();
  if (liveTabActive()) renderScanCard();
  // YÖNLENDİRME her turda tazelenir: operatör yürürken menzil değişir —
  // "ısınıyorsun / soğuyorsun" 2,5 s'lik analiz turunu beklemez. Karar
  // `autoSurveyPlan.rangeTrend`te (eşik: bir ölçülen hücre).
  if (liveTabActive()) syncTargetGuidance();
  // KİLİT ALANI DEĞİŞTİRDİYSE ÇİZİM BEKLEMEZ: hedef çekiminde alan kilide
  // bağlıdır; kilit kurulunca/bırakılınca kare aynı turda yeniden kurulur ve
  // not aynı anda yazılır (yeni satır gelmesi beklenmez).
  refreshShotFrameNow();
  // TABLET: teşhis satırı ve kayıt künyesi KÖPRÜDEN gelir — masaüstünün çözdüğü
  // satır aynen uygulanır (12 kanal monitörü + prob yönelimi döner).
  if (!isTauriRuntime()) applyRelayRows();
  // CANLI 3D başladı: oturum kaydı kendiliğinden açılır (bir kez).
  // Oturum kaydı yalnız CANLI 3D'de kendiliğinden açılır; radar sekmesindeki
  // ölçüm turu kayıt başlatmaz (aynı veri, farklı yüzey).
  if (turn.drawn && liveTabActive()) maybeAutoRecord();
  // CANLI 3D YÜZEYİ HUD'u AÇAR: saha rozeti (kilit/yön) yalnız canlı sahne
  // yüzeyinde anlamlıdır. Önceden HUD yalnız GÖRÜNTÜ sekmesinde geri
  // kuruluyordu — canlı 3D'de rozet hiç görünmüyordu (0.4.785'te gerçek
  // tarayıcıda ölçüldü: 3 321 nokta, 11 satır, HUD gizli). Yüzey yoksa
  // `syncStageHudFromSurface(null)` HUD'ü kapatır (ikinci bir kural yok).
  if (turn.drawn && liveTabActive()) syncStageHudFromSurface(panel.scene);
  // Sahne dışarıdan kaldırılmışsa (sekmeden çıkış) yüzey yeniden kuruldu:
  // analiz elde duruyorsa gövdeleri de geri konur — liste ile sahne ayrışmaz.
  if (turn.drawn && panel.analysis && state.scene && !liveStructuresGroup(state.scene)) {
    drawStructures();
    // Sekme dönüşü: gövdeler geri kondu — kadraj dışına taşıyorsa tazelenir
    // (aynı sözleşme; otomatik pozdaysa).
    refitIfContentChanged({ surface: panel.scene, stage: stage(), invalidate });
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
  // Sağ panel 3B kartı: ilk turda kurulur, sonra kip/ölçülen açı satırı tazelenir.
  renderMini();
  // DTA durum yayını (en çok 2,5 s'de bir; panel açıkken).
  maybePublishLiveState();
  // KİMLİK TESTİ — ELLE ADIM (operatör kararı, 2026-10-30): süre dolunca adım
  // KENDİLİĞİNDEN ilerlemez; test yalnız "⏭ Adımı bitir" / "⏹ Bitir ve ölç"
  // ile ilerler. Adım saniyeleri YÖNERGEDİR (durum satırı geçen/hedef süreyi ve
  // biriken satırı basar), kapı değildir — fiziksel uyaran bitmeden test
  // kapanmasın diye otomatik geçiş YOK. Satırlar musluktan geliyor; burada
  // yalnız durum basılır.
  if (panel.identity.active) {
    renderIdentity();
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
  saveLabel,
  readLabels,
  readLabelSummary,
  createMiniView,
  subscribeRows,
  readRangeUnit,
  readDeviceTrack,
  readAnalysisCost,
  // YAZMA SEAMI (başsız test): verilmezse üretim `saveFileDialog`'u kullanılır.
  writeFile,
} = {}) {
  if (_bound) return;
  const panelEl = $("live-panel");
  if (!panelEl) return;
  _bound = true;
  // Seçim çerçevesi her ÇİZİLEN karede gövdeye oturur (kamera uçuşu/örbit
  // sırasında da doğru kalır); DOM yalnız gövde sayısı değişince kurulur.
  onPreRender(paintSelectionFrames);
  // Saha: kayıt düğmeleri sabit eylem çubuğunda (masaüstünde panelde kalır).
  mountFieldRecordControls();
  // Kart durumları (açık/kapalı + son durum) oturumlar arası kalır.
  bindLiveFoldMemory();
  // AD DEĞİŞİMİ tek olayla duyurulur (deste kendi bağını kurar): panel
  // düğüm dinleyicisi eklemez, yalnız listeyi/özeti tazeler.
  globalThis.document?.addEventListener?.("recording-deck:renamed", () => {
    void refreshLibrary();
    renderStatus();
  });
  // Tam ekran düğmesi yalnız saha/tablet kipinde görünür (masaüstünde hidden).
  bindStageFullscreen();
  // Saha tabletinde ekran uyanık tutulur; tam ekran/yatay düğmeleri bağlanır.
  if (fieldModeOn() && !panel.tabletDisplay) {
    panel.tabletDisplay = bindTabletDisplay({ doc: globalThis.document });
  }
  if (typeof writeFile === "function") panel.writeFile = writeFile;
  if (typeof readPoints === "function") panel.readPoints = readPoints;
  // TARAYICI (tablet): cihaz yok, köprü var — noktalar `relayClient`ten okunur.
  // Açık bir okuyucu verilmişse (başsız test) o kazanır.
  else if (!isTauriRuntime()) {
    // Okuyucu PANEL AÇILIRKEN kurulur (ilk tick'i beklemez): ilk yoklama isteği
    // hemen gider, cevabı geldiği an çizilir.
    const reader = relayReaderNow();
    panel.readPoints = () => reader.readPoints();
    // Saha tabletinde köprü 401 verirse PIN/QR kapısı açılır. Masaüstünde
    // okuyucu yok; tarayıcı masaüstü önizlemesinde ise saha kapısı gösterilmez.
    if (fieldModeOn() && !panel.relayPairing) {
      panel.relayPairing = bindRelayPairing({
        reader,
        onPaired: () => {
          renderRecord();
          renderStatus();
          void tickLivePanel();
        },
      });
    }
  }
  // Nokta kanalının BİRİM kanıtı (varsa): `probeRangeUnit` bu kanalı okur.
  if (typeof readRangeUnit === "function") panel.readRangeUnit = readRangeUnit;
  // ÖLÇÜLMÜŞ CİHAZ İZİ okuyucusu (test/ikinci akış): verilirse panel onu okur.
  if (typeof readDeviceTrack === "function") panel.readDeviceTrack = readDeviceTrack;
  // DUYARLI ANALİZ BÜTÇESİ (test): maliyet okuyucusu verilirse panel onu
  // okur; üretimde maliyet tur ölçerinden gelir (ikinci bir hesap yazılmaz).
  if (typeof readAnalysisCost === "function") panel.readAnalysisCost = readAnalysisCost;
  // KALİBRASYON: dosya varsa okunur (`shared/positionCalibration.json`); yoksa
  // durum "kalibrasyon yok" kalır — çökme/istisna yok.
  if (isTauriRuntime()) {
    void refreshPositionCalibration().then((state) => {
      // YÜKLENEN kalibrasyon referanstır; oturum içi ölçüm varsa o KORUNUR.
      if (!panel.calibrationBaseline && state?.ok === true && state.calibration) {
        panel.calibrationBaseline = state.calibration;
      }
    });
  }
  // MASAÜSTÜ: cihaz noktaları köprüye basılır → tablet aynı haritayı görür ve
  // tabletin kayıt komutları burada (geri döngüden) tüketilir.
  if (isTauriRuntime()) {
    relayPublisherNow();
    aethonPublisherNow();
    startRelayCommands();
  }
  if (typeof readRecording === "function") panel.readRecording = readRecording;
  if (typeof readLibrary === "function") panel.readLibrary = readLibrary;
  if (typeof openFolder === "function") panel.openFolder = openFolder;
  if (typeof readSavedRoles === "function") panel.readSavedRoles = readSavedRoles;
  if (typeof readSavedProfiles === "function") panel.readSavedProfiles = readSavedProfiles;
  if (typeof saveLabel === "function") panel.saveLabel = saveLabel;
  if (typeof readLabels === "function") panel.readLabels = readLabels;
  if (typeof readLabelSummary === "function") panel.readLabelSummary = readLabelSummary;
  // Sağ panel 3B görünümü: başsız test kendi kurucusunu verir (GL bağlamı yok).
  if (typeof createMiniView === "function") panel.createMiniView = createMiniView;
  // Tur hızı tercihi OTURUMLAR ARASI taşınır: kayıt yoksa/bozuksa varsayılan
  // tur (kırpma `clampTurnSeconds`te — burada ikinci eşik yok).
  panel.miniTurnSec = clampTurnSeconds(readUiMemory().liveMiniTurnSeconds ?? MINI_DEFAULT_TURN_SEC);
  // Mini görünüm KİPİ de oturumlar arası taşınır: sözlük `liveMiniView.MINI_MODES`ta,
  // tanınmayan kayıt varsayılan kipe düşer (`miniMode`) — burada ikinci kip yazma.
  panel.miniMode = miniMode(readUiMemory().liveMiniMode);
  // TEK 3B EKRAN tercihi: kayıt yok/bozuksa kart GÖRÜNÜR kalır (varsayılan).
  // VARSAYILAN TEK 3B EKRAN (0.4.548): kayıt yok/bozuk → kart gizli. Yalnız
  // gerçek `false` (operatör kartı geri getirdi) kartı görünür yapar.
  panel.miniMerged = readUiMemory().liveMiniMerged !== false;
  applyMiniMerged(panel.miniMerged, { persist: false });
  // Eş zamanlı analiz ARALIĞI tercihi de oturumlar arası taşınır: kayıt
  // yok/bozuksa varsayılan (2,5 s) — seçenek listesi `AUTO_ANALYZE_INTERVAL_CHOICES`ta.
      {
    const intervalEl = $("live-auto-interval");
    if (intervalEl) {
      intervalEl.value = String(normaliseAutoAnalyzeInterval(readUiMemory().liveAutoInterval));
    }
  }
  // Birleştirme sınıfları: kayıt yoksa hepsi AÇIK (bugünkü davranış).
  paintMergeToggles(mergeClassesNow());
  // Obje ÇİZİM SIRASI tercihi: VARSAYILAN AÇIK (büyük → orta → küçük);
  // operatör radyodan kapatınca eski güç sırasına döner.
  applySizeOrder(readUiMemory().liveSizeOrder, { persist: false });
  // Yerleşim TEŞHİS satırı tercihi: VARSAYILAN AÇIK — operatör kapatmadıkça görünür.
  panel.placementNote = readUiMemory().livePlacementNote !== false;
  // ÇEKİM KİPİ tercihi: kayıt yok/bozuksa SABİT (cihaz sabit, sensör taranıyor).
  // Girilen tarama alanı YALNIZ operatörün yazdığı sayıdır (`liveShotArea`);
  // yoksa alan girilmemiş sayılır (varsayılan çerçeve çizilir, metin söyler).
  panel.shotMode = normaliseShotMode(readUiMemory().liveShotMode);
  panel.shotArea = shotAreaFrame(readUiMemory().liveShotArea);
  panel.shotNoteText = "";
  renderShotMode();
  // 🎯 OTOMATİK KADRAJ tercihi: VARSAYILAN AÇIK — yalnız gerçek `false` kapatır.
  panel.autoRefit = readUiMemory().liveAutoRefit !== false;
  {
    const box = $("live-auto-refit");
    if (box) box.checked = panel.autoRefit;
  }
  // Satır başlangıçta BOŞ ve gizli (tetiklenmeden "kuruldu" yazılmaz; panel
  // oturumu yeniden bağlanınca önceki oturumun satırı taşınmaz).
  panel.refitNote = "";
  renderRefitNote();
  // DÖNÜŞ BANT AYARI: operatörün kaydettiği sınırlar (yok/bozuk → varsayılan).
  panel.guidanceBands = normaliseGuidanceBands(readUiMemory().guidanceBands);
  panel.guidanceHits = Object.fromEntries(GUIDANCE_BAND_KEYS.map((key) => [key, 0]));
  panel.guidanceLast = null;
  // Ölçüm halkası (sahada biriken açı örnekleri) — kalıcı, sınırlı.
  panel.guidanceSamples = normaliseGuidanceSamples(readUiMemory().guidanceSamples);
  panel.guidancePersistedCount = panel.guidanceSamples.length;
  bindGuidanceTune();
  renderGuidanceTune();
  bindProximitySound();
  {
    const toggle = $("live-placement-note-toggle");
    if (toggle) toggle.checked = panel.placementNote;
  }
  if (!panel.identityFullSteps?.length && Array.isArray(panel.identity?.steps)) {
    panel.identityFullSteps = panel.identity.steps.slice();
  }
  document.body.dataset.liveBound = "1";

  // KANAL SEÇİMİ: seçiciler her profilde yeniden basıldığı için DELEGASYON;
  // yazma tek yoldan (`panel.saveChannelRoles` → `deviceLink`).
  $("live-channel-rows")?.addEventListener("change", (event) => {
    const select = event?.target;
    const role = select?.dataset?.liveRole || select?.getAttribute?.(LIVE_CHANNEL_ATTR);
    if (!role) return;
    const saver = panel.saveChannelRoles;
    if (typeof saver !== "function") return;
    let current = {};
    try {
      current = panel.readChannelMap?.()?.roles || {};
    } catch (e) {
      current = {};
    }
    const next = nextRoles(current, role, select.value);
    _channelKey = ""; // yazımdan sonra seçiciler tazelenir
    void Promise.resolve(saver(next)).then(() => {
      renderChannelSelect();
      renderStatus();
    });
  });
  $("btn-live-record-start")?.addEventListener("click", () => void startRecording());
  $("btn-live-ref-mark")?.addEventListener("click", () => void markKnownHeading());
  // ELLE CİHAZ YÖNÜ (doğrulama): kayıt açık olsun olmasın, veri taze/bayat
  // olsun olmasın girilen açı sahneye uygulanır; "Ölçüme dön" bırakır.
  $("btn-live-ref-manual")?.addEventListener("click", () => {
    const parsed = parseHeadingReference($("live-ref-heading")?.value ?? "");
    if (!parsed.ok) {
      const noteEl = $("live-ref-manual-note");
      if (noteEl) noteEl.textContent = parsed.reason;
      return;
    }
    setManualDeviceHeading(parsed.deg);
  });
  $("btn-live-ref-clear")?.addEventListener("click", () => setManualDeviceHeading(null));
  // ANA YÖN SEÇİCİ: seçim derece kutusunu doldurur; yazılan derece tam bir ana
  // yöne (0/90/180/270) denk gelirse seçici ona döner, ara açıda boşalır.
  $("live-ref-dir")?.addEventListener("change", () => {
    const key = $("live-ref-dir")?.value ?? "";
    const cardinal = HEADING_CARDINALS.find((item) => item.key === key);
    const input = $("live-ref-heading");
    // "yön seç"e dönüş seçimi kaldırır: eski derece kutuda kalmaz.
    if (input) input.value = cardinal ? String(cardinal.deg) : "";
  });
  $("live-ref-heading")?.addEventListener("input", () => {
    const select = $("live-ref-dir");
    if (!select) return;
    const parsed = parseHeadingReference($("live-ref-heading")?.value ?? "");
    select.value = (parsed.ok ? headingCardinalFor(parsed.deg)?.key : null) ?? "";
  });
  $("btn-live-record-stop")?.addEventListener("click", () => void stopRecording());
  $("btn-live-label-save")?.addEventListener("click", () => void saveRecordLabel());
  $("btn-live-record-folder")?.addEventListener("click", () => void openRecordFolder());
  $("btn-live-replay-last")?.addEventListener("click", () => {
    const target = replayTarget();
    if (!target.path) {
      const noteEl = $("live-replay-note");
      if (noteEl) noteEl.textContent = target.reason;
      return;
    }
    // Boş kayıt atlandıysa SESSİZ geçilmez: hangi kaydın yüklendiği yazılır.
    if (target.reason) {
      const noteEl = $("live-replay-note");
      if (noteEl) noteEl.textContent = target.reason;
    }
    void loadLiveRecording(target.path);
  });
  $("btn-live-export-hybrid")?.addEventListener("click", () => void exportAcquisitionForHybrid());
  // YAKALANAN OBJELER: iki ayrı dosya (CSV tablo · JSON künye); kapı planda.
  $("btn-live-capture-csv")?.addEventListener("click", () => void exportCapturedObjects("csv"));
  $("btn-live-capture-json")?.addEventListener("click", () => void exportCapturedObjects("json"));
  $("btn-live-replay-recent")?.addEventListener("click", () => {
    const path = String($("live-record-recent")?.value || "").trim();
    if (path) void loadLiveRecording(path);
  });
  $("btn-live-replay-pick")?.addEventListener("click", () => {
    void (async () => {
      try {
        // TARAYICI: Rust dosya seçicisi yok — aynı düğme tarayıcı dosya
        // girişini açar ve dosyayı `loadLiveRecording`e doğrudan verir.
        if (!isTauriRuntime()) {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".bin,.json,.txt,.csv,application/octet-stream";
          input.addEventListener("change", () => {
            void (async () => {
              const file = input.files?.[0];
              if (!file) return;
              try {
                const bytes = new Uint8Array(await file.arrayBuffer());
                let binary = "";
                const CHUNK = 0x8000;
                for (let i = 0; i < bytes.length; i += CHUNK) {
                  binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
                }
                await loadLiveRecording(file.name, {
                  file: {
                    fileName: file.name,
                    base64: btoa(binary),
                    bytes: bytes.length,
                    totalBytes: bytes.length,
                    truncated: false,
                  },
                });
              } catch (e) {
                const noteEl = $("live-replay-note");
                if (noteEl) {
                  noteEl.textContent = `Kayıt yüklenemedi: ${e instanceof Error ? e.message : String(e)}`;
                }
              }
            })();
          });
          input.click();
          return;
        }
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
  $("btn-live-scan-mark")?.addEventListener("click", () => markScanCorner());
  $("btn-live-scan-reset")?.addEventListener("click", () => {
    panel.scanSurvey = createSurvey();
    renderScanCard();
  });
  $("btn-live-replay-start")?.addEventListener("click", () => startReplay());
  $("btn-live-replay-stop")?.addEventListener("click", () => stopReplay());
  // ÇEKİM KİPİ: sabit · hareketli · hedef — alan kuralı `captureMode`ta.
  for (const mode of SHOT_MODE_LIST) {
    $(`btn-live-shot-${mode.id}`)?.addEventListener("click", () => applyShotMode(mode.id));
  }
  $("live-shot-width")?.addEventListener("change", () => applyShotArea());
  $("live-shot-length")?.addEventListener("change", () => applyShotArea());
  $("btn-live-clear")?.addEventListener("click", () => clearScene());
  $("btn-live-refit")?.addEventListener("click", () => refitScene());
  // 🎯 OTOMATİK KADRAJ anahtarı: yazma tek yoldan (`uiMemory.liveAutoRefit`).
  // Açılınca MEVCUT içerik hemen kadrajlanır (operatör bir sonraki turu beklemez).
  $("live-auto-refit")?.addEventListener("change", (event) => {
    panel.autoRefit = event?.target?.checked !== false;
    rememberLiveAutoRefit(panel.autoRefit);
    if (!panel.autoRefit) return;
    if (!refitSurface({ surface: panel.scene, stage: stage(), invalidate })) return;
    panel.autoRefitAt = Date.now();
    panel.autoRefitSignature = contentSignature(panel.scene?.frame, panel.scene?.points?.length);
    panel.lastAutoRefitGesture = panel.lastGestureMs;
    panel.refitNote = autoRefitText({ trigger: "gesture", percent: refitFillPercent() });
    renderRefitNote();
    renderStatus();
  });
  $("btn-live-analyze")?.addEventListener("click", () => runLiveAnalysis());
  // GÖRÜNÜR SATIR SINIRI: gizlenen tespitlere erişim (tümünü göster / ilk N).
  // Yalnız gösterim ve sıra yeniden kurulur; analiz yeniden KOŞMAZ.
  $("btn-live-show-all")?.addEventListener("click", () => {
    panel.showAllRows = panel.showAllRows !== true;
    panel.visibleRowsCache = null;
    rebuildLiveRows();
    renderAnalysis();
  });
  // 🧠 DTA'ya özet: cihazdan gelen CANLI 3D verisi yapılandırılmış bağlam olarak.
  $("btn-live-dta")?.addEventListener("click", () => void sendLiveBriefToDta());
  $("btn-live-report")?.addEventListener("click", () => void requestLiveSurveyReport());
  // Saha etiketi: seçili boşluğun doğrulanması (yazma Rust'ta).
  $("btn-live-verdict-confirmed")?.addEventListener("click", () => void markSelectedVoid(FIELD_VERDICT_CONFIRMED));
  $("btn-live-verdict-rejected")?.addEventListener("click", () => void markSelectedVoid(FIELD_VERDICT_REJECTED));

  // ── Elle boşluk çizimi (CANLI 3D) ──
  // Geometri/işaret deposu/ret kararı `liveVoidDraw`te; panel yalnız bağlar ve
  // basar. Kamera yörüngesi çizim sırasında kilitlenir (modül yapar).
  // ── 3B'de gövdeye tıklayarak seçim (listenin kendisi) ──
  // Tıklama → satır `liveBodyPick`te; seçim mevcut tek girişten geçer
  // (`activateRowAt` → `applySelection`) — tuval ikinci bir seçim kuralı yazmaz.
  // CANLI sekmede GENEL yapı seçimi (viewer/pick.js) susar: tuvalin imleci ve
  // tıklaması tek hatta ait olsun (iki hat aynı `style.cursor`a yazmıyor).
  setStructurePickGate(() => !liveTabActive());
  bindLiveBodyPick({
    viewer: $("viewer"),
    stage,
    group: () => (state.scene ? liveStructuresGroup(state.scene) : null),
    // ÇAKIŞMA: boşluk çizim modu kalemindir, ölçüm aracı nokta alır.
    isEnabled: () => liveTabActive() && !isLiveVoidMode() && !isMeasuring(),
    // İmleç yalnız listede GÖRÜNEN gövde için işaretçi olur (aynı süzgeç).
    isSelectable: (body) => bodyRowPositionFor(body) !== null,
    // Kimlik çipi: satırın listedeki ADI (uydurma kimlik yok — satır metni).
    hoverLabel: (body) => {
      const position = bodyRowPositionFor(body);
      if (position === null) return "";
      return objectCardTitle(visibleAnalysisRows()[position], position + 1);
    },
    // Hover vurgusu sahnenin işi (`liveScene`); `null` hover'ı kaldırır.
    onHover: (body) => hoverLiveStructure(state.scene, body),
    onPick: ({ body, ...modifier }) => selectRowForBody(body, modifier),
  });
  bindLiveVoidDraw({
    viewer: $("viewer"),
    stage,
    getFrame: () => panel.scene?.frame || null,
    invalidate,
    onChange: (info) => {
      if (info?.refused === "frame") {
        panel.voidNote = "Çizim için önce canlı yüzey çizilmeli (veri/kayıt) — boş sahaya işaret konmaz.";
      } else if (info?.refused === "outside") {
        panel.voidNote = "Tıklanan yer ölçüm çerçevesinin dışında — işaret konmadı.";
      } else if (info?.refused === "cap") {
        panel.voidNote = `İşaret sınırı (${LIVE_VOID_MAX_MARKS}) doldu — yeni vuruş eklenmedi.`;
      } else {
        panel.voidNote = "";
      }
      renderVoidDraw();
    },
  });
  $("btn-live-void-mode")?.addEventListener("click", () => {
    if (!isLiveVoidMode() && !panel.scene?.frame) {
      panel.voidNote = "Çizim için önce canlı yüzey çizilmeli (veri/kayıt).";
      renderVoidDraw();
      return;
    }
    panel.voidNote = "";
    setLiveVoidMode(!isLiveVoidMode());
    renderVoidDraw();
  });
  $("live-void-depth")?.addEventListener("input", (e) => {
    setLiveVoidDepth(e?.target?.value);
    panel.voidNote = "";
    renderVoidDraw();
  });
  $("live-void-radius")?.addEventListener("input", (e) => {
    setLiveVoidRadius(e?.target?.value);
    panel.voidNote = "";
    renderVoidDraw();
  });
  $("btn-live-void-undo")?.addEventListener("click", () => {
    undoLiveVoidStroke();
    renderVoidDraw();
    invalidate();
  });
  $("btn-live-void-clear")?.addEventListener("click", () => {
    clearLiveVoidMarks();
    renderVoidDraw();
    invalidate();
  });
  // Sekmeden çıkarken sahne kaldırılır (`liveScene.clearLiveScene`): çizim modu
  // ve yörünge kilidi asılı kalmamalı.
  document.addEventListener("votex:live-scene-cleared", () => {
    setLiveVoidMode(false);
    panel.voidNote = "";
    paintSelectionFrames();
    renderVoidDraw();
  });
  // Esc çizim modunu kapatır (yörünge yeniden açılır).
  document.addEventListener("keydown", (ev) => {
    if (ev?.key !== "Escape" || !isLiveVoidMode()) return;
    setLiveVoidMode(false);
    renderVoidDraw();
  });
  renderVoidDraw();
  // Kamera açısı ön ayarları: yükseliş ön ayardan, AZİMUT kameranın kendi
  // yatay yönünden (harita kendiliğinden dönmez).
  for (const angle of LIVE_VIEW_ANGLES) {
    $(`btn-live-angle-${angle.id}`)?.addEventListener("click", () => applyViewAngle(angle.id));
  }
  // Sağ panel 3B kartı: yan görünüm ↔ dönen kamera (karar `liveMiniView`te).
  $("btn-live-mini-side")?.addEventListener("click", () => setMiniMode(MINI_MODES.SIDE));
  $("btn-live-mini-orbit")?.addEventListener("click", () => setMiniMode(MINI_MODES.ORBIT));
  // Hedef kamerası: MİNİ kamerayı ölçülen hedefe çevirir; ana kamera dokunulmaz.
  $("btn-live-mini-target")?.addEventListener("click", () => setMiniMode(MINI_MODES.TARGET));
  // TEK 3B EKRAN: kartı gizle/göster — tercih oturumlar arası taşınır.
  $("live-mini-merge")?.addEventListener("change", (event) => applyMiniMerged(event?.target?.checked === true));
  $("btn-live-mini-restore")?.addEventListener("click", () => applyMiniMerged(false));
  // TARAMA GEÇİŞİ (P1/P3): yön ve seviye OPERATÖR BEYANIDIR; aralık ölçülen sayıdan.
  $("btn-live-pass-next")?.addEventListener("click", () => declarePass());
  $("btn-live-pass-reset")?.addEventListener("click", () => resetPassPlan());
  // HEDEF ODAĞI (P2): kutu yalnız listeyi süzer; analiz tüm sahnede koşar.
  $("live-focus-analyze")?.addEventListener("change", () => {
    refreshFocusWindow();
    // Süzgeç ANINDA görünsün: liste pencereyle birlikte yeniden kurulur, yoksa
    // kutu açıkken satırlar eski (süzgeçsiz) sırayı gösteriyordu.
    renderAnalysis();
  });
  // 2B harita kipi: metre (kartezyen) ↔ kutup (yön). Karar tek yerde
  // (`setPlanMode`) — düğmeler yalnız o çağrıyı yapar.
  $("btn-live-plan-metric")?.addEventListener("click", () => setPlanMode(PLAN_MODES.METRIC));
  $("btn-live-plan-polar")?.addEventListener("click", () => setPlanMode(PLAN_MODES.POLAR));
  $("btn-live-plan-scanup")?.addEventListener("click", () => setScanUp(!scanUpOn()));
  // Hız çubuğu: çubuk konumu → tur süresi → görünüm/not/kayıt (tek yol).
  $("live-mini-speed")?.addEventListener("input", (event) => {
    const raw = event?.target?.value ?? $("live-mini-speed")?.value;
    setMiniTurnSeconds(turnSecondsFromSlider(raw));
  });
  // Oynatma hız ÇUBUĞU: sürüklerken ANINDA etki (`input`); değer kaydın
  // `playback.speed`ine yazılır, oynatma sürüyorsa zamanlayıcı yeni aralıkla
  // yeniden kurulur. `change` de bağlı: çubuk bırakıldığında son değer garanti.
  const speedInput = $("live-replay-speed");
  const onSpeed = (event) => applyReplaySpeed(event?.target?.value ?? speedInput?.value);
  speedInput?.addEventListener("input", onSpeed);
  speedInput?.addEventListener("change", onSpeed);
  // Kare kare ilerleme: süren oynatmayı durdurur, tek kare ilerletir/geri alır.
  // Şerit ölçüsü (m): bırakılınca yüklü kayıt yeni boyla yeniden çözülür.
  $("live-replay-line-length")?.addEventListener("change", reloadForLineLength);
  $("btn-live-replay-prev")?.addEventListener("click", () => stepReplay(-1));
  $("btn-live-replay-next")?.addEventListener("click", () => stepReplay(1));
  // Eş zamanlı analiz: açılınca bekleyen tazeleme hemen koşar.
  $("live-auto-analyze")?.addEventListener("change", () => {
    renderAnalysis();
    if (autoAnalyzeEnabled()) maybeAutoAnalyze();
  });
  // Aralık seçici: seçim saklanır, bekleyen tazeleme hemen değerlendirilir.
  $("live-auto-interval")?.addEventListener("change", (event) => {
    applyAutoAnalyzeInterval(event?.target?.value ?? $("live-auto-interval")?.value);
    renderAnalysis();
    if (autoAnalyzeEnabled()) maybeAutoAnalyze();
  });
  // Birleştirme sınıfı düğmeleri: seçim saklanır, eldeki analiz yeniden basılır.
  for (const [key, id] of Object.entries(MERGE_TOGGLE_IDS)) {
    $(id)?.addEventListener("click", () => toggleMergeClass(key));
  }
  // Obje çizim sırası radyoları: seçim saklanır, eldeki liste hemen yeniden
  // sıralanır (yeni analiz beklemez).
  for (const id of ["live-size-order-size", "live-size-order-off"]) {
    $(id)?.addEventListener("change", (event) => {
      if (event?.target?.checked === false) return;
      applySizeOrder(event?.target?.value ?? sizeOrderMode());
    });
  }
  // Yerleşim teşhisi anahtarı: yalnız satırın görünürlüğünü değiştirir.
  $("live-placement-note-toggle")?.addEventListener("change", (event) => {
    applyPlacementNote(event?.target?.checked ?? false);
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

  // 3B görüntüleyici burada kurulur (CSV/arşiv yolları da `ensureViewer` çağırır).
  // ÇAĞRI KOŞULSUZ: boşta ısıtma (`ui/viewer/warmViewer.js`) renderer'ı çoktan
  // kurmuş olabilir ve tuvali sahneden çıkarmıştır — `ensureViewer` idempotent,
  // tuvali burada takar. `if (!state.scene)` kapısı konursa tuval HİÇ takılmaz
  // ve CANLI 3D boş kalır (ölçüldü: 2026-11-12 ısıtma denemesi).
  try {
    ensureViewer();
  } catch (e) {
    console.warn("[live] 3B görüntüleyici kurulamadı:", e);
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
  // KİMLİK TESTİ: satırlar AKIŞ MUSLUĞUNDAN gelir (`frameProfile` → deviceLink);
  // panel ikinci bir ayrıştırma yolu kurmaz. Başsız test kendi musluğunu verir.
  const subscribe = typeof subscribeRows === "function" ? subscribeRows : subscribeStreamRows;
  const offRows = subscribe((names, values) => {
    acceptIdentityRows(panel.identity, { row: values, names });
    // Teşhis satırı AYNI satırı okur: ham baytla karşılaştırılan şey budur.
    panel.lastRawParsed = Array.isArray(values) ? values.slice() : null;
    // MANYETİK KONUM: her satır izleyiciye gider; görüntü 10 satırda bir
    // kopyalanır (her satırda 4 000 nokta kopyalamak boşa iş).
    panel.magneticRows += 1;
    panel.magneticTracker.pushRow(values);
    if (panel.magneticRows % 10 === 0) {
      panel.magneticPosition = panel.magneticTracker.snapshot(panel.scene?.frame || null);
    }
    feedDevicePosition(values);
    collectChannel10Sample(values);
    updateChannelMonitor(panel.channelMonitor, values, Date.now());
    panel.sensorHeight.push(values);
      renderRawFrame();
    renderChannelMonitors();
    // PROB & RADAR MODU: Her yeni satırda sanal probu/radar diskini tazeler.
    // Türetme TEK yerde (`probeOrientationNow`); tablet de AYNI yolu koşar.
    paintProbe(probeOrientationNow());
  });
  if (typeof offRows === "function") _unsubs.push(offRows);
  // Bildirim geldiği ANDA tazelenir (250 ms tiki beklenmez): operatör baytı
  // gördüğü saniyede alan sayısıyla karşılaştırır.
  const offRaw = subscribeRawFrame(() => renderRawFrame());
  if (typeof offRaw === "function") _unsubs.push(offRaw);
  $("btn-live-identity-start")?.addEventListener("click", () => startIdentityTest());
  $("btn-live-identity-skip")?.addEventListener("click", () => skipIdentityTestStep());
  $("btn-live-identity-finish")?.addEventListener("click", () => finishIdentityTest());
  $("btn-live-identity-cancel")?.addEventListener("click", () => cancelIdentityTest());
  $("btn-live-ch10-start")?.addEventListener("click", () => startChannel10Test());
  $("btn-live-ch10-cancel")?.addEventListener("click", () => cancelChannel10Test());
  $("btn-live-identity-export")?.addEventListener("click", () => exportIdentityWindows());
  // 12 Kanal Monitör Kontrolleri: Sıfırla (Tare) · Dondur · Min/Max.
  // İKİ kart da AYNI durumu yazar; düğme kimlikleri farklı, işleyici tek.
  const bindMonitorControls = (idPrefix) => {
    $(`${idPrefix}btn-channel-tare`)?.addEventListener("click", () => {
      tareChannelMonitor(panel.channelMonitor);
      renderChannelMonitors();
    });
    $(`${idPrefix}btn-channel-pause`)?.addEventListener("click", () => {
      togglePauseChannelMonitor(panel.channelMonitor);
      renderChannelMonitors();
    });
    $(`${idPrefix}btn-channel-reset`)?.addEventListener("click", () => {
      resetChannelMonitorStats(panel.channelMonitor);
      renderChannelMonitors();
    });
  };
  bindMonitorControls("");
  bindMonitorControls("radar-");
  // KONUM MODÜLÜ: izi açıkça sıfırla (yeni başlangıç 0,0).
  $("btn-device-position-reset")?.addEventListener("click", () => {
    panel.channelPositionTracker?.reset();
    panel.channelPosition = panel.channelPositionTracker?.snapshot() || null;
    panel.channelPositionRows = 0;
    renderDevicePosition();
  });
  renderDevicePosition();
  // SAHNE MODU DÜĞMELERİ: Prob & Radar ↔ Klasik Şerit geçişi.
  // aria-pressed güncellemesi operatöre hangi modun aktif olduğunu söyler.
  function setSceneMode(mode) {
    panel.sceneMode = mode;
    // Mod değişti: kilit anahtarı sıfırlanır, geri dönüşte hedef yeniden kilitlenir.
    panel.radarFocusKey = null;
    const radarBtn = $("btn-live-mode-radar");
    const gridBtn = $("btn-live-mode-grid");
    if (radarBtn) radarBtn.setAttribute("aria-pressed", String(mode === PROBE_VIEW_MODES.PROBE_RADAR));
    if (radarBtn) radarBtn.classList.toggle("accent", mode === PROBE_VIEW_MODES.PROBE_RADAR);
    if (radarBtn) radarBtn.classList.toggle("mil", true);
    if (gridBtn) gridBtn.setAttribute("aria-pressed", String(mode === PROBE_VIEW_MODES.GRID));
    if (gridBtn) gridBtn.classList.toggle("accent", mode === PROBE_VIEW_MODES.GRID);
    if (gridBtn) gridBtn.classList.toggle("mil", true);
    // Mevcut noktalarla sahneyi yeniden çiz (mod anında değişsin).
    renderStatus();
  }
  $("btn-live-mode-radar")?.addEventListener("click", () => setSceneMode(PROBE_VIEW_MODES.PROBE_RADAR));
  $("btn-live-mode-grid")?.addEventListener("click", () => setSceneMode(PROBE_VIEW_MODES.GRID));
  // Başlangıçta varsayılan moda (PROBE_RADAR) göre buton durumlarını ayarla.
  setSceneMode(panel.sceneMode);
  // Testin SINIRI kartın altında yazılır; cümle modülden gelir (kopya yok).
  const limitEl = $("live-identity-limit");
  if (limitEl) limitEl.textContent = PROBE_LIMIT_NOTE;
  // Sahne durumu: bind anında canlı yüzey yoksa yalnız çerçeve notu yazılır;
  // sayaçlar ilk turda dolar (uydurma sayı basılmaz).
  renderAll();
  // Bağlantı bandı ilk yoklamadan önce "KÖPRÜ ARANIYOR" der (sessiz boş ekran yok).
  renderRelayBand();
  // İlk okuma: panel açılır açılmaz klasör ve son kayıt yazılır.
  void refreshLibrary();
  // Kayıtlı saha etiketleri geri yüklenir (işaretler yeni oturumda da görünür).
  // Köprü yoksa okuma denenmez: tarayıcı derlemesinde tasarruf satırı hata
  // gibi görünmesin, yüzey kendini söylesin (uydurma sayı yok).
  if (typeof readLabels === "function" || isTauriRuntime()) {
    void loadFieldLabels();
  } else {
    panel.labelSummary = { bridge: false };
  }
  if (state.scene && !liveSceneGroup(state.scene)) renderStatus();
  if (_timer === null) {
    _timer = setInterval(tickLivePanel, LIVE_TICK_MS);
    // İlk tur ARALIĞI BEKLEMEZ (250 ms'lik boş 3B alan olmasın).
    tickLivePanel();
  }
}

/**
 * Oturum kapanışı (sekmeden çıkış) — `stopRecordingPanel` ile AYNI sözleşme.
 *
 * CANLI 3D paneli HUD'un MODÜL durumuna yazar: alt künye (Hedef/Değerli) ve
 * sağ üst kilit rozeti. Bu metinler `stageHud`ta tutulur ve HUD her karede
 * yeniden basar; sekmeden çıkışta temizlenmezlerse kendi künyesini yazmayan
 * bir sekmede (GÖRÜNTÜ) eski CANLI 3D analizinin sayıları/kilidi görünürdü.
 *
 * `stopLivePanel` TAM kapanıştır (zamanlayıcı, abonelikler, sahne) ve sekme
 * geçişinde çağrılmaz — burada yalnız HUD yüzeyleri bırakılır, canlı oturum
 * durur; operatör sekmeye dönünce tur aynı durumdan yeniden yazar.
 */
export function stopLivePanelSurfaces() {
  setStageFootTargets(null);
  // Kilit rozeti de bu oturumun çıktısıdır: `_lockModel` sıfırlanmazsa başka
  // sekmenin HUD'unda eski "kilitli" yazısı kalır.
  setStageTargetLock(null);
}

/**
 * Paneli kapat: sayaç + oynatma durur, üç kutu BOŞALIR (uygulamada çağrılmaz;
 * testler bununla temiz başlar — ekran durumu bir sonraki koşuma sızmasın).
 */
export function stopLivePanel() {
  cancelFramingGlide(panel.scene);
  // Bekleyen otomatik analiz iptal: kapanan panelin sahnesine yazmaz.
  if (_autoAnalyzePending) {
    _autoAnalyzePending.cancelled = true;
    _autoAnalyzePending = null;
  }
  if (_timer !== null) {
    clearInterval(_timer);
    _timer = null;
  }
  for (const off of _unsubs) off();
  _unsubs = [];
  // YAKLAŞMA ÖLÇÜM/SES DÖNGÜSÜ panel kapanınca DURUR (arkada 100 ms tur koşmaz).
  stopProximityLoop();
  // Oturum sayaçları oturumla gider: yeni panel turu eski en yakın/en uzağı
  // taşımaz (testler arası sızıntı da buradan kapanır).
  proximitySession.reset();
  // Yakalama gönderim defteri oturumla gider (yeni panel eski anahtarları
  // taşımaz; aynı atMs yeni oturumda yeniden yazılabilir).
  capturedSent.clear();
  stopReplay();
  resetFeed(panel.live);
  // Teşhis satırı panel kapalıyken eski baytı taşımaz (yeni oturum temiz başlar).
  resetRawFrame();
  panel.lastRawParsed = null;
  panel.magneticTracker.reset();
  panel.magneticPosition = null;
  panel.replayMagneticPosition = null;
  panel.magneticRows = 0;
  // CİHAZ YÖNÜ oturumla gider: önceki cihazın başı yeni oturumda OKUNMAMIŞ
  // sayılır (`headingSamples` boş → kapı "örnek yetmiyor" der).
  if (_headingBurst) {
    clearInterval(_headingBurst);
    _headingBurst = null;
  }
  panel.headingTracker = createHeadingTracker();
  panel.headingBurstUntil = 0;
  panel.deviceHeading = null;
  panel.deviceHeadingAt = 0;
  // Elle yön oturumla gider: önceki cihazın elle girilen yönü yeni oturumda
  // "cihazın yönü" gibi görünmesin (operatör yeniden girer).
  panel.manualHeadingDeg = null;
  panel.radarPositionKey = "";
  publishVoxelRadarPosition(null);
  const rawEl = $("live-frame-raw");
  if (rawEl) rawEl.textContent = rawFrameLine({ raw: "" });
  panel.recording = null;
  panel.scene = emptySurface();
  panel.analysis = null;
  panel.buildUp = null;
  panel.buildUpGate.reset();
  publishVoxelRadarDepth(null);
  resetDetectionLedger(panel.ledger);
  resetDetectionTracker(panel.tracker);
  panel.positionEstimator = resetPositionEstimator();
  panel.trailSmoother = createTrailSmoother();
  panel.trailEstimate = null;
  // Kimlik testi kapanırken pencereler ATILIR: yarım test sonraki oturuma sızmaz.
  // Kutu baştan kurulur (``iptal'' demek yanlış olurdu — test hiç başlamamıştı).
  panel.identity = createIdentityRun();
  panel.identityFullSteps = Array.isArray(panel.identity?.steps) ? panel.identity.steps.slice() : null;
  panel.identitySelection = null;
  panel.identityText = "";
  // Oturum bitti: kilit günlüğü yeni oturuma taşınmaz.
  lockLogWrite("");
  panel.selectedIndices = [];
  panel.selectionAnchor = null;
  panel.listFocusIndex = null;
  panel.focusReturn = null;
  // "Tümünü göster" oturumla biter: yeni sahne kendi sınırıyla açılır.
  panel.showAllRows = false;
  // OTONOM HEDEF oturumla biter: eski işaret yeni sahnenin tespitine
  // yönlendirme yazmasın (pencere + plan + yönlendirme aynı anda düşer).
  panel.autoSurvey = createAutoSurvey();
  panel.surveyPlan = refinePlan(null);
  panel.surveyNavTarget = null;
  panel.surveyNavKey = null;
  panel.surveyNavSample = null;
  panel.surveyNav = null;
  panel.focusWindow = null;
  panel.miniTarget = null;
  // Verilen birim kanalı da oturumla biter (sonraki bağ kendi kanalını verir).
  panel.readRangeUnit = null;
  panel.readAnalysisCost = null;
  panel.analysisCostMs = null;
  panel.calibrationBaseline = null;
  panel.calibrationDrift = null;
  panel.autoAnalyzedMs = null;
  // Tercih varsayılana (OTOMATİK) döner: panel yeniden bağlandığında ilk kadrajı
  // yine `viewFit.planDirectionFor` kurar — sabit bir açı yazılmaz.
  panel.viewAngle = null;
  // 3B önizleme bırakılır: GL bağlamı testler arasında taşınmaz.
  panel.miniView?.dispose?.();
  panel.miniView = null;
  panel.miniError = null;
  panel.miniMode = MINI_DEFAULT_MODE;
  panel.miniTurnSec = MINI_DEFAULT_TURN_SEC;
  panel.labels = new Map();
  panel.labelNote = "";
  panel.labelSummary = null;
  panel.relayBandKey = "";
  panel.relayPairing?.hide?.();
  panel.tabletDisplay?.destroy?.();
  panel.tabletDisplay = null;
  const relayBandEl = $(RELAY_BAND_ID);
  if (relayBandEl) relayBandEl.hidden = true;
  // Panel kapanırken tuvale DOKUNULMAZ (başka bir sekmenin görünümü olabilir);
  // yalnız bir sonraki açılışta haritanın yeniden çizileceği işaretlenir.
  panel.planKey = "";
  clearStageDepthFocus();
  // ALT KÜNYE (Hedef/Değerli) oturumla biter: HUD metni modül durumunda
  // tutulur (`stageHud._footTargetsText`) ve her karede yeniden basılır —
  // temizlenmezse YENİ oturumun alt künyesinde eski seçimin tür sayımı
  // görünürdü (shuffle'da ölçüldü).
  setStageFootTargets(null);
  // 🎯 OTOMATİK KADRAJ da oturumla biter: bekleyen geri-kurma zamanlayıcısı
  // KAPANMIŞ panele yazmaz ve yeni oturumun ilk kamera hareketi ESKİ kadrajın
  // `minIntervalMs` kilidine takılmaz (ölçüldü: panel durdurulup yeniden
  // bağlanınca ilk jest "2,5 s sonra…" satırında kalıyordu), satır da eski
  // metni taşımaz.
  cancelGestureReturn();
  panel.gestureBound = null;
  panel.lastGestureMs = 0;
  panel.lastAutoRefitGesture = 0;
  panel.lastFramedMs = 0;
  panel.autoRefitAt = 0;
  panel.autoRefitSignature = "";
  panel.autoRefitReason = "";
  panel.refitNote = "";
  renderRefitNote();
  // Boşluk çizimi satırı oturumla biter: kapanan panelin "Yeni kayıt yüklendi…"
  // ya da eski bir ret metni yeniden bağlanınca çizim kartında KALMAZ.
  panel.voidNote = "";
  if (_onKeyDown) {
    globalThis.window?.removeEventListener?.("keydown", _onKeyDown);
    _onKeyDown = null;
  }
  _bound = false;
}

/** 12 Kanal teşhis monitörü durumunu dışarı açar (test/denetim için). */
export function liveChannelMonitorState() {
  return panel.channelMonitor;
}

// SINAMA KAPISI (yalnız `__VOTEX_TEST_FEED__`; üretimde HİÇ kurulmaz): paketlenmiş
// kabukta modül durumuna başka yol yok — kafes teşhisi (plan/sayaç/kaynak) ancak
// buradan okunur. Teşhis NESNESİ döndürür, satır metni üretmez (ikinci biçim yok).
if (globalThis.__VOTEX_TEST_FEED__ === true) {
  globalThis.__votexSurfaceDiag = () => ({
    plan: panel.scene?.gridPlan ?? null,
    resets: panel.scene?.gridResets ?? null,
    frame: panel.scene?.frame ?? null,
    source: panel.scene?.source ?? null,
    gridRes: panel.scene?.gridRes ?? null,
    livePoints: panel.live?.points?.length ?? 0,
    // TANI (yalnız sınama kapısı): sahneye çizilen nokta dilimi (alan anahtarı
    // `frame` + `source`tan zaten türetilir; ikinci alan yazılmaz).
    scenePoints: panel.scene?.points?.length ?? 0,
    // ÇİZİLEN DİLİMİN İÇERİĞİ (yalnız sınama kapısı): sonda kilit/bırakma
    // örneklerinde dilimin BOŞ olmadığını ve aynı kaldığını ilk/son noktadan
    // okur — sayı tek başına "hangi dilim" sorusunu yanıtlamaz.
    sceneSlice: (() => {
      const list = panel.scene?.points;
      if (!Array.isArray(list) || !list.length) return null;
      const at = (i) => ({ x: Number(list[i].x), y: Number(list[i].y) });
      return { count: list.length, first: at(0), last: at(list.length - 1) };
    })(),
    // 2B HARİTANIN ÇİZİM ANAHTARI (yalnız sınama kapısı): kare en/boy'u
    // anahtarın 3./4. alanıdır — sonda "harita aynı turda yeni alana geçti mi"
    // sorusunu bayat DOM metninden değil, çizimi tetikleyen anahtardan okur.
    planKey: panel.planKey ?? "",
    // RADAR DİSKİ (yalnız sınama kapısı): 3B sahnedeki radar çerçevesinin
    // yarıçapı. Çerçeve değişince disk de yeni alana geçmeli.
    radarDiskRadiusM: (() => {
      const disk = liveSceneGroup(state.scene)?.getObjectByName?.(RADAR_DISK_NAME);
      const radius = Number(disk?.userData?.radiusM);
      return Number.isFinite(radius) ? radius : null;
    })(),
    // Çizilen turun imzası: e2e sonda YENİ çizimi beklerken okur (sayı aynı
    // kalıp koordinat değişebilir; sayı tek başına yetmez).
    liveSignature: panel.live?.signature ?? "",
    liveCount: panel.live?.count ?? 0,
    // BİRLEŞİK GÖVDE TEŞHİSİ: sonda "düğme listeyi değiştirmedi" derken
    // sebebi ayırabilsin (gövde yok / hücre adımı okunamadı / sınıf kapalı).
    gridStep: panel.scene?.stats?.spacingM ?? null,
    bodies: panel.analysis?.bodies?.length ?? null,
    // DİKEY GÖVDE TEŞHİSİ: sahneye GERÇEKTEN çizilen dikey gövde sayısı
    // (`showLiveStructures` → gövde `userData.structure`). Sonda "ekranda
    // dikey gövde var mı" sorusunu listeden değil SAHNEDEN okur.
    verticalBodies: (() => {
      const group = liveStructuresGroup(state.scene);
      let count = 0;
      group?.traverse?.((node) => {
        const det = node?.userData?.structure;
        if (det && (det.shape === "column" || det.type === "shaft")) count += 1;
      });
      return count;
    })(),
    // GÖRÜNÜR SATIR SINIRI (teşhis): panelin ÜRETTİĞİ satır sayısı, gizlenen
    // ve toplam. Test "40 satır üretildi, kalanı hiç üretilmedi" hükmünü
    // buradan okur; ikinci bir sayım yolu yok.
    rows: panel.analysis?.rows?.length ?? null,
    hidden: panel.analysis?.hidden ?? null,
    total: panel.analysis?.total ?? null,
    // SEÇİM (teşhis): satır sınırı açıkken gizli satırın seçilebildiği buradan
    // okunur; ikinci bir seçim deposu yok.
    selected: [...panel.selectedIndices],
    detections: panel.analysis?.detections?.length ?? null,
    mergeNote: panel.analysis?.mergeNote ?? "",
    detDbg: (panel.analysis?.detections || []).map((d) => ({
      type: d.type,
      x: d.x,
      z: d.z,
      w: d.widthM,
      l: d.lengthM,
      depth: d.depthKnown === true ? d.depth : null,
    })),
    // Birleşme adayı çiftlerin ÖLÇÜLEN boşluğu (sonda "neden gövde yok"
    // sorusunu tahminle değil sayıyla ayırır).
    pairGaps: (() => {
      const list = panel.analysis?.detections || [];
      const out = [];
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          const gap = Math.max(
            0,
            Math.abs(a.x - b.x) - (Math.abs(a.widthM) + Math.abs(b.widthM)) / 2,
            Math.abs(a.z - b.z) - (Math.abs(a.lengthM) + Math.abs(b.lengthM)) / 2,
          );
          const depths = [a, b].map((d) => (d.depthKnown === true ? Number(d.depth) : null));
          out.push({
            gap: Number(gap.toFixed(3)),
            depthTag: depths.some((d) => d === null) ? "bilinmiyor" : Number(Math.abs(depths[0] - depths[1]).toFixed(3)),
            poles: `${a.type}/${b.type}`,
          });
        }
      }
      return out;
    })(),
    frameDbg: panel.scene?.frame ?? null,
    resDbg: panel.scene?.gridRes ?? null,
    // İZ KATMANI (canlı listenin kaynağı): kimlik, çapa, gösterilen ölçü.
    trackerPass: panel.tracker?.pass ?? 0,
    tracks: (panel.tracker?.tracks || []).map((track) => ({
      id: track.id,
      hits: track.hits ?? 0,
      misses: track.misses ?? 0,
      confirmed: track.confirmed === true,
      anchor: track.anchor
        ? { x: track.anchor.x, z: track.anchor.z, widthM: track.anchor.widthM, lengthM: track.anchor.lengthM }
        : null,
      detection: track.detection
        ? { x: track.detection.x, z: track.detection.z, widthM: track.detection.widthM, lengthM: track.detection.lengthM }
        : null,
    })),
    // Bu turda eşleştirmenin kullandığı çapa (canlı true, oynatma false).
    matchAnchor: panel.analysis?.matchAnchor ?? null,
  });
  // SINAMA: sınırın TAM kırılma noktasını (40/41) sınamak için sentetik analiz
  // yazılır; satırlar panelin GERÇEK üretim yolundan (`rebuildLiveRows` +
  // `renderAnalysis`) geçer. Üretimde bayrak tanımsız → bu yol HİÇ kurulmaz.
  globalThis.__votexTestSetAnalysis = (analysis) => {
    panel.analysis = analysis ? { ...analysis } : null;
    rebuildLiveRows();
    renderAnalysis();
    return globalThis.__votexSurfaceDiag();
  };
  // SINAMA: ölçüm noktalarını panelin GERÇEK okuma seam'ine verir
  // (`panel.readPoints`). Tespitler sentetik DEĞİL: çizim `drawSurface`,
  // tespit `analyzeLiveCells` (🔎 düğmesi) yolundan üretilir. Üretimde yok.
  globalThis.__votexTestFeedPoints = (next) => {
    const list = Array.isArray(next) ? next : [];
    panel.readPoints = () => list;
    // YENİ TARAMA: iz ve defter sıfırdan başlar (üretimde aynı sıfırlama oturum
    // başında ve sahne temizliğinde yapılır) — ölçüm önceki turun birikimini
    // taşımaz, aynı girdi aynı sayıyı verir.
    resetDetectionTracker(panel.tracker);
    resetDetectionLedger(panel.ledger);
    return list.length;
  };
  // AĞAÇ test sıfırlaması: modül durumu testler arasında taşmasın (üretimde yok).
  globalThis.__votexTestResetTree = () => {
    panel.expandedBodies.clear();
    panel.expandedVersion += 1;
    panel.visibleRowsCache = null;
    renderAnalysis();
  };
}
