# Yön + mesafe (metre) — cihaz ile hedef arası: yöntem ve sınırlar

Tarih: 1 Kasım 2026 · Durum: karar modülü + CSV bağlantısı uygulandı; hibrit/canlı
için gereken prob konumu henüz ölçülmüyor (aşağıda gerekçeli).

## Soru

Üç yüzeyde de (CANLI 3D · CSV VERİ · HİBRİT) "hedef bana kaç metre, hangi yönde?"
okunmalı.

## Ölçülmüş gerçekler (bu depoda kanıtlı)

| kaynak | ölçüm | sonuç |
|---|---|---|
| cihaz akışı `#2/#3` | \|çift\| CV %1,5–7 · salınım 3,97–18,05 m (`ui/device/positionSource.js`) | **konum değil**, yerçekimi bileşenleri |
| cihaz akışı `#4–#6` | \|ort\|/SD 0,029–0,14 (`ui/live/heading.js` kapısı) | pusula alanı yok → **baş (yaw) çıkmaz** |
| küre taraması `em3dik.dat` | 16 386 yön · \|(X,Y,Z)\| her satırda tam 300 | X/Y/Z **birim yöndür** → **mesafe çıkmaz** |
| küre tepe/çukur | 327°/−42° · 167°/−25° (kontrast/gürültü 2,9× · 2,4×) | yön var, **konum yok** |

Yani "cihazın bulunduğu yer" bu cihazın ham akışında **yok**; metre ancak iki
kanıtlı yol varsa yazılabilir:

1. koordinatlar ölçülmüş bir birimde ise (`hybrid/csvUnits`: m · cm · mm), veya
2. 1 m kaydırma kalibrasyonu koşulduysa (`device/positionCalibration`:
   `unitsPerMetre`, X/Y sütunları).

## En uygun yöntem (tek kural)

`ui/hybrid/targetRange.js`:

```
menzil = √(Δx² + Δy²)          kerteriz = atan2(Δy, Δx)
```

- **Metre yalnız birim kanıtlıyken** yazılır (`rangeBetween`). Birim kanıtsızsa
  menzil ham birimde ("birim") yazılır ve metin bunu söyler — **uydurma metre yok**.
- Kerteriz 0° = +x (haritada sağ), 90° = +y (haritada aşağı) — harita/cetvel
  diliyle aynı; etiket `veri çerçevesi` der, **kuzey iddiası yoktur**.
- Çakışan noktada **yön tanımsızdır** (açı uydurulmaz).
- `nearestTarget` yalnız ölçülen menzile göre sıralar; eşik/sınıf uydurmaz,
  ölçülemeyen hedefi sayar (`skipped`) ve sessizce düşürmez.

Bu yüzden `#2/#3`ten açı, küre taramasından mesafe **türetilmez**; mevcut
kapılar (`positionSource`, `heading`, `directionFinding`) yerinde kalır.

## Yapılan iki kalibrasyon ne veriyor? (kanıtlı)

| kalibrasyon | ölçülen sonuç | ne VERİR | ne VERMEZ |
|---|---|---|---|
| **1 m kaydırma** (`device/positionCalibration`) | `unitsPerMetre = \|Δ\| / 1 m`, eksen başına ayrı (modül testi: X 1 250 · Y 1 180 birim/m); kapılar: tepki ≥ 5× gürültü (MAD), X/Y adayları **farklı** ve karşı kaydırmada oynamamalı | **ölçek**: cihazın kendi sayacı → metre. `panel.positionCalibration` koşu sonunda bir kez yazılır | yön, kuzey, konumun kendisi; kaydırma 1 m değilse ölçek yanlış |
| **mıknatıs** (`device/magCalibration`, arşiv 10 kayıt) | 4/10 kalibre edildi · 4/10 gerekmedi · 2/10 çevirme kanıtı yetersiz (180° · 240° kapsama) → \|B\| CV medyanı **%5,2 → %2,7**; `#7/#8/#9` alan taşıyor, `#4/#5/#6` (anomali) 0/10 | **büyüklük** güvenilir: hard/soft-iron düzeltmesi \|B\|'yi düzleştirir | **baş (yaw)**: kanalda DC yok (\|ort\|/SD 0,029–0,14), kuzey referansı gelmiyor — `ui/live/heading.js` kapısı kapalı kalır |

**Yeni bağlantı (bu tur):** `targetRange` artık kalibrasyon ölçeğini okuyor —
`calibrationScale(panel.positionCalibration)` → `{x, y}` ve `rangeBetween` Δx/Δy'yi
**ayrı ayrı** metreye çevirip `hypot` alıyor (`scaleSource: "calibration"`).
Tek çarpanlı çeviri eğik menzili bozuyordu: 3 m X + 4 m Y, tek çarpanla 4,82 m
çıkardı; eksen başına 5,00 m. Birim kanıtı varsa birim kazanır (kalibrasyon
ikinci sırada), ikisi de yoksa metin yine "birim" der.

**Sıradaki tek adım:** panelin `panel.positionCalibration`ı bu üç yüzeye
`scale` olarak geçmesi (ölçek hazır, taşıyan yok).

## Yüzey durumu

| yüzey | menzil | yön | durum |
|---|---|---|---|
| CSV VERİ → yapı detayı | tarama orijini → yapı, birim kanıtlıysa m | aynı noktalardan `atan2` | **uygulandı**: `renderCsvStructInfo` "Tarama orijinine göre: 12,4 m · 37° · veri çerçevesi" satırı; panel kendi `hypot`/`atan2`'sini yazmaz |
| HİBRİT obje satırı | satırın ölçülmüş tarama konumu (`scanX/scanY`) → prob | aynı | **modül hazır, bağlantı yok**: panel prob noktasını geçmiyor; prob = son ölçüm noktası geçilince `targetRange` satıra yazılacak |
| CANLI 3D kartı | — | baş kapısı kapalı (pusula alanı yok) | **sayı yok**: bu cihazın akışı hedef yönü/mesafesi taşımıyor; kart sebebi yazıyor |

## Ölçüm (bu tur)

- `ui/hybrid/__tests__/targetRange.test.js` — **17 test** (kadranlar · 0..360 ·
  çakışma · m/cm/mm · kanıtsız birimde metre iddiası yok · Türkçe ondalık ·
  en yakın seçimi · ölçülemeyen sayımı · prob üstündeki hedef elenmesi).
- Birlikte koşan ilgili dosyalar: `targetRange` + `csvDirectionWiring` +
  `objectSummary` → **3 dosya / 80 test geçti** (`TEST_EXIT=0`).
- `npm run build` temiz (`BUILD_EXIT=0`).

## Sınırlar (dürüstçe)

- Etiket (yer gerçeği) yok: yazılan menzil **iki ölçülmüş nokta arasındaki
  geometridir**, "hedef gerçekten orada" iddiası değildir.
- CSV'de referans **tarama orijinidir** (0,0), cihazın o anki konumu değil:
  CSV koordinat uzayı cihazın nerede durduğunu taşımıyor.
- Kerteriz pusula kuzeyine çevrilmez; kuzey için ayrı yönelim ölçümü gerekir.
- Birim kanıtsız CSV'de satır "birim" yazar; metre görünene kadar operatör
  birim seçmelidir (`#csv-unit`).
