/**
 * dtaRead.test.js — sayısal okuma raporunun hata dili kilitli.
 *
 * Sondalar Python'da yaşıyor (`scripts/dtaNumericReadingProbe.py`); test onları
 * venv Python'u ile çalıştırıp 404/503/429 çevirisini ve raporun **Neden**
 * satırlarını doğrular. Python yoksa (venv kurulmamış) test atlanır — mantık
 * JS'e KOPYALANMAZ, tek kaynak Python'da kalır.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PYTHON = path.join(
  ROOT,
  "Derin_Tarama_Asistan",
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);

const PY_CODE = [
  "import json, sys",
  'sys.path.insert(0, "scripts")',
  "import dtaNumericReadingProbe as probe",
  "",
  'values = {"median": 231.1, "anomaly": 114, "zScore": 36.35, "tier": "confirmed", "tierWord": "güçlü", "noiseFloor": None}',
  "errors = [",
  '    "ClientError: 404 NOT_FOUND. This model is no longer available to new users.",',
  '    "ServerError: 503 UNAVAILABLE. This model is currently experiencing high demand.",',
  '    "ClientError: 429 RESOURCE_EXHAUSTED.",',
  "]",
  'attempts = [{"tur": i, "sure_s": 1.0, "yanit": "", "hata": e, "kontroller": [], "noktali": []} for i, e in enumerate(errors, start=1)]',
  'report = probe.markdown({"record": "ornek.bin", "positionSource": "step-grid", "text": "virgüllü özet",',
  '                         "values": values, "attempts": attempts, "at": "2026-11-13 12:00", "prompt_chars": 100})',
  'print(json.dumps({"model": probe.MODEL, "hints": [probe.explain_error(e) for e in errors],',
  '                  "empty": probe.explain_error(""), "unknown": probe.explain_error("ConnectionError: reset"),',
  '                  "report": report}))',
].join("\n");

let probe = null;

// Sonda COLLECT'te koşar (dosya yüklenirken), hook'ta DEĞİL: alt süreç 20 yakıcı
// yükünde 1 s'lik hook sınırını aşıyordu (`Hook timed out in 1000ms` — rapor §18).
// Python yoksa hiç koşmaz; suite zaten atlanır (skipIf aynı koşulu okur).
if (fs.existsSync(PYTHON)) {
  const run = spawnSync(PYTHON, ["-c", PY_CODE], { cwd: ROOT, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`sonda çalışmadı: ${run.stderr || run.stdout}`);
  probe = JSON.parse(run.stdout);
}

describe.skipIf(!fs.existsSync(PYTHON))("dta sayısal okuma · hata çevirisi", () => {

  it("404: model emekli der ve güncellenecek sabiti gösterir", () => {
    expect(probe.hints[0]).toContain("model emekli/erişilemez (404)");
    expect(probe.hints[0]).toContain(probe.model);
  });

  it("503 yoğunluk, 429 kota — ayrı cümleler", () => {
    expect(probe.hints[1]).toContain("model şu an yoğun (503)");
    expect(probe.hints[2]).toContain("kota sınırı (429)");
  });

  it("boş hata boş metin, tanınmayan hata genel cümle", () => {
    expect(probe.empty).toBe("");
    expect(probe.unknown).toBe("ağ/oturum hatası");
  });

  it("rapor her hata için Neden satırı ve 'Ölçüm alınamadı' yazar", () => {
    expect(probe.report).toContain("**Neden:** model emekli/erişilemez (404)");
    expect(probe.report).toContain("**Neden:** model şu an yoğun (503)");
    expect(probe.report).toContain("**Neden:** kota sınırı (429)");
    expect(probe.report).toContain("**Ölçüm alınamadı.**");
    expect(probe.report).not.toContain("✅");
  });
});
