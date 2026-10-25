/**
 * worldLayers.js — 3B sahne DÜNYALARI: katman görünürlüğünün TEK kaynağı.
 *
 * Sahne tek bir harita DEĞİLDİR: her katman kendi ölçeğinde/merkezinde
 * çizilen bir DÜNYAya aittir:
 *
 *   elic   → ELIC görüntü dünyası (`dta` + `hint-dta`) — GÖRÜNTÜ sekmesinin
 *            "Harita okuma scalası" (ör. 109 m) ile ölçeklenir
 *   csv    → CSV veri dünyası (`csv` + `hint-csv`) — veri küpü/ısı haritası
 *   hybrid → HİBRİT metraj çerçevesi (`hybrid` + `hybrid-hints`) — en × boy
 *            füzyon sahnesi; ipuçları katmanı kullanıcının aç/kapa tercihine uyar
 *   live   → aynı HİBRİT metraj çerçevesi; CANLI 3D sekmesi son analizin
 *            sahnesini taban alır ve üstüne canlı ölçüm yüzeyini ekler
 *
 * HİBRİT/CANLI 3D sekmesinde bu dünyaları AYNI ANDA çizmek üç ayrı ölçekte üst
 * üste binmiş "3 ayrı 3B harita" görüntüsü üretiyordu (ölçüldü: 0.4.266). Bu
 * yüzden bu sekmelerde aynı anda YALNIZ seçilen dünya görünür
 * (`state.hybridWorld`, panel: `ui/hybrid/unifiedPanel.js` → "3B harita
 * görünümü"). GÖRÜNTÜ / CSV / LEGACY3DMAG sekmeleri kendi dünyasını gösterir.
 *
 * Katman ↔ dünya eşlemesini BAŞKA yere kopyalamayın; tüketiciler:
 * `ui/modules/rail.js` (applyLayerVisibility), `ui/viewer/hintEngine.js`,
 * `ui/viewer/csvOverlay.js`.
 */

export const WORLD_ELIC = "elic";
export const WORLD_CSV = "csv";
export const WORLD_HYBRID = "hybrid";

/** HİBRİT sekmesinin başlangıç dünyası (operatör seçim yapmadan). */
export const HYBRID_DEFAULT_WORLD = WORLD_HYBRID;

/**
 * HİBRİT panelinde seçilebilen dünyalar — sıra kanoniktir (buton sırası).
 * `label` buton yazısı, `note` seçili görünümün alt notu.
 */
export const SCENE_WORLDS = Object.freeze([
  Object.freeze({ id: WORLD_HYBRID, label: "HİBRİT", note: "metraj çerçevesi (en × boy)" }),
  Object.freeze({ id: WORLD_CSV, label: "CSV VERİ", note: "veri küpü · ısı haritası" }),
  Object.freeze({ id: WORLD_ELIC, label: "ELIC GÖRÜNTÜ", note: "harita okuma ölçeği" }),
]);

/** `votexLayer` etiketi → dünya. Listede olmayan katman (ör. eski `hint`) serbest kalır. */
const LAYER_WORLD = Object.freeze({
  dta: WORLD_ELIC,
  "hint-dta": WORLD_ELIC,
  csv: WORLD_CSV,
  "hint-csv": WORLD_CSV,
  hybrid: WORLD_HYBRID,
  // Hibrit çapraz doğrulama ipuçları (sarı “yalnız image güçlü” topları, mor
  // konsensüs işaretleri) HİBRİT dünyasında kalır ama ayrı bir katmandır:
  // operatörün İPUÇLARI aç/kapa tercihine uyar (tek kaynak: hintEngine).
  "hybrid-hints": WORLD_HYBRID,
});

const HINT_LAYERS = Object.freeze(["hint", "hint-dta", "hint-csv", "hybrid-hints"]);

/**
 * Katmanın ait olduğu dünya.
 * @param {string} layer — `userData.votexLayer`
 * @returns {string|null} dünya kimliği veya null (eşlemede yok)
 */
export function worldOfLayer(layer) {
  return LAYER_WORLD[String(layer || "")] || null;
}

/** İpucu katmanı mı? (ipuçları kullanıcı aç/kapa tercihine de uyar) */
export function isHintLayer(layer) {
  return HINT_LAYERS.includes(String(layer || ""));
}

/** Bilinmeyen/eksik değer varsayılana düşer (uydurma dünya yok). */
export function normaliseHybridWorld(world) {
  const id = String(world || "").trim().toLowerCase();
  return SCENE_WORLDS.some((w) => w.id === id) ? id : HYBRID_DEFAULT_WORLD;
}

/**
 * Sekmenin gösterdiği dünya.
 *
 *   image   → ELIC görüntü dünyası
 *   csv     → CSV veri dünyası
 *   legacy  → LEGACY3DMAG katmanları `csv` etiketlidir (tahmin/ölçüm dünyası)
 *   hybrid  → OPERATÖRÜN seçtiği dünya (`state.hybridWorld`) — tek ölçek
 *   live    → HİBRİT dünyası (CANLI 3D son analizin metraj sahnesini taban alır)
 *   ARAÇLAR / SİSTEM → null (hiçbir dünya çizilmez)
 *
 * @param {string} activeModuleName — aktif sekme (`activeModule()`)
 * @param {string} [hybridWorld] — HİBRİT sekmesinde seçili dünya
 * @returns {string|null}
 */
export function worldForModule(activeModuleName, hybridWorld = HYBRID_DEFAULT_WORLD) {
  const name = String(activeModuleName || "").trim().toLowerCase();
  if (name === "image") return WORLD_ELIC;
  if (name === "csv" || name === "legacy") return WORLD_CSV;
  if (name === "hybrid") return normaliseHybridWorld(hybridWorld);
  // CANLI 3D, HİBRİT metraj çerçevesinde yaşar: son analizin yüzeyi/yapıları
  // taban olur, canlı ölçüm yüzeyi aynı çerçeveye eklenir (tek ölçek kuralı).
  if (name === "live") return WORLD_HYBRID;
  return null;
}

/** Seçili dünyanın panel notu (ör. "HİBRİT · metraj çerçevesi (en × boy)"). */
export function worldNoteText(world) {
  const id = normaliseHybridWorld(world);
  const entry = SCENE_WORLDS.find((w) => w.id === id);
  return entry ? `${entry.label} · ${entry.note}` : "";
}

/**
 * Katman seçili dünyada çizilir mi?
 *
 * Eşlemede olmayan katmanlar (eski `hint`) bu kuralın dışındadır: çağıran
 * kendi koşulunu uygular — burada "görünmez" demek onları sessizce kapatırdı.
 */
export function layerVisibleInWorld(layer, world) {
  const layerWorld = worldOfLayer(layer);
  return layerWorld !== null && layerWorld === normaliseHybridWorld(world);
}

/** Dünyanın katmanı var mı? (görünürlükten bağımsız sayım — "boş görünüm" uyarısı) */
export function countWorldObjects(root, world) {
  const target = normaliseHybridWorld(world);
  let count = 0;
  const visit = (obj) => {
    if (!obj) return;
    if (worldOfLayer(obj.userData?.votexLayer) === target) count += 1;
    const kids = obj.children || [];
    for (let i = 0; i < kids.length; i++) visit(kids[i]);
  };
  visit(root);
  return count;
}
