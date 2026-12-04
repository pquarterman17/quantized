"""The rules of the vector curves with no matplotlib in them (plan item 55): validation of the
wire's ``vectors``, the arrow ends, the automatic factor and the resolution of channel indices
into rows. Split from ``figure_vectors`` (which draws) so ``calc.plotting`` can resolve a style at
startup without importing matplotlib. The canvas twin is ``frontend/src/lib/vectorGeometry.ts``.
Pure layer."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import numpy as np

__all__ = [
    "ANCHOR_SHIFT",
    "AUTO_LONGEST_PT",
    "Pt",
    "data_arrow",
    "read_vectors",
    "resolve_vectors",
    "screen_arrow",
    "vector_factor",
]

#: The longest arrow of an automatic factor, in points (``lib/vectorGeometry.AUTO_LONGEST_PT``).
AUTO_LONGEST_PT = 40.0
ANCHOR_SHIFT = {"start": 0.0, "centre": -0.5, "end": -1.0}
_HEADS = ("tri", "bar", "sq", "ci", "di")
_CMAPS = ("viridis", "magma", "gray", "rdbu")

Pt = tuple[float, float]


def _col(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v < 100000


def _within(v: Any, lo: float, hi: float, dflt: float) -> float:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return float(v) if ok and lo <= v <= hi else dflt


def read_vectors(spec: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """The validated ``vectors`` of a style with every default filled in, or ``None``
    (``lib/vectorGeometry.readVectors`` accepts exactly the same)."""
    v = spec.get("vectors") if spec else None
    if not isinstance(v, Mapping):
        return None
    xy = v.get("form") == "xyxy" and _col(v.get("x2")) and _col(v.get("y2"))
    am = v.get("form") == "xyam" and _col(v.get("angle")) and _col(v.get("mag"))
    if not (xy or am):
        return None
    space = "data" if v.get("space") == "data" else "screen"
    f = v.get("factor")
    factor: Any = "auto" if f == "auto" and space == "screen" else _within(f, 1e-12, 1e12, 1.0)
    if f is None and space == "screen":
        factor = "auto"
    out: dict[str, Any] = {
        "form": v["form"],
        "unit": "rad" if v.get("unit") == "rad" else "deg",
        "space": space,
        "factor": factor,
        "anchor": v.get("anchor") if v.get("anchor") in ANCHOR_SHIFT else "start",
        "width": _within(v.get("width"), 0.25, 20, 1.5),
        "head": v.get("head") if v.get("head") in _HEADS else "tri",
        "head_len": _within(v.get("headLen", v.get("head_len")), 1, 60, 9.0),
        "head_wid": _within(v.get("headWid", v.get("head_wid")), 1, 60, 6.0),
        "open": v.get("open") is True,
        "cmap": v.get("cmap") if v.get("cmap") in _CMAPS else "viridis",
    }
    for k in ("x2", "y2", "angle", "mag"):
        if k in v and _col(v[k]) and (k in ("x2", "y2")) == xy:
            out[k] = v[k]
    if _col(v.get("colorBy")):
        out["colorBy"] = v["colorBy"]
    return out


def vector_factor(look: Mapping[str, Any], longest: float) -> float:
    """The factor a magnitude is multiplied by (``vectorFactor``)."""
    if look["factor"] == "auto":
        return AUTO_LONGEST_PT / longest if longest > 0 else 1.0
    return float(look["factor"])


def screen_arrow(
    p: Pt,
    angle: float,
    length: float,
    unit: str,
    anchor: str,
    k: float,
    y_up: bool = False,
) -> tuple[Pt, Pt] | None:
    """One XYAM arrow in display space (``screenArrow``): from ``p`` at ``angle``, counter-clockwise
    from +X, ``length`` points long, ``k`` display units per point; ``y_up`` is matplotlib's
    display (the canvas has y down)."""
    th = math.radians(angle) if unit == "deg" else angle
    dx = length * k * math.cos(th)
    dy = length * k * math.sin(th) * (1 if y_up else -1)
    s = ANCHOR_SHIFT[anchor]
    out = ((p[0] + s * dx, p[1] + s * dy), (p[0] + (1 + s) * dx, p[1] + (1 + s) * dy))
    return out if all(math.isfinite(c) for pt in out for c in pt) else None


def data_arrow(p: Pt, angle: float, length: float, unit: str, anchor: str) -> tuple[Pt, Pt] | None:
    """One XYAM arrow in data space (``dataArrow``): the displacement ``length`` at ``angle``."""
    th = math.radians(angle) if unit == "deg" else angle
    dx, dy = length * math.cos(th), length * math.sin(th)
    s = ANCHOR_SHIFT[anchor]
    out = ((p[0] + s * dx, p[1] + s * dy), (p[0] + (1 + s) * dx, p[1] + (1 + s) * dy))
    return out if all(math.isfinite(c) for pt in out for c in pt) else None


def resolve_vectors(ds: Any, spec: dict[str, Any]) -> None:
    """Replace ``spec["vectors"]`` (channel indices) by the validated look plus the rows' values
    ``a`` (end X or angle), ``b`` (end Y or magnitude), ``z`` (colour column) and the colour range
    ``lo`` / ``hi`` over every row, as colour-by has it. A look whose column is gone is dropped."""
    look = read_vectors(spec)
    n = ds.n_channels
    names = ("x2", "y2") if look and look["form"] == "xyxy" else ("angle", "mag")
    if look is None or any(look[k] >= n for k in names) or look.get("colorBy", 0) >= n:
        spec.pop("vectors", None)
        return
    look["a"] = ds.values[:, look[names[0]]].tolist()
    look["b"] = ds.values[:, look[names[1]]].tolist()
    if "colorBy" in look:
        z = np.asarray(ds.values[:, look["colorBy"]], dtype=float)
        look["z"] = z.tolist()
        fin = z[np.isfinite(z)]
        if fin.size:
            look["lo"], look["hi"] = float(fin.min()), float(fin.max())
    spec["vectors"] = look
