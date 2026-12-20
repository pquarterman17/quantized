"""Simulated AFM force curves with known answers, for the force-curve tests and
the verification sweep. Not a test module.

Geometry: ``q = p - p0`` is how far the base has travelled past the point where
the tip just touches an undeflected lever. Hard contact keeps the tip on the
surface, so the deflection ``d`` equals ``q`` (slope 1, separation 0). A soft
(Hertz) sample is indented by ``ind = q - d`` with ``k d = A ind**1.5 - Fa``.
Adhesion ``Fa`` holds the tip until ``q = -Fa/k`` and then the lever snaps free.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import brentq


@dataclass
class Sim:
    z: np.ndarray  # nm, time order (approach then retract), Z grows toward the sample
    v: np.ndarray  # deflection, V
    n_app: int
    truth: dict[str, float]

    @property
    def approach(self) -> tuple[np.ndarray, np.ndarray]:
        return self.z[: self.n_app], self.v[: self.n_app]

    @property
    def retract(self) -> tuple[np.ndarray, np.ndarray]:
        return self.z[self.n_app :], self.v[self.n_app :]


def _hertz_delta(q: float, k: float, a: float, fa: float) -> float:
    """Deflection of a lever in contact with a Hertz+DMT sample at base travel q."""
    g = lambda ind: a * ind**1.5 + k * ind - fa - k * q  # noqa: E731
    hi = max(1.0, abs(q) * 2 + 10)
    while g(hi) < 0:
        hi *= 2
    ind = brentq(g, 0.0, hi) if g(0.0) <= 0 else 0.0
    return q - ind


def simulate(
    *,
    k: float = 1.0,
    sens: float = 50.0,
    fa: float = 5.0,
    noise_nm: float = 0.1,
    tilt_nm_per_um: float = 0.0,
    wave_nm: float = 0.0,
    wave_period_nm: float = 180.0,
    soft_a: float | None = None,  # Hertz prefactor A (nN/nm^1.5); None = hard
    snap_in: bool = False,
    load_nn: float = 20.0,
    n: int = 600,
    seed: int = 0,
    approach_only: bool = False,
    offset_nm: float = 3.0,
    z0: float = 120.0,
    far_nm: float | None = None,
) -> Sim:
    rng = np.random.default_rng(seed)
    jump = fa / k
    far = far_nm if far_nm is not None else max(300.0, 2.5 * jump + 100.0)
    qmax = float(np.clip(load_nn / k, 10.0, 400.0)) + (jump if soft_a is None and snap_in else 0.0)
    step = (far + qmax) / (n - 1)
    phase = rng.uniform(
        0.0, step
    )  # where the samples fall relative to the contact point is part of the test
    qa = np.linspace(-far, qmax, n) + phase
    qr = np.linspace(qmax, -far, n) - phase

    def delta(q: float, retract: bool) -> float:
        adhesive = fa if (retract or snap_in) else 0.0
        if soft_a is None:
            on = -adhesive / k if adhesive else 0.0
            return float(q) if q >= on else 0.0
        if q < -adhesive / k:
            return 0.0
        if adhesive == 0.0 and q < 0:
            return 0.0
        return _hertz_delta(float(q), k, soft_a, adhesive)

    da = np.array([delta(q, False) for q in qa])
    dr = np.array([delta(q, True) for q in qr])
    q_all = np.r_[qa, qr]
    d = np.r_[da, dr]
    z = z0 + q_all  # p = z, s = +1
    free = (
        offset_nm
        + tilt_nm_per_um * (q_all + far) / 1000.0
        + wave_nm * np.sin(2 * np.pi * q_all / wave_period_nm + 0.7)
    )
    d_meas = d + free + rng.normal(0.0, noise_nm, d.size)
    v = d_meas / sens
    if approach_only:
        z, v = z[:n], v[:n]
    truth = {"k": k, "sens": sens, "fa": fa, "z0": z0, "noise_nm": noise_nm, "jump_nm": jump}
    if soft_a is None:
        truth["energy_aj"] = 0.5 * fa**2 / k
    else:  # work done from the zero crossing of the force to the pull-off, plus the jump
        qq = np.linspace(-fa / k, 0.0, 4001)
        dd = np.array([_hertz_delta(float(x), k, soft_a, fa) for x in qq])
        force = k * dd
        sep = -qq + dd
        neg = force < 0
        truth["energy_aj"] = float(abs(np.trapezoid(force[neg], sep[neg]))) + 0.5 * fa**2 / k
    return Sim(z, v, n, truth)
