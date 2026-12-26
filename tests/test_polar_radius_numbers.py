"""The radius numbers of a polar export never stand on each other, and the centre's number stands
beside the point where the spokes cross."""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import numpy as np
import pytest

from quantized.calc.figure_polar import render_polar_figure
from quantized.calc.figure_polar_labels import CENTRE_GID
from quantized.calc.figure_ring_fit import RIM_GID

RINGS = [0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6]


def _render(monkeypatch: pytest.MonkeyPatch, height: float, rings: list[float]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        real(self, *a, **kw)
        kept.append(self)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    th = np.arange(0.0, 361.0, 3.0)
    render_polar_figure(
        th, [("a", 1.0 + 0.6 * np.cos(np.radians(2 * th)))], r_lim=(rings[0], rings[-1]),
        r_ticks=rings, fmt="png", width_in=height * 1.5, height_in=height,
    )
    return kept[-1]


def _numbers(fig: Any) -> list[Any]:
    (ax,) = fig.axes
    fig.canvas.draw()
    texts = [t for t in ax.get_yticklabels() if t.get_visible() and t.get_text()]
    texts += [t for t in ax.texts if t.get_gid() in (RIM_GID, CENTRE_GID)]
    return texts


@pytest.mark.parametrize("height", [1.6, 2.5, 4.0, 7.0])
def test_no_two_radius_numbers_overlap(monkeypatch: pytest.MonkeyPatch, height: float) -> None:
    fig = _render(monkeypatch, height, RINGS)
    texts = _numbers(fig)
    boxes = [t.get_window_extent(fig.canvas.get_renderer()) for t in texts]
    hits = [
        (texts[i].get_text(), texts[j].get_text())
        for i in range(len(boxes)) for j in range(i + 1, len(boxes))
        if boxes[i].overlaps(boxes[j])
    ]
    assert hits == []
    assert {"0.4", "1.6"} <= {t.get_text() for t in texts}  # the ends of the range stay


def test_a_roomy_polar_keeps_every_radius_number(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _render(monkeypatch, 7.0, [0.0, 1.0, 2.0])
    assert {t.get_text().rstrip("0").rstrip(".") or "0" for t in _numbers(fig)} == {"0", "1", "2"}


def test_the_centre_number_stands_off_the_crossing_spokes(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _render(monkeypatch, 4.0, RINGS)
    (ax,) = fig.axes
    (note,) = [t for t in ax.texts if t.get_gid() == CENTRE_GID]
    fig.canvas.draw()
    box = note.get_window_extent(fig.canvas.get_renderer())
    cx, cy = ax.transData.transform((0.0, ax.get_rmin()))
    assert box.x0 > cx and box.y0 > cy


def test_three_numbers_stay_where_three_fit() -> None:
    from matplotlib.transforms import Bbox

    from quantized.calc.figure_polar_labels import _choose

    # outermost first: the centre's touches its neighbour, and no every-m-th ring leaves three
    spans = [(100, 110), (82, 92), (90, 100.5), (60, 70), (65, 75)]
    boxes = [Bbox.from_extents(0, a, 10, b) for a, b in spans]
    numbers = [(float(5 - i), box, None) for i, box in enumerate(boxes)]
    kept = [i for i in range(len(numbers)) if i not in _choose(numbers, 1.0)]
    assert len(kept) >= 3 and kept[0] == 0


def test_the_even_step_stands_and_the_centre_number_never_costs_one() -> None:
    from matplotlib.transforms import Bbox

    from quantized.calc.figure_polar_labels import CENTRE_GID, _choose

    class _Centre:
        def get_gid(self) -> str:
            return CENTRE_GID

    # seven rings, each touching its neighbours; the centre's number stands on the seventh
    spans = [(100 - 10 * i, 112 - 10 * i) for i in range(7)] + [(35, 47)]
    numbers: list[Any] = [
        (float(8 - i), Bbox.from_extents(0, a, 10, b), None) for i, (a, b) in enumerate(spans)
    ]
    numbers[-1] = (1.0, numbers[-1][1], _Centre())
    kept = [i for i in range(len(numbers)) if i not in _choose(numbers, 1.0)]
    assert kept == [0, 2, 4, 6]  # 8 6 4 2, not 8 4 1
