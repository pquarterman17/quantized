"""The radius numbers of a polar export: the centre one stands clear of the crossing spokes, and
numbers whose letters would touch are thinned to an even step (every ``m``-th ring from the rim
inwards keeps its number). Two numbers whose boxes meet, but not their letters, both stay.

The rings themselves stay; only numbers move or go. A figure whose numbers already clear each other
keeps them as they were. Pure layer: mutates the passed figure.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from itertools import combinations
from typing import Any, NamedTuple

import numpy as np
from matplotlib.ticker import FuncFormatter
from matplotlib.transforms import offset_copy

from quantized.calc.figure_probe import probe_of
from quantized.calc.figure_ring_fit import RIM_GID, blank_number, fit_ring_numbers
from quantized.calc.figure_text_ink import Box, Ink

__all__ = ["CENTRE_GID", "place_centre_label", "rethin_radius_labels", "thin_radius_labels"]

CENTRE_GID = "qz-polar-centre"
_CENTRE_PT = 3.0  # how far the centre number stands off the lines that cross there


def place_centre_label(ax: Any, theta: float, lo: float, text: str, at: float) -> None:
    """The centre's number beside the point where every spoke crosses (the canvas writes it up and
    to the right), never on it."""
    right = at < 90.0 + 1e-9 or at > 270.0 - 1e-9
    dx = _CENTRE_PT if right else -_CENTRE_PT
    ax.text(
        theta, lo, text, ha="left" if right else "right", va="bottom", gid=CENTRE_GID,
        transform=offset_copy(ax.transData, ax.figure, x=dx, y=_CENTRE_PT, units="points"),
    )


class _Number(NamedTuple):
    value: float
    art: Any
    box: Box
    beside: Any  # the text itself when it is written beside the axis, else None


def _numbers(ax: Any, renderer: Any) -> list[_Number]:
    """Every radius number, the outermost first."""

    def held(value: float, t: Any, beside: Any) -> _Number:
        b = t.get_window_extent(renderer)
        return _Number(value, t, (float(b.x0), float(b.y0), float(b.x1), float(b.y1)), beside)

    lo, hi = ax.get_ylim()
    tol = 1e-9 * max(1.0, abs(hi - lo))
    out = [
        held(float(t.get_loc()), t.label1, None)
        for t in ax.yaxis.get_major_ticks()
        if t.label1.get_visible() and t.label1.get_text() and lo - tol <= t.get_loc() <= hi + tol
    ]
    for t in ax.texts:  # the centre's number, the rim's, and any the writer moved inside
        if t.get_visible() and t.get_gid() in (RIM_GID, CENTRE_GID):
            value = float(t.xy[1] if hasattr(t, "xy") else t.get_position()[1])
            out.append(held(value, t, t))
    return sorted(out, key=lambda n: -n.value)


def _clear(numbers: Sequence[_Number], ink: Ink) -> bool:
    return not any(
        ink.touch(a.art, a.box, b.art, b.box)
        for i, a in enumerate(numbers)
        for b in numbers[i + 1 :]
    )


def _most(numbers: list[_Number], ink: Ink, more_than: int) -> list[int]:
    """Three numbers that do not touch (else two), where there are more than ``more_than`` such:
    the rim's and, by preference, the centre's, spread as evenly as they allow."""
    last = len(numbers) - 1
    for size in range(3, more_than, -1):
        for some in sorted(
            combinations(range(1, last + 1), size - 1),
            key=lambda c: (last not in c, max(np.diff((0, *c)))),
        ):
            if _clear([numbers[i] for i in (0, *some)], ink):
                return [0, *some]
    return []


def _even_step(numbers: list[_Number], ink: Ink, centred: bool) -> list[int]:
    """The rim's number and every ``m``-th ring inwards, with the smallest ``m`` at which none
    touches and three stand (else the smallest at which none touches); the centre's number joins
    them where it is clear of them, so it never costs one."""
    centre = len(numbers) - 1
    rings = centre if centred else centre + 1
    best: list[int] = []
    for m in range(1, rings + 1):
        kept = list(range(0, rings, m))
        if not _clear([numbers[i] for i in kept], ink):
            continue
        if centred and _clear([numbers[i] for i in (*kept, centre)], ink):
            kept.append(centre)
        if len(kept) >= 3:
            return kept
        best = best or kept
    return best


def _choose(numbers: list[_Number], ink: Ink) -> list[int]:
    """The numbers to drop. What stays is an even step from the rim inwards (:func:`_even_step`);
    only where no even step leaves three, any three (or two) with the rim's that clear each
    other."""
    text = numbers[-1].beside
    kept = _even_step(numbers, ink, text is not None and text.get_gid() == CENTRE_GID)
    if len(kept) < 3:
        kept = _most(numbers, ink, len(kept)) or kept
    return [i for i in range(len(numbers)) if i not in kept]


def thin_radius_labels(fig: Any, ax: Any) -> None:
    """Drop radius numbers until the letters of none touch another's."""
    probe = probe_of(fig)  # measured on a copy: a draw is not neutral to the real figure
    probe.canvas.draw()
    fit_ring_numbers(probe)  # where the writer will stand the numbers
    renderer = probe.canvas.get_renderer()  # type: ignore[attr-defined]
    if _clear(_numbers(probe.axes[fig.axes.index(ax)], renderer), Ink(probe)):
        return
    fig.canvas.draw()
    fit_ring_numbers(fig)
    numbers = _numbers(ax, fig.canvas.get_renderer())
    drop = [numbers[i] for i in _choose(numbers, Ink(fig))]
    gone = [n.value for n in drop if n.beside is None]
    for n in drop:
        if n.beside is not None:
            n.beside.set_visible(False)
    if not gone:
        return
    lo, hi = ax.get_ylim()
    tol = 1e-9 * max(1.0, abs(hi - lo))
    written = ax.yaxis.get_major_formatter()

    def keep(v: float, pos: int | None = None) -> str:
        if any(abs(v - g) <= tol for g in gone):
            return ""
        return str(written(v, pos))

    if hasattr(written, "set_locs"):
        written.set_locs([float(t) for t in ax.get_yticks()])
    ax.yaxis.set_major_formatter(FuncFormatter(keep))


def _hide_op(ai: int, ti: int) -> Callable[[Any], None]:
    def op(fig: Any) -> None:
        fig.axes[ai].texts[ti].set_visible(False)

    return op


def rethin_radius_labels(fig: Any) -> int:
    """The same rule again on a circle its legend made smaller (the probe ``fig``, legends fitted):
    what is dropped is applied and recorded in ``fig._qz_ops`` for the real figure."""
    ops: list[Callable[[Any], None]] = fig.__dict__.setdefault("_qz_ops", [])
    changed = 0
    for ai, ax in enumerate(fig.axes):
        if ax.name != "polar" or not getattr(ax.get_legend(), "_qz_gave", False):
            continue
        fig.canvas.draw()
        numbers = _numbers(ax, fig.canvas.get_renderer())
        ink = Ink(fig)
        if not numbers or _clear(numbers, ink):
            continue
        for i in _choose(numbers, ink):
            if (text := numbers[i].beside) is None:
                op = blank_number(ai, numbers[i].value)
            else:
                op = _hide_op(ai, ax.texts.index(text))
            op(fig)
            ops.append(op)
            changed += 1
    return changed
