# CANLI 3D — ÇEKİM KİPLERİ (sabit · hareketli · hedef)

<!-- AUTO:header -->
Tarih: 2026-12-13 · Ölçüm sürümü: **0.4.888**
`kaynak: e6cf5b8b62f8 (cursor/legacy-dik-viewer-fixes) · KİRLİ · 767 dosya`
<!-- /AUTO:header -->

Bu rapor ELLE yazılır, **sayıları elle yazılmaz**. Tablolar ve ölçüm sayıları
sondanın kendi çıktısından üretilir: `node scripts/shotModesLiveProbe.mjs`
koşumu `reports/tarama/cekim-kipleri-olcum.json` dosyasını yazar, hemen ardından
`scripts/shotModesReport.mjs` bu dosyadaki `<!-- AUTO:... -->` bloklarını
ölçümle tazeler. Bir sayıyı değiştirmek için sondayı koş; bu dosyaya elle sayı
yazma. Yalnızca JSON'dan yeniden üretmek için:

    node scripts/shotModesReport.mjs

Başlık kaynak parmak izini taşır (git SHA · dal · kirli dosya sayısı): sayıların
hangi koddan çıktığı ölçümün kendisinden okunur, elle yazılmaz
(`scripts/sourceFingerprint.mjs` → `fingerprintLine`). Sayılar ve parmak izi AYNI
koşumdan ve AYNI ağaçtan gelir: sonda parmak izini tarayıcı açılmadan önce alır,
koşum sonunda bir daha okur ve ikisi ayrılırsa kapı kırmızı yanar — eski sayıyı
yeni parmak iziyle damgalamaz.

## İstek

CANLI 3D çekiminin üstüne üç düğme: **sabit çekim · hareketli çekim · hedef
çekimi**. Analiz bu kipe göre koşar:

- sabit çekimde **tarama alanı operatör tarafından girilir**,
- hareketli çekimde alan **ulaşılan en uzak noktaya kadar büyür**,
- hedef çekimi **hedef kilidi açıkken** kullanılır.

## Ne yapıldı

### 1. Tek alan kuralı (yeni saf modül)

`ui/live/captureMode.js`

| Kip | Alan | Kaynak |
| --- | --- | --- |
| `fixed` — Sabit çekim | Operatörün girdiği en × boy | `declared` |
| `moving` — Hareketli çekim | Ölçülen konum izinin ulaştığı en uzak nokta | `position` |
| `target` — Hedef çekimi | Cihaz izi + kilitli hedefin birlikte sınırı | `position` |

- `shotMode()` bilinmeyen/boş değeri **hareketliye** indirir (bugünkü davranış).
- `resolveShotArea()` kararı tek yerde verir; beyan/iz/yedek kuralları
  `positionFrame` + `frameScale`ten okunur, ikinci bir çerçeve kuralı yoktur.
- Varsayılan görünüm alanı `normaliseFrame(null)` — **sayı uydurulmaz**.

### 2. Dürüstlük kapıları

- Sabit çekimde alan girilmediyse metin bunu söyler ve varsayılan alanı çizer.
- Hedef çekiminde **kilit yoksa** "hedef" iddiası kurulmaz: alan izden kurulur,
  metin `hedef kilidi yok` der. Kilit varken alan hedefi kapsar.
- Her cümle alanın KAYNAĞINI yazar (girilen · iz · varsayılan).

### 3. Panel

- Markup: `#live-shot-bar` (üç düğme) + `#live-shot-area`
  (`#live-shot-width`, `#live-shot-length`) + `#live-shot-mode-note`. Bar CANLI
  3D moduna bağlı ve kayıt destesinin **üstünde** (`index.html`). Not:
  `#live-shot-note` kimliği zaten tek çekim özet kartının; çakışmasın diye yeni
  yuva `-mode-` taşır.
- `#live-shot-area` yalnız sabit çekimde görünür.
- `panel.shotMode` / `panel.shotArea` arayüz belleğinde taşınır:
  `uiMemory.liveShotMode`, `uiMemory.liveShotArea`.
- Kip değişince tur zorlanır (`panel.live.count = -1`) ve liste aynı alanla
  tazelenir; operatör bir sonraki veriyi beklemez.
- Tur çerçevesi kaynağa göre verilir:
  `frame: liveArea.source === "fallback" ? null : liveArea.frame` — sabit ve
  hedef alanı çizime/analize gerçekten girer.
- Alan değişimi kendi tetikleyicisidir: `livePanel.refreshShotFrameNow` çizilen
  alanın anahtarını (`shotFrameKey` = kaynak + en/boy) her turda karşılaştırır;
  kilit kurulunca/bırakılınca ÇİZİLMİŞ nokta dilimi yeni alana yerleştirilir
  (okuma ve seviyeleme TEKRARLANMAZ) ve not aynı turda yazılır.

### 4. Analiz sonucu

`deviceMeterPoints` çerçeve dışına düşen noktayı sayar (`dataGrid.stats.outside`).
Sabit çekimde girilen alanın dışındaki ölçümler analize girmez; hareketli ve
hedef çekiminde alan en uzak noktayı/hedefi kapsayacak kadar büyür.

Çerçeve satırı DÜRÜST kaldı: sabit alanın kaynağı `declared` olarak taşınır ve
satır "girilen tarama alanı" yazar — "cihazdan/ölçülen" denmez
(`liveFeed.frameSource` → `liveSurface` → `liveStream.liveFrameNoteText`).

### 5. Radar diski ve 2B harita tazelemesi

- Radar diski yarıçapı çerçeveden kurulur (`radarDiskRadiusM` = kısa kenar / 2,
  en az alt sınır — sayıyı kilit bloğu ölçümden yazar). Çerçeve değişince `ui/live/liveScene.js` eski diski bırakıp
  yenisini kurar; aynı çerçevede disk yeniden kurulmaz.
- 2B haritanın çizim anahtarı (`renderPlanMap` → `planKey`) hücre sayısının
  yanında **hücre imzasını** taşır (`sceneSignature(panel.scene.cells)`). Aynı
  konumlara yeni değer basıldığında harita yeniden çizilir.
- `pointsSignature` (`ui/live/liveFeed.js`) zaten sayı aynı, değer farklı turda
  yüzeyi tazeliyordu; kusur yalnız 2B harita anahtarındaydı.

### 6. Ölçüm ve test

- Birim testleri: `ui/live/__tests__/captureMode.test.js`,
  `ui/live/__tests__/liveShotModeWiring.test.js`,
  `ui/app/__tests__/uiMemory.test.js`, `ui/live/__tests__/livePanel.test.js`,
  `ui/live/__tests__/liveScene.test.js`, `scripts/shotModesReport.test.js`.
- Uçtan uca ölçüm: `scripts/shotModesLiveProbe.mjs` (geliştirme/ölçüm betiği;
  üretimde yalnız var olan `__VOTEX_TEST_FEED__` kapısı kullanılır). Yol:
  1. `npm run dev:vite` → `http://localhost:1420/`, Chromium CDP (headless),
     sayfa yüklenmeden `globalThis.__VOTEX_TEST_FEED__ = true`.
  2. CANLI 3D sekmesi; panelin satır musluğu bağlanana kadar beklenir
     (`#live-frame-raw` son ayrıştırılan satırı yazar — musluk bağlanmadan
     beslenen satırlar kaybolur).
  3. Kanallı CSV satırları `__votexFeedDeviceRow` ile panelin KENDİ satır
     hattına verilir: ivme ve manyetometre kanalları.
  4. Kip düğmelerine GERÇEK DOM tıklaması, alan kutularına `change` olayı.
  5. Hedef için `__votexTestSetAnalysis` (panelin gerçek `rebuildLiveRows`
     yolu) tek `metal` tespit yazar; `#live-structure-list` ilk satırına GERÇEK
     fare tıklaması kilidi kurar; tespitler boşaltılınca kilit düşer.
  6. Kilit/bırakma geçişleri kare kare örneklenir; 2B harita için aynı konumlar
     iki kez beslenir ve yalnız hücre değerleri değiştirilir.
- Sonda JSON'u yazdıktan sonra raporu kendisi tazeler
  (`scripts/shotModesReport.mjs`); elle markdown düzenlemesi gerekmez.

## Ölçüm: üç kip çalışan arayüzde

<!-- AUTO:modes -->
| Durum | Kip satırı (DOM) | Sahne çerçevesi (`__votexSurfaceDiag().frame`) | Kaynak |
| --- | --- | --- | --- |
| Hareketli, iz 16 adım → (9,50; 4,23) m | `Hareketli çekim · alan ulaşılan en uzak noktaya kadar 9,6 × 4,3 m (cihaz izi)` | `30 × 30` m | `operator` |
| Sabit, EN 12 · BOY 8 | `Sabit çekim · tarama alanı 12 × 8 m (girilen alan) — analiz bu alanda` | `12 × 8` m | `declared` |
| Sabit, iz 24 adım → (14,25; 6,35) m (iz büyüdü) | `Sabit çekim · tarama alanı 12 × 8 m (girilen alan) — analiz bu alanda` | `12 × 8` m (değişmedi) | `declared` |
| Hedef, kilit YOK | `Hedef çekimi · hedef kilidi yok — alan hareketli gibi 14,4 × 6,5 m (cihaz izi)` | `14,35 × 6,45` m | `position` |
| Hedef, kilit VAR | `Hedef çekimi · alan kilitli hedefe kadar 20,1 × 10,1 m (cihaz izi + hedef)` | `20,1 × 10,1` m | `measured` |
| Hedef, kilit BIRAKILDI | `Hedef çekimi · hedef kilidi yok — alan hareketli gibi 14,4 × 6,5 m (cihaz izi)` | `14,35 × 6,45` m | `measured` |

- Konum satırı izi metre cinsinden yazar: `manyetik konum (2B): son adım 16 · merkezden (9,50, 4,23) m · 10,4 m · baş 66° · belirsizlik ±2,8 m (%26,5 yol) (adım varsayımı ±%20 → ±2,1 m · baş drifti ±10° → ±1,8 m) · kalibrasyonsuz · göreli · adım 0,65 m varsayım`.
- 3B, 2B, radar ve analiz AYNI çerçeveyi kullanır: tur çerçevesi tek yerde
  (`liveStepFrame` → `runLiveTurn({frame})`) verilir; yukarıdaki "sahne
  çerçevesi" çizimin gerçekten kullandığı çerçevedir ve kip satırındaki
  sayıyla aynıdır.
- Kilit kurulunca çizilen alan 20,1 × 10,1 m'ye
  büyür, bırakılınca 14,35 × 6,45 m'ye döner.
<!-- /AUTO:modes -->

## Kilit → 3B kare, 2B harita, radar diski

<!-- AUTO:lock-map -->
| Olay | 3B kare (`frame`) | 2B harita (`planKey` → kare) | Radar diski yarıçapı | İlk tutarlı örnek |
| --- | --- | --- | --- | --- |
| Hedef kilidi kuruldu | `20,1 × 10,1` m | `20,1 × 10,1` m | **5,05 m** | **115 ms** |
| Kilit bırakıldı | `14,35 × 6,45` m | `14,35 × 6,45` m | **3,225 m** | **237 ms** |

- 2B haritanın çizim anahtarı (`panel.planKey`) kare en/boy'unu taşır;
  kilit örneğinde 3./4. alan `20,1 | 10,1`, bırakma örneğinde
  `14,35 | 6,45` yazdı — harita DOM metni değil, çizimi
  tetikleyen anahtar ölçüldü.
- Radar diski üretim kuralıyla (kısa kenar / 2, en az alt sınır) karşılaştırıldı:
  kilitli alanda beklenen 5,05 m (ölçülen `5,05 m` — AYNI), bırakılan alanda
  beklenen 3,225 m (ölçülen `3,225 m` — AYNI).
- Not, 3B kare, 2B harita ve radar diski AYNI örnekte okundu
  (`sameSample`: kilit `true`, bırakma `true`).
<!-- /AUTO:lock-map -->

## Geçiş boyunca her kare: karışık kare var mı

<!-- AUTO:transition -->
Örnekleyici tıklamadan ÖNCE kurulur: `requestAnimationFrame` + **6 ms**
aralık (tavan 800 örnek / 3000 ms). Her örnekte 3B kare
(`diag.frame`), 2B harita anahtarı (`planKey` → 3./4. alan) ve radar diski
yarıçapı aynı anda yazılır; her yüzey "önce (A) / sonra (B) / başka (?)"
diye etiketlenir. **Karışık kare** = yüzeylerden biri A'da, başka biri B'de.

| Geçiş | Örnek | A'da | B'de | Karışık | Başka |
| --- | --- | --- | --- | --- | --- |
| Kilit kuruldu: 14,35 × 6,45 → **20,1 × 10,1** m · yarıçap 3,225 → **5,05** m | **279** | 279 | 0 | **0** | **0** |
| Kilit bırakıldı: 20,1 × 10,1 → **14,35 × 6,45** m · yarıçap 5,05 → **3,225** m | **102** | 37 | 65 | **0** | **0** |

- Karışık kare toplamı **0**, üçüncü değerde kalan yüzey **0**:
  üç yüzey her örnekte AYNI etiketi taşıdı; arada bir yüzeyin eski alanda kaldığı tek bir örnek yok.
- İlk tutarlı örnek (yeni cümle + yeni çerçeve aynı okumada): kilit
  **115 ms**, bırakma **237 ms**.
- Sınır: örnek aralığı 6 ms; bundan kısa bir karışık durum bu ölçümle
  görülmez (insan gözünün ayırt ettiği sürenin çok altında). Nokta beslemesi
  sentetiktir; gerçek BLE zamanlaması ölçülmedi.
<!-- /AUTO:transition -->

## 2B harita: kare ve hücre sayısı aynı, değerler farklı

<!-- AUTO:cells -->
Aynı konumlar iki kez beslendi (`__votexTestFeedPoints`); ikinci besleme yalnız
hücre DEĞERLERİNİ değiştirdi. Ölçüm: **81 nokta / 81 hücre**,
kare iki beslemede de `14,35 × 6,45` m.

| Ölçüt | Önce | Sonra |
| --- | --- | --- |
| Hücre sayısı (`planKey` 1. alan) | 81 | 81 |
| Kare (`planKey` 3./4. alan) | 14,35 × 6,45 | 14,35 × 6,45 |
| Hücre imzası (`planKey` son alan) | `81:32400.00` | `81:89100.00` |
| 2B tuval piksel özeti | 21966 bayt · hash `-2088899991` | 21902 bayt · hash `394670432` |
| Değişen tek anahtar alanı mı | `true` (30 alan) | |

- **Düzeltme:** harita anahtarı hücre SAYISINI taşıyordu, değerlerini değil.
  Aynı konumlara yeni değer basıldığında anahtarın hiçbir alanı değişmiyordu
  (künye metni de aynı) ve harita eski renklerde kalıyordu. Anahtara
  `sceneSignature(panel.scene.cells)` eklendi — analiz imzasıyla AYNI kural,
  ikinci bir özet yazılmadı.
- Kanıt: 30 alanın yalnız SON alanı mı değişti: `true`;
  tuval piksel özeti değişti mi: `true`; hücre sayısı aynı mı:
  `true`.
  Yani harita gerçekten yeniden çizildi.
- Birim testi: `livePanel.test.js` → "2B HARİTA: kare ve hücre SAYISI aynı
  kalırken hücre DEĞERLERİ değişince yeniden çizilir".
<!-- /AUTO:cells -->

## Kilit → kare: dolu nokta dilimiyle

<!-- AUTO:slice -->
Sonda kilit kurulumundan/bırakılmasından SONRA **hiç satır beslemez**; ama
çizilen dilim boş değildir: sonda kendi ürettiği metre konumlarını panelin
KENDİ nokta musluğundan geçirir (`__votexTestFeedPoints` → `panel.readPoints`),
kare/not yolu üretimdeki aynı yerlerden koşar. Noktalar kilitsiz alanın içinde
kalır (alan yalnız kilit/bırakma ile değişsin). Otomatik analiz bu fazda
KAPALIDIR: dolu dilim analizi tetikleyip hedef tespitini ezip kilidi düşürürdü.

| Olay | İlk tutarlı örnek | Not (DOM) | Sahne çerçevesi | Çizilen dilim (`sceneSlice`) |
| --- | --- | --- | --- | --- |
| Hedef kilidi kuruldu | **115 ms** | `Hedef çekimi · alan kilitli hedefe kadar 20,1 × 10,1 m (cihaz izi + hedef)` | `20,1 × 10,1` m · `measured` | **72 nokta** · (0,502; 0,224) → (12,159; 5,369) m |
| Kilit bırakıldı | **237 ms** | `Hedef çekimi · hedef kilidi yok — alan hareketli gibi 14,4 × 6,5 m (cihaz izi)` | `14,35 × 6,45` m · `measured` | **60 nokta** · (0,548; 0,244) → (11,063; 4,881) m |

- Kilit örneğinde dilim `72` nokta (önceki okumayla aynı mı:
  `true`), bırakma örneğinde `60` nokta
  (önceki okumayla aynı mı: `true`). Yani kare tazelemesi yeniden okuma
  yapmadı.
- Not ve çizim aynı örnekte tutarlı; kilit/bırakma anından sonra yeni okuma yok.
<!-- /AUTO:slice -->

## Sondanın kendi kapıları

<!-- AUTO:checks -->
Sonda **30/30** kapı geçti · `errors: 0` · çıkış kodu 0.

| # | Kapı | Sonuç |
| --- | --- | --- |
| 1 | canlı ekran açıldı ve kip şeridi var | ✅ |
| 2 | panelin satır musluğu bağlandı (son satır ayrıştırıldı) | ✅ |
| 3 | hareketli: alan ≥ 9 × 4 m (iz (9,5; 4,2)) | ✅ |
| 4 | hareketli: kip notu izi kaynak gösteriyor | ✅ |
| 5 | sabit: alan girilen 12 × 8 m | ✅ |
| 6 | sabit: kip notu 'girilen alan' diyor | ✅ |
| 7 | sabit: iz büyüse de alan 12 × 8 m'de sabit | ✅ |
| 8 | hedef: kilitsiz satır 'hedef kilidi yok' diyor | ✅ |
| 9 | hedef: kilitsizken hedef kapsama iddiası yok | ✅ |
| 10 | hedef: kilitlemeden önce çizilen dilim DOLU (nokta sayısı + temsilî içerik) | ✅ |
| 11 | hedef: kilit kurulunca not ve çizim AYNI örnekte (yeni satır beslenmedi) | ✅ |
| 12 | hedef: kilit kurulunca çizilen dilim BOŞ DEĞİL ve aynı kaldı (yeni okuma yok) | ✅ |
| 13 | hedef: 2B harita AYNI örnekte yeni alana geçti | ✅ |
| 14 | hedef: radar diski AYNI örnekte yeni alana geçti | ✅ |
| 15 | hedef: kilit geçişinde KARIŞIK kare yok (üç yüzey her karede aynı alanda) | ✅ |
| 16 | hedef: kilit kuruldu (seçim 1, not 'kilitli hedefe kadar') | ✅ |
| 17 | hedef: alan cihaz izini + hedefi (20; 10) kapsıyor | ✅ |
| 18 | hedef: kilidi bırakmadan önce çizilen dilim DOLU | ✅ |
| 19 | hedef: kilit bırakılınca not ve çizim AYNI örnekte (yeni satır beslenmedi) | ✅ |
| 20 | hedef: kilit bırakılınca çizilen dilim BOŞ DEĞİL ve aynı kaldı (yeni okuma yok) | ✅ |
| 21 | hedef: kilit bırakılınca 2B harita AYNI örnekte iz alanına döndü | ✅ |
| 22 | hedef: kilit bırakılınca radar diski AYNI örnekte iz alanına döndü | ✅ |
| 23 | hedef: kilit bırakma geçişinde KARIŞIK kare yok (üç yüzey her karede aynı alanda) | ✅ |
| 24 | 2B harita: kare AYNI kaldı (yalnız değerler değişti) | ✅ |
| 25 | 2B harita: hücre SAYISI AYNI kaldı | ✅ |
| 26 | 2B harita: hücre DEĞERLERİ değişince çizim anahtarı değişti (yeniden çizildi) | ✅ |
| 27 | 2B harita: değişen TEK anahtar alanı hücre imzası (diğer alanlar aynı) | ✅ |
| 28 | 2B harita: tuval PİKSELLERİ de değişti (harita gerçekten yeniden çizildi) | ✅ |
| 29 | ölçüm sırasında ağaç değişmedi (parmak izi önce = sonra) | ✅ |
| 30 | hedef: kilit bırakılınca satır yine 'hedef kilidi yok' diyor | ✅ |
<!-- /AUTO:checks -->

## Ekran görüntüleri

<!-- AUTO:shots -->
| Davranış | Tam ekran | Kip şeridi + durum cümlesi | 2B harita | Radar diski |
| --- | --- | --- | --- | --- |
| Hareketli: iz 16 adım → (9,50; 4,23) m | `cekim-hareketli-iz.png` | `cekim-hareketli-iz-not.png` | — | — |
| Sabit: girilen alan 12 × 8 m | `cekim-sabit-alan.png` | `cekim-sabit-alan-not.png` | — | — |
| Hedef: kilit yok | `cekim-hedef-kilit-yok.png` | `cekim-hedef-kilit-yok-not.png` | — | — |
| Hedef: kilitli | `cekim-hedef-kilitli.png` | `cekim-hedef-kilitli-not.png` | `cekim-hedef-kilitli-2b.png` | `cekim-hedef-kilitli-radar.png` |
| Hedef: kilit bırakıldı | `cekim-hedef-kilit-birakildi.png` | `cekim-hedef-kilit-birakildi-not.png` | `cekim-hedef-kilit-birakildi-2b.png` | `cekim-hedef-kilit-birakildi-radar.png` |
<!-- /AUTO:shots -->

## Tam test paketi, build ve yayın

Koşumda `npm run test:js`, `npm run build` ve `git diff --check` yeşil yandı.
Tam sayılar loglarda durur (`reports/_shot-*.log`); bu raporda ikinci kez
yazılmaz. Yayın notu `CHANGELOG.md`de.

## Açık nokta (yalnız gerçek donanım gerektiren)

- **Gerçek cihazla saha ölçümü yapılmadı**: iz ve hedef SİMÜLEDİR (üretimin
  kendi satır hattından beslenir). Gerçek BLE akışında adım eşiği, baş gürültüsü
  ve hedef kilidinin sahada tutunması ölçülmedi.
- Arayüz belleği kalıcılığı (`liveShotMode`, `liveShotArea`) birim testiyle
  kilitli; sayfa yenilemesinden sonra kipin geri gelmesi bu koşumda EKRANDA
  ayrıca gözlenmedi.
- Sonda sonucu bu dosyaya koşumda yazılır; sayılar gerçek donanım turunda
  yeniden üretilecek.

## Değişen dosyalar

- `ui/live/captureMode.js` (yeni)
- `ui/live/livePanel.js` (kip durumu, alan çözümü, düğme bağlama, durum satırı,
  harita anahtarına hücre imzası)
- `ui/live/liveScene.js` (radar diski çerçeve değişince yeniden kurulur)
- `ui/app/uiMemory.js` (`liveShotMode`, `liveShotArea`)
- `index.html` (üç düğme + alan kutuları + durum satırı)
- `ui/styles.css` (`.live-shot-bar`, `.live-shot-area`)
- `scripts/shotModesLiveProbe.mjs` (ölçüm sondası, üretimde yok)
- `scripts/shotModesReport.mjs` (rapor üreteci, üretimde yok)
- `reports/tarama/cekim-kipleri.md` (bu dosya; sayılar üreticiden)
- `reports/tarama/cekim-kipleri-olcum.json` (sondanın ölçüm çıktısı)
