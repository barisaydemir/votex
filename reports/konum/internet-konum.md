# İnternet Konum Modülü (SİSTEM → NET)

Tarih: 2026-12-01 · sürüm: 0.4.746

## Amaç

Bilgisayarda GPS alıcısı ve pusula yok. Bu modül **bilgisayarın kendi konumunu
internetten** alır ve bir **yön** üretir:

- **Konum kaynakları** (anahtarsız, HTTPS, CORS'lu):
  `ipwho.is` → `get.geojs.io` → `ipapi.co` (ilk başarılı yanıt kazanır) ya da
  tarayıcı/OS konumu (`navigator.geolocation`).
- **Yön kaynakları** (sıra sabit): hedefe kerteriz → tarayıcı sensörü
  (`coords.heading`) → hareket yönü (ardışık iki konum, en az 15 m).
- **GPS referansına aktar**: bulunan koordinat CSV/KML hattının referansı olur
  (`viewer/gpsTransform.setGpsReference`, yerel 0,0).

## Kullanım

1. Sol rayda **SİSTEM → Konum (internet)** katını açın.
2. **📍 Konumu bul** — seçili kaynaktan konum sorgulanır (açılışta istek YOK).
3. **Hedef enlem/boylam → 🎯 Hedef** — yön bu noktaya kerteriz olur; mesafe yazılır.
4. **📍 GPS referansına aktar** — konumu dışa aktarma hattına bağlar.
5. Kaynak / otomatik yenileme (1–5–15 dk) / biçim (ondalık–DMS) ayarları ve son
   konum `localStorage` (`votex-net-konum-v1`) üzerinde saklanır.

## Dürüstlük kuralları

- IP konumu **şehir düzeyidir**; "GPS doğruluğu" iddia edilmez. Ölçülen doğruluk
  yalnız tarayıcı konumunda (`coords.accuracy`) gösterilir.
- Yön bir **pusula ölçümü değildir**; kaynağı her satırda yazılır. Kaynak yoksa
  açı üretilmez ("yön: ölçülmedi — hedef girin ya da konumu yenileyin").
- Ağ isteği yalnız "Konumu bul" ya da kayıtlı otomatik aralık açıkken yapılır;
  açılışta kendiliğinden istek atılmaz. IP adresi servise gider (panelde yazar).
- Jeodezi TEK kaynaktan: `viewer/gpsTransform.greatCircle` (haversine + kerteriz).
  DMS biçimi de `gpsTransform.toDMS`ten okunur — ikinci formül yok.

## Dosyalar

| Dosya | İş |
| --- | --- |
| `ui/konum/internetLocation.js` | Saf mantık: servis ayrıştırma, yedekli ağ yolu, tarayıcı konumu, yön kararı, biçim, ayar kaydı |
| `ui/konum/internetLocationPanel.js` | SİSTEM paneli bağlayıcısı (düğmeler, seçiciler, hedef, GPS referansı, zamanlayıcı) |
| `index.html` | `#netkonum-fold` katı + tüm düğüm kimlikleri |
| `ui/main.js` | `desktopModule(...).bindInternetLocationPanel()` (yalnız masaüstü) |
| `ui/viewer/gpsTransform.js` | `greatCircle(lat1, lon1, lat2, lon2)` dışa açıldı (tek jeodezi kaynağı) |
| `ui/konum/__tests__/internetLocation.test.js` | 54 test: servis gövdeleri, yedekleme, tarayıcı konumu + izin durumu/guard + masaüstü `prompt` kısa yolu + gerçek zaman damgası/önbellek sınırı, yön (cihaz-kaynaklı hareket kuralı), biçim, kayıt, not, HTML sözleşmesi |
| `ui/konum/__tests__/internetLocationPanel.test.js` | 34 test: gerçek panel yolu (sahte DOM): sorgu, önbellek, hedef, GPS referansı, ayarlar, masaüstü izin notu/durumu, kimlik benzersizliği, elle kaynakta ağ isteği yok, `destroy` dinleyici temizliği |

## Doğrulama (2026-12-01)

- Odaklı testler: **44/44 geçti** (30 + 14).
- Tam paket (yayın kapısı): **5511 geçti**, 63 atlandı · 446 dosya geçti / 19 atlandı
  (465 dosya, 41,64 s). Önceki turda görülen `setupPrune` EPERM kilidi bu koşuda
  yoktu.
- `npm run build` → exit 0 (`✓ built in 8.50s`).
- `cargo check --manifest-path src-tauri/Cargo.toml` → exit 0.
- `git diff --check` → temiz.
- Gerçek ağ denemesi (Node, bu makine): `fetchInternetLocation()` → `ok: true`,
  `provider: ipwho.is`, Bursa/Nilüfer yanıtı (koordinat değeri rapora yazılmadı).

## Gerçek arayüz doğrulaması (dev önizleme, 0.4.746)

Yöntem: `npm run dev:vite` → gerçek Chromium'da `http://localhost:1420/`; sol rayda
**SİSTEM** sekmesi, kat açıldı; düğmeler gerçek tıklamayla, ağ isteği tarayıcı ağından
izlendi. Sahte DOM testleri bu adımın yerine sayılmadı.

Akış sonuçları:

| Adım | Sonuç |
| --- | --- |
| **📍 Konumu bul** | `HTTP 200` · `ipwho.is` · `40,214009° K · 28,915670° D` · Nilüfer/Bursa |
| Hedef `40.2240 / 28.91567` → **🎯 Hedef** | `yön: 0° K (kuzey) · hedefe kerteriz · 1,1 km`, ibre `rotate(0deg)` |
| Hedef `40.2040 / 28.91567` | `yön: 180° G (güney) · hedefe kerteriz · 1,1 km`, ibre `rotate(180deg)` |
| **📍 GPS referansına aktar** | panel: `GPS referansı: … · yerel (0, 0)`; CSV paneli: `✅ Referans aktif: 40.214009°N, 28.915670°E` |
| Sayfa yenileme | hedef + son konum korunur; açılışta **ağ isteği yok** (aralık `Kapalı`) |

Gerçek arayüzde bulunan ve düzeltilen hatalar:

1. **Kat görünmüyordu.** `index.html#netkonum-fold` vardı ama `ui/app/appMode.js`
   `sys.fold` listesinde kimliği yoktu; `rail.applyScreen()` bilinmeyen katı gizliyordu
   (`hidden=true`, `display:none`). Kimlik eklendi; `appMode.test.js` kilitledi.
2. **Çift "yön:" metni.** `headingFor` sebebi `"yön yok — …"` derken biçimleyici başına
   `"yön: "` ekliyordu → `yön: yön yok — …`. Sebep `"ölçülmedi — …"` oldu; satır artık
   `yön: ölçülmedi — hedef girin ya da konumu yenileyin`.
3. **İki GPS yüzeyi ayrışıyordu.** NET'ten referans yazılınca CSV paneli eski
   `⚠ GPS referansı ayarlanmadı` metninde kalıyordu. `gpsTransform` artık
   `GPS_REFERENCE_EVENT` yayınlıyor; `main.js` CSV satırını, NET paneli de aynı olayla
   kendi satırını tazeliyor.

Taze gözle sadeleştirme (davranış aynı):

- `netLocationModel` içindeki kullanılmayan `goal` alanı kaldırıldı; hedef satırı
  `netLocationTargetText(target, heading)` ile doğrudan ayardan okunuyor.
- Panelde tek `currentModel(target)` yolu: açılış, yenileme, hedef kurma/temizleme aynı
  fonksiyonu kullanıyor (kopya model kurma yok).
- `refresh()` `try/finally` ile: beklenmeyen istisnada "konum sorgulanıyor…" ve kilitli
  düğme kalmıyor.
- Not metni `netLocationNotes(source, {auto})`: otomatik yenileme açıkken "yalnız
  istendiğinde" yerine "periyodik sorgulanır" yazıyor.
- Dinleyiciler tek kayıt defterinden (`on`) bağlanıyor; `destroy()` hepsini
  `removeEventListener` ile söküyor ve tek sefer bayrağını siliyor. Test: destroy sonrası
  tıklama istek üretmiyor, yeniden bağlama çalışıyor.

Konsol: yeni modülden hata/uyarı yok; görülen `"yalnızca VOTEX masaüstü"` uyarıları
mevcut masaüstü köprüsü yokluğundan (tarayıcı önizlemesi), modülle ilgisiz.

## Masaüstü WebView tarayıcı konumu izni (0.4.747)

**Soru:** 0.4.746'daki Konum (internet) modülü masaüstü WebView'de tarayıcı
konumu izni açısından ne yapıyor? İzin istenemiyorsa panel bunu söylüyor mu?

**Kod incelemesi (bu makinede ölçüldü):**

- `src-tauri` hiçbir `PermissionRequested` işleyicisi kaydetmiyor (arama:
  0 eşleşme; yalnız üretilen `gen/schemas/acl-manifests.json` var) ve Tauri
  2.12'nin `on_permission_request` API'si kullanılmıyor.
- `tauri-plugin-geolocation` bağımlılığı yok; plugin destek tablosunda Windows
  **x** (yalnız Android/iOS).
- Yani **uygulama tarayıcı konumu iznini KENDİSİ İSTEYEMEZ**: izin akışı, izin
  metni ve "izin ver" düğmesi yok. WebView2'nin kendi istemi ya da Windows konum
  servisi kapalıysa istek kod 1 (izin yok) ya da hiç yanıt olmadan döner.

**Eklenen akış:**

- `browserLocation` izin durumunu ÖNCE `navigator.permissions`ten okur
  (`browserPermissionState`); API yoksa/hata verirse/yanıt gelmezse `unknown`
  der — "izin verildi" uydurulmaz.
- İzin zaten `denied` ise istek hiç başlatılmaz (panel "sorgulanıyor…"da beklemez).
- `getCurrentPosition` yanıt vermezse `guardMs` (varsayılan
  `NET_DEVICE_GUARD_MS` = 1 500 ms) ile sınırlı beklenir; geç gelen yanıt yok
  sayılır (WebView `timeout` seçeneğini yok sayabilir).
- `desktop:true` iken sebep: "tarayıcı konumu izni verilmedi — masaüstü WebView
  tarayıcı konumu izni isteyemez — IP konumunu kullanın (şehir düzeyi)".
- Panel notu (`netLocationNotes(source, { desktop })`) **açılışta ve her render'da**
  "masaüstü WebView tarayıcı konumu izni isteyemez — IP konumunu kullanın (şehir
  düzeyi)" cümlesini yazar; kaynak "Ağ (IP)" seçiliyken yazmaz (IP zaten çalışır).
- `desktop` bayrağı `ui/main.js`te `isTauriRuntime()`ten verilir; tarayıcı
  görünümünde varsayılan `false`.

**Doğrulama (aşağıdaki sadeleştirmeden sonra, 2026-12-01):**

- Odaklı testler: **54/54 geçti** (37 + 17); sadeleştirmeden önce 52/52 (35 + 17).
- Tam paket: **5521 geçti**, 63 atlandı · 446 dosya geçti / 19 atlandı (465 dosya, 32,30 s).
- `npm run build` → exit 0 (`✓ built in 7.45s`).
- `git diff --check` → temiz.
- **Sınır:** gerçek WebView2 penceresinde çalıştırılmadı (GUI bu oturumda
  açılmadı); WebView2'nin kendi izin istemi/Windows konum servisi durumu
  ölçülmedi. Ölçülen: kod yolu, izin sorgusu, guard ve panel metinleri.

### Taze gözle sadeleştirme — izin akışı (0.4.747, davranış aynı)

Dört gereksiz durum/tekrar atıldı; ölçülen davranış (panel metinleri, `denied`
yolu, guard) değişmedi.

1. **Masaüstünde `prompt` artık isteği hiç başlatmıyor.** Eskiden yalnız `denied`
   kısa yoldan dönüyordu; `prompt` görülünce `getCurrentPosition` çağrılıyor ve
   yanıt gelmezse guard'a kadar (8 000 + 1 500 = 9 500 ms) bekleniyordu. WebView2
   istem göstermediği için o durum asla `granted`a dönüşemez → `denied` ile aynı
   sonuç, ama beklemesiz. Tarayıcıda (`desktop:false`) `prompt` hâlâ istem
   gösterir, istek başlatılır (test iki hâli birlikte kilitler).
2. **`browserPermissionState` elle settle/timer kitabı yerine yarış:**
   `Promise.race([sorgu, sessizlik])` + `finally` temizliği. Durumlar aynı
   (`granted`/`denied`/`prompt`/`unknown`; API yok/hata/yanıtsız → `unknown`,
   "izin verildi" uydurulmaz). Sessiz sorgu için test eklendi (60 ms).
3. **Ölü dal kaldırıldı:** `geolocationReason` içindeki kod 1 dalı hiç
   çalışmıyordu (reddi çağıran `deniedReasonText` yazıyor); `deniedReasonText`
   tek şablona indi. Guard sınırı `finite(guardMs) ?? waitMs + NET_DEVICE_GUARD_MS`.
4. **Paneldeki not tekrarı:** not satırı dört yerden yazılıyordu (`fillControls`,
   kaynak `change`, aralık `change`, `render`) → yalnız `render`. `refresh()`
   içindeki kaynak dalları `device.ok`/`net.ok` ile sadeleşti.

Ölçüm: odaklı 54/54 · tam paket 5521/63 · `npm run build` exit 0 (7,45 s) ·
`git diff --check` temiz. **Sınır:** bu tur sürüm/ikili üretmedi — yayındaki
`Votex.exe` (0.4.747, 11 933 184 bayt, sha256 `68db1598…`) önceki derlemedir ve
bu sadeleştirmeyi İÇERMEZ; gerçek WebView2 penceresinde de ölçülmedi.

### Ölçüm dürüstlüğü — üç kusur kapatıldı (0.4.748)

1. **Tarayıcı düzeltmesinin yaşı uyduruluyordu.** `browserLocation` her düzeltmeye
   `at: now()` yazıyor ve `maximumAge: 60000` ile gelen konumun gerçek zamanını
   (`position.timestamp`) hiç okumuyordu: 60 s'ye kadar eski bir konum "az önce"
   görünüyor, 10 dakikalık `ESKİ` kapısı hiç tetiklenmiyor ve "📍 GPS referansına
   aktar" eski bir düzeltmeyi yeni gibi CSV hattına bağlayabiliyordu. Artık
   `at = fixTimestamp(position.timestamp, now())` (sonlu, >0 ve gelecekte değilse
   o, değilse şimdi) ve elle "Konumu bul" `maximumAge: 0` istiyor; otomatik tur
   60 s önbelleğini koruyor (`NET_DEVICE_CACHE_MAX_AGE_MS`, panel
   `refresh({deviceCacheMs})`).
2. **Hareket yönü IP sıçramasından üretiliyordu.** `headingFor` ardışık iki
   düzeltmeyi kaynak ayrımı yapmadan karşılaştırıyordu; IP şehir düzeyi olduğu
   için servis değişimi/IP yeniden ataması 15 m eşiğini aşarak sabit makinede
   "hareket yönü · 7 km" oku çizebiliyordu. Artık iki taraf da `source:"device"`
   ve aynı `provider` değilse açı üretilmiyor; `NET_COURSE_MIXED_SOURCE_REASON`
   ("ölçülmedi — hareket yönü için iki ölçüm de cihaz kaynaklı (aynı sağlayıcı)
   olmalı") yazılıyor, panelde ibre `display:none` kalıyor.
3. **Durum satırı kaynak etiketini iki kez basıyordu.** `netLocationSummary`
   `sourceText(fix)` ("tarayıcı/OS") ile `fix.provider` ("tarayıcı/OS") arka
   arkaya yazıyordu → "tarayıcı/OS · tarayıcı/OS · az önce". Servis adı kaynak
   etiketiyle aynıysa artık yazılmıyor; IP satırı ("ağ (IP) · ipwho.is · az
   önce") aynı kaldı.

**Eklenen/sıkılaştırılan testler (adlarıyla):**

- `tarayıcı düzeltmesinin yaşını gerçek zaman damgasından yazar` — `at` =
  NOW−11 dk, `ageMs` 660 000, `stale` true, satır "11 dk önce" + "ESKİ".
- `makul olmayan zaman damgasında şimdiye düşer` — `undefined`/`0`/`-5`/
  `"yok"`/gelecek → `now()`; geçerli geçmiş korunur.
- `önbellek yaşı çağrıdan gelir: otomatik tur 60 s, elle arama 0` —
  `getCurrentPosition`un aldığı `maximumAge` seçeneği.
- `iki IP düzeltmesinden hareket yönü üretmez (şehir düzeyi sıçrama)`,
  `karışık kaynakta (biri cihaz biri IP) hareket yönü üretmez`,
  `farklı sağlayıcıdan cihaz düzeltmelerinde hareket yönü üretmez`.
- `durum satırında kaynak etiketi BİR kez geçer` — tam eşitlik: "tarayıcı/OS ·
  az önce" ve "ağ (IP) · ipwho.is · az önce".
- Panel: `elle 'Konumu bul' önbelleğe izin vermez, otomatik tur önbelleği
  kullanır`, `tarayıcı düzeltmesinin yaşı gerçek zaman damgasından gelir ve ESKİ
  olur`, `iki IP düzeltmesinden yön oku çizmez (karışık kaynak 'ölçülmedi')`,
  `durum satırında kaynak etiketi bir kez geçer`.
- Var olan `hareket yönünü yalnız asgari yer değişiminde üretir` cihaz-kaynaklı
  sahte düzeltmelere çekildi (IP çiftiyle artık üretilmiyor).

**Eski davranışta kırılma kanıtı:** üç davranış geçici olarak geri alındı
(`at: now()`, `maximumAge: 60000`, kaynak ayrımı yok, satırda tekrar) → odaklı
koşum **11 test kırmızı / 54 yeşil**; dosyalar geri yüklendi (sha256
`410da400…` / `e45e6f83…`) → **65/65 yeşil** (44 + 21).

**Komutlar:** `npx vitest run` (tam) **5532 geçti / 63 atlandı**, 446 dosya
geçti / 19 atlandı (465), 32,51 s, exit 0 · `npm run build` exit 0 (7,33 s) ·
`cargo check --manifest-path src-tauri/Cargo.toml` exit 0 (1 m 20 s) ·
`git diff --check` temiz (exit 0).

**Sınır:** gerçek tarayıcı/WebView2 penceresinde `position.timestamp` davranışı
ve Windows konum servisi ölçülmedi; kanıt sahte `getCurrentPosition` ile birim ve
panel (sahte DOM) düzeyindedir.

## Gerçek Chromium'da izinli ölçüm (0.4.749)

**Soru:** yaş gerçekten `position.timestamp`ten mi geliyor? Elle "Konumu bul"
önbelleksiz mi, otomatik tur önbellekli mi? İki IP düzeltmesi yön oku çiziyor mu?

**Yöntem** (`npm run test:e2e:net-location` → `scripts/e2e_net_location.mjs` +
`scripts/e2e_net_location_page.js`): gerçek Chrome 158.0.8127.38 (headless, CDP),
sabit konum `Emulation.setGeolocationOverride`, sayfa `http://localhost:1420/`.
Panelin gerçek düğmelerine basılır; `getCurrentPosition` örnek üzerinde sarılır
(`Object.defineProperty`, kimlik doğrulanır) ve yanıt **150 ms geciktirilir** —
böylece "damga" ile "teslim" ayrı okunur. IP çifti panelin gerçek `fetch`i
korunarak **ağ katmanında** karşılanır (`Fetch.enable` + `Fetch.fulfillRequest`,
ipwho.is). İzin **ayrı tarayıcı bağlamında** verilir
(`Target.createBrowserContext` + `Browser.grantPermissions({browserContextId})`):
ölçüldü ki varsayılan bağlamda komut `{}` dönse de sayfa `prompt` görüyor ve
istek "User denied Geolocation"la düşüyor.

**Sonuç: 32/32 kontrol geçti** (`reports/konum/internet-konum-olcum.json`).

| Sözleşme | Ölçülen |
| --- | --- |
| Yaş `position.timestamp`ten | elle arama: `at = timestamp` (fark **0 ms**); damga teslimden **2 999 ms eski**, satır "tarayıcı/OS · az önce" |
| Elle "Konumu bul" önbelleksiz | `maximumAge = 0`; ikinci aramada **yeni damga** (…069 993) ve **yeni konum** (41,0182) |
| Otomatik tur önbellekli | `maximumAge = 60000`; 60 s'lik tur **63,1 s** sonra **aynı damgayı** önbellekten aldı (yaş 63 159 ms) → satır **"tarayıcı/OS · 1 dk önce"** |
| İki IP düzeltmesi yön oku çizmez | 41,0082 → 41,0182; başlık "yön: ölçülmedi — hareket yönü için iki ölçüm de cihaz kaynaklı (aynı sağlayıcı) olmalı"; ibre `display:none`; satır "ağ (IP) · ipwho.is · az önce" |
| Durum satırı kaynak etiketini bir kez yazar | elle: "tarayıcı/OS · az önce" · IP: "ağ (IP) · ipwho.is · az önce" |

**Sapma yok — `ui/konum/*` değişmedi.** Bu turda düzeltilen şey ölçüm
koşumuydu: (1) izin yalnız ayrı bağlamda gerçekten veriliyor, (2) IP yanıtı ağ
katmanında karşılanıyor, (3) panelin asenkron bağlanması bekleniyor
(`data-net-konum-bound`), (4) panel `busy` iken tıklama yutuluyordu — koşum
boşta bekleyip gerekirse yeniden tıklıyor ve depo yeni damgaya oturunca okuyor.

**Sınır:** ölçüm headless Chromium'dadır, masaüstü WebView2'de değil; Chrome'un
konum çözümü bu makinede ~3 s sürüyor (ölçüldü) — yaşa karışmıyor, çünkü `at`
damgadan geliyor. Gerçek ağdan IP çifti alınmadı (yanıtlar ağ katmanında
sabitlendi) — bu bir sahteleme, panelin `fetch` yolu gerçek. **2026-12-02'de
aynı sözleşme gerçek ağdan da ölçüldü — aşağıdaki bölüm.**

## Asenkron bağlanma: düğme bağlanana kadar kapalı (0.4.750)

- **Ölçüm (0.4.749) kusuru:** panel `desktopModule(() => import(...))` ile
  **asenkron** bağlandığı için düğme açık görünse de ilk tıklama dinleyici
  olmadığından **sessizce yutuluyordu** (`data-net-konum-bound` yok, depo `null`,
  durum satırı başlangıçta kalıyor).
- **Düzeltme:** `index.html#btn-netkonum-fetch` artık `disabled` ve
  `#netkonum-status` “hazırlanıyor… — panel bağlanınca 'Konumu bul' açılır” ile
  gelir (statik). Panel bağlanma başında düğmeyi kapatır, **dinleyiciler
  kurulduktan sonra** `data-net-konum-bound` bayrağını yazar ve düğmeyi açar;
  `destroy()` yeniden kapatır. Yeni sabit: `PREPARING_TEXT`
  (`ui/konum/internetLocationPanel.js`).
- **Ölçüm (yeniden, gerçek Chromium, 0.4.750): 36/36 kontrol.** Yeni dört
  kontrol: (1) markup'ta düğme kapalı, (2) markup'ta satır “hazırlanıyor” der,
  (3) bağlanınca düğme açılır (`disabled=false`), (4) bağlanınca satır
  “hazırlanıyor” demez. Dört sözleşme aynı kaldı: yaş `timestamp`ten, elle
  arama önbelleksiz, otomatik tur önbellekli (63,4 s → “1 dk önce”), IP çiftinde
  yön oku yok.
- Odaklı testler: `internetLocationPanel` **22** (yeni: markup'ta kapalı gelen
  düğmeyi bağlanınca açar, `destroy` kapatır) + `internetLocation` 44.

## Yayın (0.4.758)

- `npm run ship -- patch --title "Konum paneli taze göz incelemesi" -m …` (2 kanal):
  sürüm senkronu (0.4.757 → 0.4.758), tam test kapısı (**5589 geçti / 63
  atlandı**, 448 dosya), JS derlemesi ✓, Rust release derlemesi **4 dk 08 s**,
  **2/2 kanal doğrulaması** ✅ (`--no-setup`).
- `Votex.exe`: 15:22, **11.935.232 bayt**, sha256 `db26e156f2fd062b…` — kök,
  `target/release/votex.exe` ve kanal kopyası aynı dosya.
- Kanal ekranı: `Güncel (0.4.758)` ve `Güncelleme hazır · 0.4.757 → 0.4.758`;
  `manifest.json` · `CHANGELOG.md` · `tauri.conf.json` **0.4.758**.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.757 kopyalar için kullanıcı adımı
  **SİSTEM → Güncelleme → Uygula**.

## Taze gözle gözden geçirme (0.4.758)

**Soru:** panel yeni gözle okunduğunda hangi gerçek kusur var? Üç bulgu
kapatıldı; sekiz dürüst davranış aynı kaldı.

| Bulgu | Neden kusurdu | Düzeltme | Kanıt (test) |
| --- | --- | --- | --- |
| `gpsRef` / `gpsStatus` aynı kimlik | `NET_PANEL_IDS.gpsRef` hiçbir yerde okunmuyordu (`grep` 0); iki anahtar `"netkonum-gps-status"`ü gösteriyordu — biri sessizce ölü | `gpsRef` anahtarı kaldırıldı; `gpsStatus` tek | tüm kimlikler benzersiz (`new Set(ids).size === ids.length`); HTML sözleşmesi aynı |
| Elle kaynak AĞ SORGULUYORDU | `source: "manual"` + "Konumu bul"/otomatik turda `fetchInternetLocation` koşuyordu: istenmeyen IP isteği, düğme 3 × 8 s'ye kadar `sorgulanıyor…`da kalıyordu | Elle kaynak artık ağa çıkmaz; sapma satırı BİLİNEN son ağ konumuyla yazılır (yeni istek yok) | `fetchImpl` hiç çağrılmaz, durum `operatör girdisi`, `#netkonum-gap` `elle ↔ ağ:` |
| Gereksiz durum yazımı | Bağlanma anında `delete dataset.netKonumBound` (bayrak zaten `"1"` olamaz) ve `currentModel(null)` | Satır kaldırıldı; `render(currentModel())` | `destroy`/yeniden bağlama testleri aynı |

Sekiz dürüst davranış korunuyor: (1) köken + yaş + belirsizlik + referansı kaldır,
(2) belirsizlik bölge/yarıçap olarak görünür (IP şehir, tarayıcı `accuracy`, elle
doğrulanmadı), (3) elle koordinat doğrulanmadı + bilinen ağ konumuyla sapma,
(4) çevrimdışı anında dürüst düşüş + üst üste hatada tur durur, (5) gizliyken
tur durur/görünürken yaş tazelenir, (6) `aria-live` + ibre metni, (7) depo sürümü +
okuma göçü, (8) OSM'de aç + kopyala. **Hiçbiri değişmedi; yalnız istenmeyen ağ
isteği ve ölü anahtar kalktı.**

**Kapı:** odaklı `ui/konum` **88/88** (54 + 34) · tam paket **5589 geçti / 63
atlandı** (448 dosya) · `npm run build` exit 0 (6,88 s) · `git diff --check` temiz ·
`node --check` iki dosyada temiz. Gerçek WebView2/Chromium e2e bu turda koşulmadı
(davranış değişikliği panel yolu, sahte DOM testleri kapsıyor).

## Ölçüm koşumunun sadeleştirilmesi (0.4.751)

**Soru:** koşum dört sözleşmeyi aynı kanıtla korurken daha sade olabilir mi?

Atılan karmaşıklık (`scripts/e2e_net_location_page.js`):

- **150 ms teslim gecikmesi** — ara katman artık yalnız KAYIT tutuyor
  (`maximumAge`, `timestamp`, teslim anı); yanıtı geciktirmiyor. Teslim–damga
  farkı Chrome'un kendi çözüm süresinden geliyor: yeni koşumda **3 478 ms**
  (0.4.749'da 150 ms yapay gecikme dahil 3 284 ms idi).
- **`waitFix` / `waitStoredAt` çifti** — tek `settle(beforeCalls, beforeAt)`
  ilkesi: yeni cihaz çağrısı varsa depo O çağrının damgasına ve konumuna
  oturmalı (önbellekli turda damga aynı kalır, "değişti" koşulu yanlış olurdu);
  geolocation çağrısı yoksa (IP) depo yeni bir `at` almalı.
- **Meşgul bekleme + 3 denemeli retry** (`waitIdle`, `clickForFix`) — panel
  bağlanması `prepare()`te bekleniyor; düğmeye adım başına BİR kez basılıyor.
  Depo yazımı ile `render` aynı görevde koştuğu için satırlar depo oturduğunda
  kesin: `auto()` sonrası ek bekleme yok. Adım başına `attempts` sayacı da
  rapordan kalktı.

**Ölçüm (yeniden, gerçek Chromium): 36/36 kontrol**, çıkış 0,
`reports/konum/internet-konum-olcum.json`.

| Sözleşme | Yeni koşumda ölçülen |
| --- | --- |
| Yaş `position.timestamp`ten | `at = timestamp` (fark **0 ms**); damga teslimden **3 478 ms** eski; satır "tarayıcı/OS · az önce" |
| Elle "Konumu bul" önbelleksiz | `maximumAge = 0`; ikinci aramada **yeni damga** (…136 604) ve **yeni konum** (41,0182) |
| Otomatik tur önbellekli | `maximumAge = 60000`; **63,6 s** sonra **aynı damga** önbellekten (yaş 63 655 ms) → satır "tarayıcı/OS · 1 dk önce" |
| İki IP düzeltmesi yön oku çizmez | 41,0082 → 41,0182; başlık "yön: ölçülmedi — hareket yönü için iki ölçüm de cihaz kaynaklı (aynı sağlayıcı) olmalı"; ibre `display:none`; satır "ağ (IP) · ipwho.is · az önce" |

Kontrol dağılımı: hazırlık 13 · elle 9 · otomatik 5 · ikinci elle 2 · IP çifti 7
= **36**. Dört sözleşmenin kontrolleri ve ölçülen değerler 0.4.749/0.4.750 ile
aynı; değişen yalnız koşumun kendisi.

Odaklı birim testleri: `scripts/e2e_net_location.test.js` + `ui/konum` =
**110 geçti / 1 atlandı** (8 dosya).

**Sınır:** teslim gecikmesi artık yapay değil; Chrome bu makinede konumu ~3,5 s'de
çözüyor. Fark 0 ms olsaydı "at teslim anından gelmiyor" kanıtı zayıflardı —
koşum farkı `teslim−damga` olarak yazar, uydurmaz.

## Yayın (0.4.750)

- `npm run ship -- patch --title "…" -m …` (başlık + 3 gerçek not): sürüm senkronu
  (0.4.749 → 0.4.750), tam test kapısı (**5539 geçti / 63 atlandı**, 447 dosya),
  JS derlemesi (7,44 s), Rust ikilisi + `update_probe`, **2/2 kanal doğrulaması** ✅.
- `Votex.exe`: 01:45, **11.933.184 bayt**, sha256 `5f352a09773e810a…` (kaynakla
  birebir); ekranlar `Güncel (0.4.750)` ve `Güncelleme hazır · 0.4.749 → 0.4.750`.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.749 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.

## Yayın (0.4.749)

- `npm run ship -- patch --title "…" -m …` (başlık + 3 gerçek not): sürüm senkronu
  (0.4.748 → 0.4.749; `package.json`, `package-lock.json`, `Cargo.lock`,
  `src-tauri/Cargo.toml`, iki Tauri conf, `DFT_Suite.iss`, `build_single_setup.py`),
  tam test kapısı (**5538 geçti / 63 atlandı**, 447 dosya), JS derlemesi (7,25 s),
  Rust ikilisi + `update_probe`, **2/2 kanal yayını** ve kanal doğrulaması ✅.
- `Votex.exe`: 01:12, **11.933.184 bayt**, sha256 `119915a145cd607a…` — depo kanalı,
  `modules/dft_packager/dist/UpdatePackage` ve kaynak birebir (script doğruladı).
- Kanal ekranı: `Güncel (0.4.749)` ve `Güncelleme hazır · 0.4.748 → 0.4.749`.
- `--no-setup`: NSIS/Inno setup ÜRETİLMEDİ (rutin güncelleme); kurulu 0.4.748
  kopyalar için kullanıcı adımı **SİSTEM → Güncelleme → Uygula**.

## Yayın (0.4.748)

- `npm run ship -- patch …` arka planda koşuldu (295 s'lik SYNC sınırı aşıldığı
  için; log `/tmp/konum-ship.log`, çıkış `SHIP_EXIT=0`): sürüm senkronu, tam test
  kapısı (**5532 geçti / 63 atlandı**), ikili derleme, **2/2 kanal yayını**,
  C0–C7 tutarlılığı ✅ ve kanal doğrulaması (`--no-setup`, setup ÜRETİLMEDİ).
- `Votex.exe`: 23:29, **11.933.184 bayt**, sha256
  `6f091a9a2bdce94ea3641b69868df39b1f6e4f383a8d26ab09df91c012f80682` —
  `target/release/votex.exe` ve `modules/dft_packager/dist/UpdatePackage/Votex.exe`
  aynı dosya; ship "sha256 kaynakla birebir" dedi.
- Kanal doğrulaması: her iki kanalda `manifest sürümü 0.4.748`, `Votex.exe bu
  turun derlemesi (6f091a9a…)`, ekran `Güncel (0.4.748)` ve
  `Güncelleme hazır · 0.4.747 → 0.4.748`.
- `manifest.json` **0.4.748** · `package.json` **0.4.748** · kanal notları 2.
- Kurulu **0.4.747** kopyalar için kullanıcı adımı: **SİSTEM → Güncelleme →
  Uygula** (kurulum çalıştırılmaz, setup üretilmedi).

## Yayın (0.4.747)

- `npm run ship -- patch …` 295 s'lik komut sınırında kesildi (sürüm senkronu ve
  CHANGELOG bölümü yazıldı, tam test kapısı geçti); arka planda süren release
  derlemesi linker'de düştü: `lld-link.exe` → `0xc0000142` (geçici DLL başlatma).
  Aynı dosyanın `/?`si çalışıyordu — kod hatası değil.
- Aynı derleme `CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="…/target/lld/lld-link.exe"`
  ile yeniden koşuldu → **exit 0** (`Finished release … 6m 38s`): `Votex.exe` 22:22,
  **11.933.184 bayt**, sha256 `68db15985a5bc62a…`; `target/release/votex-elic.exe`
  ve kanal kopyası birebir (`cmp` doğruladı).
- Yayın: `node scripts/release.mjs --publish-only` → **2/2 kanal** (depo kanalı +
  uygulamanın kayıtlı kanalı) ve C0–C7 ✅ (0.4.747 · notlar · OKU.txt · tarih).
- Uygulamanın okuma yolu: `node scripts/release.mjs --channel-check-only` →
  her iki kanalda `manifest sürümü 0.4.747`, `Votex.exe bu turun derlemesi
  (68db1598…)`, ekran `Güncel (0.4.747)` ve
  `Güncelleme hazır · 0.4.746 → 0.4.747`.
- Kurulu **0.4.746** kopyalar için kullanıcı adımı: **SİSTEM → Güncelleme → Uygula**.

## Yayın (0.4.746)

- `CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="…/target/lld/lld-link.exe" npm run ship -- patch …`
  → sürüm senkronu, tam test kapısı, ikili derleme, **2/2 kanal yayını** ve C0–C7
  tutarlılığı ✅ (`--no-setup`).
- `Votex.exe`: 17:53:18, **11.932.672 bayt**, sha256 `9bfe6d2ab2f53ece…` — depo kanalı
  ve `modules/dft_packager/dist/UpdatePackage` birebir aynı ikili.
- `update_probe` (yayın sonrası, bu kez zaman aşımı yok): her iki kanalda
  `0.4.746` · notlar birebir · ekran `Güncel (0.4.746)` ve
  `Güncelleme hazır · 0.4.745 → 0.4.746`.
- Kurulu **0.4.745** kopyalar için kullanıcı adımı: **SİSTEM → Güncelleme → Uygula**.

### Önceki sürüm (0.4.745)

- `npm run ship -- patch …` sürüm dosyalarını 0.4.745'e çıkardı ve CHANGELOG bölümünü yazdı, ancak
  release derlemesi **linker çökmesiyle** durdu: `link.exe` → `0xc0000142` (DLL başlatma).
  Tekrar denemeler de aynı yerde düştü; `cargo check` ve `link.exe /?` çalışıyordu (kod hatası yok).
- Geçici çözüm: Rust'ın kendi `rust-lld.exe`si `target/lld/lld-link.exe` olarak kopyalandı ve
  `CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER` ile `npm run build:binary` koşuldu → **exit 0**,
  `Votex.exe` 17:22, **11.932.160 bayt**, sha256 `e2f36f78ca72542a…`.
- `node scripts/release.mjs --publish-only` → **2/2 kanal yayınlandı**; C0–C7 kontrolleri ✅
  (sürüm, notlar, OKU.txt, tarih). Yayın sonrası `update_probe` derleme adımı araç zaman aşımında
  kesildi; doğrulama yeni probe ile elle tekrarlandı:
  - depo kanalı ve `modules/dft_packager/dist/UpdatePackage`: `currentVersion 0.4.745`,
    `availableVersion 0.4.745`, `message: "Güncel (0.4.745)"`, `✅ ekran bu kanalı doğru okuyor`;
  - kanal `Votex.exe` sha256 = `target/release/votex-elic.exe` sha256 (aynı derleme);
  - dosya sürümü kaynağı: `0.4.745`.

Kurulu 0.4.744 kopyalar için kullanıcı adımı: **SİSTEM → Güncelleme → Uygula**.

## Yayın (0.4.751)

- `npm run ship -- patch --title "Konum ölçümü sadeleşti (gecikmesiz, tek tıklama)" -m …`
  (4 gerçek not): sürüm senkronu (0.4.750 → 0.4.751), tam test kapısı
  (**5539 geçti / 63 atlandı**, 447 dosya), JS derlemesi (6,76 s), Rust ikilisi +
  `update_probe`, **2/2 kanal doğrulaması** ✅.
- `Votex.exe`: 10:02, **11.931.136 bayt**, sha256 `3c0c5f27219862af…` (kaynakla
  birebir); ekranlar `Güncel (0.4.751)` ve `Güncelleme hazır · 0.4.750 → 0.4.751`.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.750 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.

## Gerçek WebView2 penceresinde ölçüm (2026-12-02)

**Soru:** 0.4.749/0.4.751 ölçümleri yalnız headless Chromium'da koştu. Aynı dört
sözleşme gerçek masaüstü WebView2 penceresinde de geçerli mi — ve izin istemi hiç
**gösterilmiyorsa** bunun kanıtı nedir?

**Koşum:** `npm run test:e2e:net-location-webview` → `scripts/e2e_net_location_webview.mjs`.
Uygulama `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` ile
açıldı, CDP ile **gerçek Tauri penceresine** bağlanıldı ve AYNI sayfa betiği
(`e2e_net_location_page.js`) sürüldü. Runtime: **Edg/158.0.4370.45** (WebView2),
protokol 1.3, tek sayfa hedefi `http://localhost:1420/`. Ölçüm dosyası
`reports/konum/internet-konum-webview2.json` (headless dosyası ayrı kalır).

### İzin istemi kanıtı — izin VERİLMEDEN (9/9)

Ölçüm sırası önemli: önce izin verilmeden "istem kanıtı", sonra izin verilip dört
sözleşme; çıkışta izinler `prompt`a geri alınır.

1. **Başlangıç durumu `prompt`.** Uygulama `PermissionRequested` işleyicisi
   kaydetmiyor; WebView2 varsayılanı "karar yok".
2. **Panel isteği HİÇ başlatmadı.** "📍 Konumu bul" tıklandı, ara katman **0 çağrı**
   kaydetti, düğme yeniden açıldı (askıda kalmadı). Durum satırı:
   "tarayıcı konumu izni verilmedi — masaüstü WebView tarayıcı konumu izni isteyemez —
   IP konumunu kullanın (şehir düzeyi)"; not satırı aynı cümleyi taşıyor.
3. **Doğrudan çağrı 4 s sınırında düştü.** `getCurrentPosition({maximumAge:0, timeout:4000})`
   izin verilmeden **4 010 ms'de kod 3 (Timeout expired)** verdi ve izin durumu
   **`prompt` → `prompt`** kaldı. **Bu tek başına istem yokluğunu KANITLAMAZ** — kod 3,
   WebView2'nin konum çözümü 4 s'yi aştığında da aynı hatadır. Uzun zaman aşımıyla
   ölçüm (0.4.760, aşağıdaki bölüm): istek 9,9–27,5 s'de konumla döndü, istem yok,
   **sessiz izin**.

Hüküm TEK yerde: `promptVerdict`/`promptChecks` (scripts/e2e_net_location_webview.mjs).
Kurallar testli: sınırda kesilen çağrı (`guard`) hüküm **vermez** (gösterilmiş bir
istem de bekleyebilirdi), başlangıç `prompt` değilse ölçüm **geçersizdir**.

### Dört sözleşme (izin CDP ile verildikten sonra, `desktop:true` yolu)

`Browser.grantPermissions` WebView2'de çalışıyor (`prompt` → `granted`, ölçüldü);
konum `Emulation.setGeolocationOverride`, IP çifti `Fetch.fulfillRequest`.
Kontroller: hazırlık 13 · elle 9 · otomatik 5 · taze 2 · IP 7 · istem 9 + hüküm 3 →
**48/48**, exit 0.

- **A) yaş `position.timestamp`ten:** `at = timestamp` (fark **0 ms**); damga
  teslimden **582 ms** eski; satır "tarayıcı/OS · az önce".
- **B) elle arama önbelleksiz:** `maximumAge=0`; ikinci aramada **yeni damga**
  (…814 868 → …875 704) ve yeni konum (41,0082 → 41,0182).
- **C) otomatik tur önbellekli:** `maximumAge=60000`; **60,7 s** sonra **aynı damga**
  önbellekten (yaş **60 834 ms**) → satır "**1 dk önce**" ("az önce" değil).
- **D) iki IP düzeltmesi yön oku çizmez:** 41,0082 → 41,0182 (ağ katmanında 2 yanıt),
  başlık "yön: ölçülmedi — hareket yönü için iki ölçüm de cihaz kaynaklı (aynı
  sağlayıcı) olmalı", ibre `display:none`, durum "ağ (IP) · ipwho.is · az önce".

**Chromium ↔ WebView2:** damga–teslim farkı 3 478 ms → **582 ms** (Chrome'un kendi
çözüm süresi runtime'a göre değişiyor); dört sözleşmede **sapma yok**, `ui/konum/*`
değişmedi. Sayfa betiği ortak: kayıt katmanı `installRecorder()` bir kez kurulur,
yeni `promptEvidence()` yalnız izin verilmeden koşan adımdır; refactor sonrası
headless koşum **36/36** (exit 0).

**Sınırlar:** konum `Emulation.setGeolocationOverride` (gerçek GPS/Windows konum
servisi değil); izin CDP ile verildi (operatör tıklaması değil); ölçüm
`target/debug/votex.exe` + vite dev penceresinde. "İstem yok" hükmü davranışsal
kanıtla (karar yok + sessiz düşüş) kuruldu; pencere görseli/ekran görüntüsü alınmadı.

## IP çifti gerçek ağdan da ölçüldü (2026-12-02)

**Soru:** D sözleşmesi ("iki IP düzeltmesi yön oku çizmez") bugüne kadar
`Fetch.fulfillRequest` ile AĞ KATMANINDA sabitlenmiş koordinatlarla ölçüldü
(41,0082 → 41,0182). Bu sabitleme ölçümü bozuyor mu — yön oku gerçek ağdan
gelen konumlarla da çizilmiyor mu?

**Koşum:** `node scripts/e2e_net_location.mjs --real-ip` (yeni mod; çıktı
`reports/konum/internet-konum-gercek-ag.json`). Bu modda `Fetch.enable` HİÇ
açılmaz: panel gerçek `fetch` ile `ipwho.is`ye gider. Koşum önce AYNI servis
zinciriyle (`fetchInternetLocation`, panelin kendi ayrıştırıcısı ve yedek
sırası) bir gerçek yanıt alır, sonra panel iki kez "Konumu bul"a basar; iki
düzeltmenin koordinatı bu yanıtla karşılaştırılır. Aralarındaki yer değişimi
uygulamanın kendi `greatCircle`iyle ölçülür (ikinci jeodezi formülü yok).

**Sonuç: 23/23 kontrol, exit 0** (hazırlık 13 + IP 8 + Node kanıtı 2).

| Ölçülen | Değer |
| --- | --- |
| Gerçek ağ yanıtı (ölçümden önce) | `ipwho.is` · **40,2140089 / 28,91567** · Nilufer, Bursa, Turkey |
| Panel 1. düzeltme | 40,2140089 / 28,91567 (`ipwho.is`) |
| Panel 2. düzeltme | 40,2140089 / 28,91567 (`ipwho.is`) |
| Yer değişimi (uygulamanın `greatCircle`i) | **0,0 m** (< `COURSE_MIN_MOVE_M` 15 m) |
| Yön satırı | "yön: ölçülmedi — hareket yönü için iki ölçüm de cihaz kaynaklı (aynı sağlayıcı) olmalı" |
| İbre | `display:none` |
| Durum satırı | "ağ (IP) · ipwho.is · az önce" |

### Sabitleme ölçümü neden bozmadı — iki kapı ayrı ayrı kanıtlandı

Yön kararı TEK yerde (`ui/konum/internetLocation.js` → `headingFor`) ve iki
bağımsız kapı var:

1. **Kaynak kapısı (asıl sözleşme).** Hedef ve sensör yoksa `headingFor`,
   `greatCircle`i ÇAĞIRMADAN önce `current.source !== "device" ||
   previous.source !== "device" || previous.provider !== current.provider`
   koşuluna bakar. İki IP düzeltmesi bu kapıda düşer; mesafe hiç okunmaz.
   Sabitlenmiş çift (41,0082 → 41,0182 ≈ **1,1 km**) bu kapının EN ZOR
   durumudur: mesafe 15 m eşiğini rahatça geçerdi, yani kapı yalnız mesafeye
   baksaydı ok ÇİZİLİRDİ. Çizilmemesi, sabitlemenin karara sızmadığının
   kanıtıdır (koordinatlar özel-durum olarak işlenmiyor).
2. **Mesafe kapısı (gerçek durum).** Gerçek IP çifti aynı IP'den geldiği için
   **0,0 m**; kaynak kapısı hiç olmasaydı bile 15 m eşiği reddederdi. Bu, gerçek
   ağ koşumunda uygulamanın kendi `greatCircle`iyle ölçüldü.

Sabitlemenin kapsamı yalnız HTTP gövdesidir (`Fetch.fulfillRequest`): panelin
gerçek `fetch` yolu, servis zinciri/ayrıştırıcı, depo yazımı, `render` ve yön
kararı değişmeden koştu; gerçek ağ koşumu da aynı satırı/ibreyi verdi. İki koşum
birbirini tamamlar: **sabitlenmiş** çift, tek makinede üretilemeyen "büyük
sıçrama + IP kaynağı" durumunu sınar (kaynak kapısı); **gerçek** çift, sahadaki
asıl durumu (aynı şehir, 0 m) uçtan uca doğrular.

### Gerçek masaüstü WebView2 penceresinde de (aynı sözleşme)

**Koşum:** `node scripts/e2e_net_location_webview.mjs --real-ip --no-launch
--no-server` → `reports/konum/internet-konum-webview2-gercek-ag.json`. Runtime
**Edg/158.0.4370.45** (protokol 1.3), mod **attached**. Uygulama
`target/debug/votex.exe` olarak, AYRI WebView2 veri klasörüyle
(`WEBVIEW2_USER_DATA_FOLDER=%TEMP%\votex-wv2-real`) ve
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` ile açıldı;
vite :1420 önce hazırlandı, sonra pencere açıldı. Aynı sayfa betiği sürüldü;
gerçek ağ modu yalnız D'yi ölçer (izin istemi ve elle/otomatik konum adımları
koşmaz — onlar başka sözleşmeler).

**Sonuç: 23/23, exit 0** (hazırlık 13 + IP 8 + Node kanıtı 2). İki düzeltme de
**40,2140089 / 28,91567** (ipwho.is; ölçümden önce alınan gerçek yanıtla
birebir), yer değişimi **0,0 m**, yön "ölçülmedi", ibre `display:none`, durum
"ağ (IP) · ipwho.is · az önce".

**Profil notu (ölçüldü):** kurulu uygulama (`C:\Program Files\VOTEX\Votex.exe`,
PID 13700) aynı WebView2 profilini tuttuğu için varsayılan veri klasörüyle açılan
debug ikilisinde CDP portu **60 s içinde hiç açılmadı** ("WebView2 açıldı ama
CDP hazır değil"). Ayrı `WEBVIEW2_USER_DATA_FOLDER` verilince CDP **ilk saniyede**
hazırdı ve tek sayfa hedefi `http://localhost:1420/` idi. Operatörün çalışan
uygulaması kapatılmadı; ölçümden sonra yalnız kendi açtığım pencere ve dev
sunucusu kapatıldı.

**Sınır:** gerçek ağ koşumu tek IP/tek gün örneğinde; aynı sonuç hem headless
Chromium'da hem gerçek WebView2 penceresinde alındı (23/23 + 23/23). IP servisi
şehir düzeyi verir, sağlayıcı değişirse koordinat değişebilir. Gerçek çift iki
AYRI şehir üretemediği için "15 m üstü gerçek IP hareketi" senaryosu bu makinede
ölçülemez — o boşluk sabitlenmiş çiftle kapatıldı, ikisinin toplamı sözleşmeyi
kapsar.

## `--real-ip` eklemesi sabitlenmiş koşumları bozmadı (2026-12-02)

**Soru:** `--real-ip` modu iki koşum betiğine sonradan eklendi. Sabitlenmiş yol
(izin istemi + A–E dört sözleşme) hâlâ aynı kontrolleri geçiyor mu?

**Koşumlar (aynı gün, kod değişikliğinden SONRA):**

| Koşum | Komut | Sonuç | Kanıt dosyası |
| --- | --- | --- | --- |
| Chromium, sabitlenmiş | `node scripts/e2e_net_location.mjs` | **36/36**, exit 0 | `internet-konum-olcum.json` (`mode:"pinned-ip"`) |
| WebView2, sabitlenmiş | `node scripts/e2e_net_location_webview.mjs --no-server` | **48/48**, exit 0 | `internet-konum-webview2.json` (`mode:"pinned-ip"`) |

WebView2 runtime **Edg/158.0.4370.45** (protokol 1.3), mod **launched**, ayrı
`WEBVIEW2_USER_DATA_FOLDER` (kurulu uygulamanın profili tutulmadı). Dağılım:
izin istemi **9/9** (durum `prompt` → `prompt`, çağrı kod 3 / **4 001 ms** — bu 4 s
sınırı istem yokluğunun kanıtı DEĞİL, 0.4.760 ölçümüne bakın; aynı sayfada
`getCurrentPosition` süresi koşumlar arası 4 001–4 012 ms), hazırlık 13/13, elle 9/9,
otomatik tur 5/5, taze 2/2, IP çifti 7/7, hüküm 3/3.

**Bir kerelik ortam sapması (dürüstçe):** ara bir koşumda izin istemi kanıtı
**46/48** verdi — izin durumu çağrı sırasında `prompt` → `granted` döndü (4 004 ms,
kod 3); dört sözleşme o koşumda da geçti ve pencere 12 s dinlendirilip yeniden
koşulunca aynı betik **48/48** verdi. Bunu ürün davranışı saymıyorum: tek koşumda
görülen, tazelenmiş pencerede yinelenmeyen bir durum. D sözleşmesi sabitlenmiş çiftte de aynı: 41,0082 →
41,0182, yön "ölçülmedi", ibre `display:none`, durum "ağ (IP) · ipwho.is · az
önce"; otomatik tur önbellekten AYNI damgayı aldı ("1 dk önce"), elle "Konumu
bul" yeni damga + yeni konum verdi. `--real-ip` dallanması bu adımların hiçbirine
dokunmuyor.

**Ölçülen koşum kusuru (ürün değil, koşum):** ilk deneme `izin istemi kanıtı`
adımında `{"code":-32000,"message":"Execution context was destroyed."}` ile
düştü — dev sunucusu ve pencere AYNI komutta ilk kez açıldığı için Vite'ın ilk
yüklemesi sayfayı yeniden yükledi. vite :1420 önceden ısıtılıp pencere sonra
açılınca aynı betik **48/48** verdi (sıra kuralı 0.4.754'tekiyle aynı).

### Gerçek ağ akışı tek yardımcıya indirildi

İki betikte kopyalanmış olan `--real-ip` akışı tek dosyaya taşındı:
`scripts/e2e_net_location_real_ip.mjs` — `preflightRealIp` (panelin KENDİ servis
zinciri), `realIpPairEvidence` (Node tarafı 15 m kapısı) ve `runRealIpFlow`
(ön kontrol → `window.__netProbe.realIp` → panel hazırlığı → `ipPair()` →
kanıt). İki betik artık yalnız `runRealIpFlow`u çağırır; tek fark panel hazırlığı
sınırı (Chromium 60 s, WebView2 90 s) ve o da parametredir. `e2e_net_location.mjs`
eski adları geriye dönük yeniden dışa aktarır; **sabitlenmiş yol (ağ katmanı
sabitlemesi, dört sözleşme) DEĞİŞMEDİ**.

**Ölçüm:** odaklı `e2e_net_location.test.js` **15** + `e2e_net_location_webview.test.js`
**13** = **28/28** (yeni 2 test: akış sırası ve "gerçek yanıt yoksa sayfaya hiçbir
şey yazmaz"), tam paket **5561 geçti / 63 atlandı** (448 dosya), `npm run build`
7,04 s, `git diff --check` temiz.

**Sınır:** sabitlenmiş koşumlar `Emulation.setGeolocationOverride` + ağ katmanı
sabitlemesiyle ölçüldü (gerçek GPS/Windows konumu değil). `--real-ip` yolu bu
turda YENİDEN KOŞTURULMADI — yalnız kod yolu sadeleşti; 0.4.753/0.4.754 gerçek
ağ kanıtları geçerliliğini korur, çünkü `runRealIpFlow` aynı adımları aynı sırayla
yapar (testle kilitli).

## Yayın (0.4.752)

- `npm run ship -- patch --title "Konum ölçümü gerçek WebView2 penceresinde de doğrulandı" -m …`
  (4 gerçek not): sürüm senkronu (0.4.751 → 0.4.752), tam test kapısı (**5551 geçti / 63 atlandı**,
  448 dosya), JS derlemesi (7,17 s), Rust ikilisi + `update_probe`, **2/2 kanal doğrulaması** ✅
  (C0–C7; ekranlar `Güncel (0.4.752)` ve `Güncelleme hazır · 0.4.751 → 0.4.752`).
- `Votex.exe`: 10:45, **11 931 136 bayt**, sha256 `e689ad1658417fa1…` (kaynakla birebir).
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.751 kopyalar için **SİSTEM → Güncelleme → Uygula**.

## Yayın (0.4.753)

- `npm run ship -- patch --title "IP çifti gerçek ağdan da ölçüldü" -m …` (3 gerçek not):
  sürüm senkronu (0.4.752 → 0.4.753), tam test kapısı (**5558 geçti / 63 atlandı**,
  448 dosya), JS derlemesi (7,25 s), Rust ikilisi (**6 dk 45 s**; `votex-elic.exe`
  **11 931 136 bayt**, sha256 `1e13a100946185ff…`), DTA arayüzü 0.4.753
  (51 dosya · 623,3 KB), **2/2 kanal doğrulaması** ✅ (C0–C7; ekranlar
  `Güncel (0.4.753)` ve `Güncelleme hazır · 0.4.752 → 0.4.753`).
- `Votex.exe`: 12:00, **11 931 136 bayt**, sha256 `1e13a100946185ff…` (kaynakla
  birebir); kaynak `f3768eacd5f5` · `cursor/legacy-dik-viewer-fixes` · KİRLİ · 66 dosya.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.752 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.

## Yayın (0.4.754)

- `npm run ship -- patch --title "Gerçek ağ IP çifti gerçek WebView2 penceresinde de ölçüldü" -m …`
  (3 gerçek not): sürüm senkronu (0.4.753 → 0.4.754), tam test kapısı (**5559 geçti /
  63 atlandı**, 448 dosya), JS derlemesi (7,09 s), Rust ikilisi (**6 dk 45 s**;
  `votex-elic.exe` **11 931 136 bayt**, sha256 `a17ead02345c1cdd…`), DTA arayüzü 0.4.754
  (51 dosya · 623,3 KB), **2/2 kanal doğrulaması** ✅ (C0–C7; ekranlar
  `Güncel (0.4.754)` ve `Güncelleme hazır · 0.4.753 → 0.4.754`).
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.753 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.

## İzin sırası ÖLÇÜLDÜ: 46/48 → kök neden bulundu ve düzeltildi (0.4.756)

**Soru:** 0.4.755'te bir ara koşum izin istemi kanıtında **46/48** verdi (izin
`prompt` → `granted`, 4 004 ms). Dört sözleşme bu sıraya bağlı mıydı?

**Cevap: EVET, bağlıydı — ölçüldü, sonra düzeltildi.** Üç koşum kanıtı:

| Koşum (WebView2 sabitlenmiş) | Başlangıç izni | Sonuç | Kanıt |
| --- | --- | --- | --- |
| Paylaşılan profil, arınmış sayfa | `prompt` | **52/2** — yalnız izin istemi kırmızı | `internet-konum-webview2.json` @10:33 |
| Paylaşılan profil, izin zaten verilmiş | `granted` | **52/7** — D kırıldı | aynı dosya @10:36 |
| Taze profil + taze sayfa + depo temiz | `prompt` | **53/53** | aynı dosya @10:45 |

Kırılan koşumda D sözleşmesi "yön: 1° K (kuzey) · hareket yönü · 87,6 km"
verdi — yani izin `granted` iken panel "📍 Konumu bul"a **gerçekten istek
yaptı** (`calls:1`) ve cihaz düzeltmesini depoya yazdı; sonraki `manual` adımı
başlığı bu eski düzeltmeyle hesapladı. Yani izin sırası dört ölçüme sızıyordu:
izin istemi adımı depoyu kirletiyordu.

**Düzeltme (üç kapı, hepsi ölçüm öncesi):**
1. **Taze sayfa** — koşum `Page.navigate` ile ölçüme temiz bellekten başlar;
   panelin bellekteki eski düzeltmesi taşınmaz.
2. **Taze WebView2 profili** — paylaşılan profilde izin `granted` kalıyor ve
   CDP `Browser.setPermission`/`Browser.resetPermissions` onu `prompt`a
   **indiremiyor** (ölçüldü: "izinler sıfırlandı" loglanırken sayfa `granted`
   okudu). Koşum artık `WEBVIEW2_USER_DATA_FOLDER=%TEMP%\votex-e2e-webview2-<pid>`
   ile başlar ve çıkışta siler.
3. **Doğrulanmış `prompt`** — `forcePermissionPrompt` (`e2e_panel_framing.mjs`)
   `setPermission(setting:"prompt")` + sayfadan okuma ile durumu doğrular;
   `prompt` değilse koşum **GEÇERSİZ** diyerek durur — yanlış dört ölçüm yazmaz.
   Sayfa `prepare()` ayrıca deponun eski düzeltmeden arınmış olduğunu kontrol eder.

Ayrıca "izin istemi gösterilmedi" hükmü artık **geçiş anını** kullanır
(`changeOffsetMs > settledOffsetMs` → istem çağrıyı engellemedi); geçiş anı
ölçülmezse eski kararsız hüküm korunur (uydurma "sonra" yok).

**Son sonuç (2026-12-02, 0.4.758 kodu; aynı komutlarla):** Chromium
`node scripts/e2e_net_location.mjs` → **37/37**, exit 0; WebView2
`node scripts/e2e_net_location_webview.mjs --no-server` (taze profil) →
**53/53**, exit 0 = izin istemi 9 · hazırlık 14 · elle 9 · otomatik 5 · elle B 2 ·
IP 7 (46) + dört sözleşme izin kapısı 4 + hüküm 3 (runtime Edg/158.0.4370.45).
İki koşum da `mode:"pinned-ip"`; dört sözleşme de izin `granted` iken koştu
(kapı 4/4). Otomatik tur `maximumAge=60000` ile önbellekten aynı damgayı aldı
(yaş ~61 s → "1 dk önce"); iki IP çiftinde yön oku çizilmedi.

**Yayın doğrulaması:** 0.4.755 kanalı `Güncel (0.4.755)`, `update_probe --json`
`updateAvailable:false` · `dtaUpdateAvailable:false`; kanal `Votex.exe` sha256
`bf2130d719c4c75c…` = yerel `target/release/votex.exe` sha256 → yayınlanan
artefakt yerel derlemeyle birebir.

## Dürüstlük iyileştirmeleri (0.4.757)

Sekiz madde uygulandı; **Tauri/WebView2 izin istemi (#1) ertelendi** — önce bu
makinede WebView2'nin istem gösterip göstermediği ölçülmeli.

| Madde | Uygulama | Kanıtlayan test |
| --- | --- | --- |
| Referans kökeni + yaş + belirsizlik, "referansı kaldır" | `gpsTransform.setGpsReference(gps, local, meta)` + `getGpsState().reference`; `gpsReferenceText`; CSV (`ui/main.js`) ve KML (`ui/ui/kmlExport.js`) aynı cümleyi yazar; SİSTEM panelinde `btn-netkonum-gpsref-clear` | `internetLocation.test.js` → "GPS referansı kökenini … yazar; meta yoksa uydurmaz"; panel → "GPS referansına aktar kökeni yazar; referansı kaldır geri alır" |
| Belirsizlik görünür (bölge dairesi) | `netLocationUncertainty` → IP `şehir düzeyi`, tarayıcı `±coords.accuracy`, elle `doğrulanmadı`; SVG `#netkonum-area` daire YALNIZ gösterge (`NET_AREA_SYMBOL_NOTE`: "daire = bölge göstergesi, ölçekli değil") | "belirsizlik görünür: IP şehir, tarayıcı ±, elle doğrulanmadı (daire ölçekli değil)" (panel) + "belirsizlik görünür: …" (modül) |
| Elle koordinat kaynağı + ağ ile sapma | `NET_SOURCES` → `manual` "Elle girdi"; `manualFix` (`operatör girdisi — doğrulanmadı`); `manualGapText` → `elle ↔ ağ: 7,4 km ayrı` / `uyuşuyor` | panel → "elle girdi kaydedilir: DOĞRULANMADI, ağ ile sapma satırı yazılır" + "boş elle girdi 0,0 üretmez"; modül → "elle girdi DOĞRULANMADI…" + "elle girdi ile ağ konumu arasındaki mesafe…" |
| Çevrimdışı anında dürüst düşüş + turun durması | `fetchInternetLocation({online:false})` hiç istek atmadan `NET_OFFLINE_REASON` döner; `NET_AUTO_STOP_AFTER_FAILURES`=3 sonrası `autoStopped` + `netAutoStopStatus` ("3 kez denendi, durduruldu — elle yenileyin"); `offline`/`online` olayları turu durdurur/başlatır | panel → "ağ yokken ANINDA dürüst düşer…" + "otomatik tur üst üste 3 hatadan sonra durur…"; modül → "ağ yokken istek HİÇ başlatılmaz…" + "otomatik tur durunca…" |
| Gizliyken tur durur, görünürken yaş tazelenir | `visibilitychange` → `stopTimer`/`startTimer` + `render(currentModel())`; `startTimer` gizliyken tur KURMAZ | panel → "panel gizliyken otomatik tur durur, görünür olunca yaş etiketi tazelenir" |
| Ekran okuyucu duyurusu + yön gülü etiketi | `#netkonum-status` `role="status" aria-live="polite"`, `#netkonum-heading`/`#netkonum-uncertainty` `aria-live`; SVG `#netkonum-dial` `aria-label="yön gülü — yön …"` | panel → "durum ve yön satırları ekran okuyucuya duyurulur" |
| Depo sürümü + okuma geçişi | `NET_STATE_VERSION`=2; `migrateState` v1→v2 (`settings.manual` varsayılan `null`), sürümsüz düz kayıt korunur; `normaliseState` sürüm 2 yazar | modül → "v1 kaydını v2'ye taşır…", "sürüm alanı olmayan düz kaydı da taşır", "v2 kaydındaki elle girdiyi korur", "durum normalizasyonu …" (sürüm 2) |
| OSM + kopyala | `osmUrl(point)` (`mlat/mlon` + `#map=z/lat/lon`), `netLocationCopyText` (koordinat · yer · kaynak · yaş · ESKİ); düğmeler konum/hedef yokken KAPALI | panel → "konumu ve hedefi OSM'de açar, koordinatı kaynağıyla kopyalar" + "konum yokken OSM/kopyala/GPS düğmeleri kapalıdır"; modül → "OSM bağlantısı ve kopya satırı…" |

**Doğrulama:** odaklı testler **86/86** (`internetLocation` 59 + panel 27); tam paket
**5587 geçti / 63 atlandı** (467 dosya) · `npm run build` exit 0 (`✓ built in 6,68 s`) ·
`git diff --check` temiz (exit 0) · Chromium e2e (`node scripts/e2e_net_location.mjs`)
**37/37**, exit 0, `mode:"pinned-ip"` · **WebView2 e2e**
(`node scripts/e2e_net_location_webview.mjs --no-server`, taze profil) **53/53**,
exit 0 (`mode:"pinned-ip"`, Edg/158.0.4370.45) — ayrıntı "Gerçek WebView2
koşumu" bölümünde.

**Sınırlar:** bölge dairesi **ölçekli değildir** (harita ölçeği yok — sembolik gösterge, etikette
yazılı); depo geçişi Chromium `localStorage`ında ölçüldü. İzin istemi (#1) 0.4.760'ta
ayrı ölçüldü: bu makinede WebView2 **istem göstermiyor**, izin `prompt`ken istek
etkileşimsiz konumla dönüp izin `granted` oluyor (sessiz izin; ayrıntı aşağıda).
Windows'un kendi konum servisi/diyaloğu sistem politikasına bağlıdır — bu ölçüm onu
kapsamaz.

## Yayın (0.4.761)

`npm run ship -- patch` (setup ÜRETİLMEDİ). İki kanal (depo + `modules/dft_packager/dist/UpdatePackage`)
doğrulandı: manifest sürümü **0.4.761**, notlar birebir, `Votex.exe` bu turun derlemesi
(**`cf33d85616e750b4…`**). Ekran: 0.4.761 kurulumu "Güncel", 0.4.760 kurulumu
"Güncelleme hazır · 0.4.760 → 0.4.761". Kapılar: `npm run test:js` **5 621 geçti · 63 atlandı**,
Rust `geo_permission` **5/5**, `npm run build` exit 0, `cargo check` exit 0, `git diff --check` temiz.

## #1 uygulandı — izin kararı artık uygulamada (0.4.761)

**Önce (0.4.760 ölçümü):** işleyici yokken WebView2 izin istemi GÖSTERMİYOR,
`prompt` durumundaki istek 25,7–27,5 s'de etkileşimsiz konumla dönüp izni
`granted` yapıyordu; panel de masaüstünde `prompt` görünce isteği hiç
başlatmıyordu. İki davranış da bu sürümde kaldırıldı.

**Mekanizma**

- `src-tauri/src/geo_permission.rs`: ana pencerede WebView2 `PermissionRequested`
  olayı yakalanır (yalnız `KIND_GEOLOCATION = 3`), `ICoreWebView2PermissionRequestedEventArgs2`
  üzerinden `SetHandled(true)` ile **tarayıcının kendi istemi bastırılır**,
  `GetDeferral()` ile istek askıya alınır. Arayüze `geo-permission-request {id, kind}`
  yayılır; `respond_geo_permission {id, allow}` komutu kararı UI iş parçacığında
  `SetState(ALLOW/DENY)` + `Complete` ile WebView2'ye yazar ve
  `geo-permission-resolved` yayar. Yanıtsız istek `GEO_PERMISSION_TTL_MS` = 120 s
  sonra DENY ile kapatılır (deferral sızmaz).
- `ui/konum/geoPermissionPrompt.js`: uygulamanın kendi istemi
  (`#netkonum-perm-ask` · "İzin ver" `#netkonum-perm-allow` / "Engelle"
  `#netkonum-perm-deny`); panel bunu masaüstünde bağlar ve `destroy()` söker.
- `ui/konum/internetLocation.js`: masaüstünde `prompt` artık isteği **BAŞLATIR**
  (eski "izin isteyemez" erken dönüşü kaldırıldı); bekleme
  `NET_DESKTOP_PROMPT_WAIT_MS` = 60 s, guard +1,5 s.

**Sonra — gerçek WebView2 ölçümü** (`npm run test:e2e:net-location-webview-apppermission
-- --no-server --mode=…`; taze profil, Edg/158.0.4370.45):

| Mod | Girdi | Ölçülen | İzin (sonra) | Hüküm |
| --- | --- | --- | --- | --- |
| `pending` | **hiç yok** | uygulama istemi görünür · istek **12 s askıda** (4 s ve 12 s'de yanıtsız) | `prompt` | sessiz izin YOK |
| `allow` | istemde "İzin ver" | konum **6 067 ms** | `granted` | karar uygulandı |
| `deny` | istemde "Engelle" | kod 1 · **5 ms** | `denied` | karar uygulandı |

Kanıt dosyaları: `reports/konum/internet-konum-webview2-uygulama-izni-pending.json`,
`…-allow.json`, `…-deny.json`. Tarayıcı istemi yanıtlanana kadar izin `prompt`
kaldı ve hiçbir sessiz konum gelmedi; istem yalnız uygulamanın DOM'unda göründü
(metin CDP ile okundu: "VOTEX konum izni istiyor") — 0.4.760'taki örtülü
`PrintWindow` sınırı bu istem için geçerli değil, çünkü istem artık uygulama
sayfasının bir düğümü.

**Testler:** Rust `geo_permission` **5** (`cargo test --lib geo_permission`) ·
`geoPermissionPrompt.test.js` **8** · e2e hüküm
`e2e_net_location_webview_apppermission.test.js` **9** · `ui/konum` **134** ·
tam kapı **5 621 geçti · 63 atlandı**. Panelin kendi "Konumu bul" akışının
isteği başlattığı birim testle ölçülür ("masaüstünde izin 'prompt' ise isteği
BAŞLATIR"); e2e isteği doğrudan `getCurrentPosition` ile sürer.

**Kalan sınırlar (dürüstçe):** uygulama istemi yanıtsız kalırsa panel 60 s sonra
"izin istemi yanıtsız kaldı" der, Rust isteği 120 s'de DENY ile kapatır —
operatör bu pencerede yanıtlamazsa konum gelmez (sessiz izin geri gelmez).
Çok eski WebView2 runtime'larında (`EventArgs2` yok) `Handled` kurulamaz; o
durumda istek askıda kalır, sessiz izin verilmez.

## Yayın (0.4.760)

`npm run ship -- patch` (setup ÜRETİLMEDİ). İki kanal (depo + `modules/dft_packager/dist/UpdatePackage`)
doğrulandı: manifest sürümü **0.4.760**, notlar birebir, `Votex.exe` bu turun
derlemesi (**`cbced744a8f88599…`**). Ekran: 0.4.760 kurulumu "Güncel", 0.4.759
kurulumu "Güncelleme hazır · 0.4.759 → 0.4.760".

| Kapı | Sonuç |
| --- | --- |
| `npm run test:js` | **5 604 geçti** · 63 atlandı (449 dosya) |
| Odaklı (`e2e_net_location_webview_prompt` + `e2e_net_location_webview`) | **34/34** |
| `npm run build` | exit 0 (`✓ built in 7,1 s`) |
| `node --check` (yeni betik) | exit 0 |
| `git diff --check` | temiz |

Bu turda **ürün kodu değişmedi**: yeni ölçüm betiği + 15 test + 3 kanıt JSON'u +
rapor/AGENTS notları. #1 (Tauri `PermissionRequested`) uygulanmadı.

## WebView2 izin istemi ölçümü — istem gösterilmiyor, sessiz izin (0.4.760)

**Soru (#1):** Uygulama `PermissionRequested` işleyicisi kaydetmezken WebView2,
tarayıcı konumu için izin istemi **gösteriyor mu**?

**Yöntem** (`npm run test:e2e:net-location-webview-prompt -- --no-server` → yeni
`scripts/e2e_net_location_webview_prompt.mjs`): taze profilli gerçek WebView2
penceresi (Edg/158.0.4370.45), sayfada `getCurrentPosition` **90 s** zaman aşımıyla
başlatılır ve **hiçbir girdi verilmez**. Üç kanal:

1. **davranış** — izin öncesi/sonrası durum ve isteğin nasıl döndüğü (birincil),
2. **görsel** — pencerenin KENDİ yüzeyi `PrintWindow` + Windows OCR; istem yeni
   satır/sözcük bırakır mı,
3. **pencere dürümü** — Win32 üst/alt pencereler; yeni görünür pencere.

| Koşum | İzin (önce) | İstek sonucu | İzin (sonra) | Hüküm |
| --- | --- | --- | --- | --- |
| `--permission=prompt` | `prompt` | **konum · 27 476 ms** (etkileşimsiz) | `granted` | istem GÖSTERİLMEDİ — sessiz izin |
| `--permission=prompt` (yineleme) | `prompt` | konum · 25 680 ms | `granted` | aynı |
| `--permission=none` (CDP'ye dokunmadan) | `prompt` | konum · 9 911 ms (yineleme 8 861 ms) | `granted` | aynı — sonuç CDP ayarından değil |
| `--permission=denied` (kontrol) | `denied` | **kod 1 · 0 ms** | `denied` | kontrol: ret gerçekten uygulanıyor |

Ölçüm dosyaları: `reports/konum/internet-konum-webview2-izin-istemi.json`,
`…-ret-kontrol.json`, `…-dokunulmamis.json`.

**Sonuç:** Bu makinede WebView2 tarayıcı konumu için **izin istemi göstermiyor**;
`prompt` durumundaki istek kullanıcı etkileşimi olmadan konumla dönüyor ve izin
`granted`a geçiyor (Windows konum izni etkin olduğu için Edge/WebView2 varsayılanı
sessiz izin). Ret kontrolü kod 1 ile **anında** döndüğü için izin katmanı gerçekten
uygulanıyor — yani sessiz izin, izin katmanının atlanması değil.

**#1 için anlamı:** Tauri `PermissionRequested` işleyicisi konumu *açmak* için gerekli
değil (zaten sessizce veriliyor); yalnızca izin kararını uygulamanın kendi istemiyle
**değiştirmek/kaydetmek** için gerekir. Panel ise masaüstünde `prompt` görünce isteği
hiç başlatmıyor (`desktop` kısa yolu "izin isteyemez" diyor) — bu ölçüm o varsayımın
bu makinede geçerli olmadığını gösteriyor; kodu değiştirmek ayrı bir karardır (bu
turda yapılmadı).

**Görsel kanal sınırı:** `PrintWindow` bu koşumlarda uygulama penceresini okunabilir
çizmedi (OCR 0 satır; pencere örtülüyken WebView2 yüzeyi boş) — istem yokluğu
**piksellerle** değil davranışla kanıtlandı. Araç, içerik okunabildiğinde çalışıyor
(kurulu uygulama penceresinde OCR uygulama metnini okudu); içerik görünmezse hüküm
kurulmuyor. Ret kontrolündeki `windowChange:true` ilgisiz bir pencere değişimidir
(izin reddi 0 ms'de döndüğü için istem olamaz) — içerik okunamazken pencere dürümü
tek başına zayıf kanıttır.

**Önceki kanıtın düzeltmesi:** 0.4.756'daki "çağrı kod 3 · 4 006 ms → istem
gösterilmedi" hükmü, aynı hatanın konum çözümü 4 s'yi aştığında da oluşması nedeniyle
istemin yokluğunu kanıtlamıyordu; bu tur uzun zaman aşımıyla gerçek davranışı ölçtü.

**Kapı:** yeni `scripts/e2e_net_location_webview_prompt.test.js` (15 test) + mevcut
WebView2 koşum testleri (19) = **34/34**.

## Yayın (0.4.759)

- `npm run ship -- patch --title "Konum paneli gerçek WebView2 penceresinde taze
  profille yeniden doğrulandı" -m …` (3 gerçek not): sürüm senkronu
  (0.4.758 → 0.4.759), tam test kapısı (**5589 geçti / 63 atlandı**, 448 dosya),
  JS derlemesi (5,86 s), Rust ikilisi (`release` **4 dk 50 s**), setup arşivi
  penceresi (**kalan 19 dosya · 3,6 GB · plan dışı 0**), **2/2 kanal doğrulaması** ✅
  (ekranlar `Güncel (0.4.759)` ve `Güncelleme hazır · 0.4.758 → 0.4.759`).
- `Votex.exe`: 16:09, **11 935 232 bayt**, sha256 `b6d873947c26b008…` — kök,
  `target/release/votex.exe` ve kanal kopyası aynı dosya.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.758 kopyalar için **SİSTEM →
  Güncelleme → Uygula**.
- `manifest.json` · `CHANGELOG.md` · `package.json` **0.4.759** (kanal manifesti 4 not
  satırıyla).

## Gerçek WebView2 koşumu — taze profil (0.4.759 ölçümü)

**Soru:** 0.4.758 kodunun dört sözleşmesi gerçek masaüstü WebView2 penceresinde de
geçerli mi?

**Yöntem:** `npm run dev:vite` (önce hazır), sonra
`node scripts/e2e_net_location_webview.mjs --no-server`; uygulama
`target/debug/votex.exe` + `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`
ile açıldı, **ayrı `WEBVIEW2_USER_DATA_FOLDER`** (taze profil) verildi ve koşum çıkışta
profili sildi. Runtime **Edg/158.0.4370.45**, protokol 1.3. Ölçüm dosyası
`reports/konum/internet-konum-webview2.json`.

| Adım | Ölçülen |
| --- | --- |
| İzin istemi (verilmeden) | `prompt` → çağrı kod 3 · 4 006 ms · izin `prompt` kaldı — 4 s sınırı (istem yokluğu kanıtı değil; 0.4.760 ölçümü) |
| Panel hazırlığı | 14/14 · düğme markup'ta KAPALI, bağlanınca açılır |
| Elle "Konumu bul" | 9/9 · `maximumAge=0` · damga = `position.timestamp` (fark 0 ms) · teslim−damga 559 ms |
| Otomatik tur (1 dk) | 5/5 · **`maximumAge=60000`** · önbellekten AYNI damga (yaş ~61 s → "1 dk önce") |
| Elle "Konumu bul" (B) | 2/2 · `maximumAge=0` · yeni damga + yeni konum (41,0182) |
| İki IP düzeltmesi | 7/7 · 41,0082 → 41,0182 · yön oku ÇİZİLMEZ · ibre `display:none` |
| Dört sözleşme izin kapısı | 4/4 (`granted`) |
| Hüküm | 3/3 (istem gösterilmedi · durum satırı kaynağı bir kez) |

**Toplam: 53/53, exit 0** (Chromium aynı kodla 37/37).

**İlk deneme 52/53'tü — neden ve düzeltme (probe yarışı, ürün değil):** otomatik tur
adımı "tohumdan sonraki ilk çağrı"yı bekliyordu; tohum çağrısı geç kayıtlandığında o çağrı
otomatik tur sanıldı (`maximumAge=0`, 33,8 s) ve kırmızı yandı. Adım artık otomatik turu
KENDİ sınırından tanır (`maximumAge === 60000`, `scripts/e2e_net_location_page.js`); dört
sözleşme ve panel değişmedi. Yeniden koşum: Chromium **37/37**, WebView2 **53/53**.

**Sınır:** uygulama penceresi koşum tarafından açılıp kapatıldı; operatörün çalışan kopyası
kapatılmadı. Vite dev sunucusu önce ayrı başlatıldı (sıra: önce sunucu, sonra pencere).
Ölçüm tek masaüstü/tek gün örneğidir (sabitlenmiş çift); iki ayrı şehir üretilemediği için
büyük sıçrama senaryosu koşmadı.

## Yayın (0.4.757)

- `npm run ship -- patch --title "Konum dürüstlüğü: referans kökeni + belirsizlik bölgesi +
  elle girdi/çevrimdışı durum" -m …` (3 gerçek not): sürüm senkronu (0.4.756 → 0.4.757),
  tam test kapısı (**5587 geçti / 63 atlandı**, 467 dosya), JS derlemesi (6,90 s),
  Rust ikilisi + `update_probe`, **2/2 kanal doğrulaması** ✅ (C0–C7; ekran
  `Güncelleme hazır · 0.4.756 → 0.4.757`).
- `Votex.exe`: **11 935 232 bayt**, sha256 `b15d57ee4b6884db…` (kaynakla birebir);
  kök `Votex.exe` sha256 **aynı** → kanal artefaktı yerel derlemeyle birebir.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.756 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.
- `update_probe --dir D:\votex_Artemis`: `✅ ekran bu kanalı doğru okuyor`,
  `Güncel (0.4.757)`.

## Yayın (0.4.756)

- `npm run ship -- patch --title "İzin sırası dört sözleşmeye sızıyordu — taze
  profil/sayfa + doğrulanmış prompt" -m …` (3 gerçek not): sürüm senkronu
  (0.4.755 → 0.4.756), tam test kapısı (**5567 geçti / 63 atlandı**, 448 dosya),
  JS derlemesi (7,27 s), Rust ikilisi (`dev` 38,77 s + `release` 6 dk 20 s +
  `update_probe` 4 dk 16 s), DTA arayüzü 0.4.756 (51 dosya · 623,3 KB),
  **2/2 kanal doğrulaması** ✅ (C0–C7; ekranlar `Güncel (0.4.756)` ve
  `Güncelleme hazır · 0.4.755 → 0.4.756`).
- `Votex.exe`: **11 931 136 bayt**, sha256 `4a41b5a7128dd9cc…` (kaynakla birebir);
  kök `Votex.exe` sha256 **aynı** → kanal artefaktı yerel derlemeyle birebir.
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.755 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.
- `update_probe --dir D:\votex_Artemis`: `Güncel (0.4.756)`,
  `updateAvailable:false`, `dtaUpdateAvailable:false`.

## Yayın (0.4.755)

- `npm run ship -- patch --title "Sabitlenmiş koşumlar --real-ip sonrası yeniden ölçüldü; gerçek ağ akışı tek yardımcıda" -m …`
  (4 gerçek not): sürüm senkronu (0.4.754 → 0.4.755), tam test kapısı (**5561 geçti /
  63 atlandı**, 448 dosya), JS derlemesi (7,09 s), Rust ikilisi + `update_probe`,
  **2/2 kanal doğrulaması** ✅ (C0–C7; ekranlar `Güncel (0.4.755)` ve
  `Güncelleme hazır · 0.4.754 → 0.4.755`).
- `Votex.exe`: **11 931 136 bayt**, sha256 `bf2130d719c4c75c…` (kaynakla birebir);
  `votex-elic.exe` 11,4 MB, aynı hash. DTA arayüzü 0.4.755 (51 dosya · 623,3 KB).
- `--no-setup`: setup ÜRETİLMEDİ; kurulu 0.4.754 kopyalar için **SİSTEM → Güncelleme
  → Uygula**.

## Sınırlar

- IP konumu aynı şehirde sabit kalır: hareket yönü çoğu masaüstünde boş döner —
  doğru sonuç "yön: ölçülmedi"dir; hedef girilmesi önerilir.
- Masaüstü WebView'de tarayıcı konumu izni artık UYGULAMANIN istemindedir (#1,
  0.4.761): izin `prompt`ken istek askıya alınır ve operatör yanıtlayana kadar
  yanıtsız kalır; `denied` ise otomatik kaynak IP'ye düşer ve iki sebebi birlikte
  yazar. (0.4.760'ın "istem yok, sessiz izin" ölçümü bu sürümde GEÇERSİZ.)
- Ücretsiz servislerin kota/rate limitleri vardır; yedek sırası bu yüzden var.
- Tarayıcı/OS konumu sokak düzeyinde olabilir; bu bir ölçüm değil, servis beyanıdır.
- IP çifti gerçek ağdan 2026-12-02'de ölçüldü: iki düzeltme de aynı gerçek
  koordinatta (0,0 m), yön oku yok — headless Chromium **ve** gerçek WebView2
  penceresinde 23/23. Tek IP/tek gün örneğidir; gerçek ağ iki ayrı şehir
  üretmediği için büyük sıçrama senaryosu sabitlenmiş çiftle sınanır.
