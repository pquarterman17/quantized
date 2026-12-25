"""A reference line's own look in the export (plan item 56, P77) and a region shade's opacity (P76).

The popup of a reference line writes ``RefLine.look`` on the screen
(``frontend/src/lib/refLineLook.ts``); the request carries it as flat keys on the line: ``color``,
``width``, ``dash_style`` (``"solid"`` or a name of the shape dash list), ``opacity``,
``label_pos`` (``s``, ``m``, ``e``) and ``label_side`` (``a``, ``b``); the label text is already
resolved on the wire. Every key absent draws the line as it always was: dashed black, 1 pt.
A label with no place of its own stands beside its line at the top of the plot, as on the
canvas (``calc.figure_refline_labels``).
``tests/fixtures/wire/refline_look.json`` pins this module and the canvas to the same label
placement and dash. Pure layer.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any

from matplotlib.lines import Line2D

from quantized.calc.figure_refline_box import halo, inward_reach_pt, offset_pt, refresh_halo
from quantized.calc.figure_shape_look import DASHES_PT

__all__ = [
    "LEGACY_DASH",
    "draw_ref_label",
    "has_label_look",
    "label_spec",
    "ref_line_style",
    "validate_ref_look",
]

#: The dash every reference line had, canvas px (on, off).
LEGACY_DASH = (5.0, 4.0)
_LINE_GAP = 4  # px of clear space between a label's box and its own line
_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def _num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def validate_ref_look(rl: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a malformed look key; keys this module does not read are ignored."""
    if rl.get("edge") not in (None, "from", "to"):
        raise ValueError("ref_lines edge must be 'from' or 'to'")
    color = rl.get("color")
    if color is not None and not (isinstance(color, str) and _HEX.fullmatch(color)):
        raise ValueError("ref_lines color must be a '#RRGGBB' color string")
    width = rl.get("width")
    if width is not None and (not _num(width) or not 0 < width <= 50):
        raise ValueError("ref_lines width must be a number in (0, 50]")
    opacity = rl.get("opacity")
    if opacity is not None and (not _num(opacity) or not 0 <= opacity <= 1):
        raise ValueError("ref_lines opacity must be between 0 and 1")
    ds = rl.get("dash_style")
    if ds is not None and not (isinstance(ds, str) and (ds == "solid" or ds in DASHES_PT)):
        raise ValueError("ref_lines dash_style must be 'solid' or a dash name")
    pos = rl.get("label_pos")
    if pos is not None and not (isinstance(pos, str) and pos in ("s", "m", "e")):
        raise ValueError("ref_lines label_pos must be 's', 'm' or 'e'")
    side = rl.get("label_side")
    if side is not None and not (isinstance(side, str) and side in ("a", "b")):
        raise ValueError("ref_lines label_side must be 'a' or 'b'")


def ref_line_style(
    rl: Mapping[str, Any], default_color: str, default_width: float
) -> dict[str, Any]:
    """The ``axvline`` / ``axhline`` keywords for the line's colour, width, dash and opacity. The
    dash kind is its absolute pattern in points divided by the width (matplotlib multiplies it);
    the dash every line had keeps its length on a wider line too, as on the canvas."""
    width = float(rl["width"]) if rl.get("width") is not None else default_width
    style = rl.get("dash_style")
    kw: dict[str, Any] = {"color": rl.get("color") or default_color, "linewidth": width}
    if style == "solid":
        kw["linestyle"] = "-"
    else:
        kw["dashes"] = tuple(p / width for p in DASHES_PT[style]) if style else tuple(
            p * default_width / width for p in LEGACY_DASH
        )
    if rl.get("opacity") is not None:
        kw["alpha"] = float(rl["opacity"])
    return kw


def edge_fraction(rl: Mapping[str, Any]) -> float | None:
    """The axes fraction of a frame-edge line (``edge``: "from" is the left or bottom edge, "to"
    the right or top one), or ``None`` for a line at a value."""
    edge = rl.get("edge")
    return None if edge is None else {"from": 0.0, "to": 1.0}[str(edge)]


def draw_edge_line(ax: Any, axis: str, frac: float, style: Mapping[str, Any]) -> None:
    """A line along the whole edge of the axes: in axes terms, so no later limit moves it, above
    the spine it lies on (zorder 2.6) and not halved by the clip."""
    at, along = [frac, frac], [0.0, 1.0]
    xs, ys = (at, along) if axis == "x" else (along, at)
    ax.add_line(Line2D(xs, ys, transform=ax.transAxes, clip_on=False, zorder=2.6, **style))


def has_label_look(rl: Mapping[str, Any]) -> bool:
    """Whether the line's label has a place of its own (else it stands where every label does)."""
    return rl.get("label_pos") is not None or rl.get("label_side") is not None


def label_spec(axis: str, pos: str = "s", side: str = "a") -> dict[str, Any]:
    """Where a label stands: ``frac`` along the plot (x for a horizontal line, y up for a vertical
    one), ``dx`` / ``dy`` px clearances (canvas, y down) of the label's BOX (the text and its
    halo pad) from its line or from the frame, ``ha`` / ``va`` and ``tick``, the frame side
    whose inward tick marks the box also stays clear of (``""`` for none).
    """
    if axis in ("y", "y2"):
        table = {
            "s": (0.0, "left", 2, "left"),
            "m": (0.5, "center", 0, ""),
            "e": (1.0, "right", -2, "right"),
        }
        frac, ha, dx, tick = table[pos]
        va, dy = ("bottom", -_LINE_GAP) if side == "a" else ("top", _LINE_GAP)
        return {"frac": frac, "ha": ha, "va": va, "dx": dx, "dy": dy, "tick": tick}
    ha, dx = ("left", _LINE_GAP) if side == "a" else ("right", -_LINE_GAP)
    if pos == "s":
        return {"frac": 1.0, "ha": ha, "va": "top", "dx": dx, "dy": 2, "tick": "top"}
    if pos == "m":
        return {"frac": 0.5, "ha": ha, "va": "center", "dx": dx, "dy": 0, "tick": ""}
    return {"frac": 0.0, "ha": ha, "va": "bottom", "dx": dx, "dy": -2, "tick": "bottom"}


def draw_ref_label(
    ax: Any,
    rl: Mapping[str, Any],
    value: float,
    color: str,
    fontsize: float,
    *,
    follow_ticks: bool = True,
) -> Any:
    """Draw the line's label (``label``, already resolved) where ``label_spec`` puts it, on a
    halo in the plot's colour and clear of the tick marks as they are when the figure is drawn.
    ``follow_ticks=False`` leaves the offset to the caller (``stand_in_rows``)."""
    text = rl.get("label")
    if not isinstance(text, str) or not text:
        return None
    sp = label_spec(str(rl["axis"]), rl.get("label_pos") or "s", rl.get("label_side") or "a")
    vertical = rl["axis"] == "x"
    xy = (value, sp["frac"]) if vertical else (sp["frac"], value)
    transform = ax.get_xaxis_transform() if vertical else ax.get_yaxis_transform()
    note = ax.annotate(
        text,
        xy=xy,
        xycoords=transform,
        xytext=offset_pt(sp, fontsize, inward_reach_pt(ax, sp["tick"]) if sp["tick"] else 0.0),
        textcoords="offset points",
        ha=sp["ha"],
        va=sp["va"],
        fontsize=fontsize,
        color=color,
        alpha=float(rl["opacity"]) if rl.get("opacity") is not None else None,
        path_effects=halo(ax, fontsize),
        annotation_clip=False,
    )
    if follow_ticks:
        place = note.update_positions

        def settle(renderer: Any) -> None:
            if sp["tick"]:
                note.xyann = offset_pt(sp, fontsize, inward_reach_pt(ax, sp["tick"]))
            refresh_halo(note)
            place(renderer)

        note.update_positions = settle
    return note
