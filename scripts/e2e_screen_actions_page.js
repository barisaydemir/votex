/* e2e_screen_actions_page.js — ORTAK EYLEM ÇUBUĞU: 3 ekran × 4 eylem EKRAN ölçümü.
 *
 * KOŞUM: `scripts/e2e_screen_actions.mjs` — YAYINLANMIŞ derlemeyi (`dist/`) kendi
 * statik sunucusundan açar (vite dev DEĞİL), gerçek Chromium/CDP ile bu betiği
 * sayfa içinde koşturur.
 *
 * Neden kaynak modül İÇE AKTARILMAZ: geliştirme sunucusunda `import("/ui/…")`
 * HMR damgalı ikinci bir modül örneği alabiliyordu (0.4.824'te ölçüldü: radar
 * "Analiz et" boş sahne görüp "ölçüm yok" dedi). Bu betik yalnız DOM'u okur ve
 * üretimin KENDİ sınama kapısını kullanır:
 *   • `__votexFeedDeviceRow(text)`  → `feedDevicePayload` (gerçek `.bin` satırı)
 *   • köprü taklidi (`get_app_version` vb.) sayfa yüklenmeden eklenir (sunucu).
 *
 * Ölçülen: her hücre TIKLANIR ve kullanıcının GÖRDÜĞÜ satır okunur
 * (`#live-refit-note` · `#live-stream-status` · `#live-analysis-note` ·
 * `#live-capture-note` · `#status` · `#recording-status`). Hüküm: satır boş
 * DEĞİL ve beklenen cümleyi taşıyor. Radar "Analiz et" için beklenen metin
 * TAM "Analiz koştu" — gerekçe dalı bu hücrede kabul edilmez.
 *
 * Döndürür: { checks:[{cell, ok, text, expect}], info:{…}, errors:[] }
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 20000, stepMs = 120) => {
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

  const text = (id) => (document.getElementById(id)?.textContent || "").trim();
  /** Hücreyi tıkla, köprü sözü çözülsün diye bekle, satırı oku. */
  const cell = async (screen, action, id, buttonId, expect, { settleMs = 450, waitFor = null } = {}) => {
    const button = document.getElementById(buttonId);
    if (!button) {
      checks.push({ cell: `${screen} · ${action}`, ok: false, text: "(düğme yok)", expect: String(expect) });
      return "";
    }
    // `disabled` düğme tıklama olayı YAYMAZ — basılmadıysa bunu yaz (uydurma yok).
    if (button.disabled) {
      checks.push({ cell: `${screen} · ${action}`, ok: false, text: "(düğme kapalı)", expect: String(expect) });
      return "";
    }
    button.click();
    // Köprü/olay sözü çözülmeden okumak BAYAT satır yazar — beklenen metni bekle.
    if (waitFor) await until(() => waitFor.test(text(id)), 8000);
    // settleMs 0 = SÖZDİZİMSEL okuma: `await wait(0)` bile bir sonraki turun
    // satırı ezmesine yetiyor (ölçüldü: Temizle satırı haritaya dönüyordu).
    if (settleMs > 0) await wait(settleMs);
    const shown = text(id);
    checks.push({ cell: `${screen} · ${action}`, ok: expect.test(shown), text: shown, expect: String(expect) });
    return shown;
  };

  const booted = await until(() => document.querySelectorAll("#votex-ray .vr-btn").length > 0, 30000);
  if (!booted) return { checks, info, errors: [...errors, "uygulama yüklenmedi (ray yok)"] };
  // SÜRÜM ETİKETİ: başlığı `startUpdateMonitor` yazar (köprü sözü çözülünce).
  // Erken okumak "—" yakalar (ölçüldü) — yazılana kadar bekle, sonra oku.
  const versionShown = await until(() => /\d+\.\d+\.\d+/.test(text("app-version-label")), 20000);
  info.version = text("app-version-label");
  info.versionShown = versionShown;
  info.href = location.href;
  info.diag = {
    tauri: typeof window.__TAURI_INTERNALS__,
    feedFlag: window.__VOTEX_TEST_FEED__ === true,
    title: document.title,
    invokeSrc: String(window.__TAURI_INTERNALS__?.invoke ?? "").slice(0, 70),
    calls: window.__VOTEX_E2E_BRIDGE__?.calls?.slice(0, 12) ?? null,
  };

  // ── GERÇEK KAYIT SATIRLARI → panelin kendi çözücüsü (sınama kapısı) ──
  const rec = await (await fetch("/__e2e/recording.json", { cache: "no-store" })).json();
  info.recording = rec?.name ? `${rec.name} · ${rec.bytes} bayt` : "yok";
  if (!rec?.base64) return { checks, info, errors: [...errors, "gerçek kayıt baytları sunucudan gelmedi"] };
  const feedReady = await until(() => typeof window.__votexFeedDeviceRow === "function", 15000);
  if (!feedReady) return { checks, info, errors: [...errors, "__votexFeedDeviceRow yok (sınama kapısı kurulmadı)"] };
  // CİHAZ BAĞLANTISI ÖNCE: panelin canlı yolu `deviceSession.link().connected`
  // kapısından geçer; oturumu DIŞARIDAN yazmak yerine uygulamanın KENDİ
  // tara→seç→bağlan akışı sürülür (köprü komutları taklit).
  document.getElementById("btn-bt-scan")?.click();
  const listed = await until(() => {
    const list = document.getElementById("bt-device-list");
    return !!list && [...list.options].some((o) => o.value);
  }, 15000);
  const list = document.getElementById("bt-device-list");
  if (listed && list) {
    list.value = [...list.options].find((o) => o.value)?.value || "";
    list.dispatchEvent(new Event("change", { bubbles: true }));
  }
  document.getElementById("btn-bt-connect")?.click();
  const linked = await until(() => /^Bağlı/.test(text("bt-link-status")), 20000);
  info.link = { listed, linked, status: text("bt-link-status") };
  if (!linked) return { checks, info, errors: [...errors, `cihaz bağlanamadı: ${text("bt-link-status")}`] };
  await wait(400);

  /** Ray sekmesini gerçek düğmesinden seç (data-mod). */
  const rail = (name) => {
    document.querySelector(`#votex-ray .vr-btn[data-mod="${name}"]`)?.click();
  };

  // ANALİZ RİTMİ SABİT: eş zamanlı analiz AÇIK kalırsa satırlar dolarken
  // kendiliğinden 2,5 sn'de bir analiz koşar ve sayılar koşumlar arasında
  // oynar (ölçüldü). Ölçümün çıktısı KARARLI olsun diye operatörün kendi
  // seçeneği kapatılır; her hücre kendi düğmesiyle analiz eder.
  rail("live");
  await wait(700);
  const autoBox = document.getElementById("live-auto-analyze");
  if (autoBox?.checked) {
    autoBox.checked = false;
    autoBox.dispatchEvent(new Event("change", { bubbles: true }));
  }
  info.autoAnalyze = autoBox ? autoBox.checked : null;

  const raw = atob(rec.base64);
  const rows = raw.split(/\r?\n/).filter((line) => line.trim());
  info.rows = rows.length;
  let fed = 0;
  // TOPLU BESLEME: satır sonu şart (çözücü `\n` görmeden satırı tamamlamaz).
  // Tek tek çağırmak 33 bin satırda 180 sn'lik değerlendirme bütçesini aşıyordu
  // (ölçüldü) — çözücü zaten çok satırlı yığını işler, aynı yol, daha az tur.
  // TEK SEFERDE, SÖZDİZİMSEL: `await` verilirse 250 ms'lik panel turu satırlar
  // dolarken çizim yapar ve ızgara ilk turun KISMİ verisinden donar → koşumlar
  // arasında hücre sayısı oynar (ölçüldü: 4624 ↔ 9025 hücre). Söz dizimsel
  // beslemede hiçbir tur araya giremez; ızgara TAM veriden kurulur.
  const CHUNK = 250;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK).map((line) => `${line}\n`).join("");
    if (window.__votexFeedDeviceRow(batch) > 0) fed += Math.min(CHUNK, rows.length - i);
  }
  await wait(50);
  info.feed = { rows: rows.length, fed };
  // HAT TEŞHİSİ: satırlar çözücüye ulaştı mı, sahne kaç nokta gördü (üretimin
  // kendi sınama kapısı `__votexSurfaceDiag` — metin üretmez, nesne döndürür).
  const diag = (() => { try { return window.__votexSurfaceDiag?.() ?? null; } catch { return null; } })();
  info.feedDiag = {
    surface: diag ? { livePoints: diag.livePoints, liveCount: diag.liveCount, source: diag.source, gridRes: diag.gridRes } : null,
    stream: text("live-stream-status"),
    link: text("bt-link-status"),
    dump: text("live-dump-status").slice(0, 120),
    manualInvoke: await (async () => {
      try { return await window.__TAURI_INTERNALS__.invoke("get_app_version"); } catch (e) { return `hata: ${e?.message || e}`; }
    })(),
    callsAfterManual: window.__VOTEX_E2E_BRIDGE__?.calls?.length ?? null,
    versionDataset: document.documentElement.dataset.votexVersion ?? null,
  };

  // ── 1) CANLI 3D — sahne PANELİN kendi cihaz hattından dolar ──
  rail("live");
  await wait(600);
  const drawn = await until(() => /canlı: [\d.]+ nokta/.test(text("live-stream-status")), 45000);
  const pointsOf = (line) => Number((/([\d.]+)(?=\s*nokta)/.exec(line) || [])[1] || 0);
  info.map = { points: pointsOf(text("live-stream-status")), cells: 0 };
  checks.push({ cell: "önkoşul · CANLI harita", ok: drawn, text: text("live-stream-status"), expect: "canlı: N nokta" });
  if (!drawn) return { checks, info, errors };

  // SAHNE ÇİZİLDİKTEN SONRA hat kesilir (cihaz çıkarılmış gibi). Tazelik satırı
  // "cihaz sessiz (N sn)" duvar saati sayacı taşır → bağlı kalsaydı analiz
  // satırı koşumdan koşuma oynardı (ölçüldü: 8.6 sn ↔ 8.2 sn). Bağlantı
  // kesilince satır "bayat: bağlantı koptu" olur (deterministik); sahne
  // KORUNUR çünkü noktalar oturumda durur — çizimden ÖNCE kesmek sahneyi boş
  // bırakıyordu (ölçüldü: "adım algılanmadı (0)").
  document.getElementById("btn-bt-disconnect")?.click();
  const linkClosed = await until(() => /^Bağlı değil/.test(text("bt-link-status")), 12000);
  await wait(400);
  const keptAfterClose = /canlı: [\d.]+ nokta/.test(text("live-stream-status"));
  info.link = { ...(info.link || {}), closedAfterDraw: linkClosed, sceneKept: keptAfterClose };
  if (!linkClosed || !keptAfterClose) {
    return { checks, info, errors: [...errors, `bağlantı sonrası sahne korunmadı (bağlı değil: ${linkClosed}, nokta: ${keptAfterClose})`] };
  }

  await cell("CANLI 3D", "Analiz et", "live-analysis-note", "btn-live-analyze", /analiz: \d+ hücre/);
  info.map.cells = Number((/([\d.]+) hücre/.exec(text("live-analysis-note")) || [])[1] || 0);
  await cell("CANLI 3D", "Sığdır", "live-refit-note", "btn-live-refit", /^Kadraj kuruldu · [\d.]+ nokta$/);
  await cell("CANLI 3D", "CSV", "live-capture-note", "btn-live-capture-csv", /yazıldı \(CSV\)|dışa aktarılmadı|yalnız masaüstü/);

  // ── 2) 3D RADAR (gerçek sekme) — sahne DOLU (hat akmaya devam ediyor) ──
  rail("radar");
  await wait(600);
  const radarReady = await until(() => /canlı: [\d.]+ nokta/.test(text("live-stream-status")), 20000);
  checks.push({ cell: "önkoşul · RADAR harita", ok: radarReady, text: text("live-stream-status"), expect: "canlı: N nokta" });
  if (!radarReady) return { checks, info, errors };
  await cell("3D RADAR", "Sığdır", "status", "radar-fit", /^Kadraj (kuruldu|kurulmadı)/);
  await cell("3D RADAR", "Analiz et", "status", "radar-action-analyze", /^Analiz koştu$/, { settleMs: 900, waitFor: /^Analiz/ });
  await cell("3D RADAR", "CSV", "status", "radar-action-csv", /yazıldı \(CSV\)|dışa aktarılmadı|yalnız masaüstü/, { settleMs: 900, waitFor: /\(CSV\)|aktarılmadı|masaüstü/ });

  // ── 3) KAYIT ANALİZİ (panel kendi dosya girişi — gerçek baytlar) ──
  rail("recording");
  await wait(500);
  const input = document.getElementById("recording-file-input");
  if (!input) return { checks, info, errors: [...errors, "kayıt dosya girişi yok"] };
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], rec.name, { type: "application/octet-stream" }));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  // DÜĞME ÖLÇÜTÜ: analiz bitince Sığdır düğmesi açılır (panel kendi ölçütü);
  // "okunuyor:" satırı analizin BAŞLADIĞINI söyler, bittiğini DEĞİL.
  const analyzed = await until(() => {
    const fit = document.getElementById("recording-fit-view");
    return !!fit && fit.disabled === false;
  }, 120000);
  checks.push({ cell: "önkoşul · KAYIT analizi", ok: analyzed, text: text("recording-status"), expect: "sonuç hazır (Sığdır açık)" });
  if (!analyzed) return { checks, info, errors };
  await cell("KAYIT ANALİZİ", "Sığdır", "recording-status", "recording-fit-view", /^Kadraj (kuruldu|kurulmadı)/);
  await cell("KAYIT ANALİZİ", "Analiz et", "recording-status", "recording-action-analyze", /\.bin/);
  await cell("KAYIT ANALİZİ", "CSV", "recording-status", "recording-export-csv", /CSV: \d+ satır|CSV yazılmadı/);
  await cell("KAYIT ANALİZİ", "Temizle", "recording-status", "recording-action-clear", /Kayıt seçilmedi/);

  // ── 4) TEMİZLE hücreleri (sahneyi boşaltır — en son) ──
  // HAT KESİLİR, SONRA Temizle: hat bağlıyken panel bir sonraki turda haritayı
  // GERİ kurar (0.4.392 kuralı — ölçüldü: Temizle satırı ~250 ms içinde
  // haritaya dönüyordu), yani bağlıyken o satır KALICI değildir. Operatörün
  // cihazı çıkarıp temizlemesiyle AYNI sıra: bağlantıyı kes, sonra temizle.
  // KÜNYE: "Temizle ÖNCESİ" harita durumu burada, sıfırlamadan ÖNCE okunur
  // (sıfırlamadan sonra okunursa rapor "harita yok → yok" diyordu — yanlış).
  const mapBeforeText = text("live-stream-status");
  document.getElementById("btn-bt-disconnect")?.click();
  const unlinked = await until(() => /^Bağlı değil/.test(text("bt-link-status")), 12000);
  // HAT SIFIRLANIR: bağlantı kesilse de panelin okuyucusu oturumdaki satırları
  // döndürmeye devam eder ve harita yeniden çizilir — operatörün kullandığı
  // Sıfırla düğmesi aynı şeyi yapar (okuyucu boşalır).
  document.getElementById("btn-bt-reset")?.click();
  await wait(900);
  info.unlinked = unlinked;
  info.resetNote = text("live-stream-status");
  rail("live");
  await wait(400);
  // TEMİZLE'NİN SÖZLEŞMESİ: satır ARTIK HARİTA DEĞİL, "ölçüm yok" demeli.
  // Oturumda manyetik iz kaldığında panelin kendi sözlüğü "konum yok — veri
  // yetersiz: adım algılanmadı (0)" der; oturum hiç yokken "ölçüm noktası yok".
  // İkisi de aynı gerçeği söyler — hangi sözcük çıkarsa çıksın HARİTA ÇİZİLMEZ.
  const NO_DATA = /ölçüm noktası yok|konum yok|nokta yok/;
  const beforeClear = mapBeforeText;
  await cell("CANLI 3D", "Temizle", "live-stream-status", "btn-live-clear", NO_DATA, { waitFor: NO_DATA });
  info.clear = {
    before: beforeClear.slice(0, 80),
    after: text("live-stream-status").slice(0, 120),
    mapBefore: /hücre \(%/.test(beforeClear),
    mapAfter: /hücre \(%/.test(text("live-stream-status")),
  };
  rail("radar");
  await wait(400);
  await cell("3D RADAR", "Temizle", "status", "radar-action-clear", /^Sahne temizlendi$/, { settleMs: 900, waitFor: /Sahne temizlendi/ });

  info.bridge = window.__VOTEX_E2E_BRIDGE__?.calls?.length ?? null;
  info.bridgeCalls = (window.__VOTEX_E2E_BRIDGE__?.calls || []).filter((cmd) => !/^plugin:/.test(cmd)).slice(0, 12);
  return { checks, info, errors };
})()
