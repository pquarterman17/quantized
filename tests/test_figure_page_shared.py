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
    # Both panels draw their first curve in the default colour: told apart by the panel letter.
    one = _svg(1, 2, page_legend=True, label_format="(a)")
    assert all(f"curve 0{c}" in one for c in range(2))
    assert one.count("curve 00") == 1  # one entry, not one per panel plus the page
    assert "(a)" in one and "(b)" in one


def test_page_legend_needs_the_constrained_grid() -> None:
    with pytest.raises(ValueError, match="constrained"):
        _svg(1, 2, page_legend=True, resize_mode="tight")


def _legend_fig(colors: list[tuple[str, str]], letters: list[str]):  # type: ignore[no-untyped-def]
    """Two panels; panel i draws curves ``(label, colour)`` from ``colors`` split [first, rest]."""
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib.figure import Figure

    fig = Figure(layout="constrained")
    axes = fig.subplots(1, 2)
    for ax, group in zip(axes, [colors[:1], colors[1:]], strict=True):
        for label, color in group:
            ax.plot([0, 1], [0, 1], color=color, label=label)
        ax.legend()
    fig.__dict__["_qz_panel_letters"] = dict(zip(axes, letters, strict=True))
    return fig


def test_page_legend_tells_apart_two_curves_that_share_a_look() -> None:
    from quantized.calc.figure_page_shared import add_page_legend

    curves = [("signal", "#7755cc"), ("y", "#7755cc"), ("z", "#009988")]
    fig = _legend_fig(curves, ["(a)", "(b)"])
    assert add_page_legend(fig)
    texts = [t.get_text() for t in fig.legends[0].get_texts()]
    assert texts == ["signal (a)", "y (b)", "z"]  # z has its own look: no letter


def test_page_legend_merges_the_same_name_and_look() -> None:
    from quantized.calc.figure_page_shared import add_page_legend

    fig = _legend_fig([("y", "#7755cc"), ("y", "#7755cc")], ["(a)", "(b)"])
    assert add_page_legend(fig)
    assert [t.get_text() for t in fig.legends[0].get_texts()] == ["y"]


def test_page_legend_falls_back_to_panel_legends_when_a_letter_cannot_tell_them_apart() -> None:
    from quantized.calc.figure_page_shared import add_page_legend

    fig = _legend_fig([("signal", "#7755cc"), ("y", "#7755cc")], ["", ""])
    assert not add_page_legend(fig)
    assert all(ax.get_legend() is not None for ax in fig.axes) and not fig.legends
