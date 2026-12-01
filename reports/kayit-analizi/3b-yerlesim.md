# Kayıt analizi 3B yerleşimi — cihaz ve objeler aynı yerde mi?

Soru (operatör): "kayıt analizde ve diğerlerinde obje bulunduğunda cihaz ve obje
nerede duruyorsa orada görünsün 3B ekranda."

Ölçüm: `VOTEX_PLACEMENT_AUDIT=1 npx vitest run scripts/recordingPlacementProbe.test.js`
(son 5 gerçek kayıt · üretim zinciri `analyzeRecording` → `recordingTrackOf` →
`recordingFramePlan`; ikinci yerleştirme kuralı yok).

## Bulgu 1 — KOORDİNATLAR DOĞRU

Tespitler zaten ölçülen sahnede duruyor: 5 kayıtta tespitlerin çoğu orijinde
değil (orijinde: 0/7 · 0/15 · 0/32 · 0/6 · 1/176) ve her tespitin en yakın cihaz
izi noktasına uzaklığı medyan **0,18–0,28 m** (p90 ≤ 0,86 m). Yani "obje yanlış
yerde" değil.

## Bulgu 2 — KADRAJ YALNIZ YAPILARA OTURUYORDU

Kamera çerçevesi `structureFrame3D` ile yalnız tespit kutularından geliyordu;
cihaz izi 22–30 m'ye yayıldığı için ekran dışında kalıyordu.

| kayıt | tespit | iz noktası | iz X (birim) | iz Z (birim) | en yakın iz medyan | yapı kadrajı r | cihazlı kadraj r | iz kadrajda |
| --- | ---: | ---: | --- | --- | ---: | ---: | ---: | :---: |
| cihaz-ble-20261128-155134-197.bin | 7 | 216 | −11…11 | −7,5…7,5 | 0,18 | 6,7 | 15,3 | ✓ |
| cihaz-ble-20261128-154722-590.bin | 15 | 289 | −11,5…11,5 | −4,5…4,5 | 0,25 | 8,0 | 15,0 | ✓ |
| cihaz-ble-20261128-135453-039.bin | 32 | 3 220 | −14,8…14,8 | −14,8…14,8 | 0,20 | 21,5 | 24,2 | ✓ |
| cihaz-ble-20261128-122836-148.bin | 6 | 113 | −2,75…2,75 | −4,5…4,5 | 0,28 | 3,2 | 6,8 | ✓ |
| cihaz-ble-20261128-122343-611.bin | 176 | 2 694 | −14,8…14,8 | −14,8…14,8 | 0,01 (min) | 22,9 | 23,7 | ✓ |

## Düzeltme

`recordingFramePlan` / `structureFrame3D` artık isteğe bağlı `track` alıyor;
kayıt paneli cihaz izini kadrajdan ÖNCE kurup veriyor. Böylece kamera yapıları ve
cihazı birlikte sığdırıyor — cihaz nerede duruyorsa orada, objeler nerede
ölçüldüyse orada görünüyor. İz yoksa (konum kanalı yok) davranış değişmiyor.

Canlı 3B zaten tüm sahne kökünü parça parça kadrajladığı için
(`liveScene.liveFraming` → `perPart`) cihaz işareti kadrajın içinde; kayıt
analizi bu eşitliğe getirildi.

## Sınır (0.4.728)

Ölçüm başsız (headless) koordinat/kadraj hesabıdır; gerçek tarayıcıda görsel
onay yapılmadı. Kamera yüksekliği/açısı `flyCameraPose` kuralından gelir,
değiştirilmedi.

# Tüm 3B yüzeylerde kadraj kanıtı (0.4.729)

Talep: cihaz izi ve objelerin AYNI kadrajda görünmesi kayıt analizi, canlı 3B,
HİBRİT ve CSV için kanıtlanmalı; "zaten kadrajlıyor" / "konum yok" iddiaları
koddan ve gerçek veriyle doğrulanmalı.

## Yöntem (ölçüm, varsayım değil)

`scripts/framingCoverageProbe.test.js` (opt-in) her yüzeyin **üretim kadraj
fonksiyonunu** koşar, sonra cihaz/tespit noktalarını kameranın gerçek
projeksiyonundan geçirir (`THREE.Vector3.project` → NDC). "Görüş hacminde"
ölçütü: `|NDC.x| ≤ 1`, `|NDC.y| ≤ 1`, `0 ≤ NDC.z ≤ 1`.

```
VOTEX_FRAMING_AUDIT=1 VOTEX_FRAMING_LIMIT=5 npx vitest run scripts/framingCoverageProbe.test.js
```

Yüzey başına üretim yolu:

| Yüzey | Kadraj kuralı (üretim) | Cihaz noktası |
|---|---|---|
| Kayıt analizi | `recordingFramePlan(dets, {track})` + `flyCameraPose` (2,6 / 0,95) | izin TÜM noktaları |
| Canlı 3B | `liveFraming` → `applyLiveFraming` (içerik parçaları) | izin SON noktasındaki prob işareti (y = 1,15/2 + 0,95) |
| HİBRİT | `frameHybridContent({world:"hybrid"})` → `contentPartsForWorld` | ayrı işaret YOK (şema: örnek noktalar) |
| CSV | `frameCsvIfNeeded` → `frameHybridContent({world:"csv"})` | ayrı işaret YOK (şema: örnek noktalar) |

## Sonuç — 5 gerçek kayıt (aynı veri kümesi)

| Kayıt | Nokta | Tespit | Kayıt izi | Kayıt tespit | Canlı işaret | Canlı tespit | HİBRİT 8 köşe | CSV 8 köşe |
|---|---:|---:|---|---|---|---|---|---|
| …155134-197 | 216 | 7 | 216/216 | 7/7 | 1/1 | 7/7 | 8/8 | **6/8 → 8/8** |
| …154722-590 | 289 | 15 | 289/289 | 15/15 | 1/1 | 15/15 | 8/8 | **6/8 → 8/8** |
| …135453-039 | 3 220 | 32 | 3220/3220 | 32/32 | 1/1 | 32/32 | 8/8 | **6/8 → 8/8** |
| …122836-148 | 113 | 6 | 113/113 | 6/6 | 1/1 | 6/6 | 8/8 | **6/8 → 8/8** |
| …122343-611 | 2 694 | 176 | 2694/2694 | 176/176 | 1/1 | 176/176 | 8/8 | **6/8 → 8/8** |

NDC'de en büyük sapma (kadraj payı):

| Kayıt | Kayıt izi max \|x\|,\|y\| | Kayıt tespit max \|x\|,\|y\| | Canlı tespit max \|x\|,\|y\| | CSV/HİBRİT köşe max \|x\|,\|y\| |
|---|---|---|---|
| …155134-197 | 0,114 / 0,330 | 0,089 / 0,351 | 0,601 / 0,412 | 0,539 / 0,873 |
| …154722-590 | 0,301 / 0,262 | 0,182 / 0,175 | 0,380 / 0,351 | 0,539 / 0,873 |
| …135453-039 | 0,358 / 0,347 | 0,309 / 0,345 | 0,687 / 0,440 | 0,535 / 0,869 |
| …122836-148 | 0,236 / 0,220 | 0,143 / 0,267 | 0,482 / 0,397 | 0,539 / 0,873 |
| …122343-611 | 0,357 / 0,357 | 0,325 / 0,330 | 0,805 / 0,705 | 0,536 / 0,869 |

## Bulunan gerçek hata (CSV) ve düzeltme

**Ölçüm:** CSV 3B'de varsayılan kamera pozu `(26, 18, 30)`
(`ui/viewer/scene.js`) 30 m'lik havuzun **2 köşesini görüş hacminin dışında**
bırakıyordu (8 köşeden 6'sı içeride; max `|NDC.y|` > 1). HİBRİT analizi
uygulanınca kendi kadrajını kuruyor (`frameWorldView` → `frameHybridContent`),
CSV bu kuralı HİÇ almıyordu (`rebuildCsvIfNeeded` → `addCsvOverlayToScene`,
kadraj çağrısı yok). Yani CSV yüklenince içerik "3D" düğmesine basılana kadar
ekran dışında kalabiliyordu.

**Düzeltme:** `csvOverlay.frameCsvIfNeeded` — çizilen CSV içeriğinin 8 köşesini
`Vector3.project` ile ölçer; kapsamıyorsa HİBRİT'in kadraj kuralını
(`frameHybridContent({world:"csv"})`) kurar. İçerik zaten kapsanıyorsa kamera
KIPIRDAMAZ (filtre/derinlik kaydırıcısı yeniden kurulumlarında görünüm ezilmez);
gizli CSV katmanında da kurmaz. `addCsvOverlayToScene` sonunda çağrılır.

**Regresyon testi:** `ui/viewer/__tests__/csvFraming.test.js` (4 test):
(1) varsayılan kamera 8/8 kapsamıyor (ölçülen taşma), (2) kadraj kurulunca
8/8 içeride, (3) ikinci çağrı kamerayı oynatmıyor, (4) gizli katmanda kurmuyor.

## HİBRİT / CSV'de ayrı cihaz işareti neden yok (şema kanıtı)

- CSV/hibrit veri şeması **örnek noktası** taşır: `{x, y, z, magnetic}`
  (`ui/viewer/csvFilter.js` `computeBounds`/`filterUnderground` sözleşmesi).
  Zaman damgası, sıra numarası veya cihaz pozu YOK — "iz" yeniden kurulamaz.
- Kayıt analizinde iz `recordingTrackOf` ile dosyanın kendi sıralı konum
  kayıtlarından gelir; canlı 3B'de prob işareti canlı akışın son noktasıdır.
- CSV/hibritte çizilen içerik zaten bu örnek noktalarıdır (nokta bulutu/heatmap/
  izosurface/yapılar); kadraj kapsaması bu içeriğin 8 köşesiyle ölçüldü (8/8).
  Ayrı bir "cihaz" işareti eklemek, veride olmayan bir sıra/poz uydurmak olurdu.

# 3D RADAR sekmesi — cihaz izi ve tespitler aynı kadrajda (0.4.730)

Kapsam (operatör): yalnız CANLI 3D · 3D RADAR · KAYIT ANALİZİ. CANLI 3D ve
kayıt analizi yukarıdaki ölçümlerle kanıtlı; bu turda **3D RADAR sekmesi**
ölçüldü ve kadraj hatası bulundu.

## Yöntem

`VOTEX_RADAR_FRAMING_AUDIT=1 npx vitest run scripts/radarFramingProbe.test.js`
(son 3 gerçek kayıt). Zincir ÜRETİMDEN: `analyzeRecording` → çizilen içerik
(`buildDepthCloudData`, `buildAnomalyOutlines`, `buildVoxelPositionTrack`) →
üretim kamera pozu `radarDataPose` → `THREE.Vector3.project` (NDC). Ölçüt:
`|x|,|y| ≤ 1`, `0 ≤ z ≤ 1`.

## Bulgu — 3D RADAR kadrajı cihazı DIŞARIDA bırakıyordu

| Kayıt (29,8 × 29,8 m) | Derinlik hücresi | Tespit merkezi | Tespit ayak izi | Konum izi | Cihaz işareti |
|---|---|---|---|---|---|
| …125602-454 (önce) | 3514/3937 (%89, max \|x\| 1,030 · \|y\| 1,843) | 54/60 (%90) | 465/524 (%89) | 2934/3072 (%96, max \|x\| 1,164) | **0/1 (max \|x\| 1,098)** |
| …125602-454 (sonra) | **3937/3937** | **60/60** | **524/524** | **3072/3072** | **1/1** |
| …124014-152 (sonra) | **3725/3725** | **167/167** | **1480/1480** | **3072/3072** | **1/1** |
| …120326-231 (sonra) | **3523/3523** | **317/317** | **2930/2930** | **3072/3072** | **1/1** |

Kök neden: eski `radarFitPose` mesafeyi yalnız metraj + tepe derinlikten
(`radius = hypot(span/2, depth·0,4)`, `distance = radius · 2,1`) tahmin ediyordu;
29,8 m'lik sahnede içerik dikey/yatay görüş hacmini aşıyordu. NDC sapması
`|y| 1,843`'e kadar çıkıyordu.

## Düzeltme (tek kural)

- `radarDataPose(cells, frame, unit, { track, anomalies })` artık ÇİZİLEN
  içeriğin sınır kutusunu kurar: derinlik bulutu (motorda nasıl yerleşiyorsa
  `buildDepthCloudData` ile aynı), tespitlerin ölçülen ayak izi köşeleri ve
  konum izi + imleç.
- `radarFitPose({ bounds, fovDeg, aspect })` kamerayı bu kutunun 8 köşesini
  kapsayan küre/konik kuralıyla kurar (hedef kutunun merkezi; dar eksen —
  yatay/dikey — seçilir). `bounds` yoksa metraj/derinlikten kutu kurulur, yani
  eski çağrı yolu korunur.
- Radar **veri yokken** açılırsa kamera sabit poza kilitlenir; ilk ölçüm
  geldiğinde kadraj bir kez içeriğe oturur. Tarama büyüyüp çerçeve değişirse
  kadraj tazelenir — **yalnız kamera hâlâ otomatik pozdaysa**; operatörün elle
  oynattığı görünüm ezilmez (`_autoFitPose` + `autoFitOwnsCamera`).

Sabit kilidin pozu da ölçüldü: (22,16,24) → hücre 3936/3937 · 3721/3725 ·
3520/3523, iz 3070/3072, max \|x\| 1,014 · \|y\| 1,076 — küçük ama gerçek
kırpma; ilk veri kadrajı bunu kapatır.

## Regresyon

- `ui/ui/radarFraming.test.js` (6): kutunun 8 köşesi yatay ve dar (dikey)
tuvallerde içeride · çerçeve dışındaki konum izi kutuya girer · tespit ayak
izi köşeleri içeride · iz/tespit yokken yalnız bulut sınırı.
- `voxelRadarController.test.js` (+2): ilk veride kadraj kurulur ve sonraki
turda ezilmez · tarama büyürse otomatik kadraj tazelenir, operatör kamerası
ezilmez.
- Sonda: `scripts/radarFramingProbe.test.js` (opt-in), yukarıdaki 3 gerçek
kayıtta 100 %.

## Sınır

- Kanıt **başsız projeksiyon ölçümüdür**; 3D RADAR sekmesi gerçek tarayıcıda
  gözle doğrulanmadı (projede başsız WebGL ekran görüntüsü altyapısı yok).
- Radar kamerası kutuya göre uzaklaştığı için harita önceki 31,4 m'lik tahmin
  pozuna göre daha küçük görünür (kırpma yok, doluluk ~%55–70). Operatör
  "Veriye sığdır" ile bu kadrajı her zaman yeniden kurabilir.
- Sonda konum izini kayıt izinden (`recordingTrackOf`) alır; canlı yol aynı
  koordinat sözleşmesini (`buildVoxelPositionTrack`) kullanır, ancak canlı BLE
  zamanlaması simüle edilmedi.

## Sınır (0.4.729)

- Kanıt **başsız projeksiyon/kadraj ölçümüdür**; gerçek tarayıcıda ekran
görüntüsü alınmadı. Projede başsız WebGL ekran görüntüsü altyapısı yok;
bu yüzden "görsel olarak doğrulandı" DENMİYOR. Uygulamada CSV yükleyip 3B'ye
geçince içeriğin kadrajda olduğu gözle teyit edilmelidir.
- Canlı 3B ölçümü sahne içeriğinin geometrisini (yüzey plakası + prob + tespit
kutuları) üretim kadraj fonksiyonuna verir; canlı yüzeyin kendi `drawSurface`
çağrısı ayrı testlerde (`ui/live/__tests__/liveSurface.test.js`) doğrulanıyor.

## CANLI 3D sekmesi — kadraj sözleşmesi (0.4.731)

Operatör: "3D RADAR'da düzelttiğimiz kadraj sorunu CANLI 3D sekmesinde de var;
kanıtla, sonra düzelt." Önce ölçüldü, sonra tek kural uygulandı.

### Yöntem (başsız projeksiyon, üretim fonksiyonları)

`scripts/liveContentFramingProbe.test.js` (opt-in
`VOTEX_LIVE_CONTENT_AUDIT=1`): gerçek kayıt → `analyzeRecording`
(`built.cells/frame/gridRes/stats`) → üretim sahnesi `updateLiveScene` → üretim
kadrajı → analiz gövdeleri `showLiveStructures`. Sahnedeki **görünür her
yaprağın** 8 dünya köşesi `Vector3.project` ile NDC'ye çevrilir; ölçüt
`|x|,|y| ≤ 1`, `0 ≤ z ≤ 1`. İkinci bir kadraj matematiği yok; sonda yalnız
üretim fonksiyonlarını çağırır. Ayrıca CANLI 3D > PROB & RADAR kilidi
(`frameFitDistanceM` + `flyCameraPose`) **tüm ölçülmüş aday hedefler** için
tarandı (60–317 aday/kayıt).

### Bulgu — kadraj içeriğin büyümesini izlemiyordu

Yüzey kadrajı kuruluyor, gövdeler **sonra** ekleniyordu; eş zamanlı analiz
(`runLiveAnalysis({refit:false})`) kameraya dokunmuyor, otomatik kadraj imzası
da yalnız çerçeve + nokta sayısını görüyordu. Geniş tuvalde (oran 1,8) yüzey
kadrajı yatayda sığdığı için dikey pay daralıyor, derinlik gövdeleri ekran
dışına taşıyordu. 3 gerçek kayıt, 3 tuval oranı, aynı sahne:

| kayıt | oran | önce içeride | önce max |Y| | kamera taşındı | sonra içeride | sonra max |Y| |
|---|---|---|---|---|---|---|
| cihaz-ble-…125602 | 1,413 | 3264/3264 | 0,909 | 2,09 m | 3264/3264 | 0,749 |
| cihaz-ble-…125602 | 0,600 | 3264/3264 | 0,416 | 2,14 m | 3264/3264 | 0,343 |
| cihaz-ble-…125602 | **1,800** | **3208/3264 (98,3 %)** | **1,100** | 3,65 m | **3264/3264** | 0,823 |
| cihaz-ble-…124014 | 1,413 | 8288/8288 | 0,899 | 1,95 m | 8288/8288 | 0,756 |
| cihaz-ble-…124014 | 0,600 | 8288/8288 | 0,416 | 1,96 m | 8288/8288 | 0,350 |
| cihaz-ble-…124014 | **1,800** | **8258/8288 (99,6 %)** | **1,097** | 3,78 m | **8288/8288** | 0,827 |
| cihaz-ble-…120326 | 1,413 | 15016/15016 | 0,936 | 1,89 m | 15016/15016 | 0,793 |
| cihaz-ble-…120326 | 0,600 | 15016/15016 | 0,429 | 1,91 m | 15016/15016 | 0,364 |
| cihaz-ble-…120326 | **1,800** | **14850/15016 (98,9 %)** | **1,146** | 5,21 m | **15016/15016** | 0,826 |

Ölçülen taşma: en geniş tuvalde 56, 30 ve 166 köşe ekran dışında (dikey NDC
1,10–1,15). Düzeltmeden sonra **taşma 0**; dar/dikey tuvalde de 0.

Ek ölçüm: PROB & RADAR kilidi tüm aday hedeflerde zaten %100 (kilit mesafesi
çerçeve kutusundan hesaplandığı için uzaklaşıyor); orada taşma bulunmadı.

### Düzeltme (tek kural, radar sözleşmesinin aynısı)

- `ui/live/liveSurface.js`: kadraj kurulduğunda **içerik sınır kutusu** ve
  **otomatik poz** saklanır (`rememberFramedPose`).
- Yeni `refitIfContentGrew`: yeni içerik kutusu son kadrajın kutusunu 0,05 m'den
  fazla aşıyorsa (`viewFit.boxExtendsOutside`) ve kamera hâlâ otomatik pozdaysa
  (`autoPoseHeld`; yumuşak uçuş hedefi de "bizim poz" sayılır) kadraj aynı
  yoldan (`refitSurface`) tazelenir.
- Operatör kamerayı elle oynattıysa poz tutmaz → **dokunulmaz** (onun çerçevesi
  kazanır). Radar tarafına dokunulmadı.
- Panel: eş zamanlı analizde (`refit:false`) ve sekme dönüşünde gövdeler geri
  konduktan sonra bu kural çağrılır; elle 🔎 analizi eskisi gibi anında kurar.

### Regresyon

- `ui/live/__tests__/liveSurface.test.js` +2 (toplam **38**): içerik sonradan
  büyürse otomatik pozda tazelenir (kamera >1 m taşınır, ikinci çağrı `false`) ·
  operatörün elle oynattığı kamera korunur (kamera pozu bit bit aynı).
- Radar odaklı testler korunuyor: `radarFraming.test.js` (6),
  `voxelRadarController.test.js` (25) — yeşil.
- Sonda 3 gerçek kayıt × 3 oran: `refitApplied: true`, sonrası %100 (yukarıdaki
  tablo).
- Tam paket: **442 dosya / 5408 test geçti**, 62 atlandı; `npm run build` ✓;
  `git diff --check` temiz.

### Sınır (0.4.731)

- Kanıt **başsız projeksiyon ölçümüdür**; gerçek tarayıcıda ekran görüntüsü
  alınmadı (projede başsız WebGL ekran görüntüsü altyapısı yok). "Görsel olarak
  doğrulandı" DENMİYOR; uygulamada geniş pencerede CANLI 3D açılıp gövdelerin
  kadrajda olduğu gözle teyit edilmelidir.
- Taşma, gerçek kayıtların gövdeleriyle üretildi; canlı BLE zamanlaması ve
  operatörün elle zoom'u simüle edilmedi (elle poz kuralı testle korunuyor).
- Tazelenen kadraj içeriğe göre uzaklaşır (geniş tuvalde kamera ~3,7–5,2 m
  geriye); doluluk azalır, kırpma olmaz.

## CANLI 3D sekmesi — içerik büyümesi YUMUŞAK tazelenir (0.4.732)

Operatör bildirimi: "CANLI 3D'de içerik büyüyünce kadraj `refitIfContentGrew`
ile aniden zıplıyor; pencere büyümesindeki gibi yumuşak uçuşla tazelensin."

### Sorun (ölçülen)

0.4.731'te içerik büyümesi kadrajı `refitSurface` ile **anında** kuruyordu:
pencere büyümesi yumuşak uçuş kullanırken (`drawSurface` → `startFramingGlide`),
sonradan çizilen gövdeler için kamera tek karede ışınlanıyordu. Kadrajın kendisi
doğruydu; eksik olan **geçiş**ti.

### Düzeltme (tek kural, ikinci kadraj yolu yok)

- `ui/live/liveSurface.js` → `refitSurface` yeni `soft` seçeneği alır:
  `soft:true` kadrajı pencere büyümesiyle **AYNI** yoldan kurar
  (`startFramingGlide`, 520 ms smoothstep); uçuş kurulamazsa (rAF yok) eskisi gibi
  anında uygular. Varsayılan `soft:false` → 🎯 düğmesi, açı ön ayarı ve
  HARİTA ÜSTÜ ekseni **anında** kalır (operatörün kendi isteği).
- `refitIfContentGrew` artık `soft:true` geçer. Kural değişmedi: içerik kutusu son
  kadrajın kutusunu 0,05 m'den fazla aşıyorsa VE kamera otomatik pozda
  (`autoPoseHeld`; uçuş hedefi de "bizim poz" sayılır) tazelenir; operatörün elle
  oynattığı kamera korunur.
- Uçuş sırasında yeni içerik gelirse kamera **şu anki pozdan** yeniden hedeflenir
  (`startFramingGlide` kendi iptalini yapar) — sıfırdan başlayan bir sıçrama yok.

### Kanıt (başsız projeksiyon ölçümü)

Sonda `scripts/liveContentFramingProbe.test.js` artık kadraj uçuşunu deterministik
karelerle oturtur (`runFrames`: rAF kuyruğu + 5 s zaman ilerletme; ikinci kadraj
kuralı yazılmadı, uçuşun kendi hedefi koşar) ve "oturmuş kadraj" üzerinde ölçer.
3 gerçek kayıt × 2 oran (0,6 · 1,8):

| Kayıt | Oran | Kamera taşınması | Önce içeride | Sonra içeride | max \|Y\| önce → sonra |
|---|---|---|---|---|---|
| `…-125602-454` | 1,8 | 3,65 m | 3208/3264 | **3264/3264** | 1,100 → 0,823 |
| `…-125602-454` | 0,6 | 2,14 m | 3264/3264 | 3264/3264 | 0,416 → 0,343 |
| `…-124014-152` | 1,8 | 3,78 m | 8258/8288 | **8288/8288** | 1,097 → 0,827 |
| `…-124014-152` | 0,6 | 1,96 m | 8288/8288 | 8288/8288 | 0,416 → 0,350 |
| `…-120326-231` | 1,8 | 5,21 m | 14850/15016 | **15016/15016** | 1,146 → 0,826 |
| `…-120326-231` | 0,6 | 1,91 m | 15016/15016 | 15016/15016 | 0,429 → 0,364 |

Yumuşak uçuş **aynı hedef poza** oturuyor: taşınma miktarları (3,65 / 3,78 / 5,21 m)
ve sonrası içeride sayıları 0.4.731'in ani tazelemesiyle birebir aynı; değişen
tek şey geçişin kare kare olması.

### Regresyon

- `ui/live/__tests__/liveSurface.test.js` (39 test): içerik büyümesi artık
  `surface.flight` başlatır ve kamera **aynı karede 0 m** kalır; uçuş sırasında
  ikinci çağrı `false`; kareler oturunca kamera hedefe varır. Yeni test: ilk 60 ms'de
  alınan yol toplam yolun **altında** (tek kare sıçraması yok), uçuş sonunda
  `autoPoseHeld` doğru ve tazeleme istemiyor.
- `ui/live/__tests__/livePanel.test.js` (94 test) yeşil: panel yolu değişmedi.
- Radar odaklı testler korunuyor: `radarFraming.test.js` (6),
  `voxelRadarController.test.js` (25).
- Tam paket: **442 dosya / 5409 test geçti**, 62 atlandı; `npm run build` ✓;
  `git diff --check` temiz. Rust'a dokunulmadı (cargo check gerekmiyor).

### Sınır (0.4.732)

- Kanıt **başsız projeksiyon ölçümüdür**; gerçek tarayıcıda 520 ms'lik geçişin
  algısı gözle doğrulanmadı (başsız WebGL ekran görüntüsü altyapısı yok).
- Sonda kareleri elle boşaltır (deterministik); gerçek rAF ritmi ve canlı BLE
  zamanlaması simüle edilmedi.
- Otomatik analiz aralığı (varsayılan 2,5 s) uçuş süresinden (0,52 s) uzun olduğu
  için art arda gelen tazelemeler üst üste binmez; operatör 1 s seçerse tazeleme
  uçuş sırasında aynı yoldan (`startFramingGlide`) yeniden hedeflenir.

## CANLI 3D kadraj yolu — sadeleştirme ve kalan açıklar (0.4.733)

0.4.731/0.732'de eklenen kadraj yolu taze gözle tarandı: tekrarlar, gereksiz
durum ve kalan açıklar.

### Kaldırılan tekrarlar

- **Üç kopya tek yola indi.** "Kadrajı uygula + pozu/kutuyu kaydet + `framed`/
  `framedFrame` işaretle" bloğu `drawSurface` · `refitSurface` · `releaseScanUp`
  içinde üç kez yazılıydı. Yeni `applyFraming(surface, stage, framing,
  {glide, invalidate})` tek karar yeri: uçuş → kurulamazsa anında, sonra
  `rememberFramedPose` + bayraklar. Üçü de onu çağırır.
- **`soft` bayrağı kaldırıldı.** `refitSurface`e eklenen `soft` yalnız tek
  çağıranda (`refitIfContentGrew`) kullanılıyordu ve fonksiyonun içinde ikinci
  bir "uçuş mu anında mı" dalı açıyordu. Artık `refitSurface` = operatör yolu
  (her zaman ANİ: 🎯 · açı ön ayarı · HARİTA ÜSTÜ ekseni), büyüme yolu ise kendi
  `applyFraming(..., {glide:true})` çağrısını yapar. Her fonksiyonun TEK
  davranışı var.
- **Bayrak koşulu dürüstleşti.** `framed`/`framedFrame` artık yalnız kadraj
  gerçekten kurulduysa yazılır (eskiden `applyLiveFraming` başarısızken de
  `framed = true` yazılıyordu — "kuruldu" yalanı).
- **Sondada ikinci rAF kuyruğu silindi.** `runFrames` (16 satır) proje kuralının
  yasakladığı ikinci kare stub'ıydı; sonda artık ortak
  `hybrid/__tests__/helpers/headlessScene` (`installDomStubs` + `flushFrames` +
  `restoreDomStubs`) kullanıyor. Yan etki: DOM stub'ı canvas sağladığı için
  billboard künyesi de çiziliyor — ölçülen köşe sayısı 3264 → 3272 (daha
  kapsamlı, hepsi içeride).
- **İki büyüme testi tek testte birleşti**, tekrar eden sahne kurulumu
  `framedStage()` yardımcısına taşındı.

Net: **+99 / −108 satır** (üç kod dosyası); davranış aynı, kural sayısı azaldı.

### Ölçüm (aynı sonda, aynı hedefler)

3 gerçek kayıt × 2 oran, uçuş oturtulduktan sonra: kamera taşınması
**3,65 · 3,779 · 5,212 m** (0.4.732 ile birebir), sonrası **3272/3272 ·
8296/8296 · 15024/15024** içeride, max |Y| 0,824 · 0,828 · 0,828. Yani
sadeleştirme kadrajı değiştirmedi.

### Kalan açıklar (değerlendirme)

| Durum | Sonuç |
|---|---|
| **Sonda / radar konisi** | Açık YOK: aynı `updateLiveScene` çiziminde, kadrajdan ÖNCE ekleniyor → kutuya giriyor. Sonda kategorisi zaten %100. |
| **Ölçülen derinlik (aşağı)** | Kapsanıyor: kutu 3B (AABB), büyüme `boxExtendsOutside`e takılıyor ve `perPart` fit derinliği de ölçüyor. **Yeni test** bunu kilitler: yalnız −y'ye 8 m inen içerik tazeleme başlatır ve oturunca 8 köşe de NDC içinde. |
| **"Üzerine inşa" hayaletleri** | **Bilinçli kapsam dışı**: grup `fitExclude:true` taşır — ÇIKARIMSAL içerik operatörün kamerasını oynatmaz. Hayalet kadraj dışına taşarsa tazelenmez; bu tasarım kararıdır, eksik değil. |
| **HUD derinlik ölçeği / alt künye** | Sahne geometrisi değil (DOM HUD, `showStageDepthFocus`) → kadraja etkisi yok. |
| **Seçim · radar hedef kilidi** | `focusLiveStructures` geometri eklemez; kilitliyken `autoPoseHeld` yanlış döner ve tazeleme zaten dokunmaz — kilit bozulmaz. |
| **Yeni çizim yolu** | Kural başlığa yazıldı: sonradan içerik çizen her yol `refitIfContentGrew` çağırmalı (panelde 2 yer: analiz ve sekme dönüşü). |

### Regresyon

- `ui/live/__tests__/liveSurface.test.js` **39** test (büyüme: yumuşak uçuş +
  birleşik sıçrama/oturma testi + derinlik testi + elle kamera), `livePanel`
  **94** test — yeşil.
- Sonda (opt-in): 3 kayıt × 2 oran geçti, `structuresAfterFrame` tüm köşeler içeride.
- Tam paket **442 dosya / 5409 test geçti**, 62 atlandı; `npm run build` ✓;
  `git diff --check` temiz.

### Sınır (0.4.733)

- Kanıt yine **başsız projeksiyon ölçümü**; 520 ms'lik geçişin gerçek tarayıcıda
  algısı gözle doğrulanmadı.
- Derinlik testi sentetik bir kutu ile kuruldu (üretim derinlik çubuğu HUD'dur);
  amaç kuralı (3B kutu + parça fiti) kilitlemek, nesne ölçümü değil.

# Kadraj sözleşmesi İKİ YÖNLÜ (0.4.734)

Talep: tek bir uzak/hatalı parça tüm haritayı küçültmesin; içerik küçülünce ya
da radar kilidi çözülünce kamera **otomatik pozdayken** yumuşak geri yaklaşsın;
operatörün 520 ms'lik uçuşu bir dokunuşla **anında** iptal olsun.

## Yöntem

Opt-in sonda `scripts/liveContentFramingProbe.test.js` → `framingContract`:
3 gerçek kayıt (`%APPDATA%\Votex\recordings`), üretim zinciri
`analyzeRecording` → `updateLiveScene` → `liveFraming` → `refitSurface`;
ölçümler kamera mesafesi, NDC köşe kırpması, tur başına tazeleme (salınım) ve
"kadraj dışı" sayısı. Komut:

```
VOTEX_LIVE_CONTENT_AUDIT=1 VOTEX_LIVE_CONTENT_LIMIT=3 npx vitest run scripts/liveContentFramingProbe.test.js
```

## Öncesi (0.4.733) — sözleşme TEK YÖNLÜYDÜ

Sahneye kadrajdan 60 m uzağa **tek** 1 m'lik parça eklendi:

| kayıt | tespit | taban | +60 m aykırı | hareket | aykırı kadrajda | taban içeride |
| --- | ---: | ---: | ---: | ---: | :---: | :---: |
| cihaz-ble-…-125602-454 | 60 | 52,428 m | **95,849 m** | **+48,994 m** | 8/8 | 3 272/3 272 |
| cihaz-ble-…-124014-152 | 167 | 52,142 m | **95,305 m** | **+48,704 m** | 8/8 | 8 296/8 296 |
| cihaz-ble-…-120326-231 | 317 | 52,405 m | **95,590 m** | **+48,784 m** | 8/8 | 15 024/15 024 |

Harita yarıya küçülüyor, aykırı parça **kadrajın içine** alınıyor, arayüzde
"kadraj dışı" satırı yok (`offFrame: null`). Tespitler silinince
(`shrank: false`) kamera 95,8 / 95,3 / 95,6 m'de **kalıyor** (hareket 0,000):
içerik küçülmesi hiç geri alınmıyordu. Radar kilidi çözülünce dönüş kuralı da
yoktu (`returnToAutoPose` yok).

## Eşik neden 2,5 × p95 (veriden)

Parça dağılımı (gerçek kayıtlar, aykırı EKLENMEDEN):

| kayıt | parça | p95 (m) | max (m) | **max/p95** |
| --- | ---: | ---: | ---: | ---: |
| …-125602-454 | 408 | 16,19 | 30,27 | **1,87** |
| …-124014-152 | 1 036 | 19,11 | 33,57 | **1,76** |
| …-120326-231 | 1 877 | 16,40 | 29,26 | **1,79** |

Seçilen eşik **2,5** en kötü gerçek oranın %34 üstünde → gerçek geniş saha
kırpılmıyor (sonda: `baseInside` her kayıtta %100, süzgeç gerçek kayıtlarda
0 parça kırptı). 60 m'lik sentetik aykırı oranı ~3,3–3,7'ye çıkar → yakalanır.

- **Ankraj medyan merkez:** birleşim kutusunun merkezi 60 m'lik parçayla
  28 m'ye kayıp aykırıyı gizledi (ilk uygulamada ölçüldü: `outliers: 0`).
  Medyan ankraj kaymaz.
- **Pay tavanı %5:** aynı anda parçaların %5'inden fazlası kırpılmaz; veri
  bozulursa süzgeç kapanır, "kitlesel kırpma" olmaz.
- **Tekilleştirme:** `contentPartsForWorld` katman etiketi hem grupta hem
  çocukta olduğunda aynı yaprağı iki kez topluyordu (tek aykırı = 2 parça,
  parts 811→408). Aynı yaprak artık bir kez sayılıyor; "kadraj dışı: 1" doğru.

## Sonrası (0.4.734)

Aynı sonda, aynı 3 kayıt:

| kayıt | taban | aykırı ile | hareket | aykırı kadrajda | "kadraj dışı" | salınım |
| --- | ---: | ---: | ---: | :---: | :---: | ---: |
| …-125602-454 | 52,428 m | **52,428 m** | **0,000 m** | 0/8 | **1** | 0 |
| …-124014-152 | 52,142 m | **52,142 m** | **0,000 m** | 0/8 | **1** | 0 |
| …-120326-231 | 52,405 m | **52,405 m** | **0,000 m** | 0/8 | **1** | 0 |

Taban içerik yine %100 kadrajda (`3 272/3 272 · 8 296/8 296 · 15 024/15 024`).

**Materyal küçülme** (aykırı olmayan 25 m parça eklenip silinir):
62,366 → 52,428 m (**−9,938 m**), 61,823 → 52,142 (**−9,681 m**),
62,107 → 52,405 (**−9,702 m**); sonraki 5 turda tazeleme **0** (histerezis:
kutu kaydedildiği için salınım yok).

**Operatör elle oynattıysa:** büyüme de küçülme de `false`, kamera hareketi
**0,000 m** (üç kayıtta).

**Radar kilidi çözülünce:** kilitli poz otomatik pozdan 33,605 / 48,036 /
37,438 m uzaktaydı; `returnToAutoPose` sonrası **0,000 m** (üç kayıtta,
`applied: true`). Kilit yokken (operatör pozu 6,000 m uzakta) aynı dönüş
6,000 → **0,000 m**.

**Gerçek tespitler silinince:** kutu yalnız %1,6 küçülüyor (52,428 → 51,579 m;
yüzey baskın) — "belirgin küçülme" eşiğinin (8) altında, kamera kıpırdamıyor
(0,000 m). Görünür dönüş, kutu gerçekten küçüldüğünde (materyal test) ve radar
kilidi çözüldüğünde oluyor.

## Uygulama

- `ui/hybrid/viewFit.js`: `selectFitBoxes` (p95 × 2,5 · medyan ankraj · %5
  tavan), `contentFraming({ trimOutliers })` → `fitBox` + `outliers`,
  `contentPartsForWorld` tekilleştirme.
- `ui/live/liveScene.js`: `liveFraming` süzgeci açar.
- `ui/live/liveSurface.js`: `refitIfContentChanged` (büyüme 5 cm · küçülme
  %8 köşegen), `returnToAutoPose` (kayıtlı otomatik poz), `offFrameCount`,
  `offFrameNote`, `startFramingGlide` → `controls "start"` iptali (dinleyici
  sökülür; bizim programatik yazımız olay yaymaz).
- `ui/live/livePanel.js`: yeni API adları, kilit çözülünce dönüş (kilitten
  sonra operatör hareketi varsa dönmez), "kadraj dışı: N" satırı
  (`live-refit-note`).

## Testler

- `ui/live/__tests__/liveSurface.test.js` **45** (yeni: küçülme + histerezis,
  elle poz koruması, `start` iptali + kamera kalır + dinleyici sökülür,
  `returnToAutoPose`, aykırı süzgeç + "kadraj dışı: 1", `offFrameNote`).
- `ui/hybrid/__tests__/viewFit.test.js` **49** (yeni: `selectFitBoxes` dar
  dağılım / tek aykırı / kitle kırpma / <3 parça / eşik ölçümün üstünde;
  `contentFraming` kırpma mesafeyi şişirmez).
- Tam paket **442 dosya / 5 421 test geçti**, 63 atlandı; `npm run build` ✓;
  `git diff --check` temiz.

## Kalan riskler

- Eşik p95'e dayalı: bir sahnede parçaların %5'inden fazlası gerçekten
  dağınıksa süzgeç kapanır (eski, geniş kadraj) — bilinçli güvenlik tavanı.
- 20'den az parçalı sahne: tek uzak parça payı %5 tavanını aşabilir → kırpılmaz
  (testler 40 parçalı çekirdekle kuruldu; gerçek kayıtlar 408+ parça).
- Küçülme eşiği %8: gerçek tespit silinmesi (%1,6) bilinçli olarak kamera
  oynatmaz; "belirgin küçülme" tanımı bu.
- Panel bağlantısı (kilit çözülünce dönüş, "kadraj dışı" satırı) üretim
  fonksiyonları + sonda ile doğrulandı; **gerçek tarayıcıda gözle bakılmadı**.
- `start` iptali testte sahte `controls` ile; gerçek OrbitControls programatik
  `position/target` yazımında `start` yaymaz (three davranışı) — varsayım
  testle ve üretim kodunun yalnız `controls.update()` çağırmasıyla sınırlı.
