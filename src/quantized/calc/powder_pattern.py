r"""Kinematic powder reflections (positions AND relative intensities) from a crystal structure.

Pure calc layer (numbers in, plain dicts out; no web framework).

MODEL. For a unit cell with atoms j at fractional (x, y, z), occupancy o_j:

* positions: general (triclinic) reciprocal metric, ``2theta = 2 asin(lambda / 2d)``;
* structure factor ``F(hkl) = sum_j o_j (f0_j(s) + f'_j + i f''_j) exp(2 pi i (hx + ky + lz))``
  with ``s = sin(theta)/lambda = 1/(2d)``. ``f0`` is the Waasmaier-Kirfel
  parametrisation and ``f'``/``f''`` come from the Henke/CXRO f1/f2 tables, both
  as shipped in the ``periodictable`` package (already a dependency; public domain).
  Neutral-atom f0 is used for every site: a CIF symbol's charge is ignored;
* powder intensity ``I = LP * sum |F|^2`` over every (hkl) with the same d, so the
  multiplicity is counted rather than looked up, and lines that overlap exactly
  (cubic (333)/(511)) are one line with the summed intensity;
* ``LP = (1 + cos^2 2theta) / (sin^2 theta cos theta)``: an unpolarised beam in
  Bragg-Brentano geometry with no monochromator;
* optional March-Dollase preferred orientation (``march_r``, ``march_axis``), OFF by
  default: ``(r^2 cos^2 a + sin^2 a / r)^(-3/2)`` with ``a`` the angle between the
  plane normal and the axis (r < 1: plates lying flat, that line family enhanced).

NOT MODELLED: thermal (Debye-Waller) factors, so high-angle lines come out somewhat
too strong; absorption, extinction, film thickness, multiple diffraction. The
intensities decide which lines are STRONG; they are not a Rietveld model.

Systematic absences need no rule here: they are the lines whose |F|^2 vanishes
(``ABSENT_FRACTION`` of the largest possible |F|^2). A cell without atoms takes a
centering or space-group rule instead and its lines carry no intensity.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Mapping, Sequence
from functools import lru_cache
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.heavy_import import heavy_imports

__all__ = ["CENTERING_RULES", "element_symbol", "hkl_label", "powder_lines", "reciprocal_metric"]

FloatArray = NDArray[np.float64]
IntArray = NDArray[np.int64]
BoolArray = NDArray[np.bool_]
HklRule = Callable[[IntArray, IntArray, IntArray], BoolArray]

#: |F|^2 below this share of (sum of |f| over the cell)^2 is a systematic absence.
ABSENT_FRACTION = 1e-9
#: Refuse an enumeration larger than this many (hkl) grid points / atom terms.
MAX_GRID = 4_000_000
MAX_TERMS = 60_000_000


def _rule_p(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.ones(h.shape, dtype=bool)


def _rule_i(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.asarray((h + k + ll) % 2 == 0)


def _rule_f(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.asarray(((h + k) % 2 == 0) & ((k + ll) % 2 == 0))


def _rule_a(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.asarray((k + ll) % 2 == 0)


def _rule_b(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.asarray((h + ll) % 2 == 0)


def _rule_c(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.asarray((h + k) % 2 == 0)


def _rule_r(h: IntArray, k: IntArray, ll: IntArray) -> BoolArray:
    return np.asarray((-h + k + ll) % 3 == 0)  # obverse setting, hexagonal axes


#: Reflection condition of each Bravais centering.
CENTERING_RULES: dict[str, HklRule] = {
    "P": _rule_p, "I": _rule_i, "F": _rule_f, "A": _rule_a,
    "B": _rule_b, "C": _rule_c, "R": _rule_r,
}  # fmt: skip


def element_symbol(raw: str) -> str:
    """The element of a CIF type symbol: 'Sr2+' -> 'Sr', 'O2-' -> 'O', 'D' -> 'H'."""
    m = re.match(r"\s*([A-Za-z]{1,2})", raw)
    if m is None:
        raise ValueError(f"no element in atom symbol {raw!r}")
    with heavy_imports("quantized.calc.element_data"):
        from quantized.calc.element_data import by_symbol  # noqa: PLC0415 - loads a table

    text = m.group(1)
    for cand in (text.capitalize(), text[0].upper()):
        if cand == "D":
            return "H"
        try:
            return str(by_symbol(cand)["symbol"])
        except (KeyError, ValueError):
            continue
    raise ValueError(f"unknown element in atom symbol {raw!r}")


@lru_cache(maxsize=512)
def _anomalous(symbol: str, wavelength: float) -> complex:
    """f' + i f'' at the wavelength (0 where the table has no value)."""
    with heavy_imports("periodictable"):
        import periodictable  # noqa: PLC0415 - slow import

    el = getattr(periodictable, symbol)
    try:
        f1, f2 = el.xray.scattering_factors(wavelength=wavelength)
    except (TypeError, ValueError, KeyError, AttributeError):
        return 0j
    if f1 is None or f2 is None or not (math.isfinite(float(f1)) and math.isfinite(float(f2))):
        return 0j
    return complex(float(f1) - float(el.number), float(f2))


def _form_factor(symbol: str, s: FloatArray, wavelength: float) -> NDArray[np.complex128]:
    with heavy_imports("periodictable.cromermann"):
        from periodictable.cromermann import fxrayatstol  # noqa: PLC0415 - slow import

    try:
        f0 = np.asarray(fxrayatstol(symbol, s), dtype=float)
    except KeyError as exc:
        raise ValueError(f"no X-ray scattering factor for element {symbol!r}") from exc
    return np.asarray(f0 + _anomalous(symbol, wavelength), dtype=np.complex128)


def reciprocal_metric(cell: Mapping[str, float]) -> FloatArray:
    """G* (1/Angstrom^2) with ``1/d^2 = h G* h``; refuses an impossible cell."""
    a, b, c = (float(cell[k]) for k in ("a", "b", "c"))
    angles = [float(cell.get(k, 90.0)) for k in ("alpha", "beta", "gamma")]
    if not all(math.isfinite(v) and v > 0 for v in (a, b, c)):
        raise ValueError("cell lengths must be positive and finite")
    if not all(math.isfinite(v) and 0 < v < 180 for v in angles):
        raise ValueError("cell angles must lie between 0 and 180 degrees")
    ca, cb, cg = (0.0 if v == 90.0 else math.cos(math.radians(v)) for v in angles)
    g = np.array(
        [[a * a, a * b * cg, a * c * cb], [a * b * cg, b * b, b * c * ca],
         [a * c * cb, b * c * ca, c * c]]
    )  # fmt: skip
    if np.linalg.det(g) <= 1e-9 * (a * b * c) ** 2:
        raise ValueError("cell angles describe no possible unit cell")
    return np.asarray(np.linalg.inv(g), dtype=float)


def hkl_label(hkl: Sequence[int]) -> str:
    """'(111)' when every index is one digit, else '(1 0 10)' / '(-1 1 1)'."""
    parts = [str(int(i)) for i in hkl]
    return f"({''.join(parts)})" if all(len(p) == 1 for p in parts) else f"({' '.join(parts)})"


def _representative(members: IntArray) -> list[int]:
    """The textbook index of an equivalent set: fewest negatives, l and k positive
    first, then the largest h, k, l: (311) not (113), (012) not (-1 0 2)."""

    def key(m: list[int]) -> tuple[int, bool, bool, int, int, int]:
        return (sum(v < 0 for v in m), m[2] < 0, m[1] < 0, -m[0], -m[1], -m[2])

    return min((list(map(int, row)) for row in members), key=key)


def _march(
    hkl: IntArray, inv_d: FloatArray, gstar: FloatArray, r: float, axis: Sequence[int]
) -> FloatArray:
    ax = np.asarray(axis, dtype=float)
    norm = float(np.sqrt(ax @ gstar @ ax))
    cos2 = np.clip(((hkl @ gstar @ ax) / (inv_d * norm)) ** 2, 0.0, 1.0)
    return np.asarray((r * r * cos2 + (1.0 - cos2) / r) ** -1.5, dtype=float)


def powder_lines(
    cell: Mapping[str, float],
    atoms: Sequence[Sequence[Any]] = (),
    *,
    wavelength: float,
    two_theta_min: float,
    two_theta_max: float,
    rule: HklRule | None = None,
    min_relative: float = 0.0,
    march_r: float = 1.0,
    march_axis: Sequence[int] = (0, 0, 1),
) -> list[dict[str, Any]]:
    """Powder lines of a structure with 2theta in the range, ascending.

    ``atoms`` is the FULL conventional cell: ``[symbol, x, y, z]`` or ``[symbol, x,
    y, z, occupancy]``. Without atoms the lines come from ``rule`` alone and carry
    ``intensity`` None. Each row: ``hkl``, ``label``, ``d``, ``two_theta``,
    ``multiplicity``, ``intensity`` (strongest line in the range = 100) and
    ``orders``: the line split by plane family, ``[{"d0", "order", "label",
    "intensity"}]`` where ``d0 = order * d`` is the first-order spacing of the family
    and that intensity is per plane (no multiplicity), as a single-orientation film
    shows it.

    >>> si = [["Si", *p] for p in [(0,0,0),(.5,.5,0),(.5,0,.5),(0,.5,.5),
    ...       (.25,.25,.25),(.75,.75,.25),(.75,.25,.75),(.25,.75,.75)]]
    >>> rows = powder_lines({"a": 5.431, "b": 5.431, "c": 5.431}, si,
    ...                     wavelength=1.5406, two_theta_min=20, two_theta_max=60)
    >>> [(r["label"], r["multiplicity"]) for r in rows]
    [('(111)', 8), ('(220)', 12), ('(311)', 24)]
    """
    if not (math.isfinite(wavelength) and wavelength > 0):
        raise ValueError("wavelength must be positive and finite (Angstrom)")
    if not (0 <= two_theta_min < two_theta_max <= 180):
        raise ValueError("2theta range must satisfy 0 <= min < max <= 180 deg")
    if not (math.isfinite(march_r) and march_r > 0):
        raise ValueError("March-Dollase r must be positive")
    if march_r != 1.0 and not any(march_axis):
        raise ValueError("the preferred-orientation axis must not be (0 0 0)")
    gstar = reciprocal_metric(cell)
    d_min = wavelength / (2.0 * math.sin(math.radians(two_theta_max / 2.0)))
    nmax = [max(1, math.floor(float(cell[k]) / d_min + 1e-9)) for k in ("a", "b", "c")]
    if math.prod(2 * n + 1 for n in nmax) > MAX_GRID:
        raise ValueError(
            "the unit cell is too large for this wavelength and range; "
            "narrow the 2theta range or use a longer wavelength"
        )
    grid = np.meshgrid(*(np.arange(-n, n + 1) for n in nmax), indexing="ij")
    hkl = np.stack([g.ravel() for g in grid], axis=1).astype(np.int64)
    inv_d2 = np.einsum("ij,jk,ik->i", hkl, gstar, hkl)
    sin_t = wavelength * np.sqrt(np.maximum(inv_d2, 0.0)) / 2.0
    lo_s = math.sin(math.radians(two_theta_min / 2.0))
    hi_s = math.sin(math.radians(two_theta_max / 2.0))
    keep = (inv_d2 > 0) & (sin_t >= lo_s - 1e-12) & (sin_t <= hi_s + 1e-12) & (sin_t < 1.0)
    if rule is not None:
        keep &= rule(hkl[:, 0], hkl[:, 1], hkl[:, 2])
    hkl, inv_d2, sin_t = hkl[keep], inv_d2[keep], sin_t[keep]
    if hkl.shape[0] == 0:
        return []
    inv_d = np.asarray(np.sqrt(inv_d2), dtype=float)

    per_plane: FloatArray | None = None
    if atoms:
        if hkl.shape[0] * len(atoms) > MAX_TERMS:
            raise ValueError("the structure has too many atoms for this 2theta range")
        s = np.asarray(inv_d / 2.0, dtype=float)
        amp = np.zeros(hkl.shape[0], dtype=np.complex128)
        total = np.zeros(hkl.shape[0], dtype=float)
        factors: dict[str, NDArray[np.complex128]] = {}
        for atom in atoms:
            sym = element_symbol(str(atom[0]))
            if sym not in factors:
                factors[sym] = _form_factor(sym, s, wavelength)
            xyz = np.array([float(v) for v in atom[1:4]])
            occ = float(atom[4]) if len(atom) > 4 and atom[4] is not None else 1.0
            occ = occ if math.isfinite(occ) else 1.0
            if not np.all(np.isfinite(xyz)) or occ < 0:
                raise ValueError(f"atom {atom[0]!r}: bad position or negative occupancy")
            amp += occ * factors[sym] * np.exp(2j * np.pi * (hkl @ xyz))
            total += occ * np.abs(factors[sym])
        f2 = np.asarray(np.abs(amp) ** 2, dtype=float)
        present = f2 > ABSENT_FRACTION * total**2
        hkl, inv_d, sin_t, f2 = hkl[present], inv_d[present], sin_t[present], f2[present]
        if hkl.shape[0] == 0:
            return []
        cos_t = np.sqrt(np.maximum(1.0 - sin_t**2, 1e-12))
        lp = (1.0 + (1.0 - 2.0 * sin_t**2) ** 2) / (sin_t**2 * cos_t)
        per_plane = np.asarray(f2 * lp, dtype=float)
        if march_r != 1.0:
            per_plane = np.asarray(
                per_plane * _march(hkl, inv_d, gstar, march_r, march_axis), dtype=float
            )

    order = np.argsort(inv_d, kind="stable")
    hkl, inv_d = hkl[order], inv_d[order]
    per_plane = None if per_plane is None else per_plane[order]
    starts = np.flatnonzero(np.r_[True, np.diff(inv_d) > 1e-6 * inv_d[1:]])
    ends = np.r_[starts[1:], inv_d.size]
    rows: list[dict[str, Any]] = []
    for i0, i1 in zip(starts.tolist(), ends.tolist(), strict=True):
        members = hkl[i0:i1]
        d = 1.0 / float(np.mean(inv_d[i0:i1]))
        gcds = np.gcd.reduce(members, axis=1)
        orders = []
        for n in np.unique(gcds).tolist():
            pick = gcds == n
            part = None if per_plane is None else float(np.mean(per_plane[i0:i1][pick]))
            orders.append(
                {"d0": n * d, "order": int(n), "label": hkl_label(_representative(members[pick])),
                 "intensity": part}
            )  # fmt: skip
        rep = _representative(members)
        rows.append(
            {
                "hkl": rep,
                "label": hkl_label(rep),
                "d": d,
                "two_theta": 2.0 * math.degrees(math.asin(min(1.0, wavelength / (2.0 * d)))),
                "multiplicity": int(i1 - i0),
                "intensity": None if per_plane is None else float(np.sum(per_plane[i0:i1])),
                "orders": orders,
            }
        )
    if per_plane is None:
        return rows
    top = max(float(r["intensity"]) for r in rows)
    top_part = max(float(o["intensity"]) for r in rows for o in r["orders"])
    for r in rows:
        r["intensity"] = 100.0 * float(r["intensity"]) / top
        for o in r["orders"]:
            o["intensity"] = 100.0 * float(o["intensity"]) / top_part
    return [r for r in rows if r["intensity"] >= 100.0 * min_relative]
