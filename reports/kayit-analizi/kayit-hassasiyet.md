# Kayıt analizi — hassasiyet ölçümü

Gerçek kayıtlar: 40 (en yeni 40) · klasör `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: `analyzeRecording` → `radarDepthFromRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim, kopyasız).
Sınır: tespitler nesne kanıtı değildir; bu tablo yalnız eşiğin listeyi nasıl doldurduğunu ölçer.

| hassasiyet | min güven | tespit | onaylı | aday | yapısız kayıt | güven min/medyan/max |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| %50 | 0.480 | 285 | 285 | 0 | 5/40 | 0.511 / 0.629 / 0.820 |
| %60 | 0.410 | 272 | 272 | 0 | 5/40 | 0.511 / 0.629 / 0.820 |
| %65 | 0.380 | 272 | 272 | 0 | 5/40 | 0.511 / 0.629 / 0.820 |
| %75 | 0.310 | 261 | 260 | 1 | 5/40 | 0.492 / 0.630 / 0.820 |
| %85 | 0.250 | 252 | 251 | 1 | 5/40 | 0.492 / 0.631 / 0.820 |
| %100 | 0.150 | 242 | 229 | 13 | 3/40 | 0.421 / 0.630 / 0.820 |

## %50'ye göre kazanç

- %60: -13 tespit (-5%) · yapısız kayıt 5 (taban 5)
- %65: -13 tespit (-5%) · yapısız kayıt 5 (taban 5)
- %75: -24 tespit (-8%) · yapısız kayıt 5 (taban 5)
- %85: -33 tespit (-12%) · yapısız kayıt 5 (taban 5)
- %100: -43 tespit (-15%) · yapısız kayıt 3 (taban 5)
