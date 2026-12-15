# Kurulu VotexProb kopyaları — tam önce/sonra tablosu + `1108b274` muhasebesi (artefaktlar dahil)

> **Sonuç**: Üç kurulu motor kopyası da (`Program Files\VotexArtemis`, `Program Files\VOTEX`,
> `%LOCALAPPDATA%\Programs\VotexProb`) **0.1.1-D**, sha256'ları kanal ikilisiyle birebir
> `633846134dca3c7d02b8d6278510ccebae0442802d21103d9d45171af6de17c1`; her biri **kendi kurulu
> yolundan** katı `HTTP/1.1 200 OK`. Önce/sonra tablosunun hiçbir hücresi boş değil.
> **Kurulum artefaktları da bu turda kapsama alındı**: 4 Inno setup'ın içindeki `VotexProb.exe`
> ikilileri gerçekten çıkarılıp hash'lendi — **hiçbiri `1108b274` ile başlamıyor**; baseline
> `9108b274…` hiçbir setup'ın içinde de yok.

## 1. Hedef yollar — ÖNCE / SONRA (her hücre dolu)

| hedef | ÖNCE sha256 · boyut · tarih · sürüm | ÖNCE tel (strict curl) | SONRA sha256 · boyut · tarih · sürüm | SONRA tel (strict curl) |
|---|---|---|---|---|
| `C:\Program Files\VotexArtemis\VotexProb.exe` | `3a1a2ea4f91bfb964e3ab42cd347123e935f4b1dac884d284c00a9ece4ef900b` · 304 128 B · 2026-11-05T15:02:53 · 0.1.0-D | `curl: (1) Received HTTP/0.9 when not allowed` · durum satırı **YOK** (ham bayt `b'200 OK\r\n…'`) · `http_code=000` · `curl_exit=1` | `633846134dca3c7d02b8d6278510ccebae0442802d21103d9d45171af6de17c1` · 306 176 B · 2026-12-05T10:53:48 · 0.1.1-D | `HTTP/1.1 200 OK` · `http_code=200` · `curl_exit=0` · `"version":"0.1.1-D"` |
| `C:\Program Files\VOTEX\VotexProb.exe` | `3740e826d63cdb4cc5452cbfcc6236a66549321fb699222287ce5330465ab605` · 306 176 B · 2026-11-17T12:32:10 · 0.1.0-D | `curl: (1) Received HTTP/0.9 when not allowed` · durum satırı **YOK** (ham bayt `b'200 OK\r\n…'`) · `http_code=000` · `curl_exit=1` | `633846134dca3c7d02b8d6278510ccebae0442802d21103d9d45171af6de17c1` · 306 176 B · 2026-12-05T10:53:48 · 0.1.1-D | `HTTP/1.1 200 OK` · `http_code=200` · `curl_exit=0` · `"version":"0.1.1-D"` |
| `%LOCALAPPDATA%\Programs\VotexProb\VotexProb.exe` | `9108b2747264622bbd6275e5ed7c08af6aac8b45496f2b4cfb71d0af9431df33` · 292 352 B · 2026-07-19T17:56:07 · 0.1.0-D | `HTTP/1.1 200 OK` · `http_code=200` · `curl_exit=0` · `"version":"0.1.0-D"` | `633846134dca3c7d02b8d6278510ccebae0442802d21103d9d45171af6de17c1` · 306 176 B · 2026-12-05T10:53:48 · 0.1.1-D | `HTTP/1.1 200 OK` · `http_code=200` · `curl_exit=0` · `"version":"0.1.1-D"` |

Tel komutu (tolerans bayrağı YOK): `curl -sS -i --max-time 5 http://127.0.0.1:18766/health -o resp.txt -w 'CURL_HTTP_CODE=%{http_code}\n'`.
ÖNCE değerleri, her eski ikili **geçici klasöre** kopyalanıp oradan çalıştırılarak ölçüldü; süreç
durduruldu, kopya silindi. Kurulu klasörlerde eski ikili bırakılmadı.

## 2. Dosya sistemi araması — `1108b274`

Tek geçişli tarama (`Get-ChildItem -Recurse -File -Force` + `Get-FileHash -Algorithm SHA256`):

| kök | |
|---|---|
| `C:\Program Files` · `C:\Program Files (x86)` | ✓ |
| `C:\Users\cpbar` (AppData/Temp dahil tüm ağaç) | ✓ |
| `C:\ProgramData` | ✓ |
| `D:\` (target, dist, KURULUM_PAKETLERI, actions-runner, staging/yedek) | ✓ |

- **boyut tam 292 352 B → 8 dosya**, 8'i hash'lendi: 2'si baseline (`9108b274…`, iki yolda aynı
  baytlar), 5'i Windows DLL'i (`AppLockerCSP.dll` ×4, `ESim.dll`), 1 kayıt tekrar.
- **adı `*VotexProb*` olan her dosya → 94 dosya**, hepsi hash'lendi.
- **`PREFIX_1108_HITS_SIZE=0`, `PREFIX_1108_HITS_NAME=0`.**
- **git**: `git log --all -- '*VotexProb*'`, `git rev-list --objects --all`, `git ls-files` → **0 kayıt**
  (ikili hiç izlenmemiş, eski release blob'u yok).

## 3. Kurulum artefaktları — gömülü ikililer gerçekten çıkarıldı ve hash'lendi

**Önce denenen araç**: `innoextract 1.9` (resmî GitHub Windows zip, 520 705 B). Dört setup'ın
dördünde de `Done with 1 error` verdi: 1.9 yalnız Inno Setup ≤ 6.0.5 destekliyor, bu paketler daha
yeni Inno ile üretilmiş → **0 dosya çıkarıldı**. (Araç ve çıktı klasörü silindi.)

**Eşdeğer çıkarma yolu (kullanıldı)**: ürünün kendi sessiz kurulum hattı — `scripts/installerSmoke.mjs`
→ `installArgs`: `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /CURRENTUSER /NOICONS /TASKS=""`
`/DIR=<geçici klasör> /LOG=<geçici günlük> /SMOKETEST=1`. Bu kapılar süreç kapatma/eski kaldırıcı/
runtime/ayar/DTA adımlarını atlar, `-SMOKE` kimliği gerçek Add/Remove kaydına dokunmaz. Her setup:
izole geçici klasöre kuruldu (exit 0) → içindeki `VotexProb.exe` bulunup hash'lendi → kaldırıcı
çalıştırıldı (exit 0) → klasör silindi.

| setup | setup boyutu | çıkan `VotexProb.exe` | sha256 | `1108b274`? |
|---|---|---|---|---|
| `KURULUM_PAKETLERI\VotexArtemis_0.4.509_Kurulum.exe` | 62 818 619 B | 1 dosya · 304 128 B · `VotexProb.exe` (kök) | `3a1a2ea4f91bfb964e3ab42cd347123e935f4b1dac884d284c00a9ece4ef900b` | **hayır** |
| `KURULUM_PAKETLERI\VotexLite_0.4.553_Kurulum.exe` | 10 133 982 B | **0 dosya** (Lite paketi motor taşımıyor) | — | **hayır** |
| `KURULUM_PAKETLERI\Votex_0.4.616_Kurulum.exe` | 307 255 682 B | 1 dosya · 306 176 B · `VOTEX\VotexProb.exe` | `3740e826d63cdb4cc5452cbfcc6236a66549321fb699222287ce5330465ab605` | **hayır** |
| `KURULUM_PAKETLERI\Votex_0.4.726_Kurulum.exe` | 307 343 819 B | 1 dosya · 306 176 B · `VOTEX\VotexProb.exe` | `3740e826d63cdb4cc5452cbfcc6236a66549321fb699222287ce5330465ab605` | **hayır** |

**Toplam**: 4 setup → **3 gömülü `VotexProb.exe`**, **2 benzersiz sha256** (`3a1a2ea4…`, `3740e826…`),
**`1108b274` eşleşmesi 0**. Baseline `9108b274…` **hiçbir setup içinde yok**. Bulunan iki ikili,
zaten ölçülmüş olan iki eski Program Files kurulumuyla **birebir aynı** (yani artefaktlar o iki
bilinen derlemeyi taşıyor). Kurulumlar gerçek kurulum klasörlerine dokunmadı (izole `/DIR` +
`-SMOKE`), `HKCU\…\Uninstall` altında `SMOKE` kalıntısı yok, geçici klasörler ve araç silindi.

## 4. `1108b274` ↔ `9108b274` muhasebesi

- **Önceki raporda yazan**: `%LOCALAPPDATA%\Programs\VotexProb\VotexProb.exe` · `1108b274…` · 292 352 B · 19.07.2026.
- **Bu turda ölçülen**: aynı boyut/tarihteki tek VPE ikilisi `9108b274…`; `1108b274…` önekli dosya
  dosya sisteminde (bölüm 2) **ve** 4 setup'ın içinde (bölüm 3) **yok**.
- **H1 — transkripsiyon hatası** (`9` → `1`). Lehine: boyut+tarih baseline kopyalarıyla birebir;
  hiçbir yerde `1108…` yok; artefaktlar da yalnız iki bilinen derlemeyi taşıyor.
- **H2 — farklı bir ikili vardı, üzerine yazıldı**. Kurtarılabilir kopya yok; artefakt taraması da
  böyle bir derlemenin **hiç yayınlanmadığını** gösteriyor (setup'larda yok).
- **Baseline**: `9108b2747264622bbd6275e5ed7c08af6aac8b45496f2b4cfb71d0af9431df33` · 292 352 B ·
  2026-07-19T17:56:07 — **bayt bayt aynı olduğu doğrulanmış iki kopyadan**:
  `%LOCALAPPDATA%\Programs\VOTEX\update_staging\VotexProb.exe` ≡
  `D:\votex_Artemis\modules\dft_packager\dist\VPE_Yama\VotexProb.exe` (aynı sha, boyut, mtime).
  ÖNCE tel çıktısı bu kopyadan, geçici klasörde çalıştırılarak ölçüldü.
- **Karar sizde**: `decisionRequests` (JSON) — baseline kabulü, önce-ölçüm kapsamı, artefakt halkası.

## 5. Kalıcı düzeltme — `updater::install_targets()`

Sabit `%LOCALAPPDATA%\Programs\VotexProb` motor hedefi yerine `resolve_install_targets(exe, local, exists)`:
(1) `Votex.exe` = çalışan ikili, (2) motor = yanındaki `VotexProb.exe`, (3) yoksa kardeş
`…\VotexArtemis\VotexProb.exe`, (4) yoksa varsayılan LOCALAPPDATA. Artemis kolu değişmedi.
`cargo test --lib updater::tests::install_targets` → **4/4**.

## 6. Kopyalar hangi hatla yazıldı

`update_apply_probe` → `updater::apply_update_at` (stage → `apply_update.ps1` → `Copy-Retry` →
`apply_update.result.json`), `--current 0.4.796`; üçünde de
`{"ok":true,"code":0,"version":"0.4.798","votexBytes":12034048,"vpe":1,"dta":0}`. Program Files
hedefleri UAC onayıyla, LOCALAPPDATA yükseltmesiz.

## 7. Kurulu her yoldan strict HTTP (bu tur)

| yol | durum satırı | http_code | gövde |
|---|---|---|---|
| `Program Files\VotexArtemis` | `HTTP/1.1 200 OK` | 200 | `"version":"0.1.1-D"` |
| `Program Files\VOTEX` | `HTTP/1.1 200 OK` | 200 | `"version":"0.1.1-D"` |
| `%LOCALAPPDATA%\Programs\VotexProb` | `HTTP/1.1 200 OK` | 200 | `"version":"0.1.1-D"` |

## 8. Çalışan uygulamanın kullandığı motor

| | |
|---|---|
| Uygulama | `D:\votex_Artemis\Votex.exe` · PID **21296** · `Votex 0.4.798` |
| `/health` | `HTTP/1.1 200 OK` · `{"ok":true,"version":"0.1.1-D","policyId":"standard","legacyCompatible":true,"phase":"D-explain"}` |
| 18766 sahibi | `C:\Program Files\VOTEX\VotexProb.exe` · PID **31152** |
| sha256 | `633846134dca3c7d02b8d6278510ccebae0442802d21103d9d45171af6de17c1` (= kanal) |
| Çip (görüntü) | **`VPE bağlı · D-explain`** (+ `DTA bağlı · güçlü`) |

Görseller: `native-all-installed-vpe-bagli.png` (1580×900 `PrintWindow`) · `kanit-all-ust-serit.png` ·
`kanit-all-vpe-cip.png`.

## 9. Doğrulamalar (bu tur)

| kontrol | sonuç |
|---|---|
| 4 setup'ın gömülü yükü çıkarıldı + hash'lendi | ✓ 3 `VotexProb.exe`, 2 benzersiz sha, `1108b274` eşleşmesi **0** |
| `innoextract 1.9` denemesi | ✗ Inno 6.x destek dışı → eşdeğer yol (sessiz izole kurulum) kullanıldı |
| Geçici klasör/araç temizliği | ✓ hepsi silindi; `SMOKE` kayıt kalıntısı yok |
| `npm run ship` (0.4.798) | ✓ exit 0; ship'ten sonra değişen kod dosyası **0** |
| `npm run test:js` | ✓ 486 dosya / **5 936 test**, 24/71 atlandı |
| `cargo test` votex-prob | ✓ **21/21** |
| `cargo test --lib updater::tests::install_targets` | ✓ **4/4** |
| `vitest publish_update + releaseLane` | ✓ **32/32** |
| `cargo check` (src-tauri) | ✓ exit 0 |
| `git diff --check` | ✓ exit 0 (yalnız CRLF uyarıları) |
| Üç kurulu kopya sha = kanal | ✓ `633846134dca3c7d…` |
| Üç yoldan strict HTTP | ✓ `HTTP/1.1 200 OK` · 0.1.1-D |

## 10. Kalan maddeler

1. **Karar bekleyen (JSON `decisionRequests`)**: baseline kabulü; önce-ölçüm kapsamı; artefakt
   halkası (bu turda kapatıldı, kayıt olarak duruyor).
2. Eski 0.1.0-D baytları derleme/staging artığı olarak diskte: `target\release\deps\VotexProb.exe`
   (`3a1a2ea4…`) ve `modules\dft_packager\staging\VOTEX\VotexProb.exe` (`3740e826…`) — kanıt, kurulu
   değil; temizlik ayrı iş.
3. İzole uygulama hedef klasörlere `Votex.exe` + `build_meta.json` + `_update_staging` bırakır (ürünün
   normal davranışı). Setup paketi üretilmedi; arayüzden tıklayarak güncelleme koşulmadı.

## 11. Sınırlar

- Görüntü `PrintWindow(PW_RENDERFULLCONTENT)` ile pencerenin kendi yüzeyinden alındı; masaüstü kopyası
  değil, tıklama/tuş üretilmedi.
- Lisans zorunluluğu koşumda kapalı (`DFT_LICENSE_ENFORCE=0`).
- Setup içeriği, kurulumun kendi çıkarma yoluyla elde edildi (innoextract bu sürümleri desteklemiyor);
  çıkan dosyaların sha256'ları ölçüldü, kurulum klasörleri geçiciydi ve silindi.
- BLE cihazı bağlı değil; çip yalnız hesap motorunu kanıtlar.
