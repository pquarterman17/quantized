"""The shapes Origin draws beyond the first eight, for the publication renderer (plan item 55, C14).

The Python twin of ``frontend/src/lib/symbolGeometry.ts``: the same unit outlines (radius 1 is half
the symbol size, y down on the canvas, flipped here because matplotlib's y runs up), built into a
matplotlib ``Path`` marker, not a font glyph. ``tests/fixtures/wire/symbol_kinds.json`` (written by
the canvas test) pins both to the same numbers.

The wire key is ``marker_kind``; ``marker_shape`` beside it holds the older fallback glyph (drawn
only by a release that does not know the kind). An unknown ``marker_kind`` is ignored: an export
never fails on a style hint.

matplotlib scales a custom ``Path`` marker so that its largest coordinate is half the marker size;
every outline here reaches 1, so a kind has the size the same ``marker_size`` gives a square.

Pure layer: no fastapi/pydantic imports."""

from __future__ import annotations

import math
from collections.abc import Mapping
from functools import cache
from typing import Any, TypeGuard

from quantized.heavy_import import heavy_imports

__all__ = ["KIND_FALLBACK", "KIND_OUTLINE", "apply_symbol_kind", "asterisk_path", "valid_kind"]

_STAR_INNER = 0.381966


def _r6(v: float) -> float:
    return round(v * 1e6) / 1e6


def _polygon(n: int) -> list[tuple[float, float]]:
    return [
        (
            _r6(math.cos(-math.pi / 2 + 2 * math.pi * k / n)),
            _r6(math.sin(-math.pi / 2 + 2 * math.pi * k / n)),
        )
        for k in range(n)
    ]


def _star() -> list[tuple[float, float]]:
    out = []
    for k in range(10):
        rad = _STAR_INNER if k % 2 else 1.0
        a = -math.pi / 2 + math.pi * k / 5
        out.append((_r6(rad * math.cos(a)), _r6(rad * math.sin(a))))
    return out


KIND_OUTLINE: dict[str, list[tuple[float, float]]] = {
    "hbar": [(-1, 0), (1, 0)],
    "vbar": [(0, -1), (0, 1)],
    "lefttriangle": [(-1, 0), (1, -1), (1, 1)],
    "righttriangle": [(1, 0), (-1, -1), (-1, 1)],
    "hexagon": _polygon(6),
    "pentagon": _polygon(5),
    "fivestar": _star(),
}
KIND_FALLBACK = {
    "hbar": "plus",
    "vbar": "plus",
    "lefttriangle": "triangle",
    "righttriangle": "triangle",
    "hexagon": "circle",
    "pentagon": "circle",
    "fivestar": "star",
}
_OPEN = ("hbar", "vbar")


@cache
def asterisk_path() -> Any:
    """The older ``star`` as the canvas draws it (``markers.markerSubpaths``): a plus and an X
    whose arms are 0.7 as long, four open segments (one shared marker: a scatter groups points by
    marker identity). matplotlib's own ``*`` is a FILLED five-point star, a different shape
    (Origin's kind 18, ``fivestar`` here)."""
    with heavy_imports("matplotlib.path"):
        from matplotlib.path import Path
    d = 0.7
    segs = [((-1, 0), (1, 0)), ((0, -1), (0, 1)), ((-d, -d), (d, d)), ((-d, d), (d, -d))]
    verts = [p for seg in segs for p in seg]
    return Path(verts, [c for _ in segs for c in (Path.MOVETO, Path.LINETO)])


def valid_kind(v: Any) -> TypeGuard[str]:
    return isinstance(v, str) and v in KIND_OUTLINE


def apply_symbol_kind(line: Any, spec: Mapping[str, Any] | None) -> None:
    """Give an already-drawn marked ``Line2D`` the outline of ``spec["marker_kind"]``.
    A line without markers, or an unknown kind, is left as it is."""
    if not isinstance(spec, Mapping) or not hasattr(line, "get_marker"):
        return
    kind = spec.get("marker_kind")
    if not valid_kind(kind) or line.get_marker() in (None, "", " ", "None", "none"):
        return
    with heavy_imports("matplotlib.path"):
        from matplotlib.path import Path
    pts = [(x, -y) for x, y in KIND_OUTLINE[kind]]
    if kind in _OPEN:
        path = Path(pts, [Path.MOVETO, Path.LINETO])
    else:
        path = Path([*pts, pts[0]], [Path.MOVETO, *[Path.LINETO] * (len(pts) - 1), Path.CLOSEPOLY])
    line.set_marker(path)
