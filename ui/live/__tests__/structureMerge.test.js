/**
 * structureMerge.test.js — birleşik boşluk katmanı.
 *
 * Ölçülen sözleşmeler:
 *   - tekrar eden EN/BOY bandı (göreli tolerans),
 *   - birleşme YALNIZ üç şart birlikte: aynı bant + komşuluk + derinlik uyumu,
 *   - biçim TEKRAR EDEN BİRİMİN ölçüsünden (union değil) ve YALNIZ birleşme
 *     kanıtıyla; tek boşluğa tür verme yasağı durur,
 *   - çıkıntı/giriş iddiası ölçülmüş simetri ekseni + yeterli halka ister,
 *   - ölçülemezse iddia YOK (uydurma metin yok).
 */

import { describe, expect, it } from "vitest";
import {
  BUILDING_BODY_LABEL,
  MERGED_BODY_LABEL,
  boxGapM,
  mergeNoteText,
  mergeVoids,
  mergedBodyText,
  recurringSizeBands,
  sameSizeBand,
  sizeSides,
  symmetricProtrusions,
} from "../structureMerge.js";
import { classifyObjectShape } from "../../hybrid/objectShape.js";

const FRAME = { widthM: 10, lengthM: 10 };
const GRID = 40; // hücre adımı (10+10)/2/40 = 0,25 m

/** Boşluk tespiti (ölçüleri `structureTiers`ün yazdığı alanlarla aynı). */
function voidAt(x, z, {
  widthM = 2, lengthM = 1, depth = 2, depthKnown = true, area = 12,
  symmetry = 0.95, symmetryAxes = { x: 0.95, y: 0.6 }, reliable = true, type = "void",
  evidence = null,
} = {}) {
  return {
    type, sign: type === "void" ? -1 : 1, x, z, y: -2,
    widthM, lengthM, depth, depthKnown, area, evidence,
    symmetry, symmetryAxes, symmetryReliable: reliable,
    confidence: null, valueMeasured: false,
  };
}

/** Çerçeve metre koordinatı → hücre (normalize x/y + gx/gy). */
function cellAt(mx, mz, magnetic) {
  const x = 0.5 + mx / FRAME.widthM;
  const y = 0.5 + mz / FRAME.lengthM;
  return { x, y, gx: Math.round(x * (GRID - 1)), gy: Math.round(y * (GRID - 1)), magnetic };
}

/** Yüksek hücreleri ölçülebilir z-skoruna taşıyan nötr zemin (gövde dışında). */
const background = () => Array.from({ length: 20 }, (_, i) => cellAt(-4 + i * 0.4, 4, 0));

describe("structureMerge — tekrar eden ölçü", () => {
  it("aynı EN/BOY'daki boşluklar tek bantta toplanır, farklı ölçü ayrı kalır", () => {
    const bands = recurringSizeBands([
      voidAt(0, 0),
      voidAt(2, 0),
      voidAt(0, 4, { widthM: 3.4, lengthM: 2.2 }),
    ]);
    expect(bands).toHaveLength(1);
    expect(bands[0].count).toBe(2);
    expect(bands[0].indices).toEqual([0, 1]);
    expect(bands[0].longM).toBeCloseTo(2, 5);
    expect(bands[0].shortM).toBeCloseTo(1, 5);
  });

  it("bant toleransı uzun kenara GÖRELİDİR (mutlak cm yazılmaz)", () => {
    expect(sameSizeBand({ widthM: 2.1, lengthM: 0.7 }, { widthM: 2.2, lengthM: 0.72 })).toBe(true);
    // 2,1 ↔ 2,9: fark 0,8 m, sınır 2,9 × 0,25 = 0,725 m → ayrı bant.
    expect(sameSizeBand({ widthM: 2.1, lengthM: 0.7 }, { widthM: 2.9, lengthM: 0.7 })).toBe(false);
    // Bant biçimi ({longM, shortM}) de okunur — ikinci bir eşleştirme yolu yok.
    expect(sameSizeBand({ longM: 2.1, shortM: 0.7 }, { widthM: 2.2, lengthM: 0.7 })).toBe(true);
  });

  it("ölçüsü okunamayan tespit bant üretmez", () => {
    expect(sizeSides(null, 1)).toBeNull();
    expect(recurringSizeBands([voidAt(0, 0, { widthM: null }), voidAt(1, 0, { widthM: null })])).toEqual([]);
  });
});

describe("structureMerge — birleştirme", () => {
  it("komşu iki boşluk tek gövdeye birleşir; ayak izi ÖLÇÜLEN birleşimdir", () => {
    const out = mergeVoids([voidAt(0, 0), voidAt(2, 0)], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
    const body = out.bodies[0];
    expect(body.merged).toBe(true);
    expect(body.memberCount).toBe(2);
    expect(body.members).toEqual([0, 1]);
    // x: −1..3 → 4,0 m · z: −0,5..0,5 → 1,0 m (toplam değil BİRLEŞİM).
    expect(body.widthM).toBeCloseTo(4, 5);
    expect(body.lengthM).toBeCloseTo(1, 5);
    expect(body.depthKnown).toBe(true);
    expect(body.depth).toBeCloseTo(2, 5);
    expect(body.area).toBe(24);
    expect(out.note).toContain("birleşik: 1 gövde · 2 tespit");
  });

  it("derinlikleri ayrışan iki boşluk birleşmez (ölçülemeyen eksen çelişki üretmez)", () => {
    const out = mergeVoids([voidAt(0, 0, { depth: 2 }), voidAt(2, 0, { depth: 3 })], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toEqual([]);
    expect(out.note).toContain("komşuluk/derinlik tutmadı");
    // Bir tarafın derinliği okunamıyorsa birleşme YAPILIR ama derinlik iddia edilmez.
    const blind = mergeVoids([voidAt(0, 0, { depth: 2 }), voidAt(2, 0, { depthKnown: false })], { frame: FRAME, gridRes: GRID });
    expect(blind.bodies).toHaveLength(1);
    expect(blind.bodies[0].depthKnown).toBe(false);
    expect(blind.bodies[0].depth).toBeNull();
  });

  it("değen/örtüşen farklı ölçüler ölçü bandı şartı olmadan tek gövdeye birleşir", () => {
    // Kutular değiyor (x: −1..1 ve −0.5..3.5); ölçüler ayrı bantlarda.
    const out = mergeVoids([
      voidAt(0, 0, { widthM: 2, lengthM: 1 }),
      voidAt(1.5, 0, { widthM: 4, lengthM: 2.5 }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
    const body = out.bodies[0];
    expect(body.memberCount).toBe(2);
    expect(body.mixedSize).toBe(true);
    expect(body.mergeEvidence.reason).toBe("adjacent");
    // Farklı ölçülerden tür uydurulmaz; birim ölçüsü de yazılmaz.
    expect(body.shape).toBe("unknown");
    expect(body.why).toContain("komşu/örtüşen");
    expect(out.note).toContain("komşu/örtüşen boşluklar");
    expect(mergedBodyText(body)).not.toContain("birim");
  });

  it("bir hücreye kadar aralıkta farklı ölçüler de birleşir (zayıf sinyal elenmez)", () => {
    // Kutu boşluğu: ikinci kutu x=2,25'te 4,0 m geniş → sol kenar 0,25 m;
    // ilk kutunun sağ kenarı 1,0 m → boşluk 0,25 m = tam bir hücre.
    const out = mergeVoids([
      voidAt(0, 0, { widthM: 2, lengthM: 1 }),
      voidAt(2.25, 0, { widthM: 4, lengthM: 2.5 }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].mixedSize).toBe(true);
    expect(out.bodies[0].memberCount).toBe(2);
  });

  it("arada bir hücreden fazla boşluk varsa birleşmez", () => {
    const out = mergeVoids([voidAt(0, 0), voidAt(5, 0)], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toEqual([]);
  });

  it("iki TÜNEL değen kutularda tek gövdeye birleşir", () => {
    const out = mergeVoids([
      voidAt(0, 0, { type: "tunnel" }),
      voidAt(2, 0, { type: "tunnel" }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].memberCount).toBe(2);
    expect(out.note).toContain("birleşik: 1 gövde · 2 tespit");
  });

  it("iki ODA (chamber) değen kutularda tek gövdeye birleşir", () => {
    const out = mergeVoids([
      voidAt(0, 0, { type: "chamber" }),
      voidAt(2, 0, { type: "chamber" }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].memberCount).toBe(2);
  });

  it("TÜNEL + BOŞLUK değen kutularda tek gövdeye birleşir", () => {
    const out = mergeVoids([
      voidAt(0, 0, { type: "tunnel" }),
      voidAt(2, 0, { type: "void" }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].members).toEqual([0, 1]);
  });

  it("ODA + BOŞLUK değen kutularda tek gövdeye birleşir", () => {
    const out = mergeVoids([
      voidAt(0, 0, { type: "chamber" }),
      voidAt(2, 0, { type: "void" }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toHaveLength(1);
  });

  it("metal tespitleri birleşmez (kanıtı genlik, biçim değil)", () => {
    const out = mergeVoids([
      voidAt(0, 0, { type: "metal" }),
      voidAt(2, 0, { type: "metal" }),
    ], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toEqual([]);
    expect(out.bands).toEqual([]);
    expect(out.note).toContain("birleşecek ikinci boşluk yok");
  });

  it("hücre adımı ölçülemezse birleştirme YAPILMAZ (cm uydurulmaz)", () => {
    const out = mergeVoids([voidAt(0, 0), voidAt(2, 0)]);
    expect(out.bodies).toEqual([]);
    expect(out.note).toContain("hücre adımı ölçülmedi");
    expect(out.gapLimitM).toBeNull();
  });

  it("tek boşlukta birleşik gövde doğmaz", () => {
    const out = mergeVoids([voidAt(0, 0)], { frame: FRAME, gridRes: GRID });
    expect(out.bodies).toEqual([]);
    expect(out.note).toContain("birleşecek ikinci boşluk yok");
  });

  it("kutu boşluğu değen kutularda sıfırdır", () => {
    const a = { x0: -1, x1: 1, z0: -0.5, z1: 0.5 };
    const b = { x0: 1, x1: 3, z0: -0.5, z1: 0.5 };
    expect(boxGapM(a, b)).toBe(0);
    expect(boxGapM(a, { x0: 2, x1: 4, z0: -0.5, z1: 0.5 })).toBeCloseTo(1, 5);
  });
});

describe("structureMerge — biçim tekrar eden BİRİMDEN", () => {
  it("tek boşluğa tür verme yasağı durur; birleşme kanıtı bandı devreye alır", () => {
    const alone = classifyObjectShape({ type: "void", widthM: 2, lengthM: 1 });
    expect(alone.shape).toBe("unknown");
    expect(alone.why).toContain("obje türü iddia edilmez");
    const merged = classifyObjectShape({
      type: "void", widthM: 2, lengthM: 1, evidence: { merged: true, recurrence: 2 },
    });
    expect(merged.shape).toBe("grave");
    expect(merged.why).toContain("birleşik boşluk: 2 tespit aynı EN/BOY bandında");
    // Kanıt yoksa `evidence` boş nesne bile bandı açmaz (tekrar şartı).
    expect(classifyObjectShape({ type: "void", widthM: 2, lengthM: 1, evidence: { merged: true } }).shape).toBe("unknown");
  });

  it("birleşik gövde biçimini BİRİM ölçüsünden okur (union ayak izi bandı kaydırmaz)", () => {
    const body = mergeVoids([voidAt(0, 0), voidAt(2, 0)], { frame: FRAME, gridRes: GRID }).bodies[0];
    // Union 4,0 × 1,0 m hiçbir banda girmez; birim 2,0 × 1,0 m mezar bandındadır.
    expect(body.unit.longM).toBeCloseTo(2, 5);
    expect(body.unit.shortM).toBeCloseTo(1, 5);
    expect(body.shape).toBe("grave");
    expect(body.shapeInBand).toBe(true);
    expect(body.why).toContain("aynı EN/BOY bandında");
  });

  it("satır metni ölçüyü ve birimi yazar", () => {
    const body = mergeVoids([voidAt(0, 0), voidAt(2, 0)], { frame: FRAME, gridRes: GRID }).bodies[0];
    const text = mergedBodyText(body);
    expect(text).toContain(MERGED_BODY_LABEL);
    expect(text).toContain("4,0 × 1,0 m");
    expect(text).toContain("2 tespit");
    expect(text).toContain("2,0 m derinlik");
    expect(text).toContain("birim 2,0 × 1,0 m");
    expect(text).toContain("mezar");
  });
});

describe("structureMerge — simetrik çıkıntı ve giriş adayı", () => {
  const bodyOf = () => mergeVoids([voidAt(0, 0), voidAt(2, 0)], { frame: FRAME, gridRes: GRID }).bodies[0];

  it("birleşik gövde değilse çıkıntı ölçülmez", () => {
    const out = symmetricProtrusions({ merged: false }, { cells: [cellAt(0, 0, 100)], frame: FRAME, gridRes: GRID });
    expect(out.measured).toBe(false);
    expect(out.why).toContain("birleşik gövde değil");
  });

  it("simetri ekseni ölçülmemişse aynalı eşleşme iddia edilmez", () => {
    const body = { ...bodyOf(), symmetryAxes: null };
    const out = symmetricProtrusions(body, { cells: [...background(), cellAt(0, 0.4, 100)], frame: FRAME, gridRes: GRID });
    expect(out.measured).toBe(false);
    expect(out.why).toContain("simetri ekseni ölçülmedi");
  });

  it("aynalı yüksek çiftler 'simetrik çıkıntı' olur; halka eksikse giriş iddia edilmez", () => {
    const cells = [...background(), cellAt(0, 0.6, 100), cellAt(0, -0.6, 100), cellAt(2, 0.6, 100), cellAt(2, -0.6, 100)];
    const out = symmetricProtrusions(bodyOf(), { cells, frame: FRAME, gridRes: GRID });
    expect(out.measured).toBe(true);
    expect(out.axis).toBe("x");
    expect(out.pairs).toHaveLength(2);
    expect(out.coverage).toBeLessThan(0.5);
    expect(out.entrance).toBeNull();
    expect(out.why).toContain("halka eksik");
  });

  it("halka yeterince kapalıysa en büyük boşluk giriş adayıdır (ölçülen metre)", () => {
    // Gövde çevresinde 0/45/135/180/225/315° — 90° ve 270° (ayna çifti) yok:
    // hem iki simetrik çift kalır hem 60°'lik boş yay doğar.
    const cells = [
      ...background(),
      cellAt(2.9, 0, 100),
      cellAt(2.34, 0.34, 100),
      cellAt(-0.34, 0.34, 100),
      cellAt(-0.9, 0, 100),
      cellAt(-0.34, -0.34, 100),
      cellAt(2.34, -0.34, 100),
    ];
    const body = bodyOf();
    const out = symmetricProtrusions(body, { cells, frame: FRAME, gridRes: GRID });
    expect(out.measured).toBe(true);
    expect(out.pairs).toHaveLength(2);
    expect(out.coverage).toBeGreaterThanOrEqual(0.5);
    expect(out.entrance).not.toBeNull();
    // Çevre 2 × (4 + 1) = 10 m, 60° boş yay → 1,67 m.
    expect(out.entrance.gapM).toBeCloseTo(1.67, 1);
    expect(out.entrance.z).toBeGreaterThan(0);
    expect(out.entrance.x).toBeGreaterThanOrEqual(body.x0);
    expect(out.entrance.x).toBeLessThanOrEqual(body.x1);
    expect(out.why).toContain("giriş adayı");
  });

  it("çerçeve/ızgara yoksa çıkıntı ölçülmedi denir", () => {
    const out = symmetricProtrusions(bodyOf(), { cells: [cellAt(0, 0, 100)] });
    expect(out.measured).toBe(false);
    expect(out.why).toContain("çerçeve/ızgara okunamadı");
  });
});

describe("structureMerge — panel hücre adımı (0.4.843 kök nedeni)", () => {
  // Panelin ölçtüğü çerçeve: 12,1 m / 25 → hücre adımı 0,484 m. 2 ondalığa
  // AŞAĞI yuvarlama "1 hücre" toleransını 0,48'e kırpıyordu ve tam bir
  // hücrelik boşluk (0,482 m) reddediliyordu → dört düğme de listeyi
  // değiştiremiyordu.
  const PANEL_FRAME = { widthM: 12.1, lengthM: 12.1 };
  const PANEL_GRID = 25;

  it("bir hücrelik boşluk toleransı aşağı yuvarlanmaz ve gövde doğar", () => {
    const a = voidAt(0, 0, { widthM: 2.42, lengthM: 2.42, depth: 3.9 });
    const b = voidAt(2.902, 0, { widthM: 2.42, lengthM: 2.42, depth: 3.9 });
    const out = mergeVoids([a, b], { frame: PANEL_FRAME, gridRes: PANEL_GRID });
    expect(out.gapLimitM).toBeGreaterThanOrEqual(0.484);
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].members).toHaveLength(2);
  });

  it("birim bandı dışındaysa biçim ÖLÇÜLEN birleşik ayak izinden (tünel — YALNIZ kanıtlı üyeyle)", () => {
    const arms = [0, 1.6, 3.2].map((z) => voidAt(0, z, { widthM: 1.45, lengthM: 1.45, depth: 0.8 }));
    // Tünel biçimi kapıdan geçmiş üye ister: duvar çifti kanıtı olan üye.
    arms[0].evidence = { tunnelWalls: { ok: true } };
    const out = mergeVoids(arms, { frame: PANEL_FRAME, gridRes: PANEL_GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].shape).toBe("tunnel");
    expect(out.bodies[0].shapeInBand).toBe(true);
  });

  it("duvar kanıtı olmayan uzun birleşim tünel biçimi İDDİA ETMEZ", () => {
    const arms = [0, 1.6, 3.2].map((z) => voidAt(0, z, { widthM: 1.45, lengthM: 1.45, depth: 0.8 }));
    const out = mergeVoids(arms, { frame: PANEL_FRAME, gridRes: PANEL_GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].shape).not.toBe("tunnel");
  });

  it("birim bandı dışındaysa biçim ÖLÇÜLEN birleşik ayak izinden (oda)", () => {
    const corners = [[0, 0], [0, 2.9], [2.9, 0], [2.9, 2.9]]
      .map(([x, z]) => voidAt(x, z, { widthM: 2.42, lengthM: 2.42, depth: 3.9 }));
    const out = mergeVoids(corners, { frame: PANEL_FRAME, gridRes: PANEL_GRID });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].members).toHaveLength(4);
    expect(out.bodies[0].shape).toBe("tombRoom");
  });

  it("birim bandı OKUNABİLİYORSA biçim birimden gelir (union kuralı onu ezmez)", () => {
    const body = mergeVoids([voidAt(0, 0), voidAt(2, 0)], { frame: FRAME, gridRes: GRID }).bodies[0];
    // Union 4,0 × 1,0 m tünel bandındadır ama birim 2,0 × 1,0 m mezardır.
    expect(body.shape).toBe("grave");
  });
});

describe("structureMerge — bina ayak izi modu", () => {
  // Üç düşük yapı bir hücreden ÇOK uzak: komşuluk kuralı hiçbirini
  // birleştirmez. Bina modu operatör beyanıdır → tek gövde.
  const spread = () => [
    voidAt(-3, -3, { widthM: 2, lengthM: 1 }),
    voidAt(0, 0, { widthM: 1.4, lengthM: 1.4, type: "chamber" }),
    voidAt(3, 3, { widthM: 4, lengthM: 1.2, type: "tunnel" }),
  ];

  it("komşu olmayan tüm düşük yapılar tek BİNA gövdesinde toplanır, üyeler listelenir", () => {
    const merged = mergeVoids(spread(), { frame: FRAME, gridRes: GRID });
    expect(merged.bodies).toEqual([]);
    const out = mergeVoids(spread(), { frame: FRAME, gridRes: GRID, building: true });
    expect(out.bodies).toHaveLength(1);
    const body = out.bodies[0];
    expect(body.label).toBe(BUILDING_BODY_LABEL);
    expect(body.shape).toBe("building");
    expect(body.shapeLabel).toBe("bina");
    expect(body.members).toEqual([0, 1, 2]);
    expect(body.memberCount).toBe(3);
    // Ayak izi ÖLÇÜLEN birleşimdir; dış gövde tek kutu olarak çizilir.
    expect(body.widthM).toBeCloseTo(9, 5);   // −4,0 … 5,0
    expect(body.lengthM).toBeCloseTo(7.1, 5); // −3,5 … 3,6
    expect(body.why).toContain("bina ayak izi modu");
    expect(body.why).toContain("iç duvarlar üye");
    expect(out.note).toContain("bina ayak izi: 1 gövde · 3 üye");
    expect(mergedBodyText(body)).toContain("BİNA · 9,0 × 7,1 m · 3 tespit");
    expect(mergedBodyText(body)).not.toContain(MERGED_BODY_LABEL);
    expect(mergedBodyText(body)).not.toContain("birim");
  });

  it("metal bina gövdesine girmez (kanıtı genlik, biçim değil)", () => {
    const metal = voidAt(0, 0, { type: "metal", sign: 1 });
    const out = mergeVoids([...spread(), metal], { frame: FRAME, gridRes: GRID, building: true });
    expect(out.bodies).toHaveLength(1);
    expect(out.bodies[0].members).toEqual([0, 1, 2]);
    expect(out.bodies[0].memberCount).toBe(3);
  });

  it("tek düşük yapı bina gövdesi doğurmaz (kopya satır yok)", () => {
    const out = mergeVoids([voidAt(0, 0)], { frame: FRAME, gridRes: GRID, building: true });
    expect(out.bodies).toEqual([]);
    expect(out.note).toContain("bina ayak izi: birleşecek ikinci düşük yapı yok");
  });
});

describe("structureMerge — künye", () => {
  it("birleşme yoksa sebebi, varsa sayı ve giriş adayı yazılır", () => {
    expect(mergeNoteText({ bodies: [], note: "birleşik gövde yok — hücre adımı ölçülmedi" }))
      .toBe("birleşik gövde yok — hücre adımı ölçülmedi");
    const body = mergeVoids([voidAt(0, 0), voidAt(2, 0)], { frame: FRAME, gridRes: GRID }).bodies[0];
    expect(mergeNoteText({ bodies: [body] })).toContain("birleşik: 1 gövde · 2 tespit");
    expect(mergeNoteText({ bodies: [body] })).toContain("biçim: mezar");
  });
});
