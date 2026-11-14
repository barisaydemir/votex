# Odak penceresi — kabul ölçümü (P2)

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: `stepGridPoints` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` → `radarFocusTarget` → `focusWindowFor` → `focusCells` → `analyzeLiveCells` (+ karıştırılmış kontrol)
- Hassasiyet: %50 · pencere AYNI ızgarada (ince ızgara ikinci kural olurdu)
- Ölçüm: 2026-11-10T14:19:42.762Z

## Kayıt başına

| kayıt | sahne hücre | pencere hücre | hedef genlik | odak tespit | kontrol tespit | kontrolü yendi |
|---|---|---|---|---|---|---|
| cihaz-ble-20261110-125559-269.bin | 7513 | 119 | 864.7 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 4348 | 28 | 1634.8 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 1762 | 24 | 225.3 | 2 | 1 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 8932 | 51 | 1254.7 | 0 | 1 | ✗ |
| cihaz-ble-20261110-110600-137.bin | 39 | — | — | — | — | ölçülmüş hedef yok (pencere kurulamadı) |
| cihaz-ble-20261110-110314-045.bin | 1330 | — | — | — | — | ölçülmüş hedef yok (pencere kurulamadı) |

## Havuz

- Ölçülen kayıt: 4
- Kontrolü yenen: 1 (berabere 1)
- Odak tespit toplamı: 2 · kontrol: 3

## Sonuç (ölçülen sayıdan türetildi)

- pencere kontrolü 1/4 koşumda yendi — "ayrıntı" iddiası kurulmaz

## Sınırlar (hüküm değil)

- Pencere hücre cinsindendir: canlı haritada hücre tarama sırasıdır, metre iddiası yoktur.
- Kontrol aynı pencere ve aynı ızgaradır; yalnız hücre DEĞERLERİ karıştırılır.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız "pencere ayrıntı mı" sorusunu sınar.
