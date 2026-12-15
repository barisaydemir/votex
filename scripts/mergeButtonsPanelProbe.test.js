/**
 * mergeButtonsPanelProbe.test.js — listedeki DEĞİŞİM ölçümünün kalıcı kilidi.
 *
 * Neden gerekli (0.4.839 dersi): düğme testi yalnız `aria-pressed` + localStorage
 * okuyordu; düğme görünüşte açılıyor, LİSTE hiç değişmiyordu ve test yeşil
 * kalıyordu. Burada ölçülen sözleşme şudur:
 *   - hüküm satır listesinin kendisinden verilir (satır metni farkı),
 *   - liste değişmezse "LİSTEYİ DEĞİŞTİRİR" kontrolü KIRMIZI olur — aria
 *     değişse bile (negatif olgu burada kilitli),
 *   - tekrar basınca liste eski hâline dönmeli; yenileme sonrası hem düğme
 *     durumu hem liste aynı olmalı,
 *   - yakalama saati / desen tutarlılığı gibi iki koşumda değişen metin
 *     listede fark sayılmaz (ölçüm gürültüye takılmasın).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MERGE_BUTTON_IDS,
  MERGE_CLASS_SCANS,
  mergeButtonVerdicts,
  normaliseRows,
  patchScan,
  rowDiff,
  rowShape,
  shapeDiff,
  roomScan,
  tunnelScan,
  voidScan,
  metalScan,
} from "./mergeButtonsPanelProbe.mjs";

const ROOT = join(import.meta.dirname, "..");

const rows = (...texts) => texts.map((text) => ({ text }));

/** Tek sınıfın okuması: düğmeler + liste + analiz notu. */
function read({ pressed, rows: list, memory }) {
  return {
    buttons: MERGE_BUTTON_IDS.map(([id, key]) => ({ id, pressed: String(pressed[key]) })),
    rows: list,
    analysisNote: "analiz: 625 hücre",
    // Varsayılan: sayfa tercihi düğme durumuyla aynı yazar (gerçek davranış).
    memory: memory ?? { ...pressed },
  };
}

const classStep = (id, { beforeRows, afterRows, restoredRows }) => {
  const key = MERGE_BUTTON_IDS.find(([buttonId]) => buttonId === id)[1];
  const pressedBefore = { void: true, tunnel: true, room: true, metal: false };
  const pressedAfter = { ...pressedBefore, [key]: !pressedBefore[key] };
  return {
    id,
    before: read({ pressed: pressedBefore, rows: beforeRows }),
    after: read({ pressed: pressedAfter, rows: afterRows }),
    restored: read({ pressed: pressedBefore, rows: restoredRows }),
  };
};

const ALL_PASS = () => [
  classStep("live-merge-void", {
    beforeRows: rows("boşluk 2,0 × 1,0 m", "metal 0,6 × 0,6 m"),
    afterRows: rows("metal 0,6 × 0,6 m", "birleşik boşluk 2,0 × 1,0 m · 2 tespit"),
    restoredRows: rows("boşluk 2,0 × 1,0 m", "metal 0,6 × 0,6 m"),
  }),
  classStep("live-merge-tunnel", {
    beforeRows: rows("boşluk 1,4 × 1,4 m", "boşluk 1,4 × 1,0 m"),
    afterRows: rows("birleşik boşluk 1,4 × 4,4 m · 3 tespit · tünel"),
    restoredRows: rows("boşluk 1,4 × 1,4 m", "boşluk 1,4 × 1,0 m"),
  }),
  classStep("live-merge-room", {
    beforeRows: rows("boşluk 2,4 × 2,4 m", "boşluk 2,4 × 2,4 m"),
    afterRows: rows("birleşik boşluk 4,8 × 4,8 m · 4 tespit · oda"),
    restoredRows: rows("boşluk 2,4 × 2,4 m", "boşluk 2,4 × 2,4 m"),
  }),
  classStep("live-merge-metal", {
    beforeRows: rows("metal 1,4 × 1,4 m", "metal 1,4 × 1,0 m"),
    afterRows: rows("birleşik metal 1,4 × 2,9 m · 2 tespit"),
    restoredRows: rows("metal 1,4 × 1,4 m", "metal 1,4 × 1,0 m"),
  }),
];

const failed = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);
const find = (checks, needle) => checks.filter((c) => c.name.includes(needle));

describe("normaliseRows / rowDiff — ölçüm gürültüsü", () => {
  it("yakalama saati ve desen tutarlılığı fark sayılmaz", () => {
    const a = rows("boşluk 2,0 × 1,0 m · yakalandı 12:01");
    const b = rows("boşluk 2,0 × 1,0 m · yakalandı 12:59 · desen tutarlılığı %100");
    expect(normaliseRows(a)[0]).toBe(normaliseRows(b)[0]);
    expect(rowDiff(a, b).changed).toBe(false);
  });

  it("geometri değişimi yakalanır (sayı ve metin)", () => {
    const before = rows("boşluk 2,0 × 1,0 m", "metal 0,6 × 0,6 m");
    const after = rows("boşluk 2,0 × 1,0 m", "birleşik metal 1,4 × 2,9 m");
    const diff = rowDiff(before, after);
    expect(diff).toEqual({ missing: 1, added: 1, changed: true });
    expect(rowDiff(before, [...before].reverse()).changed).toBe(false);
  });
});

describe("taramalar — dört sınıf da üretilir", () => {
  it("her sınıfın taraması en az iki yama basar", () => {
    for (const scan of [roomScan, tunnelScan, voidScan, metalScan]) {
      expect(scan().length).toBeGreaterThanOrEqual(2);
    }
    expect(MERGE_CLASS_SCANS.map((s) => s.key).sort()).toEqual(["metal", "room", "tunnel", "void"]);
    expect(MERGE_CLASS_SCANS.map((s) => s.id).sort())
      .toEqual(MERGE_BUTTON_IDS.map(([id]) => id).sort());
  });

  it("patchScan adım çizgisini yamaların içine yazar", () => {
    const points = patchScan({
      patches: [{ at: [3, 3], hx: 0.5, hz: 0.5, amp: -400 }],
      span: 8,
      step: 0.5,
    });
    expect(points.length).toBe(17 * 17);
    const inside = points.find((p) => p.x === 3 && p.y === 3);
    const outside = points.find((p) => p.x === 0 && p.y === 0);
    expect(inside.magnetic).toBeLessThan(outside.magnetic);
  });
});

describe("mergeButtonVerdicts — liste KENDİSİ ölçülür", () => {
  it("dört düğme de listeyi değiştirip geri döndürürse hepsi yeşil", () => {
    const checks = mergeButtonVerdicts({
      classes: ALL_PASS(),
      reload: {
        before: read({ pressed: { void: true, tunnel: false, room: true, metal: true }, rows: rows("boşluk 2,0 × 1,0 m") }),
        after: read({ pressed: { void: true, tunnel: false, room: true, metal: true }, rows: rows("boşluk 2,0 × 1,0 m") }),
      },
    });
    expect(failed(checks)).toEqual([]);
    expect(checks.length).toBe(4 * 6 + 2 + 1);
  });

  it("NEGATİF: liste aynı kalırsa aria değişse bile 'LİSTEYİ DEĞİŞTİRİR' KIRMIZI", () => {
    const steps = ALL_PASS();
    const broken = steps.map((step) => (step.id === "live-merge-tunnel"
      ? { ...step, after: { ...step.after, rows: step.before.rows } }
      : step));
    const checks = mergeButtonVerdicts({ classes: broken });
    const red = failed(checks);
    expect(red).toContain("TUNNEL düğmesi LİSTEYİ DEĞİŞTİRİR");
    // Aynı adımın aria kontrolü YEŞİL kalır: kırmızı yalnız liste ölçümünde.
    // (0.4.839'un boşluğu buydu: aria yeşil, liste hiç ölçülmüyordu.)
    expect(find(checks, "TUNNEL düğmesi aria-pressed")[0].ok).toBe(true);
    expect(find(checks, "TUNNEL düğmesi LİSTEYİ DEĞİŞTİRİR")[0].ok).toBe(false);
  });

  it("NEGATİF: geri dönüş olmazsa 'ESKİ hâline döner' kırmızı", () => {
    const steps = ALL_PASS();
    steps[2] = { ...steps[2], restored: { ...steps[2].restored, rows: rows("başka liste") } };
    expect(failed(mergeButtonVerdicts({ classes: steps }))).toContain("ROOM tekrar basınca liste ESKİ hâline döner");
  });

  it("NEGATİF: yenileme sonrası liste aynı değilse kırmızı", () => {
    const checks = mergeButtonVerdicts({
      classes: ALL_PASS(),
      reload: {
        before: read({ pressed: { void: true, tunnel: true, room: false, metal: true }, rows: rows("a") }),
        after: read({ pressed: { void: true, tunnel: true, room: false, metal: true }, rows: rows("b") }),
      },
    });
    expect(failed(checks)).toContain("yenileme sonrası liste AYNI durumla basılır");
  });

  it("NEGATİF: yenilemede durum kaybolursa 'KORUNUR' kırmızı", () => {
    const checks = mergeButtonVerdicts({
      classes: ALL_PASS(),
      reload: {
        before: read({ pressed: { void: true, tunnel: true, room: false, metal: true }, rows: rows("a") }),
        after: read({ pressed: { void: true, tunnel: true, room: false, metal: false }, rows: rows("a") }),
      },
    });
    expect(failed(checks)).toContain("yenileme sonrası düğme durumu KORUNUR");
  });

  it("YEDEK 'Analiz Et' yolu KONTROL SATIRINDA görünür (sessizce geçmez)", () => {
    const checks = mergeButtonVerdicts({
      classes: ALL_PASS(),
      fallbacks: [{ where: "tıklama", id: "live-merge-room", pass: 7, rows: 2 }],
    });
    // Yedek yol hüküm SAYISINI değiştirmez: kanıt aynı, yol açıkça yazılır.
    expect(checks.length).toBe(4 * 6 + 1);
    expect(find(checks, "ROOM düğmesi LİSTEYİ DEĞİŞTİRİR")[0].detail).toContain("YEDEK \"Analiz Et\"");
    expect(find(checks, "METAL düğmesi LİSTEYİ DEĞİŞTİRİR")[0].detail).toContain("düğme tıklaması");
    expect(failed(checks)).toEqual([]);
  });

  it("boş liste 'DOLU' kontrolünü kırmızı yapar", () => {
    const steps = ALL_PASS();
    steps[0] = { ...steps[0], before: { ...steps[0].before, rows: [] } };
    expect(failed(mergeButtonVerdicts({ classes: steps }))).toContain("VOID listesi DOLU (kanıt satırı var)");
  });
});

describe("rowShape / shapeDiff — kabuk ölçümü", () => {
  it("tür sırasını okur; birleşik gövde oda sözcüğünden önce gelir", () => {
    expect(rowShape(rows(
      "1 · BİRLEŞİK BOŞLUK · 11.8 × 6.0 m · oda-mezar",
      "2 · TÜNEL · 1.2 × 5.9 m",
      "3 · BOŞLUK · 1.2 × 4.8 m",
      "4 · BİRLEŞİK METAL · 1.4 × 2.9 m",
    ))).toEqual(["birleşik-boşluk", "tünel", "boşluk", "birleşik-metal"]);
  });

  it("kutu kayması şekli bozmaz, satır sayısı değişimi bozar", () => {
    const before = rows("1 · BOŞLUK · 5.9 × 5.9 m", "2 · TÜNEL · 1.2 × 5.9 m");
    const drifted = rows("1 · BOŞLUK · 3.6 × 3.5 m · yakalandı 12:01", "2 · TÜNEL · 1.2 × 3.6 m");
    expect(shapeDiff(before, drifted).changed).toBe(false);
    expect(shapeDiff(before, rows("1 · BOŞLUK · 5.9 × 5.9 m")).changed).toBe(true);
    expect(shapeDiff(before, rows("1 · BOŞLUK · 5.9 × 5.9 m", "2 · BOŞLUK · 1.2 × 5.9 m")).changed).toBe(true);
  });

  it("shape kipinde tam metin kayması yeşil, tür değişimi kırmızı", () => {
    const steps = ALL_PASS();
    const drifted = steps.map((step) => ({
      ...step,
      restored: {
        ...step.restored,
        rows: step.restored.rows.map((row, i) => rows(`${i + 1} · ${row.text} · 3.54 × 3.53 m`)[0]),
      },
    }));
    expect(failed(mergeButtonVerdicts({ classes: drifted, restoreMode: "shape" }))).toEqual([]);
    expect(failed(mergeButtonVerdicts({ classes: drifted }))).toContain("ROOM tekrar basınca liste ESKİ hâline döner");
  });

  it("shape kipinde yenileme listesi türce aynıysa geçer", () => {
    const checks = mergeButtonVerdicts({
      classes: ALL_PASS(),
      reload: {
        before: read({ pressed: { void: true, tunnel: true, room: false, metal: true }, rows: rows("1 · BOŞLUK · 5.9 × 5.9 m", "2 · TÜNEL · 1.2 × 5.9 m") }),
        after: read({ pressed: { void: true, tunnel: true, room: false, metal: true }, rows: rows("1 · BOŞLUK · 3.6 × 3.5 m", "2 · TÜNEL · 1.2 × 3.6 m") }),
      },
      restoreMode: "shape",
    });
    expect(failed(checks)).toEqual([]);
  });
});

describe("sonda bağı — bu ölçüm kalıcı", () => {
  const probe = readFileSync(join(ROOT, "scripts", "mergeButtonsPanelProbe.mjs"), "utf8");

  it("sonda listeyi satır metninden ölçer ve geri dönüşü arar", () => {
    expect(probe).toContain("normaliseRows");
    expect(probe).toContain("rowDiff");
    expect(probe).toContain("restored");
    expect(probe).toContain("reload");
  });

  it("sonda derlenmiş çıktıya da koşabilir (yayın yapısı)", () => {
    expect(probe).toContain("--dist");
    expect(probe).toContain("vite\", \"preview");
  });

  it("sonda YAYIN İKİLİSİNDE de koşar (--exe · paket sha256 · cihaz satırı)", () => {
    expect(probe).toContain("MERGE_PROBE_CHANNEL_EXE");
    expect(probe).toContain("modules/dft_packager/dist/UpdatePackage/Votex.exe");
    expect(probe).toContain("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS");
    expect(probe).toContain("__votexFeedDeviceRow");
    expect(probe).toContain("deviceRows");
    expect(probe).toContain("createHash(\"sha256\")");
    // Kabukta geri dönüş şekil ile ölçülür (kutu kayması), tarayıcıda tam metin.
    expect(probe).toContain('restoreMode: opts.exe ? "shape" : "exact"');
  });

  it("yedek 'Analiz Et' yolu rapora ve kontrollere yazılır", () => {
    expect(probe).toContain("fallbacks: analysisPath");
    expect(probe).toContain("## Tıklama analizi yolu (yedek");
  });

  it("bekleme ayrımı ölçülmüş hâliyle kilitli: gereksiz katman yok", () => {
    // Tarayıcı sinyalden hemen sonra okur (tam metin); kabuk liste sabitlenene
    // kadar bekler. Tıklamada TEK sabit bekleme (kabuk seviyeleyicisi 1200 ms)
    // var; besleme ve CANLI girişinde sabit uyku YOK (yerine imza/`?run=`).
    const slice = (from, to) => probe.slice(probe.indexOf(from), probe.indexOf(to));
    const click = slice("const clickToggle", "const feedScan");
    expect(click.match(/await wait\(/g) || []).toHaveLength(1);
    expect(click).toContain("opts.exe ? await readSettled() : await readUi()");
    expect(slice("const feedScan", "const classes = []")).not.toContain("await wait(400)");
    expect(probe).not.toContain("await wait(1500)");
    expect(probe).toContain("return opts.exe ? (await readSettled()) || read : read;");
  });

  it("ölçüm kalıcı bir komuta bağlı", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.scripts["test:e2e:live-merge-buttons"]).toBe("node scripts/mergeButtonsPanelProbe.mjs");
  });
});
