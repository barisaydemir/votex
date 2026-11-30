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
