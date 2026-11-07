import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signedScale } from "../../hybrid/signedScale.js";
import { renderScaleBar, scaleBarModel } from "../scaleBar.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * scaleBar.test.js — ÖLÇÜM ÇUBUĞUNUN DOM yazımı.
 *
 * Çubuk karar VERMEZ: renk geçişi `scale.gradient()`, sayılar `scale.ticks`,
 * sıfır çizgisi `scale.zeroFrac`ten gelir. Kilitlenen iddialar:
 *  1. Sayı/renk/sıfır AYNI ölçekten — çubuk ile harita ayrışamaz.
 *  2. Ölçüm yoksa çubuk çizilmez, SEBEP yazılır (uydurma aralık yok).
 *  3. Hep pozitif veride "0" çizgisi uydurulmaz (aralık sıfırı içermiyorsa yok).
 */

/** Kayıt tutan sahte element — `appendChild`/`style`/`dataset` gerçek gibi. */
function fakeEl() {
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

function fakeChild(tag = "div") {
  return {
    tag,
    className: "",
    textContent: "",
    dataset: {},
    style: {},
    children: [],
    setAttribute() {},
    appendChild(child) {
      this.children.push(child);
      return child;
    },
  };
}

let savedCreate;
beforeEach(() => {
  installDomStubs();
  savedCreate = globalThis.document.createElement;
  globalThis.document.createElement = (tag) => fakeChild(tag);
});

afterEach(() => {
  globalThis.document.createElement = savedCreate;
  restoreDomStubs();
});

describe("scaleBarModel", () => {
  it("ölçüm yoksa çubuk YOK, sebep taşınır", () => {
    const model = scaleBarModel(signedScale([], {}));
    expect(model.ok).toBe(false);
    expect(model.reason).toContain("ölçüm yok");
    expect(model.ticks).toEqual([]);
    expect(model.zeroPercent).toBeNull();
  });

  it("çubuk ölçekten türer: gradient + 21 sayı + sıfır konumu", () => {
    const scale = signedScale([-800, -120, 0, 40, 200], {});
    const model = scaleBarModel(scale);
    expect(model.ok).toBe(true);
    expect(model.gradient).toBe(scale.gradient());
    expect(model.ticks).toHaveLength(scale.ticks.length);
    expect(model.zeroPercent).toBeCloseTo(80, 6);
    expect(model.ticks.filter((t) => t.zero)).toHaveLength(1);
  });

  it("hepsi pozitif veride sıfır çizgisi çizilmez", () => {
    const scale = signedScale([149, 400, 844], {});
    const model = scaleBarModel(scale);
    expect(model.zeroPercent).toBeNull();
  });
});

describe("renderScaleBar", () => {
  it("şerit + sayılar + sıfır çizgisini yazar", () => {
    const el = fakeEl();
    const scale = signedScale([-800, 0, 200], {});
    const model = renderScaleBar(el, scale, { title: "manyetik" });

    expect(el.dataset.state).toBe("ok");
    const strip = el.children.find((c) => c.className === "scale-strip");
    expect(strip).toBeTruthy();
    expect(strip.style.background).toBe(scale.gradient());

    const ticks = el.children.find((c) => c.className === "scale-ticks");
    expect(ticks.children).toHaveLength(scale.ticks.length);
    expect(ticks.children[0].textContent).toBe(scale.ticks[0].text);

    const zero = el.children.find((c) => c.className === "scale-zero");
    expect(zero).toBeTruthy();
    expect(zero.style.bottom).toBe(`${model.zeroPercent}%`);
  });

  it("ölçüm yokken boş durum + sebep yazılır", () => {
    const el = fakeEl();
    renderScaleBar(el, signedScale([], {}));
    expect(el.dataset.state).toBe("empty");
    const empty = el.children.find((c) => c.className === "scale-empty");
    expect(empty).toBeTruthy();
    expect(empty.textContent).toContain("ölçüm yok");
    expect(el.children.some((c) => c.className === "scale-strip")).toBe(false);
  });

  it("yuva yoksa hiçbir şey yapmaz", () => {
    expect(renderScaleBar(null, signedScale([1, 2], {}))).toBeNull();
  });
});
