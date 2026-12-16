import { normaliseGuidanceBands, normaliseGuidanceSamples } from "../live/targetGuidance.js";
import { shotMode } from "../live/captureMode.js";
import { normaliseObjectSizeOrder } from "../hybrid/objectSizeOrder.js";
import { normaliseMergeClasses } from "../live/metalInVoid.js";
/**
 * uiMemory.js — arayüz BELLEĞİ: son seçilen sekme + sağ panel bölümlerinin
 * açık/kapalı durumu oturumlar arasında hatırlanır.
 *
 * Neden: uygulama her açılışta varsayılan modüle dönüyordu ve sağ panelin tüm
 * bölümleri kapalı başlıyordu; operatör aynı bölümleri her seferinde yeniden
 * açıyordu. Bellek KULLANICI TERCİHİDİR, ölçüm değildir: kayıt yoksa ya da
 * okunamıyorsa bugünkü davranış aynen korunur (varsayılan sekme, kapalı
 * bölümler) — uydurma durum üretilmez.
 *
 * Depolama deseni çekirdekteki diğer kullanıcı tercihleriyle AYNIdır
 * (`ui/ui/stageLayout.js`, `themeToggle.js`, `unifiedPanel.js` çerçeve ölçüsü):
 * `localStorage`, bozuk/erişilemez depoda sessiz geçiş. İkinci bir depolama
 * yolu (dosya, Tauri ayarı) yazmayın — arayüz belleği tarayıcı tarafında kalır.
 *
 * Karar saf tutulur (`resolveStartModule`, `rememberedFoldOpen`, `normaliseHybridFrame`);
 * okuyan/yazan yerler: `ui/modules/rail.js` (sekme), `ui/ui/treeAnimate.js` (sağ
 * panel katlanmaları) ve `ui/hybrid/unifiedPanel.js` (HİBRİT 3B dünyası + metraj
 * çerçevesi + kademe süzgeci + ısı katmanı saydamlığı — eski `votex.hybrid.frame.v1`
 * anahtarı buraya taşınır). Bölüm anahtarı işaretten gelir (`data-panel-fold`).
 *
 * Isı saydamlığı burada yalnız SAKLAMA BİÇİMİ olarak doğrulanır (`0 < v <= 1`):
 * gerçek aralık/kırpma kararı `ui/hybrid/gridRender.js`tedir
 * (`normaliseHeatOpacity`); buraya ikinci bir eşik yazılmaz.
 *
 * Doğrulamanın bir kısmı bilerek HİBRİT tarafından okunur (`ui/hybrid/tierFilter.js`,
 * saf modül): kademe süzgecinin anahtar listesi ve gevşetme kuralı TEK yerde
 * durur — burada ikinci bir kademe listesi yazılmaz.
 */

import { TIER_KEYS, normaliseTierFilter } from "../hybrid/tierFilter.js";

export const UI_MEMORY_STORAGE_KEY = "votex-ui-memory-v1";

/**
 * Metraj çerçevesi kaydı (en × boy, metre): iki POZİTİF sonlu sayı; aksi hâlde
 * `null` — yarım/bozuk kayıttan ölçü uydurulmaz (çerçeve tek kaynak:
 * `ui/hybrid/frameScale.js` doğrulaması, burası yalnız saklama biçimi).
 */
export function normaliseHybridFrame(value) {
  const widthM = Number(value?.widthM);
  const lengthM = Number(value?.lengthM);
  if (!Number.isFinite(widthM) || widthM <= 0) return null;
  if (!Number.isFinite(lengthM) || lengthM <= 0) return null;
  return { widthM, lengthM };
}

/**
 * HİBRİT kademe süzgeci kaydı (`hybridTierFilter`): güçlü/orta/zayıf için ÜÇ
 * boolean. Eksik/bozuk kayıt `null` sayılır — yarım süzgeç geri yüklenmez,
 * çünkü yarısı uygulanan bir süzgeç operatörün görmediği tespitleri gizler.
 * Anahtar listesi `ui/hybrid/tierFilter.js`ten okunur (`TIER_KEYS`).
 */
export function normaliseHybridTierFilter(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (!TIER_KEYS.every((key) => typeof value[key] === "boolean")) return null;
  return normaliseTierFilter(value);
}

/**
 * HİBRİT ısı katmanı saydamlığı kaydı (`hybridHeatOpacity`): 0–1 arası kesir.
 *
 * Depoda TERCİHİN KENDİSİ (0.25) durur — yüzde biçimi yalnız gösterimdir
 * (`gridRender.supportHeatOpacityText`). Okunamayan/kapsam dışı değer `null`
 * sayılır: bozuk kayıttan saydamlık uydurulmaz, kayıtlı tercih uygulanmaz.
 * Aralığın alt sınırı (0.1) BURADA değil `gridRender.normaliseHeatOpacity`de
 * uygulanır — burası yalnız "kesir mi?" sorusunu yanıtlar.
 */
export function normaliseHybridHeatOpacity(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 1) return null;
  return n;
}

/**
 * CANLI 3D plan azimutu kaydı (`livePlanAzimuth`): yatay bakış yönü.
 *
 * Neden saklanır: kadraj yönünü her kayıtta yeniden seçmek haritayı bir yüklemede
 * 45° döndürüp ötekinde döndürmüyordu — operatör aynı sahaya her seferinde başka
 * yönden bakıyordu. Kayıt yalnız YÖNÜ taşır (birim yatay vektör), derece/açı
 * değil; yükseliş yine kayıttan ölçülür (`viewFit.planDirectionFor`).
 *
 * Biçim: iki sonlu sayı + sıfırdan farklı uzunluk → birime çevrilir; aksi hâlde
 * `null` (bozuk kayıttan yön uydurulmaz, seçim serbest kalır).
 */
export function normaliseLivePlanAzimuth(value) {
  const x = Number(value?.x);
  const z = Number(value?.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const length = Math.hypot(x, z);
  if (!(length > 1e-9)) return null;
  return { x: x / length, z: z / length };
}

/**
 * CANLI 3D 3B önizlemesinin tur süresi kaydı (`liveMiniTurnSeconds`).
 *
 * Burada yalnız SAKLAMA BİÇİMİ doğrulanır (pozitif sonlu sayı — saniye);
 * 8…120 sn aralığı/kırpma kararı `ui/live/liveMiniView.js` → `clampTurnSeconds`
 * içindedir (ikinci bir eşik yazma). Bozuk kayıt `null` sayılır: tur süresi
 * uydurulmaz, varsayılan tur uygulanır.
 */
export function normaliseLiveMiniTurnSec(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * CANLI 3D 3B önizlemesinin KİP kaydı (`liveMiniMode`).
 *
 * Burada yalnız SAKLAMA BİÇİMİ doğrulanır (boş olmayan dizge, küçük harf);
 * hangi kiplerin geçerli olduğu ve bilinmeyen değerin düştüğü varsayılan
 * `ui/live/liveMiniView.js` → `MINI_MODES` + `miniMode`tedir (ikinci kip
 * sözlüğü yazma). Tanınmayan bir dizge saklanırsa açılışta `miniMode` onu
 * varsayılana indirir — panel kendi ikinci doğrulamasını yapmaz.
 */
export function normaliseLiveMiniMode(value) {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return key || null;
}

/**
 * CANLI 3D kartlarının katlanma durumu (`liveFolds`) ve SON DURUM satırı
 * (`liveCards`).
 *
 * Neden: kartlar kapalı başlıyor; uygulama yeniden açıldığında operatörün
 * açtığı kart yine açık olmalı ve kart kapalıyken "en son ne olmuştu" (kayıt
 * sürüyordu / analiz hazırdı) okunabilmeli. Durum metni CANLI İDDİA DEĞİLDİR:
 * geri yüklenirken "son durum (SS:DD) · …" diye yazılır — panel, kopmuş bir
 * kaydı "sürüyor" gibi gösteremez. Bu yüzden kayıt ZAMAN DAMGASI taşır.
 */
export const LIVE_FOLD_KEYS = Object.freeze([
  "record",
  "frame",
  "replay",
  "identity",
  "detections",
]);

/** Kart durumu metninin üst sınırı (dar özette kırpılır, depoda şişmez). */
export const LIVE_CARD_MAX_CHARS = 200;

/** Sağ panel bölümünün kalıcı anahtarı (markup işareti). */
export const INTEL_FOLD_ATTR = "data-panel-fold";

/** Sınırsız büyümeyi engelle: fazlası yok sayılır. */
export const UI_MEMORY_MAX_FOLDS = 64;

/** Kayıt yoksa geçerli bellek. */
export function normalizeUiMemory(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const rawModule = typeof source.module === "string" ? source.module.trim() : "";
  const folds = {};
  const rawFolds =
    source.intelFolds && typeof source.intelFolds === "object" && !Array.isArray(source.intelFolds)
      ? source.intelFolds
      : {};
  for (const [rawKey, open] of Object.entries(rawFolds)) {
    // Yalnız boolean durum kabul edilir — bozuk kayıt uydurmaya çevrilmez.
    if (typeof open !== "boolean") continue;
    const key = String(rawKey).trim();
    if (!key) continue;
    folds[key] = open;
    if (Object.keys(folds).length >= UI_MEMORY_MAX_FOLDS) break;
  }
  const rawWorld = typeof source.hybridWorld === "string" ? source.hybridWorld.trim().toLowerCase() : "";
  const normalized = {
    module: rawModule || null,
    intelFolds: folds,
    // HİBRİT görünüm belleği: son seçilen 3B dünya + metraj çerçevesi.
    // Dünyanın GEÇERLİ olup olmadığına sahne karar verir (worldLayers.SCENE_WORLDS) —
    // burada yalnız okunur bir dizge saklanır, uydurma dünya yazılmaz.
    hybridWorld: rawWorld || null,
    hybridFrame: normaliseHybridFrame(source.hybridFrame),
    // KAYIT ANALİZİ metrajı — HİBRİT çerçevesinden AYRI tercih: kayıt sekmesine
    // girilen en/boy sonraki açılışta geri gelir. Aynı saklama biçimi kuralı
    // (iki pozitif sonlu sayı, `normaliseHybridFrame`).
    recordingFrame: normaliseHybridFrame(source.recordingFrame),
    // KAYIT ANALİZİ otomatik kadraj (yeni analizde kamera yapılara oturur);
    // kayıt yoksa AÇIK — 0.4.658 "dar alan" düzeltmesi varsayılan kalır.
    recordingAutoFrame: normaliseRecordingAutoFrame(source.recordingAutoFrame),
    // KAYIT ANALİZİ manyetik yüzey görünürlüğü (gösterim tercihi); yoksa AÇIK.
    recordingSurface: normaliseRecordingSurface(source.recordingSurface),

    // HİBRİT kademe süzgeci tercihi (güçlü/orta/zayıf); kayıt yoksa `null`.
    hybridTierFilter: normaliseHybridTierFilter(source.hybridTierFilter),
    // HİBRİT ısı katmanı saydamlığı (0–1 kesir); kayıt yok/bozuksa `null`.
    hybridHeatOpacity: normaliseHybridHeatOpacity(source.hybridHeatOpacity),
    // CANLI 3D harita yönü (birim yatay vektör); kayıt yok/bozuksa `null`.
    livePlanAzimuth: normaliseLivePlanAzimuth(source.livePlanAzimuth),
    // CANLI 3D haritanın üstü = çekim ekseni mi? (yalnız `true` açık sayılır)
    liveScanUp: source.liveScanUp === true,
    // CANLI 3D 3B önizleme tur süresi (sn); kayıt yok/bozuksa `null`.
    liveMiniTurnSeconds: normaliseLiveMiniTurnSec(source.liveMiniTurnSeconds),
    // CANLI 3D 3B önizleme KİPİ (`side` · `orbit` · `target`); kayıt yoksa `null`.
    liveMiniMode: normaliseLiveMiniMode(source.liveMiniMode),
    // CANLI 3D "tek 3B ekran" (sağdaki 3B kartı gizli); kayıt yoksa `false`.
    liveMiniMerged: normaliseLiveMiniMerged(source.liveMiniMerged),
    // Dönüş bant sınırları: doğrulama TEK yerde (`live/targetGuidance`).
    guidanceBands: normaliseGuidanceBands(source.guidanceBands),
    // Ölçüm halkası (sahada biriken açı örnekleri) — doğrulama aynı modülde.
    guidanceSamples: normaliseGuidanceSamples(source.guidanceSamples),
    // CANLI 3D eş zamanlı analiz aralığı (ms); kayıt yok/bozuksa `null`.
    liveAutoInterval: normaliseLiveAutoInterval(source.liveAutoInterval),
    // CANLI 3D birleştirme sınıfları (boşluk · tünel · oda · metal): yalnız
    // açık `false` kapatır, kayıt yok/bozuksa hepsi AÇIK (`metalInVoid`).
    liveMergeClasses: normaliseMergeClasses(source.liveMergeClasses),
    // CANLI 3D yerleşim TEŞHİS satırı görünürlüğü; kayıt yoksa `true` (AÇIK).
    livePlacementNote: normaliseLivePlacementNote(source.livePlacementNote),
    // CANLI 3D 🎯 OTOMATİK KADRAJ; kayıt yoksa `true` (AÇIK).
    liveAutoRefit: normaliseLiveAutoRefit(source.liveAutoRefit),
    // CANLI 3D ÇEKİM KİPİ (sabit · hareketli · hedef); kayıt yoksa sabit (cihaz
    // sabit, sensör taranıyor) — tercih oturumlar arası bu alanda saklanır.
    liveShotMode: shotMode(source.liveShotMode),
    // SABİT çekimin girdiği tarama alanı (en × boy, metre); yoksa `null`.
    liveShotArea: normaliseHybridFrame(source.liveShotArea),
    // LİTE tablet aktarım klasörü (USB); kayıt yok/bozuksa `null`.
    exportFolder: normaliseExportFolder(source.exportFolder),
  };
  // KAYIT ANALİZİ onayları: kayıt YOKSA alan da yazılmaz — eski kayıtların
  // biçimi birebir korunur, boş depo localStorage'a yazılmaz.
  const recordingApprovals = normaliseRecordingApprovals(source.recordingApprovals);
  if (Object.keys(recordingApprovals).length) normalized.recordingApprovals = recordingApprovals;
  // İsim penceresinden gizlenen adlar: kayıt YOKSA alan da yazılmaz.
  const hiddenNames = normaliseHiddenRecordNames(source.hiddenRecordNames);
  if (hiddenNames.length) normalized.hiddenRecordNames = hiddenNames;
  // CANLI 3D kartları (açık/kapalı + son durum): kayıt YOKSA alan da yazılmaz —
  // eski kayıtların biçimi birebir korunur (boş alan uydurulmaz).
  const liveFolds = normaliseLiveFolds(source.liveFolds);
  if (Object.keys(liveFolds).length) normalized.liveFolds = liveFolds;
  const liveCards = normaliseLiveCards(source.liveCards);
  if (Object.keys(liveCards).length) normalized.liveCards = liveCards;
  // Obje ÇİZİM SIRASI yalnız YAZILMIŞSA taşınır: eski kayıtların biçimi
  // değişmez; kayıt yoksa okuyan varsayılana düşer (AÇIK — `objectSizeOrder`).
  if (source.liveSizeOrder !== undefined) {
    normalized.liveSizeOrder = normaliseObjectSizeOrder(source.liveSizeOrder);
  }
  return normalized;
}

/**
 * Kart katlanma kaydı: yalnız BİLİNEN anahtarlar + boolean; tanınmayan anahtar
 * yok sayılır (eski sürümün bıraktığı çöp geri yüklenmez).
 */
export function normaliseLiveFolds(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const out = {};
  for (const key of LIVE_FOLD_KEYS) {
    if (typeof source[key] === "boolean") out[key] = source[key];
  }
  return out;
}

/**
 * Kart son durumu: metin + zaman damgası. Metin kırpılır (depo şişmesin),
 * damga geçerli bir zaman değilse kayıt TAMAMEN düşer — "ne zaman?" bilgisi
 * olmayan durum satırı, canlı durumla karıştırılabilir.
 */
export function normaliseLiveCards(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const out = {};
  for (const key of LIVE_FOLD_KEYS) {
    const card = source[key];
    if (!card || typeof card !== "object") continue;
    const at = Number(card.at);
    const state = typeof card.state === "string" ? card.state.trim() : "";
    if (!Number.isFinite(at) || at <= 0 || !state) continue;
    out[key] = { state: state.slice(0, LIVE_CARD_MAX_CHARS), at };
  }
  return out;
}

/** Depodan oku; depo yok/bozuksa geçerli bellek döner. */
export function readUiMemory(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(UI_MEMORY_STORAGE_KEY);
    return normalizeUiMemory(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeUiMemory(null);
  }
}

/** Belleği yaz (mevcut kaydın üstüne birleştirerek); başarısızlık sessiz. */
export function writeUiMemory(memory, storage = globalThis.localStorage) {
  const next = normalizeUiMemory(memory);
  try {
    storage?.setItem?.(UI_MEMORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* localStorage kapalıysa tercih oturumluk kalır — akış bozulmaz */
  }
  return next;
}

/**
 * Belleği SİL (SİSTEM → "arayüz belleğini sıfırla"): kayıt gittiği için sonraki
 * açılış varsayılanlarla başlar. Depo kapalıysa sessiz geçilir.
 * @returns geçerli (boş) bellek
 */
export function clearUiMemory(storage = globalThis.localStorage) {
  try {
    storage?.removeItem?.(UI_MEMORY_STORAGE_KEY);
  } catch {
    /* depo erişilemezse tercih yine oturumluk kalır */
  }
  return normalizeUiMemory(null);
}

/** Son seçilen sekmeyi hatırla. */
export function rememberModule(name, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const module = typeof name === "string" && name.trim() ? name.trim() : current.module;
  return writeUiMemory({ ...current, module }, storage);
}

/**
 * Son seçilen 3B harita dünyasını hatırla (`null`/boş → kayıt temizlenir;
 * geçerlilik denetimi sahnenin: `ui/app/worldLayers.js` SCENE_WORLDS).
 */
export function rememberHybridWorld(world, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const id = typeof world === "string" ? world.trim().toLowerCase() : "";
  return writeUiMemory({ ...current, hybridWorld: id || null }, storage);
}

/** Metraj çerçevesini hatırla; `null` (havuz/kare) kaydı TEMİZLER. */
export function rememberHybridFrame(frame, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory({ ...current, hybridFrame: normaliseHybridFrame(frame) }, storage);
}

/**
 * KAYIT ANALİZİ metrajını hatırla (en × boy, metre); `null` kaydı TEMİZLER.
 *
 * Yazma tek yoldan: kayıt sekmesinin metraj alanları. HİBRİT çerçevesiyle
 * (`hybridFrame`) karıştırılmaz — iki sekme aynı sahayı farklı ölçekle
 * açabilir; burada yalnız KAYIT sekmesinin girdisi saklanır.
 */
export function rememberRecordingFrame(frame, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory({ ...current, recordingFrame: normaliseHybridFrame(frame) }, storage);
}

/**
 * KAYIT ANALİZİ otomatik kadraj (`recordingAutoFrame`).
 *
 * Kayıt YOKSA AÇIK: her yeni analizde kamera çizilen yapılara oturur — 0.4.658
 * "dar alan" düzeltmesi varsayılan kalır. Yalnız GERÇEK `false` kapatır;
 * `"false"`/`0` gibi bozuk kayıt kadrajı sessizce kapatmaz. Kapalıyken
 * operatörün elle döndürdüğü kamera yeni analizde KORUNUR, tek seferlik kadraj
 * `⛶` düğmesindedir. Karar `recordingScene.recordingFramePlan`te — burada
 * ikinci bir kadraj kuralı yok.
 */
export function normaliseRecordingAutoFrame(value) {
  return value !== false;
}

/** Otomatik kadraj tercihini hatırla (tek yazma yolu: KAYIT paneli anahtarı). */
export function rememberRecordingAutoFrame(on, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, recordingAutoFrame: normaliseRecordingAutoFrame(on) },
    storage
  );
}

/**
 * KAYIT ANALİZİ yüzey görünürlüğü (`recordingSurface`).
 *
 * Kayıt YOKSA AÇIK: ölçülen manyetik yüzey varsayılan görünürdür. Yalnız
 * GERÇEK `false` gizler; `"false"`/`0` gibi bozuk kayıt yüzeyi sessizce
 * kapatmaz. Karar `recordingScene`in yüzey çizicisindedir — burada ikinci
 * bir görünürlük kuralı yok.
 */
export function normaliseRecordingSurface(value) {
  return value !== false;
}

export function rememberRecordingSurface(on, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, recordingSurface: normaliseRecordingSurface(on) },
    storage
  );
}

/**
 * KAYIT ANALİZİ operatör onayları (`recordingApprovals`): kayıt kimliği →
 * onay imzaları.
 *
 * Neden saklanır: onay oturumluktu, uygulama kapanınca operatörün işaretlediği
 * adaylar kayboluyordu. Onay bir HÜKÜM DEĞİLDİR (`ui/recording/recordingApproval`):
 * burada yalnız imza listesi durur — ölçüm/eşik/hüküm yazılmaz.
 *
 * Sınırlar: en çok `RECORDING_APPROVAL_MAX_RECORDINGS` kayıt ve kayıt başına
 * `RECORDING_APPROVAL_MAX_KEYS` imza (localStorage şişmesin). Sınır aşılınca EN
 * ESKİ kayıt düşer; imza listesi baştan kesilir. Bozuk girdi (dizi olmayan,
 * dizge olmayan imza) sessizce düşer — depodaki çöpten onay uydurulmaz.
 */
export const RECORDING_APPROVAL_MAX_RECORDINGS = 40;
export const RECORDING_APPROVAL_MAX_KEYS = 200;

export function normaliseRecordingApprovals(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const entries = [];
  for (const [rawId, rawKeys] of Object.entries(source)) {
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id || !Array.isArray(rawKeys)) continue;
    const keys = [];
    for (const raw of rawKeys) {
      const key = typeof raw === "string" ? raw.trim() : "";
      if (!key || keys.includes(key)) continue;
      keys.push(key);
      if (keys.length >= RECORDING_APPROVAL_MAX_KEYS) break;
    }
    if (keys.length) entries.push([id, keys]);
  }
  // EN YENİ kayıtlar kalır: nesne sırası yazma sırasıdır.
  const out = {};
  for (const [id, keys] of entries.slice(-RECORDING_APPROVAL_MAX_RECORDINGS)) out[id] = keys;
  return out;
}

/**
 * Bir kaydın onay imzalarını yaz; BOŞ liste o kaydın girdisini SİLER.
 * Yazma tek yoldan gider: KAYIT paneli (onay düğmesi + budama).
 */
export function rememberRecordingApprovals(recordingId, keys, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const id = String(recordingId ?? "").trim();
  if (!id) return current;
  const store = { ...current.recordingApprovals };
  const list = normaliseRecordingApprovals({ [id]: keys })[id] || [];
  if (list.length) store[id] = list;
  else delete store[id];
  return writeUiMemory(
    { ...current, recordingApprovals: normaliseRecordingApprovals(store) },
    storage
  );
}

/**
 * HİBRİT kademe süzgecini hatırla (`hybridTierFilter`).
 *
 * Yazma TEK yoldan gider: panel `toggleTierFilter` → burası. Değer geçersizse
 * (eksik/bozuk) kayıt TEMİZLENİR — "hangi kademe gizli?" sorusunun yarısı
 * saklanmaz, süzgeç varsayılana (hepsi açık) döner.
 */
export function rememberTierFilter(filter, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, hybridTierFilter: normaliseHybridTierFilter(filter) },
    storage
  );
}

/**
 * HİBRİT ısı katmanı saydamlığını hatırla (`hybridHeatOpacity`).
 *
 * Yazma TEK yoldan gider: panel kaydırıcısı (`setHeatOpacityPercent`) → burası.
 * Geçersiz değer kaydı TEMİZLER: bozuk bir tercih saklanmaz (katman varsayılan
 * saydamlıkla açılır), `normaliseHeatOpacity` varsayılanı uygular.
 */
export function rememberHeatOpacity(value, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, hybridHeatOpacity: normaliseHybridHeatOpacity(value) },
    storage
  );
}

/**
 * CANLI 3D harita yönünü hatırla (`livePlanAzimuth`).
 *
 * Yazma TEK yoldan gider: panel ilk plan kadrajını kurduğunda. Geçersiz değer
 * kaydı TEMİZLER — yön serbest kalır (yanlış yönde donmuş bir harita, her
 * yüklemede yeniden dönen haritadan daha kötüdür).
 */
export function rememberLivePlanAzimuth(azimuth, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, livePlanAzimuth: normaliseLivePlanAzimuth(azimuth) },
    storage
  );
}

/**
 * CANLI 3D harita yönü tercihi: üst = çekim ekseni mi?
 *
 * Yazma TEK yoldan gider (panel düğmesi). Yalnız `true` açık sayılır — bozuk/
 * eksik değer kapalıdır (harita kendiliğinden dönmez).
 */
export function rememberLiveScanUp(on, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory({ ...current, liveScanUp: on === true }, storage);
}

/**
 * CANLI 3D 3B önizlemesinin tur süresini hatırla (`liveMiniTurnSeconds`).
 *
 * Yazma TEK yoldan gider: hız çubuğu (`livePanel.setMiniTurnSeconds`) → burası.
 * Geçersiz değer kaydı TEMİZLER: bozuk tercih saklanmaz, varsayılan tur açılır.
 */
export function rememberLiveMiniTurnSeconds(seconds, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveMiniTurnSeconds: normaliseLiveMiniTurnSec(seconds) },
    storage
  );
}

/**
 * CANLI 3D 3B önizleme kipini hatırla (`liveMiniMode`).
 *
 * Yazma TEK yoldan gider: kart düğmeleri (`livePanel.setMiniMode`) → burası.
 * Geçersiz değer kaydı TEMİZLER: bozuk tercih saklanmaz, varsayılan kip açılır.
 */
export function rememberLiveMiniMode(mode, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveMiniMode: normaliseLiveMiniMode(mode) },
    storage
  );
}

/**
 * CANLI 3D "TEK 3B EKRAN" tercihi (`liveMiniMerged`).
 *
 * Sağ paneldeki 🧊 3B kartı ana sahnenin AYNISINI çizer (aynı sahne, ayrı
 * kamera) — operatör "ekran 2 parça" dedi ve 0.4.548'de **varsayılan TEK EKRAN**
 * yapıldı: kart ilk açılışta GİZLİ gelir, ikinci WebGL bağlamı kurulmaz; geri
 * getirme düğmesi aynı yerde durur. Yalnız GERÇEK `false` kartı geri açar:
 * kayıt yok/bozuk/dizge ("false" dahil) birleşik kalır — ters yönde sessiz bir
 * "kart geri geldi" durumu doğmaz.
 */
export function normaliseLiveMiniMerged(value) {
  return value !== false;
}

/** Tek 3B ekran tercihini hatırla (tek yazma yolu: panel kartı). */
export function rememberLiveMiniMerged(merged, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveMiniMerged: normaliseLiveMiniMerged(merged) },
    storage
  );
}

/**
 * Dönüş bant sınırlarını hatırla (tek yazma yolu: panel ayar kutusu).
 *
 * Bozuk girdi varsayılana düşer (`normaliseGuidanceBands`) — sahada bozuk bir
 * kayıt yüzünden yanlış yönlendirme açılmaz.
 */
export function rememberGuidanceBands(limits, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, guidanceBands: normaliseGuidanceBands(limits) },
    storage
  );
}

/**
 * Ölçüm halkasını sakla (tek yazma yolu: panel).
 *
 * Bozuk örnekler yazılmaz (`normaliseGuidanceSamples` süzer) ve dizi
 * `GUIDANCE_SAMPLE_LIMIT`te kesilir — localStorage sınırsız büyümez.
 */
export function rememberGuidanceSamples(samples, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, guidanceSamples: normaliseGuidanceSamples(samples) },
    storage
  );
}

/**
 * CANLI 3D eş zamanlı analiz aralığı kaydı (`liveAutoInterval`, ms).
 *
 * Burada yalnız SAKLAMA BİÇİMİ doğrulanır (pozitif sonlu sayı); hangi
 * aralıkların seçilebileceği ve seçenek listesi `ui/live/liveAnalysis.js` →
 * `AUTO_ANALYZE_INTERVAL_CHOICES`tadır (ikinci liste yazma). Bozuk kayıt
 * `null` sayılır → varsayılan aralık açılır.
 */
export function normaliseLiveAutoInterval(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Birleştirme sınıfı tercihini hatırla (tek yazma yolu: panel düğmeleri).
 * Saklama biçimi `normaliseMergeClasses`ten geçer — ikinci bir doğrulama yok.
 */
export function rememberLiveMergeClasses(value, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveMergeClasses: normaliseMergeClasses(value) },
    storage
  );
}

/** Eş zamanlı analiz aralığı tercihini hatırla (tek yazma yolu: panel seçicisi). */
export function rememberLiveAutoInterval(ms, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveAutoInterval: normaliseLiveAutoInterval(ms) },
    storage
  );
}

/**
 * CANLI 3D yerleşim TEŞHİS satırı görünürlüğü (`livePlacementNote`).
 *
 * Satır gövdenin hangi kaymayla çizildiğini yazar ve İLK AÇILIŞTA GÖRÜNÜR
 * (varsayılan AÇIK); operatör `#live-placement-note-toggle` ile kapatabilir.
 * Burada yalnız SAKLAMA BİÇİMİ doğrulanır: yalnız GERÇEK `false` kapatır —
 * kayıt yok/bozuk/`"false"`/`0` ise satır açık kalır (varsayılan korunur,
 * bozuk kayıt operatörün teşhis satırını sessizce gizlemez).
 */
export function normaliseLivePlacementNote(value) {
  return value !== false;
}

/** Yerleşim teşhisi tercihini hatırla (tek yazma yolu: panel anahtarı). */
export function rememberLivePlacementNote(on, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, livePlacementNote: normaliseLivePlacementNote(on) },
    storage
  );
}

/**
 * CANLI 3D 🎯 OTOMATİK KADRAJ (`liveAutoRefit`).
 *
 * Kayıt YOKSA AÇIK: yeni ölçüm geldikçe kadraj kendiliğinden kurulur
 * (karar `live/autoRefit`). Yalnız GERÇEK `false` kapatır — kayıt yok/bozuk/
 * `"false"`/`0` ise otomatik kadraj açık kalır (bozuk kayıt operatörün
 * sahnesini sessizce çerçevesiz bırakmaz).
 */
export function normaliseLiveAutoRefit(value) {
  return value !== false;
}

/** Otomatik kadraj tercihini hatırla (tek yazma yolu: panel anahtarı). */
export function rememberLiveAutoRefit(on, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveAutoRefit: normaliseLiveAutoRefit(on) },
    storage
  );
}

/**
 * Çekim kipini hatırla (`liveShotMode`: sabit · hareketli · hedef).
 *
 * Doğrulama TEK yerde (`live/captureMode.shotMode`): tanınmayan kayıt
 * varsayılana (sabit) düşer — burada ikinci bir kip listesi yazılmaz.
 */
export function rememberLiveShotMode(mode, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory({ ...current, liveShotMode: shotMode(mode) }, storage);
}

/**
 * SABİT çekimin tarama alanını hatırla (`liveShotArea`, en × boy metre).
 *
 * `null`/bozuk kayıt alanı TEMİZLER: yarım alandan ölçü uydurulmaz.
 */
export function rememberLiveShotArea(frame, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveShotArea: normaliseHybridFrame(frame) },
    storage
  );
}

/**
 * CANLI 3D obje ÇİZİM SIRASI tercihi (`liveSizeOrder`: "size" · "off").
 *
 * Kayıt YOK/BOZUK → "size" (AÇIK): operatörün istediği varsayılan, büyükten
 * küçüğe çizim. Doğrulama TEK yerde (`hybrid/objectSizeOrder`), burada ikinci
 * bir seçenek listesi yazılmaz.
 */
export function rememberLiveSizeOrder(mode, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory(
    { ...current, liveSizeOrder: normaliseObjectSizeOrder(mode) },
    storage
  );
}

/**
 * LİTE TABLET AKTARIM KLASÖRÜ (`exportFolder`).
 *
 * Neden hatırlanır: tablette kayıt tutuluyor ve her oturumda USB klasörünü
 * yeniden seçmek sahada angarya; klasör yolu TERCİHTİR, ölçüm değildir.
 *
 * Burada yalnız SAKLAMA BİÇİMİ doğrulanır: boş olmayan dizge (kırpılmış).
 * Klasörün var olup olmadığı BURADA bilinemez — var olmayan klasör seçilirse
 * Rust kopyalamayı reddeder ve sebebi panelde yazılır (`transferNoteText`);
 * yani hatırlanan yol "geçerli" diye sunulmaz, denenir. Boş/bozuk kayıt `null`
 * sayılır → klasör seçilmemiş gibi davranılır (uydurma yol yazılmaz).
 */
export function normaliseExportFolder(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text || null;
}

/** Aktarım klasörü tercihini hatırla (tek yazma yolu: tablet klasör seçici). */
export function rememberExportFolder(dir, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  return writeUiMemory({ ...current, exportFolder: normaliseExportFolder(dir) }, storage);
}

/**
 * İSİM PENCERESİNDEN GİZLENEN ADLAR (`hiddenRecordNames`).
 *
 * Neden: hızlı ad listesi son 8 adı gösterir; saha dışı adlar ("deneme 4" gibi
 * deneme kayıtları) gerçek saha adlarını listeden düşürüyordu. Operatör bir adı
 * bir kez gizler, o ad bir daha DÜĞME OLMAZ.
 *
 * Bu bir TERCİHTİR, ad değildir: adların tek deposu hâlâ analiz notudur
 * (`RecordingAnalysisNote.name`); gizleme listesi yalnız "hangileri önerilmesin?"
 * sorusunu yanıtlar. Ad metni burada normalisedir (`normaliseRecordingName`
 * sınırıyla aynı: 80 karakter, kırpılmış) ve tekrar küçük/büyük harf farkıyla
 * iki kayıt olmaz (tr küçük harf anahtarı). Bozuk/boş girdi sessizce düşer —
 * depodaki çöpten "gizli ad" uydurulmaz.
 */
export const HIDDEN_RECORD_NAME_LIMIT = 50;
export const HIDDEN_RECORD_NAME_MAX_CHARS = 80;

/** Gizli ad listesini doğrular: kırp · sınırla · aynı adı bir kez · en çok 50. */
export function normaliseHiddenRecordNames(value) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(value) ? value : []) {
    const name = typeof raw === "string" ? raw.trim().slice(0, HIDDEN_RECORD_NAME_MAX_CHARS) : "";
    if (!name) continue;
    const key = name.toLocaleLowerCase("tr");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= HIDDEN_RECORD_NAME_LIMIT) break;
  }
  return out;
}

/** Gizli adlar (kayıt yoksa boş liste — hiçbir ad gizli değildir). */
export function hiddenRecordNames(storage = globalThis.localStorage) {
  return readUiMemory(storage).hiddenRecordNames || [];
}

/**
 * Bir adı listeden gizle (tek yazma yolu: isim penceresindeki ×).
 *
 * Zaten gizliyse kayıt değişmez (idempotent); liste sınırı aşılınca EN ESKİ
 * gizli ad düşer — depo sınırsız büyümez.
 */
export function rememberHiddenRecordName(name, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const list = normaliseHiddenRecordNames([...(current.hiddenRecordNames || []), name]);
  return writeUiMemory({ ...current, hiddenRecordNames: list }, storage);
}

/** Gizli ad listesini tümüyle yaz (boş liste kaydı TEMİZLER). */
export function rememberHiddenRecordNames(names, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const list = normaliseHiddenRecordNames(names);
  const next = { ...current };
  if (list.length) next.hiddenRecordNames = list;
  else delete next.hiddenRecordNames;
  return writeUiMemory(next, storage);
}

/**
 * CANLI 3D kartını aç/kapat olarak hatırla (tek yazma yolu: kartın kendisi).
 * Anahtar tanınmıyorsa kayıt değişmez — tanınmayan kart saklanmaz.
 */
export function rememberLiveFold(key, open, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const name = String(key ?? "").trim();
  if (!LIVE_FOLD_KEYS.includes(name)) return current;
  return writeUiMemory(
    { ...current, liveFolds: { ...current.liveFolds, [name]: !!open } },
    storage
  );
}

/**
 * Kartın SON DURUM satırını hatırla (`state` boşsa kayıt SİLİNİR).
 * Yazma tek yoldan: kartın kendi çizimi (`livePanel`).
 */
export function rememberLiveCard(key, state, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const name = String(key ?? "").trim();
  if (!LIVE_FOLD_KEYS.includes(name)) return current;
  const text = typeof state === "string" ? state.trim().slice(0, LIVE_CARD_MAX_CHARS) : "";
  const cards = { ...current.liveCards };
  if (!text) delete cards[name];
  else cards[name] = { state: text, at: Date.now() };
  return writeUiMemory({ ...current, liveCards: cards }, storage);
}

/** Kayıtlı kart durumu (yoksa `null`) — geri yükleyen metin "son durum" der. */
export function rememberedLiveCard(memory, key) {
  const card = memory?.liveCards?.[String(key ?? "")];
  return card && typeof card.state === "string" ? card : null;
}

/** Sağ panel bölümünün açık/kapalı durumunu hatırla. */
export function rememberIntelFold(key, open, storage = globalThis.localStorage) {
  const current = readUiMemory(storage);
  const name = String(key ?? "").trim();
  if (!name) return current;
  return writeUiMemory(
    { ...current, intelFolds: { ...current.intelFolds, [name]: !!open } },
    storage
  );
}

/**
 * Açılışta hangi modül açılır: kayıtlı sekme BU derlemede izinliyse o, aksi
 * hâlde varsayılan (ör. VotexArtemis'te kayıtlı "hybrid" izinli değildir).
 *
 * @param {string|null|undefined} savedModule
 * @param {{isAllowed?: (name:string)=>boolean, fallback:string}} options
 */
export function resolveStartModule(savedModule, { isAllowed = () => false, fallback } = {}) {
  const name = typeof savedModule === "string" ? savedModule.trim() : "";
  if (!name) return fallback;
  return isAllowed(name) ? name : fallback;
}

/**
 * Kayıtlı katlanma durumu: `true` açık · `false` kapalı · `null` kayıt yok
 * (çağıran bugünkü varsayılanı uygular).
 */
export function rememberedLiveFoldOpen(memory, key) {
  const open = memory?.liveFolds?.[String(key ?? "")];
  return typeof open === "boolean" ? open : null;
}

export function rememberedFoldOpen(memory, key) {
  const open = memory?.intelFolds?.[String(key ?? "")];
  return typeof open === "boolean" ? open : null;
}

/** Elemanın kalıcı bölüm anahtarı (işaret yoksa null). */
export function panelFoldKey(el) {
  const key = String(el?.dataset?.["panelFold"] ?? "").trim();
  return key || null;
}
