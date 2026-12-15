import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { legacyIntelUnboundActions } from "../legacyIntelPanel.js";

/**
 * LEGACY3DMAG sağ panel (INTEL) eylemleri SOL panelin KOMUTLARINI çağırmalıdır.
 * Bu dosya o sözleşmeyi kaynak düzeyinde kilitler: sağ panel için ikinci bir
 * seçim/komut yolu (paralel durum) eklenirse test kırılır.
 *
 * Satır/tıklama DAVRANIŞI `legacyIntelPanel.test.js`te ölçülür (saf modül +
 * tıklama köprüsü); burada yalnız bağlanan fonksiyonlar ve yazma yasağı var.
 */
// Panel modülü COLLECT'te yüklenir: test gövdesinde `await import` yok (yük
// altında 5 s'lik test sınırına vuruyordu — rapor §18). Modül import anında
// tarayıcı yuvalarına bakıyor (aiClient → localStorage, setStatus → #status),
// o yüzden taklitler ÖNCE kurulur.
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.stubGlobal("document", { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} });
vi.stubGlobal("window", { addEventListener: () => {}, dispatchEvent: () => {} });
const legacyDikPanel = await import("../legacyDikPanel.js");

const panelSrc = readFileSync(join(process.cwd(), "ui", "ui", "legacyDikPanel.js"), "utf8");
const viewSrc = readFileSync(join(process.cwd(), "ui", "ui", "legacyIntelPanel.js"), "utf8");

const WIRING = {
  focusObject: "focusLegacyObjectRow",
  selectStructure: "selectLegacyMergedTargetRow",
  openSection: "openLegacyTargetSection",
  toggleReport: "toggleLegacyTargetReport",
  calibrate: "calibrateLegacyTarget",
  inspectStructure: "inspectLegacyMergedTarget",
  toggleStructureReport: "toggleLegacyMergedReport",
  splitStructure: "splitLegacyMergedTarget",
};

describe("LEGACY3DMAG sağ panel eylem bağlantısı (tek komut yolu)", () => {
  it("her eylem sol panelin dışa açtığı fonksiyona bağlanır", () => {
    for (const [slot, fn] of Object.entries(WIRING)) {
      expect(panelSrc, `${slot} → ${fn}`).toContain(`${slot}: ${fn},`);
      expect(panelSrc, `${fn} dışa açık olmalı`).toMatch(new RegExp(`export function ${fn}\\(`));
    }
  });

  it("sol liste/kart düğmeleri AYNI fonksiyonları çağırır (paralel yol yok)", () => {
    expect(panelSrc).toContain("openLegacyTargetSection(sectionButton.dataset.legacySection)");
    expect(panelSrc).toContain("focusLegacyObjectRow(showButton.dataset.legacyShow)");
    expect(panelSrc).toContain("toggleLegacyMergedReport(mergedReport.dataset.legacyMergedReport)");
    expect(panelSrc).toContain("splitLegacyMergedTarget(mergedSplit.dataset.legacyMergedSplit)");
    expect(panelSrc).toContain("inspectLegacyMergedTarget(mergedExpand.dataset.legacyMergedExpand)");
    expect(panelSrc).toContain("selectLegacyMergedTargetRow(mergedCard.dataset.legacyMergedTarget)");
    // Sol hedef kartındaki kalibrasyon düğmesi de aynı komutu çağırır; eski
    // ikinci kopya (`calibrateSelectedTarget`) geri gelmemeli.
    expect(panelSrc).toContain('$("btn-legacy-target-calibrate")?.addEventListener("click", () => calibrateLegacyTarget())');
    expect(panelSrc).not.toContain("calibrateSelectedTarget");
  });

  it("sağ panel görünüm modülü seçim/rapor durumuna YAZMAZ (tek kaynak korunur)", () => {
    expect(viewSrc).not.toMatch(/legacySelectedMergedTargetId\s*=/);
    expect(viewSrc).not.toMatch(/legacyTargetSession\s*=/);
    expect(viewSrc).not.toMatch(/legacyReportTargetIds\s*=/);
    // Komutlar dışarıdan gelir: modül kendi seçim fonksiyonunu tanımlamaz.
    expect(viewSrc).not.toMatch(/export function (focus|select|toggle|calibrate)[A-Za-z]*Row?\(/);
  });

  it("uygulama bağlantısı: bildirilen eylemin TAMAMI gerçek komuta bağlı (ölü düğme yok)", () => {
    // Panel modülü dosya yüklenirken (COLLECT) çözüldü; burada yalnız bağlar okunur.
    const commands = legacyDikPanel.LEGACY_DIK_INTEL_COMMANDS;
    // Bildirilen eylem ↔ bağlanan komut uyuşmazlığı burada kırılır (yuva tablosu tek kaynak).
    expect(legacyIntelUnboundActions(commands)).toEqual([]);
    for (const [slot, fn] of Object.entries(commands)) expect(typeof fn, slot).toBe("function");
  });
});
