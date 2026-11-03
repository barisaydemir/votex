import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CSV_SURFACE_BADGES,
  CSV_SURFACE_CSV,
  CSV_SURFACE_FRAME,
  CSV_SURFACE_LABELS,
  CSV_SURFACE_SKIP,
  applyCsvSurfaceBadges,
  csvSurfaceBadge,
  csvSurfaceSkipReason,
} from "../csvSurfaceBadges.js";

/**
 * csvSurfaceBadges.test.js — "hangi çubuk hangi yüzeyi yeniler" rozeti.
 *
 * Operatör şikâyeti (CSV'de ayar oynattım, HİBRİT değişti) iki ayrı yüzeyin
 * karışmasından doğuyordu; ölçüm `reports/csv-kalibrasyon.md`de (0.4.368).
 * Bu test üç şeyi kilitler:
 *
 *   1. KAPSAM: `index.html`teki her `csv-*` kimliği ya rozetlidir ya da
 *      GEREKÇELİ istisnadır — yeni çubuk sessizce eşlemesiz kalamaz.
 *   2. SÖZLEŞME: hibriti etkileyen tek kontrol yedeği (`csv-pool-size`) ve
 *      birim kapısı (`csv-unit`) "CSV + HİBRİT çerçeve" der; yalnız CSV
 *      katmanını yenileyenler "yalnız CSV" der. Metin tek kaynaktan gelir.
 *   3. BASIM: rozet yalnız eşlenmiş kontrolün ardına bir kez eklenir
 *      (idempotent) ve panel bu kapıyı kendi kuralıyla kopyalamaz.
 */

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");
const htmlSrc = read("index.html");
const panelSrc = read("ui", "ui", "csvPanel.js");

/** index.html'teki tüm `id="csv-…"` kimlikleri (tekrarsız). */
function htmlCsvIds() {
  const ids = new Set();
  for (const m of htmlSrc.matchAll(/id="(csv-[a-z0-9-]+)"/g)) ids.add(m[1]);
  return [...ids];
}

/** Basit taklit belge: yalnız rozet basımının kullandığı yüzey. */
function fakeDoc(ids) {
  const nodes = new Map();
  for (const id of ids) {
    const el = {
      id,
      parentNode: null,
      insertAdjacentElement(_pos, span) {
        span.parentNode = el.parentNode;
        nodes.set(id, { el, after: span });
      },
    };
    el.parentNode = { id };
    nodes.set(id, { el, after: null });
  }
  const doc = {
    getElementById: (id) => nodes.get(id)?.el ?? null,
    querySelector: (sel) => {
      const m = /^\[data-csv-surface="(.+)"\]$/.exec(sel);
      if (!m) return null;
      return nodes.get(m[1])?.after ?? null;
    },
    createElement: () => ({ dataset: {}, className: "", title: "", textContent: "" }),
  };
  return { doc, nodes };
}

describe("csvSurfaceBadges — kontrol → yüzey eşlemesi", () => {
  it("eşlenmiş her kimlik index.html'te GERÇEKTEN var", () => {
    const ids = new Set(htmlCsvIds());
    const missing = Object.keys(CSV_SURFACE_BADGES).filter((id) => !ids.has(id));
    expect(missing).toEqual([]);
  });

  it("index.html'teki her csv-* kimliği rozetli ya da GEREKÇELİ istisna", () => {
    const uncovered = htmlCsvIds().filter(
      (id) => !CSV_SURFACE_BADGES[id] && !csvSurfaceSkipReason(id)
    );
    expect(uncovered).toEqual([]);
  });

  it("istisnaların hepsi gerekçe taşır, boş gerekçe yok", () => {
    const empty = Object.entries(CSV_SURFACE_SKIP)
      .filter(([, reason]) => !String(reason || "").trim())
      .map(([id]) => id);
    expect(empty).toEqual([]);
  });

  it("hayalet kayıt yok: eşlemedeki ve istisnadaki her kimlik HTML'de var", () => {
    const ids = new Set(htmlCsvIds());
    const ghosts = [...Object.keys(CSV_SURFACE_BADGES), ...Object.keys(CSV_SURFACE_SKIP)]
      .filter((id) => !ids.has(id));
    expect(ghosts).toEqual([]);
  });

  it("hibrit çerçeveye giren tek yedek havuz boyutu ve birim kapısıdır", () => {
    expect(CSV_SURFACE_BADGES["csv-pool-size"].surface).toBe(CSV_SURFACE_FRAME);
    expect(CSV_SURFACE_BADGES["csv-unit"].surface).toBe(CSV_SURFACE_FRAME);
    // Ölçüm: bu çubuklar hibrit obje bulmayı etkilemez (reports/csv-kalibrasyon.md).
    for (const id of [
      "csv-threshold",
      "csv-min-strength",
      "csv-sigma",
      "csv-slice-count",
      "csv-grid-res",
      "csv-fit",
      "csv-point-size",
      "csv-underground-filter",
      "csv-depth-slice",
    ]) {
      expect(CSV_SURFACE_BADGES[id].surface, id).toBe(CSV_SURFACE_CSV);
    }
  });

  it("rozet metni ve açıklaması tek kaynaktan gelir, boş bırakılamaz", () => {
    for (const [id, entry] of Object.entries(CSV_SURFACE_BADGES)) {
      const badge = csvSurfaceBadge(id);
      expect(badge.text, id).toBe(CSV_SURFACE_LABELS[entry.surface]);
      expect(badge.title.trim().length, id).toBeGreaterThan(10);
      expect(Object.keys(CSV_SURFACE_LABELS)).toContain(entry.surface);
    }
    expect(csvSurfaceBadge("csv-bilinmeyen")).toBeNull();
  });
});

describe("csvSurfaceBadges — basım ve panel bağlantısı", () => {
  it("her eşlenmiş kontrolün ardına bir rozet ekler, ikinci turda çoğaltmaz", () => {
    const ids = Object.keys(CSV_SURFACE_BADGES);
    const { doc, nodes } = fakeDoc(ids);
    const added = applyCsvSurfaceBadges(doc);
    expect(added.sort()).toEqual([...ids].sort());
    for (const id of ids) {
      const span = nodes.get(id).after;
      expect(span.className).toBe("csv-surface-badge");
      expect(span.dataset.csvSurface).toBe(id);
      expect(span.dataset.surface).toBe(CSV_SURFACE_BADGES[id].surface);
      expect(span.textContent).toBe(CSV_SURFACE_LABELS[CSV_SURFACE_BADGES[id].surface]);
    }
    expect(applyCsvSurfaceBadges(doc)).toEqual([]);
  });

  it("panelde olmayan kontrol sessizce atlanır (sahte rozet yok)", () => {
    const { doc } = fakeDoc(["csv-threshold"]);
    expect(applyCsvSurfaceBadges(doc)).toEqual(["csv-threshold"]);
  });

  it("panel rozeti bağlar, ikinci bir eşleme/metin yazmaz", () => {
    expect(panelSrc).toContain('from "./csvSurfaceBadges.js"');
    const start = panelSrc.indexOf("export function bindCsvPanel");
    expect(start).toBeGreaterThan(-1);
    const body = panelSrc.slice(start, start + 4000);
    expect(body).toContain("applyCsvSurfaceBadges()");
    // Sözcükler tek kaynaktan: panel kendi rozet metnini yazmaz.
    expect(panelSrc).not.toContain("yalnız CSV");
    expect(panelSrc).not.toContain("CSV + HİBRİT çerçeve");
    expect(panelSrc).not.toContain("csv-surface-badge");
  });
});
