/**
 * moduleStateAudit.test.js — MODÜL DURUMU SIZINTI KAPISI.
 *
 * Kilitlenen kurallar:
 *   • `setStage*` ile HUD/çekim saati durumuna yazan her panel dosyası
 *     keşfedilir (elle liste yok);
 *   • yazan panelin dışa açılmış temizlik fonksiyonu, yazdığı HER ailenin
 *     sıfırlama çağrısını içermek zorundadır (eksik sıfırlama = bulgu);
 *   • temizlik export'u rail.js'ten ÇAĞRILMAK zorundadır (çağıran yok = bulgu);
 *   • `stageClock` dosya düzeyindeki her `let` alanı `resetStageClock()`te
 *     sıfırlanmalıdır (yeni alan sessizce sızmasın);
 *   • GERÇEK depo temiz geçer ve tarama boş değildir (vakum iddiası yok).
 */
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  auditPanelSource,
  auditRepo,
  auditStageClockState,
  exportedFunctions,
  isPanelSource,
  stripComments,
  writeCallsOf,
} from "./moduleStateAudit.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const PANEL_WITH_CLEANUP = `
import { setStageFootTargets, setStageTargetLock } from "../ui/stageHud.js";
export function stopFooPanel() {
  setStageFootTargets(null);
  setStageTargetLock(null);
}
export function render() {
  setStageFootTargets({ targets: "1 tünel" });
  setStageTargetLock({ visible: true, text: "kilitli" });
}
`;

const RAIL_CALLS_CLEANUP = `
if (prev === "live" && name !== "live") {
  const { stopFooPanel } = await import("../live/livePanel.js");
  stopFooPanel();
}
`;

const RAIL_CALLS_OTHER_TAB = `
if (prev === "recording" && name !== "recording") {
  stopFooPanel();
}
`;

describe("moduleStateAudit — kaynak ayrıştırma", () => {
  it("yorumdaki yazıcı çağrısı sayılmaz; null çağrısı sıfırlama sayılır", () => {
    const src = `
      // setStageFootTargets({ targets: "eski" });
      /* setStageTargetLock({ visible: true }); */
      setStageFootTargets({ targets: "1 tünel" });
      setStageFootTargets(null);
      setStageTargetLock(null);
    `;
    expect(stripComments(src)).not.toContain("eski");
    expect(writeCallsOf(src, "setStageFootTargets")).toEqual({ writes: 1, resets: 1 });
    expect(writeCallsOf(src, "setStageTargetLock")).toEqual({ writes: 0, resets: 1 });
  });

  it("dışa açılmış fonksiyon gövdelerini çıkarır", () => {
    const fns = exportedFunctions(PANEL_WITH_CLEANUP);
    expect(fns.map((fn) => fn.name)).toEqual(["stopFooPanel", "render"]);
    expect(fns[0].body).toContain("setStageFootTargets(null)");
    expect(fns[1].body).not.toContain("setStageTargetLock(null)");
  });

  it("test/yardımcı/tanım dosyaları panel sayılmaz", () => {
    expect(isPanelSource("ui/live/livePanel.js")).toBe(true);
    expect(isPanelSource("ui/live/__tests__/livePanel.test.js")).toBe(false);
    expect(isPanelSource("ui/live/livePanel.test.js")).toBe(false);
    expect(isPanelSource("ui/recording/helpers/recordingDom.js")).toBe(false);
    expect(isPanelSource("ui/ui/stageHud.js")).toBe(false);
    expect(isPanelSource("ui/ui/stageClock.js")).toBe(false);
  });
});

describe("moduleStateAudit — panel sözleşmesi", () => {
  it("temizlik export'u ve rail çağıranı varsa bulgu yok", () => {
    expect(auditPanelSource({
      path: "ui/live/livePanel.js",
      module: "live",
      source: PANEL_WITH_CLEANUP,
      railSource: RAIL_CALLS_CLEANUP,
    })).toEqual([]);
  });

  it("temizlik fonksiyonu yoksa missing-cleanup bulgusu", () => {
    const findings = auditPanelSource({
      path: "ui/live/livePanel.js",
      module: "live",
      source: `
        export function render() {
          setStageFootTargets({ targets: "1 tünel" });
        }`,
      railSource: RAIL_CALLS_CLEANUP,
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].code).toBe("missing-cleanup");
    expect(findings[0].detail).toContain("setStageFootTargets(null)");
  });

  it("temizlik yalnız BİR aileyi sıfırlarsa eksik sayılır", () => {
    const findings = auditPanelSource({
      path: "ui/live/livePanel.js",
      module: "live",
      source: `
        export function stopFooPanel() { setStageFootTargets(null); }
        export function render() {
          setStageFootTargets({ targets: "1 tünel" });
          setStageTargetLock({ visible: true, text: "kilitli" });
        }`,
      railSource: RAIL_CALLS_CLEANUP,
    });
    expect(findings.map((f) => f.code)).toEqual(["missing-cleanup"]);
  });

  it("ray'ın çağırdığı temizlik eksikse, aynı dosyadaki tam export onu GİZLEMEZ", () => {
    const findings = auditPanelSource({
      path: "ui/recording/recordingPanel.js",
      module: "recording",
      source: `
        export function stopRecordingPanel() { setStageFootTargets(null); }
        export function clearRecordingAnalysis() {
          setStageFootTargets(null);
          resetStageClock();
        }
        export function render() {
          setStageFootTargets({ targets: "1 tünel" });
          setStageClockRecording({ fileName: "a" });
        }`,
      railSource: `
        if (prev === "recording" && name !== "recording") {
          const { stopRecordingPanel } = await import("../recording/recordingPanel.js");
          stopRecordingPanel();
        }`,
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].code).toBe("missing-cleanup");
    expect(findings[0].detail).toContain("stopRecordingPanel");
    expect(findings[0].detail).toContain("resetStageClock()");
  });

  it("temizlik export'u rail'den çağrılmıyorsa missing-caller bulgusu", () => {
    const findings = auditPanelSource({
      path: "ui/live/livePanel.js",
      module: "live",
      source: PANEL_WITH_CLEANUP,
      railSource: "// rail bu fonksiyonu çağırmıyor",
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].code).toBe("missing-caller");
    expect(findings[0].detail).toContain("stopFooPanel");
  });

  it("temizlik BAŞKA sekmenin çıkışında çağrılırsa kendi çıkışı eksik sayılır", () => {
    const findings = auditPanelSource({
      path: "ui/live/livePanel.js",
      module: "live",
      source: PANEL_WITH_CLEANUP,
      railSource: RAIL_CALLS_OTHER_TAB,
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].code).toBe("missing-caller");
    expect(findings[0].detail).toContain('"live" sekme çıkışında');
  });

  it("yalnız sıfırlayan panel yazıcı sayılmaz (sözleşme aranmaz)", () => {
    expect(auditPanelSource({
      path: "ui/ui/foo.js",
      module: "image",
      source: "export function clear() { setStageFootTargets(null); }",
      railSource: "",
    })).toEqual([]);
  });
});

describe("moduleStateAudit — stageClock modül alanları", () => {
  it("resetStageClock her dosya düzeyi alanı sıfırlıyorsa temiz", () => {
    expect(auditStageClockState(`
      let _a = "";
      let _b = null;
      export function resetStageClock() { _a = ""; _b = null; }
    `)).toEqual([]);
  });

  it("yeni alan reset'te yoksa unreset-field bulgusu", () => {
    const findings = auditStageClockState(`
      let _a = "";
      let _leak = 0;
      export function resetStageClock() { _a = ""; }
    `);
    expect(findings).toHaveLength(1);
    expect(findings[0].code).toBe("unreset-field");
    expect(findings[0].detail).toContain("_leak");
  });
});

describe("moduleStateAudit — gerçek depo", () => {
  it("yazan paneller keşfedilir, sözleşme eksiksizdir", () => {
    const report = auditRepo(ROOT);
    expect(report.scanned).toBeGreaterThan(300);
    const files = report.writers.map((writer) => writer.file);
    expect(files).toContain("ui/live/livePanel.js");
    expect(files).toContain("ui/recording/recordingPanel.js");
    expect(report.findings).toEqual([]);
  });
});
