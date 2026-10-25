/**
 * previewMarkModel.js — 2D önizleme haritası işaret modeli (SAF, DOM yok).
 *
 * structureList.js ile AYNI filtre ve numaralandırmayı kullanır:
 *   - Çizim eşiği (displayConfidence) + simetri filtresi uygulanır,
 *   - cavity boşlukları listelenmez ama filtre indeksini kaydırır,
 *   - numaralar kart numaralarıyla birebir eşleşir (Oda 1 · Tünel 4 · Metal 7),
 *   - focusId (`chamber-3` gibi) 3D hedef kimliğine doğrudan gider.
 *
 * Bu modül bilinçli olarak state/DOM bağımlılığı taşımaz; çağıran taraf
 * filtre opsiyonlarını verir (previewMarks / main.js / testler).
 */
import { t } from "../i18n/index.js";

/** Çizim eşiği + simetri filtresi — structureList.js ile birebir aynı sözleşmeyi taşır. */
export function filterStructures(surface, opts = {}) {
  const s = surface?.structures || {};
  const chambers = s.chambers || [];
  const tunnels = s.tunnels || [];
  const metals = s.metals || [];
  const minDisplayConfidence = Math.max(0, Math.min(0.8, Number(opts.displayConfidencePercent ?? 50) / 100));
  const minSymmetry = Math.max(0, Math.min(1, Number(opts.symmetryPercent ?? 0) / 100));
  const keep = (o) => {
    const score = Number(o.confidence);
    const symmetry = Number(o.geometry?.symmetryIndex ?? o.geometry?.symmetry_index);
    return (!Number.isFinite(score) || score >= minDisplayConfidence)
      && (!minSymmetry || !Number.isFinite(symmetry) || symmetry >= minSymmetry);
  };
  return {
    chambers: chambers.map((o, i) => ({ o, i })).filter(({ o }) => keep(o)),
    tunnels: tunnels.map((o, i) => ({ o, i })).filter(({ o }) => keep(o)),
    metals: metals.map((o, i) => ({ o, i })),
  };
}

const depthOf = (...candidates) => {
  for (const v of candidates) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
};

/**
 * Harita işaretlerini üretir.
 * @returns {Array<{kind:string, x:number, y:number, focusId:string, num:number, depth:number, seg?:[number,number,number,number]}>}
 */
export function buildMarkList(surface, opts = {}) {
  const { chambers, tunnels, metals } = filterStructures(surface, opts);
  const marks = [];
  let num = 1;

  chambers.forEach(({ o: c, i }) => {
    if (c.kind === "cavity") return;
    marks.push({
      kind: c.kind || "room",
      x: Number(c.cx),
      y: Number(c.cy),
      focusId: `chamber-${i}`,
      num: num++,
      depth: depthOf(c.topFromSurfaceM, c.top_from_surface_m, c.depth),
    });
  });

  tunnels.forEach(({ o: tun, i }) => {
    const x0 = Number(tun.x0);
    const y0 = Number(tun.y0);
    const x1 = Number(tun.x1);
    const y1 = Number(tun.y1);
    marks.push({
      kind: "tunnel",
      x: (x0 + x1) * 0.5,
      y: (y0 + y1) * 0.5,
      seg: [x0, y0, x1, y1],
      focusId: `tunnel-${i}`,
      num: num++,
      depth: depthOf(tun.crownFromSurfaceM, tun.crown_from_surface_m, tun.depth),
    });
  });

  metals.forEach(({ o: m, i }) => {
    marks.push({
      kind: "metal",
      x: Number(m.cx),
      y: Number(m.cy),
      focusId: `metal-${i}`,
      num: num++,
      depth: depthOf(m.depthFromSurfaceM, m.depth_from_surface_m, m.depth),
    });
  });

  return marks;
}

/** İşaret türünün kısa i18n adı (harita etiketi için). */
export function markKindName(kind) {
  if (kind === "tunnel") return t("map.markTunnel");
  if (kind === "metal") return t("map.markMetal");
  if (kind === "tomb") return t("map.markTomb");
  if (kind === "shaft") return t("map.markShaft");
  return t("map.markRoom");
}

/** "Oda 3" / "Metal 14 · 12 m" — üstteki compact harita ile aynı biçim. */
export function markLabel(mark) {
  const base = `${markKindName(mark.kind)} ${mark.num}`;
  return mark.depth > 0 ? `${base} · ${Math.round(mark.depth)} m` : base;
}

/** Halka/etiket rengi — previewMarks ring rengiyle aynı sözleşmeyi taşır. */
export function markColor(kind) {
  if (kind === "metal") return "#e23a3a";
  if (kind === "tunnel") return "#4ec0d4";
  return "#3aa8ff";
}

function distPointSeg(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-12) return Math.hypot(px - x0, py - y0);
  let u = ((px - x0) * dx + (py - y0) * dy) / len2;
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(px - (x0 + u * dx), py - (y0 + u * dy));
}

/**
 * Tıklama → en yakın işaret.
 * @param {Array} marks buildMarkList çıktısı
 * @param {number} nx, ny normalize (0-1) tıklama konumu
 * @param {number} tolX x-ekseninde normalize tolerans (piksel/rect.width)
 * @param {number} aspect görünüş en/boy oranı (rect.width / rect.height)
 */
export function hitTestMark(marks, nx, ny, tolX, aspect = 1) {
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || !(tolX > 0)) return null;
  const ay = 1 / Math.max(0.01, Number(aspect) || 1);
  let best = null;
  let bestD = Infinity;
  for (const m of marks) {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    const py = ny * ay;
    const my = m.y * ay;
    const d = m.seg
      ? distPointSeg(nx, py, m.seg[0], m.seg[1] * ay, m.seg[2], m.seg[3] * ay)
      : Math.hypot(nx - m.x, py - my);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best && bestD <= tolX ? best : null;
}
