/**
 * wallPanelThicknessProbe.test.js — panel kalınlığı dağılımının koşucusu.
 *
 * Varsayılan pakette KOŞMAZ (tüm kayıtlar, dakikalar). Ölçümü tazelemek için:
 *   VOTEX_PANEL_THICKNESS_AUDIT=1 npx vitest run scripts/wallPanelThicknessProbe.test.js
 * Raporu yazar: reports/canli-bina/panel-kalinligi.md
 */

import { describe, expect, it } from "vitest";

import { runWallPanelThicknessProbe } from "./wallPanelThicknessProbe.mjs";

describe("wall panel thickness probe", () => {
  it.skipIf(!process.env.VOTEX_PANEL_THICKNESS_AUDIT)("gerçek kayıtlarda panel kalınlığı dağılımı", () => {
    const limit = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS) || null;
    const result = runWallPanelThicknessProbe({ limit });
    // Değişmezler: panel sayısı sayılır, kalınlık payı toplamı aşmaz,
    // paylar 0..1 arasındadır (ölçüm kendi kendini tutarlı taşır).
    expect(result.records).toBeGreaterThan(0);
    expect(result.panels).toBeGreaterThan(0);
    expect(result.thick).toBeLessThanOrEqual(result.panels);
    expect(result.thickShare).toBeGreaterThanOrEqual(0);
    expect(result.thickShare).toBeLessThanOrEqual(1);
    expect(result.lengthShareThick).toBeGreaterThanOrEqual(0);
    expect(result.lengthShareThick).toBeLessThanOrEqual(1);
    expect(result.mergedPanels).toBeGreaterThan(0);
    expect(result.mergedThick).toBeLessThanOrEqual(result.mergedPanels);
    expect(result.recordsWithThick).toBeLessThanOrEqual(result.records);
    // Panel gerçek hücreleri kutu alanını aşamaz (uydurma hücre yok).
    expect(result.panelCells).toBeLessThanOrEqual(result.panelBox);
  }, 900_000);
});
