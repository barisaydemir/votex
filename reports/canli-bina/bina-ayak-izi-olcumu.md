# Bina ayak izi modu — gerçek canlı sayfada ölçüm

Koşum: `node scripts/buildingFootprintPanelProbe.mjs` · 2026-12-11T10:23:46.187Z
Ortam: http://localhost:1420/ Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000
Yol: ölçüm köprüsü (1422) → `relayClient` → panelin canlı turu → GERÇEK "Analiz Et" → `analyzeLiveCells` → `#live-structure-list` → 🏠 Bina `.click()` → liste + `__votexSurfaceDiag()` tekrar okunur

| ölçüm | bina modu KAPALI | bina modu AÇIK |
|---|---|---|
| liste satırı | 3 | 4 |
| birleşik gövde (`bodies`) | 0 | 1 |
| üye satırı | — | 3 |
| düğme aria-pressed | false | true |

Birleşme notu (açık): birleşik: 1 gövde · 3 tespit · biçim: bina

## Satır dökümü (bina modu açık)

- [gövde] 1 · BİNA · 6.8 × 5.8 m · 0.5 m derinlik · kanıt 27 hücre · konum x 5.3 · y 4.8 m · bina · simetri %100 · 3 tespit · bana 13,2 m · 225° · veri çerçevesi
- [üye] 1.1 · BOŞLUK · 1.4 × 1.4 m · 0.5 m derinlik · kanıt 9 hücre · konum x 2.7 · y 2.7 m · yakalandı 13:22:44 · obje x 2,7 · y 2,7 m · simetri %100 · bana 13,2 m · 225° · veri çerçevesi
- [üye] 1.2 · BOŞLUK · 1.4 × 1.4 m · 0.5 m derinlik · kanıt 9 hücre · konum x 8.0 · y 2.7 m · yakalandı 13:22:44 · obje x 8 · y 2,7 m · simetri %100 · bana 10,2 m · 247° · veri çerçevesi
- [üye] 1.3 · BOŞLUK · 1.4 × 1.4 m · 0.5 m derinlik · kanıt 9 hücre · konum x 2.7 · y 7.0 m · yakalandı 13:22:44 · obje x 2,7 · y 7 m · simetri %100 · bana 10,6 m · 208° · veri çerçevesi

## Kontroller

- ✓ tarama tespit üretti (liste dolu) — 3 satır · 3 tespit
- ✓ bina modu KAPALIYKEN birleşik gövde yok (uzak yamalar birleşmez) — gövde 0 · not: birleşik gövde yok — 3 düşük yapı komşuluk/derinlik tutmadı
- ✓ bina modu AÇIKKEN tek gövde var — gövde 1 · not: birleşik: 1 gövde · 3 tespit · biçim: bina
- ✓ liste başında BİNA gövde satırı var — 1 · BİNA · 6.8 × 5.8 m · 0.5 m derinlik · kanıt 27 hücre · konum x 5.3 · y 4.8 m · bina · simetri %100 · 3 tespit · bana 13,2 m · 225° · ver
- ✓ BİNA satırı üye sayısını yazar (3 tespit) — 1 · BİNA · 6.8 × 5.8 m · 0.5 m derinlik · kanıt 27 hücre · konum x 5.3 · y 4.8 m · bina · simetri %100 · 3 tespit · bana 13,2 m · 225° · ver
- ✓ üç ÜYE satırı girintili listelenir (1.1 · 1.2 · 1.3) — 3 üye · numara 1.1,1.2,1.3
- ✓ üyeler gövde satırından SONRA gelir — gövde sırası 0 · ilk üye 1
- ✓ 🏠 Bina düğmesi açık (aria-pressed=true) — true
- ✓ ana 3B sahne (viewer) görünür ve ölçülebilir — {"x":438.59375,"y":163.640625,"width":682.8125,"height":731.5625}
- ✓ sayfada yakalanan hata yok — 
- ✓ 3B sahne grafiğinde TEK birleşik gövde düğümü var — 1 düğüm · toplam 4 yapı düğümü
- ✓ sahnedeki birleşik gövdenin etiketi BİNA — BİNA
- ✓ sahnedeki gövde ÖLÇÜLEN ayak izinde (6,8 × 5,8 m) — {"x":6.7,"y":0.43,"z":5.74} · ölçülen ayak izi 6,8 × 5,8 m
- ✓ gövde görünür ve camgöbeği kenarı var — görünür true · kenar 1 · opaklık 0.40290000000000004
- ✓ 3B sahne görüntüsü alındı (bina kapalı ve açık) — önce ✓ · sonra ✓

## Ekran

- 3B sahne, bina KAPALI: `reports/canli-bina/bina-once-kapali.png`
- 3B sahne, bina AÇIK: `reports/canli-bina/bina-ayak-izi.png`
- Tüm sayfa (liste sağda): `reports/canli-bina/bina-ayak-izi-sayfa.png`

## Sınırlar

- Girdi SENTETİK taramadır (donanım yok); zincirin kendisi üretim kodudur.
- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.
- "3B'de tek nesne" hükmü üç kanıtla verildi: `bodies = 1`, canlı sahne grafiğinde 1 birleşik gövde düğümü (`label: BİNA`) ve üstten bakış ekran görüntüsü.
- Gövde geometrisi 6,70 × 5,74 m: "bilinmeyen" biçim çizim payı her yandan 0,05 m içeri çeker; ölçü 6,8 × 5,8 m olarak listede durur.
- Sayfa hatası: yok
