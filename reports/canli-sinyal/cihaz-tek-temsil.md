# CİHAZ tek temsil — gerçek render kanıtı (5 Aralık 2026)

Operatör şikâyeti görseldi: **"2 ayrı cihaz gösterimi var, gerçek cihaz nerede ve
cihaz hep sol tarafta."** 0.4.796 düzeltmesi (prob + radar diski ölçülen cihaz
noktasına oturur) yalnız başsız sahne testiyle doğrulanmıştı. Bu ölçüm aynı
düzeltmeyi **gerçek Vite sayfasının çizilmiş karelerinde** okur.

## Nasıl ölçüldü (tahmin yok)

- Sonda: `node scripts/liveDeviceMarkProbe.mjs --screenshot-dir=reports/canli-sinyal`
  (`npm run test:e2e:live-device-mark`), sayfa içi okuyucu
  `scripts/liveDeviceMarkProbePage.js`.
- Gerçek uygulama sayfası: `http://localhost:1420/` (Vite dev) + headless Chrome
  (SwiftShader WebGL). Sahne ağacı sayfadan okunur, kare CDP ile yakalanır.
- Ölçüm verisi **ayrı köprüden** (1499) yayınlanır; sayfa `fetch`i `:1422 → :1499`
  yönlendirilir. Operatörün 1422 yayınına dokunulmaz, veri yolu aynı kalır:
  `relayClient → panel → liveScene → renderer`.
- **İki faz aynı nokta kümesini taşır**; yalnız SON nokta (sıra) ve bir İÇ nokta
  değişir → çerçeve/ızgara sabit kalır, çizim kapısı atlamaz.
  - Faz A: son nokta **0,5 · 0,5 m** (324 nokta)
  - Faz B: son nokta **9,5 · 4,5 m** (325 nokta)
- Kamera iki fazda da **aynı sabit poza** yazılır (`(0, 22, 0.01)`, kökene bakar)
  ve poz "kamera 500 ms kıpırdamadı" olana kadar yeniden yazılır — kadraj uçuşu
  kareyi kaydırmasın. İki kare böylece yalnızca CİHAZIN kendisiyle ayrışır.

## Kareler

| Faz | Kadraj (tüm sahne) | Yakın çekim (cihaz) |
| --- | --- | --- |
| A — son nokta 0,5 · 0,5 m | ![A kadraj](cihaz-tek-temsil-A-kadraj.png) | ![A yakın](cihaz-tek-temsil-A-yakin.png) |
| B — son nokta 9,5 · 4,5 m | ![B kadraj](cihaz-tek-temsil-B-kadraj.png) | ![B yakın](cihaz-tek-temsil-B-yakin.png) |

PNG'ler depoya girmez (`reports/**/*.png` ignore); kareler
`npm run test:e2e:live-device-mark` ile yeniden üretilir.

Görselde okunanlar (sonda sayılarıyla birlikte):

- Sarı **CİHAZ** topu, üstündeki sanal prob ve çevresindeki radar diski
  halkaları **tek bir merkezde** duruyor; halkaların ekran merkezi cihazın ekran
  noktasından **0,1 px** uzak (Faz A ve B).
- A karesinde cihaz sahnenin **sol**unda (ekran x 528), B karesinde **sağ**ında
  (ekran x 855): aynı kamerada **327,4 px** fark. Sahne koordinatı
  (−5,55; −2,55) → (3,45; 1,45), yani **Δx 9,000 m · Δz 4,000 m**.
- Sahne kökeninde (0,0) kalan nesneler yalnız saha katmanı: `liveFrameOutline`,
  `liveGround`, `livePlacementArrow`, `liveStructures`, `liveStructureLeaders`.
  Prob/radar/top orada **değil** (0.4.795 öncesi tam buradaydılar).

## Piksel kanıtı — kare gerçekten ÇİZİLMİŞ (sahne ağacı yetmez)

Sahne ağacı "nesne var" der; **kare** "ekranda çizildi" der. Bu yüzden sonda
PNG'yi diskten geri okur (`scripts/liveDeviceMarkPixels.mjs` — bağımlılıksız PNG
çözücü, saf fonksiyonlar) ve projeksiyonla hesaplanan ekran noktasıyla
karşılaştırır. Ölçülen sayılar (5 Aralık 2026 koşumu):

| Ölçülen | Faz A (0,5 · 0,5 m) | Faz B (9,5 · 4,5 m) | Eşik |
| --- | --- | --- | --- |
| Kare aydınlık piksel payı | %21,6 | %22,2 | ≥ %5 (boş tuval değil) |
| Cihaz noktasında sarı piksel (±14 px) | **110** | **121** | ≥ 25 |
| Sarı ağırlık merkezi ↔ projeksiyon | (94,85; 236,22) ↔ (94,1; 239,7) | (421,21; 385,33) ↔ (421,5; 385,1) | ≤ 12 px (ölçülen 3,5 · 0,35) |
| Cihaz diski parlaklığı | **194,6** | **176,3** | ≥ 120 ve ≥ 3× kare medyanı (39,3) |
| Radar halkası isabeti (1–4 m) | **4/4** · ort. 0,485 | **4/4** · ort. 0,565 | ≥ 3/4 ve ort. ≥ 0,35 |
| Köken çevresinde halka | 1/4 · 0,214 | 1/4 · 0,294 | ≤ 1/4 (ikinci disk yok) |
| Cihazdan ≥ 30 px uzakta ikinci sarı gövde | yok | yok | alan ≥ 25 px sarı küme olmamalı |
| Sarı gövde kayması (kare) | — | **(−; +326,4; +149,1) px** | beklenen (327,4; 145,4) ± 14 → sapma 1,0 · 3,7 px |

Not: ekranda cihaz sarısı `#ffd23f` değil **`#ffea88`** olarak çıkıyor (renk
uzayı); maske bu ölçülen tondan kurulur. Operatör oku (`245,197,66`) maskeye
**girmez**; operatör "merkez" yazısı aynı tondadır ama A fazında cihazdan
222 px uzakta, B'de 136 px — "ikinci gövde" kuralı 30 px dışında **alan ≥ 25 px**
bir küme aradığı için yazı yakalanmaz, ikinci bir CİHAZ etiketi yakalanır.

Bu 13 piksel hükmü de sondaya bağlıdır: kare boşsa, projeksiyon noktasında sarı
yoksa, gövde parlak değilse, halkalar cihazda çizilmiyorsa, kökende ikinci disk
varsa, ikinci sarı gövde varsa ya da kayma sahne Δx/Δz ile uyuşmuyorsa sonda
**kırmızı** döner. Yapay karelerle `scripts/liveDeviceMarkPixels.test.js`
(14 test) her birini tek tek kilitler.

## 32 kontrolün tamamı geçti

Sonda çıktısı (`SONUÇ: GEÇTİ · 32/32 kontrol`):

- Faz A: sahnede TEK cihaz (top 1 · prob 1 · radar 1) · üçü **aynı x/z** ·
  yükseklikler modelden (0 · 1,15 · −0,01) · üçü görünür, top **CİHAZ** etiketli ·
  cihaz **köken değil, sol/alt yarıda** · kökende çivilenmiş cihaz nesnesi yok ·
  sahne radar kipinde.
- Faz A/B: **radar halkaları cihazın merkezinde** (en uzak sapma 0,1 px, kökene
  en yakın halka A 222 px · B 136 px) — halkalar kökende çizilmiyor.
- Faz B: aynı tek-cihaz/aynı-nokta kontrolleri + cihaz **sağ yarıda**.
- CİHAZ ölçüm noktasıyla **hareket etti** (Δx 9,000 · Δz 4,000), eski noktada
  kalmadı; iki fazın kadraj hash'i farklı (gerçekten yeniden çizilmiş kare).
- Kamera iki fazda **aynı pozda**; cihaz ekranda **327,4 px** yer değiştirdi.
- Piksel: iki karede de cihaz noktasında **sarı CİHAZ pikselleri** (110 · 121) ve
  **parlak top** (194,6 · 176,3) var; halkalar **4/4** cihazın çevresinde, kökende
  yalnız 1/4; 30 px dışında **ikinci sarı gövde yok**; sarı gövdenin kare içi
  kayması (326,4; 149,1) px, sahne koordinatından beklenen (327,4; 145,4) px ile
  **1,0 / 3,7 px** içinde.

Bir kare kanıtı düşerse sonda **kırmızı** döner: prob/radar kökende kalırsa,
ikinci bir prob/radar doğarsa, cihaz hareket etmezse, halkalar kökende çizilirse,
kamera poz tutmazsa ya da iki fazın pikselleri aynıysa. Bunların hepsi
`scripts/liveDeviceMarkProbe.test.js` içinde yapay ölçümlerle kilitli (10 test);
piksel hükümleri ayrıca `scripts/liveDeviceMarkPixels.test.js` (14 test).

## Sınırlar (açık)

- Ölçüm verisi **sentetiktir** (grid tarama noktaları); cihazdan gelen gerçek BLE
  paketi kullanılmadı. Kanıt "sahne, verilen ölçüm noktasını tek cihaz olarak ve
  oraya çiziyor mu?" sorusunu yanıtlar; "sensör noktayı doğru ölçüyor mu?"
  sorusunu değil.
- Kamera pozu sonda tarafından sabitlenir (iki kareyi karşılaştırmak için);
  operatörün serbest kamera açısında da aynı sonuç geçerlidir çünkü konumlar
  sahne koordinatından okunur.
- Kareler bu makinede alındı (headless Chrome + SwiftShader). Farklı GPU'da
  gölgeleme/çizgi kalınlığı değişebilir; konumlar değişmez. Piksel eşikleri bu
  renderer'da ölçülen değerlerden türetildi (sarı ton `#ffea88`, halka isabeti
  ~0,49–0,57, medyan parlaklık 39); başka bir renk uzayında maske/eşik yeniden
  ölçülmelidir.

## Yayın durumu

Düzeltme **0.4.796**'da yayınlanmış ve iki kanalda doğrulanmıştı; bu turda ürün
kodu değişmedi — yalnız ölçüm sondası, testleri ve bu rapor eklendi. Bu yüzden
yeni sürüm çıkarılmadı; yayın durumu 0.4.796 olarak kalır.
