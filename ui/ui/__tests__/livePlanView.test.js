import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PROBE_FACING_COLOR_CSS } from "../../hybrid/directionIndicator.js";
import { HEADING_FRAME_NOTE, headingIndicator } from "../../live/heading.js";
import { anomalySamples, compassSamples } from "../../hybrid/__tests__/helpers/headingSamples.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";
import { LOW_FIELD_RGB } from "../../hybrid/lowField.js";
import { LIVE_PLAN_PAD, LIVE_PLAN_SIZE } from "../../live/livePlanMap.js";
import { scanUpRotation } from "../../live/scanUp.js";
import { LIVE_PLAN_MARK_MIN_R_PX, planMarkStyle, renderLivePlan } from "../livePlanView.js";

/**
 * SAĞ PANEL 2B HARİTA — operatör işaretinin GÖRÜNÜMÜ.
 *
 * Operatörün isteği: "boşluk işaretlerini sağ paneldeki 2B haritada da göster ve
 * veriyle desteklenenleri mavi işaretle". Kilitlenen iddialar:
 *  - MAVİ yalnız veriyle desteklenen işarette (karar modele/kanıta ait, burada
 *    yalnız görünüme çevrilir).
 *  - Desteklenmeyen işaret KESİKLİ ve soluk — "kanıt var" gibi okunmaz.
 *  - Mavi ÖLÇÜLEN düşük alan mavisiyle AYNI sayıdan gelir (ikinci bir ton yok).
 *  - Yarıçap ölçülmemişse işaret kaybolmaz ama en küçük görünür yarıçapa düşer.
 */

const SUPPORTED = `rgba(${LOW_FIELD_RGB.map((v) => Math.round(v * 255)).join(", ")}, `;

/**
 * Çizim çağrılarını SAYAN tuval — "ok gerçekten çizildi mi" sorusunun ölçüsü.
 * Renk, çağrı anındaki stille birlikte saklanır (ok sarısı ile imleç beyazı
 * aynı `stroke` çağrısını kullanır; ayırt eden tek şey renktir).
 */
function planCanvas() {
  const calls = [];
  const ctx = {
    calls,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "",
    lineJoin: "",
    font: "",
    textAlign: "",
    textBaseline: "",
    clearRect: (...a) => calls.push(["clearRect", ...a]),
    drawImage: (...a) => calls.push(["drawImage", ...a]),
    save: () => calls.push(["save"]),
    restore: () => calls.push(["restore"]),
    // DÖNME + ÖRTME ÖLÇEĞİ: çağrı sırası "kırpma ekran karesinde mi" sorusunu ölçer.
    translate: (...a) => calls.push(["translate", ...a]),
    rotate: (...a) => calls.push(["rotate", ...a]),
    scale: (...a) => calls.push(["scale", ...a]),
    beginPath: () => calls.push(["beginPath"]),
    rect: (...a) => calls.push(["rect", ...a]),
    clip: () => calls.push(["clip"]),
    arc: (...a) => calls.push(["arc", ...a]),
    moveTo: (...a) => calls.push(["moveTo", ...a]),
    lineTo: (...a) => calls.push(["lineTo", ...a]),
    closePath: () => calls.push(["closePath"]),
    setLineDash: (...a) => calls.push(["setLineDash", ...a]),
    // CETVEL yazıları (K/D/G/B ve ölçek etiketi) buradan ölçülür.
    fillText: (...a) => calls.push(["fillText", ...a]),
    stroke: () => calls.push(["stroke", ctx.strokeStyle]),
    fill: () => calls.push(["fill", ctx.fillStyle]),
  };
  return { calls, width: 0, height: 0, getContext: () => ctx };
}

const noteSink = () => ({ textContent: "" });
const CELLS = [{ gx: 0, gy: 0, x: 0.1, y: 0.1, magnetic: 120 }];
const FRAME = { widthM: 10, lengthM: 20 };
const ORIGIN = { x: 100, y: 200 };
const POINTS = [{ x: 105, y: 205 }];
const inked = (calls, kind) => calls.filter((c) => c[0] === kind && c[1] === PROBE_FACING_COLOR_CSS);

describe("renderLivePlan — ölçülen istikamet oku (tuval)", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    restoreDomStubs();
  });

  it("ölçülen yön OK ÇİZİLİR (gövde + baş) ve künye aynı dereceyi yazar", () => {
    const canvas = planCanvas();
    const note = noteSink();
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    const model = renderLivePlan({
      canvas,
      note,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      facing,
      size: 320,
    });
    expect(model.facingArrow.ok).toBe(true);
    // Ok gövdesi bir çizgi, başı dolu bir üçgen: sarı stille bir stroke + bir fill.
    expect(inked(canvas.calls, "stroke")).toHaveLength(1);
    expect(inked(canvas.calls, "fill")).toHaveLength(1);
    expect(canvas.calls.filter((c) => c[0] === "closePath")).toHaveLength(1);
    // Künye: aynı ölçümün derecesi (etiket iğneden gelir).
    expect(note.textContent).toContain(`yön oku 53° · ${HEADING_FRAME_NOTE}`);
    expect(note.textContent).toContain("son nokta: x 105.0 · y 205.0 m");
  });

  it("veri zayıfsa tuvalde yön izi YOK, künye sebebi yazar", () => {
    const canvas = planCanvas();
    const note = noteSink();
    const model = renderLivePlan({
      canvas,
      note,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      facing: headingIndicator(anomalySamples(), { referenceM: 20 }),
      size: 320,
    });
    expect(model.facingArrow.ok).toBe(false);
    expect(inked(canvas.calls, "stroke")).toHaveLength(0);
    expect(inked(canvas.calls, "fill")).toHaveLength(0);
    expect(note.textContent).toContain("yön oku yok —");
    expect(note.textContent).toContain("cihazda pusula yok");
    // İmleç yine çizilir: ölçüm var, baş yok.
    expect(model.cursor).not.toBeNull();
  });

  it("PUSULA KANITI yoksa tuvalde yön izi YOK, künye ölçüyü yazar", () => {
    const canvas = planCanvas();
    const note = noteSink();
    const facing = headingIndicator(anomalySamples(), { referenceM: 20 });
    const model = renderLivePlan({
      canvas,
      note,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      facing,
      size: 320,
    });
    expect(model.facingArrow.ok).toBe(false);
    expect(inked(canvas.calls, "stroke")).toHaveLength(0);
    expect(inked(canvas.calls, "fill")).toHaveLength(0);
    // Sebep 3B iğnenin cümlesidir: tek karar, iki harita.
    expect(note.textContent).toContain("yön oku yok —");
    expect(note.textContent).toContain(facing.reason);
    expect(model.cursor).not.toBeNull();
  });

  it("`facing` verilmezse ne ok ne künyede yön satırı olur", () => {
    const canvas = planCanvas();
    const note = noteSink();
    const model = renderLivePlan({
      canvas,
      note,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      size: 320,
    });
    expect(model.facingArrow).toBeNull();
    expect(inked(canvas.calls, "stroke")).toHaveLength(0);
    expect(note.textContent).toBe("son nokta: x 105.0 · y 205.0 m · 1 hücre");
  });
});

describe("renderLivePlan — cetvel (pusula + ölçek)", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    restoreDomStubs();
  });

  it("tuval kare + cetvel payı kadar büyür, K/D/G/B ve ölçek çizilir", () => {
    const canvas = planCanvas();
    const note = noteSink();
    const ruler = noteSink();
    const model = renderLivePlan({
      canvas,
      note,
      ruler,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      size: 320,
    });
    // Tuval: kare + pay (K üstte, ölçek altta) — pay tek kaynaktan okunur.
    expect(canvas.width).toBe(LIVE_PLAN_SIZE + LIVE_PLAN_PAD.left + LIVE_PLAN_PAD.right);
    expect(canvas.height).toBe(LIVE_PLAN_SIZE + LIVE_PLAN_PAD.top + LIVE_PLAN_PAD.bottom);
    const texts = canvas.calls.filter((c) => c[0] === "fillText").map((c) => c[1]);
    for (const letter of ["K", "D", "G", "B"]) expect(texts).toContain(letter);
    // Ölçek çubuğu ÖLÇÜLEN çerçeveden: 10 m kare → 2 m.
    expect(texts).toContain("2 m");
    // Künye: açı kuralı ve kuzey uyarısı her zaman yazılır.
    expect(ruler.textContent).toContain("cetvel: K üstte");
    expect(ruler.textContent).toContain("0° = D (haritanın sağı)");
    expect(ruler.textContent).toContain("ölçek 2 m");
    expect(ruler.textContent).toContain("pusula kuzeyi değil");
    // Harita künyesi DEĞİŞMEDİ (cetvel kendi satırını yazar).
    expect(note.textContent).toBe("son nokta: x 105.0 · y 205.0 m · 1 hücre");
    expect(model.compass.scale.ok).toBe(true);
  });

  it("çerçeve yoksa ölçek çubuğu ÇİZİLMEZ, künye sebebi yazar", () => {
    const canvas = planCanvas();
    const ruler = noteSink();
    renderLivePlan({
      canvas,
      ruler,
      cells: CELLS,
      gridRes: 4,
      frame: null,
      origin: null,
      points: [],
      size: 320,
    });
    const texts = canvas.calls.filter((c) => c[0] === "fillText").map((c) => c[1]);
    // Pusula haritanın kendi eksenidir: her zaman çizilir.
    expect(texts).toContain("K");
    // Ölçek yok: "m" yazan bir etiket uydurulmaz.
    expect(texts.some((text) => /\d\s*m$/.test(String(text)))).toBe(false);
    expect(ruler.textContent).toContain("ölçek yok — harita çerçevesi yok");
  });

  it("cetvel satırı verilmezse çizim yine çalışır (element opsiyonel)", () => {
    const canvas = planCanvas();
    const model = renderLivePlan({
      canvas,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      size: 320,
    });
    expect(model.compass.ring.labels).toHaveLength(8);
    expect(canvas.calls.filter((c) => c[0] === "fillText").length).toBeGreaterThan(0);
  });
});

describe("planMarkStyle", () => {
  it("veriyle desteklenen işaret DOLU MAVİ, kesiksiz", () => {
    const style = planMarkStyle({ rPx: 9, supported: true });
    expect(style.fill.startsWith(SUPPORTED)).toBe(true);
    expect(style.stroke.startsWith(SUPPORTED)).toBe(true);
    expect(style.dot.startsWith(SUPPORTED)).toBe(true);
    expect(style.dash).toEqual([]);
    expect(style.rPx).toBe(9);
  });

  it("desteklenmeyen işaret KESİKLİ soluk halka (mavi yok, dolgu yok)", () => {
    const style = planMarkStyle({ rPx: 9, supported: false });
    expect(style.fill).toBeNull();
    expect(style.dash.length).toBeGreaterThan(0);
    expect(style.stroke.startsWith(SUPPORTED)).toBe(false);
    expect(style.dot.startsWith(SUPPORTED)).toBe(false);
    // Destek BİLİNMİYORSA (alan yok) da mavi çizilmez — kanıt uydurulmaz.
    expect(planMarkStyle({ rPx: 9 }).fill).toBeNull();
  });

  it("mavi düşük alan katmanının kendisidir (tek kaynak)", () => {
    expect(LOW_FIELD_RGB).toEqual([0x2f / 255, 0x7b / 255, 0xff / 255]);
    expect(planMarkStyle({ rPx: 4, supported: true }).fill).toContain("47, 123, 255");
  });

  it("ölçüsüz sıfır yarıçap işareti kaybetmez (en küçük görünür yarıçap)", () => {
    expect(planMarkStyle({ rPx: 0, supported: true }).rPx).toBe(LIVE_PLAN_MARK_MIN_R_PX);
    expect(planMarkStyle({ supported: false }).rPx).toBe(LIVE_PLAN_MARK_MIN_R_PX);
    expect(planMarkStyle({ rPx: Number.NaN }).rPx).toBe(LIVE_PLAN_MARK_MIN_R_PX);
    expect(LIVE_PLAN_MARK_MIN_R_PX).toBeGreaterThan(1);
  });
});

/**
 * ÖLÇÜM ÇUBUĞU — 2B haritanın sol kenarındaki dikey skala.
 *
 * Operatör: "tek kaynak renk skalası, sol kenarda dikey çubuk ve sayılar; sıfır
 * yeşil olsun ve çubukla harita aynı ölçeği okusun." Bu blok çubuğun haritanın
 * KENDİ hücrelerinden üretildiğini ölçer: sayılar `signedScale`ten, şerit
 * `scale.gradient()`. Panel kendi eşiğini kursaydı ilk sayı max olmazdı.
 */
describe("renderLivePlan — ölçüm çubuğu (sol kenar)", () => {
  // Çubuk DOM'u `document.createElement`le kurulur; taklit düğümler çocuklarını
  // SAYMALI ki "kaç sayı basıldı" ölçülebilsin (yardımcı stub appendChild'ı yutar).
  let savedCreate;
  beforeEach(() => {
    installDomStubs();
    savedCreate = globalThis.document.createElement;
    globalThis.document.createElement = (tag) => (tag === "canvas" ? savedCreate(tag) : scaleSink());
  });

  afterEach(() => {
    globalThis.document.createElement = savedCreate;
    restoreDomStubs();
  });

  function scaleSink() {
    return {
      dataset: {},
      className: "",
      textContent: "",
      children: [],
      style: {},
      setAttribute() {},
      appendChild(child) {
        this.children.push(child);
        return child;
      },
    };
  }

  it("çubuk haritanın hücrelerinden türer: 21 sayı + sıfır yeşil + şerit", () => {
    const canvas = planCanvas();
    const scaleEl = scaleSink();
    renderLivePlan({
      canvas,
      note: noteSink(),
      scaleEl,
      cells: [
        { gx: 0, gy: 0, x: 0.1, y: 0.1, magnetic: -800 },
        { gx: 1, gy: 0, x: 0.2, y: 0.1, magnetic: 0 },
        { gx: 2, gy: 0, x: 0.3, y: 0.1, magnetic: 200 },
      ],
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
    });

    expect(scaleEl.dataset.state).toBe("ok");
    const strip = scaleEl.children.find((child) => child.className === "scale-strip");
    expect(strip).toBeTruthy();
    expect(String(strip.style.background).startsWith("linear-gradient(to top,")).toBe(true);

    const ticks = scaleEl.children.find((child) => child.className === "scale-ticks");
    expect(ticks.children).toHaveLength(21);
    // Üstte en büyük ölçülen değer, altta en küçük — başka bir eşik yok.
    expect(ticks.children[0].textContent).toBe("200");
    expect(ticks.children[20].textContent).toBe("−800");

    // Sıfır ÇİZGİSİ var ve barın altından %80'de (asimetrik aralık).
    const zero = scaleEl.children.find((child) => child.className === "scale-zero");
    expect(zero).toBeTruthy();
    expect(zero.style.bottom).toBe("80%");
  });

  it("konum çifti eğim çıkınca bile cetvel metre gösterir (harita çizilir, künye ayrı)", () => {
    // Operatör kararı (2026-11-17): "metre olarak gösterilemez" engeli kaldırıldı;
    // künye notu cetvel metrini kapatmaz.
    const ruler = noteSink();
    const note = noteSink();
    const reason = "konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %3,3 · salınım 8,71 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil";
    const model = renderLivePlan({
      canvas: planCanvas(),
      note,
      ruler,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      positionNote: reason,
      size: 320,
    });
    // Harita çizildi (hücre/nokta var).
    expect(model.cells).toBeGreaterThan(0);
    expect(note.textContent).toContain("eğim");
    expect(ruler.textContent).not.toContain("metre iddiası yok");
    expect(ruler.textContent).toMatch(/^cetvel: /);
  });

  it("ölçüm yokken çubuk çizilmez, sebep yazılır", () => {
    const scaleEl = scaleSink();
    renderLivePlan({ canvas: planCanvas(), note: noteSink(), scaleEl, cells: [] });
    expect(scaleEl.dataset.state).toBe("empty");
    const empty = scaleEl.children.find((child) => child.className === "scale-empty");
    expect(empty.textContent).toContain("ölçüm yok");
  });
});

/** Eğik (45°) SIRA: yürüyüş köşegen — dönme 45° olur. */
function diagonalWalk(n = 12) {
  const points = [];
  for (let index = 0; index < n; index += 1) {
    const t = index / (n - 1);
    // Açı VERİ uzayında 45° (x ve y aynı hızda) — dönme 45°, örtme √2.
    points.push({ x: 100 + 10 * t, y: 200 + 10 * t });
  }
  return points;
}

describe("renderLivePlan — HARİTA ÜSTÜ = ÇEKİM EKSENİ (köşe boşluğu yok)", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    restoreDomStubs();
  });

  it("dönen kare örtme ölçeğiyle büyütülür (45° → √2) ve kırpma EKRAN karesinde kalır", () => {
    const canvas = planCanvas();
    const ruler = noteSink();
    const walk = diagonalWalk();
    renderLivePlan({
      canvas,
      note: noteSink(),
      ruler,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: walk,
      // KANIT dışarıdan gelir (panel: haritanın çizdiği liste) — 3B aynı nesneyi okur.
      scanUp: scanUpRotation(walk, { enabled: true }),
      size: 320,
    });
    const indexOf = (kind) => canvas.calls.findIndex((c) => c[0] === kind);
    // Kırpma dönüşümden ÖNCE: kırpma bölgesi içerikle birlikte dönmez.
    expect(indexOf("clip")).toBeGreaterThan(-1);
    expect(indexOf("clip")).toBeLessThan(indexOf("translate"));
    expect(indexOf("translate")).toBeLessThan(indexOf("rotate"));
    expect(indexOf("rotate")).toBeLessThan(indexOf("scale"));
    const scaleCall = canvas.calls.find((c) => c[0] === "scale");
    expect(scaleCall[1]).toBeCloseTo(Math.SQRT2, 6);
    expect(scaleCall[2]).toBeCloseTo(Math.SQRT2, 6);
    // Eksen künyesi yazılır (kanıt var), cetvel gülü çizilmez.
    expect(ruler.textContent).toContain("harita üstü = çekim ekseni");
    expect(ruler.textContent).not.toMatch(/^cetvel: /);
  });

  it("dönme KANITTAN gelir: `points` başka liste olsa bile verilen eksen uygulanır", () => {
    // Panel eksenini HARİTANIN ÇİZDİĞİ listeden hesaplar; burada `points`
    // (ekran listesi) ile kanıt bilerek AYRI: 2B ikinci kez hesap yaparsa
    // dönme 0° çıkar ve test düşer.
    const canvas = planCanvas();
    const ruler = noteSink();
    const horizontal = [{ x: 100, y: 200 }];
    for (let index = 1; index < 12; index += 1) horizontal.push({ x: 100 + index, y: 200 });
    renderLivePlan({
      canvas,
      note: noteSink(),
      ruler,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: diagonalWalk(),
      scanUp: scanUpRotation(horizontal, { enabled: true }),
      size: 320,
    });
    const rotate = canvas.calls.find((call) => call[0] === "rotate");
    expect(rotate).toBeTruthy();
    expect(rotate[1]).toBeCloseTo(Math.PI / 2, 6);
    expect(ruler.textContent).toContain("D–B");
  });

  it("kanıt yoksa dönme/ölçek/işaret/metin YOK — harita olduğu gibi çizilir", () => {
    const canvas = planCanvas();
    const ruler = noteSink();
    // Üç nokta: eksen kanıtı yok (aynı sebep `scanUpRotation` testinde).
    const points = [{ x: 100, y: 200 }, { x: 105, y: 210 }, { x: 110, y: 220 }];
    renderLivePlan({
      canvas,
      note: noteSink(),
      ruler,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points,
      scanUp: scanUpRotation(points, { enabled: true }),
      size: 320,
    });
    expect(canvas.calls.some((c) => c[0] === "translate")).toBe(false);
    expect(canvas.calls.some((c) => c[0] === "rotate")).toBe(false);
    expect(canvas.calls.some((c) => c[0] === "scale")).toBe(false);
    // Çift uçlu işaret de çizilmez (kendi rengi ayrı bir fill).
    expect(canvas.calls.some((c) => c[0] === "fill" && c[1] === "rgba(242, 247, 250, 0.55)")).toBe(false);
    expect(ruler.textContent).toMatch(/^cetvel: /);
    expect(ruler.textContent).not.toContain("harita üstü");
  });
});

describe("renderLivePlan — seçili BULUNTU vurgusu (tuval)", () => {
  beforeEach(() => {
    installDomStubs();
  });

  afterEach(() => {
    restoreDomStubs();
  });

  it("seçili kare dolu renkle boyanır ve beyaz halka alır; seçili olmayan koyu kalır", () => {
    const canvas = planCanvas();
    const detections = [
      { type: "metal", sign: 1, rowIndex: 0, number: 1, scanX: 102, scanY: 202 },
      { type: "void", sign: -1, rowIndex: 1, number: 2, scanX: 108, scanY: 218 },
    ];
    renderLivePlan({
      canvas,
      cells: CELLS,
      gridRes: 4,
      frame: FRAME,
      origin: ORIGIN,
      points: POINTS,
      detections,
      selected: [1],
    });
    // Seçili olan void: dolgu 3B gövde rengiyle AYNI (mavi), halka beyaz.
    expect(canvas.calls.some((c) => c[0] === "fill" && c[1] === "#1f5eff")).toBe(true);
    expect(canvas.calls.some((c) => c[0] === "stroke" && c[1] === "#f2f7fa")).toBe(true);
    // Seçili olmayan metal koyu zeminle dolar (dolu renk YOK).
    expect(canvas.calls.some((c) => c[0] === "fill" && c[1] === "#ff4444")).toBe(false);
  });
});
