# Periyotlu (bölütlü) kayıt: önemli bulgu çıkınca kaydı kes, yenisini aç

Tarih: 2026-12-08 · Durum: **UYGULANDI** (F1–F5; ölçüm + üretim kodu + testler)
Sürüm: **0.4.825** — `npm run ship -- patch` ile yayınlandı (setup üretilmedi); kanal doğrulaması iki kanalda da "Güncel (0.4.825)" / "Güncelleme hazır · 0.4.824 → 0.4.825", ikili `b8ac821b…` bu turun derlemesi.
Uygulama kanıtı: §10 (Rust `cargo test --lib` 505 passed · 0 failed · 13 ignored, JS `npm run test:js` 535 dosya / 6 425 test, sonda gerçek `.bin` dönüşü bayt+satır bütünlüğüyle)
Ölçüm raporu: `reports/kayit/periyotlu-kayit-olcum.md` (sonda: `scripts/recordingSegmentProbe.mjs`)

---

## 1. Öneri tek paragrafta

Kayıt tek dosya yerine **oturum + bölüt** modeline geçsin: oturum operatörün tek taramasıdır, bölüt ise diskteki tek dosyadır. Önemli bir bulgu (boşluk · tünel · oda · kompakt metal) **defterde onaylandıktan sonra** yazıcı, satır sınırında dosyayı kapatıp yenisini açar — dosya dönüşü **Rust yazıcısında** olur (UI'da değil), çünkü ham bayt oraya akıyor. Ölçüm şunu söylüyor: kural "her bulguda kes" hâliyle dakikada ~13 dosya üretir; **onay 3 tur + en az 20 s bölüt + 180 s tavan** ile bu ~1,7/dk'ya iner ve art arda gelen bulgular tek dosyaya katlanır (9 bulgu 4 dosyaya). Bu haliyle öneri uygulanabilir; metal tetiği bu veri kümesinde hiç tetiklenmedi, yani **doğrulanmadı**.

---

## 2. Bugünkü yapı (planın dayandığı gerçekler)

| Katman | Ne yapıyor | Dosya |
|---|---|---|
| Yazıcı | Gelen ham bayt **anında** diske yazılır; tampon yok. Ad `recordings/cihaz-<taşıma>-<YYYYMMDD-HHMMSS-mmm>.bin`, yanına `.meta.json` | `src-tauri/src/session_record.rs` |
| Komut | `link_record_start` **açık kaydı önce kapatır** ("tek kayıt kuralı": iki dosyaya paralel yazmak baytları böler) | `src-tauri/src/commands/link_cmds.rs` |
| Yan dosyalar | `.meta.json` (`complete`, `sha256`, `rows`, `continuity`), `.cues.jsonl` (yön işaretleri), `.arrivals.csv` (alım anları), `.analysis.json` (operatör notu/adı) | `session_record.rs` |
| Panel | `startRecording()` → `startSessionRecording(recordCues())` → `linkRecordStart`; tablette `relayCommand("record.start")` | `ui/live/livePanel.js`, `ui/ui/deviceLink.js` |
| Analiz | 2,5 s ritimde `analyzeLiveCells` + defter; tespitler defterde kimlik taşır (`firstPass/lastPass/misses/stale`), geri çekme 10 tur | `ui/live/liveAnalysis.js`, `ui/live/liveDetectionLedger.js` |
| Sözlük | `detectionClaim` üç durumlu ("yapı" / "yapı adayı" / "sınıf belirsiz"), `LOW_FIELD_TYPES = void·chamber·tunnel`, `SHAPE_BANDS`, `metalSignature` (kompakt/oksitlenmiş/değerli) | `ui/hybrid/detectionClass.js`, `objectShape.js`, `metalSignature.js` |
| Kütüphane | Klasördeki **her** `.bin` ayrı kayıt olarak listelenir (`scan_library`), ada göre değil mtime'a göre sıralı | `session_record.rs` |

Bugünün iki sonucu: (a) "kayıt" kavramı **dosya** ile eşit — oturum diye bir üst küme yok; (b) bölütleme kararını verecek bilgi (tespit + güven + kimlik) yalnız **ön yüzde**, dosyayı açıp kapatan kod ise **Rust'ta**.

---

## 3. Tasarım

### 3.1 Kavramlar

```
oturum (session)  = operatörün tek taraması · tek `sessionId` · bölütlerin toplamı
bölüt (segment)   = diskteki tek .bin · `segmentIndex` 1..N · kendi başına çözülebilir
bulgu (trigger)   = bölütü kapatan ölçüm: tür + kimlik + açıklık + onay yaşı
```

Dosya adı **grameri değişmez** (`cihaz-<taşıma>-<damga>.bin`): ikinci bir ad kuralı yazmak `scan_library`/oynatma/CSV adlarını sızdırır. Gruplama **meta'dan** okunur.

### 3.2 Nerede kesilecek (bu maddeyi atlarsanız bayt bölünür)

Ham akış 250 ms'lik parçalar hâlinde gelir ve satırlar (`\n`) bu parçaların içinde bitebilir. Dosyayı UI'dan `link_record_stop` + `link_record_start` ile çevirmek:

- parçayı iki dosyaya böler (ikinci dosya **eksik satırla** başlar, çözücü ilk satırı çöpe atar ya da bozuk sayar),
- iki komut arasında gelen baytları **kaybeder** (yazıcı elle kapatılmışken tampon yok),
- `complete: true` + `sha256` künyesini iki dosyada da tutarsız bırakır.

Doğru yer: **yazıcının kendi kilidi altında** yeni bir komut.

```rust
#[tauri::command]
pub fn link_record_rotate(state: State<'_, AppState>, reason: String, trigger: Option<serde_json::Value>)
    -> Result<RecordStatus, String>;
```

`rotate` sırası (tek mutex, araya bayt giremez):
1. son `\n`e kadar yaz, kalan (satır sonu olmayan) baytları `carry` olarak al;
2. `flush` + `sync_data`, meta'yı `complete: true`, `stoppedAt`, `trigger` ile yaz;
3. aynı `dir`de yeni dosya aç (`segmentIndex + 1`);
4. `carry` baytlarını **yeni dosyanın başına** yaz (böylece her iki dosya da tek başına satır-bütün);
5. yeni meta: `sessionId`, `segmentIndex`, `previousSegment`, `carryBytes`, `startRow`/`endRow` (oturum içi sıra).

Tek yönlü akış: **karar UI'da, yürütme Rust'ta.** UI dosya adı/açma bilmez (bugünkü sözleşme de böyle).

### 3.3 Tetik kuralı (tek modül: `ui/live/segmentTrigger.js`, saf)

Sonda bu kuralı zaten üretim sözlüğüyle uyguluyor (`segmentSignificance` · `confirmedPasses`); üretime alınırken **aynı fonksiyon taşınır**, ikinci eşik yazılmaz:

| Kapı | Kural | Kaynak (ikinci tanım yok) |
|---|---|---|
| Önem | düşük aile: ölçülmüş açıklık ≥ `VOID_MIN_SPAN_M` (0,5 m) | `structureTiers` |
| Oda/tünel | `detectionClaim(det).isStructure === true` — "yapı adayı" **yetmez** | `detectionClass` |
| Kompakt metal | `metalClass === "precious"` **veya** `metalSpread ≤ SPREAD_SHARP` (0,6) | `metalSignature` |
| Onay | defter yaşı ≥ `confirmPasses` (öneri 3 tur ≈ 7,5 s) | `liveDetectionLedger` |
| Tekrar | aynı defter kimliği bir kez tetikler | defter |
| Kimlik kaybı | yeni kimlik + **aynı kutu** (`detectionBox` örtüşmesi) 15 s içinde bastırılır | `structureMerge` |
| Alt sınır | bölüt `minSegmentMs` (öneri 20 s) dolmadan kesilmez — art arda bulgular tek dosyada | bu plan |
| Tavan | bölüt `maxSegmentMs` (öneri 180 s) aşılırsa zorla kesilir; `trigger: null` | bu plan |

Not: "bulgu anında kes" yerine **onaydan sonra kes** kasıtlı: bulgunun kanıt penceresi (ızgara + defter turu) tek dosyada kalsın; aksi hâlde aynı cisim iki dosyaya bölünür ve ikinci dosyada "yeni" görünür.

### 3.4 Süreklilik — bölüt dönüşünde NE sıfırlanmaz

| Durum | Kural | Neden |
|---|---|---|
| Izgara dondurma (`planLiveGrid`, `STEP_GRID_FREEZE`) | **korunur** | Sıfırlanırsa hücre numarası yeniden dağıtılır; 0.4.516/517 ölçümleri tam bu kaymayı kapattı |
| Defter (`liveDetectionLedger`) | **korunur** | Sıfırlanırsa aynı cisim yeni bölütte "yeni bulgu" olur → kesme döngüsü |
| Konum/iz | korunur; bölüt sınırı yalnız **dosya** sınırıdır | Hücre = tarama sırası; sıra numarası meta'daki `startRow` ile oturum düzeyinde izlenir |
| Yakalanan obje etiketleri (`detectionCapture`) | bölüt dosyasına yazılır, oturum düzeyinde birleştirme **okuma** ile yapılır | Yeni bir etiket deposu açmak iki kaynak demek |
| Vaka iliştirme (`autoAttachRecordingToCase`) | her bölüt **aynı** `caseId`'ye | Yoksa 7 dosya 7 vaka olur |
| Eşleme/birim/çerçeve (`cues`) | her bölüt metasına **aynı** değerler | Oynatma "ilk tercih" olarak oradan okur |

### 3.5 Arayüz (uygulanan)

- Durum satırı (`recordStatusText`, tek biçim): tek bölütte bugünkü satır **değişmez**;
  ikinci ve sonraki bölütlerde `bölüt N · ` öneki girer:
  `● kayıt · bölüt 2 · cihaz-ble-20261208-1204… · 1,2 MB · 00:42`.
- Bölüt dönüşünde durum satırı `Bölüt N açıldı — …` yazar (`deviceLink.rotateSessionRecording`);
  künyedeki `trigger` hangi tespitin kestiğini taşır — panelde güven yüzdesi **uydurulmaz**.
- Kütüphane oturum gruplaması **yapılmadı** (bkz. §8 açık kalemler); dosyalar bugünkü gibi tek tek listelenir.
- Otomatik bölütleme **varsayılan AÇIK** (operatör talebi: "bulgu gelince kes"), politika tek yerden:
  `ui/live/segmentTrigger.js` → `SEGMENT_POLICY_DEFAULTS` (+ `createSegmenter().setPolicy`).
  Planın "kapalı başlasın" önerisi bu taleple değişti; kapatmak için `auto: false`.

---

## 4. Ölçüm (bu turda yapıldı)

3 gerçek kayıt (`cihaz-ble-…095924-951` · `…095436-249` · `…094929-950`), her biri 60 s, cihaz turu 250 ms, analiz 2,5 s, üretim zinciri + gerçek defter.
Kayıtlar: 10 / 24 / 24 analiz turu. Detay: `reports/kayit/periyotlu-kayit-olcum.md`.

| politika | bölüt | tetik | tetik/dk | süre medyan | süre min–max | min-süre bloke | kimlik kaybı |
|---|---|---|---|---|---|---|---|
| onay 1 · min 0 s | 32 | 29 | 12,6 | 2,5 s | 0,3–27,5 s | 0 | 0 |
| onay 3 · min 0 s | 12 | 9 | 3,9 | 10,0 s | 2,5–52,8 s | 0 | 0 |
| onay 6 · min 0 s | 7 | 4 | 1,7 | 20,0 s | 2,5–57,8 s | 0 | 0 |
| **onay 3 · min 20 s** | 7 | 4 | 1,7 | 20,3 s | 2,5–52,8 s | **9** | 0 |
| onay 3 · min 45 s | 5 | 2 | 0,9 | 22,8 s | 5,0–52,8 s | 12 | 0 |

Tetik türleri (seçilen politika): **boşluk 2 · tünel 2 · oda 0 · metal 0**.

Bölüt dönüşü gerçek dosyada da sınandı (`verifyRotateOnRealFile`, aynı tetik anları):

| kayıt | kesim | parça | satır (parça) | satır | bayt (parça) | bayt | carry | sonuç |
|---|---|---|---|---|---|---|---|---|
| `…095924-951.bin` | 1 | 2 | 11 340 + 22 069 | 33 409 | 452 077 + 884 450 | 1 336 527 | 0 | ✓ |
| `…095436-249.bin` | 1 | 2 | 4 642 + 608 | 5 250 | 191 550 + 23 853 | 215 403 | 0 | ✓ |
| `…094929-950.bin` | 2 | 3 | 1 944 + 2 640 + 1 116 | 5 700 | 79 848 + 108 666 + 45 845 | 234 359 | 0 | ✓ |

Yani **kesim hiçbir satırı bölmüyor**, parçalar birleşince dosya birebir aynı ve satır toplamı korunuyor. `carry 0` bu kayıtların dosya sonunda bayt bırakmadığını söyler (yarım satır yok); carry yolunu Rust testi 4 093 baytlık parçalarla satır ortasından keserek ayrıca sınıyor.

Sonda dört kez koştu (18,9 s · 17,6 s · 17,3 s · 19,4 s) ve beş politikanın tamamında aynı sayıları verdi — kural deterministik (zaman damgası dışında girdi sabit). Son koşum kuralı üretim modülünden okuyor ve gerçek dosya kesimini de yazıyor.

Okunuşu (hüküm değil, ölçüm):
- **Onay 1 kullanılamaz**: 12,6 dosya/dk, medyan ömrü 2,5 s — bir dakikalık tarama 30 dosya, bir saatlik tarama ~750 dosya demek; hiçbiri tek başına yorumlanabilir değil.
- **Onay 3 + min 20 s** dosya sayısını ~1,7/dk'ya indiriyor ve 9 bulguyu tek dosyaya katlıyor; kalan 4 tetik gerçekten ayrı yerlerde.
- **Onay 6** benzer sayıyı daha geç veriyor (ilk bulgu 15 s gecikir) — saha için onay 3'ün altına inmemek, 6'ya çıkmanın bedeli gecikme.
- **Oda tetiği 0**, çünkü `isStructure` kapısı ölçülmüş simetri istiyor ve bu kayıtlarda oda iddiası hiç doğmadı. **Metal tetiği 0** — kompakt/değerli sınıf bu üç kayıtta yok. Yani iki kapı **doğrulanmadı**, yalnız çalışır durumda.
- En kısa bölüt 2,5 s (son tetikten sonra kalan kuyruk); gerçek uygulamada tavan/min kuralları bu kuyruğu bir sonraki bölüte taşır.

---

## 5. Riskler ve karşı önlemler

| Risk | Etki | Önlem |
|---|---|---|
| Satır ortasında kesme | İkinci dosya bozuk ilk satır | `rotate` yalnız `\n` sınırında + `carry` bayt taşıma; test: bölüt satırları toplamı + `carry` = orijinal |
| Bölüt dönüşünde analiz durumunun sıfırlanması | Aynı cisim her bölütte "yeni" → kesme döngüsü | Defter/ızgara UI'da kalır; dönüş yalnız dosya katmanı |
| Dosya patlaması | Saatte 100–180 dosya (tavan 20 s'den) | `minSegmentMs` + `maxSegmentMs`; kütüphane gruplaması; arşiv temizliği mevcut `setupPrune` mantığıyla **karıştırılmaz** (o setup içindir) |
| Kimlik kaybı (churn) | Aynı cisim iki kez tetikler | `detectionBox` örtüşmesi + 15 s bastırma; ölçümde bu pencerede bastırma 0 (yani sınır bu veride sınanmadı) |
| Bölüt ortasında bağlantı kopması | `complete:false` bölüt | `stop` idempotent; kopma bölütü kapatır, yenisi operatör bağlanınca açılır (otomatik yeniden açma yok) |
| Vaka/arşiv dağınıklığı | 7 dosya 7 vaka | `autoAttachRecordingToCase` bölütte de aynı `caseId` |
| Yan dosya çokluğu | Her bölüt 4–5 yan dosya | Kabul: `.meta.json` zorunlu; `.cues/.arrivals/.analysis` bölütte de yazılır (şema değişmez) |
| Operatör beklentisi | "Kayıt kesildi, veri kaybettim" sanısı | Durum satırı `bölüt N` + kütüphane gruplaması + "neden kesildi" satırı |

---

## 6. Test planı (uygulanan kapılar)

| # | Kapı | Nerede | Sonuç |
|---|---|---|---|
| 1 | **Kural birim testi**: önem kapıları (açıklık · yapı iddiası · kompakt metal), onay yaşı, kimlik bastırma, min/tavan, politika normalizasyonu | `ui/live/__tests__/segmentTrigger.test.js` (15 test) | ✓ |
| 2 | **Sonda sözleşmesi**: aynı kural + gerçek dosya kesimi | `scripts/recordingSegmentProbe.test.js` (16 test, 1 opt-in) | ✓ |
| 3 | **Rust `rotate`**: satır sınırı + `carry`, `segmentIndex`/`previousSegment` zinciri, **tavan (bulgu yokken) zorla kesme**, kapalı kayıtta hata, bayt kaybı yok (her ortamda koşan hermetic test + gerçek kayıt testi) | `src-tauri/src/session_record.rs` testleri (6 yeni: 5 varsayılan + 1 `#[ignore]` gerçek kayıt) | ✓ |
| 4 | **Gerçek dosya dönüşü**: tetik anları gerçek `.bin` satırlarına oturtulur, parçalar birebir birleşir, satır toplamı korunur | `verifyRotateOnRealFile` + sonda raporu (§4 tablosu) | ✓ (simüle tetik anları) |
| 5 | **Panel bağlantısı**: kayıt açıkken analiz sonrası `rotate` çağrısı (tek uçuş, tavan dahil), bölüt sırası durum satırı, start/stop'ta sayaç sıfırlama | `ui/live/segmentRotate.js` (6), `ui/live/__tests__/segmentContinuity.test.js` (4), `ui/live/livePanel.js`, `ui/device/sessionRecord.js` | ✓ (10 yeni + 119 panel testi) |
| 6 | **Saha A/B** | — | ✗ yapılmadı (cihaz/operatör gerekir) |

---

## 7. Fazlar — hepsi kapandı

| Faz | İş | Durum | Kanıt |
|---|---|---|---|
| **F1** | `SessionRecorder::rotate` + `link_record_rotate` komutu; künye alanları `sessionId` · `segmentIndex` · `previousSegment` · `carryBytes` · `sessionRows` · `trigger` · `rotatedReason`; kesim son `\n`, kalan bayt yeni dosyanın başına | **uygulandı** | `session_record.rs` (`rotate`, `SegmentSeed`, `start_in_with_segment`), `link_cmds.rs`, `lib.rs`; 6 Rust testi — varsayılan koşumda geçen: `bolut_donusu…`, `ardisik_tetikler…`, `tavan_kesimi…`, `donus_bayt_kaybi_yaratmaz_her_zaman`, `donus_kayit_yokken…`; `#[ignore]` + açık koşumda geçen: `gercek_kayitta…` (gerçek `cihaz-ble-20261208-095924-951.bin`) |
| **F2** | Tetik motoru `ui/live/segmentTrigger.js`: önem/onay/min/tavan/kimlik bastırma; politika `SEGMENT_POLICY_DEFAULTS` (onay 3 · min 20 s · tavan 180 s) tek yerden | **uygulandı** | `ui/live/__tests__/segmentTrigger.test.js` 15 test (taze koşumda 15/15); sonda aynı modülü import ediyor (kopya kural yok) |
| **F3** | Panel bağlantısı: analiz sonrası `maybeRotateRecording` → `live/segmentRotate` → `deviceLink.rotateSessionRecording` → `linkRecordRotate`; start/stop'ta `liveSegmenter.reset`; durum satırı `bölüt N` | **uygulandı** | `livePanel.js`, `segmentRotate.js`, `deviceLink.js`, `tauri.js`, `sessionRecord.js`; 119 panel testi + `sessionRecord.test.js` + `segmentRotate.test.js` 6 |
| **F4** | Süreklilik: bölüt dönüşünde ızgara dondurma/defter/iz/konum **sıfırlanmaz** (yalnız dosya katmanı döner); min-süre bloke ve kimlik bastırma korunur | **uygulandı** | `segmentContinuity.test.js` 4 (izgara planı aynı `cellM`/`origin`, defter kimliği aynı + `added 0`, tavan dönüşünde de kimlik sürüyor, panel kaynak kilidi); `segmentTrigger.test.js` (min-süre bloke + kimlik bastırma); sonda `min-süre ile bloke 9` / `bastırma 0` |
| **F5** | Kanıt: `cargo test --lib`, `npm run test:js`, `npm run build`, sonda gerçek dosya dönüşü + rapor | **uygulandı** | §10 |

Her fazın sonunda koşulan: `cargo test --lib` · `npm run test:js` · `npm run build` · `git diff --check`. **Commit/push/ship yapılmadı** (talep).

---

## 8. Karara bağlananlar ve KALAN AÇIK KALEMLER

Bu turda verilen kararlar (varsayılan olarak uygulandı, tek yerden değiştirilebilir):

1. **Kesme anı**: bulgu onaylandıktan hemen sonra (onay 3 tur) — kanıt penceresi bölünmez.
2. **Bölüt alt sınırı**: 20 s. 45 s alternatifi ölçüldü (dosya sayısı 7→5) ama art arda iki ayrı bulguyu tek dosyaya düşürüyor.
3. **Kısa kuyruk**: önceki bölütte kalır; yeni bölüt sonraki baytlarla başlar (Rust `carry` yalnız **yarım satırı** taşır).
4. **Otomatik anahtar**: **açık** (operatör talebi); `auto: false` ile kapanır.

Kalan açık kalemler (bu turda YAPILMADI, uydurulmadı):

1. **Kütüphane oturum gruplaması** (aynı `sessionId` bölütlerinin tek satırda gösterimi) ve varsayılan olarak son bölütün açılması — künye alanları hazır, UI gruplaması yok. Bölütler bugün kütüphanede tek tek dosya olarak görünür.
2. **Elle "bölütü kapat" düğmesi** — komut (`link_record_rotate`) hazır, panelde yalnız otomatik yol bağlı.
3. **Canlı cihazla uçtan uca koşu**: gerçek BLE akışında tetik → dosya dönüşü (bu turda yalnız gerçek dosya + gerçek `rotate` kodu, ayrı ayrı sınandı).
4. **Saha A/B** (açık/kapalı dosya sayısı, bulgu yakalama oranı).
5. **Vaka iliştirme**: bölüt başına `autoAttachRecordingToCase` çağrılmıyor (kayıt dururken iliştirme zaten sunulmuyor); her bölüt aynı `caseId`ye bağlanmalı — tasarım var, kod yok.
6. **Kütüphane/temizlik**: bölüt dosyaları `setupPrune` kapsamına alınmadı (o setup içindir).

---

## 9. Sınırlar

- **Ölçüm/simülasyon ayrımı**: bölüt *kararı* üretim modülüyle (`ui/live/segmentTrigger.js`) ama 250 ms'lik turlara bölünmüş **yeniden oynatmada** verilir; gerçek BLE paket zamanlaması, kopma ve operatör etkileşimi yok. Bölüt *dönüşü* ise iki ayrı yerde GERÇEK: (a) Rust `rotate` gerçek 33 409 satırlık kaydı 4 093 baytlık parçalarla satır ortasından kesip bayt-satır bütünlüğünü testte kanıtlıyor, (b) sonda aynı tetik anlarını gerçek `.bin` üzerinde kesip birleştiriyor. İkisi **tek bir canlı oturumda birleştirilmedi**.
- Tespitler **nesne kanıtı değil**: "önemli bulgu" burada ölçülmüş bir kuraldır (açıklık + simetri iddiası + metal sınıfı), teşhis değil.
- Üç kayıt · 1 dakikalık pencereler: saatlik saha kullanımına ölçeklenmez; dosya sayısı tahminleri bu oranlardan türetilmiştir.
- **Metal ve oda tetikleri bu veride hiç tetiklenmedi** — kapılar çalışır durumda ama doğrulanmadı.
- `kimlik kaybı (bastırılan) = 0` "kimlik kaybı yok" demek değil; yalnız bu pencerede bastırma devreye girmedi.
- Hücre = tarama sırası; bölütler arası hücre kimliği kıyaslaması için künyedeki `sessionId` + `sessionRows` (oturum içi satır sırası) taşınıyor; oynatma tarafında bu alanları okuyan bir gruplama henüz YOK (§8 açık kalem 1).

---

## 10. Uygulama kanıtı (2026-12-08, bu tur)

### Ne değişti

| Katman | Dosya | Değişiklik |
|---|---|---|
| Rust yazıcı | `src-tauri/src/session_record.rs` | `SessionRecorder::rotate` (son `\n`e kadar yaz → kalan bayt `carry` → `set_len(cut)` → sha dosyadan → aynı klasörde yeni dosya, `carry` başta), `SegmentSeed` + `start_in_with_segment`, künye alanları `sessionId`/`segmentIndex`/`previousSegment`/`carryBytes`/`sessionRows`/`trigger`/`rotatedReason`; 4 yeni test |
| Rust komut | `src-tauri/src/commands/link_cmds.rs`, `src-tauri/src/lib.rs` | `link_record_rotate(state, reason, trigger) -> RecordStatus` + kayıt |
| Kural | `ui/live/segmentTrigger.js` (yeni) | `segmentSignificance` (VOID_MIN_SPAN_M · detectionClaim.isStructure · metalSignature), `confirmedPasses`, `createSegmenter` (onay/min/tavan/kimlik bastırma), `SEGMENT_POLICY_DEFAULTS` tek yer |
| Dönüş yolu | `ui/live/segmentRotate.js` (yeni) | `createSegmentRotator`: tek uçuş kilidi + kayıt açık kapısı + `segmenter.evaluate` → `rotate`; hata `ok:false` döner, kilit açılır, kayıt AÇIK kalır; ızgara/deftere dokunmaz |
| Panel | `ui/live/livePanel.js` | analiz sonrası `maybeRotateRecording()` → `liveRotator.tick(...)`; `liveSegmenter` start/stop'ta reset; ızgara/defter/iz durumu **dokunulmuyor** |
| Köprü | `ui/ui/deviceLink.js`, `ui/api/tauri.js` | `rotateSessionRecording` → `linkRecordRotate`; durum satırı "Bölüt N açıldı" |
| Durum satırı | `ui/device/sessionRecord.js` | `bölüt N · ` öneki (yalnız N ≥ 2) |
| Sonda | `scripts/recordingSegmentProbe.mjs` | kuralı üretim modülünden import eder (kopya yok), `verifyRotateOnRealFile` gerçek dosyayı kesip birleştirir, rapor tablosu |
| Testler | `ui/live/__tests__/segmentTrigger.test.js` (15), `segmentRotate.test.js` (6), `segmentContinuity.test.js` (4), `scripts/recordingSegmentProbe.test.js` (16), Rust 5 | — |

### Dört zorunlu senaryo → geçen test

| Senaryo | Test (adı birebir) | Ne kanıtlıyor |
|---|---|---|
| **Satır bütünlüğü** (kesim satırı bölmez) | Rust `session_record::tests::bolut_donusu_satir_sinirinda_keser_ve_carry_tasir` · `session_record::tests::donus_bayt_kaybi_yaratmaz_her_zaman` (hermetic, varsayılan koşum) · `session_record::tests::gercek_kayitta_donus_bayt_kaybi_yaratmaz` (`#[ignore]`, `--ignored` ile gerçek kayıtta koşuldu) | Yarım satır (`c,3`) eski dosyada kalmaz, yeni dosyaya `carry` olarak geçer ve `c,3,4` tek satır olur; eski künye `complete:true` + dosyadan hesaplanan sha; gerçek 33 409 satırlık kaydın üç bölüte kesilip birleştirilmesi orijinalle **birebir** aynı, satır toplamı eşit |
| **Ardışık tetikte tekrar açma** | Rust `session_record::tests::ardisik_tetikler_kaydi_tekrar_acar_ve_zincir_kurar` | Üç ardışık `rotate` dört AYRI dosya açar, her kesilen dosya `\n` ile biter, `previousSegment` zinciri + `segmentIndex 1→4` + `sessionRows` birikir |
| **Tavan zorla kesme** (bulgu yokken) | Rust `session_record::tests::tavan_kesimi_bulgu_yokken_de_satir_sinirinda_boler` · JS `segmentRotate.test.js` “TAVAN dolunca bulgu olmasa da dönüş başlar (trigger YOK, forced)” · `segmentTrigger.test.js` “tavan dolunca bulgu olmasa da keser (forced, trigger yok)” | Süre kararı `segmentTrigger`ta (`maxSegmentMs`), kesim Rust'ta: `rotate("tavan 180 s", None)` çağrısı satır sınırında keser, `trigger = null` künyeye yazılır, yeni bölüt aynı `sessionId` ile açılır; panel yolu (`segmentRotate`) komutu **tek kez** ve `{reason:"tavan …", trigger:null}` ile çağırır |
| **Süreklilik** (ızgara/defter sıfırlanmaz) | `segmentContinuity.test.js` “dönüşten sonra plan AYNI hücre boyu ve tabanı verir” · “aynı cisim dönüşten sonra da AYNI kimliği taşır (yeni sayılmaz)” · “TAVAN dönüşü de defteri sıfırlamaz (kimlik zinciri sürer)” · “maybeRotateRecording yalnız dönüş modülünü çağırır” · `segmentRotate.test.js` “dönüşten sonra AYNI cisim ikinci kez tetiklemez” | Üretim `planLiveGrid` dönüşten sonra aynı `cellM`/`origin`/`gridRes` verir (dondurma korunur); üretim defteri aynı cismi `added:0 · refreshed:1` ile AYNI kimlikte tutar (yeni kimlik doğmaz); panelin dönüş gövdesinde `resetDetectionLedger`/`emptySurface`/`planLiveGrid`/`liveSegmenter.reset` **yok** |

Not (dürüstlük): Rust **süre saymaz** — Rust yalnız “şimdi kes” komutunu satır sınırında uygular; 180 s kararı UI politikasındadır (`SEGMENT_POLICY_DEFAULTS.maxSegmentMs`). İki tarafın birleşimi iki test grubuyla kanıtlıdır, tek bir uçtan uca canlı oturum testiyle DEĞİL.

### Test adı → kod yeri (grep ile doğrulandı; beyan değil)

| Test adı | Kod yeri |
|---|---|
| `bolut_donusu_satir_sinirinda_keser_ve_carry_tasir` | `src-tauri/src/session_record.rs:2005` |
| `ardisik_tetikler_kaydi_tekrar_acar_ve_zincir_kurar` | `src-tauri/src/session_record.rs:2052` |
| `tavan_kesimi_bulgu_yokken_de_satir_sinirinda_boler` | `src-tauri/src/session_record.rs:2086` |
| `donus_kayit_yokken_hata_doner` | `src-tauri/src/session_record.rs:2116` |
| `donus_bayt_kaybi_yaratmaz_her_zaman` (hermetic, VARSAYILAN koşumda geçer) | `src-tauri/src/session_record.rs:2133` |
| `gercek_kayitta_donus_bayt_kaybi_yaratmaz` (`#[ignore]`; `--ignored` ile açıkça koşuldu, geçti) | `src-tauri/src/session_record.rs:2196` |
| “TAVAN dolunca bulgu olmasa da dönüş başlar (trigger YOK, forced)” | `ui/live/__tests__/segmentRotate.test.js` |
| “dönüşten sonra AYNI cisim ikinci kez tetiklemez” | `ui/live/__tests__/segmentRotate.test.js` |
| “tavan dolunca bulgu olmasa da keser (forced, trigger yok)” | `ui/live/__tests__/segmentTrigger.test.js` |
| “min süre dolmadan gelen bulgu BLOKE edilir” | `ui/live/__tests__/segmentTrigger.test.js` |
| “kimliği yenilenen AYNI cisim bastırılır, uzak cisim bastırılmaz” | `ui/live/__tests__/segmentTrigger.test.js` |
| “dönüşten sonra plan AYNI hücre boyu ve tabanı verir” | `ui/live/__tests__/segmentContinuity.test.js` |
| “aynı cisim dönüşten sonra da AYNI kimliği taşır (yeni sayılmaz)” | `ui/live/__tests__/segmentContinuity.test.js` |
| “TAVAN dönüşü de defteri sıfırlamaz (kimlik zinciri sürer)” | `ui/live/__tests__/segmentContinuity.test.js` |
| “maybeRotateRecording yalnız dönüş modülünü çağırır” | `ui/live/__tests__/segmentContinuity.test.js` |
| Kural + gerçek dosya kesimi testleri (16) | `scripts/recordingSegmentProbe.test.js` |

Bu adların hepsi repo içinde dosya+ad olarak bulundu (`grep -F`) ve taze koşumda geçti: varsayılan Rust koşumunda 5/5 `... ok` (+1 `#[ignore]` açık koşumda `... ok`), JS adlı grup 25/25.

### Boş / tautolojik / skip / ignore denetimi (bu tur, tam envanter)

Taze `npm run test:js`: **6 425 geçti · 76 atlandı (6 501)**. 76 atlanan testin tamamı vitest JSON raporundan tek tek çıkarıldı; mekanizma dağılımı: **10 `describe.runIf`/`it.runIf` · 51 `describe.skipIf` · 3 `it.skipIf` · 12 koşullu describe (`X ? describe : describe.skip`)**. Hepsi opt-in ölçüm/sonda testi (gerçek kayıt/arşiv + env kapısı); hiçbiri üretim davranış testi değil ve hiçbiri bu raporda "geçti" diye anılan testlerden değil.

**JS atlanan envanteri (76 test · 71 dosya):**

| dosya | test adı | mekanizma | env kapısı | neden atlandı |
|---|---|---|---|---|
| `scripts/arrivalGapProbe.test.js` | arrivalGapProbe — gerçek kayıt gerçek kayıtlarda boşluk dağılımını ölçer ve raporu yazar | runIf | `VOTEX_ARRIVAL_GAP_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/buildUpCadenceProbe.test.js` | gerçek kayıtlarla kadans ölçümü mevcut kayıtları ölçer ve rapor yazar | skipIf | `VOTEX_BUILD_UP_CADENCE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/buildUpProbe.test.js` | gerçek kayıtta buildUp önerisi tüm kayıtları tarar, öneri sayısını ve raporu yazar | skipIf | `VOTEX_BUILD_UP_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/buildUpReplayProbe.test.js` | replay — gerçek kayıt koşumu kayıtları iki replay setinde ölçer ve raporu yazar | skipIf | `VOTEX_BUILD_UP_REPLAY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/buildUpShadowMatrix.test.js` | gölge matris — gerçek kayıt koşumu adayları ekrana çizmeden ölçer ve raporu yazar | skipIf | `VOTEX_BUILD_UP_SHADOW_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/buildUpStabilityPolicyProbe.test.js` | politika matrisi — gerçek kayıt koşumu tüm politikaları aynı replay dizilerinde ölçer ve raporu yazar | skipIf | `VOTEX_BUILD_UP_POLICY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/calibrationDriftProbe.test.js` | kalibrasyon kayması — gerçek kimlik koşumu gerçek oturumları ölçer, sentetik eşik/kayma kararlarını yazar | skipIf | `VOTEX_DRIFT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/clockArrivalProbe.test.js` | clockArrivalProbe — gerçek kayıt gerçek kayıtlarda saat sapmasını ölçer ve raporu yazar | runIf | `VOTEX_CLOCK_ARRIVAL_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/csvDatCompare.test.js` | gerçek .dat dosyaları — CSV kontrol varyantları dört varyantı ve vekil z-skorunu ölçer, raporu yazar | skipIf | `VOTEX_DAT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/focusWindowProbe.test.js` | P2 — gerçek kayıt koşumu pencereyi üretim zincirinden kurar ve raporu yazar | skipIf | `VOTEX_FOCUS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/focusWindowProbe.test.js` | P2 — pay/asgari süpürmesi (gerçek kayıtlar) tüm adayları koşar ve süpürme raporunu yazar | skipIf | `VOTEX_FOCUS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/framingCoverageProbe.test.js` | 3B kadraj kapsaması (opt-in) kayıt / canlı / hibrit / CSV: cihaz ve objeler kadrajda mı? | koşullu describe | `VOTEX_FRAMING_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveAnalysisBudgetProbe.test.js` | analiz bütçesi — gerçek kayıt koşumu ölçülen maliyetlerden bütçe aralığını hesaplayıp raporu yazar | skipIf | `VOTEX_BUDGET_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveAnalysisChurnProbe.test.js` | canlı tur kayması — gerçek kayıt koşumu kaydı büyüyen canlı akış gibi besler, tur tablosunu ve raporu yazar | skipIf | `VOTEX_LIVE_CHURN_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveAreaAudit.test.js` | canlı alan — gerçek kayıt kayıt künyesi, 2B, radar ve nokta bulutu AYNI alanı gösterir | skipIf | `VOTEX_LIVE_AREA_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveAutoAnalyzeCadenceProbe.test.js` | analiz ritmi — gerçek kayıt koşumu aday aralıkları ölçer ve raporu yazar | skipIf | `VOTEX_CADENCE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveBodyGeometryProbe.test.js` | gövde geometrisi sondası — gerçek kayıtlar gerçek kayıtlarda ölçüm üretir | skipIf | `VOTEX_BODY_GEOMETRY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveBriefSample.test.js` | liveBriefSample gerçek kayıttan özet üretir | runIf | `VOTEX_BRIEF_SAMPLE` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveChurnCadenceProbe.test.js` | analiz churn'ü — gerçek kayıt koşumu seçenek aralıklarını ölçer, havuz özetini ve raporu yazar | skipIf | `VOTEX_ANALYSIS_CHURN_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveContentFramingProbe.test.js` | CANLI 3D içerik kadrajı (opt-in) çizilen tüm öğeler (yüzey · cihaz · gövdeler · prob) kadrajda mı? | koşullu describe | `VOTEX_LIVE_CONTENT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveContentFramingProbe.test.js` | CANLI 3D içerik kadrajı (opt-in) kadraj sözleşmesi: tek aykırı · küçülme · kilit çözülme (opt-in) | koşullu describe | `VOTEX_LIVE_CONTENT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveCsvCompare.test.js` | canlı vs CSV — aynı kayıt iki hattı aynı kayıtlarda ölçer ve raporu yazar | skipIf | `VOTEX_LIVE_CSV_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveDepthBandProbe.test.js` | derinlik bandı sondası — gerçek kayıtlar gerçek kayıtlarda derinlik bandı kökeni ölçümü üretir | skipIf | `VOTEX_DEPTH_BAND_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveDepthUnitProbe.test.js` | derinlik birimi sondası — gerçek kayıtlar gerçek kayıtlarda iddia ölçümü üretir | skipIf | `VOTEX_DEPTH_UNIT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveDetectionCountProbe.test.js` | tespit sayısı — gerçek kayıt koşumu düzenekleri ölçer ve raporu yazar | skipIf | `VOTEX_DETECTION_COUNT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveDwellProbe.test.js` | gerçek kayıt süpürmesi (opt-in) üç kayıtta pencereleri koşar ve raporu yazar | runIf | `VOTEX_DWELL_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveFieldProbe.test.js` | liveFieldProbe gerçek kayıtta field alanları dolar | runIf | `VOTEX_LIVE_FIELD_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveGridResetProbe.test.js` | kafes sıfırlama — gerçek kayıt koşumu sayaçları ölçer, raporu yazar: büyümede 0, geçişte 1 | skipIf | `VOTEX_GRID_RESET_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveGridStabilityProbe.test.js` | canlı ızgara adayları — gerçek kayıt koşumu kayıtları üç adayla ölçer | skipIf | `VOTEX_GRID_STABILITY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveGrowthCostProbe.test.js` | bağlantı süresi maliyet ölçümü — gerçek kayıt koşumu her turda satır/kopya/yeniden hesap ölçer ve raporu yazar | skipIf | `VOTEX_GROWTH_COST_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveLatencyProbe.test.js` | canlı gecikme bütçesi — gerçek kayıt koşumu aşamaları gerçek hattan ölçer, tabloyu ve raporu yazar | skipIf | `VOTEX_LIVE_LATENCY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveLedgerIdentityProbe.test.js` | defter eşleştirmesi — gerçek kayıt koşumu adayları ölçer, havuz özetini ve raporu yazar | skipIf | `VOTEX_LEDGER_IDENTITY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveLockDriftProbe.test.js` | kilit kayma telafisi — gerçek kayıt koşumu öncesi/sonrası bırakma + yanlış birleştirmeyi ölçer ve raporu yazar | skipIf | `VOTEX_LOCK_DRIFT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveMergeProbe.test.js` | nokta birleştirme sondası — gerçek kayıtlar gerçek kayıtlarda birleştirme ölçümü üretir | skipIf | `VOTEX_MERGE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveMotionModelProbe.test.js` | hareket modeli — gerçek kayıt koşumu model dağılımını ve sentetik doğrulamayı ölçüp raporu yazar | skipIf | `VOTEX_MOTION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/livePointCapProbe.test.js` | nokta sabitleme — gerçek kayıt koşumu adayları ölçer, raporu yazar ve son aday üretim tavanıdır | skipIf | `VOTEX_POINT_CAP_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/livePositionProbe.test.js` | konum kaynağı ölçümü (gerçek kayıt) kayıtlı çift neden reddediliyor + başka kanal var mı | it.skipIf | `VOTEX_LIVE_POSITION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveRecordingPlayableControl.test.js` | kayıt oynatılabilirlik kontrolü cihaz-ble-20261121-133655-811.bin Oynat kapısını açar | skipIf | `VOTEX_RECORDING_CONTROL` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz + APPDATA yok |
| `scripts/liveRecordingPlayableControl.test.js` | kayıt oynatılabilirlik kontrolü cihaz-ble-20261121-140359-439.bin Oynat kapısını açar | skipIf | `VOTEX_RECORDING_CONTROL` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz + APPDATA yok |
| `scripts/liveReplayVisibilityProbe.test.js` | gerçek kayıt — oynatma görünürlüğü ardışık karelerde yüzey, tespit ve radar noktaları sıfıra düşmez | skipIf | `VOTEX_LIVE_VISIBILITY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz + sabit kayıt dosyası yok |
| `scripts/liveReplayVisibilityProbe.test.js` | gerçek kayıt — oynatma görünürlüğü ince iz (10,82 × 1,97 m) karelerinde de nokta/eko sıfıra düşmez | skipIf | `VOTEX_LIVE_VISIBILITY_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz + sabit kayıt dosyası yok |
| `scripts/liveRetentionAudit.test.js` | radar izi ömrü — gerçek kayıt ve ince iz gerçek kayıtta pencere büyütmesi eko sayısını ve derinliği bozmuyor | skipIf | `VOTEX_LIVE_RETENTION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz + sabit kayıt dosyası yok |
| `scripts/liveRetentionAudit.test.js` | radar izi ömrü — gerçek kayıt ve ince iz ince izde pencere büyütmesi eko sayısını ve derinliği bozmuyor | skipIf | `VOTEX_LIVE_RETENTION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz + sabit kayıt dosyası yok |
| `scripts/liveSaturationProbe.test.js` | doygunluk — gerçek kayıt koşumu kayıtları ölçer, eşik ızgarasını ve raporu yazar | skipIf | `VOTEX_SATURATION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveStepGridProbe.test.js` | canlı harita — metraj/adım ızgarası (gerçek kayıt) operatör metrajıyla harita kuruluyor mu | it.skipIf | `VOTEX_LIVE_STEPGRID_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveStepGridShapeProbe.test.js` | sıra ızgarası biçimi — gerçek kayıt koşumu üç adayı ölçer ve raporu yazar | skipIf | `VOTEX_STEP_SHAPE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveStepGridSignalProbe.test.js` | adım ızgarası sinyali — gerçek kayıt koşumu kayıtları iki sinyalle üretim zincirinden geçirir ve raporu yazar | skipIf | `VOTEX_STEP_GRID_SIGNAL_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveSurfaceSplitProbe.test.js` | gerçek kayıtlarda ölçüm (opt-in) koşum + rapor | runIf | `VOTEX_SURFACE_SPLIT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveTargetPositionProbe.test.js` | gerçek kayıt süpürmesi (opt-in) üç kayıtta konum kestirimini ölçer ve raporu yazar | runIf | `VOTEX_POSITION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/liveTrackProbe.test.js` | gerçek kayıt süpürmesi (opt-in) üç modda ölçer ve önce/sonra raporunu yazar | runIf | `VOTEX_TRACK_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/metalRepeatProbe.test.js` | metalRepeatProbe — gerçek arşiv (opt-in) kayıtları koşar, raporu yazar ve sayıları basar | skipIf | `VOTEX_METAL_REPEAT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/offlineConsensusProbe.test.js` | iki dedektör uzlaşması — çevrimdışı ölçüm bilinen çiftleri üretim yolundan geçirir, CPU bütçesini ve sınırları yazar | skipIf | `VOTEX_OFFLINE_CONSENSUS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/patternBadgeRateProbe.test.js` | desen rozeti — gerçek kayıt oynatımı kaydı panelin oynatma yolundan geçirir, rozet oranını ve raporu yazar | skipIf | `VOTEX_PATTERN_BADGE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/patternRepeatProbe.test.js` | P4 — gerçek kayıt koşumu artımlı turlarda üretim desen izleyicisini koşar ve raporu yazar | skipIf | `VOTEX_PATTERN_REPEAT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/poseAxisProbe.test.js` | gerçek kayıt koşumu kayıtları ölçer ve raporu yazar | runIf | `VOTEX_POSE_AXIS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/preciousSpreadProbe.test.js` | gerçek kayıtlar (opt-in) kayıtları ölçer ve raporu yazar | it.skipIf | `VOTEX_PRECIOUS_SPREAD_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/preciousThresholdProbe.test.js` | gerçek arşiv koşumu (opt-in) metal kaydı ve ayrışma tablosu üretir; eşik DEĞİŞMEZ | skipIf | `VOTEX_PRECIOUS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/radarFocusProbe.test.js` | radar odak sondası — opt-in koşum gerçek kayıtlarla raporu yazar (reports/canli-sinyal/radar-odak.md) | koşullu describe | `VOTEX_RADAR_FOCUS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/radarFramingProbe.test.js` | 3B RADAR kadraj kapsaması (opt-in) derinlik hücreleri, tespitler ve cihaz izi aynı kadrajda mı? | koşullu describe | `VOTEX_RADAR_FRAMING_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingLiveGapProbe.test.js` | recordingLiveGapProbe — gerçek kayıtlar (opt-in) her kaydın öneklerini ve tamamını aynı planla analiz eder, raporu yazar | koşullu describe | `VOTEX_RECORDING_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingPassCountProbe.test.js` | recordingPassCountProbe — kaç tur (opt-in) süreden türeyen canlı turu, önek tepesini ve tur süpürmesini ölçer | koşullu describe | `VOTEX_PASS_COUNT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingPassMergeProbe.test.js` | recordingPassMergeProbe — gerçek kayıtlar (opt-in) tur süpürmesinde defterli ve birleşimsiz görünür yapıyı ölçer, raporu yazar | koşullu describe | `VOTEX_PASS_MERGE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingPlacementProbe.test.js` | kayıt 3B yerleşimi (opt-in ölçüm) tespit ve cihaz izi aynı sahnede nerede duruyor? | koşullu describe | `VOTEX_PLACEMENT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingProgressiveVerdictProbe.test.js` | recordingProgressiveVerdictProbe — gerçek kayıtlar (opt-in) önek tepesini ve tur sayısını hüküm düzeyinde ölçer, raporu yazar | koşullu describe | `VOTEX_RECORDING_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingScoreProbe.test.js` | recordingScoreProbe — gerçek kayıt koşumu (opt-in) en yeni kayıtlarda puanlama raporunu yazar; annotation yoksa ölçülemedi der | skipIf | `VOTEX_RECORDING_SCORE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingSegmentProbe.test.js` | gerçek kayıtlarda ölçüm bölütleme adaylarını ölçer ve raporu yazar | runIf | `VOTEX_SEGMENT_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/recordingSensitivityProbe.test.js` | recordingSensitivityProbe — gerçek kayıtlar (opt-in) her aday hassasiyette tespit/kademe/güven dağılımını ölçer ve raporu yazar | koşullu describe | `VOTEX_RECORDING_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/scanPassSignalProbe.test.js` | P0 — gerçek kayıt koşumu kayıtları üç sinyalle ölçer ve raporu yazar | skipIf | `VOTEX_SCAN_PASS_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/sensorDirectionProbe.test.js` | sensör yönü sondası — opt-in koşum gerçek tabloları yazar (reports/canli-sinyal/yon-tersligi.md) | koşullu describe | `VOTEX_SENSOR_DIRECTION_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/spatialGateProbe.test.js` | mekânsal kapı — kural adayları 4 kayıt × 4 hücre boyu · gerçek vs karıştırılmış kontrol sayımı | skipIf | `VOTEX_SPATIAL_GATE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/structureMergeProbe.test.js` | birleşik boşluk — gerçek kayıt ölçümü kayıtları üretim zincirinden geçirir ve kontrolle birlikte raporlar | skipIf | `VOTEX_STRUCTURE_MERGE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/structureMergeThresholdProbe.test.js` | birleşme eşikleri — gerçek kayıt süpürmesi kayıtları üretim zincirinden geçirir, gerçek ↔ kontrol süpürmesini raporlar | skipIf | `VOTEX_STRUCTURE_MERGE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/tiltRangeProbe.test.js` | eğim → menzil — gerçek kayıt koşumu kayıtları ölçer, raporu yazar; model üretime alınmamış kalır | skipIf | `VOTEX_TILT_RANGE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/trackGapSmoothingProbe.test.js` | iz boşluğu ölçümü sentetik doğrulamayı koşar ve raporu yazar | skipIf | `VOTEX_TRAIL_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `scripts/updateNegativePostflight.test.js` | izole negatif postflight normal, boş paket, kilitli ve klasör hedef senaryolarını geçer | skipIf | `VOTEX_UPDATE_NEGATIVE_AUDIT` | opt-in gerçek kayıt/arşiv ölçümü — env değişkeni verilmeden koşmaz |
| `ui/konum/__tests__/localizer.test.js` | gerçek kayıt — yerelleştirme üretim veri yolundan geçer; kestirim, belirsizlik ve çerçeve raporlanır | skipIf | `VOTEX_LIVE_LOCALIZER_AUDIT` (+`VOTEX_RECORDING`) | opt-in gerçek kayıt ölçümü — env verilmeden ve `RECORDING` dosyası bulunmadan koşmaz |

**Rust ignored envanteri (13):**

| test adı | dosya | gerekçe |
|---|---|---|
| `archive_green_lines_are_measured` | `src-tauri/src/green_line_audit.rs:133` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `archive_metal_class_is_stable_across_tunnel_gate` | `src-tauri/src/structures/archive_audit.rs:50` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `archive_reanalysis_reports_remaining_tunnel_claims` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `chamber_wall_ring_features_separate` | `src-tauri/src/structures/archive_audit.rs:521` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `chamber_wall_ring_size_matched_z` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `labeled_structure_decisions_separate_measured_evidence` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `ridge_cue_budget_grows_with_measured_gain` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `ridge_cue_tuning_against_planted_structures` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `ridge_cues_over_produce_tunnels` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `wall_cue_detection_coverage` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `wall_ring_support_separates_chambers_from_random_positions` | `src-tauri/src/structures/archive_audit.rs:281` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `wall_ring_support_separates_tunnels_from_random_positions` | `src-tauri/src/structures/archive_audit.rs` | arşiv görüntüleri gerekir (`VOTEX_ARCHIVE_DIR`); bu işle ilgisiz mevcut test |
| `gercek_kayitta_donus_bayt_kaybi_yaratmaz` | `src-tauri/src/session_record.rs:2196` | gerçek .bin gerekir; `--ignored` ile açıkça koşuldu → 1 passed · 0 failed (cihaz-ble-20261208-095924-951.bin) |

**Kesişim kanıtı:** Raporun "geçti" dediği 14 ad (5 varsayılan Rust + 9 JS başlığı) yukarıdaki 76 JS skip ve 13 Rust ignore listelerinin hiçbirinde YOK. Tek bilinçli istisna `gercek_kayitta_donus_bayt_kaybi_yaratmaz`: rapor onu "varsayılanda ignored · açık koşumda 1 passed" diye yazıyor ve açık koşum dosya adıyla kanıtlı. `scripts/recordingSegmentProbe.test.js`te atlanan tek test opt-in ölçüm testidir ("bölütleme adaylarını ölçer ve raporu yazar"); 15 kural testi her koşumda çalışır, `VOTEX_SEGMENT_AUDIT=1` ile dosya 16/16 geçer.

**Tautoloji denetimi (iddia ↔ assert):** tavan testi `trigger == None` + `segment_index == 2` + eski dosya içeriği; ardışık tetik testi 4 ayrı dosya + `previousSegment` zinciri + `sessionRows`; hermetic bayt testi `rebuilt == original` + `mid_line_rotates >= 1` + satır toplamı; süreklilik testleri `cellM/origin/gridRes` eşitliği + `added:0` + kimlik eşitliği; bastırma `suppressed == 1`; min-süre `blockedByMin == 1`; panel testi `liveRotator.tick(` çağrısı + yasak sıfırlama çağrılarının yokluğu. Boş ya da `expect(true)` testi yok.

### Ölçülen kapılar (bu tur, sıfırdan)

| Kontrol | Komut | Sonuç |
|---|---|---|
| Rust lib | `cargo test --manifest-path src-tauri/Cargo.toml --lib` | **505 passed · 0 failed · 13 ignored** (11,11 s) |
| JS tümü | `npm run test:js` (exit 0) | **535 dosya geçti · 24 dosya atlandı (559)**; **6 425 test geçti · 76 atlandı (6 501)**; 41,22 s |
| Derleme | `npm run build` (exit 0) | ✓ built in 7,67 s |
| Sonda (kural) | `npx vitest run scripts/recordingSegmentProbe.test.js` | **15 passed · 1 skipped** |
| Sonda (audit) | `VOTEX_SEGMENT_AUDIT=1 npx vitest run scripts/recordingSegmentProbe.test.js` | **16 passed (16)**, 19,12 s (testler 17,11 s) |
| Rust gerçek kayıt (açık) | `cargo test --lib gercek_kayitta -- --ignored` | **1 passed · 0 failed**, `…095924-951.bin` |
| Boşluk | `git diff --check` | temiz (exit 0) |

### Bu turda DOĞRULANMAYAN

- **Metal 0 · oda 0**: bu üç kayıtta tetik hiç doğmadı — kapılar testlerle çalışıyor, saha verisiyle doğrulanmadı.
- **Canlı cihazla uçtan uca bölüt dönüşü**: dört senaryo (satır bütünlüğü · ardışık tetik · tavan · süreklilik) ayrı ayrı otomatik testlerle kanıtlı; ama tek bir CANLI BLE oturumunda uçtan uca koşulmadı (Rust `rotate` gerçek dosyada, sonda gerçek dosyada).
- **Kütüphane gruplaması, elle "bölütü kapat" düğmesi, vaka iliştirme, saha A/B**: yapılmadı (§8).
- Commit, push, PR, `npm run ship` **yapılmadı**; değişiklikler çalışma ağacında.
