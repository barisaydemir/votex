# Cihaz verisinde Z var mı?

## 28 Ekim 2026 — sağa sola oynatıp sürekli çevirmek kalibrasyonu bozdu mu? (ölçüm)

Sorunun kendisi ölçülebilir: iyi kalibre bir üçlünün **büyüklüğü yönden bağımsızdır**.
Sabit büyüklüklü bir vektörü ölçen üçlüde bias/eksen kazancı bozulursa büyüklük
döndürmeyle salınır. Ölçülen: büyüklüğü yön bileşenleriyle (`ux,uy,uz`) açıklama oranı
**R²**; R²→0 ise yön bağımsız, R²→1 ise döndürme büyüklüğü değiştiriyor.

Girdi: bu makinedeki **10 dolu kayıt** (21–27 Ekim, farklı sahalar, farklı sallama),
`parseRecording` + satır satır hesap (`node`, geçici betik — sayılar buradan okunabilir:
her satırda `|A|=|#1#2#3|`, `|C|=|#7#8#9|`, `|anom|=|#4#5#6|`, iki üçlü arası açı,
`R²(büyüklük ~ yön)`).

| kayıt | satır | \|A\| p50 (CV · R²~yön) | \|C\| p50 (CV · R²~yön) | iki üçlü açı ort±sd (min…max) | \|anom\| p50 / durağan kuyruk |
|---|---|---|---|---|---|
| 20261021-145804 | 3 280 | 1 043 (4,03% · 0,002) | 229 (3,91% · 0,491) | 146,4±2,8° (130,6…164,2) | 282 / 63,0 |
| 20261021-150159 | 1 130 | 1 046 (1,46% · 0,030) | 252 (0,54% · 0,401) | 145,2±0,5° (140,2…150,1) | 16 / 25,1 |
| 20261024-152710 | 225 | 1 048 (3,47% · 0,033) | 234 (2,05% · 0,810) | 144,4±2,2° (137,8…152,0) | 416 / 634,6 |
| 20261024-152740 | 273 | 1 042 (1,71% · 0,170) | 226 (2,23% · 0,903) | 144,1±2,8° (140,0…152,0) | 77 / 168,9 |
| 20261024-152847 | 1 990 | 1 044 (5,68% · 0,012) | 232 (3,17% · 0,497) | 147,6±4,3° (136,6…158,5) | 319 / 360,1 |
| 20261025-111538 | 1 020 | 1 037 (4,01% · 0,020) | 233 (6,91% · 0,631) | 151,6±6,3° (135,5…164,7) | 261 / 181,7 |
| 20261025-113624 | 5 289 | 1 033 (3,82% · 0,012) | 231 (5,40% · 0,184) | 145,4±4,6° (132,7…165,5) | 269 / 183,5 |
| 20261025-123347 | 1 398 | 1 033 (3,84% · 0,024) | 226 (8,03% · 0,092) | 146,6±5,7° (123,8…166,4) | 254 / 477,6 |
| **20261027-103132** | 1 700 | 1 040 (3,11% · 0,002) | 234 (5,19% · 0,190) | 150,6±5,4° (132,0…162,9) | 416 / 255,9 |
| **20261027-105444** | 2 922 | 1 038 (5,39% · 0,011) | 225 (7,77% · 0,080) | 147,9±3,8° (131,7…168,0) | 302 / 100,8 |

### Ölçülen hüküm: sallama/çevirme KALİBRASYONU bozmamış

1. **Yerçekimi üçlüsü büyüklüğü döndürmeye kapalı.** `|#1#2#3|` on kayıtta
   **1 033–1 048** (kayıtlar arası yayılım ≈ %1,5) ve **R²~yön 0,002–0,170** (çoğu
   ≤ 0,03) → cihaz nasıl tutulursa tutulsun büyüklük değişmiyor. Bias/eksen kazancı
   bozulsaydı tam burada salınırdı.
2. **İki bağımsız üçlü birbirine göre sabit.** Aralarındaki açı 4 dakikalık oturumlarda
   **144–152°, sd 0,5–6,3°**. Katı bağlı iki sensörün açısı böyledir; eksen/bias kayması
   olsaydı açı yönle birlikte gezerdi.
3. **Anomali kanalı dinlenirken ofset taşımıyor.** `|#4#5#6|` ortancası sahaya göre
   16–416 (sallamaya göre değil) ve sakin kuyrukta düşüyor (27 Ekim temiz saha:
   302 → 101). Yani "eli oynattık, kanal kaydı" görüntüsü yok.
4. **Tek gerçek yön bağlaşımı küçük ve öteki üçlüde:** `|#7#8#9|` kayıt içinde
   %0,5–8 salınıyor ve bazı kayıtlarda bu salınım yönle açıklanıyor
   (R² 0,4–0,90 — çoğu 225–273 satırlık kısa kayıtlar). Yani ikinci üçlüde **yüzde
   birkaç** mertebesinde yön bağlı bir bileşen var; "kalibrasyon bozuk" değil,
   "bu kolonu referans alırken %5'i hesaba kat" demek.

### Sallamanın gerçekten bozduğu şey kalibrasyon değil, KONUM İDDİASI

`#2/#3` konum değil, yerçekimi üçlüsünün 2. ve 3. bileşeni (yukarıdaki ölçüm: aynı üçlü,
uzunluğu sabit, yönü 1,2°/örnek hızıyla değişiyor). Sağa sola oynatıp çevirmek bu iki
sayıyı **yay** yapıyor; 4 dakikalık oturum metre kipinde **604 m / 1 401 m** "iz"
gösteriyor (21 km/s yürüyüş — imkânsız). Bu bir kalibrasyon arızası değil, yanlış eksenin
konum diye okunmasıdır (0.4.412/413 kutup kipi tam bunun için).

### Sınır (ölçülmeyen)

Bu ölçüm **hangi kolonun hangi fiziksel sensör** olduğunu söylemez ve "saha doğru"
diyemez — etiketli (ground truth) vaka yok. Kesinleştirmenin tek yolu raporun sonundaki
**kimlik testi**: 30 sn duruş (gürültü tabanı) · 90° çevirme (yönle dönen üçlü) ·
mıknatıs yaklaştırma (manyetik kanal) · 1 m sabit kaydırma (konum) · eliyle ısıtma (drift).
"Z var" sorusunun cevabı da değişmiyor: bu kayıtlarda derinlik kolonu **yok**.

## 27 Ekim 2026 — 2B haritada KUTUP (yön) kipi

2B harita kartında iki kip var: **Metre** (eski davranış, varsayılan) ve **Kutup**.
Kutup kipinde aynı noktalar yön olarak okunur:

- açı = `atan2(#3, #2)` → probun baktığı yön (CİHAZ çerçevesi, kuzey iddiası yok),
- yarıçap = o yönde ÖLÇÜLEN `|B|` (nT).

Karar tek yerde: `ui/live/livePolar.js` (model + künye) · çizim `ui/ui/livePlanView.js`
(`renderLivePolar`) · kip `livePanel.setPlanMode` (düğmeler yalnız onu çağırır).

### Ölçüm — gerçek kayıtlar, uygulamanın kendi nokta hattı

Girdi: 27 Ekim iki kayıt, `pointsFromRecordingBase64` + hazır profil (`#2/#3` konum,
`#4-6` manyetik, birim cm) — 1 700 ve 2 922 nokta, atılan satır 0.

| | 1. kayıt | 2. kayıt |
|---|---|---|
| **Metre** çerçevesi | 7,52 × 8,81 m | 10,59 × 13,15 m |
| Metre: ızgara / hücre | 48 / 460 | 48 / 524 |
| Metre: “iz” uzunluğu | **604,3 m** | **1 401,1 m** |
| **Kutup** yön aralığı | **8°…70°** (yay 61,9°) | **354°…71°** (yay 77,0°) |
| Kutup: dolu dilim | **3/12** | **4/12** |
| Kutup: yarıçap `|B|` | 3…1 316 nT (p50 416) | 2…1 892 nT (p50 302) |

Okuma:

- Metre kipinde 4 dakikalık kayıt **604 m / 1 401 m** “yol” gösteriyor; bu bir yürüyüş
  değil (4 dakikada 1,4 km = 21 km/s). Yay üzerindeki salınımın yay uzunluğu.
- Kutup kipinde aynı noktalar **62°/77°'lik bir yelpaze** ve `|B|` aralığı olarak okunuyor;
  metre iddiası yok.
- **Kutup daha az gürültülü DEĞİL** (ölçüldü): aynı kutuda `|B|` yayılımı 5 cm kutu için
  sd p50 **69,4 / 78,9 nT**, 2° yön dilimi için **176,2 / 255,2 nT**. Kutup kipi daha iyi
  bir koordinat değil — yalnız dürüst eksen (metre yerine derece ve nT).

### 3B kart kutup kipinde KAPALI (sebep ekranda)

Sağ paneldeki 3B önizleme **metre çerçevesinde** kurulur (x/y düzlemi + manyetik
yükseklik). Kutup kipinin eksenleri derece ve nT'dir; aynı sahneyi o eksenlere
"taşımak" nT → metre gibi **uydurma bir gösterim ölçeği** gerektirirdi. Bu yüzden
taşımak yerine kapatıldı ve sebep kartta yazılıyor:

> 3B yüzey kapalı — metre çerçevesinde (x/y) çizilir, bu kipte eksenler derece ve nT ·
> Metre kipine dönünce geri gelir

Davranış (panel testiyle kilitli): kutup kipinde çizim **durur** (GPU boşa çalışmaz),
tuval gizlenir, yan/dönen kamera düğmeleri ve tur hızı çubuğu **pasifleşir**; yeni bir
GL bağlamı **açılmaz**; Metre kipine dönünce **aynı** görünüm kaldığı yerden sürer.
Cümle tek kaynaktan gelir (`livePolar.POLAR_SCENE_OFF_NOTE`), panel kopyalamaz.

Sınırlar: 3B komutları (yan görünüm, tur hızı) kutup kipinde kullanılamaz — bu bilinçli;
açı cihaz çerçevesindedir, dünya kuzeyine bağlanmadı; `|B|` belgedeki birimdedir.

## 27 Ekim 2026 — yeni saha kayıtları (manyetik sıçramasız arazi)

Girdi (operatörün 27 Ekim'de aldığı iki kayıt, `%APPDATA%\Votex\recordings`):

| kayıt | bayt | satır | süre | hız |
|---|---|---|---|---|
| `cihaz-ble-20261027-103132-021.bin` | 82 300 | 1 700 | 261 s | 6,5 satır/s |
| `cihaz-ble-20261027-105444-442.bin` | 138 359 | 2 922 | 263 s | 11,1 satır/s |

Satırlar 12 tamsayı alan (`#1…#12`), bozuk satır yok. Aşağıdaki her sayı bu iki dosyadan
`node` ile yeniden okunarak ölçüldü (kopya rapor değil).

### Alan tablosu (iki kayıt birlikte)

| alan | aralık (iki kayıt) | sd (1. kayıt) | ölçülen davranış |
|---|---|---|---|
| #1 | −457…456 | 114 | üçlünün 3. bileşeni |
| #2 | 241…1 290 | 174 | üçlünün 2. bileşeni |
| #3 | −107…1 198 | 201 | üçlünün 1. bileşeni |
| #4 | −1 619…1 207 | 362 | anomali (sıçramalı) |
| #5 | −1 101…1 117 | 206 | anomali |
| #6 | −1 833…1 183 | 277 | anomali |
| #7 | −203…150 | 85 | üçlü, sabit büyüklük ≈ 234 |
| #8 | −273…42 | 49 | üçlü |
| #9 | −222…83 | 35 | üçlü |
| #10 | −2 368…4 266 | 466 | skaler |
| #11 | 0…0 | 0 | kullanılmıyor |
| #12 | 1…6 091 | 132 | skaler |

(2. kayıtta aynı alanların sd'si: #1 89 · #10 1 570 · #12 240; kalan alanların sd'si
bu raporda yazılmadı — uydurulmaz.)

### Kararı veren üç ölçüm

1. **`|#1#2#3|` sabit**: p50 1 040 / 1 039 · CV **%3,1 / %5,4**. Yalnız çift alınırsa
   `|#2#3|` = 1 033 ± 34 ve 1 037 ± 56 (CV %3,3 / %5,4); 25 Ekim ve 24 Ekim
   kayıtlarında da 1 023–1 034. Üç bileşen bir **küre** üzerinde kalıyor.
2. **`#2/#3` yay çiziyor**: nokta bulutu 18 × 18 kutuda ince bir yay (kutuların
   %34–41'i), dolu bir tarama alanı değil; net dönüş −0,02 / −0,08 tur, yön değişimi
   809 / 1 475, açı aralığı 8°…70°. Yani yön **salınıyor**, dönmüyor.
3. **İki üçlü arasındaki açı sabit**: `#1#2#3` ↔ `#7#8#9` p50 **152° / 147°**,
   sd **5,4° / 3,8°**. İki bağımsız vektörün arasındaki açının 4 dakika boyunca 5°
   içinde kalması, ikisinin de dünya çerçevesinde sabit olduğunu söyler.

Durağan kuyruk (2. kaydın son ~1 000 satırı) bunu doğruluyor: `#4#5#6` sıfıra iniyor
(14/2/52 → 8/3/−1 → −25/22/35), `#7#8#9` ve `#2/#3` sabitleniyor.

### Yorum (ölçülen → çıkarım)

- **#1#2#3**: uzunluğu sabit (~1 035), yönü 1,2°/örnek hızıyla değişen bir vektör →
  **yön/oryantasyon vektörü**. Yer konumu izi bir küre üzerinde kalamaz.
- **#7#8#9**: ikinci sabit büyüklüklü vektör (≈ 234) ve birincisiyle arası sabit →
  o da yön vektörü. Hangi fiziksel sensör olduğu **veriden çıkmıyor**.
- **#4#5#6**: anomali üçlüsü (büyüklük CV %56–57, durağanda sıfır).
- **#10 / #12**: skaler; kat edilen yolla korelasyonu −0,52/−0,81 ve −0,14/−0,02 →
  konum/derinlik davranışı yok.

### Z: bu iki kayıtta da yok

- Hiçbir alan yükseklik/derinlik gibi davranmıyor (yavaş trend + konumla bağ, hiçbirinde yok).
- `.dat` dosyasındaki Z de aynı şey: orada `|(X,Y,Z)|` **her satırda tam 300** — yani
  programın "Z" kolonu **yön vektörünün üçüncü bileşeni**, yerden derinlik değil.
- Sonuç: kayıt daha temiz bir arazide ve daha sık alınmış olsa da **veri biçimi aynı**;
  Z ölçümü bu akışta gelmiyor. Boşluk kartındaki derinlik bu yüzden "tahmini" kalıyor (0.4.409).

### Bir uyarı: `#2/#3` "konum" etiketi kendi kendini doğruluyor

`ui/device/fieldSignatures.js` "hücre içi yayılım"ı **`#2/#3` ile kurulan hücrelerde**
ölçüyor (`Math.round(r[1]/20)_${Math.round(r[2]/20)}`). Yani `#2/#3` için "aynı hücrede
yayılım 1,3 cm" demek tanım gereği doğru — hücre zaten bu iki sayıdan yapılmış.
`votex-ble-12` profili bu yüzden `#2=Konum X · #3=Konum Y` diyor; ölçüm bunu
**desteklemiyor** (sabit yarıçaplı yay). Bu bir *karar* gerektiriyor: ya eşleme
korunur (haritalar bugünkü gibi kalır) ya da profildeki X/Y iddiası düzeltilir
(haritalar değişir). Ayrıntı ve kanıt yukarıda.

### Cihazsız kanıt: üç `.dat` dosyası (`em1.dat` · `em dik.dat` · `em3dik.dat`)

Cihaz olmadan da hüküm verilebiliyor; kanıt operatörün kendi program çıktısında:

| dosya | satır | yön kolonları (X,Y,Z) sha | Data sha |
|---|---|---|---|
| `em1.dat` | 16 386 | `e2687c60fe5a9369` | `137790c0db73c7d5` |
| `em dik.dat` | 16 386 | `e2687c60fe5a9369` | `a5e6f79173032126` |
| `em3dik.dat` | 16 386 | `e2687c60fe5a9369` | `1b5ce760382b304c` |

- **16 386 satırda yönü farklı olan: 0** · **Data'sı farklı olan: 16 386**.
- `|(X,Y,Z)|` üç dosyada da **tam 300,000** (sd 0,000 · tek tekil değer).
- Data korelasyonu: em1↔em dik **0,27** · em1↔em3dik **0,62** · em dik↔em3dik **0,73**.

Üç ayrı oturumun koordinat kolonlarının **bit-bit aynı** olması, X/Y/Z'nin ölçülen
konum değil cihazın **sabit yön tablosu** olduğunu tek başına gösterir: farklı
günlerde yürünen bir tarama aynı koordinatları üretemez. Oturumdan oturuma değişen
tek şey `Data` (ölçüm). Yani `.dat`'taki "Z" bir **yön bileşeni**; derinlik değil.

### İki üçlü birbirinden bağımsız, aralarındaki açı sabit

`#7`, `#8`, `#9`'u `#1#2#3`'ün doğrusal fonksiyonu olarak açıklama denemesi
(en küçük kareler, 2 922 satır): **R² = 0,317 / 0,277 / 0,377**. Yani ikinci üçlü
birincinin kopyası/döndürülmüş hâli değil — ayrı sensörler. Buna rağmen iki üçlü
arasındaki açı 4 dakika boyunca **147°–152°** (sd 3,8°–5,4°) kalıyor. Bağımsız iki
ölçümün arasındaki açının bu kadar sabit kalması, iki vektörün de **dünya
çerçevesinde sabit** olduğunu (biri yerçekimi, biri ortam alanı gibi) söyler —
konum izi bu davranışı göstermez.

### Mezura testi gerekli mi? (hayır — yalnız fiziksel kimliği doğrular)

Geometrik hüküm yukarıdaki ölçümlerle verilmiş durumda. Cihaz geri geldiğinde
mezura testi **yalnız** "hangi alan hangi sensör" ve birim/ölçek sorusunu netleştirir:

- **konumsa**: `#2` ya da `#3` ≈ 200 birim değişir, diğeri sabit kalır, `|#2#3|` değişir;
- **yönse**: bileşenler döner, `|#2#3|` ≈ 1 035'te kalır.

Cihazsız aynı işi görecek yol: **aynı oturumun** hem `.dat` (program çıktısı) hem
`.bin` (uygulama kaydı) kopyası. `.dat`'ın `Data` serisi `.bin`'deki skaler kolonla
eşleşirse hangi alanın ölçüm, hangilerinin yön olduğu satır satır çıkar — bugün
elimizdeki `.dat`'lar farklı oturumlara ait olduğu için bu eşleme yapılamıyor.

---

## 26 Ekim 2026 — cihaz programının `.dat` çıktısı

Girdi: `em3dik.dat` (operatörün kendi cihaz programından), 16 386 veri satırı, 4 sütun:
`X  Y  Z  Data`. Bu kayıt canlı BLE akışından bağımsızdır (BLE kayıtları bu makinede
en fazla birkaç bin satır; bu dosya 16 386 satırlık bir oturum).

## Ölçülen

| ölçüm | değer |
|---|---|
| satır | 16 386 |
| \|(X,Y,Z)\| — bütün satırlarda | **300.000** (tek değer, istisna yok) |
| en yakın komşu yön açısı | p50 **1,44°** · p90 1,89° · max 2,19° |
| Data aralığı | −2 616 … 3 279 · medyan 72 · σ 463 |
| Data tekil değeri | 16 379 / 16 386 |

Yani `X,Y,Z` bir **yön vektörü**: uzunluğu her satırda tam 300, yönler küre üzerinde
neredeyse düzgün (1,4° adım ≈ 16 000 yön). Bu bir tarama ızgarası değil, **tek bir
istasyonda 3B dürbün/algılayıcı döndürülerek** toplanmış yön taraması.

## Data yöne bağlı mı? (evet, ama tek vektör değil)

En küçük kareler uyumu (yön `n`, hedef Data):

| model | R² | kalan RMSE |
|---|---|---|
| sabit (yönden bağımsız) | 0,000 | 463 |
| sabit + `B·n` (tek vektör alanı) | **0,434** | 349 |
| sabit + `B·n` + `nᵀGn` (gradyan tensörü) | **0,653** | 273 |

Eksen konileri (±10° ortalama Data): `+X 361 · −X −377 · +Y −56 · −Y 223 · +Z 70 · −Z 924`.

Okuma: X ekseninde işaret değiştiriyor (yansıma), Z ekseninde işaret değiştirmiyor
(−Z 924 ↔ +Z 70). Sabit bir alanın izdüşümü verinin yalnız %43'ünü açıklıyor; gradyan
eklenince %65. Yani **ölçüm gerçekten yöne bağlı** ve düz bir "tek vektör" değil —
dönen bobin/anten cevabı gibi ikinci derece bir desen taşıyor. Ama %35 hâlâ
açıklanmıyor: bu dosyadan "kaynak şu mesafede" diye bir sayı **çıkarılamaz**.

## Uygulama bu dosyayı nasıl okuyor (kural, koşum değil)

`src-tauri/src/csv_import.rs`:

- 4 sütunlu satır → x=0, y=1, **z=2**, Data=3 (`values[2]` gerçekten z olarak alınıyor).
- `detect_sphere_radius` küreyi görüyor (r ≈ 300).
- `unit_for_radius(300)` → **"cm"** (≥100 → cm, ≥1000 → mm), ölçek 0,01.
- Sonuç: **r = 3,00 m** küre, derinlik 3,00 m, 16 386 nokta sahnede.

**Bu birim tahmindir, ölçüm değil.** 1,4° adımlı bir yön taraması elde tutulan bir
prob ile yapılır; 6 m çapında bir küre fiziksel olarak elle taranmaz. 300 birim
muhtemelen **mm** (r = 30 cm). `parse_csv_with_options(…, Some(0.001))` / arayüzdeki
birim seçimi bunu düzeltir — ama otomatik seçim "cm" diyor ve bu *doğrulanmadı*.

## Açık çelişki — geri alınan çıkarım

Önceki turda canlı karede "z = #12" demiştim ve operatör "sensörün yerden yüksekliği,
cm" diye onaylamıştı. Bu dosya o eşlemeyle **bağdaşmıyor**:

- `.dat`'ta Z, sabit uzunluklu (300) bir yön bileşeni; işaret değiştiriyor.
- #12 ise 1…1371 aralığında, adımlarının %55'i tam 0, X/Y'den bağımsız — bu bir
  **sayaç/indeks** davranışı, sabit normlu yön bileşeni davranışı değil.

Bu yüzden **"canlı BLE karesinde z var (#12)" iddiasını geri alıyorum.** Kanıt şu an:
z, cihazın **program çıktısında** var (`.dat`), BLE 12 alanlı karede gösterilemedi.
Hangi alanın z olduğu ancak aynı oturumun hem `.dat` hem BLE kaydı elimizde olursa
eşleştirmeyle kesinleşir; bu makinedeki BLE kayıtları bu dosyayla aynı oturum değil.

## Bu veri neye yarar, neye yaramaz

- **Yarar:** 1,4° çözünürlükte 16 000 yön → hedefe **yön (açı)** çıkarılabilir;
  Data'nın yönle anlamlı değişimi bunu destekliyor (R² 0,43→0,65).
- **Yaramaz (henüz):** "kaç metre derinde". Küre yarıçapı ölçüm mesafesi değil, prob
  yön vektörünün uzunluğu; birim de doğrulanmadı. Derinlik için istasyon–hedef
  geometrisi (birden çok istasyon veya bilinen prob mesafesi) gerekir.

## Sıradaki adım için gereken tek şey

Cihaz programında **300'ün birimi** (mm mi cm mi) ve bu taramanın **istasyon
yüksekliği**. Bunlar gelmeden `.dat`'tan metre cinsinden derinlik yazmak tahmin olur;
yazılırsa da "tahmini" etiketiyle yazılmalı.

## 30 Ekim 2026 — BLE hattına opsiyonel Z profili eklendi

Operatör isteği: "ble cihaz bağlantılarına z profilini de ekle". Gerekçe: cihaz
programının `.dat` çıktısında Z var (`X,Y,Z,Data`), canlı BLE hattı ise yalnız
X/Y taşıyordu — dışa aktarım `x,y,değer` yazdığı için CSV tarafındaki `z` kolonu
hep `0` okunuyordu.

Uygulama (kanıt yoksa uydurma yok):

- Yeni opsiyonel rol `z_pos → z_coords` (`fieldRoles`; zorunlu değil, Rust
  `clean_field_roles` listesine de eklendi). Eşlenmezse hat eski davranışta kalır.
- `resolveLegacyFieldColumns` Z'yi opsiyonel çözer (`zm`, yoksa `-1`); kapı ve
  zorunlu çözüm X/Y'de kalır — Z konumu kanıtlamaz, yalnız taşınır.
- `legacyRowToMeterPoint` noktaya `z` taşır (yoksa `null`, `0` yazılmaz);
  `convertRowsForAnalysis` Z'yi aynı birimle metreye çevirir; heat noktası gerçek
  Z varsa onu kullanır, yoksa eski `z = y` davranışını korur.
- `hybridDatText` satır başına karar verir: `z` sonluysa `x,y,z,değer`, yoksa
  eski `x,y,değer`. Karışık dosya CSV ayrıştırıcının okuduğu biçimdir
  (3 sütun `z=0`). `hybridExportPlan` ek alan taşır: `zRows/hasZ`.
- Seviyeleme (`levelPoints`) noktayı yaydığı için Z'yi korur (`{...point}`).

Sınır: BLE 12 alanlı karede Z kolonu hâlâ KANITLI DEĞİL (bu raporun üst bölümü
değişmedi). Eşleme yapılmadan Z satırı çıkmaz; `#12 = Z` gibi eski iddia geri
gelmedi. Z'li DAT, CSV hattında `x,y,z,değer` olarak okunur ve dilim/derinlik
analizine girer.
