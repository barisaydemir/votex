import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ALAN EŞLEME ÖNERİSİ + BAĞLANTI SAĞLIĞI SÖZLEŞMESİ (kaynak düzeyinde).
 *
 * Kural: karar/ölçüm saf modüllerde (`fieldRoleSuggest`, `linkHealth`), panel
 * yalnız çağırır/basar. Bu test bağlantının SESSİZCE kaybolmamasını kilitler —
 * davranış modüllerin kendi testlerinde, DOM basımı `deviceRolesView.test.js`te.
 */
const read = (...parts) => readFileSync(join(process.cwd(), ...parts), 'utf8');

const deviceSrc = read('ui', 'ui', 'deviceLink.js');
const promptSrc = read('ui', 'device', 'recordNamePrompt.js');
const liveSrc = read('ui', 'live', 'livePanel.js');
const htmlSrc = read('index.html');

function fnBody(src, marker, length = 2200) {
  const at = src.indexOf(marker);
  expect(at, `${marker} bulunmalı`).toBeGreaterThan(-1);
  return src.slice(at, at + length);
}

describe('alan eşleme önerisi bağlantısı', () => {
  it('öneri ölçülen envanterden hesaplanır (panele kural kopyalanmaz)', () => {
    const body = fnBody(deviceSrc, 'function renderRoles()', 900);
    expect(body).toContain('suggestFieldRoles(');
    expect(body).toContain('snapshot.fields');
    expect(body).toContain('snapshot.header');
  });

  it('tek tıkla uygulama kayıt yolunu kullanır (ikinci yazma yolu yok)', () => {
    const body = fnBody(deviceSrc, 'function applyRoleSuggestion()', 900);
    expect(body).toContain('suggestion.applyEnabled');
    expect(body).toContain('persistFieldRoles(suggestion.roles)');
    expect(body).not.toContain('setDeviceFieldRoles');
    expect(deviceSrc).toContain('$("btn-bt-roles-suggest")?.addEventListener');
  });

  it('markup öneri yuvalarını taşır', () => {
    for (const id of ['bt-roles-suggest', 'bt-roles-suggest-note', 'btn-bt-roles-suggest']) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
  });
});

describe('çözülemeyen sütun kapısı (adsız cihaz akışı)', () => {
  it('sütunlar çözülmeden analiz motora gönderilmez; operatör alan eşlemesine yönlendirilir', () => {
    const body = fnBody(deviceSrc, 'async function handleAnalyze()', 3400);
    expect(body).toContain('resolveLegacyFieldColumns(built.columns)');
    expect(body).toContain('alan eşlemesinde Konum X/Y ve Manyetik Bx/By/Bz seçin');
    // Kapı analizden ÖNCE: motor çağrısı kapıdan SONRA gelir.
    expect(body.indexOf('resolveLegacyFieldColumns(built.columns)')).toBeLessThan(
      body.indexOf('await analyzeLegacyContent('),
    );
  });
});

describe('cihaz profili (eşleme · birim · alan ölçüsü tek depo)', () => {
  it('eşleme yazımı profilden geçer (ikinci depo yok)', () => {
    const body = fnBody(deviceSrc, 'async function persistFieldRoles(roles)', 400);
    expect(body).toContain('persistDeviceProfile({ roles }');
    // Doğrudan eski eşleme komutuna yazım KALMADI.
    expect(deviceSrc).not.toContain('setDeviceFieldRoles(key');
  });

  it('serbest tanım etiketi profilde korunur; eşleme/sütun adı değişmez', () => {
    const persist = fnBody(deviceSrc, 'async function persistDeviceProfile(patch = {}', 1200);
    expect(persist).toContain('roleLabels: patch.roleLabels !== undefined');
    expect(deviceSrc).toContain('persistDeviceProfile({ roleLabels }');
    expect(deviceSrc).toContain('target?.getAttribute?.(ROLE_LABEL_ATTR)');
    // Etiket bir sütun/rol değildir: rol haritasına anahtar olarak yazılmaz.
    expect(deviceSrc).not.toContain("roles[labelRole] = label");
  });

  it('birim ve alan ölçüsü değişimi profili günceller', () => {
    expect(deviceSrc).toContain('persistDeviceProfile({ unit: coordUnitValue() }');
    expect(deviceSrc).toContain('fieldWidthM: xMeters, fieldLengthM: yMeters');
  });

  it('bağlantı kurulunca kayıtlı profil uygulanır', () => {
    const body = fnBody(deviceSrc, 'function setLinkUi(st = {})', 2400);
    expect(body).toContain('if (connected) applySavedProfile();');
  });

  it('hazır profil ÖLÇÜLEN envanterden bir kez uygulanır', () => {
    const body = fnBody(deviceSrc, 'function adoptBuiltinProfile()', 1800);
    expect(body).toContain('builtinProfileFor({ arity: columns.length, columns })');
    expect(body).toContain('profileForDevice(key)');
    // Eski profil yalnız tamamlanmaz: ölçülen monitör sözlüğüne göre onarılır.
    expect(body).toContain('repairRolesToMonitor(columns, saved.roles)');
    expect(deviceSrc).toContain('adoptBuiltinProfile();');
  });
});

describe('bağlantı sağlığı bekçisi', () => {
  it('veri olayı sayaç + son veri zamanını OTURUMA yazar (tek ölçer)', () => {
    // Radyo damgası da geçirilir (Rust `rx_at_ms`); alan yoksa undefined.
    expect(deviceSrc).toContain('noteHealthData(payload.len, payload.rx_at_ms);');
    const body = fnBody(deviceSrc, 'function noteHealthData(bytes, rxAtMs = null)', 400);
    expect(body).toContain('SESSION.noteArrivalGap()');
    // Rust radyo damgası (monoton ms) OTURUMA geçirilir; yoksa null kalır.
    expect(body).toContain('SESSION.noteRxStamp(rxAtMs ?? null)');
    expect(body).toContain('SESSION.noteData({ bytes })');
    // Yükten gelen `rx_at_ms` alanı çağrıya geçirilir (alan yoksa undefined).
    expect(deviceSrc).toContain('noteHealthData(payload.len, payload.rx_at_ms)');
    expect(deviceSrc).not.toContain('_linkState.messageCount += 1');
  });

  it('veri gelmese de satır saniyede bir tazelenir', () => {
    expect(deviceSrc).toContain('setInterval(() => renderHealth(), 1000)');
  });

  it('yeni oturum/sıfırlama önceki hızı taşımaz', () => {
    const setUi = fnBody(deviceSrc, 'function setLinkUi(st = {})', 900);
    expect(setUi).toContain('SESSION.setLink({');
    const reset = fnBody(deviceSrc, '$("btn-bt-reset")?.addEventListener', 1200);
    expect(reset).toContain('SESSION.resetStream()');
  });

  it('CANLI 3D aynı oturum/ölçümü okur (ikinci hız hesabı yok)', () => {
    expect(liveSrc).toContain('deviceSession.link()');
    expect(liveSrc).toContain('liveLinkText(deviceSession.link(), deviceSession.health())');
    expect(deviceSrc).toContain('export function deviceLinkHealth()');
    expect(htmlSrc).toContain('id="bt-link-health"');
  });
});

describe('bağlantı adım dökümü (adaptör · tarama · bağlanma · servis · bildirim)', () => {
  it('markup tek satır yuvasını taşır', () => {
    expect(htmlSrc).toContain('id="bt-link-trace"');
  });

  it('tarama ve bağlanma dökümü basar — hata olsa da', () => {
    const scan = fnBody(deviceSrc, 'async function handleScan()', 1800);
    expect(scan).toContain('renderLinkTrace(result?.trace)');
    expect(scan, 'hata varken liste/durum yazılmamalı').toContain('if (result?.error) throw new Error(result.error)');
    const connect = fnBody(deviceSrc, 'async function handleConnect()', 3600);
    expect(connect).toContain('renderLinkTrace(out.trace)');
    // BAŞARI KANIT İSTER: sonuç TEK kuraldan okunur (`device/linkOutcome`),
    // kanıt yoksa sebep fırlatılır ve "Bağlandı" satırına HİÇ gelinmez.
    expect(connect).toContain('const outcome = readLinkOutcome(out)');
    expect(connect).toContain('if (!outcome.connected) throw new Error(outcome.reason)');
    expect(connect).toContain('const st = outcome.status');
    expect(connect).not.toContain('out?.error');
    expect(connect.indexOf('readLinkOutcome(out)')).toBeLessThan(connect.indexOf('Bağlandı —'));
    // Otomatik yeniden bağlanma da AYNI kuralı okur (ikinci bir hüküm yolu yok).
    const reconnect = fnBody(deviceSrc, 'async function runReconnect()', 2200);
    expect(reconnect).toContain('renderLinkTrace(out.trace)');
    expect(reconnect).toContain('const outcome = readLinkOutcome(out)');
    expect(reconnect).toContain('if (!outcome.connected) throw new Error(outcome.reason)');
  });

  it('bağlantı sonucu TEK modülden yorumlanır (panelde ikinci kural yok)', () => {
    expect(deviceSrc).toContain('import { readLinkOutcome } from "../device/linkOutcome.js";');
    // Eski anlık kontrol kaldı: hata `trace.error`dadır, `out.error`da değil.
    expect(deviceSrc).not.toContain('if (out?.error) throw');
    expect(deviceSrc).not.toContain('out?.status ?? out');
    // İki çağrı yolu (elle + otomatik yeniden bağlanma) aynı kuralı kullanır.
    expect(deviceSrc.split('readLinkOutcome(out)').length - 1).toBe(2);
  });

  it('seri taşımada da döküm basılır (port adımı), envanter yalnız BLE', () => {
    const connect = fnBody(deviceSrc, 'async function handleConnect()', 2600);
    expect(connect).toContain('if (out?.trace) renderLinkTrace(out.trace)');
    expect(connect).toContain('if (t !== "serial") renderLinkServices(out?.services)');
  });

  it('Portu Dene: seçili porta ölçüm yapar, açık oturumda denenmez', () => {
    for (const id of ['btn-bt-port-probe', 'bt-port-probe']) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
    const body = fnBody(deviceSrc, 'async function handlePortProbe()', 1600);
    expect(body).toContain('linkProbe(portName, baudValue(), 2500)');
    expect(body).toContain('_linkState.connected');
    const render = fnBody(deviceSrc, 'function renderLinkProbe(result)', 900);
    expect(render).toContain('probeResultText(result)');
    expect(render).toContain('probeSampleText(result)');
    // Metin/biçim panelde yeniden yazılmaz.
    expect(render).not.toContain('bayt (${');
    // Düğme taşıma/açık oturum/çalışan ölçümle birlikte kapanır.
    const ui = fnBody(deviceSrc, 'function applyTransportUi()', 2000);
    expect(ui).toContain('probeBtn.disabled = connected || !serial');
  });

  it('Tüm Portları Dene: tek çağrı, tek satır, otomatik seçim (BAĞLANMAZ)', () => {
    for (const id of ['btn-bt-port-scan']) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
    const body = fnBody(deviceSrc, 'async function handlePortScan()', 2400);
    expect(body).toContain('linkScanPorts(null, 700)');
    expect(body).toContain('renderPortScan(scan)');
    expect(body).toContain('portScanAppliedText(scan)');
    expect(body).toContain('rememberLinkPrefs()');
    expect(body, 'tarama oturum AÇMAZ').not.toContain('linkConnect(');
    expect(body).toContain('_linkState.connected');
    // Satır/biçim panelde yeniden yazılmaz (tek kaynak `linkPortScan`).
    const render = fnBody(deviceSrc, 'function renderPortScan(scan)', 700);
    expect(render).toContain('formatPortScanLine(scan)');
    expect(render).toContain('portScanState(scan)');
    expect(render).not.toContain('deneme veri vermedi');
    expect(deviceSrc).toContain('$("btn-bt-port-scan")?.addEventListener');
  });

  it('servis envanteri ölçülen kanallardan basılır (hatada da)', () => {
    for (const id of ['bt-link-services-fold', 'bt-link-services-summary', 'bt-link-services']) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
    const connect = fnBody(deviceSrc, 'async function handleConnect()', 2600);
    expect(connect).toContain('renderLinkServices(out?.services)');
    const body = fnBody(deviceSrc, 'function renderLinkServices(services)', 1400);
    expect(body).toContain('serviceInventoryLines(list)');
    expect(body).toContain('serviceInventorySummary(list)');
    expect(body).toContain('notifyGapNote(list)');
    // Panel kendi kanal/yetenek sözlüğünü yazmaz.
    expect(body).not.toContain('notify === true');
  });

  it('biçim/etiket panelde YENİDEN yazılmaz (tek kaynak linkTrace)', () => {
    const body = fnBody(deviceSrc, 'function renderLinkTrace(trace)', 900);
    expect(body).toContain('formatLinkTrace(trace)');
    expect(body).toContain('linkTraceState(trace)');
    expect(body).toContain('linkTraceTitle(trace)');
    expect(deviceSrc).not.toContain('"adaptör "');
    expect(deviceSrc).not.toContain('toplam ');
  });
});

describe("cihaz koordinat birimi + dönüşüm raporu bağlantısı", () => {
  it("isim penceresi SON ADLARI kitaplıktan okur — tek depo analiz notu", () => {
    // Adlar `sessionRecordingLibrary().recent[].name`ten gelir (Rust künye
    // taramasının okuduğu analiz notu); ikinci ad deposu/ikinci tarama yok.
    expect(deviceSrc).toContain('sessionRecordingLibrary');
    expect(deviceSrc).toContain('fillRecordNameChoices(library?.recent, {');
    // Gizlenen adlar TERCİH deposundan okunur/yazılır (ad deposu değişmez).
    expect(deviceSrc).toContain('hidden: hiddenRecordNames(),');
    expect(deviceSrc).toContain('onHide: (name) => rememberHiddenRecordName(name),');
    // Düğme yalnız girdiyi doldurur: seçim kendi başına kaydetmez
    // (kaydetme operatörün Enter/Kaydet kararı — gövdede `finish` YOK).
    const body = fnBody(promptSrc, 'function renderChoiceButtons(', 1800);
    expect(body).toContain('input.value = name;');
    expect(body).not.toContain('finish(');
  });

  it("markup birim seçicisini ve rapor yuvasını taşır", () => {
    expect(htmlSrc).toContain('id="bt-coord-unit"');
    expect(htmlSrc).toContain('id="bt-conversion"');
    for (const unit of ["m", "cm", "mm", "raw"]) {
      expect(htmlSrc, unit).toContain(`<option value="${unit}"`);
    }
  });

  it("alan ölçüsü kutuları UYDURMA varsayılan taşımaz (boş = ölçülen sınır)", () => {
    const width = htmlSrc.slice(htmlSrc.indexOf('id="bt-field-width"'), htmlSrc.indexOf('id="bt-field-width"') + 200);
    const length = htmlSrc.slice(htmlSrc.indexOf('id="bt-field-length"'), htmlSrc.indexOf('id="bt-field-length"') + 200);
    expect(width).not.toContain('value="4"');
    expect(length).not.toContain('value="5"');
    expect(width).toContain("placeholder=");
    expect(length).toContain("placeholder=");
  });

  it("birim TEK dönüşümden geçer: belge, ısı haritası ve HİBRİT köprüsü aynı seçimi okur", () => {
    const analyze = fnBody(deviceSrc, "async function handleAnalyze()", 2600);
    expect(analyze).toContain("unit: coordUnitValue()");
    expect(deviceSrc).toContain("const shown = mapped?.ok ? mapped.columns : columns;");
    // "Harita modu": kapı reddetse de nokta üretilir (iddia metinde kapanır).
    expect(deviceSrc).toContain(
      "legacyRowsToMeterPoints(shown, rows, { unit: coordUnitValue(), ...LIVE_MAP_MODE })"
    );
    // KONUM KAYNAĞI kapısı nokta üretiminden ÖNCE koşar (tek kapı).
    expect(deviceSrc).toContain("legacyPositionEvidence(shown, rows, { unit: coordUnitValue() })");
    expect(deviceSrc).toContain("devicePositionNote");
    const heat = fnBody(deviceSrc, "function heatAccumulator()", 500);
    expect(heat).toContain("unit: coordUnitValue()");
    // Çarpan/kural panele kopyalanmaz — tek kaynak `deviceUnits`.
    expect(deviceSrc).not.toMatch(/\*\s*0\.01\b/);
    expect(deviceSrc).not.toContain("0.001");
  });

  it("konum reddi 2B/3B kartlara ULAŞIR (sebep tek kaynaktan, panel kurmaz)", () => {
    // 3B çerçeve satırı ve 2B harita künyesi AYNI notu okur.
    const frame = fnBody(liveSrc, "frameEl.textContent = liveFrameNoteText(", 1600);
    // Kart içi satırlar KISA biçimi okur (uzun cümle 3B görünümü sıkıştırıyordu).
    expect(frame).toContain("positionNote: magneticNow || devicePositionShortNote(),");
    const plan = fnBody(liveSrc, "function renderPlanMap()", 12000);
    // Manyetik konum varsa künye onu yazar; yoksa konum kapısının kısa sebebi.
    // Kaynak kipin kendi alanından seçilir (oynatma ↔ canlı ayrı; künye karışmaz).
    // Liste seçimi TEK yerde: `planDrawPoints` (çekim ekseni de aynı listeden
    // okunur — 2B ile 3B farklı kanıta dönmesin).
    const drawList = fnBody(liveSrc, "function planDrawPoints()", 1400);
    expect(drawList).toContain("const magneticPosition = magneticPositionNow()");
    expect(drawList).toContain("magneticActive ? positionNote(magneticPosition) : devicePositionShortNote()");
    expect(plan).toContain("planDrawPoints()");
    // Manyetik iz künyesi ayrı taşınır: `planMapText` onu başa alır ve ızgarayı
    // sona atar (son nokta/hücre cümlesi magnetic modda yazılmaz).
    expect(plan).toContain('positionNote: magneticActive ? "" : mapNote');
    expect(plan).toContain('magneticNote: magneticActive ? mapNote : ""');
    // Durum satırı TAM cümleyi yazar (sayılar + gerekçe).
    const status = fnBody(liveSrc, "const progress = replaying", 1800);
    // Konum notu TEK kaynaktan okunur: satır `positionNoteNow()`i çağırır
    // (masaüstünde `devicePositionNote`, tarayıcı/tablette köprü durumu).
    expect(status).toContain("positionNote: magneticNow || positionNoteNow(),");
    // Oynatmada manyetik iz varsa üst satır adım/baş bilgisini de yazar.
    expect(status).toContain("replaying && magneticNow");
    // Panel kendi sebep cümlesini yazmaz: "eğim", "sabit büyüklük" gibi
    // sözcükler yalnız `positionSource`ta geçer.
    expect(liveSrc).not.toContain("sabit büyüklüklü vektör");
    expect(liveSrc).not.toContain("eğim/yönelimdir");
  });

  it("DİK hattı da aynı kapıda: belge yoksa motor çağrılmaz, yüzey temizlenir, sebep yazılır", () => {
    const body = fnBody(deviceSrc, "async function handleAnalyze()", 3400);
    // Kapı `buildLegacyJsonFromMessages`te (belge üretilmez) — panelde eşik YOK.
    const blocked = body.slice(body.indexOf('if (!built.ok)'), body.indexOf("if (!built.ok)") + 900);
    expect(blocked).toContain('built.reason === "position"');
    expect(blocked).toContain('clearAnalysisSurface("legacy")');
    expect(blocked).toContain('analysisNote("legacy", { input: "ölçüm", hint: built.message })');
    // Sıra: temizlik + sebep, motor `analyzeLegacyContent`den ÖNCE (motor çağrılmaz).
    expect(body.indexOf('built.reason === "position"')).toBeLessThan(
      body.indexOf("await analyzeLegacyContent("),
    );
    // Panel kendi gerekçe cümlesini kurmaz.
    expect(deviceSrc).not.toContain("DİK haritası çizilmedi");
  });

  it("birim değişince biriktirici sıfırlanır ve eski rapor temizlenir", () => {
    const body = fnBody(deviceSrc, '$("bt-coord-unit")?.addEventListener', 700);
    expect(body).toContain("_heatAcc = null");
    expect(body).toContain("renderConversion(null)");
    expect(body).toContain("unitChangeText(coordUnitValue())");
    expect(body).toContain("renderLiveHeat()");
  });

  it("analiz dönüşüm raporunu basar, durum satırına özeti yazar ve loglar", () => {
    const body = fnBody(deviceSrc, "async function handleAnalyze()", 2600);
    expect(body).toContain("renderConversion(built)");
    expect(body).toContain("conversionStatusText(built.conversion");
    expect(body).toContain("[link] dönüşüm");
    const render = fnBody(deviceSrc, "function renderConversion(", 1200);
    expect(render).toContain("conversionLines(conversion, conversion.field)");
    // Panel kendi cümlesini/ölçüsünü kurmaz.
    expect(render).not.toContain("Alan ölçüsü yok");
  });

  it("alan ölçüsü boşken saha raporu sonuçtaki ölçüyü kullanır (0 m yazmaz)", () => {
    // Pencere: rapor zinciri artık fonksiyon başında dinamik import ediliyor
    // (saha kipinde hiç inmesin) — ölçü satırları birkaç yüz karakter aşağıda.
    const body = fnBody(deviceSrc, "function showFieldReport()", 3600);
    expect(body).toContain("xMeters > 0 ? xMeters : Number(state.legacyDikResult?.meta?.xMeters) || 0");
    expect(body).toContain("yMeters > 0 ? yMeters : Number(state.legacyDikResult?.meta?.yMeters) || 0");
  });
});

describe('alan imzaları (ölçülen) bağlantısı', () => {
  it('rol görünümü imzaları geçirir; ölçüm modülü tek kaynak', () => {
    const body = fnBody(deviceSrc, 'function renderRoles()', 900);
    expect(body).toContain('signatures: streamSignatures()');
    expect(deviceSrc).toContain('measureStreamSignatures({ names, rows })');
    expect(deviceSrc).toContain('renderFieldSignatures(document, streamSignatures())');
    // Kural panelde DEĞİL: eşik/korelasyon hesabı `fieldSignatures`ta.
    expect(deviceSrc).not.toContain('POSITION_MAX_WITHIN_SD');
    expect(deviceSrc).not.toContain('TRIAD_MAX_CROSS_CORR');
  });

  it('envanter tikinde yalnız imza listesi tazelenir (seçici odağı korunur)', () => {
    const body = fnBody(deviceSrc, 'function renderProfile()', 700);
    expect(body).toContain('renderFieldSignatures(document, streamSignatures())');
    expect(body).not.toContain('renderRolesView(');
  });

  it('markup imza yuvasını taşır', () => {
    expect(htmlSrc).toContain('id="bt-roles-fields"');
  });
});

/**
 * HARİTA MODU (canlı) — kapı noktayı silmez, İDDİAYI metinde kapatır.
 *
 * Ölçülen kusur: `deviceMeterPoints` çizim kararını veriyordu ama dönüşüm
 * katmanı aynı kapıyı yeniden uyguladığı için canlı 2B harita/3B boşluklar boş
 * kalıyordu. Bu test bayrağın YOL BOYUNCA taşındığını (dönüşüm + ısı
 * biriktiricisi) ve ölçek iddiasının kapalı kaldığını kilitler.
 */
describe('harita modu bağlantısı (canlı)', () => {
  it('canlı nokta dönüşümü ve ısı biriktiricisi aynı bayrağı okur', () => {
    // Pencere yedek yola kadar UZANIR: sıra ızgarası sinyali (|B|) ve biçim
    // dondurması (`frozen: stepShape`) eklendikçe fonksiyon başı uzadı
    // (2800 → 3400 → 4000 → 5000; her seferinde ölçüldü — pencereyi daraltma).
    // 5000: canlı adım izi dalı (`liveTrackPoints`) sıra ızgarasından önce
    // geldi; yedek yol 4 600 civarına itildi (ölçüldü).
    const meterBody = fnBody(deviceSrc, 'export function deviceMeterPoints({ frame = null, frameSource = "operator", box = null, fixedDevice = false } = {})', 6500);
    expect(meterBody).toContain('legacyRowsToMeterPoints(shown, rows');
    expect(meterBody).toContain('...LIVE_MAP_MODE');
    // Alan kaynağı ızgaraya TAŞINIR: konum izi çerçevesi "operatör metrajı"
    // diye etiketlenmez.
    expect(meterBody).toContain('frameSource');
    const heatBody = fnBody(deviceSrc, 'function heatAccumulator()', 500);
    expect(heatBody).toContain('...LIVE_MAP_MODE');
    // İkinci bir çizim kararı yazılmaz: tek kaynak `positionDrawPolicy`.
    expect(deviceSrc).not.toContain('evidence.ok !== false &&');
  });

  it('metre gösterimi açık: künye notu cetvel metrini kapatmaz', () => {
    // Pencere çağrının TAMAMINI kapsar: çağrıya yeni alanlar (bodies/assembly)
    // eklenince 900 karakter kesiyordu; denetlenen satırlar aynı.
    const mapBody = liveSrc.slice(liveSrc.indexOf('renderLivePlan({'), liveSrc.indexOf('renderLivePlan({') + 1600);
    expect(mapBody).toContain('positionNote: magneticActive ? "" : mapNote');
    expect(mapBody).toContain('magneticNote: magneticActive ? mapNote : ""');
    const viewSrc = read('ui', 'ui', 'livePlanView.js');
    expect(viewSrc).toContain('planCompassText(model.compass)');
    expect(viewSrc).not.toContain('scaleClaim');
  });
});

/**
 * TARAMA KAYBI (0.4.457) — "Windows görüyor, uygulama görmüyor" şikâyeti.
 *
 * Ölçülen kusur: tarama 4 sn'lik pencereydi ve `properties()` boş dönen cihaz
 * listeden SESSİZCE atılıyordu; seyrek yayınlayan cihaz (GLOBAL 3D) bu yüzden
 * listede hiç görünmüyordu. Bu test üç sözleşmeyi kilitler: pencere 10 sn,
 * adsız cihaz atılmaz (adresiyle görünür), özellik yokluğu cihazı silmez.
 */
describe('BLE tarama kaybı kapısı', () => {
  it('tarama penceresi 10 saniyedir (seyrek yayının iki turu)', () => {
    expect(deviceSrc).toContain('const BLUETOOTH_SCAN_MS = 10000;');
    const body = fnBody(deviceSrc, 'async function handleScan()', 900);
    expect(body).toContain('btScan(BLUETOOTH_SCAN_MS)');
    expect(body).not.toContain('btScan(4000)');
  });

  it('adsız cihaz listede kalır ve adresiyle yazılır (sessiz eleme yok)', () => {
    const body = fnBody(deviceSrc, 'async function handleScan()', 1800);
    expect(body).toContain('(isimsiz cihaz)');
    expect(body).toContain('adres …');
  });

  it('Rust tarafı cihazı özellik yokluğunda ATMAZ (tek satır üreticisi)', () => {
    const rustSrc = read('src-tauri', 'src', 'bt_link.rs');
    expect(rustSrc).toContain('pub fn scan_entry(');
    expect(rustSrc).toContain('list.push(scan_entry(');
    expect(rustSrc).not.toContain('if let Some(props) = props');
    expect(rustSrc).toContain('pub fn sort_scan_list(');
  });
});

/**
 * KAYDA İSİM VER (operatör isteği): canlı bağlantı ELLE başlatılınca kayıt
 * otomatik açılır ve operatöre ad sorulur; "Hayır" derse tarih ve saatle
 * kaydedilir. Ad TEK depoya (`saveDeckRecordingName` → analiz notu) yazılır.
 */
describe('kayda isim penceresi bağlantısı', () => {
  it('soru KAYIT BAŞLANGICINDA ve TEK yerde: `startSessionRecording`', () => {
    // Kayıt hangi yüzeyden başlarsa başlasın aynı kapıdan geçer — CANLI 3D
    // "Kaydı başlat", ARAÇLAR düğmesi ve panel kapalı delegasyon.
    // Pencere 2400: gövde künye çözümü + çift-başlatma kapısı + ad kapısı
    // (~2 100. karakter) taşıyor; kuralların hiçbiri daraltılmadı.
    const start = fnBody(deviceSrc, 'export async function startSessionRecording(meta = {})', 2400);
    expect(start).toContain('if (meta.promptName !== false) void promptRecordingName();');
    // Bağlantıya bağlı ikinci bir soru yolu YOK: panel kendi penceresini açmaz.
    expect(liveSrc).toContain('startSessionRecording(recordCues())');
    expect(liveSrc).not.toContain('promptRecordingName');
    expect(liveSrc).not.toContain('openRecordNameDialog');
    // ARAÇLAR "Kaydı Başlat" da aynı fonksiyondur (ayrı yol yok).
    expect(deviceSrc).toContain('$("btn-bt-record-start")?.addEventListener("click", () => void startSessionRecording());');
    // Aynı tıklamadan gelen ikinci başlatma düşürülür (ad yanlış dosyaya gitmez).
    expect(deviceSrc).toContain('RECORD_START_GUARD_MS');
    expect(deviceSrc).toContain('if (startedAt - _recordStartAt < RECORD_START_GUARD_MS)');
  });

  it('elle bağlantı isim ister, yeniden bağlanma SORMAZ', () => {
    const connect = fnBody(deviceSrc, 'async function handleConnect()', 4200);
    expect(connect).toContain('autoStartRecordingOnConnect({ promptName: true })');
    const auto = fnBody(deviceSrc, 'async function autoStartRecordingOnConnect', 700);
    expect(auto).toContain('await startSessionRecording({ promptName });');
    // Yeniden bağlanma aynı kapıyı argümansız kullanır → promptName false → pencere açılmaz.
    const reconnect = fnBody(deviceSrc, 'async function runReconnect()', 2200);
    expect(reconnect).toContain('await autoStartRecordingOnConnect();');
  });

  it('ad tek yoldan yazılır (deste → analiz notu) ve sonuç satırı tazelenir', () => {
    const body = fnBody(deviceSrc, 'async function promptRecordingName()', 1600);
    expect(body).toContain('recordNamePromptState(SESSION.record())');
    expect(body).toContain('openRecordNameDialog({ state })');
    expect(body).toContain('saveDeckRecordingName({');
    expect(body).toContain('recordNameResultText(answer, saved)');
    expect(body).toContain('_recordNameNote');
    // Panel kendi ad deposu/kuralı yazmaz.
    expect(body).not.toContain('write_analysis_note');
    expect(body).not.toContain('saveRecordingAnalysis');
    // Sonuç satırı kayıt durumu tazelenince KAYBOLMAZ.
    expect(deviceSrc).toContain('const parts = [recordNoteText(record), _recordNameNote];');
  });

  it('markup pencerenin düğümlerini taşır (panel modal KURMAZ)', () => {
    for (const id of ['record-name-modal', 'record-name-input', 'btn-record-name-save', 'btn-record-name-skip', 'record-name-msg']) {
      expect(htmlSrc, id).toContain(`id="${id}"`);
    }
  });
});

describe('THERMAL anahtarı: 8×8 termal kutu', () => {
  it('markup kutu + tuval + metin yuvasını taşır, başta gizli', () => {
    expect(htmlSrc).toMatch(/id="bt-thermal"[^>]*hidden/);
    expect(htmlSrc).toContain('id="bt-thermal-canvas"');
    expect(htmlSrc).toContain('id="bt-thermal-text"');
  });

  it('Rust `bt-thermal` olayı dinlenir, kural saf modülde kalır', () => {
    const start = fnBody(deviceSrc, 'async function startListeners()', 1400);
    expect(start).toContain('listen("bt-thermal"');
    expect(fnBody(deviceSrc, 'function stopListeners()', 400)).toContain('_unlistenThermal()');
    const render = fnBody(deviceSrc, 'function renderThermal()', 500);
    expect(render).toContain('drawThermal(');
    expect(render).toContain('thermalText(summary)');
  });

  it('kopmada termal kutu gizlenir (eski kare kalmaz)', () => {
    expect(fnBody(deviceSrc, 'function setLinkUi(st = {})', 300)).toContain('if (!connected) clearThermal();');
  });
});
