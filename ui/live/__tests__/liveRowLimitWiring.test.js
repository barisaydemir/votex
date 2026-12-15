/**
 * liveRowLimitWiring.test.js — CANLI listenin görünür satır sınırı ve önceliği
 * PANELE bağlı mı?
 *
 * Sözleşme (rapor P1): liste en çok `LIVE_VISIBLE_ROW_LIMIT` satır gösterir;
 * sıra onaylı → ayak izi → tazelik; gizlenen sayı satırda YAZILIR. Kural tek
 * yerde (`objectRows({priority:true})`) ve sınır tek sabitte durur — panel
 * kendi sıralamasını/kırpmasını yazmaz.
 *
 * Bu dosya kaynağı okur: davranış testleri `objectSummary.test.js` ve
 * `liveAnalysis.test.js`te; burada yalnız BAĞ (çağrı yeri + seçenekler)
 * kilitlenir. Bağ koparsa sınır sessizce kaybolurdu.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const panelSource = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const summarySource = readFileSync(new URL("../../hybrid/objectSummary.js", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

describe("canlı liste — görünür satır sınırı bağı", () => {
  it("panel sınırı ve metni TEK kaynaktan içe aktarır", () => {
    expect(panelSource).toContain("LIVE_VISIBLE_ROW_LIMIT");
    expect(panelSource).toContain("liveRowLimitText");
    expect(panelSource).toContain("liveRowLimitFor");
    expect(panelSource).toContain("liveRowLimitToggleText");
    expect(panelSource).toMatch(/from "\.\/liveAnalysis\.js"/);
  });

  it("satırlar `objectRows` ile öncelik + sınır + onaylı kümesiyle kurulur", () => {
    const call = panelSource.match(/objectRows\(analysis\.detections \|\| \[\], \{[\s\S]*?\}\);/);
    expect(call).not.toBeNull();
    expect(call[0]).toContain("priority: true");
    // "Tümünü göster" açıkken sınır YOK (null); sınır tek kaynaktan gelir.
    expect(call[0]).toContain("limit: liveRowLimitFor(panel.showAllRows)");
    expect(call[0]).toContain("confirmedIndices: confirmedRowIndices(analysis)");
    expect(call[0]).toContain("sizeOrder: objectSizeOrderEnabled(sizeOrderMode())");
  });

  it("yeniden kurma yeni analizde, sıra tercihinde ve etiket yazımında çağrılır", () => {
    // Yeni analiz: `analyzeLiveCells` atamasından hemen sonra.
    expect(panelSource).toMatch(/panel\.analysis = analyzeLiveCells\(\{[\s\S]*?\}\);\s*\n\s*\/\/ LİSTE:[\s\S]*?rebuildLiveRows\(\);/);
    // Sıra tercihi: `applySizeOrder` içinde.
    expect(panelSource).toMatch(/function applySizeOrder[\s\S]*?rebuildLiveRows\(\);[\s\S]*?renderAnalysis\(\);/);
    // Saha etiketi: yazma ve yükleme yolları (onaylı satır başa geçer).
    const labelCalls = panelSource.match(/rebuildLiveRows\(\);/g) || [];
    expect(labelCalls.length).toBeGreaterThanOrEqual(4);
  });

  it("gizlenen satır satırı sınır metnini basar (sessiz kırpma yok)", () => {
    expect(panelSource).toMatch(/hiddenRows[\s\S]*?liveRowLimitText\(\{ hidden: hiddenRows, total: totalRows \}\)/);
    expect(panelSource).toMatch(/totalRows[\s\S]*?analysis\?\.total/);
  });

  it("çubuk `hidden` iken GERÇEKTEN gizlenir (satır içi flex ezmez)", () => {
    // index.html çubuğa `style="display:flex"` yazar; `[hidden]`in UA kuralı
    // satır içi stile yenilir — gerçek tarayıcıda ölçüldü (0.4.855). Kural
    // silinirse 40 satır sınırında boş çubuk görünür kalır.
    expect(panelSource).toContain('$("live-row-limit-bar")');
    expect(stylesSource).toMatch(/#live-row-limit-bar\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
  });

  it("öncelik sırası `objectRows`ta: onaylı → ayak izi → tazelik", () => {
    expect(summarySource).toMatch(/priority === true/);
    expect(summarySource).toMatch(/confirmed\.has\(a\.index\)/);
    expect(summarySource).toMatch(/Number\(a\.area\)/);
    expect(summarySource).toMatch(/a\.stale === true/);
    // Varsayılan KAPALI: HİBRİT listesi güç sırasında kalır.
    expect(summarySource).toMatch(/priority = false/);
  });
});
