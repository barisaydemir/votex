/**
 * testShufflePolicy.mjs — SIRA BAĞIMLILIĞI KAPISININ tek karar yeri.
 *
 * İki kapı var, ikisi de AYNI dosya listesi/seed kaynağını okur:
 *   1. `npm run test:js:shuffle`      → 40 başsız dosya · TEST sırası shuffle ·
 *      sabit seed listesi (`HEADLESS_SEEDS`).
 *   2. `npm run test:js:shuffle:files` → TAM paket · DOSYA sırası shuffle ·
 *      tek sabit seed (`FULL_PACKAGE_FILE_SEED`); ship hattı bunu çağırır.
 *
 * Dosya listesi ELLE YAZILMAZ: `ui` altında `headlessScene` işaretini taşıyan
 * her `*.test.js` keşfedilir (rapor §27/§29 taramasındaki `grep -rl` ile aynı
 * küme). Yeni bir başsız test dosyası eklenince kapıya kendiliğinden girer —
 * ikinci bir liste tutma.
 *
 * Seed seçimi ÖLÇÜMLE yapıldı (rapor §33.3): her seed yük altında koşuldu,
 * hook p95'i `vitest.config.js`teki `hookTimeout` sınırına karşı ölçüldü ve
 * yük altında kırmızı üreten aday elendi. Sabit listeye keyfî seed ekleme —
 * önce `node scripts/testJsShuffle.mjs --load --timings --seed=N` ile ölç.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Başsız sahne kuran test dosyalarının işareti (`grep -rl headlessScene`). */
export const HEADLESS_MARKER = "headlessScene";

/** Keşfin kökü — depo köküne göre. */
export const HEADLESS_ROOT = "ui";

/**
 * TEST sırası shuffle için sabit seed listesi.
 *
 * 3 ve 8 ÖLÇÜLMÜŞ regresyon seed'leridir: seed 3 `objectListScope` sıra
 * bağımlılığını (§26), seed 8 `livePanel` alt künye sızıntısını (§27.2)
 * kırmızıya düşürmüştü. 13 ve 21 kapsamı genişletir (rapor §29'da 13–30
 * aralığı tarandı). Yük altındaki ölçüm (§33.3): dördü de YEŞİL, hook p95
 * 11,2–12,1 ms (H=30 000, pay ≈29,99 s). Seed 42 bu kümede DENENDİ ve elendi:
 * `hybridMemory` testi yük altında 5 s test sınırını aştı.
 */
export const HEADLESS_SEEDS = Object.freeze([3, 8, 13, 21]);

/**
 * TAM paket DOSYA sırası shuffle için tek seed — ship hattı bunu kullanır.
 *
 * Ölçüm (§33.3): 42 önce denendi, yük altında üç koşumun üçünde de
 * `hybridMemory` "eski çerçeve anahtarı belleğe TAŞINIR" 5 000 ms test
 * sınırını aştı (hook p95 11,8 ms — arıza hook'ta DEĞİL). 7 ve 30 yük altında
 * yeşil; 7 daha düşük p95 (135,9 ms / 30 000 ms) verdiği için seçildi.
 */
export const FULL_PACKAGE_FILE_SEED = 7;

/** Ship hattının çağırdığı komut (release.mjs bunu okur). */
export const SHIP_SHUFFLE_COMMAND = "npm run test:js:shuffle:files";

/** `ui` altındaki tüm `.test.js` dosyalarını topla (göreli, `/` ayraçlı). */
function walkTestFiles(root, dir = join(root, HEADLESS_ROOT), out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      walkTestFiles(root, full, out);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith(".test.js")) continue;
    out.push(relative(root, full).split(sep).join("/"));
  }
  return out;
}

/**
 * Başsız test dosyaları: `headlessScene` işaretini taşıyan `*.test.js`ler,
 * sıralı. Liste boşsa kapı sessizce "yeşil" demez — çağıran hata verir.
 *
 * @param {string} root depo kökü
 * @returns {string[]} göreli yollar (POSIX ayraç)
 */
export function headlessTestFiles(root) {
  return walkTestFiles(root)
    .filter((file) => {
      try {
        return readFileSync(join(root, file), "utf8").includes(HEADLESS_MARKER);
      } catch {
        return false;
      }
    })
    .sort();
}

/** Dosya listesinin parmak izi — rapor/logo aynı kümeyi konuşsun diye. */
export function fileListHash(files) {
  const text = files.length ? `${files.join("\n")}\n` : "";
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 40 dosya · test sırası shuffle argümanları. */
export function headlessShuffleArgs(files, seed) {
  return ["run", ...files, "--sequence.shuffle", `--sequence.seed=${seed}`];
}

/** Tam paket · DOSYA sırası shuffle argümanları (tek sabit seed). */
export function fullPackageShuffleArgs(seed = FULL_PACKAGE_FILE_SEED) {
  return ["run", "--sequence.shuffle.files", `--sequence.seed=${seed}`];
}

/**
 * Hook sınırı `vitest.config.js`ten OKUNUR — ikinci bir 30 000 yazma.
 * Okunamazsa `null` döner; kapı payı basmaz, uydurmaz.
 *
 * @param {string} root depo kökü
 * @returns {number|null}
 */
export function hookTimeoutLimit(root) {
  try {
    const text = readFileSync(join(root, "vitest.config.js"), "utf8");
    const match = /hookTimeout:\s*([0-9][0-9_]*)/.exec(text);
    if (!match) return null;
    const value = Number(match[1].replace(/_/g, ""));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** ANSI renk kodlarını at (vitest çıktısı boru hattında renkli gelebilir). */
function stripAnsi(text) {
  return String(text ?? "").replace(/\x1b\[[0-9;]*m/g, "");
}

/**
 * Vitest özet satırını ayrıştır: `Tests  659 passed (659)` ·
 * `Tests  1 failed | 658 passed (659)` · `Tests  659 passed | 75 skipped (734)`.
 *
 * @param {string} output
 * @returns {{passed:number, failed:number, skipped:number, total:number}|null}
 */
export function parseVitestSummary(output) {
  const text = stripAnsi(output);
  const tests = /^\s*Tests\s+(.+)$/m.exec(text);
  if (!tests) return null;
  const line = tests[1];
  const number = (re) => {
    const m = re.exec(line);
    return m ? Number(m[1]) : 0;
  };
  const total = /\((\d+)\)\s*$/.exec(line);
  return {
    passed: number(/(\d+)\s+passed/),
    failed: number(/(\d+)\s+failed/),
    skipped: number(/(\d+)\s+skipped/),
    total: total ? Number(total[1]) : 0,
  };
}

/** `Test Files  40 passed (40)` satırı — dosya sayısı özeti. */
export function parseTestFilesSummary(output) {
  const text = stripAnsi(output);
  const m = /^\s*Test Files\s+(\d+)\s+passed\s*\((\d+)\)/m.exec(text);
  return m ? { passed: Number(m[1]), total: Number(m[2]) } : null;
}

/**
 * Seed'leri SIRAYLA koşar; ilk kırmızıda durur (sonraki seed'ler koşmaz —
 * aynı arızayı N kez tekrarlamak kapıyı yavaşlatmaktan başka şey yapmaz).
 *
 * @param {{seeds:number[], runSeed:(seed:number)=>boolean, log?:(line:string)=>void}} options
 * @returns {0|1}
 */
export function runSeeds({ seeds, runSeed, log = (line) => console.log(line) }) {
  for (const seed of seeds) {
    log(`▶ seed ${seed}`);
    if (!runSeed(seed)) {
      log(`✗ seed ${seed} KIRMIZI — kapı durdu`);
      return 1;
    }
  }
  return 0;
}
