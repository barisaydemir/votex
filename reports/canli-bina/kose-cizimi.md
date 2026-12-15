# Bina köşe çizimi — ölçülen ayak izinden CAD planı

Tarih: 13 Aralık 2026 · Kapsam: `ui/live/buildingCorners.js` (yeni) ·
`ui/live/livePlanMap.js` · `ui/ui/livePlanView.js` · `scripts/buildingPlanImage.mjs`

## 1. İstek ve yöntem

Operatör: "Bina/yapının **dikey ve yatay köşelerini** bulup yeraltındaki yapıyı
CAD yazılımlarındaki gibi, **ipuçlarıyla** (kılavuz çizgileriyle) çiz."

Mimar planı dili diktir: duvarlar yatay/dikey, köşeler 90°, dış sınır kapalı bir
halka, ölçüler kenar ortasında. Bu yüzden çizim tespit kutularından şu sırayla
türetilir (tek modül, saf fonksiyonlar):

1. **Kutu** — her tespit için konum (`scanX`, `scanY`) + iki kenar ölçüsü
   (`widthM`, `lengthM`). Eksik ölçü 0 sayılmaz, kutu doğmaz.
2. **Izgara** — kutular ölçülen hücre adımıyla (`cellM`) rasterlenir. Adım
   okunamazsa kutuların en küçük kenarından türetilir ve kaynağı yazılır
   (`resolutionSource: measured | rects`).
3. **Duvarlar** — dolu hücrelerin dış sınırı yönlü birim kenarlara çevrilir
   (iç sol tarafta), ardışık aynı yöndeki kenarlar tek duvara indirilir.
   Her duvar `horizontal` ya da `vertical` olarak sınıflanır.
4. **Köşe** — halkanın yön değiştirdiği noktalar. Her köşe iki komşu kenarın
   ölçüsünü taşır (`horizontalM`, `verticalM`), yani 90° birleşim ölçüyle
   doğrulanabilir.
5. **Halka** — en büyük kapalı halka çizilir; birden çok parça `loops`ta
   raporlanır. Kapanmayan sınır "kapalı halka" diye yazılmaz.
6. **İpuçları (kılavuz)** — her köşenin x'i için dikey, y'si için yatay uzatma
   çizgisi; halka sınırının %12'si kadar dışa taşar. CAD'deki "extension line"
   karşılığıdır, yeni bir ölçüm değildir.
7. **Ölçü** — 1,5 m ve üstü her kenarın ortasına metre yazısı. Kısa kenarda yazı
   haritayı yutar, yazılmaz.

Arayüzde çizim otomatiktir: canlı 2B harita (`renderLivePlan`) tespitleri
`livePlanMap.planMapModel`e verir, model dikdörtgen planı üretir ve çizer.
Katman sırası: taban harita → **kılavuzlar → duvarlar → köşeler → ölçüler** →
operatör işaretleri → iz → buluntu kareleri → imleç. Yani plan "yapı"yı
anlatır, canlı ölçüm onun üstünde kalır.

## 2. Dürüstlük kuralları

- Geometri **yalnız ölçülen kutulardan** türetilir. Tespit yoksa çizim yoktur
  (`ok:false` + sebep); boş sahaya köşe/duvar uydurulmaz.
- Kaynak türleri `void · tunnel · chamber · trace`. `trace` (manyetik iz)
  ölçülmüş bir ayak izidir ama **yapı doğrulaması değildir**; modül notu bunu
  yazar (`BUILDING_OUTLINE_NOTE`). Doğrulanmış yapı istenirse `types` ile
  `trace` dışarıda bırakılır.
- Çözünürlük ölçülen hücre adımıdır; "santimetre hassasiyeti" iddia edilmez.
  Ölçü ızgaradan küçükse kutu kaybolmaz, kendi merkez hücresine oturur — bu
  çözünürlük etkisidir, genişletme değil.
- Izgara güvenlik sınırını aşarsa (400 000 hücre) çizim yapılmaz; kırpılmış
  harita çizilmez.

## 3. Kod

| Dosya | Değişiklik |
|---|---|
| `ui/live/buildingCorners.js` | Yeni saf modül: `detectionRects` · `outlineCellStep` · `rasterizeRects` · `planBuildingOutline` · `buildingOutlineText` · `BUILDING_OUTLINE_NOTE` |
| `ui/live/livePlanMap.js` | `planOutlineSpots` (metre → harita izdüşümü, `projectToMap` tek kaynak) · model alanları `outline`, `outlineText` · künye satırına çizim özeti |
| `ui/ui/livePlanView.js` | `drawBuildingOutline`: kesikli kılavuzlar, koyu haleli duvarlar, köşe halkaları, kenar ölçüleri |
| `scripts/buildingPlanImage.mjs` | `planOutlineOf` + SVG'ye CAD katmanı (duvar poligonu, köşe kareleri, kılavuzlar, ölçüler) |
| `ui/live/__tests__/buildingCorners.test.js` | 18 test |
| `ui/live/__tests__/planOutlineWiring.test.js` | 5 test (harita modeli + künye + konumlanmama) |

## 4. Ölçüm

### 4a. Birim ölçümü (sentetik, ayrıştırıcı)

| Vaka | Beklenen | Sonuç |
|---|---|---|
| Tek kutu 6 × 4 m | 4 köşe · 2 yatay + 2 dikey duvar · kapalı | geçti |
| L biçimli iki kutu | 6 köşe · 3 + 3 duvar · tek halka | geçti |
| Değen iki kutu | tek halka · 4 köşe · 6 m genişlik | geçti |
| Ayrı iki kutu | 2 halka · en büyüğü çizilir | geçti |
| Eksik ölçü / yanlış alan | kutu doğmaz, çizim yok | geçti |
| Aynı girdi iki kez | birebir aynı çıktı | geçti |

### 4b. Gerçek kayıt (üretim zinciri)

`scripts/buildingPlanImage.test.js` gerçek kaydı
(`cihaz-ble-20261209-220630-350.bin`) üretim zincirinden geçirir
(`pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells`), konumları
`withScanPosition` ile tarama uzayına çevirir ve CAD planını üretir.

Sonuç (üretim çıktısı, `reports/canli-bina/plan.svg`):

```
bina ayak izi planı (montaj): 4 köşe · 2 dikey + 2 yatay duvar · kapalı halka · 5,0 × 18,0 m
```

**14 Aralık düzeltmesi (bkz. bölüm 7):** Plan artık montaj bileşeninin ÖLÇÜLEN
ayak izinden çizilir. Bu kayıtta montaj `1 koridor` üretir (5 × 18 m); eski
sonuç 3 × 30 m'lik şeritti ve HAM tespit kutularından (iz şeritleri) geliyordu.
O yol artık yalnız son çare: montaj/gövde yoksa kullanılır. Bu bir bina
iddiası değildir; kayıtta doğrulanmış yapı sınıfı yoktur.

## 5. Sınırlar

- **Diyagonal duvar yok.** Yöntem eksen-hizalıdır; eğik bir duvar merdiven
  biçiminde basamaklanır. Eğik plan için ayrı (açı tahminli) bir yol gerekir ve
  bu veriyle ölçülmedi.
- **Derinlik çizilmez.** Plan 2B'dir; 3B'de gövde kutuları zaten çizilir.
  Duvarların yeraltındaki yüksekliği bu modülün kapsamı dışındadır.
- **Tek kayıt ölçüldü.** Tüm kayıtlar (573) bu çizim katmanıyla taranmadı;
  köşe sayısı dağılımı, kapalı halka oranı ölçülmedi.
- **İz ≠ yapı.** `trace` ayak izleri mimar planına girer ama "duvar var"
  demek değildir; sınıf kapısı (`structureTiers`) değişmedi.
- Çizim gözle **incelenmedi**: SVG'nin metin/poligon içeriği doğrulandı,
  ekran görüntüsü alınmadı.

## 6. Doğrulama

| Kontrol | Sonuç |
|---|---|
| Odaklı paket (5 dosya: `buildingCorners`, `planOutlineWiring`, `livePlanMap`, `livePlanView`, `buildingPlanImage`) | **78 geçti · 0 hata** |
| `npm run build` | temiz (yalnız chunk boyutu uyarısı) |

Yeni eşik yazılmadı: toleranslar ölçülen hücre adımına ve halka geometrisine
bağlıdır (`MIN_LOOP_CELLS`, `MAX_OUTLINE_CELLS` güvenlik sınırıdır, ölçüm
eşiği değil).

## 7. 3B ekran katmanı + geometri kaynağı (14 Aralık 2026)

Operatör geri bildirimi: "bina çizimi hâlâ tam olarak olmuyor **3D ekranda**".
İki kök neden ölçüldü ve ikisi de düzeltildi:

1. **Çizim 3B'de yoktu.** Plan yalnız sağdaki 2B haritada çiziliyordu; 3B sahne
   (`liveScene`) hiç plan katmanı taşımıyordu.
2. **Geometri yanlış kaynaktan geliyordu.** Plan HAM tespit kutularından
   (manyetik iz şeritleri) türetiliyordu; gerçek kayıtta bu **3 × 30 m'lik ince
   bir şerit** üretiyordu. Oysa uygulama aynı turda ölçülen duvarlardan bir
   **montaj bileşeni** (5 × 18 m koridor) çıkarıyordu.

### 7a. Geometri kaynağı — tek sıra, tek modül

Yeni kural `buildingCorners.structureFootprintRects`: **montaj** (oda/koridor
ayak izi) → **birleşik gövde** → ham **tespit**. Montaj/gövde SAHNE uzayındadır;
fonksiyon `withScanPosition`in tersiyle (`+ origin + çerçeve/2`) saha metrelerine
çevirir, yani 2B harita ve 3B sahne AYNI kutuları okur. Montaj varken tespit
kutuları plana GİRMEZ (iz şeridi bina biçimini temsil etmez).

Künye kaynağı yazar: `bina ayak izi planı (montaj): …` · `(birleşik gövde): …` ·
`(tespit): …`. İki görünümün metni birebir aynıdır (test kilitler).

| Dosya | Değişiklik |
|---|---|
| `ui/live/buildingCorners.js` | `structureFootprintRects` (montaj/gövde → saha kutusu) · `OUTLINE_SOURCE_LABELS` · `planBuildingOutline({rects, source})` · künyeye kaynak etiketi |
| `ui/live/livePlanMap.js` | `planMapModel({bodies, assembly})` — 2B harita aynı kaynaktan çizer |
| `ui/ui/livePlanView.js` | `renderLivePlan({bodies, assembly})` |
| `ui/live/livePanel.js` | Analiz gövdeleri/montajı haritaya geçer; plan imzası bu alanları da izler |
| `ui/live/liveScene.js` | `showLiveStructures` → `showBuildingOutline({bodies, assembly})` |
| `scripts/buildingPlanImage.mjs` | `planOfRecord` gövde/montajı taşır; `plan.svg` aynı kaynaktan |

### 7b. 3B çizim — görünürlük kuralları

**Çevrim:** `liveBuildingOutline.outlineSceneSpots` (saha → sahne). **Çizim:**
ayak izi dolgusu (%12) → kesikli kılavuzlar → **kalın duvar şeridi** (koyu hale
×2,4 + camgöbeği gövde) → ince orta çizgi → köşe halkaları → kenar ölçüleri
(≥1,5 m).

- **Duvar neden şerit:** `LineBasicMaterial.linewidth` çoğu sürücüde 1 px'e düşer
  (Windows/ANGLE). Şerit genişliği `max(0,03 · min(0,14, açıklık × 0,012))` m;
  köşede miter ile birleşir. Ölçüldü: 5 m açıklıkta 0,06 m gövde + 0,144 m hale.
- **Derinlik:** çizgiler ve şeritler `depthTest:false` + `renderOrder 9–15`:
  manyetik yüzeyin tepeleri planı gölgelemez (3B ekranın asıl sorunu buydu).
- **Etiketler duvarın DIŞINA** yazılır (halka merkezinden uzağa); iki uzun
  kenarın ölçüsü üst üste binmez.
- **Kadraj:** grup `fitExclude` — kamera doluluğu ölçüsüne girmez (kamera
  yaklaşması plan yüzünden bozulmaz).

### 7c. Render kanıtı (gözle doğrulandı)

`reports/canli-bina/plan-3b.png` — solda panelin GERÇEK 2B çizimi
(`renderLivePlan`), sağda GERÇEK 3B sahne modülleri (`updateLiveScene` +
`showLiveStructures`), aynı kayıt ve aynı dikdörtgen üstünde.
Sayfa `plan3d-render.html` (yerel vite; kamera plan sınır kutusundan türetilir).

Görüntüde görülen (benim gözlemim):

- Plan **kapalı dikdörtgen**: 5,0 × 18,0 m; dört köşede halka, dört kenarda ölçü.
- Duvarlar **kalın ve kesintisiz**; manyetik yüzeyin üzerinde okunuyor.
- Kesikli kılavuzlar köşelerden dışa uzanıyor (CAD ipucu dili).
- 2B haritadaki dikdörtgenle **aynı oran ve aynı konum** (solda, çerçevenin sol
  yarısında).

### 7d. Gerçek kayıtla ölçüm

Aynı kayıt (`cihaz-ble-20261209-220630-350.bin`), çerçeve 30 × 30 m,
`gridRes` 30 (hücre adımı 1,0 m), üretim `origin` (20, 20):

```
montaj: 0 kapalı bileşen · 1 koridor · 0 tek duvar
kaynak: montaj · kutu: 1
plan: 4 köşe · 2 dikey + 2 yatay duvar · kapalı halka · 5,0 × 18,0 m
saha halkası: x 23..28 · y 20..38
sahne: x −12..−7 · z −15..+3   (çerçeve sınırı ±15)
```

Eski çıktı (ham tespit yolu) 3 × 30 m şeritti; artık yalnız montaj/gövde yoksa
kullanılır. `reports/canli-bina/plan.svg` de yeni kaynakla üretildi.

### 7e. Doğrulama ve sınırlar

| Kontrol | Sonuç |
|---|---|
| Odaklı paket (`buildingCorners`, `planOutlineWiring`, `buildingOutlineScene`) | **39 geçti · 0 hata** |
| `ui/live` + `livePlanView` (141 dosya) | **1 770 geçti · 0 hata** |
| `scripts/buildingPlanImage` (gerçek kayıt) | 2 geçti · `plan.svg` 5,0 × 18,0 m |
| Tam paket (ship içinde, dosya sırası shuffle) | **7 174 geçti · 98 atlandı · 0 hata** |
| `npm run build` · `git diff --check` | temiz |
| Sürüm | **0.4.892** iki kanala yayınlandı (ekran: "Güncelleme hazır · 0.4.891 → 0.4.892") |

Not: `ui/device/linkWiring.test.js` kaynak penceresi 900 → 1 600 karaktere çıktı;
çağrıya `bodies`/`assembly` alanları eklenince kesiliyordu. Denetlenen satırlar
AYNI (gevşetme yok). Sıra kapısı dosya sayısı değişmedi (44; bu turda yeni test
dosyası açılmadı).

- **Koridor iddiası sınırı:** montaj "koridor" der, "bina" demez. Kayıtta
  doğrulanmış yapı sınıfı yoktur; çizim ölçülen ayak izini anlatır.
- Plan tek bir montaj bileşeninden gelir; kayıtta birden çok KAPALI oda olsaydı
  en büyük halka çizilirdi (bölüm 1, madde 5).
- Diyagonal duvar ve yeraltı derinliği hâlâ kapsam dışı (bkz. bölüm 5).

## 8. Uygulamanın kendi kamera kadrajında doğrulama (14 Aralık 2026)

İstek: "CANLI 3D sekmesinde gerçek kayıtla planı aç ve 3B ekranda göründüğünü
ekran görüntüsüyle doğrula; harness yerine uygulamanın kendi kamera kadrajında
görünsün."

**Yöntem.** Uygulama gerçek Vite sayfasında açıldı (localhost:1420, CANLI 3D
sekmesi). Gerçek kayıt `cihaz-ble-20261209-220630-350.bin` (194 780 B)
uygulamanın KENDİ yükleme yolundan (`livePanel.loadLiveRecording`) verildi;
kaydın yanındaki `.meta.json` künyesi de taşındı: `fieldRoles` (x_pos #2 ·
y_pos #3 · bx/by/bz #4–#6 · b_mag #10), birim `m`, `mappingKey ble:PROTON`,
çerçeve 20 × 10 m. Oynatma sonuna kadar adımlandı (**kare 48/48**, 2 tespit).
Kamera hiç elle kurulmadı: kadrajı uygulamanın kendi kadraj kuralı kurdu; yalnız
tekerlekle yakınlaştırıldı (operatör hareketi).

**Görüntü.** `reports/canli-bina/plan-canli3d.png` (yakın plan:
`plan-canli3d-yakin.png`). Harness sayfası (`scripts/plan3dProof`) kullanılmadı.

Görüntüde görülen (benim gözlemim):

- Plan **kapalı dikdörtgen**: kalın duvar şeridi, dört köşede halka, kenar
  ölçüsü "1,5 m" duvarın DIŞINDA yazılı.
- Plan 3B sahnenin içinde, radar/manyetik yüzeyin üstünde ve CİHAZ işaretinin
  yanında; kadraj ekranın kendisi (STAGE · TACTICAL VIEW · 3D).
- Çizim ile 3B gövde aynı yerde: ayrı bir çizim kopyası yok.

**Ölçülen sınır (dürüstlük).**

- Uygulamanın kendi oynatmasında plan **1,5 m** kenarlıdır: 48. karede 2 metal
  tespiti vardır ve çerçeve kaydın künyesindeki 20 × 10 m alandır.
- Bölüm 7'deki **5,0 × 18,0 m** plan aynı kaydın BAŞKA nokta kümesinden gelir:
  `scripts/buildingPlanImage.mjs` ham satırları adım ızgarasına (30 × 30 m,
  hücre 1,0 m) çevirir. Uygulamanın oynatması yürüyüş izini/radar ızgarasını
  kullanır. İki çıktı aynı kayıttan ama aynı nokta kümesinden DEĞİLDİR;
  "uygulama 5 × 18 m çiziyor" denmez.
- Tarayıcıda masaüstü köprüsü yoktur: kaydedilmiş cihaz eşlemesi
  (`settings.json`) ve yan künye okunmaz. Yalnız `.bin` seçilirse kolonlar
  `#1…#12` kalır, nokta çıkmaz, plan da çizilmez. Ölçümde kaydın kendi künyesi
  verildi; masaüstü uygulaması bu künyeyi `.meta.json`tan kendisi okur.

**Doğrulama.**

| Kontrol | Sonuç |
|---|---|
| Ekran görüntüsü (760 × 950, gizli sekme → tek kare) | Plan kadrajda görünür |
| Oynatma | 48/48 kare · 2 tespit · ANALİZ "tamam" |
| Kod değişikliği | Yok — plan zaten çiziliyordu; görünürlük kusuru bulunmadı |
| Hedefli testler (`railTransition`, `livePanel`) | 142 geçti · 0 hata (teşhis denemesi geri alındı) |

## 9. İki plan 3B'de birlikte (14 Aralık 2026)

İstek: "uygulamanın kendi nokta kümesinden çıkan plan yalnız 1,5 m'lik bir halka;
raporda 5,0 × 18,0 m çıkan adım ızgarası yolunu da 3B ekranda çiz ve iki çıktının
neden farklı olduğunu ölçümle raporla."

- **Çizim:** aynı sahnede iki plan var. Konum yolu planı **camgöbeği**, adım
  ızgarası planı **turuncu** ve "adım ızgarası yolu" künyesiyle çizilir
  (`ui/live/liveStepGridPlan.js` → `liveScene.showStepGridOutline`; grup adı
  `liveStepGridOutline`, temizlikte konum planına dokunmaz).
- **Çalışma:** kayıt yüklenince ikinci plan bir kez kurulur (üretim zinciri:
  satırlar → `stepGridPoints` |B| → `buildDataGrid` → `analyzeLiveCells` →
  `planOutlineOf`); oynatma karesinde çizilir, oynatma durunca kalkar.
- **Kanıt:** `reports/canli-bina/plan-iki-yol-ekran.png` — gerçek kayıt, son kare
  (48/48), uygulamanın kendi kamerası. Turuncu 5,0 × 18,0 m halka (kenar
  ölçüleri 18,0 m / 5,0 m) ve camgöbeği 1,5 m plan aynı kadrajda.
- **Ölçüm ve sebep:** `reports/canli-bina/plan-iki-yol.md` (betik
  `scripts/canliPlanYollariProbe.mjs` yazar; sayılar elle yazılmaz).

Ölçülen özet (aynı kayıt, aynı hassasiyet):

| | Uygulamanın oynatması | Adım ızgarası yolu |
|---|---|---|
| Nokta | 0 konum · 38 iz noktası | 4 834 ızgara noktası |
| Çerçeve | 20 × 10 m, ızgara 40 | 30 × 30 m, ızgara 30 |
| Tespit | 2 | 6 |
| Plan | 1,5 × 0,8 m | 5,0 × 18,0 m |

Sebep TEK: nokta kümesi. Kayıtta konum kanalı reddediliyor (konum çifti sabit
büyüklüklü vektör — dönen eğim/yönelim), uygulama iz ızgarasını kullanıyor;
adım yolu aynı satırların TAMAMINI tarama sırası olarak 30 × 30 m kafese yayıyor.
Bu yüzden 5,0 × 18,0 m plan, 1,5 m halkanın büyük hâli değildir; ayrı bir
nokta kümesinin çıktısıdır ve ölçülmüş konum taşımaz.
