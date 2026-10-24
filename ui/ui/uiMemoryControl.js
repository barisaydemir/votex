/**
 * uiMemoryControl.js — SİSTEM → Arayüz: arayüz belleği yüzeyi.
 *
 * İki iş yapar:
 *   1. "↺ Arayüz belleğini sıfırla" — kayıtlı arayüz belleğini (son seçilen
 *      sekme + sağ panel bölümleri + HİBRİT görünümü) SİLER ve varsayılan
 *      durumu HEMEN uygular: sağ panel bölümleri kapanır, varsayılan sekme
 *      açılır. Kaydın tek kaynağı `ui/app/uiMemory.js`, durumun tek kaynağı
 *      `ui/ui/treeAnimate.js` (`applyRightPanelFoldMemory`) ve
 *      `ui/modules/rail.js` (`setModule`) — burada ikinci bir bellek/uygulama
 *      kuralı yazmayın.
 *   2. Belleğin NE TUTTUĞUNU operatöre/sunucu desteğine gösterir: katın içinde
 *      canlı döküm (`#ui-memory-dump`) + "📋 Tanı metnini kopyala"
 *      (`#btn-ui-memory-diagnostic`). Döküm "bu görünüm neden açıldı?" sorusunu
 *      tahminsiz yanıtlar: kayıtlı sekme, açık/kapalı bölümler, HİBRİT 3B
 *      haritası, metraj çerçevesi, kademe süzgeci ve ısı katmanı saydamlığı —
 *      kayıt yoksa "kayıt yok" denir, varsayılan varmış gibi gösterilmez. Kademe
 *      satırının metni tek kaynaktan (`ui/hybrid/tierFilter.js` →
 *      `tierFilterRecordText`), saydamlık yüzdesi de tek kaynaktan
 *      (`ui/hybrid/gridRender.js` → `supportHeatOpacityText`) gelir: gizli kademe
 *      adlarını ya da yüzde biçimini burada yeniden yazma.
 *
 * Döküm metni saf fonksiyondan gelir (`uiMemoryDiagnosticLines`): etiketler
 * çağırandan/çekirdekten alınır (modül etiketi `appMode`, dünya etiketi
 * `worldLayers`), tahmin edilmez. Kayıtlı sekme bu derlemede izinli değilse ya
 * da kayıtlı dünya tanınmıyorsa satır bunu SÖYLER (uygulanmayacağı gizlenmez).
 *
 * Durum satırı hem paneldeki nota (`#ui-memory-note`) hem başlıktaki durum
 * çubuğuna (`setStatus`) yazılır: işlem varsayılan sekmeye döndüğü için SİSTEM
 * paneli kapanabilir, geri bildirim görünür kalmalıdır.
 *
 * Bağlama TEK yerde (ui/main.js) yapılır; düğüm yoksa sessizce geçer.
 */

import { setStatus } from "../app/status.js";
import { clearUiMemory, readUiMemory } from "../app/uiMemory.js";
import { appLabelFor, defaultModuleFor, isModuleAllowed, moduleInfo } from "../app/appMode.js";
import { SCENE_WORLDS } from "../app/worldLayers.js";
import { tierFilterRecordText } from "../hybrid/tierFilter.js";
import { SUPPORT_HEAT_OPACITY_DEFAULT, supportHeatOpacityText } from "../hybrid/gridRender.js";

export const UI_MEMORY_RESET_BUTTON_ID = "btn-ui-memory-reset";
export const UI_MEMORY_NOTE_ID = "ui-memory-note";
export const UI_MEMORY_DUMP_ID = "ui-memory-dump";
export const UI_MEMORY_TREE_ID = "ui-settings-fold";
export const UI_MEMORY_DIAG_BUTTON_ID = "btn-ui-memory-diagnostic";

/** Sıfırlama sonrası dürüst durum metni (ne olduğu yazılır, sayı uydurulmaz). */
export function uiMemoryResetNote({ defaultLabel = "" } = {}) {
  const tab = defaultLabel ? ` varsayılan sekme: ${defaultLabel},` : "";
  return `↺ Arayüz belleği sıfırlandı —${tab} sağ panel bölümleri kapalı. Yeni açılış varsayılanlarla başlar.`;
}

/** Bellek değişti olayı — yazan taraf duyurur, okuyan yüzeyler tazelenir. */
export const UI_MEMORY_CHANGED_EVENT = "votex:ui-memory";

/**
 * Belleğin değiştiğini duyur (sıfırlama sonrası). Olay yoksa/engelliyse
 * sessizce geçilir — bildirim akışı bozmaz.
 */
function announceMemoryChange() {
  const Ctor = globalThis.CustomEvent;
  const target = globalThis.window || globalThis;
  if (!Ctor || typeof target?.dispatchEvent !== "function") return;
  try {
    target.dispatchEvent(new Ctor(UI_MEMORY_CHANGED_EVENT));
  } catch {
    /* olay yoksa yüzeyler bir sonraki açılışta tazelenir */
  }
}

/** Metreyi tek ondalıkla yaz (kayıt zaten sayı; yuvarlama gizlenmez). */
function roundMetre(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : null;
}

/** Bölüm anahtarı → okunur etiket (etiket yoksa anahtar söylenir). */
function foldText(key, foldLabels) {
  const label = foldLabels?.[key];
  return label ? `${label} (${key})` : String(key);
}

/**
 * Bellek dökümü satırları (SAF — DOM'a ve saate bakmaz).
 *
 * @param {{
 *   memory?: object,            // `readUiMemory()` çıktısı
 *   appLabel?: string,          // program adı (VOTEX / VOTEXARTEMIS)
 *   version?: string|null,      // uygulama sürümü (okunamadıysa null)
 *   timestamp?: string,         // çağıranın verdiği zaman damgası (yoksa yazılmaz)
 *   moduleLabel?: string|null,  // kayıtlı sekmenin ray etiketi
 *   moduleKnown?: boolean,      // kayıtlı sekme bu derlemede açılabilir mi
 *   defaultModule?: string|null,
 *   defaultLabel?: string|null,
 *   foldLabels?: Record<string,string>,
 *   hybridWorldLabel?: string|null,
 *   hybridWorldKnown?: boolean, // kayıtlı dünya bu derlemede tanınıyor mu
 * }} [input]
 * @returns {string[]} satırlar (boş satır yok)
 */
export function uiMemoryDiagnosticLines({
  memory = null,
  appLabel = "",
  version = null,
  timestamp = "",
  moduleLabel = null,
  moduleKnown = true,
  defaultModule = null,
  defaultLabel = null,
  foldLabels = {},
  hybridWorldLabel = null,
  hybridWorldKnown = true,
} = {}) {
  const mem = memory || {};
  const lines = [];
  const head = appLabel ? `${appLabel} arayüz belleği` : "Arayüz belleği";
  lines.push(timestamp ? `${head} · ${timestamp}` : head);
  lines.push(`sürüm: ${version ? String(version) : "bilinmiyor"}`);

  // Sekme: kayıt yoksa açılış varsayılanı söylenir, kayıtlı gibi gösterilmez.
  if (mem.module) {
    const label = moduleLabel || mem.module;
    const note = moduleKnown ? "" : " — bu derlemede izinli değil, açılmaz";
    lines.push(`sekme: ${label} ("${mem.module}")${note}`);
  } else {
    const fallback = defaultModule
      ? `${defaultLabel || defaultModule} ("${defaultModule}")`
      : "varsayılan";
    lines.push(`sekme: kayıt yok — açılış ${fallback}`);
  }

  // Sağ panel bölümleri: açık ve kapalı işaretli olanlar AYRI yazılır.
  const folds = Object.entries(mem.intelFolds || {});
  const open = folds.filter(([, value]) => value === true).map(([key]) => key);
  const closed = folds.filter(([, value]) => value === false).map(([key]) => key);
  if (!folds.length) {
    lines.push("sağ panel bölümleri: kayıt yok — hepsi kapalı başlar");
  } else {
    lines.push(
      open.length
        ? `sağ panel açık bölümler (${open.length}): ${open.map((k) => foldText(k, foldLabels)).join(", ")}`
        : "sağ panel açık bölümler: yok (hepsi kapalı)"
    );
    if (closed.length) {
      lines.push(
        `kapalı işaretli bölümler (${closed.length}): ${closed.map((k) => foldText(k, foldLabels)).join(", ")}`
      );
    }
  }

  // HİBRİT görünümü (3B harita dünyası + metraj çerçevesi).
  if (mem.hybridWorld) {
    const label = hybridWorldLabel || mem.hybridWorld;
    const note = hybridWorldKnown ? "" : " — bu derlemede tanınmıyor, uygulanmaz";
    lines.push(`HİBRİT 3B harita: ${label} ("${mem.hybridWorld}")${note}`);
  } else {
    lines.push("HİBRİT 3B harita: kayıt yok — varsayılan");
  }
  const frameW = roundMetre(mem.hybridFrame?.widthM);
  const frameL = roundMetre(mem.hybridFrame?.lengthM);
  lines.push(
    frameW && frameL
      ? `HİBRİT metraj çerçevesi: ${frameW} × ${frameL} m`
      : "HİBRİT metraj çerçevesi: kayıt yok — havuz boyutu (kare)"
  );
  // HİBRİT kademe süzgeci (güçlü/orta/zayıf): kayıt yoksa bunu SÖYLER —
  // "hepsi gösterilir" varsayılanı kayıtlı bir tercih gibi sunulmaz.
  lines.push(
    mem.hybridTierFilter
      ? `HİBRİT kademe süzgeci: ${tierFilterRecordText(mem.hybridTierFilter)}`
      : "HİBRİT kademe süzgeci: kayıt yok — hepsi gösterilir"
  );
  // Isı katmanı saydamlığı: kayıt yoksa VARSAYILAN söylenir; yüzde biçimi
  // `gridRender`dan okunur (ikinci bir yüzde kuralı yok).
  lines.push(
    mem.hybridHeatOpacity !== null && mem.hybridHeatOpacity !== undefined
      ? `HİBRİT ısı saydamlığı: ${supportHeatOpacityText(mem.hybridHeatOpacity)}`
      : `HİBRİT ısı saydamlığı: kayıt yok — varsayılan ${supportHeatOpacityText(SUPPORT_HEAT_OPACITY_DEFAULT)}`
  );

  lines.push("Not: yalnız arayüz tercihleri — ölçüm, analiz veya vaka verisi içermez.");
  return lines;
}

/** Döküm metni (satırlar tek metne çevrilir; kopyalama/okuma yüzeyi). */
export function uiMemoryDiagnosticText(input) {
  return uiMemoryDiagnosticLines(input).join("\n");
}

/** Panoya kopyala — yol yoksa/izin yoksa sessizce başarısız döner. */
async function writeClipboard(text) {
  try {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Markuptan bölüm etiketleri (gerçek yüzeyden; etiket yoksa anahtar kalır). */
function readFoldLabels(root, keys) {
  const labels = {};
  for (const key of keys) {
    const summary = root?.querySelector?.(`[data-panel-fold="${key}"] > summary`);
    const label = summary?.querySelector?.(".tree-label")?.textContent
      || summary?.textContent
      || "";
    const text = String(label).trim();
    if (text) labels[key] = text;
  }
  return labels;
}

/**
 * Şu anki bellek dökümünü topla (TEK üretici).
 *
 * Hem SİSTEM → Arayüz yüzeyi hem DTA'ya giden "Ekranı yorumla" isteği bu
 * metni kullanır: ayrı bir döküm cümlesi yazmayın. Etiketler çekirdekten okunur
 * (`appMode` modül etiketi/izinliliği, `worldLayers` dünya etiketi).
 *
 * @param {{
 *   root?: Document,
 *   storage?: Storage,
 *   version?: string|null,
 *   now?: () => Date,
 *   appLabel?: string,
 *   defaultModule?: string|null,
 *   defaultLabel?: string
 * }} [options]
 * @returns {string} çok satırlı döküm metni
 */
export function currentUiMemoryDiagnosticText({
  root = globalThis.document,
  storage = globalThis.localStorage,
  version = null,
  now = () => new Date(),
  appLabel = appLabelFor(),
  defaultModule = defaultModuleFor(),
  defaultLabel = moduleInfo(defaultModuleFor())?.label || "",
} = {}) {
  const memory = readUiMemory(storage);
  const world = memory.hybridWorld;
  const known = world ? SCENE_WORLDS.find((w) => w.id === world) : null;
  return uiMemoryDiagnosticText({
    memory,
    appLabel,
    version,
    timestamp: now()?.toLocaleString?.("tr-TR") || "",
    moduleLabel: moduleInfo(memory.module)?.label || null,
    moduleKnown: memory.module ? isModuleAllowed(memory.module) : true,
    defaultModule,
    defaultLabel,
    foldLabels: readFoldLabels(root, Object.keys(memory.intelFolds || {})),
    hybridWorldLabel: known?.label || null,
    hybridWorldKnown: world ? !!known : true,
  });
}

/**
 * SİSTEM → Arayüz dökümünü bağla: canlı metin + kopyalama düğmesi.
 *
 * Döküm kat açıldığında ve sıfırlama düğmesinden sonra tazelenir (bellek
 * değişir); başka bir yerde ikinci bir döküm üretilmez.
 *
 * @param {{
 *   root?: Document,
 *   storage?: Storage,
 *   getVersion?: (() => Promise<string>|string|null)|null,
 *   appLabel?: string,
 *   defaultModule?: string|null,
 *   defaultLabel?: string,
 *   notify?: (msg:string)=>void,
 *   now?: () => Date
 * }} [options]
 * @returns {boolean} bağlandı mı (düğüm yoksa/ikinci kez bağlanıyorsa false)
 */
export function bindUiMemoryDiagnostics({
  root = globalThis.document,
  storage = globalThis.localStorage,
  getVersion = null,
  appLabel = appLabelFor(),
  defaultModule = defaultModuleFor(),
  defaultLabel = moduleInfo(defaultModuleFor())?.label || "",
  notify = setStatus,
  now = () => new Date(),
} = {}) {
  const dumpEl = root?.getElementById?.(UI_MEMORY_DUMP_ID);
  const button = root?.getElementById?.(UI_MEMORY_DIAG_BUTTON_ID);
  if (!dumpEl && !button) return false;
  if (dumpEl?.dataset) {
    if (dumpEl.dataset.uiMemoryDiagBound === "1") return false;
    dumpEl.dataset.uiMemoryDiagBound = "1";
  }

  let version = null;

  const render = () => {
    const lastText = currentUiMemoryDiagnosticText({
      root,
      storage,
      version,
      now,
      appLabel,
      defaultModule,
      defaultLabel,
    });
    if (dumpEl) dumpEl.textContent = lastText;
    return lastText;
  };

  render();

  // Sürüm masaüstünde okunur; okunamazsa döküm "bilinmiyor" der (uydurma yok).
  if (typeof getVersion === "function") {
    Promise.resolve()
      .then(() => getVersion())
      .then((value) => {
        const text = value === null || value === undefined ? "" : String(value).trim();
        if (!text) return;
        version = text;
        render();
      })
      .catch(() => { /* sürüm okunamadı — döküm "bilinmiyor" kalır */ });
  }

  // Kat açılınca tazele: bellek sekmeyle/bölümlerle değişmiş olabilir.
  root?.getElementById?.(UI_MEMORY_TREE_ID)?.addEventListener?.("toggle", () => render());
  // Bellek değişti olayı (sıfırlama) → döküm tazelenir. Sıra bağımlılığı yok:
  // bağlama sırası ne olursa olsun silme bittikten sonra okunur.
  (globalThis.window || globalThis)?.addEventListener?.(UI_MEMORY_CHANGED_EVENT, () => render());

  if (button) {
    button.addEventListener("click", async () => {
      const text = render();
      const ok = await writeClipboard(text);
      const lines = text.split("\n").length;
      const msg = ok
        ? `📋 Tanı metni kopyalandı (${lines} satır) — sunucu desteğine yapıştırabilirsiniz.`
        : "⚠ Panoya kopyalanamadı — dökümü seçip elle kopyalayın.";
      const noteEl = root?.getElementById?.(UI_MEMORY_NOTE_ID);
      if (noteEl) noteEl.textContent = msg;
      notify?.(msg);
    });
  }
  return true;
}

/**
 * "↺ Arayüz belleğini sıfırla" düğmesini bağla.
 *
 * @param {{
 *   root?: Document,
 *   storage?: Storage,
 *   onAfterReset?: (() => void)|null,
 *   defaultLabel?: string,
 *   notify?: (msg:string)=>void
 * }} [options]
 * @returns {boolean} bağlandı mı (düğme yoksa/ikinci kez bağlanıyorsa false)
 */
export function bindUiMemoryReset({
  root = globalThis.document,
  storage = globalThis.localStorage,
  onAfterReset = null,
  defaultLabel = "",
  notify = setStatus,
} = {}) {
  const button = root?.getElementById?.(UI_MEMORY_RESET_BUTTON_ID);
  if (!button) return false;
  if (button.dataset?.uiMemoryResetBound === "1") return false;
  if (button.dataset) button.dataset.uiMemoryResetBound = "1";

  button.addEventListener("click", () => {
    clearUiMemory(storage);
    // Önce varsayılan durum uygulanır (bölümler + sekme), sonra durum yazılır:
    // sekme değişimi paneli gizlese bile sonuç kullanıcıya bildirilir.
    onAfterReset?.();
    const note = uiMemoryResetNote({ defaultLabel });
    const noteEl = root?.getElementById?.(UI_MEMORY_NOTE_ID);
    if (noteEl) noteEl.textContent = note;
    notify?.(note);
    // Belleği okuyan yüzeyler (tanı dökümü) bu olayla tazelenir.
    announceMemoryChange();
  });
  return true;
}
