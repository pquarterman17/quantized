"""Derived small-angle plots as sheets: Kratky, Zimm, Porod (I Q^4) and Guinier.

Pure calc layer. Every transform returns the new x, the new y and the propagated
error of y (``dI`` carried through; ``None`` when there is no error column), plus
the names and units a sheet needs. Q may be in 1/Å or 1/nm; I in any unit (the
label carries it). Points with ``Q <= 0`` or non-finite values are dropped; the
Zimm and Guinier plots also need ``I > 0``.

* Kratky      ``Q^2 I`` against ``Q``      error ``Q^2 dI``
* Porod       ``I Q^4`` against ``Q``      error ``Q^4 dI``
* Zimm        ``1/I`` against ``Q^2``      error ``dI / I^2``
* Guinier     ``ln I`` against ``Q^2``     error ``dI / I``
* dimensionless Kratky ``(Q Rg)^2 I / I0`` against ``Q Rg`` (needs Rg and I0)
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["KINDS", "transform"]

F64 = NDArray[np.float64]
KINDS = ("kratky", "porod", "zimm", "guinier", "kratky_dimensionless")


def pw(unit: str, n: int) -> str:
    """``Å⁻¹`` to the power ``n``: ``Å⁻²`` (any other unit is bracketed)."""
    sup = {2: "²", 4: "⁴"}[n]
    return unit[:-1] + {2: "²", 4: "⁴"}[n] if unit in ("Å⁻¹", "nm⁻¹") else f"({unit}){sup}"


def transform(
    kind: str,
    q: F64,
    i: F64,
    di: F64 | None = None,
    q_unit: str = "1/A",
    i_unit: str = "",
    rg: float | None = None,
    i0: float | None = None,
) -> dict[str, Any]:
    if kind not in KINDS:
        raise ValueError(f"unknown transform: {kind}")
    q = np.asarray(q, dtype=float)
    i = np.asarray(i, dtype=float)
    d = None if di is None else np.asarray(di, dtype=float)
    if q.shape != i.shape or (d is not None and d.shape != q.shape):
        raise ValueError("q, I and dI must have the same length")
    ok = np.isfinite(q) & np.isfinite(i) & (q > 0)
    if d is not None:
        ok &= np.isfinite(d)
    if kind in ("zimm", "guinier"):
        ok &= i > 0
    if kind == "kratky_dimensionless":
        if rg is None or i0 is None or not (rg > 0) or not (i0 > 0):
            raise ValueError(
                "the dimensionless Kratky plot needs a positive Rg and I(0), from a Guinier fit"
            )
    idx = np.flatnonzero(ok)
    if idx.size == 0:
        raise ValueError("no usable points")
    qv, iv = q[idx], i[idx]
    dv = None if d is None else np.abs(d[idx])
    ql = (
        "Å⁻¹"
        if q_unit in ("1/A", "A^-1", "Å⁻¹")
        else "nm⁻¹"
        if q_unit in ("1/nm", "nm^-1", "nm⁻¹")
        else q_unit
    )
    iu = i_unit  # blank when the file gave none: nothing is assumed
    if kind == "kratky":
        x, y, sy = qv, qv**2 * iv, None if dv is None else qv**2 * dv
        xl, yl, name = (
            f"Q ({ql})",
            f"Q²·I ({iu}·{pw(ql, 2)})" if iu else f"Q²·I ({pw(ql, 2)})",
            "Kratky",
        )
    elif kind == "porod":
        x, y, sy = qv, qv**4 * iv, None if dv is None else qv**4 * dv
        xl, yl, name = (
            f"Q ({ql})",
            f"I·Q⁴ ({iu}·{pw(ql, 4)})" if iu else f"I·Q⁴ ({pw(ql, 4)})",
            "Porod",
        )
    elif kind == "zimm":
        x, y, sy = qv**2, 1.0 / iv, None if dv is None else dv / iv**2
        xl, yl, name = f"Q² ({pw(ql, 2)})", f"1/I (1/({iu}))" if iu else "1/I", "Zimm"
    elif kind == "guinier":
        x, y, sy = qv**2, np.log(iv), None if dv is None else dv / iv
        xl, yl, name = f"Q² ({pw(ql, 2)})", "ln I", "Guinier"
    else:
        assert rg is not None and i0 is not None
        u = qv * rg
        x, y, sy = u, u**2 * iv / i0, None if dv is None else u**2 * dv / i0
        xl, yl, name = "Q·Rg", "(Q·Rg)²·I/I(0)", "dimensionless Kratky"
    return {
        "kind": kind,
        "name": name,
        "x": [float(v) for v in x],
        "y": [float(v) for v in y],
        "y_err": None if sy is None else [float(v) for v in sy],
        "x_label": xl,
        "y_label": yl,
        "used_indices": [int(k) for k in idx],
    }
