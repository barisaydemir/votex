import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * LEGACY3DMAG GİRDİ SÖZLEŞMESİ (kaynak düzeyinde).
 *
 * Kural: JSON ve CSV/DAT AYNI analiz hattına girer (`analyzeLegacyContent`);
 * CSV/DAT önce saf dönüşümden geçer. Case Package içe aktarma JSON'a kilitli
 * kalır (paket yalnız JSON'dur). Bu test bağlantının sessizce kopmasını
 * engeller — dönüşümün kendi davranışı `legacyMeasurementImport.test.js`te.
 */
const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

const panelSrc = read("ui", "ui", "legacyDikPanel.js");
const archiveSrc = read("ui", "ui", "archive.js");
const htmlSrc = read("index.html");
const rustSrc = read("src-tauri", "src", "commands", "csv_cmds.rs");
const libSrc = read("src-tauri", "src", "lib.rs");

function fnBody(src, marker, length = 1600) {
  const at = src.indexOf(marker);
  expect(at, `${marker} bulunmalı`).toBeGreaterThan(-1);
  return src.slice(at, at + length);
}

describe("LEGACY3DMAG girdisi", () => {
  it("tek dosya kapısı JSON ve CSV/DAT kabul eder", () => {
    expect(panelSrc).toContain("pickLegacyInput,");
    expect(panelSrc).toContain("analyzeCsvData,");
    const body = fnBody(panelSrc, "async function runLegacyDik()");
    expect(body).toContain("pickLegacyInput()");
    expect(body).toContain("analyzeMeasurementContent(");
    expect(body).toContain("analyzeLegacyContent(picked.content, fileName)");
    // JSON-only seçici bu yoldan kalktı: CSV/DAT seçilemezdi.
    expect(body).not.toContain("pickLegacyDikJson");
  });

  it("CSV/DAT yolu tek dönüşüm + tek analiz hattı kullanır", () => {
    const body = fnBody(panelSrc, "async function analyzeMeasurementContent(", 3200);
    expect(body).toContain("analyzeCsvData({");
    expect(body).toContain("buildLegacyScanFromMeasurements(parsed");
    expect(body).toContain("await analyzeLegacyContent(finalContent, fileName, { note: finalNote })");
    // İkinci ayrıştırıcı/dönüşüm yazılmadı.
    expect(body).not.toContain("parseCsv");
    expect(body).not.toContain("JSON.parse");
  });

  it("analiz ONAYDAN önce başlamaz: önizleme dönüşümün kendi noktalarını çizer", () => {
    const body = fnBody(panelSrc, "async function analyzeMeasurementContent(", 3200);
    const previewAt = body.indexOf("buildPassPreview({");
    const approveAt = body.indexOf("await askPassConfirmation(preview)");
    const analyzeAt = body.indexOf("await analyzeLegacyContent(");
    expect(previewAt, "önizleme kurulmalı").toBeGreaterThan(-1);
    expect(approveAt, "onay beklenmeli").toBeGreaterThan(previewAt);
    expect(analyzeAt, "analiz en sonda").toBeGreaterThan(approveAt);
    // İkinci geçiş hesabı yok: önizleme dönüşümün çıktısını okur.
    expect(body).toContain("points: converted.mappedPoints");
    expect(body).toContain("passes: converted.passes");
    expect(body).not.toContain("detectScanPasses");
    // İptal analizi başlatmaz.
    expect(body).toContain("if (!approved) return;");
  });

  it("matris geçişlerden türetilir ve ONAYDAN sonra girdilere yazılır", () => {
    const body = fnBody(panelSrc, "async function analyzeMeasurementContent(", 3200);
    const approveAt = body.indexOf("await askPassConfirmation(preview)");
    const applyAt = body.indexOf("applyDerivedLegacyMatrix(finalMatrix)");
    const analyzeAt = body.indexOf("await analyzeLegacyContent(");
    expect(applyAt, "türetilen matris yazılmalı").toBeGreaterThan(approveAt);
    expect(analyzeAt).toBeGreaterThan(applyAt);
    // Kural ikinci kez yazılmaz: türetme saf modülde, panel yalnız yazar.
    expect(body).not.toContain("deriveScanMatrix");
    expect(body).toContain("matrix: converted.matrix");
    const apply = fnBody(panelSrc, "function applyDerivedLegacyMatrix(matrix)", 1500);
    expect(apply).toContain('$("legacy-dik-matrix-rows")');
    expect(apply).toContain('$("legacy-dik-matrix-cols")');
    expect(apply).toContain("matrix?.reliable");
    // Boş hücre sayısı türetilen matristen saklanır (dikdörtgen olmayan tarama).
    expect(apply).toContain("matrix?.filledCells");
    expect(apply).toContain("derivedMatrixCells = reliable ? { rows, cols, emptyCells } : null;");
    // Matris türetilemezse girdiler 0'a çekilir: önceki dosyanın matrisi
    // yeni taramaya sessizce uygulanmaz.
    expect(apply).toContain('rowsInput.value = reliable ? String(rows) : "0"');
    expect(apply).toContain('colsInput.value = reliable ? String(cols) : "0"');
  });

  it("matris durum satırı boş hücreyi uyuşmazlık saymaz, türetilen matristen okur", () => {
    const sync = fnBody(panelSrc, "function syncLegacyMatrixProductLabel()", 1200);
    // Boş hücre bilgisi İKİNCİ kez hesaplanmaz: `applyDerivedLegacyMatrix`te saklanır.
    expect(sync).toContain("derivedMatrixCells");
    expect(sync).toContain("formatLegacyMatrixProductStatus(matrix, analyzed, { emptyCells })");
    expect(sync).not.toContain("emptyCells = cells -");
  });

  it("önizlemede düzeltilen aralıklar onayda analize gider (tek yol)", () => {
    const body = fnBody(panelSrc, "async function analyzeMeasurementContent(", 3200);
    const approveAt = body.indexOf("await askPassConfirmation(preview)");
    const writeAt = body.indexOf("applyScanPassesToContent(converted.content, finalPasses)");
    const analyzeAt = body.indexOf("await analyzeLegacyContent(");
    // Oturum önizlemenin ÇİZDİĞİ aralıklardan kurulur (güvenilmezse tek hat).
    expect(body).toContain("segments: preview.segments.map((range) => [...range])");
    expect(body).toContain("originalSegments: preview.segments.map((range) => [...range])");
    expect(writeAt, "düzeltilmiş aralıklar belgeye yazılmalı").toBeGreaterThan(approveAt);
    expect(analyzeAt).toBeGreaterThan(writeAt);
    // Düzenlenmemişse dönüşümün kendi içeriği/notu gider.
    expect(body).toContain("session?.edited ? session.passes : converted.passes");
    expect(body).toContain("geçişler elle düzeltildi");
    // Kural panelde YOK: geçiş nesnesi ve matris saf modüllerden gelir.
    expect(body).not.toContain("segments.push");
  });

  it("sınır sürükleme/birleştirme/bölme panelde kural yazmaz, saf modülleri çağırır", () => {
    const bind = fnBody(panelSrc, "bindLegacyPassPreview({", 1600);
    expect(bind).toContain("model: () => passEditSession?.model");
    expect(bind).toContain("onMove:");
    expect(bind).toContain("onMerge:");
    expect(bind).toContain("onSplit:");
    expect(bind).toContain("onReset:");
    expect(bind).toContain("movePassBoundary(");
    expect(bind).toContain("mergePassBoundary(");
    expect(bind).toContain("splitPass(");
    // Aralık matematiği/nesne kurulumu saf modüllerde kalır.
    expect(bind).not.toContain("Math.min");
    expect(bind).not.toContain("deriveScanMatrix");
    const rerender = fnBody(panelSrc, "function renderPassEditSession()", 1400);
    expect(rerender).toContain("segmentsEqual(session.segments, session.originalSegments)");
    expect(rerender).toContain("passesFromSegments(session.points, session.segments, { manual: true })");
    expect(rerender).toContain("deriveScanMatrix(editedPasses)");
    expect(rerender).toContain("renderLegacyPassPreview(session.model");
  });

  it("onay/iptal düğmeleri önizleme yuvasında ve bağlayıcı paneldedir", () => {
    for (const id of [
      "legacy-pass-preview",
      "legacy-pass-preview-svg",
      "legacy-pass-preview-detail",
      "legacy-pass-preview-warning",
      "legacy-pass-preview-controls",
      "btn-legacy-pass-confirm",
      "btn-legacy-pass-cancel",
    ]) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
    const bind = fnBody(panelSrc, "bindLegacyPassPreview({", 400);
    expect(bind).toContain("settlePassConfirmation(confirmed)");
    // Onay/iptal tek kapıdan çözülür (ikinci bir state yazılmaz).
    expect(panelSrc).toContain("let pendingPassConfirmation = null;");
    expect(panelSrc).toContain("settlePassConfirmation(false);");
  });

  it("birim operatörden okunur, piksel çerçevesi yalnız pikselde istenir", () => {
    const body = fnBody(panelSrc, "async function analyzeMeasurementContent(", 1400);
    expect(body).toContain('$("legacy-import-unit")');
    expect(body).toContain('$("legacy-import-frame-width")');
    expect(body).toContain('unit === "px"');
    const sync = fnBody(panelSrc, "function syncLegacyImportUnitUi()", 400);
    expect(sync).toContain('unit === "px"');
  });

  it("Case Package içe aktarma JSON seçicide kalır", () => {
    const body = fnBody(archiveSrc, "async function importLegacyCasePackage()", 700);
    expect(body).toContain("pickLegacyDikJson()");
    expect(body).not.toContain("pickLegacyInput");
  });

  it("markup birim + piksel alanı yuvalarını taşır ve buton CSV/DAT der", () => {
    for (const id of [
      "legacy-import-unit",
      "legacy-import-frame-width",
      "legacy-import-frame-length",
      "legacy-import-frame-row",
    ]) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
    expect(htmlSrc).toContain("Dosya Seç · JSON / CSV / DAT");
  });

  it("Rust komutu kayıtlı ve CSV/DAT'ı metin olarak okuyor", () => {
    expect(rustSrc).toContain("pub fn pick_legacy_input()");
    expect(rustSrc).toContain("legacy_text_from_bytes");
    expect(libSrc).toContain("commands::csv_cmds::pick_legacy_input");
  });

  /**
   * YENİ DOSYA → ÖNCEKİ ANALİZ BÜTÜN OLARAK KALKAR (0.4.351).
   *
   * Eski kod yalnız 3B şekilleri kaldırıyordu; sol liste, 2D saha haritası ve
   * kartlar yeni analiz bitene kadar ESKİ dosyaya aitti — analiz hata verirse
   * ekranda "3B'si boş, listesi eski" yarım bir görünüm kalıyordu. Temizlik artık
   * "Temizle" düğmesinin okuduğu tek fonksiyondan (`clearLegacyDikPanel`) geçer.
   */
  it("yeni dosya önceki analizi BÜTÜN olarak kaldırır (3B + liste + 2D harita)", () => {
    const body = fnBody(panelSrc, "export async function analyzeLegacyContent(", 1400);
    // Girdi yolu sözleşmenin kapısından geçer; kayıtlı temizleyici "Temizle"nin
    // okuduğu `clearLegacyDikPanel`in KENDİSİdir (ikinci bir kural yok).
    const clearAt = body.indexOf('clearAnalysisSurface("legacy")');
    const readAt = body.indexOf("readLegacyAnalyzeInputs()");
    const analyzeAt = body.indexOf("analyzeLegacyDikJson(");
    expect(clearAt, "temizlik sözleşmeden çağrılmalı").toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(clearAt);
    expect(analyzeAt).toBeGreaterThan(clearAt);
    expect(panelSrc).toContain("clear: clearLegacyDikPanel");
    // Yarım kalan görünüm bırakmayan yol: şekilleri TEK BAŞINA kaldıran satır kalmadı.
    expect(body).not.toContain("removeLegacyDikShapes();");
    // İkinci bir temizlik kuralı yok: liste + 2D harita aynı fonksiyonda sıfırlanır.
    const clearFn = fnBody(panelSrc, "export function clearLegacyDikPanel()", 1600);
    expect(clearFn).toContain("state.legacy2dMapModel = null;");
    expect(clearFn).toContain("renderLegacy2dMapCard()");
    expect(clearFn).toContain('$("legacy-dik-list")');
    expect(clearFn).toContain("clearLegacySelection()");
  });

  it("analiz sürerken panel boş kalır ve sebep yazılır (sessiz temizlik yok)", () => {
    const body = fnBody(panelSrc, "export async function analyzeLegacyContent(", 4200);
    // Cümle sözleşmeden gelir (tek sözcük kaynağı); panel kendi metnini yazmaz.
    expect(body).toContain('analysisNote("legacy"');
    expect(body).toContain("Çözülüyor…");
    // Hata yolu: durum satırı sebebi söyler, panel yarım kalmaz.
    expect(body).toContain("setStatus(`Dik çekim: ${message}`)");
  });
});
