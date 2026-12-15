/**
 * isimKlavyeKuruluProbe.test.js — kurulu uygulamada isim penceresinin KLAVYE
 * yolunu ölçen sondanın hüküm kuralı.
 *
 * Kural: her kırmızı olgu YALNIZ kendi hükmünü düşürür (sağlıklı ölçüm 8/8).
 * Sonda gerçek uygulamayı açmaz; burada saf karar + npm betiği + odak halkası
 * stili kilitlenir.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  focusSignature,
  keyboardVerdicts,
  skipReason,
} from "./isimKlavyeKuruluProbe.mjs";

const ROOT = resolve(import.meta.dirname, "..");

function focus(id, extra = {}) {
  return {
    tag: "INPUT",
    id,
    cls: "",
    text: "",
    inside: true,
    outline: true,
    clip: false,
    inset: false,
    outlineWidth: "2px",
    outlineStyle: "solid",
    ring: true,
    ...extra,
  };
}

function healthy() {
  const input = focus("record-name-input");
  const choice = focus("", { tag: "BUTTON", cls: "record-name-choice", text: "kaya" });
  const hide = focus("", { tag: "BUTTON", cls: "record-name-choice-hide", text: "×" });
  const save = focus("btn-record-name-save", { tag: "BUTTON", text: "Kaydet", inset: true, outline: false });
  const skip = focus("btn-record-name-skip", { tag: "BUTTON", text: "Hayır", inset: true, outline: false });
  return {
    version: "0.4.836",
    sha256: "a".repeat(64),
    channelSha256: "a".repeat(64),
    exe: { installedCopy: true, path: "C:\\Program Files\\VOTEX\\Votex.exe" },
    pageUrl: "http://tauri.localhost/",
    native: true,
    modal: { open: true, title: "Kayda isim ver", width: 440, height: 277 },
    initial: input,
    tab: { expected: [input, choice, hide, save, skip], seen: [input, choice, hide, save, skip], wrapped: true },
    shiftTab: { to: "btn-record-name-skip", inside: true },
    escape: { closed: true, note: "09.12.2026 05:46" },
    enter: { closed: true, typed: "klavye kaya", note: "klavye kaya" },
  };
}

describe("klavye sondası — hüküm kuralı", () => {
  it("sağlıklı ölçümde 8/8 yeşil", () => {
    const checks = keyboardVerdicts(healthy());
    expect(checks).toHaveLength(8);
    expect(checks.filter((c) => !c.ok).map((c) => c.name)).toEqual([]);
  });

  const cases = [
    [
      "kanal baytı uyuşmazsa yalnız sürüm hükmü düşer",
      (m) => {
        m.sha256 = "b".repeat(64);
      },
      0,
    ],
    [
      "Vite sayfası yalnız kabuk hükmünü düşürür",
      (m) => {
        m.pageUrl = "http://127.0.0.1:5173/";
      },
      1,
    ],
    [
      "odak girdide değilse yalnız ilk odak hükmü düşer",
      (m) => {
        m.initial = focus("btn-record-name-save");
      },
      2,
    ],
    [
      "Tab sırası kayarsa yalnız sıra hükmü düşer",
      (m) => {
        [m.tab.seen[1], m.tab.seen[2]] = [m.tab.seen[2], m.tab.seen[1]];
      },
      3,
    ],
    [
      "odak pencere dışına çıkarsa yalnız sıra hükmü düşer",
      (m) => {
        m.tab.seen[3] = { ...m.tab.seen[3], inside: false };
      },
      3,
    ],
    [
      "bir durakta halka görünmezse yalnız halka hükmü düşer",
      (m) => {
        m.tab.seen[2] = { ...m.tab.seen[2], ring: false };
      },
      4,
    ],
    [
      "Shift+Tab geri sarmazsa yalnız geri sarma hükmü düşer",
      (m) => {
        m.shiftTab = { to: "btn-record-name-save", inside: true };
      },
      5,
    ],
    [
      "Escape tarih-saat adı yazmazsa yalnız Escape hükmü düşer",
      (m) => {
        m.escape = { closed: true, note: "kayıt" };
      },
      6,
    ],
    [
      "Enter yazılan adı kaydetmezse yalnız Enter hükmü düşer",
      (m) => {
        m.enter = { closed: true, typed: "klavye kaya", note: "09.12.2026 05:46" };
      },
      7,
    ],
  ];

  for (const [title, breakIt, index] of cases) {
    it(title, () => {
      const m = healthy();
      breakIt(m);
      const checks = keyboardVerdicts(m);
      expect(checks.map((c) => c.ok)).toEqual(checks.map((_, i) => i !== index));
    });
  }

  it("imza boş düğümde boş dizedir", () => {
    expect(focusSignature(null)).toBe("");
    expect(focusSignature({ id: "a", cls: "b", text: "c" })).toBe("a|b|c");
  });
});

describe("sonda — atlama ve npm betiği", () => {
  it("ikili yoksa atlanır (hüküm uydurulmaz)", () => {
    expect(skipReason("C:\\yok\\Votex.exe", () => false)).toContain("kurulu uygulama yok");
    expect(skipReason("", () => true)).toBe("ikili yolu yok");
    expect(skipReason("C:\\var\\Votex.exe", () => true)).toBe(null);
  });

  it("npm betiği bu sondanın yolunu gösterir", () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
    expect(pkg.scripts["test:e2e:record-name-keyboard"]).toBe(
      "node scripts/isimKlavyeKuruluProbe.mjs",
    );
  });
});

describe("odak halkası stili", () => {
  const css = readFileSync(resolve(ROOT, "ui/styles.css"), "utf8");

  it("girdi ve ad düğmeleri görünür outline alır", () => {
    expect(css).toContain(".record-name-input:focus-visible,\n.record-name-choice:focus-visible");
  });

  it("hızlı ad düğmeleri TEK satırda durur (sarma yok, yatay kaydırma var)", () => {
    const block = css.slice(
      css.indexOf(".record-name-choices {"),
      css.indexOf(".record-name-choices[hidden]"),
    );
    expect(block).toContain("flex-wrap: nowrap");
    expect(block).toContain("overflow-x: auto");
    expect(block).not.toContain("flex-wrap: wrap");
  });

  it("clip-path taşıyan .mil düğmeleri içe çizilmiş halka alır", () => {
    expect(css).toContain(".record-name-actions .mil:focus-visible");
    expect(css).toContain("box-shadow: inset 0 0 0 2px #3ec8ff");
  });
});
