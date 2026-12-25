"""The "do I need this?" check on small simulated cases with a known answer."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from quantized.calc.refl_layercheck import Refused, _finish, _values, check_part


def _p(name: str, v: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": v, **kw}


def _model(oxide: float) -> list[dict[str, Any]]:
    """Ni film on Si with an oxide layer between them (neutrons); ``oxide`` Angstrom of it."""
    return [_p("L0.sld", 0.0),
            _p("L1.thickness", 300.0, vary=True, min=250.0, max=350.0),
            _p("L1.sld", 9.4e-6, vary=True, min=8e-6, max=10.5e-6),
            _p("L1.roughness", 6.0, vary=True, min=1.0, max=12.0),
            _p("L2.thickness", oxide, vary=True, min=0.0, max=50.0),
            _p("L2.sld", 3.47e-6, vary=True, min=2.5e-6, max=4.5e-6),
            _p("L2.roughness", 3.0, vary=True, min=0.0, max=8.0),
            _p("L3.sld", 2.07e-6), _p("L3.roughness", 2.0, vary=True, min=0.0, max=8.0)]


def _data(truth: list[dict[str, Any]], seed: int, rel: float = 0.03
          ) -> list[dict[str, Any]]:
    q = np.linspace(0.01, 0.22, 90)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02}]
    m = np.array(evaluate_reflectivity([{**p, "vary": False} for p in truth], ch)
                 ["curves"][0]["model"])
    rng = np.random.default_rng(seed)
    dr = rel * m + 1e-7
    ch[0]["r"] = (m + rng.normal(0, dr)).tolist()
    ch[0]["dr"] = dr.tolist()
    return ch


def test_a_thick_oxide_is_supported_and_the_check_is_complete() -> None:
    truth = _model(25.0)
    out = check_part(truth, _data(truth, 1), {"kind": "layer", "layer": 2})
    v = out["verdict"]
    assert v["state"] == "supported" and v["kind"] == "quick"
    assert out["with"]["n_free"] - out["without"]["n_free"] == 3
    labels = [r["label"] for r in out["table"]]
    assert labels[:4] == ["chi-squared", "points", "free values", "reduced chi-squared"]
    assert {"AICc", "BIC"} <= set(labels)
    assert out["refit"]["converged"] and out["refit"]["fits"] >= 3
    assert out["changed"] and out["changed"][0]["units"] is not None
    assert "no layer" not in v["message"].lower()


def _off(params: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{**p, "value": min(p["value"] * 1.1, p["max"])} if p.get("vary") else p
            for p in params]


def test_a_fit_that_ran_out_of_evaluations_is_carried_on_to_its_end() -> None:
    """Python 3.11 (scipy 1.17) crept along a limit until the evaluations were used up, and the
    answer was "can't tell" with overwhelming evidence; carried on, the fit ended in a few."""
    start, data = _off(_model(30.0)), _data(_model(30.0), 1)
    kw: dict[str, Any] = {"weighting": "dr", "graded": None, "repeats": None, "max_nfev": 8}
    short = fit_reflectivity(start, data, **kw)
    assert not short["success"]
    done = _finish({**short, "multistart": "kept"}, start, data, kw, None)
    assert done["success"] and done["chi2"] < short["chi2"] and done["multistart"] == "kept"


def test_both_fits_of_a_check_are_carried_on() -> None:
    """With 6 evaluations neither fit ends by itself, and the answer was "can't tell"."""
    out = check_part(_off(_model(30.0)), _data(_model(30.0), 1), {"kind": "layer", "layer": 2},
                     max_nfev=6, starts=1)
    assert out["fits"]["with"]["success"] and out["refit"]["ok"]
    assert out["verdict"]["state"] == "supported"


def test_a_fit_that_still_does_not_end_keeps_the_verdict_back() -> None:
    out = check_part(_off(_model(30.0)), _data(_model(30.0), 1), {"kind": "layer", "layer": 2},
                     max_nfev=1)
    assert not out["refit"]["ok"] and out["verdict"]["state"] == "cannot_tell"
    assert any("without converging" in w for w in out["warnings"])


def test_a_fitted_value_one_digit_outside_its_limit_can_start_a_fit() -> None:
    p = _p("L1.thickness", 300.0, vary=True, min=250.0, max=350.0)
    fit = {"parameters": [{"name": "L1.thickness", "value": float(np.nextafter(350.0, 400.0))}]}
    assert _values(fit, [p])[0]["value"] == 350.0


def test_without_the_oxide_the_data_are_better_without_it() -> None:
    truth = _model(0.0)
    base = [{**p, "value": 12.0} if p["name"] == "L2.thickness" else p for p in truth]
    hits = [check_part(base, _data(truth, s), {"kind": "layer", "layer": 2})["verdict"]["state"]
            for s in range(4)]
    assert "supported" not in hits and "better_without" in hits


def test_a_wrong_scale_of_errors_is_noticed_and_a_hopeless_one_is_not_judged() -> None:
    truth = _model(25.0)
    data = _data(truth, 2)
    data[0]["dr"] = (np.array(data[0]["dr"]) * 0.8).tolist()  # errors 20 % too small
    off = check_part(truth, data, {"kind": "layer", "layer": 2})
    assert off["error_scale"]["form"] == "marginal" and "error scale" in " ".join(off["warnings"])
    data[0]["dr"] = (np.array(data[0]["dr"]) * 0.1).tolist()  # errors 10 times too small
    bad = check_part(truth, data, {"kind": "layer", "layer": 2})
    assert bad["verdict"]["state"] == "cannot_tell" and not bad["error_scale"]["judge"]


def test_log_weighting_has_no_chi_squared_and_says_so() -> None:
    truth = _model(25.0)
    data = _data(truth, 3)
    out = check_part(truth, data, {"kind": "layer", "layer": 2}, weighting="log")
    assert out["table"][0]["label"] == "sum of squared log residuals"
    assert out["error_scale"]["form"] == "marginal" and "equal" in out["error_scale"]["note"]


def test_a_part_that_cannot_be_asked_is_refused_in_a_sentence() -> None:
    truth = _model(25.0)
    with pytest.raises(Refused, match="not a film layer"):
        check_part(truth, _data(truth, 1), {"kind": "layer", "layer": 3})
    with pytest.raises(Refused, match="of kind"):
        check_part(truth, _data(truth, 1), {"kind": "ghost"})


def test_the_thorough_check_gives_the_evidence_with_an_error_bar_and_the_limits_question() -> None:
    truth = _model(25.0)
    out = check_part(truth, _data(truth, 1), {"kind": "layer", "layer": 2}, thorough=True,
                     evidence="importance")
    ev = out["evidence"]
    assert out["verdict"]["kind"] == "thorough" and out["verdict"]["state"] == "supported"
    assert ev["log_bayes_factor_err"] > 0 and ev["with"]["method"].startswith("importance")
    d = ev["limits_doubled"]
    assert d["values"] == 3 and d["shift"] == pytest.approx(-3 * np.log(2))
    assert any(r["label"] == "ln evidence" for r in out["table"])


def test_doubling_the_limits_of_the_part_moves_the_evidence_by_ln_two_per_value() -> None:
    """The reported shift (``-n ln 2``) is what an actual evidence with the limits doubled gives
    when the posterior is well inside them (a 25 Angstrom oxide, well measured)."""
    from quantized.calc.refl_evidence import build, importance
    from quantized.calc.refl_fit import fit_reflectivity

    truth = _model(25.0)
    data = _data(truth, 1)
    fit = fit_reflectivity(truth, data)
    got = {p["name"]: p["value"] for p in fit["parameters"]}
    at = [{**p, "value": got[p["name"]]} for p in truth]

    def widen(p: dict[str, Any]) -> dict[str, Any]:
        if not p["name"].startswith("L2.") or not p.get("vary"):
            return p
        lo, hi = float(p["min"]), float(p["max"])
        lo2 = max(lo - (hi - lo) / 2, 0.0) if p["name"] != "L2.sld" else lo - (hi - lo) / 2
        return {**p, "min": lo2, "max": lo2 + 2 * (hi - lo)}

    zs = []
    for params in (at, [widen(p) for p in at]):
        m = build(params, data, weighting="dr", graded=None, repeats=None, form="given")
        zs.append(importance(m, m.x0, n=4000, seed=2))
    assert zs[1].log_z - zs[0].log_z == pytest.approx(-3 * np.log(2), abs=0.5)


_Dicts = list[dict[str, Any]]


def _superlattice(interlayer: float) -> tuple[_Dicts, _Dicts, _Dicts]:
    """[Ni 40 / interlayer / Ti 30] x 10 on Si, neutrons: the model (layer 2 is the interlayer),
    noisy data of the TRUTH (interlayer thickness ``interlayer``), and the repeat block."""
    def stack(has: float, free: bool) -> list[dict[str, Any]]:
        v = {"vary": free}
        p = [_p("L0.sld", 0.0),
             _p("L1.thickness", 40.0, min=30.0, max=50.0, **v),
             _p("L1.sld", 9.4e-6, vary=False),
             _p("L1.roughness", 3.0, min=0.0, max=8.0, **v),
             _p("L2.thickness", has, min=0.0, max=20.0, **v),
             _p("L2.sld", 3.0e-6, min=1e-6, max=5e-6, **v),
             _p("L2.roughness", 3.0, min=0.0, max=8.0, **v),
             _p("L3.thickness", 30.0, min=20.0, max=40.0, **v), _p("L3.sld", -1.95e-6, vary=False),
             _p("L3.roughness", 3.0, min=0.0, max=8.0, **v),
             _p("L4.sld", 2.073e-6), _p("L4.roughness", 3.0, vary=False)]
        return p
    truth = stack(interlayer, False)
    block = [{"first": 1, "last": 3, "count": 10}]
    q = np.linspace(0.008, 0.2, 160)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02}]
    m = np.array(evaluate_reflectivity(truth, ch, repeats=block)["curves"][0]["model"])
    rng = np.random.default_rng(3)
    dr = 0.03 * m + 2e-7
    ch[0]["r"] = (m + rng.normal(0, dr)).tolist()
    ch[0]["dr"] = dr.tolist()
    return stack(6.0, True), ch, block


def test_a_layer_inside_a_repeat_block_goes_from_every_period() -> None:
    model, data, block = _superlattice(6.0)
    out = check_part(model, data, {"kind": "layer", "layer": 2}, repeats=block, hints=False)
    # The block shrinks to two layers (the interlayer goes from every one of the ten periods)
    # and its three values go with it.
    assert out["with"]["n_free"] - out["without"]["n_free"] == 3
    assert out["part"]["values_removed"] == 3
    names = {p["name"] for p in out["fits"]["without"]["parameters"]}
    assert {"L2.thickness", "L2.roughness"} <= names  # the Ti layer is L2 now
    assert out["verdict"]["state"] in ("supported", "better_without", "cannot_tell")
    assert "no layer" not in out["verdict"]["message"].lower()


def test_data_without_the_interlayer_do_not_support_it_in_every_period() -> None:
    model, data, block = _superlattice(0.0)
    out = check_part(model, data, {"kind": "layer", "layer": 2}, repeats=block, hints=False)
    assert out["verdict"]["state"] in ("better_without", "cannot_tell")
