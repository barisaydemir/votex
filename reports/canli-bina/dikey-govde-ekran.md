# Dikey gövde — gerçek kayıtta uygulama ekranı kanıtı

Koşum: `node scripts/verticalBodyScreenProbe.mjs` · 2026-12-12T18:51:09.503Z
Ortam: http://localhost:1420/ Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000
Kayıt: `cihaz-ble-20261212-045810-249.bin` (866 nokta · gerçek cihaz kaydı)

## Yol

gerçek .bin → `pointsOf` → sayfada `__votexTestFeedPoints` (`panel.readPoints`) → uygulama turu (`drawSurface`) → `#btn-live-analyze` GERÇEK tıklama → `runLiveAnalysis` → `analyzeLiveCells` → `showLiveStructures`. Tespit, satır, sayaç ve gövde ÜRETİM kodudur.

## Ölçüm

| ölçüm | değer |
|---|---|
| tespit | 8 |
| liste satırı | 8 |
| SAHNEDE dikey gövde | 1 |
| satırda "dikey metal" | 1 |
| alt sayaç | 8 satır · 8 tespit |
| analiz künyesi (sınıf sayacı) | analiz: 866 hücre · %50 · 1.75σ · 4 metal · 1 dikey metal · 3 manyetik iz · kanıt 25 hücre · derinlik 7.6–13.5 birim (çerçeve birimi — metre değil; formül — kalibrasyonsuz görünür derinlik: genlik + hücre geometrisi; ölçüm değil) · birleşik gövde yok — birleşecek ikinci boşluk yok · birleşik metal yok — metaller komşu/derinlik tutmadı · 5 metal · boşluk ayak izi ölçülmedi — metal için yuva yok · defter: 8 yenilendi · montaj: 0 kapalı bileşen · 0 koridor · 7 tek duvar · bayat: bağlantı koptu |
| çerçeve | 28.5 × 29.5 m |

## Satırlar (dikey) 

- 8 · METAL · 0.9 × 1.0 m · 13.5 birim derinlik · kanıt 1 hücre · konum x 22.3 · y 29.0 m · yakalandı 21:50:52 · obje x 22,3 · y 29 birim · dikey metal · oksitlenmiş taban metal · %55 güven · güçlü · ba

## Kontroller

- ✓ gerçek kayıt analizde tespit üretti — {"detections":8,"total":8,"rows":8,"pass":2,"verticalBodies":1,"frame":{"widthM":28.5,"lengthM":29.5,"square":false}}
- ✓ SAHNEDE dikey gövde var — sahnede 1
- ✓ analiz künyesi dikey sınıfı SAYIYLA yazıyor — analiz: 866 hücre · %50 · 1.75σ · 4 metal · 1 dikey metal · 3 manyetik iz · kanıt 25 hücre · derinlik 7.6–13.5 birim (çerçeve birimi — metre değil; formül — kalibrasyonsuz görünür derinlik: genlik + hücre geometrisi; ölçüm değil) · birleşik gövde yok — birleşecek ikinci boşluk yok · birleşik metal yok — metaller komşu/derinlik tutmadı · 5 metal · boşluk ayak izi ölçülmedi — metal için yuva yok · defter: 8 yenilendi · montaj: 0 kapalı bileşen · 0 koridor · 7 tek duvar · bayat: bağlantı koptu
- ✓ liste satırı dikey metal yazıyor — 1 satır
- ✓ 3B ekran görüntüsü kaydedildi — D:\votex_Artemis\reports\canli-bina\dikey-govde-sahne-3b.png
- ✓ ekran görüntüsü kaydedildi — D:\votex_Artemis\reports\canli-bina\dikey-govde-ekran.png

## Ekran

- 3B tuval: `reports/canli-bina/dikey-govde-sahne-3b.png`
- Tam ekran: `reports/canli-bina/dikey-govde-ekran.png`
- Liste: `reports/canli-bina/dikey-govde-liste.png`

## Sınırlar

- Girdi GERÇEK kayıttır; nokta beslemesi `__votexTestFeedPoints` (üretimde kapalı) ile verilir — çizim/analiz/satır/gövde üretim kodudur.
- Dikey gövde boyu MODEL derinliğidir; gövdenin yüzeyden o derinliğe kesintisiz gittiği varsayımdır (katman verisi yok).
- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.
- Sayfa hatası: yok
