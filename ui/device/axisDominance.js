/**
 * axisDominance.js — EKSEN BASKINLIK EŞİĞİNİN ÖLÇÜMÜ (saf, DOM'suz, testli).
 *
 * Neden ayrı: kimlik testinin manyetik üçlüsü "bu sütun KENDİ ekseninde öteki
 * eksenlerdekine göre ne kadar baskın" sorusuna dayanır ve eşik
 * (`PROBE_LIMITS.magnetAxisDominance`) bugüne kadar SEÇİLMİŞ bir sayıydı
 * (1,25×) — sahada ölçülmemişti. Eşiği ölçümle koyabilmek için iki sayı gerekir:
 *
 *   kendi  (own)  → kazanan sütunun kendi eksenindeki tepkisi / öteki eksenlerdeki en büyük tepki
 *   sızma  (leak) → aynı eksende İKİNCİ sıradaki sütunun aynı oranı
 *
 * Eşik bu ikisinin ARASINA düşmelidir: `leak < eşik ≤ own`. Ölçüm bu bandı
 * vermiyorsa (leak ≥ own) veri ayrımı DESTEKLEMİYORdur ve eşik uydurulmaz.
 *
 * Kullanım:
 *   - `ui/device/identityProbe.js` → üçlü çözümü ve panel satırı (tek kural)
 *   - `scripts/axisCalibration.mjs` → sahada koşumdan gelen pencerelerle eşik önerisi
 *
 * Ölçülen oran TAVANA kırpılır (`AXIS_GATE_MAX`): `other = 0` ise oran sonsuzdur
 * ve sonsuz oran eşiği yukarı çekmez — kırpma yalnız ARİTMETİK içindir, metinde
 * ham oran yazılır.
 */

/** Eşiğin alt sınırı: altında "baskın" demek anlamsız (1× fark yok). */
export const AXIS_GATE_MIN = 1.05;

/** Eşiğin üst sınırı: ölçülen oranlar bu tavana kırpılır (sonsuz oran sorunu). */
export const AXIS_GATE_MAX = 3;

/** Sayı biçimi: Türkçe ondalık virgülü (panel/rapor aynı okur). */
export function axisNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return Number.isFinite(value) === false && value === Infinity ? '∞' : '—';
  return value.toFixed(digits).replace('.', ',');
}

const clampRatio = (ratio) => {
  if (!Number.isFinite(ratio)) return AXIS_GATE_MAX;
  return Math.max(0, Math.min(AXIS_GATE_MAX, ratio));
};

const peakOf = (response) => (response?.available ? (Number.isFinite(response.peakZ) ? response.peakZ : 0) : 0);

/**
 * Eksen penceresi başına sütun adayları.
 *
 * @param {Record<string, Array<object>>} axisResponses — adım kimliği → sütun tepkileri
 * @param {{qualifies?:(response:object)=>boolean, axisLetter?:(id:string)=>string}} [options]
 *   `qualifies`: "bu tepki mıknatısa tepki sayılır mı" kapısı (kural `identityProbe`ta,
 *   buraya ENJEKTE edilir — ikinci bir kapı yazılmaz).
 * @returns {Array<{id:string, axis:string, rows:Array<{index:number, own:number, other:number,
 *   ratio:number, solo:boolean}>}>} `rows` güce göre AZALAN sırada.
 */
export function axisCandidates(axisResponses = {}, { qualifies = null, axisLetter = null } = {}) {
  const entries = Object.entries(axisResponses || {})
    .filter(([, list]) => Array.isArray(list) && list.length);
  const width = entries.length ? Math.max(...entries.map(([, list]) => list.length)) : 0;
  const ok = typeof qualifies === 'function' ? qualifies : (r) => !!r?.available;
  return entries.map(([id, list]) => {
    const rows = [];
    for (let index = 0; index < width; index += 1) {
      const response = list[index];
      if (!ok(response)) continue;
      const own = peakOf(response);
      let other = 0;
      for (const [otherId, otherList] of entries) {
        if (otherId === id) continue;
        other = Math.max(other, peakOf(otherList?.[index]));
      }
      rows.push({ index, own, other, ratio: other > 0 ? own / other : Infinity, solo: other === 0 });
    }
    rows.sort((a, b) => b.own - a.own || a.index - b.index);
    return { id, axis: typeof axisLetter === 'function' ? (axisLetter(id) || '') : '', rows };
  });
}

/**
 * Eşik altında BANT — eşiğin GERÇEKTEN karşılaştırdığı iki sayı.
 *
 * Kapı şu soruyu sorar: "bu sütun KENDİ ekseninde, öteki eksenlerdeki tepkisine
 * göre baskın mı?". O yüzden bant da AYNI sütunun iki penceredeki oranından ölçülür:
 *
 *   kendi (own)  → eksenin en güçlü sütununun KENDİ penceresindeki oranı
 *   sızma (leak) → aynı sütunun ÖTEKİ eksen pencerelerinde verdiği en büyük oran
 *
 * Eşik `leak < eşik ≤ own` bandına düşmelidir; sütun Y penceresinde de baskınsa
 * o eksende ayrım kanıtlanmamıştır ve eşik uydurulmaz.
 *
 * Bant eşikten BAĞIMSIZ ölçülür (`best` = en güçlü sütun), böylece öneri kendi
 * kendini doğrulamaz; `winner` yalnız "bu eşikle ne yazılırdı" bilgisidir.
 *
 * @param {Array} table — `axisCandidates` çıktısı
 * @param {{threshold?:number}} [options]
 */
export function axisBand(table, { threshold = 1.25 } = {}) {
  const gate = Number.isFinite(threshold) ? threshold : 1.25;
  const list = Array.isArray(table) ? table : [];
  const ratioOf = (id, index) => {
    const entry = list.find((item) => item.id === id);
    const row = entry?.rows?.find((item) => item.index === index);
    return row ? row.ratio : null;
  };
  const axes = list.map((entry) => {
    const rows = Array.isArray(entry.rows) ? entry.rows : [];
    const best = rows[0] || null;
    const winner = rows.find((row) => row.ratio >= gate) || null;
    let leak = null;
    if (best) {
      for (const other of list) {
        if (other.id === entry.id) continue;
        const ratio = ratioOf(other.id, best.index);
        if (ratio === null) continue;
        leak = leak === null ? ratio : Math.max(leak, ratio);
      }
    }
    return {
      id: entry.id,
      axis: entry.axis || '',
      best,
      winner,
      passed: !!winner,
      own: best ? best.own : 0,
      ratio: best ? best.ratio : 0,
      leak,
    };
  });
  const ownValues = axes.filter((a) => a.best).map((a) => clampRatio(a.best.ratio));
  const leakValues = axes.filter((a) => a.leak !== null && a.leak !== undefined).map((a) => clampRatio(a.leak));
  const ownMin = ownValues.length ? Math.min(...ownValues) : null;
  const leakMax = leakValues.length ? Math.max(...leakValues) : null;
  const feasible = axes.some((a) => a.best)
    && (ownMin === null || leakMax === null || ownMin > leakMax);
  return { threshold: gate, axes, ownMin, leakMax, feasible };
}

/**
 * Bandın görünen sınırları (gösterim ve eşik aynı kırpmayı okur).
 * @returns {{low:number, high:number}}
 */
export function axisBandBounds({ leakMax = 0, ownMin = null } = {}) {
  const leak = Number.isFinite(leakMax) ? leakMax : 0;
  const own = Number.isFinite(ownMin) ? ownMin : AXIS_GATE_MAX;
  return {
    low: Math.max(AXIS_GATE_MIN, Math.min(AXIS_GATE_MAX, leak)),
    high: Math.min(AXIS_GATE_MAX, own),
  };
}

/**
 * BANTTAN eşik — TEK formül. Panelin yazdığı iki sayı (`sızma` … `kazanan`) ile
 * pencere dosyasından ölçülen bant AYNI kuraldan geçer; ikinci hesap yok.
 *
 * Geçerli bant: `sızma < eşik ≤ kendi`. Tavan aşılırsa (sızma ≥ 3×) eşik tavanın
 * altına inemez ve uydurulmaz → `ok:false`.
 *
 * @param {{leakMax?:number|null, ownMin?:number|null}} [band]
 * @returns {{ok:boolean, reason:string, recommended:number|null}}
 */
export function gateFromBand({ leakMax = 0, ownMin = null } = {}) {
  const leak = Number.isFinite(leakMax) ? leakMax : 0;
  const own = Number.isFinite(ownMin) ? ownMin : AXIS_GATE_MAX;
  const { low, high } = axisBandBounds({ leakMax: leak, ownMin: own });
  if (!(high > low)) {
    return {
      ok: false,
      reason: `bant boş: sızma ${axisNumber(leak)}× ≥ kendi ${axisNumber(own)}× (tavan ${axisNumber(AXIS_GATE_MAX)}×)`,
      recommended: null,
    };
  }
  const mid = Math.sqrt(low * high);
  const recommended = Math.round(Math.min(AXIS_GATE_MAX, Math.max(AXIS_GATE_MIN, mid)) * 100) / 100;
  return {
    ok: true,
    reason: `bant ${axisNumber(low)}× (sızma) … ${axisNumber(high)}× (kazanan) → geometrik orta`,
    recommended,
  };
}

/**
 * ÖLÇÜLEN BANTTAN eşik önerisi.
 *
 * Kural: eşik bandın ORTASINDA (geometrik orta) durur — sızdıran sütunun altında,
 * kazananın üstünde. Tek koşumdan istatistik uydurulmaz; bant ve dolayısıyla
 * öneri ÖLÇÜLEN iki sayıdan gelir, `reason` bu sayıları yazar.
 *
 * @returns {{ok:boolean, reason:string, band:{ownMin:number|null, leakMax:number|null}|null,
 *   recommended:number|null, sample:number}}
 */
export function recommendAxisGate(band) {
  const axes = Array.isArray(band?.axes) ? band.axes : [];
  const measured = axes.filter((a) => a.best);
  if (!measured.length) {
    return { ok: false, reason: 'ölçülen eksen yok — eşik önerisi için en az bir eksen penceresi gerekir', band: null, recommended: null, sample: 0 };
  }
  if (measured.length < 2) {
    return { ok: false, reason: 'tek eksen ölçüldü — eksen ayrımı en az iki eksenle kanıtlanır', band: null, recommended: null, sample: measured.length };
  }
  const ownMin = band.ownMin;
  const leakMax = band.leakMax ?? 0;
  const gate = gateFromBand({ leakMax, ownMin });
  if (!band.feasible || !gate.ok) {
    return {
      ok: false,
      reason: `ölçüm ayrımı desteklemiyor: ${gate.reason}`,
      band: { ownMin, leakMax },
      recommended: null,
      sample: measured.length,
    };
  }
  return {
    ok: true,
    reason: gate.reason,
    band: { ownMin, leakMax },
    recommended: gate.recommended,
    sample: measured.length,
  };
}

/**
 * Kalibrasyon satırı: ölçülen BANT ve ondan çıkan öneri (panel + rapor aynı okur).
 *
 * Örnek: `bant 0,80× … 4,20× → öneri 1,83× (kodda 1,25×)`
 * Bant yoksa sebep yazılır — "kalibre edildi" demez, öneriyi de uydurmaz.
 */
export function axisCalibrationText(band, { current = null } = {}) {
  const rec = recommendAxisGate(band);
  const now = Number.isFinite(current) ? ` (kodda ${axisNumber(current)}×)` : '';
  if (!rec.ok) return `kalibrasyon: ${rec.reason}${now}`;
  const { low, high } = axisBandBounds({ leakMax: rec.band?.leakMax, ownMin: rec.band?.ownMin });
  return `kalibrasyon: bant ${axisNumber(low)}× … ${axisNumber(high)}× → öneri ${axisNumber(rec.recommended)}×${now}`;
}

/**
 * Panel/rapor satırı — TEK yerde: eksen başına ÖLÇÜLEN oran ve eşik kararı.
 *
 * Örnek: `eksen baskınlığı: X 1,4× ✓ · Y 0,9× ✗ · Z 2,6× ✓ (eşik 1,25×)`
 */
export function axisGateText(band, { threshold = null } = {}) {
  const axes = Array.isArray(band?.axes) ? band.axes.filter((a) => a.axis) : [];
  if (!axes.length) return '';
  const gate = Number.isFinite(threshold) ? threshold : (Number.isFinite(band?.threshold) ? band.threshold : null);
  const bits = axes.map((entry) => {
    // İŞARET VE SAYI AYNI SÜTUNDAN gelmeli: eşiği geçen sütun varsa satır onu
    // yazar (karar onu kullandı); yoksa en güçlü sütun ✗ olarak yazılır.
    // Karıştırılırsa `X 1,01× ✓` gibi anlamsız bir satır çıkar (ölçüldü: gerçek
    // koşumda X'in kazananı #7 iken en güçlü sütun #5'ti).
    const shown = entry.winner || entry.best;
    const column = shown ? `#${shown.index + 1}` : '—';
    const mark = entry.passed ? '✓' : '✗';
    return `${entry.axis} ${axisNumber(shown ? shown.ratio : entry.ratio)}× ${mark} (${column})`;
  });
  const gateBit = gate === null ? 'eşik yok' : `eşik ${axisNumber(gate)}×`;
  const bandBit = Number.isFinite(band?.leakMax)
    ? ` · sızma ${axisNumber(band.leakMax)}×`
    : '';
  return `eksen baskınlığı: ${bits.join(' · ')} (${gateBit}${bandBit})`;
}
