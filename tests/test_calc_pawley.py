"""pawley_refine: whole-pattern cell refinement (calc/pawley.py).

Invariant-tested, mirroring ``tests/fitting/test_pawleyRefine.m`` — cell recovery
on a synthetic pattern, output-field presence, and size-mismatch rejection. The
adaptive grid search + LAPACK least-squares can branch differently from MATLAB at
the last digit, so values are not golden-frozen; the *behaviour* (a wrong cell
converges back to the truth) is what parity means here.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.crystallography import plane_spacings
from quantized.calc.pawley import pawley_refine


def _synthetic_si(a_true: float = 5.4307, lam: float = 1.5406) -> tuple[np.ndarray, np.ndarray]:
    """Deterministic (noise-free) cubic-Si powder pattern, 15–120° 2θ."""
    ps = plane_spacings(a_true, centering="F", max_hkl=5, lambda_=lam)
    tt = np.linspace(15.0, 120.0, 4000)
    intensity = 10.0 * np.ones_like(tt)  # flat background
    for tth, mult in zip(ps["two_theta"], ps["multiplicity"], strict=True):
        if math.isnan(tth) or not (15.0 < tth < 120.0):
            continue
        pv = np.exp(-0.5 * ((tt - tth) / 0.06) ** 2) + 0.3 / (1 + ((tt - tth) / 0.08) ** 2)
        intensity = intensity + 1000.0 * mult * pv
    return tt, intensity


def test_recovers_perturbed_cubic_cell() -> None:
    a_true = 5.4307
    tt, obs = _synthetic_si(a_true)
    guess = {
        "a": a_true + 0.05,
        "b": a_true + 0.05,
        "c": a_true + 0.05,
        "alpha": 90,
        "beta": 90,
        "gamma": 90,
        "symmetry": "F",
        "hklMax": 5,
    }
    r = pawley_refine(tt, obs, guess, wavelength=1.5406, max_two_theta=120, max_iter=30)
    # MATLAB tolerance: refined a within 0.02 Å of the truth
    assert abs(r["cell"][0] - a_true) < 0.02
    # cubic tie: a == b == c stays enforced through the refinement
    assert r["cell"][0] == pytest.approx(r["cell"][1]) == pytest.approx(r["cell"][2])


def test_output_fields_present() -> None:
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 4}
    tt = np.linspace(20.0, 100.0, 500)
    obs = 10.0 * np.ones_like(tt)
    r = pawley_refine(tt, obs, phase, max_iter=2, refine_cell=False)
    for field in (
        "cell",
        "cell_initial",
        "scale",
        "peaks",
        "background",
        "model",
        "residual",
        "rwp",
        "n_peaks",
    ):
        assert field in r, f"missing field {field}"
    assert r["n_peaks"] == len(r["peaks"]) > 0
    assert r["model"].shape == tt.shape
    assert r["residual"].shape == tt.shape
    assert r["background"].shape == tt.shape
    # peaks carry their reflection metadata + a fitted intensity
    p0 = r["peaks"][0]
    assert set(p0) >= {"hkl", "two_theta", "d", "multiplicity", "intensity"}


def test_refine_cell_false_keeps_initial_cell() -> None:
    a = 5.4307
    phase = {"a": a, "b": a, "c": a, "symmetry": "F"}
    tt, obs = _synthetic_si(a)
    r = pawley_refine(tt, obs, phase, refine_cell=False)
    assert r["cell"] == r["cell_initial"]


def test_rwp_is_finite_for_a_good_fit() -> None:
    a = 5.4307
    tt, obs = _synthetic_si(a)
    phase = {"a": a, "b": a, "c": a, "symmetry": "F", "hklMax": 5}
    r = pawley_refine(tt, obs, phase, refine_cell=False)
    assert math.isfinite(r["rwp"]) and r["rwp"] >= 0.0


def test_size_mismatch_raises() -> None:
    phase = {"a": 5, "b": 5, "c": 5, "symmetry": "P", "hklMax": 3}
    with pytest.raises(ValueError, match="same length"):
        pawley_refine(np.arange(50.0), np.arange(40.0), phase)


def test_missing_required_field_raises() -> None:
    with pytest.raises(ValueError, match="missing required field"):
        pawley_refine(np.arange(10.0), np.arange(10.0), {"a": 5, "b": 5, "c": 5})


def test_empty_inputs_raise() -> None:
    phase = {"a": 5, "b": 5, "c": 5, "symmetry": "P"}
    with pytest.raises(ValueError, match="non-empty"):
        pawley_refine([], [], phase)


def test_tetragonal_ties_a_and_b() -> None:
    # a=b≠c → the grid search steps {a (mirrored to b), c}; a and b stay equal.
    a, c = 3.905, 3.95
    ps = plane_spacings(a, c=c, centering="P", max_hkl=3, lambda_=1.5406)
    tt = np.linspace(20.0, 120.0, 3000)
    obs = 10.0 * np.ones_like(tt)
    for tth, mult in zip(ps["two_theta"], ps["multiplicity"], strict=True):
        if math.isnan(tth) or not (20.0 < tth < 120.0):
            continue
        obs = obs + 800.0 * mult * np.exp(-0.5 * ((tt - tth) / 0.06) ** 2)
    guess = {"a": a + 0.03, "b": a + 0.03, "c": c + 0.03, "symmetry": "P", "hklMax": 3}
    r = pawley_refine(tt, obs, guess, max_two_theta=120, max_iter=25)
    assert r["cell"][0] == pytest.approx(r["cell"][1])  # a == b preserved


def test_min_two_theta_scopes_reflections_to_the_scan() -> None:
    # A 20–50° scan must neither fit nor count reflections it never measured.
    tt, obs = _synthetic_si()
    keep = (tt >= 20.0) & (tt <= 50.0)
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 5}
    r = pawley_refine(
        tt[keep], obs[keep], phase, min_two_theta=20.0, max_two_theta=50.0, refine_cell=False
    )
    # F-centering only (no diamond-glide absence): (111) 28.4°, (200) 32.9°, (220) 47.3°
    assert r["n_peaks"] == 3
    assert all(20.0 <= pk["two_theta"] <= 50.0 for pk in r["peaks"])


def test_explicit_tie_overrides_equality_inference() -> None:
    # A cubic start whose b/c differ from a is still refined as cubic when the
    # caller says so — b and c are reset to a, and stay equal through the search.
    tt, obs = _synthetic_si()
    phase = {"a": 5.44, "b": 5.43, "c": 5.43, "symmetry": "F", "hklMax": 5, "tie": "abc"}
    r = pawley_refine(tt, obs, phase, max_iter=30)
    assert r["tie"] == "abc"
    assert r["cell_initial"][:3] == [5.44, 5.44, 5.44]
    assert r["cell"][0] == r["cell"][1] == r["cell"][2]


def test_inferred_tie_is_reported() -> None:
    tt, obs = _synthetic_si()
    r = pawley_refine(
        tt, obs, {"a": 5.43, "b": 5.44, "c": 5.45, "symmetry": "F", "hklMax": 5}, max_iter=1
    )
    assert r["tie"] == "none"


def test_unknown_tie_raises() -> None:
    tt, obs = _synthetic_si()
    with pytest.raises(ValueError, match="tie"):
        pawley_refine(tt, obs, {"a": 5.43, "b": 5.43, "c": 5.43, "symmetry": "F", "tie": "x"})


def test_no_reflections_in_range_raises() -> None:
    # Si has no allowed reflection below 28°: a 10–25° window would otherwise
    # "fit" perfectly with the linear background alone.
    tt = np.linspace(10.0, 25.0, 300)
    obs = 10.0 + 0.1 * tt
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 5}
    with pytest.raises(ValueError, match="No allowed reflections"):
        pawley_refine(tt, obs, phase, min_two_theta=10.0, max_two_theta=25.0)


def test_fewer_points_than_parameters_raises() -> None:
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 5}
    with pytest.raises(ValueError, match="free parameters"):
        pawley_refine([30.0, 60.0, 90.0], [1.0, 2.0, 3.0], phase)


def test_min_two_theta_must_be_below_max() -> None:
    tt, obs = _synthetic_si()
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F"}
    with pytest.raises(ValueError, match="below"):
        pawley_refine(tt, obs, phase, min_two_theta=60.0, max_two_theta=50.0)


def test_reports_initial_rwp_and_convergence() -> None:
    tt, obs = _synthetic_si()
    phase = {"a": 5.4507, "b": 5.4507, "c": 5.4507, "symmetry": "F", "hklMax": 5}
    r = pawley_refine(tt, obs, phase, max_two_theta=120, max_iter=30)
    assert r["converged"] is True
    assert r["rwp"] < r["rwp_initial"]  # a recovering refinement improves R_wp
    fixed = pawley_refine(tt, obs, phase, refine_cell=False)
    assert fixed["converged"] is True
    assert fixed["rwp_initial"] == fixed["rwp"]


def test_rwp_background_separates_a_right_cell_from_a_wrong_one() -> None:
    # The background-only R_wp is the yardstick: a right cell explains most of
    # it, a wrong minimum (5.40 → ~5.508 here) barely beats it.
    tt, obs = _synthetic_si()
    right = pawley_refine(
        tt,
        obs,
        {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 8},
        profile_fwhm=0.12,
        refine_cell=False,
    )
    wrong = pawley_refine(
        tt,
        obs,
        {"a": 5.60, "b": 5.60, "c": 5.60, "symmetry": "F", "hklMax": 8},
        profile_fwhm=0.12,
        refine_cell=False,
    )
    assert right["rwp"] / right["rwp_background"] < 0.5
    assert wrong["rwp"] / wrong["rwp_background"] > 0.6


def test_work_caps_refuse_oversized_problems() -> None:
    tt, obs = _synthetic_si()
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 8}
    with pytest.raises(ValueError, match="exceeds the limit"):
        pawley_refine(tt, obs, phase, max_reflections=5)
    with pytest.raises(ValueError, match="too large to refine"):
        pawley_refine(tt, obs, phase, max_design_size=10_000)


def test_parameter_count_excludes_cell_axes_when_not_refining() -> None:
    # 3 reflections + 2 background = 5 parameters: 6 points is enough with
    # the cell fixed, and not enough once the cubic axis is free (6 params).
    phase = {"a": 5.4307, "b": 5.4307, "c": 5.4307, "symmetry": "F", "hklMax": 5}
    tt = np.linspace(20.0, 50.0, 6)
    obs = 10.0 + tt
    r = pawley_refine(tt, obs, phase, min_two_theta=20, max_two_theta=50, refine_cell=False)
    assert r["n_peaks"] == 3
    with pytest.raises(ValueError, match="free parameters"):
        pawley_refine(tt, obs, phase, min_two_theta=20, max_two_theta=50, refine_cell=True)


# ── convergence and the start search (real-pattern behaviour, synthetic truth) ──


def _synthetic_i_tetragonal() -> tuple[np.ndarray, np.ndarray, float, float]:
    """An I-centred tetragonal pattern (a = 3.856, c = 12.675 A) built from its own
    reflection list with a pseudo-Voigt profile: independent of pawley_refine's model code."""
    from quantized.calc.crystallography import plane_spacings

    a, c, lam, fwhm = 3.856, 12.675, 1.5406, 0.13
    ps = plane_spacings(a, b=a, c=c, centering="I", max_hkl=8, lambda_=lam)
    tt = np.arange(5.0, 90.0, 0.04)
    y = np.full_like(tt, 20.0)
    rng = np.random.default_rng(7)
    for tth, mult in zip(ps["two_theta"], ps["multiplicity"], strict=True):
        if not (5.0 < tth < 90.0):
            continue
        h = 400.0 * mult * rng.uniform(0.2, 1.0)
        x = (tt - tth) / (fwhm / 2.0)
        y += h * (0.5 / (1 + x**2) + 0.5 * np.exp(-math.log(2) * x**2))
    return tt, y, a, c


def test_default_iterations_settle_a_close_start() -> None:
    tt, y, a, c = _synthetic_i_tetragonal()
    phase = {
        "a": a * 1.004,
        "b": a * 1.004,
        "c": c * 0.996,
        "symmetry": "I",
        "tie": "ab",
        "hklMax": 8,
    }
    r = pawley_refine(tt, y, phase, min_two_theta=5, max_two_theta=90, profile_fwhm=0.13)
    assert r["converged"] is True
    assert 0 < r["iterations"] < 100
    assert r["cell"][0] == pytest.approx(a, abs=2e-3)
    assert r["cell"][2] == pytest.approx(c, abs=1e-2)


def test_a_start_one_and_a_half_percent_off_recovers_the_true_cell() -> None:
    tt, y, a, c = _synthetic_i_tetragonal()
    # The start search does not cover every start: one with a too small and c too large
    # (a and c moving against each other) can still settle in a neighbouring cell.
    for da, dc in ((-0.014, -0.014), (0.014, 0.014), (0.014, -0.014)):
        phase = {
            "a": a * (1 + da),
            "b": a * (1 + da),
            "c": c * (1 + dc),
            "symmetry": "I",
            "tie": "ab",
            "hklMax": 8,
        }
        r = pawley_refine(tt, y, phase, min_two_theta=5, max_two_theta=90, profile_fwhm=0.13)
        assert r["cell"][0] == pytest.approx(a, abs=3e-3), (da, dc)
        assert r["cell"][2] == pytest.approx(c, abs=2e-2), (da, dc)


def test_start_search_never_makes_a_good_start_worse() -> None:
    tt, y, a, c = _synthetic_i_tetragonal()
    phase = {"a": a, "b": a, "c": c, "symmetry": "I", "tie": "ab", "hklMax": 8}
    on = pawley_refine(tt, y, phase, min_two_theta=5, max_two_theta=90, profile_fwhm=0.13)
    off = pawley_refine(
        tt, y, phase, min_two_theta=5, max_two_theta=90, profile_fwhm=0.13, start_search_on=False
    )
    assert on["rwp"] <= off["rwp"] * (1 + 1e-9)


def test_a_search_that_runs_out_says_so() -> None:
    tt, y, a, c = _synthetic_i_tetragonal()
    phase = {"a": a * 1.01, "b": a * 1.01, "c": c * 0.99, "symmetry": "I", "tie": "ab", "hklMax": 8}
    r = pawley_refine(
        tt,
        y,
        phase,
        min_two_theta=5,
        max_two_theta=90,
        profile_fwhm=0.13,
        max_iter=3,
        start_search_on=False,
    )
    assert r["converged"] is False
    assert r["iterations"] == 3


@pytest.mark.parametrize(
    ("cell", "first"),
    [
        ({"a": 3.6, "b": 3.6, "c": 3.6, "symmetry": "F"}, [[1, 1, 1], [2, 0, 0], [2, 2, 0]]),
        # tetragonal: (0 0 2) and (2 0 0) are different planes and keep their names
        ({"a": 3.6, "b": 3.6, "c": 3.9, "symmetry": "F"}, [[1, 1, 1], [0, 0, 2]]),
    ],
)
def test_reflections_carry_their_textbook_index(cell: dict, first: list) -> None:
    tt = np.linspace(30, 90, 600)
    res = pawley_refine(tt, np.ones_like(tt), cell, refine_cell=False)
    assert [p["hkl"] for p in res["peaks"]][: len(first)] == first


@pytest.mark.parametrize("split", [1e-6, 1e-5, 1e-4])
def test_nearly_degenerate_reflections_do_not_blow_up_the_model(split: float) -> None:
    """A pseudo-cubic tetragonal cell puts (100) and (001) a small fraction of a
    peak width apart. Clamping the unconstrained solve left one half of a huge
    +/- pair in the model: R_wp ~2e5 and intensities of 1e9 at split=1e-6."""
    a, c = 4.0, 4.0 * (1.0 + split)
    tt = np.arange(20.0, 90.0, 0.02)
    lines = plane_spacings(a, c=c, max_hkl=3)["two_theta"]
    y = 10.0 + sum(1000.0 * np.exp(-0.5 * ((tt - t) / 0.03) ** 2) for t in lines if 20 < t < 90)
    out = pawley_refine(
        tt, y, {"a": a, "b": a, "c": c, "symmetry": "P", "tie": "ab", "hklMax": 3},
        refine_cell=False, max_two_theta=90.0,
    )
    assert out["rwp"] < 0.5
    assert max(p["intensity"] for p in out["peaks"]) < 1e4
    assert min(p["intensity"] for p in out["peaks"]) >= 0.0
