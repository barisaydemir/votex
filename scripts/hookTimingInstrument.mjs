/**
 * WORKER İÇİ HOOK SÜRE ENSTRÜMANTASYONU — saf yardımcılar (yan etki yok).
 *
 * Neden worker içinde? Vitest'in reporter `onHookStart`/`onHookEnd` olayları
 * ana sürece THROTTLE'lu görev güncellemeleriyle geliyor: iki olay çoğu zaman
 * aynı pakette ulaşıyor (ölçüm 0 ms) ya da paket sınırı aralarına düşüyor
 * (ölçüm 100–370 ms). İlk denemede p50 0,0 / p95 201,9 ms gibi iki modlu ve
 * YANLIŞ bir dağılım çıktı; H=50 koşumu yeşilken "pay −152 ms" görünüyordu.
 * Bu yüzden ölçüm, hook'un gerçekten koştuğu worker sürecinde, kayıtlı hook
 * fonksiyonunun etrafı sarılarak yapılır.
 *
 * Kapsam: `installHookTiming` (bkz. hookTimingSetup.mjs) dosya düzeyinde bir
 * `beforeAll` ile koleksiyon BİTTİKTEN sonra ağacı gezer ve `getHooks(suite)`
 * içindeki hook fonksiyonlarını yerinde sarar. Runner hook listesini her
 * çağrıda okuduğu için sarma sonraki testlerde etkilidir.
 *
 * Sınır: süre `withTimeout` sarmalayıcısının DIŞINDAN ölçülür; Vitest'in kendi
 * zamanlayıcı kontrolü (mikrosaniye düzeyi) ölçüme dahildir → pay hafif
 * kötümser. Ölçüm duvar saatidir.
 *
 * SAHTE ZAMANLAYICI TUZAĞI (ölçüldü): testlerdeki `vi.useFakeTimers()` hem
 * `performance.now`u hem `process.hrtime`ı taklit ediyor; ilk sürümde hook
 * süreleri −3,6 s ile +18,5 s arasında sıçradı (8 negatif kayıt). Bu yüzden
 * saat, modül yüklenirken (henüz sahte zamanlayıcı yokken) bağlanır ve hook
 * ölçümünde yalnız o bağlı gerçek saat kullanılır.
 */
import { appendFileSync } from "node:fs";

const hrtimeNs =
  typeof process?.hrtime?.bigint === "function" ? process.hrtime.bigint.bind(process.hrtime) : null;
const nativePerformanceNow =
  typeof performance?.now === "function" ? performance.now.bind(performance) : null;

/**
 * Sahte zamanlayıcıdan ETKİLENMEYEN monotonik saat (ms). `hrtime` varsa o,
 * yoksa modül yüklenirken bağlanmış `performance.now`, en kötü ihtimalle
 * `Date.now`. Testlerde global `performance`/`hrtime` değiştirilse bile
 * bağlı referanslar gerçek saati okur.
 */
export function monotonicNow() {
  if (hrtimeNs) return Number(hrtimeNs()) / 1e6;
  if (nativePerformanceNow) return nativePerformanceNow();
  return Date.now();
}

export const HOOK_NAMES = ["beforeAll", "afterAll", "beforeEach", "afterEach"];

const WRAPPED = Symbol.for("votex.hookTiming.wrapped");
const SKIP = Symbol.for("votex.hookTiming.skip");

/** Enstrümantasyonun kendi hook'unu işaretler (kendini ölçmesin). */
export function markSkipHook(fn) {
  fn[SKIP] = true;
  return fn;
}

/**
 * Hook fonksiyonunu süre ölçen bir sarmalayıcıya çevirir. Dönüş değeri ve
 * `this` AYNEN geçirilir (Vitest `beforeEach` dönüşündeki temizlik fonksiyonunu
 * ve `CLEANUP_TIMEOUT_KEY` sembolünü okur; bu yüzden semboller kopyalanır).
 */
export function createTimedHook(fn, { file, label, now, record }) {
  const timed = async function votexTimedHook(...args) {
    const started = now();
    try {
      return await fn.apply(this, args);
    } finally {
      record({ file, hook: label, ms: now() - started });
    }
  };
  Object.assign(timed, fn);
  timed[WRAPPED] = true;
  return timed;
}

/** Aynı addan birden çok hook varsa `beforeEach#1`, `beforeEach#2` diye etiketler. */
export function labelsFor(name, count) {
  if (count <= 1) return [name];
  return Array.from({ length: count }, (_, index) => `${name}#${index + 1}`);
}

/**
 * Bir hook dizisini yerinde sarar.
 * @returns {number} sarılan hook sayısı
 */
export function instrumentHookList(list, { file, name, now, record }) {
  if (!Array.isArray(list) || list.length === 0) return 0;
  // Etiketleri YALNIZ sarılabilir hook'lara göre ver: enstrümantasyonun kendi
  // (skip işaretli) hook'u listeye giriyor, sayılsaydı tek gerçek `beforeAll`
  // "beforeAll#2" görünürdü.
  const targets = list
    .map((fn, index) => ({ fn, index }))
    .filter(({ fn }) => typeof fn === "function" && !fn[SKIP] && !fn[WRAPPED]);
  if (targets.length === 0) return 0;
  const labels = labelsFor(name, targets.length);
  targets.forEach(({ fn, index }, position) => {
    list[index] = createTimedHook(fn, { file, label: labels[position], now, record });
  });
  return targets.length;
}

/**
 * Suite ağacını gezer, her suite'in hook listelerini sarar.
 * @param {object} suite dosya görevi (file) veya iç suite
 * @param {{file?:string, getHooks:(suite:object)=>object|undefined, now:()=>number,
 *          record:(record:object)=>void, visited?:Set<object>}} options
 * @returns {number} sarılan hook sayısı
 */
export function instrumentSuite(suite, { file, getHooks, now, record, visited = new Set() }) {
  if (!suite || visited.has(suite)) return 0;
  visited.add(suite);

  const filePath =
    file ?? suite.filepath ?? suite.file?.filepath ?? suite.name ?? "<unknown>";
  let wrapped = 0;
  const hooks = getHooks(suite);
  if (hooks) {
    for (const name of HOOK_NAMES) {
      wrapped += instrumentHookList(hooks[name], { file: filePath, name, now, record });
    }
  }

  const children = suite.tasks ?? suite.children ?? [];
  for (const child of children) {
    if (child?.type === "suite") {
      wrapped += instrumentSuite(child, { file: filePath, getHooks, now, record, visited });
    }
  }
  return wrapped;
}

/**
 * Kayıt yazıcısı: satır başına JSON (JSONL). Yazma hatası koşumu DÜŞÜRMEZ —
 * ölçüm kaybı test sonucunu değiştirmemeli.
 */
export function createFileRecorder(output, { append = appendFileSync } = {}) {
  const recorder = {
    written: 0,
    writeErrors: 0,
    record(entry) {
      try {
        append(output, `${JSON.stringify(entry)}\n`);
        recorder.written += 1;
      } catch {
        recorder.writeErrors += 1;
      }
    },
  };
  return recorder;
}
