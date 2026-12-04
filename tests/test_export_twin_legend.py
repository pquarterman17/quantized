"""Legends of a figure with a second Y axis (wave 53), on the real export route.

A twin axes is drawn over the primary one, so the curves of Y2 used to paint over a legend that
belongs to the primary axes ("B (emu" lost its bracket). Here, with an opaque legend frame, the
pixels of the legend are the same whether the curves of the later axes are drawn or hidden (a
negative control puts the old order back and sees them differ); "best" placement keeps the legend
clear of the points of ALL axes; a typed position and an outside legend stay where they were put;
the size key is above the curves too; a figure without a second axis is not touched.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.collections import PathCollection, QuadMesh
from matplotlib.legend import Legend

from quantized.app import app

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "colour_points.json").read_text(encoding="utf-8")
)["cases"]
Y2_CASES = [c for c in CASES if c["request"].get("y2_keys")]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    fig = kept[-1]
    FigureCanvasAgg(fig)
    return fig


def _with_legend(case: dict[str, Any], **legend: Any) -> dict[str, Any]:
    request = json.loads(json.dumps(case["request"]))
    request["overrides"]["legend"] = {"show": True, **legend}
    return request


def _data_axes(fig: Any) -> list[Any]:
    return [a for a in fig.axes if not any(isinstance(c, QuadMesh) for c in a.collections)]


def _legends(fig: Any) -> list[Any]:
    out = []
    for ax in _data_axes(fig):
        out += [lg for lg in [ax.get_legend(), *ax.artists] if isinstance(lg, Legend)]
    return out


def _covered_by_later_curves(fig: Any, legend: Any) -> bool:
    """Is a curve of the LAST axes over the legend? Put a big opaque red disc on that axes, over
    the legend's middle, with a high z-order of its own, and count the red pixels of the legend."""
    legend.set_frame_on(True)  # an opaque white frame: only what is drawn over it shows
    legend.get_frame().set_facecolor("white")
    legend.get_frame().set_alpha(1.0)
    fig.canvas.draw()
    box = legend.get_window_extent(fig.canvas.get_renderer())
    last = _data_axes(fig)[-1]
    x, y = last.transData.inverted().transform(((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2))
    last.scatter([x], [y], s=80000, color=(1.0, 0.0, 0.0), zorder=10, clip_on=False)
    fig.canvas.draw()
    buf = np.asarray(fig.canvas.buffer_rgba())
    top = buf.shape[0]
    part = buf[
        top - int(box.y1) + 4 : top - int(box.y0) - 4, int(box.x0) + 4 : int(box.x1) - 4
    ]  # inside the frame
    return bool(((part[..., 0] > 200) & (part[..., 1] < 60) & (part[..., 2] < 60)).any())


@pytest.mark.parametrize("case", Y2_CASES, ids=[c["name"] for c in Y2_CASES])
def test_no_curve_of_a_later_axis_paints_over_a_legend(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    for loc in ("upper left", "upper right", "lower left", "lower right"):
        fig = _figure(monkeypatch, _with_legend(case, loc=loc))
        legend = _legends(fig)[0]
        assert not _covered_by_later_curves(fig, legend), (case["name"], loc)


def test_the_negative_control_sees_the_old_order(monkeypatch: pytest.MonkeyPatch) -> None:
    """The check has teeth: with the relay switched off, a curve of Y2 is over the legend again."""
    seen = False
    for case in Y2_CASES:
        for loc in ("upper left", "upper right", "lower left", "lower right"):
            fig = _figure(monkeypatch, _with_legend(case, loc=loc))
            legend = _legends(fig)[0]
            for ax in _data_axes(fig):
                for relay in [a for a in ax.artists if type(a).__name__ == "_Relay"]:
                    relay.remove()
            legend.__dict__.pop("draw", None)  # the primary axes draws it again, under the twins
            seen = seen or _covered_by_later_curves(fig, legend)
    assert seen


def test_best_placement_keeps_the_legend_clear_of_the_points_of_all_axes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    case = next(c for c in CASES if "two coloured curves" in c["name"])
    fig = _figure(monkeypatch, _with_legend(case, loc="best"))
    fig.canvas.draw()
    box = _legends(fig)[0].get_window_extent()
    pts = []
    for ax in _data_axes(fig):
        for coll in ax.collections:
            if isinstance(coll, PathCollection) and len(coll.get_offsets()):
                pts.append(ax.transData.transform(np.asarray(coll.get_offsets(), dtype=float)))
    xy = np.vstack(pts)
    inside = (xy[:, 0] > box.x0) & (xy[:, 0] < box.x1) & (xy[:, 1] > box.y0) & (xy[:, 1] < box.y1)
    assert int(inside.sum()) == 0


def test_a_typed_position_and_an_outside_legend_stay_where_they_were_put(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    case = next(c for c in CASES if "two coloured curves" in c["name"])
    fig = _figure(monkeypatch, _with_legend(case, loc="lower left"))
    fig.canvas.draw()
    host = _data_axes(fig)[0].get_window_extent()
    box = _legends(fig)[0].get_window_extent()
    assert box.x0 < host.x0 + 0.25 * host.width and box.y0 < host.y0 + 0.25 * host.height
    fig2 = _figure(monkeypatch, _with_legend(case, loc="outside right"))
    fig2.canvas.draw()
    right = max(a.get_window_extent().x1 for a in _data_axes(fig2))
    assert _legends(fig2)[0].get_window_extent().x0 >= right - 1


def test_the_size_key_is_above_the_second_axis_curves_too(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if "sized by a column" in c["name"])
    fig = _figure(monkeypatch, case["request"])
    legends = _legends(fig)
    assert len(legends) >= 2  # the series legend and the size key
    top = _data_axes(fig)[-1]
    for lg in legends:  # a legend of a lower axes is drawn by the relay on the topmost one
        assert lg.axes is top or "draw" in lg.__dict__


def test_a_figure_without_a_second_axis_is_not_touched(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if "square of size 9" in c["name"])
    fig = _figure(monkeypatch, case["request"])
    assert all("draw" not in lg.__dict__ for lg in _legends(fig))
    assert not any(type(a).__name__ == "_Relay" for ax in fig.axes for a in ax.artists)


def test_a_second_legend_is_above_the_second_axis_curves_too(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    case = next(c for c in CASES if "two coloured curves" in c["name"])
    request = _with_legend(case, loc="upper right")
    request["overrides"]["text_fonts"] = {
        "legend": {"more": [{"at": [0.04, 0.1], "title": "Second", "rows": [1]}]}
    }
    fig = _figure(monkeypatch, request)
    legends = _legends(fig)
    assert len(legends) == 2
    for lg in legends:
        assert not _covered_by_later_curves(fig, lg)
