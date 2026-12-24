"""Regressions from the statistics audit: constant samples, paired gaps, t quantile."""

from __future__ import annotations

import math

import numpy as np
import pytest
from scipy import stats as sps

from quantized.calc.stats import _t_inv, anova1, descriptive_stats
from quantized.calc.stats_contingency import chi_square_gof, chi_square_independence
from quantized.calc.stats_dist import fit_distribution
from quantized.calc.stats_equivalence import tost_one_sample
from quantized.calc.stats_group_tests import posthoc_pairwise, variance_test, welch_anova
from quantized.calc.stats_rowtests import row_t_tests
from quantized.calc.stats_screening import response_screening
from quantized.calc.stats_tests import (
    anderson_darling,
    friedman,
    kruskal_wallis,
    ks_normal,
    levene,
    recommend_test,
    shapiro_wilk,
    sign_test,
    wilcoxon_signed_rank,
)

# np.mean([0.1] * 3) != 0.1, which made a constant sample look like it varied.
C3 = np.full(3, 0.1)
C7 = np.full(7, 0.1)


def test_descriptive_of_constant_column_has_zero_spread_and_no_shape() -> None:
    for c in (C3, C7):
        s = descriptive_stats(c)
        assert (s["mean"], s["std"], s["var"], s["sem"]) == (0.1, 0.0, 0.0, 0.0)
        assert math.isnan(s["skewness"]) and math.isnan(s["kurtosis"])


def test_anova_of_identical_constant_groups_is_not_significant() -> None:
    r = anova1([C3, C7])
    assert (r["fStat"], r["pValue"], r["ssWithin"], r["ssBetween"]) == (0.0, 1.0, 0.0, 0.0)


def test_row_tests_report_a_constant_row_as_untestable() -> None:
    one = row_t_tests([[0.1] * 3], design="one-sample", mu=0.1)["rows"][0]
    two = row_t_tests([[0.1] * 3], [[0.1] * 7])["rows"][0]
    for row in (one, two):
        assert row["p"] is None and row["status"].startswith("zero variance")


@pytest.mark.parametrize(
    "call",
    [
        lambda: shapiro_wilk(C7),
        lambda: anderson_darling(C7),
        lambda: ks_normal(C7),
        lambda: levene([C3, C7]),
        lambda: kruskal_wallis([C3, C7]),
        lambda: friedman([C3, C3, C3]),
        lambda: welch_anova([C3, C7]),
        lambda: posthoc_pairwise([C3, C7], method="lsd"),
        lambda: variance_test([C3, C7], method="bartlett"),
        lambda: variance_test([C3, np.arange(5.0)], method="f-test"),
        lambda: tost_one_sample(C7, margin=1.0),
        lambda: fit_distribution(C7, "normal"),
        lambda: chi_square_gof(np.zeros(3)),
        lambda: chi_square_independence([[0, 0], [0, 0]]),
    ],
)
def test_undefined_inputs_are_refused_not_answered_with_noise(call) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(ValueError):
        call()


def test_recommend_does_not_call_a_constant_group_normal() -> None:
    r = recommend_test([np.full(8, 0.1), np.arange(8.0)])
    assert r["parametric"] is False
    assert r["recommendation"] == "Mann-Whitney U"
    assert any("identical" in s for s in r["reasons"])


def test_paired_tests_drop_whole_pairs() -> None:
    nan = np.nan
    x = np.array([1.0, 2, nan, 4, 5, 6, 7, 9])
    y = np.array([1.5, nan, 3, 4.9, 5.1, 6.7, 7.2, 8.0])
    keep = np.isfinite(x) & np.isfinite(y)
    assert wilcoxon_signed_rank(x, y)["p"] == pytest.approx(sps.wilcoxon(x[keep], y[keep]).pvalue)
    assert sign_test(x, y)["n"] == int(keep.sum())
    got = recommend_test([x, y], paired=True)["checks"]["shapiro_p"][0]
    assert got == pytest.approx(sps.shapiro(x[keep] - y[keep]).pvalue)


@pytest.mark.parametrize("nu", [0.5, 1.0, 2.0, 5.0, 40.0])
@pytest.mark.parametrize("p", [0.95, 0.975, 0.995, 0.9995])
def test_t_quantile_matches_scipy_in_the_heavy_tail(nu: float, p: float) -> None:
    assert _t_inv(p, nu) == pytest.approx(sps.t.ppf(p, nu), rel=1e-9)


def test_screening_keeps_numeric_levels_apart_past_six_digits() -> None:
    levels = [100000.0] * 3 + [100000.4] * 3
    r = response_screening(
        [[1.0, 2, 3, 7, 8, 9]], [levels], y_names=["y"], x_names=["x"], x_kinds=["nominal"]
    )["results"][0]
    assert r["n_levels"] == 2 and r["p"] is not None


@pytest.mark.parametrize(
    ("groups", "expected"),
    [
        ([[1, 1, 2, 2], [3, 3, 4, 4]], "Mann-Whitney U"),
        ([[1, 1, 2, 2], [3, 3, 5, 5]], "Mann-Whitney U"),
        ([[0, 0, 0, 1, 1, 1], [0, 0, 0, 1, 1, 1]], "Mann-Whitney U"),
        ([[1, 1, 2, 2], [3, 3, 4, 4], [5, 5, 6, 6]], "Kruskal-Wallis H"),
        ([[3, 3, 3], [7, 7, 7], [9, 9, 9]], "Kruskal-Wallis H"),
    ],
)
def test_chooser_answers_when_levene_is_undefined(
    groups: list[list[int]], expected: str
) -> None:
    arrays = [np.asarray(g, dtype=float) for g in groups]
    got = recommend_test(arrays)
    assert got["recommendation"] == expected
    assert got["checks"]["levene_p"] is None
    assert any(r.startswith("equal variances not checked") for r in got["reasons"])
    with pytest.raises(ValueError, match="levene"):
        levene(arrays)
