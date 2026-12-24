"""The model picker's formula strings agree with the models they describe."""

from __future__ import annotations

import re

import numpy as np
import pytest

from quantized.calc.fit_model_formulas import DESCRIPTIVE, FORMULAS, formula_for
from quantized.calc.fit_models import FIT_MODELS, evaluate

_NS = {
    "exp": np.exp, "ln": np.log, "sqrt": np.sqrt, "sin": np.sin, "cos": np.cos,
    "tanh": np.tanh, "atan": np.arctan, "abs": np.abs, "pi": np.pi,
    "coth": lambda v: 1 / np.tanh(v),
}
# x > 0 and away from the poles the parameter sets below can create.
_X = np.linspace(1.3, 3.7, 13)
# Models whose domain misses the default range: their own x, or scaled parameters
# (Einstein clamps theta to >= 1; VFT overflows unless the activation energy is tiny).
_OWN_X = {"Bradley": np.linspace(0.2, 0.9, 13)}
_SCALE = {"Einstein": 10.0, "VFT": 1e-3}


def _eval(name: str, x: np.ndarray, params: list[float]) -> np.ndarray:
    # "expr,  u = def": substitute the definition.
    text, _, u_def = FORMULAS[name].partition(",  u = ")
    if u_def:
        text = re.sub(r"(?<![\w])u(?![\w])", f"({u_def})", text)
    text = text.replace("^", "**")
    names = FIT_MODELS[name]["paramNames"]
    for i in sorted(range(len(names)), key=lambda k: -len(names[k])):
        text = re.sub(rf"(?<![\w]){re.escape(names[i])}(?![\w])", f"p{i}_", text)
    scope = dict(_NS, x=x, **{f"p{i}_": np.float64(v) for i, v in enumerate(params)})
    with np.errstate(all="ignore"):
        return np.broadcast_to(eval(text, {"__builtins__": {}}, scope), x.shape)  # noqa: S307


def test_every_model_has_a_formula_and_no_formula_is_orphaned() -> None:
    assert set(FORMULAS) == set(FIT_MODELS)
    assert set(FORMULAS) >= DESCRIPTIVE


def test_unknown_model_has_no_formula() -> None:
    assert formula_for("some plugin model") == ""


@pytest.mark.parametrize("name", sorted(set(FORMULAS) - DESCRIPTIVE))
def test_formula_matches_model(name: str) -> None:
    n = FIT_MODELS[name]["nParams"]
    rng = np.random.default_rng(7)
    x = _OWN_X.get(name, _X)
    compared = 0
    for _ in range(12):
        params = [float(v) * _SCALE.get(name, 1.0) for v in rng.uniform(0.15, 0.85, n)]
        with np.errstate(all="ignore"):
            want = evaluate(name, x, params)
        got = _eval(name, x, params)
        ok = np.isfinite(want) & np.isfinite(got)
        compared += int(ok.sum())
        np.testing.assert_allclose(got[ok], want[ok], rtol=1e-6, atol=1e-9, err_msg=name)
    assert compared > 0, f"{name}: no finite point compared"


def test_formulas_call_the_x_column_x() -> None:
    """Debye wrote "T" for x, which reads as a parameter (Brillouin has one named T)."""
    for name, text in FORMULAS.items():
        if "T" not in FIT_MODELS[name]["paramNames"] and name != "SawtoothWave":
            assert not re.search(r"(?<![\w])T(?![\w])", text), name
