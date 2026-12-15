# Bina çizimi — bilinen yapıya karşı doğrulama (gerçek kayıt ölçümü)

<!-- AUTO:s0 -->
Koşum: 2026-12-15T14:47:02.649Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **803 kayıt** (atlanan 1) · her kayıtta **tüm tarama** (son tur = bitmiş çizim)
<!-- /AUTO:s0 -->

## 0) Yer gerçeği (operatörün verdiği)

<!-- AUTO:s1 -->
Düz, **simetrik**, **5 katlı** bina: dikdörtgen prizma — taban, yan duvarlar, tavan. Malzeme **beton + demir çubuk (donatı)**.

| çizimdeki sınıf | bu binada | çizimde ne demek |
|---|---|---|
| `metal` | **VAR** (donatı) | beklenen; hedef değil, bilgi |
| `void` · `chamber` · `tunnel` | **YOK** | doğrulanmış yapı iddiası — yanlış |
| `trace` (manyetik iz) | — | doğrulanmamış düşük alan ayak izi; **yapı değil** |
<!-- /AUTO:s1 -->

## 1) Çizimde ne var (son tur, tüm kayıtlar toplamı)

<!-- AUTO:s2 -->
| sınıf | iddia | kayıt başına p50 | kayıt başına maks |
|---|---:|---:|---:|
| metal (beklenen) | **3194** | 3 | 16 |
| **doğrulanmış yapı iddiası** (tünel+boşluk+oda) | **0** | 0 | 0 |
| — tünel | 0 | 0 | 0 |
| — boşluk | 0 | 0 | 0 |
| — oda | 0 | 0 | 0 |
| manyetik iz (yapı değil) | **1431** | 1 | 18 |

- Yapısal iddia içeren kayıt: **0 / 803** (0.0%).
- Manyetik iz içeren kayıt: **614 / 803** (76.5%).
<!-- /AUTO:s2 -->

## 1b) Manyetik iz (yapı değil) — biçim

<!-- AUTO:s3 -->
- Ölçü (en büyük kenar): p50 **5 m** · p90 **29 m** (n=1431).
- Küme komşuluğu (kapı eşiği ≥0,5): p50 **2.63** · p10 **1.17**.
<!-- /AUTO:s3 -->

## 1c) Tünel adayı izler — neden doğrulanmadı

<!-- AUTO:s4 -->
| kayıt | ölçü (m) | duvar kapısı | duvar kapsamı | yan z A / B | arka plan | gürültü |
|---|---|---:|---:|---:|---:|---:|
| cihaz-ble-20261215-074114-802.bin | 9 × 26 | geçti | 0 | 0.26 / 0.2 | 2452 | 155 |
| cihaz-ble-20261215-071930-811.bin | 2 × 8 | geçti | 0 | 1.17 / 0.98 | 77 | 28 |
| cihaz-ble-20261215-070509-320.bin | 3 × 20 | geçti | 0 | 0.76 / 0.36 | 203 | 77 |
| cihaz-ble-20261213-203433-494.bin | 2 × 7 | geçti | 0 | 0.76 / 0.79 | 39 | 18 |
| cihaz-ble-20261213-113003-037.bin | 2 × 8 | geçti | 0.11 | 0.78 / 0.78 | 284 | 17 |
| cihaz-ble-20261114-144658-577.bin | 2 × 13 | geçti | 0 | 0.11 / 0.16 | 1458.5 | 38 |
| cihaz-ble-20261109-160906-037.bin | 2 × 7 | geçti | 0 | 0.66 / 0.74 | 64 | 21 |
<!-- /AUTO:s4 -->

## 2) KONTROL: aynı hücreler, karıştırılmış manyetik

<!-- AUTO:s5 -->
Gerçek ve karıştırılmış veri AYNI üretim zincirinden geçti. Karışık veri DAHA ÇOK yapısal iddia üretirse kural gürültüyü yapı sayıyor demektir.

| ölçüm | gerçek | karıştırılmış |
|---|---:|---:|
| yapısal iddia (tünel+boşluk+oda) | **0** | **0** |
| manyetik iz | 1431 | 1785 |
| metal | 3194 | 2547 |

- Kayıt başına manyetik iz: gerçek **1.8** · kontrol **2.2**.
- **Yapısal iddia kuralı: GEÇTİ** — karışık veri (0) gerçek veriden (0) fazla yapısal iddia üretmemeli.
<!-- /AUTO:s5 -->

## 3) İzler nerede (kenar denetimi)

<!-- AUTO:s6 -->
- İzlerin tarama çerçevesinin en yakın kenarına uzaklığı: p10 **1.3 m** · p50 **5.3 m** · p90 **10.8 m** (n=1431).
- Bir hücre adımı içinde (kenar bandı): **104 / 1431** (7.3%).
<!-- /AUTO:s6 -->

## Hüküm (ölçümden)

<!-- AUTO:s7 -->
- **Yapısal iddia YOK.** Çizim bu binada tünel/boşluk/oda olarak hiçbir şey göstermiyor.
- **Manyetik iz 1431** (614/803 kayıt): düşük alan ayak izi gösterilir, YAPI olarak etiketlenmez; birleşik gövde/oda/tünel üretmez.
- **Metal 3194** (662/803 kayıt): donatı beklenir; çizim metal iddiasını korur.
- **Karıştırılmış kontrol:** yapısal iddia gerçek **0** ↔ karışık **0**; iz gerçek **1431** ↔ karışık **1785**.
<!-- /AUTO:s7 -->

## Sınırlar

<!-- AUTO:s8 -->
- Yer gerçeği OPERATÖRÜN sözüdür; kayıtların hepsi o binadan alınmış varsayılır. Başka yerden kayıt varsa o satır yanlış sınıflanır.
- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir.
- Kontrol gürültüsü aynı hücre değerlerini karıştırır: doku korunur, konum bozulur. "Kanıt yok" ile "sinyal yok" aynı şey değildir.
- Bu sonda eşik/etiket DEĞİŞTİRMEZ; yalnız üretim çıktısını ölçer.
<!-- /AUTO:s8 -->
