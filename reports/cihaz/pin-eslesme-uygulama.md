# Uygulama içi PIN'li eşleştirme — ELIC V2 (0.4.772)

Saha isteği (2026-12-03): *"ELIC V2'yi uygulamanın KENDİSİ PIN 1234 ile eşleştirip
bağlanabilsin; operatörün Windows Ayarlar → Cihaz ekle adımına mecbur kalmasın ve
cihaz uygulamada listelenebilsin."*

İlk duvar: şimdiye kadar uygulama yalnız BLE reklam taraması (`btleplug`) ve
seri port listesi kullanıyordu; **WinRT `DeviceInformation` / `DeviceInformationCustomPairing`
yolu hiç denenmemişti**. Bu tur o yol gerçekten kuruldu ve **ölçüldü**.

## Ölçülen yol (bu makine, 2026-12-03)

| Ölçüm | Sonuç |
| --- | --- |
| `BluetoothDevice.GetDeviceSelector()` + `DeviceInformation.FindAllAsync` | **4 Classic cihaz**: `MD-29BT` · **`ELIC V2`** · `BOLDBOX` · `PS07` — hepsi `AssociationEndpoint` |
| AEP `IsPaired` özelliği (`FindAllAsync` sonucu) | **BAYAT/YANLIŞ**: hepsi `false`; ayrıca `GetDeviceSelectorFromPairingState($true)` de aynı eşleşmemiş 4 cihazı döndürdü |
| `Pairing.CanPair` (AEP cihazlarda) | **false** (4/4) → **kapı olarak kullanılamaz** |
| `DeviceInformation.CreateFromIdAsync(id).Pairing.IsPaired` | **gerçek durum** (ölçüldü: `true`) — tek güvenilir kapı |
| `Pairing.Custom` + `PairAsync(ProvidePin)` + olayda `AcceptWithPin("1234")` | **çalıştı**: ELIC V2 `IsPaired=true` |
| PnP sonucu | `Bluetooth · ELIC V2 · BTHENUM\DEV_201605067386\…` göründü |
| SPP portları | **COM3 / COM4** doğdu (`Bluetooth bağlantısı üzerinden Standart Seri`); **ELIC V2 = COM4** (MAC `201605067386`), COM3 başka yerel SPP |

Yani PIN penceresi Windows'un olsa da **eşleştirme programatik olarak mümkün**;
Ayarlar → Cihaz ekle adımı ZORUNLU DEĞİL.

## Kod kararı

- **WinRT yolu uygulamada**: `src-tauri/src/bt_pair.rs`.
  - Betik **ikiliye gömülü** (`include_str!("../../scripts/ble_pair_core.ps1")`), geçici
    dosyaya yazılıp `powershell.exe -NoProfile -ExecutionPolicy Bypass -File` ile koşar;
    projedeki WinRT yolu (`scripts/ble_inventory.ps1`) ile aynı desen — **yeni cargo
    bağımlılığı yok**.
  - `list()` → `-Mode list`: Classic + LE seçicileri, kimlikte tekilleştirme, her cihaz
    için **`CreateFromIdAsync` ile ölçülen `paired`**; sıra deterministik.
  - `pair(id, pin)` → `-Mode pair`: `Pairing.Custom.PairAsync(ProvidePin)`,
    `PairingRequested` olayında `AcceptWithPin(PIN)`, sonuç `DevicePairingResult.Status`
    ve **sonrası yeniden okunan `IsPaired`** (iddia değil ölçüm).
  - Komutlar: `bt_pair_list`, `bt_pair_device` (`spawn_blocking` — PowerShell runtime'ı
    tutmaz), `lib.rs`te kayıtlı.
- **Saf + testli karar**: `normalise_pin` (boş → bildirilmiş `1234`; 4–16 hane rakam,
  bozuk girdi hata), `reply_json` (`SONUC_JSON=` satırı; yoksa hata — "eşleşti" iddiası
  doğmaz), `status_detail` (`DevicePairingResultStatus` adları → Türkçe yol; bilinmeyen
  ad **uydurulmaz**, olduğu gibi yazılır), `outcome_from` (hata varsa sahte sebep yok).
- **Panel**: `index.html` → `#bt-pair-fold` (yalnız masaüstü uygulamasında görünür —
  tarayıcıda WinRT yolu yok, **sahte düğme yok**): `📋 Cihazları Listele` ·
  `#bt-pair-device-list` · `#bt-pair-pin` (varsayılan **1234**, değiştirilebilir) ·
  `🔗 Eşleştir` · `#bt-pair-status`. `ui/device/pairPanel.js` (saf + testli) seçenek,
  liste ve sonuç satırlarını yazar; `ui/ui/deviceLink.js` akışı bağlar
  (`handlePairList`, `handlePair`; eşleşme sonrası `refreshPorts()` — SPP COM portu
  doğar, operatör `Bağlan` ile oturumu açar).
- **Manuel rehber YEDEK kaldı**: WinRT yolu alınamazsa (Windows değil/API kapalı)
  panel `pairGuideText` ile ad + PIN adımlarını yazmaya devam eder (0.4.771'deki yol
  silinmedi).

## Ölçüm / doğrulama

- Rust `bt_pair` testleri **10/10** (opt-in saha ölçümü dâhil):
  `VOTEX_BT_PAIR_AUDIT=1 cargo test --lib bt_pair -- --nocapture` →
  `cihazlar: ["MD-29BT", "ELIC V2", "BOLDBOX", "PS07"] · 663 ms` — yani **Rust →
  gömülü betik → PowerShell → WinRT → JSON** yolu baştan sona çalıştı.
- Gerçek eşleştirme: `scripts/ble_pair_probe.ps1 -Pair -Name "ELIC V2" -Pin 1234` →
  `PAIR_ESLESMIS=True`, `PAIR_DURUM=AlreadyPaired` (ilk denemede eşleşti), PnP
  `BTHENUM\DEV_201605067386`, SPP **COM4**.
- `ui/device/pairPanel.test.js` **10/10**; `pairGuide.test.js` 13/13;
  `linkWiring.test.js` 37/37.
- Tam JS paketi: **5 709 test geçti · 64 atlandı (0 hata)**, `462` dosya;
  `npm run build` temiz; `cargo check` temiz; `git diff --check` temiz.
- `cargo clippy -p votex --all-targets`: **`bt_pair.rs` uyarısı 0**; tek hata
  önceden var olan `src-tauri/src/structures/mod.rs:1968` (`min/max` sabit sonuç) —
  bu değişiklikle gelmedi. `votex-prob` paketindeki clippy hataları da önceden var.

## Sınır (dürüst)

- **Panel akışı ekranda tıklanmadı**: düğmeler DOM'da bağlandı ve JS sözleşme
  testleri geçti, ama gerçek uygulama penceresinde butona basıp ELIC V2'yi
  eşleştirme adımı **görsel olarak denenmedi** (GUI otomasyonu yapılmadı).
- **Gerçek cihaz yeniden eşleştirilmedi**: ELIC V2 bu turda bir kez (probe ile)
  eşleşti; uygulama içi düğmeden ikinci bir eşleştirme (zaten eşleşmiş olduğu için
  `AlreadyPaired` döner) koşulmadı. Test için cihazı kaldırıp yeniden eşleştirmek
  gerekir.
- **AEP `IsPaired` özelliği bu makinede güvenilmez** (bayat) — bu yüzden gerçek
  durum yalnız `CreateFromIdAsync`ten okunur. Başka makinelerde bu davranış
  doğrulanmadı.
- `PairingRequested` olayı bu makinede yalnız `ProvidePin` türüyle gelmedi
  (`events` boş, çünkü cihaz ilk denemede eşleşti); olay türü eşlemesi
  (`AcceptWithPin` / `Accept`) kodda var, gerçek `ProvidePin` olayıyla ayrıca
  ölçülmedi.
