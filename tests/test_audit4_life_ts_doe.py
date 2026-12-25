"""Regression tests for the life-data / time-series / DOE numerical audit.

Every expected number here comes from something other than the code under
test: a hand-derived analytic Hessian, least squares, statsmodels, a published
critical value, or an exhaustive enumeration written independently. The data
are deterministic (no random sampler decides an assertion).
"""

from __future__ import annotations

from itertools import combinations, product

import numpy as np
import pytest

from quantized.calc import doe
from quantized.calc import doe_block as blk
from quantized.calc.doe_effects import effects
from quantized.calc.doe_tables import LETTERS
from quantized.calc.stats_life import fit_life
from quantized.calc.stats_life_interval import fit_life_interval
from quantized.calc.ts_stationarity import _verdict, kpss_test, stationarity

# ---------------------------------------------------------------- life data


def _sev_sample(loc: float, scale: float, n: int = 40) -> tuple[np.ndarray, np.ndarray]:
    """Smallest-extreme-value quantiles at the plotting positions; every 5th unit
    is right-censored half a scale before its quantile."""
    z = np.log(-np.log1p(-(np.arange(1, n + 1) - 0.5) / n))
    censor = (np.arange(n) % 5 == 4).astype(float)
    return loc + scale * (z - 0.5 * censor), censor


def _analytic_se(y: np.ndarray, censor: np.ndarray, mu: float, sigma: float) -> np.ndarray:
    """SE of (mu, ln sigma) from the exact observed information of the
    smallest-extreme-value log-likelihood (hand-derived second derivatives).

    failure: l = z - e^z - ln sigma;  censored: l = -e^z;  z = (y - mu) / sigma.
    """
    z = (y - mu) / sigma
    ez = np.exp(z)
    fail = censor == 0
    h_mm = -np.sum(ez) / sigma**2
    h_ss = np.sum(np.where(fail, z - z * ez - z * z * ez, -z * ez - z * z * ez))
    h_ms = -np.sum(np.where(fail, z * ez + ez - 1.0, z * ez + ez)) / sigma
    cov = np.linalg.inv(-np.array([[h_mm, h_ms], [h_ms, h_ss]]))
    return np.sqrt(np.diag(cov))


def _mu_sigma(res: dict) -> tuple[float, float, float, float]:
    rows = {r["name"].split(" ")[0]: r for r in res["parameters"]}
    return (
        rows["mu"]["estimate"],
        rows["sigma"]["estimate"],
        rows["mu"]["se"],
        rows["sigma"]["se"],
    )


@pytest.mark.parametrize(("loc", "scale"), [(100.0, 20.0), (1e5, 10.0), (0.5, 1e-3)])
def test_sev_standard_errors_match_the_analytic_information(loc: float, scale: float) -> None:
    t, c = _sev_sample(loc, scale)
    mu, sigma, se_mu, se_sigma = _mu_sigma(fit_life(t, c, distribution="sev"))
    want = _analytic_se(t, c, mu, sigma)
    assert se_mu == pytest.approx(want[0], rel=1e-6)
    assert se_sigma == pytest.approx(sigma * want[1], rel=1e-6)


@pytest.mark.parametrize(("loc", "scale"), [(100.0, 20.0), (1e5, 10.0), (0.5, 1e-3)])
def test_interval_path_standard_errors_match_the_analytic_information(
    loc: float, scale: float
) -> None:
    """Exact + right-censored rows through the interval fit: the same likelihood,
    so the same information. A location far larger than sigma used to step the
    finite-difference Hessian many sigma wide (a refusal, or a nonsense SE)."""
    t, c = _sev_sample(loc, scale)
    upper = [None if ci else float(ti) for ti, ci in zip(t, c, strict=True)]
    mu, sigma, se_mu, se_sigma = _mu_sigma(fit_life_interval(t, upper, distribution="sev"))
    want = _analytic_se(t, c, mu, sigma)
    assert se_mu == pytest.approx(want[0], rel=1e-4)
    assert se_sigma == pytest.approx(sigma * want[1], rel=1e-4)


def test_steep_weibull_interval_standard_errors() -> None:
    """Weibull shape 60 (sigma = 1/60 on ln t, mu = ln 5e5 = 13.1): the old
    Hessian step was 0.8 sigma wide and the SEs came out 12-16% too large."""
    z, c = _sev_sample(0.0, 1.0)
    t = 5e5 * np.exp(z / 60.0)
    upper = [None if ci else float(ti) for ti, ci in zip(t, c, strict=True)]
    res = fit_life_interval(t, upper, distribution="weibull")
    rows = {r["name"].split(" ")[0]: r for r in res["parameters"]}
    mu, sigma = rows["mu"]["estimate"], rows["sigma"]["estimate"]
    want = _analytic_se(np.log(t), c, mu, sigma)
    assert rows["mu"]["se"] == pytest.approx(want[0], rel=1e-4)
    assert rows["sigma"]["se"] == pytest.approx(sigma * want[1], rel=1e-4)
    assert rows["eta"]["se"] == pytest.approx(rows["eta"]["estimate"] * want[0], rel=1e-4)
    assert rows["beta"]["se"] == pytest.approx(want[1] / sigma, rel=1e-4)


@pytest.mark.parametrize("unit", [1e-9, 1e-6, 1e-3, 1e3, 1e9, 1e12])
def test_sev_fit_does_not_depend_on_the_time_unit(unit: float) -> None:
    """Changing the unit of time rescales mu, sigma and their SEs and shifts the
    log-likelihood by -r ln(unit) (the Jacobian); nothing else. Microsecond or
    1e9-cycle data used to be refused as "did not converge" / "singular"."""
    t, c = _sev_sample(100.0, 20.0)
    base = fit_life(t, c, distribution="sev")
    got = fit_life(t * unit, c, distribution="sev")
    for a, b in zip(_mu_sigma(got), _mu_sigma(base), strict=True):
        assert a == pytest.approx(b * unit, rel=1e-6)
    r = int(np.sum(c == 0))
    assert got["loglik"] == pytest.approx(base["loglik"] - r * np.log(unit), abs=1e-6)


def test_sigma_too_small_for_the_location_is_refused() -> None:
    """z = (t - mu) / sigma is resolved to eps * |mu| / sigma; at 1e12 : 1 that
    is 2e-4, coarser than the finite-difference step."""
    t, c = _sev_sample(1e12, 1.0)
    with pytest.raises(ValueError, match="standard errors|did not converge"):
        fit_life(t, c, distribution="sev")
    upper = [None if ci else float(ti) for ti, ci in zip(t, c, strict=True)]
    with pytest.raises(ValueError, match="standard errors"):
        fit_life_interval(t, upper, distribution="sev")


def test_tight_lognormal_far_from_zero_still_fits() -> None:
    """Complete lognormal sample: mu and sigma are the mean and (n-divisor) sd of
    ln t, and SE(mu) = sigma / sqrt(n) exactly. ln t / sigma is 1.2e6 here."""
    b = np.array([-1.5, -1.0, -0.6, -0.3, -0.1, 0.1, 0.3, 0.6, 1.0, 1.5])
    t = 1e9 * (1.0 + 2e-5 * b)
    res = fit_life(t, np.zeros(10), distribution="lognormal")
    rows = {r["name"].split(" ")[0]: r for r in res["parameters"]}
    sd = float(np.std(np.log(t)))
    assert rows["mu"]["estimate"] == pytest.approx(float(np.mean(np.log(t))), abs=1e-9)
    assert rows["sigma"]["estimate"] == pytest.approx(sd, rel=1e-5)
    assert rows["mu"]["se"] == pytest.approx(sd / np.sqrt(10.0), rel=1e-3)


def test_a_huge_finite_upper_bound_is_not_mistaken_for_the_location() -> None:
    """An interval row (t, 1e8] is, to the fit, a unit that survived t."""
    t, c = _sev_sample(100.0, 20.0)
    capped = [1e8 if ci else float(ti) for ti, ci in zip(t, c, strict=True)]
    open_ = [None if ci else float(ti) for ti, ci in zip(t, c, strict=True)]
    got = _mu_sigma(fit_life_interval(t, capped, distribution="sev"))
    want = _mu_sigma(fit_life_interval(t, open_, distribution="sev"))
    for a, b_ in zip(got, want, strict=True):
        assert a == pytest.approx(b_, rel=1e-5)


def test_likelihood_ratio_limits_do_not_depend_on_the_time_unit() -> None:
    t, c = _sev_sample(100.0, 20.0)
    base = fit_life(t, c, distribution="sev", ci_method="likelihood-ratio")
    for unit in (1e-12, 1e9):
        got = fit_life(t * unit, c, distribution="sev", ci_method="likelihood-ratio")
        rows = got["parameters"] + got["quantiles"]
        for g, w in zip(rows, base["parameters"] + base["quantiles"], strict=True):
            assert g["ci_low"] == pytest.approx(w["ci_low"] * unit, rel=1e-5)
            assert g["ci_high"] == pytest.approx(w["ci_high"] * unit, rel=1e-5)


# --------------------------------------------------------------- time series

# Kwiatkowski, Phillips, Schmidt & Shin (1992), Table 1, level stationarity.
_KPSS_10, _KPSS_1 = 0.347, 0.739


def _kpss_stat(y: np.ndarray) -> float:
    sm = pytest.importorskip("statsmodels.tsa.stattools")
    import warnings

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return float(sm.kpss(y, regression="c", nlags="auto")[0])


def test_kpss_rejects_at_alpha_001_when_the_statistic_is_beyond_the_1pct_value() -> None:
    """A straight ramp is far beyond the 1% critical value, so p < 0.01 and the
    test rejects at alpha = 0.01. The capped p-value (0.01) compared with
    ``< alpha`` used to read this as "not rejected"."""
    y = np.arange(120, dtype=float)
    assert _kpss_stat(y) > _KPSS_1
    k = kpss_test(y, "c")
    assert k["p_bound"] == "less" and k["statistic"] > _KPSS_1
    assert stationarity(y, "kpss", "c", 0.01)["verdict"] == "stationarity rejected by KPSS"
    assert stationarity(y, "kpss", "c", 0.05)["verdict"] == "stationarity rejected by KPSS"
    # below the table: p < 0.01 says nothing about p < 0.005
    assert stationarity(y, "kpss", "c", 0.005)["verdict"].startswith("undetermined")


def test_kpss_does_not_reject_above_the_table_just_because_alpha_is_large() -> None:
    """An alternating series has a tiny statistic (p > 0.10). At alpha = 0.2 the
    capped p-value (0.10) used to count as a rejection."""
    y = np.where(np.arange(120) % 2 == 0, 1.0, -1.0) + 0.01 * np.sin(np.arange(120))
    assert _kpss_stat(y) < _KPSS_10
    k = kpss_test(y, "c")
    assert k["p_bound"] == "greater" and k["statistic"] < _KPSS_10
    assert stationarity(y, "kpss", "c", 0.10)["verdict"] == "stationarity not rejected by KPSS"
    assert stationarity(y, "kpss", "c", 0.05)["verdict"] == "stationarity not rejected by KPSS"
    verdict = stationarity(y, "kpss", "c", 0.2)["verdict"]
    assert verdict.startswith("undetermined") and "above 0.1" in verdict


@pytest.mark.parametrize(
    ("adf_p", "bound", "kpss_p", "alpha", "start"),
    [
        (0.001, "greater", 0.10, 0.05, "stationary:"),
        (0.50, "less", 0.01, 0.05, "non-stationary:"),
        (0.50, "less", 0.01, 0.01, "non-stationary:"),
        (0.001, "less", 0.01, 0.01, "conflicting:"),
        (0.50, "greater", 0.10, 0.10, "inconclusive:"),
        (0.50, "interpolated", 0.04, 0.05, "non-stationary:"),
        (0.50, "interpolated", 0.06, 0.05, "inconclusive:"),
        (0.001, "greater", 0.10, 0.20, "undetermined:"),
        (0.50, "less", 0.01, 0.001, "undetermined:"),
    ],
)
def test_combined_verdict_table(
    adf_p: float, bound: str, kpss_p: float, alpha: float, start: str
) -> None:
    verdict = _verdict({"p_value": adf_p}, {"p_value": kpss_p, "p_bound": bound}, alpha)
    assert verdict.startswith(start)


# ------------------------------------------------------------ DOE: effects


def _effects_of(design: doe.Design, y: np.ndarray) -> dict[str, float]:
    cols = {LETTERS[j]: [float(v) for v in design.coded[:, j]] for j in range(design.k)}
    terms = [[LETTERS[j] for j in t] for t in design.terms]
    resp = [None if np.isnan(v) else float(v) for v in y]
    return {e["term"]: e["effect"] for e in effects(cols, resp, terms)["effects"]}  # type: ignore[union-attr,index]


def _least_squares_effects(design: doe.Design, y: np.ndarray) -> dict[str, float]:
    ok = ~np.isnan(y)
    x = np.column_stack(
        [np.ones(int(ok.sum()))]
        + [np.prod(design.coded[ok][:, list(t)], axis=1) for t in design.terms]
    )
    beta = np.linalg.lstsq(x, y[ok], rcond=None)[0]
    return {
        "*".join(LETTERS[j] for j in t): 2.0 * float(b)
        for t, b in zip(design.terms, beta[1:], strict=True)
    }


def _response(design: doe.Design) -> np.ndarray:
    """A deterministic response with every main effect and some curvature."""
    c = design.coded
    return 10.0 + c @ np.arange(1.0, design.k + 1.0) + 0.7 * c[:, 0] * c[:, 1] + np.sin(
        np.arange(c.shape[0])
    )


@pytest.mark.parametrize(
    "design",
    [
        doe.full_factorial(3),
        doe.full_factorial(3, replicates=2),
        doe.fractional_factorial(5, 2),
        doe.plackett_burman(12, 5),
        doe.plackett_burman(12, 11),
    ],
    ids=["2^3", "2^3 x2", "2^(5-2)", "PB12 k=5", "PB12 k=11"],
)
def test_complete_design_effects_equal_least_squares(design: doe.Design) -> None:
    y = _response(design)
    got, want = _effects_of(design, y), _least_squares_effects(design, y)
    assert got.keys() == want.keys()
    for term, value in want.items():
        assert got[term] == pytest.approx(value, abs=1e-10)


def test_incomplete_design_with_balanced_but_correlated_columns_is_refused() -> None:
    """12-run Plackett-Burman, 5 factors, runs 7 and 10 without a response: every
    factor still has 5 high and 5 low runs, but the columns are no longer
    orthogonal, so a difference of means is NOT the factor's effect (least
    squares disagrees). It used to be reported as the effect."""
    design = doe.plackett_burman(12, 5)
    y = _response(design)
    y[[6, 9]] = np.nan
    ok = ~np.isnan(y)
    for j in range(design.k):  # balanced: the old per-term check passes
        assert np.sum(design.coded[ok, j] > 0) == np.sum(design.coded[ok, j] < 0)
    mean_diff = {
        LETTERS[j]: float(
            y[ok][design.coded[ok, j] > 0].mean() - y[ok][design.coded[ok, j] < 0].mean()
        )
        for j in range(design.k)
    }
    ls = _least_squares_effects(design, y)
    assert max(abs(mean_diff[t] - ls[t]) for t in ls) > 0.1  # the old numbers were wrong
    with pytest.raises(ValueError, match="not orthogonal"):
        _effects_of(design, y)


def test_dropping_a_whole_replicate_keeps_the_contrasts_orthogonal() -> None:
    design = doe.full_factorial(3, replicates=2)
    y = _response(design)
    y[8:] = np.nan
    got, want = _effects_of(design, y), _least_squares_effects(design, y)
    for term, value in want.items():
        assert got[term] == pytest.approx(value, abs=1e-10)


def test_aliased_terms_are_refused() -> None:
    design = doe.fractional_factorial(3, 1)  # C = AB
    cols = {LETTERS[j]: [float(v) for v in design.coded[:, j]] for j in range(3)}
    with pytest.raises(ValueError, match="aliased"):
        effects(cols, [1.0, 2.0, 3.0, 5.0], [["A"], ["B"], ["C"], ["A", "B"]])


# ----------------------------------------------------------- DOE: blocking


def _enumerate_best(k: int, n_gen: int, relation: list[int], bits: int) -> tuple[int, int]:
    """(lowest confounded order, number of confounded classes of that order) of
    the best block structure, by brute force (independent of ``doe_block``).

    Every alias class has exactly one word over the ``k - n_gen`` base factors,
    so block structures are the ``bits``-dimensional subspaces of GF(2)^(k-n_gen);
    each is listed once, by its reduced row echelon basis.
    """
    base = k - n_gen
    group = [0, *relation]

    def order(v: int) -> int:
        return min(bin(v ^ g).count("1") for g in group)

    best: tuple[int, int] | None = None
    for pivots in combinations(range(base), bits):
        free = [[c for c in range(p + 1, base) if c not in pivots] for p in pivots]
        for fill in product(*[range(2 ** len(f)) for f in free]):
            rows = [
                (1 << p) | sum(1 << c for i, c in enumerate(f) if x >> i & 1)
                for p, f, x in zip(pivots, free, fill, strict=True)
            ]
            span = [0]
            for r in rows:
                span += [s ^ r for s in span]
            orders = [order(v) for v in span[1:]]
            low = min(orders)
            key = (low, -orders.count(low))
            if low >= 2 and (best is None or key > best):
                best = key
    assert best is not None
    return best[0], -best[1]


_BLOCK_CASES = [(5, 0, 2), (6, 0, 3), (6, 2, 2), (9, 3, 3), (8, 2, 4), (9, 2, 4), (11, 4, 4)]


@pytest.mark.parametrize(("k", "p", "bits"), _BLOCK_CASES)
def test_standard_block_generators_are_the_documented_optimum(k: int, p: int, bits: int) -> None:
    """The standard generators maximise the lowest confounded order, then
    minimise how many effects of that order are confounded. For 2^(9-3) in 8
    blocks and 2^(8-2), 2^(9-2), 2^(11-4) in 16 the search used to stop at its
    candidate cap while still walking equivalent words and bases of the same
    block structures, and returned a set confounding one or two more
    two-factor interactions than necessary."""
    design = doe.full_factorial(k) if p == 0 else doe.fractional_factorial(k, p)
    relation = blk.relation_masks(design)
    blocked = blk.apply_blocking(design, bits)
    words = [blk.parse_word(g, k) for g in blocked.block_generators]
    orders = blk.block_group_orders(words, relation)
    low = min(orders)
    assert (low, orders.count(low)) == _enumerate_best(k, p, relation, bits)


def test_blocking_a_large_fraction_finishes() -> None:
    """2^(11-4) in 16 blocks did not return (minutes of search over equivalent
    words); the blocks must still be a valid, balanced split."""
    design = doe.fractional_factorial(11, 4)
    blocked = blk.apply_blocking(design, 4)
    labels = np.asarray(blocked.block)
    assert sorted(set(labels.tolist())) == list(range(1, 17))
    assert set(np.bincount(labels)[1:].tolist()) == {design.n_runs // 16}
    for t in blocked.terms:  # every kept term is orthogonal to blocks
        col = np.prod(blocked.coded[:, list(t)], axis=1)
        assert all(np.sum(col[labels == b]) == 0 for b in range(1, 17))
