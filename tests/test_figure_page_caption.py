"""A caption under a vector figure panel of a page (calc.figure_page_caption): a result chart sent
from a report prints its snapshot label like a picture or table block does, and the label never
overlaps the X title, tick numbers or the next row."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc import figure_page as fp
from quantized.calc.figure_page import PagePanel, render_figure_page

CAP = "Snapshot of Response by treatment\n2026-12-12 10:30 \u00b7 rev 1a2b3c4d"


def _panel(row: int, col: int = 0, caption: str = "", **kw: Any) -> PagePanel:
    x = np.linspace(0, 5, 30)
    return PagePanel(
        x=x, series=[("y", np.sin(x))], row=row, col=col, title="T", x_label="X title",
        y_label="Y title", caption=caption, **kw,
    )


@pytest.fixture
def grab(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """The laid-out figure of each render, captured at save time (after every layout pass)."""
    figs: list[Any] = []
    real = fp.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        if k.get("dpi"):
            fig.set_dpi(k["dpi"])  # lay out at the dpi the file is written at
        fig.canvas.draw()
        figs.append(fig)
        return real(fig, *a, **k)

    monkeypatch.setattr(fp, "savefig_bytes", spy)
    return figs


def _caption(fig: Any) -> Any:
    found = [t for ax in fig.axes for t in ax.texts if "Snapshot of" in t.get_text()]
    assert len(found) == 1
    return found[0]


def _box(artist: Any, fig: Any) -> Any:
    return artist.get_window_extent(fig.canvas.get_renderer())


def test_grid_caption_sits_under_the_x_title_and_above_the_next_row(grab: list[Any]) -> None:
    render_figure_page([_panel(0, caption=CAP), _panel(1)], rows=2, cols=1, fmt="png", dpi=80)
    fig = grab[-1]
    cap = _box(_caption(fig), fig)
    top_ax, bottom_ax = fig.axes[0], fig.axes[1]
    assert cap.y1 <= _box(top_ax.xaxis.label, fig).y0 + 0.5  # under the X title
    below = bottom_ax.get_tightbbox(fig.canvas.get_renderer())
    assert cap.y0 >= below.y1 - 0.5  # clear of row 2's title
    assert cap.y0 >= 0 and cap.x0 >= 0 and cap.x1 <= fig.bbox.x1  # on the page


def test_caption_changes_nothing_without_one(grab: list[Any]) -> None:
    a = render_figure_page([_panel(0), _panel(1)], rows=2, cols=1, fmt="png", dpi=60)
    b = render_figure_page([_panel(0, caption=""), _panel(1)], rows=2, cols=1, fmt="png", dpi=60)
    assert a == b
    assert not [t for ax in grab[-1].axes for t in ax.texts if "Snapshot" in t.get_text()]


def test_caption_prints_in_the_vector_output() -> None:
    svg = render_figure_page([_panel(0, caption=CAP)], rows=1, cols=1, fmt="svg")
    plain = render_figure_page([_panel(0)], rows=1, cols=1, fmt="svg")
    assert len(svg) > len(plain)  # the caption's glyphs are extra drawing


def test_free_page_caption_is_under_its_panel(grab: list[Any]) -> None:
    p = _panel(0, caption=CAP, page_rect=(0.1, 0.1, 0.8, 0.5))
    render_figure_page([p], rows=1, cols=1, fmt="png", dpi=80, width_in=5, height_in=5)
    fig = grab[-1]
    cap = _box(_caption(fig), fig)
    assert cap.y1 <= _box(fig.axes[0].xaxis.label, fig).y0 + 0.5
    assert cap.y0 >= 0


def test_secondary_axis_panel_takes_a_caption(grab: list[Any]) -> None:
    x = np.linspace(0, 5, 30)
    p = PagePanel(
        x=x, series=[("a", np.sin(x)), ("b", np.cos(x) * 10)], row=0, col=0, caption=CAP,
        x_label="X title", y2_mask=[False, True], y2_label="Y2",
    )
    render_figure_page([p], rows=1, cols=1, fmt="png", dpi=60)
    _caption(grab[-1])


def test_route_takes_a_caption_and_bounds_it(client: Any) -> None:
    fig = {
        "dataset": {
            "time": [0, 1, 2], "values": [[1], [2], [3]], "labels": ["y"], "units": [""],
            "metadata": {},
        },
        "fmt": "svg",
    }
    panel = {"figure": fig, "row": 0, "col": 0, "caption": CAP}
    body = {"rows": 1, "cols": 1, "fmt": "png", "dpi": 60, "panels": [panel]}
    assert client.post("/api/export/figure-page", json=body).status_code == 200
    panel["caption"] = "x" * 301
    assert client.post("/api/export/figure-page", json=body).status_code == 422
