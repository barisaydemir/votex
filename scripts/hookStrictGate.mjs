#!/usr/bin/env node
/**
 * hookStrictGate.mjs — TEK KOMUTLUK sıkı hook kapısı (`npm run test:hooks:strict`).
 *
 * Neden var?
 *   1.–16. turlardaki kanıt elle kuruluyordu: arka planda 20 yakıcı (`node -e`
 *   boş döngü) başlat, hemen `npx vitest run <8 dosya> --hookTimeout=50` koş,
 *   yakıcıları öldür. Adımlar sırayla ve elle yapıldığı için unutulabilir;
 *   yakıcılar unutulursa makine dakikalarca boşa yanar. Bu betik o diziyi tek
 *   komuta indirir ve çıkış kodunu vitest'ten AYNEN taşır.
 *
 * Ne ölçer?
 *   Hook süresi. `vitest.config.js`te `hookTimeout` 30 s'dir ve yük altında
 *   hook'a binen bir `await import()`u yutmaz; sıkı küme o yüzden dar bir
 *   `--hookTimeout` ile koşulur. Ölçülen tabanlar (rapor §14.4, §15.2):
 *   sıkı küme 8 dosya · H=50 · tüm paket · H=1000.
 *
 * Yakıcı sayısı ARTIK SABİT DEĞİL (2026-12-07): hedef TOPLAM yük =
 * çekirdek × `burnerLoadFactor`; çalışmadan önce dış yük ölçülür ve düşülür
 * (`resolveBurners`). Faktör VARSAYIM DEĞİL: `hookBurnerSweep.mjs` 0–20
 * yakıcıyı tek tek koştu, hepsi yeşil kaldı; kanıtlanan en yüksek toplam yük
 * 28,1 (12 çekirdek) → faktör 28,1/12 = 2,3417. Kanıt: `BURNER_BAND_EVIDENCE`
 * + `reports/hook-yakici-supurme.md`.
 *
 * Kullanım:
 *   npm run test:hooks:strict                  ← sıkı küme, H=50, yakıcı çekirdeğe göre
 *   npm run test:hooks:strict -- --full        ← tüm paket, H=1000 (KAPI)
 *   node scripts/hookStrictGate.mjs --burners=0 --hook-timeout=300
 *   node scripts/hookStrictGate.mjs --dry-run  ← planı bas, hiçbir şey koşturma
 *
 * Sınır: yakıcı yükü YAPAYDIR (boş döngü). Bu kapı "hook X saniye sürüyor"
 * demez; sıkı sınırın altında kaldığını söyler.
 *
 * Enstrümantasyon (2026-12-07): her koşumda hook süreleri dosya+hook başına
 * kaydedilir (`scripts/hookTimingSetup.mjs`, worker içi) ve koşum sonunda
 * p50/p95 + H sınırına kalan pay basılır (`--no-timings` kapatır). Ölçüm
 * worker'da alınır: reporter olayları throttle'lu geldiği için ana süreçte
 * ölçüm 0/aşırı iki modlu çıkıyordu (p50 0,0 · p95 201,9 ms); o yol bırakıldı.
 *
 * `--full` de KAPIDIR: yük altındaki 5 s'lik `testTimeout` dalgalanmasının iki
 * kök nedeni düzeltildi (rapor §18): test gövdelerindeki `await import`lar
 * COLLECT'e alındı ve `dtaRead` sondası hook'tan çıkarıldı. 2026-12-07'de 20
 * yakıcıyla ardışık iki koşum exit 0 (timeout 0, hata 0) — o ölçüm SABİT 20
 * yakıcı rejimindeydi; güncel rejim `resolveBurners` (bkz. yukarıdaki ölçüm).
 */
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { TIMINGS_ENV, formatRowLine, parseTimings, summarize } from "./hookTimingReport.mjs";

const ROOT = join(import.meta.dirname, "..");

/** vitest'in kendi giriş noktası — `npx`/kabuk yolu kullanmıyoruz. */
export const VITEST_ENTRY = join(ROOT, "node_modules", "vitest", "vitest.mjs");

/**
 * Sıkı küme: 7 hibrit preload dosyası + `analysisContract` (rapor §15.2).
 * Sıra rapordaki tablo sırasıdır; en hızlısı başta.
 */
export const STRICT_FILES = [
  "ui/hybrid/__tests__/worldSwitchVisibility.test.js",
  "ui/app/__tests__/analysisContract.test.js",
  "ui/hybrid/__tests__/supportPeakFocus.test.js",
  "ui/hybrid/__tests__/depthLayerFocus.test.js",
  "ui/hybrid/__tests__/analysisInvalidation.test.js",
  "ui/hybrid/__tests__/hybridVerdicts.test.js",
  "ui/hybrid/__tests__/objectListScope.test.js",
  "ui/hybrid/__tests__/supportHeatView.test.js",
];

/**
 * YAKICI BANTI KANITI (ölçüldü 2026-12-07, `node scripts/hookBurnerSweep.mjs`).
 *
 * Sıkı küme · H=50 · 12 mantıksal çekirdek · 0'dan 20'ye her yakıcı sayısı
 * bir kez koşuldu (her koşumdan önce/sonra dış yük örneklendi).
 *
 * | Yakıcı | Dış yük | Toplam | Süre | Sonuç |
 * |---:|---:|---:|---:|---|
 * | 0 | 5,2 | 5,2 | 6,7 s | YEŞİL |
 * | 8 | 4,6 | 12,6 | 13,1 s | YEŞİL |
 * | 16 | 4,5 | 20,5 | 20,1 s | YEŞİL |
 * | 20 | 8,1 | 28,1 | 24,7 s | YEŞİL |
 *
 * 0–20'nin TAMAMI yeşil; kırmızı sınır bu aralıkta YOK. En yüksek kanıtlanmış
 * toplam yük 28,1 → faktör 28,1/12 = 2,3417. Genişletme koşumları (20/36/40/44
 * ×3) de yeşil kaldı; 20 tekrarında toplam 32,0 yeşil → 28 hedefi kanıtın
 * İÇİNDE, kenarda değil. İlk geçişteki 36/44/48 kırmızılarının hook timeout'u
 * ve failed test'i 0'dı (süreç düzeyi arıza), bu yüzden sınır kanıtı sayılmadı.
 * Ayrıntı + ham tablo: `reports/hook-yakici-supurme.md`.
 */
export const BURNER_BAND_EVIDENCE = Object.freeze({
  measuredAt: "2026-12-07",
  cores: 12,
  hookTimeout: 50,
  fromBurners: 0,
  toBurners: 20,
  greenMaxBurners: 20,
  greenMaxTotalLoad: 28.1,
  redFromBurners: null,
  source: "reports/hook-yakici-supurme.md",
});

/** Kanıt → formül. Eksik/geçersiz kanıtta null döner; sessiz varsayılan yok. */
export function deriveBurnerLoadFactor({ greenMaxTotalLoad, cores } = BURNER_BAND_EVIDENCE) {
  if (!Number.isFinite(greenMaxTotalLoad) || !Number.isFinite(cores) || cores <= 0) return null;
  return greenMaxTotalLoad / cores;
}

export const BURNER_LOAD_FACTOR = deriveBurnerLoadFactor(BURNER_BAND_EVIDENCE);
if (BURNER_LOAD_FACTOR === null) {
  throw new Error("hookStrictGate: yakıcı bandı kanıtı geçersiz (greenMaxTotalLoad/cores)");
}

export const DEFAULTS = {
  /**
   * Hedef TOPLAM yük = çekirdek × bu faktör. Yakıcı = hedef − ölçülen dış yük.
   * Değer `BURNER_BAND_EVIDENCE`ten TÜRETİLİR (yukarıdaki ölçüm); elle
   * değiştirme, önce `hookBurnerSweep.mjs` ile kanıtı yenile.
   */
  burnerLoadFactor: BURNER_LOAD_FACTOR,
  burners: null,
  burnMs: 120_000,
  strictHookTimeout: 50,
  fullHookTimeout: 1_000,
  /** Yakıcılar başladıktan sonra vitest'e ne kadar sonra girilir. */
  warmupMs: 600,
  /** Öldürme sonrası çıkışlarını bekleme sınırı. */
  stopTimeoutMs: 3_000,
  /** Dış yük örnekleme penceresi (iki `os.cpus()` anlık görüntüsü arası). */
  busySampleMs: 250,
};

const USAGE = `kullanım: node scripts/hookStrictGate.mjs [seçenekler]

  --full                tüm paketi koş (varsayılan: 8 dosyalık sıkı küme)
  --hook-timeout=MS     vitest --hookTimeout (sıkı küme 50, --full 1000)
  --burners=N           eşzamanlı yakıcı sayısı (varsayılan: çekirdeğe göre,
                        dış yük düşülür; 12 çekirdek boşken 28)
  --burn-ms=MS          her yakıcının yanma süresi (varsayılan 120000)
  --timings-out=DOSYA   hook sürelerini bu JSONL dosyasına yaz (varsayılan: geçici dosya)
  --no-timings          hook süre enstrümantasyonunu kapat (yalnız yeşil/kırmızı)
  --dry-run             planı bas, süreç başlatma
  --help`;

const int = (value, fallback, label) => {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`${label} negatif olmayan tam sayı olmalı (verilen: ${value})`);
  }
  return number;
};

/**
 * Bayrakları planda çözer. Hata fırlatır — çağıran çıkış koduna çevirir.
 * @param {string[]} argv
 * @returns {{full:boolean, hookTimeout:number, burners:number, burnMs:number, dryRun:boolean, files:string[]}}
 */
/**
 * Yakıcı sayısını çözer. TEK kural: hedef TOPLAM yük `çekirdek × burnerLoadFactor`
 * (= çekirdek sayısı), dışarıda MEŞGUL görünen çekirdek sayısı düşülür; alt sınır 0.
 * Böylece kapının makineye uyguladığı toplam baskı çekirdek sayısında sabitlenir:
 * dış yük arttıkça yakıcı azalır (tamamen meşgul makinede 0 — baskıyı dış yük taşır),
 * test süreleri aynı bantta kalır.
 *
 * @param {{cores:number, busyCores?:number, explicit?:number|null}} options
 * @returns {number}
 */
export function resolveBurners({ cores, busyCores = 0, explicit = null }) {
  if (explicit !== null && explicit !== undefined) return explicit;
  const target = Math.max(0, Math.round(Math.max(1, cores) * DEFAULTS.burnerLoadFactor));
  const busy = Math.max(0, Math.round(Number(busyCores) || 0));
  return Math.max(0, target - busy);
}

/**
 * Dış yükü ÖLÇER: iki `os.cpus()` anlık görüntüsünün farkından meşgul
 * çekirdek sayısı (idle olmayan pay). `loadavg` Windows'ta 0 döndüğü için
 * onu kullanmayız — ölçüm taşınabilir. `wait` enjekte edilebilir (test).
 *
 * @param {{sampleMs?:number, wait?:(ms:number)=>Promise<void>}} [options]
 * @returns {Promise<number>} meşgul çekirdek (kesirli; 0…cores)
 */
export async function sampleBusyCores({
  sampleMs = DEFAULTS.busySampleMs,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const before = os.cpus();
  await wait(sampleMs);
  const after = os.cpus();
  let busy = 0;
  const count = Math.min(before.length, after.length);
  for (let i = 0; i < count; i += 1) {
    const b = before[i].times;
    const a = after[i].times;
    const total = (a.user + a.nice + a.sys + a.irq + a.idle) - (b.user + b.nice + b.sys + b.irq + b.idle);
    if (total <= 0) continue;
    busy += 1 - (a.idle - b.idle) / total;
  }
  return busy;
}

export function parseArgs(argv = [], { cores = os.cpus().length } = {}) {
  const plan = {
    full: false,
    hookTimeout: null,
    burners: resolveBurners({ cores }),
    /** `--burners=N` verilmediyse runGate dış yükü ölçüp yeniden çözer. */
    burnersAuto: true,
    burnMs: DEFAULTS.burnMs,
    dryRun: false,
    files: [],
    /** Hook süre enstrümantasyonu (dosya/hook p50-p95 + H payı) varsayılan AÇIK. */
    timings: true,
    timingsOut: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--full") { plan.full = true; continue; }
    if (arg === "--dry-run") { plan.dryRun = true; continue; }
    if (arg === "--no-timings") { plan.timings = false; continue; }
    if (arg.startsWith("--timings-out=")) {
      const value = arg.slice("--timings-out=".length);
      if (!value) throw new Error("--timings-out boş olamaz");
      plan.timingsOut = value;
      continue;
    }
    if (arg === "--help" || arg === "-h") { plan.help = true; continue; }
    if (arg.startsWith("--hook-timeout=")) {
      plan.hookTimeout = int(arg.slice("--hook-timeout=".length), null, "--hook-timeout");
      continue;
    }
    if (arg.startsWith("--burners=")) {
      plan.burners = int(arg.slice("--burners=".length), null, "--burners");
      plan.burnersAuto = false;
      continue;
    }
    if (arg.startsWith("--burn-ms=")) {
      plan.burnMs = int(arg.slice("--burn-ms=".length), null, "--burn-ms");
      continue;
    }
    throw new Error(`tanınmayan argüman: ${arg}`);
  }

  if (plan.hookTimeout === null) {
    plan.hookTimeout = plan.full ? DEFAULTS.fullHookTimeout : DEFAULTS.strictHookTimeout;
  }
  plan.files = plan.full ? [] : [...STRICT_FILES];
  return plan;
}

/** Sınır argümanları — eşik semantiği burada; testler bunu doğrular. */
export function vitestArgs(plan) {
  return ["run", ...plan.files, `--hookTimeout=${plan.hookTimeout}`];
}

/** Enstrümantasyonun yazacağı dosya; verilmediyse PID+saat ile geçici yol. */
export function resolveTimingsOut(plan, { now = Date.now } = {}) {
  if (!plan.timings) return null;
  if (plan.timingsOut) return plan.timingsOut;
  return join(os.tmpdir(), `votex-hook-timings-${process.pid}-${now()}.jsonl`);
}

/** Yakıcı komutu: boş CPU döngüsü (I/O yok, ağ yok). */
export function burnerCommand(burnMs) {
  return [process.execPath, ["-e", `const end=Date.now()+${burnMs};while(Date.now()<end){}`]];
}

export function planSummary(plan) {
  const scope = plan.full ? "tüm paket" : `${plan.files.length} dosya (sıkı küme)`;
  return `sıkı hook kapısı: ${scope} · hookTimeout ${plan.hookTimeout} ms · ${plan.burners} yakıcı (${plan.burnMs} ms)`;
}

const sleep = (ms, wait) => wait(ms);

/**
 * Kapıyı koşar. `spawnFn` ve `wait` enjekte edilebilir: testler gerçek yük
 * başlatmadan çıkış kodu taşıma ve yakıcı temizliği sözleşmesini ölçer.
 *
 * @param {object} options
 * @param {ReturnType<typeof parseArgs>} options.plan
 * @param {Function} [options.spawnFn]
 * @param {Function} [options.sampleFn] dış yük örnekleyicisi (test enjekte eder)
 * @param {(ms:number)=>Promise<void>} [options.wait]
 * @param {(line:string)=>void} [options.log]
 * @param {()=>number} [options.now]
 * @returns {Promise<number>} vitest'in çıkış kodu (başlatılamazsa 1)
 */
export async function runGate({
  plan,
  spawnFn = spawn,
  sampleFn = sampleBusyCores,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = (line) => console.log(line),
  now = Date.now,
}) {
  if (plan.dryRun) {
    log(planSummary(plan));
    if (plan.burnersAuto) log("yakıcı: çalışırken dış yük ölçülüp düşülecek (dry-run ölçmez)");
    log(`vitest: ${[VITEST_ENTRY, ...vitestArgs(plan)].join(" ")}`);
    if (plan.timings) log(`hook süreleri: ${resolveTimingsOut(plan, { now })} (JSONL)`);
    return 0;
  }

  const started = now();
  const burners = [];
  let code = 1;
  let failure = null;
  let effective = plan;
  const timingsOut = resolveTimingsOut(plan, { now });
  // Önceki koşumdan kalan dosya karışmasın: temiz başla.
  if (timingsOut) rmSync(timingsOut, { force: true });

  try {
    // Dış yükü ÖLÇ, yakıcıyı ona göre çöz: toplam baskı (yakıcı + dış yük)
    // sabit kalır. Açık `--burners=N` verildiyse ölçüm yapılmaz.
    if (plan.burnersAuto) {
      const busy = await sampleFn({ wait });
      const cores = os.cpus().length;
      const resolved = resolveBurners({ cores, busyCores: busy });
      effective = { ...plan, burners: resolved };
      log(
        `dış yük: ${String(busy.toFixed(1)).replace(".", ",")}/${cores} çekirdek meşgul → ` +
          `${resolved} yakıcı (hedef toplam ${Math.max(0, Math.round(cores * DEFAULTS.burnerLoadFactor))})`,
      );
    }

    const [command, args] = burnerCommand(plan.burnMs);
    for (let i = 0; i < effective.burners; i += 1) {
      const child = spawnFn(command, args, { stdio: "ignore", windowsHide: true });
      child.on?.("error", () => {});
      burners.push(child);
    }
    if (burners.length > 0) await sleep(DEFAULTS.warmupMs, wait);

    code = await new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const child = spawnFn(
        process.execPath,
        [VITEST_ENTRY, ...vitestArgs(effective)],
        {
          cwd: ROOT,
          stdio: "inherit",
          windowsHide: true,
          env: timingsOut ? { ...process.env, [TIMINGS_ENV]: timingsOut } : process.env,
        },
      );
      child.on("error", () => finish(1));
      child.on("exit", (exitCode) => finish(exitCode ?? 1));
      child.on("close", (exitCode) => finish(exitCode ?? 1));
    });
  } catch (error) {
    failure = error;
    code = 1;
  } finally {
    const stopped = await stopBurners(burners, wait);
    const seconds = ((now() - started) / 1000).toFixed(2).replace(".", ",");
    log(planSummary(effective));
    if (failure) log(`hata: ${failure.message}`);
    if (plan.full && code !== 0) {
      log("not: --full kapısı tüm paketi yük altında koşar (H=1000); kırmızıysa gerçek bir sınır aşılmıştır.");
    }
    log(`yakıcılar durduruldu: ${stopped}/${burners.length}`);
    if (timingsOut) logHookTimings({ log, file: timingsOut, limit: effective.hookTimeout, full: effective.full });
    log(`sonuç: ${code === 0 ? "YEŞİL" : "KIRMIZI"} · çıkış ${code} · ${seconds} s`);
  }

  return code;
}

/**
 * Koşumun hook süre kayıtlarını özetler: dosya+hook başına n/p50/p95/max ve
 * H sınırına kalan pay (H − p95). Kayıt yoksa sessizce geçmez, nedenini söyler.
 */
function logHookTimings({ log, file, limit, full }) {
  let parsed;
  try {
    parsed = parseTimings(readFileSync(file, "utf8"));
  } catch {
    log(`hook süreleri: kayıt dosyası okunamadı (${file})`);
    return;
  }
  if (parsed.records.length === 0) {
    log(`hook süreleri: kayıt yok (${file})`);
    return;
  }
  const summary = summarize(parsed.records, { limit });
  const skipped = parsed.skipped ? ` · ${parsed.skipped} bozuk satır atlandı` : "";
  log(`hook süreleri: ${summary.count} kayıt · ${summary.files} dosya · H=${limit} ms${skipped}`);
  for (const row of summary.byHook) {
    log(
      `  ${row.hook}: n=${row.count} · p50 ${row.p50.toFixed(1).replace(".", ",")} ms · ` +
        `p95 ${row.p95.toFixed(1).replace(".", ",")} ms · max ${row.max.toFixed(1).replace(".", ",")} ms · ` +
        `pay(p95) ${row.headroomP95.toFixed(1).replace(".", ",")} ms`,
    );
  }
  const maxRows = full ? 10 : 40;
  for (const row of summary.rows.slice(0, maxRows)) log(`  ${formatRowLine(row)}`);
  if (summary.rows.length > maxRows) {
    log(
      `  … ${summary.rows.length - maxRows} satır daha · tam tablo: ` +
        `node scripts/hookTimingReport.mjs --limit=${limit} --top=${summary.rows.length} "${file}"`,
    );
  } else if (!full) {
    log(`  tam tablo: node scripts/hookTimingReport.mjs --limit=${limit} "${file}"`);
  }
}

/** Her yakıcıyı öldürür ve çıkışını bekler (asılı kalan olursa saymaz). */
async function stopBurners(children, wait) {
  if (children.length === 0) return 0;
  const exits = children.map(
    (child) =>
      new Promise((resolve) => {
        let done = false;
        const settle = () => { if (!done) { done = true; resolve(true); } };
        child.once?.("exit", settle);
        child.once?.("error", settle);
        try { child.kill(); } catch { settle(); }
        wait(DEFAULTS.stopTimeoutMs).then(() => settle());
      }),
  );
  const results = await Promise.all(exits);
  return results.filter(Boolean).length;
}

async function main(argv) {
  let plan;
  try {
    plan = parseArgs(argv);
  } catch (error) {
    console.error(`hookStrictGate: ${error.message}`);
    console.error(USAGE);
    return 2;
  }
  if (plan.help) {
    console.log(USAGE);
    return 0;
  }
  return runGate({ plan });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
