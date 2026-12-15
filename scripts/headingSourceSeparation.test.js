import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  NET_NO_COMPASS_NOTE,
  headingFor,
  netLocationHeadingText,
  netLocationModel,
  netLocationNotes,
} from "../ui/konum/internetLocation.js";

/**
 * SÖZLEŞME — İKİ AYRI ŞEY, TEK YÖN DEĞİL:
 *
 *   (a) KONUM (internet) = BİLGİSAYARIN konumu. IP/tarayıcı servislerinden gelir;
 *       buradan türetilen açı (hedef kerterizi · tarayıcı sensörü · hareket yönü)
 *       YALNIZ o panelin kendi satırlarındadır.
 *   (b) CİHAZ YÖNÜ = operatörün elle girdiği bilinen yön damgası
 *       (`#live-ref-heading` + ⚑ → `parseHeadingReference`) ve cihazın kendi
 *       manyetik kanalları. Kayıt künyesine yalnız (b) yazılır (`cues.headings`).
 *   (c) Hiçbir yoldan (a)'nın açısı cihaz pozu, 3B sahne yönelimi ya da kayıt
 *       künyesi yönü olarak KULLANILMAZ.
 *
 * Bu dosya derleme zamanında görünür kılar: internet modülünü cihaz/live/kayıt
 * kodunun içe aktaramaması + künyeye tek yazma yolu + panel etiketleri.
 * Uçtan uca HTML/panel/Rust bağlaması ayrıca `headingReferenceWiring.test.js`te.
 */

const ROOT = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

/** `ui/` altındaki ÜRETİM .js dosyaları (testler ve __tests__ hariç). */
function productionUiFiles(dir = path.join(ROOT, "ui"), out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      productionUiFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".js") && !entry.name.endsWith(".test.js")) {
      out.push(full);
    }
  }
  return out;
}

const rel = (full) => path.relative(ROOT, full).split(path.sep).join("/");

/** `from "…"`, yan etkili `import "…"`, dinamik `import("…")`, `require("…")`. */
const INTERNET_IMPORT =
  /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["'][^"']*internetLocation\.js["']/;

describe("(a) internet konumu bilgisayarın — cihaz/live/kayıt kodu onu içe aktaramaz", () => {
  it("internetLocation.js yalnız panel + GPS referansı + ana yükleyici tarafından içe aktarılır", () => {
    const importers = productionUiFiles()
      .filter((full) => INTERNET_IMPORT.test(fs.readFileSync(full, "utf8")))
      .map(rel)
      .sort();
    expect(importers).toEqual([
      "ui/konum/internetLocationPanel.js",
      "ui/main.js",
      "ui/ui/kmlExport.js",
    ]);
  });

  it("cihaz pozu / 3B sahne / kayıt yolu internet yönünü OKUMAZ", () => {
    const files = [
      "ui/live/livePanel.js",
      "ui/live/liveState.js",
      "ui/live/probeRadarView.js",
      "ui/live/surveyScan.js",
      "ui/device/magneticPosition.js",
      "ui/device/recordRow.js",
      "ui/device/recordMark.js",
      "ui/ui/deviceLink.js",
      "ui/recording/recordingEvidence.js",
      "src-tauri/src/session_record.rs",
      "src-tauri/src/commands/link_cmds.rs",
    ];
    for (const file of files) {
      const source = read(file);
      for (const token of ["headingFor(", "netLocationModel"]) {
        expect(source, `${file} içinde ${token} olmamalı`).not.toContain(token);
      }
    }
  });

  it("künyeye yazma TEK yol: `linkRecordHeadingRef` yalnız köprü + deviceLink'te", () => {
    const callers = productionUiFiles()
      .filter((full) => /linkRecordHeadingRef\s*\(/.test(fs.readFileSync(full, "utf8")))
      .map(rel)
      .sort();
    expect(callers).toEqual(["ui/api/tauri.js", "ui/ui/deviceLink.js"]);
  });
});

describe("(b) cihaz yönü — elle girilen bilinen yön ve cihazın kendi kanalları", () => {
  it("⚑ girişi CİHAZIN gerçek yönünü ister (bilgisayarın konumunu değil)", () => {
    expect(read("index.html")).toContain("Cihazın baktığı GERÇEK yön");
  });

  it("cihaz pozu cihazın manyetik kanallarından gelir, internet modelinden değil", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain("magneticPosition?.headingDeg");
    expect(panel).toContain("panel.deviceHeading = facing");
  });

  it("elle cihaz yönü sahne okunu çizer ama ÖLÇÜM/kanıt sayılmaz", () => {
    const panel = read("ui/live/livePanel.js");
    const html = read("index.html");
    // Giriş/düğmeler gerçekten bağlı (yol ayrışması yok) ve kayıt gerektirmez.
    expect(html).toContain('id="btn-live-ref-manual"');
    expect(html).toContain('id="btn-live-ref-clear"');
    expect(html).toContain('id="live-ref-manual-note"');
    expect(panel).toContain('$("btn-live-ref-manual")?.addEventListener("click"');
    expect(panel).toContain('$("btn-live-ref-clear")?.addEventListener("click"');
    // ⚑ DAMGASI ölçülen açıyı taşır; elle girilen açı kanıta girmez.
    const mark = panel.slice(
      panel.indexOf("async function markKnownHeading"),
      panel.indexOf("async function startRecording")
    );
    expect(mark).toContain("panel.deviceHeading?.ok === true");
    expect(mark).not.toContain("manualHeadingDeg");
    // Yönlendirme elle yönde çalışır ama sözcüğü "elle yön (doğrulanmadı)"dır:
    // "cihaz yönüne göre" cümlesi ölçülmüş başa aittir.
    expect(panel).toContain("const facing = panel.scene?.facing || null;");
    const guidance = read("ui/live/targetGuidance.js");
    expect(guidance).toContain("GUIDANCE_MANUAL_HEADING");
    expect(guidance).toContain("manual ? GUIDANCE_MANUAL_HEADING : \"cihaz yönüne göre\"");
    // Ölçüm halkası/baş salınımı elle yönü SAYMAZ.
    expect(panel).toContain("model.manual !== true");
    // Etiket tek kaynaktan ve "doğrulanmadı" der.
    expect(read("ui/live/heading.js")).toContain("elle girildi — doğrulanmadı");
  });
});

describe("(c) internet yönü etiketi cihaz yönü diye sunulmaz", () => {
  const fixAt = (headingDeg = null, source = "ip") => ({
    lat: 41,
    lon: 29,
    at: 1_700_000_000_000,
    place: "",
    provider: source === "device" ? "tarayıcı/OS" : "ipwho.is",
    source,
    accuracyM: null,
    headingDeg,
  });

  it("kaynak adı HER ZAMAN yazılır: hedefe kerteriz · tarayıcı sensörü · hareket yönü", () => {
    const target = headingFor({ fix: fixAt(), target: { lat: 41.01, lon: 29 } });
    expect(netLocationHeadingText({ heading: target })).toContain("hedefe kerteriz");

    const sensor = headingFor({ fix: fixAt(270, "device") });
    const sensorText = netLocationHeadingText({ heading: sensor });
    expect(sensorText).toContain("tarayıcı sensörü");
    // "cihaz" sözcüğü burada cihazın yönü iddiası olarak KULLANILMAZ.
    expect(sensorText.toLowerCase()).not.toContain("cihaz");

    const course = headingFor({
      fix: { ...fixAt(null, "device"), lat: 41, lon: 29.01 },
      previousFix: { ...fixAt(null, "device"), lat: 41, lon: 29, at: 1_699_999_980_000 },
    });
    expect(netLocationHeadingText({ heading: course })).toContain("hareket yönü");
  });

  it("panel notu pusula olmadığını her kaynakta söyler (tek sabit)", () => {
    expect(NET_NO_COMPASS_NOTE).toContain("pusula yok");
    for (const source of ["ip", "device"]) {
      expect(netLocationNotes(source)).toContain(NET_NO_COMPASS_NOTE);
    }
  });

  it("model yalnız sunum alanları taşır; cihaz pozu biçimi DEĞİL", () => {
    const model = netLocationModel({ fix: fixAt(90, "device"), now: 1_700_000_001_000 });
    expect(Object.keys(model.heading).sort()).toEqual([
      "deg",
      "distanceM",
      "name",
      "reason",
      "source",
    ]);
  });
});
