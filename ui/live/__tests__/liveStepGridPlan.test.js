import { describe, expect, it } from "vitest";
import { outlineSceneSpots } from "../liveBuildingOutline.js";
import { STEP_GRID_PLAN_LABEL, stepGridPlan, stepGridPlanNote } from "../liveStepGridPlan.js";

// 12 sütunlu ham satır: #1 sıra · #2/#3 eğim/konum çifti · #4–#6 B üçlüsü.
// Sinyal |B| = hypot(#4, #5, #6) — tek sütun değil (0.4.514 kuralı).
const fieldRoles = {
  x_pos: "#2",
  y_pos: "#3",
  bx: "#4",
  by: "#5",
  bz: "#6",
  b_mag: "#10",
};
// Metal birikimi satır ortasında: |B| 12 → 60 → 12 (ızgarada dolu hücre doğar).
const bMag = (index) => (index >= 12 && index < 20 ? 60 : 12);
const row = (index) => [index, index * 0.5, index * 0.5, bMag(index), 0, 0, 0, 0, 0, 12, 0, 0];
const rows = (count = 30) => Array.from({ length: count }, (_, i) => row(i));

describe("stepGridPlan — adım ızgarası yolundan ikinci plan", () => {
  it("satırlardan ızgara, tespit ve plan metni kurar (üretim zinciri)", () => {
    const plan = stepGridPlan({ rows: rows(), fieldRoles });
    expect(plan.ok).toBe(true);
    expect(plan.points.length).toBeGreaterThan(3);
    expect(plan.frame.widthM).toBeGreaterThan(0);
    expect(plan.gridRes).toBeGreaterThan(0);
    expect(plan.grid.cells.length).toBeGreaterThan(0);
    expect(Array.isArray(plan.detections)).toBe(true);
    // Künye ızgaranın kendi notunu taşır: hücre = tarama sırası.
    expect(plan.note).toContain("adım ızgarası");
  });

  it("plan sahneye çevrilebilir (origin sabit 0,0 · aynı çerçeve)", () => {
    const plan = stepGridPlan({ rows: rows(), fieldRoles });
    expect(plan.origin).toEqual({ x: 0, y: 0 });
    if (plan.outline?.ok) {
      const spots = outlineSceneSpots(plan.outline, { frame: plan.frame, origin: plan.origin });
      expect(spots).toBeTruthy();
      expect(spots.loop.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("satır yoksa plan YOKTUR ve sebep yazılır (duvar uydurulmaz)", () => {
    const plan = stepGridPlan({ rows: [] });
    expect(plan.ok).toBe(false);
    expect(plan.points).toEqual([]);
    expect(plan.outline).toBeNull();
    expect(plan.note).toContain("satır yok");
  });

  it("dört satırdan az girdi ızgara kurmaz", () => {
    const plan = stepGridPlan({ rows: rows(3) });
    expect(plan.ok).toBe(false);
  });
});

describe("stepGridPlanNote — panel satırı", () => {
  it("çizilen planı adıyla ve rengiyle söyler", () => {
    const note = stepGridPlanNote(stepGridPlan({ rows: rows(), fieldRoles }));
    expect(note).toContain(STEP_GRID_PLAN_LABEL);
    expect(note).toContain("turuncu");
  });

  it("çizilemeyen planın SEBEBİNİ yazar", () => {
    const note = stepGridPlanNote(stepGridPlan({ rows: [] }));
    expect(note).toContain(STEP_GRID_PLAN_LABEL);
    expect(note).toContain("satır yok");
  });

  it("plan yoksa satır boş kalır", () => {
    expect(stepGridPlanNote(null)).toBe("");
  });
});
