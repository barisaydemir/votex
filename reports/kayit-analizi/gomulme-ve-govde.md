# Kayıt analizi — gömülme, gövde/ayak izi, derinlik yayılımı (ölçüm)

Ölçüm: 2026-11-27 · 10 gerçek kayıt · 21 çizilen tespit

Bu rapor hiçbir eşik/parametre DEĞİŞTİRMEZ; üretim zinciri (`analyzeRecording`)
ve üretim gövde kurucusu (`buildStructureMesh`) koşar.

## 1) Gömülme boşluğu — yüzey ile gövde tepesi arası

Ölçülen yüzey y = 0.10 (tarama birimi); gövde tepesi = ölçülen y + gösterim yüksekliği/2.
Gövde yüzeyin altındaysa düşey kılavuz + yüzeyde ayak izi çerçevesi çizilir.
Toprak HACMİ çizilmez (ölçülmemiş hacim iddiası olur).

- Boşluk ölçülen tespit: **21** / 21
- Boşluk medyan **2.83** · en küçük **0.35** · en büyük **11.24** (tarama birimi)

## 2) Tünel gövdesi / ölçülen ayak izi

`widthM`/`lengthM` EKSEN yayılımlarıdır (X/Z); koridor BOYU eksene düşen
yayılımdır (+ BİR HÜCRE ADIMI), `x0..z1` uçları yalnız hücre MERKEZLERİDİR.
Gövde eksen boyuyla çizilir; uçlar yön/merkez verir (kesit dik eksenden).

| kayıt | tespit | eksen boyu | uç (segment) | gövde | bbox ekseni |
| --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261125-151146-181.bin | #2 | 5.55 | 5.05 | 5.55 | 5.55 |
| cihaz-ble-20261124-134339-165.bin | #1 | 5.70 | 4.88 | 5.70 | 5.70 |
| cihaz-ble-20261124-134339-165.bin | #4 | 4.88 | 4.07 | 4.88 | 4.88 |
| cihaz-ble-20261124-134339-165.bin | #7 | 4.07 | 3.25 | 4.07 | 4.07 |
| cihaz-ble-20261124-133850-718.bin | #1 | 29.61 | 29.12 | 29.61 | 29.61 |

- Tünel tespiti: **5** · gövde = eksen boyu: **5**

## 3) Derinlik yayılımı (yükseklik TÜRETİLMEDİ)

Tespitin ayak izine düşen `depthGrid` hücrelerinin derinlik farkı (tarama birimi).
Bu, gövde YÜKSEKLİĞİ değildir: hücre derinliği tespitin yüzey noktalarının
dağılımıdır. Ölçüm olmadan yükseklik türetmek eşik uydurmak olurdu.

- Yayılım okunabilen tespit: **15** / 21
- Yayılım medyan **0.20** · p90 **2.70** · en büyük **5.31**
- Aynı tespitlerin GÖSTERİM yüksekliği medyanı **0.50** (ölçüm değil)

**Karar:** yükseklik derinlik yayılımından türetilmedi — yayılım gövde
yüksekliğinin kanıtı değil, hücre derinliği dağılımıdır; eşik yazılmadı.

## 4) Delik (oda) ve boşluk-içi metal — gerçek kayıtta

- Oda/boşluk biçimli tespit (delik kuralı uygulanabilir): **1**
- Bir boşluğun ayak izine düşen metal: **0**

**Sonuç:** oda tespiti var; delik kuralı bu kayıtlarda uygulandı.
**Sonuç:** boşluk-içi metal bu kayıtlarda oluşmadı; `metalInsideRule` yolu bu veriyle sınanamadı (kod değişmedi).

SINIR: tespitler nesne kanıtı değildir; "oda yok" sahadaki oda yokluğunun
kanıtı değil, bu veri kümesinde o sınıfın oluşmadığının kaydıdır.
