import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const panelSrc = readFileSync(path.join(root, "ui/live/livePanel.js"), "utf8");
const html = readFileSync(path.join(root, "index.html"), "utf8");

describe("tarama kartı — CANLI 3D bağlantısı", () => {
  it("index.html kart kimliklerini içerir", () => {
    for (const id of [
      "live-scan-card",
      "live-scan-status",
      "live-scan-next",
      "live-scan-fourth",
      "btn-live-scan-mark",
      "btn-live-scan-reset",
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("livePanel surveyScan modülünü içe aktarır", () => {
    expect(panelSrc).toContain('from "./surveyScan.js"');
  });

  it("işaretleme ve sıfırlama düğmeleri bağlı", () => {
    expect(panelSrc).toContain('$("btn-live-scan-mark")');
    expect(panelSrc).toContain('$("btn-live-scan-reset")');
  });

  it("işaretleme markCorner'dan geçer (60 s tazelik kuralı surveyScan'de)", () => {
    const body = panelSrc.slice(panelSrc.indexOf("function markScanCorner()"));
    expect(body.slice(0, 400)).toContain("markCorner(panel.scanSurvey");
  });
});
