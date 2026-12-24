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


def _hex_inv_d2(h: int, k: int, l: int) -> float:
    return 4.0 / 3.0 * (h * h + h * k + k * k) / _A**2 + l * l / _C**2


def _sapphire(max_hkl: int, centering: str) -> dict[tuple[int, int, int], int]:
    r = plane_spacings(_A, c=_C, gamma=120.0, max_hkl=max_hkl, centering=centering)
    return {tuple(h): m for h, m in zip(r["hkl"], r["multiplicity"], strict=True)}


def test_r_centering_is_the_obverse_setting() -> None:
    # International Tables Vol. A: obverse is -h+k+l = 3n. Corundum's indexed
    # lines are (012), (104), (110) (ICDD 46-1212), never (102) or (014).
    got = _sapphire(5, "R")
    assert {(0, 1, 2), (1, 0, 4), (1, 1, 0)} <= set(got)
    assert not {(1, 0, 2), (0, 1, 4)} & set(got)


@pytest.mark.parametrize("centering", ["P", "R"])
def test_hexagonal_multiplicity_counts_equivalents_outside_the_box(centering: str) -> None:
    # Brute force over a box far larger than any index of the families checked.
    def brute(hkl: tuple[int, int, int]) -> int:
        target = _hex_inv_d2(*hkl)
        return sum(
            1
            for h, k, l in product(range(-20, 21), repeat=3)
            if math.isclose(_hex_inv_d2(h, k, l), target, rel_tol=1e-10)
            and (centering == "P" or (-h + k + l) % 3 == 0)
        )

    got = _sapphire(5, centering)
    reachable = [h for h in got if math.sqrt(_hex_inv_d2(*h)) * 1.5406 / 2 <= 1]
    for hkl in reachable:
        assert got[hkl] == brute(hkl), hkl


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
    h, l = 1.0, 3.0
    a_sub, a_bulk = 3.905, 4.20
    a_par = a_sub + released * (a_bulk - a_sub)

    def q(a_in: float, a_out: float) -> tuple[float, float]:
        return 2 * math.pi * h / a_in, 2 * math.pi * l / a_out

    r = rsm_strain(q(a_sub, a_sub), q(a_par, 4.1), bulk=q(a_bulk, a_bulk))
    assert r["relaxation"] == pytest.approx(released, abs=1e-12)


def test_relaxation_refuses_a_bulk_position_on_the_surface_normal() -> None:
    r = rsm_strain((0.5, 4.0), (0.48, 3.9), bulk=(0.0, 3.8))
    assert math.isnan(r["relaxation"])
