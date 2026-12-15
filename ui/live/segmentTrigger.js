/**
 * segmentTrigger.js — PERİYOTLU KAYIT: hangi bulgu bölütü kapatır? (saf, testli)
 *
 * Operatör isteği: "önemli boşluk / tünel / oda / kompakt metal bulunduğunda
 * kayıt sonlansın, yenisi başlasın". Karar BURADA verilir; dosyayı açıp kapatan
 * kod Rust'tadır (`session_record::rotate` → `link_record_rotate`). UI'dan
 * `stop` + `start` yapmak satırı/carry baytını böler — bu yüzden panel yalnız
 * "döndür" DER, yazıcı satır sınırında keser.
 *
 * EŞİKLER UYDURULMAZ: hepsi mevcut üretim sözlüğünden okunur —
 *   · `VOID_MIN_SPAN_M`        (ölçülmüş en küçük boşluk açıklığı)
 *   · `detectionClaim`         (yapı mı? üç durumlu iddia)
 *   · `metalSignature.SPREAD_SHARP` / `METAL_CLASS.PRECIOUS` (kompakt metal)
 *   · `structureMerge.detectionBox` (aynı cismin kutusu — kimlik kaybı bastırması)
 * Politika sayıları (onay turu, min/tavan süre) TEK YERDE: `SEGMENT_POLICY_DEFAULTS`.
 * Ölçülen varsayılanlar: onay 3 tur · en az 20 s · 180 s tavan (rapor:
 * `reports/kayit/periyotlu-kayit.md`).
 */

import { detectionClaim } from "../hybrid/detectionClass.js";
import { METAL_CLASS, SPREAD_SHARP } from "../hybrid/metalSignature.js";
import { VOID_MIN_SPAN_M } from "../hybrid/structureTiers.js";
import { LOW_FIELD_TYPES } from "./liveDetectionLedger.js";
import { detectionBox } from "./structureMerge.js";

/**
 * Politika varsayılanları — DEĞİŞTİRİLECEK TEK YER.
 *
 * `auto`: otomatik bölütleme açık mı (kapalıyken yalnız elle "bölütü kapat").
 * `confirmPasses`: aynı tespit kaç analiz turu üst üste görülmeli (2,5 s ritimde
 *   3 tur ≈ 7,5 s) — tek karelik sıçrama dosya kesmez.
 * `minSegmentMs`: bir bölüt en az bu kadar sürer; art arda bulgular tek dosyada.
 * `maxSegmentMs`: tavan — bulgu olmasa da bölüt bu sürede kesilir (0 = kapalı).
 * `suppressMs`: kimliği yenilenen AYNI cismin kutu örtüşmesiyle bastırılma süresi.
 */
export const SEGMENT_POLICY_DEFAULTS = Object.freeze({
  auto: true,
  confirmPasses: 3,
  minSegmentMs: 20_000,
  maxSegmentMs: 180_000,
  suppressMs: 15_000,
});

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Politikayı normalize et: eksik/bozuk alan varsayılana düşer, sınırlar kırpılır.
 * `maxSegmentMs: 0` tavanı KAPATIR (0 = yok); `minSegmentMs` tavanı aşamaz.
 */
export function normaliseSegmentPolicy(raw = {}) {
  const input = raw && typeof raw === "object" ? raw : {};
  const confirm = Math.max(1, Math.round(num(input.confirmPasses) ?? SEGMENT_POLICY_DEFAULTS.confirmPasses));
  const min = Math.max(0, Math.round(num(input.minSegmentMs) ?? SEGMENT_POLICY_DEFAULTS.minSegmentMs));
  const rawMax = num(input.maxSegmentMs);
  const max = rawMax === null ? SEGMENT_POLICY_DEFAULTS.maxSegmentMs : Math.max(0, Math.round(rawMax));
  const suppress = Math.max(0, Math.round(num(input.suppressMs) ?? SEGMENT_POLICY_DEFAULTS.suppressMs));
  return {
    auto: input.auto === undefined ? SEGMENT_POLICY_DEFAULTS.auto : input.auto !== false,
    confirmPasses: confirm,
    minSegmentMs: min,
    // Tavan varsa min'den küçük olamaz (yoksa bölüt hiç kapanmazdı).
    maxSegmentMs: max > 0 ? Math.max(max, min) : 0,
    suppressMs: suppress,
  };
}

/** Ölçülen ayak izi (uzun kenar, m) — ölçü yoksa `null`. */
export function detectionSpan(det) {
  const values = [Number(det?.widthM), Number(det?.lengthM)].filter(
    (v) => Number.isFinite(v) && v > 0,
  );
  return values.length ? Math.max(...values) : null;
}

/** Kompakt metal mi? Motorun kendi sınıfı/ölçüsü — ikinci eşik yazılmaz. */
export function compactMetal(det) {
  if (String(det?.type) !== "metal") return false;
  if (String(det?.metalClass || "") === METAL_CLASS.PRECIOUS) return true;
  const spread = Number(det?.metalSpread);
  return Number.isFinite(spread) && spread <= SPREAD_SHARP;
}

/**
 * Tespit "önemli bulgu" mu? (tek karar yeri)
 * @returns {{ok:boolean, kind:string|null, why:string}}
 */
export function segmentSignificance(det) {
  const type = String(det?.type || "");
  if (!type) return { ok: false, kind: null, why: "tür yok" };
  if (type === "metal") {
    if (!compactMetal(det)) {
      return {
        ok: false,
        kind: null,
        why: `metal kompakt değil (yayılım ${det?.metalSpread ?? "ölçülmedi"})`,
      };
    }
    return { ok: true, kind: "metal", why: "kompakt/değerli metal sınıfı" };
  }
  if (!LOW_FIELD_TYPES.includes(type)) {
    return { ok: false, kind: null, why: `düşük aile değil (${type})` };
  }
  const span = detectionSpan(det);
  if (span === null) return { ok: false, kind: null, why: "ölçülmüş ayak izi yok" };
  if (span < VOID_MIN_SPAN_M) {
    return { ok: false, kind: null, why: `açıklık ${span} m < ${VOID_MIN_SPAN_M} m (gürültü)` };
  }
  // ODA/TÜNEL iddiası ölçülmüş simetri ister: "yapı adayı" ya da "sınıf
  // belirsiz" bölüt KESMEZ — kanıt kadar iddia.
  if (type === "chamber" || type === "tunnel") {
    const claim = detectionClaim(det);
    if (claim.isStructure !== true) {
      return { ok: false, kind: null, why: `yapı iddiası yok (${claim.state})` };
    }
    return { ok: true, kind: type, why: `yapı iddiası + ${span} m açıklık` };
  }
  return { ok: true, kind: "void", why: `boşluk ${span} m açıklık` };
}

/** Defter yaşı: kaç analiz turu üst üste (bayat değil) görüldü. */
export function confirmedPasses(det) {
  const ledger = det?.ledger || {};
  if (ledger.stale === true) return 0;
  const first = Number(ledger.firstPass);
  const last = Number(ledger.lastPass);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return 1;
  return Math.max(1, last - first + 1);
}

/** İki kutunun kesişim ALANI > 0 mı (kenar teması "aynı cisim" DEĞİL). */
function boxesOverlap(a, b) {
  if (!a || !b) return false;
  const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const dz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return dx > 0 && dz > 0;
}

/**
 * Bölütleyici: analiz turundan sonra `evaluate` çağrılır.
 *
 * Durum UI'da tutulur (ızgara dondurma ve defter gibi): bölüt dönüşü bunları
 * SIFIRLAMAZ — aynı cisim yeni bölütte "yeni" sayılırsa kesme döngüsü doğar.
 *
 * @param {object} [policy] — `normaliseSegmentPolicy` girdisi
 */
export function createSegmenter(policy = {}) {
  let config = normaliseSegmentPolicy(policy);
  let used = new Set();
  let segmentStartMs = null;
  let lastTriggerMs = -Infinity;
  let lastBox = null;

  const reset = (nowMs = Date.now()) => {
    used = new Set();
    segmentStartMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    lastTriggerMs = -Infinity;
    lastBox = null;
  };

  return {
    get policy() {
      return { ...config };
    },
    /** Politikayı değiştir (tek yer); durum korunur. */
    setPolicy(next) {
      config = normaliseSegmentPolicy({ ...config, ...(next || {}) });
      return { ...config };
    },
    reset,
    /**
     * @param {{detections?:Array, nowMs?:number}} [input]
     * @returns {{rotate:boolean, reason:string|null, trigger:object|null,
     *   forced:boolean, blockedByMin:number, suppressed:number}}
     */
    evaluate({ detections = [], nowMs = Date.now() } = {}) {
      const now = Number(nowMs);
      const at = Number.isFinite(now) ? now : Date.now();
      if (segmentStartMs === null) segmentStartMs = at;
      const empty = { rotate: false, reason: null, trigger: null, forced: false, blockedByMin: 0, suppressed: 0 };
      if (!config.auto) return empty;

      const elapsed = at - segmentStartMs;
      // TAVAN: bulgu olmasa da bölüt kesilir (dosya şişmesin).
      if (config.maxSegmentMs > 0 && elapsed >= config.maxSegmentMs) {
        segmentStartMs = at;
        lastTriggerMs = at;
        return { rotate: true, reason: `tavan ${Math.round(config.maxSegmentMs / 1000)} s`, trigger: null, forced: true, blockedByMin: 0, suppressed: 0 };
      }

      let blockedByMin = 0;
      let suppressed = 0;
      const candidates = [];
      for (const det of Array.isArray(detections) ? detections : []) {
        const sig = segmentSignificance(det);
        if (!sig.ok) continue;
        if (confirmedPasses(det) < config.confirmPasses) continue;
        const id = String(det?.ledger?.id || "");
        if (id && used.has(id)) continue;
        const box = detectionBox(det);
        // KİMLİK KAYBI: defter aynı cismi yeni kimlikle yazarsa kutu örtüşmesi
        // onu "aynı cisim" sayar — `structureMerge.detectionBox` TEK kural.
        if (box && lastBox && at - lastTriggerMs <= config.suppressMs && boxesOverlap(box, lastBox)) {
          suppressed += 1;
          if (id) used.add(id);
          continue;
        }
        candidates.push({ det, sig, id, box, age: confirmedPasses(det) });
      }
      if (!candidates.length) return { ...empty, blockedByMin, suppressed };

      // Aynı turda birden çok aday: en olgun (en çok tur görülen) kazanır.
      candidates.sort((a, b) => b.age - a.age);
      const chosen = candidates[0];
      if (elapsed < config.minSegmentMs) {
        return { ...empty, blockedByMin: blockedByMin + 1, suppressed };
      }
      if (chosen.id) used.add(chosen.id);
      segmentStartMs = at;
      lastTriggerMs = at;
      lastBox = chosen.box;
      return {
        rotate: true,
        reason: chosen.sig.why,
        trigger: {
          atMs: at,
          kind: chosen.sig.kind,
          why: chosen.sig.why,
          id: chosen.id || null,
          spanM: detectionSpan(chosen.det),
          age: chosen.age,
          dropped: candidates.length - 1,
        },
        forced: false,
        blockedByMin,
        suppressed,
      };
    },
  };
}
