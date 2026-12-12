# 40/41 satır sınırı — GERÇEK analiz motoru + görsel yerleşim

Koşum: `node scripts/rowLimitRealEngineProbe.mjs` · 2026-12-11T16:00:37.222Z
Ortam: http://localhost:1420/ Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000
Yol: GERÇEK uygulama sayfası → CANLI 3D → `__votexTestFeedPoints` (panelin gerçek `readPoints` seam'i) → uygulama turu `drawSurface` → `#btn-live-analyze` GERÇEK fare tıklaması → `analyzeLiveCells` (HİBRİT motoru) → `rebuildLiveRows`

## Gözlemlenen kanıt

| adım | yama | tespit | satır | gizli | düğme | çubuk görünür |
|---|---:|---:|---:|---:|---|---|
| 40 hedefi | 40 | 40 | 40 | 0 | Tümünü göster | false |
| 41 hedefi | 41 | 41 | 40 | 1 | Tümünü göster (1 gizli) | true |
| tümünü göster | 41 | 41 | 41 | 0 | İlk 40 satırı göster | true |

- 40 alt bilgi: `40 satır · 40 tespit`
- 41 alt bilgi: `41 satır · 41 tespit · 1 satır gizli · öncelik: onaylı → ayak izi → tazelik (41 satırın 1'i)`
- 41. satıra gerçek tıklama: seçim `[40]` · metin `41 · BOŞLUK · 1.5 × 0.3 m · 5.3 birim derinlik · kanıt 3 hücre · konum x 11.1 · y 10.6 m · yakalandı 18:59:55 · obje x 11,1 · y 10,6 birim ·`

## Görsel yerleşim (px)

| ölçüm | 40 tespit (üst) | 40 tespit (sona kaydırılmış) | 41 tespit | tümü (41 satır) |
|---|---|---|---|---|
| panel/kap clientH | 926 | 926 | 926 | 926 |
| panel/kap scrollH | 2844 | 2844 | 2886 | 2928 |
| panel scrollTop | 0 | 1918 | 1918 | 1528 |
| liste client/scroll (dikey) | 1679/1679 | 1679/1679 | 1679/1679 | 1721/1721 |
| liste client/scroll (yatay) | 290/290 | 290/290 | 290/290 | 290/290 |
| kart y | 300.2 · h 2210 | -1712.8 · h 2210 | -1617.8 · h 2252.4 | -1322.8 · h 2294.4 |
| çubuk | hidden true | — | 289.6×32 | 289.6×32 |
| son satır kutusu | {"top":2078.1,"bottom":2120.1,"height":42} | {"top":65.1,"bottom":107.1,"height":42} | {"top":160.1,"bottom":202.1,"height":42} | {"top":497.1,"bottom":539.1,"height":42} |

- 40 satır TEK EKRANA SIĞMIYOR (satır başına ~42 px, kart 2210 px, panel görünür alanı 926 px). Liste İÇİNDE kırpma yok (liste 1679/1679); tüm 40 satıra panel kaydırmasıyla ulaşılıyor ve son satır kaydırınca panelin görünür alanında TAM görünüyor.

## Kontroller

- ✓ 40 hedefi GERÇEK motorda tam 40 tespit/40 satır — 40 tespit · 40 satır · 40 yama
- ✓ 40 tespit → TAM 40 satır, gizli 0 — {"rows":40,"hidden":0,"total":40,"selected":[],"detections":40,"pass":2}
- ✓ 40 tespitte çubuk gizli (display none) — {"x":0,"y":0,"width":0,"height":0,"hidden":true,"display":"none","visible":false}
- ✓ 40 tespitte alt bilgi 'gizli' demez — 40 satır · 40 tespit
- ✓ 41 hedefi GERÇEK motorda tam 41 tespit — 41 tespit · 41 satır · 41 yama
- ✓ 41 tespit → 40 satır, gizli 1 — {"rows":40,"hidden":1,"total":41,"selected":[],"detections":41,"pass":2}
- ✓ 41'de çubuk GÖRÜNÜR ve düğme 1 gizli yazar — {"x":1173.2,"y":212.5,"width":289.6,"height":32,"hidden":false,"display":"flex","visible":true} · "Tümünü göster (1 gizli)"
- ✓ 41'de alt bilgi 41'in 1'i der — 41 satır · 41 tespit · 1 satır gizli · öncelik: onaylı → ayak izi → tazelik (41 satırın 1'i)
- ✓ 41. satır sınırlıyken DOM'da YOK — 40 satır · tümü 41
- ✓ düğme 41 satırın hepsini DOM'a koydu — 41 satır · gizli 0
- ✓ düğme 'İlk 40 satırı göster' oldu — İlk 40 satırı göster
- ✓ 41. satıra gerçek tıklama SEÇTİ — [40]
- ✓ seçim indeksi 40 ve yeşil gösterge — [40] · rgba(62, 220, 140, 0.14)
- ✓ 40 satırın hepsi listeye sığıyor (liste iç kırpma yok) — 1679/1679
- ✓ 40 satır yatay kırpılmıyor — 290/290 · satır 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
- ✓ liste KARTIN İÇİNDE ve çubuk gizli — {"x":1162.6,"y":300.2,"width":310.8,"height":2210,"hidden":false,"display":"block","visible":true,"clientW":309,"scrollW":309,"clientH":2208,"scrollH":2208}
- ✓ kart panelin GENİŞLİĞİNE sığıyor (yatay kırpma yok) — kart x=1162.6 w=310.8 · panel x=1148 w=340
- ✓ kart panelin KAYDIRMA içeriğinde (yükseklik kaydırılıyor) — kart h=2210 · kap 926/2844
- ✓ uzun liste panelde KAYDIRIYOR (tüm satırlara ulaşılır) — 926/2844 · auto
- ✓ kaydırma gerçekten yapıldı (scrollTop > 0) — scrollTop 1918 · kap 926/2844
- ✓ son satır kaydırınca panelin görünür alanında TAM görünür — satır {"top":65.1,"bottom":107.1,"height":42} · kap {"id":"panel-intel","clientH":926,"scrollH":2844,"clientW":338,"scrollW":338,"scrollTop":1918,"x":1148,"width":340,"top":60,"bottom":988,"overflowY":"auto"}
- ✓ 40 satırda hiçbir satır yükseklik 0 değil — {"top":440.7,"bottom":482.7,"height":42}
- ✓ satırlar üst üste binmiyor (her satır öncekinin altında) — 440.7…2120.1
- ✓ çubuk son satırdan SONRA (üst üste binmiyor) — çubuk y=212.5 · liste alt=202.10000000000014
- ✓ sayfada yakalanan hata yok — 

## Ekran

- 40 satır — kart: `reports/canli-bina/gercek-motor-40.png` · ekran: `reports/canli-bina/gercek-motor-40-ekran.png`
- 40 satır — sona kaydırılmış ekran: `reports/canli-bina/gercek-motor-40-son-ekran.png`
- 41 tespit (çubuk görünür) — kart: `reports/canli-bina/gercek-motor-41.png` · ekran: `reports/canli-bina/gercek-motor-41-ekran.png`
- Tümünü göster (41 satır) — kart: `reports/canli-bina/gercek-motor-41-tumu.png` · ekran: `reports/canli-bina/gercek-motor-41-tumu-ekran.png`
- 41. satır seçili: `reports/canli-bina/gercek-motor-41-secili.png`

## Sınırlar

- Girdi SENTETİKTİR: ölçüm noktaları `__votexTestFeedPoints` (üretimde kapalı) ile verilir. Tespit, satır, sınır, seçim ve yerleşim ÜRETİM kodudur (`analyzeLiveCells` · `rebuildLiveRows` · `renderAnalysis`).
- Ölçüm sentetik analiz nesnesi KULLANMAZ: her tur motorun kendisi koşar (🔎 düğmesi gerçek fareyle tıklanır).
- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.
- Sayfa hatası: yok
