# Defter eşleştirmesi — aynı cisim kayınca yeni kimlik mi alıyor?

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zaman modeli: cihaz turu 250 ms · ölçüm penceresi 60 s · analiz aralığı 2500 ms (simülasyon)
- Ham ölçüm: defter YOK (`analyzeLiveCells` anlık listesi); kurallar ardışık İKİ analiz turunun ham listelerine uygulanır.
- Ölçüm: 2026-12-13T13:15:15.338Z
<!-- /AUTO:s0 -->

## Havuz (tüm kayıtlar)

<!-- AUTO:s1 -->
| kural | karşılaştırma | eklenen | geri çekilen | churn | churn/karşılaştırma | kurtarılan | kurtarılan boşluk medyan (hücre) | p90 | ölçü bandı uyumu |
|---|---|---|---|---|---|---|---|---|---|
| korunan | 58 | 455 | 404 | 859 | 14.81 | 0 | — | — | — |
| kuresel | 58 | 454 | 403 | 857 | 14.78 | 6 | 0 | 0 | 0.167 |
| bosluk-1h | 58 | 383 | 332 | 715 | 12.33 | 78 | 0.53 | 0.99 | 0.308 |
| bosluk-2h | 58 | 345 | 294 | 639 | 11.02 | 121 | 0.9 | 1.67 | 0.281 |
| merkez-1h | 58 | 587 | 536 | 1123 | 19.36 | 0 | — | — | — |
| merkez-2h | 58 | 558 | 507 | 1065 | 18.36 | 11 | 0.5 | 0.92 | 1 |
<!-- /AUTO:s1 -->

## Kimlik kaybı (taban kuralın eşleştirmediği yeni tespitler)

<!-- AUTO:s2 -->
- Kayıp sayısı: 444
- En yakın eski kutuya boşluk — medyan 2.66 hücre · p90 8.49 hücre · medyan 2.56 m
- ≤ 1 hücre: 115 · ≤ 2 hücre: 175
<!-- /AUTO:s2 -->

## Kayıt bazında

<!-- AUTO:s3 -->
| kayıt | aralık | karşılaştırma | taban ekle/çek | kimlik kaybı | ≤1 hücre | ≤2 hücre | kayıp medyan (hücre) |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 2500 ms | 19 | 45/37 | 40 | 10 | 13 | 3.33 |
| cihaz-ble-20261213-113046-968.bin | 2500 ms | 22 | 378/339 | 375 | 100 | 152 | 2.66 |
| cihaz-ble-20261213-113017-489.bin | 2500 ms | 17 | 32/28 | 29 | 5 | 10 | 2.58 |
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- SİMÜLASYON: kayıt 250 ms'lik turlara eşit bölünür; gerçek BLE paket zamanlaması/operatör etkileşimi yoktur.
- ADAY kurallar ÜRETİMDE KULLANILMAZ: bu tablo yalnız "kayma eşleştirmeyi kırıyor mu?" sorusunun ölçüsüdür; eşik bu ölçümle değiştirilmedi.
- `korunan` ÜRETİMDİR: açgözlü örtüşme (aynı kapı) — 0.4.775'te küresel atama üretime alınmıştı; kesişen tespitlerin yoğun olduğu kayıtta churn/kimlik kaybı düşmediği için giriş geri alındı. `kuresel` ADAYDIR (en çok eşleşme + en büyük toplam örtüşme) — yalnız A/B ölçümü; `kurtarılan` = tabanın ayırdığı ama adayın eşleştirdiği çift.
- `kurtarılan` yalnız taban kuralın ayırdığı çiftlerdir; aynı tespit iki farklı adaya düşebilir (kurallar birbirini dışlamaz).
- Tespitler nesne kanıtı değildir; "kurtarılan çift aynı cisimdir" hükmü bu ölçümle kurulmaz.
<!-- /AUTO:s4 -->
