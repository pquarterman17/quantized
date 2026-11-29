"""The 23 built-in functions an Origin ``nlbegin`` fit cannot start, compared by VALUE.

``nlbegin`` returns False for these (no "Parameters Initialization" section), so no fit of
them can be frozen. Instead ``tests/fixtures/origin_oracle/fit_fdf_values.json`` holds OriginPro
2026b's own expression evaluator run on the shipped FDF formula text at the planted parameters
(oracle case ``fit_fdf_values``, no fit). The registry model must equal it. Caveat, recorded in
the fixture: this is the formula TEXT; the NLFit engine can read a text differently
(``SchulzFlory``), which only a fit could show."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.fit_models import FIT_MODELS

FIXTURE = Path(__file__).parent / "fixtures" / "origin_oracle" / "fit_fdf_values.json"
DOC: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))
FUNCS: dict[str, dict[str, Any]] = DOC["functions"]

UNFITTABLE = (
    "AsymmetricGaussian Asymptotic2 Asymptotic3 Asymptotic4 Asymptotic5 Asymptotic6 Asymptotic7 "
    "BentHyperblSmp Composite ExpGrow ExpGrowth Freundlich Freundlich3P Freundlich3PMod "
    "FreundlichMod1 Lanczos3 MWChang PolyCtr5 Pulse1 Reich Richards SLogistic4 TimePow"
).split()


def test_fixture_covers_exactly_the_23_unfittable_functions() -> None:
    assert sorted(FUNCS) == sorted(UNFITTABLE)
    assert len(UNFITTABLE) == 23
    assert DOC["origin_version"]
    assert set(DOC["notes"]) <= set(FUNCS)


@pytest.mark.parametrize("name", UNFITTABLE)
def test_model_equals_origins_evaluation_of_the_shipped_formula(name: str) -> None:
    f = FUNCS[name]
    x = np.asarray(f["x"], dtype=float)
    p = np.asarray(f["params"], dtype=float)
    origin = np.array([np.nan if v is None else v for v in f["origin"]], dtype=float)
    assert p.size == len(FIT_MODELS[name]["paramNames"])
    with np.errstate(all="ignore"):
        got = np.asarray(FIT_MODELS[name]["fcn"](x, p), dtype=float)
    defined = np.isfinite(origin)
    assert defined.sum() >= 30  # a real comparison, not a vacuous one
    np.testing.assert_allclose(got[defined], origin[defined], rtol=1e-12, atol=1e-12)
    if not defined.all():
        # Pulse1 only: the formula is 0 below x0 (an if/else, evaluated here as a 0/1 mask
        # times a power of a negative number, which is NaN). The model returns that 0.
        assert name == "Pulse1"
        np.testing.assert_array_equal(got[~defined], 0.0)
        assert np.all(x[~defined] < p[0])


def test_pulse1_text_names_the_wrong_variables() -> None:
    """The shipped Pulse1 text writes ``xc`` and ``p`` where the parameters are ``x0`` and ``P``:
    Origin's own formula cannot run as written, so the fixture reads xc as x0 and p as P (the
    only reading with the same parameters). Pinned so the reading is not forgotten."""
    note = DOC["notes"]["Pulse1"]
    assert "xc" in note and "x0" in note
    assert FIT_MODELS["Pulse1"]["paramNames"] == ["x0", "A", "t1", "t2", "P"]
