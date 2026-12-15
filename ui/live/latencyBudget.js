/**
 * latencyBudget.js — UÇTAN UCA GECİKME BÜTÇESİ (saf + testli).
 *
 * Aşamalar (canlı sinyal hattı, gerçek kod yollarından damgalanır):
 *   capture   — yakalama: cihaz/köprü noktalarını okuma (`liveFeed.runLiveTurn`)
 *   ledger    — kayıt/defter: eşleştirme (`liveDetectionLedger`, `liveDetectionTrack`)
 *   detection — tespit: gövde/işaret/konum hesabı (`analyzeLiveCells` kalanı)
 *   note      — analiz notu: durum metni (`liveAnalysis.liveAnalysisText`)
 *   render    — panel çizimi: sahne gövdeleri + liste/durum (`livePanel`,
 *               `liveScene.showLiveStructures`, `objectSummary.objectRows`)
 *
 * Kural: bütçe UYDURULMAZ — varsayılan süreler bu makinede gerçek hat üzerinden
 * ölçülen değerlerin üstüne pay konularak seçildi (`reports/canli-sinyal/
 * gecikme-butcesi.md`). Ölçüm yoksa pay/aşım `null`; 0 uydurulmaz.
 * Aşım varsa `over` darboğazı söyler; `bottleneck` en yavaş ÖLÇÜLEN aşamadır.
 */

/** Aşama tanımları — TEK liste; panel/sonda ikinci bir liste yazmaz. */
export const LATENCY_STAGES = Object.freeze([
  // Bütçe = bu makinede ölçülen EN KÖTÜ tur ×2 pay, 5 ms taban, 5 ms yuvarlama
  // (ölçüm: reports/canli-sinyal/gecikme-butcesi.md; gerçek donanım değil).
  { id: "capture", label: "yakalama", budgetMs: 35 },
  { id: "ledger", label: "defter", budgetMs: 5 },
  { id: "detection", label: "tespit", budgetMs: 145 },
  { id: "note", label: "analiz notu", budgetMs: 5 },
  { id: "render", label: "panel çizimi", budgetMs: 170 },
]);

/** Toplam bütçe (ms) — aşamaların toplamıyla tutarlı olmalı (test kilitler). */
export const LATENCY_TOTAL_BUDGET_MS = 360;

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round = (value, digits = 1) => Number(Number(value).toFixed(digits));

const perfNow = () => (
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now()
);

/**
 * Aşama ölçer — üretimde hat boyunca `sample` çağrılır.
 *
 * @param {{now?:() => number, stages?:Array<{id:string}>}} [options]
 */
export function createLatencyMeter({ now = perfNow, stages = LATENCY_STAGES } = {}) {
  const sums = new Map(stages.map((stage) => [stage.id, { ms: 0, count: 0 }]));
  return {
    /** Bir aşama örneği ekle (eksik/bozuk süre yok sayılır). */
    sample(id, ms) {
      const entry = sums.get(id);
      if (!entry) return;
      const n = finite(ms);
      if (n === null || n < 0) return;
      entry.ms += n;
      entry.count += 1;
    },
    /** Aşamayı ölç: fn süresini `id`ye yaz (fn çıktısı aynen döner). */
    measure(id, fn) {
      const started = now();
      try {
        return fn();
      } finally {
        this.sample(id, now() - started);
      }
    },
    reset() {
      for (const entry of sums.values()) {
        entry.ms = 0;
        entry.count = 0;
      }
    },
    /** Örnek başına ortalama sürelerle bütçe anlık görüntüsü. */
    snapshot() {
      return latencyBudget({
        stages: stages.map((stage) => {
          const entry = sums.get(stage.id);
          return {
            id: stage.id,
            ms: entry.count > 0 ? entry.ms / entry.count : null,
            count: entry.count,
          };
        }),
      });
    },
  };
}

/**
 * Aşama sürelerinden bütçe tablosu (saf; ölçüm yoksa pay/aşım `null`).
 *
 * @param {{stages?:Array<{id:string, ms:number|null, count?:number}>,
 *   totalMs?:number|null}} [input]
 */
export function latencyBudget({ stages = [], totalMs = null } = {}) {
  const source = Array.isArray(stages) ? stages.filter(Boolean) : [];
  const rows = LATENCY_STAGES.map((stage) => {
    const sample = source.find((entry) => entry?.id === stage.id);
    const ms = finite(sample?.ms);
    return {
      id: stage.id,
      label: stage.label,
      budgetMs: stage.budgetMs,
      ms: ms === null ? null : round(ms),
      count: Math.max(0, Math.floor(finite(sample?.count) || 0)),
      share: null,
      over: ms === null ? null : ms > stage.budgetMs,
    };
  });
  const measured = rows.filter((row) => row.ms !== null);
  const sum = measured.length ? measured.reduce((acc, row) => acc + row.ms, 0) : null;
  const given = finite(totalMs);
  const total = given !== null ? given : sum;
  for (const row of rows) {
    if (row.ms === null || !(total > 0)) continue;
    row.share = round(row.ms / total, 3);
  }
  const over = rows.filter((row) => row.over === true);
  const slowest = measured.length
    ? measured.reduce((best, row) => (row.ms > best.ms ? row : best))
    : null;
  return {
    stages: rows,
    totalMs: total === null ? null : round(total),
    totalBudgetMs: LATENCY_TOTAL_BUDGET_MS,
    over: over.map((row) => row.id),
    overTotal: total !== null && total > LATENCY_TOTAL_BUDGET_MS,
    bottleneck: slowest
      ? { id: slowest.id, label: slowest.label, ms: slowest.ms, share: slowest.share }
      : null,
  };
}

/**
 * Satır metni — panel/sonda tek biçim. Ölçüm yoksa "ölçülmedi" der (0 yazmaz).
 *
 * @param {ReturnType<typeof latencyBudget>} budget
 * @returns {string}
 */
export function latencyBudgetText(budget) {
  if (!budget || budget.totalMs === null || budget.totalMs === undefined) {
    return "gecikme bütçesi: ölçülmedi";
  }
  const total = `${budget.totalMs} ms / ${budget.totalBudgetMs} ms`;
  const slow = budget.bottleneck
    ? ` · en yavaş ${budget.bottleneck.label} ${budget.bottleneck.ms} ms${budget.bottleneck.share === null ? "" : ` (%${Math.round(budget.bottleneck.share * 100)})`}`
    : "";
  const over = budget.over && budget.over.length
    ? ` · ⚠ bütçeyi aşan: ${budget.over.join(", ")}`
    : " · bütçe içinde";
  return `gecikme bütçesi: ${total}${slow}${over}`;
}
