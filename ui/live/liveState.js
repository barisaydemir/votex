/**
 * liveState.js — CANLI 3D panelinin DTA'ya yayınlanan durum özeti.
 *
 * Amaç: DTA "akış var mı, kayıt açık mı, sahne hangi modda, hangi geçişler
 * beyan edildi, boşluk işareti var mı" sorularını LLM tahminiyle değil
 * panelin GERÇEK durumundan yanıtlasın. Bu modül SAF'tır (DOM/Three.js okumaz);
 * panel yalnız değerleri toplar, biçim burada kurulur.
 *
 * Şema `votex_live_state`; `votex_live3d` ölçüm bağlamından AYRIDIR:
 * ölçüm özeti (çerçeve/tespitler) `liveDtaBrief.js`te kalır, buradaki özet
 * panelin çalışma durumunu taşır.
 */

export const LIVE_STATE_SCHEMA = "votex_live_state";
export const LIVE_STATE_VERSION = 1;

const text = (value, limit = 200) => {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > limit ? `${s.slice(0, limit - 1)}…` : s;
};

const number = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round = (value, digits = 2) => {
  const n = number(value);
  if (n === null) return null;
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
};

const roles = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  for (const [key, role] of Object.entries(value)) {
    const name = text(key, 24);
    const mapped = text(role, 32);
    if (name && mapped) out[name] = mapped;
  }
  return out;
};

/**
 * @param {object} [input]
 * @param {number} [input.revision] panel tur sayacı (istemci tarafı)
 * @param {string} [input.generatedAt] ISO zamanı (panel verir)
 * @param {object} [input.link] {text,stream,signal,mode}
 * @param {object} [input.scene] {mode,angle,autoRefit,pointCount,cells,gridRes,source,hasContent,frame}
 * @param {object} [input.channels] {roles}
 * @param {object} [input.acquisition] {record,frame,replay,replaySpeed}
 * @param {object} [input.analysis] {ran,rows,detections,keptCount,auto,intervalMs,text,rangeNote,guidanceNote,noiseNote}
 * @param {Array} [input.passes]
 * @param {object} [input.voids] {count,summary,evidence}
 * @param {object} [input.labels] {summary,note}
 * @param {object} [input.identity] {status,summary}
 * @param {object|null} [input.pose]
 * @returns {object}
 */
export function buildLiveState({
  revision = 0,
  generatedAt = new Date().toISOString(),
  link = null,
  scene = null,
  channels = null,
  acquisition = null,
  analysis = null,
  passes = [],
  voids = null,
  labels = null,
  identity = null,
  pose = null,
} = {}) {
  const frame = scene?.frame || null;
  return {
    schema: LIVE_STATE_SCHEMA,
    schemaVersion: LIVE_STATE_VERSION,
    revision: Math.max(0, Math.trunc(number(revision) ?? 0)),
    generatedAt: text(generatedAt, 40),
    link: {
      text: text(link?.text, 160),
      stream: text(link?.stream, 160),
      signal: text(link?.signal, 160),
      mode: text(link?.mode, 160),
    },
    scene: {
      mode: text(scene?.mode, 24),
      angle: text(scene?.angle, 24),
      autoRefit: scene?.autoRefit === true,
      pointCount: number(scene?.pointCount) ?? 0,
      cells: number(scene?.cells) ?? 0,
      gridRes: number(scene?.gridRes) ?? null,
      source: text(scene?.source, 24),
      hasContent: scene?.hasContent === true,
      frame: frame
        ? {
            widthM: round(frame.widthM, 2),
            lengthM: round(frame.lengthM, 2),
            measured: frame.measured === true || frame.source === "measured",
          }
        : null,
    },
    channels: {
      roles: roles(channels?.roles),
    },
    acquisition: {
      record: text(acquisition?.record, 160),
      frame: text(acquisition?.frame, 160),
      replay: text(acquisition?.replay, 160),
      replaySpeed: number(acquisition?.replaySpeed) ?? null,
      // TEK MODÜL KÜNYESİ (`recording/sessionPlayback`): DTA ve relay aynı
      // alanları okur. Ölçülemeyen değer null kalır ("—" diye yazılmaz).
      name: text(acquisition?.name, 200),
      recordFps: number(acquisition?.recordFps) ?? null,
      playbackFps: number(acquisition?.playbackFps) ?? null,
      frameIndex: number(acquisition?.frameIndex) ?? 0,
      frameCount: number(acquisition?.frameCount) ?? 0,
      resolution: text(acquisition?.resolution, 160),
    },
    analysis: {
      ran: analysis?.ran === true,
      rows: number(analysis?.rows) ?? 0,
      detections: number(analysis?.detections) ?? 0,
      keptCount: number(analysis?.keptCount) ?? 0,
      auto: analysis?.auto === true,
      intervalMs: number(analysis?.intervalMs) ?? null,
      text: text(analysis?.text, 200),
      rangeNote: text(analysis?.rangeNote, 160),
      guidanceNote: text(analysis?.guidanceNote, 160),
      noiseNote: text(analysis?.noiseNote, 160),
    },
    passes: (Array.isArray(passes) ? passes : []).slice(-8).map((pass) => ({
      direction: text(pass?.direction, 8),
      level: number(pass?.level),
      fromCount: number(pass?.fromCount ?? pass?.from),
      toCount: number(pass?.toCount ?? pass?.to),
    })),
    voids: {
      count: number(voids?.count) ?? 0,
      summary: text(voids?.summary, 160),
      evidence: text(voids?.evidence, 300),
    },
    labels: {
      summary: text(labels?.summary, 160),
      note: text(labels?.note, 160),
    },
    identity: {
      status: text(identity?.status, 160),
      summary: text(identity?.summary, 200),
    },
    pose: pose
      ? {
          xM: round(pose.xM, 2),
          yM: round(pose.yM, 2),
          headingDeg: round(pose.headingDeg, 1),
          headingOk: pose.headingOk === true,
          frame: text(pose.frame, 12),
          note: text(pose.note, 120),
        }
      : null,
    disclaimer:
      "CANLI 3D panel durumu: kayıt/oynatma bir MODdur; oynatılan kayıt canlı ölçüm sayılmaz. "
      + "Boşluk işaretleri operatör işaretidir, tespit değildir. Sınıf/kanal etiketi ölçüm yerine geçmez.",
  };
}
