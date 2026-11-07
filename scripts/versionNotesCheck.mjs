#!/usr/bin/env node
/**
 * versionNotesCheck.mjs — SÜRÜM NOTLARI ÜÇ YERDE AYNI MI?
 *
 * Aynı sürümün notu üç yerde görünür:
 *   1. kanal `manifest.json`  → uygulamanın SİSTEM > Güncelleme ekranı,
 *   2. `CHANGELOG.md`          → sürüm kaydı (kaynak),
 *   3. kanal `OKU.txt`         → klasöre elle bakan operatörün okuduğu metin.
 *
 * Bu üçü ayrı ayrı yazılırsa sessizce ayrışır: 0.4.507'de kanal manifesti
 * "tablet2" yer tutucusunu taşırken CHANGELOG gerçek notu aldı — ekran ile
 * kayıt farklı şey söylüyordu. Kontrol bunu YAYINDAN ÖNCE yakalar.
 *
 * KURAL TEKRARLANMAZ: notlar CHANGELOG'dan `publish_update.manifestNotes` ile
 * türetilir, `OKU.txt` `publish_update.channelReadme` ile üretilir. Bu modül
 * aynı fonksiyonlarla BEKLENEN metni kurar ve dosyadakine BİREBİR karşılaştırır —
 * ikinci bir not/okuyucu biçimi yazmıyor. Yayın hattı (`release.mjs` 6e) ve CLI
 * aynı kararı buradan okur.
 *
 * Kontroller:
 *   C0 kanal dosyaları okunabildi (her kanalda manifest + OKU.txt, CHANGELOG)
 *   C1 kanallar aynı sürümü taşıyor (beklenen sürüm verildiyse o da aranır)
 *   C2 kanallar aynı notları taşıyor
 *   C3 CHANGELOG'da bu sürümün bölümü var
 *   C4 manifest notları = CHANGELOG'dan türetilen notlar (birebir)
 *   C5 her kanalın OKU.txt'i = kanal okuyucusunun ürettiği metin (birebir)
 *   C6 not listesi yer tutucu değil (boş not / aynı notun tekrarı / sürüm numarası)
 *   C7 manifest `releasedAt` = CHANGELOG başlığındaki tarih
 *
 * Yer tutucu kuralı SEÇİLMİŞTİR (ölçüm değil): "aynı not iki kez yazıldı" ve
 * "not yalnız sürüm numarası" durumları ekranda bilgi taşımaz; gerçek not bunu
 * yapmaz. Hiçbir eşik veri istatistiğinden kalibre edilmedi.
 *
 * Kullanım:
 *   node scripts/versionNotesCheck.mjs [--root <depo>] [--json]
 * Çıkış: 0 = kaynaklar tutarlı · 1 = en az bir kontrol düştü
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  channelReadme,
  manifestNotes,
  parseChangelogSection,
  releaseDateIso,
} from "./publish_update.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Depodaki kanal klasörleri — publish_update'ın YAZDIĞI iki yer. */
export const CHANNEL_DIRS = Object.freeze({
  kok: "",
  dist: "modules/dft_packager/dist/UpdatePackage",
});

/** Not karşılaştırması için sadeleştirme (yer tutucu tespiti). */
export function normalizeNote(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Notların kendisi yer tutucu mu? (ekranda bilgi taşımayan liste)
 * @param {string[]} notes
 * @param {string} version
 */
export function placeholderProblems(notes, version) {
  const list = Array.isArray(notes) ? notes : [];
  const problems = [];
  if (!list.length) problems.push("not listesi boş — ekranın not alanı boş görünür");
  const seen = new Map();
  for (const note of list) {
    const key = normalizeNote(note);
    if (!key) {
      problems.push("boş not satırı");
      continue;
    }
    if (key === String(version ?? "").toLowerCase()) problems.push(`not yalnız sürüm numarası (${note})`);
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  for (const [key, count] of seen) {
    if (count > 1) problems.push(`aynı not ${count} kez yazılmış: "${key}"`);
  }
  return problems;
}

const sameList = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

const textDiff = (expected, actual) => {
  const exp = String(expected ?? "").split(/\r?\n/);
  const act = String(actual ?? "").split(/\r?\n/);
  const max = Math.max(exp.length, act.length);
  for (let i = 0; i < max; i += 1) {
    if (exp[i] !== act[i]) {
      return `satır ${i + 1}: beklenen ${JSON.stringify(exp[i] ?? "(yok)")} · dosyada ${JSON.stringify(
        act[i] ?? "(yok)",
      )}`;
    }
  }
  return "metin aynı";
};

/**
 * Tutarlılık kararı — saf; dosya okumaz.
 *
 * @param {{changelog?:string, expectedVersion?:string,
 *   channels?: {label:string, manifest:{version?:string,notes?:string[],releasedAt?:string}|null,
 *     oku?:string}[], readErrors?:string[]}} input
 */
export function checkVersionNotes({
  changelog = "",
  expectedVersion = "",
  channels = [],
  readErrors = [],
} = {}) {
  const checks = [];
  const add = (id, title, ok, detail) => checks.push({ id, title, ok: !!ok, detail });

  const list = Array.isArray(channels) ? channels.filter(Boolean) : [];
  const labels = list.map((c) => c.label || "kanal");
  const versions = list.map((c) => String(c.manifest?.version ?? ""));
  const notesOf = (c) => c.manifest?.notes ?? null;
  const version = String(expectedVersion || versions[0] || "");

  const missing = list.filter((c) => !c.manifest || typeof c.oku !== "string").map((c) => c.label || "kanal");
  add(
    "C0",
    "kanal dosyaları okunabildi",
    !readErrors.length && list.length > 0 && !missing.length,
    readErrors.length
      ? readErrors.join(" · ")
      : !list.length
        ? "hiç kanal verilmedi"
        : missing.length
          ? `eksik: ${missing.join(" · ")}`
          : `${list.length} kanal (manifest + OKU.txt) · CHANGELOG`,
  );

  const allSameVersion = list.length > 0 && versions.every((v) => v === versions[0]);
  const expectedOk = !expectedVersion || (list.length > 0 && versions.every((v) => v === expectedVersion));
  add(
    "C1",
    "kanallar aynı sürümü taşıyor",
    allSameVersion && expectedOk,
    list.map((c, i) => `${c.label || "kanal"} ${versions[i] || "—"}`).join(" · ") +
      (expectedVersion && !expectedOk ? ` (beklenen ${expectedVersion})` : ""),
  );

  const notesSame = list.length > 0 && list.every((c) => sameList(notesOf(c), notesOf(list[0])));
  add(
    "C2",
    "kanallar aynı notları taşıyor",
    notesSame,
    notesSame
      ? `${(notesOf(list[0]) || []).length} not`
      : list.map((c) => `${c.label || "kanal"} ${(notesOf(c) || []).length} not`).join(" · "),
  );

  const section = changelog ? parseChangelogSection(changelog, version) : null;
  const expectedNotes = manifestNotes(section);
  add(
    "C3",
    "CHANGELOG'da bu sürümün bölümü var",
    !!section,
    section ? section.heading : `${version || "(sürüm yok)"} bölümü CHANGELOG.md'de yok`,
  );

  const notesMatch = !!section && sameList(notesOf(list[0]), expectedNotes);
  add(
    "C4",
    "manifest notları CHANGELOG'dan türetilenle birebir",
    notesMatch,
    notesMatch
      ? `${expectedNotes.length} not birebir`
      : `manifest ${(notesOf(list[0]) || []).length} not · CHANGELOG ${expectedNotes.length} not` +
          (section
            ? ` (ilk fark: ${JSON.stringify(notesOf(list[0])?.[0] ?? "")} ≠ ${JSON.stringify(expectedNotes[0] ?? "")})`
            : ""),
  );

  const expectedOku = section
    ? channelReadme({ version, notes: expectedNotes, dateText: section.dateText })
    : "";
  const okuBad = section ? list.filter((c) => String(c.oku ?? "") !== expectedOku) : list;
  add(
    "C5",
    "her kanalın OKU.txt'i kanal okuyucusuyla birebir",
    !!section && okuBad.length === 0 && list.length > 0,
    !section
      ? "CHANGELOG bölümü olmadığı için beklenen metin kurulamadı"
      : okuBad.length
        ? `${okuBad[0].label || "kanal"}: ${textDiff(expectedOku, okuBad[0].oku)}`
        : `${list.length} kanal · metin aynı`,
  );

  const placeholders = placeholderProblems(notesOf(list[0]), version);
  add("C6", "not listesi yer tutucu değil", !placeholders.length, placeholders.join(" · ") || "gerçek notlar");

  const expectedDate = section ? releaseDateIso(section.dateText) : "";
  const first = list[0];
  add(
    "C7",
    "manifest tarihi CHANGELOG başlığıyla aynı",
    !!section && !!first && String(first.manifest?.releasedAt || "") === expectedDate,
    `${first?.label || "kanal"} ${first?.manifest?.releasedAt || "—"} · CHANGELOG ${expectedDate || "—"}`,
  );

  return {
    ok: checks.every((c) => c.ok),
    version,
    channels: labels,
    checks,
  };
}

/** Depodaki iki kanalı okuyup kararı verir; okunamayan dosya C0'ı düşürür. */
export function runVersionNotesCheck({ rootDir = root } = {}) {
  const readErrors = [];
  const read = (rel) => {
    try {
      return fs.readFileSync(path.join(rootDir, rel), "utf8");
    } catch (e) {
      readErrors.push(`${rel}: ${e.code || e.message}`);
      return "";
    }
  };
  const changelog = read("CHANGELOG.md");
  const channels = Object.entries(CHANNEL_DIRS).map(([label, rel]) => {
    const manifestText = read(path.join(rel, "manifest.json"));
    let manifest = null;
    if (manifestText) {
      try {
        manifest = JSON.parse(manifestText);
      } catch (e) {
        readErrors.push(`${path.join(rel, "manifest.json")}: JSON ${e.message}`);
      }
    }
    return { label, dir: rel, manifest, oku: read(path.join(rel, "OKU.txt")) };
  });
  const result = checkVersionNotes({ changelog, channels, readErrors });
  return { ...result, readErrors, paths: { rootDir, ...CHANNEL_DIRS } };
}

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

export function formatLines(result) {
  const lines = [];
  lines.push(`# Sürüm notu tutarlılığı — ${result.version || "(sürüm okunamadı)"}`);
  lines.push("");
  for (const c of result.checks) {
    lines.push(`${c.ok ? "✅" : "❌"} ${c.id} ${c.title} — ${c.detail}`);
  }
  lines.push("");
  lines.push(
    result.ok
      ? "SONUÇ: kanal manifesti · CHANGELOG · OKU.txt aynı sürümü ve aynı notları taşıyor."
      : "SONUÇ: kaynaklar AYRIŞMIŞ — yayın bu hâliyle ekranda/kayıtta farklı şey söyler.",
  );
  return lines;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootDir = path.resolve(arg("--root", root));
  const result = runVersionNotesCheck({ rootDir });
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const line of formatLines(result)) console.log(line);
  }
  console.log(
    `\nJSON: ${JSON.stringify({
      ok: result.ok,
      version: result.version,
      failed: result.checks.filter((c) => !c.ok).map((c) => c.id),
    })}`,
  );
  process.exit(result.ok ? 0 : 1);
}
