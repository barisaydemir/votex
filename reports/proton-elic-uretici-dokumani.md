# Proton ELIC (Assuva Savunma Sanayi) — cihaz kimliği + üretici dokümanı taraması

Tarih: 2026-10-29 · Amaç: 12 sütunlu BLE çerçevesinin ve renk skalasının
kaynağını **üreticinin kendi yayınından** doğrulayabilmek.

## 0. Elimizdeki cihaz (etiketten okundu)

| alan | değer |
|---|---|
| model | **PROTON ELIC RB-I M-2 IF** |
| seri no | **0706221** |
| sürüm | **V0.1** |
| menşe | Türkiye'de üretilmiştir · TSE «YERLİ ÜRETİM» · CE · FCC |
| belgeler | ISO 9001 / 14001 / 22000 / 45001 / 27001 / 10002 / OHSAS 18001 |
| üretici iletişim (etiket) | Assuva Dedektör, Esenyurt/İstanbul · `assuvadetector@gmail.com` |
| fiziksel kontroller | THERMAL / LASER / MAGNETIC düğmeleri · **LIDAR V3** · `THERMAL ↔ MAGNETIC` anahtarı · arka panel 64 pxs komut ekranı |

Yani **LB serisi değil, M serisi**: LB serisi (LB-2/4/8/16) çok sensörlü dizi,
M serisi tek ünite + arka komut ekranı olan model. Kullanılan resmî sayfa bu
yüzden LB-16 değil, M-2'dir (aşağıdaki 2. bölüm).

## 1. Internette NE VAR

| tür | nerede | ne veriyor |
|---|---|---|
| Üretici sitesi (ürün) | <https://www.assuva.net/proton-elic-rb-i-m-2> · <https://www.assuva.net/en/proton-elic-rb-i-m-2> | kısa tanım + özellik listesi |
| Üretici/bayi kataloğu (zengin) | <https://assuvadetector.com/products/underground-imaging/m-series/proton-elic-rb-i-m-2-if-s/> · <https://assuvadetector.com/products/underground-imaging/m-series/proton-elic-rb-i-m-4-professional/> | teslim kapsamı (User manual + CD), yazılım, **patent metni** (M-4), DAT/CVS çıktısı |
| Bayi sayfaları | assuvadedektor.com · trabzondedektor.com · Scribd (Alaknanda, Hindistan) | fiyat + aynı metnin kopyası |
| Videolar (tek "eğitim") | Assuva Dedektör Kayseri / assuvadetector Facebook + YouTube | düğme sırası, yazılım ekranı; metin yok |

**YOK olanlar (tarandı, bulunamadı):** kullanıcı kılavuzu PDF'i, BLE çerçeve
biçimi, sütun haritası, kalibrasyon prosedürü, eşik tablosu, yazılım API'si.
`site:assuva.net pdf|kılavuz|manuel` → yalnız ürün sayfaları. Kılavuz **fiziksel
teslimatta**: "Scope of delivery … **User manual** · **User CD** · 3D-Software"
→ yani doküman var, ama internet'te değil, kutudaki CD'de.

## 2. Üreticinin SÖYLEDİĞİ (bizim işimize dokunan kısımlar)

> "The magnetic sensor measures the DC **magnetic field strength at its
> location** … sends the data to the computer software via **BLUETOOTH with the
> direction it looks**." — M serisi sayfaları

> "**The colour equivalent is briefly reflected on the screen as (Metal red –
> Gap blue – Soil green).**" — LB/M sayfaları (TR: "metal objeler kırmızı,
> boşluk mavi, toprak yeşil")

> M-4 sayfası: "**Magnetic sensor: 3 axis** … The device magnetic sensor consists
> of three axes (X Y Z) … single-way (Z) axis scanning or (X,Y)" ·
> "Software presentation type: 3D&3D transfer with 4D **(DAT) CVS**"

> LB-16 sayfası: "JEO FAZ **16 adet** … aynı anda **16 farklı noktadaki** manyetik
> alan şiddeti" · "**termal ya da manyetik** seçmeli çalışır" · "4 satır, 16
> sütun, **64 piksel** termal, görüş açısı **60°**" · "ekran yenileme **0.2 sn**"

Üreticinin İngilizce tanıtım videosunun başlığı ise bizim model için net:
**"Proton Elic RB-1 M2 tumulus scanning with one axis magnetic sensor"**
(<https://www.facebook.com/assuvadedektorenglish/videos/proton-elic-rb-1-m2-tumulus-scanning-with-one-axis-magnetic-sensor-it-shows-cave/1559105575320232/>).

## 3. Kendi ölçümlerimizle ÇAKIŞAN / ÇAKIŞMAYAN

| bizim bulgu | üretici metni | sonuç |
|---|---|---|
| harita kırmızı = metal, mavi = boşluk, yeşil = toprak | birebir aynı cümle | **doğrulandı** |
| çerçevede yön bilgisi var | "with the direction it looks" | **doğrulandı** |
| 0,2 s yenileme (~5 Hz) | "screen refresh rate 0.2 sec" | **doğrulandı** |
| yazılım DAT/CSV dışa aktarır | "3D&3D transfer with 4D (DAT) CVS" | **doğrulandı** (legacy `.dat` yolu tutarlı) |
| `deviceProfile.js`: `#4/#5/#6 = bx/by/bz` (tek noktanın 3 ekseni) | **M-2 = one axis**; 3 eksen yalnız M-4'te. LB'de N ayrı nokta | **çelişiyor** — M-2'de üç eksenli vektör yok; #4–#6 büyük olasılıkla farklı kanallar (faz / lidar / termal / yön), tek probun X/Y/Z'si değil |
| renk skalasını süren değer = ? | hiçbir sayfada alan adı yok | **kanıt yok** — yalnız uyaranla ölçülür (`scripts/columnClaim.mjs`) |

## 4. Dokümanın SINIRI — kalibrasyon kaynağı olarak kullanılamaz

Özellik listeleri makine çevirisi ve kendi içinde tutarsız: "transducer pulse
width modulated rate **1953 khz**", "scan rate **0.2 nanosecond**", "internal
memory **2 CGB**", "software display colors **200 m / 276m**", "measuring range
**±150 Ut**", LB-2 için "magnetic sensor **Cesium vapor**" ile "her sensör baktığı
eksende" aynı sayfada. Sonuç:

- **Ölçek/birim (LSB → nT/µT)** bu metinden çıkarılamaz.
- **Sensör sayısı/ekseni** modele bağlı: M-2 = tek eksen, M-4 = 3 eksen,
  LB-2/4/8/16 = 2/4/8/16 nokta. Panel profili tek ("Proton ELIC") olduğu için
  hangi modelin bağlı olduğu **cihaz etiketinden** okunur (bizde: RB-I M-2 IF).
- **Eşik / renk bandı / kalibrasyon** yayınlanmamış → "kalibre edildi" iddiası
  üretici dokümanıyla desteklenemez.

## 5. Yapılacak

1. **Kutudaki "User manual" + "User CD"**'yi al: çerçeve/alan adları orada
   olabilir; sitede yok. Yoksa üreticiden (`assuvadetector@gmail.com`, etiketteki
   telefon) **V0.1 çerçeve dokümanı** istenir.
2. `npm run claim:column -- --stance … --magnet … --rotate …` ile renk skalasını
   süren sütun ölçülür (doküman bu soruyu cevaplamıyor).
3. Tek eksen gerçeği koda yansıtılmadan önce ölçüm: mıknatıs tek proba
   yaklaştırılırken hangi sütunun sıçradığı görülür → `bx/by/bz` rolü ancak o
   zaman doğrulanır/çürütülür.
