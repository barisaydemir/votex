# Değerli metal eşiklerinin gerçek arşivle sınanması

<!-- AUTO:s0 -->
Üretim: 13 Aralık 2026 19:32
Veri: C:\Users\cpbar\AppData\Roaming\Votex\archive · C:\Users\cpbar\AppData\Roaming\VotexArtemis\archive
<!-- /AUTO:s0 -->

## Örnek

<!-- AUTO:s1 -->
- C:\Users\cpbar\AppData\Roaming\Votex\archive: **50** vaka · **117** metal · 0 bozuk dosya
- C:\Users\cpbar\AppData\Roaming\VotexArtemis\archive: **0** vaka · **0** metal · 0 bozuk dosya
- toplam metal kaydı: **117**
- motor morfolojisi: morphology:compact 39 · morphology:diffuse 65 · morphology:core_halo 13
<!-- /AUTO:s1 -->

## Yayılım oranı × morfoloji

<!-- AUTO:s2 -->
| Morfoloji | Sınıf | n | min | medyan | p90 | max | 2·spreadM/uzun kenar (medyan) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| morphology:core_halo | precious | 13 | 0.61 | 0.73 | 1 | 1 | 1 |
| morphology:diffuse | oxidized | 65 | 0.59 | 0.72 | 1 | 1 | 1 |
| morphology:compact | oxidized | 39 | 0.6 | 0.67 | 1 | 1 | 1 |

Ayrışma (AUC, değerli ↔ oksitlenmiş): **0.651** (n 13/104; 0,5 = ayrım yok).
<!-- /AUTO:s2 -->

## Eşik bantları (motor oranı üzerine karşı-olgusal katman)

<!-- AUTO:s3 -->
- ≤ %60 → "yüksek": **7**
- %60–%150 → "belirsiz": **110**
- ≥ %150 → "düşük": **0**
- ölçülemedi: **0**

| Morfoloji | yüksek | belirsiz | düşük | ölçülemedi |
| --- | --- | --- | --- | --- |
| morphology:compact | 4 | 35 | 0 | 0 |
| morphology:diffuse | 4 | 61 | 0 | 0 |
| morphology:core_halo | 0 | 13 | 0 | 0 |
<!-- /AUTO:s3 -->

## Karar

<!-- AUTO:s4 -->
**Eşikler bu veriyle morfolojiyi AYIRMIYOR** (AUC < 0,75): değerli metal olasılığı hücresi gerçek kayıtlarda sınıf kanıtı yerine geçmez; sayı değiştirilmedi (kanıtsız eşik yazma yasağı).
<!-- /AUTO:s4 -->

## Eşik dosyası

<!-- AUTO:s5 -->
- `shared/metalSignature.json` YOK
- kaynak referansı: 10 satır (scripts/metalCalibration.mjs:23, scripts/preciousSpreadProbe.mjs:491, scripts/preciousSpreadProbe.test.js:225, scripts/preciousThresholdProbe.mjs:24, scripts/preciousThresholdProbe.mjs:66, scripts/preciousThresholdProbe.mjs:195, scripts/preciousThresholdProbe.mjs:222, scripts/preciousThresholdProbe.test.js:94, scripts/preciousThresholdProbe.test.js:99, scripts/preciousThresholdProbe.test.js:141)
- okuyucu deseni taşıyan referans: 0
- yazıcı (eşik dosyasını üreten) referans: 0 — kalibrasyon artık yazmıyor
- çalışma anı okuma: 0 · modül kaynağında okuma yüzeyi: YOK
- eşiklerin tek kaynağı: `ui/hybrid/metalSignature.js` sabitleri (sharp 0.6 · oxidized 1.5)
<!-- /AUTO:s5 -->

## Sınır

<!-- AUTO:s6 -->
- Arşiv GÖRÜNTÜ tabanlıdır: `structures.metals` füzyon ızgarası (hale/çekirdek hücreleri) taşımaz. `preciousProbability`'nin asıl girdisi `metalSpread` buradan üretilemez; tablodaki oran motorun kendi `spreadRatio`'sudur ve eşik katmanı yalnız bu oran üzerine karşı-olgusal olarak uygulanmıştır.
- Morfoloji motorun kendi etiketidir; "gerçek" nesne etiketi değildir (vaka görüntüleri zemin gerçeği taşımıyor).
<!-- /AUTO:s6 -->
