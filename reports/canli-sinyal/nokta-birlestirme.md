# Nokta birleştirme — x/y → hücre, bx/by/bz ortalaması (ölçüm)

<!-- AUTO:s0 -->
- Tarih: 2026-12-13 · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Zincir: `pointsOf` → `buildDataGrid` (hücre = (x,y) konumu; magnetic ve mag hücre başına ortalanır).
<!-- /AUTO:s0 -->

## Neden ölçüm sayısı hücre sayısını artırmıyor

<!-- AUTO:s1 -->
- Adım ızgarası (`ui/live/stepGrid.js`) her ölçümü bir hücreye koyar; hücre sayısı ölçüm sayısından değil `resolveStepGridShape` ile biçimlenir. Sütun/satır operatör metrajından veya ölçüm sayısının karekökünden gelir; toplam hücre `STEP_GRID_MAX_CELLS` = `DATA_GRID_MAX_RES²` = 96² = 9216 ile sınırlıdır (önceki notta yazılan 55 yanlıştı).
- Bu kayıtta metraj ve ızgara çözünürlüğü verilmediği için `buildDataGrid` (`ui/hybrid/dataGrid.js`) `suggestDataGridRes` ile çözünürlüğü seçer: `round(30 m varsayılan genişlik / hücre aralığı)`. Hücre aralığı 1 olduğundan çözünürlük 30 → 30×30 = 900 hücre.
- Ölçümler (41.661) bu 900 hücreye toplanır: hücre başına ortalama ≈1,03 nokta, ~30 hücrede çoklu nokta. Yani 900 hücre bir uzaysal çözünürlük değil, ızgara boyutunun sonucudur; ölçüm sayısı hücre sayısını artırmaz.

| Kayıt | Kaynak | Ham ölçüm | Pencereden geçen nokta | Birleştirmeye giren nokta | mag'li nokta | Dolu hücre | Hücre başına nokta (ort / maks) | Çoklu nokta hücresi | Ort. vektör uzunluğu |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261213-113347-960.bin | step-grid | 586 | 586 | 586 | 586 | 586 | 1 / 1 | 0 (0) | 10.147 |
| cihaz-ble-20261213-113046-968.bin | step-grid | 3372 | 3372 | 3372 | 3372 | 900 | 1.03 / 2 | 30 (0.033) | 9.317 |
| cihaz-ble-20261213-113017-489.bin | step-grid | 538 | 538 | 538 | 538 | 538 | 1 / 1 | 0 (0) | 13.708 |
<!-- /AUTO:s1 -->
