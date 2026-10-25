import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyIntelGroups,
  INTEL_DEFAULT_ATTR,
  INTEL_GROUP_ATTR,
  parseIntelModules,
  readIntelGroups,
  visibleIntelGroups,
} from "../intelPanels.js";

/**
 * intelPanels.test.js — sağ panelin (INTEL) modüle göre seçilmesini ölçer.
 *
 * Neden gerekli: sağ panel tek rapor yuvasıyken HİBRİT sekmesinde GÖRÜNTÜ'nün
 * analiz raporu (TESPİTLER/ORANLAR/YAPILAR) görünüyordu; HİBRİT'in kendi obje
 * listesi sol panelde yaşıyordu. Operatör iki sekmenin raporunu karıştırıyordu
 * ("sağ panel görüntüde yapılar listesi veriyor, hibritte de kendi yapıları
 * versin"). Sözleşme: her modül kendi sağ panel grubunu okur, gruplar tek host
 * paylaşmaz.
 *
 * Ölçülen kurallar:
 *   1. Modül kendi grubunu bildirdiyse YALNIZ o grup görünür.
 *   2. Kendi grubunu bildirmeyen modül VARSAYILAN grubu okur (yeni sekme eklemek
 *      var olan raporu düşürmez).
 *   3. Uygulama `hidden` + `display:none` yazar (panel sınıfları `[hidden]`ı
 *      tek başına ezebilir).
 *   4. index.html işaretleri gerçek: HİBRİT grubu yalnız hibriti sahiplenir,
 *      GÖRÜNTÜ grubu varsayılandır ve hibriti sahiplenmez; obje listesi/özet
 *      host'ları (#unified-objects · #unified-stats) TEK kez ve sağ paneldedir,
 *      sol HİBRİT panelinde ikinci bir kopya yoktur.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const INDEX_HTML = readFileSync(resolve(ROOT, "index.html"), "utf8");
const RAIL_SRC = readFileSync(resolve(ROOT, "ui/modules/rail.js"), "utf8");

/** Sahte DOM elemanı: yalnız işaret + görünürlük yuvası. */
function fakeGroup(id, intelMod, isDefault = false) {
  return {
    id,
    dataset: isDefault ? { intelMod, intelDefault: "1" } : { intelMod },
    hidden: false,
    style: {},
  };
}

function fakeRoot(nodes) {
  const seen = [];
  return {
    seen,
    querySelectorAll(selector) {
      seen.push(selector);
      return selector === `[${INTEL_GROUP_ATTR}]` ? nodes : [];
    },
  };
}

const GROUPS = [
  { id: "intel-image", modules: "image", isDefault: true },
  { id: "intel-hybrid", modules: "hybrid", isDefault: false },
];

describe("intelPanels — sağ panel grubu seçimi (karar)", () => {
  it("işaret dizgesini modül listesine çevirir", () => {
    expect(parseIntelModules("image")).toEqual(["image"]);
    expect(parseIntelModules(" image , hybrid ")).toEqual(["image", "hybrid"]);
    expect(parseIntelModules("")).toEqual([]);
    expect(parseIntelModules(null)).toEqual([]);
  });

  it("modül kendi grubunu bildirdiyse yalnız o grup görünür", () => {
    expect(visibleIntelGroups(GROUPS, "hybrid")).toEqual(["intel-hybrid"]);
    expect(visibleIntelGroups(GROUPS, "image")).toEqual(["intel-image"]);
  });

  it("kendi grubunu bildirmeyen modül varsayılan grubu okur", () => {
    for (const mod of ["csv", "legacy", "tools", "sys"]) {
      expect(visibleIntelGroups(GROUPS, mod), mod).toEqual(["intel-image"]);
    }
  });

  it("grup yoksa/işaretsizse sessizce boş döner (uydurma grup yok)", () => {
    expect(visibleIntelGroups([], "hybrid")).toEqual([]);
    expect(visibleIntelGroups(null, "hybrid")).toEqual([]);
    expect(visibleIntelGroups([{ modules: "hybrid" }], "hybrid")).toEqual([]);
  });

  it("birden fazla varsayılan grup varsa hepsi görünür (çakışmada tek seçim uydurulmaz)", () => {
    expect(
      visibleIntelGroups(
        [
          { id: "intel-image", modules: "image", isDefault: true },
          { id: "intel-ek", modules: "image", isDefault: true },
        ],
        "tools"
      )
    ).toEqual(["intel-image", "intel-ek"]);
  });
});

describe("intelPanels — DOM uygulaması", () => {
  it("aktif modülün grubunu gösterir, ötekini gizler", () => {
    const nodes = [fakeGroup("intel-image", "image", true), fakeGroup("intel-hybrid", "hybrid")];
    const root = fakeRoot(nodes);

    expect(applyIntelGroups("hybrid", root)).toEqual(["intel-hybrid"]);
    expect(root.seen).toEqual([`[${INTEL_GROUP_ATTR}]`]);
    expect(nodes[0].hidden).toBe(true);
    expect(nodes[0].style.display).toBe("none");
    expect(nodes[1].hidden).toBe(false);
    expect(nodes[1].style.display).toBe("");

    applyIntelGroups("image", root);
    expect(nodes[0].hidden).toBe(false);
    expect(nodes[0].style.display).toBe("");
    expect(nodes[1].hidden).toBe(true);
    expect(nodes[1].style.display).toBe("none");
  });

  it("işaretten okur (paralel modül listesi yok)", () => {
    const nodes = [fakeGroup("intel-hybrid", "hybrid")];
    const groups = readIntelGroups(fakeRoot(nodes));
    expect(groups.map((g) => g.id)).toEqual(["intel-hybrid"]);
    expect(groups[0].modules).toEqual(["hybrid"]);
    expect(groups[0].isDefault).toBe(false);
  });

  it("DOM yoksa patlamaz (başsız yükleme)", () => {
    expect(applyIntelGroups("hybrid", { querySelectorAll: () => [] })).toEqual([]);
    expect(readIntelGroups({})).toEqual([]);
  });
});

describe("intelPanels — index.html işaretleri (gerçek dosya)", () => {
  const intelStart = INDEX_HTML.indexOf('id="panel-intel"');
  const intelEnd = INDEX_HTML.indexOf("</main>", intelStart);
  const intelHtml = INDEX_HTML.slice(intelStart, intelEnd);
  const hybridStart = intelHtml.indexOf('id="intel-hybrid"');
  const legacyStart = intelHtml.indexOf('id="intel-legacy"');
  const imageHtml = intelHtml.slice(0, legacyStart);
  const legacyHtml = intelHtml.slice(legacyStart, hybridStart);
  const hybridHtml = intelHtml.slice(hybridStart);
  const leftHtml = INDEX_HTML.slice(0, intelStart);

  it("sağ panel modül gruplarına ayrılmış (GÖRÜNTÜ · LEGACY3DMAG · HİBRİT)", () => {
    expect(intelStart).toBeGreaterThan(0);
    expect(hybridStart).toBeGreaterThan(0);
    expect(legacyStart).toBeGreaterThan(0);
    expect(imageHtml).toContain(`id="intel-image"`);
    expect(imageHtml).toContain(`${INTEL_GROUP_ATTR}="image"`);
    expect(imageHtml).toContain(`${INTEL_DEFAULT_ATTR}="1"`);
    expect(legacyHtml).toContain(`${INTEL_GROUP_ATTR}="legacy"`);
    expect(hybridHtml).toContain(`${INTEL_GROUP_ATTR}="hybrid"`);
    // GÖRÜNTÜ raporu öteki grupları SAHİPLENMEZ: her sekme kendi raporunu okur.
    expect(imageHtml).not.toContain(`${INTEL_GROUP_ATTR}="image,hybrid"`);
    expect(imageHtml).not.toContain(`${INTEL_GROUP_ATTR}="image,legacy"`);
  });

  it("LEGACY3DMAG raporu YALNIZ legacy modülüne ait (Votex'te varsayılan rapor kalır)", () => {
    expect(legacyHtml).toContain(`${INTEL_GROUP_ATTR}="legacy"`);
    expect(legacyHtml).not.toContain(INTEL_DEFAULT_ATTR);
    const withoutLegacy = visibleIntelGroups(
      [{ id: "intel-image", modules: "image", isDefault: true }],
      "legacy"
    );
    // Votex'te eski bir LEGACY3DMAG vakası açıldığında modül `image`dir ve
    // varsayılan rapor okunur; boş grup varsayılanı DÜŞÜRMEZ (eski davranış).
    expect(withoutLegacy).toEqual(["intel-image"]);
    const withLegacy = [
      { id: "intel-image", modules: "image", isDefault: true },
      { id: "intel-legacy", modules: "legacy", isDefault: false },
    ];
    expect(visibleIntelGroups(withLegacy, "legacy")).toEqual(["intel-legacy"]);
    expect(visibleIntelGroups(withLegacy, "image")).toEqual(["intel-image"]);
  });

  it("LEGACY3DMAG host'ları sağ panelde ve TEK kez (sol panelde kopyası yok)", () => {
    const needles = [
      'id="legacy-intel-summary"',
      'id="legacy-intel-trace"',
      'id="legacy-intel-objects"',
      'id="legacy-intel-object-count"',
      'id="legacy-intel-ratios"',
      'id="legacy-intel-structures"',
      'id="legacy-intel-structure-count"',
      'id="legacy-intel-notes"',
    ];
    for (const needle of needles) {
      expect(legacyHtml, needle).toContain(needle);
      expect(leftHtml, needle).not.toContain(needle);
      expect(INDEX_HTML.split(needle).length - 1, needle).toBe(1);
    }
  });

  it("HİBRİT obje listesi ve özeti sağ panelde, sol panelde kopyası yok", () => {
    expect(hybridHtml).toContain('id="unified-objects"');
    expect(hybridHtml).toContain('id="unified-stats"');
    expect(imageHtml).not.toContain('id="unified-objects"');
    expect(leftHtml).not.toContain('id="unified-objects"');
    expect(leftHtml).not.toContain('id="unified-stats"');
    // Tek host: liste iki yerde yaşamaz.
    const occurrences = (needle) => INDEX_HTML.split(needle).length - 1;
    expect(occurrences('id="unified-objects"')).toBe(1);
    expect(occurrences('id="unified-stats"')).toBe(1);
  });

  it("sahne katmanları (ipucu listesi + düğmeleri) AYNI yerde, sağ panelde", () => {
    const needles = [
      'id="unified-hints-toggle"',
      'id="unified-depth-layers-toggle"',
      'id="unified-hints-note"',
      'id="unified-depth-layers-note"',
      'id="unified-hints-list"',
    ];
    for (const needle of needles) {
      expect(hybridHtml, needle).toContain(needle);
      expect(leftHtml, needle).not.toContain(needle);
      expect(INDEX_HTML.split(needle).length - 1, needle).toBe(1);
    }
    // Aynı yer: liste ve katman düğmeleri tek "Sahne katmanları" bloğunda
    // durur (biri sağ panelde, öteki sol panelde bölünmez).
    const block = hybridHtml.slice(hybridHtml.indexOf("🎯 Sahne katmanları"));
    for (const needle of needles) expect(block, needle).toContain(needle);
  });

  it("obje host'u analiz öncesi gizli DEĞİL (bekleyen ipucu görünür kalır)", () => {
    const hostStart = hybridHtml.indexOf('id="unified-objects"');
    const host = hybridHtml.slice(hostStart - 120, hostStart + 400);
    expect(host).not.toContain("display:none");
    expect(hybridHtml).toContain("HİBRİT analizi başlatılınca");
  });

  it("ray sağ panel gruplarını uygular (kural tek yerde)", () => {
    expect(RAIL_SRC).toContain("applyIntelGroups");
    expect(RAIL_SRC).toContain('"../app/intelPanels.js"');
  });
});
