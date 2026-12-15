/**
 * metalInVoid.test.js — metal öbeği + "… içi metal" etiketi.
 *
 * Ölçülen iddialar:
 *  - Birleştirme yalnız komşu (≤ 1 hücre) aynı kutuplu metallerde olur; hücre
 *    adımı okunamıyorsa birleştirme YAPILMAZ (cm uydurulmaz).
 *  - Etiket, metalin merkezi ÖLÇÜLEN boşluk ayak izinin içindeyse yazılır;
 *    sınıf gövdenin kendi biçiminden gelir (tünel · oda · mezar · sandık).
 *  - İki taraf da derinlik taşıyorsa toleransı aşan metal "içinde" sayılmaz.
 *  - Sınıf süzgeci yalnız açık `false` ile kapanır (bozuk kayıt davranışı
 *    değiştirmez).
 */
import { describe, expect, it } from "vitest";
import {
  MERGE_CLASSES,
  METAL_VOID_NONE,
  annotateMetalBodies,
  metalVoidStatusText,
  nearestMetalVoidGapM,
  annotateMetalsInVoids,
  bodyClassOf,
  countMetalsInFootprint,
  insideBodyFootprint,
  metalVoidStatusKind,
  mergeMetalDetections,
  metalContainerLabel,
  metalGroupText,
  normaliseMergeClasses,
} from "../metalInVoid.js";

const FRAME = { widthM: 10, lengthM: 10 };

const metal = (x, z, extra = {}) => ({
  type: "metal",
  x,
  z,
  widthM: 0.6,
  lengthM: 0.6,
  depthKnown: true,
  depth: 1.5,
  ...extra,
});

const body = (extra = {}) => ({
  id: "b0",
  type: "void",
  merged: true,
  shape: "tombRoom",
  x0: -2,
  x1: 2,
  z0: -2,
  z1: 2,
  widthM: 4,
  lengthM: 4,
  depthKnown: true,
  depth: 1.4,
  ...extra,
});

describe("metalContainerLabel", () => {
  it("biçim → tek sözlük (bilinmeyen biçim genel etiketi alır)", () => {
    expect(metalContainerLabel("tunnel")).toBe("TÜNEL İÇİ METAL");
    expect(metalContainerLabel("tombRoom")).toBe("ODA İÇİ METAL");
    expect(metalContainerLabel("grave")).toBe("MEZAR İÇİ METAL");
    expect(metalContainerLabel("chest")).toBe("SANDIK İÇİ METAL");
    expect(metalContainerLabel("unknown")).toBe("BOŞLUK İÇİ METAL");
    expect(metalContainerLabel("saçma")).toBe("BOŞLUK İÇİ METAL");
  });
});

describe("mergeMetalDetections", () => {
  it("komşu üç metal tek öbek olur; tek kalan metal birleşmez", () => {
    const detections = [
      metal(-1, 0),
      metal(0, 0),
      metal(1, 0),
      metal(4, 4),
    ];
    // Hücre 1 m: komşu kutular arası 0,4 m boşluk ≤ 1 hücre → birleşir.
    const result = mergeMetalDetections(detections, { frame: FRAME, gridRes: 10 });
    expect(result.bodies).toHaveLength(1);
    expect(result.bodies[0].memberCount).toBe(3);
    expect(result.bodies[0].members).toEqual([0, 1, 2]);
    expect(result.grouped.has(3)).toBe(false);
    expect(result.note).toContain("birleşik metal: 1 öbek");
  });

  it("farklı kutup ve uzak metal aynı öbeğe girmez", () => {
    const detections = [
      metal(0, 0, { sign: 1 }),
      metal(0.5, 0, { sign: -1 }),
      metal(6, 6, { sign: 1 }),
    ];
    expect(mergeMetalDetections(detections, { frame: FRAME, gridRes: 100 }).bodies).toHaveLength(0);
  });

  it("derinlik toleransı aşılırsa metal birleşmez", () => {
    const detections = [
      metal(0, 0, { depth: 1 }),
      metal(0.5, 0, { depth: 5 }),
    ];
    expect(mergeMetalDetections(detections, { frame: FRAME, gridRes: 100 }).bodies).toHaveLength(0);
  });

  it("hücre adımı okunamazsa birleştirme yapılmaz (uydurma komşuluk yok)", () => {
    const result = mergeMetalDetections([metal(0, 0), metal(0.2, 0)], { frame: null, gridRes: 0 });
    expect(result.bodies).toHaveLength(0);
    expect(result.note).toContain("hücre adımı ölçülmedi");
  });
});

describe("insideBodyFootprint", () => {
  it("merkez kutunun içindeyse ve derinlik uyumluysa içinde sayılır", () => {
    const hit = insideBodyFootprint(metal(0, 0), body());
    expect(hit.inside).toBe(true);
    expect(hit.depthCompared).toBe(true);
    expect(hit.depthConflict).toBe(false);
  });

  it("kutu dışındaki metal içinde sayılmaz", () => {
    expect(insideBodyFootprint(metal(3, 0), body()).inside).toBe(false);
  });

  it("derinlik farkı toleransı aşarsa içinde SAYILMAZ", () => {
    const hit = insideBodyFootprint(metal(0, 0, { depth: 4 }), body({ depth: 1 }));
    expect(hit.inside).toBe(false);
    expect(hit.depthConflict).toBe(true);
  });

  it("derinlik okunamıyorsa çelişki uydurulmaz, gerekçe `depthCompared=false`", () => {
    const hit = insideBodyFootprint(
      metal(0, 0, { depthKnown: false }),
      body({ depthKnown: false }),
    );
    expect(hit.inside).toBe(true);
    expect(hit.depthCompared).toBe(false);
  });
});

describe("annotateMetalsInVoids", () => {
  it("boşluk ayak izindeki metale sınıf etiketi yazar; dışarıdaki metale yazmaz", () => {
    const detections = [metal(0, 0), metal(5, 5), { type: "void", x: 0, z: 0 }];
    const result = annotateMetalsInVoids(detections, [body({ shape: "tunnel" })]);
    expect(result.inside).toBe(1);
    expect(result.detections[0].containerLabel).toBe("TÜNEL İÇİ METAL");
    expect(result.detections[1].containerLabel).toBe(null);
    // Boşluk tespitinin kendisi etiket almaz.
    expect(result.detections[2].containerLabel).toBeUndefined();
    expect(result.note).toContain("1 metal boşluk ayak izinin içinde");
    expect(result.byShape).toEqual({ tunnel: 1 });
  });

  it("iki yuva içeriyorsa EN KÜÇÜK ayak izi seçilir", () => {
    const big = body({ id: "big", shape: "tombRoom", x0: -5, x1: 5, z0: -5, z1: 5 });
    const small = body({ id: "small", shape: "chest", x0: -0.8, x1: 0.8, z0: -0.8, z1: 0.8 });
    const result = annotateMetalsInVoids([metal(0, 0)], [big, small]);
    expect(result.detections[0].container).toBe("small");
    expect(result.detections[0].containerLabel).toBe("SANDIK İÇİ METAL");
  });

  it("yuva yoksa etiket ve not yazılmaz", () => {
    const result = annotateMetalsInVoids([metal(0, 0)], []);
    expect(result.inside).toBe(0);
    expect(result.detections[0].containerLabel).toBe(null);
    expect(result.note).toBe("");
  });
});

describe("metal öbeği etiketi", () => {
  it("öbek satırı üye sayısını ve ölçüyü yazar", () => {
    const text = metalGroupText({ widthM: 1.2, lengthM: 0.8, memberCount: 3, depthKnown: true, depth: 1.4 });
    expect(text).toBe("BİRLEŞİK METAL · 1.2 × 0.8 m · 3 tespit · 1.4 m derinlik");
  });

  it("öbek yuva içindeyse metal öbeği de etiket taşır", () => {
    const [group] = annotateMetalBodies(
      [{ id: "metal-0", type: "metal", merged: true, x: 0, z: 0, depthKnown: true, depth: 1.4 }],
      [body({ shape: "grave" })],
    );
    expect(group.containerLabel).toBe("MEZAR İÇİ METAL");
  });
});

describe("dürüst durum satırı (boşluk ayak izi yok)", () => {
  it("metal varken yuva yoksa sebep yazılır", () => {
    const text = metalVoidStatusText({ metals: 3, containers: 0, inside: 0 });
    expect(text).toBe(`3 metal · ${METAL_VOID_NONE}`);
    expect(text).toContain("boşluk ayak izi ölçülmedi");
  });

  it("yuva var ama hiçbiri metali içermiyorsa en yakın mesafe yazılır", () => {
    const text = metalVoidStatusText({ metals: 2, containers: 4, inside: 0, nearestGapM: 1.966 });
    expect(text).toContain("4 boşluk ayak izi var, hiçbiri metali içermiyor");
    expect(text).toContain("en yakın 2,0 m");
  });

  it("etiket varken ya da metal yokken satır boş kalır", () => {
    expect(metalVoidStatusText({ metals: 2, containers: 1, inside: 1 })).toBe("");
    expect(metalVoidStatusText({ metals: 0, containers: 0, inside: 0 })).toBe("");
  });

  it("kutu içinde ama derinlik uyuşmuyorsa gerekçe ayrı yazılır", () => {
    const text = metalVoidStatusText({ metals: 2, containers: 1, inside: 0, depthConflicts: 1, nearestGapM: 0 });
    expect(text).toContain("1 metal kutunun içinde ama derinlik uyuşmuyor");
    expect(text).toContain("en yakın 0,0 m");
  });

  it("durum sınıfı tek kuraldan gelir", () => {
    expect(metalVoidStatusKind({ metals: 2, containers: 1, inside: 1 })).toBe("labelled");
    expect(metalVoidStatusKind({ metals: 0, containers: 0, inside: 0 })).toBe("silent");
    expect(metalVoidStatusKind({ metals: 3, containers: 0, inside: 0 })).toBe("no-container");
    expect(metalVoidStatusKind({ metals: 3, containers: 2, inside: 0 })).toBe("not-inside");
  });

  it("kutu içi metal sayısı derinliği yok sayarak da ölçülür", () => {
    const yuva = body({ depthKnown: true, depth: 4 });
    expect(countMetalsInFootprint([metal(0, 0)], [yuva])).toBe(0);
    expect(countMetalsInFootprint([metal(0, 0)], [yuva], { ignoreDepth: true })).toBe(1);
    expect(countMetalsInFootprint([{ type: "void", x: 0, z: 0, widthM: 1, lengthM: 1 }], [yuva], { ignoreDepth: true })).toBe(0);
  });

  it("en yakın boşluk ölçülür; kutu yoksa null", () => {
    const near = nearestMetalVoidGapM([metal(0, 0)], [body({ x: 2.5, z: 0, widthM: 1, lengthM: 1 })]);
    expect(near).toBe(1.7);
    expect(nearestMetalVoidGapM([metal(0, 0)], [{ type: "void" }])).toBe(null);
  });
});

describe("birleştirme sınıfları", () => {
  it("varsayılan: boşluk sınıfları AÇIK, metal öbeği AÇIK; bozuk değer varsayılana döner", () => {
    expect(normaliseMergeClasses(null)).toEqual(MERGE_CLASSES);
    expect(MERGE_CLASSES.metal).toBe(true);
    // Bina ayak izi modu da VARSAYILAN KAPALI: operatörün davranışı habersiz
    // değişmez (açıkken tüm düşük yapılar tek gövdeye girer).
    expect(MERGE_CLASSES.building).toBe(false);
    expect(normaliseMergeClasses({ tunnel: false })).toEqual({
      void: true,
      tunnel: false,
      room: true,
      building: false,
      metal: true,
    });
    expect(normaliseMergeClasses({ tunnel: "hayır" }).tunnel).toBe(true);
    expect(normaliseMergeClasses({ metal: false }).metal).toBe(false);
    expect(normaliseMergeClasses({ building: true }).building).toBe(true);
  });

  it("metal komşuluk toleransı da aşağı yuvarlanmaz (0,484 hücre → 0,49)", () => {
    const a = metal(0, 0, { widthM: 2.42, lengthM: 2.42, depth: 3.9 });
    const b = metal(2.902, 0, { widthM: 2.42, lengthM: 2.42, depth: 3.9 });
    const out = mergeMetalDetections([a, b], {
      frame: { widthM: 12.1, lengthM: 12.1 },
      gridRes: 25,
      gapCells: 1,
    });
    expect(out.gapLimitM).toBeGreaterThanOrEqual(0.484);
    expect(out.bodies).toHaveLength(1);
    expect(out.note).toContain("birleşik metal");
  });

  it("gövde biçimi sınıfa eşlenir (tünel · oda · geri kalan boşluk)", () => {
    expect(bodyClassOf("tunnel")).toBe("tunnel");
    expect(bodyClassOf("tombRoom")).toBe("room");
    expect(bodyClassOf("building")).toBe("building");
    expect(bodyClassOf("grave")).toBe("void");
    expect(bodyClassOf("unknown")).toBe("void");
  });
});
