/**
 * sessionRecord.js — OTURUM KAYDI durum metinleri (saf + testli).
 *
 * Kaydın kendisi Rust tarafındadır (`src-tauri/src/session_record.rs`): gelen
 * ham baytlar geldiği ANDA dosyaya yazılır, yanına `.meta.json` düşer. Bu modül
 * yalnız durumu operatörün okuduğu tek satıra çevirir — panel kendi boyut/süre
 * biçimini yazmaz.
 *
 * Sözcükler ÖLÇÜLEN durumu anlatır: kayıt yoksa "kayıt yok", yazma hatası varsa
 * "⚠", durdurulduysa bayt sayısıyla "kayıt durdu". Uydurma "tamamlandı" iddiası
 * yok — hata varsa dosya yarıda kalmış olabilir ve bu yazılır.
 */

import { base64ToBytes, hexDumpLines } from './rawDump.js';

/** Yolun dosya adı (yol yoksa boş). */
export function recordFileName(path) {
  const text = String(path ?? '').trim();
  if (!text) return '';
  const parts = text.split(/[\\/]/);
  return parts[parts.length - 1] || '';
}

/** Bayt sayısını okunur biçime çevirir (B · KB · MB · GB). */
export function formatRecordBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = n / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unit]}`;
}

/** Süre: `mm:ss`, bir saatten uzunsa `hh:mm:ss`. */
export function formatRecordDuration(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (v) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/**
 * Tek satır durum metni.
 *
 * @param {{active?:boolean, path?:string|null, bytes?:number, startedMs?:number,
 *          stoppedMs?:number, lastError?:string|null}} status
 * @param {number} [nowMs] — aktif kayıtta süre bu ana göre hesaplanır
 */
export function recordStatusText(status, nowMs = Date.now()) {
  const s = status || {};
  const file = recordFileName(s.path);
  const error = String(s.lastError ?? '').trim();
  if (!file && !s.active) return error ? `kayıt yok · ⚠ ${error}` : 'kayıt yok';
  const bytes = formatRecordBytes(s.bytes);
  if (s.active) {
    const started = Number(s.startedMs) || 0;
    const duration = formatRecordDuration(started > 0 ? nowMs - started : 0);
    const errorBit = error ? ` · ⚠ ${error}` : '';
    // PERİYOTLU KAYIT: ikinci ve sonraki bölütler sırayı yazar (tek bölütte
    // satır DEĞİŞMEZ — "bölüt 1" gürültüsü yok).
    const segment = Math.round(Number(s.segmentIndex) || 0);
    const segmentBit = segment > 1 ? `bölüt ${segment} · ` : '';
    return `● kayıt · ${segmentBit}${file} · ${bytes} · ${duration}${errorBit}`;
  }
  const stopped = Number(s.stoppedMs) || 0;
  const started = Number(s.startedMs) || 0;
  const duration = stopped > started ? ` · ${formatRecordDuration(stopped - started)}` : '';
  if (error) return `⚠ kayıt yarıda · ${file} · ${bytes}${duration} · ${error}`;
  if (!Number(s.bytes)) return `kayıt durdu · ${file} · 0 bayt (veri gelmedi)`;
  return `kayıt durdu · ${file} · ${bytes}${duration}`;
}

/** Dosyanın tam yolu (panel ipucu/başlık olarak kullanır; yoksa boş). */
export function recordPathText(status) {
  const path = String(status?.path ?? '').trim();
  if (!path) return '';
  const meta = String(status?.metaPath ?? '').trim();
  return meta ? `${path}  (+ ${recordFileName(meta)})` : path;
}

/**
 * Zaman damgası (ms) → `gg.aa.yyyy ss:dd` (yerel saat).
 *
 * Geçersiz/sıfır değerde BOŞ dize döner — panel "1970" gibi uydurma tarih
 * basmaz.
 */
export function formatRecordStamp(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  const date = new Date(n);
  if (Number.isNaN(date.getTime())) return '';
  const two = (v) => String(v).padStart(2, '0');
  return `${two(date.getDate())}.${two(date.getMonth() + 1)}.${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/**
 * CANLI 3D ekranındaki tek satır: kayıt klasörünün yolu + son kayıt dosyası.
 *
 * Klasör yolu Rust'tan gelir (`sessionRecordingLibrary`); burada yalnız
 * biçimlenir. Klasör yoksa "henüz oluşmadı", kayıt yoksa "son kayıt: yok"
 * yazılır — uydurma dosya adı/tarih basılmaz. `bridge:false` tarayıcı
 * derlemesidir (klasör okunamaz, masaüstü uygulaması söylenir).
 *
 * @param {{dir?:string, exists?:boolean, count?:number, latest?:Object|null,
 *   error?:string, bridge?:boolean}|null} library
 */
export function recordLibraryText(library) {
  const lib = library || {};
  if (lib.bridge === false) return 'Kayıt klasörü yalnız masaüstü uygulamasında gösterilir';
  const error = String(lib.error ?? '').trim();
  if (error) return `Kayıt klasörü okunamadı: ${error}`;
  const dir = String(lib.dir ?? '').trim();
  if (!dir) return 'Kayıt klasörü: bilinmiyor';
  if (lib.exists === false) {
    return `Kayıt klasörü: ${dir} · henüz oluşmadı (ilk kayıt buraya yazılır)`;
  }
  const latest = lib.latest && typeof lib.latest === 'object' ? lib.latest : null;
  const file = latest ? recordFileName(latest.path) || String(latest.fileName ?? '').trim() : '';
  if (!file) return `Kayıt klasörü: ${dir} · son kayıt: yok`;
  const parts = [`Kayıt klasörü: ${dir}`];
  const count = Number(lib.count);
  if (Number.isFinite(count) && count > 1) parts.push(`${count} kayıt`);
  parts.push(`son kayıt: ${file}`, formatRecordBytes(latest.bytes));
  const stamp = formatRecordStamp(latest.modifiedMs);
  if (stamp) parts.push(stamp);
  if (latest.complete === false) parts.push('⚠ yarım (kayıt kapanmadı)');
  return parts.join(' · ');
}

/**
 * "📂 Klasörü aç" düğmesinin durumu — açılacak klasör YOKSA pasif.
 *
 * Klasör yolu Rust'tan gelir (`recordLibraryText` ile aynı kayıt). Tarayıcı
 * derlemesinde (`bridge:false`) ve klasör henüz oluşmadığında düğme pasiftir:
 * basmak boş bir klasör açmaya/uydurmaya çalışmaz, sebebi ipucunda yazar.
 *
 * @param {{dir?:string, exists?:boolean, error?:string, bridge?:boolean}|null} library
 * @returns {{disabled:boolean, title:string}}
 */
export function recordFolderButton(library) {
  const lib = library || {};
  if (lib.bridge === false) {
    return { disabled: true, title: 'Kayıt klasörü yalnız masaüstü uygulamasında açılır' };
  }
  const dir = String(lib.dir ?? '').trim();
  if (!dir) {
    return { disabled: true, title: 'Kayıt klasörü bilinmiyor — açılacak klasör yok' };
  }
  if (lib.exists === false) {
    return { disabled: true, title: `Kayıt klasörü henüz yok: ${dir} · ilk kayıt oluşturur` };
  }
  return { disabled: false, title: `Kayıt klasörünü dosya gezgininde aç: ${dir}` };
}

/**
 * Açma denemesinin satırı — başarıda yolu, hatada Rust'ın sebebini yazar
 * (uydurma "açıldı" yok).
 *
 * @param {{ok?:boolean, path?:string, error?:string}} [result]
 */
export function recordFolderOpenText(result) {
  const r = result || {};
  if (r.ok) {
    const path = String(r.path ?? '').trim();
    return path ? `Klasör açıldı: ${path}` : 'Klasör açıldı';
  }
  const error = String(r.error ?? '').trim();
  return error ? `Klasör açılamadı: ${error}` : 'Klasör açılamadı';
}

/**
 * Tek kayıt satırının okunur metni: zaman · dosya · boyut (+ yarım işareti).
 *
 * Aynı biçimleyiciler kullanılır (`formatRecordStamp` · `formatRecordBytes`);
 * ölçülmemiş zaman/dosya adı UYDURULMAZ — boş alan atlanır.
 *
 * @param {{path?:string, fileName?:string, bytes?:number, modifiedMs?:number,
 *          complete?:boolean|null}|null} entry
 * @param {string} [segmentLabel] — `bölüt 2/3` (yalnız çok bölütlü oturumda; `recordRecentEntries` üretir)
 */
export function recordRecentLabel(entry, segmentLabel = '') {
  const e = entry || {};
  const name = recordFileName(e.path) || String(e.fileName ?? '').trim();
  if (!name) return '';
  const parts = [];
  const stamp = formatRecordStamp(e.modifiedMs);
  if (stamp) parts.push(stamp);
  const segment = String(segmentLabel ?? '').trim();
  if (segment) parts.push(segment);
  parts.push(name, formatRecordBytes(e.bytes));
  if (e.complete === false) parts.push('⚠ yarım');
  return parts.join(' · ');
}

/**
 * Bir oturumun bölüt sayısı — TEK kural (liste hem etiketi hem sırayı buradan okur).
 *
 * Kimliği bilinmeyen (künyesiz/eski) kayıtlar sayılmaz: bölüt etiketi ancak
 * AYNI oturumun birden çok dosyası görünüyorsa yazılır.
 *
 * @param {Array<{sessionId?:string}>} rows
 * @returns {Map<string, number>}
 */
export function recordSegmentCounts(rows) {
  const counts = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.sessionId ?? '').trim();
    if (!id) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

/**
 * Satırın bölüt etiketi: `bölüt 2/3` — tek bölütlü/ künyesiz kayıtta BOŞ.
 *
 * @param {{sessionId?:string, segmentIndex?:number}} row
 * @param {Map<string, number>} counts `recordSegmentCounts` çıktısı
 */
export function recordSegmentLabel(row, counts) {
  const id = String(row?.sessionId ?? '').trim();
  const index = Math.round(Number(row?.segmentIndex) || 0);
  const total = id ? Number(counts?.get?.(id)) || 0 : 0;
  if (!id || index < 1 || total < 2) return '';
  return `bölüt ${index}/${total}`;
}

/**
 * "Son kayıtlar" listesinin satırları — SIRA DEĞİŞTİRİLMEZ.
 *
 * Sıralama TEK yerde (`session_record::scan_library` → `recent`, yeniden
 * eskiye) ve liste KESİLMEZ: klasördeki tüm kayıtlar gelir. Burada ikinci bir
 * sıralama/kesme kuralı yazılmaz; yalnız yolu ya da adı okunamayan girdi
 * atlanır (uydurma satır basmaz). Tarayıcı derlemesinde köprü yoktur → boş liste.
 *
 * @param {{recent?:Array, bridge?:boolean, error?:string, exists?:boolean}|null} library
 * @returns {Array<{path:string, label:string, fileName:string, stamp:string,
 *   name:string, bytes:number, complete:boolean|null, sessionId:string,
 *   segmentIndex:number, segmentLabel:string}>}
 *   `name`: operatörün kayıt adı — Rust `session_record::scan_library`
 *   kaydın yanındaki analiz notundan okur (`RecordingAnalysisNote.name`),
 *   ayrı bir depo YOK; ad yoksa boş dize (çağıran dosya adını basar).
 *   `segmentLabel`: `bölüt 2/3` — yalnız aynı oturumun birden çok bölütü
 *   listedeyse (tek bölütte ve künyesiz kayıtta gürültü yok).
 */
export function recordRecentEntries(library) {
  const lib = library || {};
  if (lib.bridge === false) return [];
  const list = Array.isArray(lib.recent) ? lib.recent : [];
  const counts = recordSegmentCounts(list);
  const rows = [];
  for (const entry of list) {
    const path = String(entry?.path ?? '').trim();
    const segmentLabel = recordSegmentLabel(entry, counts);
    const label = recordRecentLabel(entry, segmentLabel);
    if (!path || !label) continue;
    rows.push({
      path,
      label,
      fileName: recordFileName(path) || String(entry?.fileName ?? '').trim(),
      // Tarih: dosya damgası (Rust `modifiedMs`) — kayıt anının kendi izi.
      stamp: formatRecordStamp(entry?.modifiedMs),
      // Ham damga: oturum başlığı zaman ARALIĞINI bundan kurar.
      modifiedMs: Number(entry?.modifiedMs) || 0,
      name: String(entry?.name ?? '').trim(),
      bytes: Number(entry?.bytes) || 0,
      complete: entry?.complete ?? null,
      // BÖLÜT: oturum kimliği + sıra künyeden gelir (Rust `scan_library`).
      sessionId: String(entry?.sessionId ?? '').trim(),
      segmentIndex: Math.round(Number(entry?.segmentIndex) || 0),
      segmentLabel,
    });
  }
  return rows;
}

/**
 * "Önceki kaydı oynat" HEDEFİ — boş kayıt seçilmez.
 *
 * Ölçüldü (29 Ekim 2026): "↺ Son kaydı yükle" bu oturumun kayıt yolunu okuyordu;
 * en yeni dosya 0 bayt (kayıt başlatılıp veri gelmeden durdurulmuş) olduğunda
 * sahne boş kalıyor ve operatör "önceki kayıt oynatılmıyor" görüyordu.
 *
 * Kural TEK yerde: (a) bu oturumun kaydı dolu ise o, (b) değilse listede
 * EN YENİ dolu kayıt. Hiçbiri yoksa yol boş + sebep — uydurma dosya yok.
 *
 * @param {{currentPath?:string, rows?:Array<{path:string,label:string,bytes:number}>}} [input]
 * @returns {{path:string, source:'current'|'recent'|'none', skipped:Array<object>, reason:string}}
 */
export function recordReplayTarget({ currentPath = "", rows = [] } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const usable = (row) => Number(row?.bytes) > 0;
  const path = String(currentPath || "").trim();
  const currentRow = path ? list.find((row) => row.path === path) || null : null;
  // Listede bulunmayan (taze taranmamış) yolun boyutu bilinmiyor → engellenemez.
  if (path && (!currentRow || usable(currentRow))) {
    return { path, source: "current", skipped: [], reason: "" };
  }
  const skipped = [];
  for (const row of list) {
    if (usable(row)) {
      return {
        path: String(row.path || "").trim(),
        source: "recent",
        skipped,
        reason: skipped.length
          ? `en yeni kayıt boş (0 bayt) — bir önceki yüklendi: ${row.label || row.path}`
          : "",
      };
    }
    skipped.push({ path: String(row.path || "").trim(), label: row.label || "" });
  }
  return {
    path: "",
    source: "none",
    skipped,
    reason: list.length
      ? `son ${list.length} kaydın hepsi boş (0 bayt) — yüklenecek ölçüm yok`
      : "yüklenecek kayıt yok — önce ⏺ Kaydı başlat ile kayıt oluşturun",
  };
}

/**
 * Liste boşken satırın yazdığı sebep (liste doluyken BOŞ metin).
 *
 * "Kayıt yok" demek için kaydın gerçekten olmadığı bilinmeli: köprü yok,
 * okuma hatası, klasör yok ya da tarama boş — hepsi ayrı cümle.
 *
 * @param {{recent?:Array, bridge?:boolean, error?:string, exists?:boolean}|null} library
 */
export function recordRecentNote(library) {
  const lib = library || {};
  if (lib.bridge === false) return 'Son kayıtlar yalnız masaüstü uygulamasında listelenir';
  const error = String(lib.error ?? '').trim();
  if (error) return `Son kayıtlar okunamadı: ${error}`;
  if (recordRecentEntries(lib).length) return '';
  if (lib.exists === false) return 'Klasörde henüz kayıt yok — ilk kayıt oluşturur';
  return 'Klasörde kayıt yok — ⏺ Kaydı başlat ile ilk kaydı oluşturun';
}

/** Arşiv kaydı ile birlikte açılan önizlemenin bayt üst sınırı. */
export const RECORD_PREVIEW_BYTES = 4096;

/**
 * Arşiv satırındaki kayıt işareti — kayıt yoksa BOŞ metin (uydurma işaret yok).
 *
 * @param {{rel?:string, bytes?:number}} [info] arşive iliştirilmiş kaydın künyesi
 */
export function recordingBadgeText(info = {}) {
  const rel = String(info?.rel ?? '').trim();
  const bytes = Number(info?.bytes);
  if (!rel && !(bytes > 0)) return '';
  return `⏺ ${formatRecordBytes(bytes)}`;
}

/**
 * Kaydın künye satırları (etiket + değer) — panel bunları basar, alan adı
 * uydurmaz. Ölçülmeyen alan "bilinmiyor" der.
 *
 * @param {{rel?:string, sourceName?:string, bytes?:number, sha256?:string,
 *          transport?:string|null, port?:string|null, baud?:number|null,
 *          startedAt?:string|null, stoppedAt?:string|null,
 *          complete?:boolean|null, chunks?:number|null}} [info]
 */
export function recordingPanelLines(info = {}) {
  const s = info || {};
  const file = String(s.sourceName ?? '').trim() || recordFileName(s.rel) || 'bilinmiyor';
  const transportBits = [
    String(s.transport ?? '').trim(),
    String(s.port ?? '').trim(),
    Number(s.baud) > 0 ? `${Number(s.baud)} baud` : '',
  ].filter(Boolean);
  const complete = s.complete;
  return [
    { label: 'Dosya', value: file },
    { label: 'Taşıma', value: transportBits.join(' · ') || 'bilinmiyor' },
    {
      label: 'Boyut',
      value: `${formatRecordBytes(s.bytes)}${Number(s.bytes) > 0 ? ` · ${Number(s.bytes)} bayt` : ''}`,
    },
    { label: 'Başlangıç', value: String(s.startedAt ?? '').trim() || 'bilinmiyor' },
    { label: 'Bitiş', value: String(s.stoppedAt ?? '').trim() || 'bilinmiyor' },
    {
      label: 'Durum',
      value: complete === true ? 'tam (complete)' : complete === false ? 'yarıda (kayıt kapanmamış)' : 'bilinmiyor',
    },
    { label: 'SHA-256', value: String(s.sha256 ?? '').trim() || 'kayıtsız' },
  ];
}

/**
 * İliştirilmiş kaydın hex önizlemesi (panel `<pre>`e basar).
 *
 * Kırpıldıysa bunu AÇIKÇA söyler — sessiz kırpma "kayıt bu kadar" yanılgısı
 * üretirdi.
 *
 * @param {{base64?:string, previewBytes?:number, totalBytes?:number, truncated?:boolean}} [preview]
 */
export function recordingPreviewText(preview = {}) {
  const p = preview || {};
  const bytes = base64ToBytes(p.base64);
  const lines = hexDumpLines(bytes);
  if (!bytes.length) return 'kayıt boş (0 bayt)';
  const body = lines.join('\n');
  if (!p.truncated) return body;
  const shown = Number(p.previewBytes) || bytes.length;
  return `… ilk ${shown} bayt gösteriliyor (toplam ${formatRecordBytes(p.totalBytes)}) — dosya arşivde eksiksiz\n${body}`;
}

/**
 * Rust durumunu yerel durumla BİRLEŞTİRİR — tek kural (`deviceLink` buradan okur).
 *
 * Neden: bağlantı kesilince Rust açık kaydı kapatır ve `link_record_status`
 * varsayılanı (yol yok) döner. Yolu yalnız Rust'tan okusaydık, duran kaydın
 * dosyası panelde BİLİNMEZ olur, "Bitir ve Kaydet" sonrası otomatik iliştirme
 * sessizce imkânsızlaşırdı. Yerelde bilinen yol korunur ve kayıt "durdu"
 * sayılır; tamamlandı iddiası eklenmez (yazma hatası varsa `lastError` kalır).
 *
 * @param {object|null} previous yerel durum
 * @param {object|null} incoming Rust yanıtı
 */
export function mergeRecordStatus(previous, incoming) {
  const prev = previous && typeof previous === 'object' ? previous : null;
  const next = incoming && typeof incoming === 'object' ? incoming : {};
  if (next.active) return next;
  if (String(next.path ?? '').trim()) return next;
  const prevPath = String(prev?.path ?? '').trim();
  if (!prevPath) return !prev && Object.keys(next).length ? next : null;
  return {
    ...prev,
    ...next,
    active: false,
    path: prev.path,
    metaPath: next.metaPath ?? prev.metaPath ?? null,
    transport: next.transport ?? prev.transport ?? null,
    port: next.port ?? prev.port ?? null,
    baud: Number(next.baud) > 0 ? Number(next.baud) : Number(prev.baud) || null,
    chunks: Math.max(Number(next.chunks) || 0, Number(prev.chunks) || 0),
    bytes: Math.max(Number(next.bytes) || 0, Number(prev.bytes) || 0),
    startedMs: Number(next.startedMs) || Number(prev.startedMs) || 0,
    stoppedMs: Number(next.stoppedMs) || Number(prev.stoppedMs) || Date.now(),
    lastError: next.lastError ?? prev.lastError ?? null,
  };
}

/**
 * Tarama bittiğinde oturum kaydını O TURUN vaka kaydına iliştirme kararı.
 *
 * Karar TEK yerde: panel (RAW kutusu) ve otomatik yol aynı sonucu okur, ikinci
 * bir "iliştirilsin mi" kuralı yazılmaz. Yalnız bu oturumda başlatılmış
 * (yolu bilinen), DURMUŞ ve BAYT taşıyan kayıt iliştirilir; açık (yarım) kayıt
 * Rust tarafından da reddedilir, boş kayıt uydurma dosya üretmez.
 *
 * @param {{record?:object|null, caseId?:string, attached?:{caseId?:string, path?:string}}} [opts]
 *   `attached`: daha önce iliştirilen kaydın vakası + yolu — YALNIZ aynı vaka
 *   için tekrar kopyalamayı önler (kayıt başka bir vakaya iliştirilebilir).
 * @returns {{attach:boolean, reason:'ready'|'no-case'|'no-record'|'active'|'empty'|'already-attached'}}
 */
export function recordAttachDecision({ record, caseId, attached } = {}) {
  const id = String(caseId ?? '').trim();
  const path = String(record?.path ?? '').trim();
  if (!id) return { attach: false, reason: 'no-case' };
  if (!path) return { attach: false, reason: 'no-record' };
  const attachedPath = String(attached?.path ?? '').trim();
  const attachedCase = String(attached?.caseId ?? '').trim();
  if (attachedPath && attachedPath === path && attachedCase === id) {
    return { attach: false, reason: 'already-attached' };
  }
  if (record?.active) return { attach: false, reason: 'active' };
  if (!(Number(record?.bytes) > 0)) return { attach: false, reason: 'empty' };
  return { attach: true, reason: 'ready' };
}

/**
 * İliştirme kararının operatöre yazdığı tek satır (atlama sebebi dahil —
 * sessiz atlama "iliştirildi" sanılır).
 */
export function recordAttachText({ reason, caseId, bytes } = {}) {
  const id = String(caseId ?? '').trim() || '?';
  switch (reason) {
    case 'ready':
      return `Oturum kaydı vaka ${id} arşivine iliştirildi · ${formatRecordBytes(bytes)}`;
    case 'already-attached':
      return `Oturum kaydı zaten vaka ${id} arşivinde — yeniden kopyalanmadı`;
    case 'active':
      return 'Oturum kaydı hâlâ açık — kapatılmadan arşive iliştirilmez';
    case 'empty':
      return 'Oturum kaydı boş (0 bayt) — arşive iliştirilmedi';
    case 'no-case':
      return 'Oturum kaydı iliştirilmedi — bu tur için vaka kaydı oluşmadı';
    default:
      return '';
  }
}

/** RAW kutusundaki "bu kayıt şu vakada" satırı (iliştirilmediyse boş). */
export function recordAttachedNote({ caseId, bytes } = {}) {
  const id = String(caseId ?? '').trim();
  if (!id) return '';
  const size = Number(bytes) > 0 ? ` · ${formatRecordBytes(bytes)}` : '';
  return `✔ vaka ${id} arşivinde${size}`;
}

/** Kayıt sürerken panelin gösterdiği uyarı (yoksa boş metin). */
export function recordNoteText(status) {
  const s = status || {};
  if (s.lastError) return `Yazma hatası: ${s.lastError} — kayıt eksik olabilir`;
  if (s.active) return 'Kayıt açık: ham baytlar anında diske yazılıyor (halka tampon kırpmaz)';
  if (s.path && Number(s.bytes) > 0) return 'Kayıt tamamlandı — .bin ham baytlar, .meta.json künye';
  return '';
}
