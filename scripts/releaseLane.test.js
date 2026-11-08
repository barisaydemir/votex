import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { resolveArtifactLane } from "./release.mjs";

const RELEASE_SRC = readFileSync(fileURLToPath(new URL("./release.mjs", import.meta.url)), "utf-8");

describe("resolveArtifactLane — setup hattı ↔ kanal hattı", () => {
  it("varsayılan (npm run release): iki ürünün setup'ı üretilir, kapılar açık", () => {
    expect(resolveArtifactLane()).toEqual({
      buildSetup: true,
      onlyProduct: "",
      votexBuild: true,
      artemisBuild: true,
      binaryBuild: true,
      setupHashGate: true,
      installerSmoke: true,
      innoSteps: true,
    });
  });

  it("--no-setup (npm run ship): setup YOK, ikili ve kanal var", () => {
    const lane = resolveArtifactLane({ noSetup: true });
    expect(lane.buildSetup).toBe(false);
    expect(lane.binaryBuild).toBe(true);
    // Bayat staging'e bakan kapılar kanal hattında KAPALI olmalı: açık kalsaydı
    // eski staging hash'i yüzünden yanlış "paket bayat" hatası verirdi.
    expect(lane.setupHashGate).toBe(false);
    expect(lane.installerSmoke).toBe(false);
    expect(lane.innoSteps).toBe(false);
  });

  it("--skip-build tek başına setup hattını kapatmaz, yalnız derlemeyi atlar", () => {
    const lane = resolveArtifactLane({ skipBuild: true });
    expect(lane.buildSetup).toBe(true);
    expect(lane.binaryBuild).toBe(false);
    expect(lane.setupHashGate).toBe(false);
    expect(lane.installerSmoke).toBe(false);
  });

  it("--no-setup + --skip-build: hiçbir üretim yok (yalnız yayın/doğrulama)", () => {
    const lane = resolveArtifactLane({ noSetup: true, skipBuild: true });
    expect(lane).toEqual({
      buildSetup: false,
      onlyProduct: "",
      votexBuild: false,
      artemisBuild: false,
      binaryBuild: false,
      setupHashGate: false,
      installerSmoke: false,
      innoSteps: false,
    });
  });

  it("--only votex: Artemis derlemesi/paketi/duman testi HİÇ başlamaz", () => {
    const lane = resolveArtifactLane({ only: "votex" });
    expect(lane.onlyProduct).toBe("votex");
    expect(lane.votexBuild).toBe(true);
    expect(lane.artemisBuild).toBe(false);
    // Kapılar setup hattında açık kalır; duman testi yalnız Votex paketini kurar.
    expect(lane.installerSmoke).toBe(true);
  });

  it("--only artemis: Votex tarafı üretilmez", () => {
    const lane = resolveArtifactLane({ only: "artemis" });
    expect(lane.onlyProduct).toBe("artemis");
    expect(lane.votexBuild).toBe(false);
    expect(lane.artemisBuild).toBe(true);
  });

  it("--only both: iki ürün (varsayılan davranış), bilinmeyen değer ürün seçmez", () => {
    expect(resolveArtifactLane({ only: "both" }).onlyProduct).toBe("");
    expect(resolveArtifactLane({ only: "votex" }).onlyProduct).toBe("votex");
  });

  it("CHANGELOG'ın setup notu HAT KARARINDAN yazılır (--no-setup'ta satır yok)", () => {
    // 0.4.483'te ölçüldü: bölüm `!skipBuild && !dryRun` yazdığı için setup
    // ÜRETİLMEYEN kanal hattında "Windows setup üretildi" satırı düşüyordu.
    expect(RELEASE_SRC).toContain("setupBuilt: lane.buildSetup");
    expect(RELEASE_SRC).not.toContain("setupBuilt: !skipBuild");
  });

  it("setup kapıları YALNIZ setup hattında ve derleme varken açılır", () => {
    for (const noSetup of [false, true]) {
      for (const skipBuild of [false, true]) {
        const lane = resolveArtifactLane({ noSetup, skipBuild });
        const expected = !noSetup && !skipBuild;
        expect(lane.setupHashGate).toBe(expected);
        expect(lane.installerSmoke).toBe(expected);
        expect(lane.innoSteps).toBe(expected);
      }
    }
  });

  it("ürün kapıları adımlara BAĞLI: Artemis derlemesi/paketi kendi bayrağını okur", () => {
    // İkinci koşul yazmak yerine tek karar noktası: adımlar `lane` alanlarını okur.
    expect(RELEASE_SRC).toContain("if (!skipBuild && lane.artemisBuild) {");
    expect(RELEASE_SRC).toContain("lane.innoSteps && lane.votexBuild");
    expect(RELEASE_SRC).toContain("lane.setupHashGate && lane.artemisBuild");
    // Duman testi seçilen ürünü kurar: iki paketi birlikte kurmaya çalışmaz.
    expect(RELEASE_SRC).toContain("--only ${lane.onlyProduct}");
  });
});
