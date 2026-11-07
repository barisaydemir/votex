# Metal yayılım kalibrasyonu

Üretim: 20 Ekim 2026 16:20
Veri: C:\Users\cpbar\AppData\Roaming\Votex\archive · C:\Users\cpbar\AppData\Roaming\VotexArtemis\archive

## Örnek

- metal kaydı: **93**
- yayılım oranı hesaplanabilen: **93**
- motor morfolojisi: morphology:diffuse 68 · morphology:core_halo 11 · morphology:compact 14

## Aday alanlar

| Alan | Durum | Gerekçe / AUC |
| --- | --- | --- |
| bizim oran (2·spreadM / uzun kenar) | ⛔ elendi | değerlerin %100'i 1 civarında (türetilmiş/ sabit alan) |
| motor spreadRatio | ⛔ elendi | ayrıştırmıyor (AUC 0.551 < 0.75; n 68/14) |
| geometri rectangularity | ⛔ elendi | ayrıştırmıyor (AUC 0.551 < 0.75; n 68/14) |
| geometri elongation | ⛔ elendi | ayrıştırmıyor (AUC 0.683 < 0.75; n 68/14) |

## Karar

**Bu veriyle eşik değişikliği desteklenmiyor.** Hiçbir aday alan oksitlenme/keskin sınıflarını yeterince ayırmıyor; mevcut eşikler veriyle doğrulanamadı ama veriyle çürütülmedi de — sayı UYDURULUP yazılmaz.

Not: motorun `morphology:*` etiketi bu veride ayrışan tek sinyaldir (dosya başındaki dağılım); sayısal alanlar iç içedir. Eşik kalibrasyonu için hale genliği/çapı ayrı ÖLÇÜLMELİ (motor hücre bazlı halo çıkarımı yapmıyor).