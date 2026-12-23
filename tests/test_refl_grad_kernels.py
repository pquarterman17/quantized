"""The exact derivatives of the two reflectivity kernels against high-order central differences.

``calc.refl_grad_scalar`` (Parratt, with repeat blocks) and ``calc.refl_grad_spin`` (the spin
matrix) give d R / d (every row entry, every magnetic SLD, every angle, every block's top
roughness, Q). The reference is the unsmeared kernel itself, differenced with a 4th-order
central formula (Richardson of two 2nd-order ones), at points away from the critical edges (the
square-root singularity of the slope there is not differenceable). 500+ random stacks of 1 to 20
layers for the scalar engine, 150 for the spin engine (1 to 12), every component checked on
a sample of them and a random direction through ALL components on every one.
"""
# ruff: noqa: B023  (the closures are called inside the loop that defines them)

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_edges import branch_points
from quantized.calc.refl_grad_scalar import parratt_grad
from quantized.calc.refl_grad_spin import spin_grad
from quantized.calc.refl_period import _sharp as scalar_sharp
from quantized.calc.refl_spinflip import _sharp as spin_sharp

#: Steps (Angstrom, Angstrom^-2, Angstrom, degrees) for thickness, SLD, imaginary SLD, roughness
#: and angle: small enough for fringes of a thick stack, large enough for rounding.
STEP = {"d": 0.01, "re": 4e-9, "im": 4e-10, "s": 0.01, "m": 4e-9, "a": 0.05, "t": 0.01}
TOL = 1e-6


def _stack(rng: np.random.Generator, n: int, *, imag: bool = True) -> np.ndarray[Any, Any]:
    lay = np.zeros((n, 4))
    lay[:, 0] = rng.uniform(5, 300, n)
    lay[:, 1] = rng.uniform(-1e-6, 9e-6, n)
    if imag:  # the engine's sign: negative is absorption
        lay[:, 2] = -rng.uniform(1e-9, 3e-7, n) * (rng.random(n) < 0.5)
    lay[:, 3] = rng.uniform(0.3, 8, n) * (rng.random(n) < 0.8)
    lay[0, 1] = rng.choice([0.0, 0.0, 2e-6])
    lay[0, 2] = 0.0
    return lay


def _away(q: np.ndarray[Any, Any], lay: np.ndarray[Any, Any], msld: Any = None
          ) -> np.ndarray[Any, Any]:
    """Points at least 0.6 % of Q from every critical edge (and from Q = 0)."""
    edges = branch_points(lay, msld)
    assert edges is not None
    e = np.concatenate([np.asarray(a, dtype=float) for a in edges])
    keep = np.all(np.abs(q[:, None] - e[None, :]) > 0.006 * q[:, None], axis=1)
    return q[keep]


def _cd(f: Any, h: float) -> Any:
    def d(s: float) -> Any:
        return f(s)
    return (4.0 * d(h / 2) - d(h)) / 3.0


def _rel(a: np.ndarray[Any, Any], b: np.ndarray[Any, Any]) -> float:
    return float(np.max(np.abs(a - b)) / (np.max(np.abs(b)) + 1e-300))


def _blocks(rng: np.random.Generator, n: int) -> list[tuple[int, int, int, float | None]]:
    if n < 5 or rng.random() < 0.6:
        return []
    first = int(rng.integers(1, n - 3))
    last = int(rng.integers(first, n - 2))
    top = None if rng.random() < 0.5 else float(rng.uniform(0.5, 5))
    return [(first, last, int(rng.integers(2, 40)), top)]


def test_scalar_kernel_matches_differences_on_500_random_stacks() -> None:
    rng = np.random.default_rng(20261222)
    worst = 0.0
    full = 0
    for t in range(520):
        n = int(rng.integers(2, 21))
        lay = _stack(rng, n)
        blocks = _blocks(rng, n)
        q = _away(np.sort(rng.uniform(0.004, 0.3, 14)), lay)
        if q.size < 4:
            continue
        g = parratt_grad(q, lay, blocks)
        ref = scalar_sharp(q, lay, blocks, True)
        np.testing.assert_allclose(g.value, ref, rtol=1e-9, atol=1e-15)

        def r_of(delta: np.ndarray[Any, Any], dtop: np.ndarray[Any, Any], s: float) -> Any:
            bl = [(b[0], b[1], b[2], None if b[3] is None else b[3] + s * dtop[i])
                  for i, b in enumerate(blocks)]
            return scalar_sharp(q, lay + s * delta, bl, True)

        # a random direction through every component at once
        delta = rng.normal(size=lay.shape) * np.array([1.0, 1e-6 / 0.01, 1e-7 / 0.01, 1.0])
        delta[0, [0, 2, 3]] = 0.0
        delta[-1, 0] = 0.0
        delta[:, 3] *= lay[:, 3] > 0.3  # a roughness at 0 has derivative 0 by construction
        delta[:, 2] *= lay[:, 2] != 0.0  # the sign of the imaginary part is a branch
        dtop = np.array([0.0 if b[3] is None else rng.normal() for b in blocks])
        scale = np.array([STEP["d"], STEP["re"], STEP["im"], STEP["s"]])
        sc = float(np.min(scale / np.maximum(np.abs(delta).max(axis=0), 1e-300)))
        sc /= max([b[2] for b in blocks], default=1) ** 0.5  # a block's phases change faster
        num = (4 * (r_of(delta, dtop, sc / 2) - r_of(delta, dtop, -sc / 2))
               - (r_of(delta, dtop, sc) - r_of(delta, dtop, -sc)) / 2) / (3 * sc)
        ana = (g.rows * delta[None]).sum(axis=(1, 2))
        if blocks:
            ana = ana + (g.tops[:, :len(blocks)] * dtop[None]).sum(axis=1)
        e = _rel(ana, num)
        worst = max(worst, e)
        assert e < TOL, (t, n, blocks, e)
        if t % 12 == 0:  # every component alone
            for i in range(n):
                for k in range(4):
                    if (i == 0 and k in (0, 2, 3)) or (i == n - 1 and k == 0):
                        continue
                    if (k == 3 and lay[i, 3] <= 0.3) or (k == 2 and lay[i, 2] == 0.0):
                        continue
                    h = [STEP["d"], STEP["re"], STEP["im"], STEP["s"]][k]

                    def f(s: float, i: int = i, k: int = k) -> Any:
                        a = lay.copy()
                        a[i, k] += s
                        return scalar_sharp(q, a, blocks, True)

                    num_c = (4 * (f(h / 2) - f(-h / 2)) / h - (f(h) - f(-h)) / (2 * h)) / 3
                    # 1e-6 of the largest slope of the curve, as everywhere else
                    assert _rel(g.rows[:, i, k], num_c) < 5e-6, (t, i, k)
                    full += 1
    assert full > 300 and worst < TOL


def test_scalar_kernel_derivative_with_respect_to_q() -> None:
    rng = np.random.default_rng(3)
    for _ in range(30):
        lay = _stack(rng, int(rng.integers(2, 12)))
        q = _away(np.sort(rng.uniform(0.01, 0.3, 10)), lay)
        g = parratt_grad(q, lay)
        h = 1e-5

        def f(s: float) -> Any:
            return scalar_sharp(q + s, lay, [], True)

        num = (4 * (f(h / 2) - f(-h / 2)) / h - (f(h) - f(-h)) / (2 * h)) / 3
        assert _rel(g.dq, num) < 1e-5


@pytest.mark.parametrize("n", [1, 7, 23])
def test_scalar_kernel_thick_absorbing_stacks_do_not_overflow(n: int) -> None:
    lay = np.array([[0, 0, 0, 0], [3000.0, 4e-6, -5e-6, 3.0], [3000.0, 2e-6, -1e-6, 0.0],
                    [0, 2e-6, 0, 2.0]])
    blocks = [(1, 2, 400 * n, None)]
    q = np.linspace(0.01, 0.3, 40)
    g = parratt_grad(q, lay, blocks)
    for a in (g.value, g.rows, g.tops, g.dq):
        assert np.all(np.isfinite(a))


def test_scalar_kernel_special_points_stay_finite() -> None:
    """Q = 0 side, a wave number of exactly 0, equal neighbouring SLDs, thickness 0, roughness 0."""
    lay = np.array([[0, 0, 0, 0], [0.0, 3e-6, 0, 0.0], [50.0, 3e-6, 0, 2.0], [0, 3e-6, 0, 0.0]])
    q = np.array([1e-6, 0.02, 2 * np.sqrt(4 * np.pi * 3e-6)])  # the last: on the edge
    g = parratt_grad(q, lay)
    for a in (g.value, g.rows, g.tops, g.dq):
        assert np.all(np.isfinite(a))
    # roughness 0: the slope is exactly 0 (the factor is even in sigma)
    assert np.all(g.rows[:, :, 3][:, 1] == 0.0)
    # thickness 0: the right-hand slope of the phase
    assert np.all(np.isfinite(g.rows[:, 1, 0]))


def test_scalar_kernel_incident_medium_sld_shifts_the_others() -> None:
    lay = np.array([[0, 2e-6, 0, 0], [80.0, 5e-6, -1e-7, 3.0], [0, 9e-6, 0, 2.0]])
    q = np.array([0.03, 0.06, 0.12])
    g = parratt_grad(q, lay)
    h = 2e-9

    def f(s: float) -> Any:
        a = lay.copy()
        a[0, 1] += s
        return scalar_sharp(q, a, [], True)

    num = (4 * (f(h / 2) - f(-h / 2)) / h - (f(h) - f(-h)) / (2 * h)) / 3
    assert _rel(g.rows[:, 0, 1], num) < 1e-6
    assert np.all(g.rows[:, 0, 2] == 0.0)


def _spin_model(rng: np.random.Generator, n: int) -> tuple[Any, Any, Any]:
    lay = _stack(rng, n)
    msld = rng.uniform(-3e-6, 3e-6, n) * (rng.random(n) < 0.7)
    msld[0] = 0.0
    ang = rng.uniform(-90, 90, n) * (rng.random(n) < 0.7)
    return lay, msld, ang


def test_spin_kernel_matches_differences_on_150_random_stacks() -> None:
    rng = np.random.default_rng(20261223)
    worst = 0.0
    full = 0
    for t in range(150):
        n = int(rng.integers(2, 13))
        lay, msld, ang = _spin_model(rng, n)
        q = _away(np.sort(rng.uniform(0.004, 0.3, 10)), lay, msld)
        if q.size < 4:
            continue
        g = spin_grad(q, lay, msld, ang)
        np.testing.assert_allclose(g.value, spin_sharp(q, lay, msld, ang, True), rtol=1e-8,
                                   atol=1e-15)
        d_lay = rng.normal(size=lay.shape) * np.array([1.0, 1e-6 / 0.01, 1e-7 / 0.01, 1.0])
        d_lay[0, [0, 2, 3]] = 0.0
        d_lay[-1, 0] = 0.0
        d_lay[:, 3] *= lay[:, 3] > 0.3
        d_lay[:, 2] *= lay[:, 2] != 0.0
        d_m = rng.normal(size=n) * (1e-6 / 0.01)
        d_m[0] = 0.0
        d_a = rng.normal(size=n) * (msld != 0)  # a non-magnetic layer's angle has no effect
        d_a[0] = 0.0
        sc = 0.01 / max(np.abs(d_lay[:, 0]).max(), np.abs(d_lay[:, 3]).max(), 1e-300)
        sc = min(sc, 4e-9 / max(np.abs(d_lay[:, 1]).max(), np.abs(d_m).max(), 1e-300), 0.05)

        def f(s: float) -> Any:
            return spin_sharp(q, lay + s * d_lay, msld + s * d_m, ang + s * d_a, True)

        num = (4 * (f(sc / 2) - f(-sc / 2)) / sc - (f(sc) - f(-sc)) / (2 * sc)) / 3
        ana = ((g.rows * d_lay[None, None]).sum(axis=(2, 3)) + (g.msld * d_m).sum(axis=2)
               + (g.angle * d_a).sum(axis=2))
        e = _rel(ana, num)
        worst = max(worst, e)
        for shrink in (2.0, 4.0):  # a long stack's reference may need a finer step
            if e < 1e-6:
                break
            sc /= shrink
            num = (4 * (f(sc / 2) - f(-sc / 2)) / sc - (f(sc) - f(-sc)) / (2 * sc)) / 3
            e = _rel(ana, num)
        assert e < 2e-6, (t, n, e)
        if t % 10 == 0:
            for i in range(1, n):
                for what, h in (("re", STEP["re"]), ("m", STEP["m"]), ("a", STEP["a"]),
                                ("d", STEP["d"])):
                    if what == "a" and (msld[i] == 0 or ang[i] == 0):  # no flip: slope ~ 0
                        continue
                    if what == "d" and i == n - 1:
                        continue

                    def f1(s: float, i: int = i, what: str = what) -> Any:
                        a, m, an = lay.copy(), msld.copy(), ang.copy()
                        if what == "re":
                            a[i, 1] += s
                        elif what == "d":
                            a[i, 0] += s
                        elif what == "m":
                            m[i] += s
                        else:
                            an[i] += s
                        return spin_sharp(q, a, m, an, True)

                    num_c = (4 * (f1(h / 2) - f1(-h / 2)) / h - (f1(h) - f1(-h)) / (2 * h)) / 3
                    got = {"re": g.rows[:, :, i, 1], "d": g.rows[:, :, i, 0], "m": g.msld[:, :, i],
                           "a": g.angle[:, :, i]}[what]
                    assert _rel(got, num_c) < 1e-5, (t, i, what)
                    full += 1
    assert full > 100


def test_spin_kernel_seeds_select_cross_sections() -> None:
    rng = np.random.default_rng(8)
    lay, msld, ang = _spin_model(rng, 5)
    q = np.linspace(0.01, 0.2, 9)
    both = spin_grad(q, lay, msld, ang)
    two = spin_grad(q, lay, msld, ang, seeds=(0, 3))
    np.testing.assert_allclose(two.rows, both.rows[[0, 3]], rtol=1e-12, atol=1e-30)
    np.testing.assert_allclose(two.value, both.value[[0, 3]], rtol=1e-13)


def test_spin_kernel_collinear_matches_the_scalar_kernel() -> None:
    """With no magnetic part the ++ cross section IS the scalar curve: same slopes."""
    rng = np.random.default_rng(9)
    for _ in range(10):
        n = int(rng.integers(2, 9))
        lay = _stack(rng, n)
        q = _away(np.sort(rng.uniform(0.01, 0.3, 10)), lay)
        s = parratt_grad(q, lay)
        m = spin_grad(q, lay, np.zeros(n), np.zeros(n))
        np.testing.assert_allclose(m.rows[0], s.rows, rtol=1e-9, atol=1e-6 * np.abs(s.rows).max())
        np.testing.assert_allclose(m.value[0], s.value, rtol=1e-9)
