/**
 * unifiedPanel.js — Tek Butonlu Hibrit Panel
 *
 * Tek "BAŞLAT" butonu ile tüm analiz:
 *   1. Image yükle (birincil)
 *   2. CSV destek (opsiyonel)
 *   3. Tek 3D sahne oluştur
 */

import * as THREE from 'three';
// Olay adlarının TEK tanımı hafif modülde (`structureEvents.js`): main statik
// grafiğine bu panelin tamamı girmesin. Aşağıda yeniden dışa açılır.
import { STRUCTURE_LABEL_EVENT, STRUCTURE_TOUR_EVENT } from './structureEvents.js';
import { $, state } from '../app/state.js';
import { analysisNote, clearAnalysisSurface, registerAnalysisSurface } from '../app/analysisContract.js';
import { loadImageFromFile, loadImageFromDataUrl } from './imageProcessor.js';
import { splitHybridInputs, hybridLoadNote } from './inputRouting.js';
import { pickHybridInputs, pickImageFile, pickCsvFile, isTauriRuntime } from '../api/tauri.js';
// Veri dosyası (CSV/DAT) CSV VERİ sekmesinin KENDİ akışından yüklenir
// (`loadDataFiles`) — paralel bir veri/ısı haritası zinciri yok.
import { loadDataFiles } from '../ui/csvPanel.js';
import { runUnifiedAnalysis, createUnified2DMap, applyTierVisibility, retierSceneStructures, clearUnifiedScene } from './unifiedAnalysis.js';
// İlerleme metni/yüzdesi TEK kaynaktan: worker'dan gelen aşama olayını panel
// yalnız basar (ikinci bir yüzde tablosu yok).
import { progressText, analysisThreadText, analysisThreadLabel } from './analysisProgress.js';
// Veri-yerlisi ızgara: ölçüm noktaları hibritin hücre sözleşmesine buradan
// girer (görüntü olmadan 2D + 3B). Sınır/not hesabı da aynı modülden okunur.
import { dataPointBounds } from './dataGrid.js';
import { CoordinateAligner, drawControlPoints, MIN_CONTROL_POINTS } from './coordinateAlignment.js';
import { initClickToAlign, setImage as setClickAlignImage, getPoints, getQuality, getSuspects, removePoint, updatePointCsv, movePoint, clearPoints, toggleGrid, destroy as destroyClickAlign } from './clickToAlign.js';
import { extractMagneticGrid } from './imageProcessor.js';
// Görüntü kartının kaynak maskesi: sınıf sabitleri, sayaç satırı ve önizleme
// indirgemesi TEK kaynaktan (`sourceMask`, saf + testli) okunur.
import { MASK_LEGEND, maskPreviewBuffer, maskRowText, rejectedReasonText } from './sourceMask.js';
// Şerit/harita çerçevesi TEK kaynaktır: analiz, tıklama hizalaması ve durum
// satırı aynı ölçümü okur (sabit 20 px varsayımı yok).
import { frameForImage } from './imageFrame.js';
// Çekim kalitesi hükmü TEK kaynaktan: ölçüm, eşikler, sözcükler ve renkler
// `imageQuality.js`te. Panel yalnız basar; yüklemede yapısal hüküm verilir,
// analizden sonra AYNI satır içerik kanıtıyla tazelenir.
import {
  assessCapture,
  refineCapture,
  measureCapture,
  captureQualityText,
  captureQualityDetailText,
  captureEvidenceFrom,
  CAPTURE_VERDICT_COLORS,
} from './imageQuality.js';
import { arbitrateSuspects, predictCsvForPoint, predictPixelForPoint } from './suspectArbitration.js';
import { calculateSensitivityParameters, summarizeTiers, annotateTierInPlace } from './sensitivity.js';
import {
  formatObjectRow,
  formatObjectSize,
  formatObjectSources,
  objectCardTitle,
  objectCardFields,
  depthSpanM,
  hybridObjectRows,
  OBJECT_SOURCES,
} from './objectSummary.js';
// Saha doğrulaması (✓/✗) HİBRİT'te de aynı sözlükten ve AYNI kayıttan okunur
// (`structures.labels`) — ikinci bir etiket deposu yok. Odak kimliği tek
// kaynaktan gelir (`structureFocusIds`), böylece iki sekme aynı yapıya aynı
// `focusId` der ve karar yanlış yapıya bağlanmaz.
import { focusIdForStructure } from '../viewer/structureFocusIds.js';
import {
  normalizeStructureLabels,
  structureLabelAnchor,
  structureLabelMatch,
  structureLabelOf,
} from '../viewer/structureLabels.js';
// CSV dilim yapıları ve füzyon tespitleri de işaretlenir: kimlikleri ÖLÇÜLEN
// merkez + girdi parmak izidir (`detectionIdentity`) — sıraya yazılmaz, yoksa
// yeniden analizde karar başka tespitin işareti olurdu.
import {
  analysisInputKey,
  csvFrameOf,
  detectionIdentity,
  fusionFrameOf,
} from './detectionIdentity.js';
// Düğme metinleri/rozeti tek sözlükten basar (`structureLabels`) — HİBRİT kartı
// için ikinci bir düğme HTML'i yazma.
import { structureVerdictRowHtml } from '../ui/structureList.js';
// Tur denetleyicisi TEK: GÖRÜNTÜ yapı kartları da HİBRİT obje satırları da aynı
// sınıfı kullanır (kart seçicisi parametre).
import { createLabelTour, formatTourSummary, TOUR_HINT } from '../ui/labelTour.js';
// Kademe süzgeci (güçlü · orta · zayıf) TEK karardır: liste ve 3B sahne aynı
// fonksiyonları okur — panele ikinci bir görünürlük kuralı yazma.
import {
  normaliseTierFilter,
  toggleTier,
  filterRowsByTier,
  tierFilterSummary,
  tierFilterNoteText,
  tierStatsText,
  tierToggles,
  objectListHeadline,
  tierBadgeLines,
  rowBucketAssignments,
} from './tierFilter.js';
import { isHintsVisible, setHintsVisible } from '../viewer/hintEngine.js';
import { formatHintRows, hintTypeLabel, HINT_SIZES, sceneObjectForHint, removeHintFromScene } from './hybridHints.js';
import { setHints3dVisible } from '../api/tauri.js';
import { flyCameraTo } from '../viewer/labels.js';
import { bindStructurePicking, setPeakPicker } from '../viewer/pick.js';
import { peakAtPointer, peakCardFields } from './supportPeakPick.js';
import {
  renderHybridMarks,
  setDepthLayersVisible,
  isDepthLayersVisible,
  highlightDepthLayerFor,
  clearDepthLayerHighlight,
  applyTierFilterBadge,
  refreshSurfaceBadge,
} from './targetMarks.js';
import {
  metreStep,
  scaleLegendText,
  depthLegendText,
  marksStatusText,
  markPlan,
  depthLayerLegendText,
  focusLevelY,
  FOCUS_LEVEL_HEIGHT_SCALE,
} from './sceneScale.js';
import {
  applySupportView,
  applyHeatOpacity,
  getSupportHeatOpacity,
  isSupportHeatView,
  setSupportHeatView,
  setSupportHeatOpacity,
  supportHeatOpacityText,
  supportViewButtonText,
  supportViewButtonTitle,
  supportViewNoteText,
} from './gridRender.js';
import { normaliseFrame, resolveHybridFrame, suggestFrameFromBounds, frameNoteText, DEFAULT_DEPTH_M } from './frameScale.js';
import { appliedCsvUnit } from './csvUnits.js';
import { elicPlanExtent } from './elicStructures.js';
// Ölçülü ELIC yapıları YALNIZ aynı görüntüye aitse kanıttır (`elicScope`):
// GÖRÜNTÜ sekmesinin son analizi başka kareye aitse liste her haritada aynı
// objeleri gösteriyordu (operatör bulgusu).
import { elicScope } from './elicScope.js';
// Ölçülü ELIC yapıları YALNIZ aynı görüntüye aitse kanıttır (`elicScope`):
// GÖRÜNTÜ sekmesinin son analizi başka kareye aitse liste her haritada aynı
// objeleri gösteriyordu (operatör bulgusu).
import { invalidate } from '../viewer/scene.js';
import { activeModule, applyLayerVisibility } from '../modules/rail.js';
import {
  HYBRID_DEFAULT_WORLD,
  SCENE_WORLDS,
  normaliseHybridWorld,
  worldNoteText,
  worldOfLayer,
  worldForModule,
} from '../app/worldLayers.js';
import { boxExtendsOutside, contentBoxForWorld, frameHybridContent } from './viewFit.js';
import { MAG_UNIT_LABEL } from '../device/magUnit.js';
import { readUiMemory, rememberHybridFrame, rememberHybridWorld, rememberHeatOpacity, rememberTierFilter, normaliseHybridFrame } from '../app/uiMemory.js';
// Arayüz belleği SIFIRLANDIĞINDA canlı kademe süzgeci de varsayılana döner:
// olay adı tek kaynaktan okunur (ikinci bir "sıfırla" yolu/kuralı yok).
import { UI_MEMORY_CHANGED_EVENT } from '../ui/uiMemoryControl.js';

// ── Sabitler ──

/**
 * HİBRİT görüntü grid çözünürlüğü — TEK kaynak.
 *
 * Çekim kalitesi hükmü "hücre başına kaç piksel" sorusunu bu değerle yanıtlar;
 * analizin kullandığı değerden farklı olsaydı satır yanlış çözünürlük iddia
 * ederdi. Üç çağrı yeri de (analiz · çelişki çözümlemesi · kalite ölçümü) bunu
 * okur.
 */
const HYBRID_GRID_RES = 64;

// ── Durum ──

const panelState = {
  image: null,
  csvLoaded: false,
  analyzing: false,
  // ANALİZ KAYNAĞI: 'image' (ELIC görüntüsü, birincil) ya da 'data' (ölçüm
  // noktaları → veri-yerlisi ızgara). İkisi aynı analiz/çizim yolunu besler.
  source: 'image',
  // `data` kaynağının ÖLÇÜM NOKTALARI (metre): cihaz akışı ya da Veri sekmesi.
  // Dönüşüm tek yerde (`btStream.legacyRowsToMeterPoints` / `state.csvData`).
  dataPoints: [],
  dataLabel: '',
  // Noktaların KAYNAĞI: 'csv' | 'device' | null. CSV kaynağı CANLI izlenir
  // (`syncCsvDataSource`): Veri sekmesinde yeni dosya gelince anlık görüntü
  // eskirdi ve BAŞLAT önceki dosyayı analiz ediyordu. Cihaz akışı kaynağı
  // CSV değişiminden ETKİLENMEZ.
  dataOrigin: null,
  // Aktif CSV/DAT verisinin kimliği (`csvDataStamp`) — değişim tek buradan
  // anlaşılır (nokta sayısı + birim + sınırlar).
  dataStamp: null,
  // Veri değişti ama panel görünmüyordu: dönünce önceki analiz temizlenir.
  displayStale: false,
  lastResult: null,
  allStructures: [],
  // Çekim kalitesi hükmü (`imageQuality.assessCapture` → `refineCapture`):
  // yüklemede kurulur, analizden sonra AYNI satır tazelenir. Ham ölçüm de
  // taşınır (kart `title`ı oradan yazılır) — ikinci bir ölçüm yapılmaz.
  captureQuality: null,
  // Canlı hassasiyet yüzdesi: çubuk oynatılınca güncellenir (`refreshLiveTiers`)
  // ve füzyon sayaçları (özet satırı + 🎯 sayacı) BUNU okur — analiz anının
  // yüzdesi çubukla birlikte eskiyeceği için ikinci bir kaynak tutulmaz.
  sensitivityPercent: 50,
  // Canlı kademe tazelemesinin KARE birleştirmesi (`scheduleLiveTiers`):
  // bekleyen kare kimliği + o karede uygulanacak EN SON yüzde. İkinci bir
  // zamanlama/tampon yolu yok.
  liveTierFrame: null,
  liveTierPending: null,
  // Kademe süzgeci: hangi güç kademesi (güçlü/orta/zayıf) gösterilir. Karar
  // `ui/hybrid/tierFilter.js`te; liste ve 3B sahne onu birlikte okur.
  tierFilter: normaliseTierFilter(null),
  // Analizden gelen TÜM obje satırları (süzgeç bunların üzerinde uygulanır).
  allObjectRows: [],
  // Obje bölümünün işaretleri/sayaçları için analiz bağlamı
  // ({frame, depthFrameM, surface, elicNote, surfaceNote}) — süzgeç değişince
  // bölüm YENİDEN basılır, analiz tekrar koşmaz.
  objectContext: null,
  // Operatörün gördüğü obje satırları (tıklama → 3B odak + kart için saklanır)
  objectRows: [],
  objectCardIndex: null,
  // Zirve hücresi kartı açık mı (ısı kapanınca/analizde kapanır). Obje
  // kartından AYRI tutulur: obje seçimi işaretini bu kart açmaz.
  peakCard: null,
  // Çapraz doğrulama ipuçları: liste satırları + oturumluk kaldırılanlar
  // (yeni analiz listeyi ve işareti sıfırlar).
  hints: [],
  dismissedHints: new Set(),
  // Isı görünümü sahnede uygulandı mı (yüzey yoksa durum notu bunu söyler).
  supportViewApplied: true,
  debounceTimer: null,
  // Şüpheli çözümlemesi (CSV ölçüm alanı) — image grid pahalı olduğu için önbelleğe alınır
  imageGrid: null,
  arbitration: null,
  arbKey: null,
  arbTimer: null,
};

/** Kararın yazımı `ui/main.js` tarafından bağlanır (`applyStructureVerdict`). */
let verdictWriter = null;
/** HİBRİT doğrulama turu — tembel kurulur, kural `ui/ui/labelTour.js`te. */
let structureTour = null;
/** Tur durumu: bölüm her yeniden basıldığında buradan geri yazılır. */
let tourSnapshot = { active: false, text: "" };

/** Karar yazıldığında `main.js` bu olayı yayar (iki sekme aynı kaydı gösterir). */
export { STRUCTURE_LABEL_EVENT } from "./structureEvents.js";
/** Bir yüzey turu başladığında yayılır — iki tur aynı tuşları okumaz. */
export { STRUCTURE_TOUR_EVENT } from "./structureEvents.js";

// ── Hizalama Durumu ──
let clickAlignActive = false;

// ── Metraj çerçevesi (en × boy, metre) ──
// Yapı ölçüsü KARE havuz boyutundan değil, operatörün girdiği çerçeveden
// hesaplanır: dikdörtgen saha (ör. 44 × 22 m) yanlış ölçülmesin. Boş bırakılırsa
// havuz boyutu (kare) kullanılır — eski davranış korunur; son kullanılan değer
// ARAYÜZ BELLEĞİNDE hatırlanır (tek kaynak: `ui/app/uiMemory.js`, sekme ve sağ
// panel katlanmalarıyla aynı kayıt).
const FRAME_STORE_KEY = 'votex.hybrid.frame.v1';

/**
 * Kayıtlı çerçeveyi oku: arayüz belleği → (varsa) eski sürümün kendi anahtarı,
 * bir kez belleğe TAŞINARAK. Yazma tek yoldan gider (`storeFrame`).
 */
function loadStoredFrame() {
  const memory = readUiMemory();
  if (memory.hybridFrame) return memory.hybridFrame;
  let legacy = null;
  try {
    legacy = normaliseHybridFrame(JSON.parse(localStorage.getItem(FRAME_STORE_KEY) || 'null'));
  } catch {
    legacy = null;
  }
  if (!legacy) return null;
  rememberHybridFrame(legacy);
  return legacy;
}

/**
 * Çerçeveyi hatırla — YALNIZ operatör tercihi.
 *
 * Veriden türetilen çerçeve bir tercih değildir: kaydedilirse yeni bir veri
 * yüklendiğinde eski sahanın ölçüsü dayatılır. Havuz yedeği de kaydedilmez
 * (eski davranış).
 */
function storeFrame(frame) {
  const isPreference = frame && (frame.source === 'operator' || frame.source === 'mixed');
  rememberHybridFrame(
    isPreference ? { widthM: frame.widthM, lengthM: frame.lengthM } : null
  );
}

/**
 * HİBRİT'in okuyacağı ÖLÇÜLÜ ELIC kanıtı (yapılar + plan ölçüsü + görünüm).
 *
 * Karar TEK yerde (`elicScope`): `state.surfaceState` GÖRÜNTÜ sekmesinin son
 * analizidir; HİBRİT kendi görüntüsünü değiştirdiğinde o analiz ÖNCEKİ kareye
 * aittir. Bu durumda yapılar listeye/sahneye eklenmez ve sebep yazılır. Eleme
 * yalnız KANIT varsa (iki ad da okunuyorsa) yapılır — ad okunamıyorsa mevcut
 * davranış korunur (uydurma eleme yok).
 *
 * @returns {{structures: Object|null, extent: Object|null, sideView: boolean,
 *   note: string, own: boolean}} — `own=false`: yapılar bu kareye AİT DEĞİL
 */
function elicEvidence() {
  const scope = elicScope({ surface: state.surfaceState, imageName: panelState.image?.votexName });
  const surface = scope.own ? state.surfaceState : null;
  return {
    structures: surface?.structures || null,
    extent: surface ? elicPlanExtent(surface) : null,
    sideView: (surface?.viewMode || surface?.view_mode) === 'side',
    note: scope.note,
    // Kapsam kararı TEK yerde (`elicScope`): CSV/füzyon etiketleri de aynı
    // karara bağlıdır — başka karenin tespitini bu arşiv kaydına yazmayız.
    own: scope.own,
  };
}

/** Havuz boyutu (derinlik/gösterim çerçevesi) — CSV sekmesindeki tek kaynak. */
function poolFrameValue() {
  return Number(document.getElementById('csv-pool-size')?.value) || 30;
}

/**
 * Metre olduğu KANITLANMIŞ veri sınırları.
 *
 * Birim sözleşmesi geçmemiş CSV'de (unit "") sınırlar ham birimdedir; onları
 * "metre" diye çerçeveye yazmak devasa ölçü üretirdi. Veri modunda noktalar
 * zaten metredir; CSV'de yalnız `appliedCsvUnit` birim verdiyse okunur.
 */
function metricDataBounds() {
  const csv = state.csvData;
  if (csv) {
    // CSV varsa birim KANITI yoksa ham birimdeki sınırlar metre sayılmaz.
    if (!appliedCsvUnit(csv)) return null;
    const b = { xMin: Number(csv.xMin), xMax: Number(csv.xMax), yMin: Number(csv.yMin), yMax: Number(csv.yMax) };
    return [b.xMin, b.xMax, b.yMin, b.yMax].every(Number.isFinite) ? b : null;
  }
  // CSV yok: cihaz akışı noktaları metre uzayındadır.
  return dataPointBounds(panelState.dataPoints);
}

/** Paneldeki en/boy girdilerinden metraj çerçevesini çöz. */
function readFrameFromPanel() {
  return resolveHybridFrame({
    widthRaw: document.getElementById('unified-frame-width')?.value ?? null,
    lengthRaw: document.getElementById('unified-frame-length')?.value ?? null,
    poolSizeM: poolFrameValue(),
    // Girdi boşsa çerçeve HAVUZDAN değil veriden kurulur (havuz 10–100 m'lik
    // gösterim küpüdür; 100 m'ye kırpılınca 6 m'lik tarama dev bir sahaya
    // oturuyordu). Operatör girdisi her zaman veriyi ezer.
    bounds: metricDataBounds(),
  });
}

/** Girdileri yaz (boş = havuz boyutuna dön). */
function setFrameInputs(widthM, lengthM) {
  const w = document.getElementById('unified-frame-width');
  const l = document.getElementById('unified-frame-length');
  if (w) w.value = widthM === null || widthM === undefined ? '' : String(widthM);
  if (l) l.value = lengthM === null || lengthM === undefined ? '' : String(lengthM);
}

/**
 * Çerçeve satırını yaz.
 * @param {string|null} [noteText] — hazır not (ör. veri önerisi başarısız)
 * @param {string|null} [color]
 */
function updateFrameNote(noteText = null, color = null) {
  const el = document.getElementById('unified-frame-note');
  if (!el) return;
  if (noteText) {
    el.textContent = noteText;
    el.style.color = color || 'var(--muted)';
    return;
  }
  const frame = readFrameFromPanel();
  const text = frameNoteText(frame, { poolSizeM: poolFrameValue() });
  el.textContent = text || 'Yapı ölçüsü bu çerçeveden hesaplanır · boş bırakılırsa havuz boyutu (kare) kullanılır.';
  el.style.color = frame.source === 'pool' ? 'var(--muted)' : '#3edc8c';
}

let _frameTimer = null;

/** Çerçeve değişince analizi yenile (yalnız analiz varsa — tekrar ölçüm). */
function scheduleFrameReanalysis() {
  if (_frameTimer) clearTimeout(_frameTimer);
  _frameTimer = setTimeout(() => {
    if ((panelState.image || panelState.dataPoints.length > 0) && !panelState.analyzing && panelState.lastResult) {
      console.log('[UnifiedPanel] Metraj çerçevesi değişti — yeniden ölçülüyor...');
      handleStart();
    }
  }, 350);
}

/**
 * ⇢ Veriden: veri/ füzyon sınırlarını en/boy olarak yaz.
 * Sınırlar metre gibi görünmüyorsa (piksel) DEĞER YAZILMAZ, sebebi söylenir.
 */
function applyFrameFromData() {
  const csv = state.csvData;
  const bounds = csv && Number.isFinite(Number(csv.xMax))
    ? { xMin: csv.xMin, xMax: csv.xMax, yMin: csv.yMin, yMax: csv.yMax }
    : (panelState.lastResult?.fusionBounds || dataPointBounds(panelState.dataPoints));
  applyFrameFromBounds(bounds);
}

/**
 * Sınırlardan çerçeve önerisini uygula (tek yol: «→ Veriden» ve veri
 * yüklemesi aynı kararı okur). Sınır yoksa DEĞER YAZILMAZ.
 * @param {{xMin:number,xMax:number,yMin:number,yMax:number}|null} bounds
 */
function applyFrameFromBounds(bounds) {
  const suggestion = suggestFrameFromBounds(bounds, { poolSizeM: poolFrameValue() });
  if (!suggestion.ok) {
    updateFrameNote(suggestion.note, '#eab308');
    return;
  }
  setFrameInputs(suggestion.widthM, suggestion.lengthM);
  storeFrame(readFrameFromPanel()); // öneriyi kabul etmek = tercih
  updateFrameNote();
  scheduleFrameReanalysis();
}

// ── Analiz kaynağı: Görüntü (ELIC) ↔ Veri (ölçüm noktaları) ──
//
// Görüntü birincil kaynaktır. Görüntü YOKKEN ölçüm noktaları aynı analiz
// yolunu besler (`runUnifiedAnalysis.dataPoints` → `dataGrid.buildDataGrid`):
// 2D harita ve 3B yüzey aynı hücrelerden çizilir. Panel burada YALNIZ kaynağı
// ve noktaları taşır; ızgara/sınır/not hesabı `dataGrid`te kalır.

/** Kaynak durumunu (radyo + nokta sayısı + not) TEK yerden bas. */
function renderSourceState() {
  const imageRadio = document.getElementById('unified-source-image');
  const dataRadio = document.getElementById('unified-source-data');
  const dataMode = panelState.source === 'data';
  if (imageRadio) imageRadio.checked = !dataMode;
  if (dataRadio) dataRadio.checked = dataMode;

  const status = document.getElementById('unified-data-status');
  if (status) {
    const count = panelState.dataPoints.length;
    if (count === 0) {
      status.textContent = 'Veri seçilmedi — cihaz akışı ya da Veri sekmesinden alın';
      status.style.color = 'var(--muted)';
    } else {
      status.textContent = `${count} nokta · ${panelState.dataLabel || 'veri'}`;
      status.style.color = '#3edc8c';
    }
  }

  const note = document.getElementById('unified-source-note');
  if (note) {
    note.textContent = dataMode
      ? (panelState.lastResult?.dataNote || (panelState.image
        ? 'Görüntü + ölçüm verisi: ELIC ızgarası veri çerçevesine hizalanıp aynı harita/yüzeyde birleşir.'
        : 'Görüntü okunmaz: ölçüm noktalarından ızgara kurulur (2D harita + 3B yüzey).'))
      : 'Görüntü birincil kaynaktır; veri varsa doğrulama olarak kullanılır.';
  }
  updateStartButton();
}

// ── Veri kaynağının kimliği (yeni dosya = yeni analiz) ──

/** `data` kaynağının CSV/DAT olduğu (canlı izlenir). */
const DATA_ORIGIN_CSV = 'csv';
/** `data` kaynağının cihaz akışı olduğu (CSV değişimi bunu EZMEZ). */
const DATA_ORIGIN_DEVICE = 'device';

/**
 * CSV/DAT noktalarını panelin ızgara sözleşmesine çevir (TEK dönüşüm).
 * @param {Object|null} csvData — `state.csvData`
 * @returns {Array<{x:number,y:number,magnetic:number}>}
 */
function csvDataPoints(csvData) {
  const source = Array.isArray(csvData?.points) ? csvData.points : [];
  return source
    .map((p) => ({ x: Number(p?.x), y: Number(p?.y), magnetic: Number(p?.magnetic) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.magnetic));
}

/**
 * Aktif CSV/DAT verisinin KİMLİĞİ.
 *
 * Nokta sayısı + birim + sınırlar: aynı dosyanın birimle yeniden ayrıştırması
 * koordinatları değiştirdiği için O da yeni veridir (aynı damga kalsaydı eski
 * metre varsayımıyla analiz sürerdi). Veri yoksa `null`.
 */
function csvDataStamp(csvData) {
  if (!csvData) return null;
  const n = Number(csvData.pointCount) || (Array.isArray(csvData.points) ? csvData.points.length : 0);
  const unit = String(csvData.unit || '');
  const bounds = [csvData.xMin, csvData.xMax, csvData.yMin, csvData.yMax]
    .map((v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(4) : '-'))
    .join(',');
  return `${n}|${unit}|${bounds}`;
}

/** HİBRİT paneli görünür mü (veri değişimi ekrana ne zaman uygulanacak). */
function isPanelVisible() {
  const panel = document.getElementById('unified-panel');
  return !!panel && panel.offsetParent !== null;
}

/** 2D harita tuvalini boşalt — önceki analizin haritası ekranda kalmaz. */
function clearUnifiedMap() {
  const canvas = document.getElementById('unified-map-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext?.('2d');
  const width = Number(canvas.width) || 0;
  const height = Number(canvas.height) || 0;
  if (ctx && width > 0 && height > 0) ctx.clearRect(0, 0, width, height);
}

/**
 * EKRANDAKİ ANALİZİ KALDIR (yeni girdi geldiğinde).
 *
 * Operatör bulgusu (0.4.350): yeni bir görüntü/CSV/DAT yüklendiğinde ÖNCEKİ
 * analizin 2D haritası, obje listesi ve 3B sahnesi ekranda kalıyordu — yeni
 * girdinin adı/sayısı panelde yazarken harita eski dosyanın sonucuydu, yani
 * "bu dosya böyle çıktı" diye okunuyordu. Temizlik TEK burada yapılır: durum
 * alanları, sonuç yuvaları, 2D tuval ve 3B sahne (cetvel + işaretler dahil,
 * `clearUnifiedScene`) BİRLİKTE kalkar — yarım kalan görünüm bırakılmaz.
 *
 * Harita bölümü gizlenmez, BOŞ kalır ve nedenini yazar: operatör boş haritayı
 * "analiz yok" diye okur (sessiz temizlik de bir bilgi kaybıdır).
 *
 * @param {{note?: string}} [options] — harita üstüne yazılacak dürüst not
 * @returns {boolean} ekranda kaldırılacak bir şey var mıydı
 */
export function invalidateAnalysisDisplay({ note = '' } = {}) {
  // Açık doğrulama turu bu analize aitti: liste/satır kimlikleri baştan kurulur.
  stopHybridTour('newImage');
  const hadResult = !!panelState.lastResult
    || (panelState.allObjectRows?.length || 0) > 0
    || (panelState.hints?.length || 0) > 0;

  panelState.lastResult = null;
  panelState.allStructures = [];
  panelState.allObjectRows = [];
  panelState.objectRows = [];
  panelState.objectContext = null;
  panelState.objectCardIndex = null;
  panelState.peakCard = null;
  panelState.hints = [];
  panelState.dismissedHints = new Set();
  panelState.supportViewApplied = false;

  const resultsEl = document.getElementById('unified-results');
  if (resultsEl) resultsEl.style.display = '';
  for (const id of ['unified-objects', 'unified-stats']) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  }
  const cvEl = document.getElementById('unified-cv-report');
  if (cvEl) { cvEl.style.display = 'none'; cvEl.innerHTML = ''; }
  const edgeStats = document.getElementById('unified-edge-stats');
  if (edgeStats) {
    edgeStats.textContent = note || 'Analiz yok — yeni girdi için BAŞLAT.';
    edgeStats.style.color = '#8ea8b8';
  }

  clearUnifiedMap();
  clearSourceMask();
  renderHintList();

  let sceneCleared = false;
  try {
    sceneCleared = clearUnifiedScene(state.scene);
  } catch (err) {
    console.warn('[UnifiedPanel] Önceki sahne kaldırılamadı:', err?.message || err);
  }
  updateSensitivityCount(panelState.sensitivityPercent);
  renderSupportHeatToggle();
  if (sceneCleared) invalidate();
  return hadResult || sceneCleared;
}

// Temizlik sözleşmesi: HİBRİT sekmesinin sonucu bu fonksiyonla kalkar.
// Girdi yolları (`applyImage`, `syncCsvDataSource`) sözleşmenin kapısından geçer;
// sekmeden çıkış (`rail.setModule`) da aynı fonksiyonu çağırır.
registerAnalysisSurface({
  tab: "hybrid",
  label: "HİBRİT",
  inputLabel: "girdi yüklendi",
  hint: "BAŞLAT ile bu dosyayı çözün.",
  clear: invalidateAnalysisDisplay,
});

/**
 * CSV/DAT kaynağını CANLI tut.
 *
 * `dataPoints` Veri sekmesinden alınan bir ANLIK GÖRÜNTÜDÜR: yeni dosya (ya da
 * birim değişimi) geldiğinde eskiyordu ve BAŞLAT önceki dosyayı analiz ediyordu.
 * Kural: damga (`csvDataStamp`) değiştiyse noktalar YENİ veriden kurulur ve
 * ekrandaki önceki analiz temizlenir — 2D harita/obje listesi/3B sahne yeni
 * dosyanın sonucu değildir. Veri yoksa liste boşalır (uydurma nokta yok).
 * Cihaz akışı kaynağı (`dataOrigin === 'device'`) ELLENMEZ.
 *
 * Panel görünmüyorken yalnız noktalar tazelenir; ekran temizliği `displayStale`
 * ile işaretlenir ve panel görünür olduğunda yapılır (görünmeyen sahnede
 * çizim/temizlik koşmaz).
 *
 * @param {{displayVisible?: boolean|null}} [options]
 * @returns {boolean} noktalar ya da ekran tazelendi mi
 */
export function syncCsvDataSource({ displayVisible = null } = {}) {
  // Analiz sürerken kaynak değişimi sahneyi ayağının altından çekmesin.
  if (panelState.analyzing) return false;
  if (panelState.dataOrigin !== DATA_ORIGIN_CSV) return false;

  const stamp = csvDataStamp(state.csvData);
  const changed = stamp !== panelState.dataStamp;
  if (changed) {
    panelState.dataPoints = csvDataPoints(state.csvData);
    panelState.dataLabel = 'CSV/DAT verisi';
    panelState.dataStamp = stamp;
    panelState.displayStale = true;
  }
  if (!changed && !panelState.displayStale) return false;

  const visible = displayVisible === null ? isPanelVisible() : !!displayVisible;
  if (!visible) {
    // Nokta sayısı/düğme tazelenir; harita/sahne temizliği görünür olunca.
    renderSourceState();
    updateStartButton();
    return true;
  }

  panelState.displayStale = false;
  // Temizlik sözleşmeden geçer; cümle tek kaynaktan (`analysisNote`).
  clearAnalysisSurface('hybrid', {
    note: state.csvData
      ? analysisNote('hybrid', { input: 'veri yüklendi', hint: 'BAŞLAT ile bu dosyayı çözün.' })
      : 'Veri temizlendi — önceki analiz kaldırıldı.',
  });
  renderSourceState();
  updateStartButton();
  return true;
}

/**
 * Kaynağı seç. Nokta verilmezse mevcut noktalar korunur (radyo değişimi
 * veriyi SİLMEZ; "veri yok" durumu ayrıca yazılır).
 * Dışa açıktır: başsız test kaynak seçimini GERÇEK yoldan koşar.
 *
 * @param {'image'|'data'} source
 * @param {{points?:Array, label?:string, origin?:'csv'|'device'}} [options]
 */
export function setAnalysisSource(source, { points = null, label = "", origin = null } = {}) {
  panelState.source = source === 'data' ? 'data' : 'image';
  if (Array.isArray(points)) {
    panelState.dataPoints = points;
    panelState.dataLabel = label;
    panelState.dataOrigin = origin;
    panelState.dataStamp = origin === DATA_ORIGIN_CSV ? csvDataStamp(state.csvData) : null;
  }
  renderSourceState();
}

/** 📡 Cihaz akışından METRE noktaları (döngüsel import yok: dinamik yükleme). */
async function useDevicePoints() {
  try {
    const mod = await import('../ui/deviceLink.js');
    const points = mod.deviceMeterPoints();
    setAnalysisSource('data', { points, label: 'cihaz akışı', origin: DATA_ORIGIN_DEVICE });
    if (points.length === 0) {
      const status = document.getElementById('unified-data-status');
      if (status) {
        status.textContent = 'Cihaz akışında konumlu ölçüm yok — önce tarama yapın (x/y kolonları gerekli)';
        status.style.color = '#eab308';
      }
      return;
    }
    suggestFrameIfEmpty(dataPointBounds(points));
  } catch (e) {
    const status = document.getElementById('unified-data-status');
    if (status) {
      status.textContent = `Cihaz verisi alınamadı: ${e instanceof Error ? e.message : String(e)}`;
      status.style.color = '#f97316';
    }
  }
}

/**
 * `data` kaynağının ŞU ANKİ noktaları (salt okuma).
 *
 * Kaynak tazeleme kararı ile panelin bastığı sayı AYNI listeyi okur; başsız
 * test de buradan ölçer (ikinci bir sayaç tutulmaz).
 */
export function dataSourcePoints() {
  return panelState.dataPoints;
}

/**
 * 📊 Veri sekmesindeki (CSV/DAT) noktaları veri kaynağı yap.
 * Dışa açıktır: başsız test kaynağı GERÇEK dönüşümle kurar.
 */
export function useCsvPoints() {
  const points = csvDataPoints(state.csvData);
  setAnalysisSource('data', { points, label: 'CSV/DAT verisi', origin: DATA_ORIGIN_CSV });
  if (points.length === 0) {
    const status = document.getElementById('unified-data-status');
    if (status) {
      status.textContent = 'Veri sekmesinde ölçüm yok — önce CSV/DAT yükleyin';
      status.style.color = '#eab308';
    }
    return;
  }
  // Ham birimli CSV'de metre önerisi YAPILMAZ (birim sözleşmesi geçmeden).
  suggestFrameIfEmpty(metricDataBounds());
}

/** Çerçeve alanları BOŞSA veri sınırlarından öner (operatörün girdisini ezmez). */
function suggestFrameIfEmpty(bounds) {
  const width = document.getElementById('unified-frame-width')?.value;
  const length = document.getElementById('unified-frame-length')?.value;
  if (String(width || '').trim() || String(length || '').trim()) return;
  applyFrameFromBounds(bounds);
}

/**
 * KAYITLI HİBRİT görünümünü uygula (arayüz belleği): son seçilen 3B harita
 * dünyası + metraj çerçevesi. Kayıt yoksa ya da kayıtlı dünya bu derlemede
 * tanınmıyorsa sahne DEĞİŞTİRİLMEZ (varsayılan kalır) — uydurma dünya/ölçü yok.
 *
 * Kademe süzgeci de (güçlü/orta/zayıf) TERCİHTİR: kayıtlıysa panel o kararla
 * başlar. Analiz öncesi liste boş olduğu için hiçbir tespit "gizlenmiş"
 * görünmez; süzgeç ilk analizde etki eder.
 *
 * Isı katmanı saydamlığı da tercihtir: kayıtlıysa kaydırıcı/katman o değerle
 * başlar. Kayıt YOKSA canlı tercih DEĞİŞTİRİLMEZ (varsayılana zorlama yok).
 *
 * @returns {{world: string|null, frame: {widthM:number, lengthM:number}|null,
 *   tierFilter: {confirmed:boolean, candidate:boolean, noise:boolean}|null,
 *   heatOpacity: number|null}} uygulananlar
 */
export function restoreHybridMemory() {
  const memory = readUiMemory();
  const world = SCENE_WORLDS.some((w) => w.id === memory.hybridWorld) ? memory.hybridWorld : null;
  if (world) state.hybridWorld = world;
  // Tanınmayan kayıt (ör. kaldırılmış/eski bir dünya kimliği) TEMİZLENİR:
  // bu derlemede karşılığı olmayan "son tercih" saklanmaz; sahne kıpırdamaz.
  else if (memory.hybridWorld) rememberHybridWorld(null);
  const frame = loadStoredFrame();
  if (frame) setFrameInputs(frame.widthM, frame.lengthM);
  updateFrameNote();
  // Kademe süzgeci: yalnız GEÇERLİ kayıt uygulanır (`normaliseHybridTierFilter`
  // yarım/bozuk kaydı `null` yapar) — kayıt yoksa varsayılan kalır, uydurma
  // gizleme üretilmez.
  const tierFilter = memory.hybridTierFilter;
  if (tierFilter) applyTierFilterState(tierFilter);
  // Saydamlık: yalnız GEÇERLİ kayıt uygulanır (biçim doğrulaması `uiMemory`de;
  // aralık/kırpma `gridRender.normaliseHeatOpacity`de) — kayıt yoksa canlı
  // tercih korunur, uydurma değer yazılmaz.
  const heatOpacity = memory.hybridHeatOpacity;
  if (heatOpacity !== null) applyHeatOpacityState(heatOpacity);
  return { world, frame, tierFilter, heatOpacity };
}

// ── Görüntü Yükleme ──

/**
 * Görüntüyü panele uygula: durum, önizleme ve tıklama tuvali.
 *
 * TEK uygulama noktasıdır — birleşik seçim (görüntü + veri), sadece-görüntü
 * düğmesi ve yerel diyalog yolu buradan geçer; üçü ayrışmaz.
 *
 * Dışa açıktır: başsız test "yeni görüntü önceki analizi kaldırır" sözleşmesini
 * bu GERÇEK yoldan ölçer (ikinci bir uygulama noktası yok).
 */
export function applyImage(img) {
  panelState.image = img;
  // Yeni görüntü = görüntü kaynağı seçilir (veri noktaları silinmez; operatör
  // radyoyla geri dönebilir).
  panelState.source = 'image';
  // Yeni görüntü → grid önbelleği ve çözümleme sonucu geçersiz
  panelState.imageGrid = null;
  panelState.arbitration = null;
  panelState.arbKey = null;

  // Yeni görüntü ÖNCEKİ analizi geçersiz kılar: 2D harita, obje listesi ve 3B
  // sahne eski karenin sonucuydu; yeni görüntüyle birlikte ekranda kalınca
  // "bu karenin analizi" gibi okunuyordu (operatör bulgusu).
  clearAnalysisSurface('hybrid', {
    note: analysisNote('hybrid', { input: 'görüntü yüklendi', hint: 'BAŞLAT ile bu kareyi çözün.' }),
  });

  // Şerit/harita çerçevesi bu görüntüden ÖLÇÜLÜR; tıklama noktaları önceki
  // görüntünün pikseline aitti, bu yüzden hizalama da geçersizdir.
  const frame = frameForImage(img);
  setClickAlignImage(img);
  state.manualAligner = null;
  updateAlignQualityUI();

  const status = document.getElementById('unified-image-status');
  if (status) {
    status.textContent = `${img.width}×${img.height} piksel · ${frame.note}`;
    // Ölçüm yapılamadıysa yeşil "tamam" rengi YAZILMAZ: operatör varsayılana
    // düşüldüğünü görür (sessiz varsayım yok).
    status.style.color = frame.source === 'detected' ? '#3edc8c' : '#eab308';
  }

  const preview = document.getElementById('unified-preview');
  if (preview) preview.style.display = '';

  const canvas = document.getElementById('unified-image-canvas');
  if (canvas) {
    canvas.width = Math.min(300, img.width);
    canvas.height = Math.min(150, img.height);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  // Maske katmanı görüntü tuvaliyle AYNI bitmap boyutundadır (ikisi de CSS
  // width:100%) — önizleme pikseli görüntüyle hizalanır. Yeni görüntüde eski
  // maske ve sayacı temizlenir (önceki analizin sınıfları yeni görüntüye ait değil).
  const maskCanvas = document.getElementById('unified-mask-canvas');
  if (maskCanvas && canvas) {
    maskCanvas.width = canvas.width;
    maskCanvas.height = canvas.height;
  }
  clearSourceMask();

  // Çekim kalitesi: yapısal ölçüm BURADA (analizden önce) yapılır — fark
  // edilmesi gereken şey analizin çıktısı değil, girdinin kendisi. Ölçüm
  // çerçeveyi yeniden hesaplamaz: `frameForImage` ile aynı çerçeve geçirilir.
  clearCaptureQuality();
  panelState.captureQuality = assessCapture(measureCapture(img, { frame, gridRes: HYBRID_GRID_RES }));
  renderCaptureQuality();

  updateStartButton();
  console.log(`[UnifiedPanel] Image yüklendi: ${img.width}×${img.height}`);
}

/**
 * Görüntü kartındaki KAYNAK MASKESİ: eşleşen ve eşik dışı pikseller görüntünün
 * üstüne bindirilir (zemin saydamdır, alttaki görüntü okunur) ve sayaç satırı
 * "kaç piksel sayıldı, kaçı eşiğe takıldı" sorusunu yanıtlar.
 *
 * Sınıflama burada YAPILMAZ: maske `extractMagneticGrid` çıktısıdır, sayıları ve
 * metni `sourceMask` üretir. Analiz görüntüsü/sayacı yoksa katman gizlenir.
 *
 * @param {Object} result — `runUnifiedAnalysis` çıktısı
 */
function renderSourceMask(result) {
  const overlay = document.getElementById('unified-mask-canvas');
  const note = document.getElementById('unified-mask-note');
  if (!overlay || !note) return;

  const counts = result?.maskCounts || result?.imageStats?.maskCounts || null;
  const mask = result?.sourceMask || null;
  const text = maskRowText(counts, { matchThreshold: result?.sensitivityParams?.matchThreshold });
  const buffer = mask && overlay.width > 0 && overlay.height > 0
    ? maskPreviewBuffer(mask.data, {
      width: mask.width,
      height: mask.height,
      outWidth: overlay.width,
      outHeight: overlay.height,
    })
    : null;

  if (!buffer || !text) {
    clearSourceMask();
    return;
  }

  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  const imageData = ctx.createImageData
    ? ctx.createImageData(buffer.width, buffer.height)
    : new ImageData(buffer.width, buffer.height);
  imageData.data.set(buffer.rgba);
  ctx.putImageData(imageData, 0, 0);

  note.style.display = '';
  // İki satır: (1) sınıf sayaçları, (2) eşik dışı KÜMELERİ — en sık neden ilk
  // sırada. Gerekçe ölçümden gelir (`rejectedReasonText`); eşik dışı piksel
  // yoksa ikinci satır HİÇ yazılmaz (uydurma gerekçe yok).
  const reason = rejectedReasonText(result?.rejectedProfile);
  note.textContent = [`${text} · ${MASK_LEGEND}`, reason].filter(Boolean).join('\n');

  // AYNI çekim satırı içerik kanıtıyla tazelenir (ikinci bir satır açılmaz).
  renderCaptureQuality(result);
}

/**
 * Çekim kalitesi satırını bas (TEK basım yolu).
 *
 * `result` verilirse hüküm analizin içerik kanıtıyla (eşleşme oranı) tazelenir;
 * verilmezse yüklemede ölçülen yapısal hüküm basılır. Metin/sözcük/renk
 * `imageQuality`ten okunur — buraya eşik ya da cümle kopyalanmaz.
 *
 * @param {Object} [result] — `runUnifiedAnalysis` çıktısı
 */
function renderCaptureQuality(result) {
  const el = document.getElementById('unified-image-quality');
  if (!el) return;

  let assessment = panelState.captureQuality;
  if (result) {
    assessment = refineCapture(assessment, captureEvidenceFrom(result));
    panelState.captureQuality = assessment;
  }

  const text = captureQualityText(assessment);
  if (!text) { clearCaptureQuality(); return; }
  el.textContent = text;
  el.title = captureQualityDetailText(assessment);
  el.style.display = '';
  el.style.color = CAPTURE_VERDICT_COLORS[assessment.verdict] || '';
}

/** Çekim kalitesi satırını gizle (yeni görüntü, ölçülemeyen kare). */
function clearCaptureQuality() {
  const el = document.getElementById('unified-image-quality');
  if (!el) return;
  el.style.display = 'none';
  el.textContent = '';
  el.removeAttribute('title');
}

/** Maske katmanını ve sayaç satırını kaldır (yeni görüntü, maskesiz analiz). */
function clearSourceMask() {
  const overlay = document.getElementById('unified-mask-canvas');
  const note = document.getElementById('unified-mask-note');
  if (overlay) {
    const ctx = overlay.getContext('2d');
    if (ctx?.clearRect) ctx.clearRect(0, 0, overlay.width, overlay.height);
  }
  if (note) {
    note.style.display = 'none';
    note.textContent = '';
  }
}

/** Yükleme hatasını görüntü kartına ve durum satırına yaz (tek yer). */
function showLoadError(err) {
  console.error('[UnifiedPanel] Yükleme hatası:', err);
  const message = err?.message || String(err);
  const status = document.getElementById('unified-image-status');
  if (status) { status.textContent = 'Hata: ' + message; status.style.color = '#ff6a4a'; }
  setLoadNote(`⚠ ${message}`, '#ff6a4a');
}

/** HİBRİT yükleme durum satırı. */
function setLoadNote(text, color = 'var(--muted)') {
  const note = document.getElementById('unified-load-status');
  if (!note) return;
  note.textContent = text;
  note.style.color = color;
}

/** Dosya girdisini yerel diyalogla eşleştirilemeyen yollarda kullan. */
function openFileInput(id, onFiles) {
  const input = document.getElementById(id);
  if (!input) return;
  input.onchange = async () => {
    const files = Array.from(input.files || []);
    input.value = ''; // aynı dosya yeniden seçilebilsin
    if (files.length) await onFiles(files);
  };
  input.click();
}

// ── Birleşik Yükleme (görüntü + veri) ──

/**
 * Görüntü ve veri dosyalarını AYNI anda yükle.
 *
 * Görüntü panel görüntüsüne, veri (.csv/.dat) CSV VERİ sekmesinin kendi
 * akışına (`loadDataFiles`: parse → ısı haritası → dilim analizi →
 * `autoAnalyzeCsv`) gider. İki yükleme birbirini beklemez (Promise.all) ve
 * panel tek satırda ikisinin sonucunu birlikte söyler. Tanınmayan uzantı
 * sessizce yutulmaz.
 *
 * @param {{files?:File[], picked?:Array}} input — tarayıcı dosyaları veya yerel diyalog çıktısı
 * @returns {Promise<{images:number, data:number, pointCount:number}>}
 */
async function loadHybridInputs({ files = null, picked = null } = {}) {
  let images;
  let data;
  let ignored = [];
  if (picked) {
    // Yerel diyalog: içerik hazır gelir (görüntü = data URL, veri = metin).
    const all = Array.from(picked || []);
    images = all.filter(p => p.kind === 'image');
    data = all.filter(p => p.kind !== 'image');
  } else {
    const split = splitHybridInputs(Array.from(files || []));
    images = split.images;
    data = split.data;
    ignored = split.ignored;
  }

  if (!images.length && !data.length) {
    setLoadNote(hybridLoadNote({ ignored }), '#eab308');
    return { images: 0, data: 0, pointCount: 0 };
  }

  setLoadNote(`⏳ Yükleniyor: ${images.length} görüntü + ${data.length} veri dosyası...`, '#8ea8b8');

  const [imageCount, dataResult] = await Promise.all([
    (async () => {
      if (!images.length) return 0;
      try {
        // Panel TEK görüntü tutar: birden fazla seçilirse son görüntü aktif olur;
        // satırda kaç tanesinin yüklendiği yazar (sessizce yutulmaz).
        let last = null;
        for (const item of images) {
          last = picked
            ? await loadImageFromDataUrl(item.content, item.fileName || item.file_name || 'image')
            : await loadImageFromFile(item);
        }
        if (last) applyImage(last);
        return images.length;
      } catch (err) {
        showLoadError(err);
        return 0;
      }
    })(),
    (async () => {
      if (!data.length) return { count: 0, points: 0 };
      const entries = picked
        ? data.map(p => ({ name: p.fileName || p.file_name || null, content: p.content }))
        : data;
      const datasets = await loadDataFiles(entries);
      if (datasets.length) checkCsvStatus();
      return {
        count: datasets.length,
        points: datasets.length ? (datasets[datasets.length - 1].pointCount || 0) : 0,
      };
    })(),
  ]);

  const loaded = imageCount > 0 || dataResult.count > 0;
  setLoadNote(
    hybridLoadNote({
      imageCount,
      dataCount: dataResult.count,
      pointCount: dataResult.points,
      ignored,
      // Panelde duran kaynak: yeni seçimde o tür yoksa "gerekli" değil "zaten yüklü".
      imageLoaded: !!panelState.image,
      dataLoaded: !!(state.csvData?.points?.length > 0),
    }),
    loaded ? '#3edc8c' : '#eab308',
  );
  updateStartButton();
  return { images: imageCount, data: dataResult.count, pointCount: dataResult.points };
}

/**
 * 📂 Görüntü + Veri: masaüstünde TEK yerel diyalog (çoklu seçim), tarayıcıda
 * HTML dosya girdisi. `pick_hybrid_inputs` dosyaları uzantısına göre sınıflar.
 */
async function handleHybridPick() {
  if (isTauriRuntime()) {
    try {
      const picked = await pickHybridInputs();
      if (!picked || !picked.length) return; // kullanıcı iptal etti
      await loadHybridInputs({ picked });
    } catch (err) {
      showLoadError(err);
    }
    return;
  }
  await openFileInput('unified-files-input', (files) => loadHybridInputs({ files }));
}

/** 📷 Sadece görüntü — masaüstünde yerel diyalog, tarayıcıda HTML girdisi. */
async function handleImagePick() {
  if (isTauriRuntime()) {
    try {
      const picked = await pickImageFile();
      if (!picked) return;
      const url = picked.imageBase64 || picked.image_base64;
      if (!url) { showLoadError(new Error('Görüntü verisi boş')); return; }
      applyImage(await loadImageFromDataUrl(url, picked.fileName || picked.file_name || 'image'));
      setLoadNote(hybridLoadNote({
        imageCount: 1,
        dataLoaded: !!(state.csvData?.points?.length > 0),
      }), '#3edc8c');
    } catch (err) {
      showLoadError(err);
    }
    return;
  }
  await openFileInput('unified-image-input', async (files) => {
    try {
      applyImage(await loadImageFromFile(files[0]));
      setLoadNote(hybridLoadNote({
        imageCount: 1,
        dataLoaded: !!(state.csvData?.points?.length > 0),
      }), '#3edc8c');
    } catch (err) {
      showLoadError(err);
    }
  });
}

/** 📊 Sadece veri (CSV/DAT) — CSV VERİ sekmesinin kendi akışından yüklenir. */
async function handleDataPick() {
  const load = async (entries) => {
    const before = Number(state.csvData?.pointCount) || 0;
    const datasets = await loadDataFiles(entries);
    checkCsvStatus();
    if (datasets.length) {
      const points = datasets[datasets.length - 1].pointCount || 0;
      setLoadNote(hybridLoadNote({
        dataCount: datasets.length,
        pointCount: points,
        imageLoaded: !!panelState.image,
      }), '#3edc8c');
    } else {
      setLoadNote(`⚠ Veri okunamadı${before ? ` (önceki ${before} nokta korunuyor)` : ''}`, '#eab308');
    }
    updateStartButton();
  };

  if (isTauriRuntime()) {
    try {
      const picked = await pickCsvFile();
      if (!picked) return;
      await load([{ name: picked.fileName || picked.file_name, content: picked.content }]);
    } catch (err) {
      showLoadError(err);
    }
    return;
  }
  await openFileInput('unified-data-input', load);
}

/** Sürükle-bırak: tarayıcı yolu (masaüstünde yerel diyalog birincildir). */
function bindHybridDrop() {
  const zone = document.getElementById('unified-sources');
  if (!zone || zone.dataset.dropBound === '1') return;
  zone.dataset.dropBound = '1';
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    zone.classList.add('dragover');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove('dragover');
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) await loadHybridInputs({ files });
  });
}

// ── CSV Durumu ──

let csvStatusTimer = null;

function checkCsvStatus() {
  // DOM'suz bağlam (test/worker teardown'ı): poller ateşlenirse çökmemeli.
  // 20 yakıcı yükü altında kapanmış ortamda bu satır tüm koşumu kırmızıya
  // çeviriyordu (`ReferenceError: document is not defined` — rapor §18).
  if (typeof document === 'undefined') return false;
  const panel = document.getElementById('unified-panel');
  const visible = !!panel && panel.offsetParent !== null;
  // Veri kaynağı CANLI izlenir: yeni CSV/DAT (ya da birim yeniden ayrıştırması)
  // gelince eski noktalarla analiz yapılmaz ve ekrandaki önceki sonuç kalkar.
  // Panel görünmüyorsa noktalar yine tazelenir, ekran temizliği dönüşte yapılır.
  syncCsvDataSource({ displayVisible: visible });
  // Panel görünmüyorken periyodik kontrol boşa çalışmasın
  if (!visible) return false;

  const csvData = state.csvData;
  if (csvData && csvData.points && csvData.points.length > 0) {
    panelState.csvLoaded = true;

    const status = document.getElementById('unified-csv-status');
    if (status) {
      status.textContent = `${csvData.pointCount} nokta`;
      status.style.color = '#3edc8c';
    }

    updateStartButton();
    return true;
  }
  return false;
}

// ── Buton Durumu ──

function updateStartButton() {
  const btn = document.getElementById('btn-unified-start');
  if (!btn) return;

  // VERİ kaynağı: görüntü gerekmez — ölçüm noktaları ızgarayı kurar. Görüntü
  // de yüklüyse aynı turda birleşir (`data+image`), düğme bunu söyler.
  if (panelState.source === 'data') {
    const count = panelState.dataPoints.length;
    btn.disabled = count === 0;
    btn.textContent = count > 0
      ? (panelState.image
        ? `🚀 BAŞLAT (Görüntü + Veri · ${count} nokta)`
        : `🚀 BAŞLAT (Veri · ${count} nokta)`)
      : '📡 Veri Gerekli (cihaz akışı / Veri sekmesi)';
    return;
  }

  if (panelState.image && panelState.csvLoaded) {
    btn.disabled = false;
    btn.textContent = '🚀 BAŞLAT (Image + CSV)';
  } else if (panelState.image) {
    btn.disabled = false;
    btn.textContent = '🚀 BAŞLAT (Sadece Image)';
  } else {
    btn.disabled = true;
    btn.textContent = '📷 Image Gerekli';
  }
}

// ── Analiz ilerlemesi (worker mesajları) ──
//
// Grid çıkarımı AYRI İŞ PARÇACIKTA koşar (`gridWorkerClient`): worker her
// aşamada/satır bloğunda mesaj yollar, panel bunu çubuk + etiket + yüzde olarak
// basar. Ana iş parçacığı meşgul olmadığı için çubuk GERÇEKTEN akar — donmuş
// bir gösterge değildir. Worker kurulamazsa olaylar `mode:'inline'` gelir ve
// not "ana iş parçacığı" der (dürüst beyan).
let progressHideTimer = null;

/** Gelen aşama olayını bas (yüzde/metin `analysisProgress`ten). */
function writeAnalysisProgress(event = {}) {
  const wrap = document.getElementById('unified-progress');
  if (!wrap) return;
  const percent = Math.max(0, Math.min(100, Number(event.percent) || 0));
  wrap.style.display = 'block';
  wrap.setAttribute('aria-valuenow', String(Math.round(percent)));
  wrap.setAttribute('aria-valuetext', progressText({ ...event, percent }));

  const bar = document.getElementById('unified-progress-bar');
  if (bar) bar.style.width = `${percent}%`;
  const pct = document.getElementById('unified-progress-pct');
  if (pct) pct.textContent = `%${Math.round(percent)}`;
  const label = document.getElementById('unified-progress-label');
  if (label) label.textContent = event.label || 'Analiz';
  const note = document.getElementById('unified-progress-note');
  if (note) {
    // Yol bilinmiyorsa (ör. hata) iş parçacığı iddiası YAZILMAZ.
    note.textContent = [event.note, analysisThreadText(event.mode)].filter(Boolean).join(' · ');
  }

  // Yeni analiz başlarken gizleme sayacı iptal (eski sonuç yeni çubuğu kapatmasın).
  if (progressHideTimer) { clearTimeout(progressHideTimer); progressHideTimer = null; }
}

/** Analizi %100'de bitir; birkaç saniye sonra çubuğu kaldır. */
function finishAnalysisProgress(result = null) {
  writeAnalysisProgress({
    stage: 'done',
    label: 'Tamamlandı',
    percent: 100,
    note: Number.isFinite(Number(result?.elapsed)) ? `${Math.round(result.elapsed)} ms` : '',
    mode: result?.analysisMode,
  });
  if (progressHideTimer) clearTimeout(progressHideTimer);
  progressHideTimer = setTimeout(() => {
    const wrap = document.getElementById('unified-progress');
    if (wrap) wrap.style.display = 'none';
    progressHideTimer = null;
  }, 4000);
}

// ── Tek Başlatma ──

async function handleStart() {
  // BAŞLAT önceki dosyayı analiz ETMEZ: CSV kaynağı değişmişse noktalar burada
  // tazelenir (ekran temizliği de aynı yoldan yapılır).
  syncCsvDataSource({ displayVisible: true });
  const dataMode = panelState.source === 'data';
  const dataReady = dataMode && panelState.dataPoints.length > 0;
  if (panelState.analyzing) return;
  if (!dataReady && !panelState.image) return;

  const btn = document.getElementById('btn-unified-start');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Analiz...'; panelState.analyzing = true; }

  try {
    // Parametreleri topla
    // Veri modunda Veri sekmesi noktaları KARIŞMAZ: aynı ölçümleri ikinci
    // kaynak gibi sokmak (hizalama/füzyon) kopya sayım olurdu.
    const csvPoints = dataMode ? [] : (state.csvData?.points || []);
    const csvStructures = dataMode ? null : (state.csvStructures || null);

    // Çapraz doğrulama eşiklerini oku
    const cvThresholds = {
      matchDistance: Number(document.getElementById('cv-match-dist')?.value) || 3,
      depthDiff: Number(document.getElementById('cv-depth-diff')?.value) || 2,
      magneticDiff: Number(document.getElementById('cv-magnetic-diff')?.value) || 150,
    };

    const sensitivityVal = Number(document.getElementById('unified-sensitivity-slider')?.value || 50);
    const sensitivityParams = calculateSensitivityParameters(sensitivityVal);

    // Metraj çerçevesi (en × boy) panelden okunur ve hatırlanır; havuz boyutu
    // derinlik/gösterim çerçevesi olarak kalır.
    const poolSizeM = poolFrameValue();
    const frame = readFrameFromPanel();
    storeFrame(frame);
    // ELIC kapsamı BİR kez çözülür (sahne + liste aynı kanıtı okur).
    const elic = elicEvidence();

    const options = {
      csvWeight: Number(document.getElementById('unified-csv-weight')?.value) || 70,
      soilType: document.querySelector('input[name="soil-profile"]')?.value || 'loam',
      poolSizeM,
      // Metraj çerçevesi (en × boy): ölçü ve 3B yerleşim bundan hesaplanır.
      // DERİNLİK ekseni havuz boyutuna bağlanmaz: varsayılan 10 m, ölçülen en
      // derin obje/ipucu onu aşarsa `frameScale.resolveHybridDepth` ile uzar
      // (havuz 100 m'ye ayarlıyken sahne 100 m derin görünüyordu).
      frameWidthM: frame.widthM,
      frameLengthM: frame.lengthM,
      gridRes: HYBRID_GRID_RES,
      ntRange: 500,
      scene: state.scene,
      showHints: true,
      cvThresholds,
      manualAligner: state.manualAligner || null,
      sensitivityPercent: sensitivityVal,
      sensitivityParams,
      // Ölçülü ELIC yapıları (`surfaceState.structures`) ve görüntü haritasının
      // plan ölçüsü: metraj çerçevesine taşınıp 3B sahnede çizilirler, böylece
      // obje listesinin ELIC satırları da "3B'de odakla" diyebilir. Kapsam
      // kararı TEK yerde: `elicEvidence()` (başka kareye aitse geçmez).
      elicStructures: elic.structures,
      elicExtent: elic.extent,
      elicSideView: elic.sideView,
      // Aşama ilerlemesi: worker mesajları + analiz içi aşama olayları.
      onProgress: writeAnalysisProgress,
    };

    // Tek analiz
    const result = await runUnifiedAnalysis({
      // Görüntü VERİ modunda da geçirilir: iki kaynak aynı çerçevede birleşir
      // (`data+image`). Tek başına veri modunda `panelState.image` zaten null.
      image: panelState.image,
      csvPoints,
      csvStructures,
      // Veri kaynağı: noktalar METRE uzayında; ızgara/pay hesabı analizde.
      dataPoints: dataMode ? panelState.dataPoints : null,
      options,
    });

    finishAnalysisProgress(result);
    panelState.lastResult = result;
    panelState.allStructures = result.allStructures || result.structures || [];
    updateSensitivityCount(sensitivityVal);

    // Sonuçları göster
    showResults(result);

    // Renk-bazlı analiz için orijinal sonucu sakla
    try {
      const { saveOriginalResult, setAnalysisFunction } = await import('../hybrid/colorBasedAnalysis.js');
      saveOriginalResult(result);
      // Analiz fonksiyonunu kaydet (renk değişince tekrar çalıştırılacak)
      setAnalysisFunction(async (_paletteKey) => {
        return await runUnifiedAnalysis({
          image: panelState.image,
          csvPoints,
          csvStructures,
          dataPoints: dataMode ? panelState.dataPoints : null,
          options,
        });
      });
    } catch (e) {
      console.warn('[UnifiedPanel] colorBasedAnalysis hook hatası:', e);
    }

    console.log(`[UnifiedPanel] Tamamlandı (${result.elapsed}ms)`);
  } catch (err) {
    // Hata sessizce yutulmaz: çubuk donmuş gibi kalmasın, sebep yazılır.
    writeAnalysisProgress({ stage: 'done', label: 'Analiz hatası', percent: 0, note: String(err?.message || err) });
    console.error('[UnifiedPanel] Analiz hatası:', err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🚀 BAŞLAT'; panelState.analyzing = false; }
  }
}

// ── 3B harita görünümü (tek ölçekli sahne) ──
//
// HİBRİT sekmesinde sahne TEK ÖLÇEKLİDİR: ELIC görüntü dünyası (harita okuma
// ölçeği), CSV veri dünyası (veri küpü) ve hibrit metraj çerçevesi AYNI ANDA
// çizilirse üst üste binmiş, uyuşmayan ölçekte "üç ayrı 3B harita" görünür.
// Operatör hangi haritayı göreceğini buradan seçer; kural tek kaynaktan gelir
// (ui/app/worldLayers.js → ui/modules/rail.js applyLayerVisibility).

/** Butonları kanonik dünya listesinden üret ve seçiliyi işaretle. */
function renderWorldButtons() {
  const host = document.getElementById('unified-world-buttons');
  if (!host) return;
  const current = normaliseHybridWorld(state.hybridWorld);
  host.innerHTML = SCENE_WORLDS.map((w) => {
    const isActive = w.id === current;
    return `<button type="button" class="mil${isActive ? ' accent' : ''}" data-world="${w.id}" aria-pressed="${isActive}" title="${w.note}">${w.label}</button>`;
  }).join('');
}

/**
 * Seçili görünümün alt notu. Dünyada hiç katman yoksa bu AÇIKÇA söylenir —
 * boş sahne "bozuk" sanılmasın, sayı/katman uydurulmaz.
 */
function updateWorldNote(info = null) {
  const noteEl = document.getElementById('unified-world-note');
  if (!noteEl) return;
  const world = normaliseHybridWorld(state.hybridWorld);
  const drawn = info && info.world === world ? info.drawn : null;
  const base = `${worldNoteText(world)} — aynı anda yalnız bu harita çizilir.`;
  // 3B görünüm değişir AMA liste/2D harita değişmez (ikisi HİBRİT analizinin
  // ürünüdür). Bunu yazmamak, başka haritadayken aynı objeleri "bu haritanın
  // objeleri" diye okutuyordu.
  const scope = world === HYBRID_DEFAULT_WORLD
    ? ""
    : " Obje listesi ve 2D harita HİBRİT analizine aittir (bu haritanın objeleri değil).";
  noteEl.textContent = drawn === 0 ? `${base}${scope} Bu görünümde çizilen katman yok.` : `${base}${scope}`;
}

/**
 * Kamerayı seçilen dünyanın ÇİZİLEN içeriğine göre kur.
 *
 * Kural TEK kaynaktır: `viewFit.frameHybridContent` (dünyalar farklı
 * ölçeklerde, kadraj da içeriğin köşelerinden ve görüntü oranından türetilir).
 * Buradaki kural eskiden yalnız `span × 2` idi: cetvel ve sahne içi künye plan
 * çerçevesinin dışına taştığı için küçük çerçevede kadraj dışında kalıyorlardı
 * (ölçüldü: 10 × 10 m'de künye x −1.23…−0.48 NDC).
 *
 * @returns {boolean} kadraj kuruldu mu (içerik yoksa kamera kıpırdamaz)
 */
function frameWorldView(world) {
  if (!state.scene || !state.camera) return false;
  const info = frameHybridContent({
    camera: state.camera,
    controls: state.controls,
    root: state.scene,
    world,
  });
  if (!info.fitted) return false;
  state.controls?.update?.();
  invalidate();
  return true;
}

/**
 * Katman aç/kapa çizilen içeriği değiştirdi → kadrajı YALNIZ gerekirse kur.
 *
 * Kadraj ÇİZİLEN katmanlardan türetilir (`viewFit.contentBoxForWorld` yalnız
 * görünür nesneleri sayar), bu yüzden ipucu/derinlik katmanı sonradan açılınca
 * yeni çizilen içerik eski kadrajın DIŞINDA kalabiliyordu — ölçüldü: ipuçları
 * gizliyken kurulan kadrajda 20 m derinliğindeki ipucunun topu ve kılavuz
 * çizgisi kutunun 10.85 m altında, kenardaki top 0.72 m yanında kalıyordu.
 *
 * Kamera her aç/kapada oynatılmaz: içerik BÜYÜDÜYSE (yeni kutu eskisinin
 * dışına taşıyorsa) tazelenir; küçülünce/yoksa hiçbir şey yapılmaz, böylece
 * operatörün zoom/çeyrek ayarı boşuna ezilmez. Ölçüm yapılamıyorsa kamera
 * KIPIRDAMAZ (kural: ölçemediğin şeyi uydurma).
 *
 * @param {string|null} world — ÇİZİLEN dünya (rail.applyLayerVisibility kararı)
 * @param {THREE.Box3|null} beforeBox — değişimden ÖNCEKİ görünür içerik kutusu
 * @returns {boolean} kadraj yeniden kuruldu mu
 */
function refitIfContentGrew(world, beforeBox) {
  if (!state.scene || !world || !beforeBox) return false;
  const after = contentBoxForWorld(state.scene, world);
  if (!boxExtendsOutside(after, beforeBox)) return false;
  return frameWorldView(world);
}

/** Çizilen dünyanın ŞU ANKİ görünür içerik kutusu (ölçemezse null). */
function drawnContentBox() {
  if (!state.scene) return null;
  const world = worldForModule(activeModule(), state.hybridWorld);
  return world ? contentBoxForWorld(state.scene, world) : null;
}

// ── Sahne katmanları: çapraz doğrulama ipuçları aç/kapa ──
//
// Sarı toplar (yalnız görüntüde güçlü) ve mor işaretler (konsensüs) hibrit
// sahnenin en kalabalık katmanıdır. Karar TEK kaynaktan gelir: `hintEngine`
// aç/kapa tercihi (araç çubuğundaki İPUÇLARI kutusu ve kayıtlı ayar
// `hints3dVisible` ile aynı). Burada paralel bir görünürlük durumu TUTULMAZ.

/** Katman düğmesini mevcut tercihe göre bas. */
function renderHintToggle() {
  const btn = document.getElementById('unified-hints-toggle');
  const note = document.getElementById('unified-hints-note');
  const on = isHintsVisible();
  if (btn) {
    btn.classList.toggle('accent', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = on ? '🟡 İpuçları açık' : '🟡 İpuçları gizli';
    btn.title = on
      ? 'Sarı/mor ipucu toplarını 3B sahneden kaldır'
      : 'İpucu toplarını 3B sahnede göster';
  }
  if (note) {
    note.textContent = on
      ? 'Sarı toplar: yalnız görüntüde güçlü ipuçları · mor: konsensüs. Kapatınca 3B sahnede çizilmez.'
      : 'İpucu topları 3B sahnede çizilmiyor — göstermek için tıkla.';
  }
}

/** İpucu katmanını aç/kapa — tercih araç çubuğu kutusuyla AYNI. */
async function toggleHintLayer() {
  const on = !isHintsVisible();
  // Kadraj kararı için ÖNCEKİ görünür içerik: ipuçları açılınca kutuyu
  // büyütebilirler (gizliyken kurulan kadraj derin ipucunu kapsamaz).
  const beforeBox = drawnContentBox();
  setHintsVisible(on);
  try {
    await setHints3dVisible(on);
  } catch (e) {
    console.warn('[UnifiedPanel] ipucu tercihi kaydedilemedi:', e?.message || e);
  }
  const info = applyLayerVisibility();
  refitIfContentGrew(info.world, beforeBox);
  renderHintToggle();
}

// ── Sahne katmanı: derinlik düzlemleri (her 5 m) ─────────────
//
// Düzlemler 3B sahnede obje derinliğini okumak içindir; tercih TEK kaynak:
// `targetMarks.setDepthLayersVisible/isDepthLayersVisible`. Grup sahnede
// varsa aç/kapa ANINDA uygulanır (yeniden analiz yok), yoksa tercih saklanır
// ve sonraki çizim onu uygular — durum dürüstçe yazılır.

/** Katman düğmesini mevcut tercihe göre bas. */
function renderDepthLayerToggle() {
  const btn = document.getElementById('unified-depth-layers-toggle');
  if (!btn) return;
  const on = isDepthLayersVisible();
  btn.classList.toggle('accent', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.textContent = on ? '🗂 Katmanlar açık' : '🗂 Katmanlar gizli';
  btn.title = on
    ? 'Her 5 m\'deki yatay derinlik düzlemlerini kaldır'
    : 'Yatay derinlik düzlemlerini göster';
}

/** Katmanları aç/kapa; sahnede çizilecek katman yoksa bunu söyle. */
function toggleDepthLayers() {
  // Düzlemler havuz kutusunun içindedir (yatay, çerçeve genişliğinde) — kadraj
  // yine de aynı kurala bağlanır: yalnız içerik BÜYÜDÜYSE kamera oynar.
  const beforeBox = drawnContentBox();
  const { applied } = setDepthLayersVisible(!isDepthLayersVisible());
  refitIfContentGrew(worldForModule(activeModule(), state.hybridWorld), beforeBox);
  renderDepthLayerToggle();
  const note = document.getElementById('unified-depth-layers-note');
  if (!note) return;
  note.textContent = applied
    ? 'Katmanlar 3B sahnede güncellendi.'
    : 'Sahnede çizilmiş derinlik katmanı yok — analizi çalıştırınca tercih uygulanır.';
}

// ── 2D harita (tek çizim yolu) ──────────────────────────────

/**
 * Sahne içi yüzey künyesinin girdisi: analizin yüzey etiketi + GÜNCEL ısı
 * durumu. Görünüm tek kaynaktan (`isSupportHeatView`) okunur ve aralık çizilen
 * YÜZEYİN ölçümüdür (`result.supportSummary`) — künyeye ikinci bir sayım
 * yazılmaz. Görünüm kapalıyken satır üretilmez (`surfaceBadgeLines`).
 */
function surfaceBadgeInput(ctx) {
  const surface = ctx?.surface || null;
  if (!surface) return null;
  return {
    ...surface,
    heat: {
      active: isSupportHeatView(),
      summary: panelState.lastResult?.supportSummary || null,
    },
  };
}

/**
 * 2D birleşik haritayı çiz. Görünüm kararı (manyetik ↔ destek ısısı) tek
 * kaynaktan (`isSupportHeatView`) gelir; çağrı yerleri analiz sonucu ve görünüm
 * düğmesidir — ikinci bir harita çizimi yok.
 */
function renderUnifiedMap(result) {
  const mapCanvas = document.getElementById('unified-map-canvas');
  if (!mapCanvas || !result) return;
  const mapSize = 320;
  // Harita hücreleri analizin seçtiği TEK dizidir (`result.mapCells`): haritanın
  // rengi, künyesi ve kaynak dökümü aynı hücreleri anlatır. Eski/eksik sonuç
  // nesnesi için füzyon → görüntü sırası yalnız geriye dönük uyumluluk içindir.
  const cells = result.mapCells ?? (result.fusionGrid?.length ? result.fusionGrid : result.imageGrid);
  const drawn = createUnified2DMap(
    cells,
    state.csvData?.points || [],
    mapSize,
    mapSize,
    result.displayRange || 500,
    result.edgeAnalysis,
    {
      gridRes: result.imageStats?.gridRes || result.gridRes,
      bounds: result.fusionBounds,
      // Destek özeti GEÇİLMEZ: künye haritanın kendi hücrelerinden ölçer
      // (`createUnified2DMap`) — `result.supportSummary` yüzeyin (görüntü
      // hücreleri) özetidir ve CSV'li vakada haritanın füzyon hücreleriyle
      // çelişen bir aralık yazardı. Panel notu yüzeyin özetini okur.
      // Kaynak dökümü (görüntü / CSV / füzyon) — not AYNI sayıları okur; panel
      // sayım yapmaz (`unifiedAnalysis.sourceSummary`).
      sourceSummary: result.sourceSummary || null,
    },
  );
  const ctx = mapCanvas.getContext('2d');
  mapCanvas.width = mapSize;
  mapCanvas.height = mapSize;
  ctx.clearRect(0, 0, mapSize, mapSize);
  ctx.drawImage(drawn, 0, 0);
}

// ── Sahne görünümü: manyetik ↔ DESTEK ısı KATMANI (2D harita + 3B yüzey) ──
//
// Tercih ve renk kararı TEK kaynak: `gridRender.setSupportHeatView` +
// `applySupportView`. Panel yalnız çağırır/okur. Isı EKLEMELİ katmandır: taban
// yüzeyin renkleri analizde bir kez yazılır ve burada YENİDEN YAZILMAZ; geçiş
// yalnız katman görünürlüğünü değiştirir. Görünüm değişimi GEOMETRİYE de
// dokunmaz → kadraj kutusu değişmez ve kamera KIPIRDAMAZ; bu yüzden
// `refitIfContentGrew` ÇAĞRILMAZ (ipucu/katman aç-kapasından farkı budur).

/** Görünüm düğmesini, saydamlık kaydırıcısını ve durum notunu bas. */
function renderSupportHeatToggle() {
  const btn = document.getElementById('unified-support-heat-toggle');
  const note = document.getElementById('unified-support-heat-note');
  if (!btn) return;
  const on = isSupportHeatView();
  const opacity = getSupportHeatOpacity();
  btn.classList.toggle('accent', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.textContent = supportViewButtonText(on);
  btn.title = supportViewButtonTitle(on);
  // Kaydırıcı ısı KAPALIYKEN devre dışıdır: yazdığı değer o anda görünmez,
  // açıkken de kayıtlı tercihi gösterir (ikinci bir durum tutulmaz).
  const slider = document.getElementById('unified-heat-opacity');
  if (slider) {
    slider.value = String(Math.round(opacity * 100));
    slider.disabled = !on;
    slider.title = on
      ? 'Isı katmanının saydamlığı — düşürünce manyetik kabartma alttan okunur'
      : 'Isı görünümü kapalı — saydamlık açınca uygulanır';
  }
  const value = document.getElementById('unified-heat-opacity-value');
  if (value) value.textContent = supportHeatOpacityText(opacity);
  if (note) {
    note.textContent = supportViewNoteText({
      view: on ? 'support' : 'magnetic',
      summary: panelState.lastResult?.supportSummary || null,
      sources: panelState.lastResult?.sourceSummary || null,
      applied: panelState.supportViewApplied !== false,
      opacity,
    });
  }
}

/**
 * Saydamlık kararını UYGULA (katman + düğme/not + kaydırıcı birlikte).
 *
 * `null` / eksik değer VARSAYILANA döner (`normaliseHeatOpacity`), kayıt YAZMAZ.
 * Restore ve sıfırlama bu tek yolu okur — ikinci bir uygulama noktası yazma.
 */
function applyHeatOpacityState(value = null) {
  const opacity = setSupportHeatOpacity(value === null || value === undefined ? null : value);
  applyHeatOpacity(state.scene);
  renderSupportHeatToggle();
  return opacity;
}

/**
 * Arayüz belleği sıfırlandığında saydamlığı VARSAYILANA döndür.
 *
 * Kayıt silindiği için panelde operatörün görmediği bir saydamlık kalmamalı;
 * kayıt YENİDEN YAZILMAZ ("tercih yok" demektir). `votex:ui-memory` olayı aynı
 * fonksiyonu çağırır — kopyasını yazma.
 */
export function resetHeatOpacityToDefault() {
  return applyHeatOpacityState(null);
}

/**
 * Saydamlık kaydırıcısı (yüzde) — yalnız ısı katmanının malzemesini ve kaydı yazar.
 *
 * Geometri, taban renkleri, kadraj ve kamera ELLENMEZ; analiz TEKRAR KOŞMAZ
 * ve 2D harita yeniden çizilmez (harita ısıyı opak çizer: orada kabartma yok).
 */
function setHeatOpacityPercent(percent) {
  const applied = setSupportHeatOpacity(Number(percent) / 100);
  applyHeatOpacity(state.scene);
  // Tercihi YAZ (tek yazma yolu): uygulanan (kırpılmış) değer saklanır.
  rememberHeatOpacity(applied);
  renderSupportHeatToggle();
  invalidate();
  return applied;
}

/** Görünümü değiştir: 3B ısı katmanı aç/kapa + 2D harita tazelenir. */
function toggleSupportHeat() {
  const wasOn = isSupportHeatView();
  const on = setSupportHeatView(!wasOn);
  // Isı kapanınca zirve hücresi kartı da kapanır: vurgulanmayan bir hücrenin
  // kartını açık bırakmak "hâlâ seçili" izlenimi verirdi.
  if (wasOn && panelState.peakCard) closeObjectCard();
  const info = applySupportView(state.scene, on);
  panelState.supportViewApplied = info.applied > 0;
  // Sahne içi künye AYNI geçişte tazelenir: renk artık desteği kodluyor, künye
  // ölçülen aralığı yazsın (kapatınca satır kalkar). Cetvel/işaretler/kamera
  // yeniden kurulmaz — yalnız plaka değişir.
  refreshSurfaceBadge(surfaceBadgeInput(panelState.objectContext || {}));
  renderUnifiedMap(panelState.lastResult);
  renderSupportHeatToggle();
  invalidate();
}

// ── İpucu listesi: tip · güven · derinlik · tıkla-uç · ✕ kaldır ──
//
// Satır biçimi `hybridHints.formatHintRow`'da (saf + testli) durur; panel yalnız
// listeyi basar ve tıklamayı çözer. Satır ↔ sahne eşleşmesi REFERANS iledir
// (`sceneObjectForHint`); sıraya göre tahmin yapılmaz.

/** Satır durumunu (kaldırıldı işareti) ve sayıyı tazele. */
function renderHintList() {
  const host = document.getElementById('unified-hints-list');
  if (!host) return;
  const hints = panelState.hints || [];
  host.innerHTML = formatHintRows(hints, {
    dismissed: (_i, h) => panelState.dismissedHints.has(h),
  });
}

/**
 * Listeden 3B'de o ipucuna uç.
 *
 * Uçuş YALNIZ ÇİZİLEN topa yapılır: ipuçları kapalıysa ya da top sahnede
 * yoksa kamera kıpırdamaz ve durum dürüstçe yazılır (uydurma odak yok).
 */
function focusHint(index) {
  const note = document.getElementById('unified-hints-note');
  const hint = panelState.hints?.[index];
  if (!hint) return;
  if (panelState.dismissedHints.has(hint)) return;
  const obj = sceneObjectForHint(state.scene, hint);
  if (!obj) {
    if (note) note.textContent = 'Bu ipucunun topu 3B sahnede yok — analizi yeniden başlatın.';
    return;
  }
  if (!isObjectDrawn(obj)) {
    if (note) note.textContent = 'İpuçları 3B sahnede çizilmiyor — göstermek için 🟡 düğmesine bas.';
    return;
  }
  const world = new THREE.Vector3();
  obj.getWorldPosition(world);
  const size = HINT_SIZES[hint.type] || 0.9;
  flyCameraTo(world, Math.max(4, size * 3), `İpucu ${index + 1} · ${hintTypeLabel(hint.type)}`);
  document.querySelectorAll('#unified-hints-list .hint-row-wrap').forEach((el) => {
    el.querySelector('.hint-row')?.classList.toggle('active', Number(el.dataset.hintRow) === index);
  });
  if (note) note.textContent = `Odak: ipucu ${index + 1} · ${hintTypeLabel(hint.type)} · ${(Number(hint.depth) || 0).toFixed(1)} m`;
}

/**
 * Tek ipucunu sahneden kaldır (oturumluk; yeni analiz yeniden üretir).
 * Top + halka + derinlik çizgisi birlikte gider. Sahnede bulunamazsa sayı
 * uydurulmaz, "sahnede yok" denir.
 */
function dismissHint(index) {
  const note = document.getElementById('unified-hints-note');
  const hint = panelState.hints?.[index];
  if (!hint) return;
  const removed = removeHintFromScene(state.scene, hint);
  panelState.dismissedHints.add(hint);
  renderHintList();
  if (note) {
    note.textContent = removed > 0
      ? `İpucu ${index + 1} sahneden kaldırıldı (${removed} nesne) — yeni analizde geri gelir.`
      : 'Bu ipucu sahnede bulunamadı (çizilmiyor) — listede kaldırıldı olarak işaretlendi.';
  }
}

/** Liste tıklamaları: ✕ önce, sonra satır (uçuş). */
function bindHintList() {
  const host = document.getElementById('unified-hints-list');
  if (!host || host.dataset.hintListBound === '1') return;
  host.dataset.hintListBound = '1';
  host.addEventListener('click', (ev) => {
    const dismissEl = ev.target.closest?.('[data-hint-dismiss]');
    if (dismissEl && host.contains(dismissEl)) {
      dismissHint(Number(dismissEl.dataset.hintDismiss));
      return;
    }
    const rowEl = ev.target.closest?.('[data-hint-focus]');
    if (rowEl && host.contains(rowEl) && !rowEl.disabled) focusHint(Number(rowEl.dataset.hintFocus));
  });
}

/**
 * 3B harita görünümünü değiştir (HİBRİT paneli).
 *
 * @param {string} world — "hybrid" | "csv" | "elic"
 * @param {{frame?: boolean}} [opts] — kamera yeni dünyaya kurulsun mu
 *   (odak akışında kamera hedefe uçacağı için KAPATILIR)
 * @returns {{world: string|null, drawn: number}}
 */
export function setHybridWorld(world, opts = {}) {
  // Görünüm değişimi kova görünürlüğünü yeniden uygular: bekleyen canlı tazleme
  // varsa ÖNCE uygulanır, yoksa taşınmamış mesh'ler eski kovada görünürdü.
  flushLiveTiers();
  const next = normaliseHybridWorld(world);
  const prev = normaliseHybridWorld(state.hybridWorld);
  state.hybridWorld = next;
  renderWorldButtons();
  const info = applyLayerVisibility();
  updateWorldNote(info);
  if (opts.frame !== false && next !== prev) frameWorldView(next);
  return info;
}

/** Kanonik dünya butonlarını bağla (liste her durumda yeniden çizilebilir). */
function bindWorldSelector() {
  const host = document.getElementById('unified-world-buttons');
  if (!host || host.dataset.worldBound === '1') return;
  host.dataset.worldBound = '1';
  host.addEventListener('click', (ev) => {
    const btn = ev.target.closest?.('[data-world]');
    if (!btn || !host.contains(btn)) return;
    setHybridWorld(btn.dataset.world);
    // Kullanıcının SEÇİMİ hatırlanır: sonraki açılışta aynı dünya geri gelir.
    // Otomatik dünya değişimleri (analiz sonrası metraj dünyasına dönüş, obje
    // odağının görünüm kaydırması) TERCİH DEĞİLDİR — kayda yazılmaz.
    rememberHybridWorld(state.hybridWorld);
  });
  renderWorldButtons();
  updateWorldNote(applyLayerVisibility());
}

// ── Obje satırı → 3B odak + obje kartı ──

/**
 * Satırın kaynak ÖLÇÜM nesnesine karşılık gelen 3B sahne objesini bulur.
 *
 * Eşleşme REFERANS iledir (`userData.structure` / `userData.csvStructure`) —
 * dizideki sıra veya id tahmini yapılmaz, yanlış objeye uçulmaz.
 */
function findObjectForRow(row) {
  const ref = row?.ref;
  if (!ref || !state.scene) return null;
  const roots = [state.scene.getObjectByName('unifiedScene'), state.csvOverlay].filter(Boolean);
  let found = null;
  const visit = (obj) => {
    if (found || !obj) return;
    const ud = obj.userData;
    if (ud && (ud.structure === ref || ud.csvStructure === ref)) { found = obj; return; }
    const kids = obj.children || [];
    for (let i = 0; i < kids.length && !found; i++) visit(kids[i]);
  };
  for (const root of roots) { visit(root); if (found) break; }
  return found;
}

/**
 * Nesnenin görünürlük zinciri açık mı?
 *
 * Seçili 3B harita görünümü başka bir dünyayı gösteriyorsa nesne sahnede
 * durur ama ÇİZİLMEZ; bu durumda odak yapılmaz (görünmeyen mesh'e kamera
 * uçurmak yok).
 */
function isObjectDrawn(obj) {
  let node = obj;
  while (node) {
    if (node.visible === false) return false;
    node = node.parent;
  }
  return true;
}

/**
 * Satırın çizilen 3B nesnesi (görünürlük zinciri açık olan).
 */
function sceneObjectForRow(row) {
  const obj = findObjectForRow(row);
  return obj && isObjectDrawn(obj) ? obj : null;
}

/**
 * Satırın nesnesinin ait olduğu 3B dünya (çizilmiyor olsa da).
 *
 * Katman etiketi `votexLayer` grup kökündedir (ör. `unifiedScene` · `csvOverlay`);
 * bulunan mesh yalnız `structure`/`csvStructure` taşır — bu yüzden ata zinciri
 * yukarı doğru taranır (aynı kural: `ui/viewer/liveProbe.js`).
 */
function worldOfRow(row) {
  let node = findObjectForRow(row);
  while (node && !node.userData?.votexLayer) node = node.parent;
  return node ? worldOfLayer(node.userData.votexLayer) : null;
}

/**
 * Satırın 3B'deki yerini çöz — odak ve harita işareti AYNI çözümlemeyi kullanır
 * (paralel konum hesabı yazma; ikisi ayrılırsa işaret başka yeri gösterir).
 *
 * Çizilen nesne tek yoldan bulunur: sahne objesi `userData.structure` REFERANSI
 * (`sceneObjectForRow` → `findObjectForRow`). Ölçülü ELIC yapılarının ELIC
 * GÖRÜNTÜ dünyasındaki mesh'leri (`state.structureTargets`, `dta` katmanı, kendi
 * harita ölçeği) bu sahnede aranmaz — onların `unifiedScene` içindeki çerçeveye
 * TAŞINMIŞ kopyaları (bkz. `elicStructures.js`) aranır ve bulunur. Hiçbiri
 * yoksa `null` (uydurma yer yok).
 *
 * @param {Object} row — objectRow çıktısı
 * @returns {{id:string|null, position:import('three').Vector3, radiusM:number, where:string}|null}
 */
function resolveObjectAnchor(row) {
  if (!state.scene) return null;
  const obj = sceneObjectForRow(row);
  if (obj) {
    const pos = obj.position.clone();
    obj.getWorldPosition(pos);
    // Kamera yarıçapı ÇİZİLEN ölçüden (çerçeveye taşınmış) okunur — ölçülen
    // değer başka ölçekteyse yanlış mesafeye uçulmaz.
    const drawn = obj.userData?.drawn;
    const w = Number(drawn?.widthM) || Number(row.widthM) || 0;
    const l = Number(drawn?.lengthM) || Number(row.lengthM) || 0;
    return {
      id: null,
      position: pos,
      radiusM: Math.max(w, l, 1.2) * 0.6,
      where: 'birleşik 3B sahne',
    };
  }
  return null;
}

/**
 * Obje satırına 3B'de odaklan.
 *
 * Dışa açıktır çünkü başsız etkileşim testi (`ui/hybrid/__tests__/depthLayerFocus.test.js`)
 * GERÇEK odak yolunu koşar (kamera inişi + katman vurgusu); kopyasını yazma.
 *
 * @param {Object} row — objectRow çıktısı
 * @param {number|null} [index] — listedeki gösterim sırası (başlık numarası için)
 * @returns {{focused:boolean, where:string, reason:string|null, layer?:Object|null}}
 */
export function focusObjectRow(row, index = null) {
  if (!state.camera || !state.controls) {
    return { focused: false, where: '', reason: '3B sahne henüz kurulmadı' };
  }
  let anchor = resolveObjectAnchor(row);
  if (!anchor && activeModule() === 'hybrid') {
    // Satır başka bir 3B dünyada çiziliyor olabilir (hibrit sahne tek ölçek
    // gösterir): görünüm O DÜNYAYA geçirilir, odak yeniden çözülür. Dünyası
    // belli değilse uydurma odak yok — "çizilmiyor" denir.
    const world = worldOfRow(row);
    const shown = worldForModule(activeModule(), state.hybridWorld);
    if (world && world !== shown) {
      setHybridWorld(world, { frame: false });
      anchor = resolveObjectAnchor(row);
    }
  }
  if (!anchor) {
    return { focused: false, where: '', reason: 'bu obje 3B sahnede çizilmiyor' };
  }
  // HUD başlığı listedeki numarayla aynı olmalı (yanlış sıra gösterme).
  const title = index === null ? (row.label || 'OBJE') : objectCardTitle(row, index + 1);
  // Kamera OBJENİN DERİNLİK HİZASINA iner: ölçülen derinlik varsa odak
  // noktasının yüksekliği o derinliğe çekilir ve bakış neredeyse yatay kalır
  // (`heightScale` 0.12) — üstten bakan kamera derinliği yandan göstermez.
  const depthM = Number(row?.depthM);
  const depthKnown = Number.isFinite(depthM);
  const levelPoint = anchor.position.clone();
  levelPoint.y = focusLevelY(row?.depthM, anchor.position.y);
  flyCameraTo(
    levelPoint,
    anchor.radiusM,
    `${title} · ${formatObjectSize(row)}`,
    depthKnown ? { heightScale: FOCUS_LEVEL_HEIGHT_SCALE } : undefined,
  );
  // Katman vurgusu: seçilen objenin katmanını çevreleyen düzlemler belirginleşir.
  // Derinlik ÖLÇÜLMEDİYSE vurgu temizlenir ve katman iddia edilmez.
  let layerInfo = null;
  if (depthKnown) {
    layerInfo = highlightDepthLayerFor(depthM);
  } else {
    clearDepthLayerHighlight();
  }
  return { focused: true, where: anchor.where, reason: null, layer: layerInfo };
}

/**
 * Listelenen hedefleri 3B haritaya numaralı işaret olarak koy.
 *
 * Numara LİSTEDEKİ sıradır (satır 3 → “#3”) — kart/liste/işaret aynı dili konuşur.
 * Konumu çözülemeyen hedef işaretlenmez; kaç tanesinin yerleştiği panele yazılır.
 * Zayıf (gürültü) satırların NUMARASI bütçelidir (`sceneScale.markPlan`): liste
 * hepsini yazar, sahne hepsini çizer, bütçeyi aşan zayıf nokta numarasız ışık
 * olur (`unnumbered`) — hiçbir satır işaretsiz kalmaz.
 *
 * @param {Array} rows — objectRows çıktısı
 * @param {number|{widthM:number,lengthM:number}} frameLike — metraj çerçevesi (en × boy)
 * @param {number} [depthM] — dikey cetvelin dibi (m); verilmezse eksen veriden/varsayılandan gelir
 * @param {Object|null} [surface] — çizilen manyetik yüzeyin künye modeli
 *   (`runUnifiedAnalysis` → `surfaceLabel`: kaynak · hücre · kaynak ölçüsü · çerçeve)
 * @returns {{placed:number, pinned:number, unnumbered:number, ruler:boolean, stepM:number, depthRuler:boolean,
 *   depthM:number, depthStepM:number, depthLayers:number, depthLayerStepM:number,
 *   depthLayersVisible:boolean, surfaceLines:string[]}}
 */
function placeTargetMarks(rows, frameLike, depthM = null, surface = null) {
  const frame = normaliseFrame(frameLike, { fallbackM: 30 });
  const raw = [];
  rows.forEach((row, i) => {
    const anchor = resolveObjectAnchor(row);
    if (!anchor) return;
    raw.push({
      n: i + 1,
      x: anchor.position.x,
      y: anchor.position.y,
      z: anchor.position.z,
      source: row.source || null,
      // Zayıf (gürültü) işaretlerin numarası BÜTÇELİDİR (kadraj okunur kalsın).
      weak: row.tier === 'noise',
    });
  });
  // Numara bütçesi TEK kaynaktan (`sceneScale.markPlan`): hiçbir işaret
  // düşmez, bütçeyi aşan zayıf nokta numarasız ışıkla çizilir.
  const { marks } = markPlan(raw);
  const {
    placed, pinned, unnumbered, ruler, depthRuler, depthM: bottomM, widthM, lengthM,
    depthLayers, depthLayerStepM, depthLayersVisible, surfaceLines,
  } = renderHybridMarks(state.scene, {
    widthM: frame.widthM,
    lengthM: frame.lengthM,
    depthM,
    marks,
    surface,
  });
  return {
    placed,
    pinned,
    unnumbered,
    ruler,
    // Cetvel adımı iki eksenin BÜYÜĞÜNDEN okunur (kare varsayımı yok).
    stepM: metreStep(Math.max(widthM || frame.widthM, lengthM || frame.lengthM)),
    widthM: widthM || frame.widthM,
    lengthM: lengthM || frame.lengthM,
    depthRuler,
    depthM: bottomM,
    depthStepM: depthRuler ? metreStep(bottomM) : 0,
    // Derinlik katmanları (her 5 m): kaç düzlem çizildi + tercih durumu.
    depthLayers,
    depthLayerStepM,
    depthLayersVisible,
    // Sahne içi yüzey künyesi satırları (boş = etiket yok).
    surfaceLines,
  };
}

// ── Saha doğrulaması (✓ / ✗) ────────────────────────────────
//
// GÖRÜNTÜ sekmesindeki karar HİBRİT'te de verilebilir, ama TEK yazım yolu
// vardır: `ui/main.js` → `applyStructureVerdict` → arşiv `surface.json` →
// `structures.labels`. Panel yalnız `verdictWriter`ı çağırır ve mevcut kararı
// AYNI kayıttan okur; ikinci bir etiket deposu/sözlüğü yok.
//
// İŞARETLENEBİLİR SATIR = ÖLÇÜLÜ tespit satırı (ELIC yapısı · CSV dilim yapısı ·
// füzyon tespiti). Kimlik üçünde de SIRAYA değil ÖLÇÜYE dayanır: ELIC'te odak
// kimliği + ölçülen normalize merkez (Rust ±0,02 ile eşler), CSV/füzyonda
// `detectionIdentity`nin ürettiği kimlik (kaynak · girdi parmak izi · tür ·
// ölçülen merkez + çerçeve). Sıra/index yalnız GÖRÜNÜM bağıdır; yeniden
// analizde kayar. Boşluk (`void`) satırı GÖRÜNTÜ listesinde kart olarak
// basılmadığı için burada da sorulmaz.

/**
 * Kararın yazım yolunu bağla (`main.js` bir kez çağırır).
 * Bağlı değilken verilen karar pakete YAZILMAZ; panel bunu söyler (sessiz yutma yok).
 */
export function setStructureVerdictWriter(fn) {
  verdictWriter = typeof fn === "function" ? fn : null;
  return refreshObjectVerdicts();
}

/** Etiket defteri + kimlik kaynağı — GÖRÜNTÜ'nün okuduğu kaydın aynısı. */
function labelSources() {
  const evidence = elicEvidence();
  const structures = evidence.structures;
  return {
    structures,
    labels: normalizeStructureLabels(structures?.labels || []),
    own: evidence.own,
    note: evidence.note,
  };
}

/**
 * Tespit etiketlerinin GİRDİ parmak izi — `state.csvData` / cihaz noktaları /
 * HİBRİT görüntüsü. Değişmediği sürece yeniden hesaplanmaz (nokta toplamı
 * binlerce satırda her satır basımında koşmasın).
 */
let detectionInputMemo = null;
function detectionInput() {
  const csv = state.csvData || null;
  const data = panelState.dataPoints || null;
  const image = String(panelState.image?.votexName || '');
  if (
    detectionInputMemo
    && detectionInputMemo.csv === csv
    && detectionInputMemo.data === data
    && detectionInputMemo.image === image
  ) {
    return detectionInputMemo.key;
  }
  const key = analysisInputKey({ csvData: csv, dataPoints: data, imageName: image });
  detectionInputMemo = { csv, data, image, key };
  return key;
}

/** Kaynağın ölçüm çerçevesi — CSV veri sınırları, füzyon metraj çerçevesi. */
function detectionFrame(source) {
  if (source === 'csv') return csvFrameOf(state.csvData);
  if (source === 'fusion') return fusionFrameOf(panelState.objectContext?.frame || readFrameFromPanel());
  return null;
}

/**
 * Satırın doğrulama künyesi: odak kimliği · mevcut karar · ölçülen merkez.
 *
 * Üç kaynak da işaretlenebilir, kimlikleri farklı kurallardan gelir:
 *   · ELIC → `focusIdForStructure` (GÖRÜNTÜ listesiyle aynı id)
 *   · CSV/füzyon → `detectionIdentity` (ölçülen merkez + girdi parmak izi)
 *
 * `verdict: null` + `reason` = o satırda karar sorulmaz; kart SEBEBİ yazar
 * (sessiz kimliksizlik yok). Boşluk (`void`) GÖRÜNTÜ listesinde kart olarak
 * basılmadığı için burada da sorulmaz.
 *
 * @param {Object} row — `objectSummary` satırı
 * @param {{structures:Object|null, labels:Array, own:boolean}|null} [sources]
 * @returns {{verdict:Object|null, reason:string}}
 */
function rowVerdictDetail(row, sources = null) {
  if (!row?.ref) return { verdict: null, reason: 'satır ölçülü bir tespit taşımıyor' };
  const src = sources || labelSources();
  if (!src.structures) return { verdict: null, reason: 'arşiv kaydı yok — doğrulama pakete yazılamaz' };
  if (!src.own) {
    return { verdict: null, reason: src.note || 'bu tespitler arşiv kaydının karesine ait değil' };
  }
  // Boşluk (cavity) GÖRÜNTÜ listesinde KART olarak basılmaz; burada da karar
  // sorulmaz — iki yüzey aynı yapıyı işaretlenebilir saymalı.
  if (row.type === 'void') return { verdict: null, reason: 'boşluk satırı GÖRÜNTÜ listesinde kart olarak basılmaz' };
  const kind = String(row.kind || row.type || '');
  if (!kind) return { verdict: null, reason: 'tespit türü okunamadı' };

  if (row.source === OBJECT_SOURCES.elic) {
    // Odak kimliği GÖRÜNTÜ listesiyle birebir aynı kuraldan (`focusIdForStructure`)
    // ve aynı görünürlük eşiklerinden türetilir — iki sekme aynı yapıya aynı id der.
    const focusId = focusIdForStructure(row.ref, row.kind, src.structures, {
      displayConfidencePercent: state.displayConfidencePercent,
      symmetryPercent: state.symmetryPercent,
    });
    if (!focusId) return { verdict: null, reason: 'yapı listede/ölçekte görünmüyor' };
    return {
      verdict: {
        focusId,
        kind,
        structure: row.ref,
        status: structureLabelOf(src.labels, focusId)?.status || '',
        anchor: structureLabelAnchor(kind, row.ref),
        source: '',
        input: '',
        measure: null,
      },
      reason: '',
    };
  }

  const source = row.source === OBJECT_SOURCES.csv
    ? 'csv'
    : row.source === OBJECT_SOURCES.fusion ? 'fusion' : '';
  if (!source) return { verdict: null, reason: 'satırın kaynağı tanınmadı' };
  const built = detectionIdentity({
    source,
    kind,
    index: row.index,
    det: row.ref,
    frame: detectionFrame(source),
    input: detectionInput(),
  });
  if (!built.ok) return { verdict: null, reason: `tespit kimliği çözülemedi: ${built.reason}` };
  const identity = built.identity;
  const current = structureLabelMatch(src.labels, identity);
  return {
    verdict: {
      focusId: identity.focusId,
      kind,
      structure: row.ref,
      status: current?.status || '',
      anchor: identity.anchor,
      source,
      input: identity.input,
      measure: {
        source,
        kind,
        input: identity.input,
        x: identity.x,
        y: identity.y,
        frame: identity.frame,
        widthM: identity.widthM,
        lengthM: identity.lengthM,
      },
    },
    reason: '',
  };
}

/** Satırın kararı (yoksa `null`) — karar düğmesi/tur bu yoldan okur. */
function rowVerdict(row, sources = null) {
  return rowVerdictDetail(row, sources).verdict;
}

/** Satırın karar işareti (satır metninden ÖNCE tek karakter; karar yoksa boş). */
function verdictMark(status) {
  if (status === "confirmed") return "✓ ";
  if (status === "rejected") return "✗ ";
  return "";
}

/**
 * Satır kimliğinden karar ver — kart düğmeleri ve tur BU yoldan geçer.
 *
 * @param {string} focusId
 * @param {"confirmed"|"rejected"} status
 * @returns {boolean} karar yazıldı mı (yazılmadıysa sebep panelde yazar)
 */
export function applyHybridVerdict(focusId, status) {
  const id = String(focusId || "");
  const next = String(status || "");
  if (!id || !next) return false;
  const row = (panelState.objectRows || []).find((r) => rowVerdict(r)?.focusId === id);
  if (!row) {
    setLoadNote(`Doğrulama: ${id} hibrit listesinde işaretlenebilir tespit olarak yok — karar yazılmadı`, "#eab308");
    return false;
  }
  if (!verdictWriter) {
    setLoadNote("Doğrulama yazım yolu bağlı değil — karar pakete yazılamadı", "#eab308");
    return false;
  }
  // ELIC yapısı yalnız ölçülen çapanı gönderir; CSV/füzyon tespiti KİMLİĞİNİ
  // (kaynak · girdi parmak izi · tür · ölçülen merkez + çerçeve) gönderir.
  // Yazım TEK yoldan (`main.js` → arşiv); panel kendi deposunu açmaz.
  const verdict = rowVerdict(row);
  const measure = verdict.measure
    ? { nx: verdict.anchor.nx, ny: verdict.anchor.ny, ...verdict.measure }
    : verdict.anchor;
  verdictWriter(id, next, measure);
  return true;
}

/**
 * Kararları (ve tur vurgusunu) listede tazele — analiz TEKRAR KOŞMAZ.
 *
 * Bölüm baştan basılır (satır işareti `data-label-status` ile taşınır, tur da
 * kartı DOM'dan okur); açık kart aynı sıraya geri açılır ki operatör karar
 * verdikten sonra kartı yeniden açmak zorunda kalmasın.
 *
 * Dışa açıktır: `main.js` karar yazdıktan sonra `STRUCTURE_LABEL_EVENT` ile
 * bu yolu tetikler (ikinci tazeleme yolu yok).
 */
export function refreshObjectVerdicts() {
  if (!panelState.objectRows?.length) return false;
  const keep = panelState.objectCardIndex;
  renderObjectSection();
  if (keep != null && panelState.objectRows?.[keep]) renderObjectCard(keep);
  structureTour?.highlight();
  return true;
}

/** Tur durum satırı/düğmesi — bölüm yeniden basılınca buradan geri yazılır. */
function renderHybridTourState() {
  const btn = document.querySelector("#unified-objects [data-hybrid-tour]");
  const statusEl = document.querySelector("#unified-objects [data-hybrid-tour-status]");
  const active = !!tourSnapshot.active;
  if (btn) {
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.textContent = active ? "■ Turu bitir" : "▶ Doğrulama turu";
    btn.title = active ? TOUR_HINT : "Objeleri klavyeyle sırayla işaretle";
  }
  if (statusEl) statusEl.textContent = active ? `${tourSnapshot.text} · ${TOUR_HINT}` : "";
}

/** Turda bir adım: kimliği bugünkü satırlardan çöz (indeks taşınmaz). */
function focusRowByFocusId(focusId) {
  flushLiveTiers();
  const idx = (panelState.objectRows || []).findIndex((r) => rowVerdict(r)?.focusId === focusId);
  if (idx < 0) return false;
  activateObjectIndex(idx);
  return true;
}

function hybridTour() {
  if (structureTour) return structureTour;
  structureTour = createLabelTour({
    root: () => document.getElementById("unified-objects"),
    cardSelector: ".obj-row[data-focus-id]",
    onVerdict: (focusId, status) => applyHybridVerdict(focusId, status),
    onFocus: (focusId) => focusRowByFocusId(focusId),
    onProgress: (p) => {
      tourSnapshot = { active: !!p.active, text: p.text || "" };
      renderHybridTourState();
    },
    onEnd: (summary) => {
      tourSnapshot = { active: false, text: "" };
      renderHybridTourState();
      // Pakete yazılamadıysa özet bunu GİZLEMEZ (GÖRÜNTÜ turuyla aynı cümle).
      const text = state.currentArchiveId
        ? formatTourSummary(summary)
        : `${formatTourSummary(summary)} — arşiv kaydı yok, kararlar pakete yazılamadı`;
      const decided = summary.confirmed + summary.rejected;
      setLoadNote(text, decided > 0 ? "#9fd8b6" : "#eab308");
    },
  });
  return structureTour;
}

/**
 * HİBRİT doğrulama turunu başlat/durdur (düğme buradan çağırır).
 *
 * Tur EKRANDAKİ satırları gezer: işaretli satır sorulmaz, CSV/füzyon satırları
 * kimliksiz olduğu için hiç sorulmaz. Diğer yüzeyin turu açıksa kapanır — iki
 * tur aynı karar tuşlarını okumamalı.
 *
 * @returns {boolean} tur açık mı (başlatılamadıysa sebep panelde yazar)
 */
export function startHybridTour() {
  const tour = hybridTour();
  if (tour.active) {
    tour.stop("stopped");
    return false;
  }
  try {
    window.dispatchEvent(new CustomEvent(STRUCTURE_TOUR_EVENT, { detail: { tour: "hybrid" } }));
  } catch {
    /* olay yayılamazsa tur yine çalışır; yalnız diğer tur kapanmaz */
  }
  if (!tour.start()) {
    setLoadNote("Tur: işaretlenecek obje yok — liste boş, hepsi işaretli ya da arşiv yapısı değil", "#eab308");
    return false;
  }
  return true;
}

/** Açık HİBRİT turunu bitir (inceleme birimi değişince kuyruk eskiyir). */
export function stopHybridTour(reason = "stopped") {
  if (!structureTour?.active) return false;
  structureTour.stop(reason);
  return true;
}

/**
 * Tur tuşu — pencere dinleyicisi de test de BURADAN geçer (ikinci tuş yolu yok).
 * @param {KeyboardEvent|Object} ev
 * @returns {boolean} tuş tüketildi mi (çağıran `preventDefault` etmeli)
 */
export function handleHybridTourKey(ev) {
  if (!structureTour?.active) return false;
  return structureTour.handleKey(ev);
}

/**
 * HİBRİT'in saha doğrulaması bağlantıları (bir kez): etiket tazeleme olayı,
 * diğer turun kapanması, tur düğmesi ve karar tuşları.
 *
 * Dışa açıktır: `bindUnifiedPanel` çağırır, başsız test de bu GERÇEK bağlantı
 * yolunu koşar (ağır panel bağlantısı olmadan).
 */
export function bindHybridStructureReview() {
  const panel = document.getElementById('unified-panel');
  if (!panel || panel.dataset?.reviewBound === '1') return false;
  panel.dataset.reviewBound = '1';
  // Karar GÖRÜNTÜ sekmesinde de verilse HİBRİT satırları/kartı AYNI kaydı gösterir.
  window.addEventListener(STRUCTURE_LABEL_EVENT, () => refreshObjectVerdicts());
  // İki tur birden açık kalmaz: karar tuşları tek turundur.
  window.addEventListener(STRUCTURE_TOUR_EVENT, (ev) => {
    if (ev?.detail?.tour === 'hybrid') return;
    stopHybridTour('otherTour');
  });
  document.getElementById('unified-objects')?.addEventListener('click', (ev) => {
    if (!ev.target.closest?.('[data-hybrid-tour]')) return;
    ev.preventDefault();
    startHybridTour();
  });
  // Tur tuşları YAKALAMA evresinde: kart/varsayılan Enter davranışı turu bozmaz.
  window.addEventListener('keydown', (ev) => {
    if (!handleHybridTourKey(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);
  return true;
}

/** Liste satırındaki seçimi işaretle (kart ile aynı satır aktif). */
function markActiveObjectRow(index) {
  document.querySelectorAll('#unified-objects .obj-row').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.objIdx) === index);
  });
}

/**
 * Odak notu: nereye odaklandı + katman vurgusu.
 *
 * Katmanlar kullanıcı tercihiyle gizliyse ya da sahnede hiç katman yoksa
 * vurgu "yapıldı" gibi yazılmaz — durum dürüstçe söylenir (ipucu listesindeki
 * `isObjectDrawn` kontrolünün aynısı).
 */
function focusNote(info) {
  const parts = [`🎯 ${info.where} odaklandı`];
  const layer = info.layer;
  if (layer) {
    parts.push(layer.note);
    if (!layer.applied) parts.push('sahnede derinlik katmanı yok (analizi çalıştır)');
    else if (!layer.visible) parts.push('katmanlar gizli — 🗂 düğmesiyle göster');
  }
  return parts.join(' · ');
}

/**
 * Tespit kimliği satırı — kaynak · ölçülen normalize merkez · ayak izi.
 *
 * Kimlik kayda YAZILAN değerdir (girdi parmak izi `title`ta tam görünür):
 * operatör "bu karar hangi tespite bağlandı?" sorusunu karttan okuyabilir.
 * GÖRÜNTÜ yapılarında bu satır basılmaz (kimlik zaten odak kimliği).
 */
function detectionIdentityHtml(verdict) {
  if (!verdict?.measure) return '';
  const word = verdict.source === 'csv' ? 'CSV dilim yapısı' : 'füzyon tespiti';
  const nx = Number(verdict.anchor?.nx);
  const ny = Number(verdict.anchor?.ny);
  const center = Number.isFinite(nx) && Number.isFinite(ny)
    ? `${nx.toFixed(3)}, ${ny.toFixed(3)}`
    : 'konum ölçülmedi';
  const w = Number(verdict.measure.widthM);
  const l = Number(verdict.measure.lengthM);
  const size = Number.isFinite(w) && Number.isFinite(l) ? ` · ${w.toFixed(1)} × ${l.toFixed(1)} m` : '';
  return `<div class="obj-card-row" data-detection-identity="${verdict.focusId}" title="girdi: ${verdict.input}"><span class="obj-card-label">Kimlik</span><span class="obj-card-value">${word} · ölçülen merkez ${center}${size}</span></div>`;
}

/**
 * Obje kartını aç: tip · ölçü · derinlik · katman · güven · kaynak + odak düğmesi.
 * @param {number} index — gösterilen satır sırası
 * @param {{focused:boolean, where:string, reason:string|null}} [focusInfo]
 */
function renderObjectCard(index, focusInfo = null) {
  const cardEl = document.getElementById('unified-object-card');
  const row = panelState.objectRows?.[index];
  if (!cardEl || !row) return;

  const fields = objectCardFields(row)
    .map((f) => `<div class="obj-card-row"><span class="obj-card-label">${f.label}</span><span class="obj-card-value">${f.value}</span></div>`)
    .join('');
  // Saha doğrulaması: ELIC yapısı ve CSV/füzyon tespiti AYNI düğme sözlüğüyle
  // işaretlenir; kimlik kaynağı farklıdır (odak kimliği ↔ ölçülen merkez).
  // Karar verilemeyen satırın SEBEBİ karta yazılır (sessiz kimliksizlik yok).
  const labelSrc = labelSources();
  const { verdict, reason: labelSkipReason } = rowVerdictDetail(row, labelSrc);
  const verdictRow = verdict
    ? structureVerdictRowHtml(verdict.focusId, verdict.kind, verdict.structure, labelSrc.labels, {
        current: verdict.status ? { status: verdict.status } : null,
        anchor: verdict.anchor,
      })
    : '';
  const identityRow = detectionIdentityHtml(verdict);
  const notLabelable = !verdict && labelSkipReason
    ? `<div class="obj-card-note">${labelSkipReason}</div>`
    : '';
  const note = focusInfo
    ? (focusInfo.focused ? focusNote(focusInfo) : `Odak yok · ${focusInfo.reason}`)
    : '';

  cardEl.innerHTML = `
    <div class="obj-card-head">
      <span class="obj-card-title">${objectCardTitle(row, index + 1)}</span>
      <button type="button" id="unified-object-card-close" class="obj-card-close" aria-label="Kartı kapat">✕</button>
    </div>
    ${fields}
    ${identityRow}
    ${verdictRow}
    ${notLabelable}
    <button type="button" id="unified-object-card-focus" class="mil obj-card-focus">🎯 3B'de odakla</button>
    ${note ? `<div class="obj-card-note">${note}</div>` : ''}
  `;
  cardEl.style.display = '';
  panelState.objectCardIndex = index;
  // Kart artık bir OBJE satırına ait: zirve seçimi işareti kalkar, ısı kapanınca
  // bu kart kapanmaz (`toggleSupportHeat` yalnız `peakCard`ı kapatır).
  panelState.peakCard = null;

  cardEl.querySelector('#unified-object-card-close')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    closeObjectCard();
  });
  cardEl.querySelector('#unified-object-card-focus')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const info = focusObjectRow(panelState.objectRows?.[panelState.objectCardIndex], panelState.objectCardIndex);
    renderObjectCard(panelState.objectCardIndex, info);
  });
  // Karar HİBRİT'ten verilir ama YAZIM tek yoldan (main.js → arşiv):
  // `applyHybridVerdict` yalnız `verdictWriter`ı çağırır.
  cardEl.querySelectorAll('.sc-verdict-btn[data-verdict]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      applyHybridVerdict(btn.dataset.focusId || '', btn.dataset.verdict || '');
    });
    btn.addEventListener('keydown', (ev) => ev.stopPropagation());
  });
}

/**
 * Obje kartını kapat (seçim işaretini ve katman vurgusunu da kaldırır).
 *
 * Dışa açıktır: başsız etkileşim testi "kart kapanınca baz görünüm geri geliyor
 * mu" sorusunu bu GERÇEK yoldan ölçer (`depthLayerFocus.test.js`).
 */
export function closeObjectCard() {
  const cardEl = document.getElementById('unified-object-card');
  if (cardEl) { cardEl.style.display = 'none'; cardEl.innerHTML = ''; }
  panelState.objectCardIndex = null;
  panelState.peakCard = null;
  markActiveObjectRow(-1);
  clearDepthLayerHighlight();
}

/**
 * Isı görünümünün zirve hücresi kartını bas.
 *
 * Satırlar `supportPeakPick.peakCardFields`ten gelir (saf + testli): hücre
 * koordinatı · ÖLÇÜLEN destek · yüzey kaynağı. Obje seçimi işareti TEMİZLENİR
 * (kart bir obje satırına ait değildir) ve kart `panelState.peakCard` ile
 * işaretlenir — ısı kapanınca yalnız bu kart kapatılır.
 */
function renderPeakCard(hit) {
  const cardEl = document.getElementById('unified-object-card');
  if (!cardEl) return null;
  closeObjectCard();
  const fields = peakCardFields(hit, {
    surfaceSource: panelState.objectContext?.surface?.source || null,
  })
    .map((f) => `<div class="obj-card-row"><span class="obj-card-label">${f.label}</span><span class="obj-card-value">${f.value}</span></div>`)
    .join('');
  cardEl.innerHTML = `
    <div class="obj-card-head">
      <span class="obj-card-title">🔆 Zirve hücresi</span>
      <button type="button" id="unified-object-card-close" class="obj-card-close" aria-label="Kartı kapat">✕</button>
    </div>
    ${fields}
    <div class="obj-card-note">ısı görünümünde ÖLÇÜLEN en yüksek destekli hücre</div>
  `;
  cardEl.style.display = '';
  panelState.peakCard = hit;
  cardEl.querySelector('#unified-object-card-close')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    closeObjectCard();
  });
  return cardEl;
}

/**
 * Bir zirve hücresine 3B'de odaklan ve kartı aç.
 *
 * Dışa açıktır: başsız test GERÇEK odak + kart yolunu bununla koşar; tıklama
 * boru hattı (`pick.js` → `setPeakPicker`) aynı fonksiyonu çağırır.
 *
 * @param {{point?:THREE.Vector3, support?:number, cellM?:number}} hit
 * @returns {{focused:boolean, reason:string|null}}
 */
export function focusPeakCell(hit) {
  if (!hit?.point || !state.camera || !state.controls) {
    return { focused: false, reason: '3B sahne henüz kurulmadı' };
  }
  // Hücre boyu kadar yakınlaş; `flyCameraTo` seçim halkasını da yerleştirir.
  const radius = Math.max(Number(hit.cellM) || 0.6, 0.6) * 1.6;
  flyCameraTo(
    hit.point,
    radius,
    `zirve hücresi · ${Math.round(Number(hit.support) || 0)} ölçüm`,
  );
  renderPeakCard(hit);
  return { focused: true, reason: null };
}

/**
 * Obje listesi tıklamaları: satır → odak + kart. Dinleyici konteynerde bir
 * kez bağlanır (liste her analizde yeniden çizilir, satır düğümleri değişir).
 */
function bindObjectList() {
  const host = document.getElementById('unified-objects');
  if (!host || host.dataset.objBound === '1') return;
  host.dataset.objBound = '1';
  host.addEventListener('click', (ev) => {
    const rowEl = ev.target.closest?.('.obj-row');
    if (!rowEl || !host.contains(rowEl)) return;
    activateObjectRow(rowEl);
  });
}

/**
 * Obje satırına TIKLAMA çözümü — odak + kart TEK yoldan.
 *
 * Bekleyen canlı tazleme ÖNCE uygulanır (`flushLiveTiers`): kart ve odak, satırın
 * ÇUBUKLA güncel kademesini okur — eski kademe/kart gösterilmez.
 *
 * Tazleme satırları yeniden SIRALAR (güçlü → zayıf), bu yüzden tıklanan satır
 * TAZE listede İNDEKSLE değil KİMLİKLE (`ref` — süzgeç/sahne eşlemesinin de
 * kullandığı anahtar) bulunur; indeksi taşımak yanlış objeye odaklanırdı.
 * Kimliği olmayan satırda (bozuk kayıt) indeks korunur, uydurma satır açılmaz.
 *
 * Dışa açıktır: başsız test bu GERÇEK yolu koşar (sahte `.obj-row` düğümüyle) —
 * kopyasını yazma.
 *
 * @param {{dataset?:{objIdx?:string}}} rowEl — tıklanan `.obj-row` düğümü
 * @returns {{index:number, applied:boolean, row:Object, info:Object}|null}
 */
export function activateObjectRow(rowEl) {
  const index = Number(rowEl?.dataset?.objIdx);
  const clicked = panelState.objectRows?.[index];
  if (!Number.isFinite(index) || !clicked) return null;
  const applied = flushLiveTiers();
  const rows = panelState.objectRows || [];
  const fresh = clicked.ref ? rows.findIndex((r) => r?.ref && r.ref === clicked.ref) : -1;
  const rowIdx = fresh >= 0 ? fresh : index;
  const out = activateObjectIndex(rowIdx);
  return out ? { ...out, applied } : null;
}

/**
 * Satır indeksini etkinleştir: seçim işareti + 3B odak + kart (TEK yol).
 *
 * Tur da buradan geçer (`focusRowByFocusId`) — kimliği verilen satırın
 * indeksini çağıran çözer, açma/odak kuralı kopyalanmaz.
 *
 * @param {number} index — GÖSTERİLEN listedeki sıra
 * @returns {{index:number, row:Object, info:Object}|null}
 */
function activateObjectIndex(index) {
  const row = panelState.objectRows?.[index];
  if (!row) return null;
  markActiveObjectRow(index);
  const info = focusObjectRow(row, index);
  renderObjectCard(index, info);
  return { index, row, info };
}

// ── Kademe süzgeci (güçlü · orta · zayıf) ─────────────────────
//
// Operatör "zayıf gürültüyü gizle" dediğinde bu karar LİSTE ve 3B SAHNE için
// TEK olmalıdır: kural `ui/hybrid/tierFilter.js`te (saf + testli), sahne tarafı
// `ui/hybrid/unifiedAnalysis.js` → `applyTierVisibility` (kademe gruplarının
// görünürlüğü). Panel yalnız çağırır ve sayaç metnini oradan okur.
//
// SÜZGEÇ SİLMEZ: kapanan kademenin satırları `allObjectRows`ta, mesh'leri
// sahnede kalır; yalnız gösterilmez. KADRAJ kıpırdamaz: kademe grupları katman
// kökünün içindedir, kadraj kutusu değişmez (bkz. `tierFilter.js` başlığı) —
// operatörün zoom/çeyrek ayarı ezilmez.

/** Kademe düğmelerini + süzgeç notunu mevcut karara göre bas. */
function renderTierFilterControls(sceneApplied = null) {
  const host = document.getElementById('unified-tier-filter');
  if (!host) return null;
  const summary = tierFilterSummary(panelState.allObjectRows, panelState.tierFilter);
  host.innerHTML = tierToggles(summary)
    .map((t) => `<button type="button" class="mil${t.visible ? ' accent' : ''}" data-tier="${t.key}" aria-pressed="${t.visible ? 'true' : 'false'}" title="${t.title}">${t.text}</button>`)
    .join('');
  const note = document.getElementById('unified-tier-note');
  const text = tierFilterNoteText(summary);
  // Satır yoksa (analiz öncesi) statik açıklama DEĞİŞMEZ — sayaç uydurulmaz.
  if (note && text) {
    note.textContent = sceneApplied === false
      ? `${text} · 3B sahnede kademe grubu yok (analizi çalıştır)`
      : text;
  }
  return summary;
}

/**
 * Tek kademeyi aç/kapa — liste, işaretler, sahne grupları ve sayaçlar BİRLİKTE
 * tazelenir.
 *
 * Dışa açıktır: başsız test (`ui/hybrid/__tests__/objectListScope.test.js`)
 * GERÇEK süzgeç yolunu koşar (liste + sahne grubu görünürlüğü + sayaç);
 * kopyasını yazma.
 *
 * @param {string} key — "confirmed" | "candidate" | "noise"
 * @returns {Object} yeni süzgeç kararı
 */
/**
 * Mevcut kademe kararı (kopya) — okuyan yüzeyler/tests aynı kaynaktan bakar.
 * @returns {{confirmed:boolean, candidate:boolean, noise:boolean}}
 */
export function tierFilterState() {
  return { ...panelState.tierFilter };
}

export function toggleTierFilter(key) {
  const next = applyTierFilterState(toggleTier(panelState.tierFilter, key));
  // Seçim TERCİHTİR: oturumlar arası yaşar. Yazma tek yoldan gider
  // (`ui/app/uiMemory.js` → `rememberTierFilter`).
  rememberTierFilter(next);
  return next;
}

/**
 * TÜM tespitlerin kademesini ÇUBUKTAN canlı tazele (analiz TEKRAR KOŞMAZ).
 *
 * Neden: hassasiyet çubuğu hem ölçülü satırların kademesini ("orta ↔ zayıf"
 * sınırını çubuk çizer) hem füzyon zincirinin aday eşiklerini (min alan/güven)
 * sürer; analizi baştan koşmak ağırdır ve operatör çubuğu çekerken liste/künyenin
 * ANINDA dönmesi gerekir. Bu yol yalnız KADEME kararını yeniden verir:
 * görüntü/CSV/füzyon zinciri, 2D harita ve kamera ELDEN GEÇMEZ.
 *
 * İki kanal, iki tek karar yeri — ikisi de analizin kullandığı fonksiyonlar:
 *   · ÖLÇÜLÜ satırlar (ELIC/CSV): `hybridObjectRows` → `measuredTierEvidence`;
 *   · FÜZYON tespitleri: `sensitivity.annotateTierInPlace` → `tierDetection`
 *     (z-skor + alan kararı) — nesneler `tieredStructures`in KENDİLERİDİR,
 *     YERİNDE güncellenir, yoksa sahne/liste kopya üzerinden eski kademede kalır.
 * ONAYLI sınırları (`confirmedZ`/`confirmedConf`) çubuktan MUAFTIR: güçlü bir
 * füzyon tespiti çubuk kısılsa da zayıflamaz (yürürlükteki kademe kuralı).
 * Tespit KÜMESİ değişmez (hangi anomalilerin bulunduğu analiz anının kararıdır).
 *
 * Sahne: kademesi değişen her tespit kendi kovasına TAŞINIR
 * (`retierSceneStructures`, dünya konumu korunur), kova görünürlüğü süzgeçten
 * yeniden uygulanır ve **KADRAJ KIPIRDAMAZ** (süzgeçte olduğu gibi: kovalar
 * `unifiedScene` içinde). Liste bölümü TEK basım yolundan çıkar: işaretler ve
 * sahne içi kademe künyesi de aynı çağrıda tazelenir.
 *
 * Dışa açıktır: başsız test bu GERÇEK yolu koşar (çubuğun `input` bağlayıcısı
 * aynı fonksiyonu çağırır) — kopyasını yazma.
 *
 * @param {number} percent — çubuğun değeri (%0–100); analiz yoksa etkisiz
 * @returns {{rows:number, moved:number, scanned:number}|null}
 */
export function refreshLiveTiers(percent) {
  const result = panelState.lastResult;
  if (!result) return null; // analiz yok → tazelenecek kademe de yok (uydurma yok)
  const raw = Number(percent);
  const val = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 50;
  const params = calculateSensitivityParameters(val);

  // 1) Füzyon tespitleri YERİNDE yeniden kademelenir (çizilen nesnelerin ta
  // kendileri — satır `ref`i ve mesh `userData.structure`ı bunlardır).
  for (const det of result.fusionDrawn || result.tieredStructures || result.structures || []) {
    annotateTierInPlace(det, params);
  }

  // 2) Satırlar TEK üreticiden: ölçülü kanallar + (yeni kademeli) füzyon.
  // ELIC kapsamı analizdeki AYNI karardan okunur (`elicEvidence`): canlı
  // tazeleme başka kareye ait yapıları listeye geri koymaz.
  const { rows } = hybridObjectRows({
    elicStructures: elicEvidence().structures,
    csvStructures: state.csvStructures || null,
    fusionDetections: result.fusionDrawn || result.tieredStructures || result.structures || [],
    crossSourceEvidence: result.crossSourceEvidence || null,
    sensitivityPercent: val,
    sensitivityParams: params,
  });
  panelState.allObjectRows = rows;
  // Canlı yüzde TEK kaynaktır: füzyon sayaçları (özet satırı + 🎯 sayacı) bunu
  // okur — analiz anının yüzdesi çubukla birlikte eskirdi.
  panelState.sensitivityPercent = val;

  // 3) Sahne: kademesi değişen her tespit yeni kovasına geçer; süzgeç kararı
  // KORUNUR (kapanan kademe kapalı kalır — tazeleme tercihi ezmez).
  const retier = retierSceneStructures(state.scene, rowBucketAssignments(rows));
  applyTierVisibility(state.scene, panelState.tierFilter);

  // Satır indeksleri kayar: uydurma seçim göstermemek için kart kapanır.
  closeObjectCard();
  renderObjectSection();
  renderStatsSection(result);
  updateSensitivityCount(val);
  return { rows: rows.length, moved: retier.moved, scanned: retier.scanned };
}

/**
 * CANLI kademe tazelemesini KARE BAŞINA BİR kez koşacak şekilde zamanla.
 *
 * Neden: `input` olayı hızlı sürüklemede kare başına BİRDEN FAZLA kez gelir ve
 * her olay tam tazelmeyi (satır basımı + sahne kova taşıma + sahne içi künye)
 * koşuyordu. Ölçüldü (gerçek tarayıcı, aynı senkron bloğa sıkışan 12 olay):
 * **79 ms** — 16.7 ms'lik kare bütçesinin ~5 katı; tek tazleme **7.8 ms**,
 * olay başına düşen hafif metin/sayaç yazımı **0.01 ms**. Bu yüzden ağır iş
 * kare başına BİR kez koşar; kalan iş (badge/desc/sayaç) olay başına kalır —
 * kapsam ölçümle seçildi, "her şeyi birleştir" gibi bir varsayımla değil.
 *
 * Son değer KAYBOLMAZ: bekleyen kare varken gelen değer `liveTierPending`i
 * EZER ve o kare en SON değeri uygular; kare koşarken gelen değer bir SONRAKİ
 * kareyi kurar (trailing). Bekleyen değer yoksa hiçbir şey koşmaz — boşa kare
 * kurulmaz.
 *
 * Dışa açıktır: başsız test bu GERÇEK yolu koşar (kare kuyruğu
 * `__tests__/helpers/headlessScene.js` → `pendingFrames`/`flushFrames`) —
 * kopyasını yazma, birleştirmeyi başka yere kopyalama.
 *
 * @param {number} percent — çubuğun değeri (%0–100; 0 geçerlidir)
 * @returns {boolean} bu çağrı yeni bir kare kurdu mu (false: bekleyen kareye yazıldı)
 */
export function scheduleLiveTiers(percent) {
  panelState.liveTierPending = percent;
  if (panelState.liveTierFrame != null) return false;
  panelState.liveTierFrame = requestAnimationFrame(() => {
    panelState.liveTierFrame = null;
    consumePendingLiveTiers();
  });
  return true;
}

/**
 * Bekleyen canlı tazlemeyi TÜKET — TEK karar yeri (kare de, `flushLiveTiers` de
 * buradan geçer; "bekleyen var mı" kapısı ve `null`/`0` ayrımı iki yere
 * kopyalanmaz). Tüketici yoksa hiçbir şey koşmaz.
 *
 * `null` kapısı: %0 GEÇERLİ bir değerdir (falsy diye atlanmaz).
 *
 * @returns {boolean} bir tazleme koştu mu
 */
function consumePendingLiveTiers() {
  const next = panelState.liveTierPending;
  panelState.liveTierPending = null;
  if (next == null) return false;
  refreshLiveTiers(next);
  return true;
}

/**
 * BEKLEYEN canlı tazlemeyi ŞİMDİ uygula (kare beklemeden) — okuma/etkileşim
 * yollarının başında çağrılır.
 *
 * Neden: çubuk sürüklenirken tazleme bir SONRAKİ kareye ertelenir; o kare
 * boşalmadan yapılan bir okuma ESKİ durumu görürdü — kademe süzgeci kararını
 * (`allObjectRows`), görünüm değişimi kova görünürlüğünü ve obje kartı satırın
 * kademesini o eski kopyadan okurdu. Bu yüzden üç yol (obje satırı tıklaması ·
 * kademe süzgeci · görünüm/dünya değişimi) işe başlamadan ÖNCE burada tazeler.
 *
 * Bekleyen iş yoksa HİÇBİR ŞEY yapmaz (boşa tazleme yok) ve kare sırası boşa
 * kurulmaz: bekleyen kare varsa iptal edilip değer burada tüketilir.
 *
 * Dışa açıktır: başsız test bu GERÇEK yolu koşar — kopyasını yazma.
 *
 * @returns {boolean} bekleyen bir tazleme uygulandı mı
 */
export function flushLiveTiers() {
  if (panelState.liveTierFrame != null) {
    cancelAnimationFrame(panelState.liveTierFrame);
    panelState.liveTierFrame = null;
  }
  return consumePendingLiveTiers();
}

/**
 * Füzyon kademe kırılımı — canlı yüzdeden (TEK kaynak).
 *
 * Hem özet satırı hem 🎯 sayacı bunu okur: analiz anında hesaplanıp donan
 * `result.tierCounts` çubuk oynatılınca listeyle çelişirdi.
 */
function fusionTierCounts(result, percent) {
  // Çizilen küme: ELIC ile birleşen füzyon kopyaları sayaçta ikinci kez sayılmaz.
  const list = result?.fusionDrawn || result?.tieredStructures || result?.allStructures || result?.structures || [];
  if (!Array.isArray(list) || list.length === 0) return null;
  return summarizeTiers(list, percent);
}

/**
 * Kademe kararını UYGULA (sahne grupları + liste + işaretler + sayaç birlikte).
 *
 * Analiz TEKRAR KOŞMAZ: satırlar `allObjectRows`ta, bağlam `objectContext`te
 * durur. Karar normalize edilerek yazılır (`normaliseTierFilter`): eksik/bozuk
 * girdi varsayılana düşer.
 */
function applyTierFilterState(next) {
  // Karar `allObjectRows`tan okunur: bekleyen canlı tazleme varsa ÖNCE uygulanır,
  // yoksa sayaçlar/görünürlük çubuktan önceki kademeye göre verilirdi.
  flushLiveTiers();
  panelState.tierFilter = normaliseTierFilter(next);
  // Sahne: yalnız kademe GRUBUNUN görünürlüğü değişir, mesh'ler silinmez.
  const { applied } = applyTierVisibility(state.scene, panelState.tierFilter);
  // Satır indeksleri kayar: uydurma seçim göstermemek için kart kapanır.
  closeObjectCard();
  renderTierFilterControls(applied > 0);
  renderObjectSection();
  renderStatsSection(panelState.lastResult);
  return panelState.tierFilter;
}

/**
 * Arayüz belleği sıfırlandığında canlı süzgeci VARSAYILANA döndür.
 *
 * Kayıt silindiği için panelde gizli kademe kalmamalı — bölüm/sekme
 * sıfırlamasıyla aynı kural (SİSTEM → Arayüz düğmesi kaydı siler ve varsayılanı
 * HEMEN uygular). Kayıt YAZILMAZ: "tercih yok" demektir.
 *
 * Dışa açıktır: başsız test bu yolu doğrudan koşar; olay bağlayıcısı
 * (`votex:ui-memory`) aynı fonksiyonu çağırır — kopyasını yazma.
 */
export function resetTierFilterToDefault() {
  return applyTierFilterState(null);
}

// ── Sonuçları Göster ──

/**
 * Obje bölümünü bas: süzülmüş satırlar + 3B işaretleri + durum satırı.
 *
 * TEK basım yolu: `showResults` de kademe düğmesi de buradan geçer, böylece
 * liste ile sahne aynı kararı okur. Süzülen satırlar yalnız GİZLENİR; sayaç
 * (`tierFilterNoteText`) kaçının gizlendiğini ve veride durduğunu söyler —
 * "hepsi listede" iddiası süzgeç açıkken yazılmaz.
 */
function renderObjectSection() {
  const objectsEl = document.getElementById('unified-objects');
  if (!objectsEl) return null;
  const ctx = panelState.objectContext || {};
  const { rows, summary } = filterRowsByTier(panelState.allObjectRows, panelState.tierFilter);
  // Kart/tıklama indeksleri GÖSTERİLEN listeye bakar.
  panelState.objectRows = rows;
  panelState.objectCardIndex = null;
  // Hedefleri 3B haritaya numaralı işaretle + metre cetvelini çiz. Konum
  // çözülemeyen hedef işaretlenmez (süzülmüş kademenin nesnesi çizilmediği
  // için işareti de olmaz); kaç tanesinin yerleştiği panele yazılır.
  // Bölüm HTML'i (kart yuvası dahil) yeniden kurulur: açık zirve kartı düşer.
  panelState.peakCard = null;
  const marks = placeTargetMarks(rows, ctx.frame, ctx.depthFrameM, surfaceBadgeInput(ctx));
  // Sahne içi KADEME künyesi (güçlü · orta · zayıf sayaçı): operatör 3B'ye
  // bakarken sayıları ve gizli kademeyi yan paneli okumadan görür. İşaretler
  // ÇİZİLDİKTEN SONRA kurulur — çizim eski işaret grubuyla birlikte kameraya
  // bağlı künyeleri de temizler; sayılar PANELİN okuduğu özetin aynısıdır
  // (künye için ikinci bir sayım/sözcük yok) ve tespit yoksa künye ÇİZİLMEZ.
  applyTierFilterBadge(tierBadgeLines(summary));
  // Durum satırı: kaç hedef çizildi + kaçının numarası var (numarasız zayıf
  // noktalar haritada görünür, numaraları listede kalır).
  const statusLine = marksStatusText(marks.placed, rows.length, { pinned: marks.pinned });
  const legendLine = marks.ruler ? scaleLegendText(ctx.frame, marks.stepM) : '';
  const depthLine = marks.depthRuler ? depthLegendText(marks.depthM, marks.depthStepM) : '';
  // Derinlik katmanı satırı: kaç düzlem çizildiği ve tercihin durumu
  // (gizliyken "gizli" denir — çizilmiyormuş gibi sessiz kalınmaz).
  const layerLine = marks.depthLayers > 0
    ? `${depthLayerLegendText(marks.depthM, { stepM: marks.depthLayerStepM })}${marks.depthLayersVisible ? '' : ' · gizli'}`
    : '';
  // Satırlar TIKLANABİLİR: seçilen objeye 3B'de odaklanır ve obje kartı
  // (tip · ölçü · derinlik · güven · kaynak) açılır. Odak kimliği 3B
  // sahnedekiyle AYNI kuraldan üretilir (`structureFocusIds.js`).
  // Host'u geri çekilen kırmızı satır ayrı görsel dil alır (`obj-row-independent`):
  // etiket zaten BAĞIMSIZ KIRMIZI ANOMALİ der, sol şerit de host'lu metalden
  // ayırır (operatör sayfayı okumadan farkı görsün).
  // Karar durumu KARTTAN değil kayıttan okunur (`structures.labels`): tur ve
  // yeniden basım aynı kaynağı görür — satır işareti `data-label-status`ta durur.
  const labelSrc = labelSources();
  const listHtml = rows
    .map((r, i) => {
      const verdict = rowVerdict(r, labelSrc);
      const labelStatus = verdict?.status || '';
      const attrs = verdict
        ? ` data-focus-id="${verdict.focusId}" data-label-status="${labelStatus}"`
        : '';
      const cls = `obj-row${r.independent ? ' obj-row-independent' : ''}${labelStatus ? ` obj-row-${labelStatus}` : ''}`;
      const title = verdict
        ? "3B'de odakla ve obje kartını aç · doğrulama turunda gezilir"
        : "3B'de odakla ve obje kartını aç";
      return `<button type="button" class="${cls}" data-obj-idx="${i}"${attrs} title="${title}">${verdictMark(labelStatus)}${formatObjectRow(r, i + 1)}</button>`;
    })
    .join('');
  const sources = formatObjectSources(rows);
  const filterNote = tierFilterNoteText(summary);
  objectsEl.innerHTML = `
    <div style="font-size:0.68rem;font-weight:600;color:var(--muted);letter-spacing:0.04em;">🧱 OBJELER</div>
    <div style="font-size:0.8rem;font-weight:600;color:#e8f0f4;margin-top:0.15rem;">${objectListHeadline(rows, summary)}</div>
    <div class="sc-tour">
      <button type="button" class="sc-tour-btn" data-hybrid-tour aria-pressed="false" title="Objeleri klavyeyle sırayla işaretle">▶ Doğrulama turu</button>
      <span class="sc-tour-status" data-hybrid-tour-status></span>
    </div>
    ${listHtml}
    ${filterNote ? `<div style="font-size:0.6rem;color:#8ea8b8;margin-top:0.2rem;">${filterNote}</div>` : ''}
    ${sources ? `<div style="font-size:0.6rem;color:var(--muted);margin-top:0.15rem;">kaynak: ${sources}</div>` : ''}
    <div style="font-size:0.62rem;color:#8ea8b8;margin-top:0.25rem;">📍 ${statusLine}</div>
    ${marks.placed > 0 ? `<div style="font-size:0.58rem;color:var(--muted);">işaret rengi kaynağı söyler (ELIC mavi · CSV sarı · füzyon yeşil)</div>` : ''}
    ${legendLine ? `<div style="font-size:0.58rem;color:var(--muted);">📏 ${legendLine}</div>` : ''}
    ${depthLine ? `<div style="font-size:0.58rem;color:var(--muted);">📐 ${depthLine} (yüzey = 0 m)</div>` : ''}
    ${layerLine ? `<div style="font-size:0.58rem;color:var(--muted);">🗂 ${layerLine}</div>` : ''}
    ${ctx.elicNote ? `<div style="font-size:0.58rem;color:var(--muted);">${ctx.elicNote}</div>` : ''}
    ${ctx.surfaceNote ? `<div style="font-size:0.58rem;color:var(--muted);">${ctx.surfaceNote}</div>` : ''}
    <div id="unified-object-card" class="obj-card" style="display:none;"></div>
  `;
  objectsEl.style.display = '';
  // Bölüm baştan basıldı: tur düğmesi/durumu hafızadaki karardan geri yazılır
  // (yoksa her karardan sonra düğme "▶ Doğrulama turu"ya dönerdi).
  renderHybridTourState();
  return { rows, summary, marks };
}

/**
 * ÖZET bölümünü bas. "Yapılar" satırı kademe süzgecinin durumunu
 * (`tierStatsText`) yazar: kaç tespit gizli, hepsi veride duruyor.
 */
function renderStatsSection(result) {
  const statsEl = document.getElementById('unified-stats');
  if (!statsEl || !result) return;
  const s = result.imageStats || {};
  const d = result.depthResult?.stats;
  const h = result.hints?.length || 0;
  // Süzgeç sayaçı TÜM satırlar üzerinden sayılır (gizlenenler dahil).
  const tierStats = tierFilterSummary(panelState.allObjectRows, panelState.tierFilter);
  // Füzyon kademe kırılımı CANLI yüzdeden türetilir (`fusionTierCounts` → TEK
  // kaynak): analiz anında donan `result.tierCounts` çubuk oynatılınca liste ve
  // sahne kovalarıyla çelişirdi.
  const tc = fusionTierCounts(result, panelState.sensitivityPercent);
  const span = depthSpanM(panelState.allObjectRows);

  // Veri modunda "Image" satırı GÖRÜNTÜ iddiası yazmaz: ızgarayı ölçüm
  // noktaları kurdu (sayılar `dataStats`ten). Görüntü de yüklüyse birleşim
  // sayıları `dataFusionStats`ten gelir — panel sayım yapmaz.
  const dataMode = result.dataSource === 'data';
  const fused = result.dataFusionStats;
  const fusedText = fused
    ? ` · ${fused.bothCells} görüntü+veri · ${fused.imageOnlyCells} yalnız görüntü`
    : '';
  const gridRow = dataMode
    ? `<div class="us-row"><span class="us-label">Veri</span><span class="us-value">${s.filled} dolu hücre · ${s.points} nokta${fusedText}</span></div>`
    : `<div class="us-row"><span class="us-label">Image</span><span class="us-value">${s.filledCells} hücre, ${((s.matchRate || 0) * 100).toFixed(0)}% eşleşme</span></div>`;

  statsEl.innerHTML = `
    ${gridRow}
    <div class="us-row"><span class="us-label">Obje derinliği</span><span class="us-value">${span ? `${span.min.toFixed(1)}–${span.max.toFixed(1)} m (${span.count} obje ölçümü)` : 'ölçülen obje derinliği yok'}</span></div>
    <div class="us-row"><span class="us-label">Alan derinlik tahmini</span><span class="us-value">${d?.depthMin?.toFixed(1) || 0}..${d?.depthMax?.toFixed(1) || 0} m, ort ${d?.avgDepth?.toFixed(1) || 0} m · bilgi amaçlı</span></div>
    <div class="us-row"><span class="us-label">Yapılar</span><span class="us-value">${tierStatsText(tierStats)}${tc ? ` · füzyon kademeleri: ${tc.confirmed} ●güçlü · ${tc.candidate} ◌orta · ${tc.noise} zayıf` : ''}</span></div>
    <div class="us-row"><span class="us-label">İpuçları</span><span class="us-value">${h} (3D'de gösteriliyor)</span></div>
    <div class="us-row"><span class="us-label">Süre</span><span class="us-value">${result.elapsed}ms</span></div>
    <div class="us-row"><span class="us-label">Grid</span><span class="us-value">${analysisThreadLabel(result.analysisMode)}${Number.isFinite(Number(result.gridExtractionMs)) ? ` · ${Math.round(result.gridExtractionMs)}ms` : ''}</span></div>
  `;
}

export function showResults(result) {
  const resultsEl = document.getElementById('unified-results');
  if (!resultsEl) return;
  // Sonuç nesnesi TEK kaynaktır: istatistikler ve kademe süzgeci tazelemesi
  // (analizi tekrar koşmadan) bu nesneyi okur.
  panelState.lastResult = result;
  // Canlı yüzde analizin çözdüğü değerden başlar (`|| 50` YAZMA: %0 geçerlidir).
  panelState.sensitivityPercent = Number.isFinite(Number(result?.sensitivityPercent))
    ? Number(result.sensitivityPercent)
    : 50;

  // Yeni sonuç hibrit metraj dünyasında çizilir: görünüm oraya döner (kamera
  // zaten analiz sonunda çerçeveye kurulur, yeniden kurulmaz).
  setHybridWorld(HYBRID_DEFAULT_WORLD, { frame: false });

  // 2D harita çizimi TEK yoldan (analiz sonucu ve görünüm değişimi aynı
  // fonksiyonu çağırır — analiz TEKRAR KOŞMAZ).
  renderUnifiedMap(result);

  // Isı görünümü: taban yüzey HER ZAMAN manyetik çizilir; ısı ayrı katman
  // olarak kuruldu ve tercihi yalnız görünürlük okur (`applySupportView`).
  // Durum notu sahnede gerçekten ısı katmanı olup olmadığını söyler.
  panelState.supportViewApplied = applySupportView(state.scene, null).applied > 0;
  renderSupportHeatToggle();

  // Görüntü kartı: kaynak maskesi + sayaç satırı (analiz grid'ini üretirken
  // pikselleri sınıfladı; panel yalnız basar).
  renderSourceMask(result);

  const edgeStats = document.getElementById('unified-edge-stats');
  if (edgeStats && result.edgeAnalysis) {
    const edge = result.edgeAnalysis;
    edgeStats.textContent = `Resim işlem çıktısı · Kenar hücresi: ${edge.edgeCellCount} · |∇B| ort: ${edge.gradient.meanMagnitude.toFixed(3)} · ${edge.contours.levels.length} iso-seviye`;
    edgeStats.style.color = '#f5c542';
  } else if (edgeStats) {
    // Eski analizden kalan kenar satırı YENİ sonucun üstünde durmaz.
    edgeStats.textContent = '';
    edgeStats.style.color = '';
  }

  // ── OBJELER ──
  // Operatörün gördüğü SONUÇ: her obje tek satır (tip · ölçü · derinlik ·
  // güven · kaynak). Ölçü/derinlik ölçülmediyse "belirsiz" denir, sayı
  // uydurulmaz. Liste SINIRSIZDIR ve EN GÜÇLÜDEN EN ZAYIFA sıralanır: zayıf
  // (gürültü) kademesi de satır olur, "zayıf" etiketiyle sonda durur — panel
  // hiçbir tespiti gizlemez (sıra/kapsam kuralı tek kaynakta:
  // `objectSummary.hybridObjectRows`).
  //
  // Kaynak sırası: ELIC (ölçülü yapı motoru) → CSV (dilim analizi) → füzyon
  // (image+CSV z-skor zinciri). Füzyon zinciri gerçek ELIC görüntülerinde
  // obje üretmediği için ölçülü ELIC/CSV modelleri de listeye girer; her
  // satır hangi modelden geldiğini söyler. Füzyon tarafı SAHNEDE ÇİZİLEN
  // kümenin tamamıdır (`tieredStructures`) — satır `ref` ile sahne mesh'ini
  // bulur, kopya üretilmez.
  //
  // ÖLÇÜLÜ satırların kademesi de burada doğar: analizin çözduğü yüzde
  // geçilir, böylece sinyal gücü + güven ortalaması satırı güçlü/orta/zayıf
  // kovalarına dağıtır ve sahne kovası (aynı yüzde) ile liste birebir örtüşür.
  // Ölçülü ELIC satırları yalnız AYNI kareye aitse listeye girer; kapsam
  // kararı `elicEvidence()`ten gelir (sahne ile liste aynı kanıtı okur).
  const elic = elicEvidence();
  if (elic.note) setLoadNote(elic.note, '#eab308');
  const { rows } = hybridObjectRows({
    elicStructures: elic.structures,
    csvStructures: state.csvStructures,
    // Çizilen füzyon kümesi: aynı hedefe düşen kopya satır olmaz (`targetMerge`).
    fusionDetections: result.fusionDrawn || result.tieredStructures || result.structures || [],
    crossSourceEvidence: result.crossSourceEvidence || null,
    // `|| 50` YAZMA: %0 geçerli bir hassasiyettir (falsy diye %50'ye düşerdi).
    sensitivityPercent: Number.isFinite(Number(result.sensitivityPercent))
      ? Number(result.sensitivityPercent)
      : 50,
  });
  // Metraj çerçevesi analizden gelir (tek kaynak); cetvel ve işaretler bu
  // çerçeveyi okur. En/boy verilmediyse kare havuz boyutuna düşer.
  const frame = normaliseFrame({
    widthM: Number(result.frameWidthM) || readFrameFromPanel().widthM,
    lengthM: Number(result.frameLengthM) || readFrameFromPanel().lengthM,
  });
  // Dikey cetvelin dibi analizden çözülen derinlik eksenidir (varsayılan
  // `DEFAULT_DEPTH_M`, veri daha derinse uzar); en derin işaret onu aşarsa
  // cetvel yine uzar. Havuz boyutu buraya KARIŞMAZ.
  const depthFrameM = Number(result.frameDepthM) || DEFAULT_DEPTH_M;

  // Yeni analiz satırları baştan kurar: açık doğrulama turunun kuyruğu eski
  // listeye aitti (aynı sekme içinde başka bir analiz başlatıldıysa kapanır).
  stopHybridTour('newResult');
  // Obje bölümünün girdisi TAM kümedir; süzgeç bunun üzerinde uygulanır ve
  // bölüm TEK fonksiyondan basılır (`renderObjectSection`) — kademe düğmesi
  // liste + işaret + sayaçları aynı karardan tazeler, analiz tekrar koşmaz.
  panelState.allObjectRows = rows;
  panelState.objectContext = {
    frame,
    depthFrameM,
    surface: result.surfaceLabel || null,
    elicNote: result.elicNote || '',
    surfaceNote: result.surfaceNote || '',
  };
  // Kademe kararı sahneye ÖNCE uygulanır: kapatılmış kademenin nesnesi
  // çizilmediği için haritada işareti de olmaz (liste ↔ sahne birebir).
  applyTierVisibility(state.scene, panelState.tierFilter);
  renderTierFilterControls();
  renderObjectSection();
  // Kadraj ÇİZİLEN içeriğe göre kurulur: cetvel ve sahne içi künye plan
  // çerçevesinin dışına taşar (künye yakın kenarın önünde, cetvel +1.6 m).
  // `unifiedAnalysis.setupCamera` yalnız ilk bakışı kurar; ölçü/aspect
  // duyarlı çerçeveleme tek kaynaktan gelir (`viewFit.frameHybridContent`).
  frameWorldView(state.hybridWorld);

  // ── İPUÇLARI (çapraz doğrulama) ──
  // Sahnenin en kalabalık katmanı: tip · güven · derinlik olarak listelenir,
  // satıra tıklayınca 3B'de o topa uçulur, ✕ tek ipucunu sahneden kaldırır.
  // Yeni analiz listeyi ve kaldırma işaretlerini SIFIRLAR (uydurma taşıma yok).
  panelState.hints = Array.isArray(result.hints) ? result.hints : [];
  panelState.dismissedHints = new Set();
  renderHintList();

  // İstatistikler — "Yapılar" satırı kademe süzgecinin durumunu DÜRÜSTÇE söyler
  // (kaç tespit gizli, hepsi veride duruyor); bu yüzden ayrı fonksiyondadır:
  // süzgeç değişince sayaç da tazelenir.
  renderStatsSection(result);

  // Çapraz doğrulama raporu
  const cvEl = document.getElementById('unified-cv-report');
  if (cvEl && result.crossValResult) {
    const cv = result.crossValResult;
    const s = cv.stats;
    if (s && s.totalPairs > 0) {
      cvEl.style.display = '';
      cvEl.innerHTML = `
        <div style="font-size:0.68rem;font-weight:600;color:var(--muted);letter-spacing:0.04em;margin-bottom:0.4rem;">🎯 ÇAPRAZ DOĞRULAMA</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;font-size:0.68rem;">
          <span style="color:#3edc8c;">✓ ${s.matchedCount} uyumlu</span>
          <span style="color:#eab308;">✗ ${s.mismatchedCount} uyumsuz</span>
          <span style="color:#8ea8b8;">📷 ${s.unmatchedImageCount} sadece image</span>
          <span style="color:#8ea8b8;">📊 ${s.unmatchedCsvCount} sadece csv</span>
        </div>
        <div style="margin-top:0.3rem;font-size:0.68rem;">
          <span style="color:var(--muted);">Uyum:</span>
          <span style="color:${s.agreementRate > 0.7 ? '#3edc8c' : s.agreementRate > 0.4 ? '#eab308' : '#f97316'};font-weight:600;">${(s.agreementRate * 100).toFixed(0)}%</span>
          <span style="color:var(--muted);margin-left:0.5rem;">Güven:</span>
          <span style="color:${s.overallConfidence > 0.7 ? '#3edc8c' : s.overallConfidence > 0.4 ? '#eab308' : '#f97316'};font-weight:600;">${(s.overallConfidence * 100).toFixed(0)}%</span>
          ${s.matchedCount > 0 ? `<span style="color:var(--muted);margin-left:0.5rem;">Ort. derinlik farkı:</span> <span style="color:#8ea8b8;">${s.avgDepthDiff.toFixed(1)} m</span>` : ''}
        </div>
      `;
    } else {
      cvEl.style.display = '';
      cvEl.innerHTML = '<div style="font-size:0.68rem;color:var(--muted);">🎯 Çapraz doğrulama: yeterli veri yok (image + CSV gerekli)</div>';
    }
  }

  // Kaynak satırı analiz sonrası TAZE notu yazar (veri modunda ızgara
  // doluluğu/çerçeve raporu `result.dataNote`tan — panel cümle kurmaz).
  renderSourceState();
  resultsEl.style.display = '';
}

// ── Canlı Tespit Sayacı ──

function updateSensitivityCount(sensitivityVal) {
  const el = document.getElementById('unified-sensitivity-count');
  if (!el) return;
  const all = panelState.allStructures || [];
  if (all.length === 0) {
    el.textContent = '🎯 Tespit: —';
    el.title = 'Analiz henüz yapılmadı';
    return;
  }
  // Kademe kırılımı: ● güçlü (yüksek oranlı, çubuktan muaf) · ◌ orta · zayıf.
  // Zayıf kademe artık listeden düşmez: sonda, "zayıf" etiketiyle yazılır.
  // Kademe süzgeci açıksa bunu SAYAÇ yazar (`tierStatsText`): gizlenen satır
  // "listede" sayılmaz (uydurma "hepsi listede" yok).
  // Sayaç, özet satırının okuduğu AYNI canlı kırılımdan gelir (`fusionTierCounts`).
  const t = fusionTierCounts(panelState.lastResult, sensitivityVal) ?? summarizeTiers(all, sensitivityVal);
  const filter = tierFilterSummary(panelState.allObjectRows, panelState.tierFilter);
  el.textContent = `🎯 ${t.confirmed} ●güçlü · ${t.candidate} ◌orta · ${t.noise} zayıf`;
  el.title = filter.counts.total > 0
    ? `${all.length} toplam · ${tierStatsText(filter)} · güçlü → zayıf sırası`
    : `${all.length} toplam · hepsi listede (güçlü → zayıf) · zayıflar 3B'de soluk nokta`;
}

// ── Eşik Slider Bağlantıları ──

function bindThresholdSliders() {
  const sliders = [
    { id: 'cv-match-dist', label: 'cv-match-dist-label', unit: 'm' },
    { id: 'cv-depth-diff', label: 'cv-depth-diff-label', unit: 'm' },
    { id: 'cv-magnetic-diff', label: 'cv-magnetic-diff-label', unit: ` ${MAG_UNIT_LABEL}` },
  ];

  for (const s of sliders) {
    const slider = document.getElementById(s.id);
    const label = document.getElementById(s.label);
    if (slider && label) {
      slider.addEventListener('input', () => {
        label.textContent = slider.value + s.unit;
      });
    }
  }

  // Info metnini güncelle
  updateThresholdInfo();
  for (const s of sliders) {
    const slider = document.getElementById(s.id);
    if (slider) slider.addEventListener('input', updateThresholdInfo);
  }
}

function updateThresholdInfo() {
  const dist = Number(document.getElementById('cv-match-dist')?.value) || 3;
  const depth = Number(document.getElementById('cv-depth-diff')?.value) || 2;
  const mag = Number(document.getElementById('cv-magnetic-diff')?.value) || 150;
  const infoEl = document.getElementById('cv-threshold-info');
  if (infoEl) {
    const strictness = dist <= 2 && depth <= 1.5 && mag <= 100
      ? '🔴 Katı' : dist >= 5 && depth >= 3 && mag >= 300
        ? '🟢 Gevşek' : '🟡 Dengeli';
    infoEl.textContent = `${strictness} — ${dist} m mesafe, ${depth} m derinlik, ${mag} ${MAG_UNIT_LABEL} manyetik`;
  }
}

// ── Şüpheli çözümlemesi (CSV ölçüm alanı) ──

/**
 * Image grid'ini (normalize konum + nT) önbellekli olarak çıkar.
 * Pahalıdır; yalnız çelişen aday varken ve bir kez çağrılır.
 */
async function ensureImageGrid() {
  if (panelState.imageGrid) return panelState.imageGrid;
  if (!panelState.image) return null;
  try {
    // Şerit genişliği görüntüden ölçülür (`imageFrame`); sabit değer geçilmez.
    const { grid } = extractMagneticGrid(panelState.image, { gridRes: HYBRID_GRID_RES, ntRange: 500 });
    panelState.imageGrid = (grid || []).filter(c => Number.isFinite(c.nT));
  } catch (err) {
    console.warn('[UnifiedPanel] Image grid çıkarılamadı:', err);
    panelState.imageGrid = [];
  }
  return panelState.imageGrid;
}

/**
 * Çelişen adaylar için CSV alanıyla karşılaştırmayı planla (debounce).
 * Aynı imza için yeniden hesaplanmaz; sonuç `panelState.arbitration`ta tutulur.
 */
function scheduleArbitration(suspects) {
  if (suspects.length < 2) {
    panelState.arbitration = null;
    panelState.arbKey = null;
    return;
  }

  const pts = getPoints();
  const csvPoints = state.csvData?.points || [];
  const key = [
    suspects.map(s => s.index).join(','),
    pts.map(p => `${p.imageX.toFixed(3)}:${p.imageY.toFixed(3)}:${p.csvX.toFixed(2)}:${p.csvY.toFixed(2)}`).join('|'),
    csvPoints.length,
  ].join('#');
  if (key === panelState.arbKey) return;

  panelState.arbKey = key;
  panelState.arbitration = null; // hesaplanana kadar "karşılaştırılıyor"
  if (panelState.arbTimer) clearTimeout(panelState.arbTimer);
  panelState.arbTimer = setTimeout(() => { void runArbitration(key, suspects); }, 250);
}

async function runArbitration(key, suspects) {
  const csvPoints = state.csvData?.points || [];
  const imagePoints = await ensureImageGrid();
  const pts = getPoints();

  const result = arbitrateSuspects({
    controlPoints: pts.map(p => ({ imageX: p.imageX, imageY: p.imageY, csvX: p.csvX, csvY: p.csvY })),
    suspects: suspects.map(s => ({ index: s.index, label: s.label, residual: s.residual })),
    imagePoints: imagePoints || [],
    csvPoints,
  });

  // Bu arada noktalar değiştiyse sonucu YAZMA — bayat karar gösterilmez.
  if (key !== panelState.arbKey) return;
  panelState.arbitration = result;
  console.log(`[UnifiedPanel] Şüpheli çözümlemesi: ${result.decisive ? `${result.winner.label} (${result.reason})` : result.reason}`);
  updateAlignQualityUI();
}

/** Çözülemeyen durumların kullanıcıya dürüst açıklaması. */
function arbitrationNoteFor(arb) {
  const list = arb.scores.map(s => `${s.label} ${typeof s.score === 'number' ? `%${(s.score * 100).toFixed(0)}` : '—'}`).join(' · ');
  switch (arb.reason) {
    case 'csv-yetersiz':
      return 'CSV ölçüm alanı bu çelişkiyi çözecek kadar örtüşmüyor — iki noktayı birlikte gözden geçirin.';
    case 'berabere':
      return `CSV ölçüm alanı iki adayı ayırt edemedi (${list}) — iki noktayı birlikte gözden geçirin.`;
    case 'veri-yok':
      return 'Karşılaştırma için CSV ölçüm verisi yok (CSV yükleyip yeniden deneyin) — iki noktayı birlikte gözden geçirin.';
    default:
      return `CSV ölçüm alanıyla karşılaştırılıyor… (${list})`;
  }
}

// ── Interaktif Click-to-Align ──

function bindClickToAlign() {
  const canvas = document.getElementById('unified-image-canvas');
  if (!canvas || clickAlignActive) return;
  clickAlignActive = true;

  // clickToAlign modülünü başlat
  initClickToAlign(canvas, panelState.image, {
    // Asgari nokta sayısının altında aligner null gelir: state'e YAZILMAZ,
    // analiz otomatik (sınır bazlı) hizalamaya düşer ve uyarı gösterilir.
    onApply: (aligner) => {
      state.manualAligner = aligner || null;
      updateAlignQualityUI();
    },
    onClear: () => {
      state.manualAligner = null;
      updateAlignQualityUI();
    },
  });

  // Butonları bağla — uygula düğmesi asgari nokta sayısına kadar kapalıdır.
  document.getElementById('btn-manual-align-apply')?.addEventListener('click', () => {
    if (getPoints().length < MIN_CONTROL_POINTS) {
      updateAlignQualityUI(true);
      return;
    }
    if (state.manualAligner) updateAlignQualityUI();
  });

  document.getElementById('btn-manual-align-clear')?.addEventListener('click', () => {
    clearPoints();
    state.manualAligner = null;
    updateAlignQualityUI();
  });

  // Grid toggle butonu ekle
  const ctrlWrap = document.getElementById('manual-align-points')?.parentElement;
  if (ctrlWrap && !ctrlWrap.querySelector('#btn-align-grid')) {
    const gridBtn = document.createElement('button');
    gridBtn.id = 'btn-align-grid';
    gridBtn.type = 'button';
    gridBtn.className = 'mil';
    gridBtn.textContent = '⊞ Izgara';
    gridBtn.style.cssText = 'font-size:0.62rem;padding:3px 8px;';
    let gridVisible = false;
    gridBtn.addEventListener('click', () => {
      gridVisible = !gridVisible;
      toggleGrid(gridVisible);
      gridBtn.style.borderColor = gridVisible ? '#3edc8c' : '';
      gridBtn.style.color = gridVisible ? '#3edc8c' : '';
    });
    ctrlWrap.appendChild(gridBtn);
  }
}

/**
 * Nokta sayısı göstergesi + "Hizalamayı Uygula" düğmesinin etkinliği.
 * Asgari nokta sayısı TEK kaynaktan okunur (coordinateAlignment.MIN_CONTROL_POINTS).
 */
function syncAlignControls() {
  const pts = getPoints().length;
  const suspects = getSuspects();

  // Çelişen adaylarda karşılaştırma arka planda yapılır; bayat sonucu göstermemek
  // için ÖNCE planlanır (imza değiştiyse sonuç temizlenir), sonra okunur.
  if (suspects.length >= 2) scheduleArbitration(suspects);

  const arb = suspects.length >= 2 ? panelState.arbitration : null;
  const suspectNote = arb?.decisive && arb.winner
    ? ` · ⚠ ${arb.winner.label} yanlış görünüyor`
    : suspects.length
      ? ` · ⚠ ${suspects.map(s => s.label).join('+')} şüpheli`
      : '';
  const hint = document.getElementById('manual-align-points');
  if (hint) {
    if (pts === 0) {
      hint.textContent = `Henüz nokta eklenmedi — resme tıklayın (en az ${MIN_CONTROL_POINTS} nokta)`;
    } else if (pts < MIN_CONTROL_POINTS) {
      hint.textContent = `${pts}/${MIN_CONTROL_POINTS} nokta · ${MIN_CONTROL_POINTS - pts} nokta daha gerekli (sağ tık: nokta sil)`;
    } else {
      hint.textContent = `${pts} nokta · hizalama hazır${suspectNote} (sağ tık: nokta sil)`;
    }
  }

  const applyBtn = document.getElementById('btn-manual-align-apply');
  if (applyBtn) {
    const ready = pts >= MIN_CONTROL_POINTS && !!state.manualAligner;
    applyBtn.disabled = !ready;
    applyBtn.textContent = ready ? '✓ Hizalamayı Uygula' : `⛔ En az ${MIN_CONTROL_POINTS} nokta`;
  }
}

/**
 * Hizalama kalite kutusu.
 * Asgari nokta sayısının altında hizalama uygulanmaz: kutu uyarıya döner.
 */
function updateAlignQualityUI(force = false) {
  const pts = getPoints();
  const qualityEl = document.getElementById('manual-align-quality');
  syncAlignControls();
  if (!qualityEl) return;

  if (pts.length === 0 && !force) {
    qualityEl.style.display = 'none';
    return;
  }

  if (pts.length < MIN_CONTROL_POINTS) {
    qualityEl.style.display = '';
    qualityEl.innerHTML = `
      <div style="padding:0.35rem;background:rgba(249,115,22,0.08);border-radius:4px;border:1px solid rgba(249,115,22,0.45);">
        <div style="color:#f97316;font-weight:600;">⛔ Hizalama uygulanmadı</div>
        <div style="margin-top:0.2rem;color:var(--muted);font-size:0.6rem;">
          ${pts.length}/${MIN_CONTROL_POINTS} referans noktası — en az ${MIN_CONTROL_POINTS} nokta gerekli.
          2-3 noktada artık tanım gereği sıfırdır; yanlış eşleşen nokta da “mükemmel” görünür.
        </div>
        <div style="margin-top:0.2rem;color:#8ea8b8;font-size:0.58rem;">
          Eksik noktayı resme tıklayıp CSV değerini girin; yanlış olanı sağ tıkla silin.
          Analiz şimdilik otomatik (sınır bazlı) hizalamayı kullanıyor.
        </div>
      </div>
    `;
    return;
  }

  const quality = getQuality();
  if (!quality) {
    qualityEl.style.display = 'none';
    return;
  }

  qualityEl.style.display = '';
  const scoreColor = quality.score >= 70 ? '#3edc8c' : quality.score >= 40 ? '#eab308' : '#f97316';
  const rmse = Number(state.manualAligner?.rmse);

  // Şüpheli referans noktaları: artığı diğerlerinden ayrışanlar (turuncu
  // işaretli). Birden fazla aday varsa CSV ölçüm alanıyla çözümlenir ve
  // kullanıcıya TEK isim söylenir; her nokta tek tıkla silinebilir.
  const suspects = getSuspects();
  const worstSuspect = suspects.length ? suspects[0] : null;
  // Çözümleme `syncAlignControls` içinde planlanır (updateAlignQualityUI
  // başında çağrılır) — burada yalnız okunur.
  const arb = suspects.length >= 2 ? panelState.arbitration : null;
  const resolved = arb?.decisive && arb.winner ? arb.winner : null;
  const other = resolved ? arb.scores.find(s => s.index !== resolved.index) : null;
  const pct = (score) => (typeof score === 'number' ? `%${(score * 100).toFixed(0)}` : '—');

  // "Sil" yerine "düzelt": dönüşüm iki düzeltmeyi de verir — değer yanlışsa
  // olması gereken CSV, tıklama yanlışsa olması gereken piksel. Yalnız KAZANAN
  // (çözülmüş) veya TEK şüpheli için önerilir — çözülemeyen bir çelişkide
  // adaylardan birinin değerini yazmak tahmin olurdu.
  const controlPoints = getPoints().map(p => ({
    imageX: p.imageX, imageY: p.imageY, csvX: p.csvX, csvY: p.csvY,
  }));
  const fixTarget = resolved
    ? { index: resolved.index, label: resolved.label, suggested: resolved.suggested, suggestedPixel: resolved.suggestedPixel }
    : suspects.length === 1
      ? (() => {
          const idx = worstSuspect.index;
          const s = predictCsvForPoint({ controlPoints, index: idx });
          if (!s) return null;
          return {
            index: idx,
            label: worstSuspect.label,
            suggested: s,
            suggestedPixel: predictPixelForPoint({ controlPoints, index: idx }),
          };
        })()
      : null;
  const round1 = (v) => Math.round(v * 10) / 10;
  const round3 = (v) => Math.round(v * 1000) / 1000;
  const fix = fixTarget?.suggested && Number.isFinite(fixTarget.suggested.csvX) ? fixTarget : null;
  const pixelFix = fix?.suggestedPixel && Number.isFinite(fix.suggestedPixel.imageX) ? fix.suggestedPixel : null;

  // Kazanan en üstte ve vurgulu; diğer aday alternatif olarak kalır.
  const orderedSuspects = resolved
    ? [...suspects].sort((a, b) => (a.index === resolved.index ? -1 : b.index === resolved.index ? 1 : 0))
    : suspects;
  const suspectRows = orderedSuspects.map(s => {
    const isWinner = !!resolved && s.index === resolved.index;
    return `
      <div style="display:flex;align-items:center;gap:0.35rem;margin-top:0.25rem;">
        <span style="color:#f97316;font-weight:600;">${s.label}</span>
        <span style="color:var(--muted);font-size:0.6rem;flex:1;">
          ${s.residual.toFixed(1)} m sapma · diğerleri ort. ${s.othersMean.toFixed(1)} m
          ${resolved && typeof s.score === 'number' ? `· CSV uyumu ${pct(s.score)}` : ''}
        </span>
        <button type="button" class="mil" data-drop-suspect="${s.index}"
          style="font-size:0.6rem;padding:2px 6px;${isWinner ? 'border-color:#f97316;color:#f97316;font-weight:600;' : ''}">
          ${isWinner ? '✓ Önerilen · Sil' : '✕ Sil'}</button>
      </div>`;
  }).join('');

  const arbitrationNote = resolved
    ? `CSV ölçüm alanı, ${resolved.label} dışlandığında dönüşümü doğruluyor: uyum ${pct(resolved.score)}`
      + (other ? ` (${other.label} dışlandığında ${pct(other.score)} kalıyor).` : '.')
    : arb
      ? arbitrationNoteFor(arb)
      : '';

  const suspectHtml = worstSuspect ? `
    <div style="margin-top:0.3rem;padding:0.35rem;background:rgba(249,115,22,0.08);border-radius:4px;border:1px solid rgba(249,115,22,0.45);">
      <div style="color:#f97316;font-weight:600;">⚠ ${resolved
        ? `${resolved.label} yanlış görünüyor`
        : suspects.length === 1
          ? `${worstSuspect.label} şüpheli referans`
          : `${suspects.map(s => s.label).join(' ve ')} çelişiyor`}</div>
      <div style="margin-top:0.2rem;color:var(--muted);font-size:0.6rem;">
        ${resolved
          ? 'Bu noktayı silmek ve yeniden hesaplamak önerilir.'
          : suspects.length === 1
            ? 'Bu nokta, dönüşümün öngördüğü yerden belirgin şekilde sapıyor — muhtemelen yanlış eşleştirildi.'
            : `${pts.length} noktada hangisinin yanlış olduğu yalnız referans noktalarından çıkarılamaz.`}
        Görselde turuncu ve ⚠ ile işaretlidir; sağ tıkla da silinir.
      </div>
      ${arbitrationNote ? `<div style="margin-top:0.2rem;color:#8ea8b8;font-size:0.6rem;">${arbitrationNote}</div>` : ''}
      ${fix ? `
      <div style="margin-top:0.3rem;padding-top:0.3rem;border-top:1px solid rgba(249,115,22,0.25);color:#8ea8b8;font-size:0.6rem;">
        Silmek yerine düzeltebilirsiniz — hatayı dönüşüm belirliyor:
      </div>
      <button type="button" class="mil" data-fix-suspect="${fix.index}"
        style="margin-top:0.25rem;width:100%;font-size:0.62rem;padding:3px 8px;border-color:#f97316;color:#f97316;font-weight:600;">
        ✓ Değer yanlışsa: ${fix.label}'ü ${round1(fix.suggested.csvX).toFixed(1)}, ${round1(fix.suggested.csvY).toFixed(1)} m yap
        ${Number.isFinite(fix.suggested.deltaM) ? `(${fix.suggested.deltaM.toFixed(1)} m sapma)` : ''}</button>
      ${pixelFix && pixelFix.inBounds && pixelFix.plausibleClickError ? `
      <button type="button" class="mil" data-fix-pixel="${fix.index}"
        style="margin-top:0.25rem;width:100%;font-size:0.62rem;padding:3px 8px;border-color:#eab308;color:#eab308;font-weight:600;">
        ✓ Tıklama yanlışsa: ${fix.label}'ü (${round3(pixelFix.imageX).toFixed(3)}, ${round3(pixelFix.imageY).toFixed(3)}) piksele taşı
        (görüntünün %${(pixelFix.shift * 100).toFixed(1)}'i)</button>
      <div style="margin-top:0.2rem;color:#8ea8b8;font-size:0.58rem;">
        İki düzeltme aynı sapmanın izdüşümüdür; hangisinin yanlış olduğunu veri söylemez.
        Yanlış sayı girdiyseniz üsttekini, yanlış yere tıkladıysanız alttakini uygulayın.
      </div>` : pixelFix && pixelFix.inBounds ? `
      <div style="margin-top:0.2rem;color:#8ea8b8;font-size:0.58rem;">
        Tıklama hatası olamaz: değerin oturması için noktanın görüntünün
        %${(pixelFix.shift * 100).toFixed(1)}'i kadar taşınması gerekirdi — değer yanlış görünüyor.
      </div>` : pixelFix ? `
      <div style="margin-top:0.2rem;color:#8ea8b8;font-size:0.58rem;">
        Önerilen piksel görüntünün dışına düştüğü için taşıma önerilmiyor — değer yanlış görünüyor.
      </div>` : ''}
      ` : ''}
      ${suspectRows}
    </div>` : '';
  qualityEl.innerHTML = `
    <div style="padding:0.3rem;background:rgba(255,255,255,0.02);border-radius:4px;border:1px solid var(--line);">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="color:var(--muted);">Hizalama Kalitesi:</span>
        <span style="color:${scoreColor};font-weight:600;">${quality.score}/100 — ${quality.quality}</span>
      </div>
      <div style="margin-top:0.2rem;font-size:0.6rem;color:var(--muted);">
        RMSE: ${Number.isFinite(rmse) ? `${rmse.toFixed(2)} m` : '—'} · ${pts.length} nokta
      </div>
      <div style="font-size:0.6rem;color:var(--muted);">${quality.details}</div>
    </div>
    ${suspectHtml}
  `;

  // Sil düğmeleri: panel kutuyu her güncellemede yeniden yazdığı için
  // dinleyici doğrudan atanır (dinleyici birikmesi olmaz).
  qualityEl.querySelectorAll('[data-drop-suspect]').forEach(btn => {
    btn.onclick = () => {
      removePoint(Number(btn.dataset.dropSuspect));
      updateAlignQualityUI();
    };
  });

  // Önerilen düzeltmeyi uygula (noktayı silmeden değerini değiştir).
  qualityEl.querySelectorAll('[data-fix-suspect]').forEach(btn => {
    btn.onclick = () => {
      if (!fix) return;
      updatePointCsv(fix.index, round1(fix.suggested.csvX), round1(fix.suggested.csvY));
      updateAlignQualityUI();
    };
  });

  // "Değer doğru, tıklama yanlış" düzeltmesi: noktayı öngörülen piksele taşı.
  qualityEl.querySelectorAll('[data-fix-pixel]').forEach(btn => {
    btn.onclick = () => {
      if (!fix || !pixelFix) return;
      movePoint(fix.index, round3(pixelFix.imageX), round3(pixelFix.imageY));
      updateAlignQualityUI();
    };
  });
}

function bindSensitivitySlider() {
  const slider = document.getElementById('unified-sensitivity-slider');
  const badge = document.getElementById('unified-sensitivity-badge');
  const desc = document.getElementById('unified-sensitivity-desc');
  if (!slider) return;

  const updateUI = () => {
    const raw = Number(slider.value);
    const val = Number.isFinite(raw) ? raw : 50;
    const params = calculateSensitivityParameters(val);
    updateSensitivityCount(val);

    if (badge) {
      const cleanLabel = params.label.replace(/^[^a-zA-ZÇĞİÖŞÜçğıöşü]+/, '').trim();
      badge.textContent = `%${params.percent} (${cleanLabel})`;
      badge.style.color = params.badgeColor;
      badge.style.borderColor = `${params.badgeColor}44`;
      badge.style.background = `${params.badgeColor}18`;
    }
    if (desc) {
      desc.textContent = params.description;
    }
    return val;
  };

  slider.addEventListener('input', () => {
    // ANINDA ve hafif: badge/desc/sayaç metni burada yazılır (ölçüldü: 0.01 ms).
    const val = updateUI();

    // AĞIR tazleme (satır basımı + sahne kova taşıma + sahne içi künye) kare
    // başına EN FAZLA BİR kez koşar — ölçüm ve gerekçe `scheduleLiveTiers`ta.
    // Analiz TEKRAR KOŞMAZ (görüntü/CSV/füzyon zinciri, 2D harita, kamera sabit).
    scheduleLiveTiers(val);

    // Debounced canlı yenileme (füzyon/yüzey tarafı): mevcut davranış korunur.
    if (panelState.debounceTimer) clearTimeout(panelState.debounceTimer);
    panelState.debounceTimer = setTimeout(() => {
      if (panelState.image && !panelState.analyzing) {
        console.log(`[UnifiedPanel] Hassasiyet canlı yenileniyor (%${slider.value})...`);
        handleStart();
      }
    }, 150);
  });

  updateUI();
}

// ── Başlatma ──

export function bindUnifiedPanel() {
  const panel = document.getElementById('unified-panel');
  if (!panel || panel.dataset.bound === '1') return;
  panel.dataset.bound = '1';

  console.log('[UnifiedPanel] Bağlandı');
  bindThresholdSliders();
  bindSensitivitySlider();
  bindClickToAlign();
  bindObjectList();
  bindHybridStructureReview();
  // Zirve halkası seçimi: tıklama boru hattı `pick.js`te TEK yerde kalır
  // (sürükleme eşiği/çift tıklama kilidi); burada yalnız hücre çözümü + odak.
  // Tuval dinleyicileri normalde DTA yüzeyi kurulunca bağlanır (`mesh.js`);
  // HİBRİT tek başına açılışta hiç yüzey kurulmadıysa tıklama sessizce ölürdü.
  // `bindStructurePicking` kendini bir kez bağlar (dataset bayrağı).
  bindStructurePicking();
  setPeakPicker((clientX, clientY) => {
    const hit = peakAtPointer(clientX, clientY);
    if (!hit) return null;
    // Odak KURULAMADIYSA tıklama tüketilmez: sahne/kamera hazır değilken
    // yapı seçimi normal yolundan çalışsın (sessiz yutma yok).
    return focusPeakCell(hit).focused ? hit : null;
  });
  // Kayıtlı HİBRİT görünümü (3B dünya + metraj çerçevesi) dünya butonlarından
  // ÖNCE uygulanır ki butonlar kayıtlı dünyayı işaretlesin.
  restoreHybridMemory();
  bindWorldSelector();

  // Sahne katmanı düğmesi (ipuçları) — tercih hintEngine'de tek kaynak.
  const hintsBtn = document.getElementById('unified-hints-toggle');
  if (hintsBtn && hintsBtn.dataset.hintsBound !== '1') {
    hintsBtn.dataset.hintsBound = '1';
    hintsBtn.addEventListener('click', () => { void toggleHintLayer(); });
  }
  if (!panel.dataset.hintsSynced) {
    panel.dataset.hintsSynced = '1';
    window.addEventListener('votex:hints-visibility', renderHintToggle);
  }
  bindHintList();
  renderHintToggle();
  renderHintList();

  // Derinlik katmanları (her 5 m) — tercih targetMarks'ta tek kaynak.
  const layersBtn = document.getElementById('unified-depth-layers-toggle');
  if (layersBtn && layersBtn.dataset.layersBound !== '1') {
    layersBtn.dataset.layersBound = '1';
    layersBtn.addEventListener('click', toggleDepthLayers);
  }
  renderDepthLayerToggle();

  // Isı görünümü (manyetik ↔ destek) — tercih gridRender'da tek kaynak.
  const heatBtn = document.getElementById('unified-support-heat-toggle');
  if (heatBtn && heatBtn.dataset.heatBound !== '1') {
    heatBtn.dataset.heatBound = '1';
    heatBtn.addEventListener('click', toggleSupportHeat);
  }
  // Isı katmanı saydamlığı (kabartma alttan okunsun): kaydırıcı her `input`
  // olayında yalnız malzeme saydamlığını yazar (analiz/harita/kamera yok).
  const heatSlider = document.getElementById('unified-heat-opacity');
  if (heatSlider && heatSlider.dataset.heatOpacityBound !== '1') {
    heatSlider.dataset.heatOpacityBound = '1';
    heatSlider.addEventListener('input', (ev) => {
      setHeatOpacityPercent(ev?.target?.value ?? heatSlider.value);
    });
  }
  renderSupportHeatToggle();

  // Kademe süzgeci (güçlü/orta/zayıf): butonlar her analizde yeniden basılır →
  // tıklama DELEGASYON ile bağlanır (kural `ui/hybrid/tierFilter.js`).
  const tierHost = document.getElementById('unified-tier-filter');
  if (tierHost && tierHost.dataset.tierBound !== '1') {
    tierHost.dataset.tierBound = '1';
    tierHost.addEventListener('click', (ev) => {
      const btn = ev.target.closest?.('[data-tier]');
      if (btn && tierHost.contains(btn)) toggleTierFilter(btn.dataset.tier);
    });
  }
  // Arayüz belleği sıfırlanınca (SİSTEM → Arayüz) canlı süzgeç ve ısı
  // saydamlığı varsayılana döner: kayıt silindiği için panelde operatörün
  // görmediği bir kademe/saydamlık kalmaz. Yalnız bir kez bağlanır.
  if (!panel.dataset.memorySynced) {
    panel.dataset.memorySynced = '1';
    window.addEventListener(UI_MEMORY_CHANGED_EVENT, () => {
      resetTierFilterToDefault();
      resetHeatOpacityToDefault();
    });
  }
  renderTierFilterControls();

  // Görüntü + veri (CSV/DAT) tek seferde; ayrıca sadece görüntü / sadece veri
  document.getElementById('btn-unified-both')?.addEventListener('click', handleHybridPick);
  document.getElementById('btn-unified-image')?.addEventListener('click', handleImagePick);
  document.getElementById('btn-unified-data')?.addEventListener('click', handleDataPick);
  bindHybridDrop();

  // Analiz kaynağı: Görüntü (ELIC) ↔ Veri (cihaz akışı / Veri sekmesi).
  // Veri radyosuna geçişte nokta yoksa Veri sekmesinden okunur; hiç yoksa
  // durum satırı "veri yok" der (uydurma nokta üretilmez).
  document.getElementById('unified-source-image')?.addEventListener('change', () => setAnalysisSource('image'));
  document.getElementById('unified-source-data')?.addEventListener('change', () => {
    if (panelState.dataPoints.length === 0) useCsvPoints();
    else setAnalysisSource('data');
  });
  document.getElementById('btn-unified-device-points')?.addEventListener('click', () => void useDevicePoints());
  document.getElementById('btn-unified-csv-points')?.addEventListener('click', useCsvPoints);
  renderSourceState();

  // Metraj çerçevesi (en × boy, metre): yapı ölçüsü ve 3B yerleşim bu çerçeveden.
  // (Kayıtlı değer yukarıda `restoreHybridMemory` ile yazıldı.)
  document.getElementById('btn-unified-frame-from-data')?.addEventListener('click', applyFrameFromData);
  document.getElementById('btn-unified-frame-reset')?.addEventListener('click', () => {
    setFrameInputs('', '');
    // Kayıt hemen silinir: analiz koşmasa bile çerçeve geri gelmez.
    rememberHybridFrame(null);
    updateFrameNote();
    scheduleFrameReanalysis();
  });
  for (const id of ['unified-frame-width', 'unified-frame-length']) {
    document.getElementById(id)?.addEventListener('input', () => {
      updateFrameNote();
      // Yazılan çerçeve TERCİHTİR: analiz koşmasa da hatırlanır (boş = havuz
      // boyutu, kayıt temizlenir).
      storeFrame(readFrameFromPanel());
      scheduleFrameReanalysis();
    });
  }

  // Başlat
  document.getElementById('btn-unified-start')?.addEventListener('click', handleStart);

  // CSV durumunu kontrol et — TEK poller: yeniden bağlama ikinci zamanlayıcı
  // kurmaz (testler paneli her testte yeniden bağlıyor; biriken poller'lar
  // teardown sonrası DOM'suz ateşleniyordu).
  checkCsvStatus();
  clearInterval(csvStatusTimer);
  csvStatusTimer = setInterval(checkCsvStatus, 2000);

  // İlk durum
  renderSourceState();
  updateStartButton();
}
