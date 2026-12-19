"""An app-placed table with no free place goes BESIDE the plot (calc.figure_table_beside)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from matplotlib.table import Table

from quantized.calc import figure
from quantized.calc.figure_warnings import collect_figure_warnings

ROWS = [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["tau", "1.988 ± 0.018"],
        ["C", "0.201 ± 0.008"], ["R²", "0.99955"], ["Reduced χ²", "1.04"]]


def _layer(auto: bool = True) -> dict[str, Any]:
    layer: dict[str, Any] = {
        "kind": "table", "at": [0.6, 0.05, 0.35, 0.3], "rows": ROWS, "header": True,
    }
    return {**layer, "auto": True} if auto else layer


def _render(
    monkeypatch: pytest.MonkeyPatch, n: int, width: float, layer: dict[str, Any],
    overrides_legend: str | None = None, **kw: Any,
) -> tuple[Any, list[str]]:
    seen: dict[str, Any] = {}
    real = figure.savefig_bytes

    def spy(fig: Any, fmt: str, **k: Any) -> bytes:
        out = real(fig, fmt, **k)
        seen["fig"] = fig
        return out

    monkeypatch.setattr(figure, "savefig_bytes", spy)
    rng = np.random.default_rng(1)
    x = np.linspace(0, 10, 400)
    series = [(f"s{k}", np.sin(x + k) * 2 + k * 0.3 + rng.normal(0, 0.5, 400)) for k in range(n)]
    with collect_figure_warnings() as warns:
        ov: dict[str, Any] = {"layers": [layer]}
        if overrides_legend:
            ov["legend"] = {"show": True, "loc": overrides_legend}
        figure.render_figure(x, series, fmt="png", dpi=100, width_in=width, height_in=width * 0.7,
                             overrides=ov, **kw)
    return seen["fig"], list(warns)


def _geometry(fig: Any) -> tuple[Any, Any, Any]:
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    table = next(c for ax in fig.axes for c in ax.get_children() if isinstance(c, Table))
    return table.get_window_extent(rend), fig.axes[0].get_window_extent(rend), rend


def _text_inside_cells(fig: Any) -> None:
    """Every cell's text extent lies inside its cell: nothing clipped."""
    rend = fig.canvas.get_renderer()
    table = next(c for ax in fig.axes for c in ax.get_children() if isinstance(c, Table))
    for cell in table.get_celld().values():
        t, c = cell.get_text().get_window_extent(rend), cell.get_window_extent(rend)
        assert t.x0 >= c.x0 - 0.5 and t.x1 <= c.x1 + 0.5, (cell.get_text().get_text(), t, c)
        assert t.y0 >= c.y0 - 0.5 and t.y1 <= c.y1 + 0.5, (cell.get_text().get_text(), t, c)


def test_a_dense_plot_gets_its_table_beside_it(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _render(monkeypatch, 9, 6.0, _layer())
    tb, ax, _ = _geometry(fig)
    assert tb.x0 > ax.x1, "the table sits right of the axes"
    assert tb.x1 <= fig.bbox.x1 and tb.y1 <= fig.bbox.y1 and tb.y0 >= 0, "never past the page"
    assert not warns
    assert fig.get_size_inches() == pytest.approx((6.0, 4.2))
    _text_inside_cells(fig)  # the page keeps its size


def test_beside_the_plot_clears_a_y2_axis_and_its_title(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _render(
        monkeypatch, 9, 6.0, _layer(),
        y2_mask=[k % 3 == 2 for k in range(9)], y2_label="Y2 axis title",
    )
    tb, _, rend = _geometry(fig)
    assert tb.x0 > fig.axes[0].get_window_extent(rend).x1
    for ax in fig.axes:
        for c in ax.get_children():
            if isinstance(c, Table):
                c.set_visible(False)
    for ax in fig.axes:
        assert tb.x0 >= ax.get_tightbbox(rend).x1 - 1e-6, "right of the Y2 axis and its title"
    assert not warns


def test_beside_the_plot_clears_an_outside_legend(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _render(monkeypatch, 9, 6.0, _layer(), overrides_legend="outside right")
    tb, _, rend = _geometry(fig)
    legend = fig.axes[0].get_legend()
    assert legend is not None and tb.x0 >= legend.get_window_extent(rend).x1
    assert not warns


def test_a_plot_with_a_free_place_keeps_its_table_in(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _render(monkeypatch, 1, 6.0, _layer())
    tb, ax, _ = _geometry(fig)
    assert tb.x1 <= ax.x1 + 1 and tb.x0 >= ax.x0 - 1


def test_a_table_the_user_placed_never_moves(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _render(monkeypatch, 9, 6.0, _layer(auto=False))
    tb, ax, _ = _geometry(fig)
    assert tb.x1 <= ax.x1 + 1 and tb.x0 >= ax.x0 - 1


def test_a_page_too_narrow_keeps_todays_place_and_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _render(monkeypatch, 9, 3.5, _layer(), y2_mask=[k % 3 == 2 for k in range(9)])
    tb, ax, _ = _geometry(fig)
    assert tb.x1 <= ax.x1 + 1, "no beside table: the least-covered place inside"
    assert any("results table" in w for w in warns)
    _text_inside_cells(fig)  # the fallback draws all of its text


def test_the_fallback_keeps_all_its_text_on_a_tiny_page(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _render(
        monkeypatch, 9, 2.0, _layer(), overrides_legend="outside right",
        y2_mask=[k % 3 == 2 for k in range(9)],
    )
    _geometry(fig)
    _text_inside_cells(fig)
    assert any("results table" in w for w in warns)


def test_a_table_with_a_free_place_keeps_its_text_inside_its_cells(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for width in (6.0, 3.5):
        fig, _ = _render(monkeypatch, 1, width, _layer())
        _geometry(fig)
        _text_inside_cells(fig)
