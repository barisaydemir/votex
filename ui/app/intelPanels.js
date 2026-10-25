/**
 * intelPanels.js — sağ panel (INTEL) içeriğinin MODÜLE göre seçilmesi.
 *
 * Sağ panel tek bir rapor yuvası DEĞİLDİR: her sekme kendi raporunu okur.
 * GÖRÜNTÜ'nün analiz raporu (varsayılan grup) ile HİBRİT'in kendi yapı listesi
 * aynı panelde AYRI gruplardır. Grup↔modül eşlemesi işaretten gelir
 * (`data-intel-mod` üstünde virgüllü modül listesi), seçim buradadır.
 *
 * KURAL: aktif modül kendi grubunu bildirdiyse YALNIZ o grup görünür; öteki
 * gruplar gizlenir (HİBRİT'te GÖRÜNTÜ'nün raporu görünmez — operatör iki
 * sekmenin raporunu karıştırmaz). Hiçbir grup o modülü sahiplenmiyorsa
 * VARSAYILAN grup (`data-intel-default="1"`) okunur: yeni bir sekme eklemek
 * var olan raporu düşürmez, hiçbir değişiklik yapmadan çalışmaya devam eder.
 *
 * Karar saf tutulur (`visibleIntelGroups`); DOM uygulaması (`applyIntelGroups`)
 * yalnız işareti okur ve uygular. Görünürlük kararını panele ya da ray'a ikinci
 * kez yazmayın — çağıran tek yer `ui/modules/rail.js` → `applyScreen`.
 */

/** Grup işareti: hangi modüllere ait olduğu. */
export const INTEL_GROUP_ATTR = "data-intel-mod";
/** Varsayılan grup işareti: kendi grubunu bildirmeyen modüllerde görünen rapor. */
export const INTEL_DEFAULT_ATTR = "data-intel-default";

/** `data-intel-mod="image,legacy"` → ["image", "legacy"] (boşlar atılır). */
export function parseIntelModules(value) {
  return String(value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Görünür bırakılacak grup id'leri (karar — DOM'a bakmaz).
 *
 * @param {{id:string, modules?:string[]|string, isDefault?:boolean}[]} groups
 * @param {string} activeModule
 * @returns {string[]}
 */
export function visibleIntelGroups(groups, activeModule) {
  const list = (Array.isArray(groups) ? groups : []).filter((g) => g && g.id);
  const own = list.filter((g) => {
    const modules = Array.isArray(g.modules)
      ? g.modules
      : parseIntelModules(g.modules);
    return modules.includes(activeModule);
  });
  if (own.length) return own.map((g) => g.id);
  return list.filter((g) => g.isDefault).map((g) => g.id);
}

/**
 * DOM'daki grupları işaretten okur (tek kaynak: `data-intel-mod`).
 * @returns {{id:string, el:Element, modules:string[], isDefault:boolean}[]}
 */
export function readIntelGroups(root = globalThis.document) {
  const nodes = [...(root?.querySelectorAll?.(`[${INTEL_GROUP_ATTR}]`) || [])];
  return nodes.map((el) => ({
    id: el.id,
    el,
    modules: parseIntelModules(el.dataset?.intelMod),
    isDefault: el.dataset?.intelDefault === "1",
  }));
}

/**
 * Grup görünürlüğünü uygular.
 *
 * Gizli grup `hidden` + `display:none` taşır (aynı gerekçe ray'daki modül
 * butonlarında: sınıf/panel kuralları `[hidden]`ı tek başına ezebilir).
 *
 * @returns {string[]} görünür bırakılan grup id'leri
 */
export function applyIntelGroups(activeModule, root = globalThis.document) {
  const groups = readIntelGroups(root);
  const shown = new Set(visibleIntelGroups(groups, activeModule));
  for (const group of groups) {
    if (!group.el) continue;
    const on = shown.has(group.id);
    group.el.hidden = !on;
    group.el.style.display = on ? "" : "none";
  }
  return [...shown];
}
