"""Log-spaced bins count every value: the edges do not lose the ends to ``exp(ln(v))`` rounding."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.statplots import histogram, histogram_multi
from quantized.calc.statplots_hist_opts import histogram_options


def _counts(values: list[float], bins: str | int) -> list[tuple[float, ...]]:
    one = histogram(values, bins=bins, log=True)["counts"]
    multi = histogram_multi([values], bins=bins, log=True)["series"][0]["counts"]
    opts = histogram_options([values], bins=bins, height="count", log=True)["series"][0]["counts"]
    return [tuple(one), tuple(multi), tuple(opts)]


def _by_hand(values: list[float], bins: int) -> tuple[float, ...]:
    """Equal bins of ln(value), the rule the module states."""
    return tuple(float(c) for c in np.histogram(np.log(values), bins=bins)[0])


@pytest.mark.parametrize(
    "values",
    [
        [3.0, 7.0, 11.0],  # exp(ln 3) > 3 and exp(ln 11) > 11: the 3 was dropped
        [0.1, 0.3, 7.7, 123.456],  # both ends were dropped or moved
        [1.0, 10.0, 100.0],  # 10 sits on the interior edge of two bins
    ],
)
@pytest.mark.parametrize("bins", [2, 3])
def test_every_value_is_in_the_bin_of_its_logarithm(values: list[float], bins: int) -> None:
    for got in _counts(values, bins):
        assert got == _by_hand(values, bins)


def test_no_value_is_lost_over_many_samples() -> None:
    for seed in range(200):
        v = np.random.default_rng(seed).lognormal(0.0, 2.0, 30).tolist()
        assert [sum(c) for c in _counts(v, 10)] == [30, 30, 30]
