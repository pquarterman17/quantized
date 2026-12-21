"""The reflectivity engine against refl1d's own saved model (realdata).

``nbau_pnr`` is a refl1d fit of Nb/Au on Si, polarized, back-to-front table
(substrate row first, air last; ``interface`` is the roughness below a row).
Its ``theory`` column is NOT one stack: refl1d mixed two incoherently, the
magnetic stack (``-0-slabs``) and the bare substrate (``-1-slabs``), about 8 %
of the latter. This test rebuilds that mix with the app's engine and checks it
against the theory column of both spin states (.datA is --, .datD is ++).
Copied numbers from the 2026-12 reflfit check: median |ratio - 1| 0.5 % (--)
and 0.2 % (++), chi2 within 5 % of refl1d's own.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.calc.reflectivity import parratt_refl

pytestmark = pytest.mark.realdata


def _air_first(slabs: np.ndarray, sign: int) -> np.ndarray:
    rho = slabs[:, 2] + (sign * slabs[:, 4] if slabs.shape[1] > 4 else 0.0)
    return np.c_[slabs[::-1, 0], rho[::-1] * 1e-6, -slabs[::-1, 3] * 1e-6, slabs[::-1, 1]]


@pytest.mark.parametrize(("ext", "sign", "tol"), [(".datA", -1, 0.01), (".datD", 1, 0.006)])
def test_mixed_stacks_reproduce_refl1d_theory(
    corpus_dir: Path, ext: str, sign: int, tol: float
) -> None:
    d = corpus_dir / "ncnr" / "reflectometry" / "PNR_SC_NSF"
    q, dq, _r, _dr, theory = np.loadtxt(d / f"nbau_pnr-refl{ext}", comments="#", unpack=True)[:5]
    s0 = np.loadtxt(d / "nbau_pnr-0-slabs.dat", comments="#")
    s1 = np.loadtxt(d / "nbau_pnr-1-slabs.dat", comments="#")
    r0 = parratt_refl(q, _air_first(s0, sign), resolution=dq)
    r1 = parratt_refl(q, _air_first(s1, 0), resolution=dq)
    inten = 1.00531441992001
    y = theory / inten
    x = r1 - r0
    f = float(np.sum(x * (y - r0)) / np.sum(x * x))
    assert 0.06 < f < 0.10  # the bare-substrate share refl1d used
    model = ((1 - f) * r0 + f * r1) * inten
    assert np.median(np.abs(model / theory - 1)) < tol
    # one coherent stack cannot do it: it misses the 7 % loss above the edge
    single = parratt_refl(q, _air_first(s0, sign), resolution=dq) * inten
    assert np.median(np.abs(single / theory - 1)) > 5 * tol
