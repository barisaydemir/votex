# 40 satır sınırı + "Tümünü göster" — gerçek sayfada ölçüm

Koşum: `node scripts/rowLimitPanelProbe.mjs` · 2026-12-11T15:01:41.369Z
Ortam: http://localhost:1420/ Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000
Yol: GERÇEK uygulama sayfası → CANLI 3D → `__VOTEX_TEST_FEED__` → `__votexTestSetAnalysis` (panel GERÇEK `rebuildLiveRows` + `renderAnalysis`) → `Input.dispatchMouseEvent` ile GERÇEK fare tıklaması

## Gözlemlenen kanıt

| adım | satır | gizli | düğme | çubuk görünür |
|---|---:|---:|---|---|
| 45 tespit (başlangıç) | 40 | 5 | Tümünü göster (5 gizli) | true |
| düğmeye gerçek tıklama | 45 | 0 | İlk 40 satırı göster | true |
| geri dönüş tıklaması | 40 | 5 | Tümünü göster (5 gizli) | true |

- Alt bilgi: `45 satır · 45 tespit · 5 satır gizli · öncelik: onaylı → ayak izi → tazelik (45 satırın 5'i)`
- Tıklanan gizli satır: `45 · METAL · 0.8 × 0.8 m · 2.4 m derinlik · metal · %80 güven`
- Seçim: `[44]` · active satır: `45 · METAL · 0.8 × 0.8 m · 2.4 m derinlik · metal · %80 güven`
- Seçim göstergesi: zemin `rgba(62, 220, 140, 0.14)` · gölge `rgb(62, 220, 140) 2px 0px 0px 0px inset`
- Geri dönüşte gizli satır DOM'da: **YOK** (40 satır)

## Yerleşim (px)

| ölçüm | sınırlı | tümü açık | dar 380 px |
|---|---|---|---|
| kart (fold) | y 300.2 · h 1235.2 | y -93.8 · h 1321.2 | y -111.8 · h 1260.5 |
| liste | y 440.7 · h 688.1 · 290/290 | y 46.7 · h 774.1 · 290/290 | y 28.7 · h 688.1 · 359/359 |
| çubuk | y 1139.2 · 289.6×32 | y 831.2 · 289.6×32 | y 727.2 · 358.8×32 |
| düğme | y 1139.2 · 116.2×32 | y 831.2 · 93.6×32 | y 727.2 · 116.2×32 |
| kart yatay (client/scroll) | 309/309 | 309/309 | 378/378 |
| kaydırılan kap | {"id":"panel-intel","cls":"panel panel-intel glass","clientH":926,"scrollH":1849,"overflowY":"auto"} | {"id":"panel-intel","cls":"panel panel-intel glass","clientH":926,"scrollH":1935,"overflowY":"auto"} | {"id":"panel-intel","cls":"panel panel-intel glass","clientH":926,"scrollH":1875,"overflowY":"auto"} |
| tam 40 tespit: çubuk | hidden=true · display=none | — | — |

## Kontroller

- ✓ 45 tespit → liste 40 satır — 40 satır
- ✓ gizli sayı 5 ve alt bilgi yazar — 45 satır · 45 tespit · 5 satır gizli · öncelik: onaylı → ayak izi → tazelik (45 satırın 5'i)
- ✓ gizli çubuğu GÖRÜNÜR — {"x":1173.2,"y":1139.2,"width":289.6,"height":32,"hidden":false,"display":"flex","visible":true}
- ✓ düğme gizli sayısını yazar — Tümünü göster (5 gizli)
- ✓ çubuk kartın İÇİNDE — {"x":1173.2,"y":1139.2,"width":289.6,"height":32,"hidden":false,"display":"flex","visible":true} ⊂ {"x":1162.6,"y":300.2,"width":310.8,"height":1235.2,"hidden":false,"display":"block","visible":true,"clientW":309,"scrollW":309,"clientH":1233,"scrollH":1233}
- ✓ çubuk listeden SONRA, üst üste binmiyor — çubuk y=1139.2 · liste alt=1128.8
- ✓ düğme çubuğun içinde — {"x":1173.2,"y":1139.2,"width":116.2,"height":32,"hidden":false,"display":"block","visible":true,"text":"Tümünü göster (5 gizli)","disabled":false}
- ✓ düğme tıklaması listeyi 45 satıra çıkardı — 45 satır
- ✓ tümü açıkken gizli 0 — 0
- ✓ düğme 'İlk 40 satırı göster' oldu — İlk 40 satırı göster
- ✓ 45 satırın hepsi DOM'da ve 45. satır yeni — 45 satır
- ✓ satırlarda yatay kırpılma yok — 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
- ✓ liste kartın İÇİNDE — {"x":1173.2,"y":46.7,"width":289.6,"height":774.1,"hidden":false,"display":"block","visible":true,"clientW":290,"scrollW":290,"clientH":774,"scrollH":774,"overflowY":"visible","count":45} ⊂ {"x":1162.6,"y":-93.8,"width":310.8,"height":1321.2,"hidden":false,"display":"block","visible":true,"clientW":309,"scrollW":309,"clientH":1319,"scrollH":1319}
- ✓ çubuk açıkken de kartın içinde — {"x":1173.2,"y":831.2,"width":289.6,"height":32,"hidden":false,"display":"flex","visible":true}
- ✓ liste yatay taşmıyor — 290 / 290
- ✓ gizli satıra gerçek fare tıklaması SEÇTİ — [{"text":"45 · METAL · 0.8 × 0.8 m · 2.4 m derinlik · metal · %80 güven","bg":"rgba(62, 220, 140, 0.14)","boxShadow":"rgb(62, 220, 140) 2px 0px 0px 0px inset","rect":{"x":1190,"y":760.7,"width":272.8,"height":17.2,"hidden":false,"display":"list-item","visible":true}}]
- ✓ seçim tespit indeksi 44 (45. satır) — [44]
- ✓ seçilen satırın metni tıklanan satırla AYNI — "45 · METAL · 0.8 × 0.8 m · 2.4 m derinlik · metal · %80 güven" ↔ "45 · METAL · 0.8 × 0.8 m · 2.4 m derinlik · metal · %80 güven"
- ✓ seçim GÖSTERGESİ o satırda (yeşil zemin/çerçeve) — rgba(62, 220, 140, 0.14) · rgb(62, 220, 140) 2px 0px 0px 0px inset
- ✓ geri dönüş listeyi 40 satıra indirdi — 40 satır
- ✓ gizli sayı geri geldi (5) — 5
- ✓ önceden seçilen gizli satır artık DOM'da DEĞİL — 40 satır
- ✓ dar 380 px: çubuk ve düğme kartın içinde — çubuk {"x":1173.2,"y":727.2,"width":358.8,"height":32,"hidden":false,"display":"flex","visible":true} · düğme {"x":1173.2,"y":727.2,"width":116.2,"height":32,"hidden":false,"display":"block","visible":true,"text":"Tümünü göster (5 gizli)","disabled":false}
- ✓ dar 380 px: liste yatay taşmıyor — 359 / 359
- ✓ uzun liste kartı yatay taşmıyor — 309 / 309
- ✓ uzun liste KAYDIRILARAK okunuyor (kart kırpılmıyor) — {"id":"panel-intel","cls":"panel panel-intel glass","clientH":926,"scrollH":1935,"overflowY":"auto"}
- ✓ 40 tespitte çubuk GERÇEKTEN gizli (display none) — {"x":0,"y":0,"width":0,"height":0,"hidden":true,"display":"none","visible":false}
- ✓ 40 tespitte düğme gizli ve satır sayısı 40 — düğme hidden=true · 40 satır
- ✓ sayfada yakalanan hata yok — 

## Ekran

- Sınırlı (40 satır): `reports/canli-bina/satir-siniri-kapali.png`
- Tümünü göster (45 satır): `reports/canli-bina/satir-siniri-tumu.png`
- Gizli satır seçili: `reports/canli-bina/satir-siniri-secili.png`
- Geri dönüş (40 satır): `reports/canli-bina/satir-siniri-geri.png`
- Dar 380 px: `reports/canli-bina/satir-siniri-dar.png`
- Tam 40 tespit (çubuk gizli): `reports/canli-bina/satir-siniri-tam40.png`

## Sınırlar

- Girdi SENTETİKTİR: 45 tespit `__VOTEX_TEST_FEED__` kapısından girer (üretimde kapalı). Satır, sınır, seçim ve yerleşim üretim kodudur.
- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.
- Sayfa hatası: yok
