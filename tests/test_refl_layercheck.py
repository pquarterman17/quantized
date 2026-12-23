"""The "do I need this?" check on small simulated cases with a known answer."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.refl_layercheck import Refused, check_part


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
