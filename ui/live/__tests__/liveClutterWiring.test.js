/**
 * liveClutterWiring.test.js — CANLI 3D sol kolonun KALABALIK kapısı.
 *
 * Ölçülen istek (operatör, ekran görüntüsüyle): "şu gereksiz kalabalık kalksın" —
 * oturum kaydı · kare kaydı · oynatma kartları uzun yol/not satırlarıyla üst
 * üste açıktı. Çözüm: kartlar KATLANIR, durum tek satır ÖZETTE kalır; hiçbir
 * işlev kaldırılmadı ve durum metni İKİNCİ kez yazılmadı (özete kopyalanır).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
const panelSrc = readFileSync(new URL("../livePanel.js", import.meta.url), "utf8");

const FOLDS = [
  { id: "live-record-fold", state: "live-record-fold-state", source: "live-record-status" },
  { id: "live-replay-fold", state: "live-replay-fold-state", source: "live-replay-status" },
];

describe("kayıt kartları katlanır — varsayılan KAPALI", () => {
  for (const fold of FOLDS) {
    it(`${fold.id}: kapalı açılır, özet yuvası vardır, içerik korunur`, () => {
      const start = html.indexOf(`id="${fold.id}"`);
      expect(start, `${fold.id} markup'ta yok`).toBeGreaterThan(-1);
      // `open` yok: kalabalık ilk bakışta görünmez.
      expect(html.slice(start - 120, start)).not.toContain(" open");
      const end = html.indexOf("</details>", start);
      const block = html.slice(start, end);
      expect(block).toContain(`id="${fold.state}"`);
      // Durum yuvası ve asıl içerik kartın İÇİNDE kalır (işlev gizlenmedi).
      expect(block).toContain(`id="${fold.source}"`);
      expect(block).toContain('class="dta-settings"');
    });
  }

  it("kayıt BAŞLAT/DURDUR katlamanın DIŞINDA — kapalıyken de basılır", () => {
    // Ölçülen kusur (0.4.833): düğme kapalı katlamanın içindeydi; kutusu
    // duruyordu ama boyanmıyordu, gerçek tıklama alttaki tarama kartına
    // gidiyordu. Kural: iki düğme katlamanın DIŞINDA, her zaman görünür.
    const start = html.indexOf('id="live-record-fold"');
    const end = html.indexOf("</details>", start);
    const foldBlock = html.slice(start, end);
    expect(foldBlock).not.toContain('id="btn-live-record-start"');
    expect(foldBlock).not.toContain('id="btn-live-record-stop"');
    const controls = html.indexOf('id="live-record-controls"');
    expect(controls).toBeGreaterThan(-1);
    expect(controls).toBeLessThan(start);
    const row = html.slice(controls, html.indexOf("</div>", controls));
    expect(row).toContain('id="btn-live-record-start"');
    expect(row).toContain('id="btn-live-record-stop"');
  });

  it("kimlik testi de kapalı kalır (önceki kural bozulmadı)", () => {
    const start = html.indexOf('id="live-identity-fold"');
    expect(html.slice(start - 120, start)).not.toContain(" open");
  });
});

describe("özet metni TEK kaynaktan kopyalanır", () => {
  it("kayıt ve oynatma kartı durum metnini kendi yuvasına yazar (ikinci cümle yok)", () => {
    for (const fold of FOLDS) {
      expect(panelSrc).toContain(`$("${fold.state}")`);
    }
    expect(panelSrc).toContain("String(statusEl?.textContent");
  });
});

describe("Tespitler kartı aynı dilde katlanır", () => {
  it("kapalı açılır, sayı ÖZETTE (tek yuva), liste gövdede", () => {
    const start = html.indexOf('id="live-detections-fold"');
    expect(start).toBeGreaterThan(-1);
    expect(html.slice(start - 120, start)).not.toContain(" open");
    const end = html.indexOf("</details>", start);
    const block = html.slice(start, end);
    const summary = block.slice(0, block.indexOf("</summary>"));
    // Sayaç özette: ikinci bir "N satır · N tespit" yuvası yok.
    expect(summary).toContain('id="live-detections-sub"');
    expect(block.split('id="live-detections-sub"').length - 1).toBe(1);
    expect(block).toContain('id="live-structure-list"');
    expect(block).toContain('id="live-range-note"');
  });

  it("satırlar ilk gelince açılır, operatörün kapatması ezilmez", () => {
    expect(panelSrc).toContain('$("live-detections-fold")');
    expect(panelSrc).toContain("panel.detectionRowsShown");
    // Geçiş kuralı: yalnız 0 → N açar, boşalınca kapanır.
    expect(panelSrc).toContain("rowCount > 0 && previousCount === 0");
    expect(panelSrc).toContain("rowCount === 0");
  });
});

describe("kart durumu oturumlar arası kalır", () => {
  it("kayıtlı durum 'son durum (SS:DD)' diye yazılır, canlı iddia olarak sunulmaz", () => {
    expect(panelSrc).toContain("rememberedLiveCard");
    expect(panelSrc).toContain("son durum");
    // Saat damgası zorunlu: damgasız durum canlı sanılır.
    expect(panelSrc).toContain("cardClockText(saved.at)");
  });

  it("boş durum kaydı SİLMEZ (geri yükleme bir sonraki turda yok olmaz)", () => {
    // Ölçülen kusur (0.4.496): boş metin `rememberLiveCard(key, "")` çağırıp
    // kaydı siliyordu.
    expect(panelSrc).not.toMatch(/rememberLiveCard\(\s*key\s*,\s*""\s*\)/);
    expect(panelSrc).toContain("if (!text || isCardEmptyText(key, text)) return;");
  });
});

describe("tek kayıt paneli üç sekmede paylaşılır", () => {
  it("kayıt/oynatma kartları tek grupta ve CANLI 3D + RADAR + KAYIT ANALİZİ modlarında görünür", () => {
    const start = html.indexOf('id="screen-record-group"');
    expect(start).toBeGreaterThan(-1);
    // Kayıtlar/kayıt oynatma her yerde: aynı grup üç modülde görünür.
    expect(html.slice(start, start + 300)).toContain('data-mod-show="live,radar,recording"');
    expect(html).not.toContain('id="live-frame-fold"');
    // Sağ panel yapı listesi radar sekmesinde de okunur.
    expect(html).toContain('<div id="intel-live" data-intel-mod="live,radar">');
  });
});
