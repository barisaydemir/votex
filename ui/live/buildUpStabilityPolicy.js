/**
 * buildUpStabilityPolicy.js — "üzerine inşa" hayalet önerisi için KARŞILAŞTIRMA
 * politikaları.
 *
 * ÜRETİM KAPISI BURADA DEĞİLDİR: canlı panel `buildUpStability.js` içindeki
 * 2/2 ardışık kapıyı kullanır. Bu modül yalnız gerçek replay dizilerinde
 * "hangi politika kaç öneri gösterir, kaçını gizler?" sorusunu ölçmek için
 * aynı eşleştirme sözleşmesini genelleştirir.
 *
 * Politika alanları:
 *   - `window`: bir adayın kaç ardışık girdi boyunca canlı kaldığı.
 *   - `required` / `threshold`: gösterim eşiği. `decay` yoksa bu bir SAYIDIR
 *     (2/3 = üç girdide iki kez). `decay` varsa ağırlıklı puandır.
 *   - `decay`: eşleşen adayın önceki puanı `decay` ile çarpılıp 1 eklenir.
 *     Boşlukta puan taşınmaz; pencere dışına çıkan aday düşer.
 *   - `identity`: `corner` eksik köşe + boyut; `size` yalnız boyut.
 *
 * Saf modül: DOM, sahne ve kayıt okuma bilmez.
 */

import { sameBuildUpProposal } from "./buildUpStability.js";

const DEFAULT_MATCH_TOLERANCE_CELLS = 1.5;
const DEFAULT_MAX_SIZE_RATIO = 0.5;
const FALLBACK_STEP_M = 0.5;

const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : null;

function sizeRatio(a, b) {
  const left = finite(a);
  const right = finite(b);
  if (left === null && right === null) return 0;
  if (left === null || right === null) return 1;
  return Math.abs(left - right) / Math.max(Math.abs(left), Math.abs(right), 1e-6);
}

/** Politika kimliğine göre iki öneriyi eşleştirir. */
export function samePolicyProposal(a, b, policy = {}, options = {}) {
  if (!a || !b) return false;
  const identity = policy.identity === "size" ? "size" : "corner";
  if (identity === "size") {
    const maxSizeRatio = finite(policy.maxSizeRatio) ?? finite(options.maxSizeRatio)
      ?? DEFAULT_MAX_SIZE_RATIO;
    return sizeRatio(a.widthM, b.widthM) <= maxSizeRatio
      && sizeRatio(a.lengthM, b.lengthM) <= maxSizeRatio;
  }
  return sameBuildUpProposal(a, b, {
    stepM: finite(options.stepM) > 0 ? Number(options.stepM) : FALLBACK_STEP_M,
    matchToleranceCells: finite(policy.matchToleranceCells)
      ?? finite(options.matchToleranceCells)
      ?? DEFAULT_MATCH_TOLERANCE_CELLS,
    maxSizeRatio: finite(policy.maxSizeRatio)
      ?? finite(options.maxSizeRatio)
      ?? DEFAULT_MAX_SIZE_RATIO,
  });
}

/**
 * Gerçek replay dizilerinde karşılaştırılacak politikalar.
 *
 * İlk satır üretim kapısının birebir karşılığıdır; kalanlar canlıya BAĞLANMAZ.
 */
export const STABILITY_POLICIES = Object.freeze([
  {
    id: "2/2 · üretim (ardışık)",
    window: 2,
    required: 2,
    identity: "corner",
  },
  {
    id: "2/3 · bir boşluk toleranslı",
    window: 3,
    required: 2,
    identity: "corner",
  },
  {
    id: "3/4 · iki boşluk toleranslı",
    window: 4,
    required: 3,
    identity: "corner",
  },
  {
    id: "3/5 · geniş pencere",
    window: 5,
    required: 3,
    identity: "corner",
  },
  {
    id: "2/3 · geniş eşleme",
    window: 3,
    required: 2,
    identity: "corner",
    matchToleranceCells: 2.5,
    maxSizeRatio: 0.65,
  },
  {
    id: "2/3 · yalnız boyut kimliği",
    window: 3,
    required: 2,
    identity: "size",
  },
  {
    id: "2/3 · decay 0,5",
    window: 3,
    threshold: 1.5,
    decay: 0.5,
    identity: "corner",
  },
]);

/**
 * Politika kapısı. `update(proposals, { stepM, index })` her analiz/dilimde
 * bir kez çağrılır; `index` verilmezse kendi sayaçını kullanır.
 */
export function createBuildUpStabilityPolicyGate(policy = {}, options = {}) {
  const window = Math.max(2, Math.floor(Number(policy.window) || 2));
  const decay = finite(policy.decay);
  const threshold = decay !== null && decay >= 0 && decay < 1
    ? Math.max(1, Number(policy.threshold) || 1.5)
    : Math.max(2, Number(policy.required ?? policy.threshold) || 2);
  const identity = policy.identity === "size" ? "size" : "corner";
  const matchToleranceCells = finite(policy.matchToleranceCells)
    ?? finite(options.matchToleranceCells)
    ?? DEFAULT_MATCH_TOLERANCE_CELLS;
  const maxSizeRatio = finite(policy.maxSizeRatio)
    ?? finite(options.maxSizeRatio)
    ?? DEFAULT_MAX_SIZE_RATIO;
  let previous = [];
  let revision = 0;
  let stepIndex = -1;

  function scoreFor(matched) {
    if (!matched) return 1;
    if (decay !== null && decay >= 0 && decay < 1) return 1 + matched.score * decay;
    return matched.score + 1;
  }

  return {
    get policyId() {
      return String(policy.id || "policy");
    },
    get window() {
      return window;
    },
    get threshold() {
      return threshold;
    },

    update(proposals, context = {}) {
      stepIndex += 1;
      const index = finite(context.index) ?? stepIndex;
      const stepM = finite(context.stepM) > 0 ? Number(context.stepM) : FALLBACK_STEP_M;
      const list = (Array.isArray(proposals) ? proposals : []).filter(Boolean);
      const used = new Set();
      const current = list.map((proposal) => {
        let matched = null;
        let matchedIndex = -1;
        for (let i = 0; i < previous.length; i += 1) {
          if (used.has(i)) continue;
          if (index - previous[i].lastIndex >= window) continue;
          if (!samePolicyProposal(previous[i].proposal, proposal, {
            identity,
            matchToleranceCells,
            maxSizeRatio,
          }, { stepM })) continue;
          used.add(i);
          matched = previous[i];
          matchedIndex = i;
          break;
        }
        return {
          proposal,
          score: scoreFor(matched),
          lastIndex: index,
          matchedIndex,
        };
      });

      // Eşleşmeyen eski adaylar bir girdi daha yaşar: 2/3 ve 3/4'ün "bir
      // boşluk" toleransı buradan gelir. Pencere dışına çıkan aday düşer.
      const retained = previous
        .filter((entry, i) => !used.has(i) && index - entry.lastIndex < window)
        .map((entry) => ({ ...entry }));
      previous = [...current, ...retained];
      revision += 1;
      const visible = current
        .filter((entry) => entry.score + 1e-9 >= threshold)
        .map((entry) => entry.proposal);
      return {
        visible,
        rawCount: list.length,
        visibleCount: visible.length,
        pendingCount: list.length - visible.length,
        pending: current
          .filter((entry) => entry.score + 1e-9 < threshold)
          .map((entry) => entry.proposal),
        threshold,
        window,
        revision,
      };
    },

    reset() {
      previous = [];
      revision += 1;
      stepIndex = -1;
    },
  };
}
