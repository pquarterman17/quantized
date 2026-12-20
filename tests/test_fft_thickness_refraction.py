"""XRD film thickness at low Q: refraction, and the Max thickness limit in a refusal.

Truths are the thicknesses put into a Parratt simulation (tests simulate with
``quantized.calc.reflectivity``) and the slab files refl1d wrote for the real scans
(Nb 2012.96 A film in ``Nb XRR/XRR-slabs.dat``; Nb/Al bilayer 28.1 nm in ``NbAl_XRR-slabs.dat``).
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.reductions import fft_thickness
from quantized.calc.reflectivity import parratt_refl

SI_X = 19.9e-6  # silicon, X-ray


def _film(d_nm: float, sf: float, ss: float, qmax: float = 0.4) -> tuple[np.ndarray, np.ndarray]:
    q = np.linspace(0.004, qmax, 1200)
    return q, parratt_refl(q, [[0, 0, 0, 0], [d_nm * 10, sf, 0, 3.0], [0, ss, 0, 3.0]])


def _fft(q: np.ndarray, r: np.ndarray, **kw: float) -> dict:
    return fft_thickness(q, r, None, x_axis="q_inv_angstrom", **{"max_thickness_nm": 400.0, **kw})


# (thickness nm, film SLD, substrate SLD). The last three have a critical Q (4 sqrt(pi rho):
# 0.014, 0.017) that is small against the fringe range of 0.4 1/A.
EDGE_FILMS = [
    (35.0, 40e-6, SI_X),
    (90.0, 45e-6, SI_X),
    (40.0, 4e-6, 2.07e-6),
    (80.0, 6e-6, 2.07e-6),
]


@pytest.mark.parametrize(("d", "sf", "ss"), EDGE_FILMS)
def test_simulated_film_is_corrected_and_both_numbers_reported(
    d: float, sf: float, ss: float
) -> None:
    q, r = _film(d, sf, ss)
    out = _fft(q, r)
    ref = out["refraction"]
    assert ref["applied"] and ref["low_q"]
    assert ref["critical_q"] == pytest.approx(4 * math.sqrt(math.pi * sf), rel=0.06)
    assert out["thickness_nm"] == pytest.approx(d, rel=0.015)
    assert ref["corrected_nm"] == out["thickness_nm"]
    assert ref["uncorrected_nm"] > out["thickness_nm"]  # refraction reads high
    assert "Without the correction" in ref["note"] and " %)" in ref["note"]


def test_a_film_with_a_big_edge_reads_high_without_the_correction() -> None:
    """The uncorrected number is off for a film whose fringes start at the edge."""
    q, r = _film(35.0, 40e-6, SI_X)
    ref = _fft(q, r)["refraction"]
    assert ref["uncorrected_nm"] > 35.0 * 1.01


def test_low_q_without_an_edge_says_uncorrected_and_names_reflectivity_fft() -> None:
    q, r = _film(60.0, 63e-6, SI_X)
    keep = q > 0.09  # the plateau and the edge are not in the scan
    out = _fft(q[keep], r[keep])
    ref = out["refraction"]
    assert ref["low_q"] and not ref["applied"] and ref["critical_q"] is None
    assert "NOT corrected" in ref["note"] and "Reflectivity FFT" in ref["note"]
    assert ref["uncorrected_nm"] == out["thickness_nm"]


def test_around_a_bragg_peak_nothing_changes() -> None:
    """Fringes at Q ~ 3 1/A (2-theta 46 deg): no correction, no remark, same number as before."""
    from fft_thickness_models import LAM, scan

    tt, y, true = scan(90.0, 3.87, 3.905, 44.0, 49.0, s=60.0, peak=2e5, step=0.01)
    out = fft_thickness(tt, y, LAM, max_thickness_nm=400.0)
    assert out["thickness_nm"] == pytest.approx(true, rel=0.03)
    assert out["refraction"] == {
        "low_q": False, "applied": False, "critical_q": None,
        "uncorrected_nm": None, "corrected_nm": None, "note": "",
    }


# --- the real scans -----------------------------------------------------------------------------


def _real(corpus_dir: Path, folder: str, name: str) -> tuple[np.ndarray, np.ndarray]:
    path = corpus_dir / "refl1d" / "xrr" / folder / name
    if not path.exists():
        pytest.skip(f"{name} not in the corpus")
    d = np.loadtxt(path, comments="#")
    return d[:, 0], d[:, 2]


@pytest.mark.realdata
def test_nb_film_reads_201_nm_not_219(corpus_dir: Path) -> None:
    q, r = _real(corpus_dir, "Nb XRR", "XRR-refl.dat")
    folder = corpus_dir / "refl1d" / "xrr" / "Nb XRR"
    slabs = np.loadtxt(folder / "XRR-slabs.dat", comments="#")
    truth_nm = float(slabs[2, 0]) / 10.0  # the 2012.96 A Nb slab
    out = _fft(q, r)
    ref = out["refraction"]
    assert ref["applied"]
    assert out["thickness_nm"] == pytest.approx(truth_nm, rel=0.01)
    assert ref["uncorrected_nm"] == pytest.approx(219.2, abs=0.5)  # 8 % high
    assert abs(out["thickness_nm"] - truth_nm) < 2.0 * out["uncertainty_nm"]


@pytest.mark.realdata
def test_nbal_bilayer_is_within_its_error_of_28_1_nm(corpus_dir: Path) -> None:
    q, r = _real(corpus_dir, "NbAl_XRR", "NbAl_XRR-refl.dat")
    folder = corpus_dir / "refl1d" / "xrr" / "NbAl_XRR"
    slabs = np.loadtxt(folder / "NbAl_XRR-slabs.dat", comments="#")
    t = slabs[:, 0]
    bilayer_nm = float(np.mean(t[2:15:2] + t[3:16:2])) / 10.0  # (Nb + Al) of the repeats
    assert bilayer_nm == pytest.approx(28.1, abs=0.2)
    out = _fft(q, r)
    assert out["refraction"]["applied"]
    assert abs(out["thickness_nm"] - bilayer_nm) < out["uncertainty_nm"] + 0.5
    assert out["refraction"]["uncorrected_nm"] == pytest.approx(30.16, abs=0.1)  # 7 % high


# --- the Max thickness limit -------------------------------------------------------------------


def test_refusal_names_max_thickness_when_a_higher_limit_gives_a_clear_answer() -> None:
    q, r = _film(260.0, 63e-6, SI_X)
    with pytest.raises(ValueError) as e:
        _fft(q, r, max_thickness_nm=200.0)
    msg = str(e.value)
    assert "Max thickness (200 nm) may be the reason" in msg
    assert "Raise Max thickness" in msg
    # The number it names is what the same fit reports once the limit is raised.
    again = _fft(q, r, max_thickness_nm=400.0)["thickness_nm"]
    assert f"{again:.3g} nm" in msg and again == pytest.approx(260.0, rel=0.03)


def test_refusal_does_not_blame_the_limit_when_nothing_better_exists() -> None:
    rng = np.random.default_rng(3)
    q = np.linspace(0.02, 0.4, 600)
    y = 1.0 + 0.05 * rng.standard_normal(q.size)
    with pytest.raises(ValueError) as e:
        _fft(q, y, max_thickness_nm=200.0)
    assert "Max thickness" not in str(e.value)


@pytest.mark.parametrize("d", [55.0, 100.0])
def test_under_a_lighter_film_the_truth_lies_between_the_two_numbers(d: float) -> None:
    # The edge is the denser substrate's, so the correction overshoots; the note says so.
    q, r = _film(d, 12e-6, 40e-6)
    out = _fft(q, r)
    ref = out["refraction"]
    assert ref["applied"]
    assert out["thickness_nm"] < d < ref["uncorrected_nm"]
    assert out["thickness_nm"] == pytest.approx(d, rel=0.03)
    assert "lies between the two" in ref["note"]
