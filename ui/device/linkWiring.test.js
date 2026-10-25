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
    const body = fnBody(deviceSrc, 'async function handleAnalyze()', 2600);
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

  it('birim ve alan ölçüsü değişimi profili günceller', () => {
    expect(deviceSrc).toContain('persistDeviceProfile({ unit: coordUnitValue() }');
    expect(deviceSrc).toContain('fieldWidthM: xMeters, fieldLengthM: yMeters');
  });

  it('bağlantı kurulunca kayıtlı profil uygulanır', () => {
    const body = fnBody(deviceSrc, 'function setLinkUi(st = {})', 2400);
    expect(body).toContain('if (connected) applySavedProfile();');
  });

  it('hazır profil ÖLÇÜLEN envanterden bir kez uygulanır', () => {
    const body = fnBody(deviceSrc, 'function adoptBuiltinProfile()', 900);
    expect(body).toContain('builtinProfileFor({ arity: columns.length, columns })');
    expect(body).toContain('profileForDevice(key)');
    expect(deviceSrc).toContain('adoptBuiltinProfile();');
  });
});

describe('bağlantı sağlığı bekçisi', () => {
  it('veri olayı sayaç + son veri zamanını OTURUMA yazar (tek ölçer)', () => {
    expect(deviceSrc).toContain('noteHealthData(payload.len);');
    const body = fnBody(deviceSrc, 'function noteHealthData(bytes)', 400);
    expect(body).toContain('SESSION.noteData({ bytes })');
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
    const connect = fnBody(deviceSrc, 'async function handleConnect()', 2600);
    expect(connect).toContain('renderLinkTrace(out.trace)');
    expect(connect).toContain('if (out?.error) throw new Error(out.error)');
    expect(connect).toContain('const st = out?.status ?? out');
    // Otomatik yeniden bağlanma da aynı satırı tazeler.
    const reconnect = fnBody(deviceSrc, 'async function runReconnect()', 2200);
    expect(reconnect).toContain('renderLinkTrace(out.trace)');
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
    expect(deviceSrc).toContain("legacyRowsToMeterPoints(mapped?.ok ? mapped.columns : columns, rows, {");
    const heat = fnBody(deviceSrc, "function heatAccumulator()", 500);
    expect(heat).toContain("unit: coordUnitValue()");
    // Çarpan/kural panele kopyalanmaz — tek kaynak `deviceUnits`.
    expect(deviceSrc).not.toMatch(/\*\s*0\.01\b/);
    expect(deviceSrc).not.toContain("0.001");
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
    const body = fnBody(deviceSrc, "function showFieldReport()", 2600);
    expect(body).toContain("xMeters > 0 ? xMeters : Number(state.legacyDikResult?.meta?.xMeters) || 0");
    expect(body).toContain("yMeters > 0 ? yMeters : Number(state.legacyDikResult?.meta?.yMeters) || 0");
  });
});
