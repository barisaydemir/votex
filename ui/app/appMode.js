/**
 * appMode.js — Tek kaynak ağacı, iki program.
 *
 *   elic    → VOTEX      (Proton ELIC / DTA; GÖRÜNTÜ · CSV · HİBRİT · CANLI 3D · ARAÇLAR · SİSTEM)
 *   artemis → VOTEXARTEMIS (Artemis cihazı / LEGACY3DMAG; CANLI 3D · LEGACY3DMAG · ARAÇLAR · SİSTEM)
 *
 * Ayrım derleme zamanındadır: `vite build --mode artemis` → `.env.artemis`
 * dosyasındaki `VITE_APP_MODE=artemis` okur ve çıktıyı `dist-artemis/` altına
 * yazar (bkz. vite.config.js). Varsayılan mod `elic`'tir; bayrak yoksa (test,
 * düz `vite build`) program Votex olur.
 *
 * ÜÇ KATMAN (ayrı geliştirme + özellik kaybı olmaması bu katmanlara bağlı):
 *   1) Çekirdek  — ortak: src-tauri/*, ui/viewer/*, ui/app/*, ui/api/*, ui/i18n/*
 *      Buraya yapılan iyileştirme İKİ programa da gider; moda bölmeyin.
 *   2) Modül     — moda özel UI: MODULE_REGISTRY.owner. Ayrı geliştirme burada.
 *   3) Kabuk     — ray/görünürlük, pencere kimliği, veri dizini, build/installer.
 *
 * MODULE_REGISTRY modül sahipliğinin TEK kaynağıdır: ray butonları
 * (ui/modules/rail.js), görünürlük kararları ve paketleme öncesi mod
 * sözleşmesi kontrolü (modules/dft_packager/build_single_setup.py) buradan
 * türetilir. Paralel bir modül listesi yazmayın — python tarafındaki ayna
 * (RAIL_MODULES_BY_MODE / MODE_REQUIRED_*) testlerle bu dosyaya kilitlidir.
 *
 * Kullanıcı verisi ayrımı bu dosyada DEĞİL, çalışan exe adındadır
 * (Rust: src-tauri/src/app_identity.rs → %APPDATA%\Votex | %APPDATA%\VotexArtemis).
 */

export const APP_MODE_ELIC = "elic";
export const APP_MODE_ARTEMIS = "artemis";

/** Moda bağlı olmayan modül sahibi: iki programda da görünür (ARAÇLAR, SİSTEM). */
export const MODULE_OWNER_SHARED = "shared";

/** Derleme zamanı modu (bilinmeyen/eksik değer güvenli tarafa düşer). */
export const APP_MODE = (() => {
  const raw = String(import.meta.env?.VITE_APP_MODE || "")
    .trim()
    .toLowerCase();
  return raw === APP_MODE_ARTEMIS ? APP_MODE_ARTEMIS : APP_MODE_ELIC;
})();

/** Bilinmeyen mod güvenli tarafa (Votex) düşer. */
export function normalizeMode(mode) {
  return mode === APP_MODE_ARTEMIS ? APP_MODE_ARTEMIS : APP_MODE_ELIC;
}

/**
 * UI modül kaydı — modül sahipliğinin TEK kaynağı.
 *
 *   owner  : bu modülün programı ("elic" | "artemis" | "shared")
 *   label  : ray butonu başlığı
 *   note   : ray butonu alt notu (heartbeat'e de gider)
 *   fold   : bu modül aktifken görünen üst içerik id'leri (diğerleri gizli)
 *   entry  : modülün ana kaynak dosyası, DEPO GÖRELİ yol (null = ayrı panel yok)
 *   bind   : entry'nin dışa aktardığı bağlayıcı (null = bağlanacak fonksiyon yok)
 *   lazy   : ray ilk açılışta yükler mi (statik import haritası rail.js'te)
 *
 * SIRA KANONİKTİR: modül listeleri (modulesForMode / MODULE_NAMES) bu kayıt
 * sırasını izler. Ray butonlarının DOM sırası index.html'den gelir; ray yalnız
 * izinli olmayan butonları kaldırır, yeniden sıralamaz.
 * LEGACY3DMAG burada `lazy: false` — ray yüklemez; Artemis'te main.js bağlar,
 * Votex'te arşivden erişilebilirlik için csvPanel bağlar (bkz. SHARED_CORE).
 */
export const MODULE_REGISTRY = Object.freeze({
  image: Object.freeze({
    owner: APP_MODE_ELIC,
    label: "GÖRÜNTÜ",
    note: "DTA / PROTON ELIC",
    fold: Object.freeze([]),
    entry: null,
    bind: null,
    lazy: false,
  }),
  csv: Object.freeze({
    owner: APP_MODE_ELIC,
    label: "CSV VERİ",
    note: "İÇE AKTARMA / HARİTA",
    fold: Object.freeze(["csv-fold"]),
    entry: "ui/ui/csvPanel.js",
    bind: "bindCsvPanel",
    lazy: true,
  }),
  hybrid: Object.freeze({
    owner: APP_MODE_ELIC,
    label: "HİBRİT",
    note: "IMAGE + CSV",
    fold: Object.freeze(["unified-fold"]),
    entry: "ui/hybrid/unifiedPanel.js",
    bind: "bindUnifiedPanel",
    lazy: true,
  }),
  live: Object.freeze({
    // 0.4.456: CANLI 3D PAYLAŞILAN modüldür. Artemis operatörü bağlı cihazın
    // akışını canlı 3B'de görmek istedi (boşluk mavi · metal kırmızı · derinlik
    // sinyalden); hat zaten vardı ama modül ELIC sahibi olduğu için Artemis
    // derlemesinde ray butonu SİLİNİYORDU. Sahip değişti, hat değişmedi.
    owner: MODULE_OWNER_SHARED,
    label: "CANLI 3D",
    note: "AKIŞ / KAYIT / OYNATMA",
    fold: Object.freeze(["live-fold"]),
    entry: "ui/live/livePanel.js",
    bind: "bindLivePanel",
    lazy: true,
  }),
  radar: Object.freeze({
    // AYRI BAKIŞ AÇISI: gerçek ölçümden noktasal 3B derinlik haritası.
    // CANLI 3D'nin akış/kayıt hattından bağımsızdır: sekme açılınca katman
    // kurulur, sekmeden çıkınca kaldırılır — CANLI 3D sahnesi kirlenmez.
    owner: APP_MODE_ELIC,
    label: "3D RADAR",
    note: "DERİNLİK HARİTASI",
    fold: Object.freeze(["radar-fold"]),
    entry: null,
    bind: null,
    lazy: false,
  }),
  recording: Object.freeze({
    // KAYIT ANALİZİ: tek çekim · tek analiz. Kayıt oynatma CANLI 3D'de zaten
    // var; bu sekme analizi BİR kez koşup tespitleri hükme böler (çiz/aday/ele).
    // VOTEX tarafındadır: kayıtlar `%APPDATA%\Votex` altındadır.
    owner: APP_MODE_ELIC,
    label: "KAYIT ANALİZİ",
    note: "TEK ÇEKİM / TEK ANALİZ",
    fold: Object.freeze(["recording-fold"]),
    entry: "ui/recording/recordingPanel.js",
    bind: "bindRecordingPanel",
    lazy: true,
  }),
  legacy: Object.freeze({
    owner: APP_MODE_ARTEMIS,
    label: "LEGACY3DMAG",
    note: "JSON / CSV / DAT DİK TARAMA",
    fold: Object.freeze(["legacy-fold"]),
    entry: "ui/ui/legacyDikPanel.js",
    bind: "bindLegacyDikPanel",
    lazy: false,
  }),
  tools: Object.freeze({
    owner: MODULE_OWNER_SHARED,
    label: "ARAÇLAR",
    note: "ANALİZ / RAPOR / ÖLÇÜM",
    // Cihaz bağlantısı (device-fold) BURADA: ARAÇLAR paylaşılan modüldür, yani
    // kutu tek kopyayla iki programda da erişilebilir olur. Üst içerik kimliği
    // tek modüle aittir (appMode.test.js bu kuralı kilitler) — ikinci modüle
    // yazmak yerine paylaşılan modül seçildi.
    fold: Object.freeze(["tools-fold", "device-fold"]),
    entry: null,
    bind: null,
    lazy: false,
  }),
  sys: Object.freeze({
    owner: MODULE_OWNER_SHARED,
    label: "SİSTEM",
    note: "AYARLAR / ARŞİV",
    fold: Object.freeze([
      "dta-settings-fold",
      "vpe-settings-fold",
      "archive-fold",
      "update-fold",
      "tablet-fold",
      "netkonum-fold",
      "ui-settings-fold",
    ]),
    entry: null,
    bind: null,
    lazy: false,
  }),
});

/** Kayıt sırası = ray sırası (moda göre filtrelenir). */
export const MODULE_NAMES = Object.freeze(Object.keys(MODULE_REGISTRY));

/**
 * Moda ÖZEL modüllerin ORTAK ÇEKİRDEK parçaları — iki programda da yaşar.
 *
 * Karar: VOTEX arşivden eski bir LEGACY3DMAG vakasını açıp göstermeye devam
 * eder (ui/ui/archive.js → renderLegacyDikPanel). Bu yüzden model, seçim,
 * overlay ve paket katmanı çekirdektir: buraya yapılan düzeltme Artemis'e de
 * gider, kaybolmaz. Moda bölerseniz Votex'te özellik kaybı olur.
 */
export const SHARED_CORE = Object.freeze({
  legacy: Object.freeze([
    "ui/viewer/legacyDikModel.js",
    "ui/viewer/legacyCaseStore.js",
    "ui/viewer/legacyCasePackage.js",
    "ui/viewer/legacyDikOverlay.js",
    "ui/ui/archive.js",
  ]),
});

export function moduleRegistry() {
  return MODULE_REGISTRY;
}

/** Modülün sahibi ("elic" | "artemis" | "shared") ya da bilinmeyen modülde null. */
export function moduleOwner(name) {
  return MODULE_REGISTRY[name]?.owner ?? null;
}

/** Modül kaydının tamamı (yoksa null). */
export function moduleInfo(name) {
  return MODULE_REGISTRY[name] ?? null;
}

/** Bir modülün gösterdiği üst içerik id'leri (bilinmeyen modülde boş). */
export function foldsForModule(name) {
  return [...(MODULE_REGISTRY[name]?.fold || [])];
}

/** Modül → görünür üst içerik haritası (ray `applyScreen` için). */
export function moduleFoldGroups() {
  const out = {};
  for (const name of MODULE_NAMES) out[name] = foldsForModule(name);
  return out;
}

/** Modülün ana kaynak dosyası (depo göreli) — yoksa null. */
export function moduleEntry(name) {
  return MODULE_REGISTRY[name]?.entry ?? null;
}

/** Ray'ın ilk açılışta yüklediği modüller (statik import haritası rail.js'te). */
export function lazyModuleNames() {
  return MODULE_NAMES.filter((name) => MODULE_REGISTRY[name].lazy);
}

/** Verilen sahibe ait modüller ("shared" → iki programda da görünenler). */
export function modulesOwnedBy(owner) {
  return MODULE_NAMES.filter((name) => MODULE_REGISTRY[name].owner === owner);
}

export function isModuleAllowed(name, mode = APP_MODE) {
  const owner = moduleOwner(name);
  if (!owner) return false;
  return owner === MODULE_OWNER_SHARED || owner === normalizeMode(mode);
}

/** Moda göre görünen modüller (ray sırası bu sıradır). */
export function modulesForMode(mode = APP_MODE) {
  const m = normalizeMode(mode);
  return MODULE_NAMES.filter((name) => isModuleAllowed(name, m));
}

export function defaultModuleFor(mode = APP_MODE) {
  const m = normalizeMode(mode);
  const preferred = DEFAULT_MODULE_BY_MODE[m];
  return isModuleAllowed(preferred, m) ? preferred : modulesForMode(m)[0];
}

export function appLabelFor(mode = APP_MODE) {
  return APP_LABEL_BY_MODE[normalizeMode(mode)];
}

export function isArtemisMode(mode = APP_MODE) {
  return normalizeMode(mode) === APP_MODE_ARTEMIS;
}

/** Moda göre görünen modüller (kayıttan türetilir; raylı sıralama aynıdır). */
export const MODULES_BY_MODE = Object.freeze({
  [APP_MODE_ELIC]: Object.freeze(modulesForMode(APP_MODE_ELIC)),
  [APP_MODE_ARTEMIS]: Object.freeze(modulesForMode(APP_MODE_ARTEMIS)),
});

/** Moda göre açılış modülü. */
export const DEFAULT_MODULE_BY_MODE = Object.freeze({
  [APP_MODE_ELIC]: "image",
  [APP_MODE_ARTEMIS]: "legacy",
});

/** Pencere/başlık için kısa program adı. */
export const APP_LABEL_BY_MODE = Object.freeze({
  [APP_MODE_ELIC]: "VOTEX",
  [APP_MODE_ARTEMIS]: "VOTEXARTEMIS",
});
