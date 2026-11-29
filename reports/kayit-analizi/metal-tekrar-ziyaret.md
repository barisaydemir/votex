# Metal tekrarı — göreli izin yeniden ziyaretleri (iki yön)

Ölçüm: 2026-11-26 · 55 kayıt

Pencere EŞİT SATIR SAYISINA BÖLÜNMEDİ. Geçiş, göreli yürüyüş izinin
(`magneticTrack.localization.framePoints`) kendi içinde tekrar etmeyen segmentidir;
iz daha önce geçtiği bir noktaya **1 hücre yarıçapında** dönerse geçiş kapanır,
yenisi orada açılır (en kısa geçiş 6 adım). İz, üretimin KENDİ dönüşümüyle
(`recordingTrackOf`) ızgara uzayına taşınır.

## 1) İleri yön — dönüş noktalarında metal var mı?

Her dönüş noktası için ÜRETİM metal tespitlerine en yakın mesafe ölçülür.
Geçiş başına ayrı analiz YAPILMAZ: üretim ızgarası (`trackGridPoints`) hücreleri
birleştirir (hücre başına tek medyan + `samples`); birleşik değeri iki geçişe yazmak
tekrarı ÜRETİRDİ.

| kesit | dönüş | dönüşte metal | şans tabanı | tekrar çıkan kayıt |
| --- | --- | --- | --- | --- |
| ≤ 1 hücre | 39 | 0 | 0 | 0 / 55 |
| ≤ 2 hücre | 39 | 0 | 0 | 0 / 55 |
| ≤ 3 hücre | 39 | 0 | 0 | 0 / 55 |
| ≤ 5 hücre | 39 | 0 | 0 | 0 / 55 |

- Geçiş: **94** · dönüş: **39** · kayıtlardaki metal: **37**

## 2) Ters yön — metal tespitlerinin hücreleri kaç kez ziyaret edilmiş?

İz hücre dizisinde her hücrenin kaç AYRI ziyareti olduğu sayılır (ardışık aynı hücre
tek ziyaret); metal tespitlerinin düştüğü hücrelerin ziyaret sayısı bu dağılımdan okunur.
Şans tabanı: izin gördüğü hücrelerden AYNI SAYIDA deterministik çekiliş
(`200` çekiliş); oran/ortalama bu çekilişlerin ortalamasıdır.

| metal (ziyaretli hücrede) | 1 ziyaret | ≥2 ziyaret | ≥3 ziyaret | ortalama ziyaret | şans ≥2 | şans ortalama |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 2 | 0 | 0 | 1,00 | 0,01 | 0,11 |

- Metal tespiti: **37** · izin HİÇ uğramadığı hücrede: **35**
- Ziyaret edilen hücre: **1733** · metal düşen hücre: **2**
- "1 ziyaret" = metal hücresi izde yalnız bir kez geçilmiş; "≥2" = iz oraya geri dönmüş.
- Metal hücresi azsa (burada 2) oran kırılgan: sayı "tekrar yok" değil "ölçülecek kadar örnek yok" demektir.

## Kayıt bazında

| kayıt | geçiş | dönüş | metal | dönüşte metal ≤1 | ≤2 | ≤5 | 1 ziyaret | ≥2 | ≥3 | şans ≥2 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261126-093456-917.bin | 2 | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261126-091839-625.bin | 2 | 1 | 3 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| cihaz-ble-20261125-152348-536.bin | 4 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261125-151629-457.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261125-151146-181.bin | 2 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261125-150645-338.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261124-134533-619.bin | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261124-102005-012.bin | 2 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261123-115734-113.bin | 2 | 1 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| cihaz-ble-20261123-104605-737.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261123-092702-686.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261123-092027-539.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261123-081253-475.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261122-174346-846.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261122-143606-715.bin | 1 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261122-132607-030.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261122-122522-837.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261120-142017-842.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261120-124721-158.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261120-081206-237.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261119-164220-705.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261119-143332-727.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261119-125036-713.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261119-105741-986.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261117-135432-791.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261117-121801-511.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261117-121503-946.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261117-110904-910.bin | 4 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-160428-959.bin | 6 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-154107-007.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-131058-331.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-123539-081.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-101108-466.bin | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-084559-778.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261116-082324-469.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261115-161539-102.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261115-120500-640.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261114-172744-210.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261114-144658-577.bin | 2 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261114-131433-550.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261110-142613-885.bin | 1 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261105-093154-591.bin | 2 | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261104-145710-720.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261104-143206-999.bin | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261104-132631-315.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261030-082516-393.bin | 1 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261029-162111-136.bin | 1 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261029-104841-255.bin | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261027-105444-442.bin | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261027-103132-021.bin | 2 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261025-123347-990.bin | 1 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261025-113624-846.bin | 3 | 2 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261025-111538-986.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261024-152847-251.bin | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |
| cihaz-ble-20261021-145804-380.bin | 1 | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | — |

SINIR: iz göreli (adım × varsayım), hücre = tarama sırası/ızgara hücresi (metre iddiası
yok); yakınlık ve ziyaret sayısı "aynı hedef" kanıtı değildir. ÜRETİM KURALI DEĞİŞMEDİ.

