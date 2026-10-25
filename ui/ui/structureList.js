import { $, state } from "../app/state.js";
import { formatDepthUnit } from "../viewer/depthDisplay.js";
import { focusStructure } from "../viewer/labels.js";
import { recordPointToWorld } from "../viewer/coords.js";
import { pulseStructureCards } from "./scanFx.js";
import { t, tPhrase } from "../i18n/index.js";
import { metalCueTitle, chamberKindLabel, waterLabelOf } from "../i18n/labels.js";
import {
  STRUCTURE_LABEL_OPTIONS,
  formatStructureLabelSummary,
  normalizeStructureLabels,
  structureLabelAnchor,
  structureLabelOf,
} from "../viewer/structureLabels.js";

/** @type {((focusId: string, kotM: number) => void) | null} */
let onKotChangeFn = null;
/** @type {((focusId: string, status: string) => void) | null} */
let onVerdictFn = null;

export function bindStructureKotApply(fn) {
  onKotChangeFn = fn;
}

/** Operatör doğrulama düğmeleri: kararın YAZIMI çağıranda (main.js → arşiv). */
export function bindStructureVerdictApply(fn) {
  onVerdictFn = fn;
}

/**
 * Kart altındaki ✓/✗ satırı — etiket sözlüğü TEK kaynaktan (`structureLabels`).
 * Mevcut karar düğmede işaretli görünür; aynı düğmeye basmak kararı geri alır.
 *
 * `options`: CSV/füzyon tespitlerinde mevcut karar odak kimliğiyle DEĞİL, ölçülen
 * konumla bulunur (`structureLabelMatch` — çağıran çözer) ve çapa panelin
 * verdiği normalize merkezdir; GÖRÜNTÜ kartı bu seçenekleri vermez.
 *
 * @param {string} focusId
 * @param {string} kind
 * @param {Object} structure
 * @param {Array} [labels]
 * @param {{current?:Object|null, anchor?:{nx:number|null,ny:number|null}|null}} [options]
 */
export function structureVerdictRowHtml(focusId, kind, structure, labels = [], options = {}) {
  // `current` AÇIKÇA `null` geçilebilir: CSV/füzyon satırında odak kimliği
  // (index) yeniden analizde kayar, o yüzden "odak kimliğiyle bul" YEDEĞİ
  // yalnız GÖRÜNTÜ kartında geçerlidir. Yedek kalsaydı eski kayıt yeni satırda
  // "işaretli" görünürdü (satır işareti boşken kart rozeti dolu — tutarsız).
  const current = Object.prototype.hasOwnProperty.call(options, "current")
    ? options.current
    : structureLabelOf(labels, focusId);
  const anchor = options.anchor || structureLabelAnchor(kind, structure);
  const buttons = STRUCTURE_LABEL_OPTIONS.map((option) => {
    const active = current?.status === option.status;
    return `<button type="button" class="sc-verdict-btn ${option.status}${active ? " active" : ""}"
        data-verdict="${option.status}" data-focus-id="${focusId}" data-kind="${kind}"
        data-nx="${anchor.nx == null ? "" : anchor.nx}" data-ny="${anchor.ny == null ? "" : anchor.ny}"
        aria-pressed="${active ? "true" : "false"}" title="${option.title}">${option.mark} ${option.label}</button>`;
  }).join("");
  const currentOption = current
    ? STRUCTURE_LABEL_OPTIONS.find((option) => option.status === current.status) || null
    : null;
  const badge = currentOption
    ? `<span class="sc-verdict-badge ${currentOption.status}" data-verdict-badge="${focusId}">${currentOption.mark} ${currentOption.label}</span>`
    : "";
  return `<div class="sc-verdict" data-verdict-row="${focusId}">${buttons}${badge}</div>`;
}

export function rowHtml(label, value) {
  return `<div class="sc-row"><span>${label}</span><strong>${value}</strong></div>`;
}

function kotOf(focusId) {
  const kot = Number(state.structureKotM?.[focusId] ?? 0);
  return Number.isFinite(kot) ? kot : 0;
}

function depthWithKot(meters, focusId) {
  return Number(meters || 0) + kotOf(focusId);
}

function kotRow(focusId) {
  const kot = kotOf(focusId);
  return `
    <div class="sc-row sc-kot" data-kot-row="${focusId}">
      <span>${state.surfaceState?.depthScaleCalibrated || state.surfaceState?.depth_scale_calibrated ? t("sc.kot") : "Görünüm kaydırması (render unit)"}</span>
      <input type="number" class="sc-kot-input" data-focus-id="${focusId}"
        value="${kot}" step="0.1" min="-10" max="30"
        title="${t("sc.kotTitle")}" />
    </div>
  `;
}

export function confPct(obj) {
  const c = Number(obj?.confidence ?? 0);
  return Math.round(c * 100);
}

export function confLabel(obj) {
  const p = confPct(obj);
  if (p <= 0) return "";
  const tier = p >= 65 ? "güçlü" : p >= 35 ? "aday" : "zayıf aday";
  return ` · %${p} ${tier}`;
}

function geoOf(obj) {
  return obj?.geometry || {};
}

function whyRows(obj) {
  const ev = obj?.evidence || {};
  const reasons = ev.reasons || [];
  const conf = confPct(obj);
  const path = Math.round(Number(ev.pathSupport ?? ev.path_support ?? 0) * 100);
  const wall = Math.round(Number(ev.wallSupport ?? ev.wall_support ?? 0) * 100);
  const snr = Number(ev.snr ?? 0);
  const margin = Number(ev.classMargin ?? ev.class_margin ?? 0);
  const chips = [];
  if (conf > 0) chips.push(`%${conf}`);
  if (snr > 0) chips.push(`SNR ${snr.toFixed(1)}`);
  if (margin > 0) chips.push(`Δ ${margin.toFixed(2)}`);
  if (path > 0) chips.push(`path ${path}%`);
  if (wall > 0) chips.push(`${t("sc.envelope")} ${wall}%`);
  const reasonBits = reasons
    .slice(0, 6)
    .map((r) => String(r).replace(/^score:/, t("sc.class")).replace(/^rewrite:/, "→ "))
    .filter(Boolean);
  if (!chips.length && !reasonBits.length) return "";
  return `
    <div class="sc-why">
      <div class="sc-why-head">${t("sc.why", { n: conf || "—" })} · güven skoru</div>
      ${chips.length ? `<div class="sc-why-chips">${chips.map((c) => `<span>${c}</span>`).join("")}</div>` : ""}
      ${
        reasonBits.length
          ? `<ul class="sc-why-list">${reasonBits.map((r) => `<li>${r}</li>`).join("")}</ul>`
          : ""
      }
    </div>
  `;
}

function geoRows(obj, metal = false) {
  const g = geoOf(obj);
  const ev = obj?.evidence || {};
  const wall = Math.round(Number(ev.wallSupport ?? ev.wall_support ?? 0) * 100);
  const sym = Number(g.symmetryIndex ?? g.symmetry_index ?? 0);
  if (!(sym > 0) && !g.label && !g.method && wall <= 0) return "";
  const pct = Math.round(sym * 100);
  const rect = Math.round(Number(g.rectangularity ?? 0) * 100);
  const axis = Math.round(Number(g.symmetryAxisDeg ?? g.symmetry_axis_deg ?? 0));
  const label = metal ? metalCueTitle(obj) : tPhrase(g.label || "");
  const bar = `<div class="geo-bar"><div class="geo-fill" style="width:${pct}%"></div></div>`;
  return `
    ${rowHtml(t("sc.geometry"), label || `Simetri %${pct}`.replace("Simetri", t("intel.symmetry")))}
    ${wall > 0 ? rowHtml(t("sc.wallLine"), `${wall}%`) : ""}
    <div class="sc-geo">${bar}<span>${t("sc.geoBar", { sym: pct, rect, axis })}</span></div>
  `;
}

export function renderStructureList(surface) {
  const host = $("structure-list");
  if (!host) return;
  const s = surface.structures || {};
  const planCalibrated = !!(surface.metricScaleCalibrated ?? surface.metric_scale_calibrated);
  const depthCalibrated = !!(surface.depthScaleCalibrated ?? surface.depth_scale_calibrated);
  const planUnit = planCalibrated ? "m" : "render unit";
  const gridW = Number(surface.gridW ?? surface.grid_w ?? 1) || 1;
  const gridH = Number(surface.gridH ?? surface.grid_h ?? 1) || 1;
  const mapWRaw = Number(planCalibrated
    ? (surface.mapWidthM ?? surface.map_width_m)
    : (surface.renderWidthUnits ?? surface.render_width_units));
  const mapDRaw = Number(planCalibrated
    ? (surface.mapDepthM ?? surface.map_depth_m)
    : (surface.renderDepthUnits ?? surface.render_depth_units));
  const mapW = Number.isFinite(mapWRaw) && mapWRaw > 0 ? mapWRaw : 10;
  const mapD = Number.isFinite(mapDRaw) && mapDRaw > 0 ? mapDRaw : 10 * gridH / gridW;
  const showDepth = (value) => formatDepthUnit(value, surface);
  const chambers = s.chambers || [];
  const tunnels = s.tunnels || [];
  const metals = s.metals || [];
  const waters = s.waters || [];
  const minDisplayConfidence = Math.max(0, Math.min(0.8, Number(state.displayConfidencePercent ?? 50) / 100));
  const minSymmetry = Math.max(0, Math.min(1, Number(state.symmetryPercent ?? 0) / 100));
  const visibleChambers = chambers.filter((c) => {
    const score = Number(c.confidence);
    const symmetry = Number(c.geometry?.symmetryIndex ?? c.geometry?.symmetry_index);
    return (!Number.isFinite(score) || score >= minDisplayConfidence)
      && (!minSymmetry || !Number.isFinite(symmetry) || symmetry >= minSymmetry);
  });
  const visibleTunnels = tunnels.filter((tunnel) => {
    const score = Number(tunnel.confidence);
    const symmetry = Number(tunnel.geometry?.symmetryIndex ?? tunnel.geometry?.symmetry_index);
    return (!Number.isFinite(score) || score >= minDisplayConfidence)
      && (!minSymmetry || !Number.isFinite(symmetry) || symmetry >= minSymmetry);
  });

  if (!visibleChambers.length && !visibleTunnels.length && !metals.length && !waters.length) {
    const rejected = s.rejectedCount ?? s.rejected_count ?? 0;
    host.innerHTML = `<p class="hint">${rejected ? t("list.noneRejected", { n: rejected }) : t("list.none")}</p>`;
    return;
  }

  const cards = [];
  let num = 1;
  // Operatör kararları paketten gelir (`structures.labels`); panel yalnız basar.
  const labels = normalizeStructureLabels(s.labels || []);
  const labelSummary = formatStructureLabelSummary(labels);
  // Doğrulama turu (`ui/ui/labelTour.js`) işaretli kartı DOM'dan okur: karar
  // durumu kartın verisinde durur, tur ikinci bir etiket listesi tutmaz.
  const labelStatusOf = (focusId) => structureLabelOf(labels, focusId)?.status || "";

  visibleChambers.forEach((c, i) => {
    if (c.kind === "cavity") return;
    const kind = chamberKindLabel(c.kind);
    const wRaw = Number(c.widthM ?? c.width_m ?? 0);
    const lenRaw = Number(c.lengthM ?? c.length_m ?? 0);
    const w = (planCalibrated ? wRaw : Number(c.rx ?? 0) * 2 * mapW).toFixed(1);
    const lenStr = (planCalibrated ? lenRaw : Number(c.ry ?? 0) * 2 * mapD).toFixed(1);
    const h = (c.heightM ?? c.height_m ?? 0).toFixed(2);
    const topRaw = Number(c.topFromSurfaceM ?? c.top_from_surface_m ?? 0);
    const botRaw = Number(c.bottomFromSurfaceM ?? c.bottom_from_surface_m ?? 0);
    const focusId = `chamber-${i}`;
    const top = showDepth(depthWithKot(topRaw, focusId));
    const bot = showDepth(depthWithKot(botRaw, focusId));
    const n = num++;
    const sizeRow = c.kind === "shaft"
      ? rowHtml(t("sc.diam"), `${w} × ${lenStr} ${planUnit} · düşey boyut ${showDepth(Number(h))}`)
      : rowHtml(t("sc.size"), `${w} × ${lenStr} ${planUnit} · düşey boyut ${showDepth(Number(h))}`);
    const ev = c.evidence || {};
    cards.push(`
      <article class="structure-card ${c.kind || "room"}" data-focus-id="${focusId}" data-label-status="${labelStatusOf(focusId)}" role="button" tabindex="0">
        <p class="sc-title"><span class="sc-num">${n}</span> ${kind}${confLabel(c)}</p>
        ${sizeRow}
        ${rowHtml(c.kind === "shaft" ? t("sc.surfaceMouth") : t("sc.surfaceRoof"), top)}
        ${rowHtml(t("sc.surfaceFloor"), bot)}
        ${kotRow(focusId)}
        ${structureVerdictRowHtml(focusId, "chamber", c, labels)}
        ${rowHtml("SNR / margin", `${Number(ev.snr ?? 0).toFixed(1)} / ${Number(ev.classMargin ?? ev.class_margin ?? 0).toFixed(2)}`)}
        ${whyRows(c)}
        ${geoRows(c)}
      </article>
    `);
  });

  visibleTunnels.forEach((tun, i) => {
    const dir = tun.direction || "?";
    const heading = tun.heading || "";
    const deg = Math.round(tun.bearingDeg ?? tun.bearing_deg ?? 0);
    const h = (tun.heightM ?? tun.height_m ?? 0).toFixed(2);
    const crownRaw = Number(tun.crownFromSurfaceM ?? tun.crown_from_surface_m ?? 0);
    const floorRaw = Number(tun.floorFromSurfaceM ?? tun.floor_from_surface_m ?? 0);
    const focusId = `tunnel-${i}`;
    const crown = showDepth(depthWithKot(crownRaw, focusId));
    const floor = showDepth(depthWithKot(floorRaw, focusId));
    const n = num++;
    const ev = tun.evidence || {};
    cards.push(`
      <article class="structure-card tunnel" data-focus-id="${focusId}" data-label-status="${labelStatusOf(focusId)}" role="button" tabindex="0">
        <p class="sc-title"><span class="sc-num">${n}</span> ${t("sc.tunnel")} · ${dir}${confLabel(tun)}</p>
        ${rowHtml(t("sc.heading"), `${heading} (${deg}°)`)}
        ${rowHtml(t("sc.innerH"), showDepth(Number(h))) }
        ${rowHtml(t("sc.surfaceCrown"), crown)}
        ${rowHtml(t("sc.surfaceFloor"), floor)}
        ${kotRow(focusId)}
        ${structureVerdictRowHtml(focusId, "tunnel", tun, labels)}
        ${rowHtml(t("sc.pathSupport"), `${Math.round((ev.pathSupport ?? ev.path_support ?? 0) * 100)}%`)}
        ${whyRows(tun)}
        ${geoRows(tun)}
      </article>
    `);
  });

  metals.forEach((m, i) => {
    const spread = (planCalibrated
      ? (m.spreadM ?? m.spread_m ?? Math.max(m.widthM ?? m.width_m ?? 0, m.lengthM ?? m.length_m ?? 0) * 0.5)
      : Math.max(Number(m.rx ?? 0) * mapW, Number(m.ry ?? 0) * mapD)
    ).toFixed(1);
    const strength = Math.round((m.fieldStrength ?? m.field_strength ?? m.intensity ?? 0) * 100);
    const focusId = `metal-${i}`;
    const dRaw = Number(m.depthFromSurfaceM ?? m.depth_from_surface_m ?? 0);
    const d = showDepth(depthWithKot(dRaw, focusId));
    const inside = !!(m.insideChamber ?? m.inside_chamber);
    const cueTitle = metalCueTitle(m);
    const n = num++;
    const wall = Math.round((m.evidence?.wallSupport ?? m.evidence?.wall_support ?? 0) * 100);
    const bloom = Math.round((m.evidence?.pathSupport ?? m.evidence?.path_support ?? 0) * 100);
    const { x: cx, z: cz } = recordPointToWorld(m, "cx", "cy", mapW, mapD);
    const wRaw = Number(m.widthM ?? m.width_m ?? 0);
    const lRaw = Number(m.lengthM ?? m.length_m ?? 0);
    const wM = (planCalibrated ? wRaw : Number(m.rx ?? 0) * 2 * mapW).toFixed(1);
    const lM = (planCalibrated ? lRaw : Number(m.ry ?? 0) * 2 * mapD).toFixed(1);
    cards.push(`
      <article class="structure-card metal${inside ? " inside" : ""}" data-focus-id="${focusId}" data-label-status="${labelStatusOf(focusId)}" role="button" tabindex="0">
        <p class="sc-title"><span class="sc-num">${n}</span> ${cueTitle}${confLabel(m)}</p>
        ${rowHtml("Merkez X/Z", `${cx.toFixed(2)}, ${cz.toFixed(2)} ${planUnit}`)}
        ${planCalibrated ? (() => { try { const g = window.__gpsMod?.getGpsState(); if (g?.active) { const gps = window.__gpsMod.localToGps(cx, cz); if (gps) return rowHtml("📍 GPS", `${gps.lat.toFixed(6)}°N, ${gps.lon.toFixed(6)}°E`); } } catch(e) {} return ""; })() : ""}
        ${rowHtml(t("sc.depth"), d)}
        ${rowHtml(t("sc.spread"), `${spread} ${planUnit}`)}
        ${wM !== "0.0" ? rowHtml("Genişlik", `${wM} ${planUnit}`) : ""}
        ${lM !== "0.0" && lM !== wM ? rowHtml("Uzunluk", `${lM} ${planUnit}`) : ""}
        ${rowHtml(t("sc.field"), `${strength}%`)}
        ${kotRow(focusId)}
        ${structureVerdictRowHtml(focusId, "metal", m, labels)}
        ${bloom > 0 ? rowHtml(t("sc.bloom"), `${bloom}%`) : ""}
        ${wall > 0 ? rowHtml(t("sc.wall"), `${wall}%`) : ""}
        ${whyRows(m)}
        ${geoRows(m, true)}
      </article>
    `);
  });

  waters.forEach((wtr, i) => {
    const focusId = `water-${i}`;
    const w = (planCalibrated ? Number(wtr.widthM ?? wtr.width_m ?? 0) : Number(wtr.rx ?? 0) * 2 * mapW).toFixed(1);
    const lenStr = (planCalibrated ? Number(wtr.lengthM ?? wtr.length_m ?? 0) : Number(wtr.ry ?? 0) * 2 * mapD).toFixed(1);
    const area = (planCalibrated ? Number(wtr.areaM2 ?? wtr.area_m2 ?? 0) : Number(w) * Number(lenStr)).toFixed(1);
    const dRaw = Number(wtr.depthFromSurfaceM ?? wtr.depth_from_surface_m ?? 0);
    const d = showDepth(depthWithKot(dRaw, focusId));
    const label = waterLabelOf(wtr);
    const n = num++;
    cards.push(`
      <article class="structure-card water" data-focus-id="${focusId}" data-label-status="${labelStatusOf(focusId)}" role="button" tabindex="0">
        <p class="sc-title"><span class="sc-num">${n}</span> ${t("sc.water")}${confLabel(wtr)}</p>
        ${rowHtml(t("sc.comment"), t("sc.waterNote", { label }))}
        ${rowHtml(t("sc.spread"), `${w} × ${lenStr} ${planUnit} · ~${area} ${planCalibrated ? "m²" : "render unit²"}`)}
        ${rowHtml(t("sc.depth"), d)}
        ${kotRow(focusId)}
        ${structureVerdictRowHtml(focusId, "water", wtr, labels)}
        ${whyRows(wtr)}
      </article>
    `);
  });

  host.innerHTML = cards.join("");
  // Karar özeti: kaç yapı etiketlendi (paket yazımı bu satırdan görünür).
  const summaryEl = $("structure-label-summary");
  if (summaryEl) {
    summaryEl.textContent = labelSummary ? `Saha doğrulaması: ${labelSummary}` : "";
    summaryEl.hidden = !labelSummary;
  }
  host.querySelectorAll(".structure-card[data-focus-id]").forEach((el) => {
    const go = () => focusStructure(el.dataset.focusId);
    el.addEventListener("click", (ev) => {
      if (ev.target.closest(".sc-kot-input")) return;
      if (ev.target.closest(".sc-verdict")) return;
      go();
    });
    el.addEventListener("keydown", (ev) => {
      if (ev.target.closest(".sc-kot-input")) return;
      if (ev.target.closest(".sc-verdict")) return;
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        go();
      }
    });
  });
  host.querySelectorAll(".sc-verdict-btn[data-verdict]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      const focusId = btn.dataset.focusId || "";
      const status = btn.dataset.verdict || "";
      if (!focusId || !status) return;
      onVerdictFn?.(focusId, status);
    });
    btn.addEventListener("keydown", (ev) => ev.stopPropagation());
  });
  host.querySelectorAll(".sc-kot-input").forEach((input) => {
    input.addEventListener("click", (ev) => ev.stopPropagation());
    input.addEventListener("keydown", (ev) => ev.stopPropagation());
    input.addEventListener("change", () => {
      const id = input.dataset.focusId;
      let v = Number(input.value);
      if (!Number.isFinite(v)) v = 0;
      v = Math.min(30, Math.max(-10, v));
      input.value = String(v);
      if (!state.structureKotM) state.structureKotM = {};
      state.structureKotM[id] = v;
      onKotChangeFn?.(id, v);
    });
  });
  pulseStructureCards();
}
