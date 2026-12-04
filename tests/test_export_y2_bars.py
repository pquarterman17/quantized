"""A bar curve on the second (and a further) Y axis is drawn as bars in the export, as on screen.

Before wave 52 ``draw_secondary_axes`` drew every curve there as a plain line (``bars=False``, kept
from the first y2 export): the screen showed bars, the file a line. Now a bar has everything on Y2
it has on Y: fill, border, pattern, width, side by side within its own axis, stack, share,
baseline, the room of the first and last bar, zero in view, error bars and the value on the bar.
"""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.container import BarContainer

from quantized.app import app

client = TestClient(app)


def _fig(
    monkeypatch: pytest.MonkeyPatch, columns: list[list[float]], styles: list[Any], **extra: Any
) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    body = {
        "dataset": {
            "time": [1, 2, 3, 4, 5],
            "values": [[c[r] for c in columns] for r in range(5)],
            "labels": [f"S{i}" for i in range(len(columns))],
            "units": [""] * len(columns),
            "metadata": {},
        },
        "y_keys": list(range(len(columns))),
        "fmt": "png",
        "dpi": 60,
        "filename": "f",
        "series_styles": styles,
        **extra,
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


LINE = [10.0, 12.0, 11.0, 14.0, 13.0]
BARS = [1.0, 3.0, 2.0, 5.0, 4.0]


def test_a_bar_curve_on_y2_is_bars_not_a_line(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _fig(monkeypatch, [LINE, BARS], [None, {"bars": True}], y2_keys=[1])
    ax, ax2 = fig.axes[0], fig.axes[1]
    assert not ax2.lines and any(isinstance(c, BarContainer) for c in ax2.containers)
    assert len(ax.lines) >= 1
    assert ax2.get_ylim() == pytest.approx((0.0, 5.5))  # zero in view
    assert ax.get_xlim() == pytest.approx((0.5, 5.5))  # the first and last bar whole


def test_the_look_of_a_bar_reaches_y2(monkeypatch: pytest.MonkeyPatch) -> None:
    style = {"bars": True, "fill_color": "#ffffff", "fill_alpha": 1, "fill_pattern": "forward",
             "pattern_color": "#7f469b", "edge_color": "#000000", "edge_width": 2, "bar_width": 0.4}
    fig = _fig(monkeypatch, [LINE, BARS], [None, style], y2_keys=[1])
    patch = next(c for c in fig.axes[1].containers if isinstance(c, BarContainer)).patches[0]
    assert patch.get_hatch() == "//"
    assert patch.get_linewidth() == 2
    assert patch.get_width() == pytest.approx(0.4)


def test_bars_stack_and_group_within_their_own_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    stack = {"bars": True, "stack": True}
    fig = _fig(monkeypatch, [LINE, BARS, BARS], [None, stack, stack], y2_keys=[1, 2])
    tops = [c.patches[0].get_y() + c.patches[0].get_height()
            for c in fig.axes[1].containers if isinstance(c, BarContainer)]
    assert tops == pytest.approx([1.0, 2.0])
    side = {"bars": True, "bar_side": True}
    first = {"bars": True, "bar_side": True}
    fig = _fig(monkeypatch, [LINE, BARS, BARS], [first, side, side], y2_keys=[1, 2])
    own = [c for c in fig.axes[1].containers if isinstance(c, BarContainer)]
    widths = [c.patches[0].get_width() for c in own]
    assert widths == pytest.approx([0.3, 0.3])  # two on Y2: the bar on Y does not join their group


def test_a_share_on_y2_and_the_value_on_the_bar(monkeypatch: pytest.MonkeyPatch) -> None:
    share = {"bars": True, "stack": True, "stack_percent": True, "bar_value": "centre"}
    fig = _fig(monkeypatch, [LINE, BARS, BARS], [None, share, dict(share)], y2_keys=[1, 2])
    ax2 = fig.axes[1]
    assert ax2.get_ylim() == pytest.approx((0.0, 100.0))
    assert [t.get_text() for t in ax2.texts if t.get_gid() == "bar-value"][:2] == ["1", "3"]


def test_a_baseline_on_y2_and_error_bars(monkeypatch: pytest.MonkeyPatch) -> None:
    area = {"fill": "under", "fill_base": "axis"}
    fig = _fig(monkeypatch, [LINE, BARS], [None, area], y2_keys=[1])
    assert fig.axes[1].collections  # the area is drawn on Y2
    err = [None, {"y": {"plus": [1.0] * 5, "minus": [1.0] * 5}}]
    fig = _fig(monkeypatch, [LINE, BARS], [None, {"bars": True}], y2_keys=[1], error_spans=err)
    assert fig.axes[1].containers  # bars with their error bars


def test_a_share_on_a_further_axis_keeps_true_values(monkeypatch: pytest.MonkeyPatch) -> None:
    """A share is Y and Y2 only on the canvas: a Y3 stack is drawn in true values there too."""
    share = {"bars": True, "stack": True, "stack_percent": True}
    fig = _fig(
        monkeypatch, [LINE, BARS, BARS], [None, share, dict(share)],
        y_axes=[{"keys": [1, 2], "scale": "linear"}],
    )
    last = fig.axes[-1]
    assert last.get_ylim()[1] < 50  # true values (the stack reaches 10), never 0 to 100
