import { describe, expect, it } from "vitest";
import {
  IDENTITIES,
  IDENTITY_STEPS,
  MAGNET_AXIS_STEPS,
  PROBE_LIMITS,
  PROBE_NO_MEASUREMENT,
  SHIFT_AXIS_STEPS,
  directionConsistency,
  identifyColumns,
  pairSweep,
  probeNumber,
  probeRoleHintText,
  probeRunText,
  probeSummaryText,
  probeTableLines,
  resolveMagnetTriple,
  responseScale,
  stepFileAliasMatch,
  windowResponse,
  windowStats,
} from "./identityProbe.js";

/**
 * KİMLİK TESTİ ÖLÇÜMÜ — YERLEŞTİRİLMİŞ KİMLİK testi.
 *
 * Ölçülen iddia: bilinen bir uyaran uygulanan sentetik akışta modül, sütun
 * kimliklerini DOĞRU çıkarıyor; uyaran ölçülemezse kimlik UYDURMUYOR ve
 * sebebini yazıyor. Gürültü deterministiktir (sin tabanlı) — testler kaymaz.
 */

const WIDTH = 13;

/** Determinist gürültü: ±amp sınırlı, satır indeksine bağlı. */
function jitter(i, amp, seed) {
  return Math.sin((i + 1) * (1.7 + seed * 0.31)) * amp;
}

/** Sabit büyüklüklü yön vektörü (yarıçap 220 + z 60). */
function vectorAt(deg, i) {
  const rad = (deg * Math.PI) / 180;
  const r = 220 + jitter(i, 1, 7);
  return [r * Math.cos(rad), r * Math.sin(rad), 60 + jitter(i, 0.5, 9)];
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * Yerleştirilmiş kimlikli pencereler:
 *   #1 sayaç · #2/#3 konum · #4-#6 manyetik · #7/#8 yön vektörü · #9 tanımsız
 *   #10 termal · #11 gürültü (tanımsız) · #12 sabit · #13 hareket
 */
function buildWindows(overrides = {}) {
  const make = (count, fn) => Array.from({ length: count }, (_, i) => fn(i, count));
  const quiet = (i, base, amp, seed) => base + jitter(i, amp, seed);

  const stance = make(240, (i) => [
    i,
    quiet(i, 100, 0.6, 1),
    quiet(i, 200, 0.6, 2),
    jitter(i, 2, 3),
    jitter(i, 2, 4),
    jitter(i, 2, 5),
    ...vectorAt(12, i),
    quiet(i, 20, 0.4, 10),
    quiet(i, 50, 3, 11),
    0,
    jitter(i, 1, 12),
  ]);

  const rotate = make(160, (i, n) => [
    i,
    quiet(i, 100, 0.6, 1),
    quiet(i, 200, 0.6, 2),
    jitter(i, 2, 3),
    jitter(i, 2, 4),
    jitter(i, 2, 5),
    ...vectorAt(12 + 90 * (i / n), i),
    quiet(i, 20, 0.4, 10),
    quiet(i, 50, 3, 11),
    0,
    jitter(i, 1, 12),
  ]);

  // Protokol mıknatısı İKİ kez uygular: iki ayrı sıçrama (arada geri dönüş).
  const magnet = make(140, (i, n) => {
    const p = i / n;
    const spike = (p > 0.2 && p < 0.35) || (p > 0.6 && p < 0.75) ? 400 : 0;
    return [
      i,
      quiet(i, 100, 0.6, 1),
      quiet(i, 200, 0.6, 2),
      spike + jitter(i, 2, 3),
      spike + jitter(i, 2, 4),
      spike + jitter(i, 2, 5),
      ...vectorAt(12, i),
      quiet(i, 20, 0.4, 10),
      quiet(i, 50, 3, 11),
      0,
      jitter(i, 1, 12),
    ];
  });

  // Kaydırma gerçekçi: operatör İLK YARIDA kayar, sonra durur — kalıcı yer
  // değiştirme böyle ölçülür (tüm pencereye yayılan rampa "devam eden hareket"
  // gibi görünür ve gürültüyle yol verimi düşerdi).
  const shift = make(160, (i, n) => {
    const p = Math.min(1, i / n / 0.5);
    // Hareket tepkisi ORTADA: pencere bittiğinde cihaz aynı yerine döner.
    const spike = i > 0.3 * n && i < 0.6 * n ? 200 : 0;
    return [
      i,
      100 + 100 * p + jitter(i, 0.3, 1),
      200 + 40 * p + jitter(i, 0.3, 2),
      jitter(i, 2, 3),
      jitter(i, 2, 4),
      jitter(i, 2, 5),
      ...vectorAt(12, i),
      quiet(i, 20, 0.4, 10),
      quiet(i, 50, 3, 11),
      0,
      spike + jitter(i, 1, 12),
    ];
  });

  const heat = make(200, (i, n) => {
    const p = i / n;
    return [
      i,
      quiet(i, 100, 0.6, 1),
      quiet(i, 200, 0.6, 2),
      jitter(i, 2, 3),
      jitter(i, 2, 4),
      jitter(i, 2, 5),
      ...vectorAt(12, i),
      20 + 40 * p + jitter(i, 0.4, 10),
      quiet(i, 50, 3, 11),
      0,
      jitter(i, 1, 12),
    ];
  });

  return { stance, rotate, magnet, shift, heat, ...overrides };
}

const names = Array.from({ length: WIDTH }, (_, i) => `#${i + 1}`);
const run = (overrides) => identifyColumns({ names, windows: buildWindows(overrides) });

describe("yardımcılar", () => {
  it("windowStats sağlam ölçüler verir ve boşta uydurmaz", () => {
    const stats = windowStats([1, 2, 3, 4, 100]);
    expect(stats.n).toBe(5);
    expect(stats.median).toBe(3);
    expect(stats.min).toBe(1);
    expect(stats.max).toBe(100);
    expect(stats.mad).toBe(1);
    expect(windowStats([])).toMatchObject({ n: 0, median: null, unique: 0 });
  });

  it("responseScale MAD yoksa ölçülen aralığa, o da yoksa 1 birime düşer", () => {
    expect(responseScale({ mad: 2, min: 0, max: 100 })).toBeCloseTo(2 * 1.4826, 6);
    expect(responseScale({ mad: 0, min: 10, max: 30 })).toBe(10);
    expect(responseScale({ mad: 0, min: 5, max: 5 })).toBe(1);
  });

  it("directionConsistency tek yönlüyü 1, zikzağı düşük ölçer", () => {
    expect(directionConsistency([1, 2, 3, 4])).toBe(1);
    expect(directionConsistency([1, 0, 1, 0, 1, 0])).toBe(0.6);
    expect(directionConsistency([5])).toBe(0);
  });

  it("windowResponse az satırda 'ölçülemedi' der", () => {
    const base = windowStats([10, 10, 11, 10]);
    expect(windowResponse(base, [[1], [2]], 0).available).toBe(false);
  });

  it("probeNumber Türkçe ondalık yazar, binleri yuvarlar", () => {
    expect(probeNumber(42.34)).toBe("42,3");
    expect(probeNumber(12501)).toBe("12501");
    expect(probeNumber(null)).toBe("—");
    expect(probeNumber(undefined)).toBe("—");
    expect(probeNumber("")).toBe("—");
  });
});

describe("pairSweep — çiftin dönüşü", () => {
  const rotating = (deg) => {
    const rows = [];
    for (let i = 0; i < 60; i += 1) {
      const rad = ((deg * (i / 59)) * Math.PI) / 180;
      rows.push([220 * Math.cos(rad), 220 * Math.sin(rad)]);
    }
    return rows;
  };

  it("dönen çifti ölçer: süpürme, tutarlılık, büyüklük CV'si", () => {
    const sweep = pairSweep(rotating(90), 0, 1);
    expect(sweep.sweepDeg).toBeGreaterThan(85);
    expect(sweep.sweepDeg).toBeLessThan(95);
    expect(sweep.consistency).toBeGreaterThan(0.95);
    expect(sweep.amplitudeCv).toBeLessThan(0.05);
    expect(sweep.contribution).toBeGreaterThan(0.5);
  });

  it("sabit bir sütun çiftin dönüşüne KATKI vermez (katkı ölçüsü)", () => {
    const rows = rotating(90).map(([x, y], i) => [x, y, 60 + (i % 2) * 0.001]);
    const sweep = pairSweep(rows, 0, 2);
    expect(sweep.sweepDeg).toBeGreaterThan(40);
    // Sabit sütunun salınımı ~0 → katkı eşiğin altında kalır.
    expect(sweep.contribution).toBeLessThan(PROBE_LIMITS.rotateMinContribution);
  });

  /** PROTOKOL biçimi: yavaşça `deg` kadar çevir, sonra geri getir. */
  const outAndBack = (deg) => {
    const rows = [];
    for (let i = 0; i < 120; i += 1) {
      const p = i < 60 ? i / 59 : (119 - i) / 59;
      const rad = ((deg * p) * Math.PI) / 180;
      rows.push([220 * Math.cos(rad), 220 * Math.sin(rad)]);
    }
    return rows;
  };

  it("PROTOKOL dönüşü (çevir + geri getir) iki BACAK sayılır ve tutarlılığı düşürmez", () => {
    const sweep = pairSweep(outAndBack(90), 0, 1);
    expect(sweep.legs).toBe(2);
    expect(sweep.sweepDeg).toBeGreaterThan(170);
    expect(sweep.consistency).toBeGreaterThan(PROBE_LIMITS.rotateConsistency);
    expect(sweep.amplitudeCv).toBeLessThan(0.05);
  });

  it("tek yönlü dönüş tek bacaktır", () => {
    expect(pairSweep(rotating(90), 0, 1).legs).toBe(1);
  });

  it("gürültülü (dönmeyen) veri ÇOK BACAK üretir → yön vektörü sayılmaz", () => {
    const rows = Array.from({ length: 60 }, (_, i) => [
      Math.sin(i * 1.9) * 10,
      Math.sin(i * 2.7 + 1) * 10,
    ]);
    const sweep = pairSweep(rows, 0, 1);
    // ÖLÇÜLDÜ: dağınık veride bacak İÇİ tutarlılık yüksek görünür (her sıçrama
    // tek adımlık bacak açar), elemeyi BACAK SAYISI yapar — bu yüzden iki kapı
    // birlikte okunur ve ikisi de testtedir.
    expect(sweep.legs).toBeGreaterThan(PROBE_LIMITS.rotateMaxLegs);
  });
});

describe("identifyColumns — yerleştirilmiş kimlikleri ölçer", () => {
  const result = run();

  it("her sütunun kimliği yerleştirilen kimlikle aynı", () => {
    const identityOf = (index) => result.columns[index - 1].identity;
    expect(identityOf(1)).toBe(IDENTITIES.COUNTER);
    expect(identityOf(2)).toBe(IDENTITIES.POSITION);
    expect(identityOf(3)).toBe(IDENTITIES.POSITION);
    expect(identityOf(4)).toBe(IDENTITIES.MAGNETIC);
    expect(identityOf(5)).toBe(IDENTITIES.MAGNETIC);
    expect(identityOf(6)).toBe(IDENTITIES.MAGNETIC);
    expect(identityOf(7)).toBe(IDENTITIES.ORIENTATION);
    expect(identityOf(8)).toBe(IDENTITIES.ORIENTATION);
    // #9 yalnız z bileşenidir: çevirmede KENDİ salınımı yok → kimlik yazılmaz.
    expect(identityOf(9)).toBe(IDENTITIES.UNKNOWN);
    expect(identityOf(10)).toBe(IDENTITIES.THERMAL);
    expect(identityOf(11)).toBe(IDENTITIES.UNKNOWN);
    expect(identityOf(12)).toBe(IDENTITIES.CONSTANT);
    expect(identityOf(13)).toBe(IDENTITIES.MOTION);
  });

  it("her kimlik ÖLÇÜLEN sayıyla gerekçelenir (çıplak iddia yok)", () => {
    const magnetic = result.columns[3];
    expect(magnetic.reason).toContain("mıknatıs adımında 2 ayrı sıçrama");
    expect(magnetic.reason).toContain("tepe sapma z");
    expect(magnetic.reason).toContain("3 bitişik sütun birlikte");
    const orientation = result.columns[6];
    expect(orientation.reason).toContain("çevirme adımında #8 ile birlikte");
    expect(orientation.reason).toContain("dönüş yönü tutarlılığı");
    expect(orientation.partner).toBe(7);
    const position = result.columns[1];
    expect(position.reason).toContain("kalıcı");
    expect(position.reason).toContain("yol verimi");
    const motion = result.columns[12];
    expect(motion.reason).toContain("kalıcı değil");
    const counter = result.columns[0];
    expect(counter.reason).toContain("duruşta tek yönde ilerledi");
    const constant = result.columns[11];
    expect(constant.reason).toContain("duruşta hep aynı değer");
  });

  it("tanımsız sütun en büyük tepkileri SEBEP olarak yazar", () => {
    const unknown = result.columns[10];
    expect(unknown.identity).toBe(IDENTITIES.UNKNOWN);
    expect(unknown.reason).toContain("eşik üstü tepki yok");
    expect(unknown.reason).toContain("mıknatıs z");
    expect(unknown.reason).toContain("kaydırma z");
  });

  it("özet sayıları kovalara göre yazar", () => {
    expect(result.counts[IDENTITIES.MAGNETIC]).toBe(3);
    expect(result.counts[IDENTITIES.POSITION]).toBe(2);
    expect(result.counts[IDENTITIES.ORIENTATION]).toBe(2);
    expect(result.summaryText.startsWith("13 sütun")).toBe(true);
    expect(result.summaryText).toContain("manyetik 3");
    expect(result.summaryText).toContain("tanımsız 2");
  });

  it("tablo satırı sütun · kimlik · gerekçe biçimindedir", () => {
    const lines = probeTableLines(result);
    expect(lines).toHaveLength(13);
    expect(lines[3]).toContain("#4 · manyetik (mıknatısa duyarlı) — ");
  });

  it("eski tek pencereyle ölçümde eksen ayrılmadığı SÖYLENİR", () => {
    expect(result.roleHintText).toContain("Konum ← #2, #3");
    expect(result.roleHintText).toContain("X/Y sırası bu testle ayrılmadı");
    expect(result.roleHintText).toContain("Manyetik Bx/By/Bz ← #4 / #5 / #6");
    expect(result.roleHintText).toContain("eksen ayrılmadı");
  });

  it("eski tek pencere notu ve ölçülemeyen eksen adımları yazılır", () => {
    expect(result.measured).toBe(true);
    // Protokol artık 8 adım; eski kayıtta eksen pencereleri yok ve iki eski
    // pencere ölçüm listesine `legacy` olarak eklenir.
    expect(result.steps).toHaveLength(IDENTITY_STEPS.length + 2);
    expect(result.steps.filter((s) => s.legacy).map((s) => s.id)).toEqual(["magnet", "shift"]);
    expect(result.noteText).toContain("eski tek pencere kullanıldı (magnet, shift)");
    expect(result.noteText).toContain("ölçülemeyen adım: Mıknatıs X (uzun kenar)");
  });

  it("PROTOKOL dönüşüyle (çevir + geri getir) yön vektörü YİNE bulunur", () => {
    // Uygulamanın kendi talimatı "90° çevir, sonra geri getir" der: ölçüm bunu
    // kabul etmezse gerçek koşumda yön sütunları hiç adlandırılamazdı.
    const window = Array.from({ length: 120 }, (_, i) => {
      const p = i < 60 ? i / 59 : (119 - i) / 59;
      return [i, 100, 200, 2, 2, 2, ...vectorAt(12 + 90 * p, i), 20, 50, 0, 1];
    });
    const withBack = run({ rotate: window });
    const identityOf = (index) => withBack.columns[index - 1].identity;
    expect(identityOf(7)).toBe(IDENTITIES.ORIENTATION);
    expect(identityOf(8)).toBe(IDENTITIES.ORIENTATION);
    expect(withBack.columns[6].reason).toContain("2 bacak");
  });
});

describe("identifyColumns — kanıt yoksa kimlik yok", () => {
  it("duruş yetersizse test koşmaz (satır sayısı yazılır)", () => {
    const short = run({ stance: Array.from({ length: 12 }, (_, i) => [i, 1, 2]) });
    expect(short.measured).toBe(false);
    expect(short.reason).toContain("en az 40 satır");
    expect(short.reason).toContain("12 var");
    expect(short.columns).toEqual([]);
    expect(short.summaryText).toBe("");
    expect(short.noteText).toBe(short.reason);
  });

  it("ölçülemeyen adımın kanıtı KULLANILMAZ ve not hangi adım olduğunu söyler", () => {
    const result = run({ rotate: [], magnet: [] });
    const identityOf = (index) => result.columns[index - 1].identity;
    expect(identityOf(4)).toBe(IDENTITIES.UNKNOWN);
    expect(identityOf(7)).toBe(IDENTITIES.UNKNOWN);
    expect(result.noteText).toContain("ölçülemeyen adım: 90° çevir (0/20 satır)");
    expect(result.noteText).toContain("ölçülemeyen adım: Mıknatıs X (uzun kenar) (0/20 satır)");
    expect(result.counts[IDENTITIES.MAGNETIC] ?? 0).toBe(0);
    // Konum/termal/sayaç ölçümleri durur: eksik adım onları düşürmez.
    expect(identityOf(2)).toBe(IDENTITIES.POSITION);
    expect(identityOf(10)).toBe(IDENTITIES.THERMAL);
    expect(identityOf(1)).toBe(IDENTITIES.COUNTER);
  });

  it("duruşta sabit ama uyarana tepki veren sütun 'sabit' SAYILMAZ", () => {
    const windows = buildWindows();
    // #12 her pencerede 0'dır; ısıtmada kalıcı 15 birime çıkaralım.
    windows.heat = windows.heat.map((row, i, all) => {
      const next = row.slice();
      next[11] = 15 * (i / all.length);
      return next;
    });
    const result = identifyColumns({ names, windows });
    expect(result.columns[11].identity).toBe(IDENTITIES.THERMAL);
  });

  it("mıknatıs TEK sıçrama yaptıysa manyetik denmez (protokol iki kez ister)", () => {
    const windows = buildWindows();
    // Tek sıçramalı pencere: mıknatıs yaklaştırıldı ama tekrar edilmedi.
    const one = windows.magnet.length;
    windows.magnet = windows.rotate.map((row, i) => {
      const p = i / one;
      const spike = p > 0.35 && p < 0.65 ? 400 : 0;
      const next = row.slice();
      next[3] = spike + jitter(i, 2, 3);
      next[4] = spike + jitter(i, 2, 4);
      next[5] = spike + jitter(i, 2, 5);
      return next;
    });
    const result = identifyColumns({ names, windows });
    expect(result.columns[3].identity).toBe(IDENTITIES.UNKNOWN);
    expect(result.columns[3].reason).toContain("mıknatıs sıçraması 1 (en az 2 gerekir)");
  });

  it("tek uyaranlık akışta bile eşik altı tepki kimlik yazmaz", () => {
    const windows = buildWindows();
    // Isıtmada #11'e çok küçük (%0,5) bir kayma: gürültü tabanının altında.
    windows.heat = windows.heat.map((row) => {
      const next = row.slice();
      next[10] = row[10] + 0.05;
      return next;
    });
    const result = identifyColumns({ names, windows });
    expect(result.columns[10].identity).toBe(IDENTITIES.UNKNOWN);
  });

  it("dosya adı eşleşmesi TÜRKÇE ve İngilizce adı tanır; EKSEN zorunludur", () => {
    const byId = (id) => IDENTITY_STEPS.find((s) => s.id === id);
    // Operatör kayıtları kendi dilinde adlandırır: eşleşme adım tanımından gelir.
    expect(stepFileAliasMatch("duruş.dat", byId("stance"))).toBe(true);
    expect(stepFileAliasMatch("cevir-2026.csv", byId("rotate"))).toBe(true);
    expect(stepFileAliasMatch("MIKNATIS-X.txt", byId("magnet_x"))).toBe(true);
    expect(stepFileAliasMatch("miknatis_y.dat", byId("magnet_y"))).toBe(true);
    expect(stepFileAliasMatch("magnet_z.dat", byId("magnet_z"))).toBe(true);
    expect(stepFileAliasMatch("kaydir_x_1m.dat", byId("shift_x"))).toBe(true);
    expect(stepFileAliasMatch("kaydır-y.dat", byId("shift_y"))).toBe(true);
    expect(stepFileAliasMatch("ısıtma.dat", byId("heat"))).toBe(true);
    expect(stepFileAliasMatch("stance.dat", byId("stance"))).toBe(true);
    // EKSENSİZ ad üç mıknatıs adımından HİÇBİRİNE eşleşmez: hangi eksen olduğu
    // bilinmeden yazmak uydurma eşleme olurdu (o dosya `--magnet` ile okunur).
    expect(stepFileAliasMatch("miknatis.dat", byId("magnet_x"))).toBe(false);
    expect(stepFileAliasMatch("miknatis.dat", byId("magnet_y"))).toBe(false);
    expect(stepFileAliasMatch("miknatis.dat", byId("heat"))).toBe(false);
    expect(stepFileAliasMatch("", byId("heat"))).toBe(false);
    expect(stepFileAliasMatch("isitma.dat", null)).toBe(false);
  });

  it("adımlar tanımlı sırayı ve süreleri taşır (panel talimatı buradan okur)", () => {
    expect(IDENTITY_STEPS.map((s) => s.id)).toEqual([
      "stance", "rotate", "magnet_x", "magnet_y", "magnet_z", "shift_x", "shift_y", "heat",
    ]);
    expect(MAGNET_AXIS_STEPS).toEqual(["magnet_x", "magnet_y", "magnet_z"]);
    expect(SHIFT_AXIS_STEPS).toEqual(["shift_x", "shift_y"]);
    expect(IDENTITY_STEPS.every((s) => s.instruction.length > 10)).toBe(true);
    // Talimat EKSENİ adıyla söyler (operatör "hangi yöne" diye düşünmesin).
    expect(IDENTITY_STEPS[2].instruction).toContain("UZUN kenarı");
    expect(IDENTITY_STEPS[3].instruction).toContain("KISA kenar");
    expect(IDENTITY_STEPS[4].instruction).toContain("ÜSTTEN");
    expect(PROBE_NO_MEASUREMENT).toContain("en az 40 satır duruş");
  });

  it("koşu satırı adım/süre/satır sayısını yazar, adım yoksa boş", () => {
    const step = IDENTITY_STEPS[1];
    expect(probeRunText({ index: 1, step, elapsedSec: 6.4, samples: 143 }))
      .toBe("Adım 2/8 · 90° çevir · 6,4/12 s · 143 satır");
    expect(probeRunText({ step: null })).toBe("");
  });

  it("ölçüm yokken özet cümlesi sabittir (panel kendi cümlesini kurmaz)", () => {
    expect(probeSummaryText({ columns: [] })).toBe(PROBE_NO_MEASUREMENT);
    expect(probeRoleHintText({ columns: [] })).toBe("");
  });
});

describe("uçtan uca: kare dalga gerçekçi gürültüyle", () => {
  it("çevirme penceresi sadece gürültüyse hiçbir sütuna 'yön vektörü' denmez", () => {
    const noise = Array.from({ length: 120 }, (_, i) => [
      i,
      Math.sin(i * 1.9) * 10,
      Math.sin(i * 2.7 + 1) * 10,
      Math.sin(i * 3.1 + 2) * 10,
    ]);
    const noisy = run({ rotate: noise });
    expect(noisy.columns.map((c) => c.identity)).not.toContain(IDENTITIES.ORIENTATION);
  });

  it("kaydırma yerine DÖNME yapılırsa 'konum' denmez", () => {
    const windows = buildWindows();
    // Kaydırma adımında sabit gürültü: yer değiştirme kanıtı yok.
    windows.shift = windows.shift.map((row, i) => {
      const next = row.slice();
      next[1] = 100 + jitter(i, 0.6, 1);
      next[2] = 200 + jitter(i, 0.6, 2);
      return next;
    });
    const result = identifyColumns({ names, windows });
    expect(result.counts[IDENTITIES.POSITION] ?? 0).toBe(0);
    expect(result.columns[1].reason).not.toContain("kalıcı");
  });
});

/**
 * EKSENLİ PROTOKOL — tek eksenli mıknatıs (X/Y/Z) ve dik iki kaydırma (X/Y).
 *
 * Neden: tek pencerede mıknatıs yaklaşımı bitişik 10 sütunu birlikte oynatıyor
 * (operatör ölçümü 2026-10-29) ve hangi sütunun hangi bileşen olduğu
 * ayrılamıyordu. Bu testler, protokol doğru uygulandığında eksenlerin
 * AYRILDIĞINI; uygulanmadığında eksen YAZILMADIĞINI kilitler.
 */
describe("eksenli protokol — mıknatıs X/Y/Z · kaydırma X/Y", () => {
  /** Uyaran: iki ayrı yaklaşım (protokol mıknatısı iki kez uygular). */
  const spike = (rows, targets) =>
    rows.map((row, i, all) => {
      const p = i / all.length;
      const on = (p > 0.2 && p < 0.35) || (p > 0.6 && p < 0.75);
      const next = row.slice();
      if (on) for (const [index, value] of Object.entries(targets)) next[Number(index)] += value;
      return next;
    });

  /** Kaydırma: ilk yarıda kay, sonra dur (kalıcı yer değiştirme). */
  const ramp = (rows, targets) =>
    rows.map((row, i, all) => {
      const p = Math.min(1, i / all.length / 0.5);
      const next = row.slice();
      for (const [index, value] of Object.entries(targets)) next[Number(index)] += value * p;
      return next;
    });

  /** #4 → X · #5 → Y · #6 → Z (her sütun kendi ekseninde ~10× baskın). */
  const axial = (overrides = {}) => {
    const base = buildWindows();
    return {
      stance: base.stance,
      rotate: base.rotate,
      magnet_x: spike(base.stance, { 3: 400, 4: 40, 5: 10 }),
      magnet_y: spike(base.stance, { 4: 400, 3: 40, 5: 10 }),
      magnet_z: spike(base.stance, { 5: 400, 3: 10, 4: 40 }),
      shift_x: ramp(base.stance, { 1: 100 }),
      shift_y: ramp(base.stance, { 2: 100 }),
      heat: base.heat,
      ...overrides,
    };
  };

  it("üç eksen ayrı yaklaşımda üçlüyü Bx/By/Bz'ye oturtur", () => {
    const result = identifyColumns({ names, windows: axial() });
    expect(result.columns[3].identity).toBe(IDENTITIES.MAGNETIC);
    expect(result.columns[4].identity).toBe(IDENTITIES.MAGNETIC);
    expect(result.columns[5].identity).toBe(IDENTITIES.MAGNETIC);
    expect(result.columns[3].axis).toBe("X");
    expect(result.columns[4].axis).toBe("Y");
    expect(result.columns[5].axis).toBe("Z");
    // Gerekçe eksenin KENDİ ölçümünü taşır (çıplak "X" yok).
    expect(result.columns[3].reason).toContain("eksen X");
    expect(result.columns[3].reason).toContain("× baskın");
    expect(result.roleHintText).toContain("Bx ← #4 · By ← #5 · Bz ← #6");
    expect(result.noteText).toBe("tüm adımlar ölçüldü");
  });

  it("iki DİK kaydırma konum sütunlarına X/Y sırasını verir", () => {
    const result = identifyColumns({ names, windows: axial() });
    expect(result.columns[1].identity).toBe(IDENTITIES.POSITION);
    expect(result.columns[2].identity).toBe(IDENTITIES.POSITION);
    expect(result.columns[1].axis).toBe("X");
    expect(result.columns[2].axis).toBe("Y");
    expect(result.columns[1].reason).toContain("X yönünde");
    expect(result.columns[1].reason).toContain("Y yönünde kalıcı değil");
    expect(result.roleHintText).toContain("Konum X ← #2 · Y ← #3");
  });

  it("iki yönde de kalıcı olan sütunda eksen AYRILMAZ", () => {
    const base = buildWindows();
    const result = identifyColumns({
      names,
      windows: axial({
        shift_x: ramp(base.stance, { 1: 100 }),
        shift_y: ramp(base.stance, { 1: 90 }),
      }),
    });
    expect(result.columns[1].identity).toBe(IDENTITIES.POSITION);
    expect(result.columns[1].axis).toBe("");
    expect(result.columns[1].reason).toContain("iki yönde de (X ve Y)");
    expect(result.columns[1].reason).toContain("eksen ayrılmadı");
  });

  it("eksenler ayrışmazsa kimlik KALIR, eksen YAZILMAZ ve not sebebi söyler", () => {
    const base = buildWindows();
    const everyAxis = spike(base.stance, { 3: 400, 4: 400, 5: 400 });
    const result = identifyColumns({
      names,
      windows: axial({ magnet_x: everyAxis, magnet_y: everyAxis, magnet_z: everyAxis }),
    });
    expect(result.columns[3].identity).toBe(IDENTITIES.MAGNETIC);
    expect(result.columns[3].axis).toBe("");
    expect(result.columns[3].reason).toContain("eksen çözülmedi");
    expect(result.noteText).toContain("mıknatıs eksenleri ayrışmadı");
    expect(result.roleHintText).toContain("eksen ayrılmadı");
  });
});

describe("resolveMagnetTriple — eksen çözümü", () => {
  const r = (peakZ) => ({ available: true, peakZ, keepRatio: 0.02, excursions: 2 });

  it("tek eksenle ayrım YAPILMAZ", () => {
    const out = resolveMagnetTriple({ magnet_x: [r(0), r(400)] });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("tek eksen");
  });

  it("üç ayrı sütun üç eksene oturur (baskınlık oranıyla)", () => {
    const out = resolveMagnetTriple({
      magnet_x: [r(0), r(400), r(40), r(10)],
      magnet_y: [r(0), r(40), r(400), r(40)],
      magnet_z: [r(0), r(10), r(40), r(400)],
    });
    expect(out.ok).toBe(true);
    expect(out.axisOf).toEqual({ 1: "X", 2: "Y", 3: "Z" });
    expect(out.dominance[1]).toBeCloseTo(10, 6);
  });

  it("aynı sütun her eksende en güçlüyse çözüm BAŞARISIZ (eksen yazılmaz)", () => {
    const out = resolveMagnetTriple({
      magnet_x: [r(0), r(400)],
      magnet_y: [r(0), r(400)],
      magnet_z: [r(0), r(400)],
    });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("baskın sütun yok");
    expect(out.axisOf).toEqual({});
  });

  it("baskın olmayan sütun eksene yazılmaz", () => {
    // #2 her eksende aynı tepkiyi veriyor: hangi bileşen olduğu bilinmiyor.
    const out = resolveMagnetTriple({
      magnet_x: [r(0), r(400), r(10)],
      magnet_y: [r(0), r(380), r(400)],
      magnet_z: [r(0), r(360), r(20)],
    });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("baskın sütun yok");
  });
});
