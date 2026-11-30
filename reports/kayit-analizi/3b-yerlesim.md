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

## Sınır

Ölçüm başsız (headless) koordinat/kadraj hesabıdır; gerçek tarayıcıda görsel
onay yapılmadı. Kamera yüksekliği/açısı `flyCameraPose` kuralından gelir,
değiştirilmedi.
