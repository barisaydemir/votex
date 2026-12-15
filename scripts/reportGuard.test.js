/**
 * reportGuard.test.js — TÜM SONDA RAPORLARI İÇİN KORUMA.
 *
 * Kural: bir sonda raporu sayılarını KENDİ metnine yazmaz. Sayı ya
 * `scripts/reportBlocks.mjs` motorunun AUTO bloğundan gelir ya da rapor
 * "henüz taşınmadı" borç listesindedir (`scripts/reportLegacy.json`).
 *
 * Keşif TAHMİN YAPMAZ: bir betik yazdığı raporu `REPORT_PATHS` dizisiyle
 * bildirir, `discoverProbeReports` yalnız bu bildirimi okur. Dosya adı
 * eşleştirmesi yoktur (ör. `latest.md` artık onu yazmayan betiklere bağlanmaz).
 *
 * Bu test:
 *  1. `scripts/` altındaki üretim dosyalarının BİLDİRDİĞİ raporları bulur.
 *  2. Kayıtsız (ne MANAGED ne LEGACY) bir bildirim varsa KIRILIR.
 *  3. MANAGED raporların blok taşıdığını ve blok DIŞINDA sayı olmadığını ölçer.
 *  4. Borç listesinin bayat kayıt taşımadığını ölçer; `orphan` satırı ise
 *     hiçbir betikte bildirilmemeli (üretilen rapor orphan diye gizlenemez).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { handWrittenNumbers, proseOf } from "./reportBlocks.mjs";
import {
  MANAGED,
  classifyReport,
  discoverProbeReports,
  jsonOf,
  legacyReports,
} from "./reportRegistry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FOUND = discoverProbeReports(ROOT);
const LEGACY = legacyReports(ROOT);

describe("rapor koruması — sayı yalnız AUTO bloğundan", () => {
  it("her sonda raporu kayıtlı (yeni rapor kayıtsız eklenemez)", () => {
    const unknown = FOUND
      .map((row) => row.report)
      .filter((report) => classifyReport(report, { legacy: LEGACY }) === "unknown");
    expect(
      unknown,
      "Kayıtsız sonda raporu: sayıları AUTO bloğuna taşı ve MANAGED'a ekle "
      + "(yoksa elle yazılmış ölçüm sayısı rapora sızar).",
    ).toEqual([]);
  });

  it("MANAGED raporlar AUTO blok taşır ve blok dışında sayı yoktur", () => {
    for (const report of MANAGED) {
      const file = path.join(ROOT, report);
      expect(fs.existsSync(file), `rapor yok: ${report}`).toBe(true);
      const text = fs.readFileSync(file, "utf8");
      expect(text, `${report}: AUTO bloğu yok`).toContain("<!-- AUTO:");
      const numbers = handWrittenNumbers(proseOf(text));
      expect(numbers, `${report}: blok dışında ölçüm sayısı var`).toEqual([]);
    }
  });

  it("MANAGED raporların ölçüm JSON'u yanında durur", () => {
    for (const report of MANAGED) {
      const json = jsonOf(report);
      expect(fs.existsSync(path.join(ROOT, json)), `ölçüm yok: ${json}`).toBe(true);
    }
  });

  it("borç listesi bayat kayıt taşımaz (bildirilmeyen üretilmiş rapor listede kalmaz)", () => {
    const found = new Set(FOUND.map((row) => row.report));
    // `orphan` üretilmediği için bayat sayılmaz; diğer satırlar BİLDİRİLMEK zorunda.
    const stale = LEGACY
      .filter((entry) => entry.status !== "orphan" && !found.has(entry.report))
      .map((entry) => entry.report);
    expect(stale, "Borç listesinde artık hiçbir betiğin bildirmediği üretilmiş rapor var").toEqual([]);
  });

  it("orphan satırı hiçbir betikte bildirilmez (üretilen rapor orphan diye gizlenemez)", () => {
    const found = new Set(FOUND.map((row) => row.report));
    expect(LEGACY.filter((entry) => entry.status === "orphan" && found.has(entry.report)).map((e) => e.report)).toEqual([]);
  });

  it("bildirilen her rapor kayıtlı (MANAGED ya da borç listesi)", () => {
    const registered = new Set([...MANAGED, ...LEGACY.map((entry) => entry.report)]);
    expect(FOUND.filter((row) => !registered.has(row.report)).map((row) => row.report)).toEqual([]);
  });

  it("her borç satırı durum ve GEREKÇE taşır", () => {
    for (const entry of LEGACY) {
      expect(entry.report, "borç satırında rapor yolu yok").toBeTruthy();
      expect(["blocked", "pending", "orphan"], `${entry.report}: durum blocked/pending/orphan olmalı`)
        .toContain(entry.status);
      expect((entry.reason || "").length, `${entry.report}: gerekçe boş`).toBeGreaterThan(10);
    }
  });

  it("borç listesi ile MANAGED çakışmaz", () => {
    expect(LEGACY.filter((entry) => MANAGED.includes(entry.report))).toEqual([]);
  });

  it("sınıflandırma yeni bir adı 'unknown' sayar (koruma gerçekten çalışıyor)", () => {
    expect(classifyReport("reports/yeni/elle-yazilmis.md", { legacy: LEGACY })).toBe("unknown");
    expect(classifyReport(MANAGED[0], { legacy: LEGACY })).toBe("managed");
    expect(classifyReport(LEGACY[0].report, { legacy: LEGACY })).toBe("legacy");
  });
});

/* ── RAPOR YOLU BİLDİRİMİ: KEŞİF TAHMİN ETMEZ ────────────────────────── */

/**
 * Muafiyet listesi — `reports/` altına YAZAN ama SABİT bir rapor yolu
 * bildiremeyen betikler. Her satır GEREKÇE taşır ve aşağıdaki test listeyi
 * kilitler: dosya yok olursa, artık reports/ altına yazmazsa ya da bildirim
 * alırsa test kırmızı yanar. Yeni bir muafiyet eklemek bu listeyi büyütmek
 * demektir — gerekçesiz ekleme yapma.
 */
const REPORT_WRITER_EXEMPT = new Map([
  ["scripts/anchorRecordingE2E.mjs", "reports/ altına PNG harita görüntüsü yazar, rapor metni değil"],
  ["scripts/buildingPlanImage.mjs", "reports/canli-bina/plan.svg üretir, rapor metni değil"],
  ["scripts/columnClaim.mjs", "dosya adı ölçümden türer (kolon-<n>-data-iddiasi.md), sabit yol yok"],
  ["scripts/e2e_net_location.mjs", "reports/konum altına JSON kanıt yazar, rapor metni değil"],
  ["scripts/e2e_net_location_webview.mjs", "reports/konum altına JSON kanıt yazar, rapor metni değil"],
  ["scripts/e2e_net_location_webview_apppermission.mjs", "reports/konum altına JSON kanıt yazar, rapor metni değil"],
  ["scripts/e2e_net_location_webview_prompt.mjs", "reports/konum altına JSON kanıt yazar, rapor metni değil"],
  ["scripts/hookBurnerSweep.mjs", "rapor yolu --md-out argümanından gelir, sabit yol yok"],
  ["scripts/installerCleanup.mjs", "reports/ altına yazmaz; arşiv klasörüne işaretçi yazar"],
  ["scripts/installerDeliveryProof.mjs", "reports/kurulum altına yalnız kurulum-kanit.json yazar"],
  ["scripts/isimHizliSecimKuruluProbe.mjs", "reports/kayit altına JSON + PNG kanıt yazar"],
  ["scripts/isimKlavyeKuruluProbe.mjs", "reports/kayit altına JSON kanıt yazar"],
  ["scripts/linkRecoveryProbe.mjs", "reports/kayit-analizi altına JSON kanıt yazar"],
  ["scripts/linkSilenceLiveProbe.mjs", "reports/kayit-analizi altına JSON kanıt yazar"],
  ["scripts/liveBriefSample.mjs", "reports/canli-sinyal altına örnek metin/değer yazar, rapor değil"],
  ["scripts/liveDeviceMarkProbe.mjs", "reports/canli-sinyal altına PNG ekran görüntüsü yazar"],
  ["scripts/radioStampSupportProbe.mjs", "reports/kayit-analizi altına JSON kanıt yazar"],
  ["scripts/recordNameSegmentShellProbe.mjs", "reports/kayit altına JSON + PNG kanıt yazar"],
  ["scripts/reportConvert.mjs", "geçiş aracı; yalnız geçici _convert-*.log yazar"],
  ["scripts/reportSectionsInit.mjs", "geçiş aracı; hedef şablon yolunu argümandan alır"],
  ["scripts/reportSweep.mjs", "borç süpürme aracı; yalnız geçici _sweep.log/.tsv yazar"],
  ["scripts/stageTargetLockProbe.mjs", "ekran görüntüsü yolunu argümandan alır, PNG yazar"],
  ["scripts/updateInstalledPostflight.mjs", "dosya adı sürümden türer (<sürüm>-kurulu-postflight.md)"],
  ["scripts/updatePostflight.mjs", "dosya adı sürümden türer (<sürüm>-postflight.md)"],
]);

/** Bir betik `reports/` altına yazıyor mu (yazma çağrısı + reports yolu). */
function writesUnderReports(src) {
  return /writeFileSync\(|writeFile\(|appendFileSync\(/.test(src)
    && /["'`]reports["'`]|reports[\\/]/.test(src);
}

describe("rapor yolu bildirimi — keşif tahmin etmez", () => {
  it("reports/ altına yazan her betik ya yolunu bildirir ya gerekçeli muafiyettedir", () => {
    const missing = [];
    for (const name of fs.readdirSync(path.join(ROOT, "scripts"))) {
      if (!/\.(mjs|js)$/.test(name) || /\.test\.(mjs|js)$/.test(name)) continue;
      const rel = `scripts/${name}`;
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      if (!writesUnderReports(src)) continue;
      if (src.includes("export const REPORT_PATHS")) continue;
      if (REPORT_WRITER_EXEMPT.has(rel)) continue;
      missing.push(rel);
    }
    expect(
      missing,
      "reports/ altına yazan betik yolunu REPORT_PATHS ile bildirmeli ya da gerekçeli muafiyete girmeli",
    ).toEqual([]);
  });

  it("muafiyet listesi kilitli: her satır hâlâ geçerli ve bildirimsiz", () => {
    for (const [rel, reason] of REPORT_WRITER_EXEMPT) {
      expect(fs.existsSync(path.join(ROOT, rel)), `muaf dosya yok: ${rel}`).toBe(true);
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      expect(writesUnderReports(src), `${rel}: artık reports/ altına yazmıyor, muafiyeti kaldır`).toBe(true);
      expect(src.includes("export const REPORT_PATHS"), `${rel}: bildirim aldı, muafiyeti kaldır`).toBe(false);
      expect((reason || "").length, `${rel}: muafiyet gerekçesi boş`).toBeGreaterThan(10);
    }
    // Ters yön: bildirim taşıyan bir dosya muafiyette kalmamalı.
    const declared = new Set();
    for (const name of fs.readdirSync(path.join(ROOT, "scripts"))) {
      if (!/\.(mjs|js)$/.test(name)) continue;
      if (fs.readFileSync(path.join(ROOT, "scripts", name), "utf8").includes("export const REPORT_PATHS")) {
        declared.add(`scripts/${name}`);
      }
    }
    expect([...REPORT_WRITER_EXEMPT.keys()].filter((rel) => declared.has(rel))).toEqual([]);
  });

  it("bildirim yolları reports/ altında .md ve dosya adı kaynakta geçer", () => {
    const rows = discoverProbeReports(ROOT);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.report.startsWith("reports/"), `${row.report}: reports/ altında olmalı`).toBe(true);
      expect(row.report.endsWith(".md"), `${row.report}: .md olmalı`).toBe(true);
      for (const writer of row.writers) {
        const src = fs.readFileSync(path.join(ROOT, writer), "utf8");
        expect(
          src.includes(path.basename(row.report)),
          `${writer}: ${row.report} bildiriliyor ama dosya adı kaynakta yok`,
        ).toBe(true);
      }
    }
  });

  it("bildirim taşımayan betik keşfe GİRMEZ (dosya adı tahmini kapalı)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-decl-"));
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.mkdirSync(path.join(dir, "reports", "x"), { recursive: true });
    fs.writeFileSync(path.join(dir, "reports", "x", "latest.md"), "# x\n");
    // Aynı dosya adını metinde taşıyan ama bildirim yapmayan betik: yazar DEĞİL.
    fs.writeFileSync(path.join(dir, "scripts", "sonda.mjs"), 'const p = "reports/x/latest.md";\n');
    expect(discoverProbeReports(dir)).toEqual([]);
    fs.writeFileSync(path.join(dir, "scripts", "sonda.mjs"), 'export const REPORT_PATHS = ["reports/x/latest.md"];\n');
    expect(discoverProbeReports(dir).map((row) => row.report)).toEqual(["reports/x/latest.md"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

/* ── BÖLÜM JSON'U SONRADAN EZİLMESİN ──────────────────────────────────── */

/** Kaynak taraması: sonda ve test dosyaları (ui dâhil), rapor çıktıları hariç. */
function sourceFiles(root = ROOT) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "reports" || entry.name === "dist") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(mjs|js)$/.test(entry.name)) out.push(full);
    }
  };
  for (const dir of ["scripts", "ui", "tests"]) {
    const full = path.join(root, dir);
    if (fs.existsSync(full)) walk(full);
  }
  return out;
}

/** `ad(` çağrılarını virgül/parantez dengesiyle ayırır (çok satırlı da olur). */
function callsOf(src, marker) {
  const calls = [];
  let at = src.indexOf(marker);
  while (at >= 0) {
    const start = at + marker.length;
    const args = [];
    let depth = 0;
    let quote = "";
    let current = "";
    let end = start;
    for (let i = start; i < src.length; i += 1) {
      const ch = src[i];
      if (quote) {
        if (ch === "\\") { current += ch + src[i + 1]; i += 1; continue; }
        if (ch === quote) quote = "";
        current += ch;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; current += ch; continue; }
      if (ch === "(" || ch === "[" || ch === "{") { depth += 1; current += ch; continue; }
      if (ch === ")" || ch === "]" || ch === "}") {
        if (depth === 0) { end = i; break; }
        depth -= 1; current += ch; continue;
      }
      if (ch === "," && depth === 0) { args.push(current.trim()); current = ""; continue; }
      current += ch;
    }
    args.push(current.trim());
    calls.push({ at, body: src.slice(start, end), args });
    at = src.indexOf(marker, end + 1);
  }
  return calls;
}

/** `ad: değer` alanının değerini virgül/parantez dengesiyle okur. */
function fieldValue(body, name) {
  const at = body.indexOf(`${name}:`);
  if (at < 0) return "";
  let depth = 0;
  let quote = "";
  let out = "";
  for (let i = at + name.length + 1; i < body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      if (ch === "\\") { out += ch + body[i + 1]; i += 1; continue; }
      if (ch === quote) quote = "";
      out += ch;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; out += ch; continue; }
    if (ch === "(" || ch === "[" || ch === "{") { depth += 1; out += ch; continue; }
    if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) break;
      depth -= 1; out += ch; continue;
    }
    if (ch === "," && depth === 0) break;
    out += ch;
  }
  return out.trim();
}

/** İfadedeki JSON adları (`x.md` → `x.json`). */
function literalJsonNames(text) {
  return [...text.matchAll(/["']([\w.-]+\.(?:md|json))["']/g)]
    .map((match) => match[1].replace(/\.md$/, ".json"));
}

/** İfadedeki JSON değişkenleri (`jsonPath`, `outJson`). */
function jsonIdentifiers(text) {
  return [...text.matchAll(/\b([A-Za-z_$][\w$]*)\b/g)]
    .map((match) => match[1])
    .filter((name) => /json/i.test(name));
}

/** Bölüm JSON hedefinin anahtarları: literal ad ya da JSON değişkeni. */
function sectionJsonKeys(call) {
  const field = fieldValue(call.body, "jsonPath");
  if (!field) {
    // Kısa yazım (`jsonPath,`): değer aynı adlı değişkendir.
    return /(?:^|[\s{,])jsonPath\s*(?=[,\n])/.test(call.body) ? new Set(["jsonPath"]) : new Set();
  }
  const names = literalJsonNames(field);
  if (names.length) return new Set(names);
  return /^[\w.$]+$/.test(field) ? new Set([field]) : new Set(jsonIdentifiers(field));
}

/** Ham yazımın hedef anahtarları: `*.json` adı, değişken ya da JSON değişkeni. */
function writeJsonKeys(text) {
  const value = text.trim();
  const names = literalJsonNames(value);
  if (!names.length && /^[\w.$]+$/.test(value)) return new Set([value]);
  return new Set([...names, ...jsonIdentifiers(value)]);
}

/** Aynı hedefe, bölüm yazımından SONRA yapılan ham JSON yazımı (satır numaraları). */
function overwriteLines(src) {
  const sections = callsOf(src, "writeSectionsReport(");
  const writes = ["writeFileSync(", "writeFile("].flatMap((marker) => callsOf(src, marker));
  const offenders = [];
  for (const section of sections) {
    const keys = sectionJsonKeys(section);
    if (!keys.size) continue;
    for (const write of writes) {
      if (write.at < section.at) continue;
      const writeKeys = writeJsonKeys(write.args[0] || "");
      if ([...writeKeys].some((key) => keys.has(key))) offenders.push(write.at);
    }
  }
  return offenders;
}

function lineOf(src, at) {
  return src.slice(0, at).split("\n").length;
}

describe("bölüm JSON'u sonradan ham yazılmaz", () => {
  it("writeSectionsReport çağıran hiçbir sonda/test aynı json yoluna ham yazmaz", () => {
    const offenders = [];
    for (const file of sourceFiles()) {
      // Tarayıcının kendisi (ihlal örneğini metin taşıyor) ve yazıcının
      // kendisi (`reportBlocks.mjs` — bölüm JSON'unu zaten O yazar) hariç.
      if (file.endsWith("reportGuard.test.js") || file.endsWith("reportBlocks.mjs")) continue;
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("writeSectionsReport(")) continue;
      for (const at of overwriteLines(src)) {
        offenders.push(`${path.relative(ROOT, file).split(path.sep).join("/")}:${lineOf(src, at)}`);
      }
    }
    expect(offenders, "bölüm JSON'u sonradan ham JSON ile eziliyor").toEqual([]);
  });

  it("tarama ihlali yakalar, temiz kaynağa dokunmaz (kendi kendini doğrular)", () => {
    const scan = (src) => overwriteLines(src).length > 0;
    // Aynı değişkene, bölüm yazımından SONRA: ihlal.
    expect(scan([
      'writeSectionsReport({ reportPath: p, jsonPath: q, measurement: raw, lines });',
      'fs.writeFileSync(q, JSON.stringify(raw), "utf8");',
    ].join("\n"))).toBe(true);
    // Aynı literal ada async yazım: ihlal.
    expect(scan([
      'writeSectionsReport({ reportPath: p, jsonPath: join(dir, "x.json"), lines });',
      'fs.writeFile(join(dir, "x.json"), JSON.stringify(raw));',
    ].join("\n"))).toBe(true);
    // Ham yazım bölüm yazımından ÖNCE: bölüm yazımı son sözü söyler, ihlal değil.
    expect(scan([
      'fs.writeFileSync(jsonPath, JSON.stringify(raw), "utf8");',
      'writeSectionsReport({ reportPath: p, jsonPath, lines });',
    ].join("\n"))).toBe(false);
    // Başka bir JSON dosyası: ihlal değil.
    expect(scan([
      'writeSectionsReport({ reportPath: p, jsonPath: join(dir, "x.json"), lines });',
      'fs.writeFileSync(join(dir, "baska.json"), "{}");',
    ].join("\n"))).toBe(false);
  });
});
