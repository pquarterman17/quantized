"""Savitzky-Golay conditioning, bin edges that divide a range, and unknown interpolation names.

References: exact rational least squares (``fractions``), and arithmetic on the typed edges."""

from fractions import Fraction

import numpy as np
import pytest

from quantized.calc.aggregate import dataset_algebra
from quantized.calc.corrections import apply_corrections
from quantized.calc.hist_bins import HistSpec, hist_counts
from quantized.calc.linear_uncertainty import smoothing_operator
from quantized.calc.processing import smooth_data
from quantized.calc.statplots_binwidth import width_edges
from quantized.calc.statplots_hist_opts import histogram_options
from quantized.datastruct import DataStruct


def _exact_fit(y: list[int], order: int, at: int) -> float:
    """Value at row ``at`` of the least-squares polynomial through ``y``, in exact rationals."""
    half = len(y) // 2
    ts = [Fraction(k - half) for k in range(len(y))]
    m = [[sum(t ** (i + j) for t in ts) for j in range(order + 1)]
         + [sum(t**i * v for t, v in zip(ts, y, strict=True))] for i in range(order + 1)]
    for c in range(order + 1):
        for r in range(order + 1):
            if r != c:
                f = m[r][c] / m[c][c]
                m[r] = [a - f * b for a, b in zip(m[r], m[c], strict=True)]
    return float(sum(m[i][-1] / m[i][i] * ts[at] ** i for i in range(order + 1)))


@pytest.mark.parametrize(("half", "order"), [(10, 15), (25, 12), (100, 8), (250, 5)])
def test_savgol_matches_exact_least_squares(half: int, order: int) -> None:
    rng = np.random.default_rng(1)
    w = 2 * half + 1
    y = [int(v) for v in rng.integers(-1000, 1000, w + 4)]
    got = smooth_data(np.array(y, dtype=float), method="savitzky-golay", window=half,
                      poly_order=order)
    for row, start, at in [(0, 0, 0), (half - 1, 0, half - 1), (half + 2, 2, half),
                           (len(y) - 1, len(y) - w, w - 1)]:
        assert got[row] == pytest.approx(_exact_fit(y[start : start + w], order, at), abs=1e-8)
    # the uncertainty operator is the same linear map
    op = smoothing_operator(len(y), method="savitzky-golay", window=half, poly_order=order)
    np.testing.assert_allclose(op @ np.array(y, dtype=float), got, atol=1e-8)


@pytest.mark.parametrize(("begin", "end", "width", "n"), [(0, 0.9, 0.3, 3), (0.1, 0.4, 0.05, 6)])
def test_a_width_that_divides_the_range_ends_on_the_end(
    begin: float, end: float, width: float, n: int
) -> None:
    v = np.array([begin, end])
    edges, counts = hist_counts(v, HistSpec(begin, end, width, "left", "full", "count"))
    assert (len(edges), edges[-1], counts.sum()) == (n + 1, end, 2)
    got = histogram_options([v], fixed={"width": width, "begin": begin, "end": end})
    assert (got["n_bins"], got["outside"], got["edges"][-1]) == (n, 0, end)
    strip = width_edges(v, width, begin)
    assert (len(strip), strip[-1]) == (n + 1, end)


def test_unknown_interpolation_names_are_refused() -> None:
    d = DataStruct.create([0.0, 1, 2, 3], [0.0, 1, 8, 27], labels=["a"], units=["u"], metadata={})
    with pytest.raises(ValueError, match="interp_method"):
        dataset_algebra(d, d, "A+B", interp_method="nearest")
    with pytest.raises(ValueError, match="bg_interp"):
        apply_corrections(d, {}, bg_dataset=d, bg_interp="nearest")
