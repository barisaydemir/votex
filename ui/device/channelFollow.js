/**
 * channelFollow.js — KANAL KİMLİĞİNİ ÖLÇÜP İZLEYEN çekirdek (saf + testli).
 *
 * Neden: operatör "alan eşleşmede sürekli değişken bir yapı var... bunu nasıl
 * otomatik olarak doğru alana yazmasını sağlayabiliriz" dedi, ardından
 * "kanalları izledim çoğu zaman değişik algılıyor, nasıl stabil yaparız".
 *
 * ÖLÇÜM 1 (0.4.483, `scripts/fieldDriftAudit.mjs`, 6 gerçek kayıt): kanal SIRASI
 * oturumlar arasında değişmiyor — 9–10/12 kanal kendi numarasında kalıyor
 * (konum #2/#3, |B| #4-#6, sabit #11). Değişen şey bir pencerede hangi kanalın
 * canlı olduğu: cihaz durunca bütün kanallar birlikte sakinleşiyor.
 *
 * ÖLÇÜM 2 (0.4.484, `scripts/channelClassProbe.mjs`, 4 gerçek kayıt, 600 satır
 * pencere / 300 satır adım): İLK SINIFLANDIRMA AYRIŞTIRMIYORDU. "Konum" testi
 * (`tekil ≤ 64`, `tekil/satır ≤ 0,6`) 12 kanalın 9'unu geçiriyordu; gösterilen
 * sınıf pencere başına 4 kata kadar değişiyordu. Ölçülen gerçek:
 *
 *   #11 aralık 0          → %100 sabit (tartışmasız, tek kararlı sınıf)
 *   #10 durma %2          → en hareketli kanal (anlamı kanıtlanmamış)
 *   ötekiler durma %8–52  → yavaş/kovaryant kanallar
 *   ayrık seviye (konum)  → BU AKIŞTA KANIT YOK: gerçek konum kanallarında
 *                           seviye oranı ≈1,0; eşiğin altına yalnız manyetik
 *                           bileşen (#4) ara sıra düşüyor → yanlış "konum".
 *
 * Bu yüzden SINIF KÜMESİ KANITI OLANA indirildi: `sabit` (aralık tam 0) ve
 * `değişken` (aralık > 0). "Konum" ve "sinyal" ETİKETLERİ KALDIRILDI — sınırda
 * salınan iki etiketti, operatörün gördüğü zıplamanın kaynağı buydu. Hareketlilik
 * artık sınıf değil ÖLÇÜM: durma %, tekil değer, adım ortalaması yazılır ve
 * `active` bayrağı yalnız |B| taşıma kuralında kullanılır.
 *
 * İşler ayrı tutulur:
 *  1) ÖLÇÜM (`measureChannelClasses`): kanal başına sabit/değişken + sayılar.
 *  2) SINIF HİSTEREZİSİ (`stabiliseClasses`): sınıf ancak aynı sonuç
 *     `CLASS_CONFIRM_WINDOWS` pencere üst üste görülürse değişir (aralık bir
 *     pencerede 0'a düşerse etiket hemen oynamasın).
 *  3) İZLEME (`channelFollowStep`): yalnız EŞLENMİŞ `b_mag` taşınabilir, yalnız
 *     eşlenen kanal ÖLÜ (aralık 0) ise ve öneri `FOLLOW_CONFIRM_WINDOWS` pencere
 *     üst üste aynıysa. X/Y eşlemesi TAŞINMAZ: sıra ölçümle ayrılmaz.
 *
 * Sınır (panelin yazdığı cümle): sınıf, kanalın o pencerede ne taşıdığının
 * ölçümüdür — konum/metal ÖLÇÜLDÜ iddiası değildir. Yazma yine tek yoldan
 * (`deviceLink.saveDeviceFieldRoles`) gider.
 */

import { POSITION_MAX_UNIQUE, POSITION_MAX_UNIQUE_RATIO } from "./fieldRoleSuggest.js";

/** Ölçüm penceresi: son bu kadar satır (kayan pencere). */
export const FOLLOW_WINDOW_ROWS = 600;
/** Ölçüm için gereken en az satır — altında sınıf YAZILMAZ. */
export const FOLLOW_MIN_ROWS = 120;
/** Ölçümün kaç satırda bir koşacağı (her satırda ölçmek boşa iş). */
export const FOLLOW_EVERY_ROWS = 300;
/** Aynı önerinin onay için üst üste görünmesi gereken pencere sayısı. */
export const FOLLOW_CONFIRM_WINDOWS = 3;
/** Bir SINIFIN onay için üst üste görünmesi gereken pencere sayısı. */
export const CLASS_CONFIRM_WINDOWS = 3;
/** Sinyal kanalı değişsin demek için yeni adımın eskisine bu katı olması. */
export const FOLLOW_STEP_RATIO = 2;
/** "Hareketli" ölçümü: adımların en fazla bu oranı `0` olabilir (ölçüldü: %2). */
export const ACTIVE_MAX_DWELL = 0.05;
/** "Hareketli" için en az tekil değer — konum kuralının üst sınırıyla aynı ölçü. */
const ACTIVE_MIN_UNIQUE = POSITION_MAX_UNIQUE;
/** Tekil oranı bu üst sınırın üstündeyse kanal "hep yeni değer"dir. */
const ACTIVE_MIN_UNIQUE_RATIO = POSITION_MAX_UNIQUE_RATIO;
/** Adım oranının sıfıra bölünmemesi için taban. */
const EPS = 1e-9;

/** Kanal sınıfları — YALNIZ kanıtı olan iki ayrım (+ ölçüm yok). */
export const CHANNEL_CLASSES = Object.freeze({
  CONSTANT: "sabit",
  VARIABLE: "değişken",
  UNKNOWN: "tanımsız",
});

/** İzlenen roller (yalnız eşlenmişse izlenir). */
export const FOLLOWED_ROLES = Object.freeze(["x_pos", "y_pos", "b_mag"]);

const fmt = (v, d = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const text = String(Number.isInteger(n) ? n : Number(n.toFixed(d)));
  return text.replace(".", ",");
};

/**
 * Pencere başına kanal ölçümü ve sınıfı.
 *
 * @param {{names?:string[], rows?:number[][]}} [input]
 * @returns {{measured:boolean, reason:string, rows:number, channels:Array<{
 *   name:string, index:number, cls:string, span:number, unique:number,
 *   uniqueRatio:number|null, dwell:number|null, active:boolean, moves:number,
 *   step:number, reason:string}>}}
 */
export function measureChannelClasses({ names = [], rows = [] } = {}) {
  const nameList = (Array.isArray(names) ? names : []).map((n, i) => {
    const s = String(n ?? "").trim();
    return s || `#${i + 1}`;
  });
  const width = nameList.length;
  const clean = (Array.isArray(rows) ? rows : [])
    .filter((r) => Array.isArray(r) && r.length === width && r.every((v) => Number.isFinite(v)))
    .slice(-FOLLOW_WINDOW_ROWS);

  if (!width) return { measured: false, reason: "kanal adı yok — sınıf ölçülmedi", rows: 0, channels: [] };
  if (clean.length < FOLLOW_MIN_ROWS) {
    return {
      measured: false,
      reason: `sınıf için en az ${FOLLOW_MIN_ROWS} satır gerekir (${clean.length} var)`,
      rows: clean.length,
      channels: [],
    };
  }

  const channels = nameList.map((name, index) => {
    const values = clean.map((r) => r[index]);
    let min = Infinity;
    let max = -Infinity;
    let up = 0;
    let down = 0;
    let same = 0;
    let stepSum = 0;
    const seen = new Set();
    for (let i = 0; i < values.length; i += 1) {
      const v = values[i];
      if (v < min) min = v;
      if (v > max) max = v;
      seen.add(v);
      if (i > 0) {
        const d = v - values[i - 1];
        stepSum += Math.abs(d);
        if (d > 0) up += 1;
        else if (d < 0) down += 1;
        else same += 1;
      }
    }
    const stepCount = Math.max(0, values.length - 1);
    const span = max - min;
    const unique = seen.size;
    const uniqueRatio = values.length ? unique / values.length : null;
    const dwell = stepCount > 0 ? same / stepCount : null;
    const moves = up + down;
    const step = stepCount > 0 ? stepSum / stepCount : 0;
    const active = dwell !== null
      && dwell <= ACTIVE_MAX_DWELL
      && unique >= ACTIVE_MIN_UNIQUE
      && uniqueRatio !== null
      && uniqueRatio > ACTIVE_MIN_UNIQUE_RATIO;

    // Sınıf YALNIZ aralıkla belirlenir: aralık 0 ise kanal hiç değişmiyor
    // (tartışmasız); aralık > 0 ise "değişken". Hareketlilik sınıf değil,
    // gerekçede yazılan ölçümdür — bu yüzden sınıf pencere başına zıplamaz.
    const cls = span === 0 ? CHANNEL_CLASSES.CONSTANT : CHANNEL_CLASSES.VARIABLE;
    const reason = span === 0
      ? `pencerede hep ${fmt(min)} · ${values.length} satır (aralık 0)`
      : `aralık ${fmt(min)}…${fmt(max)} · ${unique} tekil değer / ${values.length} satır`
        + ` · durma %${fmt((dwell ?? 0) * 100)} · adım ort. ${fmt(step, 1)}`
        + (active ? " · her satırda değişiyor" : "");
    return {
      name,
      index: index + 1,
      cls,
      span,
      unique,
      uniqueRatio,
      dwell,
      moves,
      step,
      same,
      active,
      reason,
    };
  });

  return { measured: true, reason: "", rows: clean.length, channels };
}

/**
 * SINIF HİSTEREZİSİ: ölçülen sınıf ancak `confirm` pencere üst üste aynı
 * görünürse kabul edilir; aksi hâlde önceki sınıf korunur ve bekleyen sayı
 * raporlanır. İlk ölçümde (geçmiş yok) sınıf doğrudan yazılır.
 *
 * @param {{previous?:Record<string,{cls:string,candidate?:string|null,count?:number}>,
 *   measurement:object, confirm?:number}} input
 */
export function stabiliseClasses({ previous = {}, measurement, confirm = CLASS_CONFIRM_WINDOWS } = {}) {
  const need = Math.max(1, Math.floor(Number(confirm) || CLASS_CONFIRM_WINDOWS));
  if (!measurement?.measured) {
    return { next: { ...previous }, measurement, changes: [], pending: [], need };
  }
  const next = {};
  const changes = [];
  const pending = [];
  for (const ch of measurement.channels) {
    const prev = previous?.[ch.name] || null;
    const prevCls = prev?.cls ?? null;
    const prevCand = prev?.candidate ?? null;
    let cls;
    let candidate = null;
    let count = 0;
    if (!prevCls) {
      cls = ch.cls;
    } else if (ch.cls === prevCls) {
      cls = prevCls;
    } else if (ch.cls === prevCand) {
      count = Number(prev?.count || 0) + 1;
      if (count >= need) {
        changes.push({ name: ch.name, from: prevCls, to: ch.cls, count });
        cls = ch.cls;
        count = 0;
      } else {
        cls = prevCls;
        candidate = ch.cls;
      }
    } else {
      cls = prevCls;
      candidate = ch.cls;
      count = 1;
    }
    if (candidate && count < need) {
      pending.push({ name: ch.name, cls: candidate, count, need });
    }
    next[ch.name] = { cls, candidate, count };
  }

  const stable = {
    ...measurement,
    channels: measurement.channels.map((c) => {
      const s = next[c.name];
      if (!s || s.cls === c.cls) return c;
      return {
        ...c,
        rawCls: c.cls,
        cls: s.cls,
        reason: `${c.reason} · ham sınıf ${c.cls}, değişim onaylanmadı`,
      };
    }),
  };
  return { next, measurement: stable, changes, pending, need };
}

/**
 * Ölçümden EŞLENMİŞ rollerin yeni kanal önerisi.
 *
 * X/Y TAŞINMAZ (sıra ölçümle ayrılmaz; 6 kayıtta 9–10/12 kanal kendi
 * numarasında kaldı) ve `b_mag` yalnız eşlenen kanal ÖLÜ (aralık 0) ise
 * taşınır: hareketli olmak tek başına taşıma kanıtı değildir.
 *
 * @param {object} measurement `measureChannelClasses` çıktısı
 * @param {{roles?:Record<string,string>}} [options]
 */
export function proposeRoleFollow(measurement, { roles = {} } = {}) {
  const current = roles && typeof roles === "object" ? { ...roles } : {};
  const next = { ...current };
  const changes = [];
  const uncertain = [];
  const channels = Array.isArray(measurement?.channels) ? measurement.channels : [];
  if (!measurement?.measured || !channels.length) {
    return { roles: next, changes, uncertain };
  }

  const axes = ["x_pos", "y_pos"].filter((r) => String(current[r] ?? "").trim());
  if (axes.length) {
    uncertain.push({ role: axes.join("/"), reason: "X/Y sırası ölçümle ayrılmaz — eşleme korunuyor" });
  }

  const bField = String(current.b_mag ?? "").trim();
  if (bField) {
    const mine = channels.find((c) => c.name === bField) || null;
    const active = channels.filter((c) => c.active).sort((a, b) => b.step - a.step);
    if (!mine) {
      uncertain.push({ role: "b_mag", reason: `eşlenen ${bField} bu pencerede ölçülmedi` });
    } else if (mine.span !== 0) {
      // Eşlenen kanal değer taşıyor: taşıma yok (sınıf/etiket gerekmiyor).
      uncertain.push({
        role: "b_mag",
        reason: `eşlenen ${bField} ölü değil (aralık ${fmt(mine.span)}) — eşleme korunuyor`,
      });
    } else if (!active.length) {
      uncertain.push({
        role: "b_mag",
        reason: `eşlenen ${bField} ölü ama pencerede hareketli kanal yok`,
      });
    } else {
      const best = active[0];
      const second = active[1] || null;
      const dominant = best.name !== bField
        && best.step >= FOLLOW_STEP_RATIO * EPS
        && (!second || best.step >= FOLLOW_STEP_RATIO * Math.max(second.step, EPS));
      if (dominant) {
        changes.push({
          role: "b_mag",
          from: bField,
          to: best.name,
          reason:
            `${best.name} her satırda değişiyor · adım ort. ${fmt(best.step, 1)}`
            + ` (eşlenen ${bField} aralık 0 · ölü${second ? ` · ikinci aday ${second.name}: ${fmt(second.step, 1)}` : ""})`,
        });
      } else {
        uncertain.push({
          role: "b_mag",
          reason: second
            ? `birden fazla hareketli kanal ayrışmıyor (${best.name} ${fmt(best.step, 1)} · ${second.name} ${fmt(second.step, 1)}, eşik ${FOLLOW_STEP_RATIO}×)`
            : `eşlenen ${bField} ölü ama adım oranı eşiği ${FOLLOW_STEP_RATIO}× geçilmiyor`,
        });
      }
    }
  }

  for (const change of changes) next[change.role] = change.to;
  return { roles: next, changes, uncertain };
}

/**
 * Histerezisli izleme adımı: aynı öneri üst üste `confirm` pencere görülmeden
 * eşleme değişmez. Öneri kaybolursa bekleyen sayaç SIFIRLANIR.
 *
 * @param {{pending?:object, measurement:object, roles?:Record<string,string>, confirm?:number}} input
 */
export function channelFollowStep({ pending = {}, measurement, roles = {}, confirm = FOLLOW_CONFIRM_WINDOWS } = {}) {
  const need = Math.max(1, Math.floor(Number(confirm) || FOLLOW_CONFIRM_WINDOWS));
  const proposal = proposeRoleFollow(measurement, { roles });
  if (!measurement?.measured) {
    return { pending: {}, roles: { ...roles }, confirmed: [], held: [], proposal, changed: false };
  }

  const nextPending = {};
  const confirmed = [];
  const held = [];
  for (const change of proposal.changes) {
    const prev = pending?.[change.role];
    const count = prev && prev.to === change.to ? Number(prev.count || 0) + 1 : 1;
    if (count >= need) {
      confirmed.push({ ...change, count });
    } else {
      nextPending[change.role] = { to: change.to, count };
      held.push({ role: change.role, to: change.to, count, need });
    }
  }

  const nextRoles = { ...roles };
  for (const change of confirmed) nextRoles[change.role] = change.to;
  return {
    pending: nextPending,
    roles: nextRoles,
    confirmed,
    held,
    proposal,
    changed: confirmed.length > 0,
  };
}

/**
 * Durum cümlesi — TEK metin kaynağı (panel kendi cümlesini kurmaz).
 *
 * @param {{measurement?:object, step?:object, auto?:boolean,
 *   stabilised?:{changes?:Array, pending?:Array}, roles?:Record<string,string>}} [input]
 */
export function followStatusText({ measurement, step, auto = false, stabilised = null, roles = {} } = {}) {
  if (!measurement || !measurement.measured) {
    return `kanal kimliği: ${measurement?.reason || "ölçüm yok"} — pencere dolunca ölçülür`;
  }
  const bits = [`${measurement.rows} satır`];
  const constants = measurement.channels
    .filter((c) => c.cls === CHANNEL_CLASSES.CONSTANT)
    .map((c) => c.name);
  const variables = measurement.channels.filter((c) => c.cls === CHANNEL_CLASSES.VARIABLE);
  if (constants.length) bits.push(`sabit: ${constants.join(", ")}`);
  bits.push(variables.length ? `değişken: ${variables.length} kanal` : "değişken: yok");

  // Hareketlilik SINIF DEĞİL, ölçüm: en hareketli kanal ve durma yüzdesi.
  const active = variables.filter((c) => c.active).sort((a, b) => b.step - a.step);
  if (active.length) {
    bits.push(
      `her satırda değişen: ${active
        .slice(0, 3)
        .map((c) => `${c.name} (durma %${fmt((c.dwell ?? 0) * 100)})`)
        .join(", ")}`,
    );
  }

  // Eşlenen rollerin kanalı ve ÖLÇÜLEN aralığı.
  const mapped = [];
  for (const role of FOLLOWED_ROLES) {
    const name = String(roles?.[role] ?? "").trim();
    if (!name) continue;
    const ch = measurement.channels.find((c) => c.name === name) || null;
    if (!ch) continue;
    mapped.push(`${role} ${name} aralık ${fmt(ch.span)}`);
  }
  if (mapped.length) bits.push(`eşlenen: ${mapped.join(" · ")}`);

  const classChanges = Array.isArray(stabilised?.changes) ? stabilised.changes : [];
  const classPending = Array.isArray(stabilised?.pending) ? stabilised.pending : [];
  if (classChanges.length) {
    bits.push(`sınıf değişti: ${classChanges.map((c) => `${c.name} ${c.from}→${c.to}`).join(", ")}`);
  } else if (classPending.length) {
    bits.push(
      `sınıf değişiyor: ${classPending.map((p) => `${p.name} ${p.cls} (${p.count}/${p.need})`).join(", ")}`,
    );
  }

  const confirmed = Array.isArray(step?.confirmed) ? step.confirmed : [];
  const held = Array.isArray(step?.held) ? step.held : [];
  const uncertain = Array.isArray(step?.proposal?.uncertain) ? step.proposal.uncertain : [];
  if (confirmed.length) {
    const pairs = confirmed.map((c) => `${c.role} ${c.from}→${c.to}`).join(", ");
    bits.push(auto ? `eşleme güncellendi: ${pairs}` : `eşleme hazır: ${pairs} (otomatik yazma KAPALI — uygulanmadı)`);
  } else if (held.length) {
    bits.push(
      `bekliyor: ${held.map((h) => `${h.role} ${h.to} (${h.count}/${h.need} pencere)`).join(", ")}`,
    );
  } else if (uncertain.length) {
    bits.push(`karar yok: ${uncertain.map((u) => `${u.role} — ${u.reason}`).join("; ")}`);
  } else {
    bits.push("eşleme yerinde");
  }
  if (!auto && !confirmed.length) bits.push("otomatik yazma KAPALI — yalnız izleniyor");
  bits.push("sınıf = aralık 0 mı (sabit) değil mi (değişken); konum/metal ölçüldü iddiası değildir");
  return bits.join(" · ");
}
