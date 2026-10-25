import { describe, expect, it } from "vitest";
import {
  STRUCTURE_LABEL_OPTIONS,
  STRUCTURE_LABEL_STATUSES,
  clearStructureLabel,
  formatStructureLabelSummary,
  isStructureLabelStatus,
  normalizeStructureLabel,
  normalizeStructureLabels,
  setStructureLabel,
  structureLabelAnchor,
  structureLabelBadge,
  structureLabelCounts,
  structureLabelOf,
  structureLabelRecord,
} from "./structureLabels.js";

const chamber = { cx: 0.3512, cy: 0.8262 };
const tunnel = { x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.3 };

describe("structureLabels — sözlük tek kaynak", () => {
  it("karar sözcükleri Rust ile aynı: confirmed/rejected (reviewed KARAR değil)", () => {
    expect(STRUCTURE_LABEL_STATUSES).toEqual(["confirmed", "rejected"]);
    expect(isStructureLabelStatus("confirmed")).toBe(true);
    expect(isStructureLabelStatus("rejected")).toBe(true);
    expect(isStructureLabelStatus("reviewed")).toBe(false);
    // Düğme metinleri de aynı sözlükten gelir (ikinci liste yok).
    expect(STRUCTURE_LABEL_OPTIONS.map((o) => o.status)).toEqual(["confirmed", "rejected"]);
    expect(STRUCTURE_LABEL_OPTIONS[0]).toMatchObject({ mark: "✓", label: "Doğrulandı" });
    expect(STRUCTURE_LABEL_OPTIONS[1]).toMatchObject({ mark: "✗", label: "Reddedildi" });
  });
});

describe("structureLabels — kayıt ve ölçülen konum", () => {
  it("odayı ölçülen merkezle kaydeder; sıra/index taşımaz", () => {
    const record = structureLabelRecord({ focusId: "chamber-2", kind: "chamber", structure: chamber, status: "confirmed" });
    expect(record).toMatchObject({
      focusId: "chamber-2",
      kind: "chamber",
      status: "confirmed",
      nx: 0.3512,
      ny: 0.8262,
    });
    expect(record.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("tünelin çapası iki ucun ortasıdır", () => {
    expect(structureLabelAnchor("tunnel", tunnel)).toEqual({ nx: 0.4, ny: 0.2 });
  });

  it("ölçü yoksa konum null — uydurulmuş 0 yazılmaz", () => {
    expect(structureLabelAnchor("chamber", {})).toEqual({ nx: null, ny: null });
    const record = structureLabelRecord({ focusId: "chamber-0", kind: "chamber", structure: {}, status: "rejected" });
    expect(record).toMatchObject({ nx: null, ny: null });
  });

  it("kartın taşıdığı çapa verilirse yapıdan yeniden hesaplanmaz", () => {
    const record = structureLabelRecord({
      focusId: "tunnel-1",
      kind: "tunnel",
      structure: tunnel,
      anchor: { nx: 0.11, ny: 0.12 },
      status: "confirmed",
    });
    expect(record).toMatchObject({ nx: 0.11, ny: 0.12 });
  });

  it("geçersiz karar/tür reddedilir (bozuk kayıt pakete yazılmaz)", () => {
    expect(structureLabelRecord({ focusId: "chamber-0", kind: "chamber", status: "reviewed" })).toBeNull();
    expect(structureLabelRecord({ focusId: "chamber-0", kind: "oda", status: "confirmed" })).toBeNull();
    expect(structureLabelRecord({ focusId: "", kind: "chamber", status: "confirmed" })).toBeNull();
    expect(normalizeStructureLabel({ focusId: "a", kind: "chamber", status: "reviewed" })).toBeNull();
  });
});

describe("structureLabels — liste işlemleri", () => {
  const confirmed = { focusId: "chamber-0", kind: "chamber", status: "confirmed", nx: 0.3, ny: 0.4, at: "a" };
  const rejected = { focusId: "tunnel-0", kind: "tunnel", status: "rejected", nx: 0.5, ny: 0.6, at: "b" };

  it("aynı odak için karar DEĞİŞTİRİLİR, ikinci kayıt açılmaz", () => {
    let labels = setStructureLabel([], confirmed);
    labels = setStructureLabel(labels, { ...confirmed, status: "rejected" });
    expect(labels).toHaveLength(1);
    expect(labels[0].status).toBe("rejected");
  });

  it("geri alma kaydı siler; başka karar etkilenmez", () => {
    const labels = clearStructureLabel([confirmed, rejected], "chamber-0");
    expect(labels.map((l) => l.focusId)).toEqual(["tunnel-0"]);
    expect(structureLabelOf(labels, "chamber-0")).toBeNull();
    expect(structureLabelOf(labels, "tunnel-0")?.status).toBe("rejected");
  });

  it("bozuk kayıtlar okunurken atılır, aynı odakta son kayıt geçerli", () => {
    const labels = normalizeStructureLabels([
      confirmed,
      { focusId: "x", kind: "chamber", status: "bilinmiyor" },
      null,
      { ...confirmed, status: "rejected" },
    ]);
    expect(labels).toHaveLength(1);
    expect(labels[0].status).toBe("rejected");
  });

  it("sayaç/özet ve rozet tek sözlükten gelir", () => {
    const labels = [confirmed, rejected, { ...rejected, focusId: "tunnel-1" }];
    expect(structureLabelCounts(labels)).toEqual({ confirmed: 1, rejected: 2, total: 3 });
    expect(formatStructureLabelSummary(labels)).toBe("1 doğrulandı · 2 reddedildi");
    expect(formatStructureLabelSummary([])).toBe("");
    expect(structureLabelBadge({ status: "confirmed" })).toEqual({ status: "confirmed", mark: "✓", label: "Doğrulandı" });
    expect(structureLabelBadge({ status: "reviewed" })).toBeNull();
  });
});
