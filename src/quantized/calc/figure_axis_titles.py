"""Axis-title Format + drag on export (``overrides["axis_titles"]``).

The canvas draws each axis title with its right-click Format choices (size,
bold, italic -- ``PlotView.axisLabelStyles``) at its dragged offset
(``PlotView.axisLabelOffsets``); the request carries both as
``FigureRequest.axis_label_styles``/``axis_label_offsets``, which the route
folds into the override bag as ONE per-axis map (``routes.export_figures_schema
.request_overrides``)::

    {"x": {"size": 14, "bold": True, "italic": False, "offset": [dx, dy]},
     "y": {...}, "y2": {...}}

The look (``family``, ``color``, ``rotation``, ``hidden``): a ``hidden`` title is emptied, so the
layout takes its room back; ``rotation`` is the angle in degrees counter-clockwise (the screen's
convention, 0 flat, 90 reading upward) and the title is aligned by the INNER edge of its turned
box, which is what the screen draws.

Units: ``size`` is the title's font size in POINTS (the Stage converts its
canvas px, x 0.75, exactly as it does an annotation's ``size``). ``offset``
still follows the export's screen-px convention (a CSS px value read as a
typographic POINT, like a series' ``marker_size`` and a line ``width``), so it
moves it ``dx`` pt right and ``dy`` pt DOWN (the screen's y
direction), keeping a moved title the same number of its own font sizes away
from where it started. The move is a display-space translation laid over the
label's own transform, so it survives matplotlib re-placing the label at draw
time and ``tight_layout`` sees the moved box. An absent key keeps
the preset's choice; ``bold``/``italic`` false keep the preset's upright,
normal-weight title. On a turned figure (horizontal bars, X and Y exchanged)
a title keeps its look but not its ``offset``, which was given for the upright
plot (the screen's rule, ``lib/uplotOrient.ts``). Pure layer: mutates the given axes' label artists.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from matplotlib.transforms import ScaledTranslation

from quantized.calc.figure_orient import TransposedAxes
from quantized.calc.figure_rich_runs import attach_runs
from quantized.calc.rich_spans import RICH_MAX, parse_spans

__all__ = [
    "apply_axis_titles",
    "style_title_label",
    "read_downward",
    "style_shared_titles",
    "validate_axis_titles",
]

_AXES = ("x", "y", "y2", "top")
#: CSS px -> points: 1:1 (see the module doc), 72 points per inch.
_PT_PER_INCH = 72.0


def validate_axis_titles(spec: Any) -> None:
    """Raise ``ValueError`` on a malformed ``axis_titles`` map; unknown keys
    inside an entry are ignored, as everywhere in the override bag."""
    if spec is None:
        return
    if not isinstance(spec, Mapping):
        raise ValueError("axis_titles must be a map of axis -> title style")
    for key, entry in spec.items():
        if key not in _AXES or not isinstance(entry, Mapping):
            raise ValueError("axis_titles keys must be x / y / y2, each a style map")
        size = entry.get("size")
        if size is not None and (isinstance(size, bool) or not 0 < float(size) <= 200):
            raise ValueError("axis_titles size must be in (0, 200]")
        _validate_look(entry)
        offset = entry.get("offset")
        if offset is not None and (not isinstance(offset, (list, tuple)) or len(offset) != 2):
            raise ValueError("axis_titles offset must be a [dx, dy] pair")


def _validate_look(entry: Mapping[str, Any]) -> None:
    rich = entry.get("rich")
    if rich is not None and not (isinstance(rich, str) and 0 < len(rich) <= RICH_MAX):
        raise ValueError("axis_titles rich must be a string of at most 600 characters")
    family, color, rotation = entry.get("family"), entry.get("color"), entry.get("rotation")
    if family is not None and not (isinstance(family, str) and 0 < len(family) <= 64):
        raise ValueError("axis_titles family must be a font name")
    hexed = isinstance(color, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", color)
    if color is not None and not hexed:
        raise ValueError("axis_titles color must be #rrggbb")
    if rotation is not None and (isinstance(rotation, bool) or not -360 <= float(rotation) <= 360):
        raise ValueError("axis_titles rotation must be in [-360, 360] degrees")


#: Where a turned title is anchored: the middle of the box's edge that faces the plot (the screen
#: centres it in the same band).
_ANCHOR = {
    "x": ("center", "top"),
    "y": ("right", "center"),
    "y2": ("left", "center"),
    "top": ("center", "bottom"),
}


#: The side a turned figure puts each title's axis on, named by the upright axis of that side.
_TURNED = {"x": "y", "y": "x", "y2": "top", "top": "y2"}


def read_downward(label: Any) -> None:
    """A right-hand Y title reads top to bottom, as the canvas draws it and Origin's own right title
    does (the canvas' ``defaultRot``: 270). Matplotlib's own right title reads upward. The anchor
    is the bottom of the unturned text, which this turn puts on the plot's side."""
    label.set_rotation(270)
    label.set_rotation_mode("anchor")
    label.set_verticalalignment("bottom")


def _turn(label: Any, key: str, rotation: float) -> None:
    label.set_rotation_mode("default")
    label.set_rotation(rotation)
    label.set_horizontalalignment(_ANCHOR[key][0])
    label.set_verticalalignment(_ANCHOR[key][1])


def apply_axis_titles(fig: Any, axes: Mapping[str, Any], spec: Any) -> None:
    """Apply ``spec`` (the ``axis_titles`` override) to the title of every axis
    named in ``axes`` (``{"x": ax, "y": ax}`` for the primary axes, ``{"y2":
    ax2}`` for a twinx). An axis ``spec`` does not name is left untouched."""
    if not isinstance(spec, Mapping):
        return
    for key, ax in axes.items():
        entry = spec.get(key)
        if not isinstance(entry, Mapping):
            continue
        label = (ax.xaxis if key == "x" else ax.yaxis).label
        style_title_label(fig, label, key, entry, turned=isinstance(ax, TransposedAxes))
    # The top X axis is built later, with the axis style (``calc.axis_top``): its title's
    # Format waits there.
    if "x" in axes:
        axes["x"]._qz_top_title = spec.get("top")


def style_title_label(
    fig: Any, label: Any, key: str, entry: Mapping[str, Any], *, turned: bool = False
) -> None:
    """One title's Format: family, colour, angle, size, weight, runs and drag (no drag
    on a ``turned`` figure, where the title also stands on another side)."""
    if entry.get("hidden"):
        label.set_text("")  # nothing is drawn, and the layout gives the room to the plot
        return
    if turned:
        key = _TURNED[key]
    if entry.get("family"):
        label.set_fontfamily(entry["family"])
    if entry.get("color"):
        label.set_color(entry["color"])
    if entry.get("rotation") is not None:
        _turn(label, key, float(entry["rotation"]))
    size = entry.get("size")
    if size is not None:
        label.set_fontsize(float(size))
        label._qz_user_size = True  # the title fit only wraps it
    if entry.get("bold"):
        label.set_fontweight("bold")
    if entry.get("italic"):
        label.set_fontstyle("italic")
    runs = parse_spans(entry["rich"]) if isinstance(entry.get("rich"), str) else None
    if runs and label.get_text():
        along = round(label.get_rotation()) % 180 == (90 if key != "x" else 0)
        attach_runs(label, runs, along)  # colour / size / font / underline runs
    offset = None if turned else entry.get("offset")
    if offset is not None:
        dx, dy = float(offset[0]), float(offset[1])
        if dx or dy:
            # Screen y runs DOWN, display y up: a title dragged down moves down.
            pt = 1.0 / _PT_PER_INCH
            shift = ScaledTranslation(dx * pt, -dy * pt, fig.dpi_scale_trans)
            label.set_transform(label.get_transform() + shift)


def style_shared_titles(xlabel: Any, ylabel: Any, spec: Any) -> None:
    """The Format of the axis titles a small-multiples grid draws ONCE (``supxlabel`` /
    ``supylabel``): family, colour, size, bold, italic, ``hidden`` and the angle of ``spec["x"]`` /
    ``spec["y"]``. The screen draws every panel's own title in that look; the grid's export has one
    shared title per axis, in the same one. A title nobody formatted, or ``None``, is left as it
    was; there is no drag on a grid."""
    if not isinstance(spec, Mapping):
        return
    for key, label in (("x", xlabel), ("y", ylabel)):
        entry = spec.get(key)
        if label is None or not isinstance(entry, Mapping):
            continue
        if entry.get("hidden"):
            label.set_text("")
            continue
        if entry.get("family"):
            label.set_fontfamily(entry["family"])
        if entry.get("color"):
            label.set_color(entry["color"])
        if entry.get("size") is not None:
            label.set_fontsize(float(entry["size"]))
        if entry.get("bold"):
            label.set_fontweight("bold")
        if entry.get("italic"):
            label.set_fontstyle("italic")
        if entry.get("rotation") is not None:
            label.set_rotation(float(entry["rotation"]))
            label.set_rotation_mode("anchor")
