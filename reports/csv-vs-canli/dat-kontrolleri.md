# Gerçek .dat dosyaları — CSV bulguları sinyale mi geometriye mi bağlı?

Tarih: 2026-10-29 16:15:47

## Düzen

Motor üretimdeki aynı: `analyzeDepthSlices` (8 dilim · 64 ızgara · 30 m havuz).
Varyantlar: `real` (dosyanın kendisi) · `shuffled` (aynı koordinat, `Data` karışık) ·
`scatter` (aynı sınırlarda rastgele X/Z, `Data` gerçek) · `permuted` (koordinat satırları karışık).

## Ham sayı (geometriye duyarlı)

| dosya | nokta | Data CV | real (o/t/m) | shuffled | scatter | permuted |
|---|---|---|---|---|---|---|
| den.dat | 16386 | 48.8% | 5/1/6 | 2/0/0 | 143/14/149 | 105/13/115 |
| em3dik.dat | 16386 | 616.6% | 7/2/5 | 2/0/3 | 154/17/148 | 119/13/110 |
| dn.dat | 16386 | 9.1% | 6/1/5 | 2/0/1 | 136/11/161 | 107/17/121 |

## Vekil normalizasyonu (aynı koordinat, `Data` karıştırılmış; 5 koşum)

Metrik: `excess = real − ortalama(vekil)` ve `z = (real − ortalama)/sapma`.

| dosya | real | vekil ort. | fazla | real z | scatter z | permuted z |
|---|---|---|---|---|---|---|
| den.dat | 12 | 2.4 | 9.6 | **z 6,4** | z 5,1 | z -2,1 |
| em3dik.dat | 14 | 2.4 | 11.6 | **z 8,6** | z 4 | z -1,5 |
| dn.dat | 12 | 4.6 | 7.4 | **z 3,2** | z 4 | z -0,9 |

## Karar (sayılardan)

- ham: real **38** · shuffled **10** · scatter **933** · permuted **720**
- vekil z ortalaması: real **6.0** ·

- aynı metrikle rastgele konum: **4.4** (geometri artefaktı varsa 0'a yakın kalmalı)

**Sinyal VARLIĞI karşılaştırılabilir:** gerçek veri kendi vekilinin ortalamada **6.0** sapma üstünde — yani bu dosyalarda `Data`nın uzamsal yapısı şansın ötesinde. `z`, dosyalar arasında karşılaştırılabilir bir **sinyal ölçüsü**dür.
**Ama yapı SAYISI hâlâ geometriye bağlı:** rastgele konumda da z **4.4** ve ham sayı 933 (gerçek 38) — sayı, alanın parçalanma derecesini ölçüyor. Ham sayı dosyalar arasında KARŞILAŞTIRILAMAZ; `z` yalnız 'sinyal var mı' sorusunu cevaplar, 'kaç yapı var'ı değil.

## Sınır

- Etiket (yer gerçeği) yok: `z` DOĞRULUK değil, "sinyale mi geometriye mi bağlı" ölçüsüdür.
- Vekil sayısı 5; sd bu örnekle gürültülüdür. `z` tek başına kalite iddiası değildir.
- `scatter`/`permuted` gerçek taramayı taklit etmez; amaç sinyal-geometri ayrımıdır.
