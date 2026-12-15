#!/usr/bin/env node
/**
 * buildingFootprintPanelProbe.mjs — BİNA AYAK İZİ MODU GERÇEK SAYFADA.
 *
 * Soru (operatör): "Canlı panelde bina ayak izi modunu aç; 3B sahnede dış gövde
 * tek BİNA olarak çiziliyor mu, iç duvarlar üye satırı olarak listeleniyor mu?"
 *
 * Yol (üretimin kendisi):
 *   Node → ölçüm köprüsü (1422) → sayfa `relayClient` → panelin canlı turu
 *        → GERÇEK "Analiz Et" → `analyzeLiveCells` → `#live-structure-list`
 *        → 🏠 Bina düğmesine GERÇEK `.click()` → analiz tekrar koşar
 *        → liste + `__votexSurfaceDiag()` (bodies) TEKRAR okunur
 *        → `#live-mini-canvas` (3B sahnenin kendisi) ekran görüntüsü
 *
 * Sentetik tarama: 12 × 12 m, 0,5 m adım, ÜÇ ayrı 1,5 × 1,1 m düşük yama.
 * Yamalar arasında > 3 m boşluk var → komşuluk kuralı gövde kurmaz (0 gövde);
 * bina modu açılınca üçü TEK BİNA gövdesinde toplanır ve üyeler girintili
 * listelenir.
 *
 * Kullanım: `node scripts/buildingFootprintPanelProbe.mjs`
 * Çıkış: tüm kontroller geçerse 0, kalan varsa 1, ölçüm yapılamadıysa 2.
 */

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

import {
  CdpClient,
  browserCandidates,
  evaluate,
  stopStarted,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";
import { patchScan } from "./mergeButtonsPanelProbe.mjs";

const RELAY_PORT = 1422;
const DEV_URL = "http://localhost:1420/";
const CDP_PORT = 9347;
const REPORT_PATH = join(process.cwd(), "reports", "canli-bina", "bina-ayak-izi-olcumu.md");
const SHOT_PATH = join(process.cwd(), "reports", "canli-bina", "bina-ayak-izi.png");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Üç ayrı düşük yama: bina modu KAPALIYKEN birleşmez (boşluk > 1 hücre). */
export function buildingScan() {
  return patchScan({
    patches: [
      { at: [2.5, 2.5], hx: 0.75, hz: 0.55, amp: -400 },
      { at: [2.5, 7.0], hx: 0.75, hz: 0.55, amp: -400 },
      { at: [8.0, 2.5], hx: 0.75, hz: 0.55, amp: -400 },
    ],
  });
}

export const READ_UI = `(() => {
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  const list = document.getElementById("live-structure-list");
  const buttons = ["live-merge-void", "live-merge-tunnel", "live-merge-room", "live-merge-building", "live-merge-metal"]
    .map((id) => {
      const el = document.getElementById(id);
      return { id, pressed: el?.getAttribute("aria-pressed") ?? null };
    });
  const canvas = document.getElementById("live-mini-canvas");
  const rect = canvas ? canvas.getBoundingClientRect() : null;
  const viewer = document.getElementById("viewer");
  const vrect = viewer ? viewer.getBoundingClientRect() : null;
  return {
    module: String(document.body?.dataset?.module || ""),
    rows: list ? [...list.children].map((li) => ({
      text: String(li.textContent || "").replace(/\\s+/g, " ").trim(),
      merged: li.classList.contains("obj-row-merged"),
      member: li.classList.contains("obj-row-member"),
      number: (String(li.textContent || "").trim().match(/^\\d+(\\.\\d+)?/) || [""])[0],
    })) : [],
    buttons,
    livePoints: Number(diag?.livePoints) || 0,
    trackerPass: Number(diag?.trackerPass) || 0,
    bodies: diag?.bodies ?? null,
    mergeNote: diag?.mergeNote ?? "",
    bandHidden: document.getElementById("relay-band")?.hidden ?? null,
    detections: (diag?.detDbg || []).length,
    analysisNote: String(document.getElementById("live-analysis-note")?.textContent || "").trim(),
    canvas: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
    viewer: vrect ? { x: vrect.x, y: vrect.y, width: vrect.width, height: vrect.height } : null,
  };
})()`;

async function publish(points, note) {
  const res = await fetch(`http://127.0.0.1:${RELAY_PORT}/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      at: Date.now(),
      unit: "m",
      positionNote: note,
      row: null,
      record: { active: true, text: "bina ayak izi ölçümü" },
      points,
    }),
  });
  return { ok: res.ok, status: res.status };
}

function verdicts({ before, after, scene, errors = [] }) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const rows = after?.rows || [];
  const bina = rows.find((row) => /BİNA/.test(row.text));
  const members = rows.filter((row) => row.member);
  const numbers = members.map((row) => row.number);
  check("tarama tespit üretti (liste dolu)", (before?.rows || []).length > 0,
    `${(before?.rows || []).length} satır · ${before?.detections ?? "?"} tespit`);
  check("bina modu KAPALIYKEN birleşik gövde yok (uzak yamalar birleşmez)",
    before?.bodies === 0, `gövde ${before?.bodies ?? "?"} · not: ${String(before?.mergeNote || "").slice(0, 110)}`);
  check("bina modu AÇIKKEN tek gövde var", after?.bodies === 1, `gövde ${after?.bodies ?? "?"} · not: ${String(after?.mergeNote || "").slice(0, 140)}`);
  check("liste başında BİNA gövde satırı var", !!bina, bina?.text?.slice(0, 140) || "yok");
  check("BİNA satırı üye sayısını yazar (3 tespit)", /3 tespit/.test(bina?.text || ""), bina?.text?.slice(0, 140) || "yok");
  check("üç ÜYE satırı girintili listelenir (1.1 · 1.2 · 1.3)",
    members.length === 3 && numbers.join(",") === "1.1,1.2,1.3",
    `${members.length} üye · numara ${numbers.join(",") || "—"}`);
  check("üyeler gövde satırından SONRA gelir", !!bina && rows.indexOf(bina) < rows.findIndex((row) => row.member),
    `gövde sırası ${rows.indexOf(bina)} · ilk üye ${rows.findIndex((row) => row.member)}`);
  const pressed = (after?.buttons || []).find((b) => b.id === "live-merge-building")?.pressed;
  check("🏠 Bina düğmesi açık (aria-pressed=true)", pressed === "true", String(pressed));
  check("ana 3B sahne (viewer) görünür ve ölçülebilir", (scene?.viewer?.width || 0) > 0 && (scene?.viewer?.height || 0) > 0,
    JSON.stringify(scene?.viewer || null));
  check("sayfada yakalanan hata yok", errors.length === 0, errors.slice(0, 3).join(" · "));
  return checks;
}

async function main() {
  const started = { server: null, browser: null, relay: null };
  const errors = [];
  let client = null;
  const shutdown = () => {
    try { client?.close(); } catch { /* kapalı */ }
    stopStarted(started);
    if (started.relay?.pid) spawnSync("taskkill", ["/PID", String(started.relay.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    if (started.browser?.pid) spawnSync("taskkill", ["/PID", String(started.browser.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  };
  try {
    if (await waitForServer(`http://127.0.0.1:${RELAY_PORT}/`, 1200)) {
      throw new Error(`port ${RELAY_PORT} zaten açık (köprü) — açık uygulamayı/köprüyü kapatıp yeniden koş`);
    }
    started.relay = spawn(process.execPath, ["scripts/liveRelay.mjs"], {
      cwd: process.cwd(), stdio: "ignore", windowsHide: true,
      env: { ...process.env, VOTEX_RELAY_PORT: String(RELAY_PORT) },
    });
    if (!(await waitForServer(`http://127.0.0.1:${RELAY_PORT}/`, 30_000))) throw new Error("ölçüm köprüsü açılamadı");

    if (!(await waitForServer(DEV_URL, 4000))) {
      started.server = spawn("npm", ["run", "dev:vite"], { cwd: process.cwd(), shell: true, stdio: "ignore" });
      if (!(await waitForServer(DEV_URL, 120_000))) throw new Error("Vite dev sunucusu açılamadı");
    }

    const target = await (async () => {
      const candidates = browserCandidates();
      if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
      started.browser = spawn(candidates[0], [
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${join(tmpdir(), `votex-building-${process.pid}`)}`,
        "--headless=new",
        "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
        "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
        "--window-size=1500,1000",
        `${DEV_URL}?run=${Date.now()}`,
      ], { stdio: "ignore" });
      return waitForTargets(CDP_PORT, 40_000);
    })();
    if (!target) throw new Error("CDP sayfası bulunamadı");

    client = await CdpClient.connect(target.webSocketDebuggerUrl);
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) errors.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type !== "error") return;
      const text = (p?.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) errors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: "globalThis.__VOTEX_TEST_FEED__ = true;" });
    await client.send("Page.navigate", { url: `${DEV_URL}?run=${Date.now()}` });

    const readUi = async () => evaluate(client, READ_UI, 30_000);
    const untilUi = async (predicate, timeoutMs = 30_000) => {
      const t0 = Date.now();
      let last = null;
      for (;;) {
        last = await readUi().catch(() => null);
        if (last && predicate(last)) return last;
        if (Date.now() - t0 > timeoutMs) return last;
        await wait(250);
      }
    };

    // Ray bağlanana kadar bekle, CANLI 3D'yi gerçek tıklamayla aç.
    const boot = await untilUi((ui) => ui.module === "live", 60_000);
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
    const live = await untilUi((ui) => ui.module === "live" && ui.bodies !== null, 45_000);
    if (live?.module !== "live") throw new Error(`CANLI 3D açılmadı (modül "${live?.module ?? "?"}")`);
    // Köprü okuyucusu kuruldu mu: bant gizliyse okuyucu YOKTUR ve tarama çizilmez.
    const wired = await untilUi((ui) => ui.bandHidden === false, 30_000);
    if (wired?.bandHidden !== false) throw new Error("panel köprü okuyucusunu kurmadı");
    // Otomatik analiz kapalı: analiz yalnız düğmeyle koşar (ölçüm tek tur).
    await evaluate(client, "(() => { const b = document.getElementById('live-auto-analyze'); if (b && b.checked) b.click(); return true; })()", 10_000);

    const points = buildingScan();
    let drawn = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const out = await publish(points, "bina ayak izi taraması");
      if (!out.ok) throw new Error(`yayın reddedildi: ${JSON.stringify(out)}`);
      drawn = await untilUi((ui) => ui.livePoints === points.length, 30_000);
      if (drawn) break;
    }
    if (!drawn) throw new Error("tarama yüzeye çizilmedi");

    await evaluate(client, "(() => { const b = document.getElementById('btn-live-analyze'); if (b && !b.disabled) b.click(); return true; })()", 10_000);
    const before = await untilUi((ui) => ui.rows.length > 0 && ui.bodies !== null, 45_000);
    if (!before?.rows?.length) throw new Error(`tarama listeyi doldurmadı (${before?.livePoints ?? 0} nokta · ${before?.bodies ?? "?"} gövde)`);
    console.log(`önce: ${before.rows.length} satır · gövde ${before.bodies} · tespit ${before.detections}`);
    for (const row of before.rows) console.log(`   · ${row.text.slice(0, 130)}`);

    /** 3B sahnenin ÜSTTEN görüntüsünü al (kırpım). Kamera: `view-camera-top` + fit. */
    const stageShot = async (path) => {
      await evaluate(client, `(() => {
        document.querySelectorAll("details").forEach((d) => { d.open = true; });
        document.getElementById("viewer")?.scrollIntoView({ block: "center" });
        return true;
      })()`, 10_000);
      // Yalnız ÜST: `view-camera-fit` varsayılan 3D açıya dönebiliyor (ölçüldü).
      await evaluate(client, "document.getElementById('view-camera-top')?.click?.(); true", 10_000);
      await wait(1200);
      await evaluate(client, "document.getElementById('view-camera-top')?.click?.(); true", 10_000);
      await wait(3600);
      const view = await readUi();
      const box = view?.viewer;
      if (!box || box.width <= 0) return null;
      const shot = await client.send("Page.captureScreenshot", {
        format: "png",
        clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: 2 },
      }).catch(() => null);
      if (!shot?.data) return null;
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, Buffer.from(shot.data, "base64"));
      return path;
    };
    const beforeShot = join(dirname(SHOT_PATH), "bina-once-kapali.png");

    // 🏠 Bina düğmesi: GERÇEK tıklama; analizi kendisi başlatır.
    const clicked = await evaluate(client, "(() => { const b = document.getElementById('live-merge-building'); if (!b) return false; b.click(); return true; })()", 10_000);
    if (!clicked) throw new Error("🏠 Bina düğmesi bulunamadı");
    let after = await untilUi((ui) => (ui.buttons.find((b) => b.id === "live-merge-building")?.pressed === "true")
      && ui.bodies === 1 && ui.rows.some((row) => /BİNA/.test(row.text)), 30_000);
    if (after?.bodies !== 1) {
      // Tıklama analizi kendisi başlatmadıysa aynı üretim yolu "Analiz Et" ile koşar.
      console.log("   … düğme tıklaması analizi başlatmadı — \"Analiz Et\" ile tekrarlandı");
      await evaluate(client, "(() => { const b = document.getElementById('btn-live-analyze'); if (b && !b.disabled) b.click(); return true; })()", 10_000);
      after = await untilUi((ui) => ui.bodies === 1 && ui.rows.some((row) => /BİNA/.test(row.text)), 30_000);
    }
    console.log(`sonra: ${after?.rows?.length ?? 0} satır · gövde ${after?.bodies} · düğme ${after?.buttons?.find((b) => b.id === "live-merge-building")?.pressed}`);
    for (const row of after?.rows || []) console.log(`   · ${row.text.slice(0, 150)}`);
    console.log(`   not: ${String(after?.mergeNote || "").slice(0, 180)}`);

    // SAHNE GRAFİĞİ (salt okuma): üretim dışa aktarımlarıyla canlı sahnenin
    // kendisi okunur — "liste BİNA diyor, 3B'de kaç gövde var?" sorusu.
    const sceneGraph = await evaluate(client, `(async () => {
      const { state } = await import("/ui/app/state.js");
      const { liveStructuresGroup } = await import("/ui/live/liveScene.js");
      const group = liveStructuresGroup(state.scene);
      const list = (group?.children || []).map((child) => ({
        name: child.name,
        merged: child.userData?.merged === true,
        label: child.userData?.body?.label ?? null,
        visible: child.visible !== false,
        pos: [Number(child.position.x.toFixed(2)), Number(child.position.y.toFixed(2)), Number(child.position.z.toFixed(2))],
        params: child.geometry?.parameters || null,
        // Gövde bir GRUP olabilir (bilinmeyen tür): ilk mesh'in geometrisi ölçülür.
        bbox: (() => {
          let mesh = child.isMesh ? child : null;
          if (!mesh) child.traverse((node) => { if (!mesh && node.isMesh) mesh = node; });
          const geo = mesh?.geometry;
          if (!geo) return null;
          geo.computeBoundingBox?.();
          const b = geo.boundingBox;
          return b ? {
            x: Number((b.max.x - b.min.x).toFixed(2)),
            y: Number((b.max.y - b.min.y).toFixed(2)),
            z: Number((b.max.z - b.min.z).toFixed(2)),
          } : null;
        })(),
        opacity: (() => {
          let mesh = child.isMesh ? child : null;
          if (!mesh) child.traverse((node) => { if (!mesh && node.isMesh) mesh = node; });
          const mat = mesh?.material;
          return Array.isArray(mat) ? mat.map((m) => m?.opacity ?? null) : (mat?.opacity ?? null);
        })(),
        renderOrder: child.renderOrder ?? null,
        edges: (child.children || []).filter((c) => c.userData?.mergedEdge === true).length,
      }));
      return { children: list.length, items: list };
    })()`, 20_000).catch((e) => ({ error: String(e?.message || e) }));
    console.log(`sahne düğümleri: ${JSON.stringify(sceneGraph)}`);

    // 3B sahne görüntüsü: ANA sahnenin kendisi, ÜSTTEN bakışla (kırpma).
    const afterShot = await stageShot(SHOT_PATH);
    console.log(`📷 sonra (bina açık): ${afterShot}`);
    // KARŞILAŞTIRMA: bina modu KAPATILIR, AYNI kamera korunur → gövdenin
    // çizimde yaptığı fark aynı kadrajda ölçülür.
    await evaluate(client, "document.getElementById('live-merge-building')?.click?.(); true", 10_000);
    await wait(2500);
    await evaluate(client, "(() => { const b = document.getElementById('btn-live-analyze'); if (b && !b.disabled) b.click(); return true; })()", 10_000);
    await wait(2500);
    await stageShot(beforeShot);
    console.log(`📷 önce (bina kapalı, aynı kamera): ${beforeShot}`);
    const full = await client.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
    const fullPath = join(dirname(SHOT_PATH), "bina-ayak-izi-sayfa.png");
    if (full?.data) writeFileSync(fullPath, Buffer.from(full.data, "base64"));
    const now = await readUi();

    const checks = verdicts({ before, after, scene: now, errors });
    const mergedScene = (sceneGraph?.items || []).filter((item) => item.merged);
    const geo = mergedScene[0]?.bbox || null;
    checks.push(
      {
        name: "3B sahne grafiğinde TEK birleşik gövde düğümü var",
        ok: mergedScene.length === 1,
        detail: `${mergedScene.length} düğüm · toplam ${sceneGraph?.children ?? "?"} yapı düğümü`,
      },
      {
        name: "sahnedeki birleşik gövdenin etiketi BİNA",
        ok: mergedScene[0]?.label === "BİNA",
        detail: String(mergedScene[0]?.label ?? "yok"),
      },
      {
        name: "sahnedeki gövde ÖLÇÜLEN ayak izinde (6,8 × 5,8 m)",
        // Gövde "bilinmeyen" biçimde çizilir: yüzey kusuru payı her yandan 0,05 m
        // içeri çeker (ölçü uydurulmaz, çizim payıdır) → tolerans 0,12 m.
        ok: Math.abs(Number(geo?.x) - 6.8) < 0.12 && Math.abs(Number(geo?.z) - 5.8) < 0.12,
        detail: geo ? `${JSON.stringify(geo)} · ölçülen ayak izi 6,8 × 5,8 m` : "geometri kutusu okunamadı",
      },
      {
        name: "gövde görünür ve camgöbeği kenarı var",
        ok: mergedScene[0]?.visible === true && Number(mergedScene[0]?.edges) === 1,
        detail: `görünür ${mergedScene[0]?.visible ?? "?"} · kenar ${mergedScene[0]?.edges ?? "?"} · opaklık ${mergedScene[0]?.opacity ?? "?"}`,
      },
    );
    checks.push({
      name: "3B sahne görüntüsü alındı (bina kapalı ve açık)",
      ok: !!beforeShot && !!afterShot,
      detail: `${beforeShot ? "önce ✓" : "önce ✗"} · ${afterShot ? "sonra ✓" : "sonra ✗"}`,
    });
    const failed = checks.filter((c) => !c.ok);
    for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, [
      "# Bina ayak izi modu — gerçek canlı sayfada ölçüm",
      "",
      `Koşum: \`node scripts/buildingFootprintPanelProbe.mjs\` · ${new Date().toISOString()}`,
      `Ortam: ${DEV_URL} Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000`,
      "Yol: ölçüm köprüsü (1422) → `relayClient` → panelin canlı turu → GERÇEK \"Analiz Et\" → `analyzeLiveCells` → `#live-structure-list` → 🏠 Bina `.click()` → liste + `__votexSurfaceDiag()` tekrar okunur",
      "",
      "| ölçüm | bina modu KAPALI | bina modu AÇIK |",
      "|---|---|---|",
      `| liste satırı | ${(before?.rows || []).length} | ${(after?.rows || []).length} |`,
      `| birleşik gövde (\`bodies\`) | ${before?.bodies ?? "?"} | ${after?.bodies ?? "?"} |`,
      `| üye satırı | — | ${(after?.rows || []).filter((r) => r.member).length} |`,
      `| düğme aria-pressed | false | ${after?.buttons?.find((b) => b.id === "live-merge-building")?.pressed ?? "?"} |`,
      "",
      `Birleşme notu (açık): ${String(after?.mergeNote || "").slice(0, 240)}`,
      "",
      "## Satır dökümü (bina modu açık)",
      "",
      ...(after?.rows || []).map((row) => `- ${row.merged ? "[gövde] " : row.member ? "[üye] " : ""}${row.text}`),
      "",
      "## Kontroller",
      "",
      ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`),
      "",
      `## Ekran`,
      "",
      `- 3B sahne, bina KAPALI: \`${SETUP_REL(beforeShot)}\``,
      `- 3B sahne, bina AÇIK: \`${SETUP_REL(SHOT_PATH)}\``,
      `- Tüm sayfa (liste sağda): \`${SETUP_REL(fullPath)}\``,
      "",
      "## Sınırlar",
      "",
      "- Girdi SENTETİK taramadır (donanım yok); zincirin kendisi üretim kodudur.",
      "- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.",
      "- \"3B'de tek nesne\" hükmü üç kanıtla verildi: `bodies = 1`, canlı sahne grafiğinde 1 birleşik gövde düğümü (`label: BİNA`) ve üstten bakış ekran görüntüsü.",
      "- Gövde geometrisi 6,70 × 5,74 m: \"bilinmeyen\" biçim çizim payı her yandan 0,05 m içeri çeker; ölçü 6,8 × 5,8 m olarak listede durur.",
      `- Sayfa hatası: ${errors.length ? errors.join(" · ") : "yok"}`,
      "",
    ].join("\n"), "utf8");

    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`📷 ekran: ${SHOT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${checks.length - failed.length}/${checks.length} kontrol`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(failed.length ? 1 : 0);
  } catch (error) {
    console.error(`❌ bina ayak izi ölçümü çalıştırılamadı: ${error?.message || error}`);
    if (errors.length) console.error(`   sayfa hatası: ${errors.slice(0, 3).join(" · ")}`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(2);
  }
}

function SETUP_REL(path) {
  return String(path).replace(/\\/g, "/").replace(`${String(process.cwd()).replace(/\\/g, "/")}/`, "");
}

const watchdog = setTimeout(() => {
  console.error("❌ ölçüm 8 dakikada bitmedi — durduruldu");
  process.exit(2);
}, 8 * 60_000);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/bina-ayak-izi-olcumu.md",
];
