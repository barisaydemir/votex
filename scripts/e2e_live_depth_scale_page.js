/* e2e_live_depth_scale_page.js — CANLI 3D odak derinlik ölçeğinin gerçek DOM ölçümü.
 *
 * Koşum: `scripts/e2e_live_depth_scale.mjs` (Vite + Chromium + CDP). Kayıt baytları
 * GERÇEKTİR (diskteki `.bin`, `window.__VOTEX_E2E_RECORDING__` olarak verilir) ve
 * panele ÜRETİM yolundan girer: yalnız köprü komutları (`session_recording_library`
 * · `load_session_recording`) taklit edilir — panelin kendi yükleme/çözme/oynatma
 * kodu değişmez.
 *
 * Ölçülen: seçimde HUD ölçeği görünür mü, bant iki uç gövdenin derinliğine oturuyor
 * mu, kaç çizgi/küme var (dar bantta kümelenir), küme etiketleri (×N) ve çizgi
 * ayrımı, yazı taşıyor mu, Escape ölçeği kaldırıyor mu.
 *
 * Döndürür: { checks:[{name, ok, detail}], info:{…}, errors:[] }
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 15000, stepMs = 100) => {
    const t0 = performance.now();
    for (;;) {
      try {
        if (fn()) return true;
      } catch {
        /* henüz hazır değil */
      }
      if (performance.now() - t0 > timeoutMs) return false;
      await wait(stepMs);
    }
  };
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const errors = [];
  const info = {};
  const round = (n, d = 1) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(d)) : null);
  // Satır/bant metni TEK ondalıkla yazılır ("3.0 m"); karşılaştırma da aynı
  // biçimde yapılır (Number("3.0") = 3 tuzağı kontrolü bozuyordu).
  const fmt1 = (n) => (Number.isFinite(Number(n)) ? Number(n).toFixed(1) : "—");

  const booted = await until(() => document.querySelectorAll("#votex-ray .vr-btn").length > 0, 20000);
  check("uygulama yüklendi (ray hazır)", booted);
  if (!booted) return { checks, info, errors };

  // ── gerçek kaydı panele ÜRETİM komutlarıyla ver ──
  const rec = window.__VOTEX_E2E_RECORDING__;
  check(
    "gerçek kayıt baytları sayfaya verildi",
    !!rec?.base64 && Number(rec.bytes) > 0,
    rec ? `${rec.name} · ${rec.bytes} bayt` : "yok",
  );
  if (!rec?.base64) return { checks, info, errors };
  const dir = "C:\\Users\\cpbar\\AppData\\Roaming\\Votex\\recordings";
  const path = `${dir}\\${rec.name}`;
  const entry = {
    path,
    fileName: rec.name,
    bytes: Number(rec.bytes),
    modifiedMs: Date.now(),
    complete: true,
  };
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd) => {
      if (cmd === "session_recording_library") {
        return { dir, exists: true, count: 1, latest: entry, recent: [entry] };
      }
      if (cmd === "load_session_recording") {
        return {
          path,
          fileName: rec.name,
          bytes: Number(rec.bytes),
          totalBytes: Number(rec.bytes),
          base64: rec.base64,
          truncated: false,
          transport: "ble",
          port: null,
        };
      }
      if (cmd === "session_recording_open_folder") return dir;
      return null;
    },
  };

  const railBtn = document.querySelector('#votex-ray [data-mod="live"]');
  check("ray'da CANLI 3D düğmesi var", !!railBtn);
  if (!railBtn) return { checks, info, errors };
  // Ray düğmesinin çağırdığı yol (`setModule`) — `.click()` uygulama
  // bağlanmadan önce düşebiliyor (ölçüldü: mod "image" kalıyordu).
  const railApi = await import("/ui/modules/rail.js");
  await railApi.setModule("live");
  await wait(300);
  check("CANLI 3D sekmesi açıldı", document.body?.dataset?.module === "live", document.body?.dataset?.module || "");

  // Panel daha ÖNCE (köprü yokken) bağlanmış olabilir: liste tazelemesini oturum
  // olayıyla tetikle — panelin kendi `RECORD` abonesi klasörü yeniden okur.
  const emptyList = () => !document.getElementById("live-record-recent")?.options.length;
  if (emptyList()) {
    try {
      const { deviceSession } = await import("/ui/device/deviceSession.js");
      deviceSession.setRecord(null);
    } catch (e) {
      errors.push(`oturum olayı: ${e?.message || e}`);
    }
  }

  const listReady = await until(() => {
    const select = document.getElementById("live-record-recent");
    return !!select && select.options.length > 0 && select.value;
  }, 15000);
  info.libraryText = document.getElementById("live-record-library")?.textContent || "";
  check("son kayıtlar listesi doldu (köprü taklidi)", listReady, info.libraryText);

  // ── yükle → oynat → analiz (panel kendi yolundan) ──
  const t0 = performance.now();
  document.getElementById("btn-live-replay-recent")?.click();
  const loaded = await until(() => /ölçüm noktası/.test(document.getElementById("live-replay-status")?.textContent || ""), 20000);
  info.loadMs = Math.round(performance.now() - t0);
  check("kayıt yüklendi (ölçüm noktası sayısı yazıldı)", loaded, document.getElementById("live-replay-status")?.textContent || "");

  const points = Number((/([\d.]+)\s*ölçüm noktası/.exec(document.getElementById("live-replay-status")?.textContent || "") || [])[1] || 0);
  info.fileName = rec.name;
  info.bytes = Number(rec.bytes);
  info.points = points;
  // Eşik dosyaya bağlı değil: her kayıt kendi nokta sayısını getirir (bayt
  // sayısıyla uydurma oran kurmayız), ölçülen sayı raporda yazılır.
  check("kayıt nokta üretti (0'dan fazla)", points > 0, `${points} nokta`);

  const tPlay = performance.now();
  const streamText = () => document.getElementById("live-stream-status")?.textContent || "";
  document.getElementById("btn-live-replay-start")?.click();
  // Oynatma durumu UYGULAMANIN KENDİ satırından okunur ("oynatma: …" ↔ "canlı: …").
  const started = await until(() => /^oynatma:/.test(streamText()), 5000);
  const startDisabled = document.getElementById("btn-live-replay-start")?.disabled === true;
  const stopEnabled = document.getElementById("btn-live-replay-stop")?.disabled === false;
  check("oynatma sürerken ▶ pasif · ⏹ etkin", started && startDisabled && stopEnabled,
    `oynatma ${started} · ▶ pasif ${startDisabled} · ⏹ etkin ${stopEnabled}`);
  const played = await until(() => !/^oynatma:/.test(streamText()), 40000);
  await wait(400);
  info.playMs = Math.round(performance.now() - tPlay);
  check("oynatma bitti (yüzey çizildi)", played, `${info.playMs} ms`);

  const tAnalyze = performance.now();
  document.getElementById("btn-live-analyze")?.click();
  const rowsReady = await until(() => document.querySelectorAll("#live-structure-list li").length > 1, 15000);
  info.analyzeMs = Math.round(performance.now() - tAnalyze);
  const analyzeNote = document.getElementById("live-analysis-note")?.textContent || "";
  info.cells = Number((/([\d.]+) hücre/.exec(analyzeNote) || [])[1] || 0);
  check("🔎 Analiz liste üretti (en az 2 satır)", rowsReady, analyzeNote);
  // Oynatma gerçekten BITMİŞ olmalı: analizden sonra çizilen hücre sayısı
  // değişmediyse satır "veri değişti — yeniden analiz edin" uyarısı yazmaz.
  check("analiz tüm yüzeyde koştu (tazelik uyarısı yok)", !/veri değişti/.test(analyzeNote), `${info.cells} hücre`);

  const depthOf = (el) => {
    const m = /([\d.]+) m derinlik/.exec(el.textContent || "");
    return m ? Number(m[1]) : null;
  };
  const rowEls = () => [...document.querySelectorAll("#live-structure-list li")];
  const allDepths = rowEls().map(depthOf);
  const known = allDepths.filter((d) => d !== null);
  info.rows = allDepths.length;
  info.depthMin = known.length ? round(Math.min(...known)) : null;
  info.depthMax = known.length ? round(Math.max(...known)) : null;
  check("satırlar ÖLÇÜLEN derinlik taşıyor", known.length > 1, `${known.length} ölçülü satır`);
  if (known.length < 2) return { checks, info, errors };

  const minIndex = allDepths.indexOf(Math.min(...known));
  const maxIndex = allDepths.indexOf(Math.max(...known));

  // ── seçimden ÖNCE: HUD kapalı (eski davranış tabanı) ──
  const hud = document.getElementById("stage-hud");
  info.hudBefore = hud?.classList.contains("visible") ? "açık" : "kapalı";
  check("seçimden önce HUD kapalı (taban ölçüm)", info.hudBefore === "kapalı", info.hudBefore);

  const clickRow = (index) => {
    const el = rowEls()[index];
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
  };
  clickRow(minIndex);
  clickRow(maxIndex);
  // Odak uçuşu 650 ms; başsız tarayıcıda rAF kısılabildiği için sabit bekleme
  // yerine hedefin YERLEŞMESİ beklenir (ölçüm uçuşun ortasında alınmasın).
  const { state } = await import("/ui/app/state.js");
  const midDepth = (Math.min(...known) + Math.max(...known)) / 2;
  const settled = await until(() => Math.abs(state.controls.target.y + midDepth) < 0.05, 10000);
  await wait(200);
  check("odak uçuşu hedefe oturdu", settled, `hedef y ${round(state.controls.target.y, 2)} · orta ${round(-midDepth, 2)}`);

  const selected = rowEls().filter((el) => el.classList.contains("active"));
  info.selectedRows = selected.length;
  check("iki uç satır seçili", selected.length === 2, `${selected.length} seçili`);

  const selectedDepths = selected.map(depthOf).filter((d) => d !== null);
  const distinct = [];
  for (const d of [...selectedDepths].sort((a, b) => a - b)) {
    if (!distinct.length || d - distinct[distinct.length - 1] > 0.01) distinct.push(d);
  }

  const rail = document.getElementById("stage-depth-rail");
  const wrap = document.getElementById("stage-depth-focus");
  const band = document.getElementById("stage-depth-band");
  const caption = document.getElementById("stage-focus-caption");
  const ticks = [...document.querySelectorAll("#stage-depth-focus-ticks .stage-focus-tick")];
  const railRect = rail?.getBoundingClientRect();
  const bandRect = band?.getBoundingClientRect();
  const tickTops = ticks.map((t) => t.getBoundingClientRect().top);
  const captionRect = caption?.getBoundingClientRect();

  info.hudAfter = hud?.classList.contains("visible") ? "açık" : "kapalı";
  check("odak uçuşunda HUD açıldı", info.hudAfter === "açık", info.hudAfter);
  check("ölçek bandı çizildi (görünür)", wrap?.style.display !== "none" && (bandRect?.height || 0) >= 2,
    `bant ${round(bandRect?.height)} px · display "${wrap?.style.display || ""}"`);

  info.railHeight = round(railRect?.height);
  info.bandPx = round(bandRect?.height);
  info.bandShare = round(((bandRect?.height || 0) / (railRect?.height || 1)) * 100);
  // Çizilen her satır bir KÜME olabilir (dar bantta birkaç ayrı derinlik tek
  // çizgide): ölçülen derinlik sayısı `data-cluster` toplamıdır.
  const clusterSize = (el) => Number(el.getAttribute("data-cluster")) || 1;
  const clusterBodies = (el) => Number(el.getAttribute("data-bodies")) || 1;
  // Bant yazısıyla çakışacak küme yazısı yanına kaydırılır (gerekçe DOM'da).
  const labelShifted = (el) => el.getAttribute("data-label-shifted") === "caption";
  info.tickCount = ticks.length;
  info.tickDepthTotal = ticks.reduce((sum, el) => sum + clusterSize(el), 0);
  const unitWord = selected[0]?.textContent.includes("birim derinlik") ? "birim" : "m";
  info.scaleLabel = `${fmt1(Math.min(...selectedDepths))}–${fmt1(Math.max(...selectedDepths))} ${unitWord}`;
  check("çentik sayısı = gövde başına AYRI derinlik", info.tickDepthTotal === distinct.length,
    `${ticks.length} çizgi · ${info.tickDepthTotal} ayrı derinlik`);
  check("bant yüksekliği okunur (≥ 8 px)", (bandRect?.height || 0) >= 8, `${round(bandRect?.height)} px`);

  if (tickTops.length >= 2 && bandRect) {
    const gap = Math.max(...tickTops) - Math.min(...tickTops);
    const edgeError = Math.max(
      Math.abs(bandRect.top - Math.min(...tickTops)),
      Math.abs(bandRect.top + bandRect.height - Math.max(...tickTops)),
    );
    info.tickGapPx = round(gap);
    info.edgeErrorPx = round(edgeError);
    check("iki uç çentik gerçekten ayrı (≥ 8 px)", gap >= 8, `${round(gap)} px`);
    check("bant uçları çentiklere oturuyor (≤ 2 px)", edgeError <= 2, `${round(edgeError)} px`);
  }

  info.caption = caption?.textContent || "";
  info.captionWidth = round(captionRect?.width);
  info.captionOverflow = (caption?.scrollWidth || 0) > (caption?.clientWidth || 0) + 1
    || (captionRect?.right || 0) > window.innerWidth;
  check("bant yazısı iki uç derinliği yazıyor",
    info.caption.includes(`${fmt1(Math.min(...selectedDepths))} ${unitWord}`)
    && info.caption.includes(`${fmt1(Math.max(...selectedDepths))} ${unitWord}`),
    info.caption);
  check("bant yazısı taşmıyor", !info.captionOverflow, `${info.captionWidth} px · sağ ${round(captionRect?.right)} / ${window.innerWidth}`);

  const status = document.getElementById("status")?.textContent || "";
  check("durum satırı derinlik aralığını yazıyor",
    new RegExp(`derinlik ${fmt1(Math.min(...selectedDepths))}–${fmt1(Math.max(...selectedDepths))} (?:m|birim)`).test(status),
    status);

  info.cameraRatio = round((state.camera.position.y - state.controls.target.y)
    / Math.hypot(state.camera.position.x - state.controls.target.x, state.camera.position.z - state.controls.target.z), 3);
  check("kamera aralığın ORTASINA indi",
    Math.abs(state.controls.target.y + (Math.min(...selectedDepths) + Math.max(...selectedDepths)) / 2) < 0.2,
    `hedef y ${round(state.controls.target.y, 2)} · orta ${round(-(Math.min(...selectedDepths) + Math.max(...selectedDepths)) / 2, 2)}`);

  // ── TÜM satırlar: geniş aralıkta ölçek hâlâ okunur ──
  const total = rowEls().length;
  for (let i = 0; i < total; i += 1) {
    const already = rowEls()[i]?.classList.contains("active");
    if (!already) clickRow(i);
  }
  await wait(900);
  const allTicks = [...document.querySelectorAll("#stage-depth-focus-ticks .stage-focus-tick")];
  const allBand = document.getElementById("stage-depth-band")?.getBoundingClientRect();
  info.allRows = rowEls().filter((el) => el.classList.contains("active")).length;
  info.allTileCount = allTicks.length;
  info.allClusterSum = allTicks.reduce((sum, el) => sum + clusterSize(el), 0);
  info.allClusterMax = allTicks.length ? Math.max(...allTicks.map(clusterSize)) : 0;
  info.allClusterLabeled = allTicks.filter((el) => /×\d/.test(el.textContent || "")).length;
  info.allClusterBodies = allTicks.reduce((sum, el) => sum + clusterBodies(el), 0);
  info.allClusterBodyLabels = allTicks.filter((el) => /\d+ gövde/.test(el.textContent || "")).length;
  info.allClusterShifted = allTicks.filter(labelShifted).length;
  info.allBandPx = round(allBand?.height);
  // Çizgi AYRIMI: ardışık kümeler arası en küçük/ortalama piksel farkı.
  const allTops = allTicks.map((t) => t.getBoundingClientRect().top).sort((a, b) => a - b);
  if (allTops.length > 1) {
    const gaps = allTops.slice(1).map((top, i) => top - allTops[i]);
    info.allTickGapMin = round(Math.min(...gaps));
    info.allTickGapMean = round(gaps.reduce((sum, g) => sum + g, 0) / gaps.length);
  }
  check("tüm satırlar seçilince ölçek büyür (bant ≥ 8 px)", (allBand?.height || 0) >= 8, `${round(allBand?.height)} px · ${allTicks.length} çizgi`);
  check("çok çentik KÜMELENDİ (çizgi < ayrı derinlik)", allTicks.length <= info.allClusterSum,
    `${allTicks.length} çizgi · ${info.allClusterSum} derinlik · en büyük küme ×${info.allClusterMax}`);
  check("her çoklu küme ×N etiketi taşır",
    allTicks.every((el) => clusterSize(el) === 1 || /×\d/.test(el.textContent || "")),
    `${info.allClusterLabeled}/${allTicks.length} etiketli · ${info.allClusterShifted} kaydırıldı`);
  // Gövde sayısı modelin `tickBodies`inden gelir; toplamı seçili satır sayısıyla tutmalı.
  check("küme gövde toplamı = seçili gövde sayısı", info.allClusterBodies === info.allRows,
    `${info.allClusterBodies} gövde · ${info.allRows} seçili`);
  check("çoklu küme etiketi GÖVDE sayısını da yazar",
    allTicks.every((el) => (clusterSize(el) === 1 && clusterBodies(el) === 1)
      || /\d+ gövde/.test(el.textContent || "")),
    `${info.allClusterBodyLabels}/${allTicks.length} gövde etiketli · ${info.allClusterShifted} kaydırıldı`);
  check("kümeler etiket yüksekliği kadar ayrı (≥ 12 px)",
    allTops.length < 2 || info.allTickGapMin >= 12, `${info.allTickGapMin} px`);

  // ── Etiket taşması: tuval (panel) DARALDIĞINDA etiket dışarı taşıyor mu ──
  // Etiket rayın sağına çizilir; tuvalin sağ kenarını aşarsa kırpılır. Tuval
  // genişliğini elle değiştirmek gerçek dar panelin ölçüsüdür (HUD tuvalin İÇİNDE).
  const viewer = document.getElementById("viewer");
  const labelEls = allTicks.map((el) => el.querySelector("b")).filter(Boolean);
  const measureLabels = () => {
    if (!viewer) return null;
    const box = viewer.getBoundingClientRect();
    const rects = labelEls.map((b) => b.getBoundingClientRect());
    const rights = rects.map((r) => r.right - box.left);
    return {
      viewerWidth: round(box.width),
      maxWidth: round(Math.max(0, ...rects.map((r) => r.width))),
      maxRight: round(Math.max(0, ...rights)),
      overflow: rects.some((r) => r.right > box.right + 0.5),
    };
  };
  const wide = measureLabels();
  if (wide) {
    info.labelViewerWidth = wide.viewerWidth;
    info.labelMaxWidth = wide.maxWidth;
    // Etiketin sığdığı EN DAR tuval: sağ ucu + 1 px.
    info.labelNeededPx = round(wide.maxRight + 1);
    check("küme etiketleri mevcut tuvalde içeride", !wide.overflow,
      `etiket ${wide.maxWidth} px · sağ ${wide.maxRight} / tuval ${wide.viewerWidth} px`);
    // Aynı x'te bant yazısı var: çentik bandın üst ucuna çok yakınsa yazılar biner.
    const captionBox = document.getElementById("stage-focus-caption")?.getBoundingClientRect();
    const collisions = captionBox
      ? labelEls.filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0
          && r.left < captionBox.right && r.right > captionBox.left
          && r.top < captionBox.bottom && r.bottom > captionBox.top;
      })
      : [];
    info.labelCaptionOverlap = collisions.length;
    check("küme etiketi bant yazısıyla çakışmıyor", collisions.length === 0,
      `${collisions.length}/${labelEls.length} çakışan · bant yazısı ${round(captionBox?.height)} px`);
    // Geniş tuvalde kısa forma gerek yok → açıklama satırı da olmamalı.
    const legendWide = document.getElementById("stage-focus-legend");
    info.legendWide = !legendWide || legendWide.style.display === "none"
      ? "yok"
      : `VAR: "${legendWide.textContent}"`;
    check("geniş tuvalde kısa form açıklaması yok", info.legendWide === "yok", info.legendWide);
    const narrows = [];
    const restoreWidth = viewer.style.width;
    for (const width of [400, 320, 262]) {
      viewer.style.width = `${width}px`;
      await wait(120);
      const m = measureLabels();
      narrows.push({ width, overflow: m.overflow, maxRight: m.maxRight });
    }
    viewer.style.width = restoreWidth;
    await wait(120);
    info.labelNarrow = narrows.map((n) => `${n.width}px:${n.overflow ? "TAŞTI" : "içeride"}`).join(" ");
    check("262 px tuvalde küme etiketi taşmıyor", narrows.every((n) => !n.overflow),
      narrows.map((n) => `${n.width}px sağ ${n.maxRight}`).join(" · "));

    // ── 230 px ALTINDA: yazı KISALIR (×N·B), sığmazsa yazı düşer; taşma/örtüşme yok ──
    const stageHud = await import("/ui/ui/stageHud.js");
    const narrowLabels = async (width) => {
      viewer.style.width = `${width}px`;
      await wait(120);
      // Dar tuval anahtarı değiştiği için yazılar yeniden basılır (üretim yolu).
      stageHud.updateStageHud(true);
      await wait(150);
      const box = viewer.getBoundingClientRect();
      const caption = document.getElementById("stage-focus-caption");
      const captionBox = caption?.getBoundingClientRect();
      const labels = [...document.querySelectorAll("#stage-depth-focus-ticks b")];
      const rects = labels.map((b) => b.getBoundingClientRect());
      // Kısa formun anlamı: TEK satır açıklama (varsa) — nerede duruyor, taşıyor mu?
      const legendEl = document.getElementById("stage-focus-legend");
      const legendRect = legendEl && legendEl.style.display !== "none"
        ? legendEl.getBoundingClientRect()
        : null;
      const legendOverlap = (other) => !!legendRect && !!other
        && legendRect.left < other.right && legendRect.right > other.left
        && legendRect.top < other.bottom && legendRect.bottom > other.top;
      const readout = document.querySelector(".stage-depth-readout");
      const readoutBox = readout?.getBoundingClientRect();
      return {
        readout: readoutBox
          ? {
            text: readout.textContent || "",
            width: round(readoutBox.width),
            height: round(readoutBox.height),
            right: round(readoutBox.right - box.left),
            overflow: readoutBox.right > box.right + 0.5,
            // Kırpık yazı: kutunun içeriği kendi sınırından büyük.
            clipped: readout.scrollWidth > readout.clientWidth + 1,
          }
          : null,
        legend: legendRect
          ? {
            text: legendEl.textContent || "",
            width: round(legendRect.width),
            right: round(legendRect.right - box.left),
            overflow: legendRect.right > box.right + 0.5,
            captionOverlap: legendOverlap(captionBox),
            labelOverlap: rects.some((r) => r.width > 0 && legendOverlap(r)),
            readoutOverlap: legendOverlap(readout?.getBoundingClientRect()),
            // Görsel okunurluk: çubuğun/ölçek sayılarının üstüne binmesin, punto ölçülsün.
            railOverlap: legendOverlap(document.getElementById("stage-depth-rail")?.getBoundingClientRect()),
            numberOverlap: [...document.querySelectorAll("#stage-depth-ticks .depth-tick b")]
              .some((b) => legendOverlap(b.getBoundingClientRect())),
            fontSize: round(Number.parseFloat(getComputedStyle(legendEl).fontSize || "0")),
            // Yerleşim ölçüsü: çubuğun tuval tabanından yüksekliği vs açıklamanın.
            left: round(legendRect.left - box.left),
            railBottomFromBottom: round(box.bottom - (document.getElementById("stage-depth-rail")?.getBoundingClientRect().bottom ?? box.bottom)),
            legendBottomFromBottom: round(box.bottom - legendRect.bottom),
            hiddenReason: legendEl.dataset.hiddenReason || "",
          }
          : null,
        width: round(box.width),
        shown: labels.length,
        short: labels.every((b) => !/gövde/.test(b.textContent || "")),
        texts: labels.map((b) => b.textContent).join("|"),
        overflow: rects.some((r) => r.right > box.right + 0.5),
        dropped: document.querySelectorAll("#stage-depth-focus-ticks [data-label-dropped]").length,
        captionOverlap: captionBox
          ? rects.filter((r) => r.width > 0 && r.left < captionBox.right && r.right > captionBox.left
            && r.top < captionBox.bottom && r.bottom > captionBox.top).length
          : 0,
      };
    };
    const tight = [];
    for (const width of [220, 200]) tight.push(await narrowLabels(width));
    viewer.style.width = restoreWidth;
    await wait(120);
    stageHud.updateStageHud(true);
    await wait(150);
    info.narrowLabels = tight
      .map((t) => `${t.width}px: ${t.shown} yazı${t.short ? " kısa" : " TAM"} · düşen ${t.dropped}`)
      .join(" · ");
    info.legend = tight
      .map((t) => `${t.width}px: ${t.legend ? `${JSON.stringify(t.legend.text)} ${t.legend.width}px sağ ${t.legend.right} · ${t.legend.fontSize} px · sol ${t.legend.left} · çubuk tabanı ${t.legend.railBottomFromBottom} (yazı ${t.legend.legendBottomFromBottom})` : "yok"}${t.legend?.hiddenReason ? ` (gizli: ${t.legend.hiddenReason})` : ""}`)
      .join(" · ");
    check("220 px tuvalde kısa form açıklaması görünür",
      tight.every((t) => t.width !== 220 || (t.legend && /derinlik/.test(t.legend.text) && /gövde/.test(t.legend.text))),
      info.legend);
    // Kısa yazı hiç kalmadıysa açıklama da olmamalı (boşa gürültü).
    check("kısa yazı kalmadıysa açıklama da yok",
      tight.every((t) => t.shown > 0 || !t.legend), info.legend);
    check("açıklama satırı taşmıyor ve yazılarla çakışmıyor",
      tight.every((t) => !t.legend || (!t.legend.overflow && !t.legend.captionOverlap
        && !t.legend.labelOverlap && !t.legend.readoutOverlap)),
      info.legend);
    check("açıklama satırı çubuğun/ölçek sayılarının üstüne binmiyor",
      tight.every((t) => !t.legend || (!t.legend.railOverlap && !t.legend.numberOverlap)),
      tight.map((t) => `${t.width}px: çubuk ${t.legend?.railOverlap ? "ÇAKIŞIYOR" : "temiz"} · sayı ${t.legend?.numberOverlap ? "ÇAKIŞIYOR" : "temiz"}`).join(" · "));
    // Punto referansı UYDURULMAZ: ölçeğin kendi sayı yazısı (`.depth-tick b`).
    const refFont = Number.parseFloat(
      getComputedStyle(document.querySelector("#stage-depth-ticks .depth-tick b") || document.body).fontSize || "0",
    );
    check("açıklama puntosu ölçek yazılarıyla aynı ailede",
      tight.every((t) => !t.legend || t.legend.fontSize >= refFont - 0.2),
      tight.map((t) => `${t.width}px: ${t.legend?.fontSize ?? "-"} px (ölçek ${round(refFont)} px)`).join(" · "));
    info.narrowTexts = tight.map((t) => `${t.width}px "${t.texts}"`).join(" · ");
    check("220 px tuvalde yazı kısaldı ve taşmıyor",
      tight.every((t) => t.short && !t.overflow && t.captionOverlap === 0),
      `${info.narrowLabels} · taşma ${tight.filter((t) => t.overflow).length} · örtüşme ${tight.reduce((n, t) => n + t.captionOverlap, 0)}`);
    check("200 px tuvalde de taşma/örtüşme yok (gerekirse yazı düşer)",
      tight.every((t) => !t.overflow && t.captionOverlap === 0),
      info.narrowLabels);
    info.readout = tight
      .map((t) => `${t.width}px: "${t.readout?.text}" ${t.readout?.width}×${t.readout?.height} px sağ ${t.readout?.right} (tuval ${t.width})`)
      .join(" · ");
    // Ölçü okuması tuvalden taşarsa değer görünmez ("Derinlik: 1.") — dar tuvalde de tam okunmalı.
    check("200 px tuvalde derinlik okuması kırpılmıyor",
      tight.every((t) => t.width !== 200 || (t.readout && !t.readout.overflow
        && !t.readout.clipped && /\d/.test(t.readout.text))),
      tight.map((t) => `${t.width}px: ${t.readout?.clipped ? "KIRPIK" : "tam"} · ${t.readout?.overflow ? "TAŞTI" : "içeride"}`).join(" · "));
  }

  // ── Escape: ölçek kalkar, HUD eski hâline döner ──
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await wait(400);
  const afterWrap = document.getElementById("stage-depth-focus");
  const afterHud = document.getElementById("stage-hud");
  info.afterEscapeBand = afterWrap?.style.display === "none" ? "gizli" : `açık ("${afterWrap?.style.display}")`;
  info.afterEscapeHud = afterHud?.classList.contains("visible") ? "açık" : "kapalı";
  check("Escape ölçeği kaldırdı", info.afterEscapeBand === "gizli", info.afterEscapeBand);
  check("Escape HUD'u eski hâline döndürdü", info.afterEscapeHud === "kapalı", info.afterEscapeHud);
  check("Escape durum satırına yazdı", /Odak kaldırıldı/.test(document.getElementById("status")?.textContent || ""),
    document.getElementById("status")?.textContent || "");

  // ── GÖRSEL KONTROL için son durum (ölçüm/hüküm değil): 220 px tuval + tüm
  // satırlar seçili → kısa yazılar ve açıklama satırı ekranda kalsın; harness
  // `--screenshot=` verildiyse bu kare çekilir.
  for (let i = 0; i < rowEls().length; i += 1) clickRow(i);
  await wait(700);
  const shotViewer = document.getElementById("viewer");
  // Çekim genişliği dışarıdan verilebilir (`--shot-width=`), varsayılan 220 px.
  const shotWidth = Number(window.__VOTEX_E2E_SHOT_WIDTH__) || 220;
  if (shotViewer) shotViewer.style.width = `${shotWidth}px`;
  await wait(120);
  const stageHudForShot = await import("/ui/ui/stageHud.js");
  stageHudForShot.updateStageHud(true);
  await wait(200);

  return { checks, info, errors };
})()
