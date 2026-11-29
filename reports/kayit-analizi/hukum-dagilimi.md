# Kayıt analizi — hüküm dağılımı ve çizim (tek çekim · tek analiz)

Ölçüm: 2026-11-25 · 10 kayıt

Kural: `recurringSizeBands` (aynı EN/BOY bandında ≥2 tespit) + tespitin kendi
`tier`ı (`confirmed`) → **çiz**; yalnız biri → **aday**; ikisi de yok → **ele**.
Görsel dil (`recordingStyle`): çiz dolu · aday soluk/kesikli · ele çizilmez.
Üretim ayarı: hassasiyet %50 · ölçü toleransı 0.25.
Konum yoksa birim tarama sırasıdır (hücre).

| kayıt | nokta | konum | tespit | çiz | aday | ele | bant | çizilen yapı | 3B nesne | 2B kutu | çekim noktası (ilk çiz) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261125-152348-536.bin | 0 | yok | 2 | 0 | 2 | 0 | 0 | 2 | 7 | 2 | — |
| cihaz-ble-20261125-151629-457.bin | 0 | yok | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261125-151146-181.bin | 0 | yok | 2 | 0 | 2 | 0 | 0 | 2 | 7 | 2 | — |
| cihaz-ble-20261125-150645-338.bin | 0 | yok | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261124-134533-619.bin | 0 | yok | 1 | 0 | 1 | 0 | 0 | 1 | 3 | 1 | — |
| cihaz-ble-20261124-134339-165.bin | 0 | yok | 7 | 5 | 2 | 0 | 2 | 7 | 17 | 7 | (-14.58 · -14.6) → 2,52 birim · 75,6° · veri çerçevesi |
| cihaz-ble-20261124-133850-718.bin | 0 | yok | 3 | 2 | 1 | 0 | 1 | 3 | 6 | 3 | (-14.75 · -14.75) → 28,3 birim · 1,4° · veri çerçevesi |
| cihaz-ble-20261124-102005-012.bin | 0 | yok | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261123-115734-113.bin | 0 | yok | 1 | 0 | 1 | 0 | 0 | 1 | 3 | 1 | — |
| cihaz-ble-20261123-115035-318.bin | 0 | yok | 2 | 2 | 0 | 0 | 1 | 2 | 4 | 2 | (-2.25 · -0.5) → 4,28 birim · 0,3° · veri çerçevesi |

**Toplam**: 18 tespit · 9 çiz · 9 aday · 0 ele · **18 yapı çizildi** (3B + 2B aynı liste).
