import { describe, it, expect } from "vitest";
import {
  DEFAULT_TIER_FILTER,
  MEASURED_TIER_KEY,
  TIER_KEYS,
  rowBucketAssignments,
  filterRowsByTier,
  isTierVisible,
  normaliseTierFilter,
  objectListHeadline,
  tierFilterNoteText,
  tierFilterSummary,
  tierKeyFor,
  tierStatsText,
  tierToggles,
  tierBadgeLines,
  TIER_BADGE_TITLE,
  toggleTier,
} from "../tierFilter.js";
import { hybridObjectRows } from "../objectSummary.js";

/**
 * tierFilter.test.js — kademe süzgeci kararı (güçlü · orta · zayıf) SAF
 * fonksiyonlardan ölçülür.
 *
 * Sözleşme:
 *   1. Karar TEK yerde: eksik/bozuk girdi varsayılana düşer (uydurma gizleme
 *      yok), bilinmeyen kademe açılmaz.
 *   2. Kademesi olmayan ÖLÇÜLÜ satır (ELIC/CSV modeli) "orta" sayılır — güç
 *      sırası `objectSummary`ten türetilir, ikinci bir eşleme yok.
 *   3. Süzgeç SİLMEZ: `filterRowsByTier` yalnız böler ve kaç tespitin
 *      gizlendiğini söyler; sayaç metinleri neyin gizli olduğunu ve verinin
 *      durduğunu yazar.
 *   4. Hepsi süzülmüşse liste başlığı "obje yok" DEMEZ — kaç tespitin gizli
 *      olduğunu söyler.
 *
 * Panel/sahne entegrasyonu (liste + kademe grubu görünürlüğü) ayrı ölçülür:
 * `objectListScope.test.js` (panel çıktısı) ve `weakPointMarkers.test.js`
 * (sahne kademe grupları).
 */

const ROWS = Object.freeze([
  { tier: "confirmed", type: "chamber", label: "ODA", source: "füzyon" },
  { tier: "candidate", type: "tunnel", label: "TÜNEL", source: "füzyon" },
  { tier: "noise", type: "metal", label: "METAL", source: "füzyon" },
  { tier: "noise", type: "void", label: "BOŞLUK", source: "füzyon" },
  // Kademesiz ÖLÇÜLÜ satır (ELIC/CSV modeli) → "orta"
  { type: "chamber", label: "ODA", source: "ELIC", widthM: 2, lengthM: 2 },
]);

describe("normaliseTierFilter", () => {
  it("bozuk/eksik girdi varsayılana düşer — uydurma gizleme yok", () => {
    expect(normaliseTierFilter(null)).toEqual(DEFAULT_TIER_FILTER);
    expect(normaliseTierFilter(undefined)).toEqual(DEFAULT_TIER_FILTER);
    expect(normaliseTierFilter("noise")).toEqual(DEFAULT_TIER_FILTER);
    expect(normaliseTierFilter(["confirmed"])).toEqual(DEFAULT_TIER_FILTER);
    expect(normaliseTierFilter({ noise: "hayır", bilinmeyen: false })).toEqual(DEFAULT_TIER_FILTER);
  });

  it("yalnız boolean kabul eder, eksikleri varsayılandan tamamlar", () => {
    expect(normaliseTierFilter({ noise: false })).toEqual({ confirmed: true, candidate: true, noise: false });
    expect(normaliseTierFilter({ confirmed: false, candidate: false, noise: false }))
      .toEqual({ confirmed: false, candidate: false, noise: false });
  });

  it("kademe listesi güç sırasındadır (en güçlü önce)", () => {
    expect(TIER_KEYS).toEqual(["confirmed", "candidate", "noise"]);
  });
});

describe("rowBucketAssignments — satır → sahne kova ataması", () => {
  it("ref'i olan HER satırı verir (ölçülü + füzyon); ref'sizi atlar", () => {
    const elic = { kind: "room" };
    const csv = { strength: 0.9 };
    const fusion = { zScore: 1.2 };
    expect(rowBucketAssignments([
      { source: "ELIC", ref: elic, tier: "noise" },
      { source: "CSV", ref: csv, tier: null },
      // Füzyon tespitinin kademesi z-skor/alan kanalından kayar; taşımaya girer.
      { source: "füzyon", ref: fusion, tier: "confirmed" },
      // Sahne nesnesi bulunamayacak satır taşınmaz.
      { source: "ELIC", tier: "noise" },
      null,
    ])).toEqual([
      { ref: elic, tier: "noise" },
      // Kanıtı okunamayan satır "orta"ya düşer — tek varsayılan (`tierKeyFor`).
      { ref: csv, tier: MEASURED_TIER_KEY },
      { ref: fusion, tier: "confirmed" },
    ]);
    expect(rowBucketAssignments()).toEqual([]);
  });
});

describe("tierKeyFor / isTierVisible", () => {
  it("kademesi olmayan ölçülü satır 'orta' sayılır", () => {
    expect(MEASURED_TIER_KEY).toBe("candidate");
    expect(tierKeyFor({ tier: "noise" })).toBe("noise");
    expect(tierKeyFor({ tier: "confirmed" })).toBe("confirmed");
    expect(tierKeyFor({ tier: "uydurma" })).toBe("candidate");
    expect(tierKeyFor({})).toBe("candidate");
    expect(tierKeyFor(null)).toBe("candidate");
  });

  it("görünürlük kararı süzgeçten ve kademeden okunur", () => {
    expect(isTierVisible({ noise: false }, "noise")).toBe(false);
    expect(isTierVisible({ noise: false }, { tier: "noise" })).toBe(false);
    expect(isTierVisible({ noise: false }, { tier: "confirmed" })).toBe(true);
    // Kademesiz ölçülü satır "orta" kovasını izler.
    expect(isTierVisible({ candidate: false }, { widthM: 2 })).toBe(false);
    // Bilinmeyen kademe anahtarı görünür sayılmaz (uydurma açma yok).
    expect(isTierVisible(DEFAULT_TIER_FILTER, "hayali")).toBe(false);
  });
});

describe("toggleTier", () => {
  it("tek kademeyi çevirir, girdiyi DEĞİŞTİRMEZ, sonucu normalize eder", () => {
    const before = { confirmed: true, candidate: true, noise: false };
    const after = toggleTier(before, "noise");
    expect(after).toEqual({ confirmed: true, candidate: true, noise: true });
    expect(before.noise).toBe(false);
    // Eksik girdi varsayılanla tamamlanır.
    expect(toggleTier({ noise: false }, "confirmed")).toEqual({ confirmed: false, candidate: true, noise: false });
  });

  it("bilinmeyen kademe filtreyi değiştirmez", () => {
    expect(toggleTier({ noise: false }, "hayali")).toEqual({ confirmed: true, candidate: true, noise: false });
  });
});

describe("tierFilterSummary / filterRowsByTier", () => {
  it("kademe dağılımını sayar; ölçülü satırı orta kovasına yazar", () => {
    const s = tierFilterSummary(ROWS, DEFAULT_TIER_FILTER);
    expect(s.counts).toEqual({ confirmed: 1, candidate: 2, noise: 2, total: 5 });
    expect(s.visible).toBe(5);
    expect(s.hidden).toBe(0);
    expect(s.anyHidden).toBe(false);
    expect(s.hiddenByTier).toEqual([]);
  });

  it("süzülen kademeyi ve sayısını söyler (satırlar silinmez)", () => {
    const filter = { noise: false };
    const { rows, hidden, summary } = filterRowsByTier(ROWS, filter);
    expect(rows).toHaveLength(3);
    expect(rows.some((r) => r.tier === "noise")).toBe(false);
    // Kademesiz ÖLÇÜLÜ satır ortada kalır (kapatılmadı).
    expect(rows.some((r) => r.source === "ELIC")).toBe(true);
    expect(hidden).toBe(2);
    expect(summary.hiddenByTier).toEqual([{ key: "noise", label: "zayıf", count: 2, visible: false }]);
    // Girdi dizisi değişmez (silme yok).
    expect(ROWS).toHaveLength(5);
  });

  it("orta kapatılınca ölçülü satırlar da gizlenir", () => {
    const { rows, summary } = filterRowsByTier(ROWS, { candidate: false });
    expect(rows.map((r) => r.tier || "ölçülü")).toEqual(["confirmed", "noise", "noise"]);
    expect(summary.counts.candidate).toBe(2);
    expect(summary.hidden).toBe(2);
  });

  it("dizi/boş girdi güvenli", () => {
    expect(filterRowsByTier(null, null).rows).toEqual([]);
    expect(tierFilterSummary([null, "x"], null).counts.total).toBe(0);
  });
});

describe("sayaç metinleri — ne gizli, hiçbir şey silinmedi", () => {
  const hidden = tierFilterSummary(ROWS, { noise: false });

  it("süzgeç notu gizli kademeyi ve verinin durduğunu yazar", () => {
    const text = tierFilterNoteText(hidden);
    expect(text).toContain("zayıf 2 gizli");
    expect(text).toContain("3/5 gösteriliyor");
    expect(text).toContain("hiçbiri silinmedi");
    expect(text).toContain("veride duruyor");
  });

  it("hiçbir kademe süzülmüyorsa 'hepsi listede' der", () => {
    const text = tierFilterNoteText(tierFilterSummary(ROWS, null));
    expect(text).toContain("5 tespitin hepsi listede ve 3B sahnede");
    expect(text).not.toContain("gizli");
  });

  it("satır yoksa not üretilmez (analiz öncesi statik metin kalır)", () => {
    expect(tierFilterNoteText(tierFilterSummary([], null))).toBe("");
    expect(tierStatsText(tierFilterSummary([], null))).toBe("tespit yok");
  });

  it("özet satırı süzgeci gizlemez: kaç tespit listede, kaçı süzüldü", () => {
    expect(tierStatsText(hidden)).toBe("5 tespit · 3 listede ve sahnede · süzülen: zayıf 2");
    expect(tierStatsText(tierFilterSummary(ROWS, null))).toBe("5 tespit (hepsi listede ve sahnede)");
  });

  it("hepsi süzülmüşse başlık 'obje yok' DEMEZ", () => {
    const all = tierFilterSummary(ROWS, { confirmed: false, candidate: false, noise: false });
    const { rows } = filterRowsByTier(ROWS, { confirmed: false, candidate: false, noise: false });
    expect(objectListHeadline(rows, all)).toBe("Hiç obje gösterilmiyor — 5 tespitin hepsi kademe süzgecinde gizli");
    // Boş liste gerçekten boşsa eski dil korunur.
    expect(objectListHeadline([], tierFilterSummary([], null))).toBe("Belirgin obje yok");
  });

  it("başlık gösterilen satırları sayar (süzülmüşler sayılmaz)", () => {
    const { rows, summary } = filterRowsByTier(
      hybridObjectRows({ fusionDetections: ROWS.map((r, i) => ({ ...r, x: i, y: -1, z: 0 })) }).rows,
      { noise: false },
    );
    expect(objectListHeadline(rows, summary)).toContain("3 ");
    expect(summary.counts.total).toBe(5);
  });
});

describe("tierToggles — düğme modeli (panel yalnız basar)", () => {
  it("her kademe için sayı + gizli durumu ve dürüst ipucu verir", () => {
    const toggles = tierToggles(tierFilterSummary(ROWS, { noise: false }));
    expect(toggles.map((t) => t.key)).toEqual(["confirmed", "candidate", "noise"]);
    expect(toggles.map((t) => t.text)).toEqual(["● güçlü 1", "◌ orta 2", "· zayıf 2"]);
    expect(toggles.map((t) => t.visible)).toEqual([true, true, false]);
    expect(toggles[0].title).toContain("listede ve 3B sahnede (1 tespit)");
    expect(toggles[2].title).toContain("gizli (2 tespit)");
    expect(toggles[2].title).toContain("veride duruyor");
  });

  it("satır yoksa sayı uydurmaz (analiz sonrası sayılır)", () => {
    const toggles = tierToggles(tierFilterSummary([], null));
    expect(toggles.map((t) => t.text)).toEqual(["● güçlü", "◌ orta", "· zayıf"]);
    expect(toggles[0].title).toContain("analiz sonrası sayılır");
  });
});

/**
 * Sahne içi KADEME künyesi: operatör 3B'ye bakarken sayıları ve gizli kademeyi
 * yan paneli okumadan görür. Sözleşme: satırlar PANELİN okuduğu özetin
 * AYNISIndan üretilir (ikinci sayım/sözcük yok) ve tespit yoksa künye
 * ÜRETİLMEZ — analiz öncesi sahneye uydurma sayaç yazılmaz.
 */
describe("tierBadgeLines — sahne içi künye (saf)", () => {
  it("tespit yoksa künye üretilmez", () => {
    expect(tierBadgeLines(null)).toBe(null);
    expect(tierBadgeLines(tierFilterSummary([], null))).toBe(null);
    expect(tierBadgeLines({ counts: { total: 0 } })).toBe(null);
  });

  it("kademe sayaçlarını panel düğmeleriyle AYNI metinden yazar", () => {
    const summary = tierFilterSummary(ROWS, DEFAULT_TIER_FILTER);
    const badge = tierBadgeLines(summary);
    expect(badge.title).toBe(TIER_BADGE_TITLE);
    expect(badge.lines[0]).toBe("🧲 Kademe süzgeci");
    // Düğme metniyle BİREBİR: künye kendi sayısını üretmez.
    expect(badge.lines[1]).toBe(tierToggles(summary).map((t) => t.text).join(" · "));
    expect(badge.lines[1]).toBe("● güçlü 1 · ◌ orta 2 · · zayıf 2");
    expect(badge.lines[2]).toBe("hepsi açık · 5 tespit sahnede");
    expect(badge.total).toBe(5);
    expect(badge.visible).toBe(5);
    expect(badge.hidden).toBe(0);
  });

  it("süzülmüş kademeyi ADIYLA ve 'silinmedi' diyerek yazar", () => {
    const badge = tierBadgeLines(tierFilterSummary(ROWS, { noise: false }));
    expect(badge.lines[2]).toBe("zayıf 2 gizli · 3/5 sahnede (silinmedi)");
    expect(badge.hidden).toBe(2);
    const all = tierBadgeLines(tierFilterSummary(ROWS, { confirmed: false, candidate: false, noise: false }));
    expect(all.lines[2]).toBe("güçlü 1 · orta 2 · zayıf 2 gizli · 0/5 sahnede (silinmedi)");
  });
});
