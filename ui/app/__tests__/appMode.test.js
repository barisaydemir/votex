import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  APP_MODE,
  APP_MODE_ARTEMIS,
  APP_MODE_ELIC,
  appLabelFor,
  defaultModuleFor,
  isArtemisMode,
  isModuleAllowed,
  lazyModuleNames,
  MODULE_NAMES,
  MODULE_OWNER_SHARED,
  MODULE_REGISTRY,
  moduleEntry,
  moduleFoldGroups,
  moduleOwner,
  modulesForMode,
  modulesOwnedBy,
  normalizeMode,
  SHARED_CORE,
} from "../appMode.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const INDEX_HTML = readFileSync(resolve(ROOT, "index.html"), "utf8");
const RAIL_SRC = readFileSync(resolve(ROOT, "ui/modules/rail.js"), "utf8");
const PACKAGER_SRC = readFileSync(
  resolve(ROOT, "modules/dft_packager/build_single_setup.py"),
  "utf8"
);

/** index.html'de tanımlı id'ler. */
function htmlIds() {
  return new Set([...INDEX_HTML.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
}

/** build_single_setup.py içindeki `NAME = { ... }` sözlüğünü döndürür. */
function pyDict(name) {
  const start = PACKAGER_SRC.indexOf(`${name} = {`);
  if (start < 0) throw new Error(`${name} build_single_setup.py'de yok`);
  const open = PACKAGER_SRC.indexOf("{", start);
  const close = PACKAGER_SRC.indexOf("\n}", open);
  if (close < 0) throw new Error(`${name} kapanmadı`);
  return PACKAGER_SRC.slice(open, close + 2);
}

/** `APP_MODE_ELIC: ("a", "b")` gibi mod satırını dizgeye çevirir. */
function pyModeTuple(dictSrc, modeConst) {
  const m = dictSrc.match(new RegExp(`${modeConst}:\\s*\\(([^)]*)\\)`));
  if (!m) return null;
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

const sorted = (list) => [...list].sort();

describe("modül sahiplik kaydı — tek kaynak", () => {
  it("her modülün geçerli bir sahibi ve ray etiketi var", () => {
    expect(MODULE_NAMES.length).toBeGreaterThan(0);
    for (const name of MODULE_NAMES) {
      const mod = MODULE_REGISTRY[name];
      expect(mod, name).toBeTruthy();
      expect(
        [APP_MODE_ELIC, APP_MODE_ARTEMIS, MODULE_OWNER_SHARED],
        `${name} sahibi`
      ).toContain(mod.owner);
      expect(String(mod.label).length, `${name} etiketi`).toBeGreaterThan(0);
      expect(String(mod.note).length, `${name} notu`).toBeGreaterThan(0);
      expect(Array.isArray(mod.fold), `${name} fold`).toBe(true);
    }
  });

  it("modül listeleri kayıttan türer (paralel liste yok)", () => {
    expect(modulesForMode(APP_MODE_ELIC)).toEqual([
      "image",
      "csv",
      "hybrid",
      "live",
      "radar",
      "recording",
      "tools",
      "sys",
    ]);
    expect(modulesForMode(APP_MODE_ARTEMIS)).toEqual(["live", "legacy", "tools", "sys"]);
    for (const mode of [APP_MODE_ELIC, APP_MODE_ARTEMIS]) {
      expect(modulesForMode(mode)).toEqual(
        MODULE_NAMES.filter((name) => isModuleAllowed(name, mode))
      );
    }
  });

  it("moda özel modüller yalnız tek programda görünür, ortak modüller ikisinde", () => {
    // CANLI 3D paylaşılan modüldür (0.4.456): Artemis operatörü bağlı cihazı
    // canlı 3B'de görür — sahip değişti, hat değişmedi.
    expect(modulesOwnedBy(MODULE_OWNER_SHARED)).toEqual(["live", "tools", "sys"]);
    // 3D RADAR ayrı bakış açısıdır (ölçülen derinlik haritası) ve yalnız VOTEX'te.
    expect(modulesOwnedBy(APP_MODE_ELIC)).toEqual(["image", "csv", "hybrid", "radar", "recording"]);
    expect(modulesOwnedBy(APP_MODE_ARTEMIS)).toEqual(["legacy"]);
    for (const name of modulesOwnedBy(APP_MODE_ELIC)) {
      expect(isModuleAllowed(name, APP_MODE_ARTEMIS), name).toBe(false);
    }
    for (const name of modulesOwnedBy(APP_MODE_ARTEMIS)) {
      expect(isModuleAllowed(name, APP_MODE_ELIC), name).toBe(false);
    }
    for (const name of modulesOwnedBy(MODULE_OWNER_SHARED)) {
      expect(isModuleAllowed(name, APP_MODE_ELIC), name).toBe(true);
      expect(isModuleAllowed(name, APP_MODE_ARTEMIS), name).toBe(true);
    }
  });

  it("kayıtlı olmayan modül hiçbir modda izinli değil", () => {
    expect(moduleOwner("yeni-modul")).toBe(null);
    expect(isModuleAllowed("yeni-modul", APP_MODE_ELIC)).toBe(false);
    expect(isModuleAllowed("yeni-modul", APP_MODE_ARTEMIS)).toBe(false);
    expect(normalizeMode("bilinmeyen")).toBe(APP_MODE_ELIC);
  });

  it("açılış modülü her modda izinli bir modüldür", () => {
    for (const mode of [APP_MODE_ELIC, APP_MODE_ARTEMIS]) {
      expect(isModuleAllowed(defaultModuleFor(mode), mode), mode).toBe(true);
    }
  });

  it("üst içerik kimlikleri modüller arasında paylaşılmaz", () => {
    const seen = new Map();
    for (const [name, folds] of Object.entries(moduleFoldGroups())) {
      for (const fold of folds) {
        expect(seen.has(fold), `${fold} hem ${seen.get(fold)} hem ${name}`).toBe(false);
        seen.set(fold, name);
      }
    }
    expect(moduleFoldGroups().legacy).toEqual(["legacy-fold"]);
    // Tablet bağlantısı HTML'de var; SİSTEM listesinden düşerse kat gizlenir.
    expect(moduleFoldGroups().sys).toContain("tablet-fold");
    // NET (Konum · internet) SİSTEM katı: listede yoksa rail katı gizler —
    // gerçek arayüzde ölçüldü (0.4.745).
    expect(moduleFoldGroups().sys).toContain("netkonum-fold");
    expect(moduleFoldGroups().bilinmeyen).toBeUndefined();
  });

  it("modül giriş dosyaları diskte var", () => {
    for (const name of MODULE_NAMES) {
      const entry = moduleEntry(name);
      if (!entry) continue;
      expect(existsSync(resolve(ROOT, entry)), `${name} → ${entry}`).toBe(true);
    }
  });

  it("lazy modüllerin statik importu kayıttaki dosyayı gösterir", () => {
    const lazies = lazyModuleNames();
    expect(sorted(lazies)).toEqual(["csv", "hybrid", "live", "recording"]);
    const specifiers = new Set(
      [...RAIL_SRC.matchAll(/import\(\s*"([^"]+)"\s*\)/g)].map((m) =>
        resolve(ROOT, "ui/modules", m[1])
      )
    );
    for (const name of lazies) {
      const entry = moduleEntry(name);
      expect(entry, `${name} lazy ama entry yok`).toBeTruthy();
      expect(
        specifiers.has(resolve(ROOT, entry)),
        `${name}: rail.js statik importu ${entry} dosyasını göstermiyor`
      ).toBe(true);
    }
  });

  it("ortak çekirdek dosyaları iki programda yaşar ve diskte var", () => {
    // VOTEX arşivden eski LEGACY3DMAG vakasını açabildiği için bu dosyalar
    // çekirdektir; moda bölünürse Votex özellik kaybeder.
    expect(SHARED_CORE.legacy.length).toBeGreaterThan(0);
    for (const rel of SHARED_CORE.legacy) {
      expect(existsSync(resolve(ROOT, rel)), rel).toBe(true);
    }
    expect(SHARED_CORE.legacy).toContain("ui/ui/archive.js");
    expect(SHARED_CORE.legacy).toContain("ui/viewer/legacyDikModel.js");
    // Modülün kendi girişi çekirdek listesinde değil (giriş moda özel kalır).
    expect(SHARED_CORE.legacy).not.toContain(moduleEntry("legacy"));
  });
});

describe("paketleme aynası — build_single_setup.py appMode.js ile kilitli", () => {
  it("ray modül listeleri iki tarafta birebir aynı", () => {
    const block = pyDict("RAIL_MODULES_BY_MODE");
    expect(pyModeTuple(block, "APP_MODE_ELIC")).toEqual(modulesForMode(APP_MODE_ELIC));
    expect(pyModeTuple(block, "APP_MODE_ARTEMIS")).toEqual(
      modulesForMode(APP_MODE_ARTEMIS)
    );
  });

  it("zorunlu arayüz çapaları gerçek index.html'de tanımlı", () => {
    const ids = htmlIds();
    const markup = pyDict("MODE_REQUIRED_MARKUP");
    for (const modeConst of ["APP_MODE_ELIC", "APP_MODE_ARTEMIS"]) {
      const anchors = pyModeTuple(markup, modeConst);
      expect(anchors, modeConst).toBeTruthy();
      expect(anchors).toContain("votex-ray");
      expect(anchors).toContain("panel-fold-zone");
      for (const anchor of anchors) {
        expect(ids.has(anchor), `${modeConst}: #${anchor} index.html'de yok`).toBe(true);
      }
    }
    // Ray'ın çalışma anında kurduğu üst sekmeler zorunlu çapa olamaz.
    expect(pyModeTuple(markup, "APP_MODE_ARTEMIS")).toContain("legacy-dik-box");
    expect(pyModeTuple(markup, "APP_MODE_ELIC")).toContain("csv-fold");
    expect(pyModeTuple(markup, "APP_MODE_ELIC")).toContain("unified-fold");
    expect(pyModeTuple(markup, "APP_MODE_ARTEMIS")).not.toContain("legacy-fold");
  });

  it("zorunlu dosya listesi kayıttan türetilebilir (modül + ortak çekirdek)", () => {
    const entries = pyDict("MODE_REQUIRED_ENTRIES");
    // PAYLAŞILAN modüllerin giriş dosyası İKİ modda da zorunludur (CANLI 3D
    // 0.4.456'da paylaşıldı): yalnız moda özel listeyi türetmek onu kaçırırdı.
    const sharedEntries = modulesOwnedBy(MODULE_OWNER_SHARED)
      .map((name) => moduleEntry(name))
      .filter(Boolean);
    const elicExpected = [
      ...modulesOwnedBy(APP_MODE_ELIC).map((name) => moduleEntry(name)).filter(Boolean),
      ...sharedEntries,
    ];
    expect(sorted(pyModeTuple(entries, "APP_MODE_ELIC"))).toEqual(sorted(elicExpected));

    const artemisExpected = [
      moduleEntry("legacy"),
      ...sharedEntries,
      ...SHARED_CORE.legacy,
    ];
    expect(sorted(pyModeTuple(entries, "APP_MODE_ARTEMIS"))).toEqual(
      sorted(artemisExpected)
    );

    for (const rel of [
      ...pyModeTuple(entries, "APP_MODE_ELIC"),
      ...pyModeTuple(entries, "APP_MODE_ARTEMIS"),
    ]) {
      expect(existsSync(resolve(ROOT, rel)), rel).toBe(true);
    }
  });
});
