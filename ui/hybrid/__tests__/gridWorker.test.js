import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { extractMagneticGrid } from "../imageProcessor.js";
import { extractImageGrid, canUseGridWorker, disposeGridWorker } from "../gridWorkerClient.js";
import { gridExtractRequest, transferablesForGridResult } from "../gridWorkerProtocol.js";
import {
  ANALYSIS_STAGES,
  GRID_REDUCE_AT,
  gridExtractionEvent,
  progressText,
  stageEvent,
  analysisThreadText,
} from "../analysisProgress.js";

/**
 * gridWorker.test.js — ANA İŞ PARÇACILIĞINDAN AYIRMA SÖZLEŞMESİ.
 *
 * Ölçülen sözleşme:
 *   1. Worker ile satır içi yol AYNI sonucu verir (tek hesap:
 *      `imageProcessor.extractMagneticGrid`).
 *   2. Pikseller worker'a AKTARILIR (kopya değil): postMessage transfer listesi
 *      piksel buffer'ını taşır ve ana taraftaki buffer detached olur.
 *   3. Worker ilerleme mesajları yüzdeye çevrilir ve MONOTON artar; panel
 *      ikinci bir yüzde tablosu tutmaz.
 *   4. Worker kurulamaz/başarısız olursa satır içi yola düşülür ve sonuç yine
 *      geçerlidir (detached buffer yeniden okunur — sessiz yanlış sonuç yok).
 *   5. Bittiğinde worker sonlandırılır (boşta iş parçacığı kalmaz).
 */

/** Sentetik ELIC karesi: sol renk şeridi + harita (yeşil zemin YOK). */
function syntheticPixels(w = 96, h = 64, stripWidth = 4) {
  const data = new Uint8ClampedArray(w * h * 4);
  const rowColor = (y) => {
    const t = h <= 1 ? 0 : y / (h - 1);
    const hue = 200 + t * 150;
    const s = 0.85, v = 0.8;
    const c = v * s;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = v - c;
    let r, g, b;
    if (hue < 240) { r = 0; g = x; b = c; }
    else if (hue < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  };
  const rows = Array.from({ length: h }, (_, y) => rowColor(y));
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const rgb = x < stripWidth ? rows[y] : rows[(x * 7 + y * 13) % h];
      data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

/** Görüntü nesnesi + `readImagePixels`in okuduğu canvas taklidi. */
function installCanvasFor(pixels) {
  const base = globalThis.document;
  const readResults = [];
  globalThis.document = {
    ...base,
    createElement: (tag) => {
      if (tag !== "canvas") return base?.createElement?.(tag);
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage() {},
          getImageData: () => {
            // Her okuma TEMİZ kopya verir (gerçek canvas gibi).
            const result = { data: pixels.data.slice(), width: pixels.width, height: pixels.height };
            readResults.push(result);
            return result;
          },
        }),
      };
    },
  };
  return {
    restore: () => { globalThis.document = base; },
    get reads() { return readResults.length; },
    get lastRead() { return readResults[readResults.length - 1] || null; },
  };
}

const image = (pixels) => ({
  naturalWidth: pixels.width,
  naturalHeight: pixels.height,
  width: pixels.width,
  height: pixels.height,
});

/** Test worker'ı: transfer listesini GERÇEKTEN uygular, sonucu ana tarafta üretir. */
class FakeWorker {
  static instances = [];
  constructor(url, options) {
    this.url = url;
    this.options = options;
    this.posts = [];
    this.terminated = false;
    this.onmessage = null;
    this.onerror = null;
    FakeWorker.instances.push(this);
  }

  postMessage(message, transfer = []) {
    // Gerçek `postMessage` gibi: transfer edilen buffer ana tarafta detached olur.
    const cloned = structuredClone(message, { transfer });
    const id = cloned.id;
    this.posts.push({ message: cloned, transfer });
    const result = extractMagneticGrid(
      { width: cloned.pixels.width, height: cloned.pixels.height },
      { ...(cloned.options || {}), imageData: cloned.pixels },
    );
    setTimeout(() => {
      this.onmessage?.({ data: { type: "progress", id, fraction: 0.3, note: "renkler sınıflanıyor" } });
      this.onmessage?.({ data: { type: "done", id, result } });
    }, 0);
  }

  terminate() { this.terminated = true; }
}

let canvas = null;

beforeEach(() => {
  FakeWorker.instances = [];
  canvas = installCanvasFor(syntheticPixels());
});

afterEach(() => {
  // Testler arası boşta worker taşınmasın (paylaşılan istemci durumu).
  disposeGridWorker();
  canvas?.restore();
  canvas = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("analiz ilerlemesi — tek yüzde kaynağı", () => {
  it("aşamalar monotondur ve etiketleri tablodan gelir", () => {
    const events = [
      stageEvent("prepare", 1),
      stageEvent("scan", 0),
      stageEvent("scan", 1),
      stageEvent("reduce", 0),
      stageEvent("fusion", 0),
      stageEvent("depth", 0),
      stageEvent("structures", 0),
      stageEvent("scene", 0),
      stageEvent("done", 1),
    ];
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i].percent).toBeGreaterThanOrEqual(events[i - 1].percent);
    }
    for (const event of events) {
      expect(event.label).toBe(ANALYSIS_STAGES[event.stage].label);
      expect(event.percent).toBeGreaterThanOrEqual(0);
      expect(event.percent).toBeLessThanOrEqual(100);
    }
    expect(events.at(-1).percent).toBe(100);
  });

  it("grid çıkarımı iki aşamaya bölünür (tarama → indirgeme)", () => {
    expect(gridExtractionEvent(0).stage).toBe("scan");
    expect(gridExtractionEvent(GRID_REDUCE_AT).stage).toBe("scan");
    expect(gridExtractionEvent(GRID_REDUCE_AT + 0.01).stage).toBe("reduce");
    expect(gridExtractionEvent(1).percent).toBe(ANALYSIS_STAGES.reduce.to * 100);
  });

  it("bozuk girdi uydurma yüzde üretmez; metin tek kaynaktan", () => {
    expect(stageEvent("yok-böyle-aşama", 5).stage).toBe("prepare");
    expect(stageEvent("scan", NaN).percent).toBe(ANALYSIS_STAGES.scan.from * 100);
    expect(progressText({ stage: "scan", label: "Renkler sınıflanıyor", percent: 48 }))
      .toBe("Renkler sınıflanıyor · %48");
    expect(analysisThreadText("worker")).toContain("ayrı iş parçacığı");
    expect(analysisThreadText("inline")).toContain("ana iş parçacığı");
    // Yol bilinmiyorsa iddia yok (hata yolunda "ana iş parçacığı" yazılmaz).
    expect(analysisThreadText(undefined)).toBe("");
    expect(analysisThreadText("bilinmiyor")).toBe("");
  });
});

describe("worker sözleşmesi", () => {
  it("piksel buffer'ı aktarım listesine girer, fonksiyonlar mesaja sızmaz", () => {
    const pixels = syntheticPixels();
    const { message, transfer } = gridExtractRequest(pixels, {
      gridRes: 16,
      onProgress: () => {},
      imageData: pixels,
    });
    expect(transfer).toEqual([pixels.data.buffer]);
    expect(message.type).toBe("extract");
    expect(message.pixels).toBe(pixels);
    expect(message.options.onProgress).toBeUndefined();
    expect(message.options.imageData).toBeUndefined();
    expect(message.options.gridRes).toBe(16);
  });

  it("sonuç buffer'ları kopyalanmadan aktarılır (maske + gradyan)", () => {
    const mask = new Uint8Array(4);
    const gx = new Float32Array(4);
    const buffers = transferablesForGridResult({
      sourceMask: { data: mask },
      gradient: { gradientX: gx, gradientY: gx, magnitude: gx },
    });
    // gx üç alanda paylaşılıyor: aynı buffer iki kez aktarılmaz.
    expect(buffers).toHaveLength(2);
    expect(buffers).toContain(mask.buffer);
    expect(buffers).toContain(gx.buffer);
  });
});

describe("extractImageGrid — worker ve satır içi yol", () => {
  it("worker yoksa satır içi çalışır, ilerleme artar ve sonuç geçerlidir", async () => {
    expect(canUseGridWorker()).toBe(false);
    const pixels = syntheticPixels();
    const expected = extractMagneticGrid(
      { width: pixels.width, height: pixels.height },
      { imageData: pixels, gridRes: 16 },
    );

    const events = [];
    const result = await extractImageGrid({
      image: image(pixels),
      options: { gridRes: 16 },
      onProgress: (event) => events.push(event),
    });

    expect(result.mode).toBe("inline");
    expect(result.grid).toEqual(expected.grid);
    expect(result.stats.maskCounts).toEqual(expected.stats.maskCounts);
    expect(events.length).toBeGreaterThan(3);
    const percents = events.map((e) => e.percent);
    for (let i = 1; i < percents.length; i += 1) {
      expect(percents[i]).toBeGreaterThanOrEqual(percents[i - 1]);
    }
    expect(events.every((e) => e.mode === "inline")).toBe(true);
  });

  it("worker varsa ayrı iş parçacığında koşar; sonuç aynı, buffer aktarılır", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const pixels = syntheticPixels();
    const expected = extractMagneticGrid(
      { width: pixels.width, height: pixels.height },
      { imageData: syntheticPixels(), gridRes: 16 },
    );

    const events = [];
    const imageRef = image(pixels);
    const result = await extractImageGrid({
      image: imageRef,
      options: { gridRes: 16 },
      onProgress: (event) => events.push(event),
    });

    expect(result.mode).toBe("worker");
    expect(result.grid).toEqual(expected.grid);
    expect(result.stats.maskCounts).toEqual(expected.stats.maskCounts);
    expect(result.sourceMask.data).toBeInstanceOf(Uint8Array);
    expect(result.sourceMask.data.length).toBe(pixels.width * pixels.height);

    const worker = FakeWorker.instances[0];
    expect(worker).toBeTruthy();
    expect(worker.posts[0].transfer).toHaveLength(1);
    // Aktarım gerçekten uygulandı: ana tarafta okunan piksel buffer'ı detached.
    expect(canvas.lastRead.data.byteLength).toBe(0);
    // Başarılı analizden sonra worker YAŞAR (JIT korunur), boşta bekler.
    expect(worker.terminated).toBe(false);
    expect(disposeGridWorker()).toBe(true);
    expect(worker.terminated).toBe(true);

    const modes = new Set(events.map((e) => e.mode));
    expect([...modes]).toEqual(["worker"]);
    expect(events.some((e) => e.stage === "scan" || e.stage === "reduce")).toBe(true);
  });

  it("worker analizler arasında yeniden kullanılır (soğuk JIT maliyeti yok)", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const runOnce = () => extractImageGrid({ image: image(syntheticPixels()), options: { gridRes: 16 } });
    const first = await runOnce();
    const second = await runOnce();

    expect(first.mode).toBe("worker");
    expect(second.mode).toBe("worker");
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].posts).toHaveLength(2);
    expect(FakeWorker.instances[0].posts[1].message.id).not.toBe(FakeWorker.instances[0].posts[0].message.id);
    expect(first.grid).toEqual(second.grid);
  });

  it("worker hiç yüklenemezse oturum boyunca yeniden denenmez (satır içi)", async () => {
    class BrokenWorker {
      constructor() { setTimeout(() => this.onerror?.({ message: "load fail" }), 0); }
      postMessage() {}
      terminate() { this.terminated = true; }
    }
    vi.stubGlobal("Worker", BrokenWorker);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const first = await extractImageGrid({ image: image(syntheticPixels()), options: { gridRes: 16 } });
    expect(first.mode).toBe("inline");
    // Yükleme hatası oturumluk: sonraki analiz boşuna worker denemez.
    expect(canUseGridWorker()).toBe(false);

    let constructed = 0;
    vi.stubGlobal("Worker", class extends BrokenWorker { constructor() { super(); constructed += 1; } });
    const second = await extractImageGrid({ image: image(syntheticPixels()), options: { gridRes: 16 } });
    expect(second.mode).toBe("inline");
    expect(constructed).toBe(0);
  });

  it("worker hata verirse satır içi yola düşer ve pikseller yeniden okunur", async () => {
    class FailingWorker extends FakeWorker {
      postMessage(message, transfer = []) {
        structuredClone(message, { transfer });   // buffer'ı yine de detach et
        setTimeout(() => this.onmessage?.({ data: { type: "error", message: "boom" } }), 0);
      }
    }
    vi.stubGlobal("Worker", FailingWorker);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const pixels = syntheticPixels();
    const imageRef = image(pixels);

    const result = await extractImageGrid({
      image: imageRef,
      options: { gridRes: 16 },
    });

    expect(result.mode).toBe("inline");
    expect(result.grid.length).toBeGreaterThan(0);
    // Detached buffer ile hesaplanmadı: ikinci okuma yapıldı.
    expect(canvas.reads).toBe(2);
    expect(FailingWorker.instances[0].terminated).toBe(true);
  });
});
