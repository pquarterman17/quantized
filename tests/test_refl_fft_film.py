"""The strongest reflectivity-FFT peak is a film thickness only when one film explains it.

Each peak is a distance between two interfaces, so in a layered film the strongest
one can be a single layer or a partial sum (the nickelate trilayer, 15.8 nm, reads
12.3 nm with "the modes agree"). The rule (``refl_fft_film``): one film, steady
under a cut of the Q range, modes agreeing. Simulated stacks come from the app's
Parratt (the layer thicknesses are the truth); the corpus case reads real data.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.calc.reductions_fft import reflectivity_fft
from quantized.calc.refl_fft_film import film_claim
from quantized.calc.reflectivity import parratt_refl

Q = np.arange(0.008, 0.25, 0.0004)
CORPUS = Path("C:/Users/patri/git/test-data/ncnr/reflectometry")


def _stack(layers: list[tuple[float, float]]) -> np.ndarray:
    """(thickness nm, SLD in 1e-6/A^2) from the top, on a silicon substrate."""
    rows = [[0.0, 0.0, 0.0, 0.0]] + [[t * 10.0, s * 1e-6, 0.0, 3.0] for t, s in layers]
    return np.array(rows + [[0.0, 2.07e-6, 0.0, 3.0]])


def _run(layers: list[tuple[float, float]]) -> dict:
    r = parratt_refl(Q, _stack(layers))
    out = reflectivity_fft(Q, r, is_neutron=True, max_thickness_nm=300)
    assert isinstance(out["film_thickness"], dict)
    return out


@pytest.mark.parametrize("t_nm", [15.0, 30.0, 60.0, 100.0])
def test_a_single_film_keeps_its_thickness_and_gets_no_warning(t_nm: float) -> None:
    out = _run([(t_nm, 9.4)])
    f = out["film_thickness"]
    assert f["claim"] == "one_film" and f["message"] is None
    assert f["film_thickness_nm"] == pytest.approx(t_nm, rel=0.02)
    assert f["spread_fraction"] < 0.02 and f["cut_fractions"] == [1.0, 0.85, 0.7]


@pytest.mark.parametrize(
    "layers",
    [
        [(10.0, -1.95), (10.0, 9.4), (10.0, 8.0)],  # three layers: the peak is 20 nm of 30
        [(15.0, 9.4), (3.0, 5.0)],  # a thin oxide on a film: the thickness is 18, the peak 14.6
    ],
)
def test_a_stack_whose_strongest_peak_is_not_the_whole_film_does_not_claim_it(layers) -> None:  # type: ignore[no-untyped-def]
    out = _run(layers)
    f = out["film_thickness"]
    total = sum(t for t, _ in layers)
    assert abs(f["strongest_peak_nm"] - total) / total > 0.05  # the peak is not the film
    assert f["claim"] == "interface_distance" and f["film_thickness_nm"] is None
    assert "distance between two interfaces" in f["message"] and "may be only part" in f["message"]
    assert "Reflectivity > Fit" in f["message"]
    assert "does not make it the film thickness" in out["modes"]["note"]


def test_a_peak_that_moves_with_the_q_cut_is_not_claimed_even_if_it_looks_like_one_film() -> None:
    f = film_claim(12.3, [12.3, 13.5, 15.9], "single_film", True, 2)
    assert f["claim"] == "interface_distance"
    assert f["spread_fraction"] == pytest.approx(0.26, abs=0.01)
    assert "moves when the top of the Q range is cut" in f["reasons"][0]
    assert "12.3, 13.5, 15.9" in f["message"]
    steady = film_claim(15.0, [15.0, 15.1, 15.1], "single_film", True, 2)
    assert steady["claim"] == "one_film" and steady["film_thickness_nm"] == 15.0


def test_disagreeing_modes_and_an_unclear_verdict_each_refuse_the_claim() -> None:
    flat = [15.0, 15.0, 15.0]
    assert film_claim(15.0, flat, "single_film", False, 2)["claim"] == "interface_distance"
    assert film_claim(15.0, flat, "undetermined", True, 2)["claim"] == "interface_distance"
    assert film_claim(None, [None] * 3, "single_film", True, 0)["claim"] == "interface_distance"


def test_nickelate_trilayer_is_not_reported_as_the_film() -> None:
    path = CORPUS / "NR_Nickelate/raw_data/nickelate_dfs01_v2.refl"
    if not path.exists():
        pytest.skip("test-data corpus not checked out")
    from quantized.io import import_auto

    ds = import_auto(str(path))
    q, r = np.asarray(ds.time, dtype=float), np.asarray(ds.values, dtype=float)[:, 0]
    out = reflectivity_fft(q, r, is_neutron=True)
    f = out["film_thickness"]
    assert out["thicknesses_nm"][0] == pytest.approx(12.3, abs=0.2)  # the stack is 15.78 nm
    assert f["claim"] == "interface_distance" and f["spread_fraction"] > 0.2
    assert f["cut_tops_nm"][2] == pytest.approx(15.9, abs=0.3)
