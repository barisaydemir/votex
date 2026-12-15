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
    /// Kuyruğu tam 64 değer olan satır (eksiksiz termal kare).
    pub thermal_frames: u64,
}

/// Bildirim parçalarından satır kuran onarıcı (bağlantı ya da kayıt başına bir tane).
#[derive(Debug, Default)]
pub struct LineRejoiner {
    partial: Vec<u8>,
    partial_chunks: u32,
    heads: VecDeque<[i64; HEAD_COLUMNS]>,
    learned_since: usize,
    anchors: Vec<(usize, i64)>,
    multi_chunk_lines: u32,
    pub stats: RejoinStats,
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

    fn emit_complete(&mut self, line: Vec<u8>, chunks: u32, out: &mut Vec<u8>) {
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
                let tail = &fields[HEAD_COLUMNS..];
                if tail.len() == THERMAL_PIXELS && tail.iter().all(|f| is_int(f)) {
                    self.stats.thermal_frames += 1;
                }
                out.extend(Self::head_line(&fields));
                return;
            }
        }
        out.extend(line);
    }

    /// Satır sonu gelmeden kapanan yarım satır: ilk 12 alan tamsa onlar çıkar.
    fn emit_truncated(&mut self, partial: Vec<u8>, out: &mut Vec<u8>) {
        let fields = line_fields(&partial);
        // 12. alanın bittiği ancak ardından virgül geldiyse kesindir; baş da
        // çapayı tutmalı (yarım kalan şey bir termal devam parçası olabilir).
        let head_ok = head_fields(&partial).is_some_and(|h| self.is_row_start(&h));
        if head_ok && fields.len() > HEAD_COLUMNS && fields[..HEAD_COLUMNS].iter().all(|f| is_int(f)) {
            self.stats.truncated += 1;
            self.stats.lines += 1;
            out.extend(Self::head_line(&fields));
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
                self.partial_chunks = 0;
                self.emit_truncated(partial, &mut out);
            }
        }
        self.partial.extend_from_slice(chunk);
        self.partial_chunks += 1;
        while let Some(pos) = self.partial.iter().position(|&b| b == b'\n') {
            let rest = self.partial.split_off(pos + 1);
            let line = std::mem::replace(&mut self.partial, rest);
            let chunks = self.partial_chunks;
            self.partial_chunks = u32::from(!self.partial.is_empty());
            self.emit_complete(line, chunks, &mut out);
        }
        out
    }

    /// Akış sonu: bekleyen yarım satır olduğu gibi çıkar (veri yutulmaz).
    pub fn finish(&mut self) -> Vec<u8> {
        self.partial_chunks = 0;
        std::mem::take(&mut self.partial)
    }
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
        assert!(r.stats.thermal_frames >= 40, "{:?}", r.stats);
        assert_eq!(r.stats.dropped, 0);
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
    }
}
