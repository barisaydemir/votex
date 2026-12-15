/**
 * liveGridResetReport.mjs — ARAYÜZ KANITININ rapor bölümleri (iki koşum).
 *
 * İki yazan var: ölçüm sondası (`liveGridResetProbe`) raporu baştan üretir,
 * e2e sondaları gerçek arayüz kanıtını yazar — biri tarayıcı (dev sunucu +
 * Chromium), biri PAKETLENMİŞ kabuk (WebView2 + Tauri köprüsü). Kanıtlar
 * işaretlerin arasında durur ki ölçüm koşumu onları SİLMESİN ("sonda elle
 * yazıyı siler" hatasının tekrarı olmasın).
 *
 * Üretim modülü DEĞİL (JSON importu yok): düz `node` ile e2e sonda koşabilsin.
 */
import fs from "node:fs";

export const INTERFACE_START = "<!-- arayuz:basla -->";
export const INTERFACE_END = "<!-- arayuz:bitir -->";
/** Paketlenmiş masaüstü kabuğu (WebView2) kanıtı — ikinci, AYRI bölüm. */
export const SHELL_START = "<!-- kabuk:basla -->";
export const SHELL_END = "<!-- kabuk:bitir -->";

const SECTION_PAIRS = [
  [INTERFACE_START, INTERFACE_END],
  [SHELL_START, SHELL_END],
];

/** İşaretler arasındaki bölüm (yoksa null). */
function sectionBetween(text, startMark, endMark) {
  const body = typeof text === "string" ? text : "";
  const start = body.indexOf(startMark);
  if (start < 0) return null;
  const end = body.indexOf(endMark, start + startMark.length);
  if (end < 0) return null;
  return body.slice(start, end + endMark.length);
}

/** Tarayıcı kanıtı (yoksa null). */
export function extractInterfaceSection(text) {
  return sectionBetween(text, INTERFACE_START, INTERFACE_END);
}

/** Paketlenmiş kabuk kanıtı (yoksa null). */
export function extractShellSection(text) {
  return sectionBetween(text, SHELL_START, SHELL_END);
}

/**
 * Üretilen satırlara İKİ kanıt bölümünü de geri koy (`## Sınırlar`ın ÖNÜNE),
 * tarayıcı → kabuk sırasıyla. Metinde olmayan bölüm uydurulmaz.
 */
export function mergeInterfaceSection(lines, existingText) {
  const list = Array.isArray(lines) ? [...lines] : [];
  const sections = SECTION_PAIRS
    .map(([start, end]) => sectionBetween(existingText, start, end))
    .filter(Boolean);
  if (!sections.length) return list;
  const at = list.findIndex((line) => String(line).startsWith("## Sınırlar"));
  const block = sections.flatMap((section) => [section, ""]);
  if (at < 0) return [...list, "", ...block.slice(0, -1)];
  return [...list.slice(0, at), ...block, ...list.slice(at)];
}

/** Bölümü rapora yaz: varsa eskisini DEĞİŞTİRİR, yoksa `## Sınırlar`ın önüne ekler. */
function writeSection(reportPath, startMark, endMark, section) {
  const text = typeof section === "string" ? section : "";
  const previous = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8") : "";
  const old = sectionBetween(previous, startMark, endMark);
  let body;
  if (old) {
    body = previous.replace(old, text);
  } else {
    const at = previous.indexOf("## Sınırlar");
    body = at < 0
      ? `${previous}${previous ? "\n\n" : ""}${text}\n`
      : `${previous.slice(0, at)}${text}\n\n${previous.slice(at)}`;
  }
  fs.writeFileSync(reportPath, body.endsWith("\n") ? body : `${body}\n`, "utf8");
  return reportPath;
}

/** Tarayıcı kanıtını yaz (e2e sonda). */
export function writeInterfaceSection(reportPath, section) {
  return writeSection(reportPath, INTERFACE_START, INTERFACE_END, section);
}

/** Paketlenmiş kabuk kanıtını yaz (WebView2 sondası). */
export function writeShellSection(reportPath, section) {
  return writeSection(reportPath, SHELL_START, SHELL_END, section);
}
