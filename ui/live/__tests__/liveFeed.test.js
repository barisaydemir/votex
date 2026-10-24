import { describe, expect, it, vi } from "vitest";
import { emptyFeed, resetFeed, runLiveTurn } from "../liveFeed.js";
import { LIVE_MODE_REPLAY } from "../liveStream.js";

/**
 * CANLI turun KARARI (DOM'suz): mod kapısı, kayıt yüzeyini koruma, aynı sayıyla
 * boşuna çizme, okuma hatası ve ÖLÇÜLEN PENCERE (çerçeve cihaz verisinden).
 * Çizim portu taştır — burada ölçülen, portun HANGİ girdiyle ve kaç kez
 * çağrıldığıdır (gerçek çizim `liveSurface.test.js`te).
 */
function harness({ mode, sceneMissing = false, held = null } = {}) {
  const feed = emptyFeed();
  const draw = vi.fn();
  const reflow = vi.fn();
  const render = vi.fn();
  const turn = (readPoints, extra = {}) => runLiveTurn({
    feed,
    readPoints,
    mode,
    sceneMissing,
    held,
    surface: { reflow, draw },
    render,
    ...extra,
  });
  return { feed, draw, reflow, render, turn };
}

const point = (x, y, magnetic = 120) => ({ x, y, magnetic });

describe("runLiveTurn", () => {
  it("oynatma sürerken SUSAR: cihaz okunmaz, sahneye yazılmaz", () => {
    const h = harness({ mode: LIVE_MODE_REPLAY });
    const readPoints = vi.fn(() => [point(1, 1)]);
    const result = h.turn(readPoints);
    expect(result).toEqual({ drawn: false, reason: "replay" });
    // Okuma bile yapılmaz: oynatmada cihaz noktası sahneyi kirletmemeli.
    expect(readPoints).not.toHaveBeenCalled();
    expect(h.draw).not.toHaveBeenCalled();
    expect(h.render).not.toHaveBeenCalled();
  });

  it("okuyucu yoksa tur atlanır (uydurma nokta yok)", () => {
    const h = harness();
    expect(h.turn(null)).toEqual({ drawn: false, reason: "no-reader" });
    expect(h.draw).not.toHaveBeenCalled();
  });

  it("okuma hatası turu atlar, hatayı çağırana döndürür (nokta uydurulmaz)", () => {
    const h = harness();
    const error = new Error("köprü yok");
    const result = h.turn(() => { throw error; });
    expect(result).toEqual({ drawn: false, reason: "read-error", error });
    expect(h.feed.points).toEqual([]);
    expect(h.draw).not.toHaveBeenCalled();
    expect(h.render).not.toHaveBeenCalled();
  });

  it("ilk tur boş veriyle bile çizilir — çerçeve OPERATÖRÜN (ölçüm yok)", () => {
    const h = harness();
    const result = h.turn(() => []);
    expect(result).toEqual({ drawn: true, reason: "live", points: 0, frame: null });
    expect(h.draw).toHaveBeenCalledWith([], { frame: null, source: "operator" });
    expect(h.render).toHaveBeenCalledTimes(1);
    expect(h.feed.count).toBe(0);
  });

  it("çerçeve ÖLÇÜLEN nokta sınırından kurulur — operatörün tahmini kullanılmaz", () => {
    const h = harness();
    // 5 × 5 m'lik tarama: pencere tam oturur (basamak yok, yalnız 0,1 m kenar payı).
    const result = h.turn(() => [point(0, 0), point(5, 0), point(0, 5), point(5, 5)]);
    expect(result.drawn).toBe(true);
    expect(result.frame).toEqual({ widthM: 5.1, lengthM: 5.1, square: true });
    expect(h.draw).toHaveBeenCalledWith(
      [point(0, 0), point(5, 0), point(0, 5), point(5, 5)],
      { frame: { widthM: 5.1, lengthM: 5.1, square: true }, source: "measured" },
    );
  });

  it("tek noktada asgari pencere, dikdörtgen taramada eksenler ayrı", () => {
    const single = harness();
    expect(single.turn(() => [point(4, 9)]).frame).toEqual({ widthM: 1, lengthM: 1, square: true });
    const wide = harness();
    // x 0…12 m, y 0…3 m → x ekseni 12,1, y ekseni 3,1.
    expect(wide.turn(() => [point(0, 0), point(12, 3)]).frame).toEqual({
      widthM: 12.1,
      lengthM: 3.1,
      square: false,
    });
  });

  it("aynı nokta sayısıyla gelen tur sahneyi boşuna tazelemez", () => {
    const h = harness();
    h.turn(() => [point(0, 0), point(1, 1)]);
    h.draw.mockClear();
    h.render.mockClear();
    const result = h.turn(() => [point(2, 2), point(3, 3)]);
    expect(result).toEqual({ drawn: false, reason: "unchanged" });
    expect(h.draw).not.toHaveBeenCalled();
    expect(h.render).not.toHaveBeenCalled();
    // Sayaç yine de son okumayı taşır (satır güncel noktayı yazsın).
    expect(h.feed.points).toEqual([point(2, 2), point(3, 3)]);
  });

  it("sahne dışarıdan kaldırılmışsa aynı sayıyla da çizilir", () => {
    const h = harness({ sceneMissing: true });
    h.turn(() => [point(0, 0)]);
    h.draw.mockClear();
    const result = h.turn(() => [point(5, 5)]);
    expect(result.drawn).toBe(true);
    expect(h.draw).toHaveBeenCalledWith([point(5, 5)], {
      frame: { widthM: 1, lengthM: 1, square: true },
      source: "measured",
    });
  });

  it("cihaz sessizken yüklü kaydın yüzeyi KORUNUR (mod canlıya döndü diye silinmez)", () => {
    const plan = { source: "recording", frame: { widthM: 12, lengthM: 14 }, gridRes: 96 };
    const held = { points: [point(0, 0), point(1, 1)], plan };
    // Sahne duruyor: yalnız satır tazelenir, çizim/sıfırlama yok.
    const still = harness({ held });
    expect(still.turn(() => [])).toEqual({ drawn: false, reason: "hold", points: 0 });
    expect(still.reflow).not.toHaveBeenCalled();
    expect(still.draw).not.toHaveBeenCalled();
    expect(still.render).toHaveBeenCalledTimes(1);
    expect(still.feed.count).toBe(0);

    // Sahne kaldırıldıysa kayıt yüzeyi KENDİ planıyla yeniden kurulur.
    const gone = harness({ held, sceneMissing: true });
    expect(gone.turn(() => [])).toEqual({ drawn: true, reason: "hold", points: 0 });
    expect(gone.reflow).toHaveBeenCalledTimes(1);
    expect(gone.draw).toHaveBeenCalledWith(held.points, plan);
    expect(gone.render).toHaveBeenCalledTimes(1);
  });

  it("canlı veri gelince yüzey onunla değişir (kayıt planı kullanılmaz)", () => {
    const h = harness({ held: { points: [point(0, 0), point(1, 1)], plan: { gridRes: 96 } } });
    const result = h.turn(() => [point(0, 0), point(2, 2), point(4, 4)]);
    expect(result.drawn).toBe(true);
    expect(result.frame).toEqual({ widthM: 4.1, lengthM: 4.1, square: true });
    expect(h.draw).toHaveBeenCalledWith(
      [point(0, 0), point(2, 2), point(4, 4)],
      { frame: { widthM: 4.1, lengthM: 4.1, square: true }, source: "measured" },
    );
  });

  it("boş noktalı kayıt yüzeyi TUTMAZ (korunacak ölçüm yok)", () => {
    const h = harness({ held: { points: [], plan: { gridRes: 96 } } });
    const result = h.turn(() => []);
    expect(result.reason).toBe("live");
    expect(h.draw).toHaveBeenCalledWith([], { frame: null, source: "operator" });
  });

  it("birim şüphesi (500 m üstü) penceresi kurulmaz: operatör çerçevesi çizilir", () => {
    const h = harness();
    const result = h.turn(() => [point(0, 0), point(900, 0)]);
    // Ölçü birimi metre değilse çerçeve veriden UYDURULMAZ.
    expect(result.frame).toBeNull();
    expect(h.draw).toHaveBeenCalledWith(
      [point(0, 0), point(900, 0)],
      { frame: null, source: "operator" },
    );
  });

  it("resetFeed kutuyu boşaltır: sonraki boş tur yine çizilir", () => {
    const h = harness();
    h.turn(() => [point(0, 0)]);
    resetFeed(h.feed);
    expect(h.feed).toEqual({ points: [], count: -1 });
    expect(h.turn(() => []).drawn).toBe(true);
  });

  it("besleme kutusu yoksa hiçbir şey yapılmaz", () => {
    expect(runLiveTurn({ readPoints: () => [point(0, 0)] })).toEqual({
      drawn: false,
      reason: "no-feed",
    });
  });
});
