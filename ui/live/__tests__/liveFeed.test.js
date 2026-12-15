import { describe, expect, it, vi } from "vitest";
import { emptyFeed, resetFeed, runLiveTurn } from "../liveFeed.js";
import { noiseFloor } from "../noiseFloor.js";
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
    expect(h.draw).toHaveBeenCalledWith([], expect.objectContaining({ frame: null, source: "operator" }));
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
      expect.objectContaining({
        frame: { widthM: 5.1, lengthM: 5.1, square: true },
        source: "measured",
      }),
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

  it("yetkili çerçeve verilmişse AYNEN kullanılır (nokta sınırından yeniden hesaplanmaz)", () => {
    const h = harness();
    const thin = { widthM: 10.82, lengthM: 1.97, square: false };
    const result = h.turn(
      () => [point(0, 0), point(10.72, 1.87)],
      { frame: { widthM: 10.82, lengthM: 1.97 } },
    );
    expect(result.frame).toEqual(thin);
    expect(h.draw).toHaveBeenCalledWith(
      [point(0, 0), point(10.72, 1.87)],
      expect.objectContaining({ frame: thin, source: "measured" }),
    );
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

  it("aynı sayıda ama DEĞİŞEN ölçüm yüzeyi tazeler (düğme gerekmez)", () => {
    const h = harness();
    h.turn(() => [point(0, 0, 100), point(1, 1, 100)]);
    h.draw.mockClear();
    // Aynı konumlar, yeni |B|: tarama aynı hücrelere yeni değer bastı.
    const result = h.turn(() => [point(0, 0, 160), point(1, 1, 160)]);
    expect(result.drawn).toBe(true);
    expect(result.reason).toBe("live");
    expect(h.draw).toHaveBeenCalledTimes(1);
  });

  it("sahne dışarıdan kaldırılmışsa aynı sayıyla da çizilir", () => {
    const h = harness({ sceneMissing: true });
    h.turn(() => [point(0, 0)]);
    h.draw.mockClear();
    const result = h.turn(() => [point(5, 5)]);
    expect(result.drawn).toBe(true);
    expect(h.draw).toHaveBeenCalledWith([point(5, 5)], expect.objectContaining({
      frame: { widthM: 1, lengthM: 1, square: true },
      source: "measured",
    }));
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
      expect.objectContaining({
        frame: { widthM: 4.1, lengthM: 4.1, square: true },
        source: "measured",
      }),
    );
  });

  it("boş noktalı kayıt yüzeyi TUTMAZ (korunacak ölçüm yok)", () => {
    const h = harness({ held: { points: [], plan: { gridRes: 96 } } });
    const result = h.turn(() => []);
    expect(result.reason).toBe("live");
    expect(h.draw).toHaveBeenCalledWith([], expect.objectContaining({ frame: null, source: "operator" }));
  });

  it("birim şüphesi (500 m üstü) penceresi kurulmaz: operatör çerçevesi çizilir", () => {
    const h = harness();
    const result = h.turn(() => [point(0, 0), point(900, 0)]);
    // Ölçü birimi metre değilse çerçeve veriden UYDURULMAZ.
    expect(result.frame).toBeNull();
    expect(h.draw).toHaveBeenCalledWith(
      [point(0, 0), point(900, 0)],
      expect.objectContaining({ frame: null, source: "operator" }),
    );
  });

  it("resetFeed kutuyu boşaltır: sonraki boş tur yine çizilir", () => {
    const h = harness();
    h.turn(() => [point(0, 0)]);
    resetFeed(h.feed);
    expect(h.feed.points).toEqual([]);
    expect(h.feed.count).toBe(-1);
    expect(h.turn(() => []).drawn).toBe(true);
  });

  it("çizilen dilim SEVİYELENMİŞ değerlerdir (blok ofseti çizime yansır)", () => {
    const h = harness();
    // Blok = 400 örnek (varsayılan): sonraki bloklar aynı yerleri +600 nT ile
    // ölçüyor — 2. blok kapanınca kayması ölçülüp düzeltilir.
    const scan = (shift) => {
      const out = [];
      for (let i = 0; i < 400; i += 1) out.push(point((i % 10) * 0.5, Math.floor(i / 10) * 0.5, 200 + shift));
      return out;
    };
    h.turn(() => scan(0));
    expect(h.draw.mock.calls.at(-1)[0][0].magnetic).toBe(200);
    h.draw.mockClear();
    // 3 blok: blok 1 kapanınca kayması ölçülür (2. bloğun ofseti blok 1'in
    // kapanışında çözülür), blok 2 açıkken blok 1'in ofsetini ödünç alır.
    h.turn(() => [...scan(0), ...scan(600), ...scan(600)]);
    const drawn = h.draw.mock.calls.at(-1)[0];
    expect(drawn).toHaveLength(1200);
    // İlk blok DONMUŞ: ham değeri korunur. Sonraki bloklar seviyelenir.
    expect(drawn[0].magnetic).toBe(200);
    expect(drawn[799].magnetic).toBe(200);
    expect(drawn[1199].magnetic).toBe(200);
    expect(h.feed.leveler.summary()).toEqual({
      blocks: 2,
      correctedBlocks: 1,
      offsetRange: 600,
      samples: 1200,
      detail: [
        { block: 0, shared: 0, offset: 0, gain: null },
        { block: 1, shared: 400, offset: 600, gain: 1 },
      ],
    });
  });

  it("gürültü tabanı HAM listeden geçer (seviyeleme cihaz gürültüsünü şişirmez)", () => {
    const h = harness();
    // Durgun okuma (aynı noktada 8 kez) + geniş tarama: gürültü ölçülebilir.
    const raw = [];
    for (let i = 0; i < 8; i += 1) raw.push(point(1, 1, 100 + (i % 2 ? 1 : -1)));
    for (let i = 0; i < 40; i += 1) raw.push(point(1 + i * 0.5, 2, 200 + i));
    h.turn(() => raw);
    const spec = h.draw.mock.calls.at(-1)[1];
    expect(spec.noise).toEqual(noiseFloor(raw));
    expect(spec.noise.measured).toBe(true);
  });

  it("resetFeed seviyeleyiciyi de sıfırlar (eski blok ofseti taşınmaz)", () => {
    const h = harness();
    const scan = (shift) => Array.from({ length: 420 }, (_, i) => point((i % 10) * 0.5, Math.floor(i / 10) * 0.5, 200 + shift));
    h.turn(() => scan(0));
    resetFeed(h.feed);
    const reset = h.feed.leveler.summary();
    expect(reset.blocks).toBe(0);
    expect(reset.correctedBlocks).toBe(0);
    expect(reset.samples).toBe(0);
    expect(reset.detail).toEqual([]);
    // Yeni oturumun verisi ham seviyede başlar.
    const again = h.turn(() => scan(600));
    expect(again.drawn).toBe(true);
    expect(h.draw.mock.calls.at(-1)[0][0].magnetic).toBe(800);
  });

  it("besleme kutusu yoksa hiçbir şey yapılmaz", () => {
    expect(runLiveTurn({ readPoints: () => [point(0, 0)] })).toEqual({
      drawn: false,
      reason: "no-feed",
    });
  });
});

describe("runLiveTurn — cihaz yönü çizim anahtarı (0.4.793)", () => {
  it("noktalar birebir aynıyken BAŞ değişirse yüzey AYNI turda çizilir", () => {
    const h = harness();
    const points = [point(1, 1), point(2, 2)];
    const facing53 = { ok: true, deg: 53, label: "53°" };
    expect(h.turn(() => points, { drawKey: "ok:53.0", facing: facing53 }).drawn).toBe(true);
    // Aynı nokta + aynı baş: boşuna çizim YOK (fırtına yok).
    expect(h.turn(() => points, { drawKey: "ok:53.0", facing: facing53 }))
      .toMatchObject({ drawn: false, reason: "unchanged" });
    // YALNIZ baş değişti (nokta imzası sabit): çizim + yeni facing çizim portuna geçer.
    const facing233 = { ok: true, deg: 233, label: "233°" };
    const out = h.turn(() => points, { drawKey: "ok:233.0", facing: facing233 });
    expect(out.drawn).toBe(true);
    expect(h.draw.mock.calls.at(-1)[1].facing).toBe(facing233);
  });

  it("baş kapıdan geçmezse anahtar DEĞİŞİR (ölçüm yok çizilir), aynı sebep tekrar çizmez", () => {
    const h = harness();
    const points = [point(1, 1)];
    expect(h.turn(() => points, { drawKey: "ok:53.0", facing: { ok: true, deg: 53 } }).drawn).toBe(true);
    const failed = { ok: false, deg: null, reason: "pusula yok" };
    expect(h.turn(() => points, { drawKey: "no:pusula yok", facing: failed }).drawn).toBe(true);
    expect(h.turn(() => points, { drawKey: "no:pusula yok", facing: failed }))
      .toMatchObject({ drawn: false, reason: "unchanged" });
    expect(h.draw.mock.calls.at(-1)[1].facing).toBe(failed);
  });

  it("anahtar verilmezse (eski çağıran) davranış DEĞİŞMEZ; resetFeed anahtarı siler", () => {
    const h = harness();
    const points = [point(1, 1)];
    expect(h.turn(() => points).drawn).toBe(true);
    expect(h.turn(() => points)).toMatchObject({ drawn: false, reason: "unchanged" });
    expect(h.feed.drawKey).toBe("");
    h.turn(() => points, { drawKey: "ok:53.0" });
    expect(h.feed.drawKey).toBe("ok:53.0");
    resetFeed(h.feed);
    expect(h.feed.drawKey).toBe("");
  });
});
