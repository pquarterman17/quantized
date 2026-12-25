"""``qz run`` and the exported script apply a recorded step's range and X unit
as the app does (``lib/signalRange.ts``)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from scipy.signal import medfilt

import quantized.api as qz
from quantized.datastruct import DataStruct

X = np.arange(10.0)
Y = np.array([0.0, 9, 1, 8, 2, 7, 3, 6, 4, 5])
DATA = DataStruct.create(X, Y[:, None], labels=["y"], units=["V"], metadata={"x_column_unit": "s"})
MEDIAN: dict[str, Any] = {"op": "sigop", "method": "median", "channels": [0], "args": {"window": 3}}


@pytest.mark.parametrize("rng", [{"rows": [2, 7]}, {"x": [1.5, 7.5]}])
def test_a_row_keeping_filter_runs_on_the_range_and_blanks_the_rest(rng: dict[str, Any]) -> None:
    out = qz.replay_transform(DATA, {**MEDIAN, "fitRange": rng}).values[:, 0]
    np.testing.assert_allclose(out[3:7], medfilt(Y[2:8], 3)[1:5])
    assert np.isnan(out[[0, 1, 8, 9]]).all()


def test_a_resample_grid_spans_only_the_range() -> None:
    step = {"op": "resample", "mode": "n_points", "nPoints": 3, "fitRange": {"x": [2, 6]}}
    out = qz.replay_transform(DATA, step)
    np.testing.assert_array_equal(out.time, [2, 4, 6])
    np.testing.assert_array_equal(out.values[:, 0], Y[[2, 4, 6]])


@pytest.mark.parametrize(
    ("extra", "why"),
    [
        ({"fitRange": {"rows": [2, 12]}}, "beyond"),
        ({"fitRange": {"rowIds": [1, 2, 3, 4]}}, "picked by hand"),
        ({"fitRange": {"x": [3, 4]}}, "fewer than"),
        ({"args": {"xMin": 1}, "xUnit": "Oe"}, "recorded for X in Oe"),
    ],
)
def test_it_refuses_rather_than_reading_the_whole_file(extra: dict[str, Any], why: str) -> None:
    with pytest.raises(ValueError, match=why):
        qz.replay_transform(DATA, {**MEDIAN, **extra})
