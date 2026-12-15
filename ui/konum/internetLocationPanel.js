/**
 * internetLocationPanel.js — SİSTEM → "Konum (internet)" yüzeyi.
 *
 * İş: `ui/konum/internetLocation.js` kararını DOM'a yazar. Hesap, eşik ve metin
 * ÜRETMEZ: koordinat/yön/hedef/belirsizlik satırları saf modülden gelir (ikinci
 * cümle yok).
 *
 * Davranış:
 *   - Açılışta AĞ İSTEĞİ YAPILMAZ: kayıtlı son konum yaş etiketiyle gösterilir
 *     ("3 dk önce" / "ESKİ") ve yalnız "📍 Konumu bul" ya da KAYITLI otomatik
 *     aralık (kullanıcı daha önce açtıysa) sorgular.
 *   - Elle "Konumu bul" ÖNBELLEK KULLANMAZ (`maximumAge: 0`): operatör "şimdi"
 *     der. Otomatik tur önbelleğe izin verir (`NET_DEVICE_CACHE_MAX_AGE_MS`);
 *     düzeltmenin yaşı her iki yolda da `position.timestamp`ten gelir.
 *   - Kaynak seçimi: "Ağ (IP)" · "Tarayıcı/OS" · "Elle girdi" · "Otomatik".
 *     Elle girdi DOĞRULANMAMIŞ operatör girdisidir; ağ konumu da varsa ikisi
 *     arasındaki mesafe `#netkonum-gap` satırında yazılır (tek jeodezi kaynağı).
 *   - "📍 GPS referansına aktar": koordinatı CSV/KML hattının GPS referansı yapar
 *     (`viewer/gpsTransform.setGpsReference`, yerel 0,0) ve KÖKENİ (kaynak + yaş +
 *     belirsizlik) birlikte yazar; "🧹 Referansı kaldır" yanlış referansı söker.
 *   - Belirsizlik GÖRÜNÜR: ağ (IP) ŞEHİR düzeyi (sembolik daire), tarayıcı
 *     ÖLÇÜLMÜŞ `coords.accuracy` yarıçapı, elle girdi DOĞRULANMADI. Daire ÖLÇEKLİ
 *     DEĞİLDİR (`NET_AREA_SYMBOL_NOTE`) — sahte kesinlik yok.
 *   - Ağ yoksa IP yolu ANINDA düşer (3 × 8 s beklenmez); otomatik tur üst üste
 *     `NET_AUTO_STOP_AFTER_FAILURES` hatadan sonra durur ve "N kez denendi,
 *     durduruldu — elle yenileyin" yazar.
 *   - Panel GİZLİYKEN otomatik tur durur, görünür olunca yaş etiketi tazelenir.
 *   - Durum/yön/belirsizlik satırları `aria-live="polite"`; yön gülü `aria-label`
 *     taşır (ekran okuyucu geçişleri duyar).
 *   - Ayarlar + son konum `votex-net-konum-v1` anahtarında saklanır (`storage`
 *     enjekte edilebilir; testte sahte depo).
 *   - MASAÜSTÜ WebView (`desktop:true`) izin kararı UYGULAMANIN istemindedir
 *     (#1): WebView2 `PermissionRequested` olayı Rust köprüsünde yakalanır,
 *     tarayıcı istemi bastırılır; panel kendi "İzin ver / Engelle" istemini
 *     gösterir (`geoPermissionPrompt.js`) ve yanıt `respond_geo_permission`
 *     komutuyla Rust'a gider. İzin `denied` ise istek yine başlatılmaz.
 *
 * Yaşam döngüsü: `destroy()` zamanlayıcıyı durdurur ve bu panelin bağladığı
 * TÜM dinleyicileri söker (kayıt defteri `listeners`); yeniden bağlama tek
 * seferliktir (`data-net-konum-bound`).
 *
 * Bağlama tek yerde: `ui/main.js` (yalnız masaüstü). Düğüm yoksa sessiz geçer.
 */

import { setStatus } from "../app/status.js";
import { createGeoPermissionPrompt } from "./geoPermissionPrompt.js";
import {
  GPS_REFERENCE_EVENT,
  clearGpsReference,
  getGpsState,
  setGpsReference,
} from "../viewer/gpsTransform.js";
import {
  NET_AUTO_STOP_AFTER_FAILURES,
  NET_DEVICE_CACHE_MAX_AGE_MS,
  NET_FETCH_TIMEOUT_MS,
  NET_OFFLINE_REASON,
  browserLocation,
  fetchInternetLocation,
  formatCoordinate,
  formatDistanceM,
  gpsReferenceText,
  manualFix,
  manualGapText,
  netAutoStopStatus,
  netLocationCopyText,
  netLocationHeadingText,
  netLocationModel,
  netLocationNotes,
  netLocationSummary,
  netLocationTargetText,
  netLocationUncertainty,
  normaliseTarget,
  osmUrl,
  readNetState,
  rememberNetState,
  sourceText,
  validLatLon,
} from "./internetLocation.js";

/** Panel düğüm kimlikleri — `index.html` ve testler aynı sözlüğü okur. */
export const NET_PANEL_IDS = Object.freeze({
  fold: "netkonum-fold",
  status: "netkonum-status",
  coords: "netkonum-coords",
  place: "netkonum-place",
  uncertainty: "netkonum-uncertainty",
  heading: "netkonum-heading",
  targetLine: "netkonum-target-line",
  gap: "netkonum-gap",
  note: "netkonum-note",
  needle: "netkonum-needle",
  area: "netkonum-area",
  dial: "netkonum-dial",
  source: "netkonum-source",
  interval: "netkonum-interval",
  format: "netkonum-format",
  targetLat: "netkonum-target-lat",
  targetLon: "netkonum-target-lon",
  manualLat: "netkonum-manual-lat",
  manualLon: "netkonum-manual-lon",
  fetch: "btn-netkonum-fetch",
  targetSet: "btn-netkonum-target-set",
  targetClear: "btn-netkonum-target-clear",
  manual: "btn-netkonum-manual",
  useGps: "btn-netkonum-gpsref",
  gpsRefClear: "btn-netkonum-gpsref-clear",
  gpsStatus: "netkonum-gps-status",
  osm: "btn-netkonum-osm",
  osmTarget: "btn-netkonum-osm-target",
  copy: "btn-netkonum-copy",
});

/** Bağlanma (asenkron modül yüklemesi) bitene kadar durum satırı bunu söyler. */
export const PREPARING_TEXT = "hazırlanıyor… — panel bağlanınca 'Konumu bul' açılır";

const BUSY_TEXT = "konum sorgulanıyor…";

/**
 * Paneli bağla.
 *
 * @param {{
 *   root?: Document,
 *   storage?: Storage,
 *   fetchImpl?: Function,
 *   geolocation?: object|null,
 *   permissions?: object|null,
 *   desktop?: boolean,
 *   notify?: (msg:string)=>void,
 *   now?: () => number,
 *   timers?: {setInterval:Function, clearInterval:Function},
 *   setGpsRef?: (gps:{lat:number,lon:number}, local:{x:number,z:number}, meta:object)=>void,
 *   clearGpsRef?: () => void,
 *   gpsState?: () => object,
 *   online?: () => boolean,
 *   openUrl?: (url:string) => void,
 *   clipboard?: object|null,
 * }} [options]
 * @returns {{refresh:()=>Promise<object>, destroy:()=>void, getState:()=>object,
 *   model:object}|false} düğüm yoksa/ikinci bağlamada `false`
 */
export function bindInternetLocationPanel({
  root = globalThis.document,
  storage = globalThis.localStorage,
  fetchImpl = globalThis.fetch,
  geolocation = globalThis.navigator?.geolocation,
  permissions = globalThis.navigator?.permissions,
  desktop = false,
  notify = setStatus,
  now = Date.now,
  timers = {
    setInterval: globalThis.setInterval?.bind(globalThis),
    clearInterval: globalThis.clearInterval?.bind(globalThis),
  },
  setGpsRef = setGpsReference,
  clearGpsRef = clearGpsReference,
  gpsState = getGpsState,
  online = () => globalThis.navigator?.onLine !== false,
  openUrl = (url) => globalThis.open?.(url, "_blank", "noopener"),
  clipboard = globalThis.navigator?.clipboard,
} = {}) {
  const el = (id) => root?.getElementById?.(id) || null;
  const fetchBtn = el(NET_PANEL_IDS.fetch);
  if (!fetchBtn) return false;
  if (fetchBtn.dataset?.netKonumBound === "1") return false;
  // "Bağlı" bayrağı dinleyiciler kurulduktan SONRA yazılır. Önce yazılsaydı
  // düğme açık görünür ama ilk tıklama sessizce yutulurdu (0.4.749'da ölçüldü).

  const statusEl = el(NET_PANEL_IDS.status);
  // Bağlanmadan önce düğme kapalıdır; `index.html` de aynı metinle gelir.
  fetchBtn.disabled = true;
  if (statusEl) statusEl.textContent = PREPARING_TEXT;
  const coordsEl = el(NET_PANEL_IDS.coords);
  const placeEl = el(NET_PANEL_IDS.place);
  const uncertaintyEl = el(NET_PANEL_IDS.uncertainty);
  const headingEl = el(NET_PANEL_IDS.heading);
  const targetLineEl = el(NET_PANEL_IDS.targetLine);
  const gapEl = el(NET_PANEL_IDS.gap);
  const noteEl = el(NET_PANEL_IDS.note);
  const needleEl = el(NET_PANEL_IDS.needle);
  const areaEl = el(NET_PANEL_IDS.area);
  const dialEl = el(NET_PANEL_IDS.dial);
  const sourceEl = el(NET_PANEL_IDS.source);
  const intervalEl = el(NET_PANEL_IDS.interval);
  const formatEl = el(NET_PANEL_IDS.format);
  const targetLatEl = el(NET_PANEL_IDS.targetLat);
  const targetLonEl = el(NET_PANEL_IDS.targetLon);
  const manualLatEl = el(NET_PANEL_IDS.manualLat);
  const manualLonEl = el(NET_PANEL_IDS.manualLon);
  const targetSetBtn = el(NET_PANEL_IDS.targetSet);
  const targetClearBtn = el(NET_PANEL_IDS.targetClear);
  const manualBtn = el(NET_PANEL_IDS.manual);
  const useGpsBtn = el(NET_PANEL_IDS.useGps);
  const gpsRefClearBtn = el(NET_PANEL_IDS.gpsRefClear);
  const gpsStatusEl = el(NET_PANEL_IDS.gpsStatus);
  const osmBtn = el(NET_PANEL_IDS.osm);
  const osmTargetBtn = el(NET_PANEL_IDS.osmTarget);
  const copyBtn = el(NET_PANEL_IDS.copy);

  let state = readNetState(storage);
  let lastFix = state.last;
  let previousFix = null;
  // Ağ konumu (IP/tarayıcı) — elle girdiyle KARŞILAŞTIRMA satırının kaynağı.
  let networkFix = lastFix && lastFix.source !== "manual" ? lastFix : null;
  let model = currentModel();
  let busy = false;
  let timer = null;
  let failures = 0;
  let autoStopped = false;
  const listeners = [];

  /** Dinleyici kaydı: `destroy()` hepsini tek yerden söker. */
  function on(element, type, handler) {
    if (!element?.addEventListener) return;
    element.addEventListener(type, handler);
    listeners.push([element, type, handler]);
  }

  function currentModel(target = state.settings.target) {
    return netLocationModel({ fix: lastFix, previousFix, target, now: now() });
  }

  const noteText = () => netLocationNotes(state.settings.source, {
    auto: state.settings.intervalSec > 0,
    desktop,
  });

  function setAttr(element, name, value) {
    if (typeof element?.setAttribute === "function") element.setAttribute(name, value);
  }

  function renderGpsState() {
    if (!gpsStatusEl) return;
    let snapshot = null;
    try {
      snapshot = gpsState?.() || null;
    } catch {
      snapshot = null;
    }
    gpsStatusEl.textContent = snapshot?.active && snapshot.gpsRef
      // KÖKEN (kaynak + yaş + belirsizlik) yan yana yazılır — kaynak uydurulmaz.
      ? `GPS referansı: ${formatCoordinate(snapshot.gpsRef)} · ${gpsReferenceText(snapshot.reference, { now: now() })} · yerel (0, 0)`
      : "GPS referansı: ayarlanmadı";
  }

  /** Modeli yaz; `error` varsa durum satırı onu söyler (eski konum silinmez). */
  function render(next, error = null) {
    if (next) model = next;
    const fix = model.ok ? model.fix : null;
    const uncertainty = netLocationUncertainty(model);
    if (coordsEl) {
      coordsEl.textContent = fix
        ? formatCoordinate(fix, { format: state.settings.format })
        : "—";
    }
    if (placeEl) {
      placeEl.textContent = fix
        ? `${fix.place || "yer adı yok"}${fix.accuracyM !== null ? ` · ±${Math.round(fix.accuracyM)} m` : ""}`
        : "konum alınmadı";
    }
    if (uncertaintyEl) uncertaintyEl.textContent = uncertainty.text;
    if (areaEl) {
      setAttr(areaEl, "r", String(uncertainty.symbolRadius));
      if (areaEl.style) areaEl.style.display = uncertainty.kind === "none" ? "none" : "";
    }
    if (headingEl) headingEl.textContent = netLocationHeadingText(model);
    if (targetLineEl) {
      targetLineEl.textContent = netLocationTargetText(
        state.settings.target,
        model.heading,
        { format: state.settings.format },
      );
    }
    // Elle girdi ile ağ konumu arasındaki mesafe (ikisi de varsa).
    if (gapEl) gapEl.textContent = manualGapText(state.settings.manual, networkFix);
    // Not satırı YALNIZ burada yazılır: masaüstünde "izin isteyemez" notu
    // açılışta ve her kaynak/aralık değişiminde bu render'dan gelir.
    if (noteEl) noteEl.textContent = noteText();
    if (statusEl) {
      // Tur durduysa "N kez denendi, durduruldu — elle yenileyin" KALIR:
      // son hatanın sebebi bu durumu örtmez (dürüst/kalıcı durum).
      statusEl.textContent = autoStopped
        ? netAutoStopStatus(failures)
        : (error || (model.ok ? netLocationSummary(model) : model.reason));
    }
    if (needleEl?.style) {
      const deg = model.heading?.deg;
      needleEl.style.transform = Number.isFinite(deg) ? `rotate(${deg}deg)` : "";
      needleEl.style.display = Number.isFinite(deg) ? "" : "none";
    }
    if (dialEl) {
      const deg = model.heading?.deg;
      // Yön gülü ekran okuyucuya da yönü söyler (pusula iddiası değil).
      setAttr(dialEl, "aria-label", Number.isFinite(deg)
        ? `yön gülü — yön ${Math.round(deg)}° ${model.heading?.name?.short || ""}`.trim()
        : "yön gülü — yön ölçülmedi");
    }
    if (useGpsBtn) useGpsBtn.disabled = !fix;
    if (osmBtn) osmBtn.disabled = !fix;
    if (osmTargetBtn) osmTargetBtn.disabled = !state.settings.target;
    if (copyBtn) copyBtn.disabled = !fix;
    renderGpsState();
  }

  function fillControls() {
    if (sourceEl) sourceEl.value = state.settings.source;
    if (intervalEl) intervalEl.value = String(state.settings.intervalSec);
    if (formatEl) formatEl.value = state.settings.format;
    if (targetLatEl) targetLatEl.value = state.settings.target ? String(state.settings.target.lat) : "";
    if (targetLonEl) targetLonEl.value = state.settings.target ? String(state.settings.target.lon) : "";
    if (manualLatEl) manualLatEl.value = state.settings.manual ? String(state.settings.manual.lat) : "";
    if (manualLonEl) manualLonEl.value = state.settings.manual ? String(state.settings.manual.lon) : "";
  }

  function stopTimer() {
    if (timer !== null) timers?.clearInterval?.(timer);
    timer = null;
  }

  function startTimer() {
    stopTimer();
    const sec = Number(state.settings.intervalSec) || 0;
    // Otomatik tur durduysa ya da panel gizliyse tur KURULMAZ (boşa istek yok).
    if (sec <= 0 || autoStopped || root?.visibilityState === "hidden") return;
    timer = timers?.setInterval?.(() => { void refresh(); }, sec * 1000) ?? null;
  }

  /**
   * Konumu sorgula (kaynak seçimine göre). Aynı anda tek istek.
   * `finally` düğmeyi/durumu her koşulda geri açar (beklenmeyen istisna
   * paneli "sorgulanıyor…"da bırakmaz).
   *
   * @param {{deviceCacheMs?:number}} [options] tarayıcı önbellek sınırı:
   *   elle aramada `0`, otomatik turda `NET_DEVICE_CACHE_MAX_AGE_MS`
   * @returns {Promise<object>} güncel model
   */
  async function refresh({ deviceCacheMs = NET_DEVICE_CACHE_MAX_AGE_MS } = {}) {
    if (busy) return model;
    busy = true;
    if (fetchBtn) fetchBtn.disabled = true;
    if (statusEl) statusEl.textContent = BUSY_TEXT;
    try {
      let fix = null;
      const reasons = [];
      // Ağ yokken IP yolu ANINDA düşer: zaman aşımı beklenmez, hiç istek gitmez.
      const offline = !online();
      // Kaynak tek karar verir: "ip" tarayıcıyı hiç denemez, "device" IP'ye
      // düşmez, "manual" operatör girdisini kullanır, "auto" ikisini sırayla dener.
      if (offline) {
        reasons.push(NET_OFFLINE_REASON);
        if (state.settings.manual) fix = manualFix(state.settings.manual, { now });
      } else if (state.settings.source === "manual") {
        fix = manualFix(state.settings.manual, { now });
        if (!fix) reasons.push("elle girdi yok — enlem/boylam girip 'Elle kaydet'e basın");
        // Elle kaynak AĞ SORGULAMAZ: sapma satırı BİLİNEN son ağ konumuyla
        // yazılır — yeni IP isteği gitmez, operatörün girdisi beklemez.
      } else {
        if (state.settings.source !== "ip") {
          const device = await browserLocation({
            geolocation,
            permissions,
            timeoutMs: NET_FETCH_TIMEOUT_MS,
            maximumAgeMs: deviceCacheMs,
            desktop,
            now,
          });
          if (device.ok) fix = device;
          else reasons.push(device.reason);
        }
        if (!fix && state.settings.source !== "device") {
          const net = await fetchInternetLocation({ fetchImpl, now });
          if (net.ok) fix = net;
          else reasons.push(net.reason);
        }
      }

      if (!fix) {
        failures += 1;
        // Üst üste hatalardan sonra otomatik tur DURUR (sessiz döngü yok).
        if (failures >= NET_AUTO_STOP_AFTER_FAILURES && Number(state.settings.intervalSec) > 0) {
          autoStopped = true;
          stopTimer();
        }
        const reason = reasons.filter(Boolean).join(" · ") || "konum alınamadı";
        render(model, reason);
        notify?.(`⚠ ${reason}`);
        return model;
      }

      failures = 0;
      autoStopped = false;
      previousFix = lastFix && lastFix.at !== fix.at ? lastFix : previousFix;
      lastFix = fix;
      if (fix.source !== "manual") networkFix = fix;
      state = rememberNetState({ settings: state.settings, last: fix }, storage);
      render(currentModel());
      const place = fix.place ? ` · ${fix.place}` : "";
      notify?.(`📍 konum: ${fix.provider}${place}`);
      return model;
    } finally {
      busy = false;
      if (fetchBtn) fetchBtn.disabled = false;
    }
  }

  // ── Olaylar ───────────────────────────────────────────────────────────────
  // Elle arama "şimdi" ister: tarayıcı önbelleği (eski düzeltme) kabul edilmez.
  on(fetchBtn, "click", () => {
    // Elle istek hata sayacını sıfırlar ve durmuş turu yeniden başlatır.
    failures = 0;
    autoStopped = false;
    void refresh({ deviceCacheMs: 0 }).then(() => {
      if (timer === null) startTimer();
    });
  });

  on(sourceEl, "change", () => {
    state = rememberNetState(
      { settings: { ...state.settings, source: sourceEl.value } },
      storage,
    );
    render(model);
    if (sourceEl.value === "manual" && !state.settings.manual && noteEl) {
      noteEl.textContent = "elle girdi yok — enlem/boylam girip 'Elle kaydet'e basın";
    }
  });

  on(intervalEl, "change", () => {
    state = rememberNetState(
      { settings: { ...state.settings, intervalSec: Number(intervalEl.value) } },
      storage,
    );
    failures = 0;
    autoStopped = false;
    startTimer();
    render(model);
  });

  on(formatEl, "change", () => {
    state = rememberNetState(
      { settings: { ...state.settings, format: formatEl.value } },
      storage,
    );
    render(model);
  });

  on(targetSetBtn, "click", () => {
    // Boş alan 0,0 hedefi ÜRETMEZ (`Number("") = 0` tuzağı kapalı).
    const latText = String(targetLatEl?.value ?? "").trim();
    const lonText = String(targetLonEl?.value ?? "").trim();
    const target = latText && lonText
      ? normaliseTarget({ lat: Number(latText), lon: Number(lonText) })
      : null;
    if (!target) {
      if (noteEl) noteEl.textContent = "⚠ hedef geçersiz — enlem -90..90, boylam -180..180";
      notify?.("⚠ hedef geçersiz");
      return;
    }
    state = rememberNetState({ settings: { ...state.settings, target } }, storage);
    render(currentModel(target));
    const distance = model.heading?.distanceM;
    const distanceText = distance !== null && distance !== undefined ? ` · ${formatDistanceM(distance)}` : "";
    notify?.(`🎯 hedef: ${formatCoordinate(target, { format: state.settings.format })}${distanceText}`);
  });

  on(targetClearBtn, "click", () => {
    state = rememberNetState({ settings: { ...state.settings, target: null } }, storage);
    if (targetLatEl) targetLatEl.value = "";
    if (targetLonEl) targetLonEl.value = "";
    render(currentModel());
    notify?.("hedef temizlendi");
  });

  // Elle koordinat: DOĞRULANMAMIŞ operatör girdisi — ölçüm gibi sunulmaz.
  on(manualBtn, "click", () => {
    const latText = String(manualLatEl?.value ?? "").trim();
    const lonText = String(manualLonEl?.value ?? "").trim();
    const point = latText && lonText ? validLatLon(Number(latText), Number(lonText)) : null;
    if (!point) {
      if (noteEl) noteEl.textContent = "⚠ elle girdi geçersiz — enlem -90..90, boylam -180..180";
      notify?.("⚠ elle girdi geçersiz");
      return;
    }
    state = rememberNetState(
      { settings: { ...state.settings, manual: point, source: "manual" } },
      storage,
    );
    if (sourceEl) sourceEl.value = "manual";
    failures = 0;
    autoStopped = false;
    const fix = manualFix(point, { now });
    previousFix = null;
    lastFix = fix;
    state = rememberNetState({ settings: state.settings, last: fix }, storage);
    render(currentModel());
    const gap = manualGapText(point, networkFix);
    notify?.(`📌 elle girdi kaydedildi — doğrulanmadı${gap ? ` · ${gap}` : ""}`);
  });

  on(useGpsBtn, "click", () => {
    const fix = model.ok ? model.fix : null;
    if (!fix) {
      notify?.("⚠ GPS referansı için önce konum alın");
      return;
    }
    try {
      // Köken birlikte yazılır: kaynak + zaman + belirsizlik (CSV/KML satırı).
      setGpsRef?.(
        { lat: fix.lat, lon: fix.lon },
        { x: 0, z: 0 },
        {
          source: fix.source,
          at: fix.at,
          accuracyM: fix.accuracyM,
          place: fix.place,
        },
      );
      renderGpsState();
      notify?.(`📍 GPS referansı ayarlandı — ${sourceText(fix)} · yerel (0, 0)`);
    } catch (error) {
      notify?.(`⚠ GPS referansı yazılamadı: ${error?.message || "bilinmeyen hata"}`);
    }
  });

  // Yanlış referans sessizce takılı kalmasın: operatör geri alabilir.
  on(gpsRefClearBtn, "click", () => {
    try {
      clearGpsRef?.();
      renderGpsState();
      notify?.("🧹 GPS referansı kaldırıldı");
    } catch (error) {
      notify?.(`⚠ GPS referansı kaldırılamadı: ${error?.message || "bilinmeyen hata"}`);
    }
  });

  // Bulunan konumu/hedefi OpenStreetMap'te aç — şehir düzeyindeki düzeltmeyi
  // gözle doğrulamanın en ucuz yolu (harita yalnız tarayıcıda).
  on(osmBtn, "click", () => {
    const fix = model.ok ? model.fix : null;
    const url = fix ? osmUrl(fix) : "";
    if (!url) {
      notify?.("⚠ haritada açılacak konum yok");
      return;
    }
    openUrl?.(url);
    notify?.(`🗺 OSM: ${sourceText(fix)}${fix.source === "ip" ? " · şehir düzeyi" : ""}`);
  });

  on(osmTargetBtn, "click", () => {
    const url = osmUrl(state.settings.target);
    if (!url) {
      notify?.("⚠ haritada açılacak hedef yok");
      return;
    }
    openUrl?.(url);
    notify?.("🗺 OSM: hedef");
  });

  on(copyBtn, "click", async () => {
    const text = netLocationCopyText(model, { format: state.settings.format });
    if (!text) {
      notify?.("⚠ kopyalanacak konum yok");
      return;
    }
    try {
      const write = clipboard?.writeText;
      if (typeof write !== "function") throw new Error("pano yok");
      await write.call(clipboard, text);
      notify?.("📋 konum kopyalandı");
    } catch (error) {
      notify?.(`⚠ kopyalanamadı: ${error?.message || "pano kapalı"}`);
    }
  });

  // Başka yüzey referansı değiştirirse (CSV paneli) bu satır tazelenir.
  on(globalThis.window || globalThis, GPS_REFERENCE_EVENT, renderGpsState);

  // Ağ yok/ağ var: tur durur/başlar ve satır dürüst sebebi yazar.
  const host = globalThis.window || globalThis;
  on(host, "offline", () => {
    stopTimer();
    if (noteEl) noteEl.textContent = NET_OFFLINE_REASON;
    notify?.(`⚠ ${NET_OFFLINE_REASON}`);
  });
  on(host, "online", () => {
    startTimer();
    render(currentModel());
  });

  // Panel gizliyken otomatik tur DURUR; görünür olunca yaş etiketi tazelenir.
  on(root, "visibilitychange", () => {
    if (root?.visibilityState === "hidden") {
      stopTimer();
      return;
    }
    startTimer();
    render(currentModel());
  });

  // #1: konum izni kararı uygulamanın isteminde — Rust `PermissionRequested`
  // köprüsü olayı yayar, istem burada gösterilir, yanıt Rust'a döner.
  const permissionPrompt = desktop
    ? createGeoPermissionPrompt({
        root,
        onStatus: (message) => notify?.(`🔐 ${message}`),
      })
    : null;
  permissionPrompt?.start();

  // ── Açılış ────────────────────────────────────────────────────────────────
  // Dinleyiciler kuruldu: bayrak şimdi yazılır ve düğme açılır (ilk tıklama
  // sessizce yutulmaz — 0.4.749 ölçümü).
  if (fetchBtn.dataset) fetchBtn.dataset.netKonumBound = "1";
  fetchBtn.disabled = false;
  fillControls();
  render(model);
  startTimer();
  // Kayıtlı aralık AÇIKSA (operatör daha önce seçtiyse) ilk sorgu hemen koşar;
  // varsayılan "Kapalı"da açılışta ağ isteği YOKTUR.
  if (Number(state.settings.intervalSec) > 0) void refresh();

  return {
    refresh,
    destroy() {
      stopTimer();
      permissionPrompt?.destroy();
      for (const [element, type, handler] of listeners.splice(0)) {
        element.removeEventListener?.(type, handler);
      }
      if (fetchBtn?.dataset) delete fetchBtn.dataset.netKonumBound;
      // Söküldükten sonra tıklama istek üretmez: düğme kapalı, satır dürüst.
      if (fetchBtn) fetchBtn.disabled = true;
      if (statusEl) statusEl.textContent = PREPARING_TEXT;
    },
    getState() {
      return {
        settings: state.settings,
        last: lastFix,
        model,
        failures,
        autoStopped,
      };
    },
    get model() {
      return model;
    },
  };
}
