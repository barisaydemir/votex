#!/usr/bin/env node
/**
 * deviceIdentityTest.mjs — ADIM ADIM KİMLİK TESTİNİ DOSYALARDAN ölçer.
 *
 * Neden: cihazın ham sütunlarının adı firmware'de tanımlı ve depoda belge YOK.
 * Bir sütunu "manyetik/konum/termal" diye adlandırmanın dürüst yolu, cihaza
 * BİLİNEN bir uyaran uygulayıp tepkisini ölçmektir (bkz. `reports/cihaz-alanlari`).
 * Uygulama içi koşu `ui/live/livePanel.js`te; bu betik AYNI ölçüm modülünü
 * (`ui/device/identityProbe.js`) beş metin dosyası üzerinde koşar ve kalıcı
 * rapor yazar — ikinci bir eşik/karar yolu YOK.
 *
 * Kullanım (eksenli protokol — mıknatıs X/Y/Z, kaydırma X/Y ayrı dosya):
 *   node scripts/deviceIdentityTest.mjs \
 *     --stance durus.dat --rotate cevir.dat \
 *     --magnet_x miknatis-x.dat --magnet_y miknatis-y.dat --magnet_z miknatis-z.dat \
 *     --shift_x kaydir-x.dat --shift_y kaydir-y.dat --heat isitma.dat
 *
 * Eski 5 adımlı kayıtlar da okunur (`--magnet` / `--shift`): eksen ayrımı
 * YAPILMAZ, kimlik ölçümü durur — dosyayı yok saymak veriyi yok saymak olurdu.
 *
 *   node scripts/deviceIdentityTest.mjs --dir "C:\olcum"     # adım adı dosya adında
 *   node scripts/deviceIdentityTest.mjs --control olcum.dat # NEGATİF KONTROL
 *
 * Dosya adı eşleşmesi adımın kendi adıyla (Türkçe ya da İngilizce) yapılır ve
 * EKSEN ZORUNLUDUR: `mıknatıs-x.dat`, `mıknatıs-y.dat`, `mıknatıs-z.dat`,
 * `kaydir-x.dat`, `kaydir-y.dat` — ad listesi adım tanımındadır
 * (`identityProbe.IDENTITY_STEPS[].fileAliases`). Düz `mıknatıs.dat` üç eksene
 * birden eşleşemez (hangi eksen olduğu bilinmez); o dosya `--magnet` ile
 * eksensiz okunur.
 *   --no-write · --json
 *
 * Çıktı: `reports/cihaz-kimlik/latest.md` + `latest.json` (--no-write kapatır).
 * `--control` ÖLÇÜM DEĞİLDİR: aynı dosya beş pencereye bölünür ve uyaran
 * uygulanmamış veride modülün ne yazdığı görülür (rapor `kontrol.md`ye gider,
 * çıkış kodu 1). Kimlik iddiası bu kipte GEÇERSİZDİR.
 *
 * SINIR: dosya biçimi metindir (virgül/boşluk/sekme/semicolon ayrımlı sayı
 * satırları). Cihazın kendi `.dat` dökümü ve uygulamanın metin akışı bu biçimde;
 * HAM BLE `.bin` kaydı burada çözülmez (uygulama içi koşu onun için var).
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  IDENTITY_STEPS,
  PROBE_LIMITS,
  PROBE_LIMIT_NOTE,
  identifyColumns,
  stepFileAliasMatch,
} from "../ui/device/identityProbe.js";

const REPORT_DIR = resolve("reports", "cihaz-kimlik");
const STEP_IDS = IDENTITY_STEPS.map((s) => s.id);

/**
 * Metin dosyasını sayı satırlarına çevir.
 *
 * Baskın genişlik (en çok görülen alan sayısı) sütun kümesidir; farklı genişlik
 * SUÇLANIR ve sayılır (başlık satırı, yarım satır) — sessiz kırpma yok.
 *
 * @param {string} text
 * @returns {{rows:number[][], bad:number, width:number, lines:number}}
 */
export function parseTextRecording(text) {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const widths = new Map();
  const parsed = [];
  for (const line of lines) {
    const parts = line
      .replace(/["']/g, "")
      .split(/[,\t;]|\s{2,}|\s+/)
      .map((p) => p.trim())
      .filter((p) => p !== "");
    const values = parts.map(Number);
    if (!values.length || !values.every((v) => Number.isFinite(v))) {
      parsed.push(null);
      continue;
    }
    widths.set(values.length, (widths.get(values.length) || 0) + 1);
    parsed.push(values);
  }
  let width = 0;
  let best = 0;
  for (const [w, count] of widths) {
    if (count > best || (count === best && w > width)) {
      best = count;
      width = w;
    }
  }
  const rows = parsed.filter((r) => r && r.length === width);
  return { rows, bad: lines.length - rows.length, width, lines: lines.length };
}

/**
 * Klasördeki kayıtlar (adım adı dosya adında geçen ilk dosya).
 *
 * Eşleşme adımın `fileAliases`inden gelir (`ui/device/identityProbe`): operatör
 * kayıtları Türkçe de adlandırabilir (`duruş.dat`, `çevir.dat`) — burada ikinci
 * bir ad listesi YAZILMAZ.
 */
function findStepFile(dir, step) {
  const entries = readdirSync(dir)
    .map((name) => ({ name, path: join(dir, name) }))
    .filter((e) => {
      try {
        return statSync(e.path).isFile() && statSync(e.path).size > 0;
      } catch (_) {
        return false;
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return entries.find((e) => stepFileAliasMatch(e.name, step)) || null;
}

/** Rapor gövdesi (markdown) — yalnız ÖLÇÜLEN sayılar ve testin sınırı. */
export function buildMarkdown({ steps, result, generatedAt }) {
  const out = [];
  out.push(`# Cihaz kimlik testi — ${steps.length} adım`);
  out.push("");
  out.push(`Tarih: ${generatedAt}`);
  out.push("");
  out.push("> Kimlik, cihaza BİLİNEN uyaran uygulanarak ÖLÇÜLÜR. Bu rapor `ui/device/identityProbe.js`");
  out.push("> çıktısıdır; aynı modül uygulama içi koşuda da kullanılır (ikinci kural yoktur).");
  out.push("");
  out.push("## Kaynaklar");
  out.push("");
  out.push("| Adım | Dosya | Satır | Alan | Aykırı satır |");
  out.push("|---|---|---|---|---|");
  for (const step of steps) {
    out.push(
      `| ${step.label} | ${step.file || "—"} | ${step.rows} | ${step.width || "—"} | ${step.bad} |`,
    );
  }
  out.push("");
  if (!result.measured) {
    out.push("## Sonuç");
    out.push("");
    out.push(`**Ölçülmedi.** ${result.reason}`);
    out.push("");
  } else {
    out.push("## Sonuç");
    out.push("");
    out.push(`**${result.summaryText}**`);
    out.push("");
    out.push(`Not: ${result.noteText}`);
    out.push("");
    out.push("### Sütunlar");
    out.push("");
    for (const line of result.tableLines) out.push(`- ${line}`);
    out.push("");
    if (result.roleHintText) {
      out.push(`**${result.roleHintText}**`);
      out.push("");
    }
  }
  out.push("## Ölçülen adım pencereleri");
  out.push("");
  out.push("| Adım | Satır | Ölçüldü |");
  out.push("|---|---|---|");
  for (const step of result.steps) {
    out.push(`| ${step.label} | ${step.samples} | ${step.available ? "evet" : "HAYIR"} |`);
  }
  out.push("");
  out.push("## Sınırlar");
  out.push("");
  out.push(`- ${PROBE_LIMIT_NOTE}`);
  out.push(
    `- Karar eşikleri: tepki z ≥ ${PROBE_LIMITS.responseZ} · kalıcı z ≥ ${PROBE_LIMITS.retainedZ}` +
      ` · çevirme süpürmesi ≥ ${PROBE_LIMITS.rotateSweepDeg}° (tutarlılık ≥ ${PROBE_LIMITS.rotateConsistency})`,
  );
  out.push(
    `- Gürültü tabanı için en az ${PROBE_LIMITS.minStanceRows} satır duruş, her uyaran penceresi için en az ${PROBE_LIMITS.minRows} satır gerekir.`,
  );
  out.push(
    "- Mıknatıs adımında cihaz OYNAYARAK kayarsa konum sütunları da değişir: kimlik \"kalıcı yer değiştirme\" gerekçesiyle konum çıkar, manyetik değil. Protokol uyaran sırasında cihazı sabit tutmayı gerektirir.",
  );
  out.push(
    "- HAM BLE `.bin` kaydı burada çözülmez; uygulama içi koşu (CANLI 3D → 🧪 Kimlik testi) akıştan okur.",
  );
  return out.join("\n");
}

/** KONTROL: tek dosyayı adım sayısı kadar eşit pencereye böler (uyaran YOK). */
export function controlWindows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const size = Math.floor(list.length / STEP_IDS.length);
  const windows = {};
  STEP_IDS.forEach((id, i) => {
    windows[id] = i === STEP_IDS.length - 1
      ? list.slice(i * size)
      : list.slice(i * size, (i + 1) * size);
  });
  return windows;
}

function main(argv = process.argv.slice(2)) {
  const stepPaths = {};
  // ESKİ 5 ADIMLI KAYIT: `--magnet` / `--shift` tek pencere olarak okunur.
  const legacyPaths = {};
  let dirArg = "";
  let controlArg = "";
  let write = true;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--") && STEP_IDS.includes(a.slice(2))) {
      stepPaths[a.slice(2)] = argv[++i] ?? "";
    } else if (a === "--magnet" || a === "--shift") {
      legacyPaths[a.slice(2)] = argv[++i] ?? "";
    } else if (a === "--dir") dirArg = argv[++i] ?? "";
    else if (a === "--control") controlArg = argv[++i] ?? "";
    else if (a === "--no-write") write = false;
    else if (a === "--json") json = true;
    else if (a === "-h" || a === "--help") {
      console.log(
        `Kullanım: node scripts/deviceIdentityTest.mjs [${STEP_IDS.map((s) => `--${s} <dosya>`).join(" ")}] [--dir <klasör>] [--control <dosya>] [--no-write] [--json]`
        + `\n--dir kipinde dosya adı adımı taşır: ${IDENTITY_STEPS.map((s) => `${s.label} → ${s.fileAliases.join("/")}`).join(" · ")}`,
      );
      return 0;
    }
  }

  if (!controlArg && !dirArg && !STEP_IDS.some((id) => stepPaths[id]) && !Object.keys(legacyPaths).length) {
    console.error(
      "❌ Ölçüm için adımların dosyaları gerekir (" +
        STEP_IDS.map((s) => `--${s} <dosya>`).join(" ") +
        ") ya da --dir <klasör>. Uyaran uygulanmadan kimlik yazılmaz; tek kaydı kontrol etmek için --control <dosya>.",
    );
    return 2;
  }

  if (controlArg) {
    if (!existsSync(controlArg)) {
      console.error(`❌ Dosya yok: ${controlArg}`);
      return 2;
    }
    const parsed = parseTextRecording(readFileSync(controlArg, "utf8"));
    const windows = controlWindows(parsed.rows);
    const names = Array.from({ length: parsed.width }, (_, i) => `#${i + 1}`);
    const result = identifyColumns({ names, windows });
    console.log("");
    console.log("⚠ NEGATİF KONTROL — uyaran UYGULANMADI, kimlik iddiası geçersizdir.");
    console.log(`   kaynak: ${controlArg} · ${parsed.rows.length} satır · ${parsed.width} alan`);
    if (!result.measured) {
      console.log(`\n   ${result.reason}`);
    } else {
      console.log(`\n   ${result.summaryText}`);
      console.log(`   not: ${result.noteText}`);
      for (const line of result.tableLines) console.log(`   ${line}`);
    }
    if (write) {
      mkdirSync(REPORT_DIR, { recursive: true });
      const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
      const lines = [
        "# Cihaz kimlik testi — NEGATİF KONTROL",
        "",
        `Tarih: ${generatedAt}`,
        "",
        `**Bu bir ÖLÇÜM DEĞİLDİR.** Aynı kayıt ${STEP_IDS.length} eşit pencereye bölünmüştür; hiçbir uyaran`,
        "uygulanmadığı için adımların kimlik iddiası geçersizdir. Amaç, ölçümün uyaransız",
        "veride ne yazdığını görmektir.",
        "",
        `Kaynak: \`${controlArg}\` · ${parsed.rows.length} satır · ${parsed.width} alan`,
        "",
        result.measured ? `**${result.summaryText}**` : `**Ölçülmedi:** ${result.reason}`,
        "",
        ...(result.measured ? result.tableLines.map((l) => `- ${l}`) : []),
        "",
        `- ${PROBE_LIMIT_NOTE}`,
      ];
      writeFileSync(join(REPORT_DIR, "kontrol.md"), `${lines.join("\n")}\n`, "utf8");
      console.log("\n✅ Kontrol raporu: reports/cihaz-kimlik/kontrol.md");
    }
    return 1;
  }

  if (dirArg) {
    if (!existsSync(dirArg)) {
      console.error(`❌ Klasör yok: ${dirArg}`);
      return 1;
    }
    for (const step of IDENTITY_STEPS) {
      const found = findStepFile(dirArg, step);
      if (found) stepPaths[step.id] = found.path;
    }
  }

  const missingIds = STEP_IDS.filter((id) => !stepPaths[id]);
  const windows = {};
  const steps = [];
  for (const step of IDENTITY_STEPS) {
    const path = stepPaths[step.id];
    if (!path || !existsSync(path)) {
      windows[step.id] = [];
      steps.push({ id: step.id, label: step.label, file: path || "", rows: 0, width: 0, bad: 0 });
      continue;
    }
    const parsed = parseTextRecording(readFileSync(path, "utf8"));
    windows[step.id] = parsed.rows;
    steps.push({
      id: step.id,
      label: step.label,
      file: path,
      rows: parsed.rows.length,
      width: parsed.width,
      bad: parsed.bad,
    });
  }
  for (const [id, path] of Object.entries(legacyPaths)) {
    if (!path || !existsSync(path)) continue;
    const parsed = parseTextRecording(readFileSync(path, "utf8"));
    windows[id] = parsed.rows;
    steps.push({
      id,
      label: id === "magnet" ? "Mıknatıs (eski tek pencere)" : "Kaydırma (eski tek pencere)",
      file: path,
      rows: parsed.rows.length,
      width: parsed.width,
      bad: parsed.bad,
    });
  }
  if (missingIds.length) {
    console.log(
      `⚠ verilmeyen adım(lar): ${missingIds.join(", ")} — o adımların kanıtı kullanılmadan ölçülecek`,
    );
  }

  const names = steps.find((s) => s.width > 0)
    ? Array.from({ length: steps.find((s) => s.width > 0).width }, (_, i) => `#${i + 1}`)
    : [];
  const result = identifyColumns({ names, windows });

  console.log("");
  console.log(`📊 ${steps.map((s) => `${s.label} ${s.rows}`).join(" · ")}`);
  if (!result.measured) {
    console.log(`\n⛔ ${result.reason}`);
  } else {
    console.log(`\n🔬 ${result.summaryText}`);
    console.log(`   not: ${result.noteText}`);
    console.log("");
    for (const line of result.tableLines) console.log(`   ${line}`);
    if (result.roleHintText) console.log(`\n   ${result.roleHintText}`);
  }

  const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  if (json) {
    console.log(`\n${JSON.stringify({ generatedAt, steps, result }, null, 2)}`);
  }
  if (write) {
    mkdirSync(REPORT_DIR, { recursive: true });
    writeFileSync(
      join(REPORT_DIR, "latest.md"),
      `${buildMarkdown({ steps, result, generatedAt })}\n`,
      "utf8",
    );
    writeFileSync(
      join(REPORT_DIR, "latest.json"),
      `${JSON.stringify(
        {
          generatedAt,
          source: dirArg ? { mode: "dir", dir: dirArg } : { mode: "files" },
          steps,
          result,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    console.log("\n✅ Rapor yazıldı: reports/cihaz-kimlik/latest.md · .json");
  }
  return result.measured ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}

export { main };

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/cihaz-kimlik/kontrol.md",
  "reports/cihaz-kimlik/latest.md",
];
