import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { applyTierVisibility, retierSceneStructures, runUnifiedAnalysis } from "../unifiedAnalysis.js";
import { TIER_KEYS, tierKeyFor } from "../tierFilter.js";
import {
  MASK_BACKGROUND,
  MASK_MATCHED,
  MASK_REJECTED,
  MASK_STRIP,
  maskRowText,
  rejectedClusters,
  rejectedReasonText,
} from "../sourceMask.js";
import {
  clearHybridStage,
  flushFrames,
  installDomStubs,
  makeHybridStage,
  restoreDomStubs,
} from "./helpers/headlessScene.js";
import { installPixelCanvas, syntheticImage } from "./helpers/syntheticElicImage.js";

/**
 * tierBucketsAnalysis.test.js — KADEME KOVALARININ ÜRETİM YOLU.
 *
 * Neden ayrı test: kademe süzgecinin kararı saf modülde (`tierFilter.test.js`),
 * panel çıktısı ve sahne grubu görünürlüğü ayrı ölçülür (`objectListScope` ·
 * `weakPointMarkers`) — ama tespitleri kovalara YERLEŞTİREN yol
 * (`unifiedAnalysis.runUnifiedAnalysis` → `createTierBuckets` +
 * `drawStructuresByTier`) yalnız gerçek analizde koşar. Kova kurulumu kırılırsa
 * paneldeki süzgeç düğmesi hiçbir şeyi gizleyemezdi ve bu yalnız uygulamada
 * fark edilirdi.
 *
 * Ölçülen sözleşme:
 *   1. Analiz sahnesi `unifiedTiers` kökünü ve üç kovayı (güçlü · orta · zayıf)
 *      kurar; kovalar `votexLayer` ETİKETİ TAŞIMAZ (dünya görünürlüğü onları
 *      ezmemeli).
 *   2. Her çizilen nesne KENDİ kovasındadır (eşleme `tierFilter.tierKeyFor`;
 *      kademesi olmayan ölçülü ELIC yapısı \"orta\" kovasına girer) ve
 *      `userData.structure` referansını taşır — liste satırı mesh'i böyle bulur.
 *   3. Süzgeç yalnız kova görünürlüğünü değiştirir: mesh'ler SAHNEDE KALIR
 *      (silme yok), geri açılınca aynı nesneler çizilir.
 *   4. ÖLÇÜLÜ tespitler çubuk oynatılınca KOVA DEĞİŞTİRİR (`retierSceneStructures`):
 *      analiz tekrar koşmaz, mesh silinmez, DÜNYA KONUMU ve kadraj değişmez;
 *      kapalı kovaya taşınan tespit görünmez kalır (süzgeç tercihi ezilmez).
 *
 * Girdi SENTETİKTİR (Proton ELIC ekranı taklidi): sol LUT şeridi kırmızı→mavi,
 * zemin yeşil, anomaliler farklı tonlarda. Ölçüm konusu tespitlerin doğruluğu
 * DEĞİL, tespitlerin hangi kovaya çizildiğidir.
 */

let image = null;

beforeEach(() => {
  installDomStubs();
  image = syntheticImage();
  installPixelCanvas(image);
});

afterEach(() => {
  flushFrames(4, performance.now() + 5000);
  clearHybridStage();
  restoreDomStubs();
  image = null;
});

/** Ölçülü ELIC yapıları (plan koordinatı cx/cy) + 30 × 30 m çerçeve. */
async function analyse() {
  const stage = makeHybridStage({ width: 960, height: 540 });
  const result = await runUnifiedAnalysis({
    image,
    csvPoints: [],
    options: {
      scene: stage.scene,
      frameWidthM: 30,
      frameLengthM: 30,
      poolSizeM: 30,
      // ÖLÇÜLÜ yapılar üç kademeye dağılsın: güven 0.9 → güçlü, 0.5 → orta,
      // 0.3 → zayıf (`sensitivity.measuredTier`, %50 eşikleri).
      elicStructures: {
        chambers: [
          { cx: 0.4, cy: 0.6, widthM: 4, lengthM: 3, topFromSurfaceM: 3, confidence: 0.9 },
          { cx: 0.2, cy: 0.2, widthM: 3, lengthM: 3, topFromSurfaceM: 4, confidence: 0.5 },
          { cx: 0.9, cy: 0.2, widthM: 3, lengthM: 3, topFromSurfaceM: 5, confidence: 0.3 },
        ],
        metals: [{ cx: 0.7, cy: 0.3, spreadM: 2, depthFromSurfaceM: 2, confidence: 0.6 }],
      },
      elicExtent: { widthM: 30, lengthM: 30 },
    },
  });
  return { stage, result, host: stage.scene.getObjectByName("unifiedTiers") };
}

describe("kademe kovaları — üretim yolu (runUnifiedAnalysis)", () => {
  it("analiz üç kovayı kurar; kovalar katman etiketi taşımaz", async () => {
    const { host } = await analyse();
    expect(host).toBeTruthy();
    expect(host.children.map((c) => c.userData.tierKey)).toEqual([...TIER_KEYS]);
    expect(host.children.map((c) => c.name)).toEqual(TIER_KEYS.map((k) => `unifiedTier:${k}`));
    // `votexLayer` verilseydi dünya görünürlüğü (`applyLayerVisibility`) kova
    // görünürlüğünü süzgeç kararından bağımsız yazardı.
    expect(host.userData.votexLayer).toBeUndefined();
    expect(host.children.every((c) => c.userData.votexLayer === undefined)).toBe(true);
  });

  it("her çizilen nesne kendi kovasında; ölçülü ELIC yapısı ÖLÇÜLEN kademesine girer", async () => {
    const { host, result } = await analyse();
    const drawn = host.children.flatMap((bucket) =>
      bucket.children
        // Gövde türe göre Mesh ya da Group olabilir (`structureMeshes`);
        // "çizilen tespit" işareti `userData.drawn`dır.
        .filter((c) => c.userData?.drawn)
        .map((mesh) => ({ bucket: bucket.userData.tierKey, mesh })),
    );
    expect(drawn.length).toBe(result.elicDrawn);
    expect(drawn.length).toBeGreaterThan(0);
    for (const { bucket, mesh } of drawn) {
      expect(bucket).toBe(tierKeyFor(mesh.userData.drawn));
      // Liste satırı sahne mesh'ini REFERANSLA bulur ("3B'de odakla" yolu).
      expect(Boolean(mesh.userData.structure)).toBe(true);
    }
    // Ölçülü yapıların kovası kanıttan gelir ("hepsi orta" değil): üç güven
    // değeri üç ayrı kovaya düşer — sahne, liste ile aynı kararı okur.
    const bucketsOfElic = drawn
      .filter(({ mesh }) => mesh.userData.drawn.source === "ELIC")
      .map(({ bucket }) => bucket)
      .sort();
    expect(bucketsOfElic).toEqual(["candidate", "candidate", "confirmed", "noise"]);
  });

  it("kaynak maskesi üretim yolunda dolar: eşleşen / eşik dışı / zemin / şerit", async () => {
    const { result } = await analyse();
    const counts = result.imageStats?.maskCounts;
    expect(counts).toBeTruthy();
    // Görüntünün TAMAMI sınıflanır (ölçüm dışı piksel maskesiz kalmaz).
    expect(counts.total).toBe(160 * 160);
    expect(counts.matched + counts.rejected + counts.background + counts.strip + counts.other).toBe(counts.total);
    // Yeşil zemin sayılır, taranan harita pikseli var, şerit ayrı durur.
    expect(counts.background).toBeGreaterThan(0);
    expect(counts.matched + counts.rejected).toBeGreaterThan(0);
    expect(counts.strip).toBeGreaterThan(0);
    // Maske dizisi görüntüyle aynı boyutta ve panel satırı bundan üretilebiliyor.
    expect(result.sourceMask.width).toBe(160);
    expect(result.sourceMask.height).toBe(160);
    expect(result.sourceMask.data.length).toBe(160 * 160);
    const row = maskRowText(counts, { matchThreshold: result.sensitivityParams?.matchThreshold });
    expect(row).toContain("kaynak maskesi:");
    expect(row).toContain("şerit");
    // Sınıflar piksel dizisinde GÖRÜLÜR: yeşil alan zemin, LUT şeridi şerit.
    const at = (x, y) => result.sourceMask.data[y * 160 + x];
    expect(at(5, 80)).toBe(MASK_STRIP);
    const seen = new Set();
    for (let y = 0; y < 160; y += 4) for (let x = 0; x < 160; x += 4) seen.add(at(x, y));
    expect(seen.has(MASK_BACKGROUND)).toBe(true);
    expect(seen.has(MASK_MATCHED) || seen.has(MASK_REJECTED)).toBe(true);
  });

  it("eşik dışı pikseller ÖLÇÜLEN gerekçeyle kümelenir (üretim yolu)", async () => {
    // Kendi sentetik ekranı: koyu blok (parlaklık farkı baskın) + gri blok
    // (doygunluk farkı baskın). İki blok ayrı TON bandına düşecek şekilde
    // tonları ayrıldı; geri kalan pikseller yeşil zemin/şerit.
    const w = 160;
    const h = 160;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const t = y / (h - 1);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (x < 20) {
          data[i] = Math.round(255 * (1 - t));
          data[i + 1] = 0;
          data[i + 2] = Math.round(255 * t);
        } else {
          data[i] = 0;
          data[i + 1] = 255;
          data[i + 2] = 0;
        }
        data[i + 3] = 255;
      }
    }
    const paint = (x0, y0, bw, bh, rgb) => {
      for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) {
        const i = (y * w + x) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    };
    // ÖLÇÜLEN gerçek: bu metrikte (hsvDist) tek başına TON ve DOYGUNLUK farkı
    // eşiği aşabilir; saf parlaklık farkı asla (en büyük katkısı 0.35 < 0.375)
    // — bu yüzden bloklar ton/doygunluk baskın seçildi, "koyu" ikinci eksen olur.
    paint(40, 40, 30, 30, [0, 30, 0]); // koyu yeşil: ton farkı baskın (yeşil bandı)
    paint(100, 100, 20, 20, [150, 150, 150]); // gri: doygunluk farkı baskın (kırmızı bandı)

    const darkImage = { naturalWidth: w, naturalHeight: h, width: w, height: h, data };
    // Tuval taklidi GÖRÜNTÜYÜ bu testin verisinden okumalı (beforeEach standart
    // sentetik görüntüyü bağlıyor).
    installPixelCanvas(darkImage);
    const stage = makeHybridStage({ width: 960, height: 540 });
    const result = await runUnifiedAnalysis({
      image: darkImage,
      csvPoints: [],
      options: { scene: stage.scene, frameWidthM: 30, frameLengthM: 30, poolSizeM: 30 },
    });

    // Sayım ile profil AYNI geçişten: profil tüm eşik dışı pikselleri kapsar.
    expect(result.maskCounts.rejected).toBe(900 + 400);
    expect(result.rejectedProfile.total).toBe(result.maskCounts.rejected);
    expect(result.rejectedProfile.unclassified).toBe(0);

    const clusters = rejectedClusters(result.rejectedProfile, { limit: 3 });
    expect(clusters.map((c) => c.name)).toEqual(["yeşil", "kırmızı"]);
    expect(clusters.map((c) => c.count)).toEqual([900, 400]);
    expect(clusters[0].share).toBeCloseTo(900 / 1300);
    // Gerekçe ÖLÇÜLÜR: koyu yeşil TON farkıyla (ikinci eksen parlaklık),
    // gri DOYGUNLUK farkıyla (şerit tam doygun, örnek tam gri).
    expect(clusters[0].causeText).toContain("komşu ton");
    expect(clusters[0].causeText).toContain("koyu");
    expect(clusters[1].causeText).toBe("1.00 soluk");

    const text = rejectedReasonText(result.rejectedProfile);
    expect(text).toContain("eşik dışı kümeleri (en sık neden →): yeşil 900 px (%69");
    expect(text).toContain("kırmızı 400 px (%31"); // 400/1300 = %30,77 → %31
    expect(text).toBe(
      "eşik dışı kümeleri (en sık neden →): yeşil 900 px (%69) · 126° komşu ton · 0.80 koyu · "
      + "kırmızı 400 px (%31) · 1.00 soluk",
    );
    // Kart satırı maskeyle çelişmez: sayılan eşik dışı = kümelerin toplamı.
    const row = maskRowText(result.maskCounts, { matchThreshold: result.sensitivityParams?.matchThreshold });
    expect(row).toContain("eşik dışı 1.300");
  });

  it("süzgeç kovayı gizler, mesh'leri silmez; geri açılınca aynı nesneler çizilir", async () => {
    const { stage, host } = await analyse();
    const candidate = host.getObjectByName("unifiedTier:candidate");
    const before = candidate.children.length;
    const firstMesh = candidate.children[0];

    const off = applyTierVisibility(stage.scene, { candidate: false });
    expect(off.applied).toBe(TIER_KEYS.length);
    expect(off.hiddenTiers).toEqual(["candidate"]);
    expect(candidate.visible).toBe(false);
    // Silme yok: aynı çocuklar (mesh + halka) yerinde duruyor.
    expect(candidate.children).toHaveLength(before);
    expect(candidate.children[0]).toBe(firstMesh);

    applyTierVisibility(stage.scene, null);
    expect(candidate.visible).toBe(true);
    expect(candidate.children[0]).toBe(firstMesh);
  });

  it("çubuk oynatılınca ÖLÇÜLÜ tespitler kova değiştirir — konum ve kadraj sabit", async () => {
    const { stage, host } = await analyse();
    // Çizilen ÖLÇÜLÜ tespitler (kaynağı ELIC): her biri kendi kovasında.
    const drawn = host.children.flatMap((bucket) =>
      bucket.children
        .filter((child) => child.isMesh && child.userData?.drawn?.source === "ELIC")
        .map((mesh) => ({ bucketKey: bucket.userData.tierKey, mesh })),
    );
    expect(drawn.length).toBeGreaterThan(0);
    const totalBefore = host.children.reduce((n, bucket) => n + bucket.children.length, 0);
    const worlds = drawn.map(({ mesh }) => mesh.getWorldPosition(new THREE.Vector3()));
    const cameraBefore = state.camera.position.clone();

    // %0: "orta ↔ zayıf" sınırı 0.8'e çıkar → ölçülü tespitlerin hepsi zayıfa kayar.
    const assignments = drawn.map(({ mesh }) => ({ ref: mesh.userData.structure, tier: "noise" }));
    const refs = new Set(assignments.map((a) => a.ref));
    // Taşınacak parçalar MESH başına sayılır (bir yapı gövde + halka ile birden
    // çok çocuk olabilir) — beklenen sayı ölçümden türetilir, uydurulmaz.
    const carriers = host.children
      .flatMap((bucket) => bucket.children)
      .filter((child) => refs.has(child.userData?.structure));
    expect(carriers.length).toBeGreaterThan(0);
    const noise = host.getObjectByName("unifiedTier:noise");
    // Zaten hedef kovada olan tespit YENİDEN taşınmaz (boşa iş yok).
    const alreadyThere = carriers.filter((child) => child.parent === noise).length;

    const moved = retierSceneStructures(stage.scene, assignments);

    expect(moved.scanned).toBe(carriers.length);
    expect(moved.moved).toBe(carriers.length - alreadyThere);
    for (const child of carriers) expect(child.parent).toBe(noise);
    for (const { mesh } of drawn) expect(mesh.parent).toBe(noise);
    // SİLME YOK: toplam çocuk sayısı aynı, dünya konumları birebir korunur.
    expect(host.children.reduce((n, bucket) => n + bucket.children.length, 0)).toBe(totalBefore);
    drawn.forEach(({ mesh }, i) => {
      expect(mesh.getWorldPosition(new THREE.Vector3()).distanceTo(worlds[i])).toBe(0);
    });
    // KADRAJ KIPIRDAMAZ: kovalar katman kökünün içinde, kamera kararı değişmez.
    expect(state.camera.position.distanceTo(cameraBefore)).toBe(0);

    // Süzgeç tercihi EZİLMEZ: kapalı kovaya taşınan tespit görünmez kalır,
    // mesh sahnede durmaya devam eder (gizleme ≠ silme).
    applyTierVisibility(stage.scene, { noise: false });
    const target = host.getObjectByName("unifiedTier:candidate");
    const one = assignments[0].ref;
    const oneCarriers = noise.children.filter((c) => c.userData?.structure === one).length;
    const again = retierSceneStructures(stage.scene, [{ ref: one, tier: "candidate" }]);
    expect(again.moved).toBe(oneCarriers);
    expect(again.moved).toBeGreaterThan(0);
    const movedMesh = target.children.find((c) => c.userData?.structure === one);
    expect(Boolean(movedMesh)).toBe(true);
    expect(noise.visible).toBe(false);
    expect(target.visible).toBe(true);
    // Bilinmeyen referans / boş atama hiçbir şeyi oynatmaz (uydurma taşıma yok).
    expect(retierSceneStructures(stage.scene, [{ ref: { bilinmeyen: true }, tier: "noise" }]))
      .toEqual({ scanned: 0, moved: 0 });
    expect(retierSceneStructures(stage.scene, []).moved).toBe(0);
    expect(retierSceneStructures(null, assignments).moved).toBe(0);
  });
});
