# İz iç derinliği — objenin kendi hücrelerinden bant

Koşum: 2026-12-12T15:21:21.126Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` → tespit `interiorDepth` · hassasiyet %50
Tanım: iç derinlik = iz kümesinin KENDİ hücrelerindeki derinlik aralığı (en az 2 hücre ve sıfırdan büyük aralık). Aralık ölçülemezse tespit bandı taşımaz.

| ölçüm | değer |
|---|---:|
| işlenen kayıt | **581** |
| atlanan kayıt | 4 |
| iz tespiti | **940** |
| iç derinlik BANDI olan | **471** (50.1%) |
| bant ölçülemeyen (tek hücre/tek değer) | 469 (49.9%) |
| bant genişliği medyan | 2.24 birim |
| bant genişliği p90 | 8.14 birim |
| en geniş bant | 13.48 birim |

## 1) Bant genişliği dağılımı

| genişlik | iz | pay |
|---|---:|---:|
| < 0,5 birim | 48 | 10.2% |
| 0,5–1 birim | 66 | 14.0% |
| 1–2 birim | 100 | 21.2% |
| 2–5 birim | 143 | 30.4% |
| >= 5 birim | 114 | 24.2% |

## 2) Örnek satırlar (üretim biçimi)

- `cihaz-ble-20261212-045810-249.bin` · bant 6.75–7.57 · 4 hücre → 1 · MANYETİK İZ · 2.0 × 4.0 m · 6.7–7.6 birim iç derinlik · yapı doğrulanmadı · kanıt 4 hücre · simetri %84
- `cihaz-ble-20261212-045810-249.bin` · bant 7.83–10.88 · 5 hücre → 2 · MANYETİK İZ · 1.0 × 5.0 m · 7.8–10.9 birim iç derinlik · yapı doğrulanmadı · kanıt 5 hücre · simetri %35
- `cihaz-ble-20261212-045810-249.bin` · bant 8.09–8.96 · 4 hücre → 3 · MANYETİK İZ · 1.0 × 4.0 m · 8.1–9.0 birim iç derinlik · yapı doğrulanmadı · kanıt 4 hücre · simetri %64
- `cihaz-ble-20261212-045810-249.bin` · bant 8.78–10.22 · 3 hücre → 4 · MANYETİK İZ · 1.0 × 3.0 m · 8.8–10.2 birim iç derinlik · yapı doğrulanmadı · kanıt 3 hücre · simetri %69
- `cihaz-ble-20261212-045509-462.bin` · bant 0.76–8.12 · 7 hücre → 5 · MANYETİK İZ · 1.0 × 7.0 m · 0.8–8.1 birim iç derinlik · yapı doğrulanmadı · kanıt 7 hücre · simetri %55
- `cihaz-ble-20261212-045438-451.bin` · bant 12.12–14 · 5 hücre → 6 · MANYETİK İZ · 1.0 × 5.0 m · 12.1–14.0 birim iç derinlik · yapı doğrulanmadı · kanıt 5 hücre · simetri %46

## 3) Sınır

- Derinlik modeli kalibrasyonsuz "görünür derinlik"tir; bu bant objenin kendi hücrelerinden gelir, mutlak metre doğruluğu iddia etmez.
- Bant, iz kümesinin derinlik ızgarasındaki aralığıdır; tek hücreli kümede aralık yoktur ve bant yazılmaz.
- Tünel/boşluk kapıları DEĞİŞMEDİ: bu alan yalnız iz satırının ve 3B yerleşiminin derinliğini taşır.
