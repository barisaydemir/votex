import { describe, expect, it } from "vitest";
import {
  POS_MAX_PAIR_CV,
  POS_MIN_COMPONENT_SPAN,
  POS_MIN_PAIR_SPAN,
  POS_MIN_SAMPLES,
  POS_MIN_WALK_PROGRESS,
  positionDrawPolicy,
  positionPairEvidence,
  positionSourceShortText,
  positionSourceText,
  walkSignature,
} from "./positionSource.js";

/**
 * Dönen çift: |çift| sabit, bileşenler yay çiziyor (gerçek `#2/#3` gibi).
 *
 * Ölçek METRE: gerçek kayıtlarda çiftin yarıçapı 10,0–10,5 m (|#2#3| ≈ 1 024–
 * 1 046 sayaç birimi, kayıtta cm → 10,35 m) ve kapı birim dönüşümünden SONRA
 * çağrılır. `noise` gerçek kayıtların ölçülen büyüklük CV'sini (%1,5–7,0) taklit eder.
 */
function rotatingPair({ radius = 10.35, n = 300, noise = 0 } = {}) {
  const xs = [];
  const ys = [];
  let seed = 20261024;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < n; i += 1) {
    const rad = (2 * Math.PI * i) / n;
    const r = radius * (1 + (rand() - 0.5) * 2 * noise);
    xs.push(r * Math.cos(rad));
    ys.push(r * Math.sin(rad));
  }
  return { xs, ys };
}

/** Yürüyüş çifti: ileri giden hat, METRE (|çift| sürekli değişir). */
function walkPair({ n = 60, step = 0.2 } = {}) {
  const xs = [];
  const ys = [];
  for (let i = 0; i < n; i += 1) {
    xs.push(i * step);
    ys.push(Math.round(i / 4) * 0.05);
  }
  return { xs, ys };
}

describe("positionPairEvidence", () => {
  it("sabit büyüklüklü dönen çift KONUM DEĞİLDİR (sebep sayıları taşır)", () => {
    const ev = positionPairEvidence(rotatingPair());
    expect(ev.ok).toBe(false);
    expect(ev.kind).toBe("rotating");
    expect(ev.cv).toBeLessThanOrEqual(POS_MAX_PAIR_CV);
    expect(ev.reason).toContain("sabit büyüklüklü vektör");
    expect(ev.reason).toContain("eğim");
    expect(ev.reason).toContain("konum değil");
    expect(ev.reason).toContain("m)");
  });

  it("gerçek kayıt gibi GÜRÜLTÜLÜ dönen çift de reddedilir (CV %7)", () => {
    // 0.4.424: %5 eşiği üç gerçek kaydı (CV %5,4–7,0) \"konum\" sayıyordu.
    // Düzgün dağılımlı ±%12 gürültü ≈ %7 büyüklük CV'si verir.
    const ev = positionPairEvidence(rotatingPair({ noise: 0.12 }));
    expect(ev.cv).toBeGreaterThan(0.05);
    expect(ev.ok).toBe(false);
    expect(ev.kind).toBe("rotating");
  });

  it("yürüyüş çifti konum sayılır", () => {
    const ev = positionPairEvidence(walkPair());
    expect(ev.ok).toBe(true);
    expect(ev.kind).toBe("measured");
    expect(ev.reason).toBeNull();
    expect(ev.cv).toBeGreaterThan(POS_MAX_PAIR_CV);
  });

  it("hareketsiz cihaz KONUM KANITI ÜRETMEZ (static) — eğim diye de suçlanmaz", () => {
    // Aynı yerde duran cihaz: |çift| sabit ama salınım da küçük. Eski davranış
    // bunu `measured` sayıyordu (kanıtsız konum iddiası); artık etiket kapanır,
    // ama sebep "eğim" değil "hareket yok"tur.
    const xs = Array.from({ length: 40 }, (_, i) => 5 + (i % 3) * 0.01);
    const ys = Array.from({ length: 40 }, (_, i) => 4 + (i % 3) * 0.01);
    const ev = positionPairEvidence({ xs, ys });
    expect(ev.ok).toBe(false);
    expect(ev.kind).toBe("static");
    expect(ev.span).toBeLessThan(POS_MIN_PAIR_SPAN);
    expect(ev.reason).toContain("hareket etmiyor");
    expect(ev.reason).not.toContain("eğim");
  });

  it("tek ekseni ölü çift KONUM DEĞİLDİR (stuck): koordinat iki eksende de değişmeli", () => {
    // Ölçülen kusur (0.4.487): sabit `#11` ile eşlenen 11 çift CV eşiğini
    // geçip "konum" sayılıyordu — büyüklük, ölü eksen yüzünden değişiyordu.
    const { xs } = walkPair();
    const ys = xs.map(() => 5);
    const ev = positionPairEvidence({ xs, ys });
    expect(ev.ok).toBe(false);
    expect(ev.kind).toBe("stuck");
    expect(ev.spanX).toBeGreaterThan(POS_MIN_COMPONENT_SPAN);
    expect(ev.spanY).toBe(0);
    expect(ev.reason).toContain("iki eksende");
  });

  it("gidip dönen çift YÜRÜYÜŞ DEĞİLDİR (no-walk): yol var, ilerleme yok", () => {
    const xs = [];
    for (let i = 0; i <= 50; i += 1) xs.push(i * 0.2);
    for (let i = 49; i >= 0; i -= 1) xs.push(i * 0.2);
    const ys = xs.map((_, i) => (i % 2 ? 1.2 : 0.4));
    const ev = positionPairEvidence({ xs, ys });
    expect(ev.cv).toBeGreaterThan(POS_MAX_PAIR_CV);
    expect(ev.ok).toBe(false);
    expect(ev.kind).toBe("no-walk");
    expect(ev.walk.progress).toBeLessThan(POS_MIN_WALK_PROGRESS);
    expect(ev.reason).toContain("yürüyüş izi yok");
    expect(ev.reason).toContain("yerinde sayıyor");
  });

  it("yürüyüş çifti YÜRÜYÜŞ İMZASI taşır (net/yol eşiğin üstünde)", () => {
    const ev = positionPairEvidence(walkPair());
    expect(ev.ok).toBe(true);
    expect(ev.walk).toBeTruthy();
    expect(ev.walk.progress).toBeGreaterThan(POS_MIN_WALK_PROGRESS);
    expect(ev.walk.path).toBeGreaterThan(ev.walk.net);
    expect(ev.spanX).toBeGreaterThan(POS_MIN_COMPONENT_SPAN);
    expect(ev.spanY).toBeGreaterThan(POS_MIN_COMPONENT_SPAN);
  });

  it("eşikler ÖLÇÜLEN ayrışmaya bağlı (gerçek kayıtta 66 çiftin en yüksek ilerlemesi 0,013)", () => {
    expect(POS_MIN_COMPONENT_SPAN).toBe(0.5);
    expect(POS_MIN_WALK_PROGRESS).toBe(0.05);
    expect(POS_MIN_WALK_PROGRESS).toBeGreaterThan(0.013 * 3);
  });

  it("walkSignature yol/net/ilerlemeyi kendisi ölçer (boş/bozuk çiftte null)", () => {
    const walk = walkSignature({ xs: [0, 1, 2, 3], ys: [0, 0, 0, 0] });
    expect(walk.path).toBe(3);
    expect(walk.net).toBe(3);
    expect(walk.progress).toBe(1);
    expect(walkSignature({ xs: [1], ys: [1] })).toBeNull();
    expect(walkSignature({ xs: [0, null, 2], ys: [0, 1, 2] }).samples).toBe(2);
  });

  it("eşik METREDİR: santimetre varsayımı kapıyı susturmaz", () => {
    // 14,57 m salınım gerçek kayıtta ölçüldü; eşik 100 (cm sanısı) olsaydı
    // kapı hiç ateşlenmezdi (0.4.424'te ölçülen kusur).
    expect(POS_MIN_PAIR_SPAN).toBeLessThan(3.97);
    const ev = positionPairEvidence(rotatingPair());
    expect(ev.span).toBeGreaterThan(POS_MIN_PAIR_SPAN);
    expect(ev.ok).toBe(false);
  });

  it("örnek yetmiyorsa hüküm verilmez (kanıt yoksa eleme yok)", () => {
    const ev = positionPairEvidence(rotatingPair({ n: POS_MIN_SAMPLES - 1 }));
    expect(ev.ok).toBe(true);
    expect(ev.kind).toBe("unverified");
    expect(ev.reason).toContain("doğrulanamadı");
  });

  it("bozuk/eksik çiftler ölçüme girmez", () => {
    const { xs, ys } = walkPair();
    const withJunk = { xs: [...xs, null, "bozuk"], ys: [...ys, 1, 2] };
    expect(positionPairEvidence(withJunk).samples).toBe(xs.length);
    expect(positionPairEvidence(null).kind).toBe("unverified");
    expect(positionPairEvidence({}).samples).toBe(0);
  });
});

describe("positionSourceShortText — kart içi dar satır", () => {
  it("aynı ÖLÇÜMÜ kısa anlatır (sayılar korunur)", () => {
    const ev = positionPairEvidence(rotatingPair());
    const short = positionSourceShortText(ev);
    expect(short).toContain("konum yok — çift eğim/yönelim");
    expect(short).toContain("CV %");
    expect(short).toContain("salınım");
    // Uzun cümlenin gerekçe kuyruğu kart satırında YOK (satır bütçesi).
    expect(short).not.toContain("konum değil");
    expect(short).not.toContain("yerçekimi");
    expect(short.length).toBeLessThan(62);
  });

  it("ölçülen konumda/ölçümsüzde kısa ve dürüst", () => {
    expect(positionSourceShortText(positionPairEvidence(walkPair()))).toBe("konum çifti: ölçüldü");
    expect(positionSourceShortText(null)).toBe("konum kaynağı ölçülmedi");
  });

  it("kısa metin SEBEBE duyarlı: hareketsiz ve yerinde sayan ayrı söylenir", () => {
    const xs = Array.from({ length: 40 }, (_, i) => 5 + (i % 3) * 0.01);
    const ys = Array.from({ length: 40 }, (_, i) => 4 + (i % 3) * 0.01);
    expect(positionSourceShortText(positionPairEvidence({ xs, ys }))).toContain(
      "konum yok — çift hareket etmiyor",
    );
    const back = [];
    for (let i = 0; i <= 20; i += 1) back.push(i * 0.2);
    for (let i = 19; i >= 0; i -= 1) back.push(i * 0.2);
    const short = positionSourceShortText(
      positionPairEvidence({ xs: back, ys: back.map((_, i) => (i % 2 ? 1.2 : 0.4)) }),
    );
    expect(short).toContain("yürüyüş izi yok");
    expect(short).toContain("ilerleme %");
  });
});

describe("positionDrawPolicy — harita modu", () => {
  it("kapı REDDETSE de noktalar çizilir (ölçüm görünmez kalmasın)", () => {
    const policy = positionDrawPolicy(positionPairEvidence(rotatingPair()));
    expect(policy.drawPoints).toBe(true);
    expect(policy.note).toContain("konum yok — ");
    expect(policy.note).toContain("eğim");
    expect(policy.shortNote).toContain("konum yok — çift eğim/yönelim");
  });

  it("reddedilen çift da METRE gösterir (operatör kararı 2026-11-17: engel kaldırıldı)", () => {
    const policy = positionDrawPolicy(positionPairEvidence(rotatingPair()));
    expect(policy.scaleClaim).toBe(true);
  });

  it("ölçülen konumda ölçek iddiası serbest, nota gerek yok", () => {
    const policy = positionDrawPolicy(positionPairEvidence(walkPair()));
    expect(policy.drawPoints).toBe(true);
    expect(policy.scaleClaim).toBe(true);
    expect(policy.note).toBe("");
  });
});

describe("positionSourceText", () => {
  it("reddedilen kaynakta sebep yazılır", () => {
    const text = positionSourceText(positionPairEvidence(rotatingPair()));
    expect(text).toContain("konum yok — ");
    expect(text).toContain("eğim");
  });

  it("ölçülen konumda tek satır", () => {
    expect(positionSourceText(positionPairEvidence(walkPair()))).toBe("konum çifti: ölçüldü");
  });

  it("ölçüm yoksa \"ölçülmedi\" der", () => {
    expect(positionSourceText(null)).toBe("konum kaynağı ölçülmedi");
  });
});
