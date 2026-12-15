/**
 * ENSTRÜMANTASYON TESTİ — `scripts/hookTimingInstrument.mjs`.
 *
 * Neden: ölçümün doğruluğu sarmalayıcının sözleşmesine bağlı:
 *  - hook'un dönüş değeri ve `this` AYNEN geçmeli (Vitest temizlik fonksiyonunu okur),
 *  - `CLEANUP_TIMEOUT_KEY` gibi sembol özellikleri kopyalanmalı,
 *  - süre hook bittiğinde, hata fırlatsa bile yazılmalı,
 *  - kendi enstrümantasyon hook'u ve zaten sarılmış hook'lar tekrar sarılmamalı.
 * Bunlar bozulursa testler değişmeden "ölçüm" yanlış olur.
 */
import { describe, expect, it } from "vitest";
import {
  createFileRecorder,
  createTimedHook,
  instrumentHookList,
  instrumentSuite,
  labelsFor,
  markSkipHook,
  monotonicNow,
} from "./hookTimingInstrument.mjs";

const CLEANUP = Symbol.for("CLEANUP_TIMEOUT_KEY");

function clock(...values) {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

describe("hookTimingInstrument — sarmalayıcı", () => {
  it("süreyi kaydeder, dönüş değerini ve `this`i aynen geçirir", async () => {
    const records = [];
    const original = async function (value) {
      return `${this.prefix}:${value}`;
    };
    const timed = createTimedHook(original, {
      file: "ui/a.test.js",
      label: "beforeEach",
      now: clock(10, 14.5),
      record: (entry) => records.push(entry),
    });

    const result = await timed.call({ prefix: "ctx" }, "x");

    expect(result).toBe("ctx:x");
    expect(records).toEqual([{ file: "ui/a.test.js", hook: "beforeEach", ms: 4.5 }]);
  });

  it("hook hata fırlatsa da süreyi yazar ve hatayı yutmaz", async () => {
    const records = [];
    const timed = createTimedHook(
      async () => {
        throw new Error("patladı");
      },
      { file: "ui/a.test.js", hook: "afterEach", now: clock(1, 3), record: (entry) => records.push(entry) },
    );

    await expect(timed()).rejects.toThrow("patladı");
    expect(records).toHaveLength(1);
    expect(records[0].ms).toBe(2);
  });

  it("sembol özelliklerini korur (Vitest temizlik zaman aşımını buradan okur)", async () => {
    const original = async () => {};
    original[CLEANUP] = 1234;
    const timed = createTimedHook(original, {
      file: "ui/a.test.js",
      hook: "beforeEach",
      now: clock(0, 1),
      record: () => {},
    });

    expect(timed[CLEANUP]).toBe(1234);
    expect(timed()).toBeInstanceOf(Promise);
  });

  it("aynı adlı hook'ları #1/#2 diye ayırır", () => {
    expect(labelsFor("beforeEach", 1)).toEqual(["beforeEach"]);
    expect(labelsFor("beforeEach", 3)).toEqual(["beforeEach#1", "beforeEach#2", "beforeEach#3"]);
  });
});

describe("hookTimingInstrument — saat", () => {
  it("sahte zamanlayıcı performance.now'u geri sarsa da monotonik saat ilerler", () => {
    const original = performance.now;
    const before = monotonicNow();
    performance.now = () => -1_000_000;
    try {
      const after = monotonicNow();
      expect(Number.isFinite(after)).toBe(true);
      expect(after).toBeGreaterThan(0);
      expect(after).toBeGreaterThanOrEqual(before);
    } finally {
      performance.now = original;
    }
  });
});

describe("hookTimingInstrument — liste ve ağaç", () => {
  it("listeyi yerinde sarar; kendi hook'unu ve sarılmış olanı atlar", async () => {
    const records = [];
    const plain = async () => {};
    const already = createTimedHook(async () => {}, {
      file: "ui/a.test.js",
      label: "beforeEach",
      now: clock(0, 1),
      record: () => {},
    });
    const skip = markSkipHook(async () => {});
    const list = [plain, already, skip];
    const now = clock(0, 5, 10, 20);

    instrumentHookList(list, { file: "ui/a.test.js", name: "beforeEach", now, record: (r) => records.push(r) });
    const wrappedOnce = list[0];
    instrumentHookList(list, { file: "ui/a.test.js", name: "beforeEach", now, record: (r) => records.push(r) });

    expect(list[0]).not.toBe(plain);
    expect(list[0]).toBe(wrappedOnce);
    expect(list[1]).toBe(already);
    expect(list[2]).toBe(skip);
    await list[0]();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ hook: "beforeEach", ms: 5 });
  });

  it("etiketler yalnız sarılabilir hook'ları sayar (setup hook'u #1'i kapmaz)", async () => {
    const records = [];
    const first = async () => {};
    const second = async () => {};
    const setup = markSkipHook(async () => {});
    const list = [setup, first, second];

    instrumentHookList(list, {
      file: "ui/a.test.js",
      name: "beforeAll",
      now: clock(0, 1, 10, 20),
      record: (r) => records.push(r),
    });
    await list[1]();
    await list[2]();

    expect(list[0]).toBe(setup);
    expect(records.map((record) => record.hook)).toEqual(["beforeAll#1", "beforeAll#2"]);
  });

  it("iç suite'leri gezer, dosya yolunu kökten taşır", () => {
    const records = [];
    const file = {
      type: "suite",
      filepath: "D:/votex_Artemis/ui/a.test.js",
      tasks: [],
      hooks: { beforeEach: [async () => {}], afterEach: [async () => {}] },
    };
    file.tasks.push({
      type: "suite",
      name: "grup",
      tasks: [],
      hooks: { beforeAll: [async () => {}] },
    });

    const wrapped = instrumentSuite(file, {
      getHooks: (suite) => suite.hooks,
      now: clock(0, 1),
      record: (entry) => records.push(entry),
    });

    expect(wrapped).toBe(3);
    expect(records).toEqual([]); // henüz koşmadı
  });
});

describe("hookTimingInstrument — kayıt yazıcısı", () => {
  it("JSONL yazar ve sayar; yazma hatası koşumu düşürmez", () => {
    const lines = [];
    const recorder = createFileRecorder("x", { append: (_, line) => lines.push(line) });
    recorder.record({ file: "ui/a.test.js", hook: "beforeEach", ms: 1.5 });

    expect(recorder.written).toBe(1);
    expect(JSON.parse(lines[0])).toEqual({ file: "ui/a.test.js", hook: "beforeEach", ms: 1.5 });

    const failing = createFileRecorder("x", {
      append: () => {
        throw new Error("disk dolu");
      },
    });
    expect(() => failing.record({ file: "f", hook: "beforeEach", ms: 1 })).not.toThrow();
    expect(failing.writeErrors).toBe(1);
  });
});
