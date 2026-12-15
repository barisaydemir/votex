import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_GUIDANCE_BANDS,
  GUIDANCE_BAND_KEYS,
  GUIDANCE_MANUAL_HEADING,
  GUIDANCE_NO_HEADING,
  GUIDANCE_NEAR_M,
  GUIDANCE_SWING_LIMIT_DEG_PER_SEC,
  GUIDANCE_SAMPLE_LIMIT,
  GUIDANCE_SUGGEST_MIN_SAMPLES,
  bandDistribution,
  bandLimitsFromQuantiles,
  distributionText,
  guidanceBandsFromLimits,
  guidanceModel,
  normaliseGuidanceSamples,
  guidanceTuneNoteText,
  normaliseGuidanceBands,
  relativeBearingDeg,
  swingDegPerSec,
  turnInstruction,
} from "../targetGuidance.js";

/** Ölçülmüş ba: harita düzleminde +x'e bakan cihaz (sağa bakıyor). */
const FACING_EAST = { ok: true, direction: [1, 0, 0], label: "%100 doğu", deg: 0 };

/** Tespit: `targetRange` biçiminde menzil taşır. */
function det({ bearingDeg = 0, rangeM = 5, text = "bana 5 m · 0° · veri çerçevesi", reason = null } = {}) {
  return {
    type: "metal",
    label: "Metal",
    range: { ok: true, bearingDeg, rangeM, rangeUnits: rangeM, reason, text },
  };
}

describe("relativeBearingDeg — işaret kuralı (sağ = +)", () => {
  it("cihaz +x'e bakarken haritada aşağıdaki hedef SAĞDA (+90°)", () => {
    // Harita y'si aşağı: kerteriz 90° = cihazın sağı.
    expect(relativeBearingDeg(FACING_EAST, 90)).toBe(90);
    expect(relativeBearingDeg(FACING_EAST, 270)).toBe(-90);
    expect(relativeBearingDeg(FACING_EAST, 0)).toBe(0);
  });

  it("tam arka: 180° işareti korunur (ön/arka karışmaz)", () => {
    expect(Math.abs(relativeBearingDeg(FACING_EAST, 180))).toBe(180);
  });

  it("cihaz +y'ye bakarken aynı hedef önünde kalır", () => {
    const facingSouth = { ok: true, direction: [0, 0, 1], deg: 90 };
    expect(relativeBearingDeg(facingSouth, 90)).toBe(0);
  });

  it("yön ölçülmediyse null — 0 uydurulmaz", () => {
    expect(relativeBearingDeg({ ok: false, reason: "pusula kanıtı yok" }, 90)).toBeNull();
    expect(relativeBearingDeg(null, 90)).toBeNull();
    expect(relativeBearingDeg(FACING_EAST, null)).toBeNull();
    expect(relativeBearingDeg(FACING_EAST, "")).toBeNull();
  });
});

describe("turnInstruction — bantlar gösterim politikası", () => {
  it("12° içinde düz, 35° içinde hafif, 110° içinde dön", () => {
    expect(turnInstruction({ relativeDeg: 0 }).text).toContain("düz git");
    expect(turnInstruction({ relativeDeg: 10 }).key).toBe("duz");
    expect(turnInstruction({ relativeDeg: 30 }).text).toBe("hafif sağa dön");
    expect(turnInstruction({ relativeDeg: -30 }).text).toBe("hafif sola dön");
    expect(turnInstruction({ relativeDeg: 60 }).text).toBe("sağa dön");
    expect(turnInstruction({ relativeDeg: -60 }).text).toBe("sola dön");
  });

  it("yanda ve arkada ayrı cümle (operatörün örnekleri)", () => {
    expect(turnInstruction({ relativeDeg: 130 }).text).toBe("hedef sağ yanında — sağa dön");
    expect(turnInstruction({ relativeDeg: 145 }).text).toBe("hedef arkanda, arka sağında");
    expect(turnInstruction({ relativeDeg: -150 }).text).toBe("hedef arkanda, arka solunda");
    expect(turnInstruction({ relativeDeg: 175 }).text).toBe("hedef arkanda, arka sağında");
  });

  it("yakında çok yavaş denir; metre kanıtsızsa yakınlık iddiası yok", () => {
    expect(turnInstruction({ relativeDeg: 30, distanceM: GUIDANCE_NEAR_M - 0.5 }).text).toBe("çok yavaş sağa dön");
    expect(turnInstruction({ relativeDeg: 60, distanceM: 1 }).text).toBe("çok yavaş sağa dön");
    expect(turnInstruction({ relativeDeg: 60, distanceM: null }).text).toBe("sağa dön");
  });

  it("açı yoksa dönüş cümlesi yok", () => {
    expect(turnInstruction({ relativeDeg: null })).toBeNull();
  });
});

describe("swingDegPerSec — cihazı sabit tut ölçümü", () => {
  it("360° sarmasını doğru okur (340° → 10° = 30°, 330 değil)", () => {
    expect(swingDegPerSec({ fromDeg: 340, toDeg: 10, dtMs: 1000 })).toBe(30);
  });

  it("süre/açı yoksa null", () => {
    expect(swingDegPerSec({ fromDeg: 0, toDeg: 10, dtMs: 0 })).toBeNull();
    expect(swingDegPerSec({ fromDeg: null, toDeg: 10, dtMs: 500 })).toBeNull();
  });
});

const panelSource = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const htmlSource = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");

describe("ölçüm halkası — kalıcı, sınırlı, bozuk satır düşer", () => {
  it("geçersiz örnekler yazılmaz; geçerli örnek alanları tamamlanır", () => {
    const out = normaliseGuidanceSamples([
      { deg: 12.34, at: 1000.7 },
      { deg: null, at: 1000 },
      { deg: 200, at: 1000 },
      { deg: "x", at: 1000 },
      { deg: -35, at: 2000, distanceM: -3 },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ deg: 12.3, at: 1001, distanceM: null });
    expect(out[1]).toEqual({ deg: -35, at: 2000, distanceM: null });
    expect(normaliseGuidanceSamples(null)).toEqual([]);
  });

  it("halka en yeni N örneği tutar", () => {
    const many = Array.from({ length: GUIDANCE_SAMPLE_LIMIT + 20 }, (_, i) => ({ deg: i % 10, at: i }));
    const out = normaliseGuidanceSamples(many);
    expect(out).toHaveLength(GUIDANCE_SAMPLE_LIMIT);
    expect(out[out.length - 1].at).toBe(GUIDANCE_SAMPLE_LIMIT + 19);
  });
});

describe("ölçüm dağılımı — bant payı + yüzdelikler", () => {
  it("bantları sayar, payları toplar, yüzdelikleri hesaplar", () => {
    const samples = [0, 5, 20, 30, 60, 120, 170].map((deg, i) => ({ deg, at: i }));
    const dist = bandDistribution(samples);
    expect(dist.n).toBe(7);
    expect(dist.counts).toEqual({ duz: 2, hafif: 2, don: 1, yan: 1, arka: 1 });
    const sum = Object.values(dist.shares).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 6);
    expect(dist.quantiles.p50).toBeCloseTo(30, 6);
  });

  it("ölçüm yoksa sayı üretmez", () => {
    expect(bandDistribution([]).n).toBe(0);
    expect(bandDistribution([]).quantiles.p50).toBeNull();
  });
});

describe("öneri — ölçülen yüzdeliklerden, eşik ve doğrulama modülde", () => {
  const q = { p25: 8, p50: 30, p85: 95, p95: 130 };

  it("yeterli örnek varsa sınırları yüzdeliklerden kurar", () => {
    const out = bandLimitsFromQuantiles(q, { samples: 120 });
    expect(out.ok).toBe(true);
    expect(out.limits).toEqual([8, 30, 95, 130]);
  });

  it("örnek azsa öneri YOK (varsayılan değişmez)", () => {
    const out = bandLimitsFromQuantiles(q, { samples: GUIDANCE_SUGGEST_MIN_SAMPLES - 1 });
    expect(out.ok).toBe(false);
    expect(out.limits).toEqual([...DEFAULT_GUIDANCE_BANDS]);
    expect(out.reason).toContain(String(GUIDANCE_SUGGEST_MIN_SAMPLES - 1));
  });

  it("yüzdelikler artan çıkmazsa öneri yok", () => {
    const out = bandLimitsFromQuantiles({ p25: 20, p50: 20, p85: 20, p95: 20 }, { samples: 100 });
    expect(out.ok).toBe(false);
    expect(out.limits).toEqual([...DEFAULT_GUIDANCE_BANDS]);
  });
});

describe("ölçüm satırı — sayı uydurmaz", () => {
  it("örnek yoksa eşiği söyler, varsa yüzdelikleri yazar", () => {
    expect(distributionText({ n: 0 })).toContain("ölçüm yok");
    const dist = bandDistribution([0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((deg, i) => ({ deg, at: i })));
    const text = distributionText(dist);
    expect(text).toContain("10 örnek");
    expect(text).toContain("pay: düz");
    expect(text).toContain(`öneri için ${GUIDANCE_SUGGEST_MIN_SAMPLES} örnek gerekir`);
  });
});

describe("bağlantı (kaynak kilidi)", () => {
  it("panel yönlendirmeyi renderAnalysis içinden TEK yoldan yazar", () => {
    expect(panelSource).toContain('from "./targetGuidance.js"');
    expect(panelSource).toContain("guidanceModel({");
    const render = panelSource.slice(panelSource.indexOf("function renderAnalysis()"));
    const body = render.slice(0, render.indexOf("function onListKeyDown"));
    expect(body).toContain("syncTargetGuidance(");
  });

  it("ayar kutusu + sayaç bağlı (index.html · panel · uiMemory)", () => {
    for (const id of ["live-guid-duz", "live-guid-hafif", "live-guid-don", "live-guid-yan", "btn-live-guidance-reset", "live-guidance-tune-note"]) {
      expect(htmlSource).toContain(`id="${id}"`);
    }
    expect(panelSource).toContain("rememberGuidanceBands(");
    expect(panelSource).toContain("guidanceBandsFromLimits(panel.guidanceBands)");
    const memory = readFileSync(new URL("../../app/uiMemory.js", import.meta.url), "utf8");
    expect(memory).toContain("guidanceBands: normaliseGuidanceBands(source.guidanceBands)");
    expect(memory).toContain("export function rememberGuidanceBands");
  });

  it("ölçüm halkası + öneri düğmeleri bağlı", () => {
    for (const id of ["btn-live-guidance-suggest", "btn-live-guidance-clear", "live-guidance-measure-note"]) {
      expect(htmlSource).toContain(`id="${id}"`);
    }
    expect(panelSource).toContain("recordGuidanceSample(");
    expect(panelSource).toContain("rememberGuidanceSamples(");
    expect(panelSource).toContain("bandLimitsFromQuantiles(");
  });

  it("ölçüm satırı katlanırın DIŞINDA (kart açıkken görünür)", () => {
    const note = htmlSource.indexOf('id="live-guidance-tune-note"');
    const fold = htmlSource.indexOf('id="live-guidance-tune"');
    expect(note).toBeGreaterThan(-1);
    expect(fold).toBeGreaterThan(-1);
    expect(note).toBeLessThan(fold);
  });

  it("satır index.html'de ve varsayılan gizli", () => {
    expect(htmlSource).toContain(`id="${"live-target-guidance"}"`);
    expect(htmlSource).toMatch(/id="live-target-guidance"[^>]*hidden/);
  });
});

describe("bant ayarı — tek doğrulama yeri", () => {
  it("varsayılan dört sınır; tablo arta kalan 180°'yi arka bandı yapar", () => {
    expect(DEFAULT_GUIDANCE_BANDS).toEqual([12, 35, 110, 140]);
    const table = guidanceBandsFromLimits(DEFAULT_GUIDANCE_BANDS);
    expect(table.map((band) => band.key)).toEqual([...GUIDANCE_BAND_KEYS]);
    expect(table[table.length - 1].maxAbsDeg).toBe(180);
  });

  it("artan sınırlar kabul edilir (dar ya da geniş)", () => {
    expect(normaliseGuidanceBands([5, 10, 20, 30])).toEqual([5, 10, 20, 30]);
    expect(normaliseGuidanceBands([30, 70, 150, 179])).toEqual([30, 70, 150, 179]);
    // Ondalık girdi tam sayıya yuvarlanır (input type=number).
    expect(normaliseGuidanceBands([9.4, 34.6, 110, 140])).toEqual([9, 35, 110, 140]);
  });

  it("bozuk girdi VARSAYILANa döner (sahada açılmaz)", () => {
    expect(normaliseGuidanceBands([12, 35, 110])).toEqual([12, 35, 110, 140]);
    expect(normaliseGuidanceBands([35, 12, 110, 140])).toEqual([12, 35, 110, 140]);
    expect(normaliseGuidanceBands([0, 35, 110, 140])).toEqual([12, 35, 110, 140]);
    expect(normaliseGuidanceBands([12, 12, 110, 140])).toEqual([12, 35, 110, 140]);
    expect(normaliseGuidanceBands([12, 35, 110, 180])).toEqual([12, 35, 110, 140]);
    expect(normaliseGuidanceBands(["a", 35, 110, 140])).toEqual([12, 35, 110, 140]);
    expect(normaliseGuidanceBands(null)).toEqual([12, 35, 110, 140]);
  });

  it("sınırlar sınıflamayı GERÇEKTEN değiştirir (dar ve geniş tablo)", () => {
    const narrow = guidanceBandsFromLimits([5, 10, 20, 30]);
    const wide = guidanceBandsFromLimits([30, 70, 150, 179]);
    expect(turnInstruction({ relativeDeg: 25, bands: narrow }).key).toBe("yan");
    expect(turnInstruction({ relativeDeg: 25, bands: wide }).key).toBe("duz");
    expect(turnInstruction({ relativeDeg: 25 }).key).toBe("hafif");
  });

  it("guidanceModel bantları geçirir ve band alanını yazar", () => {
    const model = guidanceModel({
      detection: det({ bearingDeg: 25 }),
      facing: FACING_EAST,
      bands: guidanceBandsFromLimits([5, 10, 20, 30]),
    });
    expect(model.band).toBe("yan");
    expect(model.text).toContain("hedef sağ yanında");
  });

  it("ölçüm satırı: sayaçlar + son açı, sayaç boşken dürüst cümle", () => {
    expect(guidanceTuneNoteText({})).toContain("henüz bant çalışmadı");
    const text = guidanceTuneNoteText({ hits: { duz: 3, hafif: 7, don: 0, yan: 2, arka: 1 }, lastDeg: -35.4 });
    expect(text).toContain("düz 3");
    expect(text).toContain("hafif 7");
    expect(text).toContain("arka 1");
    expect(text).toContain("son açı 35,4° solda");
  });
});

describe("guidanceModel — satır modeli", () => {
  it("saat + menzil + sağ/sol cümlesi tek satırda", () => {
    const model = guidanceModel({
      detection: det({ bearingDeg: 35, rangeM: 4.2, text: "bana 4,2 m · 35° · veri çerçevesi" }),
      facing: FACING_EAST,
      atText: "12:34:05",
    });
    expect(model.visible).toBe(true);
    expect(model.text).toContain("12:34:05'te bulundu");
    expect(model.text).toContain("bana 4,2 m · 35° · veri çerçevesi");
    expect(model.text).toContain("35° sağda");
    // Ölçüm halkasına yazılacak mesafe modelden gelir (panel yeniden okumaz).
    expect(model.distanceM).toBe(4.2);
    expect(model.text).toContain("hafif sağa dön");
    expect(model.alert).toBeNull();
  });

  it("cihaz yönü ölçülmediyse dönüş yazılmaz, sebep yazar", () => {
    const model = guidanceModel({
      detection: det({ bearingDeg: 35 }),
      facing: { ok: false, reason: "pusula kanıtı yok" },
    });
    expect(model.text).toContain(GUIDANCE_NO_HEADING);
    // Dönüş CÜMLESİ yok ("dönüş yazılmadı" sebebi "dön" harflerini taşır).
    expect(model.text).not.toMatch(/(sağa|sola|hafif|çok yavaş) dön/);
    expect(model.relativeDeg).toBeNull();
    expect(model.turn).toBeNull();
  });

  it("elle girilen yön yönlendirmeyi TAMAMLAR ama 'cihaz yönüne göre' DEMEZ", () => {
    const model = guidanceModel({
      detection: det({ bearingDeg: 300 }),
      // 270° bakan cihaz; hedef 300° → +30° sağda (harita dili).
      facing: {
        ok: true,
        deg: 270,
        direction: [0, 0, -1],
        label: "270° · elle girildi — doğrulanmadı",
        manual: true,
      },
    });
    expect(model.visible).toBe(true);
    expect(model.manual).toBe(true);
    expect(model.text).toContain(GUIDANCE_MANUAL_HEADING);
    expect(model.text).not.toContain("cihaz yönüne göre");
    expect(model.relativeDeg).toBe(30);
    expect(model.text).toContain("hafif sağa dön");
  });

  it("ölçülmüş yönde cümle değişmez (elle etiketi sızmaz)", () => {
    const model = guidanceModel({ detection: det({ bearingDeg: 35 }), facing: FACING_EAST });
    expect(model.manual).toBe(false);
    expect(model.text).toContain("cihaz yönüne göre");
    expect(model.text).not.toContain(GUIDANCE_MANUAL_HEADING);
  });

  it("menzil yoksa sayı uydurulmaz (tespitin sebebi yazılır)", () => {
    const model = guidanceModel({
      detection: { type: "metal", range: { ok: false, bearingDeg: null, rangeM: null, text: "", reason: "iki nokta okunamadı — menzil yazılmadı" } },
      facing: FACING_EAST,
    });
    expect(model.text).toContain("iki nokta okunamadı — menzil yazılmadı");
    expect(model.text).not.toMatch(/\d+,\d+ m/);
  });

  it("tespit yoksa satır gizli", () => {
    expect(guidanceModel({}).visible).toBe(false);
    expect(guidanceModel({ detection: null, facing: FACING_EAST }).visible).toBe(false);
  });

  it("hızlı ba salınımında 'cihazı sabit tut' uyarısı çıkar", () => {
    const fast = guidanceModel({
      detection: det(),
      facing: FACING_EAST,
      headingPrevDeg: 0,
      headingNowDeg: 60,
      dtMs: 1000,
    });
    expect(fast.swingDegPerSec).toBe(60);
    expect(fast.alert).toContain("cihazı sabit tut");
    const slow = guidanceModel({
      detection: det(),
      facing: FACING_EAST,
      headingPrevDeg: 0,
      headingNowDeg: GUIDANCE_SWING_LIMIT_DEG_PER_SEC / 2,
      dtMs: 1000,
    });
    expect(slow.alert).toBeNull();
  });
});
