"""calc.refl_fit_verdict: does the model describe the data? (not: did it stop)

The limit comes from the chi-squared distribution, so the tests pin the
statistics (boundary, false-alarm rate, dependence on degrees of freedom) and
the no-uncertainty case, plus that fit_reflectivity carries the verdict and a
wrong minimum is no longer silent.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_fit_verdict import ADVISE_P, POOR_P, chi2_limit, chi2_sf, fit_verdict
from quantized.calc.reflectivity import parratt_refl


def test_limit_is_the_chi2_tail_and_moves_with_dof() -> None:
    for dof in (5, 40, 248, 5000):
        assert abs(chi2_sf(chi2_limit(dof) * dof, dof) - POOR_P) < 1e-9
    # more data -> a tighter limit; a short curve tolerates more scatter
    assert chi2_limit(40) > chi2_limit(248) > chi2_limit(5000) > 1.0
    assert 1.15 < chi2_limit(248) < 1.30  # ~1 + 2.33*sqrt(2/248)


def test_status_flips_exactly_at_the_limit() -> None:
    n, k = 250, 2
    dof = n - k
    lim = chi2_limit(dof) * dof
    below = fit_verdict(chi2=lim * (1 - 1e-6), n_points=n, n_free=k)
    above = fit_verdict(chi2=lim * (1 + 1e-6), n_points=n, n_free=k)
    assert below["status"] == "good" and above["status"] == "poor"
    assert "does not describe the data" in above["message"]
    assert above["advise_multistart"] and above["advice"]


def test_a_correct_fit_is_flagged_about_once_in_a_hundred() -> None:
    rng = np.random.default_rng(12345)
    dof = 200
    draws = rng.chisquare(dof, 40_000)
    rate = float(np.mean([fit_verdict(chi2=float(c), n_points=dof + 3, n_free=3)["status"] == "poor"
                          for c in draws[:4000]]))
    assert abs(rate - POOR_P) < 0.006
    assert abs(float(np.mean(draws > chi2_limit(dof) * dof)) - POOR_P) < 0.002


def test_no_real_uncertainties_means_unchecked_not_good() -> None:
    v = fit_verdict(chi2=None, n_points=250, n_free=2)
    assert v["status"] == "unchecked" and v["p_value"] is None and v["reduced_chi2"] is None
    assert "not judged" in v["message"]
    assert not v["advise_multistart"]
    assert fit_verdict(chi2=None, n_points=250, n_free=4, thickness_free=2)["advise_multistart"]


def test_advice_levels() -> None:
    dof = 248
    good = fit_verdict(chi2=dof * 1.0, n_points=250, n_free=2, thickness_free=1)
    assert good["status"] == "good" and not good["advise_multistart"] and good["advice"] is None
    # above the ADVISE line but under the POOR line: still good, advised
    red = (chi2_limit(dof, ADVISE_P) + chi2_limit(dof)) / 2
    marginal = fit_verdict(chi2=red * dof, n_points=250, n_free=2, thickness_free=1)
    assert marginal["status"] == "good" and marginal["advise_multistart"]
    # two free thicknesses: advised even for a perfect chi-squared
    perfect = fit_verdict(chi2=float(dof), n_points=250, n_free=2, thickness_free=2)
    assert perfect["advise_multistart"]


def test_degrees_of_freedom_never_below_one() -> None:
    v = fit_verdict(chi2=3.0, n_points=3, n_free=3)
    assert v["dof"] == 1


def _film(start: tuple[float, float]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    q = np.linspace(0.01, 0.25, 250)
    layers = [[0.0, 0.0, 0.0, 0.0], [300.0, 3e-6, 0.0, 5.0], [0.0, 2.07e-6, 0.0, 3.0]]
    r = parratt_refl(q, layers)
    rng = np.random.default_rng(7)
    obs = r * (1 + 0.05 * rng.standard_normal(q.size))
    params = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": start[0], "vary": True, "min": 20.0, "max": 1000.0},
        {"name": "L1.sld", "value": start[1], "vary": True, "min": 0.0, "max": 8e-6},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L2.sld", "value": 2.07e-6},
        {"name": "L2.roughness", "value": 3.0},
    ]
    return params, [{"q": q.tolist(), "r": obs.tolist(), "dr": (0.05 * r).tolist()}]


def test_fit_carries_a_verdict_and_a_wrong_minimum_is_not_green() -> None:
    params, chans = _film((450.0, 1.5e-6))  # the reported case: ends far from 300 A
    bad = fit_reflectivity(params, chans)
    assert bad["success"]  # the optimiser did stop normally ...
    assert bad["verdict"]["status"] == "poor"  # ... and that is no longer the whole story
    assert bad["verdict"]["reduced_chi2"] == bad["reduced_chi2"] > 5
    good = fit_reflectivity(*_film((310.0, 2.9e-6)))
    assert good["verdict"]["status"] == "good" and 0.7 < good["reduced_chi2"] < 1.3
    # log weighting has no chi-square: unchecked
    p, c = _film((310.0, 2.9e-6))
    c[0].pop("dr")
    assert fit_reflectivity(p, c, weighting="log")["verdict"]["status"] == "unchecked"


def test_texts_have_no_doubled_spaces() -> None:
    for chi2, free in ((float(248), 2), (248 * 1.12, 1), (248 * 5.0, 2)):
        v = fit_verdict(chi2=chi2, n_points=250, n_free=2, thickness_free=free)
        for text in (v["message"], v["advice"] or ""):
            assert "  " not in text
