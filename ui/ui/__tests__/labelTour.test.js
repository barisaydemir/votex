/**
 * labelTour.test.js — toplu inceleme turunun sözleşmesi.
 *
 * Doğrulanan davranış:
 *   • tur YALNIZ ekrandaki kartları gezer (ikinci bir yapı listesi türetmez),
 *   • işaretli kart turda sorulmaz (tekrar işaret istemek yanlış karar üretir),
 *   • atlama karar DEĞİLDİR — pakete yazılmaz, sayaçta "atlandı" görünür,
 *   • liste her karardan sonra yeniden çizilse de tur focusId ile devam eder,
 *   • tuş eşlemesi tek kaynaktan (`TOUR_KEYS`) gelir; tur kapalıyken tuş yenmez.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  TOUR_HINT,
  TOUR_KEYS,
  createLabelTour,
  formatTourProgress,
  formatTourSummary,
  isTextEntryTarget,
  tourCandidates,
} from "../labelTour.js";

function card(focusId, status = "") {
  const classes = new Set();
  return {
    dataset: { focusId, labelStatus: status },
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    classes,
    scrolled: 0,
    scrollIntoView() {
      this.scrolled += 1;
    },
  };
}

function hostWith(cards) {
  const classes = new Set();
  return {
    cards,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    classes,
    querySelectorAll: (selector) =>
      selector === ".structure-card[data-focus-id]" ? cards : [],
  };
}

describe("tourCandidates", () => {
  it("kararı olan kartı atlar, gerisini sırayla verir", () => {
    const host = hostWith([
      card("chamber-0"),
      card("chamber-1", "confirmed"),
      card("tunnel-0", "rejected"),
      card("metal-0"),
    ]);
    expect(tourCandidates(host.cards)).toEqual(["chamber-0", "metal-0"]);
  });

  it("kimliksiz kartı ve tekrarı almaz", () => {
    expect(tourCandidates([card(""), card("chamber-0"), card("chamber-0")])).toEqual([
      "chamber-0",
    ]);
  });

  it("boş/kart olmayan girdi boş kuyruk demektir", () => {
    expect(tourCandidates(null)).toEqual([]);
    expect(tourCandidates([undefined])).toEqual([]);
  });
});

describe("formatTourProgress / formatTourSummary", () => {
  it("sıra, kararlar ve atlanan birlikte yazılır", () => {
    expect(formatTourProgress({ index: 3, total: 8, confirmed: 1, rejected: 1, skipped: 1 }))
      .toBe("3/8 · 1 ✓ · 1 ✗ · 1 atlandı");
    expect(formatTourProgress({ index: 1, total: 2, confirmed: 0, rejected: 0 }))
      .toBe("1/2 · 0 ✓ · 0 ✗");
  });

  it("sıra toplamı aşmaz, toplam yoksa 'yapı yok' der", () => {
    expect(formatTourProgress({ index: 99, total: 4 })).toContain("4/4");
    expect(formatTourProgress({ total: 0 })).toBe("Tur: işaretlenecek yapı yok");
  });

  it("tamamlanan ve durdurulan tur ayrı söylenir; işaretsizler gizlenmez", () => {
    expect(formatTourSummary({ reason: "complete", total: 3, confirmed: 2, rejected: 1 }))
      .toBe("Tur tamamlandı: 3/3 yapı işaretlendi · 2 ✓ · 1 ✗");
    expect(formatTourSummary({ reason: "stopped", total: 5, confirmed: 1, rejected: 0, skipped: 1 }))
      .toBe("Tur durduruldu: 1/5 yapı işaretlendi · 1 ✓ · 0 ✗ · 1 atlandı · 3 işaretsiz");
    expect(formatTourSummary({ total: 0 })).toBe("Tur: işaretlenecek yapı yok");
  });
});

describe("createLabelTour", () => {
  function makeTour(cards, extra = {}) {
    const host = hostWith(cards);
    const onVerdict = vi.fn();
    const onFocus = vi.fn();
    const onProgress = vi.fn();
    const onEnd = vi.fn();
    const tour = createLabelTour({
      root: () => host,
      onVerdict,
      onFocus,
      onProgress,
      onEnd,
      ...extra,
    });
    return { host, tour, onVerdict, onFocus, onProgress, onEnd };
  }

  it("kart yoksa tur başlamaz ve durum yazılmaz", () => {
    const { tour, onEnd, onProgress } = makeTour([]);
    expect(tour.start()).toBe(false);
    expect(tour.active).toBe(false);
    expect(onEnd).not.toHaveBeenCalled();
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ active: false, total: 0 }));
  });

  it("ilk adayı vurgular ve 3B'de odaklar", () => {
    const first = card("chamber-0");
    const second = card("chamber-1");
    const { host, tour, onFocus } = makeTour([first, second]);
    expect(tour.start()).toBe(true);
    expect(host.classes.has("sc-tour-active")).toBe(true);
    expect(first.classes.has("sc-tour-current")).toBe(true);
    expect(first.scrolled).toBe(1);
    expect(onFocus).toHaveBeenCalledWith("chamber-0");
    expect(tour.progress().text).toBe("1/2 · 0 ✓ · 0 ✗");
  });

  it("kararı aynı yola verir, sıradakine geçer, vurguyu taşır", () => {
    const first = card("chamber-0");
    const second = card("metal-0");
    const { tour, onVerdict, onFocus } = makeTour([first, second]);
    tour.start();
    tour.decide("confirmed");
    expect(onVerdict).toHaveBeenCalledWith("chamber-0", "confirmed");
    expect(first.classes.has("sc-tour-current")).toBe(false);
    expect(second.classes.has("sc-tour-current")).toBe(true);
    expect(onFocus).toHaveBeenLastCalledWith("metal-0");
    expect(tour.progress()).toMatchObject({ confirmed: 1, rejected: 0, remaining: 1 });
  });

  it("liste yeniden çizilse de (yeni düğümler) kuyruk focusId ile devam eder", () => {
    const { host, tour, onVerdict } = makeTour([card("chamber-0"), card("chamber-1")]);
    tour.start();
    tour.decide("confirmed");
    // `applyStructureVerdict` → `renderStructureList`: kartlar yeni nesneler.
    host.cards = [card("chamber-0", "confirmed"), card("chamber-1")];
    tour.decide("rejected");
    expect(onVerdict).toHaveBeenNthCalledWith(2, "chamber-1", "rejected");
    expect(tour.active).toBe(false);
  });

  it("atlama karar yazmaz ama sayılır", () => {
    const { tour, onVerdict, onProgress } = makeTour([card("chamber-0"), card("chamber-1")]);
    tour.start();
    tour.skip();
    expect(onVerdict).not.toHaveBeenCalled();
    expect(tour.progress()).toMatchObject({ skipped: 1, confirmed: 0, rejected: 0 });
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ skipped: 1 }));
  });

  it("son aday turu 'complete' ile bitirir, vurgu ve etkin sınıf kalkar", () => {
    const only = card("chamber-0");
    const { host, tour, onEnd } = makeTour([only]);
    tour.start();
    tour.decide("rejected");
    expect(tour.active).toBe(false);
    expect(host.classes.has("sc-tour-active")).toBe(false);
    expect(only.classes.has("sc-tour-current")).toBe(false);
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ reason: "complete", rejected: 1, total: 1, text: "" }));
  });

  it("durdurma sebebi taşınır, kararlar geri alınmaz", () => {
    const { tour, onEnd } = makeTour([card("chamber-0"), card("chamber-1")]);
    tour.start();
    tour.decide("confirmed");
    tour.stop("newImage");
    expect(tour.active).toBe(false);
    expect(onEnd).toHaveBeenLastCalledWith(expect.objectContaining({ reason: "newImage", confirmed: 1, total: 2 }));
  });

  it("kapalı turda stop/durum güvenli; tuş yenmez", () => {
    const { tour, onEnd } = makeTour([card("chamber-0")]);
    expect(tour.active).toBe(false);
    expect(tour.handleKey({ key: "Enter" })).toBe(false);
    expect(tour.stop()).toMatchObject({ active: false });
    expect(tour.decide("confirmed")).toBeNull();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("tuş eşlemesi tek kaynaktan: Enter/X/Boşluk/Esc", () => {
    const { tour, onVerdict, onEnd } = makeTour([
      card("chamber-0"),
      card("chamber-1"),
      card("chamber-2"),
      card("metal-0"),
    ]);
    tour.start();
    expect(tour.handleKey({ key: TOUR_KEYS.confirm[0] })).toBe(true);
    expect(tour.handleKey({ key: TOUR_KEYS.reject[0] })).toBe(true);
    expect(tour.handleKey({ key: TOUR_KEYS.skip[0] })).toBe(true);
    expect(onVerdict.mock.calls).toEqual([
      ["chamber-0", "confirmed"],
      ["chamber-1", "rejected"],
    ]);
    expect(tour.handleKey({ key: "Tab" })).toBe(false);
    expect(tour.handleKey({ key: TOUR_KEYS.stop[0] })).toBe(true);
    expect(onEnd).toHaveBeenLastCalledWith(expect.objectContaining({ reason: "stopped" }));
  });

  it("form alanında karar tuşu yutulmaz (yazı bozulmaz, tur açık kalır)", () => {
    const input = { tagName: "INPUT", isContentEditable: false };
    expect(isTextEntryTarget(input)).toBe(true);
    expect(isTextEntryTarget({ tagName: "DIV", closest: () => ({}) })).toBe(true);
    expect(isTextEntryTarget({ tagName: "DIV" })).toBe(false);
    expect(isTextEntryTarget(null)).toBe(false);

    const { tour, onVerdict } = makeTour([card("chamber-0"), card("chamber-1")]);
    tour.start();
    expect(tour.handleKey({ key: "x", target: input })).toBe(false);
    expect(tour.handleKey({ key: "Enter", target: { tagName: "TEXTAREA" } })).toBe(false);
    expect(onVerdict).not.toHaveBeenCalled();
    expect(tour.active).toBe(true);
    expect(tour.progress()).toMatchObject({ remaining: 2, current: "chamber-0" });
    // Alandan çıkınca (gövdeye basınca) tur kaldığı yerden karar alır.
    expect(tour.handleKey({ key: "Enter", target: { tagName: "BODY" } })).toBe(true);
    expect(onVerdict).toHaveBeenCalledWith("chamber-0", "confirmed");
  });

  it("ipucu metni tuş sözlüğüyle aynı dili konuşur", () => {
    expect(TOUR_HINT).toContain("Enter");
    expect(TOUR_HINT).toContain("Esc");
    expect(TOUR_HINT).toContain("Boşluk");
  });
});

/**
 * Bağlantı: tur, kart düğmesiyle AYNI karar yolundan geçmeli ve yeni kare
 * seçilince eski karenin turu bitmeli. Kaynak okunur çünkü `main.js` tarayıcı
 * girişidir (DOM'suz koşmaz) ve buradaki sözleşme sıraya bağlıdır.
 */
describe("main.js bağlantısı", () => {
  const mainSrc = readFileSync(join(process.cwd(), "ui", "main.js"), "utf8");
  const htmlSrc = readFileSync(join(process.cwd(), "index.html"), "utf8");

  it("kart düğmesi ve tur aynı yazım fonksiyonuna bağlanır", () => {
    expect(mainSrc).toContain("bindStructureVerdictApply(applyStructureVerdict)");
    expect(mainSrc).toMatch(/onVerdict: \(focusId, status\) => applyStructureVerdict\(focusId, status\)/);
    // İkinci bir etiket yazımı yok: tur `setStructureLabels`i doğrudan çağırmaz.
    const tourBlock = mainSrc.slice(mainSrc.indexOf("const labelTour = createLabelTour("));
    expect(tourBlock.slice(0, 1200)).not.toContain("setStructureLabels(");
  });

  it("tur ekrandaki listeyi gezer (ikinci yapı listesi yok)", () => {
    expect(mainSrc).toMatch(/root: \(\) => document\.getElementById\("structure-list"\)/);
  });

  it("yeni kare seçilince tur, temizlikten ÖNCE biter", () => {
    const listener = mainSrc.slice(mainSrc.indexOf('addEventListener("votex:pending-file-set"'));
    const body = listener.slice(0, 700);
    const stopAt = body.indexOf('stopLabelTour("newImage")');
    const clearAt = body.indexOf('clearAnalysisSurface("image")');
    expect(stopAt).toBeGreaterThan(-1);
    expect(clearAt).toBeGreaterThan(stopAt);
  });

  it("arşivden yeni kayıt yüklenince tur kapanır (yeni inceleme birimi)", () => {
    const open = mainSrc.indexOf("bindArchiveApply(");
    const block = mainSrc.slice(open, open + 260);
    expect(block).toContain('stopLabelTour("newRecord")');
    expect(block.indexOf('stopLabelTour("newRecord")')).toBeLessThan(block.indexOf("applySurface(surface)"));
  });

  it("tur tuşları yakalama evresinde okunur", () => {
    expect(mainSrc).toMatch(/window\.addEventListener\(\s*"keydown",[\s\S]{0,400}?\n  true\n\);/);
  });

  it("düğme ve durum yuvası sayfada var", () => {
    expect(htmlSrc).toContain('id="btn-structure-tour"');
    expect(htmlSrc).toContain('id="structure-tour-status"');
    expect(htmlSrc.indexOf('id="structure-tour"')).toBeLessThan(htmlSrc.indexOf('id="structure-list"'));
  });
});
