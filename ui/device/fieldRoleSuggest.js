/**
 * fieldRoleSuggest.js — ÖLÇÜLEN alan envanterinden rol ÖNERİSİ (saf + testli).
 *
 * Neden ayrı modül: `fieldRoles.js` eşlemeyi doğrular/uygular, `frameProfile.js`
 * akışta hangi alanların geldiğini ölçer; ama "hangi alan konum, hangisi
 * manyetik?" sorusu bugüne kadar yalnız operatörün bilgisine bırakılmıştı.
 * Bağlanıp bayt akmaya başladıktan sonra boş haritanın en sık sebebi budur.
 *
 * Bu modül ÖNERİ üretir, KARAR vermez:
 *  - Yalnız envanterde GERÇEKTEN görünen sayısal alanlar adaydır.
 *  - Gerekçe ÖLÇÜLENDEN yazılır (kaç farklı değer / kaç örnek, kaç yön adımı,
 *    aralık, ad eşleşmesi) — yüzde/uydurma güven skoru yazılmaz.
 *  - Kanıt yetmiyorsa rol BOŞ kalır ve eksik nedeni söylenir; yarım eşleme
 *    `applyFieldRoles` tarafından zaten uygulanmaz.
 *  - Mevcut (operatörün yazdığı) roller korunur: öneri yalnız eksik rolleri
 *    doldurur, aynı alanı iki role yazmaz.
 *
 * Ölçülen sinyaller (`frameProfile` snapshot): `numericCount`, `min`, `max`,
 * `upSteps`, `downSteps`, `sameSteps`, `uniqueCount`/`uniqueSaturated`.
 */

import {
  FIELD_ROLES,
  isRoleMapComplete,
  missingRoleIds,
  normaliseFieldRoles,
  roleLabel,
} from './fieldRoles.js';
import {
  MONITOR_GYRO_NOTE,
  MONITOR_POSITION_NOTE,
  channelOptionText,
  repairRolesToMonitor,
} from './channelRoles.js';

/** Öneri için gereken en az sayısal örnek (tek satırdan rol seçilmez). */
export const SUGGEST_MIN_SAMPLES = 4;

/** Konum sütunu bu kadar farklı değer üretebilir (tarama ızgarası). */
export const POSITION_MAX_UNIQUE = 64;

/**
 * Konum sütununda örneklerin çoğu TEKRAR etmeli: ızgara aynı X/Y değerlerini
 * döndürür. Manyetik bileşenler neredeyse hiç tekrar etmez.
 */
export const POSITION_MAX_UNIQUE_RATIO = 0.6;

/** Bir sütunun sayısal sayılması için sayısal örnek oranı. */
const NUMERIC_RATIO_MIN = 0.8;

/** Sözcük karşılıkları — panel bunları yazmaz. */
export const CONFIDENCE_WORDS = Object.freeze({
  high: 'yüksek',
  medium: 'orta',
  low: 'düşük',
});

const ROLE_ORDER = FIELD_ROLES.map((r) => r.id);

/** Ad ipuçları (normalize: küçük harf, alfasayısal dışı atılır). */
const NAME_HINTS = Object.freeze({
  x_pos: Object.freeze({
    strong: ['xpos', 'posx', 'px', 'xcoord', 'xcoords', 'easting', 'xm'],
    // `x` tek başına ZAYIF ipucudur: birçok cihazda `x` manyetik bileşendir.
    weak: ['x'],
  }),
  y_pos: Object.freeze({
    strong: ['ypos', 'posy', 'py', 'ycoord', 'ycoords', 'northing', 'ym'],
    weak: ['y'],
  }),
  bx: Object.freeze({ strong: ['bx', 'magx', 'hx'], weak: [] }),
  by: Object.freeze({ strong: ['by', 'magy', 'hy'], weak: [] }),
  bz: Object.freeze({ strong: ['bz', 'magz', 'hz'], weak: [] }),
  value: Object.freeze({
    strong: ['value', 'val', 'data', 'nt', 'total', 'magnitude', 'mag'],
    weak: ['b', 'field'],
  }),
  z_pos: Object.freeze({
    strong: ['zpos', 'posz', 'zcoord', 'zcoords', 'depth', 'derinlik', 'zm'],
    // `z` tek başına ZAYIF ipucudur: birçok akışta `z` manyetik bileşendir,
    // manyetik önerisi önce koştuğu için çalınmaz (ROLE_ORDER sırası).
    weak: ['z'],
  }),
});

/** Adı normalize et (`x_coords` → `xcoords`). */
export function normaliseFieldName(name) {
  return String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Ad ipucu seviyesi: 2 = güçlü, 1 = zayıf, 0 = yok.
 * @returns {0|1|2}
 */
export function nameHintLevel(roleId, fieldName) {
  const hints = NAME_HINTS[roleId];
  if (!hints) return 0;
  const key = normaliseFieldName(fieldName);
  if (!key) return 0;
  if (hints.strong.includes(key)) return 2;
  if (hints.weak.includes(key)) return 1;
  return 0;
}

function toNumberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Sayısal alan metrikleri — envanter satırından okunur, UYDURULMAZ.
 * Eksik metrik (eski snapshot/test girdisi) `null` kalır.
 */
export function fieldMetrics(field) {
  const name = String(field?.name ?? '');
  const count = Math.max(0, Math.floor(toNumberOrNull(field?.count) ?? 0));
  const numeric = Math.max(0, Math.floor(toNumberOrNull(field?.numericCount) ?? 0));
  return {
    name,
    count,
    numeric,
    min: toNumberOrNull(field?.min),
    max: toNumberOrNull(field?.max),
    upSteps: Math.max(0, Math.floor(toNumberOrNull(field?.upSteps) ?? 0)),
    downSteps: Math.max(0, Math.floor(toNumberOrNull(field?.downSteps) ?? 0)),
    sameSteps: Math.max(0, Math.floor(toNumberOrNull(field?.sameSteps) ?? 0)),
    unique: toNumberOrNull(field?.uniqueCount),
    uniqueSaturated: field?.uniqueSaturated === true,
  };
}

function spanOf(m) {
  if (m.min === null || m.max === null) return null;
  return m.max - m.min;
}

function numericCandidates(fields) {
  return (Array.isArray(fields) ? fields : [])
    .map((field) => {
      const m = fieldMetrics(field);
      if (m.numeric < SUGGEST_MIN_SAMPLES) return null;
      if (m.count > 0 && m.numeric / m.count < NUMERIC_RATIO_MIN) return null;
      const span = spanOf(m);
      if (span === null || span <= 0) return null;
      const repeatRatio = m.unique !== null && m.unique > 0 ? m.unique / m.numeric : null;
      const changes = Math.min(m.upSteps, m.downSteps);
      const moves = m.upSteps + m.downSteps;
      return { ...m, span, repeatRatio, changes, moves };
    })
    .filter(Boolean);
}

/** Ad sırası (gelen sıra) — eşit durumda kararlı seçim. */
function orderIndex(fields) {
  const map = new Map();
  (Array.isArray(fields) ? fields : []).forEach((f, i) => {
    map.set(String(f?.name ?? ''), i);
  });
  return map;
}

function byName(a, b, order) {
  return (order.get(a) ?? 0) - (order.get(b) ?? 0);
}

function confidenceFor(level) {
  if (level === 'high') return CONFIDENCE_WORDS.high;
  if (level === 'medium') return CONFIDENCE_WORDS.medium;
  return CONFIDENCE_WORDS.low;
}

function formatNumber(n) {
  if (!Number.isFinite(n)) return '—';
  return String(Number.isInteger(n) ? n : Number(n.toFixed(3)));
}

/** Ölçülen tekrar bilgisini kısa metne çevir. */
function repeatText(m) {
  if (m.uniqueSaturated) return `${m.numeric}+ örnek (çok farklı değer)`;
  if (m.unique === null) return `${m.numeric} örnek`;
  return `${m.unique} farklı değer / ${m.numeric} örnek`;
}

function positionReason(m, axis, changes) {
  const bits = [repeatText(m)];
  if (changes > 0) bits.push(`${changes} yön değişimi`);
  else if (m.moves > 0) bits.push(`${m.moves} düz yön adımı`);
  if (m.sameSteps > 0) bits.push(`${m.sameSteps} aynı değer`);
  return `${axis}: ${bits.join(' · ')}`;
}

/**
 * Rol önerisi üret.
 *
 * @param {{fields?:Array, roles?:Record<string,string>, header?:string[]|null}} [input]
 *   `fields`: `frameProfile` snapshot alan satırları (ölçülen metriklerle)
 *   `roles`: operatörün kayıtlı eşlemesi — korunur, üzerine yalnız eksik yazılır
 * @returns {{roles:Record<string,string>, rows:Array<{role:string, field:string,
 *   confidence:string, reason:string}>, missing:Array<{role:string, reason:string}>,
 *   complete:boolean, changedRoles:number, applyEnabled:boolean,
 *   noteText:string, detailText:string, numericFields:number}}
 */
export function suggestFieldRoles({ fields = [], roles = {}, header = null } = {}) {
  const clean = normaliseFieldRoles(roles).roles;
  const candidates = numericCandidates(fields);
  const order = orderIndex(fields);

  // Akışta ölçülmüş sayısal alan yoksa "aday yok" satırları üretmek gürültüdür:
  // söylenecek tek şey veri beklenmesi. Mevcut eşleme korunur, hiçbir şey
  // yazılmaz (uydurma öneri yok).
  if (candidates.length === 0) {
    return {
      roles: { ...clean },
      rows: [],
      missing: [],
      complete: isRoleMapComplete(clean),
      changedRoles: 0,
      applyEnabled: false,
      noteText: 'öneri için akışta ölçülmüş sayısal alan yok — veri gelmesini bekleyin',
      detailText: '',
      numericFields: 0,
    };
  }
  // ── 0) 12 KANALLI BAŞLIKSIZ AKIŞ: kanal sözlüğü ÖLÇÜLMÜŞ imzadır.
  // Davranıştan tahmin burada susar: gerçek dökümde #7–#9 sabit yön vektörü,
  // |B| #10 manyetik probdan okunur; #4–#6 jiroskoptur (ölçüldü) ve yalnız
  // dönüş süzgecini besler. Yanlış eşleme radarı |B| yerine yön vektörünü
  // okutuyor, metal anomalisi/derinlik üretmiyordu. Yalnız ÇELİŞEN roller
  // düzeltilir; operatörün öteki seçimleri korunur.
  const monitorRepair = repairRolesToMonitor(
    (Array.isArray(fields) ? fields : []).map((f) => f?.name),
    clean,
  );
  if (monitorRepair) {
    const suggested = monitorRepair.roles;
    const rows = monitorRepair.changed.map(({ role, from, to }) => ({
      role,
      field: to,
      confidence: 'high',
      reason: `12 kanal monitör imzası (${channelOptionText(to)})${from ? ` · önceki ${channelOptionText(from)}` : ''}`,
    }));
    const complete = isRoleMapComplete(suggested);
    const changedRoles = monitorRepair.changed.length + monitorRepair.removed.length;
    const noteBits = [
      changedRoles > 0 ? `${changedRoles} rol monitör imzasıyla düzeltilecek` : 'eşleme monitör imzasıyla uyumlu',
      MONITOR_POSITION_NOTE,
      MONITOR_GYRO_NOTE,
      '#7–#9 pusula (Dünya alanı, |B| için kullanılmaz)',
    ];
    for (const item of monitorRepair.removed) {
      noteBits.push(`${roleLabel(item.role)} kaldırılacak (${channelOptionText(item.field)} — bu akışta ölçülmedi)`);
    }
    const detailLines = rows.map((row) => `${roleLabel(row.role)} ← ${row.field} · yüksek güven · ${row.reason}`);
    for (const item of monitorRepair.removed) {
      detailLines.push(`${roleLabel(item.role)} kaldırılır ← ${item.field} · bu akışta ölçülmedi`);
    }
    return {
      roles: suggested,
      rows,
      missing: [],
      complete,
      changedRoles,
      applyEnabled: complete && changedRoles > 0,
      noteText: noteBits.join(' · '),
      detailText: detailLines.join('\n'),
      numericFields: candidates.length,
    };
  }

  const suggested = { ...clean };
  const rows = [];
  const missing = [];
  const used = new Set(Object.values(clean).map((f) => normaliseFieldName(f)));

  const isFree = (name) => !used.has(normaliseFieldName(name));
  const take = (roleId, field, confidence, reason) => {
    suggested[roleId] = field;
    used.add(normaliseFieldName(field));
    rows.push({ role: roleId, field, confidence, reason });
  };

  // ── 1) Ölçüm değeri (varsa) ÖNCE ayrılır: `data`/`value` alanı B üçlüsüne
  //    düşerse hem ölçüm hem manyetik sanılırdı (aynı alan iki role yazılamaz).
  if (!suggested.value) {
    const valuePick = candidates
      .filter((m) => isFree(m.name) && nameHintLevel('value', m.name) > 0)
      .sort((a, b) => nameHintLevel('value', b.name) - nameHintLevel('value', a.name)
        || byName(a.name, b.name, order))[0];
    if (valuePick) {
      take(
        'value',
        valuePick.name,
        nameHintLevel('value', valuePick.name) === 2 ? 'high' : 'medium',
        `ad eşleşmesi (${valuePick.name}) · aralık ${formatNumber(valuePick.min)} … ${formatNumber(valuePick.max)}`,
      );
    }
  }

  // ── 2) Konum X / Y ──
  const axisRolesMissing = ['x_pos', 'y_pos'].filter((role) => !suggested[role]);
  const explicitB = ['bx', 'by', 'bz'].some((role) =>
    candidates.some((m) => nameHintLevel(role, m.name) === 2));
  const genericAxesTrusted = explicitB || candidates.filter((m) => isFree(m.name)).length >= 5;

  /** Konum adayı: tekrar eden + hareket eden sayısal sütun. */
  const positionLike = (m) => {
    if (!isFree(m.name) && !Object.values(clean).includes(m.name)) return false;
    const repeats = m.repeatRatio !== null && m.repeatRatio <= POSITION_MAX_UNIQUE_RATIO;
    const smallSet = m.unique !== null && m.unique <= POSITION_MAX_UNIQUE;
    return repeats && smallSet && m.moves >= 2;
  };

  const strongAxisPick = (roleId) => candidates
    .filter((m) => isFree(m.name) && nameHintLevel(roleId, m.name) === 2)
    .sort((a, b) => byName(a.name, b.name, order))[0] || null;

  const weakAxisPick = (roleId) => {
    if (!genericAxesTrusted) return null;
    return candidates
      .filter((m) => isFree(m.name) && nameHintLevel(roleId, m.name) === 1)
      .sort((a, b) => byName(a.name, b.name, order))[0] || null;
  };

  const axisPick = (roleId) => strongAxisPick(roleId) || weakAxisPick(roleId)
    || candidates
      .filter((m) => isFree(m.name) && positionLike(m))
      .sort((a, b) => (a.repeatRatio ?? 1) - (b.repeatRatio ?? 1)
        || (a.unique ?? 1e9) - (b.unique ?? 1e9)
        || b.span - a.span
        || byName(a.name, b.name, order))[0]
    || null;

  const axisPicks = {};
  for (const role of axisRolesMissing) {
    const pick = axisPick(role);
    if (pick) axisPicks[role] = pick;
  }

  // İki eksen aynı alana düşmesin: ikinci seçim ilkini kullanılmış sayar.
  const claimed = new Set();
  for (const role of axisRolesMissing) {
    const pick = axisPicks[role];
    if (!pick) continue;
    if (claimed.has(normaliseFieldName(pick.name))) {
      const alt = candidates
        .filter((m) => isFree(m.name) && !claimed.has(normaliseFieldName(m.name)) && positionLike(m))
        .sort((a, b) => (a.repeatRatio ?? 1) - (b.repeatRatio ?? 1)
          || b.span - a.span)[0];
      if (alt) axisPicks[role] = alt;
      else delete axisPicks[role];
      if (axisPicks[role]) claimed.add(normaliseFieldName(axisPicks[role].name));
    } else {
      claimed.add(normaliseFieldName(pick.name));
    }
  }

  // X / Y ataması: ad ipucu güçlüyse o; değilse YÖN DEĞİŞİMİ çok olan X'tir
  // (serpantin tarama satır sonunda yön değiştirir, Y tek yönlü ilerler).
  let xPick = axisPicks.x_pos || null;
  let yPick = axisPicks.y_pos || null;
  if (xPick && yPick && !strongAxisPick('x_pos') && !strongAxisPick('y_pos')) {
    const swap = xPick.changes > yPick.changes;
    if (!swap) {
      const t = xPick;
      xPick = yPick;
      yPick = t;
    }
  }

  if (xPick && !suggested.x_pos) {
    const byNameOnly = nameHintLevel('x_pos', xPick.name) > 0;
    take(
      'x_pos',
      xPick.name,
      byNameOnly ? 'high' : xPick.changes >= 2 ? 'medium' : 'low',
      byNameOnly
        ? `ad eşleşmesi (${xPick.name}) · ${repeatText(xPick)}`
        : positionReason(xPick, 'X', xPick.changes),
    );
  } else if (!suggested.x_pos) {
    missing.push({ role: 'x_pos', reason: 'tekrar eden sayısal konum sütunu bulunamadı' });
  }
  if (yPick && !suggested.y_pos) {
    const byNameOnly = nameHintLevel('y_pos', yPick.name) > 0;
    take(
      'y_pos',
      yPick.name,
      byNameOnly ? 'high' : yPick.moves > 0 ? 'medium' : 'low',
      byNameOnly
        ? `ad eşleşmesi (${yPick.name}) · ${repeatText(yPick)}`
        : positionReason(yPick, 'Y', yPick.changes),
    );
  } else if (!suggested.y_pos) {
    missing.push({ role: 'y_pos', reason: 'tekrar eden sayısal konum sütunu bulunamadı' });
  }

  // ── 3) Manyetik B üçlüsü ──
  const bRoles = ['bx', 'by', 'bz'].filter((role) => !suggested[role]);
  const rest = candidates
    .filter((m) => isFree(m.name))
    .sort((a, b) => b.span - a.span || byName(a.name, b.name, order));
  const bPicks = [];
  for (const role of bRoles) {
    const named = candidates.filter((m) => isFree(m.name) && nameHintLevel(role, m.name) === 2)[0];
    const pick = named || rest.find((m) => isFree(m.name) && !bPicks.includes(m));
    if (!pick) break;
    bPicks.push(pick);
    used.add(normaliseFieldName(pick.name));
    take(
      role,
      pick.name,
      named ? 'high' : bRoles.length === 3 ? 'medium' : 'low',
      named
        ? `ad eşleşmesi (${pick.name}) · aralık ${formatNumber(pick.min)} … ${formatNumber(pick.max)}`
        : `kalan sayısal sütun · aralık ${formatNumber(pick.min)} … ${formatNumber(pick.max)}`,
    );
  }
  for (const role of bRoles) {
    if (suggested[role]) continue;
    missing.push({
      role,
      reason: `${roleLabel(role)} için aday yok — akışta en az üç sayısal manyetik sütun gerekir`,
    });
  }

  // ── 4) Eksik zorunlu roller (adıyla) ──
  for (const role of missingRoleIds(suggested)) {
    if (missing.some((m) => m.role === role)) continue;
    missing.push({ role, reason: 'akışta uygun alan bulunamadı' });
  }

  const complete = isRoleMapComplete(suggested);
  const changedRoles = ROLE_ORDER.filter(
    (role) => String(suggested[role] ?? '') !== String(clean[role] ?? ''),
  ).length;
  const usedBehavioralB = rows.some(
    (r) => ['bx', 'by', 'bz'].includes(r.role) && !r.reason.startsWith('ad eşleşmesi'),
  );
  // Ad kanıtı hiç yoksa (alanlar `#1…`) roller yalnız DAVRANIŞTAN tahmin edilir.
  // Bu tahmin ölçülen aralık/tekrar bilgisiyle birlikte sunulur ama "kesin"
  // gibi görünmemeli: 12 kanallı bir akışta yavaş bir sensör sütunu (pil,
  // sıcaklık) tekrar ettiği için konum sanılabiliyor (gerçek dökümde ölçüldü).
  const hasNameEvidence = candidates.some((m) =>
    ROLE_ORDER.some((role) => nameHintLevel(role, m.name) > 0),
  );

  const noteBits = [];
  if (candidates.length === 0) {
    noteBits.push('öneri için akışta ölçülmüş sayısal alan yok — veri gelmesini bekleyin');
  } else if (complete) {
    noteBits.push(`öneri hazır (${ROLE_ORDER.filter((r) => suggested[r]).length}/${FIELD_ROLES.length} rol)`);
  } else {
    const filled = ROLE_ORDER.filter((r) => suggested[r]).length;
    noteBits.push(`öneri eksik (${filled}/${FIELD_ROLES.length} rol)`);
  }
  if (changedRoles === 0 && candidates.length > 0) {
    noteBits.push('mevcut eşleme öneriyle aynı');
  } else if (changedRoles > 0) {
    noteBits.push(changedRoles === 1 ? '1 rol değişecek' : `${changedRoles} rol değişecek`);
  }
  if (!hasNameEvidence && rows.length > 0) {
    noteBits.push(
      'alan adı kanıtı yok (#1…) — roller DAVRANIŞTAN tahmin edildi, uygulamadan önce eşlemeyi kontrol edin',
    );
  }
  if (usedBehavioralB) {
    noteBits.push('|B| = hypot(bx, by, bz) — üçlünün sırası büyüklüğü değiştirmez');
  }
  for (const m of missing) noteBits.push(`${roleLabel(m.role)}: ${m.reason}`);

  const detailLines = rows.map((r) => {
    const label = roleLabel(r.role);
    return `${label} ← ${r.field} · ${confidenceFor(r.confidence)} güven · ${r.reason}`;
  });

  return {
    roles: suggested,
    rows,
    missing,
    complete,
    changedRoles,
    applyEnabled: complete && changedRoles > 0,
    noteText: noteBits.join(' · '),
    detailText: detailLines.join('\n'),
    numericFields: candidates.length,
  };
}

/**
 * Öneri düğmesinin yazısı — panel kendi cümlesini kurmaz.
 * @param {{changedRoles?:number, complete?:boolean, applyEnabled?:boolean}} [result]
 */
export function suggestionButtonText(result = {}) {
  const changed = Math.max(0, Math.floor(Number(result?.changedRoles) || 0));
  if (result?.numericFields === 0) return '✨ Öneri yok';
  if (changed === 0) return '✨ Öneri eşleşiyor';
  if (!result?.complete) return `✨ ${changed} rol öner (eksik)`;
  return changed === 1 ? '✨ 1 rolü uygula' : `✨ ${changed} rolü uygula`;
}
