# 3B saat — çekim zamanı eşlemesi ↔ gerçek alım zamanları

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Ölçüm: 2026-11-26T10:02:29.624Z
- Arşiv: **150** `.bin` · **32** `.arrivals.csv` (%21)
- Ölçüme giren: 32 · zamanlaması ölçülen: 32 · **sapması ölçülen: 32**
- İz türü: **20** göreli yürüyüş izi · **12** tarama sırası · ölçülen x/y olan kayıt: **0**
- Satır modeli (ölçülen x/y olmayan kayıt): **32**

## Yöntem

1. **Zamanlama** (nokta gerekmez): `startOffsetS = ilk alım − startedAt`,
   `endOffsetS = stoppedAt − son alım`, `mtimeAfterLastS = dosya mtime − son alım`.
2. **ÖNCE** (bugüne kadarki üretim): saat `mesafe oranı = kümülatif yol / toplam yol`.
3. **SONRA** (üretim kuralı): ÖLÇÜLEN x/y yoksa saat `satır sırası = i/(n−1)`.
   İz o zaman GÖRELİ yürüyüş izidir (`magneticTrack.ok` — panel onu "manyetik konum (2B)"
   diye gösterir) ya da tarama sırası ızgarasıdır; ölçülen x/y varsa mesafe oranı
   DEĞİŞMEDEN kalır. Her iki eksende
   `hata = (zaman oranı − saat oranı) × saat süresi` (`errorSec > 0` → gerçek zaman saatten ileri).
4. Noktalar üretim yolundan gelir: `.bin` → `pointsFromRecordingBase64` (kayıtlı eşleme);
   alım eşlemesi satır sırasıdır (BLE: her bildirim ayrı `append` = bir satır).

## 1) Zamanlama (tüm ölçülebilen kayıtlar)

| kayıt | alım | süre (s) | kadans (Hz) | ilk alım − startedAt (s) | künye bitişi − son alım (s) | mtime − son alım (s) | bitiş kaynağı |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261126-093456-917.bin | 3089 | 213.70 | 14.50 | 0.96 | — | 0.00 | arrivals |
| cihaz-ble-20261126-091839-625.bin | 3054 | 179.11 | 17.00 | 0.64 | -0.74 | 0.00 | arrivals |
| cihaz-ble-20261125-152348-536.bin | 8657 | 600.54 | 14.40 | 0.57 | — | 0.00 | arrivals |
| cihaz-ble-20261125-151629-457.bin | 2162 | 125.62 | 17.20 | 0.51 | — | 0.00 | arrivals |
| cihaz-ble-20261125-151146-181.bin | 2236 | 134.00 | 16.70 | 0.21 | — | 0.00 | arrivals |
| cihaz-ble-20261125-150645-338.bin | 4255 | 262.34 | 16.20 | 0.38 | — | 0.00 | arrivals |
| cihaz-ble-20261124-134533-619.bin | 3019 | 182.79 | 16.50 | 0.67 | — | 0.00 | arrivals |
| cihaz-ble-20261124-134339-165.bin | 1331 | 71.51 | 18.60 | 0.19 | — | 0.00 | arrivals |
| cihaz-ble-20261124-133850-718.bin | 3647 | 194.66 | 18.70 | 0.76 | — | 0.00 | arrivals |
| cihaz-ble-20261124-102005-012.bin | 6263 | 396.49 | 15.80 | 0.03 | 11521.48 | 0.00 | arrivals |
| cihaz-ble-20261123-115734-113.bin | 2450 | 168.23 | 14.60 | 0.19 | -0.42 | 0.00 | arrivals |
| cihaz-ble-20261123-115035-318.bin | 6177 | 383.77 | 16.10 | 0.32 | -0.09 | 0.00 | arrivals |
| cihaz-ble-20261123-114841-630.bin | 1582 | 99.03 | 16.00 | 0.66 | -0.69 | 0.00 | arrivals |
| cihaz-ble-20261123-104605-737.bin | 7987 | 446.28 | 17.90 | 0.78 | -0.06 | 0.00 | arrivals |
| cihaz-ble-20261123-093220-702.bin | 3194 | 172.72 | 18.50 | 0.71 | 1852.57 | 0.00 | arrivals |
| cihaz-ble-20261123-093013-868.bin | 1432 | 75.93 | 18.80 | 0.90 | — | 0.00 | arrivals |
| cihaz-ble-20261123-092702-686.bin | 2802 | 174.97 | 16.00 | 0.71 | -0.68 | 0.00 | arrivals |
| cihaz-ble-20261123-092027-539.bin | 2780 | 158.39 | 17.50 | 0.58 | — | 0.00 | arrivals |
| cihaz-ble-20261123-090136-747.bin | 674 | 36.38 | 18.50 | 0.78 | — | 0.00 | arrivals |
| cihaz-ble-20261123-090021-248.bin | 1264 | 67.79 | 18.60 | 0.27 | -0.06 | 0.00 | arrivals |
| cihaz-ble-20261123-085938-608.bin | 514 | 27.15 | 18.90 | 0.62 | -0.78 | 0.00 | arrivals |
| cihaz-ble-20261123-085851-605.bin | 643 | 34.59 | 18.60 | 0.62 | -0.21 | 0.00 | arrivals |
| cihaz-ble-20261123-085745-945.bin | 1050 | 56.15 | 18.70 | 0.96 | -0.11 | 0.00 | arrivals |
| cihaz-ble-20261123-081253-475.bin | 2810 | 163.44 | 17.20 | 0.51 | 2376.05 | 0.00 | arrivals |
| cihaz-ble-20261122-174346-846.bin | 3609 | 215.08 | 16.80 | 0.86 | — | 0.00 | arrivals |
| cihaz-ble-20261122-165700-467.bin | 327 | 34.07 | 9.60 | 0.51 | 13.43 | 0.00 | arrivals |
| cihaz-ble-20261122-150457-852.bin | 6573 | 378.40 | 17.40 | 0.89 | — | 0.00 | arrivals |
| cihaz-ble-20261122-143606-715.bin | 2995 | 188.77 | 15.90 | 0.72 | 1537.51 | 0.00 | arrivals |
| cihaz-ble-20261122-132607-030.bin | 1646 | 119.60 | 13.80 | 0.04 | — | 0.00 | arrivals |
| cihaz-ble-20261122-122522-837.bin | 3748 | 226.16 | 16.60 | 0.86 | — | 0.00 | arrivals |
| cihaz-ble-20261121-140359-439.bin | 8696 | 461.71 | 18.80 | 0.45 | -0.17 | 0.00 | arrivals |
| cihaz-ble-20261121-133655-811.bin | 2681 | 147.56 | 18.20 | 0.84 | 494.60 | 0.00 | arrivals |

## 2) Sapma — ÖNCE (saat: mesafe oranı)

| kayıt | iz | ölçülen x/y | göreli nokta | alım | eşleşme | saat süresi (s) | medyan (mesafe) | medyan (satır) | p95 (mesafe) | maks (mesafe) |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261126-093456-917.bin | konum izi | 0 | 157 | 3089 | orantılı | 214.65 | 1.34 | 2.15 | 4.07 | 4.98 |
| cihaz-ble-20261126-091839-625.bin | konum izi | 0 | 106 | 3054 | orantılı | 179.75 | 2.13 | 2.90 | 8.74 | 9.85 |
| cihaz-ble-20261125-152348-536.bin | konum izi | 0 | 451 | 8657 | orantılı | 601.11 | 6.68 | 4.59 | 19.81 | 22.09 |
| cihaz-ble-20261125-151629-457.bin | konum izi | 0 | 174 | 2162 | orantılı | 126.13 | 0.39 | 2.64 | 1.34 | 1.97 |
| cihaz-ble-20261125-151146-181.bin | konum izi | 0 | 189 | 2236 | orantılı | 134.21 | 2.30 | 1.84 | 7.69 | 8.45 |
| cihaz-ble-20261125-150645-338.bin | konum izi | 0 | 298 | 4255 | orantılı | 262.72 | 6.76 | 2.77 | 10.80 | 11.51 |
| cihaz-ble-20261124-134533-619.bin | konum izi | 0 | 166 | 3019 | orantılı | 183.46 | 4.45 | 3.27 | 6.89 | 7.53 |
| cihaz-ble-20261124-134339-165.bin | tarama sırası | 0 | 1331 | 1331 | birebir | 71.70 | 0.22 | 0.22 | 0.42 | 0.53 |
| cihaz-ble-20261124-133850-718.bin | tarama sırası | 0 | 3647 | 3647 | birebir | 195.42 | 0.22 | 0.22 | 0.43 | 0.56 |
| cihaz-ble-20261124-102005-012.bin | konum izi | 0 | 106 | 6263 | orantılı | 396.52 | 15.73 | 11.36 | 31.05 | 36.19 |
| cihaz-ble-20261123-115734-113.bin | konum izi | 0 | 82 | 2450 | orantılı | 168.42 | 2.45 | 1.19 | 8.79 | 10.09 |
| cihaz-ble-20261123-115035-318.bin | konum izi | 0 | 64 | 6177 | orantılı | 384.09 | 2.77 | 4.06 | 9.22 | 12.22 |
| cihaz-ble-20261123-114841-630.bin | konum izi | 0 | 21 | 1582 | orantılı | 99.69 | 1.40 | 1.35 | 2.91 | 3.28 |
| cihaz-ble-20261123-104605-737.bin | konum izi | 0 | 91 | 7987 | orantılı | 447.06 | 6.45 | 4.67 | 21.25 | 23.09 |
| cihaz-ble-20261123-093220-702.bin | tarama sırası | 0 | 3194 | 3194 | birebir | 173.43 | 0.22 | 0.22 | 0.95 | 1.18 |
| cihaz-ble-20261123-093013-868.bin | tarama sırası | 0 | 1432 | 1432 | birebir | 76.83 | 0.14 | 0.14 | 0.40 | 0.57 |
| cihaz-ble-20261123-092702-686.bin | konum izi | 0 | 143 | 2802 | orantılı | 175.68 | 1.08 | 3.91 | 3.37 | 4.61 |
| cihaz-ble-20261123-092027-539.bin | konum izi | 0 | 45 | 2780 | orantılı | 158.97 | 2.59 | 1.88 | 13.32 | 14.14 |
| cihaz-ble-20261123-090136-747.bin | tarama sırası | 0 | 674 | 674 | birebir | 37.16 | 0.06 | 0.06 | 0.17 | 0.25 |
| cihaz-ble-20261123-090021-248.bin | tarama sırası | 0 | 1264 | 1264 | birebir | 68.06 | 0.07 | 0.07 | 0.17 | 0.29 |
| cihaz-ble-20261123-085938-608.bin | tarama sırası | 0 | 514 | 514 | birebir | 27.77 | 0.09 | 0.09 | 0.32 | 0.49 |
| cihaz-ble-20261123-085851-605.bin | tarama sırası | 0 | 643 | 643 | birebir | 35.21 | 0.06 | 0.06 | 0.15 | 0.21 |
| cihaz-ble-20261123-085745-945.bin | tarama sırası | 0 | 1050 | 1050 | birebir | 57.11 | 0.41 | 0.41 | 0.66 | 0.80 |
| cihaz-ble-20261123-081253-475.bin | konum izi | 0 | 77 | 2810 | orantılı | 163.95 | 1.98 | 2.97 | 4.73 | 5.62 |
| cihaz-ble-20261122-174346-846.bin | konum izi | 0 | 77 | 3609 | orantılı | 215.93 | 11.76 | 6.44 | 20.71 | 21.25 |
| cihaz-ble-20261122-165700-467.bin | konum izi | 0 | 42 | 327 | orantılı | 34.57 | 0.86 | 0.49 | 1.66 | 1.71 |
| cihaz-ble-20261122-150457-852.bin | tarama sırası | 0 | 6573 | 6573 | birebir | 379.29 | 9.41 | 9.41 | 14.26 | 15.12 |
| cihaz-ble-20261122-143606-715.bin | konum izi | 0 | 63 | 2995 | orantılı | 189.49 | 9.87 | 4.46 | 14.12 | 14.83 |
| cihaz-ble-20261122-132607-030.bin | konum izi | 0 | 44 | 1646 | orantılı | 119.64 | 1.90 | 2.40 | 7.70 | 11.36 |
| cihaz-ble-20261122-122522-837.bin | konum izi | 0 | 54 | 3748 | orantılı | 227.03 | 1.88 | 3.18 | 10.47 | 12.41 |
| cihaz-ble-20261121-140359-439.bin | tarama sırası | 0 | 8696 | 8696 | birebir | 462.17 | 0.36 | 0.36 | 0.80 | 1.02 |
| cihaz-ble-20261121-133655-811.bin | tarama sırası | 0 | 2681 | 2681 | birebir | 148.40 | 0.19 | 0.19 | 0.49 | 0.64 |

## 3) Sapma — SONRA (konum izi yoksa satır sırası)

| kayıt | iz | model | alım | medyan | p95 | maks | Δ medyan (s) |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261126-093456-917.bin | konum izi | satır | 3089 | 2.15 | 4.10 | 4.89 | 0.81 |
| cihaz-ble-20261126-091839-625.bin | konum izi | satır | 3054 | 2.90 | 8.22 | 8.57 | 0.77 |
| cihaz-ble-20261125-152348-536.bin | konum izi | satır | 8657 | 4.59 | 7.09 | 7.51 | -2.09 |
| cihaz-ble-20261125-151629-457.bin | konum izi | satır | 2162 | 2.64 | 4.78 | 4.93 | 2.25 |
| cihaz-ble-20261125-151146-181.bin | konum izi | satır | 2236 | 1.84 | 5.46 | 5.79 | -0.46 |
| cihaz-ble-20261125-150645-338.bin | konum izi | satır | 4255 | 2.77 | 4.34 | 4.60 | -3.99 |
| cihaz-ble-20261124-134533-619.bin | konum izi | satır | 3019 | 3.27 | 6.25 | 6.86 | -1.18 |
| cihaz-ble-20261124-134339-165.bin | tarama sırası | satır | 1331 | 0.22 | 0.42 | 0.53 | 0.00 |
| cihaz-ble-20261124-133850-718.bin | tarama sırası | satır | 3647 | 0.22 | 0.43 | 0.56 | 0.00 |
| cihaz-ble-20261124-102005-012.bin | konum izi | satır | 6263 | 11.36 | 25.13 | 26.10 | -4.37 |
| cihaz-ble-20261123-115734-113.bin | konum izi | satır | 2450 | 1.19 | 2.77 | 3.30 | -1.26 |
| cihaz-ble-20261123-115035-318.bin | konum izi | satır | 6177 | 4.06 | 9.36 | 10.23 | 1.29 |
| cihaz-ble-20261123-114841-630.bin | konum izi | satır | 1582 | 1.35 | 2.21 | 2.54 | -0.05 |
| cihaz-ble-20261123-104605-737.bin | konum izi | satır | 7987 | 4.67 | 12.39 | 12.73 | -1.78 |
| cihaz-ble-20261123-093220-702.bin | tarama sırası | satır | 3194 | 0.22 | 0.95 | 1.18 | 0.00 |
| cihaz-ble-20261123-093013-868.bin | tarama sırası | satır | 1432 | 0.14 | 0.40 | 0.57 | 0.00 |
| cihaz-ble-20261123-092702-686.bin | konum izi | satır | 2802 | 3.91 | 5.52 | 5.77 | 2.83 |
| cihaz-ble-20261123-092027-539.bin | konum izi | satır | 2780 | 1.88 | 5.61 | 5.97 | -0.71 |
| cihaz-ble-20261123-090136-747.bin | tarama sırası | satır | 674 | 0.06 | 0.17 | 0.25 | 0.00 |
| cihaz-ble-20261123-090021-248.bin | tarama sırası | satır | 1264 | 0.07 | 0.17 | 0.29 | 0.00 |
| cihaz-ble-20261123-085938-608.bin | tarama sırası | satır | 514 | 0.09 | 0.32 | 0.49 | 0.00 |
| cihaz-ble-20261123-085851-605.bin | tarama sırası | satır | 643 | 0.06 | 0.15 | 0.21 | 0.00 |
| cihaz-ble-20261123-085745-945.bin | tarama sırası | satır | 1050 | 0.41 | 0.66 | 0.80 | 0.00 |
| cihaz-ble-20261123-081253-475.bin | konum izi | satır | 2810 | 2.97 | 4.96 | 5.25 | 0.99 |
| cihaz-ble-20261122-174346-846.bin | konum izi | satır | 3609 | 6.44 | 13.66 | 14.28 | -5.32 |
| cihaz-ble-20261122-165700-467.bin | konum izi | satır | 327 | 0.49 | 1.80 | 1.96 | -0.37 |
| cihaz-ble-20261122-150457-852.bin | tarama sırası | satır | 6573 | 9.41 | 14.26 | 15.12 | 0.00 |
| cihaz-ble-20261122-143606-715.bin | konum izi | satır | 2995 | 4.46 | 8.99 | 9.86 | -5.41 |
| cihaz-ble-20261122-132607-030.bin | konum izi | satır | 1646 | 2.40 | 4.23 | 4.99 | 0.50 |
| cihaz-ble-20261122-122522-837.bin | konum izi | satır | 3748 | 3.18 | 9.06 | 9.56 | 1.30 |
| cihaz-ble-20261121-140359-439.bin | tarama sırası | satır | 8696 | 0.36 | 0.80 | 1.02 | 0.00 |
| cihaz-ble-20261121-133655-811.bin | tarama sırası | satır | 2681 | 0.19 | 0.49 | 0.64 | 0.00 |

## Toplam

- **ÖNCE** (mesafe oranı): ölçülen **32/32** · medyan |sapma| **1.88 s** · en kötü p95 **31.05 s** · en kötü maks **36.19 s**
- **SONRA** (satır modeli 32 kayıtta): ölçülen **32/32** · medyan **2.15 s** · en kötü p95 **25.13 s** · en kötü maks **26.1 s**
- **Konum izi olan 20 kayıt**: mesafe medyan **2.45 s** · satır medyan **2.97 s** · en kötü p95 mesafe **31.05** / satır **25.13** · en kötü maks mesafe **36.19** / satır **26.1**
- **Tarama sırası 12 kayıt**: mesafe medyan **0.22 s** · satır medyan **0.22 s** · en kötü p95 mesafe **14.26** / satır **14.26** · en kötü maks mesafe **15.12** / satır **15.12**
- **Başlangıç ofseti** (ilk alım − startedAt): medyan **0.64 s**
- **mtime − son alım**: medyan **0 s**
- **Künye bitişi son alımdan >60 s sonra**: **5/32** (künye bitişi saat için kullanılmaz)

## Sınırlar (hüküm değil)

- `arrived_ms` BİLGİSAYARIN ALIM anıdır; cihazın örnekleme anı ve BLE yığınının gecikmesi/batch'lemesi veride YOK.
  Bu yüzden MUTLAK çekim anı doğrulanamaz; ölçülen şey GÖRELİ zaman ekseni ile saat ekseninin uyuşmasıdır.
- **İZ ÜÇ TÜRLÜ**: (a) ölçülen x/y (`points`), (b) göreli yürüyüş izi (`magneticTrack.ok` — adım × varsayım,
  panel "manyetik konum (2B)"), (c) tarama sırası ızgarası (hücre konum değil, sıra numarası).
  Saat yalnız (a)'da mesafe oranıyla akar; (b) ve (c)'de satır sırası.
- Tarama sırası ızgarası satırda TEKDÜZEdir: (c)'de iki eksen birebir aynı sonucu verir.
- Hiç iz yoksa saat ilerlemez ve o kayıt "ölçülemedi" satırıdır — "sapma 0" DEĞİLDİR.
- **Satır sırası zaman damgası DEĞİLDİR**: sabit kadans varsayar; alım aralıkları düzensizse artık oradan gelir.
  Nokta sayısı alım sayısına eşit değilse satır modeli de indeks ölçeklemesidir (yine de mesafe oranından bağımsızdır).
- Seri taşımada parça = okuma tamponu (birden çok satır) olabilir; o kayıtlarda eşleşme "orantılı"dır ve çözünürlük daha kabadır.
- Sapma sayısı eşik/hassasiyet DEĞİLDİR; rapor hangi eksenin hangi kayıtta ne verdiğini yazar.
