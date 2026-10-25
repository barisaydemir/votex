import { beforeAll, describe, expect, it } from "vitest";
import { initI18n, setLocale } from "./index.js";
import { metalCueTitle, metalMorphology, isValuableMetal, isStrongMetalAnomaly } from "./labels.js";
import { readFileSync } from "node:fs";

beforeAll(async () => { await initI18n(); });

describe("renamed metal labels (2026-10 ürün kararı)", () => {
  it.each([
    ["compact", "Demir veya Bakır"], ["diffuse", "Demir ve Oksitlenme"], ["core_halo", "Değerli metal"],
  ])("labels %s from explicit evidence", (shape, label) => {
    const metal = { cueKind: "metal", evidence: { reasons: [`morphology:${shape}`] } };
    expect(metalMorphology(metal)).toBe(shape);
    expect(metalCueTitle(metal)).toContain(label);
    expect(metalCueTitle(metal)).not.toContain("tür doğrulanmadı");
  });

  it("has no 'type unverified' wording left in the TR/EN metal phrases", () => {
    expect(metalCueTitle({ cueKind: "metal" })).not.toContain("doğrulanmadı");
    expect(metalCueTitle({ cueKind: "oxidation", evidence: { reasons: ["morphology:diffuse"] } })).toContain("Demir ve Oksitlenme");
  });

  it.each(["au_ag_fe", "iron", "Au/Ag", "gold"])("does not trust archived guess %s", (guess) => {
    const metal = { metalGuess: guess, cue_kind: "metal", field_strength: 0.8 };
    expect(isValuableMetal(metal)).toBe(false);
    expect(metalMorphology(metal)).toBe("");
    expect(metalCueTitle(metal)).toBe("Metal anomalisi");
    expect(isStrongMetalAnomaly(metal)).toBe(true);
  });

  it("does not focus a weak anomaly because of a legacy guess", () => {
    expect(isStrongMetalAnomaly({ metalGuess: "au_ag_fe", cueKind: "metal", fieldStrength: 0.3 })).toBe(false);
  });

  it("standalone red anomaly claims no host (0.4.369)", () => {
    // Host'u düşen tünel yüzünden bağımsız kalan metal: sınıf korunur, host iddiası YOK.
    const metal = {
      cueKind: "metal",
      insideChamber: false,
      hostKind: "",
      evidence: { reasons: ["morphology:core_halo"] },
      geometry: { label: "Değerli metal · bağımsız (host yok)" },
    };
    const title = metalCueTitle(metal);
    expect(title).toContain("Değerli metal");
    expect(title).not.toMatch(/içinde|içi|in tunnel|in room/);
  });

  it("retains host and translates new shape labels", async () => {
    await setLocale("en", { persist: false, silent: true });
    const label = metalCueTitle({ evidence: { reasons: ["morphology:core_halo"] }, hostKind: "tunnel" });
    expect(label).toContain("Valuable metal");
    expect(label).toContain("in tunnel");
    expect(label).not.toContain("type unverified");
    await setLocale("tr", { persist: false, silent: true });
  });

  it("exports neutral reports without legacy guess labels", () => {
    const source = readFileSync(new URL("../ui/reportExport.js", import.meta.url), "utf8");
    expect(source).not.toMatch(/Değerli Metal|au_ag_fe|isValuable/);
    expect(source).toContain("metalCueTitle(m)");
    expect(source).toContain("çevresel yayılım oksitlenme kanıtı değildir");
  });
});
