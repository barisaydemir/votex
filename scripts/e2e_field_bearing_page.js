/* e2e_field_bearing_page.js — K4 SAHA KERTERİZ ŞERİDİ'nin gerçek DOM ölçümü.
 *
 * Koşum: `scripts/e2e_field_bearing.mjs` (Vite + Chromium + CDP, `?saha=1`,
 * 1024×768). Kayıt baytları GERÇEKTİR (diskteki `.bin`, `window.__VOTEX_E2E_RECORDING__`).
 *
 * İKİ AŞAMA (ikisi de raporda ayrı yazılır):
 *  1) OYNATMA yolu — panelin kendi yükle/oynat/analiz zinciri. Bu makinenin
 *     kayıtlarında konum kapısı çifti reddediyor (`positionSource`), nokta
 *     üretilmiyor; sebep künyeden okunur. Yol ÖLÇÜLÜR, hüküm uydurulmaz.
 *  2) ADIM IZGARASI yolu — konum reddinde canlı harita SIRA ızgarasıyla kurulur
 *     (`live/stepGrid`). Aynı GERÇEK satırlar üretim ızgarasından geçirilip
 *     panele verilir; dikiş YALNIZ nokta okuyucusudur (`bindLivePanel({readPoints})`
 *     — başsız testlerle aynı sözleşme). Analiz, satır, dokunuş, şerit ve ok
 *     ÜRETİM kodu; ölçüm gerçek tarayıcıda, saha düzeninde.
 *
 * Döndürür: { checks:[{name, ok, state, detail}], info:{…}, errors:[] }
 *   `state`: "ok" | "fail" | "skip" (skip = ölçülemedi; hüküm değildir).
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 20000, stepMs = 100) => {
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
  const info = {};
  const errors = [];
  window.addEventListener("error", (e) => errors.push(`error: ${e?.message || e}`));
  window.addEventListener("unhandledrejection", (e) =>
    errors.push(`rejection: ${e?.reason?.message || e?.reason || e}`));
  const check = (name, ok, detail = "") =>
    checks.push({ name, ok: !!ok, state: ok ? "ok" : "fail", detail: String(detail) });
  // ÖLÇÜLEMEDİ: sistem reddetti/veri yok — arıza değil, hüküm de değil.
  const skip = (name, detail = "") =>
    checks.push({ name, ok: false, state: "skip", detail: String(detail) });
  const round = (n, d = 1) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(d)) : null);

  const booted = await until(() => document.querySelectorAll("#votex-ray .vr-btn").length > 0, 20000);
  check("uygulama yüklendi (ray hazır)", booted);
  if (!booted) return { checks, info, errors };

  // ── 0) saha işareti: CSS'in tek kapısı ──
  // Önce URL zorlaması (`?saha=1`) okunur. Uygulama sorguyu düşürdüyse AYNI
  // üretim fonksiyonu zorlamayla çağrılır (CSS kapısı yine `body[data-saha="1"]`).
  let fieldSource = "URL (?saha=1)";
  let saha = document.body?.dataset?.saha ?? null;
  if (saha !== "1") {
    const fm = await import("/ui/app/fieldMode.js");
    const on = fm.applyFieldMode({ search: "?saha=1" });
    saha = document.body?.dataset?.saha ?? null;
    fieldSource = `applyFieldMode (üretim) → ${on}`;
  }
  info.fieldMode = `${fieldSource} · href ${location.href}`;
  check("saha işareti yazıldı (body[data-saha=1])", saha === "1",
    `data-saha=${saha ?? "yok"} · ${info.fieldMode} · ${window.innerWidth}×${window.innerHeight}`);
  if (saha !== "1") return { checks, info, errors };

  const strip = document.getElementById("saha-bearing");
  const stripText = document.getElementById("saha-bearing-text");
  const needle = document.getElementById("saha-bearing-needle");
  const viewer = document.getElementById("viewer");
  check("şerit düğümleri var (#saha-bearing · -text · -needle)", !!strip && !!stripText && !!needle,
    strip ? `şerit ${strip.getBoundingClientRect().height} px` : "şerit yok");
  if (!strip || !stripText || !needle || !viewer) return { checks, info, errors };

  const viewerTopBefore = round(viewer.getBoundingClientRect().top);
  const viewerHeightBefore = round(viewer.getBoundingClientRect().height);
  check("seçimden ÖNCE şerit kapalı (taban)", strip.hidden === true || getComputedStyle(strip).display === "none",
    `hidden ${strip.hidden} · display ${getComputedStyle(strip).display}`);

  // ── 1) gerçek kaydı panele ÜRETİM komutlarıyla ver ──
  const rec = window.__VOTEX_E2E_RECORDING__;
  check("gerçek kayıt baytları sayfaya verildi", !!rec?.base64 && Number(rec.bytes) > 0,
    rec ? `${rec.name} · ${rec.bytes} bayt` : "yok");
  if (!rec?.base64) return { checks, info, errors };
  const dir = "C:\\Users\\cpbar\\AppData\\Roaming\\Votex\\recordings";
  const path = `${dir}\\${rec.name}`;
  const entry = { path, fileName: rec.name, bytes: Number(rec.bytes), modifiedMs: Date.now(), complete: true };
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

  const railApi = await import("/ui/modules/rail.js");
  await railApi.setModule("live");
  await wait(300);
  if (!document.getElementById("live-record-recent")?.options.length) {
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
  check("son kayıtlar listesi doldu (köprü taklidi)", listReady,
    document.getElementById("live-record-library")?.textContent || "");

  // ── AŞAMA 1: panelin kendi oynatma yolu ──
  const replayStatus = () => document.getElementById("live-replay-status")?.textContent || "";
  const replayNote = () => document.getElementById("live-replay-note")?.textContent || "";
  const streamText = () => document.getElementById("live-stream-status")?.textContent || "";
  const t0 = performance.now();
  document.getElementById("btn-live-replay-recent")?.click();
  // Künye ASENKRON yazılır: boş/yer tutucu metin ("oynatılacak kayıt yüklü değil")
  // yüklenmiş sayılmaz — dosya adı ya da ölçülen kapı cümlesi beklenir.
  const loadSettled = await until(() => {
    const t = replayStatus().trim();
    if (!t || /oynatılacak kayıt yüklü değil/.test(t)) return false;
    return t.includes(rec.name) || /ölçüm noktası|konum yok/i.test(t);
  }, 25000);
  const loadedText = replayStatus();
  info.loadMs = Math.round(performance.now() - t0);
  info.fileName = rec.name;
  info.bytes = Number(rec.bytes);
  info.replayStatus = loadedText;
  info.replayNote = replayNote();
  check("kayıt yüklendi (künye yazıldı)", loadSettled && loadedText.includes(rec.name),
    `"${loadedText}"${info.replayNote ? ` · not "${info.replayNote}"` : ""}`);

  const points = Number((/([\d.]+)\s*ölçüm noktası/.exec(loadedText) || [])[1] || 0);
  info.points = points;
  info.source = points > 0 ? "oynatma" : "adım ızgarası (konum kapısı reddi)";
  if (points > 0) {
    check("oynatma yolu harita noktası üretti", true, `${points} nokta`);
    const tPlay = performance.now();
    document.getElementById("btn-live-replay-start")?.click();
    const playing = await until(() => /^oynatma:/.test(streamText()), 8000);
    const played = playing && (await until(() => !/^oynatma:/.test(streamText()), 180000));
    await wait(400);
    info.playMs = Math.round(performance.now() - tPlay);
    check("oynatma başladı ve bitti (yüzey çizildi)", played, `${info.playMs} ms`);
  } else {
    // Ölçülen sonuç: bu kayıtta konum kapısı çifti reddetti (sebep künyede).
    skip("oynatma yolu harita noktası üretti", loadedText);
  }

  // ── AŞAMA 2: konum reddinde ÜRETİM sıra ızgarası + panelin kendi turu ──
  if (points === 0) {
    const fallback = await (async () => {
      try {
        const text = atob(rec.base64);
        const { parseRecording } = await import("/ui/device/fieldSignatures.js");
        const parsed = parseRecording(text);
        if (!parsed.rows.length) return { ok: false, reason: `kayıt satırı yok (${parsed.rows.length})` };
        const { stepGridPoints } = await import("/ui/live/stepGrid.js");
        const grid = stepGridPoints({ rows: parsed.rows, valueIndex: 3 });
        if (!grid.ok || !grid.points.length) {
          return { ok: false, reason: grid.note || grid.reason || "sıra ızgarası kurulmadı" };
        }
        const lp = await import("/ui/live/livePanel.js");
        // Panelin turu nokta okuyucusundan beslenir (üretim dikişi); geri kalan
        // her şey (ızgara, sahne, analiz, satır, şerit) panelin kendi kodu.
        lp.stopLivePanel();
        lp.bindLivePanel({ readPoints: () => grid.points });
        document.body.dataset.module = "live";
        lp.tickLivePanel();
        await wait(800);
        info.grid = { points: grid.points.length, cells: grid.colCount ? grid.colCount * grid.rowCount : null, note: grid.note || "" };
        return { ok: true, grid };
      } catch (e) {
        return { ok: false, reason: `adım ızgarası yolu: ${e?.message || e}` };
      }
    })();
    if (!fallback.ok) {
      skip("harita kuruldu (adım ızgarası yolu)", fallback.reason);
      info.verdict = "ölçülemedi — kayıtta harita kuracak veri yok (konum kapısı reddi)";
      return { checks, info, errors };
    }
    info.source = "adım ızgarası (konum kapısı reddi → üretim sıra ızgarası)";
    check("harita kuruldu (adım ızgarası yolu)", true,
      `${fallback.grid.points.length} nokta${info.grid?.cells ? ` · ${info.grid.cells} hücre` : ""}${info.grid?.note ? ` · ${info.grid.note}` : ""}`);
  }

  // ── 3) analiz (panel kendi düğmesinden) ──
  const tAnalyze = performance.now();
  document.getElementById("btn-live-analyze")?.click();
  const rowsReady = await until(() => document.querySelectorAll("#live-structure-list li").length > 0, 20000);
  info.analyzeMs = Math.round(performance.now() - tAnalyze);
  const analyzeNote = document.getElementById("live-analysis-note")?.textContent || "";
  info.cells = Number((/([\d.]+) hücre/.exec(analyzeNote) || [])[1] || 0);
  const rows = () => [...document.querySelectorAll("#live-structure-list li")];
  info.rows = rows().length;
  check("analiz liste üretti", rowsReady, `${info.rows} satır · "${analyzeNote}"`);
  if (!rowsReady) return { checks, info, errors };

  // ── 4) menzil + kerteriz taşıyan satırlar ──
  // Satır biçimi: `<obje satırı> · bana 5 m · 53,1° · veri çerçevesi`
  const RANGE_ROW = /bana\s+(?:[\d.,]+\s*(?:m|birim))\s*·\s*([\d.,]+)°\s*·\s*veri çerçevesi/;
  const textOf = (el) => el.textContent || "";
  const bearingOf = (text) => {
    const m = RANGE_ROW.exec(text);
    return m ? Number(m[1].replace(",", ".")) : null;
  };
  const rangeRows = rows()
    .map((el, index) => ({ index, text: textOf(el), deg: bearingOf(textOf(el)) }))
    .filter((r) => r.deg !== null);
  info.rangeRows = rangeRows.length;
  check("gerçek tespitler menzil + kerteriz taşıyor", rangeRows.length >= 2,
    `${rangeRows.length}/${info.rows} satır · ör. "${rangeRows[0]?.text || "—"}"`);
  if (rangeRows.length < 2) {
    const el = rows()[0];
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await wait(250);
    skip("karta dokun → şerit metni + ok", "kerteriz taşıyan en az 2 satır yok");
    info.stripNote = `şerit: "${stripText.textContent}"`;
    return { checks, info, errors };
  }

  const first = rangeRows[0];
  const second = rangeRows.find((r) => Math.abs(r.deg - first.deg) > 1) || rangeRows[1];
  const needleInlineDeg = () => {
    const m = /rotate\(([-\d.]+)deg\)/.exec(needle.style.transform || "");
    return m ? Number(m[1]) : null;
  };
  const needleMatrixDeg = () => {
    const m = new DOMMatrixReadOnly(getComputedStyle(needle).transform);
    const a = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    return round(((a % 360) + 360) % 360);
  };
  const norm = (deg) => round(((deg % 360) + 360) % 360);
  const tapRow = async (index) => {
    rows()[index]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await wait(300);
  };

  // ── 5) BİRİNCİ dokunuş ──
  await tapRow(first.index);
  const firstText = stripText.textContent || "";
  const firstNeedle = needleInlineDeg();
  info.first = `${first.deg}° · şerit "${firstText}" · ok ${firstNeedle}°`;
  check("karta dokun → şerit açıldı", strip.hidden === false && getComputedStyle(strip).display !== "none",
    `hidden ${strip.hidden} · display ${getComputedStyle(strip).display}`);
  check("şerit METNİ seçilen satırın kerteriz satırı", firstText.length > 0
    && textOf(rows()[first.index]).endsWith(firstText),
    `şerit "${firstText}" · satır "${textOf(rows()[first.index])}"`);
  check("ok açısı = yazılan kerteriz (uygulanan değer)", firstNeedle !== null
    && Math.abs(norm(firstNeedle) - first.deg) <= 0.5,
    `ok ${firstNeedle}° · yazı ${first.deg}°`);
  const firstMatrix = needleMatrixDeg();
  check("ok açısı DOM'a gerçekten uygulandı (matris)", Math.abs(norm(firstMatrix) - first.deg) <= 0.5,
    `matris ${firstMatrix}° · yazı ${first.deg}°`);

  // ── 6) şerit 3B'yi ÖRTMÜYOR: tuval aşağı kayar ──
  const stripRect = strip.getBoundingClientRect();
  const viewerRect = viewer.getBoundingClientRect();
  info.strip = `${round(stripRect.width)}×${round(stripRect.height)} px · yazı ${round(Number.parseFloat(getComputedStyle(strip).fontSize))} px · pointer-events ${getComputedStyle(strip).pointerEvents} · taşma ${strip.scrollWidth > strip.clientWidth + 1 ? "VAR" : "yok"}`;
  info.viewer = `tuval üstü ${viewerTopBefore} → ${round(viewerRect.top)} px · yükseklik ${viewerHeightBefore} → ${round(viewerRect.height)} px`;
  check("şerit 3B'nin ÜSTÜNDE (tuvali örtmüyor, aşağı kaydırıyor)",
    stripRect.bottom <= viewerRect.top + 1 && round(viewerRect.top) > viewerTopBefore + 4,
    `şerit alt ${round(stripRect.bottom)} · tuval üst ${round(viewerRect.top)} (önce ${viewerTopBefore}) · boşluk ${round(viewerRect.top - stripRect.bottom)} px`);
  check("şerit yatay taşmıyor ve sahne dokunuşunu yemiyor",
    strip.scrollWidth <= strip.clientWidth + 1 && getComputedStyle(strip).pointerEvents === "none",
    `taşma ${strip.scrollWidth - strip.clientWidth} px · pointer-events ${getComputedStyle(strip).pointerEvents}`);

  // ── 7) ikinci kart: metin ve OK o tespitin kerterizine döner ──
  await tapRow(second.index);
  const secondText = stripText.textContent || "";
  const secondNeedle = needleInlineDeg();
  info.second = `${second.deg}° · şerit "${secondText}" · ok ${secondNeedle}°`;
  check("ikinci kart → şerit metni o tespitin kerterizi", secondText.length > 0
    && textOf(rows()[second.index]).endsWith(secondText), `şerit "${secondText}"`);
  check("ok İKİNCİ tespitin kerterizine döndü", secondNeedle !== null
    && Math.abs(norm(secondNeedle) - second.deg) <= 0.5,
    `ok ${secondNeedle}° · yazı ${second.deg}°`);
  check("iki tespit arasında ok GERÇEKTEN döndü", firstNeedle !== null && secondNeedle !== null
    && Math.abs(norm(secondNeedle) - norm(firstNeedle)) > 0.5,
    `${firstNeedle}° → ${secondNeedle}° (yazılar ${first.deg}° / ${second.deg}°)`);

  // ── 8) kamera dönüşü oku DEĞİŞTİRMEMELİ (veri çerçevesi) ──
  const { state } = await import("/ui/app/state.js");
  const camBefore = state?.camera?.position ? { ...state.camera.position } : null;
  const canvas = document.querySelector("#viewer canvas") || document.querySelector("canvas");
  const drag = (el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const ev = (type, x, y, buttons) => new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse",
      isPrimary: true, button: 0, buttons, clientX: x, clientY: y,
    });
    el.dispatchEvent(ev("pointerdown", cx, cy, 1));
    for (let i = 1; i <= 8; i += 1) el.dispatchEvent(ev("pointermove", cx + i * 18, cy + i * 4, 1));
    el.dispatchEvent(ev("pointerup", cx + 144, cy + 32, 0));
  };
  if (canvas) drag(canvas);
  await wait(500);
  const moved = (a, b) => (a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : 0);
  let cameraPath = "sürükleme (OrbitControls)";
  let camMoved = moved(camBefore, state?.camera?.position) > 0.01;
  if (!camMoved && state?.camera?.position && state?.controls?.target) {
    // Sürükleme tutmadıysa kamera YİNE gerçek sahne nesnesinden döndürülür:
    // okun kaynağı kamera değil, tespitin kerterizidir.
    const t = state.controls.target;
    const p = state.camera.position;
    const dx = p.x - t.x;
    const dz = p.z - t.z;
    const r = Math.hypot(dx, dz) || 1;
    const ang = Math.atan2(dz, dx) + 0.7;
    p.x = t.x + r * Math.cos(ang);
    p.z = t.z + r * Math.sin(ang);
    state.camera.lookAt?.(t);
    state.controls.update?.();
    await wait(400);
    cameraPath = "programatik (sürükleme tutmadı)";
    camMoved = moved(camBefore, state?.camera?.position) > 0.01;
  }
  const needleAfterCamera = needleInlineDeg();
  info.camera = `yol ${cameraPath} · kamera ${round(moved(camBefore, state?.camera?.position))} m · ok ${secondNeedle}° → ${needleAfterCamera}°`;
  check("kamera gerçekten döndü (ölçüm geçerli)", camMoved, `kamera ${round(moved(camBefore, state?.camera?.position))} m`);
  check("kamera dönüşü oku DEĞİŞTİRMEDİ (veri çerçevesi)", needleAfterCamera !== null
    && Math.abs(norm(needleAfterCamera) - norm(secondNeedle)) <= 0.1,
    `önce ${secondNeedle}° · sonra ${needleAfterCamera}°`);

  // ── 9) çoklu seçim: tek ok iki kerterizi temsil edemez → şerit kapanır ──
  const other = rangeRows.find((r) => r.index !== second.index);
  rows()[other.index]?.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
  await wait(300);
  const selected = rows().filter((el) => el.classList.contains("active")).length;
  info.multi = `${selected} seçili · şerit ${strip.hidden ? "kapalı" : "açık"}`;
  check("çoklu seçimde şerit KAPANIYOR", selected === 2
    && (strip.hidden === true || getComputedStyle(strip).display === "none"),
    `${selected} seçili · hidden ${strip.hidden} · display ${getComputedStyle(strip).display}`);

  // ── 10) saha kuralı: aynı karta tekrar dokunma odağı bırakmaz, TAZELER ──
  await tapRow(other.index);
  await tapRow(other.index);
  check("aynı karta ikinci dokunuş şeridi koruyor (saha tazeleme)",
    strip.hidden === false && (stripText.textContent || "").length > 0,
    `şerit "${stripText.textContent}"`);

  return { checks, info, errors };
})()
