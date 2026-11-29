/**
 * stageClock.js — 3B sahnenin SOL ÜST köşesindeki ÇEKİM saati.
 *
 * Üst satır kaydın ÇEKİM zamanıdır ve oynatma konumuyla AKAR; alt satır çekim
 * tarihi + aralığıdır. Bilgisayarın şu anki saati gösterilmez.
 *
 * SINIR: kayıt satırları zaman damgası taşımıyor; eşleme çekim aralığına
 * ([startedAt, stoppedAt]) ORANTILI ölçektir, satır bazında ölçüm değildir.
 * Süre bilinmiyorsa saat ilerlemez (uydurma akış yok).
 *
 * EKSEN: ilerleme `progress`tir; oranı sahne üretir (mesafe ya da — ölçülen x/y
 * yokken — satır sırası) ve kaynağı `progressSource` ile buraya taşınır.
 */

import { $ } from "../app/state.js";
import { stageClockModel } from "../recording/recordingClock.js";

let _fileName = "";
let _startMs = null;
let _stopMs = null;
let _endSource = null;
let _progressSource = null;
let _progress = 0;

function paint() {
  const model = stageClockModel({
    startMs: _startMs,
    stopMs: _stopMs,
    progress: _progress,
    recordingName: _fileName,
    endSource: _endSource,
    progressSource: _progressSource,
  });
  const time = $("stage-clock-time");
  const note = $("stage-clock-note");
  const host = $("stage-clock");
  // Kare başına yalnız DEĞİŞEN metin yazılır (oynatmada 30 fps çağrılır).
  if (time && time.textContent !== model.time) time.textContent = model.time;
  if (note && note.textContent !== model.note) note.textContent = model.note;
  if (host && host.title !== model.title) host.title = model.title;
}

/**
 * Yüklü kaydı saate bildir. `startMs`/`stopMs` çekim aralığıdır (epoch ms).
 * Kayıt yoksa `resetStageClock()` kullanılır.
 */
export function setStageClockRecording({
  fileName = "",
  startMs = null,
  stopMs = null,
  endSource = null,
  progressSource = null,
} = {}) {
  _fileName = String(fileName || "");
  const start = Number(startMs);
  const stop = Number(stopMs);
  _startMs = Number.isFinite(start) && start > 0 ? start : null;
  _stopMs = Number.isFinite(stop) && stop > 0 ? stop : null;
  _endSource = typeof endSource === "string" ? endSource : null;
  _progressSource = typeof progressSource === "string" ? progressSource : null;
  _progress = 0;
  paint();
}

/** Oynatma konumu (0..1) — çekim saati bu orana göre akar. */
export function setStageClockProgress(progress) {
  const p = Number(progress);
  _progress = Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
  paint();
}

/** Kayıt yok: saat `--:--:--` / `kayıt yok` gösterir. */
export function resetStageClock() {
  _fileName = "";
  _startMs = null;
  _stopMs = null;
  _endSource = null;
  _progressSource = null;
  _progress = 0;
  paint();
}

/** Panelin/testin okuyabildiği son durum. */
export function stageClockRecording() {
  return {
    fileName: _fileName,
    startMs: _startMs,
    stopMs: _stopMs,
    endSource: _endSource,
    progressSource: _progressSource,
    progress: _progress,
  };
}
