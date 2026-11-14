# Defter eşleştirmesi — aynı cisim kayınca yeni kimlik mi alıyor?

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zaman modeli: cihaz turu 250 ms · ölçüm penceresi 60 s · analiz aralığı 2500 ms (simülasyon)
- Ham ölçüm: defter YOK (`analyzeLiveCells` anlık listesi); kurallar ardışık İKİ analiz turunun ham listelerine uygulanır.
- Ölçüm: 2026-11-10T06:51:43.246Z

## Havuz (tüm kayıtlar)

| kural | karşılaştırma | eklenen | geri çekilen | churn | churn/karşılaştırma | kurtarılan | kurtarılan boşluk medyan (hücre) | p90 | ölçü bandı uyumu |
|---|---|---|---|---|---|---|---|---|---|
| korunan | 67 | 311 | 277 | 588 | 8.78 | 0 | — | — | — |
| bosluk-1h | 67 | 276 | 242 | 518 | 7.73 | 35 | 0.51 | 0.87 | 0.314 |
| bosluk-2h | 67 | 244 | 210 | 454 | 6.78 | 73 | 1.03 | 1.79 | 0.247 |
| merkez-1h | 67 | 403 | 369 | 772 | 11.52 | 0 | — | — | — |
| merkez-2h | 67 | 389 | 355 | 744 | 11.1 | 2 | 0.43 | 0.75 | 1 |

## Kimlik kaybı (taban kuralın eşleştirmediği yeni tespitler)

- Kayıp sayısı: 282
- En yakın eski kutuya boşluk — medyan 4.06 hücre · p90 19.68 hücre · medyan 3.96 m
- ≤ 1 hücre: 45 · ≤ 2 hücre: 85

## Kayıt bazında

| kayıt | aralık | karşılaştırma | taban ekle/çek | kimlik kaybı | ≤1 hücre | ≤2 hücre | kayıp medyan (hücre) |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261109-161614-336.bin | 2500 ms | 23 | 156/137 | 138 | 10 | 27 | 5.15 |
| cihaz-ble-20261109-160906-037.bin | 2500 ms | 23 | 69/65 | 62 | 5 | 8 | 8.15 |
| cihaz-ble-20261109-155225-404.bin | 2500 ms | 21 | 86/75 | 82 | 30 | 50 | 1.5 |

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt 250 ms'lik turlara eşit bölünür; gerçek BLE paket zamanlaması/operatör etkileşimi yoktur.
- ADAY kurallar ÜRETİMDE KULLANILMAZ: bu tablo yalnız "kayma eşleştirmeyi kırıyor mu?" sorusunun ölçüsüdür; eşik bu ölçümle değiştirilmedi.
- `kurtarılan` yalnız taban kuralın ayırdığı çiftlerdir; aynı tespit iki farklı adaya düşebilir (kurallar birbirini dışlamaz).
- Tespitler nesne kanıtı değildir; "kurtarılan çift aynı cisimdir" hükmü bu ölçümle kurulmaz.
