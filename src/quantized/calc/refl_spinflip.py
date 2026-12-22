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

from quantized.calc.reflectivity import gaussian_smear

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


def _sharp(q: NDArray[np.float64], lay: NDArray[np.float64], msld: NDArray[np.float64],
           angle: NDArray[np.float64], roughness: bool) -> NDArray[np.float64]:
    """(4, N) cross sections ``++, +-, -+, --`` at the points ``q``, no resolution."""
    n_pts, n_lay = q.size, lay.shape[0]
    d, sigma = lay[:, 0], lay[:, 3]
    sld = lay[:, 1] + 1j * lay[:, 2]
    q2 = (q / 2.0) ** 2
    floor = _K_FLOOR * np.maximum(q / 2.0, 1e-30)
    ks: list[NDArray[np.complex128]] = []
    for j in range(n_lay):
        k = np.stack([_root(q2 - _FOUR_PI * (sld[j] + s * msld[j])) for s in (1.0, -1.0)], axis=1)
        ks.append(np.where(np.abs(k) < floor[:, None], floor[:, None] + 0j, k))
    spin = [np.eye(2, dtype=complex) if j == 0 else _spinors(angle[j]) for j in range(n_lay)]
    rho = np.zeros((n_pts, 2, 2), dtype=complex)
    for j in range(n_lay - 2, -1, -1):
        up, lo = ks[j], ks[j + 1]  # (N, 2): upper wave a, lower wave b
        t = spin[j + 1].conj().T @ spin[j]  # (2, 2), rows b, columns a
        g = t[None] * up[:, None, :] / lo[:, :, None]
        minus = 0.5 * (t[None] - g)
        if roughness and sigma[j + 1] > 0:
            minus = minus * np.exp(-2.0 * lo[:, :, None] * up[:, None, :] * sigma[j + 1] ** 2)
        plus = 0.5 * (t[None] + g)
        x = _inv2(plus - rho @ minus) @ (rho @ plus - minus)
        if j > 0 and d[j] > 0:
            e = np.exp(1j * up * d[j])  # (N, 2)
            x = e[:, :, None] * x * e[:, None, :]
        rho = x
    r = np.abs(rho) ** 2  # [outgoing, incident]
    return np.stack([r[:, 0, 0], r[:, 1, 0], r[:, 0, 1], r[:, 1, 1]])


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
    smeared = gaussian_smear(qa, resolution, lambda qf: _sharp(qf, lay, m, a, roughness))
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
