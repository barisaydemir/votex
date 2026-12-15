# Bina / tünel kapısı — gerçek kayıt ölçümü

<!-- AUTO:s0 -->
- Tarih: 2026-12-13T14:13:32.573Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Zincir: kayıt → noktalar → ızgara → `analyzeLiveCells` (üretim) · hassasiyet %50
- Duvar: `tunnelWalls.opposingWalls` — İKİ yan bandın medyanı da `arka plan + MAD gürültüsü` ÜSTÜNDE. Sabit σ çarpanı yok; eşik her turda ölçülür.
- Derinlik: `tunnelWalls.tunnelDepthGate` — mutlak metre eşiği yok; referans turun TÜM derinlik ızgarasının medyanıdır (`surfaceDepthReference`). Aday kendi referansını üretmez. Derinlik modelin tahminidir (cihaz z göndermiyor).

| kayıt | kaynak | hücre | tespit | düşük | tünel | kontrol tünel | gövde (void kapsam) | gövde (yeni kapsam) |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | step-grid | 586 | 11 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-113046-968.bin | step-grid | 900 | 11 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-113017-489.bin | step-grid | 538 | 4 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-113003-037.bin | step-grid | 125 | 1 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112934-253.bin | step-grid | 540 | 9 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112913-743.bin | step-grid | 319 | 3 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112821-968.bin | step-grid | 900 | 5 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112731-290.bin | step-grid | 900 | 5 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112521-694.bin | step-grid | 900 | 4 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112219-043.bin | step-grid | 900 | 1 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112218-569.bin | points | 9 | 0 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261213-112156-093.bin | step-grid | 86 | 1 | 0 | 0 | 0 | 0 | 0 |
<!-- /AUTO:s0 -->

## Hüküm (ölçüm)

<!-- AUTO:s1 -->
- Kayıt: **12** (atlanan 0)
- Tespit: **55** · düşük (void/tunnel/chamber): **0**
- Tünel satırı — ESKİ kural (yeniden kuruldu): **0** · YENİ kapı: **0** · kontrol (karıştırılmış): **0**
- ESKİ tünel adaylarında yan duvar yüksekliği (arka plana göre, yalnız BİLGİ): p50 **—σ** · p90 **—σ** · maks **—σ** · iki yanı birlikte gürültü üstü: **0/0** · kapıyı geçen **0/0**
- Ölçülen kapı girdileri: gürültü (MAD) p50 **—** · maks **—** · derinlik referansı (tur derinlik dağılımı medyanı) p50 **—**
- ESKİ tespit kümesinde birleşik gövde — void kapsamı: **0** · yeni kapsam: **0**
- YENİ tespit kümesinde birleşik gövde — void kapsamı: **0** · yeni kapsam: **0** · üye: **0**
<!-- /AUTO:s1 -->

## Tünel adaylarının ölçüleri

<!-- AUTO:s2 -->
| kayıt | tünel | yan medyan A | yan medyan B | arka plan | gürültü (MAD) | derinlik (m) | derinlik (hücre) |
|---|---|---|---|---|---|---|---|
<!-- /AUTO:s2 -->

## Eşik durumu (ölçüldü / ölçülmedi)

<!-- AUTO:s3 -->
| eşik | kaynak | durum |
|---|---|---|
| Duvar: yan medyan > arka plan + MAD | Her turda hücrelerden ölçülür (medyan + medyan mutlak sapma) | ÖLÇÜLDÜ — sabit çarpan yok |
| Duvar: iki yanın birlikte geçmesi (pozitif/negatif ayrımı) | Gerçek kayıtta iki yanı birlikte geçen ESKİ tünel adayı sayısı | ÖLÇÜLMEDİ — pozitif sınıf yok; kapı muhafazakâr |
| Derinlik: aday ≥ tur derinlik dağılımı medyanı | Turun TÜM derinlik ızgarasının medyanı (`surfaceDepthReference`) | ÖLÇÜLDÜ (göreli, model derinliği) — mutlak metre sınırı yok |
| Derinlik: sığ/sayısal kesim | Sığ aday ile derin aday ayrımı | ÖLÇÜLMEDİ — ayrışan sınır veride yok |
<!-- /AUTO:s3 -->
