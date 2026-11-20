import * as THREE from "three";
import { $, state } from "../app/state.js";
import { depthRangeOf } from "../viewer/coords.js";
import { formatDepthUnit } from "../viewer/depthDisplay.js";
import { clusterDepthTicks, depthRailTicks } from "../live/liveDepthScale.js";

/** Çubuk yüksekliği okunamazsa (birim testi/başsız DOM) çizim yüksekliği. */
const NOMINAL_RAIL_PX = 480;

/**
 * Tuval bu genişliğin altına inince ölçek yazıları KISALIR (operatör eşiği).
 * Ölçüldü: tam etiket 42,6 px, bant yazısı 108 px; 230 px'in altında ikisi
 * birlikte sığmıyor (kaydırılmış etiket 227,3 px'te bitiyordu).
 */
const NARROW_CANVAS_PX = 230;

/**
 * Kısa formun anlamı — TEK küçük blok, her kümeye ayrı açıklama YAZILMAZ (dar
 * tuvalde yer yok). Harfler kalıptır: ×a·b = a derinlik · b gövde. İki satır:
 * tek satır 200 px tuvalde 3 px pay bırakıyordu (ölçüldü), iki satır ~115 px.
 */
const COMPACT_LEGEND_TEXT = "×a·b =\na derinlik · b gövde";

const CARDINALS = [
  { max: 22.5, label: "K" },
  { max: 67.5, label: "KD" },
  { max: 112.5, label: "D" },
  { max: 157.5, label: "GD" },
  { max: 202.5, label: "G" },
  { max: 247.5, label: "GB" },
  { max: 292.5, label: "B" },
  { max: 337.5, label: "KB" },
  { max: 360.1, label: "K" },
];

const _dir = new THREE.Vector3();
let _lastDeg = -1;
let _builtScale = false;
/**
 * Odak uçuşunun derinlik ölçeği (`liveDepthScale` modeli; null = ölçek yok).
 * Yalnız ÇİZİM burada: bant sınırları ve çentikler seçimden gelir, bu dosya
 * yeniden hesaplamaz. `_focusKey` aynı modeli her karede yeniden basmayı önler.
 */
let _focus = null;
let _focusKey = "";

function cardinalFromDeg(deg) {
  const d = ((deg % 360) + 360) % 360;
  for (const c of CARDINALS) {
    if (d < c.max) return c.label;
  }
  return "K";
}

/** Harita kuzeyi = −Z; kamera bakış yönünden pusula derecesi. */
export function viewHeadingDeg() {
  if (!state.camera) return 0;
  state.camera.getWorldDirection(_dir);
  let deg = (Math.atan2(_dir.x, -_dir.z) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

function focusDepth() {
  const id = state.selectedStructureId;
  if (id && state.structureTargets[id]) {
    const target = state.structureTargets[id];
    if (Number.isFinite(target.depthM)) return Math.max(0, target.depthM);
    if (Number.isFinite(target.depthUnits)) return Math.max(0, target.depthUnits);
    if (target.position) return Math.max(0, -target.position.y);
  }
  if (state.controls?.target) return Math.max(0, -state.controls.target.y);
  return 0;
}

function depthScaleCalibrated(surface) {
  return !!(surface?.depthScaleCalibrated ?? surface?.depth_scale_calibrated);
}

function ensureHudDom() {
  const host = $("viewer");
  if (!host || $("stage-hud")) return;

  const hud = document.createElement("div");
  hud.id = "stage-hud";
  hud.className = "stage-hud";
  hud.setAttribute("aria-hidden", "true");
  hud.innerHTML = `
    <div class="stage-hud-grid"></div>
    <div class="stage-compass">
      <div class="stage-compass-tape" id="stage-compass-tape"></div>
      <div class="stage-compass-center">
        <span class="stage-compass-deg" id="stage-compass-deg">0</span>
        <span class="stage-compass-card" id="stage-compass-card">K</span>
      </div>
    </div>
    <div class="stage-depth-rail" id="stage-depth-rail">
      <div class="stage-depth-gradient"></div>
      <div class="stage-depth-ticks" id="stage-depth-ticks"></div>
      <div class="stage-depth-focus" id="stage-depth-focus">
        <div class="stage-depth-band" id="stage-depth-band"></div>
        <div class="stage-depth-focus-ticks" id="stage-depth-focus-ticks"></div>
        <span class="stage-focus-caption" id="stage-focus-caption"></span>
      </div>
      <span class="stage-focus-legend" id="stage-focus-legend" style="display:none"></span>
      <div class="stage-depth-marker" id="stage-depth-marker"></div>
    </div>
    <div class="stage-crosshair">
      <span class="stage-crosshair-ring"></span>
      <span class="stage-depth-readout" id="stage-depth-readout">Depth: —</span>
    </div>
  `;
  host.appendChild(hud);
  // HUD yeniden kurulduysa odak ölçeği de boş DOM'a yeniden basılmalı.
  _focusKey = "";
  buildCompassTape();
}

function buildCompassTape() {
  const tape = $("stage-compass-tape");
  if (!tape) return;
  const labels = ["B", "KB", "K", "KD", "D", "GD", "G", "GB", "B"];
  tape.innerHTML = labels
    .map((lab, i) => {
      const major = lab.length === 1;
      return `<span class="tape-tick ${major ? "major" : ""}" style="--i:${i}">
        <i></i><b>${lab}</b>
      </span>`;
    })
    .join("");
}

function rebuildDepthScale(rangeValue, calibrated) {
  const rail = $("stage-depth-ticks");
  if (!rail) return;
  const range = Math.max(1, Number(rangeValue) || 20);
  // 1 m KESİT (operatör isteği): çentik ve sayı her metrede, 5 m'de kalın.
  // Adım kararı `liveDepthScale.depthRailTicks`te (menzil büyükse 2/5/10 m'ye
  // çıkar; sayı yine ÖLÇÜLEN menzilden).
  const { ticks } = depthRailTicks(range);
  // Yazı, ÇENTİK SAYISI değişmeden seyreltilebilir: 30 m'lik menzilde 31 sayı
  // çubuğa sığmaz (0,55 rem yazı ≈ 9 px, menzil 20 m'de aralık 16 px). 40 m'ye
  // kadar her metrede yazılır; sonrasında 5 m — çentikler 1 m kalır.
  const labelEvery = range <= 40 ? 1 : 5;
  const parts = [];
  for (const tick of ticks) {
    const pct = (tick.valueM / range) * 100;
    const labelled = Math.abs(tick.valueM / labelEvery - Math.round(tick.valueM / labelEvery)) < 1e-9;
    const cls = tick.major ? "depth-tick major" : "depth-tick";
    parts.push(
      `<span class="${cls}" style="top:${pct}%"><em></em>${
        labelled
          ? `<b>${formatDepthUnit(tick.valueM, state.surfaceState, tick.valueM >= 10 ? 0 : 1)}</b>`
          : ""
      }</span>`
    );
  }
  rail.innerHTML = parts.join("");
  _builtScale = true;
  rail.dataset.range = `${range}:${calibrated}`;
}

export function setStageHudVisible(on) {
  ensureHudDom();
  const hud = $("stage-hud");
  if (!hud) return;
  hud.classList.toggle("visible", !!on);
  const ph = $("placeholder");
  if (ph) ph.style.display = on ? "none" : "";
}

/**
 * Odak seçiminin derinlik ölçeğini çiz (model `live/liveDepthScale`ten).
 *
 * Model `visible:false` ise ölçek çizilmez (tek derinlikte bant uydurulmaz) —
 * çağıran ayrı bir koşul yazmaz. Ölçek, kameranın uçuşuyla birlikte görünür
 * olmalıdır: görünürlük yine `setStageHudVisible`in kararıdır.
 * @param {{visible:boolean, min:number, max:number, mid:number, spanM:number,
 *   ticks:number[], tickLabels:number[]}|null} model
 */
export function setStageDepthFocus(model) {
  ensureHudDom();
  _focus = model && model.visible ? model : null;
  _focusKey = "";
  updateStageHud(true);
}

/** Odak ölçeğini kaldır (odak bırakıldığında/temizlemede). */
export function clearStageDepthFocus() {
  if (!_focus) return;
  _focus = null;
  _focusKey = "";
  updateStageHud(true);
}

export function syncStageHudFromSurface(surface) {
  ensureHudDom();
  const range = depthRangeOf(surface);
  rebuildDepthScale(range, depthScaleCalibrated(surface));
  setStageHudVisible(!!surface);
  updateStageHud(true);
}

export function updateStageHud(force = false) {
  if (!$("stage-hud")?.classList.contains("visible") && !force) return;
  if (!state.camera) return;

  const deg = viewHeadingDeg();
  const degRound = Math.round(deg);
  if (force || degRound !== _lastDeg) {
    _lastDeg = degRound;
    const degEl = $("stage-compass-deg");
    const cardEl = $("stage-compass-card");
    const tape = $("stage-compass-tape");
    const card = cardinalFromDeg(deg);
    if (degEl) degEl.textContent = String(degRound);
    if (cardEl) cardEl.textContent = card;
    if (tape) {
      // Her sektör %12.5 (8×45°); K merkezde (index 2)
      const shiftPct = ((deg / 360) * 100) / 8;
      tape.style.transform = `translateX(calc(-12.5% - ${shiftPct}%))`;
    }
    const pDeg = $("preview-compass-deg");
    const pCard = $("preview-compass-card");
    if (pDeg) pDeg.textContent = String(degRound);
    if (pCard) pCard.textContent = card;
  }

  const depth = _focus ? _focus.mid : focusDepth();
  const calibrated = depthScaleCalibrated(state.surfaceState);
  const readout = $("stage-depth-readout");
  if (readout) {
    readout.textContent = `Derinlik: ${formatDepthUnit(depth, state.surfaceState)}`;
  }

  // Ölçek aralığı seçimi de KAPSAR: odak daha derinse çubuk uzar, bant kırpılmaz.
  const range = Math.max(depthRangeOf(state.surfaceState), _focus?.max || 0);
  renderDepthFocus(range);
  const ticks = $("stage-depth-ticks");
  const scaleKey = `${range}:${calibrated}`;
  if (ticks && (!_builtScale || ticks.dataset.range !== scaleKey)) {
    rebuildDepthScale(range, calibrated);
    ticks.dataset.range = scaleKey;
  }

  const marker = $("stage-depth-marker");
  if (marker && range > 0) {
    const t = Math.min(1, Math.max(0, depth / range));
    marker.style.top = `${t * 100}%`;
  }
}

/**
 * Odak bant + gövde çentikleri (yalnız `_focus` varken).
 *
 * Yüzdeler çubuğun ETKİN aralığına göre hesaplanır (0 = yüzey, 100 = çubuk
 * dibi); böylece bant seçim çubuk dışına taşmaz. Aynı model her karede yeniden
 * basılmaz — anahtar aralık + sınırlar + çentiklerdir.
 */
function renderDepthFocus(range) {
  const wrap = $("stage-depth-focus");
  if (!wrap) return;
  const legend = $("stage-focus-legend");
  if (!_focus || !(range > 0)) {
    wrap.style.display = "none";
    if (legend) legend.style.display = "none";
    _focusKey = "";
    return;
  }
  wrap.style.display = "";
  // Çizim yüksekliği: dar bantta 15 çentik üst üste biniyordu (ölçüldü 0,9 px) —
  // çentikler ÖLÇÜLEN çizim ölçüsüne göre kümelere indirilir; gruplama kuralı
  // `liveDepthScale.clusterDepthTicks`ta, burada yeniden yazılmaz.
  const railPx = Number(wrap.parentElement?.clientHeight) || Number(wrap.clientHeight) || NOMINAL_RAIL_PX;
  const clusters = clusterDepthTicks(_focus.ticks, {
    rangeM: range,
    railPx,
    bodies: _focus.tickBodies,
  });
  // Dar tuvalde yazılar kısalır; tuval genişliği anahtarda → yeniden boyutlanınca
  // etiketler tazelenir (kısa ↔ tam).
  const viewerWidth = Number($("viewer")?.clientWidth) || 0;
  const compact = viewerWidth > 0 && viewerWidth < NARROW_CANVAS_PX;
  const key = `${range}:${Math.round(railPx)}:${compact ? "n" : "w"}:${_focus.min}:${_focus.max}:${_focus.ticks.join(",")}`;
  if (key === _focusKey) return;
  _focusKey = key;
  // DERİNLİK CETVELİ BİRİMİ: canlı analiz "m" demediyse etiket de "m" demez
  // (adım ızgarası = çerçeve birimi). Ölçek/geometri değişmez.
  const depthSource = { ...(state.surfaceState || {}), depthUnit: state.liveDepthUnit };
  const pct = (depthM) => Math.min(100, Math.max(0, (depthM / range) * 100));
  const top = pct(_focus.min);
  const bottom = pct(_focus.max);
  const band = $("stage-depth-band");
  if (band) {
    band.style.top = `${top}%`;
    // Çok ince aralık (birkaç cm) çizgi olarak görünsün: en az %0,5 (≈2 px).
    band.style.height = `${Math.max(0.5, bottom - top)}%`;
  }
  const ticksEl = $("stage-depth-focus-ticks");
  if (ticksEl) {
    const labels = _focus.tickLabels || [];
    ticksEl.innerHTML = clusters.map((cluster) => {
      const depthText = labels.some((depth) => cluster.ticks.includes(depth))
        ? formatDepthUnit(cluster.depth, depthSource, 1)
        : "";
      // Küme etiketi iki ölçülen sayıyı yazar: kaç AYRI derinlik (×N) ve o
      // derinliklerde kaç GÖVDE var. Uydurma derinlik/sayı yok. Dar tuvalde
      // sözcük düşer (×7·7) — sayılar aynı kalır.
      const text = clusterLabelText(cluster, depthText, compact);
      const label = text ? `<b>${text}</b>` : "";
      const cls = cluster.count > 1 ? "stage-focus-tick clustered" : "stage-focus-tick";
      const title = cluster.count > 1 || cluster.bodies > 1
        ? `${cluster.count} ayrı derinlik · ${cluster.bodies} gövde · ${formatDepthUnit(cluster.depth, depthSource, 1)}`
        : "";
      return `<span class="${cls}" data-cluster="${cluster.count}" data-bodies="${cluster.bodies}"${title ? ` title="${title}"` : ""} style="top:${pct(cluster.depth)}%"><i></i>${label}</span>`;
    }).join("");
  }
  const caption = $("stage-focus-caption");
  if (caption) {
    const span = `${formatDepthUnit(_focus.min, depthSource, 1)}–${formatDepthUnit(_focus.max, depthSource, 1)}`;
    caption.textContent = `${_focus.ticks.length} gövde · ${span}`;
    caption.style.top = `${top}%`;
  }
  fitLabelsInCanvas(ticksEl, caption);
  // Kısa form yalnız dar tuvalde görünür; anlamı TEK satırda bir kez yazılır.
  // Açıklama, kısa yazı GERÇEKTEN ekranda kaldıysa basılır (hepsi düştüyse anlamsız).
  if (legend) {
    const hasLabel = !ticksEl?.querySelector || !!ticksEl.querySelector("b");
    const needed = compact && hasLabel && clusters.some((cluster) => cluster.count > 1);
    legend.textContent = needed ? COMPACT_LEGEND_TEXT : "";
    legend.style.display = needed ? "" : "none";
    legend.dataset.hiddenReason = "";
    if (needed) fitLegendInCanvas(legend);
  }
}

/** Açıklama satırı tuvalin dışına çıkıyorsa gizlenir (kısa form zaten kendini anlatamazsa gürültü olmasın). */
function fitLegendInCanvas(legend) {
  const host = $("viewer")?.getBoundingClientRect?.();
  if (!host || !(host.width > 0)) return;
  const rect = legend.getBoundingClientRect?.();
  if (!rect || !(rect.width > 0)) return;
  if (rect.right <= host.right - 1) return;
  legend.style.display = "none";
  legend.dataset.hiddenReason = "narrow";
}

/**
 * Küme yazısı metni — üç yoğunluk, aynı ÖLÇÜLEN sayılar:
 *   tam:  "×7 7 gövde"   kısa: "×7·7"   (dar tuval)
 * Gövde bilgisi tek başınaysa tam "7 gövde", kısa "7g".
 */
function clusterLabelText(cluster, depthText, compact) {
  const parts = depthText ? [depthText] : [];
  if (compact) {
    if (cluster.count > 1) parts.push(cluster.bodies > 1 ? `×${cluster.count}\u00b7${cluster.bodies}` : `×${cluster.count}`);
    else if (cluster.bodies > 1) parts.push(`${cluster.bodies}g`);
  } else {
    if (cluster.count > 1) parts.push(`×${cluster.count}`);
    if (cluster.bodies > 1) parts.push(`${cluster.bodies} gövde`);
  }
  return parts.join(" ");
}

/**
 * Yazıları tuvale SIĞDIR — ölçümle, tahminle değil.
 *
 * 1) Bant yazısı bandın ÜST ucunda; aynı x'teki küme yazısı onun altında kalıyor
 *    (ölçüldü: 3 kayıtta 1 etiket çakışıyordu). ÇAKIŞAN etiket SİLİNMEZ (künyeyi
 *    kaybederdi): bant yazısının SAĞINA kaydırılır — dikey konum, yani gövdenin
 *    derinliği değişmez.
 * 2) Kaydırma sonrası hâlâ tuvalin sağındaki etiket varsa yazısı DÜŞÜRÜLÜR
 *    (çentik kalır; üst üste/kırpık yazı göstermekten iyidir).
 * Yazı boyları px olarak ancak yerleşmişken bilinir → ölçüm çizimden SONRA.
 */
function fitLabelsInCanvas(ticksEl, caption) {
  if (!ticksEl?.querySelectorAll) return;
  const box = caption?.getBoundingClientRect?.();
  const hasCaption = box && box.height > 0;
  const host = $("viewer")?.getBoundingClientRect?.();
  const hostRight = host && host.width > 0 ? host.right - 1 : 0;
  const shiftPx = hasCaption ? box.width + 6 : 0;
  for (const label of ticksEl.querySelectorAll("b")) {
    const rect = label.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) continue;
    const overlaps = hasCaption && rect.left < box.right && rect.right > box.left
      && rect.top < box.bottom && rect.bottom > box.top;
    if (overlaps) {
      label.style.left = `calc(100% + ${11 + shiftPx}px)`;
      const tick = label.parentElement;
      if (tick?.dataset) tick.dataset.labelShifted = "caption";
    }
    if (hostRight <= 0) continue;
    const after = label.getBoundingClientRect();
    if (after.right <= hostRight) continue;
    // Tuvalde yeri yok: yazı düşer, çizgi kalır (kırpık/üst üste yazı yok).
    const tick = label.parentElement;
    if (tick?.dataset) tick.dataset.labelDropped = "narrow";
    label.remove();
  }
}

export function initStageHud() {
  ensureHudDom();
  setStageHudVisible(false);
}
