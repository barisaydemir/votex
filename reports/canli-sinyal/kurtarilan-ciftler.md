# Kurtarılan eşleşme çiftlerinin imzası — aynı cisim mi?

<!-- AUTO:s0 -->
- Kayıt filtresi: (yok — ölçülen tüm kayıtlar)
- Analiz aralığı: 2500 ms · pencere 60 s · simülasyon (250 ms tur)
- Gruplar: `korunan` = üretim defterinin eşleştirdikleri (aynı-cisim referansı) · `bosluk-1h`/`bosluk-2h` = yalnız adayın KURTARDIĞI çiftler · `rastgele` = aynı kutuplu şans eşleşmesi.
- `bant` = ölçü bandı uyumu (`sameSizeBand`) · `ölçü` = göreli uzun kenar farkı · `güç` = tepe genliği (`magnetic`) göreli farkı · `z` = z-skor göreli farkı · `derinlik` = |Δ| (ölçülen çift sayısı `n`) · `boşluk` = kutu boşluğu/ hücre.
- Ölçüm: 2026-12-13T13:15:15.345Z
<!-- /AUTO:s0 -->

## cihaz-ble-20261213-113347-960.bin

<!-- AUTO:s1 -->
| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen korelasyon | derinlik (n) | boşluk (hücre) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| korunan | 29 | 19 | 8 | %69 | 0 | 0.499 | 0 | 0.08 | 0.019 | 0 | 0.22 (29) | 0 |
| kuresel | 1 | 0 | 0 | %0 | 0.748 | 0.748 | 0.042 | 0.042 | 0.132 | — | 1.67 (1) | 0 |
| bosluk-1h | 8 | 2 | 0 | %38 | 0.292 | 0.75 | 0.039 | 0.096 | 0.117 | 0.609 | 1.17 (8) | 0.5 |
| bosluk-2h | 9 | 2 | 0 | %44 | 0.253 | 0.75 | 0.042 | 0.096 | 0.149 | 0.609 | 1.13 (9) | 0.5 |
| merkez-1h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| merkez-2h | 2 | 1 | 0 | %100 | 0.009 | 0.011 | 0.048 | 0.096 | 0.172 | 1.8 | 1.9 (2) | 0.46 |
| rastgele | 69 | 18 | 6 | %33 | 0.395 | 0.67 | 0.039 | 0.096 | 0.112 | 0.186 | 0.72 (69) | 5.99 |
### Desen ölçütü adayları (yalnız desen şartı)

Üretim ölçütü: `korelasyon` — 3×3 profil korelasyonu (1−r).
Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.
`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — "ölçülemedi" hüküm değildir.

| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut | 0.859 | %93 | %50 | %90 | 3 puan | %97 | %75 | %73 | %66 | %13 | %23 | %68 | %17 | %32 | 36 puan |
| agirlik | 0.859 | %93 | %50 | %90 | 3 puan | %97 | %75 | %73 | %66 | %13 | %23 | %68 | %17 | %32 | 36 puan |
| duz | 0.569 | %93 | %67 | %90 | 3 puan | %97 | %75 | %73 | %66 | %13 | %23 | %68 | %17 | %32 | 36 puan |
| sekil | 2 | %93 | %100 | %96 | -3 puan | %97 | %75 | %73 | %66 | %25 | %23 | %68 | %33 | %32 | 36 puan |
| **korelasyon** | 1.336 | %93 | %67 | %71 | 22 puan | %48 | %38 | %20 | %28 | %0 | %9 | %57 | %0 | %43 | 14 puan |
| ince | 0.632 | %92 | %25 | %74 | 18 puan | %86 | %50 | %55 | %66 | %13 | %23 | %76 | %25 | %42 | 34 puan |
| ince-sekil | 1.499 | %92 | %25 | %84 | 8 puan | %86 | %50 | %55 | %62 | %0 | %20 | %72 | %0 | %37 | 35 puan |

### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)

Aynı-cisim referans sınırları: ölçü ≤ 0.499 · güç ≤ 0.08 · desen (`korelasyon`) ≤ 1.336

| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |
|---|---|---|---|---|---|---|
| 32 | 0.38 | ✗ | 0.559 | 0 | — | 1/4 (güç) |
| 52 | 0.42 | ✓ | 0.007 | 0 | 1.8 | 3/4 (bant · ölçü · güç) |
| 62 | 0.55 | ✓ | 0.245 | 0.068 | — | 3/4 (bant · ölçü · güç) |
| 72 | 0.51 | ✗ | 0.331 | 0.044 | — | 2/4 (ölçü · güç) |
| 92 | 0.5 | ✓ | 0.011 | 0.096 | — | 2/4 (bant · ölçü) |
| 102 | 0.21 | ✗ | 0.253 | 0.036 | 0.609 | 3/4 (ölçü · güç · desen) |
| 112 | 0.5 | ✗ | 0.75 | 0.042 | — | 1/4 (güç) |
| 152 | 0.99 | ✗ | 0.399 | 0 | 0.373 | 3/4 (ölçü · güç · desen) |
<!-- /AUTO:s1 -->

## cihaz-ble-20261213-113046-968.bin

<!-- AUTO:s2 -->
| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen korelasyon | derinlik (n) | boşluk (hücre) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| korunan | 107 | 30 | 22 | %29 | 0.332 | 0.75 | 0.038 | 0.148 | 0.092 | 0.796 | 0.2 (107) | 0 |
| kuresel | 5 | 1 | 1 | %20 | 0.4 | 0.636 | 0.029 | 0.074 | 0.041 | 1.147 | 0.12 (5) | 0 |
| bosluk-1h | 67 | 19 | 6 | %28 | 0.5 | 0.715 | 0.048 | 0.147 | 0.115 | 0.74 | 0.64 (67) | 0.6 |
| bosluk-2h | 105 | 25 | 8 | %26 | 0.499 | 0.714 | 0.048 | 0.147 | 0.115 | 0.783 | 0.64 (105) | 0.98 |
| merkez-1h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| merkez-2h | 8 | 8 | 3 | %100 | 0.001 | 0.249 | 0.025 | 0.088 | 0.051 | 1.038 | 0.21 (8) | 0.26 |
| rastgele | 482 | 96 | 38 | %21 | 0.497 | 0.751 | 0.05 | 0.14 | 0.127 | 0.905 | 0.51 (482) | 18.01 |
### Desen ölçütü adayları (yalnız desen şartı)

Üretim ölçütü: `korelasyon` — 3×3 profil korelasyonu (1−r).
Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.
`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — "ölçülemedi" hüküm değildir.

| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut | 1.343 | %91 | %91 | %92 | -1 puan | %94 | %85 | %75 | %27 | %27 | %19 | %29 | %32 | %25 | 4 puan |
| agirlik | 1.402 | %91 | %93 | %93 | -2 puan | %94 | %85 | %75 | %27 | %27 | %19 | %29 | %32 | %25 | 4 puan |
| duz | 1.177 | %91 | %97 | %94 | -3 puan | %94 | %85 | %75 | %27 | %27 | %19 | %29 | %32 | %25 | 4 puan |
| sekil | 3.347 | %91 | %93 | %86 | 5 puan | %94 | %85 | %75 | %26 | %25 | %17 | %28 | %30 | %23 | 5 puan |
| **korelasyon** | 1.773 | %91 | %78 | %90 | 2 puan | %65 | %34 | %34 | %21 | %9 | %8 | %32 | %26 | %23 | 9 puan |
| ince | 1.167 | %91 | %86 | %86 | 4 puan | %69 | %63 | %51 | %24 | %21 | %17 | %35 | %33 | %33 | 2 puan |
| ince-sekil | 3.553 | %91 | %98 | %92 | -1 puan | %69 | %63 | %51 | %23 | %22 | %16 | %34 | %36 | %32 | 2 puan |

### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)

Aynı-cisim referans sınırları: ölçü ≤ 0.75 · güç ≤ 0.148 · desen (`korelasyon`) ≤ 1.773

| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |
|---|---|---|---|---|---|---|
| 31 | 0.07 | ✗ | 0.604 | 0.023 | 0.529 | 3/4 (ölçü · güç · desen) |
| 41 | 0.72 | ✗ | 0.247 | 0.05 | 1.997 | 2/4 (ölçü · güç) |
| 51 | 0.76 | ✗ | 0.336 | 0.093 | 1.606 | 3/4 (ölçü · güç · desen) |
| 51 | 0.72 | ✗ | 0.505 | 0.147 | — | 2/4 (ölçü · güç) |
| 61 | 0.12 | ✗ | 0.75 | 0.139 | — | 1/4 (güç) |
| 61 | 0.99 | ✓ | 0 | 0 | — | 3/4 (bant · ölçü · güç) |
| 71 | 0.13 | ✗ | 0.555 | 0.031 | 0.891 | 3/4 (ölçü · güç · desen) |
| 81 | 0.9 | ✗ | 0.249 | 0.104 | 0.469 | 3/4 (ölçü · güç · desen) |
| 81 | 0.99 | ✗ | 0.6 | 0.095 | — | 2/4 (ölçü · güç) |
| 81 | 0.78 | ✗ | 0.5 | 0.023 | — | 2/4 (ölçü · güç) |
| 81 | 0.3 | ✗ | 0.714 | 0.039 | — | 2/4 (ölçü · güç) |
| 91 | 0.02 | ✓ | 0.002 | 0 | 0 | 4/4 (bant · ölçü · güç · desen) |
| 91 | 0.99 | ✓ | 0 | 0.039 | — | 3/4 (bant · ölçü · güç) |
| 101 | 0.99 | ✗ | 0.501 | 0.099 | — | 2/4 (ölçü · güç) |
| 101 | 0.78 | ✗ | 0.715 | 0.132 | — | 2/4 (ölçü · güç) |
| 101 | 0.98 | ✓ | 0 | 0 | — | 3/4 (bant · ölçü · güç) |
| 111 | 0.99 | ✗ | 0.499 | 0.037 | — | 2/4 (ölçü · güç) |
| 111 | 0.89 | ✗ | 0.334 | 0.049 | 0.185 | 3/4 (ölçü · güç · desen) |
| 111 | 0.21 | ✗ | 0.713 | 0.112 | — | 2/4 (ölçü · güç) |
| 111 | 0.98 | ✓ | 0 | 0.037 | — | 3/4 (bant · ölçü · güç) |
| 111 | 0.98 | ✓ | 0 | 0.037 | — | 3/4 (bant · ölçü · güç) |
| 121 | 0.37 | ✓ | 0.202 | 0.009 | 1.575 | 4/4 (bant · ölçü · güç · desen) |
| 121 | 0.73 | ✗ | 0.331 | 0.145 | — | 2/4 (ölçü · güç) |
| 121 | 0.98 | ✓ | 0 | 0.005 | — | 3/4 (bant · ölçü · güç) |
| 121 | 0.99 | ✓ | 0 | 0.037 | — | 3/4 (bant · ölçü · güç) |
| 121 | 0 | ✗ | 0.636 | 0.038 | 0.019 | 3/4 (ölçü · güç · desen) |
| 131 | 0.36 | ✗ | 0.5 | 0.097 | — | 2/4 (ölçü · güç) |
| 131 | 0.82 | ✗ | 0 | 0.077 | — | 2/4 (ölçü · güç) |
| 131 | 0.68 | ✓ | 0.25 | 0 | 0.219 | 4/4 (bant · ölçü · güç · desen) |
| 131 | 0.89 | ✗ | 0.8 | 0.145 | — | 1/4 (güç) |
| 141 | 0.6 | ✗ | 0.51 | 0.073 | — | 2/4 (ölçü · güç) |
| 141 | 0.05 | ✗ | 0.5 | 0.028 | — | 2/4 (ölçü · güç) |
| 141 | 0.52 | ✗ | 0.333 | 0.027 | — | 2/4 (ölçü · güç) |
| 141 | 0.5 | ✗ | 0.6 | 0.076 | — | 2/4 (ölçü · güç) |
| 141 | 0.27 | ✗ | 0.5 | 0.099 | — | 2/4 (ölçü · güç) |
| 141 | 0.01 | ✗ | 0.6 | 0.01 | 0.402 | 3/4 (ölçü · güç · desen) |
| 141 | 0.82 | ✗ | 0.5 | 0.084 | — | 2/4 (ölçü · güç) |
| 151 | 0.01 | ✓ | 0 | 0.088 | — | 3/4 (bant · ölçü · güç) |
| 151 | 0 | ✓ | 0 | 0.077 | — | 3/4 (bant · ölçü · güç) |
| 151 | 0.99 | ✓ | 0 | 0 | — | 3/4 (bant · ölçü · güç) |
| 161 | 0.43 | ✗ | 0.834 | 0.114 | — | 1/4 (güç) |
| 161 | 0.87 | ✓ | 0.2 | 0.076 | 1.958 | 3/4 (bant · ölçü · güç) |
| 171 | 0.64 | ✓ | 0.249 | 0.048 | 0.003 | 4/4 (bant · ölçü · güç · desen) |
| 181 | 0.99 | ✗ | 0.336 | 0.053 | — | 2/4 (ölçü · güç) |
| 181 | 0.69 | ✗ | 0.867 | 0.28 | 0.838 | 1/4 (desen) |
| 181 | 0.09 | ✗ | 0.5 | 0 | — | 2/4 (ölçü · güç) |
| 181 | 0.46 | ✗ | 0.6 | 0.019 | 0.349 | 3/4 (ölçü · güç · desen) |
| 191 | 0.02 | ✓ | 0.001 | 0 | 0 | 4/4 (bant · ölçü · güç · desen) |
| 191 | 0.76 | ✗ | 0.668 | 0.147 | — | 2/4 (ölçü · güç) |
| 191 | 0.58 | ✗ | 0.714 | 0.202 | — | 1/4 (ölçü) |
| 191 | 0.81 | ✓ | 0 | 0 | 2 | 3/4 (bant · ölçü · güç) |
| 201 | 0.51 | ✗ | 0.75 | 0.226 | 0.981 | 1/4 (desen) |
| 201 | 0.51 | ✗ | 0.668 | 0.036 | — | 2/4 (ölçü · güç) |
| 201 | 0.5 | ✓ | 0.249 | 0.01 | 1.876 | 3/4 (bant · ölçü · güç) |
| 201 | 0.88 | ✗ | 0.858 | 0.231 | — | 0/4 |
| 211 | 0.92 | ✓ | 0.249 | 0.04 | 0.74 | 4/4 (bant · ölçü · güç · desen) |
| 211 | 0.99 | ✗ | 0.503 | 0 | — | 2/4 (ölçü · güç) |
| 211 | 0 | ✗ | 0.503 | 0.027 | — | 2/4 (ölçü · güç) |
| 211 | 0.54 | ✗ | 0.668 | 0.013 | — | 2/4 (ölçü · güç) |
| 211 | 0.54 | ✗ | 0.5 | 0.032 | — | 2/4 (ölçü · güç) |
| 211 | 0.78 | ✗ | 0.5 | 0.069 | — | 2/4 (ölçü · güç) |
| 221 | 0.26 | ✗ | 0 | 0.125 | 0.309 | 3/4 (ölçü · güç · desen) |
| 221 | 0.51 | ✗ | 0.503 | 0 | — | 2/4 (ölçü · güç) |
| 221 | 0.5 | ✗ | 0.445 | 0.028 | 1.247 | 3/4 (ölçü · güç · desen) |
| 221 | 0.5 | ✗ | 0.501 | 0.184 | 1.964 | 1/4 (ölçü) |
| 221 | 0.02 | ✗ | 0.668 | 0.064 | — | 2/4 (ölçü · güç) |
| 221 | 0.51 | ✗ | 0.5 | 0.102 | — | 2/4 (ölçü · güç) |
<!-- /AUTO:s2 -->

## cihaz-ble-20261213-113017-489.bin

<!-- AUTO:s3 -->
| grup | çift | olası aynı | olası (desenli) | bant | ölçü medyan | ölçü p90 | güç medyan | güç p90 | z medyan | desen korelasyon | derinlik (n) | boşluk (hücre) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| korunan | 25 | 8 | 7 | %36 | 0.276 | 0.503 | 0 | 0.306 | 0.048 | 0.527 | 0.33 (25) | 0 |
| kuresel | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| bosluk-1h | 3 | 1 | 0 | %67 | 0.005 | 0.5 | 0.027 | 0.417 | 0.054 | — | 2.74 (3) | 0.52 |
| bosluk-2h | 7 | 2 | 0 | %43 | 0.005 | 0.503 | 0.027 | 0.417 | 0.098 | — | 2.74 (7) | 1.43 |
| merkez-1h | 0 | 0 | 0 | — | — | — | — | — | — | — | — (0) | — |
| merkez-2h | 1 | 0 | 0 | %100 | 0 | 0 | 0.417 | 0.417 | 0.329 | — | 3.5 (1) | 0.52 |
| rastgele | 54 | 12 | 6 | %28 | 0.335 | 0.667 | 0.158 | 0.417 | 0.179 | 0.83 | 1.21 (54) | 1.53 |
### Desen ölçütü adayları (yalnız desen şartı)

Üretim ölçütü: `korelasyon` — 3×3 profil korelasyonu (1−r).
Sınır her adayın KENDİ referans p90'ıdır; `ayrım` = korunan payı − şans payı.
`korelasyon` en az 3 ortak kutu ister: 2 kutulu çift desen ÖLÇÜLEMEDİ sayılır (0 uydurulmaz) — "ölçülemedi" hüküm değildir.

| ölçüt | p90 | korunan | bosluk-1h | rastgele | ayrım | ölçülebilir: korunan | bosluk-1h | rastgele | kapılı: korunan | bosluk-1h | rastgele | ölçülen içinde kapılı: korunan | bosluk-1h | rastgele | KARAR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut | 1.685 | %91 | %100 | %89 | 2 puan | %84 | %67 | %67 | %32 | %33 | %22 | %38 | %50 | %33 | 5 puan |
| agirlik | 1.535 | %91 | %100 | %89 | 2 puan | %84 | %67 | %67 | %32 | %33 | %22 | %38 | %50 | %33 | 5 puan |
| duz | 1.411 | %91 | %100 | %97 | -7 puan | %84 | %67 | %67 | %32 | %33 | %22 | %38 | %50 | %33 | 5 puan |
| sekil | 5.922 | %91 | %100 | %92 | -1 puan | %84 | %67 | %67 | %28 | %33 | %20 | %33 | %50 | %31 | 3 puan |
| **korelasyon** | 1.069 | %93 | — | %88 | 6 puan | %60 | %0 | %30 | %28 | %0 | %11 | %47 | — | %38 | 9 puan |
| ince | 0.979 | %94 | %100 | %85 | 10 puan | %72 | %67 | %48 | %32 | %33 | %22 | %44 | %50 | %46 | -2 puan |
| ince-sekil | 3.744 | %94 | %100 | %96 | -2 puan | %72 | %67 | %48 | %28 | %33 | %20 | %39 | %50 | %42 | -4 puan |

### Boşluk ≤ 1 hücre ile kurtarılan çiftler (tek tek)

Aynı-cisim referans sınırları: ölçü ≤ 0.503 · güç ≤ 0.306 · desen (`korelasyon`) ≤ 1.069

| tur | boşluk (hücre) | bant | ölçü farkı | güç farkı | desen farkı | uyan şart |
|---|---|---|---|---|---|---|
| 82 | 0.52 | ✗ | 0.5 | 0.027 | — | 2/4 (ölçü · güç) |
| 112 | 0.51 | ✓ | 0.005 | 0 | — | 3/4 (bant · ölçü · güç) |
| 122 | 0.52 | ✓ | 0 | 0.417 | — | 2/4 (bant · ölçü) |
<!-- /AUTO:s3 -->

## Kayıtlar arası karşılaştırma (üretim ölçütü)

<!-- AUTO:s4 -->
| kayıt | korunan çift | kurtarılan ≤1 hücre | ≤2 hücre | şans | taban (desensiz): korunan | ≤1 hücre | ≤2 hücre | şans | taban ayrımı | desenli olası: korunan | ≤1 hücre | ≤2 hücre | şans | ölçülebilir (≤1 hücre) | ölçülen içinde ayrım |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 29 | 8 | 9 | 69 | %66 | %25 | %22 | %26 | 39 puan | %28 | %0 | %0 | %9 | %38 | 14 puan |
| cihaz-ble-20261213-113046-968.bin | 107 | 67 | 105 | 482 | %28 | %28 | %24 | %20 | 8 puan | %21 | %9 | %8 | %8 | %34 | 9 puan |
| cihaz-ble-20261213-113017-489.bin | 25 | 3 | 7 | 54 | %32 | %33 | %29 | %22 | 10 puan | %28 | %0 | %0 | %11 | %0 | 9 puan |
<!-- /AUTO:s4 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s5 -->
- SİMÜLASYON (250 ms tur modeli); tespitler nesne kanıtı değildir.
- `korunan` grubu "aynı cisim" REFERANSIDIR ama üretim kuralının kendi kararıdır; kurtarılan grup imzada referansa yaklaşırsa "aynı cisim olabilir", şansa yaklaşırsa "ayrı ölçüm" kanıtı zayıf kalır.
- ADAYLAR üretimde kullanılmaz; bu tablo eşiği değiştirmez (ölçülmüş ayrışma olmadan eşik yazılmaz).
<!-- /AUTO:s5 -->
