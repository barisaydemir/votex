import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ORTAK EYLEM ÇUBUĞU — DÜĞME → İŞLEV SÖZLEŞMESİ.
 *
 * Üç ölçüm ekranının çubuğu aynı dört yuvayı (`data-action`) taşır; her yuvanın
 * hangi kanonik işlevi çağırdığı EKRANIN KENDİ modülünde yazılıdır. Bir yuva
 * yanlış işleve (ya da başka ekranın işlevine) bağlanırsa düğme çalışıyor
 * görünür ama yanlış şeyi yapar — bu test onu kilitler:
 *
 *   CANLI 3D  : fit → refitScene · clear → clearScene · analyze → runLiveAnalysis
 *               · csv → exportCapturedObjects("csv")
 *   3D RADAR  : fit → fitRadarToData · clear/analyze/csv → CANLI 3D köprüleri
 *               (`clearLiveScreenFromRadar` · `analyzeLiveScreenFromRadar` ·
 *               `exportLiveCapturedCsv`) — radar ikinci ölçüm yolu yazmaz
 *   KAYIT     : fit → frameRecordingScene · clear → clearRecordingAnalysis
 *               · analyze → rerunRecordingAnalysis · csv → downloadCsv
 *
 * Her işleyicide kanonik listeden TAM OLARAK BİR işlev geçmelidir: "doğru
 * işlevi de çağırıyor" yetmez, yanlış işlevi de çağırmamalı.
 */

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

/** Kanonik işlev adları — iki ekranın aynı işi iki kere yazmasını yakalar. */
const CANONICAL_CALLS = [
  "refitScene",
  "clearScene",
  "runLiveAnalysis",
  "exportCapturedObjects",
  "fitRadarToData",
  "clearLiveScreenFromRadar",
  "analyzeLiveScreenFromRadar",
  "exportLiveCapturedCsv",
  "frameRecordingScene",
  "clearRecordingAnalysis",
  "rerunRecordingAnalysis",
  "downloadCsv",
];

/**
 * Düğmenin tıklama işleyicisinin ARGÜMAN metni.
 *
 * `addEventListener("click", <argüman>)` içindeki argüman, parantez/ayraç
 * dengesiyle kesilir: hem `() => expr` hem `() => { … }` hem de doğrudan
 * fonksiyon referansı (`downloadCsv`) aynı yoldan okunur.
 */
function clickHandler(src, id) {
  const marker = `("${id}")?.addEventListener("click",`;
  const at = src.indexOf(marker);
  if (at < 0) return null;
  const start = at + marker.length;
  let depth = 0;
  for (let i = start; i < src.length; i += 1) {
    const c = src[i];
    if (c === "(" || c === "{" || c === "[") depth += 1;
    else if (c === ")" || c === "}" || c === "]") {
      if (depth === 0) return src.slice(start, i);
      depth -= 1;
    }
  }
  return null;
}

/** İşleyicinin çağırdığı kanonik işlevler (ad geçiyorsa çağrı sayılır). */
function canonicalCallsIn(handler) {
  return CANONICAL_CALLS.filter((name) => handler.includes(name));
}

const SCREENS = [
  {
    tab: "live",
    file: "ui/live/livePanel.js",
    actions: {
      fit: { id: "btn-live-refit", calls: "refitScene" },
      clear: { id: "btn-live-clear", calls: "clearScene" },
      analyze: { id: "btn-live-analyze", calls: "runLiveAnalysis" },
      csv: { id: "btn-live-capture-csv", calls: "exportCapturedObjects" },
    },
  },
  {
    tab: "radar",
    file: "ui/ui/voxelRadarController.js",
    actions: {
      fit: { id: "radar-fit", calls: "fitRadarToData" },
      clear: { id: "radar-action-clear", calls: "clearLiveScreenFromRadar" },
      analyze: { id: "radar-action-analyze", calls: "analyzeLiveScreenFromRadar" },
      csv: { id: "radar-action-csv", calls: "exportLiveCapturedCsv" },
    },
  },
  {
    tab: "recording",
    file: "ui/recording/recordingPanel.js",
    actions: {
      fit: { id: "recording-fit-view", calls: "frameRecordingScene" },
      clear: { id: "recording-action-clear", calls: "clearRecordingAnalysis" },
      analyze: { id: "recording-action-analyze", calls: "rerunRecordingAnalysis" },
      csv: { id: "recording-export-csv", calls: "downloadCsv" },
    },
  },
];

const html = read("index.html");

/** `id="…"` taşıyan `<button>` etiketi (yuvasıyla birlikte). */
function buttonTag(id) {
  const at = html.indexOf(`id="${id}"`);
  expect(at, `${id} index.html'de olmalı`).toBeGreaterThan(-1);
  const open = html.lastIndexOf("<button", at);
  const close = html.indexOf(">", at);
  expect(open, `${id} bir <button> olmalı`).toBeGreaterThan(-1);
  return html.slice(open, close + 1);
}

describe("ortak eylem çubuğu — düğme → işlev", () => {
  for (const screen of SCREENS) {
    describe(`${screen.tab}`, () => {
      const src = read(screen.file);

      for (const [key, action] of Object.entries(screen.actions)) {
        it(`${key}: ${action.id} → ${action.calls}`, () => {
          // 1. DOM yuvası: düğme, çubuğun beklediği `data-action`ı taşır.
          const tag = buttonTag(action.id);
          const slot = /data-action="([^"]+)"/.exec(tag)?.[1];
          expect(slot, `${action.id} yuvası`).toBe(key);

          // 2. TEK bağ: aynı düğmeye ikinci bir tıklama dinleyicisi yok.
          const marker = `("${action.id}")?.addEventListener("click",`;
          expect(src.split(marker).length - 1, `${action.id} tek bağ`).toBe(1);

          // 3. İşlev: kanonik listeden TAM OLARAK beklenen işlev çağrılır.
          const handler = clickHandler(src, action.id);
          expect(handler, `${action.id} işleyicisi`).toBeTruthy();
          expect(canonicalCallsIn(handler)).toEqual([action.calls]);
        });
      }
    });
  }
});

describe("radar köprüsü — kanonik yol CANLI 3D'de kalır", () => {
  const live = read("ui/live/livePanel.js");

  /** `export function ad(…) { … }` gövdesi (parantez dengesiyle). */
  function functionBody(src, name) {
    const at = src.indexOf(`export function ${name}(`);
    expect(at, `${name} dışa açılmalı`).toBeGreaterThan(-1);
    const open = src.indexOf("{", at);
    let depth = 0;
    for (let i = open; i < src.length; i += 1) {
      if (src[i] === "{") depth += 1;
      else if (src[i] === "}") {
        depth -= 1;
        if (depth === 0) return src.slice(open, i + 1);
      }
    }
    return "";
  }

  it("üç köprü de kendi kanonik işlevine devreder (kopya yok)", () => {
    expect(functionBody(live, "clearLiveScreenFromRadar")).toContain("clearScene()");
    expect(functionBody(live, "analyzeLiveScreenFromRadar")).toContain("runLiveAnalysis()");
    expect(functionBody(live, "exportLiveCapturedCsv")).toContain('exportCapturedObjects("csv")');
  });

  it("radar, CANLI 3D'nin iç işlevlerini doğrudan çağırmaz", () => {
    const radar = read("ui/ui/voxelRadarController.js");
    for (const name of ["clearScene(", "runLiveAnalysis(", "exportCapturedObjects("]) {
      expect(radar.includes(name), `radar ${name} çağırmamalı`).toBe(false);
    }
    // Radar'ın çubuğu kanonik köprüleri CANLI 3D'den yükler.
    expect(radar).toContain('import("../live/livePanel.js")');
  });

  it("radar çubuğunun açık/kapalı durumu CANLI 3D düğmelerinden okunur", () => {
    const radar = read("ui/ui/voxelRadarController.js");
    expect(radar).toContain('["radar-action-analyze", "btn-live-analyze"]');
    expect(radar).toContain('["radar-action-csv", "btn-live-capture-csv"]');
  });
});

describe("radar Sığdır — onay metni TEK kaynak", () => {
  const radar = read("ui/ui/voxelRadarController.js");

  it("işleyici metni kendi kurmaz, tek kurucuyu çağırır", () => {
    const handler = clickHandler(radar, "radar-fit");
    expect(handler).toBeTruthy();
    expect(handler).toContain("fitStatusText");
    // Cümle işleyicide YAZILMAZ: "Kadraj …" metni tek modülde yaşar
    // (`ui/app/screenActionText.js`), yoksa ekranlar ayrı cümleler söyleyebilir.
    expect(handler).not.toMatch(/Kadraj|Sığdır/);
  });
});

describe("kayıt analizi — 'Analiz et' aynı hattı koşar", () => {
  const recording = read("ui/recording/recordingPanel.js");

  it("yeniden analiz yeni dosya seçmez, eldeki kaydı analiz hattına verir", () => {
    const at = recording.indexOf("export async function rerunRecordingAnalysis()");
    expect(at).toBeGreaterThan(-1);
    const body = recording.slice(at, at + 260);
    expect(body).toContain("if (!_lastFile) return null;");
    expect(body).toContain("runAnalysis(_lastFile)");
  });
});
