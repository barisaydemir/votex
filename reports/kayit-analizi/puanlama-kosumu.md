# Kayıt puanlama koşumu — annotation tabanlı doğruluk (Fikir 1)

Ölçüm: 2026-12-03 · sürüm 0.4.773 · kapsam: kayıtlı oturumda kesinlik/duyarlılık/F1,
konum hatası ve kimlik sürekliliği.

## 1. Mevcut tarama (önce ne vardı)

| Parça | Ne yapıyor | Puanlamada rolü |
| --- | --- | --- |
| `ui/live/liveStream.js` → `pointsFromRecordingBase64` | `.bin` kaydı üretim çözücüsünden noktaya çevirir | kayıt girişi (yeniden kullanıldı) |
| `ui/radar/radarReplay.js` → `radarDepthFromRecording`, `radarDepthFromPointsProgressive` | plan + ızgara + **tur tur** analiz | tur ekseni ve tespit listesi (yeniden kullanıldı) |
| `ui/recording/recordingAnalysis.js` → `analyzeRecording` | tek kayıt analizi + hüküm + not | mevcut analiz yolu (bozulmadı) |
| `ui/recording/recordingVerdict.js` | `draw / candidate / drop` (tekrar bandı + kademe) | **doğruluk ölçmez** — kendi çıktısına karar verir |
| `ui/recording/timeWindows.js` | pencere başına tekrar sayısı | yine kendi çıktısı; referans etiket değil |
| `ui/live/liveDetectionLedger.js` | tespit defteri: `id`, `firstPass`, `lastPass` | kimlik ekseni (yeniden kullanıldı) |
| `ui/live/structureMerge.js` → `detectionBox` | kutu kuralı (x/z MERKEZ, en/boy) | eşleşmenin kutu kaynağı (ikinci tanım yazılmadı) |
| `reports/kayit-analizi/*` | hüküm dağılımı, eşik süpürmesi, zaman penceresi | önceki ölçümler; hiçbiri precision/recall değil |
| `.bin` yanındaki `.meta.json` | kayıt künyesi (mevcut) | annotation için ayrı dosya seçildi (künyeyi kirletmemek için) |

**Eksik olan:** dışarıdan verilen etiket (annotation) ve ona karşı eşleşme/metrik
yoktu. Bu yüzden "hat doğru mu buluyor?" sorusunun cevabı yalnız tazelik/makullük
testleriydi.

## 2. Kurulan parçalar

**`ui/recording/recordingScore.js`** (saf, DOM'suz):
- `parseAnnotations(raw)` — JSON (nesne/metin) → tur sırasına dizilmiş nesneler;
  bozuk satır atlanır ve sayılır, aynı tur iki kez yazılırsa sonraki atlanır.
- `boxOf` / `iouOfBoxes` — kutu `structureMerge.detectionBox`ten (merkez x/z).
- `frameMatches` — **bire bir** eşleşme: en yüksek IoU kazanır, bir tespit bir
  etikete bağlanır; eşik altı eşleşmez; `missed` / `falsePositives` ayrı.
- `positionError` — eşleşen çiftlerin merkez uzaklığı: ortalama, RMSE, p90 (m).
- `identityContinuity` — etiket kimliği ↔ tespit kimliği (defter `ledger.id`);
  baskın kimlik + geçiş sayısı + baskın pay. Kimlik yoksa `applied:false` + sebep.
- `scoreRecording` — turları eşler; kesinlik, duyarlılık, F1, IoU ortalaması,
  konum, kimlik, kapsam; **0/0 tanımsız → `null`** ("0" yazılmaz).
- `scoreText` — tek satır metin (panel/rapor aynı biçimi okur).

**Annotation sözleşmesi** — kaydın yanına `<ad>.annotations.json`:
```json
{"version":1,"file":"<ad>.bin","frame":{"widthM":6,"lengthM":8},
 "frames":[{"pass":2,"objects":[{"id":"a","x":1.0,"z":2.0,"widthM":0.6,"lengthM":0.4}]}]}
```
`pass` = kayıt analizinin tur sayısı; **2'den başlar** (`SCORE_PASS_MIN`;
`recordingPassCount` en az iki tur koşar). x/z nesnenin merkezidir (m).

**`scripts/recordingScoreProbe.mjs`** — gerçek kayıt koşumu: `.bin` → üretim
zinciri → tur tur tespit → annotation ile puan → Türkçe rapor
(`reports/kayit-analizi/puanlama.md`, sonda yazar). Annotation yoksa satır sayı
yazmaz, rapor **"annotation yok — doğruluk ölçülemedi"** der.
Koşum repo kuralıyla vitest üzerinden (düz `node`, `shared/sensitivity.json`
içe aktarması yüzünden çalışmaz — mevcut sonda kuralı):

```
VOTEX_RECORDING_SCORE_AUDIT=1 npx vitest run scripts/recordingScoreProbe.test.js -t "gerçek kayıt koşumu"
```

## 3. Doğrulama (bu makine)

- `ui/recording/recordingScore.test.js` **19/19**, `scripts/recordingScoreProbe.test.js`
  **10** (9 geçti, 1 opt-in atlandı) — hedefli koşum **28 geçti · 1 atlandı**.
- Tam JS paketi: **5 737 geçti · 65 atlandı · 0 hata**, 464 dosya.
- `npm run build` temiz; `git diff --check` temiz (yalnız CRLF uyarıları).
- **Gerçek koşum** (annotation taraması): 2 kayıt —
  `cihaz-serial-20261203-160026-470.bin` (5 tur · 21 tespit) ve
  `cihaz-serial-20261203-155943-769.bin` (5 tur · 5 tespit) — **annotation
  dosyası yok** → puan üretilmedi. Raporda her satır "annotation dosyası yok",
  altında tek hüküm: "annotation yok — doğruluk ölçülemedi".

## 4. Sınırlar (açıkça)

- **Doğruluk sayısı YOK**: bu makinede hiçbir kaydın annotation dosyası yok;
  kesinlik/duyarlılık/F1 yalnız annotation eklenince üretilir. Sondanın kendi
  sözleşmesi sentetik annotation ile testlidir (kendi çıktısını "gerçek" saymaz).
- **Kimlik metriği IDF1 değildir**: tanım "baskın defter kimliği + geçiş sayısı"
  olarak yazıldı; IDF1'in küresel atama tanımı uygulanmadı (iddia edilmiyor).
- Konum hatası yalnız **eşleşen** çiftlerde ölçülür; eşleşmeyen tespitin konumu
  puanlanmaz.
- Tur ekseni kayıt analizinin **tur sayısıdır** (gerçek zaman değil); gecikme
  (kamera → tespit → çizim) bu koşumun kapsamı dışındadır (Fikir 6).
- Annotation'ın kendisi "doğru" varsayılır; etiket kalitesi ölçülmedi.
- Tur tavanı varsayılan 4 (`DEFAULT_PASSES_CAP`); annotation daha ileri tur
  isterse satır "tur tavanı" notuyla uyarır.

## 5. Sıradaki adım (başlanmadı)

Gerçek puan için bir oturumun turlarına operatör etiketi gerekir (Fikir 7:
operatör etiketleme). Etiket eklendiği anda aynı sonda koşup
`reports/kayit-analizi/puanlama.md` içinde kesinlik/duyarlılık/F1 üretir.
