"""Reflectivity FFT on real NCNR files (read-only corpus) and on simulated films.

The independent check is a Lomb-Scargle periodogram of the detrended log(R Q^4)
against sqrt(Q^2 - Qc^2) (scipy, not the FFT under test), and the Parratt film
below is built from the layer stack, so neither shares code with the FFT path.
Corpus tests are skipped when ../test-data is not checked out; they read only.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pytest
from scipy.signal import lombscargle

from quantized.calc.reductions_fft import reflectivity_fft
from quantized.calc.reflectivity import parratt_refl

CORPUS = Path("C:/Users/patri/git/test-data/ncnr/reflectometry")


def _first_block(path: Path) -> tuple[np.ndarray, np.ndarray]:
    from quantized.io import import_auto

    ds = import_auto(str(path))
    q, r = np.asarray(ds.time, dtype=float), np.asarray(ds.values, dtype=float)[:, 0]
    bad = np.nonzero(np.diff(q) <= 0)[0]
    n = int(bad[0]) + 1 if bad.size else q.size  # stacked polarization blocks: take the first
    return q[:n], r[:n]


def _periodogram_nm(q: np.ndarray, r: np.ndarray, qc: float) -> float:
    m = (r > 0) & (q > 1.05 * qc)
    x = np.sqrt(q[m] ** 2 - qc**2)
    y = np.log10(r[m] * q[m] ** 4)
    y = y - np.polyval(np.polyfit(x, y, 3), x)
    t = np.linspace(60.0, 800.0, 4000)  # Angstrom
    return float(t[np.argmax(lombscargle(x, y - y.mean(), t, normalize=True))] / 10.0)


def _corpus(name: str) -> tuple[np.ndarray, np.ndarray]:
    path = CORPUS / name
    if not path.exists():
        pytest.skip("test-data corpus not checked out")
    return _first_block(path)


def test_nickelate_dfs03_is_about_16_nm_in_every_normalised_mode() -> None:
    q, r = _corpus("NR_Nickelate/raw_data/nickelate_dfs03.refl")
    assert int((r <= 0).sum()) == 3  # Q = 0.140, 0.158, 0.162: the clamp-before-log spikes
    expected = _periodogram_nm(q, r, 0.0143)
    assert 15.0 < expected < 16.5  # the fringes themselves
    for mode in ("logR", "logRQ4", "RQ4"):
        out = reflectivity_fft(q, r, is_neutron=True, preprocess=mode, max_thickness_nm=200)
        assert out["thicknesses_nm"][0] == pytest.approx(expected, rel=0.06), mode
        assert out["n_nonpositive_dropped"] == (3 if mode.startswith("log") else 0)
    out = reflectivity_fft(q, r, is_neutron=True)
    assert out["n_nonpositive_dropped"] == 3 and "left out" in out["warnings"][0]
    assert out["modes"]["agree"] is True
    assert out["modes"]["agreeing"] == ["logR", "logRQ4", "RQ4"]
    assert "Use one of the fringe modes" not in out["modes"]["note"]
    # plain R is dominated by the low-Q decay: said only when it is the mode in use
    plain = reflectivity_fft(q, r, is_neutron=True, preprocess="R")
    assert "The mode in use, R, puts" in plain["modes"]["note"]
    assert plain["modes"]["consensus_nm"] == pytest.approx(expected, rel=0.06)
    assert out["modes"]["consensus_nm"] == pytest.approx(expected, rel=0.06)


def test_matlab_parity_mode_keeps_the_clamp_and_its_answer() -> None:
    q, r = _corpus("NR_Nickelate/raw_data/nickelate_dfs03.refl")
    old = reflectivity_fft(q, r, is_neutron=True, superlattice_mode="matlab", max_thickness_nm=200)
    assert "n_nonpositive_dropped" not in old  # nothing is left out in parity mode
    assert abs(old["thicknesses_nm"][0] - 15.7) > 3.0  # the spikes still win there, as in MATLAB


@pytest.mark.parametrize(
    ("name", "qc_expected"),
    [
        ("NR_Nickelate/raw_data/nickelate_dfs02_candor.refl", 0.0144),
        ("PNR_NoSpinFlip/S3_650Oe_From700mT.refl", 0.0238),
        ("PNR_SF/S11_40G.refl", 0.0175),
    ],
)
def test_real_files_match_the_independent_fringe_spacing(name: str, qc_expected: float) -> None:
    q, r = _corpus(name)
    out = reflectivity_fft(q, r, is_neutron=True, max_thickness_nm=200)
    ref = out["refraction"]
    assert ref["mode"] == "auto" and ref["critical_q"] == pytest.approx(qc_expected, rel=0.05)
    expected = _periodogram_nm(q, r, ref["critical_q"])
    assert out["thicknesses_nm"][0] == pytest.approx(expected, rel=0.06)
    assert ref["corrected_top_nm"] is not None and ref["uncorrected_top_nm"] is not None


# ── refraction correction on a simulated film ───────────────────────────────────────────────


def _film(d_nm: float, sf: float, ss: float) -> tuple[np.ndarray, np.ndarray, float]:
    q = np.linspace(0.008, 0.25, 900)
    layers = [[0, 0, 0, 0], [d_nm * 10, sf, 0, 3.0], [0, ss, 0, 3.0]]
    return q, parratt_refl(q, layers), math.sqrt(16 * math.pi * sf)


@pytest.mark.parametrize("d_nm", [20.0, 33.0, 55.0, 90.0])
def test_refraction_correction_reads_the_true_thickness(d_nm: float) -> None:
    q, r, qc = _film(d_nm, 8e-6, 2.07e-6)
    on = reflectivity_fft(q, r, is_neutron=True, max_thickness_nm=200)
    off = reflectivity_fft(q, r, is_neutron=True, max_thickness_nm=200, critical_q="off")
    ref = on["refraction"]
    assert ref["applied"] and ref["critical_q"] == pytest.approx(qc, rel=0.12)
    assert on["thicknesses_nm"][0] == pytest.approx(d_nm, rel=0.025)
    assert ref["uncorrected_top_nm"] == pytest.approx(off["thicknesses_nm"][0], rel=0.01)
    assert off["refraction"]["mode"] == "off" and not off["refraction"]["applied"]
    # a wrong Qc by +-10 % moves the answer by far less than the uncorrected bias
    lo, hi = ref["top_nm_at_qc_minus_10pct"], ref["top_nm_at_qc_plus_10pct"]
    assert lo == pytest.approx(d_nm, rel=0.05) and hi == pytest.approx(d_nm, rel=0.05)


def test_a_given_qc_is_used_and_no_edge_means_no_correction() -> None:
    q, r, qc = _film(33.0, 8e-6, 2.07e-6)
    given = reflectivity_fft(q, r, is_neutron=True, max_thickness_nm=200, critical_q=qc)
    assert given["refraction"]["mode"] == "given" and given["refraction"]["critical_q"] == qc
    assert given["thicknesses_nm"][0] == pytest.approx(33.0, rel=0.02)
    # a curve with no plateau (a bare power-law decay with fringes) is not corrected
    qq = np.linspace(0.02, 0.3, 400)
    rr = qq**-4.0 * (1 + 0.3 * np.cos(qq * 300))
    none = reflectivity_fft(qq, rr / rr.max(), is_neutron=True)
    assert none["refraction"]["mode"] == "no_edge" and not none["refraction"]["applied"]
    assert "not corrected" in none["refraction"]["note"]
    with pytest.raises(ValueError, match="critical_q"):
        reflectivity_fft(q, r, is_neutron=True, critical_q=-1.0)


def test_nonpositive_points_are_left_out_not_clamped() -> None:
    q, r, _ = _film(30.0, 8e-6, 2.07e-6)
    clean = reflectivity_fft(q, r, is_neutron=True, max_thickness_nm=200)
    r2 = r.copy()
    r2[[300, 500, 700]] = -1e-7
    dirty = reflectivity_fft(q, r2, is_neutron=True, max_thickness_nm=200)
    assert dirty["n_nonpositive_dropped"] == 3
    assert dirty["thicknesses_nm"][0] == pytest.approx(clean["thicknesses_nm"][0], rel=0.03)


def test_pnr6_d_is_not_called_a_superlattice() -> None:
    """The sample is 8 unlike layers (66.9 nm peak = 4.25 x 15.7 nm was read as a repeat)."""
    path = CORPUS / "PNR_SF/S11_Si_YIG_Co_mult_domain_abinitio-6-refl.datD"
    if not path.exists():
        pytest.skip("test-data corpus not checked out")
    d = np.loadtxt(path)  # refl1d columns: Q, dQ, R(measured), dR, R(model)
    ok = (d[:, 0] > 0) & (d[:, 2] > 0)
    out = reflectivity_fft(d[ok, 0], d[ok, 2], x_axis="q_inv_angstrom")
    assert out["superlattice"]["detected"] is False
    assert out["superlattice"]["verdict"] != "superlattice"


def test_measured_nickelate_lists_only_supported_peaks() -> None:
    """The 15.8 nm film listed 20 thicknesses (entries up to 282 nm); most were noise."""
    path = CORPUS / "NR_Nickelate/fitted_data_refl1d/nickelate_dsf01-refl-fix.dat"
    if not path.exists():
        pytest.skip("test-data corpus not checked out")
    d = np.loadtxt(path)
    ok = (d[:, 0] > 0) & (d[:, 2] > 0)
    out = reflectivity_fft(d[ok, 0], d[ok, 2], x_axis="q_inv_angstrom")
    assert len(out["thicknesses_nm"]) <= 6
    assert len(out["unsupported_peaks"]) >= 10
    assert out["superlattice"]["detected"] is False
