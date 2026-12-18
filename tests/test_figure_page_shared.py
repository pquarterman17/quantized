"""The page's optional "Shared axes" and one page legend (``calc.figure_page_shared``)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc import figure_page as fp


def _panels(rows: int, cols: int) -> list[fp.PagePanel]:
    x = np.linspace(0.0, 1.0, 8)
    return [
        fp.PagePanel(
            x=x, series=[(f"curve {r}{c}", x * (1 + r + c))], row=r, col=c,
            x_label="XTITLE", y_label="YTITLE",
        )
        for r in range(rows)
        for c in range(cols)
    ]  # fmt: skip


def _svg(rows: int, cols: int, **kw: object) -> str:
    out = fp.render_figure_page(
        _panels(rows, cols), rows=rows, cols=cols, fmt="svg", dpi=100, **kw  # type: ignore[arg-type]
    )
    return out.decode()


def test_shared_axes_keep_titles_on_the_outer_panels_only() -> None:
    plain = _svg(2, 2, link_x=True, link_y=True)
    shared = _svg(2, 2, link_x=True, link_y=True, shared_axes=True)
    assert plain.count("XTITLE") == 4 and plain.count("YTITLE") == 4  # off: today's page
    assert shared.count("XTITLE") == 2  # the bottom row
    assert shared.count("YTITLE") == 2  # the first column


def test_shared_axes_do_nothing_without_a_link() -> None:
    assert _svg(2, 2, shared_axes=True).count("YTITLE") == 4


def test_page_legend_is_one_legend_for_every_panel() -> None:
    one = _svg(1, 2, page_legend=True)
    assert all(f"curve 0{c}" in one for c in range(2))
    assert one.count("curve 00") == 1  # one entry, not one per panel plus the page


def test_page_legend_needs_the_constrained_grid() -> None:
    with pytest.raises(ValueError, match="constrained"):
        _svg(1, 2, page_legend=True, resize_mode="tight")
