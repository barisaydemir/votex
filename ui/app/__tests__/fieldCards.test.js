/**
 * fieldCards.test.js — K3 SAHA TESPİT ŞERİDİ sözleşmesi.
 *
 * Kilitlenen kararlar:
 *  - Şerit YENİ bir liste değildir: `#live-structure-list` saha modunda alt
 *    şeride taşınır/kartlaşır; index.html'de TEK liste kimliği vardır.
 *  - Dokunma mevcut seçim yolundan geçer (`activateRowAt` → `applySelection`):
 *    panelde ikinci bir `applySelection([row.index]…)` çağrısı yoktur.
 *  - Saha modunda kart tekrar dokunuşu odağı DÜŞÜRMEZ (`fieldCardTapMode`),
 *    masaüstü kuralı (tekrar tık = odağı bırak) AYNEN kalır.
 *  - Şerit viewport'a sabittir; panelin `backdrop-filter`ı containing block
 *    yarattığı için saha modunda kapatılır. Kartlar yatay kaydırılır ve
 *    parmakla ıskalanmayacak yüksekliktedir (≥ 3rem).
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  FIELD_STRIP_FOLD_ID,
  FIELD_STRIP_HINT_ID,
  FIELD_STRIP_LIST_ID,
  fieldCardTapMode,
} from "../../live/fieldCards.js";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panel = readFileSync(new URL("../../live/livePanel.js", import.meta.url), "utf8");

/**
 * Seçicinin TÜM kural gövdeleri (yorumlar dışarıda).
 *
 * Aynı seçici birden çok blokta geçebilir (ör. `#panel-intel` K2 yerleşimi +
 * K3 bulanıklık iptali): ilk eşleşmeyi okumak kuralı gözden kaçırıyordu.
 */
function ruleFor(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const bodies = [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"))].map(
    (match) => match[1],
  );
  return bodies.join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("fieldCardTapMode — dokunuş kuralı", () => {
  it("masaüstünde panelin normal kuralı (tekrar tık odağı bırakır)", () => {
    expect(
      fieldCardTapMode({ fieldMode: false, selectedIndices: [3], rowIndex: 3 }),
    ).toBe("default");
  });

  it("sahada tek seçili karta tekrar dokunmak odağı KORUR", () => {
    expect(
      fieldCardTapMode({ fieldMode: true, selectedIndices: [3], rowIndex: 3 }),
    ).toBe("keep");
  });

  it("sahada başka karta dokunmak normal seçime gider", () => {
    expect(
      fieldCardTapMode({ fieldMode: true, selectedIndices: [3], rowIndex: 5 }),
    ).toBe("default");
    expect(
      fieldCardTapMode({ fieldMode: true, selectedIndices: [3, 5], rowIndex: 3 }),
    ).toBe("default");
    expect(fieldCardTapMode({ fieldMode: true, selectedIndices: [], rowIndex: 3 })).toBe(
      "default",
    );
  });

  it("eksik/geçersiz girdide karar verilmez", () => {
    expect(fieldCardTapMode()).toBe("default");
    expect(fieldCardTapMode({ fieldMode: true, selectedIndices: [0], rowIndex: null })).toBe(
      "default",
    );
    expect(
      fieldCardTapMode({ fieldMode: true, selectedIndices: [0], rowIndex: Number.NaN }),
    ).toBe("default");
    expect(
      fieldCardTapMode({ fieldMode: true, selectedIndices: null, rowIndex: 0 }),
    ).toBe("default");
  });
});

describe("şerit — tek liste, tek seçim yolu", () => {
  it("index.html'de liste kimliği TEK (ikinci şerit listesi yok)", () => {
    const matches = html.match(new RegExp(`id="${FIELD_STRIP_LIST_ID}"`, "g")) || [];
    expect(matches).toHaveLength(1);
    expect(html).toContain(`id="${FIELD_STRIP_FOLD_ID}"`);
  });

  it("dokunma ipucu şerit başlığında ve varsayılan GİZLİ", () => {
    const start = html.indexOf(`id="${FIELD_STRIP_FOLD_ID}"`);
    expect(start).toBeGreaterThan(-1);
    const foldHtml = html.slice(start, html.indexOf("</details>", start));
    expect(foldHtml).toContain(`id="${FIELD_STRIP_HINT_ID}"`);
    expect(foldHtml).toContain("dokun");
    expect(css).toMatch(/#saha-chip,\s*#saha-cards-hint \{ display: none; \}/);
    expect(ruleFor('body[data-saha="1"] #saha-cards-hint')).toMatch(/display: inline-flex;/);
  });

  it("panel dokunuşu kendi kuralını yazmaz: karar `fieldCards`ten okunur", () => {
    expect(panel).toContain('from "./fieldCards.js"');
    expect(panel).toContain('from "../app/fieldMode.js"');
    expect(panel).toMatch(/fieldCardTapMode\(\{/);
    expect(panel).toMatch(/fieldMode: fieldModeOn\(\),/);
    // Seçimin TEK yazıcısı: `applySelection` çağrısı düz tık için bir tane.
    const calls = panel.match(/applySelection\(\[row\.index\]/g) || [];
    expect(calls).toHaveLength(1);
  });
});

describe("CSS — şerit görünür alana sabit, kartlar dokunulabilir", () => {
  it("şerit viewport'a sabitlenir (panele değil)", () => {
    const fold = ruleFor('body[data-saha="1"] #live-detections-fold');
    expect(fold).toMatch(/position: fixed;/);
    expect(fold).toMatch(/left: 0;/);
    expect(fold).toMatch(/right: 0;/);
    expect(fold).toMatch(/bottom: calc\(var\(--saha-action-h\)/);
    expect(fold).toMatch(/z-index: 60;/);
  });

  it("kayıt eylem çubuğu sabit ve tespit şeridinin altında", () => {
    expect(html).toContain('id="saha-action-bar"');
    expect(html).toContain('id="saha-record-actions"');
    expect(html).toContain('id="saha-record-status"');
    const bar = ruleFor('body[data-saha="1"] #saha-action-bar:not([hidden])');
    expect(bar).toMatch(/position: fixed;/);
    expect(bar).toMatch(/bottom: 0;/);
    expect(bar).toMatch(/z-index: 80;/);
    expect(ruleFor('body[data-saha="1"]')).toMatch(/--saha-action-h:\s*3\.6rem;/);
    // Düğmeler kopyalanmaz: aynı düğümler saha modunda çubuğa taşınır.
    expect(panel).toContain("mountFieldRecordControls");
    expect(panel).toContain('$("saha-record-actions")');
    expect(panel).toContain("button.parentElement !== bar");
  });

  it("panel bulanıklığı kapanır — `position: fixed` için containing block", () => {
    expect(ruleFor('body[data-saha="1"] #panel-intel')).toMatch(/backdrop-filter: none;/);
  });

  it("kartlar yatay kaydırılır ve parmak boyundadır", () => {
    const list = ruleFor('body[data-saha="1"] #live-structure-list');
    expect(list).toMatch(/flex-direction: row;/);
    expect(list).toMatch(/overflow-x: auto;/);
    expect(list).toMatch(/touch-action: pan-x;/);
    expect(list).toMatch(/scroll-snap-type: x/);
    const card = ruleFor('body[data-saha="1"] #live-structure-list li');
    expect(card).toMatch(/flex: 0 0 auto;/);
    const minHeight = /min-height:\s*([\d.]+)rem/.exec(card)?.[1];
    expect(Number(minHeight)).toBeGreaterThanOrEqual(3);
    const width = /width:\s*([\d.]+)rem/.exec(card)?.[1];
    expect(Number(width)).toBeGreaterThanOrEqual(12);
  });

  it("seçili kart ile boşluk kartı ayrı okunur", () => {
    expect(ruleFor('body[data-saha="1"] #live-structure-list li.active')).toMatch(
      /border-color:\s*rgba\(62, 220, 140/,
    );
    expect(ruleFor('body[data-saha="1"] #live-structure-list li.obj-row-void')).toMatch(
      /inset 3px 0 0/,
    );
  });

  it("satır yokken boş şerit durmaz; başlık dokunmaya kapalı (kazara kapanma yok)", () => {
    expect(css).toContain(
      'body[data-saha="1"] #live-detections-fold:has(#live-structure-list:empty) { display: none; }',
    );
    expect(ruleFor('body[data-saha="1"] #live-detections-fold > summary')).toMatch(
      /pointer-events: none;/,
    );
  });
});
