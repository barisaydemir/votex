## 11. Oturum başlığı + katlanan bölütler (9 Aralık 2026)

İstek: "Kayıt listesinde her oturum için tek bir başlık satırı bas (ad · bölüt sayısı ·
toplam boyut · zaman aralığı) ve bölütleri o başlığın altında katlanabilir göster;
künyesiz eski kayıtlar tek satır olarak kalsın."

### Plan (yazılan sıra)

1. **Ölç** — gerçek kayıt klasöründe kaç satır oluşur? (`tmp/verify/recent_group_measure.mjs`)
2. **Saf kural** — `ui/recording/recordingRecent.js`: `groupRecentRows` · `recentRecordingGroups` · `sessionGroupDetail`.
3. **Görünüm** — `ui/recording/recordingPanel.js`: başlık = aç/kapa düğmesi (`aria-expanded`), bölütler `hidden` ile katlanır.
4. **Stil** — `ui/styles.css`: `.rec-recent-group` · `.rec-recent-head` · `.rec-recent-segments`.
5. **Test** — saf kural + panel render (başlık kayıt AÇMAZ, bölüt satırı açar).
6. **Rapor** — bu bölüm.

Kural tek yerde: gruplama **yalnız görünüm**. Rust taraması, sıra, kesme, açma zinciri
(`openDesktopRecording`), ölçüm/hüküm yolu DEĞİŞMEDİ. Yeni depo yok; `.bin` adı değişmedi.

### Ölçüm — önce (gerçek klasör, salt okuma)

Ham veri: `reports/kayit/oturum-basligi-olcumu.json`.

| Ne | Sayı |
|---|---|
| `.bin` kayıt | **372** (95 767 999 B = 91,3 MB) |
| Oturum kimliği taşıyan dosya | **50** — 7 oturum, hepsi çok bölütlü (3–10) |
| Künyesiz eski kayıt | **322** — gruplanamaz, tek satır kalır |
| Liste satırı, KATLI | **329** (7 oturum başlığı + 322 düz satır; 372 − 50 + 7) |
| Kayıt satırı, AÇIK | **372** (322 düz + 50 bölüt) + 7 başlık denetimi |

7 oturum (en yeniden eskiye): `deneme` 10 bölüt · 366 KB · 08.12 23:59 → 09.12 00:07;
6 adsız oturum: 4/9/3/6/8/10 bölüt, 52–243 KB. Hiçbiri tek bölütlü değil.

Yani kazanç gerçek ama **"372 → 7" değil**: 329 satır. 322 eski kayda `sessionId`
uydurulmadığı için gruplanamaz (bölüm 9 "YAPMA").

### Davranış

- Gruplama YALNIZ `sessionId` aynı **ve** o oturumun **en az 2** dosyası listedeyse olur.
  Tek bölütlü oturum ve künyesiz kayıt tek satır kalır (başlık+tek bölüt gürültü olurdu).
- Başlık metni ölçülenden: `${bölüt} · ${toplam bayt} · ${ilk damga} → ${son damga}`
  (aynı günse ikinci damga yalnız saat). Başlık adı = ilk ADLI bölütün adı; ad yoksa ilk
  dosya adı — ad UYDURULMAZ.
- Bölütler başlığın ALTINDA, kendi Rust sırasında kalır; yeni sıralama kuralı yok.
- Varsayılan **katlı**. Açık kaydı taşıyan oturum kendiliğinden açık görünür (seçim
  kaybolmaz). Başlık yalnız açar/kapar — kayıt AÇMAZ. Açık/kapalı durumu `Set`te tutulur
  (`_expandedSessions`), liste tazelenince korunur.

### Ölçülen

| Kapı | Komut | Sonuç |
|---|---|---|
| **Gerçek klasör + gerçek panel** | `npx vitest run ui/recording/recordingRecentRealPanel.test.js` | **9 geçti** · exit 0 |
| Hedefli testler | `npx vitest run ui/recording/recordingRecent.test.js ui/recording/recordingRecentOpen.test.js ui/recording/recordingRowSelection.test.js ui/device/sessionRecord.test.js` | **69 geçti** (4 dosya) · exit 0 |
| Liste/Live klasörü | `npx vitest run ui/recording ui/live` | **154 dosya · 1 876 test geçti** · exit 0 |
| JS paketi | `npm run test:js` | **538 dosya · 6 471 test geçti · 76 atlandı** (44,61 s) · exit 0 |
| Üretim derlemesi | `npm run build` | `✓ built in 4.79s` · exit 0 (yalnız >500 kB chunk uyarısı, önceden var) |
| Boşluk denetimi | `git diff --check` | exit 0 (yalnız CRLF/LF bilgi uyarıları) |

### Gerçek klasörle PANEL ölçümü (planın kanıtı)

Plan yalnız bir betikle ölçülmüştü; panelli satır sayısı denenmemişti. Artık
`ui/recording/recordingRecentRealPanel.test.js` **gerçek klasörün taramasını** GERÇEK
panele verir (`installRecordingDom` + `recordingPanel.js`; native köprü ve 3B katman
taklit, okuma/`scan_library` biçimi gerçek dosyalardan).

- Fikstür: `ui/recording/__fixtures__/gercek-kayit-taramasi.json` — 372 kayıt,
  Rust `scan_library` alanlarıyla (path · fileName · bytes · modifiedMs · complete ·
  name · sessionId · segmentIndex), yeniden eskiye. Üretici:
  `tmp/verify/make_real_library_fixture.mjs` (salt okuma).
- İkinci test **canlı klasörü** de tarar (aynı alanlar, aynı sıra kuralı): 372 kayıt
  varsa aynı sayıları doğrular; klasör değişirse sebebiyle atlar (kırmızı yalnız KOD
  hatasında).

Ölçülen (ekranda, panelin kendi DOM'unda):

| # | İddia | Sonuç |
|---|---|---|
| 1 | Fikstür = gerçek tarama | 372 kayıt · 7 oturum · 50 gruplu · 322 künyesiz |
| 2 | Katlı liste | **7 başlık** (kimlikler tekil) + **322 düz satır** = **329** |
| 3 | Açık liste | **372 kayıt satırı** (322 düz + 50 bölüt) + 7 başlık |
| 4 | Başlık metni | `N bölüt · boyut · gg.aa.yyyy ss:dd → ss:dd`, N = altındaki bölüt sayısı |
| 5 | Başlık adı | ilk ADLI bölütün adı; adsız oturumda dosya adı — uydurma yok (1 adlı · 6 adsız) |
| 6 | 322 künyesiz | hepsi düz tek satır, hiçbiri bir grubun içinde değil |
| 7 | Başlık tıklaması | yalnız kendi bölütlerini açar/kapar, `loadSessionRecording` **çağrılmaz** |
| 8 | Bölüt satırı | seçicinin aynı zinciri (`load` = tıklanan yol); oturum kendiliğinden açık |
| 9 | Canlı klasör | aynı sayılar (372 ise) |

Yeni testler:

- `recordingRecent.test.js` **+3**: 4 kayıt → 1 oturum başlığı + 1 künyesiz satır;
  başlıkta "3 bölüt" + toplam boyut + `gg.aa.yyyy ss:dd → ss:dd` biçimi; tek bölütlü
  oturum başlık açmaz; köprü yok/boş liste satır üretmez.
- `recordingRecentOpen.test.js` **+1**: 3 bölüt tek başlık altında; varsayılan kapalı
  (`aria-expanded="false"`, bölütler `hidden`); başlığa tıklamak kayıt AÇMAZ (`load` boş)
  ve bölütleri gösterir; bölüt satırı seçicinin aynı zincirini koşar (`loadSessionRecording`).

### Sınır (dürüstlük)

**Testle GÖSTERİLEN** (gerçek klasör verisiyle, panelin kendi DOM'unda): başlık sayısı
(7), katlı satır (329), açık kayıt satırı (372), 322 künyesiz düz satır, başlık metni
biçimi ve ad kuralı, başlığın yalnız kendi bölütlerini açıp kayıt açmaması, bölüt
satırının eski zincirden geçmesi, açık kaydı taşıyan oturumun açık başlaması.

**İNSANIN MASAÜSTÜNDE BAKMASI GEREKEN** (test bunu kanıtlamaz):

- Gerçek uygulamada gözle görünüm: ▸/▾ işareti, soluk şerit, katlanmış listenin
  yüksekliği (`max-height: 9rem` + kaydırma) ve tıklama hissi. Test DOM'u yerleşim
  çizmez (`getBoundingClientRect` sabit).
- BLE/COM bağlantısıyla canlı kayıt sırasında listenin tazelenip oturumun açık
  kalması (cihaz bu makinede yok).
- Fikstür bir SNAPSHOT'tır (`capturedAt` dosyada): klasör büyürse ikinci test
  sebebiyle atlar; sayıların tazelenmesi için `node tmp/verify/make_real_library_fixture.mjs`
  yeniden koşulur.
- Katlama durumu oturum içinde tutulur (diske yazılmaz): uygulama yeniden açılınca
  listeler kapalı başlar.
- 322 eski kayıt hâlâ tek tek satırdır; bunları gruplamak ölçülmemiş varsayım ister.
