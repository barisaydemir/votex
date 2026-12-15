/**
 * stageTargetLock.test.js — CANLI 3D'nin SAĞ ÜST kilidi rozetinin ÇİZİMİ.
 *
 * Zincir kaynaktan koşar: gerçek `ui/stageHud.js` (başsız DOM sahte düğümlerle)
 * + gerçek `styles.css` + panelin gerçek çağrı satırı. Kilitlenenler:
 *  1. Rozet sağ üstte ve pusulanın ALTINDA durur (CSS ölçüsü).
 *  2. Model görünmezse rozet gizlenir, eski yazı silinir.
 *  3. Ölçülmüş açı oku döndürür; ölçülmemiş açıda ok gizli kalır.
 *  4. Panel rozeti KENDİ kurar (`targetLockBadge` → `setStageTargetLock`),
 *     yön/menzil hesabını ikinci kez yazmaz.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// SATIR SONU: Windows çalışma kopyası CRLF olabilir; ölçü satırları `\n`dir
// (eşleşme satır sonundan bağımsız olsun, ölçü değişmesin).
const css = readFileSync(join(HERE, "..", "styles.css"), "utf8").replace(/\r\n/g, "\n");
const panelSrc = readFileSync(join(HERE, "..", "live", "livePanel.js"), "utf8");

const nodes = new Map();

function makeNode(id) {
  return {
    id,
    hidden: false,
    textContent: "",
    dataset: {},
    style: {},
    children: [],
    classList: { contains: () => false, toggle: () => {}, add: () => {}, remove: () => {} },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ width: 0, height: 0, right: 0, bottom: 0 }),
  };
}

vi.mock("../app/state.js", () => ({
  $: (id) => nodes.get(id) || null,
  state: {},
}));

const { setStageTargetLock } = await import("../ui/stageHud.js");

beforeEach(() => {
  nodes.clear();
  for (const id of [
    "viewer",
    "stage-hud",
    "stage-target-lock",
    "stage-target-lock-arrow",
    "stage-target-lock-text",
  ]) {
    nodes.set(id, makeNode(id));
  }
});

describe("setStageTargetLock — sağ üst rozet çizimi", () => {
  it("kilitli modelde yazıyı ve sarı kilit durumunu basar", () => {
    setStageTargetLock({ visible: true, deg: 53.1, locked: true, text: "kilitli · hedef önde sağda · 5 m" });
    const host = nodes.get("stage-target-lock");
    expect(host.hidden).toBe(false);
    expect(host.dataset.locked).toBe("1");
    expect(nodes.get("stage-target-lock-text").textContent).toBe("kilitli · hedef önde sağda · 5 m");
    const arrow = nodes.get("stage-target-lock-arrow");
    expect(arrow.hidden).toBe(false);
    expect(arrow.style.transform).toBe("rotate(53.1deg)");
  });

  it("ölçülmemiş açıda oku gizler, yazıyı sebeple basar", () => {
    setStageTargetLock({ visible: true, deg: null, locked: true, text: "kilitli · cihaz yönü ölçülmedi — dönüş yazılmadı" });
    expect(nodes.get("stage-target-lock").hidden).toBe(false);
    expect(nodes.get("stage-target-lock-arrow").hidden).toBe(true);
    expect(nodes.get("stage-target-lock-text").textContent).toContain("ölçülmedi");
  });

  it("null/görünmez model rozeti gizler ve eski yazıyı siler", () => {
    setStageTargetLock({ visible: true, deg: 10, locked: true, text: "kilitli · hedef önde" });
    setStageTargetLock(null);
    const host = nodes.get("stage-target-lock");
    expect(host.hidden).toBe(true);
    expect(host.dataset.locked).toBe("");
    expect(nodes.get("stage-target-lock-text").textContent).toBe("");
    expect(nodes.get("stage-target-lock-arrow").hidden).toBe(true);
  });
});

describe("sağ üst köşe — CSS ölçüsü", () => {
  it("rozet sağa ve üst şeridin altına sabitlenir, tıklamayı geçirir", () => {
    const block = /\.stage-target-lock \{([^}]*)\}/.exec(css)?.[1] || "";
    expect(block).toContain("position: absolute;");
    expect(block).toMatch(/right:\s*10px;/);
    expect(block).toMatch(/top:\s*54px;/);
    expect(block).toContain("pointer-events: none;");
    // Pusula üstte kalır: rozet onun altına iner (10 px'te çakışırdı).
    expect(css).toMatch(/\.stage-compass \{[^}]*top: 10px;/);
  });

  it("yazı 9 px'in altına inmez (gerçek tarayıcıda 8,448 px ölçüldü)", () => {
    expect(css).toContain("font-size: max(9px, 0.6rem);");
  });

  it("ok 0°'de yukarı bakar (önde), gizliyken çizilmez", () => {
    const arrow = /\.stage-target-lock-arrow \{([^}]*)\}/.exec(css)?.[1] || "";
    expect(arrow).toContain("border-bottom: 12px solid var(--hud-ok);");
    expect(css).toContain(".stage-target-lock-arrow[hidden] {\n  display: none !important;\n}");
    expect(css).toContain(".stage-target-lock[hidden] {\n  display: none !important;\n}");
  });
});

describe("panel hattı — rozeti panel kurar", () => {
  it("guidance turu rozeti kendi modelinden yazar", () => {
    expect(panelSrc).toContain('import { lockFrom, lockTarget, verticalOffsetM, TARGET_LOCK_PREDICT_DEFAULT } from "./targetLock.js";');
    expect(panelSrc).toContain("setStageTargetLock(targetLockBadge({");
    expect(panelSrc).toContain("lockTarget({");
    expect(panelSrc).toContain("verticalOffsetM({ probe: badgeProbe, target: single })");
    // Kilit sıfırlaması tek yerde: temizlemede rozet de susar.
    expect(panelSrc).toContain("setStageTargetLock(null);");
  });

  it("kilit kaybı sessiz kalmaz: rozet 'kilit bırakıldı'yı taşır", () => {
    // Kilit düşünce analiz seçimi bırakır ve `guidanceModel` gizli kalırdı —
    // yazı boşalıyordu (0.4.783'te canlı hatta ölçüldü). Kayıp, yeni seçim
    // yapılana kadar rozette TAŞINIR (yalnız-sebep modeli).
    expect(panelSrc).toContain("if (badgeLock.released === true) panel.lockLost = true;");
    // Kayıp yazısını yalnız BAŞARILI bir kilit siler; `single` (seçim aynı
    // kaldıkça) yazıyı silerse kayıp bir sonraki turda maskelenirdi (0.4.786).
    expect(panelSrc).toContain("if (badgeLock.ok) panel.lockLost = false;");
    expect(panelSrc).toContain(
      "const releaseNote = badgeLock.released === true || panel.lockLost === true;",
    );
    expect(panelSrc).toContain(": { visible: true, relativeDeg: null, distanceM: null },");
    // Kilit yokken seçim kilidi KURAR; kayıp yazısı yaşarken kurmaz (maskeleme).
    expect(panelSrc).toContain("previous: previousLock || (panel.lockLost ? null : lockFrom(single)),");
    // Geçmiş kilidin KENDİSİNDE taşınır (ikinci dizi yok).
    expect(panelSrc).toContain("history: [...(previousLock?.history || []), badgeLock.position].slice(-3),");
    // YENİ SEÇİM kilidi yeniden kurar: seçim yazıcısı kayıp notunu temizler.
    expect(panelSrc).toContain("panel.lockLost = false;");
    expect(panelSrc).toContain("panel.targetLock = null;");
    // KİLİT KAYBI UYGULAMANIN AKIŞIYLA DOĞAR: odağı bırakma (Escape) kilit
    // kapsamını da bırakır; analiz kendi seçimini bırakırken KİLİDİ BIRAKMAZ.
    expect(panelSrc).toContain("function clearLiveFocus({ restoreCamera = true, releaseLock = true } = {}) {");
    expect(panelSrc).toContain("if (releaseLock && panel.targetLock && panel.lockLost !== true) {");
    expect(panelSrc).toContain("clearLiveFocus({ restoreCamera: false, releaseLock: false });");
    // Yapışkan kayıp rozetin GİRDİSİNE taşınır (ikinci bir biçim yazılmaz).
    expect(panelSrc).toContain("const badgeInput = panel.lockLost === true");
    expect(panelSrc).toContain("lock: badgeInput,");
    // Sahne temizlenince kayıp notu da silinir (bayat sebep kalmasın).
    expect(panelSrc).toContain("panel.lockLost = false;");
  });

  it("canlı 3D yüzeyi HUD'u açar (rozet yalnız sahnede görünür)", () => {
    // Gerçek tarayıcıda ölçüldü (0.4.785): 3 321 nokta + 11 satır varken HUD
    // GİZLİ kaldı — rozet sahada hiç görünmüyordu, çünkü HUD yalnız GÖRÜNTÜ
    // sekmesinde geri kuruluyordu. Canlı tur yüzeyi HUD'ü kendi kurar.
    expect(panelSrc).toContain("syncStageHudFromSurface");
    expect(panelSrc).toContain(
      "if (turn.drawn && liveTabActive()) syncStageHudFromSurface(panel.scene);",
    );
  });

  it("panel rozet için ikinci bir açı hesabı yazmaz", () => {
    const start = panelSrc.indexOf("const badgeProbe =");
    const block = panelSrc.slice(start, start + 700);
    expect(block).not.toContain("Math.atan2");
    expect(block).not.toContain("Math.hypot");
  });
});
