# Obje ağacı — gerçek sayfada ölçüm (canlı 3B + 3B radar)

Koşum: `node scripts/objectTreeRenderProbe.mjs` · 2026-12-11T13:09:43.690Z
Ortam: http://localhost:1420/ Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000
Yol: GERÇEK uygulama sayfası → CANLI 3D sekmesi → `__VOTEX_TEST_FEED__` kapısı → `__votexTestSetAnalysis` → panelin GERÇEK `rebuildLiveRows` + `renderAnalysis` yolu → `#live-structure-list` → GERÇEK ağaç `.click()` → 3B RADAR sekmesi → `state` + üretim `renderRadarObjectTree` → `#radar-object-tree`

## Ölçümler

| ölçüm | canlı 3B | 3B radar |
|---|---|---|
| varsayılan satır | 1 | 1 |
| varsayılan üye satırı | 0 | 0 |
| açık satır | 4 | 4 |
| açık üye satırı | 3 | 3 |
| ok | {"text":"▸1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit","merged":true,"member":false,"width":272.8,"height":49.2,"overflowX":0,"overflowY":0,"padLeft":0,"kids":"BUTTON:obj-tree-toggle","arrow":"▸","a | {"text":"▸1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit","merged":true,"member":false,"width":336.4,"height":35.2,"overflowX":0,"overflowY":0,"padLeft":0,"kids":"BUTTON:obj-tree-toggle","arrow":"▸","a |
| yatay taşma (px) | 0,0,0,0 | 0,0,0,0 |
| 40 satır | 40 | 40 |
| kaydırma (scrollH/clientH) | — | 671 / 190 (auto) |

Radar gizli satır notu: 5 satır gizli

## Dar panel (380 px) ve saha kart düzeni

| ölçüm | canlı dar | radar dar | saha kartı |
|---|---|---|---|
| kap genişliği (clientW) | 359 | 378 | şerit 378 |
| içerik genişliği (scrollW) | 359 | 378 | 1228 |
| satır yatay taşması | 0,0,0,0 | 0,0,0,0 | 0,0,0,0 |
| satır dikey taşması | 0,0,0,0 | 0,0,0,0 | 0,0,0,0 |
| üye girintisi (px) | 13.9,13.9,13.9 | 17.6,17.6,17.6 | 19.3,19.3,19.3 |
| ok boyutu (px) | {"w":13.3,"h":32} | {"w":13.1,"h":32} | {"w":17.8,"h":32} |
| kart genişliği | — | — | ilk 296 px |

Dar/kart ekran: `agac-canli-dar.png` · `agac-radar-dar.png` · `agac-canli-kart.png`

## Satır dökümü (canlı, açık)

- [gövde] ▾1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit
- [üye] 1.1 · OBJE · 1.2 × 1.2 m · 2.4 m derinlik · %80 güven
- [üye] 1.2 · METAL · 1.2 × 1.2 m · 2.4 m derinlik · metal · %80 güven
- [üye] 1.3 · OBJE · 1.2 × 1.2 m · 2.4 m derinlik · %80 güven

## Kontroller

- ✓ CANLI 3B: birleşik gövde satırı var — ▸1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit
- ✓ CANLI 3B: ağaç VARSAYILAN KAPALI (üye satırı DOM'da yok) — 1 satır · 0 üye
- ✓ CANLI 3B: ok görünür ve KAPALI (▸ · aria-expanded=false) — {"text":"▸1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit","merged":true,"member":false,"width":272.8,"height":49.2,"overflowX":0,"overflowY":0,"padLeft":0,"kids":"BUTTON:obj-tree-toggle","arrow":"▸","arrowAria":"false","arrowW":13.3,"arrowH":32,"arrowX":0} · çocuklar: BUTTON:obj-tree-toggle
- ✓ CANLI 3B: gövde satırı yatay taşmıyor — 0px
- ✓ CANLI 3B: liste kabı yatay taşmıyor — 290 / 290
- ✓ CANLI 3B: TIKLAYINCA açıldı (üyeler göründü) — 4 satır · 3 üye
- ✓ CANLI 3B: açık ok ▾ · aria-expanded=true — {"text":"▾1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit","merged":true,"member":false,"width":272.8,"height":49.2,"overflowX":0,"overflowY":0,"padLeft":0,"kids":"BUTTON:obj-tree-toggle","arrow":"▾","arrowAria":"true","arrowW":13.3,"arrowH":32,"arrowX":0}
- ✓ CANLI 3B: üyeler gövdeden SONRA ve girintili — gövde:0px · üye:13.9px · üye:13.9px · üye:13.9px
- ✓ CANLI 3B: açık hâlde taşma yok — 0px,0px,0px,0px
- ✓ 3B RADAR: ağaç listesi çizildi — 1/4 satır · gizli false
- ✓ 3B RADAR: ağaç VARSAYILAN KAPALI (üye DOM'da yok) — 1 satır · 0 üye
- ✓ 3B RADAR: ok görünür ve KAPALI (▸) — {"text":"▸1 · BİNA · 6.8 × 5.8 m · derinlik belirsiz · oda-mezar · 3 tespit","merged":true,"member":false,"width":336.4,"height":35.2,"overflowX":0,"overflowY":0,"padLeft":0,"kids":"BUTTON:obj-tree-toggle","arrow":"▸","arrowAria":"false","arrowW":13.1,"arrowH":32,"arrowX":0} · çocuklar: BUTTON:obj-tree-toggle
- ✓ 3B RADAR: gövde satırı yatay taşmıyor — 0px
- ✓ 3B RADAR: TIKLAYINCA açıldı (üyeler girintili) — gövde:0px · ▾1 · BİNA · 6.8 × 5.8 m  | üye:17.6px · 1.1 · OBJE · 1.2 × 1.2 m | üye:17.6px · 1.2 · METAL · 1.2 × 1.2  | üye:17.6px · 1.3 · OBJE · 1.2 × 1.2 m
- ✓ 3B RADAR: açık hâlde yatay taşma yok — 348 / 348 · 0px,0px,0px,0px
- ✓ CANLI 3B DAR: kap 380 px'i aşmıyor — 359px · içerik 359px
- ✓ CANLI 3B DAR: liste yatay taşmıyor — 359 / 359
- ✓ CANLI 3B DAR: satırlarda yatay/dikey kırpılma yok — 0/0,0/0,0/0,0/0
- ✓ CANLI 3B DAR: ok görünür — ▾ · 13.3×32 px
- ✓ CANLI 3B DAR: üye girintisi > 0 — 13.9px,13.9px,13.9px
- ✓ 3B RADAR DAR: kap 380 px'i aşmıyor — 378px · içerik 378px
- ✓ 3B RADAR DAR: liste yatay taşmıyor — 378 / 378
- ✓ 3B RADAR DAR: satırlarda yatay/dikey kırpılma yok — 0/0,0/0,0/0,0/0
- ✓ 3B RADAR DAR: ok görünür — ▾ · 13.1×32 px
- ✓ 3B RADAR DAR: üye girintisi > 0 — 17.6px,17.6px,17.6px
- ✓ SAHA KARTI: kart düzeni kuruldu (her satır ≥ 250 px) — 296px,296px,296px,296px
- ✓ SAHA KARTI: ok görünür — ▾ · 17.8×32 px
- ✓ SAHA KARTI: üye girintisi > 0 — 19.3px,19.3px,19.3px
- ✓ SAHA KARTI: kart içinde yatay/dikey kırpılma yok — 0/0,0/0,0/0,0/0
- ✓ 40 SATIR: canlı liste 40 satırda kesiliyor — 40 satır
- ✓ 40 SATIR: radar listesi 40 satırda kesiliyor — 40 satır · not: 5 satır gizli
- ✓ 40 SATIR: radar kabı KAYDIRIYOR (scrollHeight > clientHeight, overflow auto) — 671 / 190 · auto
- ✓ 40 SATIR: radar yatay taşmıyor — 378 / 378
- ✓ sayfada yakalanan hata yok — 

## Ekran

- Canlı, kapalı: `reports/canli-bina/agac-canli-kapali.png`
- Canlı, açık: `reports/canli-bina/agac-canli-acik.png`
- Radar, açık: `reports/canli-bina/agac-radar-acik.png`
- Canlı, dar 380 px: `reports/canli-bina/agac-canli-dar.png`
- Radar, dar 380 px: `reports/canli-bina/agac-radar-dar.png`
- Canlı, saha kartı: `reports/canli-bina/agac-canli-kart.png`
- Canlı, 40 satır: `reports/canli-bina/agac-canli-40.png`
- Radar, 40 satır: `reports/canli-bina/agac-radar-40.png`

## Sınırlar

- Girdi SENTETİKTİR: ölçüm köprüsü (1422) KULLANILMADI çünkü açık uygulama köprüyü tutuyor; besleme `__VOTEX_TEST_FEED__` kapısından girer (üretimde kapalı). Satır, ağaç süzgeci ve çizim üretim kodudur.
- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.
- Sayfa hatası: yok
