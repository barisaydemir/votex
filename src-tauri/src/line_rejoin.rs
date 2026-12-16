//! BLE BİLDİRİM SINIRIYLA SATIR ONARIMI (canlı akış + kayıt oynatma, tek kaynak).
//!
//! Neden gerekli (2026-12-16 ölçümü, `cihaz-ble-20261215-212846-720`): PROTON
//! THERMAL anahtarında satır 12 kanal + 64 termal değer = 76 alan, ~300 bayt.
//! Cihaz satırı üç bildirime böler (104 + 104 + ~88 bayt, son parça `\r\n`).
//! Ara bildirimlerin bir kısmı radyoda kaybolur; satır sonu gelmeyince sonraki
//! satırın başı yarım satıra YAPIŞIR. Bayt akışını satır sonundan bölen eski yol
//! 645 satır başından yalnız 291 tanesini 12 alanlı okuyabiliyordu, gerisi
//! 101–236 alanlı bozuk satır ("2203" gibi yapışık sayılar) oldu. Manyetik
//! kipte satır tek bildirime sığdığı için sorun görünmüyordu.
//!
//! Onarım bildirim SINIRINI kullanır (bayt akışında bu sınır kaybolur):
//!
//! 1. ÇAPA ÖĞRENİMİ: satır sonundan hemen sonra gelen bildirim kesin bir satır
//!    başıdır. Bu başların ilk 12 alanında hep AYNI değeri taşıyan sütunlar
//!    (PROTON'da #11 = 0) çapa olur. Çapa yoksa onarım hiçbir şey yapmaz.
//! 2. YARIM SATIR: satır sonu gelmeden çapası tutan yeni bir satır başı gelirse
//!    bekleyen yarım satır kapatılır ve yalnız ilk 12 alanı (tam olanlar) çıkar.
//! 3. SÖZLEŞME: satırlar birden çok bildirime yayılıyorsa (çok parçalı kip) 12
//!    alanı aşan satırların kuyruğu kesilir; uygulamanın bütün tüketicileri 12
//!    sütun sözleşmesiyle çalışır (`magSignal.MAG_SIGNAL_COLUMNS`). Termal kuyruk
//!    ham kayıtta durur (kayıt dosyası onarılmaz, ham kalır).
//!
//! Tek bildirime sığan satırlarda (manyetik kip, başka cihazlar) çıktı girdiyle
//! bayt bayt aynıdır.

use std::collections::VecDeque;

/// Uygulamanın satır sözleşmesi: 12 sütun.
pub const HEAD_COLUMNS: usize = 12;
/// Çapa öğreniminde tutulan en çok satır başı.
const LEARN_WINDOW: usize = 200;
/// Çapa kararı için gereken en az satır başı.
const LEARN_MIN: usize = 50;
/// Bir sütunun çapa sayılması için aynı değeri taşıma payı.
const ANCHOR_SHARE: f64 = 0.9;
/// Çok parçalı kip: en az bu kadar satır birden çok bildirime yayılmış olmalı.
const MULTI_CHUNK_MIN: u32 = 3;
/// 8×8 termal dizi: 12 kanaldan sonra 64 değer.
pub const THERMAL_PIXELS: usize = 64;

/// Onarım sayaçları (oynatma künyesine taşınır).
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RejoinStats {
    /// Çıkan satır sayısı.
    pub lines: u64,
    /// Birden çok bildirimden birleşen satır.
    pub joined: u64,
    /// Satır sonu gelmeden kapatılan yarım satır (ilk 12 alanı kurtarıldı).
    pub truncated: u64,
    /// 12 alanı bile tamamlanmadığı için atılan yarım satır.
    pub dropped: u64,
    /// Kuyruğu kesilen (12 alanı aşan) satır.
    pub tails_cut: u64,
    /// Eksiksiz termal kare (64 pikselin hepsi okunan satır).
    pub thermal_frames: u64,
    /// Yeri kesin okunan termal piksel (eksik satırlardan kurtarılanlar dahil).
    pub thermal_pixels: u64,
}

/// Bildirim parçalarından satır kuran onarıcı (bağlantı ya da kayıt başına bir tane).
#[derive(Debug, Default)]
pub struct LineRejoiner {
    partial: Vec<u8>,
    /// `partial` içinde her bildirimin başladığı bayt (bildirim sınırları).
    partial_starts: Vec<usize>,
    heads: VecDeque<[i64; HEAD_COLUMNS]>,
    learned_since: usize,
    anchors: Vec<(usize, i64)>,
    multi_chunk_lines: u32,
    /// Termal bileşik kare: her pikselin bilinen SON değeri (cihaz birimi).
    thermal_pixels: Vec<Option<i32>>,
    /// Her pikselin son güncellemeden beri geçen termal satır sayısı.
    thermal_age: Vec<u32>,
    /// Bekleyen güncellemeler; `take_thermal` boşaltır. Tüketilmezse en çok
    /// `THERMAL_QUEUE_MAX` tutulur (bellek sınırı).
    thermal: VecDeque<ThermalUpdate>,
    pub stats: RejoinStats,
}

/// Bekleyen termal güncelleme üst sınırı (tüketici yoksa eskiler düşer).
const THERMAL_QUEUE_MAX: usize = 32;

/// Bir termal satırdan sonra bileşik 8×8 karenin durumu.
///
/// THERMAL anahtarında satırların çoğu radyoda bir paketini kaybeder (gerçek
/// kayıt: 632 satırdan 8'i eksiksiz). Kaybolan paketin YERİ bilinmediği için
/// yalnız yeri kesin pikseller yazılır: satırın İLK bildirimindeki alanlar
/// baştan, satır sonu gelmişse SON bildirimindeki alanlar sondan sayılır;
/// sınırı aşan (yapışmış olabilecek) alan atılır. Okunmayan piksel eski
/// değerini korur ve yaşı büyür — gösterim bayatlığı yaşla belirtir.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThermalUpdate {
    /// 64 piksel (satır satır), hiç okunmamışsa `None`.
    pub pixels: Vec<Option<i32>>,
    /// Pikselin son okunmasından beri geçen termal satır (0 = bu satırda).
    pub age: Vec<u32>,
    /// Bu satır eksiksiz kare miydi (64 pikselin hepsi okundu).
    pub complete: bool,
    /// Bu satırda okunan piksel sayısı.
    pub fresh: u32,
    /// Aynı satırın 12 kanalı (eğim #2/#3, pusula #7–#9, lidar #12): karenin
    /// çekildiği andaki duruş — gösterim zaman eşlemesi yapmaz.
    pub head: Vec<i64>,
}

/// Parçanın başındaki ilk 12 alanı okur: hepsi tam sayı ve 12. alan bitmiş
/// (ardından `,`, `\r` ya da `\n`) olmalı; değilse `None`.
fn head_fields(bytes: &[u8]) -> Option<[i64; HEAD_COLUMNS]> {
    let mut out = [0i64; HEAD_COLUMNS];
    let mut pos = 0usize;
    for (k, slot) in out.iter_mut().enumerate() {
        let start = pos;
        if pos < bytes.len() && bytes[pos] == b'-' {
            pos += 1;
        }
        let digits = pos;
        while pos < bytes.len() && bytes[pos].is_ascii_digit() {
            pos += 1;
        }
        if pos == digits || pos >= bytes.len() {
            return None;
        }
        let end = bytes[pos];
        let last = k + 1 == HEAD_COLUMNS;
        if !(end == b',' || (last && (end == b'\r' || end == b'\n'))) {
            return None;
        }
        *slot = std::str::from_utf8(&bytes[start..pos]).ok()?.parse().ok()?;
        pos += 1;
    }
    Some(out)
}

/// Alanların bayt aralıkları `[a, b)` (satır sonu karakterleri atılmış);
/// `b` alanın ayırıcısının (`,`) ya da satır sonunun yeridir.
fn field_spans(line: &[u8]) -> Vec<(usize, usize)> {
    let mut end = line.len();
    while end > 0 && (line[end - 1] == b'\n' || line[end - 1] == b'\r') {
        end -= 1;
    }
    let mut spans = Vec::new();
    let mut a = 0usize;
    for (i, &byte) in line[..end].iter().enumerate() {
        if byte == b',' {
            spans.push((a, i));
            a = i + 1;
        }
    }
    spans.push((a, end));
    spans
}

/// Satırın alanları (satır sonu karakterleri atılmış).
fn line_fields(line: &[u8]) -> Vec<&[u8]> {
    let mut end = line.len();
    while end > 0 && (line[end - 1] == b'\n' || line[end - 1] == b'\r') {
        end -= 1;
    }
    line[..end].split(|&b| b == b',').collect()
}

fn is_int(field: &[u8]) -> bool {
    let digits = field.strip_prefix(b"-").unwrap_or(field);
    !digits.is_empty() && digits.iter().all(u8::is_ascii_digit)
}

impl LineRejoiner {
    pub fn new() -> Self {
        Self::default()
    }

    /// Öğrenilen çapa sütunları (sütun sırası, değer).
    pub fn anchors(&self) -> &[(usize, i64)] {
        &self.anchors
    }

    /// Biriken termal güncellemeleri (geliş sırasıyla) alır ve kuyruğu boşaltır.
    ///
    /// Güncelleme yalnız çok parçalı kipte, çapa öğrenildikten sonra, başı
    /// çapayı tutan satırdan çıkar (başı kaybolmuş devam parçası atılır).
    pub fn take_thermal(&mut self) -> Vec<ThermalUpdate> {
        self.thermal.drain(..).collect()
    }

    /// Satırın yeri kesin termal piksellerini bileşik kareye yazar.
    ///
    /// `starts`: satır içindeki bildirim başlangıçları (ilki 0). `ended`: satır
    /// `\n` ile bitti mi (son bildirim satırın gerçek sonudur).
    fn apply_thermal(&mut self, line: &[u8], starts: &[usize], ended: bool) {
        let mut spans = field_spans(line);
        if !ended {
            // Sonu gelmemiş satırın son alanı kesik olabilir ("234" → "2";
            // gerçek kayıtta 15. pikselde 0,2 °C okumaları): ayırıcısı yok, atılır.
            spans.pop();
        }
        if spans.len() <= HEAD_COLUMNS {
            return;
        }
        let mut found: Vec<(usize, i32)> = Vec::new();
        let full = ended && spans.len() == HEAD_COLUMNS + THERMAL_PIXELS;
        let first_end = starts.get(1).copied().unwrap_or(usize::MAX);
        let last_start = if ended && starts.len() > 1 { starts[starts.len() - 1] } else { usize::MAX };
        for (i, &(a, b)) in spans.iter().enumerate().skip(HEAD_COLUMNS) {
            let field = &line[a..b];
            if !is_int(field) {
                continue;
            }
            // Paket sınırına DEĞEN alan güvenilmez: termal kipte cihaz sınırda
            // 1–3 baytı tekrarlıyor ya da yutuyor (gerçek kayıt, 76 alanlı
            // satırlarda bile "25"+"254" → "25254", "2"+"4" → "24", sınır
            // virgüldeyken de "," + "56" → 256'nın 2'si kayıp). Sınırda başlayan,
            // sınırı kesen ya da ayırıcısı sınırın hemen önünde/üstünde olan alan atılır.
            if starts.iter().skip(1).any(|&s| a <= s && s <= b + 1) {
                continue;
            }
            let index = if full {
                Some(i - HEAD_COLUMNS)
            } else if b < first_end {
                // Ayırıcısı (`,` b'de) ilk bildirimde: baştan sayılır.
                Some(i - HEAD_COLUMNS).filter(|&k| k < THERMAL_PIXELS)
            } else if a > last_start {
                // Önündeki ayırıcı son bildirimde: sondan sayılır.
                (THERMAL_PIXELS + i).checked_sub(spans.len())
            } else {
                None
            };
            if let (Some(k), Ok(v)) = (index, std::str::from_utf8(field).unwrap_or("").parse::<i32>()) {
                found.push((k, v));
            }
        }
        if found.is_empty() {
            return;
        }
        if self.thermal_pixels.len() != THERMAL_PIXELS {
            self.thermal_pixels = vec![None; THERMAL_PIXELS];
            self.thermal_age = vec![0; THERMAL_PIXELS];
        }
        for age in &mut self.thermal_age {
            *age = age.saturating_add(1);
        }
        for &(k, v) in &found {
            self.thermal_pixels[k] = Some(v);
            self.thermal_age[k] = 0;
        }
        let complete = found.len() == THERMAL_PIXELS;
        if complete {
            self.stats.thermal_frames += 1;
        }
        self.stats.thermal_pixels += found.len() as u64;
        if self.thermal.len() == THERMAL_QUEUE_MAX {
            self.thermal.pop_front();
        }
        self.thermal.push_back(ThermalUpdate {
            pixels: self.thermal_pixels.clone(),
            age: self.thermal_age.clone(),
            complete,
            fresh: found.len() as u32,
            head: head_fields(line).map(|h| h.to_vec()).unwrap_or_default(),
        });
    }

    /// Satırlar birden çok bildirime yayılıyor mu (kuyruk kesimi bu kipte açılır).
    pub fn multi_chunk(&self) -> bool {
        self.multi_chunk_lines >= MULTI_CHUNK_MIN
    }

    fn learn(&mut self, head: [i64; HEAD_COLUMNS]) {
        if self.heads.len() == LEARN_WINDOW {
            self.heads.pop_front();
        }
        self.heads.push_back(head);
        self.learned_since += 1;
        if self.heads.len() < LEARN_MIN || (self.learned_since < 10 && !self.anchors.is_empty()) {
            return;
        }
        self.learned_since = 0;
        let n = self.heads.len() as f64;
        let mut anchors = Vec::new();
        for idx in 0..HEAD_COLUMNS {
            let mut counts: Vec<(i64, usize)> = Vec::new();
            for h in &self.heads {
                match counts.iter_mut().find(|(v, _)| *v == h[idx]) {
                    Some((_, c)) => *c += 1,
                    None => counts.push((h[idx], 1)),
                }
            }
            if let Some(&(value, count)) = counts.iter().max_by_key(|(_, c)| *c) {
                if count as f64 / n >= ANCHOR_SHARE {
                    anchors.push((idx, value));
                }
            }
        }
        self.anchors = anchors;
    }

    fn is_row_start(&self, head: &[i64; HEAD_COLUMNS]) -> bool {
        !self.anchors.is_empty() && self.anchors.iter().all(|&(i, v)| head[i] == v)
    }

    /// Yalnız ilk 12 alanı `\r\n` ile yazar.
    fn head_line(fields: &[&[u8]]) -> Vec<u8> {
        let mut out = fields[..HEAD_COLUMNS].join(&b","[..]);
        out.extend_from_slice(b"\r\n");
        out
    }

    fn emit_complete(&mut self, line: Vec<u8>, starts: &[usize], out: &mut Vec<u8>) {
        let chunks = starts.len().max(1) as u32;
        if chunks > 1 {
            self.multi_chunk_lines = self.multi_chunk_lines.saturating_add(1);
        }
        if self.multi_chunk() && !self.anchors.is_empty() {
            // Satır başı radyoda kaybolduysa geriye yalnız termal devam kalır;
            // 12 alanı olsa bile kanal satırı DEĞİLDİR (ölçüldü: 13 sahte satır).
            if !head_fields(&line).is_some_and(|h| self.is_row_start(&h)) {
                self.stats.dropped += 1;
                return;
            }
        }
        self.stats.lines += 1;
        if chunks > 1 {
            self.stats.joined += 1;
        }
        if self.multi_chunk() && !self.anchors.is_empty() {
            let fields = line_fields(&line);
            if fields.len() > HEAD_COLUMNS && fields[..HEAD_COLUMNS].iter().all(|f| is_int(f)) {
                self.stats.tails_cut += 1;
                out.extend(Self::head_line(&fields));
                self.apply_thermal(&line, starts, true);
                return;
            }
        }
        out.extend(line);
    }

    /// Satır sonu gelmeden kapanan yarım satır: ilk 12 alan tamsa onlar çıkar.
    fn emit_truncated(&mut self, partial: Vec<u8>, starts: &[usize], out: &mut Vec<u8>) {
        let fields = line_fields(&partial);
        // 12. alanın bittiği ancak ardından virgül geldiyse kesindir; baş da
        // çapayı tutmalı (yarım kalan şey bir termal devam parçası olabilir).
        let head_ok = head_fields(&partial).is_some_and(|h| self.is_row_start(&h));
        if head_ok && fields.len() > HEAD_COLUMNS && fields[..HEAD_COLUMNS].iter().all(|f| is_int(f)) {
            self.stats.truncated += 1;
            self.stats.lines += 1;
            out.extend(Self::head_line(&fields));
            if self.multi_chunk() && !self.anchors.is_empty() {
                self.apply_thermal(&partial, starts, false);
            }
        } else {
            self.stats.dropped += 1;
        }
    }

    /// Bir bildirimi işler, tamamlanan satırları döner (boş olabilir).
    pub fn push(&mut self, chunk: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        if chunk.is_empty() {
            return out;
        }
        if let Some(head) = head_fields(chunk) {
            if self.partial.is_empty() {
                self.learn(head);
            } else if self.is_row_start(&head) {
                let partial = std::mem::take(&mut self.partial);
                let starts = std::mem::take(&mut self.partial_starts);
                self.emit_truncated(partial, &starts, &mut out);
            }
        }
        self.partial_starts.push(self.partial.len());
        self.partial.extend_from_slice(chunk);
        while let Some(pos) = self.partial.iter().position(|&b| b == b'\n') {
            let cut = pos + 1;
            let rest = self.partial.split_off(cut);
            let line = std::mem::replace(&mut self.partial, rest);
            let all = std::mem::take(&mut self.partial_starts);
            let starts: Vec<usize> = all.iter().copied().filter(|&s| s < cut).collect();
            // Kalan baytlar satırı bitiren bildirimin devamıdır: onun yeni başı 0.
            if !self.partial.is_empty() {
                self.partial_starts.push(0);
                self.partial_starts.extend(all.iter().filter(|&&s| s > cut).map(|&s| s - cut));
            }
            self.emit_complete(line, &starts, &mut out);
        }
        out
    }

    /// Akış sonu: bekleyen yarım satır olduğu gibi çıkar (veri yutulmaz).
    pub fn finish(&mut self) -> Vec<u8> {
        self.partial_starts.clear();
        std::mem::take(&mut self.partial)
    }
}

/// `bt-thermal` olay yükü — UI sözleşmesi (`ui/device/thermalView.js`):
/// `pixels` 64 elemanlı DİZİ (null = okunmadı), `age` 64 sayı, `head` 12 kanal.
pub fn thermal_payload(device_id: &str, update: &ThermalUpdate, rx_at_ms: u64) -> serde_json::Value {
    serde_json::json!({
        "deviceId": device_id,
        "pixels": update.pixels,
        "age": update.age,
        "complete": update.complete,
        "fresh": update.fresh,
        "head": update.head,
        "rx_at_ms": rx_at_ms,
    })
}

/// Kayıt dosyasını alım sınırlarıyla (`.arrivals.csv` ofsetleri) onarır.
///
/// `bounds`: parça BAŞLANGIÇ ofsetleri (sırasız olabilir; 0 ve veri dışı
/// olanlar yok sayılır). Bölüt başındaki taşınan baytlar (`carryBytes`) ilk
/// ofsetten önce kalır ve tek parça sayılır.
pub fn rejoin_recorded(data: &[u8], bounds: &[u64]) -> (Vec<u8>, RejoinStats) {
    let mut cuts: Vec<usize> = bounds
        .iter()
        .filter_map(|&b| usize::try_from(b).ok())
        .filter(|&b| b > 0 && b < data.len())
        .collect();
    cuts.sort_unstable();
    cuts.dedup();
    let mut rejoiner = LineRejoiner::new();
    let mut out = Vec::with_capacity(data.len());
    let mut start = 0usize;
    for cut in cuts.into_iter().chain(std::iter::once(data.len())) {
        out.extend(rejoiner.push(&data[start..cut]));
        start = cut;
    }
    out.extend(rejoiner.finish());
    (out, rejoiner.stats)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(i: i64) -> String {
        format!(
            "{},{},{},{},{},{},{},{},{},{},0,{}",
            -30 - i % 7, 1005 + i % 11, 280 + i % 9, i % 5 - 2, 10 + i % 7, -3 + i % 3,
            130 + i % 6, -190 + i % 4, -69 + i % 5, 30 + i, 80 + i % 8
        )
    }

    fn thermal(i: i64) -> String {
        (0..THERMAL_PIXELS as i64)
            .map(|k| (230 + (k + i) % 40).to_string())
            .collect::<Vec<_>>()
            .join(",")
    }

    /// Satırı ~104 baytlık bildirimlere böler (cihazın yaptığı gibi).
    fn packets(line: &str) -> Vec<Vec<u8>> {
        line.as_bytes().chunks(104).map(<[u8]>::to_vec).collect()
    }

    fn feed(r: &mut LineRejoiner, chunks: &[Vec<u8>]) -> String {
        let mut out = Vec::new();
        for c in chunks {
            out.extend(r.push(c));
        }
        String::from_utf8(out).unwrap()
    }

    #[test]
    fn tek_bildirimli_satirlar_bayt_bayt_ayni_kalir() {
        let mut r = LineRejoiner::new();
        let input: Vec<Vec<u8>> = (0..300).map(|i| format!("{}\r\n", row(i)).into_bytes()).collect();
        let expected: String = input.iter().map(|c| String::from_utf8(c.clone()).unwrap()).collect();
        assert_eq!(feed(&mut r, &input), expected);
        assert_eq!(r.anchors(), &[(10usize, 0i64)][..], "yalnız #11 = 0 çapa");
        assert!(!r.multi_chunk());
    }

    #[test]
    fn termal_satir_birlesir_ve_kuyrugu_kesilir() {
        let mut r = LineRejoiner::new();
        let mut chunks = Vec::new();
        for i in 0..100 {
            chunks.extend(packets(&format!("{},{}\r\n", row(i), thermal(i))));
        }
        let out = feed(&mut r, &chunks);
        let lines: Vec<&str> = out.lines().collect();
        assert_eq!(lines.len(), 100);
        // Çapa öğrenilene kadar (50 satır başı) satırlar olduğu gibi geçer.
        assert!(lines[60..].iter().all(|l| l.split(',').count() == HEAD_COLUMNS));
        assert_eq!(lines[80], row(80));
        // Çapa ilk 50 satır başından sonra öğrenilir; çok parçalı kip 3 satırda açılır.
        // Paket sınırını kesen iki alan dışında her satırın pikselleri okunur.
        assert!(r.stats.thermal_pixels >= 40 * 60, "{:?}", r.stats);
        assert_eq!(r.stats.dropped, 0);
        // Güncellemeler kuyrukta (üst sınırla) bekler; son güncelleme son satırındır.
        let frames = r.take_thermal();
        assert_eq!(frames.len(), THERMAL_QUEUE_MAX);
        let last = frames.last().unwrap();
        assert!(last.fresh >= 60, "{}", last.fresh);
        let want = pixels_of(99);
        for k in 0..THERMAL_PIXELS {
            if last.age[k] == 0 {
                assert_eq!(last.pixels[k], want[k], "taze piksel {k}");
            }
        }
        let head: Vec<i64> = row(99).split(',').map(|v| v.parse().unwrap()).collect();
        assert_eq!(last.head, head, "karenin satır başı (duruş) taşınır");
        assert!(r.take_thermal().is_empty(), "alınan kare kuyrukta kalmaz");
    }

    fn pixels_of(i: i64) -> Vec<Option<i32>> {
        thermal(i).split(',').map(|v| Some(v.parse().unwrap())).collect()
    }

    /// 100 eksiksiz satırla çapayı ve çok parçalı kipi kurar, kuyruğu boşaltır.
    fn warmed() -> LineRejoiner {
        warmed_with_last().0
    }

    /// `warmed` + ısınma sonundaki bileşik kare.
    fn warmed_with_last() -> (LineRejoiner, Vec<Option<i32>>) {
        let mut r = LineRejoiner::new();
        let mut chunks = Vec::new();
        for i in 0..100 {
            chunks.extend(packets(&format!("{},{}\r\n", row(i), thermal(i))));
        }
        feed(&mut r, &chunks);
        let last = r.take_thermal().pop().unwrap().pixels;
        (r, last)
    }

    #[test]
    fn ara_paketi_kaybolan_satirin_bas_ve_son_pikselleri_yerine_yazilir() {
        let (mut r, before) = warmed_with_last();
        let line = format!("{},{}\r\n", row(500), thermal(500));
        let p = packets(&line);
        assert_eq!(p.len(), 3);
        let out = feed(&mut r, &[p[0].clone(), p[2].clone()]);
        assert_eq!(out.lines().collect::<Vec<_>>(), vec![row(500).as_str()]);
        let ups = r.take_thermal();
        assert_eq!(ups.len(), 1);
        let up = &ups[0];
        assert!(!up.complete);
        let want = pixels_of(500);
        let mut fresh = 0;
        for k in 0..THERMAL_PIXELS {
            if up.age[k] == 0 {
                fresh += 1;
                assert_eq!(up.pixels[k], want[k], "piksel {k} yanlış yere yazıldı");
            } else {
                assert_eq!(up.pixels[k], before[k], "okunmayan piksel {k} eski değerini korur");
            }
        }
        assert_eq!(fresh, up.fresh);
        // İlk bildirimde baş + birkaç piksel, son bildirimde ~20 piksel kalır.
        assert!(up.age[0] == 0 && up.age[63] == 0, "{:?}", up.age);
        assert!(fresh > 20 && fresh < 64, "{fresh}");
    }

    #[test]
    fn sonu_kaybolan_satir_yalniz_bastan_yazar() {
        let mut r = warmed();
        let p = packets(&format!("{},{}\r\n", row(600), thermal(600)));
        // Son paket kayboldu; sonraki satırın başı yarım satırı kapatır.
        let next = packets(&format!("{},{}\r\n", row(601), thermal(601)));
        let mut chunks = vec![p[0].clone(), p[1].clone()];
        chunks.extend(next);
        feed(&mut r, &chunks);
        let ups = r.take_thermal();
        assert_eq!(ups.len(), 2, "yarım satır + eksiksiz satır");
        let up = &ups[0];
        let want = pixels_of(600);
        // Yalnız ilk bildirimdeki pikseller: bitişik ikinci bildirim de
        // olabilirdi ama kaybın yeri bilinmediği için yazılmaz.
        let fresh: Vec<usize> = (0..THERMAL_PIXELS).filter(|&k| up.age[k] == 0).collect();
        assert!(!fresh.is_empty() && fresh[0] == 0);
        assert!(fresh.windows(2).all(|w| w[1] == w[0] + 1), "yalnız baştan ardışık");
        for &k in &fresh {
            assert_eq!(up.pixels[k], want[k]);
        }
        assert!(ups[1].fresh >= 60, "{}", ups[1].fresh);
        // Kesik son alan yazılmaz: ilk bildirimin son alanı bölünmüşse atlanır.
        let first_fields = std::str::from_utf8(&p[0]).unwrap().split(',').count();
        let cut_pixel = first_fields - 1 - HEAD_COLUMNS;
        assert!(fresh.iter().all(|&k| k < cut_pixel), "kesik alan {cut_pixel} yazılmamalı: {fresh:?}");
    }

    #[test]
    fn paket_sinirinda_tekrarlanan_bayt_pikseli_bozmaz() {
        let (mut r, _) = warmed_with_last();
        // Sınırı sayının ortasına düşen satır (virgülde bölünen satır sınamaz).
        let i = (800..900)
            .find(|&i| !packets(&format!("{},{}\r\n", row(i), thermal(i)))[0].ends_with(b","))
            .unwrap();
        let line = format!("{},{}\r\n", row(i), thermal(i));
        let mut p = packets(&line);
        // Cihazın yaptığı gibi: ikinci paket, birincinin yarım kalan sayısını
        // yeniden gönderir ("25" + "254" → "25254"); alan sayısı 76 kalır.
        let tail_of_first = p[0].rsplit(|&b| b == b',').next().unwrap().to_vec();
        assert!(!tail_of_first.is_empty(), "sınama satırı sınırı sayının ortasına düşürmeli");
        let mut second = tail_of_first.clone();
        second.extend_from_slice(&p[1]);
        p[1] = second;
        feed(&mut r, &p);
        let up = r.take_thermal().pop().unwrap();
        let want = pixels_of(i);
        for k in 0..THERMAL_PIXELS {
            if up.age[k] == 0 {
                assert_eq!(up.pixels[k], want[k], "sınırdaki bozuk alan piksel {k} olarak yazıldı");
            }
        }
        assert!(up.fresh < THERMAL_PIXELS as u32 && up.fresh >= 60, "{}", up.fresh);
    }

    #[test]
    fn olay_yuku_dizi_tasir() {
        let mut r = warmed();
        feed(&mut r, &packets(&format!("{},{}\r\n", row(700), thermal(700))));
        let up = r.take_thermal().pop().unwrap();
        let v = thermal_payload("cihaz", &up, 42);
        // 0.4.907 kusuru: `pixels` alanına bütün güncelleme nesnesi gidiyordu.
        assert_eq!(v["pixels"].as_array().map(Vec::len), Some(THERMAL_PIXELS));
        assert_eq!(v["age"].as_array().map(Vec::len), Some(THERMAL_PIXELS));
        assert_eq!(v["head"].as_array().map(Vec::len), Some(HEAD_COLUMNS));
        assert_eq!(v["pixels"][0], serde_json::json!(230 + 700 % 40));
        assert_eq!(v["rx_at_ms"], 42);
    }

    #[test]
    fn manyetik_kipte_termal_kare_cikmaz() {
        let mut r = LineRejoiner::new();
        let input: Vec<Vec<u8>> = (0..200).map(|i| format!("{}\r\n", row(i)).into_bytes()).collect();
        feed(&mut r, &input);
        assert!(r.take_thermal().is_empty());
        assert_eq!(r.stats.thermal_frames, 0);
    }

    #[test]
    fn kayip_ara_paket_sonraki_satiri_bozmaz() {
        let mut r = LineRejoiner::new();
        let mut chunks = Vec::new();
        for i in 0..200 {
            let mut p = packets(&format!("{},{}\r\n", row(i), thermal(i)));
            // Her üç satırdan birinin devam paketleri radyoda kayboluyor.
            if i >= 80 && i % 3 == 0 {
                p.truncate(1);
            }
            chunks.extend(p);
        }
        let out = feed(&mut r, &chunks);
        let lines: Vec<&str> = out.lines().collect();
        assert_eq!(lines.len(), 200, "{:?}", r.stats);
        for (i, l) in lines.iter().enumerate() {
            // Çapa öğrenilmeden önceki satırlar kuyruklarıyla geçer; baş hep doğru.
            let head: Vec<&str> = l.split(',').take(HEAD_COLUMNS).collect();
            assert_eq!(head.join(","), row(i as i64), "satır {i}");
            if i >= 60 {
                assert_eq!(*l, row(i as i64), "satır {i}");
            }
        }
        assert_eq!(r.stats.truncated, 40);
    }

    #[test]
    fn basi_kaybolan_satirin_devami_kanal_satiri_sayilmaz() {
        let mut r = LineRejoiner::new();
        let mut chunks = Vec::new();
        let mut kept = Vec::new();
        for i in 0..200 {
            let mut p = packets(&format!("{},{}\r\n", row(i), thermal(i)));
            if i >= 80 && i % 7 == 0 {
                p.remove(0); // satır başı paketi radyoda kayboldu
            } else {
                kept.push(i);
            }
            chunks.extend(p);
        }
        let out = feed(&mut r, &chunks);
        let lines: Vec<&str> = out.lines().collect();
        let tail = &lines[lines.len() - 100..];
        let expected: Vec<String> = kept[kept.len() - 100..].iter().map(|&i| row(i)).collect();
        assert_eq!(tail, expected.iter().map(String::as_str).collect::<Vec<_>>().as_slice());
        assert_eq!(r.stats.dropped, 17, "{:?}", r.stats);
    }

    #[test]
    fn devam_paketi_satir_basi_sanilmaz() {
        // Devam paketi 12+ sayısal alanla başlasa da #11 sütunu 0 değildir.
        let mut r = LineRejoiner::new();
        let mut chunks = Vec::new();
        for i in 0..120 {
            chunks.extend(packets(&format!("{},{}\r\n", row(i), thermal(i))));
        }
        feed(&mut r, &chunks);
        assert_eq!(r.stats.truncated, 0);
        assert_eq!(r.stats.lines, 120);
    }

    #[test]
    fn kayit_sinirlariyla_onarim_canli_yolla_ayni() {
        let mut data = Vec::new();
        let mut bounds = Vec::new();
        let mut live = LineRejoiner::new();
        let mut live_out = Vec::new();
        for i in 0..150 {
            let mut p = packets(&format!("{},{}\r\n", row(i), thermal(i)));
            if i % 4 == 1 {
                p.truncate(2);
            }
            for c in p {
                bounds.push(data.len() as u64);
                data.extend(&c);
                live_out.extend(live.push(&c));
            }
        }
        live_out.extend(live.finish());
        let (fixed, stats) = rejoin_recorded(&data, &bounds);
        assert_eq!(fixed, live_out);
        assert_eq!(stats, live.stats);
    }

    #[test]
    fn capa_yoksa_dokunmaz() {
        // #11 sütunu sabit olmayan başka bir cihaz: çıktı girdinin aynısı.
        let mut r = LineRejoiner::new();
        let input: Vec<Vec<u8>> = (0..200)
            .flat_map(|i| {
                let fields: Vec<String> = (0..80).map(|k| ((i * 7 + k * 13) % 997).to_string()).collect();
                packets(&format!("{}\r\n", fields.join(",")))
            })
            .collect();
        let expected: Vec<u8> = input.concat();
        let out = feed(&mut r, &input);
        assert_eq!(out.as_bytes(), &expected[..]);
    }

    /// Gerçek kayıt üzerinde ölçüm (elle: `VOTEX_REJOIN_FILE=<.bin> cargo test
    /// --lib gercek_kayit -- --ignored --nocapture`).
    #[test]
    #[ignore]
    fn gercek_kayit_olcumu() {
        let Ok(path) = std::env::var("VOTEX_REJOIN_FILE") else { return };
        let data = std::fs::read(&path).unwrap();
        let arrivals = std::fs::read_to_string(path.replace(".bin", ".arrivals.csv")).unwrap();
        let bounds: Vec<u64> = arrivals
            .lines()
            .skip(1)
            .filter_map(|l| l.split(',').nth(1)?.trim().parse().ok())
            .collect();
        let (fixed, stats) = rejoin_recorded(&data, &bounds);
        if let Ok(out) = std::env::var("VOTEX_REJOIN_OUT") {
            std::fs::write(out, &fixed).unwrap();
        }
        let text = String::from_utf8_lossy(&fixed);
        let twelve = text.lines().filter(|l| l.split(',').count() == HEAD_COLUMNS).count();
        let old = String::from_utf8_lossy(&data).lines().filter(|l| l.split(',').count() == HEAD_COLUMNS).count();
        println!("eski 12 alanlı satır {old} · onarılmış {twelve} · toplam satır {} · {:?}", text.lines().count(), stats);
        // Termal kapsam: piksel başına okuma sayısı, yaş ve sıçrama (yanlış
        // yere yazılan piksel komşu kareye göre büyük sıçrama yapar).
        let mut cuts: Vec<usize> = bounds.iter().map(|&b| b as usize).filter(|&b| b > 0 && b < data.len()).collect();
        cuts.sort_unstable();
        cuts.dedup();
        let mut r = LineRejoiner::new();
        // VOTEX_THERMAL_OUT: termal olay yüklerini JSONL olarak yazar (UI denemesi).
        let mut thermal_out = std::env::var("VOTEX_THERMAL_OUT").ok().map(|p| std::fs::File::create(p).unwrap());
        let mut counts = [0u32; THERMAL_PIXELS];
        let mut ages: Vec<u32> = Vec::new();
        let (mut jumps, mut steps) = (0u32, 0u32);
        let mut prev: Vec<Option<i32>> = vec![None; THERMAL_PIXELS];
        let mut start = 0usize;
        for cut in cuts.into_iter().chain(std::iter::once(data.len())) {
            r.push(&data[start..cut]);
            start = cut;
            for up in r.take_thermal() {
                if let Some(out) = thermal_out.as_mut() {
                    use std::io::Write;
                    writeln!(out, "{}", thermal_payload("kayit", &up, 0)).unwrap();
                }
                for k in 0..THERMAL_PIXELS {
                    if up.age[k] == 0 {
                        counts[k] += 1;
                        if let (Some(a), Some(b)) = (prev[k], up.pixels[k]) {
                            steps += 1;
                            if (a - b).abs() > 30 {
                                jumps += 1;
                            }
                        }
                        prev[k] = up.pixels[k];
                    }
                }
                ages.extend(up.age.iter().copied());
            }
        }
        ages.sort_unstable();
        let pct = |q: f64| ages.get(((ages.len() as f64 - 1.0) * q) as usize).copied().unwrap_or(0);
        for row in 0..8 {
            println!("satır {row}: {:?}", &counts[row * 8..row * 8 + 8]);
        }
        println!("yaş p50 {} p90 {} max {} · >3 °C sıçrama {jumps}/{steps}", pct(0.5), pct(0.9), pct(1.0));
    }
}
