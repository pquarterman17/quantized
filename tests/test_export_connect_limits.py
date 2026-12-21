"""A connected line takes the axis limits of the same data drawn straight (plan item 55).

A segments / spline / B-spline series is drawn as a dense path with NaN separators, which made the
autoscale read an X "with a missing value" and pad it by the canvas' full-scan 2 %, while the screen
(finite X rows) and a straight line start and end exactly on the data. The line keeps its data rows
for that decision (``figure_autoscale.ROWS_ATTR``).
"""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
X = [0, 1, 2, 3, 4, 5, 6, 7]
Y = [1, 3, 2, 4, 2.5, 5, 3.5, 4.5]


def _limits(monkeypatch: pytest.MonkeyPatch, style: dict[str, Any], y: list[float | None]) -> Any:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    body = {
        "dataset": {
            "time": X, "values": [[v] for v in y], "labels": ["S"], "units": [""], "metadata": {},
        },
        "y_keys": [0], "series_styles": [{"color": "#3366cc", "marker": True, **style}],
    }
    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    ax = kept[-1].axes[0]
    return ax.get_xlim(), ax.get_ylim()


@pytest.mark.parametrize("gap", [False, True], ids=["no gap", "a gap in Y"])
@pytest.mark.parametrize(
    "style",
    [
        {"connect": "segments2"},
        {"connect": "segments3"},
        {"connect": "monotone"},
        {"connect": "bspline"},
        {"connect": "segments2", "double_line": 4, "double_kind": "thick-thin"},
    ],
    ids=["segments2", "segments3", "monotone", "bspline", "segments2 + double line"],
)
def test_the_limits_are_those_of_a_straight_line(
    monkeypatch: pytest.MonkeyPatch, style: dict[str, Any], gap: bool
) -> None:
    y: list[float | None] = [None if gap and i == 3 else v for i, v in enumerate(Y)]
    want_x, want_y = _limits(monkeypatch, {}, y)
    got_x, got_y = _limits(monkeypatch, style, y)
    assert got_x == pytest.approx(want_x, abs=1e-12)
    # The series draws markers ("marker": True): the axis leaves their room on both sides, as the
    # screen does (lib/bubblePad.ts padMarkerScales), and no more (even, under 0.2 units).
    assert -0.2 < got_x[0] < 0 and got_x[1] - 7 == pytest.approx(-got_x[0], abs=1e-9)
    # A B-spline stays inside the hull of its points; the others may overshoot in Y by the curve.
    if style["connect"] in ("segments2", "segments3", "bspline"):
        assert got_y == pytest.approx(want_y, abs=1e-9)
