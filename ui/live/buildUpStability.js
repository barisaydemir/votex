/**
 * buildUpStability.js — "üzerine inşa" hayalet önerisi için otomatik
 * tekrar/kararlılık kapısı.
 *
 * Sözleşme:
 *   - Operatör onayı YOKTUR; kapı yalnız geometri tekrarına bakar.
 *   - Bir öneri, aynı geometriyle `confirmations` ardışık girdide
 *     (analiz veya tarama dilimi) görülmedikçe yayınlanmaz.
 *   - Arada bir girdi kaçarsa seri SIFIRLANIR; "iki önceki" ile eşleşmez.
 *   - Tespit indeksi kimlik değildir: kimlik, eksik köşe + dikdörtgen
 *     boyutudur. Böylece sıra/kutu indeksi kayan aynı öneri izlenebilir.
 *
 * Saf modül: DOM/sahne bilmez; `livePanel` yalnız durumu taşır.
 */

export const BUILD_UP_STABILITY_CONFIRMATIONS = 2;

const DEFAULT_MATCH_TOLERANCE_CELLS = 1.5;
const DEFAULT_MAX_SIZE_RATIO = 0.5;
const FALLBACK_STEP_M = 0.5;

const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : null;

function coordinate(proposal, key) {
  const direct = finite(proposal?.[key]);
  if (direct !== null) return direct;
  return finite(proposal?.missingCorner?.[key]);
}

function sizeRatio(a, b) {
  const left = finite(a);
  const right = finite(b);
  if (left === null && right === null) return 0;
  if (left === null || right === null) return 1;
  const denominator = Math.max(Math.abs(left), Math.abs(right), 1e-6);
  return Math.abs(left - right) / denominator;
}

/**
 * İki hayalet önerisi aynı geometriyi mi anlatıyor?
 *
 * Eksik köşe, `stepM * matchToleranceCells` içinde; genişlik ve uzunluk
 * birbirine göre `maxSizeRatio` içinde olmalıdır. Öneri kimliğinde tespit
 * indeksi KULLANILMAZ.
 */
export function sameBuildUpProposal(a, b, {
  stepM = FALLBACK_STEP_M,
  matchToleranceCells = DEFAULT_MATCH_TOLERANCE_CELLS,
  maxSizeRatio = DEFAULT_MAX_SIZE_RATIO,
} = {}) {
  if (!a || !b) return false;
  const ax = coordinate(a, "x");
  const az = coordinate(a, "z");
  const bx = coordinate(b, "x");
  const bz = coordinate(b, "z");
  if ([ax, az, bx, bz].some((value) => value === null)) return false;
  const step = finite(stepM) > 0 ? Number(stepM) : FALLBACK_STEP_M;
  const tolerance = Math.max(1e-6, step * Math.max(0, Number(matchToleranceCells) || 0));
  if (Math.hypot(ax - bx, az - bz) > tolerance) return false;
  if (sizeRatio(a.widthM, b.widthM) > maxSizeRatio) return false;
  if (sizeRatio(a.lengthM, b.lengthM) > maxSizeRatio) return false;
  return true;
}

/**
 * Ardışık girdiler için kapı durumu.
 *
 * `update(proposals, { stepM })` her analiz/dilimde bir kez çağrılır.
 * Dönen `visible` yalnız kararlılık eşiğini geçen önerilerdir; `pending`
 * ilk kez görülen (henüz gösterilmeyen) adaylardır.
 */
export function createBuildUpStabilityGate(options = {}) {
  const confirmations = Math.max(
    2,
    Math.floor(Number(options.confirmations) || BUILD_UP_STABILITY_CONFIRMATIONS),
  );
  const matchToleranceCells = finite(options.matchToleranceCells) ?? DEFAULT_MATCH_TOLERANCE_CELLS;
  const maxSizeRatio = finite(options.maxSizeRatio) ?? DEFAULT_MAX_SIZE_RATIO;
  let previous = [];
  let revision = 0;

  return {
    get confirmations() {
      return confirmations;
    },

    update(proposals, context = {}) {
      const list = (Array.isArray(proposals) ? proposals : []).filter(Boolean);
      const stepM = finite(context.stepM) > 0 ? Number(context.stepM) : FALLBACK_STEP_M;
      const used = new Set();
      const current = list.map((proposal) => {
        let matched = null;
        for (let index = 0; index < previous.length; index += 1) {
          if (used.has(index)) continue;
          if (!sameBuildUpProposal(previous[index].proposal, proposal, {
            stepM,
            matchToleranceCells,
            maxSizeRatio,
          })) continue;
          used.add(index);
          matched = previous[index];
          break;
        }
        return {
          proposal,
          streak: matched ? matched.streak + 1 : 1,
        };
      });
      previous = current;
      revision += 1;
      const visible = current
        .filter((entry) => entry.streak >= confirmations)
        .map((entry) => entry.proposal);
      return {
        visible,
        rawCount: list.length,
        visibleCount: visible.length,
        pendingCount: list.length - visible.length,
        confirmations,
        revision,
      };
    },

    reset() {
      previous = [];
      revision += 1;
    },
  };
}
