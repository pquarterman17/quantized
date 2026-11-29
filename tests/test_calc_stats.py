"""Statistics utilities: golden parity vs MATLAB +utilities."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest

from quantized.calc.stats import descriptive_stats


@pytest.mark.golden
def test_descriptive_stats_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_descriptive.json")
    out = descriptive_stats(np.asarray(g["input"], dtype=float))
    compare_calc(out, g["output"])


def test_descriptive_stats_empty() -> None:
    out = descriptive_stats(np.array([]))
    assert out["N"] == 0
    assert np.isnan(out["mean"])


def _kurt_samples() -> dict[str, np.ndarray]:
    rng = np.random.default_rng(11)
    return {
        "n4": np.array([1.0, 2.0, 4.0, 9.0]),
        "n5": np.array([2.0, 4.0, 4.0, 7.0, 11.0]),
        "n10": np.array([2.1, 3.4, 1.9, 5.6, 4.2, 3.3, 2.8, 4.9, 3.1, 2.5]),
        "n200": rng.normal(3.0, 2.0, 200),
        "skewed": rng.lognormal(0.0, 1.0, 60),
    }


@pytest.mark.parametrize("name", ["n4", "n5", "n10", "n200", "skewed"])
def test_kurtosis_is_bias_corrected_excess_kurtosis(name: str) -> None:
    """G2 matches scipy ``kurtosis(bias=False)`` (Excel KURT, Origin).

    Regression: the fourth moment was divided by the sample sd**4 instead of
    the population variance squared, giving -1.06 for the golden input where
    the correct value is -0.2952.
    """
    from scipy.stats import kurtosis

    x = _kurt_samples()[name]
    got = descriptive_stats(x)["kurtosis"]
    np.testing.assert_allclose(got, kurtosis(x, bias=False), rtol=1e-12, atol=1e-12)


def test_kurtosis_golden_input_value() -> None:
    x = _kurt_samples()["n10"]
    assert descriptive_stats(x)["kurtosis"] == pytest.approx(-0.2951641496778947, rel=1e-12)
