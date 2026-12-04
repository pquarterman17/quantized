"""Which axes of a statistics figure the page's axis settings reach (``calc.figure_stat_axes``).

The screen's X and Y mean one axes. A Pareto chart's right-hand percentage axis and a marginal
plot's histogram strips are not it: their titles, ticks and grid stay as the plot drew them. A
facet grid takes the settings on every panel.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

matplotlib.use("Agg")
client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
VIEW = json.loads((WIRE / "stat_axes.json").read_text(encoding="utf-8"))["view"]
_PARETO = json.loads((WIRE / "stat_pareto.json").read_text(encoding="utf-8"))
PARETO = _PARETO["cases"]["sum"]["request"]
STAT = "/api/export/statplot-figure"
G = [[1.0, 2.0, 3.5, 4.0, 5.5], [2.0, 3.0, 4.5, 6.0, 7.5]]
X = [0.1 * i for i in range(30)]
Y = [(i * 7 % 11) / 3 for i in range(30)]
MARGINAL = {
    "kind": "marginal", "data": [X, Y], "labels": ["f", "m"], "bins": 6,
    "marginal": {"kind": "histogram"}, "x_label": "f", "y_label": "m",
}
FACET = {
    "kind": "box", "data": G, "labels": ["a", "b"],
    "facets": [{"label": p, "kind": "box", "data": G, "labels": ["a", "b"]} for p in ("A", "B")],
}


@pytest.fixture
def figures(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """The last figure each render builds, taken at the call every render makes before layout."""
    import quantized.calc.figure_categorical as c
    import quantized.calc.figure_dist2 as d2
    import quantized.calc.figure_dist3 as d3
    import quantized.calc.figure_facets as ff
    import quantized.calc.figure_statplots as sp

    got: list[Any] = []
    for mod in (c, d2, d3, ff, sp):
        real = mod.style_figure

        def spy(fig: Any, spec: Any, _real: Any = real) -> None:
            _real(fig, spec)
            got.append(fig)

        monkeypatch.setattr(mod, "style_figure", spy)
    return got


def _render(
    figures: list[Any], body: dict[str, Any], axes: bool, view: dict[str, Any] = VIEW
) -> Any:
    figures.clear()
    extra = {"stat_axes": view} if axes else {}
    res = client.post(STAT, json={**body, "fmt": "png", "dpi": 40, **extra})
    assert res.status_code == 200, res.text
    return figures[-1]


def _look(ax: Any) -> dict[str, Any]:
    """Everything the settings could change on one axes, as plain values."""
    return {
        "xlabel": ax.get_xlabel(), "ylabel": ax.get_ylabel(),
        "xfmt": type(ax.xaxis.get_major_formatter()).__name__,
        "yfmt": type(ax.yaxis.get_major_formatter()).__name__,
        "xloc": type(ax.xaxis.get_major_locator()).__name__,
        "yloc": type(ax.yaxis.get_major_locator()).__name__,
        "xgrid": any(t.gridline.get_visible() for t in ax.xaxis.get_major_ticks()),
        "ygrid": any(t.gridline.get_visible() for t in ax.yaxis.get_major_ticks()),
        "yminor": len(ax.yaxis.get_minor_ticks()), "xminor": len(ax.xaxis.get_minor_ticks()),
    }


def test_pareto_right_axis_is_left_as_drawn(figures: list[Any]) -> None:
    plain, typed = _render(figures, PARETO, False), _render(figures, PARETO, True)
    assert len(typed.axes) == 2
    main, twin = typed.axes
    # title, formatter, locator, grid and minor ticks of the right-hand axis are as drawn
    assert _look(typed.axes[1]) == _look(plain.axes[1])
    assert twin.get_ylabel() == "Cumulative %"
    assert main.get_ylabel() == "Signal (a.u.)"  # the typed vertical title is the left axis'
    assert any(t.gridline.get_visible() for t in main.yaxis.get_major_ticks())  # and its grid


def test_marginal_strips_are_left_as_drawn(figures: list[Any]) -> None:
    plain, typed = _render(figures, MARGINAL, False), _render(figures, MARGINAL, True)
    assert len(typed.axes) == 3
    for k in (1, 2):  # the top and right histogram strips: their titles and grid are untouched
        # (a shared axis shares its tick formatter, which a strip never shows)
        keep = ("xlabel", "ylabel", "xgrid", "ygrid")
        got, was = _look(typed.axes[k]), _look(plain.axes[k])
        assert {n: got[n] for n in keep} == {n: was[n] for n in keep}
    main = typed.axes[0]
    assert main.get_xlabel() == "Group name" and main.get_ylabel() == "Signal (a.u.)"
    assert any(t.gridline.get_visible() for t in main.yaxis.get_major_ticks())


def test_facet_grid_takes_the_settings_on_every_panel(figures: list[Any]) -> None:
    typed = _render(figures, FACET, True)
    assert len(typed.axes) == 2
    for ax in typed.axes:
        assert ax.get_ylim() == (0.0, 12.0)
        assert any(t.gridline.get_visible() for t in ax.yaxis.get_major_ticks())


def test_minor_ticks_stay_off_the_right_and_top_edges(figures: list[Any]) -> None:
    fig = _render(figures, {"kind": "box", "data": G, "labels": ["a", "b"]}, True)
    ax = fig.axes[0]
    assert ax.yaxis.get_minor_ticks()
    minor = ax.yaxis.get_minor_ticks()[0]
    assert minor.tick1line.get_visible() and not minor.tick2line.get_visible()


EDGE_KINDS = {
    "box": {"kind": "box", "data": G, "labels": ["a", "b"]},
    "strip": {"kind": "strip", "data": G, "labels": ["a", "b"]},
    "violin": {"kind": "violin", "data": G, "labels": ["a", "b"]},
    "cdf": {"kind": "cdf", "data": G, "labels": ["a", "b"]},
    "histogram": {"kind": "histogram", "data": G[0], "bins": 4},
    "qq": {"kind": "qq", "data": G[0]},
}


@pytest.mark.parametrize("kind", list(EDGE_KINDS))
def test_right_and_top_edge_ticks_come_from_the_style_preset_not_from_the_settings(
    figures: list[Any], kind: str
) -> None:
    """The figure style mirrors the MAJOR ticks onto the top and right edges (`xtick.top` and
    `ytick.right` with a closed box); the canvas draws none. They are in the untouched figure
    already, so the untouched
    bytes keep them; the settings add none (the minor ticks they bring stay left and bottom)."""
    plain = _render(figures, EDGE_KINDS[kind], False).axes[0]
    closed = {**VIEW, "frame": None}  # a closed frame, as the preset draws it
    typed = _render(figures, EDGE_KINDS[kind], True, closed).axes[0]
    edge = lambda ax: (  # noqa: E731
        any(t.tick2line.get_visible() for t in ax.yaxis.get_major_ticks()),
        any(t.tick2line.get_visible() for t in ax.xaxis.get_major_ticks()),
    )
    assert edge(typed) == edge(plain)
    assert not any(t.tick2line.get_visible() for t in typed.yaxis.get_minor_ticks())
    assert not any(t.tick2line.get_visible() for t in typed.xaxis.get_minor_ticks())
