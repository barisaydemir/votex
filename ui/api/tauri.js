import { invoke } from "@tauri-apps/api/core";

export const DESKTOP_CAPABILITIES = Object.freeze({
  filePicker: "pick_legacy_dik_json",
  legacyInput: "pick_legacy_input",
  legacyAnalysis: "analyze_legacy_dik_json",
  archive: "list_archive",
  fieldSessions: "set_legacy_field_sessions",
  dta: "launch_dta",
  bluetooth: "bt_scan",
});

export function isTauriRuntime() {
  return typeof window !== "undefined" &&
    (Boolean(window.__TAURI_INTERNALS__) || Boolean(window.__TAURI__?.core));
}

export function hasDesktopCapability(capability) {
  return isTauriRuntime() && Object.values(DESKTOP_CAPABILITIES).includes(String(capability));
}

function invokeDesktop(command, args) {
  const available = isTauriRuntime();
  if (!available) {
    return Promise.reject(new Error(
      "Bu işlem yalnızca VOTEX masaüstü uygulamasında kullanılabilir."
    ));
  }
  return invoke(command, args);
}

export function pickImageFile() {
  return invokeDesktop("pick_image_file");
}

/**
 * HİBRİT sekmesi: görüntü (PNG/JPG) + veri (CSV/DAT) dosyalarını TEK
 * diyalogda çoklu seçimle al.
 *
 * @returns {Promise<Array<{fileName:string, kind:"image"|"data", content:string, sizeBytes:number}>|null>}
 */
export function pickHybridInputs() {
  return invokeDesktop("pick_hybrid_inputs");
}

export function analyzeUploadedImage(req) {
  return invokeDesktop("analyze_uploaded_image", { req });
}

export function buildSurface3d(req) {
  return invokeDesktop("build_surface_3d", { req });
}

export function getDtaLinkStatus() {
  return invokeDesktop("get_dta_link_status");
}

/**
 * SİSTEM → "Tablet bağlantısı" denetimi: sayfa (1421) ve köprü (1422) portlarını
 * gerçek TCP bağlantısıyla, güvenlik duvarı kuralını `netsh` ile ölçer. Portlar
 * ve kural `npm run lan` ile aynıdır (Rust tarafı: `tablet_link::lan_report`).
 */
export function getTabletLanReport() {
  return invokeDesktop("tablet_lan_report");
}

export function getAppSettings() {
  return invokeDesktop("get_app_settings");
}

export function setDtaLaunchPath(path) {
  return invokeDesktop("set_dta_launch_path", { path });
}

export function setAutoLaunchDta(enabled) {
  return invokeDesktop("set_auto_launch_dta", { enabled });
}

export function setSoilProfile(profile) {
  return invokeDesktop("set_soil_profile", { profile });
}

export function setSoilCorrectionEnabled(enabled) {
  return invokeDesktop("set_soil_correction_enabled", { enabled });
}

export function setStructuresThroughRed(enabled) {
  return invokeDesktop("set_structures_through_red", { enabled });
}

export function setHints3dVisible(enabled) {
  return invokeDesktop("set_hints_3d_visible", { enabled });
}

/**
 * Harita okuma scalası (GÖRÜNTÜ sekmesi en/boy metre; 0 = otomatik).
 * `imageBase64` verilirse ölçek o harita için de son kullanılan olarak hatırlanır.
 */
export function setMapScale(widthM, depthM, imageBase64 = null) {
  return invokeDesktop("set_map_scale", { widthM, depthM, imageBase64 });
}

/** Harita için son kullanılan en/boy ölçeğini öner (kayıt yoksa 0/0). */
export function suggestMapScale(imageBase64) {
  return invokeDesktop("suggest_map_scale", { imageBase64 });
}

/** DTA paneli otomatik katlanma süresi (saniye; 0 = hiç katlama). */
export function setDtaPanelAutoCollapse(secs) {
  return invokeDesktop("set_dta_panel_auto_collapse", { secs });
}

export function setLegacyDepthParams(params = {}) {
  return invokeDesktop("set_legacy_depth_params", {
    sensorHeightM: params.sensorHeightM ?? null,
    bipolarSepFactor: params.bipolarSepFactor ?? null,
    dipoleBlend: params.dipoleBlend ?? null,
  });
}

export function setLegacyDepthCalibNotes(notes = []) {
  return invokeDesktop("set_legacy_depth_calib_notes", { notes: Array.isArray(notes) ? notes : [] });
}

export function setLegacyFieldSessions(sessions = {}) {
  return invokeDesktop("set_legacy_field_sessions", { sessions: sessions && typeof sessions === "object" ? sessions : {} });
}

export function setLegacyLearnedThresholds(learned = null) {
  return invokeDesktop("set_legacy_learned_thresholds", { learned });
}

export function setCsvFilterPrefs(prefs) {
  return invokeDesktop("set_csv_filter_prefs", prefs);
}

export function deepStructureScan() {
  return invokeDesktop("deep_structure_scan");
}

export function stagedDepthScan() {
  return invokeDesktop("staged_depth_scan");
}

export function waterYellowScan() {
  return invokeDesktop("water_blue_scan");
}

export function waterBlueScan() {
  return invokeDesktop("water_blue_scan");
}

export function pickDtaLaunchPath() {
  return invokeDesktop("pick_dta_launch_path");
}

export function launchDta() {
  return invokeDesktop("launch_dta");
}

/**
 * "Ekranı yorumla" isteğini DTA'ya iletir.
 *
 * @param {string|null} [viewContext] — arayüz belleği dökümü (görünümün NEDEN
 *   böyle açıldığı: kayıtlı sekme, açık bölümler, HİBRİT dünyası/çerçevesi).
 *   Metin üretimi tek kaynaktadır (`ui/uiMemoryControl.js`) — burada üretilmez.
 */
export function interpretVotexScreen(viewContext = null) {
  return invokeDesktop("interpret_votex_screen", {
    viewContext: viewContext == null ? null : String(viewContext),
  });
}

/** DTA'nın etkin analiz cihazını açıkça seçer; serbest sohbet metninden tahmin edilmez. */
export function setDtaDeviceProfile(profile, { clearCaseContext = false } = {}) {
  return invokeDesktop("set_dta_device_profile", {
    profile: String(profile || ""),
    clearCaseContext: !!clearCaseContext,
  });
}

/** VOTEX panelinden DTA'ya mesaj gönderir (sohbet halkası outbox'una yazar). */
export function sendDtaPanelMessage(text, deviceProfile = null, deviceContext = null) {
  return invokeDesktop("send_dta_panel_message", {
    text,
    deviceProfile: deviceProfile == null ? null : String(deviceProfile),
    deviceContext: deviceContext && typeof deviceContext === "object" ? deviceContext : null,
  });
}

/**
 * DTA'dan çekim raporu ister — DOĞRUDAN eylem (LLM araç seçimi yok).
 * DTA outbox'ındaki `report` sistem mesajını görüp `finish_survey_report`
 * yolunu kendi çalıştırır; ELIC/ekran görüntüsü aramaz.
 */
export function requestDtaReport() {
  return invokeDesktop("request_dta_report");
}

/** CANLI 3D panel durumunu köprüye yayınlar (DTA `get_live_state` okur). */
export function publishLiveState(state) {
  return invokeDesktop("publish_live_state", { payload: state });
}

/** DTA sohbet halkasındaki yeni turları çeker (cursor: son görülen tur id). */
export function getDtaChatSince(cursor = 0) {
  return invokeDesktop("get_dta_chat_since", { cursor });
}

/** Panel→DTA giden, henüz ack'lenmemiş mesajlar. */
export function getDtaChatPending() {
  return invokeDesktop("get_dta_chat_pending");
}

export function getMapDtaHints() {
  return invokeDesktop("get_map_dta_hints");
}

export function setMapDtaHintsEnabled(enabled) {
  return invokeDesktop("set_map_dta_hints_enabled", { enabled });
}

export function getProbEngineStatus() {
  return invokeDesktop("get_prob_engine_status");
}

export function launchProbEngine() {
  return invokeDesktop("launch_prob_engine");
}

export function setProbProfile(profile) {
  return invokeDesktop("set_prob_profile", { profile });
}

export function setAutoLaunchProb(enabled) {
  return invokeDesktop("set_auto_launch_prob", { enabled });
}

export function setProbFallback(enabled) {
  return invokeDesktop("set_prob_fallback", { enabled });
}

export function getLicenseStatus() {
  return invokeDesktop("get_license_status");
}

export function activateLicense(token) {
  return invokeDesktop("activate_license", { token });
}

export function listArchive() {
  return invokeDesktop("list_archive");
}

export function loadArchive(id) {
  return invokeDesktop("load_archive", { id });
}

/**
 * Operatörün yapı doğrulama kararlarını (`confirmed`/`rejected`) arşiv kaydına
 * yazar. Tek yol: `surface.json` → `structures.labels`; etiketli sınama bu
 * kaydı okur. Liste BÜTÜN olarak gönderilir.
 */
export function setStructureLabels(id, labels) {
  return invokeDesktop("set_structure_labels", { id, labels });
}

export function saveLegacyArchive(fileName, content, result, casePackage = null) {
  return invokeDesktop("save_legacy_archive", { fileName, content, result, casePackage });
}

/** Arşiv kaydına tek sayfalık saha raporu iliştirir (field_report.html + hash). */
export function attachFieldReport(id, html) {
  return invokeDesktop("attach_field_report", { id, html });
}

/**
 * Oturum kaydını arşiv kaydına iliştirir (session_record.bin + SHA-256 künyesi).
 * Kayıt hâlâ açıksa Rust reddeder — yarım dosya iliştirilmez.
 */
export function attachSessionRecord(id, path) {
  return invokeDesktop("attach_session_record", { id, path });
}

/** İliştirilmiş kaydın künyesi + sınırlı hex önizlemesi. */
export function loadArchiveRecording(id, maxBytes = 4096) {
  return invokeDesktop("load_archive_recording", { id, maxBytes });
}

/** İliştirilmiş kaydı dosya gezgininde seçili gösterir. */
export function revealArchiveRecording(id) {
  return invokeDesktop("reveal_archive_recording", { id });
}

export function loadLegacyArchive(id) {
  return invokeDesktop("load_legacy_archive", { id });
}

export function deleteArchive(id) {
  return invokeDesktop("delete_archive", { id });
}

export function getAppVersion() {
  return invokeDesktop("get_app_version");
}

export function getUpdateStatus() {
  return invokeDesktop("get_update_status");
}

export function pickUpdatePackage() {
  return invokeDesktop("pick_update_package");
}

export function setUpdatePackagePath(path) {
  return invokeDesktop("set_update_package_path", { path });
}

export function applySuiteUpdate(packagePath) {
  return invokeDesktop("apply_suite_update", { packagePath: packagePath ?? null });
}

export function analyzeCsvData(req) {
  return invokeDesktop("analyze_csv_data", { req });
}

export function buildSurfaceFromCsv(req) {
return invokeDesktop("build_surface_from_csv", { req });
}

export function pickCsvFile() {
  return invokeDesktop("pick_csv_file");
}

export function parseExcelData(base64Content) {
  return invokeDesktop("parse_excel_data", { base64Content });
}

export function analyzeLegacyDikJson(content, fileName, scanStepCount = 0, scanStepSpacingM = 0, depthParams = null) {
  return invokeDesktop("analyze_legacy_dik_json", {
    content,
    fileName: fileName ?? null,
    scanStepCount: Number.isFinite(Number(scanStepCount)) ? Math.max(0, Math.floor(Number(scanStepCount))) : 0,
    scanStepSpacingM: Number.isFinite(Number(scanStepSpacingM)) && Number(scanStepSpacingM) > 0
      ? Number(scanStepSpacingM)
      : null,
    depthParams: depthParams && typeof depthParams === "object" ? depthParams : null,
  });
}

/**
 * Zero-Order Median Leveling — zig-zag heading error (Bx/By striping).
 * @param {string} content Legacy3DMag JSON string
 * @returns {Promise<{
 *   ok: boolean,
 *   message: string,
 *   columns: string[],
 *   data: number[][],
 *   stats: {
 *     referenceMedianX: number,
 *     referenceMedianY: number,
 *     segmentCount: number,
 *     segmentMedians: Array<{
 *       start: number,
 *       end: number,
 *       medianX: number,
 *       medianY: number,
 *       pointCount: number
 *     }>
 *   },
 *   leveledJson: string
 * }>}
 */
export function levelLegacyMagJson(content) {
  return invokeDesktop("level_legacy_mag_json", { content });
}

export function pickLegacyDikJson() {
  return invokeDesktop("pick_legacy_dik_json");
}

/**
 * Legacy dik çekim girdisi seç — JSON ya da ölçüm metni (CSV/DAT).
 * Dönen `kind`: "json" | "data". Case Package içe aktarma bu kapıyı kullanmaz.
 */
export function pickLegacyInput() {
  return invokeDesktop("pick_legacy_input");
}

/** Yakındaki BLE cihazlarını tarar. */
export function btScan(timeoutMs = 4000) {
  return invokeDesktop("bt_scan", { timeoutMs });
}

/** BLE cihazına bağlanır; veri `bt-data` olayıyla akar. */
export function btConnect(deviceId) {
  return invokeDesktop("bt_connect", { deviceId });
}

/** Aktif BLE oturumunu kapatır. */
export function btDisconnect() {
  return invokeDesktop("bt_disconnect");
}

/** BLE oturum durumu. */
export function btLinkStatus() {
  return invokeDesktop("bt_link_status");
}

/** Eşleşmiş/eşleşmemiş Bluetooth cihazlarını listeler (WinRT AEP yolu). */
export function btPairList() {
  return invokeDesktop("bt_pair_list");
}

/** Cihazı verilen PIN ile eşleştirir (boş PIN → 1234). */
export function btPairDevice(deviceId, pin = null) {
  return invokeDesktop("bt_pair_device", { deviceId, pin });
}

/** Sistemde görünen SERİ portlar (Bluetooth SPP portu dâhil). */
export function linkPorts() {
  return invokeDesktop("link_ports");
}

/**
 * Portu kısa süre dinler (oturum KURMAZ): seçili port/baud gerçekten veri veriyor mu?
 * Cihaz Bluetooth üzerinden SPP (COM) ile konuştuğunda doğru portu bulmak için.
 */
export function linkProbe(portName, baud, waitMs = 2500) {
  return invokeDesktop("link_probe", { portName, baud, waitMs });
}

/**
 * TÜM seri portları yaygın hızlarla sırayla dener (tek çağrı).
 * `bauds` verilmezse Rust tarafındaki yaygın liste kullanılır.
 */
export function linkScanPorts(bauds = null, waitMs = 700) {
  return invokeDesktop("link_scan_ports", { bauds, waitMs });
}

/** Seri porta (COM) bağlanır; gelen baytlar `bt-data` olayıyla akar. */
export function linkConnect(portName, baud) {
  return invokeDesktop("link_connect", { portName, baud });
}

/** Açık cihaz oturumunu (BLE ya da seri) kapatır. */
export function linkDisconnect() {
  return invokeDesktop("link_disconnect");
}

/** Açık oturumun taşıması/portu/baud'u ile sayaclarını döner. */
export function linkStatus() {
  return invokeDesktop("link_status");
}

/** Cihaz bağlantısı tercihini kaydeder (taşıma · port · baud). */
export function setDeviceLinkPrefs(transport, port, baud) {
  return invokeDesktop("set_device_link_prefs", { transport, port, baud });
}

/**
 * Cihaz başına alan eşlemesini kaydeder (rol → akıştaki alan adı).
 * Boş eşleme kaydı siler; anahtar `taşıma:cihaz` (ör. "serial:COM5").
 */
export function setDeviceFieldRoles(deviceKey, roles) {
  return invokeDesktop("set_device_field_roles", { deviceKey, roles });
}

/**
 * Cihaz PROFİLİNİ kaydeder — eşleme + birim + alan ölçüsü TEK depo.
 *
 * `profile`: `{ label, roles, unit, fieldWidthM, fieldLengthM }`. Boş profil
 * kaydı siler. Panel eşleme/birim/alan değişiminde buraya yazar; bağlanınca
 * aynı kayıt geri uygulanır.
 */
export function setDeviceProfile(deviceKey, profile) {
  return invokeDesktop("set_device_profile", { deviceKey, profile });
}

/**
 * Oturum kaydını başlatır — gelen ham baytlar eksiksiz `.bin` dosyasına yazılır.
 * Açık kayıt varsa önce kapatılır (tek kayıt kuralı).
 */
export function linkRecordStart(transport, port, baud, meta = {}) {
  return invokeDesktop("link_record_start", {
    transport,
    port,
    baud,
    // KAYIT KÜNYESİ (0.4.531): eşleme/birim/çerçeve kayıt ANINDA saklanır;
    // oynatma bunları İLK tercih olarak okur (ortam değişse de kayıt kendi
    // çözümüyle açılır). Verilmezse `null` → eski davranış.
    fieldRoles: meta.fieldRoles ?? null,
    unit: meta.unit ?? null,
    frame: meta.frame ?? null,
    mappingKey: meta.mappingKey ?? null,
  });
}

/**
 * KAYIT SÜRERKEN bilinen yön işareti ekler (künye `cues.headings`).
 *
 * Kaydın kendi akışında bağımsız yön referansı YOK (jiroskop taşınmıyor —
 * `scripts/headingReferenceProbe.mjs` ile ölçüldü). Operatör cihazı yerdeki
 * işaretli bir yöne tutup bu komutu çağırır: o an damgalanır ve analiz
 * ekranda çizilen açıyı GERÇEK bilinen yönle karşılaştırır.
 */
export function linkRecordHeadingRef(headingDeg, note = null, measuredDeg = null) {
  // `measuredDeg`: o andaki ÖLÇÜLEN ekran açısı — damga kendi akış bağlamıyla
  // yazılsın diye birlikte gönderilir (Rust bağlamı kendi sayaçlarıyla tamamlar).
  return invokeDesktop("link_record_heading_ref", { headingDeg, note, measuredDeg });
}

/**
 * KAYIT SÜRERKEN yakalanan objeyi künyeye ekler (`cues.captures`).
 *
 * Etiket panelde kurulur (`live/detectionCapture`): zaman + objenin ölçülmüş
 * tarama konumu + o andaki ölçülmüş cihaz konumu. Eksik konum `null` gider —
 * Rust 0 yazmaz, satırı reddeder. Böylece yakalanan objeler listesi `.bin`
 * kaydıyla birlikte taşınır ve sonradan künyeden incelenir.
 */
export function linkRecordCapture(tag = {}) {
  return invokeDesktop("link_record_capture", {
    atMs: tag.atMs,
    scanX: tag.scanX ?? null,
    scanY: tag.scanY ?? null,
    deviceX: tag.deviceX ?? null,
    deviceY: tag.deviceY ?? null,
    unit: tag.unit ?? null,
    label: tag.label ?? null,
  });
}

/** Açık oturum kaydını kapatır (meta `complete: true` yazılır). */
export function linkRecordStop() {
  return invokeDesktop("link_record_stop");
}

/**
 * BÖLÜT DÖNÜŞÜ: açık kaydı SATIR SINIRINDA kapatır, yenisini aynı oturumda açar.
 *
 * Karar panelde verilir (`live/segmentTrigger`), yürütme Rust'ta: ham bayt
 * oraya akıyor. Panelin `stop` + `start` yapması satır/carry baytını bölerdi —
 * bu yüzden tek komut. `reason` operatöre, `trigger` künyeye yazılır.
 */
export function linkRecordRotate(reason, trigger = null) {
  return invokeDesktop("link_record_rotate", { reason, trigger });
}

/** Açık kaydın anlık durumu (kayıt yoksa `active: false`). */
export function linkRecordStatus() {
  return invokeDesktop("link_record_status");
}

/**
 * Kayıt klasörünün yolu + son kayıt dosyası + son kayıtlar listesi.
 *
 * Yol Rust tarafında belirlenir (`session_record::record_dir`); JS `%APPDATA%`
 * tahmini kurmaz. Klasör henüz yoksa `exists: false` döner (hata değil).
 * `recent` YENİDEN ESKİYE sıralıdır ve TÜM kayıtları taşır (kesme yok) —
 * panel kendi sıralamasını/kesmesini yazmaz (tek kural).
 *
 * @returns {Promise<{dir:string, exists:boolean, count:number,
 *   latest:{path:string,fileName:string,bytes:number,modifiedMs:number,
 *     complete:boolean|null,name:string|null}|null,
 *   recent:Array<{path:string,fileName:string,bytes:number,modifiedMs:number,
 *     complete:boolean|null,name:string|null}>}>}
 *   `name`: operatörün kayıt adı — kaydın yanındaki analiz notundan
 *   (`RecordingAnalysisNote.name`) okunur; not yoksa/adsızsa `null`
 */
export function sessionRecordingLibrary() {
  return invokeDesktop("session_recording_library");
}

/**
 * Kayıt klasörünü dosya gezgininde açar; yolunu döner.
 *
 * Klasör yolu Rust'ta (`session_record::record_dir`) belirlenir. Klasör henüz
 * oluşmadıysa komut hata döner ve klasör OLUŞTURULMAZ (ilk kayıt oluşturur).
 *
 * @returns {Promise<string>} açılan klasörün yolu
 */
export function openSessionRecordingFolder() {
  return invokeDesktop("session_recording_open_folder");
}

/**
 * Diskten bir oturum kaydı (`.bin`) seçtirir; iptal edilirse `null`.
 * Dosyayı okumaz — okuma `loadSessionRecording`ten geçer (tek yol).
 * @returns {Promise<string|null>}
 */
export function pickSessionRecording() {
  return invokeDesktop("pick_session_recording");
}

/**
 * Kayıt dosyasını okur (CANLI 3D oynatma girdisi).
 *
 * `maxBytes` verilmezse Rust kendi sınırını uygular (32 MB) ve kırpma varsa
 * `truncated: true` döner — sessiz kırpma yok.
 *
 * `transport`/`port` YAN KÜNYEDEN okunur (`session_record` yazar): kayıt ham
 * bayttır ve sütun adı taşımadığı için oynatma sözlüğünü (alan eşlemesi) bu
 * kimlik belirler; künye yoksa ikisi de `null`dır (uydurulmaz).
 *
 * `fieldRoles`/`unit`/`frame`/`mappingKey` de yan künyeden gelir (0.4.531):
 * kayıt anındaki çözüm izleri — oynatmanın ilk tercihi. Eski kayıtta `null`.
 *
 * @returns {Promise<{path:string, fileName:string, bytes:number, totalBytes:number,
 *   base64:string, truncated:boolean, transport:string|null, port:string|null,
 *   fieldRoles:Object|null, unit:string|null, frame:Object|null,
 *   mappingKey:string|null}>}
 */
export function loadSessionRecording(path, maxBytes = null) {
  return invokeDesktop("load_session_recording", { path, maxBytes });
}

/**
 * OTURUMUN BÜTÜN BÖLÜTLERİNİ tek akış olarak okur — 1. bölütten başlayıp.
 *
 * Bölüt dönüşü satır sonunda kesip kalan baytı yeni dosyanın başına taşır
 * (`carryBytes`); Rust dosyaları sırayla ekler, yani oynatma OTURUMUN gerçek
 * ham akışını görür. Verilen yol oturumun herhangi bir bölütü olabilir; sıra
 * künyeden (`segmentIndex`) gelir. Dönen `segments` listesi zinciri söyler;
 * künyesiz/tek dosyada liste BOŞTUR (tek dosya davranışı aynen kalır).
 *
 * @param {string} path kayıt dosyasının TAM yolu (oturumun herhangi bir bölütü)
 * @param {number|null} [maxBytes] zincirin toplam bayt sınırı
 * @returns {Promise<object>} `loadSessionRecording` ile aynı alanlar + `segments`
 */
export function loadSessionRecordingChain(path, maxBytes = null) {
  return invokeDesktop("load_session_recording_chain", { path, maxBytes });
}

/**
 * KAYIT ANALİZ NOTUNU yazar: operatör metrajı + analiz özeti kaydın YANINA
 * (`<kök>.analysis.json`). Ham `.bin`e dokunulmaz.
 *
 * Yol, `pickSessionRecording` → `loadSessionRecording` zincirinden gelir; böylece
 * aynı kayıt sonraki oturumda aynı notu okur. Metraj `{widthM, lengthM}` ve
 * pozitif değilse Rust yazmayı reddeder (sebep döner).
 *
 * @param {string} path kayıt dosyasının TAM yolu
 * @param {object} note `{file, name, frame, rangeUnit, rangeScale, reference, counts, rows}`
 *   `name`: operatörün kayda verdiği ad (ölçüm değil); boş/`null` → alan yazılmaz
 * @returns {Promise<{ok:boolean, path:string}>}
 */
export function saveRecordingAnalysis(path, note) {
  return invokeDesktop("save_recording_analysis", { path, note });
}

/**
 * Kaydın yanındaki analiz notunu okur; yoksa `null`.
 *
 * Bozuk not sessizce yutulmaz: köprü hata döner, çağıran bunu yazabilir.
 *
 * @param {string} path kayıt dosyasının TAM yolu
 * @returns {Promise<object|null>}
 */
export function loadRecordingAnalysis(path) {
  return invokeDesktop("load_recording_analysis", { path });
}

/**
 * SAHA ETİKETİNİ kaydın yanına yazar — TEK yazma yolu.
 *
 * Dosya adı panelde KURULMAZ: Rust kaydın kök adını kullanır (`kayit.bin` →
 * `kayit.json`). Pozitif Δh / şerit metre ve AÇIK nişan onayı Rust'ta doğrulanır;
 * eksikse yazmaz ve sebebini döner.
 *
 * @param {string} path kayıt dosyasının TAM yolu (`.bin`)
 * @param {{dropM:number, tapeM:number, aimed:boolean, note?:string}} label
 * @returns {Promise<string>} yazılan `.json` yolunun TAM hali
 */
export function saveRecordingLabel(path, label) {
  return invokeDesktop("save_recording_label", { path, label });
}

/**
 * SAHA ETİKETİ yazar (CANLI 3D: boşluk satırı doğrulandı/reddedildi).
 *
 * Depo ve doğrulama Rust'ta (`field_labels`): aynı yer yeniden işaretlenirse
 * satır GÜNCELLENİR, kopya üretilmez. Dönen `path` panelin yazdığı dosyadır.
 *
 * @param {{key:string, verdict:string, recording:string|null, scanX:number,
 *   scanY:number, widthM:number|null, lengthM:number|null, depthM:number|null,
 *   kind:string|null, at:string}} label
 * @returns {Promise<{path:string, count:number, updated:boolean, verdict:string}>}
 */
export function saveFieldLabel(label) {
  return invokeDesktop("save_field_label", { label });
}

/** Kaydedilmiş saha etiketleri (işaretler yeniden yüklenince buradan okunur). */
export function fieldLabels() {
  return invokeDesktop("field_labels");
}

/**
 * Saha etiketi ÖZETİ (CANLI 3D'nin tek satırı).
 *
 * Sayım Rust'ta yapılır (`field_labels::summary`): arayüz listeyi kendisi
 * süzmez — "kaç doğrulandı" sorusunun ikinci bir cevabı olmasın.
 *
 * @returns {Promise<{path:string, confirmed:number, rejected:number, total:number}>}
 */
export function fieldLabelSummary() {
  return invokeDesktop("field_label_summary");
}

/**
 * Canlı manyetik sinyal hattına ham 12 sütunlu satırları verir.
 *
 * Ölçüm Rust'ta (`mag_signal.rs`): eğim · yerçekimine hizalı çözümleme · taban
 * sapması · 0–100 görece skor. Satır süzme ve gönderim eşiği arayüzde
 * (`ui/device/magSignal.js`); burası yalnız köprüdür, kural yazma.
 */
export function magSignalPush(rows) {
  return invokeDesktop("mag_signal_push", { rows });
}

/** Tabanı sıfırlar — seviye kaymasının yeri yeni pas/oturum başıdır. */
export function magSignalReset() {
  return invokeDesktop("mag_signal_reset");
}

export function saveFileDialog(content, suggestedName, filterName, filterExts) {
  return invokeDesktop("save_file_dialog", { content, suggestedName, filterName, filterExts });
}

/**
 * Kimlik testi adım pencerelerini SABİT klasöre yazar (diyalog YOK).
 *
 * Diyalog kapatılınca ölçüm kayboluyordu; artık dosya
 * `<veri kökü>/identity/kimlik-pencereleri-<damga>.json` altına düşer ve dönen
 * TAM yol panelde basılır. Klasör/ad kuralı Rust'ta (`identity_export`).
 *
 * @returns {Promise<string>} yazılan dosyanın tam yolu
 */
export function saveIdentityWindows(content) {
  return invokeDesktop("save_identity_windows", { content });
}
