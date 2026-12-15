#!/usr/bin/env node
/**
 * moduleStateAudit.mjs — MODÜL DURUMU SIZINTI KAPISI (statik).
 *
 * Soru: "3B sahnenin HUD modül durumuna yazan her panel, sekmeden çıkışta o
 * durumu temizliyor mu ve temizliği RAY çağırıyor mu?"
 *
 * Kural tek sözleşmedir: bir panel `setStage*` ile HUD/çekim saati durumuna
 * YAZIYORSA
 *   1) dosyada dışa açılmış bir temizlik fonksiyonu olmalı ve bu fonksiyon
 *      yazdığı HER ailenin sıfırlama çağrısını içermeli,
 *   2) `ui/modules/rail.js` o fonksiyonu ÇAĞIRMALI (sekme çıkışı).
 *
 * Aileler (yazıcı → sıfırlama) TEK yerde:
 *   setStageFootTargets   → setStageFootTargets(null)
 *   setStageTargetLock    → setStageTargetLock(null)
 *   setStageClockRecording/Progress → resetStageClock()
 *
 * `setStageHudVisible`/`setStageDepthFocus` bu kapının DIŞINDADIR: onların
 * yaşam döngüsü `ui/ui/stageDepthFocus` kapısında ve sekme geçişinde ray
 * tarafından koşulsuz kapatılır (`ui/modules/railStageHud.test.js` kilitler).
 *
 * İkinci kural: `ui/ui/stageClock.js` modül durumu (`let`) eklendiğinde
 * `resetStageClock()` onu da sıfırlamalı — yeni bir alan sessizce sızmasın.
 *
 * Çıktı: bulgular listesi + insan okur tablo. Bulgu varsa çıkış kodu 1.
 * Bu betik karar VERMEZ, kaynak metnini denetler; davranış kanıtı
 * `ui/app/__tests__/railModuleStateMatrix.test.js` ve panel testlerindedir.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { MODULE_REGISTRY } from "../ui/app/appMode.js";

/** Yazıcı → zorunlu sıfırlama. Yeni bir aile eklerken buraya yazın. */
export const STATE_FAMILIES = Object.freeze([
  Object.freeze({
    key: "footTargets",
    label: "alt künye hedefleri",
    writers: Object.freeze(["setStageFootTargets"]),
    reset: "setStageFootTargets(null)",
  }),
  Object.freeze({
    key: "targetLock",
    label: "kilit rozeti",
    writers: Object.freeze(["setStageTargetLock"]),
    reset: "setStageTargetLock(null)",
  }),
  Object.freeze({
    key: "stageClock",
    label: "çekim saati",
    writers: Object.freeze(["setStageClockRecording", "setStageClockProgress"]),
    reset: "resetStageClock()",
  }),
]);

/** Yazıcıları TANIMLAYAN dosyalar taranmaz (onlar durumun sahibi). */
export const DEFINITION_FILES = Object.freeze([
  "ui/ui/stageHud.js",
  "ui/ui/stageClock.js",
]);

/** Test/yardımcı dosyalar taranmaz: panel değildirler. */
export function isPanelSource(relPath) {
  const p = relPath.split(sep).join("/");
  if (!p.startsWith("ui/") || !p.endsWith(".js")) return false;
  if (p.includes("/__tests__/")) return false;
  if (p.endsWith(".test.js")) return false;
  if (p.includes("/helpers/")) return false;
  return !DEFINITION_FILES.includes(p);
}

/** Satır/satır sonu yorumlarını at (dizge içindeki `//` korunur). */
export function stripComments(source) {
  let out = "";
  let quote = null;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Bir yazıcının dosyadaki SIFIRLAMA DIŞI çağrılarını sayar. */
export function writeCallsOf(source, writer) {
  const stripped = stripComments(source);
  const re = new RegExp(`\\b${writer}\\s*\\(`, "g");
  let writes = 0;
  let resets = 0;
  for (const match of stripped.matchAll(re)) {
    const after = stripped.slice(match.index + match[0].length);
    if (/^\s*null\s*\)/.test(after)) resets += 1;
    else writes += 1;
  }
  return { writes, resets };
}

/**
 * `export function name(...) { ... }` gövdelerini çıkarır.
 * Desteklenen biçim: adlandırılmış fonksiyon bildirimi (paneller bunu kullanır).
 */
export function exportedFunctions(source) {
  const stripped = stripComments(source);
  const out = [];
  const re = /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  for (const match of stripped.matchAll(re)) {
    const name = match[1];
    const openParen = match.index + match[0].length - 1;
    let i = openParen;
    let depth = 0;
    for (; i < stripped.length; i += 1) {
      if (stripped[i] === "(") depth += 1;
      else if (stripped[i] === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const bodyStart = stripped.indexOf("{", i);
    if (bodyStart < 0) continue;
    let braces = 0;
    let bodyEnd = -1;
    for (let j = bodyStart; j < stripped.length; j += 1) {
      if (stripped[j] === "{") braces += 1;
      else if (stripped[j] === "}") {
        braces -= 1;
        if (braces === 0) {
          bodyEnd = j;
          break;
        }
      }
    }
    if (bodyEnd < 0) continue;
    out.push({ name, body: stripped.slice(bodyStart + 1, bodyEnd) });
  }
  return out;
}

/** Kaynakta bir fonksiyonun ÇAĞRILDIĞI satırları bulur (tanımı değil). */
export function callLines(source, name) {
  const stripped = stripComments(source);
  const re = new RegExp(`\\b${name}\\s*\\(`, "g");
  const lines = [];
  for (const match of stripped.matchAll(re)) {
    const line = stripped.slice(0, match.index).split("\n").length;
    lines.push(line);
  }
  return lines;
}

/**
 * Ray'ın SEKME ÇIKIŞ blokları: `prev === "<modül>"` koşulunun gövdesi.
 * Çağıran yalnız "bir yerde" değil, O SEKMENİN çıkışında aranır — aynı
 * temizliğin başka sekmede çağrılması eksik bağı GİZLEMEZ.
 */
export function exitBlocksOf(source, moduleName) {
  const stripped = stripComments(source);
  const blocks = [];
  const re = new RegExp(`prev\\s*===\\s*"${moduleName}"`, "g");
  for (const match of stripped.matchAll(re)) {
    const open = stripped.indexOf("{", match.index);
    if (open < 0) continue;
    let depth = 0;
    for (let i = open; i < stripped.length; i += 1) {
      if (stripped[i] === "{") depth += 1;
      else if (stripped[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          blocks.push(stripped.slice(open, i + 1));
          break;
        }
      }
    }
  }
  return blocks;
}

/** Dosya → modül adı: modül kaydının `entry` alanı TEK kaynaktır. */
export function moduleForFile(relPath) {
  const p = relPath.split(sep).join("/");
  for (const [name, info] of Object.entries(MODULE_REGISTRY)) {
    if (info?.entry === p) return name;
  }
  return null;
}

/**
 * TEK dosyanın sözleşmesini denetler.
 * @param {{path:string, source:string, railSource:string}} input
 * @returns {Array<{file:string, code:string, detail:string}>}
 */
export function auditPanelSource({ path, source, railSource, module: moduleName = null }) {
  const findings = [];
  const required = [];
  for (const family of STATE_FAMILIES) {
    const writes = family.writers.reduce(
      (sum, writer) => sum + writeCallsOf(source, writer).writes,
      0,
    );
    if (writes > 0) required.push(family);
  }
  if (required.length === 0) return findings;

  const exports = exportedFunctions(source);
  // Tam temizlik: yazılan HER ailenin sıfırlamasını içeren export.
  const fullCleanups = exports.filter((fn) => required.every((family) => fn.body.includes(family.reset)));
  const moduleOfFile = moduleName ?? moduleForFile(path);
  const exitBlocks = moduleOfFile ? exitBlocksOf(railSource, moduleOfFile) : [];
  const exitSource = exitBlocks.join("\n");
  const calledInExit = exports.filter((fn) => new RegExp(`\\b${fn.name}\\s*\\(`).test(exitSource));

  if (fullCleanups.length === 0) {
    const missing = required.map((family) => family.reset).join(" · ");
    findings.push({
      file: path,
      code: "missing-cleanup",
      detail: `yazan panelin dışa açılmış temizlik fonksiyonu yok (${missing})`,
    });
    return findings;
  }
  // RAY'İN ÇAĞIRDIĞI fonksiyon denetlenir: aynı dosyada başka bir export'un
  // sıfırlamaları taşıması, sekme çıkışındaki eksik temizliği gizlemez.
  if (calledInExit.length > 0) {
    const complete = calledInExit.filter((fn) => fullCleanups.includes(fn));
    if (complete.length === 0) {
      const missing = required
        .filter((family) => !calledInExit.some((fn) => fn.body.includes(family.reset)))
        .map((family) => family.reset)
        .join(" · ");
      findings.push({
        file: path,
        code: "missing-cleanup",
        detail: `rail'ın "${moduleOfFile ?? "?"}" çıkışında çağırdığı ${calledInExit.map((fn) => fn.name).join(", ")} sıfırlamayı içermiyor (${missing})`,
      });
    }
    return findings;
  }
  findings.push({
    file: path,
    code: "missing-caller",
    detail: moduleOfFile
      ? `temizlik export'u (${fullCleanups.map((fn) => fn.name).join(", ")}) rail.js'te "${moduleOfFile}" sekme çıkışında çağrılmıyor — modül durumu kalır`
      : `temizlik export'u (${fullCleanups.map((fn) => fn.name).join(", ")}) için modül kaydı/çıkış bloğu bulunamadı`,
  });
  return findings;
}

/**
 * stageClock modül durumu: dosya düzeyindeki her `let` `resetStageClock()`
 * gövdesinde sıfırlanmalı. Yeni alan sessizce sızmasın.
 */
/**
 * Dosya düzeyindeki (`{` derinliği 0) `let` alanlarını bulur.
 * Fonksiyon içindeki yerel `let`ler modül durumu DEĞİLDİR; sayılmaz.
 */
export function moduleLevelFields(source) {
  const stripped = stripComments(source);
  const fields = [];
  let depth = 0;
  let quote = null;
  for (const line of stripped.split("\n")) {
    if (depth === 0) {
      const match = line.match(/^\s*let\s+([A-Za-z_$][\w$]*)/);
      if (match) fields.push(match[1]);
    }
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quote) {
        if (ch === "\\") i += 1;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "{") depth += 1;
      else if (ch === "}") depth = Math.max(0, depth - 1);
    }
    // Tek satırda açılıp kapanmayan dizge sonraki satıra taşar; modül
    // alanı taraması için bu nadir durumda taraf tutmuyoruz (kapanana kadar
    // derinlik değişmez).
    if (quote && line.endsWith("\\")) quote = null;
  }
  return fields;
}

export function auditStageClockState(source) {
  const findings = [];
  const stripped = stripComments(source);
  const fields = moduleLevelFields(stripped);
  const reset = exportedFunctions(stripped).find((fn) => fn.name === "resetStageClock");
  if (!reset) {
    return [{
      file: "ui/ui/stageClock.js",
      code: "missing-reset",
      detail: "resetStageClock() dışa açılmamış",
    }];
  }
  for (const field of fields) {
    const assigned = new RegExp(`\\b${field}\\s*=`).test(reset.body);
    if (!assigned) {
      findings.push({
        file: "ui/ui/stageClock.js",
        code: "unreset-field",
        detail: `modül alanı "${field}" resetStageClock() içinde sıfırlanmıyor`,
      });
    }
  }
  return findings;
}

/** Depoyu tarar: tüm panel dosyaları + rail + stageClock. */
export function auditRepo(root, { read = readFileSync, list = readdirSync } = {}) {
  const files = [];
  const walk = (dir) => {
    for (const entry of list(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        walk(full);
        continue;
      }
      const rel = relative(root, full).split(sep).join("/");
      if (isPanelSource(rel)) files.push(rel);
    }
  };
  walk(join(root, "ui"));
  const railPath = "ui/modules/rail.js";
  const railSource = read(join(root, railPath), "utf-8");
  const findings = [];
  const writers = [];
  let scanned = 0;
  for (const rel of files) {
    const source = read(join(root, rel), "utf-8");
    scanned += 1;
    const writes = STATE_FAMILIES.filter((family) => family.writers
      .some((writer) => writeCallsOf(source, writer).writes > 0));
    if (writes.length) writers.push({ file: rel, families: writes.map((family) => family.key) });
    findings.push(...auditPanelSource({
      path: rel,
      source,
      railSource,
      module: moduleForFile(rel),
    }));
  }
  findings.push(...auditStageClockState(read(join(root, "ui/ui/stageClock.js"), "utf-8")));
  return { scanned, writers, findings };
}

/** Bulguları insan okur metne çevirir (CLI çıktısı). */
export function formatAuditReport({ scanned, writers, findings }) {
  const lines = [
    `modül durumu kapısı — ${scanned} panel dosyası tarandı · ${writers.length} yazan panel · ${findings.length} bulgu`,
  ];
  for (const writer of writers) {
    lines.push(`  yazan: ${writer.file} (${writer.families.join(", ")})`);
  }
  for (const finding of findings) {
    lines.push(`  BULGU [${finding.code}] ${finding.file}: ${finding.detail}`);
  }
  return lines.join("\n");
}

const isMain = process.argv[1]
  && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const root = process.argv[2] ? process.argv[2] : process.cwd();
  const report = auditRepo(root);
  console.log(formatAuditReport(report));
  process.exit(report.findings.length === 0 ? 0 : 1);
}
