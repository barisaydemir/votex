/**
 * channelMonitor.js — 3D CANLI sekmesi 12 KANAL TEŞHİS MONİTÖRÜ (saf + testli).
 *
 * Neden: Cihazdan (Proton ELIC vb.) gelen 12 ham kanalın firmware başlıkları
 * yoktur; operatör mıknatıs yaklaştırdığında, cihazı eğdiğinde veya tuşlara
 * bastığında hangi kanalın fırladığını, hangi kanalın sabit kaldığını canlı
 * izlemek ister.
 *
 * Sorumluluklar:
 *   - 12 kanalın anlık değeri, min/max, baseline (tare/sıfırlama) ve delta farkı.
 *   - Türetilen 3 vektör bileşkesi (norm):
 *       * |#2, #3| : Eğim/Açı normu (~1000 LSB yerçekimi ivmesi 1g, açı atan2)
 *       * |#4, #5, #6| : Manyetik anomali bileşkesi
 *       * |#7, #8, #9| : Sabit büyüklüklü yön/pusula normu (~245-250 LSB)
 *   - Ani sıçrama (spike / aktivite) tespiti ve görsel darbe göstergesi.
 *   - Ekranı dondurma (pause) ve min/max sıfırlama.
 */

/** 12 Kanalın bilinen imza ve teşhis ipuçları (sözleşme). */
export const CHANNEL_METADATA = Object.freeze([
  { id: 1, name: "#1", hint: "Bilinmeyen / Düzensiz", shortHint: "Bilinmeyen" },
  { id: 2, name: "#2", hint: "Eğim X · Yerçekimi 1g", shortHint: "Eğim X" },
  { id: 3, name: "#3", hint: "Eğim Y · Yerçekimi 1g", shortHint: "Eğim Y" },
  { id: 4, name: "#4", hint: "Manyetik Bx (Anomali)", shortHint: "Manyetik Bx" },
  { id: 5, name: "#5", hint: "Manyetik By (Anomali)", shortHint: "Manyetik By" },
  { id: 6, name: "#6", hint: "Manyetik Bz (Anomali)", shortHint: "Manyetik Bz" },
  { id: 7, name: "#7", hint: "Yön X · Sabit Pusula", shortHint: "Yön X" },
  { id: 8, name: "#8", hint: "Yön Y · Sabit Pusula", shortHint: "Yön Y" },
  { id: 9, name: "#9", hint: "Yön Z · Sabit Pusula", shortHint: "Yön Z" },
  { id: 10, name: "#10", hint: "Ham Sensör / Lidar", shortHint: "Lidar/Ham" },
  { id: 11, name: "#11", hint: "Sabit 0 / Rezerve", shortHint: "Sabit 0" },
  { id: 12, name: "#12", hint: "Sayaç / Ölçüm Değeri", shortHint: "Sayaç/Değer" },
]);

/** Sıçrama (spike) sayılması için eşik katsayısı (baseline veya son adıma göre fark). */
export const SPIKE_DELTA_THRESHOLD = 50;

/**
 * Boş monitör durum nesnesi oluşturur.
 *
 * @returns {object}
 */
export function createChannelMonitorState() {
  return {
    channels: CHANNEL_METADATA.map((meta, i) => ({
      index: i + 1,
      name: meta.name,
      hint: meta.hint,
      shortHint: meta.shortHint,
      value: null,
      previousValue: null,
      baseline: null,
      delta: null,
      min: null,
      max: null,
      spike: false,
      lastSpikeAt: 0,
    })),
    vectors: {
      tilt: { norm: null, angleDeg: null, note: "ölçüm yok" },
      magnetic: { norm: null, maxComponent: null, note: "ölçüm yok" },
      orientation: { norm: null, note: "ölçüm yok" },
    },
    isPaused: false,
    frameCount: 0,
    lastUpdateMs: 0,
  };
}

/**
 * Gelen ham satırı (12 sayı) monitör durumuna uygular.
 *
 * @param {object} state
 * @param {number[]|null} rawValues
 * @param {number} [nowMs]
 * @returns {boolean} güncellendi mi?
 */
export function updateChannelMonitor(state, rawValues, nowMs = Date.now()) {
  if (!state || !Array.isArray(rawValues) || state.isPaused) return false;

  state.frameCount += 1;
  state.lastUpdateMs = nowMs;

  const count = Math.min(state.channels.length, rawValues.length);
  for (let i = 0; i < count; i += 1) {
    const ch = state.channels[i];
    const val = Number(rawValues[i]);
    if (!Number.isFinite(val)) continue;

    ch.previousValue = ch.value;
    ch.value = val;

    if (ch.min === null || val < ch.min) ch.min = val;
    if (ch.max === null || val > ch.max) ch.max = val;

    if (ch.baseline !== null) {
      ch.delta = val - ch.baseline;
    } else {
      ch.delta = ch.previousValue !== null ? val - ch.previousValue : 0;
    }

    // Ani sıçrama kontrolü (son adıma göre 50+ fark)
    const stepDiff = ch.previousValue !== null ? Math.abs(val - ch.previousValue) : 0;
    if (stepDiff >= SPIKE_DELTA_THRESHOLD) {
      ch.spike = true;
      ch.lastSpikeAt = nowMs;
    } else if (nowMs - ch.lastSpikeAt > 600) {
      ch.spike = false;
    }
  }

  // Vektör Normları
  const v = rawValues;

  // 1. Eğim / Yerçekimi (#2, #3)
  if (v.length >= 3 && Number.isFinite(v[1]) && Number.isFinite(v[2])) {
    const x = Number(v[1]);
    const y = Number(v[2]);
    const norm = Math.round(Math.hypot(x, y));
    const angle = Math.round((Math.atan2(y, x) * 180) / Math.PI);
    const isGravity = norm >= 900 && norm <= 1150;
    state.vectors.tilt = {
      norm,
      angleDeg: angle,
      isGravity,
      note: isGravity
        ? `${norm} LSB · ~1.0g (${angle}°) — Yerçekimi/Eğim`
        : `${norm} LSB (${angle}°)`,
    };
  }

  // 2. Manyetik Alan (#4, #5, #6)
  if (v.length >= 6 && Number.isFinite(v[3]) && Number.isFinite(v[4]) && Number.isFinite(v[5])) {
    const bx = Number(v[3]);
    const by = Number(v[4]);
    const bz = Number(v[5]);
    const norm = Math.round(Math.hypot(bx, by, bz));
    const maxComp = Math.max(Math.abs(bx), Math.abs(by), Math.abs(bz));
    state.vectors.magnetic = {
      norm,
      maxComponent: maxComp,
      note: `${norm} LSB (Bx:${bx} By:${by} Bz:${bz})`,
    };
  }

  // 3. Yön / Pusula (#7, #8, #9)
  if (v.length >= 9 && Number.isFinite(v[6]) && Number.isFinite(v[7]) && Number.isFinite(v[8])) {
    const ox = Number(v[6]);
    const oy = Number(v[7]);
    const oz = Number(v[8]);
    const norm = Math.round(Math.hypot(ox, oy, oz));
    state.vectors.orientation = {
      norm,
      note: `${norm} LSB · Sabit referans normu`,
    };
  }

  return true;
}

/**
 * Mevcut anlık değerleri baseline (sıfır referansı) olarak kilitler.
 *
 * @param {object} state
 */
export function tareChannelMonitor(state) {
  if (!state || !Array.isArray(state.channels)) return;
  for (const ch of state.channels) {
    if (ch.value !== null) {
      ch.baseline = ch.value;
      ch.delta = 0;
    }
  }
}

/**
 * Min / Max geçmişini ve baseline'ı sıfırlar.
 *
 * @param {object} state
 */
export function resetChannelMonitorStats(state) {
  if (!state || !Array.isArray(state.channels)) return;
  for (const ch of state.channels) {
    ch.baseline = null;
    ch.delta = null;
    if (ch.value !== null) {
      ch.min = ch.value;
      ch.max = ch.value;
    } else {
      ch.min = null;
      ch.max = null;
    }
    ch.spike = false;
  }
}

/**
 * Dondurma (pause) durumunu tersine çevirir.
 *
 * @param {object} state
 * @returns {boolean} yeni isPaused durumu
 */
export function togglePauseChannelMonitor(state) {
  if (!state) return false;
  state.isPaused = !state.isPaused;
  return state.isPaused;
}

/**
 * Monitörün DOM gösterimini günceller.
 *
 * @param {Document} doc
 * @param {object} state
 */
/**
 * Monitör DOM kimlikleri. İKİ YÜZEY aynı durumu basar: CANLI 3D kartı ve
 * RADAR sekmesindeki kart. Kimlikler parametredir çünkü aynı ID iki kez
 * olamaz; satır içi hücre kimlikleri `prefix` alır (`radar-ch-val-0` gibi).
 */
export const CHANNEL_MONITOR_IDS = Object.freeze({
  count: "live-channel-monitor-count",
  pause: "btn-channel-pause",
  tilt: "val-vec-tilt",
  mag: "val-vec-mag",
  orient: "val-vec-orient",
  grid: "live-channel-grid",
  prefix: "",
});

export const RADAR_CHANNEL_MONITOR_IDS = Object.freeze({
  count: "radar-channel-monitor-count",
  pause: "radar-btn-channel-pause",
  tilt: "radar-val-vec-tilt",
  mag: "radar-val-vec-mag",
  orient: "radar-val-vec-orient",
  grid: "radar-channel-grid",
  prefix: "radar-",
});

export function renderChannelMonitorDOM(doc, state, ids = CHANNEL_MONITOR_IDS) {
  if (!doc || !state) return;
  const id = (key) => ids?.[key] || CHANNEL_MONITOR_IDS[key];
  const rowId = (name) => `${ids?.prefix || ""}${name}`;

  // Paket sayacı
  const countEl = doc.getElementById(id("count"));
  if (countEl) {
    countEl.textContent = state.isPaused
      ? `⏸ DONDURULDU (${state.frameCount} paket)`
      : `${state.frameCount} paket`;
  }

  // Dondurma düğmesi metni
  const pauseBtn = doc.getElementById(id("pause"));
  if (pauseBtn) {
    pauseBtn.textContent = state.isPaused ? "▶ Devam" : "⏸ Dondur";
    pauseBtn.classList.toggle("accent", state.isPaused);
  }

  // Vektör rozetleri
  const tiltVal = doc.getElementById(id("tilt"));
  if (tiltVal) {
    const t = state.vectors.tilt;
    tiltVal.textContent = t.norm !== null ? `${t.norm} LSB (${t.angleDeg ?? 0}°)` : "—";
    if (t.isGravity) {
      tiltVal.style.color = "#7ec8e8";
    } else {
      tiltVal.style.color = "var(--text)";
    }
  }

  const magVal = doc.getElementById(id("mag"));
  if (magVal) {
    const m = state.vectors.magnetic;
    magVal.textContent = m.norm !== null ? `${m.norm} LSB` : "—";
    if (m.norm !== null && m.norm > 150) {
      magVal.style.color = "#ff8c70"; // Manyetik anomali / mıknatıs uyarısı
    } else {
      magVal.style.color = "var(--text)";
    }
  }

  const orientVal = doc.getElementById(id("orient"));
  if (orientVal) {
    const o = state.vectors.orientation;
    orientVal.textContent = o.norm !== null ? `${o.norm} LSB` : "—";
  }

  // 12 Kanal Izgarası
  const gridEl = doc.getElementById(id("grid"));
  if (!gridEl) return;

  // Çocuklar ilk seferde yoksa kur
  if (!gridEl.children || gridEl.children.length !== state.channels.length) {
    if (typeof gridEl.replaceChildren === "function") gridEl.replaceChildren();
    else gridEl.innerHTML = "";

    for (const ch of state.channels) {
      const cell = doc.createElement("div");
      cell.className = "channel-cell";
      cell.id = rowId(`channel-cell-${ch.index}`);

      const header = doc.createElement("div");
      header.className = "ch-header";
      const name = doc.createElement("span");
      name.className = "ch-name";
      name.textContent = ch.name;
      const hint = doc.createElement("span");
      hint.className = "ch-hint";
      hint.textContent = ch.shortHint;
      hint.title = ch.hint;
      header.appendChild(name);
      header.appendChild(hint);

      const val = doc.createElement("div");
      val.className = "ch-val";
      val.id = rowId(`ch-val-${ch.index}`);
      val.textContent = "—";

      const meta = doc.createElement("div");
      meta.className = "ch-meta";
      const delta = doc.createElement("span");
      delta.className = "ch-delta";
      delta.id = rowId(`ch-delta-${ch.index}`);
      delta.textContent = "Δ 0";
      const range = doc.createElement("span");
      range.className = "ch-range";
      range.id = rowId(`ch-range-${ch.index}`);
      range.textContent = "—";
      meta.appendChild(delta);
      meta.appendChild(range);

      const barWrap = doc.createElement("div");
      barWrap.className = "ch-bar-wrap";
      const barFill = doc.createElement("div");
      barFill.className = "ch-bar-fill";
      barFill.id = rowId(`ch-bar-${ch.index}`);
      barWrap.appendChild(barFill);

      cell.appendChild(header);
      cell.appendChild(val);
      cell.appendChild(meta);
      cell.appendChild(barWrap);
      gridEl.appendChild(cell);
    }
  }

  // Hücre değerlerini tazele
  for (const ch of state.channels) {
    const valEl = doc.getElementById(rowId(`ch-val-${ch.index}`));
    if (valEl) {
      valEl.textContent = ch.value !== null ? String(ch.value) : "—";
    }

    const deltaEl = doc.getElementById(rowId(`ch-delta-${ch.index}`));
    if (deltaEl) {
      if (ch.delta !== null && ch.delta !== 0) {
        const sign = ch.delta > 0 ? "+" : "";
        deltaEl.textContent = `Δ ${sign}${ch.delta}`;
        deltaEl.style.color = ch.delta > 0 ? "#7ec8e8" : "#ff8c70";
      } else {
        deltaEl.textContent = "Δ 0";
        deltaEl.style.color = "var(--muted)";
      }
    }

    const rangeEl = doc.getElementById(rowId(`ch-range-${ch.index}`));
    if (rangeEl) {
      if (ch.min !== null && ch.max !== null) {
        rangeEl.textContent = `${ch.min}..${ch.max}`;
      } else {
        rangeEl.textContent = "—";
      }
    }

    // Mini bar doluluk oranı
    const barEl = doc.getElementById(rowId(`ch-bar-${ch.index}`));
    if (barEl && ch.min !== null && ch.max !== null && ch.value !== null) {
      const span = ch.max - ch.min;
      const pct = span > 0 ? Math.max(5, Math.min(100, Math.round(((ch.value - ch.min) / span) * 100))) : 50;
      barEl.style.width = `${pct}%`;
    }

    // Sıçrama parıldaması
    const cellEl = doc.getElementById(rowId(`channel-cell-${ch.index}`));
    if (cellEl) {
      if (ch.spike) {
        cellEl.classList.add("channel-spike");
      } else {
        cellEl.classList.remove("channel-spike");
      }
    }
  }
}
