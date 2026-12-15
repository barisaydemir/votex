# Odak penceresi — kabul ölçümü (P2)

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: `stepGridPoints` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` → `radarFocusTarget` → `focusWindowFor` → `focusCells` → `analyzeLiveCells` (+ karıştırılmış kontrol)
- Hassasiyet: %50 · pencere AYNI ızgarada (ince ızgara ikinci kural olurdu)
- Ölçüm: 2026-12-13T14:46:25.639Z
<!-- /AUTO:s0 -->

## Kayıt başına

<!-- AUTO:s1 -->
| kayıt | sahne hücre | pencere hücre | hedef genlik | odak tespit | kontrol tespit | kontrolü yendi |
|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 586 | 18 | 263 | 1 | 0 | ✓ |
| cihaz-ble-20261213-113046-968.bin | 3372 | 66 | 277 | 2 | 1 | ✓ |
| cihaz-ble-20261213-113017-489.bin | 538 | 30 | 274 | 0 | 0 | ✗ |
| cihaz-ble-20261213-113003-037.bin | 125 | 18 | 235 | 0 | 0 | ✗ |
| cihaz-ble-20261213-112934-253.bin | 540 | 24 | 349 | 0 | 0 | ✗ |
| cihaz-ble-20261213-112913-743.bin | 319 | 21 | 2913 | 0 | 1 | ✗ |
<!-- /AUTO:s1 -->

## Havuz

<!-- AUTO:s2 -->
- Ölçülen kayıt: 6
- Kontrolü yenen: 2 (berabere 3)
- Odak tespit toplamı: 3 · kontrol: 2
<!-- /AUTO:s2 -->

## Sonuç (ölçülen sayıdan türetildi)

<!-- AUTO:s3 -->
- pencere kontrolü 2/6 koşumda yendi — "ayrıntı" iddiası kurulmaz
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- Pencere hücre cinsindendir: canlı haritada hücre tarama sırasıdır, metre iddiası yoktur.
- Kontrol aynı pencere ve aynı ızgaradır; yalnız hücre DEĞERLERİ karıştırılır.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız "pencere ayrıntı mı" sorusunu sınar.
<!-- /AUTO:s4 -->
