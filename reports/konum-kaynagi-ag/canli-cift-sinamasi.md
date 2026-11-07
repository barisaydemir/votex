# Canlı akış yolunda `measured` hükmü — dört ayırt edici

Tarih: 2026-11-07T14:15:47.866Z
Klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings` · kayıt: 34
Kayıtlı eşleme: `ble:PROTON` · birim: verilmedi (canlı yolun varsayılanı)

## Canlı yol (kopya yok, üretim fonksiyonları)

`btStream.createBtJsonAssembler` → `collectLegacyRows` → `fieldRoles.applyFieldRoles` → `btStream.legacyPositionEvidence` (sütun çözümü + `deviceUnits` birim dönüşümü + `positionSource.positionPairEvidence`) · karar `measuredPairProbe.decideMappingCandidate`.

Eşikler (aynı kaynaktan): tekrar ≥2 oturum · düz koşu ≥0.5 · adım CV ≤1.5 (kaba kapı).

## Ölçüm

| kayıt | satır | sütun | eşlemesiz canlı yol | eşleme | canlı `measured` | çift | eş | sıra | adım CV | düz koşu |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261021-145804-380.bin | 3280 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 1,103 | 0 |
| cihaz-ble-20261021-150159-582.bin | 1130 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 2,282 | 0,01 |
| cihaz-ble-20261024-152710-967.bin | 225 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | measured | rotating | 0,74 | 0,04 |
| cihaz-ble-20261024-152740-682.bin | 273 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 1,21 | 0,02 |
| cihaz-ble-20261024-152847-251.bin | 1990 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 0,92 | 0 |
| cihaz-ble-20261025-111538-986.bin | 1020 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 0,99 | 0 |
| cihaz-ble-20261025-113624-846.bin | 5289 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 0,957 | 0 |
| cihaz-ble-20261025-123347-990.bin | 1398 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 1,015 | 0 |
| cihaz-ble-20261027-103132-021.bin | 1700 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 0,858 | 0 |
| cihaz-ble-20261027-105444-442.bin | 2922 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 1,216 | 0 |
| cihaz-ble-20261029-082305-975.bin | 2217 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 0,806 | 0 |
| cihaz-ble-20261029-103318-171.bin | 3255 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 0,502 | 0 |
| cihaz-ble-20261029-104841-255.bin | 6399 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 4,546 | 0 |
| cihaz-ble-20261029-105553-541.bin | 1797 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 5,834 | 0 |
| cihaz-ble-20261029-110030-677.bin | 355 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,784 | 0,02 |
| cihaz-ble-20261029-162111-136.bin | 2595 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 2,041 | 0 |
| cihaz-ble-20261030-082516-393.bin | 9994 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 1,727 | 0 |
| cihaz-ble-20261031-125042-285.bin | 73 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,544 | 0,03 |
| cihaz-ble-20261102-142808-809.bin | 0 | 0 | kanıt yok (sütun çözülmedi) | yok | kanıt yok | — | kanıt yok | kanıt yok | — | — |
| cihaz-ble-20261104-121454-428.bin | 8782 | 335 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 1,808 | 0 |
| cihaz-ble-20261104-132631-315.bin | 4676 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 0,899 | 0 |
| cihaz-ble-20261104-143206-999.bin | 13128 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 2,752 | 0 |
| cihaz-ble-20261104-145338-560.bin | 260 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,506 | 0,01 |
| cihaz-ble-20261104-145710-720.bin | 6274 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | no-walk | #1/#2 | no-walk | no-walk | 1,768 | 0 |
| cihaz-ble-20261104-161306-264.bin | 2808 | 181 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 3,995 | 0 |
| cihaz-ble-20261105-093154-591.bin | 24738 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 2,036 | 0 |
| cihaz-ble-20261105-143212-892.bin | 6237 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 2,419 | 0 |
| cihaz-ble-20261105-151510-481.bin | 54480 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 1,256 | 0 |
| cihaz-ble-20261106-101406-553.bin | 1298 | 131 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | no-walk | rotating | 4,963 | 0 |
| cihaz-ble-20261106-142516-568.bin | 39 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,491 | 0,05 |
| cihaz-ble-20261106-142518-840.bin | 43 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,44 | 0,05 |
| cihaz-ble-20261106-142521-049.bin | 6 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | unverified | #1/#2 | unverified | unverified | 0,314 | 0,2 |
| cihaz-ble-20261106-142521-441.bin | 68 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,588 | 0,04 |
| cihaz-ble-20261106-142525-104.bin | 4491 | 12 | kanıt yok (sütun çözülmedi) | uygulandı | rotating | #1/#2 | rotating | rotating | 0,547 | 0 |

## Karar (tek yer: `decideMappingCandidate` — canlı yol değerleriyle)

- Canlı yolda `measured` çıkan kayıt YOK — dört ayırt ediciye girecek aday yok, hüküm verilmedi (bu bir başarı değil, ölçümdür).

## Özet

- canlı yol kararı: rotating 22 · no-walk 10 · kanıt yok 1 · unverified 1
- eşlemesiz canlı yol: 34/34 kayıtta sütun çözülmedi (hüküm yok)
- canlı yolda `measured`: 0 kayıt · eşleme adayı: 0

**Sonuç: canlı akış yolunda EŞLEME ÖNERİSİ ÇIKMADI.** Canlı yol da `measured` hükmünü tek başına kanıt saymıyor: dört ayırt edici geçmedikçe öneri üretilmiyor.

## Sınırlar

- Ölçüm KAYITTAN beslenir: bu makinede bağlı cihaz yok, yani gerçek canlı BLE akışı ölçülmedi — ölçülen şey canlı yolun kendi kodu ve aynı fonksiyonlar.
- Eşikler `measuredPairProbe`ta SEÇİLMİŞ eşiklerdir (kontrollere göre), bu iş için yeniden kalibre edilmedi; ikinci bir eşik kümesi yazılmadı.
- Sütun çözülmeyen (eşlemesiz) kayıtta canlı yol kapıya HİÇ varmıyor: "kanıt yok" ≠ "konum değil"; bu yüzden o kayıtlar karara girmiyor, tabloda ayrı görünüyor.
