"""Crowded tick labels of one axis: numbers are thinned, names are never dropped.

* **Numbers** (and dates, powers of ten): every k-th from the first is kept, k the smallest that
  leaves a third of an em between the kept ones; then any hidden number that clears all the
  visible ones comes back (a lone number on one piece of a broken axis, the last one at the end).
* **Names** (category names, group names): never hidden for being long. On an X axis each name is
  wrapped at its spaces into at most :data:`MAX_LINES` lines inside its slot, then drawn smaller
  (:data:`SCALES`, down to 70 %), then turned 45 degrees (90 when the slot is under one and a half
  line heights). A name is left out only when more than :data:`MAX_NAMES` of them stand on one axis
  and still do not fit, as an even step.

The labels are the figure's own artists, so the wrapped text is installed as the axis' formatter
(a tick label's text is rewritten from the formatter at every draw). Pure layer.
"""

from __future__ import annotations

import re
from typing import Any

from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.text import Text
from matplotlib.ticker import FuncFormatter

from quantized.calc.axis_typed_overlay import is_typed
from quantized.calc.figure_drawn_ticks import TOUCHING_ONLY
from quantized.heavy_import import heavy_imports

__all__ = ["MAX_LINES", "MAX_NAMES", "SCALES", "crowd_axis"]

MAX_LINES = 3
MAX_NAMES = 30
SCALES = (1.0, 0.9, 0.8, 0.7)
_NUMBERS = re.compile(r"^[\d\s\-\u2212+.,:/eE%\u00b0$()\u00d7\u00b7^]+$|mathdefault")
_EPS_PX = 1.0


def is_numbers(labs: list[Text]) -> bool:
    return all(bool(_NUMBERS.search(t.get_text().strip())) for t in labs)


def _overlap(a: Any, b: Any, gap: float = 0.0) -> bool:
    return bool(
        min(a.x1, b.x1) - max(a.x0, b.x0) > _EPS_PX - gap
        and min(a.y1, b.y1) - max(a.y0, b.y0) > _EPS_PX - gap
    )


def _crowded(labs: list[Text], rend: Any, gap: float = 0.0) -> bool:
    boxes = [t.get_window_extent(rend) for t in labs]
    return any(_overlap(a, b, gap) for a, b in zip(boxes, boxes[1:], strict=False))


def _thin(
    labs: list[Text], rend: Any, gap: float, typed: tuple[int, ...] = (), slack: float = 0.0
) -> int:
    """Hide all but every k-th, then bring back each hidden one that clears the visible ones. The
    ``typed`` ones come first: one goes only where it would lie on another typed one."""
    boxes = [t.get_window_extent(rend) for t in labs]
    shown: set[int] = set()

    def clears(i: int, room: float) -> bool:
        return not any(_overlap(boxes[i], boxes[j], room) for j in shown)

    for i in typed:
        if clears(i, -slack):
            shown.add(i)
    free = [i for i in range(len(labs)) if i not in typed and clears(i, gap)]
    step = len(free)
    for k in range(1, len(free)):
        kept = [boxes[i] for i in free[::k]]
        if not any(_overlap(a, b, gap) for a, b in zip(kept, kept[1:], strict=False)):
            step = k
            break
    shown |= set(free[:: max(step, 1)])
    for i in sorted(set(free) - shown, key=lambda i: (i != free[-1], i)):
        if clears(i, gap):
            shown.add(i)
    changed = 0
    for i, lab in enumerate(labs):
        if i not in shown:
            lab.set_visible(False)
            changed += 1
    return changed


def _set_names(axis: Any, mapping: dict[str, str]) -> None:
    old = axis.get_major_formatter()

    def fmt(v: float, pos: int | None) -> str:
        s = str(old(v, pos))
        return mapping.get(s, s)

    axis.set_major_formatter(FuncFormatter(fmt))


def _fit_names(
    fig: Figure, ax: Axes, axis: Any, labs: list[Text], horizontal: bool, rend: Any
) -> int:
    with heavy_imports("quantized.calc.figure_title_fit"):
        from quantized.calc.figure_title_fit import wrap_title

    box = ax.get_window_extent(rend)
    slot = (box.width if horizontal else box.height) / len(labs)
    gap = 0.35 * float(labs[0].get_fontsize()) * fig.dpi / 72.0
    texts = [t.get_text() for t in labs]
    sizes = [float(t.get_fontsize()) for t in labs]
    changed = 0
    if horizontal:
        for scale in SCALES:
            for t, s in zip(labs, sizes, strict=True):
                t.set_fontsize(s * scale)
            props = labs[0].get_fontproperties()

            def measure(s: str, props: Any = props) -> float:
                return float(rend.get_text_width_height_descent(s, props, False)[0])

            _set_names(axis, {x: wrap_title(x, slot * 0.95, measure) for x in texts})
            fig.canvas.draw()
            now = drawn_labels(axis)
            if len(now) == len(labs) and not _crowded(now, rend):
                return len(labs)
        # turned: the wrapping is undone, the pitch decides 45 or 90
        _set_names(axis, {})
        for t, s in zip(labs, sizes, strict=True):
            t.set_fontsize(s * SCALES[-1])
        line = 1.5 * float(labs[0].get_fontsize()) * fig.dpi / 72.0
        angle = 45.0 if slot >= line else 90.0
        for t in labs:
            t.set_rotation(angle)
            t.set_horizontalalignment("right")
            t.set_rotation_mode("anchor")
        fig.canvas.draw()
        changed = len(labs)
        if len(labs) > MAX_NAMES and slot < line * 0.7:
            return changed + _thin_turned(labs, slot, line)
        return changed
    # a vertical axis: smaller, not wrapped
    for scale in SCALES[1:]:
        for t, s in zip(labs, sizes, strict=True):
            t.set_fontsize(s * scale)
        fig.canvas.draw()
        if not _crowded(drawn_labels(axis), rend):
            return len(labs)
    if len(labs) > MAX_NAMES:
        return _thin(drawn_labels(axis), rend, gap)
    return len(labs)


def _thin_turned(labs: list[Text], slot: float, line: float) -> int:
    step = max(2, int(line * 0.7 / max(slot, 1.0)) + 1)
    n = 0
    for i, t in enumerate(labs):
        if i % step:
            t.set_visible(False)
            n += 1
    return n


def drawn_labels(axis: Any) -> list[Text]:
    with heavy_imports("quantized.calc.figure_tick_fit"):
        from quantized.calc.figure_tick_fit import drawn_ticks

    def start(t: Text) -> float:
        return float(t.get_position()[0] if axis.axis_name == "x" else t.get_position()[1])

    return sorted(drawn_ticks(axis), key=start)


def crowd_axis(fig: Figure, ax: Axes, axis: Any, horizontal: bool, rend: Any) -> int:
    """Fix the crowded labels of one axis; returns how many labels it changed."""
    labs = drawn_labels(axis)
    if len(labs) < 2:
        return 0
    if is_numbers(labs):
        # numbers are thinned when they come within the gap (screen: lib/tickLabelThin.ts)
        gap = 0.35 * float(labs[0].get_fontsize()) * fig.dpi / 72.0
        if getattr(axis, TOUCHING_ONLY, False):  # the screen's own probability ticks
            gap = 0.0
        along = 0 if axis.axis_name == "x" else 1
        at = [float(t.get_position()[along]) for t in labs]
        typed = tuple(i for i, v in enumerate(at) if is_typed(axis, v))
        # stacked numbers' boxes carry room the digits do not use (a fifth of an em)
        slack = 0.0 if along == 0 else 0.2 * float(labs[0].get_fontsize()) * fig.dpi / 72.0
        return _thin(labs, rend, gap, typed, slack) if _crowded(labs, rend, gap) else 0
    if not _crowded(labs, rend):
        return 0  # names: a real overlap is the only trigger
    return _fit_names(fig, ax, axis, labs, horizontal, rend)
