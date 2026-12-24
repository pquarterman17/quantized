"""A note's own look in the export: font family, bold, italic, rotation and the frame's line.

The popup of a note (plan item 56) writes ``Annotation.look`` on the screen; the request carries
it as ``family``, ``bold``, ``italic``, ``rotate`` (degrees, counter-clockwise) and
``frame.width`` (points) on the annotation, the same keys the Figure Builder's annotation editor
uses. Every key absent draws the note as it always was. The rotation turns the text about the
point the note is placed by: ``rotation_mode="anchor"`` aligns the text on its anchor first,
then turns it, which is what ``frontend/src/lib/noteRotate.ts`` does on the canvas;
``tests/fixtures/wire/note_look.json`` pins both to the same numbers. A frame ``fill`` of
``"none"`` draws no background and a width of 0 no line. Pure layer: mapping in, matplotlib
keywords out.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any, TypeGuard

from quantized.calc.figure_fonts import resolve_font
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["frame_bbox", "note_look_kwargs", "rotation_degrees", "validate_note_looks", "with_look"]

_PX_TO_PT = 0.75  # one CSS px in points
_CLEAR = re.compile(r"#[0-9a-fA-F]{6}00")  # the popup's "no background": a colour with no alpha
_MAX_FAMILY = 120
_MAX_RICH = 600


def _finite(v: Any) -> TypeGuard[float]:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def with_look(ann: Mapping[str, Any]) -> Mapping[str, Any]:
    """``ann`` with its nested ``look`` (the shape of the screen's ``Annotation.look``: the Figure
    Builder's annotation editor writes it) turned into the flat keys a plot's own notes send:
    ``family``, ``color``, ``bold``, ``italic``, ``rotate`` and ``frame.width`` (``bw``). Read key
    by key like the screen reads it: a key of the wrong type or out of range is as if absent. Flat
    keys already on ``ann`` win. ``ann`` itself when it has no usable look."""
    look = ann.get("look")
    if not isinstance(look, Mapping):
        return ann
    out = dict(ann)
    fam, col = look.get("family"), look.get("color")
    if isinstance(fam, str) and 0 < len(fam) <= _MAX_FAMILY:
        out.setdefault("family", fam)
    if isinstance(col, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", col):
        out.setdefault("color", col)
    for src, dst in (("b", "bold"), ("i", "italic")):
        if look.get(src) is True:
            out.setdefault(dst, True)
    rot = look.get("rot")
    if _finite(rot) and rot != 0 and abs(rot) <= 3600:
        out.setdefault("rotate", rot)
    for key in ("dx", "dy"):  # the text's offset from its dot, em (``lib/noteOffset.ts``)
        v = look.get(key)
        if _finite(v) and abs(v) <= 200:
            out.setdefault(key, v)
    auto = look.get("auto")  # placed by Label peaks: the peak's signed height over its background
    if _finite(auto):
        out.setdefault("auto", auto)
    rich = look.get("rich")  # the text with span tags (calc.rich_spans)
    if isinstance(rich, str) and 0 < len(rich) <= _MAX_RICH:
        out.setdefault("rich", rich)
    if look.get("pulled") is True:  # the import pulled it inside its frame
        out.setdefault("pulled", True)
    bw = look.get("bw")
    frame = out.get("frame")
    if _finite(bw) and 0 <= bw <= 50 and isinstance(frame, Mapping) and "width" not in frame:
        out["frame"] = {**frame, "width": bw}
    return out


def validate_note_looks(annotations: Any) -> None:
    """Raise ``ValueError`` on a malformed look key; keys this module does not read are ignored."""
    for ann in map(with_look, annotations or ()):
        fam = ann.get("family")
        if fam is not None and (not isinstance(fam, str) or len(fam) > _MAX_FAMILY):
            raise ValueError("annotation family must be a font name")
        for key in ("bold", "italic"):
            if ann.get(key) is not None and not isinstance(ann[key], bool):
                raise ValueError(f"annotation {key} must be true or false")
        if ann.get("rotate") is not None and not _finite(ann["rotate"]):
            raise ValueError("annotation rotate must be a finite number of degrees")
        for key in ("dx", "dy"):
            if ann.get(key) is not None and (not _finite(ann[key]) or abs(ann[key]) > 200):
                raise ValueError(f"annotation {key} must be a number of em, at most 200 either way")
        if ann.get("auto") is not None and not _finite(ann["auto"]):
            raise ValueError("annotation auto must be a number")
        frame = ann.get("frame")
        width = frame.get("width") if isinstance(frame, Mapping) else None
        if width is not None and (not _finite(width) or not 0 <= width <= 50):
            raise ValueError("annotation frame width must be a number of points, 0 or more")


def rotation_degrees(ann: Mapping[str, Any]) -> float:
    """The rotation in degrees (0 when absent)."""
    r = ann.get("rotate")
    return float(r) if isinstance(r, (int, float)) and _finite(r) else 0.0


def note_look_kwargs(ann: Mapping[str, Any]) -> dict[str, Any]:
    """The ``ax.annotate`` keywords for the note's family, weight, style and rotation."""
    kw: dict[str, Any] = {}
    family = ann.get("family")
    if isinstance(family, str) and family.strip():
        res = resolve_font(family, "sans-serif")
        if res.status != "installed":
            note_figure_warning(f"Note font {family} is not installed; the note uses {res.family}.")
        kw["fontfamily"] = res.family
    if ann.get("bold"):
        kw["fontweight"] = "bold"
    if ann.get("italic"):
        kw["fontstyle"] = "italic"
    rot = rotation_degrees(ann)
    if rot:
        kw["rotation"] = rot
        kw["rotation_mode"] = "anchor"
    return kw


def frame_bbox(frame: Mapping[str, Any], fontsize: float) -> dict[str, Any]:
    """The ``bbox`` of a text box: ``pad`` is screen px around the text (``boxstyle`` pad is in
    font sizes), the fill and line default to a white card with a black border, one opacity
    scales both (the canvas' ``globalAlpha``)."""
    width = frame.get("width")
    fill = frame.get("fill") or "white"
    if isinstance(fill, str) and (fill == "none" or _CLEAR.fullmatch(fill)):
        fill = "none"  # no background (matplotlib's alpha would replace a clear colour's own)
    box: dict[str, Any] = {
        "boxstyle": f"square,pad={float(frame.get('pad', 4)) * _PX_TO_PT / fontsize}",
        "fc": fill,
        "ec": "none" if width is not None and float(width) == 0 else frame.get("stroke") or "black",
        "alpha": frame.get("opacity", 1.0),
    }
    if width is not None:
        box["lw"] = float(width)
    return box
