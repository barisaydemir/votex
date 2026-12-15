/**
 * channelPosition.js — KANAL SÖZLÜĞÜNE BAĞLI KONUM MODÜLÜ (saf, arayüzsüz).
 *
 * Bu modül 12 kanallı akıştan konum üretir ama sütunları SABİT SAYMAZ:
 * kanal→rol eşlemesi `device/channelRoles` sözlüğünden çözülür. Böylece alan
 * eşleme ekranında Bx #7 seçilirse (monitörde Yön X) modül konum uydurmaz;
 * `konum hesaplanamıyor` + eksik/çelişkili girdiyi yazar.
 *
 * Girdi sözleşmesi (hepsi ÖLÇÜLEN kanallardan):
 *   #1–#3  ivme üçlüsü        → adım darbesi (yerçekimi tabanına göre tepe)
 *   #2/#3  eğim (ayrıca)      → ivme üçlüsünün parçası; mutlak konum değil
 *   #4–#6  jiroskop (rol anahtarı bx/by/bz) → dönüş/sinyal kanıtı (baş DEĞİL;
 *          ölçüldü: manyetik değil — `channelRoles` ölçülen kanal haritası)
 *   #7–#9  yön/pusula üçlüsü  → eğim telafili baş (bearing)
 *   #12    sayaç/ölçüm        → sinyal kaybı ve örnek ilerlemesi
 *
 * Hesap ÇEKİRDEĞİ `device/magneticPosition`tir; burada ikinci bir adım/baş
 * formülü yoktur. Yapılan iş: ham satırı kanal sözlüğüyle KANONİK satıra
 * çevirmek, eşleme kapısını uygulamak, sıçrama/kayıp/gürültü durumlarını
 * raporlamak ve belirsizlik/güveni tek sözleşmede dışarı vermek.
 *
 * SINIR: konum GÖRELİDİR; başlangıç (0,0), adım boyu ölçülmediyse varsayım,
 * belirsizlik/güven bir MODELDİR. #2/#3 eğimdir; mutlak dünya konumu iddiası
 * yoktur.
 */

import {
  channelIdOf,
  channelSemanticOf,
  roleChannelWarnings,
} from "../device/channelRoles.js";
import { createMagneticPositionTracker, positionUncertainty } from "../device/magneticPosition.js";

/** Modül sürümü — çıktı alanlarının anlamı bununla eşlenir. */
export const CHANNEL_POSITION_VERSION = 1;

/** Konum kaynağı: kanal sözlüğü + manyetik baş/adım (göreli). */
export const CHANNEL_POSITION_SOURCE = "channel-dictionary-dead-reckoning";

/** Sıçrama kapısı: ivme üçlüsünün büyüklük farkı bu eşiği aşarsa satır reddedilir. */
export const CHANNEL_POSITION_SPIKE_ACCEL = 240;

/** Sinyal kaybı: gerekli tüm kanallar bu kadar satır değişmezse akış ölü sayılır. */
export const CHANNEL_POSITION_LOSS_ROWS = 60;

/** Gürültü EMA'sı: yön üçlüsünün satırlar arası mutlak değişimi. */
export const CHANNEL_POSITION_NOISE_ALPHA = 0.1;

const REQUIRED_ROLES = Object.freeze([
  ["bx", "B üçlüsü X (#4 jiroskop)"],
  ["by", "B üçlüsü Y (#5 jiroskop)"],
  ["bz", "B üçlüsü Z (#6 jiroskop)"],
]);

const REQUIRED_SEMANTICS = Object.freeze([
  ["accel_1", "#1", "ivme #1"],
  ["tilt_x", "#2", "eğim #2"],
  ["tilt_y", "#3", "eğim #3"],
  ["heading_x", "#7", "yön #7"],
  ["heading_y", "#8", "yön #8"],
  ["heading_z", "#9", "yön #9"],
]);

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const clamp01 = (value) => Math.min(1, Math.max(0, value));
const coordText = (value) => Number(value).toFixed(2).replace(".", ",");

/** Alan adının kanal numarası; adlı sütunda `null`. */
function channelNumber(field) {
  const id = channelIdOf(field);
  return id === null ? null : id;
}

/**
 * Ham akışın alan listesinden kanal indekslerini çıkarır.
 *
 * @param {{fields?:string[], roles?:Object}} [input]
 * @returns {{ok:boolean, reason:string, missing:string[], conflicts:string[],
 *   channels:Object, notes:string[]}}
 */
export function resolveChannelPositionInputs({ fields = [], roles = {} } = {}) {
  const names = (Array.isArray(fields) ? fields : [])
    .map((field) => String(field ?? "").trim())
    .filter(Boolean);
  const cleanRoles = roles && typeof roles === "object" ? roles : {};
  const missing = [];
  const conflicts = Array.isArray(roleChannelWarnings(cleanRoles))
    ? roleChannelWarnings(cleanRoles)
    : [];
  const channels = {};

  if (!names.length) missing.push("akış alanları (henüz satır gelmedi)");

  // Kanal adı → indeks (ilk görülen; yinelenen ad ikinci kez okunmaz).
  const indexOf = new Map();
  names.forEach((name, index) => {
    if (!indexOf.has(name)) indexOf.set(name, index);
  });
  const semanticIndex = new Map();
  names.forEach((name, index) => {
    const semantic = channelSemanticOf(name);
    if (semantic && !semanticIndex.has(semantic.kind)) semanticIndex.set(semantic.kind, index);
  });

  // 1) Zorunlu roller: Bx/By/Bz eşlenmiş ve akışta var olmalı.
  for (const [role, label] of REQUIRED_ROLES) {
    const field = String(cleanRoles[role] ?? "").trim();
    if (!field) {
      missing.push(label);
      continue;
    }
    const index = indexOf.get(field);
    if (index === undefined) {
      missing.push(`${label} (${field} akışta yok)`);
      continue;
    }
    channels[role] = index;
    channels[`${role}Field`] = field;
  }

  // 2) Sözlükten gelen zorunlu ölçüm kanalları.
  for (const [kind, channel, label] of REQUIRED_SEMANTICS) {
    const index = semanticIndex.get(kind);
    if (index === undefined) {
      // #1 ivme üçlüsünün ölçülen eksenidir; sözlükte yoksa numarasından bulunur.
      if (kind === "accel_1") {
        const legacy = names.findIndex((name) => channelNumber(name) === 1);
        if (legacy >= 0) {
          channels.ax = legacy;
          continue;
        }
      }
      missing.push(label);
      continue;
    }
    channels[kind] = index;
    channels[`${kind}Field`] = names[index] || channel;
    // #1 ivme üçlüsünün ölçülen eksenidir; kanonik satırın ilk bileşeni
    // buradan okunur.
    if (kind === "accel_1") channels.ax = index;
  }

  // 3) İsteğe bağlı ölçüm/sayaç kanalı: yoksa konum üretimi sürer, sinyal
  //    kaybı gerekçesi yalnız diğer kanallardan okunur; "ölçüldü" denmez.
  const valueField = String(cleanRoles.value ?? "").trim();
  if (valueField) {
    const index = indexOf.get(valueField);
    // Sayaç/ölçüm İSTEĞE BAĞLIDIR: eşlenmemişse konum üretimi sürer; kayıp
    // gerekçesi yalnız ivme/yön değişiminden okunur. "Ölçüldü" denmez.
    if (index !== undefined) {
      channels.value = index;
      channels.valueField = valueField;
    }
  }

  // B üçlüsü aynı sütuna bağlanamaz (aynı değeri üç eksen saymak |B|'yi şişirir).
  const bIndices = ["bx", "by", "bz"].map((role) => channels[role]).filter((index) => index !== undefined);
  if (new Set(bIndices).size !== bIndices.length) {
    conflicts.push("Bx/By/Bz aynı kanala bağlanmış — üç eksen ayrı ölçülmeli");
  }

  const ok = missing.length === 0 && conflicts.length === 0;
  const reason = ok
    ? ""
    : `konum hesaplanamıyor — ${conflicts[0] || missing[0]}`;
  return {
    ok,
    reason,
    missing,
    conflicts,
    channels: { ...channels },
    notes: [
      "#2/#3 eğimdir; konum çifti değil — iz göreli",
      "B üçlüsü #4–#6 jiroskop; baş #7–#9 pusula üçlüsünden",
    ],
  };
}

/** Kanal haritasından kanonik 12'li satır üret (eksik/bozuk değer → null). */
function canonicalRow(row, channels) {
  const read = (index) => {
    const value = Number(row?.[index]);
    return Number.isFinite(value) ? value : null;
  };
  const ax = read(channels.ax);
  const ay = read(channels.tilt_x);
  const az = read(channels.tilt_y);
  const bx = read(channels.bx);
  const by = read(channels.by);
  const bz = read(channels.bz);
  const hx = read(channels.heading_x);
  const hy = read(channels.heading_y);
  const hz = read(channels.heading_z);
  const value = channels.value === undefined ? 0 : read(channels.value);
  if ([ax, ay, az, bx, by, bz, hx, hy, hz].some((v) => v === null)) return null;
  if (value === null) return null;
  // Kanonik satır: ivme #1–#3 → 0..2, manyetik baş #7–#9 → 6..8.
  return [ax, ay, az, bx, by, bz, hx, hy, hz, 0, 0, value];
}

/**
 * CANLI kanal-konum izleyicisi.
 *
 * `pushRow` ham satırı tüketir; `snapshot` o ana kadarki konum + belirsizlik +
 * güven + eksik/çelişkili girdi raporunu döndürür.
 *
 * @param {{roles?:Object, fields?:string[], stepLengthM?:number, ...}} [options]
 */
export function createChannelPosition(options = {}) {
  const tracker = createMagneticPositionTracker(options);
  let mapping = resolveChannelPositionInputs(options);
  let samples = 0;
  let accepted = 0;
  let skipped = 0;
  let invalid = 0;
  let spikes = 0;
  let stillRows = 0;
  let lost = false;
  let noiseEma = 0;
  let previousAccel = null;
  let previousHeading = null;
  let previousLossKey = "";
  let lastAnomaly = null;
  let lastValue = null;
  let lastSnapshot = null;

  function failureSnapshot() {
    return {
      ok: false,
      mode: CHANNEL_POSITION_SOURCE,
      version: CHANNEL_POSITION_VERSION,
      reason: mapping.reason,
      position: null,
      x: null,
      y: null,
      uncertaintyM: 0,
      uncertainty: null,
      confidence: { score: 0, label: "none", reason: mapping.reason },
      channels: mapping.channels,
      missing: mapping.missing,
      conflicts: mapping.conflicts,
      missingSignals: [
        ...mapping.missing.map((item) => `eksik girdi: ${item}`),
        ...mapping.conflicts.map((item) => `çelişkili eşleme: ${item}`),
      ],
      notes: mapping.notes,
      samples,
      accepted,
      skipped,
      invalid,
      spikes,
      lost: false,
      stale: false,
      signals: { dictionary: false, acceleration: false, heading: false, anomaly: false, value: false },
    };
  }

  function snapshot() {
    if (!mapping.ok) {
      lastSnapshot = failureSnapshot();
      return lastSnapshot;
    }
    const core = tracker.snapshot();
    const pathM = Math.max(0, Number(core.pathM) || 0);
    const steps = Math.max(0, Number(core.steps) || 0);
    const noiseM = Number(Math.min(1.5, noiseEma * 0.01 * Math.max(1, steps)).toFixed(3));
    const lossM = lost ? Number(Math.min(5, stillRows * 0.02).toFixed(3)) : 0;
    const uncertaintyM = Number(((Number(core.uncertaintyM) || 0) + noiseM + lossM).toFixed(3));
    const uncertainty = pathM > 0
      ? positionUncertainty({
        steps,
        stepLengthM: Number(core.stepLengthM) || undefined,
        pathM,
        stepLengthErrorRatio: core.calibration?.stepLengthErrorRatio,
        headingErrorDeg: core.calibration?.headingErrorDeg,
      })
      : null;
    // Güven MODELİ (olasılık değil): kalibrasyon tabanı − belirsizlik/yol
    // cezası. Çekirdek bu etiketi taşımaz; ikinci bir belirsizlik formülü
    // yazmıyoruz, yalnız çekirdeğin `driftPct`ini okuyoruz.
    const driftPct = Math.max(0, Number(core.driftPct) || 0);
    const base = core.calibrationStatus === "calibrated" ? 0.9 : 0.6;
    const driftPenalty = pathM > 0 ? Math.min(0.45, (driftPct / 100) * 0.45) : 0.45;
    const baseScore = clamp01(base - driftPenalty);
    const penalty = Math.min(0.35, noiseM / Math.max(1, pathM)) + (lost ? 0.2 : 0);
    const score = Number(clamp01(baseScore - penalty).toFixed(3));
    const label = score >= 0.7 ? "high" : score >= 0.45 ? "medium" : score > 0 ? "low" : "none";
    const usable = core.ok === true;
    const reason = lost
      ? "sinyal kaybı — son konum korunuyor"
      : (usable ? "" : (core.reason || "konum üretilemedi"));
    lastSnapshot = {
      ...core,
      ok: usable,
      mode: CHANNEL_POSITION_SOURCE,
      version: CHANNEL_POSITION_VERSION,
      reason,
      position: usable && finite(Number(core.x)) && finite(Number(core.y))
        ? { x: Number(core.x), y: Number(core.y) }
        : null,
      x: usable ? Number(core.x) : null,
      y: usable ? Number(core.y) : null,
      uncertaintyM,
      uncertainty: uncertainty
        ? { ...uncertainty, totalM: uncertaintyM, noiseM, lossM }
        : null,
      confidence: {
        score,
        label,
        reason: lost
          ? "sinyal kaybı — belirsizlik büyüyor"
          : `${core.calibrationStatus === "calibrated" ? "kalibre" : "kalibrasyonsuz"} model · belirsizlik %${coordText(driftPct)} · gürültü +${coordText(noiseM)} m`,
      },
      channels: mapping.channels,
      missing: mapping.missing,
      conflicts: mapping.conflicts,
      notes: mapping.notes,
      samples,
      accepted,
      skipped,
      invalid,
      spikes,
      lost,
      stale: lost,
      anomalyB: lastAnomaly,
      value: lastValue,
      signals: {
        ...(core.signals || {}),
        dictionary: true,
        acceleration: (Number(core.rows) || 0) > 0,
        heading: finite(Number(core.headingDeg)),
        stepPulse: steps > 0,
        anomaly: lastAnomaly !== null,
        value: lastValue !== null,
      },
      missingSignals: [
        ...(Array.isArray(core.missingSignals) ? core.missingSignals : []),
        ...(mapping.channels.value === undefined ? ["sayaç/ölçüm kanalı eşlenmedi — kayıp yalnız ivme/yön değişiminden okunur"] : []),
      ],
    };
    return lastSnapshot;
  }

  function pushRow(row) {
    samples += 1;
    if (!mapping.ok) return snapshot();
    const canonical = canonicalRow(row, mapping.channels);
    if (!canonical) {
      invalid += 1;
      return snapshot();
    }
    const [ax, ay, az, bx, by, bz, hx, hy, hz, , , value] = canonical;
    const accel = Math.hypot(ax, ay, az);
    const heading = [hx, hy, hz];
    const lossKey = canonical.join("|");
    if (lossKey === previousLossKey) stillRows += 1;
    else {
      stillRows = 0;
      lost = false;
    }
    previousLossKey = lossKey;
    lastValue = value;
    lastAnomaly = Number(Math.hypot(bx, by, bz).toFixed(3));

    // Sıçrama: ivme büyüklüğü tek satırda eşiği aşarsa adım sayılmaz.
    if (previousAccel !== null && Math.abs(accel - previousAccel) > CHANNEL_POSITION_SPIKE_ACCEL) {
      spikes += 1;
      skipped += 1;
      previousAccel = accel;
      previousHeading = heading;
      return snapshot();
    }
    previousAccel = accel;

    // Gürültü: yön üçlüsünün satırlar arası mutlak değişimi (adım darbesinden bağımsız).
    if (previousHeading) {
      const delta = Math.abs(hx - previousHeading[0])
        + Math.abs(hy - previousHeading[1])
        + Math.abs(hz - previousHeading[2]);
      noiseEma = CHANNEL_POSITION_NOISE_ALPHA * delta
        + (1 - CHANNEL_POSITION_NOISE_ALPHA) * noiseEma;
    }
    previousHeading = heading;

    if (stillRows >= CHANNEL_POSITION_LOSS_ROWS) {
      lost = true;
      skipped += 1;
      return snapshot();
    }

    tracker.pushRow(canonical);
    accepted += 1;
    return snapshot();
  }

  return {
    get mapping() { return mapping; },
    setMapping({ roles = {}, fields = [] } = {}) {
      mapping = resolveChannelPositionInputs({ roles, fields });
      tracker.reset();
      samples = 0;
      accepted = 0;
      skipped = 0;
      invalid = 0;
      spikes = 0;
      stillRows = 0;
      lost = false;
      noiseEma = 0;
      previousAccel = null;
      previousHeading = null;
      previousLossKey = "";
      lastAnomaly = null;
      lastValue = null;
      lastSnapshot = null;
      return mapping;
    },
    pushRow,
    snapshot,
    reset() {
      tracker.reset();
      samples = 0;
      accepted = 0;
      skipped = 0;
      invalid = 0;
      spikes = 0;
      stillRows = 0;
      lost = false;
      noiseEma = 0;
      previousAccel = null;
      previousHeading = null;
      previousLossKey = "";
      lastAnomaly = null;
      lastValue = null;
      lastSnapshot = null;
    },
  };
}

/** Konum satırının tek künyesi — panel kendi cümlesini kurmaz. */
export function channelPositionNote(result) {
  if (!result || result.ok !== true) {
    return String(result?.reason || "konum hesaplanamıyor — girdi yok");
  }
  const x = Number(result.position?.x ?? result.x);
  const y = Number(result.position?.y ?? result.y);
  if (!finite(x) || !finite(y)) return "konum hesaplanamıyor — konum üretilemedi";
  const bits = [`konum: (${coordText(x)}, ${coordText(y)}) m (göreli)`];
  bits.push(`belirsizlik ±${coordText(result.uncertaintyM)} m`);
  bits.push(`güven ${result.confidence?.label || "none"}`);
  if (result.lost) bits.push("sinyal kaybı — son konum korunuyor");
  return bits.join(" · ");
}

/** Koordinat okuması (yoksa tire). */
export function channelPositionReadout(result) {
  const x = Number(result?.position?.x ?? result?.x);
  const y = Number(result?.position?.y ?? result?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || result?.ok !== true) return "—";
  return `x ${coordText(x)} m · y ${coordText(y)} m`;
}

/** İz/adım/kaynak künyesi. */
export function channelPositionMeta(result) {
  if (!result?.channels) return "kanal eşlemesi bekleniyor";
  const channels = result.channels;
  const parts = [
    `adım ${Number(result.steps) || 0}`,
    `örnek ${Number(result.accepted) || 0}`,
    `sıçrama ${Number(result.spikes) || 0}`,
    `kaynak ${CHANNEL_POSITION_SOURCE}`,
  ];
  const b = [channels.bxField, channels.byField, channels.bzField].filter(Boolean).join("/");
  if (b) parts.push(`B ${b}`);
  if (channels.valueField) parts.push(`sayaç ${channels.valueField}`);
  return parts.join(" · ");
}

/** Girdi/güven satırı: eksik ve çelişkili kanalları açıkça yazar. */
export function channelPositionSignalsText(result) {
  if (!result) return "kanal eşlemesi bekleniyor";
  if (result.ok !== true) {
    const missing = (Array.isArray(result.missing) ? result.missing : [])
      .map((item) => `eksik girdi: ${item}`);
    const conflicts = (Array.isArray(result.conflicts) ? result.conflicts : [])
      .map((item) => `çelişkili eşleme: ${item}`);
    if (missing.length || conflicts.length) return [...conflicts, ...missing].join(" · ");
    // Eşleme tamam ama konum henüz yok: eksik sinyal listesi (BLE vb.) değil,
    // modülün kendi gerekçesi yazılır.
    return String(result.reason || "konum hesaplanamıyor");
  }
  const bits = [];
  if (result.channels) {
    const triad = [result.channels.ax, result.channels.tilt_x, result.channels.tilt_y]
      .filter((index) => index !== undefined).length;
    if (triad === 3) bits.push("ivme #1–#3 ✓");
    if (result.signals?.heading) bits.push("baş #7–#9 ✓");
    if (result.signals?.anomaly) bits.push(`|B| ${coordText(result.anomalyB)} ✓`);
    if (result.signals?.value) bits.push("sayaç ✓");
  }
  if (result.lost) bits.push("sinyal kaybı — satırlar değişmiyor");
  return bits.join(" · ") || "girdi bekleniyor";
}
