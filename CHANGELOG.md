## 0.4.914 — 17 Aralık 2026

### Sabit çekim ve montaj kontrolü düzeltmeleri

- Montaj pozitif kontrolü temiz arka planla güvenilir; sensör izi sözlüğü tamamlandı.

## 0.4.913 — 17 Aralık 2026

### Sabit çekim varsayılan: sensör hareketi cihaz konumu sayılmaz

- Sabit çekim varsayılan kip oldu (uiMemory'de saklanır); sabit kipte adım izi atlanır, alan girilen metrajda kalır, noktalar sıra ızgarasından gelir, 2B harita sensör iziyle değişmez, boşluk kenarı çizilmez; metinler 'cihaz: sabit — konumu ölçülmedi' ve 'sensör izi' olur; hareketli kip korunur.

## 0.4.912 — 16 Aralık 2026

### Canlı ızgara ve termal harita sadeleştirme

- Canlı sabit ızgarada operatör sütun sayısı hücre tavanıyla uygulanır ve yalnız son kapasite okuma işlenir; termal zemin haritası hücre tavanını korur, güncellenen hücre en taze konuma taşınır ve stats çizilen kümeyle aynıdır; lidar varken yedek yükseklik haritayı sıfırlamaz; piksel ayarı bozuk sayıda NaN üretmez, aralıklı ve kapanışta kaydedilir.

## 0.4.911 — 16 Aralık 2026

### Canlı ızgara ve termal harita düzeltmeleri

- Canlı sabit ızgarada operatör sütun sayısı uygulanır ve yalnız son kapasite okuma işlenir; termal zemin haritası 40 bin hücreyle sınırlanır ve lejant çizilen kümeyle aynıdır; lidar varken yedek yükseklik değişimi haritayı sıfırlamaz; piksel ayarı aralıklı ve kapanışta kaydedilir, bozuk sayı NaN üretmez.

## 0.4.910 — 16 Aralık 2026

### Canlı haritada gezen tespitler düzeltildi

- Cihazın konumu ölçülemediğinde canlı harita okumaları tarama sırasıyla dizer; bu ızgara her turda yeniden biçimlendiği için aynı okuma sürekli başka yere düşüyor, tespitler gezen küme gibi görünüyordu. Artık her okuma ilk düştüğü yerde kalıyor; ızgara dolunca en eski okumaların yerine yazılıyor, harita kaymıyor.
- Elle girilen tarama alanında da harita artık her turda yeniden ortalanmıyor.
- VOTEX 0.4.910 Windows setup üretildi.

## 0.4.909 — 16 Aralık 2026

### Termal piksel ayarı

- Termal dizinin bazı pikselleri sürekli birkaç derece sıcak/soğuk okuyor (cihaz testinde 10. piksel +4,6 °C); haritada cihazı izleyen yalancı sıcak iz oluşuyordu. Uygulama artık her pikselin sabit sapmasını cihaz gezdirilirken kendiliğinden öğrenip çıkarıyor (8×8 kutu ve Termal 3D); sonuç saklanır, 'Piksel ayarı' düğmesi sıfırlar.
- VOTEX 0.4.909 Windows setup üretildi.

## 0.4.908 — 16 Aralık 2026

### Termal 3D sekmesi + termal düzeltmeleri

- Yeni '🌡 Termal 3D' sekmesi (3B sahne araç çubuğunda): cihazın 8×8 termal dizisi zemine düşürülmüş sıcaklık haritası olarak birikir. Operatör yerinde durup cihazı aşağı eğik gezdirir; yükseklik lidar ve eğimden, yön pusuladan alınır. Görüş açısı, dizi yönü, ayna ve yön ters ayarları cihaz testiyle kesinleşecek.
- Düzeltme: 0.4.907'de termal kutu veri gelse de açılmıyordu (olay biçimi hatası). Ayrıca termal kipte bluetooth paket sınırında bozulan pikseller artık yazılmıyor (gerçek kayıtta 106 bozuk değer → 0).
- VOTEX 0.4.908 Windows setup üretildi.

## 0.4.907 — 16 Aralık 2026

### Termal 8×8 canlı ısı haritası

- THERMAL anahtarında cihazın 8×8 termal dizisi bağlantı panelinde, sağlık satırının altında canlı ısı haritası olarak görünür: en sıcak piksel çerçeveli, en sıcak/en soğuk °C yazılı (birim tahmini 0,1 °C).
- Bluetooth'ta satırın orta paketi çoğu zaman kaybolduğu için yarım satırlardan yeri kesin pikseller de kurtarılır (gerçek kayıtta 512 → 7822 piksel); orta sıralar seyrek okunur ve soluk çizilir. Manyetik kipte değişiklik yok.
- VOTEX 0.4.907 Windows setup üretildi.

## 0.4.906 — 16 Aralık 2026

### Termal kipte satır onarımı

- THERMAL anahtarında cihaz satırı üç bluetooth paketine bölüyor; kaybolan paketler sonraki satırı bozuyordu. Satırlar artık paket sınırıyla kuruluyor: canlı akışta ve BLE kayıt oynatmada okunan satır 291 → 624 (gerçek kayıt). Manyetik kipte değişiklik yok.
- VOTEX 0.4.906 Windows setup üretildi.

## 0.4.905 — 15 Aralık 2026

### Metal yakınında daha iyi boşluk ve yapı tespiti

- Boşluk/artı yapı eşiği için gürültü artık eğimi yok sayan yöntemle (ikinci fark) ölçülür: büyük bir metalin birkaç metre uzanan yavaş kanadı gürültü sayılıp eşiği gereksiz yükseltmez.
- Ölçüm (yapay saha, 20 deneme): metal + boşluk sahasında boşluk 6/20 → 11/20, yalnız boşlukta 12/20 → 17/20 bulundu; boş ve metalli sahada 0 sahte. 789 gerçek kayıtta 0 sahte.
- Sınır: büyük metal, boşluğun geçtiği hattın tam üstündeyse o hattın kenar bilgisi bozulur; metalin yanından ek bir hat çekin.
- VOTEX 0.4.905 Windows setup üretildi.

## 0.4.904 — 15 Aralık 2026

### Artı yapı (örgü/tonoz izi) ve daha doğru gürültü eşiği

- Yeni: tuğla/taş örgü duvar ya da kemerli tonoz gibi yapıların bıraktığı ARTI iz (önce yükseliş, en az 1,5 m ileride düşüş) en az iki komşu hatta görülürse haritada TURUNCU kutuyla çizilir. Boşluklar mavi kalır; iki tür birbirine karışmaz.
- Boşluk ve artı yapı eşiği gerçek cihaz gürültüsüne göre yeniden ayarlandı: #10 gürültüsü örnekten örneğe ilişkili olduğu için eski eşik gerçekte gevşekti; boş sahada sahte boşluk çizebiliyordu.
- Gürültü artık yalnız yürüyüş hatlarından ölçülür; dönüş anları ve metal çevresi (±1,5 m) dışarıda kalır. Hat sonunda dönmek ya da yakında metal olması eşiği gereksiz yükseltmez.
- Ölçüm (yapay saha, 20 deneme): belirgin tonoz izi 16/20, belirgin boşluk 13/20 bulundu (önce 5/20); boş ve metalli sahada 0 sahte. 779 gerçek kayıtta 0 sahte boşluk/artı yapı.
- VOTEX 0.4.904 Windows setup üretildi.

## 0.4.903 — 15 Aralık 2026

### Boşluk: ölçümler arası farktan çizim

- Eski 'boşluk kenarı' çizimi kapatıldı: jiroskop kanallarından (#4–6) üretiliyordu ve cihaz kıpırdamadan bile sahte boşluk grupları çiziyordu.
- Yeni yol: #10 hat boyunca ±1 m pencere farkıyla düşüş+yükseliş çifti aranır; en az iki komşu hatta tutarsa mavi boşluk kutusu çizilir. Metal yakınında (±1,5 m) kenar aranmaz, jiroskop yalnız dönme ayıklar.
- Boşluk yalnız konumu ölçülmüş (yürüyerek adım izi kurulan) taramada çizilir; durarak/zamana göre dizilen taramada çizilmez, çünkü yavaş dalgalanma sahte boşluk üretiyordu.
- Canlı harita artık adım iziyle kuruluyor: yürürken iz ızgarası ve boşluk kutusu canlı görünür; iz kurulamazsa son iz korunur ve not düşülür.
- Ölçüm: yapay sahada belirgin boşluk 3/3 bulundu (konum hatası 0,3–1,2 m), boş/metalli sahada 0 sahte; 148 gerçek kayıtta 0 sahte boşluk.
- VOTEX 0.4.903 Windows setup üretildi.

## 0.4.902 — 15 Aralık 2026

### Canlı haritada taban seviyelemesi

- Metal geçişinden ya da dönüşten sonra #10 tabanı kalıcı kayarsa artık CANLI haritada da seviyelenir. Kırılma kesinleşince (~10 s sonra) uygulanır, çizilmiş her nokta kırılma başına en çok bir kez kayar.
- Düzeltme: yavaş gelişen gerçek bir anomalinin bitişi (eski tabana dönüş) artık kayma sanılmaz; bir kayıtta haritanın geri kalanı 734 birim kaydırılıyordu. Kayıt oynatma da düzeldi.
- Ölçüm: 81 kayıtta canlı yolda 85 kırılma seviyelendi; kaşık kaydında yayılım 267 → 141.
- VOTEX 0.4.902 Windows setup üretildi.

## 0.4.901 — 15 Aralık 2026

### Taban kırılması seviyelemesi

- Metal geçişinden ya da dönüşten sonra #10 tabanı kalıcı kayarsa, kayıt oynatmada kırılmanın iki yanı süreklilikle seviyelenir; sahte boşluk/yapı üretmez. Notta 'taban kırılması seviyelendi' yazar.
- Ölçüm: kaşık testinde kaşık gidince taban −35 → +160 kalıyordu; düzeltmeyle −15…+24. Tek satırlık jiroskop sıçraması (±255) dönme sayılmaz. Canlı tarama yolu değişmedi.
- VOTEX 0.4.901 Windows setup üretildi.

## 0.4.900 — 15 Aralık 2026

### Sensör yüksekliği

- CANLI sinyal satırında artık sensörün yerden yüksekliği görünüyor: lidar (#12) ve cihaz eğiminden hesaplanır (örn. 'yükseklik 72 cm (lidar)').
- Cihaz yeterince eğik değilse ya da lidar 20 cm'den yakın bir yüzey görüyorsa 'yükseklik bilinmiyor' ve sebebi yazılır. Derinlik hesabına henüz bağlı değil.

## 0.4.899 — 15 Aralık 2026

### Lidar kalibre edildi

- Kanal #12 lidar ölçeği A4 kâğıt testiyle kalibre edildi: mesafe (cm) ≈ değer − 9 (R² 0,9992, sapma ≤ 1 cm).
- Lidar henüz derinlik hesabına bağlanmadı.

## 0.4.898 — 15 Aralık 2026

### #12 lidar ölçüldü

- Kanal #12 duvar testiyle lidar mesafesi olarak doğrulandı (0,5 m → 61, 1 m → 148, 2 m → 234, 3 m → 377; R² 0,987). Kanal listesinde artık 'Lidar' yazıyor.
- Ölçek henüz kalibre edilmedi; lidar derinlik/yükseklik hesabına bağlanmadı. Rapor reports/cihaz-kimlik/lidar-duvar-testi.md.

## 0.4.897 — 15 Aralık 2026

### Dipol eşleştirme

- Metalin yanındaki zayıf negatif kanat artık ayrı boşluk/iz olarak çizilmiyor; metale dipol kanadı olarak bağlanıyor (bitişik ≤ 1 hücre, kanat genliği ≤ metal, alan ≤ 3×).
- Ölçüm (739 kayıt): gerçek veride 1253 negatif tespitin 72'si kanat olarak ayrıldı (%5,7), karıştırılmış kontrolde %2,0. Ayrılanların tamamı doğrulanmamış manyetik izdi; boşluk/oda/tünel iddiası silinmedi. Rapor reports/canli-bina/dipol-eslestirme.md.

## 0.4.896 — 15 Aralık 2026

### Kanal sözlüğü ölçüme göre düzeltildi

- Kimlik testi pencereleri ölçüldü: #1–#3 ivmeölçer, #4–#6 jiroskop (eskiden yanlışlıkla Manyetik Bx/By/Bz), #7–#9 pusula, #10 manyetik prob, #12 lidar adayı.
- Ölçüm: temiz mıknatıs adımlarında yalnız #10 tepki verdi (Δ13 000–30 000), jiroskop sakin (z ≤ 8); duruşta ivme bileşkesi 1034–1060 (1 g). Rapor reports/cihaz-kimlik/kanal-haritasi-olcum.md.
- Veri hattı değişmedi: |B| #10'dan, dönüş süzgeci #4–#6'dan okunmaya devam ediyor; yalnız adlar, açıklamalar ve uyarılar düzeltildi.

## 0.4.895 — 14 Aralık 2026

### Güncelleme zinciri uçtan uca sınandı — arayüz paketi kapısı

- Postflight artık kanal indirmesini ayrı klasöre kopyalıyor ve gerçek updater kopyalama yolunu o kopyadan koşuyor; indirilen ikili bu turun derlemesiyle hash üzerinden karşılaştırılıyor.
- Yeni kapı: dist içinde yeni plan kodunu taşıyan arayüz dosyasının adı hedef ikilide VAR, eski ikilde YOK olmalı — sürüm numarası yeni, çalışan kod eski olamaz.
- Ölçüm: 0.4.822 kurulumundan 0.4.894 izole yükseltmesi GEÇTİ; hedef hash 12f66722…, dosya sürümü 0.4.894, liveScene-Bn4ut-Ot.js hedef ikilide var, eski ikilde yok. Rapor reports/guncelleme/0.4.894-postflight.md.

## 0.4.894 — 14 Aralık 2026

### Güncelleme ikilisi eskiydi — iki plan yeniden derlendi

- Sebep ölçüldü: 0.4.893 kanalı yeni sürümü ve notları taşıyordu ama kanaldaki Votex.exe 12:56 dist derlemesinden ÖNCE (07:42) üretilmişti; --publish-only var olan eski ikiliyi yayınladı, uygulama 0.4.893 yazıp iki planı çizmedi.
- Bu sürümde ikili yeniden derlendi (tauri build --no-bundle, ön adım npm run build) ve kanal iki planı da taşıyan yeni ikiliyle tazelendi.
- Rapor düzeltmesi: plan-iki-yol.md SECTION_REPORTS listesine eklendi (reportCheck kapsam testi kırmızıydı) ve blok kapanış işareti düzeltildi; rapor betikten yeniden üretildi.

## 0.4.893 — 14 Aralık 2026

### İki plan 3B'de: konum yolu + adım ızgarası

- CANLI 3D aynı sahnede iki planı çizer: konum yolu planı camgöbeği kalır, adım ızgarası yolu turuncu ve 'adım ızgarası yolu' künyesiyle eklenir (ui/live/liveStepGridPlan.js → liveScene.showStepGridOutline; grup adı liveStepGridOutline, temizlikte konum planına dokunmaz). Kayıt yüklenince ikinci plan üretim zincirinden bir kez kurulur (satırlar → stepGridPoints |B| → buildDataGrid → analyzeLiveCells → planOutlineOf); plan bileşimi tek yerde (ui/live/livePlanOutline.js, üretim çizimi de onu okur). Ölçüm: aynı kayıtta uygulama yolu 38 iz noktası · 20x10 m · 40 ızgara · 2 tespit · 1,5x0,8 m; adım ızgarası yolu 4834 nokta · 30x30 m · 30 ızgara · 6 tespit · 5,0x18,0 m. Sebep tek: nokta kümesi (kayıtta konum kanalı reddediliyor, uygulama iz ızgarasını kullanıyor; adım yolu tüm taramayı 30x30 kafese yayıyor). Rapor: reports/canli-bina/plan-iki-yol.md (betik yazar) + kose-cizimi.md §9, ekran görüntüsü plan-iki-yol-ekran.png. Testler: ui/live 1766 geçti; yeni liveStepGridPlan 7, probe 4.

## 0.4.892 — 14 Aralık 2026

### 3B bina planı: geometri montajdan, duvarlar kalın

- Plan artık ölçülen montaj/gövde ayak izinden çizilir (3x30 iz şeridi yerine 5x18 koridor); 3B duvarlar kalın şerit, ölçüler duvar dışında; render karesi kanıt olarak eklendi.

## 0.4.891 — 14 Aralık 2026

### 3B ekranda bina ayak izi planı

- Ölçülen ayak izlerinden duvar/köşe/kılavuz CAD katmanı artık 3B sahnede de çizilir; 2B haritayla aynı geometri, saha metre → sahne metre çevrimi tek yerde.

## 0.4.890 — 14 Aralık 2026

### Bina köşe çizimi (CAD plan)

- Ölçülen ayak izinden dikdörtgen plan: yatay/dikey duvarlar, 90° köşeler, kapalı halka, köşe kılavuzları ve kenar ölçüleri canlı 2B haritada çizilir. Yeni saf modül ui/live/buildingCorners.js; plan katmanı livePlanMap/livePlanView; 23 yeni test, odaklı paket 78 geçti. Sınır: eksen-hizalı çizim, tek kayıt ölçüldü.

## 0.4.889 — 13 Aralık 2026

### Rapor tazelik damgası

- Ölçüm JSON'una kaynak veri damgası eklendi (kökler, dosya sayısı, bayt, en yeni mtime). reports:check artık veri ölçümden yeniyse BAYAT VERİ satırı basıyor; metin ölçümle aynıysa çıkış kodu 0 kalıyor.

## 0.4.888 — 13 Aralık 2026

### Rapor motoru: tespit sayısı ve gecikme bütçesi raporları da JSON'dan üretiliyor

- İki canlı-sinyal raporu daha ortak AUTO blok motoruna geçti (şablon + JSON + refreshReport). Borç kaydı artık her satırda durum ve gerekçe taşıyor; koruma testi gerekçesiz satırı ve kayıtsız yeni raporu yakalıyor.

## 0.4.887 — 13 Aralık 2026

### Rapor kaydı ve koruma testi: yeni rapor elle sayı yazamaz

- Sonda raporları tek kayıt altında: MANAGED liste (6 rapor, sayı yalnız AUTO bloğundan) ve borç listesi; koruma testi kayıtsız yeni raporu ve MANAGED raporlarda blok dışı ölçüm sayısını yakalıyor. Adım ızgarası sinyali ve canlı tur kayması raporları JSON + blok düzenine geçti.

## 0.4.886 — 13 Aralık 2026

### Rapor sayısı tek yerde: ortak AUTO blok motoru

- Sonda raporlarının sayıları artık ölçüm JSON'undan üretiliyor: ortak reportBlocks motoru çekim kipleri raporuna ek olarak analiz ritmi, analiz churn'ü ve sıra ızgarası raporlarını da sonda koşumunda kendiliğinden tazeliyor.

## 0.4.885 — 13 Aralık 2026

### Çekim kipleri raporu JSON ile birebir

- Rapor sayıları ölçüm JSON'undan üretilmeye devam ediyor; yuvarlama kaybı kaldırıldı (üç ondalık), iddialar ölçüme bağlandı ve rapor-JSON eşitliği testle kilitlendi. Uçtan uca mutasyon denemesi: JSON değişince markdown elle düzenlenmeden tazelendi, gerçek ölçüm geri yüklenince dosya bayt bayt aynı kaldı.

## 0.4.884 — 13 Aralık 2026

### Çekim kipleri raporu ölçümden üretilir

- Rapordaki tablo ve sayılar artık sonda çıktısından (cekim-kipleri-olcum.json) üretiliyor; elle yazılan markdown, sonda koşumunda kendiliğinden tazeleniyor ve sayı tek yerde duruyor.

## 0.4.883 — 13 Aralık 2026

### Geçiş kareleri ve hücre imzası

- Kilit/bırakma geçişi her karede ölçüldü: 45 ve 104 örnekte karışık kare yok; 2B harita anahtarına hücre imzası eklendi (kare ve sayı aynıyken değer değişince yeniden çizilir).

## 0.4.882 — 13 Aralık 2026

### Hedef kilidinde 2B harita ve radar aynı alana geçer

- Radar diski çerçeve değişince yeniden kurulur; sonda 2B harita ve radar çerçevesini aynı örnekte ölçer (22/22).

## 0.4.881 — 13 Aralık 2026

### Kilit → kare sonda kanıtı: dolu nokta dilimi

- Sonda artık kendi ürettiği konum noktalarını panelin nokta musluğundan geçiriyor: kilit ve bırakma örneklerinde çizilen dilim dolu (72/60 nokta) ve frame + source + dilim aynı örnekte raporlanıyor. Üretim çizim/kilit mantığı değişmedi; yalnız sınama kapısına dilim teşhisi eklendi.

## 0.4.880 — 13 Aralık 2026

### Hedef kilidi → kare tazelemede sadeleştirme

- Davranış aynı: kilit kurulunca/bırakılınca kare yeni satır beklemeden çizilir. Kullanılmayan dönüş değerleri, tüketicisiz shotFrameKey tanı alanı ve yanlış yere düşen kamera açısı yorumu temizlendi.

## 0.4.879 — 13 Aralık 2026

### Hedef kilidi alanı hemen çizilir

- Hedef kilidi kurulunca/bırakılınca 3B sahne çerçevesi yeni satır beklemez: çekim alanı anahtarı değişince kare çizilmiş nokta dilimiyle aynı turda yeniden kurulur ve kip notu aynı anda yazılır (CANLI 3D). Çalışan arayüzde ölçüldü: kilit 138 ms, bırakma 110 ms, nokta listesi değişmedi (sonda 15/15).

## 0.4.878 — 13 Aralık 2026

### Çekim kipleri uçtan uca doğrulandı

- Sabit, hareketli ve hedef çekim kipleri çalışan arayüzde simüle konum iziyle ve kilitli hedefle ölçüldü: hareketli alan izi (9,50; 4,23) m'de 9,6 × 4,3 m, sabit alan 12 × 8 m'de sabit, hedef alanı kilitli hedefle 20,1 × 10,1 m; rapor reports/tarama/cekim-kipleri.md sayı ve ekran görüntüleriyle güncellendi.

## 0.4.877 — 13 Aralık 2026

### Hareket öngörülü eşleme üretimde açık: 665 replay'inde yeni kimlik 172 -> 77

- liveDetectionLedger'da hareket öngörülü bire-bir atama üretimde AÇIK (motionMatch=true). Kapı ölçeği replay süpürmesiyle 4 seçildi (kapı = 4 x kutunun büyük kenarı; maliyet = öngörü uzaklığı + boyut farkı + hız tutarsızlığı; temas reddi ve %10 belirsizlik kuralı korunuyor). Sabit yarıçap yolu motionMatch:false + matchRadiusCells ile yalnız A/B. Ölçüm (kayıt 665, metraj, 20 tur, 1600 satır): yeni kimlik 172 -> 77 (-%55), kaybolan satır 0, yeniden doğan kutu 0, taze tespit dizisi iki modda birebir aynı (son tur 20) yani cisim kaybı yok. 'Satir 173 kalsin' hedefi ile 'yeni kimlik 86 alti' uzlasmiyor: 173 satirin 153'u bayat kopya; kanit rapor tablosunda. Ayrica liveAnalysis'te null -> 0 donusen sayisal kapi hatasi duzeltildi (ledgerMotionGate null iken varsayilan artik dogru uygulaniyor). Komşu-ayrıştırma ve kenar teması testleri bu modda yeşil; tam paket 572 dosya, build ve diff temiz.

## 0.4.876 — 13 Aralık 2026

### Replay kimlik ölçüsü ledger.id'ye çevrildi: kayıp 0, koordinat churn'ü yanlış ölçüymüş

- liveBuildingReplayProbe artık kimliği ledger.id ile ölçüyor (önceden yuvarlanmış koordinat anahtarıydı; ızgara çözünürlüğü değişince aynı cisim başka anahtar üretiyordu ve 80 kayıp / 252 yeni kimlik sayıları yanlış churn'dü). Ayrıca kalan kayıplar sınıflandırılıyor (yeniden bağlanamama / kapsama dışı) ve aynı yerde yeniden doğan kutu sayılıyor. Ölçüm (kayıt 665, 20 tur, 1600 satır): kaybolan satır id ile 0-0, yeni kimlik 172-135, yeniden doğan kutu 0-0, kalan kayıp sınıfı 0/0/0. Hareket sürekliliği komşu cisimleri birleştirdiği için (liste 173 -> 136) üretimde kapalı. Komşu ayrı cisim ve kenar teması testleri süreklilik açıkken de geçiyor. Tam paket 572 dosya, build ve diff temiz.

## 0.4.875 — 13 Aralık 2026

### Hareket öngörülü eşleme eklendi (A/B): 665 replay'inde kaybı artırdı, üretimde kapalı

- liveDetectionLedger'a hareket sürekliliği eklendi: satır son iki ölçümden tur başına hız (entry.velM) taşır, sonraki turun kutusu öngörülür, kapı öngörülen merkez çevresinde kutu boyuyla ölçeklenir; maliyet = öngörü uzaklığı + boyut farkı + hız tutarsızlığı; bire-bir atama (untouched) ve %10 çakışma kuralı. A/B ölçümü (kayıt 665, metraj, 20 tur, 1600 satır): hareket kapalı 80 kayıp / 252 yeni kimlik / 0,179 oran; hareket açık 114 kayıp / 252 / 0,210 ve liste 173 -> 139 (komşular birleşti). Hedef tutmadı ve durum kötüleşti; bu yüzden motionMatch üretimde KAPALI, yol yalnız A/B. Sabit yarıçap yolu da bayrakla korunuyor. Bina gövdesi, prob/radar ayrımı, gerçek derinlik bozulmadı. Tam paket 572 dosya geçti; build ve diff temiz. Rapor: reports/canli-bina/yapi-gorunumu.md.

## 0.4.874 — 13 Aralık 2026

### Kimlik süreklilik kapısı eklendi; 665 replay'inde kimlik değişimi düşmedi

- liveDetectionLedger'a kimlik sürekliliği eklendi: örtüşme yoksa, arada boşluk varken ve boşluk <= 2 hücre ise aynı kutup + aynı boyut bandındaki eski satıra bağlanır (LEDGER_MATCH_RADIUS_CELLS=2, relinked sayacı, matchRadiusCells=0 ile A/B). Ölçüm (kayıt 665, metraj yolu, 20 tur, 1600 satır): kaybolan satır 80 -> 80, yeni kimlik 252 -> 252, kimlik değişimi 0,179 -> 0,179 — HEDEF TUTMADI: kutu kayması 2 hücreden büyük olduğu için kapı devreye girmiyor, sınırı büyütmek komşu cisimleri birleştirir. Bina gövdesi, prob/radar ayrımı ve gerçek derinlik davranışı bozulmadı. Tam paket 572 dosya geçti; build ve diff temiz. Rapor: reports/canli-bina/yapi-gorunumu.md.

## 0.4.873 — 13 Aralık 2026

### Canlı yapı görünümü: kalıcı satır, bina gövdesi, gerçek derinlik

- Üç şikâyet koddan düzeltildi. (1) Kalıcılık: defter geri çekme penceresi 10 -> 40 tur (LEDGER_RETRACT_PASSES); metraj yolu replay'inde (kayıt 665, 20 tur, 1600 satır) turdan tura kaybolan satır 104 -> 80 (-%23), liste 149 -> 173 ve hiç kısalmıyor. (2) Biçim: büyük metal ayak izi artık 'building' — simetrik iki kademeli kütle + dam (buildBuilding, building-base/-top/-roof), ayrı renk STRUCTURE_COLORS.building; 40 sabit kayıtta bina 0 -> 4, anomali alanı 25 -> 21; simetri ölçülemezse biçim 'çizim kararı' olarak işaretlenir (shapeEvidence). Prob/radar artık role=probe/radar ve 'PROB · RADAR' etiketi taşır; silindir tespit sanılmaz. (3) Derinlik: gövde kotası merkez yerine ÜST = ölçülen derinlik (-derinlik - boy/2); bina -derinlik; hiçbir gövde yüzeyin üstüne çıkmaz. Testler: buildingBody 7, liveScene +3, structureTiers/liveDepthCue beklentileri yeni kurala çekildi; tam paket 6886 test geçti. Rapor reports/canli-bina/yapi-gorunumu.md.

## 0.4.872 — 12 Aralık 2026

### Yapı görünümü ölçüldü: tünel gövdesi 0, yüzey yerleşimi 0, tespitlerin yarısı iz

- Operatör bildirimi (bina taraması: yapılar hemen siliniyor, tünel gibi ve yüzeye yakın çiziliyor) 40 sabit kayıtta ölçüldü. 144 tespit: metal 77, trace 67; biçim metal 57, belirsiz 46, anomali alanı 25, dikey metal 16; tünel gövdesi 0. Sahnede görülen silindir/koni sanal prob + radar diski, tespit değil. Yanlış yüzey yerleşimi 0/144 (dikey olmayan gövde |kota|<2 iken derinlik>3: yok); yüzeyden başlayan 16 gövde tasarım gereği dikey metal. Medyan derinlik 8,6 m. Defter satırı ancak 10 tur bulunamazsa geri çekiyor; görünen kaybolma iz sınıfından ve taze/bayat ayrımından. Operatörün kaydı (3055 satır) 40 turluk replay'de 0 tespit veriyor, kaydın kendi analysis.json'u da 0 — ekrandaki 111 satır bu dosyadan üretilemiyor (kayıt canlı yazılırken alınmış). Üretim/çizim değişmedi. Yeni sonda + 5 kural testi; tam paket 6777 geçti, build ve diff temiz.

## 0.4.871 — 12 Aralık 2026

### Yerel derinlik tutarlılığı ölçüldü: dikey gövdeyi ayırt etmiyor

- Derinlik ızgarası canlı yolun dönen analiz nesnesinde hiç yoktu (depthGrid yalnız assembleStructures seçeneği, liveAnalysis.js:739); 'boş döndü' notu buydu. Aynı üretim fonksiyonu (analyzeDepth, aynı ntRange/cellSizeM) ile 40 kayıtta yeniden ölçüldü. Yerel derinlik boşluğu (aday derinliği - 1-2 hücre halkası medyanı): gerçek medyan 0,83 m (49 aday), blok 2x2 0,97, 3x3 1,17, 4x4 1,00, 5x5 1,08, tam karıştırma 1,77. <=0,5 m eşiğinde gerçek 11/49, kontrol 14-19 -> ayrışmıyor; dikey gövdelerde kontrol daha tutarlı (0,53 m). Kapıya derinlik koşulu eklenmedi, çizim değişmedi. Ayrıca kayıt kümesi sabitlendi (reports/canli-bina/dikey-govde-olcum-kayitlari.json) çünkü uygulama kayıt yazarken 'en yeni 40' kayıyordu (aynı sonda 64 <-> 49 aday). Tam paket 6771 geçti, build ve diff temiz.

## 0.4.870 — 12 Aralık 2026

### Dikey metal kapısı blok kontrolüyle yeniden ölçüldü: ayrıştırmıyor

- Blok içi (2×2–5×5) karıştırma kontrolü aynı 40 gerçek kayıtta koştu: dikey gövde gerçek 20 (10/40 kayıt), blok 3×3 32 (11/40), 4×4 27, 5×5 24, 2×2 15, tam karıştırma 0. Komşuluk korununca kontrol gerçeğe eşit/üstün; kapı ayrıştırmıyor. Alternatif kapılar (benzer ayak izi/güç/ızgara hizası, ≥2 komşu) da ayırmıyor. Üretim davranışı değişmedi; 'ayrıştırıcı sınıf' iddiası geri çekildi, sınıf metal tespitinin dikey çizim biçimi olarak kalıyor. Yeni blok kontrol sondası + 2 test, tam paket 6766 geçti. Rapor: reports/canli-bina/dikey-govde-blok-kontrol.md.

## 0.4.869 — 12 Aralık 2026

### Dikey metal sınıfı ayrıştırıcı oldu: aynı derinlikte komşu

- Dikey metal artık aynı derinlikte (±0,5 m) 5 m içinde ikinci kompakt metal komşu ister; komşusuz aday metal olarak kalır ve dikey gövde çizilmez (tespit silinmez). Ölçüm (40 gerçek kayıt): dikey gövde 20 (10/40 kayıt), karıştırılmış kontrol 0 (0/40); aday kabulü 20/64 gerçek, 0/48 kontrol. Tek başına z-skor/genlik/derinlik/katılık ayrımı yok (AUC 0,41–0,54), komşuluk AUC 0,65. Gerçek kayıtta sahne 1 dikey gövde + '1 dikey metal' sayacı; yeni 9 test, tam paket 6764 geçti. Rapor: reports/canli-bina/dikey-govde-rapor.md.

## 0.4.868 — 12 Aralık 2026

### Dikey metal gövdesi: gerçek kayıtta dikey çizim

- Metal tespiti kompakt ayak izi + ölçülen derinlik taşıyorsa dikey metal (kolon/donatı) sayılır ve yüzeyden derinliğe inen çubuk olarak çizilir; sahne ve liste dikey sınıfını sayar. Ölçüm: 40 gerçek kayıtta 64 dikey gövde (kontrol 48), gerçek uygulama ekranında 2 dikey gövde + '1 dikey metal' sayacı; yeni 11 test, tam paket 6755 geçti. Rapor: reports/canli-bina/dikey-govde-rapor.md.

## 0.4.866 — 12 Aralık 2026

### Dikey yapı (kuyu) sınıfı eklendi

- HİBRİT sınıflarına KUYU (DİKEY) eklendi: dar ağız ölçü bandı + dört yanı kapalı ağız halkası kapısı; kanıtı geçen aday komşuluk kapısına takılmaz (kuyu ağzının çevresi zorunlu yüksektir). 3B gövde yüzeyden iner, boy ölçülen model derinliğidir; kuyu metal yuvası sayılır. Ölçüm: 586 kayıtta gerçek kuyu 0, karıştırılmış kontrol 0, yapay kuyu 40/40. Yeni sonda scripts/shaftTypeProbe.mjs, rapor reports/canli-bina/dikey-yapi.md.

## 0.4.865 — 12 Aralık 2026

### İz iç derinliği: objenin kendi hücrelerinden bant

- İz (trace) derinliği artık modelin taban değeri değil: kümenin kendi hücrelerindeki derinlik aralığı ('6.9–10.9 m iç derinlik'). Tek hücreli/tek değerli kümede bant yazılmaz; tünel/boşluk kapıları ve sinyal→derinlik davranışı değişmedi. Ölçüm: 581 kayıtta 940 izin 471'i (%50,1) bant taşıyor; rapor reports/canli-sinyal/iz-ic-derinligi.md.

## 0.4.864 — 12 Aralık 2026

### Plan kapandı: 0.4.863 ölçümü ve yayın kaydı

- Uygulanabilir açık plan maddesi yok: kalan maddeler gerçek tünel kaydı, annotation oturumu ve ikinci kamera/donanım bekliyor. Bu yüzden yeni kod yok; 0.4.864 çalışma ağacındaki 0.4.863 içeriğini taşır (2 hücrelik duvar parçası ölçümü, sonda + rapor) ve latest.md plan durumunu yazar. Tohum eşiği ve üretim kodu değişmedi: kanıt ince duvar demedi.

## 0.4.863 — 12 Aralık 2026

### Tohum eşiğindeki 2 hücrelik duvar parçası ölçüldü

- 581 gerçek kayıtta 2 hücrelik duvar parçaları süpürüldü: pay gerçekte %51,1/%57,6/%65,7, karıştırılmış kontrolde %83,0/%92,3/%94,8; parçaların yalnız %41,4'ü yalıtılmış, iki hücresi de komşulu olan %45,1. Kanıt ince duvar demedi: tohum eşiği ve üretim kodu değişmedi. Sonda scripts/wallSeedThresholdProbe.mjs, rapor reports/canli-bina/tohum-esigi-parca.md.

## 0.4.862 — 12 Aralık 2026

### Çizim doğrulaması: manyetik iz, doğrulanmış yapıdan ayrıldı

- 573 kaydın üretim çiziminde tünel 5→0, boşluk 914→0, oda 4→0; düşük alanlar gri 'manyetik iz' (923) olarak gösterilir ve yapı sayılmaz. Tünel yalnız duvar kapsamı ≥0,5 ile doğrulanır; karıştırılmış kontrol yapısal iddia 0↔0. Metal 2189 korunuyor. Regresyon testi ve plan görseli eklendi.

## 0.4.861 — 12 Aralık 2026

### Bina çizimi bilinen yapıya karşı doğrulandı

- 573 kayıtta çizim sınıfları yer gerçeğiyle karşılaştırıldı: metal 2189 (donatı, beklenen), tünel 5, boşluk 914, oda 4. Düşük iddialar karıştırılmış kontrolden az; eşik değişmedi. Sonda ve rapor eklendi.

## 0.4.860 — 12 Aralık 2026

### Tur derinlik referansı kayması tünel kapısı kararında ölçüldü

- p90 1,07 m referans kayması aynı aday derinliğinde 2498 tespitin 25'inde (%1,0) kapı kararını çeviriyor; eşik değişmedi. Sonda ve iki rapor güncellendi.

## 0.4.859 — 11 Aralık 2026

### Derinlik kararlılığı: tek tanım, taban çizgisi açık

- Aynı tanımla (eşleşmiş hücre çifti, 1 m tolerans) tam örneklemde düzeltme öncesi p50 1,73 m · p90 6,02 m. Kullanıcının 1,72 m değeri bir p50'dir, ortalama değil: aynı verinin ortalaması 2,44 m. Kullanıcı tanımıyla önce→sonra: ortalama 2,44 → 1,97 m, p90 6,02 → 5,10 m, sınıf değişen çift %35,1 → %27,0. Sonda ortalama ve tanım bölümü ekledi; iki rapor tek tanıma hizalandı.

## 0.4.858 — 11 Aralık 2026

### Derinlik kayması: girdi 3×3 ortalaması

- Aynı yerdeki derinlik hücresi turlar arası |Δ| p50 1,94 → 1,28 m (p90 6,00 → 4,38 m), sınıf değişen çift %35,8 → %22,5. Sinyal parçası 3×3 komşuluk ortalamasından (merkez 2×); eşik eklenmedi, yayılım/toprak çarpanı değişmedi. Yeni ölçüm sondası ve rapor eklendi.

## 0.4.857 — 11 Aralık 2026

### Derinlik kapısı: mutlak kesim gerekli mi — gerçek kayıtlarla ölçüldü

- 551 kayıt/2192 tur ile ölçüldü: ayrışma yok, mutlak kesim göreli kapıyı sıkılaştırmıyor; eşik değişmedi. Yeni sonda + rapor.

## 0.4.856 — 11 Aralık 2026

### Canlı liste: 40/41 sınırı gerçek motorla ve görsel yerleşimle doğrulandı

- 40 ve 41 tespit sınırı sentetik analiz yerine uygulamanın kendi analiz motoruyla (analyzeLiveCells) Chromium'da koştu; 40'ta 40 satır/çubuk gizli, 41'de 40 satır/1 gizli, 'Tümünü göster' 41 satır ve 41. satır seçilebilir. 40 satırın kaydırma alanı ölçüldü (liste iç kırpma yok, panel kaydırıyor, son satır tam görünür) ve ekran görüntüleri alındı.

## 0.4.855 — 11 Aralık 2026

### Canlı liste: 40 satır sınırı gerçek arayüzde doğrulandı

- Gizli satır çubuğu 40 tespitte artık gerçekten gizleniyor ([hidden] satır içi flex'e yenilmiyordu). Gerçek Chromium'da 45 tespitle düğme tıklaması, gizli 45. satırın gerçek fareyle seçilmesi, geri dönüş ve dar panel yerleşimi 29/29 kontrolle ölçüldü (scripts/rowLimitPanelProbe.mjs).

## 0.4.854 — 11 Aralık 2026

### Canlı liste: 40 satırdan sonrasına erişim

- Tespitler kartına 'Tümünü göster' düğmesi eklendi: sınır kalkınca gizli satırlar listeye girer ve seçilebilir; düğme sınırlı listeye döndürür. Panel testi 45 tespitle gizli son satırın seçildiğini doğrular.

## 0.4.853 — 11 Aralık 2026

### Metal birleştirme varsayılan açık, eşik donatı ağına kalibre

- Metal öbeği artık varsayılan açık. 1 hücrelik boşluk eşiği 536 gerçek kayıtta ölçüldü: donatı ağını (en büyük metal öbeği) tek parça yapan en büyük bağ boşluğu p50 2,38 m; ağ oylarının medyanı 3 hücre. Eşik 1 → 3 hücreye çekildi. Ölçüm: reports/metal-birlestirme/esik-olcumu.md.

## 0.4.852 — 11 Aralık 2026

### Dar panel ve saha kartında ağaç/kategori render ölçümü

- Gerçek Chromium sondası 380 px dar panelde ve saha kart düzeninde canlı 3B ağacını, radar ağacını ve kayıt kategorilerini ölçer: girinti 13,9/17,6/19,3 px, ok görünür, taşma 0, radar 40 satırda kaydırıyor, ADAY ilk kategori. 34/34 kontrol geçti; kayıt paneli ekran görüntüsü de üretiliyor.

## 0.4.851 — 11 Aralık 2026

### Ağaç girintisi ve radar satır numarası — gerçek render doğrulaması

- Canlı 3B listesinde üye satırları artık girintili (sınıf kuralı liste kuralına yeniliyordu). 3B radar düz listesinde satırlar 1, 2, 3… diye numaralanır (hepsi 0 yazıyordu). Gerçek Chromium'da 20/20 ölçüm geçti; kayıt kategorisinde Aday grubu en üstte kilitlendi.

## 0.4.850 — 11 Aralık 2026

### Birleşik obje ağacı: canlı 3B, radar ve kayıt kategorisi

- Canlı 3B ve 3B radarda birleşik objeler ağaç olarak gösterilir; varsayılan kapalı, gövdeye tıklayınca üyeler aşağı doğru açılır. Kayıt analizinde satırlar türe göre gruplanır, adaylar en üstte durur.

## 0.4.849 — 11 Aralık 2026

### Canlı liste sınırı: 40/41 davranış kanıtı

- Gerçek panelde 45+ tespitli analizde liste tam 40 satır üretir; kalan satırlar DOM'a hiç girmez. 40 ve 41 sınır durumları testle kilitli; teşhis nesnesi satır/gizli/toplam sayılarını verir.

## 0.4.848 — 11 Aralık 2026

### Canlı liste: görünür satır sınırı ve öncelik

- Canlı liste en çok 40 satır gösterir; sıra onaylı → ayak izi → tazelik, gizlenen sayı satırda yazılır. matchAnchor canlıda açık, oynatmada kapalı — testle kilitli.

## 0.4.847 — 11 Aralık 2026

### Bina ayak izi modu: dış gövde tek BİNA

- Canlı 3B birleştirmede yeni BİNA düğmesi: bina ayak izi modunda boşluk, tünel ve oda üyeleri tek BİNA gövdesinde toplanır; iç duvarlar üye satırı olarak listelenir. Düğme varsayılan kapalı.
- Bina gövdesinin ölçüsü üyelerin ölçülen birleşimidir; ölçülemeyen boyut yazılmaz ve metal üye sayılmaz.
- Test: odaklı 7 dosya 276 geçti, tam JS paketi 6625 geçti · 80 atlandı · 0 hata; build temiz.

## 0.4.846 — 11 Aralık 2026

### Güncelleme kopyasında yedek ve geri dönüş

- Kopyalama yardımcısı eski Votex.exe dosyasının yedeğini kopyalamadan önce alır; kopya yarım kalırsa eski ikili geri yüklenir ve sonuç dosyası restored=1 yazar. Yedek yalnız başarılı kopya ya da başarılı geri dönüşten sonra silinir; ilk kurulumda yarım dosya kaldırılır. Hata enjeksiyonuyla ölçüldü.

## 0.4.845 — 10 Aralık 2026

### Ship not yazımı: kabuk kaçışı temizlenir

- Ship artık -m metnindeki kabuk kaçış artığını yayın notuna yazmaz; tırnak "Analiz Et" gibi düz görünür. 0.4.844 notundaki bozuk satır bu sürümde temiz.

## 0.4.844 — 10 Aralık 2026

### Birleştirme düğmesi ölçümü: yedek yol görünür

- Ölçüm sondası "Analiz Et" yedeğini rapora ve kontrol satırlarına yazıyor; tarayıcı 3/3 (27/27), yayın ikilisi 32/32. Ürün davranışı değişmedi.

## 0.4.843 — 10 Aralık 2026

### Birleştirme düğmeleri listeyi gerçekten değiştirir

- TÜNEL/ODA düğmeleri ölüydü: birleşik gövde sınıfı yalnız birim ölçüsünden okunuyordu; birim bandı okunamıyorsa biçim artık ölçülen birleşik ayak izinden okunur (aynı bant tablosu). Ayrıca 1 hücrelik komşuluk toleransı 2 ondalığa aşağı yuvarlanıp 0,484 hücrede 0,48'e kırpılıyordu; tolerans tavan yuvarlanır (boşluk + metal öbeği). Gerçek tarayıcıda dört düğme de listeyi değiştirip geri döndürüyor (27/27), yenileme korunumu geçti; ölçüm kalıcı testle kilitli.

## 0.4.842 — 10 Aralık 2026

### Birleştirme düğmeleri listeyi yeniliyor

- Sınıf düğmesi artık analizi üretim yolundan yeniden koşar; eskiden yalnız eski analiz yeniden basılıyordu ve liste değişmiyordu.
- Kilit: üç boşluk sınıfı kapanınca analiz künyesi 'boşluk birleştirme kapalı' yazar.
- Ölçüm: livePanel 120/120, ui/live 1 649/1 649, build ✓.

## 0.4.841 — 10 Aralık 2026

### Boşluk içi metal kuralı tek modülde, dürüst durum satırı

- Boşluk içi metal kararı tek modülde (ui/live/metalInVoid.js): ayak izi, derinlik ve etiket sınıfı aynı yerden gelir; canlı analiz yalnız bu sonucu taşır, ikinci kural yok.
- Panel künyesi ölçülmeyeni uydurmaz: kutusu ölçülemeyen metal için 'boşluk ayak izi ölçülmedi' yazılır; yuva var ama metal içinde değilse metal/yuva sayısı ve en yakın mesafe, derinlik tutmuyorsa 'derinlik uyuşmuyor' satırı yazılır.
- Gerçek arşivde etiket kanıtı: 477 kayıtta 3033 metal ve 1963 yuva, 4 kayıtta 4 iç etiket; sonda 20 koşunun 18'inde BOŞLUK İÇİ METAL yazıldı (rapor reports/canli-sinyal/metal-bosluk-etiket-kaniti.md).

## 0.4.840 — 10 Aralık 2026

### Boşluk içi metal: gerçek veri ölçümü + dürüst künye + canlı düğme kanıtı

- Sonda tek void/tunnel/chamber tespitini de yuva sayar; 15 kayıtta 285 yuva, 723 metal, içinde 0 (geometri). Panel artık 'boşluk ayak izi ölçülmedi' / 'hiçbiri metali içermiyor' / 'derinlik uyuşmuyor' durumunu künyede yazar; mergeNote süzgeci kaldırıldı. Dört birleştirme düğmesi Vite+CDP canlı sayfada gerçek tıklamayla 18/18 doğrulandı.

## 0.4.839 — 10 Aralık 2026

### Boşluk · tünel · oda · metal birleştirme düğmeleri

- CANLI 3D analiz kartına dört birleştirme sınıfı düğmesi eklendi (boşluk, tünel, oda, metal). Metal tespiti ölçülen boşluk ayak izinin içindeyse satır 'TÜNEL İÇİ METAL / ODA İÇİ METAL / MEZAR İÇİ METAL / SANDIK İÇİ METAL / BOŞLUK İÇİ METAL' etiketi alır. Metal öbeği varsayılan kapalı.

## 0.4.838 — 10 Aralık 2026

### İsim penceresi: tek satır kanıt ekranları

- Klavye sondası hızlı ad satırını baştan ve sondan ekran görüntüsüne alır; satır sayısı ölçümü JSON'a yazılır. Ürün davranışı değişmedi.

## 0.4.837 — 10 Aralık 2026

### İsim penceresi: hızlı ad düğmeleri tek satırda

- 440 px panelde 8 hızlı ad düğmesi 7+1 sarıyordu; liste artık sarmaz (flex-wrap nowrap) ve taşan kısım yatay kaydırmayla gelir. Klavye sondası satır sayısını da ölçer.

## 0.4.836 — 10 Aralık 2026

### İsim penceresinde klavye yolu

- Tab artık pencere içinde döner: isim girdisi → hızlı ad düğmeleri (ad + ×) → Kaydet → Hayır; odak arkadaki panele kaçmaz.
- Klavye odağı görünür: girdi ve ad düğmeleri mavi halka alır; clip-path taşıyan Kaydet/Hayır içe çizilmiş halka alır.
- Ölçüm: kurulu 0.4.835'te 5/8 (Tab 16 kez dışarı, Kaydet/Hayır halkası kırpık); düzeltilmiş ikilide sonda 8/8 yeşil — 19 durak, 0 dışarı, Escape tarih-saat, Enter yazılan ad.

## 0.4.835 — 9 Aralık 2026

### isim hızlı seçim sondası scripts/ altında

- Kurulu uygulamada hızlı ad seçimini ölçen sonda tmp/verify'den scripts/isimHizliSecimKuruluProbe.mjs'ye taşındı; npm run test:e2e:record-name-installed eklendi; 13 hükmün kuralı 18 birim testle kilitlendi; uygulama yoksa atlanır (çıkış 0).

## 0.4.834 — 9 Aralık 2026

### Kaydı başlat düğmesi katlama kapalıyken de erişilir

- Kapalı OTURUM KAYDI katlaması içindeki başlat/durdur düğmesi boyanmıyordu; gerçek tıklama tarama kartına gidiyordu. Düğme satırı katlamanın dışına taşındı, her zaman görünür. Katlama yalnız uzun notları saklar.

## 0.4.833 — 9 Aralık 2026

### Hızlı ad listesinden ad gizleme

- İsim penceresindeki her hızlı ad düğmesinin yanına × eklendi: basınca o ad listeden gizlenir, tercih arayüz belleğinde kalır ve ad bir daha düğme olmaz; boşalan yeri bir sonraki (daha eski) ad alır. Gizleme adı SİLMEZ (ad tek depoda, analiz notunda kalır) ve kaydetme yolunu değiştirmez. Panelden kayıt başlatmak için OTURUM KAYDI katlaması açılmalı (kapalıyken düğme boyanmaz). Ölçüm: recordNamePrompt 24/24 · uiMemory 58/58 · linkWiring 42/42 · build ✓.

## 0.4.832 — 9 Aralık 2026

### Isim penceresine hizli ad secimi

- Kayda isim ver penceresi son kullanilan adlari (analiz notlarindan) dugme olarak sunar; dugme yalniz girdiyi doldurur, ad yine tek depoya yazilir.

## 0.4.831 — 9 Aralık 2026

### Gercek cihazla isim penceresi gozlemi

- Isim penceresi gercek ELIC V2 (COM3) baglantisiyla acildi, Hayir gercek fareyle tarih-saat adini diske yazdi, bolutler listede acilip gorundu. Gercek veri akmadi: 2 port x 5 hiz denemesinde bayt yok, yeni kayit 0 bayt. Sonda gercek mod + lisans kapisi yarisi duzeltildi.

## 0.4.830 — 9 Aralık 2026

### Oturumun tamamini art arda oynat

- Kayit listesindeki oturum basligi artik butun bolutleri TEK akis olarak acar: 1. bolutten baslar, carryBytes zincirini Rust birlestirir, oynatma autoplay ile kosar. Tek dosya acma yolu satirda kalir. Olcum: 7 oturum, 50 bolut, 1 336 195 B, satir surekliligi 7/7.

## 0.4.829 — 9 Aralık 2026

### Bolutlu kayit: sonraki adimlar plani

- Bolutlu kayit ve isimlendirme hatti icin sonraki adimlar deger sirasina konuldu; siralama, gerekce ve YAPMA listesi reports/kayit/bolut-gorunumu-ve-ad-penceresi.md bolum 9.
- Davranis DEGISMEDI: bu surumde kod degisikligi yok. Surum yalniz plani ve dogrulanmis durumu tasir.
- Kapilar: test:js · build · cargo check · git diff --check (kapi kirmizi olursa paket kanala yazilmaz).

## 0.4.828 — 8 Aralık 2026

### Ad penceresi ve bölüt etiketi masaüstünde ölçüldü

- Gerçek bölütlü kayıtlarla paketlenmiş uygulamada ölçüm: isim penceresi önde görünüyor, Hayır tarih-saat adını diske yazıyor (08.12.2026 22:22), listede bölüt 3/3 · 2/3 · 1/3 var. Sınama kapısı yalnız ölçüm içindir, üretimde kapalı.

## 0.4.827 — 8 Aralık 2026

### İsim penceresi kayıt başlangıcında

- CANLI 3D 'Kaydı başlat' ve ARAÇLAR kayıt başlatma aynı ad penceresini açar; soru startSessionRecording içinde tek yerden yönetilir, yeniden bağlanmada sorulmaz, aynı tıklamadan gelen ikinci başlatma düşürülür.

## 0.4.826 — 8 Aralık 2026

### Bölüt listesi ve kayda isim penceresi

- Bölütler listede ayrı ayrı görünür: künyedeki sessionId + segmentIndex ile 'bölüt 2/3' etiketi (tek bölütte ve künyesiz kayıtta basılmaz); operatör adı bölüt dönüşünde yeni dosyaya taşınır (inherit_analysis_name).
- Canlı bağlantı elle başlatılınca 'Kayda isim ver' penceresi açılır; ad verilmezse kayıt tarih ve saatle adlandırılır (gg.aa.yyyy ss:dd). Ad tek depoya (analiz notu) yazılır; yeniden bağlanmada sorulmaz.

## 0.4.825 — 8 Aralık 2026

### Periyotlu kayıt: önemli bulguda bölüt dönüşü

- Onaylanmış önemli bulguda kayıt satır sınırında kesilip yeni dosya açılıyor (Rust link_record_rotate → session_record::rotate): son \n'e kadar yaz, kalan baytı carry olarak yeni dosyaya taşı, sha'yı dosyadan yeniden oku; künye sessionId/segmentIndex/previousSegment/carryBytes/sessionRows/trigger taşır. Tetik eşikleri tek yerde (onay 3 tur · en az 20 s · 180 s tavan), ızgara/defter/iz bölüt dönüşünde sıfırlanmaz, kimlik bastırma ve min-süre bloke korunur.
- Panel dönüş yolu ayrı modülde (ui/live/segmentRotate.js: tek uçuş + kayıt kapısı); Win32'de append-only dosyada set_len erişim engeli verdiği için kayıt read+write açılıp imleç her yazımda sona alınıyor. Ölçüm: gerçek .bin dönüşü bayt bütünlüğüyle — 1 336 527 = 452 077 + 884 450 (33 409 satır), 215 403 = 191 550 + 23 853, 234 359 = 79 848 + 108 666 + 45 845; carry 0, kırık satır 0. Rust lib 505 passed · 0 failed · 13 ignored, JS 6 425 passed · 76 atlandı, build 7,67 s.

## 0.4.824 — 8 Aralık 2026

### Ortak çubuk: sessiz hücreler kapandı, radar Analiz et yalanı düzeldi

- Üç ölçüm ekranının ortak çubuğu (Sığdır · Temizle · Analiz et · CSV) artık her hücrede görünür satır yazar: KAYIT Sığdır 'Kadraj kuruldu · N tespit' ya da sebebi (kadraj kutusu / kamera pozu kurulamadı), CANLI Sığdır içerik yokken kadraj KURMAZ ve 'Kadraj kurulmadı: ölçüm noktası yok' der, RADAR CSV kendi durum çubuğuna 'N yakalanan obje yazıldı (CSV) — yol' basar (gizli live-capture-note'a bel bağlamaz). Onay dili tek modülden gelir (ui/app/screenActionText.js → fitStatusText); ekran başına ikinci biçim yazılmaz.
- 3D RADAR 'Analiz et' YALAN SÖYLÜYORDU: runLiveAnalysisBody hiçbir değer döndürmediği için köprü sonucu undefined görüp analiz KOŞARKEN bile 'Analiz için ölçüm yok' yazıyordu (ölçüldü: radar sekmesi, 625 hücre, liste ve gövdeler tazelendi, satır yalan söyledi). Gövde artık analiz anlık görüntüsünü döner; tıklama 'Analiz koştu' der. Hatayı gizleyen sahte köprü testi yerine matris hücresi tam metni bekler.
- Ölçüm: 3 ekran × 4 eylem matrisi (12 hücre GERÇEK tıklama) sessiz hücrede kırmızı yanıyor — mutasyonla doğrulandı (radar CSV yazımı kapatılınca 'SESSİZ HÜCRE: 3D RADAR/CSV'). Hedefli 64 test, tam paket 6385 geçti; rail testi radar sekmesinin CANLI 3D panelini bağladığını kilitler (köprünün önkoşulu).

## 0.4.823 — 8 Aralık 2026

### Radar Sığdır görünür onay verir

- 3D RADAR'da Sığdır tıklanınca durum satırı kadrajın kurulduğunu ve kadraja giren ölçülen çerçeveyi söyler ('Kadraj kuruldu · ölçülen 6.0×4.0 m · tepe derinlik 2.0 m'); ölçüm yoksa sebebi yazar ('Kadraj kurulmadı: ölçülen derinlik hücresi yok') — yetkili çerçeve tek başına ölçüm sayılmaz, içine çizilmiş hücre/tespit/iz yoksa kutu uydurulmaz. Metin tek kurucudan (radarFitStatusText) gelir, işleyici kendi cümlesini yazmaz; gerçek tıklama testi başarı ve sebep yolunu birlikte kilitler.

## 0.4.822 — 8 Aralık 2026

### KAYIT CSV indirmesi görünür onay yazar

- KAYIT ANALİZİ'nde CSV tıklanınca durum satırı kaç satırın hangi adla yazıldığını söyler ('… · CSV: 12 satır → …-analiz.csv'); indirme artık sessiz değil. Durum satırı tek kurucudan (analysisStatusText) kurulur, ikinci biçim yazılmaz. Gerçek tıklama testi dosya adı + içerik + durum satırını birlikte kilitler (mutasyonla kırmızı doğrulandı).
- Bu sürüm setup hattından çıkar: NSIS + Inno Setup tek paket, sessiz kurulum duman testi ve kanal yayını aynı koşumda doğrulanır.
- VOTEX 0.4.822 Windows setup üretildi.

## 0.4.821 — 8 Aralık 2026

### Ortak eylem çubuğu: Sığdır ve CSV gerçek tıklamayla kilitlendi

- Radar ve kayıt Sığdır ile kayıt CSV artık gerçek tıklamayla, kullanıcının gördüğü sonuçtan doğrulanıyor: radar kadrajı gerçek kamerayla (ölçüm yokken 'Sığdırılacak ölçüm yok', hücre varken kamera oturur), kayıt Sığdır kadrajı kamera çağrısıyla (yeniden analiz yok, sonuç yokken kapalı), CSV indirme adı ve içeriğiyle. CANLI 3D bacağı gerçek panelle, paylaşılan DOM taklidi üzerinden koşar; üç mutasyonla kırmızı doğrulandı.

## 0.4.820 — 7 Aralık 2026

### Hook kapıları: statik import denetimi ve yük altında sıkı kapı

- test:hooks:strict tek komutluk kapı (sıkı küme H=50, --full tüm paket H=1000, 20 yakıcı); hookPreloadGate hook gövdelerinde import ve alt süreç çağrısını yakalar; test gövdesi import'ları COLLECT'e alındı, dtaRead sondası hook'tan çıkarıldı, unifiedPanel poller tekleştirildi.

## 0.4.819 — 6 Aralık 2026

### Birleşik obje ve DTA köprü arızaları testle kanıtlandı

- Yeraltı derinliğindeki birleşik hedeflerin sahneye doğru konum/derinlikle eklendiğini gösteren başsız test eklendi; katman artık state.legacyFieldModel'i okuyor. DTA köprüsü için geçici bind hatasından sonra port serbest kalınca açılmayı ve 'köprü açık' olayının yayınlanmasını simüle eden Rust testi eklendi (bind_with_retry + BridgeEvent.payload). Her iki test düzeltme geri alınınca kırmızı, düzeltmeyle yeşil doğrulandı.

## 0.4.818 — 6 Aralık 2026

### Birleşik obje butonu state modelini okur

- Birleşik obje haritası kullanılabilirliği sahnenin bayat fieldModel'i yerine state.legacyFieldModel'den okunur; ilk taramada buton kapalı kalmıyor. DTA köprüsü bind başarısız olunca 5 sn'de bir yeniden denenir (oturum boyunca 'Köprü kapalı' donmuyor). Canlı tespit takip raporundaki yutulmuş başlık onarıldı; sourceFingerprint git testinin zaman aşımı gerçek yüke çekildi.

## 0.4.817 — 6 Aralık 2026

### Birleşik obje butonu state modelini okur

- Birleşik obje haritası kullanılabilirliği sahnenin bayat fieldModel'i yerine state.legacyFieldModel'den okunur; ilk taramada buton kapalı kalmıyor. DTA köprüsü bind başarısız olunca 5 sn'de bir yeniden denenir (oturum boyunca 'Köprü kapalı' donmuyor). Canlı tespit takip raporundaki yutulmuş başlık onarıldı.

## 0.4.816 — 6 Aralık 2026

### Elle yön son doğrulamayı tamamlar

- CANLI 3D'de elle girilen cihaz yönü yönlendirmeyi ve son doğrulama satırını tamamlar; ⚑/kanıt hattı yalnız ölçülen açıyı taşımaya devam eder. 🧭 Elle yön ve ↺ Ölçüme dön düğmeleri eklendi, başsız panel testleriyle kilitlendi.

## 0.4.815 — 6 Aralık 2026

### Kurulum paketi — canlı liste iz çapası (0.4.812 kodu)

- 0.4.812 ile AYNI kod: canlı 3D listesinde iz kimlik çapası (matchAnchor) iz katmanına bağlı; aynı cisim her yenilemede yeni iz açmıyor, komşu yapı zincirleme yutulmuyor. Yeni makinede denemek için NSIS + Inno kurulum paketi bu sürümle çıktı.
- Kurulum paketi uygulama içi kanalla aynı ikiliyi taşır; duman testi iki setup'ı sessizce kurup kaldırır, kanal ve güncelleme ekranı ayrıca doğrulanır.
- Test altyapısı: 530 dosya paralel koşarken ağır kurulum kancaları 10 s'de yanlış kırmızı üretiyordu; hook sınırı 30 s'ye çekildi (assert'ler ve test süreleri değişmedi).
- VOTEX 0.4.815 Windows setup üretildi.

## 0.4.812 — 6 Aralık 2026

### Canlı listede iz kimlik çapası

- Canlı 3D listesi iz katmanını okuduğu için kimlik çapası (matchAnchor) iz katmanına da bağlandı: aynı cisim her yenilemede yeni iz açmıyor, komşu yapı zincirleme yutulmuyor. Oynatma yolu değişmedi (çapa orada kapalı).
- Gerçek Vite+Chromium sayfasında e2e kanıtı: npm run test:e2e:live-track-anchor 11/11 (çapa açık 2 iz / kapalı 1 iz, sayfa hatası 0).

## 0.4.811 — 5 Aralık 2026

### Kilit geçmişi tek durumda

- Kilit kayma telafisi sadeleştirildi: konum geçmişi ikinci bir panel dizisi yerine kilidin kendi alanında taşınır; sonda aday listesindeki yinelenen model kaldırıldı ve ölçüm raporu aynı 20 kayıtla tazelendi (taban bırakma %54, üretim modeli %52, yanlış birleştirme %2). Ölçüm sabitleri tek yerde kilitli testle doğrulandı.

## 0.4.810 — 5 Aralık 2026

### CANLI 3D: kilit kayma telafisi (±N hücre) + kilit değişim günlüğü

- Kilit eski kutu boşalınca kimliği hemen düşürmesin: son iki turun hızıyla kutu tahmin edilir, aynı ölçü bandındaki TEK adayla eşleştirilir ve belirsizlik ±N hücre olarak etiketlenir; belirsizlik büyükse/aday belirsizse eşleştirme yapılmaz. Kilit yalnız gerçekten değiştiğinde (bırakma/taşınma/kimlik) tek satır 'ne oldu?' günlüğü yazılır: kimlik kaybı hücre+metre, yeni tespit konumu, eşik kaynakları. Ölçüm (20 kayıt · 90 s · 15 110 kilit-tur): bırakma %54→%53, başarılı kilit-tur 6 931→7 294 (+%5,2), yanlış birleştirme %2 (taban %51) — varsayılan AÇIK; daha gevşek model yanlış birleştirmeyi %13'e çıkardığı için seçilmedi.

## 0.4.809 — 5 Aralık 2026

### CANLI 3D: yakalama listesinin disk kalıcılığı kanıtı + okuma yolu düzeltmesi

- Gerçek yazma/okuma yolu geçici klasöre karşı uçtan uca test edildi: SessionRecorder::start_in → note_capture ×2 → stop → .meta.json diskten read_recording_capped → meta_cues ile geri okunuyor; cues.captures satırları (atMs/scanX/scanY/deviceX/deviceY/unit/label) birebir geliyor, meta 'complete: true' ve 'captures' alanını taşıyor. Bulunan gerçek hata: okuma yolu RecordingBytes yakalama listesini ve 0.4.804'ten beri yazılan cues.headings'i hiç taşımıyordu — iki alan okuma yoluna eklendi; mutasyonla kanıt (captures: None → test kırmızı 'yakalama listesi okumaya taşınmalı'; alan çıkarılınca derleme hatası E0063). Eski kayıt (anchors+headings, captures yok) künyesi reddedilmiyor: anchors/headings korunuyor, captures None (uydurulmaz; serde(default) gereksizdi). Test: link_cmds 15/15, session_record 21/21; test:js 497 dosya, build ✓, cargo check ✓, diff --check temiz. Rapor §5(e): disk kalıcılığı kanıtı + kalan tek adım gerçek cihazla saha kaydı.

## 0.4.808 — 5 Aralık 2026

### CANLI 3D: yakalanan objeler CSV/JSON dışa aktarımı + kayıt künyesi

- Yakalama etiketi (zaman · obje konumu · cihaz konumu) artık üç yere de gidiyor: (1) panelde iki yeni düğme ile CSV/JSON (live/captureExport — eksik konum boş, 0 yok; birim kanıtı yoksa 'birim'; yakalanan yoksa dosya istenmez; zaman sırası), (2) açık kaydın .meta.json künyesi cues.captures (Rust session_record::note_capture + komut link_record_capture: zaman 0 / yarım çift / konumsuz satır reddedilir), (3) panelin kendi satırı. Panel her etiketi kayda bir kez gönderir (atMs+konum anahtarı). Test: captureExport 12, wiring 6, livePanel 110/110 (yeni 2 uçtan uca test: CSV/JSON içeriği + yakalanan yokken dosya istenmez), cargo session_record 21/21; test:js 497 dosya, build ✓, diff --check temiz. Rapor §5.

## 0.4.807 — 5 Aralık 2026

### CANLI 3D: saha ölçüm panelinin uçtan uca kanıtı

- Panelin gerçek açılış yolu (bindLivePanel/tickLivePanel) üzerinden uçtan uca test eklendi: sentetik kamera/iz akışı, listeden kilitleme ve cihaz izini değiştirme ile canlı mesafe+birim, bant, bip ms/Hz, oturum sayaçları ve 'ölçümü sıfırla' okunuyor (3 m: 537 ms/896 Hz yakın · 0,3 m: 174 ms/1024 Hz üzerinde + anons 1 · 9 m: 1200 ms/660 Hz uzak · sıfırla: sayaçlar temiz). Bulunan hata: oturum sayaçları stopLivePanel'de sıfırlanmıyordu (paneller arası taşınıyordu) — düzeltildi; ölçüm turu tickLiveProximity olarak üretimden dışa açıldı. Kalibrasyonsuz/kilit yokken sayı yazılmadığı da testte kanıtlı. livePanel 108/108, test:js 495 dosya yeşil, build ✓. Rapor §4: uçtan uca kanıt + saha adımları.

## 0.4.806 — 5 Aralık 2026

### CANLI 3D: yaklaşma eşikleri için sayısal saha ölçümü

- Kilitli obje varken canlı mesafe, o mesafedeki bip aralığı (ms) ve frekansı (Hz), bant (üzerinde/yakın/uzak) ve yürürlükteki eşikler (0,4 m anons · 0,9 m çıkış · 8 m en yavaş) ekranda sayıyla görünür; oturumun en yakın/en uzak mesafesi ve anons sayısı birikir, 'ölçümü sıfırla' ile temizlenir. Ölçüm döngüsü kilit kurulunca başlar, kilit düşünce durur; ses yalnız kutu işaretliyken çıkar, sayılar her durumda güncellenir. Metin tek kaynaktan (targetProximity.proximityTuningText/proximityThresholdText/proximitySessionText). Testler: targetProximity 14, proximityWiring 6; test:js 495 dosya yeşil, build ✓. Rapor §3.

## 0.4.805 — 5 Aralık 2026

### CANLI 3D: yakalama etiketi (zaman·yer·cihaz) + yaklaşma bip/ses

- Her yeni tespit/iz satırı yakalanma zamanını, sahada ölçülen yerini (scanX/scanY) ve o an ölçülen cihaz konumunu taşır (detectionCapture; defter/iz satırı ilk yakalama anını korur, satır metninde 'yakalandı HH:MM:SS · obje x/y · cihaz x/y'). Kilitli obje için yaklaşma sesi eklendi: 0,4 m'de bir kez 'obje üzerindesin' anonsu (0,9 m histerezis), bip 130→1200 ms ve 1040→660 Hz ile yaklaştıkça sıklaşıp tizleşir; mesafe yoksa ses yok ve sebep yazılır; varsayılan kapalı. Testler: detectionCapture (8), targetProximity (9), proximityWiring (6); test:js 495 dosya yeşil, build ✓. Rapor reports/canli-sinyal/yakalama-ve-yaklasma-sesi.md.

## 0.4.804 — 5 Aralık 2026

### CANLI 3D: bilinen yön damgası (bağımsız referans yolu)

- Kayıtlarda bağımsız yaw kanalı OLMADIĞI ölçüldü (37 kayıt: metal #4-#6 |r|<=0.19; acc yaw taşımaz; #7-#9 ekranın girdisi) — vektör uydurulmadı. Canlı kayıtta cihazı bilinen yöne tutup damgalamak için ⚑ Yönü damgala eklendi (index.html + panel + deviceLink + link_record_heading_ref + cues.headings). Üretim zinciri 153 kayıtta uçtan uca 0,00°; montaj sapması medyan 1,30° / en büyük 5,48°. Zamanlama: serial 26 ms / BLE 60 ms, 7101 tekrarlı damga (140/144 kayıt), 295 kopuk damga (7 kayıt, max 6435 ms) — aşma 0, tekrarlı damgada ilerleme 0, kopuk damgada alfa 0,5. Gerçek damgalardan türetilen testler: headingArrivals, headingReference, headingReferenceProbe, headingReferenceWiring. Rapor 0.4.804.

## 0.4.803 — 5 Aralık 2026

### Cihaz yönü gerçek kayıtlarda düzeldi

- Kayıt ivmeölçeri yerçekimini (aşağı) verirken model yukarı sanıyordu; pusula aynalanıyordu (ψ=30° → 330°). u = -acc/|g| yapıldı ve gösterim ekseni tek sabitle (+90°, HEADING_DEVICE_AXIS_DEG) hizalandı; ham açı headingEvidence'te kaldı. probeMotionAlpha 500 ms üstü kopuk damgada 0,5 ile sınırlandı. Gerçek kayıtlarda çizilen sahne azimutu ile gösterim arasındaki fark 54 kayıtta 0,00°; gerçek satır+damga fikstürü ve 7 regresyon testi eklendi; tüm fikstürler fiziksel işarete taşındı.

## 0.4.802 — 5 Aralık 2026

### Prob gövdesi cihaz yönüne oturur + akış zamanlı duruş

- Gövde azimutu artık ölçülen ba'dan türetiliyor (yerçekimi yalpalaması y göbekli gerçek kayıtta ~91° kayma yapıyordu); duruş örnek zaman damgasıyla ilerliyor (4/10 Hz aynı eğri).

## 0.4.801 — 5 Aralık 2026

### Prob ile yön oku hizası sentetik sahneyle ölçüldü

- Eğik+ba'lı sentetik cihaz verisiyle gerçek sahne sürüldü: 0° · 90° · 200° ba için gövde uç azimutu, yön oku azimutu ve radar dilimi aynı (sapma 0,000°), eğim düşeyden 22,62° ve ba'dan bağımsız. Ölçüm iki yeni testle kalıcı (azimut toleransı 0,25°, eğim toleransı 0,05°).

## 0.4.800 — 5 Aralık 2026

### Prob ile yön oku hizası sentetik sahneyle ölçüldü

- Eğik+ba'lı sentetik cihaz verisiyle gerçek sahne sürüldü: 0° · 90° · 200° ba için gövde uç azimutu, yön oku azimutu ve radar dilimi aynı (sapma 0,000°), eğim düşeyden 22,62° ve ba'dan bağımsız. Ölçüm iki yeni testle kalıcı: probeHeadingAlignment (azimut toleransı 0,25°, eğim toleransı 0,05°) — düzeltme 0.4.799'daydı, bu sürüm kanıtı ve regresyon kapısını kalıcılaştırır.

## 0.4.799 — 5 Aralık 2026

### Cihaz animasyonu ölçülen baş ile aynı yöne döner

- 3B sanal probun duruşu yalnız yerçekiminden geliyordu; ölçülen baş (yaw) gövdeye hiç uygulanmıyordu. Bu yüzden cihaz 90° dönse bile model aynı yöne eğik kalıyor, cihaz yönü oku başka yeri gösteriyordu. Artık cihaz çerçevesindeki yerçekimi üçlüsü ölçülen baş kadar döndürülüp sahneye yerleştiriliyor (0°=+x, 90°=+z — oku ve radar dilimiyle aynı dil); ba ölçülmediyse dönüş yapılmaz.
- Ölçüm: probeRadarView 13 test (yeni: ba 90° → eğim +z, 180° → −x, düşey eğim yaw'dan bağımsız, ba yokken eski davranış) + test:js + cargo check + diff --check.

## 0.4.798 — 5 Aralık 2026

### Kurulu motor hedefleri: çalışan exe klasörü + Program Files kurulumları

- updater::install_targets() artık motor hedefini SABİT %LOCALAPPDATA%\Programs\VotexProb yerine çalışan Votex.exe klasöründen çözüyor: yanındaki VotexProb.exe varsa orası, yoksa kardeş VotexArtemis kurulumu, yoksa varsayılan. Böylece SİSTEM > Güncelleme Program Files kurulumunda sahada çalışan motoru yeniler (0.4.797de ölçülen hata).
- Ölçüm: updater::tests::install_targets_* 4 test (yanındaki motor · kardeş kurulum · varsayılan · yeğleme sırası) + cargo test votex-prob 21 + vitest 32. Kurulu kopyalar aynı apply_update hattıyla (stage → apply_update.ps1 → Copy-Retry → apply_update.result.json) 0.1.1-Dye çekildi; her yoldan tolerans bayrağı olmadan HTTP/1.1 200 OK ve kurulu app çipi VPE bağlı · D-explain.

## 0.4.797 — 5 Aralık 2026

### VPE motoru kanala girdi: HTTP/1.1 durum satırı

- Kurulu VotexProb 0.1.0-D yanıtı sürümsüz "200 OK" yazıyordu; HUD çipi yalnız istemci toleransı sayesinde yeşildi. Motor 0.1.1-D artık "HTTP/1.1 200 OK" yazıyor (tek yer: votex-prob/src/http.rs normalise_status_line); curl de istemci de toleranssız okuyor.
- Yayın akışı motoru kanala taşıyor: 4b adımı "cargo build --release votex-prob", 6b adımı "publish_update.mjs --vpe ... --vpe-version <schema.rs ENGINE_VERSION>"; kanalda motor yoksa yayın DURUR (vpePublishPlan). Ölçüm: motor 21 test, publish_update+releaseLane 32 test, kanal motoruyla çip "VPE bağlı · D-explain".

## 0.4.796 — 5 Aralık 2026

### CİHAZ tek temsil: prob + radar ölçülen cihaz noktasına oturur

- Canlı 3B sahnede sanal prob ve radar diski sahne kökenine (tarama başlangıcı, alanın köşesi) çivilenmişti; sarı CİHAZ topu ise son ölçülen noktadaydı — operatör sahnede iki cihaz görüyordu ve model hep solda kalıyordu. Prob + radar artık sarı topla AYNI ölçüm noktasına oturur (lastCell → cellToScenePoint); ölçüm yoksa köken korunur, uydurma konum yazılmaz. Yükseklikler tek kaynak: PROBE_HOLD_HEIGHT_M / RADAR_DISK_LIFT_M. Test: liveScene +1 (116 odaklı, 5904 tam paket), build ✓, diff --check ✓.

## 0.4.794 — 5 Aralık 2026

### Büyük açı sıçramasında pencere sıfır

- Canlı panelde 60°'yi aşan dönüşte baş örneği halkası atılıyor ve hızlı kanıt eşiği (6 örnek) + 120 ms köprü yoklaması devreye giriyor: 180°'lik dönüşte iğne 29,5 s yerine 1,3 s'de dönüyor. Alan/yerçekimi kapıları aynı.

## 0.4.793 — 5 Aralık 2026

### Baş değişince aynı turda çiz

- Canlı turun çizim kapısı artık ölçülen başı da (headingDrawKey) karşılaştırıyor: nokta imzası birebir aynı kalsa da cihaz dönünce yüzey/iğne/rozet dönüş cümlesi aynı turda tazeleniyor; kapı düşerse açı uydurulmuyor.

## 0.4.792 — 5 Aralık 2026

### Cihaz yönü ölçümü: tek işaret kuralı, kapılı baş, köprü satırı tazeleme

- 12 kanallı satırdaki ivme (#1-#3) + pusula (#7-#9) artık canlı baş 'facing'i kuruyor: heading.js'te tek işaret/çerçeve kuralı (magneticPosition aynı modeli çağırır; 53° ↔ 307° çelişkisi kalktı), kapı geçmezse iğne çizilmez ve gerekçe yazılır, radar/prob açısı kapısız atan2'den gelmiyor. Tablet köprüsünde yoklama kopunca satırın hiç tazelenmemesi düzeltildi. Gerçek Vite sayfasında 10/10 ölçüm (53° -> iğne/rozet/satır, pusula yok -> gerekçe, A/B 233°), 5893 test ve build yeşil; rapor reports/canli-sinyal/yon-olcumu.md.

## 0.4.791 — 4 Aralık 2026

### CANLI 3D: sensör ışını + cihaz–obje yakınlığı + yapı kalıcılığı (gerçek dev sayfası ölçümü)

- Gerçek Vite dev sayfasında başsız Chromium ile elle kanca kullanmadan ölçüldü: ilk yüklemede 3B tuval kurulu, seçimde sensör ucu→hedef kesikli ışını çiziliyor (çizgi 1,23 m · etiket 'cihaz–obje 1,2 m · yakın'), çizilen yapı 120 s ekranda kalıyor. Işın metni grupta taşınıyor (userData.text); yeni e2e koşucusu test:e2e:live-sensor-ray.

## 0.4.790 — 4 Aralık 2026

### CANLI 3D: sensör ucu ışını + cihaz–obje yakınlığı + yapı kalıcılığı

- Sanal probun sensör LED'i ile seçili hedef arasına kesikli ışın ve metre etiketi eklendi; RF menzili yokken cihaz–obje uzaklığı rozete ve yönlendirme satırına yazılıyor (tek kaynak sensorRay). İz geri çekme 6→10 tur, korunan gövde solma tabanı 0,45→0,62: çizilen yapı daha uzun kalıyor, kilitleme kolaylaşıyor.

## 0.4.789 — 4 Aralık 2026

### Dev sayfası kök neden turu: bağlanma yolu sağlam, ilk etkinleştirmede kaçıyor (ölçüldü)

- Gerçek Vite dev sayfasında ray bağlı, çekirdek parçalar yüklü, #live-panel DOM'da, WebGL açık ve köprüde 1225 nokta olmasına rağmen 3B tuval yok ve liste 0 satır ölçüldü; sayfa yüklendikten sonra uygulamanın kendi setModule/bindLivePanel çağrısı three.js tuvalini anında kuruyor, yani kaçan şey ilk etkinleştirmedeki bağlanma. Yeniden deneme/onarım denemesi ölçümle kanıtlanmadığı için geri alındı; rozet dev'de ölçülemedi, saha hattı 12/12 geçerli. Rapor ve ham Vite çıktısı güncellendi; test paketi 5873 geçti, build temiz.

## 0.4.788 — 4 Aralık 2026

### Canlı 3D dev sayfası ölçümü: yüzey kurulmuyor (ölçülemedi), 0-satır kök nedeni

- Gerçek Vite dev sayfasında (yazılım WebGL, gerçek styles.css/DOM, gerçek köprü) rozet yüzeyinin kurulmadığı somut kanıtla (3B tuval yok, livePanel parçası yüklenmiyor, yalnız HUD) belgelendi: rozet dev hattında ölçülemedi, saha hattındaki 12/12 ölçüm geçerli. 0-satır durumu aynı yüzey yokluğuna bağlandı; saha hattında 9 satır doluyor. Rapor ve ham Vite çıktısı eklendi.

## 0.4.787 — 4 Aralık 2026

### Canlı 3D dev sayfası ölçümü: yüzey kurulmuyor (ölçülemedi), 0-satır kök nedeni

- Gerçek Vite dev sayfasında (yazılım WebGL, gerçek styles.css/DOM, gerçek köprü) rozet yüzeyinin kurulmadığı somut kanıtla (3B tuval yok, livePanel parçası yüklenmiyor, yalnız HUD) belgelendi: rozet dev hattında ölçülemedi, saha hattındaki 12/12 ölçüm geçerli. 0-satır durumu aynı yüzey yokluğuna bağlandı; saha hattında 9 satır doluyor. Rapor ve ham Vite çıktısı eklendi.

## 0.4.786 — 4 Aralık 2026

### kilit rozeti: canlı hatta kilit kaybı ölçüldü + maskeleme düzeltildi

- Gerçek Chromium + saha sayfası + köprü hattında operatör odağı bırakınca rozet 'kilit bırakıldı · cihaz yönü ölçülmedi' yazdı, ok gizli kaldı (12/12); yeniden-kilitlenme maskesi, rozetin analizde tazelenmemesi ve kilit kaybı akışı düzeltildi; 78/78 geometri, 5 873 test geçti.

## 0.4.785 — 4 Aralık 2026

### kilit rozeti: gerçek canlı hat ölçümü + HUD/rozet düzeltmeleri

- Gerçek Vite sayfası + köprü hattında HUD'un kendiliğinden açıldığı, rozetin 'kilitli · cihaz yönü ölçülmedi' yazdığı ölçüldü; tek hedefte kilit (lockFrom), yapışkan 'kilit bırakıldı', köprü ölçüm uçlarında no-store ve rozet yazı tabanı düzeltildi; 78/78 geometri, 5 872 test geçti.

## 0.4.784 — 4 Aralık 2026

### Kilit rozeti sağ üstte doğrulandı, yazı 9 px'e çıkarıldı

- Sağ üst kilit/yön rozeti gerçek Chromium'da üç panel genişliğinde ve sekiz yönde ölçüldü: çakışma/taşma yok, ok açısı ile sözcük uçtan uca doğru (78/78 kontrol). Gerçek tarayıcıda rozet yazısı 8,448 px ölçüldü — 9 px'in altına inmeyecek şekilde düzeltildi. Analiz seçimi bıraktığında rozet sessizleşiyordu: kilit kaybı yeni seçime kadar taşınıyor; ilk kilit de artık seçilen objeden kuruluyor (lockFrom). Kanıt: reports/canli-sinyal/kilit-rozeti.md + npm run test:e2e:stage-lock.

## 0.4.783 — 4 Aralık 2026

### İz boşluğu köprüsü ve 2B harita bindirmesi

- 2B harita izi boşlukları köprüler (13) ve bindirmeye belirsizlik elipsi ekler (14); sentetik doğrulama + gerçek 3 kayıt ölçümü raporlandı.

## 0.4.782 — 4 Aralık 2026

### İki dedektör uzlaşmasını çevrimdışı doğrula

- Canlı hybridEngine crossValidate'yi kendi turunda koşuyor; iki dedektörün konsensüsü ikinci kez canlı CPU bütçesine bağlanmıyordu. offlineConsensus üretim crossValidate + findConsensusDetections yolunu yalnız çevrimdışı doğruluyor: tip + 1,5 m yarıçapla beklenenle birebir, TP/FP/FN ve F1; 20.000 çift sınırı, 50 ms CPU bütçesi. Bilinen 3 çift durumunda 19.894/20.000 çift, 146 TP, 0 FP, 0 FN, CPU 13,47/50 ms (Node, sentetik); canlı motor bu modülü import etmiyor. Saha doğruluğu ve gerçek dedektör çıktısı ölçülmedi.

## 0.4.781 — 4 Aralık 2026

### Kalibrasyon kaymasını referans/artık denetimiyle ölç

- Kalibrasyon ölçeği bir kez yazılıyor, sehpa sökülüp kurulunca kayma görünmüyordu. live/calibrationDrift referans (önceki kabul) + artık (yeni ölçüm) hesaplıyor; eşik %5, sütun/işaret değişimi incompatible. Panel kimlik ölçümünden sonra denetimi koşup satırı sonuca ekliyor. Gerçek 11 kimlik oturumu kabul 0 verdiği için saha kayma sıklığı ölçülemedi; sentetik bilinen kaydırma + gürültü 200/200 kabul (X/Y p95 %0,1) ve +5,1% drift / +4% stable / incompatible kararları raporlandı.

## 0.4.780 — 4 Aralık 2026

### Kalibrasyon kaymasını referans/artık denetimiyle ölç

- Kalibrasyon ölçeği bir kez yazılıyor, sehpa sökülüp kurulunca kayma görünmüyordu. live/calibrationDrift referans (önceki kabul) + artık (yeni ölçüm) hesaplıyor; eşik %5, sütun/işaret değişimi incompatible. Panel kimlik ölçümünden sonra denetimi koşup satırı sonuca ekliyor. Gerçek 11 kimlik oturumu kabul 0 verdiği için saha kayma sıklığı ölçülemedi; sentetik bilinen kaydırma + gürültü 200/200 kabul (X/Y p95 %0,1) ve +5,1% drift / +4% stable / incompatible kararları raporlandı.

## 0.4.779 — 4 Aralık 2026

### Duyarlı analiz bütçesi

- Eş zamanlı analiz artık yalnız sabit aralıkla değil, son turun ölçülen maliyetiyle de sınırlanır: analiz duvar saatinin en fazla %5'i; aralık max(seçilen, maliyet/%5), üst sınır 10 s. Maliyet yoksa seçilen aynen kalır, seçilenin altına inilmez, elle analiz sınırlanmaz. Gerçek 3 kayıt × 30 tur: 90 tur, maliyet medyan 5,65 ms / p90 37,4 ms / en yüksek 56 ms; 1 s seçiminde 6/90 tur uzatıldı, 2,5/5 s'de 0/90. Sınır: zamanlayıcı koşumu değil, ground truth/BLE/operatör yok; %5 payı tasarım varsayımı.

## 0.4.778 — 4 Aralık 2026

### Sınıfa özgü IMM hareket modeli

- Canlı iz geçmişinden iki model (duran · hareketli) etkileşimli IMM koşar; geçiş/süreç sınıftan (metal hareket etmeye yatkın, boşluk durağan), hız tur başına (m/tur). Sentetik doğrulama 0,8 m/tur hata 0; 3 gerçek kayıt × 30 turda 85 iz, 33 hareketli/52 duran, hız medyan 0,52 m/tur. Sınır: ground truth yok; dağılım ölçüldü, doğruluk hükmü değil.

## 0.4.777 — 3 Aralık 2026

### Canlı uçtan uca gecikme bütçesi

- Canlı sinyal hattı aşamaları (yakalama · defter · tespit · not · render) gerçek kod yollarından ölçülür; bütçe 3 gerçek kayıt × 20 turdan (en kötü tur ×2 pay) 360 ms; aşan aşama yok, darboğaz render.

## 0.4.776 — 3 Aralık 2026

### Küresel atama üretimden geri alındı; taşıma-duyarlı tazelik eklendi

- Küresel atama üretimde churn/kimlik kaybını düşürmediği için defter açgözlü eşleştirmeye döndü; canlı analiz notu link sağlığından tazelik gerekçesi taşıyor (kopuk/sessiz → bayat).

## 0.4.775 — 3 Aralık 2026

### Küresel veri ilişkilendirme: defter eşleştirmesi en çok eşleşmeyi seçiyor

- Fikir 3: açgözlü defter eşleştirmesi kesişen iki tespitte biri diğerinin tek adayını yiyebiliyordu. Tek kaynak ui/live/globalAssign.js (assignGlobal + MATCH_BONUS): kapı aynı (kutup + kutu örtüşmesi > 0), seçim en çok eşleşme sonra en büyük toplam örtüşme; eşleşme sayısı açgözlüden az olamaz, eşitlikte indeks küçük (deterministik, dikdörtgen). updateDetectionLedger küresel atamayı kullanır (ölçü/kimlik/geri çekme sözleşmeleri aynı); sonda korunan = üretim küresel, greedy = eski taban (A/B). Ölçüm: 3 gerçek kayıt × 60 s × 250 ms = 63 karşılaştırma, churn 33/26 = 59 her iki kuralda (fark yok), kimlik kaybı 23 (≤1 hücre 10, ≤2 hücre 13, medyan 1,61 hücre), 2+2 çift yeniden eşlendi — churn tasarrufu ölçülmedi. Birim: kesişen geometride 2 çift (açgözlü 1), toplam örtüşme 1,7 > 1,0. Test: globalAssign 6 + ledger kesişen + sonda 3; tam paket 5764 geçti/65 atlandı/0 hata (467 dosya), build ve diff-check temiz. Sınır: gerçek kayıtta kardinalite farkı 0; 250 ms tur simülasyonu; tespitler nesne kanıtı değil. Plan: reports/canli-tespit/takip-fikirleri.md (sıradaki madde 4 etiketli oturum bekliyor).

## 0.4.774 — 3 Aralık 2026

### İz başına görünürlük: görüldü, örtük, kadraj dışı, kayıp

- Fikir 2: defterin tek misses sayısı üç olguyu sıkıştırıyordu. Tek kaynak ui/live/trackVisibility.js (seen/occluded/out_of_frame/lost, etiketler VISIBILITY_LABELS); misses tracking→ledger sırasıyla, eşik izin/defterin retractPasses'i, kadraj sınırı 0 merkezli (|x|≤widthM/2) ve çerçeve yoksa iddia edilmez. analyzeLiveCells her ize visibility damgalar (boş turda korunanlar dahil) ve visibility sayıları + visibilityText döner; objectRow.staleLabel görünürlükten gelir, durum yoksa STALE_DETECTION_NOTE'e düşer (HİBRİT formatObjectRow değişmedi); CANLI 3D rozet başlığı visibility.why taşır. Ölçüm: trackVisibility 10 + wiring 7, hedefli 5 dosya 160 test, tam paket 5754 geçti/65 atlandı/0 hata, build ve diff-check temiz. Sınır: out_of_frame 'oda dışında' kanıtı değil; predictor kullanılmadı; saha dağılımı ölçülmedi. Plan: reports/canli-tespit/takip-fikirleri.md (sıradaki açık madde 3; 7 operatör etiketi bekliyor).

## 0.4.773 — 3 Aralık 2026

### Kayıtlı oturumda annotation tabanlı puanlama koşumu

- Fikir 1: kayıtlı oturumu dış etiketle (annotations.json) puanlayan saf modül ui/recording/recordingScore.js — bire bir IoU eşleşmesi, kesinlik/duyarlılık/F1, konum RMSE/p90 ve kimlik sürekliliği (baskın defter kimliği + geçiş; IDF1 iddiası yok). Kutu kuralı structureMerge.detectionBox, kayıt/plan/tur zinciri mevcut üretim modüllerinden; ikinci kural yazılmadı. Sonda scripts/recordingScoreProbe.mjs gerçek kayıtlarda tur tur koşup reports/kayit-analizi/puanlama.md yazar; annotation yoksa sayı yazmaz, 'ölçülemedi' der. Tur ekseni 2'den başlar (recordingPassCount). Ölçüm: yeni testler 28 (19 modül + 9 sonda, 1 opt-in atlandı), tam paket 5737 geçti/65 atlandı/0 hata, build temiz; bu makinedeki 2 kayıtta (5 tur; 21/5 tespit) annotation bulunmadığı için doğruluk sayısı üretilmedi.

## 0.4.772 — 3 Aralık 2026

### ELIC V2 uygulama içinden PIN 1234 ile eşleştirilir

- WinRT DeviceInformation/Pairing.Custom yolu Rust'a kuruldu ve ölçüldü: AEP listesi eşleşmemiş Classic cihazı gösteriyor (ELIC V2), gerçek durum yalnız CreateFromIdAsync.Pairing.IsPaired'ten okunuyor (AEP IsPaired bayat, CanPair false), PairAsync(ProvidePin)+AcceptWithPin(1234) ELIC V2'yi eşleştirdi ve SPP COM3/COM4 doğdu (ELIC V2 = COM4). Panelde yalnız masaüstünde görünen PIN kartı: cihazları listele, seç, PIN (varsayılan 1234, değiştirilebilir), eşleştir, sonra portları yenile; manuel rehber yedek kaldı. Rust 10 yeni test (opt-in saha ölçümü dâhil), JS 10 yeni test; tam JS paketi 5 709 geçti, cargo lib 481 geçti, build temiz.

## 0.4.771 — 3 Aralık 2026

### ELIC V2 PIN'li eşleşme yolu panelde yazılır

- PIN'li Bluetooth cihazı (ELIC V2 · PIN 1234) eşleştirilmeden BLE taramasında görünmüyor ve bağlanma reddediliyordu; btleplug'ta PIN API'si yok, PIN penceresi Windows'undur. Tek kaynak ui/device/pairGuide.js operatöre ad + PIN ile eşleştirme adımlarını ve eşleştikten sonraki yolu (BLE: Cihaz Ara · Classic/SPP: COM portu) yazar; ölçülen eşleşme hata imleri (0x80070005 · access is denied · authentication …) normalize edilerek tanınır, eşleşme hatası olmayan metinde teşhis uydurulmaz. Rust protokolü değişmedi; 13 yeni test + tam paket 5 699 geçti.

## 0.4.770 — 3 Aralık 2026

### İntegral canlı obje tespitinde yaramaz (ölçüldü)

- Ölçüm: 3 kayıt × 30 tur, aynı iz kimliği; integral Σ|B|·hücre alanı. Turdan tura medyan değişim 122056: mutlak 0,65 / tepe 0,55 / alan 0,003; 115149: 0,048 / 0,039 / 0; 110451: 0,184 / 0,116 / 0,047. Izgara değişen turlarda da integral tepeyle aynı (0,077/0,038 · 0,194/0,192). İşaretli integral metal/boşluk ayrımına yaramıyor: işaret kayması 381/1097 (%35) · 13/57 (%23) · 0/442. Neden: integral tespitin kendi hücre kümesini toplar, küme her turda aynı kalmıyor; en kararlı ölçü alan. ÜRETİM KODU DEĞİŞMEDİ; sonda scripts/liveIntegralProbe.mjs + opt-in test (VOTEX_INTEGRAL_AUDIT=1), rapor reports/canli-sinyal/integral.md|json. Sınır: simülasyon, hücre x/y normalize → metreye çevrildi, birim ham.

## 0.4.769 — 3 Aralık 2026

### Karar: 4. sütun + record_notification bırakıldı (kuyruk yükte zaten taşınıyor)

- Ölçüm 0.4.768 sütunun tek gerçek değerini gösterdi: yazma gecikmesi (medyan 0 ms, en büyük 26 ms) — sütunu okuyan yok (parseArrivals, last_arrival_ms, read_recording_capped yalnız ilk 3 sütun). Radyo/UI kuyruğu daha basit yoldan taşınıyor: yükte monoton rx_at_ms → deviceLink.noteHealthData → deviceSession.noteRxStamp → rxQueueMs. Bu yüzden arrivals.csv 3 sütuna döndü, append_stamped ve record_notification silindi; canli_yol_rx_damgasini_doldurur + enjekte_kaynakla_canli_kayit_yakalamasi testleri ve liveRxStampProbe.mjs/test.js kaldırıldı. Döngü damgayı yalnız yükte hesaplıyor (rx_at_ms) ve kaydı düz append ile yazıyor. session_record 19/19 · bt_link 16/16 · test:js 5679 · build 0 · diff 0.

## 0.4.768 — 3 Aralık 2026

### Sadeleştirme + gerçek cihaz: rx_at_ms sütunu 2666/2666 dolu

- bt_link: record_notification tek satır (try_state yedek dalı kaldırıldı, AppState kurulumda yönetiliyor); testlerde ortak start_recording/finish_recording/fixture_schedule yardımcıları, tekrarlar kesildi. Sonda: recordingsDir/firstLine/stampedRecordIn, tek axesTable, kullanılmayan alanlar atıldı; kayıt verilmezse en yeni damgalı kayıt ölçülür. GERÇEK cihaz kaydı cihaz-ble-20261203-115149-365: 2666/2666 satır dolu (%100, kayıt açık); iki eksen farkı medyan 0 ms, yayılım 26 ms, kayma 0 ms/sn, jitter 58/58 ms. Sınır: rx_at_ms radyo damgası değil (döngü girişinde Instant), fark damga-yazma gecikmesidir; sayılar tarama anındadır.

## 0.4.767 — 3 Aralık 2026

### Canlı kayıt yolu enjekte kaynakla kanıtlandı: rx_at_ms 480/480 dolu

- bt_link.record_notification tek satıra çıkarıldı (canlı döngü + test aynı yolu sürer). Hızlı test sütunun dolduğunu kilitler; VOTEX_RX_STAMP_CAPTURE=1 yakalaması gerçek kaydın zamanlamasını fixture'dan oynatıp 480/480 dolu satır üretti. Sonda: fark medyan 0 ms, yayılım 19 ms, kayma 0 ms/sn, oran 1,000, jitter 2/2 ms. Arşiv 101 kayıt · 568 419 satır · dolu 0 (en yeni 14:04:51 kaydı da 3 sütun -> çalışan süreç eski derleme). Sınır: enjekte kaynak, canlı cihaz değil; radyo/UI kuyruğu yok, gerçek ölçüm kullanıcıda.

## 0.4.766 — 3 Aralık 2026

### Canlı rx_at_ms dolgu ölçümü: 100 kayıtta sütun yok

- liveRxStampProbe: 100 kayıt / 559 630 satır tarandı, 4. sütun 0 dolu (hepsi 3 sütunlu); en yeni kayıt 27 447 satır sütunsuz. Sütunu yazan derleme 13:23, son kayıt 13:22 -> eksen karşılaştırması 'ölçülemedi'; eksen hizalama/kayma/jitter matematiği kodda + sentetik testle kilitli. Rapor: reports/kayit-analizi/canli-rx-damgasi.md|json, ana rapor maddesi güncellendi.

## 0.4.765 — 3 Aralık 2026

### Konum+zaman birleştirmesi: demet damgası, oturum kadansı, belirsizlik

- Yedi maddelik plan: demet-farkında etkin zaman, Rust rx_at_ms, oturum kadansı/kapı, sayaç taraması (yok), dt ile eşleştirme, sabit belirsizliği; radyo damgası kanıtla desteklenmiyor.

## 0.4.764 — 3 Aralık 2026

### Canlı kesinti: uyarı 2,9 sn'de, toparlanma 13,2 sn

- Sessizlik kapısı gerçek cihazda ölçüldü (PROTON): uyarı 2,9 sn'de düştü, 78,3 sn sessizlikte bağlantı koptu. Prob artık yalnız veri dönünce biter, koptu anı kayda geçer; kontrollü kesinti probu (Kes) 13,2 sn toparlanma ölçtü. Rapor §4-§5 üreticiden yazılır.

## 0.4.763 — 2 Aralık 2026

### Alım boşluğu raporu sabit sayı yazmasın

- Rapor metni artık ölçümden türer: en büyük boşluk, p99,99 ve en kötü kaydın adı üretimde hesaplanır; binlik ayırıcı tek biçim (fmt kaldırıldı, thousands kullanılır). 0.4.762 kararı currentMs=4000 ile yeniden üretilir, bugünkü LINK_SILENT_MS ayrı satırda yazılır; verilmeyen currentMs Number(null)=0 tuzağına kapalı. Geçici arşivle rapor metni test edildi (11/11), tam kapı 5631 test geçti, derleme ve git diff --check temiz; rapor yeniden üretildi.

## 0.4.762 — 2 Aralık 2026

### Sessizlik kapısı ölçümle 2,5 sn

- Alım yan dosyalarındaki gerçek boşluklar ölçüldü: 91 kayıtta 483 606 boşluk — p50 60 ms, p99,9 241 ms, en kötü 1 399 ms, ≥2 s boşluk yok. Duraklama (sessizlik) kapısı bu dağılımdan seçildi: 4 000 → 2 500 ms (en kötü gerçek boşluğun 1,5 katı, 500 ms katına yuvarlanmış), yani cihaz sessiz uyarısı 1,5 sn daha erken düşer ve arşivdeki hiçbir boşluk yeni kapıyı tetiklemez. Yeni sonda scripts/arrivalGapProbe.mjs (+ opt-in test), rapor reports/kayit-analizi/alim-boslugu.md.

## 0.4.761 — 2 Aralık 2026

### Konum izni kararı uygulamada: WebView2 istemi bastırıldı (#1)

- WebView2 PermissionRequested köprüsü (src-tauri/src/geo_permission.rs): yalnız GEOLOCATION, SetHandled(true) ile tarayıcı istemi bastırılır, GetDeferral ile istek askıda tutulur; panelin kendi İzin ver/Engelle istemi respond_geo_permission ile kararı yazar (TTL 120 s → DENY).
- Ölçüm (gerçek WebView2, taze profil, Edg/158): girdi yok → istem görünür ve istek 12 s askıda, izin prompt (0.4.760'ta 25,7 s'de sessiz konum); İzin ver → konum 6 067 ms, granted; Engelle → kod 1 / 5 ms, denied. Kanıt: reports/konum/internet-konum-webview2-uygulama-izni-*.json.
- Masaüstü konum akışı artık prompt'ta isteği başlatır (60 s bekleme). Testler: Rust 5, istem 8, e2e hüküm 9, ui/konum 134, tam kapı 5 621; rapor ve AGENTS güncellendi.

## 0.4.760 — 2 Aralık 2026

### WebView2 izin istemi ölçüldü: istem gösterilmiyor, sessiz izin

- Ölçüm: taze profilli WebView2de izin prompt iken getCurrentPosition etkileşimsiz konumla döndü (9,9 s ve 27,5 s; yinelemede 8,9 / 25,7 s) ve izin granted oldu; denied kontrolü kod 1 / 0 ms ile ret uygulandığını kanıtladı.
- Önceki çıkarım düzeltildi: 4 s kod 3 istem yokluğunun kanıtı değil; uzun zaman aşımıyla ölçen yeni koşum scripts/e2e_net_location_webview_prompt.mjs ve 15 test eklendi.
- Görsel kanal: PrintWindow + Windows OCR araçları eklendi; örtülü pencerede içerik okunamazsa hüküm kurulmuyor. Sonuç rapora işlendi (reports/konum/internet-konum.md).

## 0.4.759 — 2 Aralık 2026

### Konum paneli gerçek WebView2 penceresinde taze profille yeniden doğrulandı

- scripts/e2e_net_location_page.js: otomatik tur artık kendi sinirindan taninir (maximumAge=60000); geç kayitlanan tohum çağrısı otomatik tur sanilip maximumAge=0 ile kirmizi yanmiyor.
- Ölçüm: taze profilli gerçek WebView2 penceresi 53/53, Chromium 37/37; rapora (reports/konum/internet-konum.md) yeni bölüm ve sayilar eklendi.
- Probe tanisi: faz baslangic saatleri ve çağri dökümü eklendi (ölçülen yolu görünür kilar).

## 0.4.758 — 2 Aralık 2026

### Konum paneli taze göz incelemesi

- gpsRef kimliği kaldırıldı (gpsStatus ile aynıydı, hiçbir yerde okunmuyordu); elle kaynak artık ağ sorgulamaz, sapma bilinen son ağ konumuyla yazılır; bağlanma anındaki gereksiz bayrak silme ve currentModel(null) sadeleşti.

## 0.4.757 — 2 Aralık 2026

### Konum dürüstlüğü: referans kökeni + belirsizlik bölgesi + elle girdi/çevrimdışı durum

- Referansa köken+yaş+belirsizlik yazıldı ve 'referansı kaldır' eklendi; belirsizlik bölge dairesiyle görünür (IP şehir, tarayıcı ±, elle doğrulanmadı); elle koordinat kaynağı + ağ ile sapma satırı.
- Ağ yokken anında dürüst düşüş ve 3 hatadan sonra tur durur; gizliyken tur durur, görünürken yaş tazelenir; aria-live + yön gülü etiketi; depo v2 geçişi; OSM/kopya düğmeleri.
- Ölçüm: odaklı 86/86, tam paket 5587 geçti / 63 atlandı (467 dosya), build 6,68 s, Chromium e2e 37/37 exit 0, git diff --check temiz. WebView2 e2e bu tur koşulmadı. #1 (Tauri izin istemi) ölçüm gerekli olduğu için ertelendi.

## 0.4.756 — 2 Aralık 2026

### İzin sırası dört sözleşmeye sızıyordu — taze profil/sayfa + doğrulanmış prompt

- Ölçüldü: paylaşılan profilde izin 'granted' kalınca promptEvidence panele istek yaptırdı ve depodaki cihaz düzeltmesi sonraki manual başlığını 87,6 km ile bozdu (WebView2 52/7). Browser.setPermission/resetPermissions WebView2'de granted→prompt indiremiyor; koşum artık taze WEBVIEW2_USER_DATA_FOLDER + Page.navigate + doğrulanmış prompt ile başlar, prompt değilse GEÇERSİZ diyip durur.
- promptVerdict geç gelen izni (changeOffsetMs > settledOffsetMs) ortam otomatik yanıtı sayar; Number(null)===0 tuzağı ve settledAt'in DOM okumalarından sonra ölçülmesi kilitlendi; yeni dört-sözleşme izin kapısı 4/4.
- Chromium 37/37 ve WebView2 53/53 exit 0 · mode pinned-ip · odaklı testler 34/34 · tam paket 5567 geçti / 63 atlandı (448 dosya) · build 7,35 s.

## 0.4.755 — 2 Aralık 2026

### Sabitlenmiş koşumlar --real-ip sonrası yeniden ölçüldü; gerçek ağ akışı tek yardımcıda

- Chromium sabitlenmiş 36/36 ve gerçek masaüstü WebView2 sabitlenmiş 48/48 (exit 0): --real-ip eklemesi dört sözleşmeyi ve izin istemi kanıtını bozmadı (istem 9/9, önbellekli tur aynı damga).
- İki koşum betiğindeki kopyalanmış gerçek ağ akışı (ön kontrol → realIp enjeksiyonu → hazırlık → ipPair → Node kanıtı) tek yardımcıya indirildi: scripts/e2e_net_location_real_ip.mjs → runRealIpFlow; sabitlenmiş yol değişmedi.
- Odaklı testler 28/28, tam paket 5561 geçti / 63 atlandı (448 dosya), build 7,04 s.

## 0.4.754 — 2 Aralık 2026

### Gerçek ağ IP çifti gerçek WebView2 penceresinde de ölçüldü

- Gerçek ağ modu (--real-ip) gerçek masaüstü WebView2 penceresinde de koştu: 23/23; iki düzeltme de ipwho.is yanıtında (40,2140089 / 28,91567), yer değişimi 0,0 m, yön ölçülmedi, ibre gizli.
- Ölçülen tuzak: kurulu uygulama aynı WebView2 profilini tutarken varsayılan veri klasöründe CDP 60 s'de açılmıyor; ayrı WEBVIEW2_USER_DATA_FOLDER ile ilk saniyede hazır. Operatörün uygulaması kapatılmadı.
- WebView2 koşumuna --real-ip ve ayrı kanıt dosyası; odaklı testler 26/26, tam paket 5559 test, build temiz.

## 0.4.753 — 2 Aralık 2026

### IP çifti gerçek ağdan da ölçüldü

- Gerçek ağ koşumu (--real-ip): panel iki IP düzeltmesini de ipwho.is yanıtıyla aldı (40,2140089 / 28,91567); yer değişimi 0,0 m, yön 'ölçülmedi', ibre gizli — 23/23.
- Sabitleme ölçümü bozmuyor: kaynak kapısı 1,1 km'lik sabitlenmiş çifti mesafe kapısından önce reddediyor; gerçek çift 15 m eşiğinin altında — iki kapı ayrı kanıtlandı.
- Yeni --real-ip koşum modu + 5 test (13/13); sabitlenmiş koşum 36/36, tam paket 5558 test, build temiz.

## 0.4.752 — 2 Aralık 2026

### Konum ölçümü gerçek WebView2 penceresinde de doğrulandı

- Aynı dört konum sözleşmesi gerçek masaüstü WebView2 penceresinde ölçüldü: 48/48 (Edg/158) — yaş damgadan, elle arama önbelleksiz, otomatik tur 60 s önbellekli, IP çiftinde yön oku yok.
- İzin istemi gösterilmiyor: izin verilmeden panel isteği hiç başlatmadı (0 çağrı) ve doğrudan çağrı 4 010 ms'de kod 3 ile düştü; izin durumu prompt kaldı — hiçbir karar yazılmadı.
- Yeni koşum npm run test:e2e:net-location-webview (scripts/e2e_net_location_webview.mjs, rapor reports/konum/internet-konum-webview2.json); headless Chromium koşumu 36/36, tam paket 5551 test.

## 0.4.751 — 2 Aralık 2026

### Konum ölçümü sadeleşti (gecikmesiz, tek tıklama)

- e2e_net_location_page.js: tek settle ilkesi; waitFix/waitStoredAt çifti, waitIdle, 3 denemeli retry ve 150 ms yapay teslim gecikmesi kaldırıldı.
- Gerçek Chromium koşumu 36/36: at=timestamp (fark 0 ms, damga teslimden 3 478 ms eski), elle maximumAge 0 taze damga, otomatik tur 63,6 s önbellekli, IP çiftinde yön oku yok.
- Rapor güncellendi (reports/konum/internet-konum.md): yeni koşum değerleri ve sınır — teslim farkı artık Chrome'un kendi çözüm süresinden.

## 0.4.750 — 2 Aralık 2026

### Konum düğmesi bağlanana kadar kapalı

- Bağlanma asenkron olduğu için ilk tıklama sessizce yutuluyordu; düğme artık bağlanana kadar kapalı ve satır hazırlanıyor yazıyor.
- Panel dinleyicileri kurduktan sonra data-net-konum-bound yazılıyor; destroy düğmeyi yeniden kapatıyor.
- Gerçek Chromium ölçümü 36/36: markup kapalı/hazırlanıyor, bağlanınca açık; dört sözleşme aynı.

## 0.4.749 — 2 Aralık 2026

### Konum paneli gerçek Chromium izniyle ölçüldü

- Yaş position.timestamp ten geliyor: at = damga (fark 0 ms), teslim gecikmesi yaşa karışmıyor.
- Elle Konumu bul maximumAge 0 (önbellek yok); otomatik tur 60 s önbelleğini kullanıyor ve satır 1 dk önce yazıyor.
- İki IP düzeltmesi yön oku çizmiyor (karışık kaynak ölçülmedi, ibre gizli); gerçek Chromium izniyle 32/32 kontrol.

## 0.4.748 — 1 Aralık 2026

### Konum (internet): gerçek zaman damgası, cihaz-kaynaklı hareket yönü, tek kaynak etiketi

- Tarayıcı düzeltmesinin yaşı artık position.timestamp'ten geliyor (makul değilse şimdiye düşer), elle Konumu bul maximumAge 0 istiyor, otomatik tur 60 s önbelleği kullanıyor. Hareket yönü yalnız iki tarafı da cihaz kaynaklı ve aynı sağlayıcıdan düzeltmelerden üretiliyor; IP sıçraması/karışık kaynakta yön 'ölçülmedi' diyor. Durum satırında kaynak etiketi bir kez geçiyor. Odaklı testler 65/65, tam paket 5532/63, build ve cargo check temiz.

## 0.4.747 — 1 Aralık 2026

### Masaüstü WebView tarayıcı konumu izni: panel 'izin isteyemez — IP konumunu kullanın' diyor

- browserLocation izin durumunu navigator.permissions'ten okur (izin uydurmaz), izin zaten kapalıysa isteği hiç başlatmaz, yanıtsız konumu NET_DEVICE_GUARD_MS ile sınırlar; panel notu desktop bayrağıyla açılışta ve her render'da masaüstü izin sınırını yazar. Testler: internetLocation 35 + internetLocationPanel 17.

## 0.4.746 — 1 Aralık 2026

### Konum paneli gerçek arayüzde doğrulandı

- SİSTEM → Konum (internet) katı görünür; gerçek tarayıcıda Konumu bul, hedef ve GPS referansına aktar akışı çalışıyor.
- Yön yokken çift yön: yazımı giderildi; GPS referansı değişimi CSV paneline olayla yayılıyor.
- destroy() tüm panel dinleyicilerini söker; otomatik yenileme notu ve hata sonrası düğme durumu sadeleştirildi.

## 0.4.745 — 1 Aralık 2026

### Konum modülü: internetten konum + yön

- SİSTEM > Konum (internet): IP veya tarayıcı/OS konumu, hedefe kerteriz/hareket yönü, GPS referansına aktarma, kalıcı ayarlar. Açılışta ağ isteği yok; IP konumu şehir düzeyi olarak etiketli.
- Test: 41 yeni test (29 saf + 12 panel), tam paket 5508 geçti; build + cargo check + diff check temiz.

## 0.4.744 — 1 Aralık 2026

### Kare adımı: ölçülen iz noktaları (KAYIT ANALİZİ)

- KAYIT ANALİZİ'nde kare = çizilen iz noktası; düzgün-aralık varsayımı kaldırıldı (ölçüm: 12 gerçek kayıt, segment CV 0,40, eski kural p90 4,95 satır sapıyordu). Künye tek modülden; DTA aynı alanları okur.
- Kenar testleri: son karede taşma yok, oynatma sürerken tek kare, tek satırlı kayıtta adım kapalı. 5467 JS testi + build + cargo check yeşil.

## 0.4.743 — 1 Aralık 2026

### Kare adımı ölçüldü: düzgün-aralık varsayımı bırakıldı, kare = çizilen iz noktası

- **Ölçüm (12 gerçek kayıt, %APPDATA%\\Votex\\recordings, 8'inde çizilebilir iz):** satır aralıkları düzensiz — segment boyu CV medyan **0,40** (p90 0,61). Eski kural (iz boyu ÷ (satır−1)) ile bir kare adım, gerçek satırın konumundan medyan **0,68 satır** (p90 **4,95**, en kötü kayıtta 8 satır = 3,5 m) sapıyordu; 9216 satırlı iki kayıtta yalnız 3072 nokta çiziliyor (6144 satır aynı konum), yani bir "satır" adımı 0 m de gidebiliyordu. FPS'ten zaman türeten adım ise tıklama başına medyan **20,9 kare** atlıyordu (gösterim hızı varsayımı 2,4 m/s veri hızına uymuyor) — kare sarma için kullanılamaz.
- **Ayrıca bulunan kusur:** panel satır sayısını `result.points`ten (KONUM noktası) okuyordu; gerçek kayıtlarda konum kapısı reddedince bu 0 oluyor ve kare künyesi hiç görünmüyordu. Satır sayısı artık `max(points, radarPoints)` (ham satır).
- **Yeni kural (daha basit):** KAYIT ANALİZİ'nde kare = **çizilen iz noktası**. `recordingScene.stepRecordingDeviceFrame` bir önceki/sonraki noktaya oturur (mesafe noktalar arasındaki GERÇEK uzunluk); `recordingDeviceState()` `frameIndex`/`frameCount` verir. `sessionPlayback.recordingFrameSeconds` yalnız künye kapısı + `ms kayıt` ipucu için kalır (1/FPS); adım mesafesi artık FPS'ten türetilmez. İki model (süre + düzgün mesafe) tek kapıya indi.
- Testler: `recordingFrameStep.test.js` (gerçek panel + gerçek taşıma; kare 1/10 → 2/10 → 1/10, hız 2× → 16,7 kare/sn gösterim, künyesizde kapalı) · `recordingScene.test.js` düzensiz izde (1 m · 0,25 m · 4 m) adımın noktalara oturduğunu kilitler (uniform olsaydı 1,75 m) · `sessionPlayback.test.js` `recordingFrameSeconds` sınırları.

## 0.4.742 — 1 Aralık 2026

### Kare adımı sadeleştirildi: iki yardımcı tek modelde

- 0.4.741'deki `recordingFrameStepS` + `recordingFrameStepM` ikilisi tek `recordingFrameStep({recordFps, speedScale, totalM, rows})` oldu; süre ve iz karşılığı aynı kapıdan (kayıt FPS'i + en az 2 satır + ölçülü iz) dönüyor. Panelin kare modeli `{step, count, index}`e indi; düğme kapısı tek koşul (`!frame.step`).
- Test tarafındaki artık sayaç/import temizlendi; `recordingFrameStep.test.js` yalnız panel davranışını ölçer.
- Davranış aynı: kare ileri/geri konumu değiştirir, künye `i/N` güncellenir, hız oynatma FPS'ine yansır, künyesiz kayıtta adım kapalı. Kanıt: hedefli 34 test + tam paket.

## 0.4.741 — 1 Aralık 2026

### KAYIT ANALİZİ'nde kare kare ileri/geri — kayıt FPS'inden, tek modülden

- Kare adımı artık KAYIT ANALİZİ sekmesinde de çalışıyor: bir kare, kayıt FPS'i (satır ÷ çekim süresi) ile zamana çevrilir (`recordingFrameStepS`: 1/FPS ÷ gösterim hızı) ve ölçülen izdeki karşılığı ile (`recordingFrameStepM`: iz boyu ÷ (satır−1)) bir kare yürünür — kare indeksi künyedeki `i/N` ile BİREBİR hizalanır.
- Taşıma kartına `◀ Kare` / `Kare ▶` düğmeleri eklendi; oynatma duraklatılır, prob bir kare gider. Künye yoksa (eski `.bin`) adım DEVRE DIŞI ve künye "kare —" der — süre/indeks uydurulmaz.
- İkinci kural yok: kare süresi ve mesafesi `ui/recording/sessionPlayback.js`te; CANLI 3D / 3D RADAR künyesi ve DTA `acquisition` alanları aynı modülden beslenmeye devam ediyor.
- Ölçüm: yeni `recordingFrameStep.test.js` GERÇEK panel + GERÇEK `recordingScene` taşımasıyla koşar — bir kare ileri konumu (10 satır / 10 s, 10 nokta) 0 → 1 kare aralığı yürütür, künye `kare 2/10`; bir kare geri aynı konuma döner (`kare 1/10`); hız 2× oynatma FPS'ini `16,7 kare/sn (gösterim)` yapar, ölçülen `1 kare/sn` sabit kalır; künyesiz kayıtta iki düğme de kapalı ve konum değişmez. Ayrıca `sessionPlayback.test.js`e kare adımı birim testleri + `index.html` düğme sözleşmesi eklendi.

## 0.4.740 — 1 Aralık 2026

### Oturum kaydı tek modülde: ad · hız · kare · FPS · çözünürlük (üç sekme + DTA)

- Oynatma/isimlendirme mantığı tek modülde: `ui/recording/sessionPlayback.js`. Eski `recordingTransport.js` ve `recordingName.js` (testleriyle) SİLİNDİ; canlı/radar panelindeki kopya hız-kare mantığı oraya taşındı. Panel/sahne arayüzü korundu.
- Künye tek yerden: **kayıt FPS'i** çekim künyesinden ÖLÇÜLÜR (`startedAt`/`stoppedAt`; `createRecording` artık yazıyor), künye yoksa "—" — sayı uydurulmaz. **Oynatma FPS'i** GÖSTERİM'dir (120 ms × hız). **Çözünürlük** uzamsal: ölçülen hücre boyu (m) + nokta sayısı.
- CANLI 3D / 3D RADAR kartında `#live-replay-info`, KAYIT ANALİZİ taşıma kartında `#recording-transport-info`: ad · kayıt FPS (ölçülen) · oynatma FPS (gösterim) · kare i/N · hücre + nokta. İki sekmede aynı modül yazıyor.
- DTA öğrendi: `acquisition` bloğu `name`/`recordFps`/`playbackFps`/`frameIndex`/`frameCount`/`resolution` taşıyor ve `votex_live_state` bunları "Kayıt künyesi / Kare hızı / Kare / Çözünürlük" satırlarına çeviriyor; boş alan satır doğurmuyor. Sistem istemi de tek modülü adıyla söylüyor.
- Ölçüm: `sessionPlayback.test.js`, `livePanel.test.js` (gerçek panel: "kayıt 1,7 kare/sn (ölçülen)" / künyesizde "kayıt —"), `recordingRecentOpen.test.js` (KAYIT ANALİZİ kartı), `test_votex_live_state.py` (+2).

## 0.4.739 — 1 Aralık 2026

### Cihaz → obje uçtan uca panelde; kalibrasyon betiğinin sıfır-gürültü hatası

- Sentetik 5 m fikstürü artık PANELİN gerçek hattından geçiyor: `bindLivePanel` → oynatma/analiz turu → `deviceTrackNow` → `analyzeLiveCells` → gerçek `#live-range-note` düğümü. Panel satırı "cihaz → obje: 5 m · 53,1° · veri çerçevesi" yazıyor; kalibrasyon yokken 0 nokta + "kalibrasyon yok", kapı reddinde "kapı reddetti" aynı hattan ölçülüyor. Test, düğümü sahte DOM'da gerçekten yazdırıyor (kaynak kilidi değil).
- `positionCalibration`: duruşta jitter'ı 0 olan sabit sütun "sonsuz SNR" ile iki eksenin de kazananı oluyordu (gerçek kayıtlarda `#7`, Δ 14 birim). Taban artık verinin kendi çözünürlüğü: duruş penceresindeki en küçük pozitif gürültü; hiçbir sütun jitter göstermiyorsa oran ölçülemez denir. Karar değişmedi (exit 2), gerekçe artık gerçek engeli yazıyor.
- Gerçek 11 kimlik dosyası betikten geçti: 7'sinde kaydırma penceresi var, hiçbirinde iki eksende BAĞIMSIZ hareket yok → exit 2 (veri sınırı: operatörün 1 m Y kaydırması). Ayrıntılı tablo `reports/amac/cihaz-ve-obje-nerede.md`.

## 0.4.738 — 1 Aralık 2026

### Cihaz → obje: kalibrasyon çalışma zamanına bağlandı

- Kalibrasyon okuma/izi tek modülde: `ui/device/positionTrack.js` (`shared/positionCalibration.json` ya da oturum içi kimlik ölçümü). Kalibrasyon yoksa/kapı reddederse 0 konum noktası; sebep arayüzde yazılır.
- Canlı menzil satırı artık "cihaz → obje": `ui/live/deviceTargetLink.js` ölçülmüş cihaz izini tespit konumuyla aynı uzayda birleştirir; iki ölçülmüş nokta yoksa sayı yazmaz, "ölçüm yok" der.
- Derinlik satırı "formül … ölçüm değil" olarak etiketlendi.
- Sentetik fikstür (bilinen 5 m yürüyüş + hedef) ile 17 yeni test: mesafe hatası %10 altında, açı beklenen değerde; kalibrasyon yok/kapı reddi → 0 nokta.

## 0.4.737 — 1 Aralık 2026

### Kadraj planında çift dönüş dalını tek koşula indir

- Sadeleştirme turundan kalan birebir kopya dönüş bloğu (sabit yükseliş + pin) tek koşula indirildi. setupPrune testi temizliği Windows'ta kalan klasör yarışına karşı yeniden denemeli. Kanıt: temsili 4 kayıtta sonda sayıları raporla birebir aynı, tam paket 3/3 yeşil.

## 0.4.736 — 1 Aralık 2026

### Kadraj sözleşmesi sadeleştirildi

- viewFit'teki tekrar eden yarı-açı/mesafe tabanı hesabı tek yere indi, sabit yükselişte pin aday taraması boşuna koşmuyor; liveSurface'ta erişilemeyen kutu taraması ve dağınık kadraj-dışı temizliği tek noktaya toplandı; ölçüm sondasındaki çift import ve çift rapor bloğu atıldı. Davranış aynı: 240 odaklı test + build yeşil, gerçek kayıtla sonda %100 kadraj içi.

## 0.4.735 — 1 Aralık 2026

### Kadraj sözleşmesi panelde test edildi

- CANLI 3D kadraj sözleşmesi panel seviyesinde dar bir testle kilitlendi: 'kadraj dışı: N' satırı aykırı süzgeciyle ve radar kilidi çözülünce kameranın kayıtlı otomatik poza yumuşak (zıplamadan) dönüşü gerçek panel yolundan ölçülüyor.

## 0.4.734 — 1 Aralık 2026

### Kadraj sözleşmesi iki yönlü: aykırı süzgeç · küçülme dönüşü · jest iptali

- Tek uzak parça haritayı küçültmüyor (p95 aykırı süzgeci, 'kadraj dışı: N'), içerik küçülünce/radar kilidi çözülünce kamera otomatik pozdayken yumuşak dönüyor; operatör dokunuşu süren uçuşu anında iptal ediyor.

## 0.4.733 — 1 Aralık 2026

### CANLI 3D: kadraj yolu tek uygulama noktasına indi

- Üç kopya blok tek applyFraming'de; soft bayrağı kalktı, 🎯/açı yolu anında, içerik büyümesi pencereyle aynı uçuşta. Davranış aynı: 3,65/3,779/5,212 m taşınma, tüm köşeler içeride.
- Sondadaki ikinci rAF kuyruğu ortak headlessScene yardımcısına bağlandı; iki büyüme testi birleşti, derinlik büyümesi testle kilitlendi.

## 0.4.732 — 1 Aralık 2026

### CANLI 3D: içerik büyümesinde kadraj yumuşak uçsun

- İçerik büyüyünce refitIfContentGrew kadrajı pencere büyümesiyle aynı yoldan 520 ms'lik uçuşla tazeler; operatörün 🎯 çağrısı anında kalır.
- Ölçüm: 3 gerçek kayıt × geniş/dar tuvalde uçuş oturunca taşma 0 (3208/3264→3264/3264, 8258/8288→8288/8288, 14850/15016→15016/15016); hedef poz 0.4.731 ile birebir aynı.

## 0.4.731 — 30 Kasım 2026

### CANLI 3D kadrajı içerik büyüyünce tazelensin

- Eş zamanlı analizde kadraj yüzeyle kurulup gövdeler sonra ekleniyordu; geniş tuvalde derinlik kutuları ekran dışında kalıyordu (ölçüldü: 14850/15016 köşe, dikey NDC 1,146). Kadraj artık son içerik kutusunu ve otomatik pozu saklıyor, içerik aşarsa aynı kuralla tazeleniyor; operatörün elle oynattığı kamera korunuyor.
- Ölçüm: 3 gerçek kayıt × 3 tuval oranı; taşma 56/30/166 köşe → 0, max |Y| 1,10–1,15 → 0,82–0,83. Odaklı testler 38 + radar 31, tam paket 5408 test, build ve diff kontrolü yeşil.

## 0.4.730 — 30 Kasım 2026

### 3D radar kadrajı cihaz izini ve tespitleri birlikte alsın

- Radar sekmesinde konum işareti ve tespitler içeriğin sınır kutusuna göre kadrajlanır; ilk veride ve tarama büyürken tazelenir, operatörün elle kurduğu kamera korunur.

## 0.4.729 — 30 Kasım 2026

### CSV 3B kadrajı içeriği kapsıyor

- CSV yüklenince varsayılan kamera havuzun 2 köşesini görüş hacminin dışında bırakıyordu; addCsvOverlayToScene artık kapsamayı NDC projeksiyonuyla ölçüp gerekirse HİBRİT'in kadraj kuralını (frameHybridContent) uyguluyor. Kapsıyorsa kamera kımıldamıyor. Regresyon: ui/viewer/__tests__/csvFraming.test.js. Ölçüm: scripts/framingCoverageProbe.test.js.

## 0.4.728 — 30 Kasım 2026

### Cihaz ve objeler 3B kadrajda birlikte görünsün

- Kayıt analizinde kamera yalnız tespit kutularına oturuyor, cihaz izi (22–30 m) ekran dışında kalıyordu: kadraj artık cihaz izini de kapsıyor (5 gerçek kayıtta yapı kadrajı r 3,2–22,9 → cihazla 6,8–23,7, iz kadrajda 5/5).
- Tespit koordinatları zaten ölçülen yerdeydi (orijinde 1/236 tespit, en yakın cihaz izi medyan 0,18–0,28 m); canlı 3B tüm sahneyi parça parça kadrajladığı için cihaz işareti orada zaten görünüyor.

## 0.4.727 — 30 Kasım 2026

### Değerli hücresinde obje numarası ve yayılım oranı

- Alt künyedeki Değerli hücresi hangi objeyi okuduğunu listedeki numarasıyla yazar (#3 metal) ve ölçülen yayılım oranını yanında verir (yayılım %30); numara panelin kendi tablosundan gelir, ikinci numara kuralı yok.
- Oran UYDURULMAZ: yayılım ölçülmediyse yüzde yazılmaz, motor kanıtı (core_halo) yolunda yalnız obje numarası görünür; gerekçe başlıkta (title) kalır.

## 0.4.726 — 30 Kasım 2026

### Alt künye testi ve depo temizliği

- livePanel alt künye testi depoya işlendi: seçim sonrası Hedef hücresi listedeki tür sayımıyla, Değerli hücresi ölçülen en düşük metal yayılımıyla (eşik modülün kendi sabitleri) doğrulanıyor; test dosya içi sıradan bağımsız ve temizlemede iki hücre '—'ya dönüyor.
- Yayının ürettiği kanal okuması, DTA oturum hafızası ve geçici artefaktlar izleme dışına alındı; 0.4.725 yayını depo commit'i ve v0.4.725 etiketiyle senkronlandı.
- VOTEX 0.4.726 Windows setup üretildi.

## 0.4.725 — 30 Kasım 2026

### Alt künye Hedef/Değerli hücreleri panel seviyesinde ölçülüyor

- livePanel testi seçim sonrası Hedef hücresinin listedeki tür sayımıyla, Değerli hücresinin ölçülen en düşük yayılımla (eşik modülün kendi sabitinden) dolduğunu doğrular; temizlemede iki hücre '—'ya döner. Test artık dosya içi sıradan bağımsız (hücre varsayılanına yaslanmaz).

## 0.4.724 — 30 Kasım 2026

### Değerli metal yayılımı gerçek kayıtlarda ölçüldü; okuyucusuz eşik dosyası yazıcısı kaldırıldı

- preciousProbability eşikleri kendi girdisiyle (hale/çekirdek oranı) 170 gerçek kayıtta ölçüldü: 3359 metalin %93'ü oksitlenmiş bandında, %3'ü keskin; dosya rozetinin 14/32 'yüksek' kararı yayılım 0'dan geliyor ve modülün 'yokluk kanıt değildir' kapısıyla çelişiyor. Eşikler doğru eksende ve inert değil, ancak bağımsız etiket yok. metalCalibration'ın okuyucusu olmayan shared/metalSignature.json yazıcısı (--apply) kaldırıldı; kalibrasyon yalnız ölçüyor.

## 0.4.723 — 30 Kasım 2026

### Değerli metal eşik ölçümü

- preciousProbability eşikleri 50 vaka/117 metal gerçek arşivle sınandı: motor spreadRatio'su ile morfoloji ayrışmıyor (AUC 0,651); eşik dosyası hiçbir modülde okunmuyor (runtime 0 okuma), eşik değiştirilmedi.

## 0.4.722 — 29 Kasım 2026

### Alt künye panel testleri

- CANLI 3D seçimi ve kayıt analizi, Hedef/Değerli hücrelerinin panelden gelen metni bastığını panel seviyesinde ölçer; temizlemede hücreler '—'ya döner.

## 0.4.721 — 29 Kasım 2026

### Alt künye: mesafe ölçeği, hedef kutusu, değerli metal olasılığı

- Alt gösterge mesafesi derinlikle aynı ölçekten okunur (64,2 yerine 6,4 m mümkün); tünel/metal/oda/mezar sayımı ve düşük metal yayılımından değerli metal olasılığı aynı şeride eklendi.

## 0.4.720 — 29 Kasım 2026

### Hover çipi satır kimliğini taşıyor (#n · tür · hüküm)

- 3B hover çipi artık yalnız numara değil, tablonun okuduğu satırın kimliğini yazar: #n · tür · HÜKÜM (ör. #1 · metal · ÇİZ). Tek kaynak recordingRowCardLabel; satır bulunamazsa yalnız numara kalır. Gerçek uygulama ölçümü: çip metni tablo satırıyla birebir aynı, çip hâlâ tuval içinde ve tabloya binmiyor (19/19 kontrol).

## 0.4.719 — 29 Kasım 2026

### Kayıt analizinde hover gövdeyi ışımayla vurguluyor

- İmlecin üstündeki gövde CANLI 3B'nin ışıma payıyla (+0,85) belirginleşir; hover bitince, seçim değişince ve sekme kapanınca taban ışıma geri yazılır. Opaklık nakil (reveal) kanalında kalır — gerçek ölçümde hover'ın opaklık artışı eziliyordu (0,3325 sabit), bu yüzden yalnız ışıma kullanılır (0,8 → 1,65 → 0,8). Seçili satır hover'a verilmez. Gerçek uygulama: 27 tespitli kayıt, 17/17 kontrol.

## 0.4.718 — 29 Kasım 2026

### Bayat hover bırakılıyor — çip eski gövdede kalmıyor

- Kayıt analizinde yeni analiz ve sekme değişiminde hover bırakılır; çip eski #n ile ekranda kalmıyor. Gerçek uygulamada 16/16 ölçüldü.

## 0.4.717 — 29 Kasım 2026

### Hover çipi kenarda kırpılmıyor — konum kuralı ölçüldü

- Gerçek uygulamada ekran görüntüsüyle doğrulandı: çip imlecin yanında okunur; tuval altı viewport'a yakın olduğu için sabit +14 kuralı çipi taşırıyordu, hoverChipPosition kenara sığmayınca sol/üst tarafa geçiyor.

## 0.4.716 — 29 Kasım 2026

### KAYIT ANALİZİ 3B hover çipi + Escape — ortak gövde seçici

- Kayıt analizi jesti CANLI 3B bağlayıcısına taşındı (owner'lı çoklu bağ); hover imleci/çipi ve Escape seçim bırakma eklendi, elle pointer hattı silindi.

## 0.4.715 — 29 Kasım 2026

### HUD modul siniri netlesti, olu hideHud dali kalkti

- stageHud yalniz cizer, stageDepthFocus modul yasam dongusunu yonetir; show HUD'u her zaman acar, olcek olcume bagli. Kayit panelindeki ikinci gorunurluk cagrisi ve seceneksiz hide yolu tek kapiya indi.

## 0.4.714 — 29 Kasım 2026

### Kayit analizi 3B secimi tek kurala alindi

- Tiklama satiri secer, surukleme secmez, satirsiz govde secilmez; karar recordingBodyPick'te ve surukleme payi liveBodyPick'te tek yerde.

## 0.4.713 — 29 Kasım 2026

### Sekme degisiminde HUD tek kapidan kapanir

- CANLI 3B ve HIBRIT'ten cikista pusula/derinlik cetveli yeni sekmede kalmiyor; kapanis rail'de tek yolda, modul damgasi await oncesi yazilir.

## 0.4.712 — 29 Kasım 2026

### KAYIT ANALİZİ 3B tıklama + HUD çıkışı

- pickedBody üyeliği alt ağaç oldu (kayıt kovalarındaki gövdeler seçilir); KAYIT ANALİZİ'nden çıkışta HUD gizlenir.

## 0.4.711 — 29 Kasım 2026

### Sahne standardı: HUD, gövde seçimi ve kayıt üç modülde

- KAYIT ANALİZİ ve 3D RADAR artık CANLI 3B'nin HUD'ını (pusula, derinlik cetveli, ray üzerindeki şimdi kutusu, alt künye) ve odak derinlik ölçeğini kullanıyor; zincir tek yerde: ui/ui/stageDepthFocus.js.
- 3B ekran tıklaması kayıt analizinde de tablo satırını seçiyor (CANLI 3B'nin liveBodyPick seçicisi; sürükleme elenir, satırı olmayan gövde seçilmez). Radar seçimi HUD ölçeğini seçilen tespitin derinliğine odaklıyor.
- Kayıt/oynatma kartları ve kayıt listesi (tek #screen-record-group) artık live, radar ve recording modlarında görünür — kayıt her yerde aynı panelden.
- Test: yeni stageDepthFocus 5; ui/live + ui/recording + ui/ui 1797 test (151 dosya). Başsız DOM'da HUD çizilmez (classList yoksa sessizce atlanır).

## 0.4.710 — 29 Kasım 2026

### Dar tuval eşiği kutu eşiği değil: kapsam düzeltildi

- NARROW_CANVAS_PX yalnız odak etiketlerini kısaltıyordu, 'şimdi' kutusunu gizlemiyordu; sabit LABEL_COMPACT_CANVAS_PX olarak kapsamına göre adlandırıldı ve yorumda iki sınırın ölçümü yazıldı.
- Ölçüldü (gerçek uygulama, 1 px adım): kutu sığma sınırı 103 px tuval (102'de gizli, 103'te 0,1 px payla açık; kutu sabit konumda sağ 125,4 · tuval solu 22,5), etiket kısaltma sınırı 230 px (231 kısa, 232 tam). 230 kutu sınırına çekilmedi: 103-229 px arasında tam etiket kaydırılınca tuvale sığmaz ve yazı düşerdi.
- Test: stageHudDepthFocus 15 (229/230 kısaltma sınırı, 150 px tuvalde etiket kısa + kutu açık).

## 0.4.709 — 29 Kasım 2026

### Sürüm tazeleme — kod değişmedi

- İşlevsel değişiklik yok: 0.4.708'de yayınlanan kod aynen taşınır, sürüm operatör talebiyle tazelendi.
- Önceki turda ray üzerindeki şimdi kutusu gerçek uygulamada ölçüldü (çakışmada 6,1 px boşluk, uçlarda 1 px içeri kayma, dar tuvalde ~100 px'te gizlenme); bu ölçüm kod değişikliği gerektirmedi.

## 0.4.708 — 29 Kasım 2026

### HUD: tek sığdırma yardımcısı

- Ray üzerindeki şimdi kutusu ile kısa form açıklaması tek fitInCanvas yardımcısına indirildi; odak anahtarındaki ölü t terimi kaldırıldı. Davranış aynı.

## 0.4.707 — 29 Kasım 2026

### HUD: ray üzerinde şimdi değeri

- Canlı 3B derinlik çubuğunda marker hizasına kutulu şimdi okuması eklendi; uç kaydırma, etiket çakışma şeridi ve dar tuval gizlemesiyle.

## 0.4.706 — 29 Kasım 2026

### Seçim köşe parantezleri ve alt künye şeridi

- CANLI 3B'de seçili gövde dört köşe paranteziyle işaretleniyor (ekran sınırından, kamera içinde/ekran dışında çizilmez) ve HUD'un ayağına üç hücreli künye şeridi geldi: derinlik, kamera mesafesi, ekrandaki görünüm açısı.

## 0.4.705 — 29 Kasım 2026

### Canlı 3B seçim hattı sadeleştirildi

- Hover temizliği tek fonksiyonda, çip düğüm olarak veriliyor ve yalnız metin varken kuruluyor; modifier'lar basıştan okunuyor, sürükleme payı tek dal, sahne hover API'si dönüşsüz, liste kaydırma tek yerde. Davranış ve eşikler değişmedi.

## 0.4.704 — 29 Kasım 2026

### Tüketicisiz kimlik denetimi ve jest numunesi kaldırıldı

- Panelde görünür bir satıra bağlanmayan, hiçbir karar üretmeyen kimlik denetimi ve dokunmatik jest numunesi kodu kaldırıldı; sürükleme payı, hover ve seçim yolları değişmedi.

## 0.4.703 — 29 Kasım 2026

### Çift tıklama kilidi modifier'lı seçimi yutmaz

- Canlı 3B gövde seçiminde 280 ms kilit yalnız modifiersız basışa uygulanıyor; Ctrl/Cmd ile seçime ekleme ve Shift ile aralık her zaman geçiyor, modifier'lı basış kilidi kurmuyor.

## 0.4.702 — 29 Kasım 2026

### Canlı 3B seçim hattı: kilit, modifier, hover ve süzgeç

- Tuvalde çift tıklama kilidi, Ctrl/Cmd/Shift taşıma, seçilen satırı görünüre getirme, analizde bayat hover bırakma, canlı sekmede genel seçim hattını susturma, hover gövde vurgusu ve kimlik çipi, görünen satır süzgeci önbelleği, dokunmatik jest numunesi ve süzgeç açıkken doğru satırı seçme.

## 0.4.701 — 28 Kasım 2026

### Canlı 3B'de gövde üstünde imleç işaretçi

- Seçilebilir analiz gövdesinin üzerine gelince imleç işaretçiye döner, gövde yokken normal kalır. Tarama kare başına en fazla bir ışın ve yalnız gövde grubunda; modül yalnız kendi yazdığı imleç değerini geri alır.

## 0.4.700 — 28 Kasım 2026

### 3B gövde seçimi: kesit çakışması sadeleştirildi

- Gövdeye tıklama kesit/profil çizmez; eşleştirme artık yalnız satır sırası döndürür (bodyRowPosition) — kullanılmayan dönüş alanları, okunmayan boolean ve yinelenen test kurulumu kaldırıldı. Davranış değişmedi.

## 0.4.699 — 28 Kasım 2026

### Canlı 3B'de gövde tıklaması kesit çizmesin

- CANLI 3B'de analiz gövdesine denk gelen basış yalnız hedef seçer: aynı tıklamada derinlik kesiti/profili çizilmez (kesit yolu tek seferlik işareti okur). Boş alana tıklama ve ölçüm aracı davranışı değişmedi.

## 0.4.698 — 28 Kasım 2026

### 3B'de gövdeye tıklayarak hedef seçimi

- Canlı 3B tuvalinde gövde→satır eşleşmesi eklendi (kimlik: userData.structure; birleşik gövde üye listesinden); seçim listedeki tek girişten (activateRowAt → applySelection) geçiyor, boşluk çizim modu/ölçüm tıkı/sürükleme kapılarıyla çakışmıyor.

## 0.4.697 — 28 Kasım 2026

### Seçenek kapanınca 3B kamera eski yönüne dönüyor

- Çekim ekseni seçeneği kapatılınca 2B harita kendi çerçevesine dönüyor ama 3B kamera eksende bıraktığı yönde kalıyordu; iki görünüm farklı çerçeve anlatıyordu. Artık seçenek açılırken kameranın ÖNCEKİ yönü ölçülüp saklanıyor ve kapatılınca oraya dönülüyor (releaseScanUp); eksen kadrajı hiç uygulanmadıysa ya da operatör bu arada elle döndürdüyse kameraya dokunulmuyor ve hiçbir şey yazılmıyor.

## 0.4.696 — 28 Kasım 2026

### Çekim ekseni tek listeden: 2B ve 3B aynı kanıt

- 2B harita manyetik iz yoluna düştüğünde eksen mapPoints'ten, 3B ise panel.scene.points'ten okunuyordu; iki görünüm farklı eksene dönebiliyordu. Liste seçimi artık panelde tek yerde (planDrawPoints) ve eksen kanıtı bir kez scanUpEvidenceNow ile haritanın gerçekten çizdiği listeden hesaplanıp hem renderLivePlan'a hem 3B kadraja aynı nesne olarak veriliyor. 3B/çizim ikinci bir eksen hesabı yapmıyor.

## 0.4.695 — 28 Kasım 2026

### 3B azimut da çekim eksenine kuruluyor

- Harita üstü = çekim ekseni seçeneği 2B haritayı döndürüyordu ama 3B sahne kendi azimutunda kalıyordu; iki görünüm farklı yön anlatıyordu. Artık seçenek açıkken 3B kameranın yatay yönü aynı ölçülmüş eksenden kuruluyor (kamera eksenin tersinde, eksen ekranda dikey; yükseliş operatörün açısından korunur), kaynak tek yer: ui/live/scanUp.scanUpAzimuth. Kanıt yoksa kamera kıpırdamıyor ve hiçbir şey yazılmıyor.

## 0.4.694 — 28 Kasım 2026

### Harita dönerken köşeler kapanıyor

- 2B harita çekim eksenine döndürülünce kare 45° gibi açılarda köşeleri boş bırakıyordu. Dönme artık örtme ölçeğiyle birlikte uygulanıyor (0°/90° → 1, 45° → √2, tek kaynak ui/live/scanUp.scanUpCoverScale) ve kırpma ekran karesinde kuruluyor; imleç/iz/işaret/buluntu/ok aynı dönüşümden geçtiği için konumları tutarlı kalıyor. Kanıt yoksa dönme, ölçek, işaret ve metin yine yazılmıyor.

## 0.4.693 — 28 Kasım 2026

### Harita üstü = çekim ekseni

- 2B haritaya 'Üst = çekim' seçeneği: eksen ölçüm sırasından (scanDirection), dönme + çift uçlu işaret; kanıt yoksa dönme/işaret/metin yok.

## 0.4.692 — 28 Kasım 2026

### Pusulasız cihazda 'pusula alanı yok' arıza gibi yazılmıyor: harita cihaz çerçevesinde

- Baş kapısı sebebi artık 'cihazda pusula yok — yön harita çerçevesine göre' diyor (ölçülen |ort|/SD oranıyla) ve satır 'baktığı yön gösterilmedi' diye başlıyor; ok/iğne yine çizilmez, mutlak kerteriz uydurulmaz.

## 0.4.691 — 28 Kasım 2026

### Kayıt bitince saha etiketi formu açılıyor; .jsonu uygulama aynı kök adla yazıyor

- Form: Δh, şerit metre, nişan onayı, not. Yazma tek yoldan Rust'ta (save_recording_label): dosya adı kaydın kökünden türer, ölçümler ve açık nişan onayı doğrulanır; eksikse dosya yazılmaz ve sebebi satırda görünür.

## 0.4.690 — 28 Kasım 2026

### Sonda etiketsiz kayıtları sessizce geçmiyor: kayıtsız/bozuk/yanlış adlı etiketler raporun başında sayılıyor

- Klasördeki tüm .json dosyaları beşe ayrılır: kayda bağlı etiket, bozuk (nedeniyle), kaydı yok, sınanan küme dışında, kayıt yan dosyası (.meta.json — etiket değil).
- Adı bir kayda benzeyen kayıtsız etiket 'ADAY, bağlanmadı' olarak yazılır; sonda onu kendiliğinden bağlamaz, o kayıt 'etiket yok' demeye devam eder.

## 0.4.689 — 28 Kasım 2026

### Nişansız kalibrasyon kolu protokole ve sondanın etiket şemasına eklendi

- Kol B: sensör sehpaya sabit, açıölçerle 30/45/60°, hedef huzme izine konur ve şerit metreyle ölçülür — α ile d mekanik bağlı olmadığı için model hatası açı hatasından ayrılır.
- Etikete arm/angleDeg girdi; nişansız kolda nişan aranmaz, d_model ölçer açısıyla hesaplanır ve |kayıt α − ölçer α| raporda ayrı medyan/en kötü olarak yazılır.

## 0.4.688 — 28 Kasım 2026

### Etikette aimed eksikse nişan doğrulanmış sayılmıyor

- readLabel artık aimed alanını üç durumlu okuyor: yalnız açık true doğrulanmış nişan sayılıyor; alan yoksa kayıt karşılaştırmaya girmiyor ve raporda 'nişan beyan edilmedi (aimed yok)' yazıyor.

## 0.4.687 — 28 Kasım 2026

### Saha etiketleri eğim-menzil sondasına bağlandı

- Kaydın yanındaki etiket JSON'undan dropM ve tapeM okunup d_model = Δh·tan α ile karşılaştırılıyor; rapora hata tablosu yazılıyor, etiketsiz kayıtta 'etiket yok' deniyor ve sayı uydurulmuyor.

## 0.4.686 — 28 Kasım 2026

### Eğim-menzil sondası sadeleşti + saha ölçüm protokolü

- tiltRangeProbe: kullanılmayan senaryo/varsayım kodu ve kopya sütunlar kaldırıldı, sayılar değişmedi; etiketli saha ölçümü protokolü eklendi.

## 0.4.685 — 28 Kasım 2026

### Eğimden menzil sondası: açı ölçülüyor, dikey baz ölçülmüyor

- Eğimden menzil aday modeli (d = Δh·tan α) gerçek kayıtlarda ölçüldü: eğim 0,1–0,6° gürültüyle okunuyor ama 8/14 kayıtta sabit (montaj açısı), dikey baz ve huzme nişanı hiçbir yerde ölçülmüyor, referans menzil yok — bu yüzden üretime alınmadı; sonda ve rapor eklendi.

## 0.4.684 — 28 Kasım 2026

### Hedef menzili birimle, sıcak/soğuk ve 'yanlış yöne gidiyorsun'

- Metre kanıtı yoksa menzil birim olarak yazılır; iki ardışık menzil ölçümü bir ölçülen hücre eşiğiyle kıyaslanıp 'ısınıyorsun / soğuyorsun' denir, uzaklaşırken 'yanlış yöne gidiyorsun' eklenir; yönlendirme satırı her turda tazelenir ve aynı ölçüm noktası önbellekten okunur.

## 0.4.683 — 28 Kasım 2026

### Odak satırı ile otonom işaret aynı hedefi anlatıyor

- Pencere artık işaretli hedefin kendi penceresinden gelir; hedef adı odak satırında yazılır; stopLivePanel otonom hedefi sıfırlar; panel testi metre kanıtlı 'hedef üzerindesin' satırını ve çoklu seçimde aynı hedefin korunmasını doğrular.

## 0.4.682 — 28 Kasım 2026

### Otonom tarama panele bağlandı

- Tek seçili bulgu hedef olur: odak satırında ayrıntılı geçiş planı, yönlendirme satırında hedef menzili/dönüşü ve 'hedef üzerindesin' yazar. Seçim okuması ve plan türetmesi sadeleştirildi; eşik ve analiz davranışı değişmedi.

## 0.4.681 — 28 Kasım 2026

### Doygunluk ölçümü ve otonom tarama karar katmanı

- Doygunluk sinyalleri gerçek kayıtlarda opt-in sonda ile ölçüldü (keşif, tekrar, sigma/max|B|); üretim eşiği ve davranışı değişmedi. Otonom tarama için sınıflandırma, hedef işaretleme, ayrıntılı geçiş planı ve navigasyon cümlelerini kuran saf modül eklendi.

## 0.4.680 — 28 Kasım 2026

### Kayıt analizi özetinde tur sayısı ve kaynağı

- Operatör liste neden kısaldı diye sormasın: kayıt analizi özetine tur satırı eklendi. Metin tek kaynakta recordingPassNote: ölçülmüşse 'tur N · kaynak: canlı benzetimi (hedef M yapı)', süre yoksa 'tur N · kaynak: yedek (süre okunmadı)', tur yoksa satır yazılmaz. Panel yalnız özet birleşimine ekliyor, kendi cümlesini kurmuyor. 4 birim testi + gerçek panel testi (özet satırı) + 5154 tam paket geçti.

## 0.4.679 — 28 Kasım 2026

### Tur hedefi canlı son liste; önek vekili kaldırıldı

- Soru: önek tepesi doğru hedef mi? Aynı 10 kayıtta kurallar kıyaslandı (rapor tur-kurallari.md): sabit 2 8/10 kapsıyor, sabit 5 10/10 ama canlı son listeden sapma 77, sabit 8 sapma 160, nokta eşiği 1 kaydı kaçırıyor, önek+canlı sapma 39, yalnız canlı son sapma 17. Karar: ayarla — önek üretimden kaldırıldı; hedef canlı benzetiminin son listesi. Süre yoksa yedek 5 (ölçüldü; 8'in sapması 160 idi). Seçim 5-2-2-2-2-2-2-2-4-2; 1836 -> 4 tur/75 ve 1761 -> 2 tur/32 değişmedi; maliyet 52-440 ms. 5153 test geçti.

## 0.4.678 — 28 Kasım 2026

### Tur seçimi kodu sadeleşti (davranış aynı)

- Taze gözle inceleme: karar kuralı iki kez yazılıydı (döngü + chooseRecordingPasses), görünür sayımı her seferinde panel hükmü satırlarını kuruyordu, üç yerde gereksiz duyarlılık koruması ve ölü bir yedek dal vardı. Tek karar selectCoveringPass (ölçüm dışarıdan, ilk kapsayanda durur), sayım recordingVerdict.visibleCount (aynı iki şart, metin yok), korumalar ve ölü dal kaldırıldı; sonda üretim önek oranlarını import ediyor. Oturum tepesini hedefe katma alternatifi ölçüldü ve reddedildi (tepe != son liste: 1867 38/1, 247 11/3) cunku operatorun 75 dedigi sayi son liste. Secim degismedi: 5-2-2-4-3-3-2-2-4-2, 1836 -> 4 tur/75; maliyet 58-527 ms, tam paket 5153 gecti.

## 0.4.677 — 28 Kasım 2026

### Tur hedefi canlı benzetimini de kapsıyor

- Önek tepesi tek başına canlı oturumun son listesini kapsamıyordu: 1836 noktalı kayıtta seçilen 2 tur 43 yapı verirken canlı benzetimi 75 veriyor. Hedef artık max(önek tepesi, canlı benzetimi); canlı benzetimi üretimde (liveTickPoints/liveSessionSimulation, süre künyeden) ve sonda aynı fonksiyonu kullanıyor. 10 kayıtta hedef 6-2-1-7-6-15-2-7-75-32, seçilen tur 5-2-2-4-3-3-2-2-4-2; 1836 kaydı 4 turla 75 (canlı benzetimiyle eşit), 10/10 hedef karşılanıyor. Maliyet 49-521 ms. Süre okunamazsa benzetim yapılmaz, hedef önek tepesinde kalır.

## 0.4.676 — 28 Kasım 2026

### Kayıt analizi tur sayısını veriden tespit ediyor

- Sabit 8 tur yerine kayıt başına seçim: canlı vekilini (önek tepesi, 10 nokta dilimi) karşılayan en küçük tur (2-8) ölçülüp kullanılıyor. 10 gerçek kayıtta seçilen tur 5-2-2-4-3-3-2-2-2-2; hepsi canlı vekilini kapsıyor, toplam görünür yapı 287 -> 146, maliyet 34-108 ms. Süre/2,5 s (28-168 tur) canlı defter benzetimiyle uyuşmadığı için kullanılmadı; küçük tur sayıları oynak olduğu için sabit küçültme yerine kayıt başına tespit seçildi. Sabit passes veren sondalar ve eşik/hüküm kuralı değişmedi.

## 0.4.675 — 28 Kasım 2026

### Kayıt analizi: tur artınca yapı düşmesi giderildi

- İlerlemeli kayıt analizinde tespit defteri satırı her turda son ölçüye taşınıyor, komşu yapıları yutuyordu; 1761 noktalı kayıtta 12 tur 76 yapıdan 48 turda 42'ye düşüyordu (satır kayması medyan 3 hücre, p90 10; 12 turun satırlarından yalnız 43/76 konumca duruyordu). Deftere matchAnchor seçeneği eklendi: eşleştirme satırın ilk ölçü kutusuna göre, ölçü yine tazelenir; kayıt analizi bu yolu açar, canlı varsayılanı değişmedi. Önce/sonra: 4/8/12/16/24/32/48 tur 47-76-77-85-93-98-99 (düşüş yok), 12 turun satırları 48 turda 76/77 (%99). Tur sayısı 8, eşik ve hüküm kuralı değişmedi.

## 0.4.674 — 27 Kasım 2026

### Kayıt analizi 8 tur

- Kayıt analizinde ilerlemeli tarama 4 turdan 8 tura çıktı: en yeni kayıtta 3 yapı yerine 6, 10 kayıtta görünür yapı 179 → 283.
- Ölçüm: canlı vekilini (önek tepesi) 4 tur 9/10, 8 tur 10/10 karşılıyor; en yavaş koşu 75 ms. Eşik, hassasiyet ve hüküm kuralı değişmedi.

## 0.4.673 — 27 Kasım 2026

### Kayıt analizi ilerlemeli tarar

- Canlı 3D'de görülen yapılar kayıt analizinde de kalsın diye kayıt zinciri veriyi dört dilimde büyüterek ve üretim tespit defterini paylaşarak koşar; güven eşiği değişmedi çünkü ölçüm eşiğin tespit eklemediğini gösterdi (40 kayıt: %50 285 → %100 242) ve kayıp tek geçişte tohum birleşmesinden geliyordu (88 → 70).

## 0.4.672 — 27 Kasım 2026

### Kayıt listesi tüm kayıtları listeler

- RECENT_LIMIT kırpması kaldırıldı: scan_library klasördeki her .bin kaydı yeniden eskiye verir (recent.len == count); panel ve canlı liste istemcide kesmez, başlıklar 'kayıtlar' oldu. Testler: Rust 17, test:js 5139.

## 0.4.671 — 27 Kasım 2026

### KAYIT ANALİZİ: planda tablo numaraları ve satır seçimi işareti

- 2B plan her tespitin TABLO numarasını yazar (sayı kaynağı tablo indeksi; planda ikinci numaralandırma yok).
- Tablo satırı seçilince plandaki şekil ve 3B gövde aynı renkle işaretlenir; analiz koşmaz, kamera oynamaz, hüküm/ölçüm değişmez.
- Referans seçimi ayrı ⌖ düğmesine taşındı: satır tıklaması artık yalnız işaretler.

## 0.4.670 — 27 Kasım 2026

### Son kayıtlar tıklaması testle kilitlendi

- KAYIT ANALİZİ'nde son kayıtlar satırına tıklamak seçiciyle aynı açma zincirine girer; test iki yolu da gerçek panel modülüyle koşup loadSessionRecording → loadRecordingAnalysis → analyzeRecording çağrı dizilerini birebir karşılaştırır (tek openDesktopRecording).
- Ad kaydın yanındaki analiz notundan okunur (RecordingAnalysisNote.name); notta ad yoksa ad uydurulmaz — başlık dosya adı, ad alanı boş kalır. Hüküm/eşik/ölçüm değişmedi.
- Ölçüm: recordingRecentOpen 5 test (gerçek panel + taklit köprü) · test:js 5122 geçti / 49 atlandı · build ✓ · git diff --check ✓.

## 0.4.669 — 27 Kasım 2026

### KAYIT ANALİZİ'nde son kayıtlar listesi

- KAYIT ANALİZİ'ne son kayıtlar bölümü eklendi: her satırda ad (kaydın yanındaki analiz notundan), dosya adı ve tarih; satıra tıklamak kaydı seçiciyle AYNI açma zincirinden açar.
- Yeni depo yok: adlar RecordingAnalysisNote.name'den okunur; sıra/kesme Rust'ta (RECENT_LIMIT=8). Hüküm, eşik ve CSV yolu değişmedi.
- Test: recordingRecent 5, Rust session_record 16, test:js 5117 geçti / 49 atlandı, build ✓, git diff --check ✓.

## 0.4.668 — 27 Kasım 2026

### Sarı top konumdur: yön ölçülemediyse sebebi yazılır

- CANLI 3D'de sarı top son ölçüm KONUMUDUR, baktığı yön değil: istikamet iğnesi kanıt yetmediği için çizilmediğinde sebebi artık durum satırında ve 3B mini kart notunda yazar (tek metin kaynağı liveScene.facingStatusText).
- Topun tarama işaretinin arkasına kaydırılması yapılmadı: gövde-sensör ofseti ölçülmüyor, uydurma ofset yazılmaz.
- Test: liveScene +3, kaynak kilitleri (liveFacing, liveMagSignalWiring) güncellendi; test:js 5112 geçti / 49 atlandı, build ✓, git diff --check ✓.

## 0.4.667 — 27 Kasım 2026

### Kayıtlara ad verilebilir

- KAYIT ANALİZİ'ne 'kayıt adı' alanı eklendi; ad kaydın yanındaki analiz notunda (RecordingAnalysisNote.name) durur, metraj/özet korunur, boş ad null olur (ad uydurulmaz).
- Ad durum satırında 'ad · dosya' olarak, 3B kare künyesinde ve indirilen CSV/PNG dosya adında görünür; ad ölçüm değildir, hüküm/eşik değişmedi.
- Test: recordingName 3, recordingAnalysis birleştirme, Rust session_record 15; test:js 5109 geçti / 49 atlandı, build ✓, cargo check ✓, git diff --check ✓.

## 0.4.666 — 27 Kasım 2026

### Başarısız analiz onayları silmez

- render(!ok) dalı onay kümesini boşaltıyordu; kalıcı depo eklenince bu, depoda duran imzaların sonraki yazmayla kalıcı silinmesine yol açabilirdi. Budama artık yalnız başarılı analizde koşar.
- Test: test:js 5106 geçti / 49 atlandı, build ✓, git diff --check ✓. Panel DOM testi yok: bu dal ekranda yeniden üretilmedi.

## 0.4.665 — 27 Kasım 2026

### Operatör onayı kalıcı + CSV onay sütunu

- Onay imzaları kayıt kimliği (masaüstünde tam yol, tarayıcıda dosya adı) altında tek depoda (uiMemory.recordingApprovals) saklanır; aynı kayıt yeniden açılınca onaylar geri gelir, sonuçta olmayan imza budanıp depodan da düşer.
- CSV'ye son sütun olarak 'onay' eklendi; hücre APPROVAL_LABEL ('operatör onayı') yazar. Satır→imza eşlemesi tek yerde (approvedRowIndices): tablo ✓, künye sayısı ve CSV aynı kümeyi okur; hüküm/ölçüm değişmedi.
- Test: recordingApproval +2, recordingCsv +1, uiMemory +2; uçtan uca tarayıcı kontrolü (onay → yenile → geri geldi; CSV satır #2 'operatör onayı'); test:js 5106 geçti / 49 atlandı, build ✓, git diff --check ✓.

## 0.4.664 — 27 Kasım 2026

### Künye birim adını yazar (birim: birim düzeltildi)

- 3B kare künyesi metrajsız yolda 'birim: birim' yazıyordu; künye artık birim ADINI yazar ('birim: tarama birimi'), metre yolu ('birim: m') değişmedi.
- Bulgu gerçek kayıtla yapılan görsel kontrolde çıktı: boş hücre iskeleti (1295/1296 kapsama, 1 hücre) ve derinlik cetveli (6 çentik, 0…-11,39) sahnede çiziliyor, künyeli 2× kare 1134×1338 üretiliyor.
- Test: recordingFrame +1 (künye 'birim: birim' yazmaz); test:js 5100 geçti / 49 atlandı (setupPrune afterEach Windows ENOTEMPTY flake, tek başına 22/22), build ✓, git diff --check ✓.

## 0.4.663 — 27 Kasım 2026

### Kayıt analizi: onay kimliği metrajdan bağımsız

- approvalKey imzası veri çerçevesinde kurulur ve metraj ölçeğinden önce tespitin üstüne yazılır (withApprovalId); metraj girip çıkınca onay tablodan düşmez.
- Her analizde elde bulunmayan onay imzaları budanır; 3B kare künyesindeki onay sayısı _approved.size yerine ✓ görünen aday satırlardan okunur.
- Test: gerçek withMetricGeometry ile ölçek değişiminde imza sabit, budama ve görünen sayı; test:js 5100 geçti / 49 atlandı, build ✓, git diff --check ✓.

## 0.4.662 — 27 Kasım 2026

### KAYIT ANALİZİ 3B: sekiz iyileştirme

- Reveal çizim anında + geçilen N/M · yüzey anahtarı · kamera presetleri · kapsama N/M + boş hücre iskeleti · geçiş işaretleri ve satır→geçiş anı · derinlik cetveli + 2B ölçek çubuğu · künyeli 2× 3B kare · köken etiketli aday onayı

## 0.4.661 — 27 Kasım 2026

### KAYIT ANALİZİ 3B: reveal tüm parçalara

- Kesikli kenar, gömülme kılavuzları ve ayak izi halkası da reveal çarpanıyla soluyor; paylaşılan malzeme tek kez çarpılıyor (en güçlü aday görünür).

## 0.4.660 — 27 Kasım 2026

### KAYIT ANALİZİ 3B: on madde

- Halka yatay, tünel boyu eksen-farkında, tek kesikli kenar, gömülme kılavuzu, eşzamanlı buluntu, boş hücresiz yüzey, derinlik ipucu ve 3B kare eklendi; sonda gerçek kayıtlarla ölçtü.

## 0.4.659 — 26 Kasım 2026

### KAYIT ANALİZİ kadrajı: otomatik kaldı, tümünü sığdır ve kamera koruma anahtarı eklendi

- Otomatik kadraj varsayılan kaldı (dar alan düzeltmesi korunur); tek seferlik Tümünü sığdır düğmesi ve kapatılabilir otomatik anahtarı eklendi — kapalıyken yeni analiz kameraya dokunmaz. Kadraj seçim halkası bırakmıyor (flyCameraToPose).

## 0.4.658 — 26 Kasım 2026

### Kayit analizi kadraji, alan iskeleti ve daha fazla govde kusuru

- KAYIT ANALIZI artik cizimden sonra kamerayi olculen 3B cerceveye (ayak izi + derinlik) oturtuyor; derinde kalan govdeler gorunur alana giriyor. Turu bilinen BOLGE tespitleri duz plaka yerine tel kafes iskelet (delik/dokuntu/tavan gocugu ile). Govde kusurlari: 8 cikinti, 6 girinti, tunelde 3-8 moloz + tavan gocugu.

## 0.4.657 — 26 Kasım 2026

### Govde kusurlari, tunel dokuntusu ve bosluktaki metal (kayit analizi)

- Govde yuzeyine girinti/cikinti, duvarli bosluklarda delik+lento+moloz, tunel icinde dokuntu; metal bosluk ayak izinin icindeyse govdenin cocugu olarak cizilir. drawStructures gövde userData'sini artik ezmiyor. Ayni cizici KAYIT ANALIZI'nde de kosar.

## 0.4.656 — 26 Kasım 2026

### 3B govde cozunurlugu ve oran degisiminde kadraj

- Gövde geometrileri daha yüksek çözünürlükle (STRUCTURE_DETAIL); tuval oranı değişince canlı harita kadrajı tazelenir.

## 0.4.655 — 26 Kasım 2026

### Liste secimi 2B haritadaki kareyi de vurgular

- 2B haritadaki BULUNTU kareleri artik secimi biliyor: liste/3B vurgusuyla AYNI kaynak (panel.selectedIndices). Eslestirme numarayla degil rowIndex ile yapilir, haritadaki sayi row.numberdan gelir. Secili kare dolu govde rengi + beyaz halka + buyuk numara; secim kalkinca vurgu kalkar. Secim degisince harita aninda tazelenir (applySelection/clearLiveFocus -> renderPlanMap, secim planKeyde).

## 0.4.654 — 26 Kasım 2026

### Cihaz ve buluntu hem 2B hem 3B haritada

- 2B harita artik yalniz hucre+imlec degil: BULUNTU kareleri (liste numarasi, renk 3B govdeyle ayni kuraldan) ve imlecin yaninda CIHAZ yazisi. Tespit konumu uretim donusumunun scanX/scanYsi ile haritanin kendi izdusumunden gecer; scanX yoksa isaret cizilmez. Kunye buluntu sayisini yazar, index.html okuma anahtari tasir. 3B son olcum isareti CIHAZ etiketini aldi (isaretin cocugu, tuval yoksa atlanir). Buluntu etiket politikasi degismedi.

## 0.4.653 — 26 Kasım 2026

### Metal ölçümü ters yönden de yapıldı: metaller izin uğramadığı hücrelerde

- Sonda sadeleştirildi (tek hücre bölmesi, kullanılmayan persentil alanları atıldı) ve ters yön eklendi: iz hücrelerinin kaç ayrı ziyareti olduğu sayılıp metal tespitlerinin düştüğü hücrelerin ziyaret sayısı okunuyor; şans tabanı aynı sayıda deterministik hücre çekilişi. 55 kayıt, 1733 ziyaretli hücre, 37 metal: 35 metal izin hiç uğramadığı hücrede; ziyaret edilen 2 metal hücresi de tam 1 ziyaret, >=2 ziyaret 0 (şans >=2 0,01, şans ortalama 0,11). İleri yön değişmedi: 94 geçiş, 39 dönüş, dönüşte metal 0/0/0/0. Üretim kuralı değişmedi.

## 0.4.652 — 26 Kasım 2026

### Metal tekrarı ziyaret tabanlı ölçüldü: dönüşlerde metal yok

- Geçiş artık göreli izin aynı noktaya 1 hücre yarıçapında dönüşüne bağlı (birebir hücre eşitliği ızgara fazına bağlıydı, faz kayınca ziyaret kayboluyordu). İz üretimin kendi dönüşümüyle ızgara uzayına taşınıyor; her dönüş için üretim metal tespitlerine en yakın mesafe ölçülüyor, şans tabanı aynı tabloda. 133 kaydın 55inde iz var: 94 geçiş, 39 dönüş, 37 metal; dönüşte metal <=1/2/3/5 hücre 0/0/0/0, şans 0/0/0/0, en yakın metal medyanı 22,8 hücre (~9,8 m). Geçiş başına ayrı analiz yapılmadı: üretim ızgarası hücreyi birleştiriyor, birleşik değeri iki geçişe yazmak tekrarı üretirdi. Üretim kuralı değişmedi.

## 0.4.651 — 26 Kasım 2026

### Metalde tekrar ölçüldü: şans tabanından ayrışmıyor (kural değişmedi)

- Sonda: kayıt eşit pencerelere bölündü, her pencere aynı ızgarayla ayrı analiz edildi, yalnız metal tespitleri pencereler arası merkez uzaklığıyla eşleştirildi (ölçü bandı şartı yok) ve aynı tabloda şans tabanı (koordinatlar karıştırılmış) verildi. 133 kayıt, 1062 pencere, 1355 metal: yeniden ölçülen tespit <=1 hücre 243 (şans 223), <=2 704 (661), <=3 1026 (1026), <=5 1254 (1276) - her kesitte gerçek sayı şans tabanıyla aynı, yani yakınlık yoğunluktan. Üretim hükmü değişmedi; metal tekrar kuralı alınmadı.

## 0.4.650 — 26 Kasım 2026

### En güçlü aday işareti (adaylar arasından kademe skoru en yüksek)

- Tekrar kuralı değişmedi: 0 çiz / 3 aday, çünkü üç metalin ölçüsü farklı (tekrar bandı 0). Adaylar arasından en güçlü olan artık işaretli: ölçüt tespitin kendi kademe skoru (sensitivity.detectionScore 0..1), eşitlikte güven, yeni eşik yok; skor yoksa seçim yapılmaz. 3B ayrı grup amber emissive, 2B amber kalın kontur, tabloda yıldız + amber satır, durum cümlesinde adıyla. Gerçek kayıtta (cihaz-ble-20261126-093456-917) skorlar 0,57 / 0,80 / 0,65 -> #2 metal işaretlendi.

## 0.4.649 — 26 Kasım 2026

### Saat: ölçülen x/y yok -> satır sırası (göreli iz korunur)

- Etiket ve kural düzeltildi: kayıtta iz VAR (göreli yürüyüş izi — panel manyetik konum (2B) diyor, adım çarpanı varsayımı), olmayan ÖLÇÜLEN x/y. Saat artık yalnız ölçülen x/y yokken satır sırasından akıyor; title satır sırasından ölçeklendi (ölçülen x/y yok). Arşiv 32 kayıt: 20 göreli yürüyüş izi, 12 tarama sırası, ölçülen x/y 0. Ölçüm: havuz medyan 1,88 -> 2,15 s ama en kötü p95 31,05 -> 25,13 ve maks 36,19 -> 26,10; göreli izli 20 kayıtta 2,45 -> 2,97 (medyan) ve 31,05 -> 25,13 / 36,19 -> 26,10 (kuyruk); tarama sırası 12 kayıtta iki eksen birebir aynı (0,22 s), ızgara satırda tekdüze.

## 0.4.648 — 26 Kasım 2026

### Saat ekseni etiketi: ölçülen x/y yok (iz göreli)

- Saat notu/title yanlış konuşuyordu: iz VAR (manyetik/göreli yol — panel onu manyetik konum (2B) diye gösterir), olmayan ÖLÇÜLEN x/y konumdur. Etiket satır sırasından ölçeklendi (ölçülen x/y yok · iz göreli) oldu; eksen kuralı ve ölçüm değişmedi (en kötü p95 31,05 -> 25,13 s, en kötü maks 36,19 -> 26,10 s, medyan 1,88 s). Sonda ve rapor aynı sözlüğe çekildi: points = ölçülen x/y, radarPoints = göreli iz.

## 0.4.647 — 26 Kasım 2026

### Saat satır sırasından akıyor (konum izi yokken)

- 3B saatin ilerlemesi konum izi yokken mesafe oranı yerine satır sırasına bağlandı; konum izi varsa mesafe oranı değişmedi. Arşivdeki 30 alım dosyalı kaydın 30unda da konum noktası 0 olduğu (iz = manyetik yol) için kural hepsine uygulanıyor. Aynı sondayla önce/sonra: en kötü p95 31,05 -> 25,13 s, en kötü maks 36,19 -> 26,10 s, medyan 1,88 s sabit; 12 kayıt iyileşti, 6 kötüleşti, 12 değişmedi (değişmeyenlerde radar yolu sabit adımlı). Saat notu ekseni saat: satır sırası diye etiketler. Rapor reports/kayit-analizi/saat-alim-sapmasi.md.

## 0.4.646 — 26 Kasım 2026

### Saat bitişi son alımdan türetildi; alım zamanı sapması ölçüldü

- 3B saatin bitişi artık son arrived_ms, yoksa künye stoppedAt, o da yoksa dosya mtime'dan gelir ve kaynak saat notunda 'bitiş: son alım' / 'bitiş: dosya zamanı' diye etiketlenir; künye bitişi verinin sonu sayılmaz (ölçüldü: 30 kaydın 5'inde son alımdan 1 852-11 521 s sonra yazılmış). Yeni sonda scripts/clockArrivalProbe.mjs arrivals.csv'yi okuyup mesafe oranı ile gerçek alım zamanını karşılaştırır: 30/30 kayıtta ölçüldü, medyan sapma 1,88 s, en kötü p95 31,05 s; nokta sayısı alım satırına eşit 12 kayıtta medyan 0,14-0,22 s. Rapor reports/kayit-analizi/saat-alim-sapmasi.md.

## 0.4.645 — 26 Kasım 2026

### 3B saati çekim zamanına bağlandı; kayıt seçici yalnız .bin

- 3B sol üstteki saat artık bilgisayarın şu anki saatini değil ÇEKİM zamanını gösteriyor: kaydın başlangıç/bitiş zamanı künyeden (startedAt/stoppedAt) okunur, oynatma konumuna orantılı ölçeklenir ve cihaz izi ilerledikçe saat akar; süre bilinmiyorsa saat ilerlemez. Kayıt künyesi bu iki zamanı RecordingBytes ile döndürür; dosya adı damgası UTC olduğu için ayrıştırma düzeltildi. Kayıt seç dialogu ve tarayıcı dosya girişi yalnız .bin gösterir.

## 0.4.644 — 26 Kasım 2026

### 3B sol üstte kayıt saati

- 3B sahnenin sol üst köşesine saat eklendi: üst satır bilgisayarın canlı yerel saati, alt satır yüklü kaydın başlangıç zamanı (dosya adındaki YYYYMMDD-HHMMSS damgası, ör. 'kayıt 14:25:25 · 06.11.2026'). Kayıt seçilince panel saati günceller, temizlikte 'kayıt saati'ye döner. Oynatma konumu gerçek saate eşlenmedi: kayıt satırları zaman damgası taşımıyor, bu sınır modelde ve saat başlığında yazıyor.

## 0.4.643 — 26 Kasım 2026

### Kayıt analizi: hız, süzgeç, 3B odak ve CSV

- Kayıt analizi taşımasına gösterim hızı seçimi (0,5× / 1× / 2×) eklendi; süre ve saat bu çarpanla yeniden türetilir, ölçüm değişmez. Hüküm süzgeci çipleri (tümü/çiz/aday/ele) tabloyu ve gerekçe listesini süzer, analiz yeniden koşmaz; 3B çizim değişmez. Tablodaki satır numarasının yanındaki ◎ düğmesi kamerayı tespitin ölçülen konumuna uçurur (yeni sütun açmadan). Görünen tablo CSV olarak indirilebilir (noktalı virgül ayırıcı, BOM, gerekçe sütunu). Gerçek zaman ekseni ve tespitin iz üzerinde oluştuğu an eklenmedi: kayıt satırları zaman damgası taşımıyor ve tespitler yürüyüş noktasına bağlı değil.

## 0.4.642 — 26 Kasım 2026

### Kayıt analizi: taşıma kontrolleri ve oluşum nedenleri

- Kayıt analizine cihaz izi taşıması eklendi: oynat/duraklat, durdur (başa sar), 1 gösterim saniyesi geri/ileri sar, zaman akışı kaydırıcısı ve saat. Süre gösterimdir: kayıt zaman damgası taşımadığı için iz uzunluğu / 2,4 m/s gösterim hızıyla türetilir ve sayaçta 'gösterim' yazar. Animasyon tek geçişte biter (3 tur kaldırıldı), 30 fps kare kapısı korunur. Her tespit için oluşum gerekçesi eklendi (tekrar bandı sayısı + kademe → hüküm); tablo 8 sütunda kaldı, gerekçeler açılır listede ve hüküm hücresinin başlığında.

## 0.4.641 — 26 Kasım 2026

### Kayıt analizi: cihaz animasyonu sınırlı

- Cihaz animasyonu sahneyi en fazla 30 fps yeniden çiziyor ve 3 turdan sonra duruyor; kayıt sekmesi açıkken GPU sürekli çalışmıyor.

## 0.4.640 — 26 Kasım 2026

### Kayıt analizi: ölçü tek sütunda

- Kayıt analizi tablosunda en/boy/yükseklik tek "en × boy × y" sütununda birleşti (10 → 8 sütun); yüksekliğin gösterim sınırı hücre başlığında ve notta korunuyor.

## 0.4.639 — 26 Kasım 2026

### Kayıt analizi: ölçü tek sütunda

- Kayıt analizi tablosunda en/boy/yükseklik tek "en × boy × y" sütununda birleşti (10 → 8 sütun); yüksekliğin gösterim sınırı hücre başlığında ve notta korunuyor.

## 0.4.638 — 26 Kasım 2026

### Kayıt analizinde 3B yüzey ve cihaz animasyonu

- Kayıt analizi ortak 3B sahnede ölçülen manyetik yüzeyi, yapı gövdelerini ve kaydın yürüyüş izindeki cihaz animasyonunu çiziyor; tabloda en, boy ve yükseklik ayrı sütunlarda.

## 0.4.637 — 26 Kasım 2026

### Kayıt notu okunur, birim etiketi açık

- Not 8 px'ten 11 px'e çıkarıldı; 'frame' yerine 'tarama birimi (metre değil)' / 'metre (m)' yazılıyor; çekim noktası hücresi tekrar eden çerçeve kuyruğu olmadan mesafe ve yön olarak sarılıyor.

## 0.4.636 — 26 Kasım 2026

### Kayıt analizi: metraj hatırlanır ve kayda yazılır

- Kayıt sekmesine girilen en/boy arayüz belleğinde tutulur; masaüstünde seçilen kaydın yanına analiz notu (metraj + hüküm özeti) yazılır, aynı kayıt sonraki oturumda aynı ölçekle açılır.

## 0.4.635 — 26 Kasım 2026

### Kayıt analizi: seçilebilir referans noktası

- Uzaklıklar varsayılan olarak kaydın ilk ölçümüne göre kalır; operatör 2B plandan tıklayarak ya da tablo satırını seçerek referansı değiştirebilir, 'İlk ölçüm' düğmesi varsayılana döndürür.

## 0.4.634 — 26 Kasım 2026

### Kayıt analizi: metrajda ölçü, derinlik ve çizim metre

- Operatör metrajı girilince tespit ölçüsü, derinliği ve 2B/3B geometrisi aynı eksen ölçeğinden metreye çevrilir; metraj yokken davranış değişmez.

## 0.4.633 — 26 Kasım 2026

### Kayıt analizi: ele ve boş kayıt ölçümü

- 10 gerçek kayıtta kademe×tekrar dağılımı ve 3 boş kaydın süre/satır/sinyal aralığı ölçüldü; üretim kuralı ve eşikler değişmedi.

## 0.4.632 — 26 Kasım 2026

### Kayıt analizi: operatör metrajı (en/boy) girilebiliyor — uzaklıklar metre yazılıyor

- Panele 'metraj en (m)' ve 'boy (m)' alanları eklendi; ikisi de doluyken çekim noktası uzaklıkları metre, boşken mevcut 'birim' davranışı aynen kalıyor. Ölçek = kaydın veri sınırı / metraj (eksen başına), targetRange'in kalibrasyon ölçeğinden geçiyor — çerçeveyi metraja eşitlemek veriyi büyütüp sahte metre üretirdi. Metraj değişince aynı dosya aynı yoldan yeniden analiz edilir. Ölçüldü (gerçek kayıt, tarayıcı): 11×6,3 m → 3,1 / 10,6 / 10,7 m; alanlar boşaltılınca 14,3 / 28,3 / 33 birim (önceki davranış).

## 0.4.631 — 25 Kasım 2026

### Kayıt analizi: çekim noktası alan dışıysa satırda ve notta işaretlenir; notta çerçeve ölçüsü

- captureOriginOf artık 'inside' döndürür (çerçeve sınırlarına göre); dışındaysa satırda 'alan dışı' etiketi, notta 'çekim noktası taranan alanın DIŞINDA — uzaklık bu noktadan ölçülür' cümlesi yazılır. Ayrıca notta çekim noktasının koordinatı ve çerçeve boyu basılıyor: 28,3 birim çıkan kayıtta nokta (-14,75 · -14,75) köşesinde, tespit karşı tarafta — büyük değerin sebebi bu, alan dışı değil. Ölçüm (10 kayıt): alan dışı vaka 0, çünkü tespitler ızgara hücrelerinden geliyor; bayrak sentetik testle kilitli.

## 0.4.630 — 25 Kasım 2026

### Kayıt analizi: her satırda çekim noktasına uzaklık ve yön

- Hüküm tablosuna 'çekim noktası' sütunu eklendi: kaydın İLK ölçümü referans, uzaklık/kerteriz mevcut hybrid/targetRange kuralından (ikinci hesap yok). Çekim noktası buildDataGrid'in stats.origin yerleştirmesiyle tespit uzayına çevriliyor (ızgara indeksi ile çerçeve koordinatı karışmıyor). Birim yalnız operatör metrajı varsa metre, aksi hâlde 'birim' — metre iddiası yok. Ölçüm (10 kayıt): 9 çiz satırının 3'ünde menzil yazıldı (2,52 birim · 75,6°; 28,3 birim · 1,4°; 4,28 birim · 0,3°).

## 0.4.629 — 25 Kasım 2026

### Kayıt analizi: zaman penceresi ölçümü — kare kare tekrar bu kayıtlarda 0 çıktı

- Zaman penceresi değerlendirmesi ölçüldü (8/4/2/16 pencere × 0 ve 0.5 örtüşme): 10 gerçek kayıtta zaman tekrarı 0 çiz üretti; ölçü bandı şartı kaldırılıp merkez ≤2 hücreye indirildiğinde de 0. Sebep eşleştirme kuralı değil VERİ: bu çekimlerde her alan bir kez taranıyor, pencere başına tespit 1-3 ve hiçbir tespit iki ayrı pencerede yeniden ölçülmüyor. Zaman kuralı üretime alınmadı; mevcut kural (tekrar bandı + onay) aynen duruyor. Rapor: reports/kayit-analizi/zaman-penceresi.md.

## 0.4.628 — 25 Kasım 2026

### Kayıt analizi: eşik süpürmesi (hassasiyet × ölçü toleransı) — üretim eşiği değişmedi

- Sonda 10 gerçek kayıtta hassasiyet (%20/35/50/65/80) × ölçü toleransı (0.10/0.25/0.40/0.55) ızgarasını ölçüyor; recordingVerdict'e yalnız ÖLÇÜM için sizeTolerance parametresi eklendi, üretim varsayılanı MERGE.SIZE_TOLERANCE=0.25 ve hassasiyet %50 aynı kaldı (test kilitler). Bulgu: kapsamı belirleyen hassasiyet değil tolerans — üretim 0.25'te 9 çiz/3 kayıt, 0.40'ta 12 çiz/4 kayıt, 0.55'te 12-15 çiz/5 kayıt. Rapor: reports/kayit-analizi/esik-supurme.md.

## 0.4.627 — 25 Kasım 2026

### Kayıt analizi: aday yapılar soluk/kesikli çiziliyor, ele çizilmiyor

- Görsel dil tek kaynaktan (ui/recording/recordingStyle.js): çiz dolu, aday soluk + kesikli kenar (3B LineDashedMaterial, 2B setLineDash), ele hiçbir yüzeye girmez. 3B ve 2B aynı tabloyu okur. Gerçek 10 kayıtta ölçüldü: 18 tespit → 9 dolu + 9 soluk/kesikli = 18 yapı çizildi (3B 50 nesne, 2B 18 kutu), ele 0 — bu kayıtlarda hassasiyet kapısı bütün tespitleri onaylı işaretliyor. Rapor: reports/kayit-analizi/hukum-dagilimi.md.

## 0.4.626 — 25 Kasım 2026

### Kayıt analizi: çiz hükmündeki yapılar 3B sahneye ve 2B plana çiziliyor

- Kayıt Analizi sekmesi artık yalnız tablo üretmiyor: tekrar+onay hükmündeki yapılar üretim çizicisiyle (unifiedAnalysis.drawStructures) 3B sahneye ve ölçülen ayak iziyle 2B plana çizilir; aday/ele hiçbir yüzeye girmez, sayıları yazılır. Yeni girdi ve temizlik sahneyi de kaldırır. Gerçek 10 kayıtta ölçüldü: 9 yapı çizildi (3 kayıt), 7 kayıtta çizilecek yapı yok — rapor reports/kayit-analizi/hukum-dagilimi.md.

## 0.4.625 — 25 Kasım 2026

### Kayıt analizi sekmesi: tek çekim tek analiz — tekrar + onay → çiz / aday / ele

- Kayıt Analizi sekmesi eklendi: seçilen kayıt üretim zinciriyle BİR kez analiz edilir; tespitler structureMerge.recurringSizeBands (tekrar) ve tespitin kendi tier'ı (onay) ile çiz/aday/ele hükümlerine bölünür. Yeni eşik yazılmadı. Konum kapısı kaydı reddederse birim tarama sırasıdır, metre iddia edilmez.

## 0.4.624 — 24 Kasım 2026

### Canlı 2B harita ve adım numarası: +Y yukarı, adım 1 sol altta

- Tüm çekimlerde ızgara ve adım numaraları tarama yönüyle eşleşir: adım 1 düşük Y (sol alt) köşesinde, +Y yukarı çizilir. Test, build ve diff kontrolleri geçti.

## 0.4.623 — 24 Kasım 2026

### Canlı 2B harita ve adım numarası: +Y yukarı, adım 1 sol altta

- Tüm çekimlerde ızgara ve adım numaraları tarama yönüyle eşleşir: adım 1 düşük Y (sol alt) köşesinde, +Y yukarı çizilir. Test, build ve diff kontrolleri geçti.

## 0.4.622 — 23 Kasım 2026

### Survey tarama kodunu sadeleştir

- Kullanılmayan yönlendirme ve yön kodu kaldırıldı; iki köşe yolu yalnızca en ve açı döndürüyor.

## 0.4.621 — 23 Kasım 2026

### Survey tarama kodunu sadeleştir

- Kullanılmayan yönlendirme ve yön yardımcıları kaldırıldı; iki köşe yolu yalnız kenar ve açı üretir.

## 0.4.620 — 23 Kasım 2026

### 4 köşe taramada kısmi (2 köşe) en/açı ölçümü

- Dört köşe taramasında üçüncü köşe yokken kenar uzunluğu ve açı ölçülür; boy ve sapma için 3. köşe gerektiği metinde belirtilir.

## 0.4.619 — 23 Kasım 2026

### 4 köşe taramada dönüşlü en/boy ve kapanma metrikleri

- En ve boy artık eksen hizalı kutu yerine kenar uzunluklarından hesaplanıyor. Dönüş açısı ve 2. köşe dik sapması sayı olarak gösteriliyor. Kapanma (hesaplanan 4. köşe ile ölçülen 4. köşe arası mesafe) eşik olmadan, ölçülmediyse 'ölçülmedi' olarak gösteriliyor.

## 0.4.618 — 23 Kasım 2026

### 4 köşe taramada dönüşlü en/boy ve kapanma metrikleri

- En ve boy artık eksen hizalı kutu yerine kenar uzunluklarından hesaplanıyor. Dönüş açısı ve 2. köşe dik sapması sayı olarak gösteriliyor. Kapanma (hesaplanan 4. köşe ile ölçülen 4. köşe arası mesafe) eşik olmadan, ölçülmediyse 'ölçülmedi' olarak gösteriliyor.

## 0.4.617 — 23 Kasım 2026

### 4 köşe taramada dönüşlü en/boy ve kapanma metrikleri

- En ve boy artık eksen hizalı kutu yerine kenar uzunluklarından hesaplanıyor. Dönüş açısı ve 2. köşe dik sapması sayı olarak gösteriliyor. Kapanma (hesaplanan 4. köşe ile ölçülen 4. köşe arası mesafe) eşik olmadan, ölçülmediyse 'ölçülmedi' olarak gösteriliyor.

## 0.4.616 — 23 Kasım 2026

### Sahne ipucu kaldırıldı: boş #placeholder kutusu ve tüm aç/kapa kodu silindi

- index.html: görünür hiçbir iş yapmayan #placeholder div'i ve HUD yorumu kaldırıldı
- ui/styles.css: .placeholder kuralı silindi; ui/viewer/mesh.js, ui/ui/stageHud.js, ui/ui/voxelRadarController.js (hiddenByVoxel), ui/viewer/legacyDikOverlay.js ve ui/live/liveSurface.js (syncStagePlaceholder) içindeki gösterme/gizleme yolu tamamen kaldırıldı
- ui/i18n/locales.js: stage.placeholder (tr/en) silindi; panel/radar/HUD testlerindeki mock listelerden de temizlendi, stagePlaceholder.test.js kaldırıldı
- Davranış değişikliği yok: sahne 581x413 sabit, ipucu metni artık hiç basılmıyor; doğrulama: npm run test:js 394 dosya / 4901 test (45 atlandı), npm run build ve git diff --check temiz
- VOTEX 0.4.616 Windows setup üretildi.

## 0.4.615 — 22 Kasım 2026

### Yürüyüş gürültü filtresi (deneysel)

- Yürüyüş analiz aracına isteğe bağlı gürültü filtresi eklendi; varsayılan çıktı değişmedi. Uygulama davranışı değişmedi.

## 0.4.614 — 22 Kasım 2026

### Yürüyüş gürültü filtresi (deneysel)

- Yürüyüş probe'una isteğe bağlı gürültü filtresi eklendi (VOTEX_DEADBAND_M, VOTEX_MEDIAN_WIN); varsayılan çıktı değişmedi.
- Uygulama davranışı değişmedi; filtre yalnız analiz aracında, ortam değişkeniyle açılır.

## 0.4.613 — 22 Kasım 2026

### Yürüyüş gürültü filtresi (deneysel)

- Yürüyüş probe'una isteğe bağlı gürültü filtresi eklendi (VOTEX_DEADBAND_M, VOTEX_MEDIAN_WIN); varsayılan çıktı değişmedi.
- Uygulama davranışı değişmedi; filtre yalnız analiz aracında, ortam değişkeniyle açılır.

## 0.4.612 — 22 Kasım 2026

### Canlı 3D kart düzeni

- CANLI 3D başlık ve derinlik yazılarının üst üste binmesi giderildi; mini overlay sadeleştirildi.

## 0.4.611 — 22 Kasım 2026

### Canlı 3D kart düzeni

- CANLI 3D kartında başlık ile derinlik etiketinin üst üste binmesi giderildi.
- Mini overlay görüntüleme mantığı tek modüle (miniOverlay) alınarak sadeleştirildi.

## 0.4.610 — 22 Kasım 2026

### Anket kutusu üst çubukta ve 3D'de 1–4 köşe etiketi

- 4 köşe ölçümü üst çubukta tek satırda (her köşe, sonra en/boy; derinlik ölçülmedi) gösterilir; canlı 3D sahnede 1–4 numaralı köşe etiketleri çizilir.

## 0.4.609 — 22 Kasım 2026

### Anket kutusu üst çubukta ve 3D'de 1–4 köşe etiketi

- 4 köşe ölçümü üst çubukta tek satırda gösterilir (her köşe, en, boy; derinlik ölçülmediğini belirtir). Canlı 3D sahnesinde 1–4 numaralı köşe etiketleri eklendi.

## 0.4.608 — 22 Kasım 2026

### Canlı 3D anket kutusu ve CHANGELOG temizliği

- Anket kutusu 4 köşeden hesaplanır; tekrarlanan CHANGELOG girişleri temizlendi.

## 0.4.607 — 22 Kasım 2026

### Canlı 3D anket kutusu

- Dört köşe işaretlenince kutu oluşur; 3B ekranda kutu çizilir ve yalnız kutu içindeki noktalar gösterilir.

## 0.4.606 — 21 Kasım 2026

### Canlı analiz ritmi ve kanal seçimi

- Canlı 3D'de kanal seçimi, tek kanallı |B| rolü ve analiz ritmi seçici eklendi.
- Sürüm yalnız kanal hattıyla (setup üretilmeden) yayınlanır; uygulama SİSTEM > Güncelleme ekranından uygular.

## 0.4.605 — 21 Kasım 2026

### Canlı analiz ritmi ve kanal seçimi

- Canlı 3D: analiz aralığı seçici (1 s / 2,5 s / 5 s) eklendi; adım ızgarası sinyali |B| olarak kanal eşlemesi düzeltildi.
- Canlı kart ve yüzey yerleşimi, kayıt oynatma kontrolü ve sürüm senkronu güncellendi.

## 0.4.602 — 21 Kasım 2026

### Canlı analiz ritmi ve kanal seçimi

- Canlı 3D analizi için 1 s / 2,5 s / 5 s seçici eklendi; varsayılan 2,5 s (ölçümle seçildi).
- Adım ızgarası sinyali |B| oldu; sıra ızgarasının sütunu ilk turdan sabitlenir, hücre boyu metre cinsinden sabit tutulur.
- Tek eksenli eski alan eşlemesi yerine tek kanallı |B| rolü (b_mag) eklendi; canlı panelde kanal seçimi yapılabilir.
- Ölçüm araçları eklendi (kayma, eşleştirme, ritim); eşik ve eşleştirme kuralları ölçülmeden değiştirilmedi.
- VOTEX 0.4.602 Windows setup üretildi.

## 0.4.601 — 20 Kasım 2026

### Şerit ölçüsüyle iz ölçekleme

- Oynatma bölümüne "Hat (m)" kutusu eklendi: düz hattın şeritle ölçülen boyu girilince boşluk haritası bu boya ölçeklenir; adım boyu tahmininden gelen konum hatası (~%26) uçlarda giderilir.
- Akıl dışı ölçek (×0,25 altı / ×4 üstü) ya da düz olmayan izde ölçek uygulanmaz; sebep bilgi notunda yazar.
- VOTEX 0.4.601 Windows setup üretildi.

## 0.4.600 — 19 Kasım 2026

### Canlı 3D kanal ve analiz iyileştirmeleri

- Canlı 3D analiz ritmi 1 s / 2,5 s / 5 s arasından seçilebilir; varsayılan 2,5 s.
- Tek kanallı manyetik sinyal (|B|) kanal seçiminde eşlenebilir; adım ızgarası |B| değerini kullanır.
- Analiz ızgarası hücre boyunu metre cinsinden sabitler; sıra ızgarası sütun sayısı ilk turdan sabit kalır, tespitler her turda yer değiştirmez.

## 0.4.599 — 19 Kasım 2026

### Güncelleme uygulanınca eski Votex kapanmıyordu

- Güncelleme sonrası uygulama pencere kapanmadığı için kendini kapatmıyor, yardımcı app_running hatasıyla vazgeçiyordu. Artık yeniden başlatma gerektiğinde uygulama Rust tarafından kapatılıyor.

## 0.4.598 — 19 Kasım 2026

### CANLI 3D kanal seçimi sadeleşti

- Otomatik kanal takibi kaldırıldı; kanal seçimi tek seferlik kaydedilir. Seçici 8 rolle sadeleşti (Konum X/Y, Manyetik Bx/By/Bz, Manyetik |B|, Eğim X/Y). Ham veri dökümünde ve Kanal #10 görünümünde değerler 4 haneye tamamlandı (yalnız ekran; kayıt dosyası ham kalır).

## 0.4.597 — 19 Kasım 2026

### CANLI 3D kanal seçimi sadeleşti

- Otomatik kanal takibi kaldırıldı; kanal seçimi tek seferlik kaydedilir. Seçici 8 rolle sadeleşti (Konum X/Y, Manyetik Bx/By/Bz, Manyetik |B|, Eğim X/Y). Ham veri dökümünde ve Kanal #10 görünümünde değerler 4 haneye tamamlandı (yalnız ekran; kayıt dosyası ham kalır).

## 0.4.596 — 19 Kasım 2026

### Kanal 10 mıknatıs testi

- CANLI 3D kayıt kartına Kanal 10 mıknatıs testi eklendi: 10 sn taban, 5 sn mıknatıs penceresi, yalnızca ham sayı özeti
- Yalnızca Kanal #10 (index 9) ham değişimini ölçer; birim uydurmaz

## 0.4.595 — 19 Kasım 2026

### Kanal 10 mıknatıs testi

- CANLI 3D kayıt kartına Kanal 10 mıknatıs testi eklendi: 10 sn taban, 5 sn mıknatıs penceresi, yalnızca ham sayı özeti
- Yalnızca Kanal #10 (index 9) ham değişimini ölçer; birim uydurmaz

## 0.4.594 — 17 Kasım 2026

### Kimlik testi 5 adım

- Kimlik testi 5 adıma indi: duruş, 1 m, 2 m, 3 m, arka plan; döndürme ve X/Y/Z mıknatıs adımları kaldırıldı
- Eski 8 adımlı çevrimdışı betik testleri (axisCalibration, columnClaim, deviceIdentityTest) kapsam dışı bırakıldı; betikler yerinde duruyor
- VOTEX 0.4.594 Windows setup üretildi.

## 0.4.593 — 17 Kasım 2026

### Güncelleme Program Files kurulumunda çalışıyor

- Güncelleyici .bat yerine PowerShell yardımcısı kullanıyor; Program Files'a yazarken UAC ile yükseliyor, kopyalama sonucunu yazıyor ve uygulamayı yeniden başlatıyor. UAC reddedilirse uygulama kapanmıyor.

## 0.4.592 — 17 Kasım 2026

### Manyetik kanal #10

- Mıknatıs testiyle doğrulandı: manyetik sensör #10'da yükseliyor. Hazır BLE profili |B| büyüklüğünü #10'dan okur, #4-#6 eksen/vektör olarak korunur. Eski profildeki #10/#12 ve #8/#9 karışıklığı bağlantıda ölçülen sözlüğe göre onarılır.

## 0.4.591 — 17 Kasım 2026

### Birleşik boşluklar ve koni görünürlüğü

- Komşu boşluklar ölçü bandı şartı olmadan tek gövdede birleşir; zayıf sinyal elenmez, üye sayısı arttıkça gövde belirginleşir.
- Prob konisi ve kabuğu saydamlaştırıldı; derinlikle büyüyen koni görüntüyü kapatmıyor.
- Ölçüm: hedefli birleştirme/sahne testleri geçti; tam test, build, cargo ve kurulum duman testi yayın hattında koşar.
- VOTEX 0.4.591 Windows setup üretildi.

## 0.4.590 — 17 Kasım 2026

### Tablet bağlantısı SİSTEM ekranında

- SİSTEM menüsünde Tablet bağlantısı katı artık görünür; PIN/QR ve eşleşmiş tablet listesi açılışta dolar. Cihazlar tek tek iptal edilebilir, PIN elle yenilenebilir.

## 0.4.589 — 17 Kasım 2026

### Tablet PIN ve eşleşmiş cihaz yönetimi

- Tablet bağlantısı ekranı PIN/QR ve eşleşmiş cihaz listesini açılışta gösterir; cihazlar tek tek iptal edilebilir, PIN elle yenilenebilir. Mevcut eşleşmiş cihazlar çalışmaya devam eder; iptal edilen cihaz yeniden PIN ister.

## 0.4.588 — 17 Kasım 2026

### Saha radarı dilim süzgeci

- Saha 3D radarında dilim seçilince tespit noktaları, ayak izleri ve derinlik çubukları seçilen derinlik aralığına süzülür; aralık dışındaki hatlar kalmaz ve çubuklar dilim sınırında kesilir. 600 px yüksek tablette büyük derinlik skalası aşağı kaydırmadan erişilebilir.
- VOTEX 0.4.588 Windows setup üretildi.

## 0.4.587 — 16 Kasım 2026

### Tablet görünümü: yalnız CANLI 3D ve 3D RADAR

- Windows 10 tablette tarayıcıdan yalnız CANLI 3D ve 3D RADAR ekranları sunuluyor; ?tablet=1 zorlaması ve ?tablet=0 çıkışı eklendi.
- Masaüstü katlanma sınıfının tablette sahneyi 26 px'e sıkıştırması düzeltildi; paneller tek kolonda ve sahne tam genişlikte.
- Tablet rayındaki diğer modüller kaldırıldı; radar aynı canlı ölçüm hattını kullanıyor.
- Ölçüm: 25 hedefli test, üretim derlemesi, tarayıcıda 1024x768 ve 567x718 yerleşim kontrolü.
- VOTEX 0.4.587 Windows setup üretildi.

## 0.4.586 — 16 Kasım 2026

### Canlı 3B radar temas kalıcılığı

- Canlı 3B radarda tespitler derinlik hücresi gelmese de son ölçülen derinlik ve konumla görünür kalıyor; 6 turluk tutma penceresinde yumuşakça soluyor ve yeniden algılamada aynı iz olarak tazeleniyor.
- Konum bulma modülü çıpa + menzil/RSSI trilaterasyonu için gürültülü ölçüm ve kararlı çıpa kimliği testleriyle doğrulandı.
- Ölçüm: tam JS paketi 4806 test geçti; üretim derlemesi ve cargo check temiz.
- VOTEX 0.4.586 Windows setup üretildi.

## 0.4.585 — 16 Kasım 2026

### 12 kanal eşlemesi

- 12 kanal monitörü ile alan eşleme ekranı aynı kanal sözlüğünden besleniyor; B üçlüsü #4–#6 manyetik anomalisine, ölçüm #12'ye bağlanıyor.
- Eski yanlış eşleme (Bx #7, X #12) öneriyle düzeltiliyor; monitörde Yön X olan kanal Bx seçilirse durum satırı çelişkiyi yazıyor.
- Ölçüm: npm run test:js 4779 geçti / 40 atlandı; build ve diff kontrolü temiz.
- VOTEX 0.4.585 Windows setup üretildi.

## 0.4.584 — 16 Kasım 2026

### Konum modülü ve 3B radar kalıcılığı

- CANLI 3D'de tespit başına saha tarama konumu (x/y), ölçülmüş z, belirsizlik ve güven listesi eklendi; boş turda iz koruma ve 3B radar derinlik ayrımı korundu.
- VOTEX 0.4.584 Windows setup üretildi.

## 0.4.583 — 16 Kasım 2026

### Canlı konum raporu ve radar izi ömrü

- Canlı artımlı konum yolu createLocalizer üzerinden tek rapor üretiyor; 2B iz, belirsizlik, güven, kaynak etiketi ve unknown gerekçesi panel/3B sahne ile paylaşılıyor.
- Radar derinlik defteri gerçek kayıtta erken emekliliği önlemek için 48 kare tutuyor; 12 karede 1.684 eko emekli olurken 48 karede 0 oldu, min 57 eko/57 görünür ve derinlik yayılımı 1,2847 m korundu.
- Ölçüm: npm run test:js 4728 geçti / 38 atlandı; build, cargo check ve diff kontrolü temiz.
- VOTEX 0.4.583 Windows setup üretildi.

## 0.4.582 — 16 Kasım 2026

### 3B radar konum izi

- 3B RADAR sahnesinde konum izi sabit radar merkezine göre X/Z yüzeyinde çizilir; konumun derinliği uydurulmaz.
- Canlı ve kayıt oynatma aynı konum modülünden beslenir; iz yalnız konum grubunu tazeler, derinlik/tespit defteri ve kamera korunur.
- Çıpa çözümü tek imleç, manyetik iz çizgi olarak görünür; sekme kapanıp açılınca iz geri gelir.
- Ölçüm: npm run test:js 4704 geçti / 32 atlandı; build, cargo check ve diff kontrolü temiz.
- VOTEX 0.4.582 Windows setup üretildi.

## 0.4.581 — 15 Kasım 2026

### 3B radarda kalıcı tespit ve derinlik

- 3B radar noktaları yaşla solar; tespitler kare arasında kaybolmadan defterden güncellenir.
- Derinlik nokta boyu/opaklık ve renk bandıyla ölçeklenir; kayıp izler durum satırında ayrı sayılır.
- Konum bulma modülü ve gerçek kayıt doğrulaması korunuyor.
- VOTEX 0.4.581 Windows setup üretildi.

## 0.4.580 — 15 Kasım 2026

### Tek kayıt paneli ve eksiksiz yapı listesi

- CANLI 3D ve 3D RADAR aynı kayıt/oynatma panelini ve aynı bulunan yapı listesini kullanıyor; oynatma başında kaydın tamamı analiz edilip bütün yapılar listeye ve radar katmanına geliyor.
- Kullanılmayan kare kaydı arayüzü, modülü, Tauri köprüsü ve Rust komutları kaldırıldı.
- VOTEX 0.4.580 Windows setup üretildi.

## 0.4.579 — 15 Kasım 2026

### Tek kayıt paneli ve radar yapı listesi

- CANLI 3D kayıt/oynatma kartları 3D Radar sekmesinde de görünüyor; radarın ayrı kayıt yükleyicisi ve kare kaydı arayüzü kaldırıldı. Oynatma başlarken kaydın tamamı analiz edilip bütün bulunan yapılar 3B'de ve sağ menüdeki listede gösteriliyor.
- VOTEX 0.4.579 Windows setup üretildi.

## 0.4.577 — 15 Kasım 2026

### Radar tespit sınıfları ve sınıf güveni

- Radar haritasında tespitler ODA/TÜNEL/METAL/BOŞLUK olarak ayrı sınıf renkleriyle çiziliyor; simetrik tespitler YAPI, eşik altı YAPI ADAYI, ölçülemeyen simetri SINIF BELİRSİZ olarak sınıf güveniyle gösteriliyor.
- VOTEX 0.4.577 Windows setup üretildi.

## 0.4.576 — 14 Kasım 2026

### votex

- votex
- VOTEX 0.4.576 Windows setup üretildi.

## 0.4.575 — 14 Kasım 2026

### jjhhj

- hgff
- VOTEX 0.4.575 Windows setup üretildi.

## 0.4.574 — 14 Kasım 2026

### kfl

- gfg
- VOTEX 0.4.574 Windows setup üretildi.

## 0.4.573 — 14 Kasım 2026

### Tablet 3B tam ekran + CANLI 3D otomatik tazeleme

- Tablette 3B sahne istenince tam ekran kaplanır; düğme yalnız saha kipinde görünür, masaüstünde gizli, Escape ile çıkar.
- CANLI 3D sahnesi ve eş zamanlı analiz |B| imzası değişince kendiliğinden tazelenir; birleşik boşluk gövdeleri 3B'de camgöbeği çerçeveyle çizilir.
- CANLI 3D ilk turunda oturum kaydı açılır; DTA kılavuz satırı ölçülen durumdan sonraki adımı söyler; saha rayı yalnız CANLI 3D kalır.

## 0.4.572 — 14 Kasım 2026

### ggh

- ttf
- VOTEX 0.4.572 Windows setup üretildi.

## 0.4.571 — 14 Kasım 2026

### CANLI 3D kendiliğinden tazelenir; birleşik gövde çerçevesi, DTA kılavuzu, otomatik kayıt, tablet rayı

- Sahne ve eş zamanlı analiz artık |B| imzası değişince kendiliğinden tazeleniyor; birleşik boşluk gövdeleri 3B'de camgöbeği çerçeveyle çiziliyor.
- CANLI 3D ilk canlı turunda oturum kaydı açılıyor; panel ölçülen durumdan DTA kılavuz satırı basıyor; saha/tablet kipi yalnız CANLI 3D rayını bırakıyor.

## 0.4.570 — 14 Kasım 2026

### VOTEX raporu CANLI 3D durumunu okur; PID eşleşmesi düzeltildi

- RAPOR düğmesi köprüdeki güncel CANLI 3D durumunu kaydedip rapor üretiyor; oturum kaydı votex_live_state şemasını (tur, sahne, analiz, boşluk, konum) kabul ediyor.
- PID ile yakalama düzeltildi: başlık yardımcısının gölgelenmesi kaldırıldı; iki VOTEX açıkken yanlış pencerenin sayıları doğrulanmış gibi sunulmuyor.

## 0.4.569 — 14 Kasım 2026

### VOTEX yorumu: köprü doğrulaması ve PID eşleşmesi

- Yakalanan pencere artık /health PID'i ile köprüdeki VOTEX örneğine kilitleniyor; eşleşmezse yorum üretilmiyor.
- Sayı denetimi derinlik, güven yüzdesi ve nT değerlerini manifest tespit verisiyle karşılaştırıyor; uyuşmazlık sesli cümlede ve [VERİ KONTROLÜ] satırında bildiriliyor.
- Görsel yorum alınamazsa köprü verisinden deterministik cümle; her yorum jsonl denetim kaydına yazılıyor.
- VOTEX 0.4.569 Windows setup üretildi.

## 0.4.568 — 14 Kasım 2026

### 54

- 54
- VOTEX 0.4.568 Windows setup üretildi.

## 0.4.567 — 14 Kasım 2026

### Temiz agactan yayin: kaynak izi tek commit'e bagli

- 0.4.566 kirli agactan derlenmisti (manifest source.dirty=true, 319 dosya). 0.4.567 ayni kodu temiz agactan derler: manifest source.dirty=false ve gitSha tek bir commit'i gosterir, boylece 'hangi kod calisiyor' sorusu tahmine kalmaz.
- Yerel birikim de commit'lendi (canli katman, DTA modulleri, olcum betikleri); agir olcum artefaktlari ve .aethon_keys ignore'da.

## 0.4.566 — 14 Kasım 2026

### Kaynak parmak izi: paket ve kurulu derleme

- Kanal manifesti ve setup meta'lari artik kaynak parmak izi tasiyor (git SHA + kirli agac: dirty/dirtyCount/dirtyFiles); 'bu paket hangi kodu iceriyor' sorusu mtime/hash tahminine kalmiyor.
- SISTEM > Guncelleme'de iki satir: secili paketin 'Kaynak:' izi ve KURULU derlemenin 'Kurulu kaynak:' izi (yanindaki build_meta.json'dan; kanal uygulamasi dosyayi manifestin iziyle tazeler). Parmak izi yoksa '—'.
- Olcum: sourceFingerprint 5 + updateSource 6 + test_prepare_installer 14 + updater.rs 7; npm run test:js 4561 passed; npm run build gecti.

## 0.4.565 — 14 Kasım 2026

### DTA arayuzu VOTEX CANLI 3D kimliginde

- DTA pencere basligi, ust serit rozeti, alt baslik ve tablet durum satiri VOTEX CANLI 3D kimligine gecti; JARVIS ve ARTEMIS/LEGACY3DMAG etiketleri kaldirildi.
- Alt eylem satiri iki satira alindi; NAV/VOTEX/RAPOR/GONDER tablet ve masaustunde kesilmiyor, giris kutusu tam genislik.
- Gorsel dogrulama: tablet 420x780 ve masaustu 1872x1021 ekran goruntuleriyle baslik, rozetler ve dugme satiri kontrol edildi.
- VOTEX 0.4.565 Windows setup üretildi.

## 0.4.564 — 13 Kasım 2026

### Güncelleme hatası görünür ve uygulama geri açılır

- Güncelleme batch'i başarısız olduğunda eski uygulama yeniden açılır; hata kalıcı sonuç dosyasında kalır ve güncelleme ekranında gösterilir.
- Postflight bayat batch sonucunu reddeder; kilitli hedef, boş paket ve klasör hedef senaryoları izole hedefte sınanır.
- Kadans-farkında buildUp replay'i eklendi; üretim eşikleri ve politikası değişmedi.
- VOTEX 0.4.564 Windows setup üretildi.

## 0.4.563 — 13 Kasım 2026

### Gerçek boşluk fixture'ları ve öneri kararlılığı

- 47 gerçek kayıttaki 10 boşluğun kompakt maskeleri ve tespit kutuları buildUp test fixture'ına alındı; 9 düşük-maske ve 1 beş köşeli zarf reddi test adlarında görünür.
- Hayalet dördüncü köşe önerisi için operatör onayı istemeyen otomatik kapı eklendi: aynı öneri iki ardışık analizde veya tarama diliminde tekrar etmezse gösterilmez; gerçek 47 kayıtta 157 dilim önerisi süzüldü.
- Beş köşeli zarf sadeleştirme adayı döndürülmüş üçgen, L, U ve kesik köşe fixture'larıyla test edildi; L/U/kesik köşe kapatılmıyor.
- VOTEX 0.4.563 Windows setup üretildi.

## 0.4.562 — 13 Kasım 2026

### VOTEX raporu ve CANLI 3D durum köprüsü

- DTA raporu artık ELIC penceresi aramadan VOTEX oturum kayıtlarından üretilir; rapor isteği model araç seçimine bırakılmaz.
- CANLI 3D panel durumu köprüye yayınlanır; DTA get_live_state ile akış, sahne, kanal, kayıt/oynatma, analiz, boşluk ve saha doğrulaması durumunu okur.
- VOTEX 0.4.562 Windows setup üretildi.

## 0.4.561 — 13 Kasım 2026

### DTA VOTEX-only calisma zamani

- ELIC araclari ve yonergesi modelden kaldirildi; DTA yalniz VOTEX araclarini bildirir.
- VOTEX 0.4.561 Windows setup üretildi.

## 0.4.560 — 13 Kasım 2026

### DTA arayüzü VOTEX'e geçti

- Derin Tarama Asistan arayüzü yalnız VOTEX için yeniden düzenlendi: ELIC ekran analizi ve ELIC kayıt butonları kaldırıldı; NAV · VOTEX · RAPOR · GÖNDER satırı, VOTEX oturum raporu düğmesi ve VOTEX renk paleti (koyu zemin, yeşil HUD aksanı) eklendi.
- VOTEX 0.4.560 Windows setup üretildi.

## 0.4.559 — 12 Kasım 2026

### DTA CANLI 3D bağlamını öğrendi

- CANLI 3D > Analiz satırına 🧠 DTA'ya özet düğmesi eklendi: çerçeve (ölçülen/operatör ayrımı), hücre·ızgara·nT aralığı, konum kapısı cümlesi, satır/tespit/korunan sayıları, geçiş beyanları ve analiz ritmi tek mesajda DTA'ya gider; tespit satırı metni panelle aynı üreticiden (objectSummary.formatObjectRow) ve boş sahne (varsayılan 30×30 m) gönderilmez.
- DTA sistem promptuna VOTEX CANLI 3D bloğu eklendi: 12 kanal ve rol eşlemesi, |B| = hypot(bx,by,bz) / tek kanal b_mag ise sütun değeri, hücre = TARAMA SIRASI (metre iddiası yok), konum kapısı reddi 'konum ölçülmedi' dili, kademe + proxy derinlik, defter 'önceki turdan', 1/2,5/5 s analiz ritmi, geçiş yön/seviye = operatör beyanı, iki görünüm ve votex_live3d şema alanları; CANLI 3D için termal/LiDAR/lazer doğrulaması önermiyor.
- Rust bağlam kapısı iki tür tanıyor: legacy3dmag (davranış değişmedi) ve live3d (yalnız schema=votex_live3d ile kabul, kendi alan listesi, roles gibi serbest nesneler taşınmaz, 32 KiB sınırı ortak); bilinmeyen tür reddedilir, iki bağlam alanları karışmaz.
- Ölçüm: npm run test:js 4 446 geçti/23 atlandı · cargo test dta_chat 7/7 · npm run build · cargo check · git diff --check temiz. Çalışan uygulamada düğme bağlandı, dolu özetle gönderim 'DTA'ya iletildi' verdi, boş sahnede 'önce canlı yüzey veya tespit gerekir' notu çıktı. Sınır: Gemini yanıtı API anahtarı olmadığı için ölçülmedi.
- VOTEX 0.4.559 Windows setup üretildi.

## 0.4.558 — 12 Kasım 2026

### ee

- ee
- VOTEX 0.4.558 Windows setup üretildi.

## 0.4.557 — 12 Kasım 2026

### 3B ısıtma yalnız kazandıran aşamaya indirildi (boşta iş %43 azaldı)

- Isıtma aşamaları release ablationıyla tek tek ölçüldü; canlı yüzey ve gövde/etiket ısıtması ek kazanç getirmediği için kaldırıldı. Kontrollü (aynı süreç) tıklama blocking: kapalı 199/175 · yalnız renderer+ortam 104/96 · +yüzey 71/32 · +gövde 93/90 · hepsi 35/58.
- RELEASE önce/sonra (taze süreç, n=3): boşta ısıtma 1 037 ms (blocking 934) → 559–622 ms (508–572); ilk CANLI 3D tıklaması 288 → 310–320 ms; ısıtma kapalıyken tıklama 490 ms (blocking 435). Toplam iş azalmıyor, kazanç tıklama gecikmesinde.
- Isıtma açılışta değil, ilk GERÇEK etkileşimden 800 ms sonra boşta koşar; isTrusted olmayan olaylar sayılmaz, saha kipinde çalışmaz, operatör CANLI 3B açarsa live-took-over ile atlar ve sahneyi temizlemez.

## 0.4.556 — 12 Kasım 2026

### yy

- yy
- VOTEX 0.4.556 Windows setup üretildi.

## 0.4.555 — 12 Kasım 2026

### Soğuk 3B tıklaması: gölgelendirici derlemesi tıklama karesinden çıktı

- Boşta 3B ısıtma artık yalnız renderer + PMREM ortamı ısıtıyor; canlı yüzey ve gövde/etiket aşamaları ablationda kazanç getirmedikleri için kaldırıldı. **İzole profilli ablation (release, WebView2, her koşum ayrı profil + karıştırılmış düzen, n=3 medyan; ısıtma blocking / ilk CANLI 3D tıklaması blocking)**: kapalı 0 / 907 · yalnız renderer+ortam 545 / 236 · +yüzey 730 / 212 · +gövde 547 / 258 · hepsi 869 / 185 → kesme kararı doğrulandı (yüzey −24 ms için +185 ms, gövde kazanç yok). **Dev (tarayıcı)**: ısınmış soğuk tıklama 1 775/1 914 ms → 335 ms. Toplam iş azalmıyor; kazanç tıklama gecikmesinde.
- Materyal bırakma TEK kural: releaseMaterialTexture — doku bırakılır, materyal (gölgelendirici programı) yaşar; disposeObject ve disposeStructureLabel aynı yoldan geçer (etiket sökümünde mat.dispose kaldırıldı), iki yol kilit testli.
- Ölçüm: panel bağlamasının kendi işi 87–108 ms, soğuk tıklamanın 1,21 s'si ensureViewer (WebGL bağlamı 510–620 ms + PMREM 540–635 ms). Uzun oturum: 90 sentetik tur + 25 gerçek panel turunda program 27 / doku 8 tavanında sabit, JS yığını 95–101 MB.

## 0.4.554 — 11 Kasım 2026

### Tablet: AETHON yayını ve tarayıcı sayfası

- PC çözülen ölçüm noktalarını AETHON'a yayınlıyor (votex.live); tablette yalnız AETHON düğümü + tarayıcı yeterli.
- Köprü tablet sayfasını da sunuyor: tarayıcı http://<PC-IP>:1422/ açar; izinli yol listesi sabit, yol geçişi reddedilir.
- Lite paketi artık üretilmiyor; tablet tarayıcıdan çalışır.
- VOTEX 0.4.554 Windows setup üretildi.

## 0.4.553 — 11 Kasım 2026

### Ayrı tablet modülü (/tablet.html)

- Tablet artık masaüstü arayüzünü (index.html + three.js ~1,4 MB) değil, kendi hafif sayfasını açar: tablet.html + ui/tablet/ (2,56 kB sayfa · 4,07 kB betik) — köprüyü relayClient'ten okur, komutu relayCommand'den gönderir, 2B nokta haritası + kanal satırı + kayıt künyesi gösterir; ikinci ayrıştırıcı/kural yok. Gömülü servis tablet.html'i tanır (asset_key + mime_for html, Rust testi kilitli). npm run lan iki adres basar: http://<IP>:1421/ (masaüstü) ve http://<IP>:1421/tablet.html (hafif modül). Ölçüm: 325 dosya / 4254 test, npm run build, cargo test tablet_link 9, git diff --check temiz. Sınır: tablet bu makinede yok, sahada açılış ölçülmedi.

## 0.4.552 — 11 Kasım 2026

### 888

- 888
- VOTEX 0.4.552 Windows setup üretildi.

## 0.4.551 — 11 Kasım 2026

### Tablet tanısı ve güvenlik duvarı kural yolu

- İnternetsiz sahada tablet hattı: köprü durum satırı artık denenen köprü adresini yazar ve sayfa ad ile açıldıysa 'IP ile aç' uyarısı verir (sahada DNS/ad çözümü yok); npm run lan güvenlik duvarı kuralının exe YOLUNU ölçülen exe ile karşılaştırır — kural adı var ama başka kurulumun exe'si içinse HAZIR demez, kuralın yolunu ve --fix-firewall komutunu basar. Ölçüldü (bu makine): 192.168.1.23 · 1421/1422 dinliyor · kural var · HAZIR (kod 0). Sınır: tablet yok, uçtan uca offline bağlantı ölçülmedi.

## 0.4.550 — 11 Kasım 2026

### Tespit kalıcılığı, ölçüm hattı ve sayaç düzeltmesi

- CANLI 3D: tespit defteri geri çekme penceresi 3 → 6 tur (ölçüldü: ≥5 analiz yaşayan kimlik %6,7 → %55,5, churn −%22, bayat liste bedeli raporda); bant ölçüm halkası (son 400 örnek, kalıcı) + ölçüm satırı + 'Öneriyi uygula' ve 'Ölçümü sıfırla' düğmeleri; ölçüm satırı BANT AYARI katlanırının dışına alındı (kart açıkken görünür). Rapor: reports/canli-sinyal/tespit-kalicilik.md.

## 0.4.549 — 11 Kasım 2026

### Yer tutucu notla yayınlanmış ara sürüm

- Bu sürüm gerçek not yazılmadan (yer tutucu başlıkla) yayınlandı; kanal notu sonradan düzeltildi.
- İçerik **0.4.550** ile tam notlarıyla yayınlandı: tespit kalıcılığı (geri çekme penceresi 3 → 6 tur), bant ölçüm halkası ve sayaç düzeltmesi.
- Kurulum: uygulama → SİSTEM > Güncelleme (installer çalıştırılmaz).

## 0.4.548 — 11 Kasım 2026

### Hedef yönlendirmesi + bant ayarı, radar referansı ve tek 3B ekran

- CANLI 3D: hedefe yönlendirme satırı (menzil/kerteriz + cihaz yönüne göre sağa/sola dön, 'cihazı sabit tut' uyarısı), bant ayarı kutusu ve oturum içi bant sayacı; radar kipinde ölçülen alan sınırı ile güncel konum işareti görünür; sağdaki 3B kartı varsayılan olarak birleşik (tek ekran). Ayrıca 'harita iki yarım mı' ölçüm sondası ve raporu.

## 0.4.547 — 11 Kasım 2026

### Odak kadrajı + tek 3B ekran

- CANLI 3D odağı artık ölçüm çerçevesini kırpmıyor: satır seçimi ve radar kilidi kamerayı, çerçevenin tamamını içine alacak uzaklığın altına indirmiyor (alt sınır tek kuraldan: `liveFocusCamera.frameFitDistanceM` + `viewFit` köşe fiti). Radar kilidi kararı efektif uzaklıkla veriliyor; kadraj sınırı pozu geriye itiyorsa "yaklaştırdı" sayılmıyor.
- Sağ paneldeki 3B kartına **Tek 3B ekran (bu kartı gizle)** kutusu geldi: işaretlenince ikinci WebGL tuvali kapanır ve tek 3B ekran kalır; geri getirme düğmesi kartın yerinde durur, tercih oturumlar arası taşınır (varsayılan değişmedi).
- Ölçüm: 321 test dosyası geçti / 6 atlandı (4178 test), `npm run build` ve `git diff --check` temiz; yeni testler çerçeve köşelerinin kadrajda kalmasını, birleştirme tercihinin gidiş-dönüşünü ve mini görünümün tembel kurulumunu kilitler.

## 0.4.546 — 10 Kasım 2026

### t

- t
- VOTEX 0.4.546 Windows setup üretildi.

## 0.4.545 — 10 Kasım 2026

### Tespit yerleşimi düzeltmesi

- CANLI 3D: tespit gövdeleri yeniden kendi sahne koordinatında — 0.4.544'te uygulanan origin + çerçeve/2 çıkarması kaldırıldı (gövdeler haritanın dışına düşüyordu).
- Teşhis eki artık merkez X/Y m: harita merkezinin saha koordinatı; gövde konumunu değiştirmez (ok/kenar göstergesi/eksen etiketleri aynı vektör).
- Ölçüm: 321 test dosyası geçti / 6 atlandı, build + cargo check + git diff --check temiz; yeni kilit testi taban büyüklüğünün konumu değiştirmediğini doğrular.

## 0.4.544 — 10 Kasım 2026

### CANLI 3D yerleşim düzeltmesi ve kayma teşhisi

- CANLI 3D: tespit gövdeleri çerçeve merkezli sahne uzayına çevrildi (kayma = taban + çerçeve/2); nesneler artık kendi hücrelerinin üstünde durur, teşhis satırı kaymayı sayıyla yazar.
- Yerleşim teşhisi: çerçeve notuyla aynı satırda kayma eki + anahtar (varsayılan açık); sahnede kayma oku, uç haritanın dışına çıkınca kenarda yön göstergesi ve uçta x/y bileşen etiketleri.
- CANLI 3D teşhis satırları (sinyal · mod · ham bayt) tek kapalı katlamada; kart daha kompakt.
- Ölçüm: test:js 321 dosya geçti / 6 atlandı; build + cargo check + git diff --check temiz.
- VOTEX 0.4.544 Windows setup üretildi.

## 0.4.543 — 10 Kasım 2026

### Odak penceresi pay/asgari süpürmesi

- Pencere payı ve asgari pencere 24 adayla aynı gerçek kayıtlarda süpürüldü. Üretim ayarı 1/4 koşumda kontrolü yeniyor; nominal en iyi aday 3/4 göründü ama penceresi 3,7 kat büyük ve kazanç komşu adaylarda tekrarlamıyor, bu yüzden kazanç ölçütü ölçümden önce yazıldı ve üretim sabitleri korundu. Hedef odağı ayrıntı iddiası kurmadan süzgeç olarak kalıyor.

## 0.4.542 — 10 Kasım 2026

### Tarama geçiş beyanı ve hedef odağı

- P0'ın kapattığı otomatik geçiş bölütlemesinin yerine operatör beyanı geldi: geçiş kapanışında ölçülen nokta aralığı yazılıyor, yön ve derinlik seviyesi beyan olarak işaretleniyor. Hedef odağı ölçülen ayak izinden hücre penceresi kuruyor ve listeyi süzüyor; ölçümde pencere karıştırılmış kontrolü yalnız 1/4 koşumda yendiği için ayrıntı iddiası kurulmadı. Örüntü tekrarı 133 tespitte 1 ölçülebilir çift verdi; sınıf etiketi yazılmadı.

## 0.4.541 — 10 Kasım 2026

### P0: tarama dönüşü akışta ölçüldü

- İki yönlü tarama kararı öncesi ölçüm yapıldı: üç aday sinyal (sayaç boşluğu, |B| çukuru, eğim sıçraması) altı gerçek kayıtta koşuldu. Sayaç sütunu hiç yok; |B| çukurları ile eğim sıçramaları aynı satırı işaret etmiyor ve kendi sınırları dilimden dilime üçte bir oranında tekrarlıyor. Bu yüzden otomatik geçiş bölütlemesi yazılmadı: geçiş sınırı operatör beyanından gelecek, eşikler üretime taşınmadı.

## 0.4.540 — 10 Kasım 2026

### 8

- 8
- VOTEX 0.4.540 Windows setup üretildi.

## 0.4.539 — 10 Kasım 2026

### Mini 3B görünüm kipi hatırlanıyor

- Sağ panelin 3B kartında seçilen kip (yan görünüm, dönen kamera, hedef) artık oturumlar arası taşınıyor: uygulama yeniden açıldığında kart aynı kiple ve aynı düğme durumuyla gelir. Kip sözlüğü tek yerde kaldı; bozuk ya da bilinmeyen kayıt kip uydurmaz, varsayılan dönen kameraya düşer.

## 0.4.538 — 10 Kasım 2026

### 3

- 3
- VOTEX 0.4.538 Windows setup üretildi.

## 0.4.537 — 10 Kasım 2026

### Mini 3B görünüme hedef kamerası

- Sağ panelin 3B kartına üçüncü kip eklendi: Hedef. Mini kamera ölçülen hedefe bakar ve kadrajı hedefin kendi sınır kutusundan kurar; ana kamera ve orbit hiç değişmez. Hedef seçimi radar kilidiyle aynı kuraldan gelir (en güçlü ölçülmüş tespit); hedef yoksa kadraj içeriğe döner ve not sebebi yazar, uydurma hedef konumu kullanılmaz.

## 0.4.536 — 10 Kasım 2026

### Radar kipinde çekim hedefe kilitlendi

- Radar kipinde kadraj içeriğe göre kuruluyordu; ölçülen hedef kadrajda küçük kalıyordu. Artık en güçlü ÖLÇÜLMÜŞ tespit kilitleniyor (kutu + konum şartı, ölçülmemiş genlik uydurulmaz), kamera mevcut flyCameraTo kuralıyla hedefe yaklaşıyor ve aynı hedefe her turda yeniden uçulmuyor. Kilit yalnız kamerayı yaklaştırıyorsa uygulanıyor: 4 m tabanı küçük hedefte kamerayı geriye itebiliyor (ölçüldü 7,20 -> 9,60 m). Ölçüm (3 gerçek kayıt, üretim zinciri, hedefin ekrandaki dikey payı): medyan %9,6 -> %15,8; bir kayıtta 94,90 -> 20,38 m ve %8,1 -> %20,6; küçük hedefli kayıtta kilit atlandı.

## 0.4.535 — 10 Kasım 2026

### Radar diski de harita ve cetvelle aynı açı dilinde

- Radar tuvali bir dereceyi haritanın 90 derece dönmüşünde çiziyordu (0 derece yukarı, 90 derece sağ). Artık 0 derece sağ, 90 derece aşağı. Dönüşüm tek yerde: radarCanvasAngle; hem boyanan dilim hem tarama çizgisi oradan geçiyor, böylece aynı derecede aynı tarafa düşüyorlar. Yeni test sahte tuval çağrılarıyla dilim merkezi ile tarama çizgisini dört yönde karşılaştırır ve harita dilini kilitler; sonda beklentisi ve rapor güncellendi.

## 0.4.534 — 10 Kasım 2026

### 1

- 1
- VOTEX 0.4.534 Windows setup üretildi.

## 0.4.533 — 10 Kasım 2026

### Kutup görünümü harita ve cetvelle aynı açı dilinde

- Kutup görünümü aynı dereceyi haritadan ters tarafta çiziyordu (düşey ayna). Artık 0° = sağ, 90° = aşağı — Kartezyen harita ve cetvelle tek dil. Düzeltme renderLivePolar'da dört çizim noktasında (açı çizgileri, etiketler, noktalar, imleç); ölçüm modeli değişmedi. Yeni test, aynı derecenin kutup noktası ile cetvel taksimatını aynı ekran tarafında karşılaştırır; sonda beklentisi ve rapor da güncellendi. Radar diski hâlâ 90° dönük (ayrı iş).

## 0.4.532 — 10 Kasım 2026

### Sensör yönü ölçüldü: iğne kuzeyi gösteriyor

- Sensör yönünün obje tarafının tersinde görünmesi tahminle değil üretim fonksiyonlarıyla ölçüldü: headingIndicator düz tutulan sondaya tam örneklerle koştu (güneye bakarken iğne 270° = tam ters taraf, işaret hatası yok — iğne kuzeyi gösteriyor). Aynı derecenin dört yüzeydeki yeri de ölçüldü: harita ve cetvel 0°=sağ/90°=aşağı derken kutup görünümü 3/4 derecede düşey ayna, radar diski 4/4 derecede 90° dönük; sonda ucu ölçümle aşağı bakıyor. Üretim çizimi ve eşikler değişmedi; rapor reports/canli-sinyal/yon-tersligi.md.

## 0.4.531 — 10 Kasım 2026

### Kayıt künyesi çözüm izlerini taşıyor

- Kayıt .meta.json artık kayıt anındaki alan eşlemesi, birim, çerçeve ve eşleme anahtarını (cues) taşıyor; oynatma bu izleri ilk tercih olarak okuyor, sütunlara uymazsa sıradaki adaya düşüyor. Çerçeve de künyeden geliyor, yoksa eski davranış aynen.

## 0.4.530 — 10 Kasım 2026

### Desen rozetine tıklayınca iki turun 3x3 desen kartı açılıyor

- CANLI 3D tespit satırındaki desen rozeti artık düğme: basınca #live-pattern-card açılıyor ve aynı satırın ÖNCEKİ tur / BU tur 3x3 deseni yan yana geliyor; altında 'desen tutarlılığı %NN · fark X · ortak kutu N/9 · teşhis göstergesi — nesne kanıtı değil'. Hesap yok, biçim var: çift patternFollow.followPatternConsistency'nin yeni pairs çıktısından (before/after/diff/text — rozet metni ile kart aynı kareden), biçim cellPattern.patternCardModel + patternTone'dan; ölçülmeyen kutu '—' yazar ('0' yazmaz), çift yoksa kart açılmaz. Aynı rozete ikinci basış kapatır; yeni analiz turunda açık kart tazelenir, satır kıyaslanamıyorsa kapanır. Kart bir gösterge: desen payı 3 kayıtta genellenmedi (0.4.525) ve rozet oynatmada ölçülemedi (0.4.527) — 'aynı cisim' iddiası kurmaz. Ölçüm: cellPattern 8 test, gerçek panel testi (kart açar: başlık + iki sütun x 9 kutu + dipnot; ikinci tık kapatır ve DOM temizlenir); tam paket 4058 geçti.

## 0.4.529 — 10 Kasım 2026

### Desen rozeti kayıt oynatımında ölçüldü: oynatmada sorulamıyor, canlı yolda %0-%19

- Soru: tespit satırındaki ' · desen tutarlılığı %NN' rozeti gerçek kayıt oynatımında kaç satırda görünüyor? Sonda scripts/patternBadgeRateProbe.mjs üretim oynatma yolunu koşar (pointsFromRecordingBase64 → createRecording → recordingSlice → buildDataGrid (kaydın planı/gridRes) → analyzeLiveCells + panel defteri → followPatternConsistency); test opt-in VOTEX_PATTERN_BADGE_AUDIT=1. ÖLÇÜLDÜ: 37 kayıtta yalnız 1 kayıt konumlu nokta veriyor (oynatmada yüzey ancak o zaman çizilir) ve 6 noktalı o kayıt 6 karede 0 satır üretiyor → oynatmada rozet oranı SORULAMAZ (%—, %0 değil). Oynatma ölçülemediği için aynı kayıtlar canlı yolda ölçüldü (sıra ızgarası |B|, measureChurn badge:true, aynı kural): 336 → 0/61, 037 → 0/31, 404 → 45/240 (%18,8), benzersiz 12/137 (%8,8). Mekanizma: rozet satır kimliği turdan tura sürerse ve desen ölçülebilirse (korelasyon ≥3 ortak kutu) doğuyor; 336/037'de tespitler neredeyse her turda yeni kimlik alıyor, 404'te kimliğini koruyan azınlık rozet alıyor. badgeRate hesabı aday yokken pay null yazar; 0 satır ile 0 rozet ayrılır. Rapor: reports/canli-sinyal/desen-rozeti.md. Ölçüm: badgeRate 3 test + opt-in koşum; tam paket 4056 geçti.

## 0.4.526 — 10 Kasım 2026

### Canlı 3B tespit satırında desen tutarlılığı rozeti

- Desen matematiği sondaya gömülüydü; canlı panel de aynı ölçütü gösterdiği için tek kaynak artık ui/live/cellPattern.js (ölçüt listesi, cellPattern, patternDiff, korelasyon 1-r). Sonda bu modülden import ediyor, kopyaları silindi. Panel göstergesi tur-arası kuralı ui/live/patternFollow.js: aynı defter satırının iki turdaki yerel deseni karşılaştırılır; korunan (bu turda ölçülmemiş) satır ve kimliksiz tespit gösterge almaz, desen ölçülemiyorsa (korelasyon 3 ortak kutu ister) metin yazılmaz. Rozet: ' · desen tutarlılığı %NN', title'ı bunun nesne kanıtı olmadığını söyler — 0.4.525 ölçümü desenin 3 kayıtta genellenmediğini gösterdi (404 +40, 037 +5, 336 -14 puan), bu yüzden gösterge yalnız teşhis. Ölçüm: cellPattern 6 test, patternFollow 4 test, gerçek panel testi (iki turda rozet doğar), sonda 25 test; tam paket 4053 geçti.

## 0.4.525 — 10 Kasım 2026

### Desen payı 3 kayıtta ölçüldü: genellenmiyor

- Kurtarılan çiftlerin desen payı artık kayıt kayıt yan yana yazılıyor (patternShareByRecord + 'Kayıtlar arası karşılaştırma'), ve tablo desen payının okunabilmesi için şart olan taban payını (bant + ölçü + güç, desensiz) da taşıyor. 3 kayıt, 60 s, 2500 ms: 336 -> taban ayrımı -14, desen -14 (korunan 25 çift, kurtarılan 9, şans 163); 037 -> taban -17, desen +5 (9 / 5 / 71); 404 -> taban +28, desen +40 (61 / 21 / 143). Taban ayrımı yalnız 404'te pozitif; 336 ve 037'de şans çiftleri referanstan daha 'aynı' görünüyor (olası aynı: şans %26 ve %39, referans %12 ve %22), yani o kayıtlarda desen sütunu genelleme kanıtı değil - ölçüm var ama referans geçersiz. Sonuç: korelasyon seçimi tek kayıtta ölçülmüş bir ayrımdır ve 3 kayıtta genellenmedi; desen ölçütü üretim eşleştirmesine girmedi ve 'desen aynı cismi ayırıyor' hükmü tek kayıtla sınırlı kaldı. Bu makinede taban ayrımı 3 kayıtta 1 pozitif.

## 0.4.524 — 10 Kasım 2026

### Desen imzası ölçütü korelasyona geçti (ölçümle)

- Hücre deseni imzası artık profilin şeklini karşılaştırıyor: 1 - Pearson r (3x3 z-profil, en az 3 ortak kutu). Seçim ölçümle yapıldı: yedi aday aynı 404 sondasında yarıştı ve karar ölçülebilirlik kontrollü ayrımdan verildi (ölçülen çiftler içinde korunan/kurtarılan/şans) — korelasyon 57/34/18 = 40 puan, ince 34, mevcut 32, sekil 32, duz 31, ince-sekil 31. Önce/sonra (404, dört şart birlikte): korunan 25 -> 23, boşluk<=1 hücre kurtarılanlarda 5 -> 1, boşluk<=2 hücrede 9 -> 3, şans 18 -> 7; desen medyanı referans 0,384, kurtarılan 1,23, şans 0,95 — aynı cismin yerel deseni tekrar ediyor, diğerleri etmiyor. Sınır: korelasyon 2 kutulu çiftte ölçülemedi ve kurtarılanların yalnız %14'ü ölçülebilir, yani düşüşün bir kısmı ölçülebilirlik; ayrım iddiası ölçülen alt kümede. Üretim eşleştirmesi değişmedi.

## 0.4.523 — 10 Kasım 2026

### Kurtarılan çiftlerde hücre deseni (komşuluk imzası)

- Eşleştirme sondası artık sinyalin ŞEKLİNİ de karşılaştırıyor: cellPattern tespit kutusundaki hücreleri 3x3 z-profiline indiriyor, patternDiff iki turun yerel desenini yalnız ortak kutularda karşılaştırıyor. Desen sınırı referanstan (korunan çiftlerin p90'ı = 1,53) okunuyor, uydurulmuş eşik yok; rastgele şans tabanına da desen verildi (önceki koşumdaki 'desenli 0' bir ölçüm hatasıydı). 404 ölçümü (21 karşılaştırma): korunan 61 çiftte 25 -> 24, boşluk<=1 hücre kurtarılanlarda 5 -> 4, boşluk<=2 hücrede 9 -> 7, şans tabanında 18 -> 17 — desen referansı elemiyor, kurtarılanları eliyor; oran hâlâ şansa yakın. Kurtarılan 5 çiftin 4'ü dört kanıtı birlikte tutuyor (tur 101, 111, 171, 191). Üretim eşleştirmesi değişmedi.

## 0.4.522 — 10 Kasım 2026

### 404'te kurtarılan eşleşmeler ayrıştırıldı: çoğu aynı cisim değil

- Eşleştirme sondasına çift imzası eklendi (ölçü bandı, göreli ölçü, tespitin kendi tepe genliği ve z-skoru, |Δderinlik|, kutu boşluğu) ve üç referansla karşılaştırıldı: üretim defterinin eşleştirdikleri (aynı-cisim referansı), adayların kurtardıkları, deterministik rastgele şans eşleşmesi. 'Olası aynı cisim' sınırları referansın p90'larından okunur (uydurma eşik yok). 404 kaydı, 60 s, 21 karşılaştırma: korunan 61 çift → olası aynı 25 (%41); boşluk ≤1 hücre 21 çift → olası 5 (%24); boşluk ≤2 hücre 41 çift → olası 9 (%22); rastgele 143 çift → olası 18 (%13). Kurtarılan payı şansa yakın, referansın çok altında → boşluk toleransı çoğunlukla farklı ölçümleri birleştirir; üretim eşleştirmesi değiştirilmedi. Yeni odak raporu: reports/canli-sinyal/kurtarilan-ciftler.md.

## 0.4.521 — 10 Kasım 2026

### Defter eşleştirmesi ölçüldü: kayma ana sebep değil

- Yeni sonda scripts/liveLedgerIdentityProbe.mjs, üretim zincirini koşup ardışık iki analiz turunun ham tespit listelerini eşleştirme adaylarıyla karşılaştırıyor (taban: üretim ayak izi örtüşmesi; adaylar: kutu boşluğu ≤1/≤2 hücre, merkez ≤1/≤2 hücre + ölçü bandı) ve raporu reports/canli-sinyal/defter-eslestirme.md'ye yazıyor. Ölçüldü (3 kayıt × 60 s, 67 karşılaştırma): taban 588 churn; boşluk ≤1 hücre 518 (−%12), ≤2 hücre 454 (−%23); merkez kuralları ölçü bandı şartıyla daha dar (772/744). Tabanın eşleştirmediği 282 yeni tespitin yalnız 45'i (%16) ≤1 hücre, medyan en yakın boşluk 4,06 hücre ≈ 3,96 m — kayıpların çoğu kaymış aynı cisim değil. Kurtarılan çiftlerde ölçü bandı uyumu %25–31 olduğu için üretim eşleştirmesi DEĞİŞTİRİLMEDİ.

## 0.4.520 — 10 Kasım 2026

### Analiz aralığı → liste churn'ü ölçüldü

- Yeni sonda scripts/liveChurnCadenceProbe.mjs, canlı panelin üretim zincirini koşup tespit listesi churn'ünü seçilen analiz aralığına göre ölçüyor (yalnız analiz koşan turlar arasında eklenen/geri çekilen, kayma, hücreden büyük kayma) ve reports/canli-sinyal/analiz-churn.md raporunu yazıyor. Ölçüldü (3 kayıt × 60 s × 250 ms tur): 1 s → 915 churn (321/dk), listesi değişen 157/169; 2,5 s → 476 (167/dk), 67/67; 5 s → 231 (81/dk), 32/32. Karşılaştırma başına churn düşmüyor (5,41 → 7,22): sakinlik daha az tazelemeden geliyor, eşleştirmeden değil. Aralık/eşik değiştirilmedi.

## 0.4.519 — 10 Kasım 2026

### Analiz ritmi operatör seçimi: 1 s / 2,5 s / 5 s

- CANLI 3D > Analiz kartına eş zamanlı tazeleme aralığı seçicisi eklendi (#live-auto-interval); seçim arayüz belleğinde saklanıyor ve analiz kapısına minIntervalMs olarak geçiyor (varsayılan 2,5 s, elle analiz sınırlanmaz, diğer kapı koşulları değişmedi). Ölçüldü (3 kayıt × 30 s × 250 ms tur, aynı sonda): 1 s → 30 analiz (60-61,5/dk), liste 28-29; 2,5 s → 12 (24/dk), liste 10-11; 5 s → 6 (12/dk), liste 5 (10/dk); 700 ms taban 39-40 (≈80/dk). Rapor: reports/canli-sinyal/analiz-ritmi.md.

## 0.4.518 — 10 Kasım 2026

### Eş zamanlı analiz ritmi 2,5 saniye (liste yenilenmesi ölçüldü)

- Otomatik analiz aralığı 700 ms'den 2500 ms'ye çıkarıldı (tek kaynak AUTO_ANALYZE_MIN_INTERVAL_MS; shouldAutoAnalyze kapısının koşulları değişmedi). Ölçüm (3 kayıt × 30 s × 250 ms cihaz turu, üretim zinciri): 700 ms'de 30 s'de 39-40 analiz (≈80/dk) ve liste 37-39 kez değişirken 2,5 s'de 12 analiz (≈24/dk) ve liste 10-11 kez değişiyor; 2 s 30/dk, 3 s 20/dk verdi. Elle 🔎 analizi sınırlanmaz.

## 0.4.517 — 10 Kasım 2026

### Canlı 3B: sıra ızgarasının sütun sayısı ilk turdan sabit

- Metraj yokken sıra ızgarasının biçimi round(sqrt(n))den her turda yeniden dağıtılıyordu; biçim kuralı tek yere alındı (resolveStepGridShape) ve sütun sayısı ilk turdan donduruluyor. Ölçüm (3 kayıt × 30 tur, karekök): yeniden dağıtım 29/30 tur→0, eklenen/geri çekilen 166/135→41/35 ve 84/72→24/23, hücreden büyük kayma 56→0 ve 9→0; üçüncü kayıtta 89/70→113/97 (bedeli yazıldı). Metraj çerçeveli yol değişmedi.

## 0.4.516 — 10 Kasım 2026

### Canlı 3B: ızgara kafesi sabit (hücre boyu m cinsinden), tespit kayması ölçüldü

- Canlı turda hücre boyu ilk ölçülen sıklıktan dondurulur ve taban kafese çakılır; buildDataGrid opsiyonel origin alır (HİBRİT/CSV değişmez). Ölçüm: metraj çerçeveli yolda çözünürlük yeniden çözümü 24→0, tespit listesi 178/139→17/16; metraj yokken kalan kayma sıra ızgarasından geliyor ve düzeltilmedi.

## 0.4.515 — 9 Kasım 2026

### Canlı 3B: adım ızgarası sinyali |B|, durum satırında korunan tespit sayısı

- Adım ızgarası hücre değeri artık |B| = hypot(bx,by,bz): tek kaynak legacyRowMagnitude, taşıma stepGridPoints({ signalOf }); tek eksen (bx) yolu kaldırıldı. Gerçek kayıt ölçümü (10 kayıt · %20/%35/%50/%65/%80, karıştırılmış kontrol): tespit sayısı şişmedi, kontrol yanlışı %50'de 18→11 ve %65'te 18→10; bx 0 tespit veren kayıtta |B| 2 boşluk buldu. Eşikler değişmedi. Canlı 3B durum satırı korunan tespit sayısını da yazar (N tespit önceki turdan).

## 0.4.514 — 9 Kasım 2026

### son1

- son1
- VOTEX 0.4.514 Windows setup üretildi.

## 0.4.513 — 9 Kasım 2026

### Canlı 3D: önceki turdan korunan tespitler ayrı rozetle

- Canlı 3B listesindeki tespit defteri satırı artık metnin ortasında değil satır başında ayrı rozetle gösteriliyor; birleşme eşikleri gerçek kayıtlarda süpürülüp belgelendi (ayrışma ölçülmedi, eşikler değişmedi).

## 0.4.512 — 9 Kasım 2026

### Canlı 3B tespit defteri

- Canlı 3B'de yakalanan boşluk sonraki tazelemede kaybolmuyor: tespit defteri ayak izi kesişimiyle aynı cismi günceller, taranmayan alanın tespitini korur, aynı alan 3 tur yeniden ölçülüp bulunamazsa geri çeker.
- Birleştirme defter üzerinden koşuyor: farklı turlarda yakalanan komşu iki boşluk tek BİRLEŞİK BOŞLUK gövdesine giriyor; kanıt kütlesi yalnız o turun ölçümünden.

## 0.4.511 — 9 Kasım 2026

### Yalnız Votex setup hattı

- release betiği --only votex ile çalışıyor: Artemis derlemesi, paketi ve duman testi hiç başlamıyor; yeni-surum.bat bu hattı varsayılan yapar.
- Votex setup ve kanal yayını önceki adımlarla aynı: sürüm senkronu, testler, Inno paketi, sessiz kurulum duman testi, kanal doğrulaması.
- VOTEX 0.4.511 Windows setup üretildi.

## 0.4.510 — 9 Kasım 2026

### Canlı 3B: birleşik boşluk gövdesi, simetrik çıkıntı ve giriş adayı

- Tekrar eden EN/BOY/derinlikteki boşluklar tek gövdede birleşiyor; biçim tekrar eden birimden okunuyor, simetrik çıkıntı çiftleri ve ölçülmüş giriş adayı işaretleniyor. Liste gövdeyi üstte, üyeleri girintili gösteriyor ve üyeleri çift saymıyor.

## 0.4.509 — 7 Kasım 2026

### boşluk

- boşluk
- VOTEX 0.4.509 Windows setup üretildi.

## 0.4.508 — 7 Kasım 2026

### Canli akis yolunda measured sinamasi

- Olcum betigi: kayitlar canli yolun kendi zincirinden gecirilip dort ayirt edici (tekrar, yapi, sira, es) orada da kosuldu; canli yolda measured 0 kayit, esleme adayi 0. Eslemesiz canli yol 34/34 kayitta sutun cozmedi (hukum yok). Urun kodu degismedi.

## 0.4.507 — 7 Kasım 2026

### Tablet2 derlemesi: saha katmanı tablette doğrulandı

- Ürün kodu 0.4.506 ile aynı (ölçüm: 15:50–16:18 arasında `ui/` ve `src-tauri/src` içinde değişen dosya yok); tablet2 kurulumu için derleme yeniden alındı. İki setup üretildi: `Votex_0.4.507_Kurulum.exe` (290 241 071 bayt) ve `VotexArtemis_0.4.507_Kurulum.exe` (62 818 229 bayt).
- Kanal iki yerde duyuruldu (depo kökü ve `modules/dft_packager/dist/UpdatePackage`) ve `update_probe` ile ölçüldü: bu derlemede "Güncel (0.4.507)", 0.4.506 kurulumunda "Güncelleme hazır · 0.4.506 → 0.4.507"; kurulu uygulama kendi kanal aramasıyla dist kanalını okuyor ve aynı sürümü görüyor. Üç kopyanın (kök kanal · dist kanal · kurulu `Program Files\Votex`) ikilisi bit bit aynı.

## 0.4.506 — 7 Kasım 2026

### Measured ciftler ayri olcumle sinandi

- Taramanin buldugu 7 eslenmemis measured cift bagimsiz bir ayirt etme olcumuyle sinandi: hicbiri esleme adayi degil. Hepsi tek oturumda measured; duz kosu payi 0,01-0,07 (bilinen duz yuruyus 1,00, bilinen gurultu 0,00, esik 0,5); 1/7, 1/8, 1/9 ciftlerinde partner yerine gurultu konunca da measured (karar tek kanaldan); 7/12 adim CV 1,87. Satir sirasi karistirilinca hepsi no-walk. Sonuc: esleme onerisi cikmadi; kapinin measured hukmu tek basina konum kaniti degil. Olcum betigi ve 9 test eklendi, rapor yazildi.

## 0.4.505 — 7 Kasım 2026

### Saha seridi yatay tablet olcumu

- Saha kerteriz seridinin yatay tablet (1280x800) yerlesimi olculdu: serit alt 225,9 / tuval ust 230,8 (once 184,8) -> 4,9 px bosluk, ortme yok, tuval 46,0 px asagi kaydi, yatay tasma 0, pointer-events none; karta dokunusta serit secilen tespitin kerterizini yazdi (ok 203,4 / 251,9 derece), kamera donunce ok degismedi, coklu secimde serit kapandi, ayni karta ikinci dokunus seridi korudu (23 olculdu + 1 olculemedi, exit 0). Kosucuya --viewport=WxH ve --out= eklendi; dikey 1024x768 olcumuyle karsilastirma raporu yazildi.

## 0.4.504 — 7 Kasım 2026

### Konum kapisi acik olcum denemesi

- Konum kapisi acikken saha kerteriz seridini metre birimiyle olcme denemesi: 34 gercek kayitta kapinin measured dedigi kayit 0 (rotating 22, no-walk 10, unverified 1, kanit yok 1); 2244 ciftin 7si measured ama hepsi esik sinirinda (0,06-0,155) ve esleme onerisi degil; bagli/eslesmis cihaz 0 oldugu icin canli akis olcumu yapilamadi. Tek nokta ureten 6 satirlik kayitta analiz 0 satir verdi, serit/ok olculemedi. Olcum betigi scripts/positionGateScan.mjs ve iki rapor eklendi; urun kodu degismedi.

## 0.4.503 — 7 Kasım 2026

### Saha kerteriz e2e olcumu

- K4 saha kerteriz seridi gercek kayitla olculdu: oynatma yolu konum kapisini gecemedigi icin nokta uretmiyor (41 kayitta yalniz 6 nokta); ayni gercek satirlar uretim sira izgarasindan gecirilip panelin kendi turu kosuldu ve karta dokunusta serit secilen tespitin menzil+kerterizini yazdi (ok 203,4 -> 251,9), kamera donunce ok degismedi, coklu secimde serit kapandi. Olcum betigi (npm run test:e2e:field-bearing), birim testleri ve rapor eklendi; uygulama kodu degismedi.

## 0.4.502 — 7 Kasım 2026

### Saha kerteriz seridi

- Saha modunda secili tespitin menzil ve kerterizi 3B'nin ustunde okunur; yanindaki ok yalniz veri cercevesindeki kerteriz kadar doner (kamera acisi eklenmez) ve yon olculmediyse ok cizilmez. Metin mevcut hedef menzili kuralindan gelir; masaustu duzeni degismedi.

## 0.4.501 — 7 Kasım 2026

### Saha kart seridi: dokun, odakla

- Saha katmaninda tespitler alt seritte buyuk dokunma kartlari olarak gosterilir; karta dokunmak 3B kamerayi o tespite getirir, ayni karta ikinci dokunus odagi korur. Kart metni ve secim yolu mevcut liste/kamera kodundan gelir; masaustu duzeni degismedi.

## 0.4.500 — 7 Kasım 2026

### Saha katmanı: tablette 3B ilk ekran, ray tek sekmeye iner

- Yalnız dokunmatik + dar ekranda (pointer: coarse ve en çok 1366 px) açılan saha katmanı: 3B sahne ilk ekrana alınır ve viewport un %74 ünü kullanır, paneller alt şeride iner, ray 6 sekmeden CANLI 3D ye iner, masaüstüne ait DTA/VPE/Ekranı yorumla düğmeleri gizlenir ve yerine "SAHA · CANLI 3D" çipi gelir. Karar tek yerde (ui/app/fieldMode.js), gövde işareti body[data-saha="1"]; medya eşleşmezse işaret yazılmaz.
- Masaüstü GARANTİSİ: CSS bloğundaki her seçici body[data-saha="1"] ile kapsanmış (fieldMode.test.js seçici seçici kilitler), masaüstü grid i, sekme listesi ve paneller değişmedi; masaüstü 1440x900 ölçümü önce/sonra birebir aynı (ops 400x837 · stage 641x837 · intel 340x837 · docH 986 · 51 düğme/7 devre dışı · ray 6). Panel/liste/sayaç kopyası yok, yeni sekme yok.
- Ölçüm: saha 1024x768 (?saha=1) stage 993x589 y=125 → ilk ekranda, viewport %74 (önce 461x516, y≈983, ilk ekranda yok); ray yalnız live, aktif modül live; docH 1594→1274; görünür düğme 65→57. fieldMode.test.js 11; tam paket 287 dosya geçti; build ve git diff --check temiz. Sınır: tarayıcıda coarse emülasyonu yok, saha ölçümü ?saha=1 ile aynı CSS bloğu üzerinden yapıldı; devre dışı 22 düğme veri bekleyen panel kontrolleri (masaüstü kapısı değil).

## 0.4.499 — 7 Kasım 2026

### SİSTEM > Tablet bağlantısı: sahada üç kontrol tek düğmeyle

- Sahada komut satırı yok: SİSTEM panelinde yeni Tablet bağlantısı katı, npm run lan ile AYNI üç kontrolü tek düğmeyle ölçer — sayfa servisi (1421) ve köprü (1422) gerçek TCP bağlantısıyla denenir, Windows güvenlik duvarı kuralı netsh ile sorulur — ve tablete yazılacak adresi basar. netsh koşmazsa hüküm "ölçülemedi" kalır ("yok" denmez); uygulama kuralı YAZMAZ, kural yoksa ekleme yolunu söyler.
- Korunan sınır: tablet_link.rs ağa bakan servistir ve kabuk/süreç çağırmaz (tabletLinkContract testi kilitler). Bu yüzden netsh sorgusu ayrı komut modülüne (commands::tablet_cmds) taşındı; tablet_link yalnız port/IP ölçümü verir. Hüküm metni tek kaynakta (ui/app/tabletCheck.js) ve npm run lan hazırlık kuralıyla aynı.
- Ölçüm: tabletCheck.test.js 13 + tabletCheckWiring.test.js 5 (panel düğümleri, tek bağlama, komut kaydı, kural adı eşitliği, portlar) + Rust tablet_link/tablet_cmds 11 test (netsh present/missing/unknown, rapor kural+port); tam paket 286 dosya geçti, npm run build ve git diff --check temiz. Tarayıcı (vite preview 1442): kat açıldı, düğme tıklandı, not ve durum çubuğu "masaüstü uygulamasında yapılır" yazdı, bu modülden konsol hatası yok. Sınır: masaüstü uygulamasında düğme tıklanmadı; gerçek netsh/port ölçümü Rust testinde koştu.

## 0.4.498 — 6 Kasım 2026

### Sahada tek komut: npm run lan (IP + 1421/1422 + duvar + tablet adresi)

- Saha interneti olmadan tablet yayını için tek komut: LAN IP gerçek arayüzlerden seçilir (paket göndermez; loopback/IPv6/link-local elenir, 192.168 > 10 > 172.16-31), 1421/1422 TCP bağlantısıyla ölçülür, güvenlik duvarı kuralı netsh ile sorulur ve tablete yazılacak adres basılır. Kod 0 hazır · 1 eksik · 2 LAN IP yok; --json makine okunur, --exe kural yolunu seçer, --fix-firewall kuralı eklemeyi DENER (yönetici ister). Kural yazmak varsayılan değildir.
- ÖLÇÜLEN KUSUR düzeltildi: ilk sürümde --fix-firewall yöneticisiz koşuda "kural eklendi" dedi ama kural YOKTU — netsh hatası stderr e gidiyor, sarmalayıcı "çıktı var" diye başarı sayıyordu. Artık hüküm yalnız ekleme sonrası YENİDEN SORGUYA bakıyor; ölçüldü: "kural EKLENEMEDİ — yönetici gerekir (...requires elevation)" ve netsh show "No rules match".
- Ölçüm: iki servis kapalıyken "1421/1422 DİNLENMİYOR + kural YOK" (kod 1); npm run relay + vite preview --port 1421 açıkken "Sayfa/Köprü dinliyor"; vite preview --host 0.0.0.0 üretim paketi http://192.168.1.4:1431/ üzerinden 200 · 215 658 B ve assets/index-CmHgEfUY.js döndü. scripts/lanPublish.test.js 12 test; tam paket 284 dosya geçti, build ve git diff --check temiz. Not: kurulu uygulama bu makinede kapalıyken 1421/1422 dinlemiyordu (yalnız VotexProb.exe koşuyor) — gömülü servisler için güncel sürümü açın.

## 0.4.497 — 6 Kasım 2026

### Kart durumu kalıcı + ızgara tavanı dolunca yeni ölçüm görünür

- CANLI 3D kartları (oturum kaydı · kare kaydı · oynatma · kimlik · tespitler) açık/kapalı durumunu ve son durum satırını oturumlar arası hatırlıyor; geri yüklenen metin "son durum (SS:DD) · …" diye yazılır, kopmuş kayıt "sürüyor" gösterilmez. Boş durum kaydı SİLMEZ (ölçülen kusur: ilk çizimden sonra geri yükleme yok oluyordu).
- Sıra ızgarası 9 216 hücrede doyduğunda yeni adımlar artık görünür: pencere SON adımlardadır (windowed/droppedSteps). "ızgara doldu, sahne silindi, yeni ölçüm gelmiyor, programı yeniden başlatmak gerekiyor" belirtisinin ölçülen sebebi buydu.
- Ölçüm: canlı tarayıcı (vite 1430) — kayıt kartı kayıtlı hâlde AÇIK, özet "son durum (21:50) · kayıt durdu · 1.8 MB · 12:04"; Tespitler "son durum (22:20) · 61 satır · 61 tespit". Tam paket 3808 geçti (283 dosya), npm run build ve git diff --check temiz. Sonda scripts/liveFillProbe.mjs: konum kapısı 128 000 satırda 21,8 ms; bu makinedeki 39 kaydın 38 i 0 çerçeve (yanlış cihaz) — canlı oturum kayıttan uçtan uca tekrarlanamadı.

## 0.4.496 — 6 Kasım 2026

### Kart durumu kalıcı + ızgara tavanı dolunca yeni ölçüm görünür

- CANLI 3D kartları (oturum kaydı · kare kaydı · oynatma · kimlik · tespitler) açık/kapalı durumunu ve son durum satırını oturumlar arası hatırlıyor; geri yüklenen metin "son durum (SS:DD) · …" diye yazılır, kopmuş kayıt "sürüyor" gösterilmez.
- Sıra ızgarası 9 216 hücrede doyduğunda yeni adımlar artık görünür: pencere SON adımlardadır (windowed/droppedSteps) ve not eski adımların pencerede olmadığını söyler — "ızgara doldu, sahne silindi, yeni ölçüm gelmiyor" belirtisinin ölçülen sebebi buydu.
- Test: uiMemory 20 + stepGrid 18 + kalabalık/kart testleri; tam paket 3806 geçti; npm run build ve git diff --check temiz. Ölçüm sondası scripts/liveFillProbe.mjs (konum kapısı 128 000 satırda 21,8 ms; 39 kaydın 38 i 0 çerçeve — canlı oturum kayıttan tekrarlanamadı).

## 0.4.495 — 6 Kasım 2026

### gg

- gg
- VOTEX 0.4.495 Windows setup üretildi.

## 0.4.494 — 6 Kasım 2026

### Tespitler kartı da katlanır oldu

- Sağ paneldeki Tespitler kartı aynı dile geçti: sayı tek satır özette (N satır · N tespit), liste gövdede; satırlar ilk geldiğinde kart kendiliğinden açılır, operatör kapattıysa sonraki tazelemeler dokunmaz, liste boşalınca kapanır.
- Test: kalabalık kapısı 7 (Tespitler kartı sözleşmesi + açılma/kapanma davranışı) · tam paket 3803 geçti; npm run build ve git diff --check temiz.

## 0.4.493 — 6 Kasım 2026

### CANLI 3D sol kolonu sadeleşti

- Oturum kaydı, kare kaydı ve oynatma kartları katlanır oldu; durum tek satır özette kalıyor, düğmeler ve uzun notlar açınca görünüyor. Kimlik testi de kapalı başlıyor — hiçbir işlev kaldırılmadı.
- Kare notu yalnız gerçek sınır/atlama sayılarını yazar; sabit açıklama satırı kalktı (7 nokta sınır dışı gibi satırlar kalır).
- Test: kalabalık kapısı 5 + tam paket 3801 geçti; npm run build ve git diff --check temiz.

## 0.4.492 — 6 Kasım 2026

### Kare kayıtları yazılıp tekrar oynatılıyor · tespitler sağ panelde · kimlik testi katlanır

- CANLI 3D kare kaydı artık native diyalog yerine veri kökü altındaki live-frames klasörüne diyalogsuz yazılıyor (Rust live_frames; boş, karesiz ve yabancı kind reddedilir) ve listeden seçilen dosya geri yüklenip mevcut Oynat motoruyla tekrar oynatılıyor — ikinci bir oynatıcı yazılmadı.
- Kimlik testi kartı kapalı bir details içine alındı (gerekince açılır; ölçüm ve koşu kuralı değişmedi). Tespit listesi ve hedef menzili sol analiz kartından sağ panele taşındı; liste 2B haritadan ÖNCE, kartın başında.
- Test: frameRecord 17 (parse/geri yükleme/liste künyesi) + yerleşim sözleşmesi 9 + tam paket 3795 geçti; npm run build temiz, cargo check temiz, live_frames 7 test.

## 0.4.491 — 6 Kasım 2026

### derinlik

- derinlik
- VOTEX 0.4.491 Windows setup üretildi.

## 0.4.490 — 6 Kasım 2026

### Cihaz duruşu ölçülen yerçekimine hizalandı

- CANLI 3D sanal prob artık ölçülen yerçekimi yönüne hizalanıyor (quaternion setFromUnitVectors); eski Euler pitch (atan2(#3,#2)) duruşu yanlış eksende ve 90 derece sapmayla gösteriyordu.
- Ölçüm (çalışan uygulama + gerçek kayıt cihaz-ble-20261021-145804-380.bin): ch-val-1..3 = -17/921/485 -> beklenen (-0,0163, -0,4659, 0,8847), prob uç yönü aynı, dot 1,00000; eski yol aynı satırda 90,0 derece sapma.
- Ölçüm yoksa duruş yazılmıyor (nötr, stance.measured=false); dönüş yaw proba uygulanmıyor. Test: probeRadarView 10 test, tam paket 3781 geçti, build temiz.

## 0.4.489 — 6 Kasım 2026

### boşluk3

- boşluk4
- VOTEX 0.4.489 Windows setup üretildi.

## 0.4.488 — 5 Kasım 2026

### boşluk12

- boşluk
- VOTEX 0.4.488 Windows setup üretildi.

## 0.4.487 — 5 Kasım 2026

### boşluk

- boşluk
- VOTEX 0.4.487 Windows setup üretildi.

## 0.4.486 — 5 Kasım 2026

### Kanal izleme stabil (0.4.485 ile aynı ikili)

- Mükerrer bir yayın denemesi bu sürümü boş notla ve kanal hattında yasak olan bir satırla yazmıştı; taşıdığı ikili 0.4.485 ile birebir aynıdır (sha256 7cd16a11…) ve notlar gerçek değişiklikle düzeltildi. Sınıf etiketi pencere başına zıplıyordu; önce ölçüldü (scripts/channelClassProbe.mjs, 600 satır pencere): konum testi 12 kanalın 9-unu geçiriyor ve gösterilen sınıf pencere başına 4 kata kadar değişiyordu. Sınıf artık yalnız kanıtı olan ayrım: sabit (aralık 0) ve değişken (aralık büyük); konum ve sinyal etiketleri kaldırıldı, hareketlilik sınıf değil ölçüm olarak yazılıyor (her satırda değişen: #10, durma %2). X/Y eşlemesi artık taşınmıyor (sıra ölçümle ayrılmıyor) ve |B| yalnız eşlenen kanal ölü ise taşınıyor; sınıf ve eşleme değişimi 3 pencere histerezis ister. Ölçüldü: 4 kayıtta gösterilen sınıf değişimi 0 (eskiden kanal başına 4'e kadar); yeni oturumda (cihaz-ble-20261105-143212-892, 6 237 satır, 19 pencere) 0.

## 0.4.485 — 5 Kasım 2026

### Kanal izleme stabil

- Sınıf etiketi pencere başına zıplıyordu; önce ölçüldü (scripts/channelClassProbe.mjs, 4 gerçek kayıt, 600 satır pencere): konum testi 12 kanalın 9-unu geçiriyor ve gösterilen sınıf pencere başına 4 kata kadar değişiyordu. Sınıf artık yalnız kanıtı olan ayrım: sabit (aralık 0) ve değişken (aralık büyük); konum ve sinyal etiketleri kaldırıldı, hareketlilik sınıf değil ölçüm olarak yazılıyor (her satırda değişen: #10, durma %2). X/Y eşlemesi artık taşınmıyor (sıra ölçümle ayrılmıyor) ve |B| yalnız eşlenen kanal ölü ise taşınıyor; sınıf ve eşleme değişimi 3 pencere histerezis ister. Ölçüldü: 4 kayıtta gösterilen sınıf değişimi 0 (eskiden kanal başına 4'e kadar).

## 0.4.483 — 5 Kasım 2026

### Kanal kimliği izleme: ölçülen sınıf + histerezis

- Canlı 3D'de kanal kimliği artık ölçülüp izleniyor. Önce ölçüldü (scripts/fieldDriftAudit.mjs, 6 gerçek kayıt): kanal SIRASI oturumlar arasında değişmiyor (konum #2/#3, |B| #4-#6, sabit #11); değişen şey bir pencerede hangi kanalın canlı olduğu — cihaz durunca tüm kanallar birlikte sakinleşiyor. Bu yüzden statik eşleme doğru, eksik olan görünürlüktü. Yeni ui/device/channelFollow.js pencere başına kanal sınıfı ölçer (konum/sinyal/sabit, gerekçesi ölçülen sayıyla), yalnız EŞLENMİŞ rolleri izler (yeni rol uydurmaz), X/Y sırası ölçümle ayrılmadığı için iki konum kanalı birden değişirse karar vermez ve eşlemeyi ancak aynı öneri 3 pencere üst üste görülürse taşır. CANLI 3D > KANAL bölümünde durum satırı + 'otomatik izle' kutusu; yazma tek yoldan (deviceLink.saveDeviceFieldRoles). Ölçüm: channelFollow.test.js 14 test, tam JS paketi 3748 test, build ve git diff --check temiz.

## 0.4.482 — 5 Kasım 2026

### Tablet hattı uygulama açılışında kendiliğinden

- Köprü (1422) ve tablet sayfası (1421) uygulama açılışında Rust tarafında başlar; ayrı npm run relay/dev:tablet gerekmez. Ölçüm yazması yalnız geri döngüde, ağdan yalnız salt-okuma snapshot ve sabit iki kayıt komutu. Tablet sayfası gömülü arayüzden (asset_resolver) servis edilir, dosya kopyası yok.
- VOTEX 0.4.482 Windows setup üretildi.

## 0.4.481 — 5 Kasım 2026

### yeraltı

- yeraltı
- VOTEX 0.4.481 Windows setup üretildi.

## 0.4.480 — 5 Kasım 2026

### Canlı 3D: yüzeyden yapıya bağ çizgisi ve yüzey işareti

- Bulunan her ÖLÇÜLMÜŞ yapı için yüzeyden (Y=0) gövdeye inen dik çizgi ve yüzeyde halka+nokta işareti çizilir; renk gövde rengiyle aynı, çizgi saydam. Derinliği ölçülmemiş tespit için çizgi üretilmez; temizlik gövdelerle birlikte bağları da kaldırır.
- VOTEX 0.4.480 Windows setup üretildi.

## 0.4.479 — 5 Kasım 2026

### Canlı 3D: ızgara tarama huzmesi yapı sınırına kadar

- Radar probunun altındaki huzme artık bulunan en derin yapının sınırına kadar uzuyor; ızgara dokulu ve şeffaf, altındaki odalar/metaller görünür kalıyor. Sınır tespitlerden tek yerden okunur (probeBeamDepthM); tespit yoksa taban uzunluk.
- VOTEX 0.4.479 Windows setup üretildi.

## 0.4.478 — 4 Kasım 2026

### Tablet: kanal satırı · kayıt komutu · kare kaydı

- Köprü masaüstünün çözdüğü teşhis satırını ve kayıt künyesini taşır: tablette 12 kanal monitörü dolar, sanal prob çubuğu döner; "Kaydı başlat" tablette masaüstünde kaydı açar.
- Kare kare kayıt: saniyede bir ölçüm karesi JSON olarak yazılır.
- 0.4.477 ikilisi derlenemedi (rustc STATUS_DLL_INIT_FAILED); aynı değişiklikler bu sürümle yayınlandı.
- VOTEX 0.4.478 Windows setup üretildi.

## 0.4.477 — 4 Kasım 2026

### Tablet: kanal satırı · kayıt komutu · kare kaydı

- Köprü artık masaüstünün çözdüğü teşhis satırını ve kayıt künyesini taşır: tablette 12 kanal monitörü dolar, sanal prob çubuğu döner. 'Kaydı başlat' tablette masaüstünde kaydı açar (komut köprüden, kuyruk geri döngüden tüketilir). Kare kare kayıt eklendi: saniyede bir ölçüm karesi JSON olarak yazılır.
- VOTEX 0.4.477 Windows setup üretildi.

## 0.4.476 — 4 Kasım 2026

### Tablet: masaüstü canlı ölçümünü tarayıcıda görme

- Masaüstü cihazdan çözdüğü noktaları yerel köprüye basıyor (npm run relay, port 1422; yazma yalnız geri döngüden), tablet aynı noktaları köprüden okuyup aynı motordan haritayı/analizi kuruyor. Ham BLE baytı taşınmıyor; konum kapısı ve alan eşlemesi masaüstünde kalıyor. Yayın 6 sn sessiz kalırsa nokta döndürülmüyor ve durum satırı sebebi yazıyor; menzil birimi köprüden geliyor (adım ızgarasında metre iddiası yok).
- VOTEX 0.4.476 Windows setup üretildi.

## 0.4.475 — 4 Kasım 2026

### Tablet/telefon için ağ üzerinden tarayıcı erişimi

- Aynı ağdaki tabletten ön yüz açılabilsin diye dev:tablet betiği eklendi (vite --host 0.0.0.0 --port 1421 --strictPort); masaüstü dev sunucusu 1420'de loopback'te kalıyor, ikisi birlikte koşuyor. Tarayıcı görünümünde cihaz/BLE/kayıt/ayar yolları isTauriRuntime() kapısında masaüstü uygulaması gerektiğini söylüyor; sayfa tablet ölçülerinde (820x1180) yatay taşmadan açılıyor ve Windows güvenlik duvarında node.exe için gelen izni zaten var.
- VOTEX 0.4.475 Windows setup üretildi.

## 0.4.474 — 4 Kasım 2026

### Canlı 3D'de hedefe menzil ve yön

- Canlı 3D analizinde her yapı satırı artık probun son ölçüm noktasına göre menzil ve kerteriz taşıyor: satır sonunda 'bana 12,4 m · 37° · veri çerçevesi', seçili gövdenin 3B etiketinde aynı cümle, analiz altında en yakın hedef satırı. Geometri tek kuraldan (hybrid/targetRange): metre yalnız konum kanalı ölçülmüşse yazılır; adım ızgarasında menzil 'birim' der, pusula kuzeyi iddia edilmez.
- VOTEX 0.4.474 Windows setup üretildi.

## 0.4.473 — 4 Kasım 2026

### Isı haritasında çekim yönü (ölçüm sırasından)

- Operatör: 'cihazın çekim yönü de olmalı ki anlamlı olsun.' Isı haritası yalnız renk gösteriyordu; hangi yönde yürünerek ölçüldüğü hiçbir yerde yazmıyordu, yani haritanın yönü okunamıyordu. Kayıtta YÖN kanalı yok (cihaz çerçevesi 14 bayt: eksen + anomali), bu yüzden yön UYDURULMADI: ölçüm SIRASININ geometrisinden ölçülüyor. Kural tek yerde (viewer/scanDirection.js): ardışık nokta farkı bir adımdır ve uzunluğuyla ağırlıklı oy verir; yön ±180 belirsiz olduğu için (gidiş-dönüş aynı hat) EKSEN hesaplanır (açı iki katlanıp toplanır); uzunluk payı %60 eşiğini geçmezse eksen YAZILMAZ, sebep ölçülen sayıyla söylenir ('adımlar tek eksende değil — uzunluk payı %38 < %60', 'ölçüm sırası çok kısa'). Kanıtlı eksende haritanın sol üstüne ÇİFT UÇLU ok rozeti ('çekim 42° KD–GB'), künyeye ve SCAN rapor başlığına aynı cümle yazılır; tek ok olmayan bir yönü ima ederdi. Açı kuralı planCompass cetveliyle aynı (0° haritanın sağı, saat yönü), pusula kuzeyi iddiası yok — cihaz manyetik kuzey ölçmez. Ölçüm: 3622 JS test geçti (10 yeni: yatay/dikey/çapraz eksen, serpantin tek eksen, dağınık sıra reddi, kısa sıra, null koordinat, eşik, kadran adları, metin), build ve git diff --check temiz.
- VOTEX 0.4.473 Windows setup üretildi.

## 0.4.472 — 4 Kasım 2026

### Isı haritasında küçültme + dilim seçimi düzeltildi

- İki operatör isteği. (1) HEAT MAP KÜÇÜLTME: ısı haritası yakınlaştırmasının tabanı 1× idi, yani '−' düğmesi 1×'te pasifti ve harita hiç küçültülemiyordu. Artık taban 0.25×: pencere veri çerçevesinden genişler, veri tuvalin ORTASINDA küçülür (kenara yaslanmaz), eksen sayıları genişleyen pencereyi yazar, '1×' ve '⟲' tüm veriye döner. Küçültmede ızgara dışına düşen kenar pikselleri artık ATLANIYOR — indeks komşu satırın hücresini okuyup marjlara yanlış renk şeritleri basıyordu. (2) DİLİM SEÇİMİ: raporda bir dilim seçilince 3B/2D başka dilime geçiyordu. Ölçülen neden: iki ayrı bant hesabı — rapor bantları tüm noktalardan (undergroundOnly:false), seçim ise yeraltı kapısıyla (x<0 ve y<0 ve z<0) kuruluyordu; filtre nokta elediğinde aynı NUMARA başka derinliğe düşüyordu. Seçim artık raporun ÖLÇÜLEN bandını okuyor (tek kaynak sliceBandSelect; boş/bozuk band seçim sayılmaz, uydurma sınır yok), rapordan dilim seçmek radyoyu da 'Tek dilim'e alıyor (kaydırıcı 'Tüm dilimler' modunda pasif kalıp seçimi yutuyordu). Ölçüm: 3612 JS test geçti (16 yeni: bant seçimi 7, küçültme penceresi/kırpılmamış eşleme 9), build ve git diff --check temiz.
- VOTEX 0.4.472 Windows setup üretildi.

## 0.4.471 — 3 Kasım 2026

### 3B yanında derinlik cetveli + dilim radyosu

- Operatör istekleri: 3D haritanın yanına metre cetveli, derinlik dilimleri yüzeyden aşağıya sıralı, dilimlerin radyoyla tümü ya da tek tek seçilmesi. Yapılan: 3B çerçevesinin sağına derinlik cetveli bindirildi — yüzey 0'dan başlar, okunabilir adımlarla en derin noktaya iner, veriden büyük derinlik yazmaz; birim kanıtı yoksa 'birim' der, metre uydurmaz. Dilim raporu satırları yüzeyden aşağıya sıralanıyor. Dilim gösterimi radyosu eklendi: 'Tüm dilimler' (kaydırıcı 0 = tümü, pasif) ve 'Tek dilim' (kaydırıcı seçili dilimde); seçim 3B ve ısı haritasını aynı yeniden kurma yolundan günceller, yeni veri eski cetveli kaldırır. Ölçüm: 3596 JS test geçti (12 yeni), build ve git diff --check temiz.
- VOTEX 0.4.471 Windows setup üretildi.

## 0.4.470 — 3 Kasım 2026

### Dilim raporu 3B yapılarını gösteriyor (oda/boşluk/metal)

- Operatör bulgusu: 3B ve 2B haritada oda, boşluk ve metal görünürken soldaki SCAN / Dilim Bazlı Yapı Analizi listesi yalnız tünel veriyordu. Neden ölçüldü: rapor ikinci bir sınıflandırıcı koşuyordu (bağlı-bileşen + uzun-dar kuralı) ve seyrek serpantin taramada anomali ölçüm hattı boyunca ince bir sırt kalıp tünel sayılıyordu. Artık 3B/2B taraması yapı bulduysa rapor onu derinlik dilimlerine bölüyor: oda üst/alt ortası, tünel tabanı, metal derinliği ile kendi bandına yazılır; bant sınırları aynı kaynaktan (sliceDepths). Yapı uydurulmuyor, elenmiyor; derinliği okunamayan kayıt 'yerleşmedi' olarak sayılıyor. Rapor başlığı kaynağı yazıyor: yapılar 3B taramasından, derinliğe göre dilimlendi. Sahne yapısı yoksa eski dilim motoru çalışmaya devam eder. Ölçüm: 3584 JS test geçti, build ve git diff --check temiz.
- VOTEX 0.4.470 Windows setup üretildi.

## 0.4.469 — 3 Kasım 2026

### Dilim analizinde metal: yön küresinde tüm noktalar

- Dilim bazlı yapı analizinde metaller görünmüyordu. Ölçüldü: Proton ELIC ihracı |XYZ| sabit bir yön küresidir ve dilim analizi yeraltı kapısını (x<0 ve y<0 ve z<0) uyguluyordu; 16 386 noktanın yalnız 2 037'si (yüzde 12,4) o oktanta düştüğü için kürenin diğer yönündeki metal bölgeleri rapora hiç girmiyordu (3B motoru bu kapıyı kullanmaz). Artık geometri ölçülüyor (directionGeometry, eşik directionFinding.DIRECTION_MAX_RADIUS_SPREAD) ve yön küresinde kapı kapanıyor; ızgara/konum verisinde davranış aynı. Rapor başlığı 'yön küresi: yeraltı filtresi kapalı (tüm noktalar)' yazar. İkinci kusur: dilim içinde sabit olan derinlik terimi anomali haritasının yarısını kaplıyordu; dilim çağrısı artık saf manyetik (depthWeight 0, hacim 0,5). Ölçüm (aynı 16 386 noktalı küre verisi): analiz edilen nokta 2037 -> 16386, birleşik metal 4 -> 6, dilim toplamı metal 13 -> 35; ızgara düzleminde metal 52 -> 54, oda 66 -> 58. 3578 JS test geçti.
- VOTEX 0.4.469 Windows setup üretildi.

## 0.4.468 — 3 Kasım 2026

### CSV ısı haritasında yön gülü (K/D/G/B)

- CSV VERİ sekmesindeki 2B ısı haritasına yön gülü eklendi: sağ üst köşede K/D/G/B harfleri ve yukarı bakan ok, haritanın kendi eksenine göre (K üstte, D sağda, G altta, B solda). Açı kuralı tek kaynaktan (ui/live/planCompass.js → planCompassRose); viewer yalnız çizer, ikinci bir açı/yön listesi yok. Künye dört yönü adıyla yazar ve cihaz manyetik kuzey ölçmediği için 'pusula kuzeyi değil' der — K haritasının üstünü gösterir, ölçülmüş kuzey değildir. Gül yapı sembollerinden sonra çizilir ve yakınlaştırmadan etkilenmez. Ölçüm: 3570 JS test geçti, build ve git diff --check temiz; canlı DOM'da harfler K (207,10) · D (230,33) · G (207,56) · B (184,33) tuval içinde, sağ üst bölgede 5151 mürekkep pikseli.
- VOTEX 0.4.468 Windows setup üretildi.

## 0.4.467 — 3 Kasım 2026

### CSV: yüzey rozetleri + ısı haritası yakınlaştırma

- CSV VERİ sekmesinde iki eklenti. (1) Yüzey rozetleri: her çubuğun yanında 'yalnız CSV' ya da 'CSV + HİBRİT çerçeve' yazıyor; hibrit metraj çerçevesine yalnız havuz boyutu (yedek) ve birim (metre kanıtı kapısı) girer — ölçüm reports/csv-kalibrasyon.md §4.1. Eşleme ve metin tek kaynakta (ui/ui/csvSurfaceBadges.js), test index.html'teki her csv-* kimliğinin rozetli ya da gerekçeli istisna olmasını kilitler. (2) 2B ısı haritasında 1x-8x büyütme/küçültme: tuval germe değil GÖRÜNÜM PENCERESİ — çizim, eksen sayıları, yapı işaretleri ve ipucu aynı pencereyi okur; fare tekerleği imlece doğru yakınlaşır, yeni dosya 1x ile açılır. Ölçüm: 3562 JS test geçti, build ve git diff --check temiz; canlı DOM'da 4x merkez penceresinde sol yüzde 15'teki küme görünmez (522 -> 0 mürekkep pikseli), künye 'yakınlaştırma 4x' yazar.
- VOTEX 0.4.467 Windows setup üretildi.

## 0.4.466 — 3 Kasım 2026

### Geliştirme penceresi açılıyor: default-run

- Günlük test setup üretmeden yapılmalı; ama sıcak geliştirme penceresi hiç açılmıyordu: cargo iki ikili görüyordu (votex + update_probe) ve tauri dev 'could not determine which binary to run' ile düşüyordu (0.4.465'te ölçüldü). src-tauri/Cargo.toml'a [package] default-run = "votex" eklendi; artık npm run dev:app (tauri dev) vite :1420 + debug derleme ile pencereyi açıyor ve JS değişikliği anında yükleniyor. Ölçüm: ilk dev açılışında derleme 59,50 s, sonraki açılış 31,75 s (artımlı), ardından target\debug\votex.exe çalışıyor; rutin test için setup gerekmiyor, yayın hattı npm run ship (setup üretmez), setup yalnız yeni makine/paylaşım için npm run release. AGENTS.md'ye geliştirme döngüsü maddesi eklendi.
- VOTEX 0.4.466 Windows setup üretildi.

## 0.4.465 — 3 Kasım 2026

### son1

- son1
- VOTEX 0.4.465 Windows setup üretildi.

## 0.4.464 — 3 Kasım 2026

### Konum yokken canlı harita: adım ızgarası

- Konum çifti konum olmadığında (bu cihazda evet) canlı 2B/3B noktalar x/y'ye değil TARAMA SIRASINA yerleştiriliyor: 1 189 nokta 0,3 m'lik lekeye çöküyordu, artık her ölçüm kendi hücresine düşüyor. Kural tek yerde ui/live/stepGrid.js: adım sütunu tam +1 ilerleyen sütundan (findStepColumn), hücre numarası legacyGridTemplate.displayStepIndexForCell'den (serpantin), sinyal sütunu SD kuralıyla ve saat/sayaç sütunu ELENEREK (pickSignalIndex) seçilir. Metin dürüst: 'adım ızgarası — hücreler tarama SIRASIDIR, konum değil (1 hücre = 1 birim, ölçüm değil)'; metre iddiası yok, eşikler değişmedi. Ölçüm (gerçek kayıt, 504 çerçeve): ızgara 22x23 · 504 nokta · 504 tekil hücre · yayılım x 0,5-21,5 y 0,5-22,5 · sinyal K2 244-286. Ölçüm: stepGrid.test.js 15 + tam paket 3 540 test, npm run build temiz, git diff --check temiz; rapor reports/cihaz-veri-bicimi/adim-izgarasi.md.
- VOTEX 0.4.464 Windows setup üretildi.

## 0.4.463 — 3 Kasım 2026

### Cihaz ham baytı: ikili çerçevede HEX

- Canlı 3D teşhis satırında ikili bildirim mojibake yerine baytlarıyla yazılıyor (ham hex b5 46 00 00 …); operatör bildirimi kendi aracıyla karşılaştırabilsin. Gerçek kayıt ölçümü (504 çerçeve): çerçeve 14 bayt, sayaç 503/503 tam +1, zaman 503/503 +3600; K1 247–289, K2 244–286, A1 48–63, A2 47–60, corr(K1,K2)=0,935, corr(A1,A2)=0,932. Yani cihaz farklı çerçevelemiyor: dört kanal dar aralıkta ve konum taşımıyor — harita için adım ızgarası gerekir.
- VOTEX 0.4.463 Windows setup üretildi.

## 0.4.462 — 2 Kasım 2026

### dene

- de
- VOTEX 0.4.462 Windows setup üretildi.

## 0.4.461 — 2 Kasım 2026

### Canlı 3D'de kanal seçimi

- 14 baytlık çerçeve büyüklük adı taşımıyor (adim, zaman, K1, K2, A1, A2); üç eksenli B + konum zorunlu olduğu için eşleme yapılamıyordu. Tek kanallı sinyal rolü b_mag eklendi: |B| o sütunun değeridir (hypot yok). Seçiciler CANLI 3D panelinde, yazma tek yoldan deviceLink.saveDeviceFieldRoles.
- PROTON profiline dokunulmadı: ble:PROTON eşlemesinde b_mag yok, eski zorunluluk aynen geçerli. Ölçüm: fieldRolesSingleChannel 6 + liveChannelSelect 8 + fieldRoles 16 + ui/live 570 test, Rust link_cmds 11, npm run build ve git diff --check temiz.
- VOTEX 0.4.461 Windows setup üretildi.

## 0.4.460 — 2 Kasım 2026

### BLE taraması cihazı kaybetmiyor: pencere 10 sn, özelliksiz cihaz listede kalıyor

- Tarama penceresi 4 saniyeden 10 saniyeye çıktı (panel `BLUETOOTH_SCAN_MS`). Özellikleri (ad/RSSI) okunamayan cihaz artık listeden sessizce atılmıyor: `bt_link::scan_entry` satırı üretir, adsız cihaz "adres …" kuyruğuyla görünür, `sort_scan_list` adı okunanları öne alır. Önceki kodda `properties()` hatası tüm taramayı düşürüyordu.
- Ölçüm: WinRT GATT envanteri (`scripts/ble_inventory.ps1`, salt-okuma) bağlı cihazın LYWSD03MMC = Xiaomi termometre olduğunu gösterdi (pil `2a19`, sıcaklık/nem `ebe0ccb0`, MiBeacon `fe95`; 4 kayıtta 0 ölçüm çerçevesi). Aynı gün eski kayıt üretim çözücüsünden 383 çerçeve veriyor → "veri gelmiyor" vakası çözücü arızası değil yanlış cihaz bağlantısıydı.
- Doğrulama: Rust `bt_link::scan_tests` 2/2, `ui/device/linkWiring.test.js` 36 test, tam JS paketi 3 506 test, `npm run build` temiz.

## 0.4.458 — 2 Kasım 2026

### BLE taraması cihazı kaybetmiyor

- Tarama 4 saniyeden 10 saniyeye çıktı; özellikleri (ad/RSSI) okunamayan cihaz listeden sessizce atılmıyor, adresiyle görünüyor. Önceki kodda properties() hatası tüm taramayı düşürüyordu.
- Ölçüm: WinRT envanteri (scripts/ble_inventory.ps1) bağlı cihazın LYWSD03MMC = Xiaomi termometre olduğunu gösterdi; 4 kayıtta 0 ölçüm çerçevesi. Eski kayıt üretim çözücüsüyle 383 çerçeve. Rust bt_link scan_tests 2, linkWiring.test.js 36, tam JS paketi 3506 test, build temiz.
- VOTEX 0.4.458 Windows setup üretildi.

## 0.4.456 — 2 Kasım 2026

### Canli 3D sekmesi Artemis'te acildi: bosluk mavi, metal kirmizi, derinlik sinyalden

- Operator istegi: bagli cihazdan gelen veri canli olarak 3B yeraltinda cizilsin, bosluk mavi, metal anomalisi kirmizi, boy sinyalden anlik cikarilsin. Hat zaten vardi (liveFeed -> liveSurface -> liveScene + liveAnalysis; renk tek kaynak structureMeshes.detectionBodyColor: negatif/dusuk bolge MAVI 0x1f5eff, pozitif tepe KIRMIZI 0xff4444; derinlik depthAnalysis nT modelinden olculur) ama CANLI 3D modulu ELIC sahibi oldugu icin VotexArtemis derlemesinde ray butonu SILINIYORDU. Modul paylasilan sahiplige alindi: Artemis modulleri artik live, legacy, tools, sys; paketleyici aynasi (RAIL_MODULES_BY_MODE, MODE_REQUIRED_MARKUP live-fold, MODE_REQUIRED_ENTRIES ui/live/livePanel.js) ve appMode testleri birlikte guncellendi. Onceki yarim kalan yayindan gelen duzeltme de bu surumde: ikili 14 bayt akisinda canli yol ayni kayitta 58 cerceve yerine 383 cerceve aliyor (atik 4564 -> 20 bayt). Olcum: appMode/ui/modules/ui/live 683 test, tam paket 3502 test, npm run build ve npm run build:artemis temiz, dist-artemis paketinde CANLI 3D etiketi + livePanel/liveScene chunk'lari var, git diff --check temiz.
- VOTEX 0.4.456 Windows setup üretildi.

## 0.4.455 — 2 Kasım 2026

### Ikili 14 bayt akisi canli yolda artik kaybolmuyor

- Olcum (gercek kayit, 5382 bayt, 14 baytlik bildirimler): ayni baytlarin toplu cozumu 383 cerceve verirken canli yol 58 cerceve uretiyor, 4564 bayti atik sayip atiyordu (326 yeniden hizalama) - panelin '0 nokta / bozuk' demesi veri yoklugu degil, atilan veriydi. Sebep: sayac tam +1 degilse 'hiza yok' denip tum tampon atiliyordu. Duzeltme tek yerde (createG3dAssembler + findContinuation): son cercevenin devami ileri taranarak bulunur (once sayac +1 + zaman adiminin kati, sonra 4096'ya kadar sayac atlamasi); bulunamazsa yalniz yarim cerceve olabilecek 13 bayt korunur ve gerisi atik olarak SAYILIR. Ayni kayit sonra: 383 cerceve, 20 bayt atik, 3 yeniden hizalama (toplu cozumle birebir). Bu cihaz votex-ble-12 metin cihazindan ayridir (operator: ayri program ayri cihaz, karistirma). Olcum: g3dFrames.test.js 13 (+2), tam paket 3502 test gecti, build ve git diff --check temiz.
- VOTEX 0.4.455 Windows setup üretildi.

## 0.4.454 — 2 Kasım 2026

### Yeni bilgisayar kurulumu icin iki setup paketi uretildi

- Kod 0.4.453 ile ayni; bu yayin paylasim/yeni makina kurulumu icin NSIS + Inno setup paketlerini uretir (Votex_0.4.454_Kurulum.exe ve VotexArtemis_0.4.454_Kurulum.exe, KURULUM_PAKETLERI koku). Setup hatti duman testi + hash kapisindan gecer; saklama penceresi kok klasorde urun basina en yeni 2 paketi tutar (0.4.448 budanir), ARSIV 6 ve karantina 1 dosyada kalir.
- VOTEX 0.4.454 Windows setup üretildi.

## 0.4.453 — 2 Kasım 2026

### Setup arşivi budaması eski sürüm arşivini ve karantinayı da kapsıyor

- Ölçüm: 19 GB'lık setup şişmesinin 12 GB'ı KURULUM_PAKETLERI/ARSIV (49 eski paket), 6,5 GB'ı karantina (_kirik-artemis, 113 kırık Artemis paketi) idi; saklama penceresi yalnız üç üretim klasörünü taradığı için bu iki kova hiç budanmıyordu. Artık setupPrune --all beş klasörü tek politikadan tarar (ARSIV en yeni 6, karantina en yeni 1, üretim klasörleri --keep), release 6d adımı --all ile bağlanır. Temizlik uygulandı: KURULUM_PAKETLERI 19 GB -> 2,6 GB, ikinci koşum plan dışı 0 (idempotent). Ölçüm: setupPrune.test.js 22 (mutlak yol/göreli anahtar eşleşmesi dahil) + release.test.js 58; build ve git diff --check temiz.
- VOTEX 0.4.453 Windows setup üretildi.

## 0.4.452 — 2 Kasım 2026

### Cihaz JSON'unda eksik adım sayısı geçişlerden yazılıyor

- Legacy3DMagDevice belgesi segment_ranges verip segment_steps vermediğinde motor 776 satırı 8 adıma çökertiyordu (3B harita 8 kaba hücre). Analiz kapısı eksik sayıları geçiş uzunluklarından yazıyor: 8 geçiş / 103-90-106-97-95-97-95-93 → 776 adım; bozuk aralıkta belgeye dokunulmuyor. Ölçüm: yeni legacySegmentSteps testleri + tam paket 3494 test, build temiz, git diff --check temiz.
- VOTEX 0.4.452 Windows setup üretildi.

## 0.4.449 — 2 Kasım 2026

### Yön ve mesafe: eksen ölçeği kalibrasyondan

- Hedef menzili 1 m kaydırma kalibrasyonunun eksen ölçeğiyle metreye çevriliyor; Δx ve Δy ayrı bölünüyor (tek çarpan eğik menzili bozuyordu: 3 m + 4 m → 4,82 m yerine 5,00 m). Birim kanıtı varsa birim kazanır, ikisi de yoksa metin 'birim' der.
- Ölçüm: targetRange + positionCalibration (modül + CLI) + magCalibration → 4 dosya / 64 test geçti, vite build temiz.
- VOTEX 0.4.449 Windows setup üretildi.

## 0.4.448 — 1 Kasım 2026

### GLOBAL 3D ikili cerceve cozucusu

- Cihazin 14 baytlik ikili cercevesi cozuluyor; kanit yoksa metin yolu korunuyor.
- VOTEX 0.4.448 Windows setup üretildi.

## 0.4.447 — 1 Kasım 2026

### Dilim birleştirme ve tekrar rozeti

- Aynı ayak izi komşu dilimlerde tek nesne sayılır; yapı sayısı ve vekil z dilim sayısından bağımsız. Çiplerde ×N tekrar rozeti.
- VOTEX 0.4.447 Windows setup üretildi.

## 0.4.446 — 1 Kasım 2026

### Dilim birleştirme ve tekrar rozeti

- Aynı ayak izi komşu dilimlerde tek nesne sayılır; yapı sayısı ve vekil z dilim sayısından bağımsız. Çiplerde ×N tekrar rozeti.
- VOTEX 0.4.446 Windows setup üretildi.

## 0.4.445 — 31 Ekim 2026

### CANLI 3D gizli havuz sebebi

- Harita sahnedeyken konumsuz kaydin aday havuzu gizli kaliyordu ve sebep yazilmiyordu. Artik 2B notu sunu soyler: aday havuz gizli, sahnede harita var, havuz icin Oynat. Havuzun kendisi replay sahnesinde kurulur (degismedi). cumle livePool tek kaynaktan.
- VOTEX 0.4.445 Windows setup üretildi.

## 0.4.444 — 31 Ekim 2026

### CANLI 3D aday havuz deneme paketi

- Konum reddedilen kayitlarda #10 lidar x #12 tarama aday havuzu, tek cekim karti, seri oynatma ve 12 kanal monitoruyle deneme paketi. Esik/depth kurali degismedi.
- VOTEX 0.4.444 Windows setup üretildi.

## 0.4.443 — 31 Ekim 2026

### CANLI 3D aday havuz

- Konum reddedilen kayıtlarda cihaz eksenlerinden (#10 lidar × #12 tarama) aday havuz kuruldu: ana kutu + ölçü sırası küçük havuzları + mavi aday dolgu, metal varsa kırmızı gövde. Künye her yerde aday yazar, eşik/depth kuralı değişmedi.
- VOTEX 0.4.443 Windows setup üretildi.

## 0.4.442 — 31 Ekim 2026

### CANLI 3D tek çekim kartı

- CANLI 3D sağ panele tek çekim kartı eklendi: kayıt/canlışot |B| özeti ve göreli istikamet, konum uydurmadan. Biriken çalışma kopyası değişiklikleri 0.4.442 paketlerine alındı.
- VOTEX 0.4.442 Windows setup üretildi.

## 0.4.441 — 30 Ekim 2026

### Konumsuz kayıtta Oynat açılır

- Konum kapısı reddedilen kayıtlarda nokta üretilmediği için Oynat düğmesi hiç açılmıyordu. Oynatma sayacı seri ölçümlerinden kuruluyor: düğmeler açılıyor, tek hat kare kare uzuyor, sayaç ölçüm yazıyor. Konum uydurma yok.
- VOTEX 0.4.441 Windows setup üretildi.

## 0.4.440 — 30 Ekim 2026

### Kimlik testinde adım seçimi

- Canlı kimlik testi artık adım seçimli koşuyor: Duruş kilitli taban, koşu yalnız seçili adımlarla kuruluyor, seçim koşarken kilitli. Tek Z koşusu manyetik yazar eksen yazmaz; seçilmeyen adım ölçülemeyen sayılır.
- VOTEX 0.4.440 Windows setup üretildi.

## 0.4.439 — 30 Ekim 2026

### Elle kimlik adımı ve sınırsız bağlantı

- Kimlik testi artık süreyle kapanmıyor: adım yalnız Adımı bitir / Bitir ve ölç ile ilerler
- Bağlantı kopunca yeniden deneme sayısı sınırsız; yalnız elle kesme durdurur (5 denemede bırakma kapısı kalktı)
- Eksen baskınlık eşiği ölçülen bantla 1,25x ten 1,28x e kalibre edildi
- 4 klasik şerit testi Prob-Radar varsayılanında GRID kipini açık seçiyor
- VOTEX 0.4.439 Windows setup üretildi.

## 0.4.438 — 30 Ekim 2026

### CANLI 3D sekmesine 12 kanal teşhis monitörü ve vektör normları eklendi

- 3D Canlı sekmesine 12 kanal anlık teşhis monitörü eklendi (ui/live/channelMonitor.js): anlık değer, min/max aralığı, sıfırlama (tare) delta farkı, dinamik seviye çubuğu ve ani sıçrama (spike) uyarısı.
- Türetilen 3 vektör normu rozeti eklendi: |#2,#3| eğim/yerçekimi normu (~1000 LSB, 1g yerçekimi / pitch-roll açısı), |#4-#6| manyetik anomali şiddeti ve |#7-#9| yön/pusula normu (~247 LSB).
- Operatör kontrolleri: Tare (sıfırlama), Dondur (pause) ve Min/Max sıfırlama düğmeleri bağlandı.
- Testler: channelMonitor unit testleri eklendi, tam JS test paketi (239 dosya / 3306 test) ve cargo check doğrulandı.
- VOTEX 0.4.438 Windows setup üretildi.

## 0.4.437 — 29 Ekim 2026

### CSV'de sayı değil vekil z-skoru karşılaştırılabilir

- Yoğunluk normalizasyonu ölçüldü: 3×3 yumuşatma + işaret kapısı DENENDİ ve KALDIRILDI (real 38→6, geometri oranı 24,6×→78–100×; küçük gerçek yapıları siler). Vekil (surrogate) yaklaşımı eklendi (ui/viewer/csvDensityNorm.js): aynı koordinat, Data 5 kez karıştırılıp z=(real−ortalama)/sd ölçülür. 3 gerçek .dat: real z 6,4 · 8,6 · 3,2 (ort. 6,0) · rastgele konum z 5,1 · 4 · 4 (ort. 4,4). Sonuç: z SİNYAL VARLIĞI için karşılaştırılabilir; yapı SAYISI hâlâ geometrinin fonksiyonu (ham 38 vs 933) — 'şu dosyada daha çok yapı' kanıt değil. Rapor: reports/csv-vs-canli/dat-kontrolleri.md.
- VOTEX 0.4.437 Windows setup üretildi.

## 0.4.436 — 29 Ekim 2026

### Gerçek .dat dosyalarında CSV bulguları sınandı

- Üç gerçek .dat dosyası (16 386 nokta / 128×128 ızgara) aynı motorla dört varyantta koştu: real 38 · Data karıştırılmış 10 (3,8× sinyal katkısı VAR) · rastgele konum 933 (24,6×) · koordinat satırları karışık 720. Yani sinyal tespitlere katkı veriyor ama YAPI SAYISI ızgara/IDW geometrisinin fonksiyonu — 'şu dosyada daha çok yapı var' karşılaştırması kanıt değil. Araç: scripts/csvDatCompare.test.js (opt-in), rapor: reports/csv-vs-canli/dat-kontrolleri.md, kural AGENTS.md.
- VOTEX 0.4.436 Windows setup üretildi.

## 0.4.435 — 29 Ekim 2026

### CSV ile canlı hat aynı kayıtta ölçüldü

- Aynı 4 gerçek cihaz kaydı iki hattan geçirildi (scripts/liveCsvCompare.test.js, opt-in): CSV 'pair' konumu 24 yapı bulurken aynı koordinatta KARIŞTIRILMIŞ |B| 25, RASTGELE konum 82, satır sırası 99 üretti; canlı hat 0 (3/4 kayıtta konum kapısı durdu, geçen kayıtta 3 255 nokta 4 hücreye çöküyor). Yani CSV'nin bulgu sayısı sinyal değil geometri/IDW artefaktı — eşik değil kanıt farkı. Rapor: reports/csv-vs-canli/latest.md; kural AGENTS.md'de. Test: tam JS paketi 238 dosya / 3 285 test.
- VOTEX 0.4.435 Windows setup üretildi.

## 0.4.434 — 29 Ekim 2026

### Kimlik adım kayıtları diyalogsuz yazılıyor

- 💾 Adım kayıtları artık sabit klasöre (veri kökü/identity) doğrudan yazıyor — native kaydetme diyaloğu kapatılınca ölçüm kaybolmuyor (1 m koşumunun dosyası bu yüzden hiç oluşmamıştı). Panel yazılan TAM yolu basıyor; boş/bozuk ve adımsız içerik yazımdan önce reddediliyor. Test: identity_export (5) + liveIdentityWiring (12) + tam JS paketi 237 dosya/3 284 test.
- VOTEX 0.4.434 Windows setup üretildi.

## 0.4.433 — 29 Ekim 2026

### Konum sütunu: bilinen mesafeyle ölçüm

- Konum eşlemesi artık profilden değil ÖLÇÜMDEN gelir: kimlik koşumunun 1 m'lik kaydırma pencereleri (stance gürültü tabanı, shift_x/shift_y uçları) karşılaştırılıp sütun ve birim/metre ölçülüyor; eksenler ayrışmazsa eşleme yazılmıyor. Panel sonuç satırında 'konum ölçüldü: X ← #k · Y ← #m' basılıyor, CLI --apply ile shared/positionCalibration.json yazılıyor. Ölçüm (4 gerçek kayıt): bu makinede konum kanalı yok — |#2/#3| çiftinin büyüklüğü dört kayıtta da sabit (CV %0,2–12,9), yani çift uzamıyor, dönüyor (yerçekimi bileşenleri); 13:33 kaydını 'konumlu' sayan eski yorum yanlıştı (menzil küçük olduğu için kapı ateşlenmemişti).
- VOTEX 0.4.433 Windows setup üretildi.

## 0.4.432 — 29 Ekim 2026

### Canlı kayıt: önceki kaydı yükleme ve HİBRİT dışa aktarımı

- Son kaydı yükle artık 0 baytlık dosyaya düşmüyor: hedef kuralı boş kaydı atlayıp en yeni dolu kaydı seçiyor, liste boş dosyayı '· boş' diye işaretliyor ve atlanan dosya nota yazılıyor. Canlı ölçüm/yüklü kayıt artık HİBRİT sekmesinin istediği iki dosyaya yazılıyor: x,y,|B| satırlı .dat ve 2B harita PNG (tek dönüşüm ui/live/acquisitionExport.js, 3 nokta/aynı konum kapısı, konum reddinde sebep panelde). Gerçek kayıtla ölçüldü: 3255 satır .dat -> 1401 füzyon hücresi.
- VOTEX 0.4.432 Windows setup üretildi.

## 0.4.431 — 29 Ekim 2026

### Eksen koşumu: işaret/sayı tutarlılığı ve boş bant

- 8 adımlı gerçek koşum eksen ayrımı üretmedi (X 1,01x · Y 0,99x · Z 0,56x, en güçlü sütun üç pencerede de #5) ve bant boş çıktı; eşik 1,25x DEĞİŞMEDİ, ölçüm rapora yazıldı. Panel satırında işaret ve sayı artık aynı sütundan (kazanan) okunuyor; bitişik sütun notu tekrar koşum reçetesini yazıyor. Kalibrasyon CLI'ı --band ile panelin yazdığı banttan da çalışıyor.
- VOTEX 0.4.431 Windows setup üretildi.

## 0.4.430 — 29 Ekim 2026

### Eksen baskınlık eşiği ölçüm aracı

- Eksen eşiği artık ölçümle konur: kendi/sızma bandı, panelde ölçülen oran + öneri satırı, adım kayıtlarını JSON yazan düğme ve npm run axis:calibrate --apply. Bant boşsa eşik yazılmaz; 1,25× ölçülmedi (cihazda eksenli koşum yok).
- VOTEX 0.4.430 Windows setup üretildi.

## 0.4.429 — 29 Ekim 2026

### Kimlik testi: eksenli protokol

- Beş adımlı cihaz kimlik testi eksen ayrımı yapacak şekilde yeniden düzenlendi: mıknatıs X/Y/Z ayrı adımlar, kaydırma X/Y ayrı adımlar (8 adım, 113 s). Eksenler ayrışmazsa kimlik kalır, eksen yazılmaz ve not sebebi söyler.
- Ölçüm: gerçek koşumda tek mıknatıs penceresi 10 bitişik sütunu birlikte oynattığı için Bx/By/Bz atanamıyordu; dik iki kaydırma Konum X/Y sırasını verir. Eşik 1,25x henüz kalibre edilmedi.
- VOTEX 0.4.429 Windows setup üretildi.

## 0.4.428 — 29 Ekim 2026

### |B| tek hat kart başlığı

- Konumsuz kayıtta 2B kartın alt başlığı ve ekran okuyucu etiketi artık görünümü doğru anlatıyor: "|B| tek hat · ölçüm sırası" ("üstten · imleç son ölçüm" ne üstten harita ne imleç var). Metin tek kaynaktan (LIVE_SERIES_SUB).
- Ölçüm: kurulu 0.4.427'de aynı kayıt 2 922 ölçüm · 2.4–1892 nT ile tek hat olarak çizildi, alt başlık eski cümlede kalmıştı.
- VOTEX 0.4.428 Windows setup üretildi.

## 0.4.427 — 29 Ekim 2026

### Konum yoksa |B| tek hattı

- Konum kapısı bir kaydı reddettiğinde 2B kart artık boş kalmıyor: ölçülen |B| ölçüm sırasıyla tek hat olarak çiziliyor; renk, sayılar ve ölçüm çubuğu aynı signedScale'ten geliyor. Nokta/konum UYDURULMUYOR — yatay eksen ölçüm sırasıdır.
- Künye sebebi yazıyor: 'konum yok — |B| tek hat (N ölçüm · min–max nT) · yatay eksen ölçüm sırası, konum değil'; tek örnek varsa çizgi çizilmez. Ölçüm: gerçek kayıt 2 922 örnek · 119–1626 nT (ikinci kayıt 1 398 · 50.2–1021 nT), nokta 0.
- VOTEX 0.4.427 Windows setup üretildi.

## 0.4.426 — 29 Ekim 2026

### Oynatma durum satırı konum reddini yazar

- Konum kaynağı reddedildiğinde oynatma durum satırı artık "ölçüm noktası okunamadı" demiyor: dosya · boyut · kısa sebep yazıyor ("konum yok — çift eğim/yönelim (CV %5,42 · salınım 13,05 m)"); uzun gerekçe alttaki künyede kalıyor.
- Sebep tek kaynaktan (positionSource kısa biçimi) gelir ve kaydın künyesinde taşınır; panel kendi cümlesini kurmuyor. Ölçüm: kurulu 0.4.425'te beş gerçek kaydın hepsi bu yüzden 0 nokta veriyordu, durum satırı ile künye çelişiyordu.
- VOTEX 0.4.426 Windows setup üretildi.

## 0.4.425 — 29 Ekim 2026

### Ölçüm çubuğu ve sıfır yeşil renk rampası

- Canlı 2B haritanın sol kenarına ölçüm çubuğu eklendi: 21 sayı, sıfır çizgisi, verinin kendi min..max ölçeği; çubuk, harita ve kutup kipi aynı renk fonksiyonunu (hybrid/signedScale) okur.
- Renk rampası tek kaynak: mavi → camgöbeği → YEŞİL (0) → sarı → kırmızı; nötr alan artık kırmızı değil yeşil, ölçüm yoksa çubuk çizilmez ve sebep yazılır.
- 0.4.424 paketlemesi release derlemesinde düştüğü için aynı içerik yeniden paketlendi; ölçüm: çubuk 58 × 419 px, 21 sayı (üst 1.714 / alt −7.286), sıfır %80,96, taşma yok.
- VOTEX 0.4.425 Windows setup üretildi.

## 0.4.424 — 28 Ekim 2026

### Ölçüm çubuğu: sıfır yeşil, tek kaynak renk skalası

- Canlı 2B haritanın sol kenarına ölçüm çubuğu eklendi: 21 sayı, sıfır çizgisi, verinin kendi min..max ölçeği.
- Renk rampası tek kaynak (hybrid/signedScale): mavi → camgöbeği → YEŞİL (0) → sarı → kırmızı; nötr alan artık kırmızı değil yeşil.
- Çubuk, 2B harita ve kutup kipi aynı ölçeği okur; ölçüm yoksa çubuk çizilmez, sebep yazılır.
- Ölçüm: 58 × 419 px çubuk, 21 sayı (üst 1.714 / alt −7.286), sıfır %80,96, taşma yok; testler 225 dosya / 3147 test geçti.
- VOTEX 0.4.424 Windows setup ÜRETİLEMEDİ: paketleme adımı release derlemesinde düştü; aynı içerik 0.4.425'te paketlendi.

## 0.4.423 — 28 Ekim 2026

### Canlı yön oku gerçek baş ölçümüne bağlandı; kanıt yoksa çizilmiyor

- Canlı ok artık #2/#3 açısı değil, yerçekimi + manyetik üçlüden eğim telafili GERÇEK baş (atan2(mag·yh, mag·xh)). Kapı ÖLÇER: manyetik kanalın DC bileşeni (|ort|/SD >= 3), geçerli yerçekimi referansı (|acc| CV <= %15) ve en az 12 örnek; kanıt yoksa 3B iğne ve 2B ok çizilmez, künye ölçülen sebebi yazar. Arşivdeki 10 dolu kayıtta manyetik kanal sıfır ortalamalı (oran 0,029-0,14) ve adlandırılmış ivme üçlüsü yok, yani ok bu veriyle çizilmiyor - veri o yönü taşımıyor.
- VOTEX 0.4.423 Windows setup üretildi.

## 0.4.422 — 28 Ekim 2026

### Canlı yön oku artık konum yönü ve kanıtsız çizilmiyor

- Canlı 3B iğne ile 2B harita oku, #2/#3 konum olduğu için 'konum yönü · çerçeve orijinine göre' diye etiketleniyor; tarama boyunca yön 45°'den az değişiyorsa (ölçülen 12 kayıtta 1-27°) ok hiç çizilmiyor ve künye ölçülen yayılımı sebep olarak yazıyor. 3B ve 2B aynı kararı tek modülden okuyor.
- VOTEX 0.4.422 Windows setup üretildi.

## 0.4.421 — 28 Ekim 2026

### Canlı 3B etiket kalabalığı

- Etiket yalnız SEÇİLİ satıra basılır; seçim yokken sahne yazısızdır (her metale plaka basmak haritayı kapatıyordu).
- 0,6 m altındaki gövde seçilse de etiket taşımaz (0,1 × 0,2 m metale 2,20 m plaka basılmaz); ölçüsü okunamayan gövde de etiketsiz — kimlik listede ve seçim vurgusunda.
- Ölçüm: gerçek kayıt 2 922 nokta / 34 metal · 0.4.420'de 34 etiket, 6 235 etiket pikseli (%0,39), 235 bileşen.
- VOTEX 0.4.421 Windows setup üretildi.

## 0.4.420 — 28 Ekim 2026

### CANLI 3D yüzeyi yeşil ve yarı saydam; bulunan yapılar etiketli

- CANLI 3D'nin manyetik yüzeyi artık YEŞİL ve daha saydam: opaklık 0,42 ve derinlik yazımı kapalı, böylece altında duran analiz gövdeleri görünür. Renk hâlâ ÖLÇÜLEN değerden türer (koyu→açık yeşil), düşük alan mavisi korunur; HİBRİT'in manyetik yüzeyi değişmedi (varsayılan palet aynı).
- Bulunan her yapı gövdesinin ÜSTÜNE etiket kondu: tür + YALNIZ ölçülmüş derinlik ('ODA · 2.6 m'), kanıtı yetmeyen tünel 'KORİDOR ADAYI', host'suz kırmızı 'BAĞIMSIZ KIRMIZI ANOMALİ'. Sözcükler tek kaynaktan (objectSummary.objectSceneLabel); etiket gövdenin çocuğudur, seçim indeksleri kaymaz, uzun etiket sahne açıklığının yarısıyla sınırlanır. Tuval yoksa etiket atlanır ve sebep yazılır.
- Ölçüm (vite + gerçek DOM + three): yüzey opacity 0,42 · depthWrite false · palette green, 16/16 dolu vertex yeşil baskın; 3 gövde → 3 etiket (ODA · 2.6 m · TÜNEL · 3.4 m · METAL), etiket 0,4 m yüksekliğinde ve gövdenin üstünde. Testler: gridRender +3, liveScene +2, objectSummary +4; tam paket 219 dosya / 3061 test, build temiz.
- VOTEX 0.4.420 Windows setup üretildi.

## 0.4.419 — 28 Ekim 2026

### 2B haritaya pusula cetveli ve ölçek çubuğu

- 2B saha haritasının çevresine cetvel eklendi: 15°'de bir tik, 45°'de bir derece, K üstte · D sağda · G altta · B solda. Açı kuralı haritadaki yön okuyla AYNI (0° = D, haritanın sağı); ikinci bir açı kuralı yazılmadı. Tiksler harita karesinin DIŞINA bakar, veri örtülmez.
- Ölçek çubuğu ÖLÇÜLEN çerçeveden türer (10 m kare → 2 m / 64 px); çerçeve yoksa çubuk çizilmez ve künye sebebi yazar. Cihaz manyetik kuzey ölçmediği için künye her zaman 'pusula kuzeyi değil' der: K haritanın üstünü gösterir. Kutup kipinde cetvel künyesi temizlenir.
- Ölçüm (gerçek tarayıcı, canlı panel): tuval 376×400 bitmap ~199×212 CSS; harf ~8,5 px, derece ~6,9 px; sekiz etiketin tamamı harita karesinin dışında ve tuval içinde, dört kenarda da mürekkep var; künye 'cetvel: K üstte · 0° = D (haritanın sağı) · ölçek 2 m · pusula kuzeyi değil'. Testler: planCompass 14, livePlanView +3 (gerçek çizim çağrıları), livePanel bağlantısı.
- VOTEX 0.4.419 Windows setup üretildi.

## 0.4.418 — 28 Ekim 2026

### Durdurulan oynatmada yön oku künyeyle aynı kareyi anlatır

- 2B saha haritası künyesini artık ÇİZİLEN yüzeyin nokta listesinden yazar (liveSurface.points); oynatma ⏹ ile durdurulunca künye kaydın son noktasını yazmıyor — ok, imleç, iz ve künye aynı kareden doğuyor.
- Ölçüm: 0.4.417 kurulu pakette 2. karede durdurulunca künye 'x 0.0 · y 9.0 m' derken ok eski karede (45°) kalıyordu, hatta ok haritanın dışına düşüyordu; yeni test bunu kilitliyor (düzeltme geri alınınca test düşüyor).
- Tam JS paketi 218 dosya / 3035 test geçti, build temiz, git diff --check temiz; Rust'a dokunulmadı.
- VOTEX 0.4.418 Windows setup üretildi.

## 0.4.417 — 28 Ekim 2026

### 2B saha haritası yön oku

- CANLI 3D'nin sağ panelindeki 2B saha haritası ölçülen istikameti artık ok olarak gösteriyor; ok 3B iğnenin AYNI ölçümünden doğuyor (açı ikinci kez hesaplanmıyor) ve haritanın kendi izdüşümüyle yerleşiyor — kare olmayan çerçevede harita gerilirken ok da aynı oranda geriliyor, kenara varan ok kırpılmıyor yön boyunca kısalıyor.
- Veri zayıfsa ok ÇİZİLMEZ ve künye sebebi yazar: 'yön oku yok — #2/#3 yön taşımıyor (sıfır)'. Ölçüm yok, çerçeve yok, gösterim uzunluğu yok ya da istikamet harita düzlemine dikse de ok uydurulmaz; facing hiç verilmezse künye yön satırı yazmaz.
- Ölçüm: gerçek tarayıcıda güçlü veride ok 111 piksel tam rgb(255,210,63) (model 160,80 → 229,126), künye 'yön oku 53° · prob çerçevesi'; zayıf veride 0 piksel. Testler: livePlanMap +9, livePlanView +3 (gerçek tuval), tam JS paketi 218 dosya / 3 034 test, build ve git diff --check temiz.
- VOTEX 0.4.417 Windows setup üretildi.

## 0.4.416 — 27 Ekim 2026

### Bağlantı başarısı kanıt ister

- Bağlantı sonucu TEK kuraldan okunur (ui/device/linkOutcome.js -> readLinkOutcome): başarı yalnız connected === true kanıtıyla yazılır; BLE hatası trace.error'dan, seri hatası lastError'dan okunur, sebep yoksa "sebep bildirilmedi" denir — sebep uydurulmaz.
- Yanıltıcı durum satırı düzeltildi (0.4.415 kurulu uygulamada ölçülmüştü): cihaz yokken Bağlan basıldığında ekran "Bağlandı — <id>" yazarken sağlık satırı "Bağlı değil" diyordu. Artık "Cihaz bağlantısı: <gerçek sebep>" yazılır; elle bağlanma ve otomatik yeniden bağlanma aynı kuralı okur ve kanıtsız bağlantıda veri dinleyicisi kurulmaz.
- Ölçüm: linkOutcome 11 test + linkWiring 29 test (iki yol + "Bağlandı" satırının kanıttan sonra gelmesi), tam JS paketi 210 dosya / 2928 test, npm run build temiz; canlı DOM (vite 1420, sahte köprü, gerçek panel): başarısız BLE -> "Cihaz bağlantısı: Bluetooth adaptörü bulunamadı" + "Bağlı değil" (Bağlandı iddiası yok), başarılı BLE -> "Bağlandı — PROTON · 1 bildirim kanalı" + "Bağlı · henüz veri yok (1.5 sn)".
- VOTEX 0.4.416 Windows setup üretildi.

## 0.4.415 — 27 Ekim 2026

### Canlı sinyal hattı: anomali skoru, eğim ve ölçek durumu CANLI 3D panelinde

- Cihaz akışı Rust canlı sinyal hattına bağlandı: gelen 12 sütunlu satırlar yeni arayüz kapısından (ui/device/magSignal.js) 250 ms'de bir gönderilir ve CANLI 3D panelinde canlı akış satırının hemen altında (live-mag-signal) skor, |B|, eğim, taban/ölçek ve örnek sayısı olarak görünür.
- Ölçüm Rust'ta (src-tauri/src/mag_signal.rs + mag_signal_push / mag_signal_reset komutları): pitch/roll eğimi, yerçekimine hizalı çözümleme (düşey/yatay), koşan medyan taban ve MAD ölçeği (tek sıçramalı seride IQR yedeği) ile 0-100 GÖRECE anomali skoru. Pencere dolmadan ve ölçek yoksa (sigma=0) skor YAZILMAZ; sayı uydurulmaz.
- Ölçülmüş sınır: |B| eğimle DÜZELTİLMEZ (büyüklük dönmeye kapalıdır; karşılığı düşey/yatay ayrıştırmadır) ve asıl giderilebilen artefakt pas seviye kaymasıdır - taban sıfırlama yeni pas/oturum başına bağlandı. Oynatmada canlı sinyal ölçülmez ve satır bunu söyler; köprü yoksa yalnız masaüstü uygulamasında ölçüldüğü yazılır.
- Genişlik uyuşmazlığı arayüzde 'sözleşme dışı' olarak, bozuk 12 sütunlu satır Rust'ta 'kırpılmış satır' olarak AYRI sayılır; okunamayan hücre sıfır yazılmaz. Ölçüm: magSignal 20 + bağlantı 6 test (JS-Rust komut adları birlikte kilitli), mag_signal 18 Rust testi, tam JS paketi 209 dosya / 2916 test; canlı DOM ölçümünde tam satır 438 px'te tek satır, kırpma yok.
- Bu sürüm ayrıca cihaz kayıtları için manyetik akış analiz aracını içerir (scripts/magnetic_stream_analysis.py, npm run magnetic:analyze): eksik/kırpılmış satır ayıklama, eğim, seviye tabanı çıkarımı ve sıçrama işaretleme; |B|'nin dönmeye kapalı olduğu kanıtlanır ve gerçek kayıtlarda taban çıkarımının sağlam sd azalması %23,5-54,0 ölçülür. Rapor: reports/manyetik-analiz/latest.md
- VOTEX 0.4.415 Windows setup üretildi.

## 0.4.414 — 27 Ekim 2026

### Küre taramasında boşluk (negatif) yönü de raporlanır

- Küre yön göstergesi artık TEPE (pozitif · metal) yanında ÇUKUR (negatif · boşluk) istikametini ayrı satırda yazar; iki uç tek modelden (extremeDirection ±1) ve AYNI kanıt kapılarından geçer (kontrast > 0, kontrast/kalan gürültü ≥ 2×, R² ≥ 0,50).
- Boşluk satırı ölçülen çukur değerini sıfıra göre söyler (sıfırın altında / tam sıfır / sıfırın üstünde · negatif alan ölçülmedi); sıfıra yakın diye sayısal eşik KONMADI. Ölçü anomali sütunudur (Data → magnetic), X/Y/Z yalnız yön vektörüdür ve hiçbir yerde ölçü sayılmaz.
- Ölçüldü (em3dik.dat · 16 386 yön · 6 485 negatif / 9 901 pozitif): tepe yatay 327° / düşey −42° (kontrast 804 · 2,9×) · BOŞLUK yatay 167° / düşey −25° · çukur ortalaması −592 nT (sıfırın altında) · 2,4×; yarı örnekler 170°/−24° (2,7×) ve 152°/−25° (2,2×), ölçüler karıştırılınca reddedilir.
- Sınır: iki uç tam karşıt değil (yatay fark 160°, düşey 17°) — boşluk yönü tepenin tersi diye türetilemez, ayrı ölçülür; etiket olmadığı için sahadan doğrulanmadı. Test: directionFinding 16 (11 → 16), tam JS paketi 207 dosya / 2 890 test.
- VOTEX 0.4.414 Windows setup üretildi.

## 0.4.413 — 27 Ekim 2026

### Negatif veri mavi, pozitif kirmizi

- Motorun tespit kaydi artik olculen kutuplulugu tasiyor (det.sign: -1 dusuk/negatif bolge, +1 yuksek tepe) ve govde rengi TEK kuraldan okunuyor: structureMeshes.detectionBodyColor -> negatif MAVI (0x1f5eff), pozitif KIRMIZI (0xff4444); imzasiz eski kayitta renk uydurulmaz, tur rengi kalir. Canli 3D (liveScene.showLiveStructures) ve HIBRIT 3B (unifiedAnalysis.drawStructures) ayni kurali kullanir; boylece ayni turdeki (or. tunel) negatif bolge mavi, pozitif tepe kirmizi cizilir.
- VOTEX 0.4.413 Windows setup üretildi.

## 0.4.412 — 27 Ekim 2026

### Kutup kipinde 3B kart kapanır

- 2B haritada Kutup kipi secilince sag paneldeki 3B onizleme kapanir: yuzey metre cercevesinde (x/y) kurulur, kutup eksenleri derece ve nT'dir; ikisini ayni sahnede gostermek nT->metre uydurma olcek isterdi. Cizim durur, tuval gizlenir, 3B kontrolleri pasiflesir ve sebep kartta yazilir (tek kaynak livePolar.POLAR_SCENE_OFF_NOTE); Metre kipine donuste ayni gorunum kaldigi yerden surer.
- VOTEX 0.4.412 Windows setup üretildi.

## 0.4.411 — 27 Ekim 2026

### 2B haritada kutup (yon) kipi

- 2B harita kartina Metre | Kutup secimi eklendi: kutup kipinde #2/#3 yer koordinati degil YON olarak okunur (aci = atan2(#3,#2), yaricap = olculen |B|); karar tek yerde ui/live/livePolar.js, cizim renderLivePolar, kip setPlanMode. Olculdu (27 Ekim iki kayit, uygulamanin kendi nokta hatti): metre kipinde cerceve 7,52x8,81 / 10,59x13,15 m ve 'iz' 604 / 1401 m (4 dakikada yurumez); kutup kipinde yon 8-70 / 354-71 derece (3-4/12 dilim), yaricap |B| 3-1316 / 2-1892 nT. Kutup daha az gurultulu degil (5 cm kutu sd p50 69/79 nT, 2 derece dilim 176/255 nT) - yalniz durust eksen. Varsayilan Metre kalir.
- VOTEX 0.4.411 Windows setup üretildi.

## 0.4.410 — 27 Ekim 2026

### Küre yön taramasından hedef istikameti

- Küre biçimli yön taraması (16 386 yön, |r| sabit 300) artık CSV VERİ sekmesinde hedef istikametini yazıyor: yatay 327° / düşey -42° (prob çerçevesi). Açı yalnız kanıt kapıları geçilirse yazılır: yön sayısı >= 60, yarıçap yayılımı <= %25, R2 >= 0.50, tepe kontrastı / kalan gürültü >= 2x; aksi halde gösterge susar ve sebebi ölçülen sayılarla söyler. Modeldeki doğrusal bağımlılık (küre üzerinde nx2+ny2+nz2=1) izsiz bazla giderildi; Number(null)=0 tuzağı kapalı.
- VOTEX 0.4.410 Windows setup üretildi.

## 0.4.409 — 27 Ekim 2026

### Derinlik etiketi dürüstleşti: "ölçülen" yerine "tahmini"

- Cihaz verisinde z yok (8 kayıt · 14 605 çerçeve: konum yalnız #2 X / #3 Y); boşluk kartı derinliği analyzeDepth modelinin tahmini olduğu için satır "tahmini derinlik" yazıyor, hükümler TAHMİN BANDINDA / TAHMİNDEN SIĞ / TAHMİNDEN DERİN, kart notu "cihaz z göndermiyor" diyor ve alan adları estimatedDepth* oldu.
- VOTEX 0.4.409 Windows setup üretildi.

## 0.4.408 — 27 Ekim 2026

### CANLI 3D: boşluk işaretleri sağ panel 2B haritasında — mavi yalnız veriyle desteklenene

- Operatörün elle koyduğu boşluk işaretleri sağ paneldeki 2B haritada da görünür; yerleştirme imleç/iz ile aynı izdüşümden gelir (ikinci kural yok, işaret hücre oranından metreye çevrilir), mavi renk yalnız cihaz verisinde düşüş ölçülen işarete çizilir (karar tek yerden: liveVoidEvidence hükmü) ve mavi tek kaynaktır (lowField.LOW_FIELD_RGB; 3B gövde de oradan türetilir). Künye işaret sayısını ve kaçının mavi olduğunu yazar; eşik ölçülmediyse mavi iddiası yazılmaz. Ölçüldü: gerçek tarayıcıda destekli işaret diskinde 348 mavi piksel / 4 904 değişen piksel, desteksiz işarette kesikli halka çizildiği hâlde 0 mavi; tam paket 201 dosya / 2 846 test, build ve diff-check temiz.
- VOTEX 0.4.408 Windows setup üretildi.

## 0.4.407 — 26 Ekim 2026

### Bosluk isaretinin derinligi olculur

- CANLI 3D'de bosluk isaretinin derinligi artik cihaz verisinden olculur: ayni alandaki en buyuk bitisik dusuk toplulugun analyzeDepth derinlikleri medyan + en sig-en derin bant olarak yazilir, girilen derinlik bu bantla karsilastirilir (bant icinde / olcumden sig / olcumden derin).
- Derinlik olculmediyse sayi uydurulmaz: satir 'olculen derinlik yok - Analiz derinligi olcer' yazar, girilen deger olcum gibi gosterilmez; kanit onbellegi depthGrid sayisini anahtara katar ve analiz sonunda kart tazelenir. Olcum: liveVoidEvidence 14 + liveVoidDraw 17 + livePanel 61 test; tam paket 200 dosya / 2835 test; build ve git diff --check temiz.
- VOTEX 0.4.407 Windows setup üretildi.

## 0.4.406 — 26 Ekim 2026

### Bosluk isareti cihaz verisiyle karsilastirilir

- CANLI 3D'de elle konulan bosluk isareti artik bir SORGUDUR: isaretin icine dusen OLCULMUS hucreler cihazin kendi dusuk-alan esigine gore karsilastirilir; kart her isaret icin hucre sayisi, medyan, esik, hukum (veride dusus var / yok / olcum yetersiz / esik olculemedi), olculen alan ve saha koordinatini yazar.
- Hukum VERIYI anlatir: 'veride dusus yok' denir, 'bosluk yok' denmez (sensor goremedigi boslugu yok saymaz). Olculen alan firca degil, en buyuk BITISIK dusuk toplulugun hucre alanidir; esik olculmediyse karsilastirma yapilmaz; isaret hala tespit degildir (analiz listesine/sayaca girmez).
- 3B'de renk kanittan gelir: veriyle desteklenen isaret mavi, desteksiz isaret eski koyu renkte. Olcum: liveVoidEvidence 9 + liveVoidDraw 17 + livePanel 60 test; tam paket 200 dosya / 2829 test; build ve git diff --check temiz; gercek tarayicida 425 px ve 340 px viewport'ta kirpma yok.
- VOTEX 0.4.406 Windows setup üretildi.

## 0.4.405 — 26 Ekim 2026

### Cihaz rol ekraninda olculen alan imzalari

- Her alanin yaninda olculen imza (konum / manyetik / sabit buyukluklu yon vektoru / tanimsiz) gosterilir; olcum yoksa alan adi yazilmaz, sebebi yazilir. Olcum eslesmis satirlardan: >=60 satir, >=4 tekrar hucresi, yalniz basliksiz #1..#12 akis. Siniflandirma tek modulde (ui/device/fieldSignatures.js) - denetim betigi de oradan okuyor.
- VOTEX 0.4.405 Windows setup üretildi.

## 0.4.404 — 26 Ekim 2026

### CANLI 3D'de elle boşluk çizimi

- CANLI 3D'ye 'Boşluk çiz — elle işaret' kartı: 3B sahnede tıklayıp sürükleyerek boşluk işaretlenir; derinlik ve fırça yarıçapı çubuklarla girilir, vuruş bazında Geri Al ve Temizle vardır.
- İşaret TESPİT DEĞİLDİR: analiz listesine/sayaçlara girmez, kart ve satır 'operatör işareti' der; derinlik 'girilen' olarak yazılır (cihaz derinliği ölçmez). Konum hücre uzayında saklanır, çerçeve büyüyünce yüzeyde aynı yerde kalır.
- Ölçülen kusur düzeltildi: kart yalnız bağlanışta basıldığı için veri gelince düğme pasif kalıyor, işaret katmanı sahneyle eşitlenmiyordu ('3B'de görmüyorum'); artık her turdan sonra tazelenir. Yeni kayıt yüklenince önceki taramanın işaretleri kaldırılır (başka taramanın kanıtı gibi okunmasın).
- Ölçüm: gerçek tarayıcıda 5 işaret → sahnede 5 gövde (y −1,5 ve −4 m, girilen derinlikler), kart 335×222 px; JS paketi 197 dosya / 2 782 test, build + cargo check + git diff --check temiz.
- VOTEX 0.4.404 Windows setup üretildi.

## 0.4.403 — 26 Ekim 2026

### CSV boşluk dilimi kartı

- CSV VERİ sekmesine yatay (x–z) boşluk dilimi kartı: seçili derinlik diliminin plan ısı haritası (ölçüm olmayan hücre delik, boyanmaz), fırçayla boşluk işaretleme, global Geri Al/İleri Al ve oturum kaydı (voidStrokes).
- Ölçüm: gerçek arşiv CSV'sinde (1 953 yeraltı noktası) plan %58 dolu / %42 delik; dilim 3/8'de 243 nokta · 154 hücre (%7); işaretler tespit sayılmaz, birim kanıtı yoksa m² yazılmaz. JS paketi 2 765 test geçti, build temiz.
- VOTEX 0.4.403 Windows setup üretildi.

## 0.4.402 — 26 Ekim 2026

### CANLI 3D 3B önizleme: yan görünüm, dönen kamera ve tur hızı

- CANLI 3D sağ panelinde 2B haritanın altına 3B önizleme kartı eklendi: AYNI sahne ikinci kamerayla çizilir (sahne kopyası yok), etiket sprite’ları çizim sırasında gizlenir ve kadraj canlı grubun ÖLÇÜLEN sınır kutusundan kurulur — kutu yoksa çizim yok, mesafe uydurulmaz.
- Kart iki kipte: Yan görünüm (sabit 22°, yan kesit) ve Dönen kamera (30 sn/tur, sürükleyince durur, bırakınca devam eder); açılış DÖNEN KAMERA, yan görünüm düğmeyle seçilir ve seçilince azimut donar.
- Tur hızı çubuğu: sol 120 sn/tur (yavaş) — sağ 8 sn/tur (hızlı), logaritmik; seçim arayüz belleğinde liveMiniTurnSeconds olarak saklanır, sonraki açılışta çubuk/görünüm/not aynı değerle gelir; bozuk ya da 0 kayıt temizlenip 30 sn/tur uygulanır.
- CANLI 3D açılışı 22° yan görünüm — plan kuralı atlanmadan: sabit açı planın kendi yükselişine yazılır, plan yalnız azimutu ölçer; sabitlenmiş harita yönü korunur ve doluluk teşhisi çalışır (sabit yükselişte hedef altı alarmı kurulmaz, satır yalnız ölçülen sayıyı yazar).
- ÖLÇÜM (gerçek tarayıcı): eğim 22,00°, dönen kamerada 12°/s; hız çubuğu sol uçta 3,5°/s (120 sn/tur), sağ uçta 46,7°/s (8 sn/tur); sayfa yenilemesinden sonra tercih korunuyor; kart 314 px, taşma 0. Testler: liveMiniView 18, livePanel 57, uiMemory 42 — tam paket 194 dosya / 2 727 test; build ve git diff --check temiz.
- VOTEX 0.4.402 Windows setup üretildi.

## 0.4.401 — 26 Ekim 2026

### CANLI 3D 2B harita kartı ve 1 m derinlik cetveli

- CANLI 3D sağ panelinde 2B harita kartı ve hareket imleci: hücreler 3B'de çizilen yüzeyin kendisi, imleç son ölçüm noktası, yeşil iz son 3 m; künye tek satırda son noktanın sahadaki konumunu ve hücre sayısını yazar. Ölçüm yokken imleç çizilmez (uydurma merkez yok), çerçeve okunamazsa noktalar konumlanmaz.
- Derinlik cetveli 1 m kesitli: her metrede çentik ve sayı, 5 m'de kalın çentik. Çok büyük menzilde adım yalnız çentik bütçesi için büyür (1/2/5/10/20/50/100 m), sayı yine ölçülen menzilden gelir.
- Varsayılan kadraj plan kuralında kaldı: hedef %75 dikey doluluğu tutan en yatık açı seçilir. Sabit 'yan' açısı varsayılanı denendi ve geri alındı — planı, sabitlenmiş harita yönünü ve doluluk teşhisini atlıyordu; tam yan görünüm (22°) Yan düğmesinde.
- ÖLÇÜM (gerçek kayıt, 155 688 B / 3 280 nokta, gerçek tarayıcı): kart 314,1 x 314,1 px ve panelin içinde; künye oynatmada 24 ayrı konum yazdı (x 7.2 / y 7.6 m -> x 9.6 / y 4.0 m, 788 hücre); cetvel 15 m menzilde 16 çentik, aralık tam 1 m, yazı 16/16, 3 kalın çentik; varsayılan yükseliş 61,0° ve en büyük |NDC| 0,885 (içerik ekranda). livePlanMap 12 test; tam paket 193 dosya / 2 700 test; build, cargo check ve git diff --check temiz.
- VOTEX 0.4.401 Windows setup üretildi.

## 0.4.400 — 26 Ekim 2026

### CANLI 3D seviyeleme satırı

- CANLI 3D'de seviyeleme satırı artık EKRANDAKİ yüzeyin künyesini yazıyor: canlı yüzeyde o an kaç blok kapandığı, kaçının düzeltildiği ve ölçülen en büyük kayma; oynatmada (ya da cihaz sessizken tutulan kayıt yüzeyinde) kaydın kendi seviyeleme sebebi. Satır her turda tazelenir, bloklar kapandıkça sayı değişir.
- Kanıt yokken sayı uydurulmuyor: örnek yokken satır BOŞ kalır ('0 blok · 0 düzeltme' seviyeleme baktı iddiası olurdu); ilk blok dolmadan 'henüz kanıt yok (N örnek)' yazılır; düzeltme yokken iki sebep ayrı — 'aynı hücre tekrarı yetersiz' (gain ölçülmedi) ile 'kazanç %30 kapısının altında' (kanıt vardı, kapı kapandı). 'En büyük kayma' yalnız ölçülen blok ofsetlerinden gelir; özet taşımıyorsa sayı iddia edilmez.
- Cümle tek kaynakta: ui/live/levelOffsets.js → liveLevelingText; panel metin kurmuyor, kayıt/canlı ayrımını ekrandaki yüzeyin kaynağından (panel.scene.source) okuyor. Ölçüm: levelOffsets 21 test (6 yeni), livePanel 51 (satır canlı ↔ kayıt ayrımı, temizlikte boşalma), tam paket 192 dosya / 2 688 test; build · git diff --check temiz.
- VOTEX 0.4.400 Windows setup üretildi.

## 0.4.399 — 26 Ekim 2026

### CANLI 3D geçiş seviyelemesi

- CANLI 3D'de tarama geçişleri artık ortak tabana seviyeleniyor: canlı akış artımlı seviyeleyici kullanır (blok = 400 örnek; blok dolunca ofset bir kez ölçülüp DONAR, kapanmış nokta sonraki turlarda yer değiştirmez). Ölçüldü (8 gerçek kayıt, aynı 1 cm hücrenin Δi≥100 tekrarı p90): …145804-380 8 blok · 3 düzeltme · ofsetler −347/−353/−349 nT · 391 → 114 nT, hücre 843 → 843; …113624-846 13 blok · 1 düzeltme · 358 → 329 nT; diğer 6 kayıtta kanıt yok → değerler bit-bit aynı. 'Eski veri kaymıyor' ölçüldü: 28 ve 45 turluk akışlarda kapalı blok öneklerinde değişen değer 0.
- Ayar ölçümden seçildi: blok boyu 200/300/350/400/450/500/600 → 209/113/119/114/207/112/310 nT; ortak hücre eşiği 12 kaydı KÖTÜLEŞTİRDİ (358 → 396), 16–20 iyileştirdi, 24 kaymayı kaçırdı → blok 400 · 20 ortak hücre · %30 p90 kapısı. Yarı-bölme ve geri-bakış varyantları ölçüldü ve ALINMADI (düzeltilen blok 3 → 0/1), çapa hücresini 5 cm'ye büyütmek de (114 → 305).
- Gürültü tabanı HAM listeden ölçülür: seviyelenmiş listeden okunduğunda taban 10,3 → 14,1 nT'ye şişiyordu; canlı tur noise özetini hamdan geçiriyor, drawSurface verilen özeti kullanıyor (10,3 → 10,3).
- PANEL: seviyeleme künyesi satırı (kayıtta uygulandı mı, uygulanmadıysa sebebi), durgunluk testi satırı ve saha doğrulaması kutusu (✓ doğrulandı / ✗ reddedildi + etiket özeti) arayüze bağlandı; seçim yokken düğmeler pasif, kayıtlı hüküm aria-pressed ile görünür, sahne temizlenince künye gider.
- Ölçüm: levelOffsets 15 test, liveFeed 17 (seviyelenmiş dilim · ham gürültü · resetFeed seviyeleyiciyi sıfırlar), livePanel 51 (seviyeleme künyesi satırı); tam JS paketi 192 dosya / 2 682 test, build · cargo check (field_labels 10 test) · git diff --check temiz.
- VOTEX 0.4.399 Windows setup üretildi.

## 0.4.398 — 25 Ekim 2026

### CANLI 3D boşluk katmanı, saha etiketleri ve gürültü tabanı

- Boşluk (düşük) bölgeler 3B manyetik yüzeyde mavi taranır: eşik ölçülür (medyan eksi 1,75 çarpı sağlam sigma) ve yalnız eşiğin altındaki hücreler #2f7bff tonuna boyanır; nesne iddiası (liste satırı, 3B gövde) değişmedi.
- Nesne kartı ve analiz listesi satırı, tarama başlangıcına göre ölçülen konumu x/y metre olarak yazar; konum ölçülmemişse alan kurulmaz.
- Boşluk satırına doğrulandı/reddedildi işareti eklendi; kararlar konumuyla field_labels.json dosyasına yazılır ve panel tek satırda kaç doğrulandı, kaç reddedildi ve dosya yolunu özetler.
- Saha raporu doğrulanmış ve reddedilmiş boşlukları konumlarıyla listeler; etiket deposu okunamazsa bölümün eksik olduğunu yazar.
- CANLI 3D kadraj satırının altına oturum gürültü tabanı eklendi (5 cm içinde kalan durakların 1,4826 çarpı MAD medyanı); durgun durak yoksa sayı yazılmaz, sebebi ve cihazı 2-3 sn sabit tutma önerisi yazılır. Ölçüm: 8 gerçek kayıtta 3,5-10,3 nT, 0,0-1,2 ms.
- Ölçülen kusur: aynı geçişte ardışık okuma farkı 4,6-42,6 nT iken aynı yerin sonraki geçişte tekrarı 7,7-1106 nT (4-29 kat). Cihaz geçişler arasında kayıyor; boşluk hedefi birkaç on nT olduğu için geçiş bazında seviyeleme sıradaki adım olarak ölçüm raporuna yazıldı, bu sürümde yapılmadı.
- Tam JS paketi 191 dosya / 2656 test yeşil.
- VOTEX 0.4.398 Windows setup üretildi.

## 0.4.397 — 25 Ekim 2026

### CANLI 3D boşluk: negatif anomali artık mavi çizilir

- Düşük (negatif) yol ulaşılamazdı: clusterSeeds düşükleri de ortalama/σ ölçeğiyle tohumluyordu; metal tepeleri σ'yı şişirdiği için 843 hücrede mean−1,75σ altında 0 hücre kalıyor ve boşluk hiç doğmuyordu. Artık düşük tohumlaması sağlam ölçekle (medyan + 1,4826·MAD; MAD 0 ise IQR/1,349) yapılıyor; metal (pozitif) yolu bit-bit aynı.
- Kademe kapısı min_area'yı görüntü hücresi ölçeğinde okuyordu (%50 → 133 hücre); 0,13 m nokta ızgarasında bu 2,2 m² olduğu için gerçek düşük bölgeler elenip yalnız tek hücrelik gürültü 'onaylı' kalıyordu. Ölçülen düşük bölge (kısa kenar ≥ 0,5 m, ≥ 3 hücre) artık measuredRegion ile ONAYLI; 0,5 m altı çukur hiç iddia edilmiyor (eskiden 0,06×0,07 m 'BOŞLUK' yazılıyordu).
- Sınıf: ölçülen simetri yoksa ODA denmiyor, düşük bölge BOŞLUK (mavi #1f5eff) oluyor — 0.4.395'in simetri kuralı korunuyor.
- Ölçüm (aynı 7 gerçek kayıt, aynı çözüm/ızgara yolu): 3 280 noktalı kayıtta 0 → 2 boşluk (0,65×0,92 m · 17 hücre · simetri %64 · 5 sütun; 0,65×0,76 m · 10 hücre) + 1 tünel, 24 metal değişmedi, analiz 18,7 ms; 192 hücrelik kayıttaki 6 cm gürültü boşluğu artık iddia edilmiyor; diğer 5 kayıtta düşük bölge yok (0,5 m altı ya da 1,75 sağlam-σ'ya değmiyor). Tam JS paketi 188 dosya / 2 601 test.
- VOTEX 0.4.397 Windows setup üretildi.

## 0.4.396 — 25 Ekim 2026

### CANLI 3D oynatma çerçevesi kaydın ölçüsünden kurulur

- Operatör çerçevesi (HİBRİT EN/BOY) hiç girilmemişken oynatma artık 30 m varsayılanına oturmuyor: taban kaydın kendi ÖLÇÜLEN sınırı (liveFrameFromBounds, 1 cm pay) oluyor, böylece kayıt 2B ızgarayı ve 3B yüzeyi tam dolduruyor.
- Kayıtlı canlı tercih VARSA davranış aynı: tercih korunur, kayıt büyükse yalnız büyür; operatörün tercihi depoya yazılmaz ve canlı akış yolu değişmez. Plan hangi kaynağı kullandığını plan.basis (operator|recording|fallback) ile taşır; kadraj satırı bellek boşken 'canlı tercih 30 × 30 m' iddia etmez, 'kayıtlı canlı tercih yok' der.
- Ölçüm: aynı beş gerçek kayıt, tercih yok — çerçeve 30 × 30 m → 12,39 × 14,67 / 4,07 × 2,90 / 5,83 × 6,45 / 6,47 × 9,53 / 12,07 × 13,19 m; hücre 314→843, 30→151, 104→192, 68→147, 433→1 125 (hücre boyu 0,31 → 0,13 m). Tercih varken 6 × 8 → 12,40 × 14,70 m · 836 hücre · dışarıda 0 nokta değişmedi. Tam JS paketi 2 597 test / 188 dosya.
- Eşiği geçen düşük bölge 0 → 1 (önce %100'de 17 hücre, simetri %64, 5 sütun — sınıf geometrik ODA'dan BOŞLUK'a döndü); tespit sayıları da arttı (ör. 15 → 47 metal): ince ızgarada komşuluklar ayrışıyor, 'yeni obje bulundu' iddiası değil ve etiketsiz veride doğruluk iddiası yok.
- VOTEX 0.4.396 Windows setup üretildi.

## 0.4.395 — 25 Ekim 2026

### Biçim sınıflandırması simetriye bağlandı

- Boşluk/oda/tünel sınıfı artık ÖLÇÜLEN simetriden: simetrik düşük ODA, tek eksende asimetrik (tek yana kayan/eğimli) düşük TÜNEL, iki eksende asimetrik çentikli düşük BOŞLUK; eşik %85 (en asimetrik eksen), öteki eksen ≥ %90.
- Güvenilirlik kapısı: bölge kısa eksende en az 5 sütuna yayılmadığında simetri yazılır ama sınıf DEĞİŞMEZ (kaba ızgarada simetrik/eğimli ayrımı ölçülemiyor) — gerekçe satırda 'yetersiz çözünürlük' der.
- Liste satırı 'simetri %92', obje kartı 'Simetri' alanı yazar; ölçülmemişse alan yok. Metalde simetri ölçülmez (sınıfı yayılımdan). Boşluk MAVİ #1f5eff, metal KIRMIZI #ff4444 (tek palet, doğrulandı).
- Boyut bantları (sandık/mezar/küp/oda-mezar) değişmedi — tek kaynak objectShape.SHAPE_BANDS.
- Ölçüm: ekili saha (24/32/48/64 ızgara, 0–40 nT gürültü): ≥5 sütunda simetrik çukur %89–100, tek yana kayan %72–83; 4 sütunun altında çakışıyor (kapı bu yüzden var). Gerçek 5 kayıtta %50'de düşük bölge yok (24/2/5/6/42 metal), %100'de iki boşluk (%64 / %80); analiz 0,5–11,3 ms (836–1057 hücre).
- Tam JS paketi 2 595 test / 188 dosya, build ve git diff --check temiz.
- VOTEX 0.4.395 Windows setup üretildi.

## 0.4.394 — 25 Ekim 2026

### CANLI 3D hız · kamera açısı · eş zamanlı analiz · mavi boşluk

- Oynatma hızı seçici (0,5× / 1× / 2× / 4×): kare aralığı 120 ms ÷ hız; oynatma sürerken de anında etkili, oynatılacak kayıt yokken pasif.
- Kamera açısı üç ön ayar (Üstten 89° · Eğik 45° · Yan 22°): yükseliş ön ayardan gelir, azimut kameranın yatay yönünden — harita kendiliğinden dönmez; seçilen açı yeni yüklemede korunur.
- Eş zamanlı analiz anahtarı (🔁): veri büyüdükçe tespitler en çok 700 ms'de bir tazelenir; kamera ve seçim korunur, satır seçiliyken tazeleme ertelenir ve sebebi yazılır.
- Boşluk tespitleri mavi: 3B gövde paleti #1f5eff (odanın tonundan ayrı) ve liste satırı mavi şerit.
- Ölçüm: gerçek kayıt 155 688 bayt / 3 280 nokta / 48 kare; tam analiz 13,5 ms (836 hücre, 24 metal); oynatma boyunca 7 otomatik tazeleme toplam 26 ms (en uzun 4,5 ms); 1× 5,64 s → 4× 1,41 s; açı dolulukları %89 / %64 / %42.
- Tam JS paketi 2 576 test / 187 dosya, build ve git diff --check temiz.
- VOTEX 0.4.394 Windows setup üretildi.

## 0.4.393 — 25 Ekim 2026

### CANLI 3D odak ölçeği dar tuval

- Odak ölçeğinde dar tuval (<230 px) küme yazıları kısaldı ('×a·b') ve anlamı tek küçük açıklama satırıyla yazıldı: çubuğun sağında, ölçek yazılarıyla aynı puntoda (7,7 px), çakışma 0.
- Derinlik okuması dar tuvalde kırpılıyordu ('Derinlik: 1.'); max-width + sarma ile tam değer görünür — 200 px 73x32 px sağ 191, 220 px 83x32 px sağ 211, geniş tuvalde tek satır kalır.
- Çok çentikli seçimde çentikler px yuvasına toplanır ve '×N·M' etiketiyle yazılır; sığmayan yazı düşer (kırpık yazı gösterilmez).
- Ölçüm: npm run test:e2e:live-depth üç gerçek kayıtta 46/46 çıkış 0 (kare 200 px: screenshots/live-depth-legend-200.png), tam JS paketi 2 550 test / 186 dosya, build ve git diff --check temiz.
- VOTEX 0.4.393 Windows setup üretildi.

## 0.4.392 — 24 Ekim 2026

### CANLI 3D kadraj satırı dar panelde iki satırda

- Kadraj teşhis satırı kısaltıldı: çerçeve etiketi 'Çerçeve', kaynak 'kayıttan'/'cihazdan', hedef bir kez ('hedef %75 altı'), iki taraf da ölçülemediyse tek 'dikey ölçülemedi'; 'harita yönü değişti' tek sözcükle söylenir. Operatörün istediği sabit/seçilen ayrımı ve harita yönü niteliği korundu.
- Satır artık gerçek tarayıcıda kilitli: npm run test:e2e:live-note 360/320/300 px viewportta 13 cümlenin tamamını Range.getClientRects ile sayar. Ölçüldü: 320 px -> panel 284 / satır 235 px, hepsi 2 satır; 300 px -> panel 264 / satır 215 px (belge kaydırma çubuğu 15 px) ve 129/126 karakterlik iki cümle 3 satır. Eşik genişlik: not >=219 px'te tüm cümleler 2 satır, altında 3 satır tavanı kaydedilir (25/25).
- e2e başlatıcısı uygulama yüklenmeden ölçüm yapmayı bıraktı (ray düğmeleri görünene kadar bekler, hata metni doğru alanı okur); bu düzeltme HİBRİT e2e'sini de onarır. Panel elementine inline genişlik yazarak dar koşul kurulamadığı ölçüldü, daraltma yalnız gerçek viewport ile yapılır.
- Ölçüm: gerçek kayıt 155 688 bayt -> 3 280 nokta, çerçeve 12,4 x 14,7 m; tam JS paketi 181 dosya / 2 480 test, build ve git diff --check temiz.
- VOTEX 0.4.392 Windows setup üretildi.

## 0.4.391 — 24 Ekim 2026

### CHANGELOG çakışma kapısı

- Release, CHANGELOG'da aynı sürüm başlığı iki kez varsa (elle yazılmış hedef bölüm dahil) sürüm/derleme/yayından ÖNCE durur ve sürümü gerçek satır numarasıyla söyler; engellenen yolda dosya ve kanal değişmez.
- Kapı ana yolda, kanal yayınında (--publish-only dahil) ve kanal doğrulamasında (--channel-check-only dahil) AYNI kararı okur; tarihsel 0.4.190/0.4.189/0.4.0 yinelemeleri engel değil, satırıyla uyarı olarak basılır.
- Ölçüm: release.test.js 58 test (+6), tam paket 2359 test; elle 0.4.391 bölümü eklenmiş CHANGELOG'da dry-run exit 1 ve dosya hash'i değişmedi, kopya başlıkta --channel-check-only probe derlemeden durdu, --publish-only hedefe hiç dosya yazmadı.
- VOTEX 0.4.391 Windows setup üretildi.

## 0.4.390 — 23 Ekim 2026

### CANLI 3D son kayıtlar listesi

- Oynatma kutusuna son kayıtlar listesi ve 'Bu kaydı yükle' düğmesi: klasördeki en yeni 8 kayıt (Rust scan_library -> recent, yeniden eskiye) listeden seçilip dosya seçici açılmadan yüklenir; liste boşken düğme pasif ve sebep yazılır, seçim tazelenmede korunur. Ölçüm: Rust session_record 11 test, sessionRecord.test.js 37, livePanel.test.js 16, tam paket 177 dosya / 2351 test, build + cargo check temiz; canlı DOM'da 3 seçenekli liste (377x22 px), seçip yükle -> yalnız load_session_recording çağrıldı, durum '46 KB / 4 ölçüm noktası'.
- VOTEX 0.4.390 Windows setup üretildi.

## 0.4.389 — 23 Ekim 2026

### CANLI 3D kayıt klasörü düğmesi

- CANLI 3D kayıt satırının yanına '📂 Klasörü aç' düğmesi eklendi: kayıt klasörünü dosya gezgininde açar. Yol Rust'tan gelir (yeni komut session_recording_open_folder → session_record::open_dir); klasör henüz yoksa oluşturulmaz, düğme pasiftir ve sebep yazılır. Düğme durumu ve sonuç satırı tek kaynaktan (sessionRecord.recordFolderButton / recordFolderOpenText); başarıda yol, hatada Rust'ın sebebi yazılır. Ölçüm: Rust session_record 10 test, sessionRecord.test.js 34, livePanel.test.js 13, tam paket 177 dosya / 2346 test, build + cargo check temiz; tarayıcıda düğme satırın sağında (83×28 px) ve köprü yokken pasif. Başarılı gezgin açılışı ölçülmedi (test gerçek pencere açmaz).
- VOTEX 0.4.389 Windows setup üretildi.

## 0.4.388 — 23 Ekim 2026

### CANLI 3D kayıt yolu satırı

- CANLI 3D kayıt kutusuna yeni satır: kayıt klasörünün yolu ve klasördeki en yeni .bin dosyası (ad · boyut · tarih). Yol Rust'tan gelir (yeni salt-okunur komut session_recording_library → session_record::scan_library); JS %APPDATA% tahmini kurmaz.
- Klasör yoksa 'henüz oluşmadı', künye complete:false ise '⚠ yarım', künye okunamazsa tarih/iddia yazılmaz; tarayıcı derlemesinde 'yalnız masaüstü uygulamasında' denir. Satır panel açılışında ve kayıt başlayınca/durunca tazelenir.
- ÖLÇÜLDÜ: gerçek %APPDATA%/Votex/recordings (2 kayıt) → '… · 2 kayıt · son kayıt: cihaz-ble-20261021-150159-582.bin · 47.1 KB · 21.10.2026 18:03'. Rust session_record 9 test, sessionRecord.test.js 32, livePanel.test.js 11, tam paket 177 dosya / 2342 test, build ve cargo check temiz.
- VOTEX 0.4.388 Windows setup üretildi.

## 0.4.387 — 23 Ekim 2026

### Etiket → tespit dönüşü denetimi

- Yeni denetim: arşivdeki yapı etiketlerini okur, her birinin yeniden analizde aynı tespite dönüp dönmediğini ölçer (npm run labels:audit → reports/label-identity/latest.md|json). GÖRÜNTÜ etiketi ölçülen merkezle ±0,02 eşlenir; CSV/füzyon kaydı kaynak + girdi parmak izi + merkez + çerçeve ile doğrulanır ve kayıt turu ölçülür.
- ÖLÇÜLDÜ (gerçek arşiv, 50 vaka): 1 GÖRÜNTÜ etiketi aynı tespite döndü (mesafe ~3e-8); CSV/füzyon etiketi 0 olduğu için o iddia ÖLÇÜLEMEDİ — arşiv bu tespitlerin listesini saklamıyor, 'kayıp' denmedi. Eşleme payı: 390 aynı tür çiftin 1'i ±0,02 içinde (en yakın 0,019).
- Ölçüm: labelIdentityAudit.test.js 16 test, tam paket 177 dosya / 2336 test, build ve cargo check temiz.
- VOTEX 0.4.387 Windows setup üretildi.

## 0.4.386 — 23 Ekim 2026

### CSV dilim ve füzyon tespitleri de işaretlenir

- HİBRİT obje listesindeki CSV dilim yapıları ve füzyon tespitleri de ✓/✗ ile işaretlenir. Karar sıraya değil ölçüye bağlanır: kaynak (csv/füzyon) + girdi parmak izi + ölçülen merkez ve çerçeve arşiv kaydında (surface.json → structures.labels) durur; yeniden analizde index kaysa da karar aynı tespite döner, veri/kare değişince uygulanmaz. Etiketli sınama bu kayıtları ELIC yapılarıyla eşleştirmez, ayrı sayar.
- VOTEX 0.4.386 Windows setup üretildi.

## 0.4.383 — 23 Ekim 2026

### Hibrit'te saha doğrulaması

- HİBRİT obje listesi de ✓ Doğrulandı / ✗ Reddedildi verebiliyor: ELIC ölçülü satırlar GÖRÜNTÜ ile AYNI odak kimliğini taşır, karar aynı yoldan (applyStructureVerdict) arşiv paketine yazılır; CSV dilim ve füzyon satırları arşiv yapısı olmadığı için işaretsiz kalır ve kart nedeni yazar.
- Doğrulama turu HİBRİT'te de çalışıyor: OBJELER başlığının altındaki '▶ Doğrulama turu' ekrandaki satırları sırayla gezer, Enter ✓ · X ✗ · Boşluk atla · Esc bitir; işaretli satır sorulmaz, iki yüzeyin turu aynı anda açık kalmaz, yeni analiz/görüntü turu kapatır.
- Ölçüm: hybridVerdicts.test.js 10 + labelTour.test.js 23, tam paket 175 dosya / 2300 test, build ve cargo check temiz; canlı DOM (vite 1436) tam karar 19,4 ms · Enter 8 ms · Boşluk 0,6 ms, GÖRÜNTÜ kartı aynı kararı gösterdi.
- VOTEX 0.4.383 Windows setup üretildi.

## 0.4.382 — 23 Ekim 2026

### Doğrulama turu: 328 yapıyı klavyeyle işaretle

- Saha doğrulama kararları artık klavyeyle tek tek verilebiliyor: YAPILAR fold'undaki 'Doğrulama turu' ekrandaki kartları sırayla gezer, yapıyı 3B'de odaklar. Enter=doğrulandı, X=reddedildi, Boşluk=atla (karar değil), Esc=bitir. Karar kart düğmesiyle aynı yoldan (applyStructureVerdict) arşiv paketine yazılır; işaretli yapı turda sorulmaz, liste her karardan sonra yeniden çizilse de tur focusId ile devam eder. Form alanına yazarken (KOT/not) karar tuşu yutulmaz; yeni kare seçilince ve arşivden yeni kayıt yüklenince tur kapanır; bitişte arşiv kaydı yoksa 'pakete yazılamadı' açıkça yazılır. Ölçüm: labelTour.test.js 23 test, tam paket 174 dosya / 2290 test, canlı DOM'da Enter/X/Boşluk/Esc ve boş liste yolu doğrulandı.
- VOTEX 0.4.382 Windows setup üretildi.

## 0.4.381 — 23 Ekim 2026

### Saha doğrulama kararları pakete yazılıyor

- GÖRÜNTÜ yapı kartlarına ✓ Doğrulandı / ✗ Reddedildi düğmeleri eklendi; karar arşiv kaydının surface.json'ındaki structures.labels'a yazılıyor (tek sözlük: confirmed/rejected; aynı düğmeye ikinci basış geri alır). Kayıt yapının ÖLÇÜLEN normalize merkezini taşır, sıraya bağlı değildir; ölçü yoksa konum null kalır. Yeni etiketli sınama (labeled_structure_decisions_separate_measured_evidence) gerçek kararları okur, yapıyı ±0,02 konumla eşler, eşleşmeyeni sayar ve AUC ile ayrışma ölçer; eşik kararı tek yerde (label_calibration): her sınıfta 4+ etiket yoksa ölçülemedi, AUC 0,75 altındaysa eşik REDDEDİLİR ve hiçbir eşik dosyası yazılmaz. Ölçüldü: gerçek arşivde 0 etiket → 'ölçülemedi'; fikstürde (2 vaka · 12 etiket) 10 karar eşleşti, bilerek konmayan 2 karar 'yapı bulunamadı' diye yazıldı. Paket yazımı şema toleranslı (surface.json tip olarak çözülmez, yalnız labels değişir) ve archiveId dosyaya sızmaz. Rapor reports/structure-labels/latest.md. Rust lib 385 test (12 ignored), JS 173 dosya / 2267 test.
- VOTEX 0.4.381 Windows setup üretildi.

## 0.4.380 — 22 Ekim 2026

### Etiketli sınama: adım 220 mi 300 mü? (etiket yerleştirilerek)

- Doğrulanmış vaka arandı, YOK: Votex/archive 50 vakada etiket alanı yok; VotexArtemis/archive 50 vaka paketinde operator.observations/targetChecks 0 confirmed / 0 rejected (yalnız 48 reviewed, 0 not); map_hints.json etiket sayılmaz çünkü session_persist::save_work → hint_store::save_hints_for_map analizin KENDİ ipuçlarını kaydeder (döngüsel). Onun yerine etiket yapısal olarak kondu: ridge_cue_tuning_against_planted_structures her gerçek haritaya bilinen tünel (yeşil zemine açık yeşil-sarı ince şerit — motorun gerçek tünel kaynağı) ve bilinen oda (mavi dolgu + 3 px beyaz halka) yerleştirir, her ayar temiz/yerleştirilmiş haritada üretim yoluyla koşar. ÖLÇÜLDÜ (14 görüntü): yerleştirme YOKKEN yapı sayısı adım 110 → 18, 220 → 19, 300 → 26 (+7 fazla üretim); yakalama üç ayarda aynı (tünel 2/14 · oda 5/14 · yanlış sınıf 1). Yani adım 300'ün bedeli var kazancı yok; 0.4.379'da alınan 220 doğru nokta. Sınır: sentetik yerleştirme motorun ölçtüğü kenar/renk geçişini tam taklit etmeyebilir (tünel 2/14); yakalama oranı kalite notu değil, yalnız ayarlar arası karşılaştırma — en sağlam ölçü temiz haritadaki yapı sayısı. Rapor reports/wall-ring/latest.md. Rust lib 378 test (11 ignored), JS 2252, build temiz.
- VOTEX 0.4.380 Windows setup üretildi.

## 0.4.379 — 22 Ekim 2026

### Sırt cue temsili: bütçe değil örnekleme ızgarası büyütüldü

- Arşivde (14 tekil görüntü) sırt cue bütçesini 160'tan 320/640'a büyütmek bit-bit aynı sonucu verdi (553 cue · 44 sırt · 12 tünel · 6 oda) — tavan dayanmıyor, çünkü bir görüntüde yalnız ~3 sırt cue'su üretiliyor. Bağlayıcı sınır örnekleme adımıydı: 3 px'lik ince çizgi min(w,h)/110 ızgarasına çoğu zaman denk gelmiyordu. Adım 110 → 220 yapıldı. Ölçülen etki: sırt temsili %4,7 → %6,8, cue 553 → 599 (sırt 44 → 90, hepsi kapıya uygun ince bileşen, geniş bant 0), tünel 12 → 13 (yeni tünelin halkası %71 kapsama · 34 ince-çizgi vuruşu), oda/mezar/şaft 6 → 6, ayırt edicilik 0,64 → 0,67 (yapı halkası vs 200 rastgele aynı-boy halka). Daha sıkı seyrekleştirme (d0,015 → temsil %13,2) ve adım 300 (%23,7) ölçüldü ama tüneli 16/19'a çıkardığı ve bu kayıtların doğruluğu etiketsiz veride kanıtlanamadığı için ALINMADI. detect_wall_cues artık _with_ridge_tuning sarmalayıcısı: ölçüm ve üretim aynı algoritmayı koşar. Yeni test: ridge_sampling_step_not_budget_decides_which_lines_are_seen. Rust lib 378, JS 2252, build temiz.
- `detect_wall_cues` artık `detect_wall_cues_with_ridge_tuning` sarmalayıcısı: ölçüm ile üretim AYNI algoritmayı koşar (ikinci çıkarım yolu yok).
- VOTEX 0.4.379 Windows setup üretildi.

## 0.4.378 — 22 Ekim 2026

### Sırt cue'su yalnız ince çizgi: tünel/oda şişmesi kapatıldı

- Işık sırtı geçişi yalnız ≤4 px ölçülen kalınlıktaki bileşenleri cue yapar; geniş parlak bantlar duvar kanıtı sayılmaz. Ölçüm (14 tekil görüntü, extract_validated karşılaştırması): sırt yüzünden üretilen 2 tünelden 1'i ve tek oda geniş banttı — tünel 13->12, oda 7->6, cue 573->553. Sırt adayları ana 140 cue listesini artık işgal etmiyor (10 gerçek cue'yu dışarı itiyordu).
- VOTEX 0.4.378 Windows setup üretildi.

## 0.4.377 — 22 Ekim 2026

### Duvar cue tespiti ışık sırtını da tarar

- Arşivde ölçüldü (14 tekil görüntü): bağımsız luminance sırtının yalnız %3,6'sı cue ile temsil ediliyordu, 8/14 görüntüde hiç non-green cue yoktu ve cue'ların 474/509'u yeşil hattı — kabul koşulu mavi boşluk/yeşil zemin arıyordu, düz haritadaki beyaz duvar çizgisi hiç işaretlenmiyordu. Ayrı sırt geçişi eklendi: luminance sırtı + yalnız ≥30 px bağlı bileşen (ölçüm: bileşen boyu p50 7 px, ≥30 px bileşenler sırt pikselinin %89'u), kendi bütçesi 160 ve 0,03 seyrekleştirme. Etki: cue 509 → 573, sırt temsili %3,6 → %5,2, non-green cue'su olmayan görüntü 8 → 4, oda/mezar/şaft 4 → 5 (2 oda halka taşıyor, z ≥ 2,58), tünel 11 → 13, metal 27 → 28, tünel halka AUC 0,84 → 0,85, duvar-only destekli tünel 4/12 → 7/13. Sınır: sırt tanımı luminance tabanlı; manyetik alanla aynı olduğu ve fazla tünel üretmediği etiketle kanıtlanmadı, temsil %5'te (bütçe 140+160/görüntü).
- VOTEX 0.4.377 Windows setup üretildi.

## 0.4.376 — 22 Ekim 2026

### Oda iddiası ölçülen duvar halkası ister

- Arşivde ölçüldü (14 tekil görüntü, 11 oda): ham halka sinyali odaları rastgele konumlardan ayırmıyordu (AUC 0,47–0,61) çünkü cue yoğunluğu görüntüden görüntüye değişiyor — 14 görüntünün 8'inde hiç duvar cue'su yok. Aynı görüntüde aynı boyutta 32 rastgele halkaya göre z ayrışıyor (AUC 0,84–0,91); 11 odanın 8'inde kapsama sıfır, z ≥ 1,96 geçen 3/11 (%27), rastgele konumlarda %1,3. Normal void yolundan gelen oda/mezar artık ölçülen halka ister (gerekçe wall_ring:z=…); kırmızı-iç kurtarmaları ve şaft yolu kendi kanıtını taşıdığı için kapı dışında. Etki: oda/mezar/şaft 12 → 4 (normal yoldan gelen 8 oda + 1 mezar → 0), tünel 12 → 11, metal 28 → 27. Sınır: arşiv 'mevcut cue'lar odaları işaretlemiyor' der; 'gerçek duvarlar hiç yakalanmıyor' olasılığı etiketsiz ayrılamaz.
- VOTEX 0.4.376 Windows setup üretildi.

## 0.4.375 — 22 Ekim 2026

### Oda/mezar/şaft duvar desteği yalnız gerçek duvarlardan

- Arşivde ölçüldü (14 tekil görüntü, 15 yapı): oda halka vuruşlarının 66/72'si (%92) yeşil hattı; yeşil hat çıkarılınca destek 0,276 → 0,059 ve üretimdeki 7 wall_support iddiasının 4'ü sıfırlanıyor (AUC 0,52 → 0,56, ikisi de şans). Kural tek: duvar kanıtı yalnız duvarlardan — legacy ve VPE aynı kaynağı okur, yeşil hat kendi adıyla (line_s) girer. Sınıf koşullu yol denendi ve bırakıldı (VPE kanıtı sınıf bilinmeden kurar, 8 parite testi kırıldı). Etki: oda/mezar/şaft 15 → 12, duvar destekli yapı 7 → 3, yeşil hat kaynaklı destek 0, tünel 11 → 12, metal 29 → 28. Sınır: halka desteği odaları rastgele konumlardan ayırmıyor — 'kanıt doğru kaynaktan geliyor' der, 'halka odaları buluyor' demez.
- VOTEX 0.4.375 Windows setup üretildi.

## 0.4.374 — 22 Ekim 2026

### Tünel geometrisi ölçümden: genişlik çizgi kalınlığı, yükseklik renk bandı

- Çizgi tünellerinde iki uydurma kaldırıldı. Genişlik artık 1.35 m bandı değil, ÖLÇÜLEN çizgi kalınlığı: duvar ipucunda çizgiye dik yönde kesintisiz çizgi-pikseli koşusu ölçülür (WallCue.thickness_px), segmente ortalaması taşınır ve piksel ölçeğiyle (görüntü genişliği / harita EN) metreye çevrilir. Kalınlık ya da ölçek yoksa tünel kaydı üretilmez.
- Yükseklik tek bir güç değerinden türetilmiyor: çizginin DİK KESİTİNDEKİ renk bandı ölçülür (band_min/band_max); güçlü uç tavanı, zayıf uç tabanı verir. Bant aralığı yoksa yükseklik iddia edilmez (height:unmeasured).
- Ölçüm (aynı 14 tekil arşiv görüntüsü): genişlik 0,82-2,21 m, yükseklik 0,90-3,71 m — koridor ölçeğinde. Tünel sayısı 11, tünelli harita 6/14, arayüzde TÜNEL 11 değişmedi.
- Doğrulama: Rust lib 372 test (yeni: tunnel_width_is_measured_line_thickness, tunnel_height_comes_from_colour_band_not_from_strength), JS paketi 2252 test, build temiz, parite süpürmeleri sabit tohumlarla aynı.
- VOTEX 0.4.374 Windows setup üretildi.

## 0.4.373 — 22 Ekim 2026

### Tünel geri geldi: beyaz çizgi duvar kanıtı sayılıyor

- Operatör bilgisi: renk geçişleri ve beyaz çizgiler yapı duvarının manyetik yansımasıdır. 0.4.366'nın 'yeşil hat duvar değildir' varsayımı tersine çevrildi: build_tunnel_from_green_line çizginin ÖLÇÜLEN gücünü wall_support olarak yazıyor, üretim kapısı yeşil hat tünellerini yeniden üretiyor.
- Arayüz sınıfı artık yalnız duvar kanıtına bakıyor: motor 'Koridor düzensiz' dese de obje TÜNEL sayılıyor ve düzensizlik Şekil gerekçesinde yazılıyor (biçim ölçüsü duvarın yokluğu değil).
- Ölçüm (aynı 14 tekil arşiv görüntüsü, üretim yolu): tünel 4 -> 11, tünelli görüntü 3 -> 6/14, yeşil hat kaynaklı tünel 0 -> 7, duvar desteği sıfır tünel 0, arayüzde TÜNEL 4 (3 görüntü) -> 11 (6 görüntü).
- Sınır: çizgi tünellerinin yüksekliği güçten, genişliği 1.35 m bandından türetilir — kanıt duvarın varlığıdır, geometri tahmindir; ölçüldü diye sunulmuyor.
- Doğrulama: Rust lib 370 test, JS paketi 2252 test, build temiz; surface smoke testi tersine çevrildi (yeşil zemin + düz beyaz çizgi tünel üretir).
- VOTEX 0.4.373 Windows setup üretildi.

## 0.4.372 — 22 Ekim 2026

### HİBRİT: başka kareye ait ELIC objeleri çizilmiyor

- HİBRİT paneli ölçülü ELIC yapılarını state.surfaceState'ten okuyordu; bu GÖRÜNTÜ sekmesinin son analizidir. HİBRİT kendi görüntüsünü değiştirdiğinde o analiz önceki kareye aitti ve aynı odalar/tüneller/metaller her yeni haritada listeye + 3B sahneye yeniden ekleniyordu.
- Kural tek yerde: ui/hybrid/elicScope.js — ELIC yapıları yalnız analiz edilen dosya adı ile yüklü görüntünün adı aynıysa kanıttır; farklıysa listeye girmez ve sebep yazılır. Ad okunamıyorsa eleme yapılmaz. Görüntü kimliği yüklemede yazılır (img.votexName); panel analiz, obje listesi ve canlı kademe tazelemesinde aynı kararı okur.
- Ayrıca yeni görüntü seçimi HİBRİT'in 2D haritasını/listesini/3B sahnesini de temizler (clearAnalysisSurface) ve arşivden açma aynı kapıdan geçer.
- Ölçüm: arşiv 14 tekil görüntü, 0,05 normalize ızgarada oda/tünel/metal için aynı konumda >=3 görüntüde tespit YOK (en yüksek 2/14) — motor tekrar etmiyor, tekrar bayat ELIC kanıtından geliyordu. elicScope testi 12, tam paket 2252 test, build temiz.
- VOTEX 0.4.372 Windows setup üretildi.

## 0.4.371 — 22 Ekim 2026

### DTA 3B'de bağımsız kırmızı dili

- Eski görüntüleyicide host'u geri çekilen metal kapalı küre/glow yerine açık tel kabuk + 6 yaylı kesikli taban halkasıyla çizilir; host'lu metaller eski gövdesini korur.
- Bağımsızlık kararı TEK kaynaktan gelir (objectSummary.isIndependentRedAnomaly); host alanları olmayan eski kayıt bağımsız sayılmaz (kanıt yok).
- Ölçüm: metalIndependent.test.js 4 test (bbox 1.2 × 0.6 × 0.9 m = ölçü, üretim makeMetal yolu, host'lu ayrı, eski kayıt ayrı dil almaz); tam JS paketi 2235 test geçti.
- VOTEX 0.4.371 Windows setup üretildi.

## 0.4.370 — 22 Ekim 2026

### Bağımsız kırmızı anomali ayrı dil

- Host'u geri çekilen metal listede 'BAĞIMSIZ KIRMIZI ANOMALİ' etiketiyle, kesikli/kırmızı satır şeridiyle ve sayaçta kendi kovasıyla ('2 metal · 2 bağımsız') görünür; kart 'Bağ' alanını yazar.
- 3B'de bağımsız kayıt kapalı gövde değil: açık tel kabuk + 6 yaylı kesikli taban halkası; sürekli halka çizilmez, gövde ve halka ölçülen ayak izine oturur.
- Ölçüm: objectSummary/metin+sayaç, GERÇEK panel HTML'i (obj-row-independent + '1 metal · 1 bağımsız'), sahne bayrağı (elicStructures), gövde bbox = ölçü; tam JS paketi 2231 test geçti.
- VOTEX 0.4.370 Windows setup üretildi.

## 0.4.369 — 22 Ekim 2026

### 0.4.369 · Bağımsız kırmızı anomali: host'u düşen metal artık silinmiyor

- Tünel kapısı, duvar kanıtı olmadığı için host'u geri çekilen metali listeden siliyordu (arşiv ölçümü: kapı öncesi 28 metalin 18'i, hepsi hostKind=tunnel). Artık metal korunuyor: host iddiası düşer, ölçülen ayak izi (rx/ry + metraj) geri yazılır, satır 'bağımsız (host yok)' der. İlk bağda host bulamayan kırmızı yine listelenmez (kırmızı yapı değildir). Ölçüm: metal 10 -> 28 (9'u bağımsız), morfoloji değişimi 0, 'Değerli metal' etiketi 2 -> 3; rapor reports/csv-kalibrasyon.md.
- VOTEX 0.4.369 Windows setup üretildi.

## 0.4.368 — 22 Ekim 2026

### 0.4.368 · CSV ayarları ↔ hibrit ayrımı ölçüldü

- CSV sekmesindeki kontrol çubuklarının hibrit obje bulmaya etkisi ölçüldü: tespit eşiği/min güç/σ/dilim/grid yalnız CSV katmanını yeniliyor, hibriti yalnız hassasiyet, CSV ağırlığı, çapraz doğrulama eşikleri ve metraj çerçevesi belirliyor (havuz boyutu yalnız çerçeve yedeği). Metal host etiketi yeniden çözümde çiftlenmiyor: arşivde 9 eşleşen metalin 8'inde 'tünel içi · room içi' vardı, düzeltmeyle 3'e indi. Ölçüm: 36 metal -> 10 (26'sı host'u düşen tünelle birlikte çıktı), morfoloji değişimi 0, 'Değerli metal' etiketi 2 -> 3; rapor reports/csv-kalibrasyon.md.
- VOTEX 0.4.368 Windows setup üretildi.

## 0.4.367 — 22 Ekim 2026

### Tünel duvar desteği artık yeşil hattan gelmiyor

- Duvar halkası ölçümü yeşil hat cue'larını da duvar sayıyordu; yani 0.4.366'da tünel kanıtından çıkarılan sinyal halka ölçümünden geri sızıyordu. Ölçüldü (14 tekil arşiv görüntüsü, 1800 rastgele konum): kalan 14 tünelin halka vuruşlarının 170/184'ü yeşil hat, yalnız 12'si mavi boşluğa komşu; tüm cue'larla ayırt edicilik AUC 0.80, yeşil hat çıkarılınca 0.57 (şans). Tünel sınıfında destek artık yalnız duvarlardan gelir (oda/mezar/şaft değişmedi). Etki: tünel 14 -> 4, tünelli görüntü 7 -> 3, arayüzde TÜNEL 10 · 6 görüntü -> 4 · 3 görüntü, duvar-only AUC 0.84. Rapor: reports/wall-ring/latest.md.
- VOTEX 0.4.367 Windows setup üretildi.

## 0.4.366 — 21 Ekim 2026

### Yeşil hat artık tünel kanıtı değil

- Yeşil hat tek ince açık çizgi: duvar çifti, genişlik ve yükseklik ölçmüyor (tünel yüksekliği çizgi gücünden türetiliyordu). Kanıt artık 0; üretim kapısı yeşil hat kaynaklı tüneli üretmiyor. Ölçüm (arşiv, SHA-256 ile tekilleştirilmiş): 51 vaka ama 14 tekil görüntü; 15 segmentin 6'sı görüntü kenarında, aynı konumda tekrar 0 -> sabit tarama çizgisi değil, görüntü içeriği ama duvar da değil. Etki: tünel 21 -> 14, yeşil hat kaynaklı 7 -> 0, arayüzde TÜNEL görünen değişmedi (10 · 6/14 görüntü) çünkü yeşil tüneller zaten Koridor düzensiz/KORİDOR ADAYI. Ayrıca önceki rapordaki 50 vaka sayıları mükerrer dosyalarla şişmişti; düzeltildi. Raporlar: reports/green-line/latest.md, reports/tunnel-audit/latest.md.
- VOTEX 0.4.366 Windows setup üretildi.

## 0.4.365 — 21 Ekim 2026

### Duvarsız tünel iddiası artık üretilmiyor

- Motor ölçülmüş duvar/zar desteği olmayan tünel kaydını hiç üretmiyor: kurtarma (rewrite:*), blok skoru, çıkarımsal oda bağlantısı ve derin katman yolları tünel yazmıyor; uydurma 0.35 destek sabitleri kaldırıldı. Arşivde 50 görüntü yeniden analiz edildi: tünel 173 -> 83, duvar desteği sıfır tünel 48 -> 0, arayüzde TÜNEL görünen 15/50 harita; 1792420398-b167e ve 1792420319-372139 artık 0 tünel. Ayrıntı: reports/tunnel-audit/latest.md.
- VOTEX 0.4.365 Windows setup üretildi.

## 0.4.364 — 21 Ekim 2026

### Koridor adayı ve metal sınıfı motor kanıtına bağlandı

- Her haritada tekrar eden tünel ve değerli metal iddiası ölçümle düzeltildi. Metal sınıfı eşlemesi tersine kurulmuştu: arşivde 50 vaka 93 metal sayıldı — motorun 'Demir veya Bakır' dediği 14/14 compact metal 'değerli metal olasılığı' yazılıyordu; compact/diffuse artık oksitlenmiş taban metal, yalnız core_halo (motor: 'Değerli metal') değerli olasılığı. Füzyon zincirinde hale bulunamaması artık sınıf üretmiyor (yokluk kanıt değil). Tünel iddiası duvar/zarf desteği ve motorun 'düzenli' koridor geometrisini ister; eksikse satır 'KORİDOR ADAYI' olur, gerekçeyi ve kurtarma izini yazar, tünel sayımına girmez (arşivde 25/50 haritada tünel iddiası düştü, 173 tünelin 48'i duvarsız). 2221 JS testi, build ve cargo check temiz.
- VOTEX 0.4.364 Windows setup üretildi.

## 0.4.363 — 21 Ekim 2026

### Cihaz profili: esleme, birim ve alan olcusu tek kayitta

- Cihaz her baglantida elle esleniyordu ve birim/alan olcusu oturumlar arasinda yasamiyordu; artik profil tek kayitta (roller + birim + alan olcusu) tutuluyor ve baglaninca kendiliginden uygulaniyor. Operatorun onayladigi 12 kanalli Votex profili (#2/#3 konum, #4/#5/#6 manyetik, birim cm, alan 4 x 3 m) yalniz olculen envanterle eslesen basliksiz akisa uygulaniyor.
- VOTEX 0.4.363 Windows setup üretildi.

## 0.4.362 — 21 Ekim 2026

### Cihaz metin (CSV) akisi canli hatta okunuyor

- Gercek ham dokum olculdu: cihaz JSON degil 12 alanli CSV satirlari gonderiyor ve birlestirici bunlarin tamamini bozuk sayip atiyordu; artik satir cerceveleri tek kural modulunden okunuyor, basliksiz sutunlar envanterle ayni #N adini tasiyor, alan eslemesi satirlara uyuyor ve sutunlar cozulmeden analiz motora gitmiyor.
- VOTEX 0.4.362 Windows setup üretildi.

## 0.4.361 — 21 Ekim 2026

### Birleşen ölçümlerin çelişkisi uyarı olarak yazılıyor

- ELIC ve füzyon aynı hedefte birleştiğinde derinlik/konum farkı büyükse satır 'ölçümler ayrışıyor' işareti alıyor ve kart yeni Uyarı alanına ölçülen iki değeri ve eşiği yazıyor; eşikler birleşme kapısından türetiliyor, ölçülemeyen eksen uydurma fark üretmiyor. Güven birleşik kalıyor, çelişki gizlenmiyor.
- VOTEX 0.4.361 Windows setup üretildi.

## 0.4.360 — 21 Ekim 2026

### Birleşen hedefin güveni iki bağımsız ölçümden

- ELIC ve füzyon aynı hedefe düştüğünde güven iki kaynağın kanıtından yeniden türetiliyor (1 - Π(1-p)); tek kaynaklı bulgu kendi yüzdesini koruyor. Aynı kaynağın iki tespiti bağımsız sayılmıyor, ölçülemeyen kanal 0 sayılmıyor. Sahne kovası ve liste satırı aynı birleşik güveni okuyor; kart Kanıt alanı iki ölçümü yazıyor.
- VOTEX 0.4.360 Windows setup üretildi.

## 0.4.359 — 21 Ekim 2026

### Aynı hedef tek bulgu: ELIC + füzyon kopyası tek satır ve tek gövde

- Aynı cismi gösteren ölçülü ELIC yapısı ile füzyon tespiti tek bulguda toplanıyor: füzyon kopyası sahneye ayrıca çizilmiyor, satır 'ELIC + füzyon' yazıyor ve kart kaç füzyon tespitinin aynı hedefe düştüğünü söylüyor. Eşleşme tür ailesi + ayak izi örtüşmesi + derinlik uyumuyla; anomali alanı (BÖLGE) ve konumu/ölçüsü okunamayan tespit birleşmiyor.
- VOTEX 0.4.359 Windows setup üretildi.

## 0.4.358 — 21 Ekim 2026

### Bitişik metal haloları tek metalde, çelişen sınıf yazılmıyor

- Aynı hedefin bitişik halo parçaları tek metal kaydında birleşiyor (ayak izi birleşimi, güven/şiddet en büyüğü, iki morfoloji kanıtı birlikte korunur). Aynı hedefte compact ile diffuse çakışırsa satır ve kart 'belirsiz' der, karşıt sınıflardan biri seçilmez. Arşiv tekrarında 93 metal 74'e indi, 16 vaka etkilendi.
- VOTEX 0.4.358 Windows setup üretildi.

## 0.4.357 — 21 Ekim 2026

### Tünel tekrarı: dik çekimde parçalar her yönde birleşiyor

- Aynı hatta kopmuş tünel parçaları (dikey ve eğik dahil) dik çekimde tek koridora birleşiyor; yan kesit kuralı değişmedi. Ölçülen vakada liste 3 tünel yerine 2 gösteriyor, arşiv tekrarında 173 tünel parçası 149'a indi.
- VOTEX 0.4.357 Windows setup üretildi.

## 0.4.356 — 21 Ekim 2026

### Cihaz verisinde birim dönüşümü ve dönüşüm raporu

- Cihaz koordinat birimi (m/cm/mm/ham) tek yerden uygulanıyor; belge, ısı haritası ve HİBRİT köprüsü aynı birimi okuyor. Analizde kullanılamayan satırlar nedeniyle sayılıp panelde raporlanıyor; alan ölçüsü girilmezse motor ölçülen konum sınırlarını kullanıyor ve sahne 0,1 m'lik uydurma ölçüyle kurulmuyor.
- Metadata belgede yazılı birimi taşır (coordinate_unit: m, coordinate_input_unit: cm); belge kendi birimini söylüyorsa panel seçicisi ikinci kez ölçeklemez.
- Ölçüm: deviceUnits 16 + btStream 7 + linkWiring 6 + legacyFieldSize 3 + Rust parse 2 + Rust analyze 1; tam JS paketi 2147 test geçti.
- VOTEX 0.4.356 Windows setup üretildi.

## 0.4.354 — 21 Ekim 2026

### Tek analiz temizlik sözleşmesi + kurulum kısayol kapısı

- Temizlik kuralı üç ayrı yerde yazıldığı için CSV VERİ sekmesi hiçbirine bağlı değildi: yeni dosya seçilince 3B overlay, dilim raporu, yapı kartı ve sonuç satırı önceki dosyanın analizinden kalıyordu. Sözleşme tek yere alındı (analysisContract) ve dört sekme kaydedildi; girdi yolları tek kapıdan çağırıyor, cümle tek kaynaktan geliyor.
- Yeni test her sekmeyi ölçüyor: kapsam (index.html data-mod ↔ kayıt/gerekçeli istisna), kayıt kuralları, davranış (sahne + panel + durum gerçekten kalkıyor) ve girdi yolu sırası (temizlik → okuma → analiz). Kayıtsız sekme artık sessizce geçmiyor.
- Kurulum: [Icons] girdileri duman testinde kapılanmadığı için Votex duman kurulumu gerçek Başlat menüsüne kısayol bırakıyordu (0.4.353 paketi kanala yazılmadı). Her kısayol artık Check: RunSideEffects taşıyor ve installerScript testi bunu satır satır kilitliyor.
- VOTEX 0.4.354 Windows setup üretildi.

## 0.4.353 — 21 Ekim 2026

### Tek analiz temizlik sözleşmesi: her sekme bağlı

- Temizlik kuralı üç ayrı yerde yazıldığı için CSV VERİ sekmesi hiçbirine bağlı değildi: yeni dosya seçilince 3B overlay, dilim raporu, yapı kartı ve sonuç satırı önceki dosyanın analizinden kalıyordu. Sözleşme tek yere alındı (analysisContract) ve dört sekme kaydedildi; girdi yolları tek kapıdan çağırıyor, cümle tek kaynaktan geliyor.
- Yeni test her sekmeyi ölçüyor: kapsam (index.html data-mod ↔ kayıt/gerekçeli istisna), kayıt kuralları, davranış (sahne + panel + durum gerçekten kalkıyor) ve girdi yolu sırası (temizlik → okuma → analiz). Kayıtsız sekme artık sessizce geçmiyor.
- VOTEX 0.4.353 Windows setup üretildi.

## 0.4.352 — 21 Ekim 2026

### Görüntü ve Legacy: yeni dosya önceki analizi temizler

- GÖRÜNTÜ'de yeni kare seçilince 3B harita, yapı listesi, INTEL özeti ve istatistikler önceki karenin analizinden kalıyordu; temizlik tek yola alındı (analysisReset.clearPreviousImageAnalysis) ve pending-file olayından çağrılıyor.
- LEGACY3DMAG'de analiz başında yalnız 3B şekiller kaldırılıyordu: hata durumunda 3B boş ama liste/2D harita eski dosyada kalıyordu; artık Temizle ile aynı clearLegacyDikPanel çağrılıyor ve panel nedeni yazıyor.
- VOTEX 0.4.352 Windows setup üretildi.

## 0.4.350 — 21 Ekim 2026

### Hibrit: yeni girdi önceki analizi temizler

- HİBRİT sekmesinde yeni görüntü/CSV-DAT yüklenince önceki analizin 2D haritası, obje listesi ve 3B sahnesi ekranda kalıyordu; Veri kaynağı CSV sekmesinden alınan anlık görüntü olduğu için BAŞLAT önceki dosyayı analiz ediyordu. Temizlik tek yola alındı (invalidateAnalysisDisplay) ve CSV kaynağı damga ile canlı izleniyor; başlıkta yeni dosyanın nokta sayısı görünüyor.
- VOTEX 0.4.350 Windows setup üretildi.

## 0.4.349 — 21 Ekim 2026

### CSV birim sözleşmesi + veriden metraj

- CSV koordinat birimi tek sözleşmeye bağlandı: ham koordinat artık 'm' diye yazılmıyor, açık birim her CSV biçiminde uygulanıyor (küre dışı dosyalar dahil) ve birim kanıtı yoksa ölçü satırları 'birim' diyor. Hibrit metraj çerçevesi 10-100 m'lik havuz yerine metre kanıtlı veri sınırlarından kuruluyor; havuz yalnız yedek. Tünel boyundaki ayrı /1000 ve odaktaki x0.001 tutarsızlıkları kaldırıldı.
- VOTEX 0.4.349 Windows setup üretildi.

## 0.4.348 — 21 Ekim 2026

### Yalnız notify sunan BLE cihazı artık bağlanıyor

- PROTON/HM-10 türü modüllerin FFE1 kanalı yalnız 'notify' sunuyor; can_notify contains(NOTIFY|INDICATE) ile İKİ bayrağı birlikte istediği için 16 karakteristik envanterde 'notify' yazmasına rağmen sayaç '0 bildiren' diyor ve bağlantı '✕ bildirim 0 ms' ile düşüyordu. intersects'e geçildi; iki kilit test eklendi (tek bayrak yeter · yazılan bayrak listesi ile notify kararı çelişmez). Rust bt_link 14 test, JS 2054 test geçti.
- VOTEX 0.4.348 Windows setup üretildi.

## 0.4.346 — 20 Ekim 2026

### Tek tıkla port taraması: veri veren COM/baud tek satırda

- Operatörün elle port × baud denemesini kaldırır: '⚡ Tüm Portları Dene' her COM portunu yaygın hızlarla (9600 · 19200 · 38400 · 57600 · 115200) 0.7 sn dinler, oturum kurmaz ve sonucu TEK satırda yazar — '2 port · 3 hız · 4 deneme (2.8 sn) · ✓ veri veren: COM3 @ 115200 (348 bayt) · ✕ 2 veri vermedi · ⚠ 1 port açılamadı'. Üç durum ayrı: veri var · port açıldı veri yok · port açılamadı (başka programda açık); 20 sn bütçesi dolunca kalan kombinasyon DENENMEZ ve denenmedi diye yazılır. Bulunan kombinasyon panelde seçilip tercihe yazılır ama oturum operatörün BAĞLAN'ıyla açılır; tarama sürerken iki düğme de kapalı. Hiç veri yoksa ipucu sebebi ayırır (portlar kilitli → cihazın kendi programını kapatın, sessiz → cihazın veri akışını başlatın). Ölçüm: Rust serial_link 10 (plan/yineleme/süre bütçesi) + linkPortScan 8 + bağlantı sözleşmesi 14, tam paket 2054 test; canlı DOM'da (vite + sahte köprü) tek satır, otomatik seçim, tercih yazımı, BAĞLAN çağrılmaması, meşgulken kapalı düğmeler ve 497 px'de taşma olmaması ölçüldü — bu makinede COM portu yok, gerçek tarama döngüsü sahada ölçülecek.
- VOTEX 0.4.346 Windows setup üretildi.

## 0.4.345 — 20 Ekim 2026

### Bluetooth SPP/COM yolu ölçülüyor: doğru portu 'Portu Dene' söylüyor

- Cihaz Bluetooth'u SPP (sanallaşmış COM) üzerinden kullanıyor; BLE tarafında bildiren kanal yok. Port listesi artık Bluetooth SPP portlarını önce gösteriyor ve SPP portu yoksa Windows'ta eşleştirme adımını söylüyor (port uydurulmuyor).
- Yeni 'Portu Dene': seçili COM portunu 2.5 sn dinler, oturum kurmadan kapatır ve ölçüleni yazar — '348 bayt (7 paket) geldi — bu port veri veriyor' ya da 'veri gelmedi — port ya da baud yanlış olabilir', ilk baytların önizlemesiyle (yazdırılamaz baytlar HEX). Açık oturum varken denenmez.
- Seri bağlantı da aynı döküm satırını taşıyor (port adımı: açılış ms + COM/baud); ölçüm: serial_link 8 + linkProbe 7 + bağlantı sözleşmesi 13, tam paket 2045 test, canlı DOM'da liste/deneme/döküm ölçüldü.
- VOTEX 0.4.345 Windows setup üretildi.

## 0.4.344 — 20 Ekim 2026

### Bildirim yoksa sebebi görünüyor: cihazın servis envanteri panelde

- Bağlanma ve servis tamam olup bildirim 0 ms'de düşünce 'neden?' sorusu yanıtsız kalıyordu. Aynı bağlantının servis okumasından çıkan envanter panelde: her servis ve karakteristik UUID'si, yetenek bayrakları (read/write/write-no-response/notify/indicate) ve bildirip bildirmediği — hata olsa da döner.
- Bildiren kanal yoksa kat kendiliğinden açılır ve turuncu başlık 'bildiren kanal yok — cihaz veriyi yazma (write) kanalından başlatıyor olabilir' der; hata metni ölçüleni söyler (taranan karakteristik sayısı ya da denenen kanal + UUID + gerçek sebep). Bildiren TÜM kanallar denenir, biri düşerse diğerleri sürer ve kısmi başarı satırda yazılır.
- Test: bt_link 12 (bayrak adları, iki hata metni, envanter sözleşmesi) + linkServices 7 + bağlantı sözleşmesi 11; tam paket 2036 test; canlı DOM'da 0-bildiren durumu ölçüldü (kat açık, turuncu başlık, satırlar 497 px'de sarıyor).
- VOTEX 0.4.344 Windows setup üretildi.

## 0.4.343 — 20 Ekim 2026

### Bağlantı adım adım ölçülüyor: nerede takıldığı tek satırda

- Cihaz bağlantısı artık adaptör, tarama, bağlanma, servis ve bildirim adımlarını AYRI ölçüyor: her adımın gerçek süresi, sonucu ve ölçülen ayrıntısı paneldeki tek satırda (ör. 'adaptör 9 ms · tarama 4.0 sn (7 cihaz) · bağlanma 2.1 sn · servis 143 ms · bildirim 8 ms (3 kanal) · toplam 2.9 sn') yazılıyor.
- Döküm HATA OLSA DA döner; takılan adım ✕ ile turuncu işaretlenir, uzun hata metni satırı taşırmadan yalnız durum satırında ve ipucunda durur — 'cihaz bulundu ama bağlanmadı' sorusu artık ekrandan okunur. Koşmayan adım satırda yazılmaz, ölçülmeyen süre 'süre okunamadı' der (0 ms uydurulmaz).
- Test: bt_link Dial testleri (8) + linkTrace (11) + bağlantı sözleşmesi (10); tam paket 2028 test; canlı DOM'da başarı ve hata satırı ölçüldü (497 px, yatay kaydırma yok).
- VOTEX 0.4.343 Windows setup üretildi.

## 0.4.342 — 20 Ekim 2026

### BLE'de cihaz bulunup bağlanamama düzeltildi

- Cihaz bulunuyor (PROTON) ama BAĞLAN 'Cihaz bulunamadı' diyordu: btleplug Windows'ta peripherals() yalnız aynı adaptör örneğinin taradığı cihazları döndürür, bt_link her çağrıda yeni adaptör kuruyordu. Adaptör artık süreç boyu tek (Yönetici + adaptör birlikte tutulur), tarama ile bağlantı aynı listeyi paylaşır.
- Bağlanırken cihaz listede yoksa 6 sn'lik sınırlı yeniden tarama yapılır (uygulama yeni açıldı ya da cihaz menzile döndü); hata metinleri ölçüleni söyler: 'tarama hiçbir cihaz görmedi' ya da 'N cihaz göründü', artık 'önce Cihaz Ara'ya basın' diyen ölü mesaj yok.
- Test: bt_link::tests (4) — kimlik eşleşmesi, boş tarama metni, tarama sayısı, yeniden tarama penceresi sınırı; tam JS paketi 2014 test.
- VOTEX 0.4.342 Windows setup üretildi.

## 0.4.341 — 20 Ekim 2026

### Metal eşikleri saha verisiyle sınandı

- node scripts/metalCalibration.mjs (npm run metal:calibrate) analiz arşivini tarayıp metal yayılım eşiklerinin veriyle desteklenip desteklenmediğini ölçüyor ve reports/metal-calibration/ altına rapor yazıyor.
- Ölçüm (50 vaka, 93 metal): spreadM kayıtların 93/93'ünde uzun kenarın yarısı — ayak izinden türetilmiş; ondan çıkarılan oran hep 1.00 olduğu için 0.4.340'taki ELIC adaptörü hiç sınıf üretmiyordu, kaldırıldı.
- Motorun spreadRatio (AUC 0.551), rectangularity (0.551) ve elongation (0.683) alanları oksitlenme/keskin sınıflarını ayırmıyor; bu yüzden --apply eşik yazmayı REDDEDİYOR (uydurma eşik yok, shared/metalSignature.json oluşmuyor).
- Ayrışan tek sinyal motorun kendi morphology etiketi (diffuse 68 · core_halo 11 · compact 14): ELIC metal satırı sınıfını artık oradan alıyor (diffuse/core_halo → oksitlenmiş taban metal, compact → değerli metal olasılığı, kanıt yoksa sınıf yok).
- Ölçüm: 10 yeni kalibrasyon testi + güncellenen ELIC testleri, tam paket 2014 test geçti, vite build temiz; gerçek arşivde rapor üretildi ve --apply reddi canlı doğrulandı (çıkış 1).
- VOTEX 0.4.341 Windows setup üretildi.

## 0.4.340 — 20 Ekim 2026

### ELIC metal sınıfı

- ELIC metal yapıları da artık sınıflandırılıyor: ölçülen yayılım (spreadM) / gövde ölçüsü oranı aynı eşiklerle okunuyor — geniş yayılım oksitlenmiş taban metal, dar yayılım değerli metal olasılığı, yayılım ölçülmemişse sınıf verilmiyor.
- Sınıf ve gerekçe ELIC satırından sahneye taşınıyor: 3B gövde değerli metalde kompakt, oksitlenmişte haleli çiziliyor; iki kaynak (hücre sayısı ve yapı ölçüsü) tek karar noktasına düşüyor.
- Yokluk düzeltmesi: spreadM verilmediğinde Number(null)=0 yüzünden 'yayılım 0' sanılıp değerli metal olasılığı yazılıyordu; artık 'yayılım ölçülmedi' deniyor (test kilitli).
- Ölçüm: 26 test bu dosyada (3 yeni ELIC yayılım testi dahil), tam paket 2004 test geçti, vite build ve git diff --check temiz.
- VOTEX 0.4.340 Windows setup üretildi.

## 0.4.339 — 20 Ekim 2026

### Obje türü ve metal sınıfı

- HİBRİT sahnede tespitler artık düz kutu değil türüne göre çiziliyor: tünel D-kemer, mezar alçak dikdörtgen, sandık bantlı kutu, küp döner gövde, oda-mezar duvarlı hacim; ölçülen en/boy esnetilmiyor.
- Tür ölçü bandından çıkıyor (mezar 1.6-2.4 x 0.45-1.05 m, sandık, küp, oda-mezar, tünel); bant dışı ölçüde tür uydurulmuyor, gerekçe 'bant dışı' yazılıyor.
- Metal anomalisinde yayılım analizi: geniş hale oksitlenmiş taban metal (demir/bakır), yayılımsız keskin çekirdek 'değerli metal olasılığı'; güçlü manyetik yanıtta bu iddia düşürülüyor (altın manyetik değildir) ve tarihî bağlam varsayımı metinde görünüyor.
- Obje listesi satırı ve kartı yeni Şekil/Metal alanlarını gerekçesiyle yazıyor; kemer profili tek kaynakta (legacy tünel ile aynı kural).
- Ölçüm: 23 yeni test + güncellenen sahne/satır testleri, tam paket 2001 test geçti, vite build temiz.
- VOTEX 0.4.339 Windows setup üretildi.

## 0.4.338 — 20 Ekim 2026

### Sandbox kurulum ölçümü

- Ölçülmemiş Artemis paketleri atılabilir Windows Sandbox içinde gerçekten kuruluyor (npm run installer:verify -- --run); yan etkiler makineyle birlikte atılıyor, ev sahibinde yalnız WindowsSandbox.exe çalışıyor.
- Misafir yalnız olgu topluyor (çıkış kodu, kurulan dosyalar, günlük); hüküm tek yerde (installerVerdicts.decideVerdict) veriliyor, hüküm dosyası gelmezse sonuç 'ölçülemedi' kalıyor.
- Hükümler reports/installer-verify/verdicts.json'da; tarama ölçümü statik/belge kanıtından önce okuyor, şüpheli satırlar 'ölçüldü' hükmüne dönüşüyor.
- Karantinadaki paket artık 'çalışan sürüm' sayılmıyor: işaretçi indirme yüzeyinde duran dosyayı gösteriyor.
- Windows Sandbox bu makinede etkinleştirildi (RestartNeeded: True) — gerçek ölçüm yeniden başlatmadan sonra yapılabilir; o ana kadar --run ölçüm yapmaz (çıkış 2).
- Ölçüm: 27 yeni test (karar/depo/koşum/kapılar) + karantina-işaretçi testi; tam paket 1977 test geçti.
- VOTEX 0.4.338 Windows setup üretildi.

## 0.4.337 — 20 Ekim 2026

### Kırık Artemis paketleri indirme yüzeyinden çekildi

- KURULUM_PAKETLERI kökünde duran ve kurulum ortasında 'Unknown constant' ile düşen Artemis setup'ları (0.4.151–0.4.333) artık _kirik-artemis/ altına TAŞINIYOR — silinmiyor, --restore ile geri alınıyor.
- Köke ARTEMIS-OKU.txt işaretçisi yazılıyor: hangi paket çalışıyor (en yüksek çalışan sürüm), eskiler neden çekildi, kanıt nerede.
- Yayın akışına 6c adımı eklendi (--skip-archive-cleanup atlar); ölçüm: gerçek arşivde 112 paket karantinaya alındı, 0.4.334/335/336 kökte kaldı, 1948 vitest geçti.
- VOTEX 0.4.337 Windows setup üretildi.

## 0.4.336 — 20 Ekim 2026

### Arşiv taraması

- node scripts/installerScan.mjs arşivdeki 291 setup'ı tarıyor: yalnız duman kapılı paketler (0.4.335+) gerçekten kurulup kaldırılıyor, git'teki .iss statik denetleniyor, gerisi 'ölçülemedi' diye dürüstçe raporlanıyor (reports/installer-scan/latest.md|json).
- Bulgu: {userprofile} sabiti Artemis betiğinde 0.4.151'den (git'te görünen en eski) 0.4.333'e kadar vardı — Artemis hattının tamamı kurulamıyordu, 0.4.334'te düzeltilmişti. Statik kanıt 0.4.151–0.4.173, ölçüm 0.4.333; arada kalan 90 paket aynı betik sınıfı olduğu için 'şüpheli' yazılıyor, 'kurulamaz' denmiyor. Votex (DFT_Suite) hattı statik olarak temiz.
- Sabit denetimi tek modüle taşındı (scripts/innoScript.js) — installerScript ve installerScan aynı kuralı okuyor; 12 yeni tarama testi eklendi ve arşiv boşlukları (0.4.156, 0.4.306–0.4.309, 0.4.332 vb.) raporda listeleniyor.
- VOTEX 0.4.336 Windows setup üretildi.

## 0.4.335 — 20 Ekim 2026

### Kurulum duman testi

- Sürüm yayını artık iki setup'ı geçici klasöre sessizce kurup kaldırıyor (scripts/installerSmoke.mjs, adım 6a) — derleme ve testler temizken kurulamayan paket (0.4.333 dersi) yayına çıkmıyor.
- Kurulum betiklerine SMOKETEST kapıları: süreç kapatma/eski kaldırma/runtime/ayar/DTA adımları atlanıyor, AppId -SMOKE ekli kimlik kullanıyor (gerçek Add/Remove kaydı korunur), her şey /DIR altında kalıyor, /CURRENTUSER ile UAC istemi yok.
- Ölçüm: Artemis paketi gerçekten kurulup kaldırıldı (2.3 s, 3 dosya doğrulandı); boşluklu geçici yolda da geçti; tanımsız {code:...} sabiti ve yan etki kapıları installerScript/installerSmoke testleriyle kilitli.
- VOTEX 0.4.335 Windows setup üretildi.

## 0.4.334 — 20 Ekim 2026

### Artemis kurulum sabiti düzeltmesi

- VotexArtemis kurulumu artık tamamlanıyor: Rust kontrolü tanımsız {userprofile} sabiti yerine {%USERPROFILE} ortam değişkenini okuyor; kurulum ortasındaki 'Runtime error … Unknown constant userprofile' hatası kalktı.
- Regresyon kapısı: scripts/installerScript.test.js tüm .iss dosyalarındaki Inno Setup sabitlerini izinli listeyle karşılaştırır — tanımsız sabit (ör. userprofile) testte düşer, kullanıcıya ancak kurulum anında görünmez.
- Ölçüm: vitest tümü geçti, kurulum betiği testi 5/5 (bilinmeyen sabit yakalanıyor, GUID/ön-işlemci/ortam değişkeni sabit sayılmıyor); iki setup yeniden üretildi ve kanal doğrulandı.
- VOTEX 0.4.334 Windows setup üretildi.

## 0.4.333 — 20 Ekim 2026

### Dikdörtgen olmayan taramada boş hücreli matris

- Dikdörtgen olmayan tarama (10/10/9) artık matris kurar: satır en uzun geçişe göre, eksik hücre BOŞ; 2D harita o hücreyi kesikli çerçeveyle çizer ve numaralamaz, 3B ızgara 'Adım N' etiketi üretmez, tıklama ölçülmemiş adım seçmez.
- Belgeye geçiş başına ÖLÇÜLEN adım sayısı (segment_steps) yazılır: motor her geçişi kendi sayısıyla böler; matris çarpımı ölçüm satırını aşsa da (10×3 = 30 > 29) reddetmez, uydurma adım üretmez.
- Matris durum satırı boş hücreyi uyuşmazlık saymaz ('10×3 = 29 adım · 1 hücre boş · analiz eşleşti'); önizleme detayı '1 boş hücre' yazar.
- Ölçüm: vitest 1894 test geçti, Rust legacy sözleşmesi 65 test geçti (uçtan uca 30 hücrede 29 numara ve 1 boş, segment_steps 10/10/9 -> 29 adım, boş hücreye tıklama null).
- VOTEX 0.4.333 Windows setup üretildi.

## 0.4.331 — 20 Ekim 2026

### Geçiş sınırlarını sürükleyerek düzeltme

- Önizlemede geçiş sınırları sürüklenebilir: tutamak en yakın ölçüm noktasına yapışır, komşu sınırları ve en az 2 nokta kuralını aşmaz.
- Hatlar ⇄ ile birleştirilir, ✂ ile ortadan bölünür, ↺ ile otomatik çıkarıma dönülür; çıkarılamayan tek hat da bölünerek onarılabilir.
- Onayda düzeltilmiş aralıklar analize gider: segment_ranges belgeye yazılır, matris düzeltilmiş geçişlerden türetilir, not 'geçişler elle düzeltildi' der; iptalde hiçbir şey yazılmaz.
- Ölçüm: vitest 1890 (sınır matematiği, tutamak/denetim basımı, gerçek bağlayıcıda sürükleme ve kırpma, düzeltilmiş aralık -> matris -> 2D numara); canlı DOM'da sınır 10->6, ⇄ 2 geçiş, ✂ 3 geçiş, ↺ 10x3 matris; denetim satırı 483x28 px kırpmasız.
- VOTEX 0.4.331 Windows setup üretildi.

## 0.4.330 — 20 Ekim 2026

### Çapraz ve eğrisel taramada geçiş çıkarımı

- Geçiş sınırı artık eksene bağlı değil: yürüyüş yönü takip edilerek dönüşler bulunur; 45°/30° çapraz hatlar, yay biçiminde eğrisel hatlar (90–180°), yelpaze ve 3 noktalı kısa hatlar bölünür.
- Uydurma bölme yok: her geçiş kendi yönünde ilerlemek zorunda (kord/yol >= %50); dağınık sıçramada segment üretilmez ve önizlemede neden ölçülen satırlarla yazılır.
- Güvenilmez geçişte noktalar soluk kesikli tek hat olarak çizilir (numara verilmez) ve yeni uyarı bloğu ölçülen sebebi gösterir; matris türetilemeyen taramada ayrı başlıkla matris gerekçesi yazılır.
- Ölçüm: vitest 1854 (çapraz/eğrisel/yelpaze/kısa hat/dağınık veri, önizleme uyarı yuvası, dönüşümde segment_ranges+matris); canlı DOM'da çapraz önizleme 10x3 matris ve güvenilmez yayda 3 satırlık uyarı bloğu kırpmasız.
- VOTEX 0.4.330 Windows setup üretildi.

## 0.4.329 — 20 Ekim 2026

### Geçişlerden matris, otomatik hücre numarası

- CSV/DAT geçişlerinden satır×sütun türetilir; 2D hücre numaralandırma elle giriş olmadan kurulur. Dikdörtgen olmayan taramada matris üretilmez ve önceki dosyanın matrisi temizlenir.
- VOTEX 0.4.329 Windows setup üretildi.

## 0.4.328 — 20 Ekim 2026

### Otomatik tarama matrisi

- CSV/DAT geçişlerinden matris satır×sütun türetilir; 2D hücre numaralandırması elle giriş olmadan kurulur. Dikdörtgen olmayan taramada matris üretilmez, sebep yazılır.
- VOTEX 0.4.328 Windows setup üretildi.

## 0.4.327 — 20 Ekim 2026

### Geçiş önizlemesi · onaylı ölçüm içe aktarma

- CSV/DAT ölçümünde nokta sırasından çıkarılan serpantin geçişleri artık analizden ÖNCE küçük 2D önizlemede görünüyor: hatlar geçiş başına renkli çizgi, başlangıçlar numaralı halka; ölçü alanı ve nokta sayısı yazılı.
- Operatör onaylayana kadar motor çağrılmıyor; iptal analizi başlatmıyor. Önizleme dönüşümün kendi noktalarını çizer, yeni bir geçiş kuralı üretmez; güvenilmez çıkarımda noktalar tek hat olarak gösterilip sebep yazılır.
- Ölçüm: legacyPassPreview.test.js + legacyPassPreviewPanel.test.js + legacyInputWiring.test.js; canlı Artemis panelinde 3 geçişli serpantin önizlemesi görsel olarak doğrulandı.
- VOTEX 0.4.327 Windows setup üretildi.

## 0.4.326 — 19 Ekim 2026

### Serpantin geçişleri otomatik

- CSV/DAT nokta sırasından serpantin hatları çıkarılır (legacyScanPasses.detectScanPasses) ve belgeye segment_ranges yazılır; adım listesi tarama matrisi girilmeden kurulur.
- Kural: tarama ekseninde yön değişimi geçiş sınırıdır; sınır yeni hattın İLK noktasına taşınır, hat içi jitter ve tekrar örnek bölme üretmez. Aynı yönde taranan hatlarda geri sıçrama da sınırdır.
- Güvenilmezse (eğrisel dağılım, tek hat, çok parçalı sıçrama, 12'den az nokta) segment ÜRETİLMEZ — panel sebebi yazar, motor matrise/tek geçişe düşer. Uydurma bölme yok.
- Ölçüldü: 10 geçiş testi + 3 dönüşüm testi; gerçek panel yolunda 3 geçişli serpantin -> segment_ranges [[0,10],[10,20],[20,30]]; Rust sözleşmesi 36 nokta -> 3 adım; vitest 1800, build + Artemis build, cargo check temiz.
- VOTEX 0.4.326 Windows setup üretildi.

## 0.4.325 — 19 Ekim 2026

### CSV/DAT dik çekim girdisi

- LEGACY3DMAG dosya kapısı JSON yanında CSV/DAT metnini de kabul eder (pick_legacy_input); Case Package içe aktarma JSON'a kilitli kalır.
- CSV/DAT noktaları tek saf dönüşümle legacy scan tablosuna çevrilir: skaler → bx, by/bz = 0; ızgara değeri sqrt(bx²+by²+bz²) = |skaler| birebir korunur. Konum veri sınırına çekilir.
- Birim operatörden (m/cm/mm/piksel); pikselde alan ölçüsü istenir. Küre CSV'si, ikili .dat ve 4'ten az nokta dürüst hatayla reddedilir.
- Ölçüldü: yeni 12 dönüşüm testi + 6 bağlantı testi + legacy motoru sözleşme testi (36 nokta, 36'sı adımlarda), vitest 1787, build + Artemis build, cargo check temiz.
- VOTEX 0.4.325 Windows setup üretildi.

## 0.4.324 — 19 Ekim 2026

### Yeniden bağlanma hedefi kimlikten gelir

- Otomatik yeniden bağlanma hedefi uydurulmaz: seri oturum port/baud ile, BLE yalnız elle başarılı bağlantıdaki cihaz kimliğiyle hedeflenir. Pencere yeniden yüklendiğinde BLE durumundaki ada bakıp yanlış cihaza bağlanma denemesi yapılmaz.
- VOTEX 0.4.324 Windows setup üretildi.

## 0.4.323 — 19 Ekim 2026

### Cihaz oturumu tek kaynak · otomatik yeniden bağlanma

- CİHAZ BAĞLANTISI ve CANLI 3D aynı oturumu okur: bağlantı, kayıt, sağlık ve tur vaka kimliği tek kaynakta tutulur; CANLI 3D'de başlatılan kayıt diğer panelde anında görünür ve vaka iliştirmesi aynı yoldan yapılır. Bağlantı koparsa aynı taşıma/port ile 5 denemeye kadar üstel beklemeyle yeniden bağlanılır; elle kesme ve Bitir yeniden bağlanmaz.
- VOTEX 0.4.323 Windows setup üretildi.

## 0.4.322 — 19 Ekim 2026

### Cihaz alan eşleme önerisi + bağlantı sağlığı bekçisi

- Alan eşleme ekranı gelen veri envanterinden gerekçeli öneri üretir (ad eşleşmesi + tekrar eden değer/yön adımları); ✨ düğmesi öneriyi tek yoldan kaydeder, eksik öneri yazılmaz.
- Bağlantı sağlığı bekçisi: gerçek sayaç farkından paket hızı ve sessizlik satırı (4 sn); CANLI 3D aynı ölçümü okur, bağlıyken veri durması görünür.
- Ölçüm: 135 dosya / 1748 test yeşil (34 yeni); build + cargo check temiz, gerçek arayüzde öneri dökümü ve düğme durumu kontrol edildi.
- VOTEX 0.4.322 Windows setup üretildi.

## 0.4.321 — 19 Ekim 2026

### CANLI 3D sekmesi: canlı akış, kayıt ve oynatma

- Raya ayrı CANLI 3D sekmesi: cihaz akışı son analizin metraj çerçevesinde artımlı yüzey olarak büyür; ızgara, derinlik ve yapı tespiti HİBRİT analizinde kalır.
- Oturum kaydı aynı Rust kaydıyla tutulur (session_record); kayıt diskten seçilip aynı çözümleyiciyle kare kare oynatılır (pick_session_recording, load_session_recording, 32 MB sınır + kırpma uyarısı).
- Ölçüm: 39 yeni JS testi (akış planı/metinleri, sahne eşlemesi, GERÇEK panel yolu) + 4 Rust kayıt-okuma testi; tüm JS paketi 1714 test yeşil, gerçek arayüzde sekme + 3B yüzey kontrol edildi.
- VOTEX 0.4.321 Windows setup üretildi.

## 0.4.320 — 19 Ekim 2026

### Hibrit: görüntü + veri aynı turda

- Veri kaynağı artık görüntüyü yok saymıyor: ELIC ızgarası veri çerçevesine hizalanıp hücreler birleşiyor; 2D harita, 3B yüzey, derinlik ve yapı tespiti tek birleşik ızgarayı okur. Görüntü + CSV yolunda da yüzey ELIC hücreleri yerine füzyon hücrelerinden çizilir (tek yüzey). Kaynak dökümü görüntü+veri hücrelerini ayrı sayar.
- VOTEX 0.4.320 Windows setup üretildi.

## 0.4.319 — 19 Ekim 2026

### Hibrit veri kaynağı: görüntü olmadan 2D harita ve 3B yüzey

- Cihaz akışı ve CSV ölçümleri artık hibritin TEK hücre sözleşmesine (ui/hybrid/dataGrid.js) giriyor: hücreler metraj çerçevesi üzerinde indekslenir, veri çerçeveden küçükse ortalanır, hücre başına nokta ortalaması ve ölçüm sayısı (destek) tutulur, ölçümsüz hücre delik kalır, ızgara çözünürlüğü ölçüm sıklığından türer. Panelde kaynak seçimi (Görüntü/Veri) + cihaz akışından/Veri sekmesinden al; veri kaynağı görüntü GEREKTİRMEZ ve aynı 2D harita + 3B yüzey + derinlik + yapı tespiti yolunu besler. Yüzey kabartması SURFACE_RISE_M (0,8 m) ile kırpılır: aralığı aşan tek anomali 7,7 m kuyu çizmiyordu; ölçüm değeri korunur.
- VOTEX 0.4.319 Windows setup üretildi.

## 0.4.318 — 19 Ekim 2026

### Oturum kaydı yalnız bu turun vakasına iliştirilir

- Otomatik iliştirmenin hedefi artık bu cihaz turunun kendi vaka kaydı (_runCaseId): açık arşivde eski bir vaka seçili olsa bile yeni oturumun ham verisi ona yazılmaz. Kayıt 'Durdur' ile kapatıldığında da turun vaka kaydı varsa kendiliğinden iliştirilir; yeni kayıt ve akış sıfırlama tur kimliğini temizler. Karar/atlama metinleri tek kaynaktan (sessionRecord) okunur, sözleşme kaynak testiyle kilitli.
- VOTEX 0.4.318 Windows setup üretildi.

## 0.4.317 — 19 Ekim 2026

### Oturum kaydı taramayla birlikte otomatik arşivlenir

- ⏹ Bitir ve Kaydet sonrası oturum kaydı o turun vaka kaydına kendiliğinden iliştirilir: yalnız durmuş ve bayt taşıyan kayıt kopyalanır (açık/boş kayıt sebebiyle atlanır), aynı vaka tekrar kopyalanmaz ve bağlantı kesilince yerel kayıt yolu korunur. RAW kutusu '✔ vaka arşivinde' yazar; elle düğme gerekmez.
- VOTEX 0.4.317 Windows setup üretildi.

## 0.4.316 — 19 Ekim 2026

### Oturum kaydı vaka arşivine iliştirilir

- Oturum kaydı (session_record.bin) vaka klasörüne iliştirilir: RAW kutusundaki 'Arşive iliştir' kaydı açık vaka kaydına tam bayt kopyalar, künye + SHA-256 meta/index'e yazılır ve arşiv bütünlük doğrulamasına girer. Arşiv satırındaki kayıt işareti künye + hex önizlemesini açar, 'Klasörde göster' dosyayı seçer; yarım (açık) kayıt reddedilir.
- VOTEX 0.4.316 Windows setup üretildi.

## 0.4.315 — 19 Ekim 2026

### Uzun taramalar için eksiksiz oturum kaydı

- Oturum kaydı artık ham baytları anında diske yazıyor: 256 KB halka tampon gibi kırpmıyor. recordings/cihaz-<taşıma>-<zaman>.bin dosyasının yanına taşıma, port, baud, başlangıç/bitiş ve bayt sayısını taşıyan .meta.json düşüyor; yazma hatası panelde 'yarıda' olarak görünüyor. Bağlantı kesilince kayıt kendiliğinden kapanıyor, aynı dosyaya sonraki oturum karışmıyor.
- VOTEX 0.4.315 Windows setup üretildi.

## 0.4.314 — 19 Ekim 2026

### Satır sonu göndermeyen cihazlara çerçeve çözümleyici

- Cihaz satır sonu göndermiyorsa gelen bayt artık kendi öğrenilen çerçevelere bölünüyor: satır sonu varsa satır, ilk bayt {/[ ise bitişik JSON, yoksa otokorelasyonla bulunan sabit kayıt boyu. 4096 bayta kadar boy bulunamazsa 64 baytlık pencereler kullanılır ve panel 'ayırıcı öğrenilemedi' der. İkili çerçevelerde alan adı uydurulmaz: boy sayacı ve ilk bayt örneği gösterilir.
- VOTEX 0.4.314 Windows setup üretildi.

## 0.4.313 — 19 Ekim 2026

### Cihaz alanlarını konum/manyetik rollerine eşle

- Gelen veri envanterindeki alanlar artık Konum X/Y, Manyetik Bx/By/Bz ve Ölçüm değeri rollerine elle eşlenebiliyor; eşleme cihaz başına (serial:COM5 / ble:ad) hatırlanıyor. Eşleme tamamsa analiz ve canlı harita sütunları kanonik adlara çevrilir; eksik rolde yarım uygulanmaz ve durum satırı hangi rolün eksik olduğunu söyler. Akışta görünmeyen kayıtlı alan seçenek olarak korunur ve işaretlenir.
- VOTEX 0.4.313 Windows setup üretildi.

## 0.4.312 — 19 Ekim 2026

### Cihazda akan tüm veri alanları görünür

- Seri port/Bluetooth SPP ile bağlanan cihazın gönderdiği alanlar bağlantı anında envanterde görünür: alan · tür · ölçülen aralık · son değer. x, y, z, data dışındaki alanlar da listelenir; çerçeve biçimleri, çözülemeyen ve yarım kalan satırlar ayrı sayılır. Ham bayt dökümü değişmedi.
- VOTEX 0.4.312 Windows setup üretildi.

## 0.4.311 — 18 Ekim 2026

### Çekim kalitesi eşikleri gerçek karelerde ölçüldü

- Çekim kalitesi hükmü görüntü kartında TEK satır: yüklemede yapısal ölçüm (şerit · palet · çözünürlük), analizden sonra aynı satır eşleşme/eşik dışı kanıtıyla tazelenir; hüküm analizi ENGELLEMEZ ve yalnız kötüleşir (uygun değil → uygun olmaz).
- AYIRT EDİCİLİK ÖLÇÜLDÜ: 3 gerçek ELIC karesi × 8 bozulma = 24 koşum. Kırpma %20 eşiği YANLIŞ ALARM üretiyordu (parlaklık ×1,35: kırpık %21 ama eşleşme %98,5, dolu hücre 1213→1277) ve aynı bozulma bir karede %16'da kalıp hiç tetiklenmiyordu — kırpma artık HÜKÜM VERMEZ, yalnız title'da ölçülür. px/hücre sınırı 3 → 2 (200 px kırpmada 2,8 px/hücre ile %83–99 eşleşme vardı).
- Düzeltmeden sonra 12 sağlıklı-makul varyantın HİÇBİRİ uyarı üretmiyor; gri harita ve 60×40 dejenere kare yakalanıyor. BİLİNEN KAÇIRMA belgelendi: +60° ton kayması %97–99 eşleşiyor (paletin başka geçerli rengine düşüyor) — eşik gevşetmek yerine sınır yazıldı; düz palet eşiği 24 koşumda hiç tetiklenmedi (nöbetçi).
- Ölçüm: 119 dosya / 1516 test yeşil (imageQuality 24 test: kırpma hüküm vermez · 2,8 px/hücre yanlış alarm değil · ton kayması sınırı); npm run build temiz; git diff --check temiz.
- VOTEX 0.4.311 Windows setup üretildi.

## 0.4.310 — 18 Ekim 2026

### Isı görünümü eklemeli katman + kalıcı saydamlık

- Isı görünümü artık EKLEMELİ KATMAN: taban yüzey ve 2D harita renkleri analizde bir kez yazılır (saf manyetik) ve görünüm geçişi onları ASLA yeniden yazmaz; ısı ayrı katmanda (SUPPORT_HEAT_LAYER, tabanın çocuğu, 1 cm üstte, polygonOffset) durur, geometri/kamera/kadraj kıpırdamaz.
- 3B ısı saydamlığı kaydırıcısı (#unified-heat-opacity, %10-100, varsayılan %60): katman tabanın geometri kopyası olduğu için tam opakken manyetik kabartmayı örtüyordu; kaydırıcı yalnız material.opacity yazar, 2D harita/analiz/kamera ellenmez ve %100'de not saydamlık iddiası yazmaz.
- Saydamlık OTURUMLAR ARASI KALICI: ui/app/uiMemory.js -> hybridHeatOpacity (0-1 kesir; kesir olmayan kayıt yok sayılır, canlı tercih ezilmez); yazan tek yol kaydırıcı, geri yükleme restoreHybridMemory, Arayüz belleğini sıfırla canlı değeri %60'a döndürür ve kaydı yeniden YAZMAZ; tanı dökümüne satır eklendi.
- Ölçüm: 118 dosya / 1492 test yeşil (gridRender +3, supportHeatView +1 gerçek kaydırıcı olayı, hybridMemory +2, uiMemory kapsamı); applyHeatOpacity yazmadığında ve restore satırı kaldırıldığında testler mutasyonla kırmızıya düştü; canlı tarayıcıda %35 kaydedildi ve yeniden açılışta geri geldi.
- VOTEX 0.4.310 Windows setup üretildi.

## 0.4.309 — 18 Ekim 2026

### HİBRİT analizi ayrı iş parçacığında + gerçek ilerleme çubuğu; CSV füzyonu 10× hızlandı

- **Grid çıkarımı artık WORKER'da** (`ui/hybrid/gridWorker.js` + `gridWorkerClient.js`): görüntü ana iş parçacığında tuvale çizilip pikselleri okunur (ölçüldü: 1869×1028 için **6 ms**) ve **transfer** edilir; piksel sınıflaması ayrı iş parçacığında koşar. Hesap TEK kaynaktır (`imageProcessor.extractMagneticGrid`) — worker'a kopyalanmış algoritma yok; iki yolun grid hash'i ve maske sayıları **birebir aynı** (oda22 + 3840×1080 gerçek karelerle ölçüldü).
- **Worker analizler arasında YAŞAR** (boşta 30 s sonra kapanır): her analizde yeni worker açmak JIT'i sıfırlıyordu — ölçüldü aynı worker'da 384 → 321 → 304 ms, satır içi ~290 ms; yani soğuk worker ~90 ms ekliyordu. Mesajlar `id` taşır (geç mesaj başka isteğe karışmaz); worker kurulamaz/yanıt vermezse satır içi yola düşülür, detached buffer görüntüden YENİDEN okunur ve panel `mode` ile hangi yolda koştuğunu dürüstçe yazar.
- **Gerçek ilerleme** (`ui/hybrid/analysisProgress.js`, saf + testli): aşama tablosu (hazırlık · renkler sınıflanıyor · grid indirgeniyor · kaynaklar birleştiriliyor · derinlik · yapılar · 3B sahne) tek kaynaktır; `extractMagneticGrid` ~50 satırda bir `onProgress` raporlar, panel `#unified-progress` çubuğunu/etiketini/yüzdesini basar. Panelin `Grid` satırı hangi iş parçacığında koştuğunu ve o adımın ölçülen süresini yazar.
- **CSV'li gerçek vakada BÜYÜK darboğaz bulundu**: `runUnifiedAnalysis` füzyonu **iki kez** çağırıyordu (ilki yalnız `console.log` için). 16 386 CSV noktalı gerçek veride tek `fuseDataSources` **1 376 ms** sürüyordu (hücre başına 16 bin mesafe taraması) → toplam 2.5–2.7 s. İki düzeltme: (1) ikinci çağrı kaldırıldı (log ikinci çağrının stats'ından yazılır), (2) `dataFusion` komşu araması **tekdüze kova indeksine** geçti (`buildSpatialIndex`/`nearestFromIndex`; kova genişliği = arama yarıçapı → 3×3 komşuluk yarıçapı tam kapsar). Eşit mesafede dizi sırası korunur (kararlı `sort` + özgün indeks eşitlik bozucu) — sonuç **bit-bit aynı**.
- **Sonuç (ölçüldü, görünür sekme, aynı makine)**: 16 386 CSV noktalı 1869×1028 karede tam analiz **2.5–2.7 s → 463–552 ms**; 3840×1080 karede **372–493 ms**; panelin `Süre` satırı **492 ms**, `Grid` satırı **ayrı iş parçacığı · 319 ms**. CSV'siz 4K analiz 288 ms ve **>50 ms'lik tek bir uzun görev yok**; 16k CSV'de en uzun ana iş parçacığı görevi **60 ms** (füzyon).
- **Parity (kilitli)**: gerçek 16 386 noktayla 4 017 füzyon hücresinin TAMAMI tam-tarama referansıyla (komşu listesi, `csvCount`/`imageCount`, ağırlıklı ortalamalar) **birebir eşit**; `dataFusion.test.js` +3 test (kova ↔ tam tarama sırası, sıfır/negatif yarıçap, gerçek boyutlu füzyon). Yeni `gridWorker.test.js` (9 test): worker ↔ satır içi sonuç eşitliği, piksel buffer'ının TRANSFERİ (ana tarafta detached), ilerleme monotonluğu, worker'ın yeniden kullanımı, hata → satır içi geri dönüş + yeniden okuma, yüzde/etiket tek kaynağı. Tam paket **1476 test yeşil**.
- **Ölçüm koşulu**: canlı sayılabilir kare (rAF) ölçümü görünür sekmede alındı (panel koşumunda 47 kare / 61 ilerleme adımı); sekme gizliyken Chromium arka plan iş parçacığını da kısıyor ve süreler şişiyor — bu yüzden karşılaştırmalar görünür sekmede yapıldı. Paketlenmiş Tauri derlemesinde ölçülmedi.
- Kalan sınır: ana iş parçacığında kalan kısım sahne çizimi + CSV füzyonu (16k noktada ~60–130 ms); füzyon worker'a taşınmadı çünkü 16 bin noktanın kopyalanması kazancın bir kısmını geri alıyor ve ölçüm tek uzun görevi 60 ms'ye indirdi.
- VOTEX 0.4.309 Windows setup üretilmedi (kaynak + test).

## 0.4.308 — 18 Ekim 2026

### Analiz süresi: grid çıkarımı ve derinlik analizi ölçüldü ve hızlandırıldı

- **Ölçüm** (gerçek ELIC kareleri: 1869×1028 · 1872×1093 · 3840×1080; 0.7M–4M harita pikseli, 1028–1093 renkli LUT): analiz süresinin neredeyse tamamı grid çıkarımıydı — 0.97–2.75 s, 3840×1080 karede **14.6–17.9 s**. Suçlu ölçüldü: `bestLutMatch` her piksel için LUT'un TAMAMINI (bir girdi = görüntünün bir satırı) tarıyordu; 4M piksel × 1080 girdi ≈ 4 milyar mesafe hesabı. Piksel başına ayrıca iki nesne tahsisi vardı (`rgbToHsv` + eşleşme sonucu).
- **Düzeltme 1 — renk önbelleği** (`imageProcessor.extractMagneticGrid`): sınıflama yalnız `(r,g,b)` ve LUT'a bağlı olduğu için aynı renk artık BİR kez dönüştürülür/aranır (`Map` + yatay düz alanlar için tek kare `lastKey` kısayolu). Ölçüldü: 0.7M–4M piksel aslında **26k–55k ayrık renk**ten oluşuyor. LUT araması düz tipli dizilere (`lutChannels` → `nearestLutMatch`) taşındı; ağırlıklar yine tek kaynaktan (`HSV_DIST_WEIGHTS`) okunur ve `hsvDist` ile **bit-bit aynı** sonucu verir (testle kilitli). Yazma-only `maskPos`/`maskNeg` dizileri (2 MB) kaldırıldı.
- **Düzeltme 2 — derinlik komşu indeksi** (`depthAnalysis.analyzeDepth`): `grid.find(c => c.gx === nx && c.gy === ny)` hücre başına 129 kez tüm diziyi tarıyordu (4096 hücrede ~2 milyar karşılaştırma). `buildCellIndex` (gy → gx → hücre) O(1) arama yapar, `Array.find` semantiği korunur (İLK eşleşme kazanır, sınır kontrolü aynı).
- **Sonuç (ölçüldü, aynı makine, 3–4 koşum)**: çıkarım **0.97–2.75 s → 0.17–0.28 s** (3840×1080: **14.6–17.9 s → 0.17–0.24 s**, ~60–100×); derinlik **0.10–0.95 s → 4.8–15.4 ms**; tam analiz (`runUnifiedAnalysis`) 0.53/0.39/1.14 s → **0.17–0.26 s**. Gerçek panelden (sürükle-bırak + `🚀 BAŞLAT`) operatörün gördüğü `Süre` satırı: **301 ms** (1869×1028) ve **227 ms** (3840×1080) — değişiklikten önce çıkarım tek başına 2.5 s / 16 s olduğu için bu satır ~2.9 s / ~16 s okuyordu.
- **Sonuç DEĞİŞMEDİ (kilitli)**: beş gerçek karede grid hücre sayısı + ilk hücre nT değerleri + `matchRate` birebir aynı; derinlik hücreleri eski `find` algoritmasının referansıyla **bit-bit eşit**. Yeni testler: `imageProcessor.test.js` (+3: `nearestLutMatch` ↔ `hsvDist` taraması, boş LUT, renk önbelleği ↔ piksel-piksel referans + hücre/maske eşitliği) ve `depthAnalysis.test.js` (+1: indeks ↔ dizi taraması, delikli ve çift kayıtlı gridde). Tam paket **1463 test yeşil**.
- **İlerleme göstergesi EKLENMEDİ**: analiz senkron koşuyor, aynı blok kare boyamadığı için çubuk donmuş görünürdü; süre düşürüldüğü için göstergesiz de algılanabilir bir bekleme yok. Operatöre görünen ölçüm zaten panelin `Süre` satırıdır (`result.elapsed`).
- Kalan sınır: LUT uzunluğu görüntü yüksekliğine eşit olduğu için renk başına tarama hâlâ görüntü boyuyla büyür (renk başına ~4.5 µs); ölçülen en kötü durum 0.28 s. `gridRes` ya da kare çözünürlüğü büyürse yeniden ölçülmeli.
- VOTEX 0.4.308 Windows setup üretilmedi (kaynak + test).

## 0.4.307 — 18 Ekim 2026

### Isı görünümü hücre KAYNAĞINI da okutur (görüntü / CSV / füzyon)

- Isı görünümü renkle yalnız desteğin MİKTARINI kodluyordu: "bu hücre sıcak çünkü görüntüde yoğun eşleşme var, yoksa çünkü CSV noktaları buraya düşüyor?" sorusu haritada okunamıyordu. Kaynak renk kanalına giremez (orası destek): hücrenin içine çizilen ÇİZGİ deseniyle yazılır — yalnız CSV = tek eğik çizgi (╱), görüntü+CSV = çapraz desen (▨), yalnız görüntü İŞARETSİZ (çoğunluk; her hücreyi işaretlemek haritayı metne çevirirdi). Desen yalnız ISI görünümünde çizilir (manyetik görünümde rengi zaten nT okutuyor) ve çizgiler hücre sınırında kalır.
- Karar tek kaynakta: `sourceMask.cellSourceMask` kaynağı `sources` → `imageCount`/`csvCount` → `pixelCount` sırasıyla okur ve kanıt yoksa "görüntü" UYDURMAZ; `sourceMask.sourceBreakdown` sayaçları üretir; `gridRender.densifyGrid` kaynak bit maskesini hücre KONUMUNA yazar (`sources`), `gridRender.sourceHatchSegments` çizim geometrisini verir, `sourceBreakdownText`/`mapLegendLines`/`supportViewNoteText` metni yazar. Panel deseni/sayıyı yeniden türetmez — `unifiedAnalysis` sonucu `sourceSummary` taşır.
- Künye kaynak ekler: "╱ yalnız CSV · ▨ görüntü+CSV · işaretsiz = görüntü" satırı YALNIZ CSV katkılı hücre varsa yazılır; kaynağı okunamayan hücre varsa ayrıca "? kaynak okunamadı N hücre" denir. Durum notu haritanın dökümünü sayıyla yazar ("Haritada kaynak: 812 görüntü · 143 görüntü+CSV · 27 yalnız CSV"); kaynak dökümü yoksa cümle ÜRETİLMEZ, künye kutusu ölçülen metne göre büyür.
- Ölçüm: `supportHeatView.test.js` (9 → 17 test) desen geometrisini (yalnız CSV 1, füzyon 2 çizgi, hücre içinde), lejant/not metinlerini ve ÜRETİM YOLUNU kilitler: kimlik hizalamalı CSV ile gerçek analizde haritanın çizdiği desen birebir `densifyGrid` + `sourceHatchSegments` çıktısıdır, görüntü hücreleri temiz kalır, CSV'siz analizde döküm tamamen görüntüdür ve desen çizilmez. `sourceMask.test.js` +2 test (sınıflandırma sırası, döküm toplamı). Tam paket 1459 test yeşil. Canlı tuval ölçümü (480 px harita, 130 işaretli hücre): desen kontrastı en fazla 182/255, ortalama 58/255, harita alanının %3.2'si — okunur ama haritayı ezmiyor.
- **Isı geçişi maliyeti GERÇEK büyük ELIC karelerinde ölçüldü** (1869×1028 · 1872×1093 · 3840×1080; 1213–4092 hücre; 30 koşum, 5 ısınma): yüzey boyama medyanı 0.4–1.0 ms, 2D harita yeniden çizimi 1.4–5.2 ms, tam tıklama (yüzey + harita + hedef tuvale kopya) medyanı 1.8–5.2 ms ve p95 ≤ 8 ms; analizden sonraki İLK (soğuk) tıklama 2.5–8.6 ms. Etkileşimi yavaşlatan bir durum YOK — bu yüzden tazeleme kare birleştirmesine (`scheduleLiveTiers`) BAĞLANMADI (ölçümsüz bir zamanlama yolu yazılmadı). En kötü gerçekçi durum (4096 hücre dolu + her hücrede CSV katkısı → desen tüm haritada, tam tıklama): medyan 6.1–7.6 ms · p95 ≤ 11.6 · max 14.8 ms; hâlâ kare bütçesinin (16.7 ms) altında.
- Kaynak deseninin EK maliyeti ayrı ölçüldü: aynı yoğun füzyon grid'inde desenli ısı haritası 7.6–8.4 ms, desensiz manyetik haritası 4.2–7.2 ms — desen hücre başına bir çizgi yolu ekler; toplam maliyetin asıl kaynağı `gridRes` 64 çizimi (4096 hücre), görüntü boyutu değil (3840×1080 kare 1869×1028 ile aynı sınıfta).
- Gerileme kapısı canlı doğrulama listesine eklendi ([e2e_panel_framing_page.js](scripts/e2e_panel_framing_page.js)): GERÇEK düğmeye 5 tıklamanın medyanı ≤ 33 ms (2 kare) olmalı ve koşumlar raporlanır; eşik aşılırsa tazeleme mevcut kare birleştirmesine bağlanmalıdır. Ölçüm sayfası geçiciydi, kaldırıldı.
- VOTEX 0.4.307 Windows setup üretilmedi (kaynak + test).

## 0.4.306 — 18 Ekim 2026

### Hücre desteği ayrı bir ISI görünümü (2D harita + 3B yüzey)

- HİBRİT'te tek düğme hücre rengini değiştirir: manyetik değer ↔ ÖLÇÜLEN DESTEK (hücreyi besleyen ölçüm sayısı). Renk 0…en yüksek desteğe normalize edilmiş ısı rampasıdır; desteği olmayan hücre DELİK kalır (uydurma ısı/ölçüm yok) ve `null` destek de delik sayılır — "en az ölçülmüş hücre" gibi boyanmaz.
- Görünüm GEOMETRİYE dokunmaz: kabartma ölçülen manyetik yüzeydir; yüzey vertex konumları, sahne kadrajı ve kamera değişmez (ölçüldü: konum dizisi birebir aynı, kadraj kutusu ve kamera eşit). Bu yüzden aç/kapada kadraj tazelemesi çağrılmaz.
- Tek karar yeri `gridRender`: `setSupportHeatView`/`isSupportHeatView` (tercih) · `supportHeatColor`/`mapCellColor`/`applySurfaceView` (renk) · `supportScaleText`/`mapLegendLines`/`supportViewNoteText`/`supportViewButtonText` (metin). 2D harita ve 3B yüzey aynı fonksiyonları okur; panel yalnız çağırır/basar. Lejant ısı görünümünde ölçülen aralığı ("destek 1–9 ölçüm") ve kabartmanın manyetik yüzey olduğunu yazar.
- Analiz sonucu 2D harita çizimi tek yoldan geçer (`unifiedPanel.renderUnifiedMap`): analiz ve görünüm düğmesi aynı fonksiyonu çağırır, analiz TEKRAR KOŞMAZ ve destek özeti (`result.supportSummary`) lejanta taşınır.
- Ölçüm: yeni test `ui/hybrid/__tests__/supportHeatView.test.js` (9 test) — rampa/delik/lejant/düğme metinleri + ÜRETİM YOLU: sentetik ELIC ekranıyla gerçek analiz, GERÇEK düğme bağlayıcısı tetiklenir; 3B yüzey renkleri ısı rampasına döner, 2D haritanın çizdiği hücre renkleri birebir ısı rampasıdır (manyetikten farklı), kamera/kadraj/geometri sabit kalır, geri dönüşte manyetik renkler gelir. Tam paket 1449 test yeşil.
- VOTEX 0.4.306 Windows setup üretilmedi (kaynak + test).

## 0.4.305 — 18 Ekim 2026

### Hibrit goruntu cercevesi olculur

- Hibrit goruntu hattinda serit/harita cercevesi artik OLCULUR: sabit 20 px varsayimi ve tiklamanin tuvalin tamamina gore normalize edilmesi kaldirildi - tiklamali hizalama ile izgara ayni x uzayinda (eski kayma: 150 px goruntude ~4.7 m).
- Gercek ELIC cekimlerinin cogunda sol kenarda renk seridi YOKTUR; cerceve bunu no-strip olarak soyler ve panel durum satiri olcumu yazar (uydurma serit yok).
- Tek tonlu dikey gradyan serit sayilmaz: bu kapi olmadan gercek cekimde mavi alan 56 px yanlis serit veriyordu (olculdu).
- Olcum: 24 gercek cekim no-strip; sentetik 12/20/34 px seritler olculdu; yeni test dosyasi ui/hybrid/__tests__/imageFrame.test.js (16 test); tum JS testleri 1410.
- VOTEX 0.4.305 Windows setup üretildi.

## 0.4.304 — 16 Ekim 2026

### Hassasiyet çubuğu: KARE birleştirmesi ve okuma bariyeri

- Çubuk sürüklenirken AĞIR tazleme kare başına BİR kez koşar (unifiedPanel.scheduleLiveTiers): ölçüldü (gerçek bağlı çubuk) — aynı senkron bloğa sıkışan 12 olay 82–97 ms yerine 0.5 ms ve 1 kare; tek tazleme 7.8 ms, olay başına kalan hafif metin/sayaç yazımı 0.01 ms (kapsam ÖLÇÜMLE seçildi, 'her şeyi birleştir' varsayımıyla değil).
- En son değer KAYBOLMAZ: bekleyen kare liveTierPending'in en sonunu uygular, kare koşarken gelen değer SONRAKİ kareyi kurar; bekleyen iş yokken boşa kare kurulmaz.
- BEKLEYEN KARE boşalmadan yapılan okumalar eski durumu göstermez: flushLiveTiers kademe süzgeci kararının (applyTierFilterState), görünüm/dünya değişiminin (setHybridWorld) ve obje satırı tıklamasının (activateObjectRow) BAŞINDA uygulanır — bekleyen iş yoksa hiçbir şey koşmaz ve false döner.
- Obje satırı tıklaması tazeleme sonrası satırı İNDEKSLE değil KİMLİKLE (ref) bulur: tazleme listeyi yeniden sıraladığı için indeksi taşımak yanlış objeye odaklanırdı.
- Ölçüm: objectListScope.test.js 16 test — kare birleştirmesi (4 olay → 1 kare, 1 tazleme, son değer + trailing), üç okuma yolunun flush'ı (flushLiveTiers no-op yapılınca yalnız bu üçü düşer) ve satır kimliğiyle odak; tam paket 1340 test yeşil. Canlı DOM'da kare BEKLEMEDEN doğrulandı.
- VOTEX 0.4.304 Windows setup üretildi.

## 0.4.303 — 16 Ekim 2026

### Hassasiyet çubuğu: FÜZYON tespitleri de z-skor kanalından CANLI kayar

- Çubuk artık füzyon tespitlerini de canlı kademeler: her `input` olayında `unifiedPanel.refreshLiveTiers(percent)` koşar ve **liste + 3B kademe kovaları + sahne içi kademe künyesi + özet sayaçları** anında döner; analiz TEKRAR KOŞMAZ (görüntü/CSV/füzyon zinciri, 2D harita ve kamera elden geçmez). Önceki sürümde yalnız ÖLÇÜLÜ satırlar (ELIC/CSV) kayıyordu ve füzyonun kademesi analiz anında donuyordu — liste %0'da bile eski kademeyi yazıyordu.
- Füzyon kademesi ÇİZİLEN NESNELERİN ÜZERİNE yazılır (`sensitivity.annotateTierInPlace` → `tierDetection`, z-skor + güven/alan kanalı): `tieredStructures` öğelerinin kendileri satır `ref`i ve mesh `userData.structure`ıdır, kopya üretmek sahneyi listeden koparırdı. Taşıma/atama TEK yoldan (`tierFilter.rowBucketAssignments` → `unifiedAnalysis.retierSceneStructures`); kanıtı okunamayan satır "orta" okunur, ikinci bir eşik/kova kuralı yok.
- ONAYLI sınırları çubuktan MUAFTIR (`confirmedZ`/`confirmedConf` sabit): güçlü bir füzyon tespiti %0'da da güçlü kalır, çubuk yalnız aday ↔ gürültü sınırını çizer. Ölçüldü (ODA z 3.1 · TÜNEL z 1.0 · METAL z 0.4): %50'de 1 güçlü/1 orta/1 zayıf → %0'da 1/0/2 (ODA güçlü kalır) → %100'de 1/2/0.
- TESPİT KÜMESİ değişmez: hangi anomalilerin bulunduğu analiz anının kararıdır, çubuk yalnız kademe taşır. Ölçümü okunamayan satır listede kademe sözcüğü YAZMAZ ("ölçülü" kalır; "orta" yalnız kova/süzgeç varsayılanıdır) — uydurma kademe yok.
- Füzyon kademe kırılımı da canlıdır: özet satırı ve 🎯 sayacı analiz anında donan `result.tierCounts` yerine `fusionTierCounts(result, panelState.sensitivityPercent)` okur (tek kaynak) — yoksa liste/künye ile sayaç çelişirdi.
- Süzgeç tercihi EZİLMEZ (taşıma sonrası `applyTierVisibility` yeniden uygulanır: kapalı kovaya giren tespit görünmez kalır), mesh silinmez ve **KADRAJ KIPIRDAMAZ** (kovalar `unifiedScene` içinde).
- Ölçüm: `tierFilter.test.js` (atama listesi: ölçülü + füzyon, ref'siz satır atlanır) · `tierBucketsAnalysis.test.js` (üretim yolu: taşıma, zaten doğru kovada olanın taşınmaması, dünya konumu/kadraj sabitliği, gizli kovaya girenin görünmez kalması) · `objectListScope.test.js` (GERÇEK `refreshLiveTiers` yolu: ölçülü kademe kayar, füzyon aday↔gürültü kayar, ONAYLI sabit, künye `● güçlü 1 · ◌ orta 2 · · zayıf 0`, özet sayısı canlı yüzdeden) — 109 test + tam paket 1336 test yeşil.
- Canlı tarayıcı kontrolü (gerçek `input` olayı, %0 → %100 → %50 → %0 → %100): satırlar, kovalar, özet satırı ve sahne künyesi her adımda birlikte döndü ve tekrarlandı; kamera konumu değişmedi (`0`), hiçbir `[Unified]` analiz logu çıkmadı, adım 7.6–15.9 ms sürdü.
- VOTEX 0.4.303 Windows setup üretildi.

## 0.4.302 — 16 Ekim 2026

### Hassasiyet çubuğu: ölçülü kademeler ve sahne kovaları CANLI tazelenir

- Çubuk sürüklenirken analiz artık beklemeden dönüyor: her `input` olayında ölçülü satırlar (ELIC · CSV), onların 3B kademe kovaları ve **sahne içi kademe künyesi** anında tazelenir. Ölçüm: çubuk adımı başına **0.6 ms**; görüntü/CSV/füzyon zinciri, 2D harita ve kamera ELDEN GEÇMEZ (analiz tekrar koşmaz).
- Debounce'lu tam analiz (füzyon ve yüzey tarafı) aynen korunur — çubuk durduktan sonra çalışan yol önceki davranışıyla devam eder.
- Tek karar zinciri korunur: satırlar analizin kullandığı AYNI fonksiyondan üretilir (`hybridObjectRows` → `sensitivity.measuredTierEvidence`), kova ataması `tierFilter.measuredBucketAssignments` ve taşıma `unifiedAnalysis.retierSceneStructures` ile yapılır; eşik/kova kuralı panele kopyalanmaz.
- Taşıma mesh silmez, dünya konumunu ve **kadrajı** değiştirmez, zaten hedef kovada olan tespiti yeniden taşımaz; süzgeç tercihi ezilmez (kapalı kovaya giren tespit görünmez kalır). Geliştirmede ölçülen hata: taşıma sırasında canlı kova ağacını gezen döngü taşınan düğümü ikinci kez sayıyordu (4 tespit 7 sayılıyordu) — taşıma artık önce toplayıp sonra taşır.
- FÜZYON satırı ve ölçümsüz satır çubuktan etkilenmez: füzyonun kademesi analiz anındaki z-skor/alan kararıdır (zincir o yüzdeyle kuruldu), ölçümsüz satır "orta" varsayılanında kalır.
- Ölçüm: `tierFilter.test.js` (atama listesi), `tierBucketsAnalysis.test.js` (üretim yolu: taşıma/kadraj konum sabitliği/gizli kova), `objectListScope.test.js` (GERÇEK `refreshMeasuredTiers` yolu: liste + künye + füzyon satırının değişmemesi) ve canlı tarayıcı kontrolü (gerçek `input` olayı, %0 → %100 → %50: satırlar ve künye anında döndü).
- VOTEX 0.4.302 Windows setup üretildi.

## 0.4.301 — 16 Ekim 2026

### Obje kartı kademenin GEREKÇESİNİ yazar ("neden bu kademe?")

- Operatör kartta yalnız `%78 · orta` görüyordu ve hangi ölçümün hangi eşiği geçtiği yazmıyordu. Kart artık kanıtı yazar: `güven %90 + genlik %60 → ortalama %75 ≥ ONAYLI eşiği %75`, `şiddet %45 < çubuk eşiği %48`.
- Gerekçe ile kademe TEK kaynaktan gelir: `sensitivity.measuredTierEvidence` `{tier, score, channels, boundary}` döner, `measuredTier` yalnız `tier` alanını verir ve satır kanıtı `tierWhy` olarak taşır — eşikler kart için ikinci kez hesaplanmaz, metin panele kopyalanmaz (`objectSummary.tierWhyText`).
- Kanal adı kaynağa göre söylenir (ELIC ölçümü **genlik**, CSV dilim ölçümü **şiddet**) ve iki sınır ayrı adlandırılır: ONAYLI eşiği (sabit, çubuktan muaf) ile çubuk eşiği (operatörün çizdiği orta↔zayıf sınırı) — hassasiyet çubuğu oynatılınca yazılan eşik de kayar.
- Ölçümü okunamayan satırda kart sayı uydurmaz: `ölçüm okunamadı — varsayılan "orta"` der (liste de aynı varsayılanı okur). Füzyon satırında alan HİÇ yazılmaz, çünkü o satırın kademesi z-skor/alan kararından gelir, ölçülü kanallardan değil.
- Ölçüm: `sensitivity.test.js` (kanal/ortalama/eşik kayması + kanıt ↔ kademe aynı karar) ve `objectSummary.test.js` (ELIC genlik · CSV şiddet · ölçümsüz · füzyon satırında alan yok); canlı doğrulama: gerçek panelde satıra tıklanıp kartın yazdığı dört durum okundu (güçlü/orta/zayıf/ölçümsüz), kart satırı taşmıyor.
- VOTEX 0.4.301 Windows setup üretildi.

## 0.4.300 — 16 Ekim 2026

### Gerçek veri ölçümü: CSV şiddet tavanı düzeltildi ("hepsi zayıf" yığılması)

- ÖLÇÜLEN şiddetin 0–1 tavanı tek kaynaktan gelir hale getirildi: CSV dilim şiddeti artık `sensitivity.measuredStrengthScore` ile ve `confirmedZ` (ONAYLI z eşiği) tabanıyla ölçeklenir — sabit `/4` çarpanı gerçek veride bölge ortalamalarını yığıyordu.
- Ölçüm (projedeki gerçek CSV/DAT örnekleri, 8 dilim): şiddetler 0.79–2.95 aralığında; eski tavanla satırların TAMAMI "zayıf" oluyordu (12/12 ve 24/24). Yeni tavanla dağılım yayılıyor — örnek A %50: 2 güçlü/6 orta/4 zayıf (65te 2/10/0), örnek B: 20 güçlü/4 orta. Hassasiyet çubuğu sınırı hâlâ operatörün elinde: 1.14'lik satır %0'da zayıf, %65'te orta.
- Ölçüm (43 gerçek arşiv vakası, 348 ölçülü ELIC yapısı, her vaka kendi `meta.sensitivity`si ile): güçlü 135 / orta 213 / zayıf 0. ELIC motoru yalnız kendi güven eşiğinin (`minConfidence`) üstündeki yapıları sakladığı için ELIC satırı "zayıf" ancak çubuk vakayı ölçen eşiğin üstüne çıkarılınca olur — uydurma kova açılmadı.
- Aynı gerçek veride güven dağılımı 0.50–0.98 (medyan 0.71), anomali genliği 0.47–0.95 (medyan 0.69) ölçüldü; CSV'nin `fieldStrength` alanı (|alan|/p90) kanıt sayılmıyor çünkü düz arka planda ~1.0 çıkıyor (ölçüldü 0.98–1.16).
- VOTEX 0.4.300 Windows setup üretildi.

## 0.4.299 — 16 Ekim 2026

### Ölçülü satırlarda gerçek kademe: sinyal gücü + güven ortalaması

- HİBRİT obje listesindeki ölçülü ELIC/CSV satırları artık hepsi "orta" sayılmaz: kademe ölçümden türetilir — ELIC'te güven + ölçülen anomali genliği, CSV'de dilim şiddeti (0–1 sinyal ölçeğine `sensitivity.STRENGTH_CEILING` ile taşınır); iki kanal varsa ortalaması alınır, ölçülmemiş kanal 0 sayılmaz.
- Eşikler yeni değil: `sensitivity.measuredTier` füzyon kademesinin okuduğu aynı kaynaktan okur — ONAYLI sınırı (0.75) sabit ve çubuktan muaf, "orta ↔ zayıf" sınırını hassasiyet çubuğu çizer; operatör çubuğu oynatınca ölçülü satırlar da sahne kovasını değiştirir.
- Kanıt yoksa kademe İDDİA EDİLMEZ (`measuredTier` → `null`, liste bugünkü gibi "orta" der); z-skor eşikleri bölge ortalamasına uygulanmaz (ölçüldü: CSV şiddetleri seedZ altında yığılıyordu) ve CSV'nin `fieldStrength` alanı (|alan|/p90) kanıt sayılmaz — düz arka planda ~1.0 çıkıyordu (ölçüldü: 0.98–1.16).
- Yüzde akışı tek: analiz sonucu `sensitivityPercent` taşır (`Number(x) || 50` yazılmaz — %0 geçerli bir değerdir), panel satırları ve çerçeveye taşınan ELIC tespitlerini onunla kurar — liste, sahne kovası, işaretler ve 3B kademe künyesi aynı dağılımı gösterir.

### Ölçülü satırlarda gerçek kademe: sinyal gücü + güven ortalaması

- HİBRİT obje listesindeki ölçülü ELIC/CSV satırları hepsi "orta" sayılmıyordu; artık kademe ölçümden türetilir: ELIC'te güven + ölçülen anomali genliği, CSV'de dilim şiddeti (0–1 sinyal ölçeğine  ile taşınır).
- Eşikler yeni değil:  füzyon kademesinin okuduğu aynı kaynaktan okur — ONAYLI sınırı (0.75) sabit ve çubuktan muaf, "orta ↔ zayıf" sınırını hassasiyet çubuğu çizer; operatör çubuğu oynatınca ölçülü satırlar da sahne kovasını değiştirir.
- Ölçülmemiş kanal 0 sayılmaz ve kanıt yoksa kademe İDDİA EDİLMEZ ( → null, liste bugünkü gibi "orta" der); z-skor eşikleri bölge ortalamasına uygulanmaz (ölçüldü: CSV şiddetleri seedZ altında yığılıyordu) ve CSV'nin |alan|/p90 alanı kanıt sayılmaz (düz arka planda ~1.0 — ölçüldü).
- Yüzde akışı tek: analiz sonucu  taşır, panel satırları ve çerçeveye taşınan ELIC tespitlerini onunla kurar — liste, sahne kovası, işaretler ve 3B kademe künyesi aynı dağılımı gösterir.
- VOTEX 0.4.299 Windows setup üretildi.

## 0.4.298 — 16 Ekim 2026

### Scene-ici kademe kunyesi: 3B'de guclu/orta/zayif sayaclari

- HİBRİT 3B sahnesine kameraya bağlı KADEME künyesi eklendi: metin `tierFilter.tierBadgeLines` (saf + testli) panelin okuduğu `tierFilterSummary` özetinden gelir, çizim `targetMarks.applyTierFilterBadge` (kapsayıcı sahne kökünde, `userData.fitExclude`) ve yuva `sceneScale.depthBadgeViewPlacement`in yeni `slot` parametresiyle SOL-ÜST — operatör yan paneli okumadan kaç tespit olduğunu ve hangi kademenin gizli olduğunu 3B bakışta görür.
- Künye "silinmedi" sözünü korur: süzülmüş kademe adıyla yazılır ("zayıf 3 gizli · 3/6 sahnede (silinmedi)"); tespit yoksa künye ÜRETİLMEZ (analiz öncesi uydurma sayaç yok).
- Yerleşim matematiği tek kaynakta: aynı kenar payı ve açısal boyut iki yuvayı da besler (varsayılan yuva değişmedi); künye her çizilen karede yuvasına oturur ve kadraj GİRDİSİ değildir.
- VOTEX 0.4.298 Windows setup üretildi.

## 0.4.297 — 16 Ekim 2026

### HİBRİT kademe süzgeci arayüz belleğinde yaşar

- HİBRİT kademe süzgeci (güçlü · orta · zayıf) artık OTURUMLAR ARASI yaşar: seçim `ui/app/uiMemory.js` → `hybridTierFilter` kaydına yazılır (tek yazma yolu `rememberTierFilter`), açılışta `restoreHybridMemory` uygular — yarım/bozuk kayıt yüklenmez (üç anahtarın hepsi boolean olmalı; yarısı uygulanan süzgeç görünmeyen tespit gizlerdi).
- SİSTEM → Arayüz: '↺ Arayüz belleğini sıfırla' kaydı siler ve canlı süzgeci `resetTierFilterToDefault` ile varsayılana döndürür (olay `votex:ui-memory`, kayıt yeniden yazılmaz).
- Bellek dökümü ve DTA bağlamı yeni satırı taşır: 'HİBRİT kademe süzgeci: zayıf gizli (güçlü · orta açık)' — metin tek kaynaktan (`tierFilter.tierFilterRecordText`); kayıt yoksa 'kayıt yok — hepsi gösterilir' denir.
- VOTEX 0.4.297 Windows setup üretildi.

## 0.4.296 — 16 Ekim 2026

### HİBRİT kademe süzgeci (liste ↔ sahne tek karar)

- HİBRİT sağ paneline kademe süzgeci eklendi (güçlü · orta · zayıf): liste ve 3B sahne AYNI karardan süzer (ui/hybrid/tierFilter.js, saf + testli).
- Süzgeç hiçbir tespiti silmez: kapanan kademenin satırları ve sahne mesh'leri yerinde kalır (yalnız görünmez); sayaç "5 tespit · 2 listede ve sahnede · süzülen: zayıf 3" der, hepsi kapatılırsa başlık "obje yok" demez.
- Sahne tarafı tespitleri kademe kovalarına çizer (unifiedAnalysis.createTierBuckets + applyTierVisibility); süzgeç yalnız kova görünürlüğünü değiştirir ve kadraj (kamera) kıpırdamaz.
- VOTEX 0.4.296 Windows setup üretildi.

## 0.4.295 — 16 Ekim 2026

### HİBRİT zayıf nokta kadrajı: hepsi çizilir, hepsi kadraj içinde

- Zayıf (gürültü) kademe okunurluğu artık ÖLÇÜLÜYOR: 200 nokta çizildiğinde hepsinin kadraj içinde kaldığı (en büyük |NDC| < 1) ve nokta kalabalığının kadrajı şişirmediği (mesafe/span < 2, sis zarfı içeriğin ötesinde) testle kilitlendi.
- Ayak izinin içindeki 200 nokta kadrajı hiç büyütmüyor; dışına taşan 200 nokta kadrajı yalnız veri sınırı kadar büyütüyor — 'kadraj okunur kalsın' iddiası sayıyla doğrulandı.
- Ölçüm: weakPointMarkers.test.js (kadraj bölümü) — mutasyonla doğrulandı (noktalar kadraj dışına taşınınca test kırılıyor).
- VOTEX 0.4.295 Windows setup üretildi.

## 0.4.294 — 16 Ekim 2026

### HİBRİT 3B: zayıf kademe noktalarının hepsi çizilir (liste ↔ sahne birebir)

- Zayıf (gürültü) kademede 24 noktalık render sınırı KALDIRILDI: liste hangi satırı yazıyorsa sahne onu çiziyor; panel artık 'N tanesi 3B'de çizilmiyor' demiyor (liste ↔ sahne birebir).
- Kadraj okunurluğu iki kademeyle korunuyor: nokta stili ÖLÇÜLEN sayıya göre kademelenir (yarıçap/saydamlık, geometri paylaşılır) ve YALNIZ zayıf işaretlere uygulanan numaralı pin bütçesi aşıldığında nokta numarasız IŞIK olur — hiçbir işaret düşmez, numarası listede kalır.
- Durum satırını ve notu tek kaynak üretir (sceneScale.markPlan + marksStatusText); panele/çizime ikinci bir sınır kopyası yazılmaz.
- Ölçüm: yeni weakPointMarkers.test.js başsız sahneyi koşar (200 zayıf nokta → 200 nokta çizilir, gövde kutusu yok; bütçe aşımı ışık olur) + sceneScale/objectListScope testleri; mutasyonla (sınırı geri koyma, bütçeyi kaldırma) guard doğrulandı.
- VOTEX 0.4.294 Windows setup üretildi.

## 0.4.293 — 16 Ekim 2026

### HİBRİT obje listesi: hepsi yazılır, en güçlüden en zayıfa sıralanır

- HİBRİT obje listesi artık SINIRSIZ: ELIC + CSV + füzyon tespitlerinin hepsi yazılır; zayıf (gürültü) kademesi de "zayıf" etiketiyle listede kalır ve kırpma satırı çıkmaz.
- Liste EN GÜÇLÜDEN EN ZAYIFA sıralanır (güçlü → orta/ölçülü → zayıf); kapsam ve sıra tek kaynakta (objectSummary.hybridObjectRows + STRENGTH_RANK), panel füzyon tarafını sahnede çizilen kümeden (tieredStructures) okur.
- Sayaç dili uyumlandı: "N tespit (hepsi listede) · X ●güçlü · Y ◌orta · Z zayıf"; 3B'de çizilen zayıf nokta sınırı varsa panel bunu kendi notunda söyler (liste hepsini yazar).
- Ölçüm: panel çıktısından koşan yeni test (objectListScope.test.js) + objectSummary güç sırası testleri; mutasyonla guard doğrulandı.
- VOTEX 0.4.293 Windows setup üretildi.

## 0.4.292 — 16 Ekim 2026

### Sağ panel eylem sözleşmesi

- LEGACY3DMAG sağ panel eylem → komut yuvası eşlemesi tek kaynak oldu (LEGACY_INTEL_COMMAND_SLOTS); bildirilen eylem listeleri ve bağlayıcı komut haritaları ondan türüyor
- Komutsuz bildirilen eylem sessizce ölmüyor: bindLegacyIntelReport onUnbound ile hem bağlama anında hem tıklamada durum satırına yazıyor, yanlış komut çağrılmıyor
- Sözleşme davranış testleriyle kilitlendi: legacyIntelUnboundActions + uygulama bağlantısı testi (mutasyonla doğrulandı)
- Panel bağlama yuvası düğüm başına (WeakSet): stage düzeni #intel-legacy düğümünü yeniden kurarsa yeni düğüm de bağlanıyor
- VOTEX 0.4.292 Windows setup üretildi.

## 0.4.291 — 15 Ekim 2026

### Sürüm güncellemeleri

- LEGACY3DMAG sağ panelinde obje ve yapı satırı sol panelin inceleme akışına bağlandı: seçili satırın altında eylem şeridi (obje: Kesit aç · Rapora ekle · Kalibrasyona al; yapı: İncelemeyi aç · Rapora ekle · Ayır)
- Eylemler sol panelin AYNI fonksiyonlarını çağırır (ikinci seçim/komut yolu yok); Raporda etiketi ölçülen rapor üyeliğinden okunur ve seçim değişince şerit birlikte taşınır
- VOTEX 0.4.291 Windows setup üretildi.

## 0.4.290 — 15 Ekim 2026

### Sürüm güncellemeleri

- VotexArtemis LEGACY3DMAG sağ paneli: kendi INTEL raporu (SAHA ÖZETİ · OBJELER · ORANLAR · YAPILAR) — obje satırı tip/şekil/kaynak/adım/hat/derinlik/güven/σ/ölçü/hacim taşır ve tıklanınca 3B'de odaklar (aynı seçim sözleşmesi)
- Oranlar ölçülen veriden: durum (güçlü/dikkat/normal), tür (metal/anomali), şekil kaynağı (ölçüm konturu/tahmini), derinlik bandı, adım doluluğu ve matris kapsaması; ölçülmeyen alan 'belirsiz' der, sayı uydurulmaz
- Veri tek saf kaynaktan (legacyIntelSummary) gelir, panel yalnız basar; grup yalnız VotexArtemis'te görünür (Votex'te eski vaka varsayılan raporu okumaya devam eder)
- VOTEX 0.4.290 Windows setup üretildi.

## 0.4.289 — 15 Ekim 2026

### Sürüm güncellemeleri

- Legacy3DMAG adım sırası SABİT: 1 sol alttan başlar, sütun içinde yukarı çıkar, sonraki hat yanından serpantin devam eder (5×3 sahada sol sütun 1-5, orta 6-10, sağ 11-15)
- "Adım sırası" (Sağdan sola / Soldan sağa) seçicisi kaldırıldı; başlangıç kuralı tek kaynakta (legacyGridTemplate.displayStepIndexForCell) ve panelde statik bilgi satırı olarak yazılı
- VOTEX 0.4.289 Windows setup üretildi.

## 0.4.288 — 15 Ekim 2026

### Sürüm güncellemeleri

- "Ekranı yorumla" artık görünümün NEDENİNİ de yorumlar: arayüz belleği dökümü (kayıtlı sekme, açık bölümler, HİBRİT 3B dünyası/metraj çerçevesi) DTA'ya bağlam olarak gider — tek üretici uiMemoryControl, Rust yalnız taşır (gelen kutusu view_context + doğrudan Python çağrısında stdin)
- DTA tarafı dökümü TALİMAT DEĞİL veri olarak prompt'a ekler (VIEW_CONTEXT_HEADER/with_view_context, gelen kutusu yoklaması); bağlam yoksa sorgu değişmez, eski DTA kurulumunda çağrı bağlamsız yedeğe düşer
- VOTEX 0.4.288 Windows setup üretildi.

## 0.4.287 — 15 Ekim 2026

### Sürüm güncellemeleri

- SİSTEM → Arayüz: arayüz belleğinin NE TUTTUĞU artık görünür — canlı döküm (kayıtlı sekme, açık/kapalı bölümler, HİBRİT 3B haritası ve metraj çerçevesi, sürüm) + 📋 Tanı metnini kopyala düğmesi (desteğe tek metin)
- Döküm dürüst: kayıt yoksa kayıt yok denir; izinli olmayan sekme ve tanınmayan dünya kimliği satırında söylenir; kat açılınca ve sıfırlamadan sonra tazelenir (votex:ui-memory olayı)
- VOTEX 0.4.287 Windows setup üretildi.

## 0.4.286 — 15 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT görünüm belleği: son seçilen 3B harita dünyası (hibrit/CSV/ELIC) ve metraj çerçevesi arayüz belleğinden geri yükleniyor (tek kayıt: ui/app/uiMemory.js); eski votex.hybrid.frame.v1 anahtarı bir kez taşınıyor
- Kayıt bozuksa sahne değişmiyor: tanınmayan dünya kimliği ve yarım çerçeve temizleniyor; ↺ çerçeve sıfırlaması ve havuz (kare) tercihi kaydı siliyor
- VOTEX 0.4.286 Windows setup üretildi.

## 0.4.285 — 15 Ekim 2026

### Sürüm güncellemeleri

- SİSTEM → Arayüz: arayüz belleğini sıfırla düğmesi (sekme + bölüm durumları varsayılana döner)
- VOTEX 0.4.285 Windows setup üretildi.

## 0.4.284 — 15 Ekim 2026

### Sürüm güncellemeleri

- Son seçilen sekme ve sağ panel bölümleri oturumlar arasında hatırlanıyor (arayüz belleği)
- VOTEX 0.4.284 Windows setup üretildi.

## 0.4.283 — 15 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT ipucu listesi katman düğmeleriyle birlikte sağ panele taşındı
- VOTEX 0.4.283 Windows setup üretildi.

## 0.4.282 — 15 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT sekmesi kendi sağ panelini açar: obje listesi + özet artık INTEL panelinde (modül grupları)
- VOTEX 0.4.282 Windows setup üretildi.

## 0.4.281 — 15 Ekim 2026

### Derinlik hizası künyesi: odak uçuşunda hangi katman / hangi düzlemler / kaç metre

- Obje odak uçuşu kamerayı objenin derinlik hizasına indiriyor ve yüzey cetveli/künyesi kadraj dışında kalıyordu; eksik bilgi sahne içi bir künyeye taşındı (sceneScale.depthLevelBadgeLines → targetMarks.applyDepthLevelBadge): ölçülen derinlik · katman (depthLayerFor) · sınır düzlemleri (depthLayerPlanes).
- Künye kameranın GÖRÜŞ ÇERÇEVESİNDE sabit yuvada (sağ-alt) ve açısal boyutu sabittir; yuva plakanın kendi boyundan türetilir (DEPTH_BADGE_SCREEN_SHARE = 0.24 · DEPTH_BADGE_BOTTOM_MARGIN = 0.06) ve her çizilen karede tazelenir — kullanıcı kararı: 'hep okunur kalsın' (kenara ya da obje hizasına çakılan plaka ölçümde kameranın arkasında/kadraj dışında kalıyordu).
- Derinlik ÖLÇÜLMEDİYSE künye üretilmez (katman uydurulmaz); katmanlar gizliyken künye kalır ve metninde 'düzlemler gizli (🗂)' yazar, düzlemleri zorla göstermez. Kart kapanınca, ölçülmemiş derinliğe geçilince ve yeni analizde künye kalkar.
- Künye kendi kapsayıcısında (sahne kökü) durur ve userData.fitExclude taşır: kameraya bağlı plaka kadraj girdisi DEĞİLDİR (viewFit.contentBoxForWorld atlar), yoksa kamera→plaka→kutu→kamera döngüsü operatörün zoom/çeyrek ayarını ezerdi.
- Başsız ölçüm genişledi: depthLayerFocus.test.js gerçek odak yolunu koşar (yuva her kamera durumunda kadraj içinde ve sabit, bakılan objeyi örtmez, kadraj kutusunu değiştirmez, kart kapanınca/yeni analizde kalkar, ölçülmemiş derinlikte kurulmaz) + sceneScale.test.js yuva matrisi; 5 mutasyonla testin ısırdığı kanıtlandı.
- VOTEX 0.4.281 Windows setup üretildi.

## 0.4.280 — 15 Ekim 2026

### HİBRİT odak uçuşu: derinlik hizası ↔ cetvel/katman etkileşimi ölçülüyor

- Derinlik katmanı ↔ cetvel etkileşimi başsız ölçülüyor (ui/hybrid/__tests__/depthLayerFocus.test.js, 7 test): obje seçilince kamera OBJENİN ÖLÇÜLEN derinlik hizasına iner (odak noktası sceneScale.focusLevelY, bakış neredeyse yatay) ve iniş cetveli bozmaz — çeyrek değişince çerçeve yeniden kurulur, tik yazıları yine yakın kenarların dışında kalır.
- Katman vurgusu cetvel yeniden kurulurken kaybolmaz (hybridDepthLayers grubu hybridRulerFrame'in DIŞINDA kalır; grup kimliği korunur ve objenin katmanını çevreleyen düzlemler belirgin kalır). Kart kapanınca baz görünüm geri gelir ve sonraki çeyrek değişimi vurguyu diriltmez.
- Ölçülmemiş derinlikte uydurma iniş ve katman iddiası yok; önceki seçimden kalan vurgu TEMİZLENİR. Katmanlar gizliyken vurgu düzlemleri zorla göstermez (visible:false dürüstçe bildirilir), yeni analiz grubu vurguyu baz görünüme döndürür.
- Test GERÇEK panel yolunu koşar (unifiedPanel.focusObjectRow · closeObjectCard dışa açıldı); süreli uçuş için flushFrames(maxRounds, now) zaman damgası aldı ve paylaşılan stub'lara localStorage + yazılabilir düğüm yuvası eklendi (tek kaynak: helpers/headlessScene.js).
- VOTEX 0.4.280 Windows setup üretildi.

## 0.4.279 — 15 Ekim 2026

### Cetvel etiketleri başsız ölçülüyor

- Yeni başsız test (ui/hybrid/__tests__/rulerLabelsFraming.test.js) cetvel etiketlerinin kadrajını ölçer: her çerçeve × görünüm oranı (4:3/16:9/1:1/3:4) × dört kamera çeyreğinde metre tikleri, eksen adları, ölçek çubuğu ve derinlik cetveli etiketlerinin tüm billboard köşeleri kadrajın içinde kalır (dar görünümde kırpılmaz) ve hiçbiri manyetik haritanın üstüne basmaz.
- Kurallar da kilitlendi: tik yazıları YALNIZ kameraya bakan iki kenarın dışına yazılır (uzak kenarların tiki var, yazısı yok), derinlik cetveli kameraya en yakın köşeye değil yan köşeye kurulur, etiket kolonu cetvelin harita tarafında tek kolondur (iç kenarlar hizalı, tik başına bir etiket + cetvel adı). Ek olarak cetvel en derin işareti de kapsar (42 m objede dip 10 m'de kesilmez).
- Cetvel plakaları ne olduğunu kendi taşır (userData.labelKind = tick | axis | bar | depth | depthTitle), böylece kurallar konum/ölçüden tahmin edilmeden ölçülür; paftalar mutasyon denemesiyle doğrulandı (kenar kapısı açılınca 7 test, etiket kolonu dışa alınınca kadraj + kolon testleri kırılıyor).
- VOTEX 0.4.279 Windows setup üretildi.

## 0.4.278 — 15 Ekim 2026

### Başsız 3B test koşum altyapısı tek kaynakta

- Başsız 3B sahne koşum altyapısı (canvas/DOM+rAF stub'ları, kare kuyruğu, NDC projeksiyon iddiaları) tek bir paylaşılan test yardımcısına taşındı: kadraj (viewFit), künye (surfaceBadgeFraming), katman tazeleme (layerRefit) ve ipucu sahne eşleşmesi (hybridHints) testleri aynı yardımcıyı okur.
- Katman testi artık gerçek kare döngüsünü boşaltır (kameraya bağlı yerleşimler tick'te kurulur); ikinci bir canvas/rAF stub'ı ya da ikinci bir NDC iddiası yazılmaz.
- VOTEX 0.4.278 Windows setup üretildi.

## 0.4.277 — 15 Ekim 2026

### HİBRİT katman aç/kapa kadrajı tazeler

- Katman aç/kapa çizilen içeriği değiştirdiği için kadraj da uyar: ipucu/derinlik katmanı düğmeleri önce görünür içerik kutusunu ölçer, yalnız içerik BÜYÜDÜYSE kadrajı yeniler (viewFit.boxExtendsOutside + contentBoxForWorld). Ölçüldü: ipuçları gizliyken kurulan kadrajda 20 m derinlikteki ipucunun topu ve kılavuz çizgisi kutunun 10.85 m altında, kenardaki top 0.72 m yanında kalıyordu.
- İçerik küçülünce/yoksa kamera kıpırdamaz ve ölçüm yapılamazsa tazeleme yapılmaz — operatörün zoom/çeyrek ayarı her aç/kapada ezilmez; derinlik katmanları havuz kutusunun içinde kaldığı için ölçülen büyüme yoktur (kadraj gerekmez).
- Başsız kontrol: ui/hybrid/__tests__/layerRefit.test.js gerçek renderHybridMarks + addHintsToScene içeriğini kullanır; büyüme, tazeleme sonrası kadraj içinde kalma ve 'büyümediyse dokunma' kararı ölçülür. viewFit birim testlerine boxExtendsOutside (tolerans/boş kutu) eklendi.
- VOTEX 0.4.277 Windows setup üretildi.

## 0.4.276 — 15 Ekim 2026

### HİBRİT sahnesinde sis zarfı kadraja bağlandı

- Büyük metraj çerçevelerinde harita sisin arkasında kayboluyordu: sahnenin global sisi (Fog 45–160 m) arazi görünümü için kurulmuştu, kadraj ise mesafeyi çerçeveyle büyütüyordu. Ölçüldü (sis = (d−45)/115): 60 m çerçevede kamera %39, 100 m'de %100, 500 m'de %100 sisliydi; ELIC görüntü dünyasında da 109 m haritada %86 (mesh kamerası 144 m).
- Sis zarfı artık kadrajdan türetilir (ui/hybrid/viewFit.js → fogRangeForFit/applyFogRange, tek kaynak): ÇİZİLEN içerik sisten MUAF (near = kamera uzaklığı + yarı köşegen, far = near + max(115 m, içerik köşegeni)), sis yalnız içeriğin ötesinde çalışır ve küçük sahnede varsayılan 45/160 korunur. HİBRİT sahnesi kaldırılınca zarf varsayılana döner (clearUnifiedScene → resetFogRange), yani görüntü/CSV görünümü arazi zarfını geri alır.
- Kontroller: viewFit birim testlerinde zarf/mesafe/küçük sahne/NaN durumları; başsız künye kadraj testi (surfaceBadgeFraming.test.js) artık her çerçeve × görünüm oranı × çeyrek kombinasyonunda kameranın ve içeriğin en uzak köşesinin 0 sisle çizildiğini ölçer — sis uygulaması kaldırıldığında 8 çerçeve durumu başarısız olur (kontrol boş değil).
- VOTEX 0.4.276 Windows setup üretildi.

## 0.4.275 — 12 Ekim 2026

### HİBRİT kadrajı çizilen içeriğe göre

- HİBRİT 3B sahnesi ÇİZİLEN içeriğe göre çerçevelenir (ui/hybrid/viewFit.js → frameHybridContent): mesafe içeriğin köşelerinden ve görüntü oranından hesaplanır, sprite'ların billboard ayak izi de kutuya girer, far içeriği kapsayacak kadar uzar. Eski span × 2 kuralı cetveli ve sahne içi künyeyi kadraj dışında bırakıyordu (ölçüldü: 10 × 10 m'de künye NDC x −1.23…−0.48; 2 × 2 m'de 17 sprite'ın 14'ü dışarıda).
- Başsız kontrol: ui/hybrid/__tests__/surfaceBadgeFraming.test.js gerçek HİBRİT sahnesini çizer, kamera dört çeyreğe taşınıp kare döngüsü koşturulur ve künyenin billboard köşeleri projeksiyona sokulur — 1 m…500 m çerçeve × 4:3/16:9/1:1/3:4 görünüm × dört çeyrekte kadraj içinde; eski kadrajla bu kontrol 7 çerçeve durumunda başarısız olur.
- ui/hybrid/viewFit.js birim testleri: köşe/aspect/pay/taban mesafe, billboard ayak izli içerik kutusu, boş içerikte kamera kıpırdamaz.
- VOTEX 0.4.275 Windows setup üretildi.

## 0.4.274 — 11 Ekim 2026

### Sürüm güncellemeleri

- 3B sahnede çizilen manyetik yüzeyin KAYNAĞI ve ÖLÇEĞİ sahne içi künyede yazılır (sceneScale.surfaceBadgeLines/surfaceScaleText → targetMarks.makeSurfaceBadge/buildSurfaceBadge): künye kameraya bakan kenarın dışında durur, kamera çeyreği değişince yeni kenara taşınır; satır yüksekliği çerçeveye oranlı, en çerçeveyi aşarsa ölçek küçültülür.
- Yüzey künyesinin girdisi TEK kaynaktan gelir (unifiedAnalysis.surfaceLabel: kaynak · çizilen hücre · kaynak ölçüsü · çerçeve) ve ölçek iddiası frameScale.scaleToFrame/isUnityScale/SCALE_UNITY_TOLERANCE ile boundsSpan'ten türetilir; ELIC taşıma notu da aynı yardımcıları okur (ikinci tolerans/eşleme kuralı yok). Kaynak ya da hücre okunamıyorsa etiket üretilmez, ölçü yoksa "ölçek bilinmiyor" denir.
- VOTEX 0.4.274 Windows setup üretildi.

## 0.4.273 — 11 Ekim 2026

### ELIC görüntü yüzeyi metraj çerçevesinde

- ELIC görüntüsünün manyetik yüzeyi (image grid'i) metraj çerçevesine taşınır; taşınan yapılar kendi ölçülmüş yüzeylerinin üstünde durur, grid boşsa füzyon yüzeyi çizilir.
- Yüzey kaynağı tek karardır (elicitFrameSurface): panel kaç hücre/hangi ölçekle çizildiğini söyler; 7 yeni test eşleşmeyi kilitler.
- VOTEX 0.4.273 Windows setup üretildi.

## 0.4.272 — 11 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT 3B sahnesinde ölçülü ELIC yapıları (oda/tünel/metal/su) metraj çerçevesine taşınır ve çizilir (ui/hybrid/elicStructures.js, saf + testli): plan konumu ve ölçü, görüntü haritasının plan ölçüsünden çerçeveye eksen başına eşlenir; harita ölçüsü çerçeveye eşitse ölçek ×1 olur ve çizilen ölçü ölçülmüş metredir.
- ELIC obje satırları artık 3B sahnede odaklanabilir ve numaralı pin alır: sahne mesh'i kaynak yapıya REFERANS taşır (userData.structure) ve odak kamerası ölçülen derinlik hizasına iner; görünüm ELIC dünyasındayken tıklama HİBRİT görünümüne döner.
- Taşıma ölçeği gizlenmez: panel "3 ELIC yapısı metraj çerçevesine taşındı · harita 60 × 40 m → çerçeve 30 × 20 m · ölçek ×0.5" satırını basar; plan konumu olmayan yapı çizilmez, harita ölçüsü okunamazsa hiçbir şey çizilmeden sebep söylenir.
- Derinlik ekseni bu eşlemeden bağımsızdır: ELIC yapılarının ölçülen derinlikleri cetveli uzatır, derinliği ölçülmemiş yapı ekseni büyütmez (depthKnown).
- VOTEX 0.4.272 Windows setup üretildi.

## 0.4.271 — 11 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT 3B sahnesinde obje seçilince kamera OBJENİN DERİNLİK HİZASINA iner: odak noktası y = -derinlik (sceneScale.focusLevelY) ve bakış neredeyse yatay (FOCUS_LEVEL_HEIGHT_SCALE 0.12); derinlik ölçülmediyse mevcut y korunur.
- Seçilen objenin katmanını çevreleyen düzlemler vurgulanır (sceneScale.depthLayerPlanes → targetMarks.highlightDepthLayerFor): 5–10 m katmanı → 5 m ve 10 m düzlemi belirgin, ötekiler soluk; kart kapanınca vurgu temizlenir.
- Vurgu katman aç/kapa tercihini ezmez; katmanlar gizliyken düzlem zorla gösterilmez ve kart notu 'katmanlar gizli — 🗂 düğmesiyle göster' der.
- VOTEX 0.4.271 Windows setup üretildi.

## 0.4.270 — 11 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT 3B sahnesinde DERİNLİK KATMANLARI: yüzeyin altında her 5 m'de bir soluk yatay düzlem (seviyeler sceneScale.depthLayerLevels; son katman eksen dibini aşmaz).
- Katmanlar panelden aç/kapa: tercih tek kaynak (targetMarks.setDepthLayersVisible/isDepthLayersVisible); grup sahnedeyse anında uygulanır, yoksa tercih saklanır.
- Obje kartı artık 'Katman' alanı yazar (ör. 5–10 m katmanı) — 3B sahnedeki düzlemlerle aynı sınırlar; derinlik ölçülmediyse 'katman belirsiz' denir.
- VOTEX 0.4.270 Windows setup üretildi.

## 0.4.269 — 11 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT 3B sahnesinde DERİNLİK ekseni artık CSV havuz boyutuna (csv-pool-size, 100 m'ye kadar) bağlı değil: varsayılan 10 m, yalnız ölçülen en derin obje/ipucu aşarsa okunur bir değere uzar.
- Derinlik ekseni tek kaynaktan çözülür (frameScale.resolveHybridDepth + deepestDepthMeter); havuz kutusu, derinlik cetveli ve panel satırı aynı değeri okur.
- VOTEX 0.4.269 Windows setup üretildi.

## 0.4.268 — 11 Ekim 2026

### HİBRİT ipucu listesi: tıkla-uç, satırdan kaldır

- HİBRİT panelinde çapraz doğrulama ipuçları listelenir (tip · güven · derinlik); satıra tıklayınca 3B'de o topa uçulur, satırdaki ✕ tek ipucunu (top+halka+çizgi) sahneden kaldırır.
- Satır ↔ sahne eşleşmesi referansla: çerçeveye taşınan ipucu kopyaları kaynağını (source) taşır, top/halka/çizgi aynı referansla etiketlenir — sıraya göre tahmin yok.
- İpucu katmanı aç/kapa düğmesi listenin aynı satırında; uçuş yalnız ÇİZİLEN topa yapılır (gizliyken kamera kıpırdamaz).
- VOTEX 0.4.268 Windows setup üretildi.

## 0.4.267 — 11 Ekim 2026

### HİBRİT sahne katmanları: ipucu topları tek tıkla kapanır

- HİBRİT 3B sahnesindeki sarı/mor ipucu topları artık aç/kapa: panelde '🎯 Sahne katmanları' düğmesi, araç çubuğundaki İPUÇLARI kutusuyla AYNI kayıtlı tercihi yazar.
- Çapraz doğrulama işaretleri (hybridHints + consensusVisuals) tek kaynaklı 'hybrid-hints' katmanına taşındı; katmansız kalan mor konsensüs işaretleri dünya seçimini yok sayıp her sekmede kalıyordu.
- İpucu grupları sahneye eklendiğinde görünürlük yeniden uygulanır — tercih kapalıyken de çiziliyorlardı.
- VOTEX 0.4.267 Windows setup üretildi.

## 0.4.266 — 11 Ekim 2026

### HİBRİT 3B sahne: tek ölçek, seçilebilir harita görünümü

- HİBRİT sekmesinde 3B sahne artık TEK ÖLÇEKLİ: ELIC görüntü dünyası, CSV veri dünyası ve hibrit metraj çerçevesi aynı anda çizilmiyor — operatör panelden seçiyor (🗺️ 3B harita görünümü). Üst üste binen, uyuşmayan ölçekte üç ayrı 3B harita görüntüsü kalktı.
- Katman↔dünya eşlemesi tek kaynağa alındı (ui/app/worldLayers.js, saf + testli): rail applyLayerVisibility, hintEngine ve csvOverlay aynı kuralı okur; LEGACY3DMAG katmanları kendi sekmesinde görünür kalır.
- Obje satırı odağı yalnız ÇİZİLEN nesneye uçar; satırın nesnesi başka bir 3B dünyada çiziliyorsa görünüm o dünyaya geçer ve odak yeniden çözülür — görünmeyen mesh'e kamera uçurmak yok.
- Görünüm değişiminde kamera seçilen dünyanın kapsamına kurulur; seçilen dünyada hiç katman yoksa panel bunu açıkça söyler.
- VOTEX 0.4.266 Windows setup üretildi.

## 0.4.265 — 11 Ekim 2026

### HİBRİT: "dev 100 metrelik obje" kaldırıldı (BÖLGE kapısı CSV'ye de uygulanır)

- HİBRİT obje listesindeki "1 · TÜNEL · 100.0 × 26.6 m · %100 güven · CSV" satırı CSV dilim analizinin TÜM veri genişliğini kaplayan tek parça tespitiydi (ölçüsü verinin kendi kutusu, konumu yok) — obje diye sunulmuyor
- 8 m (`structureTiers.MAX_OBJECT_SPAN_M`) üstü tek parça artık CSV kaynaklı satırlarda da `region` işaretlenir: etiket "BÖLGE (tünel)" olur, tür kovasına çift yazılmaz ve başlık "obje" yerine "bulgu" der — kapı tek kaynakta kaldı, ikinci bir eşik yazılmadı
- Obje başlığı toplam sayı verilmediğinde "Belirgin obje yok" diyordu (`Number(null)` = 0): toplam yoksa gösterilen satır sayısı söylenir
- VOTEX 0.4.265 Windows setup üretildi.

## 0.4.264 — 11 Ekim 2026

### HİBRİT 3B sahnesi tek ölçekli (dev ölçek uyuşmazlığı giderildi)

- HİBRİT: ELIC görüntü dünyası (dta + hint-dta katmanları) hibrit 3B sahnesinde ÇİZİLMEZ — kendi harita ölçeğinde (GÖRÜNTÜ sekmesinin Harita okuma scalası) çizildiği için metraj çerçevesine göre kat kat büyük, uyuşmayan bir yüzey/ipucu alanı üretiyordu
- Hibrit çapraz doğrulama ipuçları füzyon sınırlarından normalize edilip metraj çerçevesine yerleştirilir (frameScale.framePointFromBounds) — ipuçları artık sahnenin dışına taşmaz
- Çerçeve ↔ ELIC harita ölçeği uyarısı (scaleMismatchNote) ve ona bağlı "işaretler cetvelde kayabilir" satırı kaldırıldı; obje odak/3B yolculuğu yalnız hibrit sahnesinde gerçekten çizilen nesnelere bakar
- VOTEX 0.4.264 Windows setup üretildi.

## 0.4.263 — 10 Ekim 2026

### HİBRİT metraj çerçevesi (en × boy)

- HİBRİT: operatör en × boy (metre) girer; boş bırakılırsa havuz boyutu/kare varsayılır — yapı ölçüsü, 3B yüzey/havuz kutusu ve metre cetveli AYNI çerçeveyi okur (tek kaynak)
- ⇢ Veriden: CSV aralığı metre gibi görünüyorsa çerçeveyi önerir; piksel biriminde sayı uydurmaz, sınır dışı değer kırpılır ve kullanıcıya söylenir
- Yapı ölçüsü en/boy eksen başına hesaplanır (uzama oranı da metrik); derinlik ekseni havuz boyutunda kalır ve 2D harita kare kalır
- VOTEX 0.4.263 Windows setup üretildi.

## 0.4.262 — 10 Ekim 2026

### HİBRİT birleşik yükleme

- HİBRİT sekmesinde görüntü + veri (CSV/DAT) tek seferde yüklenir: tek yerel diyalog (pick_hybrid_inputs) veya sürükle-bırak; dosyalar uzantıya göre sınıflanır, tanınmayan uzantı adıyla bildirilir.
- Veri dosyası CSV VERİ sekmesinin kendi akışından yüklenir (loadDataFiles): tek dosya, toplu yükleme ve sürükle-bırak aynı zinciri kullanır; .dat uzantısı diyalog filtrelerine eklendi.
- Sadece görüntü / sadece veri düğmeleri masaüstünde yerel diyaloğa düşer; durum satırı hangi kaynağın yüklendiğini ölçülen değerle söyler (nokta sayısı, atlanan dosyalar).
- VOTEX 0.4.262 Windows setup üretildi.

## 0.4.261 — 10 Ekim 2026

### 3B haritada derinlik cetveli

- HİBRİT 3B haritasına dikey DERİNLİK cetveli eklendi: yüzey (0 m) tepede, 5 m adımlı tikler ve 'derinlik (m)' adı; cetvelin dibi havuz kutusudur (en derin işaret onu aşarsa uzar).
- Cetvel çerçevesi kameraya göre kurulur (rulerFacing + depthRulerCorner): etiketli kenarlar kameraya bakan iki kenar, derinlik cetveli YAN köşe; kamera başka çeyreğe geçince onPreRender kancası çerçeveyi yeniden kurar. Sabit kenarda cetvel kadraj dışına taşıyordu (ölçüldü: 8 etiketten 3'ü görünür, x≤39 px).
- Tik yazıları okunur boyutta ve iç kenarları hizalı; panel satırına '📐 Derinlik 0-30 m · çizgi her 5 m (yüzey = 0 m)' eklendi.
- VOTEX 0.4.261 Windows setup üretildi.

## 0.4.260 — 10 Ekim 2026

### HİBRİT 3B haritası ölçeklendi: metre cetveli + numaralı hedef işaretleri

- HİBRİT 3B görünümüne metre cetveli geldi (havuz 0..N m, tik etiketleri, ölçek çubuğu); adım/tik/etiket kuralları ui/hybrid/sceneScale.js'te saf ve testli.
- Bulunan hedefler 3B haritaya numaralı pin olarak konur: numara listedeki sıradır (#3), pin rengi kaynağı söyler, pinden objenin derinliğine çizgi iner.
- Konumu çözülemeyen hedef işaretlenmez; panel '3/4 hedef işaretli · 1 tanesi 3B'de çizilmiyor' der. Havuz ölçeği ile ELIC harita ölçeği ayrıysa uyarı gösterilir.
- VOTEX 0.4.260 Windows setup üretildi.

## 0.4.259 — 10 Ekim 2026

### HİBRİT odak başlığı listedeki sıra numarasıyla hizalandı

- Obje satırına odaklanınca HUD başlığı listedeki numarayı yazar ("Odak: 4. BÖLGE (oda)"); daha önce her odakta "1." yazıyordu.
- Obje listesi + kart (tip · ölçü · derinlik · güven · kaynak) ve odak-yok durumunun dürüst bildirimi korunur.
- VOTEX 0.4.259 Windows setup üretildi.

## 0.4.258 — 10 Ekim 2026

### HİBRİT obje satırı → 3B odak + obje kartı

- HİBRİT obje listesi satırı tıklanabilir: seçilen objeye 3B kamerada odaklanır ve tip · ölçü · derinlik · güven · kaynak kartı açılır.
- Odak kimliği TEK kaynaktan (viewer/structureFocusIds.js): mesh.js görünürlük süzgeci ve chamber-2 şeması panel ile paylaşılır; görünmeyen yapı için odak üretilmez.
- Füzyon tespitleri sahnede çizilenle AYNI nesneler (sensitivity.tieredStructureSets tek annotate geçişi) — liste satırı sahne mesh'ini referansla bulur, yanlış objeye uçmaz.
- VOTEX 0.4.258 Windows setup üretildi.

## 0.4.257 — 10 Ekim 2026

### Sürüm güncellemeleri

- HİBRİT sonuç yüzeyi artık operatöre OBJE listesi verir: her satır tip · ölçü · derinlik · güven · kaynak (ör. '1 · METAL · 2.6 × 2.5 m · 0.1 m derinlik · %75 güven · ELIC'). Ölçü, tespit kümesinin ÖLÇÜLEN ayak izidir (yayılım + hücre adımı); ölçü veya derinlik ölçülmediyse 'belirsiz' denir, sayı uydurulmaz.
- 8 m'den büyük tek parça OBJE sayılmaz: 'BÖLGE (oda)' etiketi alır, tür sayımına çift yazılmaz, başlık 'obje' yerine 'bulgu' der ve 3B'de gövde kutusu yerine ince/soluk zemin plakası çizilir. Ölçüldü: gerçek ELIC görüntüsünde füzyon zinciri tek başına 22.5 × 12.2 m'lik bölge üretiyordu — 'devasa anomali' görüntüsünün kaynağı buydu.
- 3B sahne: objeler ölçülen ayak izi kadar kutu, gürültü kademesi küre yığını yerine ufak nokta (en fazla 24). 2D harita ve 3B yüzeyin renk/kabartma ölçeği sabit ±500 nT yerine VERİDEN seçilir (gridRender.robustDisplayRange); yüzey kabartması 2 m'den 0.8 m'ye indi, harita artık veri dışına taşan sabit aralıkla doyurmuyor.
- Paneldeki 'Derinlik' satırı artık ölçülen obje derinliğini söyler ('0.0–0.1 m (2 obje ölçümü)'); alan derinlik tahmini 'bilgi amaçlı' ayrı satırda kalır. Ölçüm yoksa 'ölçülen obje derinliği yok' denir. Füzyon zinciri gerçek ELIC görüntüsünde obje üretmediği için (ölçüldü: %50 hassasiyette 0 tespit, klasik σ şişiyor) liste ölçülü ELIC/CSV modellerini de kaynak etiketiyle gösterir.
- Saf mantık 24 yeni testle kilitli (toplam 958 test).
- VOTEX 0.4.257 Windows setup üretildi.

## 0.4.256 — 10 Ekim 2026

### Sürüm güncellemeleri

- Hızlı eşik denemesinde yeni bulunan yapılar 3B sahnede de işaretlenir: rozet '★N' + altın pin (#fbbf24), altın kenar çizgileri ve gövdede altın emissive; aynı dilimde birden çok yeni bölge varsa hepsi işaretlenir.
- İşaretleme ölçümdür, tahmin değil: 3B kayıtları yalnız aynı tür + kutu örtüşmesi + benzer boyut koşulunu sağlıyorsa damgalanır (farklı koordinat uzayı yanlış 'yeni' üretmez); damga her 3B kurulumunda yeniden yazılır, işaret kalmayınca temizlenir.
- 3B 'Tümü' görünümünde dilim sınırları birleştiği için yeni yapılar görünmüyordu: deneme yeni bulgu üretirse 3B ilk yeni dilime çekilir (kamera uçmaz), böylece kullanıcı düğmeye basmadan işaretleri görür. Dilim değiştirme tek yerden (selectDepthSlice) yapılır.
- Kutu/eşleştirme mantığı tek kaynakta toplandı (viewer/csvAnalysis.js + ui/ui/csvQuickTune.js); saf mantık 12 yeni testle kilitli (toplam 934 test).
- VOTEX 0.4.256 Windows setup üretildi.

## 0.4.255 — 10 Ekim 2026

### Sürüm güncellemeleri

- Sonuç bloğundaki dilim raporu çipleri hızlı eşik denemesinde YENİ bulunan oda/tünel/metal tespitlerini 'yeni' rozetiyle işaretler (altın çip + '⭐ yeni' detay satırı); deneme satırı '… ) · 3 yeni yapı ⭐ işaretli' diye biter.
- Sonuç bloğuna '⭐ Yeniler (N)' düğmesi eklendi: tek tıkla işaretli yapıları rapor sırasında dolaşır ve 3D'de odaklar; işaret yoksa düğme görünmez, ↺ ve elle slider değişimi işaretleri temizler.
- Hata düzeltmesi: rapor dilimleri çoğul alanlarla üretildiği için (chambers/tunnels/metals) çip tıklaması s[kind] ile hep boş dönüyordu — çip = 3D'de odakla yolu ve yapı bilgi paneli sessizce çalışmıyordu; tür→alan eşlemesi tek kaynağa (csvQuickTune.detectionInSlice) alındı ve testle kilitlendi.
- 'Yeni' işareti tahmin değil ölçüm: önceki raporla aynı dilim + aynı tür kutu örtüşmesi karşılaştırılır, ızgara hücresi kadar kayma yeni sayılmaz, ölçüsü okunamayan tespit işaretlenmez. Saf mantık 15 yeni testle kilitli (toplam 924 test).
- VOTEX 0.4.255 Windows setup üretildi.

## 0.4.254 — 10 Ekim 2026

### CSV VERİ: sonuç bloğunda tek tıkla eşik denemesi (Gevşet / Sık)

- Sonuç bloğuna hızlı eşik çubuğu eklendi: 🔎 Gevşet / 🎯 Sık tek tıkla tespit eşiği ve min gücü bir adım değiştirir, dilim analizi yeniden koşar ve '⚙ Gevşetildi (eşik 0.60→0.55 · min güç 0.35→0.30): dilimde … (+4 tünel)' satırı bulunan yapıyı ve farkı söyler; İnce ayar açılmaz.
- Kenarda düğme kapanır ve 'Sınırda — bu yönde daha fazla gevşetilemez' bildirilir (uygulanmayan deneme için sayı uydurulmaz); '↺ Veriden seçilene dön' otonom değerlere döner, elle slider değişimi eski deneme satırını temizler.
- Adım/sınır bilgisi tek kaynaktan (autoTune PARAM_GUIDE) okunur; saf mantık ui/ui/csvQuickTune.js içinde ve 18 yeni testle kilitli.
- VOTEX 0.4.254 Windows setup üretildi.

## 0.4.253 — 10 Ekim 2026

### CSV VERİ: analiz eşikleri veriden kendiliğinden seçilir

- Dilim sayısı, tespit eşiği, min güç ve sigma artık CSV yüklenince veri istatistiğinden seçilir (autoTune kuralları: SNR, alan, tarama boşluğu); İnce ayar katmanına dokunmak gerekmez.
- Seçim SESSİZ uygulanır (ağır 3D kurulumu tekrar tekrar zamanlanmaz) ve sonuç bloğunda '⚡ Veriden seçildi: dilim 12 · tespit eşiği 1.30 · min güç 0.60 · σ 2.5' satırıyla bildirilir; öneri yoksa satır gizli kalır.
- Kullanıcı sonrası elle değiştirirse öğrenme penceresi kaydeder ve sonraki yüklemede o tercih (🧠) kazanır; pencere programatik uygulamadan önce kapatılır ki uygulamanın seçtiği değer kullanıcı tercihi sanılmasın.
- VOTEX 0.4.253 Windows setup üretildi.

## 0.4.252 — 10 Ekim 2026

### CSV VERİ: yorum satırlarındaki hatalı karakter düzeltmesi

- `csvPanel.js` ve AGENTS.md notundaki iki yorum satırında yanlışlıkla kalmış Kiril 'е' harfi temizlendi (davranış değişmedi; çalışan kod yolu 0.4.251 ile aynı).
- Kaynak, 0.4.251'deki sade düzen ve otonom CSV akışını (sonuç üstte, katlı ince ayar, yükleme sonrası otomatik analiz + 3D + sonuç özeti) aynen içerir.
- VOTEX 0.4.252 Windows setup üretildi.

## 0.4.251 — 10 Ekim 2026

### CSV VERİ sekmesi: sade düzen + sonuç artık kendiliğinden geliyor

- Sekme yeniden düzenlendi: sonuç blokları (önizleme, ısı haritası, dilim raporu) düğme satırının HEMEN altına taşındı — eskiden sekmeyi baştan sona kaydırmadan görünmüyordu. 20+ ayar iki katlanmış gruba alındı: 'İnce ayar · eşikler ve filtreler' ve 'Ek görünümler · GPS · hizalama' (varsayılan kapalı).
- Sadeleştirme üst katmanda yapılır (csvPanel.js → simplifyCsvLayout); hiçbir ID, dinleyici veya işaretleme kaldırılmadı, kontroller çalışmaya devam ediyor (paketleme UI sağlık kontrolü iki modda da geçti).
- Akış otonom oldu: dosya seçme, toplu yükleme, sürükle-bırak, dataset seçimi ve birleştirme yollarının hepsinde autoAnalyzeCsv() dilim analizini, yapı tespitini ve 3D kurulumunu tek tuş bekletmeden yapar; '3D Oluştur' yalnız elle yenilemek için kalır.
- Sonuç satırı eklendi (SONUÇ): nokta sayısı, yer altı bandı ve bulunan yapılar (ör. '✓ 576 nokta yüklendi · 576 nokta yer altı bandında · 2 oda · 1 metal') ve durum rozeti ('Harita + 3D hazır'). Metin csvResultSummary.js içinde saf ve testli; bulgu yoksa 'belirgin yapı bulunamadı' denir, sayı uydurulmaz.
- Tarayıcıda gerçek DOM akışı doğrulandı: 2 CSV bırakıldı → 576 nokta, ısı haritası ve dilim raporu kendiliğinden oluştu, katlı filtre/slider'lar ve elle '3D Oluştur' hatasız çalıştı.
- Bilinen sınır: tek dosya yolunda yerel dosya seçici Tauri gerektirir; tarayıcı testi toplu/sürükle-bırak yolundan yapıldı (paketli uygulamada ikisi de aynı zinciri çalıştırır).
- VOTEX 0.4.251 Windows setup üretildi.

## 0.4.250 — 9 Ekim 2026

### Hizalama: yanlış tıklanan noktayı öngörülen piksele taşı

- "Düzelt" yolu iki yönlü oldu: hatalı noktanın DEĞERİ yanlışsa olması gereken CSV (0.4.249), TIKLAMASI yanlışsa olması gereken piksel önerilir. Panel ikisini yan yana sunar: '✓ Değer yanlışsa: P4'ü x, y m yap' ve '✓ Tıklama yanlışsa: P4'ü (x, y) piksele taşı' — nokta silinmez, tek tıkla düzeltilir.
- Yeni çekirdek fonksiyonu predictPixelForPoint: noktayı dışlayan dönüşümün tersi (ölçek sıfırsa öneri üretmez); arbitrateSuspects çıktısı da her aday için suggestedPixel taşır.
- Uydurma sınırı: gereken kayma görüntünün PIXEL_FIX_MAX_SHIFT (0.12) oranını aşıyorsa veya piksel görüntü dışına düşüyorsa 'yanlış tıklama' makul sayılmaz, düğme gösterilmez ve 'Tıklama hatası olamaz: değerin oturması için noktanın görüntünün %X'i kadar taşınması gerekirdi' notu yazılır.
- clickToAlign.movePoint (görüntü dışı koordinatı reddeder) noktayı taşıyıp hizalamayı yeniden hesaplar; panel yalnız çözülmüş kazanan veya tek şüpheli için önerir.
- Kabul akışı (tarayıcıda gerçek DOM): 5 nokta, P4 1.3 m sapan tıklama → şüpheli P4 → 'P4'ü (0.000, 1.000) piksele taşı (görüntünün %7.5'i)' → uygula → nokta korunur, şüphe kalkar, 60/100 → 100/100 (RMSE 0.00 m). 9 m sapmada düğme gizlenir.
- Bilinen sınır: tıklama yolundaki renk şeridi kaydırması (AGENTS.md) yüzünden elle tıklanan hizalama x ekseninde kayabilir; bu durumda çözümleme 'ayırt edemedi' der ve öneri çıkmaz.
- VOTEX 0.4.250 Windows setup üretildi.

## 0.4.249 — 9 Ekim 2026

### Hizalama: yanlış referans noktasını silmek yerine düzeltmeyi öner

- Kazanan hipotezin dönüşümü yanlış noktanın olması gereken CSV değerini verir; panel 'olması gereken -9.0, 9.0 m (girilen değerden 5.0 m sapıyor)' notu ve tek tıkla '✓ P4'ü x, y m yap' düğmesi sunar — nokta silinmez, değeri düzeltilir.
- Yeni çekirdek fonksiyonu predictCsvForPoint: noktayı dışlayarak kurulan dönüşümün o nokta için öngörüsü (deltaM ile sapma); çözümleme çıktısındaki suggested alanı aynı bilgiyi taşır.
- Öneri yalnız çözülmüş kazanan veya tek şüpheli için gösterilir; çözülemeyen çelişkide bir adayın değerini yazmak tahmin olurdu — uydurma yok.
- Kabul akışı: 4 nokta + yanlış Y değeri → öneri (-9.0, 9.0) → uygula → nokta korunur, şüphe kalkar, kalite 40/100'den 90/100'e çıkar.
- VOTEX 0.4.249 Windows setup üretildi.

## 0.4.248 — 9 Ekim 2026

### Hizalama: çelişen referans noktasını CSV ölçüm alanıyla çöz

- Çelişen iki adaydan hangisinin yanlış olduğu artık CSV ölçüm alanıyla belirleniyor: her aday için 'bu nokta yanlış' hipotezi kurulur, image grid'i CSV çerçevesine taşınır ve ölçülen alanla uyumu ölçülür; kullanıcıya TEK isim söylenir (ör. 'P4 yanlış görünüyor') gerekçe uyum yüzdeleriyle birlikte gösterilir.
- Uyum ölçütü korelasyon / (1 + normalize RMSE). Yalnız korelasyon kullanmak yetmiyordu: korelasyon monoton yeniden ölçeklemeye duyarsızdır ve yumuşak tek modlu sahalarda yanlış adayı kazandırıyordu (ölçüldü: yanlış 0.97 / doğru 0.85); genlik terimi kaymayı cezalandırır.
- Veri yetmezse uydurulmuyor: CSV yok, örtüşen ölçüm az, alan sabit veya adaylar ayrışmıyorsa 'çözülemedi' denir ve iki aday birlikte gösterilir (ölçüm yoksa 'yok' denir).
- Dönüşüm matematiği tek kaynakta toplandı (coordinateAlignment.fitTransform): kalite kapısı kullanıcıya dönük iddiaları korur, çözümleme hipotezlerini 3 noktayla da kurabilir.
- VOTEX 0.4.248 Windows setup üretildi.

## 0.4.247 — 9 Ekim 2026

### Manuel hizalama: şüpheli referans noktası işareti

- Hizalama sonrası artığı (residual) diğerlerinden ayrışan referans noktası işaretleniyor: tuvalde turuncu nokta + kesikli halka + ⚠ etiketi, panelde artık miktarı ve tek tıkla '✕ Sil' düğmesi.
- Ölçüt tek kaynakta: CoordinateAligner.suspectPoints() — en az 1 m sapma ve diğer noktaların ortalamasının en az 2.5 katı; küçük gürültü veya havuz ölçeği uyuşmazlığı şüpheli işaretlemez.
- 4 noktada tek yanlış nokta en küçük kareler dönüşümünü ikiye böldüğü için iki aday EŞİT artık verir; panel bunu 'P3 ve P4 çelişiyor' diye birlikte bildirir, tek nokta uydurulmaz.
- Şüpheli önerilen nokta silinince hizalama anında yeniden hesaplanır, uyarı kalkar ve kalite skoru yükselir.
- VOTEX 0.4.247 Windows setup üretildi.

## 0.4.246 — 9 Ekim 2026

### Manuel hizalama: 4 noktanın altı reddedilir, kullanıcı uyarılır

- `coordinateAlignment.MIN_CONTROL_POINTS` (= 4) yeni asgari: bu sayının altında `computeManualTransform()` dönüşüm ÜRETMEZ, `addControlPoint` null döner. Gerekçe: 2-3 noktada regresyon artığı tanım gereği sıfırdır, yani RMSE yanlış eşleştirmeyi de “mükemmel” gösterir; 4 noktada sistem fazla belirlenmiş olur ve RMSE gerçek bir hata ölçüsüne dönüşür.
- HİBRİT paneli bu kuralı kullanıcıya söyler: 4 nokta altında “⛔ Hizalama uygulanmadı” kalite uyarısı çıkar, “Hizalamayı Uygula” düğmesi kapalı ve etiketi “⛔ En az 4 nokta” olur; nokta sayacı “2/4 nokta · 2 nokta daha gerekli” biçiminde yol gösterir. Eksik nokta yokken analiz otomatik (sınır bazlı) hizalamayı kullanmaya devam eder.
- Kalite skoru ölçülen RMSE'ye göre düzeltildi: kusursuz 4 noktalı eşleşme artık 0.00 m RMSE ile “iyi” (90/100) alır (eski `rmse > 0` koşulu sıfırı “ölçüm yok” sayıp 20 puan düşürüyordu); panel kalite kutusu uydurma RMSE yerine hizalamanın ölçtüğü değeri gösterir.
- `hybridEngine` sınırlardan türettiği referans setini dört noktaya tamamlar (motor manuel modda dönüşümünü korur); `index.html` yönlendirme metni “en az 4 nokta · sağ tık: nokta sil” olarak güncellendi.

### Sürüm güncellemeleri

- VOTEX 0.4.246 Windows setup üretildi (Votex + VotexArtemis).

## 0.4.245 — 9 Ekim 2026

### Proton ELIC görüntüleme: seyrek grid hücreleri artık kendi konumuna yerleşiyor

- ELIC görüntü grid'i ve füzyon grid'i **seyrektir** (yeşil zemin ve renk eşleşmesi olmayan piksel hücre üretmez). Hücreler dizideki sıraya göre yerleştirildiği için 2D birleşik harita ile 3B manyetik yüzey kayıyordu — yeni `ui/hybrid/gridRender.js` her hücreyi `gy*gridRes+gx` konumuna koyar, veri olmayan hücre delik kalır (uydurma değer yok).
- 3B manyetik yüzey artık füzyon çerçevesinden kurulur (`fuseDataSources.bounds`); yapılar ve derinlik aynı çerçevede olduğu için üçü üst üste oturur (kontrol: yapı ↔ en yakın yüzey vertexi < 1 hücre, işaret uyumlu).
- Image-only yolda füzyon hücreleri `gx/gy` kimliğini korur (`fusionGridFromImage`) — derinlik eşleştirmesi ve kümeleme yarım hücre kaymaz.
- 2D birleşik harita kare çerçevede 320×320 çizilir; hücreler kare kalır, CSV noktaları hücrelerle aynı (füzyon) sınır karesinde gösterilir, harita künyesi kontur/gradyan katmanlarını adlandırır.
- HİBRİT sekmesi Votex ray'ında görünür hale getirildi (`index.html`'deki satır içi `display:none` kaldırıldı) — panel artık kod ile `setModule("hybrid")` çağrılmadan da erişilebilir.

### Sürüm güncellemeleri

- VOTEX 0.4.245 Windows setup üretildi (Votex + VotexArtemis).

## 0.4.244 — 9 Ekim 2026

### Saha raporu taslağı: yerel asistan ölçümden yazdırılabilir rapor üretir

- Yerel asistan yeni ui/ai/reportDraft.js ile 'rapor taslağı hazırla' sorusuna yedi bölümlü Türkçe taslak üretir: künye, tarama, bulgular, operatör gözlemleri, saha denetimi, ölçüm sınırı, not ve imza.
- 'raporu kaydet' taslağı yazdırılabilir tek dosya HTML olarak bırakır (masaüstünde kaydetme diyaloğu, tarayıcıda indirme yedeği); dosya adı kaynak ve tarih taşır.
- Rapor 'Rapora ekle' ile işaretlenen hedefleri önceler (panel seçimi tespit kimliği tutar, kanonik özet hedefe çözer); seçim yoksa inceleme sırası yazılı olarak belirtilir.
- Uydurma yok: derinliği olmayan hedefte sayı yerine 'derinlik yok' yazılır, ölçüm sınırı her taslakta görünür, HTML kullanıcı verisini kaçırır.
- VOTEX 0.4.244 Windows setup üretildi.

## 0.4.243 — 9 Ekim 2026

### DTA'sız yerel asistan: sohbet yüzeyi ölçülen vaka verisinden yanıtlar

- Sohbet yüzeyi DTA bağlı değilken yeni ui/ai/localAssistant.js ile yerel yanıt verir: soruyu kanonik vaka özeti, saha denetimi ve arşiv karşılaştırmasından üretir; uydurma yok, ölçüt yoksa sınırını söyler.
- DTA bağlanınca kendiliğinden devralır (yoklama durmaz); durum satırı 'DTA bağlı' / 'Yerel asistan · ölçüm verisinden' olarak dürüstçe ayrışır, asistan etiketi sağlayıcıya göre yazılır.
- VotexArtemis DTA paketlemediği için bu mod orada normal çalışma biçimidir; hesap motoru (VPE) durumu ve LEGACY3DMAG için motor kararlarının nerede üretildiği yanıtta açıkça belirtilir.
- VOTEX 0.4.243 Windows setup üretildi.

## 0.4.242 — 9 Ekim 2026

### Artemis'in DTA yüzeyi gerçeğe bağlandı: paylaşılan DTA kanalı

- DTA gelen kutusu artık moda bölünmez: %APPDATA%\Votex\dta_inbox.json her iki programda da aynı dosyadır (DTA bu yolu sabit okur).
- 0.4.240'ta veri dizini moda bölünürken bu kanal da bölünmüştü; Artemis'te 'Ekranı yorumla' isteği kimsenin okumadığı dosyaya yazılıyordu.
- Kullanıcı verisi (ayarlar/arşiv/oturum/ipucu) moda bölünmeye devam ediyor; kilit testleri app_identity ve app_settings içinde.
- VOTEX 0.4.242 Windows setup üretildi.

## 0.4.241 — 9 Ekim 2026

### Modül sahipliği kaydı (MODULE_REGISTRY) + mod-farkında arayüz sözleşmesi

- Bakım sürümü.
- VOTEX 0.4.241 Windows setup üretildi.

## 0.4.240 — 9 Ekim 2026

### İki program: Votex ve VotexArtemis ayrı kurulum

- Votex ve VotexArtemis artık aynı kaynaktan iki ayrı program: VITE_APP_MODE=elic → dist/ (GÖRÜNTÜ/CSV/HİBRİT), artemis → dist-artemis/ (LEGACY3DMAG + 3D ölçüm + DTA sohbeti).
- VotexArtemis gerçek ayrı kurulum üretir: npm run build:installer:artemis + build_single_setup.py --artemis --skip-tauri; ray yalnız LEGACY3DMAG/ARAÇLAR/SİSTEM gösterir.
- Kullanıcı verisi çalışan exe adıyla ayrıldı: VotexArtemis.exe → %APPDATA%\VotexArtemis (ayarlar, arşiv, oturum, ipuçları); güncelleme diğer programın klasörüne dokunmaz, Artemis kendi güncelleme staging'ini kullanır.
- Her Tauri derlemesi moda özel ikili kopyası bırakır (votex-elic.exe / votex-artemis.exe); paketleyici yalnız bu kopyadan beslenir, yanlış modun arayüzü setup'a giremez.
- release artık iki kurulumu birden üretir ve Artemis hash'ini de doğrular; DTA cihaz profili varsayılanı moda bağlı (Artemis → LEGACY3DMAG).
- VOTEX 0.4.240 Windows setup üretildi.

## 0.4.239 — 9 Ekim 2026

### Legacy 3D MAG: seçili tespitte ikinci (T-) etiketi kaldırıldı

- Seçili Legacy tespitinin üstünde beliren ikinci etiket (T-n kısa rozeti) kaldırıldı; tek kaynak adım/rank detay kartı.
- Kılavuz katmanları korunur: yüzey bağı çizgisi, eksen artı işareti ve seçim halkası.
- Kullanılmayan rozet yardımcıları (legacySelectionBadgeDataOf / verificationBadgeAccentOf) ve testleri temizlendi; yerine ikinci etiketin eklenmediğini doğrulayan testler eklendi.
- VOTEX 0.4.239 Windows setup üretildi.

## 0.4.238 — 9 Ekim 2026

### Legacy 3D MAG: sol panelde 2D saha haritası

- Sol panele tepeden bakış 2D saha haritası eklendi: serpantin numaralı adım ızgarası, ölçülen adımlar, metal/anomali tespitleri ve metre ölçek cetveli.
- Hücre veya tespite tıklama, panel listesindeki aynı kartı tetikler: 3D odak, kart vurgusu ve durum mesajı tek yoldan yürür.
- Tekerlek: imleç merkezli zoom (1x-8x), sürükle: kaydırma, çift tık/Sığdır: sıfırlama; sürükleme sonrası tıklama bastırılır.
- Katman çipleri (ızgara · adım no · ölçüm · tespit) ve adım numaraları panel numaralarıyla birebir aynıdır; veri yokken kart gizli kalır.
- VOTEX 0.4.238 Windows setup üretildi.

## 0.4.237 — 9 Ekim 2026

### Legacy 3D MAG adım numaralandırma: serpantin (komşu) sıra

- 5×3 gibi matrislerde adımlar artık hat boyunca serpantin akar: 1..5 düz, 6 hemen yanındaki hat ucunda, 10'dan sonra 11 yine komşu adım.
- Panel adım listesi, 3D 'Adım N' etiketleri ve tespit–adım eşlemesi aynı komşu sırayı paylaşır; satır başına geri zıplama biter.
- Soldan/sağdan numaralandırma yönü hangi hattın 1'den başladığını belirlemeye devam eder.
- Serpantin komşuluk regresyon testleri eklendi (ltr/rtl, tek/çift sütun).
- VOTEX 0.4.237 Windows setup üretildi.

## 0.4.236 — 9 Ekim 2026

### 2D önizleme: zoom/pan, etiket, katman ve tıklama-odak

- Bakım sürümü.
- VOTEX 0.4.236 Windows setup üretildi.

## 0.4.235 — 8 Ekim 2026

### Analiz Raporu paneli tamamen kaldırıldı

- Analiz Raporu paneli (analysisPanel.js), 📊 Analiz Raporu butonu, i18n anahtarları ve generate_analysis_reports UI sarmalayıcısı kaldırıldı; analiz özetleri log ve rapor dışa aktarımıyla sürüyor.
- VOTEX 0.4.235 Windows setup üretildi.

## 0.4.234 — 8 Ekim 2026

### Etiket tanımları backend uyumu + otomatik rapor paneli kaldırma

- Backend morphology_label/regularity/report etiketleri UI kararıyla hizalandı (Demir veya Bakır / Demir ve Oksitlenme / Değerli metal); 'tür doğrulanmadı' ibaresi tüm rapor ve ipucu etiketlerinden kaldırıldı.
- Görsel analizi sonrası 📊 Analiz Raporu paneli otomatik açılmıyor artık — manuel butonla açılır.
- Rapor dışa aktımında İpucu alanı çevrili etiket gösterir; nötr yedeği '—' oldu.
- VOTEX 0.4.234 Windows setup üretildi.

## 0.4.233 — 8 Ekim 2026

### 3D metal etiket yeniden adlandırma + balon küçültme

- Metal etiketleri: core_halo → Değerli metal, diffuse/ox → Demir ve Oksitlenme, compact → Demir veya Bakır; 'tür doğrulanmadı' TR/EN tamamen kalktı (metalFocus log dahil)
- Kırmızı alarm balonu: çekirdek r*0.6 (ALARM_CORE_SCALE), min 0.12→0.07, halo 1.7→1.1, gölge/halka ve PointLight menzili küçüldü; labels.test + measuredFidelity balon testi eklendi
- VOTEX 0.4.233 Windows setup üretildi.

## 0.4.232 — 8 Ekim 2026

### Harita başına son kullanılan ölçek hatırlanır ve önerilir

- map_scale_memory (fingerprint → en/boy, 100 kayıt): set_map_scale görsel anahtarıyla, build_surface_3d analizde hatırlar; suggest_map_scale ile dosya seçiminde ön-doldurma + log
- Otomatik = boş kalır (eksen hatırlanmaz); kayıt yoksa sessiz geç; cargo lib 276 + test:js 727 yeşil
- VOTEX 0.4.232 Windows setup üretildi.

## 0.4.231 — 8 Ekim 2026

### Harita ölçeği yüklü yüzeye anında uygulanır

- En/Boy değişince yeniden analiz olmadan uygulama: planRescale.js saf yeniden ölçekleme (plan metreleri eksen çarpanıyla, dikey/normalize/bayraklar değişmez) + applySurface ile anında yeniden çizim, cetvel/önizleme tazelenir
- CSV overlay atlanır, kalibre-olmayan (mapWidthM=0) arşivlere dokunulmaz; test:js 727 (yeni planRescale.test.js 9/9)
- VOTEX 0.4.231 Windows setup üretildi.

## 0.4.230 — 8 Ekim 2026

### Harita okuma scalası — en/boy metre (GÖRÜNTÜ sekmesi)

- GÖRÜNTÜ sekmesine En/Boy (m) girdisi: backend MAP_WIDTH_M=24 hardcode yerine kullanıcı ölçeğini alır (boş = 24 m × grid oranı); ayar olarak kalıcı (set_map_scale + AppSettings)
- Sadece harita ölçekleme: bayraklar true, dikey aralık 15/30 değişmez; cargo lib 273 + test:js 718 yeşil
- VOTEX 0.4.230 Windows setup üretildi.

## 0.4.229 — 8 Ekim 2026

### CSV overlay 188 uyumlu birim söylemi

- csvOverlay 'render unit' metinleri ve poolSizeM birim söylemi 188 metre semantiğine döndü (hacim/havuz satırları artık ' m')
- test:js 718 yeşil; build + check-ui + diff-check temiz
- VOTEX 0.4.229 Windows setup üretildi.

## 0.4.228 — 8 Ekim 2026

### Birleşik metre formatı: boşluksuz m kalmadı

- Analiz paneli ve KML derinlik/başlık metinleri ' m' ile yazılır (analysis_report.rs, mod.rs evidence, kmlExport.js)
- Rapor fmtM + harita başlığı, HUD/panel/canvas metre etiketleri tek biçime bağlandı; test:js 718 + cargo lib 272 yeşil
- VOTEX 0.4.228 Windows setup üretildi.

## 0.4.227 — 8 Ekim 2026

### Ölü kod onarımı — derinlik kırpması

- A1 no-op kırpması düzeltildi: '(top+height).min(depth_range.max(top+height))' kimse zamanında 'top+height' eşitti; yan dal bottom artık gerçekten depth_range'e kısılıyor (build.rs side_cover_floor_cued + VPE decide/depth.rs, bit düzeyinde eşit kalır).
- VPE kuyu dalındaki ölü '_d' değişkeni (footprint > 2.8 → d*0.28, hesaplanıp atılıyordu) kaldırıldı; legacy build.rs'teki 'd' kullanımı (width/length'e uygulanıyor) korundu. Parite testleri yeşil.
- VOTEX 0.4.227 Windows setup üretildi.

## 0.4.226 — 8 Ekim 2026

### CSV derinlik ölçeği — görüntü yoluyla eşitlendi

- CSV analiz yolu toprak derinlik çarpanını ve görüntü yolundaki depth_base mantığını uygular: 'surface::depth_range_for(view, soil)' tek kaynak oldu (yan 15 / dik 30 m × toprak profili); istemciden gelen depthRangeM kaldırıldı.
- CSV yüzeyinin toprak alanları artık sahte 'csv_import' yerine gerçek profilden doluyor (soil_profile/soil_depth_scale/soil_correction_applied/soil_label); rapor ve özet satırları doğru toprak etiketini gösteriyor.
- VOTEX 0.4.226 Windows setup üretildi.

## 0.4.225 — 8 Ekim 2026

### 0.4.188'e dönüş — derinlik gösterimi ' m'

- Derinlik gösterimi 0.4.188 düzenine döndü: formatDepthUnit motoru ' m' üretiyor (yapı listesi, HUD cetveli, 3D tooltip'leri, analiz paneli, raporlar ve pick dahil 14 dosya); depthDisplay notu fiziksel metre ölçeğine güncellendi.
- Saha raporu derinlik aralığı ve tier hayalet etiketindeki ' unit' kalıntıları ' m' oldu; saha raporu testindeki kalibrasyon dönemi 'metre değildir' ters iddiası 188 davranışına göre kaldırıldı.
- VOTEX 0.4.225 Windows setup üretildi.

## 0.4.224 — 8 Ekim 2026

### 0.4.188'e dönüş — derinlik kalıntıları

- VPE kuyu derinliği 0.4.188 formülüne döndürüldü: votex-prob decide/depth.rs şaft dalı 0.12 şematik işaretçi yerine yeniden 7.5 m derin kuyu (0.4.189 kalıntısı temizlendi).
- Dik görünüm derinlik etiketleri yeniden 'm': legacyDikPanel/legacyDikModel/legacyDikOverlay'de render-unit 'unit' kalıntısı 13 noktadan temizlendi.
- VOTEX 0.4.224 Windows setup üretildi.

## 0.4.223 — 7 Ekim 2026

### 0.4.188'e dönüş — kalibrasyon kaldırıldı

- Yüzey metrik kalibrasyon girişi (plan eni/boyu + düşey aralık) ve render-unit semantiği kaldırıldı; ölçek daima fiziksel metre (0.4.188 davranışı).
- Dik görünüm kuyusu yeniden 7.5 m derin kuyu olarak çiziliyor; rapor ve dışa aktarım kalibrasyon notları temizlendi.
- Eski kayıtlar açılırken ölçek bayrakları normalizeScaleFlags ile 188 davranışına tamamlanır.
- VOTEX 0.4.223 Windows setup üretildi.

## 0.4.190 — 6 Ekim 2026

### Sürüm güncellemeleri

- Yan ve dik çekimde isteğe bağlı yüzey eni/boyu metre kalibrasyonunu bağımsız uygula
- VOTEX 0.4.190 Windows setup üretildi.

## 0.4.189 — 6 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.189 Windows setup üretildi.

## 0.4.222 — 6 Ekim 2026

### Sürüm güncellemeleri

- Tarama alanı ölçeği yan çekimde de kullanılabilir: saha genişliği/uzunluğu yan görünümde de girilir; iki değerin ortalaması «ortalama çekim alanı» olarak yatay ölçeği belirler (tek değer girilirse doğrudan ortalama çekim alanı sayılır). Üstten görünümde en/boy ayrı ölçek olur; düşey kalibrasyon kuralı değişmedi.
- VOTEX 0.4.222 Windows setup üretildi.

## 0.4.221 — 5 Ekim 2026

### 0.4.181 davranışına dönüş

- ELIC doğrulama kutusu, 3B işaretler ve Rapor Al dışa aktarma kaldırıldı (0.4.192-0.4.195).
- Çekim fotoğrafı eşleştirme ve Çekim Arşivi kaldırıldı (0.4.198, 0.4.205).
- Ölçülen 3D manyetik anomali simetri kipi ve Metal Kademe 1/2/3 etiketleri kaldırıldı (0.4.218, 0.4.219).
- 📐 Ölçek denetim kutusu ve çizim kipi seçicisi kaldırıldı; sessiz ölçü kırpma düzeltmesi korundu (0.4.214).
- csvPanel t() import düzeltmesi, ters clamp düzeltmesi, küre CSV ölçekleme ve Inno kapanış filtresi korundu.
- VOTEX 0.4.221 Windows setup üretildi.

## 0.4.220 — 4 Ekim 2026

### Sürüm güncellemeleri

- Inno Setup upgrade closes the VotexProb engine before replacing installed files
- VOTEX 0.4.220 Windows setup üretildi.

## 0.4.219 — 4 Ekim 2026

### Metal Kademe 1/2/3 sinyal sınıflandırması

- Anomali gövdeleri artık sinyal kademesiyle etiketlenir: Metal Kademe 1 (yüksek), Kademe 2 (orta), Kademe 3 (düşük); negatif kutupte Boşluk Adayı Kademe 1/2/3. Kademeler taramaya göre normalize edilir (tespit eşiğinin katı, raporda ayrıca σ katı) ve metal miktarı ölçtüğü iddia edilmez.
- Simetri puanı düzeltmesi: ayna düzlemi üzerinde kalan (kendi yansıması kendisi olan) voxel'ler artık eşleşme sayılıyor; mükemmel simetrik küpler 2/3 yerine tam puan alıyor.
- VOTEX 0.4.219 Windows setup üretildi.

## 0.4.218 — 4 Ekim 2026

### Simetrik manyetik gövde analizi

- Opsiyonel manyetik şekil analizi: işaretli manyetik güç sapmalarından (pozitif=kırmızı, negatif=mavi/boşluk adayı) 3B anomali gövdeleri türetilir ve yalnız 3B ayna simetrisi filtresini geçen gövdeler çizilir — eski akış bayrak kapalıyken değişmez.
- Küresel kabuk örneklemelerinde ölçülmemiş hacim asla doldurulmaz; rapor kalibre edilmemiş birim uyarısı ve gerekçe (yetersiz 3B yayılım / düşük simetri puanı) gösterir.
- VOTEX 0.4.218 Windows setup üretildi.

## 0.4.217 — 3 Ekim 2026

### Proton ELIC HUD temizliği

- Pusula ve Depth HUD çizgilerini kontrollü örneklerle algıla, nötr vuruşları temizlerken renkli manyetik sinyali koru
- VOTEX 0.4.217 Windows setup üretildi.

## 0.4.216 — 3 Ekim 2026

### Proton ELIC HUD temizliği

- Pusula ve Depth çizgileri geometrik tanıma ve yerel renk doldurmayla analiz öncesinde temizlenir; geniş harita alanları silinmez.
- Kontrollü HUD ve renk koruma regresyon testleri eklendi; üç görüntüde aynı parametrelerle karşılaştırıldı.
- VOTEX 0.4.216 Windows setup üretildi.

## 0.4.215 — 2 Ekim 2026

### Sürüm güncellemeleri

- Ölçüm kapsamı notları tek kaynağa bağlandı (scopeNotes.js): kalibrasyon, invert proxy ve jeotermal notları 21 kopyadan 9 sabide toplandı.
- Buton başlıkları ve lejant notları tek kaynaktan dolduruluyor; müşteriye giden HTML/GeoJSON çıktıları birebir aynı.
- VOTEX 0.4.215 Windows setup üretildi.

## 0.4.214 — 2 Ekim 2026

### Ölçek denetimi ve çizim anahtarı

- DIK/ELIC çizim yolunda sessiz ölçü kırpması giderildi: metal ayak izi artık 1.2 m tavanla küçültülmüyor (yalnız harita sınırı kadar).
- Tek "Ölçümlü çizim / Dekoratif" anahtarı eklendi (`measuredScale.js`); metal glow, arazi pürüzü, oda parıltısı, su damlacığı, alarm halo/gölge halkası ve CSV metal halosu artık tek bir anahtardan yönetiliyor. Varsayılan ölçümlü.
- 3B panelinde "📐 Ölçek" denetim kutusu: her tespit için ölçülen ↔ çizilen boyut ve oranı gösterir; 1.0'ın üzerindeki eksenler kırmızı işaretlenir.
- Abartı regresyon denetimi eklendi: ölçülen boyut değişkenlerine 1.1'den büyük sayısal çarpan uygulanırsa test kırılır (metal glow zarfı, kapak yakası, ok kaydırması ve damlacık yayılması isimli sabitlere taşındı; istisna listesi boş).
- VOTEX 0.4.214 Windows setup üretildi.

## 0.4.213 — 2 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.213 Windows setup üretildi.

## 0.4.212 — 2 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.212 Windows setup üretildi.

## 0.4.211 — 2 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.211 Windows setup üretildi.

## 0.4.210 — 2 Ekim 2026

### Derinlikte kaynak ayrımlı unit gösterimi

- Ham CSV derinliği uygulanan ölçek geri çevrilerek unit gösterilir; şematik sahne derinliğine CSV ölçeği uygulanmaz.
- Derinlik kartları, 3D etiketleri, HUD, heatmap ve ELIC/HTML raporları unit gösterimine geçirildi; eksik değer tire olarak gösterilir.
- Yeni ELIC raporları kaynak ölçeğini saklar; 722 JS testi ve build/cargo kontrolleri.
- VOTEX 0.4.210 Windows setup üretildi.

## 0.4.209 — 2 Ekim 2026

### Metal anomalilerinde biçim temelli yorum

- Kompakt, yaygın ve merkez + çevresel yayılım yorumları; metal türü doğrulanmadı uyarısı.
- Doğrulanmamış değerli metal/demir tahminleri ve kazı önerileri kaldırıldı; eski tahminler güven artırmaz.
- Biçim sınırları, eski kayıtlar, raporlar ve Türkçe/İngilizce etiketler için regresyon testleri.
- VOTEX 0.4.209 Windows setup üretildi.

## 0.4.208 — 1 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.208 Windows setup üretildi.

## 0.4.207 — 1 Ekim 2026

### Kalıcı canlı CDP doğrulaması

- scripts/live altında parametrik DOM, ekran görüntüsü, çekim izolasyonu ve lightbox senaryoları eklendi.
- Timeout, başarısız çıkış kodu, JSON/PNG kanıtları ve açık oturum-temizleme izniyle güvenli test sürücüsü eklendi.
- VOTEX 0.4.207 Windows setup üretildi.

## 0.4.206 — 1 Ekim 2026

### Görüntü diyaloğu boş dosya adı

- pick_image_file dosya adı alanını açıkça boş başlatır; Windows diyaloğuna SetFileName boş değer gönderilir.
- VOTEX 0.4.206 Windows setup üretildi.

## 0.4.205 — 1 Ekim 2026

### Çekim Arşivi

- CSV panelinde kayıtlı çekimler fotoğraf, kayıt tarihi ve ELIC raporuyla listelenir.
- Çekimler CSV, fotoğraf ve özgün ELIC raporuyla geri yüklenebilir; aktif çekim elle arşivlenebilir.
- VOTEX 0.4.205 Windows setup üretildi.

## 0.4.204 — 1 Ekim 2026

### ELIC fotoğraf lightbox

- Çekim kimliği fotoğrafı tam ekran büyütülür; tıklama ve ESC ile kapanır.
- Lightbox tekrar açıldığında eski klavye dinleyicisi temizlenir; davranış testleri eklendi.
- VOTEX 0.4.204 Windows setup üretildi.

## 0.4.203 — 1 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.203 Windows setup üretildi.

## 0.4.202 — 1 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.202 Windows setup üretildi.

## 0.4.201 — 1 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.201 Windows setup üretildi.

## 0.4.200 — 1 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.200 Windows setup üretildi.

## 0.4.199 — 1 Ekim 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.199 Windows setup üretildi.

## 0.4.198 — 1 Ekim 2026

### Cekim-fotograf eslestirmesi + CSV cekim arsivi

- Her CSV cekimine saha fotografı eslestirilir (Fotograf Ekle butonu); cekim CSV + fotograf + ELIC raporu tek klasorde arsivlenir (save/list/load/delete komutlari, %APPDATA%/Votex/archive/csv_shots), ELIC HTML raporuna fotograf gomulur, JSON'a cekim kimligi yazilir.
- VOTEX 0.4.198 Windows setup üretildi.

## 0.4.197 — 1 Ekim 2026

### Cekim basina ELIC raporu izolasyonu

- Cekim (CSV) degisince eski ELIC dogrulama raporu ve 3D isaretler temizlenir; Rapor Al daima aktif cekimin raporunu verir - toplu yukleme, liste gecisi, silme, birlestirme ve temizle akislari kapsanir.
- VOTEX 0.4.197 Windows setup üretildi.

## 0.4.196 — 1 Ekim 2026

### CSV secim akisi çökmesi düzeltildi (t importu)

- csvPanel'de i18n t() fonksiyonu import edilmedigi icin CSV Dosyası Seç akışı paketli sürümlerde ReferenceError ile çöküyordu (0.4.192-0.4.195); import eklendi ve t( kullanan modülleri tarayan regresyon testi yazıldı.
- ELIC dogrulama cekirdegi verify_elic_reference, kurulu 0.4.192 üzerinde canlı CDP oturumuyla mezar1 imza verisiyle dogrulandi (referans hedefler birebir üretildi).
- VOTEX 0.4.196 Windows setup üretildi.

## 0.4.195 — 30 Eylül 2026

### ELIC parametre sliderlari + canli yeniden kosturma

- ELIC Dogrulama kutusuna k-MAD esigi (2-12 sigma) ve eslesme toleransi (0.1-1.5 m) sliderlari eklendi; degisimde dogrulama 500 ms debounce ile otomatik yeniden kosturulur (elicVerifyParams modulu + 6 birim testi).
- VOTEX 0.4.195 Windows setup üretildi.

## 0.4.194 — 30 Eylül 2026

### ELIC rapor disa aktarma (JSON + yazdirilabilir HTML)

- ELIC dogrulama raporunu JSON arsivi ve Ctrl+P ile PDF'e cevrilebilir yazdirilabilir HTML ozeti olarak disa aktaran Rapor Al butonu eklendi (elicReportExport modulu + 9 birim testi).
- VOTEX 0.4.194 Windows setup üretildi.

## 0.4.193 — 30 Eylül 2026

### ELIC referans isaretleri 3D

- ELIC referans hedefleri artik 3D sahnede yari saydam isaretler olarak cizilir: uyumlu ciftler yesil kure, ELIC'in isaretledigi ama VOTEX'in bulamadigi konumlar kirmizi halka.
- Isaretler csvOverlay cocugu olarak eklenir (gorunurluk/temizlik kalitilir), kullanici hizalamasini (transformPoint) ve normalizeData donusumunu birebir takip eder; Extra tespitler bilincli olarak cizilmez.
- Yeni modul ui/viewer/elicMarkers.js + 5 saf birim testi.
- VOTEX 0.4.193 Windows setup üretildi.

## 0.4.192 — 30 Eylül 2026

### ELIC referans dogrulama (iki asamali)

- Iki asamali uyum analizi: ELIC/Proton kure CSV'si artik yapi cizmez; VOTEX'in kendi tespitlerinin konumlarini bagimsiz dogrulayan referans harita olarak kullanilir.
- Rust cekirdegi (elic_verify): iki-tarafli medyan+-k*MAD esik, union-find kumeleme, konum/kutup eslestirmesi (matched/missed/extra/polarity-conflict), transform cercevesi destegi; 7 birim testi + mezar1 zirve imzasi regresyon kilidi.
- UI: CSV panelinde ELIC Dogrulama kutusu — uyumlu/eksik/ekstra rozetleri, konum sapmasi ozeti, kume koordinatlari.
- VOTEX 0.4.192 Windows setup üretildi.

## 0.4.191 — 30 Eylül 2026

### ELIC kure CSV entegrasyonu

- ELIC/Proton noktali virgul CSV'sinde ilk-virgul-ondalik okuma: -300,000,000 artik -300.0 olarak cozuluyor (onceki -300000000 hatalasi duzeltildi).
- Kure CSV algilama (es-yaricap kabuk) + otomatik metre olcekleme (cm varsayimi: r=300 birim -> 3 m) ve unit parametresi (mm/cm/m).
- UI status bilgilendirmesi: kure yaricapi, birim ve maksimum derinlik gosterilir.
- VOTEX 0.4.191 Windows setup üretildi.

## 0.4.190 — 30 Eylül 2026

### Dik ELIC analiz kapanma düzeltmesi

- Dik görünümde kısa kuyu yüzey işaretine metal yerleştirilirken oluşan ters clamp sınırları düzeltildi; 1.2/0.12 panic nedeniyle uygulamanın kapanması engellendi.
- Kalibre plan ölçüleri ve bilinmeyen düşey derinlik ayrımı korundu; kısa şaft metal regresyonu ve kalibre dik analiz testleri eklendi.
- VOTEX 0.4.190 Windows setup üretildi.

## 0.4.189 — 30 Eylül 2026

### ELIC kalibrasyon doğruluğu

- Plan ölçeğini bağımsız düşey referanstan ayır; ölçüm olmayan ekran görüntüsü geometrisini şematik olarak işaretle.
- VOTEX 0.4.189 Windows setup üretildi.

## 0.4.188 — 29 Eylül 2026

### DTA yazılı sohbet gecikme tanılaması

- DTA yazılı sohbet gecikmesini fazlara ayırarak ölç
- VOTEX 0.4.188 Windows setup üretildi.

## 0.4.187 — 29 Eylül 2026

### DTA Türkçe sohbet akışı

- DTA yanıt dilini netleştir ve gereksiz çeviriyi önle
- VOTEX 0.4.187 Windows setup üretildi.

## 0.4.186 — 29 Eylül 2026

### Portable engine packaging

- Sync portable DTA and VPE packaging release

## 0.4.185 — 29 Eylül 2026

### Portable engine packaging

- Bundle DTA Python and VPE engine in the combined setup
- VOTEX 0.4.185 Windows setup üretildi.

## 0.4.184 — 28 Eylül 2026

### DTA Gemini Live Ses Etkinliği Algılama

- Keep intra-utterance silence and prefix audio available to Gemini Live automatic VAD.
- Flush audio_stream_end after safe end-of-speech silence and on mic mute or pause.
- VOTEX 0.4.184 Windows setup üretildi.

## 0.4.183 — 28 Eylül 2026

### DTA Ses Gecikmesi Tanılaması

- Measure microphone-to-model-output and first-audio playback latency per spoken turn.
- Persist privacy-safe audio timing and queue-drop metrics in session diagnostics.
- VOTEX 0.4.183 Windows setup üretildi.

## 0.4.182 — 28 Eylül 2026

### DTA Ses Gecikmesi Tanılaması

- Measure microphone-to-model-output and first-audio playback latency per spoken turn.
- Persist privacy-safe audio timing and queue-drop metrics in session diagnostics.
- VOTEX 0.4.182 Windows setup üretildi.

## 0.4.181 — 28 Eylül 2026

### DTA Ses, Erişilebilirlik ve Tanılama

- Add live microphone meter and larger tablet controls.
- Expose keyboard shortcuts and persistent connection diagnostics.
- VOTEX 0.4.181 Windows setup üretildi.

## 0.4.180 — 28 Eylül 2026

### DTA Arayüz Durum ve Cihaz Göstergeleri

- Keep localized assistant state visible independently of chat activity.
- Show the explicitly selected ELIC or Artemis profile in desktop and tablet headers.
- VOTEX 0.4.180 Windows setup üretildi.

## 0.4.179 — 28 Eylül 2026

### Güvenli Profil ve Vaka Geçişi

- Preserve Artemis case context on explicit non-clear profile events.
- Serialize profile transitions with side effects and reject stale tool calls.
- VOTEX 0.4.179 Windows setup üretildi.

## 0.4.178 — 28 Eylül 2026

### Sıralı DTA ve Legacy vaka güvenliği

- Sohbet kuyruklarını güvenli sırayla işler ve cihaz profilleri arasında bağlam sızıntısını önler.
- Legacy3DMAG kanonik vaka verisini güvenli biçimde DTA'ya iletir; panel kontrollerini erişilebilir ve yeniden boyutlandırmaya duyarlı yapar.
- VOTEX 0.4.178 Windows setup üretildi.

## 0.4.177 — 27 Eylül 2026

### Genişletilebilir 3D görünüm

- Sol, sağ ve DTA panellerini bağımsız gizleme
- VOTEX 0.4.177 Windows setup üretildi.

## 0.4.176 — 27 Eylül 2026

### Cihaz profili ayrımı

- Keep Proton ELIC and Artemis analysis strictly separated
- VOTEX 0.4.176 Windows setup üretildi.

## 0.4.175 — 27 Eylül 2026

### Legacy3DMAG thermal sensor guard

- Block thermal switch and verification tools while Legacy3DMAG JSON case context is active; preserve Proton ELIC thermal workflow.
- Build DTA packages from the repository-local Derin_Tarama_Asistan source.

## 0.4.174 — 27 Eylül 2026

### Self-hosted CI

- Self-hosted Windows Actions runner düzeltmeleri: LF checkout ve Pages araç PATH'i
- VOTEX 0.4.174 Windows setup üretildi.

## 0.4.173 — 27 Eylül 2026

### Sürüm güncellemeleri

- ci: self-hosted Windows runner (votex-local) — Actions'ı GitHub-hosted faturalandırmadan bağımsız hale getir

## 0.4.172 — 27 Eylül 2026

### Sürüm güncellemeleri

- feat: sync_main — korumalı main senkron döngüsü tek komutta (PR → rebase merge → hizalama → ff)

## 0.4.171 — 27 Eylül 2026

### Sürüm güncellemeleri

- test: ci:prep — tüm Rust paketlerinin test kodu derleme denetimi (CI hazırlık)

## 0.4.170 — 27 Eylül 2026

### Sürüm güncellemeleri

- fix: dta_bridge test modülüne eksik std::io trait import'u — CI kilidi sırasında yakalanamayan derleme hatası

## 0.4.169 — 27 Eylül 2026

### Sürüm güncellemeleri

- fix: dta-bridge.yml çift name alanı — CI koşumu parse hatasıyla düşüyordu

## 0.4.168 — 26 Eylül 2026

### Sürüm güncellemeleri

- Test: resolveHashGateAction saf fonksiyon + hash gate tazeleme karari birim testleri (refresh/fail/ok matrisi)

## 0.4.167 — 26 Eylül 2026

### Sürüm güncellemeleri

- CI: dta-bridge.yml is akisi - push sonrasi sync-check (allow-missing CI modu) + Rust kopru testleri + bridge-only E2E smoke + UI testleri

## 0.4.166 — 26 Eylül 2026

### Sürüm güncellemeleri

- Artemis: kuruma VotexProb hesap motoru eklendi (DTA yerine motor profili; autostart gorevi + Run kaydi opsiyonel)

## 0.4.165 — 26 Eylül 2026

### Sürüm güncellemeleri

- Gate: hash uyuşmazlığında staging otomatik tazelensin + NSIS yeniden paketlensin (çift bump giderildi)

## 0.4.164 — 26 Eylül 2026

### Sürüm güncellemeleri

- Guard: release.mjs basina DTA uc kopya senkron kontrolu (bump'tan once durur; --skip-sync-check ile atlanir)

## 0.4.163 — 26 Eylül 2026

### Sürüm güncellemeleri

- Fix: DTA Gemini ws 1006 anormal kopmalarinda aninda reconnect (3sn -> 0.6sn pencere); kalici hatalarda 3sn + sayac sifirlama korundu

## 0.4.162 — 26 Eylül 2026

### Sürüm güncellemeleri

- Araclar: scripts/dta_update.py - tek komutla uc kopya senkron + DTA restart + canli E2E; E2E zincir testlerine ws-kopma probe'u

## 0.4.161 — 26 Eylül 2026

### Sürüm güncellemeleri

- Araclar: scripts/dta_sync_check.py - DTA uc kopya hash senkron denetleyici + npm run dta:sync-check

## 0.4.160 — 26 Eylül 2026

### Sürüm güncellemeleri

- Refactor: VotexProb koprusu paylasilan http modulune gecirildi (votex_prob::http) - dta_bridge ile ayni okuma/Content-Length kurallari

## 0.4.159 — 26 Eylül 2026

### Eklendi

- Köprü birim testleri (18 yeni): erken istemci kopması, parçalı TCP segmentleri, Content-Length tamamlama, GET'siz gövde, OPTIONS preflight (204), bilinmeyen yol → 404 fallback, text→turns dönüşümü, outbox pending/ack, dtaOnline/windowHidden bayrak yansıması, 8 iş parçacıklı eşzamanlı POST güvenliği, Content-Length bayt/karakur doğrulaması.

### Değişti

- `dta_bridge.rs` test edilebilirliğe açıldı: socket I/O `read_request`'e, sohbet uçları saf `dispatch_chat_routes`'a, gövde dönüşümü `chat_body_to_effective`'e ayrıştırıldı (davranış koruyan refactor).

## 0.4.157 — 26 Eylül 2026

### Eklendi

- Kalıcı canlı E2E sürücüsü `scripts/e2e_dta_bridge.py` (+ `npm run test:e2e:bridge` / `:bridge-only`): 0.4.154'ün 18 senaryosu + `/dta/chat` text-gövde kabul regresyonu, boot.log kanıt doğrulamalı.

### Düzeltildi

- Köprüde yarım HTTP isteği: tek `read()` istek ikiye bölününce yanıtsız kapanıyordu; başlık sonu + Content-Length tamamlama döngüsü eklendi.
- `Content-Length` karakter sayısıyla bildiriliyordu; çok baytlı UTF-8 gövdede yanıt kırpık okunuyordu — bayt sayısına çevrildi.

## 0.4.155 — 26 Eylül 2026

### Sürüm güncellemeleri

- Fix: /dta/chat ducku text govdesini halkaya cevir (asistan yaniti halkaya dusmuyordu); DTA send/receive/push boot.log enstrumantasyonu

## 0.4.154 — 26 Eylül 2026

### Sürüm güncellemeleri

- Canlı E2E doğrulaması: hide/restore işleyicileri boot.log'a '[panel] hide/restore uygulandi' kanıt satırı bırakıyor (panel_hide_quiet_audio sorgusuyla); 18/18 adım doğrulandı.

## 0.4.153 — 26 Eylül 2026

### Sürüm güncellemeleri

- README eklendi: broşür (votex.pdf) bağlantısı, ürün tanıtımı, kurulum ve geliştirici notları.

## 0.4.152 — 26 Eylül 2026

### Sürüm güncellemeleri

- votex.pdf broşürü (3 sayfa, 112 KB) repoya eklendi; hassas içerik taraması temiz (e-posta/telefon/fiyat/anahtar bulunamadı).

## 0.4.151 — 26 Eylül 2026

### Sürüm güncellemeleri

- DTA ayarı: 'Tray'de sesli yaniti susdur' onay kutusu (varsayılan açık) — panel pencereyi tray'e gizlediğinde SFX ve sesli yanıtlar otomatik susar, geri getirilince devam eder.
- SoundManager'a panel sessiz mod kapısı eklendi; ayar paneline onay kutusu yerleşti (panel_h 300/320 → 322/342).

## 0.4.150 — 26 Eylül 2026

### Sürüm güncellemeleri

- DTA penceresi tray'deyken panel başlığında 'D gizli' rozeti; durum /dta/chat/since ve get_dta_chat_since yanıtlarındaki windowHidden ile senkron.
- DTA panel-gizli moddayken kendi kendine restore olmaz: bring_to_front no-op, pencere yalnız panel 'D'yi göster' isteğiyle geri gelir.

## 0.4.149 — 26 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.149 Windows setup üretildi.

## 0.4.148 — 25 Eylül 2026

### Panelden DTA penceresini gizle/geri getir

- Panel başlığına 'D'yi gizle' düğmesi eklendi: DTA Tk penceresi tray'e küçültülür (withdraw), konuşma sesli ve araçlarla aynen sürer; düğme 'D'yi göster' olur.
- Köprüye GET /dta/window, POST /dta/window/hide ve /dta/window/restore uçları; istekler outbox'a __window_hide__/__window_restore__ sistem mesajı olarak yazılır, DTA poller işleyip ui.hide_for_panel_mode/restore_from_panel_mode çağırır.
- votex_chat poller işlenen mesajları push beklemeden tek başına ackCursor ile onaylar; pencere istekleri kuyruğa birikmez. Rust'ta dta_window_hidden durumu AppState'te.
- VOTEX 0.4.148 Windows setup üretildi.

## 0.4.147 — 25 Eylül 2026

### Panelden DTA penceresini gizle/geri getir

- Panel başlığına 'D'yi gizle' düğmesi eklendi: DTA Tk penceresi tray'e küçültülür (withdraw), konuşma sesli ve araçlarla aynen sürer; düğme 'D'yi göster' olur ve geri getirmek için yeter.
- Köprüye GET /dta/window, POST /dta/window/hide ve /dta/window/restore uçları eklendi; istekler outbox'a __window_hide__/__window_restore__ sistem mesajı olarak yazılır, DTA poller işleyip ui.hide_for_panel_mode/restore_from_panel_mode çağırır.
- votex_chat poller artık işlenen mesajları push beklemeden tek başına ackCursor ile onaylar; pencere istekleri kuyruğa birikmez. Rust tarafında dta_window_hidden durumu AppState'te tutulur.
- VOTEX 0.4.147 Windows setup üretildi.

## 0.4.146 — 25 Eylül 2026

### DTA panel otomatik katlanma süresi ayarı

- Panel başlığına otomatik katlanma süresi seçici eklendi (açık kalsın / 5 / 10 / 15 / 30 / 60 sn); seçim %APPDATA%\Votex\settings.json içinde kalıcı saklanır (dtaPanelAutoCollapseSecs).
- Zamanlayıcı panel etkileşiminde (tıklama/klavye/kaydırma) yenilenir; kullanıcı yazışmadaysa katlama ertelenir. Varsayılan: açık kalsın (0).
- VOTEX 0.4.146 Windows setup üretildi.

## 0.4.145 — 25 Eylül 2026

### DTA panel yanıtları görünür konuşma akışı

- DTA konuşması her zamanki gibi kendi penceresinde ve sesli sürer; yanıtları artık VOTEX panelinde de kendiliğinden açılır: asistan yanıtı gelince katlanır panel açılır, kullanıcı sözü yalnız rozetle bildirilir.
- Panel kapalıyken bile konuşma halkadan panelin sohbet günlüğüne düşer; panel açılınca tüm geçmiş görünecek şekilde kalır.
- VOTEX 0.4.145 Windows setup üretildi.

## 0.4.144 — 25 Eylül 2026

### VotexArtemis ayrı kurulum paketi

- VotexArtemis ayrı program: VotexArtemis.iss ile ayrı AppId, ayrı kurulum klasörü; DFT Suite'e dokunmaz.
- build_single_setup.py --artemis modu: hafif paket (votex.exe + resources), koşullu runtime kurulumu, ayrık %APPDATA%\VotexArtemis veri dizini.
- Not: 0.4.143 NSIS ağı hatasından (os error 10051) sonra bu commitle birlikte yeniden üretildi.
- VOTEX 0.4.144 Windows setup üretildi.

## 0.4.143 — 25 Eylül 2026

### VotexArtemis ayrı kurulum paketi

- VotexArtemis artık ayrı bir program olarak kuruluyor: VotexArtemis.iss ile ayrı AppId, {autopf}\VotexArtemis klasörü, masaüstü/Başlat kısayolları; mevcut DFT Suite / VOTEX / DTA kurulumlarına dokunmaz, eski kaldırıcıları çalıştırmaz, süreç kapatmaz.
- build_single_setup.py --artemis modu: yalnız votex.exe + resources stage edilir, VotexArtemis.exe olarak adlandırılır, runtime'lar (VC++/WebView2/Node/Rust) sistemde yoksa koşullu kurulur, setup meta votex_artemis_setup_meta.json'a yazılır.
- Kullanıcı verileri %APPDATA%\VotexArtemis altında ayrık; birinci çıktı KURULUM_PAKETLERI\VotexArtemis_<sürüm>_Kurulum.exe (58 MB, DTA'sız hafif paket).
- VOTEX 0.4.143 Windows setup üretildi.

## 0.4.142 — 25 Eylül 2026

### DTA köprü canlı doğrulama ve outbox ucu

- Köprüye POST /dta/chat/outbox eklendi: panel→DTA mesajı artık HTTP üzerinden de yazılabiliyor; canlı doğrulama ve dış araç entegrasyonu için test yolu.
- Paketleme kaynağı (DTA_SRC) senkronlandı: votex_chat.py ve main.py panel sohbet desteğiyle artık setup'a giriyor.
- Canlı doğrulama: DTA+VOTEX birlikte başlatıldı; heartbeat, chat push, since-cursor ve ack akışı uçtan uca doğrulandı.
- VOTEX 0.4.142 Windows setup üretildi.

## 0.4.141 — 25 Eylül 2026

### DTA köprü canlı doğrulama ve outbox ucu

- Köprüye POST /dta/chat/outbox eklendi: panel→DTA mesajı artık HTTP üzerinden de yazılabiliyor; canlı doğrulama ve dış araç entegrasyonu için test yolu.
- Paketleme kaynağı (DTA_SRC) senkronlandı: votex_chat.py ve main.py panel sohbet desteğiyle artık setup'a giriyor.
- Canlı doğrulama: DTA+VOTEX birlikte başlatıldı; heartbeat, chat push, since-cursor ve ack akışı uçtan uca doğrulandı.
- VOTEX 0.4.141 Windows setup üretildi.

## 0.4.140 — 25 Eylül 2026

### DTA köprü canlı doğrulama ve outbox ucu

- Köprüye POST /dta/chat/outbox eklendi: panel→DTA mesajı artık HTTP üzerinden de yazılabiliyor; canlı doğrulama ve dış araç entegrasyonu için test yolu.
- Paketleme kaynağı (DTA_SRC) senkronlandı: votex_chat.py ve main.py panel sohbet desteğiyle artık setup'a giriyor.
- Canlı doğrulama: DTA+VOTEX birlikte başlatıldı; heartbeat, chat push, since-cursor ve ack akışı uçtan uca doğrulandı.
- VOTEX 0.4.140 Windows setup üretildi.

## 0.4.139 — 25 Eylül 2026

### DTA panel sohbet kalıcılığı

- DTA panel sohbet geçmişi vaka oturumuna eklendi: konuşma turları fingerprint anahtarlı saha oturumuyla saklanır, arşivden aynı JSON tekrar açıldığında sohbet geri yüklenir.
- Rust halkası + oturum geri yüklemesi çift kayıt üretmez: rol+metin imzası ile dedup; en fazla 100 tur saklanır.
- Yeni vakada sohbet sıfırlanır; eski oturum kayıtları (dtaChat alanı olmadan) geriye uyumlu açılır.
- VOTEX 0.4.139 Windows setup üretildi.

## 0.4.138 — 25 Eylül 2026

### DTA panel hedef kısayolları

- DTA sohbet paneline hedef kartı kısayolları eklendi: '3D'deki 2. hedefi açıkla' gibi saha soruları tek tıkla Jarvis'e gider.
- Kısayol sırası paneldeki BİRLEŞİK HEDEFLER kartlarıyla birebir aynıdır (ÖNCE İNCELE/ADAY); paralel numaralandırma üretilmez.
- Tüm hedeflere ek olarak 'Özet' kısayolu ekler; çipler vaka değişince kendiliğinden tazelenir.
- VOTEX 0.4.138 Windows setup üretildi.

## 0.4.137 — 25 Eylül 2026

### DTA sohbet paneli köprüsü

- VOTEX 3D altına yarı saydam DTA sohbet paneli eklendi: konuşma turları ve panel mesajları localhost köprüsünde akar.
- Rust köprüsüne POST /dta/chat, GET /dta/chat/since ve GET /dta/chat/pending uçları + sohbet halkası (son 100 tur) eklendi; DTA konuşma turu bitince kullanıcı sözü ve asistan yanıtı panele itilir.
- DTA arka planda 2 saniyede bir panel mesajlarını çekip Jarvis'e iletir; köprü kapalıysa kuyrukta bekletir.
- Daha önce konuşma verisi API'den geçmiyordu; panel için yeni sohbet uçları eklendi, ipucu/durum uçları değişmedi.
- VOTEX 0.4.137 Windows setup üretildi.

## 0.4.136 — 25 Eylül 2026

### JSON dik taramada termal isteği kapat

- DTA'ya aktarılan Legacy3DMAG JSON dik tarama özetinde termal sensör doğrulaması istenmemesi açıkça belirtildi.
- İstisna yalnız JSON dik tarama bağlamına uygulanır; diğer ELIC analizleri aynı kalır.
- VOTEX 0.4.136 Windows setup üretildi.

## 0.4.135 — 25 Eylül 2026

### DTA arşiv karar açıklığı

- Benzer kabul ve ret kararlarını kapsayan arşiv bağlamı için kullanıcıya gösterilen ifade netleştirildi.
- VOTEX 0.4.135 Windows setup üretildi.

## 0.4.134 — 25 Eylül 2026

### DTA benzer vaka bağlamı

- DTA vaka özetine, kullanıcı seçimiyle arşivden benzer doğrulanmış operatör kararları eklenebilir.
- Benzerlik eşleştirmesi model eğitimi veya teşhis değildir; arşiv kimlikleri aktarılmaz.
- VOTEX 0.4.134 Windows setup üretildi.

## 0.4.133 — 25 Eylül 2026

### JSON hedef kesiti

- Legacy JSON aday kartlarına ölçüm gridinden X/Y kesit profili eklendi.
- Ölçülmemiş hücreler boş bırakılır; model derinliği ölçüm profilinden ayrı gösterilir.
- VOTEX 0.4.133 Windows setup üretildi.

## 0.4.132 — 24 Eylül 2026

### Sürüm güncellemeleri

- JSON 3D aday karşılaştırma görünümü
- VOTEX 0.4.132 Windows setup üretildi.

## 0.4.131 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.131 Windows setup üretildi.

## 0.4.130 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.130 Windows setup üretildi.

## 0.4.129 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.129 Windows setup üretildi.

## 0.4.128 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.128 Windows setup üretildi.

## 0.4.127 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.127 Windows setup üretildi.

## 0.4.126 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.126 Windows setup üretildi.

## 0.4.125 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.125 Windows setup üretildi.

## 0.4.124 — 24 Eylül 2026

### Sürüm güncellemeleri

- Bakım sürümü.
- VOTEX 0.4.124 Windows setup üretildi.

## 0.4.123 — 24 Eylül 2026

### Hassasiyet çubuğu yeniden tasarımı: kademe + keşif

- ONAYLI/ADAY kademe modeli: yüksek oranlı tespitler (z-skor ≥ 2σ veya güven ≥ 0.75) hassasiyet eşiğinden muaftır — çubuk kısalsa da asla silinmezler.
- Çubuk artık keşfi yönetir: tohum eşiği manyetik genlik z-skoruna bağlı (2.5σ ↔ 1.0σ); bitişik tohumlar birleşerek yapı olur, alan filtresi birleşik yapıda uygulanır ve kümeler şekil sınıflanır (metal/oda/tünel/boşluk).
- Silme yerine soldurma: 3D'de kademe görselleri (ONAYLI parlak, ADAY saydam, gürültü soluk), panelde kırılım sayacı (●onaylı · ◌aday · elendi).
- Rust yapı motorunda hysteresis muafiyeti (build/validate/mod kapıları) — JS/Rust parite testleri genişletildi.

## 0.4.122 — 24 Eylül 2026

### Paketleme öncesi arayüz sağlık kontrolü

- build_single_setup.py'e zorunlu arayüz sağlık kontrolü eklendi: tag dengesi ve main.layout panel düzeni sözleşmesi (panel-ops · panel-stage · panel-intel) bozuksa paketleme baştan durur.
- scripts/uiHealth.test.js ile 5 regresyon testi; --check-ui ile tek başına çalıştırılabilir.

## 0.4.121 — 24 Eylül 2026

### Arayüz düzeni düzeltmesi

- index.html'deki kapanmamış etiketler düzeltildi: TOPRAK katlaması (details) CFG/LOG/MAP panellerini ve orta/sağ panelleri yutup ekrandan taşıyordu; arayüz 3 panelli düzene geri döndü.
- Fazladan kapanan div ve erken kapanan label etiketi de temizlendi.
- VOTEX 0.4.121 Windows setup üretildi.

## 0.4.120 — 24 Eylül 2026

### Paketleme düzeltmesi

- 0.4.119 kurulum paketi, eşzamanlı derleme yarışı yüzünden eski (0.4.118) Votex.exe'yi paketlemişti; temiz 0.4.120 derlemesi + paket içi hash doğrulaması.

## 0.4.119 — 24 Eylül 2026

### Release otomasyonu

- Sürüm artırma + doğrulama + NSIS + birleşik setup akışı tek komuta indirildi: npm run release (scripts/release.mjs).
- Sürüm senkronizasyonu birim testleri eklendi (scripts/release.test.js).
- VOTEX 0.4.119 Windows setup üretildi.

## 0.4.118 — 24 Eylül 2026

### Hassasiyet hattı tamamlandı: 3D bağ, canlı sayaç, kalıcılık, tek kaynak

- Hassasiyet ayarı 3D analiz hattına (`build_surface_3d`) da bağlandı: min güven skoru %0→0.80 ↔ %100→0.15 eşlemesiyle Rust'a iletilir; JS/Rust eşik formülleri `ui/hybrid/sensitivity.js` ve `src-tauri/src/sensitivity.rs` ile ortak tanımlandı (Rust birim testleri dahil).
- Çift `min-confidence` id çakışması giderildi: hassasiyet slider'ı `main-sensitivity-slider` oldu, eski 25-70 "Min. güven" slider'ı kaldırıldı; arşiv geri yükleme ve AUTO artık kayıtlı min güveni ters eşlemeyle hassasiyet slider'ına yazar.
- Birleşik Analiz panelinde hassasiyet gerçek tespit filtresine bağlandı: renk eşleşme toleransı + min piksel alanı görüntü çözümlemeye, güven eşiği yapı tespitine uygulanır; 3D yapı kutuları süzgeçten geçer ve slider yanında canlı tespit sayacı gösterilir.
- Hassasiyet artık kalıcı: analiz oturumu (`AnalyzeSession`) ve arşiv meta/index girdileri `sensitivity` alanını saklar (eski kayıtlar uyumlu); arşiv açılışında slider doğrudan geri gelir ve saha raporu altbilgisine "Hassasiyet: %X (etiket) · min güven · eşik · min alan" satırı yazılır.
- Hassasiyet→eşik katsayıları tek kaynakta birleştirildi: `shared/sensitivity.json` hem JS hem Rust tarafından okunur; ortak `golden` vektörleri iki dildeki birim testlerle pariteyi kilitler.
- VOTEX 0.4.118 Windows setup üretildi.

## 0.4.117 — 23 Eylül 2026

### Yapı tespit hassasiyeti ayar çubuğu ve dinamik analiz

- Görünen Yapılar Hassasiyeti Ayar Çubuğu (Structure Detection Sensitivity Slider) eklendi: Birleşik Analiz panelinde %0-%100 hassasiyet ayarı ile renk/sinyal toleransı (`match_threshold`), min piksel alanı (`min_area`) ve min güven skoru (`min_confidence`) canlı olarak dinamik ayarlanabilir.
- Debounced (150ms) slider event handler'ı entegre edildi; slider sürüklendiğinde ekrandaki 2D harita ve 3D anomali tespitleri canlı olarak güncellenir.
- Rust `AnalyzeImageRequest` DTO'su ve `analyze_uploaded_image` komutu dinamik `sensitivity` parametrelerini alacak şekilde güncellendi.
- VOTEX 0.4.117 Windows setup üretildi.

## 0.4.116 — 23 Eylül 2026

### Canlı saha akışı, otomatik saha raporu ve kontrol listesi

- Bluetooth (BLE) cihaz bağlantı modülü eklendi: tarama, bağlanma, canlı veri akışı ve "⏹ Bitir ve Kaydet" ile tek dokunuşta Case Package + arşiv kaydı; bağlantı kopmasında otomatik arşivleme.
- Canlı 2D ısı haritası eklendi: tarama sürerken harita, yürüyüş izi ve ziyaret edilmemiş kare uyarısı (6×3 "kenar boş kaldı" tespiti).
- Cihaz görünümü: gökkuşağı paleti ve eşik üstü net kontur ile cihazın kendi programının görünümüne uyarlama; karşılaştırma için "Votex" görünümü seçilebilir.
- Otomatik tek sayfalık saha raporu: kapsama yüzdesi, atlanan kareler, hedef listesi ve seçilen hedeflerin 3D sahne görüntüsü eki; yazdırma/PDF ve HTML kayıt.
- Saha raporu arşive `field_report.html` olarak SHA-256 bütünlük metadata'sıyla iliştirilir; arşivden "📄 Rapor" ile yeniden görüntülenir, kurcalanma/silme bütünlükte raporlanır.
- Saha kontrol listesi modu: ✓/⚠/✗ denetim maddeleri, hüküm rozeti (TARAMA TAM / KONTROL GEREKLİ / TARAMA EKSİK) ve kapsama + yürüyüş izi SVG diyagramı.
- Birleşik objelerin operatör doğrulama durumuna göre renklenmesi (yeşil/kırmızı/turuncu) ve seçili obje için renkli 3D bilgi rozeti eklendi.
- VOTEX 0.4.116 Windows setup üretildi.

## 0.4.115 — 22 Eylül 2026

### 3D Kesit Bıçağı, Dipol Güven Motoru, Çoklu Çekim ve Saha İhracı

- Canlı 3D kesit bıçağı (clipping plane) ile anomali ve katman kesit analizi eklendi.
- Dipol manyetik karakteri ve anomali simetrisi üzerinden olasılıksal güven oranı (%) sınıflandırması geliştirildi.
- Çoklu çekim tarama birleştirici (multi-grid scan stitcher) desteği sağlandı.
- Yapılandırılmış saha ekspertiz raporu ve AR/GeoJSON export araçları entegre edildi.
- VOTEX 0.4.115 Windows setup üretildi.

## 0.4.114 — 21 Eylül 2026

### Arşiv bütünlüğü ve Case Package round-trip

- Legacy arşivlerinde `source.json`, `legacy_result.json` ve `case_package.json` için SHA-256 bütünlük metadata’sı eklendi.
- Arşiv açılışında doğrulandı, uyuşmazlık, eksik, doğrulanmadı ve eski format durumları ayrıştırılır.
- Case Package restore akışı arşiv ve taşınabilir JSON import’unda ortaklaştırıldı; doğrulanmış derived field model doğrudan korunur.
- Tauri arşiv round-trip ve kurcalanmış içerik regresyon testi eklendi.
- VOTEX 0.4.114 Windows setup üretildi.

## 0.4.113 — 21 Eylül 2026

### Öğrenme ve kalibrasyon tutarlılığı

- Öğrenilmiş tip bazlı derinlik bantlarının doğrulanmış tespit türüyle üretilmesi düzeltildi.
- 3D model, panel ve arşiv açılışında öğrenilmiş eşiklerin aynı şekilde kullanılması sağlandı.
- Kalibrasyon snapshot’ındaki gözlenen derinlik ve ölçek değerleri yeniden yüklemede korunur.
- VOTEX 0.4.113 Windows setup üretildi.

## 0.4.112 — 21 Eylül 2026

### Yerel öğrenilmiş eşik kalibrasyonu

- Sahada doğrulanan ve elenen hedef kararlarından tip, derinlik ve σ eşikleri için sınırlı yerel öğrenme katmanı eklendi.
- Az örnekle eşiklerin değişmesi engellendi; güven ve σ değerleri güvenli sınırlar içinde, derinlik bantları ise yumuşak geçişle güncellenir.
- Öğrenilmiş eşikler JSON/arşiv açılışında geri yüklenir ve hedef durum etiketlerinde kullanılır.
- Hedef kartlarına saha doğrulama/eleme kararları eklendi; kararlar fingerprint tabanlı oturumda saklanır.
- Öğrenilmiş eşikler uygulama ayarlarında kalıcı tutulur.
- VOTEX 0.4.112 Windows setup üretildi.

## 0.4.111 — 20 Eylül 2026

### Lateral yanıt adayları ve saha kalibrasyonu kalıcılığı

- Komşu tarama adımlarındaki olası aynı kaynak / lateral yanıt ilişkileri ayrı bir proxy skoru ile hesaplanır; mevcut birleşme kararını ve ölçülen footprint boyutlarını değiştirmez.
- 1 m referans kazığı okumalarına göre lateral skorlar sınırlı (0,75×–1,33×) ve medyan tabanlı otomatik ayarlanır.
- Lateral adaylar 3D'de Kanıt görünümünde kesikli mavi açıklayıcı çizgi olarak gösterilir; fiziksel bağlantı değildir.
- Kalibrasyon snapshot'ı (okumalar, önce/sonra, derinlik ölçeği, kalite) fingerprint anahtarlı saha oturumuna kaydedilir ve aynı JSON yeniden açıldığında otomatik geri yüklenir.
- Arayüzde "✓ Kalibrasyon geri yüklendi" rozeti; üst runtime durumunda kalibrasyon geri yükleme bilgisi gösterilir.
- Gerçek JSON fixture ile fingerprint oturumu + kalibrasyon geri yükleme smoke testi eklendi.
- VOTEX 0.4.111 Windows setup üretildi.

## 0.4.110 — 20 Eylül 2026

### Birleşik hedef sade görünüm ve ortak seçim akışı

- Seçili birleşik hedef için Sade, Kanıt ve Tam görünüm seçenekleri eklendi.
- Sade görünüm yalnızca seçili birleşik hedef ile yatay bağlantılarını gösterir.
- Kanıt görünümü hedefi oluşturan ham anomalileri de gösterir.
- Tam görünüm tüm saha katmanını gösterir.
- Panel, 3D overlay ve kamera seçimleri ortak case-store sözleşmesini kullanır.
- Üst durum satırında çalışan sürüm, adım yönü, görünüm, profil ve seçim gösterilir.

## 0.4.109 — 20 Eylül 2026

### Varsayılan adım numaralandırma yönü

- Legacy tarama adımlarının varsayılan numaralandırması artık sağdan sola başlar.
- 3D grid, sol panel ve JSON yeniden analiz akışı aynı RTL varsayılanını kullanır.
- Soldan sağa seçeneği korunur ve kullanıcı tarafından ayrıca seçilebilir.
- RTL varsayılanı için regresyon testi eklendi.
- VOTEX 0.4.109 Windows setup üretildi.

## 0.4.108 — 20 Eylül 2026

### Birleşik hedef güven trend grafiği

- Birleşik hedef seçildiğinde kaynak adımların güven yüzdeleri SVG trend grafiğinde gösterilir.
- İlk ve son adım arasındaki güven değişimi puan olarak görünür.
- Grafik, mevcut adım-güven-derinlik zaman çizelgesini tamamlar; ölçüm veya birleşme hesabını değiştirmez.
- Zaman çizelgesi grafik hesaplaması için regresyon testleri eklendi.

## 0.4.107 — 19 Eylül 2026

### JSON replay sözleşmesi ve runtime sürüm guard’ı

- Rust `LegacyDikResult` ile JS saha modelini aynı canonical fixture üzerinden doğrulayan replay sözleşmesi eklendi.
- Çalışan runtime sürümü uygulama başlığı ve sürüm rozetine yazılır; UI sözleşmesi de görünür hale getirildi.
- Anomali analiz yüzdeleri ve kaynak dayanakları korunur.

## 0.4.106 — 19 Eylül 2026

### Açıklanabilir anomali yüzdeleri

- Anomali analiz panelinde her yüzde için kaynak alan ve ham değer gösterilir.
- Sinyal, güven, kompaktlık ve tekrarlanabilirlik metrikleri canonical analiz DTO’sundan beslenir.
- Tekrarlı ölçüm yoksa tekrarlanabilirlik zorla üretilmez; eksik veri nedeni gösterilir.
- Yeni JSON akışı ve üretim build’i doğrulandı.
- VOTEX 0.4.106 Windows setup üretildi.

---

## 0.4.105 — 19 Eylül 2026

### Sağ dock analiz penceresi

- Anomali analiz penceresi artık ekranı karartmayan sağ dock panel olarak açılır.
- Ana 3D sahne, sol menü ve sağ rapor etkileşimleri kilitlenmez.
- Panel yalnızca seçilen anomalinin yanında görünür; adım/temizleme seçimlerinde kapanır.
- VOTEX 0.4.105 Windows setup üretildi.

---

## 0.4.104 — 19 Eylül 2026

### Anomali sinyal analiz penceresi

- Anomali seçildiğinde ayrı analiz penceresinde sinyal gücü, güven, kompaktlık ve tekrarlanabilirlik yüzdeleri gösterilir.
- Yüzdelerin dayanakları (adım, derinlik, merkez, boyut, sinyal σ, profil ve tekrar ölçümleri) görünür hale getirildi.
- Yorumların malzeme kimliği veya değerli metal kesinliği olmadığı açıkça belirtilir.
- VOTEX 0.4.104 Windows setup üretildi.

---

## 0.4.103 — 18 Eylül 2026

### Canonical birleşik geometri ve saha kararı kalıcılığı

- Birleşik hedefler canonical footprint ve connector geometri çıktısı taşır.
- 3D renderer connector/boşluk kararını tekrar hesaplamaz.
- Connector koridorları ölçülen kanıtlardan ayrı görsel katman olarak gösterilir.
- Eski büyük kutu birleşik layer builder'ı kaldırıldı; tek unified 3D layer kullanılır.
- Ayırma kararları ve birleşme politikası fingerprint'li saha oturumunda korunur.
- Zincirleme hedeflerde maksimum yatay boşluk bilgisi açıklanabilir hale getirildi.
- VOTEX 0.4.103 Windows setup üretildi.

---

## 0.4.102 — 18 Eylül 2026

### Birleşik hedef inceleme çalışma alanı

- Birleşik hedef kartı artık seçilen fiziksel hedefi tek çalışma alanında gösterir.
- Birleşik derinlik, kaynak kanıt sayısı, yatay bağlantı sayısı ve birleşme güveni ayrı metrikler olarak görünür.
- Birleşme nedenleri ve kaynak adımlar listelenir; kanıt düğmesine tıklayınca ilgili 3D bulguya odaklanılır.
- Birleşik hedef ile ham kanıt görünümü arasında geçiş korunur.
- VOTEX 0.4.102 Windows setup üretildi.

---

## 0.4.101 — 18 Eylül 2026

### Seçim/görünürlük geçiş sözleşmesi ve birleşik 3D hedefler

- Birleşme politikası, kanıt kalitesi, yatay bağlantılar ve birleşme nedenleri canonical modelde tek çıktı olarak toplandı.
- Birleşik 3D katmanı aynı canonical bağlantıları kullanır; küçük yatay boşluklarda koridor, büyük boşluklarda gerçek boşluk korunur.
- Kanıt ayak izleri kaynak kimliği/adım metadata’sıyla korunur; kırmızı metal bulgularının ölçülen boyutu genişletilmez.
- Birleşik hedef ve bağlantı regresyon testleri eklendi.
- Legacy seçim ve harita katmanı görünürlük bayrakları tek sözleşmede birleştirildi.
- Birleşik obje görünürlüğü ile eski yeraltı dilimi görünürlüğünün karışması düzeltildi.
- VOTEX 0.4.101 Windows setup üretildi.

---

## 0.4.99 — 17 Eylül 2026

### Legacy panel controller ayrıştırması

- JSON, analiz, kalibrasyon, görünüm, rapor ve AI event akışları controller katmanlarına ayrıldı.
- Legacy saha görünümü, içerik tabanlı vaka oturumu ve hedef/workflow state yapısı korunarak panel koordinatör hale getirildi.
- Yeni sürüm için JavaScript testleri ve production build doğrulandı.

---

## 0.4.98 — 17 Eylül 2026

### DTA kullanıcı verisi ve kurulum güvenliği

- DTA config, memory, logs, reports ve recordings verileri artık Program Files yerine `%APPDATA%\\DFT\\DerinTaramaAsistan` altında tutulur.
- Kurulumun Program Files klasörlerine standart kullanıcı yazma izni verme ihtiyacı kaldırıldı.
- İlk çalıştırmada eski paket içindeki kullanıcı verileri yeni kullanıcı veri dizinine taşınır.
- DTA launcher ve yardımcı süreçler kullanıcı veri dizinini ortam değişkeniyle ortak kullanır.
- VOTEX 0.4.98 Windows setup üretildi.

---

## 0.4.97 — 16 Eylül 2026

### Kurulum ayrıcalık modeli düzeltmesi

- Kurulum hedefi `{localappdata}\Programs` yerine `{autopf}` (makine-başı Program Files) olarak değiştirildi; yönetici modunda kurulan uygulama artık tüm kullanıcıların görebileceği ortak konuma kurulur.
- `UsePreviousAppDir=no` eklendi: eski per-user kurulumun kayıtlı hedefi yeni kurulumu eski konuma çekemez.
- DTA çalışma klasörlerine (config, logs, memory) `users-modify` izni verildi; standart kullanıcı altında Python config/log yazımı çalışır.
- VOTEX ayarlarındaki `dtaLaunchPath` artık yeni makine-başı DTA konumunu gösterir.
- Eski per-user kurulumlar `{localappdata}\Programs` altından sessizce kaldırılmaya devam eder; kaldırıcı başarısız olsa bile kurulum durmaz.
- VOTEX 0.4.97 Windows setup üretildi.

---

## 0.4.96 — 16 Eylül 2026

### Tek VOTEX kurulum yolu

- Nested Tauri NSIS kurulumu kaldırıldı; VOTEX artık birleşik setup içinde yalnızca doğrudan staging dosyalarından kurulur.
- Eski kaldırıcı çalışmazsa kurulum devam eder; kurulum metadata’sına SHA-256 ve paketleme modu eklenir.
- VOTEX 0.4.96 Windows setup üretildi.

---

## 0.4.95 — 16 Eylül 2026

### Kurulum dayanıklılığı

- Eski VOTEX/DFT Suite kaldırıcıları eksik veya kilitli olsa bile yeni setup kurulumu artık durmaz; uyarıyla devam eder.
- VOTEX 0.4.95 Windows setup üretildi.

---

## 0.4.94 — 16 Eylül 2026

### Saha görev akışı ve hedef çalışma alanı

- Legacy paneline `JSON → Adım → Hedef → 3D doğrula → Not / rapor` sıralı saha görev akışı eklendi.
- Sıradaki işlem tek düğmeyle başlatılır; tamamlanan adımlar görünür şekilde işaretlenir.
- Hedef kartı not/fotoğraf ve rapora ekleme işlemleriyle birleştirildi.
- Saha raporuna eklenen hedefler derinlik, güven, not ve fotoğraf bilgileriyle ayrı bölümde gösterilir.
- Üretim doğrulaması: 394 JavaScript testi geçti.
- VOTEX 0.4.94 Windows setup üretildi.

---

## 0.4.93 — 16 Eylül 2026

### Basit kullanım ve hedef odaklı saha akışı

- Legacy3DMAG paneline Basit kullanım / Uzman ayarları görünümü eklendi.
- Seçili adım veya obje için hedef kartı; derinlik aralığı, proxy orta değer, güven ve güç bilgilerini gösterir.
- Hedef modu, yalnız seçili hedefi gösterme ve önceki/sonraki hedef navigasyonu eklendi.
- Normal, Derin hedef ve Saha kazığı hazır parametre profilleri eklendi.
- Saha kalibrasyonunda önce/sonra karşılaştırması hedef kartına taşındı.
- VOTEX 0.4.93 Windows setup üretildi.

---

## 0.4.92 — 16 Eylül 2026

### Saha kazığı tekrar okumaları

- 1 m referans kazığı saha kalibrasyonunda en fazla 3 tekrar okuması kaydedilebilir.
- Okumaların ortalaması ve 1,00 m referansa göre önceki hata gösterilir.
- Parametre uygulandıktan sonra yeni okuma ile sonraki hata karşılaştırılır.
- VOTEX 0.4.92 Windows setup üretildi.

---

## 0.4.91 — 16 Eylül 2026

### İki kalibrasyon modu

- Mevcut tek obje / bilinen derinlik kalibrasyonu korunarak devam eder.
- İsteğe bağlı saha cihaz kalibrasyonu eklendi: 1 m referans kazığı cihazın derinlik ölçeği için mihenk noktası olarak kullanılabilir.
- Saha modunda hedef derinlik otomatik olarak 1,00 m olur ve tek obje derinliği mod değişiminde korunur.
- VOTEX 0.4.91 Windows setup üretildi.

---

## 0.4.90 — 16 Eylül 2026

### Cihaz–yüzey mesafesi kalibrasyonu düzeltmesi

- Legacy parametrelerinde varsayılan cihaz–yüzey mesafesi **0,10 m** olarak güncellendi.
- Mutlak üst sınır **0,20 m** yapıldı; eski 0,50 m kayıtları güvenli aralığa kısılır.
- Yerel ve AI kalibrasyon önerileri aynı 0–0,20 m sınırını kullanır.
- Rust analiz motoru artık mesafe değerini sabit 0,50 m yerine doğrulanmış parametreden alır.
- VOTEX 0.4.90 Windows NSIS setup üretildi.

---

## 0.4.89 — 15 Eylül 2026

### Adım ızgarası haritaya tam oturur

- Matris hücreleri artık kareye sıkıştırılmaz; `width/cols × depth/rows` ile harita kenarına kadar uzanır.
- 9×3 / 3×6 m gibi dikdörtgen sahalarda yandaki boş şerit kalkar.
- VOTEX 0.4.89 Windows NSIS setup üretildi.

---

## 0.4.88 — 15 Eylül 2026

### Adım numaralandırma LTR / RTL

- Soldan sağa / sağdan sola seçimi artık aynı fiziksel noktada görünen adım numarasını değiştirir.
- 3D hücre etiketleri ve sol panel listesi birlikte güncellenir (matris satır×sütun gerekli).
- VOTEX 0.4.88 Windows NSIS setup üretildi.

---

## 0.4.87 — 15 Eylül 2026

### Sol menü tespit tıklanınca boş 3D ekran

- Tespit seçiminde `legacyRealisticLayer` ve diğer detectionId’siz katman kökleri artık gizlenmez.
- Odak yolu `selectedStructureId` + seçim rehberi + ebeveyn zincirini açar.
- Legacy JSON yüklenince JPG placeholder kapanır.
- VOTEX 0.4.87 Windows NSIS setup üretildi.

---

## 0.4.86 — 15 Eylül 2026

### Legacy JSON görüntüleme onarımı

- Bozuk Saha görünümü yaması kaldırıldı; `legacyDikOverlay.js` tekrar parse edilir.
- **Birleşik 3D / Saha planı / Sadece objeler** gerçek katman ayrımı yapar (her şeyi gizlemez).
- Tomografi / yüzey altı / jeotermal / derinlik haritası tespit seçiminde kapanmaz.
- Saha görünümü HTML satırı düzeltildi; panel `applyFocusSafeStepVisibility` importu eklendi.
- Kontür↔sinyal karışım opaklığı okunur hale getirildi; uzak invert proxy zorla bağlanmaz.
- VOTEX 0.4.86 Windows NSIS setup üretildi.

---

## 0.4.85 — 14 Eylül 2026

### Sol menü seçiminde boş 3D ekran düzeltmesi

- Sol menüden obje seçildiğinde seçilen objenin alt gövde/container parçaları artık gizlenmez.
- Basit/Saha görünüm profilleri seçili objenin gövdesini, etiketi ve yardımcı parçalarını kapatamaz.
- Seçili objenin kimliği ebeveyn grupta bulunduğunda da doğru şekilde çözülür.
- İlgili seçim regresyonları doğrulandı.

---

## 0.4.84 — 14 Eylül 2026

### Etiket görünürlüğü ve adım numaralandırma yönü

- 3D etiket seçeneği açıkça **Göster · rozet**, **Göster · tam kart** ve **Etiketleri kaldır** olarak ayrıldı.
- Adım numaralandırması için **Soldan sağa** ve **Sağdan sola** seçenekleri eklendi.
- Yön değiştiğinde mevcut JSON yeniden analiz edilerek panel, hücre, adım ve obje eşleştirmesi birlikte güncellenir.
- VOTEX 0.4.84 Windows setup üretildi.

---

### Sol menü adım ve obje seçim düzeltmesi

- Sol menüdeki adım kartları artık ortak seçim ve kamera odaklama akışını doğru çalıştırır.
- Obje kartları, “3D’de göster” ve “Sadece bunu göster” eylemleri ilgili adım filtresini uygular.
- Liste filtrelerinde tıklama hatası giderildi.

---

## 0.4.82 — 14 Eylül 2026

### Ortak adım–obje–kamera seçimi

- Adım, obje kartı, rapor kartı ve 3D tıklaması ortak Legacy seçim/odaklama akışına bağlandı.
- Seçili adım dışında kalan Legacy görsel katmanları ve yardımcı objeler gizlenir.
- Tümü seçimi adım, obje ve kamera seçim durumunu birlikte sıfırlar.

---

## 0.4.81 — 14 Eylül 2026

### Adım filtresi ve temiz 3D kurulum

- Seçili adım görünürlük düzeltmeleriyle birlikte yeni Windows kurulum paketi üretildi.
- Tauri ve birleşik DFT Suite paketleri aynı sürüm metadata’sını kullanır.

---

## 0.4.80 — 14 Eylül 2026

### Adım numarasıyla doğrudan odaklama

- Adım numarası girilip Git seçildiğinde kamera doğrudan ilgili hücreye gider.
- Yalnız seçilen adıma bağlı kare, işaretler ve 3D objeler görünür.
- Tümü seçeneğiyle saha görünümü geri alınabilir.

---

Tüm sürümlerin değişiklik kaydı.

## 0.4.79 — 14 Eylül 2026

### Adım seçimi görünürlüğü

- Adım seçildiğinde yalnız seçilen hücre, tarama işareti ve o hücreye bağlı objeler görünür.
- Tümü seçildiğinde tüm hücreler ve objeler geri gelir.

## 0.4.78 — 14 Eylül 2026

### Saha görünüm modları

- Legacy3DMAG için Birleşik 3D, Saha planı ve Sadece objeler görünümleri eklendi.
- Saha planında adım kareleri ve numaraları korunurken derinlik objeleri gizlenebilir.
- Görünüm değiştiğinde seçili adım ve filtre durumu korunur.

---

## 0.4.77 — 13 Eylül 2026

### Adım–obje koordinat hizalaması

- 6×3 şablonunda hücreler gerçek fiziksel tarama adımlarının merkezlerine bağlandı.
- Obje konumu ile adım etiketi aynı `cx/cy` koordinat sözleşmesini kullanıyor.
- JSON’daki 3 fiziksel geçiş, manuel 18 hücreye global bölünmek yerine her geçiş içinde 6 hücreye ayrılıyor.
- Tespit seçimi ve 3D hücre görünürlüğü hizalı hale getirildi.
- VOTEX 0.4.77 Windows setup üretildi.

---

### Kare tabanlı tarama şablonu

- `6×3` girişi artık 6 satır × 3 sütun olarak gerçek kare hücre şablonuna dönüştürülür.
- 3D sahnede her ölçüm adımı kare hücre, numara ve gidiş/dönüş yönüyle gösterilir.
- Kare şablonu ile cihazın fiziksel tarama yolu birbirinden ayrılır; adım seçimi hücre bazında çalışır.
- 38 test dosyası ve 373 JavaScript testi doğrulandı.
- VOTEX 0.4.76 Windows setup üretildi.

---

### Adım bazlı obje görünümü

- Taramadaki adım kartına tıklanınca yalnız o adımda çıkan 3D objeler, sinyal katmanları ve bağlantı kılavuzları gösterilir.
- **Tümü** düğmesiyle tüm objeler yeniden görünür.
- Başlangıçta tüm objeler görünür; seçili adım durumu panel, 3D ve tespit eşlemesinde ortak kullanılır.
- VOTEX 0.4.75 Windows setup üretildi.

---

## 0.4.74 — 13 Eylül 2026

### Cihaz–yüzey sınırı 50 cm

- Legacy JSON Parametrelerinde cihaz–yüzey sınırı sabit **0,50 m (50 cm)** yapıldı.
- Cihaz–yüzey alanı kullanıcı tarafından değiştirilemez; hedef derinlik bipolar çarpan ve dipol karışımıyla ayarlanır.
- Derinlik kalibrasyon önerileri sabit 0,50 m değerini korur.
- VOTEX 0.4.74 Windows setup üretildi.

---

## 0.4.73 — 13 Eylül 2026

### Fiziksel gidiş-dönüş tarama sırası

- Adım numaraları artık koordinata göre yeniden sıralanmaz; JSON/cihazın gerçek kaynak sırası korunur.
- Soldan tutulan cihazın gidiş-dönüş hareketi ve hatlar arasındaki bir adım kayması panel, 3D ve raporda aynı görünür.
- Rust analiz hattı ile JavaScript normalizasyon hattı aynı fiziksel sıra sözleşmesini kullanır.
- 6'lı gidiş-dönüş ve kaydırılmış hatlar için regresyon testleri eklendi.
- VOTEX 0.4.73 Windows setup üretildi.

---

## 0.4.72 — 13 Eylül 2026

### Görsel adım sıralaması ve yeni Windows setup

- Legacy3DMAG adımları artık sol-alt noktadan başlayıp satır içinde soldan sağa, satır bitince üst satıra geçecek şekilde numaralandırılır.
- Serpantin/ters numaralandırma kaldırıldı; panel, 3D cetvel, rapor ve tespit eşleştirmesi aynı görsel sıra sözleşmesini kullanır.
- VOTEX 0.4.72 Windows setup üretildi.

---

### JSON 3D geometri ayrımı ve kurulum paketi

- Normalize edilmiş JSON sonuçları tekrar işlendiğinde tarama adımları tersine dönmez.
- 3D görsel kaynakları ölçülmüş kontur, tahmini şekil ve yalnız manyetik sinyal olarak ayrıştırılır.
- Obje etiketlerinde geometri kaynağı açıkça gösterilir.
- VOTEX 0.4.71 Windows NSIS setup üretildi.

---

### Kalibrasyon · Saha özeti · Karşılaştır · Tutarlılık · Multi-invert · Rehber

- **Kalibrasyon defteri**: Parametre çekmecesinde saha etiketi + derinlik çarpanlarını kaydet / yükle / sil.
- **Saha özeti**: Yazdırılabilir HTML (PDF) — seçili bulgu, lejant, Parametre; CSV/GeoJSON yanına.
- **Karşılaştır** kaydırıcısı: kontür ↔ sinyal karışımı; Invert açıksa ortada proxy vurgusu.
- **Çoklu çekim tutarlılık**: aynı saha adına göre arşiv Δz rozeti (tutarlı / orta / dağınık).
- **Invert proxy** tüm metallere (en fazla 5 örtüşmeyen blob).
- **İlk 5 dk rehberi**: dik çekim kutusunda kapatılabilir kontrol listesi.
- VOTEX 0.4.70 Windows NSIS setup üretildi.

---

## 0.4.69 — 13 Eylül 2026

### Matris uyarı · Invert seçim · Tomografi peaking · Export

- Tarama matrisi etiketi vs analiz adım sayısı uyumsuzsa kırmızı uyarı.
- Invert proxy seçili tespitte görünür; z belirsizlik bandı (misfit) eklendi.
- Tomografi peaking sıkılaştırıldı; odak tespitte dilimler yeniden boyanır.
- Tespitler **CSV** / **GeoJSON** dışa aktarım (plan metre + Parametre özeti).
- VOTEX 0.4.69 Windows NSIS setup üretildi.

---

## 0.4.68 — 12 Eylül 2026

### Tarama matrisi giriş kutuları

- Satır × sütun kutuları genişletildi; rakam rahat girilir.
- VOTEX 0.4.68 Windows NSIS setup üretildi.

---

## 0.4.67 — 12 Eylül 2026

### 3D tıklama düzeltmesi + AI → Parametre

- Yüzey tıklaması y=0 düzlemine sabitlendi; duvar/taban hit’ine aldanmadan en yakın bulguya kamera odaklanır.
- **AI öner** sonucu Parametre alanlarına otomatik yazılır (kaydetmek için Uygula).
- VOTEX 0.4.67 Windows NSIS setup üretildi.

---

## 0.4.66 — 12 Eylül 2026

### 3D yüzey tıklama → kamera odak

- Manyetik harita / yüzeydeki bulguya tıklanınca en yakın Legacy tespit seçilir ve kamera oraya uçar.
- Liste kartı kaydırılır; saha özeti / seçim senkronu korunur.
- VOTEX 0.4.66 Windows NSIS setup üretildi.

---

## 0.4.65 — 12 Eylül 2026

### Invert proxy + dürüst şekil dili + AI kalibrasyon

- Kompakt manyetik **Invert proxy** (dipol uydurma ayak izi): ölçülen kontürü değiştirmez; CAD / gerçek şekil iddiası yok.
- 3D çizim etiketleri: **Anomali kontürü** / aday dil; “Net şekil / Tünel / Oda” yanıltıcı etiketleri kaldırıldı.
- Parametre çekmecesinde **saha etiketi + AI öner / Öneriyi yaz** (AI yoksa yerel öneri).
- VOTEX 0.4.65 Windows NSIS setup üretildi.

---

## 0.4.64 — 12 Eylül 2026

### Parametre çekmecesi (derinlik çarpanları)

- Legacy JSON panelinde **Parametre** katlanır ayar: cihaz–yüzey (m), bipolar çarpan, dipol karışım (%).
- Değerler `%APPDATA%\Votex\settings.json` içinde kalıcı; Uygula kaydeder ve yüklü JSON’u yeniden analiz eder.
- Varsayılanlar: 0,40 m / 1,85 / %30 dipol (önceki sabitlerle aynı).
- VOTEX 0.4.64 Windows NSIS setup üretildi.

---

## 0.4.63 — 12 Eylül 2026

### Ters adım numarası + cihaz–yüzey 40 cm

- Adım indeksleri serpantin yolun **tersinden** yazılır (eski son konum = Adım 1).
- Derinlik tahminlerine cihaz–yüzey boşluğu **+0,40 m** eklenir (metal + heuristic).
- VOTEX 0.4.63 Windows NSIS setup üretildi.

---

## 0.4.62 — 12 Eylül 2026

### Serpantin adım dizilişi + derinlik yumuşatma

- Matris numaralandırma artık **serpantin**: çift sütun Y↑, tek sütun Y↓ (cihaz yürüyüşü).
- 3D adım yolu sütun içi bağlanır; sütunlar arası uzun atlama çizgisi kesilir.
- Bipolar derinlik: `z ≈ 1.85·Δ`, dipolle %30/%70 karışım (~2,5 m; önceki ~3,1 m abartısı azaltıldı).
- VOTEX 0.4.62 Windows NSIS setup üretildi.

---

## 0.4.61 — 12 Eylül 2026

### 3D adım etiketleri daha ince/küçük

- “Adım N” yazıları ince (400) ve daha küçük punto; sahne kalabalığı azaldı.
- VOTEX 0.4.61 Windows NSIS setup üretildi.

---

## 0.4.60 — 11 Eylül 2026

### Bipolar metal derinliği (tepe–çukur)

- Yalnızca pozitif lobdaki dipol fit ~1,5 m’ye sığ kalabiliyordu; net negatif çukur varken **bipolar proxy** (z ≈ 2·Δ) kullanılır.
- Bakır tava örneği: merkez ~3,1 m, örtü ~2,2–3,9 m (saha etiketi 3,3–3,5 m bandı).
- Matris girişi derinliği hâlâ değiştirmez (0.4.59 davranışı korunur).
- VOTEX 0.4.60 Windows NSIS setup üretildi.

---

## 0.4.59 — 11 Eylül 2026

### Matris girişi derinliği bozmaz

- JSON’da fiziksel `segment_ranges` varken **satır×sütun matrisi yalnızca adım etiketleri** üretir; median leveling geçişleri ezilmez.
- Böylece (ör. bakır tava 6×3) matris girince derinlik ~1,5 m’ye çökmez; JSON geçişleriyle aynı proxy derinlik kalır.
- Segmenti olmayan dosyalarda eski davranış korunur (adım sayısı leveling’i de bölebilir).
- VOTEX 0.4.59 Windows NSIS setup üretildi.

---

## 0.4.58 — 11 Eylül 2026

### Tarama matrisi girişi (satır × sütun)

- “Adım sayısı” yerine **Satır × Sütun** girilir (ör. 6×3 = 18 adım).
- Toplam adım = satır×sütun; numaralandırma matris sırasıyla (sol→sağ sütun, alttan üste).
- İkisi 0 ise otomatik (JSON segment / adım ölçüsü) devam eder.
- VOTEX 0.4.58 Windows NSIS setup üretildi.

---

## 0.4.57 — 11 Eylül 2026

### Tarama adımları matris sırası

- Cihaz ızgarası (ör. **6×3 = 18 adım**) matris gibi numaralanır: sol sütundan sağa, her sütunda alttan üste.
- X/Y kümeleri otomatik bulunur; net ızgara yoksa önceki kararlı yedek sıra kullanılır.
- Panel, 3D cetvel ve tespit–adım eşlemesi aynı matris numarasını paylaşır.
- VOTEX 0.4.57 Windows NSIS setup üretildi.

---

## 0.4.56 — 11 Eylül 2026

### Panel adımı = 3D adım (serpentine düzeltmesi)

- `orderScanStepsLeftFirst` ekseni artık X/Y **açıklığına** göre seçer (ardışık dx/dy değil) → idempotent.
- `legacyStepsOf` ikinci kez sıralamazdı; panel “Adım 19” / 3D “Adım 13–14” kayması giderildi.
- En yakın adım: segment mesafesi (uzun geçişlerde doğru hat).
- Adım etiketleri halkanın üstünde (yan offset yok).
- VOTEX 0.4.56 Windows NSIS setup üretildi.

---

## 0.4.55 — 11 Eylül 2026

### 3D obje–adım hizası

- Ölçüm poligonu artık tespit tepesine (`cx/cy`) ankrajlanır; adım eşlemesi ile aynı nokta.
- Ölçülmüş kontura `orientationDeg` tekrar uygulanmaz (çift döndürme kaymasını giderir).
- Adım merkezi ile tepe arasında yüzey bağlantı çizgisi (uzaksa).
- Adım etiketleri işaretçiye daha yakın.
- VOTEX 0.4.55 Windows NSIS setup üretildi.

---

## 0.4.54 — 11 Eylül 2026

### 3D adımlar + etiket / menü okunabilirliği

- 3D çizimde tarama adımları (yol, halka, “Adım N”) tespit seçiliyken de görünür kalır.
- Nesne etiketlerinde kenar boşluğu sıkılaştırıldı; yazı punto aynı.
- Sol menü Legacy yazı boyutları eşitlendi (küçük punto override’ları kaldırıldı).
- VOTEX 0.4.54 Windows NSIS setup üretildi.

---

## 0.4.53 — 11 Eylül 2026

### Tarama Adımları Soldan

- `scan_steps` leveling sonrası **küçük X → büyük X** sıralanır; Adım 1 solda.
- Leveling segment sırası (manyetik referans) değişmez; blob/metal konumu aynı.
- Eski arşiv RTL sonuçları JS normalize ile de sol-önce yeniden numaralanır.
- VOTEX 0.4.53 Windows NSIS setup üretildi.

---

## 0.4.52 — 11 Eylül 2026

### Bilimsel etiket düzeltmesi

- Manyetik tepki: “Ferromanyetik” iddiası kaldırıldı → **güçlü pozitif (metal-benzeri)** / **negatif (boşluk-benzeri)**.
- Lejant ölçeği: ham residual vs `magSigma` ile gerçek σ ayrımı; kalibre nT yok.
- VOTEX 0.4.52 Windows NSIS setup üretildi.

---

## 0.4.51 — 11 Eylül 2026

### Lejant · Sayısal Güven · Manyetik Tepki

- Ana ekran lejantı: tür renkleri + **+σ / −σ** kutup satırı; not: `residual σ · kalibre nT değil`; grid max |residual| ölçeği.
- 3D kart / saha özeti: `güven orta (%72) · 3.4σ` (peakSigma = SNR proxy).
- Manyetik tepki yorumu (metal-benzeri / boşluk-benzeri) + **χ ölçülmedi · malzeme kimliği değil**.
- Analiz / Rust sözleşmesi değişmez.
- VOTEX 0.4.51 Windows NSIS setup üretildi.

---

## 0.4.50 — 11 Eylül 2026

### Kesit ↔ Obje Senkronu · Saha Özeti · Güven Kabuğu

- **Tomografi dilimi** açıkken dilim bandındaki objeler parlak, dışı soluk (X-Ray’de opaklık `_origMat` üzerinden; ortak shader sızdırmaz); seçili bulgu okunur kalır.
- Tespit seçince **SAHA ÖZETİ** kartı: derinlik, konum, boyut, güven + metni kopyala.
- Tahmini gövdede düşük güven → daha geniş **belirsizlik kabuğu** (yalnız görsel).
- Analiz / tespit sonucu değişmez.
- VOTEX 0.4.50 Windows NSIS setup üretildi.

---

## 0.4.49 — 11 Eylül 2026

### Tahmini Gövde (Her Bulgu)

- Her tespitte okunabilir **tahmini gövde**: ölçüm poligonu ≥3 ise o kontür; değilse `shapeType` şablonu (daire/elips/dikdörtgen/kapsül).
- Yüzeyde ayak izi halkası; düşük güven → daha şeffaf / kesikli kenar.
- **Net şekil** bakışında görünür; analiz sonucu değişmez.
- VOTEX 0.4.49 Windows NSIS setup üretildi.

---

## 0.4.48 — 10 Eylül 2026

### Saha Kullanıcısı 3D Çizimleri

- Varsayılan **Net şekil** bakışı: sinyal bulutu kapalı; dolu çekirdek / oda / tünel okunur.
- Panelde **3D çizim**: Net şekil / Sinyal bulutu / İkisi birlikte.
- Tür renkleri (Metal / Anomali / Tünel / Oda) + efsane.
- İlk bulgularda **1 m ölçek çubuğu** ve sade derinlik oku.
- Etiket metni sade dil: “Ne kadar derin / Haritada nerede / Ne kadar net” (RMS/σ yok).
- Seçili bulgu parlak, diğerleri soluk — hesap sonucu değişmez.
- VOTEX 0.4.48 Windows NSIS setup üretildi.

---

## 0.4.47 — 10 Eylül 2026

### Çift 3D Etiket Düzeltmesi

- Metal seçiminde `shape.label` + rank kartı çakışması kaldırıldı; tek kanonik detay kartı.
- Yedek `makeDetailSprite` / çift rozet artık açılmaz.
- VOTEX 0.4.47 Windows NSIS setup üretildi.

---

## 0.4.46 — 10 Eylül 2026

### 3D Etiket Çorbası Düzeltmesi

- Varsayılan **Rozet** modu: küçük `#N` pin’ler; tam kart yalnız seçili tespitte.
- Panelde **3D etiket** seçici: Rozet / Tam kart / Kapalı.
- Adım ve tespit filtresi etiketlere de uygulanır; obje geometrisi kapanmaz.
- Metal seçiminde çift kart (`shape.label` + rank) kaldırıldı; tek kanonik detay kartı.
- VOTEX 0.4.46 Windows NSIS setup üretildi.

---

## 0.4.45 — 10 Eylül 2026

### Tahmini Derinlik Haritası

- LEGACY3DMAG panelinde bağımsız **▤ Derinlik** aç/kapa düğmesi.
- Residual `|σ|` → derinlik proxy planı (güçlü=sığ, zayıf=derin); sığ→derin renk efsanesi.
- Invert / tespit / pick etkilenmez; manyetik grid üstünde bakış katmanı.
- VOTEX 0.4.45 Windows NSIS setup üretildi.

---

## 0.4.44 — 10 Eylül 2026

### Jeotermal AI Yorumu

- Jeotermal açıkken **🤖 AI yorumla** düğmesi: `|σ|` proxy özeti + sıcak odaklar + tespit bağlamı.
- Yerel AI sunucusu (`aiClient` / Ollama) varsa Türkçe yorum; yoksa deterministik yerel özet.
- 3D harita ve tespit mesh’leri değişmez; sonuç panelde metin olarak gösterilir.
- °C olmadığı her yanıtta hatırlatılır.
- VOTEX 0.4.44 Windows NSIS setup üretildi.

---

## 0.4.43 — 10 Eylül 2026

### Jeotermal 3D Proxy Haritası

- LEGACY3DMAG panelinde bağımsız **♨ Jeotermal** aç/kapa düğmesi.
- Residual `|σ|` tabanlı ısı anomalisi skoru + Termal LUT (gerçek °C değil; proxy).
- Çok dilimli yarı saydam hacim; tespit peaking / odak yok; pick tespitlere geçer.
- Tomografi ve yüzey altı haritasından ayrı katman.
- VOTEX 0.4.43 Windows NSIS setup üretildi.

---

## 0.4.42 — 10 Eylül 2026

### Yüzey Altı 3D Renk Haritası

- LEGACY3DMAG panelinde bağımsız **▣ Yüzey altı** aç/kapa düğmesi.
- Residual grid’den çok dilimli yarı saydam renk hacmi; tespit peaking / odak yok.
- Adım veya tespit seçimi haritayı gizlemez; pick ışını tespit mesh’lerine geçer.
- Tomografi inceleme aracı ayrı kalır (slider / play / tespit odağı).
- VOTEX 0.4.42 Windows NSIS setup üretildi.

---

## 0.4.41 — 10 Eylül 2026

### Tomografi İnceleme Aracı

- Tek dilim modu: derinlik slider + metre etiketi, Play/Durdur, opaklık kontrolü.
- Tespit tıklanınca tomografi o hedefin derinlik aralığına odaklanır.
- Renk efsanesi (−σ / 0 / +σ / ölçülmedi), |σ| eşik slider, NormalBlending ile okunabilir katman.
- Dilim başına derinlik peaking: tespit merkezlerinde Gaussian tepe, yüzey residual kopyası değil.
- VOTEX 0.4.41 Windows NSIS setup üretildi.

---

## 0.4.40 — 10 Eylül 2026

### JSON Hattı Sözleşmesi ve Parser Sertleştirme

- Tek JS DTO adaptörü (`normalizeLegacyResult`): eski arşiv `snake_case` yalnız burada çözülür; overlay, tomografi, 3D motor ve panel camelCase okur.
- Şekil birleştirme (`cx:cy` + metal önceliği) tek fonksiyonda toplandı.
- JSON UI `legacyDikPanel.js` modülüne taşındı; arşiv açılışı dosya seçimiyle aynı sol liste / özet / tomografi yolunu kullanır.
- Zero-order median leveling panele bağlandı (Leveling → yeniden analiz).
- Parser imzası substring yerine gerçek parse denemesine bağlandı; analiz komutu geçersiz JSON’u reddeder.
- Belirsiz manyetik/konum kolon çakışmasında açıklayıcı hata.
- Desteklenen biçim matrisi: pandas-split string `scan` · kök `columns`+sayısal `data` · records (`bx`/`pos_x`).
- Altın fixture’lar: `examples/legacy_dik_sample.json`, `legacy_dik_records_fixture.json`, `legacy_dik_root_split_fixture.json`.
- Rust `legacy_mag_json` parse / level / analyze modüllerine bölündü; public API aynı kaldı.
- VOTEX 0.4.40 Windows NSIS setup üretildi.

---

## 0.4.39 — 9 Eylül 2026

### Legacy Obje Etiketlerinde Net Metre Bilgisi

- 3D obje etiketlerinde derinlik aralığı ve merkez derinliği açıkça `m` birimiyle gösterilir.
- Obje plan konumu X/Y değerleri metre olarak etiketlenir.
- Obje genişlik × uzunluk × yükseklik ölçüsü doğrudan etiket üzerinde metre birimiyle gösterilir.
- Etiketler Basit görünümde ve adım filtresi uygulanırken korunur.
- VOTEX 0.4.39 Windows setup üretildi.

---

## 0.4.38 — 9 Eylül 2026

### Legacy Etiket ve Tomografi Görünürlük Düzeltmesi

- Legacy3DMAG obje etiketleri artık adım filtresi ve Basit görünüm profili nedeniyle kaybolmuyor.
- Tomografi dilimleri adım/tespit görünürlük filtresinden bağımsız korunuyor.
- Eski arşivlerde yalnızca `residual_preview` bulunan sonuçlardan da tomografi katmanı üretilebiliyor.
- JSON arşivi açıldığında Tomografi butonu kullanılabilirlik durumunu doğru yansıtıyor.
- Tomografi katmanı daha okunabilir olacak şekilde opaklık ve çizim harmanlama ayarları iyileştirildi.
- Legacy etiket ve tomografi regresyon testleri eklendi/güncellendi.
- VOTEX 0.4.38 Windows NSIS setup üretildi.

---

## 0.4.37 — 9 Eylül 2026

### İsteğe Bağlı Legacy3DMAG Yeraltı Tomografi Katmanı

- JSON `gridValues/gridCoverage` verisinden türetilen çoklu derinlik dilimleri eklendi.
- LEGACY3DMAG paneline tek butonla açılıp kapatılabilen `▦ Tomografi` kontrolü eklendi.
- Tomografi katmanı ana yapı geometrilerinden ayrı tutulur; oda, tünel, şaft, metal, seçim, X-Ray ve kesit akışlarını bozmaz.
- Ölçülmemiş grid hücreleri şeffaf bırakılır; pozitif/negatif manyetik değerler farklı renklerle gösterilir.
- Tomografi materyalleri ve texture'ları kapatılırken dispose edilerek tekrar açma/kapama sızıntısı önlendi.
- Basit görünüm profilinde tomografi katmanı teknik grid gibi yanlışlıkla gizlenmez.
- Tomografi katmanı için 3 yeni test eklendi.
- VOTEX 0.4.37 Windows NSIS setup metadata'sı güncellendi.

---

## 0.4.36 — 9 Eylül 2026

### Prosedürel 3D Çizim Motoru İlk Sürümü

- Legacy3DMAG JSON verisi için ortak normalize edilmiş renderer modeli eklendi.
- Oda, kemerli tünel ve şaft geometrileri nesne türüne göre prosedürel olarak üretilir.
- Ölçüm konturları oda hacmine dönüştürülür; iç hacim, taban ve kenar detayları eklenir.
- Metal sonuçları polarity, güç ve confidence değerlerine göre çekirdek, sinyal kabuğu ve deterministik plume noktalarıyla gösterilir.
- Yeni gerçekçi katman mevcut Legacy3DMAG çizimlerinin üzerine bağlanarak eski seçim, adım filtresi, X-Ray ve derinlik cetveli akışları korunur.
- Renderer normalizasyonu ve tür bazlı geometri için 4 yeni test eklendi; ilgili toplam doğrulama 19 teste ulaştı.
- VOTEX 0.4.36 Windows NSIS setup metadata'sı güncellendi.

---

## 0.4.35 — 9 Eylül 2026

### 2D–3D Kontur Hizalama Düzeltmesi

- Normalize ölçüm konturları 3D gövdeye aynı global plan dönüşümüyle aktarılır.
- Ölçülmüş poligon gövdesi lokal merkez etrafında üretilir; merkez ikinci kez uygulanmaz.
- 2D kontur, 3D gövde, yüzey izdüşümü ve derinlik kılavuzu aynı fiziksel ayak izini kullanır.
- 2D/3D koordinat hizalama regresyon testleri eklendi.
- VOTEX 0.4.35 Windows NSIS setup üretildi.

---

## 0.4.34 — 9 Eylül 2026

### JSON 3D Akış Hata Düzeltmesi

- JSON seçimi sonrası 3D üretimini durduran tanımsız koordinat değişkeni giderildi.
- Metal tespit etiketindeki tanımsız derinlik değişkeni düzeltildi; analiz sonucu ve 3D sahne aynı akışta tamamlanır.
- JSON analizinden sonra boş ekran yerine sonuçların görünmesi sağlandı.
- VOTEX 0.4.34 Windows NSIS setup üretildi.

---

## 0.4.33 — 9 Eylül 2026

### JSON Analiz Uyumluluk Düzeltmesi

- JSON analizinde `scan` içindeki pandas biçiminin yanında kök `columns/data`, `rows` ve `records` biçimleri desteklendi.
- `x/y/z`, `Bx/By/Bz`, `magnetic_*` ve `pos_*` konum/manyetik sütun adları tanınır hale getirildi.
- Metadata alanlarında camelCase ve alternatif metre alanları desteklendi.
- JSON veri okunamadığında boş sonuç yerine açıklayıcı hata döndürülmesi sağlandı.
- JSON parser için iki regresyon testi eklendi.
- VOTEX 0.4.33 Windows NSIS setup üretildi.

---

## 0.4.32 — 9 Eylül 2026

### Tespit Ölçüsü ve Hacim Tutarlılığı

- Tespitlerin genişlik, uzunluk ve yükseklik ölçülerinden hacim `m³` olarak hesaplanır.
- 3D tespit gövdeleri rapordaki fiziksel ölçülerle aynı ölçekte çizilir.
- Tespit kartları ve 3D bilgi pencerelerinde ölçü ve hacim gösterilir.
- Hacim hesaplama yardımcıları ve regresyon testleri eklendi.
- VOTEX 0.4.32 Windows NSIS setup üretildi.

---

## 0.4.31 — 9 Eylül 2026

### 3D Koordinat Sözleşmesi ve Kenar/Köşe Konumlandırma Düzeltmesi

- Normalize görüntü koordinatları ile metre tabanlı CSV/terrain koordinatları ortak dönüşüm yardımcılarında ayrıştırıldı.
- Oda, şaft, metal, su, tünel ve metal alarm katmanları aynı koordinat sözleşmesini kullanıyor.
- Metre cinsinden tünel uçlarının ve tespit merkezlerinin `0–1` aralığına kıskaçlanıp köşeye kayması engellendi.
- CSV yapı sonuçlarında koordinat birimi açıkça `meters` olarak işaretlendi.
- Kenar/köşe konumlandırması için regresyon testleri eklendi.
- VOTEX 0.4.31 Windows NSIS setup üretildi.

---

## 0.4.30 — 9 Eylül 2026

### Tespit Paneli Görünürlük ve Genişlik Düzeltmesi

- `modelById` kapsam hatası giderildi; analiz sonrası tespit kartlarının yeniden görünmesi sağlandı.
- Sol paneldeki tespit/adım listesi dar kutu yerine daha geniş ve kaydırılabilir alana taşındı.
- Tespit filtreleri ve adım kartları korunarak okunabilirlik iyileştirildi.
- VOTEX 0.4.30 Windows NSIS setup üretildi.

---

## 0.4.29 — 9 Eylül 2026

### Sol Panel Tespit Filtreleri ve Okunabilirlik

- LEGACY3DMAG sol panelindeki tarama adımları; adım numarası, hat metresi, adım aralığı, tespit sayısı ve açıklık bilgileriyle düzenli kartlara ayrıldı.
- Tespit kartları ayrı başlık altında gösterilir; hat metresi, adım aralığı, derinlik, güven, offset ve boyut bilgileri birlikte okunabilir.
- Tümü, Sadece tespitler, Güçlü, Dikkat ve Normal filtreleri eklendi.
- Filtreler adım kartlarını ve tespit kartlarını aynı saha modeli üzerinden birlikte süzer.
- Dar ekranlarda kart metrikleri tek sütuna düşürülerek taşma azaltıldı.
- VOTEX 0.4.29 Windows NSIS setup üretildi.

---

## 0.4.28 — 8 Eylül 2026

### 3D Kullanıcı Görünümü ve İnceleme Araçları

- Tespit odaklı kamera, seçili tespit kılavuzları ve üstten/önden/yandan/perspektif hazır kamera görünümleri eklendi.
- Basit, Teknik ve Saha görünüm profilleriyle teknik katmanlar ve saha işaretleri hızlıca sadeleştirilebilir.
- Terrain LOD, derinlik dilimi animasyonu, kesit düzlemi ve manuel manyetik renk ölçeği kontrolleri kullanıcı akışına bağlandı.
- 3D ölçüm, seçili tespit ile 2D harita vurgusu ve rapor akışı birbirine bağlandı.
- VOTEX 0.4.28 Windows NSIS setup üretildi.

---

## 0.4.27 — 8 Eylül 2026

### LEGACY3DMAG Şekil Konumlandırma Düzeltmesi

- Ölçüm konturları artık gerçek tespit merkezine alan ağırlıklı merkez ile ankrajlanır; şekillerin harita köşesine kayması engellenir.
- Normalize `0–1` konturlar ile eski metre tabanlı konturlar ayrıştırılarak doğru dünya koordinatına çevrilir.
- Ölçülmüş geometri, merkez koordinatının ikinci kez uygulanmasını önlemek için lokal koordinat sisteminde oluşturulur.
- Metal gövdesi, çekirdeği, yüzey izdüşümü ve derinlik kılavuzu aynı hedef merkezini kullanır.
- Polygon dönüşümü için regresyon testleri eklendi.
- VOTEX 0.4.27 Windows NSIS setup üretildi.

---

## 0.4.26 — 8 Eylül 2026

### Saha Sonucu ve Adım–Tespit Birleşimi

- LEGACY3DMAG için ortak adım–tespit saha modeli eklendi; hat metresi, adım içi offset ve derinlik aralığı birbirinden ayrıştırıldı.
- Her tespit bağlı olduğu tarama adımı, güven seviyesi, güç değeri, geometri kaynağı ve saha doğrulama önerisiyle gösterilir.
- Sol panelde adımlar tespit sayısı ve NORMAL/DİKKAT/GÜÇLÜ durumuyla listelenir; adım seçimi kamerayı ilgili hatta taşır.
- Tespitler bağımsız kartlar olarak "3D’de göster" ve "Sadece bunu göster" eylemleriyle ayrıştırılır.
- Sağ Analiz Raporu, LEGACY3DMAG verisinde Saha Sonucu özetine ve ayrı tespit kartlarına dönüşür.
- 3D, sol panel ve sağ rapor seçimleri aynı tespit/step state’ini kullanır.
- Ortak saha modeli için 3 yeni regresyon testi eklendi.
- VOTEX 0.4.26 Windows NSIS setup üretildi.

## 0.4.25 — 8 Eylül 2026

### Terrain LOD ve Derinlik Dilimi Görünümü

- Kamera mesafesine göre terrain geometrisi yakın/orta/uzak LOD seviyeleri arasında otomatik değiştirilir.
- Uzak görünümde daha hafif geometri kullanılarak büyük haritalarda GPU ve bellek maliyeti azaltılır.
- CSV derinlik dilimi görünümü seçili Y bandını 3D hacimde yarı saydam plaka ve kenar çizgileriyle gösterir.
- Derinlik slider'ı seçilen dilimin noktalarını, 2D heatmap'i, 3D overlay'i ve yapı raporunu birlikte günceller.
- Seçili dilim bilgisi overlay metadata'sında korunur.
- Yeni LOD regresyon testi eklendi.
- VOTEX 0.4.25 Windows NSIS setup üretildi.

## 0.4.24 — 8 Eylül 2026

### Terrain ve Manyetik Overlay İyileştirmeleri

- Seyrek veri alanları için deterministik multi-octave procedural terrain relief eklendi; veri kabartması korunurken yüzeye düşük genlikli doğal mikro-relief verilir.
- Heightfield türevlerinden tangent-space normal map ile zemin ışıklandırması ve mikro-relief görünümü güçlendirildi.
- Manyetik overlay yoğunluğa göre adaptif 64/128/256 grid kullanır; yüksek yoğunluklu CSV verilerinde ayrıntı korunurken seyrek veride gereksiz maliyet azaltılır.
- Manyetik gradyan modu, yön okları ve iso-nT kontur çizgileri korunarak daha okunabilir hale getirildi.
- Yeni terrain noise ve adaptif grid regresyon testleri eklendi.
- VOTEX 0.4.24 Windows NSIS setup üretildi.

## 0.4.23 — 8 Eylül 2026

### Seçili Tarama Adımı Görünümü

- LEGACY3DMAG panelinde tarama adımları artık ayrı ve tıklanabilir kartlar olarak gösterilir.
- Seçilen adımın işareti, etiketi ve ilgili anomalileri 3D ekranda görünür; diğer adımlar gizlenir.
- Seçim değiştiğinde 3D görünüm anında güncellenir.
- VOTEX 0.4.23 Windows NSIS setup üretildi.

## 0.4.22 — 8 Eylül 2026

### 3D Tarama Adımları ve Okunabilirlik

- Tüm tarama adımları 3D ekranda aynı anda, birbirinden bağımsız işaret ve etiketlerle gösterilir.
- Adım etiketleri yolun iki tarafına dağıtılarak üst üste binme azaltılır.
- Analiz raporu penceresi genişletildi ve uzun sonuç metinleri için satır taşması düzeltildi.

### Geçişler Arası Interpolasyon (IDW) — Kontür Doğruluğu

- Yeni `interpolate_pass_gaps`: fiziksel hücre boyu eksenler arasında ≥1,6× farklıysa (geçiş aralığı ≫ adım aralığı), zayıf eksen ızgarası k=2..6 kat yoğunlaştırılır (braket ölçüm satırları arasında lineer enterpolasyon) ve kalan iç boşluklar IDW (p=2) ile doldurulur.
- **Konum eşlemesi korunur:** yeni boyut n2 = k·(n−1)+1, orijinal satır i → i·k; metre koordinatları kaymaz. Median/σ istatistikleri yalnızca ölçülen hücrelerden hesaplandığı için enterpolasyon σ'yı şişirmez; IDW kaynağı da yalnızca ölçülen hücrelerdir.
- Yoğunlaştırılmış ızgara yalnızca analiz boru hattında (blob → MS kontür → şablon eşleştirme) kullanılır; UI'a giden `gridValues`/`gridCoverage` ölçülen çözünürlükte kalır (payload şişmez).
- Tetiklendiğinde sonuç mesajına "IDW ×k" eklenir; simetrik ızgaralarda no-op.
- 2 yeni birim testi: zayıf eksen yoğunlaştırma + konum korunumu (lineer alanda tam değer), iç boşluk IDW dolumu. Toplam 201 Rust + 264 JS testi yeşil.

## 0.4.20 — 7 Eylül 2026

### Şablon Eşleştirme Katmanı: Oda / Tünel / Şaft / Metal

- Yeni `shape_templates` modülü: anomali kontürleri dört şablon maskesiyle (oda = dolu dikdörtgen, tünel = kapsül/stadyum, şaft = iç teğet elips, metal = kompakt daire) 24×24 bbox-normalize ızgarada korelasyonla eşleştirilir. Geometri ağırlığı 0.62 (Dice katsayısı), fiziksel öncüller 0.38 (uzama, kompaktlık, kutup, güç, ölçü).
- En iyi skoru 0.40'ın altında olan şekiller "Belirsiz" olarak raporlanır — zorlama sınıf yok.
- `LegacyShape`'e `templateKind` / `templateScore` / `templateScores` alanları eklendi (eski arşivlerle uyumlu default'larla).
- 3D detay kartlarında ve doğrulama sayfasında "Şablon: Tünel %78" biçiminde gösterilir.
- Doğrulama: izole yuvarlak güçlü tepe → Metal %89, tek hücre genişliği hat → Tünel %86, yatay sırt → Tünel %83.
- 5 yeni birim testi (uzun/kısa/dikdörtgen/kompakt/dejenere durumları); toplam 199 Rust + 264 JS testi yeşil.

## 0.4.19 — 7 Eylül 2026

### Kontür Görselleştirme: 3D + 2D Harita Doğrulaması

- **3D zemin dolumu:** Anomali kartlarının ölçüm kontürü (marching-squares) artık harita düzleminde yarı saydam dolumla da çiziliyor — dış kontür çizgisi + dolum birlikte, kontür kalitesi saha ekranında doğrudan görülüyor.
- **Metal zemin projeksiyonu:** Metallere özgü genel daire diski kaldırıldı; metalin gerçek ölçüm kontürü (tepe × %70) hem dolum hem kontür çizgisi olarak haritada gösteriliyor. Ölçüm kontürü yoksa daire yaklaşımına düşer.
- **2D doğrulama sayfası:** `cargo test dump_contour_verification_fixture` gerçek boru hattından (residual → blob → MS kontür → sınıflandırma) sentetik düşük çözünürlüklü tarama üretip `dev/contour-verify-standalone.html` dosyasına gömer; ısı haritası + dış/çekirdek kontürler + kartlar (tür, güven, RMS, alan, nokta sayısı) tek ekranda doğrulanır. Doğrulama sonucu: tek hücre genişliği hat 31 noktalı kontür + 3.41 m² gerçek alan (eski: 2-4 nokta, sıfır alan).
- Dikdörtgen dalı MS kontürüne uyarlandı (rectangularity ≥ 0.82, ≤ 16 nokta) — yumuşak köşeli plato kontürleri artık dikdörtgen olarak sınıflanabiliyor; elips rectangularity'si (π/4≈0.785) eşiğin altında güvende.
- Yeni JS testleri (footprintPoints/createFootprintFill) ve Rust fikstür testi ile toplam 194 Rust + 264 JS testi yeşil.

## 0.4.18 — 7 Eylül 2026

### Şekil Motoru v2 — Ölçüme Dayalı Gerçek Şekiller

- **Bikübik ×4 büyütme + marching-squares kontür:** Düşük çözünürlüklü taramalarda (ör. 14 adım × ~3 geçiş) anomali kontürleri artık açı sıralı hücre dizilimi yerine, blob çevresindeki yerel pencerenin Catmull-Rom bikübik ile ×4 büyütülüp tepe eşiğinde (metal için %70, genel için algılama eşiği) marching-squares izo-kontürü çıkarılmasıyla üretiliyor. Tek hücre genişliğindeki anomaliler bile 8+ noktalı, gerçek alanlı, kapalı poligon veriyor — "Düzensiz %4" tabanına düşüş ortadan kalktı.
- **Ağırlıklı moment elipsi:** Blob hücreleri |rezidü| değerleriyle ağırlıklandırılıp 2. moment kovaryansından yönelim + eksen oranı hesaplanıyor; 2–3 hücrelik blob'larda bile kararlı.
- **Gerçek RMS:** Kartlardaki "RMS" artık uydurma bir kalite türevi değil — kontür noktalarının moment elipsine gerçek en-yakın-nokta RMS sapması (ternary arama ile). Circle/ellipse/capsule sınıflarında sezgisel model hatasının yerine ölçülen göreli sapma geçti.
- Kontür dejenere kalırsa (çok nadir) önceki davranış korunuyor: rx/ry tabanlı tahmini sınıflandırma, "hesaplanmış" kaynak etiketi.
- 5 yeni regresyon testi: bikübik doğrusallık, marching-squares kapalı döngü/alan doğruluğu, tek hücre genişliği blob, moment elips eksen oranı, elips RMS sıfır yakınsaması.
- Bakım: `structures` modülündeki 3 önceden var olan test uyarısı temizlendi (tüm hedeflerde 0 uyarı).

## 0.4.17 — 7 Eylül 2026

### 3D Etiket Okunabilirliği ve Tür Bilgisi

- 3D anomali etiketleri artık ne olduğunu gösteriyor: sıra numarası + tür (örn. `#2 · Elips`, `#7 · Metal`) — "Anomali" kelimesi kaldırıldı.
- Etiket punto büyütüldü (başlık 18→25 px, detay 14→17 px; güçlü anomali 28→32 px) ve sprite boyutu %40 artırıldı — saha ekranında okunabilir.
- Güçlü anomali etiketi yalnızca kırmızı-beyaz: kırmızı çerçeve + koyu kırmızı zemin + beyaz yazı.
- Etiketler büyüdüğü için şerit/satır aralığı genişletildi; üst üste binme azaltıldı.

---

## 0.4.16 — 7 Eylül 2026

### LEGACY3DMAG Dejenere Kontür Düzeltmesi (Düzensiz %4 Sorunu)

- Düşük çözünürlüklü JSON taramalarda tek hücre genişliğindeki anomalilerin ölçüm kontürü doğrusallaşıyor (sıfır alan) ve sınıflandırıcı her seferinde "Düzensiz - şekil %4 - RMS 1.00" tabanına düşüyordu.
- `classify_shape` artık dejenere kontürü algılıyor (3'ten az nokta veya alan ≈ 0) ve şekli sığdırılmış rx/ry ölçüsünden sınıflandırıyor: en/boy ≤ 1.25 → tahmini Daire, ≥ 2.2 → tahmini Kapsül, arası → tahmini Elips.
- Dejenere kontürlerde `shape_source` artık `inferred` (arayüzde "hesaplanmış") işaretleniyor; anlamsız RMS 1.00 yerine dürüst güven değerleri (%47–%56 bandı) üretiliyor.
- 3D katman, dejenere durumlarda kırık ölçüm kontürü yerine temiz sığdırılmış elips geometrisi çiziyor.
- Düzeltme: `classify_shape` içinde kullanılmayan `kind` parametresi temizlendi; 0 uyarı kuralı korundu.
- Regresyon testi eklendi: `degenerate_contour_falls_back_to_fitted_shape` (188/188 Rust, 258/258 JS testi geçti).
- Sürüm metadata'sı tüm konumlarda 0.4.16'ya senkronize edildi.

---

## 0.4.15 — 7 Eylül 2026

### 🧭 Modül Üst Sekmeleri ve Saha Katmanı Güçlendirmesi

- Sol menü GÖRÜNTÜ / CSV VERİ / LEGACY3DMAG / ARAÇLAR modülleri ayrı üst sekmelere ayrıldı; aktif olmayan modülün kontrolleri gizleniyor.
- Sekme geçişleri mevcut DOM düğümlerini taşıyarak yapılıyor; tüm kontrol ID'leri ve main.js bağlayıcıları korunuyor.
- Manyetik zemin overlay'i genişletildi: sparse-grid en yakın geçerli hücre dolgusu, gradyan alanı (|∇B|) + yön okları, marching-squares iso-nT kontur segmentleri ve `binToGroundGrid` dışa aktarımı.
- LEGACY3DMAG JSON analizi için backend `analyze_legacy_dik_json` komutu adım sayısı (max 10000) ve adım ölçüsü doğrulamasıyla eklendi.
- Votex-WASM'a `detect_wall_cues` portu eklendi: beyaz duvar ipuçları + yeşil tünel çizgi segmentleri mobil 3D yüzey hattına aktarılıyor.
- Metal builder ve arşiv modülü genişletildi; resim işleyici testleri güncellendi.
- Düzeltme: `legacy_mag_json.rs` içinde footprint metriklerinin taşınan `polygon` değerinden sonraya kalan ödünç alma hataları (E0382) giderildi.
- Düzeltme: `votex-wasm/src/surface.rs` içindeki yinelenen `is_near_white` tanımı çözüldü (RGB varyantı `is_near_white_rgb` olarak adlandırıldı).
- Sürüm metadata'sı package.json, tauri.conf.json, Cargo.toml, Cargo.lock, Inno Setup ve birleşik setup yapılandırmalarında 0.4.15'e senkronize edildi.

---

## 0.4.14 — 7 Eylül 2026

### LEGACY3DMAG Adım Sayısı Öncelik Düzeltmesi

- Kullanıcı açıkça adım sayısı girdiğinde bu değer artık koordinatlardan türetilen sayı tarafından değiştirilmiyor.
- Örneğin `12` adım girildiğinde analiz sonucu ve 3D tarama cetveli tam olarak 12 adım kullanıyor.
- Yatay adım ölçüsü yalnızca adım sayısı boş veya `0` olduğunda otomatik segment hesabında kullanılıyor.
- Adım sayısı ile yatay açıklık alanlarının görevleri arayüzde ayrıştırıldı.
- Bu davranış için backend regresyon testi eklendi.

---

## 0.4.13 — 7 Eylül 2026

### LEGACY3DMAG Kullanıcı Adımı ve Anomali Detayları

- LEGACY3DMAG paneline kullanıcı tarafından girilebilen yatay adım ölçüsü (metre) eklendi.
- Girilen ölçü, JSON koordinatlarından analiz segmentlerini ve adım sayısını üretir; adım sayısı boşsa mevcut JSON segmentleri korunur.
- Her anomali ayrı kartta şekil, kaynak, merkez, derinlik, boyut, şekil güveni, RMS uyum hatası ve en yakın tarama adımıyla gösterilir.
- Anomali kartına tıklanınca ilgili 3D hacme odaklanılır; en güçlü anomali görsel olarak öne çıkarılır.
- `scanStepInputM` alanı eklenerek girilen adım ölçüsü arşiv ve JSON sonuçlarında korunur.
- Eski JSON arşivleri geriye dönük uyumlu kalır.

---

## 0.4.12 — 7 Eylül 2026

### LEGACY3DMAG Tarama Adımı ve Yatay Konumlandırma

- JSON analiz sonucu her tarama adımının gerçek yatay merkezini, başlangıç/bitiş koordinatlarını ve kapladığı açıklığı içerir.
- Ardışık adımlar arasındaki gerçek yatay mesafe ve ortalama adım açıklığı hesaplanır.
- 3D JSON katmanında `Adım 1`, `Adım 2` etiketleri, ölçüm yolu ve adımlar arası `Δ metre` göstergeleri eklenir.
- LEGACY3DMAG panelinde hangi adımın nerede olduğu, yatay merkezleri ve adım açıklıkları Türkçe gösterilir.
- Eski arşivler boş varsayılan step listesiyle geriye dönük uyumlu kalır.

---

## 0.4.11 — 7 Eylül 2026

### LEGACY3DMAG JSON Şekil Tabanlı 3D Görselleştirme

- JSON ölçüm grid'indeki anomaliler daire, elips, kare, dikdörtgen, kapsül, çokgen veya düzensiz şekil olarak sınıflandırılır.
- Ölçülmüş grid konturları, uygun olduğunda tahmini şeklin önüne geçirilerek gerçek ayak iziyle 3D hacme dönüştürülür.
- Şekil yönü, genişlik, uzunluk, yuvarlaklık, şekil RMS uyum hatası ve şekil güveni analiz sonucuna eklenir.
- 3D görünümde yüzey izdüşümü, derinlik kılavuzu ve ölçülmüş/tahmini geometri ayrımı gösterilir.
- Seçim paneli şekil uyumunu derinlik uyumundan ayrı gösterir; eski JSON arşivleri varsayılan alanlarla açılmaya devam eder.

---

## 0.4.10 — 6 Eylül 2026

### 🧭 Sol Menü Veri Sekmeleri

- CSV veri içe aktarma, harita, manyetik overlay, GPS, hizalama ve filtreleme kontrolleri ayrı **CSV VERİ** sekmesine taşındı.
- LEGACY3DMAG JSON tarama, adım sayısı ve analiz kontrolleri ayrı **LEGACY3DMAG** sekmesine ayrıldı.
- Analiz araçları, raporlar, dışa aktarma, oturum, 3D ölçüm ve derinlik profili ayrı **ARAÇLAR** sekmesinde toplandı.
- Mevcut kontrol kimlikleri korundu; mevcut analiz ve arşiv akışları bozulmadan çalışır.

---

## 0.4.9 — 6 Eylül 2026

### 📦 Eski Sürümü Kaldırarak Güncelleme

- Yeni birleşik setup, kurulumdan önce çalışan VOTEX sürecini kapatır.
- Önceki VOTEX/Tauri ve DFT Suite kurulumları sessizce kaldırılır; ardından VOTEX 0.4.9 ve DTA yeniden kurulur.
- Kullanıcı verileri, arşivler ve `%APPDATA%` ayarları kaldırılmaz.
- Kurulum AppId'si sabit tutulduğu için sonraki güncellemeler yükseltme olarak algılanır.
- Sürüm metadata'sı VOTEX, Tauri, Cargo ve birleşik setup yapılandırmalarında 0.4.9'a yükseltildi.

---

## 0.4.8 — 6 Eylül 2026

### 🧭 JSON Derinlik Uyum Hatası ve Belirsizlik Görselleştirmesi

- JSON derinlik tahminlerine yöntem, normalize RMS uyum hatası ve kullanılan örnek sayısı eklendi.
- Dipol tahminleri için uyuma ve ölçüm çözünürlüğüne dayalı derinlik belirsizlik aralığı üretildi.
- Peters ve sezgisel tahminler açıkça düşük/uygulamalı uyum olarak işaretleniyor; eski arşiv kayıtları geriye dönük uyumlu kalıyor.
- 3D JSON katmanında her anomalinin çevresine belirsizlik hacmi ve renk kodlu derinlik aralığı etiketi eklendi.
- Seçim bilgi panelinde yöntem, RMS hata, belirsizlik aralığı ve fit örnek sayısı gösteriliyor.
- 0.4.8 sürüm metadata'sı Tauri, NSIS ve birleşik setup yapılandırmalarında senkronize edildi.

---

## 0.4.5 — 6 Eylül 2026

### 🖼️ Resim İşleme Tabanlı Kenar ve Kontur Analizi

- Resim analiz pipeline'ına 2B sonlu fark gradyanı eklendi; `|∇B|`, X/Y yönleri, ortalama ve maksimum gradyan değerleri hesaplanıyor.
- Güçlü gradyan hücreleri kenar/anomali göstergesi olarak sayılıyor ve analiz sonucuna aktarılıyor.
- Resimden üretilen manyetik grid için marching-squares yöntemiyle iso-nT kontur segmentleri oluşturuluyor.
- Kenar okları ve iso-nT konturları 2D resim önizlemesinde ve birleşik haritada görünür hale getirildi.
- İşlem sonucu metrikleri ana arayüze ve Türkçe saha raporuna eklendi; rapor bunların tek başına yapı/metal kanıtı olmadığını açıkça belirtir.
- Rust desktop analiz sonucu ile JavaScript birleşik analiz sonucu aynı `edgeAnalysis` veri sözleşmesini kullanıyor.
- 0.4.5 sürüm metadata'sı, Tauri/NSIS ve birleşik setup yapılandırmalarında senkronize edildi.

---

## 0.4.4 — 5 Eylül 2026

### 🧭 Magnetic Terrain Relief & Edge Analysis

- Added tangent-space normal-map generation from terrain heightfield derivatives for subtle lit relief.
- Added magnetic gradient magnitude (`|∇B|`) display mode for edge detection.
- Added gradient direction arrows and iso-nT contour line overlays.
- Added sparse-grid handling, contour interpolation, clipping/disposal integration, and regression tests.
- Updated the unified VOTEX + DTA setup metadata to version 0.4.4.

---

## 0.4.2 — 4 Eylül 2026

### 🎨 Harita Renklendirme (Analizden Önce)

- **2D Harita Renklendirici** — 8 hazır palet ile zemin dokusu renklendirmesi:
  - Manyetik Yoğunluk, Derinlik, Termal, Askeri, Okyanus, Gri Tonları, Metal Avcısı, Kapalı
  - Analizden önce renk şeması seçme — 2D önizlemede hemen görünür
  - Ham ELIC görseli her zaman korunur → tamamen geri dönüşümlü

- **Palette Önizleme Küçük Resimleri** — Renk şemaları küçük gradyan canvas ile gösterilir:
  - Her palet için 32×14px mini gradient Thumbnail
  - Seçili palet yeşil kenarlık + parlama ile vurgulanır
  - Hover'da kenarlık rengi değişir

- **Yumuşak Geçiş Animasyonu** — Palette değişimlerinde crossfade:
  - 250ms ease-out quad animasyon
  - 200ms ease-in fade-out (renk kapatıldığında)
  - Hızlı palette değişimlerinde önceki animasyon iptal edilir

- **Opacity Kaydırıcısı** — Renk katmanı şeffaflığı:
  - 0–100% arası karıştırma
  - Gerçek zamanlı slider güncelleme
  - Crossfade animasyonunda bile korunur

- **PNG Dışa Aktarma** — Renklendirilmiş haritayı indirme:
  - Tam çözünürlükte (naturalWidth × naturalHeight)
  - Otomatik dosya adı: `{dosyaadı}_{palet}.png`

- **Geri Al / İleri Al** — Renklendirme işlemleri geri alınabilir:
  - Ctrl+Z / Ctrl+Y ile palette geçişleri
  - Undo butonu renklendirme barında

---

## 0.4.1 — 2 Eylül 2026

### 🤖 Yerel Yapay Zeka Entegrasyonu

- **AI Server** — FastAPI + Ollama tabanlı yerel AI servisi:
  - Görüntü analizi (llava, moondream ile manyetik harita yorumlama)
  - Anomali tespiti (manyetik veri AI ile analiz)
  - Rapor üretme (otomatik jeofizik rapor)
  - Genel sohbet (VOTEX hakkında yardım)
  - Streaming yanıtlar (SSE + WebSocket)
  - Model indirme/yönetme

- **AI Paneli** — VOTEX içi AI arayüzü:
  - Ctrl+I kısayolu veya 🤖 butonu ile açılır
  - Sunucu bağlantı ayarları
  - Model seçimi ve indirme
  - Hızlı analiz butonları (görsel, anomali, rapor)
  - Streaming sohbet arayüzü

- **AI Client** — JS modülü:
  - REST + SSE + WebSocket desteği
  - Otomatik model seçimi
  - Bağlantı yönetimi

---

## 0.4.0 — 2 Eylül 2026

### 🎨 Görsel İyileştirmeler

- **🔴 Metal Builder Dönüşümü** — Basit kutulardan gelişmiş 3D görsellere:
  - `RoundedBoxGeometry` ile yuvarlatılmış köşeler (artık sivri kutu yok)
  - Strength-orantılı glow küreleri (fieldStrength > 0.5 için parlak halo)
  - EmissiveIntensity artık strength'e bağlı (0.3 → 0.8 arası)
  - Hostsuz metaller için küre + kutu kombinasyonu
  - Shaft-hosted metaller için koni ucu eklendi

- **🟦 Chamber iyileştirmeleri** — Mağara atmosferi:
  - Vertex noise ile kayamsı duvar dokusu
  - Zemin gradyanı (merkezden kenara koyulaşan renk)
  - İç parıltılar (AdditiveBlending ile mağara partikülleri)

- **🟩 Tunnel kısa tünel yükseltmesi**:
  - Plain box → `RoundedBoxGeometry` yuvarlatılmış koridor
  - İç karanlık katman (BackSide mesh)
  - Zemin plakası
  - Periyodik ışık noktaları + PointLight (her ~2.5m)

- **🟨 Shaft su yansıması**:
  - 3m+ derin şaftlar için mavi yansıma diski
  - Su partikülleri (AdditiveBlending damlacıklar)

### ✨ Yeni Özellik

- **⚡ AUTO — Akıllı Ayar Sistemi** — Veriye göre parametreleri otomatik ayarlar:
  - **Veri Profili Çıkarıcı** (`dataProfiler.js`): Görselden renk dağılımı (kırmızı/yeşil/mavi anomali oranı, LUT güveni, gürültü göstergesi), CSV'den yoğunluk/SNR/boşluk oranı çıkarır
  - **Kural Tabanlı Motor** (`autoTune.js`): 10 kritik analiz parametresi için deterministik, açıklanabilir kurallar — Grid çözünürlüğü, tespit eşiği, min güç, sigma, havuz boyutu, sığdırma, dilim sayısı, nokta boyutu, hibrit ağırlık, min güven
  - **Öğrenme Döngüsü**: AUTO sonrası elle değiştirdiğiniz ayarlar profil tipine göre hatırlanır — aynı tip veride sonraki sefer otomatik uygulanır
  - **Şeffaf Öneri Kartı**: Her ayarın yanında gerekçesi görünür (örn. "Gürültülü veri SNR 1.2 → eşik 1.3")
  - **⚡ AUTO butonu**: "Dosya Seç" ile "Analizi Başlat" arasında — tek tıkla profil çıkar, önerir, uygular
  - Saha kullanımı için: 30 slider'ı anlamak yerine veriyi yükleyip AUTO'ya basmak yeter

### 🧠 Öğrenme Mimarisi

- Profil parmak izi (`hashProfile`): Benzer veriler kaba bucket'lara yuvarlanır — aynı tip saha verisi aynı öğrenme kaydına düşer
- Kullanıcı override'ları `localStorage`'da tutulur (maks. 60 profil), her parametre için clamp'lenir
- Kartta 🧠 işareti = o ayar önceki tercihinizden öğrenildi

### 🔧 Teknik

- Versiyon senkronize: `package.json`, `tauri.conf.json`, `Cargo.toml` → **0.4.0** (0.3.14/0.3.17 karışıklığı giderildi)
- Pencere başlığı güncellendi: "Votex 0.4.0 — Magnetic Anomaly Analysis"
- i18n: TR + EN tam destek (`auto.*` anahtarları)
- 12 yeni birim testi (`autoTune.test.js`) — profil istatistikleri, kural seti, öğrenme döngüsü, clamp sınırları

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/hybrid/dataProfiler.js` | 🆕 Veri profili çıkarıcı |
| `ui/hybrid/autoTune.js` | 🆕 Kural tabanlı motor + öğrenme döngüsü |
| `ui/ui/autoTunePanel.js` | 🆕 Öneri kartı + buton mantığı |
| `ui/hybrid/__tests__/autoTune.test.js` | 🆕 12 birim testi |
| `index.html` | ⚡ AUTO butonu + öneri kartı + stiller |
| `ui/main.js` | Entegrasyon (bindAutoTune + locale reset) |
| `ui/i18n/locales.js` | TR/EN `auto.*` anahtarları |
| `package.json` / `tauri.conf.json` / `Cargo.toml` | Versiyon → 0.4.0 |

---

## 0.4.0 — 2 Eylül 2026

### 🔧 Düzeltmeler

- **🔴 Alarm Koordinat Hassasiyeti** — Alarm sphere'ları artık `buildMesh`'in hesapladığı `_computedMapW/_computedMapD` değerlerini kullanıyor, tekrar hesaplama kaymaları tamamen kaldırıldı

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/main.js` | 🔧 `_computedMapW/D` fallback |
| `ui/viewer/mesh.js` | 🔧 `_computedMapW/D` cache |
| `package.json` | Versiyon → 0.3.18 |
| `src-tauri/tauri.conf.json` | Versiyon → 0.3.18 |
| `src-tauri/Cargo.toml` | Versiyon → 0.3.18 |
| `CHANGELOG.md` | 0.3.18 notları |

---

## 0.3.17 — 1 Eylül 2026

### 🔧 Düzeltmeler

- **🔴 Alarm mapW/mapD Koordinat Düzeltmesi (kritik)** — Alarm sphere'ları artık metal pin marker'ların tam XZ konumunda oluşuyor:
  - Builder `surface.mapWidthM ?? surface.map_width_m ?? surface.mapSizeM ?? surface.map_size_m ?? 24` kullanıyordu
  - Alarm sadece `surface.map_width_m || 30` kullanıyordu — farklı fallback → farklı koordinat
  - Şimdi alarm da aynı fallback zincirini kullanıyor

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/main.js` | 🔧 `activateMetalAlarm()` mapW/mapD fallback düzeltmesi |
| `package.json` | Versiyon → 0.3.17 |
| `src-tauri/tauri.conf.json` | Versiyon → 0.3.17 |
| `src-tauri/Cargo.toml` | Versiyon → 0.3.17 |
| `CHANGELOG.md` | 0.3.17 notları |

---

## 0.3.16 — 1 Eylül 2026

### 🔧 Düzeltmeler

- **🔴 Metal Alarm Konum Düzeltmesi (kritik)** — Alarm sphere'ları artık SADECE image analizinden gelen metallere göre konumlandırılır:
  - `applySurface`'ten alarm aktifleştirmesi kaldırıldı
  - Alarm sadece `build3D()`, `runDeepScan()`, `runStagedScan()`, `runWaterScan()` yollarında aktive ediliyor
  - DTA, Prob Engine, CSV gibi dış kaynaklar artık alarm'ı tetiklemez
  - Önceki sorun: DTA/CSV surface'ları alarm'ı yanlış metal konumlarına taşıyordu

- **🔴 Zemin Gölge Halkası** — Her alarm sphere'ının altında kırmızı ışık dairesi (pulsing)

- **🔴 vertExag Orantılı Ölçek** — Alarm sphere'ları sahne dikey abartısına göre ölçeklenir

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/main.js` | 🔧 `activateMetalAlarm()` helper + alarm yolları |
| `ui/viewer/metalAlarm.js` | 🔧 Konum + gölge + vertExag ölçek |
| `package.json` | Versiyon → 0.3.16 |
| `src-tauri/tauri.conf.json` | Versiyon → 0.3.16 |
| `src-tauri/Cargo.toml` | Versiyon → 0.3.16 |
| `CHANGELOG.md` | 0.3.16 notları |

---

## 0.3.15 — 1 Eylül 2026

### 🔧 İyileştirmeler

- **🔴 Metal Alarm Konum Düzeltmesi (kritik)** — Alarm sphere'ları artık image analizindeki metal tespitlerinin tam üzeri konumunda:
  - Eski kod derinliğe bağlı Y hesaplamasıyla sphere'ları yerin altına atıyordu
  - Y konumu sabit y=1.2 (zeminin hemen üstü) olarak düzeltildi
  - XZ koordinatları `mapToWorld()` ile doğru hesaplanıyordu, sadece Y sorunluydu

- **🔴 Zemin Gölge Halkası** — Her alarm sphere'ının altında kırmızı ışık dairesi:
  - `RingGeometry(0.4, 1.2)` — iç/dış yarıçaplı halka
  - Zemin seviyesinde yatay (rotation.x = -PI/2)
  - Pulsing animasyonu (boyut + opaklık dalgalanması)
  - Metal tespitlerinin harita üzerinde konumunu belirginleştirir

- **🔴 vertExag Orantılı Ölçek** — Alarm sphere'ları sahne dikey abartısına göre ölçeklenir:
  - `scale = clamp(0.6 + vertExag * 0.4, 0.5, 2.0)`
  - Tüm animasyonlar (core, halo, shadow, ışık) baseScale ile çarpılıyor
  - Küçük sahne → daha küçük alarm, büyük sahne → daha büyük alarm

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/viewer/metalAlarm.js` | 🔧 Konum düzeltmesi + gölge halkası + vertExag ölçek |
| `package.json` | Versiyon → 0.3.15 |
| `src-tauri/tauri.conf.json` | Versiyon → 0.3.15 |
| `src-tauri/Cargo.toml` | Versiyon → 0.3.15 |
| `CHANGELOG.md` | 0.3.15 notları |

---

## 0.3.14 — 1 Eylül 2026

### ✨ Yeni Özellikler

- **🔴 Metal Alarm Sistemi** — Değerli metal tespitinde sesli uyarı ve görsel alarm:
  - Web Audio API ile sinüs dalgası beep sesi (880→1100 Hz sweep)
  - Her metal yapının üstünde dönen kırmızı ışık topu (pulsing glow)
  - Sürekli tekrar beep — saha ortamında metal kaçırmazsınız
  - Tam kontrol paneli: Alarm aç/kapa, ses aç/kapa, ses seviyesi, beep hızı, ışık hızı
  - Test ses butonu — tek tıkla beep sesini duy
  - Analiz tamamlandığında otomatik aktivasyon
  - Metal yoksa alarm pasif, badge gizlenir
  - Sahne yeniden kurulduğunda otomatik temizleme

### 🔧 İyileştirmeler

- **Metal alarm badge** sağ panelde metal sayısını gösterir
- **Alarm durum satırı** aktif/pasif ve metal sayısını gösterir
- **clearAll()** ile yapı grupları yeniden kurulduğunda alarm sphere'ları temizlenir

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/viewer/metalAlarm.js` | 🆕 Metal alarm modülü (ses + ışık) |
| `ui/main.js` | Alarm entegrasyonu + kontrol bindingleri |
| `index.html` | 🔴 METAL ALARM ağaç menüsü |
| `package.json` | Versiyon → 0.3.14 |
| `src-tauri/tauri.conf.json` | Versiyon → 0.3.14 |
| `src-tauri/Cargo.toml` | Versiyon → 0.3.14 |
| `CHANGELOG.md` | 0.3.14 notları |

---

## 0.3.13 — 1 Eylül 2026

### ✨ Yeni Özellikler

- **🔍 Veri Filtreleme Paneli** — CSV verisini çoklu kritere göre süzme:
  - Manyetik yoğunluk aralığı filtresi (nT)
  - Derinlik aralığı filtresi (m)
  - Yapı türü filtresi (Oda / Tünel / Metal / Şaft)
  - Filtre aktif/bilgi durumu göstergesi
  - Tek tıkla sıfırlama

- **🧩 Otomatik Anomali Kümeleme (DBSCAN)** — Tespit edilen yapıları otomatik gruplama:
  - DBSCAN algoritması ile 3D kümeleme
  - Yakın yapıları otomatik olarak gruplar
  - Küme merkezi, yarıçap ve güven hesaplaması
  - Akıllı öneriler: "Bu 3 oda birbirine yakın — mağara kompleksi olabilir"
  - Sağ panel için HTML formatlı sonuçlar

- **📁 Toplu DTA İşleme** — Aynı anda birden fazla DTA dosyası yükleme:
  - `📁 TOPLU DTA SEÇ` butonu ile çoklu dosya seçimi
  - Sürükle-bırak desteği
  - Dosya format tespiti (SDC, CSV, TSV, YAML)
  - Ondalık ayracı otomatik algılama
  - İlerleme çubuğu ile işleme durumu
  - Sonuç karşılaştırma görünümü

### 🔧 İyileştirmeler

- **Kümeleme butonu** analiz tamamlandığında otomatik aktifleşir
- **Filtre değişikliği** CSV overlay'yi otomatik yeniden oluşturur
- **15 yeni birim testi** (filterPanel + clustering)

### 📁 Dosyalar

| Dosya | Tür |
|-------|-----|
| `ui/ui/filterPanel.js` | 🆕 Veri filtreleme paneli |
| `ui/viewer/clustering.js` | 🆕 DBSCAN kümeleme |
| `ui/ui/batchDta.js` | 🆕 Toplu DTA işleme |
| `ui/ui/__tests__/filterPanel.test.js` | 🆕 5 test |
| `ui/viewer/__tests__/clustering.test.js` | 🆕 10 test |
| `index.html` | 3 yeni ağaç bölümü |
| `ui/main.js` | Entegrasyon |

---

## 0.3.12 — 1 Eylül 2026

### ✨ Yeni Özellikler

- **💾 Oturum Kaydet/Yükle** — Analiz durumunu kaydedin ve geri yükleyin:
  - `💾 Kaydet` butonu ile anlık kaydetme
  - `📤 Dışa Aktar` ile JSON dosyası olarak dışa aktarma
  - Otomatik kayıt (her 5 dakika)
  - Otomatik kayıt yükleme (yeniden başlarken)
  - Ctrl+S kısayolu ile hızlı kaydetme
  - Oturum listesi: yükleme, silme, durum göstergeleri
  - Maksimum 20 oturum saklanır

- **📏 3D Ölçüm Araçları** — 3D sahne üzerinde mesafe ölçümü:
  - `📏 Ölçmeye Başla` butonu ile ölçüm modu
  - İki nokta arası 3D mesafe ölçümü
  - Renkli marker ve çizgi gösterimi
  - Sonuç sprite olarak sahne üzerinde gösterilir
  - Ctrl+M kısayolu ile hızlı açma/kapama
  - Status bar'da canlı sonuç

- **⌨️ Klavye Kısayolları Yardım Ekranı** — Tüm kısayolları listeler:
  - `?` tuşu ile açma/kapama
  - ESC ile kapatma
  - Kategorilere ayrılmış gösterim (Genel, 3D, Analiz, Etkileşim)
  - Modal pencere içinde zarif tasarım
  - Oturumlar section'ına kısayol yardımı butonu eklendi

### 🔧 Teknik

- **`ui/ui/sessionManager.js`** — 🆕 Oturum yönetim modülü (9 birim testi)
  - `saveSession()`, `loadSession()`, `listSessions()`, `deleteSession()`
  - `autoSave()`, `loadAutoSave()`, `startAutoSave()`
  - `exportSessionJson()`, `importSessionJson()`
- **`ui/viewer/measurementTool.js`** — 🆕 3D ölçüm aracı modülü
  - `startMeasurement()`, `stopMeasurement()`, `isMeasuring()`
  - `handleMeasurementClick()`, `getMeasurementResult()`
- **`ui/ui/shortcutHelp.js`** — 🆕 Kısayol yardım ekranı modülü
- **`ui/main.js`** — Session, measurement ve shortcut help entegrasyonu
- **`index.html`** — OTURUMLAR ve 3D ÖLÇÜM tree-section'ları eklendi

---

## 0.3.11 — 1 Eylül 2026

### ✨ Yeni Özellikler

- **📁 Toplu CSV Yükleme** — Birden fazla CSV dosyasını aynı anda yükleyin:
  - `📁 Toplu Yükle` butonu ile çoklu dosya seçimi (Ctrl+Click ile birden fazla)
  - Sürükle-bırak ile çoklu dosya desteği (birden fazla dosyayı aynı anda bırakın)
  - Dosya listesi paneli — renkli etiketlerle her dosyayı ayrı ayrı yönetin:
    - Görünür/gizli modu toggle
    - Tek tıkla kaldır
    - Dosya adı ve nokta sayısı gösterimi
  - **Birleştir modu** — tüm dosyaları tek 3D sahneye yerleştirin
  - **Ayrı mod** — dosyaları ayrı tutarak karşılaştırma yapın
  - Her dataset için benzersiz renk ataması (10 renk döngüsel)
  - `🧹 Temizle` ile tümünü tek tıkla silme
  - `🔗 Birleştir` / `📋 Ayrı` mod seçimi
  - Boş CSV fallback parse (Rust backend olmadığında basit parse)

### 🔧 Teknik

- **`ui/ui/multiCsvLoader.js`** — 🆕 Çoklu CSV yönetim modülü (10 birim testi)
  - `addFile()`, `addFiles()`, `addCsvContent()` — dosya ekleme
  - `getMergedData()` — tüm görünür dataset'leri birleştirir
  - `removeDataset()`, `clearAll()`, `selectDataset()` — yönetim
  - `setMergeMode()`, `setDatasetVisible()` — mod ve görünürlük kontrolü
- **`ui/ui/csvPanel.js`** — Toplu yükleme butonu, dosya listesi, drop handler güncellendi
- **`index.html`** — `📁 Toplu Yükle` butonu, multi-csv-list container eklendi
- **`ui/ui/__tests__/multiCsvLoader.test.js`** — 🆕 10 birim testi (198 toplam)

## 0.3.10 — 1 Eylül 2026

### ✨ Yeni Özellikler

- **↩️ Undo/Redo Genişletme** — Geri al/ileri al artık tüm işlemleri takip eder:
  - Renk şeması değişikliği (palet geçişleri)
  - Kesit (clipping) modu açma/kapama
  - Kesit yüksekliği değişikliği
  - X-Ray/fresnel görünümü açma/kapama
  - `applyUndoEntry()` yardımcı fonksiyonu ile merkezi undo mantığı
  - Klavye kısayolları (Ctrl+Z/Y) tüm yeni işlemleri destekler

- **📋 PDF Rapor Düzeltmesi** — Dışa aktarılan rapor artık doğru değerleri gösterir:
  - Boş/undefined değerler yerine "—" gösterimi
  - `fmtM()`, `fmtPct()`, `fmtSNR()` yardımcı formatlama fonksiyonları
  - Chamber, tunnel ve metal kartlarında tutarlı veri gösterimi
  - Tarih formatı düzeltilmiş

### 🔧 Teknik

- **Rust Uyarı Temizliği** — 52 uyarı → 0 uyarı:
  - `#![allow(dead_code)]` ile API fonksiyonları korundu
  - Unused import temizliği (`DataType`, `AtomicI8`, `DecisionReport`, `MetalDecision`)
  - `surface::models` modülü `pub(crate)` yapıldı
  - Test importları düzeltildi

- **GitHub Actions CI/CD** — `.github/workflows/ci.yml` eklendi:
  - PR ve push'ta otomatik JS test + Rust test + build
  - Paralel job yapısı (JS ve Rust aynı anda)
  - Rust build cache ile hızlı tekrar derleme
  - 0 uyarı zorunluluğu (uyarı varsa başarısız)

---

## 0.3.9 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **📊 Derinlik Profili Kesiti** — Seçili noktadan yatay veya dikey manyetik yoğunluk profili:
  - 3D sahne üzerinde tıklayarak kesit noktası seçme
  - Yatay (X ekseni) veya dikey (Z ekseni) kesit modu
  - Canvas üzerinde interaktif grafik (nT vs mesafe)
  - Sıfır çizgisi, ızgara, renkli dolgu
  - Seçili nokta belirteci ve istatistikler
  - `depthProfile.js` modülü

### 🔧 Teknik

- `ui/viewer/depthProfile.js` — 🆕 Derinlik profili kesit modülü (slice çıkarma, Canvas çizimi)
- `ui/main.js` — Depth profile import + 3D tıklama event listener + mod seçimi
- `index.html` — 📊 DERİNLİK PROFİLİ accordion (yatay/dikey butonu + canvas)

---

## 0.3.8 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **🗺 Manyetik Zemin Haritası** — CSV manyetik yoğunluk verilerini 3D ground plane'e yarı saydam jet renk haritası olarak ekle:
  - 128×128 piksel çözünürlük
  - Jet colormap (mavi→cyan→yeşil→sarı→turuncu→kırmızı)
  - Ayarlanabilir opaklık (0-100%)
  - Otomatik clip plane senkronizasyonu
  - CSV yüklendiğinde otomatik oluşturma
  - `groundMagneticOverlay.js` modülü

- **🎯 Click-to-Align Aracı** — 2D haritada interaktif referans noktası seçimi:
  - Image canvas üzerinde tıklayarak referans noktaları seçme
  - Kalite skoru hesaplama (RMSE tabanlı)
  - Izgara overlay toggle
  - Nokta temizleme ve yeniden seçme
  - `clickToAlign.js` modülü

### 🔧 Teknik

- `ui/viewer/groundMagneticOverlay.js` — Manyetik zemin overlay modülü (jet colormap, DataTexture, grid binning)
- `ui/hybrid/clickToAlign.js` — İnteraktif hizalama modülü (Canvas pick, kalite hesaplama)
- `ui/hybrid/unifiedPanel.js` — Click-to-Align entegrasyonu
- `ui/main.js` — Manyetik overlay checkbox + opaklık slider bağlantıları

---

## 0.3.7 — 31 Ağustos 2026

### 🐛 Düzeltmeler

- **TDZ Hatası Düzeltildi (kritik)** — Vite tree-shaking THREE.js objelerini yanlış chunk'a bağlıyordu (`Plane`, `Vector3` adaptiveQuality chunk'ından import ediliyordu → `Cannot access 'A' before initialization` hatası)
  - `vite.config.js`'e `manualChunks` eklendi — THREE.js kendi chunk'ında
  - `liveProbe` import'u dynamic import'a geçirildi (circular dependency önlemi)
  - Uygulama artık düzgün yükleniyor ve tüm özellikler çalışıyor

### 🔧 Teknik

- `vite.config.js` — `manualChunks: { three: ["three"], "three-addons": [...] }` eklendi
- `ui/viewer/scene.js` — `initLiveProbe` dynamic import'a geçirildi

---

## 0.3.6 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **📅 Zaman Serisi Karşılaştırma** — Aynı alanda farklı tarihlerdeki analizleri karşılaştır:
  - **Oturum Kaydetme** — Mevcut analiz sonucunu isimlendirerek kaydet (maks. 10 oturum)
  - **Karşılaştırma** — İki oturum arasındaki farkları göster:
    - 🟢 Yeni tespitler ( yeşil)
    - 🔴 Kaybolan tespitler (kırmızı)
    - ⚪ Değişmeyen tespitler
  - **Oturum Listesi** — Kayıtlı oturumları看到 ve sil
  - **Akıllı Eşleştirme** — 5 metre yakındaki yapıları "aynı" olarak eşleştir
  - **Detaylı Rapor** — Her tespit için güven yüzdesi ve tür bilgisi

### 📁 Etkilenen Dosyalar

- `ui/ui/timeSeries.js` — 🆕 Zaman serisi karşılaştırma modülü
- `ui/main.js` — Zaman serisi event listener'ları
- `index.html` — 📅 ZAMAN SERİSİ paneli (sağ panel, accordion)

---

## 0.3.5 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **↩️ Geri Al / İleri Al (Undo/Redo)** — Tek tuşla işlem geri alma:
  - Ctrl+Z ile Geri Al, Ctrl+Y ile İleri Al
  - Header'da ↩ / ↪ butonları (devre dışıysa soluk görünür)
  - Hizalama işlemleri (döndürme, ters çevirme, ölçek, kaydırma) otomatik takip edilir
  - Slider ayarları 500ms debounce ile gruplanır (çoklu undo engeli)
  - Maksimum 50 işlem geçmişi
  - Durum çubuğunda geri/ileri alınan işlemin adı gösterilir

### 📁 Etkilenen Dosyalar

- `ui/ui/undoRedo.js` — 🆕 Genel amaçlı undo/redo yığın modülü
- `ui/viewer/mapAlignment.js` — Hizalama fonksiyonlarına undo tracking eklendi
- `ui/main.js` — Ctrl+Z/Y kısayolları + buton event listener'ları
- `index.html` — ↩ / ↪ butonları eklendi

---

## 0.3.4 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **🌍 KML/Google Earth Dışa Aktarma** — Tespit sonuçlarını doğrudan Google Earth'te göster:
  - Oda/mezarlar → Yeşil daire ikonu (kapalı poligon)
  - Tüller → Turuncu kare ikonu (çizgi)
  - Metal anomalileri → Kırmızı yıldız ikonu (nokta)
  - Su tespitleri → Mavi su ikonu
  - GPS referans noktası → Hedef ikonu
  - Her placemark'a Google Maps linki dahil
  - KML formatı: Google Earth, Maps, GIS yazılımlarıyla uyumlu

### 📁 Etkilenen Dosyalar

- `ui/ui/kmlExport.js` — 🆕 KML dışa aktarma modülü
- `ui/main.js` — KML export event listener
- `index.html` — 🌍 KML butonu eklendi

---

## 0.3.3 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **🔀 Karşılaştırma Overlay Modu** — CSV ile görüntü haritasını karşılaştırma:
  - **Split** — X ekseninde split çizgisi, sol tarafta görüntü sağda CSV
  - **Bindirme** — Yarı saydam CSV noktaları görüntü üzerine bindirme
  - **Izgara** — Her iki koordinat sistemi için ızgara çizgileri
  - Opaklık slider'ı (0-100%)
  - Split çizgisi pozisyonu slider'ı (0-100%)
  - Durum göstergesi

### 📁 Etkilenen Dosyalar

- `ui/viewer/csvOverlay.js` — `applyCompareMode()` fonksiyonu (clipping plane, opacity, grid)
- `ui/main.js` — Karşılaştırma event listener'ları
- `index.html` — Split/Bindirme/Izgara butonları + slider'lar

---

## 0.3.2 — 31 Ağustos 2026

### ✨ Yeni Özellikler

- **📐 Boyut & Hizalama Paneli** — CSV haritası ile görüntü yönünü eşleştirme:
  - **↻ Döndürme** — 90°, 180°, 270° hızlı butonları + serbest açı slider'ı (0-360°)
  - **↔/↕ Ters Çevirme** — Yatay ve dikey mirror butonları
  - **Ölçek Ayarı** — X ve Z eksenlerinde bağımsız ölçek (0.1x - 5.0x)
  - **Kaydırma** — X ve Z eksenlerinde ±50m ofset
  - **Otomatik Sığdırma** — CSV sınırlarını havuz boyutuna otomatik eşle
  - **Sıfırla** — Tüm ayarları tek tuşla sıfırla
  - Durum göstergesi — Aktif transform bilgisi

### 📁 Etkilenen Dosyalar

- `ui/viewer/mapAlignment.js` — 🆕 Harita hizalama modülü (döndür, ters çevir, ölçek, kaydır)
- `ui/viewer/csvOverlay.js` — Hizalama transformu normalizasyon hattına entegre edildi
- `ui/main.js` — Hizalama kontrolleri bağlandı
- `index.html` — 📐 BOYUT & HİZALAMA paneli eklendi

---

## 0.3.1 — 31 Ağustos 2026

### 🐛 Düzeltmeler

- **CSV "Dosya Seç" butonu düzeltildi** — `bindCsvPanel()` fonksiyonu main.js'de hiç çağrılmıyordu, tıklama dinleyicisi hiç bağlanmamıştı. Eklendi.
- **Eksik bind taraması** — Tüm 35+ buton ve 14 init fonksiyonu doğrulandı, eksik kalmadı.

### 🔧 Teknik

- Build ve testler başarılı (188/188 JS test, 0 Rust hatası)
- NSIS installer: 254 MB

---

## 0.3.0 — 30 Ağustos 2026

### ✨ Yeni Özellikler

- **📄 PDF Raporunda Renk Karşılaştırması** — PDF/PNG saha raporuna "🎨 Renk Bazlı Analiz Karşılaştırması" bölümü eklendi:
  - Her renk şeması için karşılaştırma tablosu
  - Kaybolan/yeni tespitler raporda gösterilir
  - Ortalama güven değişimi raporda yer alır

### ⚡ İyileştirmeler

- **Renk-Bazlı Analiz Tekrarı** — Renk şeması değişince otomatik veya manuel analiz tekrarı
- **Otomatik Tekrar Analiz Modu** — 500ms debounce ile renk değişiminde otomatik analiz
- **Karşılaştırmalı Renk Analizi** — Her analiz sonrası tablo ile fark gösterimi
- **Renkli Yapı Tespit Gösterimi** — Her renk şeması kendi yapı renklerini getirir (oda, tünel, metal)
- **Geri Dönüşümlü Modül Yapısı** — Her özellik bağımsız açılıp kapatılabilir

### 📁 Etkilenen Dosyalar

- `ui/hybrid/colorBasedAnalysis.js` — 🆕 Renk-bazlı analiz tekrarı modülü
- `ui/hybrid/colorCompare.js` — 🆕 Karşılaştırma motoru
- `ui/viewer/structureColors.js` — 🆕 Şema bazlı yapı renk haritası
- `ui/viewer/colorizer.js` — `onPaletteChange` event sistemi
- `ui/ui/reportExport.js` — Renk karşılaştırma bölümü
- `ui/main.js` — Renk analiz kontrolleri
- `index.html` — Tekrar Analiz, Otomatik, Önbellek Temizle butonları

---

## 0.2.4 — 30 Ağustos 2026

### ✨ Yeni Özellikler

- **📍 GPS Koordinat Desteği** — WGS84 ↔ Lokal metre dönüşümü:
  - Sol menüde GPS ayarları paneli (Enlem/Boylam + lokal referans)
  - Haversine formülü ile dönüşüm
  - 3D label'da GPS koordinatı görünür
  - Sağ panel kartında GPS satırı
  - PDF raporunda GPS + Google Maps linki

### 📁 Etkilenen Dosyalar

- `ui/viewer/gpsTransform.js` — 🆕 Haversine + WGS84↔Lokal dönüşüm
- `ui/viewer/builders/metal.js` — 3D label'a GPS bilgisi
- `ui/ui/structureList.js` — Sağ panel kartına GPS satırı
- `ui/ui/reportExport.js` — PDF raporuna GPS ekle
- `index.html` — GPS ayarları paneli

---

## 0.2.5 — 30 Ağustos 2026

### ✨ Yeni Özellikler

- **🔬 Çift Analiz Tamamlayıcı Paket** — 5 bağımsız, geri dönüşümlü modül:
  - 🔄 **Geri Besleme** — Image güçlüyse CSV eşiğini düşür, CSV güçlüyse Image eşiğini düşür
  - 🟣 **Konsensüs 3D** — Doğrulanmış tespitleri mor sphere + çizgi olarak sahneye ekle
  - 📊 **Birleşik Güven** — CSV_conf × Image_conf × uyum = tek güven skoru (0-100%)
  - 📐 **Geometrik Karşılaştırma** — Boyut, derinlik, manyetik, yön farklarını hesapla
  - 🔥 **Fusion Tespiti** — Fusion haritasından yapı bul (sadece CSV'den değil)

### ⚡ İyileştirmeler

- **Geri Dönüşüm Mimarisi** — Tek tuşla tüm paket açılıp kapatılabilir
- **Modül Bazlı Kontrol** — Her modül bağımsız kontrol edilebilir

### 📁 Etkilenen Dosyalar

- `ui/hybrid/feedbackLoop.js` — 🆕 Geri besleme döngüsü
- `ui/hybrid/consensusVisuals.js` — 🆕 Konsensüs 3D görselleştirme
- `ui/hybrid/unifiedConfidence.js` — 🆕 Birleşik güven skoru
- `ui/hybrid/geometricCompare.js` — 🆕 Geometrik karşılaştırma
- `ui/hybrid/fusionDetection.js` — 🆕 Fusion-bazlı yapı tespiti
- `ui/hybrid/dualAnalysisPack.js` — 🆕 Orkestratör (5 modülü bağlar)
- `ui/hybrid/hybridEngine.js` — dualAnalysisPack entegrasyonu

---

## 0.1.80 — 28 Ağustos 2026

### ✨ Yeni Özellikler

- **🎨 Renklendirme Modu** — 8 hazır palet ile zemin dokusu renklendirmesi:
  - Manyetik Yoğunluk (mavi→yeşil→sarı→kırmızı)
  - Derinlik Haritası (sığ→derin)
  - Termal (koyu mor→sarı→beyaz)
  - Askeri (koyu yeşil→haki)
  - Okyanus (lacivert→açık mavi)
  - Gri Tonları (siyah→beyaz)
  - Metal Avcısı (koyu gri→altın→beyaz)
  - Kapalı (orijinal görünüm)
  - Modüler tasarım: `colorizer.js` silinerek tamamen kaldırılabilir

- **🌍 SDC Reader Genişletildi** — 160+ field mapping (6 dil destekli):
  - 🇬🇧 İngilizce, 🇹🇷 Türkçe, 🇩🇪 Almanca, 🇫🇷 Fransızca, 🇮🇹🇪🇸 İtalyanca/İspanyolca
  - Unicode normalizasyonu (ğ→g, ü→u, ş→s, ı→i, ö→o, ç→c)
  - Kısmi eşleştirme (parantez, boşluk, tire temizlenerek)
  - 6 yeni sensör türü: Cesium, Fluxgate, Resistivity, EM, Proton ELIC, Bartington

- **🔄 CI Pipeline** — Tek komutla test+build:
  - `npm run ci` — tüm testler + build
  - `npm run ci:fast` — sadece JS test + build
  - `npm run ci:full` — her şey (installer dahil)
  - Cross-platform: `ci.js` (Node.js), `ci.ps1` (PowerShell), `ci.sh` (Bash)

- **🤖 DTA Rehber Güncellemesi** — Derin Tarama Asistanı ekran kılavuzu yenilendi:
  - Tüm yeni özellikler (renklendirme, kesit, X-ray, kısayollar)
  - Panel düzeni ve konum haritası
  - Yorumlama kılavuzu (iyi/kötü örnekler)

### 🐛 Düzeltmeler

- **🎯 Koordinat Hizalama (kritik)** — CSV harita boyutu ile resim boyutu artık uyuşuyor:
  - `/1e7` magic number kaldırıldı → yapı tespitleri artık doğru konumda
  - `imageToCsv()` transformu eklendi
  - QualityCheck skoru auto modda 100'de sabitlendi

- **🖼️ PNG/JPEG Dışa Aktarma** — Base64 binary decode düzeltildi

- **📍 İpucu Harita Dışı Taşıma** — 7 dosyada clamp eklendi:
  - `hintEngine.js`, `tunnel.js`, `chamber.js`, `metal.js`, `shaft.js`, `water.js`
  - Normalize 0-1 aralığı dışında kalan koordinatlar artık harita sınırına kıstırılıyor

- **🎯 Kesit Düzeltildi** — Artık tüm sahneyi kesiyor:
  - Sadece zemin+grid kesilmiyor → yapılar, etiketler, grid hepsi kesiliyor
  - `structureGroup` traversal ile clip plane uygulanıyor
  - Başlangıçta boş sahne sorunu giderildi

- **📷 Kamera Senkron Kontrolü** — Kilitle/sıfırla (L kısayolu)

- **📍 İpucu Konumları** — Canvas transform + object-fit uyumsuzluğu giderildi

---

## 0.1.79 — 27 Ağustos 2026

### ✨ Yeni Özellikler

- **📷 Kamera Senkron Kontrolü** — Karşılaştırma modunda kamera kilitleme, sıfırlama ve canlı bilgi gösterimi
  - 🔒 Kamera Kilitle — Orbit/zoom/devirme hareketini dondurur (L kısayolu)
  - ↩️ Sıfırla — Kayıtlı başlangıç pozisyonuna yumuşak animasyonla döner
  - Canlı bilgi — Anlık pozisyon/zoom/kilit durumu panelde gösterilir

### 🐛 Düzeltmeler

- **SDC modülü oluşturuldu** — `sdc_reader_mod.rs` + `sdc_model.rs`: `sniffDecimalIn` (ondalık ayracı algılama), 60+ field name haritalama, çoklu sensör formatı (SGS-01, Proton, Bartington, GSSI)
- **Rust test hataları düzeltildi** — `DecisionReport`, `MetalDecision` export eklendi
- **sniffDecimal_in düzeltildi** — Token yapısına göre ondalık/binlik ayrımı
- **is_header_line düzeltildi** — Boş satır ve yorum satırları artık başlık olarak algılanmıyor

---

## 0.1.78 — 27 Ağustos 2026

### 🐛 Düzeltmeler

- **Harita karşılaştırma düzeltildi** — Clip plane artık her karede kamera matrisine göre güncelleniyor (screen-space clip plane)
- **Field name uyumsuzluğu giderildi** — Rust camelCase ve snake_case her ikisi de destekleniyor
- **Memory leak düzeltildi** — Slider event listener'ları temizleniyor
- **preRender hook sistemi eklendi** — Dairesel bağımlılık olmadan modüllerin her kare öncesi çalışmasını sağlayan mekanizma

---

## 0.1.77 — 27 Ağustos 2026

### ✨ Yeni Özellikler

- **🌙 Karanlık / ☀️ Aydınlık Tema Desteği** — Tek tıkla tema geçişi
  - Otomatik algılama — İlk yüklemede Windows tema tercihini okur
  - Kayıt — Kullanıcı tercihi localStorage'a kaydedilir
  - Canlı geçiş — Anında tema değişimi
  - Duyarlı tasarım — Tüm paneller her iki temada da okunabilir

### 🐛 Düzeltmeler

- **Rapor dışa aktarma düzeltildi** — `extractStats` içindeki özellik çakışması giderildi (`[object Object]` hatası)
- **Rapor footer sürümü güncellendi**

---

## 0.1.76 — 26 Ağustos 2026

### ✨ Yeni Özellikler

- **Harita Karşılaştırma Modu** — Yan yana ve slider ile iki harita karşılaştırma
  - Senkronize kamera kontrolü
  - Split çizgi ekranda sabit (screen-space clip)

### ⚡ İyileştirmeler

- **Marks-glow animasyonu** — CSS filter yerine opacity tabanlı hale getirildi (GPU dostu)
- **Panel optimizasyonu** — Unified panel güncellendi

---

## 0.1.75 — 26 Ağustos 2026

### ✨ Yeni Özellikler

- **📋 PDF/PNG Dışa Aktarma** — Tek tıkla profesyonel saha raporu
  - 3D sahne görüntüsü + yapı listesi + öncelik sırası + metal tespitleri
  - Tauri native save dialog ile kaydetme
- **🤖 VotexProb Faz B Entegrasyonu** — ML sonuçları rapor güvenilirlik skorlarıyla harmanlanıyor (%60 legacy + %40 VPE)
- **📍 3D Rota Planlama** — Çoklu nokta mesafe ölçümü, eğim profili, yükseklik farkı, JSON dışa aktarma
- **📊 Magnetik Anomali Rapor Kartları** — Her metal anomalisi için detaylı kart
- **🔢 Ardışık Numaralandırma** — Tespitler artık 1, 2, 3... olarak sıralanıyor
- **⛏️ Metal Analiz Fonksiyonu** — Rust backend'de `analyze_metal()` ile tam analiz raporu

### ⚡ İyileştirmeler

- **3D Sahne Performansı** — Render-on-demand döngüsü, gölge, ACES tone mapping, RoomEnvironment
- **Yatay Kesit (Clipping Plane)** — Yüksekliği ayarlanabilir kesit modu + X-Ray/Fresnel görünümü
- **Klavye Kısayolları** — X (X-Ray), K (Kesit), ↑/↓ (Kesit yüksekliği)
- **Zemin Dokusu** — Mipmap ve anizotropik filtreleme ile uzak plan titreşimi giderildi
- **Etiket Görünürlüğü** — Zemin arkasında gizleme ve mesafeye göre soluklaşma
- **FPS Tabanlı Otomatik Kalite** — Entegre GPU'larda piksel oranı ve gölge kalitesi otomatik ayar

---

## 0.1.74 — 25 Ağustos 2026

### ✨ Yeni Özellikler

- **3D Kesit Modu** — Yatay clipping plane ile yapıların iç kısımlarını görme
- **X-Ray / Fresnel Görünümü** — Yarı saydam hologram efektiyle yapıları aydınlatma
- **Klavye Kısayolları** — X, K, ↑/↓ ile hızlı kontrol
- **Zemin Derinlik Kontur Çizgileri** — Hafif shader dokunuşuyla topoğrafik detay
- **Dokümantasyon Portalı** — Broşür, teknik özet, mimari diyagram, performans raporu

### ⚡ İyileştirmeler

- **Performans Benchmark** — Boşta CPU %0, medyan 142 FPS, kesit modu %30 daha hızlı
- **Adaptif Kalite Sistemi** — FPS'e göre otomatik piksel oranı/gölge ayarı

---

## 0.1.73 — 24 Ağustos 2026

### 🐛 Düzeltmeler

- **Marks-glow animasyonu** — CSS filter yerine opacity tabanlı hale getirildi
- **Unified panel düzeltildi** — Dodan tempt sorunu giderildi

---

## 0.1.72 — 23 Ağustos 2026

### ⚡ İyileştirmeler

- **CPU Kullanım Optimizasyonu** — Vite watcher'a ağır klasörler hariç tutuldu
- **ECG Animasyon Döngüsü** — Boşta CPU tüketimi azaltıldı

---

## 0.1.71 — 22 Ağustos 2026

### ✨ Yeni Özellikler

- İlk NSIS kurulum paketi
- Temel 3D manyetik harita görüntüleme
- Oda/tünel/metal tespiti
- Analiz raporu paneli

---

## 0.1.70 — Ağustos 2026

### ✨ Yeni Özellikler

- **Zemin Dokusu İşleme** — Manyetik harita verisinden otomatik zemin dokusu oluşturma
- **3D Yapı Oluşturucu** — Oda, tünel, metal, su ve kuyu yapıları için bağımsız builder modülleri
- **Çoklu Harita Desteği** — GÖRÜNTÜ, CSV, HİBRİT ve SİSTEM modları
- **Tahmini Derinlik** — Yapılara DTAipuçları ile derinlik tahmini

### ⚡ İyileştirmeler

- **Render-on-demand** — Boşta kare çizimi durduruldu, yalnızca etkileşimde çiziliyor

---

## 0.1.60 — Ağustos 2026

### ✨ Yeni Özellikler

- **Proton ELIC Entegrasyonu** — Proton cihazı ilemanyetik tarama verisi okuma
- **DTA Köprüsü** — Derin Tarama Asistanı ile localhost üzerinden iletişim
- **Sentetik Veri Üretimi** — Demo/test amaçlı otomatik manyetik veri üretimi

### ⚡ İyileştirmeler

- **Analiz Altyapısı** — Zemin analizi, yapı tespiti, güvenilirlik hesaplama altyapısı kuruldu

---

## 0.1.50 — Temmuz 2026

### ✨ Yeni Özellikler

- **İlk Çalışan Sürüm** — Temel manyetik anomali analiz uygulaması
- **Harita Yükleme** — PNG/JPG manyetik harita görsellerini yükleme
- **Manyetik Yoğunluk Haritası** — Renk kodlu zemin dokusu oluşturma
- **Basit 3D Görüntüleme** — Three.js ile temel sahne kurulumu
- **Çekim Tipleri** — Dik çekim, yan çekim, plan haritası
- **Hedef Tipleri** — Otomatik, kuyu, oda, metal
- **Parametreler** — Min güven eşiği, derinlik aralığı, hassasiyet
- **Temel UI** — Sol kontrol paneli, orta 3D sahne, sağ analiz paneli

---

## Teknik Notlar

### Sürüm Numaralandırma
- **Birinci basamak (0)** — Major sürüm (henüz 1.0'a ulaşmadı)
- **İkinci basamak (1)** — Minor sürüm (yeni özellikler)
- **Üçüncü basamak (50-80)** — Patch sürüm (düzeltmeler ve iyileştirmeler)

### Derleme
- **NSIS Installer**: `npm run build:installer`
- **CI Pipeline**: `npm run ci` (JS test + Rust test + build)
- **Hızlı Test**: `npm run test:js`

### Platform
- **Windows x64** — NSIS kurulum paketi
- **Teknoloji** — Tauri 2.x + Rust + Three.js + Vite
