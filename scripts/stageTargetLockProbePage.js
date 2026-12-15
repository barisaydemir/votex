/* stageTargetLockProbePage.js — SAĞ ÜST KİLİT ROZETİNİN GERÇEK TARAYICI ölçümü.
 *
 * Bu dosya SAYFA İÇİNDE koşar; runner `scripts/stageTargetLockProbe.mjs` içeriğini
 * CDP `Runtime.evaluate` ile çalıştırır ve her GENİŞLİK için yeniden koşar.
 *
 * Ölçülen iddialar (GERÇEK `styles.css` + GERÇEK `ui/stageHud.js` DOM'u +
 * GERÇEK `ui/live/targetGuidance.js` rozet kararı):
 *   1. rozet sağ üstte, pusula ve derinlik cetveliyle ÇAKIŞMIYOR, tuvalin
 *      içinde, yazı sarma ile kırpılmıyor,
 *   2. sekiz yönün sözcüğü ve ok AÇISI (CSS dönüş matrisi + ok ucu yönü)
 *      söylenen yönü gösteriyor,
 *   3. model yokken rozet gizli ve eski yazı silinmiş.
 *
 * Dönüş: { checks:[{name, ok, detail}], info:{...}, errors:[...] }
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const checks = [];
  const info = {};
  const errors = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  window.addEventListener("error", (e) => errors.push(String(e.error?.message || e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message || e.reason)));

  const hud = await import("/ui/ui/stageHud.js");
  const tg = await import("/ui/live/targetGuidance.js");

  const byId = (id) => document.getElementById(id);
  const rectOf = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
  const overlap = (a, b) => !!a && !!b
    && a.x < b.right - 0.5 && a.right > b.x + 0.5
    && a.y < b.bottom - 0.5 && a.bottom > b.y + 0.5;
  const round = (value) => Math.round(value);

  // 3D ekranı AÇ (gerçek ray düğmesi): rozeti boş sayfada ölçmek yanlış
  // yerleşim ölçerdi — 3D sekmesi olmadan `#viewer` bu yerleşimde değil.
  const railLive = document.querySelector('#votex-ray [data-mod="live"]');
  check("ray'da CANLI (3D) düğmesi var", !!railLive);
  railLive?.click();
  const opened = await (async () => {
    const t0 = performance.now();
    while (performance.now() - t0 < 20000) {
      if (document.body.dataset.module === "live" && document.getElementById("live-structure-list")) return true;
      await wait(200);
    }
    return false;
  })();
  // Sınır: uygulama son modülü geri yükleyebiliyor ("image") — bu sonda rozet
  // yerleşimini ölçer, panel açılışını DEĞİL; durum rapora bilgi olarak yazılır.
  info.module = document.body.dataset.module;
  info.panelOpened = opened;

  hud.initStageHud();
  // HUD'u GÖRÜNÜR tut: uygulama canlı yüzey yokken `initStageHud` ile gizliyor
  // (`setStageHudVisible(!!surface)`); rozet yerleşimi yüzeyden bağımsızdır, bu
  // sonda gerçek CSS/DOM'u görünür HUD'da ölçer (rapor bu sınırı yazar).
  hud.setStageHudVisible(true);
  await wait(250);
  hud.setStageHudVisible(true);
  await wait(250);

  const host = rectOf(byId("viewer"));
  check(
    "3B tuvali (#viewer) ölçüldü",
    !!host && host.w >= 200 && host.h >= 200,
    host ? `${round(host.w)}×${round(host.h)} px` : "yok",
  );
  info.viewport = { width: window.innerWidth, height: window.innerHeight };
  info.host = host;

  // ── 1) YERLEŞİM (gerçek CSS) ────────────────────────────────────
  // Uygulama canlı yüzey yokken HUD'u kendi turunda gizliyor (`initStageHud`
  // → `setStageHudVisible(!!surface)`); rozet yerleşimi yüzeyden bağımsızdır.
  // Rozeti ölçümden önce görünür tut — sınıf uygulamanın kendi `.visible`ıdır.
  const forceHud = () => {
    hud.setStageHudVisible(true);
    document.querySelector(".stage-hud")?.classList.add("visible");
    const a = byId("stage-target-lock-arrow");
    if (a) a.style.transition = "none";
  };
  forceHud();
  hud.setStageTargetLock({
    visible: true,
    deg: 53.1,
    locked: true,
    text: "kilitli · hedef önde sağda · üstünde · 5 m",
  });
  await wait(40);
  forceHud();
  const badge = rectOf(byId("stage-target-lock"));
  const compass = rectOf(document.querySelector(".stage-compass"));
  const rail = rectOf(document.querySelector(".stage-depth-rail"));
  const textEl = byId("stage-target-lock-text");
  const overflow = textEl ? textEl.scrollWidth - textEl.clientWidth : null;
  info.layout = { badge, compass, rail, overflow, text: textEl?.textContent || "" };
  // KAÇ HUD/PUSULA VAR: çakışma kontrolü yanlış düğümü ölçmesin (birden çok
  // `.stage-compass` varsa rapor hangisinin ölçüldüğünü yazar).
  const rects = (sel) => [...document.querySelectorAll(sel)].map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.id, cls: el.className, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), display: getComputedStyle(el).display };
  });
  info.nodes = { hud: rects(".stage-hud"), compass: rects(".stage-compass"), rail: rects(".stage-depth-rail"), badge: rects(".stage-target-lock") };

  check(
    "rozet görünür (ölçü > 0)",
    !!badge && badge.w > 40 && badge.h >= 14,
    badge ? `${round(badge.w)}×${round(badge.h)} px` : "yok",
  );
  check(
    "rozet SAĞ ÜSTTE (sağ kenara yakın + üst yarıda)",
    !!badge && !!host && host.right - badge.right <= 20 && badge.y - host.y <= 80,
    badge && host ? `sağ pay ${round(host.right - badge.right)} px · üst ${round(badge.y - host.y)} px` : "yok",
  );
  check(
    "rozet PUSULA ile çakışmıyor",
    !!compass && !overlap(badge, compass),
    compass && badge ? `pusula alt ${round(compass.bottom)} · rozet üst ${round(badge.y)}` : "pusula ya da rozet yok",
  );
  check(
    "rozet DERİNLİK CETVELİ ile çakışmıyor",
    !!rail && !overlap(badge, rail),
    rail && badge ? `cetvel sağ ${round(rail.right)} · rozet sol ${round(badge.x)}` : "cetvel ya da rozet yok",
  );
  check(
    "rozet tuvalin İÇİNDE (taşmıyor)",
    !!badge && !!host && badge.x >= host.x && badge.right <= host.right - 1 && badge.bottom <= host.bottom,
    badge && host ? `sol pay ${round(badge.x - host.x)} · sağ pay ${round(host.right - badge.right)}` : "yok",
  );
  check(
    "yazı KIRPILMIYOR (yatay taşma yok, sarma var)",
    overflow !== null && overflow <= 1,
    `taşma ${overflow} px · "${info.layout.text}"`,
  );
  check(
    "yazı okunur boyda (≥ 9 px)",
    !!textEl && Number.parseFloat(getComputedStyle(textEl).fontSize) >= 9,
    textEl ? getComputedStyle(textEl).fontSize : "yok",
  );

  // ── 2) SEKİZ YÖN: sözcük + ok açısı (gerçek CSS dönüşü) ──────────
  const dirs = [0, 45, 90, 135, 180, -135, -90, -45];
  const words = {
    0: "önde",
    45: "önde sağda",
    90: "sağda",
    135: "arkada sağda",
    180: "arkada",
    "-135": "arkada solda",
    "-90": "solda",
    "-45": "önde solda",
  };
  info.directions = [];
  for (const deg of dirs) {
    const badgeModel = tg.targetLockBadge({
      model: { visible: true, relativeDeg: deg, distanceM: 5 },
      lock: { ok: true },
    });
    // Uygulama canlı yüzey yokken HUD'u kendi turunda gizliyor: rozeti her
    // yönden ÖNCE görünür tut (yerleşim yüzeyden bağımsız; rapor sınırı yazar).
    forceHud();
    hud.setStageTargetLock(badgeModel);
    const arrow = byId("stage-target-lock-arrow");
    // CSS geçişi ÖLÇÜMÜ bozar (yarıda kalan animasyon 51,98° … 38,13° okunurdu):
    // geçişi kapat ve stili ANINDA oku (stil kalemi kare beklemez).
    if (arrow) arrow.style.transition = "none";
    const style = arrow ? getComputedStyle(arrow) : null;
    const matrix = !style || style.transform === "none"
      ? new DOMMatrix([1, 0, 0, 1, 0, 0])
      : new DOMMatrix(style.transform);
    // Satır: a=cos, b=sin. 0° = YUKARI; ekran açısı SAAT YÖNÜ (harita dili).
    const screenDeg = ((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI + 360) % 360;
    const expected = (deg + 360) % 360;
    const diff = Math.abs(((screenDeg - expected + 540) % 360) - 180);
    // OK UCU: taban ortasından tepeye (0, −1) vektörünün dönüşü = (−c, −d).
    const apex = { dx: -matrix.c, dy: -matrix.d };
    const quadrant = Math.abs(apex.dx) < 0.2
      ? (apex.dy < 0 ? "yukarı" : "aşağı")
      : Math.abs(apex.dy) < 0.2
        ? (apex.dx > 0 ? "sağ" : "sol")
        : `${apex.dy < 0 ? "yukarı" : "aşağı"}-${apex.dx > 0 ? "sağ" : "sol"}`;
    check(
      `${deg}°: sözcük "${words[deg]}"`,
      badgeModel.words === words[deg],
      `rozet "${badgeModel.text}"`,
    );
    check(
      `${deg}°: ok ${expected}° (saat yönü, 0° = önde)`,
      diff <= 0.5 && arrow && arrow.hidden === false,
      `ölçülen ${screenDeg.toFixed(2)}° · ok ucu ${quadrant} · stil "${arrow?.style?.transform || "yok"}" · gizli=${arrow?.hidden}`,
    );
    info.directions.push({
      deg,
      word: badgeModel.words,
      screenDeg: Number(screenDeg.toFixed(2)),
      apex: quadrant,
      text: badgeModel.text,
    });
  }

  // ── 3) SUSMA: model yok → rozet gizli, eski yazı silinir ─────────
  hud.setStageTargetLock(null);
  await wait(30);
  const after = rectOf(byId("stage-target-lock"));
  check(
    "model yoksa rozet GİZLİ ve yazı silinir",
    byId("stage-target-lock")?.hidden === true && textEl?.textContent === ""
      && byId("stage-target-lock-arrow")?.hidden === true,
    `yazı "${textEl?.textContent}" · yükseklik ${after ? round(after.h) : 0} px`,
  );

  hud.setStageHudVisible(false);
  return { checks, info, errors };
})()
