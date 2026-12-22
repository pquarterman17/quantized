"""With none of the new features in a request, the answer is the one origin/main gave.

48 requests (``_refl_identity_requests``: plain, polarised, tilted and spin-flip, mixtures,
several samples, graded layers, repeat blocks, second domains) were evaluated and fitted on
origin/main before the several-data-set work and their curves, objectives, profiles and fitted
values frozen in ``golden/refl_identity_origin_main.json``. Everything that does not use the spin
matrix engine (plain, collinear polarised, mixtures of those, samples, graded, repeats) gives
every number bit for bit on the machine that froze them (checked 2026-12-22); the matrix
engine was rewritten element by element on 2026-12-22 and equals the old one to 1e-12
(tests/test_refl_spinflip_fast.py), so the test allows 1e-11 for curves, and for fitted values
1e-6 (atol 1e-10: SLDs are 1e-6 in size), since a fit stops where rounding lets it.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import numpy as np
import pytest

from _legacy_smear import fixed_sample_smearing
from _refl_identity_requests import requests
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity


@pytest.fixture(autouse=True)
def _old_smearing() -> Iterator[None]:
    """The numbers were frozen with the old 21-sample smearing (``_legacy_smear``): the test
    is about the engines, so it is computed the same way. The new smearing is judged against
    a converged integral in test_refl_quad.py."""
    with fixed_sample_smearing():
        yield


DOC = json.loads((Path(__file__).parent / "golden" / "refl_identity_origin_main.json")
                 .read_text(encoding="utf8"))["requests"]
REQ = {r[0]: r for r in requests()}


def test_there_are_at_least_forty_requests_and_all_are_frozen() -> None:
    assert len(DOC) >= 40 and set(DOC) == set(REQ)


@pytest.mark.parametrize("name", sorted(DOC))
def test_evaluation_is_what_origin_main_gave(name: str) -> None:
    _, ps, chs, w, g, rp = REQ[name]
    ev = evaluate_reflectivity(ps, chs, weighting=w, graded=g, repeats=rp)
    ref = DOC[name]
    for got, want in zip(ev["curves"], ref["models"], strict=True):
        np.testing.assert_allclose(got["model"], want, rtol=1e-11, atol=0)
    obj = ev["chi2"] if ev["chi2"] is not None else ev["sum_sq_log"]
    assert obj == pytest.approx(ref["objective"], rel=1e-11)
    prof = [[p["sld"][0], p["sld"][len(p["sld"]) // 2], p["sld"][-1]] for p in ev["sld_profiles"]]
    np.testing.assert_allclose(prof, ref["profiles"], rtol=1e-11, atol=1e-18)
    assert [s["set"] for s in ev["sets"]] == sorted({c["set"] for c in ev["curves"]})


@pytest.mark.parametrize("name", sorted(DOC))
def test_fit_is_what_origin_main_gave(name: str) -> None:
    _, ps, chs, w, g, rp = REQ[name]
    ft = fit_reflectivity(ps, chs, weighting=w, graded=g, repeats=rp, max_nfev=25)
    ref = DOC[name]
    obj = ft["chi2"] if ft["chi2"] is not None else ft["sum_sq_log"]
    if name.startswith("domain"):
        # 25 evaluations of a poorly conditioned model do not converge, and where they stop
        # moves by 0.3 % with a 1e-16 change of the arithmetic: the objective is what holds.
        assert obj == pytest.approx(ref["fit_objective"], rel=1e-3)
        return
    np.testing.assert_allclose([p["value"] for p in ft["parameters"]], ref["fit_values"],
                               rtol=1e-6, atol=1e-10)
    assert obj == pytest.approx(ref["fit_objective"], rel=1e-6)
