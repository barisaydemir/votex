import { describe, it, expect } from "vitest";
import {
  alignTuneValue,
  stepTuneValues,
  countsFromReport,
  countsText,
  deltaText,
  formatTuneNote,
  detectionKey,
  markNewDetections,
  detectionInSlice,
  newMarksFromReport,
  firstNewSlice,
} from "../csvQuickTune.js";
import { detectionBox, STRUCT_FIELD } from "../../viewer/csvAnalysis.js";

/* ── Ortak yardımcılar (rapor/dilim iskeleti) ─────────── */

const tunnel = (x) => ({ x0: x, y0: 0, x1: x + 10, y1: 0, widthM: 2 });
const chamber = (cx, cy = 0) => ({ cx, cy, widthM: 4, lengthM: 4 });
const report = (slices) => ({ slices, totals: {} });
const slice = (s, over = {}) => ({ slice: s, count: 10, yMin: 0, yMax: 1, chambers: [], tunnels: [], metals: [], ...over });

describe("alignTuneValue — slider ızgarası ve sınırlar", () => {
  it("adım ızgarasına hizalar, kayan nokta artığı bırakmaz", () => {
    expect(alignTuneValue("csv-threshold", 1.27)).toBe(1.25);
    expect(alignTuneValue("csv-threshold", 0.6000000000000001)).toBe(0.6);
  });

  it("sınır dışını kenetler", () => {
    expect(alignTuneValue("csv-threshold", 9)).toBe(2);
    expect(alignTuneValue("csv-min-strength", 0)).toBe(0.05);
  });

  it("bilinmeyen parametre ve geçersiz değerde null döner", () => {
    expect(alignTuneValue("olmayan-param", 1)).toBeNull();
    expect(alignTuneValue("csv-threshold", NaN)).toBeNull();
  });
});

describe("stepTuneValues — gevşet / sık", () => {
  it("gevşetme eşiği ve min gücü bir adım düşürür", () => {
    const r = stepTuneValues({ threshold: 1.3, minStrength: 0.6 }, -1);
    expect(r.changed).toBe(true);
    expect(r.next.threshold).toBeCloseTo(1.25, 6);
    expect(r.next.minStrength).toBeCloseTo(0.55, 6);
  });

  it("sıkma bir adım yükseltir", () => {
    const r = stepTuneValues({ threshold: 0.6, minStrength: 0.35 }, 1);
    expect(r.changed).toBe(true);
    expect(r.next.threshold).toBeCloseTo(0.65, 6);
    expect(r.next.minStrength).toBeCloseTo(0.4, 6);
  });

  it("alt sınırda gevşetme değişmez, sınırı bildirir", () => {
    const r = stepTuneValues({ threshold: 0.3, minStrength: 0.05 }, -1);
    expect(r.changed).toBe(false);
    expect(r.atBound).toBe(true);
    expect(r.next).toEqual({ threshold: 0.3, minStrength: 0.05 });
  });

  it("üst sınırda sıkma değişmez", () => {
    const r = stepTuneValues({ threshold: 2.0, minStrength: 1.0 }, 1);
    expect(r.changed).toBe(false);
    expect(r.atBound).toBe(true);
  });

  it("bir parametre kenardayken diğeri yine ilerler", () => {
    const r = stepTuneValues({ threshold: 0.3, minStrength: 0.6 }, -1);
    expect(r.changed).toBe(true);
    expect(r.next.threshold).toBeCloseTo(0.3, 6);
    expect(r.next.minStrength).toBeCloseTo(0.55, 6);
  });

  it("değerler slider sınırları içinde kalır", () => {
    let v = { threshold: 0.6, minStrength: 0.35 };
    for (let i = 0; i < 40; i++) v = stepTuneValues(v, -1).next;
    expect(v.threshold).toBe(0.3);
    expect(v.minStrength).toBe(0.05);
    for (let i = 0; i < 60; i++) v = stepTuneValues(v, 1).next;
    expect(v.threshold).toBe(2);
    expect(v.minStrength).toBe(1);
  });
});

describe("countsFromReport — rapordan sayı okuma", () => {
  it("rapor toplamlarını tür bazında verir", () => {
    expect(countsFromReport({ totals: { chambers: 2, tunnels: 1, metals: 3 } }))
      .toEqual({ chamber: 2, tunnel: 1, metal: 3 });
  });

  it("rapor yoksa null döner — sayı uydurulmaz", () => {
    expect(countsFromReport(null)).toBeNull();
    expect(countsFromReport({ slices: [] })).toBeNull();
    expect(countsFromReport(undefined)).toBeNull();
  });
});

describe("countsText / deltaText", () => {
  it("türleri Türkçe adlarıyla yazar, sıfırı da gösterir", () => {
    expect(countsText({ chamber: 3, tunnel: 0, metal: 1 })).toBe("3 oda · 0 tünel · 1 metal");
  });

  it("sayı okunamazsa bunu söyler", () => {
    expect(countsText(null)).toContain("okunamadı");
  });

  it("farkı işaretle yazar", () => {
    const d = deltaText(
      { chamber: 1, tunnel: 3, metal: 0 },
      { chamber: 2, tunnel: 1, metal: 0 }
    );
    expect(d).toBe(" (+1 oda, −2 tünel)");
  });

  it("değişim yoksa söyler, veri yoksa satır eklemez", () => {
    expect(deltaText({ chamber: 1, tunnel: 2, metal: 0 }, { chamber: 1, tunnel: 2, metal: 0 })).toBe(" (değişmedi)");
    expect(deltaText(null, { chamber: 1, tunnel: 0, metal: 0 })).toBe("");
    expect(deltaText({ chamber: 1, tunnel: 0, metal: 0 }, null)).toBe("");
  });
});

describe("formatTuneNote — tek satır deneme raporu", () => {
  it("gevşetme satırında değer değişimini ve yeni yapıları yazar", () => {
    const t = formatTuneNote({
      direction: -1,
      from: { threshold: 1.3, minStrength: 0.6 },
      to: { threshold: 1.25, minStrength: 0.55 },
      before: { chamber: 2, tunnel: 1, metal: 0 },
      after: { chamber: 3, tunnel: 1, metal: 0 },
    });
    expect(t).toContain("Gevşetildi");
    expect(t).toContain("eşik 1.30→1.25");
    expect(t).toContain("min güç 0.60→0.55");
    expect(t).toContain("dilimde 3 oda · 1 tünel · 0 metal");
    expect(t).toContain("(+1 oda)");
  });

  it("sıkma satırında 'Sıkıldı' der ve aynı sayıyı '(değişmedi)' ile bildirir", () => {
    const t = formatTuneNote({
      direction: 1,
      from: { threshold: 0.6, minStrength: 0.35 },
      to: { threshold: 0.65, minStrength: 0.4 },
      before: { chamber: 1, tunnel: 0, metal: 0 },
      after: { chamber: 1, tunnel: 0, metal: 0 },
    });
    expect(t).toContain("Sıkıldı");
    expect(t).toContain("(değişmedi)");
  });

  it("kenarda uygulanmamış denemeyi bildirir, yapı sayısı uydurmaz", () => {
    const loosen = formatTuneNote({ direction: -1, from: { threshold: 0.3, minStrength: 0.05 }, to: null });
    expect(loosen).toContain("gevşetilemez");
    expect(loosen).not.toContain("oda");

    const tighten = formatTuneNote({ direction: 1, from: { threshold: 2, minStrength: 1 }, to: null });
    expect(tighten).toContain("sıkılamaz");
  });

  it("işaretlenen yeni yapı sayısını yazar, sıfırda satırı şişirmez", () => {
    const base = {
      direction: -1,
      from: { threshold: 0.6, minStrength: 0.35 },
      to: { threshold: 0.55, minStrength: 0.3 },
      before: { chamber: 0, tunnel: 2, metal: 0 },
      after: { chamber: 1, tunnel: 4, metal: 0 },
    };
    const withNew = formatTuneNote({ ...base, newCount: 3 });
    expect(withNew).toContain("3 yeni yapı ⭐ işaretli");
    expect(formatTuneNote(base)).not.toContain("yeni yapı");
    expect(formatTuneNote({ ...base, newCount: 0 })).not.toContain("yeni yapı");
  });
});

describe("detectionInSlice — tekil türü çoğul rapor alanına bağlar", () => {
  const det = { cx: 1, cy: 2, widthM: 3, lengthM: 4 };
  const sl = { slice: 1, chambers: [det], tunnels: [], metals: [] };

  it("tekil türle dilimdeki tespiti bulur", () => {
    expect(detectionInSlice(sl, "chamber", 0)).toBe(det);
    expect(STRUCT_FIELD).toEqual({ chamber: "chambers", tunnel: "tunnels", metal: "metals" });
  });

  it("çoğul alan adıyla arama yapmaz (regresyon: s[kind] undefined)", () => {
    expect(detectionInSlice(sl, "chambers", 0)).toBeUndefined();
    expect(detectionInSlice(sl, "chamber", 5)).toBeUndefined();
  });

  it("bilinmeyen tür ve boş dilimde undefined döner", () => {
    expect(detectionInSlice(sl, "olmayan", 0)).toBeUndefined();
    expect(detectionInSlice(undefined, "chamber", 0)).toBeUndefined();
  });
});

describe("firstNewSlice — 3B'yi hangi dilime getireceğiz", () => {
  it("işaretlerdeki en küçük dilimi verir", () => {
    expect(firstNewSlice(new Set([detectionKey("chamber", 8, 0), detectionKey("chamber", 1, 0), detectionKey("tunnel", 12, 2)]))).toBe(1);
  });

  it("işaret yoksa/geçersizse 0 döner (dilim değiştirilmez)", () => {
    expect(firstNewSlice(new Set())).toBe(0);
    expect(firstNewSlice(null)).toBe(0);
    expect(firstNewSlice(new Set(["bozuk-anahtar"]))).toBe(0);
    expect(firstNewSlice(new Set([detectionKey("chamber", 0, 0)]))).toBe(0);
  });
});

describe("newMarksFromReport — işaretli tespitlerin sahne kutuları", () => {
  const rep = report([
    slice(1, { chambers: [chamber(0)], tunnels: [tunnel(-50)] }),
    slice(2, { chambers: [chamber(40)] }),
  ]);

  it("işaretli anahtarların kutularını dilim sırasıyla verir", () => {
    const marks = newMarksFromReport(rep, new Set([detectionKey("chamber", 2, 0), detectionKey("tunnel", 1, 0)]));
    expect(marks).toEqual([
      { kind: "tunnel", x0: -50, x1: -40, z0: -1, z1: 1 },
      { kind: "chamber", x0: 38, x1: 42, z0: -2, z1: 2 },
    ]);
  });

  it("işaret yoksa boş liste döner (uydurma kutu yok)", () => {
    expect(newMarksFromReport(rep, new Set())).toEqual([]);
    expect(newMarksFromReport(null, new Set([detectionKey("chamber", 1, 0)]))).toEqual([]);
    expect(newMarksFromReport(rep, null)).toEqual([]);
  });

  it("ölçüsüz işaret kutulanmaz — 3B'de damgalanmaz", () => {
    const noDims = report([slice(1, { chambers: [{ widthM: 4 }] })]);
    expect(newMarksFromReport(noDims, new Set([detectionKey("chamber", 1, 0)]))).toEqual([]);
  });
});


/* ── Yeni bulunan tespit işaretleme ────────────────────── */

describe("markNewDetections — yalnız gerçekten yeni olanlar", () => {
  it("önceki raporda karşılığı olmayan tespiti işaretler", () => {
    const before = report([slice(1, { tunnels: [tunnel(0)] })]);
    const after = report([slice(1, { tunnels: [tunnel(0), tunnel(100)] })]);
    const keys = markNewDetections(before, after);
    expect(keys.has(detectionKey("tunnel", 1, 1))).toBe(true);
    expect(keys.has(detectionKey("tunnel", 1, 0))).toBe(false);
    expect(keys.size).toBe(1);
  });

  it("eşik düşünce uzayan aynı tüneli 'yeni' saymaz", () => {
    const before = report([slice(1, { tunnels: [{ x0: 0, y0: 0, x1: 10, y1: 0, widthM: 2 }] })]);
    const after = report([slice(1, { tunnels: [{ x0: -10, y0: 0, x1: 20, y1: 0, widthM: 2 }] })]);
    expect(markNewDetections(before, after).size).toBe(0);
  });

  it("ızgara hücresi kadar kaymayı yeni saymaz, hücreden uzak boşluğu yeni sayar", () => {
    const before = report([slice(1, { chambers: [chamber(0)] })]);
    const near = report([slice(1, { chambers: [chamber(6)] })]);
    const far = report([slice(1, { chambers: [chamber(60)] })]);
    expect(markNewDetections(before, near, { cellSize: 5 }).size).toBe(0);
    expect(markNewDetections(before, near).size).toBe(1); // pay yoksa kayma 'yeni' görünür
    expect(markNewDetections(before, far, { cellSize: 5 }).size).toBe(1);
  });

  it("farklı türle örtüşme eşleşme sayılmaz", () => {
    const before = report([slice(1, { chambers: [chamber(0)] })]);
    const after = report([slice(1, { chambers: [chamber(0)], tunnels: [tunnel(-5)] })]);
    const keys = markNewDetections(before, after);
    expect(keys.has(detectionKey("tunnel", 1, 0))).toBe(true);
    expect(keys.size).toBe(1);
  });

  it("başka dilimdeki eşleşme sayılmaz — dilim içi karşılaştırma", () => {
    const before = report([slice(1, { tunnels: [tunnel(0)] }), slice(2, {})]);
    const after = report([slice(1, { tunnels: [tunnel(0)] }), slice(2, { tunnels: [tunnel(0)] })]);
    expect(markNewDetections(before, after).has(detectionKey("tunnel", 2, 0))).toBe(true);
  });

  it("ölçüsüz tespiti işaretlemez — kanıt yoksa etiket yok", () => {
    const before = report([slice(1, { chambers: [chamber(0)] })]);
    const after = report([slice(1, { chambers: [chamber(0), { widthM: 4 }] })]);
    expect(markNewDetections(before, after).size).toBe(0);
  });

  it("rapor yoksa boş küme döner, her şeyi 'yeni' demez", () => {
    const after = report([slice(1, { tunnels: [tunnel(0)] })]);
    expect(markNewDetections(null, after).size).toBe(0);
    expect(markNewDetections(after, null).size).toBe(0);
    expect(markNewDetections(undefined, undefined).size).toBe(0);
  });

  it("tür kısıtı verilebilir (yalnız oda ve tünel)", () => {
    const before = report([slice(1, {})]);
    const after = report([slice(1, { chambers: [chamber(0)], metals: [chamber(50)] })]);
    const onlyVoid = markNewDetections(before, after, { kinds: ["chamber", "tunnel"] });
    expect(onlyVoid.has(detectionKey("chamber", 1, 0))).toBe(true);
    expect(onlyVoid.has(detectionKey("metal", 1, 0))).toBe(false);
    expect(markNewDetections(before, after).has(detectionKey("metal", 1, 0))).toBe(true);
  });
});
