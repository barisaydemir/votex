# Kilit rozeti — CANLI kayıp ölçümü (0.4.786)

## 0.4.791 — GERÇEK Vite dev sayfası ölçümü (sensör ışını · yakınlık · kalıcılık)

Operatör: "İstediğim üç davranışı GERÇEK çalışan sayfada kanıtla ve bozuksa düzelt:
(1) sensör ucundan seçili hedefe ışın çiziliyor ve metre yazıyor, (2) cihaz–obje
yakınlığı panelde/sahnede gerçekten yazıyor, (3) çizilen yapı hızla kaybolmuyor,
kilitlenecek kadar ekranda kalıyor."

Koşum: `npm run test:e2e:live-sensor-ray` (`scripts/liveSensorRayProbe.mjs` +
`scripts/liveSensorRayProbePage.js`) → **EXIT 0 · 11/11 kontrol**. Sayfa TEK normal
yüklemeyle açıldı; CANLI 3D sekmesine **operatör gibi tıklandı**; elle `setModule` /
`bindLivePanel` çağrısı YOK. Köprüye noktalar Node'dan basıldı (`/publish`, geri
döngü). Ham çıktı: `reports/canli-sinyal/sensor-isini-olcum.txt`.

### Ölçülen (gerçek sayfa, ham)

- **Açılış:** ray `data-bound="1"`, modül `image`, boot splash kapandı; CANLI 3D
  tıklaması → modül `live`, **1 3B tuval** (`#viewer canvas`), liste **9 satır**.
- **(1) Işın:** `liveSensorRay` grubu sahnede (3 çocuk: çizgi + uç + etiket);
  çizgi `(0; 0,70; 0) → (0; −0,53; 0)`, çizgi uzunluğu **1,23 m**, etiket
  **"cihaz–obje 1,2 m · yakın"** (`rayLengthM` 1,2 m = tek ondalık yuvarlama).
  Işın sensör ucundan başlıyor (fark **0 m**), ucu sahnedeki seçili gövdede bitiyor
  (en yakın gövde **0 m** @ 0/−0,53/0).
- **(2) Yakınlık:** sahne ışın etiketi `cihaz–obje 1,2 m · yakın` yazıyor; rozet
  `kilitli · cihaz yönü ölçülmedi — dönüş yazılmadı`, yönlendirme satırı
  `METAL · 6,64 m · 206° · veri çerçevesi · …` — **uzaklık "ölçülmedi" DENMİYOR**.
  Tasarım gereği rozet ÖLÇÜLEN RF menzilini taşır (6,64 m), yakınlık metni sahne
  etiketindedir (tek sayı kuralı: menzil varsa menzil kazanır).
- **(3) Kalıcılık:** obje yok taramaları 1,8 s'de bir basıldı (66 yayın, 0 hata);
  satır **9**, 3B gövde **9** — **120,4 s boyunca azalmadı** (295 örnek, her 0,4 s).
  Yani "çizilen yapı hızla kayboluyor" davranışı gerçek sayfada **YOK**; kilit
  süresi en az 120 s.
- **İstisna/sayfa hatası:** 0 · **Flat publish:** 66/0 · durum satırı köprü
  noktalarını ve hücreleri (%51) taşıyor.

### Dürüst sınırlar

- Ölçüm **sentetik tarama** (12×6 m, 0,25 m aralık, tepe 420 nT) + gerçek üretim
  hattıdır; gerçek BLE cihazı ve gerçek RF menzili yoktur.
- **Kilit kaybı/geri çekilme** süresi bu turda ölçülmedi: seçim 120 s boyunca
  kilitli tutuldu ve satırlar hiç düşmedi; "erken silinme" yok, ama "10 turda
  düşer" de bu koşumla kanıtlanmadı.
- Rozetin yakınlık yerine menzil yazması **tasarım kararıdır** (0.4.790 testi:
  "RF menzili ölçüldüyse menzil kazanır, ikinci sayı yazılmaz"); bu turda
  değiştirilmedi, yakınlık sahne etiketiyle kanıtlandı.

### Bu turdaki kod değişikliği

- `ui/live/liveScene.js` → `showSensorRay` grubuna `userData.text` eklendi (etiket
  metni grupta; saha ölçümü tuvalden okumak zorunda değil), `sensorRayScene.test.js`
  bunu kilitler.
- Yeni ölçüm hattı: `scripts/liveSensorRayProbe.mjs` +
  `scripts/liveSensorRayProbePage.js` + `package.json` `test:e2e:live-sensor-ray`.

### Paket

- `npm run test:js`: **483 dosya geçti · 24 atlandı (507)** · **5 887 test geçti ·
  71 atlandı (5 958)** — yeşil (`sensorRayScene` metin kilidi dahil).
- `npm run build`: temiz · `git diff --check`: temiz (yalnız CRLF uyarıları).
- **Yayın (0.4.791):** `npm run ship -- patch` → **EXIT 0** · **2/2 kanal**
  yayınlandı · sürüm notu tutarlılığı C0–C7 yeşil · iki kanalda manifest **0.4.791**
  + ikili hash `ec3d686874d72ac9…` · ekranlar **"Güncel (0.4.791)"** ve
  **"Güncelleme hazır · 0.4.790 → 0.4.791"** · setup **ÜRETİLMEDİ** (`--no-setup`).

## 0.4.790 — sensör ucu ışını · cihaz–obje yakınlığı · yapı kalıcılığı

Operatör: "3B'de yapıları çiziyorsun sonra kaybediyorsun; cihaz ile obje
 yakınlığı hâlâ yazmıyor (aslında buluyorsun ama yok diyorsun); sensör ucu ile
 hedef arası bir ışın çiz ve metre ver; kilitleme zor, çizilen yapı çok hızlı
 kayboluyor."

| Değişiklik | Tek kaynak | Kanıt (test) |
| --- | --- | --- |
| **Sensör ucu → hedef kesikli ışın + metre etiketi** (canlı 3B sahne) | `ui/live/sensorRay.js` (`sensorRayModel`); çizim `liveScene.showSensorRay` / `clearSensorRay` | `sensorRay.test.js` 5 · `sensorRayScene.test.js` 5 |
| **Cihaz–obje yakınlığı menzil yokken de yazılır** (`cihaz–obje 3,4 m · orta`); RF menzili ölçüldüyse menzil kazanır, ikinci sayı yazılmaz | `sensorRay.proximityText` → `targetGuidance.guidanceModel` / `targetLockBadge({proximityM})` | `targetGuidanceProximity.test.js` 4 |
| Uç, probun **sensör LED'i** (`probeLed` dünya konumu); hedef, seçili gövdenin **mesh konumu** (ikinci yerleştirme kuralı yok) | `liveScene.liveSensorTipM` · `liveScene.liveStructureBodyPosition` | `sensorRayScene.test.js` |
| **Yapı kalıcılığı:** iz geri çekme 6 → **10 tur** (2,5 s analizde ≈15 s → ≈25 s); korunan gövde solma tabanı 0,45 → **0,62** | `liveDetectionTrack.TRACK_RETRACT_PASSES` · `liveDetectionLedger.LEDGER_RETRACT_PASSES` · `liveScene.STALE_BODY_STYLE` | `liveDetectionTrack`/`liveDetectionLedger` testleri sabitten okuyor; panel kilidi 10 turda çözülüyor |
| Seçim yoksa ışın silinir; gövdeler kalkınca ışın da kalkar | `clearLiveStructures` listesine `SENSOR_RAY_NAME` | `sensorRayScene.test.js` (gövde temizliği) |

Ham çıktı: `reports/canli-sinyal/cihaz-obje-isini-olcum.txt`.

**Ölçüm bu turda:** `npm run test:js` **483 dosya · 5 887 geçti · 71 atlandı**
(5 958), `npm run build` temiz. **Gerçek Vite dev sayfası ölçümü 0.4.790'da
YAPILMADI** ("ölçüldü" demiyorum): ışın/yakınlık yalnız birim + panel + başsız
sahne testleriyle doğrulandı. **0.4.791'de yapıldı** — yukarıdaki bölüm
(`npm run test:e2e:live-sensor-ray` → EXIT 0 · 11/11).

**Yayın (0.4.790):** `npm run ship -- patch` → EXIT 0 · 2/2 kanal yayınlandı ·
sürüm notu tutarlılığı C0–C7 yeşil · iki kanalda manifest 0.4.790 + ikili hash
`1d64f30ba120de9a…` · ekranlar "Güncel (0.4.790)" ve "Güncelleme hazır ·
0.4.789 → 0.4.790" · setup ÜRETİLMEDİ (`--no-setup`).

**Amaç:** kilit kaybını uygulamanın KENDİ akışıyla tetikleyip gerçek Chromium +
gerçek `styles.css`/DOM'da rozetin ne yazdığını, okun durumunu ölçmek; kusurları
düzeltip regresyon testleriyle sabitlemek.

## Ölçüm hattı (gerçek uygulama, sentetik fikstür YOK)

| Parça | Nerede |
| --- | --- |
| Köprü (veri hattı) | `scripts/liveRelay.mjs`, `127.0.0.1:1422` |
| Uygulama | saha sayfası: köprünün sunduğu derleme (`http://127.0.0.1:1422/`) |
| Veri girişi | Node → `POST /publish` (geri döngü = yetkili ölçüm) |
| Tarayıcı | gerçek Chromium (CDP 9337, headless) |
| Kilit kaybı | UYGULAMANIN AKIŞI: operatör odağı bırakır (gerçek `Escape`) |

Koşum: `npm run test:e2e:stage-lock-live` (saha sayfası varsayılan; Vite dev
sayfası için `-- --dev-page`).

## ÖLÇÜLDÜ (0.4.786 — EXIT 0, 12/12)

1. Köprüye **1 225 nokta** basıldı (`HTTP 200 {"ok":true,"points":1225,"revision":5}`);
   uygulama okudu, liste **9 satır** doldu (1 · METAL · 2,2 × 0,1 m · 0,5 m derinlik
   · konum x 6,0 · y 3,0 m).
2. **HUD kendiliğinden göründü** (`#stage-hud.visible`) — saha hattı HUD'u kendi açar.
3. Satır seçildi → rozet **`kilitli · cihaz yönü ölçülmedi — dönüş yazılmadı`**,
   ok **gizli** (uydurma dönüş yok) — "cihaz yönü ölçülmedi" canlı hattan doğrulandı.
4. **KİLİT KAYBI (uygulamanın akışı):** operatör odağı bıraktı (gerçek `Escape`
   olayı) → rozet **`kilit bırakıldı · cihaz yönü ölçülmedi — dönüş yazılmadı`**,
   ok **gizli**, `data-locked ""`, rozet **görünür** (sessizleşmez).
5. Yapışkanlık: bir sonraki ölçüm turunda da aynı yazı (yeni seçim yapılmadıkça).

Ham çıktı: `reports/canli-sinyal/kilit-rozeti-olcum.txt`.

## Bulunan + düzeltilen kusurlar

| Kusur (ölçüm) | Düzeltme |
| --- | --- |
| **Yeniden-kilitlenme maskesi:** kilit düştükten sonra her turda `lockFrom(single)` kilidi YENİDEN kuruyordu; ayrıca kayıp yazısı `!single` koşuluna bağlıydı → kayıp bir sonraki turda maskeleniyordu (canlı hatta: tespit 11,7 m kaydı, rozet `kilitli` kaldı) | `previous: previousLock \|\| (panel.lockLost ? null : lockFrom(single))`; `if (badgeLock.ok) panel.lockLost = false;`; `releaseNote = badgeLock.released \|\| panel.lockLost`; yapışkan bayrak rozetin girdisine taşınır (`badgeInput`) — yeni seçim (`applySelection`) yeniden kurar |
| **Rozet yeni analizde tazelenmiyordu:** güncelleme yalnız `renderStatus`teydi; analiz seçimi bıraktığı için rozet eski yazıda kalıyordu | `renderAnalysis()` rozeti de tazeler (`syncTargetGuidance()` — tek yazıcı) |
| **Kilit kaybı için akış yoktu:** odağı bırakmak kilidi bırakmıyordu (rozet eski kilidi `kilitli` diye taşıyordu) | `clearLiveFocus({ releaseLock })`: seçim bırakılınca kilit kapsamı bırakılır; analiz kendi seçimini bırakırken kilidi BIRAKMAZ (`releaseLock:false`) |
| Tek hedefte kilit hiç kurulmuyordu (0.4.785) | `lockFrom(tek tespit)` |
| Köprü `/snapshot` bir GÜN önbellekte (`public, max-age=86400`) → tablet yeni ölçümü görmüyordu | ölçüm uçları `no-store` (`/snapshot`, `/publish`, `/command(s)`, `/pair`, `/pairing*`) |
| Rozet yazısı dar pencerede 8,448 px | `font-size: max(9px, 0.6rem)` |

Regresyon testleri: `ui/live/__tests__/livePanel.test.js`
("kilit düşünce rozet 'kilit bırakıldı' yazar; sonraki tur kilidi YENİDEN KURMAZ"),
`ui/__tests__/stageTargetLock.test.js` (kaynak kilidi: yapışkan bayrak, `badgeInput`,
`clearLiveFocus` kapısı), `ui/live/__tests__/targetLock.test.js` (bırakma yolları),
`scripts/liveRelay.test.js` (`no-store` uçları).

## Vite dev sayfası (0.4.788 · bu pass)

Gerçek Vite sunucusu (`npm run dev:vite`, 1420) + başsız Chromium (yazılım WebGL:
`--enable-unsafe-swiftshader --use-gl=angle --use-angle=swiftshader
--ignore-gpu-blocklist`) + gerçek `styles.css`/DOM + gerçek köprü hattı
(`/publish` → uygulama okur) ile ölçüldü. Ham çıktı:
`vite-yuzey-olcumu.txt`. Sonuç: **kapı yüzeyi kurulmadı, rozet ölçülemedi** —
ölçüm "ölçüldü" diye yazılmadı.

Ölçülen gerçekler (DEV-HATTI-1):

- WebGL kullanılabilir: `webgl: true`; `#viewer` VAR (576,9 × 680,6).
- Belgede 30 tuval var ama **hiçbiri 3B değil**: `threeCanvas: []`,
  `canvasCount: 0`; `#viewer` yalnız HUD div'leri taşır (`#stage-hud`,
  `#stage-clock`, `#viewer-depth-ruler`).
- CANLI 3D paneli hiç yüklenmiyor: yüklenen parçalar arasında `livePanel.js`
  yok (yalnız `scene.js`). Köprü verisi geliyor (1225 nokta) ve HUD kendiliğinden
  görünüyor, ama analiz notu **"çizilmiş hücre yok — önce canlı veri ya da kayıt
  gelmeli"** → `rows: 0`, `hudAfterPoints: görünür`.

Denemeler (tahminle "ölçülemedi" denmedi): (1) yazılım WebGL bayrakları ve
`--ignore-gpu-blocklist`; (2) uygulamanın kendi rotası iki kez (taze `?run=`, CANLI 3D
sekmesi tıklanarak modül `live`); (3) uygulamanın kendi modül rayı bağlayıcısı
(`bindModuleRail`, `main.js` açılışının çağırdığı fonksiyon) sayfadan çağrılarak — ray
`data-bound` yine yazılmadı. Yani **development sunucusunda CANLI 3D paneli hiç
bağlanmıyor**; o rota rozet yüzeyini hiç kurmuyor. Rozet ölçümü bu yüzden saha
hattında kalır (yukarıdaki 12/12).

**"Analiz liste boşken koştuğunda satırlar 0 kalır" kusuru (bu pass):** dev sayfasında
`0 satır` + "çizilmiş hücre yok" **yeniden üretildi**; kök neden canlı panelin hiç
bağlanmamasıdır (yukarıdaki DEV-HATTI-1) — analiz boş listede koşmuyor, panel hiç
yok. Saha hattında aynı akış 9 satır dolduruyor (kanıt: yukarıdaki rozet ölçümü).
Regresyon: dev hattı için e2e koşucusu `--dev-page` ile bu tanıyı ölçer (varsayılan
pakete girmez); sınıfın kendisi `ui/live/__tests__/livePanel.test.js` "canlı tur
noktalarını okudu / seçim / kilit düşmesi" testleriyle sabittir.

## Dev sayfası kök neden turu (0.4.789 · bu pass)

Gerçek Vite dev sayfasında (başsız Chromium + yazılım WebGL + gerçek `styles.css`/DOM
+ gerçek köprü) ölçülenler (ham: `vite-yuzey-olcumu.txt`):

- Açılış zinciri SAĞLAM: `main.js` + `modules/rail.js` + `viewer/scene.js` yüklendi,
  ray `data-bound="1"` (yani `bindModuleRail` koştu), `appMode` yazıldı, modül `live`,
  `#live-panel` / `#live-fold` / `#live-analyze` DOM'da VAR, WebGL `true`, köprüde
  1 225 nokta, HUD göründü.
- Buna rağmen 3B yok: 30 tuvalin hiçbiri 3B değil (`threeCanvas: []`), `#viewer`da
  `canvasCount 0`, liste `0 satır` (40 s).
- KARARLI TANI: sayfa yüklendikten SONRA uygulamanın kendi `setModule("image") →
  setModule("live")` dizisi çağrılınca gerçek three.js tuvali ANINDA kuruluyor
  (`canvasAfterSetModule: var`); aynı şey `bindLivePanel()` doğrudan çağrılınca da
  oluyor (`canvasAfterBind: var`). Yani modül anahtarı + lazy yükleme + bağlanma
  yolu SAĞLAM; kaçan şey İLK ETKİNLEŞTİRME/açılış yolundaki bağlanma (panel bir
  daha bağlanmıyor) — rozet yüzeyi o yüzden dev'de kurulmuyor.
- DENENEN VE GERİ ALINAN: ilk WebGL bağlamı düştüğünde 400 ms sonra bir kez daha
  deneme + tur içinde tuval onarımı eklendi → yeniden ölçüldü, hâlâ tuval yok /
  0 satır; kanıtlanmadığı için GERİ ALINDI (doğrulanmamışı yayınlama yasağı).
- Sonuç: rozet dev sayfasında hâlâ **ölçülemedi**; saha hattındaki 12/12 ölçüm
  geçerli. Boş-liste analizi kusuru dev'de aynı yüzey yokluğundan 0 satır veriyor.

## Ölçülemeyen (dürüstçe)

- **Vite dev sayfası (`--dev-page`) saha hattı DEĞİL:** 3B yüzeyi kurmuyor; analiz
  notu "çizilmiş hücre yok — önce canlı veri ya da kayıt gelmeli" der. Orada ne
  satır ne rozet ölçülebilir; rozet ölçümü saha sayfasında yapılır.
- **Cihaz yönü (açı) ölçülmedi:** sahne yönelimi (`facing`) olmadığı için ok
  gizli kalır ve rozet sebebi yazar — uydurma dönüş yazılmaz.
- **"Analiz liste boşken koştuğunda satırlar 0 kalır" kusuru saha hattında
  YENİDEN ÜRETİLEMEDİ:** 1 225 nokta + 9 tespitte liste doldu (9 satır). Görülen
  "çizilmiş hücre yok" vakası dev sayfada *yüzey yokluğudur* (boş liste üzerinde
  analiz değil). Bu senaryo için regresyon testi eklenmedi.

## Paket

- `npm run test:js`: **504 dosya, 5 873 geçti, 71 atlandı (5 944)** — yeşil.
- `npm run build`: temiz · `git diff --check`: yalnız CRLF uyarıları.
- Geometri: `npm run test:e2e:stage-lock` 78/78 (420/760/1400 px).
- Ham dosyalar: `vite-yuzey-olcumu.txt` `7203f478…20d99` ·
  `kilit-rozeti-olcum.txt` `94a46ab0…31112e` · bu rapor `08b0a24c…7d4184`.
- Sürüm **0.4.788**: iki kanal doğrulandı; ekran "Güncel" + "Güncelleme hazır ·
  0.4.787 → 0.4.788". Setup üretilmedi (`--no-setup`).
