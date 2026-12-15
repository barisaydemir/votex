/* stageTargetLockLiveProbePage.js — KİLİT DÜŞMESİNİ GERÇEK VERİ HATTIYLA ölçer.
 *
 * Bu dosya SAYFA İÇİNDE koşar (CDP `Runtime.evaluate`). İki FAZ vardır; ölçüm
 * RUNNER'da basılan GERÇEK köprü ölçümleri arasında yapılır:
 *   FAZ 1 — canlı yüzey + HUD (uygulama kendi açar) + satır seçimi + "kilitli".
 *   FAZ 2 — tepe kaydırıldıktan sonra "kilit bırakıldı · …" + ok kapalı.
 *
 * Noktalar köprüye NODE'dan (geri döngü) basılır; sayfa onları `relayClient`
 * üzerinden okur — yani canlı tur (`tickLivePanel`) → `syncTargetGuidance` →
 * `stageHud` zinciri KENDİLİĞİNDEN koşar. Rozet görünürlüğü ZORLANMAZ.
 *
 * Faz betiği `PHASE` ile seçilir: sayfa betiği metni `;PHASE` sonundan okunur.
 */
(async () => {
  const PHASE = Number(globalThis.__votexLivePhase || 1);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 30000, stepMs = 150) => {
    const t0 = performance.now();
    for (;;) {
      let ok = false;
      try {
        ok = !!fn();
      } catch {
        ok = false;
      }
      if (ok) return true;
      if (performance.now() - t0 > timeoutMs) return false;
      await wait(stepMs);
    }
  };
  const checks = [];
  const info = {};
  const errors = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  window.addEventListener("error", (e) => errors.push(String(e.error?.message || e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message || e.reason)));

  const byId = (id) => document.getElementById(id);
  const badgeEl = () => byId("stage-target-lock");
  const badgeText = () => byId("stage-target-lock-text")?.textContent || "";
  const arrowHidden = () => byId("stage-target-lock-arrow")?.hidden === true;
  const hudVisible = () => !!byId("stage-hud")?.classList?.contains("visible");
  const rows = () => [...(byId("live-structure-list")?.children || [])];

  if (PHASE === 1) {
    const booted = await until(() => byId("viewer") && document.querySelector("#votex-ray"), 30000);
    check("uygulama açıldı (gerçek Vite sayfası)", booted, location.href);
    info.moduleBefore = document.body.dataset.module || "(yok)";
    info.railBound = byId("votex-ray")?.dataset?.bound ?? "(yok)";
    let tabbed = false;
    for (let i = 0; i < 15 && !tabbed; i += 1) {
      document.querySelector('#votex-ray [data-mod="live"]')?.click();
      tabbed = await until(() => document.body.dataset.module === "live" && !!byId("live-structure-list"), 4000);
    }
    // RAY BAĞLANMAMIŞ (dev sayfası açılışı): uygulamanın KENDİ bağlayıcısını
    // çağır (`bindModuleRail` — main.js'in açılışta çağırdığı fonksiyon).
    // Ölçüm notu: dev sayfasında ray `data-bound` taşımıyordu.
    if (byId("votex-ray")?.dataset?.bound !== "1") {
      try {
        const rail = await import("/ui/modules/rail.js");
        await rail.bindModuleRail?.();
        info.railBoundByProbe = true;
      } catch (error) {
        info.railBindError = String(error?.message || error).slice(0, 200);
      }
      for (let i = 0; i < 10 && !byId("viewer")?.querySelector("canvas"); i += 1) {
        document.querySelector('#votex-ray [data-mod="live"]')?.click();
        await wait(400);
      }
    }
    check("CANLI 3D sekmesi açıldı (ray)", tabbed, `modül=${document.body.dataset.module}`);

    info.before = hudVisible() ? "görünür" : "gizli";
    // 3B YÜZEY TANISI: WebGL var mı, `#viewer` var mı, tuval kuruldu mu,
    // tuvalin ölçüsü ne? (yüzey kurulmuyorsa hangi adımın düştüğü)
    try {
      const probe = document.createElement("canvas");
      info.webgl = !!(probe.getContext("webgl2") || probe.getContext("webgl"));
    } catch {
      info.webgl = false;
    }
    const viewer = byId("viewer");
    info.viewer = !!viewer;
    info.viewerRect = viewer
      ? `${viewer.getBoundingClientRect().width} × ${viewer.getBoundingClientRect().height}`
      : "(yok)";
    const canvases = viewer ? [...viewer.querySelectorAll("canvas")] : [];
    info.canvasCount = canvases.length;
    info.canvasSize = canvases[0]
      ? `${canvases[0].width} × ${canvases[0].height}`
      : "(yok)";
    info.module = document.body.dataset.module || "";
    // TANI: uygulamanın KENDİ modül anahtarını çağır — istisna nerede?
    try {
      const railMod = await import("/ui/modules/rail.js");
      await railMod.setModule?.("image");
      await wait(300);
      await railMod.setModule?.("live");
      info.setModuleOk = "tamam";
    } catch (e) {
      info.setModuleError = String(e?.stack || e).slice(0, 300);
    }
    await wait(1500);
    info.canvasAfterSetModule = byId("viewer")?.querySelector("canvas") ? "var" : "(yok)";
    // TANI: uygulamanın KENDİ bağlayıcısını çağır (kanca değil) — 3B kuruluyor mu?
    try {
      const lp = await import("/ui/live/livePanel.js");
      lp.bindLivePanel?.();
      info.manualBind = "çağrıldı";
    } catch (e) {
      info.manualBind = String(e?.stack || e).slice(0, 200);
    }
    await wait(1200);
    info.canvasAfterBind = byId("viewer")?.querySelector("canvas") ? "var" : "(yok)";
    info.rowsAfterBind = rows().length;
    info.livePanelPresent = !!byId("live-panel");
    info.liveFoldPresent = !!byId("live-fold");
    info.liveAnalyzeBtn = !!byId("btn-live-analyze");
    info.railCount = document.querySelectorAll('[id="votex-ray"]').length;
    info.railNow = (document.getElementById("votex-ray")?.outerHTML || "(yok)").slice(0, 220);
    info.appModeAttr = document.documentElement.dataset.appMode || "(yok)";
    info.logTail = (byId("log-body")?.textContent || "").replace(/\s+/g, " ").slice(-160);
    info.coreLoaded = performance.getEntriesByType("resource")
      .map((e) => e.name.replace(location.origin, ""))
      .filter((n) => /\/ui\/(main\.js|modules\/rail\.js|live\/livePanel\.js|viewer\/scene\.js)/.test(n))
      .slice(0, 6);
    info.resourceErrors = globalThis.__votexResourceErrors || [];
    info.loadedLive = performance.getEntriesByType("resource")
      .map((e) => e.name)
      .filter((n) => /livePanel|liveSurface|scene\.js/.test(n))
      .slice(0, 4)
      .map((n) => n.replace(location.origin, ""));
    info.liveFoldOpen = byId("live-fold")?.open ?? "(yok)";
    info.docCanvasTotal = document.querySelectorAll("canvas").length;
    info.threeCanvas = [...document.querySelectorAll("canvas")]
      .filter((c) => c.width >= 400 && c.height >= 300)
      .map((c) => `${c.id || "(adsız)"}@${c.parentElement?.id || "?"} ${c.width}x${c.height}`);
    info.viewerChildren = viewer
      ? [...viewer.children].map((el) => `${el.tagName.toLowerCase()}#${el.id || el.className || "?"}`)
      : [];
    info.docCanvases = [...document.querySelectorAll("canvas")]
      .slice(0, 10)
      .map((c) => `${c.id || "(adsız)"}@${c.parentElement?.id || c.parentElement?.className || "?"} ${c.width}x${c.height}`);
    // ANALİZ NOTU: liste boşken analiz koştu mu, kaç tespit buldu? (satır 0
    // kusurunun hangi aşamada olduğunu ayırır — ikinci kusur ölçümü)
    info.analysisNoteAtEmpty = byId("live-analysis-note")?.textContent?.slice(0, 120) || "(yok)";
    const rowsShown = await until(() => rows().length > 0, 45000, 300);
    info.analysisNoteAfterWait = byId("live-analysis-note")?.textContent?.slice(0, 120) || "(yok)";
    const surface = await until(() => hudVisible(), 20000, 250);
    info.rows = rows().length;
    info.hudAfterPoints = hudVisible() ? "görünür" : "gizli";
    check("canlı tur köprü noktalarını okudu (liste doldu)", rowsShown, `${rows().length} satır`);
    check("HUD canlı yüzeyle KENDİLİĞİNDEN göründü", surface, `HUD ${info.hudAfterPoints}`);
  // SAYFANIN GÖRDÜĞÜ ÖLÇÜM: köprü anlık görüntüsünün ilk noktası (faz 1).
  try {
    const snap = await fetch("/snapshot", { cache: "no-store" }).then((r) => r.json());
    info.snapshotMag1 = snap?.points?.[0]?.magnetic ?? null;
    info.snapshotAt1 = snap?.at ?? null;
  } catch {
    info.snapshotMag1 = null;
  }

    const selectable = rows().find(
      (row) => row.getAttribute?.("role") === "option" && !row.classList.contains("obj-row-void"),
    ) || rows()[0];
    check("listede seçilebilir satır var", !!selectable, selectable?.textContent?.slice(0, 70) || "yok");
    selectable?.click();
    await until(() => badgeText().includes("kilit"), 8000);
    info.badgeLocked = badgeText();
    info.arrowLocked = arrowHidden() ? "gizli" : "görünür";
    info.datasetLocked = badgeEl()?.dataset?.locked || "";
    check("seçimden sonra rozet 'kilitli' yazar", info.badgeLocked.includes("kilitli"), info.badgeLocked);
    check(
      "cihaz yönü ölçülmedi: ok GİZLİ ve yazı sebebi söyler (canlı hat)",
      info.arrowLocked === "gizli" && info.badgeLocked.includes("cihaz yönü ölçülmedi"),
      `ok ${info.arrowLocked} · "${info.badgeLocked}"`,
    );
    // KİLİT KAYBI — UYGULAMANIN KENDİ AKIŞI: operatör odağı bırakır (Escape);
    // seçim kalkınca kilit kapsamı da kalkmalı (rozet "kilit bırakıldı").
    // Gerçek tarayıcı GERÇEK olay bekler (düz nesne dispatchEvent'te patlar).
    globalThis.window.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }));
    const released = await until(() => badgeText().includes("kilit bırakıldı"), 15000, 150);
    info.badgeLost = badgeText();
    info.arrowLost = arrowHidden() ? "gizli" : "görünür";
    info.datasetLost = badgeEl()?.dataset?.locked ?? "(yok)";
    info.badgeVisibleLost = badgeEl()?.hidden === false;
    check("kilit düştü: rozet 'kilit bırakıldı · …' yazar (canlı hat)", released, info.badgeLost);
    check(
      "kilit düşünce ok KAPANIR ve kilit durumu boşalır",
      info.arrowLost === "gizli" && info.datasetLost === "",
      `ok ${info.arrowLost} · data-locked "${info.datasetLost}"`,
    );
    check(
      "kilit düşmesi de 'cihaz yönü ölçülmedi' sebebini taşır",
      info.badgeLost.includes("cihaz yönü ölçülmedi"),
      info.badgeLost,
    );
    check(
      "kilit düşünce rozet GÖRÜNÜR kalır (sessizleşmez)",
      info.badgeVisibleLost === true,
      `rozet gizli=${badgeEl()?.hidden}`,
    );
    try {
      const railMod = await import("/ui/modules/rail.js");
      info.activeModuleName = railMod.activeModule?.() || "(yok)";
      info.livePanelLoaded = performance.getEntriesByType("resource")
        .some((e) => e.name.includes("/ui/live/livePanel.js"));
      info.railBoundAfter = byId("votex-ray")?.dataset?.bound ?? "(yok)";
      info.canvasAfter = byId("viewer")?.querySelector("canvas") ? "var" : "(yok)";
      info.viewerHtml = (byId("viewer")?.outerHTML || "").slice(0, 170);
    } catch (e) {
      info.tailError = String(e).slice(0, 160);
    }
    return { checks, info, errors };
  }

  // FAZ 2 — kilit düşmesi: tepe 6,4 m kaydırıldı, yeni analiz kilit kapsamı
  // dışında. Rozet metni CANLI hattın yazdığıdır (ölçüm yok, uydurma yok).
  info.before = hudVisible() ? "görünür" : "gizli";
  // KAYIP YAZISI YAPIŞKAN: yeni bir seçim yapılmadan sonraki turlarda da
  // "kilit bırakıldı" ekranda kalır (maskelenmez).
  const dropped = await until(() => badgeText().includes("kilit bırakıldı"), 30000, 200);
  info.badgeReleased = badgeText();
  // HANGİ SATIRLAR: kilit neden korundu (yakında aday mı var) — ölçüm kanıtı.
  info.releasedRows = rows().slice(0, 3).map((row) => row.textContent?.slice(0, 90));
  info.arrowReleased = arrowHidden() ? "gizli" : "görünür";
  info.datasetReleased = badgeEl()?.dataset?.locked ?? "(yok)";
  info.badgeHidden = badgeEl()?.hidden ?? "(yok)";
  info.hudReleased = hudVisible() ? "görünür" : "gizli";
  check("kilit düştü: rozet 'kilit bırakıldı · …' yazar (canlı hat)", dropped, info.badgeReleased);
  check(
    "kilit düşünce ok KAPANIR ve kilit durumu boşalır",
    info.arrowReleased === "gizli" && info.datasetReleased === "",
    `ok ${info.arrowReleased} · data-locked "${info.datasetReleased}"`,
  );
  check(
    "kilit düşmesi de 'cihaz yönü ölçülmedi' sebebini taşır",
    info.badgeReleased.includes("cihaz yönü ölçülmedi"),
    info.badgeReleased,
  );
  check(
    "kilit düşünce rozet GÖRÜNÜR kalır (sessizleşmez)",
    info.badgeHidden === false,
    `rozet gizli=${info.badgeHidden}`,
  );
  return { checks, info, errors };
})()
