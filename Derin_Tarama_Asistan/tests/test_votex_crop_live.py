"""Canlı doğrulama (BU MAKİNE): kırpılan kare GERÇEKTEN VOTEX içeriği mi?

Varsayılan atlanır — açık VOTEX penceresi, gerçek ekran ve odak değişimi gerekir:

    VOTEX_CROP_LIVE=1 python -m pytest tests/test_votex_crop_live.py -q

Ölçüm: `PrintWindow` karesi ile VOTEX öne alındıktan sonraki **ekran kırpması**
aynı içeriği göstermeli. Fark büyükse kırpma VOTEX'i değil üstteki pencereyi
yakalıyor demektir (bu makinede tam bu hatayla karşılaşıldı: kare Freebuff
penceresiydi). Bu test, "kırpma doğru" iddiasını gözle bakmadan ölçer.
"""

from __future__ import annotations

import os
import time

import pytest
from PIL import ImageChops, ImageStat

pytestmark = pytest.mark.skipif(
    os.environ.get("VOTEX_CROP_LIVE") != "1",
    reason="canlı ekran testi: VOTEX_CROP_LIVE=1",
)

# WebView2/GPU yolu ile bitblt arasında küçük ton farkları olabilir; içerik
# farklı pencere olsaydı fark onlarca katı çıkardı.
MEAN_DIFF_LIMIT = 12.0


def _mean_abs_diff(a, b) -> float:
    if a.size != b.size:
        b = b.resize(a.size)
    diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
    return sum(ImageStat.Stat(diff).mean) / 3.0


def _votex_window():
    from actions import windows_utils as wu

    hwnd, _owner, title = wu.get_window_hwnd_and_title("Votex")
    if not hwnd:
        pytest.skip("VOTEX açık değil")
    return wu, hwnd, title


def test_cropped_frame_is_the_votex_window_content():
    wu, hwnd, title = _votex_window()
    printwin = wu._capture_hwnd_printwindow(hwnd)
    if printwin is None:
        pytest.skip("PrintWindow bu pencerede kare vermiyor")

    wu.raise_window_topmost(title or "Votex", steal_focus=True)
    time.sleep(0.5)
    bounds = wu._window_rect(hwnd)
    assert bounds, "pencere dikdörtgeni okunamadı"
    front = wu._capture_screen_rect(bounds)
    assert front is not None, "öne alınmış pencereden kare alınamadı"

    diff = _mean_abs_diff(printwin, front)
    assert diff <= MEAN_DIFF_LIMIT, f"kırpma VOTEX içeriği değil (ort. fark {diff:.1f})"


def test_clip_capture_size_matches_the_votex_window():
    wu, hwnd, _title = _votex_window()
    rect = wu._window_rect(hwnd)
    assert rect, "pencere dikdörtgeni okunamadı"

    ok, _detail, payload = wu.capture_window("Votex", clip_to_window=True)
    assert ok, "kırpma başarısız"
    assert payload["clip"] == "window", "tam ekrana düşüldü — kırpma çalışmıyor"
    width, height = payload["bounds"]["width"], payload["bounds"]["height"]
    assert abs(width - (rect[2] - rect[0])) <= 2, f"genişlik pencere değil: {width}"
    assert abs(height - (rect[3] - rect[1])) <= 2, f"yükseklik pencere değil: {height}"
