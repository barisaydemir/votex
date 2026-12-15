import * as THREE from "three";
import { $, state } from "../app/state.js";
import { depthRangeOf } from "../viewer/coords.js";
import { depthDisplayContext, depthUnitValue, formatDepthUnit } from "../viewer/depthDisplay.js";
import { clusterDepthTicks, depthRailTicks } from "../live/liveDepthScale.js";
import { LIVE_VIEW_ANGLES, activeViewAngle } from "../live/liveViewAngle.js";

/** Çubuk yüksekliği okunamazsa (birim testi/başsız DOM) çizim yüksekliği. */
const NOMINAL_RAIL_PX = 480;

/**
 * Ölçek ETİKETLERİNİN kısaldığı tuval genişliği (yalnız yazı kısalır).
 *
 * Kapsam: bu eşik "şimdi" kutusunu GİZLEMEZ. Kutu kendi sığma sınırından
 * ölçülür (`fitInCanvas`) — gerçek sınır 103 px tuvâldür (kutu sabit konumda:
 * sol 83,5 · sağ 125,4; tuval solu 22,5 → 102 px'te gizli, 103 px'te açık;
 * 0.4.709 sonrası ölçüldü). İki sayıyı birbirine karıştırma: 230 px'te kutu
 * 47 px payla sığar.
 *
 * 230'un gerekçesi de ölçüldü: tam küme etiketi 42,6 px, kısa hâli 17 px ve
 * kaydırılmış (bant yazısı/"şimdi" kutusu engelini geçmiş) etiketin sağ ucu
 * 227,3 px'te bitiyordu; 230'un altında tam etiket tuvale sığmıyor. Kısa yazı
 * 231 px'e kadar etkin, 232 px'te tam yazı geri geliyor (aynı ölçüm).
 */
const LABEL_COMPACT_CANVAS_PX = 230;

/**
 * "ŞİMDİ" kutusunun ray ucuna yakınken içeri kaydırıldığı yüzdeler. Ölçüm değil
 * yerleşim payı: kutu marker hizasında yarısı çubuk dışına taşmasın (kutunun
 * yüksekliği çubuk kısalınca da içeride kalsın).
 */
const NOW_EDGE_TOP_PCT = 6;
const NOW_EDGE_BOTTOM_PCT = 94;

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
/** Alternatif açı ölçümü için ayrı vektör: pusula yönü her karede eziliyor. */
const _viewDir = new THREE.Vector3();
let _lastDeg = -1;
let _builtScale = false;
/**
 * Odak uçuşunun derinlik ölçeği (`liveDepthScale` modeli; null = ölçek yok).
 * Yalnız ÇİZİM burada: bant sınırları ve çentikler seçimden gelir, bu dosya
 * yeniden hesaplamaz. `_focusKey` aynı modeli her karede yeniden basmayı önler.
 */
let _focus = null;
let _focusKey = "";
/** "Şimdi" kutusunun son sığdırma anahtarı (yazı + tuval genişliği). */
let _nowFitKey = "";
/**
 * ALT KÜNYENİN HEDEF HÜCRELERİ: tür sayımı + değerli metal olasılığı.
 *
 * Metinler PANELDEN gelir (`objectSummary.targetKindText` ·
 * `metalSignature.preciousProbability`); HUD saymaz, eşik seçmez — tek karar
 * yerleri liste/kart ile aynıdır. Boş metin "—" yazılır, uydurma sayı yok.
 */
let _footTargetsText = "";
let _footPreciousText = "";
let _footPreciousWhy = "";
/** Kilit rozetinin son modeli — lider çizgi her karede bu modelden çizilir. */
let _lockModel = null;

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
  // Başsız DOM (birim testi/olgu yakalama): düğüm kurulamıyorsa HUD yoktur —
  // çağıran `$("stage-hud")` boş görür ve çizim yapılmaz (çökme yok).
  if (typeof document?.createElement !== "function") return;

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
    <svg class="stage-lock-leader" id="stage-lock-leader" aria-hidden="true" hidden>
      <line id="stage-lock-leader-line" />
      <circle id="stage-lock-leader-dot" r="5" />
    </svg>
    <div class="stage-target-lock" id="stage-target-lock" hidden>
      <span class="stage-target-lock-arrow" id="stage-target-lock-arrow" hidden></span>
      <span class="stage-target-lock-text" id="stage-target-lock-text"></span>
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
      <span class="stage-depth-now" id="stage-depth-now"></span>
    </div>
    <div class="stage-crosshair">
      <span class="stage-crosshair-ring"></span>
    </div>
    <div class="stage-foot" id="stage-foot">
      <span class="stage-foot-cell">
        <b class="stage-foot-label">Radar derinliği</b>
        <span class="stage-foot-value" id="stage-depth-readout">—</span>
      </span>
      <span class="stage-foot-cell">
        <b class="stage-foot-label">Kamera mesafesi</b>
        <span class="stage-foot-value" id="stage-foot-distance">—</span>
      </span>
      <span class="stage-foot-cell">
        <b class="stage-foot-label">Kamera açısı</b>
        <span class="stage-foot-value" id="stage-foot-view">—</span>
      </span>
      <span class="stage-foot-cell wide">
        <b class="stage-foot-label">Hedef</b>
        <span class="stage-foot-value" id="stage-foot-targets">—</span>
      </span>
      <span class="stage-foot-cell">
        <b class="stage-foot-label">Değerli olasılığı</b>
        <span class="stage-foot-value" id="stage-foot-precious">—</span>
      </span>
    </div>
  `;
  host.appendChild(hud);
  // HUD yeniden kurulduysa odak ölçeği de boş DOM'a yeniden basılmalı.
  _focusKey = "";
  _nowFitKey = "";
  buildCompassTape();
}

/**
 * Kamera → bakış hedefi mesafesi (sahne birimi).
 *
 * Ölçüm değil KADRAJ değeridir: birim sözcüğü derinlik kaynağından gelir
 * (çerçeve uzayında "birim", metre ölçümünde "m"); geçerli sayı yoksa "—".
 *
 * ÖLÇEK DERİNLİKLE AYNI (0.4.721): sahne koordinatı ham CSV/birim uzayındaysa
 * (`depthDisplayScale` / küre ölçeği) derinlik hücresi metreye bölünürken
 * mesafe ham kalıyordu — aynı sahnede "derinlik 0,64 m · mesafe 64,2 m" gibi
 * 10 katlık okuma doğuyordu. Mesafe artık derinlikle AYNI çevrimden geçer
 * (`depthUnitValue`), ikinci bir ölçek kuralı yazılmaz.
 */
function cameraDistanceText() {
  const from = state.camera?.position;
  const to = state.controls?.target;
  const values = [from?.x, from?.y, from?.z, to?.x, to?.y, to?.z].map(Number);
  if (!values.every(Number.isFinite)) return "—";
  const distance = Math.hypot(values[0] - values[3], values[1] - values[4], values[2] - values[5]);
  const shown = depthUnitValue(distance, state.surfaceState);
  if (shown === null) return "—";
  return `${shown.toFixed(1)} ${depthDisplayContext(state.surfaceState).unitWord}`;
}

/**
 * ALT KÜNYE HEDEF HÜCRELERİNİ yaz (panel kararı, HUD yalnız basar).
 *
 * @param {{targets?:string, precious?:{text?:string, why?:string, detail?:string}|string|null}|null} model
 *   `targets` = hazır tür sayımı metni (`tünel 1 · metal 2 · oda 0 · mezar 0`);
 *   `precious` = `preciousProbability(...)` sonucu (ya da kısa metni); `detail`
 *   seçilen objenin kısa künyesidir (`preciousObjectText`: "#3 metal ·
 *   yayılım %30") ve HUD'da değerin YANINDA yazılır — hangi obje + hangi oran.
 *   `null` temizler — eski kaydın sayıları yeni sekmede kalmaz.
 */
export function setStageFootTargets(model = null) {
  const targets = model && typeof model.targets === "string" ? model.targets : "";
  const precious = model?.precious;
  const preciousText = typeof precious === "string"
    ? precious
    : (typeof precious?.text === "string" ? precious.text : "");
  const preciousWhy = typeof precious?.why === "string" ? precious.why : "";
  // HANGİ OBJE + ORAN: ayrıntı panelden gelir (numara/oran kuralı panelin
  // kendi numaralandırmasıdır); HUD yalnız yan yana basar, hesaplamaz.
  const preciousDetail = typeof precious?.detail === "string" ? precious.detail.trim() : "";
  const preciousShown = [preciousText, preciousDetail].filter(Boolean).join(" · ");
  _footTargetsText = targets;
  _footPreciousText = preciousShown;
  _footPreciousWhy = preciousWhy;
  const targetsEl = $("stage-foot-targets");
  if (targetsEl) targetsEl.textContent = targets || "—";
  const preciousEl = $("stage-foot-precious");
  if (preciousEl) {
    preciousEl.textContent = preciousShown || "—";
    preciousEl.title = preciousWhy;
  }
}

/** Ekrandaki kamera açısının ön ayar adı; ön ayara oturmuyorsa "serbest". */
function viewAngleText() {
  if (!state.camera) return "—";
  state.camera.getWorldDirection(_viewDir);
  const preset = LIVE_VIEW_ANGLES.find((angle) => angle.id === activeViewAngle(_viewDir));
  return preset ? preset.label : "serbest";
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
  // Başsız/eksik DOM (birim testi): `classList` yoksa görünürlük yazılamaz —
  // çökme yok, HUD yok sayılır.
  if (!hud?.classList?.toggle) return;
  hud.classList.toggle("visible", !!on);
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
  // ALANLARI ZORLA YAZMA: sahnedeki çizim `updateStageHud()`u zaten her karede
  // çağırır; zorla yazmak başka yüzeyden kalan künye metnini (alt künye
  // tür sayımı) tazelik sanıp ezmesin.
}

export function updateStageHud(force = false) {
  // Başsız/eksik DOM: görünürlük sınıfı okunamıyorsa HUD çizilmez (çökme yok).
  if (!$("stage-hud")?.classList?.contains?.("visible") && !force) return;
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
  // ALT KÜNYE ŞERİDİ: etiket hücrede, değer yalnız sayı — `Derinlik:` sözcüğü
  // metne ikinci kez yazılmaz (etiket üstte).
  const readout = $("stage-depth-readout");
  if (readout) {
    readout.textContent = formatDepthUnit(depth, state.surfaceState);
  }
  const distanceEl = $("stage-foot-distance");
  if (distanceEl) distanceEl.textContent = cameraDistanceText();
  const viewEl = $("stage-foot-view");
  if (viewEl) viewEl.textContent = viewAngleText();
  // HEDEF HÜCRELERİ: metin panelden (tür sayımı · değerli metal olasılığı);
  // karar burada VERİLMEZ, yalnız basılır. Değer yoksa "—".
  const targetsEl = $("stage-foot-targets");
  if (targetsEl) targetsEl.textContent = _footTargetsText || "—";
  const preciousEl = $("stage-foot-precious");
  if (preciousEl) {
    preciousEl.textContent = _footPreciousText || "—";
    preciousEl.title = _footPreciousWhy;
  }

  // Ölçek aralığı seçimi de KAPSAR: odak daha derinse çubuk uzar, bant kırpılmaz.
  const range = Math.max(depthRangeOf(state.surfaceState), _focus?.max || 0);
  // "ŞİMDİ" kutusu marker'ın hizasında; ölçek yazılarından ÖNCE konumlanır ki
  // çakışma ölçümü (fitLabelsInCanvas) kutunun GÜNCEL yerini görsün.
  const t = range > 0 ? Math.min(1, Math.max(0, depth / range)) : 0;
  if (range > 0) {
    const marker = $("stage-depth-marker");
    if (marker) marker.style.top = `${t * 100}%`;
    renderDepthNow(depth, t);
  }
  renderDepthFocus(range);
  const ticks = $("stage-depth-ticks");
  const scaleKey = `${range}:${calibrated}`;
  if (ticks && (!_builtScale || ticks.dataset.range !== scaleKey)) {
    rebuildDepthScale(range, calibrated);
    ticks.dataset.range = scaleKey;
  }
  // KİLİT LİDER ÇİZGİSİ: rozet ile SAHNEDEKİ vurgulu gövde arasında her karede
  // güncellenir (kamera dönerken de kopmaz).
  updateLockLeader();
}

/**
 * Ray üzerindeki "şimdi" değeri: marker'ın hizasında kutulu okuma.
 *
 * Değer okumanın TEK kaynağıdır (`updateStageHud`teki `depth`) — kutu kendi
 * derinliğini hesaplamaz. Kutu `t` yüzdesinde durur; çubuğun ucuna yaklaşınca
 * (NOW_EDGE_*) yarısı dışarı taşmasın diye rayın İÇİNE kaydırılır; dikey konum
 * yine `t`den gelir, uydurma ara değer yok.
 */
function renderDepthNow(depth, t) {
  const now = $("stage-depth-now");
  if (!now) return;
  const text = formatDepthUnit(depth, state.surfaceState);
  const pctTop = t * 100;
  const edge = pctTop < NOW_EDGE_TOP_PCT ? "top" : pctTop > NOW_EDGE_BOTTOM_PCT ? "bottom" : "";
  const changed = now.textContent !== text || now.dataset.edge !== edge;
  if (changed) {
    now.textContent = text;
    now.dataset.edge = edge;
  }
  now.style.top = edge === "top" ? "0%" : edge === "bottom" ? "100%" : `${pctTop}%`;
  now.style.transform = edge === "top" ? "none" : edge === "bottom" ? "translateY(-100%)" : "translateY(-50%)";
  // Kutu ÖLÇÜLÜR, varsayılmaz: yazı ya da tuval genişliği değişince yeniden
  // sığdırılır — dar tuvalde gizlenen kutu, tuval genişleyince geri gelir.
  const fitKey = `${text}:${Number($("viewer")?.clientWidth) || 0}`;
  if (fitKey === _nowFitKey) return;
  _nowFitKey = fitKey;
  now.style.display = "";
  now.dataset.hiddenReason = "";
  fitInCanvas(now);
}

/**
 * Yazı tuvalin sağına taşıyorsa gizlenir — ÖLÇÜMLE; sebep `dataset`te kalır.
 * İki yerde aynı kural: ray üzerindeki "şimdi" kutusu ve kısa form açıklaması.
 */
function fitInCanvas(el) {
  const host = $("viewer")?.getBoundingClientRect?.();
  if (!host || !(host.width > 0)) return;
  const rect = el.getBoundingClientRect?.();
  if (!rect || !(rect.width > 0)) return;
  if (rect.right <= host.right - 1) return;
  el.style.display = "none";
  el.dataset.hiddenReason = "narrow";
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
  const compact = viewerWidth > 0 && viewerWidth < LABEL_COMPACT_CANVAS_PX;
  // Anahtarda "şimdi"nin `t`si YOK: odak varken kutu derinliği
  // `_focus.mid = (min+max)/2` ve `range` zaten anahtarda — `t` bunların
  // fonksiyonu, ayrı terim olarak ölüydü (0.4.708).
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
  fitLabelsInCanvas(ticksEl, caption, $("stage-depth-now"));
  // Kısa form yalnız dar tuvalde görünür; anlamı TEK satırda bir kez yazılır.
  // Açıklama, kısa yazı GERÇEKTEN ekranda kaldıysa basılır (hepsi düştüyse anlamsız).
  if (legend) {
    const hasLabel = !ticksEl?.querySelector || !!ticksEl.querySelector("b");
    const needed = compact && hasLabel && clusters.some((cluster) => cluster.count > 1);
    legend.textContent = needed ? COMPACT_LEGEND_TEXT : "";
    legend.style.display = needed ? "" : "none";
    legend.dataset.hiddenReason = "";
    if (needed) fitInCanvas(legend);
  }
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
 *    (ölçüldü: 3 kayıtta 1 etiket çakışıyordu). Ray üzerindeki "şimdi" kutusu da
 *    aynı sütunda durur. ÇAKIŞAN etiket SİLİNMEZ (künyeyi kaybederdi): engelin
 *    SAĞINA kaydırılır — dikey konum, yani gövdenin derinliği değişmez.
 * 2) Kaydırma sonrası hâlâ tuvalin sağındaki etiket varsa yazısı DÜŞÜRÜLÜR
 *    (çentik kalır; üst üste/kırpık yazı göstermekten iyidir).
 * Yazı boyları px olarak ancak yerleşmişken bilinir → ölçüm çizimden SONRA.
 */
function fitLabelsInCanvas(ticksEl, caption, now) {
  if (!ticksEl?.querySelectorAll) return;
  const host = $("viewer")?.getBoundingClientRect?.();
  const hostRight = host && host.width > 0 ? host.right - 1 : 0;
  // Engeller ÖLÇÜLÜR, varsayılmaz: bant yazısı ve ray üzerindeki "şimdi" kutusu.
  const obstacles = [
    ["caption", caption?.getBoundingClientRect?.()],
    ["now", now?.getBoundingClientRect?.()],
  ].filter(([, rect]) => rect && rect.width > 0 && rect.height > 0);
  for (const label of ticksEl.querySelectorAll("b")) {
    const rect = label.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) continue;
    // Kayma miktarı engelin SAĞ KENARINDAN ölçülür (sabit genişlik varsayımı
    // yok); birden çok engel çakışıyorsa en sağdakinin ardına geçilir. Dikey
    // konum, yani gövdenin derinliği değişmez.
    let shiftPx = 0;
    let shiftedBy = "";
    for (const [reason, obstacle] of obstacles) {
      const overlaps = rect.left < obstacle.right && rect.right > obstacle.left
        && rect.top < obstacle.bottom && rect.bottom > obstacle.top;
      if (!overlaps) continue;
      const px = Math.max(0, obstacle.right - rect.left + 6);
      if (px <= shiftPx) continue;
      shiftPx = px;
      shiftedBy = reason;
    }
    if (shiftPx > 0) {
      label.style.left = `calc(100% + ${Math.round(11 + shiftPx)}px)`;
      const tick = label.parentElement;
      if (tick?.dataset) tick.dataset.labelShifted = shiftedBy;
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

/**
 * SAĞ ÜST ROZETİ: obje kilidi + cihaza göre yön oku ve yazısı.
 *
 * Model PANELDEN gelir (`livePanel` → `targetGuidance.targetLockBadge`); HUD
 * yön sözcüğünü/sebebi HESAPLAMAZ, yalnız basar. `deg` ölçülmüşse ok döner
 * (`0` = önde, saat yönü = sağ); ölçülmemişse ok çizilmez (`hidden`) ve yazı
 * sebebi söyler. Rozet görünürlüğü modelin `visible`idir; `null` model rozeti
 * gizler ve eski yazıyı siler (bayat rozet yeni sahneye yapışmaz).
 *
 * @param {{visible:boolean, deg:number|null, locked?:boolean, text?:string}|null} model
 * @returns {Object|null} yazılan model
 */
export function setStageTargetLock(model = null) {
  ensureHudDom();
  const host = $("stage-target-lock");
  if (!host) return null;
  const visible = model?.visible === true && typeof model.text === "string" && model.text !== "";
  host.hidden = !visible;
  const text = $("stage-target-lock-text");
  if (text) text.textContent = visible ? model.text : "";
  const arrow = $("stage-target-lock-arrow");
  // `Number(null) === 0` TUZAĞI: okunmamış açı "0°" sayılıp ok yukarı dönmesin.
  const rawDeg = visible ? model.deg : null;
  const measured = rawDeg !== null && rawDeg !== undefined && rawDeg !== "";
  const deg = measured && Number.isFinite(Number(rawDeg)) ? Number(rawDeg) : null;
  if (arrow) {
    arrow.hidden = deg === null;
    if (deg !== null) arrow.style.transform = `rotate(${deg}deg)`;
  }
  // Kilit durumu CSS'e: kilitli rozet camgöbeği, kilitsiz yeşil kalır.
  if (host.dataset) host.dataset.locked = visible && model.locked === true ? "1" : "";
  _lockModel = visible ? model : null;
  updateLockLeader(true);
  return model;
}

/** Sahnedeki VURGULU (seçili/kilitli) gövdenin dünya konumu — yoksa `null`. */
function highlightedBodyPosition() {
  const scene = state.scene;
  if (!scene || typeof scene.traverse !== "function") return null;
  let found = null;
  scene.traverse((obj) => {
    if (found) return;
    if (obj?.isMesh !== true || obj.visible === false) return;
    if (obj.userData?.highlighted !== true || !obj.userData?.structure) return;
    found = obj.getWorldPosition(new THREE.Vector3());
  });
  return found;
}

/**
 * KİLİT ROZETİ ↔ KİLİTLİ HEDEF BAĞI (lider çizgi + nokta).
 *
 * "12,7 m"nin hangi işarete ait olduğu ancak rozet hedefe bağlıyken okunur.
 * Hedef, sahnenin kendi vurgu bayrağından okunur (`userData.highlighted`) —
 * ikinci bir seçim kuralı yazılmaz. Hedef görünmüyorsa/ekran dışıysa çizgi
 * saklanır (uydurma bağ yok).
 *
 * @param {boolean} [force]
 */
export function updateLockLeader(force = false) {
  const svg = $("stage-lock-leader");
  if (!svg) return;
  // SVGElement'te `hidden` IDL özelliği YOK: `svg.hidden = false` yalnız expando
  // yazar, `hidden` özniteliğini kaldırmaz → CSS `[hidden]` çizgiyi hep gizler.
  // Görünürlük öznitelik API'siyle yönetilir (gerçek tarayıcıda ölçülen hata).
  // Kısmi DOM (birim testi ikamesi) öznitelik API'si sunmayabilir; orada eski
  // `hidden` özelliğine düş — gerçek SVGElement'te öznitelik yolu kullanılır.
  const attrApi = typeof svg.hasAttribute === "function" && typeof svg.removeAttribute === "function";
  const isHidden = () => (attrApi ? svg.hasAttribute("hidden") : svg.hidden === true);
  const hideLeader = () => {
    if (isHidden()) return;
    if (attrApi) svg.setAttribute("hidden", "");
    else svg.hidden = true;
  };
  const showLeader = () => {
    if (!isHidden()) return;
    if (attrApi) svg.removeAttribute("hidden");
    else svg.hidden = false;
  };
  const host = $("stage-target-lock");
  const viewer = $("viewer");
  const camera = state.camera;
  const locked = _lockModel?.locked === true && host && !host.hidden;
  if (!locked || !viewer || !camera) {
    hideLeader();
    return;
  }
  const world = highlightedBodyPosition();
  if (!world) {
    hideLeader();
    return;
  }
  const ndc = world.clone().project(camera);
  const w = Number(viewer.clientWidth) || 0;
  const h = Number(viewer.clientHeight) || 0;
  if (!(w > 0) || !(h > 0) || ndc.z < -1 || ndc.z > 1) {
    hideLeader();
    return;
  }
  const tx = (ndc.x * 0.5 + 0.5) * w;
  const ty = (-ndc.y * 0.5 + 0.5) * h;
  if (tx < 0 || tx > w || ty < 0 || ty > h) {
    hideLeader();
    return;
  }
  const badge = host.getBoundingClientRect?.();
  const box = viewer.getBoundingClientRect?.();
  if (!badge || !box) return;
  const sx = badge.left - box.left;
  const sy = badge.top - box.top + badge.height / 2;
  // Rozetin üstüne binmiş kısa çizgi bilgi taşımaz — gizle.
  if (Math.hypot(tx - sx, ty - sy) < 18) {
    hideLeader();
    return;
  }
  const line = $("stage-lock-leader-line");
  const dot = $("stage-lock-leader-dot");
  if (line) {
    line.setAttribute("x1", String(Math.round(sx)));
    line.setAttribute("y1", String(Math.round(sy)));
    line.setAttribute("x2", String(Math.round(tx)));
    line.setAttribute("y2", String(Math.round(ty)));
  }
  if (dot) {
    dot.setAttribute("cx", String(Math.round(tx)));
    dot.setAttribute("cy", String(Math.round(ty)));
  }
  const key = `${Math.round(sx)},${Math.round(sy)},${Math.round(tx)},${Math.round(ty)},${w}x${h}`;
  if (force || svg.dataset.key !== key) {
    svg.dataset.key = key;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    showLeader();
  }
}
