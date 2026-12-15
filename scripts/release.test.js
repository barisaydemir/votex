import { describe, it, expect, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  bumpVersion,
  syncCargoToml,
  syncTauriConf,
  syncIss,
  syncArtemisTauriConf,
  syncPackagerPy,
  changelogSection,
  resolveHashGateAction,
  assertReleaseNotes,
  unescapeShellQuoting,
  verifyChannelRelease,
  channelReadinessPreview,
  publishChannelPlan,
  channelTargets,
  channelKey,
  publishReason,
  previousVersionFromChangelog,
  changelogVersionHeadings,
  duplicateChangelogVersions,
  changelogVersionConflict,
  screenProbeArgs,
  CHANNEL_SOURCE_LABELS,
  PLACEHOLDER_TITLE,
  PLACEHOLDER_NOTE,
  HOOK_GATE_COMMAND,
  hookGatePlan,
  runHookGate,
  baselinePinPlan,
  publishedExePath,
  runBaselinePinStep,
} from "./release.mjs";

describe("release.mjs — sürüm senkronizasyonu", () => {
  it("patch/minor/major artırımı ve doğrudan sürüm", () => {
    expect(bumpVersion("0.4.118", "patch")).toBe("0.4.119");
    expect(bumpVersion("0.4.118", "minor")).toBe("0.5.0");
    expect(bumpVersion("0.4.118", "major")).toBe("1.0.0");
    expect(bumpVersion("0.4.118", "0.5.0")).toBe("0.5.0");
    expect(bumpVersion("0.4.118")).toBe("0.4.119");
  });

  it("Cargo.toml'da yalnız [package] sürümünü değiştirir", () => {
    const toml =
      '[package]\nname = "votex"\nversion = "0.4.118"\nedition = "2021"\n\n[dependencies]\nserde = { version = "1.0", features = ["derive"] }\n';
    const out = syncCargoToml(toml, "0.4.119");
    expect(out).toContain('name = "votex"\nversion = "0.4.119"');
    expect(out).toContain('serde = { version = "1.0"');
  });

  it("tauri.conf.json sürüm + pencere başlığını günceller", () => {
    const conf =
      '{\n  "$schema": "../gen/schemas/desktop-schema.json",\n  "version": "0.4.118",\n  "app": {\n    "windows": [\n      {\n        "title": "Votex 0.4.118 — Magnetic Anomaly Analysis"\n      }\n    ]\n  }\n}\n';
    const out = syncTauriConf(conf, "0.4.119");
    expect(out).toContain('"version": "0.4.119"');
    expect(out).toContain('"title": "Votex 0.4.119 — Magnetic Anomaly Analysis"');
  });

  it("ISS sürüm + çıktı adını günceller", () => {
    const iss =
      "#define MyAppName \"DFT Suite\"\n#define MyAppVersion \"0.4.118\"\n\n[Setup]\nOutputBaseFilename=DFT_Suite_Setup_0.4.118\n";
    const out = syncIss(iss, "0.4.119");
    expect(out).toContain('#define MyAppVersion "0.4.119"');
    expect(out).toContain("OutputBaseFilename=DFT_Suite_Setup_0.4.119");
  });

  it("build_single_setup.py PACKAGE_VERSION günceller", () => {
    const py = 'PACKAGE_VERSION = "0.4.118"\nPACKAGE_NAME = "DFT_Suite"\n';
    expect(syncPackagerPy(py, "0.4.119")).toContain('PACKAGE_VERSION = "0.4.119"');
  });

  it("CHANGELOG bölümü üretir (notlar + setup satırı)", () => {
    const section = changelogSection({
      version: "0.4.119",
      dateText: "24 Eylül 2026",
      title: "Release otomasyonu",
      bullets: ["İlk not", "İkinci not"],
      setupBuilt: true,
    });
    expect(section).toContain("## 0.4.119 — 24 Eylül 2026");
    expect(section).toContain("### Release otomasyonu");
    expect(section).toContain("- İlk not");
    expect(section).toContain("- VOTEX 0.4.119 Windows setup üretildi.");
  });

  it("NOTSUZ bölüm üretilmez — yer tutucu nota yazılmaz", () => {
    const args = { version: "0.4.119", dateText: "24 Eylül 2026", title: "Bakım", setupBuilt: true };
    expect(() => changelogSection({ ...args, bullets: [] })).toThrow(/notsuz üretilemez/);
    expect(() => changelogSection({ ...args, bullets: ["   "] })).toThrow(/notsuz üretilemez/);
    expect(() => changelogSection({ ...args })).toThrow(/notsuz üretilemez/);
  });

  it("setup üretilmediyse setup satırı eklenmez", () => {
    const section = changelogSection({
      version: "0.4.119",
      dateText: "24 Eylül 2026",
      title: "Bakım",
      bullets: ["Gerçek not"],
      setupBuilt: false,
    });
    expect(section).toContain("- Gerçek not");
    expect(section).not.toContain("setup üretildi");
  });

  it("tauri.artemis.conf.json sürüm + pencere başlığını günceller (VotexArtemis profili)", () => {
    const conf = [
      "{",
      '  "productName": "VotexArtemis",',
      '  "version": "0.4.118",',
      '  "identifier": "tech.digitalfuture.votexartemis",',
      '  "app": {',
      '    "windows": [',
      "      {",
      '        "title": "Votex Artemis 0.4.118 — Legacy3DMAG",',
      '        "width": 1100',
      "      }",
      "    ]",
      "  }",
      "}",
      "",
    ].join("\n");
    const out = syncArtemisTauriConf(conf, "0.4.119");
    expect(out).toContain('"version": "0.4.119"');
    expect(out).toContain('"title": "Votex Artemis 0.4.119 — Legacy3DMAG"');
    // Diğer alanlar bozulmaz
    expect(out).toContain('"productName": "VotexArtemis"');
    expect(out).toContain('"identifier": "tech.digitalfuture.votexartemis"');
    expect(out).toContain('"width": 1100');
    expect(out.split("\n").length).toBe(conf.split("\n").length);
  });
});

describe("release.mjs — ön kapı: başlık + GERÇEK not zorunlu", () => {
  it("başlık ve notları trim'leyip geçirir", () => {
    expect(
      assertReleaseNotes({ title: "  Kare birleştirmesi  ", notes: ["  İlk not ", "İkinci"] })
    ).toEqual({ title: "Kare birleştirmesi", notes: ["İlk not", "İkinci"] });
  });

  it("kabuk kaçış artığı ('\\'' ) nota yazılmaz", () => {
    // Operatör tırnak geçirmek için '\'' yazar; argv'ya dizi olduğu gibi gelir.
    const escaped = "Ölçüm sondası '\\''Analiz Et'\\'' yedeğini yazar";
    expect(unescapeShellQuoting(escaped)).toBe('Ölçüm sondası \'Analiz Et\' yedeğini yazar');
    expect(unescapeShellQuoting(`a'"'"'b`)).toBe("a'b");
    const { title, notes } = assertReleaseNotes({ title: escaped, notes: [escaped] });
    expect(title).not.toContain("\\");
    expect(notes[0]).not.toContain("\\");
    expect(notes[0]).toBe("Ölçüm sondası 'Analiz Et' yedeğini yazar");
  });

  it("başlık yoksa release başlamaz", () => {
    expect(() => assertReleaseNotes({ notes: ["Not"] })).toThrow(/sürüm başlığı verilmedi/);
    expect(() => assertReleaseNotes({ title: "   ", notes: ["Not"] })).toThrow(
      /sürüm başlığı verilmedi/
    );
    expect(() => assertReleaseNotes()).toThrow(/sürüm başlığı verilmedi/);
  });

  it("yer tutucu başlık (eski varsayılan) reddedilir", () => {
    expect(() => assertReleaseNotes({ title: PLACEHOLDER_TITLE, notes: ["Not"] })).toThrow(
      /yer tutucu başlık/
    );
  });

  it("not yoksa release başlamaz", () => {
    expect(() => assertReleaseNotes({ title: "Başlık" })).toThrow(/sürüm notu verilmedi/);
    expect(() => assertReleaseNotes({ title: "Başlık", notes: [] })).toThrow(/sürüm notu verilmedi/);
    expect(() => assertReleaseNotes({ title: "Başlık", notes: "tek not" })).toThrow(
      /sürüm notu verilmedi/
    );
  });

  it("boş not satırını numarasıyla bildirir", () => {
    expect(() => assertReleaseNotes({ title: "Başlık", notes: ["İyi not", "   "] })).toThrow(
      /2\. not boş/
    );
  });

  it("yer tutucu not reddedilir", () => {
    expect(() => assertReleaseNotes({ title: "Başlık", notes: [PLACEHOLDER_NOTE] })).toThrow(
      /yer tutucu/
    );
  });

  it("kapıdan geçen değerlerle CHANGELOG bölümü kurulur", () => {
    const { title, notes } = assertReleaseNotes({
      title: "Kare birleştirmesi",
      notes: ["Ölçüldü: 0.5 ms"],
    });
    const section = changelogSection({
      version: "0.4.305",
      dateText: "17 Ekim 2026",
      title,
      bullets: notes,
      setupBuilt: true,
    });
    expect(section).toContain("### Kare birleştirmesi");
    expect(section).toContain("- Ölçüldü: 0.5 ms");
    expect(section).not.toContain(PLACEHOLDER_NOTE);
  });
});

describe("release.mjs — kanal doğrulaması (yayın) ", () => {
  const H1 = "a".repeat(64);
  const H2 = "b".repeat(64);
  const notes = ["Başlık", "Not 1"];
  const manifest = { version: "0.4.305", notes, files: { votex: "Votex.exe" } };
  const expectOk = () =>
    verifyChannelRelease({
      manifest,
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H1,
      expectedExeHash: H1,
    });

  it("doğrulama hedefleri = var olan HER kanal (depo + kayıtlı kanal)", () => {
    const app = "C:\\votex\\dist\\UpdatePackage";
    const repo = "modules/dft_packager/dist/UpdatePackage";
    expect(
      channelTargets({ configured: app, repoDir: repo, exists: (p) => p === app })
    ).toEqual([{ path: app, source: "app" }]);
    expect(
      channelTargets({ configured: app, repoDir: repo, exists: (p) => p === repo })
    ).toEqual([
      { path: repo, source: "repo" },
      { path: app, source: "app" },
    ]);
    // kayıtlı kanal klasörü yokken de hedeftir (yayın klasörü oluşturur)
    expect(channelTargets({ configured: app, repoDir: repo, exists: () => false })).toEqual([
      { path: app, source: "app" },
    ]);
    expect(channelTargets({})).toEqual([]);
    expect(channelTargets()).toEqual([]);
  });

  it("sürüm + notlar + binary birebir ise sorun yok", () => {
    expect(expectOk()).toEqual([]);
  });

  it("manifest yok ya da bozuksa tek sorunla döner", () => {
    expect(verifyChannelRelease({ expectedVersion: "0.4.305", expectedNotes: notes })).toHaveLength(1);
    expect(verifyChannelRelease({ manifest: null, expectedVersion: "0.4.305" })[0]).toMatch(
      /manifesti okunamadı/
    );
    expect(verifyChannelRelease({ manifest: "metin", expectedVersion: "0.4.305" })[0]).toMatch(
      /manifesti okunamadı/
    );
  });

  it("kanal eski sürümde kalmışsa sürümleri adıyla söyler", () => {
    expect(
      verifyChannelRelease({
        manifest: { ...manifest, version: "0.4.304" },
        expectedVersion: "0.4.305",
        expectedNotes: notes,
        channelExeHash: H1,
        expectedExeHash: H1,
      })
    ).toEqual(['manifest sürümü "0.4.304" ≠ yayın sürümü "0.4.305"']);
  });

  it("notlar boşsa ya da bu sürümün notları değilse yakalar", () => {
    const empty = verifyChannelRelease({
      manifest: { ...manifest, notes: [] },
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H1,
      expectedExeHash: H1,
    });
    expect(empty[0]).toMatch(/sürüm notu yok/);
    const stale = verifyChannelRelease({
      manifest: { ...manifest, notes: ["Eski not"] },
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H1,
      expectedExeHash: H1,
    });
    expect(stale[0]).toMatch(/notları bu sürümün notlarıyla aynı değil \(1 ↔ 2 satır\)/);
  });

  it("not sırası da bağlayıcıdır (aynı satırlar farklı sırada geçmez)", () => {
    const problems = verifyChannelRelease({
      manifest: { ...manifest, notes: ["Not 1", "Başlık"] },
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H1,
      expectedExeHash: H1,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/aynı değil/);
  });

  it("kanaldaki binary eski derlemeyse yakalar (yeni manifest + kalan eski binary)", () => {
    const problems = verifyChannelRelease({
      manifest,
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H2,
      expectedExeHash: H1,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/bu turun derlemesi değil/);
  });

  it("binary kanalda yoksa ya da derleme okunamıyorsa sorun sayar", () => {
    const missing = verifyChannelRelease({
      manifest,
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      expectedExeHash: H1,
    });
    expect(missing[0]).toMatch(/kanalda Votex\.exe yok/);
    const noBuild = verifyChannelRelease({
      manifest,
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H1,
    });
    expect(noBuild[0]).toMatch(/derleme ikilisi yok/);
  });

  it("sorunlar birikir: eski sürüm + boş not + eski binary üçü de bildirilir", () => {
    const problems = verifyChannelRelease({
      manifest: { version: "0.4.304", notes: [] },
      expectedVersion: "0.4.305",
      expectedNotes: notes,
      channelExeHash: H2,
      expectedExeHash: H1,
    });
    expect(problems).toHaveLength(3);
  });
});

describe("release.mjs — derleme öncesi kanal ön uyarısı", () => {
  const notes = ["Kare birleştirmesi", "Ölçüldü: 0.5 ms"];
  const at = (manifest, version = "0.4.305") =>
    channelReadinessPreview({ manifest, version, notes });

  it("kanal eski sürümdeyse DERLEMEDEN ÖNCE söyler (yayın komutuyla)", () => {
    const out = at({ version: "0.4.304", notes });
    expect(out.status).toBe("stale");
    expect(out.lines[0]).toContain('"0.4.304"');
    expect(out.lines[0]).toContain('"0.4.305"');
    expect(out.lines.join(" ")).toContain("6b adımı bu sürümü kanala yazacak");
  });

  it("kanalda manifest yoksa \"yayınlanmadı\" der (sessiz geçmez)", () => {
    const out = at(null);
    expect(out.status).toBe("missing");
    expect(out.lines[0]).toMatch(/manifest yok/);
    expect(out.lines[0]).toContain("0.4.305");
    expect(out.lines.join(" ")).toContain("6b adımı");
  });

  it("sürüm aynı ama notlar bayatsa yakalar (yenileme ister)", () => {
    const out = at({ version: "0.4.305", notes: ["Kare birleştirmesi"] });
    expect(out.status).toBe("stale-notes");
    expect(out.lines[0]).toContain("1 ↔ 2 satır");
    expect(out.lines.join(" ")).toContain("6b adımı kanalı bu turun notlarıyla tazeleyecek");
  });

  it("not sırası da bağlayıcıdır (aynı satırlar farklı sırada geçmez)", () => {
    expect(at({ version: "0.4.305", notes: [...notes].reverse() }).status).toBe("stale-notes");
  });

  it("sürüm + notlar birebir ise yayın gerekmediğini söyler", () => {
    const out = at({ version: "0.4.305", notes });
    expect(out.status).toBe("current");
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]).toContain("6b yine de ikiliyi tazeler");
    expect(out.lines.join(" ")).not.toContain("publish_update");
  });

  it("bozuk girdi uydurma başarı üretmez", () => {
    expect(channelReadinessPreview().status).toBe("missing");
    expect(channelReadinessPreview({ manifest: "metin", version: "0.4.305" }).status).toBe(
      "missing"
    );
    // manifest.version okunamıyorsa "bu sürüm" denmez
    const anon = channelReadinessPreview({ manifest: {}, version: "0.4.305", notes });
    expect(anon.status).toBe("stale");
    expect(anon.lines[0]).toContain("(yok)");
    // notlar dizi değilse boş sayılır → "taşıyor" denmez
    const bad = channelReadinessPreview({
      manifest: { version: "0.4.305", notes: "tek metin" },
      version: "0.4.305",
      notes,
    });
    expect(bad.status).toBe("stale-notes");
  });

  it("ön uyarı 7. adımla ÇELİŞMEZ: uyarı \"tamam\" derse kapı da geçer, tersi de", () => {
    const H = "a".repeat(64);
    const pairs = [
      [{ version: "0.4.305", notes }, "current"],
      [{ version: "0.4.304", notes }, "stale"],
      [{ version: "0.4.305", notes: ["Eski not"] }, "stale-notes"],
      [null, "missing"],
    ];
    for (const [manifest, status] of pairs) {
      expect(at(manifest).status).toBe(status);
      const problems = verifyChannelRelease({
        manifest,
        expectedVersion: "0.4.305",
        expectedNotes: notes,
        channelExeHash: H,
        expectedExeHash: H,
      });
      expect(problems.length === 0).toBe(status === "current");
    }
  });
});

describe("release.mjs — yayın kararı (publishChannelPlan)", () => {
  const repo = "modules/dft_packager/dist/UpdatePackage";
  const app = "C:\\votex\\modules\\dft_packager\\dist\\UpdatePackage";
  const plan = (o = {}) => publishChannelPlan({ repoDir: repo, exists: () => true, ...o });

  it("VAR OLAN her kanala yazılır: depo + uygulamanın kayıtlı kanalı", () => {
    const out = plan({ configured: app });
    expect(out.action).toBe("publish");
    expect(out.targets).toEqual([
      { path: repo, source: "repo" },
      { path: app, source: "app" },
    ]);
    expect(out.reason).toBe(publishReason(out.targets));
    expect(out.reason).toContain(CHANNEL_SOURCE_LABELS.repo);
    expect(out.reason).toContain(CHANNEL_SOURCE_LABELS.app);
  });

  it("kayıtlı kanal yoksa yalnız depo kanalı; depo kanalı yoksa yalnız kayıtlı kanal", () => {
    expect(plan({}).targets).toEqual([{ path: repo, source: "repo" }]);
    const onlyApp = plan({ configured: app, exists: (p) => p !== repo });
    expect(onlyApp.targets).toEqual([{ path: app, source: "app" }]);
  });

  it("kayıtlı kanal klasörü YOKKEN de oraya yazılır (uygulamanın okuduğu yer)", () => {
    const out = publishChannelPlan({
      configured: app,
      repoDir: repo,
      exists: (p) => p === repo,
    });
    expect(out.targets.map((t) => t.source)).toEqual(["repo", "app"]);
  });

  it("aynı klasörün iki yazımı TEK hedef olur (çift yazma/çift doğrulama yok)", () => {
    const out = plan({ configured: `${app}\\`, exists: (p) => p === repo || p === app });
    const sameAsRepo = channelTargets({
      configured: repo.toUpperCase(),
      repoDir: repo,
      exists: () => true,
    });
    expect(out.targets).toHaveLength(2);
    expect(sameAsRepo).toHaveLength(1);
    expect(channelKey("C:\\a\\b\\")).toBe(channelKey("c:\\A\\b"));
  });

  it("--dir verilirse yalnız o kanal yazılır (operatörün açık seçimi)", () => {
    const dir = "D:\\USB\\UpdatePackage";
    const out = plan({ configured: app, explicitDir: dir });
    expect(out.targets).toEqual([{ path: dir, source: "dir" }]);
    expect(out.reason).toBe(CHANNEL_SOURCE_LABELS.dir);
  });

  it("--skip-build yayın hedefi üretmez (main yayınsız bitirmez)", () => {
    const out = plan({ configured: app, skipBuild: true });
    expect(out.action).toBe("skip");
    expect(out.targets).toEqual([]);
    expect(out.reason).toContain("--skip-build");
  });

  it("yayını atlayan bayrak YOK: kaldırılan bayrak planı etkilemez", () => {
    // 0.4.565'te "yayınsız biten release" tam bu bayrakla yaşandı; artık yok.
    const out = plan({ configured: app, skipChannelCheck: true });
    expect(out.action).toBe("publish");
    expect(out.targets).toHaveLength(2);
  });

  it("kanal hiç yoksa yayın yok — sebep söylenir (karar 7. adımda düşer)", () => {
    const out = publishChannelPlan({ exists: () => false });
    expect(out.action).toBe("skip");
    expect(out.reason).toMatch(/kanal yok/);
    expect(publishChannelPlan().action).toBe("skip");
  });

  it("her kaynağın operatöre söylenen adı var (etiket ikinci kez yazılmaz)", () => {
    for (const s of ["app", "repo", "dir"]) expect(CHANNEL_SOURCE_LABELS[s]).toBeTruthy();
  });
});

describe("release.mjs — ekran sınaması için önceki sürüm", () => {
  const changelog = [
    "## 0.4.305 — 18 Ekim 2026",
    "### Yeni",
    "- bir şey",
    "",
    "## 0.4.304 — 17 Ekim 2026",
    "- eski",
    "## 0.4.300 — 10 Ekim 2026",
    "- daha eski",
  ].join("\n");

  it("bu sürümden SONRAKİ (daha eski) başlığı verir — 'Güncelleme hazır' sınaması", () => {
    expect(previousVersionFromChangelog(changelog, "0.4.305")).toBe("0.4.304");
    expect(previousVersionFromChangelog(changelog, "0.4.304")).toBe("0.4.300");
  });

  it("en eski bölümde ya da başlık yoksa boş döner (uydurma sürüm yok)", () => {
    expect(previousVersionFromChangelog(changelog, "0.4.300")).toBe("");
    expect(previousVersionFromChangelog(changelog, "9.9.9")).toBe("");
    expect(previousVersionFromChangelog("", "0.4.305")).toBe("");
    expect(previousVersionFromChangelog(null, "0.4.305")).toBe("");
  });
});

describe("release.mjs — CHANGELOG bölüm kapısı (aynı sürüm iki kez olamaz)", () => {
  const section = (v) => `## ${v} — 24 Ekim 2026\n\n### Başlık\n\n- not\n\n`;

  it("sürüm başlıklarını GERÇEK satır numarasıyla toplar", () => {
    const changelog = [
      "## 0.4.390 — 24 Ekim 2026",
      "### Başlık",
      "- not",
      "## 0.4.389 — 23 Ekim 2026",
    ].join("\n");
    expect(changelogVersionHeadings(changelog)).toEqual([
      { version: "0.4.390", line: 1 },
      { version: "0.4.389", line: 4 },
    ]);
    // Alt başlık ve prose sürüm başlığı SAYILMAZ.
    expect(
      changelogVersionHeadings("# CHANGELOG\n### 0.4.390\n- 0.4.390 iki kez geçmez mi? hayır")
    ).toEqual([]);
    expect(changelogVersionHeadings("## Sürüm notları")).toEqual([]);
    expect(changelogVersionHeadings(null)).toEqual([]);
  });

  it("AYNI sürüm iki kez yazılınca doğrulama DURUR ve satırları söyler (0.4.390 vakası)", () => {
    const changelog = [
      "## 0.4.390 — 24 Ekim 2026",
      "### Elle yazılmış",
      "- not",
      "",
      "## 0.4.390 — 24 Ekim 2026",
      "### Başlık",
      "- not",
    ].join("\n");
    expect(duplicateChangelogVersions(changelog)).toEqual([
      { version: "0.4.390", lines: [1, 5] },
    ]);
    const conflict = changelogVersionConflict({ changelog, version: "0.4.390" });
    expect(conflict.ok).toBe(false);
    expect(conflict.message).toContain("0.4.390 başlığı 2 kez var (satır 1, 5)");
    expect(conflict.message).toMatch(/İLK bölümden okunur/);
    expect(conflict.message).toMatch(/kopyayı silin ve yeniden koşun/);
    expect(conflict.lines).toEqual([1, 5]);
  });

  it("hedef sürüm elle yazılmışsa release BAŞLAMAZ (eklenince çakışırdı)", () => {
    const changelog = section("0.4.390") + section("0.4.389");
    const conflict = changelogVersionConflict({
      changelog,
      version: "0.4.390",
      addingSection: true,
    });
    expect(conflict.ok).toBe(false);
    expect(conflict.message).toMatch(/0\.4\.390 bölümü zaten yazılmış \(satır 1\)/);
    expect(conflict.message).toMatch(/iki kez olur/);
    expect(conflict.message).toMatch(/--title \/ -m/);
    expect(conflict.lines).toEqual([1]);
    // Yayın/doğrulama yolunda bölümün BİR kez olması normaldir.
    expect(changelogVersionConflict({ changelog, version: "0.4.390" }).ok).toBe(true);
    // Bir sonraki sürümü eklemek de serbest.
    expect(changelogVersionConflict({ changelog, version: "0.4.391", addingSection: true }).ok).toBe(
      true
    );
  });

  it("temiz CHANGELOG geçer; sıra ve prose önemsiz", () => {
    const changelog = [
      "# CHANGELOG",
      "",
      section("0.4.390"),
      section("0.4.389"),
      section("0.4.300"),
    ].join("");
    const conflict = changelogVersionConflict({ changelog, version: "0.4.391", addingSection: true });
    expect(conflict).toEqual({ ok: true, message: "", lines: [], warnings: [] });
    expect(changelogVersionConflict({}).ok).toBe(true);
    expect(changelogVersionConflict({ changelog: null }).ok).toBe(true);
  });

  it("ESKİ sürümün yinelenmesi yayını durdurmaz ama satırıyla bildirilir (depodaki 0.4.190/0.4.189/0.4.0)", () => {
    const changelog = [section("0.4.390"), section("0.4.190"), section("0.4.190")].join("");
    const conflict = changelogVersionConflict({
      changelog,
      version: "0.4.391",
      addingSection: true,
    });
    expect(conflict.ok).toBe(true);
    expect(conflict.warnings).toHaveLength(1);
    expect(conflict.warnings[0]).toContain('"0.4.190" başlığı 2 kez var (satır 7, 13)');
    expect(conflict.warnings[0]).toMatch(/etkilemez/);
    // Aynı dosyada HEDEF sürüm yinelenirse yine durur (kapsam daraldı, kapı değil).
    expect(
      changelogVersionConflict({ changelog, version: "0.4.190", addingSection: false }).ok
    ).toBe(false);
  });

  it("hedef sürüm iki kez varsa satırların hepsi mesajda", () => {
    const changelog = [
      section("0.4.390"),
      section("0.4.389"),
      section("0.4.390"),
      section("0.4.389"),
    ].join("");
    const conflict = changelogVersionConflict({ changelog, version: "0.4.390" });
    expect(conflict.ok).toBe(false);
    expect(conflict.message).toContain("0.4.390 başlığı 2 kez var (satır 1, 13)");
    expect(conflict.lines).toEqual([1, 13]);
    // Kapsam dışındaki (0.4.389) yineleme uyarı olarak kalır.
    expect(conflict.warnings.join(" ")).toContain('"0.4.389"');
  });

  it("CRLF dosyada satır numarası kaymaz", () => {
    const changelog = ["## 0.4.390 — 24 Ekim 2026", "- not", "## 0.4.390 — 24 Ekim 2026"].join(
      "\r\n"
    );
    expect(duplicateChangelogVersions(changelog)).toEqual([{ version: "0.4.390", lines: [1, 3] }]);
  });
});

describe("release.mjs — ekran sınaması argümanları (screenProbeArgs)", () => {
  it("bu derleme 'Güncel', önceki sürüm 'Güncelleme hazır' bekler", () => {
    expect(
      screenProbeArgs({ dir: "D:\\k", current: "0.4.305", expectVersion: "0.4.305", expect: "current" })
    ).toEqual([
      "--dir",
      "D:\\k",
      "--current",
      "0.4.305",
      "--expect-version",
      "0.4.305",
      "--expect",
      "current",
    ]);
    expect(
      screenProbeArgs({ dir: "D:\\k", current: "0.4.304", expectVersion: "0.4.305", expect: "ready" })
    ).toEqual([
      "--dir",
      "D:\\k",
      "--current",
      "0.4.304",
      "--expect-version",
      "0.4.305",
      "--expect",
      "ready",
    ]);
  });

  it("`--installed` yalnız istendiğinde eklenir (depo kanalı kurulu uygulamanın kanalı değildir)", () => {
    const base = { dir: "D:\\k", current: "0.4.305", expectVersion: "0.4.305", expect: "current" };
    expect(screenProbeArgs(base)).not.toContain("--installed");
    expect(screenProbeArgs({ ...base, installed: false })).not.toContain("--installed");
    expect(screenProbeArgs({ ...base, installed: true })).toContain("--installed");
    expect(screenProbeArgs({ ...base, installed: true }).at(-1)).toBe("--installed");
  });

  it("eksik alan boş metin olur — 'undefined' argümanı üretmez", () => {
    expect(screenProbeArgs({})).toEqual([
      "--dir",
      "",
      "--current",
      "",
      "--expect-version",
      "",
      "--expect",
      "",
    ]);
  });
});

describe("release.mjs — hash gate tazeleme kararı (resolveHashGateAction)", () => {
  const H1 = "a".repeat(64);
  const H2 = "b".repeat(64);

  it("hash'ler birebir → ok (hiçbir şey yapılmaz)", () => {
    expect(
      resolveHashGateAction({ exeHash: H1, stagedHash: H1, skipBuild: false, nsisSetupExists: true })
    ).toBe("ok");
    expect(
      resolveHashGateAction({ exeHash: H1, stagedHash: H1, skipBuild: true, nsisSetupExists: false })
    ).toBe("ok");
  });

  it("staging bayat + NSIS setup mevcut + build açık → refresh (çift bump yok)", () => {
    // Çift bump zincirinin kırıldığı yer: gate durmak yerine tazeliyor.
    expect(
      resolveHashGateAction({ exeHash: H1, stagedHash: H2, skipBuild: false, nsisSetupExists: true })
    ).toBe("refresh");
  });

  it("--skip-build modunda uyuşmazlık otomatik tazelenmez → fail", () => {
    expect(
      resolveHashGateAction({ exeHash: H1, stagedHash: H2, skipBuild: true, nsisSetupExists: true })
    ).toBe("fail");
    expect(
      resolveHashGateAction({ exeHash: H1, stagedHash: H2, skipBuild: true, nsisSetupExists: false })
    ).toBe("fail");
  });

  it("build açık ama NSIS setup yoksa → fail (tazelenecek paket yok)", () => {
    expect(
      resolveHashGateAction({ exeHash: H1, stagedHash: H2, skipBuild: false, nsisSetupExists: false })
    ).toBe("fail");
  });
});

describe("release.mjs — ZORUNLU sıkı hook kapısı (sürüm yazımından/yayından önce)", () => {
  it("gerçek release ve --publish-only kapıyı koşar; komut tek dizede", () => {
    expect(HOOK_GATE_COMMAND).toBe("npm run test:hooks:strict");
    expect(hookGatePlan()).toEqual({
      run: true,
      command: HOOK_GATE_COMMAND,
      label: "Sıkı hook kapısı (H=50, ZORUNLU)",
    });
    expect(hookGatePlan({ dryRun: false, channelCheckOnly: false }).run).toBe(true);
  });

  it("--dry-run ve --channel-check-only dışında istisna yok: skipTests kapıyı atlamaz", () => {
    // --skip-tests yalnız vitest adımını atlar; zorunlu kapı seçenek almaz.
    expect(hookGatePlan({ dryRun: true }).run).toBe(false);
    expect(hookGatePlan({ channelCheckOnly: true }).run).toBe(false);
    let calls = 0;
    const ok = runHookGate({ skipTests: true, runFn: () => { calls += 1; } });
    expect(ok).toBe(true);
    expect(calls).toBe(1);
  });

  it("kapı YEŞİLSE devam eder (true)", () => {
    const seen = [];
    const ok = runHookGate({ runFn: (label, cmd) => { seen.push([label, cmd]); } });
    expect(ok).toBe(true);
    expect(seen).toEqual([["Sıkı hook kapısı (H=50, ZORUNLU)", HOOK_GATE_COMMAND]]);
  });

  it("kapı KIRMIZIYSA false döner — çağıran exit 1 yapar, sonraki adım koşmaz", () => {
    const ok = runHookGate({
      runFn: () => { throw new Error("Command failed: npm run test:hooks:strict"); },
    });
    expect(ok).toBe(false);
  });

  it("atlanan koşumda komut HİÇ çalışmaz (dry-run)", () => {
    let calls = 0;
    expect(runHookGate({ dryRun: true, runFn: () => { calls += 1; } })).toBe(true);
    expect(calls).toBe(0);
  });
});

describe("release.mjs — adım 8: kalıcı taban (otomatik pin)", () => {
  it("yalnız doğrulanmış yayında pin yapılır", () => {
    expect(baselinePinPlan({ verified: true, published: 2, failed: 0 }).pin).toBe(true);
  });

  it("dry-run, channel-check-only, kısmi yayın ve doğrulanmamış koşum pin yapmaz", () => {
    expect(baselinePinPlan({ verified: true, published: 1, dryRun: true }).pin).toBe(false);
    expect(baselinePinPlan({ verified: true, published: 1, channelCheckOnly: true }).pin).toBe(false);
    expect(baselinePinPlan({ verified: true, published: 1, failed: 1 }).pin).toBe(false);
    expect(baselinePinPlan({ verified: false, published: 1 }).pin).toBe(false);
    expect(baselinePinPlan({ verified: true, published: 0 }).pin).toBe(false);
  });

  it("publishedExePath: ilk var olan kanalın Votex.exe'sini seçer", () => {
    const base = mkdtempSync(path.join(tmpdir(), "vxpin-"));
    try {
      const a = path.join(base, "a");
      const b = path.join(base, "b");
      mkdirSync(a);
      mkdirSync(b);
      writeFileSync(path.join(b, "Votex.exe"), Buffer.from("x"));
      expect(publishedExePath([{ path: a }, { path: b }])).toBe(path.join(b, "Votex.exe"));
      expect(publishedExePath([{ path: a }])).toBe("");
      expect(publishedExePath([])).toBe("");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("runBaselinePinStep: pin başarısız/doğrulanamazsa false döner (release düşer)", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(runBaselinePinStep({ version: "0.4.900", exe: "" })).toBe(false);
      expect(runBaselinePinStep({
        version: "0.4.900",
        exe: "x.exe",
        pinFn: () => ({ ok: false, problems: ["dosya sürümü 0.4.899 ≠ 0.4.900"] }),
      })).toBe(false);
      expect(runBaselinePinStep({
        version: "0.4.900",
        exe: "x.exe",
        pinFn: () => { throw new Error("disk dolu"); },
      })).toBe(false);
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
  });

  it("runBaselinePinStep: pin doğrulanırsa true döner ve taban yolunu basar", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const ok = runBaselinePinStep({
        version: "0.4.900",
        exe: "kanal/Votex.exe",
        pinFn: () => ({
          ok: true,
          dir: "KURULUM_PAKETLERI/BASELINE/0.4.900",
          meta: { sha256: "a".repeat(64), bytes: 123, fileVersion: "0.4.900" },
        }),
      });
      expect(ok).toBe(true);
      expect(log.mock.calls.flat().join("\n")).toMatch(/BASELINE\/0\.4\.900/);
    } finally {
      log.mockRestore();
    }
  });
});
