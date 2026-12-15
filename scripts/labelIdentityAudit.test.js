/**
 * labelIdentityAudit.test.js — etiket → tespit dönüşü denetiminin DÜRÜSTLÜK kapıları.
 *
 * Kilitlenen kurallar:
 *   • GÖRÜNTÜ etiketi ÖLÇÜLEN merkezle eşlenir; pay `LABEL_MATCH_TOLERANCE`
 *     (ikinci eşik yok) — pay dışı "kayıp", pay içi "aynı tespit";
 *   • CSV/füzyon etiketi için tespit listesi arşivde YOKSA "kayıp" DENMEZ:
 *     "ölçülemedi" yazılır ve gerekçe söylenir (uydurma hüküm yok);
 *   • bozuk kayıt sessizce atılmaz: ayrı sayılır, eksik alanlar yazılır;
 *   • eşleme payının ayırt ediciliği gerçek geometriden ölçülür;
 *   • rapor sayıları ölçümlerden gelir, ölçülemeyen iddia "ÖLÇÜLEMEDİ" der.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  AUDIT_VERDICTS,
  auditArchive,
  auditCase,
  auditVerdict,
  defaultRoots,
  detectionAnchors,
  missingLabelFields,
  reportMarkdown,
  reportStamp,
} from "./labelIdentityAudit.mjs";

const temps = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "votex-label-audit-"));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

const surfaceWith = ({ chambers = [], tunnels = [], metals = [], waters = [], labels = [] } = {}) => ({
  structures: { chambers, tunnels, metals, waters, labels },
});

const chamber = (cx, cy) => ({ cx, cy, kind: "room" });

const detectionLabel = (overrides = {}) => ({
  focusId: "csv:chamber:0",
  kind: "chamber",
  status: "confirmed",
  nx: 0.25,
  ny: 0.5,
  at: "2026-10-23T00:00:00",
  source: "csv",
  input: "img:harita.png|csv:3:0,30,-10,10:1,2,3",
  x: 7.5,
  y: 0,
  frame: { xMin: 0, xMax: 30, yMin: -10, yMax: 10 },
  widthM: 2,
  lengthM: 1,
  ...overrides,
});

describe("labelIdentityAudit — GÖRÜNTÜ etiketi", () => {
  it("ölçülen merkezle aynı yapıyı bulur (mesafe 0)", () => {
    const surface = surfaceWith({
      chambers: [chamber(0.4, 0.4), chamber(0.8, 0.6)],
      labels: [{ focusId: "chamber-1", kind: "chamber", status: "rejected", nx: 0.8, ny: 0.6 }],
    });
    const { rows } = auditCase(surface, "vaka");
    expect(rows).toHaveLength(1);
    expect(rows[0].verdict).toBe("matched");
    expect(rows[0].distance).toBe(0);
    expect(rows[0].source).toBe("image");
    expect(rows[0].reason).toContain("≤ 0.02");
  });

  it("pay dışındaki etiketi kayıp sayar, sebebi uzaklıkla yazar", () => {
    const surface = surfaceWith({
      chambers: [chamber(0.2, 0.2)],
      labels: [{ focusId: "chamber-7", kind: "chamber", status: "confirmed", nx: 0.5, ny: 0.5 }],
    });
    const [row] = auditCase(surface, "vaka").rows;
    expect(row.verdict).toBe("lost");
    expect(row.distance).toBeCloseTo(0.3, 6);
    expect(row.reason).toContain("> 0.02");
  });

  it("ölçülmüş konumu olmayan eski kaydı ölçülemedi sayar", () => {
    const surface = surfaceWith({
      chambers: [chamber(0.2, 0.2)],
      labels: [{ focusId: "chamber-0", kind: "chamber", status: "confirmed" }],
    });
    const [row] = auditCase(surface, "vaka").rows;
    expect(row.verdict).toBe("unmeasured");
    expect(row.reason).toContain("ölçülmüş konum");
  });

  it("türünde konumu ölçülmüş yapı yoksa kayıp değil, gerekçeli kayıp sayılır", () => {
    const surface = surfaceWith({
      labels: [{ focusId: "metal-0", kind: "metal", status: "confirmed", nx: 0.5, ny: 0.5 }],
    });
    const [row] = auditCase(surface, "vaka").rows;
    expect(row.verdict).toBe("lost");
    expect(row.reason).toContain("konumu ölçülmüş yapı yok");
  });
});

describe("labelIdentityAudit — CSV/füzyon etiketi", () => {
  it("tespit listesi arşivde yoksa 'aynı tespit' ya da 'kayıp' DEMEZ", () => {
    const surface = surfaceWith({ chambers: [chamber(0.25, 0.5)], labels: [detectionLabel()] });
    const [row] = auditCase(surface, "vaka").rows;
    expect(row.verdict).toBe("unmeasured");
    expect(AUDIT_VERDICTS.unmeasured).toBe("ölçülemedi");
    expect(row.reason).toContain("tespit listesi arşivde saklanmıyor");
    expect(row.source).toBe("csv");
    // Kayıt turu (yaz → oku → eşle) ölçülebilir ve geçer.
    expect(row.roundTrip).toBe(true);
  });

  it("bozuk kaydı atar gibi yapmaz: ayrı sayar ve eksik alanı yazar", () => {
    const surface = surfaceWith({
      labels: [detectionLabel({ frame: null, nx: null, ny: null })],
    });
    const [row] = auditCase(surface, "vaka").rows;
    expect(row.verdict).toBe("broken");
    expect(row.reason).toContain("ölçüm çerçevesi");
    expect(row.reason).toContain("normalize çapa");
  });

  it("eksik alan teşhisi kaynak/parmak izi/merkez ayrımını yazar", () => {
    const missing = missingLabelFields(
      { focusId: "fusion:tunnel:2", kind: "tunnel", status: "rejected", source: "fusion", frame: null },
      null,
    );
    expect(missing).toContain("girdi parmak izi");
    expect(missing).toContain("ölçülen merkez");
    expect(missing).toContain("ölçüm çerçevesi");
    expect(missing).not.toContain("tür");
  });
});

describe("labelIdentityAudit — eşleme payının ayırt ediciliği", () => {
  it("aynı tür çiftlerin uzaklığını ve pay içi çakışmayı ölçer", () => {
    const surface = surfaceWith({
      chambers: [chamber(0.10, 0.10), chamber(0.11, 0.10), chamber(0.90, 0.90)],
      tunnels: [{ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.2 }],
      metals: [{ cx: 0.5, cy: 0.5 }],
    });
    const { separation } = auditCase(surface, "vaka");
    expect(separation.pairCount).toBe(3); // 3 oda çifti + tünel/metal tek
    expect(separation.withinTolerance).toBe(1);
    expect(separation.withinDouble).toBe(1);
    expect(separation.minPair).toBe(0.01);
  });

  it("konumu ölçülmemiş yapı çift sayılmaz", () => {
    const surface = surfaceWith({ chambers: [{ cx: null, cy: null }, chamber(0.2, 0.2)] });
    expect(detectionAnchors(surface, "chamber")).toHaveLength(1);
    expect(auditCase(surface, "v").separation.pairCount).toBe(0);
  });
});

describe("labelIdentityAudit — arşiv taraması ve hüküm", () => {
  it("vakaları okur, bozuk surface.json'u sayar, kökleri ayrı raporlar", () => {
    const root = tempDir();
    mkdirSync(join(root, "a"));
    mkdirSync(join(root, "b"));
    writeFileSync(
      join(root, "a", "surface.json"),
      JSON.stringify(surfaceWith({
        chambers: [chamber(0.5, 0.5)],
        labels: [{ focusId: "chamber-0", kind: "chamber", status: "confirmed", nx: 0.5, ny: 0.5 }],
      })),
    );
    writeFileSync(join(root, "b", "surface.json"), "{ bozuk");
    const { cases, perRoot, rows } = auditArchive({ roots: [root, join(root, "yok")] });
    expect(cases).toBe(1);
    expect(rows).toHaveLength(1);
    expect(perRoot[0]).toMatchObject({ cases: 2, broken: ["b"] });
    expect(perRoot[1].cases).toBe(0);
  });

  it("etiket yokken 'ölçülemedi' der, hüküm uydurmaz", () => {
    const verdict = auditVerdict({ rows: [], separation: [], cases: 3 });
    expect(verdict.claim.status).toBe("unmeasured");
    expect(verdict.claim.text).toContain("yok (0)");
    expect(verdict.detectionLabels).toBe(0);
    expect(verdict.counts.matched).toBe(0);
  });

  it("CSV/füzyon etiketi varken tespit listesi yoksa sayıyı ve sebebi söyler", () => {
    const { rows, separation } = auditCase(
      surfaceWith({ labels: [detectionLabel()] }),
      "vaka",
    );
    const verdict = auditVerdict({ rows, separation, cases: 1 });
    expect(verdict.claim.status).toBe("unmeasured");
    expect(verdict.claim.text).toContain("1 etiket var");
    expect(verdict.claim.text).toContain("saklamıyor");
    expect(verdict.detectionMeasured).toBe(0);
    expect(verdict.roundTrip).toEqual({ ok: 1, fail: 0 });
  });

  it("gerçekten eşleşen tespit etiketi varsa 'ölçüldü' hükmü verir", () => {
    const verdict = auditVerdict({
      rows: [
        { verdict: "matched", source: "fusion" },
        { verdict: "lost", source: "csv" },
      ],
      separation: [],
      cases: 1,
    });
    expect(verdict.claim.status).toBe("measured");
    expect(verdict.detectionMeasured).toBe(2);
    expect(verdict.claim.text).toContain("2/2");
  });

  it("rapor ölçülemeyeni 'ÖLÇÜLEMEDİ' diye yazar ve gerekçeyi taşır", () => {
    const { rows, separation } = auditCase(
      surfaceWith({
        chambers: [chamber(0.5, 0.5)],
        labels: [{ focusId: "chamber-0", kind: "chamber", status: "confirmed", nx: 0.5, ny: 0.5 }],
      }),
      "vaka",
    );
    const md = reportMarkdown({
      verdict: auditVerdict({ rows, separation, cases: 1 }),
      perRoot: [{ root: "/arsiv", cases: 1, broken: [] }],
      rows,
      roots: ["/arsiv"],
      generatedAt: "23 Ekim 2026",
    });
    expect(md).toContain("ÖLÇÜLEMEDİ");
    expect(md).toContain("tespit listesi arşivde saklanmıyor");
    expect(md).toContain("aynı tespit");
    expect(md).toContain("/arsiv");
    expect(md).toContain("23 Ekim 2026");
  });

  it("veri yokken rapor 'etiket yok' der, tablo uydurmaz", () => {
    const md = reportMarkdown({ verdict: auditVerdict({ cases: 1 }), roots: ["/arsiv"] });
    expect(md).toContain("Arşivde etiket yok");
    expect(md).not.toContain("| Vaka |");
  });

  it("rapor damgası VERİDEN gelir: iki koşum aynı damgayı üretir", () => {
    const rows = [{ at: "2026-10-29T14:35:43" }, { at: "" }];
    const first = reportStamp({ rows, newestCaseAt: null });
    const second = reportStamp({ rows, newestCaseAt: null });
    expect(second).toBe(first);
    expect(first.startsWith("2026-10-2")).toBe(true);
  });

  it("etiket anı yoksa en yeni vaka dosyası damgayı verir, veri yoksa damga yok", () => {
    const mtime = Date.parse("2026-11-01T10:00:00Z");
    expect(reportStamp({ rows: [], newestCaseAt: mtime })).toBe(new Date(mtime).toISOString());
    expect(reportStamp({ rows: [], newestCaseAt: null })).toBe(null);
  });

  it("arşiv taraması en yeni vaka yazma anını döndürür", () => {
    const root = tempDir();
    mkdirSync(join(root, "a"));
    writeFileSync(join(root, "a", "surface.json"), JSON.stringify(surfaceWith()));
    const { newestCaseAt } = auditArchive({ roots: [root] });
    expect(Number.isFinite(newestCaseAt)).toBe(true);
  });

  it("varsayılan kökler APPDATA'dan gelir", () => {
    const roots = defaultRoots({ APPDATA: "C:\\Roaming" });
    expect(roots[0]).toContain("Votex");
    expect(roots[1]).toContain("VotexArtemis");
  });
});
