# Mekânsal kapı — kanıt kütlesi kuralı, 4 kayıt × 4 hücre boyu

Tarih: 2026-11-06 · ölçüm yeri: çalışan uygulama (vite :1420, tarayıcı önizlemesi, üretim fonksiyonları)
Kayıtlar: `%APPDATA%\Votex\recordings` (dört dolu kayıt)

Bu rapor tespitlerin **kanıt olup olmadığını** ölçer; hiçbir satırda metre/pusula/konum iddiası yoktur.
Konum kapısı dört kayıtta da reddettiği için ızgara **sıra ızgarasıdır**, operatör metrajı yalnız EN/BOY
oranını verir.

## Sorun (önceki ölçüm)

Kaba hücre boylarında karıştırılmış kontrol, tespit **sayısı** olarak gerçeği geçiyordu
(16 koşumun 5'inde). Sebep kapının zayıflığı değil, **ölçünün kendisi**: aynı değerler
karıştırıldığında anomali serpişir (çok sayıda küçük küme), gerçek veride ise birleşir
(az sayıda büyük küme). Ölçüldü (aynı dört kayıt, 0,25 m):

| kayıt | gerçek tespit | gerçek kaplanan hücre | kontrol tespit | kontrol kaplanan hücre |
|---|---|---|---|---|
| 143212 | 7 | 86 | 10 | 24 |
| 093154 | 13 | 325 | 23 | 121 |

Yani sayı karşılaştırması kaba ızgarada yanlı bir ölçüdür: gerçek anomali tek bir büyük bölge
olarak sayılırken, kontrolün aynı büyüklükteki gürültüsü çok sayıda küçük bölge olarak sayılıyor.

## Kural

**İddianın ölçüsü tespit sayısı değil, ÖLÇÜLEN AYAK İZİDİR (kanıt kütlesi).**

- Tek kaynak `structureTiers.claimsAreaCells(detections)` → tespitlerin `area` (hücre) toplamı.
- `liveAnalysis.analyzeLiveCells` çıktısı `claimedArea` alanını taşır; canlı analiz künyesi ve
  karşılaştırma buradan okur (panel kendi toplamını hesaplamaz).
- Mevcut küme komşuluğu kapısı (`MIN_CLUSTER_COHESION` = 0,5) **değişmedi**; kural onun yerine
  geçmiyor, "ne kadar kanıt" sorusunu sayıdan ayırıyor.
- Kural ölçümle sınandı; alternatifler (komşuluk oranı ≥ 0,2/0,35/0,5, alan ≥ 2/≥ 3 hücre,
  ≤1 hücre boşlukla bölge birleştirme) 0,25 m'de kontrolü gerçeğin altına indirmedi — hepsi
  gerçek tespitleri de sildi (prob: `scripts/spatialGateProbe.test.js`). Bu yüzden tek bir yeni
  eşik uydurulmadı; ölçü değiştirildi.

## Ölçüm (çalışan uygulama, 16 koşum)

Canlı yol (`analyzeLiveCells`, hassasiyet %50) — gerçek / karıştırılmış kontrol:

| kayıt | hücre (m) | hücre | tespit R/C | kanıt kütlesi R/C (hücre) | sayı ters mi? |
|---|---|---|---|---|---|
| 151510 | 0,115 | 6 912 | 2 / 2 | 5 / 2 | eşit |
| 151510 | 0,25 | 1 936 | 1 / 0 | 4 / 0 | — |
| 151510 | 0,5 | 484 | 1 / 0 | 3 / 0 | — |
| 151510 | 0,917 | 144 | 0 / 0 | 0 / 0 | — |
| 143212 | 0,115 | 5 757 | 56 / 19 | 132 / 35 | — |
| 143212 | 0,25 | 1 936 | 7 / 10 | 86 / 24 | **evet** |
| 143212 | 0,5 | 484 | 2 / 5 | 21 / 9 | **evet** |
| 143212 | 0,917 | 144 | 2 / 2 | 9 / 4 | eşit |
| 093154 | 0,115 | 6 912 | 76 / 40 | 521 / 75 | — |
| 093154 | 0,25 | 1 936 | 13 / 23 | 325 / 121 | **evet** |
| 093154 | 0,5 | 484 | 9 / 12 | 94 / 41 | **evet** |
| 093154 | 0,917 | 144 | 4 / 1 | 28 / 3 | — |
| 161306 | 0,115 | 2 764 | 21 / 0 | 36 / 0 | — |
| 161306 | 0,25 | 1 780 | 5 / 4 | 48 / 11 | — |
| 161306 | 0,5 | 484 | 5 / 6 | 27 / 13 | **evet** |
| 161306 | 0,917 | 144 | 2 / 0 | 8 / 0 | — |

## Hükümler

1. **Kanıt kütlesi kuralı hedefi tutuyor: 16/16 koşumda kontrol gerçeği GEÇMİYOR**
   (0 üstün, 1 eşit, 15 altında). Kaba ızgaradaki inversiyon kapanıyor.
2. **Sayı ise 4/16 koşumda hâlâ ters** (143212 ve 093154, 0,25 ve 0,5 m). Bu gizlenmiyor: sayı
   kaba ızgarada gerçek birleşmesinden dolayı yanlıdır; sayıyı "düzeltmek" gerçek tespitleri
   silmek olurdu (ölçülen alternatiflerin hepsi bunu yaptı).
3. **Kapı yerinde:** küme komşuluğu kapısı (`MIN_CLUSTER_COHESION` = 0,5) her iki yolda da
   yürürlükte ve eşiğin altında tespit üretilmiyor.
4. **Legacy kapsam dışı:** LEGACY3DMAG Rust motorunda (`legacy_mag_json::analyze::extract_blobs`)
   çalışır, JS `structureTiers` orada çağrılmaz; bu tablodaki hiçbir sayı legacy için okunamaz.

## Görsel kontrol (dar pencere, 380 px genişlik)

Metin kırpılması gerçek DOM'da ölçüldü (`scrollWidth == clientWidth`, sayfa yatay taşma yok):

| yüzey | yazılan metin | kutu (px) | ölçüm |
|---|---|---|---|
| CANLI analiz künyesi (`#live-analysis-note`) | `analiz: 2304 hücre · %50 · 1.75σ · 1 metal · kanıt 21 hücre · derinlik 0.6–0.6 m (birim modeli)` | 278 × 22 | `scrollW 278 = clientW 278` — iki satıra sarıyor (yazı 8,17 px), `scrollH 22 = clientH 22`, kırpma yok |
| HİBRİT obje satırı 1 (`.obj-row`) | `1 · METAL · 0.9 × 0.6 m · 0.6 m derinlik · kanıt 7 hücre · metal · %72 güven` | 302 × 31 | `scrollW 302 = clientW 302` — iki satıra sarıyor, `scrollH 31 = clientH 31` |
| HİBRİT obje satırı 2 | `2 · ODA · 3.4 × 2.2 m · 2.1 m derinlik · kanıt 42 hücre · simetri %81 · %55 güven` | 302 × 31 | aynı, sarıyor |
| HİBRİT obje satırı 3 | `3 · TÜNEL · 5.1 × 1.1 m · 1.4 m derinlik · kanıt 18 hücre · tünel · %48 güven` | 302 × 31 | aynı, sarıyor |

Sayfa: `clientW 363 = scrollW 363` (dikey kaydırma çubuğu payı), yatay kaydırma yok. Görseller:
`canli-kunye-380.png`, `hibrit-satirlar-380.png`. Sınır: bu kontrol metin yerleşimi içindir — metinler üretim
biçimlendiricileriyle basıldı, tam analiz akışı arayüzden koşturulmadı.

## Uçtan uca koşum (gerçek kayıt, dar pencere)

Gerçek kayıt `cihaz-ble-20261021-145804-380.bin` (155 688 bayt · 3 280 satır) panele ÜRETİM yolundan
girdi: `session_recording_library` + `load_session_recording` köprü komutları taklit edildi, yükleme
panelin kendi **son kayıttan yükle** düğmesiyle, oynatma **▶** ve analiz **▶ Analiz et** düğmesiyle koştu.

| adım | ölçülen |
|---|---|
| yükleme | `cihaz-ble-20261021-145804-380.bin · 152 KB · konum yok — çift eğim/yönelim (CV %4,1 · salınım 14,57 m)` |
| oynatma | `oynatma: 68/3280 ölçüm` → sonra `canlı: …` (3 280 ölçüm bitti) |
| analiz | `analiz: 2946 hücre · %50 · 1.75σ · 32 metal · kanıt 34 hücre · derinlik 2.6–3.6 m (birim modeli)` · listede 32 satır |
| tutarlılık | künyedeki `kanıt 34 hücre` = satırlardaki `kanıt N hücre` toplamı **34** (32 satırın 32'si alan taşıyor) |

Künye kırpılması (aynı oturum, `scrollWidth == clientWidth`):

| viewport | künye kutusu | satır | metin | ölçüm |
|---|---|---|---|---|
| 380 px | 278 × 22 px | 2 | 156 karakter (eş zamanlı tazeleme eki `veri değişti …` dahil) | `scrollW 278 = clientW 278` · `scrollH 22 = clientH 22` · kırpma yok |
| 320 px | 218 × 22 px | 2 | 96 karakter | `scrollW 218 = clientW 218` · `scrollH 22 = clientH 22` · kırpma yok |

Görsel: `canli-kunye-e2e-320.png` — kare çekildiği anda eş zamanlı tazeleme künyeyi yeniden yazmıştı
(`3147 hücre · 19 metal · kanıt 29 hücre`), yani görseldeki sayılar tablodaki oturumla aynı değil; ölçülen
özellik (2 satır, taşma yok) her iki metinde de aynı. **Sayfa düzeyinde sınır**: 320 px'te belge yatay taşıyor
(`clientWidth 303` · `scrollWidth 316`); bu taşma künyeden gelmiyor (kutu sağ ucu 259 px) — sayfanın
genel dar düzeninden. 380 px'te sayfa taşmıyor (363 = 363).

## Cihaz duruşu (sanal prob) — ayrı ölçüm

Şikâyet: "cihazın duruşu ters olarak gösteriyor". Önce kayıt ölçüldü: `cihaz-ble-20261021-145804-380.bin`
(3 280 satır) yerçekimi üçlüsü `#1/#2/#3`, |g| ort 1044,5 (847,8–1324,2).

| kanal | ort | sd | okuma |
|---|---|---|---|
| #1 | 18,3 | 89,7 | düzlem dışı, küçük |
| #2 | 870,6 | 152,0 | duruş düzlemi |
| #3 | 513,4 | 199,2 | duruş düzlemi |

Eski kod bu üçlüden yalnız `pitchDeg = atan2(#3, #2)` üretip `group.rotation.set(pitchRad, −headingRad, rollRad)`
ile uyguluyordu; yani duruş ölçülen düzlemde değil X ekseninde dönüyordu. Yeni yol yerçekimi yönüne hizalanır
(`gravitySceneVector` + `applyProbeStance`, `setFromUnitVectors`; prob ucu ekseni (0, −1, 0)).

Çalışan uygulamada ölçülen (vite :1420, gerçek kayıt, panelin üretim oynatma yolu):

| büyüklük | değer |
|---|---|
| monitör `ch-val-1..3` | −17 / 921 / 485 |
| beklenen sahne yönü (`gravitySceneVector`) | (−0,0163, −0,4659, 0,8847) |
| prob uç yönü (dünya matrisi) | (−0,0163, −0,4659, 0,8847) |
| **dot (prob ↔ ölçüm)** | **1,00000** |
| eski Euler yolu, aynı satır | (0, −0,8848, −0,4659) → dot 0,00 = **90,0° sapma** |
| eski yol, son satır (−7 / 1026 / 186) | **90,0° sapma** |

Yani eski gösterim ölçülen eğimi 90° yanlış eksende basıyordu; yeni gösterim ölçümle birebir aynı. Ölçüm yoksa
(üçlü okunamazsa) duruş yazılmaz: prob nötr durur, `stance.measured = false` olur — uydurma yön yok. Dönüş
(heading yaw) proba uygulanmaz; yalnız radar dilimini sürer.

Sınır: ölçüm prob GEOMETRİSİNİN yerçekimine hizalandığını gösterir; sensörün gövdedeki montaj yönü ayrı bir
varsayımdır (x→sahne x · y→sahne z · z→sahne −y eşlemesi, sonda ekseni #2/#3 "eğim" adıyla uyumlu seçildi).
Kod ölçümü: `ui/live/__tests__/probeRadarView.test.js` 10 test, odaklı koşum 72/72, `npm run build` temiz.

## Sınırlar

- Kontrol yalnız **değerleri karıştırır**; hücre geometrisi ve doluluk iki tarafta aynıdır.
- Tek metraj çerçevesi (11 × 6,3 m) ve tek konum kaynağı (sıra ızgarası kullanıldı; konum kanalı
  olan kayıtta ızgara başka türlü kurulur, sayılar yeniden ölçülmelidir).
- `151510 · 0,917 m` satırında iki taraf da 0 tespit — o boyda karşılaştırma yapılamaz (nesne
  hücreden küçük).
- Ölçüm tarayıcı önizlemesinde koştu; Rust/legacy hattı ve 3B sahnenin görsel doğruluğu kapsam dışı.
