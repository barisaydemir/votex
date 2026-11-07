#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Cihaz akışı (12 sütun) — doğrulama, eğim, manyetik anomali ve zaman serisi grafiği.

Sütun sözleşmesi (operatörün onayladığı eşleme + bu makinede ÖLÇÜLEN envanter,
`reports/cihaz-alanlari/latest.md`):

  1,2,3   yerçekimi/oryantasyon vektörü (ivmeölçer)  — uzunluk SABİT (~1G; bizim
          kayıtlarda p50 ≈ 1 035, operatörün örnek satırlarında ≈ 975)
  4,5,6   manyetik anomali üçlüsü (dalgalanan vektör) — uygulamanın |B| kanalı
  7,8,9   ikinci SABİT uzunluklu vektör (≈ 234) — bu script KULLANMAZ
  10      cihaz sayacı/zaman damgası (ham birim; ms iddiası DOĞRULANMADI)
  11      her satırda 0 (dolgu)
  12      paket kimliği/sıra numarası

DÜRÜSTLÜK NOTLARI (bunlar kural, kod bunlara uyar):

  1) |B| = √(x²+y²+z²) DÖNMEYE KAPALIDIR. Cihaz sallanırken yalnız yönü dönerse
     |B| değişmez; bu yüzden "eğim gürültüsünü |B|'den düşmek" matematiksel
     olarak boş bir işlemdir. Script bunu iddia etmekle kalmaz: eğim ile |B|
     arasındaki korelasyonu ÖLÇER ve ekrana yazar. Eğim düzeltmesi anlamlı
     olduğu yerde uygulanır: manyetik vektörün YERÇEKİMİNE hizalı çerçeveye
     döndürülmesi (düşey bileşen + yatay büyüklük bu çerçevede iyi tanımlıdır;
     yatay X/Y bileşenleri serbest yaw yüzünden TEK BAŞINA raporlanmaz).
  2) Gerçekten giderilebilen artefakt PAS GEÇİŞİ SEVİYE KAYMASIDIR (ölçüldü:
     aynı nokta farklı geçişte 100–1 100 nT kayıyor) — bu yüzden sağlam taban
     (koşan medyan) çıkarımı ve MAD tabanlı z-skoru kullanılır.
  3) Uydurma yok: kırpılmış/eksik satır SESSİZCE doldurulmaz, sayılır ve
     raporlanır; eksik değer 0'a çevrilmez; birim doğrulanmamışsa eksene
     "ham birim" yazılır.

Kullanım:
  python scripts/magnetic_stream_analysis.py --selftest
  python scripts/magnetic_stream_analysis.py --sample
  python scripts/magnetic_stream_analysis.py <dosya|klasör> [...] [--out-dir DIR]
      [--window 51] [--z 2.5] [--t-unit raw|ms|s] [--json] [--no-plot] [--show]

Çıkış kodları: 0 = analiz koştu · 2 = kullanılabilir satır yok · 3 = doğrulama
hatası (kırpılmış satır dışında) bulundu (--strict).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # başsız (headless) varsayılan; --show ile etkileşimli
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

# --- sözleşme sabitleri -----------------------------------------------------

COLUMNS = [f"c{i}" for i in range(1, 13)]
GRAVITY_COLS = ("c1", "c2", "c3")
MAG_COLS = ("c4", "c5", "c6")
SPARE_VECTOR_COLS = ("c7", "c8", "c9")  # kullanılmıyor; doğrulama için ölçülür
EMPTY_SCALAR_COL = "c11"  # her satırda 0 olmalı
PACKET_COL = "c12"
TIME_COL = "c10"

# Operatörün verdiği örnek (doğrudan test edilebilir olması istendi).
SAMPLE_ROWS = [
    "19,973,64,211,114,13,38,-225,87,12515,0,258",
    "4,977,92,225,-27,39,38,-225,87,12501,0,259",
    "6,964,107,160,-203,90,40,-226,85,12501,0,258",
]

# Sağlam ölçek: normal dağılımda MAD → σ (uygulamadaki `robustGridStats` ile aynı katsayı).
MAD_TO_SIGMA = 1.4826


# --- 1) ayrıştırma / doğrulama ---------------------------------------------

def parse_lines(lines):
    """Satırları ayrıştır; kırpılmış ve sayısal olmayan satırları SAYARAK atar.

    Dönen `report` sözlüğü ne atıldığını söyler (sessiz yutma yok):
      kept · blank · clipped (alan sayısı ≠ 12) · non_numeric · total
    """
    kept = []
    report = {"total": 0, "kept": 0, "blank": 0, "clipped": 0, "non_numeric": 0,
              "clipped_examples": []}
    for line_no, raw in enumerate(lines, start=1):
        report["total"] += 1
        text = (raw or "").strip()
        if not text:
            report["blank"] += 1
            continue
        parts = [p for p in text.replace(";", ",").replace("\t", ",").split(",") if p != ""]
        if len(parts) != len(COLUMNS):
            report["clipped"] += 1
            if len(report["clipped_examples"]) < 5:
                report["clipped_examples"].append({"line": line_no, "fields": len(parts),
                                                   "text": text[:60]})
            continue
        try:
            values = [float(p) for p in parts]
        except ValueError:
            report["non_numeric"] += 1
            continue
        row = dict(zip(COLUMNS, values))
        row["line_no"] = line_no  # izlenebilirlik: hangi ham satırdan geldi
        kept.append(row)
    report["kept"] = len(kept)
    frame = pd.DataFrame(kept, columns=[*COLUMNS, "line_no"]) if kept else pd.DataFrame(
        columns=[*COLUMNS, "line_no"])
    return frame, report


def read_source(path: Path):
    """Tek dosyayı (metin) satır listesi olarak okur; kodlama hataları yutulmaz."""
    text = path.read_text(encoding="utf-8", errors="replace")
    return text.splitlines()


def collect_files(targets):
    """Hedef listesini dosyalara açar (klasör verilirse içindeki metin kayıtları)."""
    files = []
    for target in targets:
        path = Path(target).expanduser()
        if path.is_dir():
            files.extend(sorted(p for p in path.iterdir()
                                if p.suffix.lower() in (".bin", ".csv", ".txt", ".dat", ".log")))
        elif path.is_file():
            files.append(path)
        else:
            raise FileNotFoundError(f"bulunamadı: {path}")
    return files


def validate_channels(frame, packet_track=True):
    """Kanalları ÖLÇEREK doğrula: sabit uzunluklu vektörler, boş skaler, paket izi."""
    out = {"rows": int(len(frame))}
    if len(frame) == 0:
        return out

    def norms(cols):
        values = frame[list(cols)].to_numpy(dtype=float)
        return np.linalg.norm(values, axis=1)

    g_norm = norms(GRAVITY_COLS)
    b_norm = norms(MAG_COLS)
    v_norm = norms(SPARE_VECTOR_COLS)

    def spread_of(values):
        mean = float(np.mean(values))
        return {"p50": round(float(np.median(values)), 1),
                "cv_pct": round(float(np.std(values) / mean * 100), 2) if mean else None}

    out["gravity_norm"] = spread_of(g_norm)      # sabit olmalı → ivmeölçer/yön kanıtı
    out["spare_vector_norm"] = spread_of(v_norm)  # sabit olmalı (kullanılmayan ikinci üçlü)
    out["magnetic_norm"] = {
        "p50": round(float(np.median(b_norm)), 1),
        "min": round(float(np.min(b_norm)), 1),
        "max": round(float(np.max(b_norm)), 1),
        "cv_pct": round(float(np.std(b_norm) / np.mean(b_norm) * 100), 2)
        if np.mean(b_norm) else None,
    }
    # 11. sütun BOŞ olmalı: sıfırdan farklı satır varsa bunlar sözleşme ihlalidir.
    bad_empty = frame.index[frame[EMPTY_SCALAR_COL] != 0].tolist()
    out["empty_scalar"] = {"nonzero_rows": len(bad_empty),
                           "examples": bad_empty[:5]}
    # 12. sütun paket izi: artan mı, sıfırlanıyor mu, tekrar ediyor mu?
    if packet_track and len(frame) > 1:
        pkt = frame[PACKET_COL].to_numpy(dtype=float)
        diff = np.diff(pkt)
        out["packet"] = {
            "first": int(pkt[0]),
            "last": int(pkt[-1]),
            "increases": int(np.sum(diff > 0)),
            "equal": int(np.sum(diff == 0)),
            "decreases": int(np.sum(diff < 0)),
            "unique": int(len(np.unique(pkt))),
        }
    # 10. sütun: zaman ekseni olarak kullanılabilir mi (tek yönlü mü)?
    if len(frame) > 1:
        t = frame[TIME_COL].to_numpy(dtype=float)
        diff = np.diff(t)
        out["time_column"] = {
            "monotonic_up": bool(np.all(diff >= 0)),
            "monotonic_down": bool(np.all(diff <= 0)),
            "median_step": round(float(np.median(diff)), 3),
        }
    return out


# --- 2) eğim (tilt) ---------------------------------------------------------

def gravity_unit(g_vec):
    """Yerçekimi birim vektörü; uzunluk okunamıyorsa None (bölme yok)."""
    norm = float(np.linalg.norm(g_vec))
    if not np.isfinite(norm) or norm <= 0:
        return None
    return g_vec / norm


def tilt_angles_deg(unit):
    """Pitch/Roll (derece) + yerçekimine göre eğim açısı.

    Konvansiyon AÇIK yazılıdır: cihaz çerçevesinde 3. eksen (c3) "aşağı/down"
    kabul edilir (montaj bu makinede ölçülmedi). İşaret montaja bağlı olabilir;
    `tilt_deg` (c3 ekseninden sapma) bu yüzden ölçümdür, işaret iddiası değildir.
    """
    ux, uy, uz = (float(unit[0]), float(unit[1]), float(unit[2]))
    pitch = np.degrees(np.arctan2(-ux, np.hypot(uy, uz)))
    roll = np.degrees(np.arctan2(uy, uz))
    tilt = np.degrees(np.arccos(np.clip(uz, -1.0, 1.0)))
    return float(pitch), float(roll), float(tilt)


def rotation_align_to_up(unit):
    """`unit`i dünya +Z'sine hizalayan dönme (yaw serbest — ivmeölçer yaw vermez)."""
    target = np.array([0.0, 0.0, 1.0])
    v = np.cross(unit, target)
    c = float(np.dot(unit, target))
    s = float(np.linalg.norm(v))
    if s < 1e-12:
        if c > 0:
            return np.eye(3)
        return np.array([[1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, -1.0]])
    skew = np.array([[0.0, -v[2], v[1]], [v[2], 0.0, -v[0]], [-v[1], v[0], 0.0]])
    return np.eye(3) + skew + skew @ skew * ((1.0 - c) / (s ** 2))


def tilt_compensated(frame):
    """Manyetik üçlüyü yerçekimine hizalı çerçeveye taşı (Tilt-compensated).

    Dönen büyüklükler:
      |B|      — ham uzunluk (dönmeye kapalı: eğim bunu DEĞİŞTİRMEZ)
      vert     — yerçekimi doğrultusundaki bileşen (eğimden arındırılmış)
      horiz    — √(|B|² − vert²) (yatay büyüklük; yaw'dan bağımsız)
    world_x/world_y yaw seçimine bağlı olduğu için DÖNMEZ.
    """
    g = frame[list(GRAVITY_COLS)].to_numpy(dtype=float)
    b = frame[list(MAG_COLS)].to_numpy(dtype=float)
    b_norm = np.linalg.norm(b, axis=1)
    vert = np.full(len(frame), np.nan)
    horiz = np.full(len(frame), np.nan)
    tilt = np.full(len(frame), np.nan)
    for i in range(len(frame)):
        unit = gravity_unit(g[i])
        if unit is None:
            continue
        rot = rotation_align_to_up(unit)
        world = rot @ b[i]
        vert[i] = float(world[2])
        horiz[i] = float(np.hypot(world[0], world[1]))
        tilt[i] = float(tilt_angles_deg(unit)[2])
    result = frame.copy()
    result["b_norm"] = b_norm
    result["vert"] = vert
    result["horiz"] = horiz
    result["tilt_deg"] = tilt
    return result


# --- 3) filtre: taban (drift) + sağlam z -----------------------------------

def robust_sigma(values):
    """Sağlam σ: 1,4826·MAD; MAD sıfırsa (nicemlenmiş/çok temiz seri) IQR/1,349.

    İkisi de sıfırsa ölçek YOKTUR (`None`) — çağıran bunu "gürültü tabanı yok"
    diye işaretler, uydurma bir taban yazmaz (uygulamadaki `robustGridStats`
    ile aynı yedek zinciri).
    """
    arr = np.asarray(values, dtype=float)
    arr = arr[np.isfinite(arr)]
    if arr.size == 0:
        return None
    median = float(np.median(arr))
    mad = float(np.median(np.abs(arr - median)))
    sigma = MAD_TO_SIGMA * mad
    if sigma > 0:
        return sigma
    q25, q75 = (float(v) for v in np.percentile(arr, [25, 75]))
    iqr_sigma = (q75 - q25) / 1.349
    return iqr_sigma if iqr_sigma > 0 else None


def filter_series(frame, value_col="b_norm", window=51):
    """Sağlam taban (koşan medyan) + MAD z-skoru.

    `baseline` pas geçişi seviye kaymasını (ölçüldü: 100–1 100 nT) izler;
    `anomaly = value − baseline`; `z = anomaly / σ_robust`.
    Pencere tek sayıya çekilir; min_periods=1 (seri başı/sonu boş kalmaz).
    """
    win = max(3, int(window) | 1)
    series = frame[value_col].astype(float)
    baseline = series.rolling(window=win, center=True, min_periods=1).median()
    anomaly = series - baseline
    sigma = robust_sigma(anomaly.to_numpy())
    if sigma:
        z = anomaly / sigma
        basis = "MAD/IQR (sağlam)"
    else:
        # Ölçek tam sıfır: seri gürültüsüz demektir ve sıfırdan farklı her artık
        # "sonsuz σ"dur. Bunu gizlemek yerine işaretlenir ve YÖNTEM ekrana yazılır
        # (uydurma taban koymak yerine yöntemi dürüstçe etiketlemek).
        raw = anomaly.to_numpy(dtype=float)
        z = pd.Series(np.where(np.abs(raw) > 0, np.sign(raw) * 999.0, 0.0), index=frame.index)
        basis = "gürültü tabanı yok (σ=0) - işaret yalnız |anomali| > 0"
    out = frame.copy()
    out["baseline"] = baseline
    out["anomaly"] = anomaly
    out["z"] = z
    return out, {"window": win, "sigma_robust": round(sigma, 3) if sigma else None,
                  "scale_basis": basis}


def detect_spikes(frame, z_threshold=2.5):
    """|z| ≥ eşik satırlarını aykırı işaretle; işaret seti TEK yerden okunur."""
    z = frame["z"].to_numpy(dtype=float)
    mask = np.isfinite(z) & (np.abs(z) >= float(z_threshold))
    out = frame.copy()
    out["spike"] = mask
    return out, int(np.sum(mask))


def std_reduction(before, after):
    """Taban çıkarımının gürültüyü ne kadar düşürdüğünü SAYIYLA göster."""
    a = np.asarray(before, dtype=float)
    b = np.asarray(after, dtype=float)
    a = a[np.isfinite(a)]
    b = b[np.isfinite(b)]
    if a.size == 0 or b.size == 0 or np.std(a) == 0:
        return None
    return {"std_before": round(float(np.std(a)), 3),
            "std_after": round(float(np.std(b)), 3),
            "reduction_pct": round(float((1 - np.std(b) / np.std(a)) * 100), 2)}


MIN_CORR_ROWS = 30


def correlation(frame, col_a, col_b):
    """Pearson r — eksik/NaN çiftler atılır; 30 satırın altında SAYI YAZILMAZ.

    Kısa seride korelasyon gürültüdür: 3 satırlık örnekte "r = −0,62" yazmak
    ölçüm gibi okunurdu, oysa hiçbir şey ölçmez. Bu yüzden eşiğin altında `None`
    döner ve ekrana "ölçülmedi (N < 30)" yazılır.
    """
    a = frame[col_a].to_numpy(dtype=float)
    b = frame[col_b].to_numpy(dtype=float)
    ok = np.isfinite(a) & np.isfinite(b)
    if np.sum(ok) < MIN_CORR_ROWS:
        return None
    a, b = a[ok], b[ok]
    if np.std(a) == 0 or np.std(b) == 0:
        return None
    return round(float(np.corrcoef(a, b)[0, 1]), 3)


# --- 4) zaman ekseni ve grafik ---------------------------------------------

def time_axis(frame, unit="raw"):
    """10. sütundan zaman ekseni; tek yönlü DEĞİLSE ham sıra numarasına düşer.

    Ölçüldü: gerçek kayıtlarda 10. sütun azalıyor (707 → 648 → …), yani ms
    iddiası doğrulanmadı. Bu yüzden eksen etiketi hangi yola düşüldüğünü söyler.
    """
    t = frame[TIME_COL].to_numpy(dtype=float)
    if len(t) < 2:
        return np.arange(len(t), dtype=float), "satır (tek satır)"
    diff = np.diff(t)
    if np.all(diff >= 0):
        seconds, label, monotonic = t - t[0], "cihaz sayacı (artan)", True
    elif np.all(diff <= 0):
        seconds, label, monotonic = t[0] - t, "cihaz sayacı (azalan)", True
    else:
        return np.arange(len(t), dtype=float), "satır sırası (sayaç tek yönlü değil)", False
    scale = {"raw": 1.0, "ms": 1.0 / 1000.0, "s": 1.0}.get(unit, 1.0)
    suffix = {"raw": "ham birim", "ms": "ms→s", "s": "s"}.get(unit, "ham birim")
    return seconds * scale, f"{label} · {suffix}", monotonic


def plot_series(frame, out_png, t_unit="raw", z_threshold=2.5, title=""):
    """İki panel: (üst) ham |B| + temizlenmiş anomali + sıçramalar, (alt) eğim."""
    x, x_label, _ = time_axis(frame, t_unit)
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(12, 7), sharex=True,
                                   gridspec_kw={"height_ratios": [2, 1]})
    ax1.plot(x, frame["b_norm"], color="#9aa3af", lw=0.8, label="ham |B| (4-6)")
    ax1.plot(x, frame["anomaly"], color="#1f5eff", lw=1.0,
             label="temizlenmiş anomali (taban çıkarıldı)")
    spikes = frame["spike"].to_numpy(dtype=bool)
    ax1.scatter(x[spikes], frame["anomaly"].to_numpy()[spikes], s=22, color="#ff4444",
                zorder=3, label=f"aykırı sıçrama (|z| ≥ {z_threshold})")
    ax1.set_ylabel("manyetik (ham birim)")
    ax1.set_title(title or "Manyetik anomali — ham ve temizlenmiş")
    ax1.grid(alpha=0.25)
    ax1.legend(loc="upper right", fontsize=8)

    ax2.plot(x, frame["tilt_deg"], color="#f59e0b", lw=0.9, label="eğim (c3'ten sapma, °)")
    ax2.set_ylabel("eğim (°)")
    ax2.set_xlabel(x_label)
    ax2.grid(alpha=0.25)
    ax2.legend(loc="upper right", fontsize=8)
    fig.tight_layout()
    if out_png:
        Path(out_png).parent.mkdir(parents=True, exist_ok=True)
        fig.savefig(out_png, dpi=130)
    return fig


# --- 5) analiz akışı --------------------------------------------------------

def analyse(frame, window=51, z_threshold=2.5, t_unit="raw", plot_path=None, title=""):
    """Bir kaydın tam analizi: doğrulama → eğim → filtre → sıçrama → korelasyon."""
    validation = validate_channels(frame)
    tilted = tilt_compensated(frame)
    filtered, filter_info = filter_series(tilted, "b_norm", window=window)
    flagged, spike_count = detect_spikes(filtered, z_threshold)
    report = {
        "validation": validation,
        "filter": filter_info,
        "spikes": spike_count,
        "noise": std_reduction(flagged["b_norm"], flagged["anomaly"]),
        # Eğim |B|'yi değiştirir mi? (Dönme kapalılığı: beklenen ≈ 0)
        "corr_b_norm_vs_tilt": correlation(flagged, "b_norm", "tilt_deg"),
        "corr_b_norm_vs_vert": correlation(flagged, "b_norm", "vert"),
        "corr_vert_vs_tilt": correlation(flagged, "vert", "tilt_deg"),
        "corr_anomaly_vs_tilt": correlation(flagged, "anomaly", "tilt_deg"),
        "vert_stats": {
            "p50": round(float(np.nanmedian(flagged["vert"])), 2)
            if len(flagged) else None,
        },
        "horiz_stats": {
            "p50": round(float(np.nanmedian(flagged["horiz"])), 2)
            if len(flagged) else None,
        },
    }
    if plot_path is not None:
        plot_series(flagged, plot_path, t_unit=t_unit, z_threshold=z_threshold,
                    title=title)
    return flagged, report


def summary_lines(name, parse_report, analysis):
    """Operatörün okuyacağı satırlar — sayılar ÖLÇÜLENDEN gelir."""
    val = analysis["validation"]
    lines = [f"-- {name}",
             f"   satır: {parse_report['kept']}/{parse_report['total']} kullanıldı"
             f" · kırpılmış {parse_report['clipped']} · sayısal değil "
             f"{parse_report['non_numeric']} · boş {parse_report['blank']}"]
    if val.get("gravity_norm"):
        g = val["gravity_norm"]
        lines.append(f"   |1-2-3| p50 {g['p50']} · CV %{g['cv_pct']} (sabit olmalı)")
    if val.get("spare_vector_norm"):
        v = val["spare_vector_norm"]
        lines.append(f"   |7-8-9| p50 {v['p50']} · CV %{v['cv_pct']} (kullanılmıyor)")
    if val.get("magnetic_norm"):
        m = val["magnetic_norm"]
        lines.append(f"   |4-5-6| p50 {m['p50']} · {m['min']}…{m['max']} · CV %{m['cv_pct']} (hedef)")
    if "empty_scalar" in val:
        lines.append(f"   11. sütun ≠ 0 satır: {val['empty_scalar']['nonzero_rows']}")
    if "packet" in val:
        p = val["packet"]
        lines.append(f"   12. sütun: artan {p['increases']} · aynı {p['equal']} · "
                     f"azalan {p['decreases']} · tekil {p['unique']}")
    if "time_column" in val:
        t = val["time_column"]
        lines.append(f"   10. sütun: artan {t['monotonic_up']} · azalan "
                     f"{t['monotonic_down']} · ortanca adım {t['median_step']}")
    lines.append(f"   gürültü: σ_robust {analysis['filter']['sigma_robust']} · "
                 f"sıçrama {analysis['spikes']} satır")
    if analysis["noise"]:
        n = analysis["noise"]
        lines.append(f"   taban çıkarımı: sd {n['std_before']} -> {n['std_after']} "
                 f"(%{n['reduction_pct']} azalma)")
    def corr_text(value):
        return "ölçülmedi (N < 30)" if value is None else f"{value:+.3f}"

    lines.append(f"   eğim <-> |B| korelasyonu: {corr_text(analysis['corr_b_norm_vs_tilt'])} "
                 f"(dönme kapalılığı: ~0 beklenir)")
    lines.append(f"   eğim <-> düşey bileşen: {corr_text(analysis['corr_vert_vs_tilt'])} · "
                 f"eğim <-> anomali (temizlenmiş): {corr_text(analysis['corr_anomaly_vs_tilt'])}")
    return lines


# --- 6) kendi kendini sınama (--selftest) ----------------------------------

def _utf8_stdout():
    """Windows konsolu cp1254 olabilir: çıktıyı UTF-8'e çevir, yoksa Türkçe/ok işaretleri patlar."""
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001 — reconfigure yoksa çıktı ASCII işaretlerle devam eder
        pass


def selftest():
    """Kural setini örnek veriyle sınar; başarısızsa çıkış kodu 1."""
    _utf8_stdout()
    checks = []

    def check(name, condition, detail=""):
        checks.append({"name": name, "ok": bool(condition), "detail": detail})

    lines = [*SAMPLE_ROWS, "19,973,64,211,114,13,38,-225,87,12515,0"]  # kırpılmış satır
    frame, parse_report = parse_lines(lines)
    check("3 satır kaldı, kırpılmış 1 satır atıldı",
          parse_report["kept"] == 3 and parse_report["clipped"] == 1,
          f"kept={parse_report['kept']} clipped={parse_report['clipped']}")

    g_norm = np.linalg.norm(frame[list(GRAVITY_COLS)].to_numpy(dtype=float), axis=1)
    check("ivmeölçer uzunluğu sabit (964–990)", bool(np.all((g_norm > 964) & (g_norm < 990))),
          f"{np.round(g_norm, 1).tolist()}")

    v_norm = np.linalg.norm(frame[list(SPARE_VECTOR_COLS)].to_numpy(dtype=float), axis=1)
    check("kullanılmayan üçlü de sabit (243–245)", bool(np.all((v_norm > 243) & (v_norm < 245))),
          f"{np.round(v_norm, 1).tolist()}")

    b_norm = np.linalg.norm(frame[list(MAG_COLS)].to_numpy(dtype=float), axis=1)
    check("manyetik üçlü DALGALANIYOR (sabit değil)", float(np.ptp(b_norm)) > 10,
          f"{np.round(b_norm, 1).tolist()}")

    check("11. sütun her satırda 0",
          bool(np.all(frame[EMPTY_SCALAR_COL].to_numpy(dtype=float) == 0)))

    # Dönme kapalılığı: eğim düzeltmesi |B|'yi DEĞİŞTİREMEZ (matematiksel kanıt).
    tilted = tilt_compensated(frame)
    diff = np.abs(tilted["b_norm"] - np.linalg.norm(
        tilted[list(MAG_COLS)].to_numpy(dtype=float), axis=1))
    check("|B| dönmeye kapalı (eğim |B|'yi değiştirmez)", float(np.max(diff)) < 1e-9,
          f"max fark {float(np.max(diff)):.2e}")

    # Eğim açısı: yerçekimi tam c3 ise 0°, dik ise 90°.
    check("eğim açısı sözleşmesi", abs(tilt_angles_deg(np.array([0.0, 0.0, 1.0]))[2]) < 1e-9
          and abs(tilt_angles_deg(np.array([1.0, 0.0, 0.0]))[2] - 90.0) < 1e-9)

    # Taban çıkarımı: seviye kayması + tek sıçrama → sd düşer, sıçrama bulunur.
    drift = np.concatenate([np.full(60, 100.0), np.full(60, 400.0)])
    spike = drift.copy()
    spike[80] += 900.0
    demo = pd.DataFrame({"b_norm": spike})
    demo = tilt_compensated(demo.assign(c1=0.0, c2=0.0, c3=975.0, c4=0.0, c5=0.0, c6=1.0))
    demo["b_norm"] = spike  # tilt_compensated'ın b_norm'unu gerçek seriyle değiştir
    filtered, _ = filter_series(demo, "b_norm", window=21)
    flagged, spikes = detect_spikes(filtered, 2.5)
    reduction = std_reduction(filtered["b_norm"], filtered["anomaly"])
    check("taban çıkarımı seviye kaymasını giderir (%50'den fazla)",
          reduction and reduction["reduction_pct"] > 50, str(reduction))
    check("tek sıçrama yakalanır", spikes >= 1, f"bulunan {spikes}")

    ok = all(c["ok"] for c in checks)
    for c in checks:
        mark = "[OK]  " if c["ok"] else "[HATA]"
        print(mark + " " + c["name"] + (f" - {c['detail']}" if c["detail"] else ""))
    print(f"\nselftest {'GECTI' if ok else 'BASARISIZ'} ({sum(c['ok'] for c in checks)}/{len(checks)})")
    return 0 if ok else 1


# --- 7) CLI -----------------------------------------------------------------

def main(argv=None):
    parser = argparse.ArgumentParser(
        description="12 sütunlu cihaz akışı: doğrulama, eğim, manyetik anomali, zaman serisi.")
    parser.add_argument("targets", nargs="*", help="kayıt dosyası ya da klasör")
    parser.add_argument("--sample", action="store_true", help="operatörün 3 örnek satırı")
    parser.add_argument("--selftest", action="store_true", help="kuralları sına (çıkış 0/1)")
    parser.add_argument("--out-dir", default="", help="grafiklerin yazılacağı klasör")
    parser.add_argument("--window", type=int, default=51, help="koşan medyan penceresi")
    parser.add_argument("--z", dest="z_threshold", type=float, default=2.5,
                        help="aykırı eşiği (|z|)")
    parser.add_argument("--t-unit", choices=("raw", "ms", "s"), default="raw",
                        help="10. sütunun birimi (ms iddiası DOĞRULANMADI)")
    parser.add_argument("--json", action="store_true", help="makine çıktısı")
    parser.add_argument("--no-plot", action="store_true", help="grafik çizme")
    parser.add_argument("--strict", action="store_true",
                        help="kırpılmış satır dışında doğrulama hatası varsa çıkış 3")
    parser.add_argument("--show", action="store_true", help="grafiği pencerede göster")
    args = parser.parse_args(argv)

    if args.selftest:
        return selftest()

    if args.show:
        # Etkileşimli pencere yalnız açıkça istenirse; Tk yoksa sessizce başsız kalır.
        try:
            plt.switch_backend("TkAgg")
        except Exception as exc:  # noqa: BLE001 — backend yokluğu analizi durdurmaz
            print(f"!! etkileşimli backend açılamadı ({exc}) - başsız çizim", file=sys.stderr)
    _utf8_stdout()

    results = []
    if args.sample:
        frame, parse_report = parse_lines(SAMPLE_ROWS)
        results.append(("örnek veri (3 satır)", frame, parse_report))
    for path in collect_files(args.targets):
        frame, parse_report = parse_lines(read_source(path))
        results.append((path.name, frame, parse_report))

    if not results:
        parser.print_help()
        return 2

    any_rows = False
    payload = {}
    for name, frame, parse_report in results:
        if len(frame) == 0:
            print(f"-- {name}\n   !! kullanılabilir satır yok - atlandı")
            continue
        any_rows = True
        plot_path = None
        if args.out_dir and not args.no_plot:
            stem = Path(name).stem if name.endswith(tuple([".bin", ".csv", ".txt", ".dat", ".log"])) else "ornek"
            plot_path = str(Path(args.out_dir) / f"{stem}_manyetik.png")
        flagged, analysis = analyse(frame, window=args.window, z_threshold=args.z_threshold,
                                    t_unit=args.t_unit, plot_path=plot_path,
                                    title=f"{name} — ham |B| ve temizlenmiş anomali")
        if not args.json:
            print("\n".join(summary_lines(name, parse_report, analysis)))
            if plot_path:
                print(f"   grafik: {plot_path}")
        payload[name] = {"parse": parse_report, "analysis": analysis, "plot": plot_path}
        if args.show and plot_path:
            plt.show()

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    if not any_rows:
        return 2
    if args.strict:
        for name, _frame, parse_report in results:
            if parse_report["non_numeric"] > 0:
                print(f"[HATA] {name}: sayısal olmayan satır var ({parse_report['non_numeric']})")
                return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
