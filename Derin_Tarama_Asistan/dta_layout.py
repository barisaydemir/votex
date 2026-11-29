"""DTA yerleşim hesabı — SAF modül (tkinter yok, yan etki yok).

Neden ayrı: `ui.JarvisUI._set_layout_metrics` yerleşimi hesaplıyordu, yani
çakışma/sohbet yüksekliği ancak gerçek bir Tk penceresi açılarak görülebiliyordu.
Hesap buraya taşındı; `ui.py` yalnız sonucu alanlara yazar. Böylece tablet ve
masaüstü genişlik matrisi (420×780 · 1024×600 yatay · 1872×1021) pencere
açmadan ölçülür: `tests/test_dta_layout_matrix.py`.

Formüller 0.4.565 davranışıyla BİREBİR aynıdır — buradaki bir sayı değişikliği
görsel değişikliktir; testle birlikte ve ölçümle yapılır.
"""

from __future__ import annotations

from dataclasses import dataclass

# ── Pencere hedefleri ────────────────────────────────────────────────────────
W_TARGET = 2200
H_TARGET = 1320
W_TABLET = 420
H_TABLET = 780

# ── Sütun ve bant yükseklikleri ──────────────────────────────────────────────
LEFT_W_T = 400
RIGHT_W_T = 410
HDR_H = 72
HDR_H_TABLET = 58
FOOTER_H = 26
INPUT_H = 34
CHAT_ROW_GAP = 8  # giriş satırı ile eylem satırı arasındaki dikey boşluk
CONTROL_H = 146
CONTROL_H_TABLET = 108

# Sohbet panelinin dikey alt sınırı (tablet dalında `max(160, …)`).
MIN_CHAT_PANEL_H = 160

# DESTEKLENEN MATRİSTE sohbet METİN alanının koruması gereken en küçük yükseklik.
# Hesabı kırpmaz (kırpma giriş satırını panelin dışına iterdi); sözleşmedir ve
# `test_dta_layout_matrix.py` her satırda ölçer: yükseklik bunun altına inerse
# yerleşim çakışıyor demektir (ör. 420×780'de 242 px).
MIN_CHAT_H = 200


@dataclass(frozen=True)
class LayoutMetrics:
    """Bir (genişlik, yükseklik, mod) için hesaplanmış yerleşim — piksel."""

    width: int
    height: int
    tablet: bool
    hdr_h: int
    control_h: int
    left_w: int
    right_w: int
    fcx: int
    fcy: int
    face: int
    center_x0: int
    center_x1: int
    ctrl_x: int
    ctrl_y: int
    ctrl_w: int
    chat_panel_x: int
    chat_panel_y: int
    chat_panel_w: int
    chat_panel_h: int
    chat_x: int
    chat_y: int
    chat_w: int
    chat_h: int
    chat_input_y: int

    @property
    def chat_area_bottom(self) -> int:
        """Sohbet metninin bittiği y (giriş satırının hemen üstü)."""
        return self.chat_y + self.chat_h

    @property
    def chat_panel_bottom(self) -> int:
        return self.chat_panel_y + self.chat_panel_h

    @property
    def input_row_bottom(self) -> int:
        return self.chat_input_y + INPUT_H

    @property
    def action_row_bottom(self) -> int:
        """Giriş + eylem + tarama satırı (üç satır) bittiğinde panelin içinde kalmalı."""
        return self.chat_input_y + INPUT_H * 3 + CHAT_ROW_GAP * 2

    @property
    def ctrl_bottom(self) -> int:
        return self.ctrl_y + self.control_h

    @property
    def face_left(self) -> int:
        return self.fcx - self.face // 2

    @property
    def face_right(self) -> int:
        return self.fcx + self.face // 2


def compute_layout(width: int, height: int, tablet: bool = False) -> LayoutMetrics:
    """Yerleşimi hesaplar. Girdi pencere boyutu + mod; çıktı saf veri."""
    w = int(width)
    h = int(height)
    hdr = HDR_H_TABLET if tablet else HDR_H
    control_h = CONTROL_H_TABLET if tablet else CONTROL_H

    if tablet:
        # Ortalama (FCX) bozulmasın: chat ayrı, merkez W/2
        left_w = 0
        right_w = 0
        orb_area_h = max(150, int(h * 0.28))
        fcx = w // 2
        fcy = hdr + orb_area_h // 2 + 2
        face = min(int(orb_area_h * 0.82), int(w * 0.42), 160)
        center_x0 = 0
        center_x1 = w
        ctrl_x = 10
        ctrl_y = hdr + orb_area_h
        ctrl_w = w - 20
        chat_panel_x = 8
        chat_panel_w = max(200, w - 16)
        chat_top = ctrl_y + control_h + 2
        chat_panel_y = chat_top
        chat_panel_h = max(MIN_CHAT_PANEL_H, h - chat_top - FOOTER_H - 6)
    else:
        left_w = min(LEFT_W_T, int(w * 0.23))
        right_w = min(RIGHT_W_T, int(w * 0.25))
        orb_area_h = h - hdr - control_h - FOOTER_H - 24
        center_w = w - left_w - right_w
        fcx = left_w + center_w // 2
        fcy = hdr + orb_area_h // 2 + 6
        face = min(int(orb_area_h * 0.90), int(center_w * 0.86), 860)
        center_x0 = left_w
        center_x1 = w - right_w
        ctrl_x = left_w + 18
        ctrl_y = hdr + orb_area_h + 2
        ctrl_w = center_w - 36
        chat_panel_x = max(8, w - right_w + 8)
        chat_panel_y = hdr + 8
        chat_panel_h = h - hdr - FOOTER_H - 16
        chat_panel_w = max(120, right_w - 14)

    chat_x = chat_panel_x + 8
    chat_y = chat_panel_y + (28 if tablet else 34)
    chat_w = chat_panel_w - 16
    # Alt üç satır: tam genişlik giriş + NAV / VOTEX / RAPOR / GÖNDER +
    # tarama düğmeleri (köşe1-4 / tarama bitir).
    # Dört düğme tek satırda paneli taşırıyordu (GÖNDER kesiliyordu).
    rows_h = INPUT_H * 3 + CHAT_ROW_GAP * 2
    chat_input_y = chat_panel_y + chat_panel_h - rows_h - 8
    chat_h = max(60, chat_input_y - chat_y - 8)

    return LayoutMetrics(
        width=w,
        height=h,
        tablet=bool(tablet),
        hdr_h=hdr,
        control_h=control_h,
        left_w=left_w,
        right_w=right_w,
        fcx=fcx,
        fcy=fcy,
        face=face,
        center_x0=center_x0,
        center_x1=center_x1,
        ctrl_x=ctrl_x,
        ctrl_y=ctrl_y,
        ctrl_w=ctrl_w,
        chat_panel_x=chat_panel_x,
        chat_panel_y=chat_panel_y,
        chat_panel_w=chat_panel_w,
        chat_panel_h=chat_panel_h,
        chat_x=chat_x,
        chat_y=chat_y,
        chat_w=chat_w,
        chat_h=chat_h,
        chat_input_y=chat_input_y,
    )
