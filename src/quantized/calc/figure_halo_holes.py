"""Holes in a text halo: the halo is clipped round the tick marks and numbers under it.

Drawing those again over the halo instead printed every one of them twice, which darkens the
glyph edges so the number reads bold. Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["set_holes"]

_Rect = tuple[float, float, float, float]  # x0, y0, x1, y1 in display units


def _around(bounds: _Rect, holes: Sequence[_Rect]) -> list[_Rect]:
    """``bounds`` minus ``holes`` as rectangles that do not overlap (so no winding rule matters)."""
    bx0, by0, bx1, by1 = bounds
    cuts = sorted({bx0, bx1, *(min(max(x, bx0), bx1) for h in holes for x in (h[0], h[2]))})
    out: list[_Rect] = []
    for left, right in zip(cuts, cuts[1:], strict=False):
        low = by0
        for y0, y1 in sorted((h[1], h[3]) for h in holes if h[0] < right and h[2] > left):
            if y0 > low:
                out.append((left, low, right, min(y0, by1)))
            low = max(low, y1)
        if low < by1:
            out.append((left, low, right, by1))
    return out


def set_holes(text: Any, keep: Sequence[Any], renderer: Any) -> Callable[[], None] | None:
    """Clip ``text`` (about to be drawn as a halo) so it paints nothing over the artists ``keep``;
    returns the call that puts its clipping back, or None where there is nothing to keep."""
    if not keep:
        return None
    with heavy_imports(  # the app starts without them
        "matplotlib.path", "matplotlib.transforms", "quantized.calc.figure_ink_hits"
    ):
        from matplotlib.path import Path
        from matplotlib.transforms import IdentityTransform

        from quantized.calc.figure_ink_hits import tick_box

    fig = text.figure
    holes: list[_Rect] = []
    for artist in keep:
        if hasattr(artist, "get_text"):
            box = artist.get_window_extent(renderer)
        else:
            box = tick_box(artist, fig.dpi)
        if box is not None:
            holes.append((box.x0, box.y0, box.x1, box.y1))
    if not holes:
        return None

    verts: list[tuple[float, float]] = []
    codes: list[Any] = []
    whole = fig.bbox
    for x0, y0, x1, y1 in _around((whole.x0, whole.y0, whole.x1, whole.y1), holes):
        verts += [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
        codes += [Path.MOVETO, Path.LINETO, Path.LINETO, Path.LINETO, Path.CLOSEPOLY]
    on, old = text.get_clip_on(), text._clippath
    clip = Path(verts, codes)
    # Agg keeps the last clip mask by the path's address: one that is freed and followed by another
    # at the same address would clip with the old holes (a tick mark hidden, or not, at random)
    fig.__dict__.setdefault("_qz_hole_paths", []).append(clip)
    text.set_clip_path(clip, IdentityTransform())
    text.set_clip_on(True)

    def restore() -> None:
        text._clippath = old
        text._clipon = on

    return restore
