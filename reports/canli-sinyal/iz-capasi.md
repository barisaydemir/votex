# İz kimlik çapası — gerçek sayfa ölçümü

Koşum: `npm run test:e2e:live-track-anchor` · 2026-12-06T01:08:21.028Z
Ortam: http://localhost:1420/ · 1400×950 · Chromium (CDP · headless)
Yol: ölçüm köprüsü (1497) → `relayClient` → panelin canlı turu → `drawSurface` → GERÇEK "Analiz Et" → `analyzeLiveCells` → `updateDetectionTracker` → `#live-structure-list` + `__votexSurfaceDiag().tracks`
Oynatma kaydı: `cihaz-ble-20261205-193239-415.bin` · panelin kendi dosya seçicisi → kendi `loadLiveRecording`i → GERÇEK ▶/⏹

| koşum | faz | iz kimlikleri | çapa x | gösterilen ölçü x | liste satırı |
|---|---|---|---|---|---|
| çapa AÇIK | taban | t1 | -2.79 | -2.79 | 1 |
| çapa AÇIK | kayma | t1 | -2.79 | -1.45 | 1 |
| çapa AÇIK | komşu | t1, t2 | -2.79, 0.93 | -1.45, 0.93 | 2 |
| çapa KAPALI | taban | t1 | — | -2.79 | 1 |
| çapa KAPALI | kayma | t1 | — | -1.45 | 1 |
| çapa KAPALI | komşu | t1 | — | -0.38 | 1 |
| oynatma | kare | t1, t2 | —, — | 0.01, -0.00 | 2 |
| oynatma sonrası canlı | tur | t1 | -0.00 | -0.00 | 1 |

- Oynatma `matchAnchor`: false · tur 1
- Oynatma sonrası canlı `matchAnchor`: true
- Kontroller: **11/11**
- Sayfa hatası: yok

## Kontroller

- ✓ çapa AÇIK: ilk turda tek iz, çapa ilk ölçüde dolu — iz 1 · çapa {"x":-2.7923076923076926,"z":0,"widthM":2.79,"lengthM":2.79}
- ✓ çapa AÇIK: aynı cisim kayınca YENİ iz açmaz (kimlik korunur) — iz t1 → t1
- ✓ çapa AÇIK: çapa SABİT kalır, gösterilen ölçü tazelenir — çapa -2.7923076923076926 → -2.7923076923076926 · ölçü -2.7923076923076926 → -1.447
- ✓ çapa AÇIK: komşu yapı ayrı iz olarak KALIR (zincirleme yutma yok) — iz t1,t2 · liste 2 satır
- ✓ çapa KAPALI: aynı girdi zinciri kurar (komşu kimliği yutulur) — kapalı t1 · açık t1,t2
- ✓ çapa AÇIK eşleşen iz sayısı KAPALI'dan az değil — açık 2 · kapalı 1
- ✓ çapa AÇIK listenin DOM'u da KAPALI'dan eksik değil — açık 2 · kapalı 1
- ✓ OYNATMA: eşleştirme çapası KAPALI (120 ms kare ölçülmedi) — matchAnchor false · tur 1
- ✓ OYNATMA: izler çapa taşımaz (canlı kuralı oynatmaya sızmaz) — 2 iz · çapalı 0
- ✓ oynatma sonrası CANLI tur çapayı yine açar (regresyon yok) — matchAnchor true · çapalı iz 1
- ✓ sayfada yakalanan hata yok — 

## Sınırlar (hüküm değil)

- Girdi sentetik taramadır (gerçek BLE/sensör yok); yol ÜRETİMİN kendisidir (köprü → panel turu → analiz → iz → liste).
- Aynı tepe koordinatları iki koşumda BİREBİR aynıdır; tek değişen çapa bayrağıdır (sınama kapısı).
- Oynatma 120 ms karede çapasız kalır (ölçülmediği için bilinçli); bu koşum yalnız "kapalı ve regresyonsuz" olduğunu gösterir.
- Tespit sayıları nesne kanıtı değildir; ölçülen şey iz kimliği/çapa davranışıdır.
