#!/usr/bin/env node
/**
 * installerScan.mjs — arşivdeki (KURULUM_PAKETLERI) eski setup'ları tarar ve
 * "hangi sürüm kurulamıyor?" sorusunu KANIT SEVİYESİYLE yanıtlar.
 *
 * Neden: kurulum hataları DERLEMEDE görünmez, kurulum ANINDA patlar (0.4.333
 * Artemis: `Unknown constant 'userprofile'`). 0.4.335'ten itibaren yeni paket
 * gerçekten kurulup kaldırılıyor (`installerSmoke.mjs`), ama arşivdeki ESKİ
 * paketler bu kapıları taşımıyor: onları çalıştırmak gerçek kurulumu kaldırır,
 * runtime'ları (Node/Rust/WebView2/VC++) yeniden kurar ve Add/Remove kaydını
 * ezer. Bu yüzden tarama iki katmanlıdır:
 *
 *   1. GERÇEK KURULUM — yalnız duman kapılı paketler (`GATED_FROM` ve sonrası).
 *   2. STATİK KANIT — git geçmişindeki `.iss` metni `innoScript.js` ile
 *      denetlenir (tanımsız sabit / tanımsız `{code:...}`).
 *   3. BELGELENMİŞ KIRIK — AGENTS/CHANGELOG'da ölçülmüş sürüm (0.4.333).
 * Geri kalanı "ölçülemedi" der; uydurma hüküm VERMEZ.
 *
 * Paket İÇİNDEN sabit okunamaz (ölçüldü: 62–275 MB'lık setup'larda script
 * sıkıştırılmış; `{userprofile}`/`SMOKETEST` metinleri hiç bulunmuyor) — bu
 * yüzden kapı tespiti sürüm eşiğinden gelir, ikinci bir tarama yolu yazma.
 *
 * Kullanım:
 *   node scripts/installerScan.mjs                 ← statik + kapılı gerçek koşum
 *   node scripts/installerScan.mjs --no-run        ← yalnız statik/belge taraması
 *   node scripts/installerScan.mjs --product artemis
 *   node scripts/installerScan.mjs --strict        ← "ölçülemedi" varsa çıkış 1
 *
 * Çıktı: konsol tablosu + reports/installer-scan/latest.md + latest.json
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { innoScriptProblems } from "./innoScript.js";
import { loadVerdicts, measuredFromVerdict, verdictKey, verdictSummary } from "./installerVerdicts.mjs";

const ROOT = join(import.meta.dirname, "..");

/** Duman kapıları (SMOKETEST/AppRoot/ayrı AppId) bu sürümden itibaren pakette. */
export const GATED_FROM = "0.4.335";

/** Ürün tanımları — paket adı öneki ve git'teki betik yolu. */
export const PRODUCTS = [
  { key: "votex", label: "Votex", prefix: "Votex_", script: "modules/dft_packager/DFT_Suite.iss" },
  {
    key: "artemis",
    label: "VotexArtemis",
    prefix: "VotexArtemis_",
    script: "modules/dft_packager/VotexArtemis.iss",
  },
];

/**
 * BELGELENMİŞ kırıklık — `measured` sürümünde ÖLÇÜLDÜ (AGENTS.md + CHANGELOG
 * 0.4.334); `to` sınırına kadarki diğer sürümler aynı betik sınıfını taşır ama
 * tek tek ölçülmedi: onlara "kurulamaz" DENMEZ, "şüpheli" denir.
 */
export const DOCUMENTED_BREAKAGE = [
  {
    product: "artemis",
    measured: "0.4.333",
    to: "0.4.333",
    why: "{userprofile} sabiti sınıfı — kurulum sonunda \"Unknown constant\" (0.4.333'te ölçüldü, 0.4.334'te düzeltildi)",
    suspect: "aynı {userprofile} betik sınıfı — bu sürüm ölçülmedi, doğrulanmadan 'kurulamaz' denmez",
  },
];

/* ── Saf yardımcılar (birim testlenir) ───────────────────── */

/** "VotexArtemis_0.4.333_Kurulum.exe" → {product:"artemis", version:"0.4.333"} */
export function parseInstallerName(name) {
  const text = String(name ?? "");
  for (const product of [...PRODUCTS].sort((a, b) => b.prefix.length - a.prefix.length)) {
    if (!text.startsWith(product.prefix)) continue;
    const match = /^(\d+\.\d+\.\d+)_Kurulum\.exe$/i.exec(text.slice(product.prefix.length));
    if (!match) continue;
    return { product: product.key, label: product.label, version: match[1] };
  }
  return null;
}

/** Sürüm karşılaştırması (a<b → negatif, a>b → pozitif, eşit → 0). */
export function compareVersions(a, b) {
  const parse = (value) => String(value ?? "").split(".").map((part) => Number(part) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Duman kapılı mı? (gerçek kurulum ancak bu paketlerde güvenli) */
export function isGated(version) {
  return compareVersions(version, GATED_FROM) >= 0;
}

/** Belgelenmiş kırıklık kaydı (yoksa null). */
export function documentedBreakage(product, version) {
  for (const entry of DOCUMENTED_BREAKAGE) {
    if (entry.product !== product) continue;
    if (compareVersions(version, entry.to) <= 0) return entry;
  }
  return null;
}

/** Aynı major.minor içindeki eksik yama sürümleri (arşiv boşlukları). */
export function versionGaps(versions) {
  const list = [...new Set(versions)].filter(Boolean).sort(compareVersions);
  if (list.length < 2) return [];
  const missing = [];
  const seen = new Set(list);
  for (let i = 1; i < list.length; i++) {
    const [majA, minA, patchA] = list[i - 1].split(".").map(Number);
    const [majB, minB, patchB] = list[i].split(".").map(Number);
    if (majA !== majB || minA !== minB) continue;
    for (let patch = patchA + 1; patch < patchB; patch++) {
      const candidate = `${majA}.${minA}.${patch}`;
      if (!seen.has(candidate)) missing.push(candidate);
    }
  }
  return missing;
}

/** Tarama satırı: kanıt seviyesi + insan okur hüküm. */
export function classifyPackage({ entry, iss = null, measured = null, gatedFrom = GATED_FROM }) {
  const gated = compareVersions(entry.version, gatedFrom) >= 0;
  const base = { ...entry, gated };

  if (measured) {
    // Hüküm metni ölçümün KENDİSİNDEN gelebilir (sandbox: kuruldu ama
    // kaldırılmadı — makineyle birlikte atıldı); yoksa duman testi metni.
    const text = measured.verdictText || (measured.ok ? "kuruldu + kaldırıldı (ölçüldü)" : "KURULAMADI (ölçüldü)");
    const note = measured.ok ? "" : String(measured.reason || "");
    return {
      ...base,
      state: measured.ok ? "measured-ok" : "measured-fail",
      verdict: text,
      note: measured.where === "sandbox" && measured.ok
        ? "sandbox'ta kuruldu · eski sürüm, indirme yüzeyinde kullanılmaz"
        : note,
      measuredIn: measured.where || "smoke",
    };
  }
  if (iss) {
    return {
      ...base,
      state: iss.problems.length ? "static-broken" : "static-ok",
      verdict: iss.problems.length ? "KURULAMAZ (statik kanıt)" : "temiz (statik kanıt)",
      note: iss.problems.length ? iss.problems.join(" · ") : `git ${iss.sha}`,
    };
  }
  const documented = documentedBreakage(entry.product, entry.version);
  if (documented) {
    const measuredVersion = documented.measured === entry.version;
    return {
      ...base,
      state: measuredVersion ? "documented-broken" : "documented-suspect",
      verdict: measuredVersion ? "KURULAMAZ (ölçülmüş)" : "şüpheli (belgelenmiş sınıf)",
      note: measuredVersion ? documented.why : documented.suspect,
    };
  }
  return {
    ...base,
    state: "unmeasured",
    verdict: "ölçülemedi",
    note: gated
      ? "duman koşumu kapalı (--no-run)"
      : "duman kapıları yok: çalıştırmak gerçek kuruluma dokunur (kaldırıcı/runtime/Add-Remove kaydı)",
  };
}

/** Özet sayaçlar. */
export function scanSummary(rows) {
  const count = (state) => rows.filter((row) => row.state === state).length;
  return {
    total: rows.length,
    measuredOk: count("measured-ok"),
    measuredFail: count("measured-fail"),
    staticOk: count("static-ok"),
    staticBroken: count("static-broken"),
    documented: count("documented-broken"),
    suspect: count("documented-suspect"),
    unmeasured: count("unmeasured"),
  };
}

const STATE_ICON = {
  "measured-ok": "✅",
  "measured-fail": "❌",
  "static-ok": "🧾",
  "static-broken": "❌",
  "documented-broken": "❌",
  "documented-suspect": "⚠️",
  unmeasured: "❓",
};

/** Markdown rapor — tek kaynak: satırlar `classifyPackage`ten gelir. */
export function reportMarkdown({ rows, summary, generatedAt = "", root = ROOT } = {}) {
  const label = (row) => `${row.label} ${row.version}`;
  const lines = [
    "# Kurulum paketi taraması",
    "",
    generatedAt ? `Üretim: ${generatedAt}` : "",
    `Arşiv: \`${join("KURULUM_PAKETLERI")}\` · duman kapıları: ${GATED_FROM} ve sonrası`,
    "",
    "| Paket | Boyut | Kanıt | Hüküm | Not |",
    "| --- | --- | --- | --- | --- |",
  ].filter(Boolean);
  const stateText = {
    "measured-ok": "ölçüldü",
    "measured-fail": "ölçüldü",
    "static-ok": "statik",
    "static-broken": "statik",
    "documented-broken": "belge",
    "documented-suspect": "belge",
    unmeasured: "yok",
  };
  for (const row of rows) {
    const where = row.quarantined ? "karantinada · " : "";
    lines.push(
      `| ${label(row)} | ${row.sizeMB.toFixed(1)} MB | ${stateText[row.state] || "?"} | ${
        STATE_ICON[row.state] || ""
      } ${row.verdict} | ${where}${row.note} |`,
    );
  }
  lines.push(
    "",
    "## Özet",
    "",
    `- ölçüldü (kuruldu): **${summary.measuredOk}**`,
    `- ölçüldü (kurulamadı): **${summary.measuredFail}**`,
    `- statik kanıt temiz: **${summary.staticOk}**`,
    `- statik kanıt kırık: **${summary.staticBroken}**`,
    `- belgelenmiş + ölçülmüş kırık: **${summary.documented}**`,
    `- belgelenmiş sınıf (şüpheli, ölçülmedi): **${summary.suspect}**`,
    `- ölçülemedi (güvenli değil): **${summary.unmeasured}**`,
    "",
    "> \"Ölçülemedi\" bir hüküm DEĞİLDİR: o paketler duman kapılarını taşımıyor ve",
    "> çalıştırılmaları gerçek kurulumu kaldırabilir, runtime kurar ve Add/Remove",
    "> kaydını ezer. Ölçmek için izole bir makine/sandbox gerekir.",
    "",
    `Toplam arşiv kökü: \`${root}\``,
    "",
  );
  return lines.join("\n");
}

/* ── Git geçmişinden statik kanıt ────────────────────────── */

/** Git geçmişindeki `.iss` sürümleri → {version: {sha, problems}} */
export function issHistory({ root = ROOT, product }) {
  const definition = PRODUCTS.find((item) => item.key === product);
  if (!definition) return new Map();
  let shas = [];
  try {
    shas = execFileSync("git", ["log", "--format=%H", "--", definition.script], {
      cwd: root,
      encoding: "utf8",
    })
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    return new Map();
  }
  const byVersion = new Map();
  for (const sha of shas) {
    let text = "";
    try {
      text = execFileSync("git", ["show", `${sha}:${definition.script}`], {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      });
    } catch {
      continue;
    }
    const version = /#define\s+MyAppVersion\s+"([\d.]+)"/.exec(text)?.[1];
    if (!version || byVersion.has(version)) continue;
    byVersion.set(version, { sha: sha.slice(0, 7), problems: innoScriptProblems(text) });
  }
  return byVersion;
}

/**
 * Karantina kuralı: arşiv kökünde ALT ÇİZGİYLE başlayan klasörler arşivin
 * parçasıdır (ör. `_kirik-artemis`). Geri çekilen paketler böylece indirme
 * yüzeyinden çıkar ama TARAMADA görünmeye devam eder — kanıt kaybolmaz.
 */
export const ARCHIVE_SUBDIR_PREFIX = "_";

/** Arşivdeki paketler (kök + karantina alt klasörleri, ürün filtresiyle). */
export function archiveEntries({ dir, product = "" } = {}) {
  if (!dir || !existsSync(dir)) return [];
  const roots = [{ path: dir, quarantined: false }];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(ARCHIVE_SUBDIR_PREFIX)) continue;
    const sub = join(dir, name);
    try {
      if (!statSync(sub).isDirectory()) continue;
    } catch {
      continue;
    }
    roots.push({ path: sub, quarantined: true });
  }

  const out = [];
  for (const root of roots) {
    for (const name of readdirSync(root.path)) {
      const parsed = parseInstallerName(name);
      if (!parsed) continue;
      if (product && parsed.product !== product) continue;
      const path = join(root.path, name);
      let size = 0;
      try {
        size = statSync(path).size;
      } catch {
        continue;
      }
      out.push({ ...parsed, name, path, quarantined: root.quarantined, sizeMB: size / (1024 * 1024) });
    }
  }
  return out.sort(
    (a, b) => a.product.localeCompare(b.product) || compareVersions(a.version, b.version),
  );
}

/* ── Koşum ───────────────────────────────────────────────── */

/**
 * Arşivi tarar (ürün filtresiyle) ve satırları döndürür. `run` açıkken duman
 * kapılı paketler gerçekten kurulup kaldırılır; temizlik adımı aynı kuralı
 * okumak için `run:false` ile çağırır (ikinci bir tarama yazma).
 */
/**
 * Arşivi tarar (ürün filtresiyle) ve satırları döndürür. `run` açıkken duman
 * kapılı paketler gerçekten kurulup kaldırılır; `verdicts` verilmezse depodaki
 * sandbox hükümleri okunur (`installerVerify` yazar). Temizlik adımı aynı
 * kuralı okumak için `run:false` ile çağırır (ikinci bir tarama yazma).
 */
export function scanArchive({ dir, product = "", run = true, onRun, verdicts = null } = {}) {
  const entries = archiveEntries({ dir, product });
  const store = verdicts instanceof Map ? verdicts : loadVerdicts({ dir: join(ROOT, "reports", "installer-verify") });
  const history = new Map();
  for (const definition of PRODUCTS) {
    if (product && definition.key !== product) continue;
    history.set(definition.key, issHistory({ root: ROOT, product: definition.key }));
  }
  const rows = [];
  for (const entry of entries) {
    const iss = history.get(entry.product)?.get(entry.version) ?? null;
    // Öncelik: ÖLÇÜM (sandbox hükmü) → duman koşumu → statik → belge.
    let measured = measuredFromVerdict(store.get(verdictKey(entry.product, entry.version)));
    if (!measured && run && isGated(entry.version) && process.platform === "win32") {
      measured = onRun ? onRun(entry) : runSmoke({ version: entry.version, product: entry.product });
    }
    rows.push(classifyPackage({ entry, iss, measured }));
  }
  return { entries, rows };
}

function runSmoke({ version, product }) {
  try {
    const output = execFileSync(
      process.execPath,
      [join(ROOT, "scripts", "installerSmoke.mjs"), "--version", version, "--only", product],
      { cwd: ROOT, encoding: "utf8", timeout: 30 * 60_000 },
    );
    return { ok: true, reason: "", output };
  } catch (error) {
    const text = `${error?.stdout ?? ""}${error?.stderr ?? ""}` || String(error?.message || error);
    const reason = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith("·"))
      .join(" · ");
    return { ok: false, reason: reason || text.trim().slice(-300), output: text };
  }
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/installerScan.mjs [--dir <arşiv>] [--product votex|artemis] [--no-run] [--all] [--strict]\n" +
      "  Arşivdeki setup'ları statik kanıt + (varsa) gerçek kurulumla tarar, raporu\n" +
      "  reports/installer-scan/ altına yazar. Duman kapısı olmayan paketler ÇALIŞTIRILMAZ.",
  );
}

function main() {
  const argv = process.argv.slice(2);
  let dir = join(ROOT, "KURULUM_PAKETLERI");
  let product = "";
  let run = true;
  let strict = false;
  let all = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dir") dir = argv[++i] ?? dir;
    else if (a === "--product") product = (argv[++i] ?? "").toLowerCase();
    else if (a === "--no-run") run = false;
    else if (a === "--strict") strict = true;
    else if (a === "--all") all = true;
    else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  const { entries, rows } = scanArchive({
    dir,
    product,
    run,
    onRun: (entry) => {
      process.stdout.write(`🔎 ${entry.label} ${entry.version} gerçekten kuruluyor... `);
      const measured = runSmoke({ version: entry.version, product: entry.product });
      console.log(measured.ok ? "✅" : "❌");
      return measured;
    },
  });
  if (!entries.length) {
    console.error(`❌ Arşivde paket bulunamadı: ${dir}`);
    process.exit(1);
  }

  const summary = scanSummary(rows);
  const generatedAt = new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  console.log("\n📦 Arşiv taraması");
  // Varsayılan çıktı KISA: 300 satır "ölçülemedi" konsolu boğuyordu; hepsi
  // raporda durur, `--all` konsola da basar.
  const shown = all ? rows : rows.filter((row) => row.state !== "unmeasured");
  for (const row of shown) {
    const size = `${row.sizeMB.toFixed(1)} MB`.padStart(9);
    console.log(
      `  ${STATE_ICON[row.state] || "?"} ${row.label.padEnd(12)} ${row.version.padEnd(8)} ${size}  ${row.verdict}${
        row.note ? ` — ${row.note}` : ""
      }`,
    );
  }
  const hidden = rows.length - shown.length;
  if (hidden > 0) console.log(`  … ${hidden} paket ölçülemedi (ayrıntı raporda; --all ile basılır)`);
  for (const definition of PRODUCTS) {
    if (product && definition.key !== product) continue;
    const gaps = versionGaps(
      entries.filter((entry) => entry.product === definition.key).map((entry) => entry.version),
    );
    if (!gaps.length) continue;
    const head = gaps.slice(0, 8).join(", ");
    console.log(
      `  ℹ️  ${definition.label} arşiv boşlukları (${gaps.length}): ${head}${
        gaps.length > 8 ? ` … +${gaps.length - 8}` : ""
      }`,
    );
  }
  console.log(
    `\nÖzet: ${summary.total} paket · kuruldu ${summary.measuredOk} · kurulamadı ${
      summary.measuredFail + summary.staticBroken + summary.documented
    } · şüpheli ${summary.suspect} · statik temiz ${summary.staticOk} · ölçülemedi ${summary.unmeasured}`,
  );
  const sandbox = verdictSummary(
    loadVerdicts({ dir: join(ROOT, "reports", "installer-verify") }),
  );
  if (sandbox.total) {
    console.log(
      `   sandbox ölçümü: ${sandbox.total} paket (kuruldu ${sandbox.ok} · kurulamadı ${sandbox.fail})` +
        (summary.suspect ? ` · şüpheli kalan ${summary.suspect} → node scripts/installerVerify.mjs --run` : ""),
    );
  } else if (summary.suspect) {
    console.log(`   şüpheli ${summary.suspect} paket ölçülmedi → node scripts/installerVerify.mjs --run`);
  }

  const reportDir = join(ROOT, "reports", "installer-scan");
  mkdirSync(reportDir, { recursive: true });
  const markdownPath = join(reportDir, "latest.md");
  const jsonPath = join(reportDir, "latest.json");
  writeFileSync(markdownPath, reportMarkdown({ rows, summary, generatedAt }), "utf-8");
  writeFileSync(
    jsonPath,
    `${JSON.stringify({ generatedAt, gatedFrom: GATED_FROM, summary, rows }, null, 2)}\n`,
    "utf-8",
  );
  console.log(`\n📄 rapor: ${markdownPath}\n📄 json:  ${jsonPath}`);

  if (strict && (summary.unmeasured || summary.measuredFail || summary.staticBroken)) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur.
 */
export const REPORT_PATHS = [
  "reports/installer-scan/latest.md",
];
