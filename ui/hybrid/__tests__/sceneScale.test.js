import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  DEPTH_BADGE_BOTTOM_MARGIN,
  DEPTH_BADGE_MARGIN_SHARE,
  DEPTH_BADGE_MIN_DISTANCE_M,
  DEPTH_LEVEL_BADGE_TITLE,
  depthBadgeViewPlacement,
  depthLevelBadgeLines,
  metreStep,
  metreRulerTicks,
  depthRulerTicks,
  depthLegendText,
  rulerFacing,
  facingKey,
  depthRulerCorner,
  DEPTH_SURFACE_LABEL,
  DEPTH_AXIS_LABEL,
  formatMetreLabel,
  scaleBarLengthM,
  scaleLegendText,
  marksStatusText,
  markColorFor,
  MARK_NEUTRAL_COLOR,
  DEPTH_LAYER_STEP_M,
  depthLayerLevels,
  depthLayerFor,
  formatDepthLayerText,
  depthLayerLegendText,
  depthLayerPlanes,
  depthLayerHighlightText,
  focusLevelY,
  FOCUS_LEVEL_HEIGHT_SCALE,
  WEAK_PIN_LIMIT,
  WEAK_DOT_BASE_M,
  WEAK_DOT_MIN_M,
  weakDotStyle,
  markPlan,
  SURFACE_SOURCE_LABELS,
  SURFACE_BADGE_TITLE,
  surfaceBadgeLines,
  surfaceScaleText,
  BADGE_SLOT_TOP_LEFT,
} from "../sceneScale.js";
import { billboardNdc, expectNdcInside } from "./helpers/headlessScene.js";

/**
 * Yerleşim yuvasını GERÇEK projeksiyonla ölç: plakayı verilen kameranın 
 * görüş çerçevesine yerleştir ve billboard köşelerini NDC'ye sok.
 */
function slotNdc({ cameraPosition, target, fovDeg = 45, aspect = 1.78, plateAspect = 2.28, slot }) {
  const place = depthBadgeViewPlacement({ cameraPosition, target, fovDeg, aspect, plateAspect, slot });
  if (!place) return { place: null, ndc: null };
  const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.1, 500);
  camera.position.set(cameraPosition.x, cameraPosition.y, cameraPosition.z);
  camera.lookAt(new THREE.Vector3(target.x, target.y, target.z));
  camera.updateMatrixWorld();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
  sprite.scale.set(place.widthM, place.heightM, 1);
  sprite.position.set(place.position.x, place.position.y, place.position.z);
  sprite.updateMatrixWorld();
  return { place, ndc: billboardNdc(sprite, camera) };
}

/**
 * 3B haritadaki cetvelin okunurluğu bu kurallara bağlı: adım "okunur" bir
 * değere yuvarlanır, tik konumları havuz ortasına göre dünya koordinatıdır.
 */
describe("sceneScale — 3B metre cetveli", () => {
  it("adımı boyuta göre okunur değere yuvarlar", () => {
    expect(metreStep(30)).toBe(5);
    expect(metreStep(24)).toBe(5); // 24/6 = 4 → 5 (okunur)
    expect(metreStep(10)).toBe(2);
    expect(metreStep(100)).toBe(20);
    expect(metreStep(400)).toBe(100); // en büyük seçenek
    expect(metreStep(0)).toBe(1);
    expect(metreStep(Number.NaN)).toBe(1);
  });

  it("tikleri havuz ortasına göre üretir ve havuzu tam kapsar", () => {
    const { step, ticks } = metreRulerTicks(30);
    expect(step).toBe(5);
    expect(ticks.map((t) => t.m)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(ticks.map((t) => t.offset)).toEqual([-15, -10, -5, 0, 5, 10, 15]);
    expect(ticks[0].label).toBe("0");
    expect(ticks[6].label).toBe("30");
    expect(ticks.every((t) => t.major)).toBe(true); // hepsi 5'in katı
  });

  it("adım havuzu tam bölmüyorsa son tik havuz sonunu yazar", () => {
    const { ticks } = metreRulerTicks(24);
    expect(ticks.map((t) => t.m)).toEqual([0, 5, 10, 15, 20, 24]);
    expect(ticks[5].offset).toBe(12); // 24/2 → havuz sonu +12
    expect(ticks[5].major).toBe(false);
  });

  it("geçersiz boyutta tik uydurmaz", () => {
    expect(metreRulerTicks(0).ticks).toEqual([]);
    expect(metreRulerTicks(Number.NaN).ticks).toEqual([]);
    expect(metreRulerTicks("x").ticks).toEqual([]);
  });

  it("etiketleri tam sayı/ondalık biçimde yazar", () => {
    expect(formatMetreLabel(5)).toBe("5");
    expect(formatMetreLabel(2.5)).toBe("2.5");
    expect(formatMetreLabel("x")).toBe("");
  });

  it("ölçek çubuğu ve cetvel açıklaması", () => {
    expect(scaleBarLengthM(30)).toBe(25);
    expect(scaleBarLengthM(10)).toBe(10);
    expect(scaleBarLengthM(400)).toBe(100); // üst sınır
    expect(scaleLegendText(30, 5)).toBe("Havuz 0–30 m · çizgi her 5 m");
    expect(scaleLegendText(0, 5)).toBe("");
  });

  it("derinlik cetveli yüzeyden aşağı iner (y negatif, adım aynı kuraldan)", () => {
    const { step, ticks } = depthRulerTicks(30);
    expect(step).toBe(5);
    expect(ticks.map((t) => t.depthM)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(ticks.map((t) => t.y)).toEqual([0, -5, -10, -15, -20, -25, -30]);
    expect(ticks[0].label).toBe("0");
    expect(ticks[6].label).toBe("30");
    expect(ticks.every((t) => t.major)).toBe(true);
    // Havuzu tam bölmeyen derinlikte son tik dibi yazar (24 m → 24)
    expect(depthRulerTicks(24).ticks.map((t) => t.depthM)).toEqual([0, 5, 10, 15, 20, 24]);
    expect(depthRulerTicks(24).ticks[5].y).toBe(-24);
  });

  it("cetvel yönünü kameranın çeyreğinden seçer (uzak köşe/kadraj dışı kalmaz)", () => {
    // Kamera +x/+z'de → etiketli kenarlar ve derinlik cetveli o köşede.
    expect(rulerFacing({ x: 18, z: 15 })).toEqual({ labelX: 1, labelZ: 1 });
    expect(rulerFacing({ x: -18, z: -15 })).toEqual({ labelX: -1, labelZ: -1 });
    // Eksen başına bağımsız: kamera -x/+z'de → x kenarı negatif, z kenarı pozitif.
    expect(rulerFacing({ x: -40, z: 4 })).toEqual({ labelX: -1, labelZ: 1 });
    // Bilinmeyen/eksik konumda nötr varsayılana düşer, NaN üretmez.
    expect(rulerFacing()).toEqual({ labelX: 1, labelZ: 1 });
    expect(rulerFacing({ x: Number.NaN, z: 0 })).toEqual({ labelX: 1, labelZ: 1 });
    // Anahtar yalnız gerçek yön değişiminde değişir (her karede yeniden kurulmasın).
    expect(facingKey({ labelX: -1, labelZ: 1 })).toBe("-1,1");
    expect(facingKey(rulerFacing({ x: -1, z: 1 }))).toBe(facingKey({ labelX: -1, labelZ: 5 }));
  });

  it("derinlik cetvelini YAN köşeye kurar (kamerayla havuz arasına girmesin)", () => {
    // Kamera +x/+z'de → cetvel ekran-sağ köşede (+x, −z); yakın köşe (+x, +z) olsaydı
    // tik yazıları haritanın ortasına yığılırdı.
    expect(depthRulerCorner({ labelX: 1, labelZ: 1 })).toEqual({ x: 1, z: -1 });
    expect(depthRulerCorner({ labelX: -1, labelZ: -1 })).toEqual({ x: -1, z: 1 });
    expect(depthRulerCorner({ labelX: 1, labelZ: -1 })).toEqual({ x: 1, z: 1 });
    // Yön verilmezse nötr varsayılan; her zaman geçerli bir köşe (±1).
    expect(depthRulerCorner()).toEqual({ x: 1, z: -1 });
  });

  it("derinlik cetvelinin adı okunur (hangi eksen olduğu sahnede yazılı)", () => {
    expect(DEPTH_AXIS_LABEL).toBe("derinlik (m)");
  });

  it("derinlik cetveli geçersiz dipte tik uydurmaz", () => {
    expect(depthRulerTicks(0).ticks).toEqual([]);
    expect(depthRulerTicks(Number.NaN).ticks).toEqual([]);
    expect(depthLegendText(30, 5)).toBe("Derinlik 0–30 m · çizgi her 5 m");
    expect(depthLegendText(0, 5)).toBe("");
    expect(DEPTH_SURFACE_LABEL).toBe("yüzey (0 m)");
  });

  it("işaret özeti yerleşmeyen hedefi saklamaz", () => {
    expect(marksStatusText(4, 4)).toBe("3B haritada 4 hedef işaretli (#1–#4)");
    expect(marksStatusText(3, 4)).toBe("3B haritada 3/4 hedef işaretli · 1 tanesi 3B'de çizilmiyor");
    expect(marksStatusText(0, 4)).toBe("3B haritada işaretlenen hedef yok");
    expect(marksStatusText(0, 0)).toBe("3B haritada işaretlenen hedef yok");
  });

  it("işaret özeti numarasız zayıf noktaları saklamaz (bütçe gizleme değil)", () => {
    // 31 işaret: 25 numaralı, 6'sı numarasız ışık
    expect(marksStatusText(31, 31, { pinned: 25 })).toBe(
      "3B haritada 31 hedef işaretli · 25 numaralı · 6 zayıf nokta numarasız",
    );
    // Hepsi numarasızsa da söylenir (0 numaralı demek yerine açık ifade)
    expect(marksStatusText(3, 3, { pinned: 0 })).toBe(
      "3B haritada 3 hedef işaretli · 3 zayıf nokta numarasız (ışık)",
    );
    // Yerleşmeyen hedef varsa o da yazılır
    expect(marksStatusText(31, 33, { pinned: 25 })).toBe(
      "3B haritada 31/33 hedef işaretli · 25 numaralı · 6 zayıf nokta numarasız · 2 tanesi 3B'de çizilmiyor",
    );
    // `pinned` verilmezse hepsi numaralı sayılır (eski davranış)
    expect(marksStatusText(4, 4, {})).toBe("3B haritada 4 hedef işaretli (#1–#4)");
  });

  it("zayıf nokta stili sayıyla KADEMELENİR (sınır yok, okunurluk boyuttan)", () => {
    // Seyrek sahada bugünkü görünüm korunur
    expect(weakDotStyle(0)).toEqual({ count: 0, radiusM: WEAK_DOT_BASE_M, opacity: 0.1 });
    expect(weakDotStyle(WEAK_PIN_LIMIT).radiusM).toBe(WEAK_DOT_BASE_M);
    // Yoğun sahada taban değere iner ve orada durur
    expect(weakDotStyle(240)).toEqual({ count: 240, radiusM: WEAK_DOT_MIN_M, opacity: 0.05 });
    expect(weakDotStyle(5000)).toEqual({ count: 5000, radiusM: WEAK_DOT_MIN_M, opacity: 0.05 });
    // Arada monoton küçülür (kalabalık sahada kaba yığın oluşmaz)
    const mid = weakDotStyle(132);
    expect(mid.radiusM).toBeLessThan(WEAK_DOT_BASE_M);
    expect(mid.radiusM).toBeGreaterThan(WEAK_DOT_MIN_M);
    expect(weakDotStyle(300).radiusM).toBeLessThan(mid.radiusM);
    // Bozuk girdide taban değer (uydurma büyütme yok)
    expect(weakDotStyle(Number.NaN).radiusM).toBe(WEAK_DOT_BASE_M);
    expect(weakDotStyle(-5).radiusM).toBe(WEAK_DOT_BASE_M);
  });

  it("numaralı işaret bütçesi yalnız ZAYIF kademeye uygulanır (hiçbir işaret düşmez)", () => {
    const marks = [
      { n: 1, weak: false },
      ...Array.from({ length: 30 }, (_, i) => ({ n: i + 2, weak: true })),
      { n: 32, weak: false },
    ];
    const plan = markPlan(marks);
    expect(plan.marks).toHaveLength(32); // hiçbiri düşmez
    expect(plan.pinned).toBe(2 + WEAK_PIN_LIMIT); // güçlü/orta hepsi + 24 zayıf
    expect(plan.unnumbered).toBe(30 - WEAK_PIN_LIMIT);
    // Sıra korunur ve numaralar listedekinin aynısıdır
    expect(plan.marks.map((m) => m.n)).toEqual(marks.map((m) => m.n));
    expect(plan.marks[0].pinned).toBe(true);
    expect(plan.marks[31].pinned).toBe(true); // güçlü işaret bütçeden yemez
    expect(plan.marks[WEAK_PIN_LIMIT].pinned).toBe(true); // bütçenin son zayıfı
    expect(plan.marks[WEAK_PIN_LIMIT + 1].pinned).toBe(false); // bütçe doldu
    // Boş/bozuk girdi
    expect(markPlan()).toEqual({ marks: [], pinned: 0, unnumbered: 0 });
    expect(markPlan([{ n: 1 }]).marks[0].pinned).toBe(true); // kademesiz işaret numaralı
  });

  it("kaynak ↔ işaret rengi eşlemesi", () => {
    expect(markColorFor("ELIC")).toBe("#7ec8e8");
    expect(markColorFor("CSV")).toBe("#eab308");
    expect(markColorFor("füzyon")).toBe("#3edc8c");
    expect(markColorFor("bilinmeyen")).toBe(MARK_NEUTRAL_COLOR);
  });
});

/**
 * Derinlik katmanları (her 5 m'de bir yatay düzlem): seviyeler eksen dibini
 * aşmaz, katman eşlemesi panel/kart ile aynı sınırları söyler.
 */
describe("sceneScale — derinlik katmanları", () => {
  it("katman aralığı derinlik ekseninin okunur adımıdır (tek kaynak)", () => {
    expect(DEPTH_LAYER_STEP_M).toBe(5);
  });

  it("eksen dibine kadar 5 m'lik seviyeler üretir", () => {
    const ten = depthLayerLevels(10);
    expect(ten.count).toBe(2);
    expect(ten.levels.map((l) => l.depthM)).toEqual([5, 10]);
    // Sahne Y'si negatiftir: düzlem yüzeyin ALTINA iner.
    expect(ten.levels.map((l) => l.y)).toEqual([-5, -10]);

    const thirty = depthLayerLevels(30);
    expect(thirty.count).toBe(6);
    expect(thirty.levels.map((l) => l.depthM)).toEqual([5, 10, 15, 20, 25, 30]);
  });

  it("son katman eksenin dibini AŞMAZ (uydurma düzlem yok)", () => {
    expect(depthLayerLevels(12).levels.map((l) => l.depthM)).toEqual([5, 10]);
    expect(depthLayerLevels(4).levels.map((l) => l.depthM)).toEqual([]);
    expect(depthLayerLevels(0).count).toBe(0);
    expect(depthLayerLevels(Number.NaN).levels).toEqual([]);
    // Adım geçersizse katman üretilmez (sessiz varsayılan yok).
    expect(depthLayerLevels(30, { stepM: 0 }).count).toBe(0);
  });

  it("ölçülen derinliği katmana çevirir", () => {
    expect(depthLayerFor(7.3)).toEqual({ index: 1, fromM: 5, toM: 10, label: "5–10 m" });
    expect(depthLayerFor(0).label).toBe("0–5 m");
    expect(depthLayerFor(10).label).toBe("10–15 m");
    expect(formatDepthLayerText(2.6)).toBe("0–5 m katmanı");
  });

  it("derinlik yoksa katman iddia etmez", () => {
    expect(depthLayerFor(null)).toBe(null);
    expect(depthLayerFor(undefined)).toBe(null);
    expect(depthLayerFor(-3)).toBe(null);
    expect(formatDepthLayerText(null)).toBe("katman belirsiz");
  });

  it("katman açıklaması kaç düzlem çizileceğini söyler", () => {
    expect(depthLayerLegendText(10)).toBe("Derinlik katmanları her 5 m · 2 düzlem (0–10 m)");
    expect(depthLayerLegendText(12)).toBe("Derinlik katmanları her 5 m · 2 düzlem (0–12 m)");
    expect(depthLayerLegendText(0)).toBe("");
    expect(depthLayerLegendText(Number.NaN)).toBe("");
  });

  it("obje seçilince katmanını ÇEVRELEYEN düzlemleri seçer", () => {
    // 7.3 m → 5–10 m katmanı: iki sınır düzlemi de vurgulanır.
    expect(depthLayerPlanes(7.3, [5, 10, 15, 20])).toEqual({
      layer: { index: 1, fromM: 5, toM: 10, label: "5–10 m" },
      planes: [5, 10],
    });
    expect(depthLayerPlanes(2.6, [5, 10]).planes).toEqual([5]);
    expect(depthLayerPlanes(23.4, [5, 10, 15, 20, 25]).planes).toEqual([20, 25]);
  });

  it("var olmayan düzlem uydurmaz, derinlik yoksa katman da yok", () => {
    // 0 m yüzeyin kendisidir; 0–5 m katmanında yalnız gerçekten çizilen düzlem sorulur.
    expect(depthLayerPlanes(3, []).planes).toEqual([]);
    expect(depthLayerPlanes(3, [5, 10]).planes).toEqual([5]);
    expect(depthLayerPlanes(3, [5, 10, 15]).planes).toEqual([5]);
    expect(depthLayerPlanes(null, [5, 10])).toBe(null);
    expect(depthLayerPlanes(Number.NaN, [5, 10])).toBe(null);
  });

  it("vurgu metni katmanı ve düzlemleri yazar", () => {
    expect(depthLayerHighlightText(7.3, [5, 10, 15])).toBe("5–10 m katmanı · 5 m, 10 m düzlemleri vurgulandı");
    expect(depthLayerHighlightText(2.6, [5, 10])).toBe("0–5 m katmanı · 5 m düzlemleri vurgulandı");
    expect(depthLayerHighlightText(3, [])).toBe("0–5 m katmanı · sınırda çizili düzlem yok");
    expect(depthLayerHighlightText(null, [5])).toBe("derinlik belirsiz — katman yok");
  });

  it("odak yüksekliği obje derinliğine iner, derinlik yoksa mevcut y korunur", () => {
    expect(focusLevelY(8.1)).toBe(-8.1);
    expect(focusLevelY(0)).toBe(-0);
    // Derinlik ölçülmediyse kamera uydurma derinliğe indirilmez.
    expect(focusLevelY(null, -3.4)).toBe(-3.4);
    expect(focusLevelY(undefined, -3.4)).toBe(-3.4);
    expect(focusLevelY(Number.NaN, -3.4)).toBe(-3.4);
    expect(focusLevelY(-5, -2)).toBe(-2);
  });

  it("odak bakışı hizada kalır (üstten bakan kamera derinliği göstermez)", () => {
    expect(FOCUS_LEVEL_HEIGHT_SCALE).toBeGreaterThan(0);
    expect(FOCUS_LEVEL_HEIGHT_SCALE).toBeLessThan(0.3);
  });
});

/**
 * Kameraya bağlı DERİNLİK HİZASI künyesi: obje odak uçuşu kamerayı objenin
 * derinlik hizasına indirir ve yüzey cetveli/künyesi kadraj dışında kalır;
 * operatör "hangi katman, hangi iki düzlem arasında, kaç metre?" sorusunu bu
 * plakadan okur. Yerleşim kameranın GÖRÜŞ ÇERÇEVESİNDE sabit bir yuvadır
 * (açısal boyut sabit) — kullanıcı kararı: "hep okunur kalsın".
 */
describe("sceneScale — derinlik hizası künyesi (kameraya bağlı plaka)", () => {
  it("ölçülen derinliği, katmanı ve sınır düzlemlerini yazar", () => {
    const model = depthLevelBadgeLines({ depthM: 7, planeDepths: [5, 10, 15, 20] });
    expect(model.title).toBe(DEPTH_LEVEL_BADGE_TITLE);
    expect(model.lines[0]).toBe(DEPTH_LEVEL_BADGE_TITLE);
    expect(model.lines[1]).toBe("ölçülen derinlik 7 m");
    expect(model.lines[2]).toBe("katman 5–10 m");
    expect(model.lines[3]).toBe("düzlemler 5 m · 10 m");
    expect(model.lines).toHaveLength(4);
    expect(model.planes).toEqual([5, 10]);
    expect(model.depthM).toBe(7);
  });

  it("derinlik ÖLÇÜLMEDİYSE künye üretilmez (katman/sınır uydurulmaz)", () => {
    for (const depthM of [null, undefined, "", "x", Number.NaN, -3]) {
      expect(depthLevelBadgeLines({ depthM, planeDepths: [5, 10] }), `depthM=${String(depthM)}`).toBeNull();
    }
    // 0 m geçerlidir (yüzeydeki obje) ve kendi katmanını yazar.
    expect(depthLevelBadgeLines({ depthM: 0 }).lines[2]).toBe("katman 0–5 m");
  });

  it("sınırda çizili düzlem yoksa bunu söyler; gizli katmanı yazar (zorla göstermez)", () => {
    // 0–5 m katmanının alt sınırı YÜZEYDİR (çizili düzlem değil): 5 m düzlemi
    // çizilmemişse sınırı okuyacak düzlem yok — bu dürüstçe söylenir.
    expect(depthLevelBadgeLines({ depthM: 3, planeDepths: [10, 15] }).lines[3]).toBe(
      "sınırda çizili düzlem yok",
    );
    // Katmanın sınırında çizili düzlem VARSA onlar yazılır (3 m → 5 m düzlemi).
    expect(depthLevelBadgeLines({ depthM: 3, planeDepths: [5, 10] }).lines[3]).toBe("düzlemler 5 m");
    const hidden = depthLevelBadgeLines({ depthM: 7, planeDepths: [5, 10], layersVisible: false });
    expect(hidden.lines.at(-1)).toBe("düzlemler gizli (🗂)");
    // Gizli olsa da sınırlar bildirilir: bilgi düzlem ÇİZİMİNE bağlı değildir.
    expect(hidden.planes).toEqual([5, 10]);
  });

  it("plaka her görünüm oranında/fov'da kadraj İÇİNDE ve ekranın sağ-altında", () => {
    const cameraPosition = { x: -4.8, y: -5.85, z: -1.32 };
    const target = { x: -12, y: -7, z: -9 };
    for (const [fovDeg, aspect] of [[45, 1.78], [45, 1.33], [60, 0.75], [45, 3]]) {
      const context = `fov ${fovDeg} · oran ${aspect}`;
      const { place, ndc } = slotNdc({ cameraPosition, target, fovDeg, aspect });
      expect(place, context).toBeTruthy();
      expectNdcInside(ndc, context);
      // Yuva plakanın KENDİ boyundan türetilir: alt kenar taban payında,
      // sağ kenar yan payında — sabit "aşağı kayma" yok.
      expect(ndc.y[0], `${context} · plaka tabanı`).toBeCloseTo(-(1 - DEPTH_BADGE_BOTTOM_MARGIN), 6);
      expect(ndc.x[1], `${context} · plaka sağı`).toBeCloseTo(1 - DEPTH_BADGE_MARGIN_SHARE, 6);
      // Ekran ortasının (bakılan obje) sağında durur: objeyi örtmez.
      expect(ndc.x[0], `${context} · plaka sol kenarı`).toBeGreaterThan(0.2);
    }
  });

  it("açısal boyut sabittir: kamera uzaklaşınca plaka ölçekle birlikte büyür", () => {
    const target = { x: -12, y: -7, z: -9 };
    const near = depthBadgeViewPlacement({ cameraPosition: { x: 0, y: 0, z: 0 }, target });
    const far = depthBadgeViewPlacement({ cameraPosition: { x: -200, y: -100, z: 100 }, target });
    expect(near.widthM).toBeGreaterThan(0);
    expect(near.widthM / near.distanceM).toBeCloseTo(far.widthM / far.distanceM, 6);
    expect(near.heightM / near.distanceM).toBeCloseTo(far.heightM / far.distanceM, 6);
  });

  it("bakış yönü tanımsızsa konum uydurmaz; çok yakında taban mesafeyi uygular", () => {
    // Kamera hedefle çakışık: yön yok → null (plaka önceki yerinde kalır).
    expect(
      depthBadgeViewPlacement({ cameraPosition: { x: 1, y: 2, z: 3 }, target: { x: 1, y: 2, z: 3 } }),
    ).toBeNull();
    expect(depthBadgeViewPlacement({ cameraPosition: null, target: { x: 0, y: 0, z: 0 } })).toBeNull();
    const tiny = depthBadgeViewPlacement({
      cameraPosition: { x: 0, y: 0, z: 0 },
      target: { x: 0, y: 0, z: 0.1 },
    });
    expect(tiny.distanceM).toBeCloseTo(DEPTH_BADGE_MIN_DISTANCE_M, 6);
  });

  it("kademe künyesi SOL-ÜST yuvada: aynı pay, karşı köşe (kadraj içinde)", () => {
    const cameraPosition = { x: -4.8, y: -5.85, z: -1.32 };
    const target = { x: -12, y: -7, z: -9 };
    for (const [fovDeg, aspect] of [[45, 1.78], [45, 1.33], [60, 0.75], [45, 3]]) {
      const context = `fov ${fovDeg} · oran ${aspect}`;
      const { place, ndc } = slotNdc({ cameraPosition, target, fovDeg, aspect, slot: BADGE_SLOT_TOP_LEFT });
      expect(place, context).toBeTruthy();
      expectNdcInside(ndc, context);
      // Ayna köşe: sol ve ÜST kenar aynı payda durur (yuva plakanın kendi
      // boyundan türetilir — sabit kayma yok).
      expect(ndc.x[0], `${context} · plaka solu`).toBeCloseTo(-(1 - DEPTH_BADGE_MARGIN_SHARE), 6);
      expect(ndc.y[1], `${context} · plaka tepesi`).toBeCloseTo(1 - DEPTH_BADGE_BOTTOM_MARGIN, 6);
      // Derinlik künyesinin (sağ-alt) yuvasına taşmaz: ekranın sol yarısında.
      expect(ndc.x[1], `${context} · plaka sağı`).toBeLessThan(0.1);
    }
    // Varsayılan yuva DEĞİŞMEDİ: yuvasız çağrı derinlik künyesini sağ-altta tutar.
    const base = slotNdc({ cameraPosition, target });
    expect(base.ndc.x[1]).toBeCloseTo(1 - DEPTH_BADGE_MARGIN_SHARE, 6);
    expect(base.ndc.y[0]).toBeCloseTo(-(1 - DEPTH_BADGE_BOTTOM_MARGIN), 6);
  });
});

/**
 * Sahne içi manyetik yüzey künyesi: operatör 3B'ye bakarken hangi yüzeyi
 * (kaynak) hangi ölçekle gördüğünü okuyabilmeli. Sayı uydurulmaz: kaynak/
 * ölçü okunamıyorsa etiket üretilmez ya da "ölçek bilinmiyor" denir.
 */
describe("sceneScale — sahne içi yüzey künyesi", () => {
  it("kaynak adlarını ve başlığı taşır", () => {
    expect(SURFACE_BADGE_TITLE).toBe("Manyetik yüzey");
    expect(SURFACE_SOURCE_LABELS.elic).toContain("ELIC");
    expect(SURFACE_SOURCE_LABELS.fusion).toContain("füzyon");
  });

  it("ELIC yüzeyi için kaynak · hücre · çerçeve · ÖLÇEK satırlarını yazar", () => {
    const badge = surfaceBadgeLines({
      source: "elic",
      filled: 256,
      extent: { widthM: 30, lengthM: 20 },
      frame: { widthM: 15, lengthM: 10 },
    });
    expect(badge.title).toBe("🧲 Manyetik yüzey · ELIC görüntü grid'i");
    expect(badge.lines).toEqual([
      "🧲 Manyetik yüzey · ELIC görüntü grid'i",
      "256 hücre · çerçeve 15 × 10 m",
      "harita 30 × 20 m → ölçek ×0.5 / ×0.5",
    ]);
  });

  it("harita = çerçeve ise ×1 der (uydurma ölçek yazmaz)", () => {
    const badge = surfaceBadgeLines({ source: "elic", filled: 512, extent: 24, frame: 24 });
    expect(badge.scaleText).toBe("harita 24 × 24 m → ölçek ×1");
  });

  it("füzyon yüzeyinde kaynak ölçüsü VERİ sınırlarıdır (metin farklı söyler)", () => {
    const badge = surfaceBadgeLines({
      source: "fusion",
      filled: 900,
      extent: { widthM: 100, lengthM: 26.6 },
      frame: { widthM: 30, lengthM: 30 },
    });
    expect(badge.title).toContain("füzyon grid'i");
    expect(badge.scaleText).toBe("veri 100 × 26.6 m → ölçek ×0.3 / ×1.13");
  });

  it("ölçü okunamıyorsa ölçek uydurmaz, sebebini yazar", () => {
    expect(surfaceScaleText({ source: "fusion", filled: 10, extent: null, frame: 30 }))
      .toBe("ölçek bilinmiyor (kaynak ölçüsü okunamadı)");
    expect(surfaceScaleText({ source: "elic", extent: 30, frame: null }))
      .toBe("harita 30 × 30 m · ölçek bilinmiyor (kaynak ölçüsü okunamadı)");
  });

  it("hazır ölçek verilirse onu kullanır (yeniden türetmez)", () => {
    expect(surfaceScaleText({
      source: "elic", extent: { widthM: 24, lengthM: 24 }, frame: 24, scaleX: 2, scaleZ: 2,
    })).toBe("harita 24 × 24 m → ölçek ×2 / ×2");
  });

  it("kaynak/hücre yoksa etiket ÜRETİLMEZ (yüzey var denmez)", () => {
    expect(surfaceBadgeLines({ source: "elic", filled: 0, extent: 24, frame: 24 })).toBe(null);
    expect(surfaceBadgeLines({ source: "bilinmeyen", filled: 10, extent: 24, frame: 24 })).toBe(null);
    expect(surfaceBadgeLines({ filled: 10 })).toBe(null);
    expect(surfaceBadgeLines()).toBe(null);
  });

  it("ısı görünümü açıkken ÖLÇÜLEN destek aralığını yazar, kapalıyken satır yok", () => {
    const base = { source: "elic", filled: 256, extent: 24, frame: 24 };
    const off = surfaceBadgeLines({ ...base, heat: { active: false, summary: { min: 1, max: 9 } } });
    expect(off.heatText).toBe("");
    expect(off.lines.some((line) => line.includes("ısı"))).toBe(false);
    // Görünüm kapalıyken renk nT'yi okutur — destek iddiası ÜRETİLMEZ.
    expect(surfaceBadgeLines(base).lines).toHaveLength(3);

    const on = surfaceBadgeLines({ ...base, heat: { active: true, summary: { min: 1, max: 9 } } });
    expect(on.heatText).toBe("🔆 ısı: destek 1–9 ölçüm");
    // Renk anahtarı uçları ölçülen değerlerdir (rampa çizimi `targetMarks`).
    expect(on.ramp).toEqual({ low: "1", high: "9" });
    expect(off.ramp).toBe(null);
    expect(on.lines).toEqual([
      "🧲 Manyetik yüzey · ELIC görüntü grid'i",
      "256 hücre · çerçeve 24 × 24 m",
      "harita 24 × 24 m → ölçek ×1",
      "🔆 ısı: destek 1–9 ölçüm",
    ]);

    // Desteği okunamayan yüzeyde sayı UYDURULMAZ (renk anahtarı da yok).
    const unknown = surfaceBadgeLines({ ...base, heat: { active: true, summary: null } });
    expect(unknown.heatText).toBe("🔆 ısı: destek ölçülemedi (ölçüm sayısı yok)");
    expect(unknown.ramp).toBe(null);
  });
});
