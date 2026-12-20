"""An app-placed table with no free place goes beside ITS plot inside its own cell on a
multi-plot figure (calc.figure_table_cells / figure_table_beside): a Figure Page, panels."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from matplotlib.table import Table

from quantized.calc import figure_page as fp
from quantized.calc.figure_warnings import collect_figure_warnings

ROWS = [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["tau", "1.988 ± 0.018"],
        ["C", "0.201 ± 0.008"], ["R²", "0.99955"], ["Reduced χ²", "1.04"]]
X = np.linspace(0, 10, 400)


def _layer(auto: bool = True) -> dict[str, Any]:
    layer: dict[str, Any] = {
        "kind": "table", "at": [0.6, 0.05, 0.35, 0.3], "rows": ROWS, "header": True,
    }
    return {**layer, "auto": True} if auto else layer


def _series(n: int) -> list[tuple[str, Any]]:
    rng = np.random.default_rng(1)
    return [(f"s{k}", np.sin(X + k) * 2 + k * 0.3 + rng.normal(0, 0.5, 400)) for k in range(n)]


def _page(
    monkeypatch: pytest.MonkeyPatch, panels: list[fp.PagePanel], rows: int, cols: int, width: float,
    height: float, **kw: Any,
) -> tuple[Any, list[str]]:
    seen: dict[str, Any] = {}
    real = fp.savefig_bytes

    def spy(fig: Any, fmt: str, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, fmt, **k)

    monkeypatch.setattr(fp, "savefig_bytes", spy)
    with collect_figure_warnings() as warns:
        fp.render_figure_page(panels, rows=rows, cols=cols, fmt="png", dpi=100,
                              width_in=width, height_in=height, **kw)
    fig = seen["fig"]
    fig.canvas.draw()
    return fig, list(warns)


def _dense(row: int, col: int, auto: bool = True, n: int = 9) -> fp.PagePanel:
    ov = {"layers": [_layer(auto)]}
    return fp.PagePanel(x=X, series=_series(n), row=row, col=col, overrides=ov)


def _plain(row: int, col: int) -> fp.PagePanel:
    return fp.PagePanel(x=X, series=_series(2), row=row, col=col)


def _table(fig: Any) -> Any:
    return next(c for ax in fig.axes for c in ax.get_children() if isinstance(c, Table))


def _text_inside_cells(fig: Any) -> None:
    rend = fig.canvas.get_renderer()
    for cell in _table(fig).get_celld().values():
        t, c = cell.get_text().get_window_extent(rend), cell.get_window_extent(rend)
        assert t.x0 >= c.x0 - 0.5 and t.x1 <= c.x1 + 0.5, (cell.get_text().get_text(), t, c)
        assert t.y0 >= c.y0 - 0.5 and t.y1 <= c.y1 + 0.5, (cell.get_text().get_text(), t, c)


def test_a_panel_gets_its_table_beside_it_in_its_own_cell(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _page(monkeypatch, [_dense(0, 0), _plain(0, 1)], 1, 2, 8.0, 4.0)
    rend = fig.canvas.get_renderer()
    tb = _table(fig).get_window_extent(rend)
    a, b = fig.axes[0], fig.axes[1]
    assert tb.x0 > a.get_window_extent(rend).x1, "right of its own axes"
    assert tb.x1 <= b.get_tightbbox(rend).x0, "left of the next panel's Y axis and title"
    assert tb.y0 >= a.get_window_extent(rend).y0 - 1 and tb.y1 <= a.get_window_extent(rend).y1 + 1
    assert not warns
    assert fig.get_size_inches() == pytest.approx((8.0, 4.0))
    _text_inside_cells(fig)


def test_a_column_of_panels_stays_aligned(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _page(monkeypatch, [_dense(0, 0), _plain(1, 0)], 2, 1, 6.0, 6.0)
    rend = fig.canvas.get_renderer()
    top, bottom = fig.axes[0], fig.axes[1]
    assert _table(fig).get_window_extent(rend).x0 > top.get_window_extent(rend).x1
    assert top.get_position().x0 == pytest.approx(bottom.get_position().x0)
    # the column narrows together
    assert top.get_position().x1 == pytest.approx(bottom.get_position().x1)
    assert not warns
    _text_inside_cells(fig)


@pytest.mark.parametrize("mode", ["constrained", "tight", "none"])
def test_every_layout_mode_keeps_what_was_moved(monkeypatch: pytest.MonkeyPatch, mode: str) -> None:
    fig, _ = _page(monkeypatch, [_dense(0, 0), _plain(0, 1)], 1, 2, 8.0, 4.0, resize_mode=mode)
    rend = fig.canvas.get_renderer()
    assert _table(fig).get_window_extent(rend).x0 > fig.axes[0].get_window_extent(rend).x1


def test_a_table_the_user_placed_never_moves_on_a_page(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _page(monkeypatch, [_dense(0, 0, auto=False), _plain(0, 1)], 1, 2, 8.0, 4.0)
    rend = fig.canvas.get_renderer()
    tb, ax = _table(fig).get_window_extent(rend), fig.axes[0].get_window_extent(rend)
    assert tb.x1 <= ax.x1 + 1 and tb.x0 >= ax.x0 - 1


def test_a_panel_with_a_free_place_keeps_its_table_in(monkeypatch: pytest.MonkeyPatch) -> None:
    panel = fp.PagePanel(x=X, series=_series(1), row=0, col=0, overrides={"layers": [_layer()]})
    fig, _ = _page(monkeypatch, [panel, _plain(0, 1)], 1, 2, 8.0, 4.0)
    rend = fig.canvas.get_renderer()
    tb, ax = _table(fig).get_window_extent(rend), fig.axes[0].get_window_extent(rend)
    assert tb.x1 <= ax.x1 + 1 and tb.x0 >= ax.x0 - 1


def test_a_cell_too_small_keeps_the_place_and_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, warns = _page(monkeypatch, [_dense(0, 0), _plain(0, 1)], 1, 2, 3.5, 2.5)
    rend = fig.canvas.get_renderer()
    tb, ax = _table(fig).get_window_extent(rend), fig.axes[0].get_window_extent(rend)
    assert tb.x1 <= ax.x1 + 1, "no beside table: the least-covered place inside"
    assert any("results table" in w for w in warns)
    _text_inside_cells(fig)
