"""The shared Y range of an x-break export, the BACKEND half of the screen == export pin.

``frontend/src/lib/breakYRangeFixture.test.ts`` runs the real break panels and
records, per case, the one y range every panel settles on (``want``) beside the
exact export request. Here the exported panels must land on the same range,
with error-bar ends counted, a log y rounded to its decades, and hidden series,
a reference line and sub-floor bar ends counted for nothing.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import matplotlib.pyplot as plt
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_break_range import apply_break_y_range, break_y_range

client = TestClient(app)

DATA = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "break_y_range.json").read_text(encoding="utf-8")
)


def _ylims(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[tuple[float, float]]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return [(float(ax.get_ylim()[0]), float(ax.get_ylim()[1])) for ax in kept[-1].axes]


@pytest.mark.parametrize("case", DATA["cases"], ids=[c["name"] for c in DATA["cases"]])
def test_every_exported_panel_has_the_screens_y_range(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    lims = _ylims(monkeypatch, case["request"])
    assert len(lims) == case["panels"]
    for lim in lims:
        assert lim == pytest.approx(tuple(case["want"]), rel=1e-9, abs=1e-9)


# ---- the range function itself, against hand-stated values ----


def test_linear_range_is_uplots_snapped_pad_of_the_data_and_the_bar_ends() -> None:
    pts = np.array([1.0, 2.25, 5.5])
    # 1..5.5: pad 10 % = 0.45 -> 0.55..5.95, snapped out to a tenth of the decade -> 0.5..6.0
    assert break_y_range(pts, np.empty(0), log=False, scan=False) == pytest.approx((0.5, 6.0))
    # bars -1..6.15 extend it; 7.15 span -> pad 0.715 -> -1.715..6.865 -> -1.8..6.9 (snap 0.1)
    out = break_y_range(pts, np.array([-1.0, 6.15]), log=False, scan=False)
    assert out == pytest.approx((-1.8, 6.9))


def test_a_scanned_x_takes_the_unsnapped_ten_percent_pad_soft_at_zero() -> None:
    pts = np.array([1.0, 5.5])
    assert break_y_range(pts, np.empty(0), log=False, scan=True) == pytest.approx((0.55, 5.95))
    # data on one side of zero never pad across it
    soft = break_y_range(np.array([0.2, 5.0]), np.empty(0), log=False, scan=True)
    assert soft == pytest.approx((0.0, 5.48))


def test_log_range_snaps_to_decades_and_skips_bar_ends_under_the_floor() -> None:
    pts = np.array([2.0, 7.0, 5000.0, 0.0, -3.0])  # <= 0 draws nothing on a log axis
    ends = np.array([0.01, 9000.0])  # 0.01 < 2 / 100: runs to the floor, does not stretch the view
    assert break_y_range(pts, ends, log=True, scan=False) == (2.0, 10000.0)
    assert break_y_range(np.array([-1.0, 0.0]), np.empty(0), log=True, scan=False) is None


def test_reference_lines_and_the_rug_range_nothing_on_a_shared_y() -> None:
    fig, axes = plt.subplots(1, 2, sharey=True)
    try:
        for ax, xs in zip(axes, ([0, 1, 2], [20, 21, 22]), strict=True):
            ax.plot(xs, [1.0, 3.0, 5.5])
            ax.axhline(500.0)  # a reference line: blended transform, not data
            # a rug-like tick row in axes-fraction y
            ax.plot(xs, [0.0, 0.0, 0.0], transform=ax.get_xaxis_transform(), clip_on=False)
        apply_break_y_range(list(axes), "linear")
        assert axes[0].get_ylim() == pytest.approx((0.5, 6.0))
        assert axes[1].get_ylim() == pytest.approx((0.5, 6.0))
    finally:
        plt.close(fig)
