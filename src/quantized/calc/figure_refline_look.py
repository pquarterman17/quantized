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
_PX_TO_PT = 0.75
_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def _num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def validate_ref_look(rl: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a malformed look key; keys this module does not read are ignored."""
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


def has_label_look(rl: Mapping[str, Any]) -> bool:
    """Whether the line's label has a place of its own (else it stands where every label does)."""
    return rl.get("label_pos") is not None or rl.get("label_side") is not None


def label_spec(axis: str, pos: str = "s", side: str = "a") -> dict[str, Any]:
    """Where a label stands: ``frac`` along the plot (x for a horizontal line, y up for a vertical
    one), ``dx`` / ``dy`` px offsets (canvas, y down), ``dy_em`` in font heights, ``ha`` / ``va``.
    """
    if axis in ("y", "y2"):
        table = {"s": (0.0, "left", 4), "m": (0.5, "center", 0), "e": (1.0, "right", -4)}
        frac, ha, dx = table[pos]
        va, dy = ("bottom", -3) if side == "a" else ("top", 3)
        return {"frac": frac, "ha": ha, "va": va, "dx": dx, "dy": dy, "dy_em": 0}
    ha, dx = ("left", 3) if side == "a" else ("right", -3)
    if pos == "s":
        return {"frac": 1.0, "ha": ha, "va": "baseline", "dx": dx, "dy": 0, "dy_em": 1}
    if pos == "m":
        return {"frac": 0.5, "ha": ha, "va": "center", "dx": dx, "dy": 0, "dy_em": 0}
    return {"frac": 0.0, "ha": ha, "va": "baseline", "dx": dx, "dy": -4, "dy_em": 0}


def draw_ref_label(
    ax: Any, rl: Mapping[str, Any], value: float, color: str, fontsize: float
) -> Any:
    """Draw the line's label (``label``, already resolved) where ``label_spec`` puts it."""
    text = rl.get("label")
    if not isinstance(text, str) or not text:
        return None
    sp = label_spec(str(rl["axis"]), rl.get("label_pos") or "s", rl.get("label_side") or "a")
    vertical = rl["axis"] == "x"
    xy = (value, sp["frac"]) if vertical else (sp["frac"], value)
    transform = ax.get_xaxis_transform() if vertical else ax.get_yaxis_transform()
    # canvas px -> points, y flipped (offsets grow upward); a font height is `fontsize` pt
    dy_pt = -(sp["dy"] * _PX_TO_PT + sp["dy_em"] * fontsize)
    return ax.annotate(
        text,
        xy=xy,
        xycoords=transform,
        xytext=(sp["dx"] * _PX_TO_PT, dy_pt),
        textcoords="offset points",
        ha=sp["ha"],
        va=sp["va"],
        fontsize=fontsize,
        color=color,
        alpha=float(rl["opacity"]) if rl.get("opacity") is not None else None,
        annotation_clip=False,
    )
