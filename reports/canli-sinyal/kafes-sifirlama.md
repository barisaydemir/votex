# Kafes sıfırlama (spaceReset) ölçümü — birim → metre geçişi

Sorunun cevabı: **canlı akışta kafes koordinat uzayı değiştiğinde gerçekten
sıfırdan çözülüyor mu?** Bu rapor tahmin yazmaz; üretim zincirini koşar ve
üretim sayacının (`nextGridResetDiag`) saydığını yazar.

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid` → `nextGridResetDiag`
- Büyüyen tur: 12 kümülatif tur (çerçeve her tur ölçülen sınırdan)
- Geçiş senaryosu: ilk %10 satır metrajsız (birim uzayı) → tüm satırlar 12 × 12 m çerçevede
- Ölçüm: 2026-12-05T21:37:36.835Z

## Ekranda nasıl okunur

CANLI 3D kartının TEŞHİS katlamasında `kafes sıfırı N` satırı durur; cümle
tek kaynaktan gelir (`liveGridPlan.gridResetText`), panel yalnız yazar:

```
kafes sıfırı 1 · son 40,5×41,5 → 12×12 m · hücre 1 → 0,1 m · res 42 → 93
```

- Sayı **0** ise bu oturumda birim → metre geçişi HİÇ olmadı (birim uzayında kalınmış ya da metraj baştan gelmiş).
- Sayı **artıyorsa** koordinat uzayı değişti ve kafes donmuş hücre boyunu bıraktı; satır son geçişin çerçevesini/hücresini/res'ini yazar.
- Satır TEŞHİS katlamasındadır: kart kompakt kalır, operatör açınca okur.

## Kayıt bazında

| kayıt | satır | nokta | büyüme turu | büyümede sıfır | geçiş sıfırı | geçiş (çerçeve · hücre) |
|---|---|---|---|---|---|---|
| cihaz-ble-20261205-193239-415.bin | 17215 | 17215 | 12 | 0 | 1 | 40,5×41,5 → 12×12 m · hücre 1 → 0,13 m |
| cihaz-ble-20261205-191917-771.bin | 13214 | 13214 | 12 | 0 | 1 | 35,5×36,5 → 12×12 m · hücre 1 → 0,13 m |
| cihaz-ble-20261205-180301-587.bin | 3807 | 3807 | 12 | 0 | 1 | 19,5×19,5 → 11,9×11,9 m · hücre 1 → 0,19 m |
| cihaz-ble-20261205-175902-529.bin | 3209 | 3209 | 12 | 0 | 1 | 17,5×17,5 → 11,9×11,9 m · hücre 1 → 0,21 m |

## Kapı

- **KAPI YEŞİL**: 4/4 kayıtta birim → metre geçişi kafesi sıfırdan çözdü (sayaç tam 1) ve büyüyen turlarda YANLIŞ sıfırlama 0.

## Bulgu (tablodan)

- **Büyüyen akışta yanlış sıfırlama 0**: 4 kayıtta kümülatif tur boyunca sayaç artmadı — pencere monoton büyürken kafes korunuyor.
- **Geçiş 4/4 kayıtta sayıldı**: birim uzayı planı (medyan çerçeve 27,5 m, hücre 1 birim) metre çerçevesine devralınınca sayaç tam 1 arttı; yeni çerçeve medyanı 11,9 m, hücre medyanı 0,16 m.
- Yani "geçiş oluyor" iddiası ölçülü: kural hem tetikleniyor hem de her normal büyümede sessiz kalıyor. Sahadaki sayaç bu ayrımı canlı BLE oturumunda da aynı koddan okur.

<!-- arayuz:basla -->
## Gerçek arayüz kanıtı (dev sunucu + Chromium)

Koşum: `npm run test:e2e:live-grid-resets` · 2026-12-06T00:49:01.725Z
Ortam: http://localhost:1420/ · 1400×950 · Chromium (CDP · headless)
Yol: ölçüm köprüsü (1497) → `relayClient` (sayfada `:1422` → 1497) → panelin üretim turu → `drawSurface` → `renderStatus` → `#live-grid-resets`
Kayıt (oynatma): `cihaz-ble-20261205-193239-415.bin` · 698082 bayt — panelin kendi dosya seçicisi (`#btn-live-replay-pick`) → kendi `loadLiveRecording`i → GERÇEK ▶/⏹ düğmeleri

| faz | durum satırı | `#live-grid-resets` |
|---|---|---|
| başlangıç (12 × 12 m) | `canlı: 169 nokta · 169/169 hücre (%100) · son 12.00 · 12.00 m · boşluk kenarı: yok (bx/by/bz eşlenmemiş) · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (manyetik üçlü yok)` | `kafes sıfırı 0` |
| büyüme (40 × 30 m) | `canlı: 336 nokta · 336/1681 hücre (%20) · son 40.00 · 30.00 m · 1 tespit önceki turdan · boşluk kenarı: yok (bx/by/bz eşlenmemiş) · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (manyetik üçlü yok)` | `kafes sıfırı 0` |
| birim → metre (12 × 12 m) | `canlı: 9409 nokta · 9216/9216 hücre (%100) · son 12.00 · 12.00 m · 1 tespit önceki turdan · boşluk kenarı: yok (bx/by/bz eşlenmemiş) · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (manyetik üçlü yok)` | `kafes sıfırı 1 · son 40,1×30,1 → 12,1×12,1 m · hücre 1 → 0,1 m · res 41 → 96` |
| oynatma | `oynatma: 192/17215 ölçüm (%1) · manyetik konum yok — veri yetersiz: adım algılanmadı (1) — manyetik baş var ama yer değiştirme yok · çıpa konumu yok — kayıt künyesinde çıpa/menzil yok · boşluk kenarı: 4 hücre · 12 çizgi · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (\|ort\|/SD 2,36 < 3)` | — *(boş)* |
| oynatma sonrası canlı | `canlı: 9409 nokta · 9216/9216 hücre (%100) · son 12.00 · 12.00 m · 1 tespit önceki turdan · boşluk kenarı: yok (bx/by/bz eşlenmemiş) · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (manyetik üçlü yok)` | `kafes sıfırı 1 · son 40,1×30,1 → 12,1×12,1 m · hücre 1 → 0,1 m · res 41 → 96` |

- TEŞHİS katlaması (açık): evet · satır 355.2×11 px · görünür true
- Kontroller: 9/9 geçti
- Sayfa hatası: yok
![Kafes sıfırlama satırı — TEŞHİS katlaması açık](kafes-sifirlama-arayuz.png)
<!-- arayuz:bitir -->

<!-- kabuk:basla -->
## Paketlenmiş masaüstü kabuğu kanıtı (WebView2 + Tauri köprüsü)

Koşum: `npm run test:e2e:live-grid-resets-shell` · 2026-12-06T00:24:56.062Z
İkili: `D:\votex_Artemis\target\release\votex.exe` · 12056064 bayt · 2026-12-06T00:04:25.451Z (gömülü `dist`, Vite YOK)
Sayfa: http://tauri.localhost/ · WebView2 (Edg) · CDP 9342
Yol: sonda → `__votexFeedDeviceRow` (sınama kapısı → `feedDevicePayload`, `bt-data` ile AYNI çözücü) → `deviceMeterPoints` → `drawSurface` → `renderStatus` → `#live-grid-resets`
Sınır: WebView2 `__TAURI_INTERNALS__.invoke` YAZILAMAZ (own prop non-writable, window prop non-configurable — ölçüldü) → cihaz bağlantısı ve `bt-data` dinleyicisi kurulamıyor; bu yüzden satırlar aynı çözücüye doğrudan verilir (kapı `__VOTEX_TEST_FEED__`, üretimde kapalı).
İzolasyon: geçici `%APPDATA%` (lisans `DFT` kopyası) + geçici WebView2 profili · kayıt: `cihaz-ble-20261205-193239-415.bin`
Geçiş fazı: AYNI satırlar birim seçicisiyle cm → mm okunur → canlı pencere 40,1×30,1 → 4,1×3,1 m'ye KÜÇÜLÜR, `planLiveGrid` `spaceReset` der ve sayaç TAM 1 artar (tarayıcı sondası aynı kararı gerçek birim → metre geçişiyle ölçer). Fazlar arasında `btn-bt-reset` BASILMAZ: ÖLÇÜLDÜ — sıfırlama `panel.scene`i yeniden kurup `gridPlan`ı ("nereden") ve sayacı sıfırlıyordu, geçiş o zaman 0'da kalıyordu.

| faz | satır | `#live-grid-resets` |
|---|---|---|
| başlangıç (12 × 12 m) | `canlı: 37 nokta · 37/169 hücre (%22) · son 0.00 · 12.00 m · boşluk kenarı: 37 hücre · 76 çizgi · baktığı yön gösterilmedi — yerçekimi referansı geçersiz (ivmeölçer üçlüsü yok)` | `kafes sıfırı 0` |
| büyüme (40 × 30 m) | `canlı: 93 nokta · 86/1681 hücre (%5) · son 0.00 · 30.00 m · boşluk kenarı: 86 hücre · 280 çizgi · baktığı yön gösterilmedi — yerçekimi referansı geçersiz (ivmeölçer üçlüsü yok)` | `kafes sıfırı 0` |
| geçiş: birim cm → mm (40 × 30 → 4 × 3 m) | `canlı: 94 nokta · 86/1681 hücre (%5) · son 0.00 · 0.00 m · boşluk kenarı: 86 hücre · 278 çizgi · baktığı yön gösterilmedi — yerçekimi referansı geçersiz (ivmeölçer üçlüsü yok)` | `kafes sıfırı 1 · son 40,1×30,1 → 4,1×3,1 m · hücre 1 → 0,1 m · res 41 → 41` |
| oynatma | `oynatma: 192/17215 ölçüm (%1) · manyetik konum yok — veri yetersiz: adım algılanmadı (1) — manyetik baş var ama yer değiştirme yok · çıpa konumu yok — kayıt künyesinde çıpa/menzil yok · boşluk kenarı: 4 hücre · 12 çizgi · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (\|ort\|/SD 2,36 < 3)` | — *(boş)* |
| oynatma sonrası canlı | `canlı: 167 nokta · 90/1681 hücre (%5) · son 0.00 · 12.00 m · 1 tespit önceki turdan · boşluk kenarı: 90 hücre · 280 çizgi · baktığı yön gösterilmedi — yerçekimi referansı geçersiz (ivmeölçer üçlüsü yok)` | `kafes sıfırı 1 · son 40,1×30,1 → 4,1×3,1 m · hücre 1 → 0,1 m · res 41 → 41` |

- TEŞHİS katlaması (açık): evet · satır 1015.7×10.4 px · görünür true
- Beslenen satır: 37 · 56 · 1 · 73 (faz başına, sınama kapısından)
- Kontroller: 13/13 geçti
- Sayfa hatası: yok
![Kafes sıfırlama satırı — paketlenmiş kabuk, TEŞHİS açık](kafes-sifirlama-arayuz-kabuk.png)
<!-- kabuk:bitir -->

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt tek seferde çözülür; gerçek BLE zamanlaması, pencere büyüme hızı ve operatör etkileşimi yoktur.
- Geçiş senaryosu 12 × 12 m çerçeveyi ve ilk %10 dilimi VARSAYAR (ölçülen geçişin biçimi); üretimde çerçeve `liveFrameFromBounds`tan gelir.
- Sayaç `plan.spaceReset` bayrağını sayar; bayrağın kendisi `SPACE_SHRINK_TOLERANCE` kuralıdır (ayrı ölçüm: `liveGridPlan.test.js`).
- Bu koşum sahada canlı BLE oturumu AÇMADI: ekrandaki sayı gerçek sahada ilk kez bu turda okunacak.
- Raporda elle yazılan bölüm yok: dosya tamamen sonda üretimidir (her koşumda yeniden yazılır).
