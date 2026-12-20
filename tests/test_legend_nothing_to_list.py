"""A legend with nothing to list is not drawn, and makes no log noise.

``ax.legend()`` with no labelled artist logs "No artists with labels found to put in
legend" and still draws an empty legend (a bare box where the frame is on). The canvas
draws nothing there, so neither does the export. A legend title alone is still drawn.
"""

from __future__ import annotations

import io
import warnings

import matplotlib
import pytest

matplotlib.use("Agg")
from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure_legend_order import draw_legend  # noqa: E402


def _png(fig: Figure) -> bytes:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=80)
    return buf.getvalue()


def _axes(label: str) -> tuple[Figure, object]:
    fig = Figure(figsize=(3, 2))
    ax = fig.subplots()
    ax.plot([1, 2], [1, 2], label=label)
    return fig, ax


@pytest.mark.parametrize("kw", [{}, {"frameon": False}, {"loc": "upper left"}])
def test_an_empty_legend_is_no_box_and_says_nothing(kw: dict) -> None:
    fig, ax = _axes("_unlabelled")  # a leading underscore: matplotlib lists nothing
    bare, _ = _axes("_unlabelled")
    with warnings.catch_warnings():
        warnings.simplefilter("error")  # any warning, "No artists with labels" included, fails
        assert draw_legend(ax, {}, kw) is None
    assert _png(fig) == _png(bare)


def test_a_title_alone_is_the_picture_matplotlib_draws() -> None:
    kw = {"title": "T"}
    fig, ax = _axes("_unlabelled")
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        draw_legend(ax, {}, kw)
    got = _png(fig)

    ref_fig, ref_ax = _axes("_unlabelled")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        ref_ax.legend(**kw)  # what the code asked for before: the same legend, with the warning
    assert got == _png(ref_fig)


def test_a_legend_with_rows_is_untouched() -> None:
    fig, ax = _axes("curve")
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        legend = draw_legend(ax, {}, {})
    assert [t.get_text() for t in legend.get_texts()] == ["curve"]
    assert fig.axes[0].get_legend() is legend
