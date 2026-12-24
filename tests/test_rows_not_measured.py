"""Blank and padded rows reach some routes as they are; each must answer as if they were not there.

The frontend half (every row source against every tool) is
``frontend/src/measuredRowsMatrix.test.ts``.
A smoother keeps the sheet's rows, so there the rule is weaker and stated: a value it returns is the
clean sheet's value, and a row it cannot smooth is blank or refused, never a made-up number.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.processing import smooth_data
from quantized.calc.signal_filters import median_filter
from quantized.calc.spectral_workbench import spectral_workbench
from quantized.calc.stats_linear_model import fit_linear_model
from quantized.datastruct import DataStruct

N = 24
X = np.arange(N, dtype=float)
Y = 10 + 3 * np.sin(X / 2) + X / 10
Z = 5 + np.cos(X / 3)


def _sheet(x: np.ndarray, y: np.ndarray) -> DataStruct:
    return DataStruct.create(x, y.reshape(-1, 1), labels=["V"], units=[""])


PADDED = _sheet(np.r_[X, np.full(3, np.nan)], np.r_[Y, np.full(3, np.nan)])
BLANK = _sheet(np.insert(X, 11, 10.5), np.insert(Y, 11, np.nan))


@pytest.mark.parametrize("dirty", [PADDED, BLANK], ids=["padded", "blank"])
def test_fft_reads_the_measured_rows_only(dirty: DataStruct) -> None:
    want = spectral_workbench(_sheet(X, Y), operation="fft", channels=[0])
    got = spectral_workbench(dirty, operation="fft", channels=[0])
    np.testing.assert_allclose(got.time, want.time)
    np.testing.assert_allclose(got.values, want.values)


def test_fft_refuses_a_measured_row_gone_blank() -> None:
    y = Y.copy()
    y[11] = np.nan  # the step across it is twice the others: not one sampling rate
    with pytest.raises(ValueError, match="not uniform"):
        spectral_workbench(_sheet(X, y), operation="fft", channels=[0])


def test_fit_model_drops_rows_without_a_response_or_a_factor() -> None:
    def fit(y: list[object], z: list[object]) -> dict[str, object]:
        return fit_linear_model(y, [{"name": "z", "kind": "continuous", "values": z}], [["z"]])

    clean = fit(list(Y), list(Z))
    dirty = fit([*Y, None, 1e6, None], [*Z, None, None, 1e6])
    assert dirty["n_dropped_missing"] == 3
    predicted = np.asarray(dirty["predicted"], dtype=float)  # one per sheet row
    np.testing.assert_allclose(predicted[:N], np.asarray(clean["predicted"], dtype=float))
    assert not np.isfinite(predicted[N:]).any()
    for key in ("summary", "parameter_estimates"):
        assert dirty[key] == clean[key]
    assert dirty["n"] == N


@pytest.mark.parametrize("method", ["moving", "gaussian", "savitzky-golay"])
@pytest.mark.parametrize("where", ["padded", "gap"])
def test_smoothing_never_makes_a_number_from_a_blank(method: str, where: str) -> None:
    y = np.r_[Y, np.full(3, np.nan)] if where == "padded" else np.where(X == 11, np.nan, Y)
    clean, dirty = smooth_data(Y, method=method, window=2), smooth_data(y, method=method, window=2)
    kept = np.flatnonzero(np.isfinite(dirty[:N]))
    assert kept.size >= N - 5
    np.testing.assert_allclose(dirty[:N][kept], clean[kept])
    assert not np.isfinite(dirty[N:]).any()


def test_median_filter_leaves_a_blank_blank() -> None:
    out = median_filter(np.r_[Y, np.full(3, np.nan)], 5)
    assert not np.isfinite(out[N:]).any()
    np.testing.assert_allclose(out[: N - 2], median_filter(Y, 5)[: N - 2])
