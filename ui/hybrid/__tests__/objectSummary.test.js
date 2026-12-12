import { describe, it, expect } from "vitest";
import {
  objectRow,
  objectRows,
  objectSceneLabel,
  formatObjectSize,
  formatObjectDepth,
  formatDepthRange,
  formatObjectRow,
  formatObjectCounts,
  targetKindCounts,
  targetKindText,
  formatObjectSources,
  objectsHeadline,
  isIndependentRedAnomaly,
  INDEPENDENT_METAL_LABEL,
  objectCardTitle,
  objectCardFields,
  tierWhyText,
  depthSpanM,
  depthUnitNote,
  rowsFromElicStructures,
  rowsFromCsvStructures,
  hybridObjectRows,
  STRENGTH_RANK,
  MEASURED_STRENGTH_RANK,
} from "../objectSummary.js";

/**
 * 3B SAHNE ETİKETİ — CANLI 3D gövdelerinin üstünde okunan kısa ad.
 *
 * Operatör isteği (0.4.420): "bulunan yapılarda etiket olsun". Kilitlenen
 * iddialar: sözcükler `objectRow`/`tunnelSupport`/bağımsız kırmızı kurallarından
 * gelir (ikinci bir sözlük yok) ve derinlik YALNIZ ölçülmüşse yazılır.
 */
describe("objectSceneLabel", () => {
  it("birim İDDİASI kaynağa bağlı: adım ızgarasında \"birim\", metrede \"m\"", () => {
    // Konum metresi kanıtlanmamışsa aynı sayı metre gibi yazılmaz (ölçü aynı).
    const frame = objectSceneLabel({ type: "metal", depth: 6.1, depthKnown: true, depthUnit: "frame", widthM: 1, lengthM: 4 });
    expect(frame.text).toBe("METAL · 6.1 birim");
    const measured = objectSceneLabel({ type: "metal", depth: 6.1, depthKnown: true, widthM: 1, lengthM: 4 });
    expect(measured.text).toBe("METAL · 6.1 m");
  });

  it("tür + ÖLÇÜLEN derinlik yazar", () => {
    const label = objectSceneLabel({ type: "chamber", depth: 2.6, depthKnown: true, widthM: 2.4, lengthM: 2.0 });
    expect(label.ok).toBe(true);
    expect(label.label).toBe("ODA");
    expect(label.depthM).toBe(2.6);
    expect(label.text).toBe("ODA · 2.6 m");
  });

  it("derinlik ÖLÇÜLMEMİŞSE yazmaz (uydurma metre yok)", () => {
    // depthKnown yok: `depth` alanı 5 olsa bile satır derinliği iddia etmez.
    const label = objectSceneLabel({ type: "metal", depth: 5, widthM: 0.9, lengthM: 0.6 });
    expect(label.depthM).toBeNull();
    expect(label.text).toBe("METAL");
  });

  it("kanıtı yetmeyen tünel KORİDOR ADAYI yazar (TÜNEL değil)", () => {
    const label = objectSceneLabel({ type: "tunnel", widthM: 2, lengthM: 8, evidence: { wallSupport: 0 } });
    expect(label.text.startsWith("KORİDOR ADAYI")).toBe(true);
    expect(label.text).not.toContain("TÜNEL");
  });

  it("host'suz kırmızı kendi etiketini taşır; sıra/numara yazılmaz", () => {
    const label = objectSceneLabel({ type: "metal", independent: true, widthM: 1.2, lengthM: 0.9 });
    expect(label.label).toBe(INDEPENDENT_METAL_LABEL);
    expect(label.text).toBe(INDEPENDENT_METAL_LABEL);
  });
});

const det = (over = {}) => ({
  type: "chamber",
  widthM: 4.2,
  lengthM: 3.1,
  depth: 2.6,
  depthKnown: true,
  confidence: 0.78,
  zScore: 3.2,
  tier: "confirmed",
  ...over,
});

describe("objectSummary — operatör obje satırları", () => {
  it("derinlik birimi notu çerçeve birimini AÇIK yazar (frame sözcüğü görünmez)", () => {
    expect(depthUnitNote("frame")).toBe("tarama birimi (metre değil)");
    expect(depthUnitNote("m")).toBe("metre (m)");
    // Bilinmeyen/boş birim ölçülü kaynak varsayılanıdır.
    expect(depthUnitNote(undefined)).toBe("metre (m)");
  });

  it("ölçü, derinlik ve güven tek satırda okunur", () => {
    const row = objectRow(det(), 0);
    expect(row.label).toBe("ODA");
    expect(formatObjectSize(row)).toBe("4.2 × 3.1 m");
    expect(formatObjectDepth(row)).toBe("2.6 m derinlik");
    // Aynı satır çerçeve biriminde: sayı DEĞİŞMEZ, yalnız birim sözcüğü.
    expect(formatObjectDepth({ ...row, depthUnit: "frame" })).toBe("2.6 birim derinlik");
    // Şekil ölçü bandından okunur: 4.2 × 3.1 m oda-mezardır (uydurma yok).
    expect(row.shape).toBe("tombRoom");
    expect(formatObjectRow(row, 1)).toBe(
      "1 · ODA · 4.2 × 3.1 m · 2.6 m derinlik · oda-mezar · %78 güven · güçlü",
    );
  });

  it("BOŞLUK satırı değer taşımaz: güven yüzdesi ve güç sözcüğü yazılmaz", () => {
    const row = objectRow({
      type: "void",
      widthM: 1.6,
      lengthM: 1.4,
      depth: 3.1,
      depthKnown: true,
      confidence: 0.82,
      tier: "confirmed",
      zScore: 3.4,
    }, 0);
    expect(row.label).toBe("BOŞLUK");
    expect(row.confidencePct).toBe(null);
    expect(row.strengthWord).toBe(null);
    const text = formatObjectRow(row, 1);
    expect(text).not.toContain("güven");
    expect(text).not.toContain("güçlü");
    expect(text).toContain("1.6 × 1.4 m");
  });

  it("değer ÖLÇÜLEN sınıflarda kalır (metal/oda satırı değişmedi)", () => {
    const row = objectRow(det({ type: "chamber", valueMeasured: true }), 0);
    expect(row.confidencePct).toBe(78);
    expect(row.strengthWord).toBe("güçlü");
  });

  it("band dışı ölçüde şekil sözcüğü satıra EKLENMEZ", () => {
    const row = objectRow(det({ widthM: 3.6, lengthM: 1.2 }), 0);
    expect(row.shape).toBe("unknown");
    expect(formatObjectRow(row, 1)).not.toContain("mezar");
    expect(row.shapeWhy).toContain("bant dışı");
  });

  it("seçim derinlik aralığı tek derinlikte ve aralıkta okunur, yoksa iddia etmez", () => {
    expect(formatDepthRange({ min: 1.7, max: 3.0 })).toBe("derinlik 1.7–3.0 m");
    expect(formatDepthRange({ min: 2.4, max: 2.4 })).toBe("derinlik 2.4 m");
    // `Number(null)` = 0 tuzağı: yokluk "0 m" diye görünmemeli.
    expect(formatDepthRange({ min: null, max: null })).toBe("derinlik belirsiz");
    expect(formatDepthRange({})).toBe("derinlik belirsiz");
    expect(formatDepthRange()).toBe("derinlik belirsiz");
  });

  it("ölçü yoksa uydurmaz — \"ölçü belirsiz\" der", () => {
    const row = objectRow(det({ widthM: undefined, lengthM: undefined }), 0);
    expect(formatObjectSize(row)).toBe("ölçü belirsiz");
    expect(formatObjectRow(row, 2)).toContain("ölçü belirsiz");
  });

  it("tek eksen ölçülmüşse yalnız o ölçüyü yazar", () => {
    expect(formatObjectSize(objectRow(det({ lengthM: null }), 0))).toBe("4.2 m");
    expect(formatObjectSize(objectRow(det({ widthM: null }), 0))).toBe("3.1 m");
  });

  it("derinlik ölçülmediyse (depthKnown=false) derinlik iddia etmez", () => {
    const row = objectRow(det({ depthKnown: false, depth: 5 }), 0);
    expect(row.depthM).toBeNull();
    expect(formatObjectDepth(row)).toBe("derinlik belirsiz");
    expect(formatObjectRow(row, 1)).not.toContain("5.0 m");
  });

  it("İZ iç derinlik BANDI yazılır; aralık yoksa tek sayı kuralı kalır", () => {
    const band = objectRow(det({
      type: "trace",
      trace: true,
      depth: 9.3,
      interiorDepth: { fromM: 6.9, toM: 10.9, medM: 9.3, cells: 6 },
    }), 0);
    expect(band.interiorFromM).toBe(6.9);
    expect(band.interiorToM).toBe(10.9);
    expect(formatObjectDepth(band)).toBe("6.9–10.9 m iç derinlik");
    expect(formatObjectRow(band, 1)).toContain("6.9–10.9 m iç derinlik");
    // Aralık ölçülmediyse (interiorDepth null) eski tek-sayı kuralı geçerli.
    const single = objectRow(det({ type: "trace", trace: true, depth: 9.3, interiorDepth: null }), 0);
    expect(single.interiorFromM).toBeNull();
    expect(formatObjectDepth(single)).toBe("9.3 m derinlik");
  });

  it("güveni yüzdeye çevirir ve 0–100 arasına kırpar", () => {
    expect(objectRow(det({ confidence: 0.784 }), 0).confidencePct).toBe(78);
    expect(objectRow(det({ confidence: 1.4 }), 0).confidencePct).toBe(100);
    expect(objectRow(det({ confidence: -1 }), 0).confidencePct).toBe(0);
    expect(objectRow(det({ confidence: "yok" }), 0).confidencePct).toBeNull();
  });

  it("bilinmeyen türü ODA/BOŞLUK diye etiketlemez", () => {
    const row = objectRow(det({ type: "x" }), 0);
    expect(row.label).toBe("OBJE");
    expect(formatObjectCounts([row])).toBe("1 obje");
  });

  it("varsayılan olarak HİÇBİR satırı gizlemez (sınır yok)", () => {
    const list = Array.from({ length: 9 }, (_, i) => det({ confidence: 0.5, widthM: i + 1 }));
    const { rows, total, hidden } = objectRows(list);
    expect(rows).toHaveLength(9);
    expect(total).toBe(9);
    expect(hidden).toBe(0);
  });

  it("güvene göre sıralar ve verilen sınırı sessizce atmaz", () => {
    const list = [
      det({ confidence: 0.2, widthM: 1 }),
      det({ confidence: 0.9, widthM: 2 }),
      det({ confidence: 0.5, widthM: 3 }),
    ];
    expect(objectRows(list).rows.map((r) => r.widthM)).toEqual([2, 3, 1]);
    const { rows, total, hidden } = objectRows(list, { limit: 2 });
    expect(rows.map((r) => r.widthM)).toEqual([2, 3]);
    expect(total).toBe(3);
    expect(hidden).toBe(1);
  });

  it("CANLI önceliği: onaylı → ayak izi → tazelik; sınır gizleneni söyler", () => {
    const list = [
      det({ widthM: 1, lengthM: 1, area: 1, confidence: 0.9 }),
      det({ widthM: 3, lengthM: 3, area: 9, confidence: 0.2 }),
      det({ widthM: 2, lengthM: 2, area: 4, confidence: 0.5, ledger: { stale: true } }),
      det({ widthM: 1, lengthM: 1, area: 1, confidence: 0.1 }),
    ];
    const { rows, total, hidden } = objectRows(list, {
      priority: true,
      limit: 3,
      confirmedIndices: [3],
    });
    // Onaylı (3) → en büyük ayak izi (1) → bayat (2); en küçük taze (0) sınır dışı.
    expect(rows.map((r) => r.index)).toEqual([3, 1, 2]);
    expect(total).toBe(4);
    expect(hidden).toBe(1);
    // Aynı ayak izinde TAZE satır bayattan önce gelir.
    const sameArea = [
      det({ area: 4, ledger: { stale: true } }),
      det({ area: 4 }),
    ];
    expect(objectRows(sameArea, { priority: true }).rows.map((r) => r.index)).toEqual([1, 0]);
    // Varsayılan (HİBRİT) sıra DEĞİŞMEDİ: güç/güven sırası.
    expect(objectRows(list).rows.map((r) => r.index)).toEqual([0, 2, 1, 3]);
  });

  it("en güçlüden en zayıfa sıralar — zayıf kademe en yüksek güvende bile sonda", () => {
    const { rows } = objectRows([
      det({ tier: "noise", confidence: 0.99, widthM: 1 }),
      det({ tier: "candidate", confidence: 0.2, widthM: 2 }),
      det({ tier: "confirmed", confidence: 0.3, widthM: 3 }),
      // Kademesi olmayan ÖLÇÜLÜ satır (ELIC/CSV modeli): "orta" kademe sırasında
      det({ tier: null, confidence: 0.8, widthM: 4 }),
    ]);
    expect(rows.map((r) => r.widthM)).toEqual([3, 4, 2, 1]);
    expect(rows.map((r) => r.strengthWord)).toEqual(["güçlü", null, "orta", "zayıf"]);
    expect(rows.map((r) => r.strengthRank)).toEqual([
      STRENGTH_RANK.confirmed,
      MEASURED_STRENGTH_RANK,
      STRENGTH_RANK.candidate,
      STRENGTH_RANK.noise,
    ]);
  });

  it("HİBRİT listesi üç modeli birleştirir; füzyon satırı sahne nesnesine referans taşır", () => {
    // Sahnedeki AYNI tespit nesneleri (`tieredStructures`) — kopya üretilmez.
    const fusion = [
      { type: "chamber", x: 1, y: -2, z: 1, depth: 2, depthKnown: true, confidence: 0.4, tier: "confirmed", zScore: 3, widthM: 2, lengthM: 2 },
      { type: "metal", x: 2, y: -1, z: 2, depth: 1, depthKnown: true, confidence: 0.9, tier: "noise", zScore: 1.2, widthM: 1, lengthM: 1 },
    ];
    const { rows, total, hidden } = hybridObjectRows({
      elicStructures: { chambers: [{ kind: "room", widthM: 2, lengthM: 2, topFromSurfaceM: 1, confidence: 0.5 }] },
      csvStructures: { chambers: [{ topFromSurfaceM: 2.5, widthM: 4, lengthM: 3, strength: 0.9 }] },
      fusionDetections: fusion,
    });
    expect(total).toBe(4);
    expect(hidden).toBe(0);
    // Güçlü → orta → zayıf: ÖLÇÜLÜ satırlar da ÖLÇÜMDEN türetilen kademesiyle
    // sıralanır (ELIC güven 0.5 → orta; CSV şiddet 0.9 → 0.9/4 → zayıf).
    expect(rows.map((r) => r.source)).toEqual(["füzyon", "ELIC", "füzyon", "CSV"]);
    expect(rows.map((r) => r.tier)).toEqual(["confirmed", "candidate", "noise", "noise"]);
    expect(rows.map((r) => r.strengthWord)).toEqual(["güçlü", "orta", "zayıf", "zayıf"]);
    // Aynı kovadaki (zayıf) satırlar güven yüzdesine göre sıralanır.
    expect(rows[2].confidencePct).toBe(90);
    // Zayıf kademe en yüksek güvenle bile sonda durur (gizlenmez, sıralanır).
    expect(rows[3].confidencePct).toBe(45);
    // Odak referansı kaynak nesnenin KENDİSİ (sahne mesh'i böyle bulunur).
    expect(rows[0].ref).toBe(fusion[0]);
    expect(rows[2].ref).toBe(fusion[1]);
    // Model verilmezse uydurma satır yok.
    expect(hybridObjectRows().rows).toEqual([]);
  });

  it("boş/bozuk girdide boş liste döner (uydurma obje yok)", () => {
    expect(objectRows([], { limit: 4 }).rows).toEqual([]);
    expect(objectRows(null).rows).toEqual([]);
    expect(objectRows([null, 3, "x"]).rows).toEqual([]);
    expect(objectsHeadline([], 0)).toBe("Belirgin obje yok");
  });

  it("başlıkta toplam sayıyı ve tür kırılımını yazar", () => {
    const { rows, total } = objectRows([
      det({ type: "chamber" }),
      det({ type: "chamber" }),
      det({ type: "tunnel", depthKnown: false, depth: 5 }),
    ]);
    expect(objectsHeadline(rows, total)).toBe("3 obje · 2 oda · 1 tünel");
  });

  it("derinlik aralığı yalnız ÖLÇÜLEN derinliklerden kurulur", () => {
    const rows = [
      objectRow(det({ depth: 2.5, depthKnown: true }), 0),
      objectRow(det({ depth: 9.25, depthKnown: true }), 1),
      objectRow(det({ depth: 5, depthKnown: false }), 2),
    ];
    expect(depthSpanM(rows)).toEqual({ min: 2.5, max: 9.25, count: 2 });
    // Hiç ölçüm yoksa iddia yok
    expect(depthSpanM([objectRow(det({ depthKnown: false }), 0)])).toBeNull();
    expect(depthSpanM([])).toBeNull();
  });
});

describe("objectSummary — ölçülü ELIC/CSV modellerinden obje satırı", () => {
  it("ELIC yapılarını ölçüleriyle satıra çevirir ve kaynağı yazar", () => {
    const rows = rowsFromElicStructures({
      chambers: [{ kind: "shaft", widthM: 1.73, lengthM: 1.73, topFromSurfaceM: 0.12, confidence: 0.6 }],
      tunnels: [{ crownFromSurfaceM: 2.4, widthM: 2, lengthM: 9, confidence: 0.5 }],
      metals: [{ widthM: 0.8, lengthM: 1.2, depthFromSurfaceM: 1.1, confidence: 0.62 }],
      waters: [{ widthM: 3, lengthM: 4, depthFromSurfaceM: 2, confidence: 0.4 }],
    });
    expect(rows).toHaveLength(4);
    const shaft = objectRow(rows[0], 0);
    expect(shaft.label).toBe("ŞAFT");
    expect(shaft.source).toBe("ELIC");
    // Kademe ÖLÇÜMDEN türetilir (güven 0.6 → %50 eşiklerinde "orta") ve
    // satır onu söyler — ölçülü satırlar artık kovasız değil.
    expect(formatObjectRow(shaft, 1)).toBe("1 · ŞAFT · 1.7 × 1.7 m · 0.1 m derinlik · %60 güven · orta · ELIC");
    expect(objectRow(rows[3], 3).label).toBe("SU");
    expect(formatObjectSources(rows.map((r, i) => objectRow(r, i)))).toBe("ELIC 4");
  });

  it("ELIC cavity → BOŞLUK, duvarlı düzenli koridor → TÜNEL (etiket uydurulmaz)", () => {
    const rows = rowsFromElicStructures({
      chambers: [{ kind: "cavity", widthM: 2, lengthM: 2, topFromSurfaceM: 3, confidence: 0.5 }],
      tunnels: [
        {
          kind: "tunnel",
          crownFromSurfaceM: 1,
          widthM: 1.5,
          lengthM: 6,
          confidence: 0.5,
          evidence: { wallSupport: 0.42, pathSupport: 1, reasons: ["path:100%"] },
          geometry: { label: "Koridor düzenli (%88)" },
        },
      ],
    });
    expect(objectRow(rows[0], 0).label).toBe("BOŞLUK");
    expect(objectRow(rows[1], 1).label).toBe("TÜNEL");
  });

  it("duvarsız/kurtarmalık koridor TÜNEL yazmaz — koridor adayı + motor kanıtı", () => {
    // Operatör bulgusu (0.4.364): her haritada tekrar eden "tünel". Motorun
    // kaydında duvar desteği 0 ve geometri "düzensiz" ise tünel iddiası yoktur.
    const rows = rowsFromElicStructures({
      tunnels: [{
        crownFromSurfaceM: 0.3,
        widthM: 3.7,
        confidence: 0.6,
        evidence: {
          wallSupport: 0,
          pathSupport: 1,
          reasons: ["rewrite:vpe_reject_near_red", "path:100%"],
        },
        geometry: { label: "Koridor düzenli (%100)" },
      }],
    });
    const row = objectRow(rows[0], 0);
    expect(row.type).toBe("tunnel");
    expect(row.label).toBe("KORİDOR ADAYI");
    expect(row.corridorCandidate).toBe(true);
    // Gerekçe motorun kendi ölçümünden; "tünel sayılmadı" açıkça yazılır.
    expect(row.shapeWhy).toContain("duvar/zarf desteği ölçülmedi");
    expect(row.shapeWhy).toContain("tünel sayılmadı");
    expect(row.shapeWhy).toContain("kurtarma izi");
    // Sayımda tünel kovasına YAZILMAZ.
    expect(formatObjectCounts([row])).toBe("1 koridor adayı");
    expect(objectsHeadline([row], 1)).toBe("1 obje · 1 koridor adayı");
  });

  it("duvar kanıtı varsa motor 'düzensiz' dese de TÜNEL'dir — düzensizlik gerekçede yazılır", () => {
    // 0.4.373: renk geçişi/beyaz çizgi duvarın manyetik yansımasıdır; koridorun
    // biçim ölçüsü ("düzensiz") duvarın YOKLUĞU demek değil, sınıfı düşürmez.
    const rows = rowsFromElicStructures({
      tunnels: [{
        crownFromSurfaceM: 1.5,
        widthM: 0.9,
        confidence: 0.49,
        evidence: { wallSupport: 0.31, reasons: ["rewrite:red_interior_host"] },
        geometry: { label: "Koridor düzensiz (%30)" },
      }],
    });
    const row = objectRow(rows[0], 0);
    expect(row.label).toBe("TÜNEL");
    expect(row.corridorCandidate).toBe(false);
    expect(row.shapeWhy).toContain("Koridor düzensiz (%30)");
    expect(row.shapeWhy).toContain("motor koridoru düzensiz buldu");
    // "tünel sayılmadı" YAZILMAZ: kanıt var, sınıf tünel.
    expect(row.shapeWhy).not.toContain("tünel sayılmadı");
  });

  it("ölçüsüz/derinliksiz ELIC yapısında ölçü ve derinlik iddia edilmez", () => {
    const rows = rowsFromElicStructures({ chambers: [{ kind: "room", confidence: 0.5 }] });
    const row = objectRow(rows[0], 0);
    expect(formatObjectSize(row)).toBe("ölçü belirsiz");
    expect(formatObjectDepth(row)).toBe("derinlik belirsiz");
  });

  it("CSV yapılarını ölçüleriyle satıra çevirir", () => {
    const rows = rowsFromCsvStructures({
      chambers: [{ topFromSurfaceM: 2.5, widthM: 4, lengthM: 3, strength: 0.9 }],
      tunnels: [{ floorFromSurfaceM: 3, widthM: 2, x0: 0, y0: 0, x1: 8, y1: 0, strength: 0.7 }],
      metals: [{ depthFromSurfaceM: 1.5, widthM: 1, lengthM: 1.5, strength: 0.8 }],
    });
    expect(rows).toHaveLength(3);
    const chamber = objectRow(rows[0], 0);
    // Yüzde ve kademe AYNI ölçüden: dilim şiddeti 0.9 → 0.9 / confirmedZ(2) =
    // %45 sinyal (eski satır şiddeti yüzde sanıp 1'i aşınca %100'e kırpıyordu).
    expect(formatObjectRow(chamber, 1)).toBe(
      "1 · ODA · 4.0 × 3.0 m · 2.5 m derinlik · oda-mezar · %45 güven · zayıf · CSV",
    );
    // Tünel uzunluğu uç noktalardan ölçülür (verilmezse uydurulmaz)
    expect(objectRow(rows[1], 1).lengthM).toBe(8);
    expect(formatObjectSources(rows.map((r, i) => objectRow(r, i)))).toBe("CSV 3");
  });

  it("verinin tüm genişliğini kaplayan CSV parçası BÖLGE olur — obje diye sunulmaz", () => {
    const rows = rowsFromCsvStructures({
      tunnels: [{ floorFromSurfaceM: 9.3, widthM: 26.6, lengthM: 100, strength: 1 }],
      metals: [{ depthFromSurfaceM: 2, widthM: 0.8, lengthM: 1.3, strength: 0.84 }],
    });
    const region = objectRow(rows[0], 0);
    expect(region.region).toBe(true);
    expect(region.label).toBe("BÖLGE (tünel)");
    expect(formatObjectRow(region, 1)).toBe("1 · BÖLGE (tünel) · 26.6 × 100.0 m · 9.3 m derinlik · %50 güven · orta · CSV");
    expect(objectRow(rows[1], 1).region).toBe(false);
    // BÖLGE tür kovasına değil kendi kovasına yazılır; başlık "obje" değil "bulgu" der.
    const listed = rows.map((r, i) => objectRow(r, i));
    expect(formatObjectCounts(listed)).toBe("1 metal · 1 bölge");
    expect(objectsHeadline(listed)).toBe("2 bulgu · 1 metal · 1 bölge");
  });

  it("8 m sınırındaki tünel hâlâ obje sayılır (sınır kopyalanmaz)", () => {
    const rows = rowsFromCsvStructures({
      tunnels: [{ floorFromSurfaceM: 3, widthM: 2, x0: 0, y0: 0, x1: 8, y1: 0, strength: 0.7 }],
    });
    expect(objectRow(rows[0], 0).region).toBe(false);
  });

  it("boş/eksik yapı nesnesinde boş liste döner", () => {
    expect(rowsFromElicStructures()).toEqual([]);
    expect(rowsFromElicStructures({ chambers: [null] })).toEqual([]);
    expect(rowsFromCsvStructures({})).toEqual([]);
    expect(rowsFromCsvStructures(undefined)).toEqual([]);
  });

  it("ELIC kademesi güven + anomali genliği ORTALAMASINDAN türetilir", () => {
    const rows = rowsFromElicStructures(
      {
        // Genlik ölçülmüşse güvenle ortalanır: (0.6 + 0.9) / 2 = 0.75 → güçlü
        // (0.5 + 0.3) / 2 = 0.40 → zayıf
        chambers: [
          { kind: "room", confidence: 0.6, fieldStrength: 0.9 },
          { kind: "room", confidence: 0.5, fieldStrength: 0.3 },
          { kind: "room", confidence: 0.9 },
        ],
      },
      { sensitivityPercent: 50 },
    );
    expect(rows.map((r) => r.tier)).toEqual(["confirmed", "noise", "confirmed"]);
    // Çubuk ölçülü satırı da süzer: 0.6 güven %0'da zayıf, %50'de orta.
    expect(rowsFromElicStructures({ chambers: [{ confidence: 0.6 }] }, { sensitivityPercent: 0 })[0].tier).toBe("noise");
    expect(rowsFromElicStructures({ chambers: [{ confidence: 0.6 }] }, { sensitivityPercent: 50 })[0].tier).toBe("candidate");
  });

  it("CSV kademesi dilim şiddetinden türetilir; yüzde ile ÇELİŞMEZ", () => {
    const rows = rowsFromCsvStructures(
      {
        metals: [
          { widthM: 1, lengthM: 1, depthFromSurfaceM: 2, strength: 2.4 }, // → %100 · güçlü
          { widthM: 1, lengthM: 1, depthFromSurfaceM: 2, strength: 1.2 }, // → %60 · orta
          { widthM: 1, lengthM: 1, depthFromSurfaceM: 2, strength: 0.5 }, // → %25 · zayıf
        ],
      },
      { sensitivityPercent: 50 },
    );
    expect(rows.map((r) => r.tier)).toEqual(["confirmed", "candidate", "noise"]);
    const listed = rows.map((r, i) => objectRow(r, i));
    expect(listed.map((r) => r.confidencePct)).toEqual([100, 60, 25]);
    // Kademe ikinci bir yerden gelmez: satırın kendi gücü yüzdesiyle uyumlu.
    expect(listed.map((r) => r.strengthWord)).toEqual(["güçlü", "orta", "zayıf"]);
    // Ölçüm okunamıyorsa kademe İDDİA EDİLMEZ (liste bugünkü gibi orta sayar).
    const unknown = rowsFromCsvStructures({ metals: [{ widthM: 1, lengthM: 1, depthFromSurfaceM: 2 }] });
    expect(unknown[0].tier).toBeNull();
    expect(objectRow(unknown[0], 0).strengthWord).toBeNull();
  });
});

describe("objectSummary — TARAMA KONUMU (CANLI 3D, sahadaki x/y)", () => {
  it("ölçülen konumu satıra ve karta yazar", () => {
    const row = objectRow(det({ scanX: 10.31, scanY: 1.66 }), 0);
    // Satır: "… konum x 10.3 · y 1.7 m …" — sayı ölçülmüş tespitten gelir.
    expect(formatObjectRow(row, 1)).toContain("konum x 10.3 · y 1.7 m");
    expect(objectCardFields(row).find((field) => field.label === "Konum")?.value).toBe(
      "x 10.3 · y 1.7 m (tarama başlangıcına göre)",
    );
  });

  it("konum ölçülmediyse satır ve kart susar (çerçeve göreli sayı yazılmaz)", () => {
    const row = objectRow(det(), 0);
    expect(formatObjectRow(row, 1)).not.toContain("konum");
    expect(objectCardFields(row).some((field) => field.label === "Konum")).toBe(false);
    // Tek ekseni eksik konum da iddia edilmez.
    const half = objectRow(det({ scanX: 4.2 }), 0);
    expect(formatObjectRow(half, 1)).not.toContain("konum");
  });
});

describe("objectSummary — 3B odak referansı ve obje kartı", () => {
  it("ELIC satırı kaynak yapıya ve odak türüne referans taşır", () => {
    const shaft = { kind: "shaft", widthM: 1.7, lengthM: 1.7, topFromSurfaceM: 0.1, confidence: 0.6 };
    const metal = { widthM: 2.6, lengthM: 2.5, depthFromSurfaceM: 0.05, confidence: 0.75 };
    const rows = rowsFromElicStructures({ chambers: [shaft], metals: [metal] });
    expect(rows[0].ref).toBe(shaft);
    expect(rows[0].kind).toBe("chamber");
    expect(rows[1].ref).toBe(metal);
    expect(rows[1].kind).toBe("metal");
    // Sıralama/kırpma referansı kaybetmez (panel 3B objesini bununla bulur)
    const { rows: sorted } = objectRows(rows, { limit: 1 });
    expect(sorted[0].ref).toBe(metal);
    expect(sorted[0].kind).toBe("metal");
  });

  it("CSV satırı da kaynak yapıya referans taşır", () => {
    const chamber = { topFromSurfaceM: 2.5, widthM: 4, lengthM: 3, strength: 0.9 };
    const rows = rowsFromCsvStructures({ chambers: [chamber] });
    expect(rows[0].ref).toBe(chamber);
    expect(rows[0].kind).toBe("chamber");
    expect(objectRow(rows[0], 0).ref).toBe(chamber);
  });

  it("referansı olmayan tespitte uydurma odak bilgisi taşımaz", () => {
    const row = objectRow(det(), 0);
    expect(row.ref).toBeNull();
    expect(row.kind).toBeNull();
  });

  it("kart alanları yazar; ölçü/derinlik ölçülmediyse belirsiz der", () => {
    const row = objectRow(det(), 0);
    expect(objectCardTitle(row, 2)).toBe("2. ODA");
    expect(objectCardFields(row)).toEqual([
      { label: "Tür", value: "ODA" },
      // Şekil: ölçü bandından gelen tür + gerekçe (kart "nereden biliyorsun?"
      // sorusunu yanıtlar).
      { label: "Şekil", value: "oda-mezar ölçüsünde 4.2 × 3.1 m" },
      { label: "Ölçü", value: "4.2 × 3.1 m" },
      { label: "Derinlik", value: "2.6 m derinlik" },
      { label: "Katman", value: "0–5 m katmanı" },
      { label: "Güven", value: "%78 · güçlü" },
      { label: "Kaynak", value: "belirsiz" },
    ]);

    const bare = objectRow(det({ widthM: null, lengthM: null, depthKnown: false, confidence: "yok", tier: null }), 0);
    const fields = objectCardFields(bare);
    expect(fields.find((f) => f.label === "Ölçü").value).toBe("ölçü belirsiz");
    expect(fields.find((f) => f.label === "Derinlik").value).toBe("derinlik belirsiz");
    expect(fields.find((f) => f.label === "Katman").value).toBe("katman belirsiz");
    expect(fields.find((f) => f.label === "Güven").value).toBe("belirsiz");
  });

  it("kart katmanı 5 m'lik düzlem sınırlarını söyler (sahnedeki katmanlarla aynı)", () => {
    const shallow = objectCardFields(objectRow(det({ depth: 2.6, depthKnown: true }), 0));
    const deep = objectCardFields(objectRow(det({ depth: 8.1, depthKnown: true }), 0));
    expect(shallow.find((f) => f.label === "Katman").value).toBe("0–5 m katmanı");
    expect(deep.find((f) => f.label === "Katman").value).toBe("5–10 m katmanı");
  });

  it("kart 'Neden' satırı: ELIC'te hangi ölçüm hangi eşiği geçti", () => {
    // Ölçülü ELIC yapısı: güven + anomali genliği → ortalama ONAYLI eşiğinin
    // tam üstünde. Kart bunu kanıt nesnesinden yazar, eşiği yeniden hesaplamaz.
    const rows = rowsFromElicStructures(
      { chambers: [{ kind: "room", widthM: 3, lengthM: 2, topFromSurfaceM: 2, confidence: 0.9, fieldStrength: 0.6 }] },
      { sensitivityPercent: 50 },
    );
    const row = objectRow(rows[0], 0);
    expect(row.tier).toBe("confirmed");
    expect(tierWhyText(row)).toBe("güven %90 + genlik %60 → ortalama %75 ≥ ONAYLI eşiği %75");
    expect(objectCardFields(row).find((f) => f.label === "Neden").value).toBe(
      "güven %90 + genlik %60 → ortalama %75 ≥ ONAYLI eşiği %75",
    );
  });

  it("CSV satırının gerekçesi ŞİDDET kanalını adıyla söyler (genlik değil)", () => {
    // Gerçek örnekte ölçülen durum: şiddet 0.9 → 0.9 / confirmedZ(2) = %45,
    // %50'de çubuk sınırı (0.48) altında kalır → "zayıf".
    const rows = rowsFromCsvStructures(
      { chambers: [{ topFromSurfaceM: 2.5, widthM: 4, lengthM: 3, strength: 0.9 }] },
      { sensitivityPercent: 50 },
    );
    const row = objectRow(rows[0], 0);
    expect(row.tier).toBe("noise");
    expect(tierWhyText(row)).toBe("şiddet %45 < çubuk eşiği %48");
    expect(tierWhyText(row)).not.toContain("genlik");
  });

  it("ölçümü okunamayan satırda \"Neden\" uydurulmaz — varsayılana düştüğü söylenir", () => {
    const rows = rowsFromElicStructures(
      { chambers: [{ kind: "room", widthM: 3, lengthM: 2, topFromSurfaceM: 2 }] },
      { sensitivityPercent: 50 },
    );
    const row = objectRow(rows[0], 0);
    expect(row.tier).toBeNull();
    expect(tierWhyText(row)).toBe('ölçüm okunamadı — varsayılan "orta"');
    // Liste de bu satırı "orta" sayar (tek varsayılan: tierFilter.tierKeyFor).
    expect(row.strengthRank).toBe(MEASURED_STRENGTH_RANK);
  });

  it("füzyon satırında gerekçe alanı HİÇ yazılmaz (kademesi ölçülü kanaldan gelmez)", () => {
    const { rows } = hybridObjectRows({
      fusionDetections: [{ type: "metal", confidence: 0.9, zScore: 1.2, tier: "noise", widthM: 1, lengthM: 1 }],
    });
    expect(rows[0].tierWhy).toBeNull();
    expect(tierWhyText(rows[0])).toBeNull();
    expect(objectCardFields(rows[0]).some((f) => f.label === "Neden")).toBe(false);
    // Kanalı olmayan ham satırda da gerekçe yok (kart yalnız kanıtı basar).
    expect(tierWhyText(objectRow(det(), 0))).toBeNull();
  });

  it("bölge satırında kart obje olmadığını söyler", () => {
    const region = objectRow({ type: "chamber", region: true, widthM: 22.5, lengthM: 12.2, depthKnown: false, source: "füzyon" }, 0);
    const fields = objectCardFields(region);
    expect(fields[0].value).toContain("obje değil, anomali alanı");
    expect(fields.find((f) => f.label === "Kaynak").value).toBe("füzyon");
  });
});

describe("objectSummary — bağımsız kırmızı anomali (host'u geri çekilen metal)", () => {
  // `structures/validate.rs` → `red_orphan_measured` kaydı: tünel iddiası
  // düştü, metal SİLİNMEDİ; host yok, ayak izi ölçüldü.
  const orphan = (over = {}) => ({
    cx: 0.4,
    cy: 0.5,
    widthM: 1.2,
    lengthM: 0.9,
    depthFromSurfaceM: 2,
    confidence: 0.72,
    insideChamber: false,
    hostKind: "",
    evidence: { reasons: ["red_metal", "morphology:diffuse"] },
    geometry: { method: "red_orphan_measured", label: "Demir ve Oksitlenme · bağımsız (host yok)" },
    ...over,
  });
  const hosted = (over = {}) => orphan({
    insideChamber: true,
    hostKind: "tunnel",
    geometry: { method: "red_metal", label: "Demir ve Oksitlenme · tünel içi" },
    ...over,
  });

  it("bağımsızlık motorun kendi işaretinden okunur (host'lu kayıt düşmez)", () => {
    expect(isIndependentRedAnomaly(orphan())).toBe(true);
    expect(isIndependentRedAnomaly(hosted())).toBe(false);
    // Eski/işaretsiz kayıtta aynı olgu (host kimliği boş + insideChamber false).
    expect(isIndependentRedAnomaly({ insideChamber: false, hostKind: "" })).toBe(true);
    expect(isIndependentRedAnomaly({})).toBe(false);
  });

  it("satır METAL yazmaz, kendi etiketini taşır — sınıf metni korunur", () => {
    const row = objectRows(rowsFromElicStructures({ metals: [orphan()] })).rows[0];
    expect(row.label).toBe(INDEPENDENT_METAL_LABEL);
    expect(row.independent).toBe(true);
    // Sınıf kararı DEĞİŞMEZ: kayıt düşmesiydi, sınıf dönüşümü değil.
    expect(row.metalLabel).toBe("oksitlenmiş taban metal");
    const text = formatObjectRow(row, 1);
    expect(text).toContain("BAĞIMSIZ KIRMIZI ANOMALİ");
    expect(text).toContain("host yok");
    expect(text).not.toContain("METAL ·");
  });

  it("host'lu metal ayrı kalır (aynı görsel dil kullanılmaz)", () => {
    const row = objectRows(rowsFromElicStructures({ metals: [hosted()] })).rows[0];
    expect(row.label).toBe("METAL");
    expect(row.independent).toBe(false);
    expect(formatObjectRow(row, 1)).not.toContain("host yok");
  });

  it("sayaç 'N metal · M bağımsız' yazar", () => {
    const { rows, total } = objectRows(
      rowsFromElicStructures({ metals: [hosted(), hosted({ cx: 0.3 }), orphan(), orphan({ cx: 0.7 })] }),
    );
    expect(formatObjectCounts(rows)).toBe("2 metal · 2 bağımsız");
    expect(objectsHeadline(rows, total)).toBe("4 obje · 2 metal · 2 bağımsız");
  });

  it("kart bağı yazar: neden bir yapı gibi okunmamalı", () => {
    const row = objectRows(rowsFromElicStructures({ metals: [orphan()] })).rows[0];
    const fields = objectCardFields(row);
    const bag = fields.find((f) => f.label === "Bağ");
    expect(bag).toBeTruthy();
    expect(bag.value).toContain("host yok");
    expect(bag.value).toContain("ayak izi");
  });
});

describe("objectSummary — obje değil ANOMALİ ALANI (çok büyük tek parça)", () => {
  const regionDet = { type: "chamber", widthM: 22.5, lengthM: 12.2, depth: 3.7, depthKnown: true, confidence: 0.49, region: true, source: "füzyon" };

  it("BÖLGE diye etiketlenir, ölçü yine yazılır", () => {
    const row = objectRow(regionDet, 0);
    expect(row.region).toBe(true);
    expect(row.label).toBe("BÖLGE (oda)");
    expect(formatObjectSize(row)).toBe("22.5 × 12.2 m");
    expect(formatObjectRow(row, 3)).toBe("3 · BÖLGE (oda) · 22.5 × 12.2 m · 3.7 m derinlik · %49 güven · füzyon");
  });

  it("başlıkta bölge tür kovasına çift yazılmaz", () => {
    const { rows, total } = objectRows([det(), regionDet]);
    expect(objectsHeadline(rows, total)).toBe("2 bulgu · 1 oda · 1 bölge");
  });

  it("bölge yoksa başlık 'obje' der (ölçü 8 m altı)", () => {
    const { rows, total } = objectRows([det({ widthM: 7.9, lengthM: 4 })]);
    expect(objectsHeadline(rows, total)).toBe("1 obje · 1 oda");
  });
});

describe("objectSummary — ölçülen biçim simetrisi (oda ↔ eğimli tünel)", () => {
  const symDet = (over = {}) => det({
    symmetry: 0.94,
    symmetryAxes: { x: 0.94, y: 0.98 },
    symmetryWhy: "simetri %94 · x %94 · y %98 · eğim %2",
    ...over,
  });

  it("satır ölçülen simetriyi yüzde olarak yazar", () => {
    const row = objectRow(symDet(), 0);
    expect(row.symmetryPct).toBe(94);
    expect(formatObjectRow(row, 2)).toContain("simetri %94");
    expect(row.symmetryAxes).toEqual({ x: 0.94, y: 0.98 });
  });

  it("kart simetri alanını gerekçesiyle yazar", () => {
    const fields = objectCardFields(objectRow(symDet(), 0));
    const sym = fields.find((field) => field.label === "Simetri");
    expect(sym?.value).toContain("%94");
    expect(sym?.value).toContain("x %94");
  });

  it("ölçülmemiş simetri satırı ve kartı şişirmez (yokluk kanıt değil)", () => {
    const row = objectRow(det(), 0);
    expect(row.symmetryPct).toBeNull();
    expect(formatObjectRow(row, 1)).not.toContain("simetri");
    expect(objectCardFields(row).some((field) => field.label === "Simetri")).toBe(false);
  });

  it("eğimli/çentikli (düşük simetri) satır da sayıyı yazar — sınıf kararı ölçüyü taşır", () => {
    const row = objectRow(symDet({ type: "tunnel", symmetry: 0.78, symmetryWhy: "simetri %78 · x %78 · y %96 · eğim %4" }), 0);
    expect(row.label).toBe("TÜNEL");
    expect(row.symmetryPct).toBe(78);
    expect(formatObjectRow(row, 1)).toContain("simetri %78");
  });
});
describe("kanıt kütlesi satırda görünür", () => {
  it("alt künye tür sayımı dört kovayı HER ZAMAN yazar (sıfır dahil)", () => {
    // Operatör isteği: "tünel metal oda mezar diye yazsın".
    const detections = [
      { type: "tunnel", widthM: 2, lengthM: 8 },
      { type: "metal", widthM: 1, lengthM: 0.6 },
      { type: "metal", widthM: 0.9, lengthM: 0.7 },
      { type: "chamber", shape: "tombRoom", widthM: 3, lengthM: 2.5 },
      { type: "chamber", shape: "room", widthM: 2.2, lengthM: 1.8 },
      // Boşluk/alan bu dört kovaya sayılmaz (tür uydurulmaz).
      { type: "void", widthM: 1, lengthM: 1 },
      { type: "chamber", shape: "region", region: true },
    ];
    expect(targetKindCounts(detections)).toEqual({ tunnel: 1, metal: 2, room: 1, tomb: 1 });
    expect(targetKindText(detections)).toBe("1 tünel · 2 metal · 1 oda · 1 mezar");
    // Mezar yoksa sıfır YAZILIR — gizlenen kova "yok" iddiası kadar yanıltıcı.
    expect(targetKindText([{ type: "metal" }])).toBe("0 tünel · 1 metal · 0 oda · 0 mezar");
    // Tanınan tespit yoksa boş dize (HUD "—" basar, "0 tünel" yazmaz).
    expect(targetKindText([{ type: "void" }])).toBe("");
    expect(targetKindText(null)).toBe("");
  });

  it("ölçülen ayak izi satırda yazılır, ölçüsüz satırda yazılmaz", async () => {
    const withArea = objectRow({ type: "metal", widthM: 1.2, lengthM: 0.8, area: 7, depthKnown: true, depth: 0.6, confidence: 0.6 }, 0);
    expect(formatObjectRow(withArea, 1)).toContain("kanıt 7 hücre");
    const noArea = objectRow({ type: "metal", widthM: 1.2, lengthM: 0.8, depthKnown: true, depth: 0.6, confidence: 0.6 }, 0);
    expect(formatObjectRow(noArea, 1)).not.toContain("hücre");
    const zero = objectRow({ type: "metal", area: 0 }, 0);
    expect(formatObjectRow(zero, 1)).not.toContain("hücre");
  });
});
