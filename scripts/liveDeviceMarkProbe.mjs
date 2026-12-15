/* liveDeviceMarkProbe.mjs — CANLI 3B: CİHAZ TEK TEMSİL Mİ? (gerçek Vite sayfası
 * + GERÇEK RENDER KARESİ).
 *
 * Soru (operatör, 0.4.796): "2 ayrı cihaz gösterimi var, gerçek cihaz nerede ve
 * cihaz hep sol tarafta veriyor." 0.4.796'da sanal prob + radar diski ölçülen
 * son noktaya bağlandı; bu sonda onu GERÇEK ÇİZİLMİŞ KAREDEN doğrular:
 *
 *   Node → ayrı köprü (port 1499, `POST /publish`) → sayfa `relayClient`
 *        (fetch adresi sayfada 1499'a çevrilir — masaüstü uygulamasının 1422
 *        yayını ölçüme KARIŞMAZ) → canlı panel → `updateLiveScene` → three.js
 *        renderer → CDP `Page.captureScreenshot` (piksel kanıtı).
 *
 * FAZ A — son ölçüm noktası (0,5 · 0,5) m: cihaz ALANIN SOL/ALT köşesinde.
 * FAZ B — aynı tarama, son ölçüm noktası (9,5 · 4,5) m: cihaz SAĞ yarıda.
 * Nokta KÜMESİ aynı (yalnız sıra + bir iç nokta farkı) → çerçeve/ızgara
 * değişmiyor; hareket eden tek şey ÖLÇÜLEN SON NOKTA.
 *
 * Her fazda sahneden okunur: `liveLastPoint` · `liveVirtualProbe` ·
 * `liveRadarDisk` SAYISI, görünürlüğü, konumu, kökende kalan nesneler.
 * Kanıt: her faz için kadraj + cihaz yakın çekimi PNG (`reports/canli-sinyal/`).
 *
 * Kullanım: `node scripts/liveDeviceMarkProbe.mjs [--screenshot-dir=reports/canli-sinyal]`
 * Çıkış: tüm kontroller geçerse 0.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

import { decodePng, measureFrame, pixelVerdicts } from "./liveDeviceMarkPixels.mjs";
import {
  CdpClient,
  browserCandidates,
  cdpTargets,
  evaluate,
  formatReport,
  stopStarted,
  summarize,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ölçüm köprüsü ayrı portta: uygulamanın kendi 1422 yayını karışmaz. */
export const DEVICE_PROBE_RELAY_PORT = 1499;
/** Ölçümün çerçevesi (m) — iki fazda AYNI. */
export const DEVICE_PROBE_SPAN = Object.freeze({ spanX: 12, spanY: 6, step: 0.5 });
/** Faz sonu ölçüm noktaları (m). */
export const DEVICE_PHASE_LAST = Object.freeze({
  A: Object.freeze({ x: 0.5, y: 0.5 }),
  B: Object.freeze({ x: 9.5, y: 4.5 }),
});

/** 12×6 m tarama: taban 100 nT + gürültü + (6,3) tepesi. */
export function gridScanPoints({ spanX, spanY, step } = DEVICE_PROBE_SPAN) {
  const points = [];
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
  };
  for (let x = 0; x <= spanX + 1e-9; x += step) {
    for (let y = 0; y <= spanY + 1e-9; y += step) {
      const d2 = (x - 6) ** 2 + (y - 3) ** 2;
      const magnetic = 100 + 6 * rand() + 420 * Math.exp(-d2 / (2 * 0.7 * 0.7));
      points.push({ x: +x.toFixed(2), y: +y.toFixed(2), magnetic: +magnetic.toFixed(1) });
    }
  }
  return points;
}

/**
 * Nokta dizisini "son ölçüm" verilen noktaya gelecek şekilde sıralar.
 *
 * `drop` (varsa) listeden çıkarılır: fazlar arasında NOKTA SAYISI değişsin ki
 * canlı turun çizim kapısı (`unchanged`) yeni kareyi atlamasın. Çerçeve
 * sınırları değişmez (düşen nokta alanın İÇİNDE).
 */
export function withLastPoint(points, last, { drop = null } = {}) {
  const list = (Array.isArray(points) ? points : [])
    .filter((p) => !(drop && Math.abs(p.x - drop.x) < 1e-9 && Math.abs(p.y - drop.y) < 1e-9));
  const found = list.find((p) => Math.abs(p.x - last.x) < 1e-9 && Math.abs(p.y - last.y) < 1e-9) || null;
  const rest = list.filter((p) => p !== found);
  rest.push({ ...(found || {}), x: last.x, y: last.y });
  return rest;
}

/** İki fazın sahne ölçümünden HÜKÜMLER — karar Node'da (sayfa hüküm vermez). */
export function deviceMarkVerdicts({ phaseA = {}, phaseB = {}, shots = {} } = {}) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const near = (a, b, tol = 1e-3) => Number.isFinite(Number(a)) && Number.isFinite(Number(b))
    && Math.abs(Number(a) - Number(b)) <= tol;
  const single = (p) => p?.counts && p.counts.mark === 1 && p.counts.probe === 1 && p.counts.radar === 1;
  const coLocated = (p) => p?.world?.mark && p.world.probe && p.world.radar
    && near(p.world.mark.x, p.world.probe.x) && near(p.world.mark.z, p.world.probe.z)
    && near(p.world.mark.x, p.world.radar.x) && near(p.world.mark.z, p.world.radar.z);
  const pinnedAtOrigin = (p) => (Array.isArray(p?.originChildren) ? p.originChildren : [])
    .some((name) => /liveVirtualProbe|liveRadarDisk|liveLastPoint/.test(String(name)));
  const xOf = (p) => Number(p?.world?.mark?.x);
  const zOf = (p) => Number(p?.world?.mark?.z);

  check(
    "FAZ A · sahnede TEK cihaz (top 1 · prob 1 · radar 1)",
    single(phaseA),
    `sayılar ${JSON.stringify(phaseA?.counts ?? null)}`,
  );
  check(
    "FAZ A · top + prob + radar AYNI noktada (x/z)",
    coLocated(phaseA),
    `top ${JSON.stringify(phaseA?.world?.mark ?? null)} · prob ${JSON.stringify(phaseA?.world?.probe ?? null)} · radar ${JSON.stringify(phaseA?.world?.radar ?? null)}`,
  );
  check(
    "FAZ A · yükseklikler modelden: top 0 · prob 1,15 · radar −0,01",
    near(phaseA?.world?.mark?.y, 0) && near(phaseA?.world?.probe?.y, 1.15) && near(phaseA?.world?.radar?.y, -0.01),
    `y: top ${phaseA?.world?.mark?.y} · prob ${phaseA?.world?.probe?.y} · radar ${phaseA?.world?.radar?.y}`,
  );
  check(
    "FAZ A · üçü de GÖRÜNÜR ve top CİHAZ etiketli",
    phaseA?.visible?.mark === true && phaseA?.visible?.probe === true && phaseA?.visible?.radar === true
      && phaseA?.markHasDeviceLabel === true,
    `görünür ${JSON.stringify(phaseA?.visible ?? null)} · etiket ${phaseA?.markHasDeviceLabel} · çocuklar ${JSON.stringify(phaseA?.markChildren ?? null)}`,
  );
  check(
    "FAZ A · cihaz KÖKENTE DEĞİL — sol/alt yarıda (ölçüm noktası 0,5 · 0,5)",
    Number.isFinite(xOf(phaseA)) && xOf(phaseA) < -1 && Number.isFinite(zOf(phaseA)) && zOf(phaseA) < -1,
    `konum x ${xOf(phaseA)} · z ${zOf(phaseA)} (köken 0)`,
  );
  check(
    "FAZ A · kökende çivilenmiş cihaz nesnesi YOK",
    !pinnedAtOrigin(phaseA),
    `köken çocukları ${JSON.stringify(phaseA?.originChildren ?? null)}`,
  );
  check(
    "FAZ A · sahne RADAR kipinde (prob/radar çiziliyor)",
    phaseA?.viewModePressed === "true",
    `buton aria-pressed ${phaseA?.viewModePressed}`,
  );

  check(
    "FAZ B · sahnede TEK cihaz (top 1 · prob 1 · radar 1)",
    single(phaseB),
    `sayılar ${JSON.stringify(phaseB?.counts ?? null)}`,
  );
  check(
    "FAZ B · top + prob + radar AYNI noktada (x/z)",
    coLocated(phaseB),
    `top ${JSON.stringify(phaseB?.world?.mark ?? null)} · prob ${JSON.stringify(phaseB?.world?.probe ?? null)} · radar ${JSON.stringify(phaseB?.world?.radar ?? null)}`,
  );
  check(
    "FAZ B · cihaz SAĞ yarıda (ölçüm noktası 9,5 · 4,5)",
    Number.isFinite(xOf(phaseB)) && xOf(phaseB) > 1 && Number.isFinite(zOf(phaseB)) && zOf(phaseB) > 1,
    `konum x ${xOf(phaseB)} · z ${zOf(phaseB)}`,
  );
  check(
    "FAZ B · kökende çivilenmiş cihaz nesnesi YOK",
    !pinnedAtOrigin(phaseB),
    `köken çocukları ${JSON.stringify(phaseB?.originChildren ?? null)}`,
  );

  const dx = xOf(phaseB) - xOf(phaseA);
  const dz = zOf(phaseB) - zOf(phaseA);
  // Ölçüm noktası 9 m sağa, 4 m ileri gitti; sahne ölçeği 1 m = 1 birim
  // (`cellToScenePoint` çerçeveye göre merkezler ama FARKI değiştirmez).
  check(
    "CİHAZ ölçüm noktasıyla HAREKET ETTİ (Δx ≈ 9 m · Δz ≈ 4 m)",
    Number.isFinite(dx) && Math.abs(dx - 9) <= 0.1 && Math.abs(dz - 4) <= 0.1,
    `Δx ${Number.isFinite(dx) ? dx.toFixed(3) : dx} · Δz ${Number.isFinite(dz) ? dz.toFixed(3) : dz}`,
  );
  check(
    "CİHAZ eski noktada KALMADI (A ≠ B)",
    Number.isFinite(dx) && Math.hypot(dx, dz) > 5,
    `A ${JSON.stringify(phaseA?.world?.mark ?? null)} → B ${JSON.stringify(phaseB?.world?.mark ?? null)}`,
  );

  const phaseShots = ["A", "B"].map((key) => shots?.[key]).filter(Boolean);
  // Radar halkaları DİSKİN kendi merkezinde mi? Gövde konumu doğru olsa da
  // halkalar kökende çizilirse ekranda iki ayrı "cihaz" görünür.
  const ringChecks = ["A", "B"].map((key) => {
    const info = key === "A" ? phaseA : phaseB;
    const rings = Array.isArray(info?.radarRings) ? info.radarRings.filter((r) => Number.isFinite(Number(r?.center?.x))) : [];
    const device = info?.deviceScreen;
    const origin = info?.originScreen;
    const maxOffset = rings.length && device
      ? Math.max(...rings.map((r) => Math.hypot(r.center.x - device.x, r.center.y - device.y)))
      : Infinity;
    const originGap = rings.length && device && origin
      ? Math.min(...rings.map((r) => Math.hypot(r.center.x - origin.x, r.center.y - origin.y)))
      : 0;
    check(
      `FAZ ${key} · radar halkaları CİHAZIN merkezinde (kökende değil)`,
      rings.length >= 4 && maxOffset <= 8 && originGap > 60,
      `halka ${rings.length} · cihaz ${JSON.stringify(device)} · köken ${JSON.stringify(origin)} · en uzak sapma ${Number.isFinite(maxOffset) ? maxOffset.toFixed(1) : maxOffset} px · kökene en yakın halka ${originGap.toFixed(1)} px`,
    );
    return { rings: rings.length, maxOffset, originGap };
  });
  check(
    "KAMERA SABİT POZDA — iki kare karşılaştırılabilir (kadraj uçuşu kareyi kaydırmadı)",
    phaseA?.cameraMatchesPose === true && phaseB?.cameraMatchesPose === true,
    `A ${JSON.stringify(phaseA?.camera ?? null)} · B ${JSON.stringify(phaseB?.camera ?? null)}`,
  );
  const screenDx = Math.abs(Number(phaseA?.deviceScreen?.x) - Number(phaseB?.deviceScreen?.x));
  check(
    "CİHAZ EKRANDA YER DEĞİŞTİRDİ (aynı kamerada piksel farkı)",
    Number.isFinite(screenDx) && screenDx > 100,
    `A ${JSON.stringify(phaseA?.deviceScreen ?? null)} · B ${JSON.stringify(phaseB?.deviceScreen ?? null)} · Δx ${Number.isFinite(screenDx) ? screenDx.toFixed(1) : screenDx} px`,
  );
  check(
    "GERÇEK RENDER: her faz için kadraj + yakın çekim PNG yazıldı (boş değil)",
    phaseShots.length === 2 && phaseShots.every((shot) => Number(shot?.bytes?.stage) > 20_000
      && Number(shot?.bytes?.close) > 20_000
      && String(shot?.stage || "") && String(shot?.close || "")),
    `kareler ${JSON.stringify(shots)}`,
  );
  check(
    "GERÇEK RENDER: iki fazın pikselleri FARKLI (cihaz gerçekten yer değiştirdi)",
    phaseShots.length === 2 && phaseShots.every((shot) => String(shot?.stageHash || "").length > 0)
      && phaseShots[0].stageHash !== phaseShots[1].stageHash,
    `kadraj hash ${phaseShots.map((s) => String(s?.stageHash || "").slice(0, 12)).join(" ↔ ")}`,
  );
  return checks;
}

/** Sayfanın canlı sahnesinden küçük bir okuma (bekleme döngüsü). */
const SCENE_READ = `(async () => {
  const { state } = await import("/ui/app/state.js");
  const ls = await import("/ui/live/liveScene.js");
  const g = ls.liveSceneGroup(state.scene);
  const p = (name) => g?.getObjectByName?.(name) || null;
  const at = (o) => (o ? { x: Number(o.position.x.toFixed(3)), z: Number(o.position.z.toFixed(3)), visible: o.visible === true } : null);
  return {
    mark: at(p("liveLastPoint")),
    probe: at(p("liveVirtualProbe")),
    radar: at(p("liveRadarDisk")),
  };
})()`;

async function captureStage(client, viewerRect, deviceScreen, log) {
  const clip = viewerRect || deviceScreen?.canvas || null;
  const clamped = clip ? {
    x: Math.max(0, clip.x),
    y: Math.max(0, clip.y),
    width: Math.max(1, clip.width),
    height: Math.max(1, clip.height),
    scale: 1,
  } : undefined;
  const stage = await client.send("Page.captureScreenshot", clamped ? { format: "png", clip: clamped } : { format: "png" });
  const closeTarget = deviceScreen || null;
  let close = null;
  if (closeTarget) {
    const bounds = closeTarget.canvas || { x: 0, y: 0, width: 1400, height: 900 };
    const width = Math.min(320, bounds.width || 320);
    const height = Math.min(260, bounds.height || 260);
    const closeClip = {
      x: Math.max(bounds.x, Math.min(bounds.x + bounds.width - width, closeTarget.x - width / 2)),
      y: Math.max(bounds.y, Math.min(bounds.y + bounds.height - height, closeTarget.y - height / 2)),
      width,
      height,
      scale: 2,
    };
    close = await client.send("Page.captureScreenshot", { format: "png", clip: closeClip });
    log(`📸 yakın çekim kırpması: ${JSON.stringify(closeClip)}`);
  }
  return { stage: Buffer.from(stage.data, "base64"), close: close ? Buffer.from(close.data, "base64") : null };
}

function hashBuffer(buffer) {
  // Kaba ama yeterli kare farkı imzası (kripto gerekmiyor): FNV-1a.
  let hash = 2166136261;
  for (let i = 0; i < buffer.length; i += 1) {
    hash ^= buffer[i];
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0") + ":" + buffer.length;
}

/** Sondanın BAŞLATTIĞI köprüyü kapat (operatörün kendi 1422 köprüsüne dokunulmaz). */
function stopStartedRelay(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  try { child.kill(); } catch { /* yok say */ }
}

function publish(relayUrl, points, note) {
  return fetch(new URL("publish", relayUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      at: Date.now(),
      unit: "m",
      positionNote: note,
      row: null,
      record: { active: true, text: "cihaz tek temsil ölçümü" },
      points,
    }),
  }).then((res) => ({ ok: res.ok, status: res.status })).catch((error) => ({ ok: false, status: 0, text: String(error) }));
}

export async function runDeviceMarkProbe(opts, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const pageScript = readFileSync(join(HERE, "liveDeviceMarkProbePage.js"), "utf8");
  const started = { server: null, browser: null, relay: null };
  const devUrl = opts.devUrl || "http://localhost:1420/";
  const relayUrl = opts.relayUrl || `http://127.0.0.1:${DEVICE_PROBE_RELAY_PORT}/`;
  const shotDir = opts.screenshotDir || join(ROOT, "reports", "canli-sinyal");

  if (!(await waitForServer(relayUrl, 1500))) {
    log(`🔵 Ölçüm köprüsü başlatılıyor (port ${DEVICE_PROBE_RELAY_PORT})…`);
    // `shell: true` alt süreç cmd.exe olurdu ve `kill()` yalnız kabuğu öldürür —
    // 1499'daki köprü ölçümden sonra DİNLER durumda kalıyordu (ölçüldü). Node
    // doğrudan başlatılır, böylece `kill()` süreci gerçekten kapatır.
    started.relay = spawn(process.execPath, ["scripts/liveRelay.mjs"], {
      cwd: ROOT,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, VOTEX_RELAY_PORT: String(DEVICE_PROBE_RELAY_PORT) },
    });
    globalThis.__deviceProbeRelay = started.relay;
    if (!(await waitForServer(relayUrl, 30_000))) throw new Error("ölçüm köprüsü açılamadı");
  }
  if (!(await waitForServer(devUrl, 4000))) {
    log("🔵 Vite dev sunucusu başlatılıyor…");
    started.server = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore" });
    if (!(await waitForServer(devUrl, 60_000))) throw new Error("Vite dev sunucusu açılamadı");
  }

  let target = (await cdpTargets(opts.port)).find((t) => t.type === "page") || null;
  if (!target) {
    const candidates = browserCandidates();
    if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    const args = [
      `--remote-debugging-port=${opts.port}`,
      `--user-data-dir=${join(tmpdir(), `votex-device-mark-${process.pid}`)}`,
      "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
      "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
      "--window-size=1400,950",
    ];
    if (!opts.headed) args.push("--headless=new");
    log(`🔵 Tarayıcı başlatılıyor: ${candidates[0]}${opts.headed ? "" : " (headless)"}`);
    started.browser = spawn(candidates[0], [...args, `${devUrl}?run=${Date.now()}`], { stdio: "ignore" });
    target = await waitForTargets(opts.port, 30_000);
    if (!target) throw new Error("tarayıcı açıldı ama CDP sayfası bulunamadı");
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  const pageErrors = [];
  const exceptions = [];
  const shots = {};
  const phases = {};
  let publisher = null;
  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) exceptions.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type !== "error") return;
      const text = (p?.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) pageErrors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1400, height: 900, deviceScaleFactor: 1, mobile: false,
    });
    // KÖPRÜ ADRESİ SAYFADA 1499'A ÇEVRİLİR: uygulamanın kendi 1422 yayını
    // ölçüme karışmasın (veri yolu aynı: relayClient → panel → sahne → render).
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const original = globalThis.fetch;
        if (typeof original !== "function") return;
        globalThis.fetch = function (input, init) {
          try {
            const url = typeof input === "string" ? input : (input && input.url);
            if (typeof url === "string" && url.includes(":1422")) {
              return original.call(this, url.replace(":1422", ":${DEVICE_PROBE_RELAY_PORT}"), init);
            }
          } catch { /* aynen geçir */ }
          return original.call(this, input, init);
        };
      })();`,
    });
    const bootUrl = `${devUrl}?run=${Date.now()}`;
    log(`🔵 Sayfa açılıyor: ${bootUrl}`);
    await client.send("Page.navigate", { url: bootUrl });

    let boot = null;
    const bootAt = Date.now();
    while (Date.now() - bootAt < 90_000) {
      try {
        boot = await evaluate(client, `({
          bound: document.getElementById('votex-ray')?.dataset?.bound ?? '',
          module: document.body.dataset.module || '',
          splash: document.getElementById('boot-splash')?.hidden ?? null,
        })`, 15_000);
      } catch {
        boot = null;
      }
      if (boot?.bound === "1" && boot?.module && boot?.splash !== false) break;
      await wait(500);
    }
    log(`🔵 Açılış: ${JSON.stringify(boot)} (${Math.round((Date.now() - bootAt) / 1000)} s)`);
    if (boot?.bound !== "1") throw new Error("ray açılışta bağlanmadı (uygulama kendi akışı)");

    await evaluate(client, "[...document.querySelectorAll('#votex-ray [data-mod=live]')][0]?.click(); true", 10_000);
    let liveReady = null;
    const liveAt = Date.now();
    for (;;) {
      liveReady = await evaluate(client, `({
        module: document.body.dataset.module || '',
        canvas: document.querySelectorAll('#viewer canvas').length,
      })`, 15_000);
      if (liveReady?.module === "live" && Number(liveReady.canvas) > 0) break;
      if (Date.now() - liveAt > 40_000) break;
      await wait(400);
    }
    log(`🔵 CANLI 3D: ${JSON.stringify(liveReady)}`);
    if (liveReady?.module !== "live") throw new Error("CANLI 3D modülü açılmadı");

    // RADAR kipi (prob + disk çizilen kip) — operatörün gördüğü düğme.
    await evaluate(client, `(() => {
      const btn = document.getElementById('btn-live-mode-radar');
      if (btn && btn.getAttribute('aria-pressed') !== 'true') btn.click();
      return btn?.getAttribute('aria-pressed') ?? null;
    })()`, 10_000);

    const base = gridScanPoints();
    const scanA = withLastPoint(base, DEVICE_PHASE_LAST.A, { drop: { x: 6, y: 3 } });
    const scanB = withLastPoint(base, DEVICE_PHASE_LAST.B);

    const waitScene = async (side, timeoutMs = 90_000) => {
      const t0 = Date.now();
      let lastRead = null;
      for (;;) {
        lastRead = await evaluate(client, SCENE_READ, 20_000).catch(() => null);
        const mark = lastRead?.mark;
        const probe = lastRead?.probe;
        const radar = lastRead?.radar;
        const same = mark && probe && radar && Math.abs(mark.x - probe.x) < 1e-3 && Math.abs(mark.z - probe.z) < 1e-3
          && Math.abs(mark.x - radar.x) < 1e-3;
        const placed = side === "A" ? (mark && mark.x < -1 && mark.z < -1) : (mark && mark.x > 1 && mark.z > 1);
        if (same && placed && probe.visible === true && radar.visible === true) return lastRead;
        if (Date.now() - t0 > timeoutMs) return lastRead;
        await wait(400);
      }
    };

    const runPhase = async (key, points, side) => {
      log(`🔵 FAZ ${key}: son ölçüm noktası ${points[points.length - 1].x} · ${points[points.length - 1].y} m · ${points.length} nokta`);
      if (publisher) clearInterval(publisher);
      publisher = setInterval(() => { void publish(relayUrl, points, `ölçüm: cihaz faz ${key}`); }, 250);
      const sceneRead = await waitScene(side);
      log(`🔵 FAZ ${key} sahne: ${JSON.stringify(sceneRead)}`);
      // Kamera + kadraj: sayfa betiği kamerayı seçer ve sahne ağacını okur.
      await evaluate(client, `globalThis.__votexDevicePhase = ${side === "A" ? 1 : 2}; true`, 10_000);
      const out = await evaluate(client, pageScript, 60_000);
      const info = out?.info || {};
      const shot = await captureStage(client, info.viewerRect, info.deviceScreen, log);
      mkdirSync(shotDir, { recursive: true });
      const stagePath = join(shotDir, `cihaz-tek-temsil-${key}-kadraj.png`);
      writeFileSync(stagePath, shot.stage);
      const closePath = shot.close ? join(shotDir, `cihaz-tek-temsil-${key}-yakin.png`) : null;
      if (closePath) writeFileSync(closePath, shot.close);
      shots[key] = {
        stage: stagePath,
        close: closePath,
        bytes: { stage: shot.stage.length, close: shot.close?.length || 0 },
        stageHash: hashBuffer(shot.stage),
      };
      log(`📸 FAZ ${key} kadraj: ${stagePath} (${shot.stage.length} B)${closePath ? ` · yakın: ${closePath} (${shot.close.length} B)` : ""}`);
      phases[key] = { ...info, hash: shots[key].stageHash };
      if (publisher) clearInterval(publisher);
      publisher = null;
      return { info, shot };
    };

    await runPhase("A", scanA, "A");
    await runPhase("B", scanB, "B");

    // PİKSEL KANITI: sahne ağacı "nesne var" der, KARE "çizildi" der. Kareler
    // diskten geri okunur (CDP çıktısının kendisi) ve projeksiyon noktasıyla
    // karşılaştırılır: sarı gövde/etiket, ikinci gövde yokluğu, halkaların
    // cihazda olması, iki kare arası kaymanın sahne Δx/Δz ile tutarlılığı.
    const frames = {};
    for (const key of ["A", "B"]) {
      const info = phases[key] || {};
      const rect = info.viewerRect || null;
      const screen = info.deviceScreen || null;
      const originScreen = info.originScreen || null;
      if (!shots[key]?.stage || !rect || !screen || !originScreen) {
        frames[key] = null;
        continue;
      }
      try {
        const image = decodePng(readFileSync(shots[key].stage));
        const device = { x: screen.x - rect.x, y: screen.y - rect.y };
        const origin = { x: originScreen.x - rect.x, y: originScreen.y - rect.y };
        // Halka yarıçapları 3B ÇİZGİ halkalarından (1–4 m); eksen LineSegments
        // (15 m) listeden dışlanır — halka profili çizgi halkalarını ölçer.
        const radiiPx = (info.radarRings || [])
          .filter((ring) => String(ring?.type) === "Line" && Number(ring?.radiusM) > 0 && Number(ring?.radiusM) <= 6)
          .map((ring) => Number(ring.radiusPx))
          .filter((value) => Number.isFinite(value) && value > 4)
          .sort((a, b) => a - b);
        frames[key] = {
          ...measureFrame(image, { device, origin, radiiPx }),
          device,
          origin,
          radiiPx,
        };
      } catch (error) {
        frames[key] = null;
        log(`⚠️ FAZ ${key} karesi çözülemedi: ${error?.message || error}`);
      }
    }
    const expectedShift = {
      dx: Number(phases.B?.deviceScreen?.x ?? 0) - Number(phases.A?.deviceScreen?.x ?? 0),
      dy: Number(phases.B?.deviceScreen?.y ?? 0) - Number(phases.A?.deviceScreen?.y ?? 0),
    };
    const pixelChecks = pixelVerdicts({ frames, expectedShift });

    const checks = deviceMarkVerdicts({ phaseA: phases.A, phaseB: phases.B, shots });
    checks.push(...pixelChecks);
    const report = {
      checks,
      info: {
        boot,
        liveReady,
        relayUrl,
        devUrl,
        // KANITIN KURULUMU: iki fazda nokta kümesi aynı (A'da bir iç nokta
        // düşürüldü — çizim kapısı yeni kareyi atlamasın), yalnız SIRA/son
        // nokta değişti.
        points: { a: scanA.length, b: scanB.length, lastA: DEVICE_PHASE_LAST.A, lastB: DEVICE_PHASE_LAST.B },
        shots,
        phases,
        pixels: {
          expectedShift,
          A: frames.A ? { ...frames.A, yellow: { ...frames.A.yellow, blobs: frames.A.yellow.blobs.slice(0, 6) } } : null,
          B: frames.B ? { ...frames.B, yellow: { ...frames.B.yellow, blobs: frames.B.yellow.blobs.slice(0, 6) } } : null,
        },
        exceptions: exceptions.slice(0, 6),
        pageErrors: pageErrors.slice(0, 6),
      },
      errors: [...exceptions, ...pageErrors],
    };
    return { report, started };
  } finally {
    if (publisher) clearInterval(publisher);
    client.close();
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const opts = { port: 9339, headed: false, screenshotDir: null };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) opts.port = Number(arg.slice(7)) || opts.port;
    else if (arg.startsWith("--screenshot-dir=")) opts.screenshotDir = arg.slice(17);
    else if (arg === "--headed") opts.headed = true;
  }
  try {
    const out = await runDeviceMarkProbe(opts);
    console.log("");
    console.log(formatReport(out.report));
    console.log(`   bilgi: ${JSON.stringify(out.report.info).slice(0, 6000)}`);
    const verdict = summarize(out.report);
    const passed = (verdict.checks || []).filter((c) => c.ok).length;
    console.log(`SONUÇ: ${verdict.ok ? "GEÇTİ" : "KALDI"} · ${passed}/${(verdict.checks || []).length} kontrol`);
    stopStarted(out.started);
    stopStartedRelay(out.started?.relay);
    process.exit(verdict.ok ? 0 : 1);
  } catch (error) {
    stopStarted({ server: null, browser: null });
    stopStartedRelay(globalThis.__deviceProbeRelay || null);
    console.error(`❌ cihaz tek temsil ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
