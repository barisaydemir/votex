# Bina çizimi — bilinen yapıya karşı doğrulama (gerçek kayıt ölçümü)

Koşum: 2026-12-12T04:06:50.485Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **573 kayıt** (atlanan 1) · her kayıtta **tüm tarama** (son tur = bitmiş çizim)

## 0) Yer gerçeği (operatörün verdiği)

Düz, **simetrik**, **5 katlı** bina: dikdörtgen prizma — taban, yan duvarlar, tavan. Malzeme **beton + demir çubuk (donatı)**.

| çizimdeki sınıf | bu binada | çizimde ne demek |
|---|---|---|
| `metal` | **VAR** (donatı) | beklenen; hedef değil, bilgi |
| `void` · `chamber` · `tunnel` | **YOK** | doğrulanmış yapı iddiası — yanlış |
| `trace` (manyetik iz) | — | doğrulanmamış düşük alan ayak izi; **yapı değil** |

## 1) Çizimde ne var (son tur, tüm kayıtlar toplamı)

| sınıf | iddia | kayıt başına p50 | kayıt başına maks |
|---|---:|---:|---:|
| metal (beklenen) | **2189** | 3 | 16 |
| **doğrulanmış yapı iddiası** (tünel+boşluk+oda) | **0** | 0 | 0 |
| — tünel | 0 | 0 | 0 |
| — boşluk | 0 | 0 | 0 |
| — oda | 0 | 0 | 0 |
| manyetik iz (yapı değil) | **923** | 1 | 17 |

- Yapısal iddia içeren kayıt: **0 / 573** (0.0%).
- Manyetik iz içeren kayıt: **404 / 573** (70.5%).

## 1b) Manyetik iz (yapı değil) — biçim

- Ölçü (en büyük kenar): p50 **4 m** · p90 **30 m** (n=923).
- Küme komşuluğu (kapı eşiği ≥0,5): p50 **2.53** · p10 **1.16**.

## 1c) Tünel adayı izler — neden doğrulanmadı

| kayıt | ölçü (m) | duvar kapısı | duvar kapsamı | yan z A / B | arka plan | gürültü |
|---|---|---:|---:|---:|---:|---:|
| cihaz-ble-20261209-220630-350.bin | 3 × 30 | geçti | 0.17 | 1.2 / 2.15 | 555 | 43 |
| cihaz-ble-20261209-081052-946.bin | 3 × 21 | geçti | 0 | 0.71 / 0.36 | 773 | 58 |
| cihaz-ble-20261201-130218-429.bin | 7 × 30 | geçti | 0 | 0.26 / 0.36 | 5793.5 | 421.5 |
| cihaz-ble-20261127-151212-022.bin | 3 × 22 | geçti | 0.04 | 0.56 / 1.41 | 1881.5 | 70.5 |
| cihaz-ble-20261109-160906-037.bin | 2 × 7 | geçti | 0 | 0.66 / 0.74 | 64 | 21 |

## 2) KONTROL: aynı hücreler, karıştırılmış manyetik

Gerçek ve karıştırılmış veri AYNI üretim zincirinden geçti. Karışık veri DAHA ÇOK yapısal iddia üretirse kural gürültüyü yapı sayıyor demektir.

| ölçüm | gerçek | karıştırılmış |
|---|---:|---:|
| yapısal iddia (tünel+boşluk+oda) | **0** | **0** |
| manyetik iz | 923 | 1385 |
| metal | 2189 | 1744 |

- Kayıt başına manyetik iz: gerçek **1.6** · kontrol **2.4**.
- **Yapısal iddia kuralı: GEÇTİ** — karışık veri (0) gerçek veriden (0) fazla yapısal iddia üretmemeli.

## 3) İzler nerede (kenar denetimi)

- İzlerin tarama çerçevesinin en yakın kenarına uzaklığı: p10 **1.25 m** · p50 **5 m** · p90 **10.75 m** (n=923).
- Bir hücre adımı içinde (kenar bandı): **68 / 923** (7.4%).

## Hüküm (ölçümden)

- **Yapısal iddia YOK.** Çizim bu binada tünel/boşluk/oda olarak hiçbir şey göstermiyor.
- **Manyetik iz 923** (404/573 kayıt): düşük alan ayak izi gösterilir, YAPI olarak etiketlenmez; birleşik gövde/oda/tünel üretmez.
- **Metal 2189** (457/573 kayıt): donatı beklenir; çizim metal iddiasını korur.
- **Karıştırılmış kontrol:** yapısal iddia gerçek **0** ↔ karışık **0**; iz gerçek **923** ↔ karışık **1385**.

## Sınırlar

- Yer gerçeği OPERATÖRÜN sözüdür; kayıtların hepsi o binadan alınmış varsayılır. Başka yerden kayıt varsa o satır yanlış sınıflanır.
- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir.
- Kontrol gürültüsü aynı hücre değerlerini karıştırır: doku korunur, konum bozulur. "Kanıt yok" ile "sinyal yok" aynı şey değildir.
- Bu sonda eşik/etiket DEĞİŞTİRMEZ; yalnız üretim çıktısını ölçer.

