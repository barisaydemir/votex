/**
 * KAPI — hook gövdelerinde dinamik `import()` ve alt süreç çağrısı kalmaz.
 *
 * Neden: vitest'te `hookTimeout` ayrı bir sınırdır (bu depoda 30 s). Hook
 * gövdesinde kalan bir `await import()` yükü hook süresine yazar; tek başına
 * hızlı geçen dosya 512 dosyalık paralel koşuda kırmızı yanar ve suçlu
 * dosya ancak zaman aşımı metninden anlaşılır. Bu kapı aynı hatayı ZAMANSIZ
 * yakalar: kaynak metni ayrıştırır, `beforeAll/beforeEach/afterAll/afterEach`
 * gövdesinde `import()` görürse dosya:satır ile kırmızı yanar.
 *
 * Ölçülen iddialar:
 *  - Paketteki hiçbir test hook gövdesinde `import()` yok (awaited ya da değil).
 *  - Tarama gerçekten paketin tamamını görür (dosya ve hook sayısı tabanı).
 *  - Dedektör bilinen kötü örneği yakalar, hook dışındaki ön yüklemeyi
 *    yakalamaz (kapı sessizce körleşemez).
 *
 * Sınır: hook içinden ÇAĞRILAN yardımcı fonksiyonun gövdesindeki import bu
 * kapının konusu değildir (bkz. rapor §16) — orada import COLLECT aşamasında
 * çözülür; hook yalnız önbellekten okur.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// Vite'ın kendi bağımlılığı: gerçek ESTree (start/end ofsetleriyle).
import { parseAst } from "rollup/parseAst";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** vitest.config.js `exclude` ile aynı küme + derleme çıktıları. */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "yama",
  "modules",
  "dist",
  "dist-artemis",
  "target",
  "tmp",
]);

/** vitest.config.js'te kapsam dışı bırakılmış üç eski protokol testi. */
const SKIP_FILES = new Set([
  "scripts/axisCalibration.test.js",
  "scripts/columnClaim.test.js",
  "scripts/deviceIdentityTest.test.js",
]);

const HOOK_NAMES = new Set(["beforeAll", "beforeEach", "afterAll", "afterEach"]);
const SUITE_NAMES = new Set(["describe", "it", "test", "suite"]);
/** Hook içinde alt süreç başlatan çağrılar: süreleri de hook'a yazar. */
const PROCESS_NAMES = new Set(["spawnSync", "execSync", "execFileSync", "spawn", "execFile"]);

const toPosix = (path) => path.split(sep).join("/");
const lineAt = (source, offset) => source.slice(0, offset).split("\n").length;

function calleeName(callee) {
  if (!callee) return null;
  if (callee.type === "Identifier") return callee.name;
  if (callee.type === "MemberExpression" && !callee.computed) return callee.property?.name ?? null;
  return null;
}

function callbackOf(node) {
  return (node.arguments ?? []).find(
    (arg) =>
      arg &&
      (arg.type === "FunctionExpression" ||
        arg.type === "ArrowFunctionExpression" ||
        arg.type === "FunctionDeclaration"),
  );
}

/**
 * Bir kaynağı ayrıştırır ve iki listeyi döndürür:
 *  - `hooks`: her hook çağrısı ve gövdesinde bulunan `import()`lar
 *  - `outside`: hook dışındaki `import()`lar (envanter; ön yükleme deseni)
 */
function scanSource(source) {
  const hooks = [];
  const outside = [];
  const ast = parseAst(source);

  visit(ast, { titles: [], hook: null, inTest: false }, null);

  function visit(node, ctx, parent) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child, ctx, parent);
      return;
    }
    if (!node || typeof node !== "object" || !node.type) return;

    if (node.type === "ImportExpression") {
      const entry = {
        line: lineAt(source, node.start),
        awaited: parent?.type === "AwaitExpression",
        inTest: ctx.inTest,
        titles: ctx.titles,
      };
      if (ctx.hook) ctx.hook.imports.push(entry);
      else outside.push(entry);
      for (const key of Object.keys(node)) {
        if (key === "loc" || key === "range") continue;
        const value = node[key];
        if (value && typeof value === "object") visit(value, ctx, node);
      }
      return;
    }

    if (node.type === "CallExpression") {
      const name = calleeName(node.callee);
      if (SUITE_NAMES.has(name)) {
        const first = node.arguments?.[0];
        const title =
          first?.type === "Literal" && typeof first.value === "string" ? first.value : "";
        const titles = title ? [...ctx.titles, title] : ctx.titles;
        const inTest = ctx.inTest || name === "it" || name === "test";
        for (const arg of node.arguments ?? []) visit(arg, { ...ctx, titles, inTest }, node);
        return;
      }
      if (ctx.hook && PROCESS_NAMES.has(name)) {
        ctx.hook.processes.push({ line: lineAt(source, node.start), name });
      }
      if (HOOK_NAMES.has(name)) {
        const callback = callbackOf(node);
        if (callback) {
          const hook = { name, titles: ctx.titles, imports: [], processes: [] };
          hooks.push(hook);
          visit(callback, { ...ctx, hook }, node);
        }
        return;
      }
    }

    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "range") continue;
      const value = node[key];
      if (value && typeof value === "object") visit(value, ctx, node);
    }
  }

  return { hooks, outside };
}

function collectTestFiles(dir = ROOT, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collectTestFiles(join(dir, entry.name), out);
      continue;
    }
    if (!/\.test\.(js|mjs|cjs)$/.test(entry.name)) continue;
    const rel = toPosix(relative(ROOT, join(dir, entry.name)));
    if (SKIP_FILES.has(rel)) continue;
    out.push({ rel, path: join(dir, entry.name) });
  }
  return out;
}

const FILES = collectTestFiles();
const SCANNED = FILES.map(({ rel, path }) => ({ rel, ...scanSource(readFileSync(path, "utf8")) }));
const HOOK_TOTAL = SCANNED.reduce((sum, file) => sum + file.hooks.length, 0);
const OUTSIDE = SCANNED.flatMap((file) =>
  file.outside.map(
    (entry) =>
      `${file.rel}:${entry.line} — ${entry.inTest ? "test gövdesi" : "modül gövdesi"}` +
      `${entry.awaited ? "" : " · await'sız"}`,
  ),
);

/** Kırmızı çıktısı doğrudan dosya:satır söyler. */
function describeViolations(file) {
  return file.hooks.flatMap((hook) =>
    hook.imports.map(
      (entry) =>
        `${file.rel}:${entry.line} — ${hook.name} gövdesinde ` +
        `${entry.awaited ? "await import()" : "import()"} ` +
        `(${hook.titles.slice(-1)[0] || "başlıksız"})`,
    ),
  );
}

/** Hook gövdesindeki alt süreç çağrısı (süresi de hook'a yazar). */
function describeProcessViolations(file) {
  return file.hooks.flatMap((hook) =>
    hook.processes.map(
      (entry) => `${file.rel}:${entry.line} — ${hook.name} gövdesinde ${entry.name}()`,
    ),
  );
}

const VIOLATIONS = SCANNED.flatMap(describeViolations);
const PROCESS_VIOLATIONS = SCANNED.flatMap(describeProcessViolations);

/**
 * Yük altında 5 s'lik `testTimeout`a vuran dosyalar (rapor §18): modülleri
 * COLLECT'te çözülür. Bu liste kapıdır — import test gövdesine geri konursa
 * (ya da modül ön yüklemesi kaldırılırsa) test kırmızı yanar.
 */
const PRELOADED_UNDER_LOAD = [
  "ui/app/__tests__/railTransition.test.js",
  "ui/ui/__tests__/legacyIntelWiring.test.js",
];

it("yük altında sınırı aşan dosyalar modüllerini COLLECT'te çözer", () => {
  const problems = [];
  for (const rel of PRELOADED_UNDER_LOAD) {
    const file = SCANNED.find((entry) => entry.rel === rel);
    if (!file) {
      problems.push(`${rel} taranmadı`);
      continue;
    }
    const inTest = file.outside.filter((entry) => entry.inTest);
    if (inTest.length > 0) {
      problems.push(`${rel}:${inTest[0].line} test gövdesinde import()`);
    }
    if (!file.outside.some((entry) => !entry.inTest && entry.awaited)) {
      problems.push(`${rel} modül gövdesinde await import yok`);
    }
  }
  expect(problems).toEqual([]);
});

/**
 * Test gövdesinde kalması GEREKÇELİ tek import: `dtaChatPanel` modülün
 * yüklenme anındaki yan etkisini ölçer (kayıtlı profili siler); COLLECT'e
 * alınırsa ölçülen şey ortadan kalkar (rapor §19).
 */
const TEST_BODY_ALLOW = new Set(["ui/ui/__tests__/dtaChatPanel.test.js"]);

it("test gövdesinde yalnız belgelenmiş istisna import taşır", () => {
  const stray = SCANNED.flatMap((file) =>
    file.outside
      .filter((entry) => entry.inTest && !TEST_BODY_ALLOW.has(file.rel))
      .map((entry) => `${file.rel}:${entry.line}`),
  );
  expect(stray).toEqual([]);
});

it("hook dışındaki dinamik import envanteri basılır (ön yükleme deseni)", () => {
  // Envanter bilinçli olarak ASSERT edilmez: hook dışındaki import'lar
  // testTimeout'a yazar, hook'a değil. Liste rapora ve gözden geçirmeye girer.
  console.log(`hook dışı dinamik import: ${OUTSIDE.length}`);
  console.log(`  yük altında ön yüklenen dosya: ${PRELOADED_UNDER_LOAD.length}`);
  console.log(`  test gövdesinde: ${OUTSIDE.filter((line) => line.includes("test gövdesi")).length}`);
  console.log(`  modül gövdesinde: ${OUTSIDE.filter((line) => line.includes("modül gövdesi")).length}`);
  for (const line of OUTSIDE) console.log(`  ${line}`);
  expect(OUTSIDE).toBeInstanceOf(Array);
});

describe("hook ön yükleme kapısı", () => {
  it("paketteki hiçbir hook gövdesinde dinamik import yok", () => {
    expect(VIOLATIONS).toEqual([]);
  });

  it("paketteki hiçbir hook gövdesinde alt süreç çağrısı yok", () => {
    // `scripts/dtaRead.test.js` sondayı `beforeAll` içinde çalıştırıyordu: 20
    // yakıcı yükünde `Hook timed out in 1000ms` (rapor §18). COLLECT'e alındı.
    expect(PROCESS_VIOLATIONS).toEqual([]);
  });

  it("tarama paketin tamamını görür (kapı boş kümede yeşil yanamaz)", () => {
    // Tabanlar bilinçli olarak gerçek sayının altında: dosya silinmesi değil,
    // tarayıcının körleşmesi (yanlış ROOT, bozuk exclude) yakalanır.
    // 2026-12-07: 536 dosya, 162 hook.
    expect(FILES.length).toBeGreaterThanOrEqual(500);
    expect(HOOK_TOTAL).toBeGreaterThanOrEqual(150);
  });

  it("dedektör kötü örneği yakalar, hook dışı ön yüklemeyi yakalamaz", () => {
    const bad = [
      'describe("d", () => {',
      '  beforeEach(async () => { await import("./x.js"); });',
      '  afterAll(() => { import("./y.js"); });',
      '  it("t", async () => { await import("./z.js"); });',
      "});",
    ].join("\n");
    const found = scanSource(bad);
    expect(found.hooks.map((hook) => hook.name)).toEqual(["beforeEach", "afterAll"]);
    expect(found.hooks.flatMap((hook) => hook.imports.map((entry) => entry.line))).toEqual([2, 3]);
    expect(found.hooks.flatMap((hook) => hook.imports.map((entry) => entry.awaited))).toEqual([
      true,
      false,
    ]);
    // Test gövdesindeki import hook ihlali SAYILMAZ, envantere düşer.
    expect(found.outside.map((entry) => entry.line)).toEqual([4]);
    expect(found.hooks[0].titles).toEqual(["d"]);

    const good = [
      'const panel = await import("./x.js");',
      "beforeEach(() => { panel.reset(); });",
      "afterEach(async () => { await flush(); });",
    ].join("\n");
    const clean = scanSource(good);
    expect(clean.hooks).toHaveLength(2);
    expect(clean.hooks.flatMap((hook) => hook.imports)).toEqual([]);
    expect(clean.outside.map((entry) => entry.line)).toEqual([1]);

    // Alt süreç kuralı da kendi kendini sınar: hook içindeki spawnSync yakalanır.
    const spawning = [
      'beforeAll(() => { spawnSync("python", ["-c", "1"]); });',
      'it("t", () => { execSync("git rev-parse HEAD"); });',
    ].join("\n");
    const spawnScan = scanSource(spawning);
    expect(spawnScan.hooks.flatMap((hook) => hook.processes.map((entry) => entry.line))).toEqual([1]);
    expect(spawnScan.hooks[0].processes[0].name).toBe("spawnSync");
  });
});
