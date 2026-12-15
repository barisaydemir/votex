/**
 * headingRecordingsProbe.mjs — GERÇEK kayıtlarda baş (yön) zincirinin ölçümü.
 *
 * Soru: ekrandaki cihaz yönü, kaydın kendi ölçtüğü cihaz yönüyle birebir mi?
 *
 * İki bölüm:
 *  A) KİNEMATİK KİMLİK (uydurma VERİ değil, geometri): cihaz ψ kadar dönmüş
 *     düz tutulurken ivme/pusula üçlüleri birinci ilkelerden kurulur ve ÜRETİM
 *     `tiltCompensatedHeadingModel` koşar. Modelin açıyı hangi işaretle
 *     okuduğu böylece ölçülür (kayıt uydurmadan).
 *  B) GERÇEK KAYITLAR: `%APPDATA%/Votex/recordings` içindeki 12 kanallı
 *     `.bin` dosyaları satır satır çözülür; her satır `headingSampleFromRow`
 *     ile örneğe çevrilir, halka `headingTrackerFeed` ile üretim kuralından
 *     geçer, `headingIndicator` kapıları koşar ve prob yönü
 *     `probeSceneDirection` ile sahne açısına çevrilir. Kaydın KENDİ
 *     ivmeölçerinden okunan eğim azimutu (α) beklenen yönün bağımsız
 *     ölçüsüdür.
 *
 * Kullanım:
 *   node scripts/headingRecordingsProbe.mjs [--limit 30] [--json]
 *   VOTEX_RECORDINGS=<klasör> ile başka arşiv.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  tiltCompensatedHeadingModel,
  headingSampleFromRow,
  createHeadingTracker,
  headingTrackerFeed,
} from "../ui/live/heading.js";
import { probeMotionAlpha, probeSceneDirection } from "../ui/live/probeRadarView.js";

const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith("--limit="));
const limit = limitArg ? Math.max(1, Number(limitArg.slice(8)) || 1) : 40;
const asJson = args.includes("--json");

const RECORDINGS = process.env.VOTEX_RECORDINGS
  || path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Votex", "recordings");

const rad = (deg) => (deg * Math.PI) / 180;
const deg = (value) => (value * 180) / Math.PI;
const wrap = (value) => ((Number(value) % 360) + 360) % 360;
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const median = (list) => {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Sahne çerçevesi: x = harita sağı (0°), y = yukarı, z = harita aşağısı (90°). */
function sceneVector(azimuthDeg, tiltDeg) {
  const t = rad(tiltDeg);
  const a = rad(azimuthDeg);
  return [Math.cos(a) * Math.sin(t), -Math.cos(t), Math.sin(a) * Math.sin(t)];
}

/**
 * A) KİNEMATİK KİMLİK: düz tutulan cihaz ψ kadar dönerken üretim modeli ne okur?
 *
 * Cihaz çerçevesi: +x harita azimutu ψ, +y = ψ+90 (operatörün baktığı yön),
 * +z = aşağı (sensör ucu). İvmeölçer üçlüsü kayıtta AŞAĞI yönü verir
 * (`0.4.532` ölçümü: sensör aşağı → `[0,0,1]`).
 */
function kinematicTable() {
  const rows = [];
  for (let psi = 0; psi < 360; psi += 30) {
    const p = rad(psi);
    const xAxis = [Math.cos(p), 0, Math.sin(p)];
    const zAxis = [0, -1, 0];
    // Sağ el: y = z × x.
    const yAxis = [
      zAxis[1] * xAxis[2] - zAxis[2] * xAxis[1],
      zAxis[2] * xAxis[0] - zAxis[0] * xAxis[2],
      zAxis[0] * xAxis[1] - zAxis[1] * xAxis[0],
    ];
    const north = [1, 0, 0];
    const down = [0, -1, 0];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const accDown = [dot(xAxis, down), dot(yAxis, down), dot(zAxis, down)].map((v) => v * 1044);
    const mag = [dot(xAxis, north), dot(yAxis, north), dot(zAxis, north)].map((v) => v * 250);
    const measuredDown = tiltCompensatedHeadingModel({ acc: accDown, mag });
    // Aynı üçlü "spesifik kuvvet" (yukarı) sayılırsa:
    const accUp = accDown.map((v) => -v);
    const measuredUp = tiltCompensatedHeadingModel({ acc: accUp, mag });
    rows.push({
      psi,
      degDown: measuredDown.deg,
      degUp: measuredUp.deg,
      deltaDown: measuredDown.deg === null ? null : angleDiff(wrap(measuredDown.deg), psi),
      deltaUp: measuredUp.deg === null ? null : angleDiff(wrap(measuredUp.deg), psi),
    });
  }
  return rows;
}

function parseRows(text) {
  const rows = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(",").map((v) => Number(v.trim()));
    if (parts.length !== 12 || !parts.every((v) => Number.isFinite(v))) continue;
    rows.push(parts);
  }
  return rows;
}

/** Kaydın yanındaki `.arrivals.csv` (arrived_ms, offset, bytes). */
function readArrivals(file) {
  const csv = file.replace(/\.bin$/i, ".arrivals.csv");
  if (!fs.existsSync(csv)) return null;
  const packets = [];
  for (const raw of fs.readFileSync(csv, "utf8").split(/\r?\n/)) {
    const parts = raw.trim().split(",").map((v) => Number(v.trim()));
    if (parts.length < 3 || !parts.every((v) => Number.isFinite(v))) continue;
    packets.push({ at: parts[0], offset: parts[1], bytes: parts[2] });
  }
  return packets.length ? packets : null;
}

/**
 * Satır → AKIŞ ZAMANI. Her satırın bayt uzunluğu bilinir; paket (offset,bytes)
 * aralığında TAMAMLANAN satır o paketin geliş zamanını alır (uydurma yok).
 */
function rowStamps(text, packets) {
  if (!packets) return null;
  const lines = String(text).split(/\r?\n/);
  const stamps = [];
  let cum = 0;
  let p = 0;
  for (const line of lines) {
    const length = Buffer.byteLength(line, "utf8") + 2; // satır sonu
    cum += length;
    while (p < packets.length - 1 && packets[p].offset + packets[p].bytes < cum) p += 1;
    const packet = packets[Math.min(p, packets.length - 1)];
    stamps.push(cum <= packet.offset + packet.bytes ? packet.at : null);
  }
  return stamps;
}

/**
 * Gerçek kaydı ÜRETİM zincirinden geçirir: satır → örnek → halka/kapı →
 * gösterim açısı → `probeSceneDirection` (ekranda çizilen yön).
 *
 * Ölçülenler:
 *  - `screenErr`: gösterim açısı ile sahne vektörünün azimutu arasındaki fark
 *    (çizilen şey gerçekten o açı mı) — üretim hattının uçtan uca sapması.
 *  - `alphaDev`: kaydın ivmeölçerinden okunan sensör ekseni α (medyan) ile
 *    `HEADING_DEVICE_AXIS_DEG` arasındaki fark = EL/MONTAJ sapması (pipeline değil).
 *  - `timing`: `.arrivals.csv` varsa gerçek Δt dağılımı + animasyon ilerlemesi.
 */
function measureRecording(file) {
  const text = fs.readFileSync(file, "utf8");
  const rows = parseRows(text);
  if (!rows.length) return null;
  const packets = readArrivals(file);
  const stamps = rowStamps(text, packets);
  const tracker = createHeadingTracker();
  let okRows = 0;
  const degs = [];
  const alphas = [];
  let lastFacing = null;
  let screenErr = 0;
  let screenSamples = 0;
  let verticalSamples = 0;
  // Zamanlama: yalnız damgası olan satırlar.
  const times = [];
  const azSteps = [];
  let prevAt = null;
  let animAz = null;
  let animStamp = null;
  let overshoot = 0;
  let stalled = 0;
  let repeatedStamps = 0;
  const alphasAnim = [];
  let index = -1;
  for (const row of rows) {
    index += 1;
    const sample = headingSampleFromRow(row);
    if (!sample) continue;
    const stamp = stamps ? stamps[index] : null;
    if (stamp !== null && stamp !== undefined) {
      if (prevAt !== null) {
        const dt = stamp - prevAt;
        if (dt === 0) repeatedStamps += 1;
        if (dt > 0) {
          times.push(dt);
          alphasAnim.push(probeAnimAlpha(dt));
        }
      }
      prevAt = stamp;
    }
    const { facing } = headingTrackerFeed(tracker, sample, { referenceM: 20 });
    if (facing) lastFacing = facing;
    if (facing?.ok === true && Number.isFinite(Number(facing.deg))) {
      okRows += 1;
      const shown = Number(facing.deg);
      degs.push(shown);
      const alpha = wrap(deg(Math.atan2(sample.acc[1], sample.acc[0])));
      alphas.push(alpha);
      const direction = probeSceneDirection(sample.acc, shown);
      if (direction) {
        const az = wrap(deg(Math.atan2(direction[2], direction[0])));
        // DÜŞEY CİHAZ: sla `probeSceneDirection` azimutu uygulamamaz (yatay
        // bileşen yok → azimut tanımsız, ölçüm korunur). Orada `az` ham
        // yerçekimi vektöründen gelir ve 173° gibi ANLAMSIZ bir sayı üretir;
        // bu bir pipeline hatası DEĞİL, ölçümün sınırıdır → ayrı sayılır.
        const sinTilt = Math.hypot(direction[0], direction[2]);
        if (sinTilt > 1e-9) {
          const synthetic = angleDiff(az, shown);
          screenErr = Math.max(screenErr, synthetic);
          screenSamples += 1;
        } else {
          verticalSamples += 1;
        }
        // ANİMASYON: hedef açı her satırda gelir, ÇİZİLEN açı gerçek Δt ile
        // `probeMotionAlpha` kadar ilerler. Ölçülen: hedefi aşma (overshoot),
        // tekrarlanan damgada hiç ilerlememe ve kare başına en büyük adım.
        const dt = animStamp !== null && stamp !== null ? stamp - animStamp : null;
        const alphaAnim = dt === null ? 1 : probeAnimAlpha(dt);
        if (animAz === null) {
          animAz = az;
        } else {
          const step = ((az - animAz + 540) % 360) - 180;
          const next = ((step - step * alphaAnim + 540) % 360) - 180;
          if (Math.sign(step) !== 0 && Math.sign(next) !== 0 && Math.sign(step) !== Math.sign(next)) {
            overshoot += 1;
          }
          animAz = wrap(animAz + step * alphaAnim);
          azSteps.push(Math.abs(step) * alphaAnim);
        }
        if (dt === 0 && alphaAnim !== 0) stalled += 1;
        animStamp = stamp;
      }
    }
  }
  const alphaMedian = median(alphas);
  const rowSpread = (list) => (list.length ? Math.max(...list) - Math.min(...list) : null);
  const okShare = (list, total) => (total ? list.length / total : 0);
  return {
    file: path.basename(file),
    rows: rows.length,
    okRows,
    okShare: rows.length ? okRows / rows.length : 0,
    deg: lastFacing?.ok === true ? Number(lastFacing.deg) : null,
    degMedian: median(degs),
    alphaMedian,
    spread: alphas.length ? Math.max(...alphas) - Math.min(...alphas) : null,
    mountDev: alphaMedian === null ? null : Math.abs(alphaMedian - 90),
    // Kararlı kayıt: cihaz düz ve sabit tutulmuş (α yayılımı küçük) → montaj
    // sapması bu kayıtlarda anlamlı; dönen/yan tutulan kayıtlarda α dönüşü
    // ölçer, montajı değil.
    stable: (rowSpread(alphas) ?? 999) <= 5 && okShare(alphas, rows.length) >= 0.5,
    screenErr: screenSamples ? screenErr : null,
    screenSamples,
    verticalSamples,
    timing: packets ? {
      packets: packets.length,
      samples: times.length,
      dtMedian: median(times),
      dtMax: times.length ? Math.max(...times) : null,
      dtMin: times.length ? Math.min(...times) : null,
      repeatedStamps,
      maxAlpha: alphasAnim.length ? Math.max(...alphasAnim) : null,
      overshoot,
      stalled,
      maxStep: azSteps.length ? Math.max(...azSteps) : null,
    } : null,
  };
}

/** `probeMotionAlpha` — üretim kuralı (kopya DEĞİL, import edilmemiş olsa da
 * aynı sabitlerle; sonda zodunun kendisini de ölçer). */
function probeAnimAlpha(dtMs) {
  return probeMotionAlpha(dtMs === null ? null : dtMs, 0);
}

function listRecordings() {
  if (!fs.existsSync(RECORDINGS)) return [];
  return fs.readdirSync(RECORDINGS)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => path.join(RECORDINGS, name))
    .sort()
    .reverse();
}

const kinematic = kinematicTable();
const files = listRecordings().slice(0, limit);
const measured = files.map(measureRecording).filter(Boolean);

if (asJson) {
  console.log(JSON.stringify({ recordings: RECORDINGS, kinematic, measured }, null, 2));
} else {
  console.log(`kayıt klasörü: ${RECORDINGS}`);
  console.log("");
  console.log("A) KİNEMATİK KİMLİK (üretim tiltCompensatedHeadingModel)");
  console.log("psi\tacc=aşağı\tfark\tacc=yukarı\tfark");
  for (const row of kinematic) {
    console.log(`${row.psi}\t${row.degDown}\t${row.deltaDown?.toFixed(2)}\t${row.degUp}\t${row.deltaUp?.toFixed(2)}`);
  }
  console.log("");
  console.log(`B) GERÇEK KAYITLAR (${measured.length}/${files.length})`);
  console.log("dosya\trows\tkapı\tdeg\tsapma°\tmount°\tα_med\tα_yay	kararlı");
  for (const row of measured) {
    console.log(`${row.file}\t${row.rows}\t${row.okRows}\t${row.deg ?? "—"}\t${row.screenErr?.toFixed(2) ?? "—"}\t${row.mountDev?.toFixed(2) ?? "—"}\t${row.alphaMedian?.toFixed(1) ?? "—"}\t${row.spread?.toFixed(1) ?? "—"}	${row.stable ? "evet" : "hayır"}`);
  }
  console.log("");
  console.log("ZAMANLAMA (gerçek .arrivals.csv)");
  console.log("dosya\tΔt_med\tΔt_max\ttekrar\tα_max\taşma\tdonma\tadım_max");
  for (const row of measured) {
    const t = row.timing;
    if (!t) continue;
    console.log(`${row.file}\t${t.dtMedian ?? "—"}\t${t.dtMax ?? "—"}\t${t.repeatedStamps}\t${t.maxAlpha?.toFixed(2) ?? "—"}\t${t.overshoot}\t${t.stalled}\t${t.maxStep?.toFixed(2) ?? "—"}`);
  }
  const passing = measured.filter((r) => r.okRows > 0);
  const errs = measured.map((r) => r.screenErr).filter((v) => v !== null);
  console.log("");
  const vertical = measured.reduce((a, r) => a + (r.verticalSamples || 0), 0);
  console.log(`UÇTAN UCA SAPMA (gösterim açısı ↔ çizilen sahne yönü): en büyük ${errs.length ? Math.max(...errs).toFixed(2) : "—"}° · kayıt ${errs.length} · azimutu tanımsız düşey örnek ${vertical} (ölçüm dışı)`);
  const mounts = measured.filter((r) => r.stable).map((r) => r.mountDev).filter((v) => v !== null);
  console.log(`MONTAJ/EL SAPMASI (KARARLI kayıtlar, α − 90°): medyan ${mounts.length ? median(mounts).toFixed(2) : "—"}° · en büyük ${mounts.length ? Math.max(...mounts).toFixed(2) : "—"}° · kayıt ${mounts.length}`);
  const timingRows = measured.filter((r) => r.timing);
  console.log(`ZAMANLAMA: ${timingRows.length} kayıtta damga var · hedefi aşma ${timingRows.reduce((a, r) => a + r.timing.overshoot, 0)} · tekrarlı damgada ilerleme ${timingRows.reduce((a, r) => a + r.timing.stalled, 0)}`);
  console.log(`kapı geçen kayıt: ${passing.length}/${measured.length}`);
}
