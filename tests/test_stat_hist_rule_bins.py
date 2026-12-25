"""A bin rule that asks for billions of bins is refused before anything is allocated."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.statplots import histogram, histogram_multi
from quantized.calc.statplots_hist_opts import histogram_options
from quantized.calc.statplots_marginal import marginal_series

# 40 ordinary readings and one over-range sentinel (a Keithley reports 9.9e37)
GLITCH = [*(1.0 + 1e-5 * k for k in range(40)), 9.9e37]


@pytest.mark.parametrize("log", [False, True])
def test_fd_refuses_by_name_on_every_path(log: bool) -> None:
    data = GLITCH if not log else [*GLITCH[:-1], 1e300]
    for call in (
        lambda: histogram(data, log=log),
        lambda: histogram_multi([data], log=log),
        lambda: histogram_options([data], height="percent", log=log),
    ):
        with pytest.raises(ValueError, match="the fd bin rule needs .* bins"):
            call()


def test_marginal_strip_refuses_too() -> None:
    with pytest.raises(ValueError, match="the fd bin rule needs"):
        marginal_series(GLITCH, list(range(len(GLITCH))))


def test_the_count_it_reports_is_numpys_rule() -> None:
    # range / (2 IQR n^(-1/3)), Freedman & Diaconis (1981)
    v = np.array([0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 1e7])
    q1, q3 = np.percentile(v, [25, 75])
    need = 1e7 / (2 * (q3 - q1) * v.size ** (-1 / 3))
    assert need > 100_000
    with pytest.raises(ValueError, match=f"needs {need:.3g} bins".replace("+", r"\+")):
        histogram(v)


def test_ordinary_rules_are_unchanged_and_other_rules_still_bin() -> None:
    v = np.sin(np.arange(200.0)) * 3 + np.arange(200.0) % 7
    assert histogram(v)["edges"] == list(np.histogram(v, bins="fd")[1])
    for rule in ("sturges", "scott", "auto", "sqrt", "rice"):
        assert histogram(GLITCH, bins=rule)["counts"] == list(np.histogram(GLITCH, bins=rule)[0])
