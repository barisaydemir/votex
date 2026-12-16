/**
 * liveAnalysis.test.js — CANLI 3D analiz adımı: EKRANDAKİ hücreler HİBRİT'in
 * motorundan geçer, satır metni tek kaynaktan gelir, veri değişince satır
 * yeniden analiz ister.
 *
 * Ölçülen iddialar:
 *  - Adım KENDİ tespit kuralını yazmaz: sonuç, `structureTiers` + `sensitivity`
 *    doğrudan çağrıldığında çıkan kümeyle BİREBİR aynıdır.
 *  - Eşik hassasiyetten gelir (`calculateSensitivityParameters`), panelde ikinci
 *    bir eşik yoktur.
 *  - Tespitler ölçülen çerçevenin içinde ve derinliği ölçülmüş olarak döner.
 *  - Boş hücrede tespit uydurulmaz; satır sebebi söyler.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDataGrid, suggestDataGridRes } from "../../hybrid/dataGrid.js";
import { analyzeDepth } from "../../hybrid/depthAnalysis.js";
import { robustDisplayRange } from "../../hybrid/gridRender.js";
import { calculateSensitivityParameters, tieredStructureSets } from "../../hybrid/sensitivity.js";
import { buildStructureDetections } from "../../hybrid/structureTiers.js";
import { formatObjectCounts, objectRows } from "../../hybrid/objectSummary.js";
import { createDetectionTracker } from "../liveDetectionTrack.js";
import {
  AUTO_ANALYZE_INTERVAL_CHOICES,
  AUTO_ANALYZE_MIN_INTERVAL_MS,
  LIVE_ANALYSIS_SENSITIVITY,
  LIVE_VISIBLE_ROW_LIMIT,
  analyzeLiveCells,
  autoAnalyzeIntervalText,
  normaliseAutoAnalyzeInterval,
  liveAnalysisNoteText,
  liveAnalysisText,
  liveRowLimitFor,
  liveRowLimitText,
  liveRowLimitToggleText,
  shouldAutoAnalyze,
  withScanPosition,
} from "../liveAnalysis.js";

const FRAME = { widthM: 6.6, lengthM: 6.6 };
const SPAN_M = 6;

/**
 * Sentetik tarama: 0,25 m aralıklı düz ızgara, sabit taban + küçük gürültü.
 * `hot` güçlü POZİTİF tepe (metal), `hollow` geniş NEGATİF çukur (boşluk/oda).
 */
function scan({ hot = null, hollow = null } = {}) {
  const points = [];
  // Birden çok çukur verilebilir: düzensiz (çentikli) düşük bölgeler tek
  // simetrik Gauss'la kurulamıyor — boşluk sınıfı biçimden okunur.
  const hollows = Array.isArray(hollow) ? hollow : hollow ? [hollow] : [];
  const step = 0.25;
  for (let y = -SPAN_M / 2; y <= SPAN_M / 2 + 1e-9; y += step) {
    for (let x = -SPAN_M / 2; x <= SPAN_M / 2 + 1e-9; x += step) {
      let magnetic = 100 + (((Math.round(x * 8) + Math.round(y * 8)) % 3) - 1);
      if (hot) {
        const d = Math.hypot(x - hot.x, y - hot.y);
        magnetic += hot.peak * Math.exp(-(d * d) / (2 * hot.sigma * hot.sigma));
      }
      for (const h of hollows) {
        const d = Math.hypot(x - h.x, y - h.y);
        magnetic += h.peak * Math.exp(-(d * d) / (2 * h.sigma * h.sigma));
      }
      points.push({ x, y, magnetic });
    }
  }
  return points;
}

function gridOf(options) {
  const points = scan(options);
  const gridRes = suggestDataGridRes({ points, frame: FRAME });
  return { points, gridRes, cells: buildDataGrid({ points, frame: FRAME, gridRes }).cells };
}

describe("analyzeLiveCells", () => {
  it("ağır kuyruklu taramada düşük bölge MANYETİK İZ olarak doğar (yapı değil), ölçüsü 0,5 m üstü", () => {
    // Gerçek kayıtların dağılımı: güçlü metal tepesi + düzensiz (çentikli) düşük
    // bölge. Metal tepesi ortalamayı/σ'yı şişirdiği için eskiden düşük bölge hiç
    // tohumlanmıyordu; sağlam ölçek + ayak izi kapısı bunu düzeltir.
    const { cells, gridRes } = gridOf({
      hot: { x: 1.8, y: 1.6, peak: 1600, sigma: 0.35 },
      hollow: [
        { x: -1.4, y: -1.1, peak: -620, sigma: 0.85 },
        { x: -0.5, y: -0.2, peak: -540, sigma: 0.45 },
      ],
    });
    const result = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    // Bağımsız duvar kanıtı yok → sınıf YAPISI iddia edilmez; düşük alan
    // "manyetik iz" olarak görünür (biçim `candidateType`te, yapı değil).
    const traces = result.detections.filter((d) => d.type === "trace");
    expect(traces.length).toBeGreaterThan(0);
    expect(result.detections.some((d) => ["void", "chamber", "tunnel"].includes(d.type))).toBe(false);
    const spot = traces[0];
    expect(spot.structureVerified).toBe(false);
    expect(["void", "chamber", "tunnel"]).toContain(spot.candidateType);
    // Ölçülen ayak izi `VOID_MIN_SPAN_M` üstünde (tek hücrelik gürültü değil).
    expect(Math.min(spot.widthM, spot.lengthM)).toBeGreaterThanOrEqual(0.5);
    expect(result.text).toContain("manyetik iz");
  });

  it("boş hücrede tespit uydurmaz, sebebi satıra yazar", () => {
    const result = analyzeLiveCells({ cells: [], frame: FRAME, gridRes: 16 });
    expect(result.cells).toBe(0);
    expect(result.detections).toEqual([]);
    expect(result.rows).toEqual([]);
    expect(result.text).toContain("çizilmiş hücre yok");
    // Henüz koşmadı ile "koştu ama hücre yok" AYRI cümlelerdir.
    expect(liveAnalysisNoteText({ analysis: null })).toContain("henüz koşmadı");
    expect(liveAnalysisNoteText({ analysis: result, cellsNow: 0 })).toContain("çizilmiş hücre yok");
  });

  it("boş tur izleri SİLMEZ: tespitler kapsama bilinmeyen turda korunur", () => {
    // 3B radar "bulundu → kayboldu" vakası: canlı akış bir turda hücre
    // üretmezse erken dönüş tüm izleri siliyordu. Boş tur kanıt yokluğudur;
    // iz korunur, eksik tur sayılmaz (sönme başlamaz).
    const { cells, gridRes } = gridOf({ hot: { x: 0.5, y: 0.5, peak: 900, sigma: 0.5 } });
    const tracker = createDetectionTracker();
    const first = analyzeLiveCells({ cells, frame: FRAME, gridRes, tracker });
    expect(first.detections.length).toBeGreaterThan(0);
    const held = analyzeLiveCells({ cells: [], frame: FRAME, gridRes, tracker });
    expect(held.detections).toHaveLength(first.detections.length);
    expect(held.rows).toHaveLength(first.rows.length);
    expect(held.text).toContain("tespit önceki turdan");
    for (const det of held.detections) {
      expect(det.tracking.misses).toBe(0);
      expect(det.tracking.id).toBeTruthy();
      expect(det.depthKnown).toBe(true);
    }
  });

  it("HİBRİT motorunu çağırır: sonuç doğrudan çağrıyla birebir aynı", () => {
    const { cells, gridRes } = gridOf({
      hot: { x: 1.2, y: 1.0, peak: 900, sigma: 0.5 },
      hollow: { x: -1.6, y: -1.2, peak: -700, sigma: 1.1 },
    });
    const result = analyzeLiveCells({ cells, frame: FRAME, gridRes });

    // Aynı girdi, aynı eşik: ikinci bir kural eklenmiş olsaydı bu eşitlik bozulurdu.
    const parameters = calculateSensitivityParameters(LIVE_ANALYSIS_SENSITIVITY);
    const depth = analyzeDepth({
      fusionGrid: cells,
      gridRes,
      ntRange: robustDisplayRange(cells.map((c) => c.magnetic)),
      // Üretim canlı yolu: hücre geometrisi + yalnız anomali hücreleri radar
      // bulutuna girer (depthGrid'in kendisi tespit için tam kalır).
      cellSizeM: ((FRAME.widthM + FRAME.lengthM) / 2) / gridRes,
      anomalyOnly: true,
    });
    const expected = tieredStructureSets(buildStructureDetections({
      fusionGrid: cells,
      depthResult: depth,
      frameWidthM: FRAME.widthM,
      frameLengthM: FRAME.lengthM,
      gridRes,
      sensitivityParams: { seedZ: parameters.seedZ },
    }), LIVE_ANALYSIS_SENSITIVITY).kept;

    // Tek fark birim alanı: `analyzeLiveCells` metreyi YALNIZ konum kanıtı
    // metreyse yazar; bu testte konum yok → "frame". Ölçü/derinlik aynı.
    // `visibility` (Fikir 2) tespitin ÜSTÜNE yazılan durum alanıdır — tespit
    // alanlarının birebir eşitliği bu alan çıkarılarak korunur.
    const measuredFields = ({ visibility, ...det }) => det;
    expect(result.detections.map(measuredFields)).toEqual(expected.map((det) => ({ ...det, depthUnit: "frame" })));
    expect(result.parameters.seedZ).toBe(parameters.seedZ);
    expect(result.detections.length).toBeGreaterThan(0);
    // Güçlü pozitif tepe metal olarak okunur (tür kararı motorda).
    expect(result.detections.some((d) => d.type === "metal")).toBe(true);
  });

  it("derinlik birimi konum kanıtına bağlı: metre yoksa satır/künye \"birim\" der", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0.4, y: 0.3, peak: 900, sigma: 0.6 } });
    // Konum kapısı reddetti (adım ızgarası): `positionUnit` yok.
    const frame = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    expect(frame.depthUnit).toBe("frame");
    expect(frame.rows.every((row) => row.depthUnit === "frame")).toBe(true);
    expect(frame.rows.every((row) => row.depthUnit === "frame")).toBe(true);
    expect(frame.text).toContain("birim (çerçeve birimi — metre değil");
    // Konum ÖLÇÜLDÜ: aynı sayılar metre olarak yazılır.
    const measured = analyzeLiveCells({ cells, frame: FRAME, gridRes, positionUnit: "m" });
    expect(measured.depthUnit).toBe("m");
    // Etiket "formül" der: derinlik sayısı ölçüm değil, `analyzeDepth` formülü.
    expect(measured.text).toContain(" m (formül — kalibrasyonsuz görünür derinlik");
    expect(measured.text).not.toContain("çerçeve birimi");
    // Derinlik SAYISI değişmedi (ölçü uydurulmadı).
    expect(measured.detections.map((det) => det.depth)).toEqual(frame.detections.map((det) => det.depth));
  });

  it("satırlar objectSummary'den gelir (CANLI kendi tür sözcüğünü yazmaz)", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0.6, y: 0.4, peak: 900, sigma: 0.6 } });
    const result = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    const direct = objectRows(result.detections);

    expect(result.rows.length).toBe(result.detections.length);
    expect(result.rows).toEqual(direct.rows);
    const counts = formatObjectCounts(result.rows);
    expect(counts.length).toBeGreaterThan(0);
    expect(result.text).toContain(counts);
    // Satırda eşik de yazılır: hangi σ'da koştuğu okunur.
    expect(result.text).toContain(`${result.parameters.seedZ.toFixed(2)}σ`);
    expect(result.text).toContain(`%${LIVE_ANALYSIS_SENSITIVITY}`);
  });

  it("tespitler ölçülen çerçevenin içinde ve derinliği ölçülmüş", () => {
    const { cells, gridRes } = gridOf({
      hot: { x: -1.0, y: 1.4, peak: 800, sigma: 0.5 },
      hollow: { x: 1.5, y: -0.8, peak: -650, sigma: 1.0 },
    });
    const result = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    expect(result.detections.length).toBeGreaterThan(0);
    for (const det of result.detections) {
      expect(Math.abs(det.x)).toBeLessThanOrEqual(FRAME.widthM / 2);
      expect(Math.abs(det.z)).toBeLessThanOrEqual(FRAME.lengthM / 2);
      // Derinlik modeli çalıştı: her tespit ölçülmüş derinlik taşır.
      expect(det.depthKnown).toBe(true);
      expect(det.depth).toBeGreaterThan(0);
      expect(det.y).toBeLessThan(0);
    }
  });

  it("veri değişince satır yeniden analiz ister (eski sonuç sessizce yapışmaz)", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0.5, y: 0.5, peak: 850, sigma: 0.5 } });
    const result = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    const same = liveAnalysisNoteText({ analysis: result, cellsNow: result.cells });
    expect(same).toBe(result.text);
    const changed = liveAnalysisNoteText({ analysis: result, cellsNow: result.cells + 7 });
    expect(changed).toContain(`veri değişti (${result.cells} → ${result.cells + 7} hücre)`);
    expect(changed).toContain("yeniden analiz edin");
    // Sıfır hücreye düşen sahne "aynı" sayılmaz.
    expect(liveAnalysisNoteText({ analysis: result, cellsNow: 0 })).toContain("veri değişti");
  });

  it("eşik yalnız hassasiyetten türer (varsayılan %50)", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0, y: 0, peak: 900, sigma: 0.5 } });
    const atDefault = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    const strict = analyzeLiveCells({ cells, frame: FRAME, gridRes, sensitivity: 5 });
    expect(atDefault.sensitivity).toBe(50);
    expect(strict.sensitivity).toBe(5);
    // Daha katı hassasiyet daha yüksek σ tohumu ister → aynı veri daha az tespit.
    expect(strict.parameters.seedZ).toBeGreaterThan(atDefault.parameters.seedZ);
    expect(strict.detections.length).toBeLessThanOrEqual(atDefault.detections.length);
  });

  it("metin boş listede 'eşiği geçen yapı yok' der (uydurma satır yok)", () => {
    const text = liveAnalysisText({ cells: 400, rows: [], parameters: { seedZ: 1.75 }, sensitivity: 50 });
    expect(text).toContain("400 hücre");
    expect(text).toContain("1.75σ");
    expect(text).toContain("eşiği geçen yapı yok");
    expect(text).not.toContain("derinlik");
  });

  it("künye birleşik olmayan notu da basar (dürüst 'yuva yok' satırı)", () => {
    const text = liveAnalysisText({
      cells: 400,
      rows: [{ depthM: 2 }],
      parameters: { seedZ: 1.75 },
      sensitivity: 50,
      mergeNote: "2 metal · boşluk ayak izi ölçülmedi — metal için yuva yok",
    });
    expect(text).toContain("boşluk ayak izi ölçülmedi — metal için yuva yok");
  });

  it("derinlik künyesi KALİBRASYON OLMADIĞINI açıkça yazar", () => {
    const text = liveAnalysisText({
      cells: 400,
      rows: [{ depthM: 4 }, { depthM: 12 }],
      parameters: { seedZ: 1.75 },
      sensitivity: 50,
    });
    expect(text).toContain("derinlik 4.0–12.0 m");
    expect(text).toContain("kalibrasyonsuz görünür derinlik");
    expect(text).toContain("genlik + hücre geometrisi");
  });
});

describe("eş zamanlı analiz kapısı", () => {
  it("hücre yoksa / aynı hücrede / aralık dolmadan koşmaz", () => {
    expect(shouldAutoAnalyze({ cells: 0, analyzedCells: null, nowMs: 1000 })).toEqual({
      run: false,
      reason: "no-cells",
    });
    expect(shouldAutoAnalyze({ cells: 120, analyzedCells: 120, nowMs: 5000 })).toEqual({
      run: false,
      reason: "same-cells",
    });
    const throttled = shouldAutoAnalyze({
      cells: 140,
      analyzedCells: 120,
      lastMs: 1000,
      nowMs: 1000 + AUTO_ANALYZE_MIN_INTERVAL_MS - 1,
    });
    expect(throttled).toEqual({ run: false, reason: "throttled" });
  });

  it("hücre sayısı aynı ama içerik değişti → aralık dolunca koşar", () => {
    const base = {
      cells: 120,
      analyzedCells: 120,
      lastMs: 1000,
      nowMs: 1000 + AUTO_ANALYZE_MIN_INTERVAL_MS,
    };
    // Aynı sayı + aynı imza → boşuna koşmaz.
    expect(shouldAutoAnalyze({ ...base, signature: "120:5.00", analyzedSignature: "120:5.00" }))
      .toEqual({ run: false, reason: "same-cells" });
    // Aynı sayı + farklı |B| → tazelenir.
    expect(shouldAutoAnalyze({ ...base, signature: "120:9.40", analyzedSignature: "120:5.00" }))
      .toEqual({ run: true, reason: "run" });
    // Aralık dolmadıysa yine bekler (sık tazeleme yok).
    expect(shouldAutoAnalyze({
      ...base,
      nowMs: 1001,
      signature: "120:9.40",
      analyzedSignature: "120:5.00",
    })).toEqual({ run: false, reason: "throttled" });
  });

  it("veri büyüdü ve aralık doldu → koşar", () => {
    expect(
      shouldAutoAnalyze({
        cells: 140,
        analyzedCells: 120,
        lastMs: 1000,
        nowMs: 1000 + AUTO_ANALYZE_MIN_INTERVAL_MS,
      }),
    ).toEqual({ run: true, reason: "run" });
    // Hiç koşmadıysa beklemez (ilk veri anında tazelenir).
    expect(shouldAutoAnalyze({ cells: 12, analyzedCells: null, lastMs: null, nowMs: 5 })).toEqual({
      run: true,
      reason: "run",
    });
  });

  it("operatör bir satır seçtiyse ERTELENİR (seçim ve kamera altüst olmaz)", () => {
    expect(
      shouldAutoAnalyze({
        cells: 200,
        analyzedCells: 120,
        lastMs: 0,
        nowMs: 10_000,
        selectionActive: true,
      }),
    ).toEqual({ run: false, reason: "selection" });
  });
});

describe("TARAMA KONUMU (sahadaki x/y metre)", () => {
  it("çerçeve göreli tespiti tarama başlangıcına çevirir", () => {
    // Tespit koordinatı çerçeve merkezine göre (±en/2); sahada geçerli sayı
    // çerçevenin cihaz uzayındaki origin'inden başlar.
    const [placed] = withScanPosition(
      [{ x: 2, z: 1 }],
      { frame: { widthM: 12, lengthM: 14 }, origin: { x: 0.9, y: -2.1 } },
    );
    expect(placed.scanX).toBe(8.9); // 0,9 + 6 + 2
    expect(placed.scanY).toBe(5.9); // −2,1 + 7 + 1
    // Kaynak tespit DEĞİŞMEZ (ikinci bir kopya/hesap yok).
    expect(placed.x).toBe(2);
  });

  it("origin yoksa konum YAZILMAZ (çerçeve göreli sayı sahada konum değildir)", () => {
    const [placed] = withScanPosition([{ x: 2, z: 1 }], { frame: FRAME, origin: null });
    expect("scanX" in placed).toBe(false);
    expect("scanY" in placed).toBe(false);
  });

  it("analiz satırı ve tespit AYNI konumu taşır", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0.6, y: 0.4, peak: 900, sigma: 0.6 } });
    const result = analyzeLiveCells({
      cells,
      frame: FRAME,
      gridRes,
      origin: { x: -100, y: 40 },
    });
    expect(result.detections.length).toBeGreaterThan(0);
    for (const [i, det] of result.detections.entries()) {
      expect(Number.isFinite(det.scanX)).toBe(true);
      expect(Number.isFinite(det.scanY)).toBe(true);
      // Satır tespitle aynı sayıyı basar (ikinci dönüşüm yok). Satırlar güce
      // göre sıralanır: eşleşme `row.index` üzerinden kurulur.
      const row = result.rows.find((r) => r.index === i);
      expect(row.scanX).toBe(det.scanX);
      expect(row.scanY).toBe(det.scanY);
    }
  });
});

describe("eş zamanlı analiz satırı", () => {
  const analysis = { cells: 100, text: "analiz: 100 hücre · %50 · 1.75σ" };

  it('açıkken "yeniden analiz edin" denmez, tazeleme söylenir', () => {
    const text = liveAnalysisNoteText({ analysis, cellsNow: 140, auto: true });
    expect(text).toContain("veri değişti (100 → 140 hücre)");
    expect(text).toContain("eş zamanlı tazeleniyor");
    expect(text).not.toContain("yeniden analiz edin");
  });

  it("seçim varsa tazelemenin ERTELENDİĞİ söylenir", () => {
    const text = liveAnalysisNoteText({ analysis, cellsNow: 140, auto: true, selectionActive: true });
    expect(text).toContain("seçim açık, tazeleme seçim bitince");
  });

  it("kapalıyken eski davranış: yeniden analiz edin", () => {
    expect(liveAnalysisNoteText({ analysis, cellsNow: 140 })).toContain("yeniden analiz edin");
  });

  it("henüz koşmadıysa anahtarın durumunu yazar", () => {
    expect(liveAnalysisNoteText({ analysis: null })).toContain("henüz koşmadı");
    expect(liveAnalysisNoteText({ analysis: null, auto: true })).toContain("eş zamanlı");
  });

  it("link kopuk/sessizse tazelik BAYAT yazılır (taşıma-duyarlı)", () => {
    const stale = liveAnalysisNoteText({ analysis, cellsNow: 100, link: { level: "offline" } });
    expect(stale).toContain("bayat: bağlantı koptu");
    const silent = liveAnalysisNoteText({
      analysis,
      cellsNow: 100,
      link: { level: "silent", silentMs: 4000 },
    });
    expect(silent).toContain("bayat: cihaz sessiz");
    // Taze link satırı DEĞİŞTİRMEZ: eski metin aynen kalır.
    expect(liveAnalysisNoteText({ analysis, cellsNow: 100, link: { level: "ok", silentMs: 100 } }))
      .toBe(analysis.text);
    expect(liveAnalysisNoteText({ analysis, cellsNow: analysis.cells })).toBe(analysis.text);
  });

  it("link verilirse analiz sonucu tazelik damgası taşır (verilmezse null)", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0, y: 0, peak: 900, sigma: 0.5 } });
    const withLink = analyzeLiveCells({
      cells,
      frame: FRAME,
      gridRes,
      link: { level: "silent", silentMs: 3000 },
    });
    expect(withLink.linkFreshness.stale).toBe(true);
    expect(withLink.linkFreshnessText).toContain("bayat");
    expect(analyzeLiveCells({ cells, frame: FRAME, gridRes }).linkFreshness.stale).toBe(null);
  });
});

describe("eş zamanlı analiz aralığı (operatör seçimi)", () => {
  it("seçenekler 1 s · 2,5 s · 5 s, varsayılan 2,5 s", () => {
    expect(AUTO_ANALYZE_INTERVAL_CHOICES).toEqual([1000, 2500, 5000]);
    expect(AUTO_ANALYZE_INTERVAL_CHOICES).toContain(AUTO_ANALYZE_MIN_INTERVAL_MS);
  });

  it("normalizasyon YALNIZ listedeki değerleri kabul eder (uydurma aralık yok)", () => {
    expect(normaliseAutoAnalyzeInterval(1000)).toBe(1000);
    expect(normaliseAutoAnalyzeInterval("5000")).toBe(5000);
    expect(normaliseAutoAnalyzeInterval(2500)).toBe(2500);
    // Liste dışı/bozuk değer varsayılana düşer: eski 700 ms davranışı geri gelmez.
    expect(normaliseAutoAnalyzeInterval(700)).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
    expect(normaliseAutoAnalyzeInterval("abc")).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
    expect(normaliseAutoAnalyzeInterval(null)).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
    expect(normaliseAutoAnalyzeInterval(undefined)).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
    expect(normaliseAutoAnalyzeInterval(0)).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
    // Yedek de listeden gelir: liste dışı yedek varsayılana düşer.
    expect(normaliseAutoAnalyzeInterval(700, 5000)).toBe(5000);
    expect(normaliseAutoAnalyzeInterval(700, 1234)).toBe(AUTO_ANALYZE_MIN_INTERVAL_MS);
  });

  it("metin tek biçimden gelir: 1 s · 2,5 s · 5 s", () => {
    expect(autoAnalyzeIntervalText(1000)).toBe("1 s");
    expect(autoAnalyzeIntervalText(2500)).toBe("2,5 s");
    expect(autoAnalyzeIntervalText(5000)).toBe("5 s");
    expect(autoAnalyzeIntervalText(700)).toBe("2,5 s");
  });

  it("kapı SEÇİLEN aralığı kullanır: aynı veri 1 s'de tazelenir, 5 s'de bekler", () => {
    const base = { cells: 100, analyzedCells: 90, selectionActive: false };
    const short = shouldAutoAnalyze({ ...base, lastMs: 1000, nowMs: 2200, minIntervalMs: 1000 });
    const long = shouldAutoAnalyze({ ...base, lastMs: 1000, nowMs: 2200, minIntervalMs: 5000 });
    expect(short.run).toBe(true);
    expect(long.run).toBe(false);
    // 5 s dolunca aynı seçimle koşar (aralık kilit değil, alt sınır).
    expect(
      shouldAutoAnalyze({ ...base, lastMs: 1000, nowMs: 6200, minIntervalMs: 5000 }).run
    ).toBe(true);
  });

  it("sabit çekim künyesi 'konum ölçülmedi, sıra ızgarası' der; eşik değişmez", () => {
    const { cells, gridRes } = gridOf({ hot: { x: 0.5, y: 0.4, peak: 900, sigma: 0.5 } });
    const plain = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    const fixed = analyzeLiveCells({
      cells,
      frame: FRAME,
      gridRes,
      gridNote: "konum ölçülmedi, sıra ızgarası",
    });
    // Eşik ve tespitler AYNI: yalnız künye cümlesi eklenir.
    expect(fixed.parameters).toEqual(plain.parameters);
    expect(fixed.detections).toEqual(plain.detections);
    expect(fixed.text).toContain("konum ölçülmedi, sıra ızgarası");
    expect(plain.text).not.toContain("sıra ızgarası");
    // Boş listede de künye aynı cümleyi taşır.
    const empty = liveAnalysisText({
      cells: 10,
      rows: [],
      parameters: { seedZ: 1.75 },
      sensitivity: 50,
      gridNote: "konum ölçülmedi, sıra ızgarası",
    });
    expect(empty).toContain("eşiği geçen yapı yok");
    expect(empty).toContain("konum ölçülmedi, sıra ızgarası");
    const filled = liveAnalysisText({
      cells: 400,
      rows: [{ depthM: 2 }],
      parameters: { seedZ: 1.75 },
      sensitivity: 50,
      gridNote: "konum ölçülmedi, sıra ızgarası",
    });
    expect(filled).toContain("konum ölçülmedi, sıra ızgarası");
  });

  it("manyetik iz YUVA DEĞİLDİR: içindeki metal kapsayıcı etiketi almaz", () => {
    // Güçlü metal tepesi GENİŞ düşük alanın merkezinde: motor burada bir tünel
    // tespiti + metal tespiti üretir (ölçüldü). Etiket ÖLÇÜLEN ayak izinden gelir.
    const { cells, gridRes } = gridOf({
      hot: { x: -1.4, y: -1.1, peak: 1600, sigma: 0.35 },
      hollow: { x: -1.4, y: -1.1, peak: -900, sigma: 1.2 },
    });
    const on = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    const metalOn = on.rows.find((row) => row.type === "metal");
    expect(metalOn).toBeTruthy();
    // Metal iddiası KORUNUR; ama iz yuva sayılmaz → kapsayıcı etiketi yok.
    expect(metalOn.containerLabel || "").not.toContain("İÇİ METAL");
    expect(on.metalsInVoids).toBe(0);
    expect(on.detections.some((det) => det.type === "trace")).toBe(true);

    // Metal öbeği anahtarı metal İDDİASINI değiştirmez: kapsayıcı etiketi
    // yine yok (etiket yuvadan gelir, iz yuva değildir).
    const off = analyzeLiveCells({ cells, frame: FRAME, gridRes, mergeClasses: { metal: false } });
    expect(off.rows.find((row) => row.type === "metal")?.containerLabel || "").not.toContain("İÇİ METAL");

    // Boşluk/tünel/oda düğmeleri kapalı olsa da iz satırı yapı etiketi taşımaz.
    const noShapes = analyzeLiveCells({
      cells,
      frame: FRAME,
      gridRes,
      mergeClasses: { void: false, tunnel: false, room: false },
    });
    expect(noShapes.rows.some((row) => row.containerLabel)).toBe(false);
  });

  it("bina ayak izi modu: doğrulanmamış izleri gövdede TOPLAMAZ", () => {
    // İki uzak çukur + güçlü tepe (ölçek): varsayılan modda komşuluk yok →
    // birleşme yok. Bina modu operatör beyanıdır: tek gövde, üyeler altında.
    const { cells, gridRes } = gridOf({
      hot: { x: 0, y: 0, peak: 1600, sigma: 0.35 },
      hollow: [
        { x: -2.2, y: -2.2, peak: -900, sigma: 0.9 },
        { x: 2.2, y: 2.2, peak: -900, sigma: 0.9 },
      ],
    });
    const plain = analyzeLiveCells({ cells, frame: FRAME, gridRes });
    const traces = plain.detections.filter((d) => d.type === "trace");
    expect(traces.length).toBeGreaterThanOrEqual(2);
    expect(plain.bodies).toEqual([]);

    // Bina modu operatör beyanıdır ama YAPI olmayan izleri birleştirmez:
    // gövde yalnız doğrulanmış üyelerden doğar (bu turda hiç yok).
    const building = analyzeLiveCells({ cells, frame: FRAME, gridRes, mergeClasses: { building: true } });
    expect(building.bodies).toEqual([]);
    expect(building.rows.some((row) => row.parentBody)).toBe(false);

    // Bina modu kapatılınca davranış aynı: gövde yok.
    const off = analyzeLiveCells({ cells, frame: FRAME, gridRes, mergeClasses: { building: false } });
    expect(off.bodies).toEqual([]);
  });

  it("görünür satır sınırı 40 ve gizlenen satır metni tek kaynaktan", () => {
    expect(LIVE_VISIBLE_ROW_LIMIT).toBe(40);
    // Gizlenen yoksa satıra "0 satır gizli" YAZILMAZ.
    expect(liveRowLimitText({ hidden: 0, total: 12 })).toBe("");
    expect(liveRowLimitText({})).toBe("");
    // Sayı ve öncelik sırası aynı cümlede; toplam okunur.
    const text = liveRowLimitText({ hidden: 5, total: 45 });
    expect(text).toContain("5 satır gizli");
    expect(text).toContain("onaylı → ayak izi → tazelik");
    expect(text).toContain("45 satırın 5'i");
    // Bozuk/negatif sayı gizli satır UYDURMAZ.
    expect(liveRowLimitText({ hidden: -3, total: 10 })).toBe("");
    expect(liveRowLimitText({ hidden: "x", total: 10 })).toBe("");
  });

  it("tümünü göster: sınır kalkar, düğme metni tek kaynaktan", () => {
    // Sınırlı liste varsayılan; "tümünü göster" sınırı KALDIRIR (null).
    expect(liveRowLimitFor(false)).toBe(40);
    expect(liveRowLimitFor(true)).toBeNull();
    // Gizlenen sayı düğmede yazılır; geri dönüş metni sınırı söyler.
    expect(liveRowLimitToggleText({ hidden: 5 })).toBe("Tümünü göster (5 gizli)");
    expect(liveRowLimitToggleText({ hidden: 1 })).toContain("1 gizli");
    expect(liveRowLimitToggleText({ hidden: 0 })).toBe("Tümünü göster");
    expect(liveRowLimitToggleText({ showAll: true, hidden: 0 })).toBe("İlk 40 satırı göster");
    // Bozuk sayı düğmede sayı UYDURMAZ.
    expect(liveRowLimitToggleText({ hidden: -2 })).toBe("Tümünü göster");
  });

  it("index.html seçenekleri sabit listeyle birebir (ikinci liste yok)", () => {
    const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
    const select = html.match(/<select[^>]*id="live-auto-interval"[^>]*>([\s\S]*?)<\/select>/);
    expect(select).not.toBeNull();
    const values = [...select[1].matchAll(/value="(\d+)"/g)].map((m) => Number(m[1]));
    expect(values).toEqual([...AUTO_ANALYZE_INTERVAL_CHOICES]);
    // İşaretli varsayılan JS varsayılanıyla aynı (açılışta ikinci bir aralık yok).
    expect(select[1]).toContain(`value="${AUTO_ANALYZE_MIN_INTERVAL_MS}" selected`);
  });
});
