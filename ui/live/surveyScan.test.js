import { describe, expect, it } from "vitest";
import {
  createSurvey,
  markCorner,
  fourthCorner,
  surveyBox,
  surveyCornerPoints,
  surveyBarText,
  navigationInstruction,
  poseAgeMs,
  surveyCardView,
  POSE_MAX_AGE_MS,
} from "./surveyScan.js";

const NOW = 1_000_000;
const fresh = (x, y, headingDeg = 0) => ({ x, y, headingDeg, tsMs: NOW });

describe("markCorner — sıra ve indeks", () => {
  it("köşe 1 ve 2 sırayla kabul edilir", () => {
    let s = createSurvey();
    let r = markCorner(s, 1, fresh(0, 0), NOW);
    expect(r.ok).toBe(true);
    r = markCorner(r.survey, 2, fresh(10, 0), NOW);
    expect(r.ok).toBe(true);
    expect(r.survey.corners.map((c) => c.index)).toEqual([1, 2]);
  });

  it("sıra dışı indeks reddedilir ve oturum değişmez", () => {
    const s = createSurvey();
    const r = markCorner(s, 2, fresh(10, 0), NOW);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/1\. köşe/);
    expect(r.survey).toBe(s);
  });

  it("4. köşe işaretlenemez (hesaplanır)", () => {
    const s = createSurvey();
    const r = markCorner(s, 4, fresh(0, 0), NOW);
    expect(r.ok).toBe(false);
    expect(r.survey).toBe(s);
  });

  it("0 veya tanımsız indeks reddedilir", () => {
    expect(markCorner(createSurvey(), 0, fresh(0, 0), NOW).ok).toBe(false);
    expect(markCorner(createSurvey(), undefined, fresh(0, 0), NOW).ok).toBe(false);
  });

  it("üç köşeden sonra yeni köşe kabul edilmez (4. işaretlenemez)", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    s = markCorner(s, 2, fresh(10, 0), NOW).survey;
    s = markCorner(s, 3, fresh(10, 10), NOW).survey;
    const r = markCorner(s, 3, fresh(0, 10), NOW);
    expect(r.ok).toBe(false);
    expect(r.survey.corners).toHaveLength(3);
  });
});

describe("markCorner — poz geçerliliği", () => {
  it("tam 60 sn eski poz kabul edilir", () => {
    const pose = { x: 1, y: 2, headingDeg: 0, tsMs: NOW - POSE_MAX_AGE_MS };
    expect(markCorner(createSurvey(), 1, pose, NOW).ok).toBe(true);
  });

  it("60 sn'den eski poz reddedilir ve oturum değişmez", () => {
    const s = createSurvey();
    const pose = { x: 1, y: 2, headingDeg: 0, tsMs: NOW - POSE_MAX_AGE_MS - 1 };
    const r = markCorner(s, 1, pose, NOW);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/bayat/);
    expect(r.survey).toBe(s);
  });

  it("konumu olmayan poz reddedilir", () => {
    const r = markCorner(createSurvey(), 1, { x: NaN, y: 0, tsMs: NOW }, NOW);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/okunamadı/);
  });

  it("zaman damgası olmayan poz reddedilir", () => {
    const r = markCorner(createSurvey(), 1, { x: 0, y: 0 }, NOW);
    expect(r.ok).toBe(false);
  });

  it("poz yaşı ms olarak döner; geçersiz girdide null", () => {
    expect(poseAgeMs({ x: 0, y: 0, tsMs: NOW - 500 }, NOW)).toBe(500);
    expect(poseAgeMs(null, NOW)).toBeNull();
    expect(poseAgeMs({ x: 0, y: 0, tsMs: NaN }, NOW)).toBeNull();
  });
});

describe("fourthCorner — köşe 4 = A + C − B", () => {
  it("dikdörtgen: A(0,0) B(10,0) C(10,5) → D(0,5)", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    s = markCorner(s, 2, fresh(10, 0), NOW).survey;
    s = markCorner(s, 3, fresh(10, 5), NOW).survey;
    expect(fourthCorner(s)).toEqual({ index: 4, x: 0, y: 5 });
  });

  it("üç köşe yoksa null", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    expect(fourthCorner(s)).toBeNull();
    expect(fourthCorner(createSurvey())).toBeNull();
  });
});

describe("surveyBox — 4 köşenin sınır kutusu", () => {
  it("dikdörtgen: A(0,0) B(10,0) C(10,5) → kutu 0..10 × 0..5", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    s = markCorner(s, 2, fresh(10, 0), NOW).survey;
    s = markCorner(s, 3, fresh(10, 5), NOW).survey;
    expect(surveyBox(s)).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 5 });
  });

  it("üç köşeden az ise null", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    s = markCorner(s, 2, fresh(10, 0), NOW).survey;
    expect(surveyBox(s)).toBeNull();
    expect(surveyBox(createSurvey())).toBeNull();
  });
});

describe("surveyCornerPoints — sahne etiketleri", () => {
  it("üç köşe varken yalnız gerçek köşeleri döndürür", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    s = markCorner(s, 2, fresh(10, 0), NOW).survey;
    s = markCorner(s, 3, fresh(10, 5), NOW).survey;
    expect(surveyCornerPoints(s).map((p) => p.index)).toEqual([1, 2, 3, 4]);
    expect(surveyCornerPoints(s)[3]).toEqual({ index: 4, x: 0, y: 5 });
  });

  it("boş oturumda boş liste", () => {
    expect(surveyCornerPoints(createSurvey())).toEqual([]);
  });
});

describe("surveyBarText — üst çubuk metni", () => {
  it("dört köşe tamamsa her köşe, en/boy ve derinlik sırayla yazılır", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    s = markCorner(s, 2, fresh(10, 0), NOW).survey;
    s = markCorner(s, 3, fresh(10, 5), NOW).survey;
    expect(surveyBarText(s)).toBe(
      "1. köşe: 0.00, 0.00 · 2. köşe: 10.00, 0.00 · 3. köşe: 10.00, 5.00 · 4. köşe: 0.00, 5.00 (hesaplanan) · en: 10.00 m · boy: 5.00 m · derinlik: ölçülmedi",
    );
  });

  it("eksik köşe — ile gösterilir ve en/boy istenir", () => {
    let s = createSurvey();
    s = markCorner(s, 1, fresh(0, 0), NOW).survey;
    expect(surveyBarText(s)).toBe(
      "1. köşe: 0.00, 0.00 · 2. köşe: — · 3. köşe: — · 4. köşe: — · en/boy: 4 köşe gerekli · derinlik: ölçülmedi",
    );
  });
});

describe("navigationInstruction — yönlendirme", () => {
  const origin = { x: 0, y: 0 };

  it("0,5 m içinde hedefte denir", () => {
    expect(navigationInstruction(0, { x: 0.3, y: 0.2 }, origin)).toMatch(/Hedef köşedesiniz/);
  });

  it("doğru yön (±8° içinde) ilerleme söyler", () => {
    // Hedef doğuda (bearing 90°), başlık 90° → doğru yön
    expect(navigationInstruction(90, { x: 10, y: 0 }, origin)).toMatch(/Yön doğru, ilerleyin/);
    expect(navigationInstruction(97, { x: 10, y: 0 }, origin)).toMatch(/Yön doğru/);
  });

  it("8°'den fazla sapmada sağa/sola dönüş söyler", () => {
    // başlık 0°, hedef 90° → 90 derece sağa
    expect(navigationInstruction(0, { x: 10, y: 0 }, origin)).toMatch(/90 derece sağa dönün/);
    // başlık 180°, hedef 90° → 90 derece sola
    expect(navigationInstruction(180, { x: 10, y: 0 }, origin)).toMatch(/90 derece sola dönün/);
  });

  it("mesafe ve hedef yön metinde yer alır", () => {
    const text = navigationInstruction(90, { x: 10, y: 0 }, origin);
    expect(text).toMatch(/10\.0 metre/);
    expect(text).toMatch(/Hedef yön D/);
  });

  it("pusula okunamazsa yön söylenmez, mesafe verilir", () => {
    const text = navigationInstruction(undefined, { x: 10, y: 0 }, origin);
    expect(text).toMatch(/Pusula okunamadı/);
    expect(text).not.toMatch(/derece/);
  });
});

describe("markCorner — köşe sınırı (maxCorners)", () => {
  it("sınır 0 ise sınırsızdır: 3. köşe kabul edilir", () => {
    let r = markCorner(createSurvey(), 1, fresh(0, 0), NOW, 0);
    r = markCorner(r.survey, 2, fresh(10, 0), NOW, 0);
    r = markCorner(r.survey, 3, fresh(10, 10), NOW, 0);
    expect(r.ok).toBe(true);
    expect(r.survey.corners).toHaveLength(3);
  });

  it("sınır 2 iken 3. köşe reddedilir ve oturum değişmez", () => {
    let r = markCorner(createSurvey(), 1, fresh(0, 0), NOW, 2);
    r = markCorner(r.survey, 2, fresh(10, 0), NOW, 2);
    const before = r.survey;
    const third = markCorner(before, 3, fresh(10, 10), NOW, 2);
    expect(third.ok).toBe(false);
    expect(third.error).toContain("en fazla 2");
    expect(third.survey).toBe(before);
  });
});

describe("surveyCardView — kart metni", () => {
  it("boş oturumda 0/3 ve poz yoksa okunamadı uyarısı", () => {
    const v = surveyCardView(createSurvey(), null, NOW);
    expect(v.statusText).toBe("0/3 köşe işaretlendi");
    expect(v.nextText).toContain("Konum okunamıyor");
    expect(v.fourthText).toBe("");
  });

  it("bayat poz yönlendirmeyi engeller", () => {
    const stale = { x: 0, y: 0, headingDeg: 0, tsMs: NOW - POSE_MAX_AGE_MS - 1 };
    const v = surveyCardView(createSurvey(), stale, NOW);
    expect(v.nextText).toContain("bayat");
  });

  it("üç köşe tamamsa 4. köşeyi hesaplar ve tamamlandı der", () => {
    let r = markCorner(createSurvey(), 1, fresh(0, 0), NOW);
    r = markCorner(r.survey, 2, fresh(10, 0), NOW);
    r = markCorner(r.survey, 3, fresh(10, 10), NOW);
    const v = surveyCardView(r.survey, fresh(0, 0), NOW);
    expect(v.statusText).toBe("3/3 köşe işaretlendi");
    expect(v.nextText).toBe("Tüm köşeler işaretlendi.");
    expect(v.fourthText).toBe("4. köşe (hesaplanan): 0.00, 10.00");
  });

  it("hedef verilirse yönlendirme cümlesi üretilir", () => {
    const v = surveyCardView(createSurvey(), fresh(0, 0, 0), NOW, 0, { x: 0, y: 10 });
    expect(v.nextText).toContain("Hedef köşeye 10.0 metre");
  });
});
