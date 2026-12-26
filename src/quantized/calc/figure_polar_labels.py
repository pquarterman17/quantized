"""The radius numbers of a polar export: the centre one stands clear of the crossing spokes, and
numbers that would touch are thinned to an even step (every ``m``-th ring from the rim inwards keeps
its number).

The rings themselves stay; only numbers move or go. A figure whose numbers already clear each other
keeps them as they were. Pure layer: mutates the passed figure.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from itertools import combinations
from typing import Any

import numpy as np
from matplotlib.ticker import FuncFormatter
from matplotlib.transforms import offset_copy

from quantized.calc.figure_probe import probe_of
from quantized.calc.figure_ring_fit import RIM_GID, blank_number, fit_ring_numbers

__all__ = ["CENTRE_GID", "place_centre_label", "rethin_radius_labels", "thin_radius_labels"]

CENTRE_GID = "qz-polar-centre"
_CENTRE_PT = 3.0  # how far the centre number stands off the lines that cross there
_GAP_PX_PER_PT = 1.0 / 72.0  # one point of air between two numbers


def place_centre_label(ax: Any, theta: float, lo: float, text: str, at: float) -> None:
    """The centre's number beside the point where every spoke crosses (the canvas writes it up and
    to the right), never on it."""
    right = at < 90.0 + 1e-9 or at > 270.0 - 1e-9
    dx = _CENTRE_PT if right else -_CENTRE_PT
    ax.text(
        theta, lo, text, ha="left" if right else "right", va="bottom", gid=CENTRE_GID,
        transform=offset_copy(ax.transData, ax.figure, x=dx, y=_CENTRE_PT, units="points"),
    )


def _touch(a: Any, b: Any, gap: float) -> bool:
    return bool(
        a.x0 < b.x1 + gap and b.x0 < a.x1 + gap and a.y0 < b.y1 + gap and b.y0 < a.y1 + gap
    )


def _numbers(ax: Any, renderer: Any) -> list[tuple[float, Any, Any]]:
    """Every radius number as ``(value, box, the text written beside the axis or None)``."""
    lo, hi = ax.get_ylim()
    tol = 1e-9 * max(1.0, abs(hi - lo))
    out = [
        (float(t.get_loc()), t.label1.get_window_extent(renderer), None)
        for t in ax.yaxis.get_major_ticks()
        if t.label1.get_visible() and t.label1.get_text() and lo - tol <= t.get_loc() <= hi + tol
    ]
    for t in ax.texts:  # the centre's number, the rim's, and any the writer moved inside
        if t.get_visible() and t.get_gid() in (RIM_GID, CENTRE_GID):
            value = float(t.xy[1] if hasattr(t, "xy") else t.get_position()[1])
            out.append((value, t.get_window_extent(renderer), t))
    return sorted(out, key=lambda n: -n[0])


def _clear(boxes: Sequence[Any], gap: float) -> bool:
    return not any(_touch(a, b, gap) for i, a in enumerate(boxes) for b in boxes[i + 1:])


def _most(numbers: list[tuple[float, Any, Any]], gap: float, more_than: int) -> list[int]:
    """Three numbers that do not touch (else two), where there are more than ``more_than`` such:
    the rim's and, by preference, the centre's, spread as evenly as they allow."""
    last = len(numbers) - 1
    for size in range(3, more_than, -1):
        for some in sorted(
            combinations(range(1, last + 1), size - 1),
            key=lambda c: (last not in c, max(np.diff((0, *c)))),
        ):
            if _clear([numbers[i][1] for i in (0, *some)], gap):
                return [0, *some]
    return []


def _even_step(numbers: list[tuple[float, Any, Any]], gap: float, centred: bool) -> list[int]:
    """The rim's number and every ``m``-th ring inwards, with the smallest ``m`` at which none
    touches and three stand (else the smallest at which none touches); the centre's number joins
    them where it is clear of them, so it never costs one."""
    centre = len(numbers) - 1
    rings = centre if centred else centre + 1
    best: list[int] = []
    for m in range(1, rings + 1):
        kept = list(range(0, rings, m))
        if not _clear([numbers[i][1] for i in kept], gap):
            continue
        if centred and _clear([numbers[i][1] for i in (*kept, centre)], gap):
            kept.append(centre)
        if len(kept) >= 3:
            return kept
        best = best or kept
    return best


def _choose(numbers: list[tuple[float, Any, Any]], gap: float) -> list[int]:
    """The numbers to drop. What stays is an even step from the rim inwards (:func:`_even_step`);
    only where no even step leaves three, any three (or two) with the rim's that clear each
    other."""
    text = numbers[-1][2]
    kept = _even_step(numbers, gap, text is not None and text.get_gid() == CENTRE_GID)
    if len(kept) < 3:
        kept = _most(numbers, gap, len(kept)) or kept
    return [i for i in range(len(numbers)) if i not in kept]


def thin_radius_labels(fig: Any, ax: Any) -> None:
    """Drop radius numbers until none touches another."""
    probe = probe_of(fig)  # measured on a copy: a draw is not neutral to the real figure
    probe.canvas.draw()
    fit_ring_numbers(probe)  # where the writer will stand the numbers
    renderer = probe.canvas.get_renderer()  # type: ignore[attr-defined]
    gap = _GAP_PX_PER_PT * probe.dpi
    seen = _numbers(probe.axes[fig.axes.index(ax)], renderer)
    if _clear([n[1] for n in seen], gap):
        return
    fig.canvas.draw()
    fit_ring_numbers(fig)
    numbers = _numbers(ax, fig.canvas.get_renderer())
    drop = _choose(numbers, _GAP_PX_PER_PT * fig.dpi)
    gone = [numbers[i][0] for i in drop if numbers[i][2] is None]
    for i in drop:
        if numbers[i][2] is not None:
            numbers[i][2].set_visible(False)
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
        if not numbers or _clear([n[1] for n in numbers], _GAP_PX_PER_PT * fig.dpi):
            continue
        for i in _choose(numbers, _GAP_PX_PER_PT * fig.dpi):
            value, _, text = numbers[i]
            if text is None:
                op = blank_number(ai, value)
            else:
                op = _hide_op(ai, ax.texts.index(text))
            op(fig)
            ops.append(op)
            changed += 1
    return changed
