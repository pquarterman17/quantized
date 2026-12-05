"""Significance brackets and compact letters over the categorical stat figures
(box / violin / strip / grouped bar), gap audit 8 lane SIG.

The export twin of the Canvas stage's ``statDrawComparisons.ts``. The statistics
and the LAYOUT are the client's (``lib/statComparisons`` + ``Stage/
statCompareLayout``: which pairs, which letters, and where, in axis slots and
data-value coordinates); this module only draws what it is given, so screen and
figure cannot disagree and there is no second test engine here. The footnote
naming the test and correction (``note``) rides the same payload
(``calc.figure_group_notes.footnote_text``).

Payload (``comparisons``)::

    {"note": str,
     "brackets": [{"a": slot, "b": slot, "y": value, "label": str}, ...],
     "letters":  [{"slot": slot, "y": value, "text": str}, ...],
     "tick": value-units, "top": value,
     "look": {"family", "size", "bold", "color", "line_width"}}   # optional, see ``_look``

Slots index the axis's category positions (``positions[slot]`` is the x of that
slot: box/violin/strip ticks, or a bar's category centre). Anything out of range
is refused (``ValueError``) rather than drawn wrongly.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import matplotlib

from quantized.calc.figure_fonts import resolve_font

__all__ = ["comparison_note", "draw_comparisons", "room_above"]


def comparison_note(comparisons: dict[str, Any] | None) -> str | None:
    """The footnote line of a payload (``None`` when absent or blank)."""
    note = (comparisons or {}).get("note")
    return str(note) if note else None


def _slot(positions: Sequence[float], i: Any, what: str) -> float:
    if not isinstance(i, int) or isinstance(i, bool) or not 0 <= i < len(positions):
        raise ValueError(
            f"comparison {what} slot {i!r} is outside the {len(positions)} plotted slots"
        )
    return float(positions[i])


def _finite(v: Any, what: str) -> float:
    f = float(v)
    if not math.isfinite(f):
        raise ValueError(f"comparison {what} must be finite")
    return f


def _look(comparisons: dict[str, Any]) -> dict[str, Any]:
    """The text and line kwargs of the payload's ``look`` (empty = the plain look: the
    ``small`` font, black, 1 pt). ``size`` is in points, as the screen's popup reads it."""
    look = comparisons.get("look") or {}
    text: dict[str, Any] = {"fontsize": "small", "color": look.get("color") or "black"}
    if look.get("size") is not None:
        text["fontsize"] = float(look["size"])
    if look.get("bold"):
        text["fontweight"] = "bold"
    if look.get("family"):
        res = resolve_font(str(look["family"]), "sans-serif")
        text["fontfamily"] = (
            [res.family] if res.family == "DejaVu Sans" else [res.family, "DejaVu Sans"]
        )
    line = {
        "color": look.get("color") or "black",
        "linewidth": float(look.get("line_width") or 1.0),
    }
    return {"text": text, "line": line}


def draw_comparisons(
    ax: Any,
    comparisons: dict[str, Any] | None,
    positions: Sequence[float],
) -> None:
    """Draw the payload's brackets (a line with two end ticks, its label above)
    and letters into ``ax``, then widen the y-limits to hold ``top`` (label
    headroom included) so nothing is clipped. ``None`` / empty: no-op."""
    if not comparisons:
        return
    brackets = comparisons.get("brackets") or []
    letters = comparisons.get("letters") or []
    if not brackets and not letters:
        return
    tick = _finite(comparisons.get("tick", 0.0), "tick")
    kw = _look(comparisons)
    for b in brackets:
        x1, x2 = _slot(positions, b["a"], "bracket"), _slot(positions, b["b"], "bracket")
        y = _finite(b["y"], "bracket y")
        ax.plot(
            [x1, x1, x2, x2],
            [y - tick, y, y, y - tick],
            **kw["line"],
            solid_joinstyle="miter",
            zorder=6,
            gid="significance-bracket",
        )
        ax.annotate(
            str(b["label"]),
            ((x1 + x2) / 2, y),
            xytext=(0, 1),
            textcoords="offset points",
            ha="center",
            va="bottom",
            **kw["text"],
            annotation_clip=False,
            zorder=6,
            gid="significance-label",
        )
    for t in letters:
        x = _slot(positions, t["slot"], "letter")
        ax.annotate(
            str(t["text"]),
            (x, _finite(t["y"], "letter y")),
            xytext=(0, 1),
            textcoords="offset points",
            ha="center",
            va="bottom",
            **kw["text"],
            annotation_clip=False,
            zorder=6,
            gid="significance-letter",
        )
    top = comparisons.get("top")
    if top is not None and math.isfinite(float(top)):
        lo, hi = ax.get_ylim()
        if float(top) > hi:
            ax.set_ylim(lo, float(top))
    _room_above_text(ax, [float(b["y"]) for b in brackets] + [float(t["y"]) for t in letters], kw)


_LINE = 1.3  # a text line is this many font sizes tall
_ABOVE_PT = 5.0  # clear space the highest text keeps below the top frame line (point)


def _room_above_text(ax: Any, ys: list[float], kw: dict[str, Any]) -> None:
    size = kw["text"]["fontsize"]
    small = 0.833 * float(matplotlib.rcParams["font.size"])  # matplotlib's "small"
    room_above(ax, ys, float(size) if isinstance(size, int | float) else small, 1.0)


def room_above(ax: Any, ys: list[float], pt: float, offset_pt: float) -> None:
    """Widen the value axis so the highest mark's TEXT stands clear of the top frame line.

    The layout (``top``) reserves a share of the value span for the text, which is less than the
    text is tall in a small figure, so a label like ``n.s.`` sat on the frame line."""
    if not ys:
        return
    height_pt = pt * _LINE + offset_pt + _ABOVE_PT  # the line, its offset and the clear space
    frame = ax.get_position().height * ax.figure.get_figheight() * 72.0
    share = height_pt / frame if frame > 0 else 0.0
    if not 0.0 < share < 0.9:
        return
    lo, hi = ax.get_ylim()
    if ax.get_yscale() != "linear" or hi < lo:
        return
    need = (max(ys) - lo * share) / (1.0 - share)  # the top at which that text just fits
    if need > hi:
        ax.set_ylim(lo, need)
