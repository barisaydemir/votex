/**
 * structureGrammar.js — MONTAJ BİLEŞENİ → ÇİZİM TARİFİ (katı gövde değil, saf veri).
 *
 * Girdi: `structureAssembly` bileşeni (oda / koridor / tek duvar).
 * Çıktı: viewer'ın çizeceği tarif + hangi yüzün ÖLÇÜLDÜĞÜ.
 *
 * Değişmezler (AGENTS: kanıt kadar iddia):
 *  - Bir yüz yalnız ÖLÇÜLDÜYSE "kapalı" sayılır. Tavan ölçülmez; tarif
 *    `faces.ceiling.measured = false` taşır ve etiket "tavan ölçülmedi" olur.
 *  - Duvar kalınlığı ölçülmez (`wallThicknessM = null`); viewer sıfır
 *    kalınlıklı panel çizer — uydurma 10 cm duvar yazılmaz.
 *  - Derinlik ölçülmemişse kapalı hacim KURULMAZ: tarif yalnız plan halkasıdır.
 *  - Yükseklik = yüzey (0 m, taramanın başlangıç düzlemi) ile ÖLÇÜLEN kaynak
 *    derinliği arasıdır. Bu iki uç da ölçülüdür; arada uydurma yok.
 */

export const GRAMMAR_LABELS = Object.freeze({
  ceiling: "tavan ölçülmedi",
  wallThickness: "duvar kalınlığı ölçülmedi",
  oneSide: "tek yüz",
  depth: "derinlik ölçülmedi",
  model: "model",
});

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function footprintOf(component) {
  const fp = component?.footprint;
  if (!fp) return null;
  const widthM = num(fp.widthM);
  const lengthM = num(fp.lengthM);
  const x = num(fp.x);
  const z = num(fp.z);
  if (!(widthM > 0) || !(lengthM > 0)) return null;
  return { widthM, lengthM, x: x ?? 0, z: z ?? 0 };
}

/**
 * Bileşen → gövde tarifi.
 *
 * @param {object} component — `structureAssembly` bileşeni
 * @param {{id?:string}} [options]
 * @returns {object|null} tarif (çizilemezse null)
 */
export function componentBodySpec(component, { id = null } = {}) {
  const footprint = footprintOf(component);
  if (!component || !footprint) return null;
  const depthM = num(component.depthM);
  const depthKnown = component.depthKnown === true && depthM !== null && depthM > 0;
  const labels = [];
  const spec = {
    id: id ?? `${component.kind}-1`,
    source: "assembly",
    componentKind: component.kind,
    footprint,
    depthM: depthKnown ? depthM : null,
    depthKnown,
    heightM: depthKnown ? Number(depthM.toFixed(3)) : null,
    topM: 0,
    bottomM: depthKnown ? Number((-depthM).toFixed(3)) : null,
    wallThicknessM: null,
    labels,
    faces: {
      floor: { measured: depthKnown, source: depthKnown ? "depthGrid" : null },
      walls: { measured: true, source: "grid" },
      ceiling: { measured: false, source: null },
    },
    model: true,
    closed: false,
    bodyKind: "planRing",
  };

  if (component.kind === "room") {
    if (depthKnown) {
      spec.bodyKind = "roomPrism";
      // "Kapalı": plan halkası kapalı + taban ölçülü. Tavan ölçülmez.
      spec.closed = true;
      labels.push(GRAMMAR_LABELS.ceiling);
    } else {
      labels.push(GRAMMAR_LABELS.depth);
    }
    labels.push(GRAMMAR_LABELS.wallThickness);
    return spec;
  }

  if (component.kind === "corridor") {
    spec.bodyKind = depthKnown ? "corridorSweep" : "planRing";
    spec.widthM = footprint.widthM;
    spec.lengthM = footprint.lengthM;
    // Uçlar ölçülmedi: süpürme açık uçlu.
    spec.endsMeasured = false;
    labels.push("uçlar ölçülmedi");
    if (!depthKnown) labels.push(GRAMMAR_LABELS.depth);
    labels.push(GRAMMAR_LABELS.wallThickness);
    return spec;
  }

  if (component.kind === "wall") {
    spec.bodyKind = "wallPanel";
    spec.oneSided = true;
    spec.wallThicknessM = null;
    labels.push(GRAMMAR_LABELS.oneSide);
    if (!depthKnown) labels.push(GRAMMAR_LABELS.depth);
    return spec;
  }

  return spec;
}

/** Montaj sonucundan tüm tarifler (kapalı bileşen sayısı aynı yerden okunur). */
export function assemblyBodySpecs(assembly, { frame = null } = {}) {
  const components = Array.isArray(assembly?.components) ? assembly.components : [];
  const specs = [];
  components.forEach((component, index) => {
    const spec = componentBodySpec(component, { id: `${component.kind}-${index + 1}` });
    if (spec) specs.push(spec);
  });
  return {
    specs,
    counts: {
      closed: components.filter((component) => component.closed === true).length,
      rooms: specs.filter((spec) => spec.componentKind === "room").length,
      corridors: specs.filter((spec) => spec.componentKind === "corridor").length,
      panels: specs.filter((spec) => spec.componentKind === "wall").length,
      frameReady: frame !== null,
    },
  };
}
