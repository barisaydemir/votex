# Oturum kaydı tek modülde — 0.4.744

İstek: kayıt/oynatma/isimlendirme TEK modül olsun, diğer modüller kalksın; üç sekme
(CANLI 3D · 3D RADAR · KAYIT ANALİZİ) ve DTA aynı modülü kullansın; künyede kayıt
etme, oynatma, hız, kare kare ileri/geri, ileri/geri sarma, saniyedeki kare sayısı
ve kayıt çözünürlüğü olsun; çalışan yapı bozulmasın.

## Yapılan

| Parça | Yer |
| --- | --- |
| Tek modül | `ui/recording/sessionPlayback.js` |
| Testler | `ui/recording/sessionPlayback.test.js` · `ui/recording/recordingFrameStep.test.js` |
| Silinen | `ui/recording/recordingTransport.js` (+testi), `ui/recording/recordingName.js` (+testi) |
| Taşınan çağrılar | `recordingPanel.js`, `recordingScene.js`, `recordingAnalysis.js`, `recordingRecent.js`, `livePanel.js`; `liveStream.js` hız bloğunu kaybetti (kare/plan mantığı kaldı) |
| CANLI 3D + 3D RADAR künyesi | `index.html#live-replay-info` ← `livePanel.renderReplay` |
| KAYIT ANALİZİ künyesi + kare adımı | `index.html#recording-transport-info` + `#recording-transport-prev-frame`/`-next-frame` ← `recordingPanel.syncTransport` / bindings |
| DTA | `ui/live/liveState.js` `acquisition` şeması + `Derin_Tarama_Asistan/actions/votex_live_state.py` + `main.py` sistem istemi |

## Künye sözleşmesi (tek yer)

- **Ad**: `recordingLabel` — not adı varsa o, yoksa dosya adı (`normaliseRecordingName`,
  `RECORDING_NAME_MAX_CHARS`).
- **Kayıt FPS'i — ÖLÇÜLEN**: satır ÷ çekim süresi. Süre yalnız künye varsa bilinir:
  `createRecording` artık `startedAt`/`stoppedAt`/`stopSource` yazıyor. Künye yoksa
  (eski `.bin` kayıtları) satır **"kayıt —"**; sayı uydurulmaz.
- **Oynatma FPS'i — GÖSTERİM**: 120 ms ÷ hız (`playbackFps`, `playbackIntervalMs`).
- **Kare**: `i/N`. CANLI 3D/3D RADAR'da kare sayısı oynatma planından
  (`frameCountOf(plan.steps)`); KAYIT ANALİZİ'nde kayıt satırı sayısından — yalnız
  kayıt FPS'i ölçülmüşse. Künye yoksa "kare —" (uydurma yok).
- **Çözünürlük — UZAMSAL**: ölçülen hücre boyu (m) + nokta sayısı; ölçüm yoksa "—".
- **Taşıma**: metre tabanlı `transportDurationS`/`clampTransportM`/`transportStepM`/
  `transportSeekM` + `formatTransportClock` (ileri/geri sarma ve saat aynı yerden).

## KAYIT ANALİZİ'nde kare kare ileri/geri — ölçümle seçilen kural

**Ölçüm (12 gerçek kayıt, `%APPDATA%\\Votex\\recordings`; 8'inde çizilebilir iz, 4'ü konum/iz yok):**
kayıt → `analyzeRecording` → `recordingTrackOf` üretim zinciri; iz noktaları arası segment
boyları ve satır eşlemesi ölçüldü.

| Ölçüm | Sonuç |
| --- | --- |
| Segment boyu CV (düzensizlik) | medyan **0,40** · p90 **0,61** |
| Eski kural: iz ÷ (satır−1) sapması | medyan **0,68 satır** · p90 **4,95 satır** · en kötü 8 satır (**3,5 m**) |
| Satır ↔ çizilen nokta | 9216 satırlı iki kayıtta yalnız **3072** nokta (6144 satır aynı konum → 0 m adım) |
| FPS'ten zaman türeten adım | tıklama başına medyan **20,9 kare** (varsayılan 2,4 m/s veri hızına uymuyor) |
| Eski satır kaynağı | `result.points` = KONUM noktası; gerçek kayıtlarda **0** → kare künyesi hiç görünmüyordu |

**Karar:** kare adımı düzgün-aralık varsayımından vazgeçti.

- Kare = **çizilen iz noktası**: `recordingScene.stepRecordingDeviceFrame(±1)` bir önceki/
  sonraki noktaya oturur; mesafe noktalar arasındaki GERÇEK uzunluktur. `recordingDeviceState()`
  `frameIndex`/`frameCount` verir; künye `kare i/N` buradan yazılır.
- `sessionPlayback.recordingFrameSeconds(recordFps)` = 1/FPS; yalnız künye kapısı
  (yoksa `null` → düğmeler kapalı) ve `… ms kayıt` ipucu için. Adım mesafesi FPS'ten
  türetilmez; iki model (süre + düzgün mesafe) tek kapıya indi.
- Satır sayısı düzeltildi: `max(points, radarPoints)` — konum kapısı reddinde de künye görünür.

**Kanıt:** `recordingFrameStep.test.js` (gerçek panel + gerçek taşıma) kare 1/10 → 2/10 → 1/10,
hız 2× → `16,7 kare/sn (gösterim)`, künyesizde düğmeler kapalı + konum değişmiyor;
`recordingScene.test.js` düzensiz izde (1 m · 0,25 m · 4 m) adımın noktalara oturduğunu
kilitler (uniform kural 1,75 m derdi); `sessionPlayback.test.js` süre sınırları.

## DTA ne öğrendi

`acquisition` bloğu şu alanları taşır: `name`, `recordFps`, `playbackFps`,
`frameIndex`, `frameCount`, `resolution`. `votex_live_state._acquisition` bunları
"Kayıt künyesi", "Kare hızı: kayıt … (ölçülen) · oynatma … (gösterim)", "Kare: i/N",
"Çözünürlük: …" satırlarına çevirir; alan boşsa satır doğmaz. DTA kendi hesabını
yapmaz — ikinci FPS/çözünürlük kuralı yok.

## Doğrulama (bu turda koşuldu)

- `npm run test:js`: **444 dosya geçti / 19 atlandı**, **5467 test geçti / 63 atlandı** (exit 0).
- `npm run build`: exit 0 (`✓ built in 4.60s`).
- `cargo check --manifest-path src-tauri/Cargo.toml`: exit 0 (`votex v0.4.744`).
- `git diff --check`: temiz (exit 0).
- `Derin_Tarama_Asistan/tests/test_votex_live_state.py`: 6 geçti.
- **Kare adımı kanıtı (GERÇEK panel + GERÇEK `recordingScene` taşıması)** —
  `recordingFrameStep.test.js` (3 test): 10 satır / 10 s (1 kare/sn), 10 noktalı iz;
  kare = çizilen nokta, künye `kare i/N`.
  - `Kare ▶` → `recordingDeviceState().travelledM` 0'dan bir kare aralığı ilerler,
    künye `kare 2/10` olur.
  - `◀ Kare` → konum başlangıca döner (`toBeCloseTo(0)`), künye `kare 1/10`.
  - Hız 2× → künye `16,7 kare/sn (gösterim)`; ölçülen `1 kare/sn (ölçülen)` sabit;
    yine bir kare adım `kare 2/10`.
  - Künyesiz (eski `.bin`) → `kayıt —` + `kare —`, iki düğme de `disabled`, tıklama
    konumu değiştirmez.
  - **Son karede ileri**: 9 adım sonra `kare 10/10`, `travelledM == totalM`; fazladan
    basış konumu taşırmaz.
  - **Oynatma sürerken**: kare düğmesi önce duraklatır (`playing === false`) ve tam BİR
    kare ilerler (`kare 2/10`).
  - **Tek satırlı kayıt**: iz kurulmaz (`ready === false`), `kare —`, iki düğme kapalı;
    tıklama konumu değiştirmez.
- `sessionPlayback.test.js`: `recordingFrameSeconds` sınırları (künye yoksa `null`) +
  `index.html` kare düğmesi sözleşmesi. `recordingScene.test.js`: düzensiz izde
  (1 m · 0,25 m · 4 m) `stepRecordingDeviceFrame` noktalara oturuyor — uniform kural
  1,75 m derdi (nokta değil).
- CANLI 3D / 3D RADAR / DTA testleri aynı pakette koştu (`livePanel`, `liveState`,
  `test_votex_live_state.py`) — davranış değişmedi.

## Sınırlar

- Kayıt FPS'i yalnız yeni kayıtlarda ölçülebilir; mevcut kayıtlarda künye olmadığı
  için "—" görünür ve KAYIT ANALİZİ'nde kare adımı kapalıdır (uydurulmadı).
- Kare = ÇİZİLEN iz noktasıdır (ölçülen konum). Ham satır sayısı çizilen nokta
  sayısından büyük olabilir (ölçülen: 9216 satır → 3072 nokta; aynı konumdaki satırlar
  tek noktada birleşir) — bu yüzden kare sayısı satır değil NOKTA sayısıdır ve iki
  farklı "kare" kavramı karıştırılmaz: künyedeki kayıt FPS'i ham satırla hesaplanır,
  adım ise noktalar arasındadır.
- CANLI 3D/3D RADAR kare adımı oynatma PLANI üzerinden yürür (değişmedi); KAYIT
  ANALİZİ kare adımı çizilen iz noktaları üzerinden yürür. İki farklı kare modeli
  bilinçli: plan kareleri gösterim dilimleri, iz noktaları ölçülen konumlardır.
- Arayüz görsel olarak gözle incelenmedi; doğrulama test + build + typecheck düzeyinde.
- Çalışma ağacı commit edilmedi, yayın (`ship`) yapılmadı (operatör talimatı).

## Yayın (0.4.744)

- `npm run ship -- 0.4.744 --title "Kare adımı: ölçülen iz noktaları (KAYIT ANALİZİ)" -m … -m …` çalıştırıldı; `--no-setup` hattı: testler → tauri release derlemesi → iki kanala yazım → update_probe doğrulaması.
- İlk iki deneme yayın kapılarında durdu ve düzeltildi: (1) CHANGELOG'da elle yazılmış 0.4.744 bölümü release'in kendi bölümüyle çakıştı → elle bölüm silindi; (2) sürüm dosyaları zaten 0.4.744 olduğu için "sürüm değişmedi" kapısı → dosyalar 0.4.743'e çekildi, ship 0.4.744'ü kendisi yazdı.
- Sonuç: depo kanalı **D:\votex_Artemis** manifest 0.4.744; `Votex.exe` 12:01 itibarıyla yeni derleme, sha256 `2ca7b9ed9b5c6435…` (release iki kanalda "bu turun derlemesi" doğruladı; 0.4.743 kurulumu için ekran "Güncelleme hazır · 0.4.743 → 0.4.744").
- İkinci kanal **D:\votex_Artemis\modules\dft_packager\dist\UpdatePackage** manifest 0.4.744.
- `update_probe --json`: `currentVersion 0.4.744`, `availableVersion 0.4.744`, 3 not, `updateAvailable false` (çalışan derleme yeni) · `cargo check` + `git diff --check` temiz.
- Commit/push yapılmadı; ağaçta 48 değişik/yeni dosya var (`source.dirty: true`, 47 dosya).
