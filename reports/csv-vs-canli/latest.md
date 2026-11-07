# Aynı kayıt, iki hat — canlı vs CSV

Tarih: 2026-10-29 15:15:04
Klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`

## Ne ölçülüyor

- **canlı**: `pointsFromRecordingBase64` (konum kapısı) → `buildDataGrid` → `analyzeLiveCells`
- **CSV**: `analyzeDepthSlices` — `pair` (kayıtlı eşlemenin konum çifti: `x_pos`/`y_pos`) · `pair_shuffled` (aynı koordinat, karışık |B|) · `scatter` (rastgele konum) · `row_order` (satır sırası)
- Cihazda derinlik kanalı kanıtlanmadığı için CSV tek dilimde koşar (`y=-1`, `sliceCount=1`).

## Ölçüm

| kayıt | satır | canlı nokta | canlı hücre | canlı (o/t/m) | CSV pair | CSV karışık | CSV rastgele konum | CSV adım | çift CV |
|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261029-110030-677.bin | 355 | 0 | 0 | 0/0/0 | 4/0/11 | 10/1/8 | 6/0/14 | 0/13/0 | 6.6% |
| cihaz-ble-20261029-105553-541.bin | 1797 | 0 | 0 | 0/0/0 | 1/0/5 | 3/0/2 | 0/1/14 | 0/1/0 | 15.8% |
| cihaz-ble-20261029-104841-255.bin | 6399 | 0 | 0 | 0/0/0 | 1/0/1 | 1/0/0 | 7/16/16 | 0/3/16 | 12.4% |
| cihaz-ble-20261029-103318-171.bin | 3255 | 3255 | 4 | 0/0/0 | 0/0/1 | 0/0/0 | 4/1/3 | 30/12/24 | 0.3% |

## Karar (sayılardan)

- konum kapısında duran kayıt: **3/4**
- canlı toplam: **0** yapı · **3255** nokta · **4** hücre (4 kayıt)
- CSV pair: **24** · karışık |B|: **25** · rastgele konum: **82** · adım ızgarası: **99**

Canlı hat nokta üretti ama yapı bulamadı: veri çizilen ızgarada çok az hücreye çöküyor (hücre sütunu) — bu bir eşik farkı değil, ölçülen geometrinin yokluğudur.
**Kontrol:** aynı koordinatlarda |B| karıştırıldığında **25**, konumlar rastgele dağıtıldığında **82** yapı bulundu (gerçek veri: **24**) → CSV'nin yapıları SİNYALDEN değil GEOMETRİ/ızgara dolgusundan doğuyor; bu sayı tespit kanıtı sayılamaz.

## Sınır

- Etiket (yer gerçeği) yok: hangi hattın "doğru" bulduğu söylenmez; yalnız **kanıt** farkı ölçülür.
- Cihazda derinlik kanalı kanıtlanmadı: CSV tek dilimde koştu, dilim sayısı karşılaştırılmadı.
- Konum çiftini 'konum' saymak bu ölçümün kararı değil; varyant uygulamanın mevcut alan eşlemesini (`x_pos`/`y_pos`) taklit eder.
