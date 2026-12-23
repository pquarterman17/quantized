"""With none of the new features in a request, the answer is the one origin/main gave.

48 requests (``_refl_identity_requests``: plain, polarised, tilted and spin-flip, mixtures,
several samples, graded layers, repeat blocks, second domains) were evaluated and fitted on
origin/main before the several-data-set work and their curves, objectives, profiles and fitted
values frozen in ``golden/refl_identity_origin_main.json``. Everything that does not use the spin
matrix engine (plain, collinear polarised, mixtures of those, samples, graded, repeats) gives
every number bit for bit on the machine that froze them (checked 2026-12-22); the matrix
engine was rewritten element by element on 2026-12-22 and equals the old one to 1e-12
(tests/test_refl_spinflip_fast.py), so the test allows 1e-11 for curves. A fit is held to its
objective (1e-7), not to its values: these fits stop after 25 evaluations, and along a direction
the data barely constrain they stop where rounding lets them. The same code with OpenBLAS' Haswell
kernels instead of SkylakeX moves 13 fits' values (up to half of a badly determined roughness)
and no objective by more than 3e-9, so frozen values passed or failed by the CPU of the runner.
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
    # The frozen profiles run from the ambient (origin/main's depth); the app's depth is now the
    # distance from the substrate surface (calc.sld_substrate): the same curve read the other way
    # round, so what was first is last. A one-stack profile's grid is the exact mirror, so its
    # middle point is the old one's; the stacks of a mixture share a wider axis (its ends are
    # further into the plateaus, an interface's tail 1e-16 smaller), so only the ends are compared.
    for p, want in zip(ev["sld_profiles"], ref["profiles"], strict=True):
        n = len(p["sld"])
        tail = 1e-18 if "stack" not in p else 1e-12
        assert p["sld"][-1] == pytest.approx(want[0], rel=1e-11, abs=tail)
        assert p["sld"][0] == pytest.approx(want[2], rel=1e-11, abs=tail)
        if "stack" not in p:
            assert p["sld"][n - 1 - n // 2] == pytest.approx(want[1], rel=1e-11, abs=1e-18)
    assert [s["set"] for s in ev["sets"]] == sorted({c["set"] for c in ev["curves"]})


@pytest.mark.parametrize("name", sorted(DOC))
def test_fit_is_what_origin_main_gave(name: str) -> None:
    _, ps, chs, w, g, rp = REQ[name]
    # The frozen fits are finite-difference fits that stop after 25 evaluations; an exact
    # Jacobian takes a different path and stops elsewhere (2026-12-22). What this test holds is
    # that the engines and the model are unchanged, so it asks for the old solver.
    ft = fit_reflectivity(ps, chs, weighting=w, graded=g, repeats=rp, max_nfev=25,
                          gradient=False)
    ref = DOC[name]
    obj = ft["chi2"] if ft["chi2"] is not None else ft["sum_sq_log"]
    if name.startswith("domain"):
        # 25 evaluations of a poorly conditioned model do not converge, and where they stop
        # moves by 0.3 % with a 1e-16 change of the arithmetic: the objective is what holds.
        assert obj == pytest.approx(ref["fit_objective"], rel=1e-3)
        return
    assert len(ft["parameters"]) == len(ref["fit_values"])
    assert obj == pytest.approx(ref["fit_objective"], rel=1e-7)
