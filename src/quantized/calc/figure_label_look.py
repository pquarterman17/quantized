"""The look of a curve's point labels in an export (wave 53).

``overrides.point_labels.looks = {"<series>": {position, offset, size, font, color, angle}}``
(the canvas' ``lib/curveLabels.ts``; ``tests/fixtures/wire/curve_label_look.json`` pins
the slot rule on both sides). A series without a look is drawn as every label always was:
small, up and to the right by 3 pt, in the curve's colour. A bad value of any key reads as absent.

* ``position`` -- ``above``, ``below``, ``left``, ``right`` or ``centre``: the text stands centred
  on that side of the point; without it the label takes the diagonal slot (up and right, by its
  baseline) at the offset;
* ``offset`` -- points from the point, 0 to 40 (3 when absent);
* ``size`` -- points, 4 to 72 (matplotlib "x-small" when absent);
* ``font`` -- a family name (resolved like a note's); ``color`` -- ``#rrggbb``;
* ``angle`` -- degrees counter-clockwise, -90 to 90, about the label's anchor.

Pure layer.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_fonts import resolve_font
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["LABEL_POSITIONS", "label_slot", "read_look", "read_looks", "text_kwargs"]

LABEL_POSITIONS = ("above", "below", "left", "right", "centre")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_DEFAULT_OFFSET = 3.0
_VA = {"middle": "center", "top": "top", "bottom": "bottom", "baseline": "baseline"}


def _num(v: Any, lo: float, hi: float) -> bool:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool)
    return ok and math.isfinite(v) and lo <= v <= hi


def read_look(raw: Any) -> dict[str, Any] | None:
    """The validated look of one series, or ``None`` (no look)."""
    if not isinstance(raw, Mapping):
        return None
    out: dict[str, Any] = {}
    if raw.get("position") in LABEL_POSITIONS:
        out["position"] = raw["position"]
    if _num(raw.get("offset"), 0, 40):
        out["offset"] = float(raw["offset"])
    if _num(raw.get("size"), 4, 72):
        out["size"] = float(raw["size"])
    font = raw.get("font")
    if isinstance(font, str) and font.strip() and len(font) <= 80:
        out["font"] = font
    color = raw.get("color")
    if isinstance(color, str) and _HEX.match(color):
        out["color"] = color.lower()
    angle = raw.get("angle")
    if _num(angle, -90, 90) and angle != 0:
        out["angle"] = float(angle)  # type: ignore[arg-type]
    return out or None


def read_looks(raw: Any) -> dict[int, dict[str, Any]]:
    """``{series: look}`` of ``point_labels.looks``; ``ValueError`` when it is not a mapping."""
    if raw is None:
        return {}
    if not isinstance(raw, Mapping):
        raise ValueError("point_labels looks must be {series index: look}")
    out: dict[int, dict[str, Any]] = {}
    for key, value in raw.items():
        try:
            s = int(key)
        except (TypeError, ValueError):
            continue
        look = read_look(value)
        if look is not None and s >= 0:
            out[s] = look
    return out


def label_slot(look: Mapping[str, Any] | None) -> tuple[float, float, str, str]:
    """``(dx, dy, ha, va)``: the anchor's offset from the point in points (right and up are
    positive) and the text's alignment, in matplotlib's names."""
    d = float((look or {}).get("offset", _DEFAULT_OFFSET))
    pos = (look or {}).get("position")
    slots = {
        "above": (0.0, d, "center", "bottom"),
        "below": (0.0, -d, "center", "top"),
        "left": (-d, 0.0, "right", "center"),
        "right": (d, 0.0, "left", "center"),
        "centre": (0.0, 0.0, "center", "center"),
    }
    return slots.get(str(pos), (d, d, "left", "baseline"))


def text_kwargs(look: Mapping[str, Any] | None) -> dict[str, Any]:
    """The ``ax.annotate`` keywords of a look; ``{}`` for none (today's label)."""
    if not look:
        return {}
    dx, dy, ha, va = label_slot(look)
    kw: dict[str, Any] = {"xytext": (dx, dy), "ha": ha, "va": va}
    if "size" in look:
        kw["fontsize"] = look["size"]
    if "color" in look:
        kw["color"] = look["color"]
    if "font" in look:
        res = resolve_font(look["font"], "sans-serif")
        if res.status != "installed":
            font = look["font"]
            note_figure_warning(f"Label font {font} is not installed; labels use {res.family}.")
        kw["fontfamily"] = res.family
    if "angle" in look:
        kw["rotation"] = look["angle"]
        kw["rotation_mode"] = "anchor"
    return kw
