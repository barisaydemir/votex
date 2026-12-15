/**
 * liveDeviceMarkPixels.mjs — KAREDEN piksel okuma (saf; tarayıcı/three yok).
 *
 * Neden: sahne ağacı "nesne var" der ama "ekranda ÇİZİLDİ mi" demez. Bu modül
 * gerçek PNG'yi çözer ve ölçülen projeksiyon noktalarıyla karşılaştırır:
 *   - sarı CİHAZ gövdesi (top + etiket) hesaplanan ekran noktasında mı,
 *   - kadrajda ondan BAŞKA sarı gövde var mı,
 *   - radar halkaları cihazın çevresinde mi (kökte değil),
 *   - iki fazdaki gövde konumu sahne koordinatındaki kaymayla tutarlı mı.
 *
 * PNG çözücü bağımlılıksızdır (zlib + filtre çözümü, 8 bit RGB/RGBA/gri).
 */

import { inflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * PNG tamponunu RGBA'ya çözer (8 bit; renk tipi 0/2/6, girişim yok).
 *
 * @param {Buffer} buffer
 * @returns {{width:number, height:number, data:Uint8Array}} RGBA, satır satır
 */
export function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("PNG imzası yok");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const start = offset + 8;
    const chunk = buffer.subarray(start, start + length);
    if (type === "IHDR") {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      if (chunk[12] !== 0) throw new Error("PNG girişimli (interlaced) — desteklenmiyor");
    } else if (type === "IDAT") {
      idat.push(chunk);
    } else if (type === "IEND") {
      break;
    }
    offset = start + length + 4;
  }
  if (!width || !height) throw new Error("PNG IHDR okunamadı");
  if (bitDepth !== 8) throw new Error(`PNG bit derinliği ${bitDepth} — yalnız 8 desteklenir`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`PNG renk tipi ${colorType} — desteklenmiyor`);

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  const line = new Uint8Array(stride);
  const previous = new Uint8Array(stride);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    if (pos >= raw.length) throw new Error("PNG verisi eksik");
    const filter = raw[pos];
    pos += 1;
    for (let i = 0; i < stride; i += 1) line[i] = raw[pos + i];
    pos += stride;
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = previous[i];
      const c = i >= channels ? previous[i - channels] : 0;
      let value = line[i];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) {
        throw new Error(`PNG bilinmeyen filtre ${filter}`);
      }
      line[i] = value & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      if (channels === 4) {
        out[dst] = line[src];
        out[dst + 1] = line[src + 1];
        out[dst + 2] = line[src + 2];
        out[dst + 3] = line[src + 3];
      } else if (channels === 3) {
        out[dst] = line[src];
        out[dst + 1] = line[src + 1];
        out[dst + 2] = line[src + 2];
        out[dst + 3] = 255;
      } else {
        out[dst] = line[src];
        out[dst + 1] = line[src];
        out[dst + 2] = line[src];
        out[dst + 3] = 255;
      }
    }
    previous.set(line);
  }
  return { width, height, data: out };
}

/** CİHAZ modelinin rengi (0xffd23f) — EKRANDA ölçülen ton aşağıda. */
export const DEVICE_YELLOW = Object.freeze([255, 210, 63]);

/**
 * EKRANDA ÖLÇÜLEN cihaz sarısı: renderer renk uzayı yüzünden `#ffd23f`
 * `#ffea88` olarak çıkıyor (karede ölçüldü). Etiket ve top aynı tondadır.
 * Operatör "merkez" yazısı da bu tondadır — ayrım renkten değil KÜME/KONUMDAN.
 */
export const DEVICE_YELLOW_ON_SCREEN = Object.freeze([255, 234, 136]);

/**
 * CİHAZ sarısı maskesi (ekranda ölçülen ton). Operatör oku (0xf5c542 →
 * ekranda mavi kanalı 66) bu maskeye GİRMEZ; "merkez" yazısı girer.
 *
 * @param {{width:number,height:number,data:Uint8Array}} image
 * @returns {Uint8Array} 1 = cihaz sarısı
 */
export function yellowMask(image) {
  const { width, height, data } = image;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    if (r >= 215 && g >= 195 && b >= 80 && b <= 200 && r - b >= 55 && g - b >= 45) mask[i] = 1;
  }
  return mask;
}

/**
 * 8 komşuluk bağlı bileşenler + şekil ölçütleri (dolu gövde mi, ince çizgi mi).
 *
 * @param {{width:number,height:number,data:Uint8Array}} image
 * @param {Uint8Array} mask
 * @returns {Array<{area:number, cx:number, cy:number, minX:number, minY:number,
 *   maxX:number, maxY:number, width:number, height:number, fill:number}>}
 */
export function blobs(image, mask) {
  const { width, height } = image;
  const seen = new Uint8Array(width * height);
  const out = [];
  const stack = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    let area = 0;
    let sumX = 0;
    let sumY = 0;
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    while (stack.length) {
      const index = stack.pop();
      const x = index % width;
      const y = (index - x) / width;
      area += 1;
      sumX += x;
      sumY += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    out.push({
      area,
      cx: Number((sumX / area).toFixed(2)),
      cy: Number((sumY / area).toFixed(2)),
      minX, minY, maxX, maxY,
      width: bw,
      height: bh,
      fill: Number((area / (bw * bh)).toFixed(3)),
    });
  }
  return out.sort((a, b) => b.area - a.area);
}

/** Piksel parlaklığı (0..255); kare dışında `null`. */
function luma(image, x, y) {
  const { width, height, data } = image;
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  const i = (y * width + x) * 4;
  return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
}

/**
 * Halka görünürlüğü: verilen merkez ve yarıçaplarda, her açıda halka bandında
 * (r ± tol) yerel arka plandan (r + 8..12 px) parlak piksel var mı?
 *
 * Radar halkaları ince ve soluk çizgilerdir; "kökte ikinci disk" iddiasını
 * ölçmenin yolu bu: aynı yarıçaplarda köken çevresinde de parlaklık var mı?
 *
 * @param {{width:number,height:number,data:Uint8Array}} image
 * @param {{cx:number, cy:number, radiiPx:number[], samples?:number, tolerancePx?:number,
 *   contrast?:number}} input
 * @returns {{coverage:number, perRing:Array<{radiusPx:number, coverage:number}>}}
 */
export function ringCoverage(image, { cx, cy, radiiPx, samples = 180, tolerancePx = 1.5, contrast = 10 } = {}) {
  const radii = (Array.isArray(radiiPx) ? radiiPx : []).filter((r) => Number.isFinite(r) && r > 4);
  const perRing = radii.map((radiusPx) => {
    let hits = 0;
    let tested = 0;
    for (let i = 0; i < samples; i += 1) {
      const angle = (i / samples) * Math.PI * 2;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      let best = 0;
      for (let d = -tolerancePx; d <= tolerancePx; d += 1) {
        best = Math.max(best, luma(image, Math.round(cx + dx * (radiusPx + d)), Math.round(cy + dy * (radiusPx + d))));
      }
      let background = 0;
      for (let d = 6; d <= 12; d += 2) {
        background += luma(image, Math.round(cx + dx * (radiusPx + d)), Math.round(cy + dy * (radiusPx + d)));
      }
      background /= 4;
      tested += 1;
      if (best - background >= contrast) hits += 1;
    }
    return { radiusPx: Number(radiusPx.toFixed(1)), coverage: Number((hits / tested).toFixed(3)) };
  });
  const coverage = perRing.length
    ? Number((perRing.reduce((sum, r) => sum + r.coverage, 0) / perRing.length).toFixed(3))
    : 0;
  return { coverage, perRing };
}

/** Görüntünün "boş tuval" olup olmadığı: aydınlık piksel payı. */
export function litShare(image, threshold = 40) {
  const { width, height, data } = image;
  let lit = 0;
  for (let i = 0; i < width * height; i += 1) {
          const l = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
      if (l >= threshold) lit += 1;
  }
  return Number((lit / (width * height)).toFixed(4));
}

/**
 * Sarı küme ölçümü: hesaplanan nokta çevresindeki piksel sayısı/ağırlık merkezi
 * ve karenin TAMAMINDAKİ sarı blob'lar (ikinci gövde araması için).
 *
 * @param {{width:number,height:number,data:Uint8Array}} image
 * @param {{x:number, y:number, radius?:number, minBlobArea?:number}} input
 * @returns {{total:number, nearCount:number, cx:number|null, cy:number|null,
 *   blobs:Array<object>}}
 */
export function yellowStats(image, { x, y, radius = 14, minBlobArea = 6 } = {}) {
  const { width } = image;
  const mask = yellowMask(image);
  let total = 0;
  let nearCount = 0;
  let sumX = 0;
  let sumY = 0;
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue;
    total += 1;
    const px = index % width;
    const py = (index - px) / width;
    if (Math.hypot(px - x, py - y) <= radius) {
      nearCount += 1;
      sumX += px;
      sumY += py;
    }
  }
  const all = blobs(image, mask).filter((b) => b.area >= minBlobArea);
  return {
    total,
    nearCount,
    cx: nearCount ? Number((sumX / nearCount).toFixed(2)) : null,
    cy: nearCount ? Number((sumY / nearCount).toFixed(2)) : null,
    blobs: all,
  };
}

/** Kare medyan parlaklığı (tuval boş mu?). */
export function medianLuma(image) {
  const { width, height, data } = image;
  const values = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      values.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    }
  }
  values.sort((a, b) => a - b);
  return Number(values[Math.floor(values.length / 2)].toFixed(1));
}

/** Disk içi ortalama parlaklık (cihaz noktası gerçekten parlak gövde mi?). */
export function meanLumaDisc(image, { x, y, radius = 6 } = {}) {
  let sum = 0;
  let n = 0;
  for (let py = Math.round(y - radius); py <= y + radius; py += 1) {
    for (let px = Math.round(x - radius); px <= x + radius; px += 1) {
      if (Math.hypot(px - x, py - y) > radius) continue;
      const l = luma(image, px, py);
      if (l === null) continue;
      sum += l;
      n += 1;
    }
  }
  return n ? Number((sum / n).toFixed(1)) : 0;
}

/**
 * Radar halkası profili: verilen merkezde her yarıçapta halka bandı yerel
 * arka plandan ne kadar parlak? Eksen çizgileri (artı işareti) ÖRNEK DIŞI —
 * yoksa kökendeki artı işareti sahte "halka" üretiyor (ölçüldü).
 *
 * @param {{width:number,height:number,data:Uint8Array}} image
 * @param {{cx:number,cy:number,radiiPx:number[]}} input
 * @returns {{perRing:Array<{radiusPx:number,median:number,hits:number}>, meanHits:number,
 *   ringsAbove:number}}
 */
export function ringProfile(image, { cx, cy, radiiPx = [] } = {}) {
  const radii = radiiPx.filter((r) => Number.isFinite(r) && r > 4);
  const perRing = radii.map((radiusPx) => {
    const values = [];
    for (let deg = 0; deg < 360; deg += 2) {
      const within = deg % 90;
      if (within < 5 || within > 85) continue;
      const angle = (deg * Math.PI) / 180;
      let best = -1;
      for (let d = -2; d <= 2; d += 1) {
        const v = luma(image, Math.round(cx + Math.cos(angle) * (radiusPx + d)), Math.round(cy + Math.sin(angle) * (radiusPx + d)));
        if (v !== null && v > best) best = v;
      }
      let background = 0;
      let samples = 0;
      for (let d = 6; d <= 14; d += 2) {
        const v = luma(image, Math.round(cx + Math.cos(angle) * (radiusPx + d)), Math.round(cy + Math.sin(angle) * (radiusPx + d)));
        if (v === null) continue;
        background += v;
        samples += 1;
      }
      if (best < 0 || !samples) continue;
      values.push(best - background / samples);
    }
    if (!values.length) return { radiusPx: Number(radiusPx.toFixed(1)), median: 0, hits: 0 };
    const sorted = [...values].sort((a, b) => a - b);
    return {
      radiusPx: Number(radiusPx.toFixed(1)),
      median: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
      hits: Number((values.filter((v) => v >= 8).length / values.length).toFixed(3)),
    };
  });
  const meanHits = perRing.length
    ? Number((perRing.reduce((sum, r) => sum + r.hits, 0) / perRing.length).toFixed(3))
    : 0;
  return {
    perRing,
    meanHits,
    ringsAbove: perRing.filter((r) => r.hits >= 0.35).length,
  };
}

/**
 * Bir karenin cihaz ölçümü: sarı küme, gövde parlaklığı, halkalar (cihaz + köken).
 *
 * @param {{width:number,height:number,data:Uint8Array}} image
 * @param {{device:{x:number,y:number}, origin:{x:number,y:number}, radiiPx:number[]}} input
 * @returns {object}
 */
export function measureFrame(image, { device, origin, radiiPx = [] } = {}) {
  return {
    width: image.width,
    height: image.height,
    device,
    origin,
    litShare: litShare(image),
    medianLuma: medianLuma(image),
    discLuma: meanLumaDisc(image, { x: device.x, y: device.y, radius: 6 }),
    yellow: yellowStats(image, { x: device.x, y: device.y, radius: 14 }),
    ringsAtDevice: ringProfile(image, { cx: device.x, cy: device.y, radiiPx }),
    ringsAtOrigin: ringProfile(image, { cx: origin.x, cy: origin.y, radiiPx }),
    deviceOriginPx: Number(Math.hypot(device.x - origin.x, device.y - origin.y).toFixed(1)),
  };
}

/**
 * Piksel hükümleri (saf): karede cihaz gerçekten ÇİZİLMİŞ mi?
 *
 * @param {{frames:{A:object, B:object}, expectedShift:{dx:number,dy:number}, tolerancePx?:number}} input
 * @returns {Array<{name:string, ok:boolean, detail:string}>}
 */
export function pixelVerdicts({ frames, expectedShift, tolerancePx = 14 } = {}) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: String(detail ?? "") });
  for (const key of ["A", "B"]) {
    const frame = frames?.[key];
    if (!frame) {
      check(`FAZ ${key} · kare okunamadı`, false, "piksel ölçümü yok");
      continue;
    }
    const yellow = frame.yellow;
    check(
      `FAZ ${key} · kare BOŞ DEĞİL (aydınlık piksel payı)`,
      frame.litShare >= 0.05,
      `aydınlık %${(frame.litShare * 100).toFixed(1)} · kare ${frame.width}×${frame.height} · medyan parlaklık ${frame.medianLuma}`,
    );
    check(
      `FAZ ${key} · hesaplanan cihaz noktasında sarı CİHAZ pikselleri`,
      yellow.nearCount >= 25 && yellow.cx !== null
        && Math.hypot(yellow.cx - frame.device.x, yellow.cy - frame.device.y) <= 12,
      `sarı ${yellow.nearCount} piksel (±14 px) · ağırlık merkezi (${yellow.cx}, ${yellow.cy}) · projeksiyon (${frame.device.x.toFixed(1)}, ${frame.device.y.toFixed(1)})`,
    );
    check(
      `FAZ ${key} · cihaz noktası PARLAK gövde (top çizilmiş)`,
      frame.discLuma >= 120 && frame.discLuma >= 3 * Math.max(1, frame.medianLuma),
      `disk parlaklığı ${frame.discLuma} · kare medyanı ${frame.medianLuma}`,
    );
    check(
      `FAZ ${key} · radar halkaları CİHAZIN çevresinde çizili`,
      frame.ringsAtDevice.ringsAbove >= 3 && frame.ringsAtDevice.meanHits >= 0.35,
      `halka ${frame.ringsAtDevice.ringsAbove}/4 · ortalama isabet ${frame.ringsAtDevice.meanHits} · ${JSON.stringify(frame.ringsAtDevice.perRing)}`,
    );
    const second = (yellow.blobs || []).find((b) => b.area >= 25
      && Math.hypot(b.cx - frame.device.x, b.cy - frame.device.y) > 30);
    check(
      `FAZ ${key} · cihazdan uzakta İKİNCİ sarı gövde YOK`,
      !second,
      second
        ? `ikinci küme alan ${second.area} px (${second.width}×${second.height}) merkez (${second.cx}, ${second.cy}) · cihazdan ${Math.hypot(second.cx - frame.device.x, second.cy - frame.device.y).toFixed(1)} px`
        : `30 px dışında alan ≥ 25 px sarı küme yok (karede ${yellow.blobs.length} sarı küme)`,
    );
    const originRelevant = frame.deviceOriginPx >= 80;
    check(
      `FAZ ${key} · KÖKENDE ikinci radar diski yok`,
      !originRelevant || frame.ringsAtOrigin.ringsAbove <= 1,
      originRelevant
        ? `köken halkaları ${frame.ringsAtOrigin.ringsAbove}/4 · ortalama isabet ${frame.ringsAtOrigin.meanHits} (cihaz–köken ${frame.deviceOriginPx} px)`
        : `cihaz kökene yakın (${frame.deviceOriginPx} px) — köken kontrolü uygulanmaz`,
    );
  }
  const a = frames?.A?.yellow;
  const b = frames?.B?.yellow;
  if (a?.cx !== null && a?.cx !== undefined && b?.cx !== null && b?.cx !== undefined) {
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const ex = Number(expectedShift?.dx) || 0;
    const ey = Number(expectedShift?.dy) || 0;
    check(
      "İKİ KARE · sarı gövde kayması sahne Δx/Δz ile TUTARLI",
      Math.abs(dx - ex) <= tolerancePx && Math.abs(dy - ey) <= tolerancePx,
      `ölçülen (${dx.toFixed(1)}, ${dy.toFixed(1)}) px · beklenen (${ex.toFixed(1)}, ${ey.toFixed(1)}) px · sapma (${(dx - ex).toFixed(1)}, ${(dy - ey).toFixed(1)}) ≤ ${tolerancePx}`,
    );
  } else {
    check("İKİ KARE · sarı gövde kayması sahne Δx/Δz ile TUTARLI", false, "sarı gövde iki fazda da bulunamadı");
  }
  return checks;
}

/**
 * Sahne koordinatındaki kaymanın karede beklenen piksel kayması.
 *
 * İzdüşüm noktalarından okunur (`phaseA/phaseB.deviceScreen`) — ikinci bir
 * kamera/projeksiyon kuralı yazılmaz.
 *
 * @param {{x:number,y:number}} a
 * @param {{x:number,y:number}} b
 * @returns {{dx:number, dy:number}}
 */
export function expectedShift(a, b) {
  return { dx: Number((b.x - a.x).toFixed(2)), dy: Number((b.y - a.y).toFixed(2)) };
}
