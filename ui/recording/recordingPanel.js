/**
 * recordingPanel.js — KAYIT ANALİZİ sekmesi (masaüstü).
 *
 * Tek çekim · tek analiz: operatör bir kayıt seçer, analiz BİR kez koşar ve
 * tespitler "çiz / aday / ele" hükümlerine bölünür. Hüküm kuralı
 * `recordingVerdict.js`te; panel kendi eşiğini/kuralını YAZMAZ, yalnız basar.
 *
 * Sekme neden ayrı: kayıt oynatma CANLI 3D'de zaten var; burada fark, analizin
 * TEK koşuda bitmesi ve sonucun kanıt tablosu olarak elenmesidir.
 */

import { $, state } from "../app/state.js";
// YERLEŞİM BÜTÇESİ: tablo sütun yüzdeleri tek kaynaktan (dar panelde taşma yok).
import { RECORDING_COLUMN_WIDTHS } from "../app/screenLayout.js";
// ÜÇ EKRANIN ORTAK GÖSTERGE ŞERİDİ: aynı beş yuva, aynı durum sözlüğü.
import { paintIndicators } from "../app/screenIndicators.js";
import { clearAnalysisSurface, registerAnalysisSurface } from "../app/analysisContract.js";
// "Sığdır" onay/gerekçe cümlesi TEK kaynak (üç ekran aynı dili konuşur).
import { fitStatusText } from "../app/screenActionText.js";
import {
  readUiMemory,
  rememberRecordingApprovals,
  rememberRecordingAutoFrame,
  rememberRecordingFrame,
  rememberRecordingSurface,
} from "../app/uiMemory.js";
// 3B sahne ORTAK: kayıt analizi kendi tuvalini kurmaz, aynı görüntüleyiciyi
// kullanır (yüzey/gövdeler CANLI 3D'nin gördüğü sahnededir).
import { ensureViewer } from "../viewer/scene.js";
import { classifyObjectShape } from "../hybrid/objectShape.js";
import { nominalHeightFor } from "../hybrid/structureMeshes.js";
import {
  isTauriRuntime,
  loadRecordingAnalysis,
  loadSessionRecording,
  loadSessionRecordingChain,
  pickSessionRecording,
  saveFileDialog,
  saveRecordingAnalysis,
  sessionRecordingLibrary,
} from "../api/tauri.js";
import { formatRecordBytes, recordRecentNote } from "../device/sessionRecord.js";
import {
  decodeRecordingText,
  headingReferenceLine,
  integrityLine,
  needsRecordingRows,
} from "./recordingEvidence.js";
import { recentRecordingGroups, recentRowFlag } from "./recordingRecent.js";
// KATEGORİ: türe göre grupla, adaylar en üstte (kural tek yerde).
import { groupRecordingRows } from "./recordingGroups.js";
import {
  analyzeRecording,
  recordingAnalysisNote,
  recordingPassNote,
} from "./recordingAnalysis.js";
// PAYLAŞILAN KAYIT DESTESİ: ad/kare yazımı tek modülden (üç ekran aynı).
import { syncRecordingDeck } from "./recordingDeck.js";
import { depthUnitNote, formatInteriorDepthText, targetKindText } from "../hybrid/objectSummary.js";
import { preciousObjectText, preciousProbability } from "../hybrid/metalSignature.js";
import {
  HEIGHT_NOTE,
  STRONGEST_LABEL,
  VERDICT_LABELS,
  VERDICT_NOTE,
  drawnDetectionsOf,
  recordingRowCardLabel,
  verdictText,
} from "./recordingVerdict.js";
import {
  CAPTURE_ORIGIN_NOTE,
  CAPTURE_OUTSIDE_LABEL,
  CAPTURE_OUTSIDE_NOTE,
  CAPTURE_REFERENCE_NOTE,
  capturePointNormalised,
  captureRangeCellParts,
  recordingFrameFromValues,
  recordingTrackOf,
} from "./recordingRange.js";
import {
  clearRecordingHighlight,
  clearRecordingHover,
  clearRecordingStructures,
  recordingStructuresGroup,
  drawRecordingDepthScale,
  drawRecordingDevice,
  drawRecordingStructures,
  drawRecordingSurface,
  highlightRecordingStructure,
  hoverRecordingStructure,
  revealSpec,
  setRecordingSurfaceVisible,
  recordingDepthRangeText,
  paintRecordingPlan,
  pauseRecordingDevice,
  planBoundsOf,
  recordingFramePlan,
  planPointAt,
  playRecordingDevice,
  recordingDeviceState,
  recordingDrawText,
  resetRecordingDevice,
  seekRecordingDevice,
  setRecordingDeviceSpeed,
  stepRecordingDevice,
  stepRecordingDeviceFrame,
} from "./recordingScene.js";
import {
  TRANSPORT_NOTE,
  TRANSPORT_STEP_S,
  fileSafeName,
  normaliseRecordingName,
  recordingFrameSeconds,
  recordingFps,
  recordingLabel,
  sessionPlaybackInfo,
  transportClockText,
  transportFraction,
  transportSeekM,
} from "./sessionPlayback.js";
import { recordingCsv } from "./recordingCsv.js";
import {
  approvalKey,
  approvalLabel,
  approvalsOf,
  approvedRowIndices,
  isApprovable,
  pruneApprovals,
  recordingApprovalId,
  visibleApprovedCount,
} from "./recordingApproval.js";
import { composeFrameImage, frameCaptionLines } from "./recordingFrame.js";
// 3B odak: kamerayı seçilen tespitin ölçülen konumuna uçurur (tek animasyon
// eğrisi `viewer/labels`te — panel kendi kamera tween'ini yazmaz).
import { flyCameraPose, flyCameraTo, flyCameraToPose } from "../viewer/labels.js";
// 3B sol üst saat: ÇEKİM zamanı — kayıt aralığı oynatma konumuna ölçeklenir.
import { resetStageClock, setStageClockProgress, setStageClockRecording } from "../ui/stageClock.js";
import { recordingTimes } from "./recordingClock.js";
// 3B kare: yakalama TEK kaynaktan (`ui/reportExport.captureSceneImage`) —
// ikinci bir tuval yakalama yolu yazılmaz.
import { captureSceneImage } from "../ui/reportExport.js";
// MODÜL STANDARDI: HUD (pusula + derinlik cetveli + "şimdi" kutusu) ve odak
// derinlik ölçeği CANLI 3B ile AYNI zincirden — panel kendi modelini kurmaz.
import { hideStageDepthFocus, showStageDepthFocus } from "../ui/stageDepthFocus.js";
import { setStageFootTargets } from "../ui/stageHud.js";
// 3B tıklama/hover: CANLI 3B'nin gövde seçicisi burada da kullanılır (tek ışın,
// tek sürükleme payı, tek imleç/çip hattı). Panel kendi pointer dinleyicisini
// YAZMAZ; kimlik kuralı `recordingBodyPick`te kalır.
import { bindLiveBodyPick, releaseLiveBodyPickHover } from "../live/liveBodyPick.js";
import { recordingDetectionIndex } from "./recordingBodyPick.js";

let _bound = false;

const esc = (value) => String(value ?? "").replace(
  /[&<>"']/g,
  (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]),
);

const fmt = (value, digits = 2) => (
  Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "—"
);

function base64Of(bytes) {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/**
 * Satırın YÜKSEKLİK hücresi.
 *
 * Ölçülen yükseklik varsa o yazılır; kayıt tespitleri yükseklik taşımadığı
 * için gövde yüksekliği `structureMeshes.nominalHeightFor`dan gelir — 3B
 * gövdenin kullandığı AYNI fonksiyon (ikinci bir yükseklik kuralı yok).
 * Sınır `HEIGHT_NOTE` ile söylenir: değer ölçüm değil gösterimdir.
 */
function heightOf(row) {
  if (row.heightMeasured && Number.isFinite(Number(row.heightM))) {
    return { text: fmt(row.heightM), title: "ölçülen yükseklik" };
  }
  const w = Number(row.widthM);
  const l = Number(row.lengthM);
  if (!(w > 0) || !(l > 0)) {
    return { text: "—", title: "ölçü okunamadı — yükseklik türetilmedi" };
  }
  const shape = classifyObjectShape({ type: row.type, widthM: w, lengthM: l });
  const { heightM } = nominalHeightFor(shape.shape, { widthM: w, lengthM: l });
  return { text: fmt(heightM), title: `${shape.label} · ${HEIGHT_NOTE}` };
}

function rowHtml(row, index, {
  referenceRow = null, passAtM = null, approval = "", selected = false,
} = {}) {
  const band = row.band ? `${fmt(row.band.longM)}×${fmt(row.band.shortM)}` : "";
  // İZ: tablo hücresi tek sayı DEĞİL, objenin kendi hücre aralığı (bandı).
  // Biçim TEK kaynaktan (`objectSummary.formatInteriorDepthText`); yoksa
  // eski kural: ölçülmüş tek derinlik, ölçüm yoksa tire.
  const interior = formatInteriorDepthText(row, { label: false });
  const depth = interior || (row.depthKnown ? fmt(row.depth) : "—");
  const height = heightOf(row);
  // EN × BOY × Y TEK hücrede: üç ayrı sütun dar panelde tabloyu 10 sütuna
  // çıkarıp okunmaz yapıyordu. Yüksekliğin GÖSTERİM sınırı hücre `title`ında
  // (`heightOf` → `HEIGHT_NOTE`) ve not satırında aynen durur.
  // BOŞLUKLU ×: dar sütunda kırılma RAKAMLARIN ARASINDA olur, sayının
  // ortasında değil ("13,68×1" + "3,68" olmaz).
  const size = `${fmt(row.widthM)} × ${fmt(row.lengthM)} × ${height.text}`;
  const sizeTitle = `en × boy × yükseklik · ${height.title}`;
  // Çekim noktasına uzaklık + yön (hüküm ne olursa olsun yazılır; yoksa tire).
  // Nokta alanın dışındaysa işaret satırda durur: "28 birim" tek başına
  // şaşırtıcı, sebebi bu etiket.
  const outside = row.originOutside
    ? ` <em class="recording-capture-outside">${esc(CAPTURE_OUTSIDE_LABEL)}</em>`
    : "";
  // Hücrede mesafe ve yön AYRI parçalar: dar ekranda yalnız aralarında satır
  // kırılır; "veri çerçevesi" kuyruğu burada TEKRAR ETMEZ (notta yazar, tam
  // metin `title`da durur).
  const cell = captureRangeCellParts(row.rangeText);
  const capture = cell.distance
    ? `<span class="recording-range">${esc(cell.distance)}</span>`
      + (cell.bearing ? ` · <span class="recording-bearing">${esc(cell.bearing)}</span>` : "")
      + outside
    : (row.originOutside ? esc(CAPTURE_OUTSIDE_LABEL) : "—");
  // Satır tıklaması referans seçer; seçili satır işaretlenir (ikinci kural yok).
  // EN GÜÇLÜ ADAY satırı `★` ve amber zeminle işaretlenir; seçim
  // `recordingVerdict`ten gelir — panel kendi seçimini yapmaz.
  const strongest = row.strongest === true;
  const classes = [
    referenceRow === index ? "is-reference" : "",
    strongest ? "is-strongest" : "",
    // SEÇİM ayrı sınıftır: referans (ölçü noktası) ve en güçlü aday ile
    // karışmasın — üçü ayrı soruların yanıtıdır.
    selected ? "is-selected" : "",
  ].filter(Boolean);
  const rowClass = classes.length ? ` class="${classes.join(" ")}"` : "";
  const star = strongest
    ? `<span class="recording-strongest" title="${esc(STRONGEST_LABEL)}">★ </span>`
    : "";
  // GEÇİŞ ANI: izin bu yapıya en yakın geçtiği gösterim mesafesi (yoksa düğme yok).
  const pass = Number.isFinite(Number(passAtM))
    ? ` <button type="button" class="recording-pass-btn" data-at="${Number(passAtM)}"`
      + ` title="İzi bu yapının yanından geçtiği ana sar" aria-label="Tarama ${index + 1} geçiş anı">⏱</button>`
    : "";
  // ⌖ REFERANS: uzaklık/yön bu noktaya göre yazılır. Satır tıklamasından AYRI
  // düğme — satır seçimi yalnız İŞARETLER (kamera oynamaz, ölçüm değişmez);
  // referans seçimi analizi bilerek yeniden koşturur.
  const referencePick = ` <button type="button" class="recording-reference-btn" data-index="${index}"`
    + ` title="bu tespiti referans yap — uzaklık/yön buna göre yazılır"`
    + ` aria-label="Tarama ${index + 1} referans seç">⌖</button>`;
  // OPERATÖR ONAYI: yalnız aday satırında; onay hükmü DEĞİŞTİRMEZ, kökeni yazılır.
  const approved = approval !== "" && _approved.has(approval);
  const approve = isApprovable(row)
    ? ` <button type="button" class="recording-approve-btn${approved ? " is-approved" : ""}"`
      + ` data-index="${index}" aria-pressed="${approved ? "true" : "false"}"`
      + ` title="${esc(approvalLabel(row))}">${approved ? "✓ onaylı" : "✓ onayla"}</button>`
    : "";
  const provenance = approved
    ? `<div class="recording-approval" title="${esc(approvalLabel(row))}">${esc(approvalLabel(row))}</div>`
    : "";
  return `<tr data-index="${index}" data-verdict="${esc(row.verdict)}"${strongest ? ' data-strongest="1"' : ""}${rowClass}`
    + ` data-selected="${selected ? "1" : "0"}">`
    // `#` HÜCRESİ İKİ SATIR: numara kendi satırında, üç düğme (◎ ⏱ ⌖) tek
    // `nowrap` satırda. Eskiden her düğme ayrı satıra düşüyordu; tek satıra
    // zorlayınca içerik 41 px'lik sütundan taşıyordu (ölçüldü).
    + `<td><span class="recording-index">${index + 1}</span>`
      + `<span class="recording-row-actions"><button type="button" class="recording-focus-btn" data-index="${index}"`
      + ` title="3B'de odakla" aria-label="Tarama ${index + 1} 3B odak">◎</button>${pass}${referencePick}</span></td>`
    + `<td>${esc(row.type)}</td>`
    + `<td><strong title="${esc(row.reason || "")}">${star}${esc(VERDICT_LABELS[row.verdict] || row.verdict)}</strong>${approve}${provenance}</td>`
    + `<td${band ? ` title="tekrar bandı ${esc(band)}"` : ""}>${row.repeatCount}</td>`
    + `<td><span class="recording-tier" title="${esc(row.tier || "—")}">${esc(row.tier || "—")}</span></td>`
    + `<td class="recording-size" title="${esc(sizeTitle)}">${size}</td>`
    + `<td class="recording-depth">${depth}</td>`
    + `<td class="recording-capture"${row.rangeText ? ` title="${esc(row.rangeText)}"` : ""}>${capture}</td>`
    + "</tr>";
}

function renderStatus(text) {
  const el = $("recording-status");
  if (el) el.textContent = text;
  // STANDART GÖSTERGE ŞERİDİ — CANLI 3D/RADAR ile AYNI beş yuva. Değerler
  // panelin mevcut tek kaynaklarından okunur; ikinci bir hüküm yazılmaz.
  const host = $("recording-indicators");
  if (!host) return;
  const detections = _lastResult?.analysis?.detections?.length || 0;
  paintIndicators(host, {
    source: {
      state: _lastFile ? "ok" : "idle",
      text: _lastFile ? "dosya" : "yok",
      title: _lastFile?.path || _lastFile?.fileName || "kayıt seçilmedi",
    },
    record: {
      state: _lastFile ? "ok" : "idle",
      text: _lastFile ? `${Math.round((Number(_lastFile.bytes) || 0) / 1024)} KB` : "yok",
      title: _lastFile?.fileName || "okunmuş kayıt yok",
    },
    replay: {
      state: _lastTrack.length > 0 ? "ok" : "idle",
      text: _lastTrack.length > 0 ? "hazır" : "yok",
      title: _lastTrack.length > 0 ? "3B sensör izi çizildi" : "sensör izi yok",
    },
    analysis: {
      state: _lastResult ? (_lastResult.ok === false ? "error" : "ok") : "idle",
      text: _lastResult ? (_lastResult.ok === false ? "hata" : "tamam") : "bekle",
      title: text || "analiz çalışmadı",
    },
    findings: {
      state: detections > 0 ? "ok" : "idle",
      text: detections > 0 ? `${detections} tespit` : "yok",
      title: _statusTail || "analiz çalışınca listelenir",
    },
  });
}

/**
 * NESNE OLUŞUM NEDENLERİ listesi.
 *
 * Tablo 8 sütunda kalır (dar panel); gerekçe ayrı, açılır listede ve satırın
 * hüküm hücresinin `title`ında durur. Liste boşsa düğme kapalıdır.
 */
function renderReasons(rows = []) {
  const list = $("recording-reasons");
  const toggle = $("recording-reasons-toggle");
  const items = (Array.isArray(rows) ? rows : []).filter((row) => row && row.reason);
  if (list) {
    list.innerHTML = items.length === 0
      ? ""
      : `<ul class="recording-reasons-list">${items.map((row) => (
        `<li>${row.strongest === true
          ? `<span class="recording-strongest" title="${esc(STRONGEST_LABEL)}">★ </span>`
          : ""}<strong>#${row.index + 1} ${esc(row.type)}</strong> · `
        + `${esc(VERDICT_LABELS[row.verdict] || row.verdict)} — ${esc(row.reason)}</li>`
      )).join("")}</ul>`;
    if (items.length === 0) list.setAttribute("hidden", "");
  }
  if (toggle) {
    toggle.disabled = items.length === 0;
    toggle.textContent = `Nedenler · ${items.length}`;
    if (items.length === 0) toggle.setAttribute("aria-expanded", "false");
  }
}

/**
 * Taşıma (oynat/durdur/sar) kontrollerini sahnenin GERÇEK durumuna getirir.
 *
 * Saat metni "gösterim" der: kayıt zaman damgası taşımadığı için süre iz
 * uzunluğu / gösterim hızıdır (`TRANSPORT_NOTE`) — ölçüm gibi sunulmaz.
 */
/**
 * KAYIT ANALİZİ kare modeli — TEK modülden türetilir, ikinci kural yok.
 *
 * Kayıt karesi = bir ölçüm satırıdır. Kare ADIMI yalnız kayıt FPS'i
 * ÖLÇÜLMÜŞSE vardır (`startedAt`/`stoppedAt` künyesi); eski `.bin` kayıtlarında
 * adım devre dışıdır ve künye "kare —" der — sayı uydurulmaz.
 *
 * @param {object} [state] — `recordingDeviceState()`
 * @returns {{seconds:number|null, count:number, index:number}}
 */
function recordingFrameModel(state = recordingDeviceState()) {
  // SATIR = ham kayıt satırı (konum noktası sayısı DEĞİL: gerçek kayıtlarda
  // konum kapısı reddedince 0 olur ve kare modeli görünmezdi).
  const rows = Math.max(
    Number(_lastResult?.points) || 0,
    Number(_lastResult?.radarPoints) || 0,
  );
  const recordFps = rows > 0
    ? recordingFps({
      rows,
      startedAt: _lastFile?.startedAt ?? null,
      stoppedAt: _lastFile?.stoppedAt ?? null,
      fileName: _lastFile?.fileName || "",
    }).fps
    : null;
  const seconds = recordingFrameSeconds(recordFps);
  const count = seconds === null ? 0 : Number(state?.frameCount) || 0;
  return {
    seconds,
    count,
    index: count > 0 ? Math.max(0, Number(state?.frameIndex) || 0) : 0,
  };
}

/**
 * Kare düğmeleri: adım YOKSA kapalı ve sebep `title`da (uydurma adım yok).
 */
function syncFrameButtons(ready, frame) {
  for (const [id, direction] of [
    ["recording-transport-prev-frame", -1],
    ["recording-transport-next-frame", 1],
  ]) {
    const btn = $(id);
    if (!btn) continue;
    const hasFrames = frame.seconds !== null && frame.count > 1;
    btn.disabled = !ready || !hasFrames;
    btn.title = hasFrames
      ? "Bir iz noktası " + (direction < 0 ? "geri" : "ileri")
        + " · " + frame.count + " kare · "
        + (frame.seconds * 1000).toFixed(0) + " ms kayıt"
      : "Kare adımı yok — kayıt künyesi (başlangıç/bitiş) yazılmamış ya da iz tek nokta";
  }
}

function syncTransport(state = recordingDeviceState()) {
  const ready = !!state?.ready;
  const clock = $("recording-transport-clock");
  const seek = $("recording-transport-seek");
  const play = $("recording-transport-play");
  for (const id of [
    "recording-transport-back",
    "recording-transport-stop",
    "recording-transport-forward",
  ]) {
    const btn = $(id);
    if (btn) btn.disabled = !ready;
  }
  if (play) {
    play.disabled = !ready;
    play.textContent = state?.playing ? "⏸ Duraklat" : "▶ Oynat";
    play.setAttribute("aria-pressed", state?.playing ? "true" : "false");
  }
  if (seek) {
    seek.disabled = !ready;
    if (ready) {
      seek.value = String(Math.round(transportFraction(state.travelledM, state.totalM) * 1000));
    }
  }
  if (clock) {
    clock.textContent = ready
      ? `gösterim ${transportClockText(state)}`
      : "gösterim 0:00,0 / 0:00,0";
    clock.title = TRANSPORT_NOTE;
  }
  // REVEAL İLERLEMESİ: kaç yapının yanından geçildi / kaç yapı var.
  const reveal = $("recording-reveal");
  if (reveal) {
    reveal.textContent = ready
      ? `geçilen ${Number(state?.revealed) || 0}/${Number(state?.structures) || 0} yapı`
      : "geçilen —";
    reveal.title = "Cihaz probu yanından geçtikçe yapı tam okunur (soluk → tam); hiçbir yapı gizlenmez.";
  }
  // KARE MODELİ: kayıt FPS'i (satır ÷ süre) varsa kare adımı da vardır;
  // yoksa düğmeler kapalı ve künye "kare —" der.
  const frame = recordingFrameModel(state);
  syncFrameButtons(ready, frame);
  // OYNATMA KÜNYESİ: ad · kayıt FPS (ÖLÇÜLEN, künye yoksa —) · oynatma FPS
  // (GÖSTERİM) · kare i/N · hücre boyu + nokta. Sayılar tek modülden
  // (`sessionPlaybackInfo`); kare sayısı YALNIZ ölçülmüş künyeyle yazılır.
  const infoEl = $("recording-transport-info");
  if (infoEl) {
    if (!_lastFile && !_lastResult) {
      infoEl.textContent = "";
      infoEl.removeAttribute("title");
    } else {
      const built = _lastResult?.built || null;
      const pointCount = Number(built?.stats?.points ?? _lastResult?.points) || 0;
      const playbackInfo = sessionPlaybackInfo({
        name: _recordingName,
        fileName: _lastFile?.fileName || "",
        rows: pointCount,
        startedAt: _lastFile?.startedAt ?? null,
        stoppedAt: _lastFile?.stoppedAt ?? null,
        speed: state?.speedScale ?? 1,
        frameIndex: frame.index,
        frameCount: frame.count,
        cellWidthM: built?.stats?.cellWidthM ?? null,
        cellLengthM: built?.stats?.cellLengthM ?? null,
        frame: _lastResult?.operatorFrame || _lastResult?.analysis?.frame || null,
        gridRes: built?.gridRes ?? null,
        points: pointCount,
      });
      infoEl.textContent = playbackInfo.text;
      infoEl.title = playbackInfo.text;
    }
  }
  const speed = $("recording-transport-speed");
  if (speed) {
    speed.disabled = !ready;
    if (ready) speed.value = String(state.speedScale ?? 1);
  }
  // 3B saat: ilerleme EKSENİ sahnenin seçtiğidir (konum izi yoksa satır sırası,
  // varsa mesafe oranı); panel ikinci bir eksen hesabı yazmaz. Eksen yoksa
  // mesafe oranına düşer (eski davranış).
  const progress = typeof state?.progress === "number" && Number.isFinite(state.progress)
    ? state.progress
    : transportFraction(state?.travelledM, state?.totalM);
  setStageClockProgress(ready ? progress : 0);
}

/** Süzgeçten geçen hüküm satırları ("tümü" → hepsi). */
function verdictRowsOf(result) {
  const rows = Array.isArray(result?.verdict?.rows) ? result.verdict.rows : [];
  return _verdictFilter === "all" ? rows : rows.filter((row) => row.verdict === _verdictFilter);
}

/** Hüküm süzgeci çipleri — sayaçlar `verdict.counts`ten, etiket `VERDICT_LABELS`ten. */
function paintVerdictFilters(counts = null) {
  const el = $("recording-verdict-filters");
  const exportBtn = $("recording-export-csv");
  const total = Number(counts?.total) || 0;
  if (el) {
    if (total === 0) {
      el.innerHTML = "";
      el.hidden = true;
    } else {
      el.hidden = false;
      const chips = [
        ["all", "tümü", total],
        ["draw", VERDICT_LABELS.draw, Number(counts.draw) || 0],
        ["candidate", VERDICT_LABELS.candidate, Number(counts.candidate) || 0],
        ["drop", VERDICT_LABELS.drop, Number(counts.drop) || 0],
      ];
      el.innerHTML = chips.map(([key, label, count]) => (
        `<button type="button" class="recording-filter${_verdictFilter === key ? " is-active" : ""}" `
        + `data-filter="${key}" aria-pressed="${_verdictFilter === key ? "true" : "false"}">`
        + `${label} · ${count}</button>`
      )).join("");
    }
  }
  if (exportBtn && total === 0) exportBtn.disabled = true;
}

/**
 * Tabloyu + gerekçe listesini ELDEKİ sonuçtan basar (analiz KOŞMAZ).
 * Süzgeç değişimi bu yoldan geçer; 3B sahne ve cihaz animasyonu dokunulmaz.
 */
function paintVerdictTable(result) {
  const rowsEl = $("recording-rows");
  if (!rowsEl || !result?.ok) return;
  const rows = verdictRowsOf(result);
  const exportBtn = $("recording-export-csv");
  if (exportBtn) exportBtn.disabled = rows.length === 0;
  // Metraj varsa ölçü ve derinlik de metredir: başlık birimi söyler.
  const metric = result.rangeUnit === "m" ? " (m)" : "";
  const referenceRow = result.referenceApplied && Number.isInteger(_reference?.row)
    ? _reference.row
    : null;
  const originLabel = result.referenceApplied ? "referans" : "çekim noktası";
  const detections = Array.isArray(result.analysis?.detections) ? result.analysis.detections : [];
  const groups = groupRecordingRows(rows);
  const bodyHtml = groups.map((group) => (
    `<tr class="recording-group" data-candidate="${group.candidate ? "1" : "0"}">`
    + `<td colspan="8"><strong>${esc(group.label)}</strong> `
    + `<span class="recording-group-count">${group.rows.length}</span></td></tr>`
    + group.rows.map((row) => rowHtml(row, row.index, {
      referenceRow,
      passAtM: _revealAtM.get(row.index),
      approval: approvalKey(detections[row.index]),
      selected: row.index === _selectedRow,
    })).join("")
  )).join("");
  rowsEl.innerHTML = rows.length === 0
    ? `<div class="recording-empty">bu süzgeçte satır yok</div>`
    : `<table class="recording-table">`
      + `<colgroup>${RECORDING_COLUMN_WIDTHS.map((pct) => `<col style="width:${pct}%">`).join("")}</colgroup>`
      + `<thead><tr>`
      // BAŞLIK KISA: dar sütunda 5 harflik sözcükler harf harf kırılıyordu
      // ("tek rar", "kad em e"). Tam ad/tanım `title`ta durur.
      + `<th>#</th><th>tür</th><th>hüküm</th><th title="tekrar sayısı">tekr</th>`
      + `<th title="kademe">kad</th>`
      + `<th title="${esc(`en × boy × yükseklik · ${HEIGHT_NOTE}`)}">ölçü${metric}</th>`
      + `<th title="derinlik">der.${metric}</th>`
      + `<th title="${esc(originLabel)}">${result.referenceApplied ? "ref" : "çekim"}</th>`
      + `</tr></thead><tbody>${bodyHtml}</tbody></table>`;
  renderReasons(rows);
}

/** Satırdaki ◎: kamerayı tespitin ÖLÇÜLEN konumuna uçurur (ölçüm değişmez). */
function focusRowIn3d(index) {
  const detection = _lastResult?.analysis?.detections?.[index];
  if (!detection) return;
  const x = Number(detection.x);
  const z = Number(detection.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const y = Number(detection.y);
  const radius = Math.max(Number(detection.widthM) || 0, Number(detection.lengthM) || 0) / 2;
  flyCameraTo({ x, y: Number.isFinite(y) ? y : 0, z }, radius, `tarama #${index + 1}`);
}

/**
 * 2B planı eldeki sonuçtan bas (analiz KOŞMAZ).
 *
 * Şekiller TABLO numarasıyla numaralanır (`numbers`): operatör plandaki şekille
 * satırı aynı sayıdan eşler. Sayı kaynağı tablo indeksidir — panel ikinci bir
 * numaralandırma yazmaz. Seçili satırın şekli ayrı konturla işaretlenir.
 */
function paintPlan(result = _lastResult, selectedIndex = _selectedRow) {
  const canvas = $("recording-plan");
  if (!canvas || !result?.ok) return null;
  const detections = Array.isArray(result.analysis?.detections) ? result.analysis.detections : [];
  const groups = drawnDetectionsOf(detections, result.verdict);
  // 2B planda referans işareti: seçim uygulandıysa nokta çizilir; varsayılanda
  // (ilk ölçüm) işaret YOK — yalnız notta yazar.
  const originPlan = result.captureOrigin
    ? (result.rangeScale
      ? { x: result.captureOrigin.x / result.rangeScale.x, z: result.captureOrigin.z / result.rangeScale.y }
      : result.captureOrigin)
    : null;
  return paintRecordingPlan(canvas, groups, {
    reference: result.referenceApplied ? originPlan : null,
    unit: result.rangeUnit === "m" ? "m" : "birim",
    numbers: new Map(detections.map((detection, i) => [detection, i + 1])),
    selected: Number.isInteger(selectedIndex) ? detections[selectedIndex] || null : null,
  });
}

/**
 * TABLO SATIRI SEÇİMİ — yalnız İŞARET (analiz koşmaz, kamera oynamaz).
 *
 * Operatör isteği: seçilen satırın şekli 2B planda ve 3B'de işaretlensin; hüküm
 * ve ölçüm DEĞİŞMESİN. Bu yüzden burada analiz yeniden koşturulmaz — referans
 * seçimi ayrı düğmededir (`⌖` → `selectRowReference`). Aynı satıra ikinci
 * tıklama seçimi kaldırır (`null`).
 */
function selectRow(index) {
  _selectedRow = _selectedRow === index ? null : index;
  // Seçim değişti: eski hover vurgusu seçili gövdede kalmasın (imleç kıpırdayınca
  // yeniden ölçer). Seçim çerçevesi `highlightRecordingStructure`in işi.
  clearRecordingHover();
  if (!_lastResult?.ok) return;
  paintVerdictTable(_lastResult);
  paintPlan(_lastResult);
  const detection = _selectedRow == null ? null : _lastResult.analysis?.detections?.[_selectedRow];
  if (detection) {
    highlightRecordingStructure(detection);
    // SEÇİM HUD'U DA YÖNETİR (CANLI 3B kuralı): seçilen gövdenin ÖLÇÜLEN
    // derinliği ölçeğe girer; ölçüm yoksa tüm çizilenlerin ölçeği kalır.
    const selected = measuredDepthsOf([detection]);
    showStageDepthFocus(selected.length ? selected : measuredDepthsOf(_lastStructures));
    renderStatus(`seçili: #${_selectedRow + 1} — plan ve 3B işaretlendi (analiz/ölçüm değişmedi)`);
  } else {
    clearRecordingHighlight();
    showStageDepthFocus(measuredDepthsOf(_lastStructures));
    if (_statusTail) renderStatus(analysisStatusText());
  }
}

/**
 * HUD ölçeği için ÖLÇÜLEN derinlikler.
 *
 * Tek kaynak tespit nesnesidir (`depthKnown`/`depth`): ölçülmemiş satır
 * listeye girmez, sıfır uydurulmaz. Sıra korunur (bant/çentik bu diziden).
 */
function measuredDepthsOf(list = []) {
  return (Array.isArray(list) ? list : [])
    .filter((row) => row && row.depthKnown === true)
    .map((row) => Number(row.depth))
    .filter((depth) => Number.isFinite(depth));
}

/**
 * 3B kamerayı çizilen yapıların ÖLÇÜLEN ayak izine oturt (kadraj).
 *
 * Seçim odağından (`focusRowIn3d`) ayrıdır: bu, "her şey görünsün" kuralıdır.
 * KARAR tek yerde (`recordingScene.recordingFramePlan`): otomatik anahtar
 * kapalıysa kadraj kurulmaz ve kamera yerinde kalır. Uçuş `flyCameraToPose`
 * üzerinden gider — `flyCameraTo`nun seçim halkası (altın plaka) kadrajda
 * kurulmaz: burada seçim yok.
 *
 * @param {Array} detections — çizilen tespitler
 * @param {{force?:boolean}} [options] `force` = `⛶ Tümünü sığdır` (anahtar kapalıyken de kurar)
 * @returns {{ok:boolean, reason:string}} kadraj kuruldu mu · kurulmadıysa SEBEP
 *   (`fitStatusText` bu sonucu olduğu gibi satıra çevirir — ikinci biçim yok)
 */
function frameRecordingScene(detections, { force = false, track = _lastTrack } = {}) {
  const list = (Array.isArray(detections) ? detections : []).filter((s) => s && typeof s === "object");
  // CİHAZ + OBJE birlikte: iz noktaları da kutuya girer, yoksa kamera yalnız
  // yapılara oturup cihazı ekran dışında bırakıyordu (ölçüm: iz 22×15 m,
  // yapı kutusu r≈6,7 m). Kadraj kararı `recordingFramePlan`te kalır.
  const frame = recordingFramePlan(list, { autoFrame: force || _autoFrame, track });
  // SEBEP AYRIMI: tespit yok / tek noktalık (sıfır açıklıklı) kutu / kamera pozu.
  if (!frame) {
    return { ok: false, reason: list.length ? "kadraj kutusu kurulamadı" : "kadraj kuracak tespit yok" };
  }
  // Yüksek bakış: KAYIT ANALİZİ'nde yüzey ile derindeki gövdeler arasında
  // büyük dikey aralık olur; yandan bakıldığında arada boşluk kalıyordu.
  const pose = flyCameraPose({ x: frame.cx, y: frame.cy, z: frame.cz }, frame.radiusM, {
    distScale: 2.6,
    heightScale: 0.95,
  });
  if (!pose) return { ok: false, reason: "kamera pozu kurulamadı" };
  flyCameraToPose(pose.position, pose.target, "kayıt analizi");
  return { ok: true };
}

/** Kadraj düğmesini son sonuca senkronla (tespit yoksa kapalı). */
function syncCameraControls() {
  const fit = $("recording-fit-view");
  if (fit) fit.disabled = _lastStructures.length === 0;
  // ORTAK EYLEM ÇUBUĞU: Temizle elde sonuç varken, Analiz et elde dosya
  // varken anlamlıdır — düğmeler bu iki ölçüte göre açılır.
  const clear = $("recording-action-clear");
  if (clear) clear.disabled = !_lastResult;
  const analyze = $("recording-action-analyze");
  if (analyze) analyze.disabled = !_lastFile;
  // 3B kare de yalnız çizili bir sonuç varken anlamlıdır.
  const frame = $("recording-save-frame");
  if (frame) frame.disabled = _lastStructures.length === 0;
}

/**
 * 3B görünümü PNG olarak kaydet (vaka klasörüne konabilir).
 *
 * Yakalama `reportExport.captureSceneImage`ten (sahneyi tazeler); yazma
 * masaüstünde native diyalogla, tarayıcıda indirmeyle yapılır. Dosya adı
 * kaydın adıdır; açık bir vaka varsa kimliği de ada girer.
 */
async function saveSceneFrame() {
  if (!_lastResult?.ok) return;
  const png = captureSceneImage("image/png");
  if (!png) {
    renderStatus("3B kare yakalanamadı — sahne çizili değil");
    return;
  }
  const base = String(_lastResult.fileName || _lastFile?.fileName || "kayit").replace(/\.[^.]+$/, "");
  const caseId = state.legacyArchiveEntryId ? `-vaka-${state.legacyArchiveEntryId}` : "";
  // AD hem künyede hem dosya adında: "hangi kaydın karesi?" sorusu kareyle gider.
  const label = recordingLabel(_recordingName, _lastResult.fileName || _lastFile?.fileName);
  const name = `${fileSafeName(_recordingName || base)}${caseId}-3b-kare.png`;
  // KÜNYE + 2×: kare tek başına "hangi kayıt, hangi birim, hangi görsel dil"
  // sorusunu yanıtlamıyordu. Künye karenin ALTINA yazılır; 2× çıktı raporda
  // okunur boyut içindir (sahnenin çözünürlüğü artmaz).
  const depthUnit = _lastResult.rangeUnit === "m" ? "m" : "birim";
  const framed = await composeFrameImage(png, {
    lines: frameCaptionLines({
      fileName: label,
      counts: _lastResult.verdict?.counts,
      unit: depthUnit,
      depthText: recordingDepthRangeText(_lastStructures, { unit: depthUnit }),
      // Sayı TABLODAN okunur: onay kümesi değil, ✓ düğmesi görünen adaylar.
      approved: visibleApprovedCount(
        _lastResult.verdict?.rows,
        _lastResult.analysis?.detections,
        _approved,
      ),
    }),
    scale: 2,
  });
  const output = framed || png;
  if (isTauriRuntime()) {
    const saved = await saveFileDialog(output, name, "3B kare (PNG)", ["png"]);
    if (saved) renderStatus(`3B kare kaydedildi (2× künyeli): ${saved}`);
    return;
  }
  const link = document.createElement("a");
  link.href = output;
  link.download = name;
  link.click();
}

/** Analiz durum satırının tam metni: kayıt adı + kuyruk (tek kurucu). */
function analysisStatusText() {
  const fileName = _lastResult?.fileName || _lastFile?.fileName || "";
  return `${recordingLabel(_recordingName, fileName)}${_statusTail}`;
}

/** GÖRÜNEN tabloyu CSV olarak indirir (süzgeç uygulanmışsa o satırlar). */
function downloadCsv() {
  if (!_lastResult?.ok) return;
  const rows = verdictRowsOf(_lastResult);
  if (rows.length === 0) return;
  const text = recordingCsv(rows, {
    unit: _lastResult.rangeUnit === "m" ? " (m)" : "",
    // Onay sütunu ✓ GÖRÜNEN satırlardan: eşleme tek yerde (`approvedRowIndices`).
    approved: approvedRowIndices(rows, _lastResult.analysis?.detections, _approved),
  });
  const blob = new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const base = String(_lastResult.fileName || "kayit").replace(/\.[^.]+$/, "");
  link.download = `${fileSafeName(_recordingName || base)}-analiz.csv`;
  link.click();
  URL.revokeObjectURL(url);
  // GÖRÜNÜR ONAY: indirme sessizdi — kaç satırın hangi adla yazıldığı durum
  // satırına düşer (dosya adı tarayıcının indirdiği adla AYNI).
  renderStatus(`${analysisStatusText()} · CSV: ${rows.length} satır → ${link.download}`);
}

// Son okunan kayıt: metraj değişince AYNI dosya yeniden analiz edilir.
let _lastFile = null;
// OPERATÖR ADI: kaydı tanıtan ad (ÖLÇÜM DEĞİL). Kaydın yanındaki analiz
// notunda `name` olarak durur; boş = ad yok (dosya adı gösterilir).
let _recordingName = "";
// SON KAYITLAR: Rust taraması (ad kaydın yanındaki analiz notundan) —
// ayrı depo YOK; liste yalnız hangi kaydın açılacağını seçer.
let _recentLibrary = null;
// AÇIK OTURUMLAR: hangi başlık açık? Yalnız görünüm — liste/tarama değişmez.
const _expandedSessions = new Set();
// Durum satırının AD DIŞINDAKİ kuyruğu: ad değişince satır yeniden kurulur.
let _statusTail = "";
// Son sonuç: 2B plan tıklaması ve satır seçimi referansı bundan okur.
let _lastResult = null;
// Operatörün seçtiği referans — NORMALİZE (0..1) çerçeve konumu.
// `null` = VARSAYILAN: kaydın ilk ölçümü (davranış değişmez).
let _reference = null;
// Tablo süzgeci ("all" | draw | candidate | drop). Yalnız TABLOYU ve gerekçe
// listesini süzer; 3B çizim/hüküm değişmez (süzgeç ölçüm değil görünüm).
let _verdictFilter = "all";
// KADRAJ TERCİHİ: varsayılan AÇIK (0.4.658 "dar alan" düzeltmesi). Kapatınca
// yeni analiz kameraya DOKUNMAZ — elle döndürülen görünüm korunur.
let _autoFrame = true;
// Son çizilen tespitler: `⛶ Tümünü sığdır` yeniden analiz KOŞMADAN kadraj kurar.
let _lastStructures = [];
/** Son çizilen CİHAZ İZİ — kadraj (⛶) cihazı da içine alır (aynı sahne uzayı). */
let _lastTrack = [];
// SEÇİLİ TABLO SATIRI (tespit indeksi; `null` = seçim yok). Yalnız İŞARETTİR:
// analizi/hükmü/ölçüyü ve kamerayı değiştirmez. Yeni girdide sıfırlanır.
let _selectedRow = null;
// Tespit indeksi → izin o yapının yanından geçtiği gösterim mesafesi (m).
// Tablodaki ⏱ düğmesi ve zaman çizelgesi işaretleri AYNI haritayı okur.
let _revealAtM = new Map();
// Operatör onaylı adayların TESPİT İMZALARI (satır indeksi değil — bkz.
// `recordingApproval.approvalKey`). Onay hüküm/ölçüm değiştirmez.
const _approved = new Set();
// Onayların bağlı olduğu KAYIT kimliği: imzalar bu kimliğin altında TEK depoda
// (`uiMemory.recordingApprovals`) saklanır — oturum kapanınca kaybolmaz.
let _approvalId = "";

/** Kaydın onaylarını depodan yükle (yeni kayıt → küme baştan kurulur). */
function loadApprovals(file) {
  _approvalId = recordingApprovalId(file);
  _approved.clear();
  if (!_approvalId) return;
  for (const key of approvalsOf(readUiMemory().recordingApprovals, _approvalId)) {
    _approved.add(key);
  }
}

/** Eldeki onayları kaydın kimliği altına yaz (boş liste girdiyi siler). */
function saveApprovals() {
  if (!_approvalId) return;
  rememberRecordingApprovals(_approvalId, [..._approved]);
}

/**
 * Zaman çizelgesindeki geçiş işaretlerini basar (yapı başına bir işaret).
 * İşaret konumu izin ÖLÇÜLEN uzunluğuna göredir; ikinci bir saat hesabı yok.
 */
function paintRevealMarks() {
  const host = $("recording-transport-marks");
  if (!host) return;
  const total = recordingDeviceState().totalM;
  if (!(total > 0) || _revealAtM.size === 0) {
    host.innerHTML = "";
    return;
  }
  host.innerHTML = [..._revealAtM.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([index, atM]) => {
      const pct = Math.max(0, Math.min(100, (atM / total) * 100));
      // İŞARET İNCE AMA TIKLANABİLİR: görünen çubuk 3 px, düğme 11 px
      // (3 px genişlikte düğme parmakla imleçle tutulamıyordu — tarayıcıda
      // ölçüldü: `recording-transport-mark` 3×32 px). Görsel çubuk CSS ::before.
      return `<button type="button" class="recording-transport-mark" data-at="${atM}"`
        + ` style="position:absolute;left:${pct}%;top:0;transform:translateX(-50%);"`
        + ` title="tarama #${index + 1} · geçiş ${atM.toFixed(1)} m"`
        + ` aria-label="Tarama ${index + 1} geçiş işareti"></button>`;
    })
    .join("");
}

/** Operatör metrajı — ikisi de doluysa çerçeve, değilse `null` (birim kalır). */
function readFrame() {
  return recordingFrameFromValues(
    $("recording-frame-width")?.value,
    $("recording-frame-length")?.value,
  );
}

/** Metraj alanlarına yaz (kayıttan/bellekten gelen çerçeve). */
function applyFrame(frame) {
  const valid = recordingFrameFromValues(frame?.widthM, frame?.lengthM);
  if (!valid) return false;
  const width = $("recording-frame-width");
  const length = $("recording-frame-length");
  if (width) width.value = String(valid.widthM);
  if (length) length.value = String(valid.lengthM);
  return true;
}

/**
 * Metrajı KAYDA yaz (kaydın yanındaki analiz notu).
 *
 * Yalnız TAM yol bilinen kayıtta yazılır (masaüstü seçici); tarayıcı dosya
 * girişinde yol yoktur, uydurulmaz. Hata sessiz kalmaz: durum satırına eklenir.
 */
let _noteWriteError = "";

/** Kayıt adını duruma ve alana uygula (not yoksa ad temizlenir). */
function applyRecordingName(value) {
  _recordingName = normaliseRecordingName(value);
  const field = $("recording-name");
  if (field) field.value = _recordingName;
}

function writeRecordingNote(result, frame) {
  const path = _lastFile?.path;
  if (!path || !result?.ok) return;
  const note = recordingAnalysisNote(result, {
    frame,
    reference: _reference,
    // Ad analiz yazımında da taşınır: her analiz onu silmez.
    name: _recordingName,
  });
  if (!note) return;
  void saveRecordingAnalysis(path, note).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === _noteWriteError) return;
    _noteWriteError = msg;
    const status = $("recording-status");
    if (status) status.textContent = `${status.textContent} · kayıt notu yazılamadı: ${msg}`;
  });
}

/**
 * ORTAK EYLEM ÇUBUĞU — "Analiz et": ELDEKİ kaydı yeniden analiz eder.
 * Yeni dosya seçmez; `_lastFile` yoksa hiçbir şey yapmaz (düğme de kapalıdır).
 */
export async function rerunRecordingAnalysis() {
  if (!_lastFile) return null;
  return runAnalysis(_lastFile);
}

async function runAnalysis(suppliedFile) {
  const frame = readFrame();
  const result = await analyzeRecording({
    path: suppliedFile.fileName,
    file: suppliedFile,
    ...(frame ? { frame } : {}),
    // Seçim yoksa parametre GÖNDERİLMEZ: varsayılan ilk ölçüm aynen kalır.
    ...(_reference ? { reference: { fx: _reference.fx, fy: _reference.fy } } : {}),
  });
  render(result);
  // Metraj + analiz özeti KAYDA bağlıdır: aynı kayıt sonraki oturumda aynı ölçekle açılır.
  writeRecordingNote(result, frame);
  return result;
}

/**
 * SON KAYITLAR — Rust taraması (`session_recording_library`).
 *
 * Ad kaydın yanındaki analiz notundan okunur (`RecordingAnalysisNote.name`);
 * yeni depo kurulmaz. Tarayıcıda köprü yok → satır basılmaz, sebep yazılır.
 */
async function refreshRecentRecordings() {
  if (!isTauriRuntime()) {
    _recentLibrary = { bridge: false };
    renderRecentRecordings();
    return;
  }
  try {
    _recentLibrary = await sessionRecordingLibrary();
  } catch (err) {
    _recentLibrary = { error: err instanceof Error ? err.message : String(err) };
  }
  renderRecentRecordings();
}

/** Tek kayıt satırı: başlık = ad (yoksa dosya adı), alt satır = dosya adı + tarih. */
function makeRecentRow(row) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "rec-recent-row";
  btn.dataset.path = row.path;
  btn.title = row.path;
  if (row.path === _lastFile?.path) btn.setAttribute("aria-current", "true");
  const title = document.createElement("span");
  title.className = "rec-recent-name";
  title.textContent = row.title;
  const detail = document.createElement("span");
  detail.className = "rec-recent-meta";
  detail.textContent = [row.detail, recentRowFlag(row)].filter(Boolean).join(" · ");
  btn.append(title, detail);
  btn.addEventListener("click", () => {
    void openRecentRecording(row.path);
  });
  return btn;
}

/**
 * Listeyi bas: çok bölütlü oturum TEK başlık satırı (ad · bölüt · boyut · zaman
 * aralığı) + altında KATLANAN bölütler; künyesiz eski kayıt tek satır kalır.
 *
 * Başlık yalnız açar/kapar — kayıt açmaz, ölçüm/hüküm yoluna dokunmaz. Açık
 * kaydı taşıyan oturum kendiliğinden açıktır (seçim görünür kalır).
 */
function renderRecentRecordings() {
  const rowsEl = $("recording-recent-rows");
  const noteEl = $("recording-recent-note");
  const items = recentRecordingGroups(_recentLibrary);
  const currentPath = String(_lastFile?.path ?? "").trim();
  if (rowsEl) {
    if (typeof rowsEl.replaceChildren === "function") rowsEl.replaceChildren();
    else rowsEl.textContent = "";
    for (const item of items) {
      if (item.kind === "row") {
        rowsEl.appendChild(makeRecentRow(item.row));
        continue;
      }
      const holds = (row) => row.path === currentPath;
      const open = _expandedSessions.has(item.sessionId) || item.rows.some(holds);
      const group = document.createElement("div");
      group.className = "rec-recent-group";
      group.dataset.sessionId = item.sessionId;
      const headRow = document.createElement("div");
      headRow.className = "rec-recent-headrow";
      const head = document.createElement("button");
      head.type = "button";
      head.className = "rec-recent-head";
      head.setAttribute("aria-expanded", open ? "true" : "false");
      head.title = item.rows.map((row) => row.path).join("\n");
      if (item.rows.some(holds)) head.setAttribute("aria-current", "true");
      const headTitle = document.createElement("span");
      headTitle.className = "rec-recent-name";
      headTitle.textContent = item.title;
      const headDetail = document.createElement("span");
      headDetail.className = "rec-recent-meta";
      headDetail.textContent = item.detail;
      head.append(headTitle, headDetail);
      head.addEventListener("click", () => {
        if (_expandedSessions.has(item.sessionId)) _expandedSessions.delete(item.sessionId);
        else _expandedSessions.add(item.sessionId);
        renderRecentRecordings();
      });
      // OTURUMU BAŞTAN OYNAT: bütün bölütler TEK akış (1. bölütten, carryBytes
      // zinciriyle). Tek dosya açma yolu satırda kalır — ikisi ayrı düğme.
      const play = document.createElement("button");
      play.type = "button";
      play.className = "rec-recent-play";
      play.textContent = "▶";
      play.title = `Oturumun bütün bölütlerini baştan oynat (${item.rows.length} bölüt)`;
      play.setAttribute("aria-label", `Oturumu oynat: ${item.title}`);
      play.addEventListener("click", () => {
        void openSessionChain(item.rows);
      });
      headRow.append(head, play);
      const segments = document.createElement("div");
      segments.className = "rec-recent-segments";
      segments.hidden = !open;
      for (const row of item.rows) segments.appendChild(makeRecentRow(row));
      group.append(headRow, segments);
      rowsEl.appendChild(group);
    }
  }
  if (noteEl) noteEl.textContent = recordRecentNote(_recentLibrary);
}

/** Listeden aç: seçiciyle AYNI açma zinciri (`openDesktopRecording`). */
async function openRecentRecording(path) {
  const target = String(path || "").trim();
  if (!target) return;
  for (const btn of document.querySelectorAll("#recording-recent-rows .rec-recent-row")) {
    btn.disabled = true;
  }
  try {
    await openDesktopRecording(target);
  } catch (err) {
    renderStatus(`kayıt açılamadı: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    // Satırlar açma sırasında kilitlenir; liste tazelenmişse bu düğmeler yeni
    // düğümlerdir (zararsız), tazelenmemişse burada açılır.
    for (const btn of document.querySelectorAll("#recording-recent-rows .rec-recent-row")) {
      btn.disabled = false;
    }
  }
}

/** Masaüstü: kayıt kütüphanesinden seç (tam yol → analiz notu yazılabilir). */
async function pickDesktopRecording() {
  const path = await pickSessionRecording();
  if (!path) return;
  await openDesktopRecording(path);
}

/**
 * OTURUMU BAŞTAN OYNAT: bölütleri tek tek açmak yerine 1. bölütten başla.
 *
 * Bölütler TEK ham akış olarak okunur (`load_session_recording_chain`): Rust
 * dosyaları `segmentIndex` sırasıyla ekler ve `carryBytes` taşıması bu yüzden
 * kendiliğinden doğru olur — satır sınırında kesilen bayt sonraki dosyanın
 * başındadır. Açma/analiz/oynatma yolu TEK: aşağıdaki `openDesktopRecording`.
 * Tek dosya açma yolu (satıra tıklama) DEĞİŞMEDİ.
 *
 * @param {Array<{path:string, segmentIndex:number}>} rows oturumun satırları
 */
async function openSessionChain(rows) {
  const list = Array.isArray(rows) ? rows : [];
  // 1. BÖLÜT: en küçük sıra (künye sırası yoksa listedeki ilk satır).
  const first = list.reduce((best, row) => {
    if (!best) return row;
    const index = Number(row.segmentIndex) || 0;
    const bestIndex = Number(best.segmentIndex) || 0;
    return index > 0 && (bestIndex === 0 || index < bestIndex) ? row : best;
  }, null);
  if (!first) return;
  try {
    await openDesktopRecording(first.path, { chain: true });
  } catch (err) {
    renderStatus(`oturum açılamadı: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Masaüstü: TAM YOLU verilen kaydı aç. Seçici de "son kayıtlar" satırı da
 * BURADAN girer — ikinci bir açma zinciri yok.
 *
 * `chain: true` → dosya değil OTURUM okunur (bütün bölütler tek akış).
 */
async function openDesktopRecording(path, { chain = false } = {}) {
  clearAnalysisSurface("recording");
  renderStatus(`okunuyor: ${path}`);
  _lastFile = null;
  // Önceki kaydın kanıt satırları yeni dosya yüklenene kadar kalmasın.
  const staleHeading = $("recording-heading-note");
  const staleIntegrity = $("recording-integrity-note");
  if (staleHeading) staleHeading.textContent = "";
  if (staleIntegrity) staleIntegrity.textContent = "";
  const rec = chain ? await loadSessionRecordingChain(path) : await loadSessionRecording(path);
  _lastFile = {
    fileName: rec.fileName,
    base64: rec.base64,
    bytes: rec.bytes,
    totalBytes: rec.totalBytes,
    truncated: rec.truncated,
    path: rec.path,
    // Çekim aralığı: başlangıç künyeden, bitiş künye → son alım → mtime
    // (Rust sırayı uygular ve kaynağı `stopSource` ile söyler).
    startedAt: rec.startedAt ?? null,
    stoppedAt: rec.stoppedAt ?? null,
    stopSource: rec.stopSource ?? null,
    // KANIT: damgalar (bağlamıyla) + okuma yolunun bütünlük hükmü.
    headings: Array.isArray(rec.headings) ? rec.headings : [],
    integrity: rec.integrity ?? null,
    // OTURUM ZİNCİRİ: okunan bölütler (tek dosyada boş liste).
    chain: Array.isArray(rec.segments) ? rec.segments : [],
    headingText: headingReferenceLine({
      marks: Array.isArray(rec.headings) ? rec.headings : [],
      // Gövde yalnız eski damgada (ölçülen açı yok) yeniden çözüm için gerekir.
      text: needsRecordingRows(rec.headings) ? decodeRecordingText(rec.base64) : "",
    }).text,
    integrityText: integrityLine(rec.integrity),
  };
  // Onaylar kayıt kimliğine bağlıdır: aynı kayıt yeniden açılınca geri gelir.
  loadApprovals(_lastFile);
  _noteWriteError = "";
  // Kaydın kendi notu: metraj analizle birlikte yazıldıysa aynı saha aynı ölçekle açılır.
  let noteError = "";
  let note = null;
  try {
    note = await loadRecordingAnalysis(rec.path);
  } catch (err) {
    noteError = err instanceof Error ? err.message : String(err);
  }
  if (note?.frame) {
    const frame = recordingFrameFromValues(note.frame.widthM, note.frame.lengthM);
    if (frame) {
      applyFrame(frame);
      rememberRecordingFrame(frame);
    }
  }
  // KAYIT ADI: notta varsa geri gelir (ad ölçüm değil, kaydı tanıtır).
  applyRecordingName(note?.name);
  // DESTE TEK HEDEF: açılan kayıt ad/kare düğmelerinin hedefi olur; liste
  // satırı da aynı yolu gösterir (ikinci seçim yolu yok).
  syncRecordingDeck({
    opened: { path: rec.path, name: _recordingName, fileName: rec.fileName },
  });
  const recentEl = $("live-record-recent");
  if (recentEl && Array.from(recentEl.options || []).some((opt) => opt.value === rec.path)) {
    recentEl.value = rec.path;
  }
  // KANIT SATIRLARI: damga/ekran/sapma ve bütünlük — panel biçim yazmaz.
  const headingEl = $("recording-heading-note");
  if (headingEl) headingEl.textContent = _lastFile.headingText;
  const integrityEl = $("recording-integrity-note");
  if (integrityEl) {
    integrityEl.textContent = _lastFile.integrityText;
    integrityEl.style.color = rec.integrity?.ok === false ? "#e85858" : "var(--muted)";
  }
  await runAnalysis(_lastFile);
  // ZİNCİR ÖZETİ: kaç bölüt, kaç bayt — ölçülen (uydurma yok).
  if (_lastFile.chain.length > 1) {
    const status = $("recording-status");
    if (status) {
      const total = _lastFile.chain.reduce((sum, seg) => sum + (Number(seg.bytes) || 0), 0);
      status.textContent = `${status.textContent} · oturum zinciri: ${_lastFile.chain.length} bölüt · ${formatRecordBytes(total)}`;
    }
  }
  if (noteError || rec.truncated || rec.integrity?.ok === false) {
    const status = $("recording-status");
    if (status) {
      const extra = noteError
        ? ` · kayıt notu okunamadı: ${noteError}`
        : rec.integrity?.ok === false
          ? ` · ⚠ kayıt bütünlüğü: ${(rec.integrity.problems || []).join(" · ") || "doğrulanamadı"}`
          : ` · kayıt kırpıldı: ${rec.bytes}/${rec.totalBytes} bayt`;
      status.textContent = `${status.textContent}${extra}`;
    }
  }
  // Liste Rust'tan yeniden okunur (not/ad değişmiş olabilir); beklenir ki
  // satırlar açma bitmeden "seçili" işaretini doğru taşısın.
  await refreshRecentRecordings();
}

/** Referans çerçevesi: tespitlerin birimiyle AYNI (metraj varsa operatör). */
function referenceFrameOf(result) {
  return result?.operatorFrame || result?.analysis?.frame || null;
}

function rerunAnalysis() {
  if (!_lastFile) return;
  renderStatus(`yeniden analiz: ${_lastFile.fileName}`);
  void runAnalysis(_lastFile).catch((err) => {
    renderStatus(`analiz hatası: ${err instanceof Error ? err.message : String(err)}`);
  });
}

/** Tarama satırı → referans (o tespitin konumu; satır indeksi işaret için saklanır). */
function selectRowReference(index) {
  if (!_lastResult?.ok) return;
  const detection = _lastResult.analysis?.detections?.[index];
  const normalised = capturePointNormalised(detection, referenceFrameOf(_lastResult));
  if (!normalised) return;
  _reference = { ...normalised, label: `tarama #${index + 1}`, row: index };
  rerunAnalysis();
}

/** 2B plan tıklaması → referans (tuval → plan koordinatı → normalize). */
function selectPlanReference(event) {
  const canvas = $("recording-plan");
  if (!canvas || !_lastResult?.ok) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
  const groups = drawnDetectionsOf(_lastResult.analysis?.detections || [], _lastResult.verdict);
  const bounds = planBoundsOf([...groups.draw, ...groups.candidate, ...groups.strongest]);
  const point = planPointAt({ width: canvas.width, height: canvas.height }, px, py, bounds);
  const normalised = capturePointNormalised(point, referenceFrameOf(_lastResult));
  if (!normalised) return;
  _reference = { ...normalised, label: "2B plan", row: null };
  rerunAnalysis();
}

function render(result) {
  const summary = $("recording-summary");
  const rowsEl = $("recording-rows");
  const note = $("recording-note");
  const referenceEl = $("recording-reference");

  if (!result?.ok) {
    _lastResult = null;
    renderStatus(`analiz yok: ${result?.reason || "bilinmeyen sebep"}`);
    if (summary) summary.innerHTML = "";
    if (rowsEl) rowsEl.innerHTML = "";
    if (note) note.textContent = "";
    // Başarısız analiz ONAYLARI SİLMEZ: "hangi tespitler var?" sorusu
    // yanıtlanmadı, elde tespit yok demek değildir. Budama yalnız BAŞARILI
    // analizde koşar; aksi hâlde geçici bir okuma hatası operatörün onaylarını
    // (depoda dururken) bellekten düşürür ve sonraki yazma kalıcı kayba çevirirdi.
    renderReasons([]);
    paintVerdictFilters(null);
    syncTransport(    );
    resetStageClock();
    hideStageDepthFocus();
    return;
  }

  _lastResult = result;
  // BAYAT HOVER: yeni analiz yeni gövde nesneleri kurar (`drawRecordingStructures`
  // grubu baştan yazar). İmlecin üstündeki gövde/çip artık ESKİ nesneye aittir
  // ve çip satır numarası yeni tabloda başka gövdeyi gösterebilir — bırakılır,
  // ilk hareket yeniden ölçer (CANLI 3B'nin `renderAnalysis`taki aynı kuralı).
  releaseLiveBodyPickHover();
  // ÖLÇÜLEN KONUM (x/y) var mı: yoksa iz GÖRELİ yürüyüş izi (panel "manyetik
  // konum (2B)" der) ya da tarama sırası ızgarasıdır; saat ikisinde de mesafe
  // oranıyla değil SATIR SIRASIYLA akar (ölçüm:
  // `reports/kayit-analizi/saat-alim-sapmasi.md`). Ölçülen x/y varsa mesafe kalır.
  const hasMeasuredPosition = Number(result.points) > 0;
  // 3B saat: ÇEKİM aralığı (künye önce, dosya adı yedek) — saat konumla akar.
  const clockTimes = recordingTimes({
    startedAt: _lastFile?.startedAt,
    stoppedAt: _lastFile?.stoppedAt,
    fileName: result.fileName || _lastFile?.fileName,
  });
  setStageClockRecording({
    fileName: result.fileName || _lastFile?.fileName || "",
    startMs: clockTimes.startMs,
    stopMs: clockTimes.stopMs,
    endSource: _lastFile?.stopSource ?? null,
    progressSource: hasMeasuredPosition ? "distance" : "index",
  });
  const { verdict, positionKnown } = result;
  // GÖRSEL DİL TEK KURALDAN: çiz dolu, aday soluk/kesikli, ele hiç çizilmez.
  const detections = Array.isArray(result.analysis?.detections) ? result.analysis.detections : [];
  // SEÇİM yeni sonuca taşınır: indeks hâlâ doluysa korunur, yoksa düşer. Seçim
  // yalnız işarettir — hüküm/ölçüm bu satırdan etkilenmez.
  if (!(Number.isInteger(_selectedRow) && detections[_selectedRow])) _selectedRow = null;
  // ONAY: kimlik veri çerçevesinde kurulur (metrajla değişmez); yine de elde bu
  // analizde BULUNMAYAN imza budanır ki küme ile tablo aynı yapıları saysın.
  // Budama DEPOYA da yazılır: sonuçta olmayan imza sonraki oturuma taşınmaz.
  const approvalsBefore = _approved.size;
  pruneApprovals(_approved, detections);
  if (_approved.size !== approvalsBefore) saveApprovals();
  const groups = drawnDetectionsOf(detections, verdict);
  // Tespitler metraj varsa METREDİR: sahne havuzu da operatör çerçevesinden
  // okunur (veri çerçevesi tarama birimidir, metre iddiası taşımaz).
  const poolFrame = result.operatorFrame || result.analysis?.frame;
  const poolSizeM = Math.max(
    Number(poolFrame?.widthM) || 0,
    Number(poolFrame?.lengthM) || 0,
    30,
  );
  // ORTAK 3B GÖRÜNTÜLEYİCİ: kayıt analizi kendi tuvalini kurmaz. Bu çağrı
  // olmadan 3B sahne ancak başka bir 3B sekmesine geçilince kuruluyor ve
  // "ekran değiştirmeden çizim yok" durumu doğuyordu. `ensureViewer` idempotent.
  try {
    ensureViewer();
  } catch (e) {
    console.warn("[recording] 3B görüntüleyici kurulamadı:", e);
  }
  // YÜZEY → GÖVDELER → CİHAZ: ölçülen manyetik yüzey gövdelerin altında,
  // sensör izi en üstte; üçü de `result.built`in AYNI çerçevesini okur.
  const surface = drawRecordingSurface(result.built?.cells || [], {
    frame: poolFrame,
    gridRes: result.built?.gridRes || 0,
  });
  const scene = drawRecordingStructures(groups, { poolSizeM });
  // CİHAZ İZİ, kadrajdan ÖNCE kurulur: kamera yapılarla birlikte cihazı da
  // sığdırsın (operatör: "cihaz ve obje nerede duruyorsa orada görünsün").
  // İz üretim yerleştirmesinden gelir (`recordingTrackOf`), ikinci kural yok.
  const track = recordingTrackOf(result.recording, result.built, { scale: result.rangeScale });
  _lastTrack = track;
  // KADRAJ: çizim görünür alana oturur. Kamera ÖNCEKİ görünümde kalırsa
  // operatör "dar bir alan" görür (0.4.658 geri bildirimi). Çerçeve ölçülen
  // ayak izlerinden + sensör izinden gelir — uydurma genişlik yok.
  // `⛶ Tümünü sığdır` bu listeyi yeniden analiz koşmadan kadrajlar.
  _lastStructures = [...groups.draw, ...groups.candidate, ...groups.strongest];
  frameRecordingScene(_lastStructures, { track });
  syncCameraControls();
  // HUD STANDARDI (CANLI 3B ile aynı, tek kapı `ui/stageDepthFocus`): HUD
  // görünürlüğü modülün, ölçek ÖLÇÜLEN derinliklerin. Ölçüm yoksa bant
  // çizilmez ama HUD açık kalır — panel ayrıca görünürlük çağırmaz.
  if (_lastStructures.length > 0) showStageDepthFocus(measuredDepthsOf(_lastStructures));
  else hideStageDepthFocus();
  // ALT KÜNYE HEDEF HÜCRELERİ: sayım tablonun okuduğu tespitlerden
  // (`targetKindText`) ve değerli olasılığı ölçülen metal yayılımından
  // (`preciousProbability`); HUD yalnız basar — ikinci bir sayım/eşik yok.
  const precious = preciousProbability(detections);
  // HANGİ OBJE + ORAN: numara TABLONUN satırlarından (kayıt tablosu tespit
  // sırasıyla numaralar; `number` yoksa indeks + 1). Panel ikinci numara yazmaz.
  setStageFootTargets({
    targets: targetKindText(detections),
    precious: {
      ...precious,
      detail: preciousObjectText(precious, { rows: verdict?.rows || [] }),
    },
  });
  // BİRİM tek yerde: derinlik cetveli, ölçek çubuğu ve künye aynı sözcüğü okur.
  const depthUnit = result.rangeUnit === "m" ? "m" : "birim";
  const depthScale = drawRecordingDepthScale(_lastStructures, { unit: depthUnit });
  // `track` yukarıda (kadraj için) kuruldu — cihaz çizimi AYNI listeyi kullanır.
  const device = drawRecordingDevice(track, {
    onProgress: syncTransport,
    progressMode: hasMeasuredPosition ? "distance" : "index",
  });
  // GEÇİŞ ANLARI: tespit indeksi → izin o yapıya en yakın geçtiği mesafe.
  // Tespit listesi üzerinden kurulur ki tablo numarasıyla AYNI indeks olsun
  // (`_lastStructures` sırası çizim grubuna göre değişir).
  _revealAtM = new Map();
  for (const stop of revealSpec(detections, track)) {
    const detection = detections[stop.index];
    if (Number.isFinite(Number(detection?.x)) && Number.isFinite(Number(detection?.z))) {
      _revealAtM.set(stop.index, stop.atM);
    }
  }
  paintRevealMarks();
  // 2B PLAN: şekiller TABLO numarasıyla numaralanır, seçili satırın şekli
  // işaretlenir (tek çizim yolu `paintPlan`).
  paintPlan(result);
  // SEÇİM 3B'DE DE DURUR: yeniden çizimde (metraj/referans) işaret kaybolmaz;
  // burada da kamera/analiz çağrılmaz.
  if (_selectedRow != null) highlightRecordingStructure(detections[_selectedRow]);
  // AD (varsa) dosya adının önünde: aynı sahada birden çok çekim ayırt edilir.
  // Kuyruk saklanır — ad değişince tüm satır yeniden kurulur, analiz koşmaz.
  _statusTail = ` · ${verdict.counts.total} tespit · `
    + recordingDrawText({
      drawn: scene.drawn,
      draw: groups.draw.length,
      candidate: groups.candidate.length,
      strongest: groups.strongest.length,
      dropped: verdict.counts.drop,
    })
    + (surface.drawn ? ` · yüzey ${surface.cells} hücre` : "")
    + (device.drawn ? ` · sensör izi ${device.points} nokta` : "")
    + (scene.reason ? ` · ${scene.reason}` : "");
  renderStatus(analysisStatusText());
  if (referenceEl) {
    referenceEl.textContent = result.referenceApplied && _reference
      ? `referans: ${_reference.label}`
      : "referans: ilk ölçüm";
  }
  if (summary) {
    // DEFTER NOTU: ilerlemeli taramada erken dilimde yakalanan yapı listede
    // kalır; satır sayısı ile "ne kadarı korundu" yan yana okunsun. Metin
    // üretim defterinden (`updateDetectionLedger`) — panel kendi cümlesini yazmaz.
    const ledgerNote = typeof result.analysis?.ledgerNote === "string" ? result.analysis.ledgerNote : "";
    // TUR SATIRI: "liste neden kısaldı" sorusunun cevabı özette durur;
    // metin `recordingPassNote`tan — panel kendi cümlesini kurmaz.
    summary.textContent = [
      verdictText({ counts: verdict.counts, positionKnown, strongest: verdict.strongest }),
      ledgerNote,
      recordingPassNote(result.analysis),
    ].filter(Boolean).join(" · ");
  }
  paintVerdictFilters(verdict.counts);
  paintVerdictTable(result);
  if (note) {
    const unit = depthUnitNote(result.analysis?.depthUnit);
    const origin = result.captureOrigin;
    // Uzaklığın ÖLÇEĞİ görünsün: noktanın yeri + çerçeve boyu yazılmazsa
    // "28 birim" tek başına anlamsız kalır (nokta bir köşede, tespit karşıda).
    // Koordinatlar ve çerçeve HER ZAMAN tarama birimidir; metre yalnız
    // uzaklık sütunundadır ve yalnız operatör metrajıyla doğar.
    const frame = result.analysis?.frame;
    const span = frame
      ? ` · veri çerçevesi ${fmt(frame.widthM)}×${fmt(frame.lengthM)} birim`
      : "";
    const scale = result.rangeScale;
    // Ölçek EKSEN BAŞINA farklıdır (en ≠ boy): tek sayı yazmak yalan olur.
    const metraj = scale && result.operatorFrame
      ? ` · metraj ${fmt(result.operatorFrame.widthM)}×${fmt(result.operatorFrame.lengthM)} m → `
        + `uzaklık/ölçü/derinlik metre (1 birim ≈ x ${fmt(1 / scale.x)} · y ${fmt(1 / scale.y)} m)`
      : "";
    const depthHint = recordingDepthRangeText(_lastStructures, {
      unit: result.rangeUnit === "m" ? "m" : "birim",
    });
    const originNote = result.referenceApplied ? CAPTURE_REFERENCE_NOTE : CAPTURE_ORIGIN_NOTE;
    const capture = origin
      ? ` · ${originNote} (x ${fmt(origin.x)} · z ${fmt(origin.z)} birim)${span}${metraj}`
        + (origin.inside === false
          ? ` · ${CAPTURE_OUTSIDE_NOTE} — uzaklık bu noktadan ölçülür, alan kenarından değil`
          : "")
      : ` · çekim noktası okunamadı — uzaklık/yön yazılmaz`;
    // KAPSAMA: "boş alan çizilmez" kuralı SAYIYLA söylenir; boş hücre iskeleti
    // çizildiyse bu da yazılır (iskelet çizilmediyse iddia edilmez).
    const coverage = surface.drawn && Number.isFinite(surface.coverage)
      ? ` · yüzey ${surface.measured}/${surface.total} hücre ölçüldü`
        + ` (%${Math.round(surface.coverage * 100)})`
        + (surface.emptySkeleton ? " · boş hücre iskeleti" : "")
      : "";
    const depthGauge = depthScale.drawn
      ? ` · derinlik ölçeği 0 … −${fmt(depthScale.depthM)} ${depthUnit}`
        + ` (çentik ${fmt(depthScale.tickM)} ${depthUnit})`
      : "";
    note.textContent = `${VERDICT_NOTE} · derinlik birimi: ${unit} · ${HEIGHT_NOTE}${capture}`
      + (depthHint ? ` · ${depthHint}` : "")
      + coverage
      + depthGauge;
  }
  syncTransport();
}

/**
 * 3B çıktıyı ELDEKİ sonuçtan yeniden kur — analiz TEKRAR KOŞMAZ.
 *
 * Sekme çıkışında sahne temizlenir (başka sekmenin 3B'sine karışmasın); geri
 * dönüşte yüzey/gövdeler/sensör izi buradan yeniden çizilir. Tablo ve not aynı
 * sonuçtan yeniden basılır; yeni ölçüm/analiz yapılmaz.
 *
 * @returns {boolean} çizilecek bir sonuç var mıydı
 */
export function redrawRecordingScene() {
  if (!_lastResult?.ok) return false;
  render(_lastResult);
  return true;
}

/**
 * Oturum kapanışı (sekmeden çıkış) — `stopLivePanel` ile AYNI sözleşme.
 *
 * Alt künye metni `stageHud`un MODÜL durumunda tutulur (`_footTargetsText`) ve
 * HUD her karede yeniden basar; panel kapanınca temizlenmezse kayıt analizinden
 * çıkıp kendi künyesini yazmayan bir sekmeye (GÖRÜNTÜ) geçildiğinde eski
 * kaydın tür sayımı/değerli olasılığı görünürdü. Sonuç SİLİNMEZ: dönüşte
 * `redrawRecordingScene` aynı analizden künyeyi yeniden basar — bu yüzden bu
 * fonksiyon `clearRecordingAnalysis` (analizi düşürür) DEĞİLDİR.
 *
 * Aynı sözleşme 3B ÇEKİM SAATİ için de geçerlidir: `#stage-clock` her sekmede
 * GÖRÜNÜRDÜR (görünürlüğünü kimse yönetmez, CSS'te sabittir) ve içeriği
 * `stageClock`un modül durumundan gelir. Burada sıfırlanmazsa kayıt
 * analizinden çıkıldığında başka sekmenin 3B sahnesinin üstünde eski kaydın
 * çekim saati/tarihi kalırdı (alt künyeyle aynı sınıf). Saat "kayıt yok"a
 * döner; sekmeye dönüşte `redrawRecordingScene` onu yeniden kurar.
 */
export function stopRecordingPanel() {
  setStageFootTargets(null);
  resetStageClock();
}

/**
 * Önceki kayıt analizini kaldır (sözleşme kapısı `analysisContract`).
 * Temizleyici sekmenin KENDİ modülünde kalır — ikinci kopya yok.
 */
export function clearRecordingAnalysis() {
  let had = false;
  for (const id of ["recording-summary", "recording-rows", "recording-note", "recording-reasons"]) {
    const el = $(id);
    if (!el) continue;
    if (String(el.innerHTML || "").length > 0 || String(el.textContent || "").length > 0) had = true;
    el.innerHTML = "";
    el.textContent = "";
  }
  // Sahne ve 2B plan da bu sekmenin çıktısıdır: yeni girdi ikisini de kaldırır.
  // Gövdeler silinince hover da biter: çip "havada" kalmaz.
  releaseLiveBodyPickHover();
  clearRecordingStructures();
  paintRecordingPlan($("recording-plan"), []);
  renderReasons([]);
  resetStageClock();
  // Sekme çıkışı/yeni girdi: HUD ve odak ölçeği bu modülün çıktısıyla biter.
  hideStageDepthFocus();
  setStageFootTargets(null);
  _verdictFilter = "all";
  paintVerdictFilters(null);
  syncTransport();
  // Yeni girdi → referans da sıfırlanır: varsayılan ilk ölçüm.
  _lastResult = null;
  _reference = null;
  _lastStructures = [];
  _selectedRow = null;
  _revealAtM = new Map();
  // Bellekteki onay kümesi boşalır; DEPO silinmez — onaylar kayıt kimliğine
  // bağlıdır ve aynı kayıt yeniden açılınca geri gelir.
  _approved.clear();
  _approvalId = "";
  // AD da bu girdiye aittir: yeni kayıt seçilince alan boşalır.
  applyRecordingName("");
  _statusTail = "";
  paintRevealMarks();
  syncCameraControls();
  const referenceEl = $("recording-reference");
  if (referenceEl) referenceEl.textContent = "referans: ilk ölçüm";
  if (had) renderStatus("Kayıt seçilmedi — kayıt dosyası seçin (.bin · .txt · .csv)");
  return had;
}

registerAnalysisSurface({
  tab: "recording",
  label: "KAYIT ANALİZİ",
  inputLabel: "kayıt",
  hint: "Tek analiz koşar; tespitler çiz / aday / ele olarak bölünür.",
  clear: clearRecordingAnalysis,
});

export function bindRecordingPanel() {
  if (_bound) return;
  _bound = true;

  const pick = $("recording-pick");
  const input = $("recording-file-input");
  if (!pick || !input) return;

  // Arayüz belleği: metraj sonraki açılışta geri gelir (sayfa yenileme dahil).
  const remembered = readUiMemory().recordingFrame;
  if (remembered) applyFrame(remembered);

  pick.addEventListener("click", () => {
    // Masaüstü: tam yol bilinen seçici (analiz notu bu yola yazılır). Tarayıcıda
    // dosya girişi kalır — yol olmadığı için not yazılmaz, metraj yine hatırlanır.
    if (isTauriRuntime()) {
      void pickDesktopRecording().catch((err) => {
        renderStatus(`kayıt seçilemedi: ${err instanceof Error ? err.message : String(err)}`);
      });
      return;
    }
    input.click();
  });

  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    void (async () => {
      // YENİ GİRDİ → ÖNCEKİ ANALİZ KALKAR: temizlik okumadan ÖNCE, tek kapıdan.
      clearAnalysisSurface("recording");
      renderStatus(`okunuyor: ${file.name}`);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        _lastFile = {
          fileName: file.name,
          base64: base64Of(bytes),
          bytes: bytes.length,
          totalBytes: bytes.length,
          truncated: false,
        };
        // Tarayıcıda yan not yoktur: ad oturumluk kalır.
        applyRecordingName("");
        loadApprovals(_lastFile);
        _noteWriteError = "";
        await runAnalysis(_lastFile);
      } catch (err) {
        renderStatus(`analiz hatası: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        input.value = "";
      }
    })();
  });

  // METRAJ DEĞİŞİMİ → yüklü kayıt AYNI yoldan yeniden analiz edilir (ikinci
  // çözücü yok). Referans normalize olduğu için metrajla birlikte AYNI fiziksel
  // noktada kalır (sıfırlanmaz). Dosya yoksa yalnız sonraki analiz için saklanır.
  for (const id of ["recording-frame-width", "recording-frame-length"]) {
    const field = $(id);
    if (!field) continue;
    // Her tuşta hatırla: sayfa yenilenince yazılan değer kaybolmaz; yeniden
    // analiz yalnız `change`te koşar (her tuşta analiz çalıştırmak istemez).
    field.addEventListener("input", () => rememberRecordingFrame(readFrame()));
    field.addEventListener("change", rerunAnalysis);
  }

  // KAYIT ADI artık PAYLAŞILAN DESTEDE (`recordingDeck`): üç ekranda tek alan,
  // tek yazma yolu. Panel yalnız yerel adı izler (analiz notu adı taşısın).
  const nameField = $("recording-name");
  if (nameField) {
    nameField.addEventListener("input", () => {
      _recordingName = normaliseRecordingName(nameField.value);
    });
  }
  // AD DEĞİŞİMİ: deste kendi bağını kurar ve olayı duyurur; panel yalnız
  // kendi durumunu tazeler (ikinci düğüm dinleyicisi yok).
  globalThis.document?.addEventListener?.("recording-deck:renamed", (event) => {
    _recordingName = normaliseRecordingName(event?.detail?.name);
    if (_statusTail) renderStatus(analysisStatusText());
    void refreshRecentRecordings();
  });
  // İlk boyama: sekme açılır açılmaz beş yuva görünür (boş şerit kalmasın).
  renderStatus(String($("recording-status")?.textContent || ""));

  // SON KAYITLAR: liste Rust taramasından (ad analiz notunda, yeni depo YOK);
  // ⟳ klasörü tazeler, satıra tıklamak kaydı açar. Kayıt yoksa satır sebebi yazar.
  $("recording-recent-refresh")?.addEventListener("click", () => {
    void refreshRecentRecordings();
  });
  void refreshRecentRecordings();

  // REFERANS SEÇİMİ: varsayılan ilk ölçüm; operatör 2B plandan ya da tarama
  // satırından seçer, "İlk ölçüm" düğmesi varsayılana döndürür.
  $("recording-reference-reset")?.addEventListener("click", () => {
    if (!_reference) return;
    _reference = null;
    rerunAnalysis();
  });

  // KADRAJ: otomatik anahtarı + tek seferlik "tümünü sığdır". Anahtar
  // kapalıyken yeni analiz kameraya dokunmaz (elle döndürülen görünüm kalır);
  // yeniden açılınca eldeki sonuç hemen kadrajlanır — CANLI 3D'deki
  // `liveAutoRefit` sözleşmesinin aynısı, karar tek yerde.
  const autoFrame = $("recording-auto-frame");
  if (autoFrame) {
    _autoFrame = readUiMemory().recordingAutoFrame !== false;
    autoFrame.checked = _autoFrame;
    autoFrame.addEventListener("change", () => {
      _autoFrame = autoFrame.checked;
      rememberRecordingAutoFrame(_autoFrame);
      if (_autoFrame) frameRecordingScene(_lastStructures, { force: true });
    });
  }
  $("recording-fit-view")?.addEventListener("click", () => {
    const fitted = frameRecordingScene(_lastStructures, { force: true });
    // GÖRÜNÜR ONAY: düğme sessiz kalmaz — kadraj kuruldu ya da SEBEBİ yazılır.
    // Metin TEK kaynaktan (`fitStatusText`), radar/CANLI ile aynı dil.
    renderStatus(fitStatusText({
      ok: fitted.ok,
      reason: fitted.reason,
      detections: fitted.ok ? _lastStructures.length : null,
    }));
  });
  // YÜZEY ANAHTARI: kapatınca yalnız yapılar kalır (yapılara odak); tercih
  // sonraki açılışta geri gelir. Karar `recordingScene`in yüzey çizicisinde.
  const surfaceToggle = $("recording-surface-toggle");
  const surfaceOn = readUiMemory().recordingSurface !== false;
  setRecordingSurfaceVisible(surfaceOn);
  if (surfaceToggle) {
    surfaceToggle.checked = surfaceOn;
    surfaceToggle.addEventListener("change", () => {
      const on = surfaceToggle.checked;
      setRecordingSurfaceVisible(on);
      rememberRecordingSurface(on);
    });
  }
  syncCameraControls();
  $("recording-plan")?.addEventListener("click", selectPlanReference);
  $("recording-rows")?.addEventListener("click", (event) => {
    // ◎ düğmesi kamerayı odaklar; satır tıklaması (referans) çalışmaz.
    const focusBtn = event.target?.closest?.(".recording-focus-btn");
    if (focusBtn) {
      focusRowIn3d(Number(focusBtn.dataset.index));
      return;
    }
    // ⏱: zaman akışını yapının geçiş anına sarar (referans DEĞİŞMEZ).
    const passBtn = event.target?.closest?.(".recording-pass-btn");
    if (passBtn) {
      seekRecordingDevice(Number(passBtn.dataset.at));
      syncTransport();
      return;
    }
    // ✓: adayın operatör onayını açar/kapatır — hüküm/ölçüm değişmez.
    const approveBtn = event.target?.closest?.(".recording-approve-btn");
    if (approveBtn) {
      const index = Number(approveBtn.dataset.index);
      const key = approvalKey(_lastResult?.analysis?.detections?.[index]);
      if (key) {
        if (_approved.has(key)) _approved.delete(key);
        else _approved.add(key);
        // Onay değişti → depo güncellenir (tek yazma yolu).
        saveApprovals();
        if (_lastResult?.ok) paintVerdictTable(_lastResult);
      }
      return;
    }
    // ⌖: REFERANS seçimi — ayrı düğme; satır tıklaması yalnız işaretler.
    const referenceBtn = event.target?.closest?.(".recording-reference-btn");
    if (referenceBtn) {
      selectRowReference(Number(referenceBtn.dataset.index));
      return;
    }
    const tr = event.target?.closest?.("tr[data-index]");
    if (!tr) return;
    const index = Number(tr.dataset.index);
    if (!Number.isInteger(index) || index < 0) return;
    // SATIR SEÇİMİ: tablo satırı ↔ 2B şekil ↔ 3B gövde. Analiz KOŞMAZ.
    selectRow(index);
  });

  // HÜKÜM SÜZGECİ: tablo + gerekçe listesi; analiz yeniden KOŞMAZ.
  $("recording-verdict-filters")?.addEventListener("click", (event) => {
    const chip = event.target?.closest?.(".recording-filter");
    if (!chip) return;
    _verdictFilter = chip.dataset.filter || "all";
    if (_lastResult?.ok) {
      paintVerdictFilters(_lastResult.verdict?.counts);
      paintVerdictTable(_lastResult);
    }
  });

  // CSV: görünen tablo (süzgeç uygulanmışsa o satırlar).
  $("recording-export-csv")?.addEventListener("click", downloadCsv);

  // ORTAK EYLEM ÇUBUĞU: Temizle · Analiz et (Sığdır/CSV kanonik düğmelerde).
  $("recording-action-clear")?.addEventListener("click", () => {
    clearRecordingAnalysis();
  });
  $("recording-action-analyze")?.addEventListener("click", () => {
    void rerunRecordingAnalysis();
  });

  // 3B KARE: sahnenin PNG'si (vaka klasörüne konabilir).
  $("recording-save-frame")?.addEventListener("click", () => {
    void saveSceneFrame().catch((err) => {
      renderStatus(`3B kare kaydedilemedi: ${err instanceof Error ? err.message : String(err)}`);
    });
  });

  // NESNE OLUŞUM NEDENLERİ: liste kapalı başlar, düğme açar/kapatır.
  $("recording-reasons-toggle")?.addEventListener("click", () => {
    const list = $("recording-reasons");
    const toggle = $("recording-reasons-toggle");
    if (!list) return;
    const show = list.hasAttribute("hidden");
    if (show) list.removeAttribute("hidden");
    else list.setAttribute("hidden", "");
    toggle?.setAttribute("aria-expanded", show ? "true" : "false");
  });

  // CİHAZ TAŞIMA: oynat/duraklat · durdur · geri/ileri sar · zaman akışı.
  // Saat GÖSTERİM süresidir; kayıt zaman damgası taşımaz (`TRANSPORT_NOTE`).
  $("recording-transport-play")?.addEventListener("click", () => {
    const state = recordingDeviceState();
    if (!state.ready) return;
    if (state.playing) pauseRecordingDevice();
    else playRecordingDevice();
    syncTransport();
  });
  $("recording-transport-stop")?.addEventListener("click", () => {
    resetRecordingDevice();
    syncTransport();
  });
  for (const [id, seconds] of [
    ["recording-transport-back", -TRANSPORT_STEP_S],
    ["recording-transport-forward", TRANSPORT_STEP_S],
  ]) {
    $(id)?.addEventListener("click", () => {
      stepRecordingDevice(seconds);
      syncTransport();
    });
  }
  // GEÇİŞ İŞARETİ: çizelgedeki işarete basmak zaman akışını o ana sarar.
  $("recording-transport-marks")?.addEventListener("click", (event) => {
    const mark = event.target?.closest?.(".recording-transport-mark");
    if (!mark) return;
    seekRecordingDevice(Number(mark.dataset.at));
    syncTransport();
  });
  $("recording-transport-seek")?.addEventListener("input", () => {
    const seek = $("recording-transport-seek");
    const state = recordingDeviceState();
    if (!seek || !state.ready) return;
    seekRecordingDevice(transportSeekM(Number(seek.value) / 1000, state.totalM));
    syncTransport();
  });
  // KARE KARE İLERİ/GERİ: adım süresi TEK modülden (kayıt FPS'i ölçülmüşse);
  // oynatma duraklatılır, prob bir kare yürür (uydurma adım yok).
  for (const [id, direction] of [
    ["recording-transport-prev-frame", -1],
    ["recording-transport-next-frame", 1],
  ]) {
    $(id)?.addEventListener("click", () => {
      const state = recordingDeviceState();
      const frame = recordingFrameModel(state);
      if (!state.ready || frame.seconds === null) return;
      pauseRecordingDevice();
      // Kare = çizilen iz noktası: adım o noktaya oturur (düzgün varsayım yok).
      stepRecordingDeviceFrame(direction);
      syncTransport();
    });
  }
  // HIZ yalnız gösterim hızıdır: süre/saat yeniden türetilir, ölçüm değişmez.
  $("recording-transport-speed")?.addEventListener("change", (event) => {
    setRecordingDeviceSpeed(Number(event.target?.value));
    syncTransport();
  });

  // 3B TIKLAMA + HOVER → TABLO SATIRI. Jest CANLI 3B ile AYNI bağlayıcıdan
  // (`bindLiveBodyPick`): sürükleme payı, ışın, çift-tıklama kilidi, imleç ve
  // kimlik çipi tek yerde. Panel yalnız kimliği satıra çevirir
  // (`recordingDetectionIndex`); satırı olmayan gövde seçim ÜRETMEZ.
  bindLiveBodyPick({
    owner: "recording",
    viewer: $("viewer"),
    stage: () => ({ camera: state.camera }),
    group: () => recordingStructuresGroup(),
    // Kapı: yalnız KAYIT ANALİZİ sekmesi açıkken tıklama/hover bu panelindir.
    isEnabled: () => document.body?.dataset?.module === "recording",
    isSelectable: (body) => recordingDetectionIndex(
      body,
      _lastResult?.analysis?.detections || [],
    ) >= 0,
    // Kimlik çipi: TABLO SATIRININ kimliği (`#n · tür · HÜKÜM`). Numara,
    // tür ve hüküm satırın kendisinden okunur — ikinci etiket biçimi yok.
    hoverLabel: (body) => {
      const index = recordingDetectionIndex(body, _lastResult?.analysis?.detections || []);
      return index >= 0 ? recordingRowCardLabel(_lastResult?.verdict?.rows, index) : "";
    },
    // Hover vurgusu: seçim çerçevesini EZMEZ — seçili satır hover'a verilmez
    // (CANLI 3B'de `isHovered = !isSelected` kuralının aynısı).
    onHover: (body) => {
      const index = body ? recordingDetectionIndex(body, _lastResult?.analysis?.detections || []) : -1;
      const detection = index >= 0 ? _lastResult?.analysis?.detections[index] : null;
      hoverRecordingStructure(detection && index !== _selectedRow ? detection : null);
    },
    onPick: ({ body }) => {
      const index = recordingDetectionIndex(body, _lastResult?.analysis?.detections || []);
      if (index >= 0) selectRow(index);
    },
  });

  // Esc: seçimi bırakır — CANLI 3B'deki "satıra ikinci basış / Escape" kuralının
  // aynısı (tek kapanış yolu `selectRow`); sekme kapalıysa tuş devralınmaz.
  globalThis.window?.addEventListener?.("keydown", (event) => {
    if (event?.key !== "Escape") return;
    if (document.body?.dataset?.module !== "recording") return;
    if (_selectedRow == null) return;
    selectRow(_selectedRow);
    event.preventDefault?.();
  });

  syncTransport();
}
