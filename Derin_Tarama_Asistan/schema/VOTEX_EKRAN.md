# VOTEX ekran tanımı — canlı 3D yorum kılavuzu

**VOTEX**, JSON dik çekimlerini ve 3D yapıları gösterir.

## Anlatım kuralı (zorunlu)
- Yanıtına TAM OLARAK şu cümleyle başla: "VOTEX ekranında yorum yaptım."
- Cihaz/profil adı anma: "Artemis", "Legacy 3D MAG", "Legacy3DMAG", "Legacy 3D", "MAG" deme; ekranı her zaman "VOTEX ekranı" diye an.
Bu akış Proton ELIC ekranını veya ELIC sensör/HUD verisini okumaz.
Kullanıcı “VOTEX ekranını yorumla” dediğinde `analyze_votex_screen` kullanılır.

## Pencere tanıma

- Başlıkta genelde: `VOTEX`, `Votex`, `Tactical Command`
- Config: `votex_window_title` (varsayılan `Votex`)

## Ekran düzeni (3 panel)

| Bölge | Ne |
|--------|-----|
| Sol OPS | Dosya, dik/yan çekim, hedef tipi, min güven, telemetri, 2D önizleme |
| Orta STAGE | 3D tactical view — colormap zemin + yapılar |
| Sağ INTEL | Doğrulama raporu: kabul/red, oda, şaft, tünel, metal sayıları + yapı listesi |

## Çekim tipi

- **Dik çekim:** plan haritası; X/Y yatay; derinlik sinyalden (~10 m)
- **Yan çekim:** kesit; görüntü üstü = yüzey, altı = derinlik (~3 m); X = hat mesafesi

## Renk (colormap / zemin)

VOTEX harita renkleri:

| Renk | Anlam |
|------|--------|
| Yeşil | Zemin sıfır |
| Mavi | Boşluk / oda / tünel adayı |
| Kırmızı | Metal / güçlü manyetik alan (boşluk içinde de olabilir) |
| Sarı / açık | Geçiş / fışkırma |
| İnce beyaz çizgi | Duvar / yapı ipucu (kesin değil) |

## 3D yapılar (okuma)

| Mesh | Anlam |
|------|--------|
| Şeffaf / tel kutu (oda) | Mavi boşluk → oda/mezar; yan çekimde mavi leke üstünde, ince kesit |
| Kemerli koridor | Tünel; üstü kemerli |
| Kırmızı-kahve blok | Manyetik alan / metal; `tünel içi` ise anomali koridorun içinde |
| Konum balonu + no | Yapı numarası (pin) |

## INTEL sayıları

- **Oda/Mezar** → mavi void odaları
- **Tünel** → koridor / bağlantı
- **Metal** → kırmızı alanlar (yapı değil; yapı içinde olabilir)
- **Şaft** → dikey kuyu (çoğunlukla dik çekim)

## Yorum kuralları

1. Önce çekim tipini oku (sol panel: DİK / YAN).
2. 3D’de mavi üstündeki odalar ile kırmızı metal/tünel ilişkisini söyle.
3. “Tünel içi” / “oda içi” metal → boşluk içi hedef hipotezi.
4. INTEL sayıları ile sahneyi çaprazla; çelişkide 3D + colormap esas.
5. İnce çizgi / glow = ipucu; kesin tespit deme.
6. Kısa saha dili; sonraki adım olarak VOTEX ekranında aynı ya da komşu adımı yeniden taramayı öner.

## DTA yönlendirme (`guide_votex`)

Eksik oda/tünel görülürse DTA `guide_votex` ile VOTEX’e müdahale eder:
- Köprü: `http://127.0.0.1:18765/guide`
- İpucu: `{kind, cx, cy, rx?, ry?, label?}` — konum 0–1 normalize
- VOTEX açık + en az bir 3D analiz yapılmış olmalı; sahne yeniden hesaplanır

## Dik çekim (JSON) modu

VOTEX'e JSON verisi yüklendiğinde ekran dik çekim (adım karesi) moduna geçer.

### Nasıl tanınır

- Sol panelde dik çekim kartı: adım sayısı, tespit/hedef listesi, kalibrasyon rozeti
- Sahnede adım şablonu: satır×sütun kare grid (ör. 6×3 = 6 satır 3 sütun)
- Kırmızı dolu blok = ölçülen tespit footprint'i (yalnız kendi ölçülen boyutu kadar)

### ADIM okuma

- Her adım bir KAREdir; numaralandırma varsayılan SAĞDAN SOLA (RTL)
- Adım seçilince yalnız o kare + o adımın objeleri/etiketleri görünür; diğer adımlar gizlenir
- "Temizle" tüm sahayı geri getirir; kareler arasındaki BÜYÜK boşluklar boş kalmalıdır (doldurma yok)

### DERİNLİK okuma

- Etiketlerde derinlik METRE olarak net yazar (üst–alt aralık, ör. 1.20–1.80 m)
- 1 m referans kazığı kalibrasyonu yapıldıysa değerler kalibre edilmiş proxy'dir; kesin ölçüm değildir

### GÜVEN okuma

- Her tespitte yüzde güven + durum etiketi: GÜÇLÜ / DİKKAT / NORMAL
- GÜÇLÜ → hedef çevresinde doğrulama taraması öner; NORMAL → tek başına kazı kararı verme

### LATERAL YANIT okuma (kritik)

- Komşu adımda görülen benzer sinyal = "lateral yanıt adayı": AYNI KAYNAKTAN gelme OLASILIĞI
- Ekranda: Kanıt görünümünde KESİKLİ MAVİ ince çizgi + uç işaretleri
- Bu çizgi fiziksel bağlantı veya birleşme kararı DEĞİLDİR; footprint boyutlarını büyütmez
- Derin hedeflerde komşu adım örtüşmesi FİZİKSEL olarak beklenebilir (yanıt alanı derinlikle genişler)
- Birleşik hedef = birkaç kanıttan birleşen fiziksel hedef adayı; kartta kanıt sayısı + yatay bağlantı yazar

### Yorum dili

1. Tüm değerleri proxy olarak sun; malzeme kimliği veya kesin teşhis verme.
2. Lateral çizgiyi "aynı hedef olabilir" diye anlat; "kesin birleşti" DEME.
3. Derinlik + güven + lateral adayları birlikte yorumla; çapraz tarama öner.

## Sayısal okuma (CANLI 3D) — renk yorumu değil, veri

Eski okuma yolu ekran görüntüsünden renk/leke yorumlamaktı. CANLI 3D'de cihaz
sayı üretir; kanıt SAYIDIR, renk yalnız gösterimdir. DTA'ya giden özet
(`votex_live3d`) bu yüzden ölçümün kendisini taşır:

| Ölçüm | Özet alanı | Anlamı |
|---|---|---|
| Konum | `frame`, `pose`, `detections[].xM/yM` | Ölçülen tarama uzayı (m); kapı reddettiyse konum yok |
| Bileşenler | kanal eşlemesi `bx/by/bz` | Ham manyetik bileşenler (nT) |
| Büyüklük | `detections[].magnetic`, hücre `magnetic` | `|B| = hipot(bx,by,bz)` (nT) |
| Taban | `field.median` | Robust medyan alan (nT) |
| Saçılma | `field.sigma` | Robust sigma (MAD tabanlı, nT) |
| Anomali | `detections[].anomaly` | `|B| − taban` (nT, işaretli) |
| z | `detections[].zScore` | `sapma / sigma` — TANIMLAYICI ölçü, eşik değil |
| Kademe | `detections[].tier` · `score` · `confidencePct` · `measuredRegion` | Uygulamanın kendi kademe kararı (onaylı/aday/gürültü) |
| Kademe eşiği | `analysis.sensitivity` | `confirmedZ`, `confirmedConf`, `minConfidence`, `minArea`, `seedZ`, `lowSeedZ` |
| Tepe | `field.min/max/peakAnomaly` | Ölçülen uç değerler ve en büyük sapma |
| Düşük alan | `field.lowThreshold/lowCells/lowShare` | `taban − k·sigma` altındaki hücreler (boşluk adayı) |
| Gürültü tabanı | `field.noiseFloor` | Durgun durakta ölçülen sigma (nT); varsa altındaki sapma bulgu değil |

Okuma kuralları:

- **Boşluk**: düşük alan bölgesi (eşik altı hücreler) + ölçülen ayak izi. "Oda
  var/boş" denmez; "boşluk adayı" denir.
- **Metal anomalisi**: yüksek `|B|` kümesi (pozitif sapma, yüksek z). Malzeme
  adı ve kesin derinlik verilmez; derinlik `depthKnown` ise "proxy" olarak
  söylenir.
- **İçinde metal**: boşluk ayak izinin içine düşen yüksek alan kümesi ayrı
  bulgu gibi anlatılmaz: "içinde metal anomalisi var".
- **Sayı söylenir**: "taban 41,3 nT, tepe 58,2 nT, sapma +16,9 nT, z 4,2".
  Ölçüm yoksa sayı uydurulmaz, "ölçülmedi" denir.
- **Kademe uydurulmaz**: sabit z bandı ("|z| > 6 belirgin" gibi) YOKTUR; onaylı/aday
  ayrımı `tier` ve `analysis.sensitivity` eşiklerinden okunur. `zScore` tanımlayıcıdır,
  tek başına eşik sayılmaz; `tier` gürültü ise bulgu diye sunulmaz.
