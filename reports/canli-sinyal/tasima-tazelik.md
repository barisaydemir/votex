# Taşıma-duyarlı tazelik (link sağlığı) — Fikir 5

- Ölçüm: 2026-12-03 · sürüm 0.4.776
- Kaynak: `ui/live/linkFreshness.js` (saf, testli) + `ui/live/liveAnalysis.js`
  (`analyzeLiveCells`, `liveAnalysisNoteText`) + `ui/live/livePanel.js`
  (`renderStatus` notu, analiz çağrısı)

## Sorun

CANLI 3D durum satırı analizin tazeliğini yalnız "kaç analiz turu" üzerinden
anlatıyordu. Cihaz linki koparsa ya da sessizleşirse yeni analiz turu gelmez;
satır son taze sonucu göstermeye devam eder ve operatör onu "güncel" sanar.
Link sağlığı (`ui/device/linkHealth.js`) paket hızını/sessizliği zaten ölçüyordu,
ama bu ölçüm bayatlık gerekçesine bağlı değildi.

## Kural (tek kaynak)

`linkFreshness({ link })` link sağlığından tazelik hükmü üretir:

| link düzeyi | tazelik | gerekçe |
|---|---|---|
| yok / okunamaz | `unknown` (`null`) | satıra yazılmaz — davranış değişmez |
| `offline` | `stale` | `bağlantı koptu` |
| `silent` ya da `silentMs ≥ gateMs` | `stale` | `cihaz sessiz (N sn)` |
| `ok` / `waiting` (kapı altında) | `fresh` | yazı yok |

- Eşik UYDURULMAZ: sessizlik kapısı link sağlığının kendi `gateMs`idir; bozuk/
  eksik kapı `LINK_SILENT_MS`e düşer (`0` sessizlik sayılmaz).
- `link` verilmezse tazelik `null` — eski davranış aynen kalır.
- `linkFreshnessText` yalnız bayatta doğar (`bayat: …`); taze/ölçülemezde boş dize.
- Panel satırı link olayında da basılır (`SESSION_EVENTS.HEALTH` → `renderStatus`),
  yani yeni analiz turu gelmeden bayatlık görünür.

## Ölçülen kanıt

- `ui/live/__tests__/linkFreshness.test.js` — 7 test: link yok → yazılmaz; kopuk
  → bayat; sessiz → yaş saniye; kapı altı/eşiği; link'in kendi kapısı tabanı ezer;
  bozuk/eksik kapı `LINK_SILENT_MS`e düşer; bağlı ilk an taze; metin yalnız bayatta.
- `ui/live/__tests__/liveAnalysis.test.js` — 2 yeni test (29 toplam): kopuk/sessiz
  link notu `bayat: …` yazar; taze link satırı DEĞİŞTİRMEZ; `analyzeLiveCells`
  link verilirse `linkFreshness`/`linkFreshnessText` damgası taşır, verilmezse
  `stale: null`.
- GERÇEK panel: `ui/live/__tests__/livePanel.test.js` **101 test** geçti —
  `renderStatus` notu link sağlığını okur, analiz çağrısı link damgasını taşır.
- Hedefli koşum: `npx vitest run ui/live/__tests__/linkFreshness.test.js
  ui/live/__tests__/liveAnalysis.test.js ui/live/__tests__/livePanel.test.js
  ui/live/__tests__/liveMagSignalWiring.test.js
  ui/live/__tests__/liveLayoutWiring.test.js` → **152 test** (linkFreshness 7 ·
  liveAnalysis 29 · livePanel 101 · diğer 15).

## Ölçülmedi / sınır

- Gerçek cihazla sahada link kopma/sessizleşme senaryosu koşulmadı (panel testleri
  gerçek DOM ama sentetik oturum durumlarıyla).
- Bayatlık süresi analizin kendi turundan bağımsız ölçülmedi; link olayı geldiğinde
  satır güncellenir, ancak canlı sahne yeniden çizilmez (tespitler silinmez).
- "bayat" damgası veri kalitesinin kanıtı değildir; yalnız link sağlığından türeyen
  bir tazelik gerekçesidir. Eşik/hassasiyet bu işle değişmedi.
