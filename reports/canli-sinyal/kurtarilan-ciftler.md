# Kurtarılan eşleşme çiftlerinin imzası — aynı cisim mi?

- Kayıt filtresi: (yok — ölçülen tüm kayıtlar)
- Analiz aralığı: 2500 ms · pencere 60 s · simülasyon (250 ms tur)
- Gruplar: `korunan` = üretim defterinin eşleştirdikleri (aynı-cisim referansı) · `bosluk-1h`/`bosluk-2h` = yalnız adayın KURTARDIĞI çiftler · `rastgele` = aynı kutuplu şans eşleşmesi.
- `bant` = ölçü bandı uyumu (`sameSizeBand`) · `ölçü` = göreli uzun kenar farkı · `güç` = tepe genliği (`magnetic`) göreli farkı · `z` = z-skor göreli farkı · `derinlik` = |Δ| (ölçülen çift sayısı `n`) · `boşluk` = kutu boşluğu/ hücre.
- Ölçüm: 2026-11-10T06:51:43.248Z

## cihaz-ble-20261109-161614-336.bin

| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen korelasyon | derinlik (n) | boşluk (hücre) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| korunan | 25 | 3 | 3 | %12 | 0.331 | 0.599 | 0.001 | 0.001 | 0.053 | 0.644 | 0 (25) | 0 |
| bosluk-1h | 9 | 3 | 2 | %33 | 0.238 | 0.332 | 0 | 0.001 | 0.04 | 0.956 | 0 (9) | 0.65 |
| bosluk-2h | 25 | 4 | 4 | %20 | 0.258 | 0.501 | 0 | 0.001 | 0.04 | 0.592 | 0 (25) | 1.18 |
| merkez-1h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| merkez-2h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| rastgele | 163 | 43 | 27 | %42 | 0.01 | 0.399 | 0.001 | 0.004 | 0.059 | 0.928 | 0 (163) | 20.3 |
### Desen ölçütü adayları (yalnız desen şartı)

Üretim ölçütü: `korelasyon` — 3×3 profil korelasyonu (1−r).
Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.
`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — "ölçülemedi" hüküm değildir.

| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut | 0.348 | %92 | %67 | %58 | 34 puan | %100 | %100 | %98 | %12 | %33 | %15 | %12 | %33 | %16 | -4 puan |
| agirlik | 0.348 | %92 | %67 | %58 | 34 puan | %100 | %100 | %98 | %12 | %33 | %15 | %12 | %33 | %16 | -4 puan |
| duz | 0.348 | %92 | %89 | %83 | 10 puan | %100 | %100 | %98 | %12 | %33 | %20 | %12 | %33 | %21 | -9 puan |
| sekil | 4.282 | %92 | %89 | %91 | 1 puan | %100 | %100 | %98 | %12 | %22 | %26 | %12 | %22 | %26 | -14 puan |
| **korelasyon** | 1.774 | %91 | %100 | %93 | -2 puan | %92 | %67 | %62 | %12 | %22 | %17 | %13 | %33 | %27 | -14 puan |
| ince | 0.447 | %95 | %100 | %68 | 27 puan | %80 | %67 | %66 | %12 | %22 | %10 | %15 | %33 | %16 | -1 puan |
| ince-sekil | 9.472 | %95 | %100 | %97 | -2 puan | %80 | %67 | %66 | %12 | %22 | %17 | %15 | %33 | %26 | -11 puan |

### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)

Aynı-cisim referans sınırları: ölçü ≤ 0.599 · güç ≤ 0.001 · desen (`korelasyon`) ≤ 1.774

| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |
|---|---|---|---|---|---|---|
| 131 | 0.84 | ✗ | 0.332 | 0.001 | 0.13 | 3/4 (ölçü · güç · desen) |
| 171 | 0.09 | ✓ | 0 | 0.001 | 1.047 | 4/4 (bant · ölçü · güç · desen) |
| 191 | 0.9 | ✗ | 0 | 0 | 0.866 | 3/4 (ölçü · güç · desen) |
| 191 | 0.65 | ✗ | 0.251 | 0 | 1.075 | 3/4 (ölçü · güç · desen) |
| 211 | 0.83 | ✗ | 0.331 | 0.001 | — | 2/4 (ölçü · güç) |
| 221 | 0.33 | ✓ | 0 | 0 | — | 3/4 (bant · ölçü · güç) |
| 221 | 0.33 | ✗ | 0.324 | 0 | — | 2/4 (ölçü · güç) |
| 221 | 0.15 | ✗ | 0.017 | 0 | 0.323 | 3/4 (ölçü · güç · desen) |
| 231 | 0.75 | ✓ | 0.238 | 0 | 1.474 | 4/4 (bant · ölçü · güç · desen) |


## cihaz-ble-20261109-160906-037.bin

| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen korelasyon | derinlik (n) | boşluk (hücre) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| korunan | 9 | 2 | 2 | %22 | 0.232 | 0.4 | 0.002 | 0.004 | 0.214 | 1.186 | 0.01 (9) | 0 |
| bosluk-1h | 5 | 3 | 1 | %60 | 0.007 | 0.334 | 0 | 0.001 | 0.015 | 1.259 | 0 (5) | 0.24 |
| bosluk-2h | 7 | 4 | 2 | %57 | 0.007 | 0.334 | 0 | 0.002 | 0.03 | 0.954 | 0 (7) | 0.41 |
| merkez-1h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| merkez-2h | 1 | 1 | 0 | %100 | 0 | 0 | 0 | 0 | 0.03 | — | 0 (1) | 0.11 |
| rastgele | 71 | 28 | 11 | %39 | 0.003 | 0.336 | 0 | 0.002 | 0.059 | 0.995 | 0 (71) | 14.82 |
### Desen ölçütü adayları (yalnız desen şartı)

Üretim ölçütü: `korelasyon` — 3×3 profil korelasyonu (1−r).
Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.
`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — "ölçülemedi" hüküm değildir.

| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut | 0.793 | %100 | %60 | %79 | 21 puan | %78 | %100 | %89 | %22 | %40 | %20 | %28 | %40 | %22 | 6 puan |
| agirlik | 0.793 | %100 | %60 | %79 | 21 puan | %78 | %100 | %89 | %22 | %40 | %20 | %28 | %40 | %22 | 6 puan |
| duz | 0.596 | %100 | %100 | %95 | 5 puan | %78 | %100 | %89 | %22 | %60 | %38 | %28 | %60 | %43 | -14 puan |
| sekil | 5.254 | %100 | %100 | %83 | 18 puan | %78 | %100 | %89 | %22 | %60 | %34 | %28 | %60 | %38 | -10 puan |
| **korelasyon** | 1.821 | %100 | %50 | %82 | 18 puan | %67 | %40 | %55 | %22 | %20 | %16 | %33 | %50 | %28 | 5 puan |
| ince | 0.529 | %100 | %67 | %58 | 42 puan | %78 | %60 | %68 | %22 | %40 | %14 | %28 | %67 | %21 | 8 puan |
| ince-sekil | 7.278 | %100 | %100 | %96 | 4 puan | %78 | %60 | %68 | %22 | %60 | %32 | %28 | %100 | %48 | -19 puan |

### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)

Aynı-cisim referans sınırları: ölçü ≤ 0.4 · güç ≤ 0.004 · desen (`korelasyon`) ≤ 1.821

| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |
|---|---|---|---|---|---|---|
| 31 | 0.24 | ✓ | 0.007 | 0 | 1.992 | 3/4 (bant · ölçü · güç) |
| 91 | 0.41 | ✓ | 0.003 | 0 | 0.526 | 4/4 (bant · ölçü · güç · desen) |
| 111 | 0.18 | ✗ | 0.333 | 0.001 | — | 2/4 (ölçü · güç) |
| 161 | 0.11 | ✓ | 0 | 0 | — | 3/4 (bant · ölçü · güç) |
| 231 | 0.92 | ✗ | 0.334 | 0 | — | 2/4 (ölçü · güç) |


## cihaz-ble-20261109-155225-404.bin

| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen korelasyon | derinlik (n) | boşluk (hücre) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| korunan | 61 | 25 | 23 | %41 | 0.332 | 0.751 | 0.088 | 0.31 | 0.101 | 0.384 | 0.23 (61) | 0 |
| bosluk-1h | 21 | 5 | 1 | %24 | 0.499 | 0.751 | 0.18 | 0.441 | 0.217 | 1.23 | 0.47 (21) | 0.52 |
| bosluk-2h | 41 | 9 | 3 | %22 | 0.499 | 0.749 | 0.133 | 0.407 | 0.187 | 0.977 | 0.37 (41) | 0.98 |
| merkez-1h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| merkez-2h | 1 | 1 | 0 | %100 | 0 | 0 | 0.18 | 0.18 | 0.288 | — | 0.48 (1) | 0.75 |
| rastgele | 143 | 18 | 7 | %13 | 0.5 | 0.875 | 0.119 | 0.518 | 0.186 | 0.95 | 0.37 (143) | 6.58 |
### Desen ölçütü adayları (yalnız desen şartı)

Üretim ölçütü: `korelasyon` — 3×3 profil korelasyonu (1−r).
Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.
`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — "ölçülemedi" hüküm değildir.

| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut | 1.53 | %92 | %80 | %78 | 14 puan | %80 | %71 | %71 | %39 | %19 | %12 | %49 | %27 | %17 | 32 puan |
| agirlik | 1.53 | %92 | %80 | %78 | 14 puan | %80 | %71 | %71 | %39 | %19 | %12 | %49 | %27 | %17 | 32 puan |
| duz | 1.157 | %92 | %93 | %92 | 0 puan | %80 | %71 | %71 | %38 | %19 | %11 | %47 | %27 | %16 | 31 puan |
| sekil | 5.37 | %92 | %93 | %96 | -4 puan | %80 | %71 | %71 | %39 | %14 | %12 | %49 | %20 | %17 | 32 puan |
| **korelasyon** | 1.626 | %93 | %100 | %75 | 18 puan | %66 | %14 | %28 | %38 | %5 | %5 | %57 | %34 | %18 | 40 puan |
| ince | 1.798 | %92 | %100 | %77 | 15 puan | %62 | %48 | %46 | %34 | %19 | %10 | %55 | %40 | %22 | 34 puan |
| ince-sekil | 2.772 | %92 | %90 | %85 | 8 puan | %62 | %48 | %46 | %31 | %14 | %8 | %50 | %30 | %19 | 31 puan |

### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)

Aynı-cisim referans sınırları: ölçü ≤ 0.751 · güç ≤ 0.31 · desen (`korelasyon`) ≤ 1.626

| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |
|---|---|---|---|---|---|---|
| 41 | 0.5 | ✗ | 0.775 | 0.057 | — | 1/4 (güç) |
| 51 | 0.03 | ✗ | 0.888 | 0.485 | — | 0/4 |
| 71 | 0.87 | ✗ | 0.336 | 0.454 | — | 1/4 (ölçü) |
| 71 | 0 | ✗ | 0.666 | 0.441 | 1.499 | 2/4 (ölçü · desen) |
| 81 | 0.14 | ✗ | 0.503 | 0.047 | — | 2/4 (ölçü · güç) |
| 81 | 0 | ✗ | 0.665 | 0.441 | 0.43 | 2/4 (ölçü · desen) |
| 91 | 0.69 | ✗ | 0.497 | 0.18 | — | 2/4 (ölçü · güç) |
| 101 | 0.78 | ✗ | 0.5 | 0.073 | — | 2/4 (ölçü · güç) |
| 101 | 0.98 | ✓ | 0.005 | 0.056 | — | 3/4 (bant · ölçü · güç) |
| 111 | 0.83 | ✗ | 0.75 | 0.182 | — | 2/4 (ölçü · güç) |
| 111 | 0.51 | ✗ | 0.667 | 0.182 | — | 2/4 (ölçü · güç) |
| 111 | 0.75 | ✓ | 0 | 0.18 | — | 3/4 (bant · ölçü · güç) |
| 141 | 0.68 | ✗ | 0.332 | 0.088 | — | 2/4 (ölçü · güç) |
| 141 | 0.05 | ✗ | 0.751 | 0.182 | — | 2/4 (ölçü · güç) |
| 151 | 0.7 | ✗ | 0.251 | 0.278 | — | 2/4 (ölçü · güç) |
| 161 | 0.5 | ✗ | 0.332 | 0.059 | — | 2/4 (ölçü · güç) |
| 171 | 0.5 | ✓ | 0 | 0 | 1.23 | 4/4 (bant · ölçü · güç · desen) |
| 181 | 0.66 | ✗ | 0.749 | 0.119 | — | 2/4 (ölçü · güç) |
| 191 | 0.51 | ✓ | 0 | 0.18 | — | 3/4 (bant · ölçü · güç) |
| 201 | 0.52 | ✗ | 0.499 | 0 | — | 2/4 (ölçü · güç) |
| 211 | 0.72 | ✓ | 0 | 0.071 | — | 3/4 (bant · ölçü · güç) |


## Kayıtlar arası karşılaştırma (üretim ölçütü)

| kayıt | korunan çift | kurtarılan ≤1 hücre | ≤2 hücre | şans | taban (desensiz): korunan | ≤1 hücre | ≤2 hücre | şans | taban ayrımı | desenli olası: korunan | ≤1 hücre | ≤2 hücre | şans | ölçülebilir (≤1 hücre) | ölçülen içinde ayrım |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261109-161614-336.bin | 25 | 9 | 25 | 163 | %12 | %33 | %16 | %26 | -14 puan | %12 | %22 | %16 | %17 | %67 | -14 puan |
| cihaz-ble-20261109-160906-037.bin | 9 | 5 | 7 | 71 | %22 | %60 | %57 | %39 | -17 puan | %22 | %20 | %29 | %16 | %40 | 5 puan |
| cihaz-ble-20261109-155225-404.bin | 61 | 21 | 41 | 143 | %41 | %24 | %22 | %13 | 28 puan | %38 | %5 | %7 | %5 | %14 | 40 puan |

## Sınırlar (hüküm değil)

- SİMÜLASYON (250 ms tur modeli); tespitler nesne kanıtı değildir.
- `korunan` grubu "aynı cisim" REFERANSIDIR ama üretim kuralının kendi kararıdır; kurtarılan grup imzada referansa yaklaşırsa "aynı cisim olabilir", şansa yaklaşırsa "ayrı ölçüm" kanıtı zayıf kalır.
- ADAYLAR üretimde kullanılmaz; bu tablo eşiği değiştirmez (ölçülmüş ayrışma olmadan eşik yazılmaz).
