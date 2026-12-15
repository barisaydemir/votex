# Derinlik bandı — kökeni (ölçüm, üretim kodu değişmedi)

<!-- AUTO:s0 -->
- Tarih: 2026-12-13 · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Zincir: `stepGridPoints` (|B|) → `buildDataGrid` → `analyzeDepth` (kalibre yol).
- Bant girdileri: taban = |B| medyanı; ölçek = p90 − medyan; hücre boyu = ızgara geometrisi (kalibrasyon değil).
<!-- /AUTO:s0 -->

## Bant nereden geliyor

<!-- AUTO:s1 -->
- Bant bir ölçüm aralığı değil, `analyzeDepth` içindeki bir formülün sonucudur (`ui/hybrid/depthAnalysis.js` → `calibratedDepth`): derinlik ≈ hücre boyu × 7 × toprak çarpıanı × min(2, yayılım).
- Medyan hücrede (t = 0) sinyal kısmı hücre boyu × 7 × toprak çarpanıdır; hücre boyu bu kayıtta 1 (tarama birimi, metre değil) ve toprak çarpanı 1 olduğundan sinyal kısmı 7'dir. Medyanın 14 çıkması, yayılım çarpanının üst sınır olan 2'ye (`min(2, yayılım)`) ulaşmasındandır. Alt sınır `max(0.5, …)` ile 0,5'tir.
- Taban (medyan |B|) ve ölçek (p90 − medyan) yalnız çekirdek girdileri; derinlik değerinin kendisi bu iki sayıdan değil, hücre boyundan türetilir. Metre değeri için kalibrasyon gerekir (`calibration.mode === 'field-stake'`); bu makinede yok, bu yüzden metre iddiası kurulmaz.

| Kayıt | Hücre | Izgara | Hücre boyu (m, ızgara) | Taban (medyan |B|) | Ölçek (p90−medyan) | Toprak çarpanı | Derinlik min | Derinlik medyan | Derinlik maks | Ölçülen hücre |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261213-113347-960.bin | 586 | 30 | 1 | 185 | 34 | 1 | 7.137 | 14 | 14 | 586 |
| cihaz-ble-20261213-113046-968.bin | 900 | 30 | 1 | 157.5 | 34.5 | 1 | 6.735 | 13.405 | 14 | 900 |
| cihaz-ble-20261213-113017-489.bin | 538 | 30 | 1 | 20 | 44 | 1 | 0.888 | 13.429 | 14 | 538 |
<!-- /AUTO:s1 -->
