/**
 * fieldBearing.test.js — K4 SAHA KERTERİZ ŞERİDİ sözleşmesi.
 *
 * Kilitlenen kararlar:
 *  - Şerit YALNIZ saha modunda ve YALNIZ tek seçimde açılır (tek ok birden çok
 *    kerterizi temsil edemez).
 *  - Metin tespitin `range.text`idir (`hybrid/targetRange`): modül kendi
 *    `hypot`/`atan2`sini ya da biçimini YAZMAZ.
 *  - Ok açısı aynı `bearingDeg`dir; kamera/ekran açısı EKLENMEZ → kamera
 *    döndüğünde ok dönmez (yalnız veri çerçevesinde döner).
 *  - Yön ölçülmediyse ok çizilmez; menzil de yoksa satır SEBEBİ yazar.
 *  - Şerit 3B'nin üstünde, akışta durur (sahne HUD pusulasını örtmez) ve
 *    varsayılan olarak gizlidir — masaüstünde görünmez.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  FIELD_BEARING_ID,
  FIELD_BEARING_NEEDLE_ID,
  FIELD_BEARING_NO_RANGE,
  FIELD_BEARING_TEXT_ID,
  fieldBearingModel,
} from "../fieldBearing.js";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panel = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const source = readFileSync(new URL("../fieldBearing.js", import.meta.url), "utf8");

/** `hybrid/targetRange` sonucunun gerçek biçimi (menzil + kerteriz). */
const RANGE = Object.freeze({
  ok: true,
  bearingDeg: 53.1,
  rangeUnits: 5,
  rangeM: 5,
  unit: "m",
  scaleSource: "unit",
  reason: null,
  text: "5 m · 53,1° · veri çerçevesi",
});

/** Bir tespit: `liveAnalysis.withTargetRange` çıktısı. */
const det = (range = RANGE) => ({ label: "METAL", range });

describe("fieldBearingModel — ne zaman görünür", () => {
  it("saha modu kapalıyken şerit YOK (masaüstü değişmez)", () => {
    const out = fieldBearingModel({ fieldMode: false, selectedCount: 1, detection: det() });
    expect(out.visible).toBe(false);
    expect(out.text).toBe("");
    expect(out.needleDeg).toBeNull();
  });

  it("seçim yokken ve ÇOKLU seçimde şerit kapanır", () => {
    expect(fieldBearingModel({ fieldMode: true, selectedCount: 0, detection: det() }).visible).toBe(
      false,
    );
    const multi = fieldBearingModel({ fieldMode: true, selectedCount: 2, detection: det() });
    expect(multi.visible).toBe(false);
    expect(multi.needleDeg).toBeNull();
  });

  it("tespit yoksa karar verilmez", () => {
    expect(fieldBearingModel({ fieldMode: true, selectedCount: 1, detection: null }).visible).toBe(
      false,
    );
    expect(fieldBearingModel({ fieldMode: true, selectedCount: 1, detection: "x" }).visible).toBe(
      false,
    );
    expect(fieldBearingModel().visible).toBe(false);
  });
});

describe("fieldBearingModel — metin ve ok", () => {
  it("tek seçimde metin tespitin range.text'i, ok açısı aynı kerteriz", () => {
    const out = fieldBearingModel({ fieldMode: true, selectedCount: 1, detection: det() });
    expect(out.visible).toBe(true);
    expect(out.text).toBe(RANGE.text);
    expect(out.needleDeg).toBe(53.1);
    expect(out.frame).toBe("data");
  });

  it("ok açısı KAMERADAN gelmez: ek kamera açısı sonucu değiştirmez", () => {
    const plain = fieldBearingModel({ fieldMode: true, selectedCount: 1, detection: det() });
    const withCamera = fieldBearingModel({
      fieldMode: true,
      selectedCount: 1,
      detection: det(),
      headingDeg: 137,
      cameraAzimuthDeg: 137,
      viewHeadingDeg: 137,
    });
    expect(withCamera.needleDeg).toBe(plain.needleDeg);
    expect(withCamera.text).toBe(plain.text);
  });

  it("açı 0..360 aralığına sarılır (negatif/tam tur)", () => {
    const plus = fieldBearingModel({
      fieldMode: true,
      selectedCount: 1,
      detection: det({ ...RANGE, bearingDeg: 370 }),
    });
    const minus = fieldBearingModel({
      fieldMode: true,
      selectedCount: 1,
      detection: det({ ...RANGE, bearingDeg: -10 }),
    });
    expect(plus.needleDeg).toBe(10);
    expect(minus.needleDeg).toBe(350);
  });

  it("yön ölçülmediyse OK ÇİZİLMEZ, menzil metni kalır", () => {
    const out = fieldBearingModel({
      fieldMode: true,
      selectedCount: 1,
      detection: det({ ...RANGE, bearingDeg: null, text: "5 m" }),
    });
    expect(out.visible).toBe(true);
    expect(out.text).toBe("5 m");
    expect(out.needleDeg).toBeNull();
  });

  it("menzil yoksa sayı uydurulmaz, SEBEP yazılır", () => {
    const noRange = fieldBearingModel({
      fieldMode: true,
      selectedCount: 1,
      detection: { label: "METAL" },
    });
    expect(noRange.visible).toBe(true);
    expect(noRange.text).toBe(FIELD_BEARING_NO_RANGE);
    expect(noRange.needleDeg).toBeNull();

    const failed = fieldBearingModel({
      fieldMode: true,
      selectedCount: 1,
      detection: det({
        ok: false,
        bearingDeg: null,
        rangeUnits: null,
        rangeM: null,
        text: "",
        reason: "iki nokta okunamadı — menzil yazılmadı",
      }),
    });
    expect(failed.text).toBe("iki nokta okunamadı — menzil yazılmadı");
    expect(failed.needleDeg).toBeNull();
  });
});

describe("tek kaynak — modül kendi ölçümünü yazmaz", () => {
  it("hesap/biçim yok: atan2, hypot, targetRange importu YOK", () => {
    expect(source).not.toContain("Math.atan2");
    expect(source).not.toContain("Math.hypot");
    // Ad doc-comment'te anılabilir; YASAK olan modülü içe aktarıp ikinci hesap
    // kurmaktır (tek kaynak `hybrid/targetRange`).
    expect(source).not.toMatch(/from\s+["'][^"']*targetRange/);
    expect(source).not.toMatch(/import\s/);
    expect(source).not.toMatch(/toFixed/);
    expect(source).toContain("range.text");
  });

  it("panel tespitin range'ini okur, ikinci menzil/açı hesabı yapmaz", () => {
    expect(panel).toContain('from "./fieldBearing.js"');
    expect(panel).toContain("syncFieldBearing(");
    expect(panel).toContain("fieldBearingModel({");
    expect(panel).toMatch(/fieldMode: fieldModeOn\(\),/);
    const render = panel.slice(panel.indexOf("function renderAnalysis()"));
    const body = render.slice(0, render.indexOf("function onListKeyDown"));
    expect(body).toContain("syncFieldBearing(");
  });
});

describe("yerleşim — 3B'nin üstünde, varsayılan gizli", () => {
  it("şerit panel-stage içinde ve 3B tuvalinden ÖNCE", () => {
    expect(FIELD_BEARING_ID).toBe("saha-bearing");
    const stage = html.indexOf('id="panel-stage"');
    const row = html.indexOf(`id="${FIELD_BEARING_ID}"`);
    const viewer = html.indexOf('id="viewer"');
    expect(stage).toBeGreaterThan(-1);
    expect(row).toBeGreaterThan(stage);
    expect(row).toBeLessThan(viewer);
    expect(html).toContain("KERTERİZ");
  });

  it("metin ve ok yuvaları html'de, ok varsayılan gizli", () => {
    expect(html).toContain(`id="${FIELD_BEARING_TEXT_ID}"`);
    expect(html).toContain(`id="${FIELD_BEARING_NEEDLE_ID}"`);
    expect(html).toMatch(new RegExp(`id="${FIELD_BEARING_ID}"[^>]*hidden`));
  });

  it("CSS: varsayılan gizli, saha kapsamlı görünür, ok transform ile döner", () => {
    expect(css).toMatch(/#saha-bearing \{ display: none; \}/);
    const scoped = /body\[data-saha="1"\] #saha-bearing \{([^}]*)\}/.exec(css)?.[1] || "";
    expect(scoped).toMatch(/display: flex;/);
    expect(scoped).toMatch(/pointer-events: none;/);
    expect(css).toContain('body[data-saha="1"] #saha-bearing[hidden] { display: none; }');
    const needle =
      /body\[data-saha="1"\] #saha-bearing \.saha-bearing-needle \{([^}]*)\}/.exec(css)?.[1] || "";
    expect(needle).toMatch(/position: absolute;/);
    expect(needle).toMatch(/transition: transform/);
    const arrow =
      /body\[data-saha="1"\] #saha-bearing \.saha-bearing-needle::before \{([^}]*)\}/.exec(
        css,
      )?.[1] || "";
    // Ok +x yönünde doğar (0° = haritanın sağı) → gövde `border-left` ile sağa bakar.
    expect(arrow).toMatch(/border-left:/);
    expect(arrow).toMatch(/right:/);
  });
});
