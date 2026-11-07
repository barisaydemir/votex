/**
 * identityRun.js — CANLI kimlik testinin KOŞU durumu (saf, DOM'suz, testli).
 *
 * Neden ayrı: test adım adımdır (duruş · çevir · mıknatıs X/Y/Z · kaydır X/Y ·
 * ısıt) ve her adımın penceresi AYRI tutulur; panel yalnız düğme basar ve basar.
 * Adım ELLE ilerler (operatör kararı, 2026-10-30): süre dolunca kendiliğinden
 * geçiş YOK — "Hangi adımdayız, bu adımda kaç satır birikti" kararı buradadır
 * ve başsız ölçülebilir.
 *
 * Sözleşmeler:
 *  - Sütun kümesi İLK kabul edilen satırla sabitlenir; farklı genişlikteki satır
 *    pencereye girmez, `mismatch` olarak sayılır (farklı genişlikte satırlar aynı
 *    matriste hizasız olurdu — uydurma sütun yok).
 *  - Pencere `RUN_MAX_ROWS` ile sınırlıdır; taşan satır SAYILIR (`dropped`), sessiz
 *    kırpma yok.
 *  - Adım YALNIZ düğmeyle ilerler (`skipIdentityStep` / `finishIdentityRun`);
 *    süre dolunca kendiliğinden geçiş YOK. Son adım bitince ölçüm koşar
 *    (`identityProbe.identifyColumns`). Ölçüm KURALI burada tekrarlanmaz.
 *  - Satır gelmezse test yine biter ve ölçüm "ölçülmedi + sebep" der: iddia yok.
 */

import {
  IDENTITY_STEPS,
  identifyColumns,
  probeRunText,
} from "../device/identityProbe.js";

/** Bir adımda tutulan en çok satır (bellek sınırı; 6000 × 12 ≈ 72 bin sayı). */
export const RUN_MAX_ROWS = 6000;

/** Test beklerken yazılan cümle (panel kendi cümlesini kurmaz). */
export const RUN_IDLE_TEXT = "kimlik testi hazır — başlatın";

/** Test bittiğinde yazılan cümle. */
export const RUN_DONE_TEXT = "test bitti";

/** İptal edildiğinde yazılan cümle. */
export const RUN_CANCELLED_TEXT = "test iptal edildi — pencere tutulmadı";

/** Adımların toplam süresi (saniye) — "hazır" cümlesi bunu yazar. */
export function identityRunTotalSeconds(steps = IDENTITY_STEPS) {
  return steps.reduce((sum, step) => sum + Math.max(0, Number(step.seconds) || 0), 0);
}

/** Boş koşu kutusu. */
export function createIdentityRun({ steps = IDENTITY_STEPS, now = 0 } = {}) {
  const run = {
    steps,
    index: -1,
    active: false,
    done: false,
    cancelled: false,
    startedAt: null,
    stepStartedAt: null,
    now,
    names: [],
    windows: {},
    dropped: 0,
    mismatch: 0,
    result: null,
  };
  for (const step of steps) run.windows[step.id] = [];
  return run;
}

/** Testi baştan başlat: pencereler boşalır, ilk adım açılır. */
export function startIdentityRun(run, now = 0) {
  if (!run) return null;
  run.index = 0;
  run.active = true;
  run.done = false;
  run.cancelled = false;
  run.startedAt = now;
  run.stepStartedAt = now;
  run.now = now;
  run.names = [];
  run.dropped = 0;
  run.mismatch = 0;
  run.result = null;
  for (const step of run.steps) run.windows[step.id] = [];
  return run.steps[0] || null;
}

/**
 * Akıştan gelen satırı AÇIK adımın penceresine yaz.
 *
 * @param {object} run
 * @param {{row?:number[], names?:string[]}} [input] `names` verilirse (aynı
 *   genişlikteyse) pencerenin sütun adları olur.
 * @returns {boolean} satır kabul edildi mi
 */
export function acceptIdentityRows(run, { row = null, names = [] } = {}) {
  if (!run?.active || run.index < 0) return false;
  const step = run.steps[run.index];
  if (!step) return false;
  if (!Array.isArray(row) || row.length === 0) return false;
  if (!row.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    run.mismatch += 1;
    return false;
  }
  if (run.names.length === 0) {
    const incoming = Array.isArray(names) ? names.map((n) => String(n ?? '')) : [];
    run.names = incoming.length === row.length ? incoming : row.map((_, i) => `#${i + 1}`);
  }
  if (row.length !== run.names.length) {
    run.mismatch += 1;
    return false;
  }
  const window = run.windows[step.id];
  if (!Array.isArray(window)) return false;
  if (window.length >= RUN_MAX_ROWS) {
    run.dropped += 1;
    return false;
  }
  window.push(row.slice());
  return true;
}

/**
 * Zamanı ilerlet: süresi dolan adımı kapat, gerekiyorsa sonraki adıma geç,
 * son adım bittiyse ÖLÇÜMÜ koş.
 *
 * PANEL BUNU ÇAĞIRMAZ (elle adım kararı, 2026-10-30): başsız/komut yolu ve
 * testler için korunur. Panelde adım yalnız düğmeyle ilerler.
 *
 * @returns {{changed:boolean, finished:boolean, step:object|null, result:object|null}}
 */
export function advanceIdentityRun(run, now = 0) {
  const idle = { changed: false, finished: false, step: null, result: null };
  if (!run?.active || run.index < 0) return idle;
  run.now = now;
  const step = run.steps[run.index];
  if (!step) return idle;
  const elapsedMs = now - run.stepStartedAt;
  if (elapsedMs < step.seconds * 1000) return idle;
  return skipIdentityStep(run, now);
}

/**
 * Açık adımı ELLE bitir ve sıradakine geç ("⏭ Adımı bitir"); son adımdaysa
 * testi bitirip ölçümü koşar. Panelde adım geçişi TEK yer burasıdır.
 */
export function skipIdentityStep(run, now = 0) {
  const idle = { changed: false, finished: false, step: null, result: null };
  if (!run?.active || run.index < 0) return idle;
  run.now = now;
  if (run.index < run.steps.length - 1) {
    run.index += 1;
    run.stepStartedAt = now;
    return { changed: true, finished: false, step: run.steps[run.index], result: null };
  }
  return finishIdentityRun(run, now);
}

/** Testi bitir ve ÖLÇ (satır gelmemiş adım da penceresi boş olarak ölçülür). */
export function finishIdentityRun(run, now = 0) {
  if (!run) return { changed: false, finished: false, step: null, result: null };
  run.active = false;
  run.done = true;
  run.cancelled = false;
  run.now = now;
  run.result = identifyColumns({ names: run.names, windows: run.windows });
  return { changed: true, finished: true, step: null, result: run.result };
}

/** Testi iptal et: pencereler ATILIR (yarım pencere ölçülmez). */
export function cancelIdentityRun(run) {
  if (!run) return;
  run.active = false;
  run.done = false;
  run.cancelled = true;
  run.index = -1;
  run.startedAt = null;
  run.stepStartedAt = null;
  run.result = null;
  for (const step of run.steps) run.windows[step.id] = [];
  run.dropped = 0;
  run.mismatch = 0;
}

/**
 * Koşunun pencerelerini TAŞINABİLİR biçime çevirir.
 *
 * Neden: eksen baskınlık eşiğini ölçümle koyabilmek için koşumun HAM
 * pencereleri gerekiyor ve bu pencereler yalnız bellekte duruyor. Panel bu
 * biçimi dosyaya yazar; `scripts/axisCalibration.mjs` AYNI biçimi okur —
 * ikinci bir aktarım biçimi yazma.
 *
 * @returns {{version:number, names:string[], steps:Record<string, number[][]>}|null}
 */
export function identityWindowsPayload(run) {
  if (!run) return null;
  const steps = {};
  for (const step of run.steps || []) {
    const rows = run.windows?.[step.id];
    if (Array.isArray(rows) && rows.length) steps[step.id] = rows;
  }
  return {
    version: 1,
    names: Array.isArray(run.names) ? [...run.names] : [],
    steps,
  };
}

/**
 * Panelin bastığı TEK durum: aktif/done/iptal + hangi adım, kaç saniye, kaç satır.
 *
 * @returns {{active:boolean, done:boolean, cancelled:boolean, index:number,
 *   total:number, step:object|null, elapsedSec:number, remainingSec:number,
 *   samples:number, dropped:number, mismatch:number, text:string, note:string}}
 */
export function identityRunStatus(run, now = 0) {
  const total = Array.isArray(run?.steps) ? run.steps.length : IDENTITY_STEPS.length;
  const base = {
    active: !!run?.active,
    done: !!run?.done,
    cancelled: !!run?.cancelled,
    index: Number.isFinite(run?.index) ? run.index : -1,
    total,
    step: null,
    elapsedSec: 0,
    remainingSec: 0,
    samples: 0,
    dropped: run?.dropped || 0,
    mismatch: run?.mismatch || 0,
    text: RUN_IDLE_TEXT,
    note: '',
  };
  if (!run) return base;
  if (!run.active) {
    if (run.done) {
      return {
        ...base,
        text: RUN_DONE_TEXT,
        samples: 0,
        note: run.result?.noteText || '',
      };
    }
    if (run.cancelled) return { ...base, text: RUN_CANCELLED_TEXT };
    return {
      ...base,
      text: RUN_IDLE_TEXT,
      note: `${run.steps.length} adım · ${identityRunTotalSeconds(run.steps)} s · cihaz akışı bekleniyor`,
    };
  }
  const step = run.steps[run.index] || null;
  if (!step) return base;
  const elapsedSec = Math.max(0, (now - run.stepStartedAt) / 1000);
  const samples = Array.isArray(run.windows[step.id]) ? run.windows[step.id].length : 0;
  return {
    ...base,
    step,
    elapsedSec,
    remainingSec: Math.max(0, step.seconds - elapsedSec),
    samples,
    text: probeRunText({
      index: run.index,
      total,
      step,
      elapsedSec,
      samples,
    }),
    note: step.instruction,
  };
}
