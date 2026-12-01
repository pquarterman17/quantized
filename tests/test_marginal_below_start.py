"""A marginal bin start inside the data leaves the values below it out of the strip;
the strip says how many (pass 28 U1). Counted against numpy, on the one function the
screen route and the export both call."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.statplots_marginal import marginal_series


def _data() -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(28)
    x = rng.normal(0.0, 1.0, 60)
    y = rng.uniform(1.0, 12.0, 60)  # the report's case: 60 points, y start 5, width 0.4
    return x, y


def test_points_below_the_start_are_counted_like_numpy() -> None:
    x, y = _data()
    out = marginal_series(x, y, bin_y={"width": 0.4, "start": 5.0})
    dist = out["marginals"]["y"]
    below = int(np.sum(y < 5.0))
    assert below > 0
    assert dist["below_start"] == below
    edges = np.asarray(dist["edges"])
    assert edges[0] == 5.0
    np.testing.assert_array_equal(dist["counts"], np.histogram(y, bins=edges)[0])
    assert sum(dist["counts"]) + below == y.size  # every point is binned or counted as left out
    assert "below_start" not in out["marginals"]["x"]  # the other axis is untouched


@pytest.mark.parametrize("bin_y", [None, {"width": 0.4}])
def test_no_note_without_a_start(bin_y: dict[str, float] | None) -> None:
    x, y = _data()
    assert "below_start" not in marginal_series(x, y, bin_y=bin_y)["marginals"]["y"]


def test_a_start_at_or_below_the_minimum_leaves_nothing_out() -> None:
    x, y = _data()
    for start in (float(y.min()), float(y.min()) - 3.0):
        dist = marginal_series(x, y, bin_y={"width": 0.5, "start": start})["marginals"]["y"]
        assert "below_start" not in dist
        assert sum(dist["counts"]) == y.size


def test_a_grouped_strip_keeps_the_pooled_count() -> None:
    x, y = _data()
    g = np.arange(60) % 2
    out = marginal_series(x, y, group=g, bin_y={"width": 0.4, "start": 5.0})
    assert out["marginals"]["y"]["below_start"] == int(np.sum(y < 5.0))
