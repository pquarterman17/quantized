"""The spin-matrix reflectivity engine (``calc/refl_spinflip``).

Three independent kinds of evidence, none of which is the engine agreeing with itself:
refl1d's own kernel (frozen in ``golden/refl_spinflip_refl1d.json`` by
``tools/freeze_refl_spinflip_fixture.py``), the scalar Parratt engine where the model is
collinear, and physical properties that need no oracle. Compared ABSOLUTELY or relative
where R is not negligible: no BLAS-specific baseline is stored.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_spinflip import CHANNELS, cross_sections, spin_reflectivity
from quantized.calc.reflectivity import SMEAR_SAMPLES, SMEAR_SIGMAS, parratt_refl

_DOC = json.loads((Path(__file__).parent / "golden" / "refl_spinflip_refl1d.json")
                  .read_text(encoding="utf-8"))
_CASES: dict[str, dict[str, Any]] = _DOC["cases"]
# refl1d adds 1e-10 (x 1e-6 A^-2) of absorption to every layer, which moves R by ~1e-9
# (largest at the critical edge); below R = 1e-10 only the absolute difference is meaningful.
_RTOL, _R_FLOOR, _ATOL = 1e-6, 1e-10, 1e-8

Q = np.linspace(0.006, 0.25, 120)
SUB = 2.07e-6


def _film(angle: float, m: float = 1.5e-6, d: float = 300.0, sig: float = 4.0,
          isld: float = 0.0) -> tuple[Any, Any, Any]:
    rows = [[0, 0, 0, 0], [d, 4e-6, -isld, sig], [0, SUB, 0, 3.0]]
    return rows, [0.0, m, 0.0], [0.0, angle, 0.0]


def test_the_oracle_fixture_records_its_refl1d_commit() -> None:
    assert len(_DOC["refl1d_commit"]) == 40
    assert _DOC["order"] == list(CHANNELS)
    assert len(_CASES) >= 12


@pytest.mark.parametrize("name", sorted(_CASES))
def test_all_four_cross_sections_match_refl1d(name: str) -> None:
    c = _CASES[name]
    ref = np.asarray(c["refl1d"])
    mine = cross_sections(c["q"], c["rows"], c["msld"], c["mangle"])
    assert mine.shape == ref.shape
    for i, ch in enumerate(CHANNELS):
        big = ref[i] > _R_FLOOR
        if big.any():
            rel = np.abs(mine[i][big] / ref[i][big] - 1.0)
            assert rel.max() < _RTOL, f"{name} {ch}: worst relative difference {rel.max():.2e}"
        assert np.abs(mine[i] - ref[i]).max() < _ATOL, f"{name} {ch}"


@pytest.mark.parametrize("name", ["collinear_parallel", "collinear_antiparallel"])
def test_a_collinear_stack_equals_two_scalar_parratt_curves(name: str) -> None:
    c = _CASES[name]
    rows = np.asarray(c["rows"], dtype=float)
    msld = np.asarray(c["msld"]) * np.cos(np.radians(c["mangle"]))
    r = cross_sections(c["q"], rows, c["msld"], c["mangle"])
    for i, s in ((0, 1.0), (3, -1.0)):
        scalar = rows.copy()
        scalar[:, 1] += s * msld
        np.testing.assert_allclose(r[i], parratt_refl(c["q"], scalar), rtol=1e-9, atol=1e-15)
    assert np.abs(r[1]).max() < 1e-20 and np.abs(r[2]).max() < 1e-20


@pytest.mark.parametrize("angle", [10.0, 45.0, 90.0, 137.0, -60.0])
def test_in_plane_magnetisation_gives_equal_flip_curves(angle: float) -> None:
    r = cross_sections(Q, *_film(angle))
    np.testing.assert_allclose(r[1], r[2], rtol=1e-9, atol=1e-18)


def test_a_half_turn_of_every_moment_swaps_the_non_flip_curves() -> None:
    rows, m, a = _film(35.0)
    r = cross_sections(Q, rows, m, a)
    turned = cross_sections(Q, rows, m, [0.0, 35.0 + 180.0, 0.0])
    np.testing.assert_allclose(turned[0], r[3], rtol=1e-9, atol=1e-18)
    np.testing.assert_allclose(turned[3], r[0], rtol=1e-9, atol=1e-18)
    np.testing.assert_allclose(turned[1], r[1], rtol=1e-9, atol=1e-18)


def test_negating_every_angle_changes_nothing() -> None:
    rows = [[0, 0, 0, 0], [200, 4e-6, 0, 3], [150, 3e-6, 0, 3], [0, SUB, 0, 2]]
    m = [0, 1.5e-6, 1.0e-6, 0]
    r = cross_sections(Q, rows, m, [0, 30, 110, 0])
    mirror = cross_sections(Q, rows, m, [0, -30, -110, 0])
    np.testing.assert_allclose(mirror, r, rtol=1e-9, atol=1e-18)
    # ... but flipping the sign of ONE layer's angle is a different stack
    one = cross_sections(Q, rows, m, [0, 30, -110, 0])
    assert np.abs(one[1] - r[1]).max() > 1e-4


@pytest.mark.parametrize("angle", [0.0, 180.0])
def test_a_field_aligned_stack_has_no_spin_flip(angle: float) -> None:
    r = cross_sections(Q, *_film(angle))
    assert np.abs(r[[1, 2]]).max() < 1e-20


@pytest.mark.parametrize("angle", [20.0, 90.0, 160.0])
def test_without_absorption_no_incident_spin_reflects_more_than_all_of_it(angle: float) -> None:
    r = cross_sections(np.linspace(0.002, 0.3, 300), *_film(angle))
    assert np.all(r[0] + r[1] <= 1.0 + 1e-9)
    assert np.all(r[3] + r[2] <= 1.0 + 1e-9)


def test_with_absorption_the_sum_stays_below_one() -> None:
    r = cross_sections(np.linspace(0.002, 0.3, 300), *_film(60.0, isld=2e-7))
    assert np.all(r[0] + r[1] < 1.0) and np.all(r >= 0.0)


def test_below_the_critical_edge_a_non_absorbing_stack_reflects_everything() -> None:
    rows = [[0, 0, 0, 0], [3000, 4e-6, 0, 0], [0, SUB, 0, 0]]
    r = cross_sections([0.003, 0.005], rows, [0, 0.4e-6, 0], [0, 80.0, 0])
    np.testing.assert_allclose(r[0] + r[1], 1.0, atol=1e-9)


def test_a_thick_absorbing_layer_stays_finite_and_decays() -> None:
    rows = [[0, 0, 0, 0], [60000, 3e-6, -1e-5, 2.0], [0, SUB, 0, 0]]
    r = cross_sections(Q, rows, [0, 1e-6, 0], [0, 50.0, 0])
    assert np.all(np.isfinite(r)) and np.all(r >= 0)
    # the substrate is hidden: the same stack with another substrate gives the same curves
    other = cross_sections(Q, [rows[0], rows[1], [0, 6e-6, 0, 0]], [0, 1e-6, 0], [0, 50.0, 0])
    np.testing.assert_allclose(other, r, rtol=1e-6, atol=1e-15)


def test_q_exactly_on_a_critical_edge_is_finite() -> None:
    edge = 2.0 * np.sqrt(4.0 * np.pi * SUB)
    r = cross_sections([edge, edge * 0.999999, edge * 1.000001], *_film(50.0))
    assert np.all(np.isfinite(r))


def test_resolution_smears_a_flip_channel_like_the_others() -> None:
    rows, m, a = _film(55.0)
    q = np.linspace(0.02, 0.2, 25)
    sig = 0.05 * q
    got = cross_sections(q, rows, m, a, resolution=sig)
    off = np.linspace(-SMEAR_SIGMAS, SMEAR_SIGMAS, SMEAR_SAMPLES)
    for k in (0, 7, 24):
        qs = np.maximum(q[k] + sig[k] * off, 1e-6)
        w = np.exp(-0.5 * (off * sig[k] / sig[k]) ** 2)
        sharp = cross_sections(qs, rows, m, a)
        np.testing.assert_allclose(got[:, k], (sharp * w).sum(axis=1) / w.sum(), rtol=1e-12)
    # a scalar dQ/Q is the same thing as sigma = dQ/Q * Q, and zero means no smearing
    np.testing.assert_allclose(cross_sections(q, rows, m, a, resolution=0.05), got, rtol=1e-12)
    np.testing.assert_allclose(cross_sections(q, rows, m, a, resolution=0.0),
                               cross_sections(q, rows, m, a), rtol=0, atol=0)


def test_the_collinear_smeared_curve_equals_the_scalar_engines() -> None:
    rows, m, _ = _film(0.0)
    rows = np.asarray(rows, dtype=float)
    sc = rows.copy()
    sc[:, 1] += np.asarray(m)
    got = cross_sections(Q, rows, m, 0.0, resolution=0.03)
    np.testing.assert_allclose(got[0], parratt_refl(Q, sc, resolution=0.03), rtol=1e-9, atol=1e-15)


def test_scale_and_background_apply_to_a_flip_channel() -> None:
    rows, m, a = _film(70.0)
    plain = cross_sections(Q, rows, m, a)[1]
    got = spin_reflectivity(Q, rows, m, a, "+-", scale=0.8, background=2e-6)
    np.testing.assert_allclose(got, 0.8 * plain + 2e-6, rtol=1e-12)
    smeared = spin_reflectivity(Q, rows, m, a, "-+", scale=0.8, background=2e-6, resolution=0.04)
    np.testing.assert_allclose(smeared, 0.8 * cross_sections(Q, rows, m, a, resolution=0.04)[2]
                               + 2e-6, rtol=1e-12)


@pytest.mark.parametrize("bad", ["q", "rows", "msld", "angle"])
def test_non_finite_input_is_refused(bad: str) -> None:
    rows, m, a = _film(30.0)
    q: Any = Q.copy()
    {"q": lambda: q.__setitem__(3, np.nan), "rows": lambda: rows[1].__setitem__(1, np.inf),
     "msld": lambda: m.__setitem__(1, np.nan), "angle": lambda: a.__setitem__(1, np.inf)}[bad]()
    with pytest.raises(ValueError, match="finite"):
        cross_sections(q, rows, m, a)


def test_a_magnetic_incident_medium_and_a_single_layer_are_refused() -> None:
    rows, m, a = _film(30.0)
    with pytest.raises(ValueError, match="incident medium"):
        cross_sections(Q, rows, [1e-6, 1e-6, 0.0], a)
    with pytest.raises(ValueError, match="at least 2"):
        cross_sections(Q, rows[:1], m[:1], a[:1])
    with pytest.raises(ValueError, match="channel"):
        spin_reflectivity(Q, rows, m, a, "xx")
