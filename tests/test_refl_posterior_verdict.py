"""The three states of a sampled posterior (calc.refl_posterior_verdict)."""

from __future__ import annotations

import numpy as np

from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.refl_posterior_verdict import end_errors, untrusted_warning, verdict

NAMES = ["a", "b"]


def _iid(draws: int, seed: int = 1) -> np.ndarray:
    return np.random.default_rng(seed).standard_normal((4, draws, 2))


def test_the_error_of_an_end_is_that_of_a_quantile() -> None:
    # 4000 independent normal draws: se of the 2.5 % point = sqrt(p(1-p)/n)/density = 0.0423,
    # over a width of 3.92: 1.08 %
    errs = [end_errors(_iid(1000, s)) for s in range(20)]
    assert 0.008 < float(np.mean(errs)) < 0.016


def test_good_says_nothing() -> None:
    got = verdict(_iid(1000), NAMES)
    assert got.state == "good" and got.sentence is None and got.fields["rough"] == []
    assert got.fields["advice"] is None and got.fields["unreliable"] == []
    assert set(got.per_value[0]) == {"rhat_split", "ess_bulk", "ess_tail", "end_error95"}


def test_few_effective_samples_are_rough_with_one_sentence() -> None:
    got = verdict(_iid(40), NAMES, method="dream")  # 160 draws: under 400
    assert got.state == "rough" and got.fields["rough"] == NAMES
    assert got.sentence is not None and "% of the interval's width" in got.sentence
    assert "gradient sampler" in got.sentence
    assert got.fields["end_error95_max"] > 0.02
    nuts = verdict(_iid(40), NAMES, method="nuts")
    assert nuts.sentence is not None and "gradient sampler" not in nuts.sentence


def test_chains_apart_are_unreliable_and_named() -> None:
    x = _iid(500)
    x[:2, :, 1] += 4.0  # two chains in another place
    got = verdict(x, NAMES)
    assert got.state == "unreliable" and got.fields["unreliable"] == ["b"]
    assert got.sentence is None
    assert "not trustworthy" in untrusted_warning(["b"])


def test_the_samplers_own_judgement_and_a_cut_run_are_kept() -> None:
    assert verdict(_iid(1000), NAMES, bad=["a"]).state == "unreliable"
    cut = verdict(_iid(1000), NAMES, cut=True)
    assert cut.state == "rough" and cut.sentence is not None
    assert verdict(_iid(3), NAMES).state == "unreliable"  # too short to measure


def test_a_run_with_nothing_kept_is_unreliable_and_does_not_fail() -> None:
    got = verdict(np.zeros((8, 0, 2)), NAMES, cut=True)
    assert got.state == "unreliable" and got.fields["ess_bulk_min"] is None
    assert got.per_value[1]["end_error95"] is None


def test_dream_reports_the_state_beside_its_own_fields() -> None:
    q = np.linspace(0.01, 0.2, 60)
    params = [{"name": "L0.sld", "value": 0.0},
              {"name": "L1.thickness", "value": 200.0, "vary": True, "min": 150.0, "max": 300.0},
              {"name": "L1.sld", "value": 4e-6, "vary": True, "min": 3e-6, "max": 5e-6},
              {"name": "L2.sld", "value": 2.07e-6}]
    ch = [{"q": q.tolist(), "r": [1.0] * 60, "dr": [1.0] * 60, "resolution": 0.02}]
    r = np.array(evaluate_reflectivity([{**p, "vary": False, "min": None, "max": None}
                                        for p in params], ch)["curves"][0]["model"])
    rng = np.random.default_rng(3)
    ch[0]["dr"] = (0.04 * r + 1e-7).tolist()
    ch[0]["r"] = (r + rng.normal(0, 0.04 * r + 1e-7)).tolist()
    short = sample_reflectivity(params, ch, samples=200, burn=20, pop=4, seed=1)
    c = short["convergence"]
    assert c["state"] in ("rough", "unreliable") and c["ess_bulk_min"] < 400
    assert c["rhat_threshold"] == 1.2 and {"rhat_split", "end_error95"} <= set(
        short["parameters"][0])
    long = sample_reflectivity(params, ch, samples=20_000, burn=200, pop=8, seed=1)
    lc = long["convergence"]
    assert lc["converged"] and lc["state"] != "unreliable"
    assert lc["end_error95_max"] < c["end_error95_max"]


def test_dreams_coupled_chains_have_their_own_limits() -> None:
    x = _iid(90)  # 360 draws: under NUTS's 400, over DREAM's 300
    assert verdict(x, NAMES, method="dream").state == "good"
    assert verdict(x, NAMES, method="nuts").state == "rough"
