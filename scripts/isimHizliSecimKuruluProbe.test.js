/**
 * isimHizliSecimKuruluProbe.test.js — kurulu uygulamada "Kayda isim ver" sondasının
 * HÜKÜM KURALI.
 *
 * Gerçek pencere koşumu ayrıdır (`npm run test:e2e:record-name-installed`); burada
 * saf karar kilitlenir:
 *   • 13 hüküm, sağlıklı ölçümde 13/13 yeşil;
 *   • her kırmızı olgu YALNIZ kendi hükmünü düşürür (katlama açık, fare yerine
 *     click(), nişan düğmede değil, dış alan değişti, tarih-saat adı, sıra
 *     kayması, gizleme depoya yazılmadı …);
 *   • ikili yoksa koşum ATLANIR (hüküm uydurulmaz, çıkış 0).
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { expectedChoices, skipReason, verdicts } from "./isimHizliSecimKuruluProbe.mjs";

const temps = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

function good() {
  return {
    version: "0.4.834",
    sha256: "a".repeat(64),
    channelSha256: "a".repeat(64),
    exe: { path: "C:\\Program Files\\VOTEX\\Votex.exe", installedCopy: true },
    pageUrl: "http://tauri.localhost/",
    native: true,
    appdata: "C:\\temp\\appdata",
    recordFolder: "C:\\temp\\appdata\\Votex\\recordings",
    fold: { openBefore: false, openAfter: false },
    startClick: "fare",
    startAim: {
      settled: {
        x: 79,
        y: 377,
        width: 105,
        height: 32,
        disabled: false,
        hitInside: true,
        hit: { tag: "BUTTON", id: "btn-live-record-start", cls: "" },
      },
    },
    newRecording: { before: 435, after: 436, file: "yeni.bin" },
    modal: {
      hidden: false,
      open: "1",
      title: "Kayda isim ver",
      message: "Bir ad seç ya da yaz.",
      input: "",
      panel: { width: 440, height: 277 },
      boxHidden: false,
      labels: ["Ad bir", "Ad iki"],
      count: 2,
      visible: 2,
    },
    top: { inside: true, tag: "DIV", id: "record-name-input" },
    expected: ["Ad bir", "Ad iki"],
    click: { target: "Ad iki", method: "fare", hitInside: true, hit: "SPAN" },
    after: { input: "Ad iki", hidden: false, open: "1", message: "Bir ad seç ya da yaz." },
    outsideDiff: [],
    hide: { name: "Ad bir", hitInside: true, afterHide: { labels: ["Ad iki"], count: 1 }, hiddenStore: ["Ad bir"] },
    secondTurn: { labels: ["Ad iki"] },
  };
}

const failed = (m) => verdicts(m).filter((c) => !c.ok).map((c) => c.name);
const check = (m, needle) => verdicts(m).find((c) => c.name.includes(needle));

describe("hükümler — sağlıklı ölçüm", () => {
  it("13 hüküm vardır ve hepsi yeşil", () => {
    const checks = verdicts(good());
    expect(checks).toHaveLength(13);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("sonda scripts/ altında ve npm betiğine bağlı", () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.scripts["test:e2e:record-name-installed"]).toBe("node scripts/isimHizliSecimKuruluProbe.mjs");
  });
});

describe("hükümler — kırmızı olgular ayrı ayrı yakalanır", () => {
  it("kanal ikilisi farklıysa kurulu kopya kapısı kırmızı", () => {
    const m = good();
    m.channelSha256 = "b".repeat(64);
    expect(failed(m).some((n) => n.includes("kanal sürümünde"))).toBe(true);
    // Paketlenmiş başka derleme ölçülüyorsa (kurulu kopya değil) kapı atlanır.
    m.exe.installedCopy = false;
    expect(failed(m)).toEqual([]);
  });

  it("Vite sayfası / native yok → kabuk hükmü kırmızı", () => {
    const m = good();
    m.pageUrl = "http://localhost:1420/";
    m.native = false;
    expect(failed(m).some((n) => n.includes("paketlenmiş masaüstü"))).toBe(true);
  });

  it("kayıt klasörü izole %APPDATA% dışındaysa kırmızı", () => {
    const m = good();
    m.recordFolder = "C:\\Users\\operator\\AppData\\Roaming\\Votex\\recordings";
    expect(failed(m).some((n) => n.includes("izole %APPDATA%"))).toBe(true);
  });

  it("katlama tıklamadan SONRA açılırsa yalnız katlama hükmü kırmızı", () => {
    const m = good();
    m.fold.openAfter = true;
    expect(failed(m)).toHaveLength(1);
    expect(failed(m)[0]).toContain("KAPALI kaldı");
    // Fare vuruşu katlama KAPALIYKEN yapıldı → o hüküm yeşil kalır.
    expect(check(m, "gerçek fare vurdu")?.ok).toBe(true);
  });

  it("katlama tıklamadan ÖNCE açıksa fare hükmü de kırmızı", () => {
    const m = good();
    m.fold.openBefore = true;
    expect(failed(m).some((n) => n.includes("gerçek fare vurdu"))).toBe(true);
  });

  it("fare yerine click() işlerse / nişan düğmede değilse kırmızı", () => {
    const method = good();
    method.startClick = "click()";
    expect(failed(method).some((n) => n.includes("gerçek fare vurdu"))).toBe(true);

    const retry = good();
    retry.startClick = "fare-2";
    expect(failed(retry).some((n) => n.includes("gerçek fare vurdu"))).toBe(true);

    const aimed = good();
    aimed.startAim.settled.hitInside = false;
    expect(failed(aimed).some((n) => n.includes("gerçek fare vurdu"))).toBe(true);

    const disabled = good();
    disabled.startAim.settled.disabled = true;
    expect(failed(disabled).some((n) => n.includes("gerçek fare vurdu"))).toBe(true);
  });

  it("yeni kayıt dosyası yazılmadıysa kırmızı", () => {
    const m = good();
    m.newRecording.after = m.newRecording.before;
    expect(failed(m).some((n) => n.includes("yeni dosya"))).toBe(true);
  });

  it("pencere kapalı ya da en üstte değilse kırmızı", () => {
    const hidden = good();
    hidden.modal.hidden = true;
    expect(failed(hidden).some((n) => n.includes("EKRANDA"))).toBe(true);

    const covered = good();
    covered.top.inside = false;
    expect(failed(covered).some((n) => n.includes("EKRANDA"))).toBe(true);
  });

  it("tarih-saat adı listede görünürse kırmızı", () => {
    const m = good();
    m.modal.labels = ["09.12.2026 20:43", "Ad iki"];
    m.expected = ["Ad iki"];
    const names = failed(m);
    expect(names.some((n) => n.includes("tarih-saat"))).toBe(true);
    expect(check(m, "tarih-saat")?.ok).toBe(false);
    // En çok 8 sınırı da aynı hükümde görünür.
    const many = good();
    many.modal.labels = Array.from({ length: 9 }, (_, i) => `Ad ${i + 1}`);
    many.modal.count = 9;
    many.modal.visible = 9;
    expect(check(many, "en çok 8")?.ok).toBe(false);
  });

  it("son adlar beklenen sırada değilse kırmızı", () => {
    const m = good();
    m.modal.labels = ["Ad iki", "Ad bir"];
    expect(failed(m).some((n) => n.includes("EN BAŞTA"))).toBe(true);
  });

  it("pencere dışında bir alan değiştiyse tıklama hükmü kırmızı", () => {
    const m = good();
    m.outsideDiff = [{ id: "live-stream-status", before: "a", after: "b" }];
    expect(failed(m).some((n) => n.includes("YALNIZ isim girdisini"))).toBe(true);

    const wrongTarget = good();
    wrongTarget.after.input = "Ad bir";
    expect(failed(wrongTarget).some((n) => n.includes("YALNIZ isim girdisini"))).toBe(true);
  });

  it("gizleme depoya yazılmadı ya da ad listede kaldıysa kırmızı", () => {
    const store = good();
    store.hide.hiddenStore = [];
    expect(failed(store).some((n) => n.includes("× ile ad"))).toBe(true);

    const stays = good();
    stays.hide.afterHide.labels = ["Ad bir", "Ad iki"];
    stays.hide.afterHide.count = 2;
    expect(failed(stays).some((n) => n.includes("× ile ad"))).toBe(true);
  });

  it("gizlenen ad yeniden açılan pencerede çıkarsa kırmızı", () => {
    const m = good();
    m.secondTurn.labels = ["Ad bir", "Ad iki"];
    expect(failed(m).some((n) => n.includes("YENİDEN AÇILAN"))).toBe(true);

    const empty = good();
    empty.secondTurn.labels = [];
    expect(failed(empty).some((n) => n.includes("YENİDEN AÇILAN"))).toBe(true);
  });
});

describe("expectedChoices — ikinci tanık listesi", () => {
  const rows = [
    { name: "Kaya" },
    { name: "09.12.2026 20:43" },
    { name: "" },
    { name: "  kaya  " },
    { name: "Duvar" },
    { name: "Ad bir" },
    { name: "Ad iki" },
    { name: "Ad üç" },
    { name: "Ad dört" },
    { name: "Ad beş" },
    { name: "Ad altı" },
    { name: "Ad yedi" },
  ];

  it("tarih-saat adını ve boşu atlar, tekrarı (tr küçük harf) birleştirir", () => {
    const out = expectedChoices(rows);
    expect(out).toEqual(["Kaya", "Duvar", "Ad bir", "Ad iki", "Ad üç", "Ad dört", "Ad beş", "Ad altı"]);
  });

  it("en çok 8 ad döner ve giriş dizi değilse boş döner", () => {
    expect(expectedChoices(rows, 2)).toEqual(["Kaya", "Duvar"]);
    expect(expectedChoices(null)).toEqual([]);
    expect(expectedChoices("Kaya")).toEqual([]);
  });
});

describe("uygulama yoksa temiz atla", () => {
  it("ikili yoksa atlama sebebi döner, varsa null", () => {
    const dir = mkdtempSync(join(tmpdir(), "votex-probe-skip-"));
    temps.push(dir);
    const missing = join(dir, "Votex.exe");
    expect(skipReason(missing)).toContain("kurulu uygulama yok");
    expect(skipReason(missing)).toContain(missing);
    expect(skipReason("")).toContain("ikili yolu yok");

    const there = join(dir, "var.exe");
    writeFileSync(there, "x");
    expect(skipReason(there)).toBeNull();
  });
});
