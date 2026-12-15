# Koridor düşüşü — 67 → 65 (yığılma birleştirmesi sonrası)

Koşum: `VOTEX_CORRIDOR_DROP_AUDIT=1 npx vitest run scripts/corridorDropProbe.test.js` · 581 kayıt · aynı hücreler, aynı `assembleWalls`:
"önce" = ham koşular, "sonra" = üretim panelleri (yığılma birleşmiş).

Toplam: **67 → 65**. Bu net fark 7 kayıp ve 5 kazançtan gelir; 5 kayıtta yığılmış paneller yeni bir paralel çift oluşturdu.

| kayıt | koridor | kaybolan çift (eksen, hatlar) | aralık / örtüşme (hücre) | sonra hatlar (kalınlık) | şerit medyanı → kayıt ortalaması | karar |
|---|---|---:|---|---:|---|
| `cihaz-ble-20261212-045810-249` | 1 → 0 | z, 28 & 15 | 13 / 3 | 28 (1) & 14 (2) | -55 > -61 (önce -85) | gerçek çift — örnekleme kaydı |
| `cihaz-ble-20261210-083529-493` | 1 → 0 | z, 19 & 22 | 3 / 5 | 18 (2) & 22 (2) | 219 > 206 (önce 192) | gerçek çift — örnekleme kaydı |
| `cihaz-ble-20261210-074013-736` | 2 → 1 | z, 28 & 11 | 17 / 3 | 27 (2) & 11 (1) | 513 > 498 (önce 446) | gerçek çift — örnekleme kaydı |
| `cihaz-ble-20261201-132624-124` | 1 → 0 | z, 26 & 28 | 2 / 23 | 24 (4) & 28 (2), yüzler 27 \| 28 bitişik | 4449 > 1278 (önce 601) | kopya okuma — aynı kalın şerit |
| `cihaz-ble-20261122-174346-846` | 1 → 0 | z, 2 & 5 | 3 / 4 | 1 (2) & 5 (1) | 3247 > 1679 (önce -5671) | gerçek çift — örnekleme kaydı |
| `cihaz-ble-20261121-133655-811` | 1 → 0 | z, 15 & 29 | 14 / 3 | 15 (1) & 28 (2) | 109 > 106 (önce 101) | gerçek çift — eşik 3 nT ile döndü |
| `cihaz-ble-20261104-145710-720` | 1 → 0 | z, 3 & 6 | 3 / 4 | 2 (3) & 6 (1) | 1958 > 619 (önce 486) | gerçek çift — örnekleme kaydı |

## Ne oldu

Koridor kapısı üç ölçü ister: iki panel aynı eksende, hat aralığı ≥ 2 hücre, örtüşme ≥ 3 hücre ve ARADAKİ hattın medyan manyetiği kayıt ortalamasının altında.

- **7 çiftin 7'sinde de iki panel birbirinin kopyası değildi.** Paneller 2–17 hücre aralıkla, ayrı hatlarda duruyordu; hiçbiri aynı hücreleri taşımıyordu.
- **6 çift sonra da iki ayrı panel olarak duruyor** (aralık 3–16 hücre, örtüşme 3–28). Yani birleştirme çifti tek panele katlamadı; koridoru kapı reddetti.
- Ret nedeni tek: panel, dış tarafındaki 1 hücre komşu hattı da yutunca `at` alanı panelin EN KÜÇÜK hattı olarak yazılıyor. Koridor kapısı ortadaki hattı `(at_a + at_b) / 2` ile seçtiği için örneklediği satır 1 hücre kaydı ve medyan ortalamanın üstüne çıktı. Üç kayıtta fark 3–15 nT, yani eşik kıl payı döndü.
- **Tek istisna `20261201-132624-124`:** 26 ve 28 hatları 1 hücre aralıklıydı ve aradaki 27 hattı kalın yüksek bandın içinde kalıyordu; birleşme sonrası bant 24–27 ile 28–29 bitişik. Bu koridor iki duvar değil, aynı kalın şeridin çizgi çizgi okunmasıydı — kopya.
- 5 kayıtta tersi oldu: kalınlaşan paneller yeni bir paralel çift oluşturdu ve 0 → 1 (bir kayıtta 1 → 2) koridor doğdu.

## Sonuç

Kaybolan 7 koridorun 6'sı **gerçek iki ayrı paralel panel** idi; düşüş duvar kanıtının azalması değil, koridor kapısının panel konumunu (`at` = en küçük hat) okumasından gelen 1 hücrelik örnekleme kayması. 1'i **kopya okuma** (1 hücre aralıklı aynı kalın bant) idi ve orada düşüş doğru yöndedir.

Bu yüzden "koridor düştü, demek ki çiftler kopyaydı" denemez. Kapı, kalın panelde aralığa BAKAN yüzü okumalı (iç yüz), panelin en küçük hattını değil; aksi halde kalınlaşan her panel koridor iddiasını yanlışlıkla düşürür.

Tekrar: `VOTEX_CORRIDOR_DROP_AUDIT=1 npx vitest run scripts/corridorDropProbe.test.js` · ayrıntı JSON: `%TEMP%/corridor-drop.json`.
