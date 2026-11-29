"""Tablet/masaüstü genişlik matrisi: çakışma yok + minimum sohbet yüksekliği.

Yerleşim hesabı `ui.py`den `dta_layout.py`ye çıkarıldı; bu test GERÇEK üretim
formülünü Tk penceresi açmadan ölçer. Matris operatörün kullandığı üç pencere:

  420×780   tablet (dikey)
  1024×600  yatay tablet / küçük masaüstü
  1872×1021 masaüstü

Kilitlenen sözleşme: hiçbir panel/kolon/satır üst üste binmez ve sohbet metin
alanı `MIN_CHAT_H` altına inmez. Eşik `dta_layout`ta tanımlı — testte ikinci bir
sayı yazma.
"""

from __future__ import annotations

import inspect
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import dta_layout
from dta_layout import CHAT_ROW_GAP, FOOTER_H, INPUT_H, MIN_CHAT_H, compute_layout

MATRIX = [
    pytest.param(420, 780, True, id="tablet-420x780"),
    pytest.param(1024, 600, False, id="yatay-1024x600"),
    pytest.param(1872, 1021, False, id="masaustu-1872x1021"),
]


@pytest.mark.parametrize("width,height,tablet", MATRIX)
def test_chat_area_keeps_minimum_height(width, height, tablet):
    m = compute_layout(width, height, tablet=tablet)
    assert m.chat_h >= MIN_CHAT_H, (
        f"{width}x{height} tablet={tablet}: sohbet alanı {m.chat_h}px "
        f"(en az {MIN_CHAT_H}px olmalı)"
    )
    # Metin alanı giriş satırının üstünde biter: üst üste binme yok.
    assert m.chat_area_bottom <= m.chat_input_y
    assert m.chat_input_y >= m.chat_y


@pytest.mark.parametrize("width,height,tablet", MATRIX)
def test_chat_panel_stays_inside_window_and_above_footer(width, height, tablet):
    m = compute_layout(width, height, tablet=tablet)

    assert m.chat_panel_x >= 0
    assert m.chat_panel_x + m.chat_panel_w <= width, "sohbet paneli sağ kenardan taştı"
    assert m.chat_panel_y >= m.hdr_h, "sohbet paneli başlığın üstüne bindi"
    assert m.chat_panel_bottom <= height - FOOTER_H, "sohbet paneli alt bilgi çubuğuna bindi"

    # Panel içi: metin, giriş ve iki satırlık eylem satırı panelin İÇİNDE kalır.
    assert m.chat_x >= m.chat_panel_x
    assert m.chat_x + m.chat_w <= m.chat_panel_x + m.chat_panel_w
    assert m.action_row_bottom <= m.chat_panel_bottom, "eylem satırı panelden taştı"
    assert m.input_row_bottom <= m.chat_panel_bottom


@pytest.mark.parametrize("width,height,tablet", MATRIX)
def test_action_row_sits_below_input_with_one_gap(width, height, tablet):
    m = compute_layout(width, height, tablet=tablet)
    # Giriş satırı panelin dibine sabit: üç satır (giriş + eylem + DTA tarama) + 8px pay.
    assert m.chat_panel_bottom - m.chat_input_y == INPUT_H * 3 + CHAT_ROW_GAP * 2 + 8
    # Metin alanı girişe 8px pay bırakır (kırpılmadığı sürece: matriste kırpma yok).
    assert m.chat_input_y - m.chat_y == m.chat_h + 8
    assert m.chat_w >= 200, f"{width}x{height}: sohbet genişliği {m.chat_w}px çok dar"


@pytest.mark.parametrize("width,height,tablet", MATRIX)
def test_columns_do_not_intersect(width, height, tablet):
    m = compute_layout(width, height, tablet=tablet)
    assert m.center_x0 < m.center_x1
    assert m.ctrl_x >= 0
    assert m.ctrl_x + m.ctrl_w <= width, "kontrol bandı pencereden taştı"
    assert m.ctrl_x >= m.center_x0
    assert m.ctrl_x + m.ctrl_w <= m.center_x1, "kontrol bandı merkez kolonundan taştı"

    if tablet:
        # Tablet: sohbet paneli kontrol bandının ALTINDA başlar (tek kolon).
        assert m.chat_panel_y >= m.ctrl_bottom, "sohbet paneli kontrol bandına bindi"
    else:
        # Masaüstü: sohbet sağ kolon; kontrol bandı ona girmemeli.
        assert m.ctrl_x + m.ctrl_w <= m.chat_panel_x
        assert m.chat_panel_x >= m.center_x1, "sohbet paneli merkez kolonuna bindi"


@pytest.mark.parametrize("width,height,tablet", MATRIX)
def test_orb_face_fits_its_column(width, height, tablet):
    m = compute_layout(width, height, tablet=tablet)
    assert m.face > 0
    assert m.face_left >= m.center_x0
    assert m.face_right <= m.center_x1
    assert m.fcx - m.face_left <= m.face // 2 + 1


def test_ui_delegates_layout_to_pure_module():
    """ui.py aritmetik YAPMAZ: formül tek yerde kalmalı (ikinci kopya kayar)."""
    import ui

    src = inspect.getsource(ui.JarvisUI._set_layout_metrics)
    assert "compute_layout(" in src
    assert "self._tablet_mode" in src
    for leak in ("orb_area_h", "0.23", "0.25", "* 3 + CHAT_ROW_GAP"):
        assert leak not in src, f"yerleşim formülü ui.py'ye geri sızmış: {leak}"


def test_layout_module_is_pure_and_constants_reexported():
    """Saf modül: yalnız stdlib import eder (tkinter/yan etki yok); ui adları korur."""
    import ast

    src = Path(dta_layout.__file__).read_text(encoding="utf-8")
    imported: set[str] = set()
    for node in ast.walk(ast.parse(src)):
        if isinstance(node, ast.Import):
            imported.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module.split(".")[0])
    assert "tkinter" not in imported, f"saf modül tkinter import etmemeli: {imported}"
    assert imported <= {"__future__", "dataclasses"}, f"beklenmeyen import: {imported}"
    assert not hasattr(dta_layout, "tk")

    import ui

    assert ui.INPUT_H == INPUT_H
    assert ui.CHAT_ROW_GAP == CHAT_ROW_GAP
    assert ui.W_TABLET == dta_layout.W_TABLET
