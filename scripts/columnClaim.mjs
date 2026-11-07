#!/usr/bin/env node
/**
 * columnClaim.mjs — TEK SÜTUNUN "renk skalasını süren Data" İDDİASINI ölçer.
 *
 * Neden: operatör 12. sütunun haritayı boyayan asıl değer olduğunu düşünüyor.
 * Bu ancak UYARAN altında ölçülür: mıknatıs yaklaştırıldığında #12 sıçrıyorsa
 * iddia doğrulanır; sıçramıyorsa çürür. Bu betik kararı KENDİSİ vermez:
 * kimliği `ui/device/identityProbe.js` ölçer (tek karar yolu, tek eşik tablosu),
 * betik yalnız O KİMLİĞİ iddiaya çevirip raporlar.
 *
 * Kullanım:
 *   node scripts/columnClaim.mjs --stance durus.bin --magnet miknatis.bin --rotate cevir.bin
 *   node scripts/columnClaim.mjs --column 12 --stance … --magnet … --no-write --json
 *
 * Girdi biçimi: uygulamanın kendi `.bin` kaydı (virgüllü ASCII satırlar) ya da
 * aynı biçimde metin döküm. Ayrıştırıcı TEK: `deviceIdentityTest.parseTextRecording`.
 *
 * Çıkış kodları:
 *   0 → ölçüldü (iddia doğrulandı ya da çürüdü)
 *   2 → ÖLÇÜLEMEDİ (mıknatıs/duruş kaydı yok ya da yetersiz) — "iddia çürüdü" DEĞİL
 *   1 → kullanım hatası
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  IDENTITIES,
  LEGACY_WINDOW_IDS,
  MAGNET_AXIS_STEPS,
  PROBE_LIMITS,
  PROBE_LIMIT_NOTE,
  identifyColumns,
  probeNumber,
} from "../ui/device/identityProbe.js";
import { parseTextRecording } from "./deviceIdentityTest.mjs";

export const DEFAULT_COLUMN = 12;
const REPORT_DIR = resolve("reports", "cihaz-kimlik");

/** Ölçüm yapılamadığında çıkış kodu (repo kuralı: 2 = ölçüm yok, hüküm değil). */
export const EXIT_UNMEASURED = 2;

/** İddia hükmü — KODLAR: verified · refuted · unmeasured. */
export const CLAIM_CODES = Object.freeze({
  VERIFIED: "verified",
  REFUTED: "refuted",
  UNMEASURED: "unmeasured",
});

const I = IDENTITIES;

/**
 * Ölçülen kimliği iddiaya çevirir. Eşik YOK: kimlik zaten `identityProbe`ta
 * ölçüldü; burada yalnız o kimliğin iddiayla ilişkisi yazılır.
 *
 * @param {{result:object|null, column?:number}} input
 * @returns {{code:string, head:string, detail:string}}
 */
export function claimVerdict({ result = null, column = DEFAULT_COLUMN } = {}) {
  const n = Number(column) || DEFAULT_COLUMN;
  if (!result?.measured) {
    return {
      code: CLAIM_CODES.UNMEASURED,
      head: `#${n} ölçülemedi — "Data" iddiası sınanmadı`,
      detail: result?.reason || "duruş penceresi yetersiz",
    };
  }
  const col = Array.isArray(result.columns) ? result.columns[n - 1] : null;
  if (!col) {
    return {
      code: CLAIM_CODES.UNMEASURED,
      head: `#${n} ölçülemedi — kayıtta ${n}. sütun yok (genişlik ${result.width})`,
      detail: "sütun sayısı kaydın kendisinden gelir",
    };
  }
  // Mıknatıs uyaranı artık ÜÇ eksende ayrı adım (magnet_x/y/z); eski kayıtta
  // tek `magnet` penceresi. En az bir mıknatıs penceresi ölçülmüşse iddia
  // sınanabilir — eksen ayrımı kimlik satırında yazılır, burada tekrar edilmez.
  const magnetSteps = (result.steps || []).filter(
    (s) => MAGNET_AXIS_STEPS.includes(s.id) || LEGACY_WINDOW_IDS.includes(s.id),
  );
  if (!magnetSteps.some((s) => s.available)) {
    const samples = magnetSteps.reduce((sum, s) => sum + (s.samples || 0), 0);
    return {
      code: CLAIM_CODES.UNMEASURED,
      head: `#${n} ölçülemedi — "Data" iddiası sınanmadı (mıknatıs adımı yok)`,
      detail: `mıknatıs penceresi ${samples}/${PROBE_LIMITS.minRows} satır; `
        + "uyaran uygulanmadığı için sıçrama kanıt sayılmaz",
    };
  }

  // `responses.magnet` = eksenler içinde EN GÜÇLÜ tepki (ölçüm modülü seçer).
  const r = col.responses?.magnet || null;
  const evidence = r?.available
    ? `${r.excursions} ayrı sıçrama · tepe sapma z ${probeNumber(r.peakZ, 0)} · dönüş ${probeNumber((r.keepRatio ?? 0) * 100, 0)}%`
    : "mıknatıs penceresi ölçülemedi";

  switch (col.identity) {
    case I.MAGNETIC:
      return {
        code: CLAIM_CODES.VERIFIED,
        head: `#${n} mıknatısa TEPKİ VERDİ — "renk skalasını süren Data" iddiası DOĞRULANDI`,
        detail: `${evidence} · ${col.reason}`,
      };
    case I.ORIENTATION:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} mıknatısa tepki vermedi, 90° çevirmede DÖNDÜ — "Data" değil, YÖN VEKTÖRÜ`,
        detail: `${col.reason} · mıknatıs: ${evidence}`,
      };
    case I.CONSTANT:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} hiçbir adımda değişmedi — "renk skalasını süren Data" olamaz`,
        detail: col.reason,
      };
    case I.COUNTER:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} tek yönde ilerleyen SAYAÇ — haritayı boyayan değer değil`,
        detail: `${col.reason} · mıknatıs: ${evidence}`,
      };
    case I.POSITION:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} kaydırmada kalıcı yer değiştirdi — KONUM sütunu, renk değeri değil`,
        detail: `${col.reason} · mıknatıs: ${evidence}`,
      };
    case I.MOTION:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} harekete duyarlı, kalıcı değil — "Data" iddiası bu hâliyle çürüdü`,
        detail: `${col.reason} · mıknatıs: ${evidence}`,
      };
    case I.THERMAL:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} ısıtmada yavaş kaydı — TERMAL sütun, renk değeri değil`,
        detail: `${col.reason} · mıknatıs: ${evidence}`,
      };
    default:
      return {
        code: CLAIM_CODES.REFUTED,
        head: `#${n} mıknatıs adımında eşik üstü tepki VERMEDİ — "Data" iddiası ÇÜRÜDÜ`,
        detail: `${evidence} · ${col.reason}`,
      };
  }
}

/** Rapor gövdesi (markdown) — yalnız ÖLÇÜLEN sayılar. */
export function buildClaimMarkdown({ column = DEFAULT_COLUMN, verdict, result = null, sources = {}, generatedAt = "" } = {}) {
  const n = Number(column) || DEFAULT_COLUMN;
  const out = [];
  out.push(`# #${n}. sütun — "renk skalasını süren Data" iddiasının ölçümü`);
  out.push("");
  if (generatedAt) {
    out.push(`Tarih: ${generatedAt}`);
    out.push("");
  }
  const src = Object.entries(sources)
    .filter(([, file]) => file)
    .map(([step, file]) => `- ${step}: \`${file}\``);
  out.push("## Kaynaklar");
  out.push("");
  if (src.length) out.push(...src);
  else out.push("- (kayıt verilmedi)");
  out.push("");
  out.push("## Hüküm");
  out.push("");
  out.push(`**${verdict?.head ?? ""}**`);
  out.push("");
  if (verdict?.detail) {
    out.push(verdict.detail);
    out.push("");
  }
  if (verdict?.code === CLAIM_CODES.UNMEASURED) {
    out.push("> Bu bir HÜKÜM DEĞİLDİR: uyaran uygulanmış kayıt yok. Cihaz gelince "
      + "`npm run claim:column -- --stance durus.bin --magnet miknatis.bin` "
      + "(isteğe bağlı `--rotate cevir.bin`) ile yeniden koşulur. Dosyalar, canlı paneldeki "
      + "«🧪 Kimlik testi (8 adım)» akışının yazdığı adım kayıtlarıdır — aynı adımlar, "
      + "aynı çözümleyici (`deviceIdentityTest.parseTextRecording`). Tek pencere eski "
      + "kayıtlar `--magnet` ile eksensiz okunur.");
    out.push("");
  }
  const col = result?.measured ? result.columns?.[n - 1] : null;
  if (col) {
    out.push("## Ölçülen");
    out.push("");
    out.push("| ölçü | değer |");
    out.push("|---|---|");
    out.push(`| kimlik (identityProbe) | ${col.label} |`);
    out.push(`| gerekçe | ${col.reason} |`);
    out.push(`| duruş tabanı (medyan / MAD) | ${probeNumber(col.base?.median, 1)} / ${probeNumber(col.base?.mad, 2)} |`);
    out.push(`| mıknatıs sıçraması | ${col.responses?.magnet?.available ? col.responses.magnet.excursions : "ölçülmedi"} |`);
    out.push(`| mıknatıs tepe sapma (z) | ${col.responses?.magnet?.available ? probeNumber(col.responses.magnet.peakZ, 0) : "ölçülmedi"} |`);
    out.push(`| mıknatıs dönüş oranı | ${col.responses?.magnet?.available ? `${probeNumber((col.responses.magnet.keepRatio ?? 0) * 100, 0)}%` : "ölçülmedi"} |`);
    const rot = col.responses?.rotate;
    out.push(`| çevirme süpürmesi | ${rot?.available ? `${probeNumber(rot.peakZ, 0)} z` : "ölçülmedi"} |`);
    out.push("");
  }
  out.push("## Karar kuralı (uyaran → hüküm)");
  out.push("");
  out.push(`- **Mıknatıs iki kez** (protokolün kendisi 2 kez uygular): #${n} iki ayrı sıçrama + `
    + "geri dönüş gösteriyorsa → DOĞRULANDI (renk skalasını süren Data).");
  out.push(`- Mıknatısta #${n} SUSUP başka sütunlar sıçrıyorsa → ÇÜRÜDÜ: renk değeri o sütun değil.`);
  out.push(`- #${n} mıknatısta susup 90° çevirmede çiftiyle dönüyorsa → Data değil YÖN VEKTÖRÜ.`);
  out.push(`- #${n} hiçbir adımda değişmiyorsa → Data olamaz (sabit).`);
  out.push("");
  out.push("## Sınır");
  out.push("");
  out.push(PROBE_LIMIT_NOTE);
  out.push("");
  out.push("- Adım dosyaları **aynı kimlik testi koşusundan** olmalı; farklı oturumların "
    + "pencerelerini eşlemek iki farklı tabanı karşılaştırır ve hüküm anlamsız olur "
    + "(araç bunu engellemez, rapordaki kaynak satırı kontrol edilir).");
  out.push("");
  return `${out.join("\n")}\n`;
}

function readArg(argv, name) {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : null;
}

/** Metin kaydı okur (yoksa `null` — hüküm "ölçülemedi" olur, uydurma yok). */
export function readWindow(file) {
  if (!file) return null;
  try {
    const parsed = parseTextRecording(readFileSync(file, "utf8"));
    return parsed.rows.length ? parsed : null;
  } catch (_) {
    return null;
  }
}

/**
 * Ölçümü koşar (dosya → kimlik → iddia hükmü).
 *
 * @returns {{verdict:object, result:object|null, sources:object, markdown:string}}
 */
export function measureClaim({ column = DEFAULT_COLUMN, stance = null, magnet = null, rotate = null } = {}) {
  const windows = {};
  const stanceParsed = readWindow(stance);
  if (stanceParsed) windows.stance = stanceParsed.rows;
  const magnetParsed = readWindow(magnet);
  if (magnetParsed) windows.magnet = magnetParsed.rows;
  const rotateParsed = readWindow(rotate);
  if (rotateParsed) windows.rotate = rotateParsed.rows;

  const result = identifyColumns({ windows });
  const verdict = claimVerdict({ result, column });
  return {
    verdict,
    result,
    sources: { stance: stance || null, magnet: magnet || null, rotate: rotate || null },
    markdown: buildClaimMarkdown({ column, verdict, result, sources: {
      stance: stance || null,
      magnet: magnet || null,
      rotate: rotate || null,
    } }),
  };
}

function main(argv = process.argv.slice(2)) {
  const column = Number(readArg(argv, "--column")) || DEFAULT_COLUMN;
  const stance = readArg(argv, "--stance");
  const magnet = readArg(argv, "--magnet");
  const rotate = readArg(argv, "--rotate");
  if (!stance || !magnet) {
    console.error(
      "kullanım: node scripts/columnClaim.mjs --stance <duruş.bin> --magnet <mıknatıs.bin> "
      + "[--rotate <çevir.bin>] [--column 12] [--no-write] [--json]",
    );
    return 1;
  }
  const { verdict, result, sources, markdown } = measureClaim({ column, stance, magnet, rotate });
  const measured = verdict.code !== CLAIM_CODES.UNMEASURED;

  if (argv.includes("--json")) {
    console.log(JSON.stringify({ column, verdict, sources, measured, result }, null, 1));
  } else {
    console.log(`\n🔎 #${column} — "renk skalasını süren Data" iddiası\n`);
    console.log(`   ${verdict.head}`);
    if (verdict.detail) console.log(`   ${verdict.detail}`);
    if (!measured) {
      console.log("\n   ⚠ ölçüm YAPILMADI — bu bir hüküm değildir (mıknatıs/duruş kaydı gerekli).");
    }
  }

  if (!argv.includes("--no-write")) {
    mkdirSync(REPORT_DIR, { recursive: true });
    const name = `kolon-${column}-data-iddiasi.md`;
    writeFileSync(join(REPORT_DIR, name), markdown, "utf8");
    console.log(`\n📄 rapor: reports/cihaz-kimlik/${name}`);
  }
  return measured ? 0 : EXIT_UNMEASURED;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}

export { main };
