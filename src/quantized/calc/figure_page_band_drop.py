"""What a framed page gives up when a band still does not fit at the smallest scale
(``figure_page_bands.framed_band_plan``; the screen's twin is in ``lib/panelBandScale.ts``).

A number that belongs to an axis is the last to go: the title shrinks first (never under the size
of its tick numbers), then loses a wrapped title's extra lines, then goes; only numbers that do not
fit on their own are dropped, and the title is then tried again without them."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import Any

__all__ = [
    "DROP_LINES",
    "DROP_TICKS",
    "DROP_TITLE",
    "GLYPH_EM",
    "MIN_TITLE_CHARS",
    "cut_titles",
    "drop_until_clear",
    "title_floor",
]

DROP_TICKS = 1
DROP_TITLE = 2
DROP_LINES = 4  # a wrapped title keeps ONE line (cut to its panel) before it is dropped
GLYPH_EM = 0.58
MIN_TITLE_CHARS = 6
FIT_STEP = 0.15  # the steps a crowded title shrinks by
NO_TITLE_TIGHT = 0.99  # the fit of a crowded X axis without a title (close numbers)
_UNKNOWN_FLOOR = 0.65  # the floor of a title whose tick numbers' size is not known


def title_floor(f: Any, x: bool) -> float:
    """The smallest a crowded title is taken to, against the page's scale: the size of its own
    tick numbers."""
    title, tick = (f.x_title_px, f.x_tick_px) if x else (f.y_title_px, f.y_tick_px)
    if not title:
        return 1.0
    return float(round(min(1.0, (tick or _UNKNOWN_FLOOR * title) / title) + 1e-9, 2))


def drop_until_clear(
    frames: Sequence[Any],
    evaluate: Callable[..., Any],
    fit: Any,
    x_drop: list[int],
    y_drop: list[int],
    x_fit: list[float],
    y_fit: list[float],
) -> Any:
    """Take from the colliding panels until no band or title collides, writing the drops and title
    sizes into the four lists. ``evaluate(x_drop, y_drop, x_fit=, y_fit=)`` judges a state.
    Returns the last judgement."""
    for _ in range(40):
        if not (fit.bands or fit.titles):
            break
        before = (list(x_drop), list(y_drop), list(x_fit), list(y_fit))
        for axis, i in dict.fromkeys(fit.bands):
            x = axis == "x"
            f = frames[i]
            d, size = (x_drop, x_fit) if x else (y_drop, y_fit)
            titled = (f.x_title_len if x else f.y_title_len) > 0 and not d[i] & DROP_TITLE
            floor = title_floor(f, x)
            if titled and size[i] > floor:
                size[i] = max(floor, round(size[i] - FIT_STEP, 2))
            elif titled and (f.x_lines if x else f.y_lines) > 1 and not d[i] & DROP_LINES:
                d[i] |= DROP_LINES
            elif titled or d[i] & DROP_TICKS:
                d[i] |= DROP_TITLE
            elif x and size[i] >= 1:  # no title: the screen tightens the numbers first
                size[i] = NO_TITLE_TIGHT
            else:
                d[i] = DROP_TICKS
                size[i] = 1.0
        for axis, i in fit.titles:
            (x_drop if axis == "x" else y_drop)[i] |= DROP_TITLE
        if (x_drop, y_drop, x_fit, y_fit) == before:
            break
        fit = evaluate(x_drop, y_drop, x_fit=x_fit, y_fit=y_fit)
        assert fit is not None
    return fit


def cut_titles(
    frames: Sequence[Any],
    rects: Sequence[Any],
    out: Sequence[Any],
    scale: float,
    drops_xy: tuple[list[int], list[int]],
    fits_xy: tuple[list[float], list[float]],
    clip: bool,
) -> tuple[list[int | None], list[int | None]]:
    """The most characters each x / y title may keep (None = all), dropping a title (into the drop
    lists) where too little would remain."""
    x_drop, y_drop = drops_xy
    x_fit, y_fit = fits_xy
    x_chars: list[int | None] = [None] * len(frames)
    y_chars: list[int | None] = [None] * len(frames)
    for i, f in enumerate(frames):  # a title kept to ONE line is cut to its panel, clip or not
        if f.inset:
            continue
        _left, _top, width, height = rects[i]
        for axis in ("x", "y"):
            drops = x_drop if axis == "x" else y_drop
            if not drops[i] & DROP_LINES or drops[i] & DROP_TITLE:
                continue
            px = f.x_title_px if axis == "x" else f.y_title_px
            size = scale * (x_fit if axis == "x" else y_fit)[i]
            chars = math.floor((width if axis == "x" else height) / (GLYPH_EM * px * size))
            if chars < MIN_TITLE_CHARS:
                drops[i] |= DROP_TITLE
            else:
                (x_chars if axis == "x" else y_chars)[i] = chars
    if clip:
        for i, f in enumerate(frames):
            if f.inset:
                continue
            left, top, width, height = rects[i]
            o = out[i]
            for axis in ("x", "y"):
                total = f.x_title_len if axis == "x" else f.y_title_len
                px = f.x_title_px if axis == "x" else f.y_title_px
                drops = x_drop if axis == "x" else y_drop
                if total <= 0 or drops[i] & (DROP_TITLE | DROP_LINES):
                    continue
                avail = (width + o[0] + o[2] if axis == "x" else height + o[1] + o[3]) - 6
                size = scale * (x_fit if axis == "x" else y_fit)[i]
                if total * size <= avail:
                    continue
                chars = math.floor(avail / (GLYPH_EM * px * size))
                if chars < MIN_TITLE_CHARS:
                    drops[i] |= DROP_TITLE
                else:
                    (x_chars if axis == "x" else y_chars)[i] = chars
    return x_chars, y_chars
