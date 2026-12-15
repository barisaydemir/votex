/**
 * KAPI TESTİ — `scripts/hookStrictGate.mjs` (`npm run test:hooks:strict`).
 *
 * Neden: sıkı hook kapısı elle kuruluyordu (20 yakıcı → vitest → yakıcıları
 * öldür). Betiğin iki sözleşmesi bozulursa kapı SESSİZCE yalancı olur:
 *  1. vitest kırmızıysa komut kırmızı döner (çıkış kodu taşınır),
 *  2. yakıcılar her durumda öldürülür (yoksa makine dakikalarca yanar).
 * Bu testler o iki sözleşmeyi ve plan çözümünü ölçer; gerçek yük başlatmaz.
 */
import { writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BURNER_BAND_EVIDENCE,
  BURNER_LOAD_FACTOR,
  DEFAULTS,
  STRICT_FILES,
  burnerCommand,
  deriveBurnerLoadFactor,
  parseArgs,
  planSummary,
  resolveBurners,
  resolveTimingsOut,
  runGate,
  sampleBusyCores,
  vitestArgs,
} from "./hookStrictGate.mjs";
import { TIMINGS_ENV } from "./hookTimingReport.mjs";

/** Sahte süreç: yalnız ihtiyaç duyulan yüzey (`on`/`once`/`kill`). */
function fakeChild({ exitCode = 0 } = {}) {
  const handlers = new Map();
  const emit = (event, value) => {
    for (const fn of handlers.get(event) ?? []) queueMicrotask(() => fn(value));
  };
  const child = {
    killed: 0,
    kill() {
      child.killed += 1;
      emit("exit", 0);
      return true;
    },
    on(event, fn) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(fn);
      if (event === "exit") emit("exit", exitCode);
      return child;
    },
    once(event, fn) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(fn);
      return child;
    },
  };
  return child;
}

function recorder() {
  const lines = [];
  return { lines, log: (line) => lines.push(line) };
}

describe("hookStrictGate — plan", () => {
  it("varsayılan plan sıkı küme + H=50 + 12 çekirdekte 28 yakıcı (kanıtlanmış bant)", () => {
    const plan = parseArgs([], { cores: 12 });
    expect(plan.full).toBe(false);
    expect(plan.files).toEqual(STRICT_FILES);
    expect(plan.files).toHaveLength(8);
    expect(plan.hookTimeout).toBe(50);
    expect(plan.burners).toBe(28);
    expect(plan.burnersAuto).toBe(true);
    expect(plan.burnMs).toBe(120_000);
    expect(plan.dryRun).toBe(false);
    expect(plan.timings).toBe(true);
    expect(plan.timingsOut).toBeNull();
    expect(DEFAULTS.strictHookTimeout).toBe(50);
  });

  it("burnerLoadFactor VARSAYIM DEĞİL: kanıtlanmış toplam yükten türetilir", () => {
    expect(BURNER_BAND_EVIDENCE.greenMaxBurners).toBe(20);
    expect(BURNER_BAND_EVIDENCE.greenMaxTotalLoad).toBe(28.1);
    expect(BURNER_BAND_EVIDENCE.redFromBurners).toBeNull();
    expect(BURNER_LOAD_FACTOR).toBeCloseTo(28.1 / 12, 10);
    expect(DEFAULTS.burnerLoadFactor).toBe(BURNER_LOAD_FACTOR);
    expect(deriveBurnerLoadFactor({ greenMaxTotalLoad: 28.1, cores: 12 })).toBeCloseTo(2.3417, 4);
    expect(deriveBurnerLoadFactor({ greenMaxTotalLoad: 28.1, cores: 0 })).toBeNull();
    expect(deriveBurnerLoadFactor({ greenMaxTotalLoad: null, cores: 12 })).toBeNull();
  });

  it("--full tüm paketi H=1000 ile koşar (dosya listesi boş = tüm paket)", () => {
    const plan = parseArgs(["--full"]);
    expect(plan.full).toBe(true);
    expect(plan.files).toEqual([]);
    expect(plan.hookTimeout).toBe(1000);
    expect(vitestArgs(plan)).toEqual(["run", "--hookTimeout=1000"]);
  });

  it("açık --hook-timeout kipi ezer; --burners=0 yüksüz koşar", () => {
    const plan = parseArgs(["--full", "--hook-timeout=300", "--burners=0", "--burn-ms=5"]);
    expect(plan.hookTimeout).toBe(300);
    expect(plan.burners).toBe(0);
    expect(plan.burnersAuto).toBe(false);
    expect(plan.burnMs).toBe(5);
  });

  it("bilinmeyen bayrak ve bozuk sayı REDDEDİLİR (sessiz varsayılana düşmez)", () => {
    expect(() => parseArgs(["--hook-timout=50"])).toThrow(/tanınmayan/);
    expect(() => parseArgs(["--hook-timeout=abc"])).toThrow(/tam sayı/);
    expect(() => parseArgs(["--burners=-1"])).toThrow(/tam sayı/);
  });

  it("özet satırı kapsamı, sınırı ve yükü söyler", () => {
    expect(planSummary(parseArgs([], { cores: 12 }))).toBe(
      "sıkı hook kapısı: 8 dosya (sıkı küme) · hookTimeout 50 ms · 28 yakıcı (120000 ms)",
    );
    expect(planSummary(parseArgs(["--full"]))).toContain("tüm paket");
  });

  it("yakıcı sayısı ÇEKİRDEĞE göre ölçeklenir, dış yük düşülür, açık değer ezer", () => {
    // Toplam yük hedefi = round(çekirdek × 28,1/12); dış yük düşülür, alt sınır 0.
    expect(resolveBurners({ cores: 12 })).toBe(28);
    expect(resolveBurners({ cores: 12, busyCores: 4 })).toBe(24);
    expect(resolveBurners({ cores: 12, busyCores: 8 })).toBe(20);
    expect(resolveBurners({ cores: 12, busyCores: 30 })).toBe(0);
    expect(resolveBurners({ cores: 4 })).toBe(9);
    expect(resolveBurners({ cores: 32 })).toBe(75);
    expect(resolveBurners({ cores: 12, busyCores: 8, explicit: 3 })).toBe(3);
    expect(resolveBurners({ cores: 12, busyCores: 0, explicit: 0 })).toBe(0);
  });

  it("dış yük örnekleyicisi iki anlık görüntü arasında bekler ve 0…çekirdek döner", async () => {
    const waits = [];
    const busy = await sampleBusyCores({ sampleMs: 5, wait: async (ms) => { waits.push(ms); } });
    expect(waits).toEqual([5]);
    expect(busy).toBeGreaterThanOrEqual(0);
    expect(busy).toBeLessThanOrEqual(os.cpus().length);
  });

  it("yakıcı komutu boş CPU döngüsüdür (dosya/ağ yok)", () => {
    const [command, args] = burnerCommand(1234);
    expect(command).toBe(process.execPath);
    expect(args[0]).toBe("-e");
    expect(args[1]).toContain("1234");
    expect(args[1]).toContain("Date.now()");
  });
});

describe("hookStrictGate — çıkış kodu ve yakıcı temizliği", () => {
  it("auto kipte ÖLÇÜLEN dış yük yakıcıyı düşürür (12 çekirdek · 8 meşgul → 20 yakıcı)", async () => {
    const burners = Array.from({ length: 20 }, () => fakeChild());
    const vitestChild = fakeChild({ exitCode: 0 });
    let spawned = 0;
    const spawnFn = (command, args) => {
      if (args?.[0] === "-e") {
        spawned += 1;
        return burners[spawned - 1];
      }
      return vitestChild;
    };
    const { lines, log } = recorder();

    const code = await runGate({
      plan: parseArgs(["--full"], { cores: 12 }),
      spawnFn,
      sampleFn: async () => 8,
      wait: async () => {},
      log,
    });

    expect(code).toBe(0);
    expect(spawned).toBe(20);
    expect(lines.join("\n")).toContain("8,0/12 çekirdek meşgul → 20 yakıcı (hedef toplam 28)");
    expect(lines.join("\n")).toContain("20 yakıcı (120000 ms)");
  });

  it("vitest YEŞİLSE 0 döner, tüm yakıcılar öldürülür", async () => {
    const burnerChildren = Array.from({ length: 5 }, () => fakeChild());
    const vitestChild = fakeChild({ exitCode: 0 });
    const calls = [];
    const spawnFn = (command, args, options) => {
      calls.push({ command, args, options });
      return calls.length <= 5 ? burnerChildren[calls.length - 1] : vitestChild;
    };
    const { lines, log } = recorder();

    const code = await runGate({
      plan: parseArgs(["--burners=5"]),
      spawnFn,
      wait: async () => {},
      log,
    });

    expect(code).toBe(0);
    expect(burnerChildren.every((child) => child.killed === 1)).toBe(true);
    expect(calls).toHaveLength(6);
    expect(calls[5].args).toEqual([
      expect.stringContaining("vitest.mjs"),
      ...vitestArgs(parseArgs([])),
    ]);
    expect(calls[5].options.env[TIMINGS_ENV]).toMatch(/votex-hook-timings-.*\.jsonl$/);
    expect(lines.join("\n")).toContain("yakıcılar durduruldu: 5/5");
    expect(lines.join("\n")).toContain("YEŞİL · çıkış 0");
  });

  it("vitest KIRMIZIYSA çıkış kodu AYNEN taşınır (kapı yalancı yeşil yanamaz)", async () => {
    const burner = fakeChild();
    let spawned = 0;
    const spawnFn = () => {
      spawned += 1;
      return spawned === 1 ? burner : fakeChild({ exitCode: 1 });
    };
    const { lines, log } = recorder();

    const code = await runGate({
      plan: parseArgs(["--burners=1"]),
      spawnFn,
      wait: async () => {},
      log,
    });

    expect(code).toBe(1);
    expect(burner.killed).toBe(1);
    expect(lines.join("\n")).toContain("KIRMIZI · çıkış 1");
  });

  it("vitest başlatılamazsa yakıcılar yine öldürülür ve 1 döner", async () => {
    const burner = fakeChild();
    const spawnFn = vi.fn((command, args) => {
      if (args?.[0] === "-e") return burner;
      throw new Error("spawn ENOENT");
    });
    const { lines, log } = recorder();

    const code = await runGate({
      plan: parseArgs(["--burners=1"]),
      spawnFn,
      wait: async () => {},
      log,
    });

    expect(code).toBe(1);
    expect(burner.killed).toBe(1);
    expect(lines.join("\n")).toContain("hata: spawn ENOENT");
  });

  it("--full kırmızısı kapıdır: kapı notu basılır, sıkı kümede basılmaz", async () => {
    const redSpawn = () => {
      let spawned = 0;
      return () => {
        spawned += 1;
        return spawned === 1 ? fakeChild() : fakeChild({ exitCode: 1 });
      };
    };
    const full = recorder();
    expect(
      await runGate({
        plan: parseArgs(["--full", "--burners=1"]),
        spawnFn: redSpawn(),
        wait: async () => {},
        log: full.log,
      }),
    ).toBe(1);
    expect(full.lines.join("\n")).toContain("--full kapısı tüm paketi yük altında koşar");

    const strict = recorder();
    expect(
      await runGate({
        plan: parseArgs(["--burners=1"]),
        spawnFn: redSpawn(),
        wait: async () => {},
        log: strict.log,
      }),
    ).toBe(1);
    expect(strict.lines.join("\n")).not.toContain("--full kapısı tüm paketi yük altında koşar");
  });

  it("--dry-run HİÇBİR süreç başlatmaz, planı basar", async () => {
    const spawnFn = vi.fn();
    const { lines, log } = recorder();
    const code = await runGate({ plan: parseArgs(["--dry-run"]), spawnFn, log });

    expect(code).toBe(0);
    expect(spawnFn).not.toHaveBeenCalled();
    expect(lines[0]).toContain("8 dosya (sıkı küme)");
    expect(lines.some((line) => line.includes("--hookTimeout=50"))).toBe(true);
    expect(lines.some((line) => line.includes("hook süreleri:") && line.includes("(JSONL)"))).toBe(true);
  });
});

describe("hookStrictGate — hook süre enstrümantasyonu", () => {
  it("enstrümantasyon ortam değişkeniyle açılır; --no-timings kapatır", async () => {
    const plan = parseArgs([], { cores: 4 });
    expect(plan.timings).toBe(true);
    expect(vitestArgs(plan)).toEqual(["run", ...STRICT_FILES, "--hookTimeout=50"]);

    const calls = [];
    const spawnFn = (command, args, options) => {
      calls.push({ args, options });
      return fakeChild({ exitCode: 0 });
    };
    const { log } = recorder();
    await runGate({ plan: parseArgs(["--burners=0"], { cores: 4 }), spawnFn, wait: async () => {}, log });
    await runGate({ plan: parseArgs(["--burners=0", "--no-timings"], { cores: 4 }), spawnFn, wait: async () => {}, log });

    expect(calls[0].options.env).not.toBe(process.env);
    expect(calls[0].options.env[TIMINGS_ENV]).toMatch(/votex-hook-timings-.*\.jsonl$/);
    // --no-timings ortamı DEĞİŞTİRMEZ (kapı kendi env'ini enjekte etmez).
    expect(calls[1].options.env).toBe(process.env);
    expect(resolveTimingsOut(parseArgs(["--no-timings"], { cores: 4 }))).toBeNull();
  });

  it("--timings-out yolu kullanılır; verilmezse PID+saatli geçici dosya", () => {
    expect(resolveTimingsOut(parseArgs(["--timings-out=/tmp/x.jsonl"], { cores: 4 }))).toBe("/tmp/x.jsonl");
    expect(resolveTimingsOut(parseArgs([], { cores: 4 }), { now: () => 42 })).toMatch(
      /votex-hook-timings-\d+-42\.jsonl$/,
    );
  });

  it("koşum sonunda dosya+hook p50/p95 ve H payını basar", async () => {
    const timings = join(os.tmpdir(), `votex-hook-gate-test-${process.pid}-${Date.now()}.jsonl`);
    const records = [
      { file: "ui/a.test.js", hook: "beforeEach", ms: 1 },
      { file: "ui/a.test.js", hook: "beforeEach", ms: 9 },
      { file: "ui/b.test.js", hook: "afterEach", ms: 50 },
    ];
    const spawnFn = (command, args, options) => {
      if (args?.[0] === "-e") return fakeChild();
      writeFileSync(options.env[TIMINGS_ENV], `${records.map((r) => JSON.stringify(r)).join("\n")}\n`);
      return fakeChild({ exitCode: 0 });
    };
    const { lines, log } = recorder();

    const code = await runGate({
      plan: parseArgs([`--timings-out=${timings}`, "--burners=0"], { cores: 4 }),
      spawnFn,
      wait: async () => {},
      log,
    });
    rmSync(timings, { force: true });

    const text = lines.join("\n");
    expect(code).toBe(0);
    expect(text).toContain("hook süreleri: 3 kayıt · 2 dosya · H=50 ms");
    expect(text).toContain("beforeEach: n=2 · p50 1,0 ms · p95 9,0 ms · max 9,0 ms · pay(p95) 41,0 ms");
    expect(text).toContain(
      "ui/b.test.js · afterEach · n=1 · p50 50,0 ms · p95 50,0 ms · max 50,0 ms · pay(p95) 0,0 ms",
    );
    expect(text).toContain("tam tablo: node scripts/hookTimingReport.mjs --limit=50");
  });

  it("kayıt dosyası yazılmadıysa sessizce geçmez, nedeni söyler", async () => {
    const timings = join(os.tmpdir(), `votex-hook-gate-missing-${process.pid}-${Date.now()}.jsonl`);
    const spawnFn = (command, args) => fakeChild({ exitCode: 0 });
    const { lines, log } = recorder();

    const code = await runGate({
      plan: parseArgs([`--timings-out=${timings}`, "--burners=0"], { cores: 4 }),
      spawnFn,
      wait: async () => {},
      log,
    });

    expect(code).toBe(0);
    expect(lines.join("\n")).toContain("hook süreleri: kayıt dosyası okunamadı");
  });

  it("--no-timings koşumunda özet basılmaz", async () => {
    const spawnFn = (command, args) => fakeChild({ exitCode: 0 });
    const { lines, log } = recorder();

    await runGate({ plan: parseArgs(["--no-timings", "--burners=0"]), spawnFn, wait: async () => {}, log });

    expect(lines.join("\n")).not.toContain("hook süreleri:");
  });
});
