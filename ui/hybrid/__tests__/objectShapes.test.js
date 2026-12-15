/**
 * objectShapes.test.js — obje türü (ölçü bandı), metal imzası ve orantılı 3B gövde.
 *
 * Kilitlenen kurallar:
 *   • Tür YALNIZ ölçülen ayak izinden çıkar; bant dışıysa tür uydurulmaz;
 *   • ölçülen ayak izi türüne uysun diye ESNETİLMEZ (bbox = ölçü);
 *   • yayılım → oksitlenmiş taban metal; yayılımsız+keskin → "değerli metal
 *     olasılığı" (asla "altın" denmez); güçlü manyetik yanıt bu iddiayı düşürür;
 *   • tünel D-KEMER çizilir (silindir değil) ve kemer profili tek kaynaktan gelir.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  SHAPE_BANDS,
  SHAPE_LABELS,
  classifyObjectShape,
  shapeText,
} from "../objectShape.js";
import {
  MAGNETIC_CONTRADICTION_Z,
  METAL_CLASS,
  METAL_LABELS,
  metalSignature,
  metalSignatureFromMorphology,
  metalSignatureText,
} from "../metalSignature.js";
import { rowsFromElicStructures } from "../objectSummary.js";
import { buildStructureMesh, nominalHeightFor, tunnelFrame } from "../structureMeshes.js";
import { drawStructures } from "../unifiedAnalysis.js";
import { vaultProfilePoints } from "../../viewer/vaultProfile.js";
import { buildStructureDetections } from "../structureTiers.js";

const bboxOf = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());

describe("objectShape — ölçü bandı", () => {
  it("insan mezarı ölçüsünü mezar sayar", () => {
    const result = classifyObjectShape({ widthM: 2.1, lengthM: 0.7, type: "chamber" });
    expect(result.shape).toBe("grave");
    expect(result.inBand).toBe(true);
    expect(result.why).toContain("mezar ölçüsünde");
    expect(result.measured).toEqual({ widthM: 2.1, lengthM: 0.7 });
  });

  it("sandık, küp ve oda-mezarı ayırır", () => {
    expect(classifyObjectShape({ widthM: 1.1, lengthM: 0.5 }).shape).toBe("chest");
    expect(classifyObjectShape({ widthM: 0.7, lengthM: 0.65 }).shape).toBe("jar");
    expect(classifyObjectShape({ widthM: 3.2, lengthM: 2.8 }).shape).toBe("tombRoom");
  });

  it("bant dışı ölçüde tür UYDURMAZ", () => {
    const result = classifyObjectShape({ widthM: 3.6, lengthM: 1.2 });
    expect(result.shape).toBe("unknown");
    expect(result.inBand).toBe(false);
    expect(result.why).toContain("bant dışı");
    expect(result.why).not.toContain("mezar ölçüsünde");
  });

  it("ölçü yoksa tür de yok", () => {
    const result = classifyObjectShape({ widthM: null, lengthM: null });
    expect(result.shape).toBe("unknown");
    expect(result.why).toContain("uydurulmadı");
    expect(result.measured).toBeNull();
  });

  it("tüneli kaynak türü belirler, ölçü bandı yalnız doğrular", () => {
    const real = classifyObjectShape({ type: "tunnel", widthM: 2.4, lengthM: 6 });
    expect(real.shape).toBe("tunnel");
    expect(real.inBand).toBe(true);
    const short = classifyObjectShape({ type: "tunnel", widthM: 1.5, lengthM: 1.2 });
    expect(short.shape).toBe("tunnel");
    expect(short.inBand).toBe(false);
    expect(short.why).toContain("bandı dışı");
  });

  it("metal kimliği kaynaktan gelir (mezar ölçüsünde olsa da metal)", () => {
    expect(classifyObjectShape({ type: "metal", widthM: 2.1, lengthM: 0.7 }).shape).toBe("metal");
  });

  it("boşluğa OBJE türü yazmaz (sandık/mezar ölçüsünde olsa da)", () => {
    // Ölçüldü: bu dal olmadan 1,3 × 0,6 m'lik boşluk "sandık", 2,1 × 0,7 m'lik
    // "mezar" diye yazılıyor ve mavi gövde sandık/mezar biçiminde çiziliyordu.
    for (const [widthM, lengthM] of [[1.3, 0.6], [2.1, 0.7], [0.8, 0.6], [3.2, 2.8]]) {
      const result = classifyObjectShape({ type: "void", widthM, lengthM });
      expect(result.shape).toBe("unknown");
      expect(result.why).toContain("boşluk");
      expect(result.why).not.toMatch(/sandık|mezar|küp|tünel/);
      // Ölçü yine ÖLÇÜLENDİR: tür iddiası yok diye ölçü gizlenmez.
      expect(result.measured).toEqual({ widthM, lengthM });
    }
  });

  it("anomali alanı obje sayılmaz", () => {
    const result = classifyObjectShape({ widthM: 22, lengthM: 12, region: true });
    // (aşağıdaki eski beklenti "region" idi; metal bölgesi artık bina — bkz.
    // "bina gövdesi" describe'ı)
    expect(result.shape).toBe("region");
    expect(shapeText(result)).toContain("anomali alanı");
  });

  it("sözlük ve bantlar tek kaynaktan okunur", () => {
    expect(SHAPE_LABELS.grave).toBe(SHAPE_BANDS.grave.label);
    expect(SHAPE_LABELS.jar).toBe("küp");
  });
});

describe("metalSignature — yayılım / oksitlenme", () => {
  it("geniş hale oksitlenmiş taban metal der", () => {
    const sig = metalSignature({ peakZ: 2.1, coreCells: 10, haloCells: 20 });
    expect(sig.klass).toBe(METAL_CLASS.OXIDIZED);
    expect(sig.spreadPercent).toBe(200);
    expect(sig.why).toContain("oksitlenmiş taban metal");
    expect(sig.label).toBe(METAL_LABELS[METAL_CLASS.OXIDIZED]);
  });

  it("hale bulunamaması değerli metal demek DEĞİLDİR (yokluk kanıt değil)", () => {
    // Ölçüldü (0.4.364): gerçek görüntüde hücre oranı 0–0.5 aralığında çıkıyor
    // ve "değerli metal" iddiası her analizde tekrar ediyordu. Hale yokluğu
    // yalnız çevrenin sakinliğidir; sınıf motor kanıtından gelir.
    const sig = metalSignature({ peakZ: 2.2, coreCells: 10, haloCells: 1 });
    expect(sig.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(sig.label).toBe("belirsiz");
    expect(sig.why).toContain("yokluk değerli metal kanıtı değildir");
    expect(sig.why).toContain("motor morfolojisi gerekli");
    // "Altın" iddiası YAZILMAZ.
    expect(sig.why).not.toContain("altın");
  });

  it("hale ölçülemezse (null) oran uydurulmaz", () => {
    const sig = metalSignature({ peakZ: 2.2, coreCells: 10, haloCells: null });
    expect(sig.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(sig.spread).toBeNull();
    expect(sig.why).toContain("yayılım ölçülmedi");
  });

  it("güçlü manyetik yanıt değerli metal iddiasını düşürür", () => {
    const sig = metalSignature({
      peakZ: MAGNETIC_CONTRADICTION_Z + 0.7,
      coreCells: 10,
      haloCells: 0,
    });
    expect(sig.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(sig.why).toContain("çelişir");
    expect(sig.why).toContain("manyetik değildir");
  });

  it("tarihî bağlam kapalıyken motor 'Değerli metal' dese de modern alaşım dışlanmaz", () => {
    const sig = metalSignatureFromMorphology({
      morphology: "morphology:core_halo",
      historicalContext: false,
    });
    expect(sig.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(sig.why).toContain("modern alaşım");
  });

  it("ara yayılımda ve ölçümsüz girdide sınıf vermez", () => {
    expect(metalSignature({ peakZ: 2, coreCells: 10, haloCells: 10 }).klass).toBe(METAL_CLASS.UNCERTAIN);
    const none = metalSignature({ peakZ: 2, coreCells: 0, haloCells: 0 });
    expect(none.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(none.spread).toBeNull();
    expect(none.why).toContain("ölçülmedi");
    expect(metalSignatureText(none)).toContain("belirsiz");
  });
});

describe("metalSignature — ELIC motor morfolojisinden", () => {
  it("sınıf MOTORUN kendi etiketiyle aynı yönde: core_halo değerli, diffuse/compact taban metal", () => {
    // Ölçüm (50 vaka · 93 metal): diffuse 68/68 "Demir ve Oksitlenme",
    // compact 14/14 "Demir veya Bakır", core_halo 11/11 "Değerli metal".
    expect(metalSignatureFromMorphology({ morphology: "morphology:diffuse" }).klass).toBe(
      METAL_CLASS.OXIDIZED,
    );
    const compact = metalSignatureFromMorphology({ morphology: "morphology:compact" });
    expect(compact.klass).toBe(METAL_CLASS.OXIDIZED);
    expect(compact.label).toBe("oksitlenmiş taban metal");
    expect(compact.why).toContain("ELIC morfoloji");
    const coreHalo = metalSignatureFromMorphology({ morphology: "morphology:core_halo" });
    expect(coreHalo.klass).toBe(METAL_CLASS.PRECIOUS);
    expect(coreHalo.label).toBe("değerli metal olasılığı");
  });

  it("motor etiketi 'Demir' derken compact sınıfı değerli metal yazmaz", () => {
    const out = metalSignatureFromMorphology({
      morphology: "morphology:compact",
      engineLabel: "Demir veya Bakır · tünel içi",
    });
    expect(out.klass).toBe(METAL_CLASS.OXIDIZED);
    expect(out.why).toContain("Demir veya Bakır");
  });

  it("motor etiketiyle morfoloji çelişirse sınıf seçilmez", () => {
    const out = metalSignatureFromMorphology({
      morphology: "morphology:core_halo",
      engineLabel: "Demir veya Bakır · tünel içi",
    });
    expect(out.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(out.why).toContain("çelişiyor");
  });

  it("morfoloji kanıtı yoksa sınıf vermez", () => {
    const none = metalSignatureFromMorphology({ morphology: "" });
    expect(none.klass).toBe(METAL_CLASS.UNCERTAIN);
    expect(none.spread).toBeNull();
    expect(none.why).toContain("morfoloji kanıtı yok");
  });

  it("ELIC metal satırı sınıfı motor kanıtından taşır (sahne aynı kararı okur)", () => {
    const rows = rowsFromElicStructures({
      metals: [
        {
          widthM: 1,
          lengthM: 1,
          depthFromSurfaceM: 2,
          confidence: 0.8,
          evidence: { reasons: ["red_metal", "morphology:compact"] },
        },
        {
          widthM: 1,
          lengthM: 1,
          depthFromSurfaceM: 2,
          confidence: 0.8,
          evidence: { reasons: ["red_metal", "morphology:diffuse"] },
        },
      ],
    });
    // compact → motorun dediği gibi taban metal (0.4.364 düzeltmesi).
    expect(rows[0].metalClass).toBe(METAL_CLASS.OXIDIZED);
    expect(rows[0].metalLabel).toBe("oksitlenmiş taban metal");
    expect(rows[1].metalClass).toBe(METAL_CLASS.OXIDIZED);
    expect(rows[1].metalWhy).toContain("oksitlenmiş");
  });
});

describe("vaultProfile — kemer tek kaynak", () => {
  it("taban düz, tepe verilen yükseklikte, genişlik 2·halfW", () => {
    const points = vaultProfilePoints(1.2, 2);
    const top = Math.max(...points.map((p) => p.y));
    const xs = points.map((p) => p.x);
    expect(top).toBeCloseTo(2, 6);
    expect(Math.min(...xs)).toBeCloseTo(-1.2, 6);
    expect(Math.max(...xs)).toBeCloseTo(1.2, 6);
    expect(points[0]).toEqual({ x: -1.2, y: 0 });
  });
});

describe("structureMeshes — orantı ölçülen kalır", () => {
  const material = () => new THREE.MeshStandardMaterial();

  it("mezar gövdesi ölçülen ayak izi kadar (esnetme yok)", () => {
    const mesh = buildStructureMesh({ shape: "grave", widthM: 2.1, lengthM: 0.7, material: material() });
    const size = bboxOf(mesh);
    expect(size.x).toBeCloseTo(2.1, 2);
    expect(size.z).toBeCloseTo(0.7, 2);
    expect(mesh.userData.shape).toBe("grave");
    expect(mesh.userData.heightMeasured).toBe(false);
  });

  it("sandık ve küp ölçüye oturur, küp çapı kısa kenardan", () => {
    const chest = bboxOf(buildStructureMesh({ shape: "chest", widthM: 1.1, lengthM: 0.5, material: material() }));
    expect(chest.x).toBeCloseTo(1.1, 2);
    expect(chest.z).toBeCloseTo(0.5, 2);
    const jar = bboxOf(buildStructureMesh({ shape: "jar", widthM: 0.8, lengthM: 0.6, material: material() }));
    expect(jar.x).toBeCloseTo(0.6, 1); // çap = kısa kenar
    expect(jar.y).toBeGreaterThan(0.4);
  });

  it("oda-mezar duvarlı hacim (dolu kutu değil) ve ÇAPADA ORTALI", () => {
    const room = buildStructureMesh({ shape: "tombRoom", widthM: 3.2, lengthM: 2.8, material: material() });
    const size = bboxOf(room);
    expect(size.x).toBeCloseTo(3.2, 2);
    expect(size.z).toBeCloseTo(2.8, 2);
    // 4 duvar (biri YAPISAL BOZULMA ile 3 parça) + 3 moloz + taban = 10
    // (delik kuralı `structureDefects.breachSpec`, 0.4.657).
    expect(room.children.length).toBe(10);
    expect(room.userData.breach).toBeTruthy();
    // Çapa gövdenin MERKEZİ: tamamı çapanın altında kalmaz (aşağı sarkma yok).
    const box = new THREE.Box3().setFromObject(room);
    expect(Math.abs((box.min.y + box.max.y) / 2)).toBeLessThan(0.02);
    expect(box.min.y).toBeCloseTo(-box.max.y, 2);
  });

  it("tünel/oda yüksekliği ÖLÇÜLEN kısa kenara bağlı (1 m tünel 2 m yüksek değil)", () => {
    // Ölçülen en/boy DEĞİŞMEZ; yalnız gösterim yüksekliği kısa kenarın 1,5 katı.
    expect(nominalHeightFor("tunnel", { widthM: 1, lengthM: 6 }).heightM).toBeCloseTo(1.5, 6);
    expect(nominalHeightFor("tombRoom", { widthM: 0.8, lengthM: 3 }).heightM).toBeCloseTo(1.2, 6);
    // Gerçek mimari ölçüde tür yüksekliği korunur.
    expect(nominalHeightFor("tunnel", { widthM: 2.4, lengthM: 6 }).heightM).toBeCloseTo(2, 6);
    expect(nominalHeightFor("tombRoom", { widthM: 3.2, lengthM: 2.8 }).heightM).toBeCloseTo(1.8, 6);
  });

  it("tünel D-KEMER olarak çizilir (silindir değil) ve boyu ölçülen", () => {
    // ÜRETİM SÖZLEŞMESİ: `widthM`/`lengthM` EKSEN yayılımlarıdır (X/Z). Yatay
    // koridorda boy X yayılımı (6), kesit Z yayılımıdır (2,4).
    const tunnel = buildStructureMesh({
      shape: "tunnel",
      widthM: 6,
      lengthM: 2.4,
      x0: -3,
      z0: 0,
      x1: 3,
      z1: 0,
      material: material(),
    });
    const shell = tunnel.children[0];
    expect(shell.geometry.type).toBe("ExtrudeGeometry");
    expect(tunnel.userData.vault.lengthM).toBeCloseTo(6, 6);
    expect(tunnel.userData.vault.widthM).toBeCloseTo(2.4, 6);
    expect(tunnel.userData.vault.fromSegment).toBe(true);
    const size = bboxOf(tunnel);
    expect(size.x).toBeCloseTo(6, 1);
    expect(size.z).toBeCloseTo(2.4, 1);
  });

  it("tünel ucu yoksa ölçülen boydan kurulur (uydurma uç yok)", () => {
    const frame = tunnelFrame({ widthM: 2, lengthM: 7 });
    expect(frame.fromSegment).toBe(false);
    expect(frame.len).toBeCloseTo(7, 6);
  });

  it("tünel gövdesi ÖLÇÜLEN boyu çizer (uçlar hücre merkezi, boy +1 hücre adımı)", () => {
    // Gerçek kayıtta uçlar 1,78 m, ölçülen boy 2,22 m idi; gövde 1,78 m
    // çiziliyordu. Uzunluk ölçülen ayak izidir; uçlar yalnız yön/merkez verir.
    // DÜŞEY koridor: boy Z yayılımı (lengthM), kesit X yayılımı (widthM).
    const group = buildStructureMesh({
      shape: "tunnel",
      widthM: 1.01,
      lengthM: 2.22,
      heightM: 1.5,
      x0: 0,
      z0: -0.89,
      x1: 0,
      z1: 0.89,
      material: material(),
    });
    expect(group.userData.vault.lengthM).toBeCloseTo(2.22, 6);
    expect(group.userData.vault.segmentLengthM).toBeCloseTo(1.78, 6);
    expect(group.userData.vault.widthM).toBeCloseTo(1.01, 6);
    const size = bboxOf(group);
    expect(size.z).toBeCloseTo(2.22, 1);
    // Ölçü iki yana eşit taşar: merkez uçların ortasında kalır.
    expect(group.position.z).toBeCloseTo(0, 6);
  });

  it("yatay tünelde kesit/boy EKSENDEN okunur (ters düşmez)", () => {
    // Üretim `widthM` = X yayılımı, `lengthM` = Z yayılımı verir. Yatay
    // koridorda boy X, kesit Z olmalı; eski kod kesiti X'ten alıyordu.
    const group = buildStructureMesh({
      shape: "tunnel",
      widthM: 3.64,
      lengthM: 1.2,
      x0: -2.525,
      z0: 0,
      x1: 2.525,
      z1: 0,
      material: material(),
    });
    expect(group.userData.vault.lengthM).toBeCloseTo(3.64, 6);
    expect(group.userData.vault.segmentLengthM).toBeCloseTo(5.05, 6);
    expect(group.userData.vault.widthM).toBeCloseTo(1.2, 6);
    const size = bboxOf(group);
    expect(size.x).toBeCloseTo(3.64, 1);
    expect(size.z).toBeCloseTo(1.2, 1);
  });

  it("küçük ayak izli metal sütun değil: yükseklik kısa kenarla sınırlı", () => {
    // Canlı ızgarada 1–2 hücrelik tespitler: 0,1 × 0,3 m. Eski 0,3 m taban
    // gövdeyi 3 kat dikey çiziyordu; yeni kural en fazla 1,5 × kısa kenar.
    expect(nominalHeightFor("metal", { widthM: 0.1, lengthM: 0.3 }).heightM).toBeCloseTo(0.15, 6);
    const small = bboxOf(buildStructureMesh({
      shape: "metal", widthM: 0.1, lengthM: 0.3, material: material(),
    }));
    expect(small.x).toBeCloseTo(0.1, 6);
    expect(small.z).toBeCloseTo(0.3, 6);
    expect(small.y).toBeCloseTo(0.15, 6);
    expect(small.y).toBeLessThanOrEqual(0.2);
    // Ölçülen ayak izi korunur; büyük gövde eski oranında kalır.
    const large = bboxOf(buildStructureMesh({
      shape: "metal", widthM: 2, lengthM: 1.2, material: material(),
    }));
    expect(large.x).toBeCloseTo(2, 2);
    expect(large.z).toBeCloseTo(1.2, 2);
    expect(large.y).toBeCloseTo(1.2, 2);
  });

  it("metal gövdesi sınıfa göre ayrışır (değerli kompakt, oksitlenmiş haleli)", () => {
    const precious = buildStructureMesh({
      shape: "metal",
      widthM: 0.9,
      lengthM: 0.8,
      material: material(),
      metalClass: METAL_CLASS.PRECIOUS,
    });
    expect(precious.children).toHaveLength(1);
    const oxidized = buildStructureMesh({
      shape: "metal",
      widthM: 0.9,
      lengthM: 0.8,
      material: material(),
      metalClass: METAL_CLASS.OXIDIZED,
      metalSpread: 2,
    });
    expect(oxidized.children).toHaveLength(2);
    expect(bboxOf(oxidized).x).toBeGreaterThan(bboxOf(precious).x);
  });

  it("bağımsız kırmızı AÇIK tel kabuk + kesikli halka ile çizilir (kapalı gövde değil)", () => {
    // Host'u geri çekilen metal: sahne host'lu metalden ayrı bir dil kullanır.
    // Ölçü esnetilmez — kabuk ve elips halka ÖLÇÜLEN ayak izine oturur.
    const independent = buildStructureMesh({
      shape: "metal",
      widthM: 1.2,
      lengthM: 0.9,
      material: material(),
      metalClass: METAL_CLASS.OXIDIZED,
      metalSpread: 2,
      independent: true,
    });
    expect(independent.userData.independent).toBe(true);
    const size = bboxOf(independent);
    expect(size.x).toBeCloseTo(1.2, 2);
    expect(size.z).toBeCloseTo(0.9, 2);
    // Kapalı (dolu) gövde yok: tel kabuk = wireframe, kesikli halka = 6 yay.
    expect(independent.children[0].material.wireframe).toBe(true);
    expect(independent.children.filter((c) => c.geometry.type === "RingGeometry")).toHaveLength(6);
    // Host'lu metal aynı dili kullanmaz (işaret taşımaz, dolu gövde).
    const hosted = buildStructureMesh({
      shape: "metal",
      widthM: 1.2,
      lengthM: 0.9,
      material: material(),
      metalClass: METAL_CLASS.OXIDIZED,
      metalSpread: 2,
    });
    expect(hosted.userData.independent).toBe(false);
    expect(hosted.children.filter((c) => c.geometry.type === "RingGeometry")).toHaveLength(0);
  });

  it("sahnede bağımsız kırmızıya SÜREKLİ halka çizilmez (host'lu obje dili kullanılmaz)", () => {
    const detection = (over = {}) => ({
      type: "metal",
      x: 0,
      y: -2,
      z: 0,
      widthM: 1.2,
      lengthM: 0.9,
      depth: 2,
      depthKnown: true,
      confidence: 0.7,
      tier: "confirmed",
      metalClass: METAL_CLASS.OXIDIZED,
      metalSpread: 2,
      ...over,
    });
    const alone = new THREE.Group();
    drawStructures(alone, [detection({ independent: true })], 30);
    // Gövde çizildi, sürekli halka YOK (kesikli halka gövdenin içindedir).
    expect(alone.children).toHaveLength(1);
    expect(alone.children[0].children[0].material.wireframe).toBe(true);
    const hostedGroup = new THREE.Group();
    drawStructures(hostedGroup, [detection({ independent: false })], 30);
    expect(hostedGroup.children).toHaveLength(2); // gövde + sürekli halka
  });

  it("bilinmeyen tür de küçük ayak izinde yassı kalır (sütun değil)", () => {
    expect(nominalHeightFor("unknown", { widthM: 0.1, lengthM: 0.3 }).heightM).toBeCloseTo(0.15, 6);
  });

  it("bilinmeyen tür ölçülen kutu kalır (büyütülmez)", () => {
    const unknown = buildStructureMesh({ shape: "unknown", widthM: 3.6, lengthM: 1.2, material: material() });
    const size = bboxOf(unknown);
    expect(size.x).toBeCloseTo(3.6, 2);
    expect(size.z).toBeCloseTo(1.2, 2);
  });

  it("ölçülen yükseklik verilirse measured işaretlenir", () => {
    expect(nominalHeightFor("grave", { heightM: 1.1 }).measured).toBe(true);
    expect(nominalHeightFor("grave", {}).measured).toBe(false);
  });
});

describe("structureTiers — tespit tür + metal imzası taşır", () => {
  it("her tespit şeklini ve (metal ise) imzasını taşır", () => {
    // 24×24 grid: arka plan 1.0 ± 0.08, çekirdek 2.2 → z yüksek ama < eşik.
    const grid = [];
    for (let gy = 0; gy < 24; gy++) {
      for (let gx = 0; gx < 24; gx++) {
        const background = 1 + ((gx + gy) % 2 === 0 ? 0.08 : -0.08);
        const inCore = gx >= 10 && gx <= 13 && gy >= 10 && gy <= 13;
        const halo = (gx >= 8 && gx <= 15 && gy >= 8 && gy <= 15) && !inCore;
        grid.push({
          gx,
          gy,
          x: (gx + 0.5) / 24,
          y: (gy + 0.5) / 24,
          magnetic: inCore ? 2.2 : halo ? 1.5 : background,
        });
      }
    }
    const detections = buildStructureDetections({
      fusionGrid: grid,
      poolSizeM: 12,
      gridRes: 24,
      sensitivityParams: { seedZ: 1.75 },
    });
    expect(detections.length).toBeGreaterThan(0);
    const metal = detections.find((d) => d.type === "metal");
    expect(metal).toBeTruthy();
    expect(typeof metal.shape).toBe("string");
    expect(metal.shapeWhy).toContain("metal tespiti");
    expect(typeof metal.metalClass).toBe("string");
    expect(metal.metalWhy.length).toBeGreaterThan(0);
    // Kuantitatif alanlar hâlâ ölçülen ayak izi (eski sözleşme bozulmadı).
    expect(metal.widthM).toBeGreaterThan(0);
    expect(metal.lengthM).toBeGreaterThan(0);
  });
});
