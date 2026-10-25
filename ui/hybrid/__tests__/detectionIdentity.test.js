import { describe, expect, it } from "vitest";
import {
  DETECTION_LABEL_KINDS,
  analysisInputKey,
  csvFrameOf,
  csvInputKey,
  detectionCenter,
  detectionIdentity,
  fusionFrameOf,
} from "../detectionIdentity.js";
import {
  setStructureLabel,
  structureLabelMatch,
  structureLabelRecord,
} from "../../viewer/structureLabels.js";

/**
 * detectionIdentity.test.js — CSV dilim ve füzyon tespitlerinin ARŞİV KİMLİĞİ.
 *
 * Sözleşme (ölçülen davranış):
 *   • kimlik SIRAYA değil ÖLÇÜYE dayanır: kaynak · girdi parmak izi · tür ·
 *     ölçülen merkez + çerçeve,
 *   • yeniden analizde index kayar ama `structureLabelMatch` AYNI tespiti bulur,
 *   • girdi parmak izi değişirse karar BAŞKA veri kümesine uygulanmaz,
 *   • ölçü/çerçeve/parmak izi yoksa kimlik ÜRETİLMEZ ve sebep söylenir
 *     (uydurma kimlikle yanlış tespit etiketlenmez).
 */

const CSV_FRAME = { xMin: 0, xMax: 30, yMin: -10, yMax: 10 };
const CSV_INPUT = "img:map-1.jpg|csv:2:0,30,-10,10:3.5,2,9";

const CSV_CHAMBER = { cx: 7.5, cy: 0, widthM: 4, lengthM: 3, strength: 0.8 };
const CSV_TUNNEL = { x0: 3, y0: -2, x1: 9, y1: 2, widthM: 1.5 };
const FUSION_FRAME = { widthM: 30, lengthM: 20 };
const FUSION_METAL = { type: "metal", x: 1, z: 1, widthM: 1.5, lengthM: 1.5 };

function identityOf(source, kind, det, extra = {}) {
  const built = detectionIdentity({
    source,
    kind,
    det,
    frame: source === "csv" ? CSV_FRAME : fusionFrameOf(FUSION_FRAME),
    input: CSV_INPUT,
    ...extra,
  });
  expect(built.ok).toBe(true);
  return built.identity;
}

describe("detectionIdentity — ölçüm çerçevesi", () => {
  it("CSV çerçevesi veri sınırlarıdır (ikinci eksen: z, yoksa y)", () => {
    expect(csvFrameOf({ xMin: 0, xMax: 30, zMin: -10, zMax: 10, yMin: -90, yMax: 90 }))
      .toEqual({ xMin: 0, xMax: 30, yMin: -10, yMax: 10 });
    expect(csvFrameOf({ xMin: 0, xMax: 6, yMin: -3, yMax: 3, zMin: 0, zMax: 0 }))
      .toEqual({ xMin: 0, xMax: 6, yMin: -3, yMax: 3 });
    // Genişliği sıfır olan eksen çerçeve kurmaz (uydurma genişlik yok).
    expect(csvFrameOf({ xMin: 5, xMax: 5, yMin: 0, yMax: 4 })).toBeNull();
    expect(csvFrameOf({ xMin: 0, xMax: 6, yMin: 2, yMax: 2, zMin: 0, zMax: 0 })).toBeNull();
    expect(csvFrameOf(null)).toBeNull();
  });

  it("füzyon çerçevesi metraj çerçevesidir (merkez 0)", () => {
    expect(fusionFrameOf({ widthM: 30, lengthM: 20 }))
      .toEqual({ xMin: -15, xMax: 15, yMin: -10, yMax: 10 });
    expect(fusionFrameOf({ widthM: 0, lengthM: 20 })).toBeNull();
    expect(fusionFrameOf(null)).toBeNull();
  });
});

describe("detectionIdentity — ölçülen merkez", () => {
  it("CSV oda/metal merkezi cx/cy, tünel iki ucun ortasıdır", () => {
    expect(detectionCenter("csv", "chamber", CSV_CHAMBER)).toEqual({ x: 7.5, y: 0 });
    expect(detectionCenter("csv", "tunnel", CSV_TUNNEL)).toEqual({ x: 6, y: 0 });
    expect(detectionCenter("csv", "chamber", { widthM: 4 })).toBeNull();
  });

  it("füzyon tespiti x/z taşır; tünel uçların ortasıdır", () => {
    expect(detectionCenter("fusion", "metal", FUSION_METAL)).toEqual({ x: 1, y: 1 });
    expect(detectionCenter("fusion", "tunnel", { x0: -3, z0: 0, x1: 3, z1: 4 }))
      .toEqual({ x: 0, y: 2 });
    expect(detectionCenter("fusion", "metal", {})).toBeNull();
    expect(detectionCenter("bilinmeyen", "metal", FUSION_METAL)).toBeNull();
  });
});

describe("detectionIdentity — girdi parmak izi", () => {
  const csv = {
    xMin: 0, xMax: 30, yMin: -10, yMax: 10,
    points: [{ x: 1, y: 0, z: 1, magnetic: 4 }, { x: 2, y: 0, z: 1, magnetic: 5 }],
    pointCount: 2,
  };

  it("aynı veri + aynı görüntü → aynı iz; veri ya da kare değişince iz değişir", () => {
    const a = analysisInputKey({ csvData: csv, imageName: "Map-1.JPG" });
    const b = analysisInputKey({ csvData: csv, imageName: "map-1.jpg" });
    expect(a).toBe(b); // yol/büyük-küçük harf kimliği değiştirmez
    expect(analysisInputKey({ csvData: csv, imageName: "map-2.jpg" })).not.toBe(a);
    expect(analysisInputKey({
      csvData: { ...csv, points: [...csv.points, { x: 3, y: 0, z: 1, magnetic: 6 }], pointCount: 3 },
      imageName: "map-1.jpg",
    })).not.toBe(a);
  });

  it("görüntü adı okunamıyorsa `img:?` yazılır, veri kısmı yine ayrıştırır", () => {
    const csvOnly = analysisInputKey({ csvData: csv, imageName: "" });
    expect(csvOnly.startsWith("img:?|csv:2:")).toBe(true);
    // CSV yoksa veri (cihaz) noktaları aynı kuralla özetlenir.
    const data = analysisInputKey({ dataPoints: [{ x: 1, z: 1, magnetic: 4 }], imageName: "" });
    expect(data).toContain("|data:1:");
    expect(analysisInputKey({ imageName: "" })).toBe("img:?|none");
  });

  it("CSV izi nokta sayısı + sınır + toplamları taşır", () => {
    const key = csvInputKey(csv);
    expect(key).toBe("csv:2:0,30,-10,10:3,2,9");
  });
});

describe("detectionIdentity — kimlik üretimi", () => {
  it("CSV dilim yapısı: kaynak · tür · ölçülen merkez · çerçeve · ayak izi", () => {
    const identity = identityOf("csv", "chamber", CSV_CHAMBER, { index: 3 });
    expect(identity).toMatchObject({
      source: "csv",
      kind: "chamber",
      input: CSV_INPUT,
      x: 7.5,
      y: 0,
      frame: CSV_FRAME,
      widthM: 4,
      lengthM: 3,
      focusId: "csv:chamber:3",
    });
    expect(identity.anchor.nx).toBeCloseTo(0.25, 10);
    expect(identity.anchor.ny).toBeCloseTo(0.5, 10);
  });

  it("füzyon tespiti: sahne çerçevesinde normalize edilir", () => {
    const identity = identityOf("fusion", "metal", FUSION_METAL, { index: 0 });
    expect(identity.focusId).toBe("fusion:metal:0");
    expect(identity.anchor.nx).toBeCloseTo(16 / 30, 10);
    expect(identity.anchor.ny).toBeCloseTo(11 / 20, 10);
  });

  it("birim/ölçek farkı kimliği bozmaz (normalize edilir)", () => {
    const metres = identityOf("csv", "chamber", { cx: 7.5, cy: 0 });
    const cmFrame = { xMin: 0, xMax: 3000, yMin: -1000, yMax: 1000 };
    const cm = detectionIdentity({
      source: "csv",
      kind: "chamber",
      det: { cx: 750, cy: 0 },
      frame: cmFrame,
      input: CSV_INPUT,
    });
    expect(cm.ok).toBe(true);
    // Konum normalize olduğu için aynı hücreye düşer; ham merkez birimle gelir.
    expect(cm.identity.anchor.nx).toBeCloseTo(metres.anchor.nx, 10);
    expect(cm.identity.anchor.ny).toBeCloseTo(metres.anchor.ny, 10);
    expect(cm.identity.x).toBe(750);
  });

  it("eksik ölçü/çerçeve/parmak izi kimlik ÜRETMEZ ve sebep söyler", () => {
    const call = (over) => detectionIdentity({
      source: "csv",
      kind: "chamber",
      det: CSV_CHAMBER,
      frame: CSV_FRAME,
      input: CSV_INPUT,
      ...over,
    });
    expect(call({ frame: null })).toMatchObject({ ok: false, reason: "ölçüm çerçevesi okunamadı" });
    expect(call({ det: { widthM: 2 } })).toMatchObject({ ok: false, reason: "tespitin ölçülen merkezi yok" });
    expect(call({ input: "  " })).toMatchObject({ ok: false, reason: "girdi parmak izi okunamadı" });
    expect(call({ kind: "void" })).toMatchObject({ ok: false });
    expect(call({ source: "elic" })).toMatchObject({ ok: false, reason: "tespit kaynağı tanınmadı" });
  });

  it("tür listesi boşluk (void) içermez — o satır işaretlenmez", () => {
    expect(DETECTION_LABEL_KINDS).toEqual(["chamber", "tunnel", "metal"]);
  });
});

describe("detectionIdentity — arşivde kalıcı karar", () => {
  function recordFor(identity, status = "confirmed") {
    return structureLabelRecord({
      focusId: identity.focusId,
      kind: identity.kind,
      status,
      source: identity.source,
      input: identity.input,
      x: identity.x,
      y: identity.y,
      frame: identity.frame,
      widthM: identity.widthM,
      lengthM: identity.lengthM,
    });
  }

  it("yeniden analizde index kayar, karar AYNI tespite döner", () => {
    const first = identityOf("csv", "chamber", CSV_CHAMBER, { index: 0 });
    const labels = setStructureLabel([], recordFor(first));

    // Aynı tespit, listede başka sırada (index 9) → odak kimliği değişti.
    const again = identityOf("csv", "chamber", CSV_CHAMBER, { index: 9 });
    expect(again.focusId).not.toBe(first.focusId);
    expect(structureLabelMatch(labels, again)?.status).toBe("confirmed");

    // Karar değiştirilirse KOPYA kayıt açılmaz (tek tespit = tek karar).
    const updated = setStructureLabel(labels, recordFor(again, "rejected"));
    expect(updated).toHaveLength(1);
    expect(updated[0].status).toBe("rejected");
    expect(updated[0].focusId).toBe(again.focusId);
  });

  it("girdi parmak izi değişirse karar uygulanmaz (başka veri kümesi)", () => {
    const identity = identityOf("csv", "chamber", CSV_CHAMBER);
    const labels = setStructureLabel([], recordFor(identity));
    const otherData = { ...identity, input: "img:map-2.jpg|csv:2:0,30,-10,10:9,9,9" };
    expect(structureLabelMatch(labels, otherData)).toBeNull();
    // Görüntü aynı, veri farklı → yine eşleşmez.
    expect(structureLabelMatch(labels, { ...identity, input: "img:map-1.jpg|csv:99:0,30,-10,10:3.5,2,9" }))
      .toBeNull();
  });

  it("konum payı ±%2: küçük kayma eşleşir, büyük kayma eşleşmez", () => {
    const identity = identityOf("csv", "chamber", CSV_CHAMBER);
    const labels = setStructureLabel([], recordFor(identity));
    // 0,4 m / 30 m ≈ %1,3 → aynı tespit.
    expect(structureLabelMatch(labels, { ...identity, x: identity.x + 0.4 })).not.toBeNull();
    // 1,5 m / 30 m = %5 → başka tespit.
    expect(structureLabelMatch(labels, { ...identity, x: identity.x + 1.5 })).toBeNull();
  });

  it("tür/source farklıysa eşleşmez; GÖRÜNTÜ kaydı bu yolla aranmaz", () => {
    const identity = identityOf("csv", "chamber", CSV_CHAMBER);
    const labels = setStructureLabel([], recordFor(identity));
    expect(structureLabelMatch(labels, { ...identity, kind: "metal" })).toBeNull();
    expect(structureLabelMatch(labels, { ...identity, source: "fusion" })).toBeNull();
    expect(structureLabelMatch(labels, { ...identity, source: "" })).toBeNull();
  });

  it("kimliği eksik tespit kaydı yazılmaz (uydurulmuş karar yok)", () => {
    const identity = identityOf("csv", "chamber", CSV_CHAMBER);
    expect(structureLabelRecord({
      focusId: identity.focusId,
      kind: identity.kind,
      status: "confirmed",
      source: "csv",
      input: "",
      x: identity.x,
      y: identity.y,
      frame: identity.frame,
    })).toBeNull();
    expect(structureLabelRecord({
      focusId: identity.focusId,
      kind: identity.kind,
      status: "confirmed",
      source: "csv",
      input: identity.input,
      x: identity.x,
      y: identity.y,
      frame: null,
    })).toBeNull();
  });
});
