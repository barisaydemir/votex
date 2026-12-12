# Bina / tünel kapısı — gerçek kayıt ölçümü

- Tarih: 2026-12-11T02:23:10.945Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Zincir: kayıt → noktalar → ızgara → `analyzeLiveCells` (üretim) · hassasiyet %50
- Duvar: `tunnelWalls.opposingWalls` — İKİ yan bandın medyanı da `arka plan + MAD gürültüsü` ÜSTÜNDE. Sabit σ çarpanı yok; eşik her turda ölçülür.
- Derinlik: `tunnelWalls.tunnelDepthGate` — mutlak metre eşiği yok; referans turun TÜM derinlik ızgarasının medyanıdır (`surfaceDepthReference`). Aday kendi referansını üretmez. Derinlik modelin tahminidir (cihaz z göndermiyor).

| kayıt | kaynak | hücre | tespit | düşük | tünel | kontrol tünel | gövde (void kapsam) | gövde (yeni kapsam) |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261211-001552-101.bin | step-grid | 900 | 11 | 2 | 0 | 0 | 1 | 1 |
| cihaz-ble-20261211-001526-297.bin | step-grid | 493 | 6 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261211-001506-294.bin | step-grid | 382 | 5 | 1 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261211-001438-612.bin | step-grid | 522 | 7 | 1 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261211-001349-441.bin | step-grid | 900 | 12 | 5 | 0 | 0 | 1 | 1 |
| cihaz-ble-20261210-184628-609.bin | step-grid | 900 | 10 | 1 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261210-184528-913.bin | step-grid | 900 | 12 | 3 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261210-184452-936.bin | step-grid | 548 | 8 | 2 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261210-184429-960.bin | step-grid | 367 | 2 | 1 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261210-184112-901.bin | step-grid | 900 | 12 | 2 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261210-184036-414.bin | step-grid | 670 | 5 | 1 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261210-184001-672.bin | step-grid | 646 | 7 | 0 | 0 | 0 | 0 | 0 |

## Hüküm (ölçüm)

- Kayıt: **12** (atlanan 0)
- Tespit: **97** · düşük (void/tunnel/chamber): **19**
- Tünel satırı — ESKİ kural (yeniden kuruldu): **9** · YENİ kapı: **0** · kontrol (karıştırılmış): **0**
- ESKİ tünel adaylarında yan duvar yüksekliği (arka plana göre, yalnız BİLGİ): p50 **-0.142σ** · p90 **1.335σ** · maks **1.335σ** · iki yanı birlikte gürültü üstü: **0/9** · kapıyı geçen **0/9**
- Ölçülen kapı girdileri: gürültü (MAD) p50 **24** · maks **51** · derinlik referansı (tur derinlik dağılımı medyanı) p50 **14**
- ESKİ tespit kümesinde birleşik gövde — void kapsamı: **0** · yeni kapsam: **2**
- YENİ tespit kümesinde birleşik gövde — void kapsamı: **2** · yeni kapsam: **2** · üye: **4**

## Tünel adaylarının ölçüleri

| kayıt | tünel | yan medyan A | yan medyan B | arka plan | gürültü (MAD) | derinlik (m) | derinlik (hücre) |
|---|---|---|---|---|---|---|---|

## Eşik durumu (ölçüldü / ölçülmedi)

| eşik | kaynak | durum |
|---|---|---|
| Duvar: yan medyan > arka plan + MAD | Her turda hücrelerden ölçülür (medyan + medyan mutlak sapma) | ÖLÇÜLDÜ — sabit çarpan yok |
| Duvar: iki yanın birlikte geçmesi (pozitif/negatif ayrımı) | Gerçek kayıtta iki yanı birlikte geçen ESKİ tünel adayı sayısı | ÖLÇÜLMEDİ — pozitif sınıf yok; kapı muhafazakâr |
| Derinlik: aday ≥ tur derinlik dağılımı medyanı | Turun TÜM derinlik ızgarasının medyanı (`surfaceDepthReference`) | ÖLÇÜLDÜ (göreli, model derinliği) — mutlak metre sınırı yok |
| Derinlik: sığ/sayısal kesim | Sığ aday ile derin aday ayrımı | ÖLÇÜLMEDİ — ayrışan sınır veride yok |
