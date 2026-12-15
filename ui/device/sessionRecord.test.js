import { describe, expect, it } from 'vitest';
import {
  formatRecordBytes,
  formatRecordDuration,
  recordFolderButton,
  recordFolderOpenText,
  formatRecordStamp,
  mergeRecordStatus,
  recordAttachDecision,
  recordAttachText,
  recordAttachedNote,
  recordFileName,
  recordLibraryText,
  recordNoteText,
  recordPathText,
  recordRecentEntries,
  recordRecentLabel,
  recordRecentNote,
  recordSegmentCounts,
  recordSegmentLabel,
  recordReplayTarget,
  recordStatusText,
  recordingBadgeText,
  recordingPanelLines,
  recordingPreviewText,
} from './sessionRecord.js';

describe('biçimler', () => {
  it('dosya adını her iki ayırıcıdan çıkarır', () => {
    expect(recordFileName('C:\\Users\\x\\recordings\\cihaz-serial-1.bin')).toBe('cihaz-serial-1.bin');
    expect(recordFileName('/home/x/rec/a.bin')).toBe('a.bin');
    expect(recordFileName('')).toBe('');
    expect(recordFileName(null)).toBe('');
  });

  it('baytı okunur birime çevirir', () => {
    expect(formatRecordBytes(0)).toBe('0 B');
    expect(formatRecordBytes(512)).toBe('512 B');
    expect(formatRecordBytes(1024)).toBe('1 KB');
    expect(formatRecordBytes(1536)).toBe('1.5 KB');
    expect(formatRecordBytes(12 * 1024 * 1024)).toBe('12 MB');
    expect(formatRecordBytes(Number.NaN)).toBe('0 B');
  });

  it('süreyi mm:ss ve hh:mm:ss yazar', () => {
    expect(formatRecordDuration(0)).toBe('00:00');
    expect(formatRecordDuration(65_000)).toBe('01:05');
    expect(formatRecordDuration(3_725_000)).toBe('1:02:05');
    expect(formatRecordDuration(-5)).toBe('00:00');
  });
});

describe('durum metni', () => {
  const active = {
    active: true,
    path: 'C:\\r\\cihaz-serial-20261019-020304-123.bin',
    bytes: 1536,
    startedMs: 1_000_000,
  };

  it('kayıt yoksa açıkça söyler', () => {
    expect(recordStatusText(null)).toBe('kayıt yok');
    expect(recordStatusText({ active: false, bytes: 0 })).toBe('kayıt yok');
  });

  it('aktif kayıtta dosya · boyut · süre yazar', () => {
    const text = recordStatusText(active, 1_065_000);
    expect(text).toBe('● kayıt · cihaz-serial-20261019-020304-123.bin · 1.5 KB · 01:05');
  });

  it('durmuş kayıtta baytı ve süreyi yazar', () => {
    const text = recordStatusText({
      active: false,
      path: 'C:\\r\\a.bin',
      bytes: 2048,
      startedMs: 1_000,
      stoppedMs: 61_000,
    });
    expect(text).toBe('kayıt durdu · a.bin · 2 KB · 01:00');
  });

  it('hatalı kayıtta "yarıda" der ve hatayı gösterir', () => {
    const text = recordStatusText({
      active: false,
      path: 'C:\\r\\a.bin',
      bytes: 100,
      startedMs: 0,
      stoppedMs: 0,
      lastError: 'disk dolu',
    });
    expect(text).toContain('kayıt yarıda');
    expect(text).toContain('disk dolu');
    expect(text).not.toContain('tamamlandı');
  });

  it('veri gelmeyen kaydı sıfır bayt olarak söyler (uydurma boyut yok)', () => {
    expect(recordStatusText({ active: false, path: 'a.bin', bytes: 0 })).toContain('0 bayt');
  });
});

describe('arşive iliştirme (künye + önizleme)', () => {
  const attached = {
    rel: '1700000000-abcdef/session_record.bin',
    bytes: 4096,
    sha256: 'a'.repeat(64),
    sourceName: 'cihaz-serial-20261019-020304-123.bin',
    transport: 'serial',
    port: 'COM4',
    baud: 115200,
    startedAt: '2026-10-19T02:03:04Z',
    stoppedAt: '2026-10-19T02:05:04Z',
    complete: true,
  };

  it('kayıt yoksa satır işareti ÜRETMEZ', () => {
    expect(recordingBadgeText({})).toBe('');
    expect(recordingBadgeText(null)).toBe('');
    expect(recordingBadgeText({ bytes: 0 })).toBe('');
  });

  it('satır işareti ölçülen boyutu yazar', () => {
    expect(recordingBadgeText(attached)).toBe('⏺ 4 KB');
    expect(recordingBadgeText({ rel: 'x/session_record.bin', bytes: 3 })).toBe('⏺ 3 B');
  });

  it('künye satırları tek kaynaktan gelir; ölçülmeyen alan "bilinmiyor" der', () => {
    const rows = Object.fromEntries(recordingPanelLines(attached).map((r) => [r.label, r.value]));
    expect(rows.Dosya).toBe('cihaz-serial-20261019-020304-123.bin');
    expect(rows.Taşıma).toBe('serial · COM4 · 115200 baud');
    expect(rows.Boyut).toBe('4 KB · 4096 bayt');
    expect(rows.Başlangıç).toBe('2026-10-19T02:03:04Z');
    expect(rows.Bitiş).toBe('2026-10-19T02:05:04Z');
    expect(rows.Durum).toBe('tam (complete)');
    expect(rows['SHA-256']).toBe('a'.repeat(64));

    const bare = Object.fromEntries(recordingPanelLines({}).map((r) => [r.label, r.value]));
    expect(bare.Dosya).toBe('bilinmiyor');
    expect(bare.Taşıma).toBe('bilinmiyor');
    expect(bare.Durum).toBe('bilinmiyor');
    expect(bare['SHA-256']).toBe('kayıtsız');
  });

  it('yarıda kalmış kayıt durumu gizlemez', () => {
    const rows = Object.fromEntries(
      recordingPanelLines({ ...attached, complete: false }).map((r) => [r.label, r.value])
    );
    expect(rows.Durum).toContain('yarıda');
  });

  it('hex önizleme baytları gösterir ve kırpmayı söyler', () => {
    const full = recordingPreviewText({
      base64: btoa(String.fromCharCode(0x41, 0x00, 0xff)),
      previewBytes: 3,
      totalBytes: 3,
      truncated: false,
    });
    expect(full).toContain('41 00 ff');
    expect(full).toContain('|A..|');
    expect(full).not.toContain('gösteriliyor');

    const cut = recordingPreviewText({
      base64: btoa(String.fromCharCode(0x01, 0x02)),
      previewBytes: 2,
      totalBytes: 8 * 1024 * 1024,
      truncated: true,
    });
    expect(cut).toContain('ilk 2 bayt gösteriliyor');
    expect(cut).toContain('8 MB');
    expect(cut).toContain('eksiksiz');
  });

  it('boş kayıtta uydurma bayt yazmaz', () => {
    expect(recordingPreviewText({ base64: '', totalBytes: 0 })).toBe('kayıt boş (0 bayt)');
  });
});

describe('durum birleştirme (bağlantı kesilince yol korunur)', () => {
  const local = {
    active: true,
    path: 'C:\\r\\cihaz-serial-1.bin',
    metaPath: 'C:\\r\\cihaz-serial-1.meta.json',
    transport: 'serial',
    port: 'COM4',
    baud: 115200,
    bytes: 4096,
    chunks: 9,
    startedMs: 1_000,
    stoppedMs: null,
    lastError: null,
  };

  it('açık kayıt Rust\'tan geldiği gibi geçer', () => {
    const incoming = { ...local, bytes: 8192, chunks: 12 };
    expect(mergeRecordStatus(null, incoming)).toBe(incoming);
  });

  it('durdurma yanıtı (yol taşıyan) olduğu gibi geçer', () => {
    const stopped = { ...local, active: false, stoppedMs: 61_000 };
    expect(mergeRecordStatus(local, stopped)).toBe(stopped);
  });

  it('Rust kaydı kapatıp yolu raporlamazsa yerel yol "durdu" olarak korunur', () => {
    const rustDefault = {
      active: false,
      path: null,
      metaPath: null,
      transport: null,
      port: null,
      baud: null,
      bytes: 0,
      chunks: 0,
      startedMs: 0,
      stoppedMs: null,
      lastError: null,
    };
    const merged = mergeRecordStatus(local, rustDefault);
    expect(merged.path).toBe(local.path);
    expect(merged.metaPath).toBe(local.metaPath);
    expect(merged.active).toBe(false);
    expect(merged.bytes).toBe(4096);
    expect(merged.chunks).toBe(9);
    expect(merged.transport).toBe('serial');
    expect(merged.stoppedMs).toBeGreaterThan(0);
    expect(merged.lastError).toBeNull();
    // Uydurma "tamamlandı" iddiası yok: metin durmuş kaydı söyler.
    expect(recordStatusText(merged)).toContain('kayıt durdu');
  });

  it('hiç kayıt yokken varsayılan yanıt kayıt UYDURMAZ', () => {
    expect(mergeRecordStatus(null, { active: false, path: null })).toEqual({ active: false, path: null });
    expect(mergeRecordStatus(null, null)).toBeNull();
    expect(mergeRecordStatus({ active: false, path: null }, { active: false })).toBeNull();
  });
});

describe('otomatik iliştirme kararı', () => {
  const stopped = { active: false, path: 'C:\\r\\a.bin', bytes: 2048 };

  it('duran ve bayt taşıyan kayıt vaka kaydına iliştirilir', () => {
    expect(recordAttachDecision({ record: stopped, caseId: 'case-1' })).toEqual({
      attach: true,
      reason: 'ready',
    });
  });

  it('vaka kaydı yoksa iliştirmez (uydurma hedef yok)', () => {
    expect(recordAttachDecision({ record: stopped, caseId: '  ' }).reason).toBe('no-case');
  });

  it('kayıt hiç başlatılmadıysa sessizce atlar', () => {
    expect(recordAttachDecision({ record: null, caseId: 'case-1' }).reason).toBe('no-record');
    expect(recordAttachDecision({ record: { active: false, path: '' }, caseId: 'c' }).reason).toBe('no-record');
  });

  it('açık (yarım) kayıt iliştirilmez — Rust da reddeder', () => {
    expect(recordAttachDecision({ record: { ...stopped, active: true }, caseId: 'case-1' }).reason).toBe(
      'active'
    );
  });

  it('boş kayıt iliştirilmez (0 bayt dosya arşive girmez)', () => {
    expect(recordAttachDecision({ record: { ...stopped, bytes: 0 }, caseId: 'case-1' }).reason).toBe('empty');
  });

  it('aynı kayıt aynı vakaya ikinci kez kopyalanmaz, başka vakaya iliştirilebilir', () => {
    expect(
      recordAttachDecision({
        record: stopped,
        caseId: 'case-1',
        attached: { caseId: 'case-1', path: stopped.path },
      }).reason
    ).toBe('already-attached');
    expect(
      recordAttachDecision({
        record: stopped,
        caseId: 'case-2',
        attached: { caseId: 'case-1', path: stopped.path },
      }).reason
    ).toBe('ready');
  });

  it('durum satırı ölçülen sonucu/sebebi yazar', () => {
    expect(recordAttachText({ reason: 'ready', caseId: 'case-1', bytes: 2048 })).toBe(
      'Oturum kaydı vaka case-1 arşivine iliştirildi · 2 KB'
    );
    expect(recordAttachText({ reason: 'already-attached', caseId: 'case-1' })).toContain('yeniden kopyalanmadı');
    expect(recordAttachText({ reason: 'active', caseId: 'case-1' })).toContain('hâlâ açık');
    expect(recordAttachText({ reason: 'empty', caseId: 'case-1' })).toContain('0 bayt');
    expect(recordAttachText({ reason: 'no-case' })).toContain('vaka kaydı oluşmadı');
    expect(recordAttachText({ reason: 'no-record', caseId: 'c' })).toBe('');
  });

  it('RAW kutusu ilişkilendirme satırını vaka + boyutla yazar', () => {
    expect(recordAttachedNote({ caseId: 'case-1', bytes: 2048 })).toBe('✔ vaka case-1 arşivinde · 2 KB');
    expect(recordAttachedNote({ caseId: '' })).toBe('');
  });
});

describe('ipucu ve yol', () => {
  it('tam yolu meta adıyla verir', () => {
    expect(
      recordPathText({
        path: 'C:\\r\\a.bin',
        metaPath: 'C:\\r\\a.meta.json',
      })
    ).toBe('C:\\r\\a.bin  (+ a.meta.json)');
    expect(recordPathText({})).toBe('');
  });

  it('aktif kayıtta anında yazımı, bitince künyeyi söyler', () => {
    expect(recordNoteText({ active: true })).toContain('anında diske');
    expect(recordNoteText({ active: false, path: 'a.bin', bytes: 10 })).toContain('.meta.json');
    expect(recordNoteText({})).toBe('');
    expect(recordNoteText({ active: true, lastError: 'disk dolu' })).toContain('eksik olabilir');
  });
});

describe('kayıt klasörü satırı', () => {
  const localStamp = new Date(2026, 9, 21, 14, 58).getTime();

  it('klasörü, kayıt sayısını, son dosyayı, boyutu ve zamanı yazar', () => {
    const text = recordLibraryText({
      dir: 'C:/kayit/recordings',
      exists: true,
      count: 3,
      latest: {
        path: 'C:/kayit/recordings/cihaz-ble-1.bin',
        bytes: 1536,
        modifiedMs: localStamp,
        complete: true,
      },
    });
    expect(text).toContain('Kayıt klasörü: C:/kayit/recordings');
    expect(text).toContain('3 kayıt');
    expect(text).toContain('son kayıt: cihaz-ble-1.bin');
    expect(text).toContain('1.5 KB');
    expect(text).toContain('21.10.2026 14:58');
  });

  it('klasör/kayıt yokken uydurma dosya adı basmaz', () => {
    expect(recordLibraryText({ dir: 'C:/yok', exists: false })).toContain('henüz oluşmadı');
    expect(recordLibraryText({ dir: 'C:/r', exists: true, count: 0, latest: null })).toContain('son kayıt: yok');
    expect(recordLibraryText({ dir: '', exists: true })).toContain('bilinmiyor');
    expect(recordLibraryText(null)).toContain('bilinmiyor');
  });

  it('yarım kaydı, okuma hatasını ve tarayıcı sınırını söyler', () => {
    const half = recordLibraryText({
      dir: 'C:/r',
      exists: true,
      count: 1,
      latest: { path: 'C:/r/a.bin', bytes: 10, modifiedMs: 0, complete: false },
    });
    expect(half).toContain('yarım');
    // Ölçülmemiş zaman 1970 diye yazılmaz.
    expect(half).not.toContain('1970');
    expect(recordLibraryText({ error: 'disk yok' })).toContain('okunamadı: disk yok');
    expect(recordLibraryText({ bridge: false })).toContain('masaüstü');
  });

  it('klasör düğmesi yalnız AÇILACAK klasör varken etkindir', () => {
    const open = recordFolderButton({ dir: 'C:/kayit/recordings', exists: true, count: 1 });
    expect(open.disabled).toBe(false);
    expect(open.title).toContain('C:/kayit/recordings');
    // Klasör henüz oluşmadıysa düğme pasif: boş klasör açmaz (ilk kayıt oluşturur).
    const missing = recordFolderButton({ dir: 'C:/yok', exists: false });
    expect(missing.disabled).toBe(true);
    expect(missing.title).toContain('ilk kayıt');
    // Tarayıcı derlemesi ve bilinmeyen yol da pasif.
    expect(recordFolderButton({ bridge: false }).disabled).toBe(true);
    expect(recordFolderButton({ bridge: false }).title).toContain('masaüstü');
    expect(recordFolderButton({ dir: '' }).disabled).toBe(true);
    expect(recordFolderButton(null).disabled).toBe(true);
  });

  it('açma satırı başarıda yolu, hatada sebebi yazar', () => {
    expect(recordFolderOpenText({ ok: true, path: 'C:/r' })).toBe('Klasör açıldı: C:/r');
    expect(recordFolderOpenText({ ok: false, error: 'Disk yok' })).toBe('Klasör açılamadı: Disk yok');
    // Sebep yoksa "açıldı" DENMEZ.
    expect(recordFolderOpenText({})).toBe('Klasör açılamadı');
  });

  it('zaman damgası geçersizse boş döner (uydurma tarih yok)', () => {
    expect(formatRecordStamp(0)).toBe('');
    expect(formatRecordStamp(null)).toBe('');
    expect(formatRecordStamp(localStamp)).toMatch(/^21[.]10[.]2026 14:58$/);
  });
});

describe('son kayıtlar listesi', () => {
  const localStamp = new Date(2026, 9, 21, 14, 58).getTime();
  const entry = (name, over = {}) => ({
    path: `C:/kayit/recordings/${name}`,
    fileName: name,
    bytes: 1536,
    modifiedMs: localStamp,
    complete: true,
    ...over,
  });

  it('oynatma hedefi: bu oturumun kaydı DOLUysa onu seçer', () => {
    const rows = recordRecentEntries({ recent: [entry('a.bin'), entry('b.bin')] });
    const target = recordReplayTarget({ currentPath: rows[1].path, rows });
    expect(target).toMatchObject({ path: rows[1].path, source: 'current', reason: '' });
  });

  it('bu oturumun kaydı BOŞsa (0 bayt) en yeni dolu kayda düşer ve sebebi yazar', () => {
    const rows = recordRecentEntries({
      recent: [entry('bos.bin', { bytes: 0 }), entry('dolu.bin')],
    });
    const target = recordReplayTarget({ currentPath: rows[0].path, rows });
    expect(target.path).toBe(rows[1].path);
    expect(target.source).toBe('recent');
    expect(target.skipped.map((r) => r.path)).toEqual([rows[0].path]);
    expect(target.reason).toContain('boş');
    expect(target.reason).toContain('dolu.bin');
  });

  it('tüm kayıtlar boşsa yol vermez (uydurma dosya yok)', () => {
    const rows = recordRecentEntries({
      recent: [entry('a.bin', { bytes: 0 }), entry('b.bin', { bytes: 0 })],
    });
    const target = recordReplayTarget({ currentPath: '', rows });
    expect(target.path).toBe('');
    expect(target.source).toBe('none');
    expect(target.reason).toContain('hepsi boş');
    expect(recordReplayTarget({ rows: [] }).reason).toContain('önce');
  });

  it('listede olmayan yolun boyutu bilinmez → engellenmez', () => {
    const rows = recordRecentEntries({ recent: [entry('a.bin')] });
    const target = recordReplayTarget({ currentPath: 'C:/baska/kayit.bin', rows });
    expect(target).toMatchObject({ path: 'C:/baska/kayit.bin', source: 'current' });
  });

  it('satırı zaman · dosya · boyut olarak yazar', () => {
    expect(recordRecentLabel(entry('cihaz-ble-1.bin'))).toBe(
      '21.10.2026 14:58 · cihaz-ble-1.bin · 1.5 KB',
    );
    // Yarım kayıt işareti satırda görünür (tamam denmez).
    expect(recordRecentLabel(entry('a.bin', { complete: false }))).toContain('⚠ yarım');
    // Ölçülmemiş zaman 1970 diye yazılmaz, uydurma ad basılmaz.
    const noStamp = recordRecentLabel(entry('a.bin', { modifiedMs: 0 }));
    expect(noStamp).toBe('a.bin · 1.5 KB');
    // Boş kayıt da satırdır (0 B yazılır) — dosya adı yoksa satır YOK.
    expect(recordRecentLabel({ path: 'C:/r/bos.bin' })).toBe('bos.bin · 0 B');
    expect(recordRecentLabel({ path: '' })).toBe('');
    expect(recordRecentLabel(null)).toBe('');
  });

  it('Rust sırasını KORUR ve yolu okunamayan girdiyi atlar', () => {
    const rows = recordRecentEntries({
      recent: [
        entry('yeni.bin'),
        { path: '', fileName: 'adsiz.bin', bytes: 1, modifiedMs: localStamp },
        entry('eski.bin', { bytes: 0, complete: null }),
      ],
    });
    expect(rows.map((r) => r.fileName)).toEqual(['yeni.bin', 'eski.bin']);
    expect(rows[1].bytes).toBe(0);
    expect(rows[1].complete).toBeNull();
    // Tarayıcı derlemesi: köprü yok, liste boş (uydurma satır yok).
    expect(recordRecentEntries({ bridge: false, recent: [entry('a.bin')] })).toEqual([]);
    expect(recordRecentEntries(null)).toEqual([]);
  });

  it('boş listenin sebebini yazar, dolu listede not BASMAZ', () => {
    expect(recordRecentNote({ recent: [entry('a.bin')] })).toBe('');
    expect(recordRecentNote({ exists: true, recent: [] })).toContain('Kaydı başlat');
    expect(recordRecentNote({ exists: false, recent: [] })).toContain('ilk kayıt');
    expect(recordRecentNote({ error: 'disk yok' })).toContain('okunamadı: disk yok');
    expect(recordRecentNote({ bridge: false })).toContain('masaüstü');
  });
});

describe('bölütler listede AYRI görünür', () => {
  const stampMs = new Date(2026, 11, 8, 9, 59).getTime();
  const entry = (name, over = {}) => ({
    path: `C:/r/${name}`,
    fileName: name,
    bytes: 1024,
    modifiedMs: stampMs,
    complete: true,
    ...over,
  });

  it('aynı oturumun bölütleri sıra/toplam etiketi taşır', () => {
    const rows = recordRecentEntries({
      recent: [
        entry('cihaz-ble-3.bin', { sessionId: 'oturum-1', segmentIndex: 3 }),
        entry('cihaz-ble-2.bin', { sessionId: 'oturum-1', segmentIndex: 2 }),
        entry('cihaz-ble-1.bin', { sessionId: 'oturum-1', segmentIndex: 1 }),
      ],
    });
    expect(rows.map((r) => r.segmentLabel)).toEqual(['bölüt 3/3', 'bölüt 2/3', 'bölüt 1/3']);
    expect(rows[1].label).toBe('08.12.2026 09:59 · bölüt 2/3 · cihaz-ble-2.bin · 1 KB');
    // Sıra DEĞİŞMEZ: Rust'ın verdiği sıra korunur.
    expect(rows.map((r) => r.fileName)).toEqual(['cihaz-ble-3.bin', 'cihaz-ble-2.bin', 'cihaz-ble-1.bin']);
  });

  it('tek bölütte ve künyesiz (eski) kayıtta etiket BASILMAZ', () => {
    const single = recordRecentEntries({
      recent: [entry('tek.bin', { sessionId: 'oturum-2', segmentIndex: 1 })],
    });
    expect(single[0].segmentLabel).toBe('');
    expect(single[0].label).not.toContain('bölüt');
    // Künyesiz kayıt: sıra uydurulmaz.
    const bare = recordRecentEntries({ recent: [entry('eski.bin')] });
    expect(bare[0].sessionId).toBe('');
    expect(bare[0].segmentIndex).toBe(0);
    expect(bare[0].segmentLabel).toBe('');
  });

  it('bölüt sayacı ve etiketi SAF: aynı kimlik sayılır, kimliksiz atlanır', () => {
    const counts = recordSegmentCounts([
      { sessionId: 'a' },
      { sessionId: 'a' },
      { sessionId: 'b' },
      { sessionId: '' },
      {},
    ]);
    expect(counts.get('a')).toBe(2);
    expect(counts.get('b')).toBe(1);
    expect(recordSegmentLabel({ sessionId: 'a', segmentIndex: 2 }, counts)).toBe('bölüt 2/2');
    expect(recordSegmentLabel({ sessionId: 'b', segmentIndex: 1 }, counts)).toBe('');
    expect(recordSegmentLabel({ sessionId: '', segmentIndex: 1 }, counts)).toBe('');
    expect(recordSegmentLabel({ sessionId: 'a', segmentIndex: 0 }, counts)).toBe('');
  });
});
