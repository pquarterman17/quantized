"""An error bar over a bar of its own colour stays seen (the canvas twin is ``frontend/src/lib/barWhiskerInk.ts``).

When the whisker's ink is nearly the bar's face (a black whisker on a black bar) the part of the
whisker that lies on the bar is drawn again in the contrast ink of that face, clipped to the bar. The
part off the bar keeps the ink, and a bar whose face is plainly different from the ink is left exactly
as it was. Both sides read ``tests/fixtures/wire/bar_whisker_ink.json``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["WHISKER_MIN_CONTRAST", "paint_whiskers_on_bars", "whisker_inside_ink"]

WHISKER_MIN_CONTRAST = 1.8
_DARK = "#000000"
_LIGHT = "#ffffff"
Rgb = tuple[float, float, float]


def _lum(c: Rgb) -> float:
    def lin(v: float) -> float:
        s = min(1.0, max(0.0, v / 255.0))
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])


def _ratio(a: Rgb, b: Rgb) -> float:
    la, lb = _lum(a), _lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def whisker_inside_ink(ink: Rgb, face: Rgb, alpha: float, paper: Rgb) -> str | None:
    """The ink for the part of a whisker on a bar (``face`` at ``alpha`` over ``paper``, seen against
    ``ink``; colours 0..255), or None when the whisker's own ink reads on the bar."""
    if not math.isfinite(alpha) or alpha <= 0:
        return None
    a = min(1.0, alpha)
    seen: Rgb = (
        face[0] * a + paper[0] * (1 - a),
        face[1] * a + paper[1] * (1 - a),
        face[2] * a + paper[2] * (1 - a),
    )
    if _ratio(ink, seen) >= WHISKER_MIN_CONTRAST:
        return None
    return _DARK if _ratio(seen, (0, 0, 0)) >= _ratio(seen, (255, 255, 255)) else _LIGHT


def paint_whiskers_on_bars(
    ax: Any, bars: Any, x: Sequence[float], tops: Sequence[float], errs: Any, ink: str = "k"
) -> None:
    """Draw the contrast-ink copy of the whiskers of ``bars`` (a BarContainer made with ``yerr``) on
    the bars that need it; no other artist is touched."""
    if errs is None or getattr(bars, "errorbar", None) is None:
        return
    with heavy_imports("matplotlib.colors", "matplotlib.lines"):
        from matplotlib.colors import to_rgb
        from matplotlib.lines import Line2D

    ink_rgb = tuple(255.0 * v for v in to_rgb(ink))
    paper = tuple(255.0 * v for v in to_rgb(ax.get_facecolor()))
    cols = bars.errorbar.lines[2]
    width = float(cols[0].get_linewidth()[0]) if cols else 1.0
    z = float(cols[0].get_zorder()) + 0.01 if cols else 2.5
    for i, patch in enumerate(bars.patches):
        e = float(errs[i]) if i < len(errs) else math.nan
        top = float(tops[i])
        if not (math.isfinite(e) and math.isfinite(top)):
            continue
        r, g, b, a = patch.get_facecolor()
        inside = whisker_inside_ink(ink_rgb, (255 * r, 255 * g, 255 * b), a, paper)  # type: ignore[arg-type]
        if inside is None:
            continue
        for ys, mark in (([top - e, top + e], None), ([top - e], "_"), ([top + e], "_")):
            xs = [float(x[i])] * len(ys)
            line = Line2D(xs, ys, color=inside, linewidth=width if mark is None else 0, marker=mark,
                          markersize=6, markeredgewidth=width, zorder=z)
            ax.add_line(line)
            line.set_clip_path(patch)
