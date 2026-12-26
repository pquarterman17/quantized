"""A text is laid out once, not at every measurement (``calc.figure_text_memo``), and a crowded
page is drawn only so many times, however many panels it has (``figure_page_plan``)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

matplotlib = pytest.importorskip("matplotlib")

from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.text import Text  # noqa: E402

import quantized.calc.figure_page as fp  # noqa: E402
from quantized.calc.figure_render import render_scope  # noqa: E402

_TEXTS = [
    ("abc", 9, 0, "left"),
    ("abc", 12, 0, "left"),
    ("$10^{-3}$ x", 9, 90, "left"),
    ("two\nlines", 9, 45, "center"),
    ("abc", 9, 0, "right"),
]


@pytest.mark.parametrize("dpi", [100, 220])
def test_the_boxes_are_matplotlibs_own(dpi: int) -> None:
    fig = Figure(figsize=(4, 3), dpi=dpi)
    renderer = FigureCanvasAgg(fig).get_renderer()
    with render_scope():
        memo: Any = Text._get_layout  # type: ignore[attr-defined]
        for _ in range(2):  # laid out, then from the memory
            for text, size, turn, ha in _TEXTS:
                t = fig.text(0.3, 0.5, text, fontsize=size, rotation=turn, ha=ha)
                (box, lines, corner), its = memo(t, renderer), memo.__wrapped__(t, renderer)
                assert box.extents.tolist() == its[0].extents.tolist()
                assert (lines, corner) == its[1:]


def test_a_text_that_changes_is_laid_out_again() -> None:
    fig = Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)
    with render_scope():
        t = fig.text(0.5, 0.5, "abc", fontsize=9)
        first = t.get_window_extent()
        t.set_position((0.6, 0.5))  # only moved
        moved = t.get_window_extent()
        assert moved.width == first.width and moved.x0 == pytest.approx(first.x0 + 40)
        t.set_fontsize(18)
        assert t.get_window_extent().width > 1.5 * first.width
        t.set_text("abcabc")
        assert t.get_window_extent().width > 3 * first.width


def test_a_figure_measured_after_its_render_has_the_widths_it_was_drawn_with() -> None:
    """The settings of a render (no hinting) end with it; matplotlib remembers the widths."""
    with render_scope():
        drawn = []
        for _ in range(2):  # the second figure says what the first one has said
            fig = Figure(figsize=(4, 3), dpi=100)
            FigureCanvasAgg(fig)
            t = fig.text(0.5, 0.5, "Magnetization (emu)", fontsize=9)
            drawn.append((t, t.get_window_extent().width))
    for t, width in drawn:
        assert t.get_window_extent().width == width


def test_the_font_settings_of_a_render_are_part_of_it() -> None:
    def width() -> float:
        fig = Figure(figsize=(4, 3), dpi=100)
        FigureCanvasAgg(fig)
        t = fig.text(0.5, 0.5, "iiiWWW", fontfamily="sans-serif")
        return float(t.get_window_extent().width)

    with render_scope({"font.sans-serif": ["DejaVu Sans"]}):
        wide = width()
        with render_scope({"font.sans-serif": ["DejaVu Sans Mono"]}):
            assert width() != wide
        assert width() == wide


def _crowded(n: int, auto: bool, origin: bool) -> dict[str, Any]:
    """``n`` x ``n`` panels on a page with no room for their long titles."""
    x = np.linspace(0, 10, 40)
    panels = [
        fp.PagePanel(
            x=x, series=[("A", 8000 * x)], row=i // n, col=i % n,
            x_label="Temperature of the sample (K)", y_label="Magnetization (emu/cm$^3$)",
            page_rect=((i % n + 0.18) / n, (i // n + 0.05) / n, 0.78 / n, 0.78 / n),
            rect_auto=auto,
        )
        for i in range(n * n)
    ]  # fmt: skip
    size = 1.25 * n
    page = {"ref_width_in": size} if origin else None
    return {"panels": panels, "rows": n, "cols": n, "width_in": size, "height_in": size,
            "origin_page": page, "fmt": "png", "dpi": 100}  # fmt: skip


@pytest.mark.parametrize(("auto", "origin"), [(False, False), (True, False), (False, True)])
def test_the_work_for_a_crowded_page_is_bounded(
    monkeypatch: pytest.MonkeyPatch, auto: bool, origin: bool
) -> None:
    counts: dict[int, tuple[int, int]] = {}
    for n in (2, 4):
        page = _crowded(n, auto, origin)
        draws, layouts = [0], [0]
        with monkeypatch.context() as m:
            draw, layout = Figure.draw, Text._get_layout  # type: ignore[attr-defined]

            def drawn(self: Any, *a: Any, _n: Any = draws, _f: Any = draw) -> Any:
                _n[0] += 1
                return _f(self, *a)

            def laid(self: Any, r: Any, _n: Any = layouts, _f: Any = layout) -> Any:
                _n[0] += 1
                return _f(self, r)

            m.setattr(Figure, "draw", drawn)
            m.setattr(Text, "_get_layout", laid)
            fp.render_figure_page(page.pop("panels"), **page)
        counts[n] = (draws[0], layouts[0])
    # looking for a better layout ends at 40 draws; the last page tried and the notes add theirs
    assert max(d for d, _ in counts.values()) <= 65
    assert counts[4][1] < 3000  # there were 45,000: the same few texts over and over
