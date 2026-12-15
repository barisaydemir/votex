# Ortak eylem çubuğu — 3 ekran × 4 hücre EKRAN ölçümü

Tarih: 2026-12-08T12:52:06.365Z
Kayıt: `cihaz-ble-20261208-095924-951.bin · 1336527 bayt`
Uygulama sürümü (EKRANDAN okundu — `#app-version-label`): **v0.4.824** · http://127.0.0.1:54054/
Ekran sürüm etiketi okundu mu: evet
Sürümün kaynağı: Votex.exe · PE sürüm kaynağı (FileVersion)

## Derleme künyesi

- ölçülen derleme: `dist/` (vite build · **vite dev DEĞİL**) · 2026-12-08T09:21:14.680Z
- dist/index.html sha256: `b82a52e132980194…`
- kanal ikilisi `Votex.exe`: 12092416 bayt · sha256 `eb8e1b4c2282f815…`
- servis: aynı ağaçtaki kendi statik sunucu (HMR yok) + gerçek Chromium/CDP

## Hücreler

| Ekran · eylem | Ekranda görülen satır | Beklenen | Sonuç |
| --- | --- | --- | --- |
| önkoşul · CANLI harita | `canlı: 9216 nokta · 9025/9216 hücre (%98) · son 29.84 · 0.16 m · boşluk kenarı: 343 hücre · 1096 çizgi · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (\|ort\|/SD 0,813 < 3)` | `canlı: N nokta` | ✓ |
| CANLI 3D · Analiz et | `analiz: 9025 hücre · %50 · 1.75σ · 7 tünel · 80 metal · 4 boşluk · kanıt 325 hücre · derinlik 1.4–4.4 birim (çerçeve birimi — metre değil; formül — kalibrasyonsuz görünür derinlik: genlik + hücre geometrisi; ölçüm değil) · iz: 91 iz onay bekliyor · 91 yeni iz · bayat: bağlantı koptu` | `\/analiz: \d+ hücre\/` | ✓ |
| CANLI 3D · Sığdır | `Kadraj kuruldu · 9.216 nokta` | `\/^Kadraj kuruldu · [\d.]+ nokta$\/` | ✓ |
| CANLI 3D · CSV | `91 yakalanan obje yazıldı (CSV) — D:\votex_Artemis\test\votex-yakalanan-20261208-1550.csv` | `\/yazıldı \(CSV\)\|dışa aktarılmadı\|yalnız masaüstü\/` | ✓ |
| önkoşul · RADAR harita | `canlı: 9216 nokta · 9025/9216 hücre (%98) · son 29.84 · 0.16 m · boşluk kenarı: 343 hücre · 1096 çizgi · baktığı yön gösterilmedi — cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (\|ort\|/SD 0,813 < 3)` | `canlı: N nokta` | ✓ |
| 3D RADAR · Sığdır | `Kadraj kuruldu · ölçülen 29.8×29.8 m · tepe derinlik 3.7 birim` | `\/^Kadraj (kuruldu\|kurulmadı)\/` | ✓ |
| 3D RADAR · Analiz et | `Analiz koştu` | `\/^Analiz koştu$\/` | ✓ |
| 3D RADAR · CSV | `91 yakalanan obje yazıldı (CSV) — D:\votex_Artemis\test\votex-yakalanan-20261208-1550.csv` | `\/yazıldı \(CSV\)\|dışa aktarılmadı\|yalnız masaüstü\/` | ✓ |
| önkoşul · KAYIT analizi | `cihaz-ble-20261208-095924-951.bin · 266 tespit · 266 yapı çizildi · 264 dolu · 1 soluk/kesikli · 1 en güçlü aday (vurgulu) · yüzey 9216 hücre · cihaz izi 3072 nokta` | `sonuç hazır (Sığdır açık)` | ✓ |
| KAYIT ANALİZİ · Sığdır | `Kadraj kuruldu · 266 tespit` | `\/^Kadraj (kuruldu\|kurulmadı)\/` | ✓ |
| KAYIT ANALİZİ · Analiz et | `cihaz-ble-20261208-095924-951.bin · 266 tespit · 266 yapı çizildi · 264 dolu · 1 soluk/kesikli · 1 en güçlü aday (vurgulu) · yüzey 9216 hücre · cihaz izi 3072 nokta` | `\/\.bin\/` | ✓ |
| KAYIT ANALİZİ · CSV | `cihaz-ble-20261208-095924-951.bin · 266 tespit · 266 yapı çizildi · 264 dolu · 1 soluk/kesikli · 1 en güçlü aday (vurgulu) · yüzey 9216 hücre · cihaz izi 3072 nokta · CSV: 266 satır → cihaz-ble-20261208-095924-951-analiz.csv` | `\/CSV: \d+ satır\|CSV yazılmadı\/` | ✓ |
| KAYIT ANALİZİ · Temizle | `Kayıt seçilmedi — kayıt dosyası seçin (.bin · .txt · .csv)` | `\/Kayıt seçilmedi\/` | ✓ |
| CANLI 3D · Temizle | `canlı: manyetik konum yok — veri yetersiz: adım algılanmadı (0) — manyetik baş var ama yer değiştirme yok · boşluk kenarı: yok (bx/by/bz eşlenmemiş) · baktığı yön gösterilmedi — kanıt için örnek yetmiyor (0 < 12)` | `\/ölçüm noktası yok\|konum yok\|nokta yok\/` | ✓ |
| 3D RADAR · Temizle | `Sahne temizlendi` | `\/^Sahne temizlendi$\/` | ✓ |

## Ölçüm künyesi

- kayıt: cihaz-ble-20261208-095924-951.bin · 1336527 bayt
- ham satır: 33409 (bozuk 0)
- cihaz hattı: 33409/33409 satır panelin çözücüsüne verildi
- canlı harita: 9216 nokta (çizim anı) · 9025 hücre (analiz)
- köprü çağrıları: 95 komut (taklit)
- cihaz bağlantısı: tarama ✓ · bağlanma ✓ · Bağlı değil
- eş zamanlı analiz: KAPALI (her hücre kendi düğmesiyle analiz eder — sayılar koşumdan koşuma aynı)
- Temizle öncesi/sonrası: harita var → yok · öncesi: "canlı: 9216 nokta · 9025/9216 hücre (%98) · son 29.84 · 0.16 m · boşluk kenarı: "
- konsol hatası: yok

## Sınırlar (ölçüm ne değil)

- Ölçülen, **yayınlanmış 0.4.824 derlemesinin ön yüzüdür**: `dist/` (yukarıdaki künye) kendi statik sunucumuzdan gerçek Chromium'da açıldı; `vite dev`/HMR yok → modül çiftlenmesi DOĞAMAZ (geliştirme sunucusunda `livePanel.js?t=…` ikinci örnek yaratıp radar hücresini yanlışlıkla kırmızı yapıyordu).
- **Paketlenmiş `Votex.exe` penceresi DEĞİL**: uygulamanın native penceresi sentetik girdiyle sürülmedi (sistem kuralı). Ölçülen, aynı sürümün `dist/` çıktısının tarayıcıdaki karşılığıdır.
- Sürüm etiketi, uygulamanın kendi `get_app_version` köprüsüne yayınlanmış ikilinin PE sürüm kaynağından okunan değer verilerek çözüldü — ekranda görünen değer bu yüzden yayınlanmış sürümün değeridir, uydurma değil.
- Köprü komutları (`get_app_version`, `save_file_dialog`, kayıt kütüphanesi) TAKLİT; `.bin` baytları, çözücü, konum kapısı, analiz, CSV üretimi ve arayüz panelin KENDİ kodudur.
- Cihaz hattı üretimin sınama kapısından beslenir (`__VOTEX_TEST_FEED__` → `__votexFeedDeviceRow`, gerçek `.bin` satırları). Kapı üretimde HİÇ kurulmaz; ölçüm bu yüzden gerçek BLE paketlemesini değil, çözücü+analiz hattını ölçer.
- Satırlar dosya OYNATMAKLA değil canlı cihaz hattından gelir (oynatma sonu yok) → "oynatma bitince okuyucu boşalır" tuzağı çalışma sırasıyla değil YAPIYLA kapalıdır: sahne radar ölçümü boyunca doludur (hat, çizimden SONRA kesilir — aşağıdaki madde). Cihaz oturumu uygulamanın KENDİ tara→seç→bağlan akışıyla kurulur (`bt_scan`/`bt_connect` taklit, panel kodu gerçek).
- Satırlar TEK SEFERDE sözdizimsel beslenir: `await` verilseydi 250 ms'lik tur satırlar dolarken çizim yapar, ızgara kısmi veriden donar ve hücre sayısı koşumlar arasında oynardı (ölçüldü: 4624 ↔ 9025).
- Hat, satırlar beslendikten SONRA kesilir (cihaz çıkarılmış gibi): tazelik satırı "cihaz sessiz (N sn)" duvar saati sayacı taşır ve bağlı kalsaydı çıktı koşumdan koşuma oynardı (ölçüldü: 8.6 sn ↔ 8.2 sn). Kesilince satır deterministik olur ("bayat: bağlantı koptu") ve sahne korunur.
- Eş zamanlı analiz kapatılır (`#live-auto-analyze`): açıkken analiz 2,5 sn'de bir kendiliğinden koşup sayıları koşumdan koşuma değiştiriyordu. Her hücre kendi düğmesiyle analiz eder.
- `CANLI 3D · Temizle` ölçümü, cihaz bağlantısı KESİLİP hat SIFIRLANDIKTAN sonra yapılır: hat akarken panel bir sonraki turda haritayı geri kurar (0.4.392 kuralı), yani bağlıyken o satır kalıcı değildir. Burada görülen satır, oturumda manyetik iz kaldığı için panelin kendi sözlüğüdür: "manyetik konum yok — veri yetersiz: adım algılanmadı (0)".
- **Koşumdan koşuma tek fark CSV dosya adıdır** (`votex-yakalanan-<damga>.csv` — damga saatten gelir); hücre satırlarının geri kalanı iki ardışık koşumda birebir aynıdır.
- `KAYIT ANALİZİ` ekranına dosya tarayıcı `File` girdisinden verilir (masaüstü dosya seçicisi yok).
- CSV yolu taklit köprüden döner (`test/…`) — diske gerçek yazma ölçülmedi; ölçülen, panelin ürettiği satır sayısı ve cümlesidir.
- Sürüm etiketi `v0.4.824` biçiminde görünür (uygulama başlığı `v` önekiyle yazar); okunan değer bu satırdır.

✅ 15 HÜCRE GEÇTİ

Sayfa hataları: yok (0)
