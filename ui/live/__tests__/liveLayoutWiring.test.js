/**
 * liveLayoutWiring.test.js — CANLI 3D YERLEŞİM sözleşmesi (markup + panel yolu).
 *
 * Ölçülen istek (operatör):
 *  1. Oluşan görüntüler KAYDEDİLİP tekrar oynatılabilmeli; var olan yol
 *     çalışmıyordu (diyalog + geri yükleme yok).
 *  2. Kimlik testi gizli olmalı, gerekirse açılabilmeli.
 *  3. Tespitler sağ menüye kaymalı ve EN ÜSTTE görünmeli.
 *
 * Bu dosya o üç sözleşmeyi KİLİTLER: kimlik kartı kapalı bir <details> içinde,
 * tespit listesi sağ panelde (2B haritadan ÖNCE), kare dosyaları sabit klasöre
 * yazılıp listeden geri yükleniyor (ayrı oynatıcı yok — mevcut `createRecording`).
 * Liste/satır kuralı burada TEKRARLANMAZ: yalnız yer ve yol denetlenir.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panelSrc = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");
const frameSrc = readFileSync(new URL("../frameRecord.js", import.meta.url), "utf8");
const tauriSrc = readFileSync(new URL("../../api/tauri.js", import.meta.url), "utf8");
const libSrc = readFileSync(new URL("../../../src-tauri/src/lib.rs", import.meta.url), "utf8");
const rustSrc = readFileSync(new URL("../../../src-tauri/src/live_frames.rs", import.meta.url), "utf8");

/** `id="..."` öğesinin bulunduğu blok (kaba metin dilimi) — sıra denetimi. */
const at = (needle) => {
  const index = html.indexOf(needle);
  expect(index, `${needle} markup'ta yok`).toBeGreaterThan(-1);
  return index;
};

describe("kimlik testi gizli ama açılabilir", () => {
  it("kart kapalı bir <details> içinde (open yok)", () => {
    const start = at('id="live-identity-fold"');
    const open = html.slice(start - 80, start);
    expect(open).not.toContain(" open");
    const end = html.indexOf("</details>", start);
    const block = html.slice(start, end);
    // Yuvalar aynı kimliklerle katlanmış kartın İÇİNDE kalır.
    for (const id of [
      "live-identity-status",
      "live-identity-steps",
      "btn-live-identity-start",
      "btn-live-identity-export",
    ]) {
      expect(block).toContain(`id="${id}"`);
    }
  });

  it("başlık metni korunur (kart kaybolmadı, yalnız katlandı)", () => {
    expect(html).toContain("🧪 Kimlik testi (8 adım)");
  });
});

describe("tespitler sağ panelde EN ÜSTTE", () => {
  it("liste sağ panelin (intel-live) içinde ve 2B haritadan ÖNCE", () => {
    const intel = at('id="intel-live"');
    const list = at('id="live-structure-list"');
    const plan = at('id="live-plan-canvas"');
    expect(list).toBeGreaterThan(intel);
    expect(list).toBeLessThan(plan);
  });

  it("sol analiz kartında liste YOK — yerine sağ panel yönlendirmesi var", () => {
    const livePanelStart = at('id="live-panel"');
    const analysisStart = html.indexOf('id="live-analysis-note"', livePanelStart);
    const leftBlock = html.slice(analysisStart, at('id="live-void-draw"'));
    expect(leftBlock).not.toContain('id="live-structure-list"');
    expect(leftBlock).toContain("sağ panelde");
  });

  it("hedef menzili satırı listeyle birlikte sağ panele taşındı", () => {
    const list = at('id="live-structure-list"');
    const range = at('id="live-range-note"');
    expect(range).toBeGreaterThan(list);
    expect(html.match(/id="live-range-note"/g)).toHaveLength(1);
  });
});

describe("TEK 3B EKRAN: ikinci tuval gizlenebilir (operatör: \"ekran 2 parça\")", () => {
  it("kart + gizleme kutusu + geri getirme düğmesi AYNI kartta", () => {
    const card = at('id="live-mini-card"');
    const block = html.slice(card, html.indexOf("</div>", html.indexOf('id="live-mini-restore"')));
    for (const id of ["live-mini-merge", "live-mini-restore", "btn-live-mini-restore"]) {
      expect(block).toContain(`id="${id}"`);
    }
    // Geri getirme satırı VARSAYILAN GİZLİ: kart görünürken ikinci bir satır yok.
    expect(html).toMatch(/id="live-mini-restore"[^>]*hidden/);
  });

  it("panel kararı tek yoldan uygular (kutu + düğme aynı fonksiyona bağlı)", () => {
    expect(panelSrc).toContain('$("live-mini-merge")?.addEventListener("change", (event) => applyMiniMerged(');
    expect(panelSrc).toContain('$("btn-live-mini-restore")?.addEventListener("click", () => applyMiniMerged(false));');
    // Tercih uiMemory'den okunur/yazılır — ikinci depo yok.
    expect(panelSrc).toContain("rememberLiveMiniMerged(panel.miniMerged)");
  });
});

describe("kare kaydı: sabit klasör + geri yükleme", () => {
  it("tek kayıt kuralı: kare kaydı arayüzü kaldırıldı", () => {
    for (const id of ["live-frame-fold", "live-frame-recent", "btn-live-frame-load"]) {
      expect(html).not.toContain(`id="${id}"`);
    }
    // Kare dosyası yazma/geri yükleme kodu ortak oynatma motoruyla uyum için
    // durur; operatöre ikinci bir kayıt yüzeyi gösterilmez.
    expect(panelSrc).toContain("tickFrameRecord();");
  });

  it("yazım DİYALOGSUZ: panel `saveLiveFrames`, kare için saveFileDialog YOK", () => {
    expect(panelSrc).toContain("saveLiveFrames");
    expect(panelSrc).not.toContain('saveFileDialog(text, name, "Kare kaydı (JSON)"');
    // Köprü (Tauri) komutu ve Rust modülü aynı adı taşır.
    expect(tauriSrc).toContain('invokeDesktop("save_live_frames"');
    expect(tauriSrc).toContain('invokeDesktop("live_frames_library"');
    expect(tauriSrc).toContain('invokeDesktop("load_live_frames"');
    expect(libSrc).toContain("mod live_frames;");
    expect(libSrc).toContain("commands::link_cmds::save_live_frames");
  });

  it("yükleme çözümü tek yerde (`parseFrameRecord`) ve mevcut oynatma motorunda", () => {
    expect(frameSrc).toContain("export function parseFrameRecord(");
    expect(frameSrc).toContain("export function frameRecordPoints(");
    expect(panelSrc).toContain("parseFrameRecord(text)");
    // Geri yükleme ayrı bir oynatıcı YAZMAZ: kayıt `createRecording`e verilir.
    expect(panelSrc).toContain("points: parsed.points,");
  });

  it("Rust yazımı boş/kare siz/yabancı içeriği reddeder", () => {
    expect(rustSrc).toContain("kare listesi boş");
    expect(rustSrc).toContain("kare kaydı değil (kind)");
    // Listeleme yalnız kendi yazdığı önekli dosyaları görür.
    expect(rustSrc).toContain("FRAMES_PREFIX");
  });
});
