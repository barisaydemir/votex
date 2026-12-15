/**
 * syntheticField.mjs — BİLİNEN yapılı YAPAY SAHA → PROTON biçiminde kayıt (.bin).
 *
 * Amaç (yapı çıkarma planı Faz 0): gerçek sahada doğru cevap bilinmiyor; bu
 * üretici yeri/boyu bilinen hedeflerden, ÖLÇÜLMÜŞ cihaz kusurlarıyla kayıt
 * üretir. Puanlama `syntheticFieldProbe.mjs`te, ÜRETİM zinciriyle yapılır.
 *
 * Satır (12 alan, metin): #1–3 ivme (mg, cihaz ekseni) · #4–6 jiroskop ·
 * #7–9 pusula manyetometresi · #10 tek eksen manyetik prob · #11 0 · #12 lidar.
 *
 * Yürüyüş: serpantin hatlar; hat sonunda cihaz döner (jiroskop sıçrar).
 * Konum zinciri ivmedeki adım darbesinden + pusula başından iz kurar; bu
 * yüzden pusula vektörü ve ivme, yürüme başıyla TUTARLI üretilir.
 *
 * Kusurlar (2026-12-15 ölçümlerinden; her biri açılıp kapatılabilir):
 *   noise   gürültü: ÖLÇÜLMÜŞ renkli model (varsayılan, noiseModel "olculmus"):
 *           hızlı AR(1) sd 29, ardışık ρ 0,68 + yavaş OU sd 11, τ 15 s.
 *           Gerçek durgun kayıtlardan (2026-12-15, 202 blok / ~17 saat):
 *           √(D/2) ardışık 16,3 · 0,5 s 29 · 1–60 s 30–33; 5 s blok ort. sd 12,
 *           20 s 7,7. Beyaz sd 30 (eski model) ardışık farkı 42 verir — gerçeğin
 *           2,6 katı; ardışık farktan σ çıkaran eşikleri olduğundan iyi gösterir.
 *           noiseModel "beyaz" eski modeli seçer (A/B). noiseSd toplamı ölçekler
 *           (30 = ölçülen düzey).
 *   drift   yavaş kayma ~10/dk
 *   breaks  büyük metalden sonra kalıcı taban kayması 100–200
 *   turnOff dönüşte yön ofseti: tek eksen prob Dünya alanı izdüşümü (±A·cos(baş))
 *   spikes  ~1/1000 satır tek örneklik ±255 jiroskop sıçraması
 */

export const RATE_HZ = 18;          // satır/s (ölçülen ~17–18)
export const STEP_HZ = 1.8;         // adım/s
export const STEP_M = 0.65;         // zincirin varsayılan adım boyu (MAG_DEFAULT_STEP_M)
export const GRAVITY = 1030;        // |a| (mg)
export const EARTH = { total: 240, inclDeg: 56.5 }; // pusula ölçeği (|v| ≈ 190–250)
export const TILT_DEG = 77;         // ahmet1: eğim 75–80°

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function gauss(rand) {
  const u = Math.max(1e-12, rand());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Dünya → cihaz: önce baş (düşey eksen etrafında), sonra sabit eğim. */
function deviceVectors(headingRad, tiltRad) {
  // Dünya: x doğu, y kuzey, z yukarı. Cihaz +x ileri (yürüme yönü) varsayımı.
  const incl = (EARTH.inclDeg * Math.PI) / 180;
  const bWorld = [0, EARTH.total * Math.cos(incl), -EARTH.total * Math.sin(incl)]; // kuzey + aşağı
  const gWorld = [0, 0, -GRAVITY]; // ivmeölçer AŞAĞI yönü verir (zincir bu sözleşmeyi okur)
  // Cihaz eksenleri dünyada: ileri f, sol l, üst u (eğim f'yi aşağı yatırır).
  const f0 = [Math.sin(headingRad), Math.cos(headingRad), 0];
  const l0 = [-Math.cos(headingRad), Math.sin(headingRad), 0];
  const up = [0, 0, 1];
  const ct = Math.cos(tiltRad); const st = Math.sin(tiltRad);
  const f = f0.map((v, i) => ct * v - st * up[i]);
  const u = f0.map((v, i) => st * v + ct * up[i]);
  const l = l0;
  const proj = (w) => [w[0] * f[0] + w[1] * f[1] + w[2] * f[2], w[0] * l[0] + w[1] * l[1] + w[2] * l[2], w[0] * u[0] + w[1] * u[1] + w[2] * u[2]];
  return { acc: proj(gWorld), mag: proj(bWorld) };
}

/** Hedefin #10'a katkısı (birim): metal = dar güçlü çift kutup; boşluk = geniş zayıf negatif. */
function targetSignal(t, x, y, h) {
  const dx = x - t.x; const dy = y - t.y;
  if (t.type === "metal") {
    const r2 = dx * dx + dy * dy + (t.depthM + h) ** 2;
    const d = t.depthM + h;
    // basit düşey dipol: ana tepe + kuzeyde negatif kanat
    return t.amp * (d ** 3) * ((2 * d * d - dx * dx - dy * dy) / r2 ** 2.5) * d * d / 2;
  }
  // boşluk: yatay prizma (genişlik × uzunluk), kenarlarda yumuşak geçiş
  const sx = Math.max(0, Math.abs(dx) - t.widthM / 2);
  const sy = Math.max(0, Math.abs(dy) - t.lengthM / 2);
  const s = Math.hypot(sx, sy);
  const soft = t.depthM + h;
  return t.amp / (1 + (s / soft) ** 2) ** 1.5;
}

/**
 * Saha kaydını üret.
 * @param {{targets:Array, lines?:number, lineLengthM?:number, spacingM?:number,
 *   headingDeg?:number, defects?:object, seed?:number, heightM?:number}} spec
 */
export function makeSurvey({
  targets = [],
  lines = 5,
  lineLengthM = 16,
  spacingM = 1,
  headingDeg = 0,
  heightM = 0.8,
  standS = 15,
  defects = {},
  seed = 7,
} = {}) {
  const rand = rng(seed);
  const d = { noise: true, drift: true, breaks: true, turnOff: true, spikes: true, ...defects };
  const tilt = (TILT_DEG * Math.PI) / 180;
  const rows = [];
  const truth = []; // her satırın gerçek konumu (x, y)
  let x = 0; let y = 0;
  let heading = (headingDeg * Math.PI) / 180;
  let baseShift = 0;
  const hitMetal = new Set();
  // renkli gürültü durumu (ölçülmüş model)
  const noiseScale = (d.noiseSd ?? 30) / 30;
  const FAST_RHO = 0.68;
  const SLOW_A = Math.exp(-1 / (RATE_HZ * 15));
  // ayrı akış: ana akış (ivme/jiro/pusula) eski üretimle satır satır hizalı kalır
  const nrand = rng((seed * 2654435761) ^ 0x5bd1e995);
  let fastN = gauss(nrand) * 29 * noiseScale;
  let slowN = gauss(nrand) * 11 * noiseScale;
  const turnAmp = 300; // tek eksen probun Dünya alanı izdüşümü değişimi (ölçülen dönme ofsetleri 250–1100)

  const emit = ({ walking, stepPhase, turning, gyroZ }) => {
    const i = rows.length;
    const { acc, mag } = deviceVectors(heading, tilt);
    let a = acc.slice();
    if (walking) {
      // adım darbesi: düşey (cihaz u≈) bileşende yarım sinüs, |a| ~ +120
      const pulse = Math.max(0, Math.sin(2 * Math.PI * stepPhase)) * 140;
      const g = Math.hypot(...acc);
      a = a.map((v) => v + (v / g) * pulse);
    }
    a = a.map((v) => v + gauss(rand) * 6);
    let gyro = [gauss(rand) * 3, gauss(rand) * 3, (turning ? gyroZ : 0) + gauss(rand) * 3];
    if (d.spikes && rand() < 0.001) gyro[Math.floor(rand() * 3)] = rand() < 0.5 ? -255 : 255;
    const m = mag.map((v) => v + gauss(rand) * 1.5);
    let probe = 0;
    for (const t of targets) probe += targetSignal(t, x, y, heightM);
    // büyük metal üstünden geçince kalıcı taban kayması (kaşık testi deseni)
    if (d.breaks) {
      for (const [k, t] of targets.entries()) {
        if (t.type !== "metal" || hitMetal.has(k)) continue;
        if (Math.hypot(x - t.x, y - t.y) < 0.4) {
          hitMetal.add(k);
          baseShift += (rand() < 0.5 ? -1 : 1) * (100 + rand() * 100);
        }
      }
      probe += baseShift;
    }
    if (d.turnOff) probe += turnAmp * Math.cos(heading);
    if (d.drift) probe += (10 / 60) * (i / RATE_HZ);
    if (d.noise) {
      const white = gauss(rand); // ana akıştan her durumda çekilir (hizalama)
      if (d.noiseModel === "beyaz") probe += white * (d.noiseSd ?? 30);
      else {
        fastN = FAST_RHO * fastN + Math.sqrt(1 - FAST_RHO * FAST_RHO) * 29 * noiseScale * gauss(nrand);
        slowN = SLOW_A * slowN + Math.sqrt(1 - SLOW_A * SLOW_A) * 11 * noiseScale * gauss(nrand);
        probe += fastN + slowN;
      }
    }
    const row = [...a.map(Math.round), ...gyro.map(Math.round), ...m.map(Math.round), Math.round(probe), 0, 85 + Math.round(gauss(rand))];
    rows.push(row);
    truth.push({ x, y });
  };

  const stand = (seconds) => {
    for (let k = 0; k < seconds * RATE_HZ; k += 1) emit({ walking: false, stepPhase: 0 });
  };
  const walk = (meters) => {
    const steps = Math.round(meters / STEP_M);
    const perStep = RATE_HZ / STEP_HZ;
    for (let s = 0; s < steps; s += 1) {
      for (let k = 0; k < perStep; k += 1) {
        const frac = 1 / perStep;
        x += Math.sin(heading) * STEP_M * frac;
        y += Math.cos(heading) * STEP_M * frac;
        emit({ walking: true, stepPhase: k / perStep });
      }
    }
  };
  const turn = (deltaDeg, seconds = 2) => {
    const n = Math.round(seconds * RATE_HZ);
    const per = ((deltaDeg * Math.PI) / 180) / n;
    for (let k = 0; k < n; k += 1) {
      heading += per;
      emit({ walking: false, stepPhase: 0, turning: true, gyroZ: Math.sign(deltaDeg) * 800 });
    }
  };

  stand(standS);
  for (let line = 0; line < lines; line += 1) {
    walk(lineLengthM);
    if (line === lines - 1) break;
    const dir = line % 2 === 0 ? 1 : -1; // serpantin: sağa dön, ara, sağa dön
    turn(90 * dir);
    walk(spacingM);
    turn(90 * dir);
  }
  stand(standS);
  return { rows, truth };
}

/** .bin (metin satırlar) + arrivals.csv içeriği. */
export function toFiles(rows, { startMs = Date.UTC(2026, 11, 15, 12, 0, 0) } = {}) {
  let bin = "";
  let arrivals = "arrived_ms,offset,bytes\n";
  let offset = 0;
  rows.forEach((row, i) => {
    const line = `${row.join(",")}\r\n`;
    const n = Buffer.byteLength(line, "latin1");
    arrivals += `${startMs + Math.round((i * 1000) / RATE_HZ)},${offset},${n}\n`;
    bin += line;
    offset += n;
  });
  return { bin, arrivals };
}
