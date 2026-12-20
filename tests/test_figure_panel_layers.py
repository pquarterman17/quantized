"""Graph layers on a figure of several panels: an x-break row and a facet grid
(calc.figure_panel_layers, calc.figure_table_beside's row narrowing)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from matplotlib.table import Table

from quantized.calc import figure as fig_mod
from quantized.calc import figure_facets_map as ffm
from quantized.calc.figure_warnings import collect_figure_warnings

ROWS = [
    ["Parameter", "Value"],
    ["A", "3.014 ± 0.010"],
    ["tau", "1.988 ± 0.018"],
    ["R²", "0.99955"],
    ["Reduced χ²", "1.04"],
]
X = np.concatenate([np.linspace(0, 4, 200), np.linspace(8, 14, 300)])
SERIES = [
    ("a", np.sin(X) * 2 + 3),
    ("b", np.cos(X * 1.3) * 2 + 3),
    ("c", np.sin(X * 0.7) * 2 + 3.5),
]
BREAK = {"x_breaks": [[4.5, 7.5]]}


def _dense() -> list[tuple[str, Any]]:
    rng = np.random.default_rng(3)  # built per test: no module-level generator
    return [(f"d{k}", np.sin(X + k) * 2 + k * 0.4 + rng.normal(0, 0.5, X.size)) for k in range(9)]


def _table(auto: bool, panel: int | None = 1) -> dict[str, Any]:
    layer: dict[str, Any] = {
        "kind": "table",
        "at": [0.55, 0.05, 0.4, 0.3],
        "rows": ROWS,
        "header": True,
    }
    if auto:
        layer["auto"] = True
    if panel is not None:
        layer["panel"] = panel
    return layer


def _inset(panel: int | None) -> dict[str, Any]:
    ax = {
        "lim": [0.0, 4.0],
        "scale": "linear",
        "label": "",
        "ticks": [0.0, 2.0, 4.0],
        "tick_labels": ["0", "2", "4"],
    }
    layer: dict[str, Any] = {
        "kind": "inset",
        "at": [0.1, 0.5, 0.4, 0.35],
        "mark": "line",
        "x": ax,
        "y": {**ax, "lim": [0.0, 6.0], "ticks": [0.0, 3.0, 6.0], "tick_labels": ["0", "3", "6"]},
        "curves": [{"x": [0, 2, 4], "y": [1, 4, 2], "color": "#3366cc"}],
    }
    if panel is not None:
        layer["panel"] = panel
    return layer


def _break_fig(
    monkeypatch: pytest.MonkeyPatch,
    layers: list[dict[str, Any]],
    width: float = 6.0,
    series: Any = SERIES,
    **kw: Any,
) -> tuple[Any, list[str]]:
    seen: dict[str, Any] = {}
    real = fig_mod.savefig_bytes
    import quantized.calc.figure_break as fb

    def spy(fig: Any, fmt: str, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, fmt, **k)

    monkeypatch.setattr(fb, "savefig_bytes", spy)
    ov = {**BREAK, **({"layers": layers} if layers else {})}
    with collect_figure_warnings() as warns:
        fig_mod.render_figure(
            X, series, fmt="png", dpi=100, width_in=width, height_in=3.6, overrides=ov, **kw
        )
    seen["fig"].canvas.draw()
    return seen["fig"], list(warns)


def _row_axes(fig: Any) -> list[Any]:
    return [
        a
        for a in fig.axes
        if a.get_label() != "<colorbar>"
        and not hasattr(a, "_inset_axes_parent")
        and a.get_subplotspec() is not None
    ]


def _tables(fig: Any) -> list[Any]:
    return [c for ax in fig.axes for c in ax.get_children() if isinstance(c, Table)]


def test_a_table_on_the_last_segment_stands_beside_the_row_with_every_segment_in_proportion(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    plain, _ = _break_fig(monkeypatch, [], series=_dense())
    base = [a.get_position().width for a in _row_axes(plain)]
    fig, warns = _break_fig(monkeypatch, [_table(auto=True)], series=_dense())
    segs = _row_axes(fig)
    widths = [a.get_position().width for a in segs]
    assert len(segs) == 2
    assert warns == []
    rend = fig.canvas.get_renderer()
    (tb,) = _tables(fig)
    box = tb.get_window_extent(rend)
    last = segs[-1].get_window_extent(rend)
    assert box.x0 >= last.x1 - 0.5, "right of the whole row"
    assert box.x1 <= fig.bbox.x1 + 0.5, "inside the page"
    ratio = [w / b for w, b in zip(widths, base, strict=True)]
    assert ratio[0] == pytest.approx(ratio[1], rel=0.02), "the segments narrowed in proportion"
    assert ratio[0] < 1.0


def test_a_user_placed_table_keeps_its_place_in_its_segment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    plain, _ = _break_fig(monkeypatch, [])
    base = [a.get_position().width for a in _row_axes(plain)]
    fig, _warns = _break_fig(monkeypatch, [_table(auto=False)])
    widths = [a.get_position().width for a in _row_axes(fig)]
    assert widths == pytest.approx(base), "a table the user placed never narrows the row"
    rend = fig.canvas.get_renderer()
    last = _row_axes(fig)[-1].get_window_extent(rend)
    box = _tables(fig)[0].get_window_extent(rend)
    assert box.x0 >= last.x0 - 1 and box.x1 <= last.x1 + 1 and box.y1 <= last.y1 + 1


def test_an_inset_is_drawn_on_the_segment_it_names(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _break_fig(monkeypatch, [_inset(0)])
    first, last = _row_axes(fig)
    assert warns == []
    assert len(first.child_axes) == 1 and not last.child_axes
    inner = first.child_axes[0].get_window_extent(fig.canvas.get_renderer())
    outer = first.get_window_extent(fig.canvas.get_renderer())
    assert inner.x0 >= outer.x0 - 1 and inner.x1 <= outer.x1 + 1


def test_a_layer_with_no_panel_is_left_out_and_said(monkeypatch: pytest.MonkeyPatch) -> None:
    plain, _ = _break_fig(monkeypatch, [])
    fig, warns = _break_fig(monkeypatch, [_inset(None), _table(auto=True, panel=None)])
    assert len(fig.axes) == len(plain.axes), "nothing was drawn on a guess"
    assert not _tables(fig)
    assert any("2 graph layers could not be placed" in w for w in warns)


def test_a_table_too_wide_for_the_page_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _break_fig(monkeypatch, [_table(auto=True)], width=2.2)
    assert _tables(fig)
    assert any("results table" in w for w in warns)


def test_the_panel_key_must_be_an_index() -> None:
    from quantized.calc.figure_layers import validate_layers

    for bad in (-1, 1.5, "0", True):
        with pytest.raises(ValueError, match="panel"):
            validate_layers([{**_table(auto=True), "panel": bad}])
    validate_layers([_table(auto=True, panel=2)])


def _facet_panels(n: int) -> list[dict[str, Any]]:
    x = np.linspace(0, 10, 100)
    return [
        {
            "label": str(k),
            "x": list(x),
            "series": [{"label": "v", "y": list(np.sin(x + k) * 2 + 3)}],
        }
        for k in range(n)
    ]


def _facet_fig(layers: list[dict[str, Any]], n: int = 3) -> tuple[Any, list[str]]:
    with (
        collect_figure_warnings() as warns,
        ffm._facet_grid(
            _facet_panels(n),
            x_log=False,
            y_log=False,
            x_scale=None,
            y_scale=None,
            title="",
            x_label="",
            y_label="",
            style="default",
            width_in=6.0,
            height_in=4.0,
            x_fmt=None,
            y_fmt=None,
            overrides={"layers": layers},
            greyscale=False,
        ) as built,
    ):
        built.fig.canvas.draw()
        return built.fig, list(warns)


def test_a_facet_panel_draws_the_layer_it_names() -> None:
    fig, warns = _facet_fig([_inset(2)])
    assert warns == []
    named = [a for a in fig.axes[:3] if a.child_axes]
    assert named == [fig.axes[2]]
    inner = fig.axes[2].child_axes[0].get_window_extent()
    outer = fig.axes[2].get_window_extent()
    assert inner.x0 >= outer.x0 - 1 and inner.x1 <= outer.x1 + 1


def test_a_facet_layer_with_no_panel_is_said() -> None:
    fig, warns = _facet_fig([_table(auto=True, panel=None)])
    assert not _tables(fig)
    assert any("could not be placed" in w for w in warns)


def test_an_inside_table_stays_in_its_panel_and_says_so_when_it_covers_data(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A page grid's table (``inside``) is never put beside its plot: the least-covered place, and a
    warning, as the screen (which never stands a table beside a grid panel) does."""
    from quantized.calc import figure_page as fp

    rng = np.random.default_rng(1)
    x = np.linspace(0, 10, 400)
    series = [(f"s{k}", np.sin(x + k) * 2 + k * 0.3 + rng.normal(0, 0.5, 400)) for k in range(9)]
    series.append(("fills the panel", rng.uniform(-4, 7, 400)))  # no clear place anywhere
    rows = [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["tau", "1.988 ± 0.018"],
            ["R²", "0.99955"], ["Reduced χ²", "1.04"]]
    layer = {"kind": "table", "at": [0.6, 0.05, 0.35, 0.3], "rows": rows, "header": True,
             "auto": True, "inside": True}
    panels = [
        fp.PagePanel(x=x, series=series, row=0, col=0, overrides={"layers": [layer]}),
        fp.PagePanel(x=x, series=series[:2], row=0, col=1),
    ]
    seen: dict[str, Any] = {}
    real = fp.savefig_bytes

    def spy(fig: Any, fmt: str, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, fmt, **k)

    monkeypatch.setattr(fp, "savefig_bytes", spy)
    with collect_figure_warnings() as warns:
        fp.render_figure_page(
            panels, rows=1, cols=2, fmt="png", dpi=100, width_in=8.0, height_in=4.0
        )
    fig = seen["fig"]
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    tb = next(c for c in fig.axes[0].get_children() if isinstance(c, Table)).get_window_extent(rend)
    ax = fig.axes[0].get_window_extent(rend)
    assert tb.x1 <= ax.x1 + 1 and tb.x0 >= ax.x0 - 1, "inside its own panel, none beside it"
    assert any("results table" in w for w in warns)
