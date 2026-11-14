"""Tablet alt eylem satırı: 420 px'te dört eşit düğme, taşma yok.

Ekran görüntüsüyle doğrulanan yerleşim burada ölçülür: tkinter penceresi
açılmaz, `place` çağrıları sahte düğmelerle toplanır.
"""

from __future__ import annotations

import inspect
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ui import INPUT_H, JarvisUI

TABLET_W, TABLET_H = 420, 780


class _PlacedButton:
    """tk.Button.place yerine geçen kayıt tutucu."""

    def __init__(self):
        self.calls: list[dict] = []

    def place(self, **kwargs):
        self.calls.append(kwargs)


def _tablet_row():
    """Tablet yerleşimini kurar; dört düğmenin son place çağrısını döndürür."""
    ui = object.__new__(JarvisUI)
    ui._tablet_mode = True
    ui._set_layout_metrics(TABLET_W, TABLET_H)
    buttons = [_PlacedButton() for _ in range(4)]
    ui._nav_btn, ui._votex_btn, ui._report_btn, ui._send_btn = buttons
    ui._place_action_row(ui.CHAT_W)
    return ui, [button.calls[-1] for button in buttons]


def test_tablet_action_row_fits_420px_with_four_equal_buttons():
    ui, row = _tablet_row()
    assert len(row) == 4, "NAV / VOTEX / RAPOR / GÖNDER dört düğme olmalı"

    # Giriş kutusuyla aynı genişlikte kalır, pencere ve panel içinde.
    assert ui.CHAT_X >= 0
    assert ui.CHAT_X + ui.CHAT_W <= min(ui.W, ui.CHAT_PANEL_X + ui.CHAT_PANEL_W)

    widths = {item["width"] for item in row}
    assert len(widths) == 1, f"düğme genişlikleri eşit değil: {widths}"
    btn_w = widths.pop()
    assert btn_w >= 48

    assert row[0]["x"] == ui.CHAT_X
    gaps = {b["x"] - (a["x"] + a["width"]) for a, b in zip(row, row[1:])}
    assert len(gaps) == 1, f"düğmeler arası boşluk eşit değil: {gaps}"
    gap = gaps.pop()
    for left, right in zip(row, row[1:]):
        assert right["x"] >= left["x"] + left["width"], "düğmeler üst üste biniyor"

    # Son düğme girişin sağ kenarını aşmaz; tam bölünmeyen artık (en fazla 3 px) sağda kalır.
    assert row[-1]["x"] + row[-1]["width"] <= ui.CHAT_X + ui.CHAT_W
    assert 0 <= ui.CHAT_W - (4 * btn_w + 3 * gap) < 4


def test_tablet_action_row_keeps_its_own_line_below_the_input():
    ui, row = _tablet_row()
    input_bottom = ui.CHAT_INPUT_Y + INPUT_H
    assert ui.CHAT_INPUT_Y >= ui.CHAT_Y, "giriş satırı sohbet alanının üstüne taştı"
    for item in row:
        assert item["y"] >= input_bottom, "düğmeler giriş kutusunun üzerine biniyor"
        assert item["height"] == INPUT_H
        assert item["y"] + item["height"] <= ui.CHAT_PANEL_Y + ui.CHAT_PANEL_H


def test_input_and_action_rows_have_one_placement_source():
    """Giriş ve düğmeler aynı genişlikten, tek yerden yerleştirilmeli."""
    place = inspect.getsource(JarvisUI._place_layout_widgets)
    assert "width=self.CHAT_W" in place, "giriş kutusu tam genişlikte yerleştirilmiyor"
    assert "_place_action_row(self.CHAT_W)" in place, (
        "eylem satırı sohbet genişliğiyle yerleştirilmiyor"
    )
    assert ".place(" not in inspect.getsource(JarvisUI._build_input_bar), (
        "kurulum da yerleştiriyor: yerleştirme iki yerde kalmasın"
    )
    init = inspect.getsource(JarvisUI.__init__)
    assert init.index("self._build_input_bar()") < init.index("self._place_layout_widgets()"), (
        "kurulumdan sonra yerleştirme çağrılmıyor: giriş ve düğmeler görünmez kalır"
    )
