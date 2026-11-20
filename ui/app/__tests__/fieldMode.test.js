/**
 * fieldMode.test.js — SAHA KATMANI (K1+K2) sözleşmesi.
 *
 * Kilitlenen kararlar:
 *  - Karar `(pointer: coarse)`; medya yoksa/okunamazsa
 *    KAPALI (bilinmeyen ortamda masaüstü düzeni bozulmaz).
 *  - `?saha=1` / `?saha=0` yalnız ölçüm/test için zorlar.
 *  - CSS'in TAMAMI `body[data-saha="1"]` ile kapsanır (tek istisna: çipin
 *    varsayılan `display:none`'ı) → masaüstünde tek kural bile uygulanmaz.
 *  - Saha/tablet katmanında ray YALNIZ CANLI 3D + 3D RADAR'a iner.
 */

import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

import {
  FIELD_ACTION_BAR_ID,
  FIELD_CHIP_ID,
  FIELD_HIDDEN_MODULES,
  FIELD_MEDIA,
  FIELD_MODULE,
  FIELD_MODULES,
  applyFieldMode,
  fieldModeActive,
} from "../fieldMode.js";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../../main.js", import.meta.url), "utf8");
const source = readFileSync(new URL("../fieldMode.js", import.meta.url), "utf8");

const BLOCK_START = "/* ═══ SAHA KATMANI (K1+K2)";
const sahaBlock = (() => {
  // Blok, yorumun BAŞINDAN kesilir; yoksa kapanış `*/` seçici sanılır.
  const start = css.indexOf(BLOCK_START);
  if (start < 0) return "";
  const end = css.indexOf("Touch / Tablet İyileştirmeleri", start);
  return css.slice(start, end < 0 ? undefined : end);
})();

describe("fieldModeActive — karar", () => {
  it("medya eşleşince açık, eşleşmeyince kapalı", () => {
    expect(fieldModeActive({ search: "", matchMedia: () => ({ matches: true }) })).toBe(true);
    expect(fieldModeActive({ search: "", matchMedia: () => ({ matches: false }) })).toBe(false);
  });

  it("medya yoksa/okunamıyorsa KAPALI (masaüstü bozulmaz)", () => {
    expect(fieldModeActive({ search: "", matchMedia: null })).toBe(false);
    expect(
      fieldModeActive({
        search: "",
        matchMedia: () => {
          throw new Error("medya yok");
        },
      }),
    ).toBe(false);
    expect(fieldModeActive({ search: "", matchMedia: () => ({}) })).toBe(false);
  });

  it("?saha=1 açar, ?saha=0 medya eşleşse de kapatır", () => {
    expect(fieldModeActive({ search: "?saha=1", matchMedia: () => ({ matches: false }) })).toBe(true);
    expect(fieldModeActive({ search: "?saha=0", matchMedia: () => ({ matches: true }) })).toBe(false);
    expect(fieldModeActive({ search: "?x=1&saha=1" })).toBe(true);
  });

  it("?tablet=1 Windows 10 tablette işaretçi 'fine' olsa da açar", () => {
    expect(fieldModeActive({ search: "?tablet=1", matchMedia: () => ({ matches: false }) })).toBe(true);
    expect(fieldModeActive({ search: "?tablet=0", matchMedia: () => ({ matches: true }) })).toBe(false);
  });

  it("ölçüt tek kaynak: yalnız coarse işaretçi (tablet genişliği sınırlamaz)", () => {
    expect(FIELD_MEDIA).toBe("(pointer: coarse)");
    expect(source).toContain(`export const FIELD_MEDIA = "${FIELD_MEDIA}";`);
    expect(FIELD_MODULE).toBe("live");
    expect(FIELD_MODULES).toEqual(["live", "radar"]);
  });
});

describe("applyFieldMode — gövde işareti", () => {
  const fakeRoot = () => ({ body: { dataset: {} } });

  it("açıkken data-saha=1 yazar", () => {
    const root = fakeRoot();
    expect(applyFieldMode({ root, search: "?saha=1" })).toBe(true);
    expect(root.body.dataset.saha).toBe("1");
  });

  it("saha eylem çubuğunu yalnız saha modunda açar", () => {
    const bar = { hidden: true };
    const root = {
      ...fakeRoot(),
      getElementById: (id) => (id === FIELD_ACTION_BAR_ID ? bar : null),
    };
    expect(applyFieldMode({ root, search: "?saha=1" })).toBe(true);
    expect(bar.hidden).toBe(false);
    expect(applyFieldMode({ root, search: "?saha=0" })).toBe(false);
    expect(bar.hidden).toBe(true);
  });

  it("kapalıyken işareti SİLER (önceki oturumdan kalmaz)", () => {
    const root = fakeRoot();
    root.body.dataset.saha = "1";
    expect(applyFieldMode({ root, search: "?saha=0" })).toBe(false);
    expect("saha" in root.body.dataset).toBe(false);
  });
});

describe("CSS kapsamı — masaüstüne sızmaz", () => {
  it("blok var ve her seçici body[data-saha=1] ile başlar", () => {
    expect(sahaBlock).not.toBe("");
    // Yorumlar seçici sayılmaz: blok başlığı yorumun İÇİNDE başlıyor.
    const rules = sahaBlock.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...rules.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) =>
      m[2].trim().replace(/\s+/g, " "),
    );
    expect(selectors.length).toBeGreaterThan(5);
    for (const selector of selectors) {
      const parts = selector.split(",").map((s) => s.trim());
      for (const part of parts) {
        // Saha yüzeylerinin varsayılan gizliliği: çip, kart ipucu ve K4
        // kerteriz şeridi. Bunlar `display:none` olarak doğar, saha
        // işaretinde açılır — masaüstünde hiç görünmez.
        const defaultValue =
          part === "#saha-chip" ||
          part === "#saha-cards-hint" ||
          part === "#saha-bearing";
        const scoped = part.startsWith('body[data-saha="1"]') || defaultValue;
        expect(scoped, `kapsamsız seçici: ${part}`).toBe(true);
      }
    }
  });

  it("3B ilk ekran: sahne önce ve en az %62 yükseklik", () => {
    expect(sahaBlock).toContain('body[data-saha="1"] #panel-stage');
    expect(sahaBlock).toMatch(/body\[data-saha="1"\] #panel-stage \{[^}]*order: -1;/);
    expect(sahaBlock).toMatch(/body\[data-saha="1"\] #panel-stage \{[^}]*min-height: 62dvh;/);
  });

  it("ray masaüstü modüllerini gizler; CANLI 3D ve 3D RADAR gizlenmez", () => {
    for (const module of FIELD_HIDDEN_MODULES) {
      expect(sahaBlock, `gizlenmeyen modül: ${module}`).toContain(
        `body[data-saha="1"] .vr-btn[data-mod="${module}"]`,
      );
    }
    expect(sahaBlock).not.toContain('.vr-btn[data-mod="live"]');
    expect(sahaBlock).not.toContain('.vr-btn[data-mod="radar"]');
  });

  it("masaüstü katlanma sınıfı tablette sahneyi sıkıştırmaz, panelleri gizlemez", () => {
    // Ölçülen kusur: `.layout.stage-ops-collapsed` `#panel-intel`i 2. kolona
    // koyuyor ve `#panel-ops`u gizliyordu; tek kolonlu tablette sahne 26 px'e
    // düşüyordu. Saha kuralları iki paneli de 1. kolona almalı ve açmalı.
    expect(sahaBlock).toContain(
      'body[data-saha="1"] .layout.stage-ops-collapsed #panel-intel',
    );
    expect(sahaBlock).toContain(
      'body[data-saha="1"] .layout.stage-ops-collapsed #panel-ops',
    );
  });
});

describe("bağlantı — çip ve açılış modülü", () => {
  it("çip html'de var, varsayılan olarak gizli", () => {
    expect(FIELD_CHIP_ID).toBe("saha-chip");
    expect(html).toContain(`id="${FIELD_CHIP_ID}"`);
    expect(html).toContain("TABLET · CANLI 3D / 3D RADAR");
    expect(css).toMatch(/#saha-chip,\s*#saha-cards-hint \{ display: none; \}/);
  });

  it("main.js kararı uygular ve ray indikten SONRA CANLI 3D'ye çeker", () => {
    expect(main).toContain('from "./app/fieldMode.js"');
    expect(main).toContain("const sahaMode = applyFieldMode();");
    // Ray, saha kipinde YALNIZ CANLI 3D ile açılır: kayıtlı sekme (ör. CSV)
    // açılırsa o modülün zinciri de inerdi — hafiflik ölçümü bunu yakaladı.
    expect(main).toContain("bindModuleRail(sahaMode ? { start: FIELD_MODULE, only: FIELD_MODULES } : {}).then(() => {");
    expect(main).toContain("if (sahaMode) setModule(FIELD_MODULE);");
    expect(main).toContain("const sahaMode = applyFieldMode();");
  });
});
