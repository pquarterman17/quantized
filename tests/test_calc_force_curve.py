"""Force-curve analysis against simulated curves whose answers are known by
construction (``tests/_force_sim.py``), plus the fail-closed cases.

Each tolerance is a multiple of the error the tool states, so a test fails when
an answer drifts OR when the stated error stops being honest."""

from __future__ import annotations

import numpy as np
import pytest

from _force_sim import simulate
from quantized.calc.force_curve import ForceSettings, analyze_force_curve
from quantized.calc.force_prepare import prepare_branches
from quantized.calc.force_segments import split_at_turn
from quantized.calc.force_units import parse_axis_unit


def _run(sim, k, sens, **kw):
    st = ForceSettings(z_unit="nm", defl_unit="V", spring_constant=k, sensitivity=sens, **kw)
    return analyze_force_curve(sim.approach, sim.retract, st)


@pytest.mark.parametrize("k", [0.03, 0.3, 3.0])
@pytest.mark.parametrize("sens", [20.0, 100.0])
@pytest.mark.parametrize("fa", [5.0, 50.0])
def test_hard_contact_recovers_adhesion_contact_and_energy(
    k: float, sens: float, fa: float
) -> None:
    sim = simulate(k=k, sens=sens, fa=fa, noise_nm=0.05, seed=3)
    r = _run(sim, k, sens)
    adh = r.q["adhesion_force"]
    assert adh.value == pytest.approx(fa, abs=3 * adh.error)
    z0 = r.q["contact_point"]
    assert abs(z0.value - sim.truth["z0"]) < 3 * z0.error
    en = r.q["adhesion_energy"]
    assert en.value == pytest.approx(sim.truth["energy_aj"], abs=3 * en.error)
    assert (
        abs(r.checks["contact_separation_median_nm"]) < 3 * z0.error
    )  # hard contact keeps the separation at zero


def test_no_adhesion_is_left_empty_not_zero() -> None:
    for seed in range(20):
        sim = simulate(k=1.0, sens=50.0, fa=0.0, noise_nm=0.3, seed=seed)
        adh = _run(sim, 1.0, 50.0).q["adhesion_force"]
        assert adh.value is None, seed
        assert "no pull-off above the noise" in adh.note


def test_noise_swamping_the_pulloff_is_refused() -> None:
    sim = simulate(k=40.0, sens=50.0, fa=5.0, noise_nm=0.3, seed=1)  # 5 nN against 12 nN of noise
    assert _run(sim, 40.0, 50.0).q["adhesion_force"].value is None


def test_missing_calibration_keeps_the_axis_in_volts_and_gives_no_force() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.1, seed=2)
    st = ForceSettings(z_unit="nm", defl_unit="V", spring_constant=1.0)  # no sensitivity
    r = analyze_force_curve(sim.approach, sim.retract, st)
    assert r.unit == "V"
    assert all(b.force is None and b.sep is None for b in r.branches)
    assert r.q["adhesion_force"].unit == "V"
    assert r.q["adhesion_energy"].value is None
    st2 = ForceSettings(z_unit="nm", defl_unit="V", sensitivity=50.0)  # no spring constant
    r2 = analyze_force_curve(sim.approach, sim.retract, st2)
    assert r2.unit == "nm" and all(b.force is None for b in r2.branches)
    assert "spring_constant" not in r2.q
    assert any("spring constant" in w for w in r2.warnings)


def test_sensitivity_from_contact_slope_only_when_asked() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.1, seed=4)
    off = analyze_force_curve(
        sim.approach, sim.retract, ForceSettings(defl_unit="V", spring_constant=1.0)
    )
    assert "sensitivity" not in off.q
    on = analyze_force_curve(
        sim.approach,
        sim.retract,
        ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity_from_contact=True),
    )
    assert on.q["sensitivity"].value == pytest.approx(50.0, rel=0.01)
    assert on.q["adhesion_force"].value == pytest.approx(10.0, abs=3 * on.q["adhesion_force"].error)


def test_contact_slope_refuses_a_soft_contact_for_the_sensitivity() -> None:
    sim = simulate(k=0.1, sens=50.0, fa=1.0, noise_nm=0.1, soft_a=0.02, load_nn=5.0, seed=1)
    r = analyze_force_curve(
        sim.approach,
        sim.retract,
        ForceSettings(defl_unit="V", spring_constant=0.1, sensitivity_from_contact=True),
    )
    assert "sensitivity" not in r.q
    assert any("not a hard one" in w for w in r.warnings)


def test_tilted_baseline_is_removed() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, tilt_nm_per_um=20.0, seed=5)
    r = _run(sim, 1.0, 50.0)
    assert r.q["adhesion_force"].value == pytest.approx(10.0, abs=3 * r.q["adhesion_force"].error)


def test_waves_are_flagged_and_widen_the_errors() -> None:
    flat = _run(simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, seed=6), 1.0, 50.0)
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, wave_nm=1.5, seed=6)
    wavy = _run(sim, 1.0, 50.0, baseline_wave="off")  # the straight line: the old behaviour
    assert any("slow waves" in w for w in wavy.warnings)
    assert not any("slow waves" in w for w in flat.warnings)
    assert wavy.q["adhesion_force"].error > 2 * flat.q["adhesion_force"].error
    assert abs(wavy.q["adhesion_force"].value - 10.0) < 3 * wavy.q["adhesion_force"].error


def test_waves_never_make_a_false_adhesion() -> None:
    for seed in range(10):
        sim = simulate(k=1.0, sens=50.0, fa=0.0, noise_nm=0.2, wave_nm=1.5, seed=seed)
        assert _run(sim, 1.0, 50.0).q["adhesion_force"].value is None, seed


def test_approach_only_gives_contact_but_no_adhesion() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, approach_only=True, seed=7)
    r = analyze_force_curve(
        sim.approach, None, ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0)
    )
    assert r.q["contact_point"].value is not None
    assert "adhesion_force" not in r.q
    assert any("no retract" in n for n in r.notes)


def test_no_contact_is_reported_not_invented() -> None:
    rng = np.random.default_rng(0)
    z = np.linspace(0, 300, 400)
    v = rng.normal(0, 0.003, 400) + 0.01
    r = analyze_force_curve(
        (z, v), (z[::-1], v), ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0)
    )
    assert r.q["contact_point"].value is None
    assert "no contact" in r.q["contact_point"].note
    assert all(b.sep is None for b in r.branches)


def test_saturated_detector_refuses_the_adhesion() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=30.0, noise_nm=0.1, seed=8)
    zr, vr = sim.retract
    vr = np.maximum(vr, vr.min() * 0.6)  # the detector clips the pull-off flat
    r = analyze_force_curve(
        sim.approach, (zr, vr), ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0)
    )
    assert r.q["adhesion_force"].value is None
    assert "flat" in r.q["adhesion_force"].note


def test_two_rupture_events_are_counted_and_the_largest_reported() -> None:
    sim = simulate(k=0.3, sens=50.0, fa=20.0, noise_nm=0.05, seed=9)
    zr, vr = sim.retract
    v = vr.copy()
    # a second, smaller dip on the way out, later in the retract
    j = int(np.argmin(np.abs(zr - (sim.truth["z0"] - 90.0))))
    v[j : j + 4] -= 10.0 / 0.3 / 50.0
    r = analyze_force_curve(
        sim.approach, (zr, v), ForceSettings(defl_unit="V", spring_constant=0.3, sensitivity=50.0)
    )
    assert r.events == 2
    assert r.q["adhesion_force"].value == pytest.approx(20.0, abs=3 * r.q["adhesion_force"].error)
    assert any("2 separate pull-off events" in n for n in r.notes)


@pytest.mark.parametrize("seed", range(3))
def test_snap_in_curve_contact_point_is_the_zero_crossing(seed: int) -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, snap_in=True, seed=seed)
    r = _run(sim, 1.0, 50.0)
    z0 = r.q["contact_point"]
    assert abs(z0.value - sim.truth["z0"]) < 3 * z0.error


def test_hertz_fit_recovers_modulus_and_contact_point_of_a_soft_sample() -> None:
    nu, radius, e_true = 0.3, 100.0, 10.0  # MPa
    a = (4 / 3) * (e_true / 1000 / (1 - nu**2)) * np.sqrt(radius)
    for seed in range(4):
        sim = simulate(k=0.5, sens=50.0, fa=0.0, noise_nm=0.1, soft_a=a, load_nn=30.0, seed=seed)
        r = _run(sim, 0.5, 50.0, model="hertz", tip_radius_nm=radius, poisson=nu, contact="fit")
        e = r.q["modulus"]
        assert e.value == pytest.approx(e_true, abs=3 * e.error), seed
        assert e.value == pytest.approx(e_true, rel=0.03)
        z0 = r.q["contact_point"]
        assert abs(z0.value - sim.truth["z0"]) < 3 * z0.error and z0.source.startswith("Hertz")


def test_sneddon_fit_recovers_modulus() -> None:
    nu, alpha, e_true = 0.4, 35.0, 5.0
    a_cone = (2 / np.pi) * (e_true / 1000 / (1 - nu**2)) * np.tan(np.deg2rad(alpha))
    # the simulator's Hertz law is power 1.5; build a cone approach directly
    rng = np.random.default_rng(1)
    k, s_v, z0 = 0.3, 50.0, 100.0
    q = np.linspace(-200, 80, 500)
    from scipy.optimize import brentq

    d = np.array(
        [
            x - brentq(lambda i, x=x: a_cone * i**2 + k * i - k * x, 0, 4 * abs(x) + 10)
            if x > 0
            else 0.0
            for x in q
        ]
    )
    v = (d + 2.0 + rng.normal(0, 0.1, q.size)) / s_v
    r = analyze_force_curve(
        (z0 + q, v),
        None,
        ForceSettings(
            defl_unit="V",
            spring_constant=k,
            sensitivity=s_v,
            model="sneddon",
            half_angle_deg=alpha,
            poisson=nu,
        ),
    )
    e = r.q["modulus"]
    assert e.value == pytest.approx(e_true, rel=0.05)


def test_modulus_refused_on_a_hard_contact() -> None:
    sim = simulate(k=40.0, sens=50.0, fa=0.0, noise_nm=0.1, seed=1, load_nn=400.0)
    r = _run(sim, 40.0, 50.0, model="hertz", tip_radius_nm=20.0, poisson=0.3)
    assert r.q["modulus"].value is None
    assert (
        "too hard" in r.q["modulus"].note or "cannot" in r.q["modulus"].note or r.q["modulus"].note
    )


def test_model_needs_its_own_inputs() -> None:
    sim = simulate(k=0.5, sens=50.0, fa=0.0, noise_nm=0.1, soft_a=0.05, load_nn=30.0, seed=1)
    r = _run(sim, 0.5, 50.0, model="hertz", tip_radius_nm=None, poisson=0.3)
    assert r.q["modulus"].value is None and "tip radius" in r.q["modulus"].note
    r = _run(sim, 0.5, 50.0, model="hertz", tip_radius_nm=50.0, poisson=None)
    assert r.q["modulus"].value is None and "Poisson" in r.q["modulus"].note


def test_typed_baseline_window_and_contact_are_used() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, seed=2)
    r = _run(
        sim,
        1.0,
        50.0,
        baseline="window",
        baseline_window=(-170.0, 20.0),
        contact="typed",
        contact_z=121.5,
    )
    assert r.q["contact_point"].value == pytest.approx(121.5)
    assert r.q["contact_point"].source == "typed"
    with pytest.raises(ValueError, match="baseline range"):
        _run(sim, 1.0, 50.0, baseline="window")


def test_z_direction_is_read_from_the_approach_and_can_be_forced() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, seed=2)
    assert _run(sim, 1.0, 50.0).z_direction == "toward"
    # the same curve with Z measured the other way round
    flipped = ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0)
    za, va = sim.approach
    zr, vr = sim.retract
    r = analyze_force_curve((-za, va), (-zr, vr), flipped)
    assert r.z_direction == "away"
    assert r.q["adhesion_force"].value == pytest.approx(10.0, abs=3 * r.q["adhesion_force"].error)
    assert r.q["contact_point"].value == pytest.approx(
        -sim.truth["z0"], abs=3 * r.q["contact_point"].error
    )


def test_columns_layout_sorts_each_branch_by_its_role() -> None:
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, seed=2)
    za, va = sim.approach
    zr, vr = sim.retract
    order_a, order_r = (
        np.argsort(za),
        np.argsort(zr),
    )  # a WSxM-like table: both columns listed by ascending Z
    st = ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0, time_ordered=False)
    r = analyze_force_curve((za[order_a], va[order_a]), (zr[order_r], vr[order_r]), st)
    assert r.q["adhesion_force"].value == pytest.approx(10.0, abs=3 * r.q["adhesion_force"].error)
    assert r.z_direction == "toward"


def test_units_are_read_strictly() -> None:
    assert parse_axis_unit("nm").to_base == 1.0 and parse_axis_unit("\u00b5m").to_base == 1e3
    assert parse_axis_unit("\u00c5").to_base == pytest.approx(0.1)
    assert parse_axis_unit("mV").kind == "volts" and parse_axis_unit("pN").kind == "force"
    assert parse_axis_unit("arb. u.").kind == "unknown"
    z = np.linspace(0, 100, 50)
    with pytest.raises(ValueError, match="not a length"):
        prepare_branches((z, z), None, "V", "nm", 1.0, None)
    with pytest.raises(ValueError, match="not a length, a voltage or a force"):
        prepare_branches((z, z), None, "nm", "counts", 1.0, None)


def test_split_at_turn_finds_the_swing_not_the_noise() -> None:
    rng = np.random.default_rng(0)
    z = np.r_[np.linspace(0, 40, 200), np.linspace(40, -160, 800)] + rng.normal(0, 0.4, 1000)
    sp = split_at_turn(z)
    assert len(sp.runs) == 2 and abs(sp.turn - 199) <= 4
    z2 = np.r_[z, np.full(30, z[-1])]  # the instrument sits still at the end
    assert split_at_turn(z2).dropped_tail >= 25
    assert split_at_turn(np.linspace(0, 1, 30)).turn is None
    with pytest.raises(ValueError, match="does not change"):
        split_at_turn(np.ones(20))
    assert split_at_turn(z, turn=300).turn == 300


def test_adhesion_error_is_honest_over_seeds_and_covers_a_recovery_tail() -> None:
    pulls = []
    for seed in range(20):
        sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, seed=seed)
        a = _run(sim, 1.0, 50.0).q["adhesion_force"]
        pulls.append((a.value - 10.0) / a.error)
    assert 0.6 < float(np.sqrt(np.mean(np.square(pulls)))) < 1.4  # neither too tight nor inflated
    # a slow recovery after the pull-off: the window moves the depth, the error says so
    sim = simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.1, seed=3)
    zr, vr = sim.retract
    tail = 6.0 * np.exp(-(np.arange(len(vr)) / 120.0)) / 50.0
    flat = analyze_force_curve(
        sim.approach, (zr, vr), ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0)
    )
    slow = analyze_force_curve(
        sim.approach,
        (zr, vr - tail),
        ForceSettings(defl_unit="V", spring_constant=1.0, sensitivity=50.0),
    )
    assert slow.q["adhesion_force"].error > flat.q["adhesion_force"].error


def test_header_note_for_the_bruker_correction() -> None:
    from quantized.calc.force_header import header_notes

    assert header_notes({}) == []
    note = header_notes({"bruker_deflection_sensitivity_correction": "1.08"})[0]
    assert "1.08" in note and "Not applied" in note
