# PIN'li Bluetooth eşleşmesi — ELIC V2 (0.4.771)

Saha bildirimi (2026-12-03): *"bir cihazda Bluetooth'ta PIN'li giriş var, o yüzden
bağlanamıyoruz ya da cihaz görünmüyor — bu cihazın adı ELIC V2, PIN 1234."*

## Ölçülen iki ayrı durum

| Durum | Neden | Ölçüm |
| --- | --- | --- |
| **Cihaz listede yok** | BLE taraması yalnız BLE reklamı yapan çevre birimlerini listeler (`bt_link::scan` → btleplug `Central::peripherals`) | Bluetooth **Classic/SPP** cihaz reklam yayınlamaz → eşleşmeden BLE listesinde görünmez; eşleştikten sonra `Standart Seri Bağlantı Noktası (COMx)` olarak `serial_link::list_ports`ta görünür |
| **Bağlanmıyor** | PIN'li cihaza bağlantı eşleşme yokken Windows'ta reddedilir | WinRT `E_ACCESSDENIED` **0x80070005**; yanlış PIN **0x8007052E**; btleplug 0.11'de PIN/pairing API'si **yok** (yalnız tarama · bağlanma · servis · abonelik) |

Sonuç: PIN penceresi **Windows'undur**. Uygulama PIN giremez; bu yüzden PIN'i
soran bir alan da eklenmedi (girilemeyen alan yalan olurdu). Uygulamanın işi
operatöre **ad + PIN ile tek seferlik eşleştirmeyi** ve **eşleştikten sonra hangi
yolu** kullanacağını ölçülmüş metinle söylemek.

## Operatörün yapacağı (uygulama bu metni panelde yazar)

1. **Eşleştir:** Windows → Ayarlar → Bluetooth ve cihazlar → Cihaz ekle →
   **ELIC V2** → **PIN 1234** (bir kez; sonraki oturumlarda istenmez).
2. **Bağla:**
   - Cihaz **BLE** ise → *Cihaz Ara* (10 sn pencere) → listeden seç → *Bağlan*.
   - Cihaz **Classic/SPP** ise → Taşıma: *Seri port (COM / SPP)* → *⟳ Portları
     Yenile* → **ELIC V2**'nin COM portu → *Bağlan*. (Port yoksa → *Tüm Portları
     Dene*.)
3. Windows cihazı hiç görmüyorsa: cihazı kapatıp açın (reklam penceresi), menzile
   yaklaşın; başka bir telefon/bilgisayara bağlıysa önce oradan ayırın.

## Kod kararı

- **Tek kaynak** `ui/device/pairGuide.js`: `DEFAULT_PAIR_DEVICE` (operatörün
  bildirdiği ELIC V2 · 1234), `pairingFailureHint` (ölçülen hata imleri:
  0x80070005 · 0x80070490 · 0x8007052e · access is denied · authentication ·
  not authorized · insufficient authentication/encryption · pairing · eşleştir ·
  kimlik doğrulama · yetkilendirme), `pairGuideLines` (tooltip/günlük: eşleştir ·
  bağla · not), `pairGuideText` (panelin TEK satırı), `emptyScanText` (boş tarama).
- İm karşılaştırması **tek normalizasyondan** geçer (`fold`: küçük harf +
  NFKD + birleşik işaret atma): `"EŞLEŞTİRME"` (İ → `i` + U+0307) ve
  `"ACCESS IS DENIED"` (tr `toLocaleLowerCase` → `access ıs denıed`) aynı kapıdan
  okunur — sahada iki ayrı `.toLowerCase` tuzağı kapanmış oldu.
- Panel bağlantısı `ui/ui/deviceLink.js`: tarama boş → `emptyScanText`
  (`handleScan`), bağlanma hatası → `pairingFailureHint` (`handleConnect` catch),
  port yok / SPP yok → `pairGuideText({ transport: "serial" })` (`refreshPorts`).
- **Üretim protokolü değişmedi**: Rust tarafına PIN/pairing kodu eklenmedi
  (btleplug'ta API yok, WinRT eşleştirmesini uygulama açamaz); `bt_link`/`serial_link`
  davranışı aynı kaldı — yalnız panel metni yol gösterir.

## Ölçüm / doğrulama

- `ui/device/pairGuide.test.js` **13 test**: varsayılan cihaz · boş ad/PIN → varsayılan ·
  4 PIN yazma yasağı · Windows yolu + PIN · seri taşımada port yolu · macOS/Linux
  yolu · Classic notu · 3 satırlık adımlar · 7 ölçülü hata imi · Türkçe büyük harf
  ve `İ` imi · eşleşme olmayan metinde ipucu **yok** (uydurma teşhis yok) · boş
  tarama cümlesi · seri taşımada tarama cümlesi.
- `ui/device/linkWiring.test.js` **37 test** (kaynak düzeyi sözleşme) geçti.
- `npm run test:js`, `npm run build`, `git diff --check` temiz.
