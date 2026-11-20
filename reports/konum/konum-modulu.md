# Konum Bulma Modülü — Sinyal ve Gerçek Kayıt Raporu

## Modül

- `ui/konum/anchorLocalizer.js` — çıpa + mesafe/RSSI ile MUTLAK 2B konum
  (saf, deterministik; UI'dan bağımsız).
- `ui/konum/positionFinder.js` — modülün kamu API'si.
- `findPositionFromAnchors({ anchors, measurements, frame })` — bağımsız çıpa
  çözümü; en az 3 çıpa, aykırı ölçüm reddi, artık + çıpa geometrisi belirsizliği.
- `findPositionFromRows({ rows, names, ... })` — manyetik baş + adım izi.
  `anchors`/`measurements` verilirse ÖNCE çıpa çözümü denenir; başarısızsa
  göreli manyetik ize düşer ve `anchorFallback` ile sebebi taşır.
- `createPositionFinder()` — canlı akışta `pushRow` / `snapshot`.
- `positionTrackAt(track, playedRow)` — oynatılan satıra göre iz kesme.
- Birim testleri: `ui/konum/__tests__/anchorLocalizer.test.js` (8) +
  `ui/konum/__tests__/positionFinder.test.js` (9).
- Künye (`magneticPositionNote`) yalnız modülün sayılarını biçimler; artık
  radar merkezine göre `(x, y)` koordinatını da yazar.

## Kullanılan gerçek sinyaller

| Sinyal | Kaynak | Kullanım |
|---|---|---|
| İvme `#1–#3` | 12 kanallı kayıt / canlı satır | Yerçekimi tabanına göre adım darbesi |
| Manyetometre `#7–#9` | 12 kanallı kayıt / canlı satır | Eğim telafili baş (bearing) |
| Adım sayısı | Adım darbeleri | Adım × baş ile 2B ilerleme |
| Yol/mesafe | Adım × adım boyu | `distanceM`, belirsizlik tabanı |
| Baş açısı | `#7–#9` yatay bileşen | Adım yönü ve `headingDeg` |
| Çıpa koordinatları | Dışarıdan `anchors` | Radar merkezine göre metre |
| Menzil | `distanceM` | Ağırlıklı üçgenleme (tercih) |
| RSSI | `rssiDbm` | Log-distance ile metreye çevrilir |

**Gerçek 12 kanallı kayıtta olmayanlar:** BLE RSSI, sabit BLE çıpası,
barometre/IMU z. Bu yüzden sahadaki kayıtlar manyetik göreli yolu kullanır;
çıpa yolu ancak çağıran taraf `anchors` + `measurements` verirse çalışır.
Eksik sinyaller `signals`ta `false`, `missingSignals`ta açıkça yazılır.

## Gerçek uygulama bağlantısı (kayıt künyesi)

Çıpa yolu test-only değildir: oynatma, kaydın `.meta.json` yan künyesindeki
`cues.anchors` + `cues.measurements` alanlarını okur (`RecordCues` →
`RecordingBytes.anchors/measurements` → `pointsFromRecordingBase64`).

```json
{
  "cues": {
    "anchors": [
      { "id": "A", "x": -2.0, "y": 0.0 },
      { "id": "B", "x": 2.0, "y": 0.0 },
      { "id": "C", "x": 0.0, "y": 3.0 }
    ],
    "measurements": [
      { "anchorId": "A", "distanceM": 2.24 },
      { "anchorId": "B", "distanceM": 2.24 },
      { "anchorId": "C", "distanceM": 2.0 }
    ]
  }
}
```

- `x/y`: radar sahnesinin sabit merkezine göre **metre**.
- `distanceM` yoksa `rssiDbm` kullanılır (log-distance modeli).
- En az 3 geçerli çıpa gerekir; az/bozuksa oynatma manyetik göreli ize düşer
  ve künye sebebi yazar.
- Künye yalnız okunur; uygulama `.meta.json`ı kendiliğinden DEĞİŞTİRMEZ.

## Uçtan uca gerçek uygulama kanıtı (2026-11-15)

Komut: `npm run dev:app` (WebView2 uzaktan hata ayıklama 9333) + `node scripts/anchorRecordingE2E.mjs`

Gerçek kayıt: `cihaz-ble-20261115-161539-102.bin` (562 KB · 13.291 ölçüm). Aynı
`.bin` üç ayrı `.meta.json` ile Tauri'nin GERÇEK `load_session_recording`
komutundan geçirildi; CANLI 3D sekmesi açıldı, kayıt yüklendi, ▶ Oynat başlatıldı.

| Künye | Sonuç |
|---|---|
| 4 çıpa + menzil (hedef 10,00 / 2,00 m) | `çıpa konumu (2B): 4 çıpa · merkezden (10,00, 2,00) m · belirsizlik ±1,32 m · güven medium` |
| Çıpa alanı yok | `manyetik konum (2B): son adım 59 · merkezden (10,72, 1,87) m … · çıpa konumu yok — kayıt künyesinde çıpa/menzil yok` |
| 2 çıpa (eksik) | `manyetik konum (2B): son adım 59 · merkezden (10,72, 1,87) m … · çıpa konumu yok — en az 3 geçerli çıpa ölçümü gerekli; 2 okunabildi` |

- Çıpalı senaryoda 2B haritanın tuvalinde **artı imleç** çizildi
  (`reports/konum/cipali-harita.png`; tuvalde 36 imleç rengi pikseli).
- Çıpasız/eksik senaryolarda harita manyetik ize geçti; oynatma karesinde
  `(0,69, 5,41) m` (adım 9) yazdı — kaydın sonu değil, o karenin konumu.
- Düşme sebebi artık `positionNote` içinde: manyetik künyenin sonuna
  `· çıpa konumu yok — <sebep>` eklenir (yalnız `missingSignals`ta kalmaz).

## Çıpa çözümü sınırları

- En az **3** geçerli çıpa; daha azında `ok:false`, `fallbackHint`.
- Aykırı menzil, artık medyanı + 3·MAD eşiğini aşarsa reddedilir; en az
  3 çıpa kalana kadar en kötü ölçüm atılır.
- Tek doğruya düşen/çakışan çıpa geometrisi çözülemez (`ok:false`).
- Belirsizlik **modeldir**: ağırlıklı artık RMS'i + çıpa geometrisi (GDOP).
  Ölçülmüş doğruluk değildir; güven de olasılık değildir.
- RSSI varsayılanları `-59 dBm @1 m`, `n=2,0`, `σ=4 dB`; varsayım çıktıda
  yazar. Kalibrasyon gerekiyorsa `pathLoss` ile değiştirilir.

## Varsayımlar (kodda ve çıktıda açık)

- Adım boyu ölçülmediyse **0,65 m** varsayılır (`assumedStepLength:true`).
- Manyetik yolun başlangıcı **(0,0)** ve ölçek görelidir; mutlak çıpa yoksa
  `relative:true`.
- Baş işareti **+1**; montaj işareti veriyle kalibre edilmedi.
- Belirsizlik ve güven birer **modeldir**, ölçülmüş doğruluk değildir.

## Gerçek saha kaydı doğrulaması

Kayıt: `C:\Users\cpbar\AppData\Roaming\Votex\recordings\cihaz-ble-20261115-161539-102.bin`

Komut: `node scripts/positionFinderProbe.mjs`

- Okunan satır: **13.291**
- Adım: **59** · yol: **38,35 m** (59 × 0,65 m varsayım)
- Son konum: **(10,721 m, 1,867 m)** — radar merkezine göre
- Baş: **55,74°**
- Belirsizlik: **±10,161 m** (%26,5 yol)
- Güven: **0,481 / medium** (kalibrasyonsuz model)
- Sinyaller: ivme ✓ · manyetometre ✓ · baş ✓ · adım ✓ · BLE RSSI ✗ · BLE çıpa ✗ · dikey ✗
- Çıpa girdisi verilmedi → `mode: magnetic-dead-reckoning`; bu beklenen yol.

### Tarayıcıda oynatma gözlemi

Panel gerçek kaydı yükledi (`13.291` ölçüm, `562 KB`); künye daha oynatma
başlamadan son konumu yazdı: `son adım 59 · merkezden (10,72, 1,87) m`.

Oynatma kareleri (elle ilerletme; `▶` zamanlayıcısı sekmeye göre durabilir):

| Kare | Adım | Konum (m) | Yol | Belirsizlik |
|---:|---:|---|---:|---:|
| 1 | 2 | (0,55, 1,17) | 1,3 m | ±0,3 m |
| 2 | 6 | (0,37, 3,49) | 3,9 m | ±1,0 m |
| 3 | 7 | (0,52, 4,12) | 4,5 m | ±1,2 m |
| 4 | 9 | (0,69, 5,41) | 5,8 m | ±1,6 m |

- Kareler arasında konum **adım boyunu aşan sıçrama yapmadı**; aynı adımda
  kalan karelerde koordinat değişmedi.
- Radar merkezi `state.voxelRadarCenter = (57,05, 57,55)`; kayıt çerçevesi
  `114,10 × 115,10 m` → merkez `(57,05, 57,55)`. 2B haritanın çapası ve 3B
  radarın sabit merkezi **aynı**; künyedeki `(x, y)` bu merkezden offsettir.

## Sınırlar

- Kaydın KENDİSİNDE çıpa/RSSI yoktur; uçtan uca kanıtta çıpa alanları aynı
  gerçek kaydın `.meta.json` künyesine eklendi. Gerçek saha çıpalarıyla ölçüm
  için künyeye sahadan ölçülmüş koordinat/menzil yazılmalıdır.
- Adım boyu ölçülmediği için yolun ölçeği varsayımdır.
- Sıçrama kontrolü izin kendi adım modeliyle tutarlılığını ölçer, konumun
  fiziksel doğruluğunu değil.
- Mutlak konum için çıpa koordinatları radar merkezine göre metre olarak
  verilmelidir; saha grid/UTM koordinatları önce bu çerçeveye çevrilmelidir.
