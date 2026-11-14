"""Konuşma animasyonu = radar (operatör isteği).

`JarvisUI._draw_orb` konuşurken `pulse_r` halkaları yerine
`_draw_speaking_radar`ı çağırır: sweep'in önünde yayılan sonar halkaları +
merkezde ping. Tk canvas olmadan çizim çağrıları sahte canvas ile ölçülür.
"""

from __future__ import annotations

from ui import JarvisUI


class _Canvas:
    def __init__(self) -> None:
        self.ovals: list[tuple[float, float, float, float]] = []

    def create_oval(self, x0, y0, x1, y1, **_kwargs) -> None:
        self.ovals.append((x0, y0, x1, y1))


class _Stub:
    tick = 12  # 12 * 0.09 = 1.08 → halkalar 0.08 / 0.41 / 0.74 fazında

    def _ac(self, r, g, b, a):  # renk yardımcısı ile aynı imza
        return f"#{r:02x}{g:02x}{b:02x}{a:02x}"


def test_speaking_draws_three_radar_rings_and_a_ping():
    canvas = _Canvas()
    JarvisUI._draw_speaking_radar(_Stub(), canvas, 100, 100, 80, (10, 200, 160))

    # 3 sonar halkası + 1 ping = 4 oval
    assert len(canvas.ovals) == 4

    rings = canvas.ovals[:3]
    radii = [(x1 - x0) / 2 for x0, _y0, x1, _y1 in rings]
    assert radii == sorted(radii), "halkalar merkezden dışa doğru büyümeli"
    assert all(0 < r <= 80 for r in radii), "halka radar alanını taşmamalı"
    # Ping merkezde ve küçük kalır (radarın kendi noktası).
    px0, py0, px1, py1 = canvas.ovals[-1]
    assert (px0 + px1) / 2 == 100 and (py0 + py1) / 2 == 100
    assert (px1 - px0) / 2 < 12
