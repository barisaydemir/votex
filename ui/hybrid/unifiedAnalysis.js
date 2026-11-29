/**
 * unifiedAnalysis.js — Tek Motorlu Birleşik Analiz
 *
 * Tek iş akışı:
 *   1. Image (birincil) → manyetik grid çıkar · YA DA veri (cihaz/CSV) → ızgara
 *   2. CSV (destek) → image grid'ini doğrula/düzelt
 *   3. Birleşik model → yapı tespiti
 *   4. Tek 3D sahne → her şeyi çiz
 *
 * Mantık:
 *   - Image birincil kaynaktır (görsel analiz)
 *   CSV destekleyici kaynaktır (sayısal doğrulama)
 *   - Görüntü YOKSA ölçüm noktaları birincil olur (`dataPoints`): aynı hücre
 *     sözleşmesi (`dataGrid.buildDataGrid`), aynı 2D/3B çizim yolu — ikinci bir
 *     analiz hattı yok.
 *   - Tek sahne, tek çizim, tek analiz
 */

import * as THREE from 'three';
import { summarizeImageEdges } from './imageProcessor.js';
// Pikselleri sınıflayan ağır adım AYRI İŞ PARÇACIKTA koşar (worker); aynı
// `extractMagneticGrid` fonksiyonu, iki yol bit-bit aynı sonucu verir.
import { extractImageGrid } from './gridWorkerClient.js';
import { stageEvent } from './analysisProgress.js';
import { calculateSensitivityParameters, tieredStructureSets, summarizeTiers } from './sensitivity.js';
import { buildStructureDetections } from './structureTiers.js';
import { classifyObjectShape } from './objectShape.js';
// Gövde kurucusu + palet: HİBRİT dünyasının tek kaynağı (`structureMeshes`).
import { detectionBodyColor, buildStructureMesh } from './structureMeshes.js';
// "Boşluğun içindeki metal" kuralı SAF modülde (tek kaynak; kayıt analizi de
// aynı çiziciyi kullanır) — ikinci bir kapsama kuralı yazma.
import { metalInsideRule } from './structureDefects.js';
import { normaliseFrame, framePointFromBounds, resolveHybridDepth, deepestDepthMeter, boundsSpan } from './frameScale.js';
// Zayıf (gürültü) nokta stili TEK kaynaktan: sayıya göre kademelenir (yarıçap +
// saydamlık). Sahne HEPSİNİ çizer; sınır yalnız `targetMarks`taki NUMARALI
// işaret bütçesidir (`sceneScale.markPlan`).
import { weakDotStyle, WEAK_DOT_BASE_OPACITY } from './sceneScale.js';
import { resetFogRange } from './viewFit.js';
import { elicitFrameDetections, elicitFrameSurface } from './elicStructures.js';
import { applyMergedConfidence, consolidateTargets } from './targetMerge.js';
// ELIC anomali genliğinin alan-adı zinciri TEK kaynakta (`objectSummary`):
// birleşik güvenin kademesi aynı sinyalle yeniden yazılır — ikinci bir ad listesi yok.
import { measuredSignalOf } from './objectSummary.js';
import { CoordinateAligner } from './coordinateAlignment.js';
import { fuseDataSources, fusionSurfaceNote } from './dataFusion.js';
import { analyzeDepth } from './depthAnalysis.js';
// Veri-yerlisi ızgara (cihaz/CSV): görüntü olmadan da harita + yüzey çizilir;
// hücre sözleşmesi görüntü grid'iyle AYNI (bkz. dataGrid.js).
import { buildDataGrid, dataGridNoteText, mergeImageIntoDataGrid } from './dataGrid.js';
import { crossValidate, findConsensusDetections } from './crossValidation.js';
import { generateHints, addHintsToScene, removeHintsFromScene } from './hybridHints.js';
import { diagnoseImageDetections } from './imageDiagnostics.js';
import {
  createMagneticSurface,
  createSupportHeatLayer,
  unifiedMapLayout,
  projectToMap,
  boundsFromPoints,
  robustDisplayRange,
  DEFAULT_NT_RANGE,
  mapCellColor,
  mapLegendLines,
  normaliseSurfaceView,
  isSupportHeatView,
  SUPPORT_VIEW_MAGNETIC,
  SUPPORT_VIEW_SUPPORT,
  sourceHatchSegments,
  SOURCE_HATCH_COLOR,
  SOURCE_HATCH_LINE_WIDTH,
} from './gridRender.js';
// Destek ve kaynak özeti (lejant/durum metninin sayıları) — tek kaynak `sourceMask`.
import { supportSummary, sourceBreakdown } from './sourceMask.js';
import { state } from '../app/state.js';
import { invalidate } from '../viewer/scene.js';
import { buildSupportPeakMarkers, clearHybridMarks } from './targetMarks.js';
// Kademe süzgeci (güçlü/orta/zayıf) TEK karardır: burada yalnız her tespitin
// hangi kademeye ait olduğu ve kademe GRUPLARININ görünürlüğü uygulanır; karar
// `tierFilter.js`te (panel de aynı fonksiyonları okur).
import { TIER_KEYS, normaliseTierFilter, tierKeyFor } from './tierFilter.js';

// ── Sabitler ──

/** Havuz sınırları (metre) */
const POOL_DEFAULTS = { size: 30, half: 15 };

// ── Tek Fonksiyonlu Analiz ──

/**
 * Tek fonksiyonda tüm analizi çalıştır.
 *
 * @param {Object} params
 * @param {HTMLImageElement} params.image - Proton ELIC ekran görüntüsü
 * @param {Array} params.csvPoints - CSV noktaları [{x,y,magnetic}]
 * @param {Object} params.csvStructures - CSV yapı tespitleri
 * @param {Object} params.options - Analiz seçenekleri
 * @returns {Promise<Object>} Tüm sonuçlar
 */
export async function runUnifiedAnalysis(params) {
  const { image, csvPoints = [], csvStructures = null, dataPoints = null, options = {} } = params;

  const {
    csvWeight = 70,        // CSV ağırlığı (%)
    soilType = 'loam',     // Toprak profili
    poolSizeM = 30,        // Havuz boyutu (m) — KARE metraj çerçevesi (eski)
    frameWidthM = null,    // Metraj çerçevesi EN (m) — verilmezse poolSizeM
    frameLengthM = null,   // Metraj çerçevesi BOY (m) — verilmezse poolSizeM
    frameDepthM = null,    // Açık derinlik isteği (m) — verilmezse frameScale varsayılanı (10 m)
    gridRes = 64,          // Grid çözünürlüğü
    ntRange = 500,         // nT aralığı
    scene = null,          // Three.js sahnesi
    showHints = true,      // İpuçlarını göster
    cvThresholds = {},     // Çapraz doğrulama eşikleri
    manualAligner = null,  // Manuel hizalama (varsa)
    sensitivityPercent = 50, // Yapı hassasiyeti %0-100 (ölçülü satırların kademesini de çizer)
    sensitivityParams = null, // Ön hesaplı eşikler (verilirse yeniden hesaplanmaz)
    // Ölçülü ELIC yapıları (`surfaceState.structures`) + görüntü haritasının
    // plan ölçüsü: çerçeveye TAŞINIP bu sahnede çizilir (bkz. elicStructures.js).
    elicStructures = null,
    elicExtent = null,
    elicSideView = false,
    // İlerleme: `{stage,label,percent,note,mode}` — panel bunu çubuk/etiket
    // olarak basar. Analiz sonucunu ETKİLEMEZ.
    onProgress = null,
  } = options;

  const report = typeof onProgress === 'function' ? onProgress : () => {};

  const sensParams = sensitivityParams || calculateSensitivityParameters(sensitivityPercent);

  // Metraj çerçevesi: en/boy operatörden gelir (boşsa kare havuz boyutu).
  // Ölçü, 3B yerleşim, yüzey, havuz kutusu ve cetvel AYNI çerçeveyi okur.
  const frame = normaliseFrame({ widthM: frameWidthM ?? poolSizeM, lengthM: frameLengthM ?? poolSizeM });
  // Derinlik ekseni (m): varsayılan `frameScale.DEFAULT_DEPTH_M`, ölçülen en
  // derin obje/ipucu onu aşarsa uzar. Havuz boyutu (`csv-pool-size`) bu ekseni
  // ARTIK belirlemez: CSV veri küpü 100 m'ye ölçekliyken hibrit sahne de 100 m
  // derin görünüyordu (10 m'lik metraj çerçevesi dev bir kuyu gibi).

  const startTime = performance.now();
  console.log('[Unified] Başlıyor...');

  // ══════════════════════════════════════════════
  // ADIM 1: Kaynak ızgarası — görüntü VARSA görüntüden, YOKSA ölçüm
  //        noktalarından (cihaz/CSV) üretilir. İki yol da aynı hücre
  //        sözleşmesini verir: `gx/gy` + merkez `(gx+0.5)/res` + `magnetic/nT`.
  // ══════════════════════════════════════════════
  // Veri modu = ÖLÇÜM NOKTALARI var. Görüntü de varsa iki kaynak AYNI
  // çerçevede birleşir (aşağıda `mergeImageIntoDataGrid`): bugüne kadar veri
  // modu görüntüyü yok sayıyordu, bu yüzden aynı turda ikisi birlikte
  // çalışamıyordu.
  const dataMode = Array.isArray(dataPoints) && dataPoints.length > 0;
  const gridOptions = {
    gridRes,
    ntRange,
    matchThreshold: sensParams.matchThreshold,
    minArea: sensParams.minArea,
  };
  let dataGrid = null;
  let dataFusion = null;
  let imageExtraction = null;
  let gridResult;
  if (dataMode) {
    const t0 = performance.now();
    // Çözünürlük ölçüm sıklığından türetilir (panel açıkça vermediyse) —
    // sabit 64, 1 m'lik saha taramasında hücrelerin çoğunu delik bırakırdı.
    dataGrid = buildDataGrid({ points: dataPoints, frame, gridRes: options.dataGridRes || 0 });
    // Görüntü de yüklüyse kendi ızgarası çıkarılır (aynı worker yolu).
    // Hizalama + birleşim aşağıda, veri ızgarasının çerçevesinde yapılır.
    if (image) {
      imageExtraction = await extractImageGrid({ image, options: gridOptions, onProgress: report });
    }
    const values = dataGrid.cells.map((c) => c.magnetic);
    gridResult = {
      grid: dataGrid.cells,
      stats: {
        ...dataGrid.stats,
        gridRes: dataGrid.gridRes,
        nTMin: values.length ? Math.min(...values) : 0,
        nTMax: values.length ? Math.max(...values) : 0,
        maskCounts: null,
        rejectedProfile: null,
      },
      frame: null,
      // Maske yalnız görüntü sınıflamasının çıktısıdır; veri ızgarası tek
      // başına koştuğunda ÜRETİLMEZ. Görüntü de varsa maskesi gerçektir.
      sourceMask: imageExtraction?.sourceMask ?? null,
      mode: 'data',
      elapsedMs: performance.now() - t0,
    };
    report(stageEvent('fusion', 0));
  } else {
    // Hassasiyet → renk eşleşme toleransı + min piksel alanı (bkz. sensitivity.js)
    // Şerit/harita çerçevesi GÖRÜNTÜDEN ölçülür (bkz. `imageFrame.js`): sabit
    // 20 px varsayımı tıklama hizalamasıyla farklı bir x uzayı üretiyordu.
    gridResult = await extractImageGrid({ image, options: gridOptions, onProgress: report });
  }
  let { grid: imageGrid, stats: imageStats, frame: imageFrame } = gridResult;
  const sourceMask = gridResult.sourceMask ?? null;
  // Hangi yolda koştuğu ve o adımın süresi sonuçla birlikte taşınır:
  // panel "worker mı, satır içi mi, veri mi" sorusunu uydurmadan yazar.
  const gridMode = gridResult.mode || 'inline';
  // Veri + görüntü birleşiminde ÖLÇÜLEN iş görüntü grid'inden çıkarımıdır;
  // yalnız veri modunda ızgaranın kuruluş süresi yazılır (uydurma sayı yok).
  const gridExtractionMs = Number(imageExtraction?.elapsedMs ?? gridResult.elapsedMs) || 0;

  // ── VERİ + GÖRÜNTÜ BİRLEŞİMİ (aynı çerçeve) ──
  // Veri ızgarası metraj çerçevesine oturur; görüntü hücreleri ÖNCE veri
  // metre uzayına hizalanır (manuel hizalama varsa o, yoksa `autoAlign`),
  // sonra `mergeImageIntoDataGrid` ile AYNI hücre uzayına yerleştirilir.
  // Böylece 2D harita, 3B yüzey, derinlik ve yapı tespiti tek ızgarayı okur.
  if (dataMode && imageExtraction) {
    const imageCells = imageExtraction.grid || [];
    const dataBounds = dataGrid?.stats?.bounds || null;
    if (dataBounds && imageCells.length > 0) {
      const imgBounds = {
        xMin: Math.min(...imageCells.map((c) => c.x)),
        xMax: Math.max(...imageCells.map((c) => c.x)),
        yMin: Math.min(...imageCells.map((c) => c.y)),
        yMax: Math.max(...imageCells.map((c) => c.y)),
      };
      // Hizalama TEK yerden: manuel dönüşüm varsa o, yoksa otomatik.
      let dataAligner = manualAligner && manualAligner.transform ? manualAligner : null;
      if (!dataAligner) {
        dataAligner = new CoordinateAligner();
        dataAligner.autoAlign(imgBounds, dataBounds);
      }
      const aligned = [];
      for (const cell of imageCells) {
        const value = Number(cell.nT ?? cell.magnetic);
        if (!Number.isFinite(value)) continue;
        const p = dataAligner.imageToCsv(cell.x, cell.y);
        aligned.push({ x: p.x, y: p.y, magnetic: value, support: Number(cell.pixelCount) || 1 });
      }
      dataFusion = mergeImageIntoDataGrid({
        dataGrid,
        imagePoints: aligned,
        dataWeight: csvWeight / 100,
        imageWeight: 1 - csvWeight / 100,
      });
      if (dataFusion?.cells?.length > 0) imageGrid = dataFusion.cells;
    }
  }
  if (!dataMode && imageFrame?.source === 'fallback') {
    console.warn('[Unified] Şerit ölçülemedi — varsayılan genişlik kullanıldı:', imageFrame.note);
  }
  // Izgara çözünürlüğü TEK değerdir: veri modunda ölçüm sıklığından türer,
  // derinlik/yapı/yüzey/harita hepsi bunu okur (ikinci bir res yok).
  const activeGridRes = dataMode ? dataGrid.gridRes : gridRes;
  // Kenar/gradyan çıktısı görüntü işlemeye aittir; veri modunda iddia edilmez.
  const edgeAnalysis = dataMode ? null : summarizeImageEdges(imageGrid, gridRes);

  if (dataMode) {
    console.log(`[Unified] 1/4 Veri grid: ${imageGrid.length} hücre (${imageStats.points} nokta), nT: ${imageStats.nTMin.toFixed(0)}..${imageStats.nTMax.toFixed(0)}`);
  } else {
    console.log(`[Unified] 1/4 Image grid: ${imageGrid.length} hücre, nT: ${imageStats.nTMin.toFixed(0)}..${imageStats.nTMax.toFixed(0)}, kenar: ${edgeAnalysis.edgeCellCount}`);
  }
  report(stageEvent('fusion', 0));

  // ══════════════════════════════════════════════
  // ADIM 2: CSV ile doğrula/düzelt (destek)
  // ══════════════════════════════════════════════
  let crossValResult = null;
  let hints = [];
  let aligner = null;

  // Veri modunda noktalar ZATEN ızgaranın kendisidir: hizalama/füzyon
  // yapılmaz (aynı ölçümleri ikinci kez sokmak kopya sayım olurdu).
  if (!dataMode && csvPoints.length > 0) {
    // Image sınırlarını bul
    const imgBounds = {
      xMin: Math.min(...imageGrid.map(p => p.x)),
      xMax: Math.max(...imageGrid.map(p => p.x)),
      yMin: Math.min(...imageGrid.map(p => p.y)),
      yMax: Math.max(...imageGrid.map(p => p.y)),
    };

    // CSV sınırlarını bul
    const csvBounds = {
      xMin: Math.min(...csvPoints.map(p => p.x)),
      xMax: Math.max(...csvPoints.map(p => p.x)),
      yMin: Math.min(...csvPoints.map(p => p.y)),
      yMax: Math.max(...csvPoints.map(p => p.y)),
    };

    // Koordinat hizalama (manuel veya otomatik)
    if (manualAligner && manualAligner.transform) {
      aligner = manualAligner;
      console.log('[Unified] Manuel hizalama kullanılıyor:', aligner.transform);
    } else {
      aligner = new CoordinateAligner();
      aligner.autoAlign(imgBounds, csvBounds);
    }

    // Çapraz doğrulama — her iki taraf da metre koordinatlarında
    // (Füzyon ADIM 3'te BİR kez koşar: aynı girişle ikinci kez hesaplamak
    // 16 bin CSV noktalı gerçek vakada ~1.4 s boşa işti.)
    if (csvStructures) {
      // Image tespitlerini 0..1 normalize → metre koordinatına çevir
      // Gelişmiş: derinlik nT gradyanından, güven çok faktörlü
      const imgDiags = diagnoseImageDetections(imageGrid, gridRes, poolSizeM, imageStats, 150);
      const imgDets = imgDiags.map(d => {
        const csvCoord = aligner.imageToCsv(d.x, d.y);
        return {
          x: csvCoord.x, y: csvCoord.y,
          type: d.type,
          depth: d.depth,
          magnetic: d.nT,
          confidence: d.confidence,
          factors: d.factors,
        };
      });

      // CSV yapı tespitleri zaten metre koordinatlarında (detectStructuresFromTerrain)
      const csvDets = [
        ...(csvStructures.chambers || []).map(d => ({
          x: d.cx || 0, y: d.cy || 0,
          type: 'oda', depth: d.topFromSurfaceM || 5,
          magnetic: d.strength || 0, confidence: 0.8,
        })),
        ...(csvStructures.tunnels || []).map(d => ({
          x: ((d.x0 || 0) + (d.x1 || 0)) / 2,
          y: ((d.y0 || 0) + (d.y1 || 0)) / 2,
          type: 'tunnel', depth: d.floorFromSurfaceM || 5,
          magnetic: d.strength || 0, confidence: 0.75,
        })),
        ...(csvStructures.metals || []).map(d => ({
          x: d.cx || 0, y: d.cy || 0,
          type: 'metal', depth: d.depthFromSurfaceM || 3,
          magnetic: d.strength || 0, confidence: 0.85,
        })),
      ];

      if (imgDets.length > 0 && csvDets.length > 0) {
        crossValResult = crossValidate({
          imageDetections: imgDets,
          csvDetections: csvDets,
          thresholds: cvThresholds,
        });

        // İpuçları üret
        hints = generateHints(crossValResult, { minConfidence: 0.4, poolSizeM });

        console.log(`[Unified] 2b/4 Çapraz: ${crossValResult.matches.length} uyumlu, ${hints.length} ipucu`);
      }
    }
  }

  // ══════════════════════════════════════════════
  // ADIM 3: Derinlik + Yapı Tespiti
  // ══════════════════════════════════════════════
  // Fusion: hem image hem CSV'yi metre koordinatında birleştir
  const alignedImageGrid = (csvPoints.length > 0 && aligner && aligner.transform)
    ? aligner.transformImageGrid(imageGrid)
    : null;

  // Füzyon çerçevesi: hücre kimliği (gx/gy) ve sınırlar korunur — 2D harita,
  // 3D yüzey ile yapı/derinlik konumları AYNI çerçeveyi kullansın.
  let fusionGrid;
  let fusionBounds = null;
  let fusionStats = null;
  if (dataMode) {
    // Ölçüm hücreleri kendi ızgarasıdır (`magnetic` + `sources:['data']` taşır).
    fusionGrid = imageGrid;
    fusionBounds = dataGrid.stats.bounds || null;
    console.log(`[Unified] 2/4 Veri ızgarası: ${fusionGrid.length} hücre · ${dataGridNoteText(dataGrid.stats).split(' · ')[0]}`);
  } else if (csvPoints.length > 0 && alignedImageGrid) {
    const fused = await fuseDataSources({
      imageGrid: alignedImageGrid.map(p => ({ x: p.csvX, y: p.csvY, nT: p.nT })),
      csvPoints: csvPoints.map(p => ({ x: p.x, y: p.y, magnetic: p.magnetic })),
      gridRes, csvWeight: csvWeight / 100, imageWeight: 1 - csvWeight / 100,
      searchRadius: 3, maxNeighbors: 8,
    });
    fusionGrid = fused.grid;
    fusionBounds = fused.bounds || null;
    fusionStats = fused.stats || null;
    console.log(`[Unified] 2/4 Fusion: ${fused.stats.filledCells} hücre, güven: ${(fused.stats.avgConfidence * 100).toFixed(0)}%`);
  } else {
    fusionGrid = fusionGridFromImage(imageGrid);
  }

  // 2D HARİTA hücreleri TEK karar: harita füzyon grid'ini çizer; füzyon boş
  // kaldıysa (ör. hizalama tüm görüntü hücrelerini dışarı taşıdı) görüntü
  // grid'ine düşer. Panel bu diziyi olduğu gibi çizer ve `sourceSummary`
  // ("Haritada kaynak") AYNI hücrelerden sayılır — iki farklı grid'i tek
  // haritaya yazmak sayıyı/deseni haritadan koparırdı.
  const mapCells = fusionGrid.length > 0 ? fusionGrid : imageGrid;

  report(stageEvent('depth', 0.1));
  const depthResult = analyzeDepth({
    fusionGrid,
    gridRes: activeGridRes, ntRange, soilType, maxDepth: 30,
  });
  report(stageEvent('depth', 1));

  // Görsel ölçek: sabit ±nT aralığı veri dışına taşarsa harita tümüyle
  // kırmızı/mavi dolar ve yüzey kabartması abartılı olur. Aralık ÖLÇÜLEN
  // değerlerden seçilir; 2D harita ile 3D yüzey AYNI ölçeği kullanır.
  const displayRange = robustDisplayRange(
    fusionGrid.map((c) => c?.magnetic ?? c?.nT),
    { fallback: ntRange },
  );

  console.log(`[Unified] 3/4 Derinlik: ${depthResult.stats.depthMin.toFixed(1)}..${depthResult.stats.depthMax.toFixed(1)}m`);

  // Yapıları tespit et: z-skor tohum + küme birleştirme + şekil sınıflandırma
  // (bkz. structureTiers.js) — burada budama YOK; keşif tohumu seedZ ile sürülür.
  report(stageEvent('structures', 0.1));
  const allStructures = buildStructureDetections({
    fusionGrid,
    depthResult,
    poolSizeM,
    frameWidthM: frame.widthM,
    frameLengthM: frame.lengthM,
    gridRes: activeGridRes,
    sensitivityParams: sensParams,
  });
  // Tek kesim noktası (bkz. sensitivity.js): ONAYLI (yüksek oranlı) tespitler
  // hassasiyet eşiğinden muaftır; yalnız ADAY kademe süzülür. Sahneye çizilen
  // (`tieredStructures`) ile `structures` (`kept`) AYNI nesnelerdir: obje
  // listesi satırı sahnedeki mesh'i `tieredStructures` üyeliğiyle bulur.
  // Liste artık `tieredStructures`in TAMAMINI yazar (zayıf kademe de satır
  // olur); `structures` elenmemiş kümeyi isteyen diğer tüketiciler için kalır.
  const { tiered: tieredStructures, kept: structures } = tieredStructureSets(allStructures, sensParams.percent);
  const tierCounts = summarizeTiers(allStructures, sensParams.percent);
  report(stageEvent('structures', 1));

  // Ölçülü ELIC yapıları metraj çerçevesine taşınır (saf hesap); obje listesi
  // satırları bu sahnedeki mesh'i REFERANSLA bulabilsin diye burada kurulur.
  // Harita ölçüsü okunamazsa hiç tespit üretilmez ve sebep panele söylenir.
  const elic = elicitFrameDetections({
    structures: elicStructures,
    extent: elicExtent,
    frame,
    sideView: elicSideView,
    // Ölçülü satırların kademesi SAHNENİN ve LİSTENİN okuduğu aynı yüzdeden
    // türetilir (`sensitivity.measuredTier`): çubuk hem sahnedeki kovayı hem
    // panel satırını aynı anda taşır.
    sensitivityPercent: sensParams.percent,
    sensitivityParams: sensParams,
  });

  // AYNI HEDEF TEK BULGU: füzyon kümesi ölçülü bir ELIC yapısının ayak iziyle
  // örtüşüyorsa (tür ailesi + derinlik uyumlu) füzyon kopyası ÇİZİLMEZ; ölçülü
  // yapı kalır ve kaynaklar kanıt olarak taşınır. Kural saf modülde
  // (`targetMerge.js`) — panel/liste aynı kararı okur.
  const crossSource = consolidateTargets({
    elicDetections: elic.detections,
    fusionDetections: tieredStructures,
  });

  // GÜVEN İKİ KAYNAKTAN: eşleşen ölçülü yapının güveni ELIC + füzyon kanıtından
  // yeniden türetilir ve kademesi AYNI kararla (`sensitivity.measuredTierEvidence`)
  // yazılır. Eşleşme ancak çerçeveye taşınmış tespitlerle kurulabildiği için
  // güven burada güncellenir; eşik/kural yeni değil, girdi güncel — sahne kovası
  // ile liste satırı böylece aynı sayıyı okur.
  applyMergedConfidence(elic.detections, crossSource.evidence, sensParams, (det) => measuredSignalOf(det?.ref));

  // Derinlik ekseni: sahnede çizilecek nesneler (yapılar + ELIC yapıları +
  // ipuçları) ÖLÇÜLEN derinlikleriyle kurulur — eksen obje derinliğinden sığ
  // kalamaz. Derinliği ölçülmemiş tespit ekseni uzatmaz (`depthKnown`).
  const depthAxis = resolveHybridDepth({
    requestedM: frameDepthM,
    deepestM: deepestDepthMeter({ structures: [...tieredStructures, ...elic.detections], hints }),
  });
  const frameDepth = depthAxis.depthM;

  // Manyetik YÜZEY kaynağı TEK karardır: ELIC GÖRÜNTÜsünün kendi grid'i
  // (yapılarla AYNI eksen eşlemesi → taşınan yapılar kendi yüzeylerinin
  // üstünde durur) varsa o çizilir; yoksa füzyon grid'i (eski davranış)
  // kullanılır. İkisini birlikte çizmek aynı çerçevede üst üste iki kabartma
  // demektir — ikinci bir yüzey yazma (bkz. elicStructures.js).
  // YÜZEY KAYNAĞI TEK KARARDIR:
  //  - veri + görüntü → 'image-data' (aynı çerçevede birleşik hücreler),
  //  - yalnız veri → 'data' (ölçüm hücreleri),
  //  - görüntü + CSV → 'fusion' (iki kaynak aynı çerçevede birleşir; 2D harita
  //    da aynı hücreleri çizer — tek kaynak),
  //  - yalnız görüntü → 'elic' (çerçeveye taşınan görüntü grid'i; taşınamazsa
  //    'fusion').
  // Birleşim varsa ELIC yüzeyi AYRICA çizilmez: aynı çerçevede iki kabartma
  // üst üste binerdi. Yapılar zaten birleşik grid'den türediği için o yüzey
  // onların altındaki doğru zemindir.
  const fusedImageCsv = !dataMode && csvPoints.length > 0 && fusionGrid.length > 0;
  const imageDataCells = dataMode ? (Number(dataFusion?.stats?.imageCells) || 0) : 0;
  const dataFusedWithImage = imageDataCells > 0;
  const elicSurface = (dataMode || fusedImageCsv)
    ? { cells: [], filled: 0, extent: null, note: '' }
    : elicitFrameSurface({
      grid: imageGrid,
      extent: elicExtent,
      frame,
      fusionAvailable: false,
    });
  const surfaceSource = dataMode
    ? (dataFusedWithImage ? 'image-data' : 'data')
    : (fusedImageCsv ? 'fusion' : (elicSurface.filled > 0 ? 'elic' : 'fusion'));
  const surfaceCells = surfaceSource === 'elic' ? elicSurface.cells : fusionGrid;

  // Sahne içi künye: çizilen yüzeyin KAYNAĞI ve ÖLÇEĞİ 3B'de okunur (panel
  // satırı kamera başka yerdeyken görünmez). Kaynak ölçüsü ELIC'te görüntü
  // HARİTAsının plan ölçüsü, füzyonda VERİ sınırlarının açıklığıdır; ikisi de
  // yoksa `sceneScale` "ölçek bilinmiyor" der — sayı uydurulmaz. Ölçek burada
  // TEKRAR hesaplanmaz (`frameScale.scaleToFrame` türetir).
  const surfaceLabel = {
    source: surfaceSource,
    filled: surfaceSource === 'elic' ? elicSurface.filled : surfaceCells.length,
    extent: surfaceSource === 'elic'
      ? elicSurface.extent
      : (dataMode ? boundsSpan(dataGrid.stats.bounds) : (boundsSpan(fusionBounds) || elicExtent)),
    frame: { widthM: frame.widthM, lengthM: frame.lengthM },
  };

  // ══════════════════════════════════════════════
  // ADIM 4: Tek 3D sahne oluştur
  // ══════════════════════════════════════════════
  if (scene) {
    report(stageEvent('scene', 0.05));
    // Eski temizle
    clearUnifiedScene(scene);

    // Yeni sahne oluştur
    const sceneGroup = new THREE.Group();
    sceneGroup.name = 'unifiedScene';
    sceneGroup.userData.votexLayer = 'hybrid'; // yalnız HİBRİT modülünde görünür

    // Yüzey (havuz tabanı) — metraj çerçevesi (en × boy)
    const surface = createSurface(frame);
    sceneGroup.add(surface);

    // Manyetik harita yüzeyi — hücreler kendi gx/gy konumuna yerleşir, veri
    // olmayan hücre delik kalır. Kaynak yukarıdaki TEK karardır: görüntü +
    // veri birlikteyse füzyon grid'i (2D haritayla AYNI hücreler), yoksa
    // çerçeveye taşınan ELIC görüntü grid'i. Renk/kabartma aralığı 2D
    // haritayla AYNI (`displayRange`) — ölçek ikinci bir yerde türetilmez.
    const magneticSurface = createMagneticSurface(surfaceCells, frame, displayRange, activeGridRes);
    magneticSurface.name = surfaceSource === 'elic' ? 'elicFrameSurface' : 'unifiedMagneticSurface';
    // ISI KATMANI (eklemeli): taban yüzeyin renkleri ELLENMEZ; ısı ayrı bir
    // mesh olarak (tabanın çocuğu, 1 cm üstte) eklenir ve yalnız görünürlüğü
    // değişir. Böylece "kapalı" hâl analizden çıkan manyetik yüzeyin birebir
    // kendisidir — taban renklerine ikinci bir yazma yolu yok.
    const heatLayer = createSupportHeatLayer(magneticSurface);
    if (heatLayer) {
      heatLayer.visible = isSupportHeatView();
      magneticSurface.add(heatLayer);
    }
    // Isı görünümünün ZİRVE İŞARETLERİ: ölçülen desteği en yüksek hücreler.
    // Yüzeyin çocuğu olarak kurulur (görünürlük/temizlik yüzeyden miras) ve
    // başlangıç görünürlüğü KAYITLI tercihten gelir — ikinci bir durum yok.
    const peaks = buildSupportPeakMarkers(magneticSurface, { visible: isSupportHeatView() });
    if (peaks) magneticSurface.add(peaks);
    sceneGroup.add(magneticSurface);

    // Yapıları çiz — tümü çizilir: gürültü soluk, ONAYLI parlak (silme yok).
    // Kademe GRUPLARINA yerleştirilir: operatör panelden bir kademeyi
    // kapatınca yalnız o grup görünmez olur — tespit sahnede KALIR (silme yok),
    // liste ve sahne aynı kararı okur (`tierFilter.js` → `applyTierVisibility`).
    const tierBuckets = createTierBuckets(sceneGroup);
    // Eşleşen füzyon kopyaları çizilmez (tek gövde); eşleşmeyenler + alanlar çizilir.
    drawStructuresByTier(tierBuckets, crossSource.fusionDrawn, poolSizeM);

    // Ölçülü ELIC yapıları (oda/tünel/metal/su) metraj çerçevesindeki
    // konumlarıyla bu sahnede de çizilir: obje listesinin ELIC satırları
    // "3B'de odakla" diyebilsin (kendi görüntü dünyasında kendi ölçeğinde
    // kalırlar — `dta` katmanı YALNIZ GÖRÜNTÜ sekmesinde görünür). Kademesi
    // olmayan ölçülü yapı "orta" kovasına girer (tek kural: `tierFilter`).
    if (elic.detections.length > 0) drawStructuresByTier(tierBuckets, elic.detections, poolSizeM);

    // İpuçlarını çiz.
    //
    // İpuçları çapraz doğrulamadan gelir ve KAYNAK (CSV) metre uzayındadır;
    // sahne ise metraj çerçevesinde ve merkezdedir. Çerçeve kaynağın boyundan
    // küçük olduğunda (ör. 10 m çerçeve · 100 m veri) ipuçları sahnenin ~10 katı
    // dışına taşıp "dev ipucu alanı" üretiyordu. Füzyon sınırlarıyla normalize
    // edilip çerçeveye yerleştirilir — yüzey ve yapı tespitleriyle AYNI zincir.
    if (showHints && hints.length > 0) {
      // `source`: çerçeveye taşınan KOPYA, kaynağını taşır — panel satırı ile
      // sahnedeki top REFERANSLA eşleşir (sıra/tahmin yok).
      const frameHints = hints.map((h) => {
        const p = framePointFromBounds(fusionBounds, h.x, h.y, frame);
        return p ? { ...h, x: p.x, y: p.y, source: h } : h;
      });
      addHintsToScene(scene, frameHints, { poolSizeM, yScale: 1 });
    }

    // Havuz kutusu — plan en × boy, derinlik ekseni ayrı (cetvelin dibi bu kutu)
    const poolBox = createPoolBox(frame, frameDepth);
    sceneGroup.add(poolBox);

    scene.add(sceneGroup);

    // Kamerayı ayarla
    setupCamera(scene, frame, frameDepth);
    invalidate();

    console.log(
      `[Unified] 4/3D Sahne oluşturuldu: ${crossSource.fusionDrawn.length} yapı (${crossSource.matched} füzyon kopyası birleşti), `
      + `${hints.length} ipucu, ${elic.detections.length} ELIC yapısı, yüzey: ${surfaceSource}`,
    );
    report(stageEvent('scene', 1));
  }

  const elapsed = (performance.now() - startTime).toFixed(0);
  console.log(`[Unified] Tamamlandı (${elapsed}ms)`);
  report(stageEvent('done', 1));

  return {
    imageGrid,
    imageStats,
    // Kaynak maskesi (eşleşen/eşik dışı/zemin piksel sınıfları): görüntü
    // kartının önizlemesi ve sayaç satırı bu nesneyi okur — panel kendi
    // sınıflamasını yapmaz.
    sourceMask,
    maskCounts: imageStats.maskCounts,
    // 2D haritanın çizdiği hücreler (panel TEK kaynaktan çizer).
    mapCells,
    // Isı görünümünün lejant/durum sayıları: çizilen YÜZEYİN ÖLÇÜLEN destek
    // aralığı (0 → N ölçüm) — panel sayı uydurmaz. Haritanın kendi künyesi
    // kendi hücrelerinden ölçer (`createUnified2DMap`); görüntü + veri
    // birlikteyken ikisi de füzyon hücreleridir (aynı sayıyı yazar).
    supportSummary: supportSummary(surfaceCells),
    // KAYNAK dökümü: 2D haritanın çizdiği hücrelerin kaçı görüntüden, kaçı
    // CSV'den, kaçı ikisinden (füzyon) beslenmiş. Isı görünümünün lejant/not
    // sayacı buradan okunur — panel ikinci bir sayım yapmaz.
    sourceSummary: sourceBreakdown(mapCells),
    // Eşik dışı KÜMELERİ: kart "en sık neden takıldı" sorusunu bu nesneden
    // yanıtlar (`sourceMask.rejectedReasonText`) — panel yeniden sınıflamaz.
    rejectedProfile: imageStats.rejectedProfile,
    edgeAnalysis,
    // Izgara çözünürlüğü ÇÖZÜLEN değerdir (veri modunda ölçüm sıklığından).
    gridRes: activeGridRes,
    // Veri-yerlisi analiz mi? Panel başlat düğmesini/notu buna göre yazar.
    dataSource: dataMode ? 'data' : null,
    dataStats: dataMode ? dataGrid.stats : null,
    // Veri + görüntü birleşimi: kaç hücre iki kaynaktan, kaçı tek kaynaktan.
    // Panel notu bunu okur; sayı uydurulmaz (yalnız veri modunda doludur).
    dataFusionStats: dataFusedWithImage ? dataFusion.stats : null,
    dataNote: dataMode
      ? [
        dataGridNoteText(dataGrid.stats),
        dataFusedWithImage ? fusionSurfaceNote(dataFusion.stats) : '',
      ].filter(Boolean).join(' · ')
      : '',
    // Ölçülü satırların kademesini çizen yüzde: liste SAHNENİN çözduğü değeri
    // okur (slider ikinci kez okunmaz, karar tek yerden gelir).
    sensitivityPercent: sensParams.percent,
    // Cetvel ve hedef işaretleri metraj çerçevesini bilmek zorunda (tek kaynak).
    // `poolSizeM` eski çağrılar için havuz boyutu olarak kalır (kare karşılığı).
    poolSizeM: Number.isFinite(Number(poolSizeM)) && Number(poolSizeM) > 0 ? Number(poolSizeM) : 30,
    frameWidthM: frame.widthM,
    frameLengthM: frame.lengthM,
    frameDepthM: frameDepth,
    depthAxis,
    fusionGrid,
    fusionBounds,
    depthResult,
    displayRange,
    structures,
    allStructures,
    tieredStructures,
    // SAHNEYE ÇİZİLEN füzyon kümesi (aynı hedefe düşen ELIC kopyaları çıkarıldı).
    // Panel listesi ve canlı kademe yolu BUNU okur — çizilmeyen kopya satır olmaz.
    fusionDrawn: crossSource.fusionDrawn,
    // Ölçülü yapı ref'i → {sources, fusionCount, fusionTypes}: satır/kart kanıtı.
    crossSourceEvidence: crossSource.evidence,
    crossSourceMatched: crossSource.matched,
    crossSourceNote: crossSource.note,
    tierCounts,
    // Çerçeveye taşınan ELIC yapıları: panel "kaç tanesi çizildi, hangi
    // ölçekle" sorusunu bu notu basarak yanıtlar (uydurma yok).
    elicDrawn: elic.drawn,
    elicSkipped: elic.skipped,
    elicNote: elic.note,
    // Manyetik yüzey kaynağı: "data" (yalnız ölçüm hücreleri), "image-data"
    // (görüntü + ölçüm verisi aynı çerçevede), "fusion" (görüntü + CSV ya da
    // görüntü grid'i boş) veya "elic" (yalnız görüntü — grid çerçeveye taşındı).
    // Panel notu bu kararı açıkça söyler; ikinci bir yüzey/ölçek türetilmez.
    surfaceSource,
    surfaceFilled: surfaceSource === 'elic' ? elicSurface.filled : surfaceCells.length,
    // Not TEK kaynaktan: veri modunda ızgaranın doluluk/çerçeve raporu,
    // görüntü modunda ELIC taşıma / füzyon notu (uydurma cümle yok).
    surfaceNote: dataMode
      ? [
        dataGridNoteText(dataGrid.stats),
        dataFusedWithImage ? fusionSurfaceNote(dataFusion.stats) : '',
      ].filter(Boolean).join(' · ')
      : (surfaceSource === 'elic'
        ? elicSurface.note
        : (fusedImageCsv ? fusionSurfaceNote(fusionStats) : "")),
    // Sahne içi künyenin girdisi (kaynak + ölçü + çerçeve): metin `sceneScale`
    // üretir, çizim `targetMarks` yapar — panel yalnız taşır.
    surfaceLabel,
    sensitivityParams: sensParams,
    hints,
    crossValResult,
    elapsed: Number(elapsed),
    // Grid çıkarımının koştuğu yol ve o adımın süresi (panel dürüstçe yazar).
    // Veri + görüntü birleşiminde "görüntü okunmadı" DENMEZ: yol dürüstçe
    // `data+image` olarak yazılır (`analysisProgress.analysisThreadText`).
    analysisMode: dataMode && imageExtraction ? 'data+image' : gridMode,
    gridExtractionMs,
  };
}

// ── Yapı Tespiti ──
// Artık structureTiers.js'te: z-skor tohumlama + 8-bağlantılı küme birleştirme
// + şekil sınıflandırma (metal/oda/tünel/boşluk). Burada güven eşiğiyle budama
// yok — tek kesim noktası sensitivity.js → tieredStructureSets (kademe dostu).

/**
 * Image grid'ini füzyon hücre biçimine çevir (CSV yokken tek kaynak image'dır).
 *
 * Alan alan yeni nesne kurmak yerine yayılım korunur: hücre kimliği (gx/gy)
 * derinlik eşleştirmesi ve kümeleme için gereklidir; kaybolursa tespitler
 * normalize konumdan yeniden türetilir ve yarım hücre kayar.
 *
 * @param {Array} imageGrid — extractMagneticGrid çıktısı
 * @returns {Array} füzyon hücreleri ({...image cell, magnetic, confidence, sources})
 */
export function fusionGridFromImage(imageGrid = []) {
  return (Array.isArray(imageGrid) ? imageGrid : [])
    .filter((cell) => Number.isFinite(Number(cell?.nT)))
    .map((cell) => ({
      ...cell,
      magnetic: Number(cell.nT),
      confidence: 0.6,
      sources: ['image'],
    }));
}

// ── 3D Yardımcılar ──

function createSurface(frameLike) {
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const geo = new THREE.PlaneGeometry(widthM, lengthM);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1a2a3a,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  return mesh;
}

/**
 * Kademe → görsel stil (Öneri 4: silme yerine soldurma + vurgu).
 *
 * `box`: obje gövdesi (ölçülmüş ayak izi kadar), `dot`: gürültü için ufak
 * nokta, `ring`: zemin halkası. Gürültü kademesi büyük gövde çizmez —
 * sahne küre/halka yığınına dönmesin (silinmiyor, yalnız noktaya iniyor).
 */
const TIER_STYLES = {
  confirmed: { emissive: 0.8, opacity: 0.95, ring: 0.65, box: true, dot: false },
  candidate: { emissive: 0.3, opacity: 0.6, ring: 0.3, box: true, dot: false },
  // Zayıf kademenin saydamlığı `sceneScale.weakDotStyle`ten gelir (sayıya göre
  // KADEMELENİR); buradaki değer yalnız seyrek saha tabanıdır — ikinci bir
  // kademe/sınır yazma.
  noise: { emissive: 0.05, opacity: WEAK_DOT_BASE_OPACITY, ring: 0, box: false, dot: true },
};

/** Ölçülmüş ayak izi yoksa kullanılan en küçük obje kenarı (m). */
const MIN_OBJECT_M = 1.2;

/**
 * Objenin ÖLÇÜLEN ayak izi (m). Ölçü yoksa en küçük kutuya düşer; uydurma
 * büyütme yapılmaz (`measured` bunu söyler).
 * @param {Object} s — tespit ({widthM, lengthM})
 */
function objectFootprint(s = {}) {
  const w = Number.isFinite(s.widthM) ? s.widthM : null;
  const l = Number.isFinite(s.lengthM) ? s.lengthM : null;
  const width = Math.max(MIN_OBJECT_M, w ?? l ?? MIN_OBJECT_M);
  const length = Math.max(MIN_OBJECT_M, l ?? w ?? MIN_OBJECT_M);
  return { width, length, measured: w !== null && l !== null };
}

/**
 * Yapılan çiz — tüm tespitler çizilir (silme/gizleme yok).
 *
 * Dışa açıktır çünkü başsız test (`ui/hybrid/__tests__/weakPointMarkers.test.js`)
 * "zayıf noktaların HEPSİ çiziliyor mu, stil sayıya göre kademeli mi" sorusunu
 * bu GERÇEK çizim yolundan ölçer; kopyasını yazma.
 */
export function drawStructures(group, structures, poolSizeM) {
  // ONAYLI en sağlam çizilsin: sıralama confirmed → candidate → noise
  const order = { confirmed: 0, candidate: 1, noise: 2 };
  const sorted = [...structures].sort((a, b) => (order[a.tier] ?? 1) - (order[b.tier] ?? 1));
  // "BOŞLUĞUN İÇİNDEKİ METAL": kural TEK yerde (`structureDefects`). Ölçülen
  // ayak izi kapsama tutmuyorsa hiçbir şey taşınmaz; taşınan metal kendi
  // başına İKİNCİ kez çizilmez (çift çizim yok).
  const innerOrder = new Map(sorted.map((item) => [item, structures.indexOf(item)]));
  const { contents, insideOf } = metalInsideRule(structures);
  const meshByIndex = new Map();

  // Zayıf (gürültü) kademe: SAYI SINIRI YOK — hepsi çizilir (eski 24 nokta
  // sınırı noktaları gizliyordu, panel ise satırlarını yazıyordu). Okunurluk
  // stil kademesinden gelir (`sceneScale.weakDotStyle`): nokta sayısı arttıkça
  // her nokta küçülür/soluklaşır. Geometri PAYLAŞILIR (yüzlerce nokta tek
  // geometri kullanır), materyal nokta başına (kaynak rengi/durumu için).
  const weakCount = sorted.filter((s) => (TIER_STYLES[s.tier] || TIER_STYLES.candidate).dot === true).length;
  const weakStyle = weakDotStyle(weakCount);
  const weakGeometry = weakCount > 0 ? new THREE.SphereGeometry(weakStyle.radiusM, 6, 6) : null;

  for (const s of sorted) {
    // Renk TEK kuraldan: ölçülen kutupluluk (negatif MAVİ / pozitif KIRMIZI),
    // yoksa tür rengi — HİBRİT 3B'si ile CANLI 3D aynı kuralı okur.
    const color = detectionBodyColor(s);
    const sourceIndex = innerOrder.get(s);
    const st = TIER_STYLES[s.tier] || TIER_STYLES.candidate;
    const fp = objectFootprint(s);
    // Host'u geri çekilen kırmızı: gövdesi açık tel kabuk + kesikli halkadır
    // (`structureMeshes.buildMetal`); sürekli halka "host'lu obje" dili olduğu
    // için bu tespitte ÇİZİLMEZ.
    const independent = s.independent === true;
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: st.emissive,
      transparent: true,
      opacity: st.dot ? weakStyle.opacity : st.opacity,
    });

    let mesh;
    if (st.dot) {
      // Gürültü: ufak nokta (küre yığını yok) — stil kademesi yukarıda bir kez
      // çözüldü, nokta sayısı ne olursa olsun hiçbiri düşmez.
      mesh = new THREE.Mesh(weakGeometry, mat);
      mesh.position.set(s.x, s.y, s.z);
    } else if (s.region) {
      // Anomali ALANI (obje değil): gövde KATI çizilmez (22 m'lik "oda"
      // görünmesin). Ama türü bilinen alan (tünel/oda/mezar) TEL KAFES
      // iskeletiyle çizilir: biçim + delik/döküntü okunur, doluluk iddiası yok
      // (0.4.658 operatör geri bildirimi: "yapı ayrıntıları daha fazla").
      // `shape: "region"` TÜR DEĞİL: alan işareti. Türü (tünel/oda) `type`tan
      // sınıflandır — aksi hâlde tünel alanı iskeletsiz plaka kalıyordu.
      const rawShape = String(s.shape || "").toLowerCase();
      const regionShape = rawShape && rawShape !== "region"
        ? s.shape
        : classifyObjectShape({ type: s.type, widthM: fp.width, lengthM: fp.length }).shape;
      const shaped = ["tunnel", "tombroom", "void", "room", "grave", "chest"].includes(String(regionShape).toLowerCase());
      if (!shaped) {
        mat.opacity = st.opacity * 0.35;
        const geo = new THREE.BoxGeometry(fp.width, 0.12, fp.length);
        mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.x, s.y, s.z);
      } else {
        mesh = buildStructureMesh({
          shape: regionShape,
          widthM: fp.width,
          lengthM: fp.length,
          heightM: s.heightM ?? null,
          material: mat,
          x0: s.x0,
          z0: s.z0,
          x1: s.x1,
          z1: s.z1,
        });
        // Kabuk TEL KAFES: alan "dolu gövde" diye okunmaz. Döküntü/göçük
        // parçaları (küçük, koyu) katı kalır — bozulmayı onlar gösterir.
        const wireMat = new THREE.MeshBasicMaterial({
          color,
          wireframe: true,
          transparent: true,
          opacity: Math.min(0.85, st.opacity * 0.9),
        });
        mesh.traverse((node) => {
          if (!node.isMesh) return;
          if (node.userData?.debris || node.userData?.relief === "collapse") return;
          node.material = wireMat;
        });
        mesh.position.set(s.x, s.y, s.z);
      }
    } else {
      // Obje: TÜRÜNE göre orantılı gövde (tünel D-kemer, mezar alçak dikdörtgen,
      // sandık bantlı kutu, küp döner gövde, oda-mezar duvarlar). Ölçülen ayak
      // izi esnetilmez; şekil `objectShape`tan, gövde `structureMeshes`ten.
      const shape = s.shape || classifyObjectShape({ type: s.type, widthM: fp.width, lengthM: fp.length }).shape;
      mesh = buildStructureMesh({
        shape,
        widthM: fp.width,
        lengthM: fp.length,
        heightM: s.heightM ?? null,
        material: mat,
        metalClass: s.metalClass ?? null,
        metalSpread: s.metalSpread ?? null,
        independent,
        x0: s.x0,
        z0: s.z0,
        x1: s.x1,
        z1: s.z1,
      });
      mesh.position.set(s.x, s.y, s.z);
    }
    // `structure` = SATIRIN kaynak ölçüm nesnesi (`ref`): obje listesi satırı
    // sahne mesh'ini böyle bulur. `drawn` = çizilen (çerçeveye eşlenmiş) kopya —
    // kamera yarıçapı ölçülen değil ÇİZİLEN ölçüden okunur.
    // Gövde kurucusunun yazdığı `userData` KORUNUR (`shape`, `breach`,
    // `heightM`, `relief`): baştan yazmak delik/kusur bilgisini siliyordu.
    mesh.userData = { ...(mesh.userData || {}), structure: s.ref ?? s, drawn: s };
    meshByIndex.set(sourceIndex, mesh);
    // Bu gövdenin İÇİNE çizilecek metaller (kural yukarıda bir kez çözüldü).
    if (!insideOf.has(sourceIndex)) group.add(mesh);

    // Halka (gürültüde ve anomali alanında yok — yalnız ONAYLI/ADAY objede)
    if (st.ring > 0 && !s.region && !independent && !insideOf.has(sourceIndex)) {
      const radius = Math.max(fp.width, fp.length) / 2;
      const ringGeo = new THREE.RingGeometry(radius * 1.0, radius * 1.25, 20);
      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: st.ring,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      // İşaret: halka yapının PARÇASI değildir (kesikli kenar/gömülme ondan
      // okunmaz) — çiziciler bu bayrakla atlar. `footprintRingFor` ise reveal
      // çarpanının halkaya da uygulanması için sahibini taşır.
      ring.userData.footprintRing = true;
      ring.userData.footprintRingFor = mesh;
      // AYAK İZİ HALKASI YATAYDIR (0.4.660): `lookAt(0, s.y, 0)` halkayı dünya
      // merkezine çeviriyordu — eksende olmayan her gövdede halka dikeyleşiyor
      // ve gövdenin çevresinde dikey bir çember gibi görünüyordu (gerçek
      // kayıtta ölçüldü: 2,6 × 2,8 × 0,8 kutu). RingGeometry XY düzleminde
      // doğar; yatay ayak izi için X ekseninde −90° döner.
      const bodyHeight = Number(mesh.userData?.heightM) || 0;
      ring.rotation.x = -Math.PI / 2;
      // Halka gövdenin TABANINA oturur (merkezdeyse gövdenin içinden geçer).
      ring.position.set(s.x, s.y - bodyHeight / 2 + 0.02, s.z);
      group.add(ring);
    }
  }

  // ── Boşluğun içine metal ───────────────────────────────────────
  // Metal gövdesi, onu KAPSAYAN odanın ÇOCUĞU olarak kurulur: konumu gövdeye
  // GÖRELİDİR (ölçülen x/z farkı) ve oda yüksekliğinin içine kırpılır — metal
  // duvarın dışına taşmaz. Renk yine tek kuraldan (`detectionBodyColor`).
  for (const [bodyIndex, members] of contents) {
    const host = meshByIndex.get(bodyIndex);
    if (!host) continue;
    const body = structures[bodyIndex];
    const hostHeight = Number(host.userData?.heightM) || 0;
    for (const metalIndex of members) {
      const item = structures[metalIndex];
      if (!item) continue;
      const mfp = objectFootprint(item);
      const memberMat = new THREE.MeshStandardMaterial({
        color: detectionBodyColor(item),
        emissive: detectionBodyColor(item),
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: Math.min(1, (TIER_STYLES[item.tier] || TIER_STYLES.candidate).opacity + 0.15),
      });
      const member = buildStructureMesh({
        shape: "metal",
        widthM: mfp.width,
        lengthM: mfp.length,
        heightM: item.heightM ?? null,
        material: memberMat,
        metalClass: item.metalClass ?? null,
        metalSpread: item.metalSpread ?? null,
      });
      const relX = Number(item.x) - Number(body.x);
      const relZ = Number(item.z) - Number(body.z);
      const limit = Math.max(0, hostHeight / 2 - (Number(member.userData?.heightM) || 0) / 2);
      const relY = Math.max(-limit, Math.min(limit, Number(item.y) - Number(body.y) || 0));
      member.position.set(relX, relY, relZ);
      member.userData = { ...member.userData, structure: item.ref ?? item, drawn: item, insideBody: true };
      host.add(member);
    }
    host.userData.insideMembers = members.length;
    // `group.add(host)` YOK: gövde zaten grupta. Yeniden eklemek three'de
    // çocuğu listeye SONA taşır (sıra → çizim sırası değişirdi).
  }
}

// ── Kademe grupları (güçlü · orta · zayıf) ───────────────────
//
// Neden: paneldeki kademe süzgeci ("zayıfı gizle") LİSTE ile SAHNE için TEK
// karar olmalı. Tespitler kademe kovalarına çizilir; süzgeç yalnız kovanın
// `visible` bayrağını yazar — hiçbir mesh sahneden çıkarılmaz ("hiçbir tespit
// silinmesin" sözleşmesi). Kovalar `unifiedScene`in İÇİNDEDİR ve `votexLayer`
// ETİKETİ TAŞIMAZ: dünya görünürlüğü (`rail.applyLayerVisibility`) ve kadraj
// yalnız katman kökünü gördüğü için süzgeç kamera kararını etkilemez.

/** Kademe kovalarını taşıyan grubun adı (temizlik katman köküyle birlikte). */
export const TIER_GROUP_HOST = "unifiedTiers";
/** Kova adı ön eki (`unifiedTier:noise` gibi). */
export const TIER_GROUP_PREFIX = "unifiedTier:";

/**
 * Kademe kovalarını kur (varsa yeniden kullan).
 * @param {THREE.Object3D} sceneGroup — `unifiedScene` grubu
 * @returns {Object<string, THREE.Group>} kademe → grup
 */
export function createTierBuckets(sceneGroup) {
  let host = sceneGroup.getObjectByName(TIER_GROUP_HOST);
  if (!host) {
    host = new THREE.Group();
    host.name = TIER_GROUP_HOST;
    sceneGroup.add(host);
  }
  const buckets = {};
  for (const key of TIER_KEYS) {
    let bucket = host.getObjectByName(`${TIER_GROUP_PREFIX}${key}`);
    if (!bucket) {
      bucket = new THREE.Group();
      bucket.name = `${TIER_GROUP_PREFIX}${key}`;
      bucket.userData.tierKey = key;
      host.add(bucket);
    }
    buckets[key] = bucket;
  }
  return buckets;
}

/**
 * Yapıları kademelerine göre çiz (her kademe kendi kovasında).
 *
 * Çizim kuralları `drawStructures`ta kalır; burada yalnız ait olduğu kova
 * seçilir — kademe eşlemesi tek kaynaktan (`tierFilter.tierKeyFor`).
 */
function drawStructuresByTier(buckets, structures, poolSizeM) {
  const list = Array.isArray(structures) ? structures : [];
  for (const key of TIER_KEYS) {
    const group = buckets?.[key];
    if (!group) continue;
    const tiered = list.filter((s) => tierKeyFor(s) === key);
    if (tiered.length > 0) drawStructures(group, tiered, poolSizeM);
  }
}

/**
 * Kademe süzgecini SAHNEDEKİ kovalara uygula (liste kararıyla AYNI fonksiyon).
 *
 * Kapatılan kademenin nesneleri sahnede kalır, yalnız çizilmez (`visible:false`);
 * odak/işaret yolu ("3B'de odakla") görünürlük zincirini okuduğu için kapalı
 * kademeye uçulmaz ve oraya işaret konmaz.
 *
 * @param {THREE.Scene|null} scene
 * @param {Object|null} filter — {confirmed, candidate, noise} boolean kümesi
 * @returns {{applied:number, filter:Object, hiddenTiers:string[]}}
 */
export function applyTierVisibility(scene, filter) {
  const f = normaliseTierFilter(filter);
  const hiddenTiers = TIER_KEYS.filter((key) => f[key] !== true);
  const host = scene?.getObjectByName?.(TIER_GROUP_HOST) || null;
  if (!host) return { applied: 0, filter: f, hiddenTiers };
  let applied = 0;
  for (const bucket of host.children) {
    const key = bucket.userData?.tierKey;
    if (!TIER_KEYS.includes(key)) continue;
    bucket.visible = f[key] === true;
    applied += 1;
  }
  if (applied > 0) invalidate();
  return { applied, filter: f, hiddenTiers };
}

/**
 * ÖLÇÜLÜ tespitleri kademe kovaları arasında TAŞI — analiz TEKRAR KOŞMAZ.
 *
 * Neden gerekli: hassasiyet çubuğu oynatılınca ölçülü satırların kademesi
 * (`sensitivity.measuredTierEvidence`) değişir ama sahnedeki mesh eski kovada
 * kalırsa liste "orta" derken tespit "zayıf" kovasında (ya da gizli bir kovada)
 * durur. Analizi baştan koşmak bu eşleşmeyi kurardı ama ağır: operatör çubuğu
 * çekerken liste ve künye anında dönmeli.
 *
 * Taşıma KONUMU DEĞİŞTİRMEZ (`attach` dünya dönüşünü korur — kovalar kimlik
 * dönüşümlüdür) ve kadraj KIPIRDAMAZ: kovalar `unifiedScene`in içindedir, süzgeç
 * kuralının aynısı (`refitIfContentGrew` çağrılmaz). Görünürlük yeniden
 * uygulanır çünkü taşınan tespit kapalı bir kovaya girebilir.
 *
 * @param {THREE.Scene|null} scene
 * @param {Array<{ref:Object, tier:string}>} assignments — ölçülü satırların
 *   kaynak nesnesi → yeni kademe (`tierFilter.rowBucketAssignments`)
 * @returns {{scanned:number, moved:number}} taşınan/kontrol edilen tespit sayısı
 */
export function retierSceneStructures(scene, assignments = []) {
  const list = (Array.isArray(assignments) ? assignments : []).filter((a) => a && a.ref && typeof a.ref === "object");
  if (list.length === 0) return { scanned: 0, moved: 0 };
  const host = scene?.getObjectByName?.(TIER_GROUP_HOST) || null;
  if (!host) return { scanned: 0, moved: 0 };

  const targets = new Map();
  for (const a of list) targets.set(a.ref, a.tier);
  const buckets = {};
  for (const key of TIER_KEYS) buckets[key] = host.getObjectByName(`${TIER_GROUP_PREFIX}${key}`) || null;

  const refOf = (obj) => obj?.userData?.structure || obj?.userData?.csvStructure;
  // ÖNCE TOPLA, sonra taşı: taşıma kovaları değiştirir, canlı ağaç üzerinde
  // gezerken taşınan düğüm kendi yeni kovasında İKİNCİ kez bulunurdu (sayım
  // ve "zaten doğru kovada" kararı bozulurdu).
  const found = [];
  const collect = (node, bucketKey) => {
    for (const child of node.children) {
      const ref = refOf(child);
      if (ref && targets.has(ref)) {
        found.push({ child, bucketKey });
        continue; // yapı kökü bulundu: dalın içine inilmez (çift sayım yok)
      }
      collect(child, bucketKey);
    }
  };
  for (const bucket of host.children) {
    const key = bucket.userData?.tierKey;
    if (!TIER_KEYS.includes(key)) continue;
    collect(bucket, key);
  }

  let moved = 0;
  for (const { child, bucketKey } of found) {
    const next = targets.get(refOf(child));
    if (!next || next === bucketKey || !buckets[next]) continue;
    // `attach`: dünya konumu/dönüşü korunur (kovalar kimlik dönüşümlü olsa da
    // taşıma ÖLÇÜYÜ bozamaz).
    buckets[next].attach(child);
    moved += 1;
  }
  if (moved > 0) invalidate();
  return { scanned: found.length, moved };
}

/**
 * Havuz kutusu — plan çerçevesi en × boy, derinlik ekseni ayrı.
 *
 * Derinlik (y) çerçevesi metraj çerçevesinden BAĞIMSIZDIR: derinlik cetvelinin
 * dibi bu kutudur. Kutu derinliği `frameDepth`tir (`frameScale.resolveHybridDepth`)
 * — varsayılan 10 m, ölçülen obje/ipucu daha derinse ona göre uzar.
 */
function createPoolBox(frameLike, depthM = null) {
  const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
  const depth = Number.isFinite(Number(depthM)) && Number(depthM) > 0 ? Number(depthM) : widthM;
  const geo = new THREE.BoxGeometry(widthM, depth, lengthM);
  const edges = new THREE.EdgesGeometry(geo);
  const mat = new THREE.LineBasicMaterial({ color: 0x3edc8c, transparent: true, opacity: 0.5 });
  const box = new THREE.LineSegments(edges, mat);
  box.position.y = -depth / 2;
  return box;
}

/**
 * İLK bakış konumu (yapılar çizilirken).
 *
 * KADRAJ kuralı burada DEĞİLDİR: asıl çerçeveleme, ÇİZİLEN içeriğe (cetvel +
 * sahne içi künye plan çerçevesinin dışına taşar) ve görüntü oranına göre
 * `ui/hybrid/viewFit.js` → `frameHybridContent` ile kurulur; panel onu
 * işaretler çizildikten hemen sonra çağırır. Buradaki kaba `max(en, boy) × 2`
 * yalnız marş anı içindir (küçük çerçevede cetvel/künyeyi kadraj dışında
 * bırakıyordu) — ikinci bir çerçeveleme kuralı yazma.
 */
function setupCamera(scene, frameLike, depthM = null) {
  // Camera ve controls state'te olmalı
  if (state.camera && state.controls) {
    const { widthM, lengthM } = normaliseFrame(frameLike, { fallbackM: 30 });
    const depth = Number.isFinite(Number(depthM)) && Number(depthM) > 0
      ? Number(depthM)
      : Math.max(widthM, lengthM);
    const dist = Math.max(widthM, lengthM) * 2;
    state.camera.position.set(dist * 0.6, dist * 0.4, dist * 0.5);
    state.controls.target.set(0, -depth / 4, 0);
    state.controls.update();
  }
}

/**
 * Birleşik analiz sahnesini sahneden tamamen kaldır (geometri/materyal dispose edilir).
 * HİBRİT modülünden çıkınca rail.js bu fonksiyonu çağırır — gizlemek yerine temizler.
 * @param {THREE.Scene} scene
 * @returns {boolean} bir şey kaldırıldı mı
 */
export function clearUnifiedScene(scene) {
  if (!scene) return false;
  let removed = false;
  // Cetvel + numaralı hedef işaretleri de HİBRİT sahnesine aittir: sekmeden
  // çıkınca temizlenir (aksi hâlde ölçek/işaretler yanlış bağlamda kalır).
  removed = clearHybridMarks(scene) || removed;
  // Eski unified sahneyi temizle
  const existing = scene.getObjectByName('unifiedScene');
  if (existing) {
    existing.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
    scene.remove(existing);
    removed = true;
  }

  // Eski ipuçlarını temizle
  removed = removeHintsFromScene(scene) || removed;
  // Sahnenin global sisi varsayılana döner: HİBRİT kadrajı onu içeriğe göre
  // kurar (`viewFit` → `applyFogRange`); sahne kaldırılınca arazi zarfı geri
  // gelmeli, yoksa görüntü/CSV görünümü hibrit zarfıyla çizilirdi.
  resetFogRange(scene.fog);
  return removed;
}

// ── 2D Harita ──

/**
 * Image + CSV birleşik 2D haritasını çiz.
 *
 * Harita KARE çerçeveye oturur (hücreler kare kalır, iki eksen aynı metrikle
 * ölçeklenir; dikdörtgen tuvalde çerçeve ortalanır). Hücreler `gx/gy`
 * konumuna yerleşir — dizideki sıraya göre değil — ve veri olmayan hücre
 * boyanmaz (delik). CSV noktaları füzyon sınırları (`options.bounds`) ile AYNI
 * çerçevede gösterilir; kendi min/max'ıyla ölçeklenirse hücrelere göre kayar.
 *
 * @param {Array} cells — füzyon grid'i (CSV yoksa image grid'i)
 * @param {Array} csvPoints — [{x,y,magnetic}] (metre)
 * @param {number} canvasW
 * @param {number} canvasH
 * @param {number} [ntRange=500]
 * @param {Object} [edgeAnalysis] — image işlem çıktısı (kontur + gradyan);
 *   kontur birimi hücre indeksidir ve hücre ızgarasıyla aynı çerçevede çizilir
 * @param {{gridRes?: number, bounds?: Object, sourceSummary?: Object, view?: string}} [options]
 *   `sourceSummary`: haritanın kaynak dökümü; destek özeti BURADAN ALINMAZ —
 *   her zaman `cells`ten ölçülür (künye çizilen hücreleri anlatır)
 * @returns {HTMLCanvasElement}
 */
export function createUnified2DMap(cells, csvPoints, canvasW, canvasH, ntRange = DEFAULT_NT_RANGE, edgeAnalysis = null, options = {}) {
  const layout = unifiedMapLayout(cells, canvasW, canvasH, options.gridRes);
  const { res, size, ox, oy, step, values, filled, support, sources } = layout;
  const range = Number.isFinite(ntRange) && ntRange > 0 ? ntRange : DEFAULT_NT_RANGE;
  // ÖLÇEK: verilirse hücre rengi `signedScale.colorFor`dan gelir (sıfır yeşil,
  // asimetrik min..max). Ölçüm çubuğu da AYNI nesneyi okur — ikinci rampa yok.
  const scale = options.scale && options.scale.ok === true ? options.scale : null;
  // Görünüm: verilmezse KAYITLI tercih (`gridRender.isSupportHeatView`).
  const view = normaliseSurfaceView(options.view ?? null);

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  // Zemin: veri olmayan her yer bu rengi korur → delik boyanmaz.
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Hücreler — konum gx/gy (dizideki sıra değil)
  for (let gy = 0; gy < res; gy++) {
    for (let gx = 0; gx < res; gx++) {
      const i = gy * res + gx;
      if (filled[i] !== 1) continue;
      // TABAN her zaman SAF manyetik renk: destek oranı buraya GİRMEZ
      // (solgunlaştırma yok). Isı açıksa aşağıdaki katman geçişi üstüne çizilir.
      const [r, g, b] = scale
        ? scale.colorFor(values[i])
        : mapCellColor(SUPPORT_VIEW_MAGNETIC, { has: true, value: values[i], ratio: support[i] }, range);
      ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
      ctx.fillRect(ox + gx * step, oy + gy * step, step + 1, step + 1);
    }
  }

  // ISI KATMANI geçişi (yalnız ısı görünümünde): taban hücrelerin ÜSTÜNE
  // ÖLÇÜLEN destek rengi çizilir — tabanın renkleri değiştirilmez, katman
  // eklenir. Kapatınca aynı tuval yeniden yalnız tabanla çizilir.
  if (view === SUPPORT_VIEW_SUPPORT) {
    for (let gy = 0; gy < res; gy++) {
      for (let gx = 0; gx < res; gx++) {
        const i = gy * res + gx;
        if (filled[i] !== 1) continue;
        const [r, g, b] = mapCellColor(view, { has: true, value: values[i], ratio: support[i] }, range);
        ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
        ctx.fillRect(ox + gx * step, oy + gy * step, step + 1, step + 1);
      }
    }
  }

  // KAYNAK deseni (yalnız ısı görünümü): renk desteği kodladığı için kaynak
  // (görüntü / CSV / füzyon) ikinci bir renk kanalına sığmaz — hücrenin içine
  // çizilen taramayla okunur. Segmentler TEK kaynaktan (`gridRender.
  // sourceHatchSegments`); yalnız görüntü hücreleri işaretsizdir.
  if (view === SUPPORT_VIEW_SUPPORT) {
    ctx.strokeStyle = SOURCE_HATCH_COLOR;
    ctx.lineWidth = SOURCE_HATCH_LINE_WIDTH;
    for (let gy = 0; gy < res; gy++) {
      for (let gx = 0; gx < res; gx++) {
        const i = gy * res + gx;
        if (filled[i] !== 1) continue;
        const segments = sourceHatchSegments(sources[i], ox + gx * step, oy + gy * step, step);
        if (segments.length === 0) continue;
        for (const [[x0, y0], [x1, y1]] of segments) {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }
    }
  }

  // İşlem tarafı çıktısı: iso-nT konturları + gradyan yön okları.
  const gradient = edgeAnalysis?.gradient;
  if (gradient || edgeAnalysis?.contours?.segments?.length) {
    const scale = size / Math.max(1, res - 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 1;
    for (const segment of edgeAnalysis?.contours?.segments || []) {
      const a = segment[0], b = segment[1];
      ctx.beginPath();
      ctx.moveTo(ox + a[0] * scale, oy + a[1] * scale);
      ctx.lineTo(ox + b[0] * scale, oy + b[1] * scale);
      ctx.stroke();
    }

    const gradientRes = Math.round(Math.sqrt(gradient?.magnitude?.length || 0));
    if (gradientRes > 0) {
      const stride = Math.max(1, Math.ceil(gradientRes / 16));
      const maxMag = gradient.maxMagnitude || 0;
      const cellW = size / gradientRes;
      ctx.strokeStyle = 'rgba(255,226,92,0.9)';
      for (let gy = 0; gy < gradientRes; gy += stride) for (let gx = 0; gx < gradientRes; gx += stride) {
        const i = gy * gradientRes + gx, mag = gradient.magnitude[i];
        if (!Number.isFinite(mag) || mag < maxMag * 0.2) continue;
        const dx = gradient.gradientX[i], dy = gradient.gradientY[i], len = Math.hypot(dx, dy) || 1;
        const x = ox + (gx + 0.5) * cellW, y = oy + (gy + 0.5) * cellW;
        const length = cellW * stride * 0.8;
        const ex = x + dx / len * length, ey = y + dy / len * length, head = length * 0.28;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey);
        ctx.moveTo(ex, ey); ctx.lineTo(ex - dx / len * head - dy / len * head * 0.65, ey - dy / len * head + dx / len * head * 0.65);
        ctx.moveTo(ex, ey); ctx.lineTo(ex - dx / len * head + dy / len * head * 0.65, ey - dy / len * head - dx / len * head * 0.65); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // CSV noktaları — hücrelerle AYNI çerçeve (füzyon sınırları)
  const points = Array.isArray(csvPoints) ? csvPoints : [];
  if (points.length > 0) {
    const bounds = options.bounds || boundsFromPoints(points);
    ctx.fillStyle = '#ffffff';
    for (const p of points) {
      const { px, py } = projectToMap(p.x, p.y, bounds, layout);
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Harita çerçevesi (veri alanı) + künye
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, oy + 0.5, size - 1, size - 1);

  // Künye metni TEK kaynaktan (`gridRender.mapLegendLines`): hangi görünümde
  // neyin okunduğunu ve ölçülen destek aralığını yazar. Kutu ÖLÇÜLEN metne göre
  // genişler: ısı görünümünün destek satırı ("destek ölçülemedi (ölçüm sayısı
  // yok)") sabit 120 px kutuda dışarı taşıyordu.
  //
  // Destek özeti HARİTANIN KENDİ hücrelerinden okunur: dışarıdan gelen özet
  // başka bir grid'i (ör. yalnız görüntü hücrelerini besleyen 3B yüzeyi)
  // anlatabilir ve künye haritanın rengiyle çelişirdi — CSV varsa harita
  // füzyon hücrelerini çizer, destek oranı onlara göre normalize edilir.
  ctx.font = '8px monospace';
  const legendLines = mapLegendLines({
    view,
    res,
    summary: supportSummary(cells),
    sources: options.sourceSummary || null,
  });
  const legendTextW = legendLines.reduce((max, line) => Math.max(max, ctx.measureText(line.text).width), 0);
  const legendW = Math.max(120, Math.ceil(legendTextW) + 12);
  const legendH = Math.max(58, 13 + (legendLines.length - 1) * 12 + 6);
  const legendX = ox + 8, legendY = oy + size - legendH - 8;
  ctx.fillStyle = 'rgba(0,0,0,0.72)';
  ctx.fillRect(legendX, legendY, legendW, legendH);
  legendLines.forEach((line, i) => {
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, legendX + 6, legendY + 13 + i * 12);
  });

  return canvas;
}
