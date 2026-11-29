# Kayıt analizi — 'ele' hükmü ve boş kayıtların sebebi (ölçüm)

Ölçüm: 2026-11-25 · 10 gerçek kayıt

KURAL DEĞİŞMEDİ: hassasiyet %50 · ölçü toleransı üretim varsayılanı; bu rapor
yalnız sayıları yazar. Tekilsiz bantlar `recurringSizeBands(..., {minRecurrence: 1})`
ile görünür kılındı — üretim kararı hâlâ `minRecurrence: 2`.

## 1) 'Ele' neden hiç oluşmuyor

Hüküm havuzu `analyzeLiveCells` çıktısıdır ve o havuz `tieredStructureSets(...).kept`
ile süzülür: **`tier === "noise"` tespitler hükme HİÇ ulaşmaz**. Yani 'ele' için
gereken "onaysız" taraf yalnız `candidate` kademesinden gelebilir; o da tekilsiz
ölçü bandında kalırsa 'ele' olur.

| kayıt | tespit | onaylı | aday kademe | gürültü | tekrar eden | tekilsiz | ölçüsüz | çiz | aday | ele | bant (≥2) | tek band |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261125-152348-536.bin | 2 | 2 | 0 | 0 | 0 | 2 | 0 | 0 | 2 | 0 | 0 | 2 |
| cihaz-ble-20261125-151629-457.bin | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261125-151146-181.bin | 2 | 2 | 0 | 0 | 0 | 2 | 0 | 0 | 2 | 0 | 0 | 2 |
| cihaz-ble-20261125-150645-338.bin | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261124-134533-619.bin | 1 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 1 |
| cihaz-ble-20261124-134339-165.bin | 7 | 7 | 0 | 0 | 5 | 2 | 0 | 5 | 2 | 0 | 2 | 2 |
| cihaz-ble-20261124-133850-718.bin | 3 | 3 | 0 | 0 | 2 | 1 | 0 | 2 | 1 | 0 | 1 | 1 |
| cihaz-ble-20261124-102005-012.bin | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| cihaz-ble-20261123-115734-113.bin | 1 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 1 |
| cihaz-ble-20261123-115035-318.bin | 2 | 2 | 0 | 0 | 2 | 0 | 0 | 2 | 0 | 0 | 1 | 0 |

### Toplam ve kademe × tekrar

- Tespit: **18** · onaylı: **18** · aday kademe: **0** · gürültü: **0** · kademesiz: **0**
- Tekrar eden: **9** · tekilsiz bant üyesi: **9** · ölçüsü okunamayan: **0**
- Bant (≥2): **4** · tek band (1 üye): **9** · tüm bant: **13**

| kademe \ tekrar | tekrar var | tekrar yok |
| --- | --- | --- |
| onaylı | 9 → **çiz** | 9 → **aday** |
| aday | 0 → **aday** | 0 → **ele** |

**'Ele' üretebilecek tek hücre** (aday kademe + tekrar yok): **0**.
Güven: 11 tespitte okundu (min 0.511 · medyan 0.558 · max 0.684), 7 tespitte yok.

## 2) Boş kayıtların sebebi

Süre `arrivals.csv` ilk/son varış damgasından; satır = çözülen |B| ölçümü;
hücre = ızgara hücresi; z = hücre manyetiğinin tepe (ortalama/σ) ve çukur
(medyan/MAD) ölçeğindeki z-skoru.

| kayıt | tespit | süre (sn) | chunk | |B| satır | hücre | |B| min | |B| max | aralık | ntRange | tepe z | çukur z | tepe tohum | çukur tohum | künye | sebep |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261125-152348-536.bin | 2 | 600.5 | 8657 | 8657 | 425 | -3659.0 | 742.0 | 4401.0 | 1485.7 | 1.96 | -4.45 | 2 | 41 | kapanmadı · 0 chunk · 0 B | tespit var |
| cihaz-ble-20261125-151629-457.bin | 0 | 125.6 | 2162 | 2162 | 164 | -777.0 | 121.0 | 898.0 | 570.1 | 1.23 | -1.49 | 0 | 0 | kapanmadı · 0 chunk · 0 B | sinyal eşik altı (tepe z 1.23 < 1.75 · çukur z -1.49 > -1.75) |
| cihaz-ble-20261125-151146-181.bin | 2 | 134.0 | 2236 | 2236 | 178 | -2364.0 | 157.0 | 2521.0 | 1291.5 | 1.04 | -5.25 | 0 | 67 | kapanmadı · 0 chunk · 0 B | tespit var |
| cihaz-ble-20261125-150645-338.bin | 0 | 262.3 | 4255 | 4255 | 289 | -889.0 | 1641.0 | 2530.0 | 1228.3 | 1.14 | -1.62 | 0 | 0 | kapanmadı · 0 chunk · 0 B | sinyal eşik altı (tepe z 1.14 < 1.75 · çukur z -1.62 > -1.75) |
| cihaz-ble-20261124-134533-619.bin | 1 | 182.8 | 3019 | 3019 | 158 | -39353.0 | 19762.0 | 59115.0 | 2611.6 | 2.19 | -1.56 | 2 | 0 | kapanmadı · 0 chunk · 0 B | tespit var |
| cihaz-ble-20261124-134339-165.bin | 7 | 71.5 | 1331 | 1331 | 1295 | -734.0 | 269.0 | 1003.0 | 203.0 | 2.10 | -13.24 | 14 | 48 | kapanmadı · 0 chunk · 0 B | tespit var |
| cihaz-ble-20261124-133850-718.bin | 3 | 194.7 | 3647 | 3647 | 3587 | -54.0 | 395.0 | 449.0 | 308.0 | 2.08 | -3.50 | 11 | 382 | kapanmadı · 0 chunk · 0 B | tespit var |
| cihaz-ble-20261124-102005-012.bin | 0 | 396.5 | 6263 | 6263 | 102 | -2572.0 | 6428.0 | 9000.0 | 3940.7 | 1.70 | -1.27 | 0 | 0 | tam · 6263 chunk · 271003 B | sinyal eşik altı (tepe z 1.70 < 1.75 · çukur z -1.27 > -1.75) |
| cihaz-ble-20261123-115734-113.bin | 1 | 168.2 | 2450 | 2450 | 76 | -24444.0 | 4587.0 | 29031.0 | 1255.3 | 2.03 | -3.58 | 4 | 2 | tam · 2450 chunk · 112643 B | tespit var |
| cihaz-ble-20261123-115035-318.bin | 2 | 383.8 | 6177 | 6177 | 59 | -11209.0 | 4347.0 | 15556.0 | 3405.9 | 1.03 | -5.92 | 0 | 9 | tam · 6177 chunk · 277492 B | tespit var |

### Boş (0 tespit) ile dolu kayıtların karşılaştırması

- Boş: **3** kayıt · ortalama süre **261.5 sn** · ortalama |B| satır **4226.7** · ortalama hücre **185.0**
- Dolu: **7** kayıt · ortalama süre **247.9 sn** · ortalama |B| satır **3931.0** · ortalama hücre **825.4**

SINIR: bu bir olasılık/nesne kanıtı değildir; 'ele' sayısı hüküm havuzunun
kendi kuralının sonucudur, sahadaki nesne yokluğunun kanıtı değildir.
