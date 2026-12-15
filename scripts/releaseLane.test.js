import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { resolveArtifactLane } from "./release.mjs";

const RELEASE_SRC = readFileSync(fileURLToPath(new URL("./release.mjs", import.meta.url)), "utf-8");

describe("resolveArtifactLane — setup hattı ↔ kanal hattı", () => {
  it("varsayılan (npm run release): setup üretilir, kapılar açık", () => {
    expect(resolveArtifactLane()).toEqual({
      buildSetup: true,
      onlyProduct: "",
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
      binaryBuild: false,
      setupHashGate: false,
      installerSmoke: false,
      innoSteps: false,
    });
  });

  it("--only votex ürün seçimini taşır (setup hattını değiştirmez)", () => {
    const lane = resolveArtifactLane({ only: "votex" });
    expect(lane.onlyProduct).toBe("votex");
    expect(lane.buildSetup).toBe(true);
    expect(lane.installerSmoke).toBe(true);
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

  it("Artemis setup hattı KODDAN ÇIKARILDI: derleme/paket/hash/arşiv adımı yok", () => {
    // 0.4.512: Artemis setup'ı artık üretilmiyor; ölü yol bırakmak "üretiliyor
    // gibi" görünen bir hat doğurur. Geçmiş paketleri ölçen araçlar (scan/
    // verify/verdicts) ayrıdır ve kalır.
    expect(RELEASE_SRC).not.toContain("build:installer:artemis");
    expect(RELEASE_SRC).not.toContain("build_single_setup.py --artemis");
    expect(RELEASE_SRC).not.toContain("VotexArtemis.iss");
    expect(RELEASE_SRC).not.toContain("lane.artemisBuild");
    // --only artemis artık açıkça reddedilir (sessizce boş hat üretmez).
    expect(RELEASE_SRC).toContain("--only artemis: Artemis setup hattı kaldırıldı");
  });

  it("yayın akışı arşiv temizliğini OTOMATİK koşmaz (karantinayı yeniden doğurmaz)", () => {
    expect(RELEASE_SRC).not.toContain("Arşiv temizliği (kırık Artemis paketlerini çek");
  });

  it("kanal yayını MOTORU taşır: derleme adımı + --vpe/--vpe-version", () => {
    // 0.4.796: kanalda VotexProb.exe yoktu, manifest `files.vpe` diyordu ve
    // yayın adımı `--vpe` almıyordu → sahada sürümsüz `200 OK` yazan eski motor
    // kaldı, HUD çipi toleransa bağlı kaldı. İkisi birlikte kilitlenir.
    expect(RELEASE_SRC).toContain("cargo build --release --manifest-path votex-prob/Cargo.toml");
    expect(RELEASE_SRC).toContain("--vpe ${VPE_REL} --vpe-version ${engineVersion}");
    expect(RELEASE_SRC).toContain("VPE motoru yok (");
    expect(RELEASE_SRC).toContain('"target/release/votex-elic.exe", VPE_REL');
  });
});

describe("release.mjs — sıkı hook kapısı SIRA kilidi (yayın/sürüm yazımından önce)", () => {
  it("kapı, ilk sürüm dosyası yazımından ÖNCE koşar", () => {
    const gate = RELEASE_SRC.indexOf("if (!runHookGate({ dryRun })) process.exit(1);");
    const firstVersionWrite = RELEASE_SRC.indexOf('edit("package.json"');
    expect(gate).toBeGreaterThan(-1);
    expect(firstVersionWrite).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(firstVersionWrite);
  });

  it("kapı, --publish-only yayınından ÖNCE koşar", () => {
    const gate = RELEASE_SRC.indexOf("if (!runHookGate({})) process.exit(1);");
    const publish = RELEASE_SRC.indexOf("publishChannelStep({ plan, version: pkgNow.version })");
    expect(gate).toBeGreaterThan(-1);
    expect(publish).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(publish);
  });

  it("--skip-tests yalnız vitest bloğunu atlar; zorunlu kapı blok DIŞINDA", () => {
    const skipStart = RELEASE_SRC.indexOf("if (!skipTests) {");
    const skipEnd = RELEASE_SRC.indexOf("// 3b.", skipStart);
    expect(skipStart).toBeGreaterThan(-1);
    expect(skipEnd).toBeGreaterThan(skipStart);
    expect(RELEASE_SRC.slice(skipStart, skipEnd)).not.toContain("runHookGate");
  });

  it("kapıyı atlayan bir bayrak YOK", () => {
    expect(RELEASE_SRC).not.toContain("skip-hook");
    expect(RELEASE_SRC).not.toContain("skipHookGate");
  });
});
