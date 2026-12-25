"""XRD audit regressions, each checked against a computation independent of the code."""

from __future__ import annotations

import math
from itertools import product

import pytest

from quantized.calc.pawley import pawley_refine
from quantized.calc.plane_spacings import plane_spacings
from quantized.calc.rsm import rsm_strain

# Sapphire, hexagonal axes (Angstrom).
_A, _C = 4.7589, 12.991


def _hex_inv_d2(h: int, k: int, ll: int) -> float:
    return 4.0 / 3.0 * (h * h + h * k + k * k) / _A**2 + ll * ll / _C**2


def _sapphire(max_hkl: int, centering: str) -> dict[tuple[int, int, int], int]:
    r = plane_spacings(_A, c=_C, gamma=120.0, max_hkl=max_hkl, centering=centering)
    return {tuple(h): m for h, m in zip(r["hkl"], r["multiplicity"], strict=True)}


def test_r_centering_is_the_obverse_setting() -> None:
    # International Tables Vol. A: obverse is -h+k+l = 3n. Corundum's indexed
    # lines are (012), (104), (110) (ICDD 46-1212), never (102) or (014).
    got = _sapphire(5, "R")
    assert {(0, 1, 2), (1, 0, 4), (1, 1, 0)} <= set(got)
    assert not {(1, 0, 2), (0, 1, 4)} & set(got)


def _form_multiplicity(h: int, k: int, ll: int) -> int:
    """Powder multiplicity of the 6/mmm form {hk.l}, h >= k >= 0, l >= 0
    (Cullity & Stock, Appendix 9)."""
    if h == 0:
        return 2  # {00.l}
    in_plane = 6 if k in (0, h) else 12
    return in_plane if ll == 0 else 2 * in_plane


@pytest.mark.parametrize("max_hkl", [3, 5, 8])
def test_hexagonal_multiplicity_counts_every_equivalent_plane(max_hkl: int) -> None:
    # Every row: the sum over the forms sharing its d that reach into the box.
    # (A form {hk.l} has a member in the box iff h and l are <= max_hkl.)
    got = _sapphire(max_hkl, "P")
    for hkl, mult in got.items():
        target = _hex_inv_d2(*hkl)
        expected = sum(
            _form_multiplicity(h, k, ll)
            for h in range(max_hkl + 1)
            for k in range(h + 1)
            for ll in range(max_hkl + 1)
            if math.isclose(_hex_inv_d2(h, k, ll), target, rel_tol=1e-10)
        )
        assert mult == expected, hkl


def test_r_cell_multiplicity_matches_a_brute_force_count() -> None:
    # Reachable Cu K-alpha rows, where no coincident form lies outside the box.
    got = _sapphire(5, "R")
    for hkl, mult in got.items():
        target = _hex_inv_d2(*hkl)
        if math.sqrt(target) * 1.5406 / 2 > 1:
            continue
        brute = sum(
            1
            for h, k, ll in product(range(-20, 21), repeat=3)
            if (-h + k + ll) % 3 == 0
            and math.isclose(_hex_inv_d2(h, k, ll), target, rel_tol=1e-10)
        )
        assert mult == brute, hkl


def test_pawley_labels_an_r_cell_in_the_obverse_setting() -> None:
    tt = [20.0 + 0.02 * i for i in range(1001)]
    r = pawley_refine(
        tt, [10.0] * len(tt),
        {"a": _A, "b": _A, "c": _C, "gamma": 120.0, "symmetry": "R", "tie": "ab"},
        max_two_theta=40.0, refine_cell=False,
    )
    # Lattice absences only (no c-glide), so (003) and (101) are listed too.
    assert [p["hkl"] for p in r["peaks"]][:4] == [[0, 0, 3], [1, 0, 1], [0, 1, 2], [1, 0, 4]]


@pytest.mark.parametrize("released", [0.0, 0.25, 0.5, 0.9, 1.0])
def test_relaxation_is_defined_on_lattice_parameters(released: float) -> None:
    # Cubic (h0l) with a large mismatch: R = (a_par - a_sub)/(a_bulk - a_sub).
    h, ll = 1.0, 3.0
    a_sub, a_bulk = 3.905, 4.20
    a_par = a_sub + released * (a_bulk - a_sub)

    def q(a_in: float, a_out: float) -> tuple[float, float]:
        return 2 * math.pi * h / a_in, 2 * math.pi * ll / a_out

    r = rsm_strain(q(a_sub, a_sub), q(a_par, 4.1), bulk=q(a_bulk, a_bulk))
    assert r["relaxation"] == pytest.approx(released, abs=1e-12)


@pytest.mark.parametrize("bulk", [(0.0, 3.8), (0.0, 0.0), (0.02, 3.8)])
def test_relaxation_refuses_a_bulk_position_on_the_surface_normal(
    bulk: tuple[float, float],
) -> None:
    r = rsm_strain((0.5, 4.0), (0.48, 3.9), bulk=bulk)
    assert math.isnan(r["relaxation"])
    assert any(w.startswith("relaxation:") for w in r["warnings"])


@pytest.mark.parametrize("scale", [1e-200, 1e-158, 1.0, 1e155, 1e200])
def test_relaxation_does_not_depend_on_the_q_unit(scale: float) -> None:
    # R is a ratio; from the lattice definition with a ~ 1/Qx it is
    # (1/0.48 - 1/0.5) / (1/0.45 - 1/0.5) = 3/8 whatever unit Q is in.
    def q(qx: float, qz: float) -> tuple[float, float]:
        return qx * scale, qz * scale

    r = rsm_strain(q(0.5, 4.0), q(0.48, 3.9), bulk=q(0.45, 3.8))
    assert r["relaxation"] == pytest.approx(0.375, rel=1e-12)


def test_relaxation_is_computed_just_off_the_near_normal_limit() -> None:
    # tan(0.5 deg) * 3.8 = 0.03316: Qx = 0.04 (0.6 deg) is above it, the 0.02
    # (0.3 deg) of the refusal cases below. a ~ 1/Qx gives the expected value.
    r = rsm_strain((0.5, 4.0), (0.48, 3.9), bulk=(0.04, 3.8))
    expected = (1 / 0.48 - 1 / 0.5) / (1 / 0.04 - 1 / 0.5)
    assert r["relaxation"] == pytest.approx(expected, rel=1e-12)
    assert not any(w.startswith("relaxation:") for w in r["warnings"])


@pytest.mark.parametrize("max_hkl", [1, 3, 5])
@pytest.mark.parametrize("centering", ["P", "R"])
def test_hexagonal_multiplicity_in_the_gamma_60_setting(max_hkl: int, centering: str) -> None:
    # Same lattice family with 60 deg between a and b: 1/d^2 goes as h2 - hk + k2.
    def inv_d2(h: int, k: int, ll: int) -> float:
        return 4.0 / 3.0 * (h * h - h * k + k * k) / _A**2 + ll * ll / _C**2

    r = plane_spacings(_A, c=_C, gamma=60.0, max_hkl=max_hkl, centering=centering)
    wide = range(-3 * max_hkl, 3 * max_hkl + 1)
    for hkl, d, mult in zip(r["hkl"], r["d"], r["multiplicity"], strict=True):
        target = inv_d2(*hkl)
        assert d == pytest.approx(1 / math.sqrt(target), rel=1e-9)
        # The label stays inside the requested range.
        assert max(map(abs, hkl)) <= max_hkl
        # A form that only shares d and lies wholly outside the box is not
        # counted, so expect the planes of the forms that reach into it.
        same_d = [
            (h, k, ll)
            for h, k, ll in product(wide, repeat=3)
            if (centering == "P" or (-h + k + ll) % 3 == 0)
            and math.isclose(inv_d2(h, k, ll), target, rel_tol=1e-10)
        ]

        def form(p: tuple[int, int, int]) -> tuple[list[int], int]:
            h, k, ll = p
            return sorted((abs(h), abs(k), abs(h - k))), abs(ll)

        inside = [form(p) for p in same_d if max(map(abs, p)) <= max_hkl]
        assert mult == sum(1 for p in same_d if form(p) in inside), hkl
