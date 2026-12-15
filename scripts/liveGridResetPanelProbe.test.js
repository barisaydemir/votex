/**
 * liveGridResetPanelProbe.test.js — gerçek arayüz kanıtının sözleşmesi.
 *
 * Tarayıcı koşumu OPT-IN (`npm run test:e2e:live-grid-resets`); burada hüküm
 * fonksiyonu, faz noktaları ve rapor bölümünün korunması kilitlenir.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  INTERFACE_END,
  INTERFACE_START,
  extractInterfaceSection,
  mergeInterfaceSection,
  writeInterfaceSection,
} from "./liveGridResetReport.mjs";
import {
  formatInterfaceSection,
  gridResetPanelVerdicts,
  phases,
  scanPoints,
} from "./liveGridResetPanelProbe.mjs";

const TRANSITION = "kafes sıfırı 1 · son 40×31 → 12,1×12,1 m · hücre 2 → 0,1 m · res 20 → 97";

function goodReads() {
  return {
    phases: {
      start: { rowText: "kafes sıfırı 0", stream: "canlı: 169 nokta" },
      growth: { rowText: "kafes sıfırı 0", stream: "canlı: 336 nokta", frameNote: "Çerçeve 40.1 × 30.1 m · cihazdan" },
      transition: { rowText: TRANSITION, stream: "canlı: 9409 nokta" },
    },
    fold: {
      rowExists: true, rowInFold: true, foldOpen: true,
      rowVisible: true, rowWidth: 380, rowHeight: 16, display: "block",
    },
    replay: { replaying: true, rowText: "", stream: "oynatma: 1/3209 nokta" },
    afterReplay: { replaying: false, rowText: TRANSITION, stream: "canlı: 2401 nokta" },
    shot: { path: "reports/canli-sinyal/kafes-sifirlama-arayuz.png", bytes: 120_000 },
    errors: [],
  };
}

describe("kafes sıfırlama — gerçek arayüz hükümleri", () => {
  it("doğru okumalarda tüm kontroller geçer", () => {
    const checks = gridResetPanelVerdicts(goodReads());
    expect(checks).toHaveLength(9);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("büyümede sayaç artarsa / geçiş 1 olmazsa KIRMIZI", () => {
    const wrongGrowth = goodReads();
    wrongGrowth.phases.growth.rowText = "kafes sıfırı 1 · son 40×31 → 12×12 m · hücre 2 → 0,1 m · res 20 → 97";
    expect(gridResetPanelVerdicts(wrongGrowth).find((c) => c.name.includes("büyüme"))?.ok).toBe(false);

    const wrongTransition = goodReads();
    wrongTransition.phases.transition.rowText = "kafes sıfırı 0";
    expect(gridResetPanelVerdicts(wrongTransition).find((c) => c.name.includes("birim → metre"))?.ok).toBe(false);

    // Biçim bozuksa (ölçü alanları yoksa) da geçmez.
    const noDetail = goodReads();
    noDetail.phases.transition.rowText = "kafes sıfırı 1";
    expect(gridResetPanelVerdicts(noDetail).find((c) => c.name.includes("birim → metre"))?.ok).toBe(false);
  });

  it("oynatmada satır boş kalmazsa KIRMIZI", () => {
    const stale = goodReads();
    stale.replay.rowText = "kafes sıfırı 1 · son 40×31 → 12×12 m · hücre 2 → 0,1 m · res 20 → 97";
    expect(gridResetPanelVerdicts(stale).find((c) => c.name.includes("OYNATMA"))?.ok).toBe(false);
  });

  it("satır katlamada görünmüyorsa (yükseklik 0 / kapalı) KIRMIZI", () => {
    const hidden = goodReads();
    hidden.fold = { ...hidden.fold, foldOpen: false, rowHeight: 0, rowVisible: false };
    expect(gridResetPanelVerdicts(hidden).find((c) => c.name.includes("GÖRÜNÜR"))?.ok).toBe(false);
    const outside = goodReads();
    outside.fold = { ...outside.fold, rowInFold: false };
    expect(gridResetPanelVerdicts(outside).find((c) => c.name.includes("katlamasının İÇİNDE"))?.ok).toBe(false);
  });

  it("oynatma sonrası canlıda 0 yazarsa (bayat) KIRMIZI", () => {
    const stale = goodReads();
    stale.afterReplay.rowText = "kafes sıfırı 0";
    expect(gridResetPanelVerdicts(stale).find((c) => c.name.includes("bayat"))?.ok).toBe(false);
  });
});

describe("faz noktaları — üretim zincirinin girdisi", () => {
  it("geçiş fazı büyümeden KÜÇÜK, oynatma sonrası faz farklı nokta sayısında", () => {
    const set = phases();
    const span = (list) => list.reduce((max, p) => Math.max(max, p.x), 0);
    expect(span(set.start)).toBeCloseTo(12, 6);
    expect(span(set.growth)).toBeCloseTo(40, 6);
    expect(span(set.transition)).toBeCloseTo(12, 6);
    // Çizim kapısı (`unchanged`) yeni kareyi atlamasın: sayaç farklı olmalı.
    expect(set.transition.length).not.toBe(set.afterReplay.length);
  });

  it("ızgara köşeleri dahil ve deterministik", () => {
    const first = scanPoints(4, 2, 2);
    expect(first).toHaveLength(3 * 2);
    expect(first[0]).toMatchObject({ x: 0, y: 0 });
    expect(first[first.length - 1]).toMatchObject({ x: 4, y: 2 });
    expect(scanPoints(4, 2, 2)).toEqual(first);
  });
});

describe("rapor bölümü — e2e kanıtı ölçüm raporunda korunur", () => {
  const checks = gridResetPanelVerdicts(goodReads());
  const section = formatInterfaceSection({ checks, info: goodReads() }, { devUrl: "http://localhost:1420/" });

  it("bölüm işaretli, ölçülen metinleri ve kareyi taşır", () => {
    expect(section.startsWith(INTERFACE_START)).toBe(true);
    expect(section.endsWith(INTERFACE_END)).toBe(true);
    expect(section).toContain("kafes sıfırı 0");
    expect(section).toContain("kafes sıfırı 1 · son 40×31");
    expect(section).toContain("kafes-sifirlama-arayuz.png");
    expect(section).toContain("9/9");
  });

  it("ölçüm koşumu bölümü silmez; `## Sınırlar`ın önüne koyar", () => {
    const existing = `# Rapor\n\n## Kapı\n\n- yeşil\n\n${section}\n\n## Sınırlar (hüküm değil)\n\n- sınır`;
    const merged = mergeInterfaceSection(["# Rapor", "## Kapı", "- yeşil", "## Sınırlar (hüküm değil)", "- sınır"], existing);
    const body = merged.join("\n");
    expect(extractInterfaceSection(body)).toBe(section);
    expect(body.indexOf(INTERFACE_START)).toBeLessThan(body.indexOf("## Sınırlar"));
    expect(body.indexOf("## Kapı")).toBeLessThan(body.indexOf(INTERFACE_START));
    // Bölüm yoksa satırlar AYNEN döner (uydurma bölüm eklenmez).
    const plain = ["# Rapor", "## Sınırlar"];
    expect(mergeInterfaceSection(plain, "# Rapor")).toEqual(plain);
  });

  it("e2e yazımı eski bölümü DEĞİŞTİRİR, yeniyse Sınırlar'ın önüne ekler", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-grid-report-"));
    const file = path.join(dir, "rapor.md");
    try {
      fs.writeFileSync(file, `# Rapor\n\n## Sınırlar\n- s\n`, "utf8");
      writeInterfaceSection(file, section);
      let body = fs.readFileSync(file, "utf8");
      expect(body).toContain(INTERFACE_START);
      expect(body.indexOf(INTERFACE_START)).toBeLessThan(body.indexOf("## Sınırlar"));

      const second = section.replace("kafes sıfırı 0", "kafes sıfırı 0 (ikinci koşum)");
      writeInterfaceSection(file, second);
      body = fs.readFileSync(file, "utf8");
      // TEK bölüm: kopya birikmez, içerik yenilenir.
      expect(body.split(INTERFACE_START)).toHaveLength(2);
      expect(body).toContain("ikinci koşum");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
