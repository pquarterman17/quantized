"""Accuracy of the force-curve baseline waves and the DMT modulus, against curves whose
answers are known (``_force_sim``): bias, pull (error / stated error) and coverage over fixed
seeds. The curves are noisy, so the tests compare to the stated errors, not to set limits."""

from __future__ import annotations

import numpy as np
import pytest

from _force_sim import simulate
from quantized.calc.force_curve import ForceSettings, analyze_force_curve
from quantized.calc.force_indent import deflection, indentation

NU = 0.3


def _run(sim, k, sens, **kw):
    st = ForceSettings(z_unit="nm", defl_unit="V", spring_constant=k, sensitivity=sens, **kw)
    return analyze_force_curve(sim.approach, sim.retract, st)


def _wavy(seed: int, wave_nm: float, period: float, noise: float = 0.2):
    return simulate(
        k=1.0, sens=50.0, fa=10.0, noise_nm=noise, tilt_nm_per_um=20.0, wave_nm=wave_nm,
        wave_period_nm=period, load_nn=20.0, far_nm=400.0, seed=seed,
    )  # fmt: skip


@pytest.mark.parametrize("period", [60.0, 120.0, 200.0])
@pytest.mark.parametrize("wave_nm", [2.0, 4.0, 8.0])  # 10, 20 and 40 percent of the 20 nm contact
def test_baseline_wave_does_not_move_contact_or_adhesion(wave_nm: float, period: float) -> None:
    for seed in range(4):
        sim = _wavy(seed, wave_nm, period)
        r = _run(sim, 1.0, 50.0)
        c, a = r.q["contact_point"], r.q["adhesion_force"]
        assert c.value is not None and a.value is not None, (seed, r.warnings)
        assert abs(c.value - sim.truth["z0"]) < 1.0, seed  # nm; the noise level is 0.2 nm
        assert abs(c.value - sim.truth["z0"]) < 3 * c.error, seed
        assert abs(a.value - 10.0) < 3 * a.error and abs(a.value - 10.0) < 1.0, seed
        assert any("baseline wave removed" in n for n in r.notes), seed  # it says what it did


def test_wave_model_off_keeps_the_straight_line_and_its_warning() -> None:
    sim = _wavy(0, 4.0, 120.0)
    r = _run(sim, 1.0, 50.0, baseline_wave="off")
    assert not any("baseline wave removed" in n for n in r.notes)
    # the straight line cannot follow it: no contact, or at least a wrong one with a warning
    assert r.warnings


def test_baseline_wave_pull_and_coverage_over_seeds() -> None:
    pulls_c, pulls_a, hit = [], [], 0
    for seed in range(24):
        sim = _wavy(seed, 4.0, 90.0 + 5.0 * seed, noise=0.3)
        r = _run(sim, 1.0, 50.0)
        c, a = r.q["contact_point"], r.q["adhesion_force"]
        pulls_c.append((c.value - sim.truth["z0"]) / c.error)
        pulls_a.append((a.value - 10.0) / a.error)
        hit += abs(pulls_a[-1]) < 2.0 and abs(pulls_c[-1]) < 2.0
    assert float(np.sqrt(np.mean(np.square(pulls_a)))) < 1.3
    assert float(np.sqrt(np.mean(np.square(pulls_c)))) < 1.3
    assert abs(float(np.mean(pulls_a))) < 0.5
    assert hit >= 21  # ~95 percent nominal for both at once, with room for 24 draws


def test_wave_model_is_not_used_on_a_flat_or_a_soft_curve() -> None:
    for seed in range(8):
        flat = _run(
            simulate(k=1.0, sens=50.0, fa=10.0, noise_nm=0.2, tilt_nm_per_um=20.0, seed=seed),
            1.0,
            50.0,
        )
        assert not any("baseline wave removed" in n for n in flat.notes), seed
    a = (4 / 3) * (10.0 / 1000 / (1 - NU**2)) * np.sqrt(100.0)
    for seed in range(8):
        sim = simulate(k=0.5, sens=50.0, fa=0.0, noise_nm=0.1, soft_a=a, load_nn=30.0, seed=seed)
        soft = _run(sim, 0.5, 50.0)  # the foot of a soft contact is not a wave
        assert not any("baseline wave removed" in n for n in soft.notes), seed


def test_indentation_solves_the_force_balance() -> None:
    q = np.linspace(-6.0, 80.0, 40)
    k, a, fa = 0.5, 0.04, 2.0
    ind = indentation(q, k, a, fa, 1.5)
    inside = k * q + fa > 0
    assert np.allclose((a * ind**1.5 + k * ind)[inside], (k * q + fa)[inside], atol=1e-9)
    assert np.all(ind[~inside] == 0.0)
    d = deflection(q, k, a, fa, 1.5)
    assert np.allclose(d[inside], (q - ind)[inside]) and np.all(d[~inside] == 0.0)


def _soft(e_mpa: float, radius: float, fa: float, noise: float, seed: int, k: float = 0.5):
    a = (4 / 3) * (e_mpa / 1000 / (1 - NU**2)) * np.sqrt(radius)
    return simulate(
        k=k, sens=50.0, fa=fa, noise_nm=noise, soft_a=a, load_nn=30.0, snap_in=fa > 0, seed=seed
    )


def _modulus(sim, model: str, radius: float, k: float = 0.5):
    return _run(
        sim, k, 50.0, model=model, tip_radius_nm=radius, poisson=NU, contact="fit"
    )  # fmt: skip


@pytest.mark.parametrize("fa", [2.0, 10.0])
@pytest.mark.parametrize(("e_mpa", "radius"), [(10.0, 100.0), (100.0, 20.0), (10.0, 500.0)])
def test_dmt_recovers_the_modulus_and_the_pull_in_force(
    e_mpa: float, radius: float, fa: float
) -> None:
    for seed in range(4):
        sim = _soft(e_mpa, radius, fa, 0.1, seed)
        r = _modulus(sim, "dmt", radius)
        m, f = r.q["modulus"], r.q["adhesion_dmt"]
        assert m.value == pytest.approx(e_mpa, rel=0.06), (seed, m.value)
        assert abs(m.value - e_mpa) < 3 * m.error, seed
        assert abs(f.value - fa) < 3 * f.error and abs(f.value - fa) < 0.15 * fa + 0.3, seed
        cp = r.q["contact_point_fit"]
        assert abs(cp.value - sim.truth["z0"]) < 3 * cp.error + 0.5, seed


def test_plain_hertz_on_an_adhesive_sample_is_biased_high_and_dmt_is_not() -> None:
    """The cause of the old DMT bias: the Hertz force law has no adhesion in it, so the pull-in
    force reads as extra stiffness."""
    e_mpa, radius = 10.0, 100.0
    sim = _soft(e_mpa, radius, 10.0, 0.1, 1)
    hertz = _modulus(sim, "hertz", radius).q["modulus"].value
    dmt = _modulus(sim, "dmt", radius).q["modulus"].value
    assert hertz is None or hertz > 1.2 * e_mpa  # was +65 percent
    assert dmt == pytest.approx(e_mpa, rel=0.05)


def test_dmt_pull_and_coverage_over_seeds() -> None:
    pulls, hit = [], 0
    for seed in range(24):
        m = _modulus(_soft(10.0, 100.0, 5.0, 0.3, seed), "dmt", 100.0).q["modulus"]
        pulls.append((m.value - 10.0) / m.error)
        hit += abs(pulls[-1]) < 2.0
    assert float(np.sqrt(np.mean(np.square(pulls)))) < 1.5
    assert abs(float(np.mean(pulls))) < 0.6
    assert hit >= 20


def test_hertz_without_adhesion_has_no_bias_on_a_noisy_hard_sample() -> None:
    """Fitting force against indentation puts the noise on both axes and pulls the modulus low
    on a stiff sample; fitting the deflection against Z does not."""
    errs = []
    for seed in range(12):
        sim = _soft(100.0, 500.0, 0.0, 0.3, seed)
        m = _modulus(sim, "hertz", 500.0).q["modulus"]
        if m.value is not None:
            errs.append(m.value / 100.0 - 1.0)
    assert len(errs) >= 6 and abs(float(np.median(errs))) < 0.08  # was -30 percent


def test_dmt_without_a_pull_in_says_the_adhesion_is_not_fitted() -> None:
    sim = _soft(10.0, 100.0, 0.0, 0.1, 0)
    r = _modulus(sim, "dmt", 100.0)
    assert "adhesion_dmt" not in r.q
    m = r.q["modulus"]
    assert m.value is not None and "no pull-in" in m.note and len(m.note) <= 140


def test_dmt_needs_a_tip_radius() -> None:
    sim = _soft(10.0, 100.0, 2.0, 0.1, 0)
    r = _run(sim, 0.5, 50.0, model="dmt", poisson=NU, contact="fit")
    assert r.q["modulus"].value is None and "tip radius" in r.q["modulus"].note
