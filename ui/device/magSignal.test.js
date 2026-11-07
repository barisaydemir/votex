import { describe, expect, it, vi } from "vitest";
import {
  MAG_SIGNAL_MAX_PENDING,
  magSignalText,
  signalRowsFromFrames,
  createMagSignalFeed,
} from "./magSignal.js";

/** 12 sütunlu ölçüm satırı (cihaz sözleşmesi). */
const row12 = (base = 1) => Array.from({ length: 12 }, (_, i) => base + i);

/** Kısa/uzun satır: sözleşme dışı genişlik. */
const rowN = (n) => Array.from({ length: n }, (_, i) => i + 1);

const DOKUM = { metadata: { device_code: "x" }, scan: { columns: ["x"], data: [[1]] } };

function settle() {
  // `flush()` async; mikrogörev zinciri tek turda bitmeyebilir.
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Enjekte edilen saat/zamanlayıcı ile deterministik besleyici. */
function harness(options = {}) {
  const sent = [];
  const queue = [];
  const resets = [];
  let clock = 1000;
  const feed = createMagSignalFeed({
    push: options.push
      ? options.push
      : async (rows) => {
        sent.push(rows);
        return options.outcome || null;
      },
    resetRemote: options.resetRemote ? () => { resets.push(clock); return options.resetRemote(); } : null,
    now: () => clock,
    schedule: (fn, ms) => {
      queue.push({ fn, at: clock + ms });
      return queue.length;
    },
    cancel: () => {},
  });
  const advance = async (ms) => {
    clock += ms;
    for (const item of queue.splice(0)) if (item.at <= clock) item.fn();
    await settle();
  };
  return { feed, sent, resets, advance, clock: () => clock };
}

describe("canlı sinyal — çerçeve süzme", () => {
  it("12 sütunlu sayısal satırı sözleşme sırasıyla yollar", () => {
    const picked = signalRowsFromFrames([row12()]);
    expect(picked.rows).toEqual(["1,2,3,4,5,6,7,8,9,10,11,12"]);
    expect(picked.offContract).toBe(0);
    expect(picked.lastWidth).toBe(null);
  });

  it("daracak/geniş satırı SÖZLEŞME DIŞI sayar, uydurma sütun eklemez", () => {
    const picked = signalRowsFromFrames([rowN(11), rowN(14)]);
    expect(picked.rows).toEqual([]);
    expect(picked.offContract).toBe(2);
    expect(picked.lastWidth).toBe(14);
  });

  it("okunamayan hücre BOŞ bırakılır (sıfır yazılmaz)", () => {
    const frame = row12();
    frame[5] = null;
    const picked = signalRowsFromFrames([frame]);
    expect(picked.rows[0]).toBe("1,2,3,4,5,,7,8,9,10,11,12");
  });

  it("sütun adı satırı ve JSON belge satır sayılmaz", () => {
    const names = ["time", "x", "y", "z", "bx", "by", "bz", "a", "b", "c", "d", "e"];
    const picked = signalRowsFromFrames([names, DOKUM, null]);
    expect(picked.rows).toEqual([]);
    expect(picked.offContract).toBe(0);
  });
});

describe("canlı sinyal — gönderim eşiği", () => {
  it("ilk parti hemen gider, ardından eşik beklenir", async () => {
    const h = harness();
    h.feed.accept([row12()]);
    await settle();
    expect(h.sent).toEqual([["1,2,3,4,5,6,7,8,9,10,11,12"]]);

    // Eşik dolmadan ikinci parti gönderilmez: bekleyen satır olarak durur.
    await h.advance(100);
    h.feed.accept([row12(11)]);
    expect(h.sent.length).toBe(1);
    expect(h.feed.state().pending).toBe(1);

    // Eşik dolunca gönderilir.
    await h.advance(200);
    expect(h.sent.length).toBe(2);
    expect(h.sent[1]).toEqual(["11,12,13,14,15,16,17,18,19,20,21,22"]);
    expect(h.feed.state().sent).toBe(2);
  });

  it("birikim sınırı aşılırsa EN ESKİ satır düşer ve sayılır", async () => {
    const h = harness();
    const frames = Array.from({ length: MAG_SIGNAL_MAX_PENDING + 88 }, () => row12());
    h.feed.accept(frames);
    // Gönderim senkron başlar ve birikimi hemen devralır: sınır, GİDEN parti
    // ile düşen satır sayısından okunur.
    expect(h.feed.state().dropped).toBe(88);
    await settle();
    expect(h.sent[0].length).toBe(MAG_SIGNAL_MAX_PENDING);
    expect(h.feed.state().pending).toBe(0);
  });

  it("sözleşme dışı satırlar sayılır ve genişliği saklanır", () => {
    const h = harness();
    h.feed.accept([rowN(6), rowN(6), row12()]);
    const state = h.feed.state();
    expect(state.offContract).toBe(2);
    expect(state.lastWidth).toBe(6);
  });

  it("köprü yoksa satır biriktirilmez (tarayıcı derlemesi)", () => {
    const feed = createMagSignalFeed({});
    expect(feed.accept([row12()])).toBe(0);
    expect(feed.state().bridge).toBe(false);
    expect(feed.state().pending).toBe(0);
  });

  it("gönderim hatası SAKLANIR ve başarılı gönderimde silinir", async () => {
    let fail = true;
    const h = harness({
      push: async (rows) => {
        if (fail) throw new Error("köprü koptu");
        h.sent.push(rows);
        return { parsed: rows.length, clipped: 0, ignored: 0, sample: 1, reading: null, lastError: null };
      },
    });
    h.feed.accept([row12()]);
    await settle();
    expect(h.feed.state().error).toBe("köprü koptu");
    expect(magSignalText(h.feed.state())).toBe("Canlı sinyal hatası: köprü koptu");

    fail = false;
    await h.advance(300);
    h.feed.accept([row12()]);
    await settle();
    expect(h.feed.state().error).toBe(null);
    expect(h.feed.state().sent).toBe(1);
  });

  it("sıfırlama birikimi temizler ve Rust tabanını da sıfırlar", async () => {
    const resetRemote = vi.fn(async () => ({ sample: 0 }));
    const h = harness({ resetRemote });
    h.feed.accept([row12()]);
    await settle();
    expect(h.feed.state().sent).toBe(1);

    h.feed.reset();
    const state = h.feed.state();
    expect(state.sent).toBe(0);
    expect(state.pending).toBe(0);
    expect(state.outcome).toBe(null);
    await settle();
    // Uzak taban sıfırlaması mikrogörevde koşar; hatası varsa satırda görünür.
    expect(resetRemote).toHaveBeenCalledTimes(1);
    expect(h.feed.state().error).toBe(null);
  });

  it("taban sıfırlanamazsa sebep satırda yazılır (sessiz kalmaz)", async () => {
    const h = harness({ resetRemote: async () => { throw new Error("köprü yok"); } });
    h.feed.reset();
    await settle();
    expect(h.feed.state().error).toBe("köprü yok");
    expect(magSignalText(h.feed.state())).toContain("köprü yok");
  });
});

describe("canlı sinyal — tek satır metni", () => {
  const reading = {
    sample: 400,
    magnitude: 240.16,
    auxMagnitude: 244.2,
    tilt: { pitchRad: 0.1, rollRad: -0.2, tiltRad: 0.2618 },
    frame: { vertical: 13.1, horizontal: 240.1, magnitude: 240.16 },
    channelValue: 240.16,
    baseline: 312.44,
    sigma: 8.92,
    scaleMethod: "mad",
    deviation: -72.28,
    z: 2.4,
    score: 34.16,
    scaleMeasured: true,
    ready: true,
    samples: 31,
    minSamples: 9,
    // Not: z tam yarım sınırda (2,05) seçilmez — `toFixed` ikili gösterimde
    // aşağı yuvarlar ve test sayı biçimini değil metni ölçmeli.
  };
  const stateWith = (r, extra = {}) => ({
    bridge: true,
    sent: 31,
    pending: 0,
    offContract: 0,
    lastWidth: null,
    dropped: 0,
    error: null,
    sending: false,
    outcome: { parsed: 31, clipped: 0, ignored: 0, sample: 400, reading: r, lastError: null, baselineResets: 0 },
    ...extra,
  });

  it("ölçülen skor · |B| · eğim · taban/ölçek · örnek yazılır", () => {
    expect(magSignalText(stateWith(reading))).toBe(
      "Canlı sinyal: skor 34 (2.4σ) · |B| 240.2 · eğim 15.0° (pitch 5.7° · roll -11.5°) · taban 312.4 · σ 8.9 (mad) · 31 örnek"
    );
  });

  it("ölçek yoksa skor YAZILMAZ, sebebi yazılır", () => {
    const text = magSignalText(stateWith({ ...reading, z: null, score: null, scaleMeasured: false, sigma: 0, scaleMethod: "none" }));
    expect(text).toContain("skor ölçülemedi — ölçek yok (σ=0)");
    expect(text).not.toContain("skor 0");
  });

  it("pencere dolmadıysa kaç örnek olduğu ve kapı yazılır", () => {
    const text = magSignalText(
      stateWith({ ...reading, ready: false, samples: 4, minSamples: 9, tilt: null, baseline: null, sigma: null, scaleMethod: null, z: null, score: null, scaleMeasured: false })
    );
    expect(text).toBe("Canlı sinyal: skor bekleniyor — pencere dolmadı (4/9 örnek) · |B| 240.2 · eğim ölçülmedi · 4 örnek");
  });

  it("eğim yokken sayı uydurulmaz", () => {
    expect(magSignalText(stateWith({ ...reading, tilt: null }))).toContain("eğim ölçülmedi");
    // Alan VAR ama değeri okunamıyor: `Number(null)=0` tuzağı "eğim 0.0°"
    // yazardı — ölçülmemiş açı sıfır sanılamaz.
    const unreadable = magSignalText(
      stateWith({ ...reading, tilt: { pitchRad: null, rollRad: null, tiltRad: null } })
    );
    expect(unreadable).toContain("eğim ölçülmedi");
    expect(unreadable).not.toContain("0.0°");
  });

  it("kırpılmış satır ve sözleşme dışı satır aynı satırda bildirilir", () => {
    const state = stateWith(reading, { offContract: 3, lastWidth: 6 });
    state.outcome = { ...state.outcome, clipped: 2 };
    const text = magSignalText(state);
    expect(text).toContain("2 kırpılmış satır");
    expect(text).toContain("3 satır sözleşme dışı");
  });

  it("henüz veri yokken bekleyen satır ve akan genişlik yazılır", () => {
    const text = magSignalText({ bridge: true, outcome: null, offContract: 4, lastWidth: 11 });
    expect(text).toBe("Canlı sinyal: 12 sütunlu satır bekleniyor (akan satır 11 sütun) · 4 satır sözleşme dışı");
  });

  it("satır gitti ama ölçüm dönmediyse Rust'ın sebebi yazılır", () => {
    const text = magSignalText({
      bridge: true,
      outcome: { parsed: 0, clipped: 3, ignored: 0, sample: 0, reading: null, lastError: "satır reddedildi: alan sayısı 11 (12 beklenirdi)", baselineResets: 0 },
    });
    expect(text).toContain("satır işlenmedi");
    expect(text).toContain("alan sayısı 11");
    expect(text).toContain("3 kırpılmış satır");
  });

  it("oynatmada ölçüm yapılmadığı açıkça yazılır", () => {
    expect(magSignalText(stateWith(reading), { replaying: true })).toBe(
      "Canlı sinyal ölçülmedi — oynatmada kayıt canlı akıştan geçmez"
    );
  });

  it("köprü yokken satır uygulamayı söyler", () => {
    expect(magSignalText({ bridge: false })).toBe("Canlı sinyal yalnız masaüstü uygulamasında ölçülür");
    expect(magSignalText(null)).toBe("Canlı sinyal yalnız masaüstü uygulamasında ölçülür");
  });
});
