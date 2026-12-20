"""Get a force curve ready: units, work unit, branch order, Z direction. Pure.

Two ideas decide everything downstream.

*Work unit.* All of baseline, noise and contact run in one unit ``u`` of the
deflection: nm when the column is a length or is volts with a known
sensitivity, nN when it is a force, volts when it is volts and nothing says
nm/V. ``nm_per_u`` and ``nN_per_u`` turn ``u`` into a length or a force, or are
None when the file does not say enough. A missing one is never filled in: the
axis stays in volts or nm and the force stays empty.

*Proximity.* ``p = s * z`` with ``s = +1`` when Z grows toward the sample, so a
larger ``p`` is always nearer. The sign is read from the approach (it starts
far and ends near), or, for a branch given without time order, from which end
of the curve is flat.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.force_units import parse_axis_unit

__all__ = ["Branch", "Prepared", "prepare_branches", "resolve_work_unit"]


@dataclass(frozen=True)
class Branch:
    """One sweep in time order: ``z`` in nm, ``u`` in the work unit."""

    name: str  # approach | retract
    z: NDArray[np.float64]
    u: NDArray[np.float64]
    dropped: int = 0


@dataclass(frozen=True)
class Prepared:
    approach: Branch | None
    retract: Branch | None
    s: int  # +1 Z grows toward the sample, -1 away
    s_source: str
    unit: str  # nm | nN | V
    nm_per_u: float | None
    nN_per_u: float | None
    k: float | None
    sensitivity: float | None
    notes: tuple[str, ...] = field(default_factory=tuple)


def resolve_work_unit(
    defl_unit: str, k: float | None, sensitivity: float | None
) -> tuple[str, float, float | None, float | None]:
    """(work unit, factor from the file's unit to it, nm_per_u, nN_per_u)."""
    ax = parse_axis_unit(defl_unit)
    if ax.kind == "length":
        return "nm", ax.to_base, 1.0, (k if k else None)
    if ax.kind == "force":
        return "nN", ax.to_base * 1e9, (1.0 / k if k else None), 1.0
    if ax.kind == "volts":
        if sensitivity and sensitivity > 0:
            return "nm", ax.to_base * sensitivity, 1.0, (k if k else None)
        return "V", ax.to_base, None, None
    raise ValueError(
        f'the deflection unit "{defl_unit}" is not a length, a voltage or a force: set it'
    )


def _clean(
    z: ArrayLike, y: ArrayLike, name: str
) -> tuple[NDArray[np.float64], NDArray[np.float64], int]:
    za, ya = np.asarray(z, dtype=float), np.asarray(y, dtype=float)
    if za.shape != ya.shape:
        raise ValueError(f"{name}: Z and deflection must have the same length")
    ok = np.isfinite(za) & np.isfinite(ya)
    if np.count_nonzero(ok) < 8:
        raise ValueError(f"{name}: fewer than 8 usable points")
    return za[ok], ya[ok], int(len(za) - np.count_nonzero(ok))


def _toward_from_flat_end(z: NDArray[np.float64], y: NDArray[np.float64]) -> int | None:
    """+1 if the high-Z end is the near (contact) end, -1 if the low-Z end is,
    None when neither end is clearly the flat one."""
    order = np.argsort(z, kind="stable")
    zs, ys = z[order], y[order]
    m = max(6, len(zs) // 6)
    sl = []
    for zz, yy in ((zs[:m], ys[:m]), (zs[-m:], ys[-m:])):
        span = float(np.ptp(zz))
        sl.append(abs(float(np.polyfit(zz - zz.mean(), yy, 1)[0])) if span > 0 else 0.0)
    lo, hi = sl
    if hi > 3.0 * lo:
        return +1
    if lo > 3.0 * hi:
        return -1
    return None


def prepare_branches(
    approach: tuple[ArrayLike, ArrayLike] | None,
    retract: tuple[ArrayLike, ArrayLike] | None,
    z_unit: str,
    defl_unit: str,
    k: float | None,
    sensitivity: float | None,
    z_direction: str = "auto",
    time_ordered: bool = True,
) -> Prepared:
    """Convert the branches, fix the unit and the Z direction.

    ``time_ordered`` says whether a branch's rows are in the order they were
    measured (a split trace) or sorted by Z (one column per direction, as WSxM
    stores them); a sorted branch is put in measured order by its role once the
    direction is known."""
    zax = parse_axis_unit(z_unit)
    if zax.kind != "length":
        raise ValueError(f'the Z unit "{z_unit}" is not a length: set it')
    unit, to_u, nm_per_u, nN_per_u = resolve_work_unit(defl_unit, k, sensitivity)
    notes: list[str] = []
    raw: dict[str, tuple[NDArray[np.float64], NDArray[np.float64], int]] = {}
    for name, pair in (("approach", approach), ("retract", retract)):
        if pair is not None:
            z, y, dropped = _clean(pair[0], pair[1], name)
            raw[name] = (z * zax.to_base, y * to_u, dropped)
    if not raw:
        raise ValueError("no approach or retract was given")
    # direction
    s, src = 0, ""
    if z_direction in ("toward", "away"):
        s, src = (1 if z_direction == "toward" else -1), "set by hand"
    elif time_ordered and "approach" in raw:
        z = raw["approach"][0]
        d = float(z[-1] - z[0])
        s, src = (1 if d > 0 else -1), "the approach starts far and ends near"
    elif time_ordered and "retract" in raw:
        z = raw["retract"][0]
        d = float(z[-1] - z[0])
        s, src = (-1 if d > 0 else 1), "the retract starts near and ends far"
    else:
        for name in ("approach", "retract"):
            if name in raw:
                guess = _toward_from_flat_end(raw[name][0], raw[name][1])
                if guess is not None:
                    s, src = guess, f"the flat end of the {name} is the far end"
                    break
        if s == 0:
            raise ValueError("cannot tell which way Z moves toward the sample: set the Z direction")
    branches: dict[str, Branch] = {}
    for name, (z, y, dropped) in raw.items():
        if not time_ordered:
            p = s * z
            order = np.argsort(p if name == "approach" else -p, kind="stable")
            z, y = z[order], y[order]
        branches[name] = Branch(name, z, y, dropped)
        if dropped:
            notes.append(f"{name}: {dropped} rows without a number were left out")
    return Prepared(
        branches.get("approach"),
        branches.get("retract"),
        s,
        src,
        unit,
        nm_per_u,
        nN_per_u,
        k if k else None,
        sensitivity if sensitivity else None,
        tuple(notes),
    )
