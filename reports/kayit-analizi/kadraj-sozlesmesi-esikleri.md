# Kadraj sözleşmesi eşikleri — 12 gerçek kayıt

Tarih: 1 Aralık 2026 · sürüm **0.4.737 (kod değişmedi)** · örnek: **12 / 182** kayıt

Soru: `p95 × 2,5` aykırı eşiği gerçek sahayı kırpıyor mu, `%8` küçülme eşiği kamera oynaması üretiyor mu?

## Yöntem

- Sondanın **kadraj sözleşmesi** testi 3 yerine **12** kayıtta koşuldu (yalnız test-2; test-1 atlandı):
  ```
  APPDATA=<tmp>/Votex/recordings VOTEX_LIVE_CONTENT_AUDIT=1 VOTEX_LIVE_CONTENT_LIMIT=12 \
    npx vitest run scripts/liveContentFramingProbe.test.js -t "kadraj sözleşmesi"
  ```
- Örnek, 182 kaydın **dosya boyutu sıralamasında %0–100 arası 12 nokta** (küçükten büyüğe: 4–1 396 parça). Kayıtlar geçici `APPDATA` dizinine kopyalandı; asıllara yazılmadı.
- Sonda `spread` (p50/p95/maks), `framingContract` (aykırı · küçülme · salınım) bloklarını yazdı. Ek olarak üretim `selectFitBoxes` / `liveFraming` doğrudan çağrıldı: kırpılan parça sayısı, payı, kategorisi ve gerçek küçülme yüzdeleri ölçüldü (geçici test; koşumdan sonra silindi, depoda iz yok).

## Eşikler

| eşik | değer | yer |
|---|---|---|
| aykırı: merkez uzaklığı > p95 × `OUTLIER_P95_FACTOR` | **2,5** | `ui/hybrid/viewFit.js:696` |
| kitle kırpma tavanı `OUTLIER_MAX_SHARE` | %5 | `ui/hybrid/viewFit.js:699` |
| küçülme: kutu köşegeni > `CONTENT_SHRINK_RATIO` | **%8** | `ui/live/liveSurface.js:80` |

## Sonuç

### 1) p95 × 2,5 aykırı eşiği

- **Gerçek saha kırpılmadı:** 12/12 kayıtta yüzey, gövde, ızgara ve zemin parçalarından **0** tanesi süzüldü.
- 10/12 kayıtta hiçbir parça süzülmedi (`framing.outliers = 0`).
- 2/12 kayıtta **3'er parça** süzüldü — hepsi **CİHAZ (son ölçüm) işareti kümesi**: `liveLastPointBall` (0,44 m), cihaz çizgisi (1,1 m) ve adsız işaret mesh'i. Pay: **%0,8** (3/353) ve **%3,7** (3/82). Arayüz bu kayıtlarda zaten "kadraj dışı: 3" yazar.
- Ham `maks/p95` dağılımı **1,002–2,981**; 2,5'i aşan yalnız bu iki kayıt (2,572 · 2,981).
- Sentetik 60 m aykırı (sondanın sınavı): 8/12'de süzüldü (6'sında tek başına, 2'sinde cihaz kümesiyle birlikte 4 parça). 4/12'de süzülmedi: 3'ünde kitle kırpma tavanı (pay %6,3 · %9,1 · %20 > %5) süzgeci kapattı, 1'inde 60 m zaten p95×2,5 sınırının (64,9 m) altında kaldı. Bu, **gerçek sahada değil**, yalnız sentetik aykırıda görülen tavan davranışı.

### 2) %8 küçülme eşiği

Tespitler silinince ölçülen gerçek köşegen değişimi:

- **7/12 kayıtta %8'in altı** (0 · 0 · 0,9 · 1,3 · 2,4 · 4,0 · 7,3) → küçülme tazelemesi **yok**, kamera kıpırdamıyor.
- **3/12 kayıtta %8'in üstü** (10,4 · 16,0 · 17,7) → **tek** tazeleme, salınım yok.
- **2/12 kayıtta kutu büyüdü** (−%32,2 · −%28,8): tespitler silinince aykırı süzgeci kapandı ve CİHAZ işareti kutuya geri girdi; tazeleme büyüme yönünden bir kez koştu (kamera 4,5 m / 9,3 m kaydı, tek sefer).
- **Salınım: 0.** Üç senaryoda (aykırı · tespit silme · materyal küçülme) 12 kayıt × 3 sayaç = **36/36 sıfır**; 5 tekrarlı tazeleme çağrısı hiçbirinde tekrar tetiklemedi.
- Materyal küçülmesi (25 m parça ekle/sil): kutu değişen **7/12** kayıtta tazeleme oldu, **5/12**'de parça kutuya girmediği için hiç tetiklenmedi; salınım yine 0.

## Kayıt bazında

| kayıt | parça | tespit | maks/p95 | süzülen parça | tespit silme Δ | aykırı/küçülme/materyal salınımı |
|---|---:|---:|---:|---:|---:|---|
| 20261024-152847-251 | 353 | 22 | 2,572 | 3 | −%32,2 (büyüme) | 0/0/0 |
| 20261118-162509-348 | 66 | 8 | 1,03 | 0 | %16,0 | 0/0/0 |
| 20261119-083445-120 | 1396 | 238 | 1,504 | 0 | %2,4 | 0/0/0 |
| 20261127-090200-189 | 392 | 52 | 1,578 | 0 | %4,0 | 0/0/0 |
| 20261025-111538-986 | 154 | 9 | 1,075 | 0 | %0,9 | 0/0/0 |
| 20261030-082516-393 | 15 | 2 | 1,025 | 0 | %0 | 0/0/0 |
| 20261127-151525-354 | 82 | 7 | 2,981 | 3 | −%28,8 (büyüme) | 0/0/0 |
| 20261130-115733-256 | 53 | 5 | 1,07 | 0 | %10,4 | 0/0/0 |
| 20261105-151510-481 | 10 | 1 | 1,002 | 0 | %1,3 | 0/0/0 |
| 20261110-123849-305 | 41 | 2 | 1,129 | 0 | %17,7 | 0/0/0 |
| 20261124-134533-619 | 79 | 7 | 1,096 | 0 | %7,3 | 0/0/0 |
| 20261025-102313-329 | 4 | 0 | 1,058 | 0 | %0 | 0/0/0 |

## Cevap

- **p95 × 2,5 gerçek sahayı kırpmıyor** (yüzey/gövde/ızgara 12/12 tam). Tek istisna, 2 kayıtta CİHAZ işareti kümesinin 3 parçası (%0,8 · %3,7) — kadraj dışı sayısı arayüzde görünür.
- **%8 küçülme eşiği oynama üretmiyor:** 36/36 salınım sayacı 0; eşik altı küçülme kamerayı hiç oynatmıyor, eşik üstü küçülme tek tazeleme yapıyor. Trim seçimi dönen 2 kayıtta tespit silme bir kez büyüme tazelemesi tetikliyor (tek sefer, salınım yok).

Sınırlar: örnek 12/182 (boyut stratifiye); sentetik 60 m aykırı gerçek saha değildir; ölçüm yalnız `grid` yönünde yapıldı, ürün kodu değişmedi (0.4.737).
