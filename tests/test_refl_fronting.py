"""Q is measured in the incident medium: the wave number of layer j is
``kz_j^2 = Q^2/4 - 4 pi (rho_j - rho_0)``.

Found 2026-12-22: ``calc.reflectivity`` (and the polarised engine, and the port's MATLAB
original) used the absolute SLD. A solid-liquid cell or a beam through the substrate (Si /
film / D2O, at Q = 0.008) gave R = 0.09 where the film sits under its critical edge and the
curve must be 1; random stacks gave R up to 2600. refl1d's rule (``reflectivity.cc``:
``kz_sq = kz*kz + pi4*rho[next]``) is the oracle, frozen in ``golden/refl_fronting_refl1d.json``
by ``tools/freeze_refl_fronting_fixture.py``. The absorption of the incident medium is ignored,
as there.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from numpy.typing import NDArray

from quantized.calc.refl_edges import branch_points
from quantized.calc.refl_period import parratt_blocks
from quantized.calc.refl_smear import smear_linear
from quantized.calc.refl_spinflip import cross_sections
from quantized.calc.reflectivity import parratt_refl

DOC = json.loads((Path(__file__).parent / "golden" / "refl_fronting_refl1d.json")
                 .read_text(encoding="utf-8"))
CASES: dict[str, dict[str, Any]] = DOC["cases"]


def _rows(lay: list[list[float]]) -> NDArray[np.float64]:
    """Engine rows [d, sld, isld (negative = absorption), roughness] in A^-2."""
    return np.array([[d, rho * 1e-6, -irho * 1e-6, sig] for d, rho, irho, sig, *_ in lay])


def _close(got: NDArray[np.float64], want: Any, rtol: float, atol: float = 1e-12) -> None:
    np.testing.assert_allclose(got, np.asarray(want), rtol=rtol, atol=atol)


def test_the_oracle_fixture_records_its_refl1d_commit() -> None:
    assert len(DOC["refl1d_commit"]) == 40 and len(CASES) >= 8


@pytest.mark.parametrize("name", [k for k, c in CASES.items() if c["kind"] == "scalar"])
def test_scalar_curves_equal_refl1d(name: str) -> None:
    c = CASES[name]
    q = np.asarray(c["q"])
    _close(parratt_refl(q, _rows(c["layers"])), c["refl1d"], rtol=1e-9)


@pytest.mark.parametrize("name", [k for k, c in CASES.items() if c["kind"] == "scalar"
                                  and "smeared" in c])
def test_the_smeared_curve_equals_refl1ds_convolution(name: str) -> None:
    """refl1d's own way of averaging (a line through the sharp curve, a Gaussian cut at
    exp(-6.9)) on the same nodes: the same number. The app's default average is the converged
    integral instead (``calc.refl_quad``), judged in test_refl_quad.py."""
    c = CASES[name]
    q = np.asarray(c["q"])
    xi = np.linspace(c["xi_min"], c["xi_max"], c["nxi"])
    got = smear_linear(xi, parratt_refl(xi, _rows(c["layers"])), q, c["frac"] * q)
    _close(got, c["smeared"], rtol=1e-9)
    sharp = parratt_refl(q, _rows(c["layers"]), resolution=c["frac"])
    assert float(np.max(np.abs(sharp / np.asarray(c["smeared"]) - 1.0))) < 5e-3


@pytest.mark.parametrize("name", [k for k, c in CASES.items() if c["kind"] == "spin"])
def test_the_four_cross_sections_equal_refl1d(name: str) -> None:
    c = CASES[name]
    lay = np.asarray(c["layers"], dtype=float)
    got = cross_sections(np.asarray(c["q"]), _rows(c["layers"]), lay[:, 4] * 1e-6, lay[:, 5])
    _close(got, c["refl1d"], rtol=1e-6, atol=1e-9)


def test_repeat_blocks_equal_refl1d() -> None:
    c = CASES["Si_repeat"]
    blocks = [(1, c["period"], c["count"], None)]
    got = parratt_blocks(np.asarray(c["q"]), _rows(c["layers"]), blocks)
    _close(got, c["refl1d"], rtol=1e-9)


def test_a_film_under_its_critical_edge_reflects_totally() -> None:
    """The example that found it: Si / 300 A film (4e-6) / D2O (6.36e-6) at Q = 0.008."""
    rows = np.array([[0, 2.07e-6, 0, 0], [300, 4e-6, 0, 0], [0, 6.36e-6, 0, 0]])
    assert float(parratt_refl(np.array([0.008]), rows)[0]) == pytest.approx(1.0, abs=1e-9)
    spin = cross_sections(np.array([0.008]), rows, np.zeros(3), np.zeros(3))
    assert float(spin[0, 0]) == pytest.approx(1.0, abs=1e-9)


@pytest.mark.parametrize("shift", [-3.0e-6, 2.07e-6, 6.36e-6])
def test_adding_one_sld_to_every_row_changes_nothing(shift: float) -> None:
    """Only differences of SLD count: the physics invariance the old rule broke."""
    rng = np.random.default_rng(5)
    rows = np.array([[0, 0.5e-6, 0, 0]]
                    + [[rng.uniform(30, 300), rng.uniform(-1e-6, 8e-6), -1e-8, rng.uniform(0, 6)]
                       for _ in range(3)] + [[0, 2.07e-6, 0, 3.0]])
    q = np.linspace(0.005, 0.15, 40)
    moved = rows.copy()
    moved[:, 1] += shift
    np.testing.assert_allclose(parratt_refl(q, moved), parratt_refl(q, rows), rtol=1e-9, atol=1e-14)
    m, a = np.array([0.0, 1e-6, -2e-6, 1e-6, 0.0]), np.array([0.0, 30, 100, 0, 0])
    np.testing.assert_allclose(cross_sections(q, moved, m, a), cross_sections(q, rows, m, a),
                               rtol=1e-8, atol=1e-13)
    blocks = [(1, 2, 3, None)]
    np.testing.assert_allclose(parratt_blocks(q, moved, blocks), parratt_blocks(q, rows, blocks),
                               rtol=1e-9, atol=1e-14)


def test_the_absorption_of_the_incident_medium_is_ignored_like_refl1d() -> None:
    rows = np.array([[0, 2.07e-6, 0, 0], [200, 4e-6, 0, 3], [0, 0.5e-6, 0, 2]])
    absorbing = rows.copy()
    absorbing[0, 2] = -1e-7
    q = np.linspace(0.01, 0.2, 30)
    np.testing.assert_array_equal(parratt_refl(q, absorbing), parratt_refl(q, rows))


def test_an_incident_sld_of_zero_changes_no_bit() -> None:
    rows = np.array([[0, 0, 0, 0], [200, 4e-6, -1e-8, 3], [0, 2.07e-6, 0, 2]])
    q = np.linspace(0.01, 0.2, 30)
    shifted = rows.copy()
    shifted[0, 1] = -0.0
    np.testing.assert_array_equal(parratt_refl(q, shifted), parratt_refl(q, rows))


def test_critical_edges_are_measured_from_the_incident_medium() -> None:
    rows = np.array([[0, 2.07e-6, 0, 0], [300, 4e-6, 0, 3], [0, 6.36e-6, 0, 2]])
    main, weak = branch_points(rows) or ([], [])
    want = 2.0 * np.sqrt(4.0 * np.pi * (6.36e-6 - 2.07e-6))
    assert any(abs(float(e) - want) < 1e-12 for e in main)  # the substrate
    assert any(abs(float(e) - 2.0 * np.sqrt(4.0 * np.pi * (4e-6 - 2.07e-6))) < 1e-12
               for e in weak)
    below = np.array([[0, 6.36e-6, 0, 0], [0, 2.07e-6, 0, 0]])
    assert branch_points(below) == (pytest.approx([0.0]), pytest.approx([]))  # no edge at all
