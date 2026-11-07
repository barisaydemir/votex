/**
 * releaseNotesGate.test.js — sürüm notu kapısının YAYIN HATTINA bağlanması.
 *
 * Ölçülen iddialar:
 *  - `release.mjs` yayından SONRA `verifyNotesStep` çağırır ve düşerse exit 1 verir
 *    (yayın "tamam" basmaz).
 *  - Karar `scripts/versionNotesCheck.mjs`ten gelir (release kendi not kuralını yazmaz).
 *  - Kanal manifesti/OKU.txt ayrışmışsa ya da kanal beklenen sürümü taşımıyorsa kapı DÜŞER.
 *  - `--skip-notes-check` bayrağı vardır ve yalnız bu kapıyı atlar.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { channelReadme } from "./publish_update.mjs";
import { verifyNotesStep } from "./release.mjs";

const RELEASE_SRC = fs.readFileSync(fileURLToPath(new URL("./release.mjs", import.meta.url)), "utf-8");

const CHANGELOG = `## 0.4.508 — 7 Kasım 2026

### Canli akis sinamasi

- Ilk not
- Ikinci not

## 0.4.507 — 7 Kasım 2026

### Eski surum

- Eski not
`;
const NOTES = ["Canli akis sinamasi", "Ilk not", "Ikinci not"];

const channel = (over = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-gate-"));
  const opts = { version: "0.4.508", notes: NOTES, dateText: "7 Kasım 2026", okuNotes: NOTES, ...over };
  fs.writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({ version: opts.version, releasedAt: "2026-11-07", notes: opts.notes }, null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dir, "OKU.txt"),
    channelReadme({ version: opts.version, notes: opts.okuNotes, dateText: opts.dateText }),
    "utf8",
  );
  return dir;
};

const run = (targets) =>
  verifyNotesStep({ version: "0.4.508", targets, changelog: CHANGELOG });

describe("verifyNotesStep — kanalı yayın sonrası sınar", () => {
  it("notlar ve OKU.txt tutarlıysa geçer", () => {
    const dir = channel();
    expect(run([{ path: dir, source: "repo" }])).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("OKU.txt kaymışsa düşer (ekran notu ile klasör metni ayrışmış)", () => {
    const dir = channel({ okuNotes: ["Eski not"] });
    expect(run([{ path: dir, source: "repo" }])).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("yer tutucu not taşıyan manifest düşer", () => {
    const dir = channel({ notes: ["tablet2", "tablet2"] });
    expect(run([{ path: dir, source: "repo" }])).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("kanal beklenen sürümü taşımıyorsa düşer (bayat kanal 'tutarlı' sayılmaz)", () => {
    const dir = channel({ version: "0.4.507", notes: ["Eski surum", "Eski not"], dateText: "7 Kasım 2026" });
    expect(run([{ path: dir, source: "repo" }])).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("iki kanal farklı not taşıyorsa düşer", () => {
    const a = channel();
    const b = channel({ notes: ["Canli akis sinamasi", "Baska not"] });
    expect(
      run([
        { path: a, source: "repo" },
        { path: b, source: "config" },
      ]),
    ).toBe(false);
    fs.rmSync(a, { recursive: true, force: true });
    fs.rmSync(b, { recursive: true, force: true });
  });

  it("yayınlanan kanal yoksa kapı hüküm vermez (yayın atlandığında release düşmez)", () => {
    expect(verifyNotesStep({ version: "0.4.508", targets: [], changelog: CHANGELOG })).toBe(true);
  });

  it("--skip-notes-check kapıyı atlar", () => {
    const dir = channel({ okuNotes: ["Eski not"] });
    expect(verifyNotesStep({ version: "0.4.508", targets: [{ path: dir, source: "repo" }], skipCheck: true })).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("release.mjs bağlantısı", () => {
  it("yayından sonra kapı çağrılır ve düşerse release durur", () => {
    expect(RELEASE_SRC).toContain(
      "if (!verifyNotesStep({ version, targets: publishOutcome.published, skipCheck: skipNotesCheck })) {",
    );
    // --publish-only yolu da aynı kapıyı koşar (tekrar yayın sonrası doğrulama).
    expect(RELEASE_SRC).toContain(
      "if (!verifyNotesStep({ version: pkgNow.version, targets: outcome.published, skipCheck: skipNotesCheck })) {",
    );
  });

  it("karar versionNotesCheck.mjs'ten okunur (release kendi not kuralını yazmaz)", () => {
    expect(RELEASE_SRC).toContain('from "./versionNotesCheck.mjs"');
    expect(RELEASE_SRC).toContain("checkVersionNotes({");
    // Kapı Kendi başına not/OKU biçimi kurmamalı: metin üretimi publish_update'ın.
    expect(RELEASE_SRC).not.toContain("channelReadme(");
  });

  it("--skip-notes-check bayrağı tanımlı ve yalnız bu kapıyı atlar", () => {
    expect(RELEASE_SRC).toContain('else if (a === "--skip-notes-check") skipNotesCheck = true;');
    expect(RELEASE_SRC).toContain("let skipNotesCheck = false;");
  });
});
