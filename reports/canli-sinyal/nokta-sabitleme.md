# Nokta sayısını sabitlemek 3B dolguyu değiştirir mi?

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells`
- Adaylar: ilk N (tarama durur) · son N (kayan pencere) × N = 500 · 1000 · 2000 · 4000 · 8000 · 9216
- Üretim tavanı (son aday): `STEP_GRID_MAX_CELLS` = 9216
- Elle yazılan bölüm `<!-- elle:başla -->` … `<!-- elle:bitir -->` arasında durur; sonda yalnız bu aralığı korur (dışına yazılan metin bir sonraki koşumda silinir).
- Ölçüm: 2026-12-13T14:02:09.984Z
<!-- /AUTO:s0 -->

## Havuz (kayıt ortalaması)

<!-- AUTO:s1 -->
| kural | N | doluluk | hücre (m) | destek medyan | tespit | onaylı |
|---|---|---|---|---|---|---|
| ilk N (tarama durur) | 500 | %67 | 0.98 | 1 | 4.25 | 4.25 |
| son N (kayan pencere) | 500 | %67 | 0.98 | 1 | 6 | 6 |
| ilk N (tarama durur) | 1000 | %76 | 0.98 | 1 | 7.75 | 7.75 |
| son N (kayan pencere) | 1000 | %76 | 0.98 | 1 | 6.75 | 6.75 |
| ilk N (tarama durur) | 2000 | %83 | 0.98 | 1 | 12.75 | 12.75 |
| son N (kayan pencere) | 2000 | %83 | 0.98 | 1 | 9 | 9 |
| ilk N (tarama durur) | 4000 | %93 | 0.98 | 1 | 13.25 | 13.25 |
| son N (kayan pencere) | 4000 | %93 | 0.98 | 1 | 13.25 | 13.25 |
| ilk N (tarama durur) | 8000 | %93 | 0.98 | 1 | 13.25 | 13.25 |
| son N (kayan pencere) | 8000 | %93 | 0.98 | 1 | 13.25 | 13.25 |
| ilk N (tarama durur) | 9216 | %93 | 0.98 | 1 | 13.25 | 13.25 |
| son N (kayan pencere) | 9216 | %93 | 0.98 | 1 | 13.25 | 13.25 |
<!-- /AUTO:s1 -->

## Kayıt bazında — nokta adayları

<!-- AUTO:s2 -->
| kayıt | adım ızgarası | kural | N | nokta | hücre | doluluk | hücre (m) | destek medyan/max | tespit | onaylı |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 24×25 | ilk N (tarama durur) | 500 | 500 | 500/625 | %80 | 0.98 | 1/1 | 5 | 5 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | son N (kayan pencere) | 500 | 500 | 500/625 | %80 | 0.98 | 1/1 | 10 | 10 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | ilk N (tarama durur) | 1000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | son N (kayan pencere) | 1000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | ilk N (tarama durur) | 2000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | son N (kayan pencere) | 2000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | ilk N (tarama durur) | 4000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | son N (kayan pencere) | 4000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | ilk N (tarama durur) | 8000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | son N (kayan pencere) | 8000 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | ilk N (tarama durur) | 9216 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 24×25 | son N (kayan pencere) | 9216 | 586 | 586/625 | %94 | 0.98 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | ilk N (tarama durur) | 500 | 500 | 500/3481 | %14 | 0.992 | 1/1 | 7 | 7 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | son N (kayan pencere) | 500 | 500 | 500/3481 | %14 | 0.992 | 1/1 | 9 | 9 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | ilk N (tarama durur) | 1000 | 1000 | 1000/3481 | %29 | 0.992 | 1/1 | 15 | 15 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | son N (kayan pencere) | 1000 | 1000 | 1000/3481 | %29 | 0.992 | 1/1 | 11 | 11 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | ilk N (tarama durur) | 2000 | 2000 | 2000/3481 | %57 | 0.992 | 1/1 | 35 | 35 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | son N (kayan pencere) | 2000 | 2000 | 2000/3481 | %57 | 0.992 | 1/1 | 20 | 20 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | ilk N (tarama durur) | 4000 | 3372 | 3372/3481 | %97 | 0.992 | 1/1 | 37 | 37 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | son N (kayan pencere) | 4000 | 3372 | 3372/3481 | %97 | 0.992 | 1/1 | 37 | 37 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | ilk N (tarama durur) | 8000 | 3372 | 3372/3481 | %97 | 0.992 | 1/1 | 37 | 37 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | son N (kayan pencere) | 8000 | 3372 | 3372/3481 | %97 | 0.992 | 1/1 | 37 | 37 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | ilk N (tarama durur) | 9216 | 3372 | 3372/3481 | %97 | 0.992 | 1/1 | 37 | 37 |
| cihaz-ble-20261213-113046-968.bin | 58×59 | son N (kayan pencere) | 9216 | 3372 | 3372/3481 | %97 | 0.992 | 1/1 | 37 | 37 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | ilk N (tarama durur) | 500 | 500 | 500/576 | %87 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | son N (kayan pencere) | 500 | 500 | 500/576 | %87 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | ilk N (tarama durur) | 1000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | son N (kayan pencere) | 1000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | ilk N (tarama durur) | 2000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | son N (kayan pencere) | 2000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | ilk N (tarama durur) | 4000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | son N (kayan pencere) | 4000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | ilk N (tarama durur) | 8000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | son N (kayan pencere) | 8000 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | ilk N (tarama durur) | 9216 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 23×24 | son N (kayan pencere) | 9216 | 538 | 538/576 | %93 | 0.979 | 1/1 | 4 | 4 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | ilk N (tarama durur) | 500 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | son N (kayan pencere) | 500 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | ilk N (tarama durur) | 1000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | son N (kayan pencere) | 1000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | ilk N (tarama durur) | 2000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | son N (kayan pencere) | 2000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | ilk N (tarama durur) | 4000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | son N (kayan pencere) | 4000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | ilk N (tarama durur) | 8000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | son N (kayan pencere) | 8000 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | ilk N (tarama durur) | 9216 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 11×12 | son N (kayan pencere) | 9216 | 125 | 125/144 | %87 | 0.958 | 1/1 | 1 | 1 |
<!-- /AUTO:s2 -->

## Büyüyen tur — ÜRETİM planı (ilk turun dondurduğu hücre boyu)

<!-- AUTO:s3 -->
| kayıt | tur | nokta | hücre (m) | gridRes | hücre | doluluk | destek medyan/max | tespit |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 1 | 49 | 1 | 12 | 49/144 | %34 | 1/1 | 0 |
| cihaz-ble-20261213-113347-960.bin | 2 | 98 | 1 | 12 | 98/144 | %68 | 1/1 | 1 |
| cihaz-ble-20261213-113347-960.bin | 3 | 147 | 1 | 13 | 147/169 | %87 | 1/1 | 2 |
| cihaz-ble-20261213-113347-960.bin | 4 | 195 | 1 | 14 | 195/196 | %99 | 1/1 | 2 |
| cihaz-ble-20261213-113347-960.bin | 5 | 244 | 1 | 16 | 244/256 | %95 | 1/1 | 4 |
| cihaz-ble-20261213-113347-960.bin | 6 | 293 | 1 | 18 | 293/324 | %90 | 1/1 | 4 |
| cihaz-ble-20261213-113347-960.bin | 7 | 342 | 1 | 19 | 342/361 | %95 | 1/1 | 3 |
| cihaz-ble-20261213-113347-960.bin | 8 | 391 | 1 | 20 | 391/400 | %98 | 1/1 | 3 |
| cihaz-ble-20261213-113347-960.bin | 9 | 440 | 1 | 21 | 440/441 | %100 | 1/1 | 6 |
| cihaz-ble-20261213-113347-960.bin | 10 | 488 | 1 | 23 | 488/529 | %92 | 1/1 | 7 |
| cihaz-ble-20261213-113347-960.bin | 11 | 537 | 1 | 24 | 537/576 | %93 | 1/1 | 7 |
| cihaz-ble-20261213-113347-960.bin | 12 | 586 | 1 | 25 | 586/625 | %94 | 1/1 | 11 |
| cihaz-ble-20261213-113046-968.bin | 1 | 281 | 1 | 17 | 281/289 | %97 | 1/1 | 6 |
| cihaz-ble-20261213-113046-968.bin | 2 | 562 | 1 | 24 | 562/576 | %98 | 1/1 | 5 |
| cihaz-ble-20261213-113046-968.bin | 3 | 843 | 1 | 30 | 843/900 | %94 | 1/1 | 11 |
| cihaz-ble-20261213-113046-968.bin | 4 | 1124 | 1 | 34 | 1124/1156 | %97 | 1/1 | 13 |
| cihaz-ble-20261213-113046-968.bin | 5 | 1405 | 1 | 38 | 1405/1444 | %97 | 1/1 | 17 |
| cihaz-ble-20261213-113046-968.bin | 6 | 1686 | 1 | 42 | 1686/1764 | %96 | 1/1 | 20 |
| cihaz-ble-20261213-113046-968.bin | 7 | 1967 | 1 | 45 | 1967/2025 | %97 | 1/1 | 28 |
| cihaz-ble-20261213-113046-968.bin | 8 | 2248 | 1 | 48 | 2248/2304 | %98 | 1/1 | 29 |
| cihaz-ble-20261213-113046-968.bin | 9 | 2529 | 1 | 51 | 2529/2601 | %97 | 1/1 | 32 |
| cihaz-ble-20261213-113046-968.bin | 10 | 2810 | 1 | 54 | 2810/2916 | %96 | 1/1 | 34 |
| cihaz-ble-20261213-113046-968.bin | 11 | 3091 | 1 | 56 | 3091/3136 | %99 | 1/1 | 32 |
| cihaz-ble-20261213-113046-968.bin | 12 | 3372 | 1 | 59 | 3372/3481 | %97 | 1/1 | 37 |
| cihaz-ble-20261213-113017-489.bin | 1 | 45 | 1 | 12 | 45/144 | %31 | 1/1 | 0 |
| cihaz-ble-20261213-113017-489.bin | 2 | 90 | 1 | 12 | 90/144 | %63 | 1/1 | 2 |
| cihaz-ble-20261213-113017-489.bin | 3 | 135 | 1 | 12 | 135/144 | %94 | 1/1 | 2 |
| cihaz-ble-20261213-113017-489.bin | 4 | 179 | 1 | 14 | 179/196 | %91 | 1/1 | 4 |
| cihaz-ble-20261213-113017-489.bin | 5 | 224 | 1 | 15 | 224/225 | %100 | 1/1 | 4 |
| cihaz-ble-20261213-113017-489.bin | 6 | 269 | 1 | 17 | 269/289 | %93 | 1/1 | 2 |
| cihaz-ble-20261213-113017-489.bin | 7 | 314 | 1 | 18 | 314/324 | %97 | 1/1 | 5 |
| cihaz-ble-20261213-113017-489.bin | 8 | 359 | 1 | 19 | 359/361 | %99 | 1/1 | 4 |
| cihaz-ble-20261213-113017-489.bin | 9 | 404 | 1 | 21 | 404/441 | %92 | 1/1 | 6 |
| cihaz-ble-20261213-113017-489.bin | 10 | 448 | 1 | 22 | 448/484 | %93 | 1/1 | 5 |
| cihaz-ble-20261213-113017-489.bin | 11 | 493 | 1 | 23 | 493/529 | %93 | 1/1 | 5 |
| cihaz-ble-20261213-113017-489.bin | 12 | 538 | 1 | 24 | 538/576 | %93 | 1/1 | 4 |
| cihaz-ble-20261213-113003-037.bin | 1 | 10 | 1 | 12 | 10/144 | %7 | 1/1 | 0 |
| cihaz-ble-20261213-113003-037.bin | 2 | 21 | 1 | 12 | 21/144 | %15 | 1/1 | 0 |
| cihaz-ble-20261213-113003-037.bin | 3 | 31 | 1 | 12 | 31/144 | %22 | 1/1 | 0 |
| cihaz-ble-20261213-113003-037.bin | 4 | 42 | 1 | 12 | 42/144 | %29 | 1/1 | 0 |
| cihaz-ble-20261213-113003-037.bin | 5 | 52 | 1 | 12 | 52/144 | %36 | 1/1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 6 | 63 | 1 | 12 | 63/144 | %44 | 1/1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 7 | 73 | 1 | 12 | 73/144 | %51 | 1/1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 8 | 83 | 1 | 12 | 83/144 | %58 | 1/1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 9 | 94 | 1 | 12 | 94/144 | %65 | 1/1 | 2 |
| cihaz-ble-20261213-113003-037.bin | 10 | 104 | 1 | 12 | 104/144 | %72 | 1/1 | 0 |
| cihaz-ble-20261213-113003-037.bin | 11 | 115 | 1 | 12 | 115/144 | %80 | 1/1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 12 | 125 | 1 | 12 | 125/144 | %87 | 1/1 | 1 |

- **KAPI YEŞİL**: büyüyen turların hiçbirinde hücre başına ölçüm 2'yi aşmadı (12×12 kaba plaka üretimde imkânsız).
<!-- /AUTO:s3 -->

## Kök neden — birim uzayı → metre çerçevesi

<!-- AUTO:s4 -->
| kayıt | durum | nokta | hücre boyu (m) | gridRes | hücre | doluluk | destek medyan/max | tespit |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | unit | 59 | 1 | 12 | 59/144 | %41 | 1/1 | 2 |
| cihaz-ble-20261213-113347-960.bin | stale | 586 | 1 | 18 | 324/324 | %100 | 2/4 | 8 |
| cihaz-ble-20261213-113347-960.bin | fresh | 586 | 0.48 | 25 | 586/625 | %94 | 1/1 | 9 |
| cihaz-ble-20261213-113046-968.bin | unit | 337 | 1 | 19 | 337/361 | %93 | 1/1 | 5 |
| cihaz-ble-20261213-113046-968.bin | stale | 3372 | 0.2 | 60 | 3372/3600 | %94 | 1/1 | 29 |
| cihaz-ble-20261213-113046-968.bin | fresh | 3372 | 0.2 | 60 | 3372/3600 | %94 | 1/1 | 29 |
| cihaz-ble-20261213-113017-489.bin | unit | 54 | 1 | 12 | 54/144 | %38 | 1/1 | 1 |
| cihaz-ble-20261213-113017-489.bin | stale | 538 | 1 | 17 | 289/289 | %100 | 2/4 | 3 |
| cihaz-ble-20261213-113017-489.bin | fresh | 538 | 0.5 | 24 | 538/576 | %93 | 1/1 | 4 |
| cihaz-ble-20261213-113003-037.bin | unit | 13 | 1 | 12 | 13/144 | %9 | 1/1 | 0 |
| cihaz-ble-20261213-113003-037.bin | stale | 125 | 1 | 12 | 120/144 | %83 | 1/1 | 1 |
| cihaz-ble-20261213-113003-037.bin | fresh | 125 | 1 | 12 | 120/144 | %83 | 1/1 | 1 |
<!-- /AUTO:s4 -->

## Sabit son durumda çözünürlük süpürmesi (nokta aynı)

<!-- AUTO:s5 -->
| kayıt | istek | gridRes | hücre | doluluk | hücre (m) | destek medyan/max | değer sd | tespit | onaylı |
|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | plan | 25 | 586/625 | %94 | 0.98 | 1/1 | 27.43 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 12 | 18 | 324/324 | %100 | 1.361 | 2/4 | 24.61 | 8 | 8 |
| cihaz-ble-20261213-113347-960.bin | 24 | 25 | 586/625 | %94 | 0.98 | 1/1 | 27.43 | 11 | 11 |
| cihaz-ble-20261213-113347-960.bin | 48 | 49 | 586/2401 | %24 | 0.5 | 1/1 | 27.43 | 4 | 4 |
| cihaz-ble-20261213-113347-960.bin | 96 | 96 | 586/9216 | %6 | 0.255 | 1/1 | 27.43 | 0 | 0 |
| cihaz-ble-20261213-113046-968.bin | plan | 59 | 3372/3481 | %97 | 0.992 | 1/1 | 30.39 | 37 | 37 |
| cihaz-ble-20261213-113046-968.bin | 12 | 42 | 1764/1764 | %100 | 1.393 | 2/4 | 28.39 | 21 | 21 |
| cihaz-ble-20261213-113046-968.bin | 24 | 42 | 1764/1764 | %100 | 1.393 | 2/4 | 28.39 | 21 | 21 |
| cihaz-ble-20261213-113046-968.bin | 48 | 49 | 2401/2401 | %100 | 1.194 | 1/4 | 29.28 | 25 | 25 |
| cihaz-ble-20261213-113046-968.bin | 96 | 96 | 3372/9216 | %37 | 0.609 | 1/1 | 30.39 | 47 | 47 |
| cihaz-ble-20261213-113017-489.bin | plan | 24 | 538/576 | %93 | 0.979 | 1/1 | 57.96 | 4 | 4 |
| cihaz-ble-20261213-113017-489.bin | 12 | 17 | 289/289 | %100 | 1.382 | 2/4 | 49.8 | 3 | 3 |
| cihaz-ble-20261213-113017-489.bin | 24 | 25 | 538/625 | %86 | 0.94 | 1/1 | 57.96 | 6 | 6 |
| cihaz-ble-20261213-113017-489.bin | 48 | 49 | 538/2401 | %22 | 0.48 | 1/1 | 57.96 | 0 | 0 |
| cihaz-ble-20261213-113017-489.bin | 96 | 96 | 538/9216 | %6 | 0.245 | 1/1 | 57.96 | 0 | 0 |
| cihaz-ble-20261213-113003-037.bin | plan | 12 | 125/144 | %87 | 0.958 | 1/1 | 30.97 | 1 | 1 |
| cihaz-ble-20261213-113003-037.bin | 12 | 13 | 125/169 | %74 | 0.885 | 1/1 | 30.97 | 0 | 0 |
| cihaz-ble-20261213-113003-037.bin | 24 | 25 | 125/625 | %20 | 0.46 | 1/1 | 30.97 | 0 | 0 |
| cihaz-ble-20261213-113003-037.bin | 48 | 50 | 125/2500 | %5 | 0.23 | 1/1 | 30.97 | 0 | 0 |
| cihaz-ble-20261213-113003-037.bin | 96 | 96 | 125/9216 | %1 | 0.12 | 1/1 | 30.97 | 0 | 0 |
<!-- /AUTO:s5 -->

## Havuz — çözünürlük süpürmesi (nokta aynı)

<!-- AUTO:s6 -->
| istek | gerçekleşen | doluluk | destek medyan | destek max | değer sd | tespit |
|---|---|---|---|---|---|---|
| plan | 30 | %93 | 1 | 1 | 36.69 | 13.25 |
| 12 | 22.5 | %93 | 1.75 | 3.25 | 33.44 | 8 |
| 24 | 29.25 | %75 | 1.25 | 1.75 | 36.19 | 9.5 |
| 48 | 49.25 | %38 | 1 | 1.75 | 36.41 | 7.25 |
| 96 | 96 | %13 | 1 | 1 | 36.69 | 11.75 |
<!-- /AUTO:s6 -->

## Bulgu (tablodan)

<!-- AUTO:s7 -->
- **Kırpma doluluğu düşürür ama haritayı boşaltır**: `ilk N (tarama durur)` için 500 → 9216 noktada doluluk %67 → %93; tespit 4.25 → 13.25. Doluluk düşüşü "daha az dolgu" değil, taranmamış alanın boş kalmasıdır.
- **Kayan pencere daha da kötü**: `son N (kayan pencere)` 500 → 9216 noktada tespit 6 → 13.25; eski bölge haritadan düşer.
- **Asıl etken ızgara ölçeği (düzeltmeden ÖNCE)**: kaba 12×12 ızgara (144 hücre) hücre başına 20–64 ölçüm ortalar, tespit 1–3'e düşer ve hücre değerlerinin sd'si 310 → 226 iner (düzleşme); 96×96 ızgarada destek 1–2, tespit 34–83. Düzeltmeden sonra istenen 12 bile destek tabanıyla 22.5'e yükselir (süpürme tablosu).
- Yani "kaç nokta" sorusu dolguyu çözmez; nokta tavanı üretimde ZATEN var (`STEP_GRID_MAX_CELLS`, metrajlı yolda). Çözülen şey gösterim/analiz ızgarasının hücre boyudur — düzeltme üretimde: `ui/live/liveGridPlan.js` → `LIVE_GRID_MAX_SUPPORT`.
- **Kök neden ÖLÇÜLDÜ ve DÜZELTİLDİ**: birim uzayında kurulmuş İLK plan (cellM 1) metre çerçevesine devralınınca hücre boyu 1 "m" kalıyor ve 12 m çerçeve 12×12 = 144 hücreye çöküyordu — düzeltme ÖNCESİ aynı senaryoda res 12, destek 64/64/25/20, tespit 1/1/2/3. Üretim artık `LIVE_GRID_MAX_SUPPORT = 2` destek tabanını uygular; SONRA aynı senaryoda res 17.5, destek 1.5 (max ≤ 2), tespit 5.5; sıfırdan plan res 24.5, destek 1, tespit 6.5.
- **Dondurulan hücre boyu ilk turdan geliyor**: 4 kayıtta ilk turda hücre medyanı 1 m (res 12), son turda hücre 1 m (res 24.5) — hücre boyu sabit kaldığı için tarama büyüdükçe res KENDİLİĞİNDEN büyür. Büyüyen turların hiçbirinde hücre başına ölçüm 2'yi aşmıyor (KAPI satırı); res 12 zorlansa bile destek tabanı devreye girer.

<!-- elle:başla -->` … `<!-- elle:bitir -->
<!-- /AUTO:s7 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s8 -->
- SİMÜLASYON: kayıt tek seferde çözülür; gerçek BLE zamanlaması, pencere büyümesi ve operatör etkileşimi yoktur.
- Kırpma listeye uygulanır (`ilk N` / `son N`); üretimde kırpma `stepGridPoints`in `windowed` kuralıyla SON adımları tutar.
- Tespitler nesne kanıtı değildir; doluluk yüzdesi "harita doğru" demek değildir.
<!-- /AUTO:s8 -->

## Düzeltme — üretim kodu

<!-- AUTO:s9 -->
**Kök neden (doğrulandı):** `planLiveGrid` hücre boyunu İLK turdan donduruyor. Canlı akış metraj yokken sıra ızgarasını 1 hücre = 1 birim uzayında kurar; operatör çerçevesi/metraj izi sonradan geldiğinde noktalar metre uzayında yeniden yerleşir ama donmuş `cellM` 1 "m" kalır → 12 m'lik çerçeve 12×12 = 144 hücre, hücre başına 20–64 ölçüm, tespit 1–3. Ekran görüntüsündeki `144/144 hücre (%100)` durumu bu senaryoyla birebir üretildi (ilk tur birim uzayı, sonra 12 × 12 m çerçeve).

**Düzeltme:** `ui/live/liveGridPlan.js` → `LIVE_GRID_MAX_SUPPORT = 2` (destek bütçesi). Izgara çözünürlüğü artık `res ≥ ceil(sqrt(ölçüm / 2))` tabanının altına inemez; hücre başına 2'den fazla ölçüm ortalanamaz. Eşik ölçümden seçildi: sağlıklı planda hücre başına 1–2 ölçüm ve kayıt başına onlarca tespit, kaba plakada 20–64 ölçüm ve 1–3 tespit. Plan `supportRes` alanını da taşır (tanı).

**Öncesi / sonrası — birim uzayı → 12×12 m çerçeve (aynı 4 gerçek kayıt):**

| kayıt | önce res | önce destek | önce tespit | sonra res | sonra destek | sonra tespit |
|---|---|---|---|---|---|---|
| cihaz-ble-20261205-193239-415 | 12 (144 hücre) | 64 | 1 | 68 (4 624 hücre) | 2 | 5 |
| cihaz-ble-20261205-191917-771 | 12 (144 hücre) | 64 | 1 | 68 (4 624 hücre) | 2 | 36 |
| cihaz-ble-20261205-180301-587 | 12 (144 hücre) | 25 | 2 | 44 (1 936 hücre) | 2 | 7 |
| cihaz-ble-20261205-175902-529 | 12 (144 hücre) | 20 | 3 | 41 (1 681 hücre) | 2 | 9 |

> Bu turda eklenen pencere-küçülme kuralından sonra `stale` satırı artık sıfırdan planla AYNI kafesi kurar (aşağıdaki "Tespit sayısı incelemesi").

Aynı etki sabit son durumda da görülür: **12×12 zorlandığında** önce res 13 (169 hücre, destek 56, tespit 1–3) olurken, düzeltmeden sonra taban devreye girip res 41–93, destek 2 veriyor (süpürme tablosu). Sağlıklı yol (plan) DEĞİŞMEDİ: res 57–96, destek 1–2 — düzeltme yalnız kaba plakayı engelliyor.

**Regresyon kilidi:**
- `ui/live/__tests__/liveGridPlan.test.js` → "birim uzayından metre çerçevesine geçen ESKİ plan 12×12'ye ÇÖKMEZ (destek bütçesi)": aynı senaryoda `gridRes ≥ ceil(sqrt(9 216 / 2)) = 68`, `supportRes` doğru, hücre başına ölçüm ≤ 2.
- `scripts/livePointCapProbe.test.js` (opt-in) → gerçek kayıtlarda büyüyen her turda `nokta / res² ≤ 2`; rapor "KAPI YEŞİL" satırını yazar.

**Sınırlar:** ölçüm simülasyondur (gerçek BLE zamanlaması ve operatör etkileşimi yok); birim→metre geçişi üretim fonksiyonlarıyla yeniden üretildi, sahada hangi anda tetiklendiği bu turda gözlenmedi. Destek bütçesi seyrek ölçümde dolguyu azaltabilir (boş hücreler ortalamayla doldurulmaz) — bu bilinçli: uydurma/ortalama plaka yerine ölçülmemiş hücre boş kalır. Tespit sayısı kayda bağlıdır (3–4 bin noktalı kayıtlarda 5–9); düzeltme onu azaltmıyor, kaba plakadaki 1–3'ten kurtarıyor. Çalışan uygulamada görsel kontrol ve saha turu bu turun kapsamı dışında.
<!-- /AUTO:s9 -->

## Ölçüm

<!-- AUTO:s10 -->
- Ölçüm notu: Tespit sayısı incelemesi — kalan 2. kök neden

**Soru:** ızgara çökmesi gitti (res 41–68, hücre başına ölçüm ≤ 2) ama tespitler 5 / 36 / 7 / 9'da kaldı. Bu sayıyı ızgara çözünürlüğü/destek mi, dedektör eşiği mi, veri mi belirliyor?

**Düzenek:** `scripts/liveDetectionCountProbe.mjs` (+ opt-in test). Aynı 4 kayıt, 12 × 12 m çerçeve, %50 hassasiyet; zincir üretiminkiyle aynı: `stepGridPoints` → plan → `buildDataGrid` → `analyzeLiveCells`; aşama sayımı üretim dedektörüyle (`analyzeDepth` → `buildStructureDetections` → `summarizeTiers`). Ham çıktı: `reports/canli-sinyal/tespit-sayisi.md`.

**Aşama kırılımı (düzeltme öncesi üretim planı, %50):**

| kayıt | ham küme | onaylı | aday | tespit | tohum z | min alan (hücre) |
|---|---|---|---|---|---|---|
| …193239 | 13 | 5 | 0 | 5 | 1,75 | 133 |
| …191917 | 57 | 36 | 0 | 36 | 1,75 | 133 |
| …180301 | 11 | 7 | 0 | 7 | 1,75 | 133 |
| …175902 | 9 | 9 | 0 | 9 | 1,75 | 133 |

- **Aday kademesi HİÇ dolmuyor (0/4 kayıt):** min alan (133 hücre) ve min güven kapısı tespit sayısını belirlemiyor; bütün tespitler ONAYLI kademeden geliyor ve onaylılar bu kapıdan muaf.
- **Hassasiyet çubuğu sayıyı değiştirmiyor:** %20 → %95 arasında kayıt 3'te 13→10, kayıt 4'te 12→11; kayıt 1'de 3→4, kayıt 2'de 53→27. Yani eşik düşürmek "onlarca" üretmiyor; sınır eşik değil.
- **Izgara süpürmesi (aynı noktalar, res zorlanmış 24…96):** kayıt 1'de en yüksek 6 (res 64) ve res 96'da 1 — hiçbir çözünürlükte onlarca YOK. Kayıt 3'te 4→9→15→31→14→17→16, kayıt 4'te 4→11→10→11→59→14→20→22→16: onlarca yalnız tek bir çözünürlükte (64/72) ve komşusunda çökerek (59 → 14) çıkıyor — ızgara ölçeğine bağlı kararsız bir artış, sağlıklı bir kazanç değil.

**Kök neden 2 (ölçüldü):** `planLiveGrid` penceresi KÜÇÜLDÜĞÜNDE (birim uzayı 131 birim → operatör metrajı 12 m) donmuş hücre boyunu hâlâ geçerli sayıyordu. Destek bütçesi 12×12 plakayı engelliyor, ama hücre boyu kaba kalıyordu: üretim res 44–68, sıfırdan plan res 57–93. Sonuç: aynı noktalarda üretim 7/9/36 iken sıfırdan plan 10/13/68 — **fark ızgara ölçeğinden geliyordu, veriden değil.** (Kayıt 1 istisnası: üretim 5, sıfırdan 3; iki ölçüm de tek haneli.)

**Düzeltme:** `ui/live/liveGridPlan.js` → `SPACE_SHRINK_TOLERANCE = 0.99`. Canlı pencere yalnız BÜYÜR (sınırlar monotondur); bir turda %1'den fazla küçülme, noktaların başka bir koordinat uzayına yerleştiğini söyler. O hâlde donmuş `cellM`/taban geçersizdir ve kafes sıfırdan çözülür (`spaceReset` bayrağı tanı için). Eşik ölçümden: 2 ondalık çerçeve yuvarlaması ≤ %1; gerçek uzay değişimi 131 → 12 birim (%91 küçülme). Pencere büyürken kafes korunur (yanlış sıfırlama yok).

**Öncesi / sonrası — üretim planı, aynı 4 kayıt, 12 × 12 m:**

| kayıt | önce res | önce hücre (m) | önce destek | önce tespit | sonra res | sonra hücre (m) | sonra destek | sonra tespit |
|---|---|---|---|---|---|---|---|---|
| …193239 | 68 | 0,176 | 2/4 | 5 | 93 | 0,129 | 1/4 | 3 |
| …191917 | 68 | 0,176 | 2/4 | 36 | 93 | 0,129 | 1/4 | 68 |
| …180301 | 44 | 0,271 | 2/4 | 7 | 63 | 0,189 | 1/1 | 10 |
| …175902 | 41 | 0,290 | 2/4 | 9 | 57 | 0,209 | 1/1 | 13 |

- Üretim artık sıfırdan planla BİREBİR aynı (res/hücre/destek/tespit satırları eşleşiyor) — devralınan kaba kafes kalmadı.
- Toplam tespit 57 → 94; kayıt 2'de 36 → 68. Kayıt 1'de 5 → 3: eski 5'in 2'si 2 örnek/hücre ortalamasından gelen tekrarlı kümeydi, sıfırdan planda yeniden üretilmiyor (aynı hücrelerde hassasiyet %95'te bile 4).
- Hücre başına ölçüm her kayıtta ≤ 2 (destek tabanı gereği); 12×12 plaka yok.

**Kalan sınır — veri (ölçümle):** kayıt 1'de 3 tespit, kayıt 3'te 10, kayıt 4'te 13. Bu kayıtlarda sıfırdan plan (artık üretimle aynı) da aynı sayıları veriyor; ızgara süpürmesinde istikrarlı onlarca yok (kayıt 1: 1–6; kayıt 3: tek 72 sıçraması; kayıt 4: tek 64 sıçraması, komşusunda 14) ve hassasiyet çubuğu sayıyı değiştirmiyor (aday 0). Yani bu kayıtların ölçülen verisi 12 × 12 m ölçeğinde onlarca ayrı ayrı onaylı küme içermiyor; sayıyı zorlamak eşik/ölçek oyunu olurdu.

**Regresyon kilidi:** `ui/live/__tests__/liveGridPlan.test.js` → "pencere KÜÇÜLÜRSE (koordinat uzayı değişti) hücre boyu YENİDEN çözülür" (`spaceReset` doğru, hücre 1 "m"ye takılmaz, res ≥ 90) + "pencere BÜYÜRKEN kafes korunur (yanlış sıfırlama yok)". Ölçüm düzeneği: `scripts/liveDetectionCountProbe.test.js` (opt-in).

<!-- elle:bitir -->
<!-- /AUTO:s10 -->
