# Metal yayılım kalibrasyonu

<!-- AUTO:s0 -->
Üretim: 13 Aralık 2026 19:31
Veri: C:\Users\cpbar\AppData\Roaming\Votex\archive · C:\Users\cpbar\AppData\Roaming\VotexArtemis\archive
<!-- /AUTO:s0 -->

## Örnek

<!-- AUTO:s1 -->
- metal kaydı: **117**
- yayılım oranı hesaplanabilen: **117**
- motor morfolojisi: morphology:compact 39 · morphology:diffuse 65 · morphology:core_halo 13
<!-- /AUTO:s1 -->

## Aday alanlar

<!-- AUTO:s2 -->
| Alan | Durum | Gerekçe / AUC |
| --- | --- | --- |
| bizim oran (2·spreadM / uzun kenar) | ⛔ elendi | ayrıştırmıyor (AUC 0.443 < 0.75; n 65/39) |
| motor spreadRatio | ⛔ elendi | ayrıştırmıyor (AUC 0.67 < 0.75; n 65/39) |
| geometri rectangularity | ⛔ elendi | ayrıştırmıyor (AUC 0.67 < 0.75; n 65/39) |
| geometri elongation | ⛔ elendi | ayrıştırmıyor (AUC 0.514 < 0.75; n 65/39) |
<!-- /AUTO:s2 -->

## Karar

<!-- AUTO:s3 -->
**Bu veriyle eşik değişikliği desteklenmiyor.** Hiçbir aday alan oksitlenme/keskin sınıflarını yeterince ayırmıyor; mevcut eşikler veriyle doğrulanamadı ama veriyle çürütülmedi de — sayı UYDURULUP yazılmaz.

Not: motorun `morphology:*` etiketi bu veride ayrışan tek sinyaldir (dosya başındaki dağılım); sayısal alanlar iç içedir. Eşik kalibrasyonu için hale genliği/çapı ayrı ÖLÇÜLMELİ (motor hücre bazlı halo çıkarımı yapmıyor).
<!-- /AUTO:s3 -->
