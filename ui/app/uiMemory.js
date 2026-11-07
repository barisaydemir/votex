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
    // HİBRİT kademe süzgeci tercihi (güçlü/orta/zayıf); kayıt yoksa `null`.
    hybridTierFilter: normaliseHybridTierFilter(source.hybridTierFilter),
    // HİBRİT ısı katmanı saydamlığı (0–1 kesir); kayıt yok/bozuksa `null`.
    hybridHeatOpacity: normaliseHybridHeatOpacity(source.hybridHeatOpacity),
    // CANLI 3D harita yönü (birim yatay vektör); kayıt yok/bozuksa `null`.
    livePlanAzimuth: normaliseLivePlanAzimuth(source.livePlanAzimuth),
    // CANLI 3D 3B önizleme tur süresi (sn); kayıt yok/bozuksa `null`.
    liveMiniTurnSeconds: normaliseLiveMiniTurnSec(source.liveMiniTurnSeconds),
  };
  // CANLI 3D kartları (açık/kapalı + son durum): kayıt YOKSA alan da yazılmaz —
  // eski kayıtların biçimi birebir korunur (boş alan uydurulmaz).
  const liveFolds = normaliseLiveFolds(source.liveFolds);
  if (Object.keys(liveFolds).length) normalized.liveFolds = liveFolds;
  const liveCards = normaliseLiveCards(source.liveCards);
  if (Object.keys(liveCards).length) normalized.liveCards = liveCards;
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
