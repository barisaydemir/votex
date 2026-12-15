# Oturumun tamamını art arda oynat (bölüt zinciri)

Tarih: 9 Aralık 2026 · İstek: "Bir oturumun bölütlerini tek tek açmak yerine 1. bölütten
başlayıp carryBytes zinciriyle hepsini art arda oynatmayı planla ve uygula; sadece tek
dosya açma yolu da kalsın."

Bu, bölüm 11'in (oturum başlığı) doğal devamıdır; bölütler listede zaten tek başlık
altında katlanıyordu, ama her satır kendi `.bin`ini açıyordu. 10 bölütlü bir oturum
10 tıklama istiyordu ve 2. bölüt `carryBytes` yüzünden bir çerçevenin ORTASINDAN
başlayabiliyordu.

## 1. Plan

| # | Adım | Neden |
|---|---|---|
| 1 | Bölüt kurallarını ÖLÇ | Bölüt dönüşü satır sonunda kesiyor mu, taşınan bayt nerede duruyor? |
| 2 | Rust: `segment_paths` | Oturumun dosyaları sırayla (`segmentIndex`, eşitlikte ad) — ikinci sıralama kuralı yok |
| 3 | Rust: `read_recording_chain` + `load_session_recording_chain` | Dosyaları sırayla TEK akışa ekler (sınır `RECORDING_READ_MAX_BYTES`) |
| 4 | JS: `loadSessionRecordingChain` köprüsü | Panel tek çağrıyla zinciri okur |
| 5 | Panel: başlıkta `▶` düğmesi → `openSessionChain` | 1. bölütten açar; açma/analiz/oynatma aynı zincirden (`openDesktopRecording`) |
| 6 | Tek dosya yolu KALSIN | Satıra tıklama `load_session_recording` (değişmedi) |
| 7 | Test + ekran kanıtı + rapor | Rust kuralı, panel davranışı, gerçek veri |

**Neden birleştirme (tek akış) ve neden dosya dosya oynatma değil:** dönüş kuralı son
`\n`e kadar yazar, satır sonu gelmemiş kalan baytı (`carryBytes`) YENİ dosyanın BAŞINA
yazar. Yani dosyalar sırayla eklenince oturumun gerçek ham akışı geri gelir — sahne,
çözümleyici ve 3B yürüyüş tek parça veri görür; iki dosya arasında "yeniden kur"
adımı yoktur.

## 2. Ölçüm — önce (gerçek klasör, salt okuma)

Ham veri: `reports/kayit/oturum-zinciri-olcumu.json` (`tmp/verify/chain_measure.mjs`).

| Ne | Sonuç |
|---|---|
| Oturum | **7** (hepsi çok bölütlü) |
| Bölüt dosyası | **50** · toplam **1 336 195 B** |
| Sıra | 7/7 oturumda `segmentIndex` 1…N kesintisiz |
| Satır sürekliliği | birleşik akışın satır sayısı = dosya başına satır toplamı → **7/7 aynı** (1 256 … 9 471 satır) |
| Sınır | son bölüt hariç **her dosya `\n` ile bitiyor** → 7/7 temiz |
| `carryBytes` | gerçek 50 dosyada **hepsi 0** — bu oturumlarda dönüş tam satır sonuna denk gelmiş |

Yani bu veride taşıma baytı yok; taşıma yolunu yine de yazdık çünkü dönüş kuralı onu
üretiyor (Rust testi taşınan baytı `carry: 4` ile kurar ve birleşik akışı doğrular).

## 3. Uygulama (yazılan kod)

| Dosya | Değişiklik |
|---|---|
| `src-tauri/src/session_record.rs` | `segment_paths(path)`: aynı `sessionId`li `.bin`leri `segmentIndex` (eşitlikte ad) sırasıyla döner; künyesiz/eksik yolda TEK eleman. `meta_summary` `pub(crate)` oldu. |
| `src-tauri/src/commands/link_cmds.rs` | `ChainSegment` + `RecordingBytes.segments`; `read_recording_chain` (sırayla ekleme, sınır, kırpma `truncated`, başlangıç/taşıma izleri 1. bölütten, bitiş son bölütten, bütünlük hükmü `ok: null` — birleşik hash künyede yok); komut `load_session_recording_chain` |
| `src-tauri/src/lib.rs` | Komut kaydı |
| `ui/api/tauri.js` | `loadSessionRecordingChain(path, maxBytes)` |
| `ui/recording/recordingPanel.js` | Başlık satırı `headrow` (katlama + `▶`), `openSessionChain` (en küçük `segmentIndex`), `openDesktopRecording(path, { chain })`, durum satırına `· oturum zinciri: N bölüt · boyut` |
| `ui/styles.css` | `.rec-recent-headrow` · `.rec-recent-play` |

Kurallar:

- **Tek dosya yolu korunur**: satıra tıklama `load_session_recording` (panel testi kilitler).
- **Zincir her zaman 1. bölütten**: başlıktaki `▶` listede hangi bölüt açık olursa olsun
  en küçük `segmentIndex`i ister; Rust sırayı künyeden yeniden kurar (iki kural yok).
- **Kapalı değil, aynı yol**: zincir de `openDesktopRecording`dan geçer → analiz, not,
  sahne, 3B oynatma (autoplay) aynı koddan koşar.
- **Bütünlük iddiası yok**: zincirde `ok: null` + sebep; panel kırmızıya boyamaz, "tam"
  demez.
- Sınır tek yerde (`RECORDING_READ_MAX_BYTES` = 32 MB); zincir sınırı aşarsa `truncated`
  ve `totalBytes` ile söylenir. Kırpılan bölüt de `segments`te kalır.

## 4. Test

| Kapı | Komut | Sonuç |
|---|---|---|
| Rust zincir | `cargo test --lib -- oturum_zinciri bolut_yollari` | **2 geçti** · exit 0 |
| Panel (gerçek fikstür) | `npx vitest run ui/recording/recordingRecentRealPanel.test.js ui/recording/recordingRecentOpen.test.js` | **19 geçti** (2 dosya) · exit 0 |

- Rust `oturum_zinciri_bolutleri_sirayla_birlesir`: bölüt 2 diske ÖNCE yazılır, sıra
  künyeden gelir → birleşik bayt `1,2\r\n3,4\r\n5,6\r\n`; başka oturum ve künyesiz dosya
  zincire girmez; sınır 7 baytta `truncated` + 3 bölüt künyesi; künyesiz dosyada
  `segments` BOŞ ve tek dosya okunur.
- Rust `bolut_yollari_kunyesiz_kayitta_tek_doner`: künyesiz ve olmayan yolda liste TEK.
- Panel `OTURUM ▶: bütün bölütler TEK akış (1. bölütten), tek dosya yolu KALIR`: gerçek
  fikstürdeki ilk oturumda `▶` → `load_session_recording_chain` YALNIZ 1. bölütün
  yoluyla çağrılır, `load_session_recording` çağrılmaz; durum satırı
  `oturum zinciri: N bölüt` yazar; seçim 1. bölütte ve oturum açık; ardından bölüt
  satırına tıklamak yine `load_session_recording`i koşar.
- Panel `▶ yalnız oturum başlığında`: 7 başlıkta `▶` var, 322 düz satırda yok.
- `recordingRecentOpen.test.js` kaynak kilidi güncellendi: `openDesktopRecording`a giren
  yollar **3** (seçici · satır · oturum) ve `loadSessionRecordingChain` çağrısı **1** —
  kural DARALTILMADI, üçüncü girişin aynı fonksiyona gittiği kilitlendi.

## 5. Sürüm 0.4.830 (9 Aralık 2026)

`npm run ship -- patch --title "Oturumun tamamini art arda oynat"` → **0.4.830**, setup
ÜRETİLMEDEN. İki kanal doğrulandı (`D:\votex_Artemis` ve
`modules/dft_packager/dist/UpdatePackage`): manifest 0.4.830 · notlar CHANGELOG ile
birebir · `Votex.exe` bu turun derlemesi (sha256 `e361a692b2b4470a…`) · ekran 0.4.830'da
"Güncel (0.4.830)", 0.4.829'da "Güncelleme hazır · 0.4.829 → 0.4.830".

Ship kapıları: sıkı hook kapısı · `test:js` · `npm run build` (4,81 s) · `cargo check` ·
Rust release derlemesi · `update_probe` (188 s) · kanal yayını + doğrulama. Commit/push YOK.

**Hook kapısı**: ilk iki koşum KIRMIZI — `ui/hybrid/__tests__/objectListScope.test.js`
(`beforeEach` max 248,7 ms · ikinci koşumda `afterEach` 123,9 ms). Dosya boşta **17/17**
yeşil; üçüncü koşum yeşil. Sebep makine yükü / tek seferlik GC duraklaması; **eşik
(50 ms) DEĞİŞTİRİLMEDİ**, test daraltılmadı. Ayrıca bu iki koşum benim işimle ilgisiz
(`ui/hybrid` hiç dokunulmadı).

## 6. Sınır (dürüstlük)

- **Gerçek masaüstünde görülmedi**: `▶` düğmesi, zincir okuması ve 3B yürüyüş gerçek
  uygulamada koşulmadı. Testler Rust kuralını (gerçek dosya biçimiyle, geçici klasörde)
  ve panel sözleşmesini ölçer; ekran/oynatma hissi insanın bakmasını ister.
- **Taşıma baytı gerçek veride 0**: 50 dosyanın hepsi satır sonunda kesilmiş. Birleşik
  akış sürekliliği bu ölçümde satır sayısıyla doğrulandı; `carryBytes > 0` hali yalnız
  Rust testinde kuruldu.
- Bölüt dönüşü dosyayı yeniden adlandırmaz; zincir dosya adına bağlı değildir.
- `cargo fmt --check` bu depoda ÖNCEDEN kirli (32 diff) — kapı değil.
