# Votex 0.4.815 — kurulum devir raporu (tek rapor)

Tarih: 2026-12-06 · Son kanıt koşumu: 2026-12-06T12:10:07Z (`reports/kurulum/kurulum-kanit.json`)
Kanal: `D:\votex_Artemis` (manifest 0.4.815) · Uygulama kodu: 0.4.812 ile aynı
Sonda: `npm run test:installer-proof` → `scripts/installerDeliveryProof.mjs` (bu turda fark kapısı sıkılaştırıldı: gevşek “≤64 KB” eşiği kaldırıldı, damga imzası birebir aranıyor)

## 1) Kopyalanacak dosya

| | |
|---|---|
| **Yol** | `D:\votex_Artemis\KURULUM_PAKETLERI\Votex_0.4.815_Kurulum.exe` |
| **Boyut** | 307.420.046 bayt (293,2 MB) |
| **SHA256** | `d52632bc7e01e72e3b00072dc6124b7c97707e9463109237b910efb4a9b2d43b` |
| **İçerik** | Votex + **DTA yükü** (gömülü Python runtime dahil) |
| **Üretici** | Inno (DFT_Suite) · yönetici kurulumu, `{autopf}\DFT_Suite` |

Aynı dosyanın birebir kopyası: `modules\dft_packager\dist\DFT_Suite_Setup_0.4.815.exe` (aynı boyut/hash;
`dist\setup_meta.json` da bu SHA256’yı yazar).

**Yalnız Votex (DTA yok):** `D:\votex_Artemis\target\release\bundle\nsis\Votex_0.4.815_x64-setup.exe`
· 304.732.366 bayt · SHA256 `541a06b7ef3cf75ade0a2acd33e672b0b1438500065eb281bc3821d90b8fb4ea`.
Bu dosya **bu turda yeniden üretildi** (`npm run build:installer`) — fark ölçümünün yeniden üretim kanıtı için.

## 2) Üç kopya: boyut + SHA256 (bu turda yeniden hesaplandı)

| dosya | boyut | SHA256 | hüküm |
|---|---|---|---|
| `KURULUM_PAKETLERI\Votex_0.4.815_Kurulum.exe` | 307.420.046 | `d52632bc…b2d43b` | tam |
| `modules\dft_packager\dist\DFT_Suite_Setup_0.4.815.exe` | 307.420.046 | `d52632bc…b2d43b` | **birebir aynı** |
| `target\release\bundle\nsis\Votex_0.4.815_x64-setup.exe` | 304.732.366 | `541a06b7…8fb4ea` | tam (NSIS, farklı biçim) |
| kanal ikilisi `Votex.exe` (Inno’nun payload’ı) | 12.056.064 | `593dd3d4…dabcdb` | tam |
| `target\release\votex.exe` (NSIS’in payload kaynağı) | 12.056.064 | `4a7452f3…fb85920` | tam (bu turun NSIS derlemesi) |

Yarım/bozuk kopya yok; bu turda yeniden üretim yalnız NSIS paketinde, farkın iki bağımsız derlemede aynı
offsette oluştuğunu göstermek için yapıldı (`npm run build:installer`, çıkış 0).

## 3) NSIS’teki fark: ne, nerede, neden (ölçüldü)

Kurulan `Votex.exe` ile **kendi derleme çıktısı** `target\release\votex.exe` arasındaki fark:

| ölçüm | değer |
|---|---|
| fark baytı | **3** (tek aralık) |
| offset | **0x7E35A2 – 0x7E35A4** (8.271.266 – 8.271.268) |
| PE bölümü | **`.rdata`** (salt-okunur veri; kod bölümü `.text` değil) |
| kurulan baytlar | `4E 53 53` = `"NSS"` |
| referans baytlar | `55 4E 4B` = `"UNK"` |
| marker başlangıcı | `0x7E358A` = `"__TAURI_BUNDLE_TYPE_VAR_"`; fark marker+24 |
| PE checksum | iki dosyada da **0** (değişmiyor) |
| sertifika dizini | `{va:0, size:0}` → imzasız, imza alanı yok |
| dosya boyu | 12.056.064 = 12.056.064 (aynı) |

**Neden:** Tauri, paket türünü çalışma anında okumak için ikilide bir sabit tutar
(`tauri-utils 2.9.3`, `src/platform.rs`): `static mut __TAURI_BUNDLE_TYPE: &str = "__TAURI_BUNDLE_TYPE_VAR_UNK";`
ve `bundle_type()` bu sabiti `…_NSS` → `Some(BundleType::Nsis)` ile eşler. NSIS paketleyicisi derleme
sırasında bu üç baytı `UNK` → `NSS` yapar (“Patching … with bundle type information: nsis”, derleme günlüğü).
Yani fark **kod değil, paket türü damgasıdır**.

**Yeniden üretim kanıtı (iki bağımsız derleme):**

| derleme | setup SHA256 | kurulan exe | fark (kendi derlemesine) |
|---|---|---|---|
| önceki (release hattı) | `b25b81ba…78d1` (304.731.587) | `1500c180…09e66` | 3 bayt @0x7E35A2 (`UNK`→`NSS`) |
| bu tur (`build:installer`) | `541a06b7…8fb4ea` (304.732.366) | `70de289d…aed3` | 3 bayt @0x7E35A2 (`UNK`→`NSS`) |

Aynı offset, aynı üç bayt, aynı bölüm → damga deterministik.

**Derlemeler arası fark (yanlış alarm olmasın diye):** yeni NSIS payload’ı eski kanal ikilisi
(`593dd3d4…`) ile 26 baytta ayrışır; hepsi derleme üst verisidir: `0xF8` (PE TimeDateStamp), `0x7E35A2`
(damga), `0xB0B574/0xB0B590/0xB0B5AC` (yinelenen 2 baytlık zaman damgası) ve `0xB0BBD0–0xB0BBDF`
(16 baytlık derleme GUID’i). `.text`/`.pdata`/`.reloc` bölgelerinde **hiç fark yok**.

## 4) Inno: birebir eşleşme (teyit)

Kurulan `VOTEX\Votex.exe` = `593dd3d4…dabcdb` = kanal `Votex.exe` = `modules\dft_packager\staging\VOTEX\Votex.exe`
· hepsi 12.056.064 bayt · **0 farklı bayt** (sonda `exactMatch: true`).

## 5) Bu makinede kurulan/çalıştırılan kanıt (son koşum)

| kanıt | Inno | NSIS |
|---|---|---|
| sessiz kurulum (geçici klasör) | ✓ **55,2 s** · `/VERYSILENT /CURRENTUSER /DIR=…` + SMOKETEST kapıları | ✓ **27,9 s** · `/S /D=…` |
| beklenen dosyalar | ✓ `VOTEX\Votex.exe`, `VOTEX\VotexProb.exe`, `DerinTaramaAsistan\launcher.py`, `unins000.exe` | ✓ `Votex.exe`, `uninstall.exe` |
| **uygulama başlatıldı** | ✓ pencere `"Votex 0.4.815 - Magnetic Anomaly Analysis"`, yanıt veriyor | ✓ aynı başlık, yanıt veriyor |
| dosya sürüm kaynağı | 0.4.815 / 0.4.815 / Votex | 0.4.815 / 0.4.815 / Votex |
| güncelleme ekranı (`update_probe`, uygulamanın `probe_dir` yolu) | ✓ `📄 ekran satırı: Güncel (0.4.815)` | ✓ `📄 ekran satırı: Güncel (0.4.815)` |
| ikili eşleşmesi | birebir (`exactMatch`) | 3 bayt damga (bölüm 3) |
| DTA yükü | ✓ 8 temsilî dosya = **385.789 bayt** (runtime `python312-amd64\python.exe`, `actions\respan_gateway.py`, `core\prompt.txt` dahil) | — (NSIS DTA taşımaz) |
| kaldırma | ✓ kaldırıcı 0, kalan dosya yok | ✓ kaldırıcı 0, kalan dosya yok |
| Add/Remove Programs | ✓ yeni kayıt yok | ✓ yeni kayıt yok |
| Başlat menüsü / masaüstü | ✓ yeni kısayol yok | ✓ yeni kısayol yok |
| Program Files / LOCALAPPDATA | ✓ değişmedi | ✓ değişmedi |
| sayfa/console hatası | — | — (GUI başlatıldı, pencere başlığı okundu) |

Sonda çıktısı (birebir): `✅ Teslim kanıtı: 2/2 paket kuruldu, çalıştırıldı, doğrulandı ve kaldırıldı (0.4.815)`.

## 6) Diğer makinede kurulum

**Inno (önerilen, DTA dahil):**
1. `Votex_0.4.815_Kurulum.exe` kopyala (tek dosya).
2. Çalıştır → **UAC/yönetici** (`PrivilegesRequired=admin`, makine geneli).
3. Varsayılan `C:\Program Files\DFT_Suite`; masaüstü kısayolları ilk kurulumda işaretli, Başlat menüsünde
   “DFT Suite” grubu (VOTEX + Derin Tarama Asistan).
4. Sessiz (yönetici kabuğu): `Votex_0.4.815_Kurulum.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR="C:\Votex"`
5. İlk açılış: başlıkta **0.4.815**; `SİSTEM > Güncelleme` → kanalda daha yenisi yoksa **“Güncel (0.4.815)”**.
6. DTA: Başlat menüsü → Derin Tarama Asistan (`…\DerinTaramaAsistan\baslat.vbs`).

**NSIS (yalnız Votex, DTA yok):**
1. `Votex_0.4.815_x64-setup.exe` → yönetici istemez (`currentUser`), hedef klasör seçilebilir.
2. Sessiz: `start "" Votex_0.4.815_x64-setup.exe /S /D=C:\Votex` — `/D=` **son** ve **tırnaksız**;
   cmd/PowerShell kullan (Git Bash MSYS yolu bozar — bu turda ölçüldü).
3. İlk açılışta aynı başlık ve “Güncel (0.4.815)”.

## 7) Doğrulanmayanlar ve sınır

- **Başka fiziksel makinede gerçek kurulum yapılmadı**: UAC + `C:\Program Files` + DTA ilk-kurulum adımları koşulmadı;
  buradaki kanıt geçici klasöre sessiz kurulum + uygulamayı başlatma + kaldırma üzerinedir.
- Gerçek kurulumun Add/Remove kaydı ve kısayolları **tasarım gereği** yazılır; bu turda yalnız duman yolu ölçüldü.
- Kod imzası yok (ölçüldü: PE sertifika dizini `0/0`); SmartScreen uyarısı test edilmedi.
- NSIS paketi DTA taşımaz (tasarım); NSIS ile başka makinede DTA beklenmemeli.
- Gerçek BLE/cihaz ve canlı liste davranışı bu turda yeniden tıklanmadı; o kanıt `test:e2e:live-track-anchor` (11/11).

**Kalan tek sınır:** Bu makine dışında gerçek bir kurulum (UAC + Program Files + DTA ilk açılış) denenmedi.

## 8) Bu turda konsolide edilen raporlar

- **Silindi:** `reports/installer-scan/` (9 Kasım, 0.4.511 taraması) ve `reports/guncelleme/` (0.4.563 postflight) —
  teslim/ kurulum hattına ait, bu turun 0.4.815 kanıtıyla güncel olmayan mükerrer raporlar.
- **Kalan (teslim):** `reports/kurulum/devir-raporu.md` (bu dosya) + `reports/kurulum/kurulum-kanit.json` (ham kanıt:
  kurulum süreleri, hash’ler, damga offseti, kaldırma/kalıntı dökümleri).
- Diğer özellik ölçüm raporları (`reports/canli-sinyal/…` vb.) bu teslimle çelişmediği için **dokunulmadı**.
