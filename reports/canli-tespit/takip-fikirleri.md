# Canlı tespit hattı — takip fikirleri planı ve durum

Kaynak: 2026-12-03 oturumunda değere göre sıralanan 14 fikir. Kural: bir madde
ancak **ölçülen kanıtla** "tamam" işaretlenir; ölçülemeyen sayı yazılmaz, sınır
açıkça yazılır. Sıra değiştirilmez — sıradaki ilk açık madde uygulanır.

## Durum

| # | Madde | Durum | Kanıt / bekleme sebebi |
| --- | --- | --- | --- |
| 1 | Kayıt üzerinde annotation tabanlı puanlama | **TAMAM (0.4.773)** | `ui/recording/recordingScore.js` + 19 test; sonda 10 test (9 geçti, 1 opt-in); hedefli 28; tam paket 5 737/65/0; gerçek 2 kayıtta annotation yok → doğruluk **ölçülemedi**. Rapor: `reports/kayit-analizi/puanlama-kosumu.md`. |
| 2 | İz başına görünürlük durum makinesi | **TAMAM (0.4.774)** | `ui/live/trackVisibility.js`: `seen/occluded/out_of_frame/lost`; `analyzeLiveCells` her ize `visibility` damgalar + `visibility`/`visibilityText` döner; CANLI 3D rozeti etiketi buradan okur (`staleLabel` geriye dönük `STALE_DETECTION_NOTE`e düşer). Hedefli 5 dosya **160 test**; tam paket **5 754 geçti · 65 atlandı · 0 hata**; build + diff-check temiz. |
| 3 | Küresel veri ilişkilendirme + iz birleştirme/ayırma | **KOD TAMAM · ÜRETİMDE DEĞİL (0.4.776)** | `ui/live/globalAssign.js` (en çok eşleşme + en büyük örtüşme) + 6 test duruyor; **üretim 0.4.775'te küresel atamaya geçmişti, operatör kararıyla 0.4.776'da AÇGÖZLÜ örtüşmeye geri alındı**. Ölçüm (kesişen tespitlerin yoğun olduğu kayıtlar): 769 **3/3 kayıp ≤1 hücre**, 470 **15 kayıp (4 ≤1 hücre)** → churn **7 = 7** ve **40 = 40**, kimlik kaybı **3** ve **15** değişmedi; havuz **63 karşılaştırma · 33 ekle/26 çek = 59 = 59**, kimlik kaybı 23. Küresel aday yalnız A/B ölçümünde (`korunan` = üretim açgözlü, `kuresel` = aday); churn/kimlik kaybı gerçekten düşmeden üretime alınmaz. |
| 4 | Annotation ↔ kare zaman kayması kestirici | **BEKLEMEDE (kullanıcı girdisi)** | Madde 1'in altyapısı hazır; ölçüm için operatörün etiketlediği bir oturum (annotation dosyası) gerekir. |
| 5 | Taşıma-duyarlı tazelik (link sağlığı) | **TAMAM (0.4.776)** | `ui/live/linkFreshness.js` + 7 test; `liveAnalysisNoteText`/`analyzeLiveCells` link damgası; panel `renderStatus` link olayında da notu basar (kopuk → `bağlantı koptu`, sessiz → `cihaz sessiz (N sn)`); taze/eksik link satırı DEĞİŞTİRMEZ. Hedefli 152 test (linkFreshness 7 · liveAnalysis 29 · livePanel 101 · diğer 15); rapor `reports/canli-sinyal/tasima-tazelik.md`. |
| 6 | Uçtan uca gecikme bütçesi | **TAMAM (0.4.777)** | `ui/live/latencyBudget.js` (5 aşama + 360 ms toplam) · `liveFeed` yakalama · `liveAnalysis` defter/tespit/not · `livePanel` render + ölçüm · `scripts/liveLatencyProbe.mjs|test.js`. 3 gerçek kayıt × 20 tur: medyan **2,2 / 0 / 8,3 / 0 / 10,2 → toplam 20,7 ms**; en kötü tur **15,6 / 1,3 / 71,5 / 0,2 / 83,9**; bütçe en kötü ×2 pay (5 ms taban) → **360 ms**; hiçbir aşama/kayıt bütçeyi AŞMADI, darboğaz `render`. Hedefli **7 test** (6 + 1 opt-in), rapor `reports/canli-sinyal/gecikme-butcesi.md`. SINIR: tur simülasyonu; BLE/donanım, DOM/GPU ölçülmedi. |
| 7 | Operatör etiketleme → değerlendirme kümesi | **BEKLEMEDE (kullanıcı girdisi)** | Madde 1'in gerçek sayı üretmesi için operatörün bir oturumu işaretlemesi gerekir (annotation dosyası). Etiket uydurulmaz; kayıtların kendi tespitleri "ground truth" sayılmaz. |
| 8 | Sınıfa özgü hareket modeli (IMM) | **TAMAM (0.4.778)** | `ui/live/liveMotionModel.js` iki model (duran · hareketli), sınıfa özgü geçiş/süreç (`metal` hareket etmeye yatkın · `boşluk` durağan), tur başına hız (`m/tur` · `birim/tur`, `m/s` değil). `livePositionEstimate` her kestirime `motion` alanı ekler; panel satırı/özeti `liveMotionRowText`ten okur. Sentetik (üretim yolu): metal/boşluk düz çizgi **0,8 m/tur · hata 0**; gürültülü sabit nokta **duran · 0,01 m/tur · hata 0,01**. Gerçek 3 kayıt × 30 tur: **85 iz · 33 hareketli / 52 duran · 39 metal / 46 boşluk · hız medyan 0,52 m/tur · model değişimi 6** (dağılım; ground truth YOK). Hedefli **6 test** (5 modül + 1 konum entegrasyonu) + opt-in 1; rapor `reports/canli-sinyal/hareket-modeli.md`. SINIR: saha hareket etiketi olmadığı için doğruluk hükmü verilmez; hız saniye değil tur başına. |
| 9 | Duyarlı analiz bütçesi | **TAMAM (0.4.779)** | `ui/live/analysisBudget.js`: eş zamanlı analiz duvar saatinin en fazla **%5**'ini kullanır; sonraki aralık `max(seçilen, ceil(maliyet / %5))`, üst sınır 10 s. Maliyet yoksa seçilen aralık AYNEN kalır; seçilenin altına inmez, elle 🔎 analizi sınırlanmaz. `livePanel.runLiveAnalysis` turun toplam süresini ölçer, `maybeAutoAnalyze` bütçeyi `shouldAutoAnalyze.minIntervalMs`e verir. Hedefli **7 test** (6 modül + 1 panel entegrasyonu). Gerçek 3 kayıt × 30 tur: **90 tur · maliyet medyan 5,65 ms · p90 37,4 ms · en yüksek 56 ms**; 1 s seçiminde bütçe medyan **1 s**, p90 **1 s**, **6/90** tur uzatıldı; 2,5 s ve 5 s'de **0/90**. Sonda `scripts/liveAnalysisBudgetProbe.mjs` (+ opt-in test). Rapor `reports/canli-sinyal/analiz-butcesi.md`. SINIR: zamanlayıcı koşumu değil (maliyetler ölçülür, aralık hesaplanır; 30 tur = 7,5 s), ground truth/BLE/operatör etkileşimi yok. |
| 10 | Kalibrasyon kayması denetimi | **TAMAM (0.4.781)** | `ui/live/calibrationDrift.js`: referans (önceki kabul edilen kalibrasyon) + artık (yeni ölçüm − referans) TEK yerde; göreli kayma `(yeni − referans)/referans`, eşik **%5**, iki eksenin en büyüğü kararı verir. Referans yoksa kayma HESAPLANMAZ (ilk kabul edilen ölçüm taban olur); sütun eşlemesi/işaret değişirse `incompatible`; yeni ölçüm yoksa `no-measurement`. `livePanel.positionCalibrationText` kimlik ölçümünden sonra denetimi koşar ve satırı sonuca ekler. Hedefli **7 test** (6 modül + 1 kaynak bağlantısı) + opt-in 1. Gerçek kimlik oturumu **11**, kabul edilen kalibrasyon **0** → gerçek saha kayma sıklığı **ölçülemedi** (3 X penceresi 0 satır, 3 Y penceresi 17–23 satır, 5 eksen ayrışmadı; "0 kayma" yazılmadı). Sentetik bilinen kaydırma + gürültü: 200/200 kabul, X p95 **%0,1**, Y p95 **%0,1**; +5,1% → `drift`, +4/+3 ve −4/−3 → `stable`, sütun/işaret → `incompatible`. Sonda `scripts/calibrationDriftProbe.mjs` (+ opt-in test). Rapor `reports/canli-sinyal/kalibrasyon-kaymasi.md`. SINIR: ground truth yok, eşik sentetik tasarım payı; BLE/operatör etkileşimi simüle edilmedi. |
| 11 | İkinci bakış açısı / üçgenleme | BEKLEMEDE (donanım) | İkinci kalibre kamera/derinlik sensörü gerekir; yazılımla uydurulmaz. |
| 12 | İki dedektör uzlaşması | **TAMAM (0.4.782)** | `ui/hybrid/offlineConsensus.js`: üretim `crossValidate` + `findConsensusDetections` yolunu ÇEVRİMDIŞI doğrular (canlı motora bağlanmaz — CPU bütçesi çelişkisi bu ayrımla çözülür). Her durumda iki dedektör listesi → uyumlu eşleşmeler → konsensüs → beklenen tespitlerle tip + 1,5 m yarıçapla bire bir; TP/FP/FN, precision/recall/F1, geçti/kaldı. Toplam çift `OFFLINE_CONSENSUS_MAX_PAIRS` = 20.000'i aşarsa ÇALIŞMAZ; süre `OFFLINE_CONSENSUS_BUDGET_MS` = 50 ms'i aşarsa sonuç yazılır ama `overBudget` işaretlenir. Gerçek/bilinen 3 çift durumu × üretim yolu: **19.894 / 20.000 çift · 146 TP · 0 FP · 0 FN · CPU 13,47 / 50 ms (Node, sentetik girdi) · 3/3 geçti**; FP/FN/tip uyuşmazlığı birim testlerle. Hedefli **7 modül + 3 kaynak bağlantısı = 10 test** + opt-in 1 sonda. Sonda `scripts/offlineConsensusProbe.mjs` (+ opt-in test). Rapor `reports/canli-sinyal/offline-konsensus.md`. SINIR: beklenen çiftler sentetik bilinen tasarım; gerçek dedektör çıktısı/saha doğruluğu ölçülmedi; CPU Node'da ölçüldü, tarayıcı/worker/canlı tur değil; canlı `hybridEngine` değişmedi. |
| 13 | Boşluklar arası iz yumuşatma (replay) | **TAMAM (0.4.783)** | `ui/live/trackGapSmoothing.js`: iz geçmişi (tur başına `TRAIL_MAX_POINTS` = 120) + `bridgeTrail` — ÖLÇÜLEN iki kare arasındaki 1–2 turluk boşluk doğrusal köprülenir; boşluk sınırı (`TRAIL_MAX_GAP_PASSES` = 2) aşılırsa köprü KURULMAZ, segment bölünür (`breakBefore`). Sentetik bilinen düz çizgide (3–4. turlar ölçülmemiş) **8 düğüm · 6 ölçüm · 2 köprü · en büyük hata 0**; 5 turluk boşlukta **köprü 0 · kesinti 1 · segment 2**. Gerçek 3 kayıt × 30 tur: **6 iz · 85 ölçüm · 0 köprü · 0 kesinti · en uzun boşluk 1** (gerçek kayıtlarda izler kesintisiz aktı). Hedefli **10 modül testi**; rapor `reports/canli-sinyal/bindirme-izi.md`. SINIR: ground truth yok → köprünün DOĞRU cismi bağladığı ölçülmedi; köprü doğruluğu yalnız sentetik bilinen yörüngede sınandı. |
| 14 | Bindirme UX: iz izi + belirsizlik elipsi | **TAMAM (0.4.783)** | `ui/live/planOverlay.js`: 2B harita bindirmesi — köprülenmiş iz (`planTrailOverlay`, segmentler `breakBefore` ile bölünür) + belirsizlik elipsi (`planUncertaintyEllipse`: ÖLÇÜLEN `uncertainty` (m) × haritanın kendi ölçeği; kare olmayan çerçevede `rx ≠ ry`). Çizim tek yerde: `ui/ui/livePlanView.js` (`drawUncertaintyEllipse` + `drawOverlayTrail`, köprü parçaları KESİKLİ); künye satırı `planOverlayText`ten (hiçbir katman çizilmiyorsa SUSAR). Panel iz geçmişini besler (`appendTrailEstimates`), yeni tarama/temizlikte sıfırlar. Sentetik: 10×10 m kare **rx/ry 32 px**, 20×10 m çerçevede **16×32 px**, kestirim yoksa **`ok:false` · "konum kestirimi yok"**. Gerçek 3 kayıtta en güvenli kestirimin belirsizlik medyanı **0,336 · 1,044 · 1,414 m** (px ÖLÇÜLMEDİ). Hedefli **13 modül + 3 kaynak bağlantısı = 16 test**; rapor `reports/canli-sinyal/bindirme-izi.md`. SINIR: elips MODELDİR ("cisim içinde" hükmü yok, eksen-hizalı 0°); gerçek kayıtta harita ölçeği/px ve sahada doğruluk ölçülmedi. |

## Madde 2 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/trackVisibility.js`):**
- `seen` — `misses === 0` (bu tazelemede ölçüldü).
- `occluded` — taranan alan içinde, `0 < misses < eşik` (tarandı, bulunamadı).
- `out_of_frame` — son ölçülen merkez taranan çerçevenin dışında. x/z **0
  merkezli** sözleşmedir: `|x| ≤ widthM/2`, `|z| ≤ lengthM/2`.
- `lost` — `misses ≥ eşik` (izleyici/defterin kendi `retractPasses`i; yoksa
  `LEDGER_RETRACT_PASSES`).

**Ölçülen kanıt:**
- `ui/live/__tests__/trackVisibility.test.js` — 10 test: dört durum, eşik
  önceliği (`tracking.misses` → `ledger.misses`), defterin kendi penceresi,
  çerçeve yokken "kadraj dışı" iddia edilmemesi, 0 merkezli sınır + kenar payı,
  damgalama girdiyi değiştirmez, sayılar/özet.
- `ui/live/__tests__/trackVisibilityWiring.test.js` — 7 test: boş turda korunan
  iz `occluded`; x=9 → `out_of_frame`; `ledgerRetractPasses: 2` + misses 2 →
  `lost`; taze → `seen`; satır rozeti görünürlükten, durum yoksa
  `STALE_DETECTION_NOTE`; taze satırda rozet yok.
- `ui/live/__tests__/liveAnalysis.test.js` — HİBRİT eşitlik testi yeni
  `visibility` alanı çıkarılarak korundu (tespit alanları birebir aynı).
- `ui/live/__tests__/livePanel.test.js` — GERÇEK panel: korunan satırın rozeti
  artık `örtük`/`kadraj dışı` yazar (hangisi olduğu ölçülen çerçeveye bağlı;
  `görüldü` olamaz), satır metni rozeti ikinci kez taşımaz.
- Hedefli koşum: **5 dosya · 160 test geçti**. Tam paket: **5 754 geçti · 65
  atlandı · 0 hata** (466 dosya). `npm run build` temiz, `git diff --check` temiz.

**Ölçülmedi / sınır:**
- Gerçek cihazla sahada yeni durum dağılımı ölçülmedi (ekran tıklanmadı; panel
  testi gerçek DOM ama sentetik noktalarla).
- `out_of_frame` "nesne odanın dışında" kanıtı değildir; yalnız son ölçülen
  konumun taranan pencerenin dışında kaldığını söyler (harita kaydırma/pencere
  küçülmesi dâhil).
- HİBRİT listesinin `formatObjectRow` davranışı değişmedi: `staleNote` orada
  hâlâ `STALE_DETECTION_NOTE` yazar (kapsam yalnız CANLI 3D rozeti).
- Konum tahmini (predictor) kullanılmadı: durum, ölçülen son konum + defter
  `misses` + çerçeve sınırından türer — bu ölçümde ayrı bir yörünge modeli yok.
  (0.4.778'de madde 8 bunun ÜSTÜNE sınıfa özgü IMM hareket modeli ekledi;
  konum ortalaması ve görünürlük kararı DEĞİŞMEDİ.)

## Madde 3 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/globalAssign.js`):** aynı kapı (aynı kutup + kutu
örtüşmesi > 0), farklı seçim — **en çok eşleşme**, sonra **en büyük toplam
örtüşme** (`MATCH_BONUS` bir çifti bırakmayı her zaman pahalı yapar; eşleşme
sayısı açgözlüden AZ OLAMAZ). Deterministik: eşitlikte indeks küçük olan.
ÜRETİM 0.4.776'da AÇGÖZLÜ örtüşmeye geri alındı (0.4.775'te küresel atama
üretimdeydi): kesişen tespitlerin yoğun olduğu kayıtlarda (769: kayıp 3/3 ≤1 hücre;
470: 15 kayıp, 4 ≤1 hücre) küresel aday churn'ü (7=7 · 40=40) ve kimlik kaybını
(3 · 15) düşürmedi. Sonda `korunan` = üretim (açgözlü), `kuresel` = A/B adayı.

**Ölçülen kanıt:**
- `ui/live/__tests__/globalAssign.test.js` — 6 test: açgözlünün kaçırdığı ikinci
  çifti bulur (0,9+0,8 = 1,7 > 0,9+0,1), eşleşme sayısı azalmaz, sıfır/negatif
  örtüşme kenar değil, dikdörtgen (3×2 → 2 çift), eşitlikte indeks küçük,
  girdi değişmez.
- `ui/live/__tests__/liveDetectionLedger.test.js` — kesişen iki tespitte üretim
  (açgözlü) **1 çift** kurar + 1 yeni satır (küresel aday aynı geometride 2 çift
  bulur, yalnız A/B ölçümü), konumlar bu turun ölçüsünden.
- `scripts/liveLedgerIdentityProbe.test.js` — 3 güncellenen test: küresel aday
  açgözlünün kaçırdığı çifti bulur (kapı aynı, boşluk 0), kutup ayrımına uyar,
  deterministik (kopya eşleşme yok).
- **A/B gerçek kayıt ölçümü** (`VOTEX_LEDGER_IDENTITY_AUDIT=1`, 3 kayıt × 60 s
  × 250 ms): **63 karşılaştırma**; churn `korunan` (üretim açgözlü) **33 ekle /
  26 çek = 59**, `kuresel` (aday) **59** (fark yok, regresyon yok); kimlik kaybı
  **23** (≤1 hücre 10 · ≤2 hücre 13, medyan 1,61 hücre); **2 çift** adayın
  kurtardığı çift — churn/kimlik kaybı tasarrufu **ölçülmedi**.
- Tam paket: **5 764 geçti · 65 atlandı · 0 hata** (467 dosya); build + diff-check
  temiz.

**Ölçülmedi / sınır:**
- Gerçek kayıtlarda **churn tasarrufu yok** (59 = 59); küreselin kazancı yalnız
  kesişen geometride (birim test 1→2) ve toplam örtüşmede — gerçek veride ölçülen
  kardinalite farkı 0.
- Kayıt 250 ms turlara eşit bölünür (simülasyon); gerçek BLE zamanlaması/operatör
  etkileşimi yok; tespitler nesne kanıtı değildir.
- `greedy` yalnız A/B ölçümüdür (üretimde kullanılmaz); `kurtarılan` = tabanın
  ayırdığı çift, "aynı cisim" hükmü bu ölçümle kurulmaz.
- İz birleştirme/ayırma ölçümde ayrı sayaç olarak ölçülmedi (kardinalite + kimlik
  kaybı üzerinden okunur).

## Madde 8 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/liveMotionModel.js`):** iki model — `stationary`
(duran konum) ve `moving` (sabit hız, konum + hız). Model geçişleri ve süreç
gürültüsü SINIFTAN: `metal` hareket etmeye yatkın (`movingPrior` 0,55 ·
süreç 0,30), `boşluk/çentik/tünel` daha durağan (`0,15` · `0,20`). Model
o olasılığı likelihood + Markov geçişiyle güncellenir; hız her turda konum
farkından öğrenilir. Hız birimi **tur/kare başına** (`m/tur` · `birim/tur`);
saniye ölçülmediği için `m/s` yazılmaz. Yetersiz/tekrarlı ölçümde model ve hız
ÜRETİLMEZ (`ok:false` + sebep).

**Ölçülen kanıt:**
- `ui/live/__tests__/liveMotionModel.test.js` — 5 test: sınıf/birim sözleşmesi,
düz çizgide hareketli + hız hatası 0, gürültülü sabit noktada duran + hız 0,01,
kısa/gürültülü çizgide metalin olasılığı boşluktan yüksek, eksik/tekrarlı
ölçümde model/hız yok.
- `ui/live/__tests__/livePositionEstimate.test.js` — entegrasyon: kestirim
`motion` alanı taşır, panel satırı `hareket hareketli` + `m/tur` yazar.
- **Gerçek kayıt ölçümü** (`VOTEX_MOTION_AUDIT=1`, 3 kayıt × 30 tur):
  **85 iz**, **33 hareketli / 52 duran**, **39 metal / 46 boşluk**, hız medyanı
  **0,52 m/tur**, hareket olasılığı medyanı **0,41**, **6 model değişimi**.
- **Sentetik doğrulama (üretim yolu `updatePositionEstimates` → `motionModelOf`):**
  metal düz çizgi **0,8 m/tur · hata 0** · boşluk düz çizgi **0,8 m/tur ·
  hata 0** · gürültülü sabit nokta **duran · 0,01 m/tur · hata 0,01**.
- Rapor: `reports/canli-sinyal/hareket-modeli.md`.

**Ölçülmedi / sınır:**
- Gerçek kayıtta hareket etiketi (ground truth) yok → tablo model dağılımı ve
  kararlılığı ölçer, doğruluk hükmü vermez.
- Hız saniye değil tur/kare başına; `m/s` iddiası yok.
- Sınıf kuralları fiziksel hüküm değil, ölçümle seçilecek varsayımdır; konum
  ortalaması ve görünürlük kararı değişmedi.
- Kayıt büyüyen canlı akış gibi beslenir (simülasyon); BLE zamanlaması/operatör
  etkileşimi yok, tespitler nesne kanıtı değildir.

## Madde 9 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/analysisBudget.js`):** eş zamanlı analiz duvar
saatinin en fazla **%5**'ini kullanabilir. Sonraki en kısa aralık
`max(seçilen, ceil(son analiz süresi / %5))`; üst sınır **10 s**. Maliyet
ölçülmediyse seçilen aralık AYNEN kalır; bütçe seçilenin ALTINA inmez ve elle
🔎 analizini sınırlamaz. `livePanel.runLiveAnalysis` her turun toplam süresini
ölçer (`analysisCostMs`); `maybeAutoAnalyze` bütçe aralığını
`shouldAutoAnalyze.minIntervalMs`e verir. Bütçe yalnız EŞ ZAMANLI tazelemeyi
seyreltir.

**Ölçülen kanıt:**
- `ui/live/__tests__/analysisBudget.test.js` — 6 test: maliyet yoksa seçilen
aynen, seçilen maliyeti karşılıyorsa uzamaz, 84 ms 1 s'yi 1,68 s'ye uzatır,
2,5/5 s uzamaz, seçilenin altına inmez, üst sınır/bozuk girdi NaN üretmez.
- `ui/live/__tests__/livePanel.test.js` — gerçek panel entegrasyonu: 84 ms
ölçülen maliyetle 1 s seçimi 1 680 ms'ye uzar; 1 000 ms'de tazeleme bekler,
1 700 ms'de tazelenir.
- **Gerçek kayıt ölçümü** (`VOTEX_BUDGET_AUDIT=1`, 3 kayıt × 30 tur):
  **90 tur · maliyet medyan 5,65 ms · p90 37,4 ms · en yüksek 56 ms**;
  1 s seçiminde bütçe medyan **1 s**, p90 **1 s**, **6/90** tur uzatıldı;
  2,5 s ve 5 s'de **0/90**. Kayıt başına: 470 **6/30** uzatıldı (en yüksek
  56 ms), 518 **0/30** (16,1 ms), 769 **0/30** (4,7 ms).
- Rapor: `reports/canli-sinyal/analiz-butcesi.md`.

**Ölçülmedi / sınır:**
- Gerçek bir zamanlayıcı koşumu değil: her turda analiz koşulur, maliyet
  ölçülür; bütçe aralığı bu maliyetlerden HESAPLANIR. 30 tur = 7,5 s;
  60 s'lik canlı oturum ve operatör etkileşimi simüle edilmedi.
- Gerçek kayıtta ground truth yok; maliyet/aralık ölçülür, tespit doğruluğu
  hükmü verilmez. Kayıt büyüyen canlı akış gibi beslenir; BLE/donanım yok.
- %5 payı ölçümle seçilmiş bir tasarım varsayımıdır; farklı pay farklı aralık
  verir. Sentetik 84 ms örneği gerçek ölçüm değildir (kural örneği).

## Madde 10 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/calibrationDrift.js`):** referans = önceki KABUL
edilen kalibrasyon; artık = yeni ölçüm − referans; göreli kayma =
`(yeni birim/metre − referans) / referans`, eşik `CALIBRATION_DRIFT_TOLERANCE`
**%5**, iki eksenin EN BÜYÜĞÜ kararı verir. Referans yoksa kayma HESAPLANMAZ ve
ilk kabul edilen ölçüm taban olur; yeni ölçüm yoksa `no-measurement`; sütun
eşlemesi/işaret dönerse `incompatible` (farklı sütun farklı sensör, işaret kayma
değil). `livePanel.positionCalibrationText` kimlik ölçümünden sonra denetimi koşar,
referansı saklar ve satırı sonuç satırına ekler.

**Ölçülen kanıt:**
- `ui/live/__tests__/calibrationDrift.test.js` — 6 test: referans yok, yeni ölçüm
yok, +4/+3 `stable` / +6 `drift`, −6/−5 mutlak karşılaştırma, sütun/işaret
`incompatible`, bozuk eşik NaN üretmez.
- `ui/live/__tests__/liveRangeWiring.test.js` — panelin `calibrationFromMeasurement`
→ `auditCalibrationDrift` → `calibrationDriftText` yolunu kilitler.
- **Gerçek kimlik oturumu 11 · kabul edilen kalibrasyon 0** → referans/artık çifti
kurulamadı, gerçek saha kayma sıklığı **ölçülemedi**. Sebepler: 3 × X penceresi
0 satır · 3 × Y penceresi 17–23 satır · 5 × eksenler ayrışmadı.
- Sentetik bilinen kaydırma + gürültü: **200/200 kabul**, X p95 **%0,1**, Y p95
**%0,1**; +%5,1 `drift`, +4/+3 ve −4/−3 `stable`, sütun/işaret `incompatible`.
- Rapor: `reports/canli-sinyal/kalibrasyon-kaymasi.md`.

**Ölçülmedi / sınır:**
- Gerçek sahada kabul edilen kalibrasyon yok → kayma sıklığı ölçülmedi; "0 kayma"
yazmak ölçüm değil, yokluk olurdu.
- Sentetik bilinen kaydırma + gürültü gerçek ölçüm değildir; %5 eşiği sentetik
p95'in (%0,1) üstünde tasarım payıdır, sahada doğrulanmadı.
- Ground truth yok: ölçek 1 m kaydırmanın kendisine bağlıdır; kaydırma 1 m değilse
ölçek bozulur. Ölçek cihazın kendi sayacındadır (`birim/m`), `cm/m` iddiası yok.
- BLE zamanlaması/operatör etkileşimi simüle edilmedi.

## Sırada ne var

**4 — annotation ↔ kare zaman kayması kestirici** ve **7 — operatör etiketleme**
operatörün etiketlediği bir oturum (annotation dosyası) gerektirdiği için
**beklemede**; etiket uydurulmaz, kayıtların kendi tespitleri "ground truth"
sayılmaz. **11 — ikinci bakış açısı/üçgenleme** ikinci kalibre kamera/derinlik
donanımı gerektirdiği için **beklemede (donanım)**. Sıradaki uygulanabilir madde
**12 — iki dedektör uzlaşması**ydı; aşağıdaki bölüm o maddenin kaydıdır ve
0.4.782'de tamamlanmıştır.

## Madde 12 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/hybrid/offlineConsensus.js`):** üretim `crossValidate`
(iki dedektörün eşleşmeleri) + `findConsensusDetections` (uyumlu konsensüs)
çağrılır; konsensüs BEKLENEN tespitlerle **tip + 1,5 m yarıçap** içinde bire bir
eşleştirilir. TP/FP/FN, precision/recall/F1 ve geçti/kaldı yazılır. Toplam
`image × CSV` çifti **20.000**i aşarsa doğrulama ÇALIŞMAZ; **50 ms** CPU bütçesi
aşılırsa sonuç yazılır ama `overBudget` işaretlenir. Bu doğrulama CANLI
`hybridEngine`e bağlanmaz — CPU bütçesi çelişkisi çevrimdışı koşumla ayrılır.

**Ölçülen kanıt:**
- `ui/hybrid/__tests__/offlineConsensus.test.js` — 7 test: birebir geçti, fazla
FP/eksik FN, tip uyuşmazlığı (FP+FN), çift sınırı → ÇALIŞMAZ, CPU bütçesi →
`overBudget`, boş/geçersiz girdi uydurma sayı üretmez, sabitler.
- `ui/hybrid/__tests__/offlineConsensusWiring.test.js` — 3 kaynak testi: üretim
`crossValidate`/`findConsensusDetections` tekrar kullanılır; canlı motor
`offlineConsensus`u import ETMEZ; çift/CPU sınırları modülde tanımlı.
- **Bilinen çiftlerle üretim yolu** (sentetik, 3 durum): **19.894 / 20.000
çift · 146 TP · 0 FP · 0 FN · precision/recall/F1 %100 · CPU 13,47 / 50 ms**
(Node); 3/3 geçti. 2'li/3'lü durumlar + 141×141 sınır durumu.
- Rapor: `reports/canli-sinyal/offline-konsensus.md`.

**Ölçülmedi / sınır:**
- Beklenen çiftler ELLE kurulmuş bilinen çiftlerdir; gerçek dedektör çıktısı
değildir → "saha doğruluğu" hükmü verilmez. Negatif FP/FN davranışı yalnız
birim testlerle kurulur; saha dağılımı ölçülmedi.
- CPU süresi Node'da, sentetik girdiyle ölçüldü; tarayıcı/worker, gerçek cihaz ya
 da canlı tur zamanlaması değildir. 19.894 çift cap'e yakın olduğu için gerçek
sahne yoğunluğunu temsil etmez.
- Canlı `hybridEngine`/`crossValidate` üretim davranışı ve CPU bütçesi DEĞİŞMEDİ;
bu madde yalnız çevrimdışı doğrulama tasarımıdır.

## Madde 13 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/trackGapSmoothing.js`):** `appendTrailEstimates`
her analiz turunun ÖLÇÜLEN kestirimlerini iz başına biriktirir (aynı turda
ikinci çağrı noktayı iki kez yazmaz; `estimate.ok !== true` iz açmaz);
`bridgeTrail` ÖLÇÜLEN iki kare arasındaki boşluğu doğrusal köprüyle kapatır
(`bridged:true`), boşluk `TRAIL_MAX_GAP_PASSES`ten uzunsa köprü kurmaz ve
segmenti böler (`breakBefore:true`). Köprü noktaları TESPİT değildir.

**Ölçülen kanıt:**
- `ui/live/__tests__/trackGapSmoothing.test.js` — 10 test: düz çizgide köprü
  TAM (hata 0), sınırı aşan boşlukta köprü yok + kesinti, ölçülen noktalar
  değişmez/sıralanır, aynı turda ikinci çağrı dedupe, nokta sınırı, geçersiz
  girdide nokta uydurulmaz, satır metni.
- **Sentetik (bilinen yörünge, üretim fonksiyonları):** düz çizgi 3–4. turlar
  ölçülmemiş → **8 düğüm · 6 ölçüm · 2 köprü · en büyük hata 0**; 5 turluk
  boşluk → **köprü 0 · kesinti 1 · segment 2**.
- **Gerçek 3 kayıt × 30 tur** (kayıt büyüyen canlı akış gibi beslenir):
  **6 iz · 85 ölçüm · 0 köprü · 0 kesinti · en uzun boşluk 1**.
- Rapor: `reports/canli-sinyal/bindirme-izi.md`.

**Ölçülmedi / sınır:**
- Gerçek kayıtta "doğru köprü" etiketi (ground truth) YOK → köprünün doğru
  cismi bağladığı hükmü verilmez; köprü doğruluğu yalnız sentetik bilinen
  yörüngede sınanır.
- Gerçek kayıtlarda izler 30 turda kesintisiz aktı (0 köprü) — köprü yolu
  gerçek veride tetiklenmedi; bu "köprü gereksiz" hükmü değildir.

## Madde 14 — ne ölçüldü, ne ölçülmedi

**Tanım (tek kaynak `ui/live/planOverlay.js`):** `planTrailOverlay` iz
geçmişini köprüler ve haritanın `projectToMap` dönüşümüyle piksele çevirir
(`segments` = `breakBefore` ile bölünmüş parçalar); `planUncertaintyEllipse`
konum kestiriminin ÖLÇÜLEN `uncertainty` (m) değerini haritanın kendi
ölçeğiyle çarpar (`rx = u × size/spanX`, `ry = u × size/spanY`), görünürlük
tabanı `PLAN_OVERLAY_MIN_PX` = 2,5 px; yön (dönme) YOK — eksen-hizalı 0°.
Çizim `ui/ui/livePlanView.js`te: elips izin altında, köprü parçaları kesikli;
künye satırı `planOverlayText`ten gelir ve hiçbir katman çizilmiyorsa SUSAR.
Panel iz geçmişini `appendTrailEstimates`le besler, yeni tarama/temizlikte
sıfırlar; harita anahtarı iz turu + belirsizlik değişince tazelenir.

**Ölçülen kanıt:**
- `ui/live/__tests__/planOverlay.test.js` — 13 test: iz→px dönüşümü, kısa
  boşluk köprüsü, uzun boşlukta segment bölünmesi, çerçeve yoksa çizim yok,
  iz seçimi, elips yarıçapları/merkez, kare olmayan çerçevede 16×32 px,
  görünürlük tabanı, en güvenli kestirim, satır metni, susma kuralı.
- `ui/live/__tests__/planOverlayWiring.test.js` — 3 kaynak testi: panel iz
  geçmişini besler ve haritaya taşır; harita bindirmeyi çizer; kural tek
  kaynakta (harita kendi köprü/ölçek hesabını yazmaz).
- **Sentetik (bilinen çerçeve):** 10×10 m kare **merkez 160×160 px · rx/ry
  32 px · belirsizlik 1 m**; 20×10 m çerçevede **rx 16 / ry 32 px** (gerçekten
  elips); kestirim yoksa **`ok:false` · "konum kestirimi yok"**.
- **Gerçek 3 kayıt × 30 tur:** en güvenli kestirimin belirsizlik medyanı
  **0,336 · 1,044 · 1,414 m**; piksel yarıçapı ÖLÇÜLMEDİ (harita ölçeği yok).
- Rapor: `reports/canli-sinyal/bindirme-izi.md`.

**Ölçülmedi / sınır:**
- Elips bir MODELDİR: "cisim bu elipsin içinde" hükmü verilmez; yarıçaplar
  ölçülen belirsizlik + harita ölçeğidir. Yön (dönme) iddiası yok — 0°.
- Gerçek kayıtta harita ölçeği (px/m) ve elips pikseli ölçülmedi; gerçek
  çizim/tıklama yapılmadı (tuval testi sentetik DOM).
- Madde 4 (annotation ↔ kare zaman kayması) hâlâ operatör oturumu bekliyor:
  bindirme annotation hizasıyla karşılaştırılmadı.

## Sırada ne var

Uygulanabilir madde kalmadı: 13 ve 14 tamamlandı (0.4.783). Kalan maddeler
bloke — **4** ve **7** operatörün etiketlediği oturumu (annotation dosyası)
bekler, **11** ikinci kalibre kamera/derinlik donanımını bekler; etiket ve
donanım uydurulmaz. Kullanıcı annotation oturumu ya da donanım sağlarsa sırayla
4/7 → 11 → yeniden değerlendirme yapılır.
