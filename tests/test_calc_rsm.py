"""rsm_strain: strain + relaxation from RSM substrate/film peaks (calc/rsm.py).

Formula-verified (no MATLAB golden): every expected value is derived directly
from the documented relations eps_par = Qx_sub/Qx_film - 1, eps_perp = Qz ratio,
a ~ 2*pi/|Q|, R = (a_film - a_sub)/(a_bulk - a_sub).
"""

from __future__ import annotations

import math
from pathlib import Path

import pytest

from quantized.calc.rsm import rsm_strain


def test_strain_ratios() -> None:
    sub = (0.50, 4.00)
    film = (0.40, 3.80)
    r = rsm_strain(sub, film)
    assert r["eps_parallel"] == pytest.approx(0.50 / 0.40 - 1)  # +0.25
    assert r["eps_perp"] == pytest.approx(4.00 / 3.80 - 1)


def test_pseudomorphic_film_has_zero_in_plane_strain() -> None:
    # Qx_film == Qx_sub -> the film is coherently strained in-plane (eps_par = 0).
    r = rsm_strain((0.50, 4.00), (0.50, 3.70))
    assert r["eps_parallel"] == pytest.approx(0.0)
    assert r["eps_perp"] != 0.0


def test_nominal_lattices_scale_as_inverse_q() -> None:
    r = rsm_strain((0.50, 4.00), (0.40, 3.80))
    assert r["a_sub_parallel"] == pytest.approx(2 * math.pi / 0.50)
    assert r["a_sub_perp"] == pytest.approx(2 * math.pi / 4.00)
    assert r["a_film_parallel"] == pytest.approx(2 * math.pi / 0.40)
    assert r["a_film_perp"] == pytest.approx(2 * math.pi / 3.80)


def test_symmetric_reflection_has_nan_in_plane_strain() -> None:
    # Qx == 0 (symmetric (00l) reflection) carries no in-plane information.
    r = rsm_strain((0.0, 4.00), (0.0, 3.80))
    assert math.isnan(r["eps_parallel"])
    assert math.isfinite(r["a_sub_parallel"])  # finite via the eps floor
    assert any("eps_parallel" in w for w in r["warnings"])


def test_near_symmetric_reflection_is_degenerate_not_just_exact_zero() -> None:
    """RSM_CUTS_PLAN #23: the bare ``Qx == 0`` guard missed the common case --
    a fitted peak whose Qx is nonzero only from fit-centroid noise. Values
    below mirror the confirmed defect on epytaxy_rsm.xrdml (real fitted
    substrate/film centres, |Qx|/|Qz| ~ 1e-4): eps_parallel must be NaN with
    a reason, not a fabricated ~81% "strain"."""
    sub = (0.0007999842951093815, 4.826976930890028)
    film = (0.00044230905046043975, 4.64007088121243)
    r = rsm_strain(sub, film)
    assert math.isnan(r["eps_parallel"])
    assert any("eps_parallel" in w and "symmetric" in w for w in r["warnings"])
    # eps_perp is well-conditioned (both Qz are O(1)) and must NOT be swallowed.
    assert math.isfinite(r["eps_perp"])
    assert r["eps_perp"] == pytest.approx(sub[1] / film[1] - 1)


def test_genuinely_asymmetric_reflection_still_computes_normally() -> None:
    """Guard against over-triggering: a real asymmetric reflection sits many
    degrees off the normal ((105) of a perovskite is 11.3 deg: Qx/Qz = 0.2) and
    must return a finite eps_parallel with no warning. (This used to use a
    0.5 deg pair; that is inside the offcut range and is now flagged, see
    test_small_tilt_is_flagged.)"""
    sub = (-0.90, 4.50)
    film = (-0.88, 4.52)
    r = rsm_strain(sub, film)
    assert math.isfinite(r["eps_parallel"])
    assert r["eps_parallel"] == pytest.approx(sub[0] / film[0] - 1)
    assert r["warnings"] == []


def test_small_tilt_is_flagged_not_trusted() -> None:
    """0.5-3 deg off the normal is where an offcut or a misaligned sample puts
    BOTH peaks: the number is returned (it is the closed form) with a warning."""
    sub = (-0.050, 4.500)  # 0.64 deg
    film = (-0.048, 4.520)  # 0.61 deg
    r = rsm_strain(sub, film)
    assert r["eps_parallel"] == pytest.approx(sub[0] / film[0] - 1)
    assert len(r["warnings"]) == 1 and "0.61 deg" in r["warnings"][0]


@pytest.mark.parametrize("tilt_deg", [0.1, 0.27, 0.4, 0.49])
def test_a_shared_tilt_of_a_symmetric_reflection_is_not_a_strain(tilt_deg: float) -> None:
    """A symmetric reflection of a substrate (qz 4.63) and a film (4.61) rotated by the
    SAME small angle (xrayutilities_rsm_pixcel.xrdml: 0.27 deg on both) has no in-plane
    strain; the Qx ratio is then only |Q_sub|/|Q_film| (here 0.5 %) and must be refused."""
    t = math.tan(math.radians(tilt_deg))
    r = rsm_strain((-t * 4.63, 4.63), (-t * 4.61, 4.61))
    assert math.isnan(r["eps_parallel"])
    assert any("not measurable" in w for w in r["warnings"])


@pytest.mark.realdata
def test_shared_tilt_corpus_file_has_no_in_plane_strain(corpus_dir: Path) -> None:
    """xrayutilities_rsm_pixcel.xrdml printed 2.45 % in-plane strain from a symmetric
    reflection: both peaks sit 0.27 deg off the normal (independent atan(Qx/Qz))."""
    from quantized.calc.rsm_analyze import rsm_analyze, rsm_grids_from_datastruct
    from quantized.io.registry import import_auto

    path = corpus_dir / "panalytical" / "xrd" / "xrayutilities_rsm_pixcel.xrdml"
    if not path.exists():
        pytest.skip("xrayutilities_rsm_pixcel.xrdml not present in corpus")
    g = rsm_grids_from_datastruct(import_auto(str(path)))
    res = rsm_analyze(g["intensity"], g["axis1"], g["axis2"], qx=g["qx"], qz=g["qz"], n_peaks=2)
    peaks = {p["classification"]: p["centre_Q"] for p in res["peaks"]}
    for x, z in peaks.values():
        assert math.degrees(math.atan(abs(x) / z)) == pytest.approx(0.27, abs=0.01)
    r = rsm_strain(tuple(peaks["substrate"]), tuple(peaks["film"]))
    assert math.isnan(r["eps_parallel"])
    assert r["eps_perp"] == pytest.approx(peaks["substrate"][1] / peaks["film"][1] - 1)


@pytest.mark.realdata
def test_symmetric_corpus_reflection_is_nan_with_reason(corpus_dir: Path) -> None:
    """Regression for the confirmed defect (RSM_CUTS_PLAN #23): fit the real
    substrate/film peaks from epytaxy_rsm.xrdml -- a symmetric (00L) scan --
    and assert eps_parallel is NaN with a reason, not the fabricated ~81%
    "strain" the unguarded ratio used to produce."""
    from quantized.calc.rsm_analyze import rsm_analyze, rsm_grids_from_datastruct
    from quantized.io.registry import import_auto

    path = corpus_dir / "panalytical" / "xrd" / "epytaxy_rsm.xrdml"
    if not path.exists():
        pytest.skip("epytaxy_rsm.xrdml not present in corpus")

    ds = import_auto(str(path))
    grids = rsm_grids_from_datastruct(ds)
    result = rsm_analyze(
        grids["intensity"], grids["axis1"], grids["axis2"],
        qx=grids["qx"], qz=grids["qz"], n_peaks=2,
    )
    peaks = {p["classification"]: p["centre_Q"] for p in result["peaks"]}
    r = rsm_strain(tuple(peaks["substrate"]), tuple(peaks["film"]))

    assert math.isnan(r["eps_parallel"])
    assert any("eps_parallel" in w for w in r["warnings"])
    assert math.isfinite(r["eps_perp"])  # out-of-plane strain remains honest


def test_zero_qz_raises() -> None:
    with pytest.raises(ValueError, match="Qz must be non-zero"):
        rsm_strain((0.5, 0.0), (0.4, 3.8))
    with pytest.raises(ValueError, match="Qz must be non-zero"):
        rsm_strain((0.5, 4.0), (0.4, 0.0))


def test_relaxation_requires_bulk() -> None:
    assert math.isnan(rsm_strain((0.5, 4.0), (0.4, 3.8))["relaxation"])


def test_relaxation_endpoints() -> None:
    sub = (0.50, 4.00)
    bulk = (0.40, 3.70)
    # Fully strained: film Qx == substrate Qx -> R = 0.
    strained = rsm_strain(sub, (0.50, 3.80), bulk=bulk)
    assert strained["relaxation"] == pytest.approx(0.0)
    # Fully relaxed: film Qx == bulk Qx -> R = 1.
    relaxed = rsm_strain(sub, (0.40, 3.80), bulk=bulk)
    assert relaxed["relaxation"] == pytest.approx(1.0)
    # Partway.
    partial = rsm_strain(sub, (0.45, 3.80), bulk=bulk)
    assert partial["relaxation"] == pytest.approx((1 / 0.45 - 1 / 0.50) / (1 / 0.40 - 1 / 0.50))


def test_relaxation_undefined_when_bulk_coincides_with_substrate() -> None:
    r = rsm_strain((0.50, 4.0), (0.50, 3.8), bulk=(0.50, 3.7))
    assert math.isnan(r["relaxation"])


def test_relaxation_of_a_symmetric_reflection_is_not_noise() -> None:
    # Qx values are fit noise around zero; this used to report R = -2.
    r = rsm_strain((1e-4, 4.0), (3e-4, 3.9), bulk=(0.0, 3.9))
    assert math.isnan(r["relaxation"])
