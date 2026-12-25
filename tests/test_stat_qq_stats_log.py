"""On a log value axis the Q-Q box's normality test is of ln(value), the plot drawn."""

from __future__ import annotations

import numpy as np
from scipy import stats as sps

from quantized.calc.figure_qq_stats import ad_p_value, qq_stats_lines

# the lognormal's own quantiles: lognormal by construction, far from normal
V = sps.lognorm.ppf((np.arange(40) + 0.5) / 40, 1.5, scale=10.0).tolist()


def test_log_axis_tests_lognormality_and_says_so() -> None:
    a2 = float(sps.anderson(np.log(V), "norm", method="interpolate").statistic)
    lines = qq_stats_lines(V, ["mean", "ad", "p"], "norm", log=True)
    assert lines[0] == f"Mean = {float(f'{np.mean(V):.4g}'):g}"  # of the values, as before
    assert lines[1] == f"A-D (ln x) = {a2:.4g}"
    p = ad_p_value(a2, len(V))
    assert p > 0.9 and lines[2] == f"p (ln x) = {p:.3f}"


def test_linear_axis_is_unchanged() -> None:
    lines = qq_stats_lines(V, ["ad", "p"], "norm")
    assert lines[0].startswith("A-D = ") and lines[1] == "p < 0.001"
