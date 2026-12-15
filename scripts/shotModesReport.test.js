import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import { REPORT_JSON, REPORT_MD, renderReport } from "./shotModesReport.mjs";
import { fingerprintLine } from "./sourceFingerprint.mjs";

/**
 * RAPOR ÜRETECİ — rapor sayıları ölçümden gelir.
 *
 * Değişmezler:
 *  1. Şablondaki her otomatik blok ve her yer tutucu üretilir; bilinmeyen ad
 *     hata verir (yazım hatası sessizce boş bırakmaz).
 *  2. Blokların DIŞINDA ölçüm sayısı yazılı değildir: sayı tek yerde (JSON)
 *     durur, markdown ondan üretilir.
 *  3. Ölçüm değişince metin değişir; aynı ölçüm iki kez üretildiğinde metin
 *     aynı kalır (yeniden üretim kararlı).
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(path.join(ROOT, REPORT_MD), "utf8");
const measurement = JSON.parse(fs.readFileSync(path.join(ROOT, REPORT_JSON), "utf8"));
const render = (m = measurement) => renderReport(template, m).text;
const AUTO = /<!-- AUTO:[a-z0-9-]+ -->[\s\S]*?(?=<!-- \/?AUTO:|$)/g;

/** Raporu blok blok ayır: blok adı → içerik, geri kalan metin. */
function splitBlocks(text) {
  const blocks = new Map();
  let prose = "";
  let last = 0;
  for (const m of text.matchAll(/<!-- AUTO:([a-z0-9-]+) -->([\s\S]*?)<!-- \/AUTO:\1 -->/g)) {
    blocks.set(m[1], m[2]);
    prose += text.slice(last, m.index);
    last = m.index + m[0].length;
  }
  prose += text.slice(last);
  return { blocks, prose };
}

const sha = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
const tmpDirs = [];
afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("çekim kipleri raporu — sayılar sondanın çıktısından", () => {
  it("şablondaki her blok ve yer tutucu doldurulur, artık kalmaz", () => {
    const text = render();
    expect(text).not.toContain("{{");
    expect(text).toContain("<!-- /AUTO:shots -->");
    expect(text).toContain("## Değişen dosyalar");
    for (const name of ["header", "modes", "lock-map", "transition", "cells", "slice", "checks", "shots"]) {
      expect(render()).toBeTruthy();
      expect(template).toContain(`<!-- AUTO:${name} -->`);
    }
    expect(text).toContain(String(measurement.version));
  });

  it("blokların dışında ölçüm sayısı yazılı değil (sayı tek yerde durur)", () => {
    const prose = template.replace(AUTO, "").replace(/<!-- \/?AUTO:[a-z0-9-]+ -->/g, "");
    expect(prose).not.toMatch(/\d+,\d+ × \d+,\d+/);
    expect(prose).not.toMatch(/\d+,\d+ ms/);
    expect(prose).not.toMatch(/\d+ nokta/);
    expect(prose).not.toMatch(/\d+ örnek/);
  });

  it("ölçülen kare ve örnek sayısı metne geçer", () => {
    const text = render();
    const locked = measurement.targetLocked.frame;
    const lockedText = `${String(locked.widthM).replace(".", ",")} × ${String(locked.lengthM).replace(".", ",")}`;
    expect(text).toContain(lockedText);
    expect(text).toContain(`| **${measurement.targetLocked.transition.samples}** |`);
  });

  it("ölçüm değişince metin değişir", () => {
    const changed = structuredClone(measurement);
    changed.targetLocked.transition.samples += 1;
    const before = render();
    const after = render(changed);
    expect(after).not.toBe(before);
    expect(after).toContain(`| **${changed.targetLocked.transition.samples}** |`);
    expect(before).not.toContain(`| **${changed.targetLocked.transition.samples}** |`);
  });

  it("kapı özeti sondanın kendi sayısını taşır", () => {
    const total = measurement.checks.length;
    expect(render()).toContain(`Sonda **${total}/${total}** kapı geçti`);
    const red = structuredClone(measurement);
    red.checks[0].ok = false;
    expect(render(red)).toContain(`Sonda **${total - 1}/${total}** kapı geçti`);
  });

  it("aynı ölçüm iki kez üretildiğinde metin aynı (kararlı)", () => {
    expect(render()).toBe(render());
  });

  it("yayındaki rapor, şablon + JSON'dan üretilenin TAM AYNISI (elle düzenleme yok)", () => {
    // Dosya, üretecin ürettiği baytlarla birebir aynı olmalı: aksi hâlde
    // markdown'a elle sayı yazılmış ya da rapor ölçümden sonra elle değişmiştir.
    expect(render()).toBe(template);
    expect(template).not.toContain("{{");
    expect(template).toContain(`Ölçüm sürümü: **${measurement.version}**`);
  });

  it("kip başına örnek sayıları ve örnekleme ayarları JSON ile birebir", () => {
    const text = render();
    const s = measurement.sampling;
    // Örnekleme ayarları.
    expect(text).toContain(`**${s.intervalMs} ms**`);
    expect(text).toContain(`tavan ${s.maxSamples} örnek / ${s.maxMs} ms`);
    // Kapı özeti.
    const total = measurement.checks.length;
    expect(text).toContain(`Sonda **${total}/${total}** kapı geçti`);
    // Geçiş tabloları: her olayın kendi örnek sayıları.
    const transitionRow = (item) => `| **${item.transition.samples}** | ${item.transition.before}`
      + ` | ${item.transition.after} | **${item.transition.mixed}** | **${item.transition.other}** |`;
    expect(text).toContain(transitionRow(measurement.targetLocked));
    expect(text).toContain(transitionRow(measurement.targetReleased));
    // Çizilen dilim ve hücre örnekleri.
    expect(text).toContain(`**${measurement.targetLocked.scenePoints} nokta**`);
    expect(text).toContain(`**${measurement.targetReleased.scenePoints} nokta**`);
    expect(text).toContain(`**${measurement.cellValues.fed} nokta / ${measurement.cellValues.scenePoints} hücre**`);
    // Tarih ölçümden.
    expect(text).toContain(measurement.at.slice(0, 10));
  });

  it("örnekleme ayarı TEK yerde: sonda sabiti = JSON = rapor", () => {
    const probe = fs.readFileSync(path.join(ROOT, "scripts/shotModesLiveProbe.mjs"), "utf8");
    const literal = /const TRANSITION_SAMPLE = \{ intervalMs: (\d+), maxSamples: (\d+), maxMs: (\d+) \};/.exec(probe);
    expect(literal, "sonda TRANSITION_SAMPLE sabiti tek satırda olmalı").toBeTruthy();
    const fromProbe = { intervalMs: Number(literal[1]), maxSamples: Number(literal[2]), maxMs: Number(literal[3]) };
    expect(fromProbe).toEqual(measurement.sampling);
    // Sayfadaki örnekleyici sayıları bu sabitten alır (ikinci kopya yok).
    const body = probe.slice(
      probe.indexOf("const START_TRANSITION_SAMPLE"),
      probe.indexOf("/** Sayfadaki örnekleyiciyi durdur"),
    );
    expect(body).toContain("${TRANSITION_SAMPLE.intervalMs}");
    expect(body).toContain("${TRANSITION_SAMPLE.maxSamples}");
    expect(body).toContain("${TRANSITION_SAMPLE.maxMs}");
    expect(body).not.toMatch(/\b3000\b/);
    expect(body).not.toMatch(/\b800\b/);
  });

  it("başlık kaynak parmak izini taşır: git SHA · dal · kirli dosya sayısı", () => {
    const text = render();
    expect(measurement.source).toBeTruthy();
    expect(measurement.source.gitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(typeof measurement.source.branch).toBe("string");
    expect(typeof measurement.source.dirtyCount).toBe("number");
    expect(text).toContain(fingerprintLine(measurement.source));
    expect(text).toContain(measurement.source.gitSha.slice(0, 12));
  });

  it("parmak izi yoksa 'bilinmiyor' yazar; kirli sayısını ölçümden alır", () => {
    const missing = structuredClone(measurement);
    delete missing.source;
    expect(render(missing)).toContain("kaynak: bilinmiyor");
    expect(render(missing)).not.toContain("· temiz");

    const dirty = structuredClone(measurement);
    dirty.source.dirty = true;
    dirty.source.dirtyCount = 7;
    expect(render(dirty)).toContain("KİRLİ · 7 dosya");
    const clean = structuredClone(measurement);
    clean.source.dirty = false;
    clean.source.dirtyCount = 0;
    expect(render(clean)).toContain("· temiz");
  });

  it("EKSİK parmak izi 'temiz' diye geçmez (boş/blanks kaynak iddiası kurmaz)", () => {
    const blanks = [
      {},
      { gitSha: "", branch: "main", dirty: false, dirtyCount: 0 },
      { gitSha: "abc123", branch: "main", dirty: false, dirtyCount: 0 },
      { gitSha: measurement.source.gitSha, branch: "main", dirty: false },
      { gitSha: measurement.source.gitSha, dirty: false, dirtyCount: 0 },
      { gitSha: measurement.source.gitSha, branch: "main", dirty: "no", dirtyCount: 0 },
    ];
    for (const source of blanks) {
      const changed = structuredClone(measurement);
      changed.source = source;
      const text = render(changed);
      expect(text, JSON.stringify(source)).toContain("kaynak: bilinmiyor");
      expect(text, JSON.stringify(source)).not.toContain("· temiz");
      expect(text, JSON.stringify(source)).not.toContain("KİRLİ");
    }
  });

  it("sayılar ve parmak izi TEK koşumdan: JSON kendi parmak izini taşır, başlık ondan üretilir", () => {
    // Ölçüm dosyası kendi kaynağını taşır; rapor başlığı ondan birebir üretilir
    // (rapor git'i ikinci kez okumaz, ikinci bir parmak izi yolu yoktur).
    expect(Object.keys(measurement)).toContain("source");
    expect(measurement.source.dirtyCount).toBeGreaterThanOrEqual(0);
    if (measurement.source.dirty) expect(measurement.source.dirtyCount).toBeGreaterThan(0);
    else expect(measurement.source.dirtyCount).toBe(0);
    // Numunelerin yaşı ve kaynağı aynı koşumda yazıldı: tarih/sürüm alanları dolu.
    expect(Number.isNaN(Date.parse(measurement.at))).toBe(false);
    expect(measurement.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(render()).toContain(fingerprintLine(measurement.source));
  });

  it("parmak izini TEK modül yazar ve ÖLÇÜMDEN ÖNCE alır", () => {
    const probe = fs.readFileSync(path.join(ROOT, "scripts/shotModesLiveProbe.mjs"), "utf8");
    expect(probe).toContain('from "./sourceFingerprint.mjs"');
    // Parmak izi tarayıcı açılmadan önce okunur ve ölçüme yazılır.
    const before = probe.indexOf("const fingerprint = sourceFingerprint(process.cwd())");
    expect(before).toBeGreaterThan(-1);
    expect(before).toBeLessThan(probe.indexOf("spawn(candidates[0]"));
    expect(probe).toContain("source: fingerprint,");
    // Koşum sonunda aynı kalmalı: sayılar ile iz tek ağacı anlatır.
    expect(probe).toContain("const fingerprintAfter = sourceFingerprint(process.cwd())");
    expect(probe).toContain("ölçüm sırasında ağaç değişmedi (parmak izi önce = sonra)");
    // İkinci bir git okuma yolu yok.
    expect(probe).not.toContain("rev-parse");
    expect(probe).not.toContain("status --porcelain");
  });

  it("geçici kopyada bozulan sayı YALNIZ ölçüm bloklarını değiştirir, gerçek dosya değişmez", () => {
    // Elle yapılan mutasyon kanıtının kalıcı hâli: JSON'un geçici bir kopyasında
    // iki ölçüm değeri bozulur, rapor o kopyadan üretilir. Beklenen: blok DIŞI
    // metin ve bozulmayan bloklar bayt bayt aynı; yalnız o iki bloğun içeriği
    // değişir. Gerçek JSON/md dosyalarına dokunulmadığı hash ile kanıtlanır.
    const jsonRel = path.join(REPORT_JSON);
    const mdRel = path.join(REPORT_MD);
    const before = { json: sha(jsonRel), md: sha(mdRel) };

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-shot-mutation-"));
    tmpDirs.push(dir);
    const copyPath = path.join(dir, "olcum.json");
    const mutated = structuredClone(measurement);
    mutated.targetLocked.transition.samples += 1;
    mutated.checks[0].ok = false;
    fs.writeFileSync(copyPath, JSON.stringify(mutated, null, 2));

    // Rapor yalnız geçici kopyadan okunan ölçümle üretilir (gerçek JSON okunmaz).
    const fromCopy = JSON.parse(fs.readFileSync(copyPath, "utf8"));
    const base = splitBlocks(render());
    const next = splitBlocks(renderReport(template, fromCopy).text);

    // Blok dışı metin (başlık dâhil prose) aynı kalır: yalnız ölçüm blokları değişir.
    expect(next.prose).toBe(base.prose);

    const changed = [...next.blocks.keys()].filter((k) => next.blocks.get(k) !== base.blocks.get(k));
    expect(changed.sort()).toEqual(["checks", "transition"]);
    expect(next.blocks.get("transition")).toContain(`| **${mutated.targetLocked.transition.samples}** |`);
    expect(base.blocks.get("transition")).not.toContain(`| **${mutated.targetLocked.transition.samples}** |`);
    expect(next.blocks.get("checks")).toContain(`Sonda **${mutated.checks.length - 1}/${mutated.checks.length}** kapı geçti`);

    // Gerçek dosyalar: test sırasında yazılmadı.
    expect(sha(jsonRel)).toBe(before.json);
    expect(sha(mdRel)).toBe(before.md);
  });

  it("bilinmeyen blok ve yer tutucu sessizce geçmez", () => {
    expect(() => renderReport("<!-- AUTO:yok -->x<!-- /AUTO:yok -->", measurement)).toThrow(/bilinmeyen otomatik blok/);
    expect(() => renderReport("{{yok}}", measurement)).toThrow(/bilinmeyen yer tutucu/);
  });
});
