# K4 — SAHA KERTERİZ ŞERİDİ: yatay tablet (1280×800) yerleşimi

Tarih: 2026-11-07 · gerçek Chromium (kendi penceresi) · `?saha=1` · kayıt
`cihaz-ble-20261106-142525-104.bin` (184 672 bayt) · ölçüm betiği:
`npm run test:e2e:field-bearing -- --viewport=1280x800 --out=…`

Aynı kayıt, aynı iki aşamalı yol (konum kapısı reddi → üretim sıra ızgarası;
4 491 nokta / 67×68 hücre) ve aynı üretim kodu. Ham rapor:
`reports/saha-kerteriz/yatay-1280x800.md` · dikey rapor:
`reports/saha-kerteriz/latest.md`.

## Ölçülen (iki görünüm yan yana)

| ölçüm | 1024×768 (dikey) | **1280×800 (yatay)** |
|---|---|---|
| saha işareti | `body[data-saha=1]` · href `?saha=1` | `body[data-saha=1]` · href `?saha=1` · 1280×800 |
| şerit seçimden önce | kapalı (`hidden`, `display:none`) | kapalı (`hidden`, `display:none`) |
| analiz satırı | 3 satır | 3 satır |
| menzil + kerteriz taşıyan | 3/3 | 3/3 |
| karta dokun | şerit açıldı (`display:flex`) | şerit açıldı (`display:flex`) |
| şerit metni | `18,8 m · 203° · veri çerçevesi` | `18,8 m · 203° · veri çerçevesi` |
| ok açısı (inline) | **203,4°** (yazı 203°) | **203,4°** (yazı 203°) |
| ok açısı (DOM matrisi) | 203,4° | 203,4° |
| şerit alt kenarı | 230,9 px | **225,9 px** |
| tuval üst kenarı (şeritten sonra) | 235,8 px | **230,8 px** |
| tuval üst kenarı (önce) | 199,5 px | **184,8 px** |
| tuval aşağı kaydı | 36,3 px | **46,0 px** |
| şerit ↔ tuval boşluğu | **4,9 px** | **4,9 px** |
| **örtme** | yok (`şerit alt ≤ tuval üst`) | **yok** (`225,9 ≤ 230,8`) |
| **yatay taşma** | 0 px | **0 px** |
| `pointer-events` | none | **none** |
| ikinci kart | `33,1 m · 252°` · ok **251,9°** | `33,1 m · 252°` · ok **251,9°** |
| iki dokunuş arası ok döndü | 203,4° → 251,9° | **203,4° → 251,9°** |
| kamera dönüşü (ok değişmedi) | 251,9° → 251,9° | **251,9° → 251,9°** |
| çoklu seçimde şerit | kapandı (2 seçili) | **kapandı (2 seçili)** |
| aynı karta ikinci dokunuş | şerit korunuyor | **şerit korunuyor** |

**Hüküm: 24 kontrolün 23'ü ölçüldü, 1'i ölçülemedi (oynatma yolu — konum kapısı
reddi), çıkış kodu 0.** Yatayda örtme yok, taşma yok, ok kerterizi doğru gösteriyor.

## Sınır

- Ölçüm **Chromium 1280×800** penceresinde; gerçek tablet tarayıcısı/dokunmatik
  olayları ve cihazın kendi pixel-ratio'su bu ölçümün dışındadır.
- Konum kapısı bu kayıtta çifti reddettiği için harita **üretim sıra
  ızgarasından** kuruldu (4 491 nokta); şerit/ok kuralı konum kaynağından
  bağımsızdır ve metin tespitin kendi menzil satırıdır.
- Şeridin piksel kutusu (genişlik × yükseklik) bu koşumda rapora yazılmadı:
  koşucu `info` alanını görünüm başına saklıyor (`info.viewports["1280px"]`),
  biçimlendirici ise üst düzey `info`yu okuyor — kutu ölçüsü bu yüzden boş.
  Örtme/taşma hükmü bu alandan değil, ölçülen dikdörtgenlerden
  (`strip.bottom`, `viewer.top`, `scrollWidth − clientWidth`) geliyor.
