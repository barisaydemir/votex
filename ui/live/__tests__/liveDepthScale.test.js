/**
 * liveDepthScale.test.js — CANLI 3D odak ölçeğinin SAF kuralı.
 *
 * Ölçülen iddialar:
 *  - Ölçüm yoksa / tek derinlikte ölçek GÖSTERİLMEZ (uydurma bant yok).
 *  - Çentikler gövde başına AYRI derinliktir: 1 cm içindekiler birleşir, sıra artar.
 *  - Sınırlar kamera kararından (`focusCameraForDepths`) okunur, yeniden hesaplanmaz.
 *  - Çentik yazısı çakışmayacak kadar aralıklı ve uç değer değilse basılır.
 */
import { describe, it, expect } from "vitest";
import {
  DEPTH_CLUSTER_MIN_PX,
  DEPTH_TICK_LABEL_MAX,
  DEPTH_TICK_MERGE_M,
  clusterDepthTicks,
  depthScaleForFocus,
} from "../liveDepthScale.js";
import { focusCameraForDepths } from "../liveFocusCamera.js";

const hidden = {
  visible: false,
  min: null,
  max: null,
  mid: null,
  spanM: 0,
  ticks: [],
  tickBodies: [],
  tickLabels: [],
};

describe("CANLI 3D odak derinlik ölçeği", () => {
  it("ölçüm yoksa ölçek gösterilmez (biçim yine aynı)", () => {
    for (const depths of [[], [2], [null, undefined, "", Number.NaN], [-3, -1], ["x"]]) {
      const out = depthScaleForFocus(focusCameraForDepths(depths), depths);
      expect(out).toEqual(hidden);
    }
  });

  it("tek derinlikte bant yok: eşit derinlikler ölçek üretmez", () => {
    const equal = [2.4, 2.4];
    expect(depthScaleForFocus(focusCameraForDepths(equal), equal)).toEqual(hidden);
    // 1 cm içindeki iki gövde AYRI derinlik sayılmaz (bant 5 mm'lik çizgi olurdu).
    const close = [2.4, 2.4 + DEPTH_TICK_MERGE_M / 2];
    expect(depthScaleForFocus(focusCameraForDepths(close), close)).toEqual(hidden);
  });

  it("iki ayrı derinlik: bant + iki çentik (uç değerlerin yazısı yok)", () => {
    const depths = [1.7, 3.0];
    const out = depthScaleForFocus(focusCameraForDepths(depths), depths);
    expect(out.visible).toBe(true);
    expect(out.min).toBe(1.7);
    expect(out.max).toBe(3.0);
    expect(out.spanM).toBeCloseTo(1.3, 6);
    expect(out.ticks).toEqual([1.7, 3.0]);
    // Uçlar bandın kendi yazısında: çentiklere ikinci kez basılmaz.
    expect(out.tickLabels).toEqual([]);
  });

  it("çentikler ARTAN sırada ve gövde başına tekildir", () => {
    const depths = [4.2, 1.1, 4.2, 2.6, 1.1];
    const out = depthScaleForFocus(focusCameraForDepths(depths), depths);
    expect(out.ticks).toEqual([1.1, 2.6, 4.2]);
    // Aynı derinlikteki gövdeler TEK çentik açar ama SAYISI kaybolmaz.
    expect(out.tickBodies).toEqual([2, 1, 2]);
    // 3 çentik: orta çentik aralığın %6'sından uzak → yazılır.
    expect(out.tickLabels).toEqual([2.6]);
  });

  it("banda çok yakın iç çentik yazılmaz (yazı bandın üstüne binmesin)", () => {
    // Aralık 10 m; %6'lık pay 0,6 m. İç çentik 0,2 m aşağıda → yazı YOK.
    const depths = [5, 5.2, 15];
    const out = depthScaleForFocus(focusCameraForDepths(depths), depths);
    expect(out.ticks).toEqual([5, 5.2, 15]);
    expect(out.tickLabels).toEqual([]);
  });

  it("çok çentikli seçimde yazı basılmaz (yalnız bant yazısı kalır)", () => {
    const depths = [1, 3, 5, 7, 9];
    expect(depths.length).toBeGreaterThan(DEPTH_TICK_LABEL_MAX);
    const out = depthScaleForFocus(focusCameraForDepths(depths), depths);
    expect(out.ticks).toHaveLength(5);
    expect(out.tickLabels).toEqual([]);
  });

  it("sınırlar KAMERA kararından gelir (ölçülen diziden yeniden kurulmaz)", () => {
    // Derinlikler 4–10 arasında ama kamera kararı (kayıt arşivinden) 0,9–20,0.
    const focus = { min: 0.9, max: 20, mid: 10.45, spanM: 19.1 };
    const out = depthScaleForFocus(focus, [4, 7, 10]);
    expect(out.min).toBe(0.9);
    expect(out.max).toBe(20);
    expect(out.mid).toBe(10.45);
    expect(out.spanM).toBe(19.1);
    expect(out.ticks).toEqual([4, 7, 10]);
  });

  it("kamera kararı verilmezse sınır ölçülen derinliklerden türetilir", () => {
    const out = depthScaleForFocus(null, [2, 8]);
    expect(out.visible).toBe(true);
    expect(out.min).toBe(2);
    expect(out.max).toBe(8);
    expect(out.mid).toBe(5);
    expect(out.spanM).toBe(6);
  });

  it("bozuk derinlikler sessizce atlanır (uydurma çentik yok)", () => {
    const out = depthScaleForFocus(null, [1, null, Number.NaN, "x", -2, 3, 5]);
    expect(out.ticks).toEqual([1, 3, 5]);
    expect(out.min).toBe(1);
    expect(out.max).toBe(5);
  });

  it("gerçek kayıt aralığı (0,9–20,0 m) yedi çentikle çizilir", () => {
    const depths = [0.9, 2.1, 3.4, 7.8, 11.2, 16.5, 20.0];
    const out = depthScaleForFocus(focusCameraForDepths(depths), depths);
    expect(out.visible).toBe(true);
    expect(out.ticks).toHaveLength(7);
    expect(out.tickLabels).toEqual([]);
    expect(out.max - out.min).toBeCloseTo(19.1, 6);
  });
});

describe("çentik kümeleri (dar bantta ayrım)", () => {
  // Çubuk 480 px / aralık 15 m = 32 px/m; 16 px'lik küme eşiği = 0,5 m.
  const scale = { rangeM: 15, railPx: 480 };

  it("yakın çentikler TEK kümede, uzak olan ayrı kalır", () => {
    const clusters = clusterDepthTicks([1.0, 1.2, 1.4, 2.2], scale);
    expect(clusters).toHaveLength(2);
    expect(clusters[0].count).toBe(3);
    expect(clusters[0].ticks).toEqual([1.0, 1.2, 1.4]);
    // Küme üyelerinin ORTASINA çizilir (uca yığılmaz).
    expect(clusters[0].depth).toBeCloseTo(1.2, 6);
    expect(clusters[1]).toEqual({ depth: 2.2, count: 1, bodies: 1, ticks: [2.2] });
  });

  it("küme GÖVDE sayısını da taşır (çentik başına ölçülen sayı)", () => {
    // Üç ayrı derinlik, sırasıyla 2 + 1 + 3 gövde.
    const clusters = clusterDepthTicks([1.0, 1.2, 1.4], { ...scale, bodies: [2, 1, 3] });
    expect(clusters).toHaveLength(1);
    expect(clusters[0].count).toBe(3);
    expect(clusters[0].bodies).toBe(6);
    // Gövde bilgisi verilmezse çentik başına 1 sayılır (uydurma sayı yok).
    expect(clusterDepthTicks([1.0, 1.2], scale)[0].bodies).toBe(2);
  });

  it("küme sayısı çentikten az, toplam yine çentik sayısını verir", () => {
    const ticks = [1.6, 1.7, 1.8, 1.9, 2.0, 2.1, 2.2, 2.9];
    const clusters = clusterDepthTicks(ticks, scale);
    expect(clusters.length).toBeLessThan(ticks.length);
    expect(clusters.reduce((sum, c) => sum + c.count, 0)).toBe(ticks.length);
    expect(clusters.flatMap((c) => c.ticks)).toEqual(ticks);
  });

  it("gruplama çizim ölçüsüne bağlı: aynı çentikler geniş çubukta ayrı kalır", () => {
    const ticks = [1.6, 1.8, 2.0];
    // 4000 px'lik çubuk: 0,2 m = 53 px > 16 px → üçü de ayrı.
    expect(clusterDepthTicks(ticks, { rangeM: 15, railPx: 4000 }).map((c) => c.count)).toEqual([1, 1, 1]);
    // Aynı çentikler 480 px'lik çubukta 6,4 px arayla → tek küme.
    expect(clusterDepthTicks(ticks, scale)).toHaveLength(1);
  });

  it("ölçü (çubuk/aralık) okunamazsa gruplama YAPILMAZ", () => {
    for (const scale of [{}, { rangeM: 15 }, { railPx: 480 }, { rangeM: 0, railPx: 480 }]) {
      const clusters = clusterDepthTicks([1.1, 1.15, 1.2], scale);
      expect(clusters.map((c) => c.count)).toEqual([1, 1, 1]);
    }
  });

  it("bozuk/sırasız çentikler sessizce atlanır, sıra artandır", () => {
    expect(clusterDepthTicks([2.9, null, 1.0, Number.NaN, "x"], scale))
      .toEqual([
        { depth: 1.0, count: 1, bodies: 1, ticks: [1.0] },
        { depth: 2.9, count: 1, bodies: 1, ticks: [2.9] },
      ]);
    expect(clusterDepthTicks([], scale)).toEqual([]);
  });

  it("eşik sabiti: 16 px'lik paydan yakın çentik birleşir", () => {
    const justUnder = 1 + (DEPTH_CLUSTER_MIN_PX - 1) / 32;
    const justOver = 1 + (DEPTH_CLUSTER_MIN_PX + 1) / 32;
    expect(clusterDepthTicks([1, justUnder], scale)).toHaveLength(1);
    expect(clusterDepthTicks([1, justOver], scale)).toHaveLength(2);
  });
});
