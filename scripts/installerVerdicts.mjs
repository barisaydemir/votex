#!/usr/bin/env node
/**
 * installerVerdicts.mjs — ARŞİV DIŞINDA (sandbox) yapılan kurulum ölçümünün
 * hükmü ve saklanması.
 *
 * Neden ayrı modül: ölçüm yapan (`installerVerify.mjs`) ile hükmü okuyan
 * (`installerScan.mjs`) aynı kararı kullanmalı — ama `installerScan` → verify
 * importu döngü kurardı (verify → cleanup → scan). Karar ve depo burada durur,
 * iki taraf da yalnız burayı okur.
 *
 * KURAL: hüküm YALNIZ ölçülen olgulardan gelir (çıkış kodu, kurulan dosyalar,
 * kurulum günlüğü). Ölçüm yapılamadıysa (sandbox yok, dosya gelmedi, zaman
 * aşımı) `decideVerdict` ÇAĞRILMAZ — o paket "ölçülemedi" kalır; uydurma
 * "kuruldu" ya da "kurulamadı" yazılmaz.
 */

import { existsSync as fsExists, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expectedFiles, installLogProblems, logSucceeded } from "./installerSmoke.mjs";

/** Hüküm deposunun kökü (repo köküne göre). */
export const VERDICT_DIR = join("reports", "installer-verify");
/** Depo dosyası: tek kayıt, sürüm bazlı. */
export const VERDICT_FILE = "verdicts.json";
/** Ölçümün kaynağı — hüküm metninde görünür ("sandbox"). */
export const VERDICT_SOURCE = "sandbox";

/** "artemis@0.4.300" — ürün + sürüm tek anahtar. */
export function verdictKey(product, version) {
  return `${String(product ?? "").trim()}@${String(version ?? "").trim()}`;
}

/**
 * TEK karar noktası: ölçülen olgular → hüküm.
 * `ok` yalnız ŞU koşulların hepsi sağlandığında true olur:
 *   çıkış kodu 0 · günlükte ölümcül satır yok · günlükte başarı satırı var ·
 *   beklenen dosyaların hepsi kurulmuş.
 * Her düşen koşul `reasons` içinde ÖLÇÜLEN haliyle yazılır (yorum yok).
 */
export function decideVerdict({
  product,
  version,
  exitCode = null,
  logText = "",
  files = [],
  timedOut = false,
  error = "",
  durationMs = 0,
  measuredAt = "",
} = {}) {
  const reasons = [];
  if (error) reasons.push(`ölçüm hatası: ${error}`);
  if (timedOut) reasons.push("kurulum zaman aşımına uğradı");
  if (exitCode === null || exitCode === undefined) {
    reasons.push("kurulum çıkış kodu okunamadı");
  } else if (Number(exitCode) !== 0) {
    reasons.push(`kurulum hata kodu döndürdü: ${exitCode}`);
  }
  const fatal = installLogProblems(logText);
  if (fatal.length) reasons.push(`günlükte hata: ${fatal.join(" · ")}`);
  if (!logSucceeded(logText)) reasons.push("günlükte başarı satırı yok");
  const expected = expectedFiles(product);
  const present = new Set(Array.isArray(files) ? files : []);
  const missing = expected.filter((rel) => !present.has(rel));
  if (missing.length) reasons.push(`kurulmayan dosyalar: ${missing.join(", ")}`);

  return {
    product,
    version,
    source: VERDICT_SOURCE,
    ok: reasons.length === 0,
    reasons,
    exitCode: exitCode === undefined ? null : exitCode,
    files: [...present],
    durationMs: Number(durationMs) || 0,
    measuredAt,
  };
}

/** Depo nesnesi → Map (bozuk/eksik dosya sessizce BOŞ map olur, hüküm uydurulmaz). */
export function verdictsFromObject(raw) {
  const map = new Map();
  const entries = raw && typeof raw === "object" && Array.isArray(raw.verdicts) ? raw.verdicts : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const product = String(entry.product ?? "").trim();
    const version = String(entry.version ?? "").trim();
    if (!product || !version) continue;
    if (typeof entry.ok !== "boolean") continue;
    map.set(verdictKey(product, version), {
      product,
      version,
      ok: entry.ok,
      reasons: Array.isArray(entry.reasons) ? entry.reasons.map(String) : [],
      exitCode: entry.exitCode === undefined ? null : entry.exitCode,
      files: Array.isArray(entry.files) ? entry.files.map(String) : [],
      durationMs: Number(entry.durationMs) || 0,
      measuredAt: String(entry.measuredAt ?? ""),
      source: String(entry.source ?? VERDICT_SOURCE),
    });
  }
  return map;
}

/** Depodaki hükümler (yoksa boş Map). Bozuk JSON hüküm ÜRETMEZ. */
export function loadVerdicts({ dir = VERDICT_DIR, exists = fsExists, read = readFileSync } = {}) {
  const path = join(dir, VERDICT_FILE);
  if (!exists(path)) return new Map();
  try {
    return verdictsFromObject(JSON.parse(read(path, "utf-8")));
  } catch {
    return new Map();
  }
}

/** Depoyu yazar (sürüm sırasına göre sabit çıktı). */
export function saveVerdicts(verdicts, { dir = VERDICT_DIR, write = writeFileSync, mkdir = mkdirSync } = {}) {
  mkdir(dir, { recursive: true });
  const verdictsList = [...(verdicts instanceof Map ? verdicts.values() : [])].sort(
    (a, b) => String(a.product).localeCompare(String(b.product)) || String(a.version).localeCompare(String(b.version), "en", { numeric: true }),
  );
  const path = join(dir, VERDICT_FILE);
  write(
    path,
    `${JSON.stringify({ source: VERDICT_SOURCE, updatedAt: new Date().toISOString(), verdicts: verdictsList }, null, 2)}\n`,
    "utf-8",
  );
  return path;
}

/** Tek hükmü depoya ekle (yeni Map döner — yerinde değiştirmez). */
export function withVerdict(verdicts, verdict) {
  const next = new Map(verdicts instanceof Map ? verdicts : []);
  next.set(verdictKey(verdict.product, verdict.version), verdict);
  return next;
}

/** Sayaçlar: sandbox'ta ölçülenler. */
export function verdictSummary(verdicts) {
  const list = [...(verdicts instanceof Map ? verdicts.values() : [])];
  return {
    total: list.length,
    ok: list.filter((item) => item.ok).length,
    fail: list.filter((item) => !item.ok).length,
  };
}

/** Hükmü tarama satırına çevirir (tek biçim: `classifyPackage` bunu okur). */
export function measuredFromVerdict(verdict) {
  if (!verdict) return null;
  return {
    ok: verdict.ok,
    reason: (verdict.reasons ?? []).join(" · "),
    verdictText: verdict.ok
      ? "kuruldu (sandbox · ölçüldü)"
      : "KURULAMADI (sandbox · ölçüldü)",
    where: VERDICT_SOURCE,
    measuredAt: verdict.measuredAt ?? "",
  };
}
