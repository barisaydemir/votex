/* vpeHudProof.mjs — GERÇEK önyüzde VPE çipi + kilit lider çizgisi ekran kanıtı.
 *
 * `runStageTargetLockProbe` altyapısını (Vite + Chromium + CDP) kullanır; sayfa
 * betiği `vpeHudProofPage.js`. Ekran görüntüsü geniş viewport'ta (1920) alınır.
 *
 * Kullanım: node scripts/vpeHudProof.mjs
 * Ön koşul: Vite :1420, VPE motoru :18766, prob_probe :18767.
 */
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { parseProbeArgs, runStageTargetLockProbe } from "./stageTargetLockProbe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

const opts = parseProbeArgs([
  "--url=http://localhost:1420/",
  "--viewports=1920",
  "--screenshot=reports/vpe-http-durum/hud-vpe-bagli.png",
  "--no-server",
]);
opts.timeoutMs = 180_000;
opts.height = 1400;
const pageScript = readFileSync(join(HERE, "vpeHudProofPage.js"), "utf8");

const started = { server: null, browser: null };
let code = 1;
try {
  const { report } = await runStageTargetLockProbe(opts, { started, pageScript });
  console.log(JSON.stringify(report.info, null, 2));
  for (const c of report.checks || []) console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
  for (const e of report.errors || []) console.log(`✗ ${e}`);
  code = (report.checks || []).every((c) => c.ok) && !(report.errors || []).length ? 0 : 1;
} catch (error) {
  console.error(`❌ kanıt koşumu: ${error?.message || error}`);
} finally {
  if (started.browser?.pid) {
    spawnSync("taskkill", ["/pid", String(started.browser.pid), "/T", "/F"], { stdio: "ignore" });
  }
}
process.exit(code);
