/**
 * 📱 Cihaza Bağlan — BLE canlı veri akışını Legacy analiz hattına bağlar.
 *
 * Katman ayrımı: Rust (bt_link.rs) yalnızca ham baytları `bt-data` olayıyla
 * iletir; mesaj birleştirme `../device/btStream.js` saf modülünde, UI yönetimi
 * burada, analiz ise `legacyDikPanel.analyzeLegacyContent` girişindedir.
 */

import {
  attachFieldReport,
  attachSessionRecord,
  btScan,
  btConnect,
  btPairDevice,
  btPairList,
  getAppSettings,
  isTauriRuntime,
  linkConnect,
  linkDisconnect,
  linkPorts,
  linkProbe,
  linkRecordStart,
  linkRecordHeadingRef,
  linkRecordCapture,
  linkScanPorts,
  linkRecordRotate,
  linkRecordStatus,
  linkRecordStop,
  linkStatus,
  sessionRecordingLibrary,
  fieldLabels,
  saveFileDialog,
  setDeviceLinkPrefs,
  setDeviceProfile,
} from "../api/tauri.js";
import { headingReferenceNoteText } from "../live/headingReference.js";
import { resolveRecordCues } from "../device/recordCues.js";
import { applyRecordRow, bindUnboundRecordClicks } from "../device/recordRow.js";
import { markRecordedHeading } from "../device/recordMark.js";
import { drawThermal, thermalText } from "../device/thermalView.js";
import { bindThermalGroundView, feedThermalGround, prepareThermalFrame, thermalFlatStatusText } from "../viewer/thermalGroundView.js";
// KAYDA İSİM VER: canlı bağlantı başlayınca (kayıt otomatik açılır) veri giriş
// penceresi açılır; ad TEK depoya yazılır (`saveDeckRecordingName` → analiz notu).
import {
  fillRecordNameChoices,
  openRecordNameDialog,
  recordNamePromptState,
  recordNameResultText,
} from "../device/recordNamePrompt.js";
// Gizlenen adlar arayüz tercihidir (ad deposu DEĞİL): isim penceresindeki ×.
import { hiddenRecordNames, rememberHiddenRecordName } from "../app/uiMemory.js";
import { saveDeckRecordingName } from "../recording/recordingDeck.js";
import {
  buildLegacyJsonFromMessages,
  collectLegacyRows,
  computeScanCoverage,
  createLiveHeatAccumulator,
  heatPointsToTrail,
  LIVE_MAP_MODE,
  legacyPositionEvidence,
  legacyRowMagnitude,
  legacyRowVector,
  legacyRowsToMeterPoints,
  resolveLegacyFieldColumns,
} from "../device/btStream.js";
import { createDeviceRowAssembler } from "../device/deviceRowAssembler.js";
import { positionDrawPolicy } from "../device/positionSource.js";
// KALİBRASYONLU CİHAZ KONUMU: kalibrasyon okuma + kapılı iz (`device/positionTrack`).
// Panel "cihaz nerede" sorusunu bu tek kanaldan okur; ikinci bir konum yolu yok.
import {
  calibrationFromMeasurement,
  devicePositionTrack,
  loadPositionCalibration,
} from "../device/positionTrack.js";
import { findStepColumn, stepGridPoints, fitStepGridToBox } from "../live/stepGrid.js";
import { compassHeadingOf } from "../live/breakLeveling.js";
import { trackGridPoints } from "../live/trackGrid.js";
import { localizeRows } from "../konum/localizer.js";
import { diffVoidsFromKnots } from "../hybrid/diffVoid.js";
// Canlı sinyal hattı (Rust ölçümü) — süzme/eşik/metin o modülde; panel okur.
import { magSignalFeed } from "../device/magSignal.js";
// Bağlantı sonucu yorumu (iki taşıma biçimi) — TEK kural orada; panel okur.
import { readLinkOutcome } from "../device/linkOutcome.js";
import {
  emptyScanText,
  pairGuideText,
  pairingFailureHint,
} from "../device/pairGuide.js";
// Panel metinleri (seçenek/liste/sonuç) saf modülde; panel yalnız yazar.
import {
  deviceOptionLabel,
  pairAttemptAllowed,
  pairDevices,
  pairListLine,
  pairStatusLine,
} from "../device/pairPanel.js";
import {
  builtinProfileFor,
  deviceProfileIsEmpty,
  normaliseDeviceProfile,
  profileStatusText,
  profileSummaryText,
  repairDefinitionRoles,
} from "../device/deviceProfile.js";
import {
  formatLinkTrace,
  linkTraceState,
  linkTraceTitle,
} from "../device/linkTrace.js";
import {
  notifyGapNote,
  serviceInventoryLines,
  serviceInventorySummary,
} from "../device/linkServices.js";
import {
  probeResultText,
  probeSampleText,
  probeState,
} from "../device/linkProbe.js";
import {
  formatPortScanLine,
  portScanAppliedText,
  portScanHintText,
  portScanState,
} from "../device/linkPortScan.js";
import {
  RAW_DUMP_MODES,
  RAW_DUMP_SAVE_EXT,
  createRawDump,
  rawDumpSaveText,
  rawDumpView,
} from "../device/rawDump.js";
import { createFrameProfiler } from "../device/frameProfile.js";
// HAM BİLDİRİM teşhisi: aynı baytlar CANLI 3D paneline "çerçeve cihazdan mı
// bizden mi" satırı olarak verilir (`rawFrame.js` kararı verir, panel basar).
import { noteRawFrame } from "../device/rawFrame.js";
import { isLinkHealthy } from "../device/linkHealth.js";
import { conversionLines, conversionStatusText, unitChangeText } from "../device/deviceUnits.js";
import { unitsPerMetreText } from "../device/unitsPerMetre.js";
import { SESSION_EVENTS, deviceSession } from "../device/deviceSession.js";
import { reconnectDelayMs } from "../device/reconnectPolicy.js";
import { suggestFieldRoles } from "../device/fieldRoleSuggest.js";
import { repairRolesToMonitor } from "../device/channelRoles.js";
import { renderProfileView } from "./deviceProfileView.js";
import {
  applyFieldRoles,
  fieldRoleKey,
  isRoleMapComplete,
  normaliseFieldRoles,
  normaliseRoleLabels,
  rolesAssignmentText,
} from "../device/fieldRoles.js";
import { ROLE_LABEL_ATTR, ROLE_SELECT_ATTR, renderFieldSignatures, renderRolesView } from "./deviceRolesView.js";
import { measureStreamSignatures } from "../device/fieldSignatures.js";
import {
  mergeRecordStatus,
  recordAttachDecision,
  recordAttachText,
  recordAttachedNote,
  recordNoteText,
  recordPathText,
  recordStatusText,
} from "../device/sessionRecord.js";
import { computeBounds } from "../viewer/csvFilter.js";

import { $, state } from "../app/state.js";

import { logLine } from "./telemetry.js";
import { analysisNote, clearAnalysisSurface } from "../app/analysisContract.js";

let _bound = false;
let _assembler = null;
let _unlistenData = null;
let _unlistenLink = null;
let _unlistenThermal = null;
let _fileNameSeq = 0;
let _heatAcc = null;
let _heatTimer = null;
let _heatLastRender = 0;
let _lastSavedMessageCount = 0;
// ── Cihaz bağlantısı: taşıma + ham döküm ──
let _dump = null;
let _dumpMode = RAW_DUMP_MODES.TEXT;
let _dumpTimer = null;
let _dumpLastRender = 0;
// Gelen veri envanteri: "x, y, z, data dışında ne var?" sorusunun tek yanıtı.
let _profile = null;
let _profileTimer = null;
let _profileLastRender = 0;
// Cihaz başına alan eşlemesi — ESKİ kayıt (AppSettings.deviceFieldRoles).
// Yalnız göç için okunur; yeni yazımlar profile gider (aşağıdaki harita).
let _deviceRoleMaps = {};
// Cihaz PROFİLLERİ (ad · roller · birim · alan ölçüsü) — AppSettings.deviceProfiles
// bellek kopyası. Eşleme/birim/alan için TEK depo: panel buraya yazar.
let _deviceProfiles = {};
// Hazır profilin bu bağlantıda zaten uygulandığı cihaz anahtarı (tekrar yazmasın).
let _profileAdoptedKey = "";
// Oturum kaydı durumu (`session_record`): panel kaydı yalnız oturumdan okur;
// CANLI 3D de AYNI kaydı görür — ikinci bir kayıt kopyası yok.
let _recordTimer = null;
// Son ad sonucunun satırı (kayıt durumu her saniye tazelenir; ad cümlesi
// kaybolmasın diye `renderRecord` bu satırı da basar).
let _recordNameNote = "";
// Aynı tıklamadan gelen ikinci kayıt başlatmayı düşüren kısa kapı (ms).
const RECORD_START_GUARD_MS = 400;
let _recordStartAt = 0;
// Rol seçicileri yalnız akıştaki ALAN KÜMESİ değişince yeniden basılır
// (her profilde yeniden basmak açık seçicinin odağını kaçırırdı).
let _rolesInventoryKey = "";
// TEK KAYNAK: bağlantı · kayıt · sağlık ölçeri · tur vaka kimliği · yeniden
// bağlanma hedefi `deviceSession`ta durur. `_linkState` yerinde güncellenen
// kanonik nesnedir (kopya alınmaz); diğer alanlar fonksiyonla okunur.
const SESSION = deviceSession;
const _linkState = SESSION.link();
let _healthTimer = null;
// Yeniden bağlanma zamanlayıcısı — TEK zamanlayıcı (çift deneme yok).
let _reconnectTimer = null;
let _reconnectBusy = false;
/** Port denemesi sürerken ikinci tıklama yeni bir açma denemesi başlatmasın. */
let _probeBusy = false;
let _portScanBusy = false;

/** Ham döküm halkası (tek örnek; `rawDump.js` saf modülü). */
function dump() {
  if (!_dump) _dump = createRawDump();
  return _dump;
}

/** Alan envanteri (tek örnek; `frameProfile.js` saf modülü). */
function profile() {
  if (!_profile) _profile = createFrameProfiler();
  return _profile;
}

/** Seçili taşıma: "serial" (COM) ya da "ble". */
function transport() {
  return $("bt-transport")?.value === "serial" ? "serial" : "ble";
}

/** Baud alanı — boş/bozuk girdi backend'de REDDEDİLİR (sessiz varsayılan yok). */
function baudValue() {
  const raw = $("bt-baud")?.value;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function setStatus(msg) {
  const el = $("status");
  if (el) el.textContent = msg;
}

function assembler() {
  if (!_assembler) _assembler = createDeviceRowAssembler();
  return _assembler;
}

/** Harita görünümü: "device" (cihaz ekranı görünümü) veya "votex". */
function heatStyle() {
  return $("bt-heat-style")?.value === "votex" ? "votex" : "device";
}

function readFieldOptions() {
  // Boş alan = "ölçü yok". Eski 4 × 5 varsayılanı operatörün görmediği bir alan
  // ölçüsü uyduruyordu; artık boş kalır ve sahne ölçülen sınırlardan kurulur.
  const rawWidth = String($("bt-field-width")?.value ?? "").trim();
  const rawLength = String($("bt-field-length")?.value ?? "").trim();
  const xMeters = rawWidth ? Number(rawWidth) : NaN;
  const yMeters = rawLength ? Number(rawLength) : NaN;
  return { xMeters, yMeters };
}

/** Operatörün seçtiği koordinat birimi (`deviceUnits` bilinen değere indirger). */
function coordUnitValue() {
  return $("bt-coord-unit")?.value || "m";
}

/** Seçili birimde 1 metrenin karşılığı (hesap `unitsPerMetre`de, burada yalnız basılır). */
function renderUnitsPerMetre() {
  const el = $("bt-coord-unit-per-m");
  if (el) el.textContent = unitsPerMetreText(coordUnitValue());
}

/**
 * Dönüşüm raporu satırlarını basar (birim · satır · düşen · alan).
 *
 * Metin `deviceUnits.conversionLines`ten gelir — panel cümle kurmaz. Rapor
 * yoksa yuva GİZLENİR (boş iddia basılmaz).
 */
function renderConversion(built = null) {
  const el = $("bt-conversion");
  if (!el) return [];
  const conversion = built?.conversion;
  if (!conversion) {
    el.textContent = "";
    el.hidden = true;
    return [];
  }
  const lines = conversionLines(conversion, conversion.field);
  el.textContent = lines.join("\n");
  el.hidden = lines.length === 0;
  el.dataset.unit = String(conversion.unit || "");
  el.dataset.dropped = String(conversion.dropped || 0);
  return lines;
}

function scanFileName() {
  _fileNameSeq += 1;
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `bt-canli-${stamp}-${_fileNameSeq}.json`;
}

/**
 * Analize henüz işlenmemiş satır sayısı (kuyruk derinliği) ve en eski bekleyen
 * satırın yaşı. Satırlar hiç silinmez; bu yalnız görünürlük içindir.
 */
function queueStatusText() {
  const view = assembler();
  if (typeof view.arrivedAtOf !== "function") return "";
  const total = view.length();
  const done = Math.min(heatAccumulator().processedCount(), total);
  const depth = total - done;
  if (depth <= 0) return "";
  const oldest = view.arrivedAtOf(done);
  const ageSec = oldest == null ? 0 : Math.max(0, (Date.now() - oldest) / 1000);
  return ` · kuyruk ${depth} satır, ${ageSec.toFixed(1)} sn bekliyor`;
}

/** Canlı sayaç: mesaj · nokta · hedef kare · bayt. */
function updateStreamStatus() {
  const stats = assembler().stats();
  const el = $("bt-stream-status");
  if (el) {
    const rows = Number($("legacy-dik-matrix-rows")?.value) || 0;
    const cols = Number($("legacy-dik-matrix-cols")?.value) || 0;
    const target = rows > 0 && cols > 0 ? rows * cols : 0;
    const kb = (stats.byteCount / 1024).toFixed(1);
    const targetText = target > 0 ? ` · hedef ${stats.pointCount}/${target} kare` : "";
    const droppedText = stats.droppedCount > 0 ? ` · ${stats.droppedCount} bozuk` : "";
    const coverage = currentCoverage();
    const missedText =
      coverage && coverage.unvisitedCount > 0 ? ` · ⚠ ${coverage.unvisitedCount} kare atlandı` : "";
    // İkili akış (GLOBAL 3D) çözüldüyse çerçeve künyesi satıra eklenir: mesaj
    // sayısı tek başına "veri geliyor" demek için yetersizdi.
    const binaryText = stats.binary ? ` · ${stats.formatLabel} · ${stats.binarySummary}` : "";
    const queueText = queueStatusText();
    el.textContent = `${stats.messageCount} mesaj · ${stats.pointCount} nokta${targetText}${droppedText}${missedText} · ${kb} KB${binaryText}${queueText}`;
  }
  const analyzeBtn = $("btn-bt-analyze");
  if (analyzeBtn) analyzeBtn.disabled = stats.pointCount === 0;
  const finishBtn = $("btn-bt-finish");
  if (finishBtn) finishBtn.disabled = stats.pointCount === 0;
  const resetBtn = $("btn-bt-reset");
  if (resetBtn) resetBtn.disabled = stats.messageCount === 0;
}

// ── Ham veri dökümü (protokolü bilinmeyen cihaz için TEK okuma yolu) ──
const RAW_DUMP_MIN_MS = 300;

/** Döküm satırını özetler: paket · bayt · kırpma · duraklatma. */
function updateDumpStatus() {
  const el = $("bt-raw-status");
  if (!el) return;
  const s = dump().stats();
  const parts = [
    `${s.totalBytes > 0 ? Math.round(s.totalBytes / 1024 * 10) / 10 : 0} KB`,
    `${s.totalBytes} bayt`,
  ];
  if (_linkState.messageCount > 0) parts.unshift(`${_linkState.messageCount} paket`);
  if (s.trimmedBytes > 0) parts.push(`kırpılan ${s.trimmedBytes} bayt`);
  if (s.paused) parts.push(`⏸ duraklatıldı${s.pendingWhilePaused ? ` · ${s.pendingWhilePaused} bayt bekliyor` : ""}`);
  el.textContent = parts.join(" · ");
}

/** Döküm görünümünü bas (kip: metin/hex; sonsuz satır sayısı monospace). */
function renderRawDump() {
  _dumpLastRender = Date.now();
  const el =  $("bt-raw-dump");
  if (!el) return;
  const d = dump();
  const view = rawDumpView(
    _dumpMode === RAW_DUMP_MODES.HEX
      ? { mode: RAW_DUMP_MODES.HEX, hexLines: d.hexLines() }
      : { mode: RAW_DUMP_MODES.TEXT, text: d.text() }
  );
  el.textContent = view.length ? view : "— henüz veri yok —";
  const modeBtn = $("btn-bt-raw-mode");
  if (modeBtn) {
    const hex = _dumpMode === RAW_DUMP_MODES.HEX;
    modeBtn.textContent = hex ? "Hex" : "Metin";
    modeBtn.classList.toggle("accent", hex);
    modeBtn.setAttribute("aria-pressed", hex ? "true" : "false");
  }
  updateDumpStatus();
}

/** Kare birleştirmesi: ağır basım her baytta değil, ~300 ms'de bir koşar. */
function scheduleRawDump() {
  if (dump().isPaused()) return; // duraklatma GÖRÜNÜMÜ dondurur
  if (_dumpTimer) return;
  const wait = Math.max(0, RAW_DUMP_MIN_MS - (Date.now() - _dumpLastRender));
  _dumpTimer = setTimeout(() => {
    _dumpTimer = null;
    renderRawDump();
  }, wait);
}

// ── Gelen veri envanteri — "akan veride hangi alanlar var?" ──
/**
 * Özet satırı (kat kapalıyken de görünür) + biçimler + alan tablosu + uyarı.
 *
 * Basım tek yerdedir (`deviceProfileView.js`); burada yalnız anlık görüntü
 * alınır — panel kendi alan/aralık hesabını yapmaz.
 */
function renderProfile() {
  _profileLastRender = Date.now();
  const snap = profile().snapshot();
  renderProfileView(document, snap);
  // İmza listesi SEÇİCİLERE dokunmadan tazelenir: açık `<select>`in odağı
  // kaçmaz (tam `renderRoles` yalnız envanter değişince koşar).
  renderFieldSignatures(document, streamSignatures());
  // Akışta YENİ bir alan göründüyse rol seçicileri tazelenir; aksi hâlde
  // seçiciler her 300 ms'de yeniden basılmaz (açık seçicinin odağı kaçmasın).
  const key = snap.fields.map((f) => f.name).join("\u0000");
  if (key !== _rolesInventoryKey) {
    _rolesInventoryKey = key;
    renderRoles();
    // Envanter ilk kez göründü: hazır profil varsa burada uygulanır (eşleşme
    // kanıtı ÖLÇÜLEN alan adları/arite). Profil zaten varsa no-op.
    adoptBuiltinProfile();
  }
}

/** Envanter de 300 ms'de bir basılır — bayt başına DOM yazımı yok. */
function scheduleProfile() {
  if (_profileTimer) return;
  const wait = Math.max(0, RAW_DUMP_MIN_MS - (Date.now() - _profileLastRender));
  _profileTimer = setTimeout(() => {
    _profileTimer = null;
    renderProfile();
  }, wait);
}

// ── Alan eşlemesi (konum · manyetik · ölçüm) ──
/**
 * Cihaz anahtarı — eşleme BUNUN altında saklanır.
 *
 * Seri: seçili/bağlı port adı (`serial:COM5`). BLE: kimlik ancak bağlanınca
 * belli olur (liste değeri id, durum satırı ise ad) — bağlı değilken anahtar
 * boş döner ve panel "cihaz kimliği yok" der; yanlış cihaza yazılmaz.
 */
function deviceKey() {
  if (_linkState.connected) {
    const name = _linkState.transport === "serial" ? _linkState.port : _linkState.deviceName;
    return fieldRoleKey(_linkState.transport, name || "");
  }
  if (transport() === "serial") return fieldRoleKey("serial", $("bt-port-list")?.value || "");
  return "";
}

/** Bu cihazın PROFİLİ (kayıt yoksa `null`) — tek depo. */
function profileForDevice(key = deviceKey()) {
  if (!key) return null;
  const saved = _deviceProfiles[key];
  if (!saved) return null;
  const clean = normaliseDeviceProfile(saved);
  return deviceProfileIsEmpty(clean) ? null : clean;
}

/**
 * Bu cihazın doğrulanmış eşlemesi (kayıt yoksa boş nesne).
 *
 * Önce PROFİL okunur (tek depo); `device_field_roles` yalnız eski kayıtlar
 * içindir — 0.4.363 öncesi eşlenmiş cihaz eşlemesini kaybetmesin.
 */
function rolesForDeviceKey(key) {
  if (!key) return {};
  const saved = profileForDevice(key);
  if (saved) return normaliseFieldRoles(saved.roles).roles;
  return normaliseFieldRoles(_deviceRoleMaps[key]).roles;
}

function currentFieldRoles() {
  return rolesForDeviceKey(deviceKey());
}

/** Bu cihazın serbest TANIM etiketleri (yoksa boş nesne). */
function roleLabelsForDeviceKey(key) {
  if (!key) return {};
  const saved = profileForDevice(key);
  return saved ? normaliseRoleLabels(saved.roleLabels) : {};
}

function currentFieldRoleLabels() {
  return roleLabelsForDeviceKey(deviceKey());
}

/**
 * KAYITLI eşlemelerin hepsi (cihaz anahtarı → rol haritası) — tek depo.
 *
 * Oynatma okur: kayıt cihaz kimliği taşımadığında/cihaz bağlı değilken hangi
 * eşlemenin uygulanacağı `fieldRoles.recordingFieldRoles` ile BURADAN çözülür
 * (canlı bağlantıya bağımlı kopya eşleme ara): profil önceliği korunur.
 */
export function savedFieldRoleMaps() {
  const out = {};
  for (const key of Object.keys(_deviceRoleMaps)) out[key] = rolesForDeviceKey(key);
  for (const key of Object.keys(_deviceProfiles)) out[key] = rolesForDeviceKey(key);
  return out;
}

/**
 * KAYITLI cihaz profilleri (cihaz anahtarı → profil) — tek depo.
 *
 * Oynatma okur: kayıt künyesi cihazı tanımlıyorsa (seri port) rol eşlemesi ve
 * BİRİM o profilten gelir (`deviceProfile.recordingDeviceMapping`).
 */
export function savedDeviceProfiles() {
  const out = {};
  for (const key of Object.keys(_deviceProfiles)) out[key] = { ..._deviceProfiles[key] };
  return out;
}

/** Envanterdeki alan adları (seçenek listesi buradan; uydurma alan yok). */
function inventoryNames() {
  return profile().snapshot().fields.map((f) => f.name);
}

/**
 * AKIŞ SATIRI MUSLUĞU — CANLI kimlik testi gibi satır satır ölçen tüketiciler
 * için. Satırlar aynı profilden gelir (`frameProfile` musluğu); panel ikinci bir
 * ayrıştırma yolu kurmaz. Dönen fonksiyon aboneliği bırakır.
 *
 * @param {(names:string[], values:number[]) => void} fn
 * @returns {() => void}
 */
export function subscribeStreamRows(fn) {
  return profile().onRow(fn);
}

// ── Alan imzaları (ölçülen) ──
// Ölçüm eşleşmiş satırlardan (aynı anda gelen X/Y + manyetik) yapılır; sonuç
// 1 sn'de bir tazelenir — 300 ms'lik her envanter tikinde yeniden ölçmek
// sıralama/quantile işini boşuna tekrarlardı.
let _signatureCache = null;
let _signatureKey = "";
let _signatureAt = 0;

/** Son sayısal satırlardan alan imzaları (kural `fieldSignatures`ta). */
function streamSignatures() {
  const snapshot = profile().snapshot();
  const rows = Array.isArray(snapshot.rows) ? snapshot.rows : [];
  const names = Array.isArray(snapshot.rowsNames) ? snapshot.rowsNames : [];
  const key = `${names.join("\u0000")}|${rows.length}`;
  const now = Date.now();
  if (_signatureCache && key === _signatureKey && now - _signatureAt < 1000) return _signatureCache;
  _signatureCache = measureStreamSignatures({ names, rows });
  _signatureKey = key;
  _signatureAt = now;
  return _signatureCache;
}

/** Seçicileri + durum satırını + ölçülen öneriyi bas (tek yer: `deviceRolesView`). */
function renderRoles() {
  const snapshot = profile().snapshot();
  const roles = currentFieldRoles();
  const key = deviceKey();
  renderRolesView(document, {
    deviceKey: key,
    profile: profileForDevice(key),
    roles,
    roleLabels: currentFieldRoleLabels(),
    inventoryNames: snapshot.fields.map((f) => f.name),
    // Alan imzaları ÖLÇÜLENDEN gelir; ölçüm yetersizse modül "ölçüm yok" yazar.
    signatures: streamSignatures(),
    // Öneri yalnız ÖLÇÜLEN envanterden türetilir; panel kural yazmaz.
    suggestion: suggestFieldRoles({ fields: snapshot.fields, roles, header: snapshot.header }),
  });
}

/**
 * "✨ Öneriyi uygula": ölçülen envanterden çıkan eşlemeyi TEK yoldan kaydeder.
 *
 * Öneri tamam değilse (eksik zorunlu rol) hiçbir şey yazılmaz — yarım eşleme
 * `applyFieldRoles` tarafından zaten uygulanmaz, arayüz de bunu önceden söyler.
 */
function applyRoleSuggestion() {
  const snapshot = profile().snapshot();
  const roles = currentFieldRoles();
  const suggestion = suggestFieldRoles({ fields: snapshot.fields, roles, header: snapshot.header });
  if (!suggestion.applyEnabled) {
    setStatus(suggestion.noteText || "Alan eşlemesi: uygulanacak öneri yok");
    renderRoles();
    return;
  }
  void persistFieldRoles(suggestion.roles);
}

// ── Bağlantı sağlığı: paket hızı + sessizlik bekçisi ──
/**
 * Sağlık satırını bas. Ölçüm (hız) burada örneklenir: veri gelmese de saniyede
 * bir örnek alınır, böylece pencere boşalır ve "hız 0" iddiası ÖLÇÜMDEN doğar.
 */
function renderHealth() {
  const health = SESSION.tickHealth();
  const el = $("bt-link-health");
  if (!el) return;
  el.textContent = health.text;
  // Kopmada satır GİZLENMEZ: yeniden bağlanma durumu operatörün görmesi
  // gereken bilgidir (eskiden "Bağlı değil" satırı tamamen kayboluyordu).
  el.hidden = !_linkState.connected && !health.reconnect?.active;
  el.dataset.health = health.level;
  el.classList.toggle("is-connected", isLinkHealthy(health.level));
  el.classList.toggle("is-silent", health.level === "silent");
}

/**
 * Bağlantı adım dökümünü TEK satıra basar ("nerede takıldı?").
 *
 * Ölçüm Rust'tan gelir (`trace.stages`: adaptör · tarama · bağlanma · servis ·
 * bildirim; her adımın ms'i ve sonucu), biçim saf `linkTrace` modülünden —
 * panel kendi süre/etiket metnini yazmaz. Satır son denemeden sonra KALIR:
 * operatör "geçen sefer nerede takıldı?" sorusunu yeniden denemeden okur;
 * `title` tam hata metnini taşır, satıra uzun metin kopyalanmaz.
 * @returns {string} basılan metin (boşsa satır gizlenir)
 */
function renderLinkTrace(trace) {
  const el = $("bt-link-trace");
  if (!el) return "";
  const text = formatLinkTrace(trace);
  el.textContent = text;
  el.hidden = !text;
  el.dataset.state = linkTraceState(trace);
  el.title = linkTraceTitle(trace);
  return text;
}

/**
 * Cihazın ÖLÇÜLEN servis/karakteristik envanterini katlar.
 *
 * "Bildirim yok" cevabı tek başına yol göstermiyordu: operatör hangi kanalların
 * sunulduğunu, hangisinin bildirdiğini ve hangisinin yazılabilir olduğunu aynı
 * yerden okur. Envanter Rust'tan (aynı bağlantının `discover_services` çıktısı);
 * biçim `linkServices`ten — panel satır kurmaz.
 */
function renderLinkServices(services) {
  const fold = $("bt-link-services-fold");
  const summary = $("bt-link-services-summary");
  const host = $("bt-link-services");
  if (!fold || !summary || !host) return;
  const list = Array.isArray(services) ? services : [];
  const lines = serviceInventoryLines(list);
  host.textContent = lines.join("\n");
  const gap = notifyGapNote(list);
  summary.textContent = gap
    ? `${serviceInventorySummary(list)} · ${gap}`
    : serviceInventorySummary(list);
  fold.hidden = !lines.length;
  fold.dataset.notify = lines.length && !gap ? "var" : "yok";
  // Bildiren kanal yoksa kat KENDİLİĞİNDEN açılır: teşhis edilecek durumda
  // operatörü bir tık daha bekletmek "listeye bakın" demeyi boşa çıkarırdı.
  if (gap) fold.open = true;
}

/**
 * Veri geldi: sayaç + son veri zamanı + hız örneği TEK çağrıda güncellenir.
 *
 * İKİ ZAMAN EKSENİ (0.4.765): `rxAtMs` Rust'ın monoton taşıma damgasıdır;
 * kadans `noteData`dan ÖNCE ölçülür (o an `lastDataAt` hâlâ önceki parçadır),
 * kuyruk gecikmesi iki eksenin farkından okunur. Eksen yoksa (COM/eski
 * yayın) kadans yine ölçülür, kuyruk `null` kalır — sayı uydurulmaz.
 */
function noteHealthData(bytes, rxAtMs = null) {
  SESSION.noteArrivalGap();
  SESSION.noteRxStamp(rxAtMs ?? null);
  SESSION.noteData({ bytes });
  renderHealth();
}

/**
 * Bağlantı sağlığı (dışa açık): CANLI 3D bağlantı satırı AYNI ölçümü okur.
 * @returns {ReturnType<typeof SESSION.health>}
 */
export function deviceLinkHealth() {
  return SESSION.health();
}

/**
 * Profili panele uygular: birim seçicisi + alan ölçüsü kutuları + eşleme.
 *
 * DOM'a YALNIZ buradan yazılır (profil tek karar yeri). `.value` yazımı change
 * olayı üretmez, yani uygulama kendini yeniden kaydetmez.
 */
function applyProfileToPanel(profile) {
  const p = normaliseDeviceProfile(profile);
  const unitEl = $("bt-coord-unit");
  if (unitEl && p.unit) unitEl.value = p.unit;
  renderUnitsPerMetre();
  const widthEl = $("bt-field-width");
  if (widthEl) widthEl.value = p.fieldWidthM === null ? "" : String(p.fieldWidthM);
  const lengthEl = $("bt-field-length");
  if (lengthEl) lengthEl.value = p.fieldLengthM === null ? "" : String(p.fieldLengthM);
  // Birim/alan değişti: canlı harita ve HİBRİT köprüsü yeni birimle kurulmalı.
  _heatAcc = null;
  _meterPoints = { count: -1, points: [] };
  renderConversion(null);
  renderRoles();
  scheduleLiveHeat();
  updateStreamStatus();
}

/**
 * Cihaz PROFİLİNİ kaydeder — eşleme · birim · alan ölçüsü TEK kayıtta.
 *
 * Verilmeyen alan mevcut kayıttan korunur (eşlemeyi değiştirmek birimi
 * sıfırlamaz). Cihaz anahtarı yoksa HİÇBİR ŞEY yazılmaz (kimliksiz profil
 * başka cihazda yanlış eşleme üretirdi).
 *
 * @param {{label?:string, roles?:object, roleLabels?:object, unit?:string, fieldWidthM?:number|null,
 *          fieldLengthM?:number|null}} patch
 * @param {{note?:string}} [options] `note`: kayıt sonrası durum satırı
 */
async function persistDeviceProfile(patch = {}, { note = "" } = {}) {
  const key = deviceKey();
  if (!key) {
    setStatus("Cihaz profili: cihaz kimliği yok — önce bağlanın");
    renderRoles();
    return;
  }
  const before = profileForDevice(key) || normaliseDeviceProfile({});
  const merged = normaliseDeviceProfile({
    label: patch.label !== undefined ? patch.label : before.label,
    roles: patch.roles !== undefined ? patch.roles : before.roles,
    roleLabels: patch.roleLabels !== undefined ? patch.roleLabels : before.roleLabels,
    unit: patch.unit !== undefined ? patch.unit : before.unit,
    fieldWidthM: patch.fieldWidthM !== undefined ? patch.fieldWidthM : before.fieldWidthM,
    fieldLengthM: patch.fieldLengthM !== undefined ? patch.fieldLengthM : before.fieldLengthM,
    updatedAt: new Date().toISOString(),
  });
  if (deviceProfileIsEmpty(merged)) delete _deviceProfiles[key];
  else _deviceProfiles = { ..._deviceProfiles, [key]: merged };
  try {
    const s = await setDeviceProfile(key, merged);
    if (s && s.deviceProfiles && typeof s.deviceProfiles === "object") {
      _deviceProfiles = s.deviceProfiles;
    }
    logLine(`[link] profil · ${key} · ${profileSummaryText(merged)}`);
  } catch (e) {
    console.warn("[link] profil:", e);
    setStatus(`Cihaz profili kaydedilemedi: ${e instanceof Error ? e.message : String(e)}`);
  }
  applyProfileToPanel(merged);
  const roles = normaliseFieldRoles(merged.roles).roles;
  const roleState = Object.keys(roles).length === 0
    ? "eşleme yok"
    : isRoleMapComplete(roles) ? "eşleme tam" : "eşleme eksik";
  setStatus(
    note
      ? `${note} · ${profileSummaryText(merged)}`
      : `Profil kaydedildi (${roleState}) · ${profileSummaryText(merged)}`,
  );
}

/**
 * Eşlemeyi kaydeder (profilden gelen tek yol) ve canlı haritayı tazeler.
 *
 * Boş eşleme "eşlemeyi temizle" demektir; birim/alan ölçüsü profilde kalır.
 */
async function persistFieldRoles(roles) {
  await persistDeviceProfile({ roles }, { note: "Alan eşlemesi kaydedildi" });
}

/**
 * Kayıtlı profili uygular (bağlantı kurulunca çağrılır).
 * @returns {boolean} profil bulundu ve uygulandı mı
 */
function applySavedProfile() {
  const key = deviceKey();
  const saved = profileForDevice(key);
  if (!saved) return false;
  applyProfileToPanel(saved);
  setStatus(`Profil uygulandı · ${profileSummaryText(saved)}`);
  return true;
}

/**
 * HAZIR profili ÖLÇÜLEN envanterden uygular (cihaz anahtarı başına bir kez).
 *
 * Yalnız kayıtlı profili olmayan cihazda ve akış hazır profile eşleşiyorsa
 * koşar (`builtinProfileFor`: başlıksız `#1…#N` + aynı arite). Eşleşme yoksa
 * hiçbir şey yazılmaz — uydurma profil yok.
 */
function adoptBuiltinProfile() {
  const key = deviceKey();
  if (!key || _profileAdoptedKey === key) return false;
  const snapshot = profile().snapshot();
  const columns = snapshot.fields.map((f) => f.name);
  const builtin = builtinProfileFor({ arity: columns.length, columns });
  if (!builtin) return false;
  // Kayıtlı profil varsa BLE'de monitör sözlüğüne göre onar, öteki
  // taşımalarda yalnız EKSİK TANIM rollerini tamamla (#1/#7–#11).
  // Kanıt yoksa (başlıksız 12 kanal değilse) `builtin` zaten `null` döner.
  const saved = profileForDevice(key);
  if (saved) {
    // KANAL EŞLEMESİNİ MONİTÖR SÖZLÜĞÜNE GÖRE ONAR: eski profillerde
    // x/y `#1/#2`, bz `#8`, value/lidar `#10/#12` yer değiştirmiş olabiliyor.
    // Yalnız BLE + başlıksız 12 kanalda çalışır (`repairRolesToMonitor` aksi
    // hâlde `null`); seri porttaki operatör eşlemesine dokunulmaz.
    const ble = key.toLowerCase().startsWith("ble:");
    const monitor = ble ? repairRolesToMonitor(columns, saved.roles) : null;
    const base = monitor ? { ...saved, roles: monitor.roles } : saved;
    const repaired = repairDefinitionRoles(base, { arity: columns.length, columns });
    const changed = (monitor?.changed.length || 0) + (monitor?.removed.length || 0) + repaired.added.length;
    if (!changed) return false;
    _profileAdoptedKey = key;
    void persistDeviceProfile(repaired.profile, {
      note: `Kanal eşlemesi ölçülen sözlüğe göre düzeltildi (${changed})`,
    });
    return true;
  }
  _profileAdoptedKey = key;
  void persistDeviceProfile(builtin, { note: `Hazır profil uygulandı (${builtin.label})` });
  return true;
}

// ── Oturum kaydı — ham baytlar eksiksiz dosyaya (Rust `session_record`) ──
/**
 * Kayıt satırını + düğmeleri basar. Durum metni TEK kaynaktan
 * (`sessionRecord.recordStatusText`) gelir; panel boyut/süre biçimi yazmaz.
 */
function renderRecord() {
  const record = SESSION.record();
  const attached = SESSION.attached();
  const statusEl = $("bt-record-status");
  if (statusEl) {
    statusEl.textContent = recordStatusText(record);
    const path = recordPathText(record);
    if (path) statusEl.title = path;
    else statusEl.removeAttribute("title");
    statusEl.classList.toggle("is-connected", !!record?.active);
  }
  const noteEl = $("bt-record-note");
  const startBtn = $("btn-bt-record-start");
  const stopBtn = $("btn-bt-record-stop");
  if (startBtn) startBtn.disabled = !_linkState.connected || !!record?.active;
  if (stopBtn) stopBtn.disabled = !record?.active;
  // Arşive iliştirme: hedef AÇIK vaka kaydıdır (`state.legacyArchiveEntryId`).
  const target = String(state.legacyArchiveEntryId || "").trim();
  const recordPath = String(record?.path || "").trim();
  const attachedHere = !!recordPath && attached.path === recordPath && attached.caseId === target;
  if (noteEl) {
    const parts = [recordNoteText(record), _recordNameNote];
    if (attachedHere) parts.push(recordAttachedNote({ caseId: attached.caseId, bytes: record?.bytes }));
    noteEl.textContent = parts.filter(Boolean).join(" · ");
    noteEl.classList.toggle("is-attached", attachedHere);
  }
  const attachBtn = $("btn-bt-record-attach");
  if (attachBtn) {
    const hasFile = !!recordPath && !record?.active;
    attachBtn.disabled = !hasFile || !target || attachedHere;
    attachBtn.title = attachedHere
      ? `Bu kayıt zaten vaka ${attached.caseId} arşivinde`
      : target
        ? `Kaydı vaka arşivine iliştir · hedef: ${target}`
        : "Önce taramayı analiz edip arşive kaydedin — kayıt o vakaya iliştirilir";
  }
  const targetEl = $("bt-record-target");
  if (targetEl) {
    targetEl.textContent = target
      ? `hedef: vaka ${target}`
      : "hedef yok — önce taramayı arşive kaydedin";
  }
}

function stopRecordPoll() {
  if (_recordTimer) {
    clearInterval(_recordTimer);
    _recordTimer = null;
  }
}

function applyRecordStatus(st) {
  // Birleştirme TEK kuraldan (`sessionRecord.mergeRecordStatus`): Rust kaydı
  // kapatınca yolu raporlamaz, yerelde bilinen dosya "durdu" olarak korunur —
  // yoksa "Bitir ve Kaydet" sonrası otomatik iliştirmenin hedefi olmazdı.
  // Durum OTURUMA yazılır: CANLI 3D aynı kaydı görür (`SESSION_EVENTS.RECORD`).
  SESSION.setRecord(mergeRecordStatus(SESSION.record(), st));
  renderRecord();
  // CANLI 3D satırı PANEL BAĞLI OLMASA DA gerçek durumu gösterir: oturum
  // durumu (Rust) tek kaynaktır — "kayıt yok" diyen satır ile Rust'ta açık
  // kayıt arasında fark kalmaz.
  applyRecordRow(SESSION.record(), { connected: !!_linkState.connected });
  const active = !!SESSION.record()?.active;
  if (active) {
    if (!_recordTimer) _recordTimer = setInterval(() => void refreshRecordStatus(), 1000);
  } else {
    stopRecordPoll();
  }
}

async function refreshRecordStatus() {
  if (!isTauriRuntime()) return;
  try {
    applyRecordStatus(await linkRecordStatus());
  } catch (e) {
    console.warn("[link] kayıt durumu:", e);
  }
}

/**
 * Oturum kaydını başlatır — İKİ panel de (CİHAZ BAĞLANTISI ve CANLI 3D) bu
 * fonksiyonu çağırır: kayıt durumu tek oturumda tutulur, ikinci bir kayıt
 * yolu yoktur.
 *
 * `meta`: KAYIT KÜNYESİ (0.4.531) — kayıt anındaki alan eşlemesi/birim/çerçeve.
 * Rust künyeye yazar, oynatma ilk tercih olarak okur; verilmezse künye eskisi
 * gibi yalnız taşıma/port taşır.
 *
 * `meta.promptName:false` künyeye YAZILMAZ: yalnız AD PENCERESİ kapısıdır
 * (yeniden bağlanma kaydı sessizce sürdürür). Ad sorusu TEK YERDE, burada
 * yönetilir — CANLI 3D · ARAÇLAR düğmesi · panel kapalı delegasyon aynı kapıdan
 * geçer; panele/bağlantıya ikinci bir soru yolu yazılmaz.
 *
 * @param {{fieldRoles?:object|null, unit?:string|null, frame?:object|null,
 *   mappingKey?:string|null, promptName?:boolean}} [meta]
 * @returns {Promise<{ok:boolean, text:string, status?:object, reason?:string}>}
 */
export async function startSessionRecording(meta = {}) {
  if (!_linkState.connected) {
    const text = "Oturum kaydı için önce cihaza bağlanın";
    setStatus(text);
    return { ok: false, reason: "offline", text };
  }
  // ÇİFT BAŞLATMA YOK: panel bağlı değilken ARAÇLAR düğmesi + belge delegasyonu
  // aynı tıklamada iki kez çağırabiliyor; ikinci çağrı kaydı kapatıp yenisini
  // açardı (ve ad penceresi yanlış dosyaya yazılırdı). Bağlantısız deneme
  // pencereyi TÜKETMEZ (kapı bağlantı kontrolünden SONRA).
  const startedAt = Date.now();
  if (startedAt - _recordStartAt < RECORD_START_GUARD_MS) {
    return { ok: false, reason: "busy", text: "kayıt başlatma zaten sürüyor" };
  }
  _recordStartAt = startedAt;
  try {
    // ÇÖZÜM İZLERİ: eksik alan VARSAYILANDAN (bağlı cihazın kayıtlı profili)
    // tamamlanır. Otomatik başlatma boş `meta` ile gelir; künye yine doludur.
    const base = resolveRecordCues({
      transport: _linkState.transport || transport(),
      port: _linkState.port || "",
      deviceName: _linkState.deviceName || "",
      savedRoles: savedFieldRoleMaps(),
      savedProfiles: savedDeviceProfiles(),
    });
    const cues = {
      fieldRoles: meta.fieldRoles ?? base.fieldRoles,
      unit: meta.unit ?? base.unit,
      mappingKey: meta.mappingKey ?? base.mappingKey,
      frame: meta.frame ?? base.frame,
    };
    const st = await linkRecordStart(
      _linkState.transport || transport(),
      _linkState.port || "",
      _linkState.baud || baudValue() || null,
      cues
    );
    applyRecordStatus(st);
    // YENİ KAYIT = YENİ AD: önceki oturumun ad cümlesi yeni kayda taşınmaz.
    _recordNameNote = "";
    SESSION.clearRunCase(); // yeni kayıt = yeni tur; önceki vakanın kaydı karışmaz
    const text = `Oturum kaydı başladı — ${recordStatusText(SESSION.record())}`;
    setStatus(text);
    logLine(`[link] oturum kaydı açıldı: ${st?.path || "?"}`);
    // AD PENCERESİ (TEK YER): kayıt HANGİ yüzeyden başlarsa başlasın (CANLI 3D
    // "Kaydı başlat" · ARAÇLAR düğmesi · panel kapalı delegasyon) ad burada
    // sorulur. Kayıt akışını KİLİTLEMEZ (beklemeden açılır).
    if (meta.promptName !== false) void promptRecordingName();
    return { ok: true, text, status: SESSION.record() };
  } catch (e) {
    console.warn("[link] kayıt başlatılamadı:", e);
    const text = `Oturum kaydı: ${e instanceof Error ? e.message : String(e)}`;
    setStatus(text);
    return { ok: false, reason: "error", text };
  }
}

/**
 * CANLI BAĞLANTI BAŞLAYINCA operatöre kaydın ADINI sorar.
 *
 * Neden burada: kayıt cihaza bağlanınca OTOMATİK açılıyor (ham baytlar anında
 * diske yazılır) ve dosya adı yalnız cihaz damgasıdır. Ad penceresi kayıt
 * başladıktan hemen sonra açılır; yazım kaydı DURDURMAZ/kilitlemez.
 *
 * "Hayır" (ya da boş girdi) → kayıt TARİH VE SAATLE adlandırılır
 * (`recordNameFallback`, `gg.aa.yyyy ss:dd`). Ad tek depoya gider: kaydın
 * yanındaki analiz notu (`saveDeckRecordingName`) — ikinci ad deposu yok.
 *
 * Yeniden bağlanmada ÇAĞRILMAZ: kayıt zaten açık ve ad verilmiş olabilir.
 *
 * @returns {Promise<{answer:object, saved:object}|null>}
 */
async function promptRecordingName() {
  const state = recordNamePromptState(SESSION.record());
  if (!state.show) return null;
  const pending = openRecordNameDialog({ state });
  // HIZLI AD: son kullanılan adlar kitaplıktan (analiz notu = TEK depo) okunur.
  // Pencere bu taramayı BEKLEMEZ; adlar tarama bitince düğme olur.
  void (async () => {
    try {
      const library = await sessionRecordingLibrary();
      // Gizli adlar süzülür (tek kaynak: `hiddenRecordNames`); × basılınca ad
      // kalıcı olarak gizlenir ve liste yeniden basılır (boşalan yer dolar).
      fillRecordNameChoices(library?.recent, {
        hidden: hiddenRecordNames(),
        onHide: (name) => rememberHiddenRecordName(name),
      });
    } catch (err) {
      // Kitaplık okunamazsa öneri yok — pencere yine çalışır (ad uydurulmaz).
      console.warn("[link] son adlar okunamadı:", err);
    }
  })();
  const answer = await pending;
  const saved = await saveDeckRecordingName({
    path: state.path,
    fileName: state.fileName,
    name: answer.name,
  });
  _recordNameNote = recordNameResultText(answer, saved);
  logLine(`[link] kayıt adı: ${answer.name}${saved?.ok ? " (diske yazıldı)" : " (yazılamadı)"}`);
  renderRecord();
  // Ad değişimi TEK olayla duyurulur (KAYIT ANALİZİ listesi tazelenir).
  const EventCtor = globalThis.CustomEvent;
  if (saved?.ok && typeof EventCtor === "function" && typeof globalThis.document?.dispatchEvent === "function") {
    globalThis.document.dispatchEvent(
      new EventCtor("recording-deck:renamed", { detail: { name: saved.name, path: state.path } }),
    );
  }
  return { answer, saved };
}

/**
 * KAYIT SÜRERKEN bilinen yön işareti ekler (künye `cues.headings`).
 *
 * Kaydın akışında bağımsız yön kanalı yok; gerçek referansı operatör verir.
 * Metin TEK kaynaktan (`live/headingReference.headingReferenceNoteText`).
 *
 * @param {number} headingDeg — 0..360 (bilinen yön; kuzey = 0)
 * @param {string|null} [note]
 * @returns {Promise<{ok:boolean, count:number, text:string}>}
 */
export async function markRecordHeadingReference(headingDeg, note = null, measuredDeg = null) {
  if (!isTauriRuntime()) {
    return { ok: false, count: 0, text: "bilinen yön işareti masaüstünde kaydedilir (tarayıcıda değil)" };
  }
  try {
    const count = Number(await linkRecordHeadingRef(headingDeg, note, measuredDeg)) || 0;
    logLine(`[link] bilinen yön işareti: ${headingDeg}° (kayıtta ${count} adet)`);
    return { ok: true, count, text: headingReferenceNoteText(count) };
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    return { ok: false, count: 0, text: `bilinen yön kaydedilemedi: ${text}` };
  }
}

/**
 * PANEL HİÇ AÇILMADAN bilinen yön damgası: girdi/aralık/ana yön aynı yoldan
 * (`device/recordMark`), açık kayıt kapısı Rust oturum yansımasından okunur.
 * Ölçülen açı panelde hesaplandığı için burada YOKTUR (`null`) — uydurulmaz.
 *
 * @returns {Promise<{ok:boolean, reason:string|null, count:number, text:string}>}
 */
export async function markSessionHeadingReference() {
  return markRecordedHeading({
    active: SESSION.record()?.active === true,
    mark: markRecordHeadingReference,
  });
}

/**
 * Yakalanan objeyi AÇIK kaydın künyesine yazar (`cues.captures`).
 *
 * Etiket panelde kurulur; burada yalnız taşınır. Tarayıcıda (tablet) kayıt
 * masaüstünde yazıldığı için komut gönderilmez — çağıran satırda söylenir.
 */
export async function markRecordCapture(tag = null) {
  if (!isTauriRuntime()) {
    return { ok: false, count: 0, text: "yakalama künyesi masaüstünde yazılır (tarayıcıda değil)" };
  }
  if (!tag || !Number.isFinite(Number(tag.atMs))) {
    return { ok: false, count: 0, text: "yakalama etiketi zaman taşımıyor — künyeye yazılmadı" };
  }
  try {
    const count = Number(await linkRecordCapture(tag)) || 0;
    logLine(`[link] yakalama künyeye yazıldı (kayıtta ${count} adet)`);
    return { ok: true, count };
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    return { ok: false, count: 0, text: `yakalama künyeye yazılamadı: ${text}` };
  }
}

/**
 * Oturum kaydını durdurur ve (bu turun vaka kaydı varsa) otomatik iliştirir.
 * CANLI 3D da bu yolu çağırır — "durdur" sonrası iliştirme kuralı tek yerde.
 *
 * @returns {Promise<{ok:boolean, text:string, bytes?:number, status?:object}>}
 */
export async function stopSessionRecording() {
  try {
    const st = await linkRecordStop();
    applyRecordStatus(st);
    const bytes = Number(SESSION.record()?.bytes ?? st?.bytes) || 0;
    const text =
      bytes > 0
        ? `Oturum kaydı durdu — ${recordStatusText(SESSION.record())}`
        : "Oturum kaydı durdu — bu oturumda bayt gelmedi";
    setStatus(text);
    logLine(`[link] oturum kaydı kapandı: ${bytes} bayt`);
    // Kayıt DURDURULDU: bu turun vaka kaydı zaten varsa (ör. tarama ortasında
    // "Analiz Et") kayıt beklemeden iliştirilir — "Bitir" beklenmez.
    if (SESSION.runCaseId() && bytes > 0) {
      await autoAttachRecordingToCase({ caseId: SESSION.runCaseId(), record: st, refresh: false });
    }
    return { ok: true, text, bytes, status: SESSION.record() };
  } catch (e) {
    console.warn("[link] kayıt durdurulamadı:", e);
    const text = `Oturum kaydı: ${e instanceof Error ? e.message : String(e)}`;
    setStatus(text);
    return { ok: false, text };
  }
}

/**
 * BÖLÜT DÖNÜŞÜ: açık kaydı Rust'ta SATIR SINIRINDA kapatır, yenisini açar.
 *
 * Neden `stop` + `start` değil: ham bayt yazıcıya akıyor; iki komut arasında
 * gelen baytlar kaybolur ve satır ortasında kesilir. `link_record_rotate` tek
 * kilidin altında keser, kalan baytları yeni dosyanın başına taşır.
 *
 * Izgara dondurma ve tespit defteri PANELDE kalır — bu fonksiyon onlara
 * dokunmaz (aynı cisim yeni bölütte "yeni" sayılmasın).
 *
 * @param {{reason?:string, trigger?:object|null}} [input]
 * @returns {Promise<{ok:boolean, text:string, status?:object}>}
 */
export async function rotateSessionRecording({ reason = "bölüt dönüşü", trigger = null } = {}) {
  try {
    const st = await linkRecordRotate(reason, trigger);
    applyRecordStatus(st);
    const segment = Number(st?.segmentIndex) || 0;
    const text = `Bölüt ${segment || "?"} açıldı — ${recordStatusText(SESSION.record())}`;
    setStatus(text);
    logLine(`[link] bölüt dönüşü (${reason}): ${st?.path || "?"}`);
    return { ok: true, text, status: SESSION.record() };
  } catch (e) {
    console.warn("[link] bölüt dönüşü yapılamadı:", e);
    const text = `Bölüt dönüşü: ${e instanceof Error ? e.message : String(e)}`;
    setStatus(text);
    return { ok: false, text };
  }
}

/**
 * Duran oturum kaydını AÇIK vaka arşiv kaydına iliştirir.
 *
 * Vaka klasörü (`case_package.json` + `session_record.bin`) tek yerde kalır:
 * kayıt arşivle birlikte taşınır ve bütünlük hash'ine girer. Kayıt sürerken
 * iliştirme sunulmaz (Rust de reddeder) — yarım dosya arşive girmez.
 */
async function attachRecordingToArchive() {
  const record = SESSION.record();
  const path = String(record?.path || "").trim();
  if (!path) {
    setStatus("İliştirilecek oturum kaydı yok — önce bir kayıt başlatıp durdurun");
    return;
  }
  if (record?.active) {
    setStatus("Oturum kaydı sürüyor — iliştirmek için önce durdurun");
    return;
  }
  const id = String(state.legacyArchiveEntryId || "").trim();
  if (!id) {
    setStatus("Önce taramayı analiz edip arşive kaydedin — kayıt o vakaya iliştirilir");
    return;
  }
  try {
    setStatus("Oturum kaydı arşive iliştiriliyor…");
    const entry = await attachSessionRecord(id, path);
    const bytes = Number(entry?.sessionRecordBytes || entry?.session_record_bytes) || 0;
    SESSION.markAttached(id, path);
    renderRecord();
    setStatus(`Oturum kaydı arşive iliştirildi — ${bytes} bayt · vaka ${id}`);
    logLine(`[link] oturum kaydı arşive eklendi · ${id} · ${bytes} bayt`);
    try {
      const { refreshArchiveList } = await import("./archive.js");
      await refreshArchiveList();
    } catch (err) {
      console.warn("[link] arşiv listesi tazelenemedi:", err);
    }
  } catch (e) {
    console.warn("[link] kayıt iliştirilemedi:", e);
    setStatus(`Oturum kaydı iliştirilemedi: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Tarama bittiğinde oturum kaydını O TURUN vaka kaydına OTOMATİK iliştirir.
 *
 * Operatör kuralı: "Bitir ve Kaydet" sonrası ek düğme basılmaz. Karar TEK
 * yerde (`sessionRecord.recordAttachDecision`): burada yalnız durum tazeleme,
 * Tauri çağrısı, tekrar kopyalama koruması ve durum metni var. Yalnız bu
 * oturumda başlatılmış, DURMUŞ ve bayt taşıyan kayıt iliştirilir; kayıt açıkken
 * (yarım dosya) veya vaka kaydı oluşmadıysa hiçbir şey kopyalanmaz ve bu
 * durum satırında söylenir.
 *
 * @param {{caseId?:string, record?:object, attach?:Function, refresh?:boolean}} [opts]
 *   `record`/`attach` yalnız canlı kontrol içindir (varsayılan: panel durumu + Tauri).
 * @returns {Promise<{attached:boolean, reason:string, caseId:string, bytes?:number}>}
 */
export async function autoAttachRecordingToCase({ caseId, record, attach, refresh = true } = {}) {
  const id = String(caseId ?? state.legacyArchiveEntryId ?? "").trim();
  // Durum bayatsa karar yanlış çıkar: "Bitir" Rust tarafında kaydı kapatır ama
  // panel bir sonraki yoklamaya kadar "açık" sanabilir → önce tazele.
  // `record` VERİLMEZSE panel durumu okunur; `null` verilirse "kayıt yok" demektir
  // (ikisi karışmamalı: yoksa eski bir oturumun kaydı yeni vakaya iliştirilirdi).
  if (refresh && record === undefined) await refreshRecordStatus();
  // Enjekte edilen durum (canlı kontrol / test yuvası) panel durumu sayılır:
  // not satırı ve düğme durumu aynı gerçeği göstersin.
  const current =
    record === undefined
      ? SESSION.record()
      : record === null
        ? null
        : SESSION.setRecord(mergeRecordStatus(SESSION.record(), record));
  const { attach: should, reason } = recordAttachDecision({
    record: current,
    caseId: id,
    attached: SESSION.attached(),
  });
  if (!should) {
    // Atlama sessiz kalmaz: yalnız bu turda kayıt VARKEN anlamlı sebepler yazılır
    // (hiç kayıt başlatılmadıysa gürültü üretilmez — kayıt yok, iş yok).
    if (reason === "active" || reason === "empty") setStatus(recordAttachText({ reason, caseId: id }));
    return { attached: false, reason, caseId: id };
  }
  const path = String(current?.path || "").trim();
  try {
    const entry = await (attach || attachSessionRecord)(id, path);
    const bytes =
      Number(entry?.sessionRecordBytes || entry?.session_record_bytes) || Number(current?.bytes) || 0;
    SESSION.markAttached(id, path);
    renderRecord();
    setStatus(recordAttachText({ reason: "ready", caseId: id, bytes }));
    logLine(`[link] oturum kaydı taramayla birlikte arşive eklendi · ${id} · ${bytes} bayt`);
    try {
      const { refreshArchiveList } = await import("./archive.js");
      await refreshArchiveList();
    } catch (err) {
      console.warn("[link] arşiv listesi tazelenemedi:", err);
    }
    return { attached: true, reason: "ready", caseId: id, bytes };
  } catch (e) {
    console.warn("[link] oturum kaydı otomatik iliştirilemedi:", e);
    setStatus(`Oturum kaydı iliştirilemedi: ${e instanceof Error ? e.message : String(e)}`);
    return { attached: false, reason: "error", caseId: id };
  }
}

// ── Canlı ısı haritası — tarama sürerken 2D haritayı besler ──
const LIVE_HEAT_MIN_MS = 300;

function heatAccumulator() {
  // Eşleme biriktiricinin KURULUMUNDA verilir; eşleme değişince `_heatAcc`
  // sıfırlanır (aşağıdaki `persistFieldRoles`) — ikinci bir eşleme yolu yok.
  if (!_heatAcc) {
    _heatAcc = createLiveHeatAccumulator({
      fieldRoles: currentFieldRoles(),
      unit: coordUnitValue(),
      ...LIVE_MAP_MODE,
    });
  }
  return _heatAcc;
}

// ── HİBRİT veri köprüsü ──
// Ham akış HİBRİT'in veri-yerlisi ızgarasına METRE uzayında verilir
// (`legacyRowsToMeterPoints`): ısı haritasının piksel ölçeği oraya taşınmaz.
let _meterPoints = { count: -1, points: [], positionNote: "", positionShortNote: "" };

// ── KALİBRASYONLU CİHAZ KONUMU ──
// İki kaynak: (1) `shared/positionCalibration.json` (dosya), (2) oturum içi
// kimlik koşumunun ölçümü (`setDevicePositionCalibration`). İkisi de AYNI
// sözleşmeye çevrilir (`device/positionTrack`); ayrı okuma yolu yoktur.
const POSITION_CALIBRATION_NONE = Object.freeze({
  ok: false,
  code: "no-calibration",
  reason: "konum kalibrasyonu yok — shared/positionCalibration.json okunmadı",
  calibration: null,
  source: "none",
});
let _positionCalibration = { ...POSITION_CALIBRATION_NONE };
let _measuredTrack = { count: -1, result: null };

/**
 * Oturum içi kimlik koşumunun KONUM ÖLÇÜMÜNÜ çalışma zamanına bağla.
 *
 * Ölçüm geçmediyse (kapı/anlam yok) kalibrasyon TEMİZLENİR: eski bir ölçüm
 * yeni koşumun sonucu gibi kullanılmaz.
 *
 * @param {object|null} measured — `positionCalibration.calibratePosition` çıktısı
 * @returns {object} kalibrasyon durumu
 */
export function setDevicePositionCalibration(measured) {
  const payload = calibrationFromMeasurement(measured);
  _positionCalibration = payload
    ? {
      ok: true,
      code: "measured",
      reason: measured?.reason || "konum kalibrasyonu: kimlik koşumu",
      calibration: payload,
      source: "identity",
    }
    : {
      ...POSITION_CALIBRATION_NONE,
      reason: measured?.reason || POSITION_CALIBRATION_NONE.reason,
      source: "identity",
    };
  _measuredTrack = { count: -1, result: null };
  return { ..._positionCalibration };
}

/**
 * Kalibrasyonu `shared/positionCalibration.json`ten oku (varsa).
 *
 * Dosya yok/bozuksa durum "kalibrasyon yok" olur; oturum içi ölçüm varsa o
 * KORUNUR (dosya yokluğu, geçerli kimlik ölçümünü silmez).
 *
 * @returns {Promise<object>} kalibrasyon durumu
 */
export async function refreshPositionCalibration() {
  const loaded = await loadPositionCalibration();
  if (loaded.ok) {
    _positionCalibration = {
      ok: true,
      code: "measured",
      reason: loaded.reason,
      calibration: loaded.calibration,
      source: loaded.source,
    };
  } else if (_positionCalibration.source !== "identity" || _positionCalibration.ok !== true) {
    _positionCalibration = { ...loaded };
  }
  _measuredTrack = { count: -1, result: null };
  return { ..._positionCalibration };
}

/** KALİBRASYON DURUMU (panel/rapor okur; kopya döner). */
export function devicePositionCalibrationState() {
  return { ..._positionCalibration };
}

/**
 * KALİBRASYONLU sensör izi — "cihaz nerede" sorusunun tek cevabı.
 *
 * Kalibrasyon yoksa HİÇ satır çözülmez (pahalı yol kapalı) ve 0 nokta döner.
 * Kalibrasyon varsa satırlar `devicePositionTrack`e verilir: kapı `measured`
 * demezse yine 0 nokta. Izgara/harita noktaları (`deviceMeterPoints`) AYRI
 * kalır — bu iz yalnız ölçülmüş konumdur.
 *
 * @returns {object} `device/positionTrack.devicePositionTrack` sonucu
 */
export function deviceMeasuredTrack() {
  if (!_positionCalibration.ok) {
    return {
      ok: false,
      code: "no-calibration",
      points: [],
      reason: _positionCalibration.reason || POSITION_CALIBRATION_NONE.reason,
      relative: true,
      evidence: null,
    };
  }
  const count = assembler().length();
  if (count === _measuredTrack.count && _measuredTrack.result) return _measuredTrack.result;
  const { columns, rows } = collectLegacyRows(assembler().values());
  const result = devicePositionTrack({
    rows,
    names: columns,
    calibration: _positionCalibration.calibration,
  });
  _measuredTrack = { count, result };
  return result;
}

/**
 * BU cihaz için doğrulanmış alan eşlemesi (yoksa boş nesne).
 *
 * Okuyan tek yer CANLI 3D'dir: kayıttan gelen satırları canlı akışla AYNI
 * eşlemeyle çözsün diye açılır. Eşlemenin kaynağı burasıdır (ısı haritası ve
 * ızgara köprüsü de aynı haritayı okur) — ikinci bir eşleme deposu yazmayın.
 *
 * @returns {Object} rol → akış alanı adı
 */
export function deviceFieldRoles() {
  return { ...currentFieldRoles() };
}

/** TANIM rollerinin serbest etiketleri (panel/teşhis okur; veri hattı değil). */
export function deviceFieldRoleLabels() {
  return { ...currentFieldRoleLabels() };
}

/**
 * CANLI 3D kanal seçicisinin TEK okuma arayüzü.
 *
 * Neden tek nesne: seçici üç şeye bakıyor (akıştaki alan adları · bu cihazın
 * kayıtlı eşlemesi · kaydın yazılacağı cihaz anahtarı). Üç ayrı okuma kapısı
 * açmak panelde ikinci bir "hangi cihaz" hesabı doğururdu.
 *
 * @returns {{fields:string[], roles:Object, deviceKey:string}}
 */
export function deviceChannelMap() {
  let fields = [];
  try {
    fields = profile().snapshot().fields.map((f) => String(f.name));
  } catch (_) {
    fields = [];
  }
  return { fields, roles: currentFieldRoles(), deviceKey: deviceKey() };
}

/**
 * Kanal eşlemesini YAZAR — tek yol `persistFieldRoles` (ikinci depo yok).
 *
 * Cihaz kimliği yoksa yazmaz (`persistDeviceProfile` cihazsız yazmıyordu):
 * kimliksiz eşleme başka cihaza uygulanabilir. Sonuç metni döner ki panel
 * kendi cümlesini kurmasın.
 *
 * @param {Record<string,string>} roles
 * @returns {Promise<{ok:boolean, text:string}>}
 */
export async function saveDeviceFieldRoles(roles) {
  const clean = normaliseFieldRoles(roles).roles;
  const key = deviceKey();
  if (!key) return { ok: false, text: "cihaz kimliği yok — eşleme kaydedilmedi" };
  await persistFieldRoles(clean);
  renderRoles();
  return { ok: true, text: rolesAssignmentText(clean, currentFieldRoleLabels()) || "eşleme silindi" };
}

/**
 * Bu oturumun ham akışından METRE uzayında ölçüm noktaları.
 *
 * Dönüşüm TEK yerde (`btStream.legacyRowsToMeterPoints`), alan eşlemesi ısı
 * haritasıyla AYNI kaynaktan (`currentFieldRoles`) uygulanır. Mesaj sayısı
 * değişmedikçe yeniden çözülmez (canlı akışta her tıklamada tam tarama yok).
 *
 * KONUM KAPISI (0.4.42x): çift eğim/yönelim çıksa bile noktalar ÜRETİLİR —
 * oynatma yolu (`liveStream.pointsFromRecordingBase64`) hep böyle çalışıyordu
 * ve operatör "harita modu"nu istedi: hücreler/boşluklar 3B'de görünsün.
 * Sebep `positionNote`ta yazılır; 2B cetvel metre gösterir (operatör kararı
 * 2026-11-17: "metre olarak gösterilemez" engeli kaldırıldı). Nokta üretmemek
 * ölçümü tamamen görünmez yapıyordu.
 *
 * @returns {Array<{x:number,y:number,z:number|null,magnetic:number}>}
 */
/**
 * Canlı adım izi yeniden kurma aralığı (satır; 18 Hz'de ≈ 1 s). İz bütün
 * satırlardan kurulur (15 570 satırda 117 ms ölçüldü): her yeni satırda
 * kurmak yerine bu kadar satırda bir; arada son iz çizilir.
 */
export const LIVE_TRACK_EVERY_ROWS = 18;

/** Canlı iz kurulamadığı turda (son iz gösterilirken) nota eklenen cümle. */
export const LIVE_TRACK_STALE_NOTE = "iz bu turda kurulamadı — son iz gösteriliyor";

/**
 * CANLI İZ IZGARASI: kayıt yolunun aynısı (`localizeRows` → `trackGridPoints`,
 * canlı kip). İz HİÇ kurulamadıysa `null` (sıra ızgarasına düşülür). Bir kez
 * kurulduysa sonraki turda kurulamasa da SON İZ döner (`stale`): harita iz ↔
 * sıra ızgarası arasında gidip gelmesin (ölçüldü: bazı kayıtlarda iz 63 turun
 * 6'sında kuruluyor).
 *
 * @param {{rows:Array, cols:object|null, headingOf:Function|null, last:object|null}} input
 */
export function liveTrackPoints({ rows = [], cols = null, headingOf = null, last = null } = {}) {
  if (!cols) return last ? { ...last, stale: true } : null;
  if (last && rows.length - last.count < LIVE_TRACK_EVERY_ROWS) return last;
  const track = localizeRows({ rows, anchors: [], measurements: [] });
  const grid = track?.ok === true
    ? trackGridPoints({
      rows,
      track,
      signalOf: (row) => legacyRowMagnitude(row, cols),
      vectorOf: (row) => legacyRowVector(row, cols),
      headingOf,
      live: true,
    })
    : null;
  if (grid?.ok) {
    // BOŞLUK (fark kenarı) kayıt yoluyla AYNI hesap: HAM satırlar + ölçülmüş
    // iz düğümleri (`liveStream`). Hücre medyanlarından (0,5 m'de bir nokta)
    // hesaplamak yapay sahada belirgin boşluğu 3/6 buluyordu — ham satırla 6/6.
    const diffVoid = diffVoidsFromKnots({
      values: rows.map((row) => legacyRowMagnitude(row, cols)),
      gyros: rows.map((row) => {
        const vector = legacyRowVector(row, cols);
        return vector ? Math.hypot(...vector) : null;
      }),
      knots: grid.points
        .filter((p) => p.filled !== true && Number.isInteger(p.row))
        .map((p) => ({ row: p.row, x: p.x, y: p.y })),
    });
    return { count: rows.length, points: grid.points, note: grid.note, shortNote: grid.shortNote, stale: false, diffVoid };
  }
  // Kurulamadı: son iz (varsa) korunur; yeniden deneme yine aralıkla.
  return last ? { ...last, count: rows.length, stale: true } : null;
}

export function deviceMeterPoints({ frame = null, frameSource = "operator", box = null, fixedDevice = false } = {}) {
  // SABİT CİHAZ (`fixedDevice`): sensör el ile taranıyor, cihazın yeri sabit.
  // Sensörün adım izi (accel + pusula) cihaz konumu diye KULLANILMAZ:
  // `liveTrackPoints` atlanır, ölçülmüş konum çifti yolu da kullanılmaz; noktalar
  // yalnız sıra ızgarasından gelir. Varsayılan `false` eski davranışı korur.
  const count = assembler().length();
  // Operatör metrajı önbellek ANAHTARINA girer: EN/BOY değişince sıra ızgarası
  // yeniden kurulur (yoksa ızgara eski metrajda kalırdı).
  const frameKey =
    frame && Number(frame.widthM) > 0 && Number(frame.lengthM) > 0
      ? `${Number(frame.widthM)}x${Number(frame.lengthM)}:${frameSource}`
      : "";
  // Anketin 4 noktalı kutusu (`live/surveyScan.surveyBox`) da önbellek anahtarına
  // girer: kutu değişince konum izi yeniden süzülür.
  const boxKey = box
    ? `|box:${box.minX},${box.minY},${box.maxX},${box.maxY}`
    : "";
  const fullKey = frameKey + boxKey + (fixedDevice ? "|fixed" : "");
  if (count === _meterPoints.count && fullKey === (_meterPoints.frameKey || "")) {
    return _meterPoints.points;
  }
  // Sıra ızgarası biçimi İLK TURDAN korunur (kural: `live/stepGrid.resolveStepGridShape`;
  // akış sıfırlanınca `_meterPoints` yeniden kurulur → dondurma da sıfırlanır).
  let stepShape = _meterPoints.shape || null;
  const { columns, rows } = collectLegacyRows(assembler().values());
  const roles = currentFieldRoles();
  const mapped = Object.keys(roles).length > 0 ? applyFieldRoles(columns, roles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  // KONUM KAYNAĞI kapısı: çift konum değilse nokta ÜRETİLMEZ ve sebep saklanır
  // (`devicePositionNote`) — haritayı boşuna çizmek "yapı" uydururdu.
  const { evidence } = legacyPositionEvidence(shown, rows, { unit: coordUnitValue() });
  // Çizim kararı TEK yerde (`positionDrawPolicy`): kapı reddetse de nokta üretilir.
  const policy = positionDrawPolicy(evidence);
  let points = [];
  let positionNote = policy.note;
  let positionShortNote = policy.shortNote;
  // KONUM ÇİFTİ KONUM DEĞİLSE (kapı reddetti) noktalar çifte göre DEĞİL tarama
  // sırasına yerleştirilir (`live/stepGrid.js`): çiftin salınımı 1 000+ noktayı
  // aynı lekeye çökertiyordu, 3B'de hiçbir şey görünmüyordu. Istek sıra
  // ızgarasıdır — metre iddiası metinde kapatılır, eşik değişmez.
  // ÖNCE ADIM İZİ (kayıt yoluyla aynı kural): iz varsa her okuma izin X/Y'sine
  // oturur — boşluk (fark kenarı) ancak ölçülmüş konumda çizilir. İz yoksa
  // (duruş, adım algılanmadı) sıra ızgarasına düşülür.
  let liveTrack = fixedDevice ? null : (_meterPoints.track || null);
  if (!fixedDevice && policy.drawPoints && evidence?.ok === false) {
    liveTrack = liveTrackPoints({
      rows,
      cols: resolveLegacyFieldColumns(shown),
      headingOf: compassHeadingOf(columns, roles),
      last: liveTrack,
    });
  }
  if (liveTrack) {
    points = liveTrack.points;
    positionNote = [positionNote, liveTrack.note, liveTrack.stale ? LIVE_TRACK_STALE_NOTE : ""].filter(Boolean).join(" · ");
    positionShortNote = [positionShortNote, liveTrack.shortNote].filter(Boolean).join(" · ");
  } else if (policy.drawPoints && (fixedDevice || evidence?.ok === false)) {
    const stepIndex = findStepColumn(rows);
    const cols = resolveLegacyFieldColumns(shown);
    const grid = stepGridPoints({
      rows,
      stepIndex,
      // SİNYAL = |B| (üç eksen → hypot), TEK kaynak `btStream.legacyRowMagnitude`.
      // Tek eksen (`bx`) sinyal verildiğinde aynı kayıtta tespit çıkmıyordu
      // (ölçüldü: bx 0 tespit · |B| 2 boşluk). Birim dönüşümü |B|'yi DEĞİŞTİRMEZ:
      // `deviceUnits.convertRowsForAnalysis` yalnız konum sütunlarını ölçekler.
      signalOf: cols ? (row) => legacyRowMagnitude(row, cols) : null,
      vectorOf: cols ? (row) => legacyRowVector(row, cols) : null,
      // Pusula (#7–#9): kırılma seviyelemesinin metal bayrağı (kayıt yoluyla aynı).
      headingOf: compassHeadingOf(columns, roles),
      // Canlı tur: yalnız KESİNLEŞMİŞ kırılma seviyelenir (nokta en çok bir kez kayar).
      breakLeveling: "settled",
      // Okuma ilk düştüğü hücrede KALIR (biçim baştan sabit, dolunca halka):
      // büyüyen biçim/kayan pencere tespitleri her turda gezdiriyordu.
      stable: true,
      valueIndex: -1,
      // Operatör metrajı verilmişse ızgara o EN/BOY içine kurulur.
      frame,
      frameSource,
      frozen: stepShape,
    });
    if (grid.ok) {
      if (!stepShape) stepShape = { colCount: grid.colCount, rowCount: grid.rowCount };
      // Anket kutusu varsa ızgara hücreleri o alanın içine yerleşir.
      points = fitStepGridToBox(grid.points, box);
      positionNote = [positionNote, grid.note].filter(Boolean).join(" · ");
      positionShortNote = [positionShortNote, grid.shortNote].filter(Boolean).join(" · ");
    }
  }
  // `LIVE_MAP_MODE`: dönüşüm katmanı kapıyı TEKRAR uygulamasın — eskiden
  // `policy.drawPoints` doğruydu ama alt katman boş dizi döndürdüğü için canlı
  // harita/3B yine boş kalıyordu (kapı iki yerde, tek karar değil).
  if (!points.length && policy.drawPoints && !fixedDevice) {
    points = legacyRowsToMeterPoints(shown, rows, { unit: coordUnitValue(), ...LIVE_MAP_MODE });
    // Anket kutusu konum izine doğrudan uygulanır; adım ızgarası yukarıda
    // kutuya yerleştirildiği için bu filtre ızgara noktalarını etkilemez.
    if (box) {
      points = points.filter(
        (p) => p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY,
      );
    }
  }
  _meterPoints = {
    count,
    frameKey: fullKey,
    points,
    // İlk turun sıra ızgarası biçimi (yukarıdaki dondurma kuralının durumu).
    shape: stepShape,
    // Canlı adım izi (son kurulan; akış sıfırlanınca düşer).
    track: liveTrack,
    // Tam cümle durum satırı/log için, kısa künye kart içindeki dar satırlar için.
    positionNote,
    positionShortNote,
  };
  return points;
}

/**
 * Canlı adım izinden çözülmüş fark kenarı boşlukları (çizilen noktalarla aynı
 * uzay). İz yoksa `null`: yüzey sıra ızgarasında boşluk çizmez, sebebi yazar.
 */
export function deviceDiffVoid() {
  return _meterPoints.track?.diffVoid ?? null;
}

/**
 * Canlı haritanın neden çizilmediği (konum kaynağı reddedildiyse).
 * TEK metin kaynağı `positionSource`tur — panel kendi cümlesini kurmaz.
 */
export function devicePositionNote() {
  return _meterPoints.positionNote || "";
}

/**
 * Konum reddinin KISA hâli — kart içindeki dar satırlar (`#live-frame-note`,
 * `#live-plan-note`) bunu okur; sayılar aynı ölçümden, ikinci hesap yok.
 */
export function devicePositionShortNote() {
  return _meterPoints.positionShortNote || "";
}

async function renderLiveHeat() {
  _heatLastRender = Date.now();
  const points = heatAccumulator().update(assembler());
  if (!points.length) return;
  const coverage = currentCoverage();
  const style = heatStyle();
  try {
    // undergroundOnly: false — yüzey manyetik taraması; z bilinçli olarak y ile
    // eşlenir (heatmap dikey eksen etiketleri z aralığından okunur).
    // bounds: matris alanı — atlanan kenar kareler ancak tam alan çizilirse görünür.
    // palette/thresholdContour: cihazın kendi programının görünümü (gökkuşağı +
    // eşik üstü kontur); "votex" seçilirse simetrik yeşil zeminli görünüm.
    // Ağır masaüstü modülü istek anında çözülür (saha kipinde hiç inmez).
    const { renderCsvHeatmap } = await import("../viewer/csvOverlay.js");
    renderCsvHeatmap(
      { points, pointCount: points.length },
      {
        undergroundOnly: false,
        palette: style,
        thresholdContour: style === "device",
        ...(coverage ? { bounds: coverage.fieldPx } : {}),
      }
    );
  } catch (e) {
    console.warn("[bt] canlı harita:", e);
  }
  drawScanGuideLayer(points, coverage);
}

/** Matris kapsaması — panel matris/alan girdilerine göre atlanan kareleri hesaplar. */
function currentCoverage() {
  const points = heatAccumulator().update(assembler());
  if (!points.length) return null;
  const rows = Number($("legacy-dik-matrix-rows")?.value) || 0;
  const cols = Number($("legacy-dik-matrix-cols")?.value) || 0;
  const { xMeters, yMeters } = readFieldOptions();
  return computeScanCoverage(points, { rows, cols, xMeters, yMeters });
}

/**
 * Yürüyüş izi + ziyaret edilmemiş kare katmanı — heatmap'in üzerine çizilir.
 * Atlanan kareler kırmızı kesikli çerçeve, iz mavi çizgi; başlangıç yeşil,
 * güncel konum beyaz halka. Uydurma ölçüm üretilmez.
 */
function drawScanGuideLayer(points, coverage) {
  const canvas =
    document.getElementById("split-heatmap-canvas") || document.getElementById("csv-heatmap-canvas");
  const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
  if (!ctx || !points?.length) return;
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return;

  const b = coverage ? coverage.fieldPx : computeBounds(points);
  const sx = b.xMax - b.xMin || 1;
  const sy = b.yMax - b.yMin || 1;
  const mapX = (x) => ((x - b.xMin) / sx) * w;
  const mapY = (y) => ((y - b.yMin) / sy) * h;

  if (coverage) {
    const cellW = w / coverage.cols;
    const cellH = h / coverage.rows;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(226, 58, 58, 0.65)";
    ctx.fillStyle = "rgba(226, 58, 58, 0.10)";
    for (const cell of coverage.unvisited) {
      const x = cell.col * cellW;
      const y = cell.row * cellH;
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, cellW - 1), Math.max(0, cellH - 1));
    }
    ctx.restore();
  }

  const trail = heatPointsToTrail(points, 2);
  if (trail.length > 1) {
    ctx.save();
    ctx.strokeStyle = "rgba(126, 225, 255, 0.8)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    trail.forEach((p, i) => {
      const x = mapX(p.x);
      const y = mapY(p.y);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = "rgba(126, 225, 255, 0.55)";
    for (const p of trail) ctx.fillRect(mapX(p.x) - 1.5, mapY(p.y) - 1.5, 3, 3);
    ctx.restore();
  }

  const first = trail[0];
  const lastPoint = trail[trail.length - 1];
  if (first) {
    ctx.fillStyle = "rgba(62, 220, 140, 0.9)";
    ctx.fillRect(mapX(first.x) - 2.5, mapY(first.y) - 2.5, 5, 5);
  }
  if (lastPoint) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mapX(lastPoint.x), mapY(lastPoint.y), 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function scheduleLiveHeat() {
  if (_heatTimer) return;
  const wait = Math.max(0, LIVE_HEAT_MIN_MS - (Date.now() - _heatLastRender));
  _heatTimer = setTimeout(() => {
    _heatTimer = null;
    renderLiveHeat();
  }, wait);
}

function clearLiveHeat() {
  for (const id of ["split-heatmap-canvas", "csv-heatmap-canvas"]) {
    const canvas = document.getElementById(id);
    const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

/**
 * `bt-data` yükünü (ham baytlar, base64) TEK yoldan işler.
 *
 * Rust `bt_link`/`serial_link` bildirimi buraya düşer: çerçeveler hem analiz
 * hattına hem CANLI SİNYAL hattına gider — süzme (12 sütun) ve gönderim eşiği
 * `device/magSignal`ta; burada ikinci bir kural yazılmaz, aynı baytlar iki
 * tüketiciye dağıtılır.
 */
function feedDevicePayload(payload) {
  if (payload.b64) {
    magSignalFeed().accept(assembler().pushBase64(payload.b64));
    // Aynı baytlar HAM döküme ve ALAN ENVANTERİNE de gider: protokolü
    // çözülemeyen cihazda tek okuma yolu budur (JSON birleştirici başarısız
    // olsa da veri ve alanlar durur).
    pushRawBytes(payload.b64);
    // Aynı bildirim teşhis satırına da gider: ham metin + ayrıştırılan alan
    // yan yana yazılır (bayt sayısı Rust'ın ölçtüğü `len`).
    noteRawFrame({ b64: payload.b64, len: payload.len });
    profile().pushBase64(payload.b64);
    scheduleProfile();
    scheduleRawDump();
  }
  // Sayaç + son veri + hız TEK yerde (oturum): panel ikinci kez saymaz.
  // Rust satır onarıcısı yarım satırı bekletirken `b64` BOŞ gelir; bildirim
  // yine de radyodan geldi (`len` ham boy), sağlık sayacı onu da sayar.
  if (payload.b64 || Number(payload.len) > 0) noteHealthData(payload.len, payload.rx_at_ms);
  updateStreamStatus();
  updateDumpStatus();
  scheduleLiveHeat();
}

// ── THERMAL anahtarı: 8×8 dizi (`bt-thermal`, Rust satır onarıcısından) ──
// Kare bileşiktir (her piksel son değeri + yaşı); kural `device/thermalView`.
// Çizim kare başına bir kez (requestAnimationFrame), olay hızına bağlı değil.
let _thermalLast = null;
let _thermalFrame = 0;

function renderThermal() {
  _thermalFrame = 0;
  const box = $("bt-thermal");
  if (!box || !_thermalLast) return;
  box.hidden = false;
  const summary = drawThermal($("bt-thermal-canvas"), _thermalLast);
  const text = $("bt-thermal-text");
  if (text) text.textContent = `${thermalText(summary)} · ${thermalFlatStatusText()}`;
}

function feedThermalPayload(payload) {
  if (!Array.isArray(payload?.pixels)) return;
  // Piksel başına sabit sapma (ölçülen: 10. piksel +4,6 °C) önce düzeltilir;
  // kutu ve TERMAL 3D aynı düzeltilmiş kareyi kullanır.
  const fixed = prepareThermalFrame(payload);
  _thermalLast = fixed;
  // Aynı kare TERMAL 3D sekmesinde zemine düşürülür (sekme kapalıyken de birikir).
  feedThermalGround(fixed);
  if (_thermalFrame) return;
  _thermalFrame = typeof requestAnimationFrame === "function"
    ? requestAnimationFrame(renderThermal)
    : (renderThermal(), 0);
}

/** Kopmada termal kutu gizlenir; sonraki bağlantıda ilk kareyle yeniden açılır. */
function clearThermal() {
  _thermalLast = null;
  const box = $("bt-thermal");
  if (box) box.hidden = true;
}

// SINAMA KAPISI (yalnız sınama; işaret yoksa HİÇBİR ŞEY kurulmaz): paketlenmiş
// kabukta WebView2 IPC köprüsü dondurulmuş (`__TAURI_INTERNALS__.invoke`
// yazılamaz, ölçüldü) → bağlantı kurulamadığı için `bt-data` dinleyicisi de
// kurulamıyor. Sayfa başında `__VOTEX_TEST_FEED__ === true` işaretini gören
// sınama HAM satırı AYNI çözücüye verir; üretimde bayrak yoktur.
if (globalThis.__VOTEX_TEST_FEED__ === true) {
  globalThis.__votexFeedDeviceRow = (text) => {
    const bytes = new TextEncoder().encode(String(text ?? ""));
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    feedDevicePayload({ b64: btoa(binary), len: bytes.length });
    return bytes.length;
  };
  // SINAMA: termal kare (Rust `bt-thermal` yükü: pixels + age).
  globalThis.__votexFeedThermal = (payload) => feedThermalPayload(payload);
  // SINAMA: cihazsız KAYIT BAŞLANGICI. Paketlenmiş kabukta IPC dondurulmuş
  // olduğu için gerçek bağlantı kurulamıyor; oysa Rust `link_record_start`
  // TAŞIMA İSTEMİYOR (yalnız dosya açar). Bu yüzden sınama yalnız bağlantı
  // DURUMUNU işaretler; kaydı gerçek Rust komutu açar, ad penceresi ve ad
  // yazımı üretim kodudur. Üretimde bayrak yoktur → hiçbir şey kurulmaz.
  globalThis.__votexTestConnect = () => {
    _linkState.connected = true;
    _linkState.transport = transport();
    _linkState.deviceName = "SINAMA · cihaz yok";
    setLinkUi({
      connected: true,
      transport: _linkState.transport,
      deviceName: _linkState.deviceName,
    });
    renderRecord();
    return { connected: _linkState.connected, transport: _linkState.transport };
  };
}

async function startListeners() {
  if (!isTauriRuntime()) return;
  try {
    const { listen } = await import("@tauri-apps/api/event");
    if (_unlistenData) { _unlistenData(); _unlistenData = null; }
    if (_unlistenLink) { _unlistenLink(); _unlistenLink = null; }
    if (_unlistenThermal) { _unlistenThermal(); _unlistenThermal = null; }
    _unlistenData = await listen("bt-data", (event) => feedDevicePayload(event?.payload || {}));
    _unlistenThermal = await listen("bt-thermal", (event) => feedThermalPayload(event?.payload || {}));
    _unlistenLink = await listen("bt-link", (event) => {
      if (event?.payload?.connected === false) {
        const reason = event?.payload?.reason;
        stopListeners();
        setLinkUi({ connected: false });
        // Rust kopmada kaydı kendisi kapatır; panel son durumu okur.
        void refreshRecordStatus();
        void maybeAutoArchive(reason ? `Cihaz bağlantısı koptu (${reason})` : "Cihaz bağlantısı koptu");
        // Otomatik yeniden bağlanma: hedef (son BAŞARILI bağlantı) varsa
        // deneme planlanır. Hedef yoksa (operatör elle kesti) deneme yapılmaz.
        scheduleReconnect(reason ? String(reason) : "cihaz koptu");
      }
    });
  } catch (e) {
    console.warn("[bt] olay dinleyicisi kurulamadı:", e);
  }
}

function stopListeners() {
  if (_unlistenData) { try { _unlistenData(); } catch (_) {} _unlistenData = null; }
  if (_unlistenLink) { try { _unlistenLink(); } catch (_) {} _unlistenLink = null; }
  if (_unlistenThermal) { try { _unlistenThermal(); } catch (_) {} _unlistenThermal = null; }
}

/**
 * Bağlantı satırı + düğme durumları (taşıma farkındalığı).
 *
 * Satır TAŞIMAYI, PORTU ve BAUD'u yazar — "bağlı" deyip hangi yolda olduğunu
 * söylememek operatörü yanıltırdı.
 */
function setLinkUi(st = {}) {
  const connected = !!st.connected;
  if (!connected) clearThermal();
  // Oturum TEK kaynağı yazar: sağlık ölçeri yeni oturumda sıfırlanır, kopmada
  // son veri zamanı taşınmaz (CANLI 3D de aynı satırı okur).
  SESSION.setLink({
    connected,
    transport: st.transport ?? (connected ? transport() : undefined),
    port: st.port ?? null,
    baud: st.baud ?? null,
    deviceName: st.deviceName ?? st.deviceId ?? null,
    messageCount: st.messageCount,
    byteCount: st.byteCount,
  });
  const linkEl = $("bt-link-status");
  if (linkEl) {
    if (!connected) {
      linkEl.textContent = "Bağlı değil";
    } else if (_linkState.transport === "serial") {
      linkEl.textContent = `Bağlı: ${_linkState.port || "port"} · seri${_linkState.baud ? ` · ${_linkState.baud}` : ""}${
        _linkState.messageCount ? ` · ${_linkState.messageCount} paket` : ""
      }`;
    } else {
      linkEl.textContent = `Bağlı: ${_linkState.deviceName || "BLE cihazı"}${
        _linkState.messageCount ? ` · ${_linkState.messageCount} paket` : ""
      }`;
    }
    linkEl.classList.toggle("is-connected", connected);
  }
  applyTransportUi();
  updateStreamStatus();
  updateDumpStatus();
  renderHealth();
  // Cihaz anahtarı bağlantıyla birlikte değişir → eşleme ekranı tazelenir.
  _rolesInventoryKey = "";
  // Bağlantı kurulunca KAYITLI PROFİL kendiliğinden gelir (eşleme + birim +
  // alan ölçüsü). Profil yoksa hiçbir şey yazılmaz ve ekran değişmez.
  if (connected) applySavedProfile();
  renderRoles();
  renderRecord();
}

/** Taşımaya göre satır/düğme görünürlüğü (iki liste birden görünmez). */
function applyTransportUi() {
  const serial = transport() === "serial";
  const connected = _linkState.connected;
  // PIN'li eşleştirme kartı YALNIZ masaüstü uygulamasında görünür (WinRT yolu).
  // Tarayıcıda böyle bir yol yok — sahte düğme gösterme.
  const pairFold = $("bt-pair-fold");
  if (pairFold) pairFold.hidden = !isTauriRuntime();
  const serialRows = $("bt-serial-rows");
  if (serialRows) {
    serialRows.hidden = !serial;
    serialRows.style.display = serial ? "" : "none";
  }
  const bleRows = ["bt-device-list", "btn-bt-scan"];
  for (const id of bleRows) {
    const el = $(id);
    if (!el) continue;
    el.hidden = serial;
    el.style.display = serial ? "none" : "";
  }
  const portList = $("bt-port-list");
  const refreshBtn = $("btn-bt-port-refresh");
  if (refreshBtn) refreshBtn.disabled = connected;
  if (portList && connected) portList.disabled = true;
  const transportSel = $("bt-transport");
  if (transportSel) transportSel.disabled = connected;
  const deviceList = $("bt-device-list");
  const connectBtn = $("btn-bt-connect");
  if (connectBtn) {
    const ready = serial ? !!portList?.value : !!deviceList?.value;
    connectBtn.disabled = connected || !ready;
  }
  const disconnectBtn = $("btn-bt-disconnect");
  if (disconnectBtn) disconnectBtn.disabled = !connected;
  // Deneme yalnız seri taşımada ve AÇIK OTURUM YOKKEN anlamlıdır (port ikinci kez açılamaz).
  const probeBtn = $("btn-bt-port-probe");
  if (probeBtn) probeBtn.disabled = connected || !serial || _probeBusy || _portScanBusy;
  const scanBtn = $("btn-bt-port-scan");
  if (scanBtn) scanBtn.disabled = connected || !serial || _probeBusy || _portScanBusy;
}

/**
 * Tarama penceresi (ms).
 *
 * Rust tarafı 500–15 000 aralığına kırpar (`bt_link::scan`); 10 sn, seyrek
 * yayınlayan cihazın (ölçüldü: GLOBAL 3D) iki yayın arasını kapsar. Kısa
 * pencere cihazı "yok" gösteriyordu.
 */
const BLUETOOTH_SCAN_MS = 10000;

async function handleScan() {
  try {
    // 10 sn: 4 sn'lik pencere seyrek yayınlayan cihazı ıskalıyordu (GLOBAL 3D
    // yayınını 5-6 sn'de bir tekrarlıyor; kısa pencerede liste boş kalıyordu).
    setStatus(`Bluetooth cihazları aranıyor (~${BLUETOOTH_SCAN_MS / 1000} sn)…`);
    const result = await btScan(BLUETOOTH_SCAN_MS);
    // Döküm hata olsa da gelir: operatör "adaptör mü, tarama mı?" sorusunu okur.
    renderLinkTrace(result?.trace);
    if (result?.error) throw new Error(result.error);
    const list = Array.isArray(result?.devices)
      ? result.devices
      : Array.isArray(result)
        ? result
        : [];
    const listEl = $("bt-device-list");
    if (listEl) {
      listEl.innerHTML = "";
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = list.length ? "— cihaz seçin —" : "— cihaz bulunamadı —";
      listEl.appendChild(empty);
      for (const dev of list) {
        const opt = document.createElement("option");
        opt.value = dev.id;
        const rssi = dev.rssi != null ? ` · ${dev.rssi} dBm` : "";
        // Adsız cihaz ATILMAZ: adı okunamamış cihazın kimliği adres kuyruğundan
        // görünür kılınır (operatör "hangisi benim cihazım" sorusunu listeden yanıtlar).
        const addr = dev.name ? "" : ` · adres …${String(dev.id).slice(-12)}`;
        opt.textContent = `${dev.name || "(isimsiz cihaz)"}${rssi}${addr}`;
        listEl.appendChild(opt);
      }
      listEl.disabled = list.length === 0;
      const connectBtn = $("btn-bt-connect");
      if (connectBtn) connectBtn.disabled = list.length === 0;
    }
    if (!list.length) {
      // PIN'li/Classic cihaz BLE taramasında HİÇ görünmez (eşleşme öncesi
      // port da yoktur): boş liste "cihaz yok" değil "eşleştirilmemiştir".
      const guide = emptyScanText({ transport: transport() });
      setStatus(guide);
      logLine(`[BT] tarama boş — ${guide}`);
      return;
    }
    setStatus(`${list.length} Bluetooth cihazı bulundu`);
    logLine(`[BT] tarama: ${list.length} cihaz`);
  } catch (e) {
    console.warn("[bt] tarama:", e);
    setStatus(`Bluetooth taraması: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Ham base64 parçayı döküm halkasına yazar (saf `rawDump` karar verir). */
function pushRawBytes(b64) {
  if (!b64) return;
  try {
    dump().pushBase64(b64);
  } catch (e) {
    console.warn("[bt] ham döküm yazılamadı:", e);
  }
}

/** Bağlantı öncesi ortak hazırlık: akış durumları sıfırlanır. */
function resetSessionCounters() {
  assembler().reset();
  heatAccumulator().reset();
  profile().reset();
  // Canlı sinyal hattı da yeni oturuma temiz başlar (Rust tabanı dâhil).
  magSignalFeed().reset();
  clearLiveHeat();
  _lastSavedMessageCount = 0;
  SESSION.resetStream();
}

// ── Otomatik yeniden bağlanma ──
/** Bekleyen denemeyi iptal eder (elle kesme / başarılı bağlantı). */
function cancelReconnect() {
  if (_reconnectTimer) {
    clearTimeout(_reconnectTimer);
    _reconnectTimer = null;
  }
  SESSION.resetReconnect();
  renderHealth();
}

/**
 * Kopmadan sonra denemeyi planlar. Karar `reconnectPolicy`te (backoff);
 * burada yalnız TEK zamanlayıcı kurulur — çift deneme yok.
 *
 * Deneme SAYI SINIRI YOKTUR (operatör kararı, 2026-10-30): hedef durdukça
 * (elle kesilmedikçe) deneme planlanır. Hedef yoksa (operatör elle kesti
 * ya da hiç bağlanılmadı) deneme yapılmaz.
 */
function scheduleReconnect(reason) {
  if (_reconnectBusy || _reconnectTimer || _linkState.connected) return;
  const saved = SESSION.target();
  if (!saved) {
    renderHealth();
    return;
  }
  const state = SESSION.reconnect();
  const delay = reconnectDelayMs(state.attempt + 1);
  SESSION.setReconnect({
    active: true,
    nextAt: Date.now() + delay,
    lastError: reason || state.lastError || null,
  });
  _reconnectTimer = setTimeout(() => {
    _reconnectTimer = null;
    void runReconnect();
  }, delay);
  renderHealth();
}

/** Planlanan denemeyi koşar: aynı taşıma/port ile bağlanır, dinleyicileri kurar. */
async function runReconnect() {
  if (_reconnectBusy || _linkState.connected) return;
  const saved = SESSION.target();
  if (!saved) {
    cancelReconnect();
    return;
  }
  const state = SESSION.reconnect();
  const attempt = state.attempt + 1;
  _reconnectBusy = true;
  SESSION.setReconnect({ active: true, attempt, nextAt: null });
  renderHealth();
  try {
    const out =
      saved.transport === "serial"
        ? await linkConnect(saved.portName || "", saved.baud || baudValue() || null)
        : await btConnect(saved.deviceId || "");
    if (out?.trace) renderLinkTrace(out.trace);
    if (saved.transport !== "serial") renderLinkServices(out?.services);
    // Başarı KANIT ister (bkz. `device/linkOutcome`): kanıt yoksa yeniden
    // bağlanma DENEMESİ başarısız sayılır ve sebebi yazılır.
    const outcome = readLinkOutcome(out);
    if (!outcome.connected) throw new Error(outcome.reason);
    const st = outcome.status;
    await startListeners();
    setLinkUi(st);
    cancelReconnect();
    const where = saved.transport === "serial" ? st?.port || saved.portName : st?.deviceName || saved.deviceName;
    setStatus(`Yeniden bağlandı — ${where || "cihaz"}`);
    logLine(`[link] otomatik yeniden bağlanıldı · deneme ${attempt} · ${where || "?"}`);
    await autoStartRecordingOnConnect();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    SESSION.setReconnect({ active: true, attempt, lastError: msg });
    logLine(`[link] yeniden bağlanma denemesi ${attempt} başarısız · ${msg}`);
    scheduleReconnect(msg);
  } finally {
    _reconnectBusy = false;
  }
}

/**
 * Cihaz bağlanınca kaydı otomatik başlatır (her gelen parça bilgisayar alım
 * zamanıyla damgalanır). Kayıt zaten açıksa yeniden başlatılmaz.
 */
async function autoStartRecordingOnConnect({ promptName = false } = {}) {
  if (SESSION.record()?.active) return;
  // Künye `startSessionRecording` içinde çözülür: otomatik yol ile panel
  // düğmesi AYNI çözüm alanlarını yazar — yol ayrışması yok. `promptName`
  // yalnız ad penceresi kapısıdır: ELLE bağlantı true (kayıt başlıyor, ad
  // sorulur), YENİDEN bağlanma false (kayıt sessizce sürer).
  await startSessionRecording({ promptName });
}

async function handleConnect() {
  const t = transport();
  const deviceId = $("bt-device-list")?.value;
  const portName = $("bt-port-list")?.value;
  if (t === "serial" && !portName) {
    setStatus("Önce listeden bir seri port seçin (↻ ile listeyi tazeleyin)");
    return;
  }
  if (t === "ble" && !deviceId) {
    setStatus("Önce listeden bir cihaz seçin");
    return;
  }
  try {
    setStatus(t === "serial" ? `${portName} açılıyor…` : "Cihaza bağlanılıyor…");
    resetSessionCounters();
    const out =
      t === "serial"
        ? await linkConnect(portName, baudValue())
        : await btConnect(deviceId);
    // Döküm HER taşımada basılır (seri: `port` adımı) — bağlantı hatası da bir sonuçtur.
    if (out?.trace) renderLinkTrace(out.trace);
    if (t !== "serial") renderLinkServices(out?.services);
    // Bağlantı sonucu TEK kuraldan okunur (`device/linkOutcome`): başarı yalnız
    // `connected === true` kanıtıyla yazılır, aksi hâlde sebep (trace.error)
    // "Cihaz bağlantısı: …" satırına gider — "Bağlandı" iddiası doğmaz.
    const outcome = readLinkOutcome(out);
    if (!outcome.connected) throw new Error(outcome.reason);
    const st = outcome.status;
    await startListeners();
    setLinkUi(st);
    // Yeniden bağlanma hedefi yalnız BAŞARILI bağlantıdan yazılır: kopmada
    // aynı taşıma/port ile deneme yapılır (uydurma hedef yok).
    SESSION.setTarget(
      t === "serial"
        ? { transport: "serial", portName: st?.port || portName, baud: st?.baud ?? baudValue() }
        : { transport: "ble", deviceId, deviceName: st?.deviceName || deviceId }
    );
    cancelReconnect();
    rememberLinkPrefs();
    if (t === "serial") {
      setStatus(`Bağlandı — ${st.port || portName} · ${st.baud ?? baudValue()} baud`);
      logLine(`[link] seri bağlantı: ${st.port || portName} @ ${st.baud ?? baudValue()}`);
    } else {
      const channels = st.subscribed?.length ? ` · ${st.subscribed.length} bildirim kanalı` : "";
      setStatus(`Bağlandı — ${st.deviceName || deviceId}${channels}`);
      logLine(`[BT] bağlanıldı: ${st.deviceName || deviceId}`);
    }
    // ELLE BAĞLANTI: kayıt otomatik açılır ve operatöre AD sorulur.
    await autoStartRecordingOnConnect({ promptName: true });
  } catch (e) {
    console.warn("[link] bağlantı:", e);
    const msg = e instanceof Error ? e.message : String(e);
    // Eşleşme hatası ÖLÇÜLEN metinden tanınır: "bağlanılamadı" tek başına
    // operatöre yolu göstermiyordu (PIN'li cihaz eşleştirilmemişti).
    const hint = pairingFailureHint(msg);
    setStatus(`Cihaz bağlantısı: ${msg}${hint ? ` · ${hint}` : ""}`);
    if (hint) logLine(`[link] ${hint}`);
    setLinkUi({ connected: false });
  }
}

async function handleDisconnect() {
  // Elle kesme = yeniden bağlanma İSTEMİYORUM: hedef önce silinir, sonra
  // bağlantı kapatılır (Rust'ın kopma olayı yeniden deneme başlatmasın).
  SESSION.clearTarget();
  cancelReconnect();
  try {
    // Taşıma ne olursa olsun tek çağrı: açık BLE ya da seri oturumu kapatır.
    await linkDisconnect();
  } catch (e) {
    console.warn("[link] kopma:", e);
  }
  stopListeners();
  setLinkUi({ connected: false });
  await maybeAutoArchive("Bağlantı kesildi");
}

/** Seri port listesini tazeler; kayıtlı port varsa onu seçer. */
async function refreshPorts(preferred = null) {
  const listEl = $("bt-port-list");
  if (!listEl) return;
  try {
    const ports = await linkPorts();
    listEl.innerHTML = "";
    const want = preferred || $("bt-port-list")?.value || "";
    if (!ports.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "— seri port bulunamadı —";
      listEl.appendChild(opt);
      listEl.disabled = true;
      applyTransportUi();
      // PIN'li cihaz eşleşmeden COM portu OLUŞMAZ: boş liste "port yok"
      // değil "eşleştirilmemiş" olabilir — ad + PIN ile yol yazılır.
      setStatus(
        `Seri port yok — USB-serial takın ya da ${pairGuideText({ transport: "serial" })}`
      );
      return;
    }
    for (const p of ports) {
      const opt = document.createElement("option");
      opt.value = p.name;
      opt.textContent = p.label || p.name;
      if (p.isBluetooth) opt.dataset.bluetooth = "1";
      listEl.appendChild(opt);
    }
    listEl.disabled = false;
    const match = ports.find((p) => p.name === want);
    const bt = ports.find((p) => p.isBluetooth);
    listEl.value = match?.name || bt?.name || ports[0].name;
    applyTransportUi();
    const btCount = ports.filter((p) => p.isBluetooth).length;
    // Cihaz Bluetooth üzerinden SPP (COM) ile konuşur: SPP portu YOKSA
    // operatörün yapması gereken eşleştirme söylenir (uydurma port seçilmez).
    setStatus(
      btCount
        ? `${ports.length} seri port · ${btCount} Bluetooth SPP`
        : `${ports.length} seri port · Bluetooth SPP portu yok — ${pairGuideText({ transport: "serial" })}`
    );
    logLine(`[link] seri portlar: ${ports.map((p) => p.name).join(", ")}`);
  } catch (e) {
    console.warn("[link] portlar:", e);
    setStatus(`Seri portlar: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Port denemesi sonucunu basar (ölçüm Rust'tan, metin `linkProbe`ten).
 * @returns {string} basılan metin
 */
function renderLinkProbe(result) {
  const el = $("bt-port-probe");
  const text = [probeResultText(result), probeSampleText(result)]
    .filter(Boolean)
    .join("\n");
  if (el) {
    el.textContent = text;
    el.hidden = !text;
    el.dataset.state = probeState(result);
  }
  if (text) {
    setStatus(probeResultText(result));
    logLine(`[link] port denemesi: ${text.replace(/\n/g, " · ")}`);
  }
  return text;
}

/**
 * "Portu Dene": seçili COM portunu 2.5 sn dinler, sonucu yazar (OTURUM KURMAZ).
 *
 * Cihazın kendi programı Bluetooth üzerinden SPP (COM) ile veri alıyor; doğru
 * port/baud bu ölçümle seçilir. Açık oturum varken denenmez (port ikinci kez
 * açılamaz) — düğme zaten kapalıdır.
 */
async function handlePortProbe() {
  const portName = $("bt-port-list")?.value || "";
  if (!portName) {
    setStatus("Port seçilmedi — önce ⟳ ile listeyi tazeleyin");
    return;
  }
  if (_linkState.connected || _probeBusy || _portScanBusy) {
    if (_linkState.connected) setStatus("Açık oturum var — portu denemeden önce 'Kes'");
    return;
  }
  _probeBusy = true;
  const btn = $("btn-bt-port-probe");
  if (btn) btn.disabled = true;
  setStatus(`${portName} dinleniyor (~2.5 sn)…`);
  try {
    const result = await linkProbe(portName, baudValue(), 2500);
    renderLinkProbe(result);
  } catch (e) {
    renderLinkProbe({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    _probeBusy = false;
    applyTransportUi();
  }
}

/**
 * Tarama satırını basar (ölçüm Rust'tan, metin `linkPortScan`ten).
 * @returns {string} basılan metin
 */
function renderPortScan(scan) {
  const el = $("bt-port-probe");
  const text = formatPortScanLine(scan);
  if (el) {
    el.textContent = text;
    el.hidden = !text;
    el.dataset.state = portScanState(scan);
  }
  setStatus(text);
  logLine(`[link] port taraması: ${text}`);
  return text;
}

/**
 * "Tüm Portları Dene": her COM portunu yaygın hızlarla dener, veri veren
 * kombinasyonu TEK satırda yazar ve seçer (OTURUM KURMAZ — BAĞLAN operatörde).
 *
 * Cihazın kendi programı SPP portunu açık tutuyorsa o port açılamaz; bu durum
 * "veri vermedi"den AYRI söylenir (`linkPortScan.portScanHintText`).
 */
async function handlePortScan() {
  if (_linkState.connected || _probeBusy || _portScanBusy) {
    if (_linkState.connected) setStatus("Açık oturum var — taramadan önce 'Kes'");
    return;
  }
  _portScanBusy = true;
  applyTransportUi();
  setStatus("Tüm portlar ve hızlar deneniyor (port × 5 hız, ~0.7 sn/dinleme)…");
  try {
    const scan = await linkScanPorts(null, 700);
    renderPortScan(scan);
    // Bulunan kombinasyon panelde seçilir (BAĞLANMAZ) ve tercihe yazılır.
    const applied = portScanAppliedText(scan);
    if (applied) {
      const winner = scan.attempts.find((a) => Number(a.bytes) > 0 && !a.error);
      const listEl = $("bt-port-list");
      const baudEl = $("bt-baud");
      if (listEl && winner) listEl.value = winner.port;
      if (baudEl && winner) baudEl.value = String(winner.baud);
      applyTransportUi();
      rememberLinkPrefs();
      setStatus(applied);
    } else {
      const hint = portScanHintText(scan);
      if (hint) setStatus(hint);
    }
  } catch (e) {
    renderPortScan({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    _portScanBusy = false;
    applyTransportUi();
  }
}

/** Taşıma/port/baud tercihini yazar (tek yol `setDeviceLinkPrefs`). */
function rememberLinkPrefs() {
  const t = transport();
  const port = $("bt-port-list")?.value || "";
  const baud = baudValue();
  void setDeviceLinkPrefs(t, port, baud).catch((e) => {
    console.warn("[link] tercih yazılamadı:", e);
  });
}

/**
 * Kayıtlı tercihi uygular: taşıma seçicisi · port (bulunursa) · baud.
 * Kayıt okunamazsa varsayılan (BLE) KORUNUR — uydurma taşıma yazılmaz.
 */
async function restoreLinkPrefs() {
  let s = null;
  try {
    s = await getAppSettings();
  } catch (e) {
    console.warn("[link] ayarlar okunamadı:", e);
    return;
  }
  if (!s) return;
  if (s.deviceFieldRoles && typeof s.deviceFieldRoles === "object") {
    _deviceRoleMaps = s.deviceFieldRoles;
  }
  if (s.deviceProfiles && typeof s.deviceProfiles === "object") {
    _deviceProfiles = s.deviceProfiles;
  }
  // Açılışta seçili cihazın (ör. seri port) profili varsa birim/alan hazır gelir.
  applySavedProfile();
  renderRoles();
  const t = s.linkTransport === "serial" ? "serial" : s.linkTransport === "ble" ? "ble" : "";
  const transportSel = $("bt-transport");
  if (t && transportSel) transportSel.value = t;
  const baudEl = $("bt-baud");
  if (baudEl && Number(s.linkBaud) > 0) baudEl.value = String(s.linkBaud);
  applyTransportUi();
  if ((t || "ble") === "serial" || s.linkPort) {
    await refreshPorts(s.linkPort || null);
    const listEl = $("bt-port-list");
    if (listEl && s.linkPort && [...listEl.options].some((o) => o.value === s.linkPort)) {
      listEl.value = s.linkPort;
    }
    applyTransportUi();
  }
  renderRoles();
}

/** Ham döküm düğmeleri: kip · duraklat · temizle · dosyaya yaz. */
function handleRawMode() {
  _dumpMode = _dumpMode === RAW_DUMP_MODES.HEX ? RAW_DUMP_MODES.TEXT : RAW_DUMP_MODES.HEX;
  renderRawDump();
  setStatus(_dumpMode === RAW_DUMP_MODES.HEX ? "Ham döküm: hex görünümü" : "Ham döküm: metin görünümü");
}

function handleRawPause() {
  const d = dump();
  const paused = !d.isPaused();
  if (paused) d.pause();
  else d.resume();
  const btn = $("btn-bt-raw-pause");
  if (btn) btn.textContent = paused ? "▶ Devam" : "⏸ Duraklat";
  setStatus(paused ? "Ham döküm duraklatıldı (veri toplanmaya devam ediyor)" : "Ham döküm devam ediyor");
  if (!paused) renderRawDump();
  updateDumpStatus();
}

function handleRawClear() {
  dump().clear();
  const area =  $("bt-raw-dump");
  if (area) area.textContent = "— henüz veri yok —";
  updateDumpStatus();
  setStatus("Ham döküm temizlendi");
}

async function handleRawSave() {
  const d = dump();
  if (d.stats().totalBytes === 0) {
    setStatus("Ham döküm boş — kaydedilecek bayt yok");
    return;
  }
  const hex = _dumpMode === RAW_DUMP_MODES.HEX;
  const s = d.stats();
  const text = rawDumpSaveText(
    hex ? { mode: RAW_DUMP_MODES.HEX, hexLines: d.hexLines() } : { mode: RAW_DUMP_MODES.TEXT, text: d.text() },
    {
      transport: _linkState.transport || transport(),
      port: _linkState.port || $("bt-port-list")?.value || "",
      baud: _linkState.baud || baudValue(),
      messageCount: _linkState.messageCount,
      byteCount: s.totalBytes,
      trimmedBytes: s.trimmedBytes,
    }
  );
  const name = `cihaz-ham-${Date.now()}.${RAW_DUMP_SAVE_EXT}`;
  try {
    const path = await saveFileDialog(
      text,
      name,
      hex ? "Ham döküm (hex)" : "Ham döküm (metin)",
      [RAW_DUMP_SAVE_EXT]
    );
    setStatus(path ? `Ham döküm kaydedildi: ${path}` : "Ham döküm kaydı iptal edildi");
  } catch (e) {
    console.warn("[bt] ham döküm kaydı:", e);
    setStatus(`Ham döküm kaydı: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Tarama/kopma bittiğinde kaydedilmemiş akışı otomatik arşivler.
 * `analyzeLegacyContent` Case Package + Legacy arşiv kaydını zaten yapar;
 * buradaki iş yalnızca "Kaydet telaşı"nı ortadan kaldırmaktır.
 */
async function maybeAutoArchive(reason) {
  const stats = assembler().stats();
  if (stats.pointCount === 0) {
    setStatus(`${reason} — henüz toplanan veri yok`);
    return;
  }
  if (stats.messageCount <= _lastSavedMessageCount) {
    setStatus(`${reason} — toplanan veri zaten arşivlendi`);
    return;
  }
  setStatus(`${reason} — ${stats.pointCount} nokta otomatik Case Package olarak arşivleniyor…`);
  await handleAnalyze();
}

/** Tek dokunuş: taramayı bitir, akışı derle ve Case Package + arşiv kaydını yap. */
async function handleFinish() {
  // Bitir = oturum bitti: kopma olayı yeniden bağlanma başlatmamalı.
  SESSION.clearTarget();
  cancelReconnect();
  try {
    await linkDisconnect();
  } catch (_) {}
  stopListeners();
  setLinkUi({ connected: false });
  assembler().flush();
  updateStreamStatus();
  await maybeAutoArchive("Tarama bitti");
  await showFieldReport();
  // "Bitir ve Kaydet" akışının son adımı: kayıt BU TURUN vaka kaydına otomatik
  // iliştirilir. Analiz atlandıysa (veri zaten arşivlenmişse) kimlik yine bu
  // turun kimliğinden gelir — açık arşivde başka bir vaka olsa bile ona yazılmaz.
  await autoAttachRecordingToCase({ caseId: SESSION.runCaseId() });
}

/**
 * Bitir ve Kaydet sonrası tek sayfalık saha raporu — kapsama yüzdesi,
 * atlanan kareler, hedef listesi ve CANLI 3D'de işaretlenen boşluk etiketleri.
 *
 * Etiket deposu Rust'tadır (`field_labels`): rapor OKUMAZ, çağıran okur ve
 * listeyi geçirir. Okunamazsa rapor "etiket yok" DEMEZ — sebebi yazar.
 */
async function showFieldReport() {
  // Rapor zinciri (saha raporu · birleşik nesne haritası · rapor görünümü ·
  // sahne görüntüsü · kadraj) İSTEK ANINDA çözülür: saha (tablet) kipinde bu
  // modüller hiç indirilmez, masaüstünde de yalnız rapor üretilirken iner.
  const [
    { buildLegacyFieldReportHtml },
    { verificationStatusOf },
    { showLegacyFieldReport },
    { captureSceneImage },
    { frameTargetsForCapture },
  ] = await Promise.all([
    import("../viewer/legacyFieldReport.js"),
    import("../viewer/legacyUnifiedObjectMap.js"),
    import("./fieldReportView.js"),
    import("./reportExport.js"),
    import("../viewer/viewEnhancements.js"),
  ]);
  const fieldModel = state.legacyFieldModel;
  if (!fieldModel) return;
  let labels = [];
  let labelError = "";
  try {
    labels = await fieldLabels();
  } catch (e) {
    labelError = e instanceof Error ? e.message : String(e);
  }
  const coverage = currentCoverage();
  const rows = Number($("legacy-dik-matrix-rows")?.value) || 0;
  const cols = Number($("legacy-dik-matrix-cols")?.value) || 0;
  const { xMeters, yMeters } = readFieldOptions();
  const stats = assembler().stats();
  const targets = (Array.isArray(fieldModel.mergedTargets) ? fieldModel.mergedTargets : []).map(
    (t) => ({
      targetId: t.targetId,
      detectionIds: t.detectionIds,
      depthTopM: t.depthTopM,
      depthBottomM: t.depthBottomM,
      confidence: t.confidence,
      status: verificationStatusOf(t, state),
    })
  );
  // Seçili hedefleri tek karede çerçeveler, sahne görüntüsünü alır ve kamerayı
  // eski konumuna döndürür — kalıcı görünüm etkilenmez.
  const frameIds = state.legacyReportTargetIds?.length
    ? [...state.legacyReportTargetIds]
    : targets.flatMap((t) => (Array.isArray(t.detectionIds) ? t.detectionIds.map(String) : []));
  const restoreCamera = frameTargetsForCapture(frameIds);
  const sceneImage = captureSceneImage("image/png");
  restoreCamera();
  // Yürüyüş izi — haritadaki izle aynı kaynaktan; kontrol listesi ve
  // kapsama diyagramı bu izi kullanır.
  const trail = heatPointsToTrail(heatAccumulator().update(assembler().values()), 2);
  const sceneCaption = state.legacyReportTargetIds?.length
    ? `Seçilen hedefler: ${state.legacyReportTargetIds.join(", ")}`
    : targets.length
      ? `Rapor hedefleri (${targets.length}) tek karede çerçevelendi`
      : "";

  const html = buildLegacyFieldReportHtml({
      generatedAt: new Date().toISOString(),
      sensitivityPercent: state.sensitivityPercent,
      source: {
        fileName: state.legacyDikFileName || "bt-canli.json",
        fingerprint:
          state.legacyCasePackage?.source?.fingerprint || state.legacyDikResult?.fingerprint || "",
      },
      scan: {
        matrixRows: rows,
        matrixCols: cols,
        fieldWidthM: xMeters > 0 ? xMeters : Number(state.legacyDikResult?.meta?.xMeters) || 0,
        fieldLengthM: yMeters > 0 ? yMeters : Number(state.legacyDikResult?.meta?.yMeters) || 0,
        pointCount: stats.pointCount,
        messageCount: stats.messageCount,
        droppedCount: stats.droppedCount,
      },
      coverage,
      targets,
      labels,
      labelError,
      sceneImage,
      sceneCaption,
      trail,
  });
  showLegacyFieldReport(html);
  void attachReportToArchive(html);
}

/** Rapor HTML'ini son arşiv kaydına iliştirir (field_report.html + hash metadata). */
async function attachReportToArchive(html) {
  const id = state.legacyArchiveEntryId;
  if (!id) return;
  try {
    await attachFieldReport(id, html);
    logLine(`[rapor] saha raporu arşive eklendi · ${id}`);
  } catch (e) {
    console.warn("[rapor] arşive eklenemedi:", e);
  }
}

/** Toplanan akışı tek Legacy belgesine derler ve mevcut analiz hattından geçirir. */
async function handleAnalyze() {
  const roles = currentFieldRoles();
  const assigned = Object.keys(roles).length > 0;
  const built = buildLegacyJsonFromMessages(assembler().values(), {
    ...readFieldOptions(),
    unit: coordUnitValue(),
    fieldRoles: roles,
  });
  if (!built.ok) {
    // KONUM KAYNAĞI reddi: belge üretilmedi, motor çağrılmayacak. Ekranda ÖNCEKİ
    // DİK haritası kalırsa "yeni ölçüm çizildi" gibi okunur — sözleşme kapısı
    // (`clearAnalysisSurface`) temizler ve sebebi panele yazar (cümleyi
    // `positionSource` verir, panel kendi gerekçesini kurmaz).
    if (built.reason === "position") {
      try {
        clearAnalysisSurface("legacy");
        // Temizleyici sonuç yuvalarını boşaltır; SEBEP ayrıca yazılır (aynı
        // sözleşme cümlesi: "Yeni ölçüm — önceki analiz kaldırıldı. <sebep>").
        const noteEl = $("legacy-dik-status");
        if (noteEl) noteEl.textContent = analysisNote("legacy", { input: "ölçüm", hint: built.message });
      } catch (err) {
        console.warn("[link] DİK yüzeyi temizlenemedi:", err);
      }
    }
    setStatus(`Analiz: ${built.message}`);
    return;
  }
  // Sütunlar çözülemiyorsa motor ÇAĞRILMAZ: adsız akışta (ör. `-4,943,452,…`)
  // analiz "manyetik sütun yok" gibi anlaşılmaz bir hatayla dönerdi. Kapı TEK
  // kaynak: `resolveLegacyFieldColumns` (Rust `parse_outer_and_table` ile aynı kural).
  if (!resolveLegacyFieldColumns(built.columns)) {
    setStatus(
      `Sütun adları tanınmadı — alan eşlemesinde Konum X/Y ve Manyetik Bx/By/Bz seçin · ${built.pointCount} satır hazır`,
    );
    logLine(`[link] sütunlar çözülemedi · ${built.columns.join(", ")}`);
    return;
  }
  // Eşleme sonucu sessiz kalmaz: uygulandıysa hangi alan hangi role, uygulanmadıysa
  // hangi rol eksik — ikisi de log satırına ve durum satırına yazılır.
  if (built.fieldRoles?.ok) {
    logLine(`[link] alan eşlemesi uygulandı · ${rolesAssignmentText(roles)}`);
  } else if (assigned) {
    const missing = (built.fieldRoles?.missing || []).map((m) => m.role).join(", ");
    logLine(`[link] alan eşlemesi uygulanmadı · eksik/akışta yok: ${missing}`);
    setStatus(`Alan eşlemesi uygulanmadı (eksik rol) — varsayılan sütun çözümü kullanıldı`);
  }
  // Birim/ölçek ve satır kaybı SESSİZ KALMAZ: rapor satırı + durum + log.
  const conversionText = conversionStatusText(built.conversion, built.conversion?.field);
  const conversionRows = renderConversion(built);
  if (conversionRows.length) logLine(`[link] dönüşüm · ${conversionRows.join(" · ")}`);
  setStatus(
    `${built.pointCount} nokta analiz hattına gönderiliyor${conversionText ? ` · ${conversionText}` : ""}…`,
  );
  const previousCaseId = state.legacyArchiveEntryId;
  // LEGACY paneli istek anında: saha kipinde bu modül hiç indirilmez.
  const { analyzeLegacyContent } = await import("./legacyDikPanel.js");
  await analyzeLegacyContent(built.content, scanFileName());
  _lastSavedMessageCount = assembler().stats().messageCount;
  // Tarama bittiğinde oturum kaydı O TURUN vaka kaydına iliştirilir. Yalnız bu
  // analizde YENİ bir arşiv kaydı oluştuysa: aksi hâlde eski bir vakanın
  // kaydına yeni oturumun ham verisi düşerdi.
  const createdId =
    state.legacyArchiveEntryId && state.legacyArchiveEntryId !== previousCaseId
      ? state.legacyArchiveEntryId
      : "";
  if (createdId) {
    SESSION.setRunCase(createdId);
    await autoAttachRecordingToCase({ caseId: createdId });
  }
}

/** PIN'li eşleştirme durum satırını yazar (tek satır; ölçüm Rust'ta). */
function setPairStatus(text) {
  const el = $("bt-pair-status");
  if (el) el.textContent = text;
  setStatus(text);
}

/**
 * "📋 Cihazları Listele": WinRT AEP listesi.
 *
 * BLE taraması Classic/SPP cihazı hiç görmez; bu yol eşleşmiş/eşleşmemiş
 * cihazları görür (ölçüldü: ELIC V2 · AssociationEndpoint). Liste alınamazsa
 * MANUEL REHBER YEDEK kalır (ad + PIN ile Windows adımı).
 */
async function handlePairList() {
  const listEl = $("bt-pair-device-list");
  const pairBtn = $("btn-bt-pair");
  setPairStatus("Cihazlar listeleniyor…");
  try {
    const result = await btPairList();
    const devices = pairDevices(result);
    if (listEl) {
      listEl.innerHTML = "";
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = devices.length ? "— cihaz seçin —" : "— cihaz bulunamadı —";
      listEl.appendChild(empty);
      for (const device of devices) {
        const opt = document.createElement("option");
        opt.value = device.id;
        opt.textContent = deviceOptionLabel(device);
        listEl.appendChild(opt);
      }
      listEl.disabled = !devices.length;
      // Operatör aramasın: eşleşmemiş ELIC V2 varsa kendiliğinden seçilir.
      const preferred = devices.find(
        (d) => d.paired !== true && /ELIC/i.test(String(d.name || "")),
      );
      if (preferred) listEl.value = preferred.id;
    }
    if (pairBtn) pairBtn.disabled = !devices.length;
    setPairStatus(pairListLine(result));
    logLine(`[BT] eşleştirme listesi: ${pairListLine(result)}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    setPairStatus(`Cihaz listesi: ${msg} · ${pairGuideText({ transport: transport() })}`);
    if (pairBtn) pairBtn.disabled = true;
  }
}

/**
 * "🔗 Eşleştir": PIN ile WinRT özel eşleştirmesi (`PairAsync(ProvidePin)`).
 *
 * Başarı YALNIZ Rust'ın yeniden okuduğu `paired` kanıtıdır; eşleştikten sonra
 * SPP portları doğar (ölçüldü) → port listesi tazelenir, oturumu BAĞLAN açar.
 */
async function handlePair() {
  const deviceId = $("bt-pair-device-list")?.value || "";
  const parsed = pairAttemptAllowed(deviceId, $("bt-pair-pin")?.value);
  if (!parsed.ok) {
    setPairStatus(parsed.error);
    return;
  }
  const pairBtn = $("btn-bt-pair");
  if (pairBtn) pairBtn.disabled = true;
  setPairStatus("Eşleştiriliyor… (PIN gönderiliyor)");
  try {
    const outcome = await btPairDevice(deviceId, parsed.pin);
    setPairStatus(pairStatusLine(outcome));
    logLine(`[BT] eşleştirme: ${pairStatusLine(outcome)}`);
    if (outcome?.paired === true) await refreshPorts();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Yol yoksa manuel rehber YEDEK: ad + PIN ile Windows adımı.
    setPairStatus(
      `Eşleşme hatası: ${msg} · ${pairGuideText({ transport: transport() })}`
    );
  } finally {
    if (pairBtn) pairBtn.disabled = !(deviceId && $("bt-pair-device-list")?.value);
  }
}

export function bindDeviceLink() {
  if (_bound) return;
  const box = $("bt-device-box");
  if (!box) return;
  _bound = true;
  // CANLI paneli hiç açılmadan da kayıt durdurulabilsin: düğmeler belge
  // düzeyinde dinlenir (panel bağlıyken panel kendi yolunu çağırır).
  if (isTauriRuntime()) {
    bindUnboundRecordClicks({
      start: startSessionRecording,
      stop: stopSessionRecording,
      mark: markSessionHeadingReference,
    });
  }
  bindThermalGroundView();
  $("btn-bt-scan")?.addEventListener("click", () => void handleScan());
  $("btn-bt-connect")?.addEventListener("click", () => void handleConnect());
  $("btn-bt-disconnect")?.addEventListener("click", () => void handleDisconnect());
  $("btn-bt-analyze")?.addEventListener("click", () => void handleAnalyze());
  $("btn-bt-finish")?.addEventListener("click", () => void handleFinish());
  $("btn-bt-reset")?.addEventListener("click", () => {
    assembler().reset();
    // Taban sıfırlama: yeni pas/oturum başı — eski seviyeyle ölçüm sürmez.
    magSignalFeed().reset();
    heatAccumulator().reset();
    clearLiveHeat();
    _lastSavedMessageCount = 0;
    SESSION.clearRunCase();
    profile().reset();
    renderConversion(null);
    _heatAcc = null;
    _meterPoints = { count: -1, points: [] };
    _rolesInventoryKey = "";
    // Akış sıfırlandı: önceki turun paket hızı yeni akışa taşınmaz.
    SESSION.resetStream();
    renderHealth();
    renderProfile();
    renderRoles();
    updateStreamStatus();
    setStatus("Canlı akış sıfırlandı");
  });
  $("bt-device-list")?.addEventListener("change", () => applyTransportUi());
  $("bt-port-list")?.addEventListener("change", () => applyTransportUi());
  $("bt-transport")?.addEventListener("change", () => {
    applyTransportUi();
    rememberLinkPrefs();
    const t = transport();
    if (t === "serial" && !$("bt-port-list")?.value) void refreshPorts();
  });
  $("btn-bt-port-refresh")?.addEventListener("click", () => void refreshPorts());
  $("btn-bt-port-probe")?.addEventListener("click", () => void handlePortProbe());
  $("btn-bt-port-scan")?.addEventListener("click", () => void handlePortScan());
  $("btn-bt-pair-list")?.addEventListener("click", () => void handlePairList());
  $("btn-bt-pair")?.addEventListener("click", () => void handlePair());
  $("bt-pair-device-list")?.addEventListener("change", () => {
    const pairBtn = $("btn-bt-pair");
    if (pairBtn) pairBtn.disabled = !$("bt-pair-device-list")?.value;
  });
  $("bt-heat-style")?.addEventListener("change", () => renderLiveHeat());
  // Birim değişimi HEM belgeyi HEM ısı haritasını/HİBRİT köprüsünü etkiler:
  // biriktirici eşlemeyle birlikte kurgulandığı için sıfırlanır, eski analiz
  // raporu temizlenir (yanlış birimle okunmuş satırlar ekranda kalmaz).
  renderUnitsPerMetre();
  $("bt-coord-unit")?.addEventListener("change", () => {
    renderUnitsPerMetre();
    _heatAcc = null;
    _meterPoints = { count: -1, points: [] };
    renderConversion(null);
    renderLiveHeat();
    updateStreamStatus();
    // Birim TERCİHİ profilde yaşar: sonraki bağlantıda aynı birim gelir.
    void persistDeviceProfile({ unit: coordUnitValue() }, { note: unitChangeText(coordUnitValue()) });
  });
  // Alan ölçüsü de profilde yaşar (boş bırakılırsa "bilinmiyor" olarak kalır).
  for (const id of ["bt-field-width", "bt-field-length"]) {
    $(id)?.addEventListener("change", () => {
      const { xMeters, yMeters } = readFieldOptions();
      void persistDeviceProfile(
        { fieldWidthM: xMeters, fieldLengthM: yMeters },
        { note: "Alan ölçüsü kaydedildi" },
      );
    });
  }
  // Alan eşleme: seçiciler her profilde yeniden basıldığı için bağlayıcı DELEGASYON.
  $("bt-roles-rows")?.addEventListener("change", (event) => {
    const target = event?.target;
    // SERBEST ETİKET: yalnız tanım rolünün okunur adını saklar. Sütun adı,
    // eşleme ve veri hattı DEĞİŞMEZ; seçim boş olsa bile etiket kalır.
    const labelRole = target?.getAttribute?.(ROLE_LABEL_ATTR);
    if (labelRole) {
      const roleLabels = { ...currentFieldRoleLabels() };
      const label = String(target.value || "").trim();
      if (label) roleLabels[labelRole] = label;
      else delete roleLabels[labelRole];
      void persistDeviceProfile({ roleLabels }, { note: "Kanal etiketi kaydedildi" });
      return;
    }
    const role = target?.dataset?.role || target?.getAttribute?.(ROLE_SELECT_ATTR);
    if (!role) return;
    const roles = { ...currentFieldRoles() };
    const field = String(target.value || "").trim();
    if (field) roles[role] = field;
    else delete roles[role];
    void persistFieldRoles(roles);
  });
  $("btn-bt-roles-clear")?.addEventListener("click", () => void persistFieldRoles({}));
  $("btn-bt-roles-suggest")?.addEventListener("click", () => applyRoleSuggestion());
  // Sağlık bekçisi: veri gelmese de hız/sessizlik satırı saniyede bir tazelenir.
  if (_healthTimer === null) _healthTimer = setInterval(() => renderHealth(), 1000);
  // Oturum kaydı düğmeleri
  $("btn-bt-record-start")?.addEventListener("click", () => void startSessionRecording());
  $("btn-bt-record-stop")?.addEventListener("click", () => void stopSessionRecording());
  $("btn-bt-record-attach")?.addEventListener("click", () => void attachRecordingToArchive());
  // Hedef vaka (`state.legacyArchiveEntryId`) analizle değişir; RAW katı açılınca
  // düğme/hint tazelenir — ikinci bir olay kanalı açmadan.
  $("bt-raw-fold")?.addEventListener("toggle", () => renderRecord());
  // Kayıt durumu oturumdan gelir: CANLI 3D aynı kaydı başlatıp durdurduğunda
  // `SESSION_EVENTS.RECORD` bu satırı tazeler — ikinci bir kayıt durumu yok.
  SESSION.on(SESSION_EVENTS.RECORD, () => renderRecord());
  SESSION.on(SESSION_EVENTS.LINK, () => renderRecord());
  // Ham döküm düğmeleri
  $("btn-bt-raw-mode")?.addEventListener("click", () => handleRawMode());
  $("btn-bt-raw-pause")?.addEventListener("click", () => handleRawPause());
  $("btn-bt-raw-clear")?.addEventListener("click", () => handleRawClear());
  $("btn-bt-raw-save")?.addEventListener("click", () => void handleRawSave());
  updateStreamStatus();
  // Açılışta: taşıma görünürlüğü + kayıtlı tercih (port listesi seri anında)
  applyTransportUi();
  updateDumpStatus();
  renderProfile();
  renderRoles();
  renderRecord();
  if (isTauriRuntime()) {
    void restoreLinkPrefs();
    void refreshRecordStatus();
    // Kopma/yeniden bağlanma sonrası düğme durumları durum sorgusundan tazelenir.
    void linkStatus()
      .then((st) => {
        setLinkUi(st || { connected: false });
        // Açılışta zaten bağlı bir SERİ oturum varsa kopmada aynı port/baud ile
        // yeniden bağlanılabilir. BLE durumu cihaz KİMLİĞİ taşımaz (yalnız ad):
        // addan uydurma kimlikle bağlanmak yanlış cihazı hedefler — BLE hedefi
        // yalnız elle başarılı bağlantıdan yazılır.
        if (st?.connected && st.transport === "serial" && st.port) {
          SESSION.setTarget({
            transport: "serial",
            portName: st.port,
            baud: Number(st.baud) || 0,
          });
        }
      })
      .catch(() => {});
  }
}
