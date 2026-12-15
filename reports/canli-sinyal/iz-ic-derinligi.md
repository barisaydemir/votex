# İz iç derinliği — objenin kendi hücrelerinden bant

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:47:35.845Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` → tespit `interiorDepth` · hassasiyet %50
Tanım: iç derinlik = iz kümesinin KENDİ hücrelerindeki derinlik aralığı (en az 2 hücre ve sıfırdan büyük aralık). Aralık ölçülemezse tespit bandı taşımaz.

| ölçüm | değer |
|---|---:|
| işlenen kayıt | **636** |
| atlanan kayıt | 4 |
| iz tespiti | **1041** |
| iç derinlik BANDI olan | **516** (49.6%) |
| bant ölçülemeyen (tek hücre/tek değer) | 525 (50.4%) |
| bant genişliği medyan | 2.32 birim |
| bant genişliği p90 | 8.25 birim |
| en geniş bant | 13.48 birim |
<!-- /AUTO:s0 -->

## 1) Bant genişliği dağılımı

<!-- AUTO:s1 -->
- Ölçüm notu: 1) Bant genişliği dağılımı

| genişlik | iz | pay |
|---|---:|---:|
| < 0,5 birim | 50 | 9.7% |
| 0,5–1 birim | 70 | 13.6% |
| 1–2 birim | 108 | 20.9% |
| 2–5 birim | 160 | 31.0% |
| >= 5 birim | 128 | 24.8% |
<!-- /AUTO:s1 -->

## 2) Örnek satırlar (üretim biçimi)

<!-- AUTO:s2 -->
- Ölçüm notu: 2) Örnek satırlar (üretim biçimi)

- `cihaz-ble-20261213-113017-489.bin` · bant 9.13–9.92 · 3 hücre → 1 · MANYETİK İZ · 1.0 × 3.0 m · 9.1–9.9 birim iç derinlik · yapı doğrulanmadı · kanıt 3 hücre · simetri %42
- `cihaz-ble-20261213-113017-489.bin` · bant 1.93–10.78 · 15 hücre → 2 · BÖLGE (manyetik iz) · 3.0 × 10.0 m · 1.9–10.8 birim iç derinlik · yapı doğrulanmadı · kanıt 15 hücre
- `cihaz-ble-20261213-112913-743.bin` · bant 9.13–14 · 39 hücre → 3 · BÖLGE (manyetik iz) · 4.0 × 18.0 m · 9.1–14.0 birim iç derinlik · yapı doğrulanmadı · kanıt 39 hücre
- `cihaz-ble-20261213-112913-743.bin` · bant 2.27–14 · 7 hücre → 4 · MANYETİK İZ · 2.0 × 5.0 m · 2.3–14.0 birim iç derinlik · yapı doğrulanmadı · kanıt 7 hücre · simetri %67
- `cihaz-ble-20261213-112821-968.bin` · bant 3.26–14 · 47 hücre → 5 · BÖLGE (manyetik iz) · 3.0 × 30.0 m · 3.3–14.0 birim iç derinlik · yapı doğrulanmadı · kanıt 47 hücre
- `cihaz-ble-20261213-112731-290.bin` · bant 9.1–14 · 5 hücre → 6 · MANYETİK İZ · 1.0 × 5.0 m · 9.1–14.0 birim iç derinlik · yapı doğrulanmadı · kanıt 5 hücre · simetri %88
<!-- /AUTO:s2 -->

## 3) Sınır

<!-- AUTO:s3 -->
- Ölçüm notu: 3) Sınır

- Derinlik modeli kalibrasyonsuz "görünür derinlik"tir; bu bant objenin kendi hücrelerinden gelir, mutlak metre doğruluğu iddia etmez.
- Bant, iz kümesinin derinlik ızgarasındaki aralığıdır; tek hücreli kümede aralık yoktur ve bant yazılmaz.
- Tünel/boşluk kapıları DEĞİŞMEDİ: bu alan yalnız iz satırının ve 3B yerleşiminin derinliğini taşır.
<!-- /AUTO:s3 -->
