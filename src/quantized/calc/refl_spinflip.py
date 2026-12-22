r"""Spin-matrix specular reflectivity: all four cross sections of a magnetic slab stack.

Pure calc layer (numpy only). The collinear model (``calc.reflectivity``) treats
++ and -- as two scalar Parratt curves, which is exact only when every layer's
magnetisation lies along the guide field. This module drops that restriction:
each layer may carry an in-plane magnetisation at any angle to the guide field,
and the neutron's spin is followed as a two-component wave.

Physics
-------
Take the spin quantisation axis along the guide field and the film in-plane. In
layer ``j`` the neutron sees the 2x2 potential

    V_j = sld_j * 1 + msld_j * (cos(phi_j) sigma_z + sin(phi_j) sigma_y)

(``phi_j`` = :data:`ANGLE` below), whose eigenvalues ``sld_j +- msld_j`` do not
depend on the angle; the angle only rotates the eigen-spinors. The wave in a
layer is a sum of four plane waves, ``exp(+-i k+- z)`` times the two spinors,
with ``k+-^2 = Q^2/4 - 4 pi (sld_j +- i*isld... msld_j)`` and the root with
``Im k >= 0`` (decaying into an absorbing layer). Continuity of the
wave function and its z-derivative at an interface couples the eigenwaves of
the two layers through the spinor overlap ``T = S_lower^dagger S_upper``.

Algorithm. The reflection matrix ``rho_j`` (2x2, in layer ``j``'s eigenbasis)
is built from the substrate upward, the matrix form of the Parratt recursion:
``rho_N = 0`` and, with ``E = diag(exp(i k d))``,
``rho_j = E (P - rho_{j+1} Q)^-1 (rho_{j+1} P - Q) E``. Only decaying
exponentials (``|E| <= 1``) enter, so thick absorbing layers and Q below the
critical edge need no special care. ``R[b, a] = |rho_0[b, a]|^2`` is incident
spin ``a``, outgoing spin ``b``; the incident medium is not magnetic, so its
eigenbasis is the spin basis itself.

Roughness. The Nevot-Croce factor ``exp(-2 k_a k_b sigma^2)`` multiplies the
reflecting terms of each pair of eigenwaves across an interface (upper wave
``a``, lower wave ``b``), exactly as the scalar recursion does with its single
pair; for a layer pair with the same spinors this reduces to ``parratt_refl``.
``sigma`` of row ``j`` is the roughness of the interface ABOVE layer ``j``
(the engine's convention). This is also refl1d's treatment.

Angle convention
----------------
``angle`` is in degrees, the in-plane direction of the layer's magnetisation
measured from the guide field: ``0`` = parallel (the collinear model, the
default, so an old model means exactly what it meant), ``180`` = antiparallel
(equivalent to ``-msld``), ``90`` = perpendicular, which flips the spin at full
strength. refl1d's ``thetaM`` is ``270 + angle``. Intensities are unchanged
when every angle changes sign together (the mirror image), so a fit cannot tell
``+angle`` from ``-angle``; only the relative signs of layers matter.

Not modelled: imperfect polarisation (flipper and polariser efficiency), an
applied-field term, out-of-plane magnetisation. Data must be
polarisation-corrected.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.refl_edges import branch_points
from quantized.calc.reflectivity import gaussian_smear, relative_sld

__all__ = ["CHANNELS", "cross_sections", "spin_reflectivity"]

#: Cross-section rows, ``(incident spin, outgoing spin)``.
CHANNELS = ("++", "+-", "-+", "--")
_FOUR_PI = 4.0 * np.pi
# |k| below this fraction of Q/2 is nudged, so a Q landing exactly on a critical edge
# (k = 0 in a layer) divides finitely; the shift is far below any measurable change.
_K_FLOOR = 1e-12


def _root(k2: NDArray[np.complex128]) -> NDArray[np.complex128]:
    """Square root with ``Im >= 0`` (a wave that decays, or travels, downward)."""
    k = np.sqrt(k2)
    return np.asarray(np.where(k.imag < 0, -k, k), dtype=complex)


def _spinors(angle_deg: float) -> NDArray[np.complex128]:
    """Columns = eigen-spinors of ``cos(phi) sigma_z + sin(phi) sigma_y`` for +1, -1."""
    h = np.radians(angle_deg) / 2.0
    c, s = np.cos(h), np.sin(h)
    return np.array([[c, 1j * s], [1j * s, c]], dtype=complex)


def _inv2(a: NDArray[np.complex128]) -> NDArray[np.complex128]:
    """Inverse of a stack of 2x2 matrices (adjugate over determinant)."""
    det = a[..., 0, 0] * a[..., 1, 1] - a[..., 0, 1] * a[..., 1, 0]
    out = np.empty_like(a)
    out[..., 0, 0] = a[..., 1, 1]
    out[..., 1, 1] = a[..., 0, 0]
    out[..., 0, 1] = -a[..., 0, 1]
    out[..., 1, 0] = -a[..., 1, 0]
    return np.asarray(out / det[..., None, None], dtype=complex)


def _as_rows(
    layers: ArrayLike, msld: ArrayLike, angle: ArrayLike
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    lay = np.asarray(layers, dtype=float)
    if lay.ndim != 2 or lay.shape[1] != 4 or lay.shape[0] < 2:
        raise ValueError("layers must be (M, 4) with at least 2 layers")
    m = np.broadcast_to(np.asarray(msld, dtype=float), (lay.shape[0],)).copy()
    a = np.broadcast_to(np.asarray(angle, dtype=float), (lay.shape[0],)).copy()
    if not (np.all(np.isfinite(lay)) and np.all(np.isfinite(m)) and np.all(np.isfinite(a))):
        raise ValueError("layer values, magnetic SLDs and angles must all be finite")
    if m[0] != 0:
        raise ValueError("the incident medium must not be magnetic (msld[0] must be 0)")
    return lay, m, a


def _scalar_step(r: NDArray[np.complex128], tww: complex, up: NDArray[np.complex128],
                 lo: NDArray[np.complex128], sigma: float) -> NDArray[np.complex128]:
    """One interface of one wave when the 2x2 problem has no mixing: ``(r P - M) / (P - r M)``."""
    g = tww * up / lo
    mi = 0.5 * (tww - g)
    if sigma > 0:
        mi = mi * np.exp(-2.0 * lo * up * sigma**2)
    pl = 0.5 * (tww + g)
    return np.asarray((r * pl - mi) / (pl - r * mi), dtype=complex)


def _sharp(q: NDArray[np.float64], lay: NDArray[np.float64], msld: NDArray[np.float64],
           angle: NDArray[np.float64], roughness: bool) -> NDArray[np.float64]:
    """(4, N) cross sections ``++, +-, -+, --`` at the points ``q``, no resolution.

    The 2x2 algebra is written out element by element on arrays of N points: the same
    recursion as a stack of 2x2 matrices and ``@`` (tests/_refl_spinflip_reference.py, equal to
    1e-12), several times faster because numpy's batched small matrix products are slow."""
    n_lay = lay.shape[0]
    d, sigma = lay[:, 0], lay[:, 3]
    sld = relative_sld(lay)
    q2 = (q / 2.0) ** 2
    floor = _K_FLOOR * np.maximum(q / 2.0, 1e-30)
    ks: list[tuple[NDArray[np.complex128], NDArray[np.complex128]]] = []
    floor2 = floor**2
    for j in range(n_lay):
        pair: list[NDArray[np.complex128]] = []
        for sign in (1.0, -1.0):
            if sign < 0 and msld[j] == 0.0:  # no magnetic part: both spins see the same wave
                pair.append(pair[0])
                continue
            k = _root(q2 - _FOUR_PI * (sld[j] + sign * msld[j]))
            pair.append(np.where(k.real**2 + k.imag**2 < floor2, floor + 0j, k))
        ks.append((pair[0], pair[1]))
    spin = [np.eye(2, dtype=complex) if j == 0 else _spinors(angle[j]) for j in range(n_lay)]
    zero = np.zeros(q.size, dtype=complex)
    r00 = r01 = r10 = r11 = zero  # rho, rows outgoing wave b, columns incident wave a
    # While the two layers of an interface have the same spinors (t is diagonal) and rho has
    # no off-diagonal part, the two waves do not mix and each is the scalar recursion; only a
    # change of angle (or the incident medium) mixes them.
    diagonal = True
    for j in range(n_lay - 2, -1, -1):
        up, lo = ks[j], ks[j + 1]
        t = spin[j + 1].conj().T @ spin[j]  # (2, 2), rows b (lower), columns a (upper)
        if diagonal and t[0, 1] == 0 and t[1, 0] == 0:
            sig = sigma[j + 1] if roughness else 0.0
            same = up[1] is up[0] and lo[1] is lo[0] and r11 is r00 and t[1, 1] == t[0, 0]
            r00 = _scalar_step(r00, t[0, 0], up[0], lo[0], sig)
            r11 = r00 if same else _scalar_step(r11, t[1, 1], up[1], lo[1], sig)
            if j > 0 and d[j] > 0:
                r00 = r00 * np.exp(2j * up[0] * d[j])
                r11 = r00 if same and up[1] is up[0] else r11 * np.exp(2j * up[1] * d[j])
            continue
        diagonal = False
        plus: list[NDArray[np.complex128]] = []
        minus: list[NDArray[np.complex128]] = []
        for b in (0, 1):
            for a in (0, 1):
                tba = t[b, a]
                g = tba * up[a] / lo[b]
                mi = 0.5 * (tba - g)
                if roughness and sigma[j + 1] > 0:
                    mi = mi * np.exp(-2.0 * lo[b] * up[a] * sigma[j + 1] ** 2)
                plus.append(0.5 * (tba + g))
                minus.append(mi)
        p00, p01, p10, p11 = plus
        m00, m01, m10, m11 = minus
        # A = P - rho M ;  B = rho P - M ;  x = A^-1 B
        a00 = p00 - (r00 * m00 + r01 * m10)
        a01 = p01 - (r00 * m01 + r01 * m11)
        a10 = p10 - (r10 * m00 + r11 * m10)
        a11 = p11 - (r10 * m01 + r11 * m11)
        b00 = (r00 * p00 + r01 * p10) - m00
        b01 = (r00 * p01 + r01 * p11) - m01
        b10 = (r10 * p00 + r11 * p10) - m10
        b11 = (r10 * p01 + r11 * p11) - m11
        det = a00 * a11 - a01 * a10
        x00 = (a11 * b00 - a01 * b10) / det
        x01 = (a11 * b01 - a01 * b11) / det
        x10 = (a00 * b10 - a10 * b00) / det
        x11 = (a00 * b11 - a10 * b01) / det
        if j > 0 and d[j] > 0:
            e0, e1 = np.exp(1j * up[0] * d[j]), np.exp(1j * up[1] * d[j])
            x00, x01, x10, x11 = e0 * x00 * e0, e0 * x01 * e1, e1 * x10 * e0, e1 * x11 * e1
        r00, r01, r10, r11 = x00, x01, x10, x11
    return np.stack([np.abs(r00) ** 2, np.abs(r10) ** 2, np.abs(r01) ** 2, np.abs(r11) ** 2])


def cross_sections(
    q: ArrayLike,
    layers: ArrayLike,
    msld: ArrayLike,
    angle: ArrayLike,
    *,
    roughness: bool = True,
    resolution: ArrayLike | None = None,
) -> NDArray[np.float64]:
    """(4, N) reflectivities ``++, +-, -+, --`` of a magnetic slab stack.

    ``layers`` is the engine's (M, 4) array ``[thickness Å, SLD Å⁻², iSLD Å⁻² (the engine's
    sign: NEGATIVE = absorption, as ``parratt_refl``), roughness Å]``, layer 0 the incident
    medium and the last the substrate; ``msld`` (Å⁻²) and ``angle`` (degrees from the guide
    field, see the module docstring) are per layer, a scalar broadcasting. ``resolution`` is
    None, a scalar dQ/Q or a per-point sigma_Q, applied as in ``parratt_refl``.
    """
    lay, m, a = _as_rows(layers, msld, angle)
    qa = np.asarray(q, dtype=float).ravel()
    if not np.all(np.isfinite(qa)):
        raise ValueError("Q values must be finite")
    smeared = gaussian_smear(qa, resolution, lambda qf: _sharp(qf, lay, m, a, roughness),
                             span=float(lay[1:-1, 0].sum()), edges=branch_points(lay, m))
    return smeared if smeared is not None else _sharp(qa, lay, m, a, roughness)


def spin_reflectivity(
    q: ArrayLike,
    layers: ArrayLike,
    msld: ArrayLike,
    angle: ArrayLike,
    channel: str,
    *,
    scale: float = 1.0,
    background: float = 0.0,
    roughness: bool = True,
    resolution: ArrayLike | None = None,
) -> NDArray[np.float64]:
    """One cross section (``"++"``, ``"+-"``, ``"-+"`` or ``"--"``) as ``scale * R + background``.

    Scale and background are applied after smearing, which equals smearing the scaled curve
    because both are linear. See :func:`cross_sections` for the stack."""
    if channel not in CHANNELS:
        raise ValueError(f"channel must be one of {CHANNELS}")
    r = cross_sections(q, layers, msld, angle, roughness=roughness, resolution=resolution)
    return np.asarray(np.maximum(scale * r[CHANNELS.index(channel)] + background, 0.0), dtype=float)
